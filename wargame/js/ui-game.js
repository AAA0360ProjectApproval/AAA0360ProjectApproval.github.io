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

  UI.v72Strict = function (G) { return !!(G && G.rules && G.rules.activationLock === true); };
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
    if (UI.v72Strict(G)) {
      if (G.activationUid && G.activationUid !== unit.uid) return false;
      if (G.splitHold && G.splitHold.uid === unit.uid) return false;
    }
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
    if (unit.autoTurret === true) return '自动炮塔自动开火，不会主动行动（AP0 / 不动；每回合开始自动开火一次）';
    if (UI.isStructure && UI.isStructure(unit)) return '建筑设施不主动行动（每回合开始自动先手开火）';
    if (UI.v72Strict(G)) {
      if (G.splitHold && G.splitHold.uid === unit.uid) return '暂存待命（AP 已保留）：请先激活另一支己方单位，之后再激活她';
      if (G.activationUid && G.activationUid !== unit.uid) { var actV = WG.getUnit(G, G.activationUid); return '当前正在激活「' + UI.unitDisplayName(actV || {}) + '」；需先结束' + (actV && actV.splitActivation ? '/暂存' : '') + '其激活'; }
    }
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
  /* v0.61：抵近射击有效配置（优先引擎 WG.getCloseRangeAccuracy：显式字段优先，否则通用自动规则） */
  UI.closeRangeOf = function (wd) {
    if (!wd) return null;
    try { if (global.WG && typeof global.WG.getCloseRangeAccuracy === 'function') { var r = global.WG.getCloseRangeAccuracy(wd); if (r && r.range != null && r.bonus != null) return r; } } catch (e) {}
    if (wd.closeRangeAccuracy && wd.closeRangeAccuracy.range != null && wd.closeRangeAccuracy.bonus != null) return { range: Number(wd.closeRangeAccuracy.range), bonus: Number(wd.closeRangeAccuracy.bonus), auto: false };
    return null;
  };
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
      '<a class="btn" href="strategic.html?v=0.75.0-strat26" title="战略模式：30×18 北境省战区沙盘、战术层/轨道层完整战斗界面">' + UI.icon('layers') + '<span class="btn-label">战略模式</span></a>' +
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
    var sidesT = UI.sidesOf(G);
    var s0T = sidesT[0], s1T = sidesT[1];
    var vp = G.vp || { concord: 0, apex: 0 };
    var vp0T = vp[s0T] || 0, vp1T = vp[s1T] || 0;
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
    var vpTip = '胜利点：先达到 ' + vpWin + ' VP（或回合结束后领先）者获胜。战果来源（v0.11）：占点；帝国击杀天使 +' + vpR.angelKill + 'VP；Apex 击杀帝国指挥单位 +' + vpR.commandKill + 'VP；Apex 清空层（轨道 +' + vpR.layerClear.orbit + ' / 战区 +' + vpR.layerClear.theater + ' / 战术 +' + vpR.layerClear.tactical + '，每层一次）；Apex 天使断点破坏据点 +' + vpR.sabotage + 'VP（每据点一次；据点受损、收益减半、仍可占领；见「断点破坏」）；帝国击杀天使 +' + vpR.angelKill + 'VP；帝国击杀普通合成人（铁壁/灵能者/工程师）v0.39 起<b>不再给 CP/VP</b>（ordinaryKillCP=' + vpR.ordinaryKillCP + '；v0.10–v0.38 曾 +1 CP，不是 VP）。';
    var vpBlock =
      '<div class="vp-block" title="' + UI.attr(vpTip) + '">' +
        '<span class="vp-side ' + UI.sideClass(s0T) + '"><span>' + UI.esc(UI.sideShort(s0T)) + '</span><b>' + vp0T + '</b></span>' +
        '<span class="vp-meter" aria-hidden="true">' +
          '<span class="vp-half left ' + UI.sideClass(s0T) + '"><i style="width:' + (vpWin ? UI.clamp(vp0T / vpWin * 100, 0, 100) : 0) + '%"></i></span>' +
          '<span class="vp-half right ' + UI.sideClass(s1T) + '"><i style="width:' + (vpWin ? UI.clamp(vp1T / vpWin * 100, 0, 100) : 0) + '%"></i></span>' +
        '</span>' +
        '<span class="vp-side ' + UI.sideClass(s1T) + '"><b>' + vp1T + '</b><span>' + UI.esc(UI.sideShort(s1T)) + '</span></span>' +
        '<span class="vp-goal">/ ' + (vpWin || '—') + '</span>' +
      '</div>';
    var cp =
      '<div class="cp-chips" title="指挥点（CP）：用于轨道轰炸、推坠舰与增援；v0.39 起击杀普通合成人不再给 CP/VP（ordinaryKillCP=' + vpR.ordinaryKillCP + '；v0.10–v0.38 曾 +1 CP，封顶 cpCap，不是 VP）">' +
        '<span class="pill-k">CP</span>' +
        sidesT.map(function (s) {
          return '<span class="cp-chip ' + UI.sideClass(s) + '"><span class="cp-gem">◆</span><b>' + (G.cp ? (G.cp[s] || 0) : 0) + '</b></span>';
        }).join('') +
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
      var objSum = UI.objectiveSummaryOf ? UI.objectiveSummaryOf(s) : { count: 0, total: 0, parts: [], text: '' };
      return '<button class="scn-card mode-' + UI.esc(s.mode || 'tactical') + '" data-action="start-scenario" data-scenario="' + UI.attr(s.id) + '">' +
        '<span class="scn-top"><span class="mode-badge mode-' + UI.esc(s.mode || 'tactical') + '">' + UI.icon(modeIcon) + UI.esc(UI.modeName(s.mode)) + '</span>' +
        '<span class="diff-badge ' + diffClass + '">' + UI.esc(s.difficulty || '标准') + '</span>' +
        (arenas > 1 ? '<span class="diff-badge">' + arenas + ' 战场联动</span>' : '') + '</span>' +
        '<span class="scn-name">' + UI.esc(s.name || s.id) + '</span>' +
        '<span class="scn-tag">' + UI.esc(s.tagline || s.desc || '') + '</span>' +
        (objSum.count ? '<span class="scn-tag scn-objectives" title="' + UI.attr(objSum.parts.join('；')) + '">' + UI.icon('target') + ' ' + UI.esc(objSum.text) + '</span>' : '') +
        '<span class="scn-meta"><span>' + UI.icon('clock') + ' ' + (camp.maxRounds || '—') + ' 回合</span><span>' + UI.icon('target') + ' ' + ((camp.vpChoices && camp.vpChoices.length > 1) ? camp.vpChoices.join('/') : (camp.vpToWin || '—')) + ' VP 获胜' + (camp.vpMargin ? ' · 且领先 ' + camp.vpMargin : '') + '</span><span>' + UI.icon('users') + ' ' + UI.esc(s.mode === 'linked' ? '三层联动' : UI.modeName(s.mode)) + '</span></span>' +
        (camp.support ? '<span class="scn-tag scn-support">第 ' + (camp.support.afterRound || 5) + ' 回合结束无胜者 → 双方支援（仅一次）：帝国 ' + ((camp.support.concord && camp.support.concord.base && camp.support.concord.base.concord_frigate) || 3) + ' 护卫舰 + ' + ((camp.support.concord && camp.support.concord.base && camp.support.concord.base.concord_paladin) || 2) + ' 拟造圣骑 + ' + ((camp.support.concord && camp.support.concord.base && camp.support.concord.base.concord_cruiser) || 1) + ' 巡洋舰（此前每击杀 1 天使额外 +1 护卫舰 +1 圣骑）；高萌 ' + ((camp.support.apex && camp.support.apex.base && camp.support.apex.base.apex_vanguard) || 2) + ' 天使之羽 + ' + ((camp.support.apex && camp.support.apex.base && camp.support.apex.base.apex_fireboat) || 8) + ' 裂星炮舰；撤离缴获舰修好返回（帝国原值，不削弱）</span>' : '') +
        '<span class="scn-cta">开始推演' + UI.icon('arrow-right') + '</span>' +
      '</button>';
    }).join('');
    var tagline = meta.tagline || '黑棱帝国的钢铁阵列，对高高萌联合体的合成人。';
    el.innerHTML =
      '<div class="home-inner">' +
        '<section class="hero">' +
          '<div class="hero-copy">' +
            '<div class="hero-kicker">星际不对称兵棋 · 三层联动 · 离线推演</div>' +
            '<h1>星海<span class="grad">推演</span></h1>' +
            '<p class="hero-sub"><b>' + UI.esc(tagline) + '</b><br><span class="c">黑棱帝国</span>以舰队、火力与增援体系作战；<span class="a">高萌联合体的合成人</span>以个体伟力撕开战线。轨道、战区、战术三层联动 —— 每一次占点与击毁，都会改写整场战役。</p>' +
            '<div class="hero-tags"><span class="chip concord">轨道制权 · 轨道轰炸</span><span class="chip gold">坠舰 · 陨星之手</span><span class="chip apex">战区通道 · 战术增援</span><span class="chip heaven">天堂航空 · 异界交汇</span><span class="chip railway">天堂铁路 · 锁血与环轨</span><span class="chip plain">人机 / 热座 / AI 观战</span></div>' +
            '<div class="hero-actions">' +
              '<button class="btn btn-primary btn-lg" data-action="new-game">' + UI.icon('play') + '开始推演</button>' +
              '<a class="btn btn-lg" href="strategic.html?v=0.75.0-strat26">' + UI.icon('layers') + '战略模式</a>' +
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
              '<div class="ha-factions"><span class="ha-faction concord"><span class="sw"></span>黑棱帝国 · 科技体系军队</span><span class="ha-faction apex"><span class="sw"></span>高萌联合体 · 合成人</span><span class="ha-faction heaven"><span class="sw"></span>天堂航空 · 异界交汇</span><span class="ha-faction railway"><span class="sw"></span>天堂铁路 · 铁道兵与安妮</span></div>' +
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
        /* v0.56：清空舰“陨星之手（清空舰）”是 0 AP/1 CP 的回合外行动——即使本阶段已行动完毕，也要让按钮可用。 */
        if (WG.getOutOfTurnAbilities) {
          var outAb = [];
          try { outAb = WG.getOutOfTurnAbilities(G, sel.uid) || []; } catch (e) { outAb = []; }
          outAb.forEach(function (oa) {
            for (var oi = 0; oi < d.abilities.length; oi++) {
              if (d.abilities[oi].id === oa.id) {
                d.abilities[oi].ok = oa.ok; d.abilities[oi].reason = oa.reason || ''; d.abilities[oi].cooldown = oa.cooldown || 0;
              }
            }
          });
        }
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
      if (UI.state.mode && UI.state.mode.kind === 'ability') {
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
            d.deepActive = false; d.deepZones = null; d.deepDomain = null; d.deepSide = sel.side; d.deepFallback = []; d.deepWatchers = []; d.deepAngel = false;
            var selDeep = UI.isDeepStrike ? UI.isDeepStrike(sel) : false;
            var selIsAngel = (sel.type === 'apex_vanguard' || sel.templateId === 'apex_vanguard');
            domOpts.forEach(function (o) {
              /* 深降：v0.37 起天使之羽转场不再过滤敌警戒覆盖格（引擎已放开）；其它深降单位仍只列安全格；这里算覆盖区仅用于提示/禁入显示 */
              if (selDeep && o.arenaId !== sel.arenaId) {
                var domArr = UI.state.mode.toDomain === 'space' ? 'space' : (UI.state.mode.toDomain === 'air' ? 'air' : 'ground');
                var dz = UI.deepStrikeZones(G, o.arenaId, domArr, sel.side);
                if (!d.deepZones) d.deepZones = {};
                d.deepZones[o.arenaId] = dz.covered;
                d.deepWatchers = dz.watchers || [];
                d.deepActive = true; d.deepDomain = domArr;
                d.deepAngel = selIsAngel;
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
    UI.sidesOf(G).forEach(function (s) {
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
        var speeds = [0.5, 1, 2, 4, 999].map(function (s) {
          return '<button class="speed-btn' + (sp === s ? ' is-on' : '') + '" data-action="speed" data-speed="' + s + '" title="AI 行动间隔：' + (s === 999 ? '瞬时完成（仍让出界面响应）' : '约 ' + (UI.aiDelay(s) / 1000) + ' 秒 / 步（含移动补间与特效）') + '">' + UI.speedLabel(s) + '</button>';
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
  /* v0.39：AI / 人类行动播报 + 单位 token 移动补间（真实平移，不再瞬移） */
  UI.actionBanner = function (text, ms) {
    var wrap = UI.$('#map-wrap'); if (!wrap) return;
    var el = wrap.querySelector('.action-banner');
    if (!el) { el = document.createElement('div'); el.className = 'action-banner'; wrap.appendChild(el); }
    el.textContent = text;
    el.classList.add('is-on');
    if (UI._abTimer) clearTimeout(UI._abTimer);
    var dur = ms != null ? ms : Math.max(1400, (UI.aiDelay ? UI.aiDelay(UI.settings.speed) : 1800) * 1.15);
    UI._abTimer = setTimeout(function () { el.classList.remove('is-on'); }, dur);
  };
  UI.captureTokens = function () {
    var m = {};
    var els = Array.prototype.slice.call(document.querySelectorAll('.map-svg g.unit[data-uid]'));
    els.forEach(function (el) {
      var mm = /translate\(([-\d.]+),([-\d.]+)\)/.exec(el.getAttribute('transform') || '');
      if (mm) m[el.getAttribute('data-uid')] = { x: Number(mm[1]), y: Number(mm[2]) };
    });
    return m;
  };
  UI.tweenTokens = function (oldMap, uids) {
    if (!oldMap || !UI.fxOn() || UI.settings.speed >= 999) return;
    var els = Array.prototype.slice.call(document.querySelectorAll('.map-svg g.unit[data-uid]'));
    els.forEach(function (el) {
      var uid = el.getAttribute('data-uid');
      if (uids && uids.indexOf(uid) < 0) return;
      var old = oldMap[uid]; if (!old) return;
      var mm = /translate\(([-\d.]+),([-\d.]+)\)/.exec(el.getAttribute('transform') || '');
      if (!mm) return;
      var to = { x: Number(mm[1]), y: Number(mm[2]) };
      var dist = Math.sqrt((to.x - old.x) * (to.x - old.x) + (to.y - old.y) * (to.y - old.y));
      if (dist < 1) return;
      var dur = Math.min(1100, Math.max(650, 480 + dist * 10));
      if (UI.settings.speed === 2) dur = Math.min(dur, 720);
      if (UI.settings.speed === 4) dur = Math.min(dur, 360);
      el.classList.add('is-tweening');
      var start = (window.performance && performance.now) ? performance.now() : Date.now();
      function step(t) {
        if (!el.isConnected) return;
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        var p = Math.max(0, Math.min(1, (now - start) / dur));
        var e = 1 - Math.pow(1 - p, 3);
        el.setAttribute('transform', 'translate(' + (old.x + (to.x - old.x) * e).toFixed(1) + ',' + (old.y + (to.y - old.y) * e).toFixed(1) + ')');
        if (p < 1) requestAnimationFrame(step);
        else { el.setAttribute('transform', 'translate(' + to.x.toFixed(1) + ',' + to.y.toFixed(1) + ')'); el.classList.remove('is-tweening'); }
      }
      requestAnimationFrame(step);
    });
  };
  /* v0.39：AI 直接走 WGAi.act，不经 afterEngineCall —— 用动作前快照 + act 返回的 actions 生成 FX（每步一个 action；maxActions 未支持时整次激活降级） */
  UI.aiFxFromActions = function (res, pre, G) {
    var out = [], moveUids = [];
    var preU = (pre && pre.units) || {};
    var unitUid = res && res.unitUid;
    var cur = preU[unitUid] ? { x: preU[unitUid].x, y: preU[unitUid].y } : null;
    function tpos(uid) { var p = preU[uid]; return p ? { x: p.x, y: p.y } : null; }
    ((res && res.actions) || []).forEach(function (a) {
      if (!a || !a.type) return;
      try {
        if (a.type === 'move') {
          var to = a.to || cur;
          if (cur && to) {
            out.push({ type: 'move', uid: unitUid, from: [cur.x, cur.y], to: [to.x, to.y] });
            moveUids.push(unitUid);
            cur = { x: to.x, y: to.y };
          }
        } else if (a.type === 'attack') {
          var t = tpos(a.targetUid);
          if (cur && t) {
            out.push({ type: 'attack', result: { hit: !!a.hit, killed: !!a.killed, damage: a.damage, hpDamage: a.hpDamage, shieldDamage: Math.max(0, (Number(a.damage) || 0) - (Number(a.hpDamage) || 0)), deflected: !!a.deflected, recoil: a.recoil || null, shots: a.shots || 1 }, ax: cur.x, ay: cur.y, tx: t.x, ty: t.y });
          }
        } else if (a.type === 'ability') {
          var ab = ((UI.content && UI.content.abilities) || {})[a.abilityId] || { name: a.abilityId };
          var tx = a.x != null ? a.x : (cur ? cur.x : 0), ty = a.y != null ? a.y : (cur ? cur.y : 0);
          out.push({ type: 'ability', ab: ab, result: { reactions: a.reactions ? [] : [], affected: a.affected }, cx: tx, cy: ty, arenaId: a.arenaId, victims: [], casterX: cur ? cur.x : tx, casterY: cur ? cur.y : ty, casterUid: unitUid });
        } else if (a.type === 'switchDomain') {
          var sxp = a.x != null ? a.x : (cur ? cur.x : 0), syp = a.y != null ? a.y : (cur ? cur.y : 0);
          out.push({ type: 'domain', uid: unitUid, x: sxp, y: syp, toDomain: a.toDomain });
          cur = { x: sxp, y: syp };
        } else if (a.type === 'rotate' || a.type === 'overwatch') {
          if (cur) out.push({ type: 'note', x: cur.x, y: cur.y, txt: a.type === 'rotate' ? '转向' : '进入警戒', cls: 'cross' });
        } else if (a.type === 'reinforce' || a.type === 'dispatch') {
          var lu = null; try { lu = WG.getUnit(G, a.unitUid); } catch (e) {}
          if (lu) out.push({ type: 'formation', uid: lu.uid });
        }
      } catch (e) {}
    });
    return { fx: out, moveUids: moveUids };
  };
  /* v0.39 演示观感：轨道轰炸/激光/陨星等落点技能，把镜头移到目标点（居中并放大到至少 1.3×）；不改变规则/状态。 */
  UI.focusMapPoint = function (x, y, opts) {
    var wrap = UI.$('#map-wrap'); if (!wrap) return false;
    var wr = wrap.getBoundingClientRect(); if (!wr.width || !wr.height) return false;
    var cur = Number(UI.state.mapZoom) || 1;
    var z = Math.max(cur, (opts && opts.zoom) || 1.3);
    z = Math.min(3, Math.max(0.7, z));
    UI.state.mapZoom = z; UI.state.mapZoomMode = 'manual';
    UI.applyMapTransform();
    var p = UI.fxPoint(x, y); if (!p) return false;
    var pan = UI.state.mapPan || { x: 0, y: 0 };
    var dx = (wr.left + wr.width / 2) - p.x, dy = (wr.top + wr.height / 2) - p.y;
    UI.state.mapPan = { x: (pan.x || 0) + dx, y: (pan.y || 0) + dy };
    UI.applyMapTransform();
    return true;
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
    function floater(p, txt, cls, dy) { if (!p) return; addFx('fx-floater ' + (cls || ''), 'left:' + p.x.toFixed(1) + 'px;top:' + (p.y - 26 + (dy || 0)).toFixed(1) + 'px;', '<span>' + UI.esc(txt) + '</span>', 1900); }
    function trail(a, b) { if (!a || !b) return; var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx) * 180 / Math.PI; addFx('fx-trail', 'left:' + a.x.toFixed(1) + 'px;top:' + a.y.toFixed(1) + 'px;width:' + Math.max(2, len).toFixed(1) + 'px;transform:rotate(' + ang.toFixed(1) + 'deg);', '', 720); }
    /* v0.40 战略支援演出：先聚焦 → 黄底黑字 ! 闪两下(约0.7s) → 柱子从画面上方下伸(约0.35s) → 爆炸/震动/伤害 → 镜头回原视角。
       strike / orbitalLaser / wreckPush 都走；烟幕等普通技能不闪警示。人类与 AI 共用本路径。 */
    UI.fxTrace = UI.fxTrace || [];
    UI.cancelSupportFx = function () {
      var sp = UI._support;
      if (!sp) return;
      (sp.timers || []).forEach(function (t) { clearTimeout(t); });
      ['#fx-layer .fx-warn', '#fx-layer .fx-beam'].forEach(function (sel) {
        Array.prototype.slice.call(document.querySelectorAll(sel)).forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
      });
      UI._support = null;
      if (UI.state.supportFx) UI.state.supportFx.phase = 'cancelled';
    };
    UI.supportActive = function () { return !!(UI._support && UI._support.seq); };
    var supportFx = null;
    for (var fi = 0; fi < q.length; fi++) {
      var ff = q[fi];
      if (!ff || ff.type !== 'ability') continue;
      var fab = ff.ab || {};
      if (fab.effect === 'orbitalLaser' || fab.effect === 'wreckPush' || (fab.effect === 'strike' && fab.addTerrain !== 'smoke' && (fab.requiresOrbitalControl || fab.targetArena === 'anyGround' || (Array.isArray(fab.damageByDistance) && fab.damageByDistance.length)))) { supportFx = ff; break; }
    }
    if (supportFx) {
      var sAb = supportFx.ab || {};
      var sOrig = (UI._support && UI._support.orig) ? UI._support.orig : { tab: UI.state.tab, zoom: Number(UI.state.mapZoom) || 1, mode: UI.state.mapZoomMode || 'auto', pan: { x: (UI.state.mapPan || {}).x || 0, y: (UI.state.mapPan || {}).y || 0 } };
      UI.cancelSupportFx();
      var sSeq = (UI._supportSeq = (UI._supportSeq || 0) + 1);
      var sSpeed = Number(UI.settings.speed) || 1;
      var sScale = sSpeed >= 999 ? 0.25 : sSpeed >= 4 ? 0.55 : sSpeed >= 2 ? 0.8 : sSpeed > 0 && sSpeed < 1 ? 1.3 : 1;
      var sWarn = Math.round(900 * sScale), sBeam = Math.round(350 * sScale), sEnd = Math.round(2600 * sScale);
      var sStack = []; var sTimers = [];
      function sTrace(kind, extra) { UI.fxTrace.push(Object.assign({ seq: sSeq, kind: kind, t: Date.now(), tab: UI.state.tab, zoom: Number(UI.state.mapZoom) || 1 }, extra || {})); if (UI.fxTrace.length > 120) UI.fxTrace.splice(0, UI.fxTrace.length - 120); }
      function sCamSig() { return JSON.stringify({ tab: UI.state.tab, zoom: Number(UI.state.mapZoom) || 1, mode: UI.state.mapZoomMode || '', pan: { x: (UI.state.mapPan || {}).x || 0, y: (UI.state.mapPan || {}).y || 0 } }); }
      var sFocusedSig = '';
      function sImpact() {
        var fxI = supportFx, abI = fxI.ab || {}, rI = fxI.result || {};
        var CI = pt(fxI.cx, fxI.cy);
        var isLaserI = abI.effect === 'orbitalLaser';
        var isOrbI = abI.effect === 'strike' && !!(abI.damageByDistance || abI.requiresOrbitalControl);
        UI.sfx(isLaserI ? 'laser' : (isOrbI ? 'orbital' : 'explode'));
        if (!motion) return;
        var castI = pt(fxI.casterX != null ? fxI.casterX : fxI.cx, fxI.casterY != null ? fxI.casterY : fxI.cy);
        if (castI) { ring(castI, 'fx-ring-gold'); spark(castI, 'fx-spark-gold'); }
        if (CI) {
          floater(CI, (abI.name || '技能') + '！', 'gold', -38);
          if (isOrbI || isLaserI || abI.effect === 'wreckPush') { boom(CI); ring(CI, 'fx-ring-gold'); UI.fxShake(true); }
          else { ring(CI, 'fx-ring'); if (abI.addTerrain) ring(CI, 'fx-ring-gold'); }
          if (isOrbI || isLaserI) setTimeout(function () { try { ring(CI, 'fx-ring-gold'); } catch (e) {} }, 190);
        }
        (fxI.victims || []).forEach(function (v) {
          var vu = WG.getUnit(G, v.uid); if (!vu) return;
          var pv = pt(vu.x, vu.y); if (!pv) return;
          floater(pv, '-' + v.damage, v.friendly ? 'friendly' : 'hit', -8);
          if (v.friendly) spark(pv, 'fx-spark-pink');
        });
      }
      function sRestore() {
        if (UI._supportSeq !== sSeq) return;
        var curSig = sCamSig();
        var userChanged = !!sFocusedSig && curSig !== sFocusedSig;
        if (!userChanged && UI.state.game && sOrig.tab && sOrig.tab !== UI.state.tab && UI.state.game.arenas[sOrig.tab]) {
          UI.state.tab = sOrig.tab;
          UI.state.lastPhase = UI.state.game.phase; UI.state.lastRound = UI.state.game.round;
          UI.state.derived = UI.computeDerived(); UI.renderGame();
        }
        if (!userChanged) {
          UI.state.mapZoom = sOrig.zoom; UI.state.mapZoomMode = sOrig.mode;
          UI.state.mapPan = { x: sOrig.pan.x || 0, y: sOrig.pan.y || 0 };
          UI.applyMapTransform();
        }
        sTrace(userChanged ? 'restore-skip' : 'restore', { restored: !userChanged, origTab: sOrig.tab, origZoom: sOrig.zoom, curTab: UI.state.tab, curZoom: Number(UI.state.mapZoom) || 1 });
        UI._support = null;
        if (UI.state.supportFx) UI.state.supportFx = { seq: sSeq, phase: 'done' };
      }
      UI._support = { seq: sSeq, orig: sOrig, timers: sTimers, focusedSig: '' };
      UI.state.supportFx = { seq: sSeq, phase: 'focus', target: [supportFx.cx, supportFx.cy], tab: supportFx.arenaId || UI.state.tab };
      try {
        if (supportFx.arenaId && supportFx.arenaId !== UI.state.tab && G.arenas[supportFx.arenaId]) {
          UI.state.tab = supportFx.arenaId;
          UI.state.lastPhase = G.phase; UI.state.lastRound = G.round;
          UI.state.derived = UI.computeDerived(); UI.renderGame();
          layer = UI.fxLayer();
        }
        UI.focusMapPoint(supportFx.cx, supportFx.cy, { zoom: 1.3 });
      } catch (eF) { /* 镜头失败不影响演出 */ }
      sFocusedSig = sCamSig();
      if (UI._support) UI._support.focusedSig = sFocusedSig;
      sTrace('focus', { arenaId: supportFx.arenaId || null });
      if (!motion) {
        /* 关动效：简化（聚焦→立即结算→回镜头），仍不跳规则 */
        sImpact(); sRestore(); UI.fxQueue = q.filter(function (fx) { return fx !== supportFx; }); UI.playFxQueue(); return;
      }
      var Cw = pt(supportFx.cx, supportFx.cy);
      if (Cw) {
        var wEl = document.createElement('div');
        wEl.className = 'fx-warn';
        wEl.setAttribute('data-flashes', '5'); wEl.setAttribute('data-pattern', 'slow-fast');
        wEl.style.cssText = 'left:' + Cw.x.toFixed(1) + 'px;top:' + Cw.y.toFixed(1) + 'px;width:' + (Cw.s * 1.5).toFixed(1) + 'px;height:' + (Cw.s * 1.5).toFixed(1) + 'px;';
        wEl.innerHTML = '<span>!</span>';
        layer.appendChild(wEl);
        setTimeout(function () { if (wEl.parentNode) wEl.parentNode.removeChild(wEl); }, sWarn);
      }
      if (UI.state.supportFx) UI.state.supportFx.phase = 'warn';
      sTrace('warn', { flashes: 5, pattern: 'slow-fast', ms: sWarn });
      sTimers.push(setTimeout(function () {
        if (UI._supportSeq !== sSeq) return;
        Array.prototype.slice.call(document.querySelectorAll('#fx-layer .fx-warn')).forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
        if (UI.state.supportFx) UI.state.supportFx.phase = 'beam';
        sTrace('beam', { ms: sBeam });
        var Cb = pt(supportFx.cx, supportFx.cy);
        if (Cb && layer) {
          var bEl = document.createElement('div');
          bEl.className = 'fx-beam';
          bEl.style.cssText = 'left:' + Cb.x.toFixed(1) + 'px;top:0;height:' + (Cb.y + 10).toFixed(1) + 'px;';
          layer.appendChild(bEl);
          setTimeout(function () { if (bEl.parentNode) bEl.parentNode.removeChild(bEl); }, 950);
        }
      }, sWarn));
      sTimers.push(setTimeout(function () {
        if (UI._supportSeq !== sSeq) return;
        if (UI.state.supportFx) UI.state.supportFx.phase = 'impact';
        sTrace('impact');
        sImpact();
      }, sWarn + sBeam));
      sTimers.push(setTimeout(function () {
        if (UI._supportSeq !== sSeq) return;
        sRestore();
      }, sEnd));
      q = q.filter(function (fx) { return fx !== supportFx; });
    }
    q.forEach(function (fx) {
      try {
        if (fx._support) return;
        if (fx.type === 'move') {
          UI.sfx('move'); if (!motion) return;
          var a = pt(fx.from[0], fx.from[1]), b = pt(fx.to[0], fx.to[1]);
          trail(a, b);
          if (a) { addFx('fx-ghost', 'left:' + a.x.toFixed(1) + 'px;top:' + a.y.toFixed(1) + 'px;', '', 700); ring(a, 'fx-ring-soft'); spark(a, 'fx-spark-cyan'); }
          if (b) { ring(b, 'fx-ring-soft'); spark(b, 'fx-spark-cyan'); }
        } else if (fx.type === 'formation') {
          var uf = WG.getUnit(G, fx.uid); if (!uf) return; var pf = pt(uf.x, uf.y);
          if (!motion) return; ring(pf, 'fx-ring-soft'); spark(pf, 'fx-spark-cyan');
        } else if (fx.type === 'domain') {
          if (!motion) return; var pd = pt(fx.x, fx.y);
          if (pd) { ring(pd, 'fx-ring-gold'); floater(pd, '转场 → ' + UI.domainName(fx.toDomain || 'ground'), 'gold', -30); }
        } else if (fx.type === 'note') {
          if (!motion) return; var pn = pt(fx.x, fx.y);
          if (pn) { ring(pn, 'fx-ring-soft'); floater(pn, fx.txt || '', fx.cls || 'cross', -26); }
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
            if (A) { ring(A, 'fx-ring-gold'); spark(A, 'fx-spark-gold'); }
            tracer(A, T); spark(T, 'fx-spark-white'); ring(T, 'fx-ring');
            var nShotFx = Math.max(1, Math.min(4, Number(r.shots) || 1));
            for (var si = 1; si < Math.min(3, nShotFx); si++) {
              var off = (si - 1) * 5 + 3;
              tracer(A ? { x: A.x + off, y: A.y - off } : null, T ? { x: T.x + (si % 2 ? 5 : -5), y: T.y - si * 4 } : null, 'fx-tracer-multi');
            }
            if (r.shieldDamage > 0) ring(T, 'fx-ripple');
            var bits = [];
            if (r.shieldDamage) bits.push('盾-' + r.shieldDamage);
            if (r.hpDamage) bits.push('HP-' + r.hpDamage);
            floater(T, (bits.join(' ') || '命中'), r.killed ? 'kill' : 'hit');
            if (r.killed || (r.hpDamage || 0) >= 10) UI.fxShake(true); else UI.fxShake(false);
            if (r.killed) { boom(T); floater(T, '击毁', 'kill', 20); }
          } else {
            tracer(A, T);
            var areaOnlyFx = !!(r.areaHit && (r.damage || 0) > 0);
            if (areaOnlyFx) {
              spark(T, 'fx-spark-gold'); ring(T, 'fx-ring-soft');
              floater(T, '中心未中 · 范围命中', 'hit');
              var stFx = (r.splashTargets || []).filter(function (t) { return t && (t.hits || 0) > 0; });
              stFx.slice(0, 4).forEach(function (t, ii) {
                if (t.x == null || t.y == null) return;
                var Pp = pt(t.x, t.y); if (!Pp) return;
                spark(Pp, 'fx-spark-gold');
                floater(Pp, (t.name || '单位') + (t.killed ? ' 击毁' : (' 范围 -' + ((t.shieldDamage || 0) + (t.hpDamage || 0) || t.damage || 0))), t.killed ? 'kill' : 'hit', 26 + ii * 16);
              });
              if (r.splashKills) floater(T, '范围击毁 ' + r.splashKills, 'kill', 40);
            } else {
              spark(T, 'fx-spark-miss'); floater(T, '未命中', 'miss');
            }
          }
          if (r.hit && r.areaHit && r.splashKills && !r.killed) floater(T, '范围击毁 ' + r.splashKills, 'kill', 42);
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
          var castP = pt(fx.casterX != null ? fx.casterX : fx.cx, fx.casterY != null ? fx.casterY : fx.cy);
          if (castP) { ring(castP, 'fx-ring-gold'); spark(castP, 'fx-spark-gold'); }
          if (C) {
            floater(C, (ab.name || '技能') + '！', 'gold', -38);
            if (ab.effect === 'rangeDebuff') {
              ring(C, 'fx-ring-gold'); spark(C, 'fx-spark-gold');
              (fx.victims || []).forEach(function (v) { var vu = WG.getUnit(G, v.uid || v); if (!vu) return; var pv = pt(vu.x, vu.y); if (pv) { ring(pv, 'fx-ring-gold'); floater(pv, '武器射程减半', 'gold', -22); } });
            } else if (ab.effect === 'markTarget') {
              ring(C, 'fx-ring-gold'); spark(C, 'fx-spark-gold');
              floater(C, '被标记 · 高萌 +' + (ab.markBonus != null ? ab.markBonus : 10) + ' 命中', 'gold', 14);
            } else if (ab.effect === 'strike') {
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
      '<linearGradient id="grad-heaven" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#78350f"/></linearGradient>' +
      '<linearGradient id="grad-railway" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c084fc"/><stop offset="1" stop-color="#3b0764"/></linearGradient>' +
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
    /* v0.64：8号环轨（state.rings）——每帧按 owner 当前占格重算恰好半径格；owner 死亡/过期消失 */
    (G.rings || []).forEach(function (rg) {
      if (!rg) return;
      var ownR = WG.getUnit(G, rg.ownerUid);
      if (!ownR || ownR.hp <= 0 || ownR.arenaId !== UI.state.tab || ownR.boarded) return;
      if (rg.untilRound != null && G.round > rg.untilRound) return;
      var radR = rg.radius != null ? Number(rg.radius) : 4;
      var ownCellsR = UI.unitCells(ownR);
      for (var ry = 0; ry < arena.height; ry++) for (var rx = 0; rx < arena.width; rx++) {
        var minD = 99;
        ownCellsR.forEach(function (oc) { var dd = WG.hexDistance(oc.x, oc.y, rx, ry); if (dd < minD) minD = dd; });
        if (minD !== radR) continue;
        var rcR = centerOf(rx, ry);
        hlHtml += '<polygon class="hl hl-train" points="' + hexPoints(rcR.x, rcR.y, size - 2) + '"/>';
      }
    });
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
    /* v0.9 / v0.37：深降覆盖区（敌方 overwatch / alwaysOverwatch 武器）——一般深降=禁入区；天使之羽 v0.37=仅提示、可落入 */
    var dsBlockHtml = '';
    var dsAngelWarn = !!(d.deepActive && d.deepAngel);
    if (d.deepActive && d.deepZones && d.deepZones[UI.state.tab]) {
      var dsCov = d.deepZones[UI.state.tab];
      Object.keys(dsCov).forEach(function (k) {
        var pp = k.split(','); var xb = +pp[0], yb = +pp[1];
        if (!WG.inBounds(arena, xb, yb)) return;
        var cb = centerOf(xb, yb);
        dsBlockHtml += '<polygon class="hl hl-ds-blocked' + (dsAngelWarn ? ' is-warn' : '') + '" points="' + hexPoints(cb.x, cb.y, size - 1.4) + '"><title>' + UI.esc((dsAngelWarn ? '警戒覆盖（v0.37 天使可落入；仅提示）：' : '深降禁入：') + (dsCov[k].name || '敌方') + '「' + (dsCov[k].weapon || '武器') + '」警戒覆盖（射程 ' + dsCov[k].range + ' / 弧 ' + dsCov[k].arc + '°）') + '</title></polygon>';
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
      var acc = ctrl === 'contested' ? '#f6c453' : (ctrl && ctrl !== 'none' ? UI.sideColor(ctrl) : '#f6c453');
      var bxx = c.x + size * 0.55, byy = c.y - size * 0.62;
      var ctrlBase = ctrl === 'contested' ? '争夺中' : (ctrl && ctrl !== 'none' ? UI.sideName(ctrl) + '控制' : '无人控制');
      var ovp = o.vp != null ? o.vp : 1;
      var effVp = (st && st.effectiveVp != null) ? st.effectiveVp : UI.objectiveEffectiveVp(o);
      var ctrlTxt = damaged ? ('受损据点（仍可占领，收益减半）· ' + ctrlBase) : ctrlBase;
      var title = (o.name || '据点') + (damaged ? (' · 受损据点（收益减半）· 有效 VP ' + effVp + ' / 原 ' + ovp + '）') : (' · ' + ovp + ' VP' + (ovp === 0 ? '（不计分，仅作通道/目标）' : ''))) + ' · ' + ctrlTxt + ' · (' + o.x + ',' + o.y + ')';
      objHtml += '<g class="obj' + (damaged ? ' is-damaged' : '') + '">' +
        '<title>' + UI.esc(title) + '</title>' +
        '<polygon class="obj-ring' + (damaged ? ' is-damaged' : '') + '" points="' + hexPoints(c.x, c.y, size * 0.8) + '"/>' +
        (damaged ? '<g class="obj-damaged-mark" transform="translate(' + (c.x - size * 0.62).toFixed(1) + ',' + (c.y - size * 0.52).toFixed(1) + ')"><rect x="-7.5" y="-7" width="15" height="14" rx="3" fill="rgba(60,26,8,.96)" stroke="#f6c453" stroke-width="1.1"/><text x="0" y="0.4" text-anchor="middle" font-size="9" fill="#ffe7b3" font-family="var(--font)">损</text></g>' : '') +
        '<g class="obj-badge" transform="translate(' + bxx.toFixed(1) + ',' + byy.toFixed(1) + ')">' +
          '<rect class="obj-badge-bg" x="-9" y="-9" width="18" height="18" rx="4.5" transform="rotate(45)" fill="' + UI.attr(ctrl && ctrl !== 'contested' && ctrl !== 'none' ? UI.sideBg(ctrl) : 'rgba(34,28,10,.95)') + '" stroke="' + acc + '" stroke-width="1.4"/>' +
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
      if (u.markedBySide && (u.markedUntilRound == null || G.round <= u.markedUntilRound)) badges += '<g class="mark-badge" transform="translate(' + (r * 0.72).toFixed(1) + ',' + (-r * 0.72).toFixed(1) + ')"><circle r="6.6" fill="#3a1808" stroke="#ffb86c" stroke-width="1.1"/><text class="u-badge-text" x="0" y="0.4" fill="#ffe1b0" font-size="8.5">标</text></g>';
      if (u.rangeDebuffUntilRound != null && Number(u.rangeDebuffUntilRound) >= 0 && G.round <= Number(u.rangeDebuffUntilRound) && Number(u.rangeDebuffFactor) < 1) badges += '<g class="jam-badge" transform="translate(' + (-r * 0.72).toFixed(1) + ',' + (r * 0.72).toFixed(1) + ')"><circle r="6.6" fill="#241038" stroke="#c4a2ff" stroke-width="1.1"/><text class="u-badge-text" x="0" y="0.4" fill="#efe4ff" font-size="8.5">扰</text></g>';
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
        if (cfHit > 0) titleTxt += (titleTxt ? '；' : '') + '交叉火力 −' + cfHit + ' 闪避（命中后额外交叉压制 +' + UI.crossfireSuppLayers(G, cfHit) + ' 层；来向 ' + UI.attackDirsHtml(tu) + '）';
        tagHtml += '<g class="hit-tag' + (isLaserHit ? ' is-laser' : '') + (cfHit > 0 ? ' is-cross' : '') + '" transform="translate(' + g.x.toFixed(1) + ',' + ty2.toFixed(1) + ')">' +
          (titleTxt ? '<title>' + UI.esc(titleTxt) + '</title>' : '') +
          '<rect class="ht-bg" x="-23" y="-9.5" width="46" height="19" rx="6" stroke="' + (isLaserHit ? 'rgba(125,211,252,.95)' : cfHit > 0 ? 'rgba(255,196,106,.95)' : chance >= 70 ? 'rgba(134,239,172,.75)' : 'rgba(255,120,144,.7)') + '"/>' +
          '<text class="ht-text" x="0" y="0.6" fill="' + col + '">' + chance + '%</text>' +
          '</g>';
      });
    }

    /* v0.40：原地残骸标记（舰骸留在原地；同战场相邻可推时高亮） */
    var wreckHtml = '';
    (G.pendingWrecks || []).forEach(function (w) {
      if (!w) return;
      if (w.arenaId && w.arenaId !== UI.state.tab) return;
      var adjSelW = false;
      if (d && d.sel && UI.adjacentWrecksOf) { try { adjSelW = UI.adjacentWrecksOf(G, d.sel, 1).some(function (x) { return x && w && x.id === w.id; }); } catch (e) {} }
      var wc = (w.cells && w.cells.length) ? w.cells : [{ x: w.x, y: w.y }];
      wc.forEach(function (c) {
        var cc = centerOf(c.x, c.y); if (!cc || !cc.x) return;
        wreckHtml += '<polygon class="hl hl-wreck' + (adjSelW ? ' is-adj' : '') + '" points="' + UI._hexPoints(cc.x, cc.y, size - 2.5) + '"><title>' + UI.esc((w.name || '舰骸') + (adjSelW ? ' — 与所选天使相邻，可用星陨之手推走' : ' — 需天使同战场相邻 ≤1 格才能推')) + '</title></polygon>';
      });
      var an = centerOf(w.x, w.y);
      if (an && an.x) wreckHtml += '<g class="wreck-tag" transform="translate(' + an.x.toFixed(1) + ',' + (an.y - size * 0.95).toFixed(1) + ')"><rect x="-22" y="-8" width="44" height="16" rx="4"/><text x="0" y="0.5" text-anchor="middle" dominant-baseline="central">舰骸</text></g>';
    });
    var svg = '<svg class="map-svg" xmlns="http://www.w3.org/2000/svg" width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '">' +
      defs +
      '<g class="hex-layer">' + hexHtml + '</g>' +
      '<g class="foot-layer">' + footHtml + '</g>' +
      '<g class="wreck-layer">' + wreckHtml + '</g>' +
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
      hasReserve = !!(d && ((d.canReinforce && UI.state.mode && UI.state.mode.kind === 'reinforce') || (G.reserves && UI.sidesOf(G).some(function (s) { return (G.reserves[s] || []).length; }))));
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
      chips.push('<span class="map-chip ' + cls + '" title="轨道控制权：存活舰船轨道力之和更高的一方掌握，可发动轨道轰炸"><span class="cdot"></span>制轨权：<b>' + UI.esc(who) + '</b>（' + UI.sidesOf(G).map(function (s) { return (oc.power[s] || 0); }).join(' : ') + '）</span>');
    }
    if (G.pendingWrecks && G.pendingWrecks.length) {
      var wInPlaceN = G.pendingWrecks.filter(function (w) { return w && w.inPlace !== false; }).length;
      chips.push('<span class="map-chip wreck" title="v0.40：战舰被毁后残骸留在原地（不再给天使舰骸标记、不再回合末自动坠落）；天使之羽需与残骸同战场相邻（≤1 格）才能用「星陨之手」推走。' + G.pendingWrecks.map(function (w) { return (w.name || '舰骸') + ' @' + (w.arenaId || '?') + '(' + w.x + ',' + w.y + ')'; }).join('；') + '">' + UI.icon('zap') + (wInPlaceN === G.pendingWrecks.length ? '舰骸' : '舰骸') + ' ×<b>' + G.pendingWrecks.length + '</b></span>');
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
      chips.push('<span class="map-chip deep' + ((d.deepFallback && d.deepFallback.length) ? ' is-fallback' : '') + '" title="' + UI.attr(d.deepAngel ? '深降（v0.37 天使之羽）：转场可落入敌方警戒圈；红/斜线格仅提示敌方 overwatch / alwaysOverwatch 武器覆盖（不阻止落点）；增援仍只落安全格（沿用旧限制）' : '深降：仅敌方警戒射程外可落点；红/斜线格为禁入区（敌方 overwatch / alwaysOverwatch 单位武器覆盖）') + '">' + UI.icon('orbit') + (d.deepAngel ? '深降（天使）：可落点 <b>' + safeCount + '</b> · 警戒覆盖 <b>' + blocksN + '</b>（不禁入）' : '深降：安全格 <b>' + safeCount + '</b> · 禁入区 <b>' + blocksN + '</b>') + ((d.deepFallback && d.deepFallback.length) ? ' · 无安全格→回退原入场' : '') + '</span>');
    }
    var mode = UI.state.mode;
    if (mode && mode.kind === 'attack' && d.sel) {
      var w = d.weapons[mode.weaponIndex];
      if (w) chips.push('<span class="map-chip targeting">' + UI.icon('target') + '选择攻击目标：<b>' + UI.esc(w.weapon.name) + '</b>' + (w.laser ? ' · 激光' : '') + (w.weapon.antiAir ? ' · 防空' : '') + (w.weapon.missile ? ' · 导弹' : '') + (w.weapon.recoil ? ' · 后坐力 ' + w.weapon.recoil : '') + (!w.ammo.infinite ? ' · 弹药 ' + w.ammo.left + '/' + w.ammo.max : '') + '</span>');
    } else if (mode && mode.kind === 'ability' && d.currentAbility) {
      var ab = d.currentAbility;
      var isSabChip = !!(d.sabotageMode || (UI.isSabotageAbility && UI.isSabotageAbility(ab)));
      chips.push('<span class="map-chip targeting">' + UI.icon('crosshair') + (ab.effect === 'orbitalLaser' ? '选择锁定目标：<b>' : isSabChip ? '选择据点（' + UI.esc(ab.range || 1) + ' 格内未破坏' + ((ab.range || 1) <= 1 ? '，站到据点或相邻格' : '') + '）：<b>' : (ab.effect === 'teleportShot' || ab.target === 'unit') ? '选择目标：<b>' : (ab.effect === 'salvageTurret' || ab.effect === 'salvageCharge') ? '选择舰骸格（距离 ≤' + UI.esc(ab.range != null ? ab.range : 1) + '）：<b>' : ab.effect === 'deployTurret' ? '选择部署格（距离 ≤' + UI.esc(ab.range != null ? ab.range : 1) + '，空格可含舰骸）：<b>' : '选择落点：<b>') + UI.esc(ab.name) + '</b>' + (d.anyGround ? '（可切换地面战场）' : '') + (isSabChip ? ' · ' + (ab.apCost != null ? ab.apCost : 3) + ' AP / ' + (ab.cpCost || 0) + ' CP · 成功后据点受损（收益减半、仍可占）· +' + (d.sabotageVp != null ? d.sabotageVp : 2) + 'VP · 每据点一次' : '') + (ab.targetDomains && ab.targetDomains.length ? ' · 仅 ' + UI.esc(ab.targetDomains.map(function (dm) { return UI.domainName(dm); }).join('/')) : '') + (ab.damageByDistance && ab.damageByDistance.length ? ' · 伤害 ' + UI.esc(ab.damageByDistance.join('/')) : '') + (ab.affects === 'all' ? ' · 无差别（含友军）' : '') + (ab.friendlyFireWhen ? ' · 特批无差别' : '') + '</span>');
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
    var csCmd = UI.sidesOf(G);
    if (csCmd.indexOf('concord') < 0) {
      return '<div class="cmd-panel" id="command-panel"><div class="cmd-head"><span class="cmd-title">' + UI.icon('layers') + '指挥链</span><span class="cmd-sub">本局无黑棱帝国</span></div><div class="cmd-row is-absent"><span class="cmd-nm">指挥链</span><span class="cmd-st">本局无指挥链（' + UI.esc(UI.sideName(csCmd[0])) + ' vs ' + UI.esc(UI.sideName(csCmd[1])) + '；天堂航空 / 高萌联合体均不设指挥链）</span></div></div>';
    }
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
    if (st.flagshipLost) flags += '<div class="cmd-flag is-warn">' + UI.icon('flag') + '联合体旗舰损失：联合体不设指挥链，旗舰损失不影响命中（Apex 命中惩罚 0，仅状态显示）</div>';
    else if (flagsA.length) flags += '<div class="cmd-flag">' + UI.icon('flag') + '联合体旗舰在线：' + UI.esc(flagsA.map(function (u) { return u.name; }).join('、')) + '；不影响命中（0）</div>';
    else if (flagsE) flags += '<div class="cmd-flag is-warn">联合体旗舰损失：不影响命中（0；联合体不设指挥链）</div>';
    if (st.orbitalDisabled) flags += '<div class="cmd-flag is-warn">' + UI.icon('orbit') + '轨道指挥链中断：帝国轨道技能不可用（轨道轰炸（原轨道齐射） / 轨道激光）</div>';
    var missions = UI.missionList(G).map(function (m) {
      var enc = m.status === 'encounter' || m.intercepted;
      return '<div class="mission-row' + (enc ? ' is-encounter' : '') + '">' + UI.icon('flag') + '<div><b>临时任务 · 护航指挥节点</b> → ' + UI.esc(UI.layerName(m.targetLayer)) + '层 · 剩余 <b>' + (m.remaining != null ? m.remaining : Math.max(0, (m.arrivalRound || 0) - G.round)) + '</b> 轮 · ' + UI.esc(UI.missionStatusText(m)) +
        '<div class="mission-sub">来源：' + UI.esc(UI.layerName(m.sourceLayer)) + '层 · 护送 ' + (m.escorts || 0) + ' 架 · 预计第 ' + (m.arrivalRound || '—') + ' 轮到达' + (enc ? ' · 让临时指挥车活到目标层阶段开始' : '') + '</div></div></div>';
    }).join('');
    return '<div class="cmd-panel" id="command-panel"><div class="cmd-head"><span class="cmd-title">' + UI.icon('layers') + '指挥链</span><span class="cmd-sub">帝国三层节点 · 失去有惩罚 · 联合体旗舰</span></div>' + rows + flags + (missions ? '<div class="mission-list">' + missions + '</div>' : '') + '</div>';
  };
  UI.commandTopbarHtml = function (G) {
    var st = UI.commandInfo(G); if (!st) return '';
    if (UI.sidesOf(G).indexOf('concord') < 0) return '';
    var html = '<div class="cmd-top" title="指挥链：帝国各层指挥节点状态；失去后命中惩罚 / 轨道禁用">' + UI.icon('layers') + '<span>' + ['orbit', 'theater', 'tactical'].map(function (l) { return UI.commandLayerChip(l, st); }).join('') + '</span>';
    if (st.orbitalDisabled) html += '<span class="cmd-top-warn">轨道禁用</span>';
    if (st.flagshipLost) html += '<span class="cmd-top-warn" title="联合体不设指挥链：旗舰损失不影响命中（Apex 0）">旗舰损失 · 不影响命中（0）</span>';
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
        if (UI.isStructure && UI.isStructure(u)) return; // v0.59 热修：建筑设施不列入待命
        if (UI.v72Strict(G) && ((G.activationUid && G.activationUid !== u.uid) || (G.splitHold && G.splitHold.uid === u.uid))) return;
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
    var ownOverdraw = !!(u.overdrawOnLethal || tpl.overdrawOnLethal);
    var ownAimU = (u.abilities || []).indexOf('angel_hunter_aim') >= 0;
    var transportM = null;
    (function () {
      if (u.transportMission && typeof u.transportMission === 'object') { transportM = u.transportMission; return; }
      var scT = null;
      var scAll = (UI.content && UI.content.scenarios) || [];
      if (Array.isArray(scAll)) { for (var siT = 0; siT < scAll.length; siT++) { if (scAll[siT] && scAll[siT].id === G.scenarioId) { scT = scAll[siT]; break; } } }
      else if (scAll) { scT = scAll[G.scenarioId] || null; }
      var msT = (scT && scT.campaign && scT.campaign.missions) || [];
      for (var miT = 0; miT < msT.length; miT++) { var mT = msT[miT]; if (mT && (mT.type === 'transportRun' || mT.type === 'transportMission') && (mT.unit === u.type)) { transportM = mT; break; } }
    })();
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
    var newWreckUI = !!(UI.content && UI.content.abilities && UI.content.abilities.apex_wreck_push && UI.content.abilities.apex_wreck_push.requiresWreckAdjacent);
    var ownWreckAbDef = (UI.content && UI.content.abilities && UI.content.abilities.apex_wreck_push) || {};
    var ownWreckAdjN = (newWreckUI && ownWreckAb) ? (UI.adjacentWrecksOf ? UI.adjacentWrecksOf(G, u, ownWreckAbDef.wreckRange != null ? ownWreckAbDef.wreckRange : 1).length : 0) : 0;
    /* v0.44：跳帮毁舰后的下回合免费星陨之手（本回合有效、0 AP、一次、只推指定舰骸） */
    var freeWreckU = !!(u.freeWreckPushWreckId && u.freeWreckPushUntilRound != null && G.round <= Number(u.freeWreckPushUntilRound));
    var ownSabotAb = (u.abilities || []).indexOf('apex_sabotage') >= 0;
    var isInfU = UI.isInfantry ? UI.isInfantry(u) : false;
    var duelInfU = (UI.duelInfantryOf && G) ? UI.duelInfantryOf(G, u) : null;
    var duelInfilU = (UI.duelInfiltratorOf && G) ? UI.duelInfiltratorOf(G, u) : null;
    var isShipU = UI.isShip ? UI.isShip(u) : false;
    var isFighterU = UI.isFighter ? UI.isFighter(u) : false;
    var isCarrierU = !!(u.carrier || (UI.gUnitDef(u) || {}).carrier);
    var carrierHangarU = Number((u.hangar != null ? u.hangar : (UI.gUnitDef(u) || {}).hangar) || 0);
    var shipKillVPU = Number((u.shipKillVP != null ? u.shipKillVP : ((UI.gUnitDef(u) || {}).shipKillVP || 0)) || 0);
    var owOnlyWsU = (u.weapons || []).filter(function (w) { return w && w.overwatchOnly === true; });
    if (!owOnlyWsU.length) owOnlyWsU = ((UI.gUnitDef(u) || {}).weapons || []).filter(function (w) { return w && w.overwatchOnly === true; });
    var hasOwOnlyU = owOnlyWsU.length > 0;
    var carrierRepairU = Number((u.carrierRepair != null ? u.carrierRepair : (UI.gUnitDef(u) || {}).carrierRepair) || 0);
    var domDescU = '';
    if (domStatsU) { ['ground', 'air', 'space'].forEach(function (dm) { var dsX = domStatsU[dm]; if (!dsX) return; domDescU += (domDescU ? ' · ' : '') + UI.domainName(dm) + ' 闪' + (dsX.evasion != null ? dsX.evasion : (u.evasion || 0)) + '/移' + (dsX.move != null ? dsX.move : (u.move || 0)); }); }
    var isStructU = UI.isStructure ? UI.isStructure(u) : false;
    var isAutoTurretU = u.autoTurret === true;
    var chargeMaxU = Number(u.chargeMax != null ? u.chargeMax : ((UI.gUnitDef(u) || {}).maxCharges || 0)) || 0;
    var chargeNowU = chargeMaxU > 0 ? Math.max(0, Math.min(chargeMaxU, Number(u.charge != null ? u.charge : ((UI.gUnitDef(u) || {}).initialCharges || 0)))) : 0;
    var moveBonusAPU = Number(u.moveBonusAP) || 0;
    var moveBonusEvU = moveBonusAPU > 0 ? Math.max(0, Number(u.moveBonusEvasion != null ? u.moveBonusEvasion : 20) || 0) : 0;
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
    var passThroughWU = (u.weapons || []).filter(function (wM) { return wM.passThrough === true; })[0] || null;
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
    /* v0.30：压制每层 −8 · 交叉额外压制 +2/+3/+4 */
    var supPenaltyU = UI.suppressionPenaltyOf ? UI.suppressionPenaltyOf(G) : 8;
    var cfSuppTextU = UI.crossfireSuppText ? UI.crossfireSuppText(G) : '2/3/4';
    var supNowU = Number(u.suppression) || 0;
    /* v0.14：分域属性 / 广域护盾 / 步兵分散 & 火力下降 */
    var domStatsU = u.domainStats || (UI.gUnitDef(u) || {}).domainStats || null;
    /* v0.30：轨道反应用「实际基础闪避」（地面 55 / 空中 65 / 太空 75），不再写死 25 */
    var evGroundU = (domStatsU && domStatsU.ground && domStatsU.ground.evasion != null) ? Number(domStatsU.ground.evasion) : 55;
    var evAirU = (domStatsU && domStatsU.air && domStatsU.air.evasion != null) ? Number(domStatsU.air.evasion) : 65;
    var evSpaceU = (domStatsU && domStatsU.space && domStatsU.space.evasion != null) ? Number(domStatsU.space.evasion) : 75;
    var moveNowU = UI.unitMoveOf ? UI.unitMoveOf(u) : (Number(u.move) || 0);
    var wideSharedU = !!(u.wideShieldShared != null ? u.wideShieldShared : (UI.gUnitDef(u) || {}).wideShieldShared);
    var wideMaxU = Number(u.wideShieldMax != null ? u.wideShieldMax : (UI.gUnitDef(u) || {}).wideShieldMax) || 0;
    var wideCurU = wideSharedU ? (Number(u.shield) || 0) : (Number(u.wideShield != null ? u.wideShield : wideMaxU) || 0);
    if (wideSharedU) wideMaxU = Number(u.maxShield != null ? u.maxShield : wideMaxU) || wideMaxU;
    var wideRadU = Number(u.wideShieldRadius != null ? u.wideShieldRadius : (UI.gUnitDef(u) || {}).wideShieldRadius) || 0;
    var infCapU = (UI.infantryCapOf && isInfU) ? UI.infantryCapOf(u) : 0;
    var infFactorU = (UI.infantryFireFactor && isInfU) ? UI.infantryFireFactor(u) : 1;
    /* v0.39：纠缠（机器人「纠缠」武器 / 被纠缠状态） */
    var entangleWsU = (u.weapons || []).filter(function (w) { return w.entangle === true; });
    var hasEntangleU = entangleWsU.length > 0;
    var entangledByU = (u.entangledBy || []);
    var entangleBonusU = Number(u.entangleAccuracyBonus != null ? u.entangleAccuracyBonus : ((UI.gUnitDef(u) || {}).entangleAccuracyBonus || 0));
    if (!entangleBonusU && entangledByU.length) {
      var ebU = WG.getUnit(G, entangledByU[0]) || {};
      entangleBonusU = Number(ebU.entangleAccuracyBonus != null ? ebU.entangleAccuracyBonus : ((UI.gUnitDef(ebU) || {}).entangleAccuracyBonus || 20));
    }
    /* v0.41：被标记（apex_mark；高萌攻击 +markedBonus 命中，至 markedUntilRound 结束；重复刷新不叠加） */
    var markedActiveU = !!(u.markedBySide && (u.markedUntilRound == null || G.round <= u.markedUntilRound));
    var markedBonusU = Number(u.markedBonus != null ? u.markedBonus : 10);
    var markedUntilU = u.markedUntilRound;
    /* v0.43：精神干扰（apex_spirit_jam；武器射程 ×factor 向下取整、最低 min；至 rangeDebuffUntilRound 结束；刷新不叠层） */
    var jamActiveU = !!(u.rangeDebuffUntilRound != null && Number(u.rangeDebuffUntilRound) >= 0 && G.round <= Number(u.rangeDebuffUntilRound) && Number(u.rangeDebuffFactor) < 1);
    var jamUntilU = u.rangeDebuffUntilRound;
    var jamFactorU = Number(u.rangeDebuffFactor != null ? u.rangeDebuffFactor : 0.5);
    var jamMinU = Number(u.rangeDebuffMinRange != null ? u.rangeDebuffMinRange : 1);
    /* v0.45：妖灵——噪音威慑（敌方步兵命中 −15）/ 被毁原地变铁壁守卫 */
    var noiseU = u.noiseAura || null;
    var spawnDeathU = u.spawnOnDeath || null;
    var spawnDeathLabelU = u.spawnOnDeathLabel || '铁壁守卫';
    /* v0.20：机器人 / 跳帮状态 / 舰的 Angel 近战累计 */
    var isRobotU = UI.isRobot ? UI.isRobot(u) : false;
    var boardedShipU = u.boardedBy ? WG.getUnit(G, u.boardedBy) : null;
    var myShipU = (u.boarded && u.boardedShipUid) ? WG.getUnit(G, u.boardedShipUid) : null;
    var meleeDmgU = (u.ship && u.meleeDamage) ? Number(u.meleeDamage) : 0;
    var boardThU = (u.ship && UI.boardThreshold) ? UI.boardThreshold(G, u) : 0;
    var domDescU = '';
    if (domStatsU) { ['ground', 'air', 'space'].forEach(function (dm) { var dsX = domStatsU[dm]; if (!dsX) return; domDescU += (domDescU ? ' · ' : '') + UI.domainName(dm) + ' 闪' + (dsX.evasion != null ? dsX.evasion : (u.evasion || 0)) + '/移' + (dsX.move != null ? dsX.move : (u.move || 0)); }); }
    var isDeepU = UI.isDeepStrike ? UI.isDeepStrike(u) : false;
    var isAngelU = (u.type === 'apex_vanguard' || u.templateId === 'apex_vanguard');
    var orbPowerU = Number(u.orbitPower) || 0;
    var hasWreckAb = ownWreckAb;
    var hpCls = hpRatio > 0.5 ? '' : hpRatio > 0.25 ? ' mid' : ' low';
    /* v0.64：天堂铁路状态（锁血 / armorBuffs / 回血 / 固定 / 魅惑 / 冲锋悬赏） */
    var lockBloodDefU = u.lockBlood || (UI.gUnitDef(u) || {}).lockBlood || null;
    var lockBloodOnU = !!u.lockBloodActive || (u.hp === 1 && lockBloodDefU != null && u.lockBloodUsed === true);
    var armorBuffsU = (u.armorBuffs || []).filter(function (b) { return b && (b.untilRound == null || G.round <= b.untilRound); });
    var hpRegenBuffsU = (u.hpRegenBuffs || []).filter(function (b) { return b && (b.untilRound == null || G.round <= b.untilRound); });
    var effArmorU = UI.armorOf ? UI.armorOf(G, u) : (u.armor || 0);
    var rootedU = (u.rootedUntilRound != null && G.round <= u.rootedUntilRound);
    var charmedU = (u.charmedUntilRound != null && G.round <= u.charmedUntilRound) || !!u.charmedBy;
    var bountyU = (u.chargeBountyUntil != null && G.round <= u.chargeBountyUntil);
    var uniqueHeroU = u.unique === true;
    var html = '<div class="unit-card side-' + scls + '">';
    html += '<div class="uc-top">' +
      '<div class="uc-token">' + UI.esc(UI.unitShort(u)) + '</div>' +
      '<div class="uc-id"><div class="uc-name-row"><h2>' + UI.esc(UI.unitDisplayName(u)) + '</h2>' +
        '<span class="chip ' + scls + '">' + UI.esc(UI.sideName(side)) + '</span>' +
        (charmedU ? '<span class="chip gold" title="被魅惑：临时由安妮一方控制；仍显示原阵营名">被魅惑</span>' + ((u.charmedFrom || u.originalSide) ? '<span class="chip">原 ' + UI.esc(UI.sideName(u.charmedFrom || u.originalSide)) + '</span>' : '') : '') +
        (uniqueHeroU ? '<span class="chip gold" title="唯一英雄（unique）：同一对局只能有 1 个">英雄 · 唯一</span>' : '') +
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
    if (ownDeflect) html += '<span class="chip gold" title="刀劈导弹（v0.70）：中心直击 0；每发范围照常独立结算（中心未中也算）；单格目标在中心不吃自身范围、多格按占格；范围单位各自按自己命中率掷">刀劈导弹</span>';
    if (isDesc) html += '<span class="chip gold" title="本轮由太空降下：防空武器可把你当空中目标打（掩体按 0、无视地面视线阻挡）；本轮结束后失效">下降中</span>';
    if (ownReaction) html += '<span class="chip gold" title="轨道反应：轨道伤害结算前按有效闪避向远离中心方向移动（压制/围猎会减少步数）；普通合成人无反应">轨道反应</span>';
    if (ownOverdraw) html += '<span class="chip gold" title="透支保命（v0.71）：任意来源的致命伤害（扣完护盾/护甲后 HP 伤害致死）自动发动：本次身体伤害减半（四舍五入）、下次行动 AP−2、闪避减半 1 回合；每个致命事件各一次，多次累计；仍可能死亡">透支保命 · 任意致命伤害</span>';
    if (crossDirs.length) html += '<span class="chip danger" title="交叉火力：已受 ' + crossDirs.length + ' 次攻击（来向 ' + UI.attr(UI.attackDirsHtml(u)) + '）；再被不同方向攻击时闪避 −8/60°（0/8/16/24）；命中后额外交叉压制 +' + cfSuppTextU + ' 层（不吃压制抗性；v0.30：每层压制命中 −' + supPenaltyU + '%）；结束自己激活后清空">交叉火力 ×' + crossDirs.length + '</span>';
    if (supNowU > 0) html += '<span class="chip danger" title="压制（v0.30）：每层使被压制者命中 −' + supPenaltyU + '%；当前 ' + supNowU + ' 层 → 命中 −' + (supNowU * supPenaltyU) + '%；上限 5 层 → −' + (5 * supPenaltyU) + '%；每轮结束 −1">受压制 ' + supNowU + ' 层 · 命中 −' + (supNowU * supPenaltyU) + '%</span>';
    if (curFormation) html += '<span class="chip" title="当前队形（真实跨格 footprint）">队形 ' + UI.esc(curFormation) + ' · ' + (u.size || 1) + '格</span>';
    if (isCmdNode) html += '<span class="chip gold" title="指挥节点：本层指挥链的核心；该层失去全部节点会触发命中惩罚/轨道禁用">指挥节点</span>';
    if (isFlagship) html += '<span class="chip apex" title="联合体旗舰（v0.47）：联合体不设指挥链；被击沉/损失不影响 Apex 命中（0，仅状态显示）">旗舰 · 不影响命中</span>';
    if (isMissionU) html += '<span class="chip gold" title="临时任务单位：不占据点、不计 VP；任务结束（到达/失败）后清除">临时任务 · 不占点</span>';
    if (cmdPen) html += '<span class="chip danger" title="' + UI.attr((u.side === 'apex' ? '旗舰损失：Apex 全体命中 ' : '指挥链惩罚：本层命中 ') + cmdPen + '（引擎命中率已自动计入）') + '">' + (u.side === 'apex' ? '旗舰损失 ' : '指挥链 ') + cmdPen + ' 命中</span>';
    if (isTurret) html += '<span class="chip gold" title="炮塔自动朝向：移动后自动把朝向转向威胁最高 / 可击杀的可攻击目标（不改变移动经济）">炮塔自动朝向</span>';
    if (isAlwaysOv) html += '<span class="chip gold" title="帝国战舰永远警戒：每轮开始 / 结束激活后自动警戒；一轮一次；近防炮优先且不吃 −10 命中惩罚">永警戒</span>';
    if (hasAlwaysOvWU) html += '<span class="chip gold" title="防空导弹自带永远警戒（v0.29）：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填；速射高炮仍需 1 AP 开警戒">导弹永警戒</span>';
    if (turnPen) html += '<span class="chip danger" title="转向惩罚：本次激活已手动转向 → 之后攻击命中 −15（0 AP，不叠加；攻击后/结束激活清除）">转向 −' + turnPen + ' 命中</span>';
    if (nextApPen) html += '<span class="chip danger" title="透支灵能：下次行动 AP −' + nextApPen + '">透支：下次 AP −' + nextApPen + '</span>';
    if (evDebuff) html += '<span class="chip danger" title="透支灵能：闪避减半至第 ' + u.evasionDebuffUntil + ' 轮">闪避减半</span>';
    if (wreckTok && !newWreckUI) html += '<span class="chip gold" title="舰骸标记（v0.8–v0.39；v0.40 起残骸留在原地、不再发标记）：任意战舰（敌我、可跨层）在 4 格内被击毁时获得；陨星之手消耗 1 枚">舰骸标记 ×' + wreckTok + '</span>';
    if (newWreckUI && ownWreckAb && freeWreckU) html += '<span class="chip gold free-wreck" title="v0.44：跳帮的舰被毁后，天使之羽在下一回合获得一次免费「星陨之手」——本回合有效、0 AP、仅一次、只推指定舰骸（' + UI.esc(String(u.freeWreckPushWreckId)) + '；至第 ' + UI.esc(String(u.freeWreckPushUntilRound)) + ' 轮结束）；用后/过期消失">免费星陨之手（本回合，0 AP）</span>';
    if (newWreckUI && ownWreckAb) html += '<span class="chip ' + (ownWreckAdjN > 0 ? 'gold' : 'danger') + '" title="v0.40：星陨之手需与残骸同战场相邻（占格距离 ≤1）才能推；残骸留在战舰被击毁原地；当前相邻 ' + ownWreckAdjN + ' 具">相邻残骸 ' + ownWreckAdjN + ' · 1 AP</span>';
    if (isDeepU) html += '<span class="chip gold" title="' + (isAngelU ? '深降（v0.37 天使之羽）：转场可落入敌方警戒圈（不再过滤“必须在敌 overwatch/alwaysOverwatch 射程外”）；增援仍只落安全格；红/斜线格仅提示覆盖、不禁入' : '深降：转场 / 增援可落在敌警戒射程外任意合法格；禁入区=敌方 overwatch/alwaysOverwatch 武器覆盖；没有安全格则回退原入场') + '">深降' + (isAngelU ? ' · 可落警戒圈' : '') + '</span>';
    if (isDeepU || orbPowerU > 0) html += '<span class="chip" title="轨道收益：进入轨道时为制轨贡献 ' + orbPowerU + '（orbitPower）">轨道力 ' + orbPowerU + '</span>';
    if (duelInfU) html += '<span class="chip danger" title="同格有敌方步兵：搏杀中 → 有效闪避 ×0.4；该步兵本人攻击你 25% 自伤；其他友军远程（range>1）攻击你命中后 40% 转打该步兵（误伤/误中）；移开或步兵死亡恢复">同格搏杀 · 闪避 ×0.4</span>';
    if (duelInfilU) html += '<span class="chip danger" title="与敌方合成人同格：你（步兵）攻击它 25% 自伤；其他友军远程（range>1）攻击它命中后 40% 转打你（误伤/误中）">同格搏杀 · 敌方合成人</span>';
    if (isDefU) html += '<span class="chip gold" title="轨道防御设施：每回合开始先手自动开火；不主动行动；只打轨道敌方战舰；可被地面单位攻击">轨道防御</span>';
    else if (isAutoTurretU) html += '<span class="chip gold" title="自动炮塔（v0.35 / v0.43）：由工程师布置 / 从舰骸修复；HP ' + u.hp + ' / 甲 ' + (u.armor || 0) + ' / 无盾 / 不动 / AP0；<b>布置后自动处于警戒模式</b>（每回合开始自动回到警戒、不花 AP；警戒射击消耗 overwatch，下一轮开始恢复）；每回合开始自动开火一次（近防炮 射程 8 · 10×5 · 65% · 360° · 可打地/空/太空 · 压制 2）；在舰骸格吃掩体（cover 2，命中 −16）；被毁不产舰骸；不主动行动">自动炮塔 · 自动警戒 · 每回合自动开火' + (u.hp != null ? ' · HP ' + u.hp : '') + '</span>';
    else if (isStructU) html += '<span class="chip" title="建筑 / 设施：不主动行动">建筑设施</span>';
    if (isShipU) html += '<span class="chip gold" title="战舰武器平台：所有武器 0 AP；每门每次激活 1 次；可依次用所有武器打不同目标；移动耗 AP（v0.26；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动）、移动后仍可开火">战舰 · 0AP 武器</span>';
    if (domStatsU) html += '<span class="chip gold" title="' + UI.attr('分域属性（v0.14/v0.21）：' + domDescU + '；卡片数值随当前形态切换') + '">分域闪避/移动</span>';
    if (isCarrierU) html += '<span class="chip gold" title="航空母舰（v0.36）：机库剩 ' + carrierHangarU + ' 台（初始 6）；用技能「放飞空天战机」主动放飞：2 AP / 0 CP / 每回合限 1 次，消耗 1 机库，在航母周围 1~2 格空格生成 1 架空天战机；不再在轨道阶段自动放飞；维修 ' + carrierRepairU + '；航母被毁则未放飞库丢失">航母 · 机库 ' + carrierHangarU + ' · 维修 ' + carrierRepairU + '</span>';
    if (isFighterU) {
      var awayN = u.awayFrom ? Object.keys(u.awayFrom).length : 0;
      html += '<span class="chip gold" title="空天战机（v0.17）：本次移动后比起点更近 → 自身武器命中 +15；本次移动远离的敌方在下次移动前对你 −20 命中；武器较弱，靠交叉火力支援">空天战机' + (awayN ? ' · 远离 ' + awayN + ' 敌 −20' : '') + '</span>';
    }
    if (hasEntangleU) html += '<span class="chip danger" title="纠缠（v0.39）：用「纠缠」命中后目标被本机器人纠缠（entangledBy 记录）；目标主动远离（每一步与机器人锚点距离变大）→ 本机器人立即用「机器人群」高精度警戒射击（命中 +' + entangleBonusU + '、不吃警戒 −10）；每台机器人每回合 1 次；若本体已在警戒，该反应顶替普通警戒、不双重射击；机器人主动移动 / 被毁 / 目标远离后解除；强制位移不触发；不耗 AP、不占激活">纠缠</span>';
    if (noiseU) html += '<span class="chip gold" title="妖灵噪音威慑（v0.45）：半径 ' + (noiseU.radius != null ? noiseU.radius : 3) + ' 内敌方步兵命中 −' + (noiseU.hitPenalty != null ? noiseU.hitPenalty : 15) + '（已计入命中率；不叠层、取最大；对非步兵无效）">噪音威慑 · 半径 ' + (noiseU.radius != null ? noiseU.radius : 3) + ' · 敌方步兵命中 −' + (noiseU.hitPenalty != null ? noiseU.hitPenalty : 15) + '</span>';
    if (spawnDeathU) html += '<span class="chip gold" title="妖灵被毁（v0.45）：原地（被占则就近 1–3 格）变成 ' + UI.esc(spawnDeathLabelU) + '（' + spawnDeathU + '；满状态、地面；不产舰骸）">被毁 → 原地变' + UI.esc(spawnDeathLabelU) + '</span>';
    if (jamActiveU) html += '<span class="chip danger" title="精神干扰（v0.43，apex_spirit_jam）：武器有效射程 ×' + jamFactorU + ' 向下取整、最低 ' + jamMinU + '（范围/间接/对空等仍按有效射程判定；技能、轨道、跳帮、陨星不受影响）；持续到第 ' + jamUntilU + ' 轮结束（本轮 + 下一轮）；重复施放只刷新持续回合、不叠层；无伤；不限制移动/行动">精神干扰 · 武器射程减半（至第 ' + jamUntilU + ' 轮）</span>';
    if (markedActiveU) html += '<span class="chip danger" title="被标记（v0.41，apex_mark）：施放方（高萌联合体）所有单位攻击它时命中 +' + markedBonusU + '（已计入目标列表/预览命中率）；持续到第 ' + markedUntilU + ' 轮结束（本轮 + 下一轮）；重复施放只刷新持续回合、不叠层；无法被标记方攻击时无效果">被标记 · 高萌 +' + markedBonusU + ' 命中（至第 ' + markedUntilU + ' 轮）</span>';
    if (entangledByU.length) html += '<span class="chip danger" title="被纠缠（v0.39）：主动远离纠缠你的机器人会触发其「机器人群」高精度警戒射击（命中 +' + entangleBonusU + '、不吃警戒 −10；每台每回合 1 次）；靠近 / 绕行 / 不移动不触发也不解除；机器人主动移动 / 被毁 / 你远离后解除；后坐力等强制位移不触发">被纠缠 ×' + entangledByU.length + '</span>';
    if (isRobotU) html += '<span class="chip" title="突击机器人（v0.32 / v0.38：步兵单位）：infantry:true / infantryDamageCap 5；v0.38 逐发上限：多段每发单独 min(伤害,5)（总伤可超 5，最多 25 以机器人群 2×5 为例；可灭队）；单发高伤仍 ≤5；受伤后火力因子下降；范围伤害不吃 cap（仍可被范围伤害一次击杀）；robot:true 保留；不产舰骸；HP ' + (u.hp != null ? u.hp : 8) + '/盾0/甲0/闪20/移5/AP2；机器人群 2×5=10">机器人 · 步兵</span>';
    if (isRobotU) html += '<span class="chip danger" title="v0.58 objectiveRobotsCanControl=false：机器人不能控制/争夺目标点（不占点、不参与争点；电脑 AI 也不再派机器人占点）">不能占点</span>';
    if (u.cleared) html += '<span class="chip gold cleared-ship" title="v0.53/v0.56 跳帮清空：本舰已清空并转联合体控制；保留 HP/盾/武器/移动力；每回合 AP 1；不产舰骸；占格若碰到地图边缘即撤离并给额外 VP（按舰种 captureBonusVP）；可 1 AP 全速冲地，或 AP 耗尽后由同战场相邻天使 1 CP/0 AP 用陨星之手砸向地面；帝国击沉/击毁本舰不给 VP">已清空 · 联合体控制（每回合AP1）</span>';
    if (u.boarded || myShipU) html += '<span class="chip danger" title="跳帮中：在「' + ((myShipU && myShipU.name) || '敌舰') + '」内部；不受任何外来攻击/技能/范围伤害、不可选中/不可行动；舰下回合开始直接击毁（或提前被毁立即释放）">跳帮中' + (myShipU ? ' · ' + UI.esc(myShipU.name) : '') + '</span>';
    if (u.boardedBy) html += '<span class="chip danger" title="被跳帮中（v0.20 / v0.40）：该舰已被 Angel 跳帮（boardedBy）；v0.40 起不可再被任何单位选为攻击目标 / 预览 / 合法武器（引擎 _weaponCanHit 已排除，避免多个天使/友军浪费火力）；下回合开始自动毁舰（或舰毁时 Angel 脱出）；可被跳帮的舰不能再次被跳帮">被跳帮 · 不可攻击</span>';
    if (boardedShipU) html += '<span class="chip danger" title="被 Angel 跳帮：Angel 在舰内不可选中；下回合开始时本舰直接击毁；提前被击毁则 Angel 立即脱出；本舰仍可被其他单位攻击">被跳帮 · ' + UI.esc(UI.unitDisplayName(boardedShipU)) + '</span>';
    if (u.ship && !u.cleared) { var hopHpU = Number(u.hp) || 0, hopMaxU = Number(u.maxHp) || 0, hopLostU = Math.max(0, hopMaxU - hopHpU), hopLowU = hopLostU > hopMaxU * (boardThU > 0 ? boardThU : 0.25); html += '<span class="chip ' + (hopLowU ? 'gold' : '') + '" title="v0.56 跳帮门槛：已损失 HP 严格大于最大HP×1/4（即当前剩余 HP 低于最大HP×3/4；例 100 血舰损失 26 即可；不看近战累计）；达标后邻近 Angel 可跳帮 → 清空并转联合体控制">已损失HP ' + hopLostU + ' / ' + hopMaxU + (hopLowU ? ' · 可跳帮' : ' · 未超过1/4') + '</span>'; }
    if (wideMaxU > 0) html += wideSharedU
      ? '<span class="chip gold ws-shared" title="广域护盾（v0.42）：与陆行巡洋舰自身护盾共用同一池（当前 ' + wideCurU + ' / ' + wideMaxU + '；池=LC.shield）；被动 0 AP、半径 ' + wideRadU + ' 格；范围外→内的远程直接攻击整次全吞（不掷命中/不计规避/护甲；最后一击也全吞、不溢出到目标）；武器范围伤害会额外削盾；LC 被毁则失效；不自动回充">广域护盾 · 与自身护盾共用 ' + wideCurU + ' / ' + wideMaxU + ' · 被动 0 AP · 半径 ' + wideRadU + '</span>'
      : '<span class="chip gold" title="广域护盾：范围 ' + wideRadU + ' 格；不随普通护盾混用、不自动回充；LC 被毁则失效；范围外对范围内目标的远程直接攻击由广域护盾全额吸收（不计规避/护甲/命中）">广域护盾 ' + wideCurU + ' / ' + wideMaxU + ' · 半径 ' + wideRadU + '</span>';
    if (isInfU) html += '<span class="chip" title="步兵分散（v0.38 逐发）：非范围直接攻击每发单独 min(每发伤害, ' + infCapU + ')；多枪总伤可超过 ' + infCapU + '（可灭队）；单发高伤仍 ≤' + infCapU + '；范围技能 / 轨道 / 陨星不受；受伤后火力按 0.5+0.5×HP/maxHP 下降">步兵分散 · 每发上限 ' + infCapU + ' · 火力 ' + Math.round(infFactorU * 100) + '%</span>';
    if (moveNowU > 0 && !isStructU) {
      if (isShipU) html += '<span class="chip ' + (freeLeftU > 0 ? 'gold' : '') + '" title="战舰每回合前 ' + shipFreeLimitU + ' 次移动免费（本回合已用 ' + shipFreeUsedU + '；剩余 ' + freeLeftU + '）；之后每次 ' + baseMoveCostU + ' AP">舰 · 免费首移 ' + (freeLeftU > 0 ? '可用（剩 ' + freeLeftU + '）' : '已用') + '</span>';
      html += '<span class="chip ' + (moveCostU === 0 ? 'gold' : '') + '" title="下一次移动实付 AP：' + moveCostU + '（非舰 ' + baseMoveCostU + ' AP；战舰免费次数用完后 ' + baseMoveCostU + ' AP）">下次移动 ' + moveCostU + ' AP</span>';
      if (isMovedU) html += '<span class="chip" title="本回合已移动 ' + moveCountU + ' 次；有 AP 可继续移动；移动后仍有 AP 不会自动结束激活">已移动 ' + moveCountU + ' 次</span>';
      if (d && d.canMove) html += '<span class="chip gold" title="可移动：点击蓝色高亮落点；本次消耗 ' + moveCostU + ' AP；移动后仍有 AP 可继续行动/再移动">可移动（' + moveCostU + ' AP）</span>';
      else html += '<span class="chip danger" title="当前不可移动：' + ((Number(u.ap) || 0) < moveCostU ? 'AP 不足（需 ' + moveCostU + ' AP）' : '无可用移动') + '">不可移动</span>';
    }
    if (passEnemyU) html += '<span class="chip gold" title="穿越敌方单位（v0.27）：可穿过与自身同层的敌方单位所在格；每进入一个含同层敌方的格子，该步移动力 ×' + passMultRuleU + '；不能停在敌方非步兵单位格（仍可钻入 1 个敌方步兵同格）；其他单位照旧不能穿敌">可穿敌 · 穿格 ×' + passMultRuleU + '</span>';
    if (hasMeleeU) html += '<span class="chip ' + (nextMeleeDiscU > 0 ? 'gold' : '') + '" title="近战行动点（v0.27）：斩舰刀斩击基础 ' + meleeBaseU + ' AP；v0.33：近战只打同层（地面近战打不到空中/太空）；成功移动后下一次行动若用近战武器 → 该次 −' + meleeDiscRuleU + ' AP（只作用于下一次行动；其他行动会消耗折扣；再移动可刷新）">' + (nextMeleeDiscU > 0 ? '移动后近战 −' + nextMeleeDiscU + '（下次 ' + Math.max(0, meleeBaseU - nextMeleeDiscU) + ' AP）' : '近战 ' + meleeBaseU + ' AP') + '</span>';
    if (evasionBuffOnU) html += '<span class="chip gold" title="过载机动（v0.28）：闪避 +' + evasionBuffBonusU + '，当前有效闪避 ' + evNow.effective + '%；持续到第 ' + evasionBuffUntilU + ' 轮结束；常规攻击命中被压到 5% 下限；必中 / 激光无掩体 100% 仍 100%">过载机动生效中：闪避 ' + evNow.effective + '（至第 ' + evasionBuffUntilU + ' 轮）</span>';
    if (passThroughWU) html += '<span class="chip gold" title="借过一下（v0.32）：伤害 ' + (Number(passThroughWU.damage) || 6) + ' / ' + (passThroughWU.apCost != null ? passThroughWU.apCost : 1) + ' AP / 必中 / 移动后下一次近战 −1（1→0 AP）/ 攻击后穿过目标到对侧第一个合法格；无合法落点只攻击不穿过；不触发警戒">借过一下 · 穿过目标</span>';
    if (shipKillVPU > 0) html += '<span class="chip gold" title="船击沉 VP（v0.37）：本舰被敌方击沉时，击沉方 +' + shipKillVPU + ' VP；与清层 VP 可叠加；同方 / 自爆 / 无 killer 不给；有 shipKillVP 的舰不再走 commandKill（巡洋舰总 +3，不是 +4）；指挥节点失效 / 轨道禁用 / 连锁 −5 照旧；缴获巡洋舰不设">击沉 +' + shipKillVPU + ' VP</span>';
    if (hasOwOnlyU) html += '<span class="chip gold" title="天谴者（v0.36）：只有近防炮（overwatchOnly）——不能主动开火，只能警戒射击；alwaysOverwatch 每回合自动警戒；靠轨道轰炸 / 轨道激光支援地面">仅警戒 · 不能主动开火</span>';
    if (chargeMaxU > 0) html += '<span class="chip gold" title="工程师充能（v0.35）：布置自动炮塔消耗 1 点；废物利用 +1（封顶上限）；初始 ' + (Number(u.chargeStart != null ? u.chargeStart : ((UI.gUnitDef(u) || {}).initialCharges)) || 0) + ' / 上限 ' + chargeMaxU + '；不继承到其它单位；没有充能不能用需要充能的技能">充能 ' + chargeNowU + ' / ' + chargeMaxU + '</span>';
    if (moveBonusAPU > 0) html += '<span class="chip gold" title="开足马力（v0.35）：剩余 ' + moveBonusAPU + ' 点只能用于移动的额外行动点（优先于普通 AP 扣除；不能攻击 / 技能 / 转向）；期间闪避 +' + moveBonusEvU + '（当前有效闪避 ' + evNow.effective + '%）；额外移动 AP 用完 → 闪避加成结束；激活结束时剩余也清零（不跨回合）">开足马力 · 额外移动 AP ' + moveBonusAPU + ' · 闪避 +' + moveBonusEvU + '</span>';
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
      '<span class="stat" title="' + UI.attr('有效护甲 ' + effArmorU + '（基础 ' + (u.armor || 0) + (armorBuffsU.length ? ' + 技能 ' + (effArmorU - (u.armor || 0)) + '：' + armorBuffsU.map(function (b) { return (b.label || b.id || '护甲') + ' +' + (b.bonus || 0) + ' 至第 ' + b.untilRound + ' 轮'; }).join('、') : '') + '；灵能攻击无视技能护甲、按基础护甲结算）') + '"><span>护甲</span><b>' + effArmorU + (armorBuffsU.length ? '<small>（' + (u.armor || 0) + ' +' + (effArmorU - (u.armor || 0)) + '）</small>' : '') + '</b></span>' +
      '<span class="stat" title="' + UI.attr(evNow.duel ? ('同格有敌方步兵「' + ((duelInfU && duelInfU.name) || '步兵') + '」：搏杀中 → 闪避 ×0.4（' + evNow.baseBeforeDuel + '% → ' + evNow.base + '%' + (evNow.penalty > 0 ? '，再受围猎 −' + evNow.penalty : '') + '）；有效闪避 ' + evNow.effective + '%') : (evNow.penalty > 0 ? '基础闪避 ' + evNow.base + '%；受敌方围猎光环 −' + evNow.penalty + '（' + evNow.sources.map(function (s) { return s.name + ' −' + s.penalty; }).join('、') + '），有效闪避 ' + evNow.effective + '%' : '闪避 ' + evNow.base + '%；命中率结算会用到有效闪避')) + '"><span>闪避</span><b>' + evNow.effective + '%' + (evNow.duel ? '<small> / 搏杀 ×0.4（基础 ' + evNow.baseBeforeDuel + '%）</small>' : (evNow.penalty > 0 ? '<small> / 基础 ' + evNow.base + '%</small>' : '')) + '</b></span>' +
      '<span class="stat" title="' + UI.attr((domStatsU ? '当前形态移动力（分域）：' + UI.domainName(curForm) + ' ' + moveNowU + '；' + domDescU + '；' : '移动力 ') + '；移动 AP：' + moveCostU + '（' + (isShipU ? '战舰免费首移剩 ' + freeLeftU + ' 次；之后每次 ' + baseMoveCostU + ' AP' : '非舰每次 ' + baseMoveCostU + ' AP') + '；本回合已移动 ' + moveCountU + ' 次；有 AP 可多次移动）') + '"><span>移动</span><b>' + (rootedU ? '0<small>（固定）</small>' : moveNowU) + '</b></span>' +
      '<span class="stat" title="' + UI.attr('真实跨格（v0.5）：占 ' + (u.size || 1) + ' 个六角格（footprint）；锚点 (' + u.x + ',' + u.y + ')；一格只能有一个单位') + '"><span>占格</span><b>' + (u.size || 1) + '<small> 格</small></b></span>' +
      '<span class="stat"><span>射界</span><b>' + (facingArcs ? arc + '°' : '360°') + '</b></span>' +
      '<span class="stat"><span>高度</span><b>' + (curForm === 'air' ? (u.altitude || u.airAltitude || 1) : '—') + '</b></span>' +
      '<span class="stat"><span>轨道力</span><b>' + (u.orbitPower || 0) + '</b></span>' +
      '<span class="stat"><span>压制抗性</span><b>' + (u.suppressionResist || 0) + '</b></span>' +
    '</div>';
    // 围猎光环 / 刀劈导弹 / 下降中 / 轨道反应 / 交叉火力 / 指挥链 / 旗舰 / 临时任务（v0.3~v0.6）
    if (ownAura || evNow.penalty > 0 || ownDeflect || isDesc || ownReaction || crossDirs.length || cmdPen || isCmdNode || isFlagship || isMissionU || isTurret || isAlwaysOv || turnPen || nextApPen || evDebuff || wreckTok || ownWreckAb || isDeepU || ownSabotAb || duelInfU || duelInfilU || isInfU || isShipU || isFighterU || isCarrierU || isRobotU || hasEntangleU || entangledByU.length || markedActiveU || jamActiveU || noiseU || spawnDeathU || boardedShipU || myShipU || (u.ship && meleeDmgU > 0) || steadyValU > 0 || angelHuntU > 0 || baneApPenU > 0 || hasMeleeU || passThroughWU || passEnemyU || evasionBuffOnU || chargeMaxU > 0 || moveBonusAPU > 0 || shipKillVPU > 0 || hasOwOnlyU || hasAlwaysOvWU || supNowU > 0 || (u.weapons || []).some(function (w) { return w.angelBane; }) || isDefU || isStructU || moveNoteU || domStatsU || wideMaxU > 0 || lockBloodDefU || lockBloodOnU || armorBuffsU.length || hpRegenBuffsU.length || rootedU || charmedU || bountyU || uniqueHeroU || (G.rings && G.rings.length) || u.knockbackImmune || (UI.gUnitDef(u) || {}).knockbackImmune || u.repairable || (UI.gUnitDef(u) || {}).repairable || u.vehicle || (UI.gUnitDef(u) || {}).vehicle || ownOverdraw || ownAimU || transportM || (G.rules && G.rules.spaceBlocking === true)) {
      html += '<div class="trait-box">';
      if (u.knockbackImmune || (UI.gUnitDef(u) || {}).knockbackImmune) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>免疫击退（v0.69）</b>：不会被重盾冲撞等击退效果推动（击退结算日志显示“免疫击退”）；仍可被正常攻击 / 伤害。</span></div>';
      if (u.repairable || (UI.gUnitDef(u) || {}).repairable) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('plus') + '</span><span><b>可抢修（v0.69）</b>：工程师「战地抢修」可修复本单位（恢复 8 HP / 6 护盾；HP 或护盾未满时有效）。</span></div>';
      if (u.vehicle || (UI.gUnitDef(u) || {}).vehicle) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>空中载具（v0.69，vehicle）</b>：可被工程师「战地抢修」修复（恢复 8 HP / 6 护盾）；不能修舰船 / 建筑 / 其他步兵。</span></div>';
      if (uniqueHeroU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>英雄 · 唯一（unique，v0.64）</b>：安妮是<b>唯一英雄</b>——同一对局中只能存在 1 个；被击毁后不会再次出现（无预备队/增援复制）；不占点，但可被魅惑改控。HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + effArmorU + ' / 闪 ' + (u.evasion || 0) + ' / 移 ' + (rootedU ? 0 : moveNowU) + ' / AP ' + u.ap + '</span></div>';
      if (lockBloodDefU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>锁血（被动，v0.64）</b>：铁道兵首次受到致命伤后 <b>HP 永久锁定为 1</b>、不会死亡；触发后武器变为 <b>每发 1 伤 / 射程 3</b>（<code>lockBloodActive=true</code>）；仍吃压制/魅惑等状态，但不会死。' + (lockBloodOnU ? '<b>锁血已触发 · HP 锁定 1 · 每发 1 伤 / 射程 3</b>' : '当前未触发（HP ' + u.hp + ' / ' + u.maxHp + '）') + '</span></div>';
      if (armorBuffsU.length) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>护甲增益（v0.64）</b>：' + (armorBuffsU.filter(function (b) { return (b.id === 'umbrella' || b.label === '35号'); }).length ? '<b>高防 +' + armorBuffsU.filter(function (b) { return (b.id === 'umbrella' || b.label === '35号'); }).reduce(function (a, b) { return a + (Number(b.bonus) || 0); }, 0) + '</b>（35号）· ' : '') + '有效护甲 <b>' + effArmorU + '</b>（基础 ' + (u.armor || 0) + (armorBuffsU.length ? ' + ' + armorBuffsU.map(function (b) { return (b.label || b.id || '护甲') + ' +' + (b.bonus || 0) + '（至第 ' + b.untilRound + ' 轮）'; }).join(' + ') : '') + '）；灵能攻击（天使之羽 / 拟造圣骑全部攻击、星火术）<b>无视技能护甲</b>，按基础 ' + (u.armor || 0) + ' 结算。</span></div>';
      if (hpRegenBuffsU.length) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('plus') + '</span><span><b>持续回血（v0.64，35号）</b>：高防状态下每轮结束恢复 HP：' + hpRegenBuffsU.map(function (b) { return '<b>回血 +' + (b.regen != null ? b.regen : (b.amount != null ? b.amount : b.hpRegen != null ? b.hpRegen : 6)) + '</b>（至第 ' + b.untilRound + ' 轮）'; }).join('、') + '。</span></div>';
      if (rootedU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>固定（v0.64，52号）</b>：安妮固定在原地至<b>第 ' + u.rootedUntilRound + ' 轮结束</b>，移动力 <b>0</b>（移动被拒绝）；移动面板显示 0/固定。</span></div>';
      if (charmedU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('users') + '</span><span><b>被魅惑（v0.64，52号）</b>：' + (u.charmedBy ? '来自「' + UI.esc(UI.unitDisplayName(WG.getUnit(G, u.charmedBy) || { name: u.charmedBy })) + '」' : '来自安妮') + '，至<b>第 ' + (u.charmedUntilRound != null ? u.charmedUntilRound : '?') + ' 轮结束</b>归还；当前由安妮一方控制（当轮已结束行动；下一轮可操作）；原阵营：<b>' + UI.esc(UI.sideName(u.charmedFrom || u.originalSide || '—')) + '</b>。</span></div>';
      if (bountyU || u.chargeBountyUntil != null) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>冲锋悬赏（v0.64，52号被反制）</b>：至<b>第 ' + (u.chargeBountyUntil != null ? u.chargeBountyUntil : '?') + ' 轮结束</b>，敌方步兵从抵近射击范围外冲入范围得 <b>+1 VP</b>、达到相邻格（从 >1 格到 ≤1 格）再 <b>+1 VP</b>；每个步兵每次 52 号各项至多 1 次，VP 给冲锋步兵一方。</span></div>';
      if (G.rings && G.rings.length) {
        var ringMine = G.rings.filter(function (r) { return r && r.ownerUid === u.uid; });
        if (ringMine.length) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>8号环轨（v0.64）</b>：半径 <b>' + (ringMine[0].radius != null ? ringMine[0].radius : 4) + '</b> 格、每格 <b>' + (ringMine[0].damage != null ? ringMine[0].damage : 8) + '</b> 伤（敌我皆伤），持续至<b>第 ' + ringMine[0].untilRound + ' 轮结束</b>；地图上紫色环高亮，所有单位进入/施放时碰到环轨即受 8 伤。</span></div>';
      }
      if (isRobotU) { var rwU = (u.weapons || [])[0] || {}; html += '<div class="trait-line"><span class="t-ic">' + UI.icon('users') + '</span><span><b>突击机器人 · 步兵（v0.32）</b>：Apex 陆军（<code>robot:true</code> 保留）；<b>现在是步兵单位</b>（<code>infantry:true</code> / <code>infantryDamageCap:5</code>）：<b>v0.38 逐发上限</b>——非范围直击的<b>每一发单独 min(每发伤害, 5)</b>（多段每发独立；机器人群 2×5 → 每发 2、最多 10，可超旧总上限 5、可灭队；单发高伤仍 ≤5）；受伤后火力因子 <code>0.5+0.5×HP/maxHP</code> 下降；受同格 / 钻入等步兵规则；<b>范围伤害不吃步兵 cap</b>（仍可被普通攻击的范围伤害一次击杀）；HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / 闪 ' + (u.evasion || 0) + ' / 移 ' + moveNowU + ' / AP 2；机器人群 ' + (rwU.damage || 2) + '×' + (UI.shotsOf ? UI.shotsOf(rwU) : (rwU.shots || 5)) + '=' + ((rwU.damage || 2) * (UI.shotsOf ? UI.shotsOf(rwU) : (rwU.shots || 5))) + '、r' + (rwU.range || 8) + '、' + (rwU.accuracy || 60) + '%、压制 ' + (rwU.suppression || 2) + '、AP1；无技能；不产舰骸；无 infiltrator/ship；可被同格/范围/近战；用于<b>交叉火力、压制、堵路/挡圣骑</b>，代替合成人清杂。</span></div>'; }
      if (hasEntangleU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>纠缠（v0.39）</b>：武器「纠缠」= 1 伤 × 5 枪 / 80% / 近战 / 压制 0 / 仅同层相邻地面；<b>命中后目标被本机器人纠缠</b>。目标<b>主动远离</b>（每步与机器人锚点距离变大）→ 本机器人立即用「机器人群」做一次<b>高精度警戒射击</b>：命中 <b>+' + entangleBonusU + '</b>（60→80）、<b>不吃警戒 −10</b>；<b>每台机器人每回合 1 次</b>；若本体已在警戒，这次反应<b>顶替普通警戒、不双重射击</b>；<b>机器人主动移动 / 被毁 / 目标远离（无论是否开出这一枪）→ 解除</b>；目标靠近 / 绕行 / 不移动不触发、不解除；强制位移（后坐力 / 陨星 / 传送）不触发；反应不耗 AP、不占激活、不置 weaponUsed；缠结不跨回合自动清（上限按回合 1 次）。</span></div>';
if (noiseU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>噪音威慑（v0.45，妖灵）</b>：旋翼噪音威慑半径 <b>' + (noiseU.radius != null ? noiseU.radius : 3) + '</b> 格内的<b>敌方步兵</b>，其攻击命中 <b>−' + (noiseU.hitPenalty != null ? noiseU.hitPenalty : 15) + '</b>（已计入目标列表 / 预览命中率；不叠层，取最大；对非步兵无效；妖灵被毁后噪音消失）。</span></div>';
if (spawnDeathU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被毁 → 原地变' + UI.esc(spawnDeathLabelU) + '（v0.45，妖灵）</b>：妖灵被击毁时<b>原地变成 ' + UI.esc(spawnDeathLabelU) + '</b>（<code>' + spawnDeathU + '</code>；满状态、地面；占位则就近 1–3 格；<b>不产舰骸</b>）；驾驶合成人幸存弹射；日志前缀【妖灵】。</span></div>';
if (jamActiveU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>精神干扰（v0.43，apex_spirit_jam）</b>：天使之羽的灵能干扰了本单位（<code>rangeDebuffUntilRound=' + UI.esc(String(jamUntilU)) + '</code> / <code>rangeDebuffFactor=' + jamFactorU + '</code> / <code>rangeDebuffMinRange=' + jamMinU + '</code>）。<b>武器有效射程 ×' + jamFactorU + ' 向下取整、最低 ' + jamMinU + '</b>（例如射程 10 → 5；范围 / 间接 / 防空等所有武器均按有效射程；目标列表 / 预览 / 射程显示同步）；<b>持续到第 ' + jamUntilU + ' 轮结束</b>（当前第 ' + G.round + ' 轮；本轮 + 下一轮）；<b>重复施放只刷新持续回合、不叠层</b>；<b>不影响技能 / 轨道 / 跳帮 / 陨星</b>；<b>无伤</b>、不限制移动 / 行动；过期后恢复原射程。</span></div>';
if (markedActiveU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被标记（v0.41，apex_mark）</b>：侦察机器人标记了本单位（<code>markedBySide=' + UI.esc(u.markedBySide) + '</code> / <code>markedUntilRound=' + UI.esc(String(markedUntilU)) + '</code> / <code>markedBonus=' + markedBonusU + '</code>）。<b>高萌联合体所有单位攻击你时命中 +' + markedBonusU + '</b>（已计入目标列表 / 预览命中率）；持续到<b>第 ' + markedUntilU + ' 轮结束</b>（当前第 ' + G.round + ' 轮；本轮 + 下一轮）；重复施放只刷新持续回合、<b>不叠层</b>；不造成伤害；被标记后不会限制移动/行动。</span></div>';
if (entangledByU.length) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被纠缠（v0.39）</b>：本单位正被 <b>' + entangledByU.length + '</b> 台机器人纠缠（' + UI.esc(entangledByU.map(function (uid) { var ru = WG.getUnit(G, uid); return (ru && ru.name) || ('#' + uid); }).join('、')) + '）。你<b>主动远离</b>其中任一台（每步与该机器人锚点距离变大）→ 它立即用「机器人群」做一次<b>高精度警戒射击</b>（命中 +' + entangleBonusU + '、不吃警戒 −10；每台每回合 1 次；若它在警戒则顶替普通警戒、不双重），随后该机器人对你的纠缠解除；靠近 / 绕行 / 不移动不触发；机器人主动移动 / 被毁 / 你远离后解除；后坐力等强制位移不触发。</span></div>';
if (u.boarded || myShipU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>跳帮中（v0.20）</b>：在「' + UI.esc((myShipU && myShipU.name) || '敌舰') + '」内部；不受任何外来攻击/技能/范围伤害、不可选中、不可行动；<b>下回合开始</b>时该舰直接击毁、你在该舰位置重新出现（存活）；若该舰提前被击毁，你立即脱出（不被陪葬）；跳帮消耗 2 AP 并结束本次激活。</span></div>';
      if (u.boardedBy) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被跳帮（v0.20 / v0.40）</b>：本舰已被 Angel 跳帮（<code>boardedBy</code>）；<b>不可再被任何单位选为攻击目标 / 预览 / 合法武器</b>（包括其他天使与友军；引擎 <code>_weaponCanHit</code> 排除，避免浪费火力）；其他舰不受影响；下回合开始时本舰直接击毁（Angel 脱出），若本舰提前被毁 Angel 立即脱出。</span></div>';
    if (boardedShipU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被跳帮（v0.20）</b>：' + UI.esc(UI.unitDisplayName(boardedShipU)) + ' 在舰内（不可选中、不受外来攻击）；<b>下回合开始时本舰直接击毁</b>，Angel 在本舰位置出现；若本舰提前被击毁，Angel 立即脱出；本舰仍可被其他单位攻击/技能/范围伤害；每舰只可被跳一次。</span></div>';
      if (u.cleared) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>已清空 · 联合体控制（v0.53 / v0.56）</b>：本舰已被跳帮清空并转归联合体；保留 HP/盾/武器/移动力；<b>每回合 AP 1</b>；<b>不产舰骸</b>；占格若碰到地图边缘即<b>撤离</b>并给额外 VP（<code>captureBonusVP</code> ' + (u.captureBonusVP != null ? u.captureBonusVP : 0) + '）；也可用 <b>1 AP</b> 发动「全速冲地」，或在 AP 耗尽后由同战场 1 格内的天使（已结束激活也可以）花 <b>1 CP</b>、<b>0 AP</b> 用「陨星之手（清空舰）」砸向地面；<b>帝国击沉/击毁本舰不给 VP</b>；旧「下回合直接击毁 / 免费星陨」不再适用。</span></div>';
      if (u.ship && !u.cleared) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>跳帮门槛（v0.56）</b>：当前剩余 HP <b>' + (u.hp || 0) + ' / ' + (u.maxHp || 0) + '</b>；<b>已损失 HP ' + Math.max(0, (u.maxHp || 0) - (u.hp || 0)) + ' / ' + (u.maxHp || 0) + '</b>；<b>已损失 HP 严格大于最大HP×1/4（' + boardThU + '）</b>时可被邻近（≤1 格）的 Angel「跳帮」（等价于当前剩余 HP 低于最大HP×3/4；不再看 Angel 近战累计）；跳帮 2 AP/0 CP/射程 1；每舰一次；成功后本舰清空并转联合体控制（每回合 AP1；不毁不产舰骸）；立刻按击沉给 VP；占格贴边即撤离并额外 VP。</span></div>';
      if (isAutoTurretU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>自动炮塔（v0.34 / v0.35）</b>：由工程师「布置自动炮塔」放置（或从舰骸中修复）的战舰近防炮；<b>HP ' + u.hp + '</b>（v0.35：12→20）、<b>在舰骸格吃掩体</b>（舰骸 cover 2 → 命中 −16；普通地形无掩体，其它地形按自身 cover；「布置」不改地形 / 不清除舰骸）；<b>结构/建筑，不主动行动</b>（AP 0 / 移 0 / 不在可操作单位列表；玩家不能让它移动或攻击）。<b>v0.43：布置后自动处于警戒模式</b>（<code>overwatch=true</code>，不花 AP；每回合开始自动回到警戒；警戒射击消耗 overwatch，下一轮开始恢复；自动开火保留、仍不主动行动）。<b>每回合开始自动开火一次</b>（在轨道防御设施之后，第一回合开始即开火）：在同一战场内选射程 8 内<b>最近的敌人</b>（同距取总耐久低、再 uid 小；近防炮可打地面 / 空中 / 太空，高度 ≤3，受视线 / 领域规则限制），<b>5 段 × 每段 10 伤</b>、命中 <b>65%</b>、<b>360°</b>、<b>压制 2</b>、CIWS（不耗 AP / 不耗弹药；每段独立掷命中）；日志前缀【自动炮塔】；被击毁后不再射击，且<b>不产舰骸</b>；可被攻击 / 摧毁（HP ' + u.hp + ' / 甲 ' + (u.armor || 0) + ' / 无盾 / 闪 ' + (u.evasion || 0) + '% / 占 1 格）。</span></div>';
      if (isDefU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>轨道防御设施（v0.13）</b>：<b>不主动行动</b>（AP 0 / 移 0）；<b>每回合开始时先手自动开火 1 次</b>（先于所有单位；不耗 AP；无舰不开火）；只打轨道上的敌方<b>战舰</b>（<code>ship</code>；Angel / 战机不是战舰）；目标优先旗舰（缴获巡洋舰）→ orbitPower → HP；轨道防御炮 24/70、射程 99、仅 space、跨战场、ignoreCover、压制 2；可被地面单位攻击（HP 40 / 甲 4 / 闪 0），被毁后不再射击；不占指挥节点、不产残骸。</span></div>';
      if (isShipU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>战舰武器平台（v0.13）</b>：所有武器 <b>0 AP</b>（每门每次激活可开火 1 次；可依次用所有武器打不同目标）；<b>移动耗 AP（v0.26）</b>：每回合前 ' + shipFreeLimitU + ' 次免费（本回合已用 ' + shipFreeUsedU + ' / 剩余 ' + freeLeftU + '），之后每次 ' + baseMoveCostU + ' AP；有 AP 可多次移动；移动后仍可用剩余 AP 开火；AP 仍用于技能（战舰无技能）；alwaysOverwatch 保留。</span></div>';
      if (isCarrierU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>航空母舰（v0.21 / v0.36）</b>：HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / 移 ' + moveNowU + ' / AP ' + (u.ap != null ? u.ap : 3) + ' / 轨道力 ' + (u.orbitPower || 0) + '；<b>机库 ' + carrierHangarU + '</b>（当前剩余；初始 6 台）——<b>v0.36：不再自动放飞</b>；改用技能「<b>放飞空天战机</b>」（2 AP / 0 CP / 每回合限 1 次 / 消耗 1 机库）：在航母周围 <b>1~2 格</b>合法空格生成 1 架空天战机（优先相邻；新机本回合可行动；AP3 放飞后余 1 AP 可移动 1 次）；机库 0 / 周围无空位 / 本轮已用 1 次 / AP 不足 → 不可用并显示原因；<b>维修 ' + carrierRepairU + '</b>——轨道阶段开始时航母 3 格内己方太空战机各回复 ' + carrierRepairU + ' HP（不超过上限；航母本身不修；只修战机；维修循环保留）；航母被毁：已放飞战机仍在、未放飞机库丢失；武器：仅近防炮 10×6（无主炮、无导弹）；战机 orbitPower 0。</span></div>';
      if (isFighterU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>空天战机（v0.17）</b>：本次移动后若比起点更接近某目标 → 对它的武器命中 <b>+15</b>（仅自身武器）；本次移动后比起点更远离的敌方单位，在你下次移动前对你 <b>−20 命中</b>（<code>awayFrom</code>；当前 ' + (u.awayFrom ? Object.keys(u.awayFrom).length : 0) + ' 个）；武器较弱，主要靠<b>交叉火力支援</b>；移动耗 AP（非舰 1 AP；有 AP 可多次移动；本回合首次移动后 steadyAim 失效）。</span></div>';
      if (isFighterU && u.awayFrom && Object.keys(u.awayFrom).length) {
        var awayNames = [];
        Object.keys(u.awayFrom).forEach(function (uidA) { var au = WG.getUnit(G, uidA); if (au) awayNames.push(au.name); });
        html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>被远离（−20 命中）</b>：' + UI.esc(awayNames.join('、') || '敌军') + ' 本次移动远离了你 → 在你下次移动前，它们攻击你命中 <b>−20</b>。</span></div>';
      }
      if (moveNoteU && !isStructU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>移动（v0.26）</b>：非舰每次移动耗 <b>' + baseMoveCostU + ' AP</b>；战舰每回合首次移动免费（本回合已用 ' + shipFreeUsedU + ' / ' + shipFreeLimitU + '，剩余 <b>' + freeLeftU + '</b> 次），之后每次 ' + baseMoveCostU + ' AP；<b>有 AP 可多次移动</b>（本回合已移动 ' + moveCountU + ' 次）；下一次移动实付 <b>' + moveCostU + ' AP</b>；<b>移动后若还有 AP 不会自动结束激活</b>；AP 不足且无免费舰移时不可移动；AP 用尽且无免费舰移会自动结束。' + (passEnemyU ? '<b>可穿敌（v0.27）</b>：可穿过同层敌方单位所在格，进入敌占格该步移动力 ×<b>' + passMultRuleU + '</b>（不能停在敌方非步兵单位格）。' : '') + '</span></div>';
      if (hasMeleeU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('sword') + '</span><span><b>近战与行动点（v0.27）</b>：AP 上限 <b>' + apMax + '</b>（天使之羽 v0.27 为 4）；「' + UI.esc(meleeWU.name || '斩舰刀斩击') + '」基础 <b>' + meleeBaseU + ' AP</b>（必中 / 对舰无视盾 / 无限）；<b>移动后下一次近战 −' + meleeDiscRuleU + '</b>：<b>成功移动后下一次行动</b>若用带 <code>melee:true</code> 的武器攻击 → 该次行动点 <b>−' + meleeDiscRuleU + '</b>（' + meleeBaseU + '→' + Math.max(0, meleeBaseU - meleeDiscRuleU) + '）；只作用于下一次行动：远程 / 技能 / 转向 / 警戒 / 转场会消耗折扣，再移动会刷新；当前' + (nextMeleeDiscU > 0 ? '<b>有折扣（下次近战 ' + Math.max(0, meleeBaseU - nextMeleeDiscU) + ' AP）</b>' : '无折扣') + '。机动穿插：AP ' + apMax + ' 时可「移动（1 AP）→ 近战（' + Math.max(0, meleeBaseU - meleeDiscRuleU) + ' AP）」连做两次；原地近战每次 ' + meleeBaseU + ' AP（鼓励穿插，不站桩）；<b>v0.33：近战只打同层</b>——地面近战打不到空中 / 太空；空中 / 太空近战也打不到地面 / 另一层；同层照旧；远程跨层不变。</span></div>';
      if (passEnemyU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>穿越敌方单位（v0.27）</b>：寻路 / 可达格允许穿过<b>与自身同层</b>的敌方单位所在格；<b>每进入一个含同层敌方的格子，该步移动力 ×' + passMultRuleU + '</b>（地面按地形成本 ×' + passMultRuleU + '，空 / 太每格 1→' + passMultRuleU + '）；<b>不能停在</b>敌方非步兵单位格（仍可钻入恰好 1 个敌方步兵同格）；每次移动仍 1 AP；警戒按路径逐格触发照旧；其他单位不受影响（照旧不能穿敌）。</span></div>';
      if (evasionBuffOnU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>过载机动生效中（v0.28）</b>：闪避 <b>+' + evasionBuffBonusU + '</b>（基础 ' + evNow.rawBase + '% → 有效 <b>' + evNow.effective + '%</b>）；<b>至第 ' + evasionBuffUntilU + ' 轮结束</b>（施放当轮余下 + 下一轮整轮）；生效中不能重复施放；常规攻击命中被压到 <b>5% 下限</b>，必中 / 激光打无掩体 <b>100%</b> 不变。</span></div>';
      if (angelHuntU > 0) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>圣印（v0.26）</b>：被圣骑「圣裁」命中 → 下次激活开始时 AP 降低 <b>' + angelHuntU + '</b>（同轮最多累计 −2；扣完清零）；<b>下次 AP 预估：基础 ' + apMax + ' − ' + angelHuntU + ' = ' + Math.max(0, apMax - angelHuntU) + '</b>；命中你的圣骑武器带 <code>angelBane.apPenalty</code>。</span></div>';
      if (steadyValU > 0) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>稳态射击（steadyAim，v0.26）</b>：本回合<b>未移动</b> → 命中 <b>+' + steadyValU + '</b>（当前' + (steadyOnU ? '生效' : '已失效') + '；已计入目标命中率/预览）；本回合一旦移动（任意一次，含免费舰移）即失效。</span></div>';
      if ((u.weapons || []).some(function (w) { return w.angelBane; })) { var baneWU = (u.weapons || []).filter(function (w) { return w.angelBane; })[0] || {}; var baneMultU = baneWU.angelBane && baneWU.angelBane.nonAngelMult != null ? baneWU.angelBane.nonAngelMult : null; var baneIgnU = (u.weapons || []).some(function (w) { return w.angelBane && w.ignoreInfantryCap; }); html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>圣裁（angelBane，v0.57）</b>：对<b>天使之羽</b>命中 <b>+' + (baneWU.angelBane && baneWU.angelBane.accuracyBonus != null ? baneWU.angelBane.accuracyBonus : 20) + '</b>；' + (baneMultU != null && Number(baneMultU) < 1 ? '对<b>非天使</b>目标伤害 <b>×' + baneMultU + '</b>（' : '对<b>非天使</b>目标<b>不减伤</b>（v0.57：已移除 ×0.25）；') + (baneMultU != null && Number(baneMultU) < 1 ? '命中 +20 仅对天使；' : '命中 +20 仅对天使（' + (baneWU.angelBane && baneWU.angelBane.apPenalty ? '圣印 AP−' + baneWU.angelBane.apPenalty + ' ' : '') + '仅对天使）；') + (baneIgnU ? '<b>无视步兵/机器人单次上限</b>（20 点全额打下去）；' : '') + '<b>圣印</b>：命中天使 → 其下次激活 AP−' + (baneApPenU || 1) + '（同轮最多累计 −2；下次激活开始时扣 AP 并清零；日志【圣印】）。</span></div>'; }
      if (domStatsU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('layers') + '</span><span><b>分域属性（v0.14/v0.21）</b>：' + UI.esc(domDescU) + '；当前形态：闪 <b>' + evNow.base + '%</b> / 移 <b>' + moveNowU + '</b>（切换形态即切换；HP ' + u.hp + ' / 盾 ' + (u.shield || 0) + ' / 甲 ' + (u.armor || 0) + ' / AP ' + apMax + ' 不变）；命中率与可达格都按当前形态。</span></div>';
      if (wideMaxU > 0) html += wideSharedU
      ? '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>广域护盾（v0.42，共享池）</b>：与陆行巡洋舰<b>自身护盾共用同一个池</b>——<b>' + wideCurU + ' / ' + wideMaxU + '</b>（<code>wideShieldShared</code>；池 = <code>LC.shield</code>；<b>被动 0 AP</b>；半径 <b>' + wideRadU + '</b> 格；不自动回充；LC 被毁则失效；自身盾与广域显示同步）。敌方从半径外对半径内（含 LC）目标发动 range&gt;1 的<b>直接攻击</b>（含多段 / 导弹；不含近战）→ <b>整次全吞</b>：不掷命中、不计规避 / 护甲，扣本池；<b>最后一击也全吞</b>（池不足时整次由护盾承担，护盾归零、<b>不溢出到目标</b>）；池 0 后正常结算。<b>武器范围伤害</b>（目标锚点半径 <code>splashRadius</code>）与保护范围（LC 占格半径 ' + wideRadU + '）重叠 <b>N</b> 格 → 护盾<b>额外吃 基础 splash × (1 + 25% × N)</b>（首格起算；N=0 不触发；最后一击 floor 0、不溢出；范围内单位仍照常吃范围伤害）；<b>仅实际发生范围结算时</b>才削盾（若直攻被整次全吞 → 无范围、不削盾）；<b>空中溅射 / 轨道 / 陨星不算</b>。</span></div>'
      : '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>广域护盾（v0.14）</b>：<b>' + wideCurU + ' / ' + wideMaxU + '</b>，半径 <b>' + wideRadU + '</b> 格；与普通护盾（' + (u.shield || 0) + ' / ' + (u.maxShield || 0) + '）分开、<b>不自动回充</b>；LC 被毁则失效。敌方从半径外对范围内（含 LC）目标发动 range&gt;1 的直接攻击（含多段 / 导弹；不含近战 / 范围技能 / 轨道 / 陨星）→ <b>不掷命中、不计规避 / 护甲</b>，直接按全额伤害（damage × shots）扣广域护盾；护盾 0 后正常结算；攻击者在半径内或目标在半径外 → 正常闪避 / 护甲。</span></div>';
      if (isInfU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('users') + '</span><span><b>步兵分散 / 火力下降（v0.14 / v0.38）</b>：非范围直接攻击（多段 / 导弹 / 近战 / 单发）<b>v0.38 起逐发单独封顶</b>——每一发 <b>min(每发伤害, ' + infCapU + ')</b>，多枪总伤<b>可超过 ' + infCapU + '</b>（可灭队；例：5 枪 × 6 伤打 cap 12 步兵，每发 6、总最高 30）；<b>单发高伤仍 ≤' + infCapU + '</b>（主炮 35 → 12）；范围技能 / 轨道 / 陨星不吃 cap；受伤后火力 ×(0.5 + 0.5 × HP / maxHP)（当前 HP ' + u.hp + ' / ' + u.maxHp + ' → <b>火力 ' + Math.round(infFactorU * 100) + '%</b>；每段 floor(伤害 × 系数) 至少 1；满血 100%、半血 75%、残血 50%；命中 / 精度不变）。</span></div>';
      if (ownSabotAb) {
        var sabAbU = (G && G.content && G.content.abilities && G.content.abilities.apex_sabotage) || UI.content.abilities.apex_sabotage || {};
        var sabRpU = (sabAbU.range != null ? sabAbU.range : 1), sabApU = (sabAbU.apCost != null ? sabAbU.apCost : 3);
        html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>断点破坏</b>：<b>' + sabApU + ' AP / 0 CP</b>、射程 <b>' + sabRpU + '</b>' + (sabRpU <= 1 ? '（须站到据点格或相邻格）' : '') + '；当前战场内一个未破坏据点 → 该据点 <b>受损</b>（收益减半：effectiveVp = max(1, ceil(vp/2))；<b>仍可占领</b>、仍按有效 VP 结算；地图/面板显示「受损」），Apex 立即 <b>+' + (UI.vpRules ? UI.vpRules(G).sabotage : 2) + ' VP</b>；每据点只能破坏一次；仅天使之羽拥有。</span></div>';
      }
      if (duelInfU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>同格搏杀（闪避 ×0.4）</b>：与敌方步兵「' + UI.esc(duelInfU.name || '步兵') + '」同格；有效闪避 ' + evNow.baseBeforeDuel + '% → <b>' + evNow.base + '%</b>（×0.4 向下取整；移开 / 步兵死亡恢复）。该步兵<b>本人</b>攻击你：<b>25% 自伤</b>（自身承受本次总伤×0.5、攻击不命中你）；其他友军<b>远程（range&gt;1）</b>攻击你：命中后 <b>40%</b> 转打该步兵（同侧=误伤友军，异侧=误中）。</span></div>';
      if (duelInfilU) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>同格搏杀（步兵）</b>：与敌方合成人「' + UI.esc(duelInfilU.name || '合成人') + '」同格；你（步兵）攻击它：<b>25% 自伤</b>（自身承受本次总伤×0.5、攻击不命中它）；其他友军<b>远程（range&gt;1）</b>攻击它：命中后 <b>40%</b> 转打你（同侧=误伤友军，异侧=误中）；合成人攻击你正常。</span></div>';
      else if (isInfU && !duelInfilU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('info') + '</span><span><b>步兵 · 同格搏杀规则</b>：若与你同格的是敌方合成人（Angel / 普通合成人），你攻击它时 <b>25% 自伤</b>（自身承受本次总伤×0.5）；其他友军远程（range&gt;1）攻击它命中后 <b>40%</b> 转打你（同侧=误伤友军，异侧=误中）；合成人同格时闪避 ×0.4。当前未与敌方合成人同格。</span></div>';
      if (isDeepU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span>' + (isAngelU ? '<b>深降（v0.37 天使之羽）</b>：<b>跨战场转场可落入敌方警戒圈</b>——取消了“落点必须在敌方 <code>overwatch</code> / <code>alwaysOverwatch</code> 武器射程外”的过滤（红/斜线格只提示覆盖，不再禁入；可深入险地斩首巡洋舰 / 航母 / 天谴者）；<b>增援入场仍只落安全格</b>（沿用旧限制）；进入轨道为制轨贡献 <b>' + orbPowerU + '</b>（轨道力）。</span></div>' : '<b>深降</b>：跨战场转场 / 增援入场时可选<b>任意合法空格</b>，只要不在敌方警戒范围内（敌方 <code>overwatch</code> / <code>alwaysOverwatch</code> 单位的任一武器按 range / arc / targets 覆盖该格；红/斜线格 = 禁入区）。没有安全格时回退原入场规则并警告。进入轨道为制轨贡献 <b>' + orbPowerU + '</b>（轨道力）。</span></div>');
      if (hasAlwaysOvWU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>防空导弹 · 永远警戒（v0.29）</b>：防空导弹自带 <code>alwaysOverwatch</code>——<b>无需开警戒、不占 AP</b>，敌方进入射程即自动警戒射击；<b>每阶段 1 发</b>，<b>自己行动结束后 / 下一轮重新装填</b>（与战舰永警戒同口径）；开火不改变 / 不消耗 <code>unit.overwatch</code>；<b>任何形态 / 层间转场</b>（ground↔air / air↔space / ground↔space 等，视为经过空中）都会触发防空导弹警戒射击（−10 命中；开火后该武器本阶段已用）；命中被刀劈 → 仅范围伤害，空中溅射不伤地面单位（含相邻地面合成人）；<b>速射高炮仍需 1 AP 开警戒</b>（普通警戒），不享受永警戒。</span></div>';
      if (shipKillVPU > 0) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>击沉奖励（v0.37）</b>：本舰被敌方击沉时，击沉方获得 <b>+' + shipKillVPU + ' VP</b>（按 <code>killerSide</code> 给；与清层 VP 可叠加；同方 / 自爆 / 无 killer 不给）；<b>有 shipKillVP 的舰不再额外走 commandKill</b>（巡洋舰总 <b>+3</b>，不是 +4；指挥节点失效 / 轨道禁用 / 连锁 −5 等效果照旧）；缴获巡洋舰不设 shipKillVP（旗舰 −8 命中照旧）；坠落 / 陨星 / 跳帮 / 自动坠舰导致击沉且 killerSide 为敌方时照常给。' + ((u.supportArrival || u.recoveredCapturedShip) ? '<b>v0.60 支援/回收舰</b>：支援舰与回收舰若原模板没有击沉 VP，<b>按 1 VP</b> 计（被夺舰至少 1 VP）' + (u.recoveredCapturedShip ? '；本舰为撤离后被高萌后勤修好返回，使用帝国原单位数值（不削弱）' : '') + '。' : '') + '</span></div>';
      if (hasOwOnlyU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>仅警戒武器（v0.36）</b>：本单位的近防炮为 <code>overwatchOnly:true</code>——<b>不能主动攻击</b>（攻击列表为空、合法武器排除、预览 / 攻击报「该武器只能警戒射击，不能主动开火」）；<b>只能警戒射击</b>：普通警戒 / 永警戒（<code>alwaysOverwatch</code>：每回合自动处于警戒）/ 转场导弹自动拦截照常；天谴者面板=护卫舰（HP70 / 盾40 / 甲3 / 闪10 / 移6 / AP2 / 轨道力3 / 压制抗性2 / 4格），带轨道轰炸（0 CP / 1 AP / 每回合 2 次）+ 轨道激光（2 AP / 1 CP / 每回合 1 次）；没有主炮 / 导弹 / 副炮；需要保护。</span></div>';
      if (chargeMaxU > 0) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>工程师充能（v0.35）</b>：当前 <b>' + chargeNowU + ' / ' + chargeMaxU + '</b>（初始 ' + (Number(UI.gUnitDef(u) && UI.gUnitDef(u).initialCharges) || 0) + '、上限 ' + chargeMaxU + '）。<b>布置自动炮塔</b>：消耗 1 充能 → 1 格内一个空格（<b>可含舰骸格</b>）布置自动炮塔（1 AP / 0 CP；不改地形）；<b>废物利用</b>：选 1 格内舰骸格 → <b>充能 +1</b>（封顶 ' + chargeMaxU + '；<b>不清除舰骸</b>；满 ' + chargeMaxU + ' 不可用；1 AP / 0 CP）；<b>开足马力</b>：1 CP / 0 AP / 冷却 1 → +2 移动专用 AP、用完前闪避 +' + (Number((UI.gAbilityDef && (UI.gAbilityDef('apex_full_throttle') || {}).evasionBonus) || 20)) + '；充能不继承到其它单位；没有充能不能用需要充能的技能。</span></div>';
      if (moveBonusAPU > 0) html += '<div class="trait-line is-buff"><span class="t-ic">' + UI.icon('move') + '</span><span><b>开足马力生效中（v0.35）</b>：剩余 <b>' + moveBonusAPU + '</b> 点只能用于移动的额外 AP（优先于普通 AP 扣除；不能用于攻击 / 技能 / 转向）；期间闪避 <b>+' + moveBonusEvU + '</b>（当前有效闪避 ' + evNow.effective + '%）。额外移动 AP 用完 → 闪避加成结束；<b>激活结束时剩余也清零（不跨回合）</b>；普通 AP=0 时仍可继续移动（额外 AP 只给移动）。</span></div>';
      if (passThroughWU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('move') + '</span><span><b>借过一下（v0.32）</b>：伤害 <b>' + (Number(passThroughWU.damage) || 6) + '</b> / <b>' + (passThroughWU.apCost != null ? passThroughWU.apCost : 1) + ' AP</b> / 必中 / 无压制 / 无限；<b>移动后下一次近战 −' + meleeDiscRuleU + ' → 本次 ' + Math.max(0, (passThroughWU.apCost != null ? passThroughWU.apCost : 1) - meleeDiscRuleU) + ' AP</b>（与斩舰刀斩击共用同一个移动后近战折扣）；<b>攻击后穿过目标</b>：沿天使→目标方向跳过目标，落到<b>对侧第一个合法落点</b>（不消耗 AP、不触发警戒、不额外算移动、不改 moved / 朝向）；<b>无合法落点 → 只攻击、不穿过</b>（仍可使用）；目标被击毁仍照常穿过；同格自伤不穿；<b>穿过后位置 = 目标对侧第一个合法格</b>；<b>v0.33：近战只打同层</b>——地面近战打不到空中 / 太空，同层照旧，远程跨层不变。</span></div>';
      if (isTurret) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>炮塔自动朝向</b>：移动结束后，引擎自动把朝向转向射界/射程内可攻击的「一发可击毁」目标，否则威胁最高者；只影响 facing / 射界（炮塔与移动朝向解耦），不消耗额外 AP。攻击前仍可手动转向。</span></div>';
      if (isAlwaysOv) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>永远警戒</b>：帝国战舰（巡洋舰 / 护卫舰 / 天使歼击舰）每轮开始自动进入警戒，结束自己激活后自动重新警戒；无需花 AP；<b>一轮一次</b>警戒射击（用掉后到下次装填 / 下一轮），不是无限连射。警戒射击用 <b>近防炮（CIWS）优先</b>，且近防炮不吃警戒射击的 −10 命中减益；普通武器警戒仍 −10。</span></div>';
      if (turnPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>转向惩罚 ' + turnPen + '</b>：本次激活已手动转向 → 之后攻击命中 <b>−' + turnPen + '</b>（转向 0 AP；多次转向不叠加）；攻击后 / 结束激活清除；坦克炮塔自动朝向不触发。</span></div>';
      if (transportM) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>运输舰任务（v0.74，仅联动想定）</b>：第 2 回合从轨道上边缘距黑棱侧 3 格（36,0）出现，向下边缘行驶。<b>AP 0，但每阶段一次免费移动</b>（move 12；两次移动即可到下边缘）。<b>抵达下边缘即撤离</b> → 黑棱战区增援 <b>2 机动步兵班 + 2 重武器班</b>；高萌<b>击沉得 1VP</b>；高萌<b>跳帮夺走并驶离轨道</b>再得 <b>3VP</b> 撤离奖励。<b>v0.75</b>：若高萌跳帮夺走并让运输舰<b>驶离任一地图边缘</b>，第 5 回合高萌支援会在原有 2 天使之羽 + 8 裂星炮船之上<b>额外 +2 铁壁突击兵 + 2 合成人灵能者</b>；运输舰本身<b>不返场</b>（不进修复返场池）。只是夺走未驶离、夺走后被黑棱击沉、运输舰到站或被击沉都不触发；<b>第 5 回合支援结算前结束则不触发</b>。无武器/不警戒。</span></div>';
      if (ownAimU) {
        var aimUidU = (u.aim && u.aim.targetUid) || u.aimTargetUid || u.aimedTargetUid || u.aimTarget || u.aimUid || null;
        var aimTgtU = aimUidU ? WG.getUnit(G, aimUidU) : null;
        var aimBonusU = (u.aim && u.aim.bonus != null ? u.aim.bonus : (u.aimBonus != null ? u.aimBonus : 40));
        html += '<div class="trait-line"><span class="t-ic">' + UI.icon('target') + '</span><span><b>天使歼击炮 · 瞄准（v0.73）</b>：' + (aimTgtU ? ('<b>已瞄准：' + UI.esc(UI.unitDisplayName(aimTgtU)) + '</b> · 下一次天使歼击炮开火 <b>+' + aimBonusU + ' 命中</b>（基础 25 → 65）；转向/移动/目标离开 60° 射界/目标被毁即失效；发射后消耗（只打自卫机枪不消耗）') : '未瞄准（基础命中 25）；先点「<b>瞄准</b>」选目标（1 AP / 0 CP；60° 射界内/射程内/有视线）→ +40，再发射（1 AP）。转向/移动/目标离开射界/目标被毁会立刻失效；发射后消耗') + '。太空天使歼击舰没有瞄准流程。</span></div>';
      }
      if (ownOverdraw) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>透支灵能（v0.71：任意致命伤害）</b>：任意来源的伤害，在扣完护盾/护甲后若本次 HP 伤害会使天使之羽 HP 降到 0 或以下 → <b>自动发动</b>：本次身体伤害 <b>减半（四舍五入）</b>、<b>下次行动 AP −2</b>、<b>闪避减半 1 回合</b>（至本轮+1）。每个独立致命事件各触发一次，同一攻击可多次触发、AP 惩罚累计；减半后仍可能死亡（不是锁血/免死）；护盾/过载规则不变；旧快照（无 overdrawOnLethal）仍只在天使歼击炮路径触发。</span></div>';
      if (nextApPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>透支灵能</b>：为保命自动透支 → <b>下次行动 AP −' + nextApPen + '</b>（下次激活生效后清零）；闪避减半至第 ' + (u.evasionDebuffUntil != null ? u.evasionDebuffUntil : '—') + ' 轮（轨道规避也按减半后的闪避）。</span></div>';
      if (evDebuff && !nextApPen) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>闪避减半</b>：透支灵能后 1 回合内闪避减半（基础 ' + evNow.rawBase + '% → ' + evNow.base + '%；轨道规避同样用减半后的闪避），至第 ' + u.evasionDebuffUntil + ' 轮。</span></div>';
      if (!newWreckUI && (wreckTok || ownWreckAb)) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>舰骸标记 ×' + wreckTok + '</b>：任意<b>战舰</b>（敌我皆可、可跨层）在天使之羽 <b>4 格内</b>被击毁时获得 1 枚（同一舰只给最近的一只天使；炮船也算）；可累计。<b>陨星之手</b>（2 AP / 0 CP）：消耗 1 枚，在任一地面战场指定格砸下——目标格 + 周围 6 格（距离 ≤1）<b>直击 40</b>，距离 2 = <b>24</b>，距离 3 = <b>12</b>（半径 3，无差别，含友军；无天使特攻），并生成半径 2 舰骸地形；无标记不可用；其他合成人没有该技能。</span></div>';
    if (newWreckUI && ownWreckAb && freeWreckU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>免费星陨之手（v0.44，跳帮）</b>：被跳帮的舰被击毁后，天使之羽获得<b>一次免费「星陨之手」</b>——<b>本回合有效、0 AP、仅一次、只推指定舰骸</b>（<code>freeWreckPushWreckId</code> = ' + UI.esc(String(u.freeWreckPushWreckId)) + '；<code>freeWreckPushUntilRound</code> = ' + UI.esc(String(u.freeWreckPushUntilRound)) + '）；仍须与舰骸同战场相邻（占格距离 ≤1）；使用后或过期字段清空、恢复 1 AP 正常星陨；免费仅一次、不叠加。</span></div>';
    if (newWreckUI && ownWreckAb) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('zap') + '</span><span><b>星陨之手（v0.40）</b>：<b>1 AP / 0 CP / 无冷却</b>；<b>残骸留在战舰被击毁时的原地/原战场</b>（不再给附近天使发舰骸标记，也不在回合末自动坠落；<code>wreckOnDeath</code> 舰才有残骸）；<b>必须与残骸同战场且相邻（占格距离 ≤1 格）才能推</b>（当前相邻 <b>' + ownWreckAdjN + '</b> 具）；在任一地面战场指定格砸下——目标格 + 周围 6 格（距离 ≤1）<b>直击 40</b>，距离 2 = <b>24</b>，距离 3 = <b>12</b>（半径 3，无差别，含友军；无天使特攻），并生成半径 2 舰骸地形；<b>推后原地残骸消失</b>并砸向目标；没有相邻残骸不可用（按钮禁用并显示引擎原因）；其他合成人没有该技能。</span></div>';
      if (isMissionU) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>临时任务</b>：遭遇战临时单位；<b>不占据点、不计 VP</b>；到达 / 失败后清除，不保留（临时指挥车到达后转为正式指挥节点）。</span></div>';
      if (isCmdNode) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('layers') + '</span><span><b>指挥节点</b>：本层指挥链的核心。本层失去全部指挥节点 → 该层帝国单位命中惩罚（轨道 −5 连带 / 战区 −10 连带 −5 / 战术 −10）且轨道技能禁用；可在下一轮由此单位「增派指挥节点」到失去的低层。</span></div>';
      if (isFlagship) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('flag') + '</span><span><b>联合体旗舰（v0.47）</b>：联合体不设指挥链——被击沉/损失<b>不影响 Apex 命中（惩罚 0）</b>，仅作为状态显示（<code>flagshipLost</code>）；想定没有旗舰则无此减益。联合体没有指挥链惩罚。</span></div>';
      if (cmdPen) {
        var penReason = u.side === 'apex' ? '联合体不设指挥链：旗舰损失不影响命中（0）' : ('帝国指挥链损失：' + ['orbit', 'theater', 'tactical'].filter(function (l) { return cmdSt && cmdSt.layers[l] && cmdSt.layers[l].lost; }).map(UI.layerName).join(' / '));
        html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>命中惩罚 ' + cmdPen + '</b>：' + UI.esc(penReason) + '；本层命中率已自动 ' + cmdPen + '（最低 5% 不变；与围猎 / 交叉火力叠加）。</span></div>';
      }
      if (ownReaction) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>轨道反应（v0.30：压制×' + supPenaltyU + '）</b>：轨道伤害（齐射/激光每轮）结算前，按有效闪避（基础闪避 地面' + evGroundU + ' / 空中' + evAirU + ' / 太空' + evSpaceU + '，经透支/同格/过载修正后当前 ' + evNow.base + '%）− 压制×' + supPenaltyU + ' − 围猎光环，÷10 步（上限 3）朝远离中心方向移动；被压制/围猎会减少步数；普通合成人无反应。锁定激光仍会追踪她的锚点。</span></div>';
      if (ownReaction) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('target') + '</span><span><b>天使歼击炮</b>：命中时若伤害 &gt; 剩余护盾/2 → <b>护盾过载</b>（盾→0；身体伤害 = 伤害 − 剩余护盾/2，<b>不扣护甲</b>）；否则按普通护盾结算。过载后的身体伤害若致死会触发<b>透支灵能</b>；v0.71 起<b>任意致命伤害均可触发</b>（不仅天使歼击炮）：身体伤害减半、<b>下次行动 AP −2</b>、<b>闪避减半 1 回合</b>（至本轮+1，轨道规避同用）；不致死不透支。</span></div>';
      if (crossDirs.length) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>交叉火力</b>：已受 ' + crossDirs.length + ' 次攻击（来向：' + UI.esc(UI.attackDirsHtml(u)) + '）；下次从不同方向再攻击时，方向每差 60° 闪避再降 <b>8</b>（0/8/16/24）；命中后按最大夹角档位额外施加<b>交叉压制 ' + cfSuppTextU + ' 层</b>（不受压制抗性抵减，与武器压制叠加到上限 5；v0.30：每层压制命中 −' + supPenaltyU + '%）；结束自己激活后清空。</span></div>';
      if (supNowU > 0) html += '<div class="trait-line is-debuff"><span class="t-ic">' + UI.icon('alert') + '</span><span><b>受压制（v0.30）</b>：每 1 层使你的攻击命中 <b>−' + supPenaltyU + '</b>（当前 <b>' + supNowU + '</b> 层 → 命中 <b>−' + (supNowU * supPenaltyU) + '</b>；上限 5 层 → −' + (5 * supPenaltyU) + '%）；每轮结束 −1；武器压制先扣目标压制抗性，交叉额外压制不受抗性抵减；必中 / 激光打无掩体仍 100%。</span></div>';
      if (isDesc) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>下降中</b>：本轮从太空降下；防空武器可把你当作空中目标打（掩体按 0、无视地面视线阻挡）；本轮结束后失效。</span></div>';
      if (G.rules && G.rules.spaceBlocking === true) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('orbit') + '</span><span><b>太空阻挡（v0.72）</b>：仅轨道/太空层；攻击者锚点到目标锚点连线经过其他<b>战舰单位</b>（含裂星炮船 / 缴获舰等）或<b>舰骸</b> → 目标不可攻击；贴脸/相邻不受阻挡；旧“穿骸 −40”作废（旧快照仍保留）。</span></div>';
      if (ownDeflect) html += '<div class="trait-line"><span class="t-ic">' + UI.icon('shield') + '</span><span><b>刀劈导弹（v0.70）</b>：导弹中心直击变为 0、不造成直击压制；<b>每发范围照常独立结算</b>（中心未中也算；范围单位各自按自己命中率掷；单格目标在中心不吃自身范围、多格目标按占格吃范围）；旧“未命中不触发”已作废。</span></div>';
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
          '<div class="dispatch-cost">消耗：<b>' + costAPD + ' AP</b> + <b>' + costCPD + ' CP</b>（当前 AP ' + u.ap + ' / CP ' + cpNowD + '）· 目标：' + UI.esc(UI.layerName(chosenD)) + '层 · 护送 ' + escD + ' 架空天战机' + (noAffordD ? ' · <b class="dispatch-warn">资源不足：' + (cpNowD < costCPD ? 'CP 不足' : 'AP 不足') + '</b>' : '') + '</div>' +
          '<div class="dispatch-actions"><button class="btn btn-sm btn-primary" data-action="dispatch-confirm"' + (noAffordD ? ' disabled' : '') + '>确认增派</button><button class="btn btn-sm btn-ghost" data-action="dispatch-cancel">取消</button></div>' +
          '<div class="w-note">出发后成为临时任务：预计第 ' + (G.round + 2) + ' 轮到达目标层；若联合体在高层占优可能被察觉（60%）→ 战术层遭遇战（护送临时指挥车 + 空天战机 vs 2 个拦截者）；同一目标层同时只能有 1 个任务。到达后新指挥节点恢复该层指挥链，遭遇战失败则仍中断。</div>' +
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
      if (wd && wd.weapon && wd.weapon.angelKiller) wNote += ' 天使歼击炮：对天使之羽命中时——伤害 > 剩余护盾/2 → 护盾过载（盾→0；身体 = 伤害 − 盾/2，不扣甲）；否则普通护盾结算。身体伤害会致死时自动透支保命（身体减半、下次 AP −2、闪避减半 1 回合）；不致死不透支。v0.71 起任意致命伤害均可触发透支（不仅 AK）。详见目标列表上的「天使歼击预览」。';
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
        /* v0.49：天使歼击炮只在警戒时对天使之羽；主动攻击仍可打任意合法目标（引擎 _overwatchWeaponAllowed） */
    if (wd.angelKiller === true) wNote += ' 天使歼击炮（v0.49）：<b>不参与对非天使之羽目标的警戒射击</b>（警戒时只打天使之羽；不消耗在非天使目标上）；<b>普通主动攻击不受限</b>，仍可打任意合法目标。';
    if (Number(wd.shieldPierce) > 0) wNote += ' 穿盾（v0.53，裂星重雷）：<b>' + Math.round(Math.min(1, Number(wd.shieldPierce)) * 100) + '% 伤害穿盾直达 HP</b>（仍过护甲；其余伤害先扣护盾；护盾不足的部分并入 HP 通道）；仅该武器；命中/日志会标【穿盾 25%】。';
    if (u && u.rangeDebuffUntilRound != null && Number(u.rangeDebuffUntilRound) >= 0 && G.round <= Number(u.rangeDebuffUntilRound) && Number(u.rangeDebuffFactor) < 1) {
      var jammedNoteW = WG.getEffectiveWeaponRange ? WG.getEffectiveWeaponRange(G, u, wd) : wd.range;
      var jfNoteW = Number(u.rangeDebuffFactor != null ? u.rangeDebuffFactor : 0.5);
      var jmNoteW = Number(u.rangeDebuffMinRange != null ? u.rangeDebuffMinRange : 1);
      wNote += ' 精神干扰（v0.43）：武器有效射程 ' + jammedNoteW + '（基础 ' + wd.range + ' ×' + jfNoteW + ' 向下取整、最低 ' + jmNoteW + '；目标列表 / 预览 / 射程显示均按有效射程；范围 / 间接 / 防空等同样生效；不影响技能 / 轨道 / 跳帮 / 陨星）。';
    }
    if (wsNoteN) wNote += wsNoteN.shared
      ? ' 广域护盾（v0.42，与自身护盾共用）：' + (wsNoteN.lc.name || '陆行巡洋舰') + ' 半径 ' + wsNoteN.radius + ' 会整次全吞本次 ' + wsNoteN.full + '（与自身护盾共用池；不掷命中/不计规避/护甲；' + (wsNoteN.full >= wsNoteN.pool ? '最后一击也全吞、不溢出到目标；池归零 ' : '') + '护盾剩 ' + wsNoteN.left + '/' + wsNoteN.max + '；池 0 后正常结算）。'
      : ' 广域护盾（v0.14）：' + (wsNoteN.lc.name || '陆行巡洋舰') + ' 半径 ' + wsNoteN.radius + ' 会吸收本次全额 ' + wsNoteN.full + '（不掷命中/不计规避/护甲；护盾剩 ' + wsNoteN.left + '/' + wsNoteN.lc.wideShieldMax + '；不溢出；护盾 0 后正常结算）。';
        if (wd.weapon.autoHit) wNote += ' 必中（v0.14）：命中=100，不掷骰、不计算闪避/掩体/压制/警戒/转向。';
        var anyShipT = false; wd.targets.forEach(function (t) { var tuS = WG.getUnit(G, t.targetUid); if (tuS && tuS.ship) anyShipT = true; });
        if (wd.weapon.ignoreShieldVsShip && anyShipT) wNote += ' 对舰无视盾（v0.14）：目标为战舰时伤害直接扣 HP（护盾保留；装甲仍生效）。';
        /* v0.45：妖灵噪音威慑（攻击者是步兵且在敌方妖灵半径内 → 命中 −15；已计入命中率） */
    if (u && u.infantry && u.arenaId && G.arenas[u.arenaId]) {
      var noiseP = 0, noiseR = 0;
      (G.arenas[u.arenaId].units || []).forEach(function (eu) {
        if (!eu || eu.side === u.side || !(eu.hp > 0) || !eu.noiseAura) return;
        var nr = eu.noiseAura.radius != null ? Math.max(0, Number(eu.noiseAura.radius)) : 0;
        if (nr <= 0) return;
        if (UI.unitMinDistance(u, eu) > nr) return;
        if (eu.noiseAura.infantryOnly !== false && !u.infantry) return;
        var np = eu.noiseAura.hitPenalty != null ? Math.max(0, Number(eu.noiseAura.hitPenalty)) : 15;
        if (np > noiseP) { noiseP = np; noiseR = nr; }
      });
      if (noiseP > 0) wNote += ' 噪音威慑（v0.45，妖灵）：半径 ' + noiseR + ' 内敌方妖灵使本方步兵命中 −' + noiseP + '（已计入当前命中率；不叠层，取最大；范围 / 间接等所有武器同样；对非步兵无效）。';
    }
    if (capNoteN) wNote += ' 步兵分散（v0.38 逐发）：目标为步兵 → 本次非范围直接攻击每发单独封顶 ' + (capValN || 5) + '（每发 min(伤害, cap)；多枪总伤可超 ' + (capValN || 5) + '、可灭队；单发高伤仍 ≤' + (capValN || 5) + '；范围技能不受）。';
        if (infFireNoteN) wNote += ' 步兵火力下降（v0.14）：当前 ' + Math.round((UI.infantryFireFactor ? UI.infantryFireFactor(d.sel) : 1) * 100) + '%，每段伤害按系数缩放（round，至少 1）；命中/精度不变。';
        if (fAppN) wNote += ' 空天战机接近（v0.17）：本次移动后比起点更接近目标（' + fAppN.d0 + '→' + fAppN.d1 + ' 格）→ 自身武器命中 +15。';
        if (fAwayN) wNote += ' 被远离（v0.17）：目标为空天战机，且你本次移动远离了它 → 直到它下次移动前对你 −20 命中。';
      }
      if (d.sel.turnPenalty) wNote += ' 转向惩罚：本次激活命中 −' + d.sel.turnPenalty + '（转向 0 AP，不叠加；引擎已计入命中率）。';
      if (wd && wd.weapon && (Number(wd.weapon.splash) || 0) > 0) { var wp70 = UI.splashProfileOf ? UI.splashProfileOf(wd.weapon, G.rules) : null; wNote += (wp70 && wp70.mode === 'v2') ? (' 范围伤害（v0.70）：中心直击；周围每格 ' + wp70.values.map(function (v, i) { return '半径' + (i + 1) + ' ' + v; }).join('/') + '；范围内每个单位各自按自己命中率掷；压到多格叠加；中心未中仍结算；不吃步兵 cap、不加压制。') : (' 普通攻击范围伤害（v0.32）：命中后在目标锚点格产生半径 ' + (wd.weapon.splashRadius != null ? wd.weapon.splashRadius : 1) + '、基础 ' + (wd.weapon.splash || 0) + ' 的范围伤害；范围内所有单位（含主目标、友军、射手自己）都吃；与范围重叠每多 1 格 +' + Math.round((UI.splashOverlapBonusOf ? UI.splashOverlapBonusOf(G) : 0.25) * 100) + '%（不设上限；直击不放大）；主目标先吃直击再吃一份范围伤害；范围伤害不吃步兵 cap、不加压制；空中命中时目标以外的地面单位不吃。'); }
      if (wd && wd.weapon && wd.weapon.passThrough) wNote += ' 借过一下：攻击后穿过目标到对侧第一个合法落点（无合法落点则只攻击不穿过）；不消耗 AP、不触发警戒、不改 moved / 朝向。';
      if (wd && wd.weapon && (wd.weapon.melee === true || (wd.weapon.range != null && Number(wd.weapon.range) <= 1))) wNote += ' 近战只打同层（v0.33）：地面近战打不到空中 / 太空；空中 / 太空近战也打不到地面 / 另一层；同层照旧；远程跨层不变。';
      if (wd && wd.weapon && wd.weapon.missile) wNote += (G.rules && G.rules.splashDecayDefault != null) ? ' 导弹：若目标会「刀劈导弹」，中心直击 0；范围照常每发独立结算。' : ' 导弹：若目标会「刀劈导弹」，直击伤害为 0、仅按范围伤害结算；未命中不触发。';
      if (wd && wd.weapon && wd.weapon.recoil) wNote += ' 后坐力：开火后沿反方向后退 ' + wd.weapon.recoil + ' 格（命中与否都退）；无合法格则原地不动。';
      var anyCrossDirs = Object.keys(d.attackTargets).some(function (tuid) { var tuCr = WG.getUnit(G, tuid); return tuCr && tuCr.attackDirs && tuCr.attackDirs.length; });
      if (anyCrossDirs) wNote += ' 交叉火力：目标已受其它方向攻击，命中率已按夹角降低其闪避（方向每差 60° −8，最大 −24）；命中后额外交叉压制 +' + cfSuppTextU + ' 层（不吃压制抗性；v0.30：每层压制命中 −' + supPenaltyU + '%）。';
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
        : ((abx.effect === 'sabotage' || abx.target === 'objective') ? ('点击地图上高亮的<b>未破坏据点</b>' + (abx.range != null ? '（当前战场距离 ≤' + abx.range + ' 格）' : '') + '发动「断点破坏」。') : abx.effect === 'repair' ? ('点击地图上黄色高亮的<b>友方受损目标</b>（同战场 ' + (abx.range != null ? abx.range : 2) + ' 格内；可抢修铁壁突击兵 / 机器人 / 空中载具，不能修舰船/建筑/其他步兵/工程师自己）施放战地抢修。') : abx.effect === 'teleportShot' ? ('点击地图上黄色高亮的<b>同战场敌方单位</b>施放瞬移弹（占格任意一格都可点击；射程 ' + (abx.range != null ? abx.range : 2) + '；' + (abx.damage != null ? abx.damage : 8) + ' 点 HP，无视护盾/护甲；受步兵单发上限影响（如通常 5 则 12 伤截为 5））。') : abx.effect === 'orbitalLaser' ? '点击地图上黄色高亮的敌方地面单位（高亮为其全部占格）作为锁定目标' + (abx.radius ? '（半径 ' + abx.radius + ' 格）' : '') + '。' : abx.effect === 'strike' ? '点击地图上黄色高亮的落点' + (abx.radius ? '（半径 ' + abx.radius + ' 格）' : '') + '。' : abx.effect === 'clearedShipStrike' ? ('点击' + (abx.targetArena === 'anyGround' ? '任一地面战场（战区 / 战术）' : '当前战场') + '的黄色高亮格作为砸落点（半径 ' + (abx.impactRadius != null ? abx.impactRadius : 3) + '；直击 40 / 距离2 24 / 距离3 12，无差别；战舰被消耗、不产舰骸、不给帝国 VP）。') : abx.effect === 'wreckPush' ? ('点击' + (abx.targetArena === 'anyGround' ? '任一地面战场（战区 / 战术）' : '当前战场') + '的黄色高亮格作为砸落点（半径 ' + (abx.impactRadius != null ? abx.impactRadius : 2) + '；消耗 1 枚舰骸标记）。') : abx.effect === 'deployTurret' ? ('点击当前战场上黄色高亮的<b>空格</b>（距离工程师 ≤' + (abx.range != null ? abx.range : 1) + '；未被同层单位占用、地形可入；<b>可含舰骸格</b>；不能放自己脚下）布置自动炮塔：消耗 ' + (abx.chargeCost != null ? abx.chargeCost : 1) + ' 充能；不改地形（舰骸保留，炮塔在舰骸格吃 cover 2 掩体）。') : abx.effect === 'salvageCharge' ? ('点击当前战场上黄色高亮的<b>舰骸格</b>（距离工程师 ≤' + (abx.range != null ? abx.range : 1) + '；有单位/炮塔也可回收）发动「废物利用」：充能 +' + (abx.chargeGain != null ? abx.chargeGain : 1) + '（封顶 ' + chargeMaxU + '）；不清除舰骸。') : abx.effect === 'salvageTurret' ? ('旧 v0.34 效果：点击舰骸格 → 消耗舰骸 → 原地自动炮塔；v0.35 起「废物利用」改为 +1 充能、炮塔由「布置自动炮塔」放置。') : '点击地图上黄色高亮的空格。');
      var abNoteX = '';
      var dmgTxtX = (abx.damageByDistance && abx.damageByDistance.length) ? abx.damageByDistance.join('/') : '';
      if (abx.effect === 'sabotage' || abx.target === 'objective') {
        var sabVpX = UI.vpRules ? UI.vpRules(G).sabotage : 2;
        var sabApX = abx.apCost != null ? abx.apCost : 3, sabRgX = abx.range != null ? abx.range : 1;
        abNoteX += ' 断点破坏：<b>' + sabApX + ' AP / ' + (abx.cpCost || 0) + ' CP</b>；目标须为当前战场内距离 ≤' + sabRgX + ' 的<b>未破坏据点</b>' + (sabRgX <= 1 ? '（站到据点格或相邻格）' : '') + '；成功后据点 <b>destroyed=true（受损）</b>：<b>收益减半</b>（effectiveVp = max(1, ceil(vp/2))），<b>仍可占领、仍按有效 VP 结算</b>（不是失效）；地图/面板显示「受损」；Apex 立即 <b>+' + sabVpX + ' VP</b>（rules.vp.sabotage）；每据点只能破坏一次；不能选已受损 / 超距 / 其他战场据点；仅天使之羽拥有。';
      } else if (abx.effect === 'orbitalLaser') {
        abNoteX += ' 轨道激光（v0.37：<b>' + (abx.apCost != null ? abx.apCost : 2) + ' AP / ' + (abx.cpCost != null ? abx.cpCost : 1) + ' CP / ' + (abx.usesPerRound != null ? '每回合 ' + abx.usesPerRound + ' 次（天谴者专享）' : '冷却 ' + (abx.cooldown != null ? abx.cooldown : 1) + ' 轮') + '</b>）：锁定后立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (abx.duration != null ? abx.duration : 3) + ' 回合）；中心 ' + (dmgTxtX || '12/4') + ' 伤；无差别（含友军）；目标死亡/离开地面/升空则结束。';
      } else if (abx.effect === 'deployTurret') {
        abNoteX += ' 布置自动炮塔（v0.35）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 无冷却 / 射程 ' + (abx.range != null ? abx.range : 1) + ' / 消耗 ' + (abx.chargeCost != null ? abx.chargeCost : 1) + ' 充能</b>（当前充能 ' + chargeNowU + ' / ' + chargeMaxU + '）；目标为当前地面战场内距离 ≤' + (abx.range != null ? abx.range : 1) + ' 的<b>空格</b>（未被同层单位占用、地形可入；<b>可含舰骸格</b>）；不改地形（舰骸保留；炮塔在舰骸格吃 cover 2 掩体）；生成自动炮塔（HP 20 / 甲2 / 无盾 / 不动 / AP0 / <b>布置后自动处于警戒模式</b>（不花 AP；每回合开始自动回到警戒；警戒射击消耗后下轮恢复；自动开火保留）/ 每回合开始自动开火一次）；无充能 / 无空格 / 非地面战场 → 不可用并显示原因。';
      } else if (abx.effect === 'salvageCharge') {
        abNoteX += ' 废物利用（v0.35）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 无冷却 / 射程 ' + (abx.range != null ? abx.range : 1) + '</b>；目标为当前地面战场内距离 ≤' + (abx.range != null ? abx.range : 1) + ' 的<b>舰骸格</b>（有单位/炮塔也可回收）；充能 +' + (abx.chargeGain != null ? abx.chargeGain : 1) + '（当前 ' + chargeNowU + ' / ' + chargeMaxU + '；满 ' + chargeMaxU + ' 不可用）；<b>不清除舰骸</b>；不再直接生成炮塔。';
      } else if (abx.effect === 'salvageTurret') {
        abNoteX += ' 废物利用（旧 v0.34）：<b>' + (abx.apCost != null ? abx.apCost : 2) + ' AP / ' + (abx.cpCost || 0) + ' CP / 无冷却 / 射程 ' + (abx.range != null ? abx.range : 1) + '</b>；目标为当前地面战场内距离 ≤' + (abx.range != null ? abx.range : 1) + ' 的<b>舰骸格</b>（未被占用、可放炮塔）；消耗该格舰骸 → 原地生成<b>自动炮塔</b>（HP12 / 甲2 / 无盾 / 不动 / AP0；每回合开始自动开火一次，近防炮 8 / 5×10 / 65% / 360° / 地空太 / 压制 2）；被毁不产舰骸；每个舰骸格只能用一次；无合法舰骸 / AP 不足 / 非地面战场不可用。';
      } else if (abx.effect === 'teleportShot') {
        abNoteX += ' 瞬移弹（v0.63）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 冷却 ' + (abx.cooldown != null ? abx.cooldown : 2) + ' 轮 / 射程 ' + (abx.range != null ? abx.range : 2) + '</b>；目标为<b>同战场 ' + (abx.range != null ? abx.range : 2) + ' 格内一个敌方单位</b>（占格任意一格都可点击，按 targetUid 命中）；造成 <b>' + (abx.damage != null ? abx.damage : 8) + ' 点 HP 伤害</b>，<b>无视护盾、护甲</b>，<b>但受步兵单发上限影响</b>（目标为步兵时按目标步兵单发上限截断，如通常 5 则 12 伤截为 5）；<b>不造成压制、不触发范围伤害、不掷命中</b>（必中）；点击地图上高亮的敌方单位施放。';
      } else if (abx.effect === 'blink') {
        var isHeavenBlinkX = !!(abx.id === 'heaven_blink' || abx.name === '远距跃迁' || (abx.range != null && Number(abx.range) >= 40));
        if (isHeavenBlinkX) {
          abNoteX += ' 远距跃迁（v0.63，天堂航空）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 冷却 ' + (abx.cooldown != null ? abx.cooldown : 2) + ' 轮 / 射程 ' + (abx.range != null ? abx.range : 40) + '</b>；折叠空间跃迁至 <b>' + (abx.range != null ? abx.range : 40) + ' 格内一个空格</b>（无视地形与路径）；<b>不能落在敌人脸上</b>（落点须合法空格）；<b>不能以广域护盾内为起点/终点</b>（起点被共享广域护盾覆盖 → 不可用；终点在护盾保护内 → 非法）；<b>可摆脱轨道激光锁定</b>（光束消失/丢失目标）；点击高亮空格。';
        } else {
          abNoteX += ' 星跃（v0.46，原快速跃迁）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 射程 ' + (abx.range != null ? abx.range : 25) + '</b>；<b>不能以广域护盾内为起点/终点</b>（起点被护盾覆盖 → 不可用；终点在护盾保护内 → 非法）；<b>可摆脱轨道激光锁定</b>（光束消失/丢失目标）。';
        }
      } else if (abx.effect === 'rangeDebuff') {
        abNoteX += ' 精神干扰（v0.43，apex_spirit_jam）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 冷却 ' + (abx.cooldown != null ? abx.cooldown : 1) + ' 轮</b>；以<b>自身为中心</b>半径 ' + (abx.radius != null ? abx.radius : 4) + ' 格、同战场内<b>所有敌方单位</b>；<b>武器有效射程 ×' + (abx.rangeMultiplier != null ? abx.rangeMultiplier : 0.5) + ' 向下取整、最低 ' + (abx.minWeaponRange != null ? abx.minWeaponRange : 1) + '</b>（如 10→5）；持续到<b>第 ' + (G.round + (abx.durationRounds != null ? abx.durationRounds : 1)) + ' 轮结束</b>；<b>重复施放只刷新、不叠层</b>；<b>无伤</b>；<b>不影响技能 / 轨道 / 跳帮 / 陨星</b>；半径内没有敌方单位时不可用（引擎原因）。';
      } else if (abx.effect === 'markTarget') {
        abNoteX += ' 目标标记（v0.41，apex_mark）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 无冷却 / 每回合 ' + (abx.usesPerRound != null ? abx.usesPerRound : 1) + ' 次 / 射程 ' + (abx.range != null ? abx.range : 10) + '</b>；对同战场射程内敌方单位打上标记（不造成伤害）；<b>高萌联合体所有单位攻击它命中 +' + (abx.markBonus != null ? abx.markBonus : 10) + '</b>；持续到<b>第 ' + (G.round + (abx.durationRounds != null ? abx.durationRounds : 1)) + ' 轮结束</b>（本轮 + 下一轮；<code>durationRounds=' + (abx.durationRounds != null ? abx.durationRounds : 1) + '</code>）；<b>重复施放只刷新持续回合、不叠层</b>；无法被高萌攻击时无效果。';
      } else if (abx.effect === 'wreckPush') {
        var wdX = (abx.damageByDistance && abx.damageByDistance.length) ? abx.damageByDistance.map(Number) : null;
        var dmgW = wdX ? ('目标格+周围6格 直击 ' + wdX[0] + '；距离2 ' + (wdX[2] != null ? wdX[2] : '—') + '；距离3 ' + (wdX[3] != null ? wdX[3] : '—') + '（半径 ' + (abx.impactRadius != null ? abx.impactRadius : 3) + '）') : ('半径 ' + (abx.impactRadius != null ? abx.impactRadius : 2) + ' 内 ' + (abx.damage != null ? abx.damage : 11) + ' 伤害');
        abNoteX += abx.requiresWreckAdjacent
        ? ' 陨星之手（v0.40）：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost || 0) + ' CP / 无冷却</b>；<b>残骸留在战舰被击毁原地</b>（不再给舰骸标记、不再回合末自动坠落）；<b>天使之羽须与残骸同战场且相邻（≤1 格）才能推</b>；' + dmgW + '（' + (abx.affects === 'all' ? '无差别，含友军' : '仅敌方') + '；无天使特攻）并生成舰骸地形（R' + (abx.terrainRadius != null ? abx.terrainRadius : 2) + '）；推后原地残骸消失并砸向目标；' + (abx.targetArena === 'anyGround' ? '可打任一地面战场' : '当前战场') + '。'
        : ' 陨星之手：消耗 1 枚舰骸标记；' + dmgW + '（' + (abx.affects === 'all' ? '无差别，含友军' : '仅敌方') + '；无天使特攻）并生成舰骸地形（R' + (abx.terrainRadius != null ? abx.terrainRadius : 2) + '）；2 AP / 0 CP；' + (abx.targetArena === 'anyGround' ? '可打任一地面战场' : '当前战场') + '。';
      } else if (dmgTxtX) {
        abNoteX += ' 无差别：半径 ' + (abx.radius || 0) + ' 内所有地面单位（含友军）都会受伤；按距离 ' + dmgTxtX + '（中心/环1/环2…，按 footprint 最近格距）。';
      } else if (abx.friendlyFireWhen) {
        var ffNx = UI.gUnitDef({ type: abx.friendlyFireWhen }); var ffNameX = ffNx.name || abx.friendlyFireWhen;
        var ffBonusX = (abx.bonusVs && abx.bonusVs[abx.friendlyFireWhen] != null) ? abx.bonusVs[abx.friendlyFireWhen] : 0;
        abNoteX += ' 特批无差别：落点半径 ' + (abx.radius || 0) + ' 内有敌方地面「' + UI.esc(ffNameX) + '」时，友军也会受到伤害（对「' + UI.esc(ffNameX) + '」+ ' + ffBonusX + '）。';
      } else if (abx.affects === 'all') abNoteX += ' 无差别：范围内所有单位（含友军）都会受伤。';
      if (abx.effect === 'strike' && abx.requiresOrbitalControl && (abx.name === '轨道齐射' || abx.name === '轨道轰炸')) abNoteX += ' 轨道轰炸嘉奖（v0.13，原轨道齐射）：命中<b>天使之羽</b>（任意一个受害者，无论护盾是否吸收 / 是否击杀）→ 黑棱帝国 <b>CP+1</b>（每发轰炸最多 1；封顶 cpCap；仅帝国轨道轰炸；缴获齐射 / 其它 strike 不触发；不改变伤害 / VP）；v0.37：<b>' + (abx.apCost != null ? abx.apCost : 1) + ' AP / ' + (abx.cpCost != null ? abx.cpCost : 0) + ' CP / ' + (abx.usesPerRound != null ? '每回合 ' + abx.usesPerRound + ' 次（天谴者专享）' : '冷却 ' + (abx.cooldown != null ? abx.cooldown : 1) + ' 轮') + '</b>（每艘船各自；回合开始重置）。';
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
      var splashProf = UI.splashProfileOf ? UI.splashProfileOf(wd, G.rules) : null;
      var splashV2 = !!(splashProf && splashProf.mode === 'v2');
      var splashVals = splashV2 ? (splashProf.values || []).slice() : [];
      var splashV = splashV2 ? (splashVals[0] || 0) : (wd.splash != null ? Number(wd.splash) : 0);
      var splashR = splashV2 ? (splashProf.radius || 1) : (wd.splashRadius != null ? wd.splashRadius : 1);
      var isPassThroughW = wd.passThrough === true;
      var isMeleeLayerW = wd.melee === true || (wd.range != null && Number(wd.range) <= 1);
      var splashBonusPct = Math.round((UI.splashOverlapBonusOf ? UI.splashOverlapBonusOf(G) : 0.25) * 100);
      var splashOvTxt = UI.splashOverlapText ? UI.splashOverlapText(G) : '×1 / ×1.25 / ×1.5 / ×2.5';
      var recoilV = wd.recoil != null ? Number(wd.recoil) : 0;
      var ammo = w.ammo;
      var ammoZero = !!w.ammoZero;
      var isAngelKiller = !!wd.angelKiller;
      var isCiws = !!wd.ciws;
    var isOverwatchOnlyW = wd.overwatchOnly === true || w.overwatchOnly === true;
      var hasCooldown = wd.cooldown != null && Number(wd.cooldown) > 0;
      var cdActive = !!w.cooling;
      var isTargeting = mode && mode.kind === 'attack' && mode.weaponIndex === w.index;
      var shotsN = UI.shotsOf(wd);
      var isMulti = !isMissile && shotsN > 1;
      var isAutoHitW = !!wd.autoHit, isUnlimW = !!wd.unlimited, isIgnShieldW = !!wd.ignoreShieldVsShip;
      var isMeleeDefW = (wd.melee === true || w.melee === true);
      var adjRuleW = (G.rules && G.rules.adjacentRangedPenalty != null) ? Number(G.rules.adjacentRangedPenalty) : 10;
      var meleeDiscRuleW = (G.rules && G.rules.meleeMoveDiscount != null) ? Number(G.rules.meleeMoveDiscount) : 1;
      var passMultRuleW = (G.rules && G.rules.enemyPassCostMult != null) ? Number(G.rules.enemyPassCostMult) : 2;
      var infFirePctU = isInfU ? Math.round((UI.infantryFireFactor ? UI.infantryFireFactor(u) : 1) * 100) : 100;
      var effShotD = (isInfU && UI.infantryShotDamage) ? UI.infantryShotDamage(u, wd.damage) : (Number(wd.damage) || 0);
      /* v0.43：精神干扰下武器有效射程（引擎 WG.getEffectiveWeaponRange；射程 ×0.5 向下取整、最低1） */
    var baseRangeW = (wd.range != null ? Number(wd.range) : NaN);
    var domRangeW = (wd.rangeByDomain && u && u.domain != null && wd.rangeByDomain[u.domain] != null) ? Number(wd.rangeByDomain[u.domain]) : baseRangeW;
    if (isFinite(domRangeW)) baseRangeW = domRangeW;
    var effRangeW = (WG.getEffectiveWeaponRange && isFinite(baseRangeW)) ? WG.getEffectiveWeaponRange(G, u, wd) : baseRangeW;
    var rangeDebuffedW = isFinite(baseRangeW) && isFinite(effRangeW) && Number(effRangeW) !== Number(baseRangeW);
    var domRangeTagW = (isFinite(domRangeW) && Number(wd.range) !== domRangeW && isFinite(wd.range)) ? '（' + UI.domainName(u.domain) + '形态；基础 ' + wd.range + ' → ' + domRangeW + '）' : '';
    var meta = '射程 ' + (wd.minRange ? wd.minRange + '–' : '') + (isFinite(effRangeW) ? effRangeW : '?') + domRangeTagW + (rangeDebuffedW ? '（基础 ' + baseRangeW + '；精神干扰 ×' + jamFactorU + ' 向下取整、最低 ' + jamMinU + ' → ' + effRangeW + '）' : '') + ' · 伤害 ' + UI.damageText(wd) + (isMulti ? '（每段 ' + (Number(wd.damage) || 0) + ' × ' + shotsN + ' 发）' : '') + ' · 命中 ' + (isAutoHitW ? '100%（必中）' : (wd.accuracy || 0) + '%') + ' · 压制 ' + (wd.suppression || 0) + ' · 对 ' + UI.esc(UI.targetsLabel(wd.targets));
      if (isInfU && infFirePctU < 100) meta += ' · 步兵火力 ' + infFirePctU + '% → 每段 ' + effShotD + (isMulti ? ' × ' + shotsN + ' 发' : '');
      if (wd.maxAltitude) meta += ' · 对空≤' + wd.maxAltitude;
      if (wd.indirect) meta += ' · 曲射';
    if (wd.bonusVsInfantry) meta += ' · 对步兵 ×' + Number(wd.bonusVsInfantry);
    if (isAngelKiller) meta += ' · 警戒仅对天使之羽';
    if (Number(wd.shieldPierce) > 0) meta += ' · ' + Math.round(Math.min(1, Number(wd.shieldPierce)) * 100) + '% 穿盾';
      if (wd.ignoreCover) meta += ' · 无视掩体';
      if (w.meleeDiscount > 0) meta += ' · AP ' + w.apCost + '（基础 ' + w.baseApCost + '，移动后近战 −' + w.meleeDiscount + '）';
      else if (w.apCost !== 1) meta += ' · AP ' + w.apCost;
      if (splashV > 0) meta += splashV2 ? (' · 范围 ' + splashVals.map(function (v, i) { return '半径' + (i + 1) + ' ' + v; }).join(' / ')) : (' · 范围 ' + splashV + '（半径 ' + splashR + '）');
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
          var wsTagT = wsT ? '<span class="ws-mini" title="广域护盾：' + UI.esc(wsT.lc.name || '陆行巡洋舰') + ' 半径 ' + wsT.radius + '；本次伤害全额 ' + wsT.full + ' 由广域护盾' + (wsT.shared ? '整次全吞（与自身护盾共用）' : '吸收') + '（不计规避/护甲/命中；护盾剩 ' + wsT.left + '/' + (wsT.max || (wsT.lc && wsT.lc.wideShieldMax)) + '）">' + (wsT.shared ? '广域护盾全吞' : '广域护盾吸收') + '</span>' : '';
          var capTagT = (tuT && UI.isInfantry && UI.isInfantry(tuT)) ? '<span class="cap-mini" title="步兵分散（v0.38 逐发）：每发单独上限 ' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '（每发 min(伤害, cap)；多枪总伤可超 ' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '、可灭队；单发高伤仍 ≤' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '；范围技能不吃）">每发上限 ' + (UI.infantryCapOf ? UI.infantryCapOf(tuT) : 12) + '</span>' : '';
          var infBonusTagT = (wd.bonusVsInfantry && tuT && tuT.infantry) ? '<span class="cap-mini inf-bonus-mini" title="反步兵（v0.45，闪电链）：对步兵伤害 ×' + Number(wd.bonusVsInfantry) + '（直击与范围均乘；已计入预览）">对步兵 ×' + Number(wd.bonusVsInfantry) + '</span>' : '';
    var markTagT = (tuT && tuT.markedBySide && tuT.markedBySide === G.activeSide && (tuT.markedUntilRound == null || G.round <= tuT.markedUntilRound)) ? '<span class="cap-mini mark-mini" title="被标记（v0.41 apex_mark）：高萌联合体所有单位攻击它命中 +' + (tuT.markedBonus != null ? tuT.markedBonus : 10) + '（已计入当前命中率）；持续到第 ' + tuT.markedUntilRound + ' 轮结束；重复施放只刷新不叠层">被标记 +' + (tuT.markedBonus != null ? tuT.markedBonus : 10) + '</span>' : '';
          var odTagT = (tuT && (tuT.overdrawOnLethal || (UI.gUnitDef(tuT) || {}).overdrawOnLethal)) ? '<span class="cap-mini od-mini" title="透支保命（v0.71）：该目标带 overdrawOnLethal —— 任意来源的致命伤害（扣完护盾/护甲后 HP 伤害会致死）都会自动透支：本次身体伤害减半（四舍五入）、下次行动 AP−2、闪避减半 1 回合；每致命事件一次，可多次累计；不是只限天使歼击炮">透支保命 · 任意致命</span>' : '';
          var ahTagT = isAutoHitW ? '<span class="hit-mini">必中</span>' : '';
          var ignTagT = (isIgnShieldW && tuT && tuT.ship) ? '<span class="ign-mini">无视护盾</span>' : '';
          var aaTagT = (isShipU && tuT && (tuT.domain === 'air' || tuT.domain === 'space')) ? '<span class="aa-plus-mini" title="舰船对空中 / 太空目标命中 +10（v0.19）；已计入命中率">对空/太空 +10</span>' : '';
          var fAppT = (UI.fighterApproach && tuT) ? UI.fighterApproach(G, d.sel, tuT) : null;
          var fAppTag = (fAppT && fAppT.plus > 0) ? '<span class="hit-mini" title="空天战机接近：本次移动后比起点更接近目标 → 自身武器命中 +15（已计入命中率）">接近 +15</span>' : '';
          var fAwayP = (UI.fighterAwayPenalty && tuT) ? UI.fighterAwayPenalty(G, d.sel, tuT) : 0;
          var fAwayTag = fAwayP < 0 ? '<span class="ign-mini" title="目标为空天战机，且你本次移动远离了它 → 直到它下次移动前对你 −20 命中（已计入命中率）">被远离 −20</span>' : '';
          var steadyTagT = (steadyValU > 0 && tuT) ? (steadyOnU ? '<span class="hit-mini" title="稳态射击 steadyAim：本回合未移动 → 命中 +' + steadyValU + '（已计入命中率）">未移动 +' + steadyValU + '</span>' : '<span class="ign-mini" title="稳态射击 steadyAim 已失效：本回合已移动">steadyAim 失效</span>') : '';
          /* v0.61：抵近射击 closeRangeAccuracy（引擎已给出 closeRangeAccuracyBonus；未给时用 previewAttack 补） */
          var crCfgT = UI.closeRangeOf(wd);
          var crModeT = crCfgT ? (crCfgT.auto ? '自动' : '自定义') : '';
          var crBonusT = Number(t.closeRangeAccuracyBonus != null ? t.closeRangeAccuracyBonus : (pvT && pvT.closeRangeAccuracyBonus != null ? pvT.closeRangeAccuracyBonus : 0)) || 0;
          var closeTagT = crCfgT ? ((crBonusT > 0 ? '<span class="hit-mini cr-close" title="抵近射击（v0.61/' + crModeT + '）：≤' + crCfgT.range + ' 格命中 +' + crCfgT.bonus + '（已生效；已计入命中率）">抵近 +' + crCfgT.bonus + '（已生效）</span>' : '<span class="ign-mini cr-far" title="抵近射击（v0.61/' + crModeT + '）：≤' + crCfgT.range + ' 格命中 +' + crCfgT.bonus + '；当前距离未生效">抵近 +' + crCfgT.bonus + '（未生效）</span>') + '<span class="cap-mini cr-mode">' + crModeT + '</span>') : '';
          var kbTagT = (Number(wd.knockback) > 0 && tuT && tuT.structure !== true && tuT.turret !== true) ? '<span class="cap-mini kb-mini" title="击退（v0.61）：命中且目标存活 → 沿攻击方向推 ' + Number(wd.knockback) + ' 格（遇阻/边缘尽量；不推炮塔/设施；不触发警戒/纠缠；可推离据点）">击退 ' + Number(wd.knockback) + ' 格</span>' : '';
          var tuIsAngelT = !!(tuT && tuT.templateId === 'apex_vanguard');
          var baneTagT = (wd.angelBane && tuT) ? (tuIsAngelT ? '<span class="hit-mini" title="圣裁 angelBane：对天使之羽命中 +' + (wd.angelBane.accuracyBonus || 0) + '、全额伤害（已计入命中率）">对天使 +' + (wd.angelBane.accuracyBonus || 0) + ' · 全额</span>' : (wd.angelBane.nonAngelMult != null && Number(wd.angelBane.nonAngelMult) < 1 ? '<span class="cap-mini" title="圣裁 angelBane：对非天使目标伤害 ×' + wd.angelBane.nonAngelMult + '（已计入伤害预览）">非天使 ×' + wd.angelBane.nonAngelMult + '</span>' : '<span class="cap-mini" title="v0.57 圣裁：对非天使目标不再 ×0.25；全额伤害（命中 +20 仍仅对天使）">对非天使 · 全额</span>') + (wd.ignoreInfantryCap ? '<span class="cap-mini" title="v0.57 ignoreInfantryCap：对步兵/机器人不吃单次 5/12 上限，20 点全额打下去">无视步兵单次上限</span>' : '')) : '';
          var huntNowT = tuT ? (Number(tuT.angelHuntPenalty) || 0) : 0;
          var huntAddT = (wd.angelBane && tuIsAngelT) ? Math.max(0, wd.angelBane.apPenalty || 0) : 0;
          var huntProjT = Math.min(2, huntNowT + huntAddT);
          var huntTagT = (huntProjT > 0 || huntNowT > 0) ? '<span class="cap-mini" title="圣印：命中天使之羽 → 其下次激活 AP−' + huntAddT + '（同轮最多累计 −2；当前 ' + huntNowT + '，本次后预计 ' + huntProjT + '；下次激活开始时扣 AP 并清零）">圣印 −' + Math.max(huntProjT, huntNowT) + ' 下次 AP</span>' : '';
          /* v0.27：目标列表展示相邻远程惩罚 / 移动后近战折扣 / 该目标实付 AP；目标条目缺字段时用 previewAttack 补齐（命中率已含惩罚） */
          var pvT = null;
          if ((t.adjacentRangedPenalty == null || t.meleeDiscount == null || t.apCost == null || t.closeRangeAccuracyBonus == null) && WG.previewAttack) { try { pvT = WG.previewAttack(G, d.sel.uid, t.targetUid, w.index); } catch (e) { pvT = null; } }
          var adjPenT = t.adjacentRangedPenalty != null ? Number(t.adjacentRangedPenalty) : (pvT && pvT.adjacentRangedPenalty != null ? Number(pvT.adjacentRangedPenalty) : 0);
          var discT = t.meleeDiscount != null ? Number(t.meleeDiscount) : (pvT && pvT.meleeDiscount != null ? Number(pvT.meleeDiscount) : 0);
          var apT = t.apCost != null ? Number(t.apCost) : (pvT && pvT.apCost != null ? Number(pvT.apCost) : null);
          var adjTagT = adjPenT > 0 ? '<span class="cap-mini adj-ranged" title="相邻敌方远程惩罚（v0.27）：攻击者为远程武器、与任一敌方单位相邻（含同格），且目标不是贴身敌人 → 命中 −' + adjPenT + '（已计入命中率）">相邻远程 −' + adjPenT + '</span>' : '';
          var discTagT = discT > 0 ? '<span class="hit-mini melee-disc" title="移动后下一次近战：本次行动点 −' + discT + '（已计入 AP）">移动后近战 −' + discT + '</span>' : '';
          var apTagT = (apT != null && isFinite(apT) && apT !== w.apCost) ? '<span class="cap-mini">实付 AP ' + apT + '</span>' : '';
          return '<span class="hi">' + UI.esc(t.targetName || '目标') + '</span> ' + (isAutoHitW ? '100%' : Math.round(t.hitChance) + '%') + steadyTagT + closeTagT + kbTagT + baneTagT + huntTagT + adjTagT + discTagT + apTagT + (isMulti ? '<span class="shots-mini">' + shotsN + ' 发 · 期望 ' + UI.expectedHits(wd, t.hitChance).toFixed(1) + ' 中</span>' : '') + odTagT + ahTagT + ignTagT + aaTagT + fAppTag + fAwayTag + wsTagT + infBonusTagT + markTagT + capTagT + dkTxt + (deflT ? '<span class="deflect-mini">仅范围伤害</span>' : (isLaser && t.hitChance >= 100 ? '<span class="laser-mini">必中</span>' : '')) + (descT ? '<span class="desc-mini">下降中</span>' : '') + (cfT ? '<span class="cross-mini" title="' + UI.attr('交叉火力：−' + cfT + ' 闪避；命中后额外交叉压制 +' + UI.crossfireSuppLayers(G, cfT) + ' 层（不吃压制抗性，与武器压制叠到上限 5）') + '">交叉火力 −' + cfT + '</span>' : '');
        }).join(' · ') + (w.targets.length > 3 ? ' 等 ' + w.targets.length + ' 个' : '') + '</div>';
      }
      if (G.rules && G.rules.spaceBlocking === true && WG.spaceLineBlocked && d.sel && u.arenaId === 'orbit') {
        var blockedNames = [], seenB = {};
        var inTg = {}; (w.targets || []).forEach(function (t) { inTg[t.targetUid] = 1; });
        ((G.arenas[G.phase] || {}).units || []).forEach(function (tuB) {
          if (!tuB || tuB.side === u.side || (tuB.hp || 0) <= 0 || inTg[tuB.uid]) return;
          var blk = false; try { blk = !!WG.spaceLineBlocked(G, d.sel, tuB); } catch (eB) { blk = false; }
          if (blk) { var nmB = UI.unitDisplayName(tuB); if (blockedNames.indexOf(nmB) < 0) blockedNames.push(nmB); }
        });
        if (blockedNames.length) targetsLine += '<div class="w-meta space-blocked">' + UI.icon('orbit') + ' 太空阻挡：以下目标被舰船/舰骸挡住，不可选——' + UI.esc(blockedNames.slice(0, 4).join('、')) + (blockedNames.length > 4 ? ' 等 ' + blockedNames.length + ' 个' : '') + '。</div>';
      }
      if (G.rules && G.rules.strayFire === true && w.targets && w.targets.length) targetsLine += '<div class="w-meta stray-hint">' + UI.icon('target') + ' 误击（v0.73）：未命中会沿延长线误伤最近战舰（敌我皆可、最多 4 格、−10 命中；日志【误击】）。</div>';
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
          wsParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span>：' + UI.esc(wsW.lc.name || '陆行巡洋舰') + ' 的广域护盾（半径 ' + wsW.radius + (wsW.shared ? '；<b>与自身护盾共用 ' + wsW.pool + ' / ' + wsW.max + '</b>' : '') + '）会<b>' + (wsW.shared ? '整次全吞 ' + wsW.full : '全额吸收 ' + wsW.full) + '</b>（不掷命中 / 不计规避 / 护甲；' + (wsW.shared && wsW.full >= wsW.pool ? '<b>最后一击也全吞、不溢出到目标</b>；' : '') + '护盾剩 ' + wsW.left + '/' + (wsW.max || wsW.lc.wideShieldMax) + '；目标不受伤、不溢出' + (wsW.shared && Number(wd.splash) > 0 ? '；<b>直击全吞后仍结算范围</b>（护盾额外削盾见下，按直攻后剩余盾）' : '') + '）；护盾 0 后恢复正常结算');
        });
        if (wsParts.length) wsPreviewLine = '<div class="w-meta ws-preview">' + UI.icon('shield') + ' 广域护盾（' + (wsParts.some(function (p) { return /与自身护盾共用/.test(p); }) ? 'v0.42，与自身护盾共用' : 'v0.14') + '）：' + wsParts.join(' · ') + '</div>';
      }
      /* v0.42：武器范围伤害额外削共享广域护盾预览（仅实际发生范围结算时；直攻被整次全吞 → 无范围、不削盾；轨道/陨星不走此处） */
      var wsAreaPreviewLine = '';
      if (actionable && w.targets.length && wd && Number(wd.splash) > 0 && UI.wideAreaPreview) {
        var wsAreaParts = [], wsAreaSeen = {};
        w.targets.forEach(function (t) {
          var tuA = WG.getUnit(G, t.targetUid); if (!tuA) return;
          if (tuA.domain === 'air' || tuA.domain === 'space') return;
          /* v0.45 修正：直攻被共享护盾整次全吞时，带 splash 的攻击仍结算范围（引擎 wideShieldAreaPreview 返回 afterDirect:true，按直攻后盾算） */
          var arrA = [];
          try { arrA = UI.wideAreaPreview(G, d.sel.uid, t.targetUid, w.index, d.sel, tuA, wd) || []; } catch (e) { arrA = []; }
          arrA.forEach(function (a) {
            var lcA = a.lc || WG.getUnit(G, a.lcUid) || {};
            var keyA = a.lcUid || lcA.uid || a.lcName || 'lc'; if (wsAreaSeen[keyA]) return; wsAreaSeen[keyA] = 1;
            wsAreaParts.push((a.afterDirect ? '【直击全吞后】' : '') + UI.esc(a.lcName || lcA.name || '陆行巡洋舰') + '：基础 splash <b>' + (a.base != null ? a.base : wd.splash) + '</b> × 重叠 <b>' + a.overlap + '</b> 格 → 倍率 <b>×' + Number(a.factor).toFixed(2) + '</b> = 护盾额外吃 <b>' + a.damage + '</b>（当前盾 ' + (a.absorbed + a.left) + ' → 剩 <b>' + a.left + '/' + (a.max != null ? a.max : (lcA.maxShield || '?')) + '</b>；' + (a.damage >= (a.absorbed + a.left) ? '最后一击 floor 0、不溢出' : '不溢出') + '）；<b>范围内单位仍照常吃范围伤害</b>；与自身护盾共用');
          });
        });
        if (wsAreaParts.length) wsAreaPreviewLine = '<div class="w-meta ws-area-preview">' + UI.icon('shield') + ' 范围伤害额外削护盾（v0.42，与自身护盾共用）：' + wsAreaParts.join(' · ') + '；仅实际范围结算时削盾；轨道 / 陨星不算。</div>';
      }
      /* v0.10：速射多段预览——X 发 × 每段伤害；期望命中 / 期望总伤；每段单独扣盾/甲 */
      var multiPreviewLine = '';
      if (isMulti && actionable && w.targets.length) {
        var mpParts = [];
        w.targets.slice().sort(function (a, b) { return b.hitChance - a.hitChance; }).slice(0, 3).forEach(function (t) {
          var tuM = WG.getUnit(G, t.targetUid) || {};
          var armorM = Number(tuM.armor) || 0;
          var dmgM = Number(wd.damage) || 0;
          var infCapM = (UI.isInfantry && UI.isInfantry(tuM)) ? (UI.infantryCapOf ? UI.infantryCapOf(tuM) : 12) : 0;
          var shotCappedM = infCapM ? Math.min(dmgM, infCapM) : dmgM;
          var bodyM = Math.max(0, shotCappedM - armorM);
          var expH = UI.expectedHits(wd, t.hitChance);
          mpParts.push('<span class="hi">' + UI.esc(t.targetName || '目标') + '</span> 每段 ' + shotCappedM + (infCapM ? '（逐发上限 ' + infCapM + '）' : '') + ' × ' + shotsN + ' 发 = ' + (infCapM ? '最高 ' + (shotsN * shotCappedM) : (shotsN * dmgM)) + ' · 命中 ' + Math.round(t.hitChance) + '% → 期望 <b>' + expH.toFixed(1) + '</b> 发中 / 约 ' + (expH * shotCappedM).toFixed(1) + ' 总伤' + (armorM ? '（对甲 ' + armorM + ' 后每段 ' + bodyM + '）' : ''));
        });
        multiPreviewLine = '<div class="w-meta multi-preview">' + UI.icon('target') + ' 速射预览：' + mpParts.join(' · ') + ' —— 每段单独掷命中、单独扣护盾/护甲；一段击毁后余段不结算；一次攻击只耗 ' + w.apCost + ' AP / 1 发弹药，只触发一次警戒/后坐力/交叉。' + (w.targets.some(function (t) { var tu0 = WG.getUnit(G, t.targetUid); return tu0 && UI.isInfantry && UI.isInfantry(tu0); }) ? ' <b>v0.38 逐发步兵上限</b>：多段对步兵每发单独 min(每发伤害, cap)，总伤可超 cap（可灭队）；范围伤害不吃 cap。' : '') + '</div>';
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
            if (ePv.wouldOverdraw) txtA = '护盾过载：盾→0 · 身体 −' + ePv.bodyAfterOverdraw + '（自动透支保命：下次 AP −2 / 闪避减半 1 回合；v0.71 起任意致命伤害均可触发）';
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
        else if (isOverwatchOnlyW) { disabled = true; label = '只能警戒'; title = '该武器只能警戒射击，不能主动开火（overwatchOnly；v0.36 天谴者近防炮）：攻击目标列表为空；alwaysOverwatch 让它每回合自动处于警戒，敌方移动 / 转场 / 导弹自动拦截照常。'; }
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
      if (isMeleeDefW) tags += ' <span class="cost-chip sword" title="近战武器（melee:true）：基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP；移动后下一次近战 −' + meleeDiscRuleW + '；必中 / 对舰无视盾 / 无限；v0.33：近战只打同层（地面近战打不到空中/太空；远程跨层不变）">近战 · 只打同层</span>';
      else if (isMeleeLayerW) tags += ' <span class="cost-chip sword" title="近战武器（v0.33：melee:true 或 range≤1）：只能攻击与攻击者同一层的目标（地面近战打不到空中/太空；空中/太空近战也打不到地面/另一层；同层照旧）；远程跨层不变">近战 · 只打同层</span>';
      if (wd.entangle) tags += ' <span class="cost-chip danger" title="纠缠（v0.39）：命中后目标被本机器人纠缠；目标主动远离 → 机器人立即用机器人群高精度警戒射击（命中 +20、不吃警戒 −10；每台每回合 1 次；顶替普通警戒不双重）；机器人移动 / 被毁 / 目标远离解除；强制位移不触发">纠缠</span>';
      if (isLaser) tags += ' <span class="cost-chip laser" title="激光：目标无掩体时必中；有掩体按普通公式；烟幕不再挡激光，但激光伤害 −75%">激光</span>';
      if (isAntiAir) tags += ' <span class="cost-chip aa" title="专业防空武器：对空中目标伤害高（数值已直接写在伤害上，不额外乘伤）；仍受对空高度限制">防空</span>';
      if (isMissile) tags += ' <span class="cost-chip missile" title="导弹：命中后溅射半径内所有单位；可被刀劈导弹——直击 0、仅受范围伤害">导弹</span>';
      if (splashV > 0 && splashV2) tags += ' <span class="cost-chip fire" title="范围伤害（v0.70）：中心直击；周围每格按半径伤害；范围内每个单位各自按自己命中率掷；压到多格叠加；中心未中仍结算；不吃步兵 cap、不加压制">范围 ' + splashVals.map(function (v, i) { return '半径' + (i + 1) + ' ' + v; }).join(' / ') + ' · 每单位各自掷</span>';
      else if (splashV > 0) tags += ' <span class="cost-chip fire" title="普通攻击范围伤害（v0.32）：命中后半径内所有单位（含主目标/友军/射手自己）吃范围伤害；与范围重叠每多 1 格 +' + splashBonusPct + '%（不设上限，直击不放大）；范围伤害不吃步兵 cap、不加压制">范围 ' + splashV + ' · 重叠 +' + splashBonusPct + '%/格</span>';
      if (isPassThroughW) tags += ' <span class="cost-chip gold" title="穿过目标（v0.32，passThrough:true）：攻击后落到目标对侧第一个合法落点；无合法落点则只攻击不穿过；不消耗 AP、不触发警戒、不改 moved/朝向">穿过目标</span>';
      if (wd.alwaysOverwatch === true) tags += ' <span class="cost-chip gold" title="永远警戒（v0.29，武器级 alwaysOverwatch）：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填；开火不改变 unit.overwatch">永警戒</span>';
      if (recoilV > 0) tags += ' <span class="cost-chip recoil" title="后坐力：开火后沿反方向后退 ' + recoilV + ' 格（命中与否）；无合法格则原地">后坐力 ' + recoilV + '</span>';
      if (isAngelKiller) tags += ' <span class="cost-chip ak" title="天使歼击炮：命中天使时若伤害 > 剩余护盾/2 → 护盾过载（盾→0；身体 = 伤害 − 盾/2，不扣甲）；过载后的身体伤害若致死会触发天使透支；v0.71 起任意致命伤害均可触发（不仅 AK）">天使歼击</span>';
      if (isCiws) tags += ' <span class="cost-chip ciws" title="近防炮（CIWS）：警戒射击优先使用；不吃警戒射击 −10 命中减益；弧 360° / 短射程">近防炮</span>';
    if (isOverwatchOnlyW) tags += ' <span class="cost-chip gold" title="仅警戒（overwatchOnly，v0.36）：只能警戒射击，不能主动开火；攻击目标列表为空；alwaysOverwatch 使其每回合自动警戒；转场导弹自动拦截照常">仅警戒 · 不能主动开火</span>';
      if (isMulti) tags += ' <span class="cost-chip shots" title="速射多段：每次攻击 ' + shotsN + ' 发 × 每段 ' + (Number(wd.damage) || 0) + ' 伤害（总 ' + (shotsN * (Number(wd.damage) || 0)) + '）；每发单独掷命中、单独扣护盾/护甲；一段击毁后余段不结算；只耗 1 AP / 1 发弹药，只触发一次警戒/后坐力/交叉">速射 ' + (Number(wd.damage) || 0) + '×' + shotsN + '=' + (shotsN * (Number(wd.damage) || 0)) + '</span>';
      if (hasCooldown) tags += ' <span class="cost-chip cd' + (cdActive ? ' on' : '') + '" title="冷却 ' + wd.cooldown + '：发射后下一轮不能再次射击">冷却 ' + wd.cooldown + (cdActive ? '（' + (w.cdUntil === G.round ? '本轮禁射' : '下一轮禁射') + '）' : '') + '</span>';
      if (isAutoHitW) tags += ' <span class="cost-chip gold" title="必中（v0.14）：命中=100，不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向">必中</span>';
      if (isIgnShieldW) tags += ' <span class="cost-chip ak" title="对战舰无视护盾（v0.14）：对 ship 目标伤害直接扣 HP（护盾保留；装甲仍生效）；对非舰船正常结算">对舰无视盾</span>';
      if (isUnlimW) tags += ' <span class="cost-chip gold" title="无限使用（v0.14 / v0.61 合成人近战）：有 AP 即可无限次使用（不占 weaponUsed；每次仍耗 AP；合成人铁壁/灵能者/工程师的近战与贴身武器不限次数，天使原本无限；机器人纠缠仍单次；每次消耗按武器卡 AP' + (isMeleeDefW ? '；近战基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP，移动后下一次近战 −' + meleeDiscRuleW : '') + '）">无限</span>';
      if (wd.crossArena) tags += ' <span class="cost-chip cp" title="跨战场（v0.13）：只打轨道上的敌方战舰（ship）；Angel / 战机不是战舰；设施每回合开始先手自动开火">跨战场</span>';
      if (Number(wd.knockback) > 0) tags += ' <span class="cost-chip gold knockback" title="击退（v0.61，重盾冲撞）：命中且目标存活 → 沿攻击者→目标方向推 ' + Number(wd.knockback) + ' 格；遇阻/地图边缘则尽量推（能推几格算几格）；不推自动炮塔/设施；不触发警戒/纠缠；可把占点单位推离据点；日志【击退】">击退 ' + Number(wd.knockback) + ' 格</span>';
      if (wd.targets && wd.targets.length === 1 && wd.targets[0] === 'space') tags += ' <span class="cost-chip" title="仅可攻击太空（space）目标">仅太空</span>';
      if (!ammo.infinite) tags += ' <span class="cost-chip ammo' + (ammoZero ? ' empty' : '') + '" title="有限弹药：整场累计，开火消耗 1，不随阶段恢复">弹药 ' + ammo.left + '/' + ammo.max + '</span>';
      if (used) tags += ' <span class="cost-chip">本次已用</span>';
      var notes = '';
      if (wd.crossArena) notes += '<div class="w-note cross">' + UI.icon('shield') + '跨战场（v0.13）：只打轨道上的敌方<b>战舰</b>（<code>ship</code>；Angel / 战机不是战舰）；轨道防御设施每回合开始时<b>先手自动开火 1 次</b>（不耗 AP；目标优先旗舰 → orbitPower → HP；无舰不开火）；命中按该武器公式、伤害走正常护盾/甲/击沉结算；ignoreCover；被毁后不再射击。</div>';
      else if (w.apCost === 0 || wd.apCost === 0) notes += '<div class="w-note ap0">' + UI.icon('zap') + '<b>0 AP 武器（v0.13）</b>：开火不耗 AP；每门武器每次激活可开火 1 次；战舰可在同一次激活里<b>依次打出所有武器、打不同目标</b>；配合「移动耗 AP（v0.26；战舰每回合首次移动免费，之后每次 1 AP）」，可移动后全武器开火；AP 仍用于技能（战舰无技能）。</div>';
      if (isMulti) notes += '<div class="w-note shots">' + UI.icon('target') + '速射多段（v0.10）：每次攻击 <b>每段 ' + (Number(wd.damage) || 0) + ' 伤害 × ' + shotsN + ' 发 = ' + (shotsN * (Number(wd.damage) || 0)) + '</b>；<b>每发单独掷命中、单独扣护盾/护甲</b>（一段击毁后余段不结算）；结果/日志会写「' + shotsN + ' 发中 Y 发」与逐段/总伤；一次攻击只耗 ' + w.apCost + ' AP / 1 发弹药，只触发一次警戒 / 后坐力 / 交叉方向；压制按一次攻击计（不按命中数翻倍）。<b>v0.38 对步兵逐发上限</b>：每发单独 min(每发伤害, cap)，总伤可超过 cap（多枪可灭队）；单发高伤仍只 cap；范围伤害不吃 cap。</div>';
      if (isLaser) notes += '<div class="w-note laser">' + UI.icon('zap') + '激光：目标无掩体时必中（100%）；有掩体按普通公式。烟幕不再硬挡激光——烟幕内目标仍可被命中，但激光伤害 −75%（按掩体 2 计命中）。</div>';
      if (isShipU && wd) notes += '<div class="w-note aa">' + UI.icon('target') + '<b>舰船火力（v0.19）</b>：对<b>空中 / 太空</b>目标命中 <b>+10</b>（原 +20；v0.15 为 +30；已计入目标命中率）；Angel 太空闪避 75 仍按命中公式计算（不因 +10 直接归零/必中）；对地面目标不加。</div>';
      if (steadyValU > 0) notes += '<div class="w-note steady">' + UI.icon('target') + '<b>稳态射击（steadyAim，v0.26）</b>：本回合<b>未移动</b> → 命中 <b>+' + steadyValU + '</b>（当前' + (steadyOnU ? '生效' : '已失效') + '；已计入目标命中率/预览）；本回合一旦移动（任意一次，含免费舰移）即失效；目标列表标「未移动 +' + steadyValU + '」/「steadyAim 失效」。</div>';
      if (UI.closeRangeOf(wd)) { var crNote = UI.closeRangeOf(wd); var crNoteMode = crNote.auto ? '自动/通用规则' : '自定义覆盖'; notes += '<div class="w-note close-range">' + UI.icon('target') + '<b>抵近射击：≤' + crNote.range + ' 格命中 +' + crNote.bonus + '</b>（v0.61 · ' + crNoteMode + '；目标在 ≤' + crNote.range + ' 格内 → 命中 +' + crNote.bonus + '，已计入命中率/预览；目标列表标「抵近 +' + crNote.bonus + '（已生效/未生效）」+ 自动/自定义）；按占格最近距离判断；与稳态射击 / 圣裁等加成都叠加。' + (crNote.auto ? '自动规则：range=max(1,round(射程/4))，bonus=clamp(round(20−(基础命中−40)×10/60),10,20)（40%→+20，100%→+10）；不适用于间射/近战/有最小射程武器。' : '显式 closeRangeAccuracy 优先于自动规则。') + '</div>'; }
      if (wd && wd.angelBane) { var baneAccN = wd.angelBane.accuracyBonus != null ? wd.angelBane.accuracyBonus : 20; var baneApN = wd.angelBane.apPenalty != null ? wd.angelBane.apPenalty : 0; var baneMultN = wd.angelBane.nonAngelMult != null ? wd.angelBane.nonAngelMult : null; notes += '<div class="w-note bane">' + UI.icon('target') + '<b>圣裁（angelBane，v0.57）</b>：对<b>天使之羽</b>命中 <b>+' + baneAccN + '</b>' + (baneMultN != null && Number(baneMultN) < 1 ? '；对<b>非天使</b>目标伤害 <b>×' + baneMultN + '</b>（命中 +' + baneAccN + ' 仅对天使；两种加成都已计入目标命中/伤害预览）' : '；对<b>非天使</b>目标<b>不减伤</b>（v0.57 已移除 nonAngelMult ×0.25；命中 +' + baneAccN + ' 仍仅对天使）') + (wd.ignoreInfantryCap ? '；<b>无视步兵/机器人单次上限</b>（<code>ignoreInfantryCap</code>：20 点全额打下去，不再吃单次 5/12 上限）' : '') + '；<b>圣印</b>：命中天使 → 其下次激活 AP−' + baneApN + '（同轮最多累计 −2；下次激活开始时扣 AP 并清零；日志【圣印】）；本武器 ' + (wd.apCost != null ? wd.apCost : 1) + ' AP。</div>'; }
      if (isFighterU) notes += '<div class="w-note fighter">' + UI.icon('target') + '<b>空天战机（v0.17）</b>：本次移动后比起点更接近目标 → 对该目标命中 <b>+15</b>；本次移动后比起点更远离的敌方单位，在你下次移动前对你 <b>−20 命中</b>（目标列表标「接近 +15」/「被远离 −20」；命中率已计入）；武器较弱，主要靠<b>交叉火力支援</b>。</div>';
      if (isAutoHitW) notes += '<div class="w-note auto">' + UI.icon('target') + '<b>必中（v0.14）</b>：命中 = 100；不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向（必中仍可被「刀劈导弹」等特例处理）。</div>';
      if (isIgnShieldW) notes += '<div class="w-note ign">' + UI.icon('shield') + '<b>对战舰无视护盾（v0.14）</b>：若目标是战舰（<code>ship</code>），伤害<b>直接扣 HP</b>（护盾保留；装甲仍生效）；对非舰船目标正常结算。</div>';
      if (isUnlimW) notes += '<div class="w-note unlim">' + UI.icon('zap') + '<b>无限使用（v0.14 / v0.61 合成人近战）</b>：只要还有 AP 就能不限次数使用（<b>不占 weaponUsed</b>；每次仍耗武器卡 AP' + (isMeleeDefW ? '：近战基础 ' + (wd.apCost != null ? wd.apCost : 2) + ' AP，移动后下一次近战 −' + meleeDiscRuleW : '') + '）；<b>合成人（铁壁 / 灵能者 / 工程师 / 天使）的近战 / 贴身（range≤1）武器不限次数</b>（v0.61：铁壁重盾冲撞 / 近身格斗、灵能者 / 工程师近身格斗、天使原本无限）；<b>机器人（robot）纠缠仍是单次</b>，不在此列；AP ' + apMax + ' 时可连用多次；不触发「本次已用」。</div>';
      if (Number(wd.knockback) > 0) notes += '<div class="w-note knockback">' + UI.icon('move') + '<b>击退 ' + Number(wd.knockback) + ' 格（v0.61，重盾冲撞）</b>：<b>命中且目标存活</b>后，把目标<b>沿「攻击者 → 目标」方向推 ' + Number(wd.knockback) + ' 格</b>；路径遇阻（单位/不可通行地形）或到达地图边缘 → <b>尽量推，能推几格算几格，不能推则原地</b>；<b>不推自动炮塔 / 设施</b>（结构物不受击退）；<b>不触发警戒、不触发纠缠</b>；可把站在据点上的敌方单位推离据点（回合末结算时不再占点）；日志前缀【击退：… 被推至 (x,y)，N 格】/【击退：… 前方受阻，未能移动】。</div>';
      if (isMeleeDefW) notes += '<div class="w-note melee-cost">' + UI.icon('sword') + '<b>近战与行动点（v0.27）</b>：本武器基础 <b>' + (w.baseApCost != null ? w.baseApCost : (wd.apCost != null ? wd.apCost : 2)) + ' AP</b>' + (w.meleeDiscount > 0 ? '；<b>移动后下一次近战 −' + w.meleeDiscount + ' → 本次 ' + w.apCost + ' AP</b>（只作用于下一次行动，再移动可刷新）' : '；<b>移动后下一次近战 −' + meleeDiscRuleW + '</b>：移动后下一次行动若用近战武器 → 本次 −' + meleeDiscRuleW + ' AP（只作用于下一次行动；远程 / 技能 / 转向 / 警戒 / 转场会消耗折扣；再移动刷新；AP ' + apMax + ' 时「移动 1 AP + 近战 ' + Math.max(0, (w.baseApCost != null ? w.baseApCost : 2) - meleeDiscRuleW) + ' AP」可连做两次；原地近战每次 ' + (w.baseApCost != null ? w.baseApCost : 2) + ' AP）') + '；必中 / 对舰无视盾 / 无限使用照旧。</div>';
      if (!isMeleeDefW && !(Number(wd.range != null ? wd.range : 1) <= 1)) notes += '<div class="w-note adj-ranged">' + UI.icon('alert') + '<b>相邻远程 −' + adjRuleW + '（v0.27）</b>：若你与任一<b>敌方单位相邻</b>（含同格）而目标<b>不是贴身敌人</b> → 命中 <b>−' + adjRuleW + '</b>（已计入目标命中率 / 预览）；目标就是贴身敌方单位时不扣；必中 / 激光打无掩体 100% 不受影响；同战场按最近格距判定。</div>';
      if (isInfU) notes += '<div class="w-note inf">' + UI.icon('users') + '<b>步兵火力下降（v0.14）</b>：当前 HP ' + u.hp + ' / ' + u.maxHp + ' → 火力 <b>' + infFirePctU + '%</b>（0.5 + 0.5 × HP / maxHP）；每段基础 ' + (Number(wd.damage) || 0) + ' → <b>' + effShotD + '</b>（round，至少 1）；命中 / 精度不变；多段每段同缩放。</div>';
      if (isAngelKiller) notes += '<div class="w-note ak">' + UI.icon('target') + '天使歼击炮：对天使之羽命中时——若伤害 &gt; 剩余护盾/2：<b>护盾过载</b>（盾→0；身体伤害 = 伤害 − 剩余护盾/2，不再减护甲）；否则普通护盾结算。天使身体伤害会致死时自动<b>透支灵能</b>保命：身体伤害减半、下次 AP −2、闪避减半 1 回合；不致死时不透支。<b>v0.71：任意致命伤害（不仅天使歼击炮）都会触发透支</b>（扣完护盾/护甲后判定，每个致命事件各一次、可多次累计；仍可能死亡）。对非天使正常结算；高萌会优先压制载炮单位。</div>';
      if (isOverwatchOnlyW) notes += '<div class="w-note warn">' + UI.icon('alert') + '<b>仅警戒 · 不能主动开火（v0.36，overwatchOnly）</b>：本武器<b>不能主动攻击</b>——攻击目标列表为空、合法武器排除、预览 / 攻击会报「只能警戒射击，不能主动开火」；<b>只能警戒射击</b>：普通警戒 / 永远警戒（alwaysOverwatch）/ 转场导弹自动拦截照常；天谴者只有这一门近防炮，靠轨道轰炸 / 轨道激光支援地面，需要保护。</div>';
    if (isCiws) notes += '<div class="w-note ciws">' + UI.icon('shield') + '<b>近防炮（CIWS，v0.14）</b>：每发 <b>' + (Number(wd.damage) || 0) + ' 伤 × ' + shotsN + ' 发 = ' + ((Number(wd.damage) || 0) * shotsN) + '</b>（主战坦克主炮威力 × ' + shotsN + '）；' + (wd.accuracy || 0) + '%；r' + (wd.range != null ? wd.range : '?') + '；arc ' + (wd.arc != null ? wd.arc : 360) + '°；对空 / 对地；0 AP；近程点防御——<b>警戒射击优先使用</b>，不吃警戒射击 −10 命中惩罚（普通武器仍 −10）；一轮一次警戒。</div>';
      if (cdActive) notes += '<div class="w-note warn">' + UI.icon('alert') + '武器冷却中：发射后下一轮禁射（' + (w.cdUntil === G.round ? '本轮' : '下一轮') + '不能开火；至第 ' + (w.cdUntil + 1) + ' 轮恢复）。</div>';
      if (isAntiAir) notes += '<div class="w-note aa">' + UI.icon('target') + '专业防空：可攻击空中目标，以及本轮从太空降下、处于「下降中」的地面单位（掩体按 0、无视地面视线阻挡）；不额外乘伤。</div>';
      if (splashV > 0 && splashV2) notes += '<div class="w-note splash-overlap">' + UI.icon('target') + '<b>范围伤害（v0.70）</b>：中心格只掷直击；周围半径 ' + splashR + ' 每格伤害为 <b>' + splashVals.map(function (v, i) { return '半径' + (i + 1) + ' ' + v; }).join(' / ') + '</b>；<b>范围内每个单位</b>（含主目标占格压到溅射格、友军、射手自己）各自按自己的命中率掷；<b>压到多格就叠加多格伤害</b>；<b>中心没中时范围仍照算</b>；范围不吃步兵逐发上限、不加压制。每发范围独立' + (shotsN > 1 ? '（本武器 ' + shotsN + ' 发逐发各算一次）' : '') + '。</div>';
      if (splashV > 0 && !splashV2) notes += '<div class="w-note splash-overlap">' + UI.icon('target') + '<b>普通攻击范围伤害（v0.32）</b>：命中后在目标锚点格产生半径 <b>' + splashR + '</b> 的范围伤害（基础 <b>' + splashV + '</b>）：范围内<b>所有单位</b>（含主目标本人、友军、敌军、<b>射手自己</b>若在范围内）都吃；<b>与范围重叠每多 1 格伤害 +' + splashBonusPct + '%</b>（不设上限；' + splashOvTxt + '；基础 ' + splashV + ' → ' + [1, 2, 3, 7].map(function (n) { return (UI.splashOverlapDamage ? UI.splashOverlapDamage(G, splashV, n) : Math.max(1, Math.round(splashV * (1 + (splashBonusPct / 100) * (n - 1))))); }).join(' / ') + ' 伤）；<b>只放大范围伤害，直击不放大</b>；主目标先吃直击、再吃一份范围伤害；<b>范围伤害不吃步兵 cap、不加压制</b>；空中命中（目标 air/space 或转场）时<b>目标以外的地面单位不吃</b>；打地面目标则范围内全吃；未命中不触发。</div>';
      if (wd.noOverwatch) notes += '<div class="w-note no-ow">' + UI.icon('eye') + '<b>不可警戒（v0.73，noOverwatch）</b>：本武器不能主动进入警戒、也不参与自动警戒射击；同单位其他武器仍可正常警戒。</div>';
      if (wd.turnPenalty) notes += '<div class="w-note turn-pen">' + UI.icon('alert') + '<b>转向命中 −' + (Number(wd.turnPenalty) || 0) + '（v0.73，仅本武器）</b>：本武器开火时额外 −' + (Number(wd.turnPenalty) || 0) + ' 命中（普通转向 −15 不连带；瞄准 +40 仍按正常顺序相加）。</div>';
      if (G.rules && G.rules.strayFire === true) notes += '<div class="w-note stray">' + UI.icon('target') + '<b>误击（v0.73，strayFire）</b>：本次攻击若有<b>未命中的弹</b>，未命中会沿延长线误伤最近战舰：沿「攻击者→原目标」延长线、在原目标后方最多 4 格（且仍在本武器射程内）的战舰（敌我皆可）中取最近一艘，每发未命中弹各掷一次（对该舰正常命中率 −10）；命中按单发直击伤害结算，<b>不结算范围/压制/过载/命中后效果</b>；误击击沉的击沉 VP 归其对手；日志带【误击】。</div>';
      if (isAngelKiller) notes += '<div class="w-note ak-aim">' + UI.icon('target') + '<b>天使歼击炮 · 瞄准（v0.73）</b>：陆地炮车基础 25 命中，需先「<b>瞄准</b>」（1 AP / 0 CP）目标（同一战场地面、60° 射界内、射程内、有视线、未上跳帮）→ 对该目标下一次本武器开火 <b>+40</b>；瞄准后转向/移动/目标离开 60° 射界/目标被毁即失效，重新瞄准；发射本武器后无论是否命中/目标均消耗（只打自卫机枪不消耗）；目标暂时离开射程但仍在射界内不失效。太空天使歼击舰<b>没有瞄准流程</b>；命中 70 不变。射界 60°、不可警戒、转向 −30。</div>';
      if (G.rules && G.rules.spaceBlocking === true) notes += '<div class="w-note space-block">' + UI.icon('orbit') + '<b>太空阻挡（v0.72）</b>：仅轨道/太空层——从你的锚点到目标锚点的连线若经过其他<b>战舰单位</b>（含裂星炮船 / 缴获舰）或<b>舰骸</b>（不含双方自身占格）→ 该目标不可选/不可命中；贴脸或相邻（中间无格）不受阻挡；攻击者/目标自身不阻挡。旧“穿骸 −40”已改为不可攻击（旧快照保留旧规则）。</div>';
      if (isMissile) notes += '<div class="w-note missile">' + UI.icon('target') + (splashV2 ? '导弹：可被「刀劈导弹」→ 该发中心直击 0，<b>每发范围照常独立结算</b>（单格目标在中心不会吃到自身范围；多格目标按占格）。</div>' : '导弹：可被「刀劈导弹」→ 直击 0、仅受范围伤害（命中但直击被劈开，范围照旧结算；未命中不触发）。</div>');
    if (isMissile && shotsN > 1) notes += '<div class="w-note missile">' + UI.icon('target') + (splashV2 ? '<b>导弹巢（v0.70，' + shotsN + ' 发逐发）：</b>每发各掷一次中心直击（命中 ' + (Number(wd.damage) || 0) + '）；<b>每发都产生一套独立范围</b>（半径1 ' + (splashVals[0] != null ? splashVals[0] : (Number(wd.splash) || 0)) + '；范围单位各自按自己命中率掷；多格叠加；中心没中范围照算）。不是旧口径（逐发直击 + 逐发范围），也不是速射多段。</div>' : '<b>导弹巢（v0.69）：' + shotsN + ' 次命中掷骰（几乎必中一次）；命中后只结算 <b>1 次 ' + (Number(wd.damage) || 0) + ' 直击 + 1 次 ' + (Number(wd.splash) || 0) + ' 溅射</b>（半径 ' + (wd.splashRadius != null ? wd.splashRadius : 1) + '）；导弹不拆 ' + shotsN + ' 段伤害，不是速射多段。</b></div>');
      if (isMeleeLayerW) notes += '<div class="w-note melee-layer">' + UI.icon('sword') + '<b>近战只打同层（v0.33）</b>：本武器是近战（<code>melee:true</code> 或 <code>range ≤ 1</code>）——只能攻击与攻击者<b>同一层</b>的目标：地面近战打不到空中 / 太空；空中 / 太空近战也打不到地面 / 另一层；同层照旧（地面→地面、空中→空中、太空→太空）；<b>远程（range&gt;1 且非 melee）跨层不变</b>；<code>targets</code> 保留，不靠改 targets 实现。</div>';
      if (wd.entangle) notes += '<div class="w-note entangle">' + UI.icon('target') + '<b>纠缠（v0.39）</b>：1 伤 × 5 枪 / 80% / 近战 / 压制 0；<b>命中（至少 1 发）且目标存活</b> → 目标被本机器人纠缠（<code>entangledBy</code> 记录）。目标<b>主动移动</b>时，每一步比较与机器人锚点距离：<b>距离变大</b>才算远离 → 本机器人立即用「机器人群」做一次<b>高精度警戒射击</b>（命中 <b>+' + (Number(w.entangleAccuracyBonus != null ? w.entangleAccuracyBonus : 20) || 20) + '</b>；不吃警戒 −10）；<b>每台机器人每回合 1 次</b>；若已在警戒，这次反应<b>顶替普通警戒、不双重射击</b>；无论是否开出这一枪，该机器人对目标的纠缠解除；<b>机器人主动移动 / 被毁</b>解除其全部纠缠；目标靠近 / 绕行 / 不移动不触发、不解除；强制位移（后坐力 / 陨星 / 传送）不触发；反应不耗 AP / 不占激活 / 不置 weaponUsed；缠结不跨回合自动清（每回合仍最多 1 次）。</div>';
      if (isPassThroughW) notes += '<div class="w-note pass-through">' + UI.icon('move') + '<b>借过一下（v0.32）</b>：伤害 ' + (Number(wd.damage) || 6) + ' / <b>' + (wd.apCost != null ? wd.apCost : 1) + ' AP</b> / 必中 / 无压制 / 无限；<b>移动后下一次近战 −' + meleeDiscRuleW + ' → 本次 ' + Math.max(0, (wd.apCost != null ? wd.apCost : 1) - meleeDiscRuleW) + ' AP</b>（只作用于下一次行动，与斩舰刀斩击共用同一个折扣；再移动刷新；其他行动会消耗）；<b>攻击后穿过目标</b>：沿天使→目标方向跳过目标，落到<b>对侧第一个合法落点</b>（不消耗 AP、不触发警戒、不额外算移动、不改 moved 与朝向）；<b>无合法落点（边角 / 被占 / 地形不可入）→ 只攻击、不穿过</b>，仍可正常使用；目标被击毁仍按原位置照常穿过；同格自伤时不穿；<b>穿过后位置 = 目标对侧第一个合法格</b>（地图上你会出现在目标另一侧）。</div>';
      if (wd.alwaysOverwatch === true) notes += '<div class="w-note aa-transit">' + UI.icon('target') + '<b>防空导弹 · 永远警戒（v0.29）</b>：本武器自带 <code>alwaysOverwatch</code>——<b>无需开警戒、不占 AP</b>，敌方进入射程即自动警戒射击（−10 命中）；<b>每阶段 1 发</b>，<b>自己行动结束后 / 下一轮重新装填</b>；开火不改变 / 不消耗 <code>unit.overwatch</code>；<b>任何形态 / 层间转场</b>（ground↔air / air↔space / ground↔space 等，视为经过空中）都会触发（目标视为经过空中、忽略 LOS 与领域限制；命中被刀劈 → 仅范围伤害 ' + splashV + '；空中溅射不伤地面单位）；普通移动警戒照旧。</div>';
      else if (hasAlwaysOvWU) notes += '<div class="w-note aa-transit">' + UI.icon('target') + '<b>本武器不享受永远警戒（v0.29）</b>：仍需花 <b>1 AP</b> 进入普通警戒（<code>unit.overwatch</code>）后才能在敌方移动 / 转场时警戒射击；与同单位自带永警戒的防空导弹分开：导弹无需开警戒、每阶段 1 发，本武器要开警戒、普通警戒规则（一轮一次）。</div>';
      if (recoilV > 0) notes += '<div class="w-note recoil">' + UI.icon('move') + '后坐力：开火后（无论命中）向反方向后退 ' + recoilV + ' 格；被挡住则原地不动。</div>';
      if (ammoZero) notes += '<div class="w-note warn">' + UI.icon('alert') + '弹药已耗尽：整场不再恢复，后续阶段也不能使用。</div>';
      html += '<div class="weapon-row' + (used ? ' is-used' : '') + (ammoZero ? ' is-empty-ammo' : '') + (isTargeting ? ' is-targeting' : '') + '">' +
        '<div class="w-main"><div class="w-name">' + UI.esc(wd.name || '武器') + tags + '</div>' +
        '<div class="w-meta">' + meta + '</div>' + targetsLine + duelPreviewLine + wsPreviewLine + wsAreaPreviewLine + multiPreviewLine + akPreviewLine + notes + '</div>' + btn + '</div>';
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
      /* v0.36：每回合次数（usesPerRound）——读 unit.roundUses 显示本轮剩余；回合开始重置 */
      if (ab.usesPerRound != null) {
        var usedRUC = Number((u.roundUses && u.roundUses[a.id]) || 0);
        var perRUC = Math.max(0, Number(ab.usesPerRound) || 0);
        var leftRUC = Math.max(0, perRUC - usedRUC);
        cost += '<span class="cost-chip ' + (leftRUC > 0 ? 'gold' : 'fire') + '" title="每回合（不是每阶段）最多 ' + perRUC + ' 次；本轮已用 ' + usedRUC + ' / ' + perRUC + ' 次；回合开始重置；不同船各自计数">本轮剩余 ' + leftRUC + ' / ' + perRUC + ' 次</span>';
        if (!ab.cpCost) cost += '<span class="cost-chip cp" title="0 CP（v0.36）">0 CP</span>';
      }
      if (ab.effect === 'launchFighter') {
        cost += '<span class="cost-chip fire" title="消耗 1 点机库（航母当前机库 ' + carrierHangarU + '；初始 6）">消耗 1 机库</span>';
        cost += '<span class="cost-chip" title="落点：航母周围 1–2 格合法空格（优先相邻；放不下 / 机库 0 / 本轮已用 / AP 不足 → 不可用并显示原因）">周围 1–2 格空格</span>';
        cost += '<span class="cost-chip" title="当前机库剩余">机库 ' + carrierHangarU + '</span>';
      }
      if (ab.effect === 'boardShip') {
        cost += '<span class="cost-chip fire" title="跳帮（v0.56）：2 AP / 0 CP / 射程 1；目标为邻近且已损失 HP 严格大于最大HP的 1/4 的敌方战舰（不再要求近战累计）；成功后清空并转联合体控制">跳帮</span>';
        cost += '<span class="cost-chip" title="射程 1：目标战舰须在 1 格内">射程 1</span>';
        cost += '<span class="cost-chip gold" title="目标门槛：该舰已损失 HP > 最大 HP × 1/4（0.25；等价于当前剩余 HP < 最大HP×3/4；最大100 → 损失26即可；实时按当前 HP 判断，不看近战累计）；不达标不可用">已损失HP > 最大HP×1/4</span>';
        cost += '<span class="cost-chip cp" title="每艘舰只可被跳帮一次">每舰一次</span>';
      }
      if (ab.effect === 'clearedShipStrike') {
        cost += '<span class="cost-chip fire" title="只有被清空、转联合体控制的战舰可以发动；舰骸不能这样用">清空舰专用</span>';
        if (ab.requiresAngel) {
          cost += '<span class="cost-chip gold" title="需要同战场 1 格内有己方天使之羽；即使该天使本阶段已经结束激活也可以；本舰 AP 必须为 0">需相邻天使（已结束激活也可）</span>';
          cost += '<span class="cost-chip" title="1 CP 由高萌联合体支付；天使 0 AP；本舰 AP 必须已为 0；舰骸不可以">仅清空舰 · 非舰骸</span>';
        } else {
          cost += '<span class="cost-chip" title="本舰自己的 1 AP；只能在本方行动阶段、本舰仍可行动时发动；不需要天使">自舰 1 AP</span>';
        }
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
      if (ab.effect === 'salvageTurret') {
        cost += '<span class="cost-chip fire" title="旧 v0.34 废物利用：目标为舰骸格；消耗该格舰骸 → 原地自动炮塔（v0.35 起改为布置自动炮塔 + 废物利用充能）">舰骸格 · 距离 ≤' + (ab.range != null ? ab.range : 1) + '</span>';
        cost += '<span class="cost-chip gold" title="旧 v0.34 效果：消耗该格舰骸（地形恢复平原）→ 原地生成自动炮塔（Apex）；旧存档兼容">消耗舰骸 → 自动炮塔（旧）</span>';
      }
      if (ab.effect === 'deployTurret') {
        var chCostC = ab.chargeCost != null ? ab.chargeCost : 1;
        cost += '<span class="cost-chip gold" title="消耗 ' + chCostC + ' 点工程师充能（v0.35）；当前充能 ' + chargeNowU + ' / ' + chargeMaxU + '；没有充能不能用">消耗 ' + chCostC + ' 充能</span>';
        cost += '<span class="cost-chip fire" title="目标：当前地面战场内距离 ≤' + (ab.range != null ? ab.range : 1) + ' 的空格（未被同层单位占用、地形可入；可以是舰骸格）；不改地形">相邻空格 · 可含舰骸</span>';
        cost += '<span class="cost-chip" title="不改地形：舰骸保留；炮塔在舰骸格自动获得舰骸掩体（cover 2，命中 −16）">不改地形</span>';
      }
      if (ab.effect === 'salvageCharge') {
        var chGainC = ab.chargeGain != null ? ab.chargeGain : 1;
        cost += '<span class="cost-chip fire" title="目标：当前地面战场内距离 ≤' + (ab.range != null ? ab.range : 1) + ' 的舰骸地形（wreck）格；即使该格有单位（含炮塔）也可回收；不清除舰骸">舰骸格 · 距离 ≤' + (ab.range != null ? ab.range : 1) + '</span>';
        cost += '<span class="cost-chip gold" title="回收零件：充能 +' + chGainC + '（封顶 ' + chargeMaxU + '）；不清除舰骸；满 ' + chargeMaxU + ' 不可用">充能 +' + chGainC + '（上限 ' + chargeMaxU + '）</span>';
        cost += '<span class="cost-chip" title="v0.35：废物利用不再生成炮塔、不再清除舰骸；炮塔由「布置自动炮塔」放置">不清除舰骸</span>';
      }
      if (ab.effect === 'moveBoost') {
        var mvApC = ab.moveAP != null ? ab.moveAP : 2, mvEvC = ab.evasionBonus != null ? ab.evasionBonus : 20;
        cost += '<span class="cost-chip gold" title="获得 ' + mvApC + ' 点只能用于移动的额外行动点（不能攻击 / 技能 / 转向；优先于普通 AP 扣除）">额外移动 AP +' + mvApC + '</span>';
        cost += '<span class="cost-chip gold" title="额外移动 AP 用完之前闪避 +' + mvEvC + '（在过载 / 同格减益之后相加）；用完后加成结束">闪避 +' + mvEvC + '</span>';
        cost += '<span class="cost-chip" title="0 AP / ' + (ab.cpCost != null ? ab.cpCost : 1) + ' CP / 冷却 ' + (ab.cooldown != null ? ab.cooldown : 1) + '；激活结束时剩余额外移动 AP 清零（不跨回合）">仅移动</span>';
        if (moveBonusAPU > 0) cost += '<span class="cost-chip gold" title="生效中：剩余额外移动 AP ' + moveBonusAPU + '；闪避 +' + moveBonusEvU + '">生效中 · 剩 ' + moveBonusAPU + ' 移动 AP</span>';
      }
      if (ab.sourceArenaType) cost += '<span class="cost-chip cp" title="来源限制：只能在' + UI.attr(UI.layerName(ab.sourceArenaType) + '层使用') + '">仅' + UI.esc(UI.layerName(ab.sourceArenaType)) + '使用</span>';
      if (ab.targetArena === 'anyGround') cost += '<span class="cost-chip cp" title="目标：任一地面战场（战区 / 战术），可从当前战区打向别的战术层">任意地面战场</span>';
      if (ab.requiresWreckToken) {
        var wTokN = UI.wreckTokenCount(u);
        cost += '<span class="cost-chip ' + (wTokN > 0 ? 'gold' : 'fire') + '" title="陨星之手需要至少 1 枚舰骸标记（附近 4 格内敌舰被击毁时获得）；消耗 1 枚">需舰骸标记 ×1（现有 ' + wTokN + '）</span>';
      }
      if (ab.requiresWreckAdjacent) {
        var adjWnC = UI.adjacentWrecksOf ? UI.adjacentWrecksOf(G, u, ab.wreckRange != null ? ab.wreckRange : 1).length : 0;
        if (freeWreckU) cost += '<span class="cost-chip gold free-wreck" title="v0.44：跳帮免费星陨之手——本回合 0 AP、仅一次、只推指定舰骸 ' + UI.esc(String(u.freeWreckPushWreckId)) + '；用后/过期恢复 1 AP 正常星陨">免费星陨之手（本回合，0 AP）</span>';
        cost += '<span class="cost-chip ' + (adjWnC > 0 ? 'gold' : 'fire') + '" title="v0.40：残骸留在战舰被击毁原地（不再发标记）；天使之羽须与残骸同战场相邻（占格距离 ≤1 格）才能推；推后原地残骸消失">需相邻舰骸（同战场 ≤1 格；现有 ' + adjWnC + '）</span>';
      }
      if (ab.effect === 'rangeDebuff') {
        cost += '<span class="cost-chip gold" title="v0.43 精神干扰：以自身为中心半径 ' + (ab.radius != null ? ab.radius : 4) + '；同战场内所有敌方单位武器射程 ×' + (ab.rangeMultiplier != null ? ab.rangeMultiplier : 0.5) + ' 向下取整、最低 ' + (ab.minWeaponRange != null ? ab.minWeaponRange : 1) + '；持续到第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮结束；刷新不叠加；无伤；不影响技能/轨道/跳帮/陨星；范围内无敌人不可用">半径 ' + (ab.radius != null ? ab.radius : 4) + ' · 敌方武器射程 ×' + (ab.rangeMultiplier != null ? ab.rangeMultiplier : 0.5) + ' · 至第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮</span>';
      }
      if (ab.effect === 'markTarget') {
        cost += '<span class="cost-chip gold" title="v0.41 目标标记：所有高萌单位攻击被标记者命中 +' + (ab.markBonus != null ? ab.markBonus : 10) + '；持续到第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮结束；重复施放刷新不叠加；不造成伤害">高萌攻击 +' + (ab.markBonus != null ? ab.markBonus : 10) + ' 命中 · 至第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮</span>';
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
      if (ab.effect === 'trainRing') {
        cost += '<span class="cost-chip fire" title="v0.64 8号环轨：半径 ' + (ab.radius != null ? ab.radius : 4) + ' 格；施放时立即对占格碰到环轨的所有单位造成 ' + (ab.damage != null ? ab.damage : 8) + ' 伤（含友军）；持续期间进入环轨也受伤">半径 ' + (ab.radius != null ? ab.radius : 4) + ' · ' + (ab.damage != null ? ab.damage : 8) + ' 伤</span>';
        cost += '<span class="cost-chip" title="施放时立即结算一次；之后任何单位移动到环轨上（占格任意格）立即再受 8 伤；敌我皆伤">敌我皆伤 · 施放+踩环</span>';
        cost += '<span class="cost-chip cd" title="持续到第 N+2 轮结束（N=施放轮）">持续至第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 2)) + ' 轮</span>';
        cost += '<span class="cost-chip cd" title="冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮">冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮</span>';
      }
      if (ab.effect === 'umbrella') {
        cost += '<span class="cost-chip gold" title="v0.64 35号：护甲 +' + (ab.armorBonus != null ? ab.armorBonus : 20) + '（有效护甲显示为基础+加成）；灵能攻击（天使之羽/拟造圣骑全部攻击、星火术）无视技能护甲">护甲 +' + (ab.armorBonus != null ? ab.armorBonus : 20) + '</span>';
        cost += '<span class="cost-chip gold" title="立即恢复 ' + (ab.heal != null ? ab.heal : 10) + ' HP；高防状态下每轮结束再恢复 ' + (ab.hpRegen != null ? ab.hpRegen : 6) + ' HP">立即回 ' + (ab.heal != null ? ab.heal : 10) + ' · 每轮回 ' + (ab.hpRegen != null ? ab.hpRegen : 6) + '</span>';
        cost += '<span class="cost-chip cd" title="持续到第 N+2 轮结束；冷却 ' + (ab.cooldown != null ? ab.cooldown : 4) + ' 轮">至第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 2)) + ' 轮 · 冷却 ' + (ab.cooldown != null ? ab.cooldown : 4) + ' 轮</span>';
        cost += '<span class="cost-chip" title="灵能攻击无视所有技能护甲，按基础护甲结算；安妮没有魔抗">灵能无视技能护甲</span>';
      }
      if (ab.effect === 'sermon') {
        cost += '<span class="cost-chip fire" title="v0.64 52号：半径 ' + (ab.radius != null ? ab.radius : 3) + ' 格内可被控制的敌方单位（建筑/自动炮塔等结构除外）；固定安妮至第 N+2 轮（移动力 0）；护甲 +' + (ab.armorBonus != null ? ab.armorBonus : 8) + '">半径 ' + (ab.radius != null ? ab.radius : 3) + ' · 固定至第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 2)) + ' 轮 · 护甲 +' + (ab.armorBonus != null ? ab.armorBonus : 8) + '</span>';
        cost += '<span class="cost-chip gold" title="魅惑成功：目标改由安妮方控制，当轮已结束行动，持续到第 N+1 轮结束归还">魅惑 1 回合 · 至第 ' + (G.round + (ab.charmDurationRounds != null ? ab.charmDurationRounds : 1)) + ' 轮</span>';
        cost += '<span class="cost-chip fire" title="v0.66 反制：施放时安妮自己正被轨道激光锁定，或附近 3 格内有敌方指挥车 / 拟造圣骑 / 陆行巡洋舰（不需要被激光锁定）→ 魅惑无效；至第 N+1 轮结束，敌方步兵从抵近射击范围外冲入范围 +1VP、到相邻再 +1VP（每个步兵每次各项至多 1 次，VP 给冲锋方）">反制 → 冲锋悬赏</span>';
      }
      if (ab.effect === 'teleportShot') {
        cost += '<span class="cost-chip fire" title="v0.67 瞬移弹：直接对目标造成 ' + (ab.damage != null ? ab.damage : 8) + ' 点 HP 伤害；无视护盾、护甲；受步兵单发上限影响（目标为步兵时按目标步兵单发上限截断，如通常 5 则 12 伤截为 5）；不造成压制、不触发范围伤害、不掷命中（必中）">' + (ab.damage != null ? ab.damage : 8) + ' 点 HP · 无视护盾/护甲 · 受步兵单发上限</span>';
        cost += '<span class="cost-chip" title="目标：同战场内 ' + (ab.range != null ? ab.range : 2) + ' 格内一个敌方单位（占格任意一格都可点击，按 targetUid 命中）">同战场敌方 · 射程 ' + (ab.range != null ? ab.range : 2) + '</span>';
        cost += '<span class="cost-chip" title="不造成压制、不触发范围伤害、不掷命中">不压制 · 不溅射 · 必中</span>';
        cost += '<span class="cost-chip cd" title="冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮">冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮</span>';
      }
      if (UI.isSabotageAbility && UI.isSabotageAbility(ab)) {
        var sabVpC = UI.vpRules ? UI.vpRules(G).sabotage : 3;
        cost += '<span class="cost-chip fire" title="目标：当前战场内距离 ≤' + (ab.range != null ? ab.range : 3) + ' 格的未破坏据点（每据点一次）">据点 · 距离 ≤' + (ab.range != null ? ab.range : 3) + '</span>';
        cost += '<span class="cost-chip gold" title="断点成功：Apex 立即 +' + sabVpC + ' VP；该据点受损（收益减半、仍可占领）">+' + sabVpC + ' VP</span>';
        cost += '<span class="cost-chip" title="仅当前战场（不跨层）；轨道 relay 也可断">仅当前战场</span>';
      }
      if (ab.effect === 'strike' && ab.requiresOrbitalControl && (a.id === 'concord_orbital_strike' || a.id === 'concord_harbinger_bombard')) cost += '<span class="cost-chip gold" title="轨道轰炸嘉奖（v0.13，原轨道齐射）：命中天使之羽（任意受害者）→ 黑棱 +1 CP（每发最多 1；封顶 cpCap；仅帝国轨道轰炸；缴获齐射 / 其它 strike 不触发）">命中 Angel +1 CP</span>';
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
      var outTurnOk = !!(ab.outOfTurn && a.ok);
      if (outTurnOk) reason = '';
      else if (!actionable) reason = blockReason || '';
      else if (!a.ok) reason = a.reason || '';
      var btn = '';
      if (own) {
        var disabled = false, label, title;
        var pickLbl = ab.effect === 'launchFighter' ? '放飞' : (ab.effect === 'deployTurret' ? '选择空格' : ((ab.effect === 'salvageTurret' || ab.effect === 'salvageCharge') ? '选择舰骸格' : ((ab.effect === 'heal' || ab.target === 'self') ? '使用' : ((ab.effect === 'aim') ? '瞄准' : ((ab.effect === 'teleportShot' || ab.target === 'unit') ? '选择目标' : '选择落点')))));
        if (isTargeting) { label = '取消'; title = '取消施放'; disabled = false; }
        else if (!actionable && !outTurnOk) { disabled = true; label = pickLbl; title = blockReason || '当前无法行动'; }
        else if (!a.ok) { disabled = true; label = pickLbl; title = a.reason || '当前无法使用'; }
        else { label = pickLbl; title = '使用「' + (ab.name || id) + '」'; }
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
          if (ab.effect === 'clearedShipStrike') {
            if (ab.requiresAngel) {
              return '<div class="ab-note warn">' + UI.icon('zap') + '<b>陨星之手（清空舰）（v0.56）</b>：<b>1 CP / 0 AP</b>；本舰已无 AP 时，同战场 <b>1 格内</b>有己方天使之羽（<b>即使该天使已经结束激活</b>）即可发动：由天使释放陨星之手，把本舰砸向任一地面战场一格；伤害同陨星之手（直击 40 / 距离 2 为 24 / 距离 3 为 12，半径 3，无差别，生成半径 2 舰骸地形）；<b>本舰被消耗、离开轨道、不产舰骸、不按击沉给任何一方 VP</b>；<b>只有被清空的战舰可以这样用，舰骸不行</b>。</div>';
            }
            return '<div class="ab-note warn">' + UI.icon('zap') + '<b>全速冲地（v0.56）</b>：<b>1 AP / 0 CP</b>；被清空的战舰自己开足马力冲向任一地面战场一格；伤害同陨星之手（直击 40 / 距离 2 为 24 / 距离 3 为 12，半径 3，无差别，生成半径 2 舰骸地形）；<b>本舰被消耗、离开轨道、不产舰骸、不按击沉给任何一方 VP</b>；不需要天使；只能在本舰还有 AP 时自己发动。</div>';
          }
          if (ab.effect === 'boardShip') {
            var bThN = ab.threshold != null ? Number(ab.threshold) : 0.25;
            return '<div class="ab-note warn">' + UI.icon('zap') + '<b>跳帮（v0.56）</b>：<b>2 AP / 0 CP / 射程 1</b>；目标：当前战场内距离 ≤1 的<b>敌方战舰</b>，且该舰<b>已损失 HP 严格大于最大 HP × 1/4</b>（阈值 ' + bThN + '；等价于当前剩余 HP 低于最大 HP 的 3/4；例 100 血舰损失 26 即可；按当前 HP 实时判断，<b>不再要求 Angel 累计近战伤害</b>；不达标 / 超距 / 已跳帮 / 非舰 → 不可用并给原因）；成功后该舰<b>被清空、转联合体控制</b>（<code>cleared=true</code>：保留 HP/盾/武器/移动力、每回合 AP1；<b>不击毁、不产舰骸</b>），Angel <b>结束本次激活并脱离</b>；<b>立刻按击沉给 VP</b>；清空舰占格碰到地图边缘即<b>撤离</b>并给额外 VP；也可 1 AP 全速冲地，或在 AP 耗尽后由相邻天使 1 CP 用陨星之手砸向地面；<b>帝国击沉/击毁被清空的战舰不给 VP</b>；旧「下回合直接击毁 / 免费星陨 / 不可选中」不再适用。</div>';
          }
          if (ab.effect === 'restoreAP') {
            var apgN = ab.apGain != null ? ab.apGain : 2;
            return '<div class="ab-note apnp">' + UI.icon('zap') + '<b>委以重任（v0.14）</b>：<b>' + (ab.cpCost != null ? ab.cpCost : 3) + ' CP / ' + (ab.apCost || 0) + ' AP / 冷却 0</b>；仅对自己；<b>恢复 +' + apgN + ' AP</b>（不超过最大 AP）；<b>每单位（每个 Angel）整局一次</b>；0 AP 也可用（本次已移动且 AP 0 则激活结束不可用）；不占 AP，可在用完 AP 后接 → 关键回合多打两次近战 / 多一次技能；每局一次，不能刷。</div>';
          }
          /* v0.69：用户改动后的 desc 已完整（精神干扰 / 断点破坏 / 废物利用）→ 不再重复长 ab-note */
          if (ab.effect === 'rangeDebuff' || ab.effect === 'sabotage' || ab.effect === 'salvageCharge') return '';
          if (UI.isSabotageAbility && UI.isSabotageAbility(ab) && ab.effect === 'sabotage') {
            var sabVpN = UI.vpRules ? UI.vpRules(G).sabotage : 2;
            var sabApN = ab.apCost != null ? ab.apCost : 3, sabCpN = ab.cpCost != null ? ab.cpCost : 0;
            var sabRgN = ab.range != null ? ab.range : 1;
            return '<div class="ab-note warn">' + UI.icon('zap') + '断点破坏：<b>' + sabApN + ' AP / ' + sabCpN + ' CP / 冷却 0</b>；目标为<b>当前战场内距离 ≤' + sabRgN + ' 格的未破坏据点</b>' + (sabRgN <= 1 ? '（即须站到据点格或相邻格）' : '') + '；成功后该据点 <b>destroyed=true（受损）</b>：<b>收益减半</b>（<code>effectiveVp = max(1, ceil(vp/2))</code>；2→1、3→2、1→1），<b>仍可占领、仍按有效 VP 结算</b>（不是失效）；地图/面板显示「受损」；Apex 立即 <b>+' + sabVpN + ' VP</b>（rules.vp.sabotage）；每据点只能破坏一次；已受损 / 超距 / 其他战场 / 无据点 → 不可用并给出原因；仅天使之羽拥有。</div>';
          }
          if (ab.effect === 'orbitalLaser' && ab.damageByDistance) {
            return '<div class="ab-note warn">' + UI.icon('alert') + '无差别：锁定敌方地面单位，立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (ab.duration != null ? ab.duration : 3) + ' 回合）；中心 ' + (ab.damageByDistance[0] != null ? ab.damageByDistance[0] : 12) + ' / 周围一圈 ' + (ab.damageByDistance[1] != null ? ab.damageByDistance[1] : 4) + '；友军也伤；目标死亡 / 离开地面 / 升空则结束。</div>';
          }
          if (ab.effect === 'launchFighter') {
            var lfHangar = carrierHangarU, lfPer = ab.usesPerRound != null ? ab.usesPerRound : 1;
            var lfUsed = Number((u.roundUses && u.roundUses['concord_launch_fighter']) || 0);
            return '<div class="ab-note launch-fighter">' + UI.icon('orbit') + '<b>放飞空天战机（v0.36）</b>：<b>2 AP / 0 CP / 无冷却 / 每回合限 ' + lfPer + ' 次 / 仅自身</b>（本轮已用 ' + lfUsed + ' / ' + lfPer + '）；消耗 <b>1 机库</b>（当前机库 <b>' + lfHangar + '</b>，初始 6）；在航母周围 <b>1–2 格</b>的合法空格生成 1 架空天战机（优先 1 格后 2 格；新机本回合可行动，除非航母激活结束 / RNG 等）；航母 AP3 放飞后余 1 AP 可移动 1 次；<b>不再在轨道阶段自动放飞</b>（维修循环保留）；机库 0 / 周围无空位 / 本轮已用 ' + lfPer + ' 次 / AP 不足 → 不可用并显示原因；日志前缀【航母释放】。</div>';
          }
          if (ab.effect === 'deployTurret') {
            var dpRg = ab.range != null ? ab.range : 1, dpCh = ab.chargeCost != null ? ab.chargeCost : 1, dpHp = (UI.gUnitDef && (UI.gUnitDef({ type: 'apex_salvage_turret' }) || {}).hp) || 20;
            return '<div class="ab-note deploy-turret">' + UI.icon('target') + '<b>布置自动炮塔（v0.35）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost != null ? ab.cpCost : 0) + ' CP / 无冷却 / 射程 ' + dpRg + ' / 消耗 ' + dpCh + ' 充能</b>（当前充能 ' + chargeNowU + ' / ' + chargeMaxU + '）；目标：当前地面战场内距离 ≤' + dpRg + ' 的<b>空格</b>（未被同层单位占用、地形可入；<b>可以是舰骸格</b>；不能放自己脚下）；点击高亮空格 → 消耗 ' + dpCh + ' 充能 → 在该格生成<b>自动炮塔</b>（Apex）；<b>不改地形</b>（舰骸保留；炮塔在舰骸格自动获得舰骸掩体 cover 2，命中 −16；普通地形无掩体；其它地形按自身掩护）；炮塔 HP ' + dpHp + ' / 甲2 / 无盾 / 不动 / AP0 / <b>布置后自动处于警戒模式</b>（不花 AP；每回合开始自动回到警戒；警戒射击消耗后下轮恢复；自动开火保留）/ 每回合开始自动开火一次；无充能 / 无空格 / 非地面战场 → 不可用并显示原因。</div>';
          }
          if (ab.effect === 'salvageCharge') {
            var scRg = ab.range != null ? ab.range : 1, scGain = ab.chargeGain != null ? ab.chargeGain : 1;
            return '<div class="ab-note salvage-charge">' + UI.icon('zap') + '<b>废物利用（v0.35）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost != null ? ab.cpCost : 0) + ' CP / 无冷却 / 射程 ' + scRg + '</b>；目标：当前地面战场内距离 ≤' + scRg + ' 的一格<b>舰骸地形（wreck）</b>（即使该格上有单位 / 炮塔也可回收）；点击高亮舰骸格 → <b>充能 +' + scGain + '</b>（当前 ' + chargeNowU + ' / ' + chargeMaxU + '，封顶 ' + chargeMaxU + '）；<b>不清除舰骸</b>（地形不变；可反复回收，受 AP / 充能上限限制）；<b>不再直接生成炮塔</b>（炮塔由「布置自动炮塔」放置）；已满 ' + chargeMaxU + ' / 1 格内没有舰骸 / AP 不足 / 非地面战场 → 不可用并显示原因。</div>';
          }
          if (ab.effect === 'moveBoost') {
            var mbAp = ab.moveAP != null ? ab.moveAP : 2, mbEv = ab.evasionBonus != null ? ab.evasionBonus : 20;
            return '<div class="ab-note move-boost">' + UI.icon('move') + '<b>开足马力（v0.35）</b>：<b>' + (ab.cpCost != null ? ab.cpCost : 1) + ' CP / ' + (ab.apCost != null ? ab.apCost : 0) + ' AP / 冷却 ' + (ab.cooldown != null ? ab.cooldown : 1) + ' 轮</b>；仅自身；获得 <b>' + mbAp + ' 点只能用于移动的额外 AP</b>（不能攻击 / 技能 / 转向；移动时优先扣额外 AP，用完才扣普通 AP；普通 AP=0 时仍可继续移动）；<b>额外 AP 用完之前闪避 +' + mbEv + '</b>（在过载 / 同格减益之后相加；当前有效闪避含加成）；额外 AP 用完 → 闪避加成结束；<b>激活结束时剩余额外 AP 与加成清零（不跨回合）</b>；生效期间不能重复使用；每轮冷却 −1（每轮一次）。</div>';
          }
          if (ab.effect === 'salvageTurret') {
            var svRg = ab.range != null ? ab.range : 1;
            return '<div class="ab-note salvage">' + UI.icon('target') + '<b>废物利用（v0.34）</b>：<b>' + (ab.apCost != null ? ab.apCost : 2) + ' AP / ' + (ab.cpCost != null ? ab.cpCost : 0) + ' CP / 无冷却 / 射程 ' + svRg + '</b>；目标：当前<b>地面</b>战场内距离 ≤' + svRg + ' 的<b>舰骸格</b>（<code>wreck</code> 地形；未被同层单位占用、能放下自动炮塔）；点击高亮舰骸格施放 → <b>消耗该格舰骸</b>（地形恢复平原）→ 原地生成 <b>自动炮塔</b>（Apex 方）；炮塔 HP12 / 甲2 / 无盾 / 不动 / AP0 / 每回合开始自动开火一次（近防炮 射程 8 · 5×10 · 65% · 360° · 可打地/空/太空 · 压制 2）；被毁不产舰骸；每个舰骸格只能用一次；可重复施放（受 AP 限制）；无合法舰骸 / AP 不足 / 非地面战场 → 不可用并显示原因。</div>';
          }
          /* v0.66：8号/35号/52号 desc 已在技能名下方完整显示 → 不再重复 ab-note；52 只保留运行时短条 */
          if (ab.effect === 'trainRing' || ab.effect === 'umbrella') return '';
          if (ab.effect === 'sermon') {
            var spv = null;
            try { if (WG.getSermonPreview) spv = WG.getSermonPreview(G, u.uid); } catch (eS) { spv = null; }
            if (spv && spv.blocked) return '<div class="ab-note sermon-status is-blocked">' + UI.icon('alert') + '<b>魅惑会被反制</b>' + (spv.reason ? '（' + UI.esc(spv.reason) + '）' : '') + '</div>';
            if (spv) return '<div class="ab-note sermon-status">' + UI.icon('users') + '<b>可魅惑 ' + ((spv.targets || []).length) + ' 个目标</b></div>';
            return '<div class="ab-note sermon-status">' + UI.icon('users') + '可魅惑目标数需引擎 getSermonPreview 预览</div>';
          }
          if (ab.effect === 'teleportShot') {
            /* v0.67：瞬移弹 desc 已完整（含射程 2 / 步兵单发上限 / 不掷命中），不再重复 ab-note；保留 chips + 瞄准横幅 */
            return '';
          }
          if (ab.effect === 'blink') {
            var isApexBlinkR = !!(ab.id === 'apex_blink' || ab.name === '星跃' || (ab.range != null && Number(ab.range) < 40));
            if (isApexBlinkR) {
              return '<div class="ab-note blink">' + UI.icon('move') + '<b>' + UI.esc(ab.name || '星跃') + '（v0.46）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost || 0) + ' CP / 射程 ' + (ab.range != null ? ab.range : 25) + '</b>；跃迁至空格（无视地形/路径，不能落在敌人脸上）；<b>不能以广域护盾内为起点 / 终点</b>（起点在共享广域护盾内 → 技能不可用并显示引擎原因；终点在护盾保护范围 → 目标非法）；<b>可摆脱轨道激光锁定</b>——被锁定的天使星跃后<b>光束消失、日志丢失目标</b>；旧名「快速跃迁」，v0.46 改名「<b>星跃</b>」。点击高亮空格。</div>';
            }
            return '<div class="ab-note blink heaven-blink">' + UI.icon('move') + '<b>' + UI.esc(ab.name || '远距跃迁') + '（v0.63，天堂航空）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost || 0) + ' CP / 冷却 ' + (ab.cooldown != null ? ab.cooldown : 2) + ' 轮 / 射程 ' + (ab.range != null ? ab.range : 40) + '</b>；折叠空间跃迁至 <b>' + (ab.range != null ? ab.range : 40) + ' 格内一个空格</b>（无视地形与路径）；<b>不能落在敌人脸上</b>；<b>不能以广域护盾内为起点 / 终点</b>（起点在共享广域护盾内 → 技能不可用并显示引擎原因；终点在护盾保护范围 → 目标非法）；<b>可摆脱轨道激光锁定</b>（被锁定的单位跃迁后光束消失、日志丢失目标）；点击高亮空格。</div>';
          }
          if (ab.effect === 'rangeDebuff') {
            return '<div class="ab-note jam">' + UI.icon('alert') + '<b>精神干扰（v0.43，apex_spirit_jam）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost || 0) + ' CP / 冷却 ' + (ab.cooldown != null ? ab.cooldown : 1) + ' 轮</b>；<b>以自身为中心、半径 ' + (ab.radius != null ? ab.radius : 4) + ' 格</b>，同战场内<b>所有敌方单位</b>（含地面 / 空中 / 太空按其形态）→ <b>武器有效射程 ×' + (ab.rangeMultiplier != null ? ab.rangeMultiplier : 0.5) + ' 向下取整、最低 ' + (ab.minWeaponRange != null ? ab.minWeaponRange : 1) + '</b>（如 10→5；范围 / 间接 / 防空武器同样按有效射程；目标列表 / 预览 / 射程显示同步）；持续到<b>第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮结束</b>（当前第 ' + G.round + ' 轮；本轮 + 下一轮）；<b>重复施放只刷新、不叠层</b>；<b>无伤</b>、不限制移动 / 行动；<b>不影响技能 / 轨道 / 跳帮 / 陨星</b>；半径 ' + (ab.radius != null ? ab.radius : 4) + ' 内没有敌方单位 → 不可用（显示引擎原因）；无需选择目标，点击技能按钮直接施放。</div>';
          }
          if (ab.effect === 'markTarget') {
            return '<div class="ab-note mark">' + UI.icon('target') + '<b>目标标记（v0.41，apex_mark）</b>：<b>' + (ab.apCost != null ? ab.apCost : 1) + ' AP / ' + (ab.cpCost || 0) + ' CP / 无冷却 / 每回合 ' + (ab.usesPerRound != null ? ab.usesPerRound : 1) + ' 次 / 射程 ' + (ab.range != null ? ab.range : 10) + '</b>；点击高亮的<b>同战场射程内敌方单位</b>（ground/air/space 按其 targets）→ 打上标记，<b>不造成伤害</b>；<b>高萌联合体所有单位</b>攻击被标记者时命中 <b>+' + (ab.markBonus != null ? ab.markBonus : 10) + '</b>（已计入目标列表/预览）；持续到<b>第 ' + (G.round + (ab.durationRounds != null ? ab.durationRounds : 1)) + ' 轮结束</b>（当前第 ' + G.round + ' 轮；本轮 + 下一轮）；<b>重复施放只刷新时长、不叠层</b>；被标记者卡显示「被标记」chip + trait；无法被高萌攻击时无效果。</div>';
          }
          if (ab.effect === 'wreckPush') {
            var reqTok = !!ab.requiresWreckToken;
            var reqAdj = !!ab.requiresWreckAdjacent;
            var wAdjN = reqAdj && UI.adjacentWrecksOf ? UI.adjacentWrecksOf(G, u, ab.wreckRange != null ? ab.wreckRange : 1).length : 0;
            var wRad = ab.impactRadius != null ? ab.impactRadius : 2, wTD = ab.terrainRadius != null ? ab.terrainRadius : 2;
            var wDist = (ab.damageByDistance && ab.damageByDistance.length) ? ab.damageByDistance.map(Number) : null;
            var wDmgTxt = wDist
              ? ('目标格 + 周围 6 格（距离 ≤' + (ab.directRadius != null ? ab.directRadius : 1) + '）<b>直击 ' + wDist[0] + '</b>；距离 2 = <b>' + (wDist[2] != null ? wDist[2] : '—') + '</b>；距离 3 = <b>' + (wDist[3] != null ? wDist[3] : '—') + '</b>（半径 ' + wRad + '）')
              : ('半径 ' + wRad + ' 内单位受 <b>' + (ab.damage != null ? ab.damage : 11) + '</b> 伤害');
            return '<div class="ab-note ' + ((reqTok || reqAdj) ? 'warn' : '') + '">' + UI.icon('zap') + (freeWreckU ? '<b>免费星陨之手（v0.44，本回合 0 AP）</b>：跳帮毁舰的补偿——本回合有效、仅一次、<b>只推指定舰骸</b>（<code>' + UI.esc(String(u.freeWreckPushWreckId)) + '</code>）；仍须与舰骸同战场相邻；用后恢复 1 AP 正常星陨；' : '') + (reqAdj ? '陨星之手（v0.40）：<b>残骸留在原地</b>（不再发舰骸标记、不再自动坠落）；<b>须与残骸同战场相邻（≤1 格）才能推</b>（当前相邻 ' + wAdjN + ' 具；不邻 → 不可用并显示引擎原因）；<b>1 AP / 0 CP</b>；' : (reqTok ? '陨星之手：消耗 <b>1 枚舰骸标记</b>（任意战舰在 4 格内被击毁时获得，可跨层）；' : '推动坠舰：')) + '在' + (ab.targetArena === 'anyGround' ? '任一地面战场' : '当前战场') + '指定格砸下——' + wDmgTxt + '（' + (ab.affects === 'all' ? '无差别，含友军' : '仅敌方') + '；无天使特攻），并生成半径 ' + wTD + ' 的舰骸地形；<b>' + (reqAdj ? '1' : '2') + ' AP / 0 CP / 无冷却</b>' + (reqAdj ? '；推后原地残骸消失并砸向目标；没有相邻残骸时不可用' : (reqTok ? '；没有舰骸标记时不可用（需先用天使之羽在 4 格内击毁敌舰）' : '')) + '。</div>';
          }
          if (ab.damageByDistance && ab.damageByDistance.length) {
            return '<div class="ab-note warn">' + UI.icon('alert') + '无差别：半径 ' + (ab.radius != null ? ab.radius : 0) + ' 内所有地面单位（含友军）都会受伤；按距离 ' + UI.esc(ab.damageByDistance.join(' / ')) + '（中心 / 环1 / 环2…；按 footprint 最近格距）。' + ((ab.effect === 'strike' && ab.requiresOrbitalControl && (a.id === 'concord_orbital_strike' || a.id === 'concord_harbinger_bombard')) ? ' <b>轨道轰炸嘉奖（v0.13，原轨道齐射）</b>：命中天使之羽 → 黑棱 <b>CP+1</b>（每发轰炸最多 1；封顶 cpCap；仅帝国轨道轰炸；缴获齐射 / 其它 strike 不触发；不改变伤害 / VP）。' : '') + '</div>';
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
      var splitOnU = !!(u.splitActivation || tpl.splitActivation);
      var splitHoldBtn = '';
      if (splitOnU && own && G.activationUid === u.uid && !u.splitUsed) {
        var holdChkU = { ok: false, reason: '需先在本次激活中执行一次行动，才能暂存并保留 AP' };
        try { if (WG.canHoldActivation) holdChkU = WG.canHoldActivation(G, u.uid) || holdChkU; } catch (eH) {}
        splitHoldBtn = '<button class="btn btn-sm" data-action="hold-activation" ' + (!holdChkU.ok ? 'disabled' : '') + ' title="' + UI.attr(holdChkU.ok ? ('暂存待命（v0.72）：保留 ' + (u.ap || 0) + ' AP，不结束激活；请先激活另一支己方单位，下一次己方行动可再激活她（本阶段仅一次分次；仅天使之羽）') : (holdChkU.reason || '当前不能暂存')) + '">暂存待命（保留 AP）</button>';
      }
      html += '<div class="action-row">' + ow + splitHoldBtn + endBtn + '</div>';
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
        var baseLabel = ctrl === 'contested' ? '争夺中' : (ctrl && ctrl !== 'none' ? UI.sideShort(ctrl) + '控制' : '无人控制');
        var label = damaged ? (baseLabel + '（仍可占）') : baseLabel;
        var cls = ctrl === 'contested' ? 'ctrl-contested' : (ctrl && ctrl !== 'none' ? 'ctrl-' + UI.sideClass(ctrl) : 'ctrl-none');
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
      html += '<div class="orb-row">' + UI.icon('orbit') + '<span>' + UI.esc(who) + '</span><span class="orb-power">轨道力 ' + UI.sidesOf(G).map(function (s) { return (oc.power[s] || 0); }).join(' : ') + '</span></div>';
    }
    if (d.pendingWrecks.length) {
      html += '<div class="wreck-list">';
      d.pendingWrecks.forEach(function (w) {
        html += '<div class="wreck-row">' + UI.icon('zap') + '<span class="wk-name">' + UI.esc(w.name || '舰骸') + '</span><span class="wk-meta">' + (w.arenaId ? UI.esc(UI.layerName((G.arenas[w.arenaId] || {}).type || w.arenaId)) + ' (' + w.x + ',' + w.y + ') · ' : '') + '伤害 ' + (w.damage || 0) + ' · 半径 ' + (w.impactRadius || 1) + '</span></div>';
      });
      html += '</div><div class="wreck-note">' + (!!(UI.content && UI.content.abilities && UI.content.abilities.apex_wreck_push && UI.content.abilities.apex_wreck_push.requiresWreckAdjacent) ? 'v0.40：残骸留在战舰被击毁的原地/原战场（不再给舰骸标记，也不在回合末自动坠落）；只有与残骸<b>同战场且相邻（≤1 格）</b>的天使之羽可用「陨星之手」（<b>1 AP / 0 CP</b>）把原地残骸砸向任一地面战场指定格的——目标格 + 周围 6 格直击 40、距离 2 为 24、距离 3 为 12（半径 3，无差别），并生成舰骸地形；推后原地残骸消失；普通合成人没有灵能技能。' : '未被抓取的坠舰将在回合末随机坠落（所有战舰被击毁都会产残骸；炮船也算）；天使之羽可用「陨星之手」（2 AP / 0 CP）把<b>舰骸标记</b>砸向任一地面战场指定格——目标格 + 周围 6 格直击 40、距离 2 为 24、距离 3 为 12（半径 3，无差别），并生成舰骸地形；普通合成人没有灵能技能。') + '</div>';
    }
    var tokRows = [];
    if (!(UI.content && UI.content.abilities && UI.content.abilities.apex_wreck_push && UI.content.abilities.apex_wreck_push.requiresWreckAdjacent)) (G.arenaOrder || Object.keys(G.arenas || {})).forEach(function (aid) { ((G.arenas[aid] || {}).units || []).forEach(function (u) { var n = UI.wreckTokenCount(u); if (n > 0) tokRows.push({ name: UI.unitDisplayName(u), n: n, arena: UI.layerName((G.arenas[aid] || {}).type || aid) }); }); });
    if (tokRows.length) html += '<div class="wreck-note tok-note">' + UI.icon('zap') + '舰骸标记：' + tokRows.map(function (t) { return '<b>' + UI.esc(t.name) + ' ×' + t.n + '</b>（' + UI.esc(t.arena) + '）'; }).join('、') + ' — 附近 4 格内敌舰被击毁时获得；同一舰只给最近天使 1 枚。</div>';
    html += '</div>';
    return html;
  };

  UI.reservesPanelHtml = function (d) {
    var G = UI.state.game;
    var reserves = G.reserves || {};
    var rSides = UI.sidesOf(G);
    var html = '<div class="panel-block"><div class="pb-head"><h3>' + UI.icon('zap') + '预备队与增援</h3><span class="pb-note">入场 ' + (G.rules ? G.rules.reinforceCP : 1) + ' CP</span></div>';
    if (!rSides.some(function (s) { return (reserves[s] || []).length; })) {
      html += '<div class="field-empty">本局没有预备队。' + (G.arenas && G.arenas.orbit && G.arenas[G.phase] && G.arenas[G.phase].type === 'orbit' ? '（轨道阶段无法增援）' : '') + '</div></div>';
      return html;
    }
    var mode = UI.state.mode;
    rSides.forEach(function (side) {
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
    var hintChargeNowU = (d && d.sel && d.sel.charge != null) ? Number(d.sel.charge) : 0;
    var hintChargeMaxU = (d && d.sel && d.sel.chargeMax != null) ? Number(d.sel.chargeMax) : 0;
    var main = '', warn = false, keys = '';
    if (!G) { el.innerHTML = ''; return; }
    if (G.winner) {
      main = UI.icon('flag') + '<span>对局结束：' + UI.esc(G.winner === 'draw' ? '平局' : UI.sideName(G.winner) + ' 获胜') + '（' + UI.esc(G.endReason || '') + '）</span>';
    } else if (mode && mode.kind === 'attack' && d.sel) {
      var wd = d.weapons[mode.weaponIndex];
      var wExtraH = '';
      if (wd && wd.laser) wExtraH += '；激光：无掩体必中；烟幕内仍可命中但伤害 −75%（不再硬挡）';
      if (wd && wd.weapon && wd.weapon.missile) { var wpz = UI.splashProfileOf ? UI.splashProfileOf(wd.weapon, G.rules) : null; wExtraH += (wpz && wpz.mode === 'v2') ? ('；导弹：刀劈时中心直击 0，范围照常每发独立（' + wpz.values.map(function (v, i) { return '半径' + (i + 1) + ' ' + v; }).join('/') + '）') : ('；导弹：刀劈目标仅受范围伤害 ' + (wd.weapon.splash || 0) + '（半径 ' + (wd.weapon.splashRadius != null ? wd.weapon.splashRadius : 1) + '），未命中不触发'); }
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
      if (ab.effect === 'clearedShipStrike') abExtraH += ' 清空舰打击：' + (ab.requiresAngel ? '1 CP / 0 AP，由同战场相邻 1 格内的天使（已结束激活也可以）释放陨星之手' : '1 AP / 0 CP，由本舰自己全速冲地') + '；点击任一地面战场（战区 / 战术）的黄色高亮格；直击 40 / 距离2 24 / 距离3 12、半径 ' + (ab.impactRadius != null ? ab.impactRadius : 3) + '、无差别（含友军）、生成舰骸地形；战舰被消耗、不产舰骸、不给帝国 VP；只有清空舰可用，舰骸不行。' + (ab.requiresAngel ? '本舰 AP 必须为 0。' : '本舰需仍有 AP。');
      else if (ab.effect === 'salvageTurret') abExtraH += ' 废物利用：' + (ab.apCost != null ? ab.apCost : 2) + ' AP / ' + (ab.cpCost || 0) + ' CP / 射程 ' + (ab.range != null ? ab.range : 1) + '；点击高亮舰骸格 → 消耗舰骸 → 原地生成自动炮塔（HP12 / 甲2 / 无盾 / 不动 / AP0；每回合开始自动开火一次，近防炮 8 / 5×10 / 65% / 360° / 地空太 / 压制 2；被毁不产舰骸）。';
      else if (abIsSab) abExtraH += ' 断点破坏：' + (ab.apCost != null ? ab.apCost : 3) + ' AP / ' + (ab.cpCost || 0) + ' CP；当前战场内距离 ≤' + (ab.range != null ? ab.range : 1) + ' 格的未破坏据点' + ((ab.range != null ? ab.range : 1) <= 1 ? '（站到据点格或相邻格）' : '') + '；成功后据点受损、收益减半（仍可占领、仍按有效 VP 结算），Apex 立即 +' + (UI.vpRules ? UI.vpRules(G).sabotage : 2) + ' VP；每据点只能破坏一次；仅天使之羽拥有。';
      else if (ab.effect === 'orbitalLaser') abExtraH += ' 轨道激光（v0.37：' + (ab.apCost != null ? ab.apCost : 2) + ' AP / ' + (ab.cpCost != null ? ab.cpCost : 1) + ' CP / ' + (ab.usesPerRound != null ? '每回合 ' + ab.usesPerRound + ' 次（天谴者专享）' : '冷却 ' + (ab.cooldown != null ? ab.cooldown : 1) + ' 轮') + '；2 AP 后通常用尽 AP）：锁定后立即结算，并在之后每轮轨道阶段开始追踪（持续 ' + (ab.duration != null ? ab.duration : 3) + ' 回合）；中心/周围 ' + (dmgH || '12/4') + ' 伤；无差别（含友军）；目标死亡/离开地面/升空则结束。';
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
      } else if (ab.effect === 'deployTurret') {
      main = UI.icon('crosshair') + '<span>点击地图上黄色高亮的<b>空格</b>（当前战场、距离 ≤' + (ab.range != null ? ab.range : 1) + '；未占用、地形可入；<b>可含舰骸格</b>）布置「自动炮塔」——消耗 ' + (ab.chargeCost != null ? ab.chargeCost : 1) + ' 充能；不改地形（舰骸保留；炮塔在舰骸格吃 cover 2 掩体）；点击其他位置取消。' + abExtraH + '</span>';
    } else if (ab.effect === 'salvageCharge') {
      main = UI.icon('crosshair') + '<span>点击地图上黄色高亮的<b>舰骸格</b>（当前战场、距离 ≤' + (ab.range != null ? ab.range : 1) + '；有单位/炮塔也可回收）发动「废物利用」——充能 +' + (ab.chargeGain != null ? ab.chargeGain : 1) + '（当前 ' + hintChargeNowU + ' / ' + hintChargeMaxU + '，封顶 ' + hintChargeMaxU + '）；<b>不清除舰骸</b>；点击其他位置取消。' + abExtraH + '</span>';
    } else if (ab.effect === 'boardShip') {
        main = UI.icon('crosshair') + '<span>点击高亮的<b>敌方战舰</b>发动「' + UI.esc(ab.name || '跳帮') + '」——需在 <b>1 格内</b> 且该舰<b>已损失 HP 严格大于最大HP × 1/4</b>（阈值 ' + (ab.threshold != null ? ab.threshold : 0.25) + '；例 100 血舰损失 26 即可；不再看近战累计）；成功后该舰<b>清空、转联合体控制</b>（AP1；不毁不产舰骸），Angel 结束激活并脱离；立刻按击沉给 VP；占格贴边即撤离并额外 VP；帝国击沉清空舰不给 VP。' + abExtraH + '</span>';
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
        main = UI.icon('layers') + '<span>点击地图上' + (d.deepActive ? '<b>绿色</b>' : '紫色') + '高亮的落点，转入「' + UI.esc(dn) + '」形态' + (curA ? '（' + UI.esc(curA.name) + '）' : '') + (d.deepActive ? (d.deepAngel ? '；<b>深降（v0.37 天使）</b>：可落入红/斜线警戒覆盖格（敌方 overwatch / alwaysOverwatch；仅提示，不再禁入）' : '；<b>深降</b>：红/斜线格为敌方警戒禁入区，不可落点') + ((d.deepFallback && d.deepFallback.length) ? '（无安全格→回退原入场）' : '') : '') + '；点击其他位置取消。</span>';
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
      html += '<div class="' + cls + '"><span class="ldot"></span><span>' + UI.esc(e.compact || e.text || '') + '</span></div>';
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































