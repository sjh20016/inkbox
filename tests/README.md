# Inkbox 测试入口与脚本分层

天道归位 V0.2 的 Fast Gate 入口为 `npm run test:v02`，覆盖真实法则消费者、G8 地形精度、因缘与遗物、内容来源及观察纯度。`node scripts/inkbox-v02-playtest.mjs` 运行正式页面的 Edge 双渲染器矩阵。可按 `1366-canvas`、`960-three`、`680-three`、`390-canvas`、`origins`、`expanse` 选择组。`mature` 读取 `INKBOX_V02_MATURE` 中用分号分隔的 v11 文件。`node scripts/inkbox-v02-world-runs.mjs` 支持 `passive`、`law`、`observe` 和 `restore-long`。[试玩](../docs/development/v02/V02_PLAYTEST.md) · [存档与准入](../docs/development/v02/V02_DELIVERY.md)

万象归一 V0.1 的 Fast 新增 `inkbox-v01-powers.mjs`、`inkbox-uni-c-sites.mjs` 和 `inkbox-uni-b1-feud.mjs`。`node scripts/inkbox-v01-playtest.mjs` 使用真实 Edge、正式页面和实际控件，记录双渲染器、桌面与窄屏、两条核心路线及活动态存档。可用参数 `desktop`、`three`、`960`、`680`、`mobile` 选择矩阵成员。增加 `mature` 时，用环境变量 `INKBOX_V01_MATURE_SAVE` 指定有三界运行状态和实际飞升史的成熟 v11 存档。[整合交付](../docs/development/V01_UNIFICATION_DELIVERY.md)

WX-E-M2 adds `test:wx-em2` to Fast for default-off, nested wall attribution, exception unwinding and bounded raw samples. `test:wx-em2:native` compares the frozen combined #72 source with the current source at every complete boundary, using real 100/400-year v11 inputs (`--checkpoint-root=...`). `profile:wx-em2` records independent ABBAABBA Node trials; `profile:wx-em2:browser` uses installed Edge/owned CDP and real Canvas/WebGL. Default browser ABBA has no CPU profiler; `--cpu-profile=1 --rounds=1 --sequence=B` is a separate diagnostic run. Large raw files stay under ignored `reports/local/wx-em2`. These checks do not approve fixed dt or resumable production simulation.

WX-E0 增加 `npm run test:wx-e0` 并进入 Fast：成本卡/受审哈希/新增模块门禁、计量开关的完整世界与 RNG 等价、人物技能资格、原物与地点生命周期。保留原 Fast/Heavy。`profile:wx-e0` 使用固定源码快照和真实检查点做关闭诊断的交错对照，另做阶段计量及 S/B 重放；`test:wx-e0:browser` 使用隔离 Edge/CDP 验证新世界/100年/400年、Canvas/Three、三速度各60秒，另做三视口 UI 检查。`INKBOX_WX_E0_SELF_CHECK=1` 仅为5秒脚本自检；`INKBOX_WX_E0_VIEWPORT_ONLY=1` 只运行两渲染器六组真实视口交互，不代替性能验收；`INKBOX_WX_E0_REPORT_DIR` 可把复测保存到独立目录。规则见 [模拟成本准入合同](../docs/development/SIMULATION_COST_CONTRACT.md)，大检查点和性能JSON仍放忽略目录。
WX-S1.1 增加 `npm run test:wanxiang:s11`（已加入Fast）：12/13/16/24节点、首因／最新关键证据、5/7/12次付费回助、来历与寻回区分、历史身份称谓、24/128来源上界、同日顺序与只读反例。`npm run test:wanxiang:s11:browser` 在原三视口脚本上增加自然最新回助、受控16节点尾声、Tab/Space来源开合与旧世界按钮拒跳。自然档与原性能脚本继续复用，见 [S1.1交付](../docs/development/WX_S11_DELIVERY.md)；巨大检查点、截图和本地报告不入包。

WX-S1 增加 `npm run test:wanxiang:s1`：四家族正式来源、回助/关系区分、跨界与夺舍、本世导航、稳定有界选择、v11/旧档、100 次只读及原生推进世界/RNG 等价；加入 Fast，原门禁保留。`test:wanxiang:s1:browser` 使用隔离 Edge/CDP 验证自然秦少舒命途、Canvas 桌面/窄屏与实际 Three；`profile:wanxiang:s1` 从已有三个百年自然检查点提取，`--extend=400` 才显式续跑一条成熟世界；`profile:wanxiang:s1:perf` 对真实 100/400 年检查点做人物查询和完整世界/RNG ABBA。检查点默认 `reports/local/wx-s1/natural`，生成命令与局限见 [交付](../docs/development/WX_S1_DELIVERY.md)。

