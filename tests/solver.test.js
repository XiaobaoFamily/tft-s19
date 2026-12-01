import test from 'node:test';
import assert from 'node:assert/strict';
import GLPK from 'glpk.js/node';
import {buildModel,excludeTeam} from '../src/model.js';
import {units,traits,defaults,evaluate,contribution,guests,queryTraits,starCount} from '../src/data.js';
const g=await GLPK();
const config=(patch={})=>({population:8,min4:0,min5:0,required:[],excluded:[],thresholds:defaults,...patch});
const solve=(us,ts,c)=>g.solve(buildModel(g,us,ts,c),{msglev:g.GLP_MSG_OFF,tmlim:10}).result;
function brute(us,ts,c){let best=-1;for(let mask=0;mask<2**us.length;mask++){const team=us.filter((_,i)=>mask&(1<<i));if(team.reduce((s,u)=>s+(u.slots||1),0)!==c.population||team.filter(u=>u.cost===4).length<c.min4||team.filter(u=>u.cost===5).length<c.min5||c.required.some(id=>!team.some(u=>u.id===id))||team.some(u=>c.excluded.includes(u.id))||team.filter(u=>u.name.startsWith('阿卡丽')).length>1)continue;const score=ts.filter(t=>t.members>1&&team.reduce((s,u)=>s+contribution(u,t.name,c),0)>=c.thresholds[t.name]).length;best=Math.max(best,score)}return best;}
test('94 unique champions, correct cost distribution and all shared thresholds supplied',()=>{assert.equal(units.length,94);assert.equal(new Set(units.map(u=>u.id)).size,94);assert.deepEqual([1,2,3,4,5,7].map(c=>units.filter(u=>u.cost===c).length),[15,18,16,22,19,4]);for(const t of traits.filter(t=>t.members>1))assert.ok(defaults[t.name]>=1)});
test('mixed integer model matches exhaustive enumeration with varying restrictions',()=>{const us=units.slice(0,12).concat(units.filter(u=>['梅尔','阿卡丽（K/DA）','阿卡丽（真实伤害）','娑娜','纳什男爵'].includes(u.name)));const ts=traits;for(let i=1;i<=6;i++){const c=config({population:i,min4:i>3?1:0,required:i%2?[us[0].id]:[],excluded:i%3?[us[1].id]:[],guest:'K/DA',stars:{[us[9].id]:3}});const r=solve(us,ts,c);assert.equal(r.status,g.GLP_OPT);assert.equal(Math.round(r.z),brute(us,ts,c));}});
test('one member Heartsteel and R&B count, unique traits do not',()=>{const team=units.filter(u=>['凯隐','梅尔','阿木木'].includes(u.name));assert.deepEqual(evaluate(team).map(t=>t.name).sort(),['R&B','心之钢'].sort())});
test('KDA star weights, Sona guest and Baron population',()=>{const neeko=units.find(u=>u.name==='妮蔻'),sona=units.find(u=>u.name==='娑娜'),baron=units.find(u=>u.name==='纳什男爵');assert.ok(evaluate([neeko],defaults,{stars:{[neeko.id]:3}}).some(t=>t.name==='K/DA'));assert.ok(evaluate([sona],defaults,{guest:'心之钢'}).some(t=>t.name==='心之钢'));const r=solve(units,traits,config({population:1,required:[baron.id]}));assert.equal(r.status,g.GLP_NOFEAS)});
test('conflicting constraints rejected and mutually exclusive Akali forms infeasible',()=>{assert.throws(()=>buildModel(g,units,traits,config({min4:9})));assert.throws(()=>buildModel(g,units,traits,config({required:['u00'],excluded:['u00']})));assert.equal(solve(units,traits,config({required:units.filter(u=>u.name.startsWith('阿卡丽')).map(u=>u.id)})).status,g.GLP_NOFEAS)});
test('full roster optimal results satisfy restrictions and exclusions produce distinct teams',()=>{const c=config({min4:2,min5:1,required:['u00']});const m=buildModel(g,units,traits,c);let prior;for(let i=0;i<2;i++){const r=g.solve(m,{msglev:g.GLP_MSG_OFF,tmlim:15}).result;assert.ok([g.GLP_OPT,g.GLP_FEAS].includes(r.status));const team=units.filter(u=>r.vars[u.id]>.5);assert.equal(team.reduce((s,u)=>s+(u.slots||1),0),8);assert.ok(team.filter(u=>u.cost===4).length>=2);assert.ok(team.filter(u=>u.cost===5).length>=1);assert.ok(team.some(u=>u.id==='u00'));assert.equal(Math.round(r.z),evaluate(team,defaults,c).length);const key=team.map(u=>u.id).join();assert.notEqual(key,prior);prior=key;excludeTeam(g,m,team.map(u=>u.id),i)}});
test('emblems are assigned to selected eligible carriers and change the optimum',()=>{const us=units.filter(u=>['凯南','凯隐'].includes(u.name));const ts=traits.filter(t=>['护卫','心之钢'].includes(t.name));const c=config({population:2,emblems:{'护卫':1}});const r=solve(us,ts,c);assert.equal(r.status,g.GLP_OPT);assert.equal(Math.round(r.z),2);const i=ts.findIndex(t=>t.name==='护卫'),kayn=us.find(u=>u.name==='凯隐'),kennen=us.find(u=>u.name==='凯南');assert.equal(r.vars[`e${i}_${kayn.id}`],1);assert.equal(r.vars[`e${i}_${kennen.id}`],undefined);assert.equal(solve(us,ts,{...c,emblems:{'护卫':2}}).status,g.GLP_NOFEAS)});
test('KDA emblem contribution uses carrier stars and maximum three items',()=>{const us=units.filter(u=>u.name==='凯隐');let c=config({population:1,stars:{[us[0].id]:3},emblems:{'K/DA':1}});const r=solve(us,traits,c);assert.equal(r.status,g.GLP_OPT);assert.equal(Math.round(r.z),2);c=config({population:1,emblems:{'护卫':1,'法师':1,'主宰':1,'K/DA':1}});assert.equal(solve(us,traits,c).status,g.GLP_NOFEAS);assert.throws(()=>buildModel(g,units,traits,config({emblems:{'护卫':-1}})))});

