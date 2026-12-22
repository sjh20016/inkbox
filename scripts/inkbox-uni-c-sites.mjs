import assert from 'node:assert/strict';
import { TERRAIN } from '../src/inkbox/core/config.js';
import { World } from '../src/inkbox/world/World.js';
import { invalidateTransitGeography } from '../src/inkbox/world/transitGeography.js';
import { plantSite, siteExplorationSnapshot, enterSite, playerOpportunityLimitReached } from '../src/inkbox/sim/sites.js';
import { stepEncounters, stepEncounterTravel } from '../src/inkbox/wanxiang/encounters.js';
import { serializeWorld, deserializeWorld } from '../src/inkbox/io/save.js';
import { commitReceipt, planToolReceipt } from '../src/inkbox/sim/journal.js';
import { planeSubjectInspectRows } from '../src/inkbox/ui/realmInspector.js';
import { readWorldNews } from '../src/inkbox/ui/worldNews.js';

const world = new World(40,40,9321);
world.wanxiang = {enabled:true}; world.day=30;
world.type.fill(5); world.height.fill(.5); world.qi.fill(1);
const actor = {id:1,name:'行者',sp:'cultivator',incarnation:2,hp:100,maxHp:100,level:5,x:20,y:20,techniques:[],exp:0,fortune:50,mind:50,heartDemon:0};
world.entities=[actor];
const site=plantSite(world,()=>.5,'secret',20,20,'alchemy');
assert(site?.playerPlanted);
actor.x=site.x;actor.y=site.y;
stepEncounters(world);
assert.equal(siteExplorationSnapshot(world,site.id).participants.length,1);
stepEncounterTravel(world,{},actor,1,(w,e,s)=>enterSite(w,e,s,()=>0));
const view=siteExplorationSnapshot(world,site.id);
assert.equal(view.history[0].status,'success');
assert.equal(view.history[0].actor.incarnation,2);
assert.equal(view.history[0].actor.identitySince,null);
assert.equal(view.explorationRemaining,1);
world.day+=210;
stepEncounters(world);
assert.equal(siteExplorationSnapshot(world,site.id).participants.length,1);
stepEncounterTravel(world,{},actor,1,(w,e,s)=>enterSite(w,e,s,()=>0));
assert.equal(site.explorationRemaining,0);
assert.equal(siteExplorationSnapshot(world,site.id).status,'dormant');
assert.equal(siteExplorationSnapshot(world,site.id).history.filter(row=>row.status==='success').length,2);
world.day+=210;stepEncounters(world);
assert.equal(siteExplorationSnapshot(world,site.id).participants.length,0);
const restored=deserializeWorld(serializeWorld(world));
const saved=siteExplorationSnapshot(restored,site.id);
assert.equal(saved.history[0].actor.incarnation,2);
assert.equal(saved.explorationRemaining,0);
const legacy=new World(40,40,9321);legacy.type.fill(5);legacy.height.fill(.5);legacy.qi.fill(1);
const oldSite=plantSite(legacy,()=>.5,'secret',20,20,'alchemy');
assert.equal(oldSite.playerPlanted,undefined);
assert.equal(siteExplorationSnapshot(legacy,oldSite.id),null);
const cave={id:999,kind:'cave',playerPlanted:true,inheritanceManual:'旧卷',inheritanceExhausted:true,explorationHistory:[]};
world.sites.push(cave);
assert.equal(siteExplorationSnapshot(world,cave.id).status,'dormant');
world.sites.pop();
const oldNatural={id:1001,kind:'cave',x:20,y:20,inheritanceManual:'旧卷'};
world.sites.push(oldNatural);world.wanxiang.encounters=[];world.day+=30;stepEncounters(world);
assert.equal(Object.hasOwn(world.wanxiang.encounters.at(-1).participants[0],'actor'),false);
world.sites.pop();world.wanxiang.encounters=[];
const possessed={id:1100,kind:'secret',x:20,y:20,playerPlanted:true,plantedPlane:'mortal',explorationRemaining:1,explorationHistory:[]};
world.sites.push(possessed);world.day+=30;actor.possessedBy={day:12};stepEncounters(world);
const anchored=siteExplorationSnapshot(world,possessed.id).participants[0].actor;
assert.equal(anchored.identitySince,12);
actor.possessedBy={day:13};stepEncounterTravel(world,{},actor,1,()=>{throw Error('changed body must not settle');});
assert.equal(siteExplorationSnapshot(world,possessed.id).history[0].actor.identitySince,12);
world.sites.pop();world.wanxiang.encounters=[];
for(let i=0;i<8;i++)world.sites.push({id:2000+i,kind:'secret',playerPlanted:true,explorationRemaining:1});
assert(playerOpportunityLimitReached(world));
assert.equal(plantSite(world,()=>.5,'secret',20,20,'alchemy'),null);

