/* 星海推演 · 战略模式自动战术战斗
 * 用原战术引擎生成一场“局部战术战斗”，但玩家不直接控制战术单位：
 * 每个战略回合推进一个战术回合，双方 AI 自动打；空军/天使在战斗进行中可加入。
 * 战斗结束由战略层判断（全灭 / 4 回合后战力低者撤退），幸存者按编制回传。
 */
(function (global) {
  'use strict';
  var WG = global.WG;
  var WGAi = global.WGAi;
  var DATA = global.STRATEGIC_DATA;
  var contentCache = null;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function baseContent() {
    if (contentCache) return contentCache;
    var c = clone(global.WG_CONTENT);
    Object.keys(DATA.newUnits || {}).forEach(function (id) { c.units[id] = clone(DATA.newUnits[id]); });
    var baseAngel = c.units.apex_vanguard;
    if (baseAngel) {
      var a = clone(baseAngel);
      var o = DATA.angelOverrides || {};
      Object.keys(o).forEach(function (k) { a[k] = clone(o[k]); });
      a.name = o.name || a.name;
      a.short = o.short || a.short;
      a.role = o.role || a.role;
      // 战略模式的地面限定：不改原单位；只在这个克隆模板上生效。
      c.units.apex_vanguard_strategic = a;
    }
    contentCache = c;
    return c;
  }

  function tacticalMapFor(terrain) {
    var m = (DATA.tacticalMaps || {})[terrain] || DATA.tacticalMaps.plains;
    return m;
  }

  function scenarioFor(battleId, terrain, regionName) {
    var m = tacticalMapFor(terrain);
    var w = m.width, h = m.height;
    var entry = { concord: [], apex: [] };
    for (var y = 1; y < h; y += 2) {
      entry.concord.push([1, Math.min(h - 2, y)]);
      entry.apex.push([w - 2, Math.min(h - 2, y)]);
    }
    // 占位单位只为让 createGame 不一开局就判“双方全灭”；创建后立刻移除。
    var units = [
      { type: 'concord_rifle', x: 2, y: 2, facing: 0, domain: 'ground' },
      { type: 'apex_scout_robot', x: w - 3, y: 2, facing: 3, domain: 'ground' }
    ];
    return {
      id: 'strategic_battle_' + battleId,
      name: '战略战斗 · ' + (regionName || terrain),
      mode: 'tactical',
      difficulty: '战略',
      tagline: '战略模式自动战术战斗',
      brief: { concord: '战略模式自动战斗', apex: '战略模式自动战斗' },
      arenas: {
        tactical: {
          type: 'tactical',
          name: '战术战场',
          width: w,
          height: h,
          map: m.map.slice(),
          objectives: [],
          units: units,
          entry: entry,
          initiative: 'concord'
        }
      },
      campaign: { maxRounds: 99, vpToWin: 999, vpMargin: 0, startCP: { concord: 0, apex: 0 } }
    };
  }

  function formationUnits(formation, arr) {
    arr = arr || [];
    var r = formation.roster || {};
    Object.keys(r).forEach(function (tid) {
      var n = Math.max(0, Math.floor(Number(r[tid]) || 0));
      for (var i = 0; i < n; i++) arr.push(tid);
    });
    return arr;
  }

  function createBattle(spec) {
    spec = spec || {};
    var content = baseContent();
    var bid = spec.id || ('b' + (spec.seed || 1) + '_' + Date.now());
    var scenario = scenarioFor(bid, spec.terrain || 'plains', spec.regionName || '');
    var state = WG.createGame(content, scenario, {
      seed: spec.seed || 1,
      humanSides: [],
      doctrine: { concord: 'balanced', apex: 'balanced' },
      quiet: false
    });
    // 移除占位
    state.arenaOrder.forEach(function (aid) {
      state.arenas[aid].units.slice().forEach(function (u) { WG.removeUnit(state, u.uid); });
    });
    var battle = {
      id: bid,
      regionId: spec.regionId || null,
      regionName: spec.regionName || '',
      terrain: spec.terrain || 'plains',
      state: state,
      rounds: 0,
      maxRounds: 4,
      formations: (spec.formations || []).slice(),
      airFormations: [],
      units: {} // formationId -> {tpl: count}
    };
    // 先加地面部队，再加已经在场/后来加入的空军；全部带 formationId 标签。
    (spec.formations || []).forEach(function (f) {
      if (!f || f.air) return;
      addFormationUnits(battle, f);
    });
    // 空军的初始加入由战略层在战斗阶段统一调用 addAirFormation（避免此时漏掉回合状态）。
    return battle;
  }

  function addFormationUnits(battle, formation) {
    var state = battle.state;
    var content = state.content;
    var w = state.arenas.tactical.width;
    var count = 0;
    formationUnits(formation).forEach(function (tid) {
      var near = formation.side === 'concord'
        ? { x: 2, y: 9, maxDist: 20 }
        : { x: w - 3, y: 9, maxDist: 20 };
      var u = WG.spawnUnit(state, 'tactical', tid, {
        side: formation.side,
        formationId: formation.id,
        near: near,
        air: !!(content.units[tid] && content.units[tid].domains && content.units[tid].domains.indexOf('air') >= 0 && content.units[tid].domains.indexOf('ground') < 0)
      });
      if (u) count++;
    });
    return count;
  }

  function addAirFormation(battle, formation) {
    if (!battle || !formation) return 0;
    if (battle.airFormations.indexOf(formation.id) < 0) battle.airFormations.push(formation.id);
    var state = battle.state;
    var w = state.arenas.tactical.width;
    var count = 0;
    formationUnits(formation).forEach(function (tid) {
      var near = formation.side === 'concord'
        ? { x: 2, y: 9, maxDist: 20 }
        : { x: w - 3, y: 9, maxDist: 20 };
      var u = WG.spawnUnit(state, 'tactical', tid, {
        side: formation.side,
        formationId: formation.id,
        near: near,
        air: true
      });
      if (u) count++;
    });
    return count;
  }

  function removeFormation(battle, formationId) {
    if (!battle) return {};
    var state = battle.state;
    var survivors = {};
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      ar.units.slice().forEach(function (u) {
        if (u.strategicFormationId !== formationId) return;
        survivors[u.templateId] = (survivors[u.templateId] || 0) + 1;
        WG.removeUnit(state, u.uid);
      });
    });
    var idx = battle.airFormations.indexOf(formationId);
    if (idx >= 0) battle.airFormations.splice(idx, 1);
    return survivors;
  }

  function survivors(battle) {
    var out = {};
    battle.state.arenaOrder.forEach(function (aid) {
      battle.state.arenas[aid].units.forEach(function (u) {
        if (!u.strategicFormationId) return;
        var g = out[u.strategicFormationId] || (out[u.strategicFormationId] = {});
        g[u.templateId] = (g[u.templateId] || 0) + 1;
      });
    });
    return out;
  }

  function sideCounts(battle) {
    var out = { concord: 0, apex: 0 };
    battle.state.arenaOrder.forEach(function (aid) {
      battle.state.arenas[aid].units.forEach(function (u) {
        if (out[u.side] != null) out[u.side]++;
      });
    });
    return out;
  }

  function sideStrength(battle) {
    var out = { concord: 0, apex: 0 };
    battle.state.arenaOrder.forEach(function (aid) {
      battle.state.arenas[aid].units.forEach(function (u) {
        if (out[u.side] != null) out[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5;
      });
    });
    return out;
  }

  function advanceRound(battle) {
    if (!battle || !battle.state || battle.state.winner) return { ok: false, rounds: battle ? battle.rounds : 0, logs: [] };
    var state = battle.state;
    var startRound = state.round;
    var logs = [];
    var guard = 0;
    while (!state.winner && state.round === startRound && guard++ < 4000) {
      var before = (state.log || []).length;
      var r;
      try { r = WGAi.act(state, { doctrine: 'balanced' }); } catch (e) {
        logs.push({ type: 'error', text: '自动战斗异常：' + (e && e.message || e) });
        break;
      }
      if (!r || !r.ok) break;
      var after = (state.log || []).slice(before);
      after.forEach(function (le) { logs.push({ type: le.type || 'info', text: le.text || '', compact: le.compact || '', round: le.round || startRound }); });
    }
    battle.rounds++;
    // 防止没有推进：强行结束该回合（战略层会按战力判撤退）
    var stalled = (!state.winner && state.round === startRound);
    return { ok: true, rounds: battle.rounds, logs: logs, stalled: stalled, roundStart: startRound, roundEnd: state.round, winner: state.winner || null };
  }

  global.SGBattle = {
    baseContent: baseContent,
    tacticalMapFor: tacticalMapFor,
    createBattle: createBattle,
    addFormationUnits: addFormationUnits,
    addAirFormation: addAirFormation,
    removeFormation: removeFormation,
    survivors: survivors,
    sideCounts: sideCounts,
    sideStrength: sideStrength,
    advanceRound: advanceRound
  };
  if (typeof module === 'object' && module.exports) module.exports = global.SGBattle;
})(typeof window !== 'undefined' ? window : globalThis);
