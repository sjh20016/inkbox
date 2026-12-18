import {conditionsObserverActive,deriveConditions} from './conditions.js';
import { effectiveAttribute } from './profile.js';
import {experienceEffects,experienceHp,experienceRetreat,experiencePollution,experienceCultivation} from './experiences.js';
import { getCatalogEntry } from './catalog.js';
import {workMetricsEnabled,countWorkMetric,recordWorkActor,startWorkMetric,endWorkMetric} from '../sim/workMetrics.js';
export const EFFECT_DEFAULTS=Object.freeze({cultivation:1,hp:1,combat:1,learning:1,pollution:1,healing:1,perception:1,travel:1,physical_power:1,spell_cost:1,breakthrough:0,action:0,retreat:0,escape:0,detectRadius:0,healingReceived:1,aidIntent:1});
const compiled=new Map();
let metrics=null;
let observer=null;
// Test/profile-only observer. It must be a pure read; disabled in production.
export function observeEffects(callback=null){observer=callback;}
export function effectsDiagnosticsActive(){return !!(observer||metrics)||conditionsObserverActive();}
export function measureEffects(enabled=true){metrics=enabled?{calls:0,staticMs:0,dynamicMs:0,cacheHits:0,cacheMisses:0}:null;return metrics;}
const effectAxis = key => key === 'detect_radius' ? 'detectRadius' : key === 'healing_received' ? 'healingReceived' : key;
function perceptionTerms(effects) {
  return Object.entries(effects || {}).filter(([key,value]) => Number.isFinite(value)
    && (key === 'perception' || effectAxis(key) === 'detectRadius'));
}
function hpTerms(effects) {
  return Object.entries(effects || {}).filter(([key,value]) => key==='hp'&&Number.isFinite(value));
}
function retreatTerms(effects) {
  return Object.entries(effects || {}).filter(([key,value]) => (key==='retreat'||key==='escape')&&Number.isFinite(value));
}
const scalarSources=Object.freeze({
  travel:'movement',healingReceived:'eating',cultivation:'cultivation',pollution:'pollution',
});

function scalarTerms(effects,conditional) {
  const projected={};
  for(const axis of Object.keys(scalarSources)) {
    const values=object=>Object.entries(object||{})
      .filter(([key,value])=>effectAxis(key)===axis&&Number.isFinite(value))
      .map(([,value])=>value);
    projected[axis]={
      values:values(effects),
      cases:conditional.map(row=>({condition:row.condition,values:values(row.effects)}))
        .filter(row=>row.values.length),
    };
  }
  return projected;
}

