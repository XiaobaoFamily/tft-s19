import GLPK from 'glpk.js';
import {units,traits,evaluate,guests,queryTraits,defaults} from './data.js';
import {buildModel,excludeTeam} from './model.js';
let engine;
export async function search(config,onResult,signal) {
 config={...config,thresholds:defaults};
 engine??=await GLPK(); const g=engine;
 const model=buildModel(g,units,traits,config); let rankingProven=true;
 for(let i=0;i<config.limit;i++) {
  if(signal.aborted)return;
  const {result:r}=await g.solve(model,{tmlim:config.seconds,msglev:g.GLP_MSG_OFF,presol:true,mipgap:0});
  if(signal.aborted)return;
  if(r.status!==g.GLP_OPT&&r.status!==g.GLP_FEAS){onResult({done:true,infeasible:i===0&&r.status===g.GLP_NOFEAS,exhausted:i>0&&r.status===g.GLP_NOFEAS,unknown:r.status!==g.GLP_NOFEAS});return;}
  const team=units.filter(u=>r.vars[u.id]>.5),assignments={};
  queryTraits(config).filter(t=>t.members>1).forEach((t,j)=>{for(const u of team)if(r.vars[`e${j}_${u.id}`]>.5)(assignments[u.id]??=[]).push(t.name)});
  const guest=config.guest==='auto'?guests.find((_,j)=>r.vars[`guest${j}`]>.5):config.guest;
  const active=evaluate(team,config.thresholds,{...config,guest,assignments});
  rankingProven=rankingProven&&r.status===g.GLP_OPT;
  onResult({team,active,assignments,guest,score:active.length,proven:rankingProven,index:i});
  excludeTeam(g,model,team.map(u=>u.id),i);
 }
 onResult({done:true,capped:true});
}
export function cancelEngine(){engine?.terminate();engine=null;}
