# 坐天观井 · 近距仇怨与玩法精简

2026-12-21，本地候选 `work/inkbox-slim-feuds`，沿用运行包版本 0.3.1。开发基线为本地 A 组 `902569b0bb9aa55140b8eed5f20d4f41e5c3c415`，与远端 `work/v031-equivalent@a3b6f0d` 的树相同。开工时核对的远端 main 为 `bd62ade03c56908ce5942f7100d6b5cb2bc38934`，不包含全部 A 组进展。本工作树接续 A 组已经完成的开发，未合并或更新远端。

交付时 `HEAD:src/inkbox` 的 Git 树为 `e7926d7c17507d82a5d6e53a080e70646327e58f`。在仓库执行 `git rev-parse HEAD HEAD:src/inkbox` 可核对提交和源码。首个包含本记录的提交可用 `git log --diff-filter=A --format=%H -- docs/development/SLIM_FEUD_DELIVERY.md` 定位。

## 观察方法

在凡界选择一位人物，点人物卡正面的「观因缘」。平面和三维图都以选中者为圆心画九格虚圈。仇人进圈时朱线转实。实线表示距离满足条件，是否正在交手要看当事人状态。战斗墨痕来自已造成的伤害，关闭墨痕仍会扣血。想看一次宏观干预，可播下秘境或洞府，再从「天下」近讯点回地点，查谁已动身、谁还在场、谁有收获或受伤。

## 世界规则与模块边界

- **人物。** 每个模拟步在人物行动前读一遍关系，复用本步 ID 索引。负分宿敌或仇怨生效，允许单向血仇，血仇须与双方本世及夺舍身份匹配。距离按平面坐标直线计算，含九格边界。按人物顺序在尚未配对的有效关联中取最近者，等距取较小 ID。每人每步最多一名对手，双方各在自己的行动回合复核距离、关系和生死。日常接战不保存追踪目标，不另抽随机数。
- **伤害。** 两人接近至 1.6 格内才可命中。重伤或避世可退，养伤、附身受控、在途、死亡或已飞升者不参与。出圈撤销上次的追击目的地。不同宗门、入魔、路遇野兽都不能单独触发个人攻击。宗门大战、万灵生态和灾害仍能独立造成伤亡。
- **行道与世界事件。** 撤下自动切磋、袭村、空调查，取消旧追踪任务。体修仅应对两格内的敌对万灵，逐步复核。取消无地点的仙使传承、丹会、随机禁术、灵兽认主，以及两条禁术触发的隔空追杀扣血。旧有所得与经历保留。地点探索和聚落危机继续演化。
- **旅程与界面。** 停止新增自动调粮、手工派船与指定远行，空行程跳过标记工作。旧船、旧行程仍可推进，封航恢复和半格位置反复存读后交割一次。人物命簿移除编辑页，保留四个观察页。瘟疫、传功法、降禁术与点化飞升从玩家工具栏退下，兼容调用和已有记录保留。
- **观察。** 因缘图补上单向来仇和近距优先显示，处理三维高度和标签避让。机缘近讯按地点收拢并回访现场，失考时明示。尚未做赶路尾迹和全过程回放，也未验证首次接触游戏的玩家能否自行读懂。
- **模拟开销。** 宗门在纳贡后复用聚落与成员计算，保留招募及维护顺序。移动和撤退效果跳过不需要的通用计算，有适用效果或观察钩子时走完整路径。世界事件历史保留最近 120 条，冻结记录后按变更替换，减少快照重复复制。成本登记的源码指纹同步更新。

## 计时与接战密度

本机 i3-12100，Node 24.11.1。用同一份真实存档分别恢复两版，关闭裂隙，预热各一次，按 ABBA 顺序重复两轮。每次 60 步，每步 3 日，计入推进与三界运行事件排空。下表总耗时为每版四次的中位数，P95 为每版 240 步的第 95 百分位。未计入读档、快照、绘制或测试摘要计算。命中数统计排出的 `combat-hit` 事件，受表现采样约束，不等于全部伤害次数。

| 起始存档 | 起始实体 | 180 日总耗时，毫秒 | 降幅 | 每步 P95，毫秒 | 命中事件 | 新版进圈步数 / 配对步数 |
|---|---:|---:|---:|---:|---:|---:|
| 100 年 | 895 | 1257.3 → 717.6 | 42.9% | 50.93 → 35.31 | 64 → 56 | 45 / 45 |
| 400 年 | 1396 | 2055.1 → 1167.9 | 43.2% | 79.27 → 58.30 | 111 → 0 | 0 / 0 |
| 1000 年 | 1399 | 1950.0 → 1079.9 | 44.6% | 70.87 → 54.91 | 473 → 5 | 19 / 10 |

400 年档全程有七对有效仇人，最近一次仍隔 23.74 格。千年档有 13 至 14 对。后期偶遇会明显变少。进圈不保证开打，开打也不保证命中。后续可先观察机缘、灵脉和聚落是否自然带来相逢，再决定是否调整距离。