WX-D 新增 `npm run test:wanxiang:d`：有界陆路供给、真实绕障赴事、剩余特殊资源与沉寂旧址、付费疗伤与护关、宗门照护、命卦选择、v11 任务恢复及三界短期推进。保留 Alpha/B/C 与完整 Fast/Heavy。`profile:wanxiang:d` 从三个正式小景种子运行100年，恢复各自v11存档续30年，首种子续至200/400年；`profile:wanxiang:d:perf` 从该400年真实存档重复30日原生推进并核对确定性，不代表GPU或跨版本提速。`test:wanxiang:d:browser` 复用隔离Edge/CDP检查三视口、五页、改命敕改、因缘回执、旧址和存读档；自然与受控样本分别标识。结果见 [WX-D交付](../docs/development/WX_D_DELIVERY.md)。

V0.2-B 新增 `npm run test:wanxiang:b`：生命周期、交通、洞府、道种、血脉、卦象与连续命途。`profile:wanxiang:b` 生成自然及成熟续跑画像；`test:wanxiang:b:browser` 检查三视口、改命、存读档及回访。详见 [B 交付](../docs/development/WX_B_DELIVERY.md)。

`npm run test:wanxiang` 验证隔离万象塑命 V0.2 Alpha 的目录、Profile、改命、三界存档、DNA、真实功法与技能、经历、原生付费疗伤、遗物继承和 UI 命令。加入 Fast，原 Fast/Heavy 保持不变。`npm run test:wanxiang:browser` 使用仓库隔离 Edge/CDP 和自有服务验证桌面/窄屏 Canvas 与实际 Three、五页命簿、预览提交和存读档；软件光栅结果不代表 GPU 性能。`npm run profile:wanxiang` 执行两种子自然30年样本，原生推进不注入奖励，不作为长期平衡结论。范围和未接线机制见 [Alpha 交付记录](../docs/development/WANXIANG_SUMING_V02_DELIVERY.md) 与 [逐项矩阵](../docs/development/WANXIANG_SUMING_V02_ALPHA_MATRIX.md)。

> RG2（2026-10-28）：新增玩法原型的定向检查与集成边界见 [玩法扩展接入约定](../docs/development/FEATURE_EXTENSION_CONTRACT.md)。`scripts/` 中仍有大量核心、手动浏览器、GPU、开发和历史可复现实验；文件数量不构成删除依据。本次治理**未减少任何测试断言或 CI 门禁**，也未调整打包脚本清单。


`npm run test:e2-lite` 检查三类真实回执、Canvas/Three 完整笔划与取消、两类只读行愿、本世身份/期限、v11 兼容和坏块拒载、观察开关的世界事实与 RNG 等价；加入 Fast，不削减原 Fast/Heavy。

`npm run test:e2-lite:browser` 使用现有隔离 Edge/CDP，通过正式创世菜单与原生鼠标操作验证手札、真实人物/聚落立愿、回执、十年结算、命名槽/自动保存及非法新块导入；Canvas 1366×768、Three 1280×720，默认端口4243。`INKBOX_URL`、`INKBOX_PORT`、`INKBOX_REPORT_DIR` 可指定；`INKBOX_RENDERER=canvas` 或 `3d` 可单独复验。时间以原 `advanceDays` 加速，未伪造人口或结局；软件光栅只作功能验收，不作 GPU 性能结论。范围、截图和限制见 [E2-Lite 交付说明](../docs/development/E2_LITE_DELIVERY.md)。

## G8 验证选择

- RNG、时钟与保存恢复：运行 `npm run test:g8`，并按改动运行相关 Fast/Heavy；正式集成保留完整门禁。
- 正式入口存读档：运行 `npm run test:g8:browser`，检查真实浏览器交互。
- 长期生态：按影响选择定向人口验证；需要长时段证据时使用 800 年 Nightly，并区分长测阶段与整个 job 的结论，不要求每次人口修改都跑 800 年。
- 成熟世界性能：使用真实浏览器和明确记录的成熟世界场景进行性能测量；软件光栅功能测试、Node 长测不替代 GPU 性能证据。见 [成熟世界基线](../docs/development/G8_MATURE_WORLD_BASELINE.md)。

