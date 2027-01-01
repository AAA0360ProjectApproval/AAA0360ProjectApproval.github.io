/* 星海推演 · 战略模式轨道层
 * 独立大舰队战场：和地面战区同回合并行，每战略回合推进一个轨道回合。
 * 使用原内容里的轨道想定（第 3 个想定）作为舰队战斗；不进入旧想定流程。
 * 轨道层是自动战斗；胜方获得制轨权，每回合 +1 战役点。
 */
(function (global) {
  'use strict';
  var WG = global.WG;
  var WGAi = global.WGAi;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function createBattle(opts) {
    opts = opts || {};
    var content = global.WG_CONTENT;
    var sc = clone(content.scenarios['3']);
    sc.id = 'strategic_orbit';
    sc.name = '战略轨道战 · 北境上空';
    sc.campaign = Object.assign({}, sc.campaign || {}, { maxRounds: 99, vpToWin: 999, vpMargin: 0, startCP: { concord: 0, apex: 0 } });
    delete sc.factionSelect;
    var state = WG.createGame(content, sc, {
      seed: opts.seed || 1,
      humanSides: [],
      doctrine: { concord: 'balanced', apex: 'balanced' },
      quiet: false
    });
    return { id: 'orbit', state: state, rounds: 0, maxRounds: 8, winner: null, history: [], lastLogs: [] };
  }

  function arenaOf(battle) { return battle && battle.state && battle.state.arenas.orbit; }

  function sideCounts(battle) {
    var out = { concord: 0, apex: 0 };
    var a = arenaOf(battle); if (!a) return out;
    a.units.forEach(function (u) { if (out[u.side] != null) out[u.side]++; });
    return out;
  }
  function sideStrength(battle) {
    var out = { concord: 0, apex: 0 };
    var a = arenaOf(battle); if (!a) return out;
    a.units.forEach(function (u) {
      if (out[u.side] != null) out[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5 + (u.maxHp || 0) * 0.15;
    });
    return out;
  }

  // v3.8（古早版本形式）：轨道层战舰被毁时，4 格内仍存活的天使之羽各得 1 枚「舰骸标记」。
  // 旧 v0.8/v0.9 的 wreckTokens；当前主游戏 v0.40 已改为原地残骸，但战略模式这里恢复旧形式给星陨之手用。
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
      // 被击毁：用死前位置；周围 4 格内的每只存活天使各得 1 枚（旧 v0.9 的口径）
      angels.forEach(function (a) {
        var d = (WG && typeof WG.hexDistance === 'function') ? WG.hexDistance(was.x, was.y, a.x, a.y) : 99;
        if (!(d <= 4)) return;
        if (!Array.isArray(a.wreckTokens)) a.wreckTokens = [];
        a.wreckTokens.push({ name: was.name, templateId: was.templateId, side: was.side, x: was.x, y: was.y, round: state.round, source: 'orbit' });
        var total = a.wreckTokens.length;
        var text = '【舰骸标记】' + a.name + ' 在 4 格内目击「' + was.name + '」被击毁（距离 ' + d + '），获得 1 枚舰骸标记（现有 ' + total + ' 枚）';
        var le = { round: state.round, type: 'wreck', side: 'apex', text: text, compact: text };
        (state.log = state.log || []).push(le);
        logs.push(le);
        marks.push({ angelUid: a.uid, angelName: a.name, shipName: was.name, shipTemplateId: was.templateId, shipSide: was.side, distance: d, total: total, round: state.round, text: text });
      });
    });
  }
  function advanceRound(battle) {
    if (!battle || !battle.state || battle.winner) return { ok: false, rounds: battle ? battle.rounds : 0, logs: [], winner: battle ? battle.winner : null, wreckMarks: [] };
    var state = battle.state;
    if (state.winner) {
      battle.winner = state.winner === 'draw' ? 'draw' : state.winner;
      return { ok: true, rounds: battle.rounds, logs: [], winner: battle.winner, roundEnd: state.round, wreckMarks: [] };
    }
    var startRound = state.round;
    var logs = [], wreckMarks = [];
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
      if (!r || !r.ok) break;
    }
    battle.rounds++;
    battle.lastLogs = logs;
    battle.history = battle.history || [];
    battle.history.push({ round: battle.rounds, logs: logs.slice(-80) });
    var stalled = (!state.winner && state.round === startRound);
    if (state.winner) {
      battle.winner = state.winner === 'draw' ? 'draw' : state.winner;
    } else if (battle.rounds >= battle.maxRounds) {
      var s = sideStrength(battle);
      battle.winner = s.concord > s.apex ? 'concord' : (s.apex > s.concord ? 'apex' : 'draw');
    }
    return { ok: true, rounds: battle.rounds, logs: logs, stalled: stalled, roundStart: startRound, roundEnd: state.round, winner: battle.winner || null, wreckMarks: wreckMarks };
  }

  global.SGO = {
    createBattle: createBattle, arenaOf: arenaOf, sideCounts: sideCounts, sideStrength: sideStrength, advanceRound: advanceRound
  };
  if (typeof module === 'object' && module.exports) module.exports = global.SGO;
})(typeof window !== 'undefined' ? window : globalThis);
