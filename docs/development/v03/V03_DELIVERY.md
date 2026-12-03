# V0.3《观世知命》开发与验收

**本地阶段候选。** Windows 解包后双击「启动水墨沙盒.bat」。预设入口为 `http://127.0.0.1:4180/inkbox.html`，Three 可在启动菜单选择。版本准入状态见下方实测。

## M0 定卷

2026-12-02 冻结唯一集成分支 `integration/v03-guanshi-zhiming`。正式游戏入口为 `inkbox.html`，Canvas 与 Three 使用同一原生同步模拟。此次复验从 V0.2.1 本地候选 `15e33856b1a7bde273dbd290c493c5cabda2c8db` 出发。上一轮已在该树通过本地 Fast／Heavy、打包及精确存档验收。

| 锚点 | 实查 |
| --- | --- |
| 正式 main | `bd62ade03c56908ce5942f7100d6b5cb2bc38934` |
| 当前工作基线 | `15e33856b1a7bde273dbd290c493c5cabda2c8db`，树 `da51d1a85cba70e468b83ad2196f789f537894f7` |
| #84、#85 远端 | `28ef7ad69d9d1aab532c5f1b5995a70f97cbc335`，均为开放草稿，#85 目标为 main |
| 观世专项 | `dd6403e032854f3b8cceb69327bcdad8ec8e07d2`，与工作基线在 `28ef7ad` 后分叉，两边分别有 6 与 13 个提交 |

观世专项提供可复用的战斗距离过滤、感知读取、生平投影、四卷、来源返回和健康展示。两侧改动重叠 19 个文件，预演有 12 处内容冲突。按独立切片接入已核对实现，保留 V0.2.1 的精确槽位、择地新闻日期排序、提交态天宪与原物本世身份。各切片用普通回退提交撤回。历史恢复 #78 保持开放。[草稿 #85](https://github.com/sjh20016/inkbox/pull/85) · [Issue #78](https://github.com/sjh20016/inkbox/issues/78)

QA-001 工作资料包含 01 至 12 文档、截图索引、浏览器样本及 `C100-fly-closed.cpuprofile`。工作目录没有 CHECKPOINT 所列的 `A_day481.json`、`A_real_followup.json`、`A_day481_100y.json`、`B_control_start.json`、`B_capital_tide_start.json`、`C_expanse_start.json`、`C_expanse_start_100y.json`、`C_browser_export_100y.json` 八份完整快照。替代夹具由正式创世、正式推进和精确 v11/G8 生成，另记种子、场景、步长、日期、规模、人口和文件哈希。复现输入与原始性能数据留在本地忽略目录。Node 24.11.1 的 `npm ci` 已通过。

```powershell
$env:INKBOX_V03_FIXTURE_SCENARIO = 'living-land'
$fixtureScript = (Get-Content 'scripts/inkbox-v03-fixtures.mjs' -Encoding UTF8 -Raw).Replace('../src/','./src/')
$env:INKBOX_V03_FIXTURE_OUT = (Join-Path (Get-Location).Path 'reports/local/v03/fixtures')
Push-Location '../inkbox-v021-release'
try {
  $fixtureScript | node --input-type=module - expanse
} finally {
  Pop-Location
}
```

## QA-001 对照

| 编号 | 开工实查 | 复验状态 |
| --- | --- | --- |
| QA-001 成熟广境长帧 | 原报告提供 Debian CPU Canvas 的历史样本 | **部分解决**。同档实机飞行对照显示收益和回归，P95 门槛待达。 |
| QA-002 槽位容量 | V0.2.1 已有事务槽位，需要提前呈现备份路径 | **已通过复验**。两渲染器正式导入、槽位恢复和文件下载相等。注入配额失败后旧槽位和当前世界保留。 |
| QA-003 创宗循迹 | 旧创宗记录缺稳定宗门引用 | **已通过复验**。两宗争脉的两条真实近讯均走通宗门、创始人及返回。 |
| QA-004 首次观察 | 观世专项已有导航，首次发现需要真实试玩 | **已通过复验**。正常开天后可观察聚落与人物，推进后回访原记挂。 |
| QA-005 天宪作用口径 | 落笔前缺少对象口径 | **已通过复验**。有主灵脉和受益宗门由实际落笔记录印证，合法空圈也完成实机落笔。 |
| QA-006 三界统计 | 需要区分凡界概况和当前界域 | **已通过复验**。三界分列和真实幽冥往返通过，Canvas 局部界窗的口径有定向回归。 |

