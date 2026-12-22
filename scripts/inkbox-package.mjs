#!/usr/bin/env node
// Build a clean, standalone Inkbox package without the frozen V3/V4 tree or research probes.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP } from '../src/inkbox/core/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PACKAGE_NAME = `zuotian-guan-jing-inkbox-${APP.version}`;
const OUTPUT_DIR = path.join(DIST, PACKAGE_NAME);
const OUTPUT_ZIP = path.join(DIST, `${PACKAGE_NAME}.zip`);
fs.mkdirSync(DIST, { recursive: true });
// Keep staging beside the archive so tar receives only relative paths on Windows.
const STAGE = fs.mkdtempSync(path.join(DIST, '.inkbox-package-'));

// Explicit runtime/developer package entry points. Historical reports live in Git history.
const FILES = [
  'docs/development/SLIM_FEUD_DELIVERY.md',
  'scripts/inkbox-feud-contact.mjs',
  'scripts/inkbox-sect-settlement.mjs',
  'scripts/inkbox-world-event-cleanup.mjs',
  'scripts/inkbox-slim-bench.mjs',
  'docs/development/v03/V03_DELIVERY.md',
  'scripts/inkbox-v03-fixtures.mjs',
  'scripts/inkbox-v03-browser-perf.mjs',
  'scripts/inkbox-v03-committed-geometry.mjs',
  'tests/fixtures/v03/committedStore.15e33856.js',
  'tests/fixtures/v03/geometry-baseline.json',
  'scripts/inkbox-v03-canvas.mjs',
  'scripts/inkbox-v03-native-pair.mjs',
  'scripts/inkbox-v03-storage.mjs',
  'scripts/inkbox-v03-multitab-save.mjs',
  'scripts/inkbox-v03-news.mjs',
  'scripts/inkbox-v03-observation.mjs',
  'scripts/inkbox-v03-law-preview.mjs',
  'scripts/inkbox-v03-intervention-facts.mjs',
  'scripts/inkbox-v03-playtest.mjs',
  'scripts/inkbox-a2-rest.mjs',
  'scripts/inkbox-a2-feeding.mjs',
  'scripts/inkbox-a3-hp.mjs',
  'scripts/inkbox-a3-retreat.mjs',
  'scripts/inkbox-v031-a4-query.mjs',
  'scripts/inkbox-wx-e2ra2-check.mjs',
  'scripts/inkbox-wx-e2ra2-command.mjs',
  'scripts/inkbox-wx-e2ra2-panels.mjs',
  'scripts/inkbox-wx-e2ra2-native.mjs',
  'docs/development/WX_E2RA2_READ_SURFACE.md',
  'docs/development/WX_E2RA2_COMMIT_CONTRACT.md',
  'docs/development/WX_E2RA2_L0.json',
  'docs/development/WX_E2RA2_BROWSER.json',
  'docs/development/WX_E2RA2_REMAINING_DEBT.md',
  'docs/development/WX_E2RA2_PIN_REVIEW.json',
  'scripts/inkbox-e-m2-common.mjs',
  'scripts/inkbox-e-m2-metrics-check.mjs',
  'scripts/inkbox-e-m2-native.mjs',
  'scripts/inkbox-e-m2-profile.mjs',
  'scripts/inkbox-e-m2-browser.mjs',
  'scripts/inkbox-e-m2-inputs.mjs',
  'scripts/inkbox-e-m2-summarize.mjs',
  'docs/development/WX_EM2_BASELINE.md',
  'docs/development/WX_EM2_FROZEN_REFS.json',
  'docs/development/WX_EM2_PIN_REVIEW.json',
  'docs/development/WX_EM2_BREAKDOWN.json',
  'docs/development/WX_EM2_BROWSER.md',
  'docs/development/WX_EM2_L0_ACCEPTANCE.json',
  'docs/development/WX_EM2_DECISION.md',
  'docs/development/WX_S11_DELIVERY.md',
  'docs/development/WX_S11_EVIDENCE_AND_WORDING.md',
  'docs/development/WX_S11_NATURAL_QA.md',
  'docs/development/WX_S11_PERF_AND_SAVE.md',
  'scripts/inkbox-wx-s11-proofreading.mjs',
  'docs/development/WX_S1_DELIVERY.md',
  'docs/development/WX_S1_STORY_CONTRACT.md',
  'docs/development/WX_S1_NATURAL_STORIES.md',
  'docs/development/WX_S1_PERF_AND_SAVE.md',
  'docs/development/WX_S1_UI_QA.md',
  'scripts/inkbox-wx-s1-people.mjs',
  'scripts/inkbox-wx-s1-world.mjs',
  'scripts/inkbox-wx-s1-integration.mjs',
  'scripts/inkbox-wx-s1-ui.mjs',
  'scripts/inkbox-wx-s1-profile.mjs',
  'scripts/inkbox-wx-s1-perf.mjs',
  'scripts/inkbox-wx-s1-browser.mjs',
  'docs/development/WX_E2RA_BROWSER_ACCEPTANCE.json',
  'scripts/inkbox-wx-e2ra-check.mjs',
  'scripts/inkbox-wx-e2ra-common.mjs',
  'scripts/inkbox-wx-e2ra-native.mjs',
  'scripts/inkbox-wx-e2ra-read-audit.mjs',
  'scripts/inkbox-wx-e2ra-read-guard.mjs',
  'scripts/inkbox-wx-e2ra-browser.mjs',
  'docs/development/WX_E2RA_CONTRACT.md',
  'docs/development/WX_E2RA_READ_CONTRACT.json',
  'docs/development/WX_E2RA_READ_AUDIT.json',
  'docs/development/WX_E2RA_L0_ACCEPTANCE.json',
  'docs/development/WX_E2RA_GATE.json',
  'docs/development/WX_E2RA_BASELINE.md',
  'docs/development/WX_E2RA_READ_SURFACE.md',
  'docs/development/WX_E2RA_DELIVERY.md',
  'docs/development/WX_E2RA_BROWSER_EVIDENCE.md',
  'docs/development/WX_E2RA_FOLLOWUP.md',
  'docs/development/WX_E_NEXT_BASELINE_AUDIT.json',
  'docs/development/WX_E_NEXT_INTEGRATION.md',
  'docs/development/WX_E1C_DELIVERY.md',
  'docs/development/WX_E1C_PERFORMANCE.json',
  'docs/development/WX_E1C_PERFORMANCE.md',
  'scripts/inkbox-wx-e1c-common.mjs',
  'scripts/inkbox-wx-e1c-profile.mjs',
  'scripts/inkbox-wx-e1c-perf.mjs',
  'scripts/inkbox-wx-e1c-browser.mjs',
  'scripts/inkbox-wx-e1c-verify.mjs',
  'scripts/inkbox-wx-e1c-cost.mjs',
  'tests/fixtures/wx-e1c-reference/effects.js',
  'tests/fixtures/wx-e1c-reference/conditions.js',
  'tests/fixtures/wx-e1c-reference/experiences.js',
  'tests/fixtures/wx-e1c-reference/workMetrics.js',
  'tests/fixtures/wx-e1c-reference/manifest.json',
  'docs/development/WX_E1C_TOP25.md',
  'docs/development/WX_E1C_TOP25.json',
  'docs/development/WX_E1C_L0_PROOF.md',
  'docs/development/WX_E1C_L0_ACCEPTANCE.json',
  'docs/development/WX_E1C_SHARED_GATE.json',
  'docs/development/WX_E1C_MENTOR_ACCEPTANCE.json',
  'docs/development/WX_E1C_MENTOR_GATE.json',
  'docs/development/WX_E1C_SPATIAL_ACCEPTANCE.json',
  'docs/development/WX_E1C_COST_BUDGETS.json',
  'docs/development/WX_E1C_SPATIAL_GATE.json',
  'docs/development/WX_E1C_MUTATION_AUDIT.md',
  'scripts/inkbox-wx-e1-common.mjs',
  'scripts/inkbox-wx-e1-profile.mjs',
  'scripts/inkbox-wx-e1-verify.mjs',
  'scripts/inkbox-wx-e1-perf.mjs',
  'scripts/inkbox-wx-e1-browser.mjs',
  'scripts/inkbox-wx-e1-cost-guard.mjs',
  'scripts/inkbox-wx-e1-ecology.mjs',
  'tests/fixtures/wx-e1-reference/effects.js',
  'tests/fixtures/wx-e1-reference/conditions.js',
  'tests/fixtures/wx-e1-reference/experiences.js',
  'tests/fixtures/wx-e1-reference/manifest.json',
  'docs/development/WX_E1_BASELINE.md',
  'docs/development/WX_E1_PROFILE_AND_TARGETS.md',
  'docs/development/WX_E1_DELIVERY.md',
  'docs/development/WX_E1_PERFORMANCE.md',
  'docs/development/WX_E1_ACCEPTANCE.json',
  'docs/development/WX_E1_COST_GUARD.md',
  'docs/development/WX_E1_RULE_EXPERIMENTS.md',
  'docs/development/WX_E1_ECOLOGY_THRESHOLDS.json',
  'docs/development/SIMULATION_COST_CONTRACT.md',
  'docs/development/SIMULATION_COST_REGISTRY.json',
  'scripts/inkbox-wx-e0-cost-contract.mjs',
  'scripts/inkbox-wx-e0-metrics.mjs',
  'scripts/inkbox-wx-e0-skills.mjs',
  'scripts/inkbox-wx-e0-sites.mjs',
  'scripts/inkbox-wx-e0-replay.mjs',
  'scripts/inkbox-wx-e0-perf.mjs',
  'scripts/inkbox-wx-e0-browser.mjs',
  'docs/development/WX_E0_BASELINE.md',
  'docs/development/WX_E0_DELIVERY.md',
  'docs/development/WX_E0_REPLAY_AND_PERF.md',
  'docs/development/WX_E0_INTEGRATION_PLAN.md',
  'docs/development/WX_D_DELIVERY.md',
  'docs/development/WX_D_OPPORTUNITY_GEOGRAPHY.md',
  'docs/development/WX_D_SOCIAL_BEHAVIOR.md',
  'docs/development/WX_D_DESTINY.md',
  'docs/development/WX_D_LONG_WORLD_PROFILE.md',
  'docs/development/WX_D_PLAYABILITY_QA.md',
  'scripts/inkbox-wx-d-geography.mjs',
  'scripts/inkbox-wx-d-social.mjs',
  'scripts/inkbox-wx-d-destiny.mjs',
  'scripts/inkbox-wx-d-integration.mjs',
  'scripts/inkbox-wx-d-ui.mjs',
  'scripts/inkbox-wx-d-profile.mjs',
  'scripts/inkbox-wx-d-perf.mjs',
  'scripts/inkbox-wx-d-browser.mjs',
  'docs/development/WX_C_DELIVERY.md',
  'docs/development/WX_C_NATURAL_PROFILE.md',
  'docs/development/WX_C_FATE_AUTHORITY.md',
  'docs/development/WX_C_EFFECT_PERF.md',
  'docs/development/WX_C_COVERAGE.md',
  'docs/development/WX_C_UI_QA.md',
  'scripts/inkbox-wx-c-authority.mjs',
  'scripts/inkbox-wx-c-ledger.mjs',
  'scripts/inkbox-wx-c-opportunities.mjs',
  'scripts/inkbox-wx-c-effects.mjs',
  'scripts/inkbox-wx-c-ui.mjs',
  'scripts/inkbox-wx-c-save.mjs',
  'scripts/inkbox-wx-c-profile.mjs',
  'scripts/inkbox-wx-c-effects-profile.mjs',
  'scripts/inkbox-wx-c-browser.mjs',
  'scripts/inkbox-wx-c-coverage.mjs',
  "scripts/inkbox-wx-b-blood.mjs",
  "scripts/inkbox-wx-b-browser.mjs",
  "scripts/inkbox-wx-b-core.mjs",
  "scripts/inkbox-wx-b-lifecycle.mjs",
  "scripts/inkbox-wx-b-encounters.mjs",
  "scripts/inkbox-wx-b-hex.mjs",
  "scripts/inkbox-wx-b-paths.mjs",
  "scripts/inkbox-wx-b-profile.mjs",
  "scripts/inkbox-wx-b-seeds.mjs",
  "scripts/inkbox-wx-b-transit.mjs",
  'scripts/inkbox-wx-content.mjs',
  'scripts/inkbox-wx-core.mjs',
  'scripts/inkbox-wx-ui.mjs',
  'scripts/inkbox-wx-practice.mjs',
  'scripts/inkbox-wx-damage.mjs',
  'scripts/inkbox-wx-experiences.mjs',
  'scripts/inkbox-wx-integration.mjs',
  'scripts/inkbox-wx-browser.mjs',
  'scripts/inkbox-wx-healing.mjs',
  'scripts/inkbox-wx-artifacts.mjs',
  'scripts/inkbox-wx-profile.mjs',
  'scripts/inkbox-wti1-selection.mjs',
  'scripts/inkbox-wti1-activities.mjs',
  'scripts/inkbox-wti1-integration.mjs',
  'scripts/inkbox-wti1-browser.mjs',
  'scripts/fixtures/wti1-scene.mjs',
  'scripts/inkbox-w01-ecology.mjs',
  'scripts/inkbox-w01-paths.mjs',
  'scripts/inkbox-w01-disasters.mjs',
  'scripts/inkbox-w01-render.mjs',
  'scripts/inkbox-w01-integration.mjs',
  'scripts/inkbox-w01-browser.mjs',
  'scripts/inkbox-w01-haunts-browser.mjs',
  'scripts/fixtures/wanling-scene.mjs',
  '.gitignore',
  '.gitattributes',
  'README.md',
  'HANDOFF.md',
  'BACKLOG.md',
  'ROADMAP.md',
  'ARCHITECTURE.md',
  'THREE_REALMS.md',
  'VIEW_CONTRACT.md',
  'PLAYER_GUIDE.md',
  'docs/design/GAMEPLAY_ATLAS.md',
  'docs/design/POWER_CATALOG.md',
  'docs/design/GAMEPLAY_DEBT.md',
  'docs/development/V01_UNIFICATION_DELIVERY.md',
  'docs/development/v02/V02_PLAN.md',
  'docs/development/v02/V02_EXECUTION_LEDGER.md',
  'docs/development/v02/V02_PERFORMANCE.md',
  'docs/development/v02/V02_PLAYTEST.md',
  'docs/development/v02/V02_REMAINING_DEBT.md',
  'docs/development/v02/V02_DELIVERY.md',
  'docs/development/v021/V021_PLAN.md',
  'docs/development/v021/V021_LEDGER.md',
  'docs/development/v021/V021_INTEGRATION.md',
  'docs/development/v021/V021_PERSISTENCE.md',
  'docs/development/v021/V021_PERFORMANCE.md',
  'docs/development/v021/V021_WORLD_RESPONSE.md',
  'docs/development/v021/V021_OBSERVATION.md',
  'docs/development/v021/V021_WORLD_TRIAL.md',
  'docs/development/v021/V021_PLAYTEST.md',
  'docs/development/v021/V021_DELIVERY.md',
  '版权说明.md',
  'package.json',
  'package-lock.json',
  'inkbox.html',
  'cultivator-lab.html',
  'busanzi-lab.html',
  'creature-lab.html',
  'index.html',
  'game.html',
  '启动游戏.bat',
  '启动水墨沙盒.bat',
  '启动3D立体沙盘.bat',
  '快速自测.bat',
  'scripts/inkbox-launch.mjs',
  '.github/workflows/ci.yml',
  '.github/workflows/c2c-browser.yml',
  '.github/workflows/nightly.yml',
  'scripts/inkbox-server.mjs',
  'scripts/inkbox-package.mjs',
  'scripts/inkbox-package-audit.mjs',
  'scripts/inkbox-import-check.mjs',
  'scripts/inkbox-core-check.mjs',
  'scripts/inkbox-startup-check.mjs',
  'scripts/inkbox-runtime-events.mjs',
  'scripts/inkbox-s0-nature.mjs',
  'scripts/inkbox-s0-atmosphere.mjs',
  'scripts/inkbox-s0-flora.mjs',
  'scripts/inkbox-s0-browser.mjs',
  'scripts/inkbox-s0-interactions.mjs',
  'scripts/inkbox-local-resilience.mjs',
  'scripts/inkbox-e0-observe-echo.mjs',
  'scripts/inkbox-c1-birth.mjs',
  'scripts/inkbox-c1-longevity.mjs',
  'scripts/inkbox-c1-supply.mjs',
  'scripts/inkbox-c1-ui.mjs',
  'scripts/inkbox-c1-profile.mjs',
  'scripts/inkbox-c1-territory.mjs',
  'scripts/inkbox-c1-browser.mjs',
  'scripts/inkbox-c1-cpu.mjs',
  'scripts/inkbox-p0-input.mjs',
  'scripts/inkbox-p0-water.mjs',
  'scripts/inkbox-p0-power-state.mjs',
  'scripts/inkbox-g7-boundaries.mjs',
  'scripts/inkbox-g8-runtime.mjs',
  'scripts/inkbox-g8-save-browser.mjs',
  'scripts/inkbox-g8-demography.mjs',
  'scripts/inkbox-g8-rift-artifacts.mjs',
  'scripts/inkbox-g8-demography-probe.mjs',
  'scripts/inkbox-e2-lite.mjs',
  'scripts/inkbox-e2-lite-input.mjs',
  'scripts/inkbox-e2-lite-browser.mjs',
  'scripts/inkbox-v01-powers.mjs',
  'scripts/inkbox-uni-c-sites.mjs',
  'scripts/inkbox-uni-b1-feud.mjs',
  'scripts/inkbox-v01-playtest.mjs',
  'scripts/inkbox-v02-laws.mjs',
  'scripts/inkbox-v02-save-precision.mjs',
  'scripts/inkbox-v02-news.mjs',
  'scripts/inkbox-v02-content.mjs',
  'scripts/inkbox-v02-past-life-encounters.mjs',
  'scripts/inkbox-v02-artifact-provenance.mjs',
  'scripts/inkbox-v02-world-runs.mjs',
  'scripts/inkbox-v02-playtest.mjs',
  'scripts/inkbox-v021-observation.mjs',
  'scripts/inkbox-v021-world-response.mjs',
  'scripts/inkbox-v021-world-runs.mjs',
  'scripts/inkbox-v021-persistence.mjs',
  'scripts/inkbox-v021-profile.mjs',
  'scripts/inkbox-v021-wanling-pair.mjs',
  'scripts/inkbox-v021-browser-perf.mjs',
  'scripts/inkbox-g7-cancel.mjs',
  'scripts/inkbox-t0-geography.mjs',
  'scripts/inkbox-t0-journeys.mjs',
  'scripts/inkbox-t0-integration.mjs',
  'scripts/inkbox-t0-browser.mjs',
  'scripts/inkbox-e0-three.mjs',
  'scripts/inkbox-e0-profile.mjs',
  'scripts/inkbox-intervention-regression.mjs',
  'scripts/inkbox-save-equiv.mjs',
  'scripts/inkbox-playtest.mjs',
  'scripts/inkbox-browser-smoke.mjs',
  'scripts/inkbox-browser-steady-view.mjs',
  'scripts/inkbox-smoke.mjs',
  'scripts/inkbox-longrun.mjs',
  'scripts/inkbox-three-realms.mjs',
  'scripts/inkbox-presentation.mjs',
  'scripts/inkbox-view.mjs',
  'scripts/inkbox-qol-check.mjs',
  'scripts/inkbox-g1-runtime.mjs',
  'scripts/inkbox-g1-host.mjs',
  'scripts/inkbox-g1-map.mjs',
  'scripts/inkbox-g1-longrun.mjs',
  'scripts/inkbox-g1-fixtures.mjs',
  'scripts/inkbox-g1-browser.mjs',
  'scripts/inkbox-g1-web-check.mjs',
  'scripts/inkbox-g1-integration.mjs',
  'scripts/inkbox-g2-fixtures.mjs',
  'scripts/inkbox-g2-combat.mjs',
  'scripts/inkbox-g2-presentation.mjs',
  'scripts/inkbox-g2-three.mjs',
  'scripts/inkbox-g2-browser.mjs',
  'scripts/inkbox-g21-terrain-equivalence.mjs',
  'scripts/inkbox-g22-runtime.mjs',
  'scripts/inkbox-g22-web.mjs',
  'scripts/inkbox-g22-browser.mjs',
  'scripts/inkbox-g23-observation.mjs',
  'scripts/inkbox-g23-runtime.mjs',
  'scripts/inkbox-g23-terrain.mjs',
  'scripts/inkbox-g23-browser.mjs',
  'scripts/inkbox-g23-render-browser.mjs',
  'scripts/inkbox-g24-fire.mjs',
  'scripts/inkbox-g25-fate.mjs',
  'scripts/inkbox-g25-sites.mjs',
  'scripts/inkbox-g25-breakthrough.mjs',
  'scripts/inkbox-g26-controls.mjs',
  'scripts/inkbox-g5-terrain.mjs',
  'scripts/inkbox-r1-lines.mjs',
  'scripts/inkbox-r1-sculpt.mjs',
  'scripts/inkbox-g5-water.mjs',
  'scripts/inkbox-g5-vegetation.mjs',
  'scripts/inkbox-longframe-raycast.mjs',
  'scripts/inkbox-g26-picking.mjs',
  'scripts/inkbox-g26-settlement.mjs',
  'scripts/inkbox-g26-human.mjs',
  'scripts/inkbox-g26-style.mjs',
  'scripts/inkbox-g26-fx.mjs',
  'scripts/inkbox-g26-watch.mjs',
  'scripts/inkbox-g2p0-ecology.mjs',
  'scripts/inkbox-g2p0-terrain-cache.mjs',
  'scripts/inkbox-p1-navigation.mjs',
  'scripts/inkbox-p1-browser.mjs',
  'scripts/inkbox-p1-loop-browser.mjs',
  'scripts/inkbox-browser-errors.mjs',
  'scripts/inkbox-owned-server.mjs',
  'scripts/inkbox-owned-server-check.mjs',
  'scripts/inkbox-cdp-ownership-test.mjs',
  'scripts/inkbox-render3d.mjs',
  'scripts/inkbox-render3d-m1.mjs',
  'scripts/inkbox-render3d-bridge.mjs',
  'scripts/inkbox-render3d-perf.mjs',
  'scripts/inkbox-render3d-m2a.mjs',
  'scripts/inkbox-render3d-m2a-browser.mjs',
  'scripts/inkbox-render3d-m2a-verify.mjs',
  'scripts/inkbox-render3d-m2b.mjs',
  'scripts/inkbox-render3d-m2b-browser.mjs',
  'scripts/inkbox-render3d-m2c.mjs',
  'scripts/inkbox-render3d-pilots.mjs',
  'scripts/inkbox-render3d-m2c-browser.mjs',
  'scripts/inkbox-render3d-m2c-soak.mjs',
  'scripts/inkbox-render3d-m2c2a.mjs',
  'scripts/inkbox-render3d-m2c2a-audit.mjs',
  'scripts/inkbox-render3d-m2c2a-browser.mjs',
  'scripts/inkbox-render3d-m2c2a-soak.mjs',
  'scripts/inkbox-render3d-m2c2a1-hlod.mjs',
  'scripts/inkbox-render3d-m2c2a1-hlod-browser.mjs',
  'scripts/inkbox-render3d-m2c2a1-forest.mjs',
  'scripts/inkbox-render3d-m2c2b0.mjs',
  'scripts/inkbox-render3d-m2c2b0-browser.mjs',
  'scripts/inkbox-render3d-m2c2b0-soak.mjs',
  'scripts/inkbox-environment-glb-reader.mjs',
  'scripts/inkbox-render3d-m2c2b-sample.mjs',
  'scripts/inkbox-render3d-m2c2b-sample-browser.mjs',
  'scripts/inkbox-realm-style-proof.mjs',
  'scripts/inkbox-realm-plane-proof.mjs',
  'scripts/inkbox-realm-cross-proof.mjs',
  'scripts/inkbox-realm-performance.mjs',
  'scripts/inkbox-png-diagnostics.mjs',
  'scripts/inkbox-m2c-image-metrics.py',
  'VISUAL_SCENARIO_SPEC.md',
  'ARTPASS_PROFILE.md',
  'ENTITY_PRESENTATION_CONTRACT.md',
  'ASSET_PRODUCTION_SPEC.md',
  'M2C2C_WORLD_SEMANTIC_MAP.md',
  'scripts/inkbox-render3d-m2c2b1.mjs',
  'scripts/inkbox-render3d-m2c2c-sites.mjs',
  'scripts/inkbox-render3d-m2c2c.mjs',
  'scripts/inkbox-render3d-m2c2c-leylines.mjs',
  'scripts/inkbox-render3d-m2c2c-fields.mjs',
  'scripts/inkbox-render3d-m2c2c-rifts.mjs',
  'scripts/inkbox-render3d-m2c2c-rift-wounds.mjs',
  'scripts/inkbox-render3d-m2c2c-purity.mjs',
  'scripts/inkbox-render3d-m2c2c-browser.mjs',
  'scripts/inkbox-render3d-m2c2c-soak.mjs',
  'scripts/inkbox-upper-qi-spatial-proof.mjs',
  'scripts/inkbox-c2c-test-utils.mjs',
  'scripts/inkbox-render3d-m2c2c-pilot-browser.mjs',
  'scripts/inkbox-c2c-browser-fixtures.mjs',
  'scripts/inkbox-render3d-m2c2d.mjs',
  'scripts/inkbox-render3d-m2c2d-browser.mjs',
  'scripts/inkbox-render3d-m2c2d-metrics.mjs',
  'scripts/inkbox-render3d-m2c2d1.mjs',
  'scripts/inkbox-render3d-m2c2d1-browser.mjs',
  'scripts/inkbox-render3d-m2c2d1-decomposition.mjs',
  'scripts/inkbox-render3d-m2c2d1-diagnostics.mjs',
  'scripts/inkbox-render3d-m2c2d1-framebuffer.mjs',
  'scripts/inkbox-render3d-m2c2d1-comparison.mjs',
  'scripts/inkbox-render3d-m2c2e-geometry.mjs',
  'scripts/inkbox-m2c2e-creation.mjs',
  'scripts/inkbox-m2c2e-generation.mjs',
  'scripts/inkbox-m2c2e-sculpt.mjs',
  'scripts/inkbox-m2c2e-expansion.mjs',
  'scripts/inkbox-render3d-m2c2e-browser.mjs',
  'scripts/inkbox-render3d-m2c2e-soak.mjs',
  '美术素材/参考资产索引.md',
  'scripts/cdp.mjs',
  'scripts/inkbox-vendor.mjs',
  'scripts/inkbox-vendor-check.mjs',
  'scripts/build-cultivator-assets.py',
  'scripts/character-blender-runtime.mjs',
  'scripts/inkbox-characters-check.mjs',
  'scripts/inkbox-characters-browser.mjs',
  'scripts/inkbox-busanzi-check.mjs',
  'scripts/inkbox-busanzi-browser.mjs',
  'scripts/inkbox-creatures-check.mjs',
  'scripts/inkbox-creatures-browser.mjs',
  'scripts/inkbox-a1-verify.mjs',
  'scripts/inkbox-a1-gates.mjs',
  'tests/README.md',
  'tests/fixtures/g21-terrain-rgba.json',
  'REALM_STYLE_PROFILE_SPEC.md',
  'M2C2B_SEMANTIC_ASSET_BINDING.md',
  'scripts/inkbox-render3d-m2c2b-content.mjs',
  'scripts/inkbox-render3d-m2c2b-content-browser.mjs',
  'scripts/inkbox-render3d-m2c2b-decorations.mjs',
  'scripts/inkbox-render3d-m2c2b-decorations-browser.mjs',
  'scripts/inkbox-render3d-m2c2b-artifacts.mjs',
  'scripts/inkbox-product-frame-timing.mjs',
  'scripts/inkbox-render3d-m2c2b-matrix.mjs',
  'scripts/inkbox-render3d-m2c2b-browser.mjs',
  'scripts/inkbox-render3d-m2c2b-purity.mjs',
  'scripts/inkbox-render3d-m2c2b-soak.mjs',
  '美术素材/三界视觉风格规划_美术方向文档_v1.md',
  'AGENTS.md',
  'LONG_TERM_DIRECTION.md',
];
// ⚠️ Three.js 运行时走**仓库内的 `vendor/three/`**（M1.1D D6），不再从 `node_modules/`
//    里硬塞文件——那是**包的安装产物**，不是源码，而且会被 `.gitignore` 静默挡住。
//    `vendor/` 由 `scripts/inkbox-vendor.mjs` 从 npm 依赖重新生成（5 个文件 · ~2 MB），
//    所以它永远可审计、可复现；`package.json` 里的 `three` 依赖**保留**给 node 测试用。
//    ⚠️ 用 DIRECTORIES 递归收录 ⇒ 以后往 vendor 里加文件**不必改这份清单**。
//    `剧情文案素材/`（2026-09-29 补齐）：`00_文案使用说明（AI与开发者必读）.md` 是
//    `HANDOFF.md` §4 列为**有约束力**的文档（UI 禁令 / 考古定名不得擅改 / 机制缺口→停走设计流程），
//    且 `core/lore.js`、`sim/reincarnation.js`、`world/World.js`、`scripts/inkbox-smoke.mjs`
//    共 5 处注释引用它的行号作为**定名出处** ⇒ 不入包则接手者读不到规则、代码注释悬空。
const DIRECTORIES = [
  'src/inkbox',
  'vendor/three',
  'assets/ui',
  '剧情文案素材',
  'assets/characters/cultivator/mesh',
  'assets/characters/cultivator/data',
  'assets/characters/cultivator/materials',
  'assets/characters/cultivator/docs',
  'assets/characters/busanzi/mesh',
  'assets/characters/busanzi/data',
  'assets/characters/busanzi/materials',
  'assets/characters/busanzi/docs',
  'assets/creatures/mesh',
  'assets/creatures/data',
  'assets/creatures/materials',
  'assets/creatures/docs',
  'assets/environment/mesh',
  'assets/environment/data',
  'assets/environment/materials',
  'assets/environment/docs',
];
// Historical release evidence is kept in Git history, not in the runtime ZIP.
const RELEASE_SUMMARIES = [];