function definition(id){
 let d=compiled.get(id);if(d){if(metrics)metrics.cacheHits++;return d;}
 const row=getCatalogEntry(id),allowed=!["trait","persistent","state","bond"].includes(row?.category);
 const effects=allowed?row?.effects:null,conditional=allowed?row?.conditionalEffects||[]:[];
 const perception=perceptionTerms(effects);
 const perceptionConditional=conditional.map(row=>({condition:row.condition,terms:perceptionTerms(row.effects)}))
   .filter(row=>row.terms.length);
 const hp=hpTerms(effects),hpConditional=conditional.map(row=>({condition:row.condition,terms:hpTerms(row.effects)})).filter(row=>row.terms.length);
 const retreat=retreatTerms(effects),retreatConditional=conditional.map(row=>({condition:row.condition,terms:retreatTerms(row.effects)})).filter(row=>row.terms.length);
 d={effects,conditional,perception,perceptionConditional,hp,hpConditional,retreat,retreatConditional,scalars:scalarTerms(effects,conditional)};compiled.set(id,d);if(metrics)metrics.cacheMisses++;return d;
}
function activeEntries(p, day) {
  return [p.physique,p.hexagram,p.daoSeed,...p.bloodlines.filter(x=>!x.latent),...p.traits,...p.states,...p.personality]
    .filter(e=>e&&!e.dormant&&((e.expiresDay??e.untilDay)==null||(e.expiresDay??e.untilDay)>day));
}
function clampEffect(key, value) {
  const additive = ['breakthrough','action','retreat','escape'].includes(key), radius = key === 'detectRadius';
  return Math.max(radius ? -10 : additive ? -.5 : .1, Math.min(radius ? 10 : additive ? .5 : 3, value));
}
function countRead(world, entity, source) {
  countWorkMetric(world,'effects.calls');
  countWorkMetric(world,`effects.source.${source}`);
  if (entity) recordWorkActor(world,entity);
}
// Cache only immutable catalog compilation. Entity health, expiry, relations,
// payment, targets and even in-place profile edits are evaluated on every call.
export function readEffects(entity,context={},source='other') {
 const world=context?.world,measuring=workMetricsEnabled(world);
 if(measuring)countRead(world,entity,source);
 if(metrics){metrics.sources ||= {};metrics.sources[source]=(metrics.sources[source]||0)+1;}
 const out={...EFFECT_DEFAULTS};if(!entity?.wanxiang)return out;
 if(measuring)countWorkMetric(world,'effects.alloc.result');
 const start=metrics?performance.now():0;if(metrics)metrics.calls++;
 const p=entity.wanxiang, day=context.day??context.world?.day??0;
 out.hp+=(effectiveAttribute(entity,'bone')-50)/500;out.learning+=(effectiveAttribute(entity,'comprehension')-50)/500;out.perception+=(effectiveAttribute(entity,'perception')-50)/500;
 let staticPhase=measuring?startWorkMetric(world):null;
 const entries=activeEntries(p,day);
 if(measuring){endWorkMetric(world,'effects.entries',staticPhase);countWorkMetric(world,'effects.alloc.entryArrays',3);staticPhase=startWorkMetric(world);}
 const definitions=entries.map(e=>definition(e.id)),needed=new Set();
 for(const d of definitions)for(const row of d.conditional)needed.add(row.condition);
 if(measuring){endWorkMetric(world,'effects.definitions',staticPhase);staticPhase=startWorkMetric(world);}
 function apply(e){for(const [k,v] of Object.entries(e||{}))if(Number.isFinite(v)){const axis=effectAxis(k);if(axis in out)out[axis]+=v;}}
 for(const d of definitions)apply(d.effects);
 for(const b of p.bloodlines)if(!b.latent&&!b.dormant&&b.id==='true_dragon')out.combat+=.12*(.2+.1*(b.grade-1))*b.purity/100;
 if(measuring)endWorkMetric(world,'effects.staticApply',staticPhase);
 const dynamicStart=metrics?performance.now():0;if(metrics)metrics.staticMs+=dynamicStart-start;
 if(needed.size){const t=measuring?startWorkMetric(world):null;const conditions=deriveConditions(entity,{...context,needed});if(measuring)endWorkMetric(world,'effects.conditions',t);for(const d of definitions)for(const row of d.conditional)if(conditions[row.condition]===true)apply(row.effects);}
 const t=measuring?startWorkMetric(world):null;
 const experience=experienceEffects(entity,day,context.world);if(measuring)endWorkMetric(world,'effects.experience',t);apply({...experience,combat:experience.power,action:experience.risk});
 const clampStart=measuring?startWorkMetric(world):null;
 for(const key of Object.keys(out))out[key]=clampEffect(key,out[key]);
 if(measuring)endWorkMetric(world,'effects.clamp',clampStart);
 if(metrics)metrics.dynamicMs+=performance.now()-dynamicStart;
 if(observer)observer(entity,context,source,out);return out;
}

/** The HP axis consumed by cultivation.maxHpFor, evaluated at this call. */
export function readHpEffect(entity,context={}) {
  if(effectsDiagnosticsActive())return readEffects(entity,context,'hp-limit').hp;
  const world=context.world,measuring=workMetricsEnabled(world);
  if(measuring)countRead(world,entity,'hp-limit');
  if(!entity?.wanxiang)return EFFECT_DEFAULTS.hp;
  let hp=EFFECT_DEFAULTS.hp+(effectiveAttribute(entity,'bone')-50)/500;
  const day=context.day??world?.day??0,entries=activeEntries(entity.wanxiang,day);
  if(measuring)countWorkMetric(world,'effects.alloc.entryArrays',3);
  let needed,conditional;
  for(const entry of entries) {
    const row=definition(entry.id);
    for(const [,value] of row.hp)hp+=value;
    for(const rule of row.hpConditional) {
      (needed ||= new Set()).add(rule.condition);
      (conditional ||= []).push(rule);
    }
  }
  if(needed) {
    const conditions=deriveConditions(entity,{...context,needed});
    for(const rule of conditional)if(conditions[rule.condition]===true)for(const [,value] of rule.terms)hp+=value;
  }
  hp+=experienceHp(entity,day);
  return clampEffect('hp',hp);
}