`npm run test:g8` 检查历史 RNG 序列、运行期完整恢复及异常回滚、普通进食的静态植被契约、跨界法宝 ID。
`npm run test:g8:browser` 复用隔离 Edge/CDP 实际打开正式页面，覆盖自动/手动保存、异步快照边界、配额失败、导出/文件导入、旧档、坏检查点拒载与世界切换；加入现有手动 Browser Smoke。默认端口4241，`INKBOX_URL` / `INKBOX_REPORT_DIR` 可指定，采用软件光栅做功能检查，不作GPU性能裁决。

`npm run test:wti1` 覆盖目录驱动的17种真实投放、共享临时选择状态、同修士第二次付费行动、T0移动权接管、双可选区块/旧v11、海上持粮与御空联合存读档、一次交付。加入 Fast，保留原 Fast/Heavy；实机验收另由正式页面的原生控件和地图指针完成。

`npm run test:w01` 检查真实物种、聚合捕食/袭村与安抚、地灵迁衰、浅滩地形/枯痕到期、十二道途目标与实际代价、实例身份/只读性、旧档兼容及正式推进存读档。加入 Fast，既有 Fast/Heavy 完整保留。`npm run test:w01:browser` 为手动真实 Edge 验收：先启动服务（默认4233，`INKBOX_URL` 可改），导入明确标注的受控正式存档，再通过原生控件投放、检视、存读档和施放地形神力；需要本机浏览器及其自有进程清理权限。夹具不增加修士投放按钮。结果、非空场景性能对照和未验证边界见 [W0.1 记录](../docs/development/W01_WANLING_DELIVERY.md)。
`npm run test:t0` 检查陆路/永久水路/飞行可达、港口及缓存边界、真实货物与人物行程、封海恢复、v11独立存档块、同ID/守恒/幂等，以及正式 Life/advance/神力和内部地形事务接线。已加入 Fast。`npm run test:t0:browser` 为手动实际 Edge/CDP 操作，默认先启动4231并打开正式 `inkbox.html?scenario=t0`；它不替代CPU门禁，也不宣称全平台性能通过。场景与结果见 [T0交付](../docs/development/T0_TRANSIT_DELIVERY.md)。

`npm run test:g7` 检查正式 Canvas 拖动的确认/取消、长按力度与水体手势聚合，以及异步保存不清除新编辑、读档固定槽位/保留等待期间的新操作、拒绝神力不消耗玩家工具随机流。它执行正式监听器和 QoL 控制器，加入 Fast；真实菜单、身份、宗门援助与双 renderer 连贯试玩另留浏览器证据。

`npm run test:p0` 复用 P0 的输入/三界、有限水体/洪水归属、真实神力结果与有界三维表现 CPU 检查，加入 Fast。它不替代实际 GPU 试玩或性能对照；已有 P0 场景和硬件边界见 [P0 交付](../docs/development/P0_THREE_PLAYER_EXPERIENCE_DELIVERY.md)。

`npm run test:c1` 集中检查绝对18岁成年、凡人出生与真实双亲、转世身份与0级寿元、真实修炼延寿/折寿、守恒供养与断供恢复收徒，以及均质地形领地洪泛终止性。已加入 Fast。

C1 有限画像为 `npm run profile:c1 -- --run --out=reports/local/c1/profile-final`（三个正常种子各300年及和平队列），另用 `--supply-only --out=reports/local/c1/profile-final` 生成15年断供/洪水/抽水对照及两个真实存档。启动服务器后用 `INKBOX_URL` 指定地址运行 `npm run test:c1:browser`，默认4207；浏览器需要这两个对照存档。`npm run profile:c1:cpu -- --baseline=<E0源码目录>` 是512×320有限CPU对照，需要基线的 `src/` 和 `package.json`，不测GPU。以上手动项不进入 Fast/Heavy；结论及边界见 [C1交付记录](../docs/development/C1_MORTAL_FOUNDATION_DELIVERY.md)。

