import { createScrollGpu } from './scrollGpu.js';
import { getCommittedFrame } from '../presentation/readView/committedStore.js';
import { personIdentitySince } from '../wanxiang/storyFacts.js';

// The experiment has no clock or world of its own. Paused demand mode
// freezes decorative animation only; input and the authoritative tick still run.
export function createScrollTrial(sb, search = globalThis.location?.search) {
  const params = new URLSearchParams(search), arm = params.get('scroll');
  if (!/^c[1-5]$/.test(arm || '')) return null;
  const gpu = arm === 'c5' ? createScrollGpu() : null;
  if (gpu) sb.camera.relief = false;
  let last = [], epoch = 0, panel, owner;
  const wake = () => { epoch++; };
  for (const type of ['pointerdown','pointerup','pointermove','pointerleave','wheel','keydown','click','resize','change','visibilitychange']) {
    window.addEventListener(type, wake, { capture:true, passive:true });
  }
  for (const type of ['webglcontextlost','webglcontextrestored']) gpu?.canvas.addEventListener(type,wake);
  function close() { panel?.remove(); panel = owner = null; }
  function open(ref) {
    if (owner !== sb.world || sb.committedAuthorityAvailable() === false) return close();
    const actor = owner.entities.find(e => e.id === ref.id && e.hp > 0 &&
      (e.incarnation ?? 1) === ref.incarnation && personIdentitySince(e) === ref.identitySince);
    close();
    if (!actor || !sb.camera.canAccess(actor.x, actor.y)) return sb.notify('此人已离开，请重新查阅命簿。');
    sb.camera.focusOn(actor.x, actor.y, { zoom: Math.max(9, sb.camera.zoom), duration:0 });
    sb.g1.open({ plane:'mortal', entityId:actor.id }, { focus:false });
  }
  return {
    arm, gpu, demand:params.get('demand') === '1', draws:0, skipped:0,
    beforeDraw() {
      if (panel && (sb.world !== owner || !sb.tool.readonly || sb.selection || sb.camera.zoom > 5)) close();
      const c = sb.camera, p = sb.pointer;
      const idle = this.demand && !sb.speedIndex && !sb.render3d?.active && !sb.dirty &&
        !p.down && !p.panning && !sb.focusPulses.length && !sb.tracePulses.length && !sb.stage.fx.items.length;
      const stamp = idle ? [sb.world,getCommittedFrame(sb.world)?.commitSequence,c.x,c.y,c.zoom,c.relief,
        sb.canvas.width,sb.canvas.height,sb.world.day,sb.selection,sb.selected,sb.showGrid,sb.showWarLines,
        sb.toolId,sb.brushRadius,p.inside,p.x,p.y,epoch] : [];
      if (idle && last.length && stamp.every((v,i) => Object.is(v,last[i]))) {
        this.skipped++;
        return false;
      }
      last = stamp;
      this.draws++;
      return true;
    },
    inspect() {
      if (!gpu || gpu.stats.status !== 'gpu' || sb.camera.zoom > 5) return false;
      const t = sb.hoverTile, view = sb.getRealmViewState();
      if (view.open && view.region.contains(t.x,t.y)) return false;
      const refs = gpu.rosterAt(sb.world,sb.camera.toWorldX(sb.pointer.x),sb.camera.toWorldY(sb.pointer.y));
      close();
      if (!refs.length) return false;
      owner = sb.world;
      if (refs.length === 1) { open(refs[0]); return true; }
      panel = document.createElement('section');
      panel.id = 'inkScrollRoster';
      panel.style.cssText = 'position:fixed;z-index:200;left:50%;bottom:14%;transform:translateX(-50%);width:min(320px,82vw);max-height:42vh;overflow:auto;background:#f3ebd6;color:#382f24;border:3px double #5b4936;padding:12px;box-shadow:0 6px 22px #241c1755';
      const button = (text, action) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = text; b.onclick = action;
        b.style.cssText = 'display:block;width:100%;min-height:36px;color:inherit;background:none;border:none;border-bottom:1px solid #79654955;font:inherit;text-align:left;cursor:pointer';
        panel.append(b);
      };
      button('此处共 ' + refs.length + ' 人 · 关闭名册',close);
      for (const ref of refs) button((ref.name || '无名氏')+' · 第 '+ref.incarnation+' 世 · #'+ref.id,()=>open(ref));
      document.body.append(panel);
      return true;
    }
  };
}
