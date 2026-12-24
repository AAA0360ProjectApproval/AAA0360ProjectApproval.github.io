/* 星海推演 · 界面渲染：顶栏、首页、地图、侧栏、日志、提示
 * 依赖 ui-core.js；所有 DOM 由这里按状态重绘。 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var WG = global.WG;
  var doc = global.document;

  UI.state = UI.state || {
    view: 'home',
    game: null,
    tab: null,
    selectedUid: null,
    mode: null,           // {kind:'attack',weaponIndex} | {kind:'ability',abilityId} | {kind:'reinforce',side,reserveIndex,name}
    derived: null,
    lastPhase: null,
    lastRound: null,
    lastPhaseKey: '',
    logLen: -1,
    logGame: null,
    logCollapsed: false,
    victoryShown: false,
    lastConfig: null,
    ai: { timer: null, running: false, paused: false, stalled: false, error: '', missing: false },
    mapGeom: null,
    hoverHex: null,
    ng: null
  };

  /* ============================== 通用小工具 ============================== */
  UI.dirGlyph = function (d) { return ['→', '↘', '↙', '←', '↖', '↗'][d] || '?'; };
  UI.dirName = function (d) {
    var arr = (WG && WG.DIRS) || [{ name: '东' }, { name: '东南' }, { name: '西南' }, { name: '西' }, { name: '西北' }, { name: '东北' }];
    return (arr[d] && arr[d].name) || ('方向 ' + d);
  };
  UI.sideOf = function (side) { return UI.sideClass(side); };

  UI.isAiTurn = function () {
    var G = UI.state.game;
    return !!(G && !G.winner && (G.humanSides || []).indexOf(G.activeSide) < 0);
  };
  UI.aiAvailable = function () { return !!(global.WGAi && typeof global.WGAi.act === 'function'); };
  UI.batchAvailable = function () { return !!(global.WGBatch && typeof global.WGBatch.run === 'function'); };

  UI.isActionable = function (unit) {
    var G = UI.state.game;
    if (!G || !unit || G.winner) return false;
    if (UI.anyModalOpen && UI.anyModalOpen()) return false;
    if (UI.isAiTurn()) return false;
    if ((G.humanSides || []).indexOf(unit.side) < 0) return false;
    if (unit.side !== G.activeSide) return false;
    if (unit.arenaId !== G.phase) return false;
    if (unit.boarded) return false;
    if (UI.isStructure && UI.isStructure(unit)) return false;
    if (unit.done) return false;
    /* v0.26：AP>0 可行动；AP0 但有免费舰移（战舰首移未用）仍可行动；非舰 AP0 / 免费已用且 AP0 → 不可行动 */
    if (unit.ap > 0) return true;
    if (UI.canUnitMove && UI.canUnitMove(G, unit)) return true;
    /* v0.26：AP0 且本回合未移动 → 仅当仍有 0AP 行动（委以重任 / 0AP 转场 / 0AP 技能）才可行动；已移动且 AP0 无免费舰移 → 引擎已结束。 */
    if (unit.moved === true) return false;
    return UI.hasZeroAPAction ? UI.hasZeroAPAction(G, unit) : false;
  };

  UI.actionBlockReason = function (unit) {
    var G = UI.state.game;
    if (!G || !unit) return '';
    if (G.winner) return '对局已结束';
    if (unit.boarded) return '跳帮中（舰内，不可选中/不可行动）';
    if (UI.isStructure && UI.isStructure(unit)) return '建筑设施不主动行动（每回合开始自动先手开火）';
    if (unit.done) return '本阶段已行动完毕';
    if (unit.ap <= 0) {
      if (UI.canUnitMove && UI.canUnitMove(G, unit)) return '';
      if (unit.moved !== true && UI.hasZeroAPAction && UI.hasZeroAPAction(G, unit)) return '';
      var miB = UI.moveInfo ? UI.moveInfo(G, unit) : null;
      if (miB && miB.ship && (miB.freeMovesUsed || 0) >= (miB.freeMovesLimit || 0)) return '行动点已用尽（本回合免费舰移已用；移动需 ' + (miB.baseCost || 1) + ' AP）';
      return '行动点已用尽（移动需 ' + (miB ? (miB.baseCost || 1) : 1) + ' AP）';
    }
    if (unit.arenaId !== G.phase) return '不在当前阶段战场';
    if (unit.side !== G.activeSide) return '尚未轮到该方行动';
    if ((G.humanSides || []).indexOf(unit.side) < 0) return '由 AI 操控';
    if (UI.isAiTurn()) return 'AI 正在行动';
    if (UI.anyModalOpen && UI.anyModalOpen()) return '面板已打开';
    return '';
  };

  UI.unitShort = function (u) { return (u && (u.short || (u.name || '').slice(0, 1))) || '?'; };
  UI.unitDisplayName = function (u) { return (u && (u.name || u.type)) || '未知单位'; };

  UI.terrainName = function (id) {
    var t = UI.gTerrainDef(id);
    return (t && t.name) || id || '地形';
  };

  UI.phaseLabel = function (G, arenaId) {
    var a = G && G.arenas && G.arenas[arenaId];
    if (!a) return '—';
    return (UI.arenaTypeName(a.type) || a.name) + '阶段';
  };

  UI.doctrineLabel = function (side) {
    var G = UI.state.game;
    if (!G) return '';
    var id = (G.doctrine || {})[side];
    if (global.WGAi && typeof global.WGAi.getDoctrines === 'function') {
      try {
        var list = global.WGAi.getDoctrines(side) || [];
        for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name || id;
      } catch (e) { /* ignore */ }
    }
    var map = { balanced: '均衡', aggressive: '激进', cautious: '保守', spectate: '观战' };
    return map[id] || id || '均衡';
  };

  UI.humanModeLabel = function (G) {
    if (!G) return '';
    var hs = G.humanSides || [];
    if (hs.length === 0) return 'AI 观战';
    if (hs.length >= 2) return '双人热座';
    return '人机对战';
  };

  UI.vpTarget = function (G) { return (G && G.campaign && G.campaign.vpToWin) || 0; };
  UI.maxRounds = function (G) { return (G && G.campaign && G.campaign.maxRounds) || 0; };

  /* ============================== 顶栏 ============================== */
  UI.renderTopbar = function () {
    var el = UI.$('#topbar'); if (!el) return;
    var G = UI.state.game;
    var inGame = UI.state.view === 'game' && !!G;
    var brand = '<button class="brand" data-action="home" title="返回首页">' + UI.brandMark() +
      '<span class="brand-text"><span class="brand-name">星海推演</span><span class="brand-sub">XINGHAI WARGAME</span></span></button>';
    var navHome =
      '<button class="btn btn-primary" data-action="new-game">' + UI.icon('play') + '<span class="btn-label">开始推演</span></button>' +
      '<button class="btn" data-action="open-editor" title="单位与规则编辑">' + UI.icon('sliders') + '<span class="btn-label">编辑器</span></button>' +
      '<button class="btn" data-action="open-batch" title="AI 批量推演">' + UI.icon('chart') + '<span class="btn-label">批量推演</span></button>' +
      '<button class="btn" data-action="open-help" title="规则说明">' + UI.icon('book') + '<span class="btn-label">规则说明</span></button>';
    if (!inGame) {
      el.className = 'topbar is-home';
      el.innerHTML = brand + '<div class="top-spacer"></div><div class="top-actions">' + navHome + '</div>';
      return;
    }
    el.className = 'topbar';
    var sc = G.scenario || UI.findScenario(G.scenarioId) || {};
    var camp = G.campaign || {};
    var vpWin = camp.vpToWin || 0;
    var vp = G.vp || { concord: 0, apex: 0 };
    var humanLabel = UI.humanModeLabel(G);
    var scn =
      '<div class="scn-chip" title="' + UI.esc((sc.name || '') + ' · ' + UI.esc(sc.tagline || '')) + '">' +
        '<span class="scn-icon">' + UI.icon(sc.mode === 'orbit' ? 'orbit' : sc.mode === 'linked' ? 'layers' : sc.mode === 'theater' ? 'flag' : 'crosshair') + '</span>' +
        '<span class="scn-text"><span class="scn-name">' + UI.esc(sc.name || '未命名想定') + '</span>' +
        '<span class="scn-sub">' + UI.esc(UI.modeName(sc.mode)) + ' · ' + UI.esc(sc.difficulty || '标准') + ' · ' + UI.esc(humanLabel) + '</span></span>' +
      '</div>';
    var sidePill;
    if (G.winner) {
      sidePill = '<span class="pill" style="border-color:rgba(246,196,83,.45);color:#ffe7b3">' + UI.icon('flag') + '对局结束</span>';
    } else {
      var aiTag = (G.humanSides || []).indexOf(G.activeSide) < 0 ? ' <span class="pill-k">AI</span>' : '';
      sidePill = '<span class="pill side-' + UI.sideClass(G.activeSide) + '"><span class="pdot"></span>' + UI.esc(UI.sideName(G.activeSide)) + ' 行动' + aiTag + '</span>';
    }
    var status =
      '<div class="status-group">' +
        '<span class="pill"><span class="pill-k">回合</span><b>' + G.round + '</b><span class="pill-k pill-total">/ ' + (UI.maxRounds(G) || '∞') + '</span></span>' +
        '<span class="pill phase-pill">' + UI.icon('layers') + '<b>' + UI.esc(UI.phaseLabel(G, G.phase)) + '</b></span>' +
        sidePill +
      '</div>';
    var vpR = UI.vpRules(G);
    var vpTip = '胜利点：先达到 ' + vpWin + ' VP（或回合结束后领先）者获胜。战果来源（v0.11）：占点；帝国击杀天使 +' + vpR.angelKill + 'VP；Apex 击杀帝国指挥单位 +' + vpR.commandKill + 'VP；Apex 清空层（轨道 +' + vpR.layerClear.orbit + ' / 战区 +' + vpR.layerClear.theater + ' / 战术 +' + vpR.layerClear.tactical + '，每层一次）；Apex 天使断点破坏据点 +' + vpR.sabotage + 'VP（每据点一次；据点受损、收益减半、仍可占领；见「断点破坏」）；帝国击杀普通合成人 +' + vpR.ordinaryKillCP + 'CP（不是 VP）。';
    var vpBlock =
      '<div class="vp-block" title="' + UI.attr(vpTip) + '">' +
        '<span class="vp-side concord"><span>黑棱</span><b>' + vp.concord + '</b></span>' +
        '<span class="vp-meter" aria-hidden="true">' +
          '<span class="vp-half left"><i style="width:' + (vpWin ? UI.clamp(vp.concord / vpWin * 100, 0, 100) : 0) + '%"></i></span>' +
          '<span class="vp-half right"><i style="width:' + (vpWin ? UI.clamp(vp.apex / vpWin * 100, 0, 100) : 0) + '%"></i></span>' +
        '</span>' +
        '<span class="vp-side apex"><b>' + vp.apex + '</b><span>高萌</span></span>' +
        '<span class="vp-goal">/ ' + (vpWin || '—') + '</span>' +
      '</div>';
    var cp =
      '<div class="cp-chips" title="指挥点（CP）：用于轨道轰炸、推坠舰与增援；v0.10 帝国击杀普通合成人 +' + vpR.ordinaryKillCP + 'CP（封顶 cpCap）">' +
        '<span class="pill-k">CP</span>' +
        '<span class="cp-chip concord"><span class="cp-gem">◆</span><b>' + (G.cp ? G.cp.concord : 0) + '</b></span>' +
        '<span class="cp-chip apex"><span class="cp-gem">◆</span><b>' + (G.cp ? G.cp.apex : 0) + '</b></span>' +
      '</div>';
    var actions =
      '<div class="top-actions">' +
        '<button class="btn btn-primary" data-action="new-game" title="开始新对局">' + UI.icon('play') + '<span class="btn-label">新对局</span></button>' +
        '<button class="btn" data-action="open-editor" title="单位与规则编辑">' + UI.icon('sliders') + '<span class="btn-label hide-md">编辑</span></button>' +
        '<button class="btn" data-action="open-batch" title="AI 批量推演">' + UI.icon('chart') + '<span class="btn-label hide-md">批量</span></button>' +
        '<button class="btn" data-action="open-help" title="规则说明">' + UI.icon('book') + '<span class="btn-label hide-md">规则</span></button>' +
        '<button class="btn fx-toggle' + (UI.settings.sound !== false ? ' is-on' : '') + '" data-action="toggle-sound" title="音效开关（WebAudio 合成；不影响规则）">' + UI.icon(UI.settings.sound !== false ? 'volume' : 'mute') + '<span class="btn-label hide-md">音效</span></button>' +
        '<button class="btn fx-toggle' + (UI.settings.motion !== false ? ' is-on' : '') + '" data-action="toggle-motion" title="打击感动效开关（关闭后无动画、不阻塞操作）">' + UI.icon('motion') + '<span class="btn-label hide-md">动效</span></button>' +
      '</div>';
    var commandChip = UI.commandTopbarHtml ? UI.commandTopbarHtml(G) : '';
    el.innerHTML = brand + scn + status + vpBlock + cp + commandChip + '<div class="top-spacer"></div>' + actions;
  };

  /* ============================== 首页 ============================== */
  UI.renderHome = function () {
    var el = UI.$('#home'); if (!el) return;
    var c = UI.content;
    if (!c) {
      el.innerHTML = '<div class="home-empty"><h2>内容数据未加载</h2><p>没有找到 <code>js/content.js</code> 提供的 <code>WG_CONTENT</code>。请确认文件存在、没有被浏览器拦截，然后刷新页面。</p>' +
        '<p>如果刚修改过内容，可以在编辑器里选择「恢复默认内容」。</p></div>';
      return;
    }
    var meta = c.meta || {};
    var scenarios = c.scenarios || [];
    var units = Object.keys(c.units || {}).length;
    var abilities = Object.keys(c.abilities || {}).length;
    var stored = UI.contentMeta.source === 'local';
    var scnCards = scenarios.map(function (s) {
      var camp = s.campaign || {};
      var arenas = Object.keys(s.arenas || {}).length;
      var modeIcon = s.mode === 'orbit' ? 'orbit' : s.mode === 'linked' ? 'layers' : s.mode === 'theater' ? 'flag' : 'crosshair';
      var diffClass = s.difficulty === '硬核' ? 'diff-hard' : (s.difficulty === '进阶' ? 'diff-mid' : '');
      return '<button class="scn-card mode-' + UI.esc(s.mode || 'tactical') + '" data-action="start-scenario" data-scenario="' + UI.attr(s.id) + '">' +
        '<span class="scn-top"><span class="mode-badge mode-' + UI.esc(s.mode || 'tactical') + '">' + UI.icon(modeIcon) + UI.esc(UI.modeName(s.mode)) + '</span>' +
        '<span class="diff-badge ' + diffClass + '">' + UI.esc(s.difficulty || '标准') + '</span>' +
        (arenas > 1 ? '<span class="diff-badge">' + arenas + ' 战场联动</span>' : '') + '</span>' +
        '<span class="scn-name">' + UI.esc(s.name || s.id) + '</span>' +
        '<span class="scn-tag">' + UI.esc(s.tagline || s.desc || '') + '</span>' +
        '<span class="scn-meta"><span>' + UI.icon('clock') + ' ' + (camp.maxRounds || '—') + ' 回合</span><span>' + UI.icon('target') + ' ' + (camp.vpToWin || '—') + ' VP 获胜</span><span>' + UI.icon('users') + ' ' + UI.esc(s.mode === 'linked' ? '三层联动' : UI.modeName(s.mode)) + '</span></span>' +
        '<span class="scn-cta">开始推演' + UI.icon('arrow-right') + '</span>' +
      '</button>';
    }).join('');
    var tagline = meta.tagline || '黑棱帝国的钢铁阵列，对高高萌联合体的合成人。';
    var refreshInfo = UI.contentNeedsRefresh ? UI.contentNeedsRefresh() : null;
    var refreshBanner = refreshInfo
      ? '<div class="home-note warn">' + UI.icon('alert') +
          '<div><b>本地内容为旧版 v' + UI.esc(refreshInfo.stored) + '</b>，默认内容已更新到 <b>v' + UI.esc(refreshInfo.current) + '</b>（v0.29：防空导弹自带永远警戒（无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填）；速射高炮仍需 1 AP 开警戒；任何形态 / 层间转场（ground↔air / air↔space / ground↔space 等，视为经过空中）都触发防空导弹警戒射击；导弹命中空中目标（含天使之羽）的范围伤害只在空中结算（空中溅射），不伤地面单位（含相邻地面合成人）；保留 v0.28：防空车「防空导弹」85 命中 / 射程 24 / 范围伤害 5（被刀劈后仅范围 5）；地面↔太空转场时，处于警戒的防空车用防空导弹对转场中的单位警戒射击一次（−10 命中、开火后解除警戒；其他转场仍不触发）；天使之羽新技能「过载机动」2 AP / 闪避 +40（55→95）/ 持续到下一轮结束 / 冷却 2（常规攻击命中压到 5% 下限；必中与激光无掩体 100% 不变）；保留 v0.27：相邻敌方远程惩罚（远程攻击者相邻敌方、目标不贴身 → 命中 −10）；天使之羽 AP 3→4、近战攻击 1→2 AP、移动后下一次近战 −1 AP（只作用于下一次行动，再移动可刷新）、可穿同层敌方单位所在格（进入敌占格移动力 ×2）；保留 v0.26：移动耗 AP（非舰每次 1；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动）；圣骑反 Angel（圣裁光矛 28/65 AP2、圣盾重锤 27/80 AP2；对天使 +20 命中/全额、非天使 ×0.25；圣印：命中 Angel 下次 AP−1 最多 −2；围猎 R2/−15）；重武器 steadyAim 未移动命中 +15；保留 v0.25 轨道炮船（orbit 8/8、linked orbit 6/6）；保留 v0.24 航母 hangar 2→1（HP100/盾50/维修0/轨道力2；开局只放飞 1 架战机）；圣骑回 2 台（tactical@28,12/@30,12、theater@32,14/@33,13、linked 战区@34,14/@35,13、linked 战术@31,4/@30,12）；Apex 各 +1 apex_mage（tactical@5,12、theater@6,15、linked 战区@8,14、linked 战术@5,13）；编成 tutorial 6/1、tactical 21/8、theater 31/9、orbit 8/7 轨道力13、linked 战区 18/8、linked 战术 9/5、linked orbit 6/5 轨道力10:3；保留 v0.21 航母 120/70/AP3/机库/维修/释放、圣骑移速 10/12/14、机器人 HP8/2×5=10/60；保留 v0.20 Angel「跳帮」（2AP/0CP/射程1；近战累计≥舰最大HP 1/4；跳帮中不可选中；下回合舰毁；提前毁释放）；太空战机 orbitPower 0；orbit/linked orbit 各 +1 护卫（orbit 帝国 9/轨道力 14、linked orbit 帝国 7/轨道力 11:3）；新增「突击机器人」；保留 v0.19 舰船对空/太空 +10、v0.18 轨道太空战机 2→1（各留 (18,8)）；保留 v0.17 步兵单次上限 5、步枪班 HP10（三刀）/重武器班 HP8（两刀）、太空战机（闪60/移20/fighter；接近 +15 命中、被远离 −20 命中、交叉火力支援）；保留 v0.16 舰船对空/太空 +20、v0.15 陆行巡洋舰 HP70/盾25；v0.14：舰船新数值——巡洋 100/60、护卫 70/40、缴获 60/30、炮船 24/8、歼击舰 20/10；CIWS 10×6=60；主炮 minRange 5/4/4/3；Angel 分域 55/14·65/16·75/18、近战 35 必中/对舰无视护盾/无限；陆行巡洋舰广域护盾 40/半径3；步兵单次上限 12/受伤火力下降；委以重任 3CP/0AP/每单位一次/+2AP；保留 v0.13 轨道防御/受损据点/战舰 0AP/移动分离）。旧存档仍可使用，但缺少的新字段按无新机制兼容；如需载入新版规则与数值，请在编辑器点「恢复默认」——<b>不会自动删除</b>本地内容。</div>' +
          '<button class="btn btn-ghost btn-sm" data-action="open-editor">打开编辑器</button>' +
        '</div>'
      : '';
    var ignoredBanner = UI.contentMeta.ignoredLegacy
      ? '<div class="home-note warn">' + UI.icon('alert') +
          '<div><b>检测到旧版内容存档（v28 或更早），已忽略</b>，当前使用 <b>v0.29 默认内容</b>（v0.29：防空导弹自带永远警戒（无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填）；速射高炮仍需 1 AP 开警戒；任何形态 / 层间转场（ground↔air / air↔space / ground↔space 等，视为经过空中）都触发防空导弹警戒射击；导弹命中空中目标（含天使之羽）的范围伤害只在空中结算（空中溅射），不伤地面单位（含相邻地面合成人）；保留 v0.28：防空车「防空导弹」85 命中 / 射程 24 / 范围伤害 5（被刀劈后仅范围 5）；地面↔太空转场时，处于警戒的防空车用防空导弹对转场中的单位警戒射击一次（−10 命中、开火后解除警戒；其他转场仍不触发）；天使之羽新技能「过载机动」2 AP / 闪避 +40（55→95）/ 持续到下一轮结束 / 冷却 2（常规攻击命中压到 5% 下限；必中与激光无掩体 100% 不变）；保留 v0.27：相邻敌方远程惩罚（远程攻击者相邻敌方、目标不贴身 → 命中 −10）；天使之羽 AP 3→4、近战攻击 1→2 AP、移动后下一次近战 −1 AP（只作用于下一次行动，再移动可刷新）、可穿同层敌方单位所在格（进入敌占格移动力 ×2）；保留 v0.26：移动耗 AP（非舰每次 1；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动）；圣骑反 Angel（圣裁光矛 28/65 AP2、圣盾重锤 27/80 AP2；对天使 +20 命中/全额、非天使 ×0.25；圣印：命中 Angel 下次 AP−1 最多 −2；围猎 R2/−15）；重武器 steadyAim 未移动命中 +15；保留 v0.25 轨道炮船（orbit 8/8、linked orbit 6/6）；保留 v0.24 航母 hangar 2→1（HP100/盾50/维修0/轨道力2；开局只放飞 1 架战机）；圣骑回 2 台（tactical@28,12/@30,12、theater@32,14/@33,13、linked 战区@34,14/@35,13、linked 战术@31,4/@30,12）；Apex 各 +1 apex_mage（tactical@5,12、theater@6,15、linked 战区@8,14、linked 战术@5,13）；编成 tutorial 6/1、tactical 21/8、theater 31/9、orbit 8/7 轨道力13、linked 战区 18/8、linked 战术 9/5、linked orbit 6/5 轨道力10:3；保留 v0.21 航母 120/70/AP3/机库/维修/释放、圣骑移速 10/12/14、机器人 HP8/2×5=10/60；保留 v0.20 Angel「跳帮」（2AP/0CP/射程1；近战累计≥舰最大HP 1/4；跳帮中不可选中；下回合舰毁；提前毁释放）；太空战机 orbitPower 0；orbit/linked orbit 各 +1 护卫（orbit 帝国 9/轨道力 14、linked orbit 帝国 7/轨道力 11:3）；新增「突击机器人」；保留 v0.19 舰船对空/太空 +10、v0.18 轨道太空战机 2→1（各留 (18,8)）；保留 v0.17 步兵单次上限 5、步枪班 HP10（三刀）/重武器班 HP8（两刀）、太空战机（闪60/移20/fighter；接近 +15 命中、被远离 −20 命中、交叉火力支援）；保留 v0.16 舰船对空/太空 +20、v0.15 陆行巡洋舰 HP70/盾25；v0.14 舰船新数值/CIWS 10×6/主炮 min；Angel 分域与近战 35 必中/对舰无视盾/无限；陆行巡洋舰广域护盾 40/半径3；步兵上限 5/火力下降；委以重任 3CP/0AP/每单位一次/+2AP；保留 v0.13 轨道防御/受损据点/战舰 0AP/移动分离）。旧版自定义修改不会自动迁移；如需保留旧修改，请使用旧版导出的 JSON（详见文档）。<b>旧存档仍保留在本机，未被删除。</b></div>' +
          '<button class="btn btn-ghost btn-sm" data-action="open-editor">打开编辑器</button>' +
        '</div>'
      : '';
    el.innerHTML =
      '<div class="home-inner">' +
        refreshBanner +
        ignoredBanner +
        '<section class="hero">' +
          '<div class="hero-copy">' +
            '<div class="hero-kicker">星际不对称兵棋 · 三层联动 · 离线推演</div>' +
            '<h1>星海<span class="grad">推演</span></h1>' +
            '<p class="hero-sub"><b>' + UI.esc(tagline) + '</b><br><span class="c">黑棱帝国</span>以舰队、火力与增援体系作战；<span class="a">高萌联合体的合成人</span>以个体伟力撕开战线。轨道、战区、战术三层联动 —— 每一次占点与击毁，都会改写整场战役。</p>' +
            '<div class="hero-tags"><span class="chip concord">轨道制权 · 轨道轰炸</span><span class="chip gold">坠舰 · 陨星之手</span><span class="chip apex">战区通道 · 战术增援</span><span class="chip plain">人机 / 热座 / AI 观战</span></div>' +
            '<div class="hero-actions">' +
              '<button class="btn btn-primary btn-lg" data-action="new-game">' + UI.icon('play') + '开始推演</button>' +
              '<button class="btn btn-lg" data-action="open-help">' + UI.icon('book') + '规则说明</button>' +
              '<button class="btn btn-ghost btn-lg" data-action="open-editor">' + UI.icon('sliders') + '自定义单位与规则</button>' +
            '</div>' +
            '<div class="hero-stats">' +
              '<div class="hero-stat"><b>' + scenarios.length + '<span class="u">个</span></b><span>想定战役</span></div>' +
              '<div class="hero-stat"><b>' + units + '<span class="u">种</span></b><span>单位模板</span></div>' +
              '<div class="hero-stat"><b>' + abilities + '<span class="u">项</span></b><span>战术技能</span></div>' +
              '<div class="hero-stat"><b>3<span class="u">层</span></b><span>轨道 · 战区 · 战术</span></div>' +
            '</div>' +
          '</div>' +
          '<div class="hero-art" aria-hidden="true">' +
            '<div class="hero-art-grid"></div>' +
            '<div class="layers-visual">' +
              '<div class="lv lv-orbit"><div class="lv-icon">' + UI.icon('orbit') + '</div><div class="lv-text"><b>轨道层</b><span>舰船对决 · 朝向射界 · 护盾 · 制轨权</span></div><span class="lv-tag">ORBIT</span></div>' +
              '<div class="lv-link"><i></i><span>舰船被击毁 → 坠舰进入大气层</span></div>' +
              '<div class="lv lv-theater"><div class="lv-icon">' + UI.icon('flag') + '</div><div class="lv-text"><b>战区层</b><span>大规模会战 · 据点 VS · 增援通道</span></div><span class="lv-tag">THEATER</span></div>' +
              '<div class="lv-link second"><i></i><span>控制增援通道 → 己方预备队入场</span></div>' +
              '<div class="lv lv-tactical"><div class="lv-icon">' + UI.icon('crosshair') + '</div><div class="lv-text"><b>战术层</b><span>小队对决 · 掩体视线 · 技能与增援</span></div><span class="lv-tag">TACTICAL</span></div>' +
              '<div class="ha-factions"><span class="ha-faction concord"><span class="sw"></span>黑棱帝国 · 科技体系军队</span><span class="ha-faction apex"><span class="sw"></span>高萌联合体 · 合成人</span></div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<section class="home-section">' +
          '<div class="home-section-head"><div><h2>' + UI.icon('flag') + '选择想定</h2><p>点击想定卡片即可进入新对局设置；也可以直接使用默认配置开战。</p></div><button class="btn btn-ghost btn-sm" data-action="new-game">自定义对局' + UI.icon('arrow-right') + '</button></div>' +
          '<div class="scn-grid">' + scnCards + '</div>' +
        '</section>' +
        '<section class="home-section">' +
          '<div class="home-section-head"><div><h2>' + UI.icon('zap') + '不止于对局</h2><p>不想写代码，也能把整套规则改成自己的兵棋。</p></div></div>' +
          '<div class="feature-grid">' +
            '<button class="feature-card" data-action="open-editor"><span class="fc-ic">' + UI.icon('sliders') + '</span><span><h3>可视化编辑器</h3><p>单位属性、大小、射界、武器与技能，规则开关与数值，全部改完立即生效；改动保存在本机，可导入导出 JSON。</p></span></button>' +
            '<button class="feature-card" data-action="open-batch"><span class="fc-ic">' + UI.icon('chart') + '</span><span><h3>批量推演统计</h3><p>让两方 AI 连打 10～100 局，直接看胜率、平均回合、平均战损与关键事件统计，检验平衡性。</p></span></button>' +
            '<button class="feature-card" data-action="open-help"><span class="fc-ic">' + UI.icon('book') + '</span><span><h3>规则说明</h3><p>移动、朝向射界、视线掩体、压制、警戒、护盾护甲、CP / VP、轨道轰炸、坠舰与增援，一页看懂。</p></span></button>' +
          '</div>' +
        '</section>' +
        '<div class="home-foot"><span>内容版本 ' + UI.esc(meta.version || '—') + '</span><span class="dot"></span><span>' + (stored ? '当前使用本地保存的自定义内容（可在编辑器中恢复默认）' : '当前使用默认内容') + '</span><span class="dot"></span><span>全部数据保存在本机浏览器，离线可用</span>' +
          (stored ? '<button class="btn btn-ghost btn-xs" data-action="open-editor">查看修改</button>' : '') +
        '</div>' +
      '</div>';
  };

  /* ============================== 派生数据 ============================== */
  UI.computeDerived = function () {
    var G = UI.state.game;
    var d = {
      sel: null, actionable: false, blockReason: '', weapons: [], abilities: [],
      reachable: [], reachKeys: {}, attackTargets: {}, attackByHex: {}, hitByUid: {},
      abilityTargets: [], abilityByArena: {}, abilityKeys: {}, anyGround: false, currentAbility: null,
      /* 多域（v0.2） */
      domains: [], form: null, transition: null, switchInfo: null, domainSwitchOptions: [],
      domainTargetsByArena: {}, domainKeys: {}, domainCurrentOption: null, domainToDomain: null, domainEligibleArenas: [],
      entryHexes: [], reinforceTemplate: null, canReinforce: {}, phaseArena: null, tabArena: null,
      orbital: null, objectives: [], pendingWrecks: []
    };
    if (!G) return d;
    d.phaseArena = G.arenas[G.phase] || null;
    d.tabArena = G.arenas[UI.state.tab] || null;
    d.orbital = (WG.getOrbitalControl ? WG.getOrbitalControl(G) : null) || null;
    d.objectives = (d.tabArena && WG.getObjectiveStatuses ? WG.getObjectiveStatuses(G, UI.state.tab) : []) || [];
    d.pendingWrecks = (G.pendingWrecks || []).slice();
    var sel = UI.state.selectedUid ? WG.getUnit(G, UI.state.selectedUid) : null;
    if (UI.state.selectedUid && !sel) { UI.state.selectedUid = null; UI.state.mode = null; }
    d.sel = sel;
    d.actionable = !!(sel && UI.isActionable(sel));
    d.blockReason = sel ? UI.actionBlockReason(sel) : '';
    if (sel) {
      var selTpl = UI.gUnitDef(sel);
      d.domains = UI.unitDomains(sel.domains && sel.domains.length ? sel : selTpl);
      d.form = UI.unitForm(sel.domain ? sel : selTpl);
      d.transition = UI.transitionOf(sel, selTpl);
      d.airAltitude = sel.airAltitude != null ? sel.airAltitude : (selTpl.airAltitude != null ? selTpl.airAltitude : (selTpl.altitude != null ? selTpl.altitude : 1));
      if (d.actionable && WG.getDomainSwitches) {
        try { d.switchInfo = WG.getDomainSwitches(G, sel.uid) || null; } catch (e) { d.switchInfo = null; }
      }
      var wl = sel.weapons || [];
      var selWeaponsTpl = selTpl.weapons || [];
      for (var wi = 0; wi < wl.length; wi++) {
        var w = wl[wi] || {};
        var tplW = selWeaponsTpl[wi] || {};
        var used = !!(sel.weaponUsed && sel.weaponUsed[wi]);
        /* v0.27：行动点动态化 —— 优先 WG.getAttackCost（含近战 2AP / 移动后下一次近战 −1），回退 w.apCost（再回退模板 apCost / 1） */
        var apCost = w.apCost != null ? w.apCost : (tplW.apCost != null ? tplW.apCost : 1);
        var baseApCost = apCost, meleeDiscount = 0, afterMove = false;
        var isMeleeW = !!(w.melee === true || tplW.melee === true || Number(w.range != null ? w.range : tplW.range) <= 1);
        var costFromEngine = false, costInfo = null;
        try {
          if (WG.getAttackCost) {
            costInfo = WG.getAttackCost(G, sel.uid, wi);
            if (costInfo && costInfo.ok) {
              apCost = Number(costInfo.cost); baseApCost = Number(costInfo.baseCost != null ? costInfo.baseCost : apCost);
              meleeDiscount = Math.max(0, Number(costInfo.discount) || 0); afterMove = !!costInfo.afterMove;
              if (costInfo.melee != null) isMeleeW = !!costInfo.melee;
              if (!isFinite(apCost)) apCost = baseApCost;
              costFromEngine = true;
            }
          }
        } catch (e) { costInfo = null; costFromEngine = false; }
        if (!costFromEngine) { baseApCost = apCost; meleeDiscount = 0; afterMove = false; }
        var ammo = UI.weaponAmmo(sel, w, wi, tplW);
        var laser = UI.weaponIsLaser(sel, wi, w, tplW);
        var ammoZero = !ammo.infinite && ammo.left <= 0;
        var cdUntil = (sel.weaponCooldown && sel.weaponCooldown[wi] != null) ? Number(sel.weaponCooldown[wi]) : -1;
        var cooling = !!(w.cooldown && cdUntil >= G.round);
        var item = { index: wi, weapon: w, used: used, apCost: apCost, baseApCost: baseApCost, meleeDiscount: meleeDiscount, afterMove: afterMove, melee: isMeleeW, costFromEngine: costFromEngine, apOk: sel.ap >= apCost, targets: [], legal: false, ammo: ammo, laser: laser, ammoZero: ammoZero, cooling: cooling, cdUntil: cdUntil };
        if (d.actionable && !used && item.apOk && !ammoZero && !cooling) {
          try { item.targets = WG.getAttackTargets(G, sel.uid, wi) || []; } catch (e) { item.targets = []; }
        }
        item.legal = item.targets.length > 0;
        d.weapons.push(item);
      }
      if (d.actionable && WG.getLegalAbilities) {
        try { d.abilities = WG.getLegalAbilities(G, sel.uid) || []; } catch (e) { d.abilities = []; }
      } else {
        var selArenaNow = G.arenas[sel.arenaId];
        d.abilities = (sel.abilities || []).map(function (id) {
          var abd = UI.gAbilityDef(id) || { name: id, desc: '' };
          var rsn = '';
          if (abd.groundOnly && selArenaNow && (selArenaNow.type === 'orbit' || selArenaNow.type === 'space')) rsn = '仅地面战场可用';
          return { id: id, ability: abd, ok: false, reason: rsn, cooldown: (sel.cooldowns && sel.cooldowns[id]) || 0 };
        });
      }
      d.canMove = UI.canUnitMove ? UI.canUnitMove(G, sel) : false;
      if (d.actionable) {
        try { d.reachable = WG.getReachable(G, sel.uid) || []; } catch (e) { d.reachable = []; }
        d.reachable.forEach(function (h) { d.reachKeys[h.x + ',' + h.y] = h; });
      } else {
        d.reachable = [];
      }
      // 攻击目标索引（仅当前战场 = 单位所在战场时地图才用得到）
      if (UI.state.mode && UI.state.mode.kind === 'attack' && d.actionable) {
        var wi2 = UI.state.mode.weaponIndex;
        var wd = d.weapons[wi2];
        if (wd) {
          wd.targets.forEach(function (t) {
            d.attackTargets[t.targetUid] = t;
            d.hitByUid[t.targetUid] = t.hitChance;
            var tu = WG.getUnit(G, t.targetUid);
            /* v0.7 #9：目标单位的全部 footprint 格都可点（任意格 = 选该目标；同格多单位按 uid 优先） */
            if (tu) UI.unitCells(tu).forEach(function (c) { d.attackByHex[c.x + ',' + c.y] = t; });
          });
        }
      }
      if (UI.state.mode && UI.state.mode.kind === 'ability' && d.actionable) {
        var abId = UI.state.mode.abilityId;
        var abDef = sel.abilities && sel.abilities.indexOf(abId) >= 0 ? UI.gAbilityDef(abId) : null;
        var legalAb = null;
        for (var ai = 0; ai < d.abilities.length; ai++) if (d.abilities[ai].id === abId) legalAb = d.abilities[ai];
        if (!abDef || !legalAb || !legalAb.ok) {
          UI.state.mode = null;
        } else {
          d.currentAbility = abDef;
          d.anyGround = abDef.targetArena === 'anyGround';
          try { d.abilityTargets = WG.getAbilityTargets(G, sel.uid, abId) || []; } catch (e) { d.abilityTargets = []; }
          d.sabotageMode = !!(UI.isSabotageAbility && UI.isSabotageAbility(abDef));
          d.sabotageVp = UI.vpRules ? UI.vpRules(G).sabotage : 3;
          d.abilityTargets.forEach(function (t) {
            /* v0.11：断点目标可能只带 objectiveId；补齐据点坐标（x,y）用于高亮/点击 */
            if ((t.x == null || t.y == null) && t.objectiveId) {
              var aObj = G.arenas[t.arenaId];
              var oObj = aObj ? (aObj.objectives || []).filter(function (o) { return o.id === t.objectiveId; })[0] : null;
              if (oObj) { t.x = oObj.x; t.y = oObj.y; }
            }
            var k = t.arenaId + ',' + t.x + ',' + t.y;
            d.abilityKeys[k] = t;
            if (!d.abilityByArena[t.arenaId]) d.abilityByArena[t.arenaId] = [];
            d.abilityByArena[t.arenaId].push(t);
          });
        }
      }
      /* 多域转场的选格模式：目标领域 + 可落点（可跨战场，如 space → orbit / ground → theater/tactical） */
      if (UI.state.mode && UI.state.mode.kind === 'domain' && d.actionable) {
        var sw = d.switchInfo;
        if (!sw || !sw.ok || !Array.isArray(sw.options) || !WG.switchDomain) {
          UI.state.mode = null;
        } else {
          var wantDom = UI.state.mode.toDomain;
          var domOpts = sw.options.filter(function (o) { return o && o.toDomain === wantDom && Array.isArray(o.targets) && o.targets.length; });
          if (!domOpts.length) {
            UI.state.mode = null;
          } else {
            d.domainSwitchOptions = domOpts;
            d.domainToDomain = wantDom;
            d.domainTargetsByArena = {};
            d.domainKeys = {};
            d.deepActive = false; d.deepZones = null; d.deepDomain = null; d.deepSide = sel.side; d.deepFallback = []; d.deepWatchers = [];
            var selDeep = UI.isDeepStrike ? UI.isDeepStrike(sel) : false;
            domOpts.forEach(function (o) {
              /* 深降：引擎 getDomainSwitches 已只列“敌警戒射程外”的安全格；这里只额外算禁入区用于显示（不覆盖引擎结果，避免口径差误删） */
              if (selDeep && o.arenaId !== sel.arenaId) {
                var domArr = UI.state.mode.toDomain === 'space' ? 'space' : (UI.state.mode.toDomain === 'air' ? 'air' : 'ground');
                var dz = UI.deepStrikeZones(G, o.arenaId, domArr, sel.side);
                if (!d.deepZones) d.deepZones = {};
                d.deepZones[o.arenaId] = dz.covered;
                d.deepWatchers = dz.watchers || [];
                d.deepActive = true; d.deepDomain = domArr;
              }
              d.domainTargetsByArena[o.arenaId] = o.targets;
              o.targets.forEach(function (t) { d.domainKeys[o.arenaId + ',' + t.x + ',' + t.y] = { arenaId: o.arenaId, x: t.x, y: t.y }; });
            });
            d.domainEligibleArenas = domOpts.map(function (o) {
              var aa = G.arenas[o.arenaId];
              return { arenaId: o.arenaId, arenaName: o.arenaName || (aa && aa.name) || o.arenaId, arenaType: o.arenaType || (aa && aa.type) || '' };
            });
            d.domainCurrentOption = domOpts.filter(function (o) { return o.arenaId === UI.state.tab; })[0] || null;
          }
        }
      }
    }
    // 增援信息（当前活跃方 / 双方路线状态）
    ['concord', 'apex'].forEach(function (s) {
      d.canReinforce[s] = null;
      var humanTurn = !G.winner && G.activeSide === s && (G.humanSides || []).indexOf(s) >= 0 && !UI.isAiTurn();
      if (humanTurn && WG.canReinforce) {
        try { d.canReinforce[s] = WG.canReinforce(G, s); } catch (e) { d.canReinforce[s] = null; }
      }
    });
    if (UI.state.mode && UI.state.mode.kind === 'reinforce') {
      var m = UI.state.mode;
      var can = d.canReinforce[m.side];
      var tpl = can && can.ok && can.templates ? can.templates.filter(function (t) { return t.index === m.reserveIndex; })[0] : null;
      if (!tpl || !tpl.entryHexes || !tpl.entryHexes.length) {
        UI.state.mode = null;
      } else {
        d.reinforceTemplate = tpl;
        d.entryHexes = tpl.entryHexes.slice();
        /* v0.9：深降模板（deepStrike）增援 → 任意安全合法格；显示禁入区并过滤 */
        var rtDef = UI.gUnitDef({ type: tpl.type }); var rDeep = !!(tpl.deepStrike || (rtDef && rtDef.deepStrike));
        if (rDeep && UI.deepStrikeZones) {
          var rDom = tpl.domain || 'ground';
          var dzR = UI.deepStrikeZones(G, G.phase, rDom, m.side);
          d.deepActive = true; d.deepDomain = rDom; d.deepSide = m.side; d.deepZones = {}; d.deepZones[G.phase] = dzR.covered; d.deepWatchers = dzR.watchers || []; d.deepFallback = [];
          /* 引擎 canReinforce 已为 deepStrike 模板给出“任意安全合法格” entryHexes；直接使用，禁入区仅用于显示 */
        }
      }
    }
    // 没有选中单位时，攻击 / 技能 / 转场目标模式自动取消
    if (UI.state.mode && (UI.state.mode.kind === 'attack' || UI.state.mode.kind === 'ability' || UI.state.mode.kind === 'domain') && !sel) UI.state.mode = null;
    return d;
  };

  /* ============================== 对局主渲染 ============================== */
  UI.renderGame = function () {
    var G = UI.state.game;
    if (!G) { UI.renderAll(); return; }
    if (!G.arenas[UI.state.tab]) UI.state.tab = G.phase;

    // 阶段/轮次变化：自动切到当前阶段战场，取消目标选择
    if (UI.state.lastPhase !== G.phase || UI.state.lastRound !== G.round) {
      UI.state.lastPhase = G.phase;
      UI.state.lastRound = G.round;
      UI.state.tab = G.phase;
      UI.state.mode = null;
      UI.state.hoverHex = null;
    }
    if (UI.state.selectedUid && !WG.getUnit(G, UI.state.selectedUid)) {
      UI.state.selectedUid = null; UI.state.mode = null;
    }
    UI.state.derived = UI.computeDerived();
    UI.renderTopbar();
    UI.renderArenaBar();
    UI.renderMap();
    UI.renderSidebar();
    UI.renderHint();
    UI.renderLog();
    UI.applyLogCollapse();
    if (UI.syncMissionToasts) { try { UI.syncMissionToasts(G); } catch (e) { /* 任务提示失败不影响操作 */ } }
  };

  UI.applyLogCollapse = function () {
    var panel = UI.$('#log-panel');
    if (!panel) return;
    panel.classList.toggle('is-collapsed', !!UI.state.logCollapsed);
    var btn = panel.querySelector('.log-toggle');
    if (btn && !btn.firstChild) btn.innerHTML = UI.icon('chevron');
    if (btn) btn.title = UI.state.logCollapsed ? '展开事件日志' : '收起事件日志';
  };

  UI.renderAll = function () {
    var homeEl = UI.$('#home'); var workEl = UI.$('#work');
    var inGame = UI.state.view === 'game' && UI.state.game;
    if (homeEl) homeEl.hidden = !!inGame;
    if (workEl) workEl.hidden = !inGame;
    if (inGame) { UI.renderGame(); }
    else { UI.renderTopbar(); UI.renderHome(); }
  };

  /* ============================== 战场标签栏 ============================== */
  UI.renderArenaBar = function () {
    var el = UI.$('#arena-bar'); if (!el) return;
    var G = UI.state.game; var d = UI.state.derived || UI.computeDerived();
    var order = (G.arenaOrder || []).filter(function (aid) { return !!G.arenas[aid]; });
    var tabs = order.map(function (aid) {
      var a = G.arenas[aid];
      var iconName = a.type === 'orbit' ? 'orbit' : a.type === 'theater' ? 'flag' : 'crosshair';
      var isPhase = aid === G.phase;
      var isActive = aid === UI.state.tab;
      var targetsHere = 0;
      if (UI.state.mode && UI.state.mode.kind === 'ability' && d.abilityByArena[aid]) targetsHere = d.abilityByArena[aid].length;
      if (UI.state.mode && UI.state.mode.kind === 'domain' && d.domainTargetsByArena && d.domainTargetsByArena[aid]) targetsHere = d.domainTargetsByArena[aid].length;
      var dot = targetsHere > 0 ? '<span class="tab-target-dot" title="有可选落点/目标"></span>' : '';
      return '<button class="arena-tab' + (isActive ? ' is-active' : '') + (isPhase ? ' is-phase' : '') + '" data-action="switch-arena" data-arena="' + UI.attr(aid) + '" title="' + UI.attr((a.name || UI.arenaTypeName(a.type)) + (isPhase ? ' · 当前阶段' : ' · 仅供查看')) + '">' +
        '<span class="tab-ic">' + UI.icon(iconName) + '</span>' +
        '<span class="tab-text"><span class="tab-name">' + UI.esc(UI.arenaTypeName(a.type)) + (isPhase ? ' <span class="tab-now">当前</span>' : '') + '</span><span class="tab-arena">' + UI.esc(a.name || '') + '</span></span>' +
        dot + '</button>';
    }).join('');
    var tools = '';
    if (!G.winner && (UI.isAiTurn() || UI.state.ai.running)) {
      var side = G.activeSide;
      var paused = UI.state.ai.paused;
      if (!UI.aiAvailable()) {
        tools += '<span class="ai-control is-paused" title="未找到 js/ai.js">' + '<span class="ai-dot"></span><span class="ai-label"><b>AI 模块未加载</b><span>无法自动行动</span></span></span>';
      } else {
        var sp = UI.settings.speed;
        var speeds = [1, 2, 4, 999].map(function (s) {
          return '<button class="speed-btn' + (sp === s ? ' is-on' : '') + '" data-action="speed" data-speed="' + s + '" title="AI 行动间隔：' + (s === 999 ? '瞬时完成（仍让出界面响应）' : '每单位约 ' + (s === 1 ? '0.5' : s === 2 ? '0.2' : '0.07') + ' 秒') + '">' + UI.speedLabel(s) + '</button>';
        }).join('');
        var label = paused ? 'AI 已暂停' : 'AI 行动中';
        var sub = UI.sideName(side) + ' · ' + UI.doctrineLabel(side) + (UI.state.ai.stalled ? ' · 已停滞' : '');
        tools += '<div class="ai-control' + (paused ? ' is-paused' : '') + '">' +
          '<span class="ai-dot"></span><span class="ai-label"><b>' + label + '</b><span>' + UI.esc(sub) + '</span></span>' +
          '<span class="speed-group">' + speeds + '</span>' +
          '<button class="ai-pause-btn" data-action="ai-pause" title="' + (paused ? '继续 AI 行动' : '暂停 AI 行动') + '">' + UI.icon(paused ? 'play' : 'pause') + '</button>' +
          '</div>';
      }
    }
    el.innerHTML = '<div class="arena-tabs">' + tabs + '</div><div class="arena-tools">' + tools + '</div>';
  };

  /* ============================== 地图 ============================== */
  function hexPoints(cx, cy, s) {
    var pts = [];
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 180 * (60 * i - 90);
      pts.push((cx + Math.cos(a) * s).toFixed(2) + ',' + (cy + Math.sin(a) * s).toFixed(2));
    }
    return pts.join(' ');
  }
  UI._hexPoints = hexPoints;

  /* ============================== v0.5：打击感（动画 + WebAudio 合成音效；不阻塞、不改规则） ============================== */
  UI.fxPoint = function (x, y) {
    var wrap = UI.$('#map-wrap'), svg = UI.$('.map-svg'), geom = UI.state.mapGeom;
    if (!wrap || !svg || !geom) return null;
    var p = geom.centers[x + ',' + y]; if (!p) return null;
    var sr = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    if (!sr.width || !wr.width) return null;
    return { x: sr.left - wr.left + (p.x * geom.size + geom.tx) * sr.width / geom.svgW, y: sr.top - wr.top + (p.y * geom.size + geom.ty) * sr.height / geom.svgH, s: geom.size * sr.width / geom.svgW };
  };
  UI.fxLayer = function () {
    var wrap = UI.$('#map-wrap'); if (!wrap) return null;
    var l = wrap.querySelector('#fx-layer');
    if (!l) { l = document.createElement('div'); l.id = 'fx-layer'; wrap.appendChild(l); }
    return l;
  };
  UI.fxShake = function (strong) {
    var st = UI.$('.map-stage') || UI.$('#map-wrap'); if (!st) return;
    st.classList.remove('fx-shake', 'fx-shake-strong'); void st.offsetWidth;
    st.classList.add(strong ? 'fx-shake-strong' : 'fx-shake');
    setTimeout(function () { st.classList.remove('fx-shake', 'fx-shake-strong'); }, 540);
  };
  UI.playFxQueue = function () {
    var q = UI.fxQueue || []; UI.fxQueue = [];
    if (!q.length || !UI.state.game) return;
    var layer = UI.fxLayer(); if (!layer) return;
    var G = UI.state.game;
    var motion = UI.fxOn();
    function pt(x, y) { return UI.fxPoint(x, y); }
    function addFx(cls, css, html, dur) { var d = document.createElement('div'); d.className = cls; d.style.cssText = css; d.innerHTML = html || ''; layer.appendChild(d); if (dur) setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, dur); }
    function tracer(a, b, cls) { if (!a || !b) return; var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx) * 180 / Math.PI; addFx('fx-tracer ' + (cls || ''), 'left:' + a.x.toFixed(1) + 'px;top:' + a.y.toFixed(1) + 'px;width:' + Math.max(2, len).toFixed(1) + 'px;transform:rotate(' + ang.toFixed(1) + 'deg);', '', 720); }
    function spark(p, cls) { if (!p) return; addFx('fx-spark ' + (cls || ''), 'left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px;', '', 560); }
    function ring(p, cls) { if (!p) return; addFx('fx-ring ' + (cls || ''), 'left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px;width:' + (p.s * 0.9).toFixed(1) + 'px;height:' + (p.s * 0.9).toFixed(1) + 'px;', '', 700); }
    function boom(p, cls) { if (!p) return; addFx('fx-boom ' + (cls || ''), 'left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px;width:' + (p.s * 1.3).toFixed(1) + 'px;height:' + (p.s * 1.3).toFixed(1) + 'px;', '', 900); }
    function floater(p, txt, cls, dy) { if (!p) return; addFx('fx-floater ' + (cls || ''), 'left:' + p.x.toFixed(1) + 'px;top:' + (p.y - 26 + (dy || 0)).toFixed(1) + 'px;', '<span>' + UI.esc(txt) + '</span>', 1500); }
    function trail(a, b) { if (!a || !b) return; var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx) * 180 / Math.PI; addFx('fx-trail', 'left:' + a.x.toFixed(1) + 'px;top:' + a.y.toFixed(1) + 'px;width:' + Math.max(2, len).toFixed(1) + 'px;transform:rotate(' + ang.toFixed(1) + 'deg);', '', 720); }
    q.forEach(function (fx) {
      try {
        if (fx.type === 'move') {
          UI.sfx('move'); if (!motion) return;
          var a = pt(fx.from[0], fx.from[1]), b = pt(fx.to[0], fx.to[1]);
          trail(a, b);
          if (a) addFx('fx-ghost', 'left:' + a.x.toFixed(1) + 'px;top:' + a.y.toFixed(1) + 'px;', '', 600);
          if (b) ring(b, 'fx-ring-soft');
        } else if (fx.type === 'formation') {
          var uf = WG.getUnit(G, fx.uid); if (!uf) return; var pf = pt(uf.x, uf.y);
          if (!motion) return; ring(pf, 'fx-ring-soft'); spark(pf, 'fx-spark-cyan');
        } else if (fx.type === 'attack') {
          var r = fx.result || {};
          var A = pt(fx.ax, fx.ay), T = pt(fx.tx, fx.ty);
          UI.sfx('shot');
          if (r.deflected) UI.sfx('deflect'); else if (r.hit && r.killed) UI.sfx('explode'); else if (r.hit) UI.sfx(r.shieldDamage > 0 ? 'shield' : 'hit'); else UI.sfx('miss');
          if (!motion) return;
          if (r.deflected) {
            tracer(A, T); spark(T, 'fx-spark-gold'); ring(T, 'fx-ring-gold');
            if (T) addFx('fx-slash', 'left:' + T.x.toFixed(1) + 'px;top:' + T.y.toFixed(1) + 'px;', '', 700);
            floater(T, '刀劈！仅范围 ' + (r.splash != null ? r.splash : ''), 'gold');
          } else if (r.hit) {
            tracer(A, T); spark(T, 'fx-spark-white'); ring(T, 'fx-ring');
            if (r.shieldDamage > 0) ring(T, 'fx-ripple');
            var bits = [];
            if (r.shieldDamage) bits.push('盾-' + r.shieldDamage);
            if (r.hpDamage) bits.push('HP-' + r.hpDamage);
            floater(T, (bits.join(' ') || '命中'), r.killed ? 'kill' : 'hit');
            if (r.killed || (r.hpDamage || 0) >= 10) UI.fxShake(true); else UI.fxShake(false);
            if (r.killed) { boom(T); floater(T, '击毁', 'kill', 20); }
          } else {
            tracer(A, T); spark(T, 'fx-spark-miss'); floater(T, '未命中', 'miss');
          }
          if (r.crossfirePenalty > 0) floater(T, '交叉火力 −' + r.crossfirePenalty, 'cross', 34);
          if (r.recoil && (r.recoil.fromX !== r.recoil.x || r.recoil.fromY !== r.recoil.y)) {
            var RA = pt(r.recoil.fromX, r.recoil.fromY), RB = pt(r.recoil.x, r.recoil.y);
            trail(RA, RB);
            if (RB) addFx('fx-thrust', 'left:' + RB.x.toFixed(1) + 'px;top:' + RB.y.toFixed(1) + 'px;', '', 600);
          }
        } else if (fx.type === 'ability') {
          var ab = fx.ab || {}, r2 = fx.result || {}, C = pt(fx.cx, fx.cy);
          var isLaser = ab.effect === 'orbitalLaser';
          var isOrb = ab.effect === 'strike' && !!(ab.damageByDistance || ab.requiresOrbitalControl);
          UI.sfx(isLaser ? 'laser' : (isOrb ? 'orbital' : 'explode'));
          if (!motion) return;
          if (C) {
            if (ab.effect === 'strike') {
              if (isOrb) {
                addFx('fx-beam', 'left:' + C.x.toFixed(1) + 'px;top:0;height:' + (C.y + 10).toFixed(1) + 'px;', '', 950);
                boom(C); ring(C, 'fx-ring-gold');
                setTimeout(function () { try { ring(C, 'fx-ring-gold'); } catch (e) {} }, 190);
                UI.fxShake(true);
              } else { ring(C, 'fx-ring'); if (ab.addTerrain) ring(C, 'fx-ring-gold'); }
            } else if (isLaser) {
              addFx('fx-beam', 'left:' + C.x.toFixed(1) + 'px;top:0;height:' + (C.y + 10).toFixed(1) + 'px;', '', 950);
              ring(C, 'fx-ring-gold'); UI.fxShake(true);
            } else ring(C, 'fx-ring');
          }
          (r2.reactions || []).forEach(function (rx) {
            if (!rx || !rx.moved) return;
            var a2 = pt(rx.fromX, rx.fromY), b2 = pt(rx.x, rx.y);
            trail(a2, b2);
            if (a2) addFx('fx-ghost gold', 'left:' + a2.x.toFixed(1) + 'px;top:' + a2.y.toFixed(1) + 'px;', '', 750);
            if (b2) floater(b2, '轨道规避 ' + rx.moved + ' 格', 'cross', -10);
          });
          (fx.victims || []).forEach(function (v) {
            var vu = WG.getUnit(G, v.uid); if (!vu) return;
            var pv = pt(vu.x, vu.y); if (!pv) return;
            floater(pv, '-' + v.damage, v.friendly ? 'friendly' : 'hit', -8);
            if (v.friendly) spark(pv, 'fx-spark-pink');
          });
        }
      } catch (e) { /* 打击感失败不影响规则 */ }
    });
  };

  /* v0.7：大地图缩放 / 平移（CSS transform；命中映射仍走 svg 实际 rect，自动兼容） */
  UI.applyMapTransform = function () {
    var svg = UI.$('.map-svg'), wrap = UI.$('#map-wrap'); if (!svg || !wrap) return;
    var z = Number(UI.state.mapZoom) || 1;
    var pan = UI.state.mapPan || { x: 0, y: 0 };
    svg.style.transformOrigin = '50% 50%';
    svg.style.transform = 'translate(' + (pan.x || 0).toFixed(1) + 'px,' + (pan.y || 0).toFixed(1) + 'px) scale(' + z.toFixed(3) + ')';
    var zc = wrap.querySelector('#map-zoom');
    if (!zc) {
      zc = document.createElement('div'); zc.id = 'map-zoom'; zc.className = 'map-zoom';
      zc.innerHTML = '<button type="button" class="mz-btn" data-action="map-zoom-out" title="缩小地图">−</button>' +
        '<button type="button" class="mz-btn mz-fit" data-action="map-zoom-fit" title="适配整张地图（全景）">适配</button>' +
        '<button type="button" class="mz-btn" data-action="map-zoom-in" title="放大地图">＋</button>' +
        '<span class="mz-label" id="map-zoom-label"></span>';
      wrap.appendChild(zc);
    }
    var lbl = zc.querySelector('#map-zoom-label');
    if (lbl) lbl.textContent = '×' + (Math.round(z * 100) / 100) + (UI.state.mapZoomMode === 'auto' ? ' 自动' : '');
    zc.classList.toggle('is-zoomed', z > 1.01);
  };
  UI.setMapZoom = function (z, mode) {
    z = UI.clamp(Number(z) || 1, 0.7, 3);
    UI.state.mapZoom = z; UI.state.mapZoomMode = mode || 'manual';
    if (z <= 1.001) UI.state.mapPan = { x: 0, y: 0 };
    UI.applyMapTransform();
    if (UI.clearHoverPreview) UI.clearHoverPreview();
  };

  UI.renderMap = function () {
    var G = UI.state.game; var d = UI.state.derived || UI.computeDerived();
    var wrap = UI.$('#map-wrap'); var emptyEl = UI.$('#map-empty');
    if (!wrap || !G) return;
    var arena = G.arenas[UI.state.tab];
    if (!arena) { wrap.innerHTML = ''; if (emptyEl) { emptyEl.hidden = false; emptyEl.innerHTML = UI.icon('alert') + '<h3>没有可显示的战场</h3><p>当前想定没有战场数据。</p>'; } return; }
    if (emptyEl) emptyEl.hidden = true;
    var W = (wrap.clientWidth || 0) - 40;
    var H = (wrap.clientHeight || 0) - 80;
    if (W < 80 || H < 80) { UI.state.mapPending = true; return; }
    UI.state.mapPending = false;

    var sq3 = Math.sqrt(3);
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var centers = {};
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        var p = WG.hexToPixel(x, y, 1);
        centers[x + ',' + y] = p;
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
    }
    var bboxW = (maxX - minX) + sq3, bboxH = (maxY - minY) + 2;
    var padX = 14, padY = 12;
    var size = Math.min((W - padX * 2 + 16) / bboxW, (H - padY * 2 + 6) / bboxH);
    size = UI.clamp(size, 12, 58);
    var svgW = Math.round(bboxW * size + padX * 2);
    var svgH = Math.round(bboxH * size + padY * 2);
    var tx = padX - (minX - sq3 / 2) * size;
    var ty = padY - (minY - 1) * size;
    function centerOf(x, y) {
      var c = centers[x + ',' + y];
      return c ? { x: c.x * size + tx, y: c.y * size + ty } : { x: 0, y: 0 };
    }
    /* v0.7 大地图可读：按适配尺寸绘制，再以 CSS 缩放/平移；默认“可读自动”（大图至少 ~26px hex，可拖/滚轮/按钮） */
    var fitSize = size;
    var zoomKey = UI.state.tab + '|' + arena.width + 'x' + arena.height;
    if (UI.state._zoomKey !== zoomKey) {
      UI.state._zoomKey = zoomKey;
      UI.state.mapZoom = null;
      UI.state.mapPan = { x: 0, y: 0 };
    }
    if (UI.state.mapZoom == null) {
      UI.state.mapZoom = fitSize < 26 ? Math.min(2.4, 26 / fitSize) : 1;
      UI.state.mapZoomMode = 'auto';
      UI.state.mapPan = { x: 0, y: 0 };
    }
    if (!UI.state.mapPan) UI.state.mapPan = { x: 0, y: 0 };
    UI.state.mapGeom = { arenaId: UI.state.tab, size: size, tx: tx, ty: ty, svgW: svgW, svgH: svgH, centers: centers, fitSize: fitSize };

    var terrain = arena.terrain || [];
    /* 单位自定义颜色（编辑器「棋子颜色」）：由 #rrggbb 生成上亮下暗的渐变与描边 */
    function parseHex(h) {
      if (!h || typeof h !== 'string') return null;
      var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h.trim());
      if (!m) return null;
      var s = m[1];
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    }
    function mixRgb(rgb, target, amt) {
      return 'rgb(' + rgb.map(function (v) { return Math.round(v + (target - v) * amt); }).join(',') + ')';
    }
    var unitGrad = {};
    var gradDefs = '';
    (arena.units || []).forEach(function (u) {
      var rgb = parseHex(u.color);
      if (!rgb) return;
      var id = 'ug-' + String(u.uid).replace(/[^a-zA-Z0-9_-]/g, '_');
      unitGrad[u.uid] = { id: id, top: mixRgb(rgb, 255, 0.3), bottom: mixRgb(rgb, 0, 0.38), stroke: mixRgb(rgb, 255, 0.55) };
      gradDefs += '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + unitGrad[u.uid].top + '"/><stop offset="1" stop-color="' + unitGrad[u.uid].bottom + '"/></linearGradient>';
    });
    var defs = '<defs>' +
      '<linearGradient id="grad-concord" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3bb9ee"/><stop offset="1" stop-color="#0a3a63"/></linearGradient>' +
      '<linearGradient id="grad-apex" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0569a"/><stop offset="1" stop-color="#5c1740"/></linearGradient>' +
      gradDefs +
      '</defs>';

    /* --- 地形层 --- */
    var hexHtml = '';
    for (var yy = 0; yy < arena.height; yy++) {
      for (var xx = 0; xx < arena.width; xx++) {
        var c = centerOf(xx, yy);
        var tid = (terrain[yy] && terrain[yy][xx]) || 'plains';
        var tile = UI.gTerrainDef(tid);
        var color = tile.color || '#122536';
        var ink = tile.ink || '#8fa8c4';
        var glyph = (tile.name || '?').slice(0, 1);
        var title = (tile.name || tid) + ' (' + xx + ',' + yy + ')' + ' · 移动 ' + (tile.moveCost != null ? tile.moveCost : 1) + (tile.cover ? ' · 掩体 ' + tile.cover : '') + (tile.blocksLos ? ' · 阻挡视线' : '') + (tile.blocksLaser ? ' · 阻挡激光' : '') + (tile.laserResist ? ' · 激光伤害 −' + Math.round(Number(tile.laserResist) * 100) + '%' : '') + (tile.passable === false ? ' · 不可进入' : '');
        var coverPips = '';
        if (tile.cover) {
          for (var ci = 0; ci < Math.min(3, tile.cover); ci++) {
            coverPips += '<rect x="' + (c.x - size * 0.62 + ci * 5.5).toFixed(1) + '" y="' + (c.y - size * 0.84).toFixed(1) + '" width="3.6" height="3.6" rx="1" fill="rgba(246,196,83,.55)"/>';
          }
        }
        hexHtml += '<g class="hex" data-xy="' + xx + ',' + yy + '">' +
          '<title>' + UI.esc(title) + '</title>' +
          '<polygon class="hex-poly" points="' + hexPoints(c.x, c.y, size - 0.6) + '" fill="' + UI.attr(color) + '"/>' +
          (glyph && glyph !== ' ' ? '<text class="hex-glyph" x="' + c.x.toFixed(1) + '" y="' + (c.y + size * 0.04).toFixed(1) + '" font-size="' + (size * 0.44).toFixed(1) + '" fill="' + UI.attr(ink) + '" text-anchor="middle" dominant-baseline="central">' + UI.esc(glyph) + '</text>' : '') +
          coverPips +
        '</g>';
      }
    }

    /* --- 单位分组与位置 --- */
    var groups = {};
    (arena.units || []).forEach(function (u) {
      if (u.boarded) return;
      var k = u.x + ',' + u.y;
      if (!groups[k]) groups[k] = [];
      groups[k].push(u);
    });
    var base = size * 0.36;
    var unitDraw = {};
    Object.keys(groups).forEach(function (k) {
      var us = groups[k];
      var n = us.length;
      var parts = k.split(',');
      var c = centerOf(+parts[0], +parts[1]);
      var offsets;
      if (n === 1) offsets = [[0, 0]];
      else if (n === 2) offsets = [[-base * 0.62, 0], [base * 0.62, 0]];
      else if (n === 3) offsets = [[-base * 0.58, -base * 0.2], [base * 0.58, -base * 0.2], [0, base * 0.56]];
      else {
        offsets = [];
        var cols = Math.ceil(Math.sqrt(n));
        for (var i = 0; i < n; i++) offsets.push([(i % cols - (cols - 1) / 2) * base * 0.82, (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * base * 0.82]);
      }
      us.forEach(function (u, i) {
        var usz = Math.max(1, Math.min(7, Number(u.size) || 1));
        var r;
        /* v0.4：size 1~7 是同一格内的容量权重 + 视觉放大（不跨多格）；同格多人时按人数缩小并随 size 温和放大 */
        if (n === 1) r = base * (0.95 + 0.115 * (usz - 1));
        else if (n === 2) r = base * (0.58 + 0.045 * (usz - 1));
        else if (n === 3) r = base * (0.50 + 0.035 * (usz - 1));
        else r = base * (0.42 + 0.03 * (usz - 1));
        unitDraw[u.uid] = { x: c.x + offsets[i][0], y: c.y + offsets[i][1], r: r, n: n, cx: c.x, cy: c.y };
      });
    });

    /* --- v0.5：跨格 footprint 层（单位占用的所有格；点任一格可选中/作为目标） --- */
    var footHtml = '';
    (arena.units || []).forEach(function (u) {
      if (u.boarded) return;
      var cells = UI.unitCells(u);
      var side = u.side, scls = UI.sideClass(side);
      var isSelF = UI.state.selectedUid === u.uid;
      var isTargetF = !!(d.attackTargets && d.attackTargets[u.uid]);
      var shapeName = (u.footprints && u.footprints[u.shape] && u.footprints[u.shape].name) || '';
      var ftitle = UI.unitDisplayName(u) + (cells.length > 1 ? ' · 占格 ' + cells.length + (shapeName ? ' · 队形「' + shapeName + '」' : '') : '') + ' · 锚点 (' + u.x + ',' + u.y + ')';
      cells.forEach(function (cell) {
        if (!WG.inBounds(arena, cell.x, cell.y)) return;
        var fc = centerOf(cell.x, cell.y);
        footHtml += '<g class="u-foot faction-' + scls + ' side-' + scls + (isSelF ? ' is-sel' : '') + (isTargetF ? ' is-targetable' : '') + '" data-uid="' + UI.attr(u.uid) + '">' +
          '<title>' + UI.esc(ftitle) + '</title>' +
          '<polygon points="' + hexPoints(fc.x, fc.y, size - 1.8) + '"/>' +
        '</g>';
      });
    });

    /* --- 高亮层 --- */
    var hlHtml = '';
    var mode = UI.state.mode;
    if (d.sel && d.actionable && d.sel.arenaId === UI.state.tab) {
      var selC = centerOf(d.sel.x, d.sel.y);
      hlHtml += '<polygon class="hl hl-selected" points="' + hexPoints(selC.x, selC.y, size - 1.2) + '"/>';
    }
    if (d.sel && d.actionable) {
      if (d.sel.arenaId === UI.state.tab && !mode) {
        d.reachable.forEach(function (h) {
          var c = centerOf(h.x, h.y);
          hlHtml += '<polygon class="hl hl-reach" points="' + hexPoints(c.x, c.y, size - 2) + '"/>';
        });
      }
      if (d.sel.arenaId === UI.state.tab && mode && mode.kind === 'attack') {
        var wd = d.weapons[mode.weaponIndex];
        if (wd) {
          var w = wd.weapon;
          var rng = (w.range != null ? w.range : 1), minR = w.minRange || 0, ind = !!w.indirect;
          for (var hy = 0; hy < arena.height; hy++) for (var hx = 0; hx < arena.width; hx++) {
            var dist = WG.hexDistance(d.sel.x, d.sel.y, hx, hy);
            if (dist < minR || dist > rng) continue;
            if (dist === 0) continue;
            if (!ind) {
              // 粗略射界提示（精准判定由引擎的命中目标高亮给出）
            }
            var rc = centerOf(hx, hy);
            hlHtml += '<polygon class="hl hl-range" points="' + hexPoints(rc.x, rc.y, size - 2) + '"/>';
          }
          Object.keys(d.attackTargets).forEach(function (tuid) {
            var tuT = WG.getUnit(G, tuid); if (!tuT || tuT.arenaId !== UI.state.tab) return;
            UI.unitCells(tuT).forEach(function (cell) {
              if (!WG.inBounds(arena, cell.x, cell.y)) return;
              var cc = centerOf(cell.x, cell.y);
              hlHtml += '<polygon class="hl hl-target" points="' + hexPoints(cc.x, cc.y, size - 2) + '"/>';
            });
          });
        }
      }
      if (mode && mode.kind === 'ability' && d.currentAbility) {
        /* 技能落点高亮：同战场与跨战场（anyGround，如轨道轰炸）通用 */
        var list = d.abilityByArena[UI.state.tab] || [];
        var anyG = d.anyGround;
        var seenAb = {};
        list.forEach(function (t) {
          /* v0.5：目标锁定类技能（如 orbitalLaser）高亮目标单位全部 footprint 格；普通落点按格高亮 */
          if (t && t.targetUid) {
            var tuAb = WG.getUnit(G, t.targetUid);
            if (tuAb) {
              UI.unitCells(tuAb).forEach(function (cell) {
                if (!WG.inBounds(arena, cell.x, cell.y)) return;
                var k2 = cell.x + ',' + cell.y; if (seenAb[k2]) return; seenAb[k2] = 1;
                var cc = centerOf(cell.x, cell.y);
                var isBoardHl = !!(d.currentAbility && d.currentAbility.effect === 'boardShip');
                hlHtml += '<polygon class="hl hl-ability' + (anyG ? ' hl-any' : '') + (isBoardHl ? ' hl-board' : '') + '" points="' + hexPoints(cc.x, cc.y, size - 2) + '"/>';
                if (isBoardHl) hlHtml += '<g class="board-tag" transform="translate(' + cc.x.toFixed(1) + ',' + (cc.y - size * 1.05).toFixed(1) + ')"><rect x="-22" y="-10" width="44" height="20" rx="6" fill="rgba(60,10,20,.92)" stroke="#ff8fa3" stroke-width="1.2"/><text x="0" y="0.5" text-anchor="middle" font-size="10" fill="#ffe7eb" font-family="var(--font)">跳帮</text></g>';
              });
              return;
            }
          }
          var kk = t.x + ',' + t.y; if (seenAb[kk]) return; seenAb[kk] = 1;
          var cc = centerOf(t.x, t.y);
          var isSab = !!(d.sabotageMode || (UI.isSabotageAbility && UI.isSabotageAbility(d.currentAbility)));
          hlHtml += '<polygon class="hl hl-ability' + (anyG ? ' hl-any' : '') + (isSab ? ' hl-sabotage' : '') + '" points="' + hexPoints(cc.x, cc.y, size - 2) + '"/>';
          if (isSab) {
            hlHtml += '<g class="sabotage-tag" transform="translate(' + cc.x.toFixed(1) + ',' + (cc.y - size * 1.05).toFixed(1) + ')"><rect x="-34" y="-10" width="68" height="20" rx="6" fill="rgba(60,10,20,.92)" stroke="#ff8fa3" stroke-width="1.2"/><text x="0" y="0.5" text-anchor="middle" font-size="10" fill="#ffe7eb" font-family="var(--font)">断点 +' + (d.sabotageVp != null ? d.sabotageVp : 3) + 'VP</text></g>';
          }
        });
      }
      if (mode && mode.kind === 'domain') {
        /* 多域转场落点高亮：可能跨战场（space → orbit / ground·air → theater·tactical）；深降安全格 hl-deep */
        var dlist = (d.domainTargetsByArena && d.domainTargetsByArena[UI.state.tab]) || [];
        dlist.forEach(function (t) {
          var cc = centerOf(t.x, t.y);
          hlHtml += '<polygon class="hl hl-domain' + (d.deepActive ? ' hl-deep' : '') + '" points="' + hexPoints(cc.x, cc.y, size - 2) + '"/>';
        });
      }
    }
    if (mode && mode.kind === 'reinforce') {
      d.entryHexes.forEach(function (h) {
        var cc = centerOf(h.x, h.y);
        hlHtml += '<polygon class="hl hl-entry' + (d.deepActive ? ' hl-deep' : '') + '" points="' + hexPoints(cc.x, cc.y, size - 2) + '"/>';
      });
    }
    /* v0.9：深降禁入区（敌方 overwatch / alwaysOverwatch 武器覆盖）——红/斜线格不可落点 */
    var dsBlockHtml = '';
    if (d.deepActive && d.deepZones && d.deepZones[UI.state.tab]) {
      var dsCov = d.deepZones[UI.state.tab];
      Object.keys(dsCov).forEach(function (k) {
        var pp = k.split(','); var xb = +pp[0], yb = +pp[1];
        if (!WG.inBounds(arena, xb, yb)) return;
        var cb = centerOf(xb, yb);
        dsBlockHtml += '<polygon class="hl hl-ds-blocked" points="' + hexPoints(cb.x, cb.y, size - 1.4) + '"><title>' + UI.esc('深降禁入：' + (dsCov[k].name || '敌方') + '「' + (dsCov[k].weapon || '武器') + '」警戒覆盖（射程 ' + dsCov[k].range + ' / 弧 ' + dsCov[k].arc + '°）') + '</title></polygon>';
      });
    }

    /* --- 据点层 --- */
    var objHtml = '';
    var objectives = arena.objectives || [];
    objectives.forEach(function (o) {
      var c = centerOf(o.x, o.y);
      var st = null;
      for (var i = 0; i < d.objectives.length; i++) if (d.objectives[i].id === o.id) st = d.objectives[i];
      var ctrl = st ? st.controller : null;
      var damaged = !!(st && st.destroyed === true) || !!(o && o.destroyed === true);
      var acc = ctrl === 'concord' ? '#4cc9ff' : ctrl === 'apex' ? '#ff5c9d' : ctrl === 'contested' ? '#f6c453' : '#f6c453';
      var bxx = c.x + size * 0.55, byy = c.y - size * 0.62;
      var ctrlBase = ctrl === 'concord' ? '黑棱帝国控制' : ctrl === 'apex' ? '高萌联合体控制' : ctrl === 'contested' ? '争夺中' : '无人控制';
      var ovp = o.vp != null ? o.vp : 1;
      var effVp = (st && st.effectiveVp != null) ? st.effectiveVp : UI.objectiveEffectiveVp(o);
      var ctrlTxt = damaged ? ('受损据点（仍可占领，收益减半）· ' + ctrlBase) : ctrlBase;
      var title = (o.name || '据点') + (damaged ? (' · 受损据点（收益减半）· 有效 VP ' + effVp + ' / 原 ' + ovp + '）') : (' · ' + ovp + ' VP' + (ovp === 0 ? '（不计分，仅作通道/目标）' : ''))) + ' · ' + ctrlTxt + ' · (' + o.x + ',' + o.y + ')';
      objHtml += '<g class="obj' + (damaged ? ' is-damaged' : '') + '">' +
        '<title>' + UI.esc(title) + '</title>' +
        '<polygon class="obj-ring' + (damaged ? ' is-damaged' : '') + '" points="' + hexPoints(c.x, c.y, size * 0.8) + '"/>' +
        (damaged ? '<g class="obj-damaged-mark" transform="translate(' + (c.x - size * 0.62).toFixed(1) + ',' + (c.y - size * 0.52).toFixed(1) + ')"><rect x="-7.5" y="-7" width="15" height="14" rx="3" fill="rgba(60,26,8,.96)" stroke="#f6c453" stroke-width="1.1"/><text x="0" y="0.4" text-anchor="middle" font-size="9" fill="#ffe7b3" font-family="var(--font)">损</text></g>' : '') +
        '<g class="obj-badge" transform="translate(' + bxx.toFixed(1) + ',' + byy.toFixed(1) + ')">' +
          '<rect class="obj-badge-bg" x="-9" y="-9" width="18" height="18" rx="4.5" transform="rotate(45)" fill="' + UI.attr(ctrl === 'concord' ? 'rgba(8,30,52,.95)' : ctrl === 'apex' ? 'rgba(48,12,30,.95)' : 'rgba(34,28,10,.95)') + '" stroke="' + acc + '" stroke-width="1.4"/>' +
          '<text class="obj-badge-text" x="0" y="0">' + (damaged ? effVp : ovp) + '</text>' +
        '</g>' +
      '</g>';
    });

    /* --- 朝向射界弧（选中单位） --- */
    var arcHtml = '';
    if (d.sel) {
      var su = d.sel;
      var facRules = G.rules || {};
      var arc = su.arc != null ? su.arc : 360;
      var c0 = centerOf(su.x, su.y);
      if (facRules.facingArcs !== false && arc < 360 && d.sel.arenaId === UI.state.tab) {
        var circ = size * 1.95;
        var facingDeg = ((WG.DIRS && WG.DIRS[su.facing]) ? WG.DIRS[su.facing].deg : su.facing * 60);
        var a0 = (facingDeg - arc / 2) * Math.PI / 180, a1 = (facingDeg + arc / 2) * Math.PI / 180;
        var p1x = c0.x + Math.cos(a0) * circ, p1y = c0.y + Math.sin(a0) * circ;
        var p2x = c0.x + Math.cos(a1) * circ, p2y = c0.y + Math.sin(a1) * circ;
        arcHtml += '<path class="facing-arc side-' + UI.sideClass(su.side) + '" d="M' + c0.x.toFixed(1) + ',' + c0.y.toFixed(1) + ' L' + p1x.toFixed(1) + ',' + p1y.toFixed(1) + ' A' + circ.toFixed(1) + ',' + circ.toFixed(1) + ' 0 ' + (arc > 180 ? 1 : 0) + ' 1 ' + p2x.toFixed(1) + ',' + p2y.toFixed(1) + ' Z"/>';
      }
    }

    /* --- 单位层 --- */
    var unitsHtml = '';
    var unitOrder = (arena.units || []).slice();
    unitOrder.forEach(function (u) {
      var g = unitDraw[u.uid]; if (!g) return;
      var side = u.side;
      var scls = UI.sideClass(side);
      var r = g.r;
      var isSel = UI.state.selectedUid === u.uid;
      var isTarget = !!d.attackTargets[u.uid];
      var isReady = !G.winner && u.side === G.activeSide && u.arenaId === G.phase && !u.done && u.ap > 0;
      var cls = 'unit faction-' + scls + ' side-' + scls + (isSel ? ' is-selected' : '') + (isTarget ? ' is-targetable' : '') + (u.done ? ' is-done' : '') + (isReady ? ' is-ready' : '') + (u.domain === 'air' ? ' is-air' : '');
      var short = UI.unitShort(u);
      var fontPx = short.length >= 2 ? r * (g.n === 1 ? 0.74 : 0.86) : r * (g.n === 1 ? 0.98 : 1.08);
      fontPx = Math.max(6, fontPx);
      var hpRatio = u.maxHp ? UI.clamp(u.hp / u.maxHp, 0, 1) : 0;
      var hpColor = hpRatio > 0.5 ? '#4ade80' : hpRatio > 0.25 ? '#fbbf24' : '#fb7185';
      var barW = Math.max(12, r * (g.n === 1 ? 1.95 : 1.72));
      var barH = Math.max(2.6, r * 0.2);
      var barsY = r + 3.4;
      var bars = '<rect class="u-bar-bg" x="' + (-barW / 2).toFixed(1) + '" y="' + (barsY - 1).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (barH * (u.maxShield > 0 ? 2 : 1) + 3.4).toFixed(1) + '" rx="2.4"/>';
      if (u.maxShield > 0) {
        var shRatio = UI.clamp((u.shield || 0) / u.maxShield, 0, 1);
        bars += '<rect class="u-bar-shield" x="' + (-barW / 2).toFixed(1) + '" y="' + barsY.toFixed(1) + '" width="' + Math.max(shRatio > 0 ? 2 : 0, barW * shRatio).toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="' + (barH / 2).toFixed(1) + '"/>';
        bars += '<rect class="u-bar-hp" x="' + (-barW / 2).toFixed(1) + '" y="' + (barsY + barH + 1.4).toFixed(1) + '" width="' + Math.max(hpRatio > 0 ? 2 : 0, barW * hpRatio).toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="' + (barH / 2).toFixed(1) + '" fill="' + hpColor + '"/>';
      } else {
        bars += '<rect class="u-bar-hp" x="' + (-barW / 2).toFixed(1) + '" y="' + barsY.toFixed(1) + '" width="' + Math.max(hpRatio > 0 ? 2 : 0, barW * hpRatio).toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="' + (barH / 2).toFixed(1) + '" fill="' + hpColor + '"/>';
      }
      // 朝向箭头
      var deg = ((WG.DIRS && WG.DIRS[u.facing]) ? WG.DIRS[u.facing].deg : (u.facing || 0) * 60) * Math.PI / 180;
      var ux = Math.cos(deg), uy = Math.sin(deg);
      var pxv = -uy, pyv = ux;
      var tipx = ux * (r + 6.2), tipy = uy * (r + 6.2);
      var b1x = ux * (r + 1.4) + pxv * 3.2, b1y = uy * (r + 1.4) + pyv * 3.2;
      var b2x = ux * (r + 1.4) - pxv * 3.2, b2y = uy * (r + 1.4) - pyv * 3.2;
      var face = '<path class="u-facing" d="M' + tipx.toFixed(1) + ',' + tipy.toFixed(1) + ' L' + b1x.toFixed(1) + ',' + b1y.toFixed(1) + ' L' + b2x.toFixed(1) + ',' + b2y.toFixed(1) + ' Z"/>';
      // 徽记
      var badges = '';
      if (u.overwatch) {
        badges += '<g transform="translate(' + (-r * 0.72).toFixed(1) + ',' + (-r * 0.72).toFixed(1) + ')"><circle r="6.2" fill="#0b2a44" stroke="#7dd3fc" stroke-width="1"/><text class="u-badge-text" x="0" y="0.3" fill="#d7f2ff" font-size="8" style="font-family:var(--font)">警</text></g>';
      }
      if (u.suppression > 0) {
        badges += '<g transform="translate(' + (r * 0.72).toFixed(1) + ',' + (-r * 0.72).toFixed(1) + ')"><circle r="6.2" fill="#b45309" stroke="#fdba74" stroke-width="1"/><text class="u-badge-text" x="0" y="0.3" fill="#fff7ed">' + Math.min(99, u.suppression) + '</text></g>';
      }
      if (u.domain === 'air') {
        var ay = -(r + 13.5);
        badges += '<g transform="translate(0,' + ay.toFixed(1) + ')"><rect x="-11" y="-6.5" width="22" height="13" rx="4" fill="rgba(7,19,34,.92)" stroke="rgba(125,211,252,.6)" stroke-width="1"/><text class="u-badge-text" x="0" y="0.4" fill="#bdeeff" font-size="8" style="font-family:var(--font)">' + (u.altitude > 0 ? '空' + u.altitude : '空') + '</text></g>';
      }
      if (u.boardedBy) badges += '<g class="board-badge" transform="translate(' + (-r * 0.72).toFixed(1) + ',' + (-r * 0.72).toFixed(1) + ')"><circle r="6.6" fill="#3a1020" stroke="#ff8fa3" stroke-width="1.1"/><text class="u-badge-text" x="0" y="0.4" fill="#ffe7eb" font-size="8.5">跳</text></g>';
      var duelBadge = (UI.duelInfantryOf || UI.duelInfiltratorOf) ? ((UI.duelInfantryOf && UI.duelInfantryOf(G, u)) || (UI.duelInfiltratorOf && UI.duelInfiltratorOf(G, u))) : null;
      if (duelBadge) badges += '<g class="duel-badge" transform="translate(' + (r * 0.72).toFixed(1) + ',' + (r * 0.72).toFixed(1) + ')"><circle r="6.4" fill="#4a0e18" stroke="#ff8fa3" stroke-width="1.1"/><text class="u-badge-text" x="0" y="0.3" fill="#ffe7eb" font-size="8.5">搏</text></g>';
      var wTokBadge = UI.wreckTokenCount ? UI.wreckTokenCount(u) : 0;
      if (wTokBadge > 0) {
        badges += '<g transform="translate(' + (-r * 0.72).toFixed(1) + ',' + (r * 0.72).toFixed(1) + ')"><circle r="6.2" fill="#3a2a08" stroke="#f6c453" stroke-width="1"/><text class="u-badge-text" x="0" y="0.3" fill="#ffe7b3" font-size="8" style="font-family:var(--font)">骸' + (wTokBadge > 9 ? '9+' : wTokBadge) + '</text></g>';
      }
      var uTpl = UI.gUnitDef(u);
      var uDoms = UI.unitDomains((u.domains && u.domains.length) ? u : uTpl);
      var uForm = UI.unitForm(u.domain ? u : uTpl);
      var uTr = UI.transitionOf(u, uTpl);
      var uMaxAP = UI.maxAPFor ? UI.maxAPFor(G, u) : ((G.rules ? G.rules.baseAP : 2));
      var uAura = UI.unitAura(u, uTpl);
      var uEv = UI.effectiveEvasion(G, u);
      var uCap = (G.rules && G.rules.hexCapacity != null) ? G.rules.hexCapacity : 2;
      var uDeflect = !!(u.deflectMissiles || uTpl.deflectMissiles);
      var uDesc = !!(u.descending && (u.descendingRound == null || u.descendingRound === G.round));
      var uFormationName = (u.footprints && u.footprints[u.shape] && u.footprints[u.shape].name) || '';
      var uDirCount = (u.attackDirs && u.attackDirs.length) || 0;
      var uCmdPen = UI.commandPenaltyFor ? UI.commandPenaltyFor(G, u) : 0;
      var tip = UI.unitDisplayName(u) + '（' + UI.sideShort(side) + '）\n形态：' + UI.domainName(uForm) + (uDoms.length > 1 ? '（可用 ' + uDoms.map(function (dm) { return UI.domainName(dm); }).join(' / ') + '）' : '') + '\nHP ' + u.hp + '/' + u.maxHp + (u.maxShield > 0 ? ' · 护盾 ' + u.shield + '/' + u.maxShield : '') + ' · 闪避 ' + uEv.effective + '%' + (uEv.debuff ? '（透支减半：基础 ' + uEv.rawBase + '% → ' + uEv.base + '%）' : (uEv.penalty ? '（基础 ' + uEv.base + '%，受围猎 −' + uEv.penalty + '）' : '')) + ' · 压制 ' + (u.suppression || 0) + ' · AP ' + u.ap + '/' + uMaxAP + ' · 占格 ' + (u.size || 1) + ' 格' + (uFormationName ? '（队形「' + uFormationName + '」）' : '') + ' · 锚点 (' + u.x + ',' + u.y + ')' + (uDeflect ? ' · 刀劈导弹' : '') + (uDesc ? ' · 下降中' : '') + (u.orbitalReaction ? ' · 轨道反应' : '') + (uDirCount ? ' · 交叉火力 ×' + uDirCount : '') + (u.commandNode ? ' · 指挥节点' : '') + (u.flagship ? ' · 旗舰' : '') + (u.mission ? ' · 临时任务（不占点）' : '') + (uCmdPen ? ' · 命中惩罚 ' + uCmdPen : '') + (u.turnPenalty ? ' · 转向命中 −' + u.turnPenalty : '') + (u.nextApPenalty ? ' · 透支：下次 AP −' + u.nextApPenalty : '') + (u.evasionDebuffUntil != null && G.round <= u.evasionDebuffUntil ? ' · 闪避减半至第' + u.evasionDebuffUntil + '轮' : '') + (UI.wreckTokenCount(u) ? ' · 舰骸标记 ×' + UI.wreckTokenCount(u) : '') + (u.alwaysOverwatch ? ' · 永警戒' : '') + (uAura ? ' · 围猎光环 半径' + uAura.radius + ' / 敌方闪避−' + uAura.penalty : '') + (u.overwatch ? ' · 警戒中' : '') + (u.done ? ' · 已行动' : '');
      unitsHtml += '<g class="' + cls + '" data-uid="' + UI.attr(u.uid) + '" transform="translate(' + g.x.toFixed(1) + ',' + g.y.toFixed(1) + ')">' +
        '<title>' + UI.esc(tip) + '</title>' +
        '<circle class="u-halo" r="' + (r + 8).toFixed(1) + '" fill="transparent"/>' +
        (isTarget ? '<circle class="u-target-ring" r="' + (r + 5.5).toFixed(1) + '"/>' : '') +
        '<circle class="u-ring" r="' + (r + 3.4).toFixed(1) + '"/>' +
        '<circle class="u-body" r="' + r.toFixed(1) + '"' + (unitGrad[u.uid] ? ' style="fill:url(#' + unitGrad[u.uid].id + ');stroke:' + unitGrad[u.uid].stroke + '"' : '') + '/>' +
        '<text class="u-short" font-size="' + fontPx.toFixed(1) + '">' + UI.esc(short) + '</text>' +
        face + bars + badges +
      '</g>';
    });

    /* --- v0.5：持续中的轨道激光光束（追踪目标当前锚点；倒计时） --- */
    var beamHtml = '';
    (WG.getBeams ? WG.getBeams(G) : (G.beams || [])).forEach(function (b) {
      var tuB = WG.getUnit(G, b.targetUid); if (!tuB || tuB.arenaId !== UI.state.tab) return;
      var cB = centerOf(tuB.x, tuB.y);
      var radB = b.radius != null ? b.radius : 1;
      var ringB = '';
      WG.hexesInRadius(tuB.x, tuB.y, radB).forEach(function (h) {
        if (!WG.inBounds(arena, h.x, h.y)) return;
        var ccB = centerOf(h.x, h.y);
        ringB += '<polygon class="hl hl-beam" points="' + hexPoints(ccB.x, ccB.y, size - 2) + '"/>';
      });
      var labelB = '轨道激光 · 剩余 ' + b.remaining + ' 轮';
      var lxB = UI.clamp(cB.x, 68, Math.max(68, svgW - 68)), lyB = Math.max(16, cB.y - size * 1.9);
      var dmgB = (b.damageByDistance || []).join('/');
      beamHtml += '<g class="beam" data-beam="' + UI.attr(b.id) + '">' +
        '<title>' + UI.esc('轨道激光：锁定 ' + tuB.name + ' · 剩余 ' + b.remaining + ' 轮 · 按距离 ' + dmgB + '（中心/周围；无差别，含友军）') + '</title>' +
        ringB +
        '<line class="beam-line" x1="' + cB.x.toFixed(1) + '" y1="0" x2="' + cB.x.toFixed(1) + '" y2="' + cB.y.toFixed(1) + '"/>' +
        '<line class="beam-core" x1="' + cB.x.toFixed(1) + '" y1="0" x2="' + cB.x.toFixed(1) + '" y2="' + cB.y.toFixed(1) + '"/>' +
        '<circle class="beam-orb" cx="' + cB.x.toFixed(1) + '" cy="' + cB.y.toFixed(1) + '" r="' + (size * 0.34).toFixed(1) + '"/>' +
        '<g class="beam-tag" transform="translate(' + lxB.toFixed(1) + ',' + lyB.toFixed(1) + ')"><rect x="-66" y="-10" width="132" height="20" rx="6"/><text x="0" y="0.6" text-anchor="middle" dominant-baseline="central">' + UI.esc(labelB) + '</text></g>' +
      '</g>';
    });

    /* --- 命中率标签层 --- */
    var tagHtml = '';
    if (mode && mode.kind === 'attack') {
      var curW = d.weapons[mode.weaponIndex];
      var curWd = curW ? curW.weapon : null;
      var laserMode = !!(curW && curW.laser);
      var missileMode = !!(curWd && curWd.missile);
      var splashVal = (curWd && curWd.splash != null) ? Number(curWd.splash) : 0;
      var splashRad = (curWd && curWd.splashRadius != null) ? curWd.splashRadius : 1;
      Object.keys(d.attackTargets).forEach(function (tuid) {
        var t = d.attackTargets[tuid];
        var tu = WG.getUnit(G, tuid);
        if (!tu || tu.arenaId !== UI.state.tab) return;
        var g = unitDraw[tuid]; if (!g) return;
        var extra = (tu.domain === 'air' && tu.altitude > 0) ? 12 : 0;
        var ty2 = g.y - g.r - 17 - extra;
        var chance = Math.round(t.hitChance);
        var descHit = !!(tu.descending && (tu.descendingRound == null || tu.descendingRound === G.round));
        var deflectHit = !!(missileMode && (tu.deflectMissiles || UI.gUnitDef(tu).deflectMissiles));
        var cfHit = d.sel ? UI.crossfirePenalty(tu, d.sel.x, d.sel.y) : 0;
        if (deflectHit) {
          tagHtml += '<g class="hit-tag is-deflect' + (cfHit > 0 ? ' is-cross' : '') + '" transform="translate(' + g.x.toFixed(1) + ',' + (ty2 - 5).toFixed(1) + ')">' +
            '<title>' + UI.esc('刀劈导弹：直击伤害被劈开，仅受范围伤害 ' + (splashVal || 0) + '（半径 ' + splashRad + '）' + (cfHit > 0 ? '；交叉火力 −' + cfHit + ' 闪避（来向 ' + UI.attackDirsHtml(tu) + '）' : '')) + '</title>' +
            '<rect class="ht-bg" x="-32" y="-12" width="64" height="24" rx="6"/>' +
            '<text class="ht-text" x="0" y="-3.2" fill="#ffe7b3">' + chance + '%</text>' +
            '<text class="ht-sub" x="0" y="7" fill="#ffd98a" dominant-baseline="central">' + (splashVal ? '仅范围 ' + splashVal : '仅范围') + '</text>' +
            '</g>';
          return;
        }
        var isLaserHit = laserMode && chance >= 100;
        var smokeHit = false;
        if (laserMode && WG.getTerrain) { var terrHit = WG.getTerrain(G, tu.arenaId, tu.x, tu.y); if (terrHit && Number(terrHit.laserResist) > 0) smokeHit = true; }
        var col = isLaserHit ? '#c8f6ff' : (chance >= 70 ? '#bbf7d0' : chance >= 40 ? '#ffe1e7' : '#ffb0b0');
        var titleTxt = isLaserHit ? '激光必中：目标无掩体（烟幕不再挡激光，但激光伤害 −75%）' : (descHit ? '下降中：掩体按 0、无视地面视线阻挡（专业防空可打）' : '');
        if (smokeHit) titleTxt += (titleTxt ? '；' : '') + '烟幕：激光仍可命中，但伤害 −75%（按掩体 2 计命中）';
        if (cfHit > 0) titleTxt += (titleTxt ? '；' : '') + '交叉火力 −' + cfHit + ' 闪避（命中后额外交叉压制 +' + Math.round(cfHit / 8) + ' 层；来向 ' + UI.attackDirsHtml(tu) + '）';
        tagHtml += '<g class="hit-tag' + (isLaserHit ? ' is-laser' : '') + (cfHit > 0 ? ' is-cross' : '') + '" transform="translate(' + g.x.toFixed(1) + ',' + ty2.toFixed(1) + ')">' +
          (titleTxt ? '<title>' + UI.esc(titleTxt) + '</title>' : '') +
          '<rect class="ht-bg" x="-23" y="-9.5" width="46" height="19" rx="6" stroke="' + (isLaserHit ? 'rgba(125,211,252,.95)' : cfHit > 0 ? 'rgba(255,196,106,.95)' : chance >= 70 ? 'rgba(134,239,172,.75)' : 'rgba(255,120,144,.7)') + '"/>' +
          '<text class="ht-text" x="0" y="0.6" fill="' + col + '">' + chance + '%</text>' +
          '</g>';
      });
    }

    var svg = '<svg class="map-svg" xmlns="http://www.w3.org/2000/svg" width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '">' +
      defs +
      '<g class="hex-layer">' + hexHtml + '</g>' +
      '<g class="foot-layer">' + footHtml + '</g>' +
      '<g class="hl-layer">' + hlHtml + '</g>' +
      '<g class="ds-layer">' + dsBlockHtml + '</g>' +
      '<g class="arc-layer">' + arcHtml + '</g>' +
      '<g class="obj-layer">' + objHtml + '</g>' +
      '<g class="unit-layer">' + unitsHtml + '</g>' +
      '<g class="beam-layer">' + beamHtml + '</g>' +
      '<g class="tag-layer">' + tagHtml + '</g>' +
      '<g class="hover-layer"></g>' +
      '</svg>';
    wrap.innerHTML = svg;
    UI.applyMapTransform();
    UI.state.mapGeom = Object.assign(UI.state.mapGeom, { arenaId: UI.state.tab });
    wrap.style.cursor = (UI.state.mode && (UI.state.mode.kind === 'attack' || UI.state.mode.kind === 'ability' || UI.state.mode.kind === 'reinforce' || UI.state.mode.kind === 'domain')) ? 'crosshair' : '';
    UI.renderMapChips();
    UI.renderMapLegend();
  };

  UI.renderMapLegend = function () {
    var el = UI.$('#map-legend'); if (!el) return;
    var hasReserve = false, hasDomain = false;
    var G = UI.state.game;
    if (G) {
      var d = UI.state.derived;
      hasReserve = !!(d && ((d.canReinforce && UI.state.mode && UI.state.mode.kind === 'reinforce') || (G.reserves && ((G.reserves.concord || []).length || (G.reserves.apex || []).length))));
      hasDomain = !!(d && UI.state.mode && UI.state.mode.kind === 'domain');
    }
    el.innerHTML =
      '<span class="lg lg-reach"><span class="sw"></span>可移动</span>' +
      '<span class="lg lg-target"><span class="sw"></span>可攻击</span>' +
      '<span class="lg lg-ability"><span class="sw"></span>技能落点</span>' +
      (hasDomain ? '<span class="lg lg-domain"><span class="sw"></span>转场落点</span>' : '') +
      (hasReserve ? '<span class="lg lg-entry"><span class="sw"></span>增援入场</span>' : '') +
      '<span class="lg lg-obj"><span class="sw"></span>据点</span>';
  };

  UI.renderMapChips = function () {
    var el = UI.$('#map-chips'); if (!el) return;
    var G = UI.state.game; if (!G) { el.innerHTML = ''; return; }
    var d = UI.state.derived || {};
    var chips = [];
    chips.push('<span class="map-chip gold">' + UI.icon('clock') + '第 <b>' + G.round + '</b> 回合 · ' + UI.esc(UI.phaseLabel(G, G.phase)) + '</span>');
    if (UI.state.tab && UI.state.tab !== G.phase) {
      var a = G.arenas[UI.state.tab];
      chips.push('<span class="map-chip">' + UI.icon('eye') + '查看中：<b>' + UI.esc(a ? a.name : UI.state.tab) + '</b>（非当前阶段）</span>');
    }
    if (G.arenas && G.arenas.orbit && d.orbital) {
      var oc = d.orbital;
      var who = oc.side ? UI.sideName(oc.side) : '无人控制';
      var cls = oc.side ? UI.sideClass(oc.side) : '';
      chips.push('<span class="map-chip ' + cls + '" title="轨道控制权：存活舰船轨道力之和更高的一方掌握，可发动轨道轰炸"><span class="cdot"></span>制轨权：<b>' + UI.esc(who) + '</b>（' + (oc.power.concord || 0) + ' : ' + (oc.power.apex || 0) + '）</span>');
    }
    if (G.pendingWrecks && G.pendingWrecks.length) {
      chips.push('<span class="map-chip wreck">' + UI.icon('zap') + '坠舰待处理 ×<b>' + G.pendingWrecks.length + '</b></span>');
    }
    /* v0.5：持续中的轨道激光光束（倒计时） */
    var beamsNow = WG.getBeams ? WG.getBeams(G) : (G.beams || []);
    beamsNow.forEach(function (b) {
      var tuB = WG.getUnit(G, b.targetUid);
      chips.push('<span class="map-chip beam" title="轨道激光：锁定 ' + UI.attr(tuB ? tuB.name : '?') + '；剩余 ' + b.remaining + ' 轮；按距离 ' + ((b.damageByDistance || []).join('/')) + '（无差别，含友军）">' + UI.icon('zap') + '轨道激光：' + UI.esc(tuB ? tuB.name : '目标') + ' · 剩余 <b>' + b.remaining + '</b> 轮</span>');
    });
    /* v0.6：临时任务条（目标层 / 剩余轮 / 是否被拦截） */
    UI.missionList(G).forEach(function (m) {
      var enc = m.status === 'encounter' || m.intercepted;
      chips.push('<span class="map-chip mission' + (enc ? ' is-encounter' : '') + '" title="' + UI.attr('临时任务：护航指挥节点 → ' + UI.layerName(m.targetLayer) + '层；来源 ' + UI.layerName(m.sourceLayer) + '层；护送 ' + (m.escorts || 0) + ' 架；预计第 ' + (m.arrivalRound || '—') + ' 轮到达；' + (enc ? '已被拦截，战术层遭遇战' : '未被拦截')) + '">' + UI.icon('flag') + '临时任务：' + UI.esc(UI.layerName(m.targetLayer)) + '层 · 剩余 <b>' + (m.remaining != null ? m.remaining : Math.max(0, (m.arrivalRound || 0) - G.round)) + '</b> 轮 · ' + (enc ? '已拦截·遭遇战' : '未被拦截') + '</span>');
    });
    if (d.deepActive) {
      var safeCount = 0, blocksN = 0;
      if (UI.state.mode && UI.state.mode.kind === 'domain') safeCount = ((d.domainTargetsByArena && d.domainTargetsByArena[UI.state.tab]) || []).length;
      else if (UI.state.mode && UI.state.mode.kind === 'reinforce') safeCount = (d.entryHexes || []).length;
      if (d.deepZones && d.deepZones[UI.state.tab]) blocksN = Object.keys(d.deepZones[UI.state.tab]).length;
      chips.push('<span class="map-chip deep' + ((d.deepFallback && d.deepFallback.length) ? ' is-fallback' : '') + '" title="' + UI.attr('深降：仅敌方警戒射程外可落点；红/斜线格为禁入区（敌方 overwatch / alwaysOverwatch 单位武器覆盖）') + '">' + UI.icon('orbit') + '深降：安全格 <b>' + safeCount + '</b> · 禁入区 <b>' + blocksN + '</b>' + ((d.deepFallback && d.deepFallback.length) ? ' · 无安全格→回退原入场' : '') + '</span>');
    }
    var mode = UI.state.mode;
    if (mode && mode.kind === 'attack' && d.sel) {
      var w = d.weapons[mode.weaponIndex];
      if (w) chips.push('<span class="map-chip targeting">' + UI.icon('target') + '选择攻击目标：<b>' + UI.esc(w.weapon.name) + '</b>' + (w.laser ? ' · 激光' : '') + (w.weapon.antiAir ? ' · 防空' : '') + (w.weapon.missile ? ' · 导弹' : '') + (w.weapon.recoil ? ' · 后坐力 ' + w.weapon.recoil : '') + (!w.ammo.infinite ? ' · 弹药 ' + w.ammo.left + '/' + w.ammo.max : '') + '</span>');
    } else if (mode && mode.kind === 'ability' && d.currentAbility) {
      var ab = d.currentAbility;
      var isSabChip = !!(d.sabotageMode || (UI.isSabotageAbility && UI.isSabotageAbility(ab)));
      chips.push('<span class="map-chip targeting">' + UI.icon('crosshair') + (ab.effect === 'orbitalLaser' ? '选择锁定目标：<b>' : isSabChip ? '选择据点（' + UI.esc(ab.range || 1) + ' 格内未破坏' + ((ab.range || 1) <= 1 ? '，站到据点或相邻格' : '') + '）：<b>' : '选择落点：<b>') + UI.esc(ab.name) + '</b>' + (d.anyGround ? '（可切换地面战场）' : '') + (isSabChip ? ' · ' + (ab.apCost != null ? ab.apCost : 3) + ' AP / ' + (ab.cpCost || 0) + ' CP · 成功后据点受损（收益减半、仍可占）· +' + (d.sabotageVp != null ? d.sabotageVp : 2) + 'VP · 每据点一次' : '') + (ab.targetDomains && ab.targetDomains.length ? ' · 仅 ' + UI.esc(ab.targetDomains.map(function (dm) { return UI.domainName(dm); }).join('/')) : '') + (ab.damageByDistance && ab.damageByDistance.length ? ' · 伤害 ' + UI.esc(ab.damageByDistance.join('/')) : '') + (ab.affects === 'all' ? ' · 无差别（含友军）' : '') + (ab.friendlyFireWhen ? ' · 特批无差别' : '') + '</span>');
    } else if (mode && mode.kind === 'reinforce') {
      chips.push('<span class="map-chip targeting">' + UI.icon('zap') + '选择入场格：<b>' + UI.esc((d.reinforceTemplate && d.reinforceTemplate.name) || '预备队') + '</b></span>');
    } else if (mode && mode.kind === 'domain') {
      var dopt = d.domainCurrentOption;
      chips.push('<span class="map-chip targeting">' + UI.icon('layers') + '选择转场落点：转为 <b>' + UI.esc(UI.domainName(mode.toDomain)) + '</b>' + (dopt ? ' · ' + UI.esc(dopt.arenaName || (G.arenas[UI.state.tab] && G.arenas[UI.state.tab].name) || '') : '') + '</span>');
    } else if (UI.isAiTurn() && UI.aiAvailable()) {
      chips.push('<span class="map-chip gold">' + UI.icon('cpu') + 'AI 行动中 · ' + UI.esc(UI.sideName(G.activeSide)) + '</span>');
    }
    el.innerHTML = chips.join('');
  };

  /* ============================== 侧栏 ============================== */
  /* ============================== v0.6：指挥链面板 / 任务提示 ============================== */
  UI.commandBlockHtml = function (G) {
    var st = UI.commandInfo(G); if (!st) return '';
    var hp = st.hitPenalty || { concord: {}, apex: 0 };
    var rows = ['orbit', 'theater', 'tactical'].map(function (layer) {
      var L = st.layers[layer] || {};
      var names = (L.nodeUids || []).map(function (uid) { var u = WG.getUnit(G, uid); return u ? u.name : uid; }).join('、');
      var stateTxt = !L.expected ? '本局无节点' : L.lost ? '指挥节点损失' : ('节点在线' + (names ? '：' + names : ''));
      var pen = hp.concord && hp.concord[layer] ? ('该层命中 ' + hp.concord[layer]) : '';
      return '<div class="cmd-row' + (L.lost ? ' is-lost' : L.expected ? ' is-ok' : ' is-absent') + '"><span class="cmd-nm">' + UI.layerName(layer) + '</span><span class="cmd-st">' + UI.esc(stateTxt) + '</span>' + (pen ? '<span class="cmd-pen">' + UI.esc(pen) + '</span>' : '') + '</div>';
    }).join('');
    var flags = '', flagsA = [], flagsE = false;
    Object.keys(G.arenas || {}).forEach(function (aid) {
      var ar = G.arenas[aid];
      (ar.units || []).forEach(function (u) { if (u.side === 'apex' && u.flagship) flagsA.push(u); });
      if (ar.flagshipExpected) flagsE = true;
    });
    if (st.flagshipLost) flags += '<div class="cmd-flag is-lost">' + UI.icon('alert') + '联合体旗舰损失：Apex 全体命中 −8（永久）</div>';
    else if (flagsA.length) flags += '<div class="cmd-flag">' + UI.icon('flag') + '联合体旗舰在线：' + UI.esc(flagsA.map(function (u) { return u.name; }).join('、')) + '（击沉后 Apex 命中 −8）</div>';
    else if (flagsE) flags += '<div class="cmd-flag is-lost">联合体旗舰损失：Apex 全体命中 −8</div>';
    if (st.orbitalDisabled) flags += '<div class="cmd-flag is-warn">' + UI.icon('orbit') + '轨道指挥链中断：帝国轨道技能不可用（轨道齐射 / 轨道激光）</div>';
    var missions = UI.missionList(G).map(function (m) {
      var enc = m.status === 'encounter' || m.intercepted;
      return '<div class="mission-row' + (enc ? ' is-encounter' : '') + '">' + UI.icon('flag') + '<div><b>临时任务 · 护航指挥节点</b> → ' + UI.esc(UI.layerName(m.targetLayer)) + '层 · 剩余 <b>' + (m.remaining != null ? m.remaining : Math.max(0, (m.arrivalRound || 0) - G.round)) + '</b> 轮 · ' + UI.esc(UI.missionStatusText(m)) +
        '<div class="mission-sub">来源：' + UI.esc(UI.layerName(m.sourceLayer)) + '层 · 护送 ' + (m.escorts || 0) + ' 架 · 预计第 ' + (m.arrivalRound || '—') + ' 轮到达' + (enc ? ' · 让临时指挥车活到目标层阶段开始' : '') + '</div></div></div>';
    }).join('');
    return '<div class="cmd-panel" id="command-panel"><div class="cmd-head"><span class="cmd-title">' + UI.icon('layers') + '指挥链</span><span class="cmd-sub">帝国三层节点 · 失去有惩罚 · 联合体旗舰</span></div>' + rows + flags + (missions ? '<div class="mission-list">' + missions + '</div>' : '') + '</div>';
  };
  UI.commandTopbarHtml = function (G) {
    var st = UI.commandInfo(G); if (!st) return '';
    var html = '<div class="cmd-top" title="指挥链：帝国各层指挥节点状态；失去后命中惩罚 / 轨道禁用">' + UI.icon('layers') + '<span>' + ['orbit', 'theater', 'tactical'].map(function (l) { return UI.commandLayerChip(l, st); }).join('') + '</span>';
    if (st.orbitalDisabled) html += '<span class="cmd-top-warn">轨道禁用</span>';
    if (st.flagshipLost) html += '<span class="cmd-top-warn">旗舰损失 −8</span>';
    html += '</div>';
    return html;
  };
  UI.syncMissionToasts = function (G) {
    if (!G) return;
    var missions = UI.missionList(G);
    var gameKey = G.startStamp || G.scenarioId || 'g';
    if (UI.state._missionGame !== gameKey) { UI.state._missionGame = gameKey; UI.state._missionSig = null; UI.state._missionMap = {}; }
    var map = {}, sig = missions.map(function (m) { map[m.id] = m; return m.id + ':' + (m.status || '') + ':' + (m.intercepted ? 1 : 0) + ':' + (m.remaining != null ? m.remaining : ''); }).join('|');
    if (UI.state._missionSig == null) { UI.state._missionSig = sig; UI.state._missionMap = map; return; }
    if (UI.state._missionSig === sig) return;
    var prevMap = UI.state._missionMap || {};
    var newOnes = missions.filter(function (m) { return !prevMap[m.id]; });
    var gone = Object.keys(prevMap).filter(function (id) { return !map[id]; });
    newOnes.forEach(function (m) {
      if (m.intercepted || m.status === 'encounter') UI.toast('临时任务被拦截：' + UI.layerName(m.targetLayer) + '层增派 → 战术层遭遇战！护送指挥车活到第 ' + m.arrivalRound + ' 轮', 'warn', { duration: 4200 });
    });
    if (gone.length) {
      var tail = (G.log || []).slice(-14).map(function (e) { return e.text; }).filter(function (t) { return /【增派】/.test(t); });
      var msg = tail.length ? tail[tail.length - 1] : '临时任务已结束';
      UI.toast(msg.replace(/^【增派】/, ''), /护送失败|击毁|无法进入/.test(msg) ? 'warn' : 'ok', { duration: 4200 });
    }
    UI.state._missionSig = sig; UI.state._missionMap = map;
  };

  UI.renderSidebar = function () {
    var G = UI.state.game; if (!G) return;
    var d = UI.state.derived || UI.computeDerived();
    var scroll = UI.$('#side-scroll'); if (!scroll) return;
    var prevTop = scroll.scrollTop;
    var html = '';
    if (UI.commandBlockHtml) html += UI.commandBlockHtml(G);
    if (d.sel) html += UI.unitCardHtml(d.sel, d);
    else html += UI.turnCardHtml(d);
    html += UI.fieldPanelHtml(d);
    html += UI.reservesPanelHtml(d);
    scroll.innerHTML = html;
    // 保持滚动位置（内容结构变化较大时也不跳回顶部）
    scroll.scrollTop = prevTop;
  };

  UI.turnCardHtml = function (d) {
    var G = UI.state.game;
    var side = G.activeSide;
    var scls = UI.sideClass(side);
    var html = '';
    if (G.winner) {
      html += '<div class="turn-card neutral">' +
        '<div class="tc-kicker">对局结束</div>' +
        '<h2><span class="sdot"></span>' + UI.esc(G.winner === 'draw' ? '平局' : UI.sideName(G.winner) + ' 获胜') + '</h2>' +
        '<p>' + UI.esc(G.endReason || '对局已结束。') + '</p>' +
        '<div class="uc-actions"><div class="action-row"><button class="btn btn-primary btn-block" data-action="reopen-victory">' + UI.icon('trophy') + '查看结算</button></div>' +
        '<div class="action-row"><button class="btn btn-block" data-action="new-game">' + UI.icon('play') + '开始新对局</button></div></div>' +
      '</div>';
      return html;
    }
    if (UI.isAiTurn()) {
      var miss = !UI.aiAvailable();
      var paused = UI.state.ai.paused;
      html += '<div class="turn-card side-' + scls + '">' +
        '<div class="tc-kicker">AI 回合</div>' +
        '<h2><span class="sdot"></span>' + UI.esc(UI.sideName(side)) + ' <span class="tc-sub">' + UI.esc(UI.doctrineLabel(side)) + '</span></h2>' +
        '<p>' + (miss
          ? '检测不到 AI 模块（<b>js/ai.js</b>），当前无法自动行动。请确认文件已加载，或开始一场双人热座对局。'
          : paused ? 'AI 已暂停。<b>点击上方的继续按钮</b>，或点击「瞬时」加速，让它继续推演。'
            : 'AI 正在逐个激活单位。你可以调整速度、暂停，或趁这会儿查看战场与单位信息。') + '</p>' +
        (miss ? '<div class="tc-note">提示：可在「新对局」中选择双人热座，自己操作双方。</div>' : '') +
      '</div>';
      return html;
    }
    // 人类回合
    var ready = [];
    try { ready = WG.getReadyUnits(G, side) || []; } catch (e) { ready = []; }
    /* v0.13：AP 用尽但尚未移动的单位仍可移动 → 也列入待命（AP 0 · 可移动） */
    var _ra = G.arenas[G.phase];
    if (_ra) {
      _ra.units.forEach(function (u) {
        if (u.side !== side || u.done || u.boarded) return;
        if ((Number(u.ap) || 0) > 0) return;
        /* v0.26：AP0 且本回合未移动（引擎未 done → 有 0AP 行动可做，如委以重任/0AP 转场）→ 列入待命 */
        if (u.moved === true) return;
        if (!(UI.hasZeroAPAction && UI.hasZeroAPAction(G, u))) return;
        if (ready.some(function (r) { return r.uid === u.uid; })) return;
        ready.push(u);
      });
    }
    var ph = G.arenas[G.phase] || {};
    html += '<div class="turn-card side-' + scls + '">' +
      '<div class="tc-kicker">' + (UI.humanModeLabel(G) === '双人热座' ? '轮到 ' + UI.sideName(side) : '轮到你了') + '</div>' +
      '<h2><span class="sdot"></span>' + UI.esc(UI.sideName(side)) + ' <span class="tc-sub">' + UI.esc(UI.phaseLabel(G, G.phase)) + '</span></h2>' +
      '<p>点击地图上的己方单位，或从下方待命列表中选择，开始它的激活。' + (ph.name ? '当前战场：<b>' + UI.esc(ph.name) + '</b>。' : '') + '</p>' +
      '<ul class="tips">' +
        '<li><b>移动（v0.26 耗 AP）</b>：选中后点击蓝色高亮格；非舰每次 1 AP；战舰每回合首次移动免费（本页显示剩余免费舰移），之后每次 1 AP；有 AP 可多次移动；移动后仍有 AP 不会自动结束；AP 不足且无免费舰移时不可移动；AP 用尽且无免费舰移自动结束。</li>' +
        '<li><b>v0.27 新规则</b>：远程武器攻击时，若你与敌方单位相邻（含同格）而目标不是贴身敌人 → 命中 −10；天使之羽 AP 4、近战 2 AP、成功移动后下一次近战 −1、可穿过同层敌方单位所在格（进入敌占格移动力 ×2）；详见「规则说明」v0.27 小节。</li>' +
        '<li><b>攻击</b>：选择武器后点击红色高亮目标；命中率会标在目标上方。</li>' +
        '<li><b>战舰</b>：武器 0 AP，每门每次激活 1 次，可依次用所有武器打不同目标。</li>' +
        '<li><b>技能 / 转向 / 警戒 / 切换领域</b>：在单位面板中操作；AP 用尽且已移动会自动结束。</li>' +
      '</ul>';
    if (ready.length) {
      html += '<div class="ready-head"><span>待命单位</span><span>' + ready.length + ' 个 · 点击选择</span></div><div class="ready-list">';
      ready.forEach(function (u) {
        var s = UI.sideClass(u.side);
        html += '<button class="ready-row" data-action="ready-select" data-uid="' + UI.attr(u.uid) + '">' +
          '<span class="ready-token side-' + s + '">' + UI.esc(UI.unitShort(u)) + '</span>' +
          '<span class="ready-name">' + UI.esc(UI.unitDisplayName(u)) + '</span>' +
          '<span class="ready-meta"><span class="ap">AP ' + u.ap + '</span> · HP ' + u.hp + '/' + u.maxHp + '</span>' +
        '</button>';
      });
      html += '</div>';
    } else {
      html += '<div class="tc-note">当前阶段没有待命单位；引擎会自动跳过并进入下一阶段。</div>';
    }
    html += '</div>';
    return html;
  };

  /* 多域：形态与转场区块（选中单位面板用） */
  UI.domainBlockHtml = function (u, d) {
    var G = UI.state.game;
    var tpl = UI.gUnitDef(u);
    var own = (G.humanSides || []).indexOf(u.side) >= 0;
    var domains = (d.domains && d.domains.length) ? d.domains : UI.unitDomains((u.domains && u.domains.length) ? u : tpl);
    var curForm = d.form || UI.unitForm(u.domain ? u : tpl);
    var tr = d.transition || UI.transitionOf(u, tpl);
    var multi = domains.length > 1;
    var mode = UI.state.mode;
    var actionable = d.actionable;
    var blockReason = d.blockReason || '';
    var baseAP = G.rules ? G.rules.baseAP : 2;
    var apMax = UI.maxAPFor ? UI.maxAPFor(G, u) : (curForm === 'air' ? Math.max(0, baseAP - tr.airApPenalty) : baseAP);
    var h = '<div class="uc-block domain-block"><div class="uc-block-title"><span class="bt">' + UI.icon('layers') + '形态与转场</span><span class="bnote">' + (multi ? '可用 ' + domains.length + ' 种形态' : '单一形态') + '</span></div>';
    h += '<div class="domain-forms">';
    domains.forEach(function (dm) {
      h += '<span class="domain-tag' + (dm === curForm ? ' is-cur' : '') + '">' + UI.esc(UI.domainName(dm)) + (dm === curForm ? ' <small>当前</small>' : '') + '</span>';
    });
    h += '</div>';
    h += '<div class="domain-meta">' + UI.esc(UI.transitionText(tr)) + (curForm === 'air' && tr.airApPenalty > 0 ? '（当前 AP 上限 ' + apMax + '）' : '') + '</div>';
    if (domains.length > 1) {
      h += '<div class="w-note">v0.29：<b>任何形态 / 层间转场</b>（ground↔air / air↔space / ground↔space 等，视为经过空中）时，若被敌方<b>防空车的防空导弹</b>（<code>alwaysOverwatch</code>，自带永远警戒：无需开警戒、不占 AP、每阶段 1 发）射程覆盖，它会用防空导弹对转场中的你<b>警戒射击</b>（−10 命中；开火后该武器本阶段已用；命中会被刀劈 → 仅范围伤害；<b>空中溅射不伤地面单位</b>，含相邻地面合成人）；速射高炮不享受永警戒、转场也不会触发；「深降」安全落点规则不变（防空导弹 targets=air，不计入落点禁入区）。</div>';
    }
    if (!multi) { h += '</div>'; return h; }
    if (!own) { h += '<div class="field-empty">这是敌方多域单位，仅可查看其形态与转场规则。</div></div>'; return h; }
    var opts = (d.switchInfo && d.switchInfo.ok && Array.isArray(d.switchInfo.options)) ? d.switchInfo.options : [];
    var hasApi = !!(WG && WG.getDomainSwitches && WG.switchDomain);
    if (actionable && !hasApi) {
      h += '<div class="field-empty">当前引擎尚未提供转场接口（getDomainSwitches / switchDomain）。</div></div>';
      return h;
    }
    if (actionable) {
      var cost = (d.switchInfo && d.switchInfo.cost != null) ? d.switchInfo.cost : tr.switchAPCost;
      /* 选格中：先把当前落点/目标战场切换放在显眼位置（按钮列表较长时也能看到） */
      if (mode && mode.kind === 'domain' && d.sel && d.sel.uid === u.uid) {
        var elig = d.domainEligibleArenas || [];
        var curOpt = d.domainCurrentOption;
        h += '<div class="targeting-banner domain-banner">' + UI.icon('crosshair') + '<span>选择落点：转入「<b>' + UI.esc(UI.domainName(mode.toDomain)) + '</b>」形态' + (curOpt ? ' · ' + UI.esc(curOpt.arenaName || '') : '') + ' —— 点击地图上紫色高亮格' + (elig.length > 1 ? '，或先切换目标战场' : '') + '。</span><span class="tban-actions"><button class="btn btn-xs btn-ghost" data-action="cancel-mode">取消</button></span></div>';
        if (elig.length > 1) {
          h += '<div class="domain-arena-row"><span class="domain-arena-label">落点战场</span>';
          elig.forEach(function (e) {
            var cur = UI.state.tab === e.arenaId;
            h += '<button class="btn btn-xs' + (cur ? ' btn-primary' : '') + '" data-action="domain-arena" data-arena="' + UI.attr(e.arenaId) + '"' + (cur ? ' disabled' : '') + '>' + UI.esc(e.arenaName || e.arenaId) + '</button>';
          });
          h += '</div>';
        }
      }
      var sameOpts = opts.filter(function (o) { return o.sameArena; });
      var crossOpts = opts.filter(function (o) { return !o.sameArena; });
      if (sameOpts.length || crossOpts.length) {
        h += '<div class="domain-opts">';
        sameOpts.forEach(function (o) {
          var t = (o.targets && o.targets[0]) || { x: u.x, y: u.y };
          var isMode = mode && mode.kind === 'domain' && mode.toDomain === o.toDomain && mode.arenaId === o.arenaId;
          h += '<button class="btn btn-sm btn-domain' + (isMode ? ' is-targeting' : '') + '" data-action="domain-switch" data-todomain="' + UI.attr(o.toDomain) + '" data-arena="' + UI.attr(o.arenaId) + '" data-x="' + t.x + '" data-y="' + t.y + '" title="' + UI.attr('在本战场转为「' + UI.domainName(o.toDomain) + '」形态（消耗 ' + cost + ' AP）') + '">' + UI.icon('layers') + '转为 ' + UI.esc(UI.domainName(o.toDomain)) + '</button>';
        });
        crossOpts.forEach(function (o) {
          var isMode = mode && mode.kind === 'domain' && mode.toDomain === o.toDomain && mode.arenaId === o.arenaId;
          var an = o.arenaName || (G.arenas[o.arenaId] && G.arenas[o.arenaId].name) || o.arenaId;
          h += '<button class="btn btn-sm btn-domain' + (isMode ? ' is-targeting' : '') + '" data-action="domain-target" data-todomain="' + UI.attr(o.toDomain) + '" data-arena="' + UI.attr(o.arenaId) + '" title="' + UI.attr('跨战场转场：转入「' + UI.domainName(o.toDomain) + '」形态，前往 ' + an + '（需选落点；本次激活会结束；消耗 ' + cost + ' AP）') + '">' + UI.icon('move') + '转场 → ' + UI.esc(UI.domainName(o.toDomain)) + ' · ' + UI.esc(an) + '</button>';
        });
        h += '</div>';
      } else {
        var why = (d.switchInfo && !d.switchInfo.ok && d.switchInfo.error) ? d.switchInfo.error : '当前没有可执行的转场（AP 不足 / 邻接规则不允许 / 落点被占）。';
        h += '<div class="field-empty">' + UI.esc(why) + '</div>';
      }
    } else {
      h += '<div class="field-empty">' + UI.esc(blockReason || '当前无法行动') + '，暂不能转场。' + (u.arenaId !== G.phase ? '当前阶段在' + UI.esc(UI.phaseLabel(G, G.phase)) + '。' : '') + '</div>';
    }
    h += '</div>';
    return h;
  };

  UI.unitCardHtml = function (u, d) {
    var G = UI.state.game;
    var tpl = UI.gUnitDef(u);
    var side = u.side;
    var scls = UI.sideClass(side);
    var own = (G.humanSides || []).indexOf(side) >= 0;
    var actionable = d.actionable;
    var blockReason = d.blockReason;
    var mode = UI.state.mode;
    var arc = u.arc != null ? u.arc : 360;
    var hpRatio = u.maxHp ? u.hp / u.maxHp : 0;
    var domains = (d.domains && d.domains.length) ? d.domains : UI.unitDomains((u.domains && u.domains.length) ? u : tpl);
    var curForm = d.form || UI.unitForm(u.domain ? u : tpl);
    var tr = d.transition || UI.transitionOf(u, tpl);
    var multiDomain = domains.length > 1;
    var baseAP = G.rules ? G.rules.baseAP : 2;
    var apMax = UI.maxAPFor ? UI.maxAPFor(G, u) : (curForm === 'air' ? Math.max(0, baseAP - tr.airApPenalty) : baseAP);
    var ownAura = UI.unitAura(u, tpl);
    var evNow = UI.effectiveEvasion(G, u);
    var ownDeflect = !!(u.deflectMissiles || tpl.deflectMissiles);
    var isDesc = !!(u.descending && (u.descendingRound == null || u.descendingRound === G.round));
    var ownReaction = !!(u.orbitalReaction || tpl.orbitalReaction);
    var crossDirs = Array.isArray(u.attackDirs) ? u.attackDirs : [];
    var curFormation = (u.footprints && u.footprints[u.shape] && u.footprints[u.shape].name) || '';
    var capNow = (G.rules && G.rules.hexCapacity != null) ? G.rules.hexCapacity : 2;
    var cmdSt = UI.commandInfo ? UI.commandInfo(G) : null;
    var cmdPen = UI.commandPenaltyFor ? UI.commandPenaltyFor(G, u) : 0;
    var isCmdNode = !!(u.commandNode || tpl.commandNode);
    var isFlagship = !!(u.flagship || tpl.flagship);
    var isMissionU = !!u.mission;
    var isTurret = !!(u.turret || tpl.turret);
    var isAlwaysOv = !!(u.alwaysOverwatch || tpl.alwaysOverwatch);
    var hasAlwaysOvWU = (u.weapons || []).some(function (wA) { return wA.alwaysOverwatch === true; });
    var turnPen = Number(u.turnPenalty) || 0;
    var nextApPen = Number(u.nextApPenalty) || 0;
    var evDebuff = !!(u.evasionDebuffUntil != null && G.round <= u.evasionDebuffUntil);
    var wreckTok = UI.wreckTokenCount ? UI.wreckTokenCount(u) : 0;
    var ownWreckAb = (u.abilities || []).indexOf('apex_wreck_push') >= 0;
    var ownSabotAb = (u.abilities || []).indexOf('apex_sabotage') >= 0;
    var isInfU = UI.isInfantry ? UI.isInfantry(u) : false;
    var duelInfU = (UI.duelInfantryOf && G) ? UI.duelInfantryOf(G, u) : null;
    var duelInfilU = (UI.duelInfiltratorOf && G) ? UI.duelInfiltratorOf(G, u) : null;
    var isShipU = UI.isShip ? UI.isShip(u) : false;
    var isFighterU = UI.isFighter ? UI.isFighter(u) : false;
    var isCarrierU = !!(u.carrier || (UI.gUnitDef(u) || {}).carrier);
    var carrierHangarU = Number((u.hangar != null ? u.hangar : (UI.gUnitDef(u) || {}).hangar) || 0);
    var carrierRepairU = Number((u.carrierRepair != null ? u.carrierRepair : (UI.gUnitDef(u) || {}).carrierRepair) || 0);
    var domDescU = '';
    if (domStatsU) { ['ground', 'air', 'space'].forEach(function (dm) { var dsX = domStatsU[dm]; if (!dsX) return; domDescU += (domDescU ? ' · ' : '') + UI.domainName(dm) + ' 闪' + (dsX.evasion != null ? dsX.evasion : (u.evasion || 0)) + '/移' + (dsX.move != null ? dsX.move : (u.move || 0)); }); }
    var isStructU = UI.isStructure ? UI.isStructure(u) : false;
    var isDefU = UI.isOrbitalDefense ? UI.isOrbitalDefense(u) : false;
    var isMovedU = u.moved === true;
    var moveInfoU = (UI.moveInfo ? UI.moveInfo(G, u) : { cost: 1, baseCost: 1, free: false, ap: Number(u.ap) || 0, canAfford: true, ship: !!u.ship, freeMovesLimit: 1, freeMovesUsed: 0, moveCount: u.moveCount || 0, moved: !!u.moved });
    var moveCostU = Number(moveInfoU.cost) || 0;
    var baseMoveCostU = Number(moveInfoU.baseCost != null ? moveInfoU.baseCost : 1) || 1;
    var shipFreeLimitU = Number(moveInfoU.freeMovesLimit != null ? moveInfoU.freeMovesLimit : 1) || 0;
    var shipFreeUsedU = Number(moveInfoU.freeMovesUsed != null ? moveInfoU.freeMovesUsed : (u.shipFreeMovesUsed || 0)) || 0;
    var freeLeftU = Math.max(0, shipFreeLimitU - shipFreeUsedU);
    var moveCountU = Number(u.moveCount != null ? u.moveCount : moveInfoU.moveCount) || 0;
    var steadyValU = Number(u.steadyAim) || 0;
    var steadyOnU = steadyValU > 0 && !isMovedU;
    var angelHuntU = Number(u.angelHuntPenalty) || 0;
    var baneApPenU = 0; (u.weapons || []).forEach(function (wB) { if (wB.angelBane && (wB.angelBane.apPenalty || 0) > baneApPenU) baneApPenU = wB.angelBane.apPenalty || 0; });
    var moveNoteU = isMovedU || !!(d && d.actionable && (Number(u.move) || 0) > 0 && !isStructU);
    /* v0.27：天使之羽 AP4 / 近战 2AP / 移动后下一次近战 −1 / 可穿敌（穿格移动力 ×2） */
    var passEnemyU = !!(u.passThroughEnemy || tpl.passThroughEnemy);
    var meleeWU = (u.weapons || []).filter(function (wM) { return wM.melee === true; })[0] || null;
    var hasMeleeU = !!meleeWU;
    var nextMeleeDiscU = Number(u.nextMeleeDiscount) || 0;
    var meleeBaseU = (meleeWU && meleeWU.apCost != null) ? Number(meleeWU.apCost) : 2;
    var adjRangedRuleU = (G.rules && G.rules.adjacentRangedPenalty != null) ? Number(G.rules.adjacentRangedPenalty) : 10;
    var meleeDiscRuleU = (G.rules && G.rules.meleeMoveDiscount != null) ? Number(G.rules.meleeMoveDiscount) : 1;
    var passMultRuleU = (G.rules && G.rules.enemyPassCostMult != null) ? Number(G.rules.enemyPassCostMult) : 2;
    /* v0.28：过载机动（evasionBuff）——闪避加成 / 持续到下一轮结束 */
    var evasionBuffUntilU = (u.evasionBuffUntil != null) ? Number(u.evasionBuffUntil) : -1;
    var evasionBuffBonusU = Math.max(0, Number(u.evasionBuffBonus) || 0);
    var evasionBuffOnU = evasionBuffBonusU > 0 && evasionBuffUntilU >= (G.round || 0);
    /* v0.14：分域属性 / 广域护盾 / 步兵分散 & 火力下降 */
    var domStatsU = u.domainStats || (UI.gUnitDef(u) || {}).domainStats || null;
    var moveNowU = UI.unitMoveOf ? UI.unitMoveOf(u) : (Number(u.move) || 0);
    var wideMaxU = Number(u.wideShieldMax != null ? u.wideShieldMax : (UI.gUnitDef(u) || {}).wideShieldMax) || 0;
    var wideCurU = Number(u.wideShield != null ? u.wideShield : wideMaxU) || 0;
    var wideRadU = Number(u.wideShieldRadius != null ? u.wideShieldRadius : (UI.gUnitDef(u) || {}).wideShieldRadius) || 0;
    var infCapU = (UI.infantryCapOf && isInfU) ? UI.infantryCapOf(u) : 0;
    var infFactorU = (UI.infantryFireFactor && isInfU) ? UI.infantryFireFactor(u) : 1;
    /* v0.20：机器人 / 跳帮状态 / 舰的 Angel 近战累计 */
    var isRobotU = UI.isRobot ? UI.isRobot(u) : false;
    var boardedShipU = u.boardedBy ? WG.getUnit(G, u.boardedBy) : null;
    var myShipU = (u.boarded && u.boardedShipUid) ? WG.getUnit(G, u.boardedShipUid) : null;
    var meleeDmgU = (u.ship && u.meleeDamage) ? Number(u.meleeDamage) : 0;
    var boardThU = (u.ship && UI.boardThreshold) ? UI.boardThreshold(G, u) : 0;
    var domDescU = '';
    if (domStatsU) { ['ground', 'air', 'space'].forEach(function (dm) { var dsX = domStatsU[dm]; if (!dsX) return; domDescU += (domDescU ? ' · ' : '') + UI.domainName(dm) + ' 闪' + (dsX.evasion != null ? dsX.evasion : (u.evasion || 0)) + '/移' + (dsX.move != null ? dsX.move : (u.move || 0)); }); }
    var isDeepU = UI.isDeepStrike ? UI.isDeepStrike(u) : false;
    var orbPowerU = Number(u.orbitPower) || 0;
    var hasWreckAb = ownWreckAb;
    var hpCls = hpRatio > 0.5 ? '' : hpRatio > 0.25 ? ' mid' : ' low';
    var html = '<div class="unit-card side-' + scls + '">';
    html += '<div class="uc-top">' +
      '<div class="uc-token">' + UI.esc(UI.unitShort(u)) + '</div>' +
      '<div class="uc-id"><div class="uc-name-row"><h2>' + UI.esc(UI.unitDisplayName(u)) + '</h2>' +
        '<span class="chip ' + scls + '">' + UI.esc(UI.sideName(side)) + '</span>' +
        (own ? '' : '<span class="chip">敌方</span>') +
      '</div>' +
      '<div class="uc-sub"><span>' + UI.esc(u.role || tpl.role || '单位') + '</span><span class="sep"></span><span>当前形态 · ' + UI.esc(UI.domainName(curForm)) + '</span>' + (multiDomain ? '<span class="sep"></span><span>可用 ' + UI.esc(domains.map(function (dm) { return UI.domainName(dm); }).join(' / ')) + '</span>' : '') + '<span class="sep"></span><span>占格 ' + (u.size || 1) + '</span><span class="sep"></span><span>朝向 ' + UI.esc(UI.dirName(u.facing)) + '</span></div>' +
      '</div>' +
      '<button class="icon-btn sm" data-action="deselect" title="取消选中（Esc）">' + UI.icon('x') + '</button>' +
    '</div>';
    // 状态 chip
    html += '<div class="uc-state">';
    if (actionable) html += '<span class="chip ok"><span class="cdot"></span>可行动</span>';
    else if (blockReason) html += '<span class="chip plain">' + UI.esc(blockReason) + '</span>';
    if (mode && mode.kind === 'attack' && d.sel && d.sel.uid === u.uid) html += '<span class="chip gold">选择攻击目标</span>';
    if (mode && mode.kind === 'ability' && d.sel && d.sel.uid === u.uid) html += '<span class="chip gold">选择技能落点</span>';
    if (u.overwatch) html += '<span class="chip concord">警戒中</span>';
    if (d.anyGround && mode && mode.kind === 'ability' && d.sel && d.sel.uid === u.uid) html += '<span class="chip gold">可切换地面战场</span>';
    if (multiDomain) html += '<span class="chip gold">多域 · ' + domains.length + '</span>';
    if (mode && mode.kind === 'domain' && d.sel && d.sel.uid === u.uid) html += '<span class="chip gold">选择转场落点</span>';
    if (curForm === 'air' && tr.airApPenalty > 0) html += '<span class="chip">空中 AP 上限 −' + tr.airApPenalty + '</span>';
    if (ownAura) html += '<span class="chip gold" title="同战场内、半径 ' + ownAura.radius + ' 格内的敌方单位闪避 −' + ownAura.penalty + '；多台可叠加">围猎光环 R' + ownAura.radius + ' · −' + ownAura.penalty + ' 闪避</span>';
    if (evNow.penalty > 0) html += '<span class="chip danger" title="受敌方围猎光环影响；有效闪避 ' + evNow.effective + '%（基础 ' + evNow.base + '%）">受围猎 −' + evNow.penalty + ' 闪避</span>';
    if (ownDeflect) html += '<span class="chip gold" title="刀劈导弹：被导弹命中时直击伤害为 0，仅受范围伤害；未命中不触发">刀劈导弹</span>';
    if (isDesc) html += '<span class="chip gold" title="本轮由太空降下：防空武器可把你当空中目标打（掩体按 0、无视地面视线阻挡）；本轮结束后失效">下降中</span>';
    if (ownReaction) html += '<span class="chip gold" title="轨道反应：轨道伤害结算前按有效闪避向远离中心方向移动（压制/围猎会减少步数）；普通合成人无反应">轨道反应</span>';
    if (crossDirs.length) html += '<span class="chip danger" title="交叉火力：已受 ' + crossDirs.length + ' 次攻击（来向 ' + UI.attr(UI.attackDirsHtml(u)) + '）；再被不同方向攻击时闪避 −8/60°（0/8/16/24）；命中后额外交叉压制 +1/2/3 层（不吃压制抗性）；结束自己激活后清空">交叉火力 ×' + crossDirs.length + '</span>';
    if (curFormation) html += '<span class="chip" title="当前队形（真实跨格 footprint）">队形 ' + UI.esc(curFormation) + ' · ' + (u.size || 1) + '格</span>';
    if (isCmdNode) html += '<span class="chip gold" title="指挥节点：本层指挥链的核心；该层失去全部节点会触发命中惩罚/轨道禁用">指挥节点</span>';
    if (isFlagship) html += '<span class="chip apex" title="联合体旗舰：被击沉后 Apex 全体命中 −8（永久）">旗舰</span>';
    if (isMissionU) html += '<span class="chip gold" title="临时任务单位：不占据点、不计 VP；任务结束（到达/失败）后清除">临时任务 · 不占点</span>';
    if (cmdPen) html += '<span class="chip danger" title="' + UI.attr((u.side === 'apex' ? '旗舰损失：Apex 全体命中 ' : '指挥链惩罚：本层命中 ') + cmdPen + '（引擎命中率已自动计入）') + '">' + (u.side === 'apex' ? '旗舰损失 ' : '指挥链 ') + cmdPen + ' 命中</span>';
    if (isTurret) html += '<span class="chip gold" title="炮塔自动朝向：移动后自动把朝向转向威胁最高 / 可击杀的可攻击目标（不改变移动经济）">炮塔自动朝向</span>';
    if (isAlwaysOv) html += '<span class="chip gold" title="帝国战舰永远警戒：每轮开始 / 结束激活后自动警戒；一轮一次；近防炮优先且不吃 −10 命中惩罚">永警戒</span>';
    if (hasAlwaysOvWU) html += '<span class="chip gold" title="防空导弹自带永远警戒（v0.29）：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填；速射高炮仍需 1 AP 开警戒">导弹永警戒</span>';
    if (turnPen) html += '<span class="chip danger" title="转向惩罚：本次激活已手动转向 → 之后攻击命中 −15（0 AP，不叠加；攻击后/结束激活清除）">转向 −' + turnPen + ' 命中</span>';
    if (nextApPen) html += '<span class="chip danger" title="透支灵能：下次行动 AP −' + nextApPen + '">透支：下次 AP −' + nextApPen + '</span>';
    if (evDebuff) html += '<span class="chip danger" title="透支灵能：闪避减半至第 ' + u.evasionDebuffUntil + ' 轮">闪避减半</span>';
    if (wreckTok) html += '<span class="chip gold" title="舰骸标记：任意战舰（敌我、可跨层）在 4 格内被击毁时获得；陨星之手消耗 1 枚">舰骸标记 ×' + wreckTok + '</span>';
    if (isDeepU) html += '<span class="chip gold" title="深降：转场 / 增援可落在敌警戒射程外任意合法格；禁入区=敌方 overwatch/alwaysOverwatch 武器覆盖；没有安全格则回退原入场">深降</span>';
    if (isDeepU || orbPowerU > 0) html += '<span class="chip" title="轨道收益：进入轨道时为制轨贡献 ' + orbPowerU + '（orbitPower）">轨道力 ' + orbPowerU + '</span>';
    if (duelInfU) html += '<span class="chip danger" title="同格有敌方步兵：搏杀中 → 有效闪避 ×0.4；该步兵本人攻击你 25% 自伤；其他友军远程（range>1）攻击你命中后 40% 转打该步兵（误伤/误中）；移开或步兵死亡恢复">同格搏杀 · 闪避 ×0.4</span>';
    if (duelInfilU) html += '<span class="chip danger" title="与敌方合成人同格：你（步兵）攻击它 25% 自伤；其他友军远程（range>1）攻击它命中后 40% 转打你（误伤/误中）">同格搏杀 · 敌方合成人</span>';
    if (isDefU) html += '<span class="chip gold" title="轨道防御设施：每回合开始先手自动开火；不主动行动；只打轨道敌方战舰；可被地面单位攻击">轨道防御</span>';
    else if (isStructU) html += '<span class="chip" title="建筑 / 设施：不主动行动">建筑设施</span>';
    if (isShipU) html += '<span class="chip gold" title="战舰武器平台：所有武器 0 AP；每门每次激活 1 次；可依次用所有武器打不同目标；移动耗 AP（v0.26；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动）、移动后仍可开火">战舰 · 0AP 武器</span>';
    if (domStatsU) html += '<span class="chip gold" title="' + UI.attr('分域属性（v0.14/v0.21）：' + domDescU + '；卡片数值随当前形态切换') + '">分域闪避/移动</span>';
    if (isCarrierU) html += '<span class="chip gold" title="航空母舰（v0.21）：机库剩 ' + carrierHangarU + ' 台；维修 ' + carrierRepairU + '；轨道阶段开始释放机载太空战机（周围 1~2 格；放不下留到下一轮）；航母被毁则未放飞库丢失">航母 · 机库 ' + carrierHangarU + ' · 维修 ' + carrierRepairU + '</span>';
    if (isFighterU) {
      var awayN = u.awayFrom ? Object.keys(u.awayFrom).length : 0;
      html += '<span class="chip gold" title="太空战机（v0.17）：本次移动后比起点更近 → 自身武器命中 +15；本次移动远离的敌方在下次移动前对你 −20 命中；武器较弱，靠交叉火力支援">太空战机' + (awayN ? ' · 远离 ' + awayN + ' 敌 −20' : '') + '</span>';
    }
    if (isRobotU) html += '<span class="chip" title="突击机器人（v0.20/v0.21）：HP ' + (u.hp != null ? u.hp : 8) + '/盾0/甲0/闪20/移5/AP2；机器人群 2×5=10；不吃步兵 cap/火力；不产舰骸；用于交叉火力/压制/堵路">机器人</span>';
    if (u.boarded || myShipU) html += '<span class="chip danger" title="跳帮中：在「' + ((myShipU && myShipU.name) || '敌舰') + '」内部；不受任何外来攻击/技能/范围伤害、不可选中/不可行动；舰下回合开始直接击毁（或提前被毁立即释放）">跳帮中' + (myShipU ? ' · ' + UI.esc(myShipU.name) : '') + '</span>';
    if (boardedShipU) html += '<span class="chip danger" title="被 Angel 跳帮：Angel 在舰内不可选中；下回合开始时本舰直接击毁；提前被击毁则 Angel 立即脱出；本舰仍可被其他单位攻击">被跳帮 · ' + UI.esc(UI.unitDisplayName(boardedShipU)) + '</span>';
    if (u.ship && (meleeDmgU > 0 || boardedShipU)) html += '<span class="chip ' + (meleeDmgU >= boardThU ? 'gold' : '') + '" title="Angel 近战累计 HP 伤害（只记 Angel 近战、无视盾后）；达到阈值 ' + boardThU + ' 后可被「跳帮」">近战累计 ' + meleeDmgU + ' / ' + boardThU + '</span>';
    if (wideMaxU > 0) html += '<span class="chip gold" title="广域护盾：范围 ' + wideRadU + ' 格；不随普通护盾混用、不自动回充；LC 被毁则失效；范围外对范围内目标的远程直接攻击由广域护盾全额吸收（不计规避/护甲/命中）">广域护盾 ' + wideCurU + ' / ' + wideMaxU + ' · 半径 ' + wideRadU + '</span>';
    if (isInfU) html += '<span class="chip" title="步兵分散：非范围直接攻击单次原始总伤上限 ' + infCapU + '（多段合计；范围技能不受）；受伤后火力按 0.5+0.5×HP/maxHP 下降">步兵分散 · 上限 ' + infCapU + ' · 火力 ' + Math.round(infFactorU * 100) + '%</span>';
    if (moveNowU > 0 && !isStructU) {
      if (isShipU) html += '<span class="chip ' + (freeLeftU > 0 ? 'gold' : '') + '" title="战舰每回合前 ' + shipFreeLimitU + ' 次移动免费（本回合已用 ' + shipFreeUsedU + '；剩余 ' + freeLeftU + '）；之后每次 ' + baseMoveCostU + ' AP">舰 · 免费首移 ' + (freeLeftU > 0 ? '可用（剩 ' + freeLeftU + '）' : '已用') + '</span>';
      html += '<span class="chip ' + (moveCostU === 0 ? 'gold' : '') + '" title="下一次移动实付 AP：' + moveCostU + '（非舰 ' + baseMoveCostU + ' AP；战舰免费次数用完后 ' + baseMoveCostU + ' AP）">下次移动 ' + moveCostU + ' AP</span>';
      if (isMovedU) html += '<span class="chip" title="本回合已移动 ' + moveCountU + ' 次；有 AP 可继续移动；移动后仍有 AP 不会自动结束激活">已移动 ' + moveCountU + ' 次</span>';
      if (d && d.canMove) html += '<span class="chip gold" title="可移动：点击蓝色高亮落点；本次消耗 ' + moveCostU + ' AP；移动后仍有 AP 可继续行动/再移动">可移动（' + moveCostU + ' AP）</span>';
      else html += '<span class="chip danger" title="当前不可移动：' + ((Number(u.ap) || 0) < moveCostU ? 'AP 不足（需 ' + moveCostU + ' AP）' : '无可用移动') + '">不可移动</span>';
    }
    if (passEnemyU) html += '<span class="chip gold" title="穿越敌方单位（v0.27）：可穿过与自身同层的敌方单位所在格；每进入一个含同层敌方的格子，该步移动力 ×' + passMultRuleU + '；不能停在敌方非步兵单位格（仍可钻入 1 个敌方步兵同格）；其他单位照旧不能穿敌">可穿敌 · 穿格 ×' + passMultRuleU + '</span>';
    if (hasMeleeU) html += '<span class="chip ' + (nextMeleeDiscU > 0 ? 'gold' : '') + '" title="近战行动点（v0.27）：近战攻击基础 ' + meleeBaseU + ' AP；成功移动后下一次行动若用近战武器 → 该次 −' + meleeDiscRuleU + ' AP（只作用于下一次行动；其他行动会消耗折扣；再移动可刷新）">' + (nextMeleeDiscU > 0 ? '移动后近战 −' + nextMeleeDiscU + '（下次 ' + Math.max(0, meleeBaseU - nextMeleeDiscU) + ' AP）' : '近战 ' + meleeBaseU + ' AP') + '</span>';
    if (evasionBuffOnU) html += '<span class="chip gold" title="过载机动（v0.28）：闪避 +' + evasionBuffBonusU + '，当前有效闪避 ' + evNow.effective + '%；持续到第 ' + evasionBuffUntilU + ' 轮结束；常规攻击命中被压到 5% 下限；必中 / 激光无掩体 100% 仍 100%">过载机动生效中：闪避 ' + evNow.effective + '（至第 ' + evasionBuffUntilU + ' 轮）</span>';
    if (steadyValU > 0) html += '<span class="chip ' + (steadyOnU ? 'gold' : '') + '" title="稳态射击 steadyAim：本回合未移动 → 命中 +' + steadyValU + '（已计入命中率）；本回合一旦移动（任意一次）即失效">稳定射击 ' + (steadyOnU ? '+' + steadyValU : '已失效') + '</span>';
    if (angelHuntU > 0) html += '<span class="chip danger" title="圣印：被圣骑圣裁命中，下次激活开始时 AP 降低 ' + angelHuntU + '（同轮最多 −2；扣完清零）；下次 AP 预估 ' + Math.max(0, apMax - angelHuntU) + '（基础 ' + apMax + '）">圣印 −' + angelHuntU + ' 下次 AP</span>';
    if (baneApPenU > 0) html += '<span class="chip gold" title="圣印（angelBane.apPenalty=' + baneApPenU + '）：命中天使之羽 → 其下次激活 AP−' + baneApPenU + '；同轮最多累计 −2；下次激活开始时扣 AP 并清零；日志【圣印】">圣印 · 命中天使 AP−' + baneApPenU + '</span>';
    html += '</div>';
    /* v0.7：空地同格 / 同格多单位切换（地图上图标已错开；这里也可直接点选） */
    var stackUnits = (UI.unitsAtCell && u.arenaId) ? UI.unitsAtCell(G, u.arenaId, u.x, u.y) : [];
    if (stackUnits.length > 1) {
      html += '<div class="stack-switch"><span class="ss-label">同格 ' + stackUnits.length + ' 个单位（空/地可叠 · 近身搏杀）</span>' + stackUnits.map(function (su) {
        var duelS = (UI.duelInfantryOf && UI.duelInfantryOf(G, su)) || (UI.duelInfiltratorOf && UI.duelInfiltratorOf(G, su));
        return '<button class="ss-btn' + (su.uid === u.uid ? ' is-on' : '') + '" data-action="select-unit" data-uid="' + UI.attr(su.uid) + '" title="' + UI.attr('切换查看：' + UI.unitDisplayName(su) + '（' + UI.unitForm(su) + '）') + '">' + UI.esc(UI.unitShort(su)) + ' ' + UI.esc(UI.unitDisplayName(su)) + (su.domain === 'air' ? ' · 空' : '') + (duelS ? ' · 搏' : '') + '</button>';
      }).join('') + '</div>';
    }
    // 血条等
    html += '<div class="vitals">' +
      '<div class="vital-row"><span class="vlabel">生命</span><span class="vital-track"><span class="vital-fill hp' + hpCls + '" style="width:' + Math.round(hpRatio * 100) + '%"></span></span><span class="vnum">' + u.hp + ' / ' + u.maxHp + '</span></div>' +
      (u.maxShield > 0
        ? '<div class="vital-row"><span class="vlabel">护盾</span><span class="vital-track"><span class="vital-fill shield" style="width:' + Math.round(UI.clamp((u.shield || 0) / u.maxShield, 0, 1) * 100) + '%"></span></span><span class="vnum">' + (u.shield || 0) + ' / ' + u.maxShield + '</span></div>'
        : '') +
      '<div class="vital-row"><span class="vlabel">压制</span><span class="vital-track"><span class="vital-fill sup" style="width:' + Math.min(100, (u.suppression || 0) * 20) + '%"></span></span><span class="vnum">' + (u.suppression || 0) + ' <small>/ 5</small></span></div>' +
    '</div>';
    // 属性
    var facingArcs = G.rules && G.rules.facingArcs !== false;
    html += '<div class="stat-grid">' +
      '<span class="stat" title="' + UI.attr('当前形态：' + UI.domainName(curForm) + (curForm === 'air' && tr.airApPenalty > 0 ? '（每阶段 AP 上限 -' + tr.airApPenalty + '）' : '') + '；AP 在阶段开始时回满') + '"><span>AP</span><b>' + u.ap + '<small>/' + apMax + '</small></b></span>' +
      '<span class="stat"><span>护甲</span><b>' + (u.armor || 0) + '</b></span>' +
      '<span class="stat" title="' + UI.attr(evNow.duel ? ('同格有敌方步兵「' + ((duelInfU && duelInfU.name) || '步兵') + '」：搏杀中 → 闪避 ×0.4（' + evNow.baseBeforeDuel + '% → ' + evNow.base + '%' + (evNow.penalty > 0 ? '，再受围猎 −' + evNow.penalty : '') + '）；有效闪避 ' + evNow.effective + '%') : (evNow.penalty > 0 ? '基础闪避 ' + evNow.base + '%；受敌方围猎光环 −' + evNow.penalty + '（' + evNow.sources.map(function (s) { return s.name + ' −' + s.penalty; }).join('、') + '），有效闪避 ' + evNow.effective + '%' : '闪避 ' + evNow.base + '%；命中率结算会用到有效闪避')) + '"><span>闪避</span><b>' + evNow.effective + '%' + (evNow.duel ? '<small> / 搏杀 ×0.4（基础 ' + evNow.baseBeforeDuel + '%）</small>' : (evNow.penalty > 0 ? '<small> / 基础 ' + evNow.base + '%</small>' : '')) + '</b></span>' +
      '<span class="stat" title="' + UI.attr((domStatsU ? '当前形态移动力（分域）：' + UI.domainName(curForm) + ' ' + moveNowU + '；' + domDescU + '；' : '移动力 ') + '；移动 AP：' + moveCostU + '（' + (isShipU ? '战舰免费首移剩 ' + freeLeftU + ' 次；之后每次 ' + baseMoveCostU + ' AP' : '非舰每次 ' + baseMoveCostU + ' AP') + '；本回合已移动 ' + moveCountU + ' 次；有 AP 可多次移动）') + '"><span>移动</span><b>' + moveNowU + '</b></span>' +
      '<span class="stat" title="' + UI.attr('真实跨格（v0.5）：占 ' + (u.size || 1) + ' 个六角格（footprint）；锚点 (' + u.x + ',' + u.y + ')；一格只能有一个单位') + '"><span>占格</span><b>' + (u.size || 1) + '<small> 格</small></b></span>' +
      '<span class="stat"><span>射界</span><b>' + (facingArcs ? arc + '°' : '360°') + '</b></span>' +
      '<span class="stat"><span>高度</span><b>' + (curForm === 'air' ? (u.altitude || u.airAltitude || 1) : '—') + '</b></span>' +
      '<span class="stat"><span>轨道力</span><b>' + (u.orbitPower || 0) + '</b></span>' +
      '<span class="stat"><span>压制抗性</span><b>' + (u.suppressionResist || 0) + '</b></span>' +
    '</div>';
    // 围猎光环 / 刀劈导弹 / 下降中 / 轨道反应 / 交叉火力 / 指挥链 / 旗舰 / 临时任务（v0.3~v0.6）
    if (ownAura || evNow.penalty > 0 || ownDeflect || isDesc || ownReaction || crossDirs.length || cmdPen || isCmdNode || isFlagship || isMissionU || isTurret || isAlwaysOv || turnPen || nextApPen || evDebuff || wreckTok || ownWreckAb || isDeepU || ownSabotAb || duelInfU || duelInfilU || isInfU || isShipU || isFighterU || isCarrierU || isRobotU || boardedShipU || myShipU || (u.ship && meleeDmgU > 0) || steadyValU > 0 || angelHuntU > 0 || baneApPenU > 0 || hasMeleeU || passEnemyU || evasionBuffOnU || hasAlwaysOvWU || (u.weapons || []).some(function (w) { return w.angelBane; }) || isDefU || isStructU || moveNoteU || domStatsU || wideMaxU > 0) {
      html += '<div class="trait-box">';
      if (isRobotU) { var rwU = (u.weapons || [])[0] || {}; html += '<div class="trait-line"><span class="t-ic">' + UI.icon('users') + '</span><span><b>突击机器人（v0.20/v0.21）</b>：Apex 陆军（<code>robot:true</code>）；HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / 闪 ' + (u.evasion || 0) + ' / 移 ' + moveNowU + ' / AP 2；机器人群 ' + (rwU.damage || 2) + '×' + (UI.shotsOf ? UI.shotsOf(rwU) : (rwU.shots || 5)) + '=' + ((rwU.damage || 2) * (UI.shotsOf ? UI.shotsOf(rwU) : (rwU.shots || 5))) + '、r' + (rwU.range || 8) + '、' + (rwU.accuracy || 60) + '%、压制 ' + (rwU.suppression || 2) + '、AP1；无技能；<b>不吃步兵分散/火力因子</b>（不是 infantry）；不产舰骸；无 infiltrator/ship；可被同格/范围/近战；用于<b>交叉火力、压制、堵路/挡圣骑</b>，代替合成人清杂。</span></div>'; }
      if (u.boarded || myShipU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>跳帮中（v0.20）</b>：在「' + UI.esc((myShipU && myShipU.name) || '敌舰') + '」内部；不受任何外来攻击/技能/范围伤害、不可选中、不可行动；<b>下回合开始</b>时该舰直接击毁、你在该舰位置重新出现（存活）；若该舰提前被击毁，你立即脱出（不被陪葬）；跳帮消耗 2 AP 并结束本次激活。</span></div>';
      if (boardedShipU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被跳帮（v0.20）</b>：' + UI.esc(UI.unitDisplayName(boardedShipU)) + ' 在舰内（不可选中、不受外来攻击）；<b>下回合开始时本舰直接击毁</b>，Angel 在本舰位置出现；若本舰提前被击毁，Angel 立即脱出；本舰仍可被其他单位攻击/技能/范围伤害；每舰只可被跳一次。</span></div>';
      if (u.ship) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>跳帮阈值（v0.20）</b>：Angel 近战累计 HP 伤害 <b>' + meleeDmgU + ' / ' + boardThU + '</b>' + (meleeDmgU >= boardThU ? '（<b>已达阈值</b>，邻近的 Angel 可「跳帮」）' : '（需达到 ' + boardThU + ' = 最大HP×1/4）') + '；只累计 Angel 近战造成的 HP 伤害（无视盾后）；跳帮 2 AP/0 CP/射程 1；每舰一次。</span></div>';
      if (isDefU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>轨道防御设施（v0.13）</b>：<b>不主动行动</b>（AP 0 / 移 0）；<b>每回合开始时先手自动开火 1 次</b>（先于所有单位；不耗 AP；无舰不开火）；只打轨道上的敌方<b>战舰</b>（<code>ship</code>；Angel / 战机不是战舰）；目标优先旗舰（缴获巡洋舰）→ orbitPower → HP；轨道防御炮 24/70、射程 99、仅 space、跨战场、ignoreCover、压制 2；可被地面单位攻击（HP 40 / 甲 4 / 闪 0），被毁后不再射击；不占指挥节点、不产残骸。</span></div>';
      if (isShipU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>战舰武器平台（v0.13）</b>：所有武器 <b>0 AP</b>（每门每次激活可开火 1 次；可依次用所有武器打不同目标）；<b>移动耗 AP（v0.26）</b>：每回合前 ' + shipFreeLimitU + ' 次免费（本回合已用 ' + shipFreeUsedU + ' / 剩余 ' + freeLeftU + '），之后每次 ' + baseMoveCostU + ' AP；有 AP 可多次移动；移动后仍可用剩余 AP 开火；AP 仍用于技能（战舰无技能）；alwaysOverwatch 保留。</span></div>';
      if (isCarrierU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>航空母舰（v0.21）</b>：HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / 移 ' + moveNowU + ' / AP ' + (u.ap != null ? u.ap : 3) + ' / 轨道力 ' + (u.orbitPower || 0) + '；<b>机库 ' + carrierHangarU + '</b>（当前剩余；初始 3 台）——轨道阶段开始时释放机载太空战机到航母周围 1~2 格合法空格（优先相邻；放不下留到下一轮；新机当回合可行动）；<b>维修 ' + carrierRepairU + '</b>——轨道阶段开始时航母 3 格内己方太空战机各回复 ' + carrierRepairU + ' HP（不超过上限；航母本身不修；只修战机）；航母被毁：已放飞战机仍在、未放飞机库丢失；武器：近防炮 10×6 + 导弹发射器 24/65 r14（无主炮）；战机 orbitPower 0。</span></div>';
      if (isFighterU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>太空战机（v0.17）</b>：本次移动后若比起点更接近某目标 → 对它的武器命中 <b>+15</b>（仅自身武器）；本次移动后比起点更远离的敌方单位，在你下次移动前对你 <b>−20 命中</b>（<code>awayFrom</code>；当前 ' + (u.awayFrom ? Object.keys(u.awayFrom).length : 0) + ' 个）；武器较弱，主要靠<b>交叉火力支援</b>；移动耗 AP（非舰 1 AP；有 AP 可多次移动；本回合首次移动后 steadyAim 失效）。</span></div>';
      if (isFighterU && u.awayFrom && Object.keys(u.awayFrom).length) {
        var awayNames = [];
        Object.keys(u.awayFrom).forEach(function (uidA) { var au = WG.getUnit(G, uidA); if (au) awayNames.push(au.name); });
        html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被远离（−20 命中）</b>：' + UI.esc(awayNames.join('、') || '敌军') + ' 本次移动远离了你 → 在你下次移动前，它们攻击你命中 <b>−20</b>。</span></div>';
      }
      if (moveNoteU && !isStructU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>移动（v0.26）</b>：非舰每次移动耗 <b>' + baseMoveCostU + ' AP</b>；战舰每回合首次移动免费（本回合已用 ' + shipFreeUsedU + ' / ' + shipFreeLimitU + '，剩余 <b>' + freeLeftU + '</b> 次），之后每次 ' + baseMoveCostU + ' AP；<b>有 AP 可多次移动</b>（本回合已移动 ' + moveCountU + ' 次）；下一次移动实付 <b>' + moveCostU + ' AP</b>；<b>移动后若还有 AP 不会自动结束激活</b>；AP 不足且无免费舰移时不可移动；AP 用尽且无免费舰移会自动结束。' + (passEnemyU ? '<b>可穿敌（v0.27）</b>：可穿过同层敌方单位所在格，进入敌占格该步移动力 ×<b>' + passMultRuleU + '</b>（不能停在敌方非步兵单位格）。' : '') + '</span></div>';
      if (hasMeleeU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('sword') + '</span><span><b>近战与行动点（v0.27）</b>：AP 上限 <b>' + apMax + '</b>（天使之羽 v0.27 为 4）；「' + UI.esc(meleeWU.name || '近战攻击') + '」基础 <b>' + meleeBaseU + ' AP</b>（必中 / 对舰无视盾 / 无限）；<b>移动后下一次近战 −' + meleeDiscRuleU + '</b>：<b>成功移动后下一次行动</b>若用带 <code>melee:true</code> 的武器攻击 → 该次行动点 <b>−' + meleeDiscRuleU + '</b>（' + meleeBaseU + '→' + Math.max(0, meleeBaseU - meleeDiscRuleU) + '）；只作用于下一次行动：远程 / 技能 / 转向 / 警戒 / 转场会消耗折扣，再移动会刷新；当前' + (nextMeleeDiscU > 0 ? '<b>有折扣（下次近战 ' + Math.max(0, meleeBaseU - nextMeleeDiscU) + ' AP）</b>' : '无折扣') + '。机动穿插：AP ' + apMax + ' 时可「移动（1 AP）→ 近战（' + Math.max(0, meleeBaseU - meleeDiscRuleU) + ' AP）」连做两次；原地近战每次 ' + meleeBaseU + ' AP（鼓励穿插，不站桩）。</span></div>';
      if (passEnemyU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>穿越敌方单位（v0.27）</b>：寻路 / 可达格允许穿过<b>与自身同层</b>的敌方单位所在格；<b>每进入一个含同层敌方的格子，该步移动力 ×' + passMultRuleU + '</b>（地面按地形成本 ×' + passMultRuleU + '，空 / 太每格 1→' + passMultRuleU + '）；<b>不能停在</b>敌方非步兵单位格（仍可钻入恰好 1 个敌方步兵同格）；每次移动仍 1 AP；警戒按路径逐格触发照旧；其他单位不受影响（照旧不能穿敌）。</span></div>';
      if (evasionBuffOnU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>过载机动生效中（v0.28）</b>：闪避 <b>+' + evasionBuffBonusU + '</b>（基础 ' + evNow.rawBase + '% → 有效 <b>' + evNow.effective + '%</b>）；<b>至第 ' + evasionBuffUntilU + ' 轮结束</b>（施放当轮余下 + 下一轮整轮）；生效中不能重复施放；常规攻击命中被压到 <b>5% 下限</b>，必中 / 激光打无掩体 <b>100%</b> 不变。</span></div>';
      if (angelHuntU > 0) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>圣印（v0.26）</b>：被圣骑「圣裁」命中 → 下次激活开始时 AP 降低 <b>' + angelHuntU + '</b>（同轮最多累计 −2；扣完清零）；<b>下次 AP 预估：基础 ' + apMax + ' − ' + angelHuntU + ' = ' + Math.max(0, apMax - angelHuntU) + '</b>；命中你的圣骑武器带 <code>angelBane.apPenalty</code>。</span></div>';
      if (steadyValU > 0) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>稳态射击（steadyAim，v0.26）</b>：本回合<b>未移动</b> → 命中 <b>+' + steadyValU + '</b>（当前' + (steadyOnU ? '生效' : '已失效') + '；已计入目标命中率/预览）；本回合一旦移动（任意一次，含免费舰移）即失效。</span></div>';
      if ((u.weapons || []).some(function (w) { return w.angelBane; })) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>圣裁（angelBane，v0.26）</b>：对<b>天使之羽</b>命中 <b>+20</b> 且<b>全额伤害</b>；对<b>非天使</b>目标伤害 <b>×0.25</b>（命中 +20 仅对天使；两种加成都已计入目标命中/伤害预览）；<b>圣印</b>：命中天使 → 其下次激活 AP−' + (baneApPenU || 1) + '（同轮最多累计 −2；下次激活开始时扣 AP 并清零；日志【圣印】）。</span></div>';
      if (domStatsU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('layers') + '</span><span><b>分域属性（v0.14/v0.21）</b>：' + UI.esc(domDescU) + '；当前形态：闪 <b>' + evNow.base + '%</b> / 移 <b>' + moveNowU + '</b>（切换形态即切换；HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / AP ' + apMax + ' 不变）；命中率与可达格都按当前形态。</span></div>';
      if (wideMaxU > 0) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>广域护盾（v0.14）</b>：<b>' + wideCurU + ' / ' + wideMaxU + '</b>，半径 <b>' + wideRadU + '</b> 格；与普通护盾（' + (u.shield || 0) + ' / ' + (u.maxShield || 0) + '）分开、<b>不自动回充</b>；LC 被毁则失效。敌方从半径外对范围内（含 LC）目标发动 range&gt;1 的直接攻击（含多段 / 导弹；不含近战 / 范围技能 / 轨道 / 陨星）→ <b>不掷命中、不计规避 / 护甲</b>，直接按全额伤害（damage × shots）扣广域护盾；护盾 0 后正常结算；攻击者在半径内或目标在半径外 → 正常闪避 / 护甲。</span></div>';
      if (isInfU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('users') + '</span><span><b>步兵分散 / 火力下降（v0.14）</b>：非范围直接攻击（多段 / 导弹 / 近战 / 单发）单次<b>原始总伤上限 ' + infCapU + '</b>（多段合计；范围技能 / 轨道 / 陨星不受）；受伤后火力 ×(0.5 + 0.5 × HP / maxHP)（当前 HP ' + u.hp + ' / ' + u.maxHp + ' → <b>火力 ' + Math.round(infFactorU * 100) + '%</b>；每段 floor(伤害 × 系数) 至少 1；满血 100%、半血 75%、残血 50%；命中 / 精度不变）。</span></div>';
      if (ownSabotAb) {
        var sabAbU = (G && G.content && G.content.abilities && G.content.abilities.apex_sabotage) || UI.content.abilities.apex_sabotage || {};
        var sabRpU = (sabAbU.range != null ? sabAbU.range : 1), sabApU = (sabAbU.apCost != null ? sabAbU.apCost : 3);
        html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>断点破坏（v0.13）</b>：<b>' + sabApU + ' AP / 0 CP</b>、射程 <b>' + sabRpU + '</b>' + (sabRpU <= 1 ? '（须站到据点格或相邻格）' : '') + '；当前战场内一个未破坏据点 → 该据点 <b>受损</b>（收益减半：effectiveVp = max(1, ceil(vp/2))；<b>仍可占领</b>、仍按有效 VP 结算；地图/面板显示「受损」），Apex 立即 <b>+' + (UI.vpRules ? UI.vpRules(G).sabotage : 2) + ' VP</b>；每据点只能破坏一次；仅天使之羽拥有。</span></div>';
      }
      if (duelInfU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>同格搏杀（闪避 ×0.4）</b>：与敌方步兵「' + UI.esc(duelInfU.name || '步兵') + '」同格；有效闪避 ' + evNow.baseBeforeDuel + '% → <b>' + evNow.base + '%</b>（×0.4 向下取整；移开 / 步兵死亡恢复）。该步兵<b>本人</b>攻击你：<b>25% 自伤</b>（自身承受本次总伤×0.5、攻击不命中你）；其他友军<b>远程（range&gt;1）</b>攻击你：命中后 <b>40%</b> 转打该步兵（同侧=误伤友军，异侧=误中）。</span></div>';
      if (duelInfilU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>同格搏杀（步兵）</b>：与敌方合成人「' + UI.esc(duelInfilU.name || '合成人') + '」同格；你（步兵）攻击它：<b>25% 自伤</b>（自身承受本次总伤×0.5、攻击不命中它）；其他友军<b>远程（range&gt;1）</b>攻击它：命中后 <b>40%</b> 转打你（同侧=误伤友军，异侧=误中）；合成人攻击你正常。</span></div>';
      else if (isInfU && !duelInfilU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('info') + '</span><span><b>步兵 · 同格搏杀规则</b>：若与你同格的是敌方合成人（Angel / 普通合成人），你攻击它时 <b>25% 自伤</b>（自身承受本次总伤×0.5）；其他友军远程（range&gt;1）攻击它命中后 <b>40%</b> 转打你（同侧=误伤友军，异侧=误中）；合成人同格时闪避 ×0.4。当前未与敌方合成人同格。</span></div>';
      if (isDeepU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>深降</b>：跨战场转场 / 增援入场时可选<b>任意合法空格</b>，只要不在敌方警戒范围内（敌方 <code>overwatch</code> / <code>alwaysOverwatch</code> 单位的任一武器按 range / arc / targets 覆盖该格；红/斜线格 = 禁入区）。没有安全格时回退原入场规则并警告。进入轨道为制轨贡献 <b>' + orbPowerU + '</b>（轨道力）。</span></div>';
      if (hasAlwaysOvWU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>防空导弹 · 永远警戒（v0.29）</b>：防空导弹自带 <code>alwaysOverwatch</code>——<b>无需开警戒、不占 AP</b>，敌方进入射程即自动警戒射击；<b>每阶段 1 发</b>，<b>自己行动结束后 / 下一轮重新装填</b>（与战舰永警戒同口径）；开火不改变 / 不消耗 <code>unit.overwatch</code>；<b>任何形态 / 层间转场</b>（ground↔air / air↔space / ground↔space 等，视为经过空中）都会触发防空导弹警戒射击（−10 命中；开火后该武器本阶段已用）；命中被刀劈 → 仅范围伤害，空中溅射不伤地面单位（含相邻地面合成人）；<b>速射高炮仍需 1 AP 开警戒</b>（普通警戒），不享受永警戒。</span></div>';
      if (isTurret) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>炮塔自动朝向</b>：移动结束后，引擎自动把朝向转向射界/射程内可攻击的「一发可击毁」目标，否则威胁最高者；只影响 facing / 射界（炮塔与移动朝向解耦），不消耗额外 AP。攻击前仍可手动转向。</span></div>';
      if (isAlwaysOv) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>永远警戒</b>：帝国战舰（巡洋舰 / 护卫舰 / 天使歼击舰）每轮开始自动进入警戒，结束自己激活后自动重新警戒；无需花 AP；<b>一轮一次</b>警戒射击（用掉后到下次装填 / 下一轮），不是无限连射。警戒射击用 <b>近防炮（CIWS）优先</b>，且近防炮不吃警戒射击的 −10 命中减益；普通武器警戒仍 −10。</span></div>';
      if (turnPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>转向惩罚 ' + turnPen + '</b>：本次激活已手动转向 → 之后攻击命中 <b>−' + turnPen + '</b>（转向 0 AP；多次转向不叠加）；攻击后 / 结束激活清除；坦克炮塔自动朝向不触发。</span></div>';
      if (nextApPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>透支灵能</b>：为保命自动透支 → <b>下次行动 AP −' + nextApPen + '</b>（下次激活生效后清零）；闪避减半至第 ' + (u.evasionDebuffUntil != null ? u.evasionDebuffUntil : '—') + ' 轮（轨道规避也按减半后的闪避）。</span></div>';
      if (evDebuff && !nextApPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>闪避减半</b>：透支灵能后 1 回合内闪避减半（基础 ' + evNow.rawBase + '% → ' + evNow.base + '%；轨道规避同样用减半后的闪避），至第 ' + u.evasionDebuffUntil + ' 轮。</span></div>';
      if (wreckTok || ownWreckAb) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>舰骸标记 ×' + wreckTok + '</b>：任意<b>战舰</b>（敌我皆可、可跨层）在天使之羽 <b>4 格内</b>被击毁时获得 1 枚（同一舰只给最近的一只天使；炮船也算）；可累计。<b>陨星之手</b>（2 AP / 0 CP）：消耗 1 枚，在任一地面战场指定格砸下——目标格 + 周围 6 格（距离 ≤1）<b>直击 40</b>，距离 2 = <b>24</b>，距离 3 = <b>12</b>（半径 3，无差别，含友军；无天使特攻），并生成半径 2 舰骸地形；无标记不可用；其他合成人没有该技能。</span></div>';
      if (isMissionU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>临时任务</b>：遭遇战临时单位；<b>不占据点、不计 VP</b>；到达 / 失败后清除，不保留（临时指挥车到达后转为正式指挥节点）。</span></div>';
      if (isCmdNode) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('layers') + '</span><span><b>指挥节点</b>：本层指挥链的核心。本层失去全部指挥节点 → 该层帝国单位命中惩罚（轨道 −5 连带 / 战区 −10 连带 −5 / 战术 −10）且轨道技能禁用；可在下一轮由此单位「增派指挥节点」到失去的低层。</span></div>';
      if (isFlagship) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>联合体旗舰</b>：被击沉后 Apex 全体单位命中 <b>−8</b>（整场永久）；想定没有旗舰则无此减益。联合体没有指挥链惩罚。</span></div>';
      if (cmdPen) {
        var penReason = u.side === 'apex' ? '联合体旗舰被击沉' : ('帝国指挥链损失：' + ['orbit', 'theater', 'tactical'].filter(function (l) { return cmdSt && cmdSt.layers[l] && cmdSt.layers[l].lost; }).map(UI.layerName).join(' / '));
        html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>命中惩罚 ' + cmdPen + '</b>：' + UI.esc(penReason) + '；本层命中率已自动 ' + cmdPen + '（最低 5% 不变；与围猎 / 交叉火力叠加）。</span></div>';
      }
      if (ownReaction) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>轨道反应</b>：轨道伤害（齐射/激光每轮）结算前，按有效闪避（基础 25 − 压制×5 − 围猎光环）÷10 步（上限 3）朝远离中心方向移动；被压制/围猎会减少步数；普通合成人无反应。锁定激光仍会追踪她的锚点。</span></div>';
      if (ownReaction) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('target') + '</span><span><b>天使歼击炮</b>：命中时若伤害 &gt; 剩余护盾/2 → <b>护盾过载</b>（盾→0；身体伤害 = 伤害 − 剩余护盾/2，<b>不扣护甲</b>）；否则按普通护盾结算。身体伤害会致死时自动<b>透支灵能</b>保命：身体伤害减半、<b>下次行动 AP −2</b>、<b>闪避减半 1 回合</b>（至本轮+1，轨道规避同用）；不致死不透支。</span></div>';
      if (crossDirs.length) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>交叉火力</b>：已受 ' + crossDirs.length + ' 次攻击（来向：' + UI.esc(UI.attackDirsHtml(u)) + '）；下次从不同方向再攻击时，方向每差 60° 闪避再降 <b>8</b>（0/8/16/24）；命中后按最大夹角档位额外施加<b>交叉压制 1/2/3 层</b>（不受压制抗性抵减，与武器压制叠加到上限 5）；结束自己激活后清空。</span></div>';
      if (isDesc) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>下降中</b>：本轮从太空降下；防空武器可把你当作空中目标打（掩体按 0、无视地面视线阻挡）；本轮结束后失效。</span></div>';
      if (ownDeflect) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>刀劈导弹</b>：被导弹命中时直击伤害为 0、不造成直击压制，仅受范围伤害（<code>splash</code>）；未命中不触发。</span></div>';
      if (ownAura) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>围猎光环</b>：同战场、半径 ' + ownAura.radius + ' 格内的敌方单位闪避 −' + ownAura.penalty + '%（多台可叠加；不影响移动与占点）。</span></div>';
      if (evNow.penalty > 0) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>受围猎压制</b>：有效闪避 ' + evNow.base + '% → <b>' + evNow.effective + '%</b>（' + UI.esc(evNow.sources.map(function (s) { return s.name + ' −' + s.penalty; }).join('、')) + '）。</span></div>';
      html += '</div>';
    }
    if (u.desc || tpl.desc) html += '<p class="uc-desc">' + UI.esc(u.desc || tpl.desc) + '</p>';
    // 形态与转场（多域）
    html += UI.domainBlockHtml(u, d);

    // v0.5：队形切换（footprints；1 AP；锚点不变；仅当前激活单位）
    var formsF = (u.footprints && u.footprints.length > 1 && WG.getFormations) ? WG.getFormations(G, u.uid) : [];
    if (formsF.length > 1) {
      html += '<div class="uc-block formation-block"><div class="uc-block-title"><span class="bt">' + UI.icon('layers') + '队形</span><span class="bnote">换队形 1 AP · 锚点与朝向不变 · 新队形须全部合法</span></div><div class="formation-row">' +
        formsF.map(function (f) {
          var disF = !own || !actionable || f.current || !f.ok || u.ap < 1;
          var ttlF = f.current ? '当前队形' : (!f.ok ? '新队形有格子被占 / 不可进入' : (u.ap < 1 ? '行动点不足（换队形需要 1 AP）' : (!actionable ? (blockReason || '当前无法行动') : '换为「' + f.name + '」（消耗 1 AP；锚点不变）')));
          return '<button class="formation-btn' + (f.current ? ' is-cur' : '') + '" data-action="formation" data-shape="' + f.index + '"' + (disF ? ' disabled' : '') + ' title="' + UI.attr(ttlF) + '">' + UI.esc(f.name) + ' <span class="dim">' + (f.cells ? f.cells.length : 0) + ' 格</span></button>';
        }).join('') +
        '</div><div class="w-note">当前 ' + UI.esc(curFormation || '队形') + '；点击其它队形可换形（1 AP）。换队形只改占格，不改变锚点/朝向/位置；新队形全部格必须在地图内、可通行、未被其它单位占用。</div></div>';
    }

    // v0.6：增派指挥节点（由本层存活 commandNode 向已损失的低层派出临时任务）
    var dispInfo = (own && isCmdNode && !isMissionU && UI.dispatchInfoFor) ? UI.dispatchInfoFor(G, u.uid) : null;
    if (dispInfo) {
      var draftD = (UI.state.dispatch && UI.state.dispatch.uid === u.uid) ? UI.state.dispatch : null;
      var tgtLayersD = (dispInfo.targets || []).map(function (t) { return t.layer || t; });
      var chosenD = draftD ? draftD.targetLayer : (tgtLayersD[0] || '');
      var maxEscD = dispInfo.maxEscorts != null ? dispInfo.maxEscorts : 2;
      var escD = draftD ? Math.max(0, Math.min(maxEscD, Number(draftD.escorts) || 0)) : 0;
      var baseCPD = dispInfo.baseCP != null ? dispInfo.baseCP : 2, perCPD = dispInfo.escortCP != null ? dispInfo.escortCP : 1;
      var costCPD = baseCPD + escD * perCPD, costAPD = dispInfo.apCost != null ? dispInfo.apCost : 1;
      var cpNowD = G.cp ? (G.cp.concord || 0) : 0;
      var noAffordD = cpNowD < costCPD || u.ap < costAPD;
      html += '<div class="uc-block dispatch-block"><div class="uc-block-title"><span class="bt">' + UI.icon('flag') + '增派指挥节点</span><span class="bnote">1 AP + 2 CP + 每架护航 1 CP（0~2 架）· 第 ' + (G.round + 2) + ' 轮到达</span></div>';
      if (!dispInfo.ok) {
        html += '<div class="dispatch-reason">不可用：' + UI.esc(dispInfo.reason || '当前无法增派指挥节点') + '</div>';
      } else if (!draftD) {
        html += '<button class="btn btn-sm" data-action="dispatch-open">增派指挥节点…</button> <span class="w-note" style="display:inline">可派往已失去节点且无进行中任务的低层：<b>' + UI.esc(tgtLayersD.map(UI.layerName).join(' / ')) + '</b></span>';
      } else {
        html += '<div class="dispatch-panel">' +
          '<div class="dispatch-row"><span class="dispatch-lb">目标层</span>' + tgtLayersD.map(function (layer) { return '<button class="dispatch-opt' + (layer === chosenD ? ' is-on' : '') + '" data-action="dispatch-target" data-layer="' + UI.attr(layer) + '">' + UI.esc(UI.layerName(layer)) + '层</button>'; }).join('') + '</div>' +
          '<div class="dispatch-row"><span class="dispatch-lb">护送</span>' + [0, 1, 2].filter(function (n) { return n <= maxEscD; }).map(function (n) { return '<button class="dispatch-opt' + (n === escD ? ' is-on' : '') + '" data-action="dispatch-escort" data-n="' + n + '">' + n + ' 架' + (n ? '（+' + n + ' CP）' : '') + '</button>'; }).join('') + '</div>' +
          '<div class="dispatch-cost">消耗：<b>' + costAPD + ' AP</b> + <b>' + costCPD + ' CP</b>（当前 AP ' + u.ap + ' / CP ' + cpNowD + '）· 目标：' + UI.esc(UI.layerName(chosenD)) + '层 · 护送 ' + escD + ' 架太空战机' + (noAffordD ? ' · <b class="dispatch-warn">资源不足：' + (cpNowD < costCPD ? 'CP 不足' : 'AP 不足') + '</b>' : '') + '</div>' +
          '<div class="dispatch-actions"><button class="btn btn-sm btn-primary" data-action="dispatch-confirm"' + (noAffordD ? ' disabled' : '') + '>确认增派</button><button class="btn btn-sm btn-ghost" data-action="dispatch-cancel">取消</button></div>' +
          '<div class="w-note">出发后成为临时任务：预计第 ' + (G.round + 2) + ' 轮到达目标层；若联合体在高层占优可能被察觉（60%）→ 战术层遭遇战（护送临时指挥车 + 太空战机 vs 2 个拦截者）；同一目标层同时只能有 1 个任务。到达后新指挥节点恢复该层指挥链，遭遇战失败则仍中断。</div>' +
        '</div>';
      }
      html += '</div>';
    }

    // 目标选择提示
    if (mode && mode.kind === 'attack' && d.sel && d.sel.uid === u.uid) {
      var wd = d.weapons[mode.weaponIndex];
      var wExtra = '';
      if (wd && wd.ammo && !wd.ammo.infinite) wExtra += '（剩余弹药 ' + wd.ammo.left + '/' + wd.ammo.max + ' · 消耗 ' + wd.apCost + ' AP）';
      var wNote = '';
      if (wd && wd.laser) wNote += ' 激光：目标无掩体时必中；有掩体按普通公式。烟幕不再硬挡激光——烟幕内仍可命中，但激光伤害 −75%（按掩体 2 计命中）。';
      if (wd && wd.weapon && wd.weapon.antiAir) wNote += ' 专业防空：可攻击空中目标与「下降中」地面单位（掩体按 0、无视地面视线阻挡）。';
      if (wd && wd.weapon && wd.weapon.angelKiller) wNote += ' 天使歼击炮：对天使之羽命中时——伤害 > 剩余护盾/2 → 护盾过载（盾→0；身体 = 伤害 − 盾/2，不扣甲）；否则普通护盾结算。身体伤害会致死时自动透支保命（身体减半、下次 AP −2、闪避减半 1 回合）；不致死不透支。详见目标列表上的「天使歼击预览」。';
      if (wd && UI.isMultiShot(wd.weapon)) wNote += ' 速射多段：每段 ' + (Number(wd.weapon.damage) || 0) + ' 伤害 × ' + UI.shotsOf(wd.weapon) + ' 发 = ' + (UI.shotsOf(wd.weapon) * (Number(wd.weapon.damage) || 0)) + '；每发单独命中、单独扣盾/甲；一段击毁后余段不结算；一次攻击只耗 1 AP / 1 弹药、只触发一次警戒/后坐力/交叉。';
      if (wd && wd.weapon && wd.weapon.ciws) wNote += ' 近防炮（CIWS）：警戒射击优先使用，且不吃警戒 −10 命中惩罚。';
      if (wd && wd.weapon && wd.weapon.cooldown) wNote += ' 冷却 ' + wd.weapon.cooldown + '：发射后下一轮不能再次射击。';
      if (wd && d.sel && wd.targets && wd.targets.length && UI.duelAttackInfo) {
        var dSelfN = null, dRedN = null;
        wd.targets.forEach(function (t) { var tuX = WG.getUnit(G, t.targetUid); var dkX = tuX ? UI.duelAttackInfo(G, d.sel, tuX, wd.weapon) : null; if (!dkX) return; if (dkX.kind === 'self' && !dSelfN) dSelfN = dkX; if (dkX.kind === 'redirect' && !dRedN) dRedN = dkX; });
        if (dSelfN) wNote += ' 同格搏杀（自伤）：你是与敌方合成人同格的步兵——攻击它 25% 自伤（自身承受本次总伤×0.5，攻击不命中目标）；合成人闪避 ×0.4 已计入命中率。';
        if (dRedN) wNote += ' 同格搏杀（' + (dRedN.friendly ? '误伤友军' : '误中') + '）：目标同格有步兵「' + (dRedN.inf.name || '步兵') + '」——本次远程攻击命中后 40% 转打该步兵（' + (dRedN.friendly ? '同侧=误伤友军' : '异侧=误中') + '）；目标闪避 ×0.4 已计入命中率。';
      }
      if (wd && wd.weapon && wd.targets && wd.targets.length) {
        var wsNoteN = null, capNoteN = false, capValN = 0, infFireNoteN = false, fAppN = null, fAwayN = false;
        wd.targets.forEach(function (t) {
          var tuY = WG.getUnit(G, t.targetUid); if (!tuY) return;
          if (!wsNoteN && UI.wideShieldInfo) { var wsY = UI.wideShieldInfo(G, d.sel, tuY, wd.weapon); if (wsY) wsNoteN = wsY; }
          if (UI.isInfantry && UI.isInfantry(tuY)) { capNoteN = true; capValN = UI.infantryCapOf ? UI.infantryCapOf(tuY) : 12; }
          if (!fAppN && UI.fighterApproach) { var fAppY = UI.fighterApproach(G, d.sel, tuY); if (fAppY && fAppY.plus > 0) fAppN = fAppY; }
          if (!fAwayN && UI.fighterAwayPenalty && UI.fighterAwayPenalty(G, d.sel, tuY) < 0) fAwayN = true;
        });
        if (isInfU) infFireNoteN = true;
        if (wsNoteN) wNote += ' 广域护盾（v0.14）：' + (wsNoteN.lc.name || '陆行巡洋舰') + ' 半径 ' + wsNoteN.radius + ' 会吸收本次全额 ' + wsNoteN.full + '（不掷命中/不计规避/护甲；护盾剩 ' + wsNoteN.left + '/' + wsNoteN.lc.wideShieldMax + '；不溢出；护盾 0 后正常结算）。';
        if (wd.weapon.autoHit) wNote += ' 必中（v0.14）：命中=100，不掷骰、不计算闪避/掩体/压制/警戒/转向。';
        var anyShipT = false; wd.targets.forEach(function (t) { var tuS = WG.getUnit(G, t.targetUid); if (tuS && tuS.ship) anyShipT = true; });
        if (wd.weapon.ignoreShieldVsShip && anyShipT) wNote += ' 对舰无视盾（v0.14）：目标为战舰时伤害直接扣 HP（护盾保留；装甲仍生效）。';
        if (capNoteN) wNote += ' 步兵分散（v0.17）：目标为步兵 → 本次非范围直接攻击总伤上限 ' + (capValN || 5) + '（多段合计；范围技能不受）。';
        if (infFireNoteN) wNote += ' 步兵火力下降（v0.14）：当前 ' + Math.round((UI.infantryFireFactor ? UI.infantryFireFactor(d.sel) : 1) * 100) + '%，每段伤害按系数缩放（round，至少 1）；命中/精度不变。';
        if (fAppN) wNote += ' 太空战机接近（v0.17）：本次移动后比起点更接近目标（' + fAppN.d0 + '→' + fAppN.d1 + ' 格）→ 自身武器命中 +15。';
        if (fAwayN) wNote += ' 被远离（v0.17）：目标为太空战机，且你本次移动远离了它 → 直到它下次移动前对你 −20 命中。';
      }
      if (d.sel.turnPenalty) wNote += ' 转向惩罚：本次激活命中 −' + d.sel.turnPenalty + '（转向 0 AP，不叠加；引擎已计入命中率）。';
      if (wd && wd.weapon && wd.weapon.missile) wNote += ' 导弹：命中后溅射半径 ' + (wd.weapon.splashRadius != null ? wd.weapon.splashRadius : 1) + ' 内所有单位（' + (wd.weapon.splash || 0) + ' 点）；若目标会「刀劈导弹」，直击伤害为 0、仅按范围伤害结算；未命中不触发。';
      if (wd && wd.weapon && wd.weapon.recoil) wNote += ' 后坐力：开火后沿反方向后退 ' + wd.weapon.recoil + ' 格（命中与否都退）；无合法格则原地不动。';
      var anyCrossDirs = Object.keys(d.attackTargets).some(function (tuid) { var tuCr = WG.getUnit(G, tuid); return tuCr && tuCr.attackDirs && tuCr.attackDirs.length; });
      if (anyCrossDirs) wNote += ' 交叉火力：目标已受其它方向攻击，命中率已按夹角降低其闪避（方向每差 60° −8，最大 −24）；命中后额外交叉压制 +1/2/3 层（不吃压制抗性）。';
      var atkPen = UI.commandPenaltyFor ? UI.commandPenaltyFor(G, d.sel) : 0;
      if (atkPen) wNote += ' 指挥链 / 旗舰命中惩罚：本次命中率已 ' + atkPen + '（' + (d.sel.side === 'apex' ? '旗舰损失' : '指挥链损失') + '；引擎自动计入）。';
      if (wd) {
        if (wd.meleeDiscount > 0) wNote += ' 移动后近战折扣：本次攻击 ' + wd.baseApCost + ' → ' + wd.apCost + ' AP（已计入按钮与目标预览）。';
        var adjV = 0; (wd.targets || []).forEach(function (t) { if (t.adjacentRangedPenalty != null && Number(t.adjacentRangedPenalty) > adjV) adjV = Number(t.adjacentRangedPenalty); });
        if (adjV > 0) wNote += ' 相邻远程 −' + adjV + '：你与某敌方单位贴身、而目标不贴身 → 命中已 −' + adjV + '（目标就是贴身敌人时不扣）。';
      }
      html += '<div class="targeting-banner">' + UI.icon('target') +
        '<span>正在选择「<b>' + UI.esc(wd ? wd.weapon.name : '武器') + '</b>」的目标' + wExtra + ' —— 点击地图上红色高亮的敌方单位。' + wNote + '</span>' +
        '<span class="tban-actions"><button class="btn btn-xs btn-ghost" data-action="cancel-mode">取消</button></span></div>';
    } else if (mode && mode.kind === 'ability' && d.sel && d.sel.uid === u.uid) {
      var abx = d.currentAbility || {};
      var tip = d.anyGround && G.arenas[UI.state.tab] && G.arenas[UI.state.tab].type === 'orbit'
        ? '请切换到地面战场（战区 / 战术），再点击高亮目标。'
        : ((abx.effect === 'sabotage' || abx.target === 'objective') ? ('点击地图上高亮的<b>未破坏据点</b>' + (abx.range != null ? '（当前战场距离 ≤' + abx.range + ' 格）' : '') + '发动「断点破坏」。') : abx.effect === 'orbitalLaser' ? '点击地图上黄色高亮的敌方地面单位（高亮为其全部占格）作为锁定目标' + (abx.radius ? '（半径 ' + abx.radius + ' 格）' : '') + '。' : abx.effect === 'strike' ? '点击地图上黄色高亮的落点' + (abx.radius ? '（半径 ' + abx.radius + ' 格）' : '') + '。' : abx.effect === 'wreckPush' ? ('点击' + (abx.targetArena === 'anyGround' ? '任一地面战场（战区 / 战术）' : '当前战场') + '的黄色高亮格作为砸落点（半径 ' + (abx.impactRadius != null ? abx.impactRadius : 2) + '；消耗 1 枚舰骸标记）。') : '点击地图上黄色高亮的空格。');
      var abNoteX = '';
      var dmgTxtX = (abx.damageByDistance && abx.damageByDistance.length) ? abx.damageByDistance.join('/') : '';
      if (abx.effect === 'sabotage' || abx.target === 'objective') {
        var sabVpX = UI.vpRules ? UI.vpRules(G).sabotage : 2;
        var sabApX = abx.apCost != null ? abx.apCost : 3, sabRgX = abx.range != null ? abx.range : 1;
        abNoteX += ' 断点破坏：<b>' + sabApX + ' AP / ' + (abx.cpCost || 0) + ' CP</b>；目标须为当前战场内距离 ≤' + sabRgX + ' 的<b>未破坏据点</b>' + (sabRgX <= 1 ? '（站到据点格或相邻格）' : '') + '；成功后据点 <b>destroyed=true（受损）</b>：<b>收益减半</b>（effectiveVp = max(1, ceil(vp/2))），<b>仍可占领、仍按有效 VP 结算</b>（不是失效）；地图/面板显示「受损」；Apex 立即 <b>+' + sabVpX + ' VP</b>（rules.vp.sabotage）；每据点只能破坏一次；不能选已受损 / 超距 / 其他战场据点；仅天使之羽拥有。';
      } else if (abx.effect === 'orbitalLaser') {
        abNoteX += ' 轨道激光：锁定后立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (abx.duration != null ? abx.duration : 3) + ' 回合）；中心 ' + (dmgTxtX || '12/4') + ' 伤；无差别（含友军）；目标死亡/离开地面/升空则结束。';
      } else if (abx.effect === 'wreckPush') {
        var wdX = (abx.damageByDistance && abx.damageByDistance.length) ? abx.damageByDistance.map(Number) : null;
        var dmgW = wdX ? ('目标格+周围6格 直击 ' + wdX[0] + '；距离2 ' + (wdX[2] != null ? wdX[2] : '—') + '；距离3 ' + (wdX[3] != null ? wdX[3] : '—') + '（半径 ' + (abx.impactRadius != null ? abx.impactRadius : 3) + '）') : ('半径 ' + (abx.impactRadius != null ? abx.impactRadius : 2) + ' 内 ' + (abx.damage != null ? abx.damage : 11) + ' 伤害');
        abNoteX += ' 陨星之手：消耗 1 枚舰骸标记；' + dmgW + '（' + (abx.affects === 'all' ? '无差别，含友军' : '仅敌方') + '；无天使特攻）并生成舰骸地形（R' + (abx.terrainRadius != null ? abx.terrainRadius : 2) + '）；2 AP / 0 CP；' + (abx.targetArena === 'anyGround' ? '可打任一地面战场' : '当前战场') + '。';
      } else if (dmgTxtX) {
        abNoteX += ' 无差别：半径 ' + (abx.radius || 0) + ' 内所有地面单位（含友军）都会受伤；按距离 ' + dmgTxtX + '（中心/环1/环2…，按 footprint 最近格距）。';
      } else if (abx.friendlyFireWhen) {
        var ffNx = UI.gUnitDef({ type: abx.friendlyFireWhen }); var ffNameX = ffNx.name || abx.friendlyFireWhen;
        var ffBonusX = (abx.bonusVs && abx.bonusVs[abx.friendlyFireWhen] != null) ? abx.bonusVs[abx.friendlyFireWhen] : 0;
        abNoteX += ' 特批无差别：落点半径 ' + (abx.radius || 0) + ' 内有敌方地面「' + UI.esc(ffNameX) + '」时，友军也会受到伤害（对「' + UI.esc(ffNameX) + '」+ ' + ffBonusX + '）。';
      } else if (abx.affects === 'all') abNoteX += ' 无差别：范围内所有单位（含友军）都会受伤。';
      if (abx.effect === 'strike' && abx.requiresOrbitalControl && abx.name === '轨道齐射') abNoteX += ' 轨道齐射嘉奖（v0.13）：命中<b>天使之羽</b>（任意一个受害者，无论护盾是否吸收 / 是否击杀）→ 黑棱帝国 <b>CP+1</b>（每发齐射最多 1；封顶 cpCap；仅帝国轨道齐射；缴获齐射 / 其它 strike 不触发；不改变伤害 / VP）。';
      if (abx.targetDomains && abx.targetDomains.length) abNoteX += ' 仅结算 ' + UI.esc(abx.targetDomains.map(function (dm) { return UI.domainName(dm); }).join(' / ')) + ' 领域的单位。';
      html += '<div class="targeting-banner">' + UI.icon('crosshair') +
        '<span>正在施放「<b>' + UI.esc(abx.name || '技能') + '</b>」—— ' + UI.esc(tip) + abNoteX + '</span>' +
        '<span class="tban-actions"><button class="btn btn-xs btn-ghost" data-action="cancel-mode">取消</button></span></div>';
    }

    // 武器
    var anyAmmo = d.weapons.some(function (w) { return !w.ammo.infinite; });
    html += '<div class="uc-block"><div class="uc-block-title"><span class="bt">' + UI.icon('sword') + '武器</span><span class="bnote">每阶段各 1 次 · 攻击消耗 AP' + (anyAmmo ? ' · 有限弹药整场累计' : '') + '</span></div>';
    if (!d.weapons.length) html += '<div class="field-empty">该单位没有武器。</div>';
    d.weapons.forEach(function (w) {
      var wd = w.weapon;
      var used = w.used;
      var isLaser = !!w.laser;
      var isAntiAir = !!wd.antiAir;
      var isMissile = !!wd.missile;
      var splashV = wd.splash != null ? Number(wd.splash) : 0;
      var splashR = wd.splashRadius != null ? wd.splashRadius : 1;
      var recoilV = wd.recoil != null ? Number(wd.recoil) : 0;
      var ammo = w.ammo;
      var ammoZero = !!w.ammoZero;
      var isAngelKiller = !!wd.angelKiller;
      var isCiws = !!wd.ciws;
      var hasCooldown = wd.cooldown != null && Number(wd.cooldown) > 0;
      var cdActive = !!w.cooling;
      var isTargeting = mode && mode.kind === 'attack' && mode.weaponIndex === w.index;
      var shotsN = UI.shotsOf(wd);
      var isMulti = shotsN > 1;
      var isAutoHitW = !!wd.autoHit, isUnlimW = !!wd.unlimited, isIgnShieldW = !!wd.ignoreShieldVsShip;
      var isMeleeDefW = (wd.melee === true || w.melee === true);
      var adjRuleW = (G.rules && G.rules.adjacentRangedPenalty != null) ? Number(G.rules.adjacentRangedPenalty) : 10;
      var meleeDiscRuleW = (G.rules && G.rules.meleeMoveDiscount != null) ? Number(G.rules.meleeMoveDiscount) : 1;
      var passMultRuleW = (G.rules && G.rules.enemyPassCostMult != null) ? Number(G.rules.enemyPassCostMult) : 2;
      var infFirePctU = isInfU ? Math.round((UI.infantryFireFactor ? UI.infantryFireFactor(u) : 1) * 100) : 100;
      var effShotD = (isInfU && UI.infantryShotDamage) ? UI.infantryShotDamage(u, wd.damage) : (Number(wd.damage) || 0);
      var meta = '射程 ' + (wd.minRange ? wd.minRange + '–' : '') + (wd.range != null ? wd.range : '?') + ' · 伤害 ' + UI.damageText(wd) + (isMulti ? '（每段 ' + (Number(wd.damage) || 0) + ' × ' + shotsN + ' 发）' : '') + ' · 命中 ' + (isAutoHitW ? '100%（必中）' : (wd.accuracy || 0) + '%') + ' · 压制 ' + (wd.suppression || 0) + ' · 对 ' + UI.esc(UI.targetsLabel(wd.targets));
      if (isInfU && infFirePctU < 100) meta += ' · 步兵火力 ' + infFirePctU + '% → 每段 ' + effShotD + (isMulti ? ' × ' + shotsN + ' 发' : '');
      if (wd.maxAltitude) meta += ' · 对空≤' + wd.maxAltitude;
      if (wd.indirect) meta += ' · 曲射';
      if (wd.ignoreCover) meta += ' · 无视掩体';
      if (w.meleeDiscount > 0) meta += ' · AP ' + w.apCost + '（基础 ' + w.baseApCost + '，移动后近战 −' + w.meleeDiscount + '）';
      else if (w.apCost !== 1) meta += ' · AP ' + w.apCost;
      if (splashV > 0) meta += ' · 范围 ' + splashV + '（半径 ' + splashR + '）';
      var targetsLine = '';
      if (actionable && w.targets.length) {
        targetsLine = '<div class="w-meta">可攻击：' + w.targets.slice().sort(function (a, b) { return b.hitChance - a.hitChance; }).slice(0, 3).map(function (t) {
          var tuT = WG.getUnit(G, t.targetUid);
          var deflT = !!(isMissile && tuT && (tuT.deflectMissiles || UI.gUnitDef(tuT).deflectMissiles));
          var descT = !!(tuT && tuT.descending && (tuT.descendingRound == null || tuT.descendingRound === G.round));
          var cfT = (tuT && d.sel) ? UI.crossfirePenalty(tuT, d.sel.x, d.sel.y) : 0;
          var dkT = (UI.duelAttackInfo && d.sel && tuT) ? UI.duelAttackInfo(G, d.sel, tuT, wd) : null;
          var dkTxt = dkT ? (dkT.kind === 'self' ? '<span class="duel-mini is-self">⚠ 自伤 25%</span>' : (dkT.friendly ? '<span class="duel-mini is-ff">⚠ 误伤 40%</span>' : '<span class="duel-mini is-col">⚠ 误中 40%</span>')) : '';
          var wsT = (UI.wideShieldInfo && d.sel && tuT) ? UI.wideShieldInfo(G, d.sel, tuT, wd) : null;
          var wsTagT = wsT ? '<span class="ws-mini" title="广域护盾：' + UI.esc(wsT.lc.name || '陆行巡洋舰') + ' 半径 ' + wsT.radius + '；本次伤害全额 ' + wsT.full + ' 由广域护盾吸收（不计规避/护甲/命中；护盾剩 ' + wsT.left + '/' + wsT.lc.wideShieldMax + '）">广域护盾吸收</span>' : '';
          var capTagT = (tuT && UI.isInfantry && UI.isInfantry(tuT)) ? '<span class="cap-mini" title="步兵分散：非范围直接攻击单次原始总伤上限 ' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '（多段合计；范围技能不受）">上限 ' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '</span>' : '';
          var ahTagT = isAutoHitW ? '<span class="hit-mini">必中</span>' : '';
          var ignTagT = (isIgnShieldW && tuT && tuT.ship) ? '<span class="ign-mini">无视护盾</span>' : '';
          var aaTagT = (isShipU && tuT && (tuT.domain === 'air' || tuT.domain === 'space')) ? '<span class="aa-plus-mini" title="舰船对空中 / 太空目标命中 +10（v0.19）；已计入命中率">对空/太空 +10</span>' : '';
          var fAppT = (UI.fighterApproach && tuT) ? UI.fighterApproach(G, d.sel, tuT) : null;
          var fAppTag = (fAppT && fAppT.plus > 0) ? '<span class="hit-mini" title="太空战机接近：本次移动后比起点更接近目标 → 自身武器命中 +15（已计入命中率）">接近 +15</span>' : '';
          var fAwayP = (UI.fighterAwayPenalty && tuT) ? UI.fighterAwayPenalty(G, d.sel, tuT) : 0;
          var fAwayTag = fAwayP < 0 ? '<span class="ign-mini" title="目标为太空战机，且你本次移动远离了它 → 直到它下次移动前对你 −20 命中（已计入命中率）">被远离 −20</span>' : '';
          var steadyTagT = (steadyValU > 0 && tuT) ? (steadyOnU ? '<span class="hit-mini" title="稳态射击 steadyAim：本回合未移动 → 命中 +' + steadyValU + '（已计入命中率）">未移动 +' + steadyValU + '</span>' : '<span class="ign-mini" title="稳态射击 steadyAim 已失效：本回合已移动">steadyAim 失效</span>') : '';
          var tuIsAngelT = !!(tuT && tuT.templateId === 'apex_vanguard');
          var baneTagT = (wd.angelBane && tuT) ? (tuIsAngelT ? '<span class="hit-mini" title="圣裁 angelBane：对天使之羽命中 +' + (wd.angelBane.accuracyBonus || 0) + '、全额伤害（已计入命中率）">对天使 +' + (wd.angelBane.accuracyBonus || 0) + ' · 全额</span>' : '<span class="cap-mini" title="圣裁 angelBane：对非天使目标伤害 ×' + (wd.angelBane.nonAngelMult != null ? wd.angelBane.nonAngelMult : 0.25) + '（已计入伤害预览）">非天使 ×' + (wd.angelBane.nonAngelMult != null ? wd.angelBane.nonAngelMult : 0.25) + '</span>') : '';
          var huntNowT = tuT ? (Number(tuT.angelHuntPenalty) || 0) : 0;
          var huntAddT = (wd.angelBane && tuIsAngelT) ? Math.max(0, wd.angelBane.apPenalty || 0) : 0;
          var huntProjT = Math.min(2, huntNowT + huntAddT);
          var huntTagT = (huntProjT > 0 || huntNowT > 0) ? '<span class="cap-mini" title="圣印：命中天使之羽 → 其下次激活 AP−' + huntAddT + '（同轮最多累计 −2；当前 ' + huntNowT + '，本次后预计 ' + huntProjT + '；下次激活开始时扣 AP 并清零）">圣印 −' + Math.max(huntProjT, huntNowT) + ' 下次 AP</span>' : '';
          /* v0.27：目标列表展示相邻远程惩罚 / 移动后近战折扣 / 该目标实付 AP；目标条目缺字段时用 previewAttack 补齐（命中率已含惩罚） */
          var pvT = null;
          if ((t.adjacentRangedPenalty == null || t.meleeDiscount == null || t.apCost == null) && WG.previewAttack) { try { pvT = WG.previewAttack(G, d.sel.uid, t.targetUid, w.index); } catch (e) { pvT = null; } }
          var adjPenT = t.adjacentRangedPenalty != null ? Number(t.adjacentRangedPenalty) : (pvT && pvT.adjacentRangedPenalty != null ? Number(pvT.adjacentRangedPenalty) : 0);
          var discT = t.meleeDiscount != null ? Number(t.meleeDiscount) : (pvT && pvT.meleeDiscount != null ? Number(pvT.meleeDiscount) : 0);
          var apT = t.apCost != null ? Number(t.apCost) : (pvT && pvT.apCost != null ? Number(pvT.apCost) : null);
          var adjTagT = adjPenT > 0 ? '<span class="cap-mini adj-ranged" title="相邻敌方远程惩罚（v0.27）：攻击者为远程武器、与任一敌方单位相邻（含同格），且目标不是贴身敌人 → 命中 −' + adjPenT + '（已计入命中率）">相邻远程 −' + adjPenT + '</span>' : '';
          var discTagT = discT > 0 ? '<span class="hit-mini melee-disc" title="移动后下一次近战：本次行动点 −' + discT + '（已计入 AP）">移动后近战 −' + discT + '</span>' : '';
          var apTagT = (apT != null && isFinite(apT) && apT !== w.apCost) ? '<span class="cap-mini">实付 AP ' + apT + '</span>' : '';
          return '<span class="hi">' + UI.esc(t.targetName || '目标') + '</span> ' + (isAutoHitW ? '100%' : Math.round(t.hitChance) + '%') + steadyTagT + baneTagT + huntTagT + adjTagT + discTagT + apTagT + (isMulti ? '<span class="shots-mini">' + shotsN + ' 发 · 期望 ' + UI.expectedHits(wd, t.hitChance).toFixed(1) + ' 中</span>' : '') + ahTagT + ignTagT + aaTagT + fAppTag + fAwayTag + wsTagT + capTagT + dkTxt + (deflT ? '<span class="deflect-mini">仅范围伤害</span>' : (isLaser && t.hitChance >= 100 ? '<span class="laser-mini">必中</span>' : '')) + (descT ? '<span class="desc-mini">下降中</span>' : '') + (cfT ? '<span class="cross-mini">交叉火力 −' + cfT + '</span>' : '');
        }).join(' · ') + (w.targets.length > 3 ? ' 等 ' + w.targets.length + ' 个' : '') + '</div>';
      }
      /* v0.12：同格搏杀风险预览（自伤 25% / 远程误伤·误中 40%） */
      var duelPreviewLine = '';
      if (actionable && w.targets.length && UI.duelAttackInfo) {
        var dpParts = [];
        w.targets.slice().sort(function (a, b) { return b.hitChance - a.hitChance; }).slice(0, 3).forEach(function (t) {
          var tuD = WG.getUnit(G, t.targetUid); if (!tuD) return;
          var dkD = UI.duelAttackInfo(G, d.sel, tuD, wd); if (!dkD) return;
          var infName = (dkD.inf && dkD.inf.name) || '步兵';
          if (dkD.kind === 'self') dpParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span>：你是与敌方合成人同格的步兵 → 攻击它 <b>25% 自伤</b>（自身承受本次总伤×0.5 ≈ -' + dkD.selfDmg + '，攻击不命中目标）；合成人闪避 ×0.4 已计入命中率');
          else dpParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span>：同格有步兵「' + UI.esc(infName) + '」→ 本次远程命中后 <b>40%</b> 转打该步兵（' + (dkD.friendly ? '同侧=误伤友军' : '异侧=误中') + '）；目标闪避 ×0.4 已计入命中率');
        });
        if (dpParts.length) duelPreviewLine = '<div class="w-meta duel-preview">' + UI.icon('alert') + ' 同格搏杀：' + dpParts.join(' · ') + '</div>';
      }
      /* v0.14：广域护盾吸收预览（攻击者在 LC 半径外、目标在半径内、range>1 直接攻击） */
      var wsPreviewLine = '';
      if (actionable && w.targets.length && UI.wideShieldInfo) {
        var wsParts = [], wsSeen = {};
        w.targets.forEach(function (t) {
          var tuW = WG.getUnit(G, t.targetUid); if (!tuW) return;
          var wsW = UI.wideShieldInfo(G, d.sel, tuW, wd); if (!wsW) return;
          var keyW = wsW.lc.uid; if (wsSeen[keyW]) return; wsSeen[keyW] = 1;
          wsParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span>：' + UI.esc(wsW.lc.name || '陆行巡洋舰') + ' 的广域护盾（半径 ' + wsW.radius + '）会<b>全额吸收 ' + wsW.full + '</b>（不掷命中 / 不计规避 / 护甲；护盾剩 ' + wsW.left + '/' + wsW.lc.wideShieldMax + '；目标不受伤、不溢出）；护盾 0 后恢复正常结算');
        });
        if (wsParts.length) wsPreviewLine = '<div class="w-meta ws-preview">' + UI.icon('shield') + ' 广域护盾（v0.14）：' + wsParts.join(' · ') + '</div>';
      }
      /* v0.10：速射多段预览——X 发 × 每段伤害；期望命中 / 期望总伤；每段单独扣盾/甲 */
      var multiPreviewLine = '';
      if (isMulti && actionable && w.targets.length) {
        var mpParts = [];
        w.targets.slice().sort(function (a, b) { return b.hitChance - a.hitChance; }).slice(0, 3).forEach(function (t) {
          var tuM = WG.getUnit(G, t.targetUid) || {};
          var armorM = Number(tuM.armor) || 0;
          var dmgM = Number(wd.damage) || 0;
          var bodyM = Math.max(0, dmgM - armorM);
          var expH = UI.expectedHits(wd, t.hitChance);
          mpParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span> 每段 ' + dmgM + ' × ' + shotsN + ' 发 = ' + (shotsN * dmgM) + ' · 命中 ' + Math.round(t.hitChance) + '% → 期望 <b>' + expH.toFixed(1) + '</b> 发中 / 约 ' + (expH * dmgM).toFixed(1) + ' 总伤' + (armorM ? '（对甲 ' + armorM + ' 后每段 ' + bodyM + '）' : ''));
        });
        multiPreviewLine = '<div class="w-meta multi-preview">' + UI.icon('target') + ' 速射预览：' + mpParts.join(' · ') + ' —— 每段单独掷命中、单独扣护盾/护甲；一段击毁后余段不结算；一次攻击只耗 ' + w.apCost + ' AP / 1 发弹药，只触发一次警戒/后坐力/交叉。</div>';
      }
      /* v0.8：天使歼击炮预览（对天使：护盾过载 / 身体伤害 / 是否自动透支保命） */
      var akPreviewLine = '';
      if (isAngelKiller && actionable && w.targets.length) {
        var akParts = [];
        w.targets.slice().sort(function (a, b) { return b.hitChance - a.hitChance; }).slice(0, 3).forEach(function (t) {
          var tuA = WG.getUnit(G, t.targetUid);
          if (!tuA || !(tuA.orbitalReaction || UI.gUnitDef(tuA).orbitalReaction)) return;
          var ePv = null; try { ePv = WG.previewAttack ? WG.previewAttack(G, d.sel.uid, t.targetUid, w.index) : null; } catch (e) { ePv = null; }
          var upv = UI.angelKillerPreview(tuA, wd);
          var txtA;
          if (ePv && ePv.ok && ePv.overload) {
            if (ePv.wouldOverdraw) txtA = '护盾过载：盾→0 · 身体 −' + ePv.bodyAfterOverdraw + '（自动透支保命：下次 AP −2 / 闪避减半 1 回合）';
            else txtA = '护盾过载：盾→0 · 身体 −' + ePv.overloadBody + (ePv.lethal ? '（会击毁）' : '（不透支）');
          } else if (ePv && ePv.ok) txtA = '伤害 ≤ 剩余护盾/2：普通护盾结算';
          else txtA = UI.angelKillerText(upv);
          akParts.push('<span class="hi">' + UI.esc(t.targetName || tuA.name || '天使') + '</span> ' + UI.esc(txtA));
        });
        if (akParts.length) akPreviewLine = '<div class="w-meta ak-preview">' + UI.icon('target') + ' 天使歼击预览：' + akParts.join(' · ') + '</div>';
      }
      var btn = '';
      if (own) {
        var disabled = false, label = '', title = '';
        if (isTargeting) { label = '取消'; title = '取消选择目标'; }
        else if (ammoZero) { disabled = true; label = '弹药耗尽'; title = '该武器弹药已耗尽（整场不恢复，不会随阶段补充）'; }
        else if (used) { disabled = true; label = '已射击'; title = '该武器本次激活已使用'; }
        else if (cdActive) { disabled = true; label = '冷却中'; title = '武器冷却：发射后下一轮不能再次射击（' + (w.cdUntil === G.round ? '本轮禁射' : '下一轮禁射') + '）'; }
        else if (!actionable) { disabled = true; label = '攻击'; title = blockReason || '当前无法行动'; }
        else if (!w.apOk) { disabled = true; label = 'AP 不足'; title = '行动点不足（需要 ' + w.apCost + ' AP' + (w.meleeDiscount > 0 ? '；基础 ' + w.baseApCost + ' AP − 移动后近战 ' + w.meleeDiscount : '') + '）'; }
        else if (!w.legal) { disabled = true; label = '无目标'; title = '当前没有在该武器射程 / 射界 / 视线内的目标'; }
        else { label = '攻击'; title = '选择「' + wd.name + '」的目标（消耗 ' + w.apCost + ' AP' + (w.meleeDiscount > 0 ? '：基础 ' + w.baseApCost + ' AP − 移动后近战 ' + w.meleeDiscount : '') + (!ammo.infinite ? ' · 剩余弹药 ' + ammo.left + '/' + ammo.max : '') + '）'; }
        btn = '<button class="btn btn-xs ' + (isTargeting ? 'btn-ghost' : 'btn-sm btn-attack') + ' w-row-btn" data-action="attack" data-w="' + w.index + '"' + (disabled ? ' disabled' : '') + ' title="' + UI.attr(title) + '">' + (isTargeting ? UI.icon('x') : UI.icon('target')) + label + '</button>';
      }
      var tags = '';
      if (w.apCost !== 1 || (w.baseApCost != null && w.baseApCost !== w.apCost)) tags += ' <span class="cost-chip ap" title="本次行动实付 ' + w.apCost + ' AP' + (w.baseApCost != null && w.baseApCost !== w.apCost ? '（基础 ' + w.baseApCost + ' AP）' : '') + '">' + w.apCost + ' AP' + (w.baseApCost != null && w.baseApCost !== w.apCost ? '（基础 ' + w.baseApCost + '）' : '') + '</span>';
      if (w.meleeDiscount > 0) tags += ' <span class="cost-chip gold" title="移动后下一次近战：本次行动点 −' + w.meleeDiscount + '（只作用于下一次行动；再移动可刷新）">移动后近战 −' + w.meleeDiscount + '</span>';
      if (isMeleeDefW) tags += ' <span class="cost-chip sword" title="近战武器（melee:true）：基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP；移动后下一次近战 −' + meleeDiscRuleW + '；必中 / 对舰无视盾 / 无限">近战</span>';
      if (isLaser) tags += ' <span class="cost-chip laser" title="激光：目标无掩体时必中；有掩体按普通公式；烟幕不再挡激光，但激光伤害 −75%">激光</span>';
      if (isAntiAir) tags += ' <span class="cost-chip aa" title="专业防空武器：对空中目标伤害高（数值已直接写在伤害上，不额外乘伤）；仍受对空高度限制">防空</span>';
      if (isMissile) tags += ' <span class="cost-chip missile" title="导弹：命中后溅射半径内所有单位；可被刀劈导弹——直击 0、仅受范围伤害">导弹</span>';
      if (wd.alwaysOverwatch === true) tags += ' <span class="cost-chip gold" title="永远警戒（v0.29，武器级 alwaysOverwatch）：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填；开火不改变 unit.overwatch">永警戒</span>';
      if (recoilV > 0) tags += ' <span class="cost-chip recoil" title="后坐力：开火后沿反方向后退 ' + recoilV + ' 格（命中与否）；无合法格则原地">后坐力 ' + recoilV + '</span>';
      if (isAngelKiller) tags += ' <span class="cost-chip ak" title="天使歼击炮：命中天使时若伤害 > 剩余护盾/2 → 护盾过载（盾→0；身体 = 伤害 − 盾/2，不扣甲）；身体伤害会致死时天使自动透支（身体减半、下次 AP −2、闪避减半 1 回合）">天使歼击</span>';
      if (isCiws) tags += ' <span class="cost-chip ciws" title="近防炮（CIWS）：警戒射击优先使用；不吃警戒射击 −10 命中减益；弧 360° / 短射程">近防炮</span>';
      if (isMulti) tags += ' <span class="cost-chip shots" title="速射多段：每次攻击 ' + shotsN + ' 发 × 每段 ' + (Number(wd.damage) || 0) + ' 伤害（总 ' + (shotsN * (Number(wd.damage) || 0)) + '）；每发单独掷命中、单独扣护盾/护甲；一段击毁后余段不结算；只耗 1 AP / 1 发弹药，只触发一次警戒/后坐力/交叉">速射 ' + (Number(wd.damage) || 0) + '×' + shotsN + '=' + (shotsN * (Number(wd.damage) || 0)) + '</span>';
      if (hasCooldown) tags += ' <span class="cost-chip cd' + (cdActive ? ' on' : '') + '" title="冷却 ' + wd.cooldown + '：发射后下一轮不能再次射击">冷却 ' + wd.cooldown + (cdActive ? '（' + (w.cdUntil === G.round ? '本轮禁射' : '下一轮禁射') + '）' : '') + '</span>';
      if (isAutoHitW) tags += ' <span class="cost-chip gold" title="必中（v0.14）：命中=100，不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向">必中</span>';
      if (isIgnShieldW) tags += ' <span class="cost-chip ak" title="对战舰无视护盾（v0.14）：对 ship 目标伤害直接扣 HP（护盾保留；装甲仍生效）；对非舰船正常结算">对舰无视盾</span>';
      if (isUnlimW) tags += ' <span class="cost-chip gold" title="无限使用（v0.14）：有 AP 即可无限次使用（不占 weaponUsed；每次消耗按武器卡 AP' + (isMeleeDefW ? '；近战基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP，移动后下一次近战 −' + meleeDiscRuleW : '') + '）；可移动后连打">无限</span>';
      if (wd.crossArena) tags += ' <span class="cost-chip cp" title="跨战场（v0.13）：只打轨道上的敌方战舰（ship）；Angel / 战机不是战舰；设施每回合开始先手自动开火">跨战场</span>';
      if (wd.targets && wd.targets.length === 1 && wd.targets[0] === 'space') tags += ' <span class="cost-chip" title="仅可攻击太空（space）目标">仅太空</span>';
      if (!ammo.infinite) tags += ' <span class="cost-chip ammo' + (ammoZero ? ' empty' : '') + '" title="有限弹药：整场累计，开火消耗 1，不随阶段恢复">弹药 ' + ammo.left + '/' + ammo.max + '</span>';
      if (used) tags += ' <span class="cost-chip">本次已用</span>';
      var notes = '';
      if (wd.crossArena) notes += '<div class="w-note cross">' + UI.icon('shield') + '跨战场（v0.13）：只打轨道上的敌方<b>战舰</b>（<code>ship</code>；Angel / 战机不是战舰）；轨道防御设施每回合开始时<b>先手自动开火 1 次</b>（不耗 AP；目标优先旗舰 → orbitPower → HP；无舰不开火）；命中按该武器公式、伤害走正常护盾/甲/击沉结算；ignoreCover；被毁后不再射击。</div>';
      else if (w.apCost === 0 || wd.apCost === 0) notes += '<div class="w-note ap0">' + UI.icon('zap') + '<b>0 AP 武器（v0.13）</b>：开火不耗 AP；每门武器每次激活可开火 1 次；战舰可在同一次激活里<b>依次打出所有武器、打不同目标</b>；配合「移动耗 AP（v0.26；战舰每回合首次移动免费，之后每次 1 AP）」，可移动后全武器开火；AP 仍用于技能（战舰无技能）。</div>';
      if (isMulti) notes += '<div class="w-note shots">' + UI.icon('target') + '速射多段（v0.10）：每次攻击 <b>每段 ' + (Number(wd.damage) || 0) + ' 伤害 × ' + shotsN + ' 发 = ' + (shotsN * (Number(wd.damage) || 0)) + '</b>；<b>每发单独掷命中、单独扣护盾/护甲</b>（一段击毁后余段不结算）；结果/日志会写「' + shotsN + ' 发中 Y 发」与逐段/总伤；一次攻击只耗 ' + w.apCost + ' AP / 1 发弹药，只触发一次警戒 / 后坐力 / 交叉方向；压制按一次攻击计（不按命中数翻倍）。</div>';
      if (isLaser) notes += '<div class="w-note laser">' + UI.icon('zap') + '激光：目标无掩体时必中（100%）；有掩体按普通公式。烟幕不再硬挡激光——烟幕内目标仍可被命中，但激光伤害 −75%（按掩体 2 计命中）。</div>';
      if (isShipU && wd) notes += '<div class="w-note aa">' + UI.icon('target') + '<b>舰船火力（v0.19）</b>：对<b>空中 / 太空</b>目标命中 <b>+10</b>（原 +20；v0.15 为 +30；已计入目标命中率）；Angel 太空闪避 75 仍按命中公式计算（不因 +10 直接归零/必中）；对地面目标不加。</div>';
      if (steadyValU > 0) notes += '<div class="w-note steady">' + UI.icon('target') + '<b>稳态射击（steadyAim，v0.26）</b>：本回合<b>未移动</b> → 命中 <b>+' + steadyValU + '</b>（当前' + (steadyOnU ? '生效' : '已失效') + '；已计入目标命中率/预览）；本回合一旦移动（任意一次，含免费舰移）即失效；目标列表标「未移动 +' + steadyValU + '」/「steadyAim 失效」。</div>';
      if (wd && wd.angelBane) { var baneAccN = wd.angelBane.accuracyBonus != null ? wd.angelBane.accuracyBonus : 20; var baneMultN = wd.angelBane.nonAngelMult != null ? wd.angelBane.nonAngelMult : 0.25; var baneApN = wd.angelBane.apPenalty != null ? wd.angelBane.apPenalty : 0; notes += '<div class="w-note bane">' + UI.icon('target') + '<b>圣裁（angelBane，v0.26）</b>：对<b>天使之羽</b>命中 <b>+' + baneAccN + '</b> 且<b>全额伤害</b>；对<b>非天使</b>目标伤害 <b>×' + baneMultN + '</b>（命中 +' + baneAccN + ' 仅对天使；两种加成都已计入目标命中/伤害预览）；<b>圣印</b>：命中天使 → 其下次激活 AP−' + baneApN + '（同轮最多累计 −2；下次激活开始时扣 AP 并清零；日志【圣印】）；本武器 ' + (wd.apCost != null ? wd.apCost : 1) + ' AP。</div>'; }
      if (isFighterU) notes += '<div class="w-note fighter">' + UI.icon('target') + '<b>太空战机（v0.17）</b>：本次移动后比起点更接近目标 → 对该目标命中 <b>+15</b>；本次移动后比起点更远离的敌方单位，在你下次移动前对你 <b>−20 命中</b>（目标列表标「接近 +15」/「被远离 −20」；命中率已计入）；武器较弱，主要靠<b>交叉火力支援</b>。</div>';
      if (isAutoHitW) notes += '<div class="w-note auto">' + UI.icon('target') + '<b>必中（v0.14）</b>：命中 = 100；不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向（必中仍可被「刀劈导弹」等特例处理）。</div>';
      if (isIgnShieldW) notes += '<div class="w-note ign">' + UI.icon('shield') + '<b>对战舰无视护盾（v0.14）</b>：若目标是战舰（<code>ship</code>），伤害<b>直接扣 HP</b>（护盾保留；装甲仍生效）；对非舰船目标正常结算。</div>';
      if (isUnlimW) notes += '<div class="w-note unlim">' + UI.icon('zap') + '<b>无限使用（v0.14）</b>：只要还有 AP 就能不限次数使用（<b>不占 weaponUsed</b>；每次消耗按武器卡 AP' + (isMeleeDefW ? '：近战攻击基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP，移动后下一次近战 −' + meleeDiscRuleW : '') + '）；AP ' + apMax + ' 时可连用多次（v0.27 起天使之羽 AP 4；移动 + 近战可穿插两次）；不触发「本次已用」。</div>';
      if (isMeleeDefW) notes += '<div class="w-note melee-cost">' + UI.icon('sword') + '<b>近战与行动点（v0.27）</b>：本武器基础 <b>' + (w.baseApCost != null ? w.baseApCost : (wd.apCost != null ? wd.apCost : 2)) + ' AP</b>' + (w.meleeDiscount > 0 ? '；<b>移动后下一次近战 −' + w.meleeDiscount + ' → 本次 ' + w.apCost + ' AP</b>（只作用于下一次行动，再移动可刷新）' : '；<b>移动后下一次近战 −' + meleeDiscRuleW + '</b>：移动后下一次行动若用近战武器 → 本次 −' + meleeDiscRuleW + ' AP（只作用于下一次行动；远程 / 技能 / 转向 / 警戒 / 转场会消耗折扣；再移动刷新；AP ' + apMax + ' 时「移动 1 AP + 近战 ' + Math.max(0, (w.baseApCost != null ? w.baseApCost : 2) - meleeDiscRuleW) + ' AP」可连做两次；原地近战每次 ' + (w.baseApCost != null ? w.baseApCost : 2) + ' AP）') + '；必中 / 对舰无视盾 / 无限使用照旧。</div>';
      if (!isMeleeDefW && !(Number(wd.range != null ? wd.range : 1) <= 1)) notes += '<div class="w-note adj-ranged">' + UI.icon('alert') + '<b>相邻远程 −' + adjRuleW + '（v0.27）</b>：若你与任一<b>敌方单位相邻</b>（含同格）而目标<b>不是贴身敌人</b> → 命中 <b>−' + adjRuleW + '</b>（已计入目标命中率 / 预览）；目标就是贴身敌方单位时不扣；必中 / 激光打无掩体 100% 不受影响；同战场按最近格距判定。</div>';
      if (isInfU) notes += '<div class="w-note inf">' + UI.icon('users') + '<b>步兵火力下降（v0.14）</b>：当前 HP ' + u.hp + ' / ' + u.maxHp + ' → 火力 <b>' + infFirePctU + '%</b>（0.5 + 0.5 × HP / maxHP）；每段基础 ' + (Number(wd.damage) || 0) + ' → <b>' + effShotD + '</b>（round，至少 1）；命中 / 精度不变；多段每段同缩放。</div>';
      if (isAngelKiller) notes += '<div class="w-note ak">' + UI.icon('target') + '天使歼击炮：对天使之羽命中时——若伤害 &gt; 剩余护盾/2：<b>护盾过载</b>（盾→0；身体伤害 = 伤害 − 剩余护盾/2，不再减护甲）；否则普通护盾结算。天使身体伤害会致死时自动<b>透支灵能</b>保命：身体伤害减半、下次 AP −2、闪避减半 1 回合；不致死时不透支。对非天使正常结算；高萌会优先压制载炮单位。</div>';
      if (isCiws) notes += '<div class="w-note ciws">' + UI.icon('shield') + '<b>近防炮（CIWS，v0.14）</b>：每发 <b>' + (Number(wd.damage) || 0) + ' 伤 × ' + shotsN + ' 发 = ' + ((Number(wd.damage) || 0) * shotsN) + '</b>（主战坦克主炮威力 × ' + shotsN + '）；' + (wd.accuracy || 0) + '%；r' + (wd.range != null ? wd.range : '?') + '；arc ' + (wd.arc != null ? wd.arc : 360) + '°；对空 / 对地；0 AP；近程点防御——<b>警戒射击优先使用</b>，不吃警戒射击 −10 命中惩罚（普通武器仍 −10）；一轮一次警戒。</div>';
      if (cdActive) notes += '<div class="w-note warn">' + UI.icon('alert') + '武器冷却中：发射后下一轮禁射（' + (w.cdUntil === G.round ? '本轮' : '下一轮') + '不能开火；至第 ' + (w.cdUntil + 1) + ' 轮恢复）。</div>';
      if (isAntiAir) notes += '<div class="w-note aa">' + UI.icon('target') + '专业防空：可攻击空中目标，以及本轮从太空降下、处于「下降中」的地面单位（掩体按 0、无视地面视线阻挡）；不额外乘伤。</div>';
      if (isMissile) notes += '<div class="w-note missile">' + UI.icon('target') + '导弹：命中后对半径 ' + splashR + ' 内所有单位造成 ' + splashV + ' 点范围伤害；若目标会「刀劈导弹」，直击伤害为 0、仅受范围伤害（未命中不触发）。<b>空中溅射（v0.29）</b>：命中空中 / 太空目标，或转场警戒命中（视为在空中）时，范围伤害<b>只结算同位置的空中 / 太空单位，地面单位（含相邻地面合成人）不吃溅射</b>；打地面目标仍按地面溅射（范围内所有单位）。</div>';
      if (wd.alwaysOverwatch === true) notes += '<div class="w-note aa-transit">' + UI.icon('target') + '<b>防空导弹 · 永远警戒（v0.29）</b>：本武器自带 <code>alwaysOverwatch</code>——<b>无需开警戒、不占 AP</b>，敌方进入射程即自动警戒射击（−10 命中）；<b>每阶段 1 发</b>，<b>自己行动结束后 / 下一轮重新装填</b>；开火不改变 / 不消耗 <code>unit.overwatch</code>；<b>任何形态 / 层间转场</b>（ground↔air / air↔space / ground↔space 等，视为经过空中）都会触发（目标视为经过空中、忽略 LOS 与领域限制；命中被刀劈 → 仅范围伤害 ' + splashV + '；空中溅射不伤地面单位）；普通移动警戒照旧。</div>';
      else if (hasAlwaysOvWU) notes += '<div class="w-note aa-transit">' + UI.icon('target') + '<b>本武器不享受永远警戒（v0.29）</b>：仍需花 <b>1 AP</b> 进入普通警戒（<code>unit.overwatch</code>）后才能在敌方移动 / 转场时警戒射击；与同单位自带永警戒的防空导弹分开：导弹无需开警戒、每阶段 1 发，本武器要开警戒、普通警戒规则（一轮一次）。</div>';
      if (recoilV > 0) notes += '<div class="w-note recoil">' + UI.icon('move') + '后坐力：开火后（无论命中）向反方向后退 ' + recoilV + ' 格；被挡住则原地不动。</div>';
      if (ammoZero) notes += '<div class="w-note warn">' + UI.icon('alert') + '弹药已耗尽：整场不再恢复，后续阶段也不能使用。</div>';
      html += '<div class="weapon-row' + (used ? ' is-used' : '') + (ammoZero ? ' is-empty-ammo' : '') + (isTargeting ? ' is-targeting' : '') + '">' +
        '<div class="w-main"><div class="w-name">' + UI.esc(wd.name || '武器') + tags + '</div>' +
        '<div class="w-meta">' + meta + '</div>' + targetsLine + duelPreviewLine + wsPreviewLine + multiPreviewLine + akPreviewLine + notes + '</div>' + btn + '</div>';
    });
    html += '</div>';

    // 技能
    html += '<div class="uc-block"><div class="uc-block-title"><span class="bt">' + UI.icon('zap') + '技能</span><span class="bnote">AP / CP 消耗 · 冷却按轮</span></div>';
    if (!d.abilities.length) html += '<div class="field-empty">该单位没有技能。</div>';
    d.abilities.forEach(function (a) {
      var ab = a.ability || {};
      var isTargeting = mode && mode.kind === 'ability' && mode.abilityId === a.id;
      var cost = '';
      if (ab.apCost) cost += '<span class="cost-chip ap">' + ab.apCost + ' AP</span>';
      if (ab.cpCost) cost += '<span class="cost-chip cp">' + ab.cpCost + ' CP</span>';
      if (ab.cooldown) cost += '<span class="cost-chip' + (a.cooldown > 0 ? ' cd' : '') + '">CD ' + ab.cooldown + '</span>';
      if (ab.effect === 'boardShip') {
        cost += '<span class="cost-chip fire" title="跳帮（v0.20）：2 AP / 0 CP / 射程 1；目标为邻近且 Angel 近战累计 ≥ 最大HP 1/4 的敌方战舰">跳帮</span>';
        cost += '<span class="cost-chip" title="射程 1：目标战舰须在 1 格内">射程 1</span>';
        cost += '<span class="cost-chip gold" title="阈值：该舰累计承受 Angel 近战 HP 伤害 ≥ 最大HP 的 1/4（向上取整；只累计 Angel 近战、无视盾后）；不达标不可用">近战累计 ≥ 1/4 舰 HP</span>';
        cost += '<span class="cost-chip cp" title="每艘舰只可被跳帮一次">每舰一次</span>';
      }
      if (ab.effect === 'restoreAP') {
        var apgC = ab.apGain != null ? ab.apGain : 2;
        cost += '<span class="cost-chip gold" title="恢复 AP：+ ' + apgC + '（不超过最大 AP）">AP +' + apgC + '</span>';
        cost += '<span class="cost-chip" title="0 AP（可在用完 AP 后接；本次已移动且 AP 0 则激活结束不可用）">0 AP</span>';
        cost += '<span class="cost-chip cp" title="每单位（每个 Angel）整局只能使用一次">每单位一次</span>';
        cost += '<span class="cost-chip" title="仅对自己（target: self）">仅自身</span>';
      }
      if (ab.effect === 'evasionBuff') {
        var evBC = ab.evasionBonus != null ? Number(ab.evasionBonus) : 40;
        cost += '<span class="cost-chip gold" title="闪避加成（在透支 / 同格减益之后相加；55→95）">闪避 +' + evBC + '</span>';
        cost += '<span class="cost-chip" title="持续到施放后的下一轮结束（当轮余下时间也生效）">持续到下一轮结束</span>';
        cost += '<span class="cost-chip" title="仅对自己（target: self）">仅自身</span>';
        if (evasionBuffOnU) cost += '<span class="cost-chip gold" title="仍在生效：不能重复施放">生效中</span>';
      }
      if (ab.requiresOrbitalControl) cost += '<span class="cost-chip cp">需制轨权</span>';
      if (cmdSt && cmdSt.orbitalDisabled && ab.requiresOrbitalControl && u.side === 'concord') cost += '<span class="cost-chip fire" title="轨道指挥节点损失：帝国轨道技能不可用（指挥链中断）">轨道禁用</span>';
      if (ab.groundOnly) cost += '<span class="cost-chip grd" title="仅地面战场可用（轨道 / 太空战场不可用）">仅地面</span>';
      if (ab.sourceArenaType) cost += '<span class="cost-chip cp" title="来源限制：只能在' + UI.attr(UI.layerName(ab.sourceArenaType) + '层使用') + '">仅' + UI.esc(UI.layerName(ab.sourceArenaType)) + '使用</span>';
      if (ab.targetArena === 'anyGround') cost += '<span class="cost-chip cp" title="目标：任一地面战场（战区 / 战术），可从当前战区打向别的战术层">任意地面战场</span>';
      if (ab.requiresWreckToken) {
        var wTokN = UI.wreckTokenCount(u);
        cost += '<span class="cost-chip ' + (wTokN > 0 ? 'gold' : 'fire') + '" title="陨星之手需要至少 1 枚舰骸标记（附近 4 格内敌舰被击毁时获得）；消耗 1 枚">需舰骸标记 ×1（现有 ' + wTokN + '）</span>';
      }
      if (ab.effect === 'wreckPush') {
        if (ab.damageByDistance && ab.damageByDistance.length) {
          cost += '<span class="cost-chip fire" title="按与砸落点的距离：目标格 + 周围 6 格（距离 ≤1）= 40；距离 2 = 24；距离 3 = 12；按 footprint 最近格距；无差别（含友军）">直击 ' + ab.damageByDistance[0] + '（目标+6格）· 距离2 ' + (ab.damageByDistance[2] != null ? ab.damageByDistance[2] : '—') + ' · 距离3 ' + (ab.damageByDistance[3] != null ? ab.damageByDistance[3] : '—') + '</span>';
        } else {
          cost += '<span class="cost-chip fire" title="半径内单位受到固定伤害并生成舰骸地形">伤害 ' + (ab.damage != null ? ab.damage : 11) + '</span>';
        }
        cost += '<span class="cost-chip" title="作用半径 / 直击半径">半径 ' + (ab.impactRadius != null ? ab.impactRadius : 2) + (ab.directRadius != null ? ' · 直击 ' + ab.directRadius : '') + '</span>';
        cost += '<span class="cost-chip" title="命中后生成舰骸地形（半径）">生成 ' + UI.esc(UI.terrainName(ab.terrain || 'wreck')) + ' 地形 R' + (ab.terrainRadius != null ? ab.terrainRadius : 2) + '</span>';
      }
      if (UI.isSabotageAbility && UI.isSabotageAbility(ab)) {
        var sabVpC = UI.vpRules ? UI.vpRules(G).sabotage : 3;
        cost += '<span class="cost-chip fire" title="目标：当前战场内距离 ≤' + (ab.range != null ? ab.range : 3) + ' 格的未破坏据点（每据点一次）">据点 · 距离 ≤' + (ab.range != null ? ab.range : 3) + '</span>';
        cost += '<span class="cost-chip gold" title="断点成功：Apex 立即 +' + sabVpC + ' VP；该据点受损（收益减半、仍可占领）">+' + sabVpC + ' VP</span>';
        cost += '<span class="cost-chip" title="仅当前战场（不跨层）；轨道 relay 也可断">仅当前战场</span>';
      }
      if (ab.effect === 'strike' && ab.requiresOrbitalControl && a.id === 'concord_orbital_strike') cost += '<span class="cost-chip gold" title="轨道齐射嘉奖（v0.13）：命中天使之羽（任意受害者）→ 黑棱 +1 CP（每发最多 1；封顶 cpCap；仅帝国轨道齐射；缴获齐射 / 其它 strike 不触发）">命中 Angel +1 CP</span>';
      if (ab.addTerrain) cost += '<span class="cost-chip" title="' + UI.attr('施放后在目标区域生成「' + UI.terrainName(ab.addTerrain) + '」地形') + '">生成 ' + UI.esc(UI.terrainName(ab.addTerrain)) + '</span>';
      if (ab.targetDomains && ab.targetDomains.length) cost += '<span class="cost-chip tgt" title="只结算这些领域的受击单位（其他领域不受影响）">仅 ' + UI.esc(ab.targetDomains.map(function (dm) { return UI.domainName(dm); }).join('/')) + '</span>';
      if (ab.damageByDistance && ab.damageByDistance.length) cost += '<span class="cost-chip fire" title="按距离衰减（中心 / 环1 / 环2…；按 footprint 最近格距）">伤害 ' + UI.esc(ab.damageByDistance.join('/')) + '</span>';
      if (ab.affects === 'all') cost += '<span class="cost-chip fire" title="无差别：范围内所有单位（含友军）都会受伤">无差别</span>';
      if (ab.effect === 'orbitalLaser') {
        cost += '<span class="cost-chip" title="锁定敌方地面单位并追踪其锚点">锁定目标 · 追踪</span>';
        if (ab.duration != null) cost += '<span class="cost-chip cd" title="持续回合数（含施放当回合；之后每轮轨道阶段开始结算）">持续 ' + ab.duration + ' 回合</span>';
      }
      if (ab.bonusVs) Object.keys(ab.bonusVs).forEach(function (k) {
        var bnName = UI.gUnitDef({ type: k }).name || k;
        cost += '<span class="cost-chip bonus" title="' + UI.attr('对模板 ' + k + ' 的受击单位额外 +' + ab.bonusVs[k] + ' 伤害') + '">对 ' + UI.esc(bnName) + ' +' + ab.bonusVs[k] + '</span>';
      });
      if (ab.friendlyFireWhen) cost += '<span class="cost-chip fire" title="特批无差别：落点半径内有敌方地面该模板时，机内所有单位（含友军）都受伤害">特批无差别</span>';
      var reason = '';
      if (!actionable) reason = blockReason || '';
      else if (!a.ok) reason = a.reason || '';
      var btn = '';
      if (own) {
        var disabled = false, label, title;
        if (isTargeting) { label = '取消'; title = '取消施放'; disabled = false; }
        else if (!actionable) { disabled = true; label = ab.effect === 'heal' || ab.target === 'self' ? '使用' : '选择落点'; title = blockReason || '当前无法行动'; }
        else if (!a.ok) { disabled = true; label = ab.effect === 'heal' || ab.target === 'self' ? '使用' : '选择落点'; title = a.reason || '当前无法使用'; }
        else { label = (ab.effect === 'heal' || ab.target === 'self') ? '使用' : '选择落点'; title = '使用「' + (ab.name || id) + '」'; }
        btn = '<button class="btn btn-xs ' + (isTargeting ? 'btn-ghost' : 'btn-sm') + ' ab-row-btn" data-action="ability" data-id="' + UI.attr(a.id) + '"' + (disabled ? ' disabled' : '') + ' title="' + UI.attr(title) + '">' + (isTargeting ? UI.icon('x') : UI.icon('zap')) + label + '</button>';
      }
      html += '<div class="ability-row' + (isTargeting ? ' is-targeting' : '') + '">' +
        '<div class="ab-main"><div class="ab-name">' + UI.esc(ab.name || a.id) + ' ' + cost + '</div>' +
        (ab.desc ? '<div class="ab-desc">' + UI.esc(ab.desc) + '</div>' : '') +
        (function () {
          if (ab.effect === 'evasionBuff') {
            var evBN = ab.evasionBonus != null ? Number(ab.evasionBonus) : 40;
            return '<div class="ab-note ' + (evasionBuffOnU ? 'warn' : '') + '">' + UI.icon('zap') + '<b>过载机动（v0.28）</b>：<b>' + (ab.apCost != null ? ab.apCost : 2) + ' AP / ' + (ab.cpCost || 0) + ' CP / 冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮</b>；仅自身；<b>闪避 +' + evBN + '</b>（55→95），持续到施放后的<b>下一轮结束</b>（当轮余下也生效）；生效中不能重复施放；常规攻击命中被压到 <b>5% 下限</b>；必中 / 激光打无掩体 <b>100%</b> 仍按原规则。</div>';
          }
          if (ab.effect === 'boardShip') {
            var bThN = ab.threshold != null ? Number(ab.threshold) : 0.25;
            return '<div class="ab-note warn">' + UI.icon('zap') + '<b>跳帮（v0.20）</b>：<b>2 AP / 0 CP / 射程 1</b>；目标：当前战场内距离 ≤1 的<b>敌方战舰</b>，且该舰累计承受 <b>Angel 近战 HP 伤害 ≥ 最大HP 的 1/4</b>（阈值 ' + bThN + '，向上取整；只累计 Angel 近战、无视盾后；不达标 / 超距 / 已跳帮 / 非舰 → 不可用并给原因）；成功后 Angel 进入舰内（<code>boarded</code>，不受任何外来攻击/技能/范围伤害、不可选中/不可行动，位置跟随该舰、不占格/不阻挡）；<b>下回合开始</b>该舰直接击毁，Angel 在该舰位置重新出现（存活）；若该舰提前被击毁，Angel 立即脱出；每舰只可被跳一次；<b>结束本次激活</b>。</div>';
          }
          if (ab.effect === 'restoreAP') {
            var apgN = ab.apGain != null ? ab.apGain : 2;
            return '<div class="ab-note apnp">' + UI.icon('zap') + '<b>委以重任（v0.14）</b>：<b>' + (ab.cpCost != null ? ab.cpCost : 3) + ' CP / ' + (ab.apCost || 0) + ' AP / 冷却 0</b>；仅对自己；<b>恢复 +' + apgN + ' AP</b>（不超过最大 AP）；<b>每单位（每个 Angel）整局一次</b>；0 AP 也可用（本次已移动且 AP 0 则激活结束不可用）；不占 AP，可在用完 AP 后接 → 关键回合多打两次近战 / 多一次技能；每局一次，不能刷。</div>';
          }
          if (UI.isSabotageAbility && UI.isSabotageAbility(ab) && ab.effect === 'sabotage') {
            var sabVpN = UI.vpRules ? UI.vpRules(G).sabotage : 2;
            var sabApN = ab.apCost != null ? ab.apCost : 3, sabCpN = ab.cpCost != null ? ab.cpCost : 0;
            var sabRgN = ab.range != null ? ab.range : 1;
            return '<div class="ab-note warn">' + UI.icon('zap') + '断点破坏（v0.13）：<b>' + sabApN + ' AP / ' + sabCpN + ' CP / 冷却 0</b>；目标为<b>当前战场内距离 ≤' + sabRgN + ' 格的未破坏据点</b>' + (sabRgN <= 1 ? '（即须站到据点格或相邻格）' : '') + '；成功后该据点 <b>destroyed=true（受损）</b>：<b>收益减半</b>（<code>effectiveVp = max(1, ceil(vp/2))</code>；2→1、3→2、1→1），<b>仍可占领、仍按有效 VP 结算</b>（不是失效）；地图/面板显示「受损」；Apex 立即 <b>+' + sabVpN + ' VP</b>（rules.vp.sabotage）；每据点只能破坏一次；已受损 / 超距 / 其他战场 / 无据点 → 不可用并给出原因；仅天使之羽拥有。</div>';
          }
          if (ab.effect === 'orbitalLaser' && ab.damageByDistance) {
            return '<div class="ab-note warn">' + UI.icon('alert') + '无差别：锁定敌方地面单位，立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (ab.duration != null ? ab.duration : 3) + ' 回合）；中心 ' + (ab.damageByDistance[0] != null ? ab.damageByDistance[0] : 12) + ' / 周围一圈 ' + (ab.damageByDistance[1] != null ? ab.damageByDistance[1] : 4) + '；友军也伤；目标死亡 / 离开地面 / 升空则结束。</div>';
          }
          if (ab.effect === 'wreckPush') {
            var reqTok = !!ab.requiresWreckToken;
            var wRad = ab.impactRadius != null ? ab.impactRadius : 2, wTD = ab.terrainRadius != null ? ab.terrainRadius : 2;
            var wDist = (ab.damageByDistance && ab.damageByDistance.length) ? ab.damageByDistance.map(Number) : null;
            var wDmgTxt = wDist
              ? ('目标格 + 周围 6 格（距离 ≤' + (ab.directRadius != null ? ab.directRadius : 1) + '）<b>直击 ' + wDist[0] + '</b>；距离 2 = <b>' + (wDist[2] != null ? wDist[2] : '—') + '</b>；距离 3 = <b>' + (wDist[3] != null ? wDist[3] : '—') + '</b>（半径 ' + wRad + '）')
              : ('半径 ' + wRad + ' 内单位受 <b>' + (ab.damage != null ? ab.damage : 11) + '</b> 伤害');
            return '<div class="ab-note ' + (reqTok ? 'warn' : '') + '">' + UI.icon('zap') + (reqTok ? '陨星之手：消耗 <b>1 枚舰骸标记</b>（任意战舰在 4 格内被击毁时获得，可跨层）；' : '推动坠舰：') + '在' + (ab.targetArena === 'anyGround' ? '任一地面战场' : '当前战场') + '指定格砸下——' + wDmgTxt + '（' + (ab.affects === 'all' ? '无差别，含友军' : '仅敌方') + '；无天使特攻），并生成半径 ' + wTD + ' 的舰骸地形；<b>2 AP / 0 CP / 无冷却</b>' + (reqTok ? '；没有舰骸标记时不可用（需先用天使之羽在 4 格内击毁敌舰）' : '') + '。</div>';
          }
          if (ab.damageByDistance && ab.damageByDistance.length) {
            return '<div class="ab-note warn">' + UI.icon('alert') + '无差别：半径 ' + (ab.radius != null ? ab.radius : 0) + ' 内所有地面单位（含友军）都会受伤；按距离 ' + UI.esc(ab.damageByDistance.join(' / ')) + '（中心 / 环1 / 环2…；按 footprint 最近格距）。' + ((ab.effect === 'strike' && ab.requiresOrbitalControl && a.id === 'concord_orbital_strike') ? ' <b>轨道齐射嘉奖（v0.13）</b>：命中天使之羽 → 黑棱 <b>CP+1</b>（每发齐射最多 1；封顶 cpCap；仅帝国轨道齐射；缴获齐射 / 其它 strike 不触发；不改变伤害 / VP）。' : '') + '</div>';
          }
          if (ab.affects === 'all') return '<div class="ab-note warn">' + UI.icon('alert') + '无差别：范围内所有单位（含友军）都会受伤。</div>';
          if (ab.friendlyFireWhen) {
            var ffD = UI.gUnitDef({ type: ab.friendlyFireWhen }); var ffNm = ffD.name || ab.friendlyFireWhen;
            var ffB = (ab.bonusVs && ab.bonusVs[ab.friendlyFireWhen] != null) ? ab.bonusVs[ab.friendlyFireWhen] : 0;
            return '<div class="ab-note warn">' + UI.icon('alert') + '特批无差别：落点半径 ' + (ab.radius || 0) + ' 内有敌方地面「' + UI.esc(ffNm) + '」时，友军也会受到 ' + (ab.damage != null ? ab.damage : 0) + ' 点伤害；对「' + UI.esc(ffNm) + '」额外 +' + ffB + '。</div>';
          }
          return '';
        })() +
        (reason && own ? '<div class="ab-reason">' + UI.esc(reason) + '</div>' : '') +
        '</div>' + btn + '</div>';
    });
    html += '</div>';

    // 行动
    html += '<div class="uc-actions">';
    if (own) {
      var owOn = !(G.rules && G.rules.overwatchEnabled === false);
      var owLowAp = !u.overwatch && (Number(u.ap) || 0) < 1 && !isAlwaysOv;
      var ow = '<button class="btn btn-sm" data-action="overwatch" ' + ((!actionable || u.overwatch || !owOn || owLowAp) ? 'disabled' : '') + ' title="' + UI.attr(!owOn ? '本局未启用警戒规则' : u.overwatch ? (isAlwaysOv ? '永远警戒：每轮自动进入；结束激活后自动重新警戒' : '该单位已经进入警戒') : owLowAp ? '行动点不足（警戒需要 1 AP；移动耗 AP（v0.26；战舰首移免费、之后 1 AP），仍需正 AP 才能警戒）' : !actionable ? (blockReason || '当前无法行动') : (u.weapons || []).length ? (hasAlwaysOvWU ? '警戒：消耗 1 AP，为其余武器（如速射高炮）开普通警戒；防空导弹自带永远警戒，无需开警戒、不占 AP' : '警戒：消耗 1 AP，敌方单位进入射程时自动射击一次') : '没有武器，无法警戒') + '">' + UI.icon('eye') + (u.overwatch ? (isAlwaysOv ? '永警戒中' : '警戒中') : '警戒') + '</button>';
      var endBtn = '<button class="btn btn-sm" data-action="end-activation" ' + (!actionable ? 'disabled' : '') + ' title="' + UI.attr(!actionable ? (blockReason || '当前无法行动') : '结束该单位的激活，轮到对方行动') + '">' + UI.icon('check') + '结束行动</button>';
      html += '<div class="action-row">' + ow + endBtn + '</div>';
      html += '<div class="tc-note move-note">移动：<b>' + moveCostU + ' AP</b>' + (isShipU ? '（战舰免费首移剩 ' + freeLeftU + ' 次）' : '') + ' · 本回合已移动 ' + moveCountU + ' 次' + (d && d.canMove ? '；点击蓝色落点移动（有 AP 可多次移动；移动后仍有 AP 不会自动结束）' : '；<b>当前不可移动</b>（AP 不足/无免费舰移）') + '；开火 / 技能仍耗 AP。</div>';
      if (facingArcs) {
        html += '<div class="rotate-row"><span class="rotate-label">转向 0 AP · 命中 −15</span>';
        for (var di = 0; di < 6; di++) {
          var cur = u.facing === di;
          var dis = !actionable || cur;
          html += '<button class="rotate-btn' + (cur ? ' is-cur' : '') + '" data-action="rotate" data-dir="' + di + '"' + (dis ? ' disabled' : '') + ' title="' + UI.attr('转向' + UI.dirName(di) + (cur ? '（当前朝向）' : '（0 AP；本次激活命中 −15，不叠加；坦克炮塔自动朝向不触发）')) + '">' + UI.dirGlyph(di) + '</button>';
        }
        html += '<span class="rotate-cur">当前 ' + UI.esc(UI.dirName(u.facing)) + ' · 射界 ' + arc + '°' + (u.turnPenalty ? ' · <b class="rot-pen">本次已转向：命中 −' + u.turnPenalty + '</b>' : '') + '</span></div>';
      } else {
        html += '<div class="field-empty">本局关闭了朝向 / 射界规则，无需转向。</div>';
      }
      if (!actionable && blockReason) html += '<div class="tc-note">' + UI.esc(blockReason) + '。' + (u.arenaId !== G.phase ? '当前阶段在' + UI.esc(UI.phaseLabel(G, G.phase)) + '。' : '') + '</div>';
    } else {
      html += '<div class="field-empty">这是敌方单位，仅可查看信息。点击己方单位进行行动。</div>';
    }
    html += '</div></div>';
    return html;
  };

  UI.fieldPanelHtml = function (d) {
    var G = UI.state.game;
    var arena = G.arenas[UI.state.tab] || {};
    var html = '<div class="panel-block">' +
      '<div class="pb-head"><h3>' + UI.icon('target') + '战场态势</h3><span class="pb-note">' + UI.esc(arena.name || UI.arenaTypeName(arena.type)) + '</span></div>';
    if (d.objectives && d.objectives.length) {
      html += '<div class="obj-list">';
      d.objectives.forEach(function (o) {
        var damaged = !!(o && o.destroyed === true);
        var ctrl = o.controller;
        var baseLabel = ctrl === 'concord' ? '黑棱控制' : ctrl === 'apex' ? '高萌控制' : ctrl === 'contested' ? '争夺中' : '无人控制';
        var label = damaged ? (baseLabel + '（仍可占）') : baseLabel;
        var cls = ctrl === 'concord' ? 'ctrl-concord' : ctrl === 'apex' ? 'ctrl-apex' : ctrl === 'contested' ? 'ctrl-contested' : 'ctrl-none';
        var ovp2 = o.vp != null ? o.vp : 1;
        var eff2 = UI.objectiveEffectiveVp(o);
        html += '<div class="obj-row' + (damaged ? ' is-damaged' : '') + '"><span class="obj-mark"></span><span class="obj-name">' + UI.esc(o.name || '据点') + (damaged ? ' <span class="obj-damaged-tag">受损</span>' : '') + '</span><span class="obj-vp">' + (damaged ? ('有效 ' + eff2 + ' VP / 原 ' + ovp2 + '（减半）') : (ovp2 === 0 ? '0 VP · 通道' : ovp2 + ' VP')) + '</span><span class="ctrl-badge ' + cls + '">' + label + '</span></div>';
      });
      html += '</div>';
    } else {
      html += '<div class="field-empty">本战场没有据点，胜负取决于消灭敌军。</div>';
    }
    if (G.arenas && G.arenas.orbit && d.orbital) {
      var oc = d.orbital;
      var who = oc.side ? UI.sideName(oc.side) + ' 掌握制轨权' : '双方均未掌握制轨权';
      html += '<div class="orb-row">' + UI.icon('orbit') + '<span>' + UI.esc(who) + '</span><span class="orb-power">轨道力 ' + (oc.power.concord || 0) + ' : ' + (oc.power.apex || 0) + '</span></div>';
    }
    if (d.pendingWrecks.length) {
      html += '<div class="wreck-list">';
      d.pendingWrecks.forEach(function (w) {
        html += '<div class="wreck-row">' + UI.icon('zap') + '<span class="wk-name">' + UI.esc(w.name || '坠舰') + '</span><span class="wk-meta">伤害 ' + (w.damage || 0) + ' · 半径 ' + (w.impactRadius || 1) + '</span></div>';
      });
      html += '</div><div class="wreck-note">未被抓取的坠舰将在回合末随机坠落（所有战舰被击毁都会产残骸；炮船也算）；天使之羽可用「陨星之手」（2 AP / 0 CP）把<b>舰骸标记</b>砸向任一地面战场指定格——目标格 + 周围 6 格直击 40、距离 2 为 24、距离 3 为 12（半径 3，无差别），并生成舰骸地形；普通合成人没有灵能技能。</div>';
    }
    var tokRows = [];
    (G.arenaOrder || Object.keys(G.arenas || {})).forEach(function (aid) { ((G.arenas[aid] || {}).units || []).forEach(function (u) { var n = UI.wreckTokenCount(u); if (n > 0) tokRows.push({ name: UI.unitDisplayName(u), n: n, arena: UI.layerName((G.arenas[aid] || {}).type || aid) }); }); });
    if (tokRows.length) html += '<div class="wreck-note tok-note">' + UI.icon('zap') + '舰骸标记：' + tokRows.map(function (t) { return '<b>' + UI.esc(t.name) + ' ×' + t.n + '</b>（' + UI.esc(t.arena) + '）'; }).join('、') + ' — 附近 4 格内敌舰被击毁时获得；同一舰只给最近天使 1 枚。</div>';
    html += '</div>';
    return html;
  };

  UI.reservesPanelHtml = function (d) {
    var G = UI.state.game;
    var reserves = G.reserves || {};
    var listC = reserves.concord || [];
    var listA = reserves.apex || [];
    var html = '<div class="panel-block"><div class="pb-head"><h3>' + UI.icon('zap') + '预备队与增援</h3><span class="pb-note">入场 ' + (G.rules ? G.rules.reinforceCP : 1) + ' CP</span></div>';
    if (!listC.length && !listA.length) {
      html += '<div class="field-empty">本局没有预备队。' + (G.arenas && G.arenas.orbit && G.arenas[G.phase] && G.arenas[G.phase].type === 'orbit' ? '（轨道阶段无法增援）' : '') + '</div></div>';
      return html;
    }
    var mode = UI.state.mode;
    ['concord', 'apex'].forEach(function (side) {
      var list = reserves[side] || [];
      var scls = UI.sideClass(side);
      var can = d.canReinforce ? d.canReinforce[side] : null;
      var isActiveHuman = !G.winner && G.activeSide === side && (G.humanSides || []).indexOf(side) >= 0 && !UI.isAiTurn();
      html += '<div class="reserve-side"><div class="rs-head ' + scls + '"><span class="sdot"></span>' + UI.esc(UI.sideName(side)) + '<span class="rs-count">' + list.length + ' 人</span></div>';
      html += '<div class="reserve-list">';
      if (!list.length) html += '<div class="field-empty">预备队已空。</div>';
      list.forEach(function (tid, idx) {
        var tpl = UI.gUnitDef({ type: tid }) || {};
        var tName = (UI.gUnitDef({ type: tid }) || {}).name || tid;
        var tShort = tpl.short || (tName || '?').slice(0, 1);
        var tplInfo = can && can.ok && can.templates ? can.templates.filter(function (t) { return t.index === idx; })[0] : null;
        var pickable = !!(isActiveHuman && tplInfo && tplInfo.entryHexes && tplInfo.entryHexes.length);
        var isTargeting = mode && mode.kind === 'reinforce' && mode.side === side && mode.reserveIndex === idx;
        var tDoms = UI.unitDomains(tpl);
        var tEnterDom = (tplInfo && tplInfo.domain) ? tplInfo.domain : UI.unitForm(tpl);
        var domChip = tDoms.length > 1 ? '<span class="reserve-dom" title="' + UI.attr('可作战领域：' + tDoms.map(function (dm) { return UI.domainName(dm); }).join(' / ') + '；入场形态：' + UI.domainName(tEnterDom)) + '">' + UI.esc(UI.domainName(tEnterDom)) + ' · ' + tDoms.length + '域</span>' : '';
        var cls = 'reserve-row' + (pickable ? ' is-pickable' : '') + (isTargeting ? ' is-targeting' : '') + (!pickable && isActiveHuman ? ' is-disabled' : '');
        var inner = '<span class="reserve-token ' + scls + '">' + UI.esc(tShort) + '</span><span class="reserve-name">' + UI.esc(tName) + '</span>' + domChip +
          '<span class="reserve-go">' + (isTargeting ? '选择入场格' : pickable ? '部署 ' + UI.icon('arrow-right') : '') + '</span>';
        if (pickable) html += '<button class="' + cls + '" data-action="reinforce-pick" data-side="' + side + '" data-index="' + idx + '" title="消耗 ' + (G.rules ? G.rules.reinforceCP : 1) + ' CP，在入场边缘部署">' + inner + '</button>';
        else html += '<div class="' + cls + '">' + inner + '</div>';
      });
      html += '</div>';
      // 增援通道条件
      var routes = G.campaign && G.campaign.reinforceRoutes;
      var route = routes && routes[side];
      if (route && G.arenas[route.arena]) {
        var ra = G.arenas[route.arena];
        var robj = (ra.objectives || []).filter(function (o) { return o.id === route.objective; })[0];
        var rst = null;
        try { rst = (WG.getObjectiveStatuses(G, route.arena) || []).filter(function (o) { return o.id === route.objective; })[0]; } catch (e) { rst = null; }
        var ctrl = rst ? rst.controller : null;
        var ctrlLabel = ctrl === side ? '已控制' : ctrl === 'contested' ? '争夺中' : ctrl ? '被对方控制' : '未控制';
        var rcls = ctrl === side ? 'ok' : ctrl === 'contested' ? 'mid' : 'bad';
        html += '<div class="route-row"><span class="rname">增援通道：' + UI.esc(ra.name || route.arena) + ' · ' + UI.esc(robj ? robj.name : route.objective) + '</span><span class="rres ' + rcls + '">' + ctrlLabel + '</span></div>';
      }
      if (isActiveHuman) {
        if (can && can.ok) {
          html += '<div class="rs-note" style="border-color:rgba(52,211,153,.32);background:rgba(10,46,36,.22);color:#d7ffee">' + UI.icon('info') + '可增援：消耗 ' + (can.cost != null ? can.cost : (G.rules ? G.rules.reinforceCP : 1)) + ' CP，先选预备单位，再点击地图上绿色入场格。（本轮 ' + (can.used || 0) + ' / ' + (can.max || 1) + ' 次）</div>';
        } else {
          html += '<div class="rs-note">' + UI.icon('info') + '暂不可增援：' + UI.esc((can && can.reason) || '当前无法增援') + '</div>';
        }
      }
      html += '</div>';
    });
    html += '</div>';
    return html;
  };

  /* ============================== 提示条 / 日志 ============================== */
  UI.renderHint = function () {
    var el = UI.$('#hint-bar'); if (!el) return;
    var G = UI.state.game; var d = UI.state.derived || UI.computeDerived();
    var mode = UI.state.mode;
    var main = '', warn = false, keys = '';
    if (!G) { el.innerHTML = ''; return; }
    if (G.winner) {
      main = UI.icon('flag') + '<span>对局结束：' + UI.esc(G.winner === 'draw' ? '平局' : UI.sideName(G.winner) + ' 获胜') + '（' + UI.esc(G.endReason || '') + '）</span>';
    } else if (mode && mode.kind === 'attack' && d.sel) {
      var wd = d.weapons[mode.weaponIndex];
      var wExtraH = '';
      if (wd && wd.laser) wExtraH += '；激光：无掩体必中；烟幕内仍可命中但伤害 −75%（不再硬挡）';
      if (wd && wd.weapon && wd.weapon.missile) wExtraH += '；导弹：刀劈目标仅受范围伤害 ' + (wd.weapon.splash || 0) + '（半径 ' + (wd.weapon.splashRadius != null ? wd.weapon.splashRadius : 1) + '），未命中不触发';
      if (wd && wd.weapon && wd.weapon.recoil) wExtraH += '；后坐力：开火后退 ' + wd.weapon.recoil + ' 格';
      if (wd && wd.ammo && !wd.ammo.infinite) wExtraH += '；剩余弹药 ' + wd.ammo.left + '/' + wd.ammo.max;
      main = UI.icon('target') + '<span>点击地图上红色高亮的敌方单位发动「' + UI.esc(wd ? wd.weapon.name : '武器') + '」攻击（命中率标在目标上方' + wExtraH + '）；点击其他位置取消。</span>';
      warn = true; keys = '<span><kbd>Esc</kbd> 取消</span>';
    } else if (mode && mode.kind === 'ability' && d.currentAbility) {
      var ab = d.currentAbility;
      var curArena = G.arenas[UI.state.tab];
      var abExtraH = '';
      var dmgH = (ab.damageByDistance && ab.damageByDistance.length) ? ab.damageByDistance.join('/') : '';
      var abIsSab = (ab.effect === 'sabotage' || ab.target === 'objective');
      if (abIsSab) abExtraH += ' 断点破坏：' + (ab.apCost != null ? ab.apCost : 3) + ' AP / ' + (ab.cpCost || 0) + ' CP；当前战场内距离 ≤' + (ab.range != null ? ab.range : 1) + ' 格的未破坏据点' + ((ab.range != null ? ab.range : 1) <= 1 ? '（站到据点格或相邻格）' : '') + '；成功后据点受损、收益减半（仍可占领、仍按有效 VP 结算），Apex 立即 +' + (UI.vpRules ? UI.vpRules(G).sabotage : 2) + ' VP；每据点只能破坏一次；仅天使之羽拥有。';
      else if (ab.effect === 'orbitalLaser') abExtraH += ' 轨道激光：锁定后立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (ab.duration != null ? ab.duration : 3) + ' 回合）；中心/周围 ' + (dmgH || '12/4') + ' 伤；无差别（含友军）；目标死亡/离开地面/升空则结束。';
      else if (dmgH) abExtraH += ' 无差别：半径 ' + (ab.radius || 0) + ' 内所有地面单位（含友军）都会受伤；按距离 ' + dmgH + '（中心/环1/环2…；按 footprint 最近格距）。';
      else if (ab.affects === 'all') abExtraH += ' 无差别：范围内所有单位（含友军）都会受伤。';
      else if (ab.friendlyFireWhen) {
        var ffH = UI.gUnitDef({ type: ab.friendlyFireWhen }); var ffHn = ffH.name || ab.friendlyFireWhen;
        var ffHb = (ab.bonusVs && ab.bonusVs[ab.friendlyFireWhen] != null) ? ab.bonusVs[ab.friendlyFireWhen] : 0;
        abExtraH += ' 特批无差别：落点半径 ' + (ab.radius || 0) + ' 内有敌方地面「' + UI.esc(ffHn) + '」时，友军也会受伤（对「' + UI.esc(ffHn) + '」+ ' + ffHb + '）。';
      }
      if (ab.targetDomains && ab.targetDomains.length) abExtraH += ' 仅结算 ' + UI.esc(ab.targetDomains.map(function (dm) { return UI.domainName(dm); }).join(' / ')) + ' 领域。';
      if (d.anyGround && curArena && curArena.type === 'orbit') {
        main = UI.icon('orbit') + '<span>「' + UI.esc(ab.name) + '」可打击任一地面战场 —— 请点击上方的<b>战区 / 战术</b>标签切换，再选择黄色高亮落点。' + abExtraH + '</span>';
      } else if (ab.effect === 'boardShip') {
        main = UI.icon('crosshair') + '<span>点击高亮的<b>敌方战舰</b>发动「' + UI.esc(ab.name || '跳帮') + '」——需在 <b>1 格内</b> 且该舰 <b>Angel 近战累计 ≥ 最大HP 的 1/4</b>（阈值 ' + (ab.threshold != null ? ab.threshold : 0.25) + '）；成功后 Angel 进入舰内不可选中、下回合开始该舰直接击毁；若提前被毁立即脱出；结束本次激活。' + abExtraH + '</span>';
      } else if (abIsSab) {
        var sabRgH = ab.range != null ? ab.range : 1;
        main = UI.icon('crosshair') + '<span>点击地图上红色/黄色高亮的<b>未破坏据点</b>（当前战场、距离 ≤' + sabRgH + ' 格' + (sabRgH <= 1 ? '，即站到据点格或相邻格' : '') + '）发动「' + UI.esc(ab.name) + '」—— 成功后该据点受损、收益减半（仍可占领）并 +' + (UI.vpRules ? UI.vpRules(G).sabotage : 2) + ' VP；点击其他位置取消。' + abExtraH + '</span>';
      } else {
        main = UI.icon('crosshair') + '<span>点击地图上黄色高亮的落点施放「' + UI.esc(ab.name) + '」' + (ab.radius ? '（半径 ' + ab.radius + ' 格）' : '') + '；点击其他位置取消。' + abExtraH + '</span>';
      }
      warn = true; keys = '<span><kbd>Esc</kbd> 取消</span>';
    } else if (mode && mode.kind === 'reinforce') {
      if (d.deepActive) {
        main = UI.icon('orbit') + '<span><b>深降</b>：点击绿色高亮的安全格部署「' + UI.esc((d.reinforceTemplate && d.reinforceTemplate.name) || '预备队') + '」——可选任意合法格，<b>红/斜线格为敌方警戒覆盖（禁入区）</b>' + ((d.deepFallback && d.deepFallback.length) ? '；<b>没有安全格 → 回退原入场规则</b>' : '') + '（消耗 ' + (G.rules ? G.rules.reinforceCP : 1) + ' CP）。</span>';
      } else {
        main = UI.icon('zap') + '<span>点击地图上绿色高亮的入场格，部署「' + UI.esc((d.reinforceTemplate && d.reinforceTemplate.name) || '预备队') + '」（消耗 ' + (G.rules ? G.rules.reinforceCP : 1) + ' CP）；点击其他位置取消。</span>';
      }
      warn = true; keys = '<span><kbd>Esc</kbd> 取消</span>';
    } else if (mode && mode.kind === 'domain' && d.domainToDomain) {
      var dn = UI.domainName(d.domainToDomain);
      var here = (d.domainTargetsByArena && d.domainTargetsByArena[UI.state.tab] && d.domainTargetsByArena[UI.state.tab].length) || 0;
      if (here) {
        var curA = G.arenas[UI.state.tab];
        main = UI.icon('layers') + '<span>点击地图上' + (d.deepActive ? '<b>绿色</b>' : '紫色') + '高亮的落点，转入「' + UI.esc(dn) + '」形态' + (curA ? '（' + UI.esc(curA.name) + '）' : '') + (d.deepActive ? '；<b>深降</b>：红/斜线格为敌方警戒禁入区，不可落点' + ((d.deepFallback && d.deepFallback.length) ? '（无安全格→回退原入场）' : '') : '') + '；点击其他位置取消。</span>';
      } else {
        var names = (d.domainEligibleArenas || []).map(function (e) { return e.arenaName || e.arenaId; }).join(' / ');
        main = UI.icon('layers') + '<span>当前查看的战场不能落点 —— 请点击上方 ' + UI.esc(names || '可落点的战场') + ' 标签，再点击' + (d.deepActive ? '绿色' : '紫色') + '高亮格；或按 Esc 取消。</span>';
      }
      warn = true; keys = '<span><kbd>Esc</kbd> 取消</span>';
    } else if (d.sel && d.actionable) {
      var selApH = Number(d.sel.ap) || 0;
      var miHint = UI.moveInfo ? UI.moveInfo(G, d.sel) : null;
      var mvCostH = miHint ? miHint.cost : 1;
      var mvFreeH = !!(miHint && miHint.ship && miHint.free);
      var mvLeftH = miHint ? Math.max(0, (miHint.freeMovesLimit || 0) - (miHint.freeMovesUsed || 0)) : 0;
      var mvCntH = d.sel.moveCount || 0;
      if (d.reachable.length) main = UI.icon('move') + '<span>点击蓝色高亮格移动（本次 <b>' + mvCostH + ' AP</b>' + (mvFreeH ? ' · 战舰免费首移，本回合还剩 ' + mvLeftH + ' 次' : '') + '；本回合已移动 ' + mvCntH + ' 次；有 AP 可多次移动）；<b>移动后若还有 AP 不会自动结束激活</b>' + (selApH <= 0 && !mvFreeH ? '' : '') + '；也可在右侧开火 / 技能 / 转向 / 警戒 / 结束。</span>';
      else main = UI.icon('info') + '<span>当前没有可移动的格子（下一次移动需 ' + mvCostH + ' AP；' + ((Number(d.sel.ap) || 0) < mvCostH ? 'AP 不足/免费舰移已用' : '无合法落点') + '）' + ((Number(d.sel.ap) || 0) <= 0 && d.sel.moved !== true ? '；AP 已用尽，仍可做 0AP 行动（委以重任 / 0AP 转场 / 转向）' : '') + '；可在右侧选择武器攻击、使用技能、转向、警戒或结束行动。</span>';
      keys = '<span><kbd>Esc</kbd> 取消选中</span>';
    } else if (d.sel) {
      main = UI.icon('eye') + '<span>正在查看 ' + UI.esc(UI.unitDisplayName(d.sel)) + '（' + UI.esc(d.blockReason || '仅可查看') + '）。点击己方待命单位进行行动。</span>';
      keys = '<span><kbd>Esc</kbd> 取消选中</span>';
    } else if (UI.isAiTurn()) {
      if (!UI.aiAvailable()) { main = UI.icon('alert') + '<span>未检测到 AI 模块（js/ai.js），当前无法自动行动。可开始双人热座对局。</span>'; warn = true; }
      else if (UI.state.ai.paused) { main = UI.icon('pause') + '<span>AI 已暂停 —— 点击上方继续按钮恢复自动行动。</span>'; warn = true; }
      else main = UI.icon('cpu') + '<span>AI 正在行动：' + UI.esc(UI.sideName(G.activeSide)) + '（' + UI.esc(UI.doctrineLabel(G.activeSide)) + '）。可在上方调速或暂停，也可以切换战场查看。</span>';
      if (UI.state.ai.running || UI.isAiTurn()) keys = '<span>' + UI.esc(UI.phaseLabel(G, G.phase)) + '</span>';
    } else {
      main = UI.icon('users') + '<span>点击地图上的己方单位，或从右侧「待命单位」列表中选择，开始行动。' + (UI.humanModeLabel(G) === '双人热座' ? '（双人热座：双方轮流操作）' : '') + '</span>';
    }
    el.innerHTML = '<div class="hint-main' + (warn ? ' warn' : '') + '">' + main + '</div><div class="hint-keys">' + keys + '</div>';
  };

  UI.renderLog = function () {
    var G = UI.state.game;
    var list = UI.$('#log-list'); var count = UI.$('#log-count');
    if (!G || !list) return;
    var log = G.log || [];
    // 同一对局、日志长度没变则跳过
    var key = (UI.state._logKey);
    var gid = G.seed + '|' + G.scenarioId + '|' + (G.startStamp || '');
    if (UI.state.logLen === log.length && UI.state.logGame === gid) return;
    UI.state.logLen = log.length; UI.state.logGame = gid;
    if (count) count.textContent = log.length + ' 条';
    if (!log.length) { list.innerHTML = '<div class="log-empty">暂无事件。</div>'; return; }
    var start = Math.max(0, log.length - 140);
    var html = '';
    if (start > 0) html += '<div class="log-sep">更早的 ' + start + ' 条记录已省略</div>';
    var lastRound = null, lastPhase = null;
    for (var i = start; i < log.length; i++) {
      var e = log[i] || {};
      if (e.round !== lastRound || e.phase !== lastPhase) {
        lastRound = e.round; lastPhase = e.phase;
        html += '<div class="log-sep">第 ' + UI.esc(e.round != null ? e.round : '?') + ' 轮 · ' + UI.esc(UI.phaseLabel(G, e.phase)) + '</div>';
      }
      var cls = 'log-item' + (e.side ? ' side-' + UI.sideClass(e.side) : '') + (e.type ? ' type-' + UI.esc(e.type) : '');
      html += '<div class="' + cls + '"><span class="ldot"></span><span>' + UI.esc(e.text || '') + '</span></div>';
    }
    list.innerHTML = html;
    // 新日志：滚到底部
    list.scrollTop = list.scrollHeight;
  };

  UI.forceLogRefresh = function () { UI.state.logLen = -1; UI.state.logGame = null; };

  /* 让测试页可直接使用的重绘入口（也供窗口缩放调用） */
  UI.rerenderMap = function () {
    if (UI.state.view === 'game' && UI.state.game) { UI.state.derived = UI.computeDerived(); UI.renderMap(); }
  };

})(typeof window !== 'undefined' ? window : globalThis);
