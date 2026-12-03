import assert from 'node:assert/strict';
import { Camera } from '../src/inkbox/render/camera.js';
import { UnitsLayer } from '../src/inkbox/render/unitsLayer.js';

function createCanvas() {
  let style;
  const calls = [];
  const context = {
    clearRect() { calls.length = 0; },
    set fillStyle(value) { if (typeof value === 'string') style = value; },
    fillRect(x, y, w, h) { calls.push([style, x, y, w, h]); },
  };
  return { getContext: () => context, calls };
}

globalThis.document = { createElement: createCanvas };
const w = 512, h = 320, size = w * h;
const world = { w, h, size, seed: 42, factions: [{ id: 1, color: '#a73313' }, { id: 2, color: '#164b90' }],
  height: Float32Array.from({ length: size }, (_, i) => (i % 17) / 17),
  territory: Uint8Array.from({ length: size }, (_, i) => (i % 19 < 5 ? 1 + i % 2 : 0)),
  mapProgress: { stage: 0 } };

let queries = 0, snapshots = 0;
const camera = new Camera();
camera.accessWorld = world;
const capture = camera.accessBounds.bind(camera);
camera.accessBounds = () => { snapshots++; return capture(); };
const fallback = new Camera();
fallback.accessWorld = world;
fallback.canAccess = (x, y) => { queries++; return Camera.prototype.canAccess.call(fallback, x, y); };

for (const stage of [0, 1, 2, 3]) {
  world.mapProgress.stage = stage;
  for (const relief of [false, true]) {
    const direct = new UnitsLayer(), original = new UnitsLayer();
    camera.relief = fallback.relief = relief;
    const pad = relief ? 13 : 0;
    const actual = direct.territoryCanvas(camera, world, pad);
    const expected = original.territoryCanvas(fallback, world, pad);
    assert(actual.calls.length > 0);
    assert.deepEqual(actual.calls, expected.calls, `stage ${stage}, relief ${relief}`);
    assert.equal(direct.territoryCanvas(camera, world, pad), actual);
  }
}

assert.equal(queries, 8 * size);
assert.equal(snapshots, 8);
console.log(`V03 Canvas territory: identical ordered color/rect writes; ${queries} per-tile access checks replaced by ${snapshots} bounds reads.`);
