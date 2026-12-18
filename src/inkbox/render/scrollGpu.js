import { TERRAIN_INFO } from '../core/config.js';
import { renderFrame } from '../presentation/readView/index.js';
import { assertCommittedLegacyReadAllowed } from '../presentation/readView/committedRegistry.js';
import { TERRAIN_LAYERS, subscribeTerrainChanges, readTerrainChanges, disposeTerrainSubscription } from '../world/terrainChanges.js';
import { ACTIVE } from '../world/transitState.js';
import { personRef } from '../wanxiang/storyFacts.js';
import { hexToRgb, INK_RGB } from './palette.js';

const PAGE = 64;
const BUCKET = 4;
const NEAR_ZOOM = 5;
const MAX_PICK_RADIUS = 6;

const PROJECT = `
  uniform vec2 uOrigin, uExtent;
  vec4 project(vec2 world) {
    vec2 p = (world - uOrigin) / uExtent;
    return vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  }
`;
const MAP_VERTEX = `#version 300 es
  ${PROJECT}
  uniform vec2 uSize;
  out vec2 vUv;
  void main() {
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
    gl_Position = project(corner * uSize);
    vUv = corner;
  }
`;
const MAP_FRAGMENT = `#version 300 es
  precision mediump float;
  uniform sampler2D uMap;
  in vec2 vUv;
  out vec4 oColor;
  void main() { oColor = texture(uMap, vUv); }
`;
const POINT_VERTEX = `#version 300 es
  ${PROJECT}
  uniform float uDpr;
  layout(location=0) in vec3 aPoint;
  layout(location=1) in vec3 aColor;
  out vec3 vColor;
  void main() {
    gl_Position = project(aPoint.xy);
    gl_PointSize = aPoint.z * uDpr;
    vColor = aColor;
  }
`;
const POINT_FRAGMENT = `#version 300 es
  precision mediump float;
  in vec3 vColor;
  out vec4 oColor;
  void main() {
    float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
    if (distanceFromCenter > 0.5) discard;
    oColor = vec4(mix(vec3(0.95, 0.91, 0.81), vColor,
      step(distanceFromCenter, 0.37)), 1.0);
  }
`;

function program(gl, vertex, fragment) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      gl.deleteProgram(result);
      throw new Error(message);
    }
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(result);
    gl.deleteProgram(result);
    throw new Error(message);
  }
  return { result, origin: gl.getUniformLocation(result, 'uOrigin'), extent: gl.getUniformLocation(result, 'uExtent') };
}

function resources(gl) {
  const map = program(gl, MAP_VERTEX, MAP_FRAGMENT);
  const points = program(gl, POINT_VERTEX, POINT_FRAGMENT);
  map.size = gl.getUniformLocation(map.result, 'uSize');
  points.dpr = gl.getUniformLocation(points.result, 'uDpr');
  const mapTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, mapTexture);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  for (const filter of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
  const pointBuffer = gl.createBuffer();
  const pointVao = gl.createVertexArray();
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  gl.bindVertexArray(null);
  return { map, points, mapTexture, pointBuffer, pointVao };
}

function basePalette() {
  return TERRAIN_INFO.map(t => t.color.map((channel, i) => Math.round(channel * .88 + INK_RGB.paper[i] * .12)));
}
const PALETTE = basePalette();
const FIRE = [196, 81, 39];
const FLOOD = [63, 142, 166];

function updatePage(gl, world, geometry, page, colors, scratch) {
  const { x, y, w, h } = page;
  let offset = 0, changed = !page.pixels;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const i = row * world.w + col;
      const type = geometry.type[i];
      const base = PALETTE[type] || INK_RGB.paper;
      const owner = world.territory?.[i];
      const ownerColor = owner && colors.get(owner);
      const frontier = ownerColor && (
        (col > 0 && world.territory[i - 1] !== owner) ||
        (row > 0 && world.territory[i - world.w] !== owner) ||
        (col + 1 < world.w && world.territory[i + 1] !== owner) ||
        (row + 1 < world.h && world.territory[i + world.w] !== owner));
      const tint = ownerColor ? frontier ? .45 : .17 : 0;
      const fire = geometry.fire[i] > .06 ? Math.min(.83, .2 + geometry.fire[i]) : 0;
      const flood = geometry.water[i] >= .02 &&
        (!TERRAIN_INFO[type]?.water || world.nature?.floods?.has(i)) ? .57 : 0;
      const hazard = fire ? FIRE : FLOOD;
      const intensity = fire || flood;
      for (let c = 0; c < 3; c++) {
        const ground = ownerColor ? base[c] + (ownerColor[c] - base[c]) * tint : base[c];
        const value = Math.round(ground + (hazard[c] - ground) * intensity);
        if (page.pixels?.[offset] !== value) changed = true;
        scratch[offset++] = value;
      }
      scratch[offset++] = 255;
    }
  }
  if (!changed) return 0;
  if (!page.pixels) page.pixels = new Uint8Array(w * h * 4);
  page.pixels.set(scratch.subarray(0, w * h * 4));
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, page.pixels);
  return page.pixels.byteLength;
}

