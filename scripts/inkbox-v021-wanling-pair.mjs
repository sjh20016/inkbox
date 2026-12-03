import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint } from './inkbox-mlod0b-inputs.mjs';
import { nativeApi, digest } from './inkbox-wx-e0-replay.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = '28ef7ad69d9d1aab532c5f1b5995a70f97cbc335';
const modulePath = 'src/inkbox/world/wanlingState.js';
const out = path.join(root, 'reports/local/v021/perf');
const age = Number(process.argv.find(x => x.startsWith('--age='))?.slice(6) || 400);
const { saved, sha256 } = loadCheckpoint(age);
fs.mkdirSync(out, { recursive: true });
const work = fs.mkdtempSync(path.join(out, 'distance-source-'));
const aRoot = path.join(work, 'A'), bRoot = path.join(work, 'B');
const report = { environment:{node:process.version,v8:process.versions.v8,cpu:os.cpus()[0]?.model,createdAt:new Date().toISOString(),command:process.argv}, age, baseline, checkpointSha256: sha256, candidateModuleSha256: digest(fs.readFileSync(path.join(root, modulePath))), pairs: [] };

try {
  const archive = path.join(work, 'baseline.tar');
  execFileSync('git', ['archive', '--format=tar', '--output=' + archive, baseline, 'src', 'package.json'], { cwd: root });
  fs.mkdirSync(aRoot);
  fs.mkdirSync(bRoot);
  execFileSync('tar', ['-xf', archive, '-C', aRoot]);
  execFileSync('tar', ['-xf', archive, '-C', bRoot]);
  fs.writeFileSync(path.join(bRoot, modulePath), fs.readFileSync(path.join(root, modulePath)));
  const indexPath = 'src/inkbox/sim/entityReadView.js';
  report.candidateIndexSha256 = digest(fs.readFileSync(path.join(root, indexPath)));
  fs.writeFileSync(path.join(bRoot, indexPath), fs.readFileSync(path.join(root, indexPath)));
  const api = { A: await nativeApi(aRoot), B: await nativeApi(bRoot) };
  const field = {A: await api.A.load('world/wanlingState.js'), B: await api.B.load('world/wanlingState.js')};
  // Independent field fixtures cover malformed/stale sources, live target centers,
  // zero radii, exact boundaries, negative IDs and disabled effects.
  const index = await api.B.load('sim/entityReadView.js');
  let checked = 0;
  for (const kind of ['calm', 'poison']) for (const sourceId of [0, 1, 2, 3, -1, 999]) {
    for (const targetId of [0, 1, 2, -1, 999]) for (const radius of [0, 1, 32]) {
      const world = {day:10, entities:[{id:1,hp:10,x:5,y:5},{id:2,hp:0,x:8,y:8},{id:3,hp:10,_ascended:true,x:0,y:0}],
        wanling:{enabled:true, units:[{id:-1,hp:10,x:3,y:3}], effects:[{kind,sourceId,targetId,radius,x:2,y:2,value:.3,untilDay:11}]}};
      for (const [x,y] of [[2,2],[3,2],[5,5],[NaN,0],[40,40]]) {
        assert.equal(field.B.wanlingEffectAt(world,kind,x,y), field.A.wanlingEffectAt(world,kind,x,y)); checked++;
      }
      index.beginEntityReadPass(world, true);
      for (const [x,y] of [[2,2],[3,2],[5,5],[40,40]]) {
        assert.equal(field.B.wanlingEffectAt(world,kind,x,y), field.A.wanlingEffectAt(world,kind,x,y)); checked++;
      }
      world.entities[0].hp = 0;
      world.entities[0].x = 10;
      assert.equal(field.B.wanlingEffectAt(world,kind,2,2), field.A.wanlingEffectAt(world,kind,2,2));
      index.endEntityReadPass(world);
      world.entities.push({id:1,hp:10,x:2,y:2});
      index.beginEntityReadPass(world,true);
      assert.equal(field.B.wanlingEffectAt(world,kind,2,2), field.A.wanlingEffectAt(world,kind,2,2));
      index.endEntityReadPass(world);
      world.wanling.enabled=false;
      assert.equal(field.B.wanlingEffectAt(world,kind,2,2),0);
    }
  }
  report.fieldFixtureChecks = checked;
  const fieldContexts = {A: api.A.restore(saved), B: api.B.restore(saved)};
  report.fieldTrials = [];
  for (const mode of 'ABBAABBAAB') {
    const world = fieldContexts[mode].world, values = [];
    const started = performance.now();
    for (let round = 0; round < 20; round++) for (const entity of world.entities) {
      values.push(field[mode].wanlingEffectAt(world, 'calm', entity.x, entity.y));
    }
    report.fieldTrials.push({mode, wallMs:performance.now()-started, calls:values.length, hash:digest(values)});
  }
  assert.equal(new Set(report.fieldTrials.map(row=>row.hash)).size,1);


  for (const dt of [3, 0.1]) {
    const days = dt === 3 ? 30 : 3, trials = [];
    for (const mode of 'ABBAABBAAB') {
      const player = api[mode], run = player.restore(saved);
      player.metrics.enableWorkMetrics(run.world, true, { timing: false });
      const start = performance.now(), cpu = process.cpuUsage();
      for (let elapsed = 0; elapsed < days - 1e-9; elapsed += dt) player.advance(run, Math.min(dt, days - elapsed));
      const time = process.cpuUsage(cpu), wall = performance.now() - start;
      trials.push({ mode, wall, cpu: (time.user + time.system) / 1000,
        worldHash: digest(player.capture(run)), work: player.metrics.workMetricsSnapshot(run.world) });
    }
    assert.equal(new Set(trials.map(row => row.worldHash)).size, 1);
    const semanticWork = work => Object.fromEntries(Object.entries(work).filter(([key]) => key !== 'entityIndex.mapLookups'));
    for (const row of trials) assert.deepEqual(semanticWork(row.work), semanticWork(trials[0].work));
    // Map lookup counts intentionally reflect the replaced linear search work.
    // Every actor, Life step, dt, effect call and game-rule counter must agree.
    const continued = [];
    for (const mode of ['A','B']) {
      const player = api[mode], direct = player.restore(saved);
      const steps = Math.round(3 / dt);
      for(let i=0;i<steps;i++) player.advance(direct,dt);
      const restored = player.restore(player.capture(direct));
      for(let i=0;i<steps;i++) { player.advance(direct,dt); player.advance(restored,dt); }
      const directSave = player.capture(direct), restoredSave = player.capture(restored);
      const semanticEqual = isDeepStrictEqual(directSave, restoredSave);
      const firstDifference = (left, right, location = '') => {
        if (isDeepStrictEqual(left, right)) return null;
        if (left && right && typeof left === 'object' && typeof right === 'object') {
          for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
            const difference = firstDifference(left[key], right[key], location + '.' + key);
            if (difference) return difference;
          }
        }
        return {location, left, right};
      };
      report.continuationChecks ||= [];
      report.continuationChecks.push({mode,dt,directHash:digest(directSave),restoredHash:digest(restoredSave),
        firstDifference:firstDifference(directSave,restoredSave), semanticEqual});
      continued.push(digest(restoredSave));
    }
    assert.equal(continued[0],continued[1]);
    report.candidateAndBaselineRestoredEqual = true;
    function median(mode) { return trials.filter(row => row.mode === mode).map(row => row.wall).sort((a, b) => a - b)[2]; }
    report.pairs.push({ dt, days, medianMs: { A: median('A'), B: median('B') }, trials });
    fs.writeFileSync(path.join(out, `wanling-distance-pair-${age}.json`), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report.pairs.map(({ dt, days, medianMs }) => ({ dt, days, medianMs }))));
} finally {
  assert.equal(path.dirname(fs.realpathSync(work)), fs.realpathSync(out));
  fs.rmSync(work, { recursive: true, force: true });
}