## 阶段实装

| 阶段 | 接入内容与实际边界 |
| --- | --- |
| M1 息壤 | 提交态复用未变地形几何和块。Canvas 使用已提交的开放矩形遍历势力画布。感知和妖兽查询沿用原目标顺序，交通规划复用四邻居缓冲。领土洪泛和帧调度待专项验证。 |
| M2 藏世 | 大幅面创世提前说明备份路径。存档栏展示站点、后端与可得的估算，失败可直接导出当前世界。手动与自动保存在同一同步边界捕获 World 和 G8。复用 v11、事务槽位和旧档备份。 |
| M3 观世 | 「天下」「此处」「手札」「记挂」同用观察书架。创宗近讯携带真实宗门和创始人，逝者入口核对名录死亡日。天下保留首次观察入口，界域统计分列凡界、上界、幽冥。返回可恢复原卷、对象、界域和镜头。 |
| M4 知命 | 人物卡保留一个命簿入口，速览提供现况和最多三条有据转折。生平保留来源、失考和确证的跨界边界。记挂核对本世身份，旧档有换身证据时保留原条目并中止错误定位。 |
| M5 因果 | 天宪地图虚圈写明生灵、修士、有主灵脉、关联宗门、山门及聚落。合法空圈可落笔。手札给出施行记录、阶段读数和返程入口。聚落、宗门和灵脉卡解释原有恢复、供养和区域倍率。精准塑命沿用命簿里的已有入口。 |

### 性能本地证据

冻源替代输入为 `expanse-100y-seed20260914-living-land-g8exact.json`。凡界 512 × 320、世界日 36,000、实体 895、宗门 9、上界实体 9、幽冥实体 28。生成步长 30 日。文件为 18,353,640 字节，SHA-256 为 `36cbd6a1f6371031d6b8a3477bb8c9c92deb2ea435f51eeb2d87fcde6b8b9f7c`。

原生 ABBA 对照从本地 V0.2.1 基线到性能检查点 `22958ce`，覆盖 dt 0.1 与 3，3 步和 10 步各做独立恢复。104 个检查点的完整可序列化 World、G8、已注册 RNG 与编年插入顺序相等。10 步样本两种 dt 的累计推进耗时由 822.70 降至 654.15 ms、由 895.00 降至 693.55 ms。几何 ABBA 的 20 次全脏提交时间下降 23.17%，地形拷贝计数从 16,384,000 降至 3,276,800 元素。拷贝计数仅统计地形元素，快照发布耗时另见分段报告。

同一替代档的停、常速、飞行实机基线，每档左右栏打开／折起各 3 次，每次 30 秒，Canvas 与真实 Three 各 18 个样本。Canvas 原始 14 样本、续跑 4 样本和 Three 18 样本独立保留。Three 采用 Intel UHD Graphics 730 的 ANGLE/D3D11 硬件 WebGL。原始报告在本地 `reports/local/v03`，含 `browser-baseline-canvas`、`browser-baseline-canvas-resume`、`browser-baseline-three`、`native-pair.json` 与 `native-pair-extended.json`。

### 玩家入口与历史能力

| 入口 | 检查方法 |
| --- | --- |
| 首次观察、近讯、人物命簿、记挂 | 正式页面从真实人物和地方打开，检查原始身份及两级返回。 |
| 聚落灾后、行愿、手札 | 从同一聚落的灾后条件和实际援助开始。现有 `test:resilience`、`test:e2-lite` 和 `test:v03` 分别核对恢复、回执及展示口径。 |
| 万灵、奇遇、交通、三界与跨界 | 从「此处 → 分类名录」进入万灵、通衢和三界。现有 `test:w01`、`test:t0`、`test:wanxiang:s1`、`test:g1` 继续覆盖正式机制与入口。 |
| 装备原物、精准塑命 | 命簿的修持、经历及改命沿用实际对象和原命令。V0.2.1 的原物身份与 G1 操作回归继续生效。 |

### 复验命令

```powershell
npm run test:v03
node scripts/inkbox-v03-playtest.mjs --cases=new-canvas,390-canvas,680-canvas,960-canvas,history-three
node scripts/inkbox-v03-browser-perf.mjs --renderers=canvas,three --speeds=0,2,5
npm run build
npm run test:package
```

