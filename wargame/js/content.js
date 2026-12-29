/* 自动生成：由 data/content.draft.json 生成；请勿手改，改 draft 后重跑 data/build-content.cjs */
(function (root, factory) {
  var content = factory();
  root.WG_CONTENT = content;
  if (typeof module === 'object' && module.exports) module.exports = content;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  return {
  "meta": {
    "title": "星海推演",
    "version": "0.75.0",
    "tagline": "黑棱帝国的钢铁阵列，对高萌联合体的合成人。",
    "description": "《星海推演》是一套三层联动的星际不对称兵棋：黑棱帝国拥有工业与科技优势——激光、重炮、航空与轨道舰队；高萌联合体则资源与科技处于劣势，没有正规战舰，只能依靠合成人个体、一次性裂星炮船、缴获的帝国巡洋舰，以及以对舰为主职的天使之羽。轨道胜负决定轨道轰炸权；击沉的舰船化作坠舰可被合成人用陨星之手砸向地面；战区增援通道决定战术层补员；战术层的每一次占点与击杀，都会改变整场战役的天平。 v0.4：轨道齐射只打地面（对地面天使特批无差别、对天使 +12）、专业防空克制空中单位、天使之羽可刀劈导弹、裂星炮船开炮后有后坐力；占格按同格容量权重放大（hexCapacity 7，不是跨多格）。 v0.5：单位改为真实跨格 footprint（步兵班 5 格=5 人、重武器班 2 格、坦克/巡洋/缴获 7 格、机甲/火炮/防空/激光/指挥/护卫 6 格、炮艇/战机 4 格、天使/星术士/统领/无人机 1 格），一 hex 只容一个单位；地图放大约 1.5 倍。轨道齐射改为无差别 + 距离衰减 32/20/12、取消天使特攻；新增帝国轨道激光（追踪、持续 3 轮、12/4、可打地面）；天使之羽会用闪避/压制/围猎尝试规避轨道（普通合成人不躲）；连续受到不同方向攻击会累积交叉火力闪避惩罚。 v0.6：每层指挥节点与失去惩罚（轨道层失守→帝国轨道技能禁用+战区/战术命中 −5；战区→战区 −10、战术 −5；战术→战术 −10；高层连坐低层）；联合体没有指挥节点，但缴获巡洋舰是旗舰——被击沉则全体命中 −8；高层可向失去节点的低层增派新指挥节点（1 AP+2 CP，2 轮到达，0~2 架太空战机护航；联合体高层占优时 60% 察觉并拦截，在战术层爆发遭遇战：临时指挥车+护航 vs 2 拦截者）。新增太空战机/拦截者（仅遭遇战临时单位）；linked 战术层新增 1 辆指挥车。 v0.7（体验修复）：地图×1.5（20×14 / 30×20 / 36×24 / 20×12），武器射程×2、移动×1.5（空天战机 18，可横穿战术区；炮艇 8、无人机 9、天使 7、太空战机 10、拦截者 8），基础 AP 2（精英 3）；射程/近战按两个 footprint 的最近格，近战/range1 忽略射界；坦克炮塔移动后自动朝向最优目标；空中与地面可同格叠放（同层仍不叠），友军可穿越；导弹伤害显著提高（反装甲 24、防空 32、格斗 24、近程 20、微型 12；刀劈只挡直击仍生效）；新增「战略火力支援」（战区火炮/重武器班，1 AP+1 CP，半径 2 伤害 14/8/4，无差别，可从战区打向战术层；完整部队编制留 v0.8）。 v0.8：AP 回 2（天使/圣骑/统领保 3；天使歼击舰 AP1）；转向 0 AP 但本次激活命中 −15；普通合成人全面弱化（铁壁18/8、星术士14/8、统领18/10，移除灵能只留烟雾）并增员；裂星炮船 HP4/0/0；烟幕改为激光伤害 −75%（不再硬挡激光）；天使陨星之手 2 AP/0 CP/anyGround/需舰骸标记（附近任意舰船被毁获得；v0.9 起含炮船、可跨层）；交叉火力 8/16/24 + 交叉压制 1/2/3（引擎）；天使歼击炮（过载/透支/AP−2/闪避减半）、天使歼击舰（AP1/近防炮/永警戒）、陆军炮车、巡洋加天使歼击炮+近防炮、战舰永警戒+CIWS；orbit/linked 加天使歼击舰 3~4、陆军炮车 1~2、普通合成人增员。 v0.9（基于用户 v8 自定义保留）：所有战舰（含裂星炮船）被击毁均会坠舰并产可用残骸/舰骸标记——4 格内任何存活天使各得 1 枚（敌我舰皆算、联动可跨层）；陨星之手升级：目标格+周围6格直击 40、距离2 24、距离3 12（半径3，无差别；仍 2AP/0CP/anyGround/消耗1枚舰骸标记，比轨道齐射 32 更强）；天使之羽 orbitPower 2、deepStrike（转场/增援可在敌方警戒射程外任意合法空格入场）；基线保留用户 v8 存档中的全部自定义（Angel 25/25/甲3/闪55/移14/AP3、普通合成人 10 HP、天使歼击炮 25/70 与 20/65、防空导弹 10、反装甲导弹 splash7、天使一次性导弹巢等）。 v0.10（世界观推演，不是追 50/50）：Angel HP15/盾35（总耐久 50 < 护卫 60 / 巡洋 85，不比正规舰肉；回盾10/甲3/闪55/移14/AP3）；普通合成人适度加强——铁壁 18/盾10/甲2/闪30（肩炮 12/70、3 发）、星术士 14/盾12/甲2/闪38（星火 12/75、4 发）、统领 16/盾14/甲2/闪34（裂空 11/75、3 发），仍全弱于 Angel（闪避<55、总耐久 28/26/30、仅烟雾）；速射多段（shots 每段伤害、逐段命中/甲盾）：脉冲步枪 3×10=30、高射机枪 5×2=10、速射高炮 5×3=15、机炮/脉冲机炮/拦截机炮 5×2=10、蜂群 2×2=4、同轴 3×2=6、自卫 2×2=4、近防炮 2×3=6、火箭巢 4×2=8；导弹/激光/火炮/主炮/天使歼击炮/近战不拆；VP：帝国杀 Angel +1VP、杀普通 +1CP；Apex 杀指挥 +1VP；Apex 清空 orbit +3 / theater +2 / tactical +2 VP（每层一次；占点 VP 不变）；rules.vp 可调；key v10。 v0.11（大兵团 vs 小体量突袭 / 断点破坏）：帝国扩军（教学 +1 步枪班 5→6；战术 +2 步枪班+1 坦克+1 重武器班 14→18；战区 +2 步枪班+1 坦克+1 防空车 24→28；联动战区 +2 步枪班+1 坦克 11→14；轨道不加；联合体体量不变）；Angel 新技能「断点破坏」apex_sabotage（2 AP/0 CP/冷却0；当前战场 ≤3 格内一个未破坏据点；使据点受损（仍可占领、收益降低）、双方收益降低；Apex 立刻 +3 VP（rules.vp.sabotage）；每据点一次；仅 Angel）；rules.vp.sabotage=3；占点/杀 Angel/普通 CP/指挥 VP/清层 VP 全部保留。 v0.12：断点破坏 3 AP / 射程1 / +2VP（rules.vp.sabotage=2；每据点一次、受损（仍可占领、收益降低）、仅 Angel）；地图再 ×1.25（tutorial 25×18、tactical 38×25、theater 45×30、orbit/linked orbit 25×15；地形/据点/单位/入口重排）；双方远程武器 range ×1.25（range≥2 向上取整；近战 1 不变；minRange 同乘；技能 range 不乘；新陆行巡洋舰给定值不乘）；合成人/Angel 可钻入敌步兵同格（infiltrator: Angel/铁壁/星术士/统领；infantry: 步枪班/重武器班；近身降闪避、自伤/误伤由引擎）；新单位 concord_landcruiser 陆行巡洋舰（ground HP60/盾20/甲4/闪5/移3/AP4/size12/4×3 footprint/alwaysOverwatch/4 武器：舰载天使歼击炮25/70 r10 ammo2 angelKiller、重主炮14/65 r15 min2 sup3、副炮9/70 r10 sup2、近防炮2×3=6 r2 arc360 ciws 可对空对地；不指挥/不占轨道/不坠舰）；战术 +1、战区 +1、linked 战区 +1；教学不加；帝国 6/19/29/15，联合体不变；key v12。 v0.13：战区轨道防御设施（`concord_orbital_defense`，**只加入 linked 战区**；theater 单想定无 orbit 层故不放；ground/structure/AP0/移0/HP40/盾10/甲4/闪0/2×2；orbitalDefense:true；轨道防御炮24/70 r99 targets space crossArena arc360 ignoreCover suppression2 apCost0；每回合开始先手自动打 orbit ship，优先旗舰；不 commandNode/不 wreck/不 ship；帝国底线东侧）；轨道据点 VP：orbit dock2/well2/relay3、linked relay3；断点后据点**受损**（仍可占领；effectiveVp=max(1,ceil(vp/2))；+2VP/每据点一次/3AP/range1）；战舰=武器平台：`ship:true` 于 cruiser/frigate/angel_hunter/captured/fireboat，全部船武器 **apCost0**（每激活每武器一次、可全武器/多目标）；加武器：cruiser 导弹发射器16/65 r14、frigate 副炮组9/70 r10、captured 近防炮2×3 r2 arc360、fireboat 自卫机枪2×2 r2、angel_hunter 副炮8/70 r10（均 apCost0）；移动不耗 AP（每激活 1 次；AP 用尽未移动仍可移动；引擎）；轨道齐射命中 Angel +1CP（引擎）；linked 战区帝国 15→16（theater 29 不变；tutorial 6、tactical 19、orbit 7、linked tactical 8、linked orbit 5；Apex 不变）；key v13。 v0.14：战舰断档强于地面（`ship`：巡洋 HP100/盾60/甲4 主炮26/65 r20 min5、副炮18/70 r13、AK48/70 r15、导弹24/65 r14；护卫 70/40 磁轨20/65 r15 min4、近程导弹28/65 r13、副炮14/70 r10；缴获 60/30 主炮26 min5、副炮18/70 r13；炮船 24/8 裂星40/65 r15 min4、自卫2×2；歼击舰 20/10 AK30/70 r13 min3、副炮14/70 r10；全舰 CIWS **10×6=60** r3 arc360 antiAir ciws ap0；全部船武器 apCost0）；Angel 分域（域属性 domainStats：地面闪55/移14、空中闪65/移16、太空闪75/移18）；近战35/必中(autoHit)/对舰无视护盾(ignoreShieldVsShip)/有AP无限用(unlimited)；LC `wideShield 40/40/radius3`（范围外远程直击全额吸盾，不计规避/护甲/命中；近战/范围/技能不受）；步兵 `infantryDamageCap:12`（非范围直接伤害单次上限；受伤后火力×0.5+0.5×hp/maxHp；引擎）；新技能 `apex_entrust`「委以重任」（仅 Angel；3CP/0AP/每单位一次/+2AP；effect restoreAP）；旧/用户值保留；key v14。 v0.15 小补（analyst v0.14 审计）：步兵 HP 提高——步枪班 10→**14**、重武器班 8→**12**（仍<坦克22；infantryDamageCap 12 不变；Angel 近战35 经上限12−甲1=11 后步枪剩3/重武器剩1，第二刀才死；火力因子也能触发）；陆行巡洋舰 HP 60→**70**、盾 20→**25**（wideShield 40/半径3/地面单位/非 ship 不变）；引擎新增：`attacker.ship` 对 target.domain air/space 命中 **+10**（不降 Angel 75）；v14 全部保留；key v15。 v0.16：引擎舰船对 air/space 命中下调为 **+10**（不降 Angel 75）；内容数值不变（步兵14/12、LC70/25、近战/广域护盾/委任/cap 等全部保留）；key v16。 v0.17：① 步兵单次直接伤害 cap 12→**5**；步枪 HP 14→**10**、重武器 HP 12→**8**（Armor1；5−1=4；步枪 10/4=**三刀**、重武器 8/4=**两刀**；火力因子仍可触发；覆盖 v0.15 的 14/12 与 cap12）；② 轨道帝国编成：orbit 与 linked orbit 各 +2 架 `concord_spacefighter`（orbit 7→9、linked orbit 5→7）；太空战机 evasion 15→**60**、move 10→**20**、`fighter:true`（本回合朝目标接近移动 +15 命中；远离后对方直到下次移动对战机 −20 命中；交叉火力仍走 attackDirs）；空空格斗弹 24→**12**、脉冲机炮 5×2→**3×2=6**（不威胁 Angel）；HP8/盾0/甲1/rapid/domain/orbitPower 保留；③ key v17；v16 全部保留（LC70/25、Angel/近战/舰船/广域护盾/委任/设施等）。 v0.18：太空战机 2→1（仅保留 (18,8)，删 (17,10)；合法/不压据点）：orbit 帝国 9→**8**、轨道力 13→**12**；linked orbit 帝国 7→**6**、轨道力 10:3→**11:3**；Apex 不变（7/5）；linked 战区 17/战术 8 不变；其余全部保留（步兵10/8 cap5、LC70/25、Angel 75/35/近战、舰船/CIWS/+10、设施/VP/同格、v13 遗留等）；key v18。 v0.19：引擎 `ship` 对 air/space 命中由 +10 下调为 **+10**（不降 Angel 75）；content 仅 **key v19** + desc/brief/meta 本轮下调为 +10（旧加成字样清除）；**数值/编成/其余文案全部保留**（步兵10/8 cap5、LC70/25、Angel/近战、舰船/CIWS、设施/VP/同格、orbit8/linked orbit6 等）；key v19。 v0.20：① 新技能 `apex_board`「跳帮」（仅 Angel；2AP/0CP/射程1；目标当前战场距离≤1 的敌方战舰，且该舰累计承受 Angel 近战 HP 伤害 ≥ 最大HP×**1/4**（threshold 0.25；1/3→1/4：巡洋100HP、一刀31→1/4=25，一刀+2AP=3AP；两刀62<剩69；`ship.meleeDamage` 只记 Angel 近战 HP 伤害；每舰一次；跳帮后 Angel 不受外来攻击/技能/范围伤害、跟随该舰；下回合开始该舰直接击毁（先于轨道防御），Angel 在该舰位置出现；舰提前被毁则立即出现；结束激活）；② 太空战机 `orbitPower` 1→**0**（仍 fighter/60/20/接近+15/远离−20/交叉火力）；③ orbit 与 linked orbit 各 +1 艘护卫舰（orbit 帝国 8→**9**、轨道力 12→**14**；linked orbit 6→**7**、轨道力 9:3→**11:3**；Apex 8/6 不变）；④ 新单位 `apex_robot`「突击机器人」（ground/robot:true/size1/HP6/盾0/甲0/闪20/移5/AP2/1格；武器机器人群 2×4=8 r8 55% sup2 ap1；无技能/无护盾/无 infiltrator/infantry/ship、不产残骸；tactical +3、theater +4、linked 战区 +3、linked 战术 +2；Apex tactical4→7、theater4→8、linked 战区4→7、linked 战术2→4）；⑤ key v20；v19 全部保留（步兵10/8 cap5、LC70/25、Angel/近战、舰船/CIWS/+10、设施/VP/同格、1 太空战机等）。 v0.21：① `concord_paladin` move 5→**10**、`domainStats` 地面10/空中12/太空14（闪10/HP24/盾12/甲3/AP3/光环/武器/rapidSwitch 保留）；入编 tactical +2、theater +2、linked 战区 +2、linked 战术 +1（合法落位）；② 新 `concord_carrier`「航空母舰」：space/ship/carrier:true/HP120/盾70/甲4/闪0/移3/AP3/orbitPower3/hangar1/carrierRepair1/fighterTemplate concord_spacefighter/4×3(12格)；武器 CIWS 10×6 + 导弹发射器 24/65 r14（ap0；不设主炮）；③ orbit/linked orbit 删除预置太空战机与 v0.20 的 +1 护卫，改放 1 艘航母（orbit 帝国 8、轨道力 14；linked orbit 帝国 6、轨道力 11:3；Apex 8/6 不变）；战机由航母释放（初始 hangar 1；轨道阶段开始释放；航母3格内己方战机回2HP；航母毁则已放飞仍在、未放飞机库丢失）；④ `apex_robot` HP 6→**8**、机器人群 **2×4→2×5=10**、命中 **55→60**（数量不加）；⑤ key v21；v20 全部保留。 v0.22：① 航母 hangar 3→2、carrierRepair 2→1、orbitPower 4→3（HP120/盾70/甲4/闪0/移3/AP3/CIWS 10×6/导弹24/65 r14/4×3 不变；orbit 轨道力 15→14、linked 轨道力 12:3→11:3）；② 圣骑入编各 1 台：tactical 2→1（删 @30,12，保留 @28,12）、theater 2→1（删 @33,13，保留 @32,14）、linked 战区 2→1（删 @35,13，保留 @34,14）、linked 战术删新增 @30,12、保留既有 @31,4（共 1 台）；帝国 tactical 21→20、theater 31→30、linked 战区 18→17、linked 战术 9→8；③ 其余全部保留（robot HP8/2×5/60、步兵10/8 cap5、LC70/25、Angel/跳帮、舰船/CIWS/+10、orbit 8/7、linked 6/5、Apex 8/6/7/4 等）；key v22。  v0.23：① 航母 HP120→**100**、盾70→**50**、`carrierRepair` 1→**0**、`orbitPower` 3→**2**（hangar 1、CIWS 10×6、导弹24/65 r14、4×3 不变）；orbit 帝国 8、轨道力 14→**13**；linked orbit 帝国 6、轨道力 11:3→**10:3**；② 圣骑回 **2 台**：tactical @(28,12)/(30,12)（帝国 21）、theater @(32,14)/(33,13)（31）、linked 战区 @(34,14)/(35,13)（18）、linked 战术 @(31,4)/(30,12)（9）；③ Apex 各层 +1 普通 `apex_mage`：tactical @(5,12)（Apex 8）、theater @(6,15)（Apex 9）、linked 战区 @(8,14)（Apex 8）、linked 战术 @(5,13)（Apex 6）；orbit 不加（Apex 8、linked 6）；④ 其余全部保留（robot HP8/2×5/60、步兵10/8 cap5、LC70/25、Angel/跳帮、舰船/CIWS/+10 等）；key v23。 v0.24 单变量对照（只改一项）：航母 hangar 2→**1**（HP100/盾50/维修0/轨道力2/CIWS 10×6/导弹24/65 r14/4×3 全保留；orbit/linked orbit 仍各 1 航母；无预置战机）；圣骑 2 台、Apex +1 法师、robot、其余全部保留；key v24。 v0.25 单变量对照（只一项）：Apex 轨道 +1 艘 `apex_fireboat`（orbit 7→8 @(8,7)、linked orbit 5→6 @(8,7)；炮船 orbitPower0，Apex 轨道力不变 5/3；帝国 8/6、轨道力 13/10:3 不变）；其余全部保留（航母 hangar1/HP100/盾50/维修0/轨道力2、圣骑 2 台、Apex 法师 +1、robot、步兵/LC/Angel/舰船/设施/跳帮）；key v25。 v0.26：**移动改为消耗 AP**——`rules.moveAPCost:1`、`rules.shipFreeMoves:1`；非舰每次移动 **1 AP**；舰（ship）每回合**首次移动 0 AP**、之后每次 1 AP；同一单位每回合可**多次移动**（每次最多 move 值；不再限 1 次），移动后可继续行动（有 AP 时）；**重武器单位 steadyAim**：concord_tank/concord_artillery/concord_heavy/concord_aa/concord_laser/concord_landcruiser/concord_angel_hunter_ground 均 `steadyAim:15`（本回合未移动时所有武器命中 **+15**；移动后失效；舰船/轨道防御设施/机甲不标）；**拟造圣骑**：圣裁光矛 10→**24**/命中 60→**65**/apCost 1→**2**，圣盾重锤 8→**18**/命中 75→**80**/apCost 1→**2**，两者新增 `angelBane:{nonAngelMult:0.25, accuracyBonus:20}`（**只对 apex_vanguard 全额伤害并 +20 命中**；对任何非 Angel 目标伤害 ×0.25、至少 1；2 AP 换低伤害=打别的亏；desc/role 写清“只猎天使、打别的亏”）；围猎光环 radius 1→**2**、penalty 10→**15**（仍叠加）；其余 HP24/盾12/甲3/闪10/移10·12·14/AP3/逐级 1AP/airApPenalty1/orbitPower3/护盾再充/数量 2 保留；key v26。 v0.26 追加：圣骑两武器 `angelBane.apPenalty:1`（圣印）：命中 Angel → 其下次激活 AP-1，同轮多次命中最多累计 -2；对非 Angel 不触发；desc/role 已写「圣印」；其余数值/字段不变（damage 见下方实测调值：28/27）。 v0.26 实测调值：圣骑圣裁光矛 damage 24→**28**、圣盾重锤 18→**27**（accuracy 65/80、AP2、angelBane 不变；非 Angel ×0.25 → 7/7；AP 仍 2）；其他数值/编成不动。 v0.27：① **相邻远程惩罚** `adjacentRangedPenalty:10`——用远程武器攻击时，若攻击者相邻（最近格距≤1，含同格）有敌方单位、且目标不是贴身敌人，命中 −10（相邻远程 −10）；贴身的敌人不扣，必中（autoHit）与激光打无掩体 100% 不扣；所有单位生效（含警戒射击，只看同一战场）。② **天使之羽（apex_vanguard）**：AP 3→4（AP4）；新增 `passThroughEnemy:true`（可穿敌：可穿过同层敌方单位所在格，每进入一个敌方占格移动力 ×2，即 `enemyPassCostMult:2`；不能停在敌方非步兵格，仍可钻入恰好 1 个敌方步兵同格）。③ 武器「近战攻击」：apCost 1→2（近战 2AP），并标 `melee:true`（只有这件武器带 melee；其他 range 1 武器不加、不享受移动折扣）；伤害 35/必中/对舰无视盾/无限次不变。④ `meleeMoveDiscount:1`——成功移动后下一次行动若为近战攻击则少耗 1 AP，即**移动后下一次近战 −1**（2→1，最低 0）；下一次行动不是近战（远程/技能/转向/警戒/转场）则折扣失效，再移动刷新；原地近战每次 2AP（AP4 可砍 2 次），移动(1AP)+近战(1AP) 可连续两次 → **不是站桩、鼓励穿插**。⑤ 其余单位/编成/想定/规则数值不变；key v27。 v0.28（机制轮）：① 防空车（concord_aa）「防空导弹」**accuracy 75→85 / range 18→24 / splash 3→5**（damage 10、targets 仅 air、antiAir、missile、maxAltitude 3、suppression 2、apCost 1、indirect/ignoreCover false 不变；steadyAim:15 不变，未移动 85+15 封顶 95）——射程 24 覆盖约半个战区；**刀劈后仅范围伤害 5**（直击 0；范围 1 内所有单位吃 5；无盾时 5−甲3=2 HP），单辆防空车每轮最多 2 发 ×5=10，**正好等于天使之羽每轮护盾回复 10** → 目的：让天使之羽不能无代价升降；被刀劈后仍有一定威胁、却不能单靠防空导弹击杀她。② **转场 ground↔space 警戒射击**：仅当单位 switchDomain 在 ground↔space 之间（其他转场仍不触发）且防空车**已开警戒**（需开警戒：overwatch 为真；未开警戒不触发；开火后按普通警戒 overwatch=false，消耗一次）时，用 antiAir && missile 武器（当前即防空导弹）射击：上升在离开原战场前用原战场警戒单位、下降在落地后用目标战场警戒单位；忽略目标领域与 LOS，命中按警戒 −10、未命中无伤、刀劈后仅范围伤害 5；不纳入 deepStrike 安全落点过滤。③ 新技能 **过载机动（apex_overload，仅天使之羽）**：evasionBuff / 2 AP / 0 CP / 冷却 2 轮 / range 0 / target self；evasionBonus:40、durationRounds:1——闪避 +40（55→95），持续到施放后的下一轮结束（当轮余下时间也生效）；仍在生效时不可重复施放；常规攻击命中被压到 5% 下限，必中/激光无掩体 100% 不受影响。④ 其余单位/武器/技能/规则/编成/想定不变；key v28。 v0.29：① 防空车「防空导弹」新增武器级 **alwaysOverwatch:true**（**仅此一件武器**；速射高炮及其他单位武器不加）——**自带永远警戒：无需开警戒、不占 AP**；**每阶段**一发，**每次警戒射击后需重新装填**（**自己的行动结束后 / 下一轮开始**自动重新警戒，**与战舰永警戒同口径**；不开警戒时只有带 alwaysOverwatch 的导弹会警戒）；**速射高炮仍要花 1 AP 开警戒**才能警戒（开警戒时按普通警戒用全部武器、开火后 overwatch=false；导弹用后记该武器已用，本阶段不再连发）。② **转场警戒**：**任何形态/层间转场**（ground→space、space→ground、ground→air、air→ground、air→space、space→air，均视为经过空中）都会触发防空导弹的警戒射击——无需开警戒；命中按警戒 −10、刀劈后直击 0 + 范围伤害 5；每转场每辆防空车 1 发，用后需重新装填。③ **空中命中**：导弹命中天使之羽时**范围伤害发生在空中，不伤地面单位**（含相邻的地面合成人/地面单位；只有目标本人与同位置的非地面单位吃溅射）；正常对空命中同理，打地面目标仍按地面溅射。④ 导弹 85/24/5、过载机动、其他单位/规则/编成/想定不变；key v29。 v0.30（提高交叉火力压制与压制收益；先机制/小战场验证，不跑大图）：① `rules.suppressionPenalty` 5→**8**——**每层压制使被压制者命中 −8%**（上限 5 层 = **−40%**；原每层 −5%/最多 −25%）；`suppressionDecay:1`（消退：每轮结束 −1）、上限 5、压制抗性（武器压制 − 抗性，最低 0）不变；压制只影响命中，自动命中/激光打无掩体 100% 等原规则不变。② 新增 `rules.crossfireSuppressionBonus: 1`：**交叉火力额外压制**层数 60°/120°/180° 由 +1/+2/+3 改为 **+2/+3/+4**（公式 round(交叉惩罚/8)+bonus，有交叉才加）；**不受压制抗性抵减**（对天使抗性 4 也生效），与武器压制叠加后仍封顶 5 层；**交叉火力闪避惩罚仍 8/16/24 不变**（本轮只提高压制部分）。③ 天使之羽轨道反应：**有效闪避 = 闪避 − 压制×8 − 围猎光环**（压制每层按 suppressionPenalty 计；例：4 层从 −20 变 −32），每 10 点有效闪避移动 1 步、上限 3 步不变。④ 武器自身 suppression 值（天使近战4/飞刃3/导弹2 等）与其余单位/武器/技能/编成/想定不变；key v30。 v0.31（找回用户自定义，不是平衡改动）：从本机联想浏览器 file:// 存档找回用户两次编辑——2026-12-24 00:40 的 v0.28 自定义（单位改名：大气猎手/空天战机；footprint 调整：重武器班第 2 队形、坦克只留 1 种队形、两型战机单格；机甲格斗刃命中 70、无人机微型导弹命中 70/splash 2；以及 17 个单位描述改写）与 2026-12-25 09:22 的 v0.29 自定义（铁壁突击兵/合成人灵能者改名与数值 14/15、12/10/回盾10/移5、新增灵能冲击+自卫手枪；天使之羽 HP20、斩舰刀斩击/便携炮击、便携炮击压制 1、一次性导弹巢 20、技能顺序；枪挂榴弹 6；裁决；快速跃迁 25 格/灵能打击，以及 3 个 Apex 单位描述）合并进 v0.30 规则；两份存档冲突处取较晚的 v29 编辑；v0.29 防空规则、v0.30 压制/交叉压制规则与所有想定/地形保持不变；key v31。 v0.32：① **普通攻击的范围伤害实装**：武器 splash>0 命中后在目标锚点产生半径 splashRadius（缺省 1）的范围伤害，范围内单位（含目标本人、友军、敌军、射手自己）都吃；`rules.splashOverlapBonus:0.25`——**与范围有重叠（≥1 格）保底基础伤害，重叠每多一格 +25%，不设上限**（倍率 = 1+0.25×max(0,重叠格数−1)；多格单位按格数；单格单位保底基础）；**直击伤害不因重叠放大**；主目标先吃直击、再与范围内单位一起吃范围伤害；范围伤害不吃步兵 cap、不加压制；空中命中仍按 v0.29 只溅射目标以外的非地面单位。② **突击机器人 = 步兵**：`apex_robot` 新增 `infantry:true`、`infantryDamageCap:5`（保留 `robot:true`）——非范围直击单次原始伤害上限 5、受伤后火力因子、范围伤害不受 cap、同格/钻入按步兵规则；仍机器人、被毁不产舰骸。③ 天使之羽新近战 **「借过一下」**：伤害 6 / AP1 / 必中（autoHit）/ 目标域 ground·air·space（与斩舰刀相同）/ suppression 0 / 不无视舰盾 / unlimited；`melee:true` 吃到移动后近战折扣（移动后下一次 1→0 AP、原地 1 AP）；`passThrough:true`：攻击后穿过目标到对侧第一个合法落点（不耗 AP、不触发警戒、不算移动、不改朝向；无合法落点则只攻击不穿过；目标被毁仍穿）；只加在 Angel weapons（斩舰刀之后），**不改用户 Angel 描述原文**（20 条用户描述保持）。④ 其余单位/武器/技能/想定不变；key v32。 v0.33：① **近战只打同层**：melee:true 或 range≤1 的近战武器（突击机甲 格斗刃、拟造圣骑 圣盾重锤、天使 斩舰刀斩击 + 借过一下、铁壁突击兵 重盾冲撞、高萌统领 裁决，共 6 件）只能攻击与攻击者同一层的目标（target.domain === attacker.domain）——地面近战打不到空中/太空，空中/太空近战也打不到地面/另一层；同层照旧（targets 字段保留 ground/air/space，以便同层空中/太空也能用）；远程（range>1 且非 melee，如高射炮/防空导弹/对空导弹/星火术/远程炮）跨层不变。② 编辑器可编辑武器「枪数/段数」（`shots`，整数≥1；缺省 1 = 单发；可改所有武器）；内容数据不变（v0.32 的规则/数值/用户 20 条描述/改名/改值/借过一下/机器人步兵全保留）；key v33。 v0.34：① 找回用户在编辑器里的三批改动（v31 10:24 队形/尺寸/描述、v32 10:42 工程师数值与 4 条描述、v33 10:45 工程师改名；按 v31→v32→v33 覆盖；机器人队形以 v32 为准；工程师 desc 用 v32 完整版），用户 20 条描述等 v0.31 找回项继续保留。② 高萌统领 → 高萌工程师（apex_commander）：name 高萌工程师 / short 工 / role 战地工程师，HP12 / 盾5 / 移8（回盾5/甲2/闪34/AP3/infiltrator 保留）；武器只留 自卫手枪（r10/4 伤/65%/对地/AP1/压制0）；技能只留 废物利用（apex_salvage）；裁决、裂空光束、散射烟雾不再拥有（apex_smoke 定义保留）。③ 新技能 **废物利用**（apex_salvage）：effect salvageTurret / 2 AP / 0 CP / 无冷却 / target hex / range 1 / groundOnly / targetTerrain wreck；目标为 1 格内未被占用的舰骸格，消耗该格舰骸原地生成自动炮塔。④ 新单位 **自动炮塔**（apex_salvage_turret）：Apex/地面/HP12/盾0/甲2/闪0/移0/AP0/1 格/建筑（structure+autoTurret），不主动行动；每回合开始自动用近防炮开火 1 次（射程 8/枪数 5/每发 10 伤/命中 65/5 段/压制 2/360°/可打地·空·太空）；可被击毁、被毁不产舰骸。⑤ 近战只打同层、范围伤害+重叠加成、借过一下、机器人步兵等 v0.32/v0.33 规则与数值全部保留；units 29（concord 20 / apex 9）/ abilities 17；key v34。 v0.35：① 工程师资源：**充能**（charge）——apex_commander 新增 initialCharges:1 / maxCharges:3（初始 1、上限 3）。② 新技能 **布置自动炮塔**（apex_deploy_turret）：effect deployTurret / 1 AP / 0 CP / 无冷却 / target hex / range 1 / groundOnly / chargeCost 1——消耗 1 充能，在 1 格内一个空格布置一座自动炮塔（可放在舰骸上，炮塔吃舰骸掩体；不改地形）。③ **废物利用**（apex_salvage）改为 salvageCharge：1 AP / 0 CP / 无冷却 / range 1 / targetTerrain wreck / chargeGain 1——从 1 格内舰骸回收零件，获得 1 点充能（上限 3），**不消耗舰骸**；不再直接造塔。④ 新 CP 技能 **开足马力**（apex_full_throttle）：effect moveBoost / 0 AP / 1 CP / 冷却 1 轮 / target self / moveAP 2 / evasionBonus 20——获得 2 点只能用于移动的额外行动点；这 2 点用完之前闪避 +20（用完或激活结束时清零，期间不能重复使用）。⑤ 自动炮塔 HP 12→**20**（盾0/甲2/闪0/移0/AP0/1 格/360°/structure+autoTurret/被毁不产舰骸不变）；自动开火与炮塔在舰骸格吃掩体沿用。⑥ 其它单位/想定/规则/用户 20 条描述与队形等不变；units 29、abilities 19；key v35。 v0.36（轨道轮）：① 航母 **每回合 2 AP 放飞 1 架空天战机**——concord_carrier hangar 1→**6**，abilities [concord_launch_fighter]；新技能 **放飞空天战机**（launchFighter / 2 AP / 0 CP / 冷却 0 / 每回合 1 次 / target self）：消耗 1 机库，在航母周围 1–2 格的一个空格放飞 1 架 concord_spacefighter（新机本回合可行动）；取消回合开始自动放飞。② **轨道轰炸**（concord_orbital_strike，原“轨道齐射”改名）：apCost 1 / cpCost **0** / cooldown 0 / **usesPerRound 2**；radius2、32/20/12、弹坑、requiresOrbitalControl、target anyGround/ground 不变；拥有者：巡洋舰、天谴者；**护卫舰移除轨道轰炸**；apex_orbital_strike 缴获齐射不动。③ **轨道激光**（concord_orbital_laser）：apCost **2** / cpCost **1** / cooldown 0 / **usesPerRound 1**；r1、12/4、持续 3 轮不变；拥有者：巡洋舰、护卫舰、天谴者。④ 新单位 **天谴者**（concord_harbinger）：护卫舰面板（HP70/盾40/回盾4/甲3/闪10/移6/4 格/arc120/轨道力3/压制抗性2/两套 footprint/ship/wreckOnDeath/alwaysOverwatch；AP2）；只有一门 **近防炮**（r3/6 发/10 伤/65%/360°/对地·空·太空/CIWS/对空/压制2/0AP）并带 **overwatchOnly:true**——不能主动开火、只能警戒射击；技能 [concord_orbital_strike, concord_orbital_laser]；orbit 与 linked 的 orbit 各 +1 艘 @(18,9)。⑤ 其它单位/想定/规则/用户 20 条描述与队形/工程师 v0.35 全保留；units 30（concord 21 / apex 9）、abilities 20；key v36。 v0.37（口径回调）：① **轨道技能拆分**：旧 concord_orbital_strike（显示名 轨道轰炸）回原版 2 CP / 1 AP / 冷却 1 轮（无 usesPerRound），仅巡洋舰拥有；旧 concord_orbital_laser 回原版 1 AP / 2 CP / 冷却 1 轮（无 usesPerRound），巡洋舰与护卫舰拥有；**只有天谴者**享受便宜版本——新增 concord_harbinger_bombard（轨道轰炸，0 CP / 1 AP / 冷却 0 / 每回合 2 次）与 concord_harbinger_laser（轨道激光，2 AP / 1 CP / 冷却 0 / 每回合 1 次），其余伤害/半径/持续/目标/需制轨权不变；apex_orbital_strike 缴获齐射不动；护卫舰无轨道轰炸。② 天谴者 move 6→**4**（其余面板同护卫舰）。③ 天使之羽转场不再被“敌方警戒射程外”限制（可落入警戒射击范围；增援安全落点限制保留）。④ 击沉舰船 VP：新增单位字段 shipKillVP——巡洋舰 3 / 航空母舰 2 / 天谴者 1（缴获巡洋舰不设；巡洋舰不再走 commandKill 1VP，总 +3）；其余击沉规则/清层 VP 照旧。⑤ 其它单位/想定/规则/用户 20 条描述与队形/工程师 v0.35 全保留；units 30、abilities 22；key v37。 v0.38：① 三型普通合成人——**铁壁突击兵（apex_bulwark）、合成人灵能者（apex_mage）、高萌工程师（apex_commander）**——各追加同一把通用近战 **「近身格斗」**：单发 6 伤、5 枪、命中 70%、射程 1、AP1、压制 1、近战（只打同层相邻地面目标）、targets ground；突击机器人与天使之羽不加；旧单位描述不动。② 核对确认 apex_mage 的 **灵能冲击** 已存在且字段为 r4/5 伤/命中 100%/AP1/ground/压制 4/后坐力 4，不改。③ **多枪武器对步兵逐发计算伤害上限**为引擎规则（每发 shotDmg = min(伤害, 步兵 cap)，多枪各自结算、总伤可超 cap；单发高伤仍 cap；范围伤害不吃 cap）——内容不改 infantry cap 数值（infantryDamageCap 保留：机器人 5、步枪/重武器 12 等）。④ 旧规则/轨道 v0.37/工程师 v0.35/用户 20 条描述与队形全保留；units 30、abilities 22、近战武器定义 5→**8**；key v38。 v0.39：① 铁壁突击兵（apex_bulwark）的「近身格斗」加强为 **8 伤×7 枪**（命中 70/射程1/AP1/压制1/近战/仅地面不变）；合成人灵能者与高萌工程师仍 6 伤×5 枪。② 突击机器人（apex_robot）在「机器人群」之后追加近战 **「纠缠」**：1 伤×5 枪、命中 80%、射程1、AP1、压制0、melee、entangle:true；命中后目标被纠缠——若它主动远离该机器人，机器人立即用机器人群做一次高精度警戒射击（命中 +20、不吃警戒 −10；每台机器人每回合 1 次），目标脱离后纠缠解除；单位新增 entangleAccuracyBonus:20；机器人原武器不变。③ 取消击杀普通合成人奖励：rules.vp.ordinaryKillCP 1→**0**（不再给 +1 CP）；击杀天使之羽 rules.vp.angelKill 保持 **1**；其它 VP/清层 VP 不变。④ 旧规则/用户 20 条描述与队形/工程师 v0.35/轨道 v0.37/近身格斗 v0.38 全保留；units 30、abilities 22、近战定义 8→**9**（melee:true 6）；key v39。 v0.40：① **星陨之手（apex_wreck_push）改版**：apCost 2→**1**；删除 requiresWreckToken，新增 **requiresWreckAdjacent:true**——战舰被毁后残骸**留在原地**，不再给附近天使发舰骸标记、也不会在回合末自动坠落；只有与残骸**同战场且相邻（任一占格距离 ≤1）**的天使之羽才能推动它（从相邻残骸中选一具砸向目标地面格）；伤害 40/24/12、半径 3、目标任一地面战场、生成舰骸地形 R2、无差别/无天使特攻等全部不变。② 战略支援演出（先聚焦→危险警示闪两下→柱子自上而下→爆炸→镜头回原位）、AI 开足马力用 2AP 机动、跳帮中的飞船不再吃其他火力为引擎/UI/AI 改动，内容不变。③ 其它单位/技能/规则/想定/工程师 v0.35/轨道 v0.37/纠缠 v0.39/近身格斗 v0.38 全部保留；units 30、abilities 22、想定 5；key v40。 v0.41：① 合成人核心加强：铁壁 hp 14→**18** / shield 15→**20**；灵能者 hp 12→**14** / shield 10→**16**；工程师 hp 12→**14** / shield 5→**8**；突击机器人 hp 8→**10** / evasion 20→**25**；天使之羽 shield 35→**40**；其它字段/武器/技能/描述不动。② 新增机器人补位：**侦察机器人 apex_scout_robot**（HP6/闪30/移8/AP2；轻型脉冲枪 r7/2伤×3/50%；apex_mark 目标标记；robot:true/infantry:false/弱）与 **火力支援机器人 apex_support_robot**（HP7/闪10/移3/AP2；轻迫击炮 r14/minRange6/5伤×2/50%/间接/压制1；轻型防空导弹 r11/4伤×2/65% 对空/太空；无技能；弱）。③ 新技能 **目标标记 apex_mark**（markTarget；1AP/0CP/冷却0/射程10/每回合1次/同战场/目标 unit/ground·air·space；命中+10、持续到下一轮结束、不叠层、刷新；不造成伤害；机制由引擎/AI/UI 实现，内容侧只给字段）。④ 编成：theater 与 linked.theater 各 +1 侦察 +1 火力支援、tactical +1 侦察；tutorial/orbit 不加。⑤ 旧规则/用户内容/工程师 v0.35/轨道 v0.37/纠缠 v0.39/星陨 v0.40 全保留；units 30→**32**、abilities 22→**23**、想定 5、地形 11；key v41。 v0.42：**广域护盾改造**——陆行巡洋舰（concord_landcruiser）shield 25→**40**，新增 wideShieldShared:true（广域护盾与自身护盾**共享同一 40 点池**；范围伤害每重叠格 +25%、首格从 +25% 起算；单位本身仍吃范围伤害；轨道轰炸/陨星之手不算范围伤害；护盾池在最后一击中的全吞/溢出规则按引擎实现）；保留 wideShield:40 / wideShieldMax:40 / wideShieldRadius:3 旧字段兼容；HP70/甲4/闪5/移3/AP4/武器/desc 等其余字段不变；引擎机制由对应侧实现，内容侧只给字段；units 32、abilities 23、想定 5、地形 11；key v42。 v0.43：天使之羽新增范围技能 **精神干扰 apex_spirit_jam**（rangeDebuff；1 AP / 0 CP / 冷却 1 轮；以自身为中心、半径 4 内同战场所有敌方单位——含舰船/空中，按与天使之羽的最小占格距离 ≤4；这些单位的武器射程减半，向下取整、最低 1（射程 1 不变），持续到下一轮结束；重复施放只刷新、不叠层；不造成伤害；不影响技能/轨道/跳帮/陨星等的射程；半径内没有敌人时不可用）；apex_vanguard.abilities 追加 apex_spirit_jam（共 9 项）；units 32、abilities 24、想定 5、地形 11；旧内容/用户 20 条描述与队形/工程师 v0.35/轨道 v0.37/纠缠 v0.39/星陨 v0.40/合成人 v0.41/广域护盾 v0.42 全保留；key v43。 另（v0.43 补充）：自动炮塔布置后**自动处于警戒模式**（布置时与每回合开始自动开火前自动回到警戒；不花 AP；仍不主动行动；可被击毁、被毁不产舰骸）——apex_salvage_turret.desc 同步更新；其余 v0.43 内容不变。 v0.44：① 单位 desc 遵循用户规矩（改单位不改 desc）——自动炮塔 desc 复原为旧文案；「布置后自动处于警戒模式」仍为规则（写帮助/元数据）。② concord_spacefighter 两武器（空空格斗弹/脉冲机炮）加 rangeByDomain:{space:3}（太空射程 3）；range 仍 10/8（空中不变）。③ 开足马力 apex_full_throttle moveAP 2→**3**（desc 2→3 点）。④ 裂星重雷 range 15→**20**（min4/40伤/65%/ammo1 不变）。⑤ 轨道轰炸（concord_orbital_strike / concord_harbinger_bombard / apex_orbital_strike）伤害 32/20/12→**28/18/10**、damage 20→**18**、desc 同步，明确只能打地面、不能打轨道；其它 CP/AP/半径/冷却/每回合次数不变。⑥ 轨道激光（concord_orbital_laser / concord_harbinger_laser）targetDomains 加 air → **[ground,air]**，desc 改为只能打地面/空中、不能打轨道；targetArena anyGround 不变。⑦ 旧规则/用户 20 条描述与队形/工程师 v0.35/轨道 v0.37/纠缠 v0.39/星陨 v0.40/合成人 v0.41/广域护盾 v0.42/精神干扰与自动警戒 v0.43 全保留；units 32、abilities 24、想定 5、地形 11；key v44。 v0.45：新增联合体空中单位 **妖灵 apex_wraith**（高速旋翼机 · 反步兵；air；HP14/盾10/甲1/闪65/移16/AP3/大小1/高度2/arc360；pilotSynth:true——由合成人亲自驾驶；武器 **闪电链** r7/7伤×1/命中75%/splash6 半径1/压制2/对步兵×1.5（bonusVsInfantry:1.5）/对地/AP1/arc360；**噪音威慑** noiseAura:{radius:3, hitPenalty:15, infantryOnly:true}——半径 3 内敌方步兵命中 −15（不叠层，取最大）；**被毁后原地变成铁壁守卫** spawnOnDeath:apex_bulwark、spawnOnDeathLabel:铁壁守卫；robot:false/infantry:false/wreckOnDeath:false；新 desc 按用户设定写，不改现有单位 desc）；编成：tactical、theater、linked.theater 各 +1 妖灵；tutorial/orbit 不加；units 32→**33**、abilities 24、想定 5、地形 11；旧内容/用户 20 条描述与队形/工程师 v0.35/轨道 v0.37/纠缠 v0.39/星陨 v0.40/合成人 v0.41/广域护盾 v0.42/精神干扰与自动警戒 v0.43/空天战机·开马力·裂星·轨道 v0.44 全保留；key v45。 v0.46：① 联动·天使之羽从战区移至轨道（linked.theater 移除 apex_vanguard@(6,11)；linked.orbit 新增 apex_vanguard@(8,5)，朝向 0、domain space（与 orbit 相同）；linked.theater 无天使、linked.orbit 有 1 只）；② 裂星炮船后移（linked.orbit：6,3→2,3、9,4→2,4（原定 3,4 的炮船占格含 captured 的 4,4，就近左移 1 格并报明）、8,7→2,7，0,9/0,14 不动；orbit：4,10→1,10、6,3→1,3、6,14→1,14、9,4→2,4、6,9→1,9、8,7→2,7；朝向不变；其余单位不动）；③ apex_blink 改名 **星跃**，desc 改为“星跃：折叠空间跃迁至25格内一个空格：无视地形与路径，但不能在敌人脸上；不能以广域护盾内为起点/终点；可摆脱轨道激光锁定（光束丢失目标）。”（其余字段不变；广域护盾/轨道激光相关规则由引擎实现）；④ 不改任何单位 desc、不改拟造圣骑；units 33、abilities 24、想定 5、地形 11；旧内容/用户 20 条描述与队形/工程师 v0.35/轨道 v0.37/纠缠 v0.39/星陨 v0.40/合成人 v0.41/广域护盾 v0.42/精神干扰与自动警戒 v0.43/空天战机·开马力·裂星·轨道 v0.44/妖灵 v0.45 全保留；key v46。 v0.47：① 太空图放大：orbit 与 linked.orbit 均 **40×24**（原 25×15；全图深空），单位重排——captured(4,10)、Angel(8,10,space)、天谴者(32,12)、航母(28,14)、巡洋舰(34,6)、护卫舰 orbit(34,15)(37,4)/linked(34,15)、天使歼击舰 linked(38,8)(38,7)(38,10)/orbit 另+ (38,2)；裂星炮船 linked 7 艘 @(3,4)(7,4)(3,7)(7,7)(3,14)(7,14)(3,18)、orbit 8 艘另+ (7,18)，朝向均 0；双方相距约 30 格，首回合巡洋舰移 3 格后最远射程 20 仍打不到 captured；② 裂星重雷 range 20→**26**、accuracy 65→**55**（min4/40伤/1发/ammo1 不变）；③ 航母 **删掉导弹发射器**（只留近防炮+放飞；VP2 不变）；④ concord_angel_hunter 加 **shipKillVP:1**（击沉天使歼击舰得 1VP；巡洋3/航母2/天谴者1 不变；angel_hunter_ground 不加）；⑤ rules.command.flagship.apexHit **-8→0**（联合体不设指挥链，旗舰损失不影响命中；apex_captured.flagship 仍保留；无 Apex 指挥节点）；⑥ 不改任何单位 desc、拟造圣骑全等；保留 v0.46（星跃/拦截/Angel 入轨/星火修正等）；units 33、abilities 24、想定 5、地形 11；旧内容全保留；key v47。 v0.48：① 妖灵噪音威慑半径 3→**6**（noiseAura:{radius:6,hitPenalty:15,infantryOnly:true}；命中−15/仅步兵/desc 不变）；② 新增 **rules.concordGroundRangeMult:0.9**——帝国方地面单位武器有效射程 ×0.9（四舍五入最低 1；不改各武器 range 原值；不作用于轨道/太空/空中单位与 Apex；引擎/AI/UI 读取）；③ 四张地面图（tactical/theater/linked.tactical/linked.theater）中央 60% 区域地形复杂化：以密林 f/废墟 r/高地 h/建筑 b 成带成片散布（中央非平原≥25%、最大连续平原块显著缩小），不覆盖任何单位/据点/入口，保留边缘与原有地形；④ 机器人更多更散（朝向0，不邻接、可通行、不压据点/不重叠）：tactical 3→**4**、theater 4→**6**、linked.tactical 2→**4**、linked.theater 3→**5**；⑤ 不改任何单位 desc、拟造圣骑全等；保留 v0.47 全部（40×24 太空图/炮船 7·8 艘 r26/55/航母无导弹/hunter shipKillVP1/flagship apexHit0/星跃/拦截/Angel 入轨/星火）；units 33、abilities 24、想定 5、地形 11；旧内容全保留；key v48。 v0.53：① 跳帮 apex_board 改版——目标改为当前剩余 HP 低于最大 HP 1/4 的邻近敌方战舰（threshold 0.25，按当前 HP 实时判断，不再要求天使累计伤害）；成功后该舰被清空、转为联合体控制；天使脱离并结束激活；清空舰每回合 AP 降到 1（rules.capturedShipAP=1）并保留移动力；跳帮立刻按击沉结算 VP；清空舰可在战斗结束前开到地图边缘撤离，额外获得 captureBonusVP（护卫舰1/巡洋舰2/航空母舰2/天谴者1/天使歼击舰1）；不再变成舰骸；② 裂星重雷加 shieldPierce:0.25（穿盾部分到 HP、仍按目标护甲结算；其余先扣护盾）；③ 机器人前移：tactical/theater/linked.tactical/linked.theater 的 apex_robot 推到 x≈12~16 一线后方（theater/linked.theater 为保持分散各别落到 x=11/17；两两≥7 格、不邻接），apex_scout_robot / apex_support_robot 前移约 5 格；不压据点/不重叠/进可通行格；除跳帮技能 desc 外不改任何单位 desc；妖灵/工程师/天使数值不动；key v53。 v0.54：妖灵更耐打（HP 14→16、盾 10→12）；工程师 2 充能（initialCharges 2 / 上限 3）、布置与回收 2 格（apex_deploy_turret / apex_salvage range 1→2，技能 desc 同步写 2 格）；自动炮塔升级（HP 20→26，近防炮 r8→10 / 伤10→11 / 命中65→70；盾0/甲2/5发/AP0 不变）；开足马力数值不变（AI 修折返）；apex_commander.desc / 妖灵 desc / 炮塔 desc 均不改；其余不变；key v54。 v0.55：帝国增强——交叉火力每 60° 闪避惩罚 8/16/24 → **10/20/30**（rules.crossfireStepPenalty:10；60°/120°/180° = −10/−20/−30；旧规则可用该字段配回 8）；交叉额外压制仍 +2/+3/+4（crossfireSuppressionBonus 1、crossfireSuppression true 不变）；帝国 AI 改为先用弱武器侧面拉扯、建立交叉，再用强武器吃交叉命中增益（AI 由 ai-dev；本次不改 ai.js）；天使/妖灵/工程师数值不动；其余不变；key v55。 v0.56：跳帮门槛改为“已损失 HP 严格大于最大 HP 的 1/4”（不再要求剩余 HP 低于 1/4，也不要求近战累计）；帝国击沉/击毁被清空的战舰不给 VP；被清空舰可 1 AP 自己全速冲地，或在耗尽 AP 后由同战场相邻 1 格的天使（已结束激活也可以）花 1 CP、0 AP 用“陨星之手（清空舰）”砸向地面，按陨星之手 40/40/24/12、半径3、舰骸地形结算，仅清空舰可用、舰骸不行；key v56。 v0.57：拟造圣骑改版——圣裁光矛/圣盾重锤 28/27→20/20；移除对非天使的×0.25减伤，并新增无视步兵单次上限（对普通单位全额；4台齐射才足以威胁天使之羽，3台全中仍差3点结构）；圣裁对天使命中+20、圣印AP-1保留；圣骑不再只会猎天使：同场不足4台时避开天使、优先打击灵能者/工程师/铁壁等高价值普通目标；同场4台才把天使列为可威胁目标；电脑天使优先扑杀威胁友军的圣骑，不再被歼击舰优先级完全压住；联动战区圣骑增加到4台（战术保留2台），便于4台同场并与天使歼击炮车配合逼天使落地；其余单位/规则/数值不变；key v57。 v0.58：撤销拟造圣骑 v0.57 的 ignoreInfantryCap（20 点仍受步兵/机器人单次上限 5）；联动新增 4 个 1VP 目标点——战区东侧补给站(30,24)/东侧观测站(28,7)、战术东侧哨站(25,5)/东侧高地(25,20)；规则 rules.objectiveRobotsCanControl=false：机器人不能控制或争夺目标点（电脑不再派机器人占点）；key v58。 v0.58 编成补充：联动战区圣骑由 v0.57 的 4 台回到 2 台（战术仍 2 台；总编成回到 2+2+预备队 1），避免与目标点组合叠加后黑棱过强。 v0.59：延长对局——胜利条件改为“己方胜利点≥10 且领先对手≥5”（vpToWin=10，vpMargin=5；回合上限10）；第5回合结束无胜者时双方各获得支援：帝国基础 3 护卫舰+2 拟造圣骑+1 巡洋舰，每击杀 1 个天使之羽额外 +1 护卫舰 +1 拟造圣骑；高萌基础 2 天使之羽+8 裂星炮舰；此前跳帮后从边缘撤离的缴获舰，由高萌后勤修好并以帝国原单位数值返回轨道（不削弱）；支援只在第5回合结束且未分胜负时触发一次；key v59。 v0.60：联动胜利点默认 10→15，开始推演可选 10/15 档（vpChoices [10,15]；vpMargin 仍 5、第5回合末支援不变、回合上限10）；支援/缴获/回收的舰船成为可击杀的胜利点来源：支援生成的护卫舰/裂星炮船/回收的护卫舰若原无击沉VP，按 1 VP 计；被跳帮夺走的战舰也至少 1 VP；支援量仍按战果（帝国击杀天使数/高萌带回的缴获舰）提高；key v60。 v0.61：帝国新增「驱逐舰」（轨道驱逐 · 近距雷击）：HP64/盾32/甲3/闪15/移9/轨道力2，击沉 1 VP、跳帮奖励 1 VP；主武器重型鱼雷为导弹（会被刀劈），单发 42 伤、命中 40%，抵近 5 格内命中 +30（closeRangeAccuracy），全舰 2 发；另配 16 点舰炮与 10×6 近防炮；轨道（想定3）与联动轨道（想定4）各 +1 艘驱逐舰、各 +2 艘裂星炮船；旧规则保留；key v61。 v0.62：联动战区散兵线前移——2 个机动步兵班从东侧 (26,10)/(28,18) 移到中央指挥枢纽 (21,15) 与东侧补给站 (30,24)，其余 2 班 (30,3)/(33,10) 不动，使散兵线承担占点/前线存在并改善存活与输出；单位数值/技能/规则/其它想定/单位描述不变；AI 平衡（cand4 7A830417）沿用；key v62。 v0.63：新增联动阵营「天堂航空」（side: heaven）与两张联动单位——航空兵（突击机器人级身板/步兵班组、妖灵级机动力、枪械火力与机器人相当、远距跃迁）与冯中儒（唯一英雄单兵，一局只能出现一个；除远距跃迁外可用「瞬移弹」让子弹穿过护盾与装甲直取内部人员 HP）。新增『联动 · 异界交汇』想定：双方阵营可在黑棱帝国/高萌联合体/天堂航空中自选（需为不同阵营），各有 5 单位编成；原五个想定保持不变。key v63。 v0.64：新增联动阵营「天堂铁路」（side: railway）与两个单位——铁道兵（占格/HP/护甲按主战坦克、但仍按步兵班组、10 枪、锁血：首次致命伤后 HP 永久锁 1 且不会阵亡，此后每发伤害 1、射程 3）与安妮（唯一英雄，一局只能一名；8号环形列车、35号高护甲回血伞、52号固定+魅惑+冲锋悬赏）。『联动 · 异界交汇』可选阵营增至四个（黑棱帝国 / 高萌联合体 / 天堂航空 / 天堂铁路），新增铁道军编成；原内容、原五个想定保持不变。key v64。 v0.65：联动 · 异界交汇新增 4 个 1 VP 前哨（西北/东北/西南/东南），中央信标 2 VP 保留，合计 5 个目标点（每轮 6 VP）；高萌联合体全员免疫 52 号魅惑（合成人是英雄单位、机器人不信教）；旧内容/旧想定保持；key v65。 v0.66：修正 52 号反魅惑条件——安妮被轨道激光锁定，或附近 3 格内有指挥车/拟造圣骑/陆行巡洋舰（不再要求它们被激光锁定）即魅惑无效：指挥车、拟造圣骑鼓舞士气，陆行巡洋舰展示帝国科技，激光锁定安妮同样展示帝国科技伟力；同时去掉技能卡里重复显示的第二遍技能说明；旧内容/旧想定保持；key v66。 v0.67：指挥车 / 拟造圣骑 / 陆行巡洋舰本身也不受 52 号魅惑（加入魅惑免疫目标；附近反制仍整次无效）；瞬移弹改为近射击技能——射程 16→2（抵近射击射程；短于航空步枪正常射程 8），仍无视护盾/护甲，但受步兵单发上限影响（对步兵上限 5 时 8 伤截为 5）；key v67。 v0.68：瞬移弹伤害 8→12（对步兵仍受单发上限，通常截为 5；对非步兵全额 12）；技能编辑器扩展——能力页覆盖全部效果类型与当前技能字段（含瞬移弹/8号/35号/52号/标记/开足马力/灵能干扰/跳帮/清空舰/部署/回收/轨道技能等），并支持“原始 JSON”高级编辑；key v68。 v0.69：用户本地平衡与火力调整——天使之羽 AP5；便携炮击 shots3 + 抵近命中 +25；一次性导弹巢射程20/命中70/6 发/溅射15/半径1/抵近射程10；灵能打击射程14/伤害20/2 AP/冷却0 并挂到天使之羽；断点破坏 2 AP；废物利用射程1；跳帮描述精简。机制：铁壁突击兵「重盾冲撞」的击退对陆行巡洋舰无效（concord_landcruiser.knockbackImmune）；高萌工程师初始充能 4（上限 4）；新增「战地抢修」——1 AP/0 CP/冷却 1 轮，维修同战场 2 格内友方受损目标（铁壁突击兵、robot:true 机器人、空中载具妖灵/拦截者），恢复 8 HP + 6 护盾；平衡：联动战区 +3、战术 +3 个机动步兵班（共 6 个，补散兵线/平摊占点职责）；旧内容与其它想定保持；key v69。 v0.70：一次性导弹巢6发逐发结算（每发各自20直击+每发一套范围）；武器范围伤害改为按格结算：中心格只算直击，周围每格按半径衰减，半径x伤害=直击伤害−x×衰减系数（向下取整，最低0），默认50%衰减（半径1=直击50%、半径2=0%）；衰减系数可在编辑器设置，允许写成含x的函数；压到溅射格的单位（含主目标、多格单位）各自按自身命中率单独掷骰，每压到一格就吃该格伤害，多格叠加；范围伤害独立于中心直击（中心未中也结算）；编辑器支持衰减系数与各半径伤害数值双向计算、反推拟合常数/一次/二次；现有武器的旧范围数值原样保留为各半径数值；旧内容/其它想定保持； v0.70 联动平衡：把战区两个拟造圣骑从东侧 (35,13)/(34,14) 移到中西部 (19,15)/(23,12)（不新增单位/数值），让西侧入场的支援天使进入圣裁光矛射程；旧内容/其他想定保持；key v70。 v0.71：天使之羽「透支灵能」扩展——所有致命伤害（任意来源；扣完护盾/护甲后本次 HP 伤害会使 HP≤0）自动触发：HP伤害减半（四舍五入）、下次AP−2、闪避减半1回合（至本轮+1）；多段/多发范围每触发一次各计一次、AP惩罚累计（每次−2，最低0）；减半后仍致死则照常死亡；天使歼击炮护盾过载规则不变；由 units.apex_vanguard.overdrawOnLethal=true 标记；旧内容/其它想定保持，旧快照走旧口径（仅天使歼击炮触发）；key v71。 v0.72：电脑方修复（不再自毁己方据点/无意义移动/浪费移动 AP，击杀后保留上点机会）；太空阻挡——轨道/太空层所有武器攻击按锚点连线，除攻击者/目标外任何战舰单位或舰骸挡线（战舰/舰骸挡线；原穿骸−40改不可攻击）；天使之羽分次激活——保留AP、暂存待命（本阶段仅一次），暂存后先激活另一支己方单位、不换边，之后可再激活她；其他单位一次用完；旧内容保持（旧快照无 spaceBlocking/splitActivation 仍走旧规则）；rules.spaceBlocking=true、units.apex_vanguard.splitActivation=true；一次激活规则 rules.activationLock（新内容 true；旧内容无→旧行为）/ 天使 splitActivation 暂存；v0.72 平衡站位微调：联动轨道黑棱航空母舰初始站位 (28,14)→(28,18)，仅挪 4 行；保留太空阻挡规则，不改规则/数值/支援；原因：避免黑棱舰队过度集中遮挡；key v72。 v0.73：天使歼击炮与误击——两型「天使歼击炮」射界改 60°、不可警戒（noOverwatch）且转向命中 −30（turnPenalty=30）；陆战型「天使歼击炮车」基础命中 65→25（−40），新增「瞄准」动作（angel_hunter_aim：1 AP、0 CP；目标须同战场/地面/60°射界/射程内/有视线；瞄准后下一次天使歼击炮 +40；开火=瞄准1 AP+发射1 AP）；太空「天使歼击舰」命中保持 70，不获得瞄准，只受 60°/不可警戒/转向 −30 约束；新增误击机制 rules.strayFire=true：直瞄非近战武器有未命中弹时，沿攻击者→原目标延长线最多 4 格、仍在射程内的最近一艘战舰（含陆行巡洋舰，敌我皆可）各掷一次命中（该武器正常命中率 −10），按单发直击伤害结算，不触发范围/压制/过载/透支/附加效果；旧内容无 strayFire 不触发误击，旧武器无 noOverwatch/turnPenalty 时行为不变；key v73。 v0.74：新任务「运输舰」——第2回合轨道上边缘（距帝国侧边缘3格）出现黑棱运输舰，AP0、每阶段一次免费移动、移动力12（两次移动可从上边到下边）；抵达下边缘即撤离，为黑棱战区送来2个机动步兵班+2个重武器班；高萌击沉得1VP，跳帮夺走并撤离再得3VP撤离奖励；key v74。 v0.75：运输舰夺舰支援——高萌跳帮夺走运输舰并驶离后，运输舰不再进入第5回合修复返场池；若对局进行到第5回合结束后的支援结算，且该任务 transportRuns.status=capturedEscaped，高萌在原有支援之外额外获得 2 个铁壁突击兵（apex_bulwark）+2 个合成人灵能者（apex_mage）于战区；由 linked 任务 captureSupport 配置（side apex、arena theater、units 2+2）；未撤离（captured）、夺舰后被击沉或正常被击沉（sunk）、黑棱到站（escaped）均不触发这批高萌地面增援；黑棱到站仍只给 2 机动步兵班+2 重武器班；运输舰单位描述不改；对局在第5回合支援前结束则不触发；旧内容/旧快照保持；key v75。"
  },
  "rules": {
    "baseAP": 2,
    "stackingMode": "single",
    "hexCapacity": 1,
    "facingArcs": true,
    "losEnabled": true,
    "coverPenalty": 8,
    "overwatchEnabled": true,
    "overwatchPenalty": 10,
    "suppressionEnabled": true,
    "suppressionPenalty": 8,
    "suppressionDecay": 1,
    "crossfireSuppressionBonus": 1,
    "splashOverlapBonus": 0.25,
    "splashDecayDefault": "50%",
    "airMaxAltitude": 3,
    "cpPerRound": 2,
    "cpCap": 6,
    "reinforceCP": 1,
    "maxReinforcePerRound": 1,
    "command": {
      "orbit": {
        "hit": 0,
        "cascade": {
          "theater": -5,
          "tactical": -5
        },
        "orbitalDisabled": true
      },
      "theater": {
        "hit": -10,
        "cascade": {
          "tactical": -5
        }
      },
      "tactical": {
        "hit": -10,
        "cascade": {}
      },
      "flagship": {
        "apexHit": 0
      }
    },
    "crossfireSuppression": true,
    "vp": {
      "angelKill": 1,
      "ordinaryKillCP": 0,
      "commandKill": 1,
      "layerClear": {
        "orbit": 3,
        "theater": 2,
        "tactical": 2
      },
      "sabotage": 2
    },
    "moveAPCost": 1,
    "shipFreeMoves": 1,
    "adjacentRangedPenalty": 10,
    "meleeMoveDiscount": 1,
    "enemyPassCostMult": 2,
    "concordGroundRangeMult": 0.9,
    "capturedShipAP": 1,
    "crossfireStepPenalty": 10,
    "objectiveRobotsCanControl": false,
    "spaceBlocking": true,
    "activationLock": true,
    "strayFire": true
  },
  "terrains": {
    "plains": {
      "name": "平原",
      "char": ".",
      "moveCost": 1,
      "cover": 0,
      "blocksLos": false,
      "passable": true,
      "color": "#31405a",
      "ink": "#cbd5e1"
    },
    "ruins": {
      "name": "废墟",
      "char": "r",
      "moveCost": 2,
      "cover": 1,
      "blocksLos": false,
      "passable": true,
      "color": "#5d6679",
      "ink": "#e2e8f0"
    },
    "forest": {
      "name": "密林",
      "char": "f",
      "moveCost": 2,
      "cover": 2,
      "blocksLos": true,
      "passable": true,
      "color": "#24503c",
      "ink": "#d1fae5"
    },
    "building": {
      "name": "建筑",
      "char": "b",
      "moveCost": 2,
      "cover": 2,
      "blocksLos": true,
      "passable": true,
      "color": "#665a4a",
      "ink": "#fde68a"
    },
    "water": {
      "name": "水域",
      "char": "w",
      "moveCost": 99,
      "cover": 0,
      "blocksLos": false,
      "passable": false,
      "color": "#173a5e",
      "ink": "#7dd3fc"
    },
    "highground": {
      "name": "高地",
      "char": "h",
      "moveCost": 2,
      "cover": 1,
      "blocksLos": false,
      "passable": true,
      "color": "#55657d",
      "ink": "#e2e8f0"
    },
    "wreck": {
      "name": "舰骸",
      "char": "x",
      "moveCost": 2,
      "cover": 2,
      "blocksLos": true,
      "passable": true,
      "color": "#6d5c7b",
      "ink": "#f5d0fe"
    },
    "crater": {
      "name": "弹坑",
      "char": "c",
      "moveCost": 2,
      "cover": 1,
      "blocksLos": false,
      "passable": true,
      "color": "#443f39",
      "ink": "#e7e5e4"
    },
    "void": {
      "name": "虚空",
      "char": " ",
      "moveCost": 1,
      "cover": 0,
      "blocksLos": false,
      "passable": false,
      "color": "#070b14",
      "ink": "#334155"
    },
    "void_orbit": {
      "name": "深空",
      "char": "v",
      "moveCost": 1,
      "cover": 0,
      "blocksLos": false,
      "passable": false,
      "color": "#070b14",
      "ink": "#334155"
    },
    "smoke": {
      "name": "烟幕",
      "char": "s",
      "moveCost": 1,
      "cover": 2,
      "blocksLos": false,
      "passable": true,
      "color": "#4b5563",
      "ink": "#e5e7eb",
      "laserResist": 0.75
    }
  },
  "abilities": {
    "concord_orbital_strike": {
      "name": "轨道轰炸",
      "desc": "帝国舰队以轨道炮对任一地面战场实施无差别齐射：半径 2 内所有地面单位（敌友皆伤）按距离受到 28/18/10 伤害（中心/1 格/2 格；按 footprint 最近格距）；只打地面、不能打轨道（升空/入轨不吃）；中心半径 1 变弹坑。无天使特攻、不误伤豁免。需要己方掌握轨道控制权；2 CP、1 AP、冷却 1 轮。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 2,
      "cooldown": 1,
      "target": "hex",
      "range": 99,
      "radius": 2,
      "affects": "all",
      "damage": 18,
      "addTerrain": "crater",
      "terrainRadius": 1,
      "requiresOrbitalControl": true,
      "targetArena": "anyGround",
      "targetDomains": [
        "ground"
      ],
      "damageByDistance": [
        28,
        18,
        10
      ]
    },
    "apex_orbital_strike": {
      "name": "缴获齐射",
      "desc": "缴获巡洋舰保留的轨道齐射系统：对任一地面战场半径 2 内所有地面单位（敌友皆伤）按距离造成 28/18/10 伤害（中心/1 格/2 格；按 footprint 最近格距）；只打地面（不能打轨道）；无天使特攻；中心弹坑。需要己方掌握轨道控制权；2 CP、1 AP、冷却 2 轮；缴获舰被击沉则高萌失去轨道齐射。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 2,
      "cooldown": 2,
      "target": "hex",
      "range": 99,
      "radius": 2,
      "affects": "all",
      "damage": 18,
      "addTerrain": "crater",
      "terrainRadius": 1,
      "requiresOrbitalControl": true,
      "targetArena": "anyGround",
      "targetDomains": [
        "ground"
      ],
      "damageByDistance": [
        28,
        18,
        10
      ]
    },
    "concord_emp_burst": {
      "name": "电磁脉冲蜂群",
      "desc": "无人机群过载放电：对 6 格内一个半径 2 的区域造成 4 点伤害。不改变地形，消耗 1 AP，冷却 3 轮。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 3,
      "target": "hex",
      "range": 9,
      "radius": 2,
      "affects": "enemies",
      "damage": 4
    },
    "concord_shield_cycle": {
      "name": "护盾再充",
      "desc": "重新分配反应堆能量：自身恢复 4 点结构与 6 点护盾。消耗 1 AP，冷却 3 轮。",
      "effect": "heal",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 3,
      "target": "self",
      "heal": 4,
      "shield": 6
    },
    "concord_joint_fire": {
      "name": "联合火力网",
      "desc": "指挥车呼叫后方炮兵对 8 格内一个半径 1 的区域校射：敌方单位受 6 点伤害。消耗 1 CP、1 AP，冷却 2 轮。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 1,
      "cooldown": 2,
      "target": "hex",
      "range": 12,
      "radius": 1,
      "affects": "enemies",
      "damage": 6
    },
    "apex_blink": {
      "name": "星跃",
      "desc": "星跃：折叠空间跃迁至25格内一个空格：无视地形与路径，但不能在敌人脸上；不能以广域护盾内为起点/终点；可摆脱轨道激光锁定（光束丢失目标）。",
      "effect": "blink",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 2,
      "target": "emptyHex",
      "range": 25
    },
    "apex_heal": {
      "name": "星穹回响",
      "desc": "以星辉修复自身：恢复 8 点结构与 10 点护盾。消耗 1 AP，冷却 3 轮。",
      "effect": "heal",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 3,
      "target": "self",
      "heal": 8,
      "shield": 10
    },
    "apex_wreck_push": {
      "name": "陨星之手",
      "desc": "陨星之手：指定任一地面战场的目标格（anyGround），把整艘战舰的残骸砸下去——目标格及周围 6 格（距离 ≤1）直击 **40** 伤害，距离 2 为 **24**、距离 3 为 **12**（半径 3；无差别，敌我友都吃；比轨道齐射中心 32 更强；无天使特攻）；并生成半径 2 的舰骸地形。战舰被毁后残骸留在原地（不再给附近天使加舰骸标记，也不会在回合末自动坠落）；只有与残骸在同一战场且相邻（任一占格距离 ≤1）的天使之羽才能推动它；从相邻残骸中选一具，砸向目标地面格。1 AP、0 CP、无冷却。仅天使之羽拥有（普通合成人没有灵能技能）。",
      "effect": "wreckPush",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "hex",
      "range": 99,
      "impactRadius": 3,
      "terrainRadius": 2,
      "damage": 40,
      "terrain": "wreck",
      "targetArena": "anyGround",
      "damageByDistance": [
        40,
        40,
        24,
        12
      ],
      "directRadius": 1,
      "affects": "all",
      "requiresWreckAdjacent": true
    },
    "apex_sunder": {
      "name": "灵能打击",
      "desc": "对一个半径 1 的区域释放灵能震爆：敌方单位受 20 点伤害。消耗 2 AP，无冷却。",
      "effect": "strike",
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 0,
      "target": "hex",
      "range": 14,
      "radius": 1,
      "affects": "enemies",
      "damage": 20
    },
    "apex_smoke": {
      "name": "散射烟雾",
      "desc": "散射烟雾：在目标格生成烟幕（半径 1，cover 2、可通行、不挡视线）；激光（含轨道激光光束）穿过烟幕时伤害 −75%（laserResist 0.75），不再完全挡住激光。1 AP，冷却 2 轮。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 2,
      "target": "hex",
      "range": 5,
      "radius": 1,
      "damage": 0,
      "addTerrain": "smoke",
      "terrainRadius": 1,
      "groundOnly": true
    },
    "concord_orbital_laser": {
      "name": "轨道激光",
      "desc": "帝国轨道激光：锁定任一地面战场上的一个敌方单位（目标格；只能打地面/空中，不能打轨道），立即结算并在此后每轮轨道阶段开始时追踪结算，持续 3 轮；中心格 12 伤、周围一圈 4 伤（无差别，友军也伤；按 footprint 最近格距；固定伤害、无天使特攻）；锁定目标死亡或入轨则光束结束。需要己方掌握轨道控制权；2 CP、1 AP、冷却 1 轮。",
      "effect": "orbitalLaser",
      "apCost": 1,
      "cpCost": 2,
      "cooldown": 1,
      "target": "hex",
      "range": 99,
      "radius": 1,
      "duration": 3,
      "damageByDistance": [
        12,
        4
      ],
      "targetArena": "anyGround",
      "targetDomains": [
        "ground",
        "air"
      ],
      "affects": "all",
      "requiresOrbitalControl": true
    },
    "concord_strategic_support": {
      "name": "战略火力支援",
      "desc": "战区层的远程火力支援：仅可在战区层（theater）使用，向任一地面战场（含别的战术层）的目标格实施无差别火力覆盖——半径 2 内所有地面单位按距离 14/8/4 受伤（中心/1 格/2 格；敌友皆伤；无天使特攻；只打地面）；不消耗轨道控制。消耗 1 CP、1 AP，冷却 2 轮。",
      "effect": "strike",
      "target": "hex",
      "range": 99,
      "radius": 2,
      "damageByDistance": [
        14,
        8,
        4
      ],
      "damage": 8,
      "targetArena": "anyGround",
      "targetDomains": [
        "ground"
      ],
      "affects": "all",
      "cpCost": 1,
      "apCost": 1,
      "cooldown": 2,
      "requiresOrbitalControl": false,
      "sourceArenaType": "theater",
      "noOrbitalReaction": true
    },
    "apex_sabotage": {
      "name": "断点破坏",
      "desc": "断点破坏：2 AP、0 CP、冷却 0；指定当前战场内距离 ≤1 的一个未破坏据点（必须站到据点格或相邻格；target objective；targetArena same），使其**受损**（destroyed:true）：双方**仍可占领**，但该据点收益降低为 effectiveVp = max(1, ceil(vp/2))（1→1、2→1、3→2）；Apex 一次性获得 +2 VP（rules.vp.sabotage；每据点只能破坏一次；与 2 分点持平但立即得分+削弱）。需要天使之羽在据点 1 格内（锚点距离）；据点仍留在地图上；当前战场任意据点均可破坏（含轨道 relay 等）；只有天使之羽拥有，普通合成人没有。",
      "effect": "sabotage",
      "target": "objective",
      "range": 1,
      "targetArena": "same",
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 0,
      "vp": 2
    },
    "apex_entrust": {
      "name": "委以重任",
      "desc": "委以重任：3 CP、0 AP、无冷却；仅对天使之羽自己使用，立刻恢复 2 AP（min(maxAP, ap+2)；0 AP 也可用，但本次已移动且 AP0 则激活结束不可用）；每个 Angel 整局只能用一次（oncePerUnit/usedOnce）；不占 AP，所以可在用完 AP 后接。3CP 换 2AP：用于关键回合多打两次近战/多一次技能；每局一次，不能刷。",
      "effect": "restoreAP",
      "target": "self",
      "range": 0,
      "apCost": 0,
      "cpCost": 3,
      "cooldown": 0,
      "apGain": 2,
      "oncePerUnit": true
    },
    "apex_board": {
      "name": "跳帮",
      "desc": "跳帮：2 AP、0 CP、无冷却；仅天使之羽；目标当前战场内距离 ≤1 的敌方战舰（ship），且其已损失 HP 严格大于最大 HP 的 1/4。成功后该舰被清空、转为联合体控制；天使脱离并结束本次激活；清空舰每回合 AP 降到 1（rules.capturedShipAP）、保留移动力；跳帮立刻按击沉结算 VP；清空舰可在战斗结束前开到地图边缘脱离战场，额外获得撤离奖励（captureBonusVP：护卫舰 1 / 巡洋舰 2 / 航空母舰 2 / 天谴者 1 / 天使歼击舰 1）；帝国击沉/击毁被清空的战舰不给 VP；清空舰也可以主动全速冲地，或在 AP 耗尽后由相邻天使借助「陨星之手（清空舰）」砸向地面；不再变成舰骸（不产生残骸）。",
      "effect": "boardShip",
      "target": "ship",
      "targetArena": "same",
      "range": 1,
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 0,
      "threshold": 0.25
    },
    "apex_overload": {
      "name": "过载机动",
      "desc": "天使之羽将灵能灌入推进器，优化用于移动的能量流，使她几乎无法被命中。消耗 2 AP，冷却 2 轮：闪避 +40（55→95），持续到施放后的下一轮结束（当轮余下时间也生效）。",
      "effect": "evasionBuff",
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 2,
      "range": 0,
      "target": "self",
      "evasionBonus": 40,
      "durationRounds": 1
    },
    "apex_salvage": {
      "name": "废物利用",
      "desc": "从 1 格内的舰骸中回收零件：获得 1 点充能（上限 4）；不消耗舰骸。1 AP、0 CP、无冷却。",
      "effect": "salvageCharge",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "hex",
      "range": 1,
      "minRange": 0,
      "groundOnly": true,
      "targetTerrain": "wreck",
      "chargeGain": 1
    },
    "apex_deploy_turret": {
      "name": "布置自动炮塔",
      "desc": "消耗 1 点充能，在 2 格内的一个空格布置一座自动炮塔（可放在舰骸上，炮塔会吃到舰骸掩体）。1 AP、0 CP、无冷却。",
      "effect": "deployTurret",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "hex",
      "range": 2,
      "minRange": 0,
      "groundOnly": true,
      "chargeCost": 1
    },
    "apex_full_throttle": {
      "name": "开足马力",
      "desc": "消耗 1 CP：获得 3 点只能用于移动的额外行动点；这 3 点移动行动点用完之前，闪避 +20。0 AP、冷却 1 轮（每轮一次）。",
      "effect": "moveBoost",
      "apCost": 0,
      "cpCost": 1,
      "cooldown": 1,
      "target": "self",
      "moveAP": 3,
      "evasionBonus": 20
    },
    "concord_launch_fighter": {
      "name": "放飞空天战机",
      "desc": "放飞空天战机：2 AP、0 CP、无冷却、每回合 1 次；消耗 1 机库，在航母周围 1–2 格的一个空格放飞 1 架空天战机（本回合可行动）。机库为 0 或周围无空位时不可用。",
      "effect": "launchFighter",
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 0,
      "usesPerRound": 1,
      "target": "self"
    },
    "concord_harbinger_bombard": {
      "name": "轨道轰炸",
      "desc": "帝国舰队以轨道炮对任一地面战场实施无差别轰炸：半径 2 内所有地面单位（敌友皆伤）按距离受到 28/18/10 伤害（中心/1 格/2 格；按 footprint 最近格距）；只打地面、不能打轨道（升空/入轨不吃）；中心半径 1 变弹坑。无天使特攻、不误伤豁免。需要己方掌握轨道控制权；0 CP、1 AP、每回合最多 2 次。",
      "effect": "strike",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "hex",
      "range": 99,
      "radius": 2,
      "affects": "all",
      "damage": 18,
      "addTerrain": "crater",
      "terrainRadius": 1,
      "requiresOrbitalControl": true,
      "targetArena": "anyGround",
      "targetDomains": [
        "ground"
      ],
      "damageByDistance": [
        28,
        18,
        10
      ],
      "usesPerRound": 2
    },
    "concord_harbinger_laser": {
      "name": "轨道激光",
      "desc": "帝国轨道激光：锁定任一地面战场上的一个敌方单位（目标格；只能打地面/空中，不能打轨道），立即结算并在此后每轮轨道阶段开始时追踪结算，持续 3 轮；中心格 12 伤、周围一圈 4 伤（无差别，友军也伤；按 footprint 最近格距；固定伤害、无天使特攻）；锁定目标死亡或入轨则光束结束。需要己方掌握轨道控制权；1 CP、2 AP、每回合最多 1 次。",
      "effect": "orbitalLaser",
      "apCost": 2,
      "cpCost": 1,
      "cooldown": 0,
      "target": "hex",
      "range": 99,
      "radius": 1,
      "duration": 3,
      "damageByDistance": [
        12,
        4
      ],
      "targetArena": "anyGround",
      "targetDomains": [
        "ground",
        "air"
      ],
      "affects": "all",
      "requiresOrbitalControl": true,
      "usesPerRound": 1
    },
    "apex_mark": {
      "name": "目标标记",
      "desc": "目标标记：1 AP、0 CP、冷却 0、每回合 1 次；标记射程 10 内同战场的一个敌方单位（地面/空中/太空均可），持续到下一轮结束；高萌所有单位攻击该目标时命中 +10；不造成伤害、不叠层，重复施放只刷新持续时间。",
      "effect": "markTarget",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "unit",
      "range": 10,
      "targetArena": "same",
      "targets": [
        "ground",
        "air",
        "space"
      ],
      "markBonus": 10,
      "durationRounds": 1,
      "usesPerRound": 1
    },
    "apex_spirit_jam": {
      "name": "精神干扰",
      "desc": "精神干扰：1 AP、0 CP、冷却 1 轮；以自身为中心，半径 4 内同战场所有敌方单位（含舰船/空中，按各单位与天使之羽的最小占格距离 ≤4）的武器射程减半（向下取整，最低 1；射程 1 不变），持续到下一轮结束；重复施放只刷新时间、不叠层；不造成伤害；不影响技能/轨道/跳帮/陨星等的射程；半径内没有敌人时不可用。",
      "effect": "rangeDebuff",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 1,
      "target": "self",
      "range": 0,
      "radius": 4,
      "targetArena": "same",
      "affects": "enemies",
      "rangeMultiplier": 0.5,
      "minWeaponRange": 1,
      "durationRounds": 1
    },
    "apex_cleared_ship_dive": {
      "name": "全速冲地",
      "desc": "全速冲地：被清空、转联合体控制的战舰主动开足马力冲向地面。1 AP / 0 CP；选择任一地面战场一格，按陨星之手结算：直击 40、距离 2 为 24、距离 3 为 12（半径 3；无差别，敌我友都吃）；生成半径 2 的舰骸地形。战舰离开轨道并消失，不产舰骸、不按击沉给任何一方 VP；只有在本方行动阶段、且本舰还有 AP 时才能自己发动。",
      "effect": "clearedShipStrike",
      "target": "hex",
      "targetArena": "anyGround",
      "range": 99,
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "damage": 40,
      "damageByDistance": [
        40,
        40,
        24,
        12
      ],
      "directRadius": 1,
      "impactRadius": 3,
      "terrainRadius": 2,
      "terrain": "wreck",
      "affects": "all",
      "clearedShipOnly": true,
      "selfDive": true
    },
    "apex_cleared_ship_throw": {
      "name": "陨星之手（清空舰）",
      "desc": "陨星之手（清空舰）：1 CP / 0 AP；被清空的战舰已无 AP 时，若同战场 1 格内有天使之羽（即使该天使已结束激活），由该天使释放陨星之手把它砸向任一地面战场一格；伤害与陨星之手相同（直击 40 / 距离 2 为 24 / 距离 3 为 12，半径 3，无差别，生成半径 2 舰骸地形）。战舰离开轨道并消失，不产舰骸、不按击沉给任何一方 VP。只有被清空的战舰可以这样使用，舰骸不可以；需要本舰 AP 为 0、附近有天使，且在本方行动阶段。",
      "effect": "clearedShipStrike",
      "target": "hex",
      "targetArena": "anyGround",
      "range": 99,
      "apCost": 0,
      "cpCost": 1,
      "cooldown": 0,
      "damage": 40,
      "damageByDistance": [
        40,
        40,
        24,
        12
      ],
      "directRadius": 1,
      "impactRadius": 3,
      "terrainRadius": 2,
      "terrain": "wreck",
      "affects": "all",
      "clearedShipOnly": true,
      "requiresAngel": true,
      "outOfTurn": true,
      "angelRange": 1,
      "requiresClearedShipAPZero": true
    },
    "heaven_blink": {
      "name": "远距跃迁",
      "desc": "远距跃迁：折叠空间跃迁至 40 格内一个空格：无视地形与路径，但不能落在敌人脸上；不能以广域护盾内为起点/终点；可摆脱轨道激光锁定（光束丢失目标）。",
      "effect": "blink",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 2,
      "target": "emptyHex",
      "range": 40
    },
    "heaven_teleport_shot": {
      "name": "瞬移弹",
      "desc": "瞬移弹：1 AP、0 CP、冷却 2 轮；须抵达抵近射击的射程：让子弹瞬移穿过护盾与装甲，直接命中同战场 2 格内一个敌方单位的内部人员（比航空步枪正常射程 8 更短）：造成 12 点 HP 伤害，无视护盾、护甲，但受步兵单发上限影响（目标为步兵时按目标步兵单发上限截断，如通常 5 则 12 伤截为 5）；不造成压制、不触发范围伤害、不掷命中（必中）。",
      "effect": "teleportShot",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 2,
      "target": "unit",
      "targetArena": "same",
      "targets": [
        "ground",
        "air",
        "space"
      ],
      "range": 2,
      "damage": 12,
      "ignoreShield": true,
      "ignoreArmor": true
    },
    "railway_train8": {
      "name": "8号",
      "desc": "8号：1 AP、0 CP、冷却 2 轮；以安妮为中心，在与她距离恰好 4 格的环形轨道上开行列车，持续到第 N+2 轮结束（N=施放轮）。施放时立即对占格碰到环形轨道的所有单位（含友军）造成 8 点伤害；持续期间，任何单位移动到环形轨道上（占格任意一格）时立刻再受 8 点伤害。",
      "effect": "trainRing",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 2,
      "target": "self",
      "radius": 4,
      "damage": 8,
      "durationRounds": 2,
      "affects": "all"
    },
    "railway_umbrella35": {
      "name": "35号",
      "desc": "35号：1 AP、0 CP、冷却 4 轮；展开伞，进入高防状态到第 N+2 轮结束：护甲 +20、立即恢复 10 HP，并在高防状态下每轮结束恢复 6 HP。涉及灵能的攻击（天使之羽和拟造圣骑的所有攻击、星火术）无视所有技能提供的护甲加成，仍按基础护甲结算；安妮没有魔抗。",
      "effect": "umbrella",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 4,
      "target": "self",
      "armorBonus": 20,
      "heal": 10,
      "hpRegen": 6,
      "durationRounds": 2
    },
    "railway_sermon52": {
      "name": "52号",
      "desc": "52号：2 AP、0 CP、冷却 5 轮；安妮固定在原地到第 N+2 轮结束（移动力视为 0），护甲 +8（足以吃满 3 轮轨道激光后仍保有健康 HP）；向附近 3 格内可被控制的敌方单位（建筑/自动炮塔等结构除外）传教并尝试魅惑 1 回合：成功时目标临时改为由安妮一方控制——当轮已结束行动，持续到第 N+1 轮结束归还。若施放时安妮自己正被轨道激光锁定，或附近 3 格内有指挥车 / 拟造圣骑 / 陆行巡洋舰，则魅惑无效：指挥车、拟造圣骑鼓舞士气，陆行巡洋舰展示帝国科技，安妮被轨道激光锁定同样展示帝国科技的伟力——士兵有真实可信的力量，便不再受传教影响；指挥车 / 拟造圣骑 / 陆行巡洋舰本身也不受魅惑。直到第 N+1 轮结束，敌方步兵从抵近射击范围外冲入范围得 1 VP，达到相邻格（从 >1 格到 ≤1 格）再得 1 VP；每个步兵单位每次 52 号各至多 1 次，VP 给冲锋步兵一方。",
      "effect": "sermon",
      "apCost": 2,
      "cpCost": 0,
      "cooldown": 5,
      "target": "self",
      "radius": 3,
      "armorBonus": 8,
      "durationRounds": 2,
      "charmDurationRounds": 1,
      "chargeBountyDurationRounds": 1
    },
    "apex_field_repair": {
      "name": "战地抢修",
      "desc": "战地抢修：1 AP、0 CP、冷却 1 轮；维修同战场 2 格内一个友方受损目标：恢复 8 HP 与 6 护盾（不超过上限）。可抢修铁壁突击兵、机器人（robot:true）与空中载具（妖灵 / 拦截者，vehicle:true）；不能修舰船、建筑、其他步兵或工程师自己。只对受损目标（HP 或护盾未满）有效。",
      "effect": "repair",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 1,
      "target": "unit",
      "targetArena": "same",
      "targets": [
        "ground",
        "air"
      ],
      "range": 2,
      "minRange": 0,
      "heal": 8,
      "shield": 6
    },
    "angel_hunter_aim": {
      "name": "瞄准",
      "desc": "瞄准：1 AP、0 CP；同战场、60° 射界内、射程 13 内的一个地面敌方单位（需有视线，不可瞄准已上跳帮目标）；瞄准本身不转向、不改变朝向。瞄准后，对该目标的下一次天使歼击炮开火命中 +40（跨回合保留）；炮车自身转向或移动、目标离开 60° 射界、目标被击毁/离开战场后立即失效，需重新瞄准；发射天使歼击炮后消耗（无论是否命中、是否打原目标），只打自卫机枪不消耗。",
      "effect": "aim",
      "apCost": 1,
      "cpCost": 0,
      "cooldown": 0,
      "target": "unit",
      "targetArena": "same",
      "targets": [
        "ground"
      ],
      "range": 13,
      "minRange": 0,
      "maxAltitude": 0,
      "weaponIndex": 0,
      "aimBonus": 40,
      "requiresArc": true,
      "requiresLos": true
    }
  },
  "units": {
    "concord_rifle": {
      "name": "机动步兵班",
      "short": "步",
      "side": "concord",
      "role": "战线基石 · 中距压制",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "五名士兵与一具枪挂榴弹。高射速扫射与枪挂榴弹负责压制；这是一支训练有素的太空时代精锐步兵，不会像新兵蛋子一样挤成一团，而是会以优秀的散兵线阵型移动，再强大的单点攻击都无法将他们一击团灭。可想而知，减员会使他们火力降低。伤害 ×(0.5+0.5×hp/maxHp)（满血100%/半血75%/残血50%，至少1；多段每段同样）；这些优秀的战士不会因为悲痛减少对武器的敬意。",
      "hp": 10,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 15,
      "move": 5,
      "size": 5,
      "arc": 180,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "脉冲步枪",
          "range": 10,
          "minRange": 0,
          "damage": 3,
          "accuracy": 60,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 1,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 10
        },
        {
          "name": "枪挂榴弹",
          "range": 8,
          "minRange": 0,
          "damage": 6,
          "accuracy": 50,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "楔形",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              -1
            ],
            [
              -1,
              1
            ],
            [
              1,
              -1
            ],
            [
              0,
              1
            ]
          ]
        }
      ],
      "shape": 0,
      "personnel": 5,
      "infantry": true,
      "infantryDamageCap": 5
    },
    "concord_heavy": {
      "name": "重武器班",
      "short": "重",
      "side": "concord",
      "role": "火力支点 · 反装甲 / 防空",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "一挺高射机枪、一具反装甲导弹与一门高射炮。高射机枪负责压制与对空；反装甲导弹对付重型目标；高射炮是步兵班可靠的的防空重火力；他们可以使用威力巨大的战略火力支援；自身非常脆弱，被近身几乎必死无疑；如果他们坚守阵地，他们的武器会用更精准的射击回馈信徒的勇敢。",
      "hp": 8,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 5,
      "move": 4,
      "size": 2,
      "arc": 180,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "高射机枪",
          "range": 13,
          "minRange": 0,
          "damage": 5,
          "accuracy": 60,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "antiAir": true,
          "shots": 2
        },
        {
          "name": "反装甲导弹",
          "range": 13,
          "minRange": 0,
          "damage": 24,
          "accuracy": 50,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "missile": true,
          "splash": 7,
          "splashByRadius": [
            7
          ]
        },
        {
          "name": "高射炮",
          "range": 18,
          "minRange": 0,
          "damage": 18,
          "accuracy": 70,
          "targets": [
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "antiAir": true
        }
      ],
      "abilities": [
        "concord_strategic_support"
      ],
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ]
        },
        {
          "name": "队形 3",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              -1
            ]
          ]
        }
      ],
      "shape": 0,
      "personnel": 2,
      "infantry": true,
      "infantryDamageCap": 5,
      "steadyAim": 15
    },
    "concord_tank": {
      "name": "主战坦克",
      "short": "坦",
      "side": "concord",
      "role": "装甲突破 · 远程直射",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "计算机辅助控制的主战坦克，150 毫米级电磁主炮能对合成人造成重伤；但实弹对高闪避目标命中偏低，需要步兵、无人机或激光战车替它创造命中窗口。120° 射界与最小射程 2 仍需步兵保护侧后。炮塔移动后自动把朝向对准最优可攻击目标；同轴机枪 是仅有的近战火力（坚固沉重的装甲车体本来该是不错的近战武器，但是他们的敌人会掀翻它）；即便是太空时代的坦克炮，也无法完全消除移动颠簸的影响。",
      "hp": 22,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 3,
      "evasion": 5,
      "move": 6,
      "size": 7,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 2,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "主炮",
          "range": 15,
          "minRange": 3,
          "damage": 10,
          "accuracy": 60,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false
        },
        {
          "name": "同轴机枪",
          "range": 8,
          "minRange": 0,
          "damage": 3,
          "accuracy": 55,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 1,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        }
      ],
      "shape": 0,
      "turret": true,
      "steadyAim": 15
    },
    "concord_mech": {
      "name": "突击机甲",
      "short": "甲",
      "side": "concord",
      "role": "重装突击 · 中近距",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "计算机辅助控制的突击机甲，等离子炮与格斗刃兼顾中近距；大威力武器能重创合成人，但同样受高闪避影响。自带护盾与护盾再充，让它能在合成人的一轮突进里多撑半拍。",
      "hp": 18,
      "shield": 8,
      "shieldRegen": 2,
      "armor": 2,
      "evasion": 15,
      "move": 8,
      "size": 7,
      "arc": 180,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "等离子炮",
          "range": 13,
          "minRange": 0,
          "damage": 8,
          "accuracy": 60,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 2,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "格斗刃",
          "range": 1,
          "minRange": 0,
          "damage": 6,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false
        }
      ],
      "abilities": [
        "concord_shield_cycle"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              0,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              -1
            ],
            [
              0,
              -2
            ],
            [
              0,
              -3
            ],
            [
              -1,
              -3
            ],
            [
              -2,
              -3
            ],
            [
              -3,
              -3
            ]
          ]
        }
      ],
      "shape": 0
    },
    "concord_drone": {
      "name": "无人机蜂群",
      "short": "蜂",
      "side": "concord",
      "role": "空中侦察 · 电磁压制",
      "domain": "air",
      "domains": [
        "air"
      ],
      "desc": "廉价蜂群无人机，载有电磁脉冲弹。它们飞得高、活得短，唯一的作用就是打出交叉火力。",
      "hp": 7,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 0,
      "evasion": 30,
      "move": 11,
      "size": 1,
      "arc": 360,
      "altitude": 2,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "蜂群机枪",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 55,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 2
        },
        {
          "name": "微型导弹",
          "range": 10,
          "minRange": 0,
          "damage": 12,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "missile": true,
          "splash": 2,
          "splashByRadius": [
            2
          ]
        }
      ],
      "abilities": [
        "concord_emp_burst"
      ],
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0
    },
    "concord_gunship": {
      "name": "武装炮艇",
      "short": "艇",
      "side": "concord",
      "role": "低空火力支援",
      "domain": "air",
      "domains": [
        "air"
      ],
      "desc": "低空火力支援炮艇，火箭巢负责覆盖，机炮兼顾对空。高机动让它能越过地形打，但 14 点结构与 20% 闪避意味着它怕任何能打到高度 2 的对空火力。",
      "hp": 14,
      "shield": 4,
      "shieldRegen": 1,
      "armor": 1,
      "evasion": 20,
      "move": 12,
      "size": 4,
      "arc": 180,
      "altitude": 2,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "火箭巢",
          "range": 13,
          "minRange": 0,
          "damage": 4,
          "accuracy": 55,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 2
        },
        {
          "name": "机炮",
          "range": 10,
          "minRange": 0,
          "damage": 5,
          "accuracy": 70,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "antiAir": true,
          "shots": 2
        }
      ],
      "abilities": [
        "concord_shield_cycle"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              1,
              -1
            ],
            [
              0,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              -1
            ],
            [
              0,
              -2
            ],
            [
              0,
              -3
            ]
          ]
        }
      ],
      "shape": 0
    },
    "concord_artillery": {
      "name": "自行火炮",
      "short": "炮",
      "side": "concord",
      "role": "远程间接火力",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "远程自行榴弹炮，间接射击无视视线与射界，是清除密林与建筑内合成人的首选；最小射程 8 让它在被贴身时几乎无能为力。超长的射程使它可以进行战略火力支援，是丢失制轨权后的可靠保障；如果不用被追着边跑边打，他们会有更好的发挥。",
      "hp": 14,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 5,
      "move": 3,
      "size": 4,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "155毫米榴弹",
          "range": 23,
          "minRange": 10,
          "damage": 9,
          "accuracy": 55,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": true,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false
        }
      ],
      "abilities": [
        "concord_strategic_support"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              -1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              0,
              -1
            ]
          ]
        }
      ],
      "shape": 0,
      "steadyAim": 15
    },
    "concord_aa": {
      "name": "防空车",
      "short": "防",
      "side": "concord",
      "role": "专业防空 · 兼职对地",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "防空导弹与速射高炮的组合，是帝国专业防空的核心。高萌没有专门空中单位，但天使之羽升空后会成为高度 3 的目标——专业防空是帝国对付空中天使的主要手段；高炮同时仍可兼职对地； 射程 24 覆盖约半个战区；现在仅能做到让天使之羽不能无代价升降；昂贵的防空导弹会在射程内有敌军空中单位时自动发射。",
      "hp": 12,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 10,
      "move": 5,
      "size": 4,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "防空导弹",
          "range": 24,
          "minRange": 0,
          "damage": 10,
          "accuracy": 85,
          "targets": [
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "antiAir": true,
          "missile": true,
          "alwaysOverwatch": true,
          "splash": 5,
          "splashByRadius": [
            5
          ]
        },
        {
          "name": "速射高炮",
          "range": 10,
          "minRange": 0,
          "damage": 5,
          "accuracy": 70,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "antiAir": true,
          "shots": 3
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              -1
            ],
            [
              0,
              -2
            ],
            [
              0,
              -3
            ]
          ]
        }
      ],
      "shape": 0,
      "steadyAim": 15
    },
    "concord_laser": {
      "name": "激光战车",
      "short": "激",
      "side": "concord",
      "role": "定向能 · 反合成人",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "定向能战车：高能激光只要目标没有掩体就会 100% 命中且无视闪避与压制，但目标躲进掩体或烟幕后就能规避；需要持续照射，单发伤害中等。合成人必须找掩体或放烟，才能从它的光束下活下来。 ",
      "hp": 16,
      "shield": 4,
      "shieldRegen": 1,
      "armor": 2,
      "evasion": 5,
      "move": 3,
      "size": 7,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "高能激光",
          "range": 18,
          "minRange": 0,
          "damage": 8,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "laser": true
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              -1,
              0
            ],
            [
              -2,
              0
            ],
            [
              -2,
              -1
            ]
          ]
        }
      ],
      "shape": 0,
      "steadyAim": 15
    },
    "concord_cmd": {
      "name": "指挥车",
      "short": "指",
      "side": "concord",
      "role": "指挥节点 · 联合火力",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "营级指挥车，车载数据链可呼叫后方炮兵网；它同时是指挥节点，失去它，该层指挥链断裂。高层可派新的指挥车补回；联合体高层占优时可能察觉并拦截，在战术层爆发遭遇战。它自身很脆，是合成人斩首名单上的头号目标。",
      "hp": 12,
      "shield": 6,
      "shieldRegen": 1,
      "armor": 1,
      "evasion": 5,
      "move": 3,
      "size": 7,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "自卫机枪",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 45,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 1,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2
        }
      ],
      "abilities": [
        "concord_joint_fire"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ],
            [
              -1,
              0
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              -1,
              0
            ],
            [
              -1,
              -1
            ],
            [
              -1,
              -2
            ]
          ]
        }
      ],
      "shape": 0,
      "commandNode": true
    },
    "concord_frigate": {
      "name": "护卫舰",
      "short": "护",
      "side": "concord",
      "role": "轨道护航 · 高机动",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "机动、射界有限、单舰火力平平，但轨道力 3，是帝国压制轨道的骨架。高萌没有正规战舰，它的对手是缴获巡洋舰、一次性裂星炮船与以对舰为主职的天使之羽。平时高薪供养的武器官会尽职尽责地主动完成警戒任务，不用舰长费心。被击沉后会成为天使之羽最顺手的武器",
      "hp": 70,
      "shield": 40,
      "shieldRegen": 4,
      "armor": 3,
      "evasion": 10,
      "move": 6,
      "size": 4,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 3,
      "suppressionResist": 2,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "磁轨炮",
          "range": 15,
          "minRange": 4,
          "damage": 20,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "近程导弹",
          "range": 13,
          "minRange": 0,
          "damage": 28,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false,
          "missile": true,
          "splash": 2,
          "splashByRadius": [
            2
          ]
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 6,
          "antiAir": true
        },
        {
          "name": "副炮组",
          "range": 10,
          "minRange": 0,
          "damage": 14,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "arc": 120
        }
      ],
      "abilities": [
        "concord_orbital_laser"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "alwaysOverwatch": true,
      "wreckOnDeath": true,
      "ship": true,
      "captureBonusVP": 1
    },
    "concord_destroyer": {
      "name": "驱逐舰",
      "short": "驱",
      "side": "concord",
      "role": "轨道驱逐 · 近距雷击",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "帝国为轨道战新造的驱逐舰：船体比护卫舰更修长、引擎更强，移动 9、轨道力 2，装甲与护卫舰同级、护盾略薄（32）、船体更轻，专门用来贴近并驱赶敌方占点的舰船。主武器「重型鱼雷」是导弹——会被刀劈；单发 42 点高伤害而命中只有 40%，但抵近到 5 格内命中 +30，全舰仅 2 发；另配一门 16 点舰炮与护卫舰同款 10×6 近防炮自卫。它被击沉时按 shipKillVP 给对手 1 VP；若被跳帮夺走，则按同一 shipKillVP 结算 1 VP；夺走后若从地图边缘撤离，再给撤离方 1 点撤离奖励（captureBonusVP:1）。",
      "hp": 64,
      "shield": 32,
      "shieldRegen": 3,
      "armor": 3,
      "evasion": 15,
      "move": 9,
      "size": 4,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 2,
      "shipKillVP": 1,
      "suppressionResist": 2,
      "color": "#22d3ee",
      "weapons": [
        {
          "name": "重型鱼雷",
          "range": 14,
          "minRange": 0,
          "damage": 42,
          "accuracy": 40,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "missile": true,
          "splash": 4,
          "ammo": 2,
          "closeRangeAccuracy": {
            "range": 5,
            "bonus": 30
          },
          "splashByRadius": [
            4
          ]
        },
        {
          "name": "舰炮",
          "range": 12,
          "minRange": 3,
          "damage": 16,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 6,
          "antiAir": true
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "alwaysOverwatch": true,
      "wreckOnDeath": true,
      "ship": true,
      "captureBonusVP": 1
    },
    "concord_cruiser": {
      "name": "巡洋舰",
      "short": "巡",
      "side": "concord",
      "role": "轨道主力 · 控制权核心",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "慢、笨重、射界只有 120°，但护盾厚、主炮狠。它是轨道层指挥节点，被击沉后帝国轨道技能禁用，地面战斗也会受到影响；高昂的造价让它几乎不能快速补充。",
      "hp": 100,
      "shield": 60,
      "shieldRegen": 5,
      "armor": 4,
      "evasion": 5,
      "move": 3,
      "size": 7,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 5,
      "suppressionResist": 3,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "重离子主炮",
          "range": 20,
          "minRange": 5,
          "damage": 26,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false
        },
        {
          "name": "副炮组",
          "range": 13,
          "minRange": 0,
          "damage": 18,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "天使歼击炮",
          "range": 15,
          "minRange": 0,
          "damage": 48,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "angelKiller": true,
          "arc": 120
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 6,
          "antiAir": true
        },
        {
          "name": "导弹发射器",
          "range": 14,
          "minRange": 0,
          "damage": 24,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "missile": true,
          "splash": 1,
          "arc": 120,
          "splashByRadius": [
            1
          ]
        }
      ],
      "abilities": [
        "concord_orbital_strike",
        "concord_orbital_laser"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              -1,
              0
            ],
            [
              -2,
              0
            ],
            [
              -3,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "commandNode": true,
      "alwaysOverwatch": true,
      "wreckOnDeath": true,
      "ship": true,
      "shipKillVP": 3,
      "captureBonusVP": 2
    },
    "concord_fighter": {
      "name": "大气猎手",
      "short": "猎",
      "side": "concord",
      "role": "制空 · 高空猎手",
      "domain": "air",
      "domains": [
        "air"
      ],
      "desc": "高居第三高度度的致命猎手，只有具备 3 级对空射程的高萌单位才够得着。一次移动可横穿一张 30×20 战术地图的大半；空空格斗弹与脉冲机炮让它成为帝国制空与猎杀空中单位的主力；12 点结构经不起集火。",
      "hp": 12,
      "shield": 3,
      "shieldRegen": 1,
      "armor": 1,
      "evasion": 30,
      "move": 18,
      "size": 1,
      "arc": 180,
      "altitude": 3,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "空空格斗弹",
          "range": 10,
          "minRange": 0,
          "damage": 16,
          "accuracy": 75,
          "targets": [
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "antiAir": true,
          "missile": true,
          "splash": 2,
          "splashByRadius": [
            2
          ]
        },
        {
          "name": "脉冲机炮",
          "range": 8,
          "minRange": 0,
          "damage": 5,
          "accuracy": 65,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "antiAir": true,
          "shots": 2
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0
    },
    "concord_paladin": {
      "name": "拟造圣骑",
      "short": "骑",
      "side": "concord",
      "role": "三域重装 · 围猎光环 · 通用重装 · 圣印",
      "domain": "ground",
      "domains": [
        "ground",
        "air",
        "space"
      ],
      "rapidSwitch": false,
      "switchAPCost": 1,
      "airApPenalty": 1,
      "evasionAura": {
        "radius": 2,
        "penalty": 15
      },
      "desc": "黑棱帝国『拟造天使』计划的产物：以骑士团为名、作战领域横跨陆空天、由强大灵能者驾驶的重装单位。身披重甲、持圣裁光矛与圣盾重锤；展开反重力翼进入空中形态，这对沉重的机甲来说还是有点太累了；再入太空后挂载轨道战甲并计入轨道力 3。它不再是只为猎杀天使之羽而生的专用机甲：圣裁光矛与圣盾重锤对普通合成人不再受圣裁的额外减伤，能靠重甲、重火力和围猎光环正面压垮敌方战线（步兵/机器人仍按步兵分散规则吃单次上限）；只有面对天使之羽时才保留圣裁的命中加成与圣印。单台或两台既打不死她，也追不上她，需要四台齐射才足以威胁天使之羽；它必须按 地面→空中→太空 逐级展翼，每次转场 1 AP，但两件武器在三种形态下都能开火。",
      "hp": 24,
      "shield": 12,
      "shieldRegen": 3,
      "armor": 3,
      "evasion": 10,
      "move": 10,
      "size": 2,
      "arc": 180,
      "altitude": 2,
      "orbitPower": 3,
      "suppressionResist": 3,
      "color": "#38bdf8",
      "weapons": [
        {
          "name": "圣裁光矛",
          "range": 18,
          "minRange": 0,
          "damage": 20,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 2,
          "suppression": 2,
          "ignoreCover": false,
          "angelBane": {
            "accuracyBonus": 20,
            "apPenalty": 1
          }
        },
        {
          "name": "圣盾重锤",
          "range": 1,
          "minRange": 0,
          "damage": 20,
          "accuracy": 80,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 2,
          "suppression": 2,
          "ignoreCover": false,
          "angelBane": {
            "accuracyBonus": 20,
            "apPenalty": 1
          }
        }
      ],
      "abilities": [
        "concord_shield_cycle"
      ],
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ]
        }
      ],
      "shape": 0,
      "ap": 3,
      "domainStats": {
        "ground": {
          "move": 10,
          "evasion": 10
        },
        "air": {
          "move": 12,
          "evasion": 10
        },
        "space": {
          "move": 14,
          "evasion": 10
        }
      }
    },
    "apex_vanguard": {
      "name": "天使之羽",
      "short": "羽",
      "side": "apex",
      "role": "对舰主力 · 机动穿插",
      "domain": "ground",
      "domains": [
        "ground",
        "air",
        "space"
      ],
      "rapidSwitch": true,
      "switchAPCost": 0,
      "airApPenalty": 0,
      "desc": "合成人中最强大的个体；足以一刀劈开一个步兵班，星跃让它无视地形直取后排。她是完全升级版的合成人：以灵能护盾与机动规避对抗帝国火力，能切开战舰装甲、从内部将其击沉，以对舰为主职；也能释放散射烟雾；高速运行的反射神经让她们可以劈开射来的导弹，被轨道轰炸时也能及时躲开；可以用灵能修复自己的伤势；优秀的动能管理使得她们在奔跑时可以更轻松地挥刀；在濒死时可以用灵能保自己一命。坚定内心的信念可以凭空获得力量。",
      "hp": 20,
      "shield": 40,
      "shieldRegen": 10,
      "armor": 3,
      "evasion": 55,
      "move": 14,
      "size": 1,
      "arc": 360,
      "altitude": 3,
      "orbitPower": 2,
      "suppressionResist": 4,
      "color": "#f0439b",
      "weapons": [
        {
          "name": "斩舰刀斩击",
          "range": 1,
          "minRange": 0,
          "damage": 35,
          "accuracy": 100,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 2,
          "melee": true,
          "suppression": 4,
          "ignoreCover": false,
          "autoHit": true,
          "ignoreShieldVsShip": true,
          "unlimited": true
        },
        {
          "name": "借过一下",
          "range": 1,
          "minRange": 0,
          "damage": 6,
          "accuracy": 100,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "melee": true,
          "suppression": 0,
          "ignoreCover": false,
          "autoHit": true,
          "ignoreShieldVsShip": false,
          "unlimited": true,
          "passThrough": true
        },
        {
          "name": "便携炮击",
          "range": 10,
          "minRange": 0,
          "damage": 15,
          "accuracy": 75,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 3,
          "closeRangeAccuracy": {
            "bonus": 25
          }
        },
        {
          "name": "一次性导弹巢",
          "range": 20,
          "minRange": 0,
          "damage": 20,
          "accuracy": 70,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": true,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": true,
          "ammo": 1,
          "missile": true,
          "shots": 6,
          "closeRangeAccuracy": {
            "range": 10
          },
          "splash": 15,
          "splashRadius": 1,
          "splashByRadius": [
            15
          ]
        }
      ],
      "abilities": [
        "apex_heal",
        "apex_wreck_push",
        "apex_smoke",
        "apex_sabotage",
        "apex_entrust",
        "apex_board",
        "apex_overload",
        "apex_blink",
        "apex_spirit_jam",
        "apex_sunder"
      ],
      "deflectMissiles": true,
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "orbitalReaction": true,
      "ap": 5,
      "deepStrike": true,
      "infiltrator": true,
      "passThroughEnemy": true,
      "domainStats": {
        "ground": {
          "move": 14,
          "evasion": 55
        },
        "air": {
          "move": 16,
          "evasion": 65
        },
        "space": {
          "move": 18,
          "evasion": 75
        }
      },
      "overdrawOnLethal": true,
      "splitActivation": true
    },
    "apex_bulwark": {
      "name": "铁壁突击兵",
      "short": "壁",
      "side": "apex",
      "role": "重装守护 · 堵线",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "身披重盾与肩炮的普通合成人，没有灵能技能；压制帝国步兵。可被工程师的「战地抢修」修复。",
      "hp": 18,
      "shield": 20,
      "shieldRegen": 6,
      "armor": 2,
      "evasion": 30,
      "move": 7,
      "size": 1,
      "arc": 180,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 3,
      "color": "#f0439b",
      "weapons": [
        {
          "name": "重盾冲撞",
          "range": 1,
          "minRange": 0,
          "damage": 9,
          "accuracy": 85,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false,
          "desc": "重盾冲撞：命中且目标存活时沿攻击方向击退 2 格；对陆行巡洋舰无效。"
        },
        {
          "name": "肩载重炮",
          "range": 13,
          "minRange": 0,
          "damage": 12,
          "accuracy": 70,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 2,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false,
          "ammo": 3
        },
        {
          "name": "近身格斗",
          "desc": "普通合成人通用的近战攻击：单发 8 伤、7 枪、命中 70%，只打同层相邻地面目标；1 AP。",
          "range": 1,
          "minRange": 0,
          "damage": 8,
          "shots": 7,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "melee": true
        }
      ],
      "abilities": [
        "apex_smoke"
      ],
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "infiltrator": true,
      "repairable": true
    },
    "apex_mage": {
      "name": "合成人灵能者",
      "short": "灵",
      "side": "apex",
      "role": "灵能者 · 远程范围",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "普通合成人灵能者，没有天使之羽那样强大的力量，但是依然可以用灵能战斗。",
      "hp": 14,
      "shield": 16,
      "shieldRegen": 10,
      "armor": 2,
      "evasion": 38,
      "move": 5,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#f0439b",
      "weapons": [
        {
          "name": "星火术",
          "range": 13,
          "minRange": 0,
          "damage": 12,
          "accuracy": 75,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false,
          "ammo": 4,
          "splash": 12,
          "splashRadius": 2,
          "splashByRadius": [
            12,
            12
          ]
        },
        {
          "name": "灵能冲击",
          "range": 4,
          "minRange": 0,
          "damage": 5,
          "accuracy": 100,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 4,
          "ignoreCover": false,
          "recoil": 4
        },
        {
          "name": "自卫手枪",
          "range": 10,
          "minRange": 0,
          "damage": 4,
          "accuracy": 65,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false
        },
        {
          "name": "近身格斗",
          "desc": "普通合成人通用的近战攻击：单发 6 伤、5 枪、命中 70%，只打同层相邻地面目标；1 AP。",
          "range": 1,
          "minRange": 0,
          "damage": 6,
          "shots": 5,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "melee": true
        }
      ],
      "abilities": [
        "apex_smoke"
      ],
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "infiltrator": true
    },
    "apex_commander": {
      "name": "高萌工程师",
      "short": "工",
      "side": "apex",
      "role": "战地工程师",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "拥有微弱灵能，用来战斗不太行，但是高超的专业知识可以让她们从战舰残骸中翻出有用东西。她们会开着小三轮在战场上收破烂然后变成有用的东西。初始 4 点充能（上限 4），并能使用「战地抢修」维修铁壁突击兵、机器人与空中载具。",
      "hp": 16,
      "shield": 10,
      "shieldRegen": 5,
      "armor": 2,
      "evasion": 34,
      "move": 8,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 2,
      "color": "#f0439b",
      "weapons": [
        {
          "name": "自卫手枪",
          "range": 10,
          "minRange": 0,
          "damage": 4,
          "accuracy": 65,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false
        },
        {
          "name": "近身格斗",
          "desc": "普通合成人通用的近战攻击：单发 6 伤、5 枪、命中 70%，只打同层相邻地面目标；1 AP。",
          "range": 1,
          "minRange": 0,
          "damage": 6,
          "shots": 5,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "melee": true
        }
      ],
      "abilities": [
        "apex_deploy_turret",
        "apex_salvage",
        "apex_full_throttle",
        "apex_field_repair"
      ],
      "initialCharges": 4,
      "maxCharges": 4,
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "ap": 3,
      "infiltrator": true
    },
    "apex_captured": {
      "name": "缴获巡洋舰",
      "short": "俘",
      "side": "apex",
      "role": "缴获舰 · AI 操控",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "高萌从帝国手里缴获并强行 AI 操控的巡洋舰。护盾与船体打折，但主炮与副炮威力依然强大；保留轨道齐射系统是高萌唯一能轨道轰炸的战舰；被击沉后可以成为天使之羽的武器。",
      "hp": 60,
      "shield": 30,
      "shieldRegen": 2,
      "armor": 3,
      "evasion": 5,
      "move": 2,
      "size": 7,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 3,
      "suppressionResist": 2,
      "color": "#f0439b",
      "wreckOnDeath": true,
      "weapons": [
        {
          "name": "重离子主炮",
          "range": 20,
          "minRange": 5,
          "damage": 26,
          "accuracy": 65,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false
        },
        {
          "name": "副炮组",
          "range": 13,
          "minRange": 0,
          "damage": 18,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 6,
          "arc": 360,
          "ciws": true,
          "antiAir": true
        }
      ],
      "abilities": [
        "apex_orbital_strike"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              -1,
              0
            ],
            [
              -2,
              0
            ],
            [
              -3,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "flagship": true,
      "ship": true
    },
    "apex_fireboat": {
      "name": "裂星炮船",
      "short": "雷",
      "side": "apex",
      "role": "一次性炮船 · 反舰",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "联合体没有正规战舰，只能把资源压进一次性炮船。巨大的后坐力甚至会让战舰本身都后退一些",
      "hp": 24,
      "shield": 8,
      "shieldRegen": 0,
      "armor": 2,
      "evasion": 30,
      "move": 6,
      "size": 2,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#f0439b",
      "wreckOnDeath": true,
      "weapons": [
        {
          "name": "裂星重雷",
          "range": 26,
          "minRange": 4,
          "damage": 40,
          "accuracy": 55,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ammo": 1,
          "recoil": 1,
          "shieldPierce": 0.25
        },
        {
          "name": "自卫机枪",
          "range": 2,
          "minRange": 0,
          "damage": 2,
          "accuracy": 50,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2,
          "arc": 360
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 6,
          "arc": 360,
          "antiAir": true,
          "ciws": true
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ]
        }
      ],
      "shape": 0,
      "ship": true
    },
    "concord_spacefighter": {
      "name": "空天战机",
      "short": "天",
      "side": "concord",
      "role": "太空护航 · 多域战机",
      "domain": "air",
      "domains": [
        "air",
        "space"
      ],
      "desc": "帝国为高层临时任务护航研制的多域战机：可在太空与大气层内作战，但是明显更适应太空环境。冲向目标时更容易集中他；远离目标时死神都要望尘莫及；由航母在轨道阶段开始时从机库释放；已放飞战机在航母被毁后仍能继续作战。",
      "hp": 8,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 60,
      "move": 20,
      "size": 1,
      "arc": 180,
      "altitude": 3,
      "orbitPower": 0,
      "rapidSwitch": true,
      "switchAPCost": 0,
      "airApPenalty": 1,
      "suppressionResist": 0,
      "color": "#8fd3ff",
      "shape": 0,
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "abilities": [],
      "weapons": [
        {
          "name": "空空格斗弹",
          "range": 10,
          "minRange": 0,
          "damage": 12,
          "accuracy": 75,
          "targets": [
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "missile": true,
          "splash": 5,
          "rangeByDomain": {
            "space": 3
          },
          "splashByRadius": [
            5
          ]
        },
        {
          "name": "脉冲机炮",
          "range": 8,
          "minRange": 0,
          "damage": 3,
          "accuracy": 65,
          "targets": [
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2,
          "rangeByDomain": {
            "space": 3
          }
        }
      ],
      "fighter": true
    },
    "apex_interceptor": {
      "name": "拦截者",
      "short": "拦",
      "side": "apex",
      "role": "空中拦截 · 临时任务",
      "domain": "air",
      "domains": [
        "air",
        "space"
      ],
      "desc": "联合体为拦截帝国临时指挥节点而派出的空中拦截机：可在太空与大气中作战。仅由联合体的拦截/遭遇战临时生成，不入常规编成。可被工程师的「战地抢修」修复。",
      "hp": 14,
      "shield": 6,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 20,
      "move": 8,
      "size": 1,
      "arc": 360,
      "altitude": 3,
      "orbitPower": 1,
      "rapidSwitch": true,
      "switchAPCost": 0,
      "airApPenalty": 0,
      "suppressionResist": 0,
      "color": "#ff6b6b",
      "shape": 0,
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "abilities": [],
      "weapons": [
        {
          "name": "空空格斗弹",
          "range": 10,
          "minRange": 0,
          "damage": 24,
          "accuracy": 75,
          "targets": [
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false
        },
        {
          "name": "拦截机炮",
          "range": 8,
          "minRange": 0,
          "damage": 5,
          "accuracy": 70,
          "targets": [
            "air",
            "space",
            "ground"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2
        }
      ],
      "vehicle": true
    },
    "concord_angel_hunter": {
      "name": "天使歼击舰",
      "short": "歼",
      "side": "concord",
      "role": "反天使 · 廉价歼击舰",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "为猎杀天使之羽而造的廉价歼击舰，缓慢的射速和有限的弹药换来的时天使也要避其锋芒。",
      "hp": 20,
      "shield": 10,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 25,
      "move": 4,
      "size": 2,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#ffb84d",
      "shape": 0,
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 1,
      "alwaysOverwatch": true,
      "fragile": true,
      "weapons": [
        {
          "name": "天使歼击炮",
          "range": 13,
          "minRange": 3,
          "damage": 30,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 1,
          "ignoreCover": false,
          "angelKiller": true,
          "cooldown": 1,
          "arc": 60,
          "ammo": 2,
          "noOverwatch": true,
          "turnPenalty": 30
        },
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 6,
          "antiAir": true
        },
        {
          "name": "副炮",
          "range": 10,
          "minRange": 0,
          "damage": 14,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "arc": 120
        }
      ],
      "wreckOnDeath": true,
      "ship": true,
      "shipKillVP": 1,
      "captureBonusVP": 1
    },
    "concord_angel_hunter_ground": {
      "name": "天使歼击炮车",
      "short": "炮",
      "side": "concord",
      "role": "反天使 · 陆军炮车",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "伴随步兵的陆军炮车。火力足以惩戒落地的天使，但自身慢且脆，需要步兵掩护；最好架在原地等着狂妄的天使撞在炮口上。",
      "hp": 10,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 10,
      "move": 2,
      "size": 5,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#ffb84d",
      "shape": 0,
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              -1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              -1,
              0
            ],
            [
              -1,
              -1
            ]
          ]
        }
      ],
      "abilities": [
        "angel_hunter_aim"
      ],
      "ap": 2,
      "weapons": [
        {
          "name": "天使歼击炮",
          "range": 13,
          "minRange": 0,
          "damage": 20,
          "accuracy": 25,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "angelKiller": true,
          "cooldown": 1,
          "arc": 60,
          "ammo": 1,
          "noOverwatch": true,
          "turnPenalty": 30
        },
        {
          "name": "自卫机枪",
          "range": 3,
          "minRange": 0,
          "damage": 2,
          "accuracy": 50,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 1,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "arc": 180,
          "shots": 2
        }
      ],
      "steadyAim": 15
    },
    "concord_landcruiser": {
      "name": "陆行巡洋舰",
      "short": "陆",
      "side": "concord",
      "role": "陆行旗舰 · 重炮平台",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "帝国把巡洋舰的火力搬上陆地的庞然大物，几乎就是一艘巡洋舰。搭载的广域护盾可以保护内部的友军。重盾冲撞的击退对它无效。",
      "hp": 70,
      "shield": 40,
      "shieldRegen": 5,
      "armor": 4,
      "evasion": 5,
      "move": 3,
      "size": 12,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#ffd166",
      "shape": 0,
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              1
            ],
            [
              2,
              1
            ],
            [
              3,
              1
            ],
            [
              0,
              2
            ],
            [
              1,
              2
            ],
            [
              2,
              2
            ],
            [
              3,
              2
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ],
            [
              4,
              0
            ],
            [
              5,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              1
            ],
            [
              2,
              1
            ],
            [
              3,
              1
            ],
            [
              4,
              1
            ],
            [
              5,
              1
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 4,
      "alwaysOverwatch": true,
      "weapons": [
        {
          "name": "舰载天使歼击炮",
          "range": 10,
          "minRange": 0,
          "damage": 25,
          "accuracy": 70,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "angelKiller": true,
          "ammo": 2,
          "arc": 120
        },
        {
          "name": "重型主炮",
          "range": 15,
          "minRange": 2,
          "damage": 14,
          "accuracy": 65,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 3,
          "ignoreCover": false,
          "arc": 120
        },
        {
          "name": "副炮组",
          "range": 10,
          "minRange": 0,
          "damage": 9,
          "accuracy": 70,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "arc": 120
        },
        {
          "name": "近防炮",
          "range": 2,
          "minRange": 0,
          "damage": 2,
          "accuracy": 65,
          "targets": [
            "ground",
            "air"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "shots": 3,
          "arc": 360
        }
      ],
      "wideShield": 40,
      "wideShieldMax": 40,
      "wideShieldRadius": 3,
      "steadyAim": 15,
      "wideShieldShared": true,
      "knockbackImmune": true
    },
    "concord_orbital_defense": {
      "name": "轨道防御设施",
      "short": "防",
      "side": "concord",
      "role": "轨道防御 · 建筑",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "部署在战区帝国底线的轨道防御设施，每回合总是最先自动开火。",
      "hp": 40,
      "shield": 10,
      "shieldRegen": 0,
      "armor": 4,
      "evasion": 0,
      "move": 0,
      "size": 4,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#7fd6ff",
      "shape": 0,
      "footprints": [
        {
          "name": "方阵",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              1
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 0,
      "structure": true,
      "orbitalDefense": true,
      "weapons": [
        {
          "name": "轨道防御炮",
          "range": 99,
          "minRange": 0,
          "damage": 24,
          "accuracy": 70,
          "targets": [
            "space"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": true,
          "arc": 360,
          "crossArena": true
        }
      ]
    },
    "apex_robot": {
      "name": "突击机器人",
      "short": "机",
      "side": "apex",
      "role": "突击机器人 · 牵制/交叉火力",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "联合体的量产突击机器人，廉价但有用。可被工程师的「战地抢修」修复。",
      "hp": 10,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 0,
      "evasion": 25,
      "move": 5,
      "size": 3,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#c9a7ff",
      "shape": 0,
      "footprints": [
        {
          "name": "竖列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              -1
            ],
            [
              1,
              -2
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 2,
      "robot": true,
      "infantry": true,
      "infantryDamageCap": 5,
      "weapons": [
        {
          "name": "机器人群",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 60,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 5,
          "arc": 360
        },
        {
          "name": "纠缠",
          "desc": "突击机器人的近战纠缠：单发 1 伤、5 枪、命中 80%，只打同层相邻地面目标；1 AP。命中后目标被纠缠：若它主动远离纠缠它的机器人，该机器人立即用机器人群进行一次高精度警戒射击（命中 +20、不吃警戒 −10），每台机器人每回合 1 次；目标脱离后纠缠解除。",
          "range": 1,
          "minRange": 0,
          "damage": 1,
          "shots": 5,
          "accuracy": 80,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 0,
          "ignoreCover": false,
          "melee": true,
          "entangle": true
        }
      ],
      "entangleAccuracyBonus": 20
    },
    "concord_carrier": {
      "name": "航空母舰",
      "short": "母",
      "side": "concord",
      "role": "航空母舰 · 舰载机平台",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "帝国舰队的核心：**航空母舰**（space；`ship:true`、`carrier:true`）。HP **100** / 盾 **50** / 甲4 / 闪0 / 移3 / AP3 / **orbitPower2** / **hangar 1** / **carrierRepair 0** / `fighterTemplate:\"concord_spacefighter\"`；4×3（12 格）合法 footprint；不设主炮（靠舰载机/CIWS）；不 commandNode。**武器**（全部 apCost0）：近防炮 **10×6=60**、r3、arc360、antiAir、ciws、对地/空/太空；导弹发射器 **24/65 r14**、arc120、导弹 splash1、suppression2。**航母机制（v0.21）**：轨道阶段开始时（`_launchCarriers`），每艘存活航母把 hangar 内战机依次放到航母周围 1~2 格合法空格（优先相邻；放不下留到下一轮）；新机当回合可行动；每艘初始 hangar 1 台；`carrierRepair:0`——轨道阶段开始时航母 3 格内的己方太空战机各回复 2 HP（不超过上限；航母本身不修；只修战机）；航母被毁：已放飞战机仍在、未放飞机库丢失；太空战机不再初始上场，由航母释放（战机 orbitPower 0 保留）。",
      "hp": 100,
      "shield": 50,
      "shieldRegen": 5,
      "armor": 4,
      "evasion": 0,
      "move": 3,
      "size": 12,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 2,
      "suppressionResist": 0,
      "color": "#ffe9a8",
      "shape": 0,
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              -1
            ],
            [
              2,
              -1
            ],
            [
              1,
              1
            ],
            [
              2,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              -1,
              1
            ],
            [
              3,
              -1
            ],
            [
              2,
              1
            ]
          ]
        }
      ],
      "abilities": [
        "concord_launch_fighter"
      ],
      "ap": 3,
      "ship": true,
      "carrier": true,
      "hangar": 6,
      "carrierRepair": 0,
      "fighterTemplate": "concord_spacefighter",
      "wreckOnDeath": true,
      "weapons": [
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 6,
          "arc": 360,
          "antiAir": true,
          "ciws": true
        }
      ],
      "shipKillVP": 2,
      "captureBonusVP": 2
    },
    "apex_salvage_turret": {
      "name": "自动炮塔",
      "short": "塔",
      "side": "apex",
      "role": "自动炮塔 · 建筑",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "从舰骸中修复的自动炮塔；每回合开始自动开火一次（不主动行动，可被击毁，被毁不产舰骸）。",
      "hp": 26,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 2,
      "evasion": 0,
      "move": 0,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#94a3b8",
      "weapons": [
        {
          "name": "近防炮",
          "range": 10,
          "minRange": 0,
          "damage": 11,
          "accuracy": 70,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 5,
          "antiAir": true
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "ap": 0,
      "structure": true,
      "autoTurret": true,
      "wreckOnDeath": false,
      "commandNode": false,
      "flagship": false,
      "infantry": false,
      "robot": false,
      "ship": false
    },
    "concord_harbinger": {
      "name": "天谴者",
      "short": "谴",
      "side": "concord",
      "role": "轨道轰炸 · 专业对地支援",
      "domain": "space",
      "domains": [
        "space"
      ],
      "desc": "帝国为对地支援专门建造的轨道轰炸舰：只有一门自卫近防炮，靠轨道轰炸与轨道激光支援地面战场。",
      "hp": 70,
      "shield": 40,
      "shieldRegen": 4,
      "armor": 3,
      "evasion": 10,
      "move": 4,
      "size": 4,
      "arc": 120,
      "altitude": 0,
      "orbitPower": 3,
      "suppressionResist": 2,
      "color": "#fb7185",
      "weapons": [
        {
          "name": "近防炮",
          "range": 3,
          "minRange": 0,
          "damage": 10,
          "accuracy": 65,
          "targets": [
            "ground",
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 0,
          "suppression": 2,
          "ignoreCover": false,
          "ciws": true,
          "arc": 360,
          "shots": 6,
          "antiAir": true,
          "overwatchOnly": true
        }
      ],
      "abilities": [
        "concord_harbinger_bombard",
        "concord_harbinger_laser"
      ],
      "footprints": [
        {
          "name": "密集",
          "cells": [
            [
              0,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ],
            [
              3,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "ap": 2,
      "alwaysOverwatch": true,
      "wreckOnDeath": true,
      "ship": true,
      "shipKillVP": 1,
      "captureBonusVP": 1
    },
    "apex_scout_robot": {
      "name": "侦察机器人",
      "short": "侦",
      "side": "apex",
      "role": "侦察 · 目标标记",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "联合体的轻型侦察机器人：跑得快、身子脆，火力只够骚扰；靠目标标记让合成人打得更准。它的核心任务是替合成人探路和点名，真正的输出仍交给合成人。可被工程师的「战地抢修」修复。",
      "hp": 6,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 0,
      "evasion": 30,
      "move": 8,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#7dd3fc",
      "shape": 0,
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "abilities": [
        "apex_mark"
      ],
      "ap": 2,
      "robot": true,
      "infantry": false,
      "weapons": [
        {
          "name": "轻型脉冲枪",
          "range": 7,
          "minRange": 0,
          "damage": 2,
          "accuracy": 50,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 3
        }
      ]
    },
    "apex_support_robot": {
      "name": "火力支援机器人",
      "short": "炮",
      "side": "apex",
      "role": "间接火力 · 轻型防空",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "desc": "联合体的轻型火力支援机器人：带着轻迫击炮和轻型防空导弹，能远远地补一点间接压制和防空；火力和生存都很弱，只适合躲在后面支援，别让它抢合成人的活。可被工程师的「战地抢修」修复。",
      "hp": 7,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 0,
      "evasion": 10,
      "move": 3,
      "size": 2,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#a5b4fc",
      "shape": 0,
      "footprints": [
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ]
        },
        {
          "name": "纵列",
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 2,
      "robot": true,
      "infantry": false,
      "weapons": [
        {
          "name": "轻迫击炮",
          "range": 14,
          "minRange": 6,
          "damage": 5,
          "accuracy": 50,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": true,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2
        },
        {
          "name": "轻型防空导弹",
          "range": 11,
          "minRange": 0,
          "damage": 4,
          "accuracy": 65,
          "targets": [
            "air",
            "space"
          ],
          "maxAltitude": 3,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "shots": 2
        }
      ]
    },
    "apex_wraith": {
      "name": "妖灵",
      "short": "妖",
      "side": "apex",
      "role": "高速旋翼机 · 反步兵",
      "domain": "air",
      "domains": [
        "air"
      ],
      "desc": "联合体高速战喷气旋翼机「妖灵」：由合成人亲自驾驶，旋翼噪音威慑周围敌方步兵（命中 −15），闪电链可对步兵造成范围杀伤（对步兵 ×1.5）；被击毁后，幸存的驾驶员会在原地变成一名铁壁守卫（铁壁突击兵）继续战斗。可被工程师的「战地抢修」修复。",
      "hp": 16,
      "shield": 12,
      "shieldRegen": 0,
      "armor": 1,
      "evasion": 65,
      "move": 16,
      "size": 1,
      "arc": 360,
      "altitude": 2,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#f0abfc",
      "weapons": [
        {
          "name": "闪电链",
          "range": 7,
          "minRange": 0,
          "damage": 7,
          "shots": 1,
          "accuracy": 75,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "arc": 360,
          "splash": 6,
          "splashRadius": 1,
          "bonusVsInfantry": 1.5,
          "splashByRadius": [
            6
          ]
        }
      ],
      "abilities": [],
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "shape": 0,
      "ap": 3,
      "robot": false,
      "infantry": false,
      "wreckOnDeath": false,
      "pilotSynth": true,
      "noiseAura": {
        "radius": 6,
        "hitPenalty": 15,
        "infantryOnly": true
      },
      "spawnOnDeath": "apex_bulwark",
      "spawnOnDeathLabel": "铁壁守卫",
      "vehicle": true
    },
    "heaven_aviator": {
      "name": "航空兵",
      "short": "航",
      "side": "heaven",
      "role": "航空步兵 · 远距跃迁",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "hp": 10,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 0,
      "evasion": 25,
      "move": 15,
      "size": 3,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#fde68a",
      "shape": 0,
      "footprints": [
        {
          "name": "竖列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              -1
            ],
            [
              1,
              -2
            ]
          ]
        },
        {
          "name": "横列",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ]
          ]
        }
      ],
      "abilities": [
        "heaven_blink"
      ],
      "ap": 2,
      "robot": false,
      "infantry": true,
      "infantryDamageCap": 5,
      "weapons": [
        {
          "name": "航空步枪",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 60,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 5,
          "arc": 360
        }
      ],
      "desc": "天堂航空的步兵班组：身板与突击机器人相当，持航空步枪（5×2 伤、命中 60%、射程 8），机动接近妖灵；可进行远距跃迁。"
    },
    "heaven_fengzhongru": {
      "name": "冯中儒",
      "short": "冯",
      "side": "heaven",
      "role": "联动英雄 · 穿甲瞬移",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "hp": 18,
      "shield": 14,
      "shieldRegen": 4,
      "armor": 2,
      "evasion": 45,
      "move": 15,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 2,
      "color": "#f59e0b",
      "shape": 0,
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "abilities": [
        "heaven_blink",
        "heaven_teleport_shot"
      ],
      "ap": 3,
      "robot": false,
      "infantry": false,
      "unique": true,
      "weapons": [
        {
          "name": "航空步枪",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 60,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 5,
          "arc": 360
        }
      ],
      "desc": "天堂航空的联动英雄单兵，一局只能出现一名：身板接近合成人单兵，除远距跃迁外，还能使用「瞬移弹」让子弹穿过装甲直取目标内部人员。"
    },
    "railway_soldier": {
      "name": "铁道兵",
      "short": "铁",
      "side": "railway",
      "role": "巨型步兵班 · 锁血",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "hp": 22,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 3,
      "evasion": 5,
      "move": 6,
      "size": 7,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 0,
      "color": "#c4b5fd",
      "shape": 0,
      "footprints": [
        {
          "name": "密集队形",
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              -1,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              -1
            ],
            [
              1,
              -1
            ],
            [
              -1,
              1
            ]
          ]
        }
      ],
      "abilities": [],
      "ap": 2,
      "robot": false,
      "infantry": true,
      "infantryDamageCap": 5,
      "personnel": 10,
      "lockBlood": {
        "hp": 1,
        "damage": 1,
        "range": 3
      },
      "weapons": [
        {
          "name": "航空步枪",
          "range": 8,
          "minRange": 0,
          "damage": 2,
          "accuracy": 60,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 2,
          "ignoreCover": false,
          "shots": 10,
          "arc": 360
        }
      ],
      "desc": "天堂铁路的巨型步兵班：占格与主战坦克相当（7 格），HP/护甲按坦克（HP 22 / 甲 3），但仍按步兵班组结算（单次受伤上限 5）；10 人 10 枪。锁血：首次受致命伤后 HP 永久锁定为 1、不会阵亡；此后每发伤害降为 1、射程降为 3（一局一次）。"
    },
    "railway_annie": {
      "name": "安妮",
      "short": "安",
      "side": "railway",
      "role": "联动英雄 · 列车长",
      "domain": "ground",
      "domains": [
        "ground"
      ],
      "hp": 28,
      "shield": 0,
      "shieldRegen": 0,
      "armor": 3,
      "evasion": 10,
      "move": 8,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 2,
      "color": "#a855f7",
      "shape": 0,
      "footprints": [
        {
          "name": "单格",
          "cells": [
            [
              0,
              0
            ]
          ]
        }
      ],
      "abilities": [
        "railway_train8",
        "railway_umbrella35",
        "railway_sermon52"
      ],
      "ap": 3,
      "robot": false,
      "infantry": false,
      "unique": true,
      "weapons": [
        {
          "name": "自卫手枪",
          "range": 10,
          "minRange": 0,
          "damage": 4,
          "accuracy": 65,
          "targets": [
            "ground"
          ],
          "maxAltitude": 0,
          "indirect": false,
          "apCost": 1,
          "suppression": 1,
          "ignoreCover": false,
          "arc": 360
        }
      ],
      "desc": "天堂铁路的联动英雄，一局只能出现一名；血量较高，带一把自卫手枪和三张车票：8号（环形列车）、35号（伞：高护甲 + 回血）、52号（固定 + 传教/魅惑 + 冲锋悬赏）。她靠技能护甲防御，没有魔抗；灵能攻击无视技能护甲。"
    },
    "concord_transport": {
      "name": "运输舰",
      "short": "运",
      "side": "concord",
      "role": "轨道运输 · 任务目标",
      "desc": "黑棱帝国的轨道运输舰。没有武装，船体轻、航速快，从轨道上边缘一路驶向下边缘；抵达下边缘即撤离，为黑棱战区送去一批常规地面增援。高萌击沉它得 1 胜利点；跳帮夺走并驶离战场，再得 3 胜利点撤离奖励。",
      "domain": "space",
      "domains": [
        "space"
      ],
      "hp": 60,
      "shield": 20,
      "shieldRegen": 2,
      "armor": 2,
      "evasion": 10,
      "move": 12,
      "size": 1,
      "arc": 360,
      "altitude": 0,
      "orbitPower": 0,
      "suppressionResist": 1,
      "color": "#f59e0b",
      "ap": 0,
      "ship": true,
      "shipKillVP": 1,
      "captureBonusVP": 3,
      "weapons": [],
      "abilities": []
    }
  },
  "scenarios": [
    {
      "id": "tutorial",
      "name": "教学 · 孤星初阵",
      "tagline": "一名合成人，冲破一个帝国加强排的封锁，夺下中央信标。",
      "mode": "tactical",
      "difficulty": "入门",
      "desc": "残垣前哨：20×14 小图，天使之羽从左侧废墟与密林间接近中央信标，黑棱帝国 6 个单位（4 个步枪班、1 个重武器班、1 辆指挥车）在右侧布防。信标每轮 1 分，4 分或击杀对手即胜，6 轮为止。没有预备队，适合熟悉移动、掩体、射界、压制、警戒与占点。 v0.5：单位按真实多格 footprint 占位（步兵班 5 格、重武器班 2 格、指挥车 6 格；一 hex 只容一个单位）；从不同方向连续攻击会累积交叉火力闪避惩罚。 v0.6：指挥车是帝国战术层唯一指挥节点——失去它，战术命中 −10；联合体没有指挥链（本局无旗舰）。 v0.7：AP 2（精英 3）；射程×2、近战/射程按 footprint 最近格；友军可穿越、空中/地面可同格（同层不叠）；本局无坦克/导弹，战略支援不可用。 v0.8：AP 2（天使/圣骑/统领 3）；转向 0 AP 但本次激活命中 −15；普通合成人全面弱化（本局无普通合成人）；烟雾改为激光 −75%；本局无天使歼击舰/炮车/舰骸。 v0.9：本局无舰船→无舰骸标记/陨星之手不可用；天使 orbitPower 2、deepStrike（本局无转场/增援入口可验证）；所有战舰坠舰仅影响有舰想定。 v0.10：Angel HP15/盾35（总50）；脉冲步枪 3×10=30 多段；帝国杀 Angel +1VP、Apex 杀指挥车 +1VP、清空战术层 +2VP（占点 VP 不变）；本局无普通合成人、无舰船。 v0.11：帝国 +1 步枪班（6 单位）；Angel 新技能「断点破坏」（2 AP/0 CP；当前战场 ≤3 格一个未破坏据点 → +3 VP 且据点受损（仍可占领、收益降低）；每据点一次；本局信标可被断）；Apex 靠断点/斩首/清层拿 VP，帝国靠占点与杀 Angel；联合体体量不变。 v0.12：地图 25×18；断点破坏改为 3 AP/射程1/+2VP（须站到信标旁；信标受损（仍可占领、收益降低））；Angel/合成人可钻入步枪班/重武器班同格（同格闪避×0.4；步兵对同格攻击 25% 自伤、其他远程 40% 误伤）；远程武器射程×1.25；教学不加陆行巡洋舰。 v0.13：移动不耗 AP（每激活 1 次移动；AP 用尽未移动仍可移动；移动后可继续开火）；轨道齐射命中 Angel 时帝国 +1CP（本局无轨道齐射）；断点后据点改为受损（仍可占、收益降低 effectiveVp=max(1,ceil(vp/2))）；本局无轨道设施。 v0.14：战舰级差（本局无舰）；Angel 分域（空中闪65/移16、太空闪75/移18）；近战35/必中/对舰无视护盾/有AP无限用；新技能委以重任（3CP/0AP/每单位一次/+2AP，仅 Angel）；步兵单次受伤上限12、受伤后火力下降；本局无 LC/舰船。 v0.15：步枪班 HP14/重武器班 HP12（仍<坦克22；单次上限12、两刀才死）；本局无 LC/舰船。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；本局无舰；数值不变。 v0.17：步兵单次直接伤害 cap 12→5；步枪 HP10、重武器 HP8（Armor1：5−1=4；步枪三刀、重武器两刀）；本局无太空战机/LC。 v0.19：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值不变。 v0.20：Angel 新技能「跳帮」（2AP/0CP/射程1；目标舰累计 Angel 近战 HP 伤害 ≥ 最大 HP×1/4）；本局无舰；无机器人。 v0.21：本局无航母/圣骑/机器人变化（保留 v20）；Angel 跳帮/步兵 cap5 等保留。 v0.22：本局无航母/圣骑变化（保留 v21）。 v0.23：本局无航母/圣骑/Apex 普通变化（保留 v22）。 v0.24：本局无航母/编成变化（保留 v23）。 v0.25：本局无轨道；其余保留 v24。",
      "brief": {
        "concord": "守住中央信标，或击杀天使之羽。步兵班 5 格、重武器班 2 格真实跨格，一 hex 只容一个单位——别把路堵死；让步兵进入废墟与建筑获得掩体，重武器班与步兵班集中火力，并尽量从不同方向夹击（交叉火力会让她的闪避下降）；若她升空，重武器班的高射机枪与高射炮能造成可观伤害（高射炮是纯对空重火力，不会被刀劈）；**指挥车是你唯一的战术指挥节点：失去它战术命中 −10**，务必护住；必要时用指挥车的联合火力网补刀。 v0.7：AP 2（精英 3）（走+打更从容）；射程×2、紧贴即可近战（按最近格）；友军可穿越、空中/地面可同格；本局无坦克/导弹。 v0.8：AP 2；转向不耗 AP 但本次激活命中 −15；本局无炮车/歼击舰；烟雾只减激光 75%，不再完全挡住激光。 v0.9：本局无舰船，天使拿不到舰骸标记、陨星不可用；其他不变。 v0.10：Angel 变为 HP15/盾35（总50，护盾为主）——破盾后本体更脆；你的脉冲步枪 3×10 多段（每段单独掷命中/扣甲）；击杀 Angel +1VP（最大战果）。 v0.11：帝国增至 6 单位（+1 步枪班）——铺开战线；Angel 会来断点（2AP/0CP，站到信标 3 格内 → +3VP 且信标受损（仍可占领、收益降低））——务必在信标附近拦截/击杀她，或至少让她无法靠近；占点 VP 仍是你主要来源。 v0.12：Angel 断点需站到信标旁（3AP/1格/+2VP）；她能钻进你的步枪班/重武器班同格——同格时她闪避×0.4，但你的步兵打她有 25% 自伤，其他友军远程有 40% 误伤；地图 25×18、射程×1.25。 v0.13：移动不耗 AP（每激活 1 次；AP 用尽未移动仍可移动）；断点后信标受损仍可占（收益降低）；本局无轨道设施。 v0.14：Angel 近战35必中、有AP无限用、可委以重任（3CP/0AP/每次一次/+2AP）；你的步枪班/重武器班单次直接伤害上限12、受伤后火力下降；Angel 分域（空中闪65/移16）。 v0.15：步枪班 HP14、重武器班 HP12——Angel 近战一刀（上限12−甲1=11）杀不死，第二刀才死；本局无 LC/战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：你的步枪班 HP10、重武器班 HP8、单次直接伤害 cap5（Armor1：5−1=4；Angel 近战要三刀/两刀才清一队）。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：Angel 可跳帮（2AP/0CP/射程1；目标舰累计 Angel 近战 HP 伤害 ≥ 最大HP×1/4；本局无舰）。 v0.21：圣骑/航母/机器人为本轮调参，本局无变化；保留 v20。 v0.22：本局无航母/圣骑变化；保留 v21。 v0.23：本局无航母/圣骑/Apex 变化；保留 v22。 v0.24：本局无航母/编成变化；保留 v23。 v0.25：本局无轨道；其余保留 v24。",
        "apex": "抢在帝国合围前占住中央信标并守到第 4 轮结束；你只占 1 格，帝国步兵班 5 格、重武器班 2 格会堵路——利用废墟与密林接近，**优先击杀指挥车（帝国失去战术节点后命中 −10）**与脆弱的步枪班，不要在开阔地停留；被多方向夹击会累积交叉火力闪避惩罚；升空会被重武器班的高射机枪/高射炮盯上（高射炮是纯对空重火力，刀劈导弹挡不住），留在掩体里更安全。你没有指挥链/旗舰顾虑。 v0.7：AP 2（精英 3）；射程/近战按 footprint 最近格；你升空后可与地面单位同格（同层仍不叠），地面可穿过你；导弹增强但本局无导弹。 v0.8：AP 3（天使精英）；转向 0 AP 但本次激活命中 −15；本局无普通合成人/舰骸。 v0.9：本局无舰船→无舰骸标记、陨星不可用；Angel orbitPower 2/deepStrike 在本局无舰可打、无增援可落。 v0.10：你 HP15/盾35（总50）——护盾厚但本体更脆；击杀帝国指挥车 +1VP、清空战术层 +2VP；占点 VP 不变。 v0.11：帝国 6 单位（+1 步枪班）——兵更多，别硬冲；你可用「断点破坏」（2AP/0CP，信标 3 格内）亲手毁掉信标：立刻 +3VP 且信标受损（仍可占领、收益降低）（仍可占领但收益降低）；比占 1 分点更值；每据点一次。 v0.12：断点 3AP/射程1/+2VP（站到信标旁；信标受损（仍可占领、收益降低））；你可钻进帝国步枪班/重武器班同格（她闪避×0.4，但敌步兵打你 25% 自伤、其他远程 40% 误伤）；地图 25×18、射程×1.25。 v0.13：移动不耗 AP/开火分离；断点后信标受损仍可占（收益降低）；本局无轨道设施。 v0.14：Angel 近战35必中、有AP无限用；可委以重任（3CP/0AP/整局一次/+2AP）；你分域：地面闪55/移14、空中闪65/移16、太空闪75/移18。 v0.15：帝国步兵 HP 提高（步枪14/重武器12），单次上限12仍在——一刀杀不死，第二刀才死；本局无 LC/战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：帝国步兵单次直接伤害上限 5；步枪 HP10、重武器 HP8（Armor1：5−1=4；三刀/两刀才死）——清杂兵更耗刀但更稳。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：Angel 可跳帮（2AP/0CP/射程1；目标舰累计 Angel 近战 HP 伤害 ≥ 最大HP×1/4；本局无舰）。 v0.21：本局无航母/圣骑变化；保留 v20。 v0.22：本局无航母/圣骑变化；保留 v21。 v0.23：本局无变化；保留 v22。 v0.24：本局无航母/编成变化；保留 v23。 v0.25：本局无轨道；其余保留 v24。"
      },
      "campaign": {
        "maxRounds": 6,
        "vpToWin": 4,
        "startCP": {
          "concord": 1,
          "apex": 1
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced"
        }
      },
      "reserves": {
        "concord": [],
        "apex": []
      },
      "arenas": {
        "tactical": {
          "type": "tactical",
          "name": "残垣前哨",
          "width": 25,
          "height": 18,
          "map": [
            ".....ffff.......r........",
            "..............rr.........",
            "..............rr.........",
            "..............r..........",
            ".........................",
            ".....fff.................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".........................",
            ".....................wwww",
            ".....................wwww",
            "...........rrr......wwwww"
          ],
          "initiative": "apex",
          "objectives": [
            {
              "id": "beacon",
              "name": "中央信标",
              "x": 11,
              "y": 9,
              "vp": 1
            }
          ],
          "units": [
            {
              "type": "concord_cmd",
              "x": 21,
              "y": 5,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 19,
              "y": 3,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 19,
              "y": 9,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 19,
              "y": 13,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 16,
              "y": 5,
              "facing": 3
            },
            {
              "type": "apex_vanguard",
              "x": 4,
              "y": 9,
              "facing": 0
            },
            {
              "type": "concord_rifle",
              "x": 21,
              "y": 11,
              "facing": 3
            }
          ],
          "entry": {
            "concord": [
              [
                23,
                8
              ],
              [
                23,
                3
              ],
              [
                23,
                12
              ]
            ],
            "apex": [
              [
                1,
                3
              ],
              [
                1,
                8
              ],
              [
                1,
                14
              ]
            ]
          }
        }
      }
    },
    {
      "id": "tactical",
      "name": "战术 · 铁砧与星火",
      "tagline": "两名合成人，对上一整个帝国合成营的钢铁防线。",
      "mode": "tactical",
      "difficulty": "进阶",
      "desc": "30×20 的混合地形：左侧密林与废墟、右侧建筑与水域、中央信标周围是弹坑与高地。高萌联合体方为天使之羽 + 星术士；黑棱帝国方 21 个单位（5 个步枪班、1 辆激光战车、3 个重武器班、2 辆坦克、1 个机甲、1 门自行火炮、1 辆防空车、1 辆指挥车、1 组无人机、1 架炮艇、1 辆天使歼击炮车、1 辆陆行巡洋舰）。中央信标 2 分，两侧前哨各 1 分，9 分或 8 轮定胜负；双方各有预备队（黑棱帝国 3、高萌联合体 2）从地图左右边缘入场。 v0.5：坦克 7 格、机甲/火炮/防空/激光/指挥/护卫 6 格、炮艇 4 格、步兵班 5 格；一 hex 一单位；从不同方向夹击可触发交叉火力闪避惩罚。 v0.6：指挥车是帝国战术层唯一指挥节点——失去它，战术命中 −10；联合体没有指挥链（本局无旗舰）。 v0.7：AP 2（精英 3）；射程×2、近战按最近格；坦克移动后炮塔自动朝向；导弹增强（反装甲 24 / 防空 32 / 格斗 24）；友军穿越、空中/地面叠放；战略火力支援仅限战区层（本局无战区，不能用）。 v0.8：AP 2（天使/圣骑/统领保 3）；普通合成人弱化（铁壁/星术士/统领 HP/盾/闪全面低于天使，无灵能只留烟雾）并增员（1 天使 + 3 普通）；帝国 +1 天使歼击炮车（22/75 专打天使，过载/透支）；烟雾激光 −75%；交叉火力 8/16/24 + 交叉压制 1/2/3；天使陨星之手 2 AP/0 CP/anyGround/需舰骸标记。 v0.9：本局无舰船→无舰骸标记/陨星不可用；普通/Angel 数值保留用户 v8 自定义（Angel 25/25/甲3/闪55/移14/AP3；普通 10 HP；炮车 AK 20/65；天使歼击炮等）；所有战舰坠舰规则本局不触发。 v0.10：Angel 15/盾35（总50<护卫60/巡洋85）；普通加强（18/14/16 HP、闪30/38/34、肩炮12/70·3发、星火12/75·4发、裂空11/75·3发）；速射多段（脉冲步枪3×10、高射机枪5×2、速射高炮5×3、机炮5×2、脉冲机炮5×2、蜂群2×2、同轴3×2、自卫2×2）；VP：帝国杀Angel+1VP、杀普通+1CP；Apex杀指挥+1VP、清空战术层+2VP。 v0.11：帝国 +2 步枪班 +1 坦克 +1 重武器班（14→18）+1 陆行巡洋舰（→19）；联合体体量不变（1 Angel + 3 普通，含 1 炮车）；Angel「断点破坏」（2 AP/0 CP；当前战场 ≤3 格一个未破坏据点 → +3 VP 且据点受损（仍可占领、收益降低）；每据点一次）；Apex 靠断点/清层/斩首拿 VP，帝国靠占点与杀 Angel；占点 VP 不变。 v0.12：地图 38×25；断点 3 AP/射程1/+2VP；双方远程 range×1.25（如主炮 15、脉冲步枪 10、重主炮 15）；Angel/普通可钻入步枪班/重武器班同格（同格闪避×0.4、自伤25%/误伤40%）；帝国 +1 陆行巡洋舰（HP60/盾20/甲4/AP4/12格/永警戒/4 武器，天使歼击炮25/70等）→ 19 单位；教学不加。 v0.13：移动不耗 AP、移动/开火 AP 分离；轨道齐射命中 Angel +1CP（本局无轨道齐射）；断点后据点受损仍可占（收益降低）；本局无轨道设施（设施只在 linked 战区，因 theater 单想定无轨道层）。 v0.14：Angel 分域/近战35必中/有AP无限用/委以重任（3CP/0AP/每次一次/+2AP）；步兵（步枪班/重武器班）单次直接伤害上限12、受伤后火力下降；本局无战舰/LC（LC 在战区）。 v0.15：步枪班 HP14/重武器班 HP12（单次上限12不变；两刀才死；火力因子）；本局无 LC/战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；本局无舰；数值不变。 v0.17：cap 12→5；步枪 HP10、重武器 HP8（5−1=4；三刀/两刀）；火力因子仍触发；本局无太空战机/LC。 v0.19：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值不变。 v0.20：Apex +3 突击机器人（→7 个 Apex；HP6/盾0/甲0/闪20/移5/AP2/1格；robot:true；机器人群 2×4=8 r8 55% sup2 ap1；无技能/无护盾/不产残骸；screen/crossfire）；Angel「跳帮」；本局无舰。 v0.21：+2 拟造圣骑（move10/分域10·12·14；围猎光环/圣裁光矛/圣盾重锤保留）→ 帝国 21 个单位；机器人 HP8/机器人群 2×5=10/命中60（数量不变；Apex 仍 7）。 v0.22：圣骑 2→1 台 @(28,12)（删 @30,12）→ 帝国 21 个单位；机器人/其余保留。 v0.23：圣骑回 2 台 @(28,12)/(30,12)（帝国 21）；Apex +1 普通 `apex_mage` @(5,12)（Apex 8）；其余保留。 v0.24：航母 hangar 2→1（仅此项）；本局无航母；编成/其余 v23 保留。 v0.25：本局无轨道；其余保留 v24。",
      "brief": {
        "concord": "守住帝国前哨与中央信标。大单位真实跨格（坦克 7 格、机甲/火炮/防空/激光/指挥车 6 格），展开时留出 footprint 空间，别自己堵住阵型；先让无人机与火炮逼出合成人的掩体，再用坦克与重武器班补射，并尽量从不同方向夹击（交叉火力会降低她的闪避）；天使升空时，防空车的高炮/导弹、炮艇机炮、重武器班的高射机枪/高射炮可集火她（高射炮/高炮/机炮/高射机枪都是非导弹，她刀劈不了；只有导弹会被刀劈）；**指挥车是战术层唯一指挥节点：失去它战术命中 −10**，别让它被切入；注意别让星术士的裂穹震与合成人的星跃切掉指挥车和火炮。 v0.7：AP 2（精英 3）；射程×2；坦克移动后炮塔自动瞄准最优目标；导弹大幅增强（反装甲 24、防空 32、格斗 24）；友军可穿越、空中/地面可同格；战略火力支援仅限战区层（本局不能用）。 v0.8：AP 2（精英 3）；转向 0 AP 但命中 −15；普通合成人已弱化且只有烟雾（无星跃/回响/裂穹震/陨星）；新增炮车「天使歼击炮车」：用天使歼击炮打天使（过载/透支，AP−2/闪避减半），优先集火她；烟雾只减激光 75%；交叉火力可叠交叉压制（8/16/24）。 v0.9：本局无舰船→陨星不可用；数值保留用户 v8 自定义（天使 25/25/甲3/闪55/移14；普通仅 10 HP 但盾甲更厚；炮车 AK 20/65、自卫机枪射程2）。 v0.10：Angel 15/盾35（总50）——用多段速射磨盾/破盾后集火；普通合成人加强（HP18/14/16、高闪避、强武器但弹药有限：肩炮3发/星火4发/裂空3发）——别让其近身；脉冲步枪 3×10、高射机枪 5×2、速射高炮 5×3、机炮/脉冲机炮 5×2；杀 Angel +1VP，杀普通 +1CP。 v0.11：帝国增至 18 单位（+2 步枪班+1 坦克+1 重武器班）——铺开战线、守好信标/前哨（Angel 会来断点：2AP/0CP，3 格内 → +3VP 且该据点受损（仍可占领、收益降低））；别让她靠近 2 分信标；占点仍是主要 VP 来源。 v0.12：地图 38×25、远程射程×1.25；断点 3AP/1格/+2VP（守好信标/前哨，别让 Angel 贴到 1 格）；Angel/普通会钻进步枪班/重武器班同格（她闪避×0.4；你的步兵打她 25% 自伤、其他远程 40% 误伤；用非步兵/远程围杀）；帝国 +1 陆行巡洋舰（60/20/甲4/AP4/12格、永警戒、4 武器含天使歼击炮 25/70）→19 单位。 v0.13：移动不耗 AP、移动后仍可开火；断点后据点受损仍可占（收益 1 或 2）；本局无轨道设施；轨道齐射 +CP 不适用。 v0.14：Angel 近战35必中/有AP无限用/委以重任；你的步枪班/重武器班单次直接伤害上限12、受伤后火力下降（别指望单发秒她；用分散/掩体/多单位）；Angel 分域（空中65/移16）。 v0.15：步枪班 HP14、重武器班 HP12——现在两刀才死（单次上限12−甲1=11 后剩3/1）；本局无 LC/战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：步兵 cap5、HP10/8（5−1=4；三刀/两刀），Angel 近战清队更慢；本局无太空战机/LC。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：Apex +3 突击机器人（→7；HP6/盾0/甲0/闪20/移5/AP2/1格；2×4=8 r8 55% sup2；screen/crossfire；不产残骸）；Angel 跳帮（本局无舰）。 v0.21：帝国 +2 拟造圣骑（移10/分域10·12·14；围猎光环）→ 21 单位；Apex 机器人 HP8/2×5=10/60（数量不变，仍 7）。 v0.22：圣骑 2→1 台（@28,12）→ 帝国 21 单位；其余不变。 v0.23：帝国圣骑回 2 台（@28,12/@30,12）→ 21 单位；Apex +1 法师 @(5,12)（Apex 8）；机器人不变。 v0.24：仅航母 hangar 2→1；本局无航母；编成/其余保留。 v0.25：本局无轨道；其余保留 v24。",
        "apex": "利用左侧密林接近，抢下中央信标并从侧翼吃掉落单的步兵班与指挥车。**优先斩首指挥车：帝国失去战术节点后命中 −10**；星术士负责远程点杀火炮与无人机；不要同时暴露在坦克主炮与炮艇火箭巢之下，也别被多方向夹击（交叉火力会累积闪避惩罚）；升空会吃防空车与炮艇机炮，落地后导弹直击会被刀劈，但普通火力仍按掩体结算。你没有指挥链/旗舰顾虑（本局无旗舰）。 v0.7：AP 2（精英 3）；格斗弹 24；帝国坦克移动后炮塔会自动转向你（注意侧后/掩体）；空中/地面可同格，近战按最近格。 v0.8：AP 2（天使 3）；普通合成人（铁壁/星术士/统领）已弱化、无灵能只留烟雾；新增 1 辆天使歼击炮车专打你的天使（过载/透支）——优先击毁它；交叉火力 8/16/24 + 交叉压制 1/2/3；你的天使可用陨星之手（2AP/0CP/anyGround，需附近任意舰船（含炮船）被毁的舰骸标记；本局无敌方舰船→本局不可用）。 v0.9：本局无舰船→无舰骸标记/陨星不可用；你的天使保留用户自定义（25/25/甲3/闪55/移14/AP3；近战25/95、飞刃15/75、一次性导弹巢18/65）；普通合成人 10 HP 但盾/甲更厚；deepStrike 无跨层可落。 v0.10：你 HP15/盾35（总50，护盾为主，本体更脆）；普通同伴加强（HP18/14/16、高闪避、肩炮12/70·3发、星火12/75·4发、裂空11/75·3发）——但仍全弱于你；击杀帝国指挥车 +1VP、清空战术层 +2VP；帝国杀你 +1VP。 v0.11：帝国 18 单位（大兵团、多坦克/重武器）——硬冲更难；用「断点破坏」（2AP/0CP，当前战场 3 格内未破坏据点）毁掉帝国据点：立刻 +3VP、该据点仍可占领但收益降低（尤其 2 分信标）；仍可靠清层/斩首/击杀拿 VP；普通同伴加强但别浪费。 v0.12：地图 38×25、远程射程×1.25；断点 3AP/射程1/+2VP（先杀到信标旁）；你可钻进帝国步枪班/重武器班同格（同格闪避×0.4；敌步兵打你 25% 自伤、其他远程 40% 误伤）；帝国 +1 陆行巡洋舰（HP60/盾20/甲4/AP4，天使歼击炮25/70+重主炮15+副炮+近防炮；怕近身/侧后）——优先断它/绕侧。 v0.13：移动不耗 AP/开火分离；断点后据点受损仍可占（收益降低）；本局无轨道设施。 v0.14：Angel 近战35必中、有AP无限用、可委以重任（3CP/+2AP/整局一次）；分域（空中65/移16）；帝国步兵单次伤害上限12、受伤降火力（你清杂兵更亏，优先断点/斩首/清层）。 v0.15：帝国步兵 HP14/12，单次上限12仍在——Angel 近战一刀杀不死（步枪剩3/重武器剩1），两刀才死，清杂兵更亏；本局无 LC/战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：帝国步兵 cap5、HP10/8——Angel 近战三刀/两刀才清一队，清杂兵亏；优先断点/斩首/清层。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：+3 突击机器人（→7；HP6/闪20/移5/AP2；机器人群 2×4=8 r8 55% sup2；可交叉火力/挡路/清杂）；Angel 跳帮（本局无舰）。 v0.21：圣骑移10/分域10·12·14（围猎光环）更会追；帝国 21 单位；你的机器人 HP8/2×5=10/60（数量不变；Apex 8）。 v0.22：帝国圣骑 2→1 台（@28,12）→ 21 单位；Apex 8、机器人不变。 v0.23：Apex +1 法师 @(5,12)（Apex 8）；帝国圣骑 2 台（21 单位）；其余不变。 v0.24：仅航母 hangar 2→1；本局无航母；编成/其余保留。 v0.25：本局无轨道；其余保留 v24。"
      },
      "campaign": {
        "maxRounds": 8,
        "vpToWin": 9,
        "startCP": {
          "concord": 2,
          "apex": 2
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced"
        }
      },
      "reserves": {
        "concord": [
          "concord_rifle",
          "concord_heavy",
          "concord_tank"
        ],
        "apex": [
          "apex_vanguard",
          "apex_mage"
        ]
      },
      "arenas": {
        "tactical": {
          "type": "tactical",
          "name": "铁砧高地",
          "width": 38,
          "height": 25,
          "map": [
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            "....fffff......r......................",
            "..........ff....rf....ff....ff........",
            "..........ff....ff....ffr...rf........",
            "..........ff....rf....f...............",
            "........ffrrrfrfrrffffrf.rrff.........",
            "........frrffrfrrrffrff..rfr..........",
            "..........rf....ff...fr.....fr........",
            "..........rf....rf....f.....rf........",
            "..........rf....rr....fr..............",
            "..........rf....ff.....f....ff........",
            "........rfrrrfrrffrfffrff..frf........",
            "........ffrrffffrfffrfrr...f..........",
            "..........ff....rf....fr....ff........",
            "..........rr....fr....rr.....r........",
            "..........ff....ff....r......f........",
            "..........fr....rr....f.b....f........",
            "......................................",
            "....w.................................",
            "....ww................................",
            "....wwwww.......rrrr..................",
            "....wwwww.......rrrr.................."
          ],
          "initiative": "apex",
          "objectives": [
            {
              "id": "beacon",
              "name": "中央信标",
              "x": 22,
              "y": 13,
              "vp": 2
            },
            {
              "id": "outpost",
              "name": "帝国前哨",
              "x": 31,
              "y": 6,
              "vp": 1
            },
            {
              "id": "rift",
              "name": "高萌裂隙",
              "x": 6,
              "y": 20,
              "vp": 1
            }
          ],
          "units": [
            {
              "type": "concord_tank",
              "x": 34,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_mech",
              "x": 33,
              "y": 9,
              "facing": 3
            },
            {
              "type": "concord_artillery",
              "x": 33,
              "y": 20,
              "facing": 3
            },
            {
              "type": "concord_aa",
              "x": 27,
              "y": 20,
              "facing": 3
            },
            {
              "type": "concord_cmd",
              "x": 25,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_laser",
              "x": 33,
              "y": 4,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 27,
              "y": 3,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 29,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 23,
              "y": 19,
              "facing": 3
            },
            {
              "type": "concord_gunship",
              "x": 23,
              "y": 21,
              "facing": 3,
              "altitude": 2
            },
            {
              "type": "concord_heavy",
              "x": 34,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 34,
              "y": 1,
              "facing": 3
            },
            {
              "type": "apex_vanguard",
              "x": 6,
              "y": 13,
              "facing": 0
            },
            {
              "type": "apex_mage",
              "x": 4,
              "y": 15,
              "facing": 0
            },
            {
              "type": "concord_drone",
              "x": 27,
              "y": 11,
              "facing": 3,
              "altitude": 2
            },
            {
              "type": "apex_bulwark",
              "x": 5,
              "y": 14,
              "facing": 0
            },
            {
              "type": "apex_commander",
              "x": 4,
              "y": 10,
              "facing": 0
            },
            {
              "type": "concord_angel_hunter_ground",
              "x": 29,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 24,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 28,
              "y": 18,
              "facing": 3
            },
            {
              "type": "concord_tank",
              "x": 31,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 24,
              "y": 13,
              "facing": 3
            },
            {
              "type": "concord_landcruiser",
              "x": 23,
              "y": 10,
              "facing": 3
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 3,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 17,
              "facing": 0
            },
            {
              "type": "concord_paladin",
              "x": 28,
              "y": 12,
              "facing": 3
            },
            {
              "type": "concord_paladin",
              "x": 30,
              "y": 12,
              "facing": 3
            },
            {
              "type": "apex_mage",
              "x": 5,
              "y": 12,
              "facing": 3
            },
            {
              "type": "apex_scout_robot",
              "x": 8,
              "y": 11,
              "facing": 0
            },
            {
              "type": "apex_wraith",
              "x": 7,
              "y": 13,
              "facing": 0,
              "altitude": 2
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 24,
              "facing": 0
            }
          ],
          "entry": {
            "concord": [
              [
                36,
                11
              ],
              [
                36,
                21
              ],
              [
                36,
                5
              ],
              [
                36,
                19
              ],
              [
                36,
                20
              ]
            ],
            "apex": [
              [
                1,
                6
              ],
              [
                1,
                13
              ],
              [
                1,
                19
              ],
              [
                1,
                11
              ]
            ]
          }
        }
      }
    },
    {
      "id": "theater",
      "name": "战区 · 穹顶下的会战",
      "tagline": "三名合成人，迎战帝国二十二个单位的加强集群。",
      "mode": "theater",
      "difficulty": "硬核",
      "desc": "36×24 的大战场：左翼是密林与废墟，右翼是建筑、水域与高地，中央偏上有一座星门。高萌联合体方 3 人（天使之羽、铁壁守卫、统领），黑棱帝国方 31 个单位。中央指挥枢纽、星门、高萌裂隙各 1 分，10 分或 8 轮定胜负；双方各有预备队（黑棱帝国 3、高萌联合体 2）从东西边缘入场。这里检验的是纵深、增援通道与多线分配。 v0.5：大单位真实跨格（坦克/巡洋 7 格、机甲/火炮/防空/激光/指挥/护卫 6 格、步兵班 5 格）；一 hex 一单位；交叉火力与轨道齐射无差别让阵型更关键。 v0.6：指挥车是帝国战区层唯一指挥节点——失去它，战区命中 −10 并连带战术 −5（叠加）；联合体没有指挥链（本局无旗舰）。 v0.7：AP 2（精英 3）；射程×2、导弹增强（反装甲 24 / 防空 32 / 格斗 24）、移动×1.5；坦克移动后炮塔自动朝向；友军穿越、空中/地面叠放；炮兵/重武器班可用「战略火力支援」（1 AP+1 CP，半径 2，14/8/4，无差别，仅战区层使用；本局可打战区，linked 可支援战术层）；不做完整部队编制（v0.8）。 v0.8：AP 2（天使/圣骑/统领保 3）；普通合成人弱化并增员（1 天使 + 3 普通：铁壁/统领/星术士）；帝国 +2 天使歼击炮车；烟雾激光 −75%；交叉火力 8/16/24 + 交叉压制 1/2/3；天使陨星之手 2 AP/0 CP/anyGround/需舰骸标记（本局无敌方舰船→不可用）。 v0.9：本局无舰船→无舰骸标记/陨星不可用；数值保留用户 v8 自定义（Angel 25/25/甲3/闪55/移14/AP3；普通 10 HP；炮车 AK 20/65 与 25/70 等）；所有战舰坠舰规则本局不触发。 v0.10：Angel 15/盾35（总50<护卫60/巡洋85）；普通加强（18/14/16 HP、闪30/38/34、肩炮12/70·3发、星火12/75·4发、裂空11/75·3发）；速射多段（脉冲步枪3×10、高射机枪5×2、速射高炮5×3、机炮5×2、脉冲机炮5×2、蜂群2×2、同轴3×2、自卫2×2、火箭巢4×2）；VP：帝国杀Angel+1VP、杀普通+1CP；Apex杀指挥+1VP、清空战区+2VP。 v0.11：帝国 +2 步枪班 +1 坦克 +1 防空车（24→28）+1 陆行巡洋舰（→29）；联合体体量不变（1 Angel + 3 普通）；Angel「断点破坏」（2 AP/0 CP；当前战场 ≤3 格一个未破坏据点 → +3 VP 且据点受损（仍可占领、收益降低）；每据点一次）；Apex 靠断点/清层/斩首拿 VP；占点 VP 不变。 v0.12：地图 45×30；断点 3 AP/射程1/+2VP；远程射程×1.25；Angel/普通可钻入步兵同格（闪避×0.4/自伤25%/误伤40%）；帝国 +1 陆行巡洋舰 → 29 单位；联合体不变。 v0.13：移动不耗 AP/开火分离；断点后据点受损、仍可占（收益降低）；本局无轨道防御设施（无 orbit 层，避免废单位）；轨道齐射命中 Angel 的 +1CP 不适用（无轨道）。 v0.14：Angel 分域/近战35必中/对舰无视护盾/有AP无限用/委以重任；LC 广域护盾 40/40/半径3（范围外远程直击全额吸盾、不计规避护甲命中；近战/范围/技能不受）；步兵单次上限12+火力下降；本局无战舰。 v0.15：步兵 HP14/12；陆行巡洋舰 HP70/盾25（wideShield 40/半径3 不变）；本局无战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；本局无舰；数值不变。 v0.17：步兵 cap5、HP10/8（三刀/两刀）；LC 70/25、wideShield 40/半径3 不变；本局无太空战机。 v0.19：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值不变。 v0.20：Apex +4 突击机器人（→8 个 Apex；HP6/闪20/移5/AP2；2×4=8 r8 55% sup2；robot/screen/crossfire）；Angel「跳帮」；本局无舰。 v0.21：+2 拟造圣骑（move10/分域10·12·14）→ 帝国 31 个单位；机器人 HP8/2×5=10/60%（Apex 9）。 v0.22：圣骑 2→1 台 @(32,14)（删 @33,13）→ 帝国 31 个单位；其余保留。 v0.23：圣骑回 2 台 @(32,14)/(33,13)（帝国 31）；Apex +1 普通 `apex_mage` @(6,15)（Apex 9）；其余保留。 v0.24：航母 hangar 2→1（仅此项）；本局无航母；编成/其余 v23 保留。 v0.25：本局无轨道；其余保留 v24。",
      "brief": {
        "concord": "用 22 个单位的纵深把合成人拖进消耗：前沿用步兵与装甲顶住，火炮与轨道外的全部火力集中压制，守住指挥枢纽与星门。大单位（坦克 7 格、机甲/火炮/防空/激光/指挥 6 格）注意 footprint 与通道，别把增援入口堵死；从不同方向夹击能累积交叉火力闪避惩罚。**指挥车是战区层唯一指挥节点：失去它战区命中 −10、并连带战术 −5**，务必护住。天使升空时，防空车、空天战机与重武器班的高射机枪/高射炮可集火她（高射炮/高炮/机炮/高射机枪都是非导弹，她刀劈不了；只有导弹会被刀劈）；别让 3 名合成人同时冲进同一段战线。 v0.7：AP 2（精英 3）；射程×2/导弹增强；坦克炮塔自动朝向；炮兵与重武器班可用「战略火力支援」（1 AP+1 CP，半径2，14/8/4，无差别，仅战区层；本局打战区，linked 可支援战术层）；友军穿越、空地可叠。 v0.8：AP 2（精英 3）；普通合成人弱化（无星跃/回响/裂穹震，只有烟雾）且增至 3 名；新增 2 辆天使歼击炮车（专打天使，过载/透支）；烟雾只减激光 75%；交叉火力 8/16/24 + 交叉压制。 v0.9：本局无舰船→陨星不可用；数值保留用户 v8 自定义（天使 25/25/甲3/闪55/移14；普通 10 HP 但盾/甲更厚；炮车 AK 20/65、自卫机枪射程2）。 v0.10：Angel 15/盾35；用多段速射磨盾/破盾，破盾后本体更脆；普通加强（18/14/16 HP、高闪避、强武器但弹量有限）——大兵团配合掩体/集火才能牵制；杀 Angel +1VP、杀普通 +1CP；注意 Apex 杀指挥 +1VP/清空战区 +2VP。 v0.11：帝国增至 28 单位（+2 步枪班+1 坦克+1 防空车）——大兵团展开；Angel 会深入断点（3 格内、2AP/0CP、+3VP 且据点受损（仍可占领、收益降低））——重点守住 2 分指挥枢纽/星门，别让她靠近；占点仍是主要 VP。 v0.12：地图 45×30、远程射程×1.25；断点 3AP/1格/+2VP；Angel/普通会钻步兵同格（闪避×0.4；步兵打她 25% 自伤、其他远程 40% 误伤）；帝国 +1 陆行巡洋舰 →29 单位（60/20/甲4/AP4/永警戒/天使歼击炮25/70）。 v0.13：移动不耗 AP/开火分离；断点后据点受损仍可占（收益降低）；本局无轨道设施（设施只在 linked 战区）；无轨道齐射 +CP。 v0.14：Angel 分域/近战35必中/委以重任；LC 广域护盾40/40/半径3——从半径外远程打范围内目标会先被全额吸盾（不计规避/护甲/命中），需进半径内或用近战/范围/技能；步兵单次上限12+受伤降火力。 v0.15：步兵14/12；陆行巡洋舰 HP70/盾25（wideShield 40/半径3 不变）——更耐打；本局无战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：步兵 cap5、HP10/8（三刀/两刀）；LC 70/25、wideShield 40/半径3 不变。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：Apex +4 突击机器人（→8；HP6/闪20/移5/AP2；2×4=8 r8 55% sup2；screen/crossfire）；Angel 跳帮（本局无舰）。 v0.21：帝国 +2 圣骑（移10/分域10·12·14）→ 31 单位；Apex 机器人 HP8/2×5=10/60（Apex 9）。 v0.22：圣骑 2→1 台（@32,14）→ 帝国 31 单位；其余不变。 v0.23：帝国圣骑回 2 台 → 31 单位；Apex +1 法师 @(6,15)（Apex 9）；其余不变。 v0.24：仅航母 hangar 2→1；本局无航母；编成/其余保留。 v0.25：本局无轨道；其余保留 v24。",
        "apex": "不要正面硬冲 22 个单位的火网。利用密林与建筑掩护接近，**优先吃掉指挥车（帝国失去战区节点后战区 −10、战术 −5）**、火炮、防空车，再回头占据点；铁壁负责堵线，统领与天使之羽负责斩首；别被多方向夹击（交叉火力会累积闪避惩罚）；升空会吃专业防空，落地则要躲开集火。你没有指挥链/旗舰顾虑（本局无旗舰）。 v0.7：AP 2（精英 3）；格斗弹 24；帝国坦克移动后炮塔自动转向；帝国炮兵/重武器班可从战区发动「战略火力支援」（14/8/4 无差别，半径2）——别在战区扎堆；空地可同格、近战按最近格。 v0.8：AP 2（天使 3）；普通合成人（铁壁/统领/星术士）已弱化、无灵能只留烟雾，但数量多；帝国 2 辆天使歼击炮车专打天使（过载/透支，AP−2/闪避减半）——优先击毁；交叉火力 8/16/24 + 交叉压制 1/2/3；本局无舰骸标记。 v0.9：本局无舰船→无舰骸标记/陨星不可用；你的天使保留用户自定义（25/25/甲3/闪55/移14/AP3；近战25/95、飞刃15/75、一次性导弹巢18/65）；普通合成人 10 HP；deepStrike 无跨层可落。 v0.10：你 HP15/盾35；普通同伴加强（18/14/16 HP、高闪避、强武器+弹药）——但仍远弱于你；击杀帝国指挥 +1VP、清空战区 +2VP、占点 VP 不变；帝国杀你 +1VP。 v0.11：帝国 28 单位（大兵团；坦克/防空车更多）——别正面硬冲；用「断点破坏」在 3 格内毁掉帝国据点（+3VP、该点受损（仍可占领、收益降低），尤其 2 分枢纽/星门），配合清层/斩首/击杀拿 VP；普通同伴加强但仍是小体量，靠机动/掩体/烟雾。 v0.12：地图 45×30、远程射程×1.25；断点 3AP/射程1/+2VP；你可钻帝国步兵同格（闪避×0.4；自伤/误伤风险）；帝国 +1 陆行巡洋舰（HP60/盾20/甲4/AP4、4 武器；怕近身）——可断点/绕侧/集火。 v0.13：移动不耗 AP/开火分离；断点后据点受损仍可占（收益降低）；本局无轨道设施。 v0.14：Angel 近战35必中/有AP无限用/委以重任；分域（空中65/移16、太空75/移18）；LC 广域护盾——杀进半径内或先用近战/范围；步兵单次上限12、受伤降火力（清杂兵亏）。 v0.15：步兵14/12、LC 70/25（wideShield 仍40/半径3）；本局无战舰。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：步兵 cap5、HP10/8；LC 70/25、wideShield 40/半径3；本局无太空战机。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.20：+4 突击机器人（→8；HP6/闪20/移5/AP2；2×4=8 r8 55% sup2；屏幕/交叉火力）；Angel 跳帮（本局无舰）。 v0.21：圣骑移10/分域10·12·14；帝国 31 单位；机器人 HP8/2×5=10/60（Apex 9 不变）。 v0.22：帝国圣骑 2→1 台 → 31 单位；Apex 9 不变。 v0.23：Apex +1 法师 @(6,15)（Apex 9）；帝国圣骑 2 台 → 31 单位；其余不变。 v0.24：仅航母 hangar 2→1；本局无航母；编成/其余保留。 v0.25：本局无轨道；其余保留 v24。"
      },
      "campaign": {
        "maxRounds": 8,
        "vpToWin": 10,
        "startCP": {
          "concord": 2,
          "apex": 2
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced"
        }
      },
      "reserves": {
        "concord": [
          "concord_rifle",
          "concord_tank",
          "concord_heavy"
        ],
        "apex": [
          "apex_vanguard",
          "apex_commander"
        ]
      },
      "arenas": {
        "theater": {
          "type": "theater",
          "name": "穹顶下",
          "width": 45,
          "height": 30,
          "map": [
            "fffffffhhrrrffffrrr.......................bbb",
            ".....ffffrrrrrrr.............................",
            ".....ffffrrrrrrr.............................",
            ".....ffffrrrrrrr.............................",
            ".............................................",
            ".............................................",
            "...........fr....fr....ff....................",
            "...........ff....fr............f...r.........",
            "...........rr....rf.f..f...f.rr...fr.........",
            "...........ff....rf...r......fr...f..........",
            ".........rrfrrffffrfffr..f.rfrfff.f..........",
            ".........frffrfrrfrfff............f..........",
            "...........ff....rr.......f.......ff.........",
            "...........fr....fr....ff..........f.........",
            "...........rr....fr....ff....ff...fr.........",
            "............f....ff....rr....ff...f..........",
            ".........fffrffrrffffffrrf..ffffrrff.........",
            ".........frrrffrfrrrrrrrrfrr...fff.r.........",
            "...........fr....fr....rf....................",
            "...........rf....rf....f...........r.........",
            "w..........ff....ff....rf....ff...fr.........",
            "w.........fff....ff.f.fff...hff...fr.........",
            "...........ffff..ff....fr.f.......rf.........",
            "...........fff...fr....ff.b........f.........",
            ".............................................",
            ".............................................",
            ".............................................",
            ".............................................",
            ".............................................",
            "................h............................"
          ],
          "initiative": "apex",
          "objectives": [
            {
              "id": "hub",
              "name": "中央指挥枢纽",
              "x": 21,
              "y": 15,
              "vp": 1
            },
            {
              "id": "star_gate",
              "name": "星门",
              "x": 33,
              "y": 23,
              "vp": 1
            },
            {
              "id": "rift",
              "name": "高萌裂隙",
              "x": 11,
              "y": 15,
              "vp": 1
            }
          ],
          "units": [
            {
              "type": "concord_tank",
              "x": 36,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_tank",
              "x": 23,
              "y": 11,
              "facing": 3
            },
            {
              "type": "concord_tank",
              "x": 38,
              "y": 25,
              "facing": 3
            },
            {
              "type": "concord_mech",
              "x": 34,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_mech",
              "x": 29,
              "y": 23,
              "facing": 3
            },
            {
              "type": "concord_artillery",
              "x": 34,
              "y": 26,
              "facing": 3
            },
            {
              "type": "concord_artillery",
              "x": 41,
              "y": 14,
              "facing": 3
            },
            {
              "type": "concord_aa",
              "x": 31,
              "y": 18,
              "facing": 3
            },
            {
              "type": "concord_aa",
              "x": 40,
              "y": 4,
              "facing": 3
            },
            {
              "type": "concord_cmd",
              "x": 25,
              "y": 19,
              "facing": 3
            },
            {
              "type": "concord_laser",
              "x": 26,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 21,
              "y": 3,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 33,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 28,
              "y": 4,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 24,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_gunship",
              "x": 41,
              "y": 21,
              "facing": 3
            },
            {
              "type": "concord_fighter",
              "x": 40,
              "y": 8,
              "facing": 3
            },
            {
              "type": "apex_bulwark",
              "x": 4,
              "y": 18,
              "facing": 0
            },
            {
              "type": "concord_heavy",
              "x": 33,
              "y": 23,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 38,
              "y": 19,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 38,
              "y": 29,
              "facing": 3
            },
            {
              "type": "apex_vanguard",
              "x": 6,
              "y": 11,
              "facing": 0
            },
            {
              "type": "apex_commander",
              "x": 6,
              "y": 19,
              "facing": 0
            },
            {
              "type": "concord_drone",
              "x": 33,
              "y": 0,
              "facing": 3
            },
            {
              "type": "concord_drone",
              "x": 31,
              "y": 11,
              "facing": 3
            },
            {
              "type": "apex_mage",
              "x": 8,
              "y": 14,
              "facing": 0
            },
            {
              "type": "concord_angel_hunter_ground",
              "x": 34,
              "y": 18,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter_ground",
              "x": 38,
              "y": 13,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 26,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 29,
              "y": 18,
              "facing": 3
            },
            {
              "type": "concord_tank",
              "x": 30,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_aa",
              "x": 36,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_landcruiser",
              "x": 27,
              "y": 11,
              "facing": 3
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 3,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 17,
              "y": 17,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 11,
              "y": 21,
              "facing": 0
            },
            {
              "type": "concord_paladin",
              "x": 32,
              "y": 14,
              "facing": 3
            },
            {
              "type": "concord_paladin",
              "x": 33,
              "y": 13,
              "facing": 3
            },
            {
              "type": "apex_mage",
              "x": 6,
              "y": 15,
              "facing": 3
            },
            {
              "type": "apex_scout_robot",
              "x": 8,
              "y": 18,
              "facing": 0
            },
            {
              "type": "apex_support_robot",
              "x": 9,
              "y": 18,
              "facing": 0
            },
            {
              "type": "apex_wraith",
              "x": 5,
              "y": 13,
              "facing": 0,
              "altitude": 2
            },
            {
              "type": "apex_robot",
              "x": 17,
              "y": 25,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 11,
              "y": 29,
              "facing": 0
            }
          ],
          "entry": {
            "concord": [
              [
                43,
                26
              ],
              [
                43,
                6
              ],
              [
                43,
                10
              ],
              [
                43,
                24
              ],
              [
                43,
                25
              ]
            ],
            "apex": [
              [
                1,
                6
              ],
              [
                1,
                11
              ],
              [
                1,
                15
              ],
              [
                1,
                14
              ],
              [
                1,
                26
              ],
              [
                1,
                10
              ]
            ]
          }
        }
      }
    },
    {
      "id": "orbit",
      "name": "轨道 · 深空断锁",
      "tagline": "三艘帝国战舰对上缴获巡洋舰、天使之羽与裂星炮船群：深空之上没有地面，也就没有退路。",
      "mode": "orbit",
      "difficulty": "进阶",
      "desc": "20×12 轨道战场（全图深空），黑棱帝国 4 艘舰（巡洋舰 + 2 护卫舰 + 航空母舰，轨道力 13）对高萌联合体：1 艘缴获巡洋舰 + 天使之羽（space 形态）+ 裂星炮船群（轨道力 4：缴获舰 3、天使 1、炮船 0）。本局没有地面战场，因此所有轨道轰炸/轨道激光技能都会因无目标而不可用；10 分或 8 轮定胜负（占点 VP、击沉全部敌舰、轨道控制皆可左右战局）。星港船坞与引力井各 1 分，深空中继 2 分。高萌没有正规战舰：缴获舰是唯一能轨道齐射、也是唯一会坠舰的高萌舰；炮船每艘只有 1 发 26 伤重雷、击毁也会坠舰产残骸；天使之羽可 0 AP 入轨（+1 轨道力）并反舰。占领『深空中继』的一方通常能滚起雪球，但分兵占点也会让主力被各个击破。 v0.6：巡洋舰是帝国轨道层指挥节点——被击沉则帝国轨道技能禁用并连带战区/战术 −5（轨道节点不可补）；缴获巡洋舰是联合体旗舰——被击沉则联合体全体命中 −8；联合体没有指挥链。 v0.7：AP 2（精英 3）；射程×2、移动×1.5（炮船 6 / 巡洋 3 / 缴获 2）、导弹增强（近程 20 / 格斗 24）；无地面战场/战区，战略支援不可用。 v0.8：AP 2（天使 3；天使歼击舰 1）；帝国 +4 天使歼击舰（HP6/0/0，天使歼击炮 28/80 专打天使 + 近防炮/永警戒）；巡洋舰加天使歼击炮 36/80 与近防炮/永警戒；护卫舰加近防炮/永警戒；炮船 HP4/0/0 一碰就碎；烟雾激光 −75%；天使 4 格内任意舰船（含炮船、敌我皆算）被毁时获得舰骸标记（本局可累计）。 v0.9：**所有战舰（含裂星炮船、缴获舰、歼击舰、巡洋/护卫）被击毁都坠舰并产可用残骸/舰骸标记**——4 格内任何存活天使各得 1 枚（敌我舰皆算、可累计；本局同一战场）；隕星之手升级：目标+周围6格直击 40、距离2 24、距离3 12（半径3、无差别、2AP/0CP/anyGround/1枚标记；比轨道齐射 32 更强）；Angel orbitPower 2、deepStrike（增援/转场可在敌警戒射程外任意落点）。 v0.10：Angel 15/盾35（总50 < 护卫60/巡洋85；缴获44不是正规舰）；所有战舰被毁仍产残骸/标记；VP：帝国杀Angel+1VP、Apex杀指挥（巡洋/指挥车）+1VP、清空轨道层 +3VP；导弹/激光/主炮不拆；本局无速射多段地面武器。 v0.11：帝国不加舰、联合体体量不变（轨道仍正面弱）；Angel「断点破坏」可在当前战场（轨道）破坏 relay 等未破坏据点：2 AP/0 CP、3 格内、+3 VP 且据点受损（仍可占领、收益降低）（每据点一次）；占点/杀 Angel/指挥/清层 VP 保留。 v0.12：地图 25×15；断点 3 AP/射程1/+2VP（Angel 须贴近 relay，仍可断）；远程射程×1.25；陆行巡洋舰不上轨道；轨道 Apex 仍正面弱。 v0.13：轨道据点 VP 提高——dock 2 / well 2 / relay 3；断点后据点受损、仍可占领（effectiveVp=max(1,ceil(vp/2))；如 relay3→2）；战舰=武器平台：巡洋/护卫/歼击舰/缴获/炮船 `ship:true`、全部船武器 apCost0（每激活每武器一次、可全武器/多目标）并加新武器（巡洋导弹发射器16/65 r14、护卫副炮9/70 r10、缴获近防炮2×3 r2、炮船自卫机枪2×2 r2、歼击舰副炮8/70 r10）；移动不耗 AP；帝国轨道齐射命中 Angel +1CP；设施不在 orbit。 v0.14：舰船断档强：巡洋100/60、护卫70/40、缴获60/30、炮船24/8、歼击舰20/10；主炮 min（巡洋/缴获5、护卫4、炮船4、歼击舰3）；全舰 CIWS 10×6=60 r3 arc360 antiAir；全船武器 apCost0；Angel 分域（太空闪75/移18）、近战35必中/对舰无视护盾/有AP无限用、委以重任（3CP/0AP/每次一次/+2AP）；本局无 LC/陆军步兵。 v0.15：舰船对空中/太空目标命中 +10（Angel 太空闪75 不降；仍 75）；本局无步兵/LC。 v0.16：舰船对 air/space 命中 **+10**（本轮下调；Angel 太空闪75 不降）；数值不变。 v0.17：帝国 +1 太空战机 → 8 个单位（轨道力 11→12）：闪避60/移动20/`fighter:true`（接近移动+15命中；远离后对方−20命中；交叉火力）；空空格斗弹 12、脉冲机炮 3×2=6（不再威胁 Angel）；HP8/盾0/甲1/rapid/domain/orbitPower 保留。 v0.18：太空战机 2→1（保留 (18,8)，删 (17,10)）→ 帝国 **8 个单位**、轨道力 13→**12**；Apex 不变；其余全部保留。 v0.19：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值/编成不变（orbit 8/7、轨道力 13）。 v0.20：+1 护卫舰（帝国 9；轨道力 13）；太空战机 orbitPower 1→0；Angel「跳帮」（2AP/0CP/射程1；目标舰累计 Angel 近战 HP 伤害 ≥ 最大HP×1/4；巡洋 100HP 一刀31+2AP=3AP；两刀62<剩69；每舰一次；下回合开始击毁该舰）；Apex 仍 7。 v0.21：删除预置战机与 v0.20 的 +1 护卫，改放 1 艘**航空母舰**（HP100/盾50/甲4/闪0/移3/AP3/轨道力2/机库1/维修0/CIWS 10×6+导弹24/65 r14；4×3）；帝国 **8**、轨道力 **15**；太空战机由航母释放；Apex 8 不变。 v0.22：航母 hangar 3→2、维修 2→1、轨道力 4→3（HP100/盾50/CIWS/导弹不变）；轨道帝国仍 8、轨道力 15→14；Apex 8 不变。 v0.23：航母 HP120→100、盾70→50、carrierRepair 1→0、orbitPower 3→2（hangar 1/CIWS/导弹/4×3 不变）；orbit 帝国 8、轨道力 14→13；Apex 8 不变。 v0.24：航母 hangar 2→**1**（HP100/盾50/维修0/轨道力2/CIWS/导弹/4×3 保留）；orbit 帝国 8、轨道力 13、Apex 8 不变；无预置战机。 v0.25：Apex 轨道 +1 艘 `apex_fireboat` @(8,7)（Apex 7→8；炮船 orbitPower0 → Apex 轨道力仍 5）；帝国 8、轨道力 13 不变；其余 v24 保留。",
      "brief": {
        "concord": "优先用巡洋舰与护卫舰集火缴获巡洋舰——**它是联合体旗舰：击沉它，联合体全体命中 −8**，并让高萌失去轨道齐射；同时**巡洋舰是帝国轨道层指挥节点：别让它被击沉**（失守则帝国轨道技能禁用、战区/战术 −5）。炮船每艘只有一发 26 伤重雷且开炮后会后退一格（后坐力），别让巡洋舰/护卫舰在它的射界里白白挨打。天使之羽会刀劈导弹：近程导弹的直击会被劈开、只剩范围伤害，用磁轨炮/主炮更实在。分一艘护卫舰抢占星港船坞与中继。没有地面战场时轨道轰炸与轨道激光都不可用，别浪费 CP 等一个不会出现的目标。舰船也占多格（巡洋/缴获 7 格、护卫 6 格、炮船 2 格），注意别互相挡路。 v0.7：AP 2（精英 3）；射程×2、移动×1.5（炮船 6、巡洋 3、缴获 2）；近程导弹 20、格斗弹 24；无地面/战区，战略支援不可用。 v0.8：AP 2（天使 3、歼击舰 1）；新增 4 艘天使歼击舰（便宜但极脆；天使歼击炮 28/80 专打天使，过载/透支）与巡洋舰天使歼击炮 36/80；战舰永警戒+近防炮（CIWS 不吃 −10）；炮船 HP4 一碰就碎；烟雾只减激光 75%；任意舰船（含炮船，敌我皆算）被击毁都会让附近 4 格内的天使获得舰骸标记（注意别让她接近沉舰）。 v0.9：炮船也会坠舰产标记；陨星 40/24/12 半径3；天使 orbitPower 2、deepStrike（她可能落在警戒圈外）；优先击沉天使或让她远离沉舰。 v0.10：Angel 15/盾35（总50<护卫60/巡洋85）——集火破盾后本体更脆；杀 Angel +1VP；击沉帝国战舰仍产残骸/标记；注意 Apex 杀巡洋/指挥 +1VP、清空轨道 +3VP。 v0.11：舰队规模不变；Angel 在轨道也能断点（relay 等 3 格内、2AP/0CP、+3VP 且该点受损（仍可占领、收益降低））——守住中继/关键点，别让她靠太近；杀 Angel 仍 +1VP。 v0.12：地图 25×15、远程射程×1.25；断点 3AP/射程1/+2VP（Angel 须贴近 relay 1 格内，仍可断）；无陆行巡洋舰；天使歼击舰/巡洋炮射程×1.25。 v0.13：轨道据点 VP 提高（dock2/well2/relay3）；断点后据点受损仍可占（relay3→2）；战舰全武器 apCost0（每激活每武器一次、可移动+全武器开火）并加武器；移动不耗 AP；轨道齐射命中 Angel +1CP。 v0.14：舰船断档强（HP/盾/攻/CIWS 10×6=60/主炮 min5·4·4·3）；Angel 太空闪75/移18、近战35必中/对舰无视护盾/有AP无限用、委以重任；用舰炮射程/CIWS/主炮盲区与集中火力；你的舰也更硬。 v0.15：战舰对 air/space 目标命中 +10（Angel 太空闪75 仍 75，不降）；CIWS/主炮/舰炮更易命中空中/太空的你；本局无步兵/LC。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：帝国 +1 太空战机（8 个单位；轨道力14）：闪60/移20/fighter（接近移动+15命中；远离后对方−20命中）；AAM12、脉冲机炮3×2=6（不再威胁 Angel）；HP8/盾0/甲1/rapid/domain 保留。 v0.18：太空战机 2→1（保留 (18,8)）→ 帝国 8 个单位、轨道力 13；Apex 不变。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值/编成不变。 v0.20：+1 护卫舰（帝国 9；轨道力 13）；战机 orbitPower 0；Angel 跳帮（2AP/0CP/射程1；目标舰累计近战 HP 伤害≥最大HP×1/4；巡洋一刀31+2AP=3AP；两刀62<69；下回合击毁该舰）；Apex 8 不变。 v0.21：删预置战机与 +1 护卫，改放 1 艘航母（120/70/轨道力2/机库1/维修0/CIWS 10×6+导弹24/65 r14；4×3）→ 帝国 8、轨道力 13；战机由航母释放；Apex 8。 v0.22：航母 hangar1/维修0/轨道力3（HP100/盾50/CIWS/导弹不变）；轨道帝国 8、轨道力 13；Apex 8。 v0.23：航母 HP100/盾50/维修0/轨道力2（hangar1/CIWS/导弹不变）；轨道帝国 8、轨道力 13；Apex 8。 v0.24：仅航母 hangar 2→1（HP100/盾50/维修0/轨道力2/CIWS/导弹/4×3 不变）；orbit 8/轨道力13、Apex 8；无预置战机。 v0.25：Apex 轨道 +1 炮船 @(8,7)（Apex 8；炮船 orbitPower0 → Apex 轨道力仍 5）；帝国 8、轨道力 13 不变；其余保留。",
        "apex": "保护缴获巡洋舰——**它是联合体旗舰：被击沉则全体命中 −8**，且高萌会失去轨道齐射；用裂星炮船的唯一一发重雷与天使之羽的入轨（0 AP，+1 轨道力）集火帝国护卫舰/巡洋舰：至少连沉巡洋舰 + 一艘护卫舰（或配合天使入轨）才能翻盘；**帝国巡洋舰是轨道层指挥节点：击沉它，帝国轨道技能禁用并连带战区/战术 −5**。炮船开火后会后退一格。天使之羽可刀劈帝国导弹（直击 0、仅范围伤害），优先拆护卫舰的磁轨炮与巡洋舰主炮。本局轨道轰炸与轨道激光都不可用，CP 留作他用。 v0.7：AP 2（精英 3）；射程×2、移动×1.5（炮船 6、缴获 2、天使 7）；近程/格斗导弹增强；战略支援不可用。 v0.8：AP 2（天使 3、歼击舰 1）；炮船 HP4/0/0 一碰就碎；帝国 4 艘天使歼击舰 + 巡洋舰天使歼击炮 36/80 + 永警戒/近防炮专打你的天使（过载/透支，AP−2/闪避减半）——优先击沉它们；你的天使靠近任何被击毁的舰船（含炮船、敌我皆算，≤4 格）都会获得舰骸标记（可用于陨星之手：40/24/12 半径3）；烟雾只减激光 75%。 v0.9：炮船被毁也产标记；陨星 40/24/12 半径3；Angel orbitPower 2；deepStrike 可落敌警戒圈外的任意合法格。 v0.10：你 HP15/盾35（总50，护盾为主）——面对巡洋/护卫集火要注意破盾后的本体；击沉帝国巡洋（指挥）+1VP、清空轨道层 +3VP；舰船残骸/陨星仍可用。 v0.11：舰队规模不变，正面仍弱；Angel 可用「断点破坏」毁掉轨道据点（如 relay；3 格内、2AP/0CP、+3VP 且受损（仍可占领、收益降低）），弥补占不了点；配合陨星/清层/斩首拿 VP；别和帝国舰队硬拼。 v0.12：地图 25×15、远程射程×1.25；断点 3AP/射程1/+2VP（须贴近 relay）；联合体舰队不变；陆行巡洋舰不上轨道。 v0.13：轨道据点 VP 提高（dock2/well2/relay3）；断点后据点受损仍可占（收益降低）；你的缴获舰/炮船也是 `ship:true`、全武器 apCost0（缴获加近防炮、炮船加自卫机枪）；移动不耗 AP；轨道齐射命中 Angel 时帝国 +1CP（别让她白吃齐射）。 v0.14：舰船更硬（巡洋100/60、护卫70/40、缴获60/30、炮船24/8、歼击舰20/10）且 CIWS 10×6=60；Angel 太空闪75/移18、近战35必中/对舰无视护盾/有AP无限用、可委以重任（3CP/+2AP/整局一次）——贴脸无视盾+多段；主炮 min5/4/4/3 可钻盲区，但 CIWS 会打。 v0.15：帝国舰船对 air/space 目标命中 +10（你太空闪75 不降，但仍 75）——天使歼击炮/CIWS 更准；用近战35无视盾/多段/贴脸/委以重任反舰；本局无步兵/LC。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：帝国 +1 太空战机（轨道8；轨道力14）：闪60/移20（略高于你太空18）、fighter（接近移动+15命中、远离后对方−20命中）；空空格斗弹24→12、脉冲机炮5×2→3×2=6（不威胁你）；HP8/盾0/甲1/rapid/domain 保留。 v0.18：太空战机 2→1（保留 (18,8)）→ 帝国 8 个单位、轨道力 13；Apex 不变。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值/编成不变。 v0.20：帝国 +1 护卫舰（9；轨道力 13）、太空战机 orbitPower 0；Angel 跳帮（2AP/0CP/射程1；目标舰累计近战 HP 伤害≥最大HP×1/4；每舰一次；下回合击毁；舰提前被毁则安全出现）；Apex 8 不变。 v0.21：帝国航母 1 艘（120/70/甲4/轨道力2/机库1/维修0/CIWS 10×6+导弹24/65 r14）；预置战机/ +1 护卫撤掉 → 帝国 8、轨道力 13；Apex 8 不变；先打航母或压机库。 v0.22：航母 hangar 3→2、维修 2→1、轨道力 4→3（HP100/盾50/CIWS/导弹不变）；轨道帝国 8、轨道力 13；Apex 8。 v0.23：航母 HP120→100、盾70→50、维修 1→0、轨道力 3→2；轨道帝国 8、轨道力 13；Apex 8 不变。 v0.24：航母 hangar 2→1（HP100/盾50/维修0/轨道力2/CIWS/导弹/4×3 不变）；orbit 帝国 8、轨道力 13、Apex 8。 v0.25：Apex 轨道 +1 炮船 @(8,7)（Apex 8；炮船 orbitPower0，Apex 轨道力仍 5）；帝国 8、轨道力 13；其余保留。"
      },
      "campaign": {
        "maxRounds": 8,
        "vpToWin": 10,
        "startCP": {
          "concord": 2,
          "apex": 2
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced"
        }
      },
      "reserves": {
        "concord": [],
        "apex": []
      },
      "arenas": {
        "orbit": {
          "type": "orbit",
          "name": "深空断锁",
          "width": 40,
          "height": 24,
          "map": [
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv"
          ],
          "initiative": "concord",
          "objectives": [
            {
              "id": "dock",
              "name": "星港船坞",
              "x": 20,
              "y": 14,
              "vp": 2
            },
            {
              "id": "well",
              "name": "引力井",
              "x": 6,
              "y": 10,
              "vp": 2
            },
            {
              "id": "relay",
              "name": "深空中继",
              "x": 15,
              "y": 5,
              "vp": 3
            }
          ],
          "units": [
            {
              "type": "concord_cruiser",
              "x": 34,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_frigate",
              "x": 34,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_frigate",
              "x": 37,
              "y": 4,
              "facing": 3
            },
            {
              "type": "apex_captured",
              "x": 4,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_vanguard",
              "x": 8,
              "y": 10,
              "facing": 0,
              "domain": "space"
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 4,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 4,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 7,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 7,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 14,
              "facing": 0
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 7,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 2,
              "facing": 3
            },
            {
              "type": "concord_carrier",
              "x": 28,
              "y": 14,
              "facing": 3
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 14,
              "facing": 0
            },
            {
              "type": "concord_harbinger",
              "x": 32,
              "y": 12,
              "facing": 3
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 18,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 18,
              "facing": 0
            },
            {
              "type": "concord_destroyer",
              "x": 36,
              "y": 18,
              "facing": 3
            },
            {
              "type": "apex_fireboat",
              "x": 11,
              "y": 7,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 11,
              "y": 18,
              "facing": 0
            }
          ]
        }
      }
    },
    {
      "id": "linked",
      "name": "联动 · 三线战场",
      "tagline": "轨道、战区、战术同时开战：一条战线上的胜负，决定另一条战线上的生死。",
      "mode": "linked",
      "difficulty": "硬核",
      "desc": "三层同步进行：轨道（帝国巡洋舰 + 护卫舰 vs 高萌缴获巡洋舰 + 裂星炮船群；初始轨道力 10 : 3，帝国掌握轨道控制；高萌无正规战舰，唯一轨道齐射来自缴获舰）、战区 2 名合成人对 18 个帝国单位、战术 2 名合成人对 9 个帝国单位。轨道层掌握控制权的一方可跨战场轨道轰炸；击沉的舰船会成为坠舰（缴获舰/帝国舰/歼击舰/炮船均坠舰），合成人可用陨星之手把残骸砸进任意地面战场；战术层增援必须先守住战区层的己方增援通道据点（帝国『星门』/ 高萌『裂隙』）。轨道齐射 32/20/12（中心/1 格/2 格）、只打地面、无差别（敌友皆伤；无天使特攻）；帝国还可用轨道激光锁定地面目标（12/4，持续 3 轮，追踪）；天使之羽会按闪避/压制/围猎尝试规避轨道（普通合成人不躲）。天使之羽的刀劈导弹只对导弹生效；升空/入轨会吃专业防空与舰炮。并注意单位按真实多格 footprint 占位（一 hex 一单位；连续多方向攻击触发交叉火力闪避惩罚）。轨道『深空中继』2 分，战区『中央指挥枢纽』与战术『中央信标』各 1 分；战区『星门』/『裂隙』是双方增援通道，不计 VP，但控制权决定能否在战区/战术层增援。9 分或 6 轮定胜负，双方各有预备队（黑棱帝国 3、高萌联合体 2）。 v0.6 指挥链：帝国三层各有指挥节点——轨道巡洋舰、战区指挥车、**战术指挥车（新增）**；失去惩罚：轨道层→轨道技能禁用+战区/战术 −5；战区层→战区 −10、战术 −5；战术层→战术 −10（多层同时失去叠加）。联合体没有指挥节点，但缴获巡洋舰是旗舰：被击沉→联合体全体命中 −8。高层（且该层仍有指挥节点）可向失去节点的低层增派新指挥节点（1 AP+2 CP+每架护送 1 CP；2 轮后到达，可带 0~2 架太空战机；同一目标层同时只能 1 个任务）；联合体在高层占优（轨道控制/战区据点更多）时有 60% 察觉并拦截：在战术层爆发遭遇战——1 辆临时指挥车（commandNode:false, mission:true）+ 0~2 架太空战机 对 2 个拦截者（air 形态）；护送方让指挥车存活到到达轮，拦截方击毁它；任务单位不占点/不计 VP，结束清场。太空战机在 air 形态每阶段 AP −1（比太空慢）。 v0.7：地图×1.5、射程×2、AP 2（精英 3）、移动×1.5（空天战机 18 可横穿战术区）；导弹增强（反装甲 24 / 防空 32 / 格斗 24 / 近程 20 / 微型 12）；坦克移动后炮塔自动朝向；友军可穿越、空中/地面可同格（同层不叠）；**战区火炮/重武器班可用「战略火力支援」从战区打向战术层（1 AP+1 CP，半径 2，14/8/4，无差别；仅战区层来源，不能从战术层反打）**；v0.7 不实现完整部队编制（v0.8）。 v0.8：AP 2（天使/圣骑/统领 3；天使歼击舰 1）；普通合成人弱化并增员（战区 1 天使 + 3 普通；战术仍 2 普通）；linked 战区 +1 天使歼击炮车；orbit +3 天使歼击舰、linked orbit 再加；巡洋/护卫/歼击舰永远警戒+近防炮；炮船 HP4/0/0；烟雾激光 −75%；交叉火力 8/16/24 + 交叉压制 1/2/3；天使陨星之手 2 AP/0 CP/anyGround/需舰骸标记（4 格内任意舰船被毁获得，含炮船/敌我皆算、可跨层、可累计）。 v0.9：**所有战舰（含炮船）被击毁均坠舰并产可用残骸/舰骸标记**（4 格内任何存活 Angel 各 1 枚；敌我舰皆算；**跨层**：轨道舰毁、战区/战术天使也能抓；同一舰只给最近/一只 1 枚）；陨星之手升级：目标+周围6格直击 40、距离2 24、距离3 12（半径3、无差别、2AP/0CP/anyGround/1枚标记；比轨道齐射 32 更强）；Angel orbitPower 2、deepStrike（转场/增援可在敌警戒射程外任意合法空格；无安全格回退原规则）。 v0.10：Angel 15/盾35（总50<护卫60/巡洋85）；普通加强（18/14/16 HP、闪30/38/34、肩炮12/70·3发、星火12/75·4发、裂空11/75·3发）；速射多段：脉冲步枪3×10、高射机枪5×2、速射高炮5×3、机炮/脉冲机炮/拦截机炮5×2、蜂群2×2、同轴3×2、自卫2×2、近防炮2×3、火箭巢4×2（导弹/激光/火炮/主炮/天使歼击炮/近战不拆）；VP：帝国杀Angel+1VP、杀普通+1CP；Apex杀指挥+1VP、清空orbit+3/theater+2/tactical+2VP（每层一次）；占点VP不变。 v0.11：帝国战区 +2 步枪班 +1 坦克（11→14）+1 陆行巡洋舰（→15）+1 轨道防御设施（→16）；linked 战术 8 不变、轨道不加舰；联合体体量不变（战区 1 Angel+3 普通、战术 2 普通）；Angel「断点破坏」（2 AP/0 CP；当前战场 ≤3 格一个未破坏据点 → +3 VP 且据点受损（仍可占领、收益降低）；每据点一次；含轨道 relay）；断点与清层独立；Apex 靠断点/清层/斩首/击杀拿 VP；占点 VP 不变。 v0.12：地图×1.25（orbit 25×15 / 战区 45×30 / 战术 38×25）；断点 3 AP/射程1/+2VP；远程射程×1.25；Angel/普通可钻入步兵同格（闪避×0.4、自伤25%、误伤40%）；linked 战区 +1 陆行巡洋舰（→15 帝国单位；战术 8、轨道 6/5 不变）；联合体不变。 v0.13：**linked 战区 +1 轨道防御设施**（帝国东侧底线；HP40/盾10/甲4/闪0/AP0/移0/2×2；轨道防御炮24/70 r99 对 space、crossArena、先手自动打轨道战舰；不指挥/不坠舰/不 ship）→ 战区帝国 **16**（theater 单想定 29 不加）；轨道据点 VP relay 3；断点后据点**受损**（仍可占领；effectiveVp=max(1,ceil(vp/2))）；战舰=武器平台（5 舰 `ship:true`、全武器 apCost0、新武器同上）；移动不耗 AP；轨道齐射命中 Angel +1CP；轨道仍帝国强项。 v0.14：战舰断档强（巡洋100/60、护卫70/40、缴获60/30、炮船24/8、歼击舰20/10；主炮 min5/4/4/3；CIWS 10×6=60 r3 arc360；全船武器 apCost0）；Angel 分域（空中65/移16、太空75/移18）、近战35必中/对舰无视护盾/有AP无限用、委以重任（3CP/0AP/每次一次/+2AP）；LC 广域护盾40/40/半径3；步兵单次伤害上限12+受伤火力下降（引擎）；设施/轨道 VP/断点受损/移动开火分离等 v0.13 保留。 v0.15：步枪班14/重武器12，LC HP70/盾25（wideShield 40/半径3 不变），舰船对 air/space 命中 +10（不降 Angel 75）；其他 v14/v13 保留。 v0.16：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值不变。 v0.17：轨道帝国 +1 太空战机 → 轨道 6 个单位（轨道力 8:3→10:3；闪60/移20/fighter；AAM12、脉冲机炮3×2=6）；步兵 cap5、HP10/8（三刀/两刀）；LC 70/25、wideShield 40/半径3 保留；v16 全部保留。 v0.18：轨道太空战机 2→1（保留 (18,8)，删 (17,10)）→ 轨道帝国 **6 个单位**、轨道力 10:3→**10:3**；Apex 6 不变；linked 战区 18/战术 9 不变；其余全部保留。 v0.19：舰船对 air/space 命中 **+10**（本轮下调；Angel 75 不降）；数值/编成不变（linked orbit 6/5、轨道力 10:3、战区 18、战术 9）。 v0.20：轨道 +1 护卫舰（轨道帝国 6、轨道力 10:3；Apex 6 不变）；太空战机 orbitPower 0；战区 +3 突击机器人（Apex→7）、战术 +2（Apex→4）；Angel「跳帮」；战区 C16/A?、战术 C8/A? 保留；其余 v19 全保留。 v0.21：轨道删除预置战机与 +1 护卫、改放 1 艘航母（帝国 6、轨道力 10:3；Apex 6 不变）；战区 +2 圣骑（帝国 18）、战术保留 1 台（帝国 9）；机器人 HP8/2×5=10/60（数量不变；Apex 战区 7/战术 4）；其余 v20 保留。 v0.22：轨道航母 hangar1/维修0/轨道力3 → 轨道力 10:3；圣骑战区 2→1 @(34,14)（删 @35,13；帝国 17）；战术删新增 @(30,12)、保留既有 @(31,4)（共1台；帝国 8）；Apex 8/5/6 不变；其余保留。 v0.23：轨道航母 HP100/盾50/维修0/轨道力2（轨道力 10:3；帝国 6、Apex 6）；圣骑 2 台：战区 @(34,14)/(35,13)（帝国 18）、战术 @(31,4)/(30,12)（帝国 9）；Apex 各 +1 普通 `apex_mage`：战区 @(8,14)（Apex 8）、战术 @(5,13)（Apex 6）；其余保留。 v0.24：轨道航母 hangar 2→**1**（HP100/盾50/维修0/轨道力2；CIWS/导弹/4×3 保留）；linked 轨道帝国 6、轨道力 10:3；圣骑 2 台、Apex 8/9/8/5、robot 等全部保留。 v0.25：轨道 Apex +1 艘 `apex_fireboat` @(8,7)（Apex 5→6；炮船 orbitPower0 → Apex 轨道力仍 3；Apex 8/5/6）；帝国 6、轨道力 10:3 不变；其余 v24 保留。",
      "brief": {
        "concord": "三条线都要压：用初始轨道控制（8 对 3）尽快轨道轰炸高萌地面单位，并优先击沉缴获巡洋舰——**它是联合体旗舰：被击沉则全体命中 −8**，同时剥夺高萌轨道齐射/轨道激光；轨道齐射 32/20/12（中心/1 格/2 格）无差别、敌友都伤（无天使特攻）——先疏散友军，或趁她落单时覆盖；对地面天使她可按有效闪避尝试规避（受压制/围猎会降低；普通合成人不躲），用高射机枪/高射炮/压制压住她再炸；她升空时改用专业防空（防空车/战机/重武器班高射机枪与高射炮；高射炮为非导弹，不会被刀劈）。**守住三层指挥节点**（轨道巡洋舰、战区指挥车、战术指挥车）：失去轨道层→轨道技能禁用+战区/战术 −5；战区−10/战术−5；战术−10（叠加）。若节点丢失，用存活的高层节点「增派指挥节点」（1 AP+2 CP，2 轮到达，可带 0~2 架太空战机护航；联合体高层占优时可能拦截，在战术层遭遇：护住临时指挥车到到达轮，或杀掉 2 个拦截者）。同时守住战区星门以维持战区/战术层补员，赶在陨星之手落下前疏散聚集的步兵；炮船（2 格）每艘只有一发重雷且开炮后会后退一格，别让巡洋舰（7 格）在它的射界里裸奔。 v0.7：AP 2（精英 3）；射程×2/导弹增强；坦克炮塔自动朝向；友军穿越、空地同格；**战区炮兵/重武器班用「战略火力支援」覆盖战术层（1 AP+1 CP，半径2，14/8/4，无差别；仅战区层来源）**；空天战机 18。 v0.8：AP 2（精英 3）；普通合成人弱化（无灵能只留烟雾）且增至战区 3 名；帝国 +1 炮车、+3 歼击舰；炮船 HP4；烟雾 −75%；交叉压制（8/16/24）可压低天使闪避与轨道规避；任意舰船（含炮船，敌我皆算）被击毁都会给 4 格内天使舰骸标记（可跨层；别让她捡到）。 v0.9：炮船也会坠舰；陨星 40/24/12 半径3；Angel orbitPower 2/deepStrike；注意跨层舰骸（轨道舰毁也能喂战区/战术天使）。 v0.10：Angel 15/盾35（总50）——多段速射磨盾、破盾后本体更脆、集火；普通加强（18/14/16 HP、高闪避、强武器弹量有限）；杀 Angel +1VP、杀普通 +1CP；Apex 会靠杀指挥/清层拿 VP（清 orbit+3/theater+2/tactical+2）——护住指挥与各层。 v0.11：linked 战区帝国增至 14 单位（+2 步枪班+1 坦克），战术 8、轨道不变；Angel 可在任意当前战场断点（战术信标/战区枢纽/星门/裂隙/轨道 relay；3 格内、2AP/0CP、+3VP 且该点受损（仍可占领、收益降低））——重点守 2 分 relay/枢纽；占点仍是主要 VP；杀 Angel +1VP。 v0.12：三层地图×1.25（25×15/45×30/38×25）、远程射程×1.25；断点 3AP/1格/+2VP；Angel/普通会钻步兵同格（闪避×0.4、自伤25%、误伤40%）；linked 战区 +1 陆行巡洋舰 →15；轨道 6/5、战术 8 不变；联合体不变。 v0.13：linked 战区 +1 轨道防御设施（东侧底线；每回合先手自动打轨道战舰，优先旗舰；先打掉它）；轨道 relay3、断点后受损仍可占；战舰=武器平台（全武器 apCost0）；移动不耗 AP；轨道齐射命中 Angel 时帝国 +1CP；战区 18 帝国、战术 9、轨道 6/5。 v0.14：舰船断档强（HP/盾/攻/CIWS 10×6=60/主炮 min; 全船武器 apCost0）；Angel 分域、近战35必中/对舰无视护盾/有AP无限用、委以重任（3CP/+2AP/每次一次）；LC 广域护盾40/40/半径3；步兵单次上限12+受伤降火力；v0.13 设施/轨道 VP/断点受损/移动开火分离保留。 v0.15：步枪14/重武器12、LC 70/25（wideShield40/半径3不变）、舰船对 air/space 命中+10（Angel 75 不降）；v14/v13 保留。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：轨道 +1 太空战机 → 轨道 6 帝国（轨道力 8:3→10:3）；闪60/移20/fighter；AAM12、脉冲机炮3×2=6；步兵 cap5、HP10/8；LC 70/25、广域盾40/3 保留。 v0.18：轨道太空战机 2→1 → 轨道 6 帝国、轨道力 10:3；Apex 6 不变；其余保留。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值/编成不变。 v0.20：轨道 +1 护卫舰（轨道帝国 6；轨道力 10:3）；战机 orbitPower 0；战区 +3 机器人（Apex→7）、战术 +2（Apex→4）；Angel 跳帮；C16/A7、C8/A4、轨道 C7/A5；Apex 6 不变。 v0.21：轨道 1 航母（帝国 6、轨道力 10:3；Apex 6）；战区 +2 圣骑（18）、战术 +1（9）；机器人 HP8/2×5=10/60（数量不变；Apex 8/5）；其余 v20。 v0.22：轨道航母 hangar1/维修0/轨道力3、轨道力 10:3；圣骑战区/战术各 1（@34,14 / 既有 @31,4）；帝国战区 18、战术 9；Apex 8/5/6；其余保留。 v0.23：轨道航母 HP100/盾50/维修0/轨道力2、轨道力 10:3；圣骑 2 台（战区/战术各 2）；Apex +1 法师：战区 @(8,14)（Apex 8）、战术 @(5,13)（Apex 6）；帝国 18/9、轨道 6/5；其余保留。 v0.24：仅轨道航母 hangar 2→1；轨道 6/10:3；圣骑 2、Apex 8/9/8/5、robot 等全部保留。 v0.25：轨道 Apex +1 炮船 @(8,7)（Apex 6；炮船 orbitPower0 → Apex 轨道力仍 3）；帝国 6、轨道力 10:3、Apex 8/5/6；其余保留。 v0.74：第2回合黑棱运输舰从轨道上边缘（距帝国侧边缘3格）出现，沿下边缘驶离；到达下边缘后黑棱战区获得2机动步兵班+2重武器班增援；高萌击沉得1VP，跳帮夺走并撤离再得3VP撤离奖励。",
        "apex": "保住缴获巡洋舰（7 格）——**它是旗舰：被击沉则联合体全体命中 −8**，且失去轨道齐射；帝国巡洋舰是轨道层指挥节点：击沉它→帝国轨道技能禁用、战区/战术 −5；击毁战区/战术指挥车→战区 −10/战术 −5（战术 −10；多层叠加）。用裂星炮船（2 格）的一次性重雷与天使之羽（0 AP 入轨 +1 轨道力）集火帝国护卫舰（6 格）/巡洋舰（7 格）：连沉巡洋舰 + 护卫舰（或配合天使入轨）才能翻转轨道控制。把坠舰用陨星之手砸进帝国最拥挤的阵型，并守住战区裂隙以获取增援；优先斩首帝国指挥车，用星术士的裂穹震清理成队步兵。若帝国从高层增派指挥节点：你在高层占优（制轨/战区据点更多）时有 60% 察觉并拦截——在战术层用 2 个拦截者（air 形态，2 格；空空格斗弹 10/75、拦截机炮 8/70 可打 air/space/ground）击毁临时指挥车；若拦截失败，让它在到达轮前活着就会恢复该层指挥（任务单位不占点/不计 VP）。帝国轨道齐射 32/20/12 无差别、对地面天使同伤（无特攻），但你能用闪避/压制/围猎规避（有效闪避每 10 点 1 步；被压制/围猎会降到 1/0 步）；升空/入轨则吃专业防空与舰炮；刀劈导弹只挡导弹直击，挡不住轨道与高炮/机炮。 v0.7：AP 2（精英 3）；格斗弹 24、近程 20；帝国坦克炮塔自动转向；帝国战区炮兵/重武器班可用「战略火力支援」覆盖战术层（14/8/4 无差别）——别在战术层扎堆；友军可穿过你、你可与地面同格（同层不叠）；v0.7 无完整部队编制，别指望自动接敌。 v0.8：AP 2（天使 3、歼击舰 1）；普通合成人弱化、无灵能只留烟雾，但数量更多；帝国战区炮车 + orbit 3 艘天使歼击舰（天使歼击炮专打天使，过载/透支；永警戒/CIWS）；炮船 HP4 一碰就碎；交叉压制 8/16/24；你的天使靠近任何被击毁舰船（含炮船、敌我皆算，≤4 格；可跨层）获得舰骸标记，用于陨星之手（2 AP/0 CP/anyGround；40/24/12 半径3）；烟雾只减激光 75%。 v0.9：炮船被毁也产标记；陨星 40/24/12 半径3（比轨道 32 强）；Angel orbitPower 2（进轨道更值）；deepStrike 可落敌警戒圈外任意格（增援/转场）。 v0.10：你 HP15/盾35（总50，护盾为主）；普通同伴加强（18/14/16 HP、高闪避、强武器+弹药）但仍全弱于你；多段速射对甲/盾逐段结算；击杀帝国指挥 +1VP、清空 orbit+3/theater+2/tactical+2VP；帝国杀你 +1VP；占点 VP 不变。 v0.11：帝国战区 14 单位（大兵团），战术 8、轨道不变；你可在当前战场用「断点破坏」毁掉帝国据点（3 格内、2AP/0CP、+3VP、该点受损（仍可占领、收益降低）；含 relay/枢纽/星门），弥补小体量占不了点；与清层/斩首/击杀 VP 并存；普通同伴加强但仍是小体量，靠机动/掩体/烟雾/断点。 v0.12：地图×1.25、远程射程×1.25；断点 3AP/射程1/+2VP；可钻帝国步兵同格（闪避×0.4、自伤/误伤）；帝国战区 +1 陆行巡洋舰（HP60/盾20/甲4/AP4、4 武器，怕近身）；轨道/战术编成不变。 v0.13：linked 战区 +1 轨道防御设施（东侧底线；每回合先手打轨道战舰——轨道舰队要优先处理或避开；设施也可被地面单位摧毁）；轨道 relay3、断点后受损仍可占（收益降低）；舰船全武器 apCost0（可移动+全武器）；移动不耗 AP；轨道齐射命中 Angel 时帝国 +1CP。 v0.14：舰船更硬+CIWS 10×6=60；Angel 分域（太空75/移18）、近战35必中/对舰无视护盾/有AP无限用、可委以重任（3CP/0AP/整局一次/+2AP）；LC 广域护盾（杀进半径内/近战/范围破）；步兵单次上限12+受伤降火力（清杂兵亏）；轨道舰可贴脸无视盾/钻主炮盲区（小心 CIWS）。 v0.15：帝国步兵14/12、LC 70/25；舰船对 air/space 命中+10（你太空闪75不降）；v14/v13 保留。 v0.16：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值不变。 v0.17：轨道帝国 +1 太空战机 → 轨道 6（轨道力 10:3）；战机闪60/移20/fighter（接近+15、远离后−20），但空空格斗弹12、机炮3×2=6；步兵 cap5、HP10/8；LC 70/25 保留。 v0.18：轨道太空战机 2→1 → 轨道 6 帝国、轨道力 10:3；Apex 6 不变；其余保留。 v0.19：舰船对 air/space 命中 +10（本轮下调；Angel 75 不降）；数值/编成不变。 v0.20：轨道 +1 护卫舰（轨道 7；轨道力 10:3）；战机 orbitPower 0；战区 +3 机器人（Apex→7）、战术 +2（Apex→4）；Angel 跳帮（2AP/0CP/射程1；目标舰累计近战 HP 伤害≥最大HP×1/4；每舰一次；下回合击毁）；轨道 Apex 6 不变。 v0.21：轨道航母 1（帝国 6、轨道力 10:3；Apex 6）；战区 +2 圣骑（18）、战术 +1（9）；机器人 HP8/2×5=10/60；先打航母/机库。 v0.22：轨道航母 hangar 3→2、维修 2→1、轨道力 4→3，轨道力 10:3；圣骑战区/战术各 1（既有 @31,4）；帝国战区 18、战术 9；Apex 8/5/6。 v0.23：轨道航母 HP100/盾50/维修0/轨道力2（轨道力10:3）；圣骑 2 台（战区 @34,14/@35,13；战术 @31,4/@30,12）；Apex +1 法师（战区 @8,14、战术 @5,13）→ Apex 8/5、轨道 5；帝国 18/9；其余保留。 v0.24：仅轨道航母 hangar 2→1；轨道 6/10:3、Apex 6；圣骑 2、Apex 战区 8/战术 5 保留。 v0.25：轨道 Apex +1 炮船 @(8,7)（Apex 6；炮船 orbitPower0，Apex 轨道力仍 3）；帝国 6、轨道力 10:3；其余保留。 v0.74：第2回合黑棱运输舰从轨道上边缘（距帝国侧边缘3格）出现，沿下边缘驶离；到达下边缘后黑棱战区获得2机动步兵班+2重武器班增援；高萌击沉得1VP，跳帮夺走并撤离再得3VP撤离奖励。"
      },
      "campaign": {
        "maxRounds": 10,
        "vpToWin": 15,
        "startCP": {
          "concord": 2,
          "apex": 2
        },
        "reinforceRoutes": {
          "concord": {
            "arena": "theater",
            "objective": "star_gate"
          },
          "apex": {
            "arena": "theater",
            "objective": "rift"
          }
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced"
        },
        "vpMargin": 5,
        "support": {
          "afterRound": 5,
          "concord": {
            "base": {
              "concord_frigate": 3,
              "concord_paladin": 2,
              "concord_cruiser": 1
            },
            "perAngelKill": {
              "concord_frigate": 1,
              "concord_paladin": 1
            }
          },
          "apex": {
            "base": {
              "apex_vanguard": 2,
              "apex_fireboat": 8
            }
          },
          "recoveredCapturedShips": true
        },
        "vpChoices": [
          10,
          15
        ],
        "missions": [
          {
            "id": "supply_run",
            "type": "transportRun",
            "round": 2,
            "side": "concord",
            "unit": "concord_transport",
            "arena": "orbit",
            "spawn": {
              "edge": "top",
              "fromEdge": "right",
              "offset": 3
            },
            "exit": {
              "edge": "bottom"
            },
            "reward": {
              "concord": {
                "arena": "theater",
                "units": {
                  "concord_rifle": 2,
                  "concord_heavy": 2
                }
              }
            },
            "captureSupport": {
              "side": "apex",
              "arena": "theater",
              "units": {
                "apex_bulwark": 2,
                "apex_mage": 2
              }
            }
          }
        ]
      },
      "reserves": {
        "concord": [
          "concord_rifle",
          "concord_heavy",
          "concord_paladin"
        ],
        "apex": [
          "apex_vanguard",
          "apex_mage"
        ]
      },
      "arenas": {
        "orbit": {
          "type": "orbit",
          "name": "星港上空",
          "width": 40,
          "height": 24,
          "map": [
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv",
            "vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv"
          ],
          "initiative": "concord",
          "objectives": [
            {
              "id": "relay",
              "name": "深空中继",
              "x": 13,
              "y": 5,
              "vp": 3
            }
          ],
          "units": [
            {
              "type": "concord_cruiser",
              "x": 34,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_frigate",
              "x": 34,
              "y": 15,
              "facing": 3
            },
            {
              "type": "apex_captured",
              "x": 4,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 4,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 4,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 7,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 7,
              "facing": 0
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 7,
              "facing": 3
            },
            {
              "type": "concord_angel_hunter",
              "x": 38,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_carrier",
              "x": 28,
              "y": 18,
              "facing": 3
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 14,
              "facing": 0
            },
            {
              "type": "concord_harbinger",
              "x": 32,
              "y": 12,
              "facing": 3
            },
            {
              "type": "apex_vanguard",
              "x": 8,
              "y": 10,
              "facing": 0,
              "domain": "space"
            },
            {
              "type": "apex_fireboat",
              "x": 7,
              "y": 14,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 3,
              "y": 18,
              "facing": 0
            },
            {
              "type": "concord_destroyer",
              "x": 36,
              "y": 18,
              "facing": 3
            },
            {
              "type": "apex_fireboat",
              "x": 11,
              "y": 7,
              "facing": 0
            },
            {
              "type": "apex_fireboat",
              "x": 11,
              "y": 18,
              "facing": 0
            }
          ]
        },
        "theater": {
          "type": "theater",
          "name": "星门战区",
          "width": 45,
          "height": 30,
          "map": [
            "fffffffhhrrrffffrrr.......................bbb",
            ".....ffffrrrrrrr.............................",
            ".....ffffrrrrrrr.............................",
            ".....ffffrrrrrrr.............................",
            ".............................................",
            ".............................................",
            "...........fr....fr....ff....................",
            "...........ff....fr....ff......f...r.........",
            "...........rr....rf.f..fr..f.rr...fr.........",
            "...........ff....rf...rfr....fr...ff.........",
            ".........rrfrrffffrfffrfrf.rfrfff.ff.........",
            ".........frffrfrrfrffffff......f..fr.........",
            "...........ff....rr....rr.f.......ff.........",
            ".................fr....ff.........f..........",
            "............r....fr....ff....ff.f............",
            "............f....ff....rr....ff...f..........",
            ".........f.frffrrffffffrrffrffffrrff.........",
            ".........frrrffrfrrrrrrrrfr...rffffr.........",
            "...........fr....fr....rf.........fr.........",
            "...........rf....rf....ff.....f...rr.........",
            "w..........ff....ff....rf....ff...fr.........",
            "w.........fff....ff.f.fff...hff...fr.........",
            "...........ffff..ff....fr.f..rf....f.........",
            "...........fff...fr....ff.b..ff....f.........",
            ".............................................",
            ".............................................",
            ".............................................",
            ".............................................",
            ".............................................",
            "................h............................"
          ],
          "initiative": "apex",
          "objectives": [
            {
              "id": "hub",
              "name": "中央指挥枢纽",
              "x": 21,
              "y": 15,
              "vp": 1
            },
            {
              "id": "star_gate",
              "name": "星门（帝国增援通道）",
              "x": 33,
              "y": 23,
              "vp": 0
            },
            {
              "id": "rift",
              "name": "裂隙（高萌增援通道）",
              "x": 11,
              "y": 15,
              "vp": 0
            },
            {
              "id": "mid_depot",
              "name": "东侧补给站",
              "x": 30,
              "y": 24,
              "vp": 1
            },
            {
              "id": "mid_watch",
              "name": "东侧观测站",
              "x": 28,
              "y": 7,
              "vp": 1
            }
          ],
          "units": [
            {
              "type": "concord_laser",
              "x": 33,
              "y": 23,
              "facing": 3
            },
            {
              "type": "apex_commander",
              "x": 11,
              "y": 15,
              "facing": 0
            },
            {
              "type": "concord_tank",
              "x": 36,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_mech",
              "x": 34,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_artillery",
              "x": 40,
              "y": 26,
              "facing": 3
            },
            {
              "type": "concord_aa",
              "x": 30,
              "y": 18,
              "facing": 3
            },
            {
              "type": "concord_cmd",
              "x": 40,
              "y": 19,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 30,
              "y": 3,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 33,
              "y": 10,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 40,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_heavy",
              "x": 40,
              "y": 14,
              "facing": 3
            },
            {
              "type": "apex_bulwark",
              "x": 8,
              "y": 13,
              "facing": 0
            },
            {
              "type": "apex_mage",
              "x": 10,
              "y": 16,
              "facing": 0
            },
            {
              "type": "concord_angel_hunter_ground",
              "x": 38,
              "y": 20,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 21,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 30,
              "y": 24,
              "facing": 3
            },
            {
              "type": "concord_tank",
              "x": 30,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_landcruiser",
              "x": 27,
              "y": 11,
              "facing": 3
            },
            {
              "type": "concord_orbital_defense",
              "x": 38,
              "y": 8,
              "facing": 3
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 3,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 17,
              "facing": 0
            },
            {
              "type": "concord_paladin",
              "x": 23,
              "y": 12,
              "facing": 3
            },
            {
              "type": "concord_paladin",
              "x": 19,
              "y": 15,
              "facing": 3
            },
            {
              "type": "apex_mage",
              "x": 8,
              "y": 14,
              "facing": 3
            },
            {
              "type": "apex_scout_robot",
              "x": 16,
              "y": 14,
              "facing": 0
            },
            {
              "type": "apex_support_robot",
              "x": 16,
              "y": 13,
              "facing": 0
            },
            {
              "type": "apex_wraith",
              "x": 5,
              "y": 15,
              "facing": 0,
              "altitude": 2
            },
            {
              "type": "apex_robot",
              "x": 12,
              "y": 24,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 17,
              "y": 29,
              "facing": 0
            },
            {
              "type": "concord_rifle",
              "x": 28,
              "y": 6,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 19,
              "y": 13,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 28,
              "y": 23,
              "facing": 3
            }
          ],
          "entry": {
            "concord": [
              [
                43,
                10
              ],
              [
                43,
                11
              ],
              [
                43,
                8
              ],
              [
                43,
                6
              ]
            ],
            "apex": [
              [
                1,
                6
              ],
              [
                1,
                15
              ],
              [
                1,
                14
              ],
              [
                1,
                26
              ]
            ]
          }
        },
        "tactical": {
          "type": "tactical",
          "name": "中央信标",
          "width": 38,
          "height": 25,
          "map": [
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            ".....ffff...........rrr...............",
            "....fffff......r......................",
            "..........ff....rf....ff....ff........",
            "..........ff....ff....ffr...rf........",
            "..........ff....rf....ff....ff........",
            "........ffrrrfrfrrffffrfrrrffr........",
            "........frrffrfrrrffrfffrrfrff........",
            "..........rf....ff...fr.....fr........",
            "..........rf....rf..........rf........",
            "..........rf....rr....f...f.rf........",
            "..........rf....ff....ff....ff........",
            "........rfrrrfrrffrfffrfffrfrf........",
            "........ffrrffffrfffrfrrrfffrf........",
            "..........ff....rf....fr..r.ff........",
            "..........rr....fr....rr....rr........",
            "..........ff....ff....rr.....f........",
            "..........fr....rr....ffb....f........",
            "......................................",
            "....w.................................",
            "....ww................................",
            "....wwwww.......rrrr..................",
            "....wwwww.......rrrr.................."
          ],
          "initiative": "apex",
          "objectives": [
            {
              "id": "beacon",
              "name": "中央信标",
              "x": 19,
              "y": 13,
              "vp": 1
            },
            {
              "id": "mid_post",
              "name": "东侧哨站",
              "x": 25,
              "y": 5,
              "vp": 1
            },
            {
              "id": "mid_high",
              "name": "东侧高地",
              "x": 25,
              "y": 20,
              "vp": 1
            }
          ],
          "units": [
            {
              "type": "concord_tank",
              "x": 34,
              "y": 15,
              "facing": 3
            },
            {
              "type": "concord_laser",
              "x": 31,
              "y": 8,
              "facing": 3
            },
            {
              "type": "concord_mech",
              "x": 34,
              "y": 9,
              "facing": 3
            },
            {
              "type": "concord_gunship",
              "x": 27,
              "y": 19,
              "facing": 3,
              "altitude": 2
            },
            {
              "type": "apex_bulwark",
              "x": 7,
              "y": 12,
              "facing": 0
            },
            {
              "type": "concord_heavy",
              "x": 34,
              "y": 19,
              "facing": 3
            },
            {
              "type": "apex_mage",
              "x": 4,
              "y": 15,
              "facing": 0
            },
            {
              "type": "concord_drone",
              "x": 27,
              "y": 13,
              "facing": 3,
              "altitude": 2
            },
            {
              "type": "concord_cmd",
              "x": 23,
              "y": 11,
              "facing": 3
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 3,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 10,
              "facing": 0
            },
            {
              "type": "apex_mage",
              "x": 5,
              "y": 13,
              "facing": 3
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 17,
              "facing": 0
            },
            {
              "type": "apex_robot",
              "x": 14,
              "y": 24,
              "facing": 0
            },
            {
              "type": "concord_paladin",
              "x": 31,
              "y": 4,
              "facing": 3
            },
            {
              "type": "concord_paladin",
              "x": 30,
              "y": 12,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 19,
              "y": 12,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 25,
              "y": 4,
              "facing": 3
            },
            {
              "type": "concord_rifle",
              "x": 25,
              "y": 19,
              "facing": 3
            }
          ],
          "entry": {
            "concord": [
              [
                36,
                20
              ],
              [
                36,
                21
              ],
              [
                36,
                11
              ],
              [
                36,
                6
              ],
              [
                36,
                4
              ]
            ],
            "apex": [
              [
                1,
                6
              ],
              [
                1,
                13
              ],
              [
                1,
                19
              ],
              [
                1,
                11
              ]
            ]
          }
        }
      }
    },
    {
      "id": "crossover",
      "name": "联动 · 异界交汇",
      "tagline": "黑棱、高萌、天堂航空与天堂铁路，任意两方在同一张地图上碰撞。",
      "mode": "tactical",
      "difficulty": "标准",
      "desc": "24×16 小战场。中央信标 2 分 + 四角前哨（西北/东北/西南/东南）各 1 分，共 5 个目标点、每轮合计 6 分。双方阵营可从黑棱帝国、高萌联合体、天堂航空、天堂铁路中自选（需为不同阵营），各带自己的 5~6 个单位；8 分或 6 轮定胜负，无预备队、无轨道/战区层。这张图用于让联动阵营与任意一方真正交手，赢法不是平衡结论。",
      "brief": {
        "concord": "用坦克与指挥车压住中路，机动步兵班分头抢四角前哨；别让冯中儒的瞬移弹点名指挥车与重武器班。",
        "apex": "铁壁顶线、灵能者与天使输出；别只盯中央信标，四角前哨也要踩；冯中儒的瞬移弹无视护盾与装甲，别让关键单位暴露在 16 格内。",
        "heaven": "航空兵远距跃迁抢占中央信标与四角前哨，冯中儒用瞬移弹优先点名敌方指挥/重武器；航空兵身板轻，别硬顶坦克与重火力。",
        "railway": "铁道兵用锁血顶住中线，安妮用 8 号环形列车和 52 号魅惑抢节奏；四角前哨要分兵抢；35号伞抬护甲回血，但天使/圣骑/星火术会无视技能护甲。"
      },
      "campaign": {
        "maxRounds": 6,
        "vpToWin": 8,
        "startCP": {
          "concord": 2,
          "apex": 2,
          "heaven": 2,
          "railway": 2
        },
        "aiDoctrines": {
          "concord": "balanced",
          "apex": "balanced",
          "heaven": "balanced",
          "railway": "balanced"
        }
      },
      "reserves": {
        "concord": [],
        "apex": [],
        "heaven": [],
        "railway": []
      },
      "factionSelect": {
        "options": [
          "concord",
          "apex",
          "heaven",
          "railway"
        ],
        "default": [
          "heaven",
          "concord"
        ],
        "armies": {
          "concord": {
            "a": [
              {
                "type": "concord_cmd",
                "x": 2,
                "y": 8,
                "facing": 0
              },
              {
                "type": "concord_tank",
                "x": 2,
                "y": 3,
                "facing": 0
              },
              {
                "type": "concord_rifle",
                "x": 8,
                "y": 5,
                "facing": 0
              },
              {
                "type": "concord_rifle",
                "x": 9,
                "y": 11,
                "facing": 0
              },
              {
                "type": "concord_heavy",
                "x": 5,
                "y": 8,
                "facing": 0
              }
            ],
            "b": [
              {
                "type": "concord_cmd",
                "x": 21,
                "y": 7,
                "facing": 3
              },
              {
                "type": "concord_tank",
                "x": 21,
                "y": 10,
                "facing": 3
              },
              {
                "type": "concord_rifle",
                "x": 15,
                "y": 3,
                "facing": 3
              },
              {
                "type": "concord_rifle",
                "x": 16,
                "y": 12,
                "facing": 3
              },
              {
                "type": "concord_heavy",
                "x": 18,
                "y": 8,
                "facing": 3
              }
            ]
          },
          "apex": {
            "a": [
              {
                "type": "apex_vanguard",
                "x": 4,
                "y": 9,
                "facing": 0
              },
              {
                "type": "apex_bulwark",
                "x": 3,
                "y": 5,
                "facing": 0
              },
              {
                "type": "apex_mage",
                "x": 5,
                "y": 11,
                "facing": 0
              },
              {
                "type": "apex_robot",
                "x": 6,
                "y": 7,
                "facing": 0
              },
              {
                "type": "apex_wraith",
                "x": 6,
                "y": 8,
                "facing": 0,
                "domain": "air"
              }
            ],
            "b": [
              {
                "type": "apex_vanguard",
                "x": 20,
                "y": 8,
                "facing": 3
              },
              {
                "type": "apex_bulwark",
                "x": 21,
                "y": 4,
                "facing": 3
              },
              {
                "type": "apex_mage",
                "x": 19,
                "y": 10,
                "facing": 3
              },
              {
                "type": "apex_robot",
                "x": 18,
                "y": 7,
                "facing": 3,
                "shape": 1
              },
              {
                "type": "apex_wraith",
                "x": 18,
                "y": 9,
                "facing": 3,
                "domain": "air"
              }
            ]
          },
          "heaven": {
            "a": [
              {
                "type": "heaven_fengzhongru",
                "x": 3,
                "y": 8,
                "facing": 0
              },
              {
                "type": "heaven_aviator",
                "x": 1,
                "y": 4,
                "facing": 0
              },
              {
                "type": "heaven_aviator",
                "x": 2,
                "y": 11,
                "facing": 0
              },
              {
                "type": "heaven_aviator",
                "x": 5,
                "y": 6,
                "facing": 0
              },
              {
                "type": "heaven_aviator",
                "x": 6,
                "y": 11,
                "facing": 0
              }
            ],
            "b": [
              {
                "type": "heaven_fengzhongru",
                "x": 20,
                "y": 8,
                "facing": 3
              },
              {
                "type": "heaven_aviator",
                "x": 21,
                "y": 4,
                "facing": 3,
                "shape": 1
              },
              {
                "type": "heaven_aviator",
                "x": 21,
                "y": 11,
                "facing": 3,
                "shape": 1
              },
              {
                "type": "heaven_aviator",
                "x": 17,
                "y": 6,
                "facing": 3,
                "shape": 1
              },
              {
                "type": "heaven_aviator",
                "x": 14,
                "y": 12,
                "facing": 3,
                "shape": 1
              }
            ]
          },
          "railway": {
            "a": [
              {
                "type": "railway_annie",
                "x": 4,
                "y": 7,
                "facing": 0
              },
              {
                "type": "railway_soldier",
                "x": 2,
                "y": 1,
                "facing": 0
              },
              {
                "type": "railway_soldier",
                "x": 2,
                "y": 5,
                "facing": 0
              },
              {
                "type": "railway_soldier",
                "x": 2,
                "y": 9,
                "facing": 0
              },
              {
                "type": "railway_soldier",
                "x": 2,
                "y": 13,
                "facing": 0
              },
              {
                "type": "railway_soldier",
                "x": 7,
                "y": 7,
                "facing": 0
              }
            ],
            "b": [
              {
                "type": "railway_annie",
                "x": 19,
                "y": 7,
                "facing": 3
              },
              {
                "type": "railway_soldier",
                "x": 21,
                "y": 1,
                "facing": 3
              },
              {
                "type": "railway_soldier",
                "x": 21,
                "y": 5,
                "facing": 3
              },
              {
                "type": "railway_soldier",
                "x": 21,
                "y": 9,
                "facing": 3
              },
              {
                "type": "railway_soldier",
                "x": 21,
                "y": 13,
                "facing": 3
              },
              {
                "type": "railway_soldier",
                "x": 16,
                "y": 7,
                "facing": 3
              }
            ]
          }
        },
        "armyArena": "crossroads"
      },
      "arenas": {
        "crossroads": {
          "type": "tactical",
          "name": "交汇之地",
          "width": 24,
          "height": 16,
          "map": [
            "........................",
            "....ffff........rrrr....",
            "....ffff........rrrr....",
            "....ffff........rrrr....",
            "........................",
            "........................",
            "..........f..f..........",
            "..........f..f..........",
            "..........h..h..........",
            "..........f..f..........",
            "........................",
            "........................",
            "....rrrr........ffff....",
            "....rrrr........ffff....",
            "....rrrr........ffff....",
            "........................"
          ],
          "objectives": [
            {
              "id": "beacon",
              "name": "中央信标",
              "x": 12,
              "y": 8,
              "vp": 2
            },
            {
              "id": "nw_post",
              "name": "西北前哨",
              "x": 7,
              "y": 3,
              "vp": 1
            },
            {
              "id": "ne_post",
              "name": "东北前哨",
              "x": 17,
              "y": 3,
              "vp": 1
            },
            {
              "id": "sw_post",
              "name": "西南前哨",
              "x": 7,
              "y": 12,
              "vp": 1
            },
            {
              "id": "se_post",
              "name": "东南前哨",
              "x": 17,
              "y": 12,
              "vp": 1
            }
          ],
          "units": []
        }
      }
    }
  ]
};
});