const intersects = (page, rect) => page.x <= rect.x1 && page.y <= rect.y1 &&
  page.x + page.w > rect.x0 && page.y + page.h > rect.y0;
const ENTITY_COLOR = [.24, .25, .2];
const GROUP_COLOR = [.32, .29, .21];
const WANLING_COLOR = [.15, .39, .27];
const WRAITH_COLOR = [.28, .28, .52];
const VILLAGE_COLOR = [.51, .16, .11];
const TRANSIT_COLOR = [.16, .34, .63];
function buildMarks(world, frame, camera) {
  const points = [], groups = new Map(), markers = [];
  const add = (x, y, diameter, color) => points.push(x, y, diameter, ...color);
  const canSee = (x, y) => Number.isFinite(x) && Number.isFinite(y) &&
    x >= 0 && y >= 0 && x < world.w && y < world.h && camera.canAccess(x, y);
  // ReadFrame owns positions and names. Its schema has no incarnation, so
  // resolve identity at this same synchronous committed boundary.
  assertCommittedLegacyReadAllowed(world);
  const actorsById = new Map(world.entities.filter(Boolean).map(actor => [actor.id, actor]));
  for (const actor of frame.entities) {
    if (actor.hp <= 0 || !canSee(actor.x, actor.y)) continue;
    const ref = personRef(frame.plane, actorsById.get(actor.id));
    if (!ref) continue;
    const bx = Math.floor(actor.x / BUCKET), by = Math.floor(actor.y / BUCKET);
    const key = bx + by * Math.ceil(world.w / BUCKET);
    let people = groups.get(key);
    if (!people) groups.set(key, people = []);
    people.push({ ...ref, name: actor.name, x: actor.x, y: actor.y });
  }
  for (const people of groups.values()) {
    // For a group use the mean of its real coordinates. Show solo actors at
    // their own positions. The roster follows the same positions as the dots.
    const x = people.reduce((sum, p) => sum + p.x, 0) / people.length;
    const y = people.reduce((sum, p) => sum + p.y, 0) / people.length;
    const diameter = people.length > 1 ? Math.min(12, 6 + Math.log2(people.length)) : 4;
    add(x, y, diameter, people.length > 1 ? GROUP_COLOR : ENTITY_COLOR);
    markers.push({ x, y, diameter, people });
  }
  for (const e of frame.wanling.units) if (e.hp > 0 && canSee(e.x, e.y)) add(e.x, e.y, 4, WANLING_COLOR);
  for (const e of frame.wraiths) if (canSee(e.x, e.y)) add(e.x, e.y, 4, WRAITH_COLOR);
  for (const v of world.villages) {
    const x = v.x + .5, y = v.y + .5;
    if (canSee(x, y)) add(x, y, 9, VILLAGE_COLOR);
  }
  for (const j of world.transit?.journeys || []) {
    const { x, y } = j.position;
    if (ACTIVE.includes(j.status) && canSee(x, y)) add(x, y, 8, TRANSIT_COLOR);
  }
  return { points: new Float32Array(points), markers };
}

