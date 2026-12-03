import fs from 'node:fs';
import inspector from 'node:inspector';
import {nativeApi, digest} from './inkbox-wx-e0-replay.mjs';
import {loadCheckpoint} from './inkbox-mlod0b-inputs.mjs';
import {parseCpuProfile} from './inkbox-wx-e1c-profile.mjs';

const option = (name, fallback) => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const out = option('out', 'reports/local/v021/perf');
const source = option('source', process.cwd());
fs.mkdirSync(out, {recursive:true});
const api = await nativeApi(source);

for (const age of option('ages', '100,400').split(',').map(Number)) {
  const checkpoint = loadCheckpoint(age);
  const context = api.restore(checkpoint.saved);
  api.metrics.enableWorkMetrics(context.world, true, {timing:true});
  const session = new inspector.Session();
  session.connect();
  const post = (method, params = {}) => new Promise((resolve, reject) => {
    session.post(method, params, (error, result) => error ? reject(error) : resolve(result));
  });
  await post('Profiler.enable');
  await post('Profiler.start');
  const start = performance.now();
  for (let i = 0; i < 30; i++) api.advance(context, 3);
  const wallMs = performance.now() - start;
  const {profile} = await post('Profiler.stop');
  session.disconnect();
  const file = out + '/baseline-' + age + '.cpuprofile';
  fs.writeFileSync(file, JSON.stringify(profile));
  const result = {
    age, source, inputSha256:checkpoint.sha256, entities:context.world.entities.length,
    wallMs, worldHash:digest(api.capture(context)),
    work:api.metrics.workMetricsSnapshot(context.world), cpu:parseCpuProfile(file)
  };
  fs.writeFileSync(out + '/baseline-' + age + '.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify({age, wallMs, cpuValid:result.cpu.negativeDeltas === 0}));
}