两种浏览器脚本用 `--save=<绝对路径>` 指定同一完整 v11/G8 文件。性能脚本要求运行目录为被测源码的工作区。三维用例与其他 GPU 测试串行。原始截图、测量样本与复验卷在本地 `reports/local/v03`，可配合玩家包核对。

当前为本地阶段候选。正式准入须完成候选全量复验、长期差分和卡芙卡独立玩家复验；性能结论按具体样本记录。

### 飞行档实机对照

Windows x64，Intel Core i3-12100，Intel UHD 730，Edge 158.0.4370.45，1366 × 768，DPR 1。候选采样源码为 `81f5a4a8552144c63f1279c8a4d73687a511b8fb`。两端用相同 v11/G8 替代档、位面、镜头和观察对象。表中各项取三次 30 秒样本的中位数。RAF 由独立浏览器回调观测，Long Task 来自浏览器 PerformanceObserver。

| 运行条件 | RAF P95（毫秒）基线 → 候选 | Long Task 累计（毫秒）基线 → 候选 | 推进（日／秒）基线 → 候选 |
| --- | ---: | ---: | ---: |
| Canvas 展开书架 | 133.3 → 133.3 | 16,864 → 13,852 | 58.88 → 58.75 |
| Canvas 收卷 | 116.9 → 133.4 | 16,267 → 14,051 | 59.17 → 57.56 |
| Three 展开书架 | 100.0 → 83.4 | 12,306 → 9,152 | 59.46 → 57.44 |
| Three 收卷 | 100.0 → 100.0 | 10,737 → 10,219 | 58.06 → 55.16 |

四组推进都达到基线的 95%。飞行档 P95 降低 30% 的目标四组均未达到，Long Task 降低 25% 仅 Three 展开书架达到。Canvas 收卷 P95 增加 14.1%。候选继续作为阶段候选，QA-001 标为「部分解决」。Canvas 续跑的四个基线样本与首批基线分时采集，保留了各自的原始时间戳和清理记录。

内部分段的飞行档 P95 显示，Canvas 收卷 `advanceWorld` 降自 74.3 至 65.1 毫秒，`render.canvas` 为 31.6 至 31.5 毫秒，`readView.publishComplete` 为 20.0 至 21.3 毫秒。Three 展卷 `life.entity-loop` 为 46.1 至 36.2 毫秒，`advanceWorld` 为 64.0 至 52.4 毫秒。合成帧间隔仍受交付与绘制共同影响。后续应针对同档 Canvas 收卷追加交错对照，核对人物循环、提交发布的拷贝和浏览器调度。

原始数据、每组的 P50／P95／P99、Long Task 个数和累计、工作次数、渲染调用、堆与 DOM 变化见 `reports/local/v03/browser-*`。汇总文件为 `performance-comparison.json`，曲线为 `performance-fly.png`。曲线以对应百分位的三次样本中位数绘制。单段内存差量仅覆盖采样窗口。

常速与暂停另有 24 个候选样本。暂停时 Canvas P95 从约 133 毫秒降到 100.1／116.7 毫秒，Three 约 33.5 毫秒。常速的首轮 Three 收卷出现 P95 50.0 → 83.3 毫秒、日／秒 5.98 → 5.04 的波动，原始结果继续保留。另有四次常速近景采样，实际打开人物 5 的速览和人物 87 的长命簿，Canvas 与硬件 Three 均完成。

Three 常速收卷按 A1／B1／B2／A2 交错复采后，四次 P95 依次为 50.0、33.5、49.9、66.7 毫秒，推进为 5.98、5.99、5.97、5.87 日／秒。首轮的吞吐下降在这一组没有重现。两批样本共同说明该条件仍有波动，后续性能裁定应继续保留交错对照。`recheck-normal-three-*` 记录了每次真实硬件运行。

Canvas 飞行收卷另录两份独立 CPU Profile。单次 30 秒中的自耗时样本权重，`geometryFor` 约 1,776 → 1,447 毫秒，`readEffects` 约 1,531 → 1,117 毫秒，`terrainLayer.render` 约 1,604 → 1,444 毫秒。邻域遍历仍在主要热点之列。两边都启用了工作量采集，调用计数本身也进入热点表。原始文件在 `profile-baseline-canvas` 和 `profile-candidate-canvas`，重点条目见 `profile-summary.json`。

