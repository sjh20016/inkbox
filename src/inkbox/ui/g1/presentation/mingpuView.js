import { mechanismState, worldDay, catalogValue, interactionCost } from './mingpuFacts.js';
import { createBiographyTimeline } from './biographyTimelineView.js';
import { renderStoryCards } from '../../storyCardsView.js';

const TABS = [['history','生平'],['fate','档案'],['practice','修持'],['bonds','因缘']];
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
 let vm=null,open=false,active='history';
 let serial=0,opener=null,storyRequest=0,storyBusy=false;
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
   active=id;
   for(const [key,page] of Object.entries(pages)){
     page.hidden=key!==id;
     buttons[key].setAttribute('aria-selected',String(key===id));
     buttons[key].tabIndex=key===id ? 0 : -1;
   }
   body.scrollTop=0;
   notice.textContent='';
   if(id==='history')refreshTimeline();
   else paintSection(id);
 }
 function close(restoreFocus=false){
   if(!open)return false;
   open=false;
   shell.hidden=true;
   root.classList?.remove('g1-mingpu-host');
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
     if(request && m.canEnableWanxiang){
       const enable=button('启用万象塑命 Alpha',async()=>{
         if(!open || active!=='fate' || !page.contains(enable))return;
         const generation=serial;
         enable.disabled=true;
         try{
           const result=await send({type:'enable'});
           if(generation!==serial || active!=='fate')return;
           if(result?.ok){
             paintSection('fate');
             buttons.fate.focus();
           }
           notice.textContent=result?.message||result?.reason||(result?.ok?'万象已启用':'当前无法启用万象');
         } catch(error){
           if(generation===serial && active==='fate')notice.textContent=error.message;
         } finally{enable.disabled=false;}
       });
       page.append(enable);
     }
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
     const requested=state?.active || section;
     show(requested==='edit'?'fate':Object.hasOwn(pages,requested)?requested:'history',true);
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