function copyRelative(relative) {
  const from = path.join(ROOT, relative);
  if (!fs.existsSync(from)) throw new Error(`打包文件不存在：${relative}`);
  const to = path.join(STAGE, relative);
  copyPath(from, to);
}

function rewritePackageDocumentation() {
  const excluded = new Map();
  const markdownFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) markdownFiles.push(full);
    }
  };
  walk(STAGE);

  for (const file of markdownFiles) {
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/(!?)\[([^\]]*)\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+[^)]*)?\s*\)/g,
      (whole, imagePrefix, label, rawTarget) => {
        const target = rawTarget.startsWith('<') && rawTarget.endsWith('>')
          ? rawTarget.slice(1, -1) : rawTarget;
        if (/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(target)) return whole;
        const pathname = target.split(/[?#]/, 1)[0];
        if (!pathname) return whole;
        let decoded = pathname;
        try { decoded = decodeURIComponent(pathname); } catch { /* Keep literal path for diagnostics. */ }
        const resolved = path.resolve(path.dirname(file), decoded);
        if (resolved === STAGE || resolved.startsWith(`${STAGE}${path.sep}`)) {
          if (fs.existsSync(resolved)) return whole;
        }
        const relativeSource = path.relative(STAGE, file).replaceAll('\\', '/');
        const key = `${relativeSource} → ${decoded}`;
        excluded.set(key, { source: relativeSource, target: decoded, label: label || decoded });
        return `开发资料，运行包不附带：${label || decoded}（\`${decoded}\`）`;
      });
    fs.writeFileSync(file, content);
  }

  // This link was present in the source README before its destination was corrected.
  // Retain an explicit trail in the package even after the README points to CHARACTER_SPEC.
  excluded.set('README.md → assets/characters/cultivator/docs/COMPLETION_REPORT.md', {
    source: 'README.md',
    target: 'assets/characters/cultivator/docs/COMPLETION_REPORT.md',
    label: 'COMPLETION_REPORT.md（源工作区历史链接；当前README已改为CHARACTER_SPEC.md）',
  });

  const rows = [...excluded.values()].sort((a, b) => `${a.source} ${a.target}`.localeCompare(`${b.source} ${b.target}`));
  const lines = [
    '# 开发资料清单',
    '',
    '以下资料只用于开发、制作或历史记录，运行包不附带。正文中的对应引用已在打包时替换为明确说明。',
    '',
    '| 引用文档 | 开发资料路径 |',
    '| --- | --- |',
    ...rows.map(row => `| \`${row.source}\` | \`${row.target}\` |`),
    '',
  ];
  fs.writeFileSync(path.join(STAGE, '开发资料清单.md'), lines.join('\n'));
}

