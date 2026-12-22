import { canAccess } from '../../core/mapAccess.js';
import { beginBreakdown, endBreakdown } from '../../dev/frameBreakdown.js';
import { readEyeField, readEyeObjects } from './eyeFacts.js';

function buildProjection(sandbox, world, width, height) {
  const realmView = sandbox.getRealmViewState?.();
  const allowed = (x, y) => canAccess(world, x, y)
    && !(realmView?.open && realmView.region?.contains(x, y));
  const adapter = sandbox.render3d;
  if (!adapter?.active) {
    return (x, y, anchor) => {
      if (!allowed(x, y)) return null;
      const [sx, sy] = sandbox.camera.tileScreen(x, y, world.height[world.idx(Math.floor(anchor?.x ?? x), Math.floor(anchor?.y ?? y))]);
      return { x: sx, y: sy };
    };
  }
  const host = adapter.renderer, stage = host.stages.get('mortal');
  if (host.activePlane !== 'mortal' || host.world !== world || !stage) return null;
  const camera = host.cameraRig.camera, point = camera.position.clone();
  return (x, y, anchor) => {
    if (!allowed(x, y)) return null;
    const p = host.coordinates.worldToRender(x, y, stage.elevation.at(anchor?.x ?? x, anchor?.y ?? y) + .12);
    point.set(p.x, p.y, p.z).project(camera);
    if (point.z < -1 || point.z > 1) return null;
    return { x: (1 + point.x) * width / 2, y: (1 - point.y) * height / 2 };
  };
}

// A grudge uses horizontal distance. Project its radius at the person's
// elevation so steep ridges do not fold the circle over itself. Area laws
// still follow the actual ground. Visibility is checked at every sample.
function ringPath(ctx, ring, project, anchor) {
  let prior = false;
  ctx.beginPath();
  for (let i = 0; i <= 36; i++) {
    const angle = i * Math.PI / 18;
    const p = project(ring.x + Math.cos(angle) * ring.radius, ring.y + Math.sin(angle) * ring.radius, anchor);
    if (p) {
      if (prior) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    prior = !!p;
  }
  ctx.strokeStyle = ring.color; ctx.lineWidth = ring.dashed ? 1.6 : 1.15;
  ctx.setLineDash(ring.dashed ? [6, 4] : []);
  ctx.stroke();
}

export function createEyeLayer(sandbox, stage, doc = document) {
  const canvas = doc.createElement('canvas');
  canvas.id = 'inkEyeLayer'; canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true'); stage.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  let lastDraw = -Infinity, lastSnapshot = -Infinity, lastField = '', cursor = null, objects = null, field = null;
  const labelBoxes = [];
  function draw(now, mode, person, preview) {
    const world = sandbox.world;
    const plane = sandbox.render3d?.active ? sandbox.render3d.renderer.activePlane : 'mortal';
    const showEye = mode !== 'scenery';
    if (!ctx || !world || sandbox.committedAuthorityAvailable?.() === false || (!showEye && !preview) || plane !== 'mortal') { canvas.hidden = true; return; }
    const changed = cursor?.world !== world || cursor?.mode !== mode || cursor?.person !== person;
    if (!canvas.hidden && now - lastDraw < .09 && (!showEye || !changed)) return;
    if (showEye && (changed || now - lastSnapshot >= .5)) {
      const boundsRev = world.mapProgress?.stage || 0;
      const key = `${mode}:${boundsRev}:${mode === 'qi' ? world.revision : Math.floor(world.day / 30)}`;
      if (changed || key !== lastField) field = readEyeField(world, mode);
      objects = readEyeObjects(world, mode, person);
      lastField = key; lastSnapshot = now; cursor = { world, mode, person };
    }
    lastDraw = now;
    const { width, height } = stage.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const plot = buildProjection(sandbox, world, width, height);
    if (!plot) { canvas.hidden = true; return; }
    const pixelRatio = Math.min(2, doc.defaultView?.devicePixelRatio || 1);
    const targetWidth = Math.round(width * pixelRatio), targetHeight = Math.round(height * pixelRatio);
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth; canvas.height = targetHeight;
    }
    canvas.hidden = false;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (preview) {
      ctx.globalAlpha = 1;
      ringPath(ctx, preview, plot);
    }
    if (!showEye) return;
    const size = Math.max(2, Math.min(6, width / 180));
    for (const cell of field.cells) {
      const p = plot(cell.x, cell.y);
      if (!p || p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
      ctx.globalAlpha = mode === 'qi' ? Math.min(.53, .045 + cell.value * .37) : .40;
      ctx.fillStyle = cell.color; ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.globalAlpha = .8;
    for (const ring of objects.rings) {
      if (mode === 'bonds' && !plot(ring.x, ring.y)) continue;
      ringPath(ctx, ring, plot, mode === 'bonds' ? ring : null);
    }
    ctx.setLineDash([5, 3]); ctx.lineWidth = 1.4;
    for (const link of objects.links) {
      const a = plot(link.from.x, link.from.y), b = plot(link.to.x, link.to.y);
      if (!a || !b) continue;
      if (link.close) { ctx.setLineDash([]); ctx.lineWidth = 2.2; }
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = link.color; ctx.stroke();
      if (link.close) { ctx.setLineDash([5, 3]); ctx.lineWidth = 1.4; }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.font = '600 12px "Source Han Serif SC", Microsoft YaHei, serif';
    labelBoxes.length = 0;
    // There are at most nine bond markers. Keep the names clear of both
    // endpoints, even at the full-world scale after a renderer switch.
    const pins = mode === 'bonds' ? objects.marks.map(mark => plot(mark.x, mark.y)) : null;
    for (let i = 0; i < objects.marks.length; i++) {
      const mark = objects.marks[i];
      const p = pins ? pins[i] : plot(mark.x, mark.y);
      if (!p || p.x < 4 || p.x > width - 4 || p.y < 4 || p.y > height - 4) continue;
      ctx.fillStyle = mark.color; ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fill();
      if (!mark.name || labelBoxes.length >= (width < 550 ? 9 : 20)) continue;
      const wide = ctx.measureText(mark.name).width + 8;
      let left = p.x + 6, top = p.y - 14;
      const overlaps = () => left < 0 || left + wide > width || top < 0 || top + 17 > height ||
        labelBoxes.some(b => left < b.right && left + wide > b.left && top < b.top + 17 && top + 17 > b.top) ||
        pins?.some(q => q && q.x > left - 4 && q.x < left + wide + 4 && q.y > top - 4 && q.y < top + 20);
      if (overlaps()) {
        if (!pins) continue;
        left = p.x - 6 - wide;
        if (overlaps()) { left = p.x + 6; top = p.y + 6; }
        if (overlaps()) { left = p.x - 6 - wide; }
        if (overlaps()) { left = p.x - wide / 2; top = p.y - 24; }
        if (overlaps()) { top = p.y + 8; }
        if (overlaps()) continue;
      }
      labelBoxes.push({ left, right: left + wide, top });
      ctx.fillStyle = '#f7efd8ed'; ctx.fillRect(left, top, wide, 16);
      ctx.fillStyle = mark.color; ctx.fillText(mark.name, left + 4, top + 12);
    }
  }
  return {
    frame(now, mode, person, preview) {
      if (mode === 'scenery' && !preview && canvas.hidden) return;
      const token = beginBreakdown('render.heaven-eye');
      try { draw(now, mode, person, preview); } finally { endBreakdown(token); }
    },
    dispose() { canvas.remove(); cursor = null; field = null; objects = null; },
  };
}
