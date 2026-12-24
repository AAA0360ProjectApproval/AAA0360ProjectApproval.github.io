/* 《星海推演》批量推演 v0.1
 * 全局导出 WGBatch；Node 下 module.exports 同时可用。
 * WGBatch.run({content, scenarioId, runs, seed, doctrines, onProgress, maxActs})：
 *   同步跑 N 局 AI vs AI（每局不同 seed），返回汇总 + 每局明细 + summary。
 * 不修改传入的 content；每局独立 WG.createGame。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WGBatch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var WG = root.WG;
  if (!WG && typeof require === 'function') { try { WG = require('./engine.js'); root.WG = WG; } catch (e) { WG = null; } }
  var WGAi = root.WGAi;
  if (!WGAi && typeof require === 'function') { try { WGAi = require('./ai.js'); root.WGAi = WGAi; } catch (e) { WGAi = null; } }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function deriveSeed(baseSeed, i) {
    // 第 1 局用 baseSeed 本身，之后每局 +7919；避开 0（引擎会把 0 改成 1）
    var s = (Math.floor(baseSeed) + i * 7919) >>> 0;
    if (s === 0) s = (i + 1) >>> 0;
    return s;
  }
  function emptyEventTotals() {
    return { orbitalStrikes: 0, wrecksPushed: 0, wrecksAuto: 0, reinforcements: 0, kills: 0, losses: 0 };
  }
  function run(opts) {
    opts = opts || {};
    var content = opts.content || root.WG_CONTENT;
    if (!content) throw new Error('WGBatch.run 需要 content（或页面全局 WG_CONTENT）');
    if (!WGAi) throw new Error('WGBatch.run 需要先加载 WGAi（js/ai.js）');
    if (!WG) throw new Error('WGBatch.run 需要先加载 WG（js/engine.js）');
    var runs = Math.floor(Number(opts.runs));
    if (!isNum(runs) || runs < 1) runs = 10;
    if (runs > 2000) runs = 2000;
    var baseSeed = opts.seed != null ? Number(opts.seed) : 20260101;
    if (!isNum(baseSeed)) baseSeed = 20260101;
    baseSeed = baseSeed >>> 0;
    if (baseSeed === 0) baseSeed = 1;
    var doctrines = opts.doctrines != null ? opts.doctrines : null;
    var maxActs = opts.maxActs || 3000;
    var scenarioId = opts.scenarioId;
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

    var wins = { concord: 0, apex: 0, draw: 0 };
    var perRun = [];
    var eventTotals = emptyEventTotals();
    var sumRounds = 0, sumVPc = 0, sumVPa = 0, sumLossC = 0, sumLossA = 0, sumKillsC = 0, sumKillsA = 0;
    var stalledRuns = 0, totalActs = 0;
    var t0 = Date.now();

    for (var i = 0; i < runs; i++) {
      var seed = deriveSeed(baseSeed, i);
      var g = WG.createGame(content, scenarioId, {
        seed: seed,
        humanSides: [],
        doctrine: doctrines || undefined,
        quiet: true
      });
      var pg = WGAi.playGame(g, { maxActs: maxActs });
      var winner = g.winner || 'draw';
      if (!g.winner) stalledRuns++;
      wins[winner] = (wins[winner] || 0) + 1;
      var rounds = g.round;
      var vp = { concord: g.vp.concord, apex: g.vp.apex };
      var losses = { concord: g.stats.concord.losses, apex: g.stats.apex.losses };
      var kills = { concord: g.stats.concord.kills, apex: g.stats.apex.kills };
      var ev = {
        orbitalStrikes: (g.stats.concord.orbitalStrikes || 0) + (g.stats.apex.orbitalStrikes || 0),
        wrecksPushed: (g.stats.concord.wrecksPushed || 0) + (g.stats.apex.wrecksPushed || 0),
        wrecksAuto: g.stats.autoWrecks || 0,
        reinforcements: (g.stats.concord.reinforcements || 0) + (g.stats.apex.reinforcements || 0),
        kills: kills.concord + kills.apex
      };
      sumRounds += rounds;
      sumVPc += vp.concord;
      sumVPa += vp.apex;
      sumLossC += losses.concord;
      sumLossA += losses.apex;
      sumKillsC += kills.concord;
      sumKillsA += kills.apex;
      eventTotals.orbitalStrikes += ev.orbitalStrikes;
      eventTotals.wrecksPushed += ev.wrecksPushed;
      eventTotals.wrecksAuto += ev.wrecksAuto;
      eventTotals.reinforcements += ev.reinforcements;
      eventTotals.kills += ev.kills;
      eventTotals.losses += losses.concord + losses.apex;
      totalActs += pg.acts;
      perRun.push({
        index: i + 1,
        seed: seed,
        winner: winner,
        rounds: rounds,
        endReason: g.endReason || '',
        vp: vp,
        losses: losses,
        kills: kills,
        events: ev,
        acts: pg.acts,
        stalled: !!pg.stalled
      });
      if (onProgress) { try { onProgress(i + 1, runs); } catch (e) { /* 回调异常不影响批量 */ } }
    }

    var winRate = {
      concord: wins.concord / runs,
      apex: wins.apex / runs,
      draw: wins.draw / runs
    };
    var avgRounds = sumRounds / runs;
    var avgVP = { concord: sumVPc / runs, apex: sumVPa / runs };
    var avgLosses = { concord: sumLossC / runs, apex: sumLossA / runs };
    var avgKills = { concord: sumKillsC / runs, apex: sumKillsA / runs };
    var elapsedMs = Date.now() - t0;

    function pct(v) { return (Math.round(v * 1000) / 10) + '%'; }
    function fx(v) { return Math.round(v * 100) / 100; }
    var headline = (scenarioId || (content.scenarios && content.scenarios[0] && content.scenarios[0].id) || '') +
      ' ×' + runs + '局：帝国 ' + pct(winRate.concord) + ' / 高萌 ' + pct(winRate.apex) + ' / 平局 ' + pct(winRate.draw) +
      '，平均 ' + fx(avgRounds) + ' 回合，平均 VP ' + fx(avgVP.concord) + ':' + fx(avgVP.apex) +
      '；轨道打击 ' + eventTotals.orbitalStrikes + '、推坠舰 ' + eventTotals.wrecksPushed + '、自动坠毁 ' + eventTotals.wrecksAuto +
      '、增援 ' + eventTotals.reinforcements;

    var summary = {
      scenarioId: scenarioId,
      runs: runs,
      seed: baseSeed,
      doctrines: doctrines,
      wins: wins,
      winRate: winRate,
      avgRounds: avgRounds,
      avgVP: avgVP,
      avgLosses: avgLosses,
      avgKills: avgKills,
      eventTotals: eventTotals,
      stalledRuns: stalledRuns,
      totalActs: totalActs,
      actsPerRun: totalActs / runs,
      elapsedMs: elapsedMs,
      headline: headline
    };

    return {
      runs: runs,
      wins: wins,
      winRate: winRate,
      avgRounds: avgRounds,
      avgVP: avgVP,
      avgLosses: avgLosses,
      avgKills: avgKills,
      eventTotals: eventTotals,
      perRun: perRun,
      summary: summary,
      scenarioId: scenarioId,
      seed: baseSeed,
      doctrines: doctrines,
      stalledRuns: stalledRuns,
      elapsedMs: elapsedMs
    };
  }

  return { run: run };
});