export function createScrollGpu() {
  const canvas = document.createElement('canvas');
  const stats = { status: 'pending', draws: 0, calls: 0, triangles: 0, uploads: 0, uploadBytes: 0,
    fullUploads: 0, pageCandidates: 0, markers: 0, markerUploads: 0, markerUploadBytes: 0, visibleTiles: 0,
    coveredPixels: 0, transparentLayers: 0, contextLosses: 0, contextRestores: 0 };
  const scratch = new Uint8Array(PAGE * PAGE * 4);
  let gl, gpu, pages, subscription, lastFrame, pointCount = 0, markers = [], renderedFrame, renderedWorld, renderedZoom;
  let world, previousGeometry, territoryRevision, fault = false;
  function resetWorld() {
    disposeTerrainSubscription(subscription);
    subscription = null;
    world = null;
    previousGeometry = null;
    pages = null;
    lastFrame = null;
    renderedFrame = null;
    renderedWorld = null;
    pointCount = 0;
    markers = [];
  }
  const onLost = event => {
    event.preventDefault();
    gpu = null;
    stats.contextLosses++;
    stats.status = 'context-lost';
    resetWorld();
  };
  const onRestore = () => {
    fault = false;
    stats.contextRestores++;
    stats.status = 'restored';
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestore);
  function configureProgram(state, camera) {
    gl.useProgram(state.result);
    gl.uniform2f(state.origin, camera.toWorldX(0), camera.toWorldY(0));
    gl.uniform2f(state.extent, camera.viewW / camera.zoom, camera.viewH / camera.zoom);
  }
  function bindWorld(next) {
    resetWorld();
    world = next;
    subscription = subscribeTerrainChanges(next);
    pages = [];
    territoryRevision = undefined;
    for (let y = 0; y < next.h; y += PAGE) {
      for (let x = 0; x < next.w; x += PAGE) {
        pages.push({ x, y, w: Math.min(PAGE, next.w - x), h: Math.min(PAGE, next.h - y), pixels: null });
      }
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, world.w, world.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Failed to allocate the scroll texture');
  }
  return {
    canvas,
    stats,
    draw(sb, ctx) {
      renderedFrame = null;
      const { world: next, camera, dpr } = sb;
      if (camera.zoom > NEAR_ZOOM || camera.relief) {
        stats.status = 'near-canvas';
        return false;
      }
      if (fault || gl?.isContextLost()) return false;
      try { assertCommittedLegacyReadAllowed(next); }
      catch { return false; }
      const frame = renderFrame(next, 'mortal');
      if (!frame?.geometry || camera.viewW <= 0 || camera.viewH <= 0) return false;
      const width = Math.round(camera.viewW * dpr), height = Math.round(camera.viewH * dpr);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      try {
        if (!gl) {
          gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false,
            depth: false, stencil: false, preserveDrawingBuffer: false });
          if (!gl) {
            fault = true;
            stats.status = 'no-webgl2';
            return false;
          }
        }
        gpu ??= resources(gl);
        gl.bindTexture(gl.TEXTURE_2D, gpu.mapTexture);
        const first = world !== next;
        if (first) bindWorld(next);
        const geometry = frame.geometry;
        const changes = readTerrainChanges(subscription);
        const layersChanged = !previousGeometry || geometry.type !== previousGeometry.type ||
          geometry.water !== previousGeometry.water || geometry.fire !== previousGeometry.fire;
        const territoryChanged = territoryRevision !== next.terrRev;
        const full = first || (layersChanged && (!changes || changes.full)) || territoryChanged;
        const regions = changes?.regions?.filter((r, index) => r && ['type', 'water', 'fire'].includes(TERRAIN_LAYERS[index]));
        if (full || (layersChanged && regions?.length)) {
          const colors = new Map(next.factions.filter(f => /^#[0-9a-f]{6}$/i.test(f.color))
            .map(f => [f.id, hexToRgb(f.color)]));
          let uploadedPages = 0;
          for (const page of pages) {
            if (!full && !regions.some(rect => intersects(page, rect))) continue;
            stats.pageCandidates++;
            const bytes = updatePage(gl, next, geometry, page, colors, scratch);
            if (bytes) {
              uploadedPages++;
              stats.uploads++;
              stats.uploadBytes += bytes;
            }
          }
          if (uploadedPages === pages.length) stats.fullUploads++;
          if (uploadedPages && gl.getError() !== gl.NO_ERROR) throw new Error('Failed to upload scroll pages');
        }
        territoryRevision = next.terrRev;
        previousGeometry = geometry;
        if (frame !== lastFrame) {
          const marks = buildMarks(next, frame, camera);
          markers = marks.markers;
          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.pointBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, marks.points, gl.DYNAMIC_DRAW);
          pointCount = marks.points.length / 6;
          stats.markerUploads++;
          stats.markerUploadBytes += marks.points.byteLength;
          lastFrame = frame;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindVertexArray(null);
        configureProgram(gpu.map, camera);
        gl.uniform2f(gpu.map.size, next.w, next.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (pointCount) {
          configureProgram(gpu.points, camera);
          gl.uniform1f(gpu.points.dpr, dpr);
          gl.bindVertexArray(gpu.pointVao);
          gl.drawArrays(gl.POINTS, 0, pointCount);
        }
        if (gl.isContextLost()) return false;
        ctx.drawImage(canvas, 0, 0, camera.viewW, camera.viewH);
        const rect = camera.visibleRect(next);
        stats.draws++;
        stats.calls = pointCount ? 2 : 1;
        stats.triangles = 2;
        stats.markers = pointCount;
        stats.visibleTiles = Math.max(0, rect.x1 - rect.x0 + 1) * Math.max(0, rect.y1 - rect.y0 + 1);
        stats.coveredPixels = width * height;
        stats.status = 'gpu';
        renderedFrame = frame;
        renderedWorld = world;
        renderedZoom = camera.zoom;
        return true;
      } catch (error) {
        fault = true;
        stats.status = 'render-failed';
        stats.failure = error.message;
        resetWorld();
        return false;
      }
    },
    rosterAt(target, x, y) {
      if (target !== renderedWorld || !renderedFrame || renderFrame(target, 'mortal') !== renderedFrame) return [];
      try { assertCommittedLegacyReadAllowed(target); }
      catch { return []; }
      let closest = null, distance = Infinity;
      for (const mark of markers) {
        const pixels = Math.hypot(mark.x - x, mark.y - y) * renderedZoom;
        if (pixels <= Math.max(MAX_PICK_RADIUS, mark.diameter / 2) && pixels < distance) {
          closest = mark;
          distance = pixels;
        }
      }
      return closest?.people.map(ref => ({ ...ref })) || [];
    },
    dispose() {
      resetWorld();
      if (gpu && gl && !gl.isContextLost()) {
        gl.deleteProgram(gpu.map.result);
        gl.deleteProgram(gpu.points.result);
        gl.deleteTexture(gpu.mapTexture);
        gl.deleteBuffer(gpu.pointBuffer);
        gl.deleteVertexArray(gpu.pointVao);
      }
      gpu = null;
      fault = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestore);
    },
  };
}

