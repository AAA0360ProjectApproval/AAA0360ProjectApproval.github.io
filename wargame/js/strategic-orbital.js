/* 星海推演 · 战略模式轨道层（v3.9「深空烈度」）
 * 独立大舰队战场：和地面战区同回合并行，每战略回合推进一个轨道回合。
 * v3.9：
 *  - 专用战略轨道想定 strategic_orbit：52×32、32 个单位、5 个据点；不改主游戏 scenarios['3']。
 *  - 轨道层使用战略版天使之羽数值（SGBattle.baseContent() 的克隆；仅替换本战场 content.units.apex_vanguard）。
 *  - VP 制胜：回合上限（默认 10）按 VP 判定；高萌（apex）须领先 concord 至少 VP_MARGIN（默认 3）才算胜，
 *    否则 concord 胜（含 VP 相同）。全歼/双方全灭的引擎终局保留（可 opts.eliminationWins=false 关闭）。
 *  - 天使靠近轨道层原地残骸（pendingWrecks，arenaId=orbit/inPlace，≤1 格）可获 1 枚 wreckTokens；
 *    每只天使每具残骸最多 1 枚，且与 4 格内击毁得标不重复；已消耗的标记也不会重新发。
 *  - 胜者决定不再使用 sideStrength；只保留导出兼容。
 */