/** The additive axes consumed by the current Life retreat decision. */
export function readRetreatEffects(entity,context={}) {
  if(effectsDiagnosticsActive()) {
    const {retreat,escape}=readEffects(entity,context,'retreat');
    return {retreat,escape};
  }
  const world=context.world,measuring=workMetricsEnabled(world);
  if(measuring)countRead(world,entity,'retreat');
  const out={retreat:EFFECT_DEFAULTS.retreat,escape:EFFECT_DEFAULTS.escape};
  if(!entity?.wanxiang)return out;
  const day=context.day??world?.day??0,entries=activeEntries(entity.wanxiang,day);
  if(measuring) {
    countWorkMetric(world,'effects.alloc.result');
    countWorkMetric(world,'effects.alloc.entryArrays',3);
  }
  let needed,conditional;
  for(const entry of entries) {
    const row=definition(entry.id);
    for(const [key,value] of row.retreat)out[key]+=value;
    for(const rule of row.retreatConditional) {
      (needed ||= new Set()).add(rule.condition);
      (conditional ||= []).push(rule);
    }
  }
  if(needed) {
    const conditions=deriveConditions(entity,{...context,needed});
    for(const rule of conditional)if(conditions[rule.condition]===true)for(const [key,value] of rule.terms)out[key]+=value;
  }
  out.retreat+=experienceRetreat(entity,day);
  out.retreat=clampEffect('retreat',out.retreat);
  out.escape=clampEffect('escape',out.escape);
  return out;
}

/** A scalar consumed by Life or cultivation at the point of use. */
export function readScalarEffect(entity,context,axis) {
  const source=scalarSources[axis];
  if(effectsDiagnosticsActive()||!source||workMetricsEnabled(context.world))return readEffects(entity,context,source)[axis];
  let result=EFFECT_DEFAULTS[axis];
  if(!entity?.wanxiang)return result;
  const day=context.day??context.world?.day??0;
  let needed,conditional;
  for(const entry of activeEntries(entity.wanxiang,day)) {
    const {values,cases}=definition(entry.id).scalars[axis];
    for(const value of values)result+=value;
    for(const rule of cases) {
      (needed ||= new Set()).add(rule.condition);
      (conditional ||= []).push(rule);
    }
  }
  if(needed) {
    const conditions=deriveConditions(entity,{...context,needed});
    for(const rule of conditional)if(conditions[rule.condition]===true)for(const value of rule.values)result+=value;
  }
  if(axis==='cultivation')result+=experienceCultivation(entity,day,context.world);
  else if(axis==='pollution')result+=experiencePollution(entity,day);
  return clampEffect(axis,result);
}

/** The two axes consumed by Life.findEnemy. Only catalog projections are cached. */
export function readPerception(entity, context = {}) {
  // Existing diagnostic subscribers receive the complete effect map.
  if (effectsDiagnosticsActive() || workMetricsEnabled(context.world)) {
    const {perception,detectRadius} = readEffects(entity,context,'perception');
    return {perception,detectRadius};
  }
  const world=context.world, measuring=workMetricsEnabled(world);
  if (measuring) countRead(world,entity,'perception');
  const out={perception:EFFECT_DEFAULTS.perception,detectRadius:EFFECT_DEFAULTS.detectRadius};
  const profile=entity?.wanxiang;
  if (!profile) return out;
  if (measuring) countWorkMetric(world,'effects.alloc.result');
  out.perception+=(effectiveAttribute(entity,'perception')-50)/500;
  const day=context.day??world?.day??0;
  const entries=activeEntries(profile,day);
  if (measuring) countWorkMetric(world,'effects.alloc.entryArrays',3);
  let needed, conditional;
  for (const entry of entries) {
    const row=definition(entry.id);
    for (const [key,value] of row.perception) out[effectAxis(key)]+=value;
    for (const rule of row.perceptionConditional) {
      (needed ||= new Set()).add(rule.condition);
      (conditional ||= []).push(rule);
    }
  }
  if (needed) {
    const conditions=deriveConditions(entity,{...context,needed});
    for (const rule of conditional) {
      if (conditions[rule.condition] !== true) continue;
      for (const [key,value] of rule.terms) out[effectAxis(key)]+=value;
    }
  }
  // Experience modifiers provide no perception or detection-radius terms.
  out.perception=clampEffect('perception',out.perception);
  out.detectRadius=clampEffect('detectRadius',out.detectRadius);
  return out;
}
