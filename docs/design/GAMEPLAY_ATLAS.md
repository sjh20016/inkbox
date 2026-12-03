# 《坐天观井》玩法账本

归卷定基 V0.2.1 以观察、理解、改变条件、众生响应与历史回访为主循环。修士在已有择地入口比较有效灵机、旅行成本和牵绊。宗门把实际产出与维护预算一起纳入既有支出。近处旧缘可以引发主动寻访，原物履历提供有事实依据的路线。[V0.2.1 消费者账本](../development/v021/V021_LEDGER.md)

天道归位 V0.2 的正式入口、数值消费者、史料回访和历史资产沿用情况记录在 [V0.2 执行账本](../development/v02/V02_EXECUTION_LEDGER.md)。

核查基线为 `main@bd62ade` 与 #77 冻结树 `3772bea`。A 为主线有正式玩家入口，B 为独立候选的真实实现，C 为有机制但消费者、表现或使用路径有限，D 为实验或资产，E 为规划，F 为明确取消。运行入口为 `inkbox.html`。下表记录 V0.1 的候选增量，主线状态以远端合流为准。

| ID | 玩法 | 来源与玩家入口 | 在跑的规则、依赖与本轮处理 |
| --- | --- | --- | --- |
| REALM-01 | 三界与跨界 | A。顶部切界、观察符匣、跨界与人物检视。[planes.js](../../src/inkbox/sim/planes.js) · [rifts.js](../../src/inkbox/sim/rifts.js) | 凡间生息、上界飞升和幽冥魂路共用正式时钟。整界观察可纯读，划窗会留下真实裂隙。检视显示来源、去向和跨界计数。幽冥路网与文明仍为 E。 |
| TERRAIN-01 | 山形、水土与静态自然 | A。山形、水土、生机、天灾符匣。[powers.js](../../src/inkbox/sim/powers.js) · [nature.js](../../src/inkbox/sim/nature.js) | 局部地形重算、有限水响应与有期火灾／洪水。复查编辑和存档事务，点选改为有效松手提交。连续水文、侵蚀与全图生态扫描为 F。 |
| DIVINE-01 | 天道权柄 | A/B。仙道、生灵、天灾符匣。[工具定义](../../src/inkbox/ui/tools.js) · [工具清单](POWER_CATALOG.md) | 沿正式命令桥与手札一笔完成。本轮加兴衰复脉、机缘地点回访。敕改由 WX 人物许可控制，传奇实验保持单独开关。 |
| PEOPLE-01 | 凡人、繁衍与村落 | A。凡人投放、聚落检视与地方沿革。[life.js](../../src/inkbox/sim/life.js) · [聚落韧性](../../src/inkbox/sim/settlementResilience.js) | 双亲出生、实际人口、粮食、屋舍损毁和复建。增加当地灵气和万灵效应说明。人口长期平衡仍有待扩大样本。 |
| SECT-01 | 宗门、灵脉与争伐 | A。立宗、势力卷、地图灵脉与村落关联。[sects.js](../../src/inkbox/sim/sects.js) · [sectEconomy.js](../../src/inkbox/sim/sectEconomy.js) | 真实灵石来源、粮草、招新、供养和领地。保留宗门独立决策。增加脉势操作与宗门检视，无固定胜负。 |
| WILD-01 | 异兽、群落和地灵 | A。生灵 → 万灵，右栏山海图录。[wanling.js](../../src/inkbox/sim/wanling.js) · [实际影响](../../src/inkbox/world/wanlingInfluence.js) | 投放、收回、聚合捕食、地灵迁衰和共鸣。本轮在聚落与灵脉卡显示相关影响。完整填海、水疫及尸傀为 C/E。 |
| DAO-01 | 十二道途与修行 | A/B/C。修士命簿、万灵见闻与突破表现。[cultivation.js](../../src/inkbox/sim/cultivation.js) · [daoActivities.js](../../src/inkbox/sim/daoActivities.js) | 自主觅事与付费代价随道途而变。部分道途仅做有限的现有生态行为。保留 Canvas/Three 突破反馈和现有标识。 |
| SITE-01 | 洞府、秘境与遗物 | A/B。仙道布置，地点检视与手札回访。[sites.js](../../src/inkbox/sim/sites.js) · [encounters.js](../../src/inkbox/wanxiang/encounters.js) | 新投放地点走有界决策、真实通达与结算。资源和记录可读回。旧地点保持原处理，有身份事实才能回访。 |
| PERSON-01 | 万象塑命与关系 | B。人物 → 命簿五卷。[characterRuntime.js](../../src/inkbox/g1/characterRuntime.js) · [relations.js](../../src/inkbox/sim/relations.js) | 灵根、性格、体质、卦象、经历与既有消费者。普通新世界启用，旧档保留原模式。本轮回收原生血仇，近身接战继续走正常战斗。 |
| TRANSIT-01 | 船运与御剑 | A。山海通衢、航线与在途标记。[transit.js](../../src/inkbox/sim/transit.js) · [transitState.js](../../src/inkbox/world/transitState.js) | 真货、支付、封航恢复和一次交付。宗门常规直接供给与在途物流并存。港口经济、飞舟与远征补给为 E。 |
| RECORD-01 | 编年、近讯、手札与拾章 | A/B。观测栏、命簿、地方卡与手札。[journal.js](../../src/inkbox/sim/journal.js) · [storyReading.js](../../src/inkbox/wanxiang/storyReading.js) | 近讯看当前变化，编年与大事记回看世界史，手札追玩家落笔，地方沿革记同一对象，拾章按事实来源阅读。本轮加灵脉及机缘回执、失考出口。 |
| ART-01 | 三界表现与低面数资产 | A/D。正式地图、三界观察及旧资产展厅。[正式地点表现](../../src/inkbox/render3d/markers/SiteGeographyLayer.js) | V0.1 把 #37 的故里断垣接到真实荒废聚落，回收 #56 幽冥暗纸。叠狱地貌和其他展厅仍为 D。 |
