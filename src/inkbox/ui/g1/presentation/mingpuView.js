import { mechanismState, worldDay, catalogValue, operationTitle, fieldTitle, interactionCost } from './mingpuFacts.js';
import { createBiographyTimeline } from './biographyTimelineView.js';
import { renderStoryCards } from '../../storyCardsView.js';

const TABS = [['history','生平'],['fate','档案'],['practice','修持'],['bonds','因缘'],['edit','改命']];
const FIELDS = [['physique','体质','physiques'],['hexagram','本命卦','hexagrams'],['personality','性格','personalities'],['hobbies','杂趣','hobbies']];
const MULTI = new Set(['personality','hobbies']);
const describe = value => value == null ? '未载' : catalogValue(value);

export function createMingpuView(root, { request, projection, onAction } = {}) {
 const doc=root.ownerDocument;
 const el=(tag,text,cls)=>{
   const node=doc.createElement(tag);
   if(text!==undefined)node.textContent=text;
   if(cls)node.className=cls;
   return node;
 };
 const button=(text,fn)=>{
   const node=el('button',text);
   node.type='button';
   node.addEventListener('click',fn);
   return node;
 };
 const shell=el('section',undefined,'g1-mingpu');
 shell.hidden=true;
 shell.setAttribute('aria-label','人物命簿');
 const head=el('header'),title=el('h2'),subtitle=el('p'),back=button('返回速览',()=>close(true));
 head.append(title,subtitle,back);
 const nav=el('div',undefined,'g1-mingpu__tabs');
 nav.setAttribute('role','tablist');
 nav.setAttribute('aria-label','命簿目录');
 const body=el('div',undefined,'g1-mingpu__body'),notice=el('p',undefined,'g1-mingpu__notice');
 notice.setAttribute('role','status');
 const pages={},buttons={};
 let vm=null,open=false,active='history',draft=null,catalog=null,operations=[],preview=null;
 let serial=0,busy=false,authority='player',opener=null,storyRequest=0,storyBusy=false;
 const storyArea=el('details',undefined,'g1-mingpu__stories');
 const storyContent=el('div'),storyNotice=el('p');
 const timeline=createBiographyTimeline(doc,{onNavigate:entryKey=>send({type:'biography-navigate',entryKey,reading:readingState()})});
 async function requestStories(artifactId = null) {
   if (!request || !vm || storyBusy) return;
   const generation=serial,sequence=++storyRequest;
   storyBusy=true;
   readStories.disabled=true;
   storyNotice.textContent='正在核对保留事实…';
   try {
     const result=await send({type:'stories',artifactId});
     if(!open || generation!==serial || sequence!==storyRequest)return;
     if(!result?.ok){storyNotice.textContent=result?.message||result?.reason||'当前无法读取拾章';return;}
     renderStoryCards(storyContent,result.stories,{onNavigate:async ref=>{
       if(!open || generation!==serial)return;
       const response=await send({type:'story-navigate',ref,reading:readingState()});
       if(open && generation===serial && response?.ok===false)storyNotice.textContent=response.message||response.reason||'此对象当前不可追';
     }});
     storyNotice.textContent='';
   } catch(error) {
     if(generation===serial)storyNotice.textContent=error.message;
   } finally {
     if(sequence===storyRequest){storyBusy=false;readStories.disabled=false;}
   }
 }
 const readStories=button('因果拾章 · 读取 / 刷新',()=>requestStories());
 storyNotice.setAttribute('role','status');
 storyArea.append(el('summary','因果拾章'),readStories,storyNotice,storyContent);
 for(const [id,label] of TABS){
   const page=el('section');
   page.setAttribute('role','tabpanel');
   page.setAttribute('aria-label',label);
   pages[id]=page;
   body.append(page);
   const tab=button(label,()=>show(id));
   tab.setAttribute('role','tab');
   buttons[id]=tab;
   nav.append(tab);
 }
 pages.history.append(timeline.root,storyArea);
 shell.append(head,nav,notice,body);
 nav.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   const index=TABS.findIndex(([id])=>buttons[id]===event.target);
   if (index<0)return;
   const next=event.key==='Home' ? 0 : event.key==='End' ? TABS.length-1 :
     (index+(event.key==='ArrowRight' ? 1 : -1)+TABS.length)%TABS.length;
   event.preventDefault();
   show(TABS[next][0]);
   buttons[TABS[next][0]].focus();
 });
 function send(action) {
   return vm && request?.({...action,targetKey:vm.identity.key});
 }
 function readSection(section) {
   return projection?.({type:'section',section,targetKey:vm.identity.key})?.section;
 }
 function readingState() {
   return {open,active,scroll:body.scrollTop,timeline:timeline.state(),
     focus:doc.activeElement?.dataset?.biographyLink,storyOpen:storyArea.open};
 }
 function show(id,force=false){
   if(!pages[id] || (active===id && !force))return;
   if(active==='edit' && id!=='edit'){serial++;busy=false;draft=catalog=preview=null;operations=[];}
   active=id;
   for(const [key,page] of Object.entries(pages)){
     page.hidden=key!==id;
     buttons[key].setAttribute('aria-selected',String(key===id));
     buttons[key].tabIndex=key===id ? 0 : -1;
   }
   body.scrollTop=0;
   notice.textContent='';
   if(id==='history')refreshTimeline();
   else if(id==='edit')paintEdit();
   else paintSection(id);
 }
 function close(restoreFocus=false){
   if(!open)return false;
   open=false;
   shell.hidden=true;
   root.classList?.remove('g1-mingpu-host');
   draft=catalog=preview=null;
   operations=[];
   serial++;
   storyRequest++;
   storyBusy=false;
   readStories.disabled=false;
   storyArea.open=false;
   storyContent.replaceChildren();
   storyNotice.textContent='';
   for(const [id,page] of Object.entries(pages))if(id!=='history')page.replaceChildren();
   if(restoreFocus)(opener?.isConnected ? opener : root.querySelector?.('[data-g1-action="expand"]'))?.focus();
   opener=null;
   return true;
 }
 async function call(type){
   if(!request||busy||!vm)return null;
   busy=true;
   const generation=serial;
   try{
     const result=await send({type,draft,operations,authority});
     if(generation!==serial)return null;
     notice.textContent=result?.message||result?.reason||(result?.ok?'已完成':'操作未完成');
     return result;
   }catch(error){if(generation===serial)notice.textContent=error.message;return null;}
   finally{if(generation===serial)busy=false;}
 }
 function pairs(parent,rows){
   const dl=el('dl');
   for(const [label,value] of rows)dl.append(el('dt',label),el('dd',describe(value)));
   parent.append(dl);
 }
 function block(parent,title,rows){
   parent.append(el('h3',title));
   if(rows?.length)pairs(parent,rows);
   else parent.append(el('p','暂无保留记录'));
 }
 function refreshTimeline(){
   const result=projection?.({type:'biography',targetKey:vm.identity.key});
   if(result?.ok)timeline.render(result.timeline);
 }
 function paintSection(id) {
   const page=pages[id],m=readSection(id);
   page.replaceChildren();
   if(!m){page.append(el('p','当前档案不可考。'));return;}
   if(id==='fate'){
     const p=m.profile,observation=m.observation;
     block(page,'禀赋',[['灵根',p.root||m.legacyRoot],['体质',p.physique],['血脉',p.bloodlines],['本命卦',p.hexagram],
       ['根骨',p.attributes?.bone],['悟性',p.attributes?.comprehension],['神识',p.attributes?.perception],
       ['气运',m.fortune],['道心',m.mind],['性格',p.personality],['杂趣',p.hobbies],['状态',p.states],['道种',p.daoSeed],['经历特质',p.traits]]);
     block(page,'数值修正',observation.effects.map(effect=>[effect.label,Number(effect.value).toFixed(3)]));
     for(const mechanism of observation.mechanisms){
       const article=el('article',undefined,'g1-mingpu__mechanism');
       article.append(el('h3',mechanism.name+' · '+mechanismState(mechanism)),el('p',mechanism.description));
       pairs(article,[['来源',mechanism.source],['阶段',mechanism.stage],['传承',mechanism.inheritable?(mechanism.stable?'可遗传且已稳定':'标记可传承，稳定资格待满足'):'未取得遗传资格'],
         ['约束',mechanism.limit],['剩余',mechanism.remaining==null?'无定时期限':mechanism.remaining+' 日']]);
       for(const check of mechanism.checks)article.append(el('small',check.condition+' · '+(check.proven?'当前条件已满足':'需等实际行动才能判定')));
       page.append(article);
     }
     if(vm.permissions.canExport)page.append(button('导出生平',()=>onAction?.({type:'export',targetKey:vm.identity.key})));
   }else if(id==='practice'){
     block(page,'修炼现况',m.cultivation);
     block(page,'真实功法',m.techniques.map((item,i)=>[i===0?'主修':'辅修',item.name]));
     block(page,'技能与调度',m.skills.map((skill,i)=>['招式 '+(i+1),skill]));
     block(page,'携带法宝',m.artifacts.map((item,i)=>['携带 '+(i+1),item.name]));
     for (const artifact of m.artifacts.slice(0,3)) {
       if (!Number.isSafeInteger(artifact.id) || artifact.id <= 0) continue;
       page.append(button(`查阅「${artifact.name || '无名原物'}」履历`,()=>{
         show('history');storyArea.open=true;requestStories(artifact.id);
       }));
     }
   }else{
     const person=key=>m.people[key]||'不可考';
     block(page,'人间牵系',m.relations);
     for (const target of m.relationTargets || []) {
       page.append(button(`回访【${target.name}】`,()=>send({type:'relation-navigate',ref:target.ref,reading:readingState()})));
     }
     for(const row of m.bonds){
       const article=el('article');
       article.append(el('h3',row.name||row.id));
       pairs(article,[['对象',person(row.targetKey)],['来源',row.source||row.sourceScope],
         ['状态',row.dormant?'休眠':row.expiresDay!=null&&row.expiresDay<=m.day?'已到期':'活跃'],
         ['期限',row.expiresDay==null?'未载':'第 '+worldDay(row.expiresDay)+' 日']]);
       page.append(article);
     }
     block(page,'过往关系',m.ended.map(row=>[(row.name||row.id)+' · 至第 '+worldDay(row.endedDay??row.expiresDay)+' 日',person(row.targetKey)]));
     if(m.latest)block(page,'最近一次有代价互动',[['对象',person(m.latest.targetKey)],['付出',interactionCost(m.latest.cost)],['结果',m.latest.result]]);
     block(page,'遗传来源',m.dna ? [['双亲遗传',m.dna]] : []);
   }
 }
 function paintEdit(){const page=pages.edit;page.replaceChildren();const m=readSection('edit') || {};
 for (const edict of m.edicts || []) {
   const control=button(edict.title,()=>onAction?.({type:'edict',targetKey:vm.identity.key,edictId:edict.id}));
   control.dataset.g1Action='edict';control.dataset.edictId=edict.id;
   control.disabled=!edict.enabled;
   page.append(el('p',edict.description));
   if (edict.disabledReason) page.append(el('small',edict.disabledReason));
   page.append(control);
 }
 page.append(el('p','常规改命仅改变命格身份与基础禀赋。草稿以最新世界事实预览；相关字段变化须重新读取。天道敕改为独立操作，保留来源，不伪造自然治疗或传承资格。'));
 if(!m.enabled){page.append(button('启用万象塑命 Alpha',async()=>{const r=await call('enable');if(r?.ok){notice.textContent='已启用；请读取人物草稿';paintEdit();}}));return;}
 page.append(button('读取 / 刷新草稿',async()=>{const r=await call('begin');if(r?.ok){draft=r.draft;catalog=r.catalog;authority='player';operations=[];preview=null;paintEdit();}}));
 if(!draft){page.append(el('p','尚未建立草稿'));return;}
 const category=el('select'),search=el('input'),library=el('div',undefined,'g1-mingpu__library');search.type='search';search.placeholder='搜索词条';search.setAttribute('aria-label','搜索词条');category.setAttribute('aria-label','词条类别');
 for(const [field,label] of FIELDS){const o=el('option',label);o.value=field;category.append(o);}
 function add(field,value,op='set'){authority='player';if(operations.some(x=>x.op==='decree'))operations=[];if(MULTI.has(field)){let values=operations.filter(x=>x.field===field).at(-1)?.value||draft.profile[field]||[];values=values.map(x=>({id:x.id})).filter(x=>x.id!==value?.id);if(op!=='remove')values.push({id:value.id});operations=operations.filter(x=>x.field!==field);operations.push({op:'set',field,value:values});}else operations.push({op:'set',field,value});preview=null;renderDiff();renderRemovals();}
 function populate(){library.replaceChildren();const [field,,catalog]=FIELDS.find(x=>x[0]===category.value)||FIELDS[0];for(const e of (catalog?.[catalog]||[]).filter(x=>(catalog!=='experienceTraits'||(field==='traits'?['persistent','trait','special'].includes(x.category):x.category===(field==='states'?'state':'bond')))&&`${x.name} ${x.id} ${x.effectText||''}`.toLowerCase().includes((search.value||'').toLowerCase()))){const a=el('article');a.append(el('strong',e.name),el('p',describe(e.effectText||e.effect||e.description)),el('small',`效果接线：${e.implementation||'待核对'} · ${[e.limit,e.inheritance,e.exit,e.source,e.conditionalEffects?.map(c=>c.condition).join('、')].filter(Boolean).join(' · ')}`));const locked=e.editable===false;const b=button(locked?'尚未接入':MULTI.has(field)?'加入草稿':'替换草稿',()=>{const value={id:e.id};add(field,value,MULTI.has(field)?'add':'set');});b.disabled=locked;a.append(b);library.append(a);}}
 category.addEventListener('change',populate);search.addEventListener('input',populate);page.append(category,search,library);
 const removals=el('div');function renderRemovals(){removals.replaceChildren(el('h3','草稿当前条目 · 可移除后替换'));const profile=structuredClone(draft.profile);for(const o of operations){if(o.op==='decree')continue;if(o.op==='set')profile[o.field]=o.value;else if(o.op==='add'){profile[o.field]=profile[o.field].filter(x=>x.id!==o.value.id);profile[o.field].push(o.value);}else profile[o.field]=profile[o.field].filter(x=>x.id!==o.id);}for(const [field,label]of FIELDS){const values=MULTI.has(field)?profile[field]||[]:profile[field]?[profile[field]]:[];for(const x of values)removals.append(button(`移除${label}：${describe(x)}`,()=>add(field,MULTI.has(field)?x:null,MULTI.has(field)?'remove':'set')));}}page.append(removals);
 const attributeBox=el('div');attributeBox.append(el('h3','基础禀赋'));
 const attrs={};for(const [key,label]of [['bone','根骨'],['comprehension','悟性'],['perception','神识']]){const input=el('input');input.type='number';input.min='0';input.max='100';input.value=String(draft.profile?.attributes?.[key]??50);input.setAttribute('aria-label',label);attrs[key]=input;attributeBox.append(el('label',label),input);}
 attributeBox.append(button('加入属性草稿',()=>add('attributes',Object.fromEntries(Object.entries(attrs).map(([k,v])=>[k,Number(v.value)])))));
 const roots=el('div');roots.append(el('h3','灵根通道'));const channels=[];for(const [id,label]of [['metal','金'],['wood','木'],['water','水'],['fire','火'],['earth','土']]){const check=el('input');check.type='checkbox';check.checked=draft.profile?.root?.elements?.includes(id)||false;channels.push([id,check]);const labelEl=el('label',label);labelEl.append(check);roots.append(labelEl);}
 const rootPurity=el('input');rootPurity.type='number';rootPurity.min='0';rootPurity.max='100';rootPurity.value=String(draft.profile?.root?.purity??50);rootPurity.setAttribute('aria-label','灵根纯度');roots.append(rootPurity,button('加入灵根草稿',()=>add('root',{elements:channels.filter(([,c])=>c.checked).map(([id])=>id),purity:Number(rootPurity.value),natural:false,heavenly:false})));page.append(attributeBox,roots);
 const decree=el('fieldset');decree.append(el('legend','天道敕改 · 自由观世'),el('p','无需统一天机费用。敕改不会增加自然治疗次数或伪造修行经历；仍需预览并提交。'));
 function command(op){authority='decree';operations=[{op:'decree',...op}];preview=null;renderDiff();}
 if(['yin_block','yang_block'].includes(draft.profile.physique?.id))decree.append(button('敕令开脉',()=>command({action:'open_meridians'})));
 for(const state of draft.profile.states||[])decree.append(button(`敕令洗去：${describe(state)}`,()=>command({action:'remove_state',id:state.id})));
 for(const blood of draft.profile.bloodlines||[])decree.append(button(`敕令${blood.latent?'显化':'潜隐'}：${describe(blood)}`,()=>command({action:'set_bloodline_visibility',id:blood.id,latent:!blood.latent})));
 const grant=el('select');grant.setAttribute('aria-label','敕赐血脉');for(const row of catalog?.bloodlines||[]){const option=el('option',row.name);option.value=row.id;grant.append(option);}
 decree.append(grant,button('敕赐初阶血脉',()=>{if(grant.value)command({action:'grant_bloodline',id:grant.value,grade:1,purity:50,latent:false});}));page.append(decree);
 const diff=el('div',undefined,'g1-mingpu__diff'),actions=el('div',undefined,'g1-mingpu__actions');
 const commit=button('提交改命',async()=>{if(!preview?.ok||!operations.length||busy)return;commit.disabled=true;const r=await call('commit');if(r?.ok){draft=null;operations=[];preview=null;paintEdit();}else{preview=null;renderDiff();}});
 function renderDiff(){diff.replaceChildren(el('h3',`${authority==='decree'?'天道敕改':'常规改命'}草稿 · ${operations.length} 项变化`));for(const o of operations)diff.append(el('p',operationTitle(o,catalog)));if(preview?.ok)for(const row of preview.diff||[])pairs(diff,[[fieldTitle(row.field),`${catalogValue(row.before,catalog)} → ${catalogValue(row.after,catalog)}`]]);if(preview)diff.append(el('p',preview.ok?`校验通过 · 代价 ${describe(preview.cost??'以提交回执为准')}`:`无法提交：${preview.reason||describe(preview.errors)}`));commit.disabled=!preview?.ok||!operations.length;}
 actions.append(button('撤销草稿更改',()=>{operations=[];preview=null;renderDiff();renderRemovals();}),button('预览并校验',async()=>{if(!operations.length)return;preview=await call('preview');renderDiff();}),commit);page.append(diff,actions);populate();renderDiff();renderRemovals();
 }
 return {
   open(section='history',state=null){
     if(!vm)return;
     if(!open)opener=doc.activeElement;
     open=true;
     root.append(shell);
     shell.hidden=false;
     root.classList?.add('g1-mingpu-host');
     title.textContent=vm.identity.name+' · 命簿';
     subtitle.textContent=[vm.header?.realm,vm.location].filter(Boolean).join(' · ');
     show(state?.active || section,true);
     if(state){
       timeline.restore(state.timeline);
       storyArea.open=!!state.storyOpen;
       body.scrollTop=state.scroll;
     }
     const focus=state?.focus && [...body.querySelectorAll('[data-biography-link]')]
       .find(node=>node.dataset.biographyLink===state.focus);
     (focus || buttons[active]).focus?.();
   },
   readingState,
   close,
   render(next){
     const changed=vm?.identity.key!==next?.identity?.key||vm?.identity.incarnation!==next?.identity?.incarnation||
       vm?.identity.identitySince!==next?.identity?.identitySince;
     vm=next;
     if(changed){close();return;}
     if(open && active==='history')refreshTimeline();
   },
   destroy(){close();serial++;shell.remove();root.classList?.remove('g1-mingpu-host');},
 };
}