这是规则删减和计算优化合计的本机结果，不能推算帧率或拆成单个模块的贡献。删除事件与攻击会改变随机流和后续世界轨迹。两批独立复测中，同版同档的世界、随机数状态及有序事件摘要一致。额外的只读逐步接战统计也核对了摘要。原始结果在本地 `reports/local/slim/final-perf-*.json` 及 `contact-diagnostics.json`，玩家存档和测试报告不随包分发。

复测时从候选目录执行以下命令。其余两档将 0400 替换为 0100、1000。

```powershell
node --expose-gc scripts/inkbox-slim-bench.mjs ../inkbox-v031-equivalent ../任务委托区域/inputs/saves/20260914-0400.json 2 reports/local/slim/check-0400.json
```

## 本地验收与限制

- Fast 的 71 个非打包入口及 Heavy 的四组回归通过。Heavy 覆盖干预、三界、存档等价与人物长跑。另跑了模拟测试。在旧船小数进度与标签优先级收尾后，重新跑过 slim、v02、v021、v03、t0、wti1、g2、g22、wx-e0 和 core，十项均通过。详细退出码见本地 `reports/local/slim/{finalfast,finalheavy,end}/status.txt`。
- 无头 Edge 串行通过 149 项，G1 人物与因缘 10，G2 战斗特效 12，G2.2 交战近讯 8，T0 旧行程 30，WT-I1 地图与旅程 89。三维使用 Intel UHD Graphics 730。战斗夹具用正式出生与关系接口构造仇人，验证真实扣血、墨痕开关与近讯。重开墨痕后在同一个世界加入新仇人，取实际绘制的首帧，防止原对手退避或短效过期干扰检查。
- 回归中修复的其他边界包括新世界尚无灾害记录时的空值存读、半格船位读档后退、山地范围圈起伏和标签遮挡。规则改动使固定种子自然长出的宅院与宗门大殿样本从 95 / 7 变为 72 / 4，保留精确断言、地形遮挡和拾取验证。未放宽性能预算。
- `npm run build`、`npm run test:package` 均通过。解压后又通过包审计与 `npm run test:slim`，共核对 844 个文件、17 个 GLB、266 个脚本目标和 117 份 Markdown 的本地链接。未运行 800 年 Nightly、全部可选实验页面、可见窗口人工试玩、跨设备帧率测试或远端 CI。

## 回退

旧工作树和基线保留。切换前导出独立存档副本。需要对照或回退时在原工作树运行基线并加载更新前备份，或从上述固定基线另建工作树。新版已发生的伤亡、退避和随机演化无法用回退代码逆转。不要用新局覆盖原始备份。

## 本轮文件清单

以下按目录列出全部 58 个文件，包含本记录。运行包和本机报告由忽略目录另存。

- `.` 下的 `PLAYER_GUIDE.md`、`README.md`、`package.json`。
- `docs/development` 下的 `SIMULATION_COST_REGISTRY.json`、`SLIM_FEUD_DELIVERY.md`。
- `scripts` 下的 `inkbox-a2-rest.mjs`、`inkbox-a3-retreat.mjs`、`inkbox-feud-contact.mjs`、`inkbox-g1-browser.mjs`、`inkbox-g1-integration.mjs`、`inkbox-g1-web-check.mjs`、`inkbox-g2-browser.mjs`、`inkbox-g2-combat.mjs`、`inkbox-g2-fixtures.mjs`、`inkbox-g22-runtime.mjs`、`inkbox-g24-fire.mjs`、`inkbox-package.mjs`、`inkbox-playtest.mjs`、`inkbox-render3d-m2c2a.mjs`、`inkbox-render3d-m2c2b-sample.mjs`、`inkbox-save-equiv.mjs`、`inkbox-sect-settlement.mjs`、`inkbox-slim-bench.mjs`、`inkbox-t0-browser.mjs`、`inkbox-t0-journeys.mjs`、`inkbox-uni-b1-feud.mjs`、`inkbox-uni-c-sites.mjs`、`inkbox-w01-paths.mjs`、`inkbox-world-event-cleanup.mjs`、`inkbox-wti1-browser.mjs`、`inkbox-wx-b-hex.mjs`。
- `src/inkbox/g1` 下的 `characterRuntime.js`。
- `src/inkbox` 下的 `main.js`。
- `src/inkbox/render3d` 下的 `CameraRig.js`。
- `src/inkbox/sim` 下的 `biography.js`、`daoActivities.js`、`divine.js`、`life.js`、`relations.js`、`sectEconomy.js`、`sects.js`、`transit.js`、`war.js`、`worldEvents.js`。
- `src/inkbox/ui/g1/presentation` 下的 `characterCard.css`、`characterCardView.js`、`mingpuView.js`。
- `src/inkbox/ui` 下的 `inspectPanel.js`、`realmInspector.js`、`tools.js`、`transitPanel.css`、`transitPanel.js`、`worldNews.js`。
- `src/inkbox/ui/v02` 下的 `eyeFacts.js`、`eyeLayer.js`、`heaven.css`、`heavenControls.js`。
- `src/inkbox/wanxiang` 下的 `effects.js`。