`npm run test:e0` 定向验证一座聚落的记挂、真实抽水笔录、同名旧址身份、地方史保留边界、撤销和世界存档，以及 Three 一次手势的正式抽水事务。已加入 Fast；Canvas/Three 实际拾取、书架回访、窄屏与浏览器保存仍需单独操作验收。

长局只读画像手动执行 `node scripts/inkbox-e0-profile.mjs --run`，默认三个正常种子各 300 年与一个明确标注的 100 年视界压力样本，输出在 `reports/local/e0/profile/`；不加入 Fast/Heavy。原始 JSON UTF8 字节、JavaScript 码元与浏览器实际压缩槽位分别取证。

`npm run test:s0` 检查静态水域、Canvas/Three 撤销、重叠洪水、环境绝对到期日、大步结算、存档事件还原、云雾批次和远景植被；已加入 Fast。旧生态门禁保留原有战斗、分类、缓存和存档检查，将自然随机生长/蔓延断言迁移为有限事件语义。`test:s0:interactions` 是隔离 Edge 实际交互检查；`test:s0:browser` 是指定种子、GPU、两档幅面的短样本，需先启动服务器（默认 4198，也可设 `INKBOX_URL`）。这两项均为手动入口，不替代完整 Browser Smoke 或耐久测试。结果与限制见 [S0 交付说明](../docs/development/S0_P0_DELIVERY.md)。

`npm run test:r1` 检查线刻缓冲复用/扩容/释放、实际三角面高程一致性、分帧提取与原始结果一致、取消和区域等待帧，以及自然雕刻的正式事务、权限和撤销/重做；已加入 Fast。它是 CPU 契约检查，不能替代真实 GPU 着色器读回、五档尺寸操作、资源循环和同机性能对照；本轮实测与限制见 [R1 记录](../docs/development/R1_ART_UI_INTEGRATION.md)。

`npm run test:g5` 检查 GPU/CPU 高程与拾取版本、回退与历史 shader 切换、同帧全量/局部上传顺序、精确水面湿域与外缘、植被资格及局部贴地；山海林覆盖真实单格编辑的峭壁隐藏/恢复、邻树探针范围及局部矩阵与全量结果等价。已加入 Fast；性能对照沿用 G5 固定种子水文逐步账本，真实 GPU/正常推进仍须单独验收，不解除 PERF BLOCKED。`test:g5` 末尾含 `npm run test:longframe`（地形规则格网求交与暴力法逐项一致、广卷至少快 10 倍）。