function copyPath(from, to) {
  const stat = fs.statSync(from);
  if (!stat.isDirectory()) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    return;
  }
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) copyPath(path.join(from, entry.name), path.join(to, entry.name));
    else if (entry.isFile()) copyPath(path.join(from, entry.name), path.join(to, entry.name));
  }
}

function countFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const full = path.join(dir, entry.name);
    return sum + (entry.isDirectory() ? countFiles(full) : entry.isFile() ? 1 : 0);
  }, 0);
}

function removeOutputDirectory() {
  const absoluteDist = path.resolve(DIST);
  const absoluteOutput = path.resolve(OUTPUT_DIR);
  if (!absoluteOutput.startsWith(`${absoluteDist}${path.sep}`)) {
    throw new Error(`拒绝清理发布目录范围外路径：${OUTPUT_DIR}`);
  }
  fs.rmSync(absoluteOutput, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  if (fs.existsSync(absoluteOutput) && process.platform === 'win32') {
    const script = [
      "$target = [System.IO.Path]::GetFullPath($env:INKBOX_PACKAGE_OUTPUT)",
      "$dist = [System.IO.Path]::GetFullPath($env:INKBOX_PACKAGE_DIST) + [System.IO.Path]::DirectorySeparatorChar",
      'if (-not $target.StartsWith($dist, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Refusing to remove outside dist: $target" }',
      'Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction Stop',
    ].join('; ');
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, INKBOX_PACKAGE_OUTPUT: absoluteOutput, INKBOX_PACKAGE_DIST: absoluteDist },
    });
    if (result.status !== 0) throw new Error(result.error?.message || result.stderr || '无法清理旧发布目录');
  }
  if (fs.existsSync(absoluteOutput)) throw new Error(`旧发布目录未能移除：${absoluteOutput}`);
}

