// Temporary mortal conditions. Persistent entries are plain data; the tile index is transient.
import { accessBounds, canAccess } from '../core/mapAccess.js';
const DAYS_PER_YEAR = 360;
const MAX_ACTIVE = 8;
const MAX_HISTORY = 24;
const FACTORS = [0, .12, .25, .4];
const indices = new WeakMap();
const mortal = world => !!world && (world.plane == null || world.plane === 'mortal');
const FACTOR_PAIRS=Array.from({length:16},(_,i)=>Math.max(.5,Math.min(1.5,(1+FACTORS[i>>2])*(1-FACTORS[i&3]))));
const active = law => law?.status === 'active';

function state(world) { return world.heavenLaws ||= {version:1,nextId:1,revision:0,entries:[]}; }
function invalidate(world) { state(world).revision++; indices.delete(world); }
function sample(world,law,label) {
  const inside = (x,y) => (Math.floor(x)-law.x)**2+(Math.floor(y)-law.y)**2 <= law.radius**2;
  const people=(world.entities||[]).filter(e=>e.hp>0 && inside(e.x,e.y));
  const sects=(world.factions||[]).filter(s=>(s.leylines||[]).some(id=>{
    const line=world.leylineById(id);return line&&inside(line.x,line.y);
  }));
  const result={label,day:world.day,people:people.length,sectCount:sects.length,
    expTotal:people.reduce((sum,e)=>sum+(Number.isFinite(e.exp)?e.exp:0),0),
    spiritStoneTotal:sects.reduce((sum,s)=>sum+(s.resources?.spiritStone||0),0)};
  law.observations.push(result);
  if(law.observations.length>4)law.observations.shift();
}
function close(world,law,status) {
  if(!active(law))return false;
  sample(world,law,status==='expired'?'ended':'lifted');
  law.status=status;law.endedDay=world.day;invalidate(world);
  const s=state(world),ended=s.entries.filter(l=>!active(l));
  if(ended.length>MAX_HISTORY)s.entries=s.entries.filter(l=>active(l)||ended.indexOf(l)>=ended.length-MAX_HISTORY);
  return true;
}
export function placeHeavenLaw(world,{type,x,y,radius,level,durationYears}={}) {
  if(!mortal(world))return {ok:false,reason:'wrong-plane'};
  if(!Number.isFinite(world.day)||world.day<0||!Number.isSafeInteger(world.w)||!Number.isSafeInteger(world.h)||world.w<1||world.h<1)return {ok:false,reason:'invalid-world'};
  if(!['tide','wane'].includes(type)||!Number.isInteger(x)||!Number.isInteger(y)||
    x<0||y<0||x>=world.w||y>=world.h||!Number.isInteger(radius)||radius<1||radius>32||
    !Number.isInteger(level)||level<1||level>3||![10,30,60,100].includes(durationYears))return {ok:false,reason:'invalid-law'};
  if(!canAccess(world,x,y))return {ok:false,reason:'locked-region'};
  if (world.mapProgress && world.mapProgress.stage < 3) {
    const bounds = accessBounds(world);
    if (x - radius < bounds.x0 || x + radius > bounds.x1 || y - radius < bounds.y0 || y + radius > bounds.y1)
      return {ok:false,reason:'locked-region'};
  }
  if(!Number.isSafeInteger(world.heavenLaws?.nextId ?? 1)||(world.heavenLaws?.nextId ?? 1)>=Number.MAX_SAFE_INTEGER)return {ok:false,reason:'id-exhausted'};
  const s=state(world);
  if(s.entries.some(l=>active(l)&&l.type===type&&l.x===x&&l.y===y&&l.radius===radius))return {ok:false,reason:'duplicate-law'};
  if(s.entries.filter(active).length>=MAX_ACTIVE)return {ok:false,reason:'active-limit'};
  const law={id:s.nextId++,type,x,y,radius,level,startedDay:world.day,endDay:world.day+durationYears*DAYS_PER_YEAR,
    endedDay:null,status:'active',observations:[]};
  sample(world,law,'start');s.entries.push(law);invalidate(world);return {ok:true,law};
}
export function endHeavenLaw(world,id) {
  if(!mortal(world))return {ok:false,reason:'wrong-plane'};
  if(!Number.isSafeInteger(id)||id<1)return {ok:false,reason:'invalid-id'};
  const law=world.heavenLaws?.entries.find(l=>l.id===id);
  if(law&&world.day>=law.endDay){close(world,law,'expired');return {ok:false,reason:'expired'};}
  return law&&close(world,law,'ended')?{ok:true,law}:{ok:false,reason:'not-active'};
}
export function stepHeavenLaws(world) {
  if(!mortal(world)||!world.heavenLaws)return false;
  let changed=false;
  for(const law of world.heavenLaws.entries)if(active(law)) {
    if(world.day<=law.endDay&&world.day>=law.startedDay+10*DAYS_PER_YEAR&&!law.observations.some(o=>o.label==='10y'))sample(world,law,'10y');
    if(world.day<=law.endDay&&world.day>=law.startedDay+30*DAYS_PER_YEAR&&!law.observations.some(o=>o.label==='30y'))sample(world,law,'30y');
    if(world.day>=law.endDay)changed=close(world,law,'expired')||changed;
  }
  return changed;
}
// Read-only projection, produced only as part of a complete ReadFrame publication.
export function readHeavenLawFacts(world) {
  return Object.freeze((world.heavenLaws?.entries || []).slice(-32).map(law => Object.freeze({
    ...law,
    observations: Object.freeze(law.observations.map(row => Object.freeze({ ...row }))),
    rawQi: world.qi?.[world.idx(law.x, law.y)] ?? null,
    factor: heavenLawFactorAt(world, law.x, law.y),
  })));
}
function index(world) {
  const s=world.heavenLaws;
  if(!s?.entries?.some(active))return null;
  const prior=indices.get(world);
  if(prior?.revision===s.revision&&prior.w===world.w&&prior.h===world.h)return prior;
  const values=new Uint8Array(world.w*world.h);
  const tide=new Uint8Array(values.length),wane=new Uint8Array(values.length);
  for(const law of s.entries)if(active(law)) {
    const target=law.type==='tide'?tide:wane;
    for(let y=Math.max(0,law.y-law.radius);y<=Math.min(world.h-1,law.y+law.radius);y++)
      for(let x=Math.max(0,law.x-law.radius);x<=Math.min(world.w-1,law.x+law.radius);x++)
        if((x-law.x)**2+(y-law.y)**2<=law.radius**2) {
          const i=y*world.w+x;target[i]=Math.max(target[i],law.level);
        }
  }
  for(let i=0;i<values.length;i++)values[i]=tide[i]*4+wane[i];
  const built={revision:s.revision,w:world.w,h:world.h,values};indices.set(world,built);return built;
}
export function heavenLawFactorAt(world,x,y) {
  if(!mortal(world)||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=world.w||y>=world.h)return 1;
  const cells=index(world);return cells?FACTOR_PAIRS[cells.values[Math.floor(y)*world.w+Math.floor(x)]]:1;
}
export function serializeHeavenLaws(world) { return world.heavenLaws?structuredClone(world.heavenLaws):null; }
export function restoreHeavenLaws(world,value) {
  if(value==null){delete world.heavenLaws;indices.delete(world);return;}
  const validCounts=o=>['people','sectCount','expTotal','spiritStoneTotal'].every(k=>Number.isFinite(o[k])&&o[k]>=0);
  const validLaw=l=>l&&Number.isSafeInteger(l.id)&&l.id>0&&['tide','wane'].includes(l.type)&&
    Number.isInteger(l.x)&&Number.isInteger(l.y)&&l.x>=0&&l.y>=0&&l.x<world.w&&l.y<world.h&&
    Number.isInteger(l.radius)&&l.radius>=1&&l.radius<=32&&Number.isInteger(l.level)&&l.level>=1&&l.level<=3&&
    Number.isFinite(l.startedDay)&&l.startedDay>=0&&Number.isFinite(l.endDay)&&
    [10,30,60,100].some(years=>l.endDay===l.startedDay+years*DAYS_PER_YEAR)&&
    ['active','ended','expired'].includes(l.status)&&
    (l.status==='active'?l.endedDay===null:Number.isFinite(l.endedDay)&&l.endedDay>=l.startedDay&&
      (l.status==='expired'?l.endedDay>=l.endDay:l.endedDay<=l.endDay))&&
    Array.isArray(l.observations)&&l.observations.length>=1&&l.observations.length<=4&&l.observations[0].label==='start'&&
    new Set(l.observations.map(o=>o.label)).size===l.observations.length&&
    l.observations.every(o=>{
      if(!o||!['start','10y','30y','ended','lifted'].includes(o.label)||!Number.isFinite(o.day)||
        o.day<l.startedDay||o.day>(l.endedDay??l.endDay)||!validCounts(o))return false;
      if(o.label==='start')return o.day===l.startedDay;
      if(o.label==='10y'||o.label==='30y')return o.day>=l.startedDay+(o.label==='10y'?10:30)*DAYS_PER_YEAR&&o.day<=l.endDay;
      return l.status!=='active'&&o.label===(l.status==='expired'?'ended':'lifted')&&o.day===l.endedDay;
    })&&l.observations.every((o,i)=>i===0||o.day>=l.observations[i-1].day)&&
    (l.status==='active'||l.observations.at(-1).label===(l.status==='expired'?'ended':'lifted'));
  if(!world||!value||value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||
    !Array.isArray(value.entries)||value.entries.length>MAX_ACTIVE+MAX_HISTORY||
    value.entries.filter(active).length>MAX_ACTIVE||value.entries.filter(l=>!active(l)).length>MAX_HISTORY||
    !Number.isSafeInteger(value.nextId)||value.nextId<1||value.entries.some(l=>!validLaw(l))||
    new Set(value.entries.map(l=>l.id)).size!==value.entries.length||value.entries.some(l=>l.id>=value.nextId)||
    value.entries.some((l,i)=>i>0&&l.id<=value.entries[i-1].id))throw Error('invalid-heaven-laws');
  world.heavenLaws=structuredClone(value);indices.delete(world);
}
