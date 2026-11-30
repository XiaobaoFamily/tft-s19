import GLPK from 'glpk.js';
import {units,traits,evaluate} from './data.js';
import {buildModel,excludeTeam} from './model.js';
let engine;
export async function search(config,onResult,signal) {
 engine??=await GLPK(); const g=engine;
 const model=buildModel(g,units,traits,config); let best=null,proven=false;
 for(let i=0;i<config.limit;i++) {
  if(signal.aborted)return;
  const {result:r}=await g.solve(model,{tmlim:config.seconds,msglev:g.GLP_MSG_OFF,presol:true,mipgap:0});
  if(signal.aborted)return;
  if(r.status!==g.GLP_OPT&&r.status!==g.GLP_FEAS){onResult({done:true,infeasible:i===0&&r.status===g.GLP_NOFEAS,exhausted:i>0&&r.status===g.GLP_NOFEAS,unknown:r.status!==g.GLP_NOFEAS});return;}
  const team=units.filter(u=>r.vars[u.id]>.5),assignments={};
  traits.filter(t=>t.members>1).forEach((t,j)=>{for(const u of team)if(r.vars[`e${j}_${u.id}`]>.5)(assignments[u.id]??=[]).push(t.name)});
  const active=evaluate(team,config.thresholds,{...config,assignments});
  if(best===null){best=active.length;proven=r.status===g.GLP_OPT;
   model.subjectTo.push({name:'same_score',vars:model.objective.vars,bnds:{type:g.GLP_FX,lb:best,ub:best}});
  }
  onResult({team,active,assignments,score:active.length,proven,index:i});
  excludeTeam(g,model,team.map(u=>u.id),i);
 }
 onResult({done:true,capped:true});
}
export function cancelEngine(){engine?.terminate();engine=null;}