(function (global) {
  'use strict';
  var WG = global.WG;
  var WGAi = global.WGAi;

  var ORBIT_WIDTH = 52;
  var ORBIT_HEIGHT = 32;
  var DEFAULT_MAX_ROUNDS = 10;
  var VP_MARGIN = 3; // apex 必须领先 concord 至少这么多 VP 才算胜
  var WRECK_NEAR_RADIUS = 1; // 天使与原地残骸相邻（≤1 格）可拿标记

  var OBJECTIVES = [
    { id: 'well', name: '引力井', x: 8, y: 13, vp: 2 },
    { id: 'dock', name: '星港船坞', x: 26, y: 19, vp: 2 },
    { id: 'relay', name: '深空中继', x: 18, y: 7, vp: 3 },
    { id: 'shipyard', name: '远星船坞', x: 40, y: 11, vp: 2 },
    { id: 'beacon', name: '北境信标', x: 26, y: 27, vp: 2 }
  ];
  // 在保持场景 3 原有 22 个单位的基础上扩充到 32（concord 16 / apex 16，含战略天使 1）。
  // 新增：帝国护卫/驱逐/天使歼击舰（不新增巡洋/天谴者，避免改变初始轨道轰炸次数口径）；
  // 高萌仅扩编裂星炮船（不新增缴获巡洋/第二只天使，保持初始轨道轰炸次数、星陨标记与 v3.8 测试口径）。
  var ADDED_UNITS = [
    // concord（右/东侧）
    { type: 'concord_destroyer', x: 44, y: 6, facing: 3 },
    { type: 'concord_frigate', x: 43, y: 13, facing: 3 },
    { type: 'concord_frigate', x: 43, y: 20, facing: 3 },
    { type: 'concord_destroyer', x: 45, y: 16, facing: 3 },
    { type: 'concord_angel_hunter', x: 43, y: 8, facing: 3 },
    { type: 'concord_destroyer', x: 42, y: 25, facing: 3 },
    // apex（左/西侧）
    { type: 'apex_fireboat', x: 10, y: 26, facing: 0 },
    { type: 'apex_fireboat', x: 3, y: 22, facing: 0 },
    { type: 'apex_fireboat', x: 7, y: 22, facing: 0 },
    { type: 'apex_fireboat', x: 3, y: 27, facing: 0 }
  ];

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // 轨道层专用 content：SGBattle.baseContent() 克隆（含战略天使覆盖/新单位），不改 global.WG_CONTENT。
  function orbitContent() {
    var sgb = global.SGBattle;
    var base = (sgb && typeof sgb.baseContent === 'function') ? sgb.baseContent() : global.WG_CONTENT;
    var content = clone(base);
    var baseAv = content.units && content.units.apex_vanguard;
    var stratAv = content.units && content.units.apex_vanguard_strategic;
    if (stratAv) {
      var av = clone(stratAv);
      if (!Array.isArray(av.abilities) || !av.abilities.length) av.abilities = (baseAv && baseAv.abilities) ? baseAv.abilities.slice() : [];
      if (av.abilities.indexOf('apex_wreck_push') < 0 && baseAv && Array.isArray(baseAv.abilities) && baseAv.abilities.indexOf('apex_wreck_push') >= 0) av.abilities.push('apex_wreck_push');
      av.id = 'apex_vanguard';
      content.units.apex_vanguard = av;
    }
    return content;
  }

  function buildScenario(content) {
    var sc = clone(content.scenarios['3']);
    var a = sc.arenas && sc.arenas.orbit;
    if (!a) throw new Error('缺少轨道想定');
    sc.id = 'strategic_orbit';
    sc.name = '战略轨道战 · 北境上空';
    sc.campaign = Object.assign({}, sc.campaign || {}, { maxRounds: 99, vpToWin: 999, vpMargin: 0, startCP: { concord: 0, apex: 0 } });
    delete sc.factionSelect;
    a.name = '北境上空';
    a.width = ORBIT_WIDTH;
    a.height = ORBIT_HEIGHT;
    a.map = [];
    for (var y = 0; y < a.height; y++) a.map.push(new Array(a.width + 1).join('v')); // 全图深空
    a.objectives = clone(OBJECTIVES);
    a.units = (a.units || []).concat(clone(ADDED_UNITS));
    sc.desc = '52×32 深空战场（32 艘舰/机、5 个据点）：黑棱帝国舰队 vs 高萌联合体的缴获舰、裂星炮船群与战略版天使之羽。VP 制胜；高萌须领先黑棱至少 ' + VP_MARGIN + ' 点 VP 才算胜。';
    sc.brief = '52×32 深空战场；高萌 VP 需领先 ' + VP_MARGIN + ' 点才算胜。';
    return sc;
  }

  function createBattle(opts) {
    opts = opts || {};
    var content = orbitContent();
    var sc = buildScenario(content);
    var state = WG.createGame(content, sc, {
      seed: opts.seed || 1,
      humanSides: [],
      doctrine: { concord: 'balanced', apex: 'balanced' },
      quiet: false
    });
    var maxRounds = Number(opts.maxRounds);
    if (!(maxRounds > 0)) maxRounds = DEFAULT_MAX_ROUNDS;
    maxRounds = Math.max(1, Math.floor(maxRounds));
    var vpMargin = Number(opts.vpMargin);
    if (!isFinite(vpMargin)) vpMargin = VP_MARGIN;
    vpMargin = Math.max(1, Math.floor(vpMargin));
    var battle = {
      id: 'orbit', state: state, rounds: 0, maxRounds: maxRounds,
      winner: null, winnerReason: '', winnerRule: '', vpMargin: vpMargin,
      eliminationWins: opts.eliminationWins !== false,
      vp: { concord: 0, apex: 0 }, vpDiff: 0,
      history: [], lastLogs: []
    };
    return battle;
  }

  function arenaOf(battle) { return battle && battle.state && battle.state.arenas.orbit; }

  function sideCounts(battle) {
    var out = { concord: 0, apex: 0 };
    var a = arenaOf(battle); if (!a) return out;
    a.units.forEach(function (u) { if (out[u.side] != null) out[u.side]++; });
    return out;
  }
  // 兼容导出：v3.9 起胜者判定不再使用 sideStrength（只按 VP margin / 全歼终局）。
  function sideStrength(battle) {
    var out = { concord: 0, apex: 0 };
    var a = arenaOf(battle); if (!a) return out;
    a.units.forEach(function (u) {
      if (out[u.side] != null) out[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5 + (u.maxHp || 0) * 0.15;
    });
    return out;
  }

  function vpOf(state) {
    var v = (state && state.vp) || {};
    return { concord: Math.max(0, Number(v.concord) || 0), apex: Math.max(0, Number(v.apex) || 0) };
  }
  function vpVerdict(state, margin) {
    var vp = vpOf(state), diff = vp.apex - vp.concord;
    var m = margin != null ? margin : VP_MARGIN;
    var apexWin = diff >= m;
    return {
      winner: apexWin ? 'apex' : 'concord',
      reason: apexWin
        ? '高萌 VP 领先 ' + diff + '（≥ ' + m + '）：高萌获胜'
        : '高萌 VP ' + (diff >= 0 ? '领先 ' : '落后 ') + Math.abs(diff) + '（需 ≥ ' + m + ' 才胜）：黑棱帝国获胜',
      vp: vp, vpDiff: diff, vpMargin: m, rule: 'vp-margin'
    };
  }
  // 纯函数：返回本场终局决定（未到 maxRounds 且无引擎终局时返回 null）。
  function decideWinner(battle, state, opts) {
    opts = opts || {};
    var margin = battle && battle.vpMargin != null ? battle.vpMargin : VP_MARGIN;
    var verdict = vpVerdict(state, margin);
    var sw = state && state.winner;
    if (sw) {
      if (sw === 'draw') {
        return { winner: 'draw', reason: '引擎终局：双方全灭（保留）', rule: 'elimination-draw', vp: verdict.vp, vpDiff: verdict.vpDiff, vpMargin: margin };
      }
      if (battle && battle.eliminationWins === false) {
        return { winner: verdict.winner, reason: '引擎终局（全歼/淘汰），按VP规则复核：' + verdict.reason, rule: 'vp-margin-after-elimination', vp: verdict.vp, vpDiff: verdict.vpDiff, vpMargin: margin };
      }
      return { winner: sw, reason: '引擎终局（全歼敌军）：保留淘汰胜（不按 sideStrength，也不受 VP margin 限制）', rule: 'elimination', vp: verdict.vp, vpDiff: verdict.vpDiff, vpMargin: margin };
    }
    if (battle && battle.rounds >= battle.maxRounds) {
      return { winner: verdict.winner, reason: verdict.reason, rule: 'vp-margin', vp: verdict.vp, vpDiff: verdict.vpDiff, vpMargin: margin };
    }
    return null;
  }
  function finalizeWinner(battle, state, dec, logs) {
    battle.winner = dec.winner;
    battle.winnerReason = dec.reason;
    battle.winnerRule = dec.rule;
    battle.vp = dec.vp;
    battle.vpDiff = dec.vpDiff;
    battle.vpMargin = dec.vpMargin;
    var label = dec.winner === 'draw' ? '平局' : (dec.winner === 'concord' ? '黑棱帝国胜' : '高萌联合体胜');
    var text = '【轨道终局】VP 黑棱帝国 ' + dec.vp.concord + ' : ' + dec.vp.apex + ' 高萌联合体（高萌' + (dec.vpDiff >= 0 ? '领先 ' : '落后 ') + Math.abs(dec.vpDiff) + '；margin ' + dec.vpMargin + '）→ ' + label + '；' + dec.reason;
    var le = { round: state.round, type: 'vp', side: dec.winner === 'draw' ? null : dec.winner, text: text, compact: text };
    (state.log = state.log || []).push(le);
    (logs || []).push(le);
    battle.lastLogs = logs || [];
    battle.history = battle.history || [];
    battle.history.push({ round: battle.rounds, logs: (logs || []).slice(-80) });
    return dec;
  }

  // ---------------------------------------------------------------- 舰骸标记
  function isWreckAngel(u) {
    return !!(u && u.side === 'apex' && (u.hp || 0) > 0 && Array.isArray(u.abilities) && u.abilities.indexOf('apex_wreck_push') >= 0);
  }
  function shipSnapshot(state) {
    var out = {}, arena = state && state.arenas && state.arenas.orbit;
    if (!arena) return out;
    (arena.units || []).forEach(function (u) {
      if (!u || !u.ship || !((u.hp || 0) > 0)) return;
      out[u.uid] = { uid: u.uid, name: u.name, templateId: u.templateId, side: u.side, x: u.x, y: u.y, hp: u.hp };
    });
    return out;
  }
  function _wreckMarkKey(shipUid, wreckId) {
    if (shipUid != null && shipUid !== '') return 'ship:' + shipUid;
    if (wreckId != null && wreckId !== '') return 'wreck:' + wreckId;
    return null;
  }
  function _angelHasKey(a, key) {
    if (!a || !key) return false;
    if (a._orbitWreckKeys && a._orbitWreckKeys[key]) return true;
    return (a.wreckTokens || []).some(function (t) { return t && (t._wreckKey === key || (key.indexOf('ship:') === 0 && t.shipUid != null && ('ship:' + t.shipUid) === key) || (key.indexOf('wreck:') === 0 && t.wreckId != null && ('wreck:' + t.wreckId) === key)); });
  }
  function _grantWreckMark(a, token, key, sourceType) {
    if (!Array.isArray(a.wreckTokens)) a.wreckTokens = [];
    if (!a._orbitWreckKeys) a._orbitWreckKeys = {};
    if (key) {
      if (a._orbitWreckKeys[key]) return false;
      a._orbitWreckKeys[key] = true;
      token._wreckKey = key;
    }
    a.wreckTokens.push(token);
    return true;
  }
  function _unitCells(u) {
    if (WG && typeof WG.getUnitCells === 'function') {
      try { var cs = WG.getUnitCells(u); if (cs && cs.length) return cs; } catch (e) { /* ignore */ }
    }
    return [{ x: u.x, y: u.y }];
  }
  function _wreckCells(w) {
    return (Array.isArray(w.cells) && w.cells.length) ? w.cells : [{ x: w.x, y: w.y }];
  }
  function _minCellDist(as, bs) {
    var best = 999;
    for (var i = 0; i < as.length; i++) for (var j = 0; j < bs.length; j++) {
      var d = (WG && typeof WG.hexDistance === 'function') ? WG.hexDistance(as[i].x, as[i].y, bs[j].x, bs[j].y) : 99;
      if (d < best) best = d;
    }
    return best;
  }
  function _orbitPendingWrecks(state) {
    var ws = (state && state.pendingWrecks) || [];
    return ws.filter(function (w) {
      if (!w) return false;
      if (w.arenaId && w.arenaId !== 'orbit' && w.arenaId !== 'space') return false;
      if (w.inPlace === false) return false;
      return true;
    });
  }
  // v3.9：4 格内击毁得标（保持 v3.8/v3.9 规则）
  function awardWreckMarks(state, beforeShips, logs, marks) {
    var arena = state && state.arenas && state.arenas.orbit; if (!arena) return;
    var after = {};
    (arena.units || []).forEach(function (u) { if (u && u.ship && (u.hp || 0) > 0) after[u.uid] = u; });
    var angels = (arena.units || []).filter(isWreckAngel);
    if (!angels.length) return;
    Object.keys(beforeShips).forEach(function (uid) {
      var was = beforeShips[uid], now = after[uid];
      if (now && now.side === was.side) return; // 仍存活
      if (now && now.side !== was.side) return; // 被跳帮/夺取，不算击毁
      var key = _wreckMarkKey(uid, null);
      angels.forEach(function (a) {
        var d = (WG && typeof WG.hexDistance === 'function') ? WG.hexDistance(was.x, was.y, a.x, a.y) : 99;
        if (!(d <= 4)) return;
        if (_angelHasKey(a, key)) return;
        var token = { name: was.name, templateId: was.templateId, side: was.side, x: was.x, y: was.y, round: state.round, source: 'orbit', sourceType: 'death4', shipUid: uid, distance: d, _wreckKey: key };
        if (!_grantWreckMark(a, token, key, 'death4')) return;
        var total = a.wreckTokens.length;
        var text = '【舰骸标记】' + a.name + ' 在 4 格内目击「' + was.name + '」被击毁（距离 ' + d + '），获得 1 枚舰骸标记（现有 ' + total + ' 枚）';
        var le = { round: state.round, type: 'wreck', side: 'apex', text: text, compact: text };
        (state.log = state.log || []).push(le);
        logs.push(le);
        marks.push({ angelUid: a.uid, angelName: a.name, shipName: was.name, shipTemplateId: was.templateId, shipSide: was.side, shipUid: uid, distance: d, total: total, round: state.round, source: 'death4', text: text });
      });
    });
  }
  // v3.9：太空中的天使靠近原地残骸（pendingWrecks，≤1 格）也能拿 1 枚；同一残骸每只天使最多 1 枚，且与 4 格击毁得标不重复。
  function awardNearbyWreckMarks(state, logs, marks) {
    var arena = state && state.arenas && state.arenas.orbit; if (!arena) return;
    var angels = (arena.units || []).filter(isWreckAngel);
    if (!angels.length) return;
    var wrecks = _orbitPendingWrecks(state);
    if (!wrecks.length) return;
    wrecks.forEach(function (w) {
      var wcells = _wreckCells(w);
      var key = _wreckMarkKey(w.shipUid, w.id);
      if (!key) return;
      var shipUid = w.shipUid != null ? w.shipUid : null;
      var templateId = w.templateId || w.shipTemplateId || 'ship';
      angels.forEach(function (a) {
        if (_angelHasKey(a, key)) return;
        var d = _minCellDist(_unitCells(a), wcells);
        if (!(d <= WRECK_NEAR_RADIUS)) return;
        var token = { name: w.name, templateId: templateId, side: w.side, x: w.x, y: w.y, round: state.round, source: 'orbit', sourceType: 'nearWreck', shipUid: shipUid, wreckId: w.id, distance: d, _wreckKey: key };
        if (!_grantWreckMark(a, token, key, 'nearWreck')) return;
        var total = a.wreckTokens.length;
        var text = '【舰骸标记】' + a.name + ' 靠近「' + w.name + '」残骸（距离 ' + d + '），获得 1 枚舰骸标记（现有 ' + total + ' 枚）';
        var le = { round: state.round, type: 'wreck', side: 'apex', text: text, compact: text };
        (state.log = state.log || []).push(le);
        logs.push(le);
        marks.push({ angelUid: a.uid, angelName: a.name, shipName: w.name, shipTemplateId: templateId, shipSide: w.side, shipUid: shipUid, wreckId: w.id, distance: d, total: total, round: state.round, source: 'nearWreck', text: text });
      });
    });
  }

  function advanceRound(battle) {
    if (!battle || !battle.state || battle.winner) {
      return {
        ok: false, rounds: battle ? battle.rounds : 0, logs: [], winner: battle ? battle.winner : null,
        wreckMarks: [], winnerReason: battle ? battle.winnerReason || '' : '', vp: battle ? (battle.vp || vpOf(battle.state)) : null,
        vpDiff: battle ? battle.vpDiff : 0, vpMargin: battle ? battle.vpMargin : VP_MARGIN
      };
    }
    var state = battle.state;
    var logs = [], wreckMarks = [];
    // 若引擎已给出终局（通常是全歼/双方全灭）→ 立即结算（保留淘汰胜；可用 eliminationWins=false 改为按 VP）
    if (state.winner) {
      var dec0 = decideWinner(battle, state, {});
      if (dec0) finalizeWinner(battle, state, dec0, logs);
      return {
        ok: true, rounds: battle.rounds, logs: logs, winner: battle.winner, roundEnd: state.round,
        wreckMarks: [], winnerReason: battle.winnerReason, winnerRule: battle.winnerRule,
        vp: battle.vp, vpDiff: battle.vpDiff, vpMargin: battle.vpMargin
      };
    }
    // 开场先检查：已有原地残骸且天使已在其旁边 → 拿标记（例如上回合末靠近）
    awardNearbyWreckMarks(state, logs, wreckMarks);
    var startRound = state.round;
    var guard = 0;
    while (!state.winner && state.round === startRound && guard++ < 5000) {
      var before = (state.log || []).length;
      var shipsBefore = shipSnapshot(state);
      var r;
      try { r = WGAi.act(state, { doctrine: 'balanced' }); } catch (e) {
        logs.push({ type: 'error', text: '轨道战异常：' + (e && e.message || e) });
        break;
      }
      (state.log || []).slice(before).forEach(function (le) { logs.push({ type: le.type || 'info', text: le.text || '', compact: le.compact || '', round: le.round || startRound }); });
      // 每次行动后检查击毁（舰骸标记）；即便本次行动返回异常，只要舰已死也结算。
      awardWreckMarks(state, shipsBefore, logs, wreckMarks);
      // v3.9：天使靠近原地残骸也能拿标记（与 4 格击毁不重复）
      awardNearbyWreckMarks(state, logs, wreckMarks);
      if (!r || !r.ok) break;
    }
    battle.rounds++;
    var stalled = (!state.winner && state.round === startRound);
    // 终局：全歼（state.winner）优先保留；否则到 maxRounds 按 VP margin 判胜（不再用 sideStrength）。
    var dec = decideWinner(battle, state, {});
    if (dec) finalizeWinner(battle, state, dec, logs);
    else {
      battle.vp = vpOf(state); battle.vpDiff = battle.vp.apex - battle.vp.concord;
      battle.lastLogs = logs;
      battle.history = battle.history || [];
      battle.history.push({ round: battle.rounds, logs: logs.slice(-80) });
    }
    return {
      ok: true, rounds: battle.rounds, logs: logs, stalled: stalled, roundStart: startRound, roundEnd: state.round,
      winner: battle.winner || null, wreckMarks: wreckMarks,
      winnerReason: battle.winnerReason || '', winnerRule: battle.winnerRule || '',
      vp: battle.vp, vpDiff: battle.vpDiff, vpMargin: battle.vpMargin
    };
  }

  global.SGO = {
    createBattle: createBattle, arenaOf: arenaOf, sideCounts: sideCounts, sideStrength: sideStrength,
    advanceRound: advanceRound, decideWinner: decideWinner, vpVerdict: vpVerdict, vpOf: vpOf,
    ORBIT_WIDTH: ORBIT_WIDTH, ORBIT_HEIGHT: ORBIT_HEIGHT, DEFAULT_MAX_ROUNDS: DEFAULT_MAX_ROUNDS,
    VP_MARGIN: VP_MARGIN, WRECK_NEAR_RADIUS: WRECK_NEAR_RADIUS,
    ORBIT_OBJECTIVES: OBJECTIVES, ORBIT_ADDED_UNITS: ADDED_UNITS,
    orbitContent: orbitContent, buildScenario: buildScenario
  };
  if (typeof module === 'object' && module.exports) module.exports = global.SGO;
})(typeof window !== 'undefined' ? window : globalThis);