> RG-P3 · 2026-10-17 现行指南。历史阶段细节从 [原测试说明](https://github.com/sjh20016/inkbox/blob/e1e55039bb56efda7a307513ede07a9fab3bf534/tests/README.md) 查阅。此处只保留当前开发真正要用的入口。

## G2.5 定向入口

`npm run test:g26` 检查 3D 连续输入与拾取复用、聚落受淹生命周期及旧档、玩家凡人安全落点、共享平涂/比例、正式突破/命中表现和可靠幽冥魂追踪；加入 Fast，保留既有门禁。视觉与短性能样本使用本机 Edge 串行对照，原始长局资料与截图仅留本地忽略目录；短样本不解除 PERF BLOCKED。

`npm run test:g25` 检查正式洗髓与修炼增益、主题机缘/洞府传承的真实发放及存档、正式突破成功失败到双 renderer 异象的数据通道；加入 Fast，保留既有 Fast/Heavy。界面仍需真实 Canvas/Three 试玩；瞬时异象不进存档，不改变模拟随机。G2-R1、A1、G2.4-C 已于 2026-10-18 合并 main，以下候选新增说明属于原阶段来源。

## G2-R1 候选新增入口

G2.4 使用一个聚焦入口 `npm run test:g24`，覆盖真实攻击到点燃的资格、地表条件、冷却、生态延续、表现开关独立性和存档兼容；已加入 Fast。固定种子夹具只辅助选择可复现的真实施术，不能用表现事件代替 `Life.attack()`。浏览器继续用隔离 Edge/CDP，在 Canvas / Three 串行检查实际火势、焦土、观察定位与存读档；不把功能验收当作性能封板。

本地恢复功能可运行 `npm run test:g2`、`test:g21:terrain`、`test:g22`、`test:g23`、`test:g2p0` 与 `test:p1`（后五项同样使用 `npm run`）。它们覆盖真实战斗、双 renderer 快照、气血 / 养伤、灾迹 / 恢复、生态 / 缓存等价及导航，已加入 Fast；原 Fast / Heavy 全部保留。

`npm run test:browser-tools` 检查隔离 CDP 端点和 IPC 自有服务器。G2 浏览器入口为 `test:g2:browser`、`test:g22:browser`、`test:g23:browser`；`INKBOX_GPU=0` 只作软件光栅功能验证。`npm run test:p1:browser` 依次运行五种分辨率的双 renderer 布局与真实创世→选人→受伤 / 养伤→灾迹恢复→记挂→存读档闭环，要求真实 GPU，本机按需串行执行，不把托管 Windows 软件渲染冒充硬件验收。脚本优先 Edge，可回退本机 Chrome，实际版本和 GPU 以报告 metadata 为准。

本轮不导入性能研究脚本、原始报告或放宽断言。新输出仍在忽略的 `reports/`；CI 新增 G2 功能门禁，不代表既有 G2 性能封板。详细范围见 [G2-R1](../docs/development/G2_R1_PLAYABLE_INTEGRATION.md)。

## RG-P4 · 低成本本地验证和 CI 同分支去重

`npm run check:ui` 是面向**小型人物卡 / 面板 / 文案 / CSS 改动**的轻量 CPU 检查，依次跑 G1 Web、QoL、视界与表现回归。它不测实际屏幕截图、Three 真 GPU，也不包含 Heavy；交互 / 窄屏变化仍需按任务做一次真实浏览器验收，正式集成等待完整 CI。不要用它替代 `npm test` 或声明全套测试通过。

CI 继续保留全部原有 Fast / Heavy 检查项。RG-P4 新增同分支并发分组：Push 和同仓 PR 的自动运行同组，较新的自动 run 取消旧 run；`workflow_dispatch` 使用唯一 run ID，手动 Browser Smoke 不被推送打断。取消的 run 不算通过，只有**当前提交对应且完成成功**的存活 run 才能作为验收证据；如果自动 run 竞争导致 PR 仍显示待验证或取消，须重新触发完整检查，不可直接合并。分组只消除重复执行，不根据文件名跳过 Heavy。

2026-10-17 [RG-P3 PR #21](https://github.com/sjh20016/inkbox/actions/runs/39007908817) 的实际样本：Fast 62 秒，Heavy 391 秒，其中三界 153 秒、存读档等价 130 秒、G1 长局 101 秒；旧 Nightly 样本 800 年 1400 秒、全量 smoke 505 秒。这些是特定 GitHub 托管机实测，不是每台机器固定预算；手动 GPU 不在普通 Fast/Heavy 中。

## 基本原则

**本地按修改范围选择最小充分验证，远端现有 CI 完整保留。** `npm test` 只运行核心，不代表所有门禁通过。建议 Node 24 / `npm ci` 对齐 CI。任何改动都不可借此弱化现有断言、跳过必须的发布门禁或掩盖失败。

## 选哪一层

| 变化范围 | 本地应该运行什么 | 何时补充 |
| --- | --- | --- |
| 纯文档 / 文案 / CSS | 受影响内容的静态和交互检查 | 改包清单或文档链接：`npm run build`、`npm run test:package`（先 build） |
| 导入、启动、一般核心 | `npm test` / `npm run test:core` | 入口或页面变化补实际浏览器 |
| G1 人物命簿与交互、视界、表现和 UX | 选择 `test:g1`、`test:view`、`test:presentation`、`test:qol` | 真实交互变化补 `test:g1:browser` 或 `test:browser` |
| 模拟、干预、存读档、RNG、三界 | `test:regression`、`test:save-equivalence`、`test:three-realms` | G1 长时行为补 `test:g1:longrun` |
| 3D / 资产 / WorldRenderBridge | 对应的 `test:render3d`、`test:render3d:bridge`、`test:render3d:m2*`、`test:vendor` | 产品表现或性能实际变化再补相应浏览器、Soak |
| GPU 画质、帧时、生命周期 | 同机同条件的 `*:browser`、`*:soak`、`*:perf`、C2D.1 `*:paired` | GPU 串行，保留完整硬件/采样证据；CPU 和软件光栅不能冒充 GPU 门禁 |
| 长时段生态 | `inkbox:longrun`（800 年）、`test:simulation` | `nightly.yml` 定时/手动；不在普通 CI |

表中的 `test:xxx` 是 `npm run test:xxx` 简写，真正可用命令以 `package.json` 为准。特别注意 `npm test` 不会自动运行 `test:regression`、`test:three-realms` 或 `test:save-equivalence`。

## CI 与手动验收的区别

- [ci.yml](../.github/workflows/ci.yml) 每次 Push / PR 都跑 **Fast Gate + Heavy Gate**，两者都要通过。Fast 包含 `npm run build`，它会执行包审计；Heavy 保留模拟、存档与 G1 长局。
- CI 内的 Windows **Browser Smoke** 仅 `workflow_dispatch` 手动触发；先跑 G8 浏览器，再跑 G1 等浏览器检查，随后由 `scripts/inkbox-browser-smoke.mjs` 串行管理 Canvas、M2-A/B/C/C2A/C2B0，附带 C2B0 和 C2B Pass1 的浏览器/耐久检查。
- [c2c-browser.yml](../.github/workflows/c2c-browser.yml) 手动复验真实 GLB、拾取、C2C 23 对镜头及 600/6000 帧；不是普通 Push 硬门槛。
- [nightly.yml](../.github/workflows/nightly.yml) 定时/手动跑 `inkbox:longrun` 和 `test:simulation`。Fast/Heavy 全绿不等于浏览器、GPU、Nightly 已通过。

## scripts/ 文件治理裁决

RG-P3 从 107 个现存脚本、`package.json`、三套 workflow、打包清单及脚本之间的 import/spawn 引用进行核对。

**保留的 85 个 npm 直接脚本目标**：包含自动核心、Heavy、手动 Browser/Soak/性能、打包和开发工具。它们都有显式入口，但并非全部每次 CI 自动执行。

**保留的 14 个间接辅助文件**：CDP 驱动、浏览器组织器、视觉稳定探针、C2C/G1 夹具、环境 GLB 读取、PNG/帧时与 framebuffer 统计，以及三界各 plane/cross/style 实际证明器等。特别是 `inkbox-realm-*-proof.mjs` 被 `inkbox-render3d-m2c2b0-browser.mjs` 调用；`inkbox-render3d-m2c2c-rift-wounds.mjs` 被 Rift 套件调用；`inkbox-render3d-m2c2d1-framebuffer.mjs` 被 C2D.1 引用。没有 npm 直连不代表可以删。

**保留的 4 个手动诊断/研究脚本**：`inkbox-render3d-m2c-soak.mjs`、`inkbox-render3d-m2c2a-audit.mjs`、`inkbox-render3d-m2c2a1-hlod-browser.mjs`、`inkbox-m2c-image-metrics.py`。它们可复验阶段真实问题，手动按需运行；图像指标并非美术通过。

**保留的 3 个非测试开发脚本**：`build-cultivator-assets.py`、`character-blender-runtime.mjs`、`inkbox-launch.mjs`。它们属于资产或启动工具，不应被“历史测试”清理顺手删除。

**退役 1 个已脱离现行执行链的脚本**：`scripts/inkbox-render3d-browser.mjs`，早期 Playwright M0 QA，需要额外安装未锁定的 Playwright；不在 npm、CI 或其他 scripts 的调用链中。M0 CPU 契约及正式 CDP/Edge 浏览器入口仍保留。要恢复旧实现可从 [RG-P3 前的 Git 提交](https://github.com/sjh20016/inkbox/blob/be0941948dafa896fc279a322a53f402e1f60bd4/scripts/inkbox-render3d-browser.mjs) 查看。这不是删掉任一现行的 GPU 门禁。

## 操作边界

- 小型 UI 修复不必在**本地**重复跑 GPU ABBA、6000 帧与 800 年长测；但不要擅自修改远端既有 CI。正式发布 / 集成按原流程全绿验收。
- CDP 浏览器探针通常需 Node 22+、Edge/Chrome、隔离端口和 `INKBOX_REPORT_DIR=reports/local/<task>`。脚本自行起服务器时不要重复启动相同端口；GPU 不并行采样。
- `reports/` 作为忽略目录保存可再生成证据，Git 历史与 Actions artifacts 可考古；不要覆盖历史基准或用旧成功代替当前源码实测。
- 后续任何删除必须先核对 npm、workflows、其他 scripts 的 import/spawn、打包、文档和长期测试意义。若仍有独立价值但当前不常跑，优先标为“手动”，不是直接删除。