function removeStageDirectory() {
  const absoluteDist = path.resolve(DIST);
  const absoluteStage = path.resolve(STAGE);
  if (!absoluteStage.startsWith(`${absoluteDist}${path.sep}`)) {
    throw new Error(`拒绝清理发布目录范围外路径：${STAGE}`);
  }

  let removalError = null;
  try {
    fs.rmSync(absoluteStage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (error) {
    removalError = error;
  }

  // Windows may transiently retain copied files (for example, while an indexer
  // has them open). Use the same guarded PowerShell fallback as the release dir.
  if (fs.existsSync(absoluteStage) && process.platform === 'win32') {
    const script = [
      "$target = [System.IO.Path]::GetFullPath($env:INKBOX_PACKAGE_STAGE)",
      "$dist = [System.IO.Path]::GetFullPath($env:INKBOX_PACKAGE_DIST) + [System.IO.Path]::DirectorySeparatorChar",
      'if (-not $target.StartsWith($dist, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Refusing to remove outside dist: $target" }',
      'Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction Stop',
    ].join('; ');
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, INKBOX_PACKAGE_STAGE: absoluteStage, INKBOX_PACKAGE_DIST: absoluteDist },
    });
    if (result.status !== 0) throw new Error(result.error?.message || result.stderr || removalError?.message || '无法清理打包暂存目录');
  }
  if (fs.existsSync(absoluteStage)) {
    throw new Error(`打包暂存目录未能移除：${absoluteStage}${removalError ? ` (${removalError.message})` : ''}`);
  }
}