function decodeGuest(r){return guests.find((_,i)=>r.vars[`guest${i}`]>.5)}
test('automatic Sona guest matches the best manual choice, including emblem interaction',()=>{
 const sona=units.find(u=>u.name==='娑娜'),us=[sona,...units.filter(u=>['妮蔻','瑟提','安妮','拉克丝','吉格斯'].includes(u.name))];
 for(const emblems of [{},{'心之钢':1}]){
  const c=config({population:3,guest:'auto',required:[sona.id],stars:{[sona.id]:3},emblems});
  const r=solve(us,traits,c);assert.equal(r.status,g.GLP_OPT);
  const manual=guests.map(guest=>solve(us,traits,{...c,guest})).filter(r=>r.status===g.GLP_OPT);
  assert.equal(Math.round(r.z),Math.max(...manual.map(r=>Math.round(r.z))));assert.ok(decodeGuest(r));
  assert.equal(guests.filter((_,i)=>r.vars[`guest${i}`]>.5).length,1);
  const team=us.filter(u=>r.vars[u.id]>.5),assignments={};
  queryTraits(c,us,traits).filter(t=>t.members>1).forEach((t,i)=>{for(const u of team)if(r.vars[`e${i}_${u.id}`]>.5)(assignments[u.id]??=[]).push(t.name)});
  assert.equal(evaluate(team,defaults,{...c,guest:decodeGuest(r),assignments}).length,Math.round(r.z));
  assert.ok(!(assignments[sona.id]||[]).includes(decodeGuest(r)));
 }
 const noSona=solve(us,traits,config({population:3,guest:'auto',excluded:[sona.id]}));assert.equal(decodeGuest(noSona),undefined);
});
test('ensemble counts player-specified members, activates at three and is independent of Sona selection',()=>{
 const us=units.filter(u=>['娑娜','凯南','凯隐','梅尔'].includes(u.name)),members=us.filter(u=>u.name!=='娑娜').map(u=>u.id);
 const ts=traits.filter(t=>t.name==='合奏');
 for(const selected of [[],members.slice(0,1),members]){
  const c=config({population:3,ensemble:selected});const r=solve(us,ts,c);assert.equal(r.status,g.GLP_OPT);assert.equal(Math.round(r.z),selected.length===3?1:0);
 }
 const c=config({population:3,ensemble:members,excluded:[us.find(u=>u.name==='娑娜').id]});const r=solve(us,ts,c);assert.equal(r.status,g.GLP_OPT);assert.equal(Math.round(r.z),1);
 assert.ok(evaluate(us.filter(u=>u.name!=='娑娜'),defaults,c).some(t=>t.name==='合奏'&&t.count===3));
 assert.equal(evaluate(us).some(t=>t.name==='合奏'),false);
 assert.throws(()=>buildModel(g,us,ts,config({ensemble:['unknown']})));
});
test('population ceiling is 12 and invalid guest choices are rejected',()=>{assert.throws(()=>buildModel(g,units,traits,config({population:13})));assert.doesNotThrow(()=>buildModel(g,units,traits,config({population:12})));assert.throws(()=>buildModel(g,units,traits,config({guest:'不存在'})))});

