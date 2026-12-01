import assert from 'node:assert/strict';
import { createWorldNews, interpretNews, readWorldNews } from '../src/inkbox/ui/worldNews.js';
import { World } from '../src/inkbox/world/World.js';

class Element {
  constructor(tag) { this.tag = tag; this.listeners = {}; this.attrs = {}; this.innerHTML = ''; }
  setAttribute(k,v) { this.attrs[k]=v; }
  addEventListener(k,fn) { this.listeners[k]=fn; }
  removeEventListener(k) { delete this.listeners[k]; }
  remove() { this.removed=true; }
}
const doc={createElement: tag=>new Element(tag)};
const world={day:810, milestones:[
  {id:'m1',day:800,kind:'breakthrough',text:'【青山】破境。'},
  {id:'m2',day:790,kind:'war',text:'南境起战。'},
  {id:'m3',day:780,kind:'crisis',text:'大旱。'},
  {id:'m4',day:770,kind:'death',text:'有人陨落。'},
  {id:'ignore',day:760,kind:'untracked',text:'不应入选'},
],chronicle:[{id:'m1',day:800,kind:'breakthrough',text:'【青山】破境。'}]};
const before=JSON.stringify(world);
const panel=createWorldNews({world},doc);
assert.equal((panel.element.innerHTML.match(/<article/g)||[]).length,3,'最多展示三条');
assert.ok(panel.element.innerHTML.includes('命数转折'));
assert.ok(!panel.element.innerHTML.includes('不应入选'));
assert.equal(JSON.stringify(world),before,'读取不得修改世界');
assert.ok(interpretNews({kind:'war',text:'南境起战'}).includes('天地记录'));
const dismissed=panel.element.innerHTML.match(/data-news-dismiss="([^"]+)/)[1];
panel.element.listeners.click({target:{closest:()=>({dataset:{newsDismiss:dismissed}})}});
assert.ok(!panel.element.innerHTML.includes(`data-news-id="${dismissed}"`),'可收起单条');
panel.reset(); assert.ok(panel.element.innerHTML.includes(`data-news-id="${dismissed}"`),'重置后恢复');
panel.dispose(); assert.equal(panel.element.removed,true);
const land = new World(32,32,19);
land.day=100;
const actor=land.addEntity({name:'观道者',sp:'cultivator',hp:80,x:6,y:6,incarnation:2,possessedBy:{day:20},log:[]});
land.milestone('此次破境确有其人。','breakthrough',actor);
const news=readWorldNews(land);
assert.equal(news.length,1,'the milestone and chronicle copy are the same message');
assert.deepEqual(news[0].ref,{kind:'person',plane:'mortal',id:actor.id,incarnation:2,identitySince:20});
console.log('v02 world news checks passed');
