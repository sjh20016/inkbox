import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WORLD_PRESETS } from '../src/inkbox/core/config.js';
import { rngStream } from '../src/inkbox/core/noise.js';
import { serializeWorld } from '../src/inkbox/io/save.js';
import { Life } from '../src/inkbox/sim/life.js';
import { UpperLife } from '../src/inkbox/sim/upperLife.js';
import { advanceWorld, createAdvanceState } from '../src/inkbox/sim/advance.js';
import { captureRuntimeState } from '../src/inkbox/sim/runtimeState.js';
import { enableWanxiang } from '../src/inkbox/wanxiang/runtime.js';
import { initializePlayableScenario } from '../src/inkbox/world/playableScenarios.js';
import { generateUpperWorld } from '../src/inkbox/world/worldgenUpper.js';
import { generateNetherWorld } from '../src/inkbox/world/worldgenNether.js';
import { createSandboxWorld } from '../src/inkbox/ui/worldCreation.js';

const seed = Number(process.env.INKBOX_V03_FIXTURE_SEED || 20260914);
const dt = Number(process.env.INKBOX_V03_FIXTURE_DT || 30);
const years = Number(process.env.INKBOX_V03_FIXTURE_YEARS || 100);
const scenario = process.env.INKBOX_V03_FIXTURE_SCENARIO || 'classic';
const requested = process.argv.slice(2);
const presetNames = requested.length ? requested : ['small', 'medium', 'expanse'];
const output = path.resolve(process.env.INKBOX_V03_FIXTURE_OUT || 'reports/local/v03/fixtures');
assert(Number.isSafeInteger(seed) && seed >= 0);
assert(Number.isSafeInteger(dt) && dt > 0 && dt <= 30);
assert(Number.isSafeInteger(years) && years >= 0 && years <= 1000);
assert(presetNames.length && presetNames.every(name => ['small', 'medium', 'expanse'].includes(name)));
assert(['classic', 'living-land', 'two-sects'].includes(scenario));
fs.mkdirSync(output, { recursive: true });

function createWorld(preset) {
  const world = createSandboxWorld(preset, seed, { progressive: false });
  world.upper = generateUpperWorld({ preset, seed });
  world.nether = generateNetherWorld({ preset, seed });
  world.nether.souls = world.souls;
  const run = {
    world,
    life: new Life(world, rngStream(world.seed ^ 0xa5a5a5a5)),
    upperLife: new UpperLife(world.upper),
    advanceState: createAdvanceState(),
    playerRng: rngStream(12345),
  };
  enableWanxiang(world, { fresh: true, experimental: false });
  initializePlayableScenario(world, run.life, scenario);
  return run;
}

function counts(world) {
  return {
    people: world.entities.length,
    sects: world.factions.length,
    upperPeople: world.upper.entities.length,
    netherPeople: world.nether.entities.length,
  };
}

function save(run, presetName, age) {
  const runtime = captureRuntimeState(run);
  assert.equal(runtime.exact, true, 'fixture must include exact G8 runtime state');
  const payload = serializeWorld(run.world, {}, { runtime });
  const serialized = JSON.stringify(payload);
  const scenarioSuffix = scenario === 'classic' ? '' : `-${scenario}`;
  const filename = `${presetName}-${age}y-seed${seed}${scenarioSuffix}-g8exact.json`;
  const file = path.join(output, filename);
  if (fs.existsSync(file)) {
    const existing = fs.readFileSync(file);
    const existingHash = createHash('sha256').update(existing).digest('hex');
    const nextHash = createHash('sha256').update(serialized).digest('hex');
    assert.equal(existingHash, nextHash,
      `refusing to overwrite fixture with different contents: ${file}`);
  } else {
    fs.writeFileSync(file, serialized);
  }
  const record = {
    file: filename,
    sha256: createHash('sha256').update(serialized).digest('hex'),
    source: 'reproducible replacement fixture, generated from formal world creation and advanceWorld',
    originalQaSnapshot: false,
    seed,
    preset: presetName,
    width: run.world.w,
    height: run.world.h,
    scenario,
    dt,
    elapsedYears: age,
    day: run.world.day,
    ...counts(run.world),
  };
  console.log(JSON.stringify(record));
}

for (const presetName of presetNames) {
  const preset = WORLD_PRESETS[presetName];
  const run = createWorld(preset);
  save(run, presetName, 0);

  const totalDays = years * 360;
  for (let elapsed = 0; elapsed < totalDays;) {
    const step = Math.min(dt, totalDays - elapsed);
    advanceWorld(run.world, step, {
      life: run.life,
      upperLife: run.upperLife,
      state: run.advanceState,
      riftActive: false,
    });
    elapsed += step;
  }
  assert.equal(run.world.day, totalDays);
  if (years > 0) save(run, presetName, years);
}
