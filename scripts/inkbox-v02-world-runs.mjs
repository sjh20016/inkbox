import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WORLD_PRESETS } from '../src/inkbox/core/config.js';
import { rngStream } from '../src/inkbox/core/noise.js';
import { drainRuntimeEvents, peekRuntimeEvents } from '../src/inkbox/core/runtimeEvents.js';
import { serializeWorld, importFile, savedRuntimeOf } from '../src/inkbox/io/save.js';
import { Life } from '../src/inkbox/sim/life.js';
import { UpperLife } from '../src/inkbox/sim/upperLife.js';
import { advanceWorld, createAdvanceState } from '../src/inkbox/sim/advance.js';
import { captureRuntimeState, restoreRuntimeState } from '../src/inkbox/sim/runtimeState.js';
import { placeHeavenLaw, heavenLawFactorAt } from '../src/inkbox/sim/heavenLaws.js';
import { enableWanxiang } from '../src/inkbox/wanxiang/runtime.js';
import { initializePlayableScenario } from '../src/inkbox/world/playableScenarios.js';
import { generateUpperWorld } from '../src/inkbox/world/worldgenUpper.js';
import { generateNetherWorld } from '../src/inkbox/world/worldgenNether.js';
import { createSandboxWorld } from '../src/inkbox/ui/worldCreation.js';
import { readWorldNews } from '../src/inkbox/ui/worldNews.js';
import { readEyeField, readEyeObjects } from '../src/inkbox/ui/v02/eyeFacts.js';

const mode = process.argv[2] || 'passive';
const out = path.resolve(process.env.INKBOX_V02_WORLD_OUT || 'reports/local/v02/world-runs');
const seed = 123456;
const dt = Number(process.env.INKBOX_V02_STEP || 30);
const dayPerYear = 360;
assert(['passive', 'law', 'observe', 'restore-long'].includes(mode) && Number.isFinite(dt) && dt > 0 && dt <= 30);
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, mode + '.json');
const report = { mode, seed, dt, samples: [], pass: false };
function write() { fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n'); }
function setup(world) {
  return { world, life: new Life(world, rngStream(world.seed ^ 0xa5a5a5a5)), upperLife: new UpperLife(world.upper),
    advanceState: createAdvanceState(), playerRng: rngStream(12345) };
}
function create(scenario, preset = WORLD_PRESETS.small) {
  const world = createSandboxWorld(preset, seed, { progressive: false });
  world.upper = generateUpperWorld({ preset, seed });
  world.nether = generateNetherWorld({ preset, seed });
  world.nether.souls = world.souls;
  const run = setup(world);
  enableWanxiang(world, { fresh: true, experimental: false });
  initializePlayableScenario(world, run.life, scenario);
  return run;
}
function step(run, n = dt) {
  return advanceWorld(run.world, n, { life: run.life, upperLife: run.upperLife, state: run.advanceState, riftActive: false });
}
function data(run) { return serializeWorld(run.world, {}, { runtime: captureRuntimeState(run) }); }
function digest(value) {
  const canonical = JSON.stringify(value, (_key, row) => row && typeof row === 'object' && !Array.isArray(row)
    ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);
  return createHash('sha256').update(canonical).digest('hex');
}
function firstDifference(expected, actual, name = '$') {
  if (Object.is(expected, actual)) return null;
  if (!expected || !actual || typeof expected !== 'object' || typeof actual !== 'object')
    return { name, expected, actual };
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const diff = firstDifference(expected[key], actual[key], `${name}.${key}`);
    if (diff) return diff;
  }
  return null;
}
function facts(run) {
  const w = run.world;
  return { day: w.day, people: w.entities.length, villages: w.villages.length, sects: w.factions.length,
    cultivators: w.entities.filter(entity => entity.level > 0).length,
    retainedRuins: w.settlementRuins.length, deaths: w.deadLog?.total, ascensions: w.deadLog?.ascended,
    spiritStones: w.factions.reduce((n, f) => n + (f.resources?.spiritStone || 0), 0),
    upper: w.upper.entities.length, nether: w.nether.entities.length, sites: w.sites.length,
    recent: readWorldNews(w), history: w.milestones.slice(-6) };
}
async function restored(run) {
  const payload = data(run);
  return openSave(JSON.stringify(payload));
}
async function openSave(contents) {
  const world = await importFile(new File([contents], 'inkbox-v02-roundtrip.json'));
  const candidate = setup(world), saved = savedRuntimeOf(world);
  assert.equal(saved.status, 'ok');
  restoreRuntimeState(saved.state, candidate);
  return candidate;
}
function saveSample(run, name) {
  fs.writeFileSync(path.join(out, name), JSON.stringify(data(run)));
}