test('top X enumeration continues to lower scores in descending order without duplicate boards',()=>{
 const us=units.filter(u=>['凯隐','梅尔','凯南','安妮'].includes(u.name));
 const m=buildModel(g,us,traits,config({population:1})),scores=[],keys=new Set();
 for(let i=0;i<4;i++){
  const r=g.solve(m,{msglev:g.GLP_MSG_OFF}).result;assert.equal(r.status,g.GLP_OPT);
  const ids=us.filter(u=>r.vars[u.id]>.5).map(u=>u.id);const key=ids.join();assert.equal(keys.has(key),false);keys.add(key);
  scores.push(Math.round(r.z));excludeTeam(g,m,ids,i);
 }
 assert.deepEqual(scores,[1,1,0,0]);assert.equal(g.solve(m,{msglev:g.GLP_MSG_OFF}).result.status,g.GLP_NOFEAS);
});
test('required active traits constrain every ranked lineup and report impossible requests',()=>{
 const c=config({population:8,requiredTraits:['护卫','爵士乐','R&B']}),m=buildModel(g,units,traits,c);
 for(let i=0;i<3;i++){const r=g.solve(m,{msglev:g.GLP_MSG_OFF,tmlim:10}).result;assert.equal(r.status,g.GLP_OPT);const team=units.filter(u=>r.vars[u.id]>.5);const active=evaluate(team,defaults,c).map(t=>t.name);for(const name of c.requiredTraits)assert.ok(active.includes(name));excludeTeam(g,m,team.map(u=>u.id),i)}
 assert.equal(solve(units,traits,config({population:1,requiredTraits:['护卫']})).status,g.GLP_NOFEAS);
 assert.throws(()=>buildModel(g,units,traits,config({requiredTraits:['不存在']})));
 assert.throws(()=>buildModel(g,units,traits,config({requiredTraits:['独立音乐']})));
});
test('required traits work with automatic Sona guests, emblems and dynamic ensemble',()=>{
 const sona=units.find(u=>u.name==='娑娜'),kennen=units.find(u=>u.name==='凯南'),kayn=units.find(u=>u.name==='凯隐');
 let c=config({population:1,required:[sona.id],guest:'auto',requiredTraits:['心之钢']});let r=solve(units,traits,c);assert.equal(r.status,g.GLP_OPT);assert.equal(decodeGuest(r),'心之钢');
 c=config({population:2,required:[kennen.id,kayn.id],emblems:{'护卫':1},requiredTraits:['护卫']});r=solve(units,traits,c);assert.equal(r.status,g.GLP_OPT);
 assert.throws(()=>buildModel(g,units,traits,config({requiredTraits:['合奏']})),/当局合奏成员/);
 c=config({population:3,ensemble:[kennen.id,kayn.id],requiredTraits:['合奏'],guest:'auto'});r=solve(units,traits,c);assert.equal(r.status,g.GLP_OPT);for(const u of [sona,kennen,kayn])assert.ok(r.vars[u.id]>.5);
});

test('native KDA champions default to two stars and explicit overrides still apply',()=>{
 const neeko=units.find(u=>u.name==='妮蔻'),lillia=units.find(u=>u.name==='莉莉娅'),sona=units.find(u=>u.name==='娑娜'),kayn=units.find(u=>u.name==='凯隐');
 for(const u of units)assert.equal(starCount(u),u.traits.includes('K/DA')?2:1);
 assert.equal(contribution(neeko,'K/DA'),2);assert.equal(contribution(lillia,'K/DA'),2);
 assert.equal(evaluate([neeko,lillia]).find(t=>t.name==='K/DA').count,4);
 const r=solve([neeko,lillia],traits,config({population:2,requiredTraits:['K/DA']}));assert.equal(r.status,g.GLP_OPT);
 const c=config({population:2,requiredTraits:['K/DA'],stars:{[neeko.id]:1,[lillia.id]:1}});assert.equal(solve([neeko,lillia],traits,c).status,g.GLP_NOFEAS);
 assert.equal(contribution(sona,'K/DA',{guest:'K/DA'}),1);
 assert.equal(contribution(kayn,'K/DA',{assignments:{[kayn.id]:['K/DA']}}),1);
});
