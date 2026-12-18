import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generateWorld } from '../src/inkbox/world/worldgen.js';
import { generateUpperWorld } from '../src/inkbox/world/worldgenUpper.js';
import { generateNetherWorld } from '../src/inkbox/world/worldgenNether.js';
import { Render3DHost } from '../src/inkbox/render3d/Render3DHost.js';
import { Render3DAdapter } from '../src/inkbox/render3d/Render3DAdapter.js';

function makeHost(world, topDown) {
  const ownerDocument = new EventTarget();
  const canvas = Object.assign(new EventTarget(), { style: {}, ownerDocument, getRootNode: () => ownerDocument });
  const gpu = {
    info: { memory: {}, render: { calls: 0, triangles: 0 } },
    getPixelRatio: () => 1,
    setPixelRatio() {},
    setClearColor() {},
    setSize(width, height) { canvas.width = width; canvas.height = height; },
    render() {},
    dispose() {},
  };
  return new Render3DHost(canvas, world, { gpu, topDown, environment: false, scenery: false });
}

function assertNorthUp(rig) {
  const { camera, controls } = rig;
  assert(camera.isOrthographicCamera);
  const { x, y, z } = camera.getWorldDirection(new THREE.Vector3());
  assert(Math.abs(x) < 1e-10 && Math.abs(z) < 1e-10 && y < -0.9999999999);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  assert(up.distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-10);
  assert.equal(controls.enableRotate, false);
  assert.equal(controls.mouseButtons.MIDDLE, THREE.MOUSE.PAN);
}

const dimensions = { w: 64, h: 48 }, seed = 616161;
const world = generateWorld({ preset: dimensions, seed, scatter: true });
world.upper = generateUpperWorld({ preset: dimensions, seed });
world.nether = generateNetherWorld({ preset: dimensions, seed });
const regular = makeHost(world, false), topDown = makeHost(world, true);
assert(regular.cameraRig.camera.getWorldDirection(new THREE.Vector3()).z < -0.1);
assert(topDown.cameraRig.camera.isOrthographicCamera);
assert.deepEqual([...topDown.stages].map(([plane, stage]) => [plane, stage.terrain.mesh.geometry.index.count]),
  [...regular.stages].map(([plane, stage]) => [plane, stage.terrain.mesh.geometry.index.count]));
for (const [width, height] of [[1366, 768], [390, 844]]) {
  topDown.resize(width, height);
  topDown.cameraRig.restoreObservationView({ position: [140, 180, 210], target: [0, 0, 0], zoom: 1.5 });
  topDown.cameraRig.rotate(Math.PI / 4);
  topDown.cameraRig.scenic();
  assertNorthUp(topDown.cameraRig);
  topDown.cameraRig.moveLocal(0, 1, 0.01);
  assert(topDown.cameraRig.controls.target.z < 0);
  topDown.cameraRig.moveLocal(1, 0, 0.01);
  assert(topDown.cameraRig.controls.target.x > 0);
  for (const [plane, stage] of topDown.stages) {
    assert(topDown.setActivePlane(plane));
    topDown.focusOn(32, 24, { duration: .05 });
    topDown.update(.1);
    assertNorthUp(topDown.cameraRig);
    const camera = topDown.cameraRig.camera;
    const source = topDown.coordinates.worldToRender(32.2, 24.15, stage.elevation.at(32.2, 24.15));
    const screen = new THREE.Vector3(source.x, source.y, source.z).project(camera);
    const x = (screen.x + 1) * width / 2, y = (1 - screen.y) * height / 2;
    const hit = topDown.pickPlane(x, y, plane);
    assert(hit);
    assert.equal(hit.plane, plane);
    assert.deepEqual([hit.x, hit.y], [32, 24]);
    const projected = hit.point.clone().project(camera);
    assert(Math.hypot((projected.x - screen.x) * width / 2, (projected.y - screen.y) * height / 2) < .5);
  }
  topDown.render();
  const metrics = topDown.readScrollMetrics();
  assert.deepEqual(metrics.viewport, { width, height, dpr: 1 });
  assert.equal(metrics.drawingBufferPixels, width * height);
  assert.deepEqual(metrics.visiblePlanes, ['nether']);
}
Render3DAdapter.prototype.setActive.call({ contextLost: true, active: false, cancelStroke: () => assert.fail('lost context must keep fallback active') }, true);
for (const host of [regular, topDown]) host.dispose();
console.log('C4 north-up rotation, pan, focus, CSS round trip through three planes, draw metrics and lost-context gate passed');
