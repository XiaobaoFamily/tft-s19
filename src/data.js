import units from './units.json' with { type: 'json' };
export { units };
export const levels = {'海之歌':[3,5,7],'古典乐':[2,4,6],'电子舞曲':[2],'国风':[2,3,4],'心之钢':[1,3,5,7],'高能流行':[2,3,4,5],'大触打击乐':[2,3,4],'离子火花':[3,5,7,10],'爵士乐':[2,3,4],'K/DA':[3,5,7,10,13,15,21],'五杀乐队':[3,5,7],'R&B':[1,2],'摇滚恶魔':[3,4,5,7],'真实伤害':[3,5],'经纪人':[2,3,4],'花式射手':[2,3,4],'编舞师':[2,3,4,5],'非主流':[2,3,4,5],'制作人':[2,4],'安可':[2,4],'护卫':[2,4,6],'舞者':[2,4,6],'法师':[2,4,6],'主唱':[2,4,6],'主宰':[2,4,6],'迅击鼓手':[2,3,4,5],'天才':[2,3,4,5],'合奏':[3,5]};
export const traits = [...new Set(units.flatMap(u=>u.traits))].map(name=>({name,members:units.filter(u=>u.traits.includes(name)).length,threshold:levels[name]?.[0]??1}));
export const defaults = Object.fromEntries(traits.map(t=>[t.name,t.threshold]));
export const guests=['K/DA','五杀乐队','高能流行','离子火花','心之钢'];
// Dynamic ensemble membership is supplied by the player for this game.
export function queryTraits(config={}, roster=units, source=traits) {
 return source.map(t=>t.name==='合奏'?{...t,members:roster.filter(u=>u.traits.includes('合奏')||config.ensemble?.includes(u.id)).length}:t);
}
export function starCount(u, config={}) {
 return config.stars?.[u.id] ?? (u.traits.includes('K/DA') ? 2 : 1);
}
export function contribution(u,t,config={}) {
 if(t==='合奏')return u.traits.includes(t)||config.ensemble?.includes(u.id)?1:0;
 if(config.assignments?.[u.id]?.includes(t))return t==='K/DA'?starCount(u,config):1;
 if(t==='K/DA')return u.traits.includes(t)?starCount(u,config):(u.name==='娑娜'&&config.guest===t?starCount(u,config):0);
 return u.traits.includes(t)||(u.name==='娑娜'&&config.guest===t)?1:0;
}
export function evaluate(team, thresholds=defaults,config={}) {
 return queryTraits(config).filter(t=>t.members>1).map(t=>({name:t.name,count:team.reduce((s,u)=>s+contribution(u,t.name,config),0),threshold:thresholds[t.name]})).filter(t=>t.count>=t.threshold);
}
