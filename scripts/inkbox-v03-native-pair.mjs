// Native performance-only equivalence. No alternate clock or synthetic actors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { nativeApi, digest } from './inkbox-wx-e0-replay.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const option = (key, fallback) => process.argv.find(x => x.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback;
const out = path.resolve(root, option('out', 'reports/local/v03/native-pair.json'));
const evidence = out.replace(/\.json$/, '') + '-evidence';
const steps = Number(option('steps', '10'));
const dts = option('dts', '0.1,3').split(',').map(Number);
assert(Number.isSafeInteger(steps) && steps > 0);
assert(dts.every(x => Number.isFinite(x) && x > 0 && x <= 3));
fs.mkdirSync(evidence, { recursive: true });
const fixture = path.resolve(root, option('fixture', 'reports/local/v03/fixtures/expanse-100y-seed20260914-living-land-g8exact.json'));
const bytes = fs.readFileSync(fixture), saved = JSON.parse(bytes);
assert.equal(saved.v, 11); assert.equal(saved.runtime?.exact, true);
function peer(folder, expected) {
  const dir = path.resolve(root, folder);
  const git = args => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
  const head = git(['rev-parse', 'HEAD']); assert(head.startsWith(expected));
  assert.equal(git(['status', '--porcelain', '--untracked-files=no']), '', 'tracked peer must be clean');
  return { root: dir, head, tree: git(['rev-parse', 'HEAD^{tree}']) };
}
const peers = { A: peer(option('baseline', '../inkbox-v021-release'), '15e33856'), B: peer(option('candidate', '../inkbox-v03-perf-checkpoint'), '22958ce') };
const report = { pass: false, peers, fixture: { file: fixture, bytes: bytes.length, sha256: digest(bytes), version: saved.v, exact: saved.runtime.exact }, environment: { node: process.version, platform: process.platform, arch: process.arch }, method: 'Independent A B B A restores for each dt; per-step native chronicle insertion sequences, advance return, complete serialized World and full registered G8 runtime/RNG compared. Timer surrounds only synchronous nativeApi.advance/advanceWorld; no restore, serialization, comparison or disk IO. Chronicle push observer only retains entry references within timer.', limitations: ['Finite natural sample only; no claim for unobserved events, longer horizons, other world populations or dt values.', 'Native chronicle insertions preserve order including entries evicted by its rolling cap; personal-only event streams are checked through full authoritative World checkpoints, not independently intercepted.', 'CPU native advance only; GPU/rendering/browser/presentation not measured.'], cases: [] };
const write = () => fs.writeFileSync(out, JSON.stringify(report, null, 2));
try {
  const apis = { A: await nativeApi(peers.A.root), B: await nativeApi(peers.B.root) };
  for (const dt of dts) {
    const row = { dt, steps, days: dt * steps, order: ['A', 'B', 'B', 'A'], trials: [] }; report.cases.push(row);
    let reference;
    for (const [index, name] of row.order.entries()) {
      const api = apis[name], c = api.restore(saved), events = [];
      for (const plane of ['mortal', 'upper', 'nether']) {
        const world = plane === 'mortal' ? c.world : c.world[plane]; if (!world) continue;
        const push = world.chronicle.push;
        Object.defineProperty(world.chronicle, 'push', { configurable: true, value(...entries) { for (const entry of entries) events.push({ plane, entry }); return push.apply(this, entries); } });
      }
      const trial = { peer: name, index, initialPopulation: c.world.entities.length, checkpoints: [], advanceMs: 0 }; row.trials.push(trial);
      const initial = api.capture(c); const initialHash = digest(initial);
      trial.initialSha256 = initialHash;
      trial.initialRuntimeSha256 = digest(initial.runtime);
      trial.initialDay = c.world.day;
      if (reference) assert.equal(initialHash, reference.initialHash, 'independent restore equivalence');
      const states = [];
      for (let step = 0; step < steps; step++) {
        events.length = 0;
        const start = performance.now(); const fired = api.advance(c, dt); const ms = performance.now() - start;
        trial.advanceMs += ms;
        const full = api.capture(c), eventSequence = structuredClone(events);
        const cp = { step, day: c.world.day, advanceMs: ms, sha256: digest(full), runtimeSha256: digest(full.runtime), fired, eventSequence };
        trial.checkpoints.push(cp);
        const file = path.join(evidence, `dt-${dt}-trial-${index}-step-${step}.json.gz`);
        fs.writeFileSync(file, gzipSync(JSON.stringify({ checkpoint: cp, full })));
        cp.file = file;
        const comparable = { full: cp.sha256, runtime: cp.runtimeSha256, fired, eventSequence };
        if (reference) assert.deepEqual(comparable, reference.states[step], `dt=${dt} ${name}${index} step=${step}`);
        states.push(comparable);
      }
      reference ??= { initialHash, states };
      trial.meanAdvanceMs = trial.advanceMs / steps;
      write(); console.log(`dt=${dt} ${name}${index}: ${trial.advanceMs.toFixed(2)} ms, ${steps} complete checkpoints`);
    }
    const total = name => row.trials.filter(t => t.peer === name).reduce((sum, t) => sum + t.advanceMs, 0);
    row.baselineMs = total('A'); row.candidateMs = total('B'); row.speedup = row.baselineMs / row.candidateMs; row.equal = true;
    row.observedEventKinds = [...new Set(row.trials[0].checkpoints.flatMap(cp => cp.eventSequence.map(event => event.entry.kind)))];
  }
  report.pass = true;
} catch (error) { report.error = error.stack; process.exitCode = 1; }
finally { report.finishedAt = new Date().toISOString(); write(); console.log(JSON.stringify({ pass: report.pass, error: report.error, out })); }
