import { characterDate } from './characterCardFormat.js';
const FIRST_PAGE = 6;
const FILTERS = [['all','全部经历'],['site','探访'],['artifact','原物'],['people','因缘']];
const linkLabel = ref => ({person:'追踪此人',site:'查原址',artifact:'查看原物',settlement:'查看故里'})[ref?.kind] || '查此处';

export function createBiographyTimeline(doc, {onNavigate} = {}) {
  function el(tag, text, className) {
    const node=doc.createElement(tag);
    if (text != null) node.textContent=text;
    if (className) node.className=className;
    return node;
  }
  const root=el('div',null,'g1-biography');
  const tools=el('div',null,'g1-biography__tools');
  const coverage=el('p',null,'g1-biography__coverage');
  const select=el('select');
  select.setAttribute('aria-label','筛选生平');
  for (const [id,label] of FILTERS) {
    const option=el('option',label);
    option.value=id;
    select.append(option);
  }
  const more=el('button','展开其余记录');
  more.type='button';
  const outcomes=el('p',null,'g1-biography__notice');
  outcomes.setAttribute('role','status');
  const list=el('ol',null,'g1-biography__entries');
  tools.append(coverage,select);
  root.append(tools,list,more,outcomes);
  let timeline=null, all=false;
  const displayed=new Map();

  function createEntry(entry) {
    const node=el('li',null,'g1-biography__entry');
    node.dataset.biographyKey=entry.key;
    if (entry.boundary) node.classList.add('g1-biography__entry--boundary');
    node.append(el('time',characterDate(entry.day)));
    const body=el('div');
    body.append(el('p',entry.text));
    if (entry.ref) {
      const link=el('button',linkLabel(entry.ref));
      link.type='button';
      link.dataset.biographyLink=entry.key;
      link.addEventListener('click',async () => {
        const result=await onNavigate?.(entry.key);
        if (node.isConnected && result?.ok === false) outcomes.textContent=result.reason || '原对象当前失考';
      });
      body.append(link);
    }
    const sources=el('details');
    sources.append(el('summary',entry.sources.length > 1 ? '查看同一事实的来源' : '查看来源'));
    for (const proof of entry.sources) {
      sources.append(el('p',[`${proof.label} · ${proof.text}`,proof.place].filter(Boolean).join(' · ')));
      if (proof.key) sources.append(el('code',proof.key));
    }
    body.append(sources);
    node.append(body);
    return node;
  }
  function paint() {
    if (!timeline) return;
    const total=timeline.entries.length, filter=select.value || 'all';
    const matching=filter === 'all' ? timeline.entries : timeline.entries.filter(entry => entry.group === filter);
    const visible=all ? matching : matching.slice(0,FIRST_PAGE);
    const repeatedDays=new Set();
    const byDay=new Set();
    for (const entry of visible) {
      if (entry.day == null) continue;
      const day=Math.floor(entry.day);
      if (byDay.has(day)) repeatedDays.add(day);
      byDay.add(day);
    }
    const summary=`保留 ${total} 条 · 人物日志 ${timeline.logCount} 条`;
    const text=repeatedDays.size ? `${summary} · 同日记录并列` : summary;
    if (coverage.textContent !== text) coverage.textContent=text;
    const wanted=new Set(visible.map(entry => entry.key));
    for (const [key,row] of displayed) {
      if (!wanted.has(key)) { row.node.remove(); displayed.delete(key); }
    }
    for (const [index,entry] of visible.entries()) {
      const signature=JSON.stringify(entry);
      let row=displayed.get(entry.key);
      if (row?.signature !== signature) {
        const node=createEntry(entry);
        if (row) {
          node.querySelector('details').open=row.node.querySelector('details').open;
          row.node.replaceWith(node);
        }
        row={node,signature};
        displayed.set(entry.key,row);
      }
      if (list.children[index] !== row.node) list.insertBefore(row.node,list.children[index] || null);
    }
    more.hidden=matching.length <= FIRST_PAGE;
    const label=all ? '只看近期转折' : `展开其余 ${Math.max(0,matching.length-FIRST_PAGE)} 条`;
    if (more.textContent !== label) more.textContent=label;
    const status=visible.length ? '' : '这一栏暂无保留记录。';
    if (outcomes.textContent !== status) outcomes.textContent=status;
  }
  select.addEventListener('change',() => {all=false;paint();});
  more.addEventListener('click',() => {all=!all;paint();});
  return {
    root,
    render(next) { if (next === timeline) return; timeline=next; paint(); },
    state() {
      return {filter:select.value || 'all',all,expanded:[...displayed].filter(([,row]) => row.node.querySelector('details').open).map(([key])=>key)};
    },
    restore(state) {
      if (!state) return;
      select.value=state.filter;
      all=state.all;
      paint();
      for (const key of state.expanded || []) {
        const details=displayed.get(key)?.node.querySelector('details');
        if (details) details.open=true;
      }
    },
  };
}
