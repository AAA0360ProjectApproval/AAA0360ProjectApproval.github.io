/* 星海推演 · 批量推演面板（AI 对 AI 统计）
 * 按 WGBatch.run({content, scenarioId, runs, seed, doctrines, humanSides, onProgress}) 约定调用；
 * 为保持界面响应，分批调用（每批 1～10 局）并按批合并结果。 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var doc = global.document;

  /* v0.63：带双方阵营选择（factionSelect）的想定暂不支持批量（旧双方逻辑）→ 批次下拉排除 */
  UI.batchScenarios = function () {
    return UI.scenarioList().filter(function (s) { return !s.factionSelect; });
  };

  var st = UI.batch = {
    scenarioId: null,
    doctrines: { concord: 'balanced', apex: 'balanced' },
    runs: 20,
    custom: '',
    seed: '',
    running: false,
    cancelFlag: false,
    done: 0,
    total: 0,
    result: null,
    error: '',
    notice: '',
    elapsed: 0,
    startedAt: 0,
    lastSeed: null,
    tableOpen: false
  };

  function aiOk() { return !!(global.WGBatch && typeof global.WGBatch.run === 'function'); }

  st.open = function (opts) {
    opts = opts || {};
    var scenarios = UI.batchScenarios();
    if (!scenarios.length) { UI.toast('没有可用的想定。', 'error'); return; }
    if (!st.scenarioId || !UI.findScenario(st.scenarioId)) {
      st.scenarioId = opts.scenarioId || scenarios[0].id;
      var sc = UI.findScenario(st.scenarioId);
      st.doctrines = { concord: UI.ngDefaultDoctrine(sc, 'concord'), apex: UI.ngDefaultDoctrine(sc, 'apex') };
    }
    if (opts.scenarioId && UI.findScenario(opts.scenarioId)) {
      st.scenarioId = opts.scenarioId;
      var sc2 = UI.findScenario(st.scenarioId);
      st.doctrines = { concord: UI.ngDefaultDoctrine(sc2, 'concord'), apex: UI.ngDefaultDoctrine(sc2, 'apex') };
    }
    var overlay = UI.openModal({
      id: 'batch', size: 'full', className: 'modal-batch-overlay',
      html: '<div class="batch-shell">' + st.html() + '</div>',
      dismiss: false, closable: true,
      onClose: function () {
        st.cancelFlag = true;
        if (st.running) {
          /* 运行中直接关闭：停止后续批次，清掉半成品，下次打开是干净状态 */
          st.running = false; st.result = null; st._acc = null; st.done = 0; st.total = 0;
          st.error = ''; st.notice = '';
        }
      }
    });
    if (opts.tableOpen) st.tableOpen = true;
    overlay.addEventListener('click', st.onClick);
    overlay.addEventListener('input', st.onInput);
    overlay.addEventListener('change', st.onChange);
    overlay.addEventListener('toggle', function (e) {
      if (e.target && e.target.matches && e.target.matches('[data-bt-details]')) st.tableOpen = !!e.target.open;
    }, true);
    if (opts.run) setTimeout(function () { if (!st.running) st.start(); }, 80);
  };
  st.close = function () { if (st.running) st.cancelFlag = true; UI.closeModal('batch'); };

  st.sc = function () { return UI.findScenario(st.scenarioId) || UI.scenarioList()[0]; };

  st.html = function () {
    var scenarios = UI.batchScenarios();
    var sc = st.sc();
    var can = aiOk();
    var scOpts = scenarios.map(function (s) { return '<option value="' + UI.attr(s.id) + '"' + (s.id === st.scenarioId ? ' selected' : '') + '>' + UI.esc(s.name || s.id) + '（' + UI.esc(UI.modeName(s.mode)) + '）</option>'; }).join('');
    var docOpts = function (side) {
      var list = UI.ngDoctrines(side);
      var cur = st.doctrines[side];
      if (!list.some(function (d) { return d.id === cur; })) cur = list[0].id;
      return list.map(function (d) { return '<option value="' + UI.attr(d.id) + '"' + (d.id === cur ? ' selected' : '') + '>' + UI.esc(d.name || d.id) + (d.desc ? ' — ' + UI.esc(d.desc) : '') + '</option>'; }).join('');
    };
    var isPreset = [10, 20, 50, 100].indexOf(Number(st.runs)) >= 0 && !st.custom;
    var runChips = [10, 20, 50, 100].map(function (n) {
      var on = !st.custom && Number(st.runs) === n;
      return '<button class="run-chip' + (on ? ' is-on' : '') + '" data-bt-runs="' + n + '">' + n + ' 局</button>';
    }).join('');
    var unavailable = '';
    if (!can) unavailable = '<div class="batch-error">未检测到批量推演模块（<b>js/batch.js</b>）。请确认文件已加载；批量推演需要 <code>WGBatch.run</code> 与 AI 模块。</div>';
    if (!st.scenarioId) st.scenarioId = scenarios[0] && scenarios[0].id;
    return '<div class="batch-head">' +
        '<div class="batch-title"><div class="m-icon apex">' + UI.icon('chart') + '</div><div><h2>批量推演</h2><p>让两方 AI 连续对战，统计胜率 / 战损 / 关键事件，用来检验平衡与战术</p></div></div>' +
        '<div class="batch-head-actions">' +
          '<button class="btn" data-bt-action="export-csv"' + (st.result ? '' : ' disabled') + ' title="导出每局结果 CSV（Excel 可直接打开）">' + UI.icon('download') + '导出 CSV</button>' +
          '<button class="btn" data-bt-action="export-json"' + (st.result ? '' : ' disabled') + ' title="导出完整结果 JSON">' + UI.icon('download') + '导出 JSON</button>' +
          '<button class="icon-btn m-close" data-bt-action="close" title="关闭">' + UI.icon('x') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="batch-body">' +
        unavailable +
        '<div class="batch-config">' +
          '<label class="field"><span class="field-label">想定</span><select class="select" data-bt-scn>' + scOpts + '</select></label>' +
          '<label class="field"><span class="field-label">黑棱 AI 风格</span><select class="select" data-bt-doc="concord">' + docOpts('concord') + '</select></label>' +
          '<label class="field"><span class="field-label">高萌 AI 风格</span><select class="select" data-bt-doc="apex">' + docOpts('apex') + '</select></label>' +
          '<label class="field"><span class="field-label">随机种子 <span class="fh">留空 = 随机</span></span><input class="input" type="text" inputmode="numeric" data-bt-seed placeholder="自动" value="' + UI.attr(st.seed || '') + '"></label>' +
          '<div class="field"><span class="field-label">对局数 <span class="fh">自定义 1–500</span></span><div class="run-counts">' + runChips + '<input class="input run-custom" type="number" min="1" max="500" data-bt-custom placeholder="自定" value="' + UI.attr(st.custom || '') + '"></div></div>' +
        '</div>' +
        '<div class="batch-run-row">' +
          '<button class="btn btn-primary" data-bt-start' + (st.running || !can ? ' disabled' : '') + '>' + UI.icon('play') + (st.result ? '重新推演' : '开始推演') + '</button>' +
          '<button class="btn btn-danger" data-bt-cancel' + (st.running ? '' : ' hidden') + '>' + UI.icon('pause') + '取消</button>' +
          '<span class="batch-hint">提示：批量推演始终由 AI 操作双方，不会影响当前对局；内容以编辑器保存的最新版本为准。跨战场想定（联动）也会被完整模拟。</span>' +
        '</div>' +
        '<div class="batch-progress"' + (st.running ? '' : ' hidden') + ' data-bt-progress>' +
          '<div class="bp-bar"><div class="bp-fill" data-bt-fill style="width:' + (st.total ? Math.round(st.done / st.total * 100) : 0) + '%"></div></div>' +
          '<div class="bp-info" data-bt-info>已完成 ' + st.done + ' / ' + st.total + ' 局</div>' +
        '</div>' +
        (st.error ? '<div class="batch-error">' + UI.icon('alert') + ' ' + UI.esc(st.error) + '</div>' : '') +
        '<div data-bt-result>' + st.resultHtml() + '</div>' +
      '</div>';
  };

  st.resultHtml = function () {
    var r = st.result;
    if (!r) {
      return '<div class="batch-empty">' + UI.icon('chart') + '还没有结果。<br>选好想定、双方 AI 风格与局数后，点击「开始推演」。<br><span class="dim">建议先用 20 局试试速度，再跑 50～100 局看趋势。</span></div>';
    }
    var runs = r.runs || 0;
    var wins = r.wins || { concord: 0, apex: 0, draw: 0 };
    var total = (wins.concord || 0) + (wins.apex || 0) + (wins.draw || 0) || runs || 1;
    var pc = Math.round((wins.concord || 0) / total * 100), pa = Math.round((wins.apex || 0) / total * 100), pd = 100 - pc - pa;
    if (pd < 0) pd = 0;
    var avgR = Number(r.avgRounds) || 0;
    var avgVP = r.avgVP || {};
    var avgL = r.avgLosses || {};
    var ev = r.eventTotals || {};
    function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
    function evVal(keys) { for (var i = 0; i < keys.length; i++) if (ev[keys[i]] != null) return ev[keys[i]]; return 0; }
    var vpC = typeof avgVP === 'number' ? avgVP : num(avgVP.concord);
    var vpA = typeof avgVP === 'number' ? avgVP : num(avgVP.apex);
    var lC = typeof avgL === 'number' ? avgL : num(avgL.concord);
    var lA = typeof avgL === 'number' ? avgL : num(avgL.apex);
    var seedTxt = st.lastSeed != null ? st.lastSeed : (r.seed != null ? r.seed : '—');
    var sc = st.sc();
    var events = [
      { k: '轨道轰炸', v: evVal(['orbitalStrikes', 'orbitalStrike']), unit: '次', icon: 'orbit' },
      { k: '推坠舰', v: evVal(['wrecksPushed', 'wreckPushed']), unit: '次', icon: 'zap' },
      { k: '自动坠落坠舰', v: evVal(['wrecksAuto', 'autoWrecks', 'autoCrash']), unit: '艘', icon: 'skull' },
      { k: '增援', v: evVal(['reinforcements', 'reinforce']), unit: '次', icon: 'users' },
      { k: '击毁合计', v: evVal(['kills', 'totalKills']), unit: '单位', icon: 'sword' }
    ];
    var html = '<div class="batch-summary">' +
      '<div class="batch-hero">' +
        '<div class="batch-card"><h4>' + UI.icon('trophy') + '胜率 · ' + UI.esc(sc ? (sc.name || sc.id) : '') + ' · ' + runs + ' 局' + (st.elapsed ? ' · 用时 ' + st.elapsed.toFixed(1) + ' 秒' : '') + '</h4>' +
          '<div class="winbar">' +
            (pc > 0 ? '<span class="wb concord" style="width:' + pc + '%">' + (pc >= 8 ? '黑棱 ' + pc + '%' : '') + '</span>' : '') +
            (pd > 0 ? '<span class="wb draw" style="width:' + pd + '%">' + (pd >= 8 ? '平 ' + pd + '%' : '') + '</span>' : '') +
            (pa > 0 ? '<span class="wb apex" style="width:' + pa + '%">' + (pa >= 8 ? '高萌 ' + pa + '%' : '') + '</span>' : '') +
          '</div>' +
          '<div class="win-legend">' +
            '<span class="win-leg concord"><span class="sdot"></span>黑棱帝国 <b>' + (wins.concord || 0) + ' 胜</b> · ' + (Math.round((wins.concord || 0) / total * 1000) / 10) + '%</span>' +
            '<span class="win-leg apex"><span class="sdot"></span>高萌联合体 <b>' + (wins.apex || 0) + ' 胜</b> · ' + (Math.round((wins.apex || 0) / total * 1000) / 10) + '%</span>' +
            '<span class="win-leg draw"><span class="sdot"></span>平局 <b>' + (wins.draw || 0) + '</b> · ' + (Math.round((wins.draw || 0) / total * 1000) / 10) + '%</span>' +
          '</div>' +
          '<div class="batch-hint" style="margin-top:9px">种子 ' + UI.esc(String(seedTxt)) + ' · 黑棱 AI：' + UI.esc(UI.batchDocName('concord')) + ' · 高萌 AI：' + UI.esc(UI.batchDocName('apex')) + '</div>' +
        '</div>' +
        '<div class="batch-metrics">' +
          '<div class="bm"><div class="bm-k">平均回合</div><div class="bm-v">' + (Math.round(avgR * 10) / 10) + '<small>回合</small></div><div class="bm-sub">上限 ' + UI.maxRounds({ campaign: { maxRounds: sc && sc.campaign ? sc.campaign.maxRounds : 0 } }) + '</div></div>' +
          '<div class="bm"><div class="bm-k">平均 VP</div><div class="bm-v">' + (Math.round(vpC * 10) / 10) + ' : ' + (Math.round(vpA * 10) / 10) + '</div><div class="bm-sub"><span class="c">黑棱</span> : <span class="a">高萌</span></div></div>' +
          '<div class="bm"><div class="bm-k">平均战损</div><div class="bm-v">' + (Math.round(lC * 10) / 10) + ' : ' + (Math.round(lA * 10) / 10) + '</div><div class="bm-sub"><span class="c">黑棱</span> : <span class="a">高萌</span></div></div>' +
          '<div class="bm"><div class="bm-k">总对局</div><div class="bm-v">' + runs + '<small>局</small></div><div class="bm-sub">' + (st.result && st.result.truncated ? '已截断显示' : '全部完成') + '</div></div>' +
        '</div>' +
      '</div>' +
      '<div class="batch-events">' + events.map(function (e) {
        return '<div class="bt-ev"><span class="ev-ic">' + UI.icon(e.icon) + '</span><span><span class="ev-k">' + e.k + '</span><span class="ev-v">' + e.v + '<small>' + e.unit + '</small></span></span></div>';
      }).join('') + '</div>';
    // 每局表
    var per = r.perRun || [];
    if (per.length) {
      var rows = per.map(function (p, i) {
        var w = p.winner || 'draw';
        var wl = w === 'concord' ? '黑棱' : w === 'apex' ? '高萌' : '平局';
        var wc = w === 'concord' ? 'concord' : w === 'apex' ? 'apex' : 'draw';
        var vp = p.vp || {}, lo = p.losses || {}, evs = p.events || {};
        return '<tr>' +
          '<td>' + (p.index != null ? p.index : i + 1) + '</td>' +
          '<td>' + UI.esc(String(p.seed != null ? p.seed : '—')) + '</td>' +
          '<td><span class="w-win ' + wc + '"><span class="w-dot"></span>' + wl + '</span></td>' +
          '<td>' + (p.rounds != null ? p.rounds : '—') + '</td>' +
          '<td>' + (vp.concord != null ? vp.concord : '—') + ' : ' + (vp.apex != null ? vp.apex : '—') + '</td>' +
          '<td>' + (lo.concord != null ? lo.concord : '—') + ' : ' + (lo.apex != null ? lo.apex : '—') + '</td>' +
          '<td>' + (evs.orbitalStrikes != null ? evs.orbitalStrikes : '—') + '</td>' +
          '<td>' + (evs.wrecksPushed != null ? evs.wrecksPushed : '—') + '</td>' +
          '<td>' + (evs.reinforcements != null ? evs.reinforcements : '—') + '</td>' +
        '</tr>';
      }).join('');
      html += '<details class="batch-detail-box"' + (st.tableOpen ? ' open' : '') + ' data-bt-details>' +
        '<summary><span class="bdh-l">' + UI.icon('layers') + '每局结果（' + per.length + ' 局）</span><span class="dim">点击展开 / 收起</span></summary>' +
        '<div class="batch-table-wrap"><table class="batch-table"><thead><tr><th>局</th><th>种子</th><th>胜方</th><th>回合</th><th>VP（黑棱 : 高萌）</th><th>战损（黑棱 : 高萌）</th><th>轨道轰炸</th><th>推坠舰</th><th>增援</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '</details>';
    } else {
      html += '<div class="batch-hint">本次结果未包含每局明细（WGBatch.run 未返回 perRun）；总结数据仍可导出 JSON。</div>';
    }
    if (st.notice) html += '<div class="batch-hint" style="color:#ffe1a0">' + UI.icon('info') + ' ' + UI.esc(st.notice) + '</div>';
    html += '</div>';
    return html;
  };

  UI.batchDocName = function (side) {
    var id = st.doctrines[side];
    var list = UI.ngDoctrines(side);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name || id;
    return id || '—';
  };

  st.render = function () {
    var overlay = UI.$('[data-modal-id="batch"]');
    if (!overlay) return;
    var mb = overlay.querySelector('.modal-body');
    if (mb) mb.innerHTML = '<div class="batch-shell">' + st.html() + '</div>';
  };

  st.updateProgressUI = function () {
    var overlay = UI.$('[data-modal-id="batch"]'); if (!overlay) return;
    var prog = overlay.querySelector('[data-bt-progress]');
    var fill = overlay.querySelector('[data-bt-fill]');
    var info = overlay.querySelector('[data-bt-info]');
    var cancelBtn = overlay.querySelector('[data-bt-cancel]');
    var startBtn = overlay.querySelector('[data-bt-start]');
    if (prog) prog.hidden = !st.running;
    if (fill) fill.style.width = (st.total ? Math.round(st.done / st.total * 100) : 0) + '%';
    if (info) info.textContent = '已完成 ' + st.done + ' / ' + st.total + ' 局' + (st.running ? ' · 已用 ' + ((Date.now() - st.startedAt) / 1000).toFixed(1) + ' 秒' : '');
    if (cancelBtn) cancelBtn.hidden = !st.running;
    if (startBtn) startBtn.disabled = st.running || !aiOk();
  };

  st.onClick = function (e) {
    var t = e.target.closest ? e.target.closest('[data-bt-runs],[data-bt-start],[data-bt-cancel],[data-bt-action]') : null;
    if (!t) return;
    if (t.hasAttribute('data-bt-runs')) {
      var n = Number(t.getAttribute('data-bt-runs'));
      st.runs = n; st.custom = '';
      var inp = UI.$('[data-bt-custom]'); if (inp) inp.value = '';
      UI.$$('.run-chip').forEach(function (c) { c.classList.toggle('is-on', Number(c.getAttribute('data-bt-runs')) === n); });
      return;
    }
    if (t.hasAttribute('data-bt-start')) { st.start(); return; }
    if (t.hasAttribute('data-bt-cancel')) {
      if (st.running) { st.cancelFlag = true; st.notice = '正在取消：等待当前批次完成…'; UI.toast('正在取消批量推演…', 'info'); }
      return;
    }
    var action = t.getAttribute('data-bt-action');
    if (action === 'close') { st.close(); return; }
    if (action === 'export-csv') { st.exportCSV(); return; }
    if (action === 'export-json') { st.exportJSON(); return; }
  };

  st.onInput = function (e) {
    var t = e.target;
    if (!t || !t.hasAttribute) return;
    if (t.hasAttribute('data-bt-custom')) {
      st.custom = t.value;
      var n = Math.floor(Number(t.value));
      if (t.value.trim() !== '' && isFinite(n) && n >= 1) st.runs = Math.min(500, n);
      UI.$$('.run-chip').forEach(function (c) { c.classList.remove('is-on'); });
      return;
    }
    if (t.hasAttribute('data-bt-seed')) { st.seed = t.value; return; }
  };

  st.onChange = function (e) {
    var t = e.target;
    if (!t || !t.hasAttribute) return;
    if (t.hasAttribute('data-bt-scn')) {
      if (st.running) { UI.toast('推演进行中，暂时不能切换想定。', 'warn'); st.render(); return; }
      st.scenarioId = t.value;
      var sc = UI.findScenario(st.scenarioId);
      st.doctrines = { concord: UI.ngDefaultDoctrine(sc, 'concord'), apex: UI.ngDefaultDoctrine(sc, 'apex') };
      st.render();
      return;
    }
    if (t.hasAttribute('data-bt-doc')) { st.doctrines[t.getAttribute('data-bt-doc')] = t.value; return; }
    if (t.hasAttribute('data-bt-custom')) {
      var raw = t.value.trim();
      if (raw === '') { st.custom = ''; return; }
      var n = Math.floor(Number(raw));
      if (!isFinite(n) || n < 1) { UI.toast('局数需要是 1–500 的整数。', 'warn'); t.value = ''; st.custom = ''; return; }
      if (n > 500) { n = 500; t.value = '500'; UI.toast('一次最多推演 500 局，已调整为 500。', 'warn'); }
      st.custom = String(n); st.runs = n;
      return;
    }
    if (t.hasAttribute('data-bt-seed')) { st.seed = t.value; return; }
  };

  /* ------------------------------ 运行 ------------------------------ */
  st.start = function () {
    if (st.running) return;
    if (!aiOk()) { UI.toast('未检测到批量推演模块（js/batch.js）。', 'error'); return; }
    if (!UI.content) { UI.toast('内容未加载。', 'error'); return; }
    var sc = UI.findScenario(st.scenarioId);
    if (!sc) { st.error = '请先生成一个想定。'; st.render(); return; }
    var runs = Math.floor(Number(st.runs));
    if (!isFinite(runs) || runs < 1) { UI.toast('局数需要是 1–500 的整数。', 'warn'); return; }
    if (runs > 500) runs = 500;
    st.runs = runs;
    var baseSeed;
    if (st.seed !== '' && st.seed != null && isFinite(Number(st.seed))) baseSeed = Math.abs(Number(st.seed)) >>> 0;
    else baseSeed = ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    if (!baseSeed) baseSeed = 1;
    var cfg = {
      scenarioId: st.scenarioId, runs: runs, seed: baseSeed,
      doctrines: { concord: st.doctrines.concord, apex: st.doctrines.apex }
    };
    st.running = true; st.cancelFlag = false;
    st.done = 0; st.total = runs; st.result = null; st.error = ''; st.notice = '';
    st.lastSeed = baseSeed; st.startedAt = Date.now(); st.elapsed = 0;
    st.cfg = cfg;
    st.render();
    st.updateProgressUI();
    var acc = { runs: 0, wins: { concord: 0, apex: 0, draw: 0 }, avgRounds: 0, avgVP: { concord: 0, apex: 0 }, avgLosses: { concord: 0, apex: 0 }, eventTotals: {}, perRun: [] };
    st._acc = acc;
    var chunkSize = runs <= 20 ? 1 : runs <= 50 ? 2 : runs <= 100 ? 5 : Math.max(1, Math.ceil(runs / 20));
    var runChunk = function () {
      if (!st.running) return;
      if (st.cancelFlag) { st.finishRun(true); return; }
      var overlay = UI.$('[data-modal-id="batch"]');
      if (!overlay) { st.running = false; return; }
      var left = runs - st.done;
      if (left <= 0) { st.finishRun(false); return; }
      var n = Math.min(chunkSize, left);
      var offset = st.done;
      var chunkSeed = (baseSeed + offset * 7919) >>> 0;
      if (!chunkSeed) chunkSeed = 1;
      var res = null;
      try {
        res = global.WGBatch.run({
          content: UI.content,
          scenarioId: cfg.scenarioId,
          runs: n,
          seed: chunkSeed,
          doctrines: cfg.doctrines,
          humanSides: [],
          onProgress: function () { /* 同步执行，进度按批刷新 */ }
        });
      } catch (err) {
        console.error('批量推演出错：', err);
        st.error = '批量推演出错：' + ((err && err.message) || err);
        st.running = false;
        st.render();
        UI.toast(st.error, 'error', { duration: 6000 });
        return;
      }
      mergeChunk(acc, res, n, offset);
      st.done += n;
      st.result = acc;
      st.updateProgressUI();
      if (st.done >= runs) { st.finishRun(false); return; }
      setTimeout(runChunk, 0);
    };
    setTimeout(runChunk, 30);
  };

  function mergeChunk(acc, res, requested, offset) {
    res = res || {};
    var per = Array.isArray(res.perRun) ? res.perRun : [];
    var wins = res.wins || {};
    var n = (typeof res.runs === 'number' && res.runs > 0) ? res.runs : (per.length || requested);
    // 若没有 wins 但有 winRate，则按 n 反推
    if (!wins.concord && !wins.apex && !wins.draw && res.winRate) {
      wins = {
        concord: Math.round((res.winRate.concord || 0) * n),
        apex: Math.round((res.winRate.apex || 0) * n),
        draw: Math.max(0, n - Math.round((res.winRate.concord || 0) * n) - Math.round((res.winRate.apex || 0) * n))
      };
    }
    var prev = acc.runs;
    var total = prev + n;
    acc.wins.concord += wins.concord || 0;
    acc.wins.apex += wins.apex || 0;
    acc.wins.draw += wins.draw || 0;
    // 平均回合（数字加权）
    var oldR = Number(acc.avgRounds) || 0;
    var newR = Number(res.avgRounds) || 0;
    acc.avgRounds = total ? (oldR * prev + newR * n) / total : 0;
    // 平均 VP / 战损（{concord, apex} 加权，兼容单个数字）
    function mergePair(key) {
      var old = acc[key] && typeof acc[key] === 'object' ? acc[key] : { concord: 0, apex: 0 };
      var val = res[key];
      var nC = 0, nA = 0;
      if (typeof val === 'number' && isFinite(val)) { nC = nA = val; }
      else if (val && typeof val === 'object') { nC = Number(val.concord) || 0; nA = Number(val.apex) || 0; }
      acc[key] = total ? {
        concord: ((Number(old.concord) || 0) * prev + nC * n) / total,
        apex: ((Number(old.apex) || 0) * prev + nA * n) / total
      } : { concord: 0, apex: 0 };
    }
    mergePair('avgVP');
    mergePair('avgLosses');
    // 事件合计
    var et = res.eventTotals || {};
    Object.keys(et).forEach(function (k) {
      if (typeof et[k] === 'number' && isFinite(et[k])) acc.eventTotals[k] = (acc.eventTotals[k] || 0) + et[k];
    });
    // 每局明细
    if (per.length) {
      per.forEach(function (p, i) {
        var item = {
          index: offset + i + 1,
          seed: p.seed != null ? p.seed : undefined,
          winner: p.winner || p.win || 'draw',
          rounds: p.rounds != null ? p.rounds : (p.round != null ? p.round : undefined),
          endReason: p.endReason || '',
          vp: p.vp || {},
          losses: p.losses || {},
          events: p.events || {}
        };
        if (!item.seed) item.seed = (st.lastSeed + (offset + i) * 7919) >>> 0;
        acc.perRun.push(item);
      });
    }
    acc.runs = total;
  }

  st.finishRun = function (cancelled) {
    st.running = false;
    st.elapsed = (Date.now() - st.startedAt) / 1000;
    if (cancelled) {
      st.notice = '推演已取消：完成 ' + st.done + ' / ' + st.total + ' 局' + (st.result ? '，以下为已完成部分的统计。' : '。');
      if (!st.result) st.result = null;
    } else {
      st.notice = '';
    }
    if (st.result) {
      // 用 acc 的汇总重算
      st.result = st._acc;
    }
    st.render();
    UI.toast(cancelled ? '已取消，保留已完成 ' + st.done + ' 局的结果' : '批量推演完成：' + st.total + ' 局，用时 ' + st.elapsed.toFixed(1) + ' 秒', cancelled ? 'warn' : 'ok');
  };

  /* ------------------------------ 导出 ------------------------------ */
  st.perRunHeaders = ['局', '种子', '胜方', '回合', '黑棱VP', '高萌VP', '黑棱战损', '高萌战损', '轨道轰炸', '推坠舰', '自动坠落', '增援', '终局原因'];
  st.perRunRows = function () {
    var r = st.result; if (!r) return [];
    return (r.perRun || []).map(function (p, i) {
      var vp = p.vp || {}, lo = p.losses || {}, ev = p.events || {};
      return [
        p.index != null ? p.index : i + 1,
        p.seed != null ? p.seed : '',
        p.winner === 'concord' ? '黑棱帝国' : p.winner === 'apex' ? '高萌联合体' : '平局',
        p.rounds != null ? p.rounds : '',
        vp.concord != null ? vp.concord : '', vp.apex != null ? vp.apex : '',
        lo.concord != null ? lo.concord : '', lo.apex != null ? lo.apex : '',
        ev.orbitalStrikes != null ? ev.orbitalStrikes : '',
        ev.wrecksPushed != null ? ev.wrecksPushed : '',
        ev.wrecksAuto != null ? ev.wrecksAuto : '',
        ev.reinforcements != null ? ev.reinforcements : '',
        p.endReason || ''
      ];
    });
  };
  st.exportCSV = function () {
    var r = st.result; if (!r) { UI.toast('还没有可导出的结果，请先运行批量推演。', 'warn'); return; }
    var rows = st.perRunRows();
    var sc = st.sc();
    var lines = [];
    lines.push(['想定', sc ? sc.name || sc.id : '', '总局数', r.runs, '种子', st.lastSeed != null ? st.lastSeed : ''].map(UI.csvCell).join(','));
    lines.push(['黑棱胜', r.wins.concord, '高萌胜', r.wins.apex, '平局', r.wins.draw].map(UI.csvCell).join(','));
    lines.push('');
    lines.push(st.perRunHeaders.map(UI.csvCell).join(','));
    if (rows.length) rows.forEach(function (row) { lines.push(row.map(UI.csvCell).join(',')); });
    else lines.push(['（无每局明细）', '', '', '', '', '', '', '', '', '', '', '', ''].map(UI.csvCell).join(','));
    var csv = '\uFEFF' + lines.join('\r\n');
    var ok = UI.download('星海推演-批量-' + (sc ? sc.id : 'scenario') + '-' + (r.runs || 0) + '局-' + UI.nowStamp() + '.csv', csv, 'text/csv');
    if (ok) UI.toast('CSV 已导出（' + rows.length + ' 局明细）', 'ok');
  };
  st.exportJSON = function () {
    var r = st.result; if (!r) { UI.toast('还没有可导出的结果，请先运行批量推演。', 'warn'); return; }
    var sc = st.sc();
    var payload = {
      schema: 'xinghai-batch/1', exportedAt: new Date().toISOString(),
      config: {
        scenarioId: st.scenarioId, scenarioName: sc ? sc.name : '', runs: r.runs,
        seed: st.lastSeed, doctrines: st.doctrines, contentVersion: UI.contentVersion(UI.content)
      },
      result: r
    };
    var ok = UI.download('星海推演-批量-' + (sc ? sc.id : 'scenario') + '-' + (r.runs || 0) + '局-' + UI.nowStamp() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    if (ok) UI.toast('JSON 已导出', 'ok');
  };

})(typeof window !== 'undefined' ? window : globalThis);
