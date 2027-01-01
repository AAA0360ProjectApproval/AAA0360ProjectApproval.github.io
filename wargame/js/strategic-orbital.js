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

  function advanceRound(battle) {
    if (!battle || !battle.state || battle.winner) return { ok: false, rounds: battle ? battle.rounds : 0, logs: [], winner: battle ? battle.winner : null };
    var state = battle.state;
    if (state.winner) {
      battle.winner = state.winner === 'draw' ? 'draw' : state.winner;
      return { ok: true, rounds: battle.rounds, logs: [], winner: battle.winner, roundEnd: state.round };
    }
    var startRound = state.round;
    var logs = [];
    var guard = 0;
    while (!state.winner && state.round === startRound && guard++ < 5000) {
      var before = (state.log || []).length;
      var r;
      try { r = WGAi.act(state, { doctrine: 'balanced' }); } catch (e) {
        logs.push({ type: 'error', text: '轨道战异常：' + (e && e.message || e) });
        break;
      }
      if (!r || !r.ok) break;
      (state.log || []).slice(before).forEach(function (le) { logs.push({ type: le.type || 'info', text: le.text || '', compact: le.compact || '', round: le.round || startRound }); });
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
    return { ok: true, rounds: battle.rounds, logs: logs, stalled: stalled, roundStart: startRound, roundEnd: state.round, winner: battle.winner || null };
  }

  global.SGO = {
    createBattle: createBattle, arenaOf: arenaOf, sideCounts: sideCounts, sideStrength: sideStrength, advanceRound: advanceRound
  };
  if (typeof module === 'object' && module.exports) module.exports = global.SGO;
})(typeof window !== 'undefined' ? window : globalThis);