try {
  for (const relative of FILES) copyRelative(relative);
  for (const relative of DIRECTORIES) copyRelative(relative);
  for (const relative of RELEASE_SUMMARIES) copyRelative(relative);

  // Source production acceptance needs the editable Blender master; the runtime package
  // intentionally contains only mesh/data/materials. Keep the full check in the repo.
  const packageJsonPath = path.join(STAGE, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  packageJson.scripts['test:characters'] = `${packageJson.scripts['test:characters']} --runtime-only`;
  fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
  rewritePackageDocumentation();

  if (packageJson.version !== APP.version || packageJson.scripts?.build !== 'node scripts/inkbox-package.mjs') {
    throw new Error('打包包身份或 build 脚本与 Inkbox 主线不一致');
  }

  const audit = spawnSync(process.execPath, ['scripts/inkbox-package-audit.mjs', STAGE], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (audit.status !== 0) throw new Error(audit.error?.message || audit.stderr || audit.stdout || 'Inkbox package audit failed');
  if (audit.stdout) process.stdout.write(audit.stdout);

  removeOutputDirectory();
  copyPath(STAGE, OUTPUT_DIR);

  const outputAudit = spawnSync(process.execPath, ['scripts/inkbox-package-audit.mjs', OUTPUT_DIR], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (outputAudit.status !== 0) throw new Error(outputAudit.error?.message || outputAudit.stderr || outputAudit.stdout || 'Copied package audit failed');
  if (outputAudit.stdout) process.stdout.write(outputAudit.stdout);

  fs.rmSync(OUTPUT_ZIP, { force: true });

  if (process.platform === 'win32') {
    const stageFromDist = path.relative(DIST, STAGE).replaceAll('\\', '/');
    const result = spawnSync('tar.exe', [
      '-a', '-c', '--options', 'zip:hdrcharset=UTF-8',
      '-f', path.basename(OUTPUT_ZIP), '-C', stageFromDist, '.',
    ], {
      cwd: DIST,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (result.status !== 0) throw new Error(result.error?.message || result.stderr || result.stdout || 'tar.exe 打包失败');
  } else {
    const result = spawnSync('zip', ['-qr', OUTPUT_ZIP, '.'], { cwd: STAGE, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(result.error?.message || result.stderr || result.stdout || 'zip 打包失败');
  }

  const fileCount = countFiles(STAGE);
  console.log(`Inkbox package built · v${APP.version} · ${fileCount} files`);
  console.log(path.relative(ROOT, OUTPUT_DIR).replaceAll('\\', '/'));
  console.log(path.relative(ROOT, OUTPUT_ZIP).replaceAll('\\', '/'));
} catch (error) {
  console.error(error?.stack || String(error));
  process.exitCode = 1;
} finally {
  removeStageDirectory();
}
