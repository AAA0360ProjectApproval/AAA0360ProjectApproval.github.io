/* 星海推演 · 战略模式界面（独立页面；不依赖主界面 UI） */
(function (global) {
  'use strict';
  var SG = global.SG;
  var DATA = global.STRATEGIC_DATA;
  var SGB = global.SGBattle;
  var SGO = global.SGO;
  var BASE = global.WG_CONTENT;
  var ST = { game: null, selected: null, reach: {}, overShown: false, toastTimer: null, trainMode: null };
  var MAP_W = 1400, MAP_H = 820;
  var GEO = null;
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
  // 六角格战区沙盘：一条省域地形图上的 18×12 六角格；城市格有名字，野外格只显示地形。
  function buildGeo() {
    if (GEO) return GEO;
    var meta = (global.STRATEGIC_MAP && global.STRATEGIC_MAP.map) || { cols: 18, rows: 12 };
    var cols = meta.cols || 18, rows = meta.rows || 12;
    var R = 42;
    var W = Math.sqrt(3) * R;
    var offX = (MAP_W - (cols + 0.5) * W) / 2;
    var offY = (MAP_H - (rows * 1.5 + 0.5) * R) / 2;
    var regs = {};
    DATA.regions.forEach(function (reg) {
      var col = reg.x, row = reg.y;
      var cx = offX + W / 2 + col * W + (row % 2) * W / 2;
      var cy = offY + R + row * 1.5 * R;
      var pts = [];
      for (var k = 0; k < 6; k++) {
        var ang = Math.PI / 6 + k * Math.PI / 3;
        pts.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
      }
      var minX = cx - W / 2, maxX = cx + W / 2, minY = cy - R, maxY = cy + R;
      regs[reg.id] = {
        id: reg.id, pts: pts, minX: minX, minY: minY, maxX: maxX, maxY: maxY,
        centroid: { x: cx, y: cy },
        label: { x: cx - W / 2 + 11, y: minY + 31 },
        icons: { x: cx + W / 2 - 9, y: minY + 30 },
        sub: { x: cx - W / 2 + 11, y: maxY - 12 },
        runway: { x: cx + W / 2 - 25, y: minY + 51 }
      };
    });
    GEO = { regions: regs };
    return GEO;
  }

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
    var geo = buildGeo();
    var selected = ST.selected ? SG.formationById(g, ST.selected) : null;
    var selRegion = selected ? selected.region : null;
    var terrainFill = {
      plains: 'url(#sg-pat-plains)', forest: 'url(#sg-pat-forest)', mountain: 'url(#sg-pat-mountain)',
      city: 'url(#sg-pat-city)', water: 'url(#sg-pat-water)'
    };
    var pat = [];
    pat.push('<pattern id="sg-pat-plains" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#223d33"/>' +
      '<circle cx="8" cy="10" r="1.3" fill="#3d604d"/><circle cx="31" cy="18" r="1.1" fill="#3d604d"/><circle cx="17" cy="36" r="1.2" fill="#3d604d"/><circle cx="40" cy="39" r="1.1" fill="#3d604d"/>' +
      '<path d="M22 26h9M26 23v6" stroke="#315243" stroke-width="1.2"/></pattern>');
    pat.push('<pattern id="sg-pat-forest" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#17382a"/>' +
      '<path d="M11 30 L17 13 L23 30 Z" fill="#2d6048"/><rect x="16" y="29" width="2.5" height="7" fill="#4a3829"/>' +
      '<path d="M31 39 L36 25 L41 39 Z" fill="#27583f"/><rect x="35" y="38" width="2.2" height="5" fill="#4a3829"/>' +
      '<path d="M35 17 L39 7 L43 17 Z" fill="#356d53"/></pattern>');
    pat.push('<pattern id="sg-pat-mountain" width="48" height="48" patternUnits="userSpaceOnUse">' +
      '<rect width="48" height="48" fill="#38342c"/>' +
      '<path d="M5 38 L17 14 L29 38 Z" fill="#575043"/><path d="M17 14 L21 24 L13 24 Z" fill="#8b806c"/>' +
      '<path d="M27 40 L37 22 L47 40 Z" fill="#4d463a"/><path d="M37 22 L40 29 L34 29 Z" fill="#7e745f"/></pattern>');
    pat.push('<pattern id="sg-pat-city" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#272942"/>' +
      '<rect x="5" y="20" width="13" height="20" fill="#41446c"/><rect x="8" y="23" width="3" height="4" fill="#a4b8d9"/><rect x="13" y="23" width="3" height="4" fill="#a4b8d9"/>' +
      '<rect x="23" y="11" width="17" height="29" fill="#383b5f"/><rect x="26" y="15" width="4" height="4" fill="#c4d6ef"/><rect x="33" y="15" width="4" height="4" fill="#c4d6ef"/><rect x="26" y="24" width="4" height="4" fill="#c4d6ef"/>' +
      '<path d="M0 43h46" stroke="#15172a" stroke-width="2"/></pattern>');
    pat.push('<pattern id="sg-pat-water" width="52" height="42" patternUnits="userSpaceOnUse">' +
      '<rect width="52" height="42" fill="#0b3154"/>' +
      '<path d="M3 12 q6 -5 12 0 t12 0 M25 26 q6 -5 12 0 t12 0 M7 36 q5 -4 10 0 t10 0" fill="none" stroke="#1d5c8f" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M33 8 q4 -3 8 0" fill="none" stroke="#2b75ad" stroke-width="1.6" stroke-linecap="round"/></pattern>');
    var svg = '<svg viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" role="img" aria-label="北境战役区域地图">';
    svg += '<defs>' + pat.join('') + '<filter id="sg-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    svg += '<rect x="0" y="0" width="' + MAP_W + '" height="' + MAP_H + '" fill="#07111d"/>';
    // 六角格战区
    DATA.regions.forEach(function (r) {
      var geoR = geo.regions[r.id];
      if (!geoR) return;
      var owner = g.owner[r.id] || null;
      var reach = !!(ST.reach && ST.reach[r.id]);
      var cls = 'sg-territory terrain-' + r.terrain + ' ' + ownerClass(owner) + (reach ? ' reachable' : '') + (selRegion === r.id ? ' selected' : '');
      var pts = geoR.pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      var icons = [];
      if (r.vp) icons.push('★' + r.vp);
      if (r.airfield) icons.push('✈');
      var iconStr = icons.join(' ');
      var runway = r.airfield ? '<g class="sg-runway" transform="translate(' + geoR.runway.x + ',' + geoR.runway.y + ')" pointer-events="none">' +
        '<rect x="-13" y="-5" width="26" height="10" rx="2" fill="#081826" stroke="#7dd3fc" stroke-width="1"/>' +
        '<path d="M-8 0h16M-4 0v3M4 0v3" fill="none" stroke="#a5f3fc" stroke-width="1"/></g>' : '';
      var portMark = r.port ? '<text class="sg-port" x="' + (geoR.maxX - 10) + '" y="' + (geoR.maxY - 12) + '" text-anchor="end" pointer-events="none">⚓</text>' : '';
      // 野外格不写名字，只保留地形/道路/河流；有城市/机场/港口的格才显示标签。
      var labelHtml = r.city ? ('<text class="sg-tname" x="' + geoR.label.x + '" y="' + geoR.label.y + '">' + esc(r.name) + '</text>' +
        (iconStr ? '<text class="sg-ticons" x="' + geoR.icons.x + '" y="' + geoR.icons.y + '" text-anchor="end">' + esc(iconStr) + '</text>' : '')) : '';
      svg += '<g class="' + cls + '" data-region="' + esc(r.id) + '">' +
        '<title>' + esc(r.name + ' · ' + (TERRAIN_LABEL[r.terrain] || r.terrain) + ' · ' + (owner ? sideShort(owner) + '控制' : '未控制') + (r.vp ? ' · ' + r.vp + ' 战役点' : '') + (r.airfield ? ' · 机场' : '') + (r.port ? ' · 港口' : '')) + '</title>' +
        '<polygon class="sg-poly" points="' + pts + '" fill="' + terrainFill[r.terrain] + '"/>' +
        '<polyline class="sg-border" points="' + pts + ' ' + geoR.pts[0].x.toFixed(1) + ',' + geoR.pts[0].y.toFixed(1) + '"/>' +
        labelHtml +
        runway + portMark +
        '</g>';
    });
    // 道路/桥梁/浅河/水路线：先画暗色路肩，再画路线；桥在路中央加桥面。
    (DATA.edges || []).forEach(function (e) {
      var A = geo.regions[e.a], B = geo.regions[e.b];
      if (!A || !B) return;
      var a = A.centroid, b = B.centroid;
      var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      var t = e.type || 'plain';
      if (t === 'plain') {
        return;
      } else if (t === 'road') {
        svg += '<line class="sg-edge-casing" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
        svg += '<line class="sg-edge road" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
      } else if (t === 'bridge') {
        svg += '<line class="sg-edge-casing" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
        svg += '<line class="sg-edge bridge" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
        svg += '<rect class="sg-bridge" x="-10" y="-3.6" width="20" height="7.2" rx="2" transform="translate(' + mid.x + ',' + mid.y + ') rotate(' + ang + ')"/>';
      } else if (t === 'shallow') {
        svg += '<line class="sg-edge shallow" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
      } else if (t === 'water') {
        svg += '<line class="sg-edge water" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
      }
    });
    // 铁路：银白虚线；被高萌破坏的段显示为红色断线。
    (DATA.railEdges || []).forEach(function (e) {
      var A = geo.regions[e.a], B = geo.regions[e.b];
      if (!A || !B) return;
      var a = A.centroid, b = B.centroid;
      var k = e.a < e.b ? e.a + '|' + e.b : e.b + '|' + e.a;
      var damaged = (g.railStatus && g.railStatus[k]) === 'damaged';
      svg += '<line class="sg-rail-casing" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
      svg += '<line class="sg-edge rail' + (damaged ? ' damaged' : '') + '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
    });
    // 地形区/河流大字（大兴安岭/小兴安岭/松嫩平原/三江平原/张广才岭/黑龙江/松花江/嫩江等）
    var zones = (global.STRATEGIC_MAP && global.STRATEGIC_MAP.map && global.STRATEGIC_MAP.map.zones) || [];
    zones.forEach(function (z) {
      var zr = DATA.regions.filter(function (x) { return x.x === z.x && x.y === z.y; })[0];
      if (!zr || !geo.regions[zr.id]) return;
      var pg = geo.regions[zr.id];
      svg += '<text class="sg-zone" x="' + pg.centroid.x + '" y="' + pg.centroid.y + '" text-anchor="middle" pointer-events="none">' + esc(z.name) + '</text>';
    });
    // 指北针
    svg += '<g class="sg-compass" transform="translate(1352,66)" aria-hidden="true">' +
      '<circle r="23" fill="rgba(5,12,22,.78)" stroke="rgba(120,170,220,.35)"/>' +
      '<path d="M0 -15 L6 5 L0 1 L-6 5 Z" fill="#f6c453"/>' +
      '<text x="0" y="18" text-anchor="middle">北</text></g>';
    svg += '</svg>';
    // 部队棋子层（放在地图上，不放在地块里，免得被地形填色盖住）
    var unitsHtml = '<div class="sg-unit-layer">';
    DATA.regions.forEach(function (r) {
      var geoR = geo.regions[r.id];
      if (!geoR) return;
      var units = g.formations.filter(function (f) { return f.alive && f.region === r.id; });
      if (!units.length) return;
      units = units.filter(function (f) { return !f.air; }).concat(units.filter(function (f) { return f.air; }));
      var chips = '';
      units.forEach(function (f) {
        var cls2 = 'sg-unit side-' + f.side + (f.air ? ' air' : '') + (f.inBattle ? ' inbattle' : '') + (ST.selected === f.id ? ' selected' : '');
        chips += '<button type="button" class="' + cls2 + '" data-unit="' + esc(f.id) + '" title="' + esc(f.name + ' · ' + SG.describe(g, f) + ' · ' + rosterTotal(f) + ' 个单位') + '">' + esc(shortName(f)) + '</button>';
      });
      unitsHtml += '<div class="sg-unit-group" style="left:' + (geoR.centroid.x / MAP_W * 100).toFixed(2) + '%;top:' + ((geoR.centroid.y + 18) / MAP_H * 100).toFixed(2) + '%">' + chips + '</div>';
    });
    unitsHtml += '</div>';
    el.innerHTML = svg + unitsHtml;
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
      // 帝国铁路机动：从车站出发，沿完整铁路线一回合直达任意连通车站。
      var train = f.side === 'concord' ? SG.trainReachable(g, f.id) : {};
      if (Object.keys(train).length) {
        h += '<div class="sg-actions"><button type="button" class="sg-btn" data-train="1">' + (ST.trainMode === f.id ? '取消乘火车' : '搭乘火车（选终点）') + '</button></div>';
      }
      // 联合体破坏铁路：选择当前格相邻的一段完整铁路。
      if (f.side === 'apex') {
        var sab = SG.railAdjacent(g, f.region, 'intact');
        if (sab.length) {
          h += '<div class="sg-muted" style="margin-top:6px">破坏铁路（消耗本回合行动）：</div><div class="sg-actions">' + sab.map(function (e) {
            return '<button type="button" class="sg-btn sg-btn-sm" data-sabotage="' + esc(e.key) + '">破坏 ' + esc(g.regions[e.a].name + '—' + g.regions[e.b].name) + '</button>';
          }).join('') + '</div>';
        }
      }
      // 帝国铁道工兵修复铁路。
      if (f.railEngineer) {
        var rep = SG.railAdjacent(g, f.region, 'damaged');
        if (rep.length) {
          h += '<div class="sg-muted" style="margin-top:6px">修复铁路（消耗本回合行动）：</div><div class="sg-actions">' + rep.map(function (e) {
            return '<button type="button" class="sg-btn sg-btn-sm" data-repair="' + esc(e.key) + '">修复 ' + esc(g.regions[e.a].name + '—' + g.regions[e.b].name) + '</button>';
          }).join('') + '</div>';
        }
      }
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
        h += '<details><summary>查看最近一轮战况（' + last.logs.length + ' 条）</summary><div class="sg-battle-logs">' + last.logs.slice(-18).map(function (le) { return '<div>' + esc(le.compact || le.text || '') + '</div>'; }).join('') + '</div></details>';
      }
      h += '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-view-battle="' + esc(b.id) + '">查看战术沙盘</button></div></div>';
    });
    g.battleResults.slice(-4).reverse().forEach(function (r) {
      var w = r.winner === 'concord' ? '黑棱帝国' : (r.winner === 'apex' ? '高萌联合体' : '双方撤离');
      h += '<div class="sg-battle"><div class="sg-battle-head"><span><b>' + esc(r.regionName) + '</b> · 战斗结束</span><span class="sg-muted">' + r.rounds + ' 回合</span></div><div class="sg-battle-meta">' + w + (r.winner ? ' 获胜' : '') + ' · 地面残余 黑棱 ' + r.count.concord + ' / 高萌 ' + r.count.apex + '</div>' +
        (r.state ? '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-view-battle="' + esc(r.battleId) + '">查看战术沙盘</button></div>' : '') + '</div>';
    });
    el.innerHTML = h;
  }
  // 战术层/轨道层快照：同一套六角格画法，把战场的单位与地形画出来。
  function viewerMapHtml(state, arenaId) {
    var arena = state && state.arenas && state.arenas[arenaId];
    var terrain = arena && (arena.terrain || arena.map);
    if (!arena || !terrain) return '<div class="sg-empty">战场不存在。</div>';
    var R = 14, W = Math.sqrt(3) * R, pad = 14;
    var cols = arena.width, rows = arena.height;
    var vw = pad * 2 + cols * W + W / 2;
    var vh = pad * 2 + (rows * 1.5 + 0.5) * R;
    var col = {
      plains: '#26362e', forest: '#193b2a', mountain: '#4b4437', city: '#2c2e4a', building: '#2c2e4a',
      water: '#0f3558', ruins: '#3a342c', road: '#3b3528', bridge: '#4d3b25', craters: '#3a3029',
      void_orbit: '#071426', void: '#071426', orbit: '#071426', star: '#0b1a30', nebula: '#1a1630'
    };
    var svg = '<svg class="sg-viewer-svg" viewBox="0 0 ' + vw.toFixed(0) + ' ' + vh.toFixed(0) + '" role="img">';
    for (var y = 0; y < rows; y++) {
      var row = terrain[y] || [];
      for (var x = 0; x < cols; x++) {
        var ch = Array.isArray(row) ? row[x] : (String(row)[x] || '.');
        var cx = pad + W / 2 + x * W + (y % 2) * W / 2;
        var cy = pad + R + y * 1.5 * R;
        var pts = [];
        for (var k = 0; k < 6; k++) {
          var ang = Math.PI / 6 + k * Math.PI / 3;
          pts.push((cx + R * Math.cos(ang)).toFixed(1) + ',' + (cy + R * Math.sin(ang)).toFixed(1));
        }
        svg += '<polygon points="' + pts.join(' ') + '" fill="' + (col[ch] || '#26362e') + '" stroke="rgba(4,9,17,.75)" stroke-width="1"/>';
      }
    }
    (arena.units || []).forEach(function (u) {
      var cx = pad + W / 2 + u.x * W + (u.y % 2) * W / 2;
      var cy = pad + R + u.y * 1.5 * R;
      var c = u.side === 'concord' ? '#4cc9ff' : (u.side === 'apex' ? '#ff5c9d' : '#cbd5e1');
      var label = (u.short || u.name || '').slice(0, 3);
      svg += '<g><circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="9" fill="rgba(5,10,18,.9)" stroke="' + c + '" stroke-width="1.6"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (cy + 2).toFixed(1) + '" text-anchor="middle" font-size="6.5" fill="#eef7ff" font-family="sans-serif">' + esc(label) + '</text>' +
        '<title>' + esc((u.name || u.templateId || '') + ' · ' + u.side + ' · HP ' + u.hp + '/' + u.maxHp) + '</title></g>';
    });
    svg += '</svg>';
    return svg;
  }

  function showViewer(title, kicker, state, arenaId, logs, note) {
    var arena = state.arenas[arenaId];
    if (!arena) { toast('战场快照不存在。'); return; }
    var cnt = { concord: 0, apex: 0 };
    (arena.units || []).forEach(function (u) { if (cnt[u.side] != null) cnt[u.side]++; });
    var modal = $('sg-modal'); modal.hidden = false;
    modal.innerHTML = '<div class="sg-modal-card sg-viewer-card">' +
      '<div class="sg-viewer-head"><div><div class="sg-kicker">' + esc(kicker) + '</div><h2>' + esc(title) + '</h2><div class="sg-muted">' + esc(note || '') + '</div></div><button type="button" class="sg-btn" data-close="1">关闭</button></div>' +
      '<div class="sg-viewer-stats"><span class="sg-side-badge concord">黑棱 ' + cnt.concord + ' 个单位</span><span class="sg-side-badge apex">高萌 ' + cnt.apex + ' 个单位</span><span class="sg-muted">' + (state.round ? '第 ' + state.round + ' 回合' : '') + '</span></div>' +
      '<div class="sg-viewer-map">' + viewerMapHtml(state, arenaId) + '</div>' +
      '<div class="sg-viewer-logs">' + (logs && logs.length ? logs.slice(-32).map(function (le) { return '<div>' + esc(le.compact || le.text || '') + '</div>'; }).join('') : '<div class="sg-empty">暂无战况日志。</div>') + '</div>' +
      '</div>';
  }

  function openBattle(battleId) {
    var g = ST.game; if (!g) return;
    var b = g.battles.filter(function (x) { return x.id === battleId; })[0];
    var r = g.battleResults.filter(function (x) { return x.battleId === battleId; })[0];
    var state = b ? b.state : (r && r.state);
    if (!state) { toast('这场战斗没有战术快照。'); return; }
    var logs = [];
    if (b) {
      var hist = b.history && b.history[b.history.length - 1];
      logs = hist ? hist.logs : (b.lastLogs || []);
    } else if (r && r.history && r.history.length) {
      logs = r.history[r.history.length - 1].logs || [];
    }
    var regionName = g.regions[(b ? b.regionId : r.regionId)] ? g.regions[(b ? b.regionId : r.regionId)].name : '';
    var note = b ? ('自动战术战斗 · 第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合') : ('战斗结束 · ' + r.rounds + ' 个战术回合');
    showViewer('战术层 · ' + regionName, '战术层战况', state, 'tactical', logs, note);
  }

  function openOrbit() {
    var g = ST.game; if (!g || !g.orbit) { toast('轨道层未启用。'); return; }
    var o = g.orbit, state = o.state;
    var last = o.history && o.history[o.history.length - 1];
    var logs = last ? last.logs : (o.lastLogs || (state.log || []).slice(-40));
    showViewer('轨道层 · 北境上空', '轨道层战况', state, 'orbit', logs, '独立大舰队战场 · 第 ' + o.rounds + ' / ' + o.maxRounds + ' 轨道回合' + (o.winner ? ' · 已取得制轨权' : ''));
  }

  function renderOrbital() {
    var el = $('sg-orbital'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    if (!g.orbit) { el.innerHTML = '<h2>轨道层</h2><div class="sg-empty">轨道层未启用（需要 engine/ai 的轨道战场）。</div>'; return; }
    var o = g.orbit, st = o.state;
    var cnt = { concord: 0, apex: 0 };
    (st.arenas.orbit.units || []).forEach(function (u) { if (cnt[u.side] != null) cnt[u.side]++; });
    var w = o.winner === 'concord' ? '黑棱帝国' : (o.winner === 'apex' ? '高萌联合体' : (o.winner === 'draw' ? '两败俱伤' : ''));
    el.innerHTML = '<h2>轨道层</h2><div class="sg-battle"><div class="sg-battle-head"><span><b>北境上空</b> · 大舰队战</span><span class="sg-muted">第 ' + o.rounds + ' / ' + o.maxRounds + ' 轨道回合</span></div>' +
      '<div class="sg-battle-meta">黑棱 ' + cnt.concord + ' 艘 · 高萌 ' + cnt.apex + ' 艘' + (w ? ' · ' + w : '') + (o.winner && o.winner !== 'draw' ? '已取得制轨权（每回合 +1 战役点）' : '') + '</div>' +
      '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-view-orbit="1">查看轨道沙盘</button></div></div>';
  }

  function renderRoster() {
    var el = $('sg-roster'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var f = ST.selected ? SG.formationById(g, ST.selected) : null;
    if (!f) {
      el.innerHTML = '<h2>部队编制</h2><div class="sg-empty">点击地图上的部队，这里会显示它下辖的战术单位（按编制逐类列出）。</div>';
      return;
    }
    var units = (SGB && SGB.baseContent ? SGB.baseContent().units : BASE.units) || {};
    var tids = Object.keys(f.roster || {}).filter(function (tid) { return (f.roster[tid] || 0) > 0; });
    var h = '<h2>部队编制 · ' + esc(f.name) + '</h2>';
    if (!tids.length) { h += '<div class="sg-empty">这支部队已经没有下辖单位。</div>'; el.innerHTML = h; return; }
    tids.forEach(function (tid) {
      var u = units[tid] || {};
      var name = u.name || tid;
      var count = f.roster[tid];
      var token = u.short || String(name).slice(0, 1);
      var stats = '';
      function st(label, key) { if (u[key] != null) stats += '<div class="stat"><span>' + label + '</span><b>' + esc(String(u[key])) + '</b></div>'; }
      st('HP', 'hp'); st('护盾', 'shield'); st('护甲', 'armor'); st('闪避', 'evasion'); st('移动', 'move'); st('AP', 'ap');
      var weapons = (u.weapons || []).map(function (w) { return w.name + '（' + (w.damage != null ? w.damage : '?') + '伤）'; }).join('、');
      var abilities = (u.abilities || []).map(function (a) { return (typeof a === 'string' ? a : (a.name || '')) || ''; }).filter(Boolean).join('、');
      h += '<div class="unit-card side-' + esc(f.side) + ' sg-unit-card">' +
        '<div class="uc-top"><div class="uc-token">' + esc(token) + '</div><div class="uc-id">' +
        '<div class="uc-name-row"><h2>' + esc(name) + '</h2><span class="sg-count">×' + count + '</span></div>' +
        '<div class="uc-sub">' + esc(u.role || u.name || '单位') + '</div></div></div>' +
        (stats ? '<div class="stat-grid sg-roster-stats">' + stats + '</div>' : '') +
        (weapons ? '<div class="sg-roster-line"><b>武器</b>' + esc(weapons) + '</div>' : '') +
        (abilities ? '<div class="sg-roster-line"><b>技能</b>' + esc(abilities) + '</div>' : '') +
        '</div>';
    });
    el.innerHTML = h;
  }
  function renderLog() {
    var el = $('sg-log'), g = ST.game;
    if (!g) { el.innerHTML = ''; return; }
    var rows = g.log.slice(-80).map(function (e) { return '<div class="sg-log-line ' + esc(e.type || 'info') + '">' + esc(e.text) + '</div>'; }).join('');
    el.innerHTML = rows;
    var c = $('sg-log-count'); if (c) c.textContent = '最近 ' + Math.min(80, g.log.length) + ' 条';
  }
  function renderAll() {
    var g = ST.game;
    if (!g) return;
    ST.reach = {};
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (f && f.side === g.playerSide) ST.reach = (ST.trainMode === f.id ? SG.trainReachable(g, f.id) : SG.reachable(g, f.id)) || {};
    }
    renderTop(); renderMap(); renderSelected(); renderRoster(); renderBattles(); renderOrbital(); renderLog();
    if (g.winner && !ST.overShown) { ST.overShown = true; showVictory(); }
  }

  function selectFormation(id) {
    ST.selected = id; ST.trainMode = null; renderAll();
  }
  function onRegionClick(rid) {
    var g = ST.game; if (!g || g.winner) return;
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (!f) { ST.selected = null; renderAll(); return; }
      if (f.side !== g.playerSide) { toast('你只能指挥己方部队。'); return; }
      if (f.acted || (f.inBattle && !f.air)) { toast(f.inBattle ? '地面部队正在交战，不能撤离战场。' : '这支部队本回合已经行动过。'); return; }
      if (ST.trainMode === f.id) {
        var tr = SG.trainReachable(g, f.id);
        if (!tr[rid]) { toast('这站不在完整铁路线上。'); return; }
        var trr = SG.trainMove(g, f.id, rid);
        if (trr && trr.ok) { toast(f.name + ' 已乘火车抵达。'); ST.trainMode = null; renderAll(); }
        else toast((trr && trr.error) || '无法乘火车。');
        return;
      }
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
  function onTrain() {
    var g = ST.game, f = g && SG.formationById(g, ST.selected);
    if (!f) return;
    ST.trainMode = ST.trainMode === f.id ? null : f.id;
    renderAll();
  }
  function onSabotage(key) {
    var g = ST.game; if (!g || g.winner) return;
    var f = SG.formationById(g, ST.selected); if (!f) return;
    var r = SG.sabotageRail(g, f.id, key);
    if (r && r.ok) { toast('铁路已破坏。'); renderAll(); } else toast((r && r.error) || '无法破坏铁路。');
  }
  function onRepair(key) {
    var g = ST.game; if (!g || g.winner) return;
    var f = SG.formationById(g, ST.selected); if (!f) return;
    var r = SG.repairRail(g, f.id, key);
    if (r && r.ok) { toast('铁路已修复。'); renderAll(); } else toast((r && r.error) || '无法修复铁路。');
  }
  function endTurn() {
    var g = ST.game; if (!g || g.winner || g.phase !== 'player') return;
    var btn = $('sg-end-turn'); if (btn) btn.disabled = true;
    ST.selected = null; ST.trainMode = null;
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
        '<button type="button" class="sg-pick concord" data-start="concord"><b>黑棱帝国</b><small>机械化营走公路抢地形；步兵营靠数量围剿森林/城市；战斗机与轰炸机支援全图；轨道舰队与高萌争夺制轨权。</small></button>' +
        '<button type="button" class="sg-pick apex" data-start="apex"><b>高萌联合体</b><small>天使之羽作为陆战尖刀；合成人小队卡节点；机器人兵团拖延分割；她们在森林与城市更灵活。</small></button>' +
      '</div>' +
      '<h3>第一版范围</h3><ul><li>六角格战区沙盘：平原、山地、森林、城市、水域；公路、桥梁、浅河。</li><li>步兵/机械化营、战斗机/轰炸机、机器人兵团、合成人小队、天使之羽。</li><li>两栖运兵船、机场与滞空、跨战略回合持续的自动战术战斗；每场战斗可点“查看战术沙盘”看 32×20 战术层战况。</li><li>黑棱机械化营的步战车被毁时，带不走的步兵班留在战场。</li><li>轨道层：北境上空独立大舰队战，与地面同回合并行；胜方取得制轨权，每回合 +1 战役点，可点“查看轨道沙盘”。</li></ul>' +
      '<p style="color:var(--gold);font-size:11px">战役目标：控制城市/机场/港口等关键区域，每回合结算战役点；先到 30 分，或 12 回合后领先者胜。地图是 18×12 北境省大沙盘；轨道层与地面同回合并行。</p>' +
      '</div>';
  }
  function startGame(side) {
    ST.game = SG.newGame({ playerSide: side, seed: ((Date.now() & 0xffffffff) ^ (Math.random() * 0xffffffff)) >>> 0 || 1 });
    ST.selected = null; ST.trainMode = null; ST.reach = {}; ST.overShown = false;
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
      var viewBattle = t.closest('[data-view-battle]');
      if (viewBattle) { openBattle(viewBattle.getAttribute('data-view-battle')); return; }
      var viewOrbit = t.closest('[data-view-orbit]');
      if (viewOrbit) { openOrbit(); return; }
      var trainBtn = t.closest('[data-train]');
      if (trainBtn) { onTrain(); return; }
      var sabBtn = t.closest('[data-sabotage]');
      if (sabBtn) { onSabotage(sabBtn.getAttribute('data-sabotage')); return; }
      var repBtn = t.closest('[data-repair]');
      if (repBtn) { onRepair(repBtn.getAttribute('data-repair')); return; }
      var close = t.closest('[data-close]');
      if (close) {
        var m = $('sg-modal');
        // 开局弹窗里没有“先看看”了；任何关闭动作都保证有一局可看。
        if (!ST.game) { startGame('concord'); return; }
        if (m) m.hidden = true;
        return;
      }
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
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = $('sg-modal');
        if (!ST.game) { startGame('concord'); return; }
        if (m && !m.hidden) m.hidden = true;
      }
    });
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
















