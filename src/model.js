import {contribution,guests,queryTraits,starCount} from './data.js';
// Every champion and active trait is a binary variable. Both implications are
// constrained, so reporting a trait never depends solely on the objective.
export function buildModel(g, units, traits, config) {
 const {population,min4,min5,required=[],excluded=[],thresholds}=config;
 if(!Number.isInteger(population)||population<1||population>12) throw Error('人口必须为 1–12 的整数');
 if(!Number.isInteger(min4)||!Number.isInteger(min5)||min4<0||min5<0||min4+min5>population) throw Error('费用数量限制超过人口或不是非负整数');
 if(new Set(required).size!==required.length||required.length>population||required.some(id=>excluded.includes(id))) throw Error('必选与排除条件冲突');
 if([...required,...excluded].some(id=>!units.some(u=>u.id===id))) throw Error('包含未知棋子');
 if(config.guest!==undefined&&config.guest!=='auto'&&!guests.includes(config.guest))throw Error('未知的娑娜客串乐队');
 if(!Array.isArray(config.ensemble??[])||(config.ensemble||[]).some(id=>!units.some(u=>u.id===id)))throw Error('合奏成员包含未知棋子');
 const effectiveTraits=queryTraits(config,units,traits);
 for(const [t,n] of Object.entries(config.emblems||{})) if((n>0&&(t==='合奏'||!effectiveTraits.some(x=>x.name===t&&x.members>1)))||!Number.isInteger(n)||n<0||n>15) throw Error('纹章数量必须为 0–15 的整数且属于非单人羁绊');
 const active=effectiveTraits.filter(t=>t.members>1);
 const requiredTraits=config.requiredTraits??[];
 if(!Array.isArray(requiredTraits)||requiredTraits.some(name=>!traits.some(t=>t.name===name&&(t.members>1||name==='合奏'))))throw Error('必须激活的羁绊包含未知或单人羁绊');
 if(requiredTraits.includes('合奏')&&!active.some(t=>t.name==='合奏'))throw Error('必须激活合奏时，请先设置当局合奏成员');
 for(const t of active) if(!Number.isInteger(thresholds[t.name])||thresholds[t.name]<1||thresholds[t.name]>99) throw Error('羁绊门槛必须为 1–99 的整数');
 const model={name:'TFT',objective:{direction:g.GLP_MAX,name:'traits',vars:active.map((_,i)=>({name:`t${i}`,coef:1}))},subjectTo:[],binaries:[...units.map(u=>u.id),...active.map((_,i)=>`t${i}`)]};
 const row=(name,vars,type,lb,ub)=>model.subjectTo.push({name,vars,bnds:{type,lb,ub}});
 for(const name of new Set(requiredTraits))row(`required_trait${active.findIndex(t=>t.name===name)}`,[{name:`t${active.findIndex(t=>t.name===name)}`,coef:1}],g.GLP_FX,1,1);
 const cv=arr=>arr.map(u=>({name:u.id,coef:1}));
 row('population',units.map(u=>({name:u.id,coef:u.slots??1})),g.GLP_FX,population,population);
 for(const [cost,min] of [[4,min4],[5,min5]]) row(`cost${cost}`,cv(units.filter(u=>u.cost===cost)),g.GLP_LO,min,0);
 for(const id of required) row(`must${id}`,[{name:id,coef:1}],g.GLP_FX,1,1);
 for(const id of excluded) row(`no${id}`,[{name:id,coef:1}],g.GLP_FX,0,0);
 // Different Akali forms are mutually exclusive on a board.
 const akali=units.filter(u=>u.name.startsWith('阿卡丽'));
 if(akali.length)row('akali_forms',cv(akali),g.GLP_UP,0,1);
 const sona=units.find(u=>u.name==='娑娜'),guestVars={};
 if(config.guest==='auto'&&sona){
  guests.forEach((t,i)=>{guestVars[t]=`guest${i}`;model.binaries.push(`guest${i}`)});
  row('one_guest',[...Object.values(guestVars).map(name=>({name,coef:1})),{name:sona.id,coef:-1}],g.GLP_FX,0,0);
 }
 const emblemVars=[];
 active.forEach((t,i)=>{
 const amount=config.emblems?.[t.name]||0, carriers=[];
 if(amount) {
  for(const u of units.filter(u=>contribution(u,t.name,config)===0)) {
   const name=`e${i}_${u.id}`;model.binaries.push(name);carriers.push({name,coef:1});emblemVars.push({name,id:u.id,trait:t.name});
   row(`carrier${i}_${u.id}`,[{name,coef:1},{name:u.id,coef:-1}],g.GLP_UP,0,0);
   if(u.id===sona?.id&&guestVars[t.name])row(`guest_emblem${i}`,[{name,coef:1},{name:guestVars[t.name],coef:1}],g.GLP_UP,0,1);
  }
  row(`emblems${i}`,carriers,g.GLP_FX,amount,amount);
 }

 const members=units.filter(u=>contribution(u,t.name,config)>0),k=thresholds[t.name];
 const weighted=[...(guestVars[t.name]?[{name:guestVars[t.name],coef:t.name==='K/DA'?starCount(sona,config):1}]:[]),...members.map(u=>({name:u.id,coef:contribution(u,t.name,config)})),...carriers.map(v=>({name:v.name,coef:t.name==='K/DA'?starCount(units.find(u=>u.id===v.name.split('_')[1]),config):1}))],max=weighted.reduce((s,v)=>s+v.coef,0);
 row(`activate${i}`,[...weighted,{name:`t${i}`,coef:-k}],g.GLP_LO,0,0);
 row(`reverse${i}`,[...weighted,{name:`t${i}`,coef:-max}],g.GLP_UP,0,k-1);
 });
 for(const u of units){const vs=emblemVars.filter(v=>v.id===u.id);if(vs.length)row(`itemslots${u.id}`,vs.map(v=>({name:v.name,coef:1})),g.GLP_UP,0,3);}
 return model;
}
export function excludeTeam(g,model,ids,index){model.subjectTo.push({name:`distinct${index}`,vars:ids.map(name=>({name,coef:1})),bnds:{type:g.GLP_UP,lb:0,ub:ids.length-1}});}