try {
  if (mode === 'passive') {
    const key = process.env.INKBOX_V02_PASSIVE_PRESET || 'small';
    assert(Object.hasOwn(WORLD_PRESETS, key), `unknown natural-world preset: ${key}`);
    const run = create('classic', WORLD_PRESETS[key]);
    report.preset = {key, width:run.world.w, height:run.world.h};
    for (let year = 0; year <= 100; year++) {
      if (year > 0) for (let day = 0; day < dayPerYear; day += dt) step(run, Math.min(dt, dayPerYear - day));
      if (year % 10 === 0) {
        report.samples.push(facts(run));
        write(); console.log(`passive ${year}y · ${run.world.entities.length} entities`);
      }
    }
    assert.equal(run.world.day, 36000);
    assert(run.world.entities.length && run.world.milestones.length);
    saveSample(run, '100y-natural-v11.json');
  } else if (mode === 'law') {
    const control = create('two-sects');
    let intervention = create('two-sects');
    const line = intervention.world.leylines.find(row => Number.isInteger(row.x) && Number.isInteger(row.y));
    const x = line?.x ?? Math.floor(intervention.world.w / 2), y = line?.y ?? Math.floor(intervention.world.h / 2);
    report.before = { control: facts(control), intervention: facts(intervention) };
    const installed = placeHeavenLaw(intervention.world, { type: 'tide', x, y, radius: 14, level: 2, durationYears: 30 });
    assert(installed.ok);
    assert.equal(heavenLawFactorAt(intervention.world, x, y), 1.25);
    report.placement = { ...installed.law, observations: installed.law.observations.slice() };
    for (let year = 1; year <= 35; year++) {
      for (let day = 0; day < dayPerYear; day += dt) {
        const n = Math.min(dt, dayPerYear - day);
        step(control, n); step(intervention, n);
      }
      if (year === 10) {
        const expected = data(intervention);
        intervention = await restored(intervention);
        report.restoreDifference = firstDifference(expected, data(intervention));
        assert.equal(report.restoreDifference, null, 'real import keeps active law and G8 state');
      }
      if ([10, 30, 35].includes(year)) {
        const law = intervention.world.heavenLaws.entries[0];
        report.samples.push({ year, control: facts(control), intervention: facts(intervention),
          law: structuredClone(law), factor: heavenLawFactorAt(intervention.world, x, y) });
        write(); console.log(`tide ${year}y · ${law.status}`);
      }
    }
    const law = intervention.world.heavenLaws.entries[0];
    assert.equal(law.endedDay, 10800);
    assert.deepEqual(law.observations.map(row => row.label), ['start', '10y', '30y', 'ended']);
    assert.equal(heavenLawFactorAt(intervention.world, x, y), 1);
  } else if (mode === 'restore-long') {
    const source = path.resolve(process.env.INKBOX_V02_LONG_INPUT || path.join(out, '100y-natural-v11.json'));
    const contents = fs.readFileSync(source), continuous = await openSave(contents);
    report.input = { file: source, sha256: createHash('sha256').update(contents).digest('hex'), day: continuous.world.day };
    step(continuous, dt);
    const planes = run => [run.world, run.world.upper, run.world.nether];
    for (const w of planes(continuous)) drainRuntimeEvents(w);
    const recovered = await restored(continuous);
    const assertSame = (where) => {
      const a = data(continuous), b = data(recovered), mismatch = firstDifference(a, b);
      if (mismatch) report.mismatch = { day: continuous.world.day, where, field: mismatch.name,
        expected: JSON.stringify(mismatch.expected)?.slice(0, 180), actual: JSON.stringify(mismatch.actual)?.slice(0, 180) };
      assert.equal(mismatch?.name, undefined, 'full World and persisted runtime differ');
      return { day: a.day, hash: digest(a), people: a.entities.length };
    };
    report.samples.push(assertSame('split'));
    for (let year = 1; year <= 60; year++) {
      for (let day = 0; day < dayPerYear; day += dt) {
        const n = Math.min(dt, dayPerYear - day);
        step(continuous, n); step(recovered, n);
        assert.deepEqual(planes(continuous).map(peekRuntimeEvents), planes(recovered).map(peekRuntimeEvents), 'ordered native events');
        for (const run of [continuous, recovered]) for (const w of planes(run)) drainRuntimeEvents(w);
        if (year === 1 && day < 3 * dt) assertSame('first native steps');
      }
      report.samples.push(assertSame(`year ${year}`));
      if (year % 5 === 0) { write(); console.log(`exact continuation ${year}y · day ${continuous.world.day}`); }
    }
    assert.equal(continuous.world.day, report.input.day + dt + 60 * dayPerYear);
  } else {
    const control = create('mountain-sea'), viewed = create('mountain-sea');
    for (let i = 0; i < 120; i++) {
      const world = viewed.world;
      for (const filter of ['qi', 'factions', 'bonds']) {
        readEyeField(world, filter); readEyeObjects(world, filter, world.entities[0]?.id);
      }
      readWorldNews(world);
      step(control, 3); step(viewed, 3);
    }
    const expected = digest(data(control)), actual = digest(data(viewed));
    assert.equal(actual, expected, 'read-only projection and news preserve the complete authority and RNG');
    report.samples.push({ day: viewed.world.day, expected, actual, observations: 120 });
  }
  report.pass = true;
} catch (error) {
  report.error = error.stack;
  console.error(error);
  process.exitCode = 1;
} finally { write(); }
