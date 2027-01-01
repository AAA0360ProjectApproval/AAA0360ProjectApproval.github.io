/* 星海推演 · 战略模式界面（独立页面；不依赖主界面 UI） */
(function (global) {
  'use strict';
  var SG = global.SG;
  var DATA = global.STRATEGIC_DATA;
  var SGB = global.SGBattle;
  var BASE = global.WG_CONTENT;
  var ST = { game: null, selected: null, reach: {}, overShown: false, toastTimer: null };
  var MAP_W = 970, MAP_H = 720, NODE_W = 188, NODE_H = 122;
  var POS = {
    x: function (col) { return 22 + col * 235; },
    y: function (row) { return 26 + row * 170; }
  };
  var KIND_LABEL = { infantry: '步兵营', mech: '机械化营', fighter: '战斗机编队', bomber: '轰炸机编队', synth: '合成人小队', robot: '机器人兵团', angel: '天使之羽' };
  var TERRAIN_LABEL = { plains: '平原', forest: '森林', mountain: '山地', city: '城市', water: '水域' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sideName(s) { return s === 'concord' ? '黑棱帝国' : (s === 'apex' ? '高萌联合体' : '中立'); }
  function sideShort(s) { return s === 'concord' ? '黑棱' : (s === 'apex' ? '高萌' : '—'); }
  function ownerClass(s) { return s === 'concord' ? 'owner-concord' : (s === 'apex' ? 'owner-apex' : ''); }
  function kindLabel(k) { return KIND_LABEL[k] || k; }
  function shortName(f) {
    var n = f.name || '';
    n = n.replace('帝国第', '第').replace('联合体第', '第').replace('帝国', '').replace('联合体', '');
    return n.length > 10 ? n.slice(0, 9) + '…' : n;
  }
  function rosterTotal(f) { var n = 0; Object.keys(f.roster || {}).forEach(function (k) { n += f.roster[k] || 0; }); return n; }
  function toast(msg) {
    var el = document.getElementById('sg-toast'); if (!el) return;
    el.textContent = msg; el.hidden = false;
    if (ST.toastTimer) clearTimeout(ST.toastTimer);
    ST.toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }
  function $(id) { return document.getElementById(id); }
  function mapCoords(reg) { return { x: POS.x(reg.x), y: POS.y(reg.y) }; }
  function center(reg) { var p = mapCoords(reg); return { x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 }; }

  function renderTop() {
    var el = $('sg-stats'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var nBattles = g.battles.length;
    el.innerHTML =
      '<span class="sg-stat">第 <b>' + g.round + '</b> / ' + g.maxRounds + ' 回合</span>' +
      '<span class="sg-stat concord">黑棱 <b>' + g.vp.concord + '</b></span>' +
      '<span class="sg-stat apex">高萌 <b>' + g.vp.apex + '</b></span>' +
      '<span class="sg-stat">目标 <b>' + g.vpToWin + '</b> 战役点</span>' +
      '<span class="sg-stat you">你指挥：' + sideShort(g.playerSide) + '</span>' +
      (nBattles ? '<span class="sg-stat" style="color:#ffd7a1;border-color:rgba(246,196,83,.35)">交战中 <b>' + nBattles + '</b></span>' : '');
    var btn = $('sg-end-turn');
    if (btn) {
      btn.disabled = !!g.winner || g.phase !== 'player';
      btn.textContent = g.winner ? '战役结束' : (g.phase === 'player' ? '结束本回合' : '自动战斗中…');
    }
  }

  function renderMap() {
    var el = $('sg-map'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var idx = SG.regionIndex();
    var svg = '<svg viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" aria-hidden="true">';
    (DATA.edges || []).forEach(function (e) {
      var a = g.regions[e.a], b = g.regions[e.b];
      if (!a || !b) return;
      var ca = center(a), cb = center(b);
      svg += '<line class="sg-edge ' + esc(e.type || 'plain') + '" x1="' + ca.x + '" y1="' + ca.y + '" x2="' + cb.x + '" y2="' + cb.y + '"></line>';
    });
    svg += '</svg>';
    var html = svg;
    var selected = ST.selected ? SG.formationById(g, ST.selected) : null;
    var selRegion = selected ? selected.region : null;
    DATA.regions.forEach(function (r) {
      var p = mapCoords(r), owner = g.owner[r.id] || null;
      var reach = !!(ST.reach && ST.reach[r.id]);
      var cls = 'sg-region terrain-' + r.terrain + ' ' + ownerClass(owner) + (reach ? ' reachable' : '') + (selRegion === r.id ? ' selected' : '');
      var tags = '';
      if (r.vp) tags += '<span class="sg-tag vp">' + r.vp + ' 点</span>';
      if (r.airfield) tags += '<span class="sg-tag air" title="机场">机场</span>';
      if (r.port) tags += '<span class="sg-tag port" title="港口">港</span>';
      // 战力统计（地面/空中）
      var ground = [], air = [];
      g.formations.forEach(function (f) {
        if (!f.alive || f.region !== r.id) return;
        if (f.air) air.push(f); else ground.push(f);
      });
      var chips = '';
      ground.concat(air).forEach(function (f) {
        var cls2 = 'sg-unit side-' + f.side + (f.air ? ' air' : '') + (f.inBattle ? ' inbattle' : '') + (ST.selected === f.id ? ' selected' : '');
        chips += '<button type="button" class="' + cls2 + '" data-unit="' + esc(f.id) + '" title="' + esc(f.name + ' · ' + SG.describe(g, f) + ' · ' + rosterTotal(f) + ' 个单位') + '">' + esc(shortName(f)) + '</button>';
      });
      html += '<div class="' + cls + '" data-region="' + esc(r.id) + '" style="left:' + p.x + 'px;top:' + p.y + 'px">' +
        '<div class="sg-region-head"><span class="sg-region-name">' + esc(r.name) + '</span><span class="sg-region-tags">' + tags + '</span></div>' +
        '<div class="sg-region-sub"><span>' + esc(TERRAIN_LABEL[r.terrain] || r.terrain) + ' · ' + (owner ? sideShort(owner) + '控制' : '未控制') + '</span><span>' + (ground.length ? '地面 ' + ground.length : '') + (air.length ? (ground.length ? ' · ' : '') + '空中 ' + air.length : '') + '</span></div>' +
        '<div class="sg-units">' + chips + '</div></div>';
    });
    el.innerHTML = html;
  }

  function renderSelected() {
    var el = $('sg-selected'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var f = ST.selected ? SG.formationById(g, ST.selected) : null;
    if (!f) {
      el.innerHTML = '<h2>部队</h2><div class="sg-empty">点击地图上的部队棋子查看；选中你的部队后，点击地图上的绿色高亮区域移动。<br><br>本模式你控制的是战区里的“部队”，不是战术层具体单位；相遇后的战术战斗由双方自动进行，每回合推进一轮。空军与天使可以飞入已经开打的战术战场。</div>';
      return;
    }
    var own = f.side === g.playerSide;
    var h = '<div class="sg-selected-head"><div><h3>' + esc(f.name) + '</h3><div class="sg-muted">' + esc(kindLabel(f.kind)) + ' · ' + (f.alive ? '存活' : '已损失') + '</div></div><span class="sg-side-badge ' + f.side + '">' + sideName(f.side) + '</span></div>';
    h += '<div class="sg-kv">' +
      '<span>位置</span><span>' + esc(g.regions[f.region] ? g.regions[f.region].name : '—') + (f.inBattle ? ' · <b style="color:#ffd7a1">交战中</b>' : '') + '</span>' +
      '<span>编制</span><span>' + esc(SG.describe(g, f) || '无') + '</span>' +
      '<span>状态</span><span>' + (f.air ? (f.kind === 'angel' ? '单独行动 · 不受地形' : (f.grounded ? '停在机场' : '滞空 ' + f.loiter + ' / ' + f.maxLoiter)) : (f.mode === 'embarked' ? '两栖运兵船上' : '陆地')) + (f.acted ? ' · 本回合已行动' : (own ? ' · 可行动' : '')) + '</span>';
    if (!f.air && f.fromRegion && f.fromRegion !== f.region) h += '<span>来路</span><span>' + esc(g.regions[f.fromRegion] ? g.regions[f.fromRegion].name : f.fromRegion) + '</span>';
    if (f.leftBehind) h += '<span>留战场</span><span>已留下 ' + f.leftBehind + ' 个步兵班</span>';
    h += '</div>';
    // 操作提示
    if (!own) {
      h += '<div class="sg-muted" style="margin-top:8px">这是敌方部队；你只能指挥己方部队。</div>';
    } else if (!f.alive) {
      h += '<div class="sg-muted" style="margin-top:8px">这支部队已经损失。</div>';
    } else if (f.inBattle) {
      h += f.air
        ? '<div class="sg-muted" style="margin-top:8px">这架空军正在战术战场中。可点击地图上的己方机场或其他区域，飞出战场；飞行会消耗本回合行动。</div>'
        : '<div class="sg-muted" style="margin-top:8px">地面部队正在交战；战斗结束前不能从战区图撤离。战斗每个战略回合自动推进一轮，最多 4 轮。</div>';
    } else if (f.acted) {
      h += '<div class="sg-muted" style="margin-top:8px">本回合已行动；结束本回合后，对面会行动，然后双方自动结算战斗。</div>';
    } else if (f.air) {
      h += '<div class="sg-muted" style="margin-top:8px">' + (f.kind === 'angel' ? '天使之羽可以飞到任意区域，并可进入已经开打的战术战场。' : '战斗机/轰炸机可以飞到任意区域，并进入已经开打的战术战场；滞空会消耗，请注意返航。') + '</div>';
      if (f.kind !== 'angel') h += '<div class="sg-muted">当前滞空 ' + f.loiter + ' / ' + f.maxLoiter + ' 回合；停在己方机场可以重置。</div>';
    } else if (f.mode === 'embarked') {
      h += '<div class="sg-muted" style="margin-top:8px">两栖运兵船上：点击相邻水域移动，或点击岸边区域卸船。卸船后本回合不能再行动。</div>';
    } else {
      h += '<div class="sg-muted" style="margin-top:8px">点击地图上的绿色高亮区域移动（公路更快；机械化不能进森林/山地太深；水域需要两栖）。</div>';
      var ws = SG.waterAdj(g, f.region);
      var wbuttons = ws.map(function (wid) { return '<button type="button" class="sg-btn" data-embark="' + esc(wid) + '">登船 → ' + esc(g.regions[wid].name) + '</button>'; }).join('');
      if (wbuttons) h += '<div class="sg-actions">' + wbuttons + '</div>';
    }
    if (own && f.air && f.inBattle) {
      // 允许飞离；通过地图点击目标
    }
    el.innerHTML = h;
  }

  function battleGroundCounts(b) {
    var out = { concord: 0, apex: 0 };
    if (!b || !b.state) return out;
    b.state.arenaOrder.forEach(function (aid) {
      b.state.arenas[aid].units.forEach(function (u) {
        if (u.strategicAir) return;
        if (out[u.side] != null) out[u.side]++;
      });
    });
    return out;
  }
  function renderBattles() {
    var el = $('sg-battles'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var h = '<h2>战斗</h2>';
    if (!g.battles.length && !g.battleResults.length) {
      h += '<div class="sg-empty">暂无战斗。把地面部队开进敌方所在区域，结束回合后就会自动开战。</div>';
    }
    g.battles.slice().reverse().forEach(function (b) {
      var gc = battleGroundCounts(b);
      var last = (b.history && b.history.length) ? b.history[b.history.length - 1] : null;
      h += '<div class="sg-battle"><div class="sg-battle-head"><span><b>' + esc(g.regions[b.regionId] ? g.regions[b.regionId].name : b.regionId) + '</b> · 自动战斗</span><span class="sg-muted">第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合</span></div>' +
        '<div class="sg-battle-meta">黑棱地面 ' + gc.concord + ' 个单位 · 高萌地面 ' + gc.apex + ' 个单位' + (b.attacker ? ' · 进攻方：' + sideShort(b.attacker) : '') + '</div>';
      if (last && last.logs && last.logs.length) {
        h += '<details><summary>查看最近一轮战况（' + last.logs.length + ' 条）</summary><div class="sg-battle-logs">' + last.logs.slice(-18).map(function (le) { return '<div>' + esc(le.text || '') + '</div>'; }).join('') + '</div></details>';
      }
      h += '</div>';
    });
    g.battleResults.slice(-4).reverse().forEach(function (r) {
      var w = r.winner === 'concord' ? '黑棱帝国' : (r.winner === 'apex' ? '高萌联合体' : '双方撤离');
      h += '<div class="sg-battle"><div class="sg-battle-head"><span><b>' + esc(r.regionName) + '</b> · 战斗结束</span><span class="sg-muted">' + r.rounds + ' 回合</span></div><div class="sg-battle-meta">' + w + (r.winner ? ' 获胜' : '') + ' · 地面残余 黑棱 ' + r.count.concord + ' / 高萌 ' + r.count.apex + '</div></div>';
    });
    el.innerHTML = h;
  }
  function renderLog() {
    var el = $('sg-log'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var rows = g.log.slice(-46).map(function (e) { return '<div class="sg-log-line ' + esc(e.type || 'info') + '">' + esc(e.text) + '</div>'; }).join('');
    el.innerHTML = '<h2>战役日志</h2><div class="sg-log">' + rows + '</div>';
  }
  function renderAll() {
    var g = ST.game;
    if (!g) return;
    ST.reach = {};
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (f && f.side === g.playerSide) ST.reach = SG.reachable(g, f.id) || {};
    }
    renderTop(); renderMap(); renderSelected(); renderBattles(); renderLog();
    if (g.winner && !ST.overShown) { ST.overShown = true; showVictory(); }
  }

  function selectFormation(id) {
    ST.selected = id; renderAll();
  }
  function onRegionClick(rid) {
    var g = ST.game; if (!g || g.winner) return;
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (!f) { ST.selected = null; renderAll(); return; }
      if (f.side !== g.playerSide) { toast('你只能指挥己方部队。'); return; }
      if (f.acted || (f.inBattle && !f.air)) { toast(f.inBattle ? '地面部队正在交战，不能撤离战场。' : '这支部队本回合已经行动过。'); return; }
      var res = SG.move(g, f.id, rid);
      if (res && res.ok) {
        toast(f.name + ' 已移动。');
        renderAll();
      } else {
        toast((res && res.error) || '无法移动。');
      }
      return;
    }
    // 未选部队时：点区域自动选该区域第一支己方部队，否则第一支敌军
    var units = g.formations.filter(function (x) { return x.alive && x.region === rid; });
    if (!units.length) return;
    var own = units.filter(function (x) { return x.side === g.playerSide; });
    selectFormation((own[0] || units[0]).id);
  }
  function onEmbark(wid) {
    var g = ST.game; if (!g || g.winner) return;
    var f = SG.formationById(g, ST.selected);
    if (!f) return;
    var r = SG.embark(g, f.id, wid);
    if (r && r.ok) { toast(f.name + ' 已登船。'); renderAll(); }
    else toast((r && r.error) || '不能登船。');
  }
  function endTurn() {
    var g = ST.game; if (!g || g.winner || g.phase !== 'player') return;
    var btn = $('sg-end-turn'); if (btn) btn.disabled = true;
    ST.selected = null;
    var r = SG.endTurn(g);
    if (r && r.winner) toast('战役结束：' + sideName(r.winner) + ' 获胜。');
    renderAll();
  }

  function showStart() {
    var modal = $('sg-modal');
    modal.hidden = false;
    modal.innerHTML = '<div class="sg-modal-card">' +
      '<div class="sg-kicker">战略模式 · 第一版</div>' +
      '<h2>选择你指挥的阵营</h2>' +
      '<p>战区图上是部队，不是战术层单位。你负责调兵、占点、两栖、空军与天使的投入；两支地面部队在同一区域相遇后，会进入由双方 AI 自动进行的战术战斗，每个战略回合推进一轮，最多 4 轮，残部回到战区图。</p>' +
      '<div class="sg-side-pick">' +
        '<button type="button" class="sg-pick concord" data-start="concord"><b>黑棱帝国</b><small>机械化营走公路抢地形；步兵营靠数量围剿森林/城市；战斗机与轰炸机支援全图；太空舰队留在后续版本。</small></button>' +
        '<button type="button" class="sg-pick apex" data-start="apex"><b>高萌联合体</b><small>天使之羽作为陆战尖刀；合成人小队卡节点；机器人兵团拖延分割；她们在森林与城市更灵活。</small></button>' +
      '</div>' +
      '<h3>第一版范围</h3><ul><li>区域节点战区图：平原、山地、森林、城市、水域；公路、桥梁、浅河。</li><li>步兵/机械化营、战斗机/轰炸机、机器人兵团、合成人小队、天使之羽。</li><li>两栖运兵船、机场与滞空、跨战略回合持续的自动战术战斗。</li><li>黑棱机械化营的步战车被毁时，带不走的步兵班留在战场。</li><li>太空大舰队战按“独立战场、与地面同回合”方案留到下一阶段；本版先跑通地面战区。</li></ul>' +
      '<p style="color:var(--gold);font-size:11px">战役目标：控制城市/机场/港口等关键区域，每回合结算战役点；先到 24 分，或 10 回合后领先者胜。</p>' +
      '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-ghost" data-close="1">先看看</button></div>' +
      '</div>';
  }
  function startGame(side) {
    ST.game = SG.newGame({ playerSide: side, seed: ((Date.now() & 0xffffffff) ^ (Math.random() * 0xffffffff)) >>> 0 || 1 });
    ST.selected = null; ST.reach = {}; ST.overShown = false;
    $('sg-modal').hidden = true;
    renderAll();
  }
  function showVictory() {
    var g = ST.game; if (!g || !g.winner) return;
    var modal = $('sg-modal'); modal.hidden = false;
    var title = g.winner === 'draw' ? '平局' : sideName(g.winner) + ' 获胜';
    modal.innerHTML = '<div class="sg-modal-card"><div class="sg-kicker">战役结束</div><h2>' + esc(title) + '</h2>' +
      '<p>最终战役点：黑棱帝国 <b style="color:var(--concord)">' + g.vp.concord + '</b> : <b style="color:var(--apex)">' + g.vp.apex + '</b> 高萌联合体。' + esc(g.endReason || '') + '</p>' +
      '<p>战役用时 ' + g.round + ' 个战略回合；进行过 ' + g.battleResults.length + ' 场自动战术战斗。</p>' +
      '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-primary" data-again="1">再来一局</button><button type="button" class="sg-btn" data-close="1">关闭</button><a class="sg-btn sg-btn-ghost" href="index.html">返回主菜单</a></div></div>';
  }
  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      var again = t.closest('[data-again]');
      if (again) { showStart(); return; }
      var close = t.closest('[data-close]');
      if (close) { var m = $('sg-modal'); if (m && m.querySelector('[data-start]') && ST.game) m.hidden = true; else if (m && m.querySelector('[data-start]')) m.hidden = true; return; }
      var start = t.closest('[data-start]');
      if (start) { startGame(start.getAttribute('data-start')); return; }
      var emb = t.closest('[data-embark]');
      if (emb) { onEmbark(emb.getAttribute('data-embark')); return; }
      if (t.closest('#sg-end-turn')) { endTurn(); return; }
      if (t.closest('#sg-new')) { showStart(); return; }
      var unit = t.closest('[data-unit]');
      if (unit) { e.stopPropagation(); selectFormation(unit.getAttribute('data-unit')); return; }
      var reg = t.closest('[data-region]');
      if (reg) { onRegionClick(reg.getAttribute('data-region')); return; }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var m = $('sg-modal'); if (m && !m.hidden && ST.game) m.hidden = true; } });
    if (ST.game) { ST.overShown = false; renderAll(); } else { showStart(); }
  }
  ST.init = function () {
    bind();
    // 测试/直达：strategic.html?side=apex 或 ?side=concord 自动开局
    var q; try { q = new URLSearchParams(global.location.search || ''); } catch (e) { q = null; }
    var side = q && q.get('side');
    if (side === 'apex' || side === 'concord') startGame(side);
  };
  global.STr = ST;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { ST.init(); });
  else ST.init();
})(typeof window !== 'undefined' ? window : globalThis);