### 续跑与浏览器实证

- v11 分叉在恢复当下、30 日和 365 日完整相等。测了新广境、带活动天宪和完整三界的百年广境，并做 V0.2.1 对性能检查点的同档 365 日比较。逐点 SHA 和 G8 签名在 `reports/local/v03/continuation.json`。
- 小幅 200 × 128 和中幅 288 × 180 分别用冻结基线真实创世。纯性能分支与基线在当下、30 日、365 日和 10 年的 World 与 G8 签名相等。证据见 `continuation-small-medium.json`，两份夹具在 `fixtures-small-medium`。
- 新局 Canvas 用正式创世、首观、近旁人物、记挂、命簿与返回入口。真实速度控制推进 15 日后仍能定位原记挂对象。两宗争脉在 Canvas 与 Three 上分别验证两门真实创宗消息、对应开宗者、双层返回、天宪短点、拖动取消、手札操作、游戏内推进一年与活动／结束状态存读。
- 成熟广境使用正式文件选择器，Canvas 与 Three 各完成整份 World/G8 的槽位恢复及 JSON 下载，下载内容与保存前序列化数据逐字节一致。390、680、960 像素下用真实指针确认书架、界域统计和整个存档浮层，备份钮通过元素命中。图证见 `verified-new-canvas`、`verified-mature-canvas`、`final-layout-and-history` 及 `final-scenario-b`。
- 680 像素的隔离 Edge 站点上向实际 IndexedDB 写入注入 `QuotaExceededError`。页面显示失败与备份入口，5,367,515 字符的先前槽位内容逐字一致，当前 World 归属保持正确。通过浮层按钮下载了精确备份。`final-quota-canvas` 保留故障截图和结果。
- 百年广境的灵脉 3 在（215，111）。地图预览及正式施行记录各确认半径 8 格内有 1 位修士和 1 个关联宗门。`final-coverage-canvas` 保留真实地图与落笔回执。
- Canvas 实机从松坳原村立愿，使用既有降灾和焚林，再通过原生推进器度过十年。赤地旱岁结算为松坳受损，原村存续愿达成，手札回到同一聚落。正式槽位和自动保存均恢复同一手札，原世界在无效手札导入后保持可用。七项结果及真实回执图在 `final-e2-lite-retry`。
- 同一 1,366 × 768 视口、同一百年广境和镜头的四卷前后图，可对照 `browser-baseline-canvas/canvas-s0-open-closed-overview-mortal-r0.png` 和 `browser-candidate-paused-normal/canvas-s0-open-closed-overview-mortal-r0.png`。近景长命簿图位于 `browser-candidate-near`。
- 重建样本中凡界逝者 32 于世界日 26,100 入名录，现存幽冥对象 2000004 的魂源与死亡日一致。真实 Three 可读原逝者的 6 条保留经历，再进入幽冥命簿，随后恢复凡界、原逝者、天下旧闻和同一镜头。幽冥命簿如实显示保留零条。原 QA 中宁澜泉与司徒扶心的精确检查点缺失。既有 G1 检查另核对有来客凭据的上界迁移和错误身份拒绝。
- 独立只读审查先发现了逝者近讯误用生者身份字段和旧记挂追错夺舍对象。两处已改为按真实证据核验，并补到已有近讯与 G1 回归。最终魂路和存档浮层复审无新增高优先级问题。

### 准入与回退

通过按阶段路径复验的改动可在本地独立游玩。用于复验的核心档由冻结基线在 `expanse` 幅面、`living-land` 场景重建。先以 Windows 玩家入口打开，依次试「天下」近讯、人物命簿、天宪试圈和存档备份，再导入百年档对照界域与帧时间。当前 Windows 包由 `npm run build` 生成到 `dist/zuotian-guan-jing-inkbox-0.3.0.zip`，候选 SHA 与完整门禁记录在本地 `reports/local/v03/release-gates`。开发分支可按阶段提交普通回退，基线为 `15e3385`，纯性能检查点为 `22958ce`。

卡芙卡的第二轮独立试玩、缺失原 QA 八个存档的逐案复验、各规模的 30／100 年长对照与正式发布准入尚待完成。正式发布还需要处理飞行档尾部帧间隔，Canvas 收卷优先复测。