const sceneWorld = new World(40, 40, 9321);
sceneWorld.type.fill(5);
sceneWorld.height.fill(.5);
sceneWorld.qi.fill(1);
sceneWorld.wanxiang = { enabled:true };
const destination = plantSite(sceneWorld, () => .5, 'secret', 20, 20, 'formation');
const receipt = commitReceipt(sceneWorld, planToolReceipt(
  { world:sceneWorld }, { world:sceneWorld, tool:'secret', x:20, y:20 }, { changed:true, objectId:destination.id },
));
const noticeFor = (source, hidden = new Set()) =>
  readWorldNews(source, hidden, 12).find(row => row.receiptId === receipt.id);
const cardFor = (source, place = source.siteById(destination.id)) =>
  planeSubjectInspectRows({ kind:'site', plane:'mortal', world:source, subject:place, x:place.x, y:place.y });

const waiting = noticeFor(sceneWorld);
assert.match(waiting.text, /尚无人来赴事/);
destination.visits += 1; // Ordinary inspections leave no formal outcome.
assert.deepEqual(noticeFor(sceneWorld), waiting);
assert(!cardFor(sceneWorld).rows.some(([label]) => label === '访问' || label === '@history'));

const travelers = [
  { ...actor, id:21, name:'韩澜砂', hp:100, x:destination.x + 4, y:destination.y, techniques:[], possessedBy:undefined },
  { ...actor, id:22, name:'韩无白', hp:100, x:destination.x + 5, y:destination.y, techniques:[], possessedBy:undefined },
];
sceneWorld.entities = travelers;
const barrierX = destination.x + 2;
for (let y = 1; y < sceneWorld.h - 1; y++) sceneWorld.type[sceneWorld.idx(barrierX, y)] = TERRAIN.MOUNTAIN;
invalidateTransitGeography(sceneWorld);
stepEncounters(sceneWorld);
assert.deepEqual(noticeFor(sceneWorld), waiting);
sceneWorld.type[sceneWorld.idx(barrierX, destination.y)] = TERRAIN.GRASS;
invalidateTransitGeography(sceneWorld);
sceneWorld.day = 30;
stepEncounters(sceneWorld);
const traveling = noticeFor(sceneWorld, new Set([waiting.noticeKey]));
assert.match(traveling.text, /韩澜砂正在前往/);
assert.match(traveling.text, /韩无白正在前往/);
assert.equal(cardFor(sceneWorld).rows.filter(([label]) => label === '正在前往').length, 2);

sceneWorld.day = 42;
travelers[0].x = destination.x;
stepEncounterTravel(sceneWorld, {}, travelers[0], 1, (w, e, s) => enterSite(w, e, s, () => 0));
assert.match(noticeFor(sceneWorld).text, /韩澜砂：.*得.*感悟/);
assert.match(noticeFor(sceneWorld).text, /韩无白正在前往/);
assert(!cardFor(sceneWorld).rows.some(([label, name]) => label === '已到达' && name === '韩澜砂'));

