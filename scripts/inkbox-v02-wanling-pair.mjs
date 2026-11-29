import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint } from './inkbox-mlod0b-inputs.mjs';
import { nativeApi, digest } from './inkbox-wx-e0-replay.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = '5e56412ad56d2fa33082af546330167a07fa1d8d';
const modulePath = 'src/inkbox/world/wanlingInfluence.js';
const out = path.join(root, 'reports/local/v02/perf');
const { saved, sha256 } = loadCheckpoint(400);
fs.mkdirSync(out, { recursive: true });
const work = fs.mkdtempSync(path.join(out, 'wanling-source-'));
const aRoot = path.join(work, 'A'), bRoot = path.join(work, 'B');
const report = { baseline, checkpointSha256: sha256, candidateModuleSha256: digest(fs.readFileSync(path.join(root, modulePath))), pairs: [] };

try {
  const archive = path.join(work, 'baseline.tar');
  execFileSync('git', ['archive', '--format=tar', '--output=' + archive, baseline, 'src', 'package.json'], { cwd: root });
  fs.mkdirSync(aRoot);
  fs.mkdirSync(bRoot);
  execFileSync('tar', ['-xf', archive, '-C', aRoot]);
  execFileSync('tar', ['-xf', archive, '-C', bRoot]);
  fs.writeFileSync(path.join(bRoot, modulePath), fs.readFileSync(path.join(root, modulePath)));
  const api = { A: await nativeApi(aRoot), B: await nativeApi(bRoot) };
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
    for (const row of trials) assert.deepEqual(row.work, trials[0].work);
    function median(mode) { return trials.filter(row => row.mode === mode).map(row => row.wall).sort((a, b) => a - b)[2]; }
    report.pairs.push({ dt, days, medianMs: { A: median('A'), B: median('B') }, trials });
    fs.writeFileSync(path.join(out, 'wanling-pair.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report.pairs.map(({ dt, days, medianMs }) => ({ dt, days, medianMs }))));
} finally {
  assert.equal(path.dirname(fs.realpathSync(work)), fs.realpathSync(out));
  fs.rmSync(work, { recursive: true, force: true });
}