sceneWorld.day = 45;
travelers[1].x = destination.x;
stepEncounterTravel(sceneWorld, {}, travelers[1], 1, (w, e, s) => enterSite(w, e, s, () => .99));
assert(travelers[1].hp < 100);
const serialized = serializeWorld(sceneWorld);
const settled = noticeFor(sceneWorld);
assert.match(settled.text, /韩澜砂：.*得.*感悟.*韩无白：.*重伤而出/);
assert.equal(settled.day, 45);
assert.deepEqual(settled.ref, {type:'site',id:destination.id,x:destination.x,y:destination.y});
assert.equal(noticeFor(sceneWorld, new Set([settled.noticeKey])), undefined);
const card = cardFor(sceneWorld);
assert.deepEqual(card.links.map(({ref}) => [ref.id, ref.incarnation, ref.identitySince]), [[22, 2, null], [21, 2, null]]);
assert(card.rows.some(([label, value]) => label === '余下探索机会' && value === '0'));
assert.deepEqual(serializeWorld(sceneWorld), serialized);
assert.deepEqual(noticeFor(deserializeWorld(serialized)), settled);
destination.visits += 1;
assert.deepEqual(noticeFor(sceneWorld), settled);
assert.equal(cardFor(sceneWorld).rows.filter(([label]) => label === '@history').length, 2);

delete destination.playerPlanted;
assert.match(noticeFor(sceneWorld).text, /探索详录未留存/);
assert.equal(cardFor(sceneWorld).rows.filter(([label]) => label === '@history').length, 0);
sceneWorld.sites = [];
assert.match(noticeFor(sceneWorld).text, /原地点已失考/);
assert.deepEqual(noticeFor(sceneWorld).ref, {type:'position',x:receipt.x,y:receipt.y,plane:'mortal'});

const buried = plantSite(sceneWorld, () => .5, 'cave', 25, 24);
const caveReceipt = commitReceipt(sceneWorld, planToolReceipt(
  { world:sceneWorld }, { world:sceneWorld, tool:'cave', x:25, y:24 }, { changed:true, objectId:buried.id },
));
const caveNotice = readWorldNews(sceneWorld, new Set(), 12).find(row => row.receiptId === caveReceipt.id);
assert.match(caveNotice.text, /洞府.*尚无人来赴事/);
assert.equal(caveNotice.ref.id, buried.id);
assert(cardFor(sceneWorld, buried).rows.some(([label]) => label === '可取资源'));
// A multi-day study keeps the travel task open. The real arrival must still
// replace a dismissed departure notice and be visible on the place itself.
sceneWorld.wanxiang.encounters=[];
const student={ ...travelers[0],id:35,name:'柳云',level:20,comprehension:0,x:buried.x+4,y:buried.y,techniques:[] };
student.wanxiang=structuredClone(student.wanxiang);
student.wanxiang.attributes.comprehension=0;
sceneWorld.entities=[student];
sceneWorld.day=90;
stepEncounters(sceneWorld);
const caveNews = hidden => readWorldNews(sceneWorld, hidden, 12).find(row=>row.receiptId===caveReceipt.id);
const departure=caveNews(new Set());
assert.match(departure.text,/柳云正在前往/);
student.x=buried.x;student.y=buried.y;
sceneWorld.day=92;
let studying;
stepEncounterTravel(sceneWorld,{},student,1,(w,e,s)=>studying=enterSite(w,e,s,()=>0));
assert.equal(studying?.studying,true);
assert.match(caveNews(new Set([departure.noticeKey])).text,/柳云已到达/);
assert(cardFor(sceneWorld,buried).rows.some(([label,name])=>label==='已到达'&&name==='柳云'));
console.log('UNI-C player secret autonomous dispatch, real arrival, finite reward, site history save, old mode passed');
