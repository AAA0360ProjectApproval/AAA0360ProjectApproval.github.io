/* 星海推演 · 战略模式界面（独立页面；不依赖主界面 UI）
 * v2（2027-01-01）：30×18 大沙盘（丘陵/沼泽/雪原/鲸海）、三线联动图层标签、
 * 战术层/轨道层用 battle-view iframe 载入成熟战斗界面、轨道轰炸全局技能选点、编制单位血量。 */
(function (global) {
  'use strict';
  var SG = global.SG;
  var DATA = global.STRATEGIC_DATA;
  var SGB = global.SGBattle;
  var SGO = global.SGO;
  var BASE = global.WG_CONTENT;
  var ST = {
    game: null, selected: null, reach: {}, overShown: false, toastTimer: null, trainMode: null,
    overlay: null, frameReady: false, layerBusy: false, animating: false
  };
  var GEO = null;
  var KIND_LABEL = { infantry: '步兵营', mech: '机械化营', fighter: '战斗机编队', bomber: '轰炸机编队', synth: '合成人小队', robot: '机器人兵团', angel: '天使之羽' };
  var TERRAIN_LABEL = { plains: '平原', forest: '森林', mountain: '山地', hills: '丘陵', marsh: '沼泽', tundra: '雪原', city: '城市', water: '水域' };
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
    ST.toastTimer = setTimeout(function () { el.hidden = true; }, 3400);
  }
  function $(id) { return document.getElementById(id); }
  function strategicContent() {
    if (SGB && SGB.baseContent) { try { return SGB.baseContent(); } catch (e) {} }
    return { units: (BASE && BASE.units) || {}, abilities: (BASE && BASE.abilities) || {} };
  }
  function unitTemplate(tid) { var c = strategicContent(); return (c.units && c.units[tid]) || (BASE && BASE.units && BASE.units[tid]) || {}; }
  function recTid(r) { return r ? (r.templateId || r.tid || '') : ''; }

  /* ============================== 地图几何 ============================== */
  function buildGeo() {
    if (GEO) return GEO;
    var meta = (global.STRATEGIC_MAP && global.STRATEGIC_MAP.map) || { cols: 30, rows: 18 };
    var cols = meta.cols || 30, rows = meta.rows || 18;
    // 目标：整图约 1900px 宽；像元半径随列数缩小，但保持可读。
    var R = Math.max(24, Math.min(38, Math.floor(1880 / ((cols + 0.5) * Math.sqrt(3)))));
    var W = Math.sqrt(3) * R;
    var pad = 28;
    var mapW = Math.ceil((cols + 0.5) * W + pad * 2);
    var mapH = Math.ceil((rows * 1.5 + 0.5) * R + pad * 2);
    var offX = (mapW - (cols + 0.5) * W) / 2;
    var offY = (mapH - (rows * 1.5 + 0.5) * R) / 2;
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
        label: { x: cx, y: minY + 22 },
        icons: { x: cx, y: minY + 34 },
        station: { x: cx - 13, y: maxY - 8 },
        port: { x: maxX - 7, y: maxY - 10 }
      };
    });
    GEO = { regions: regs, mapW: mapW, mapH: mapH, R: R, W: W, pad: pad, cols: cols, rows: rows };
    return GEO;
  }

  /* ============================== 顶栏 ============================== */
  function renderTop() {
    var el = $('sg-stats'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var nBattles = g.battles.length;
    var bomb = '';
    try {
      var bi = SG.orbitBombardInfo ? SG.orbitBombardInfo(g, g.playerSide) : null;
      if (bi) bomb = '<span class="sg-stat" title="轨道轰炸：本回合剩余 / 上限；按太空中存活的轨道轰炸武器计算"><span style="color:#ffe7b3">轨道轰炸</span> <b style="color:#ffe7b3">' + bi.remaining + '</b> / ' + bi.maxUses + '</span>';
      var sfi = (SG.starfallInfo && g.playerSide === 'apex') ? SG.starfallInfo(g, g.playerSide) : null;
      if (sfi) bomb += '<span class="sg-stat" title="星陨之手：舰骸标记数（轨道层战舰被毁时，4 格内的天使之羽获得；联合体可用作轨道攻击）"><span style="color:#ffd0e2">星陨之手</span> <b style="color:#ffd0e2">' + sfi.tokens + '</b> 枚</span>';
    } catch (e) { /* 接口未就绪时忽略 */ }
    el.innerHTML =
      '<span class="sg-stat">第 <b>' + g.round + '</b> / ' + g.maxRounds + ' 回合</span>' +
      '<span class="sg-stat concord">黑棱 <b>' + g.vp.concord + '</b></span>' +
      '<span class="sg-stat apex">高萌 <b>' + g.vp.apex + '</b></span>' +
      '<span class="sg-stat">目标 <b>' + g.vpToWin + '</b> 战役点</span>' +
      '<span class="sg-stat you">你指挥：' + sideShort(g.playerSide) + '</span>' +
      bomb +
      (nBattles ? '<span class="sg-stat" style="color:#ffd7a1;border-color:rgba(246,196,83,.35)">交战中 <b>' + nBattles + '</b></span>' : '');
    var btn = $('sg-end-turn');
    if (btn) {
      btn.disabled = !!g.winner || g.phase !== 'player' || !!ST.animating;
      btn.textContent = ST.animating ? '结算动画中…' : (g.winner ? '战役结束' : (g.phase === 'player' ? '结束本回合' : '自动战斗中…'));
    }
  }

  /* ============================== 图层标签（三线联动） ============================== */
  function renderLayerBar() {
    var el = $('sg-layer-bar'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var battles = g.battles || [];
    var mainB = battles.length ? battles[battles.length - 1] : null;
    var lastR = (g.battleResults || []).length ? g.battleResults[g.battleResults.length - 1] : null;
    var tacSub = mainB
      ? ('交战中 ' + battles.length + ' 处 · ' + (g.regions[mainB.regionId] ? g.regions[mainB.regionId].name : ''))
      : (lastR ? ('上一场 · ' + lastR.regionName) : '暂无战斗');
    var orbSub = '北境上空';
    if (g.orbit) {
      orbSub = '第 ' + g.orbit.rounds + ' / ' + g.orbit.maxRounds + ' 回合';
      if (g.orbit.winner === 'concord') orbSub += ' · 黑棱制轨';
      else if (g.orbit.winner === 'apex') orbSub += ' · 高萌制轨';
      else if (g.orbit.winner === 'draw') orbSub += ' · 两败俱伤';
    }
    function tab(layer, ic, name, sub, active, disabled) {
      return '<button type="button" class="sg-layer-tab' + (active ? ' is-active' : '') + '" data-layer="' + layer + '"' + (disabled ? ' disabled' : '') + ' title="' + esc(sub) + '">' +
        '<span class="sg-lt-ic">' + ic + '</span><span><span class="sg-lt-name">' + esc(name) + '</span><span class="sg-lt-sub">' + esc(sub) + '</span></span></button>';
    }
    el.innerHTML =
      tab('strategy', '▦', '战区层', '北境省 · 第 ' + g.round + ' 回合', true, false) +
      tab('tactical', '⌖', '战术层', tacSub, false, !battles.length && !lastR) +
      tab('orbit', '✦', '轨道层', orbSub, false, !g.orbit);
  }

  /* ============================== 战区地图 ============================== */
  function renderMap() {
    var el = $('sg-map'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var geo = buildGeo();
    el.style.width = geo.mapW + 'px';
    el.style.height = geo.mapH + 'px';
    var selected = ST.selected ? SG.formationById(g, ST.selected) : null;
    var selRegion = selected ? selected.region : null;
    var terrainFill = {
      plains: 'url(#sg-pat-plains)', forest: 'url(#sg-pat-forest)', mountain: 'url(#sg-pat-mountain)',
      hills: 'url(#sg-pat-hills)', marsh: 'url(#sg-pat-marsh)', tundra: 'url(#sg-pat-tundra)',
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
    pat.push('<pattern id="sg-pat-hills" width="44" height="44" patternUnits="userSpaceOnUse">' +
      '<rect width="44" height="44" fill="#333826"/>' +
      '<path d="M2 30 Q11 14 20 30 Z" fill="#4a5236"/><path d="M20 36 Q30 20 40 36 Z" fill="#414a30"/>' +
      '<path d="M6 39 Q14 32 22 39" fill="none" stroke="#596342" stroke-width="1.3"/>' +
      '<path d="M27 17 Q33 10 39 17" fill="none" stroke="#596342" stroke-width="1.2"/></pattern>');
    pat.push('<pattern id="sg-pat-marsh" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#183a35"/>' +
      '<path d="M3 14 q6 -4 12 0 t12 0" fill="none" stroke="#28625a" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M19 32 q6 -4 12 0 t12 0" fill="none" stroke="#28625a" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M12 20 v9 M15 18 v11 M9 22 v7 M33 24 v8 M36 21 v11 M30 26 v6" stroke="#3e7a55" stroke-width="1.2" stroke-linecap="round"/></pattern>');
    pat.push('<pattern id="sg-pat-tundra" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#2a3742"/>' +
      '<path d="M7 13 l2.4 4 4 .7 -3 2.8 .8 4 -4.2 -2.2 -4.2 2.2 .8 -4 -3 -2.8 4 -.7 Z" fill="#8ea9ba" opacity=".6"/>' +
      '<path d="M31 30 l2 3.4 3.4 .6 -2.5 2.4 .7 3.4 -3.6 -1.9 -3.6 1.9 .7 -3.4 -2.5 -2.4 3.4 -.6 Z" fill="#a9c2d2" opacity=".55"/>' +
      '<circle cx="17" cy="35" r="1.2" fill="#cfe2ee" opacity=".5"/><circle cx="39" cy="12" r="1" fill="#cfe2ee" opacity=".45"/></pattern>');
    pat.push('<pattern id="sg-pat-city" width="46" height="46" patternUnits="userSpaceOnUse">' +
      '<rect width="46" height="46" fill="#272942"/>' +
      '<rect x="5" y="20" width="13" height="20" fill="#41446c"/><rect x="8" y="23" width="3" height="4" fill="#a4b8d9"/><rect x="13" y="23" width="3" height="4" fill="#a4b8d9"/>' +
      '<rect x="23" y="11" width="17" height="29" fill="#383b5f"/><rect x="26" y="15" width="4" height="4" fill="#c4d6ef"/><rect x="33" y="15" width="4" height="4" fill="#c4d6ef"/><rect x="26" y="24" width="4" height="4" fill="#c4d6ef"/>' +
      '<path d="M0 43h46" stroke="#15172a" stroke-width="2"/></pattern>');
    pat.push('<pattern id="sg-pat-water" width="52" height="42" patternUnits="userSpaceOnUse">' +
      '<rect width="52" height="42" fill="#0b3154"/>' +
      '<path d="M3 12 q6 -5 12 0 t12 0 M25 26 q6 -5 12 0 t12 0 M7 36 q5 -4 10 0 t10 0" fill="none" stroke="#1d5c8f" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M33 8 q4 -3 8 0" fill="none" stroke="#2b75ad" stroke-width="1.6" stroke-linecap="round"/></pattern>');
    pat.push('<pattern id="sg-pat-sea" width="64" height="48" patternUnits="userSpaceOnUse">' +
      '<rect width="64" height="48" fill="#062746"/>' +
      '<path d="M2 16 q8 -6 16 0 t16 0 t16 0 M20 34 q8 -6 16 0 t16 0" fill="none" stroke="#16517f" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M14 26 q5 -3 10 0" fill="none" stroke="#2a76ad" stroke-width="1.4" stroke-linecap="round"/></pattern>');
    var svg = '<svg viewBox="0 0 ' + geo.mapW + ' ' + geo.mapH + '" role="img" aria-label="北境省战区地图">';
    svg += '<defs>' + pat.join('') + '<filter id="sg-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    svg += '<rect x="0" y="0" width="' + geo.mapW + '" height="' + geo.mapH + '" fill="#07111d"/>';
    var stationSet = {};
    (DATA.railStations || []).forEach(function (id) { stationSet[id] = true; });
    // 城市名/图标/铁路站：统一放到道路与铁路之后绘制，避免道路/铁路盖住文字；再加一个半透明底板。
    var labelLayer = '';
    // 六角格战区（底图层：只画地形与边界；文字标签在边线之后单独画）
    DATA.regions.forEach(function (r) {
      var geoR = geo.regions[r.id];
      if (!geoR) return;
      var owner = g.owner[r.id] || null;
      var reach = !!(ST.reach && ST.reach[r.id]);
      var cls = 'sg-territory terrain-' + r.terrain + ' ' + ownerClass(owner) + (reach ? ' reachable' : '') + (selRegion === r.id ? ' selected' : '') + (r.sea ? ' sea' : '');
      var pts = geoR.pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      var iconStr = [];
      if (r.vp) iconStr.push('★' + r.vp);
      if (r.airfield) iconStr.push('✈');
      if (r.port) iconStr.push('⚓');
      var title = r.name + ' · ' + (TERRAIN_LABEL[r.terrain] || r.terrain) + ' · ' + (owner ? sideShort(owner) + '控制' : '未控制') + (r.vp ? ' · ' + r.vp + ' 战役点' : '') + (r.airfield ? ' · 机场' : '') + (r.port ? ' · 港口' : '') + (stationSet[r.id] ? ' · 铁路站' : '') + (r.sea ? ' · ' + r.sea : '') + (r.lake ? ' · ' + r.lake : '');
      var labelHtml = '';
      if (r.city) {
        var iconLine = iconStr.join(' ');
        var nameLen = r.name.length * 10.6;
        var iconW = iconLine.length * 5.0;
        var plateW = Math.max(26, Math.min(geo.W - 4, Math.max(nameLen, iconW) + 9));
        var plateH = iconLine ? 29 : 18;
        labelHtml += '<rect class="sg-label-plate" x="' + (geoR.centroid.x - plateW / 2).toFixed(1) + '" y="' + (geoR.minY + 10).toFixed(1) + '" width="' + plateW.toFixed(1) + '" height="' + plateH + '" rx="4"/>';
        labelHtml += '<text class="sg-tname" x="' + geoR.label.x.toFixed(1) + '" y="' + geoR.label.y.toFixed(1) + '" text-anchor="middle">' + esc(r.name) + '</text>';
        if (iconStr.length) labelHtml += '<text class="sg-ticons" x="' + geoR.icons.x.toFixed(1) + '" y="' + geoR.icons.y.toFixed(1) + '" text-anchor="middle">' + esc(iconLine) + '</text>';
      } else if (r.lake) {
        var lw = r.lake.length * 9.2 + 9;
        labelHtml += '<rect class="sg-label-plate" x="' + (geoR.centroid.x - lw / 2).toFixed(1) + '" y="' + (geoR.centroid.y - 6).toFixed(1) + '" width="' + lw.toFixed(1) + '" height="14" rx="4"/>';
        labelHtml += '<text class="sg-tsub" x="' + geoR.centroid.x.toFixed(1) + '" y="' + (geoR.centroid.y + 4.5).toFixed(1) + '" text-anchor="middle">' + esc(r.lake) + '</text>';
      }
      var station = stationSet[r.id] ? '<g transform="translate(' + geoR.station.x.toFixed(1) + ',' + geoR.station.y.toFixed(1) + ')"><rect class="sg-station" x="-4" y="-4" width="8" height="8" rx="1.5"/><path d="M-4 0h8M-2 -4v8M2 -4v8" stroke="#0b1626" stroke-width="1" fill="none"/></g>' : '';
      if (labelHtml || station) labelLayer += '<g class="sg-labels" pointer-events="none">' + labelHtml + station + '</g>';
      svg += '<g class="' + cls + '" data-region="' + esc(r.id) + '">' +
        '<title>' + esc(title) + '</title>' +
        '<polygon class="sg-poly" points="' + pts + '" fill="' + (r.sea ? 'url(#sg-pat-sea)' : terrainFill[r.terrain]) + '"/>' +
        '<polyline class="sg-border" points="' + pts + ' ' + geoR.pts[0].x.toFixed(1) + ',' + geoR.pts[0].y.toFixed(1) + '"/>' +
        '</g>';
    });
    // 道路/桥梁/浅河/水路线
    (DATA.edges || []).forEach(function (e) {
      var A = geo.regions[e.a], B = geo.regions[e.b];
      if (!A || !B) return;
      var a = A.centroid, b = B.centroid;
      var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      var t = e.type || 'plain';
      if (t === 'plain') return;
      else if (t === 'road') {
        svg += '<line class="sg-edge-casing" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
        svg += '<line class="sg-edge road" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
      } else if (t === 'bridge') {
        svg += '<line class="sg-edge-casing" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
        svg += '<line class="sg-edge bridge" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
        svg += '<rect class="sg-bridge" x="-9" y="-3.2" width="18" height="6.4" rx="2" transform="translate(' + mid.x.toFixed(1) + ',' + mid.y.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')"/>';
      } else if (t === 'shallow') {
        svg += '<line class="sg-edge shallow" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
      } else if (t === 'water') {
        svg += '<line class="sg-edge water" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
      }
    });
    // 铁路
    (DATA.railEdges || []).forEach(function (e) {
      var A = geo.regions[e.a], B = geo.regions[e.b];
      if (!A || !B) return;
      var a = A.centroid, b = B.centroid;
      var k = e.a < e.b ? e.a + '|' + e.b : e.b + '|' + e.a;
      var damaged = (g.railStatus && g.railStatus[k]) === 'damaged';
      svg += '<line class="sg-rail-casing" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
      svg += '<line class="sg-edge rail' + (damaged ? ' damaged' : '') + '" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
    });
    // 地形区/河流/海域大字
    var zones = (global.STRATEGIC_MAP && global.STRATEGIC_MAP.map && global.STRATEGIC_MAP.map.zones) || [];
    zones.forEach(function (z) {
      var zr = DATA.regions.filter(function (x) { return x.x === z.x && x.y === z.y; })[0];
      if (!zr || !geo.regions[zr.id]) return;
      var pg = geo.regions[zr.id];
      var seaZone = /海/.test(z.name || '');
      svg += '<text class="' + (seaZone ? 'sg-seatag' : 'sg-zone') + '" x="' + pg.centroid.x.toFixed(1) + '" y="' + (pg.centroid.y + 6).toFixed(1) + '" text-anchor="middle" pointer-events="none">' + esc(z.name) + '</text>';
    });
    // 海域标签兜底（zones 里没有时按 sea 格聚合）
    var seaCells = {};
    DATA.regions.forEach(function (r) { if (r.sea) { (seaCells[r.sea] = seaCells[r.sea] || []).push(r); } });
    Object.keys(seaCells).forEach(function (nm) {
      if (zones.some(function (z) { return z.name === nm; })) return;
      var xs = 0, ys = 0, n = 0;
      seaCells[nm].forEach(function (r) { var gr = geo.regions[r.id]; if (gr) { xs += gr.centroid.x; ys += gr.centroid.y; n++; } });
      if (!n) return;
      svg += '<text class="sg-seatag" x="' + (xs / n).toFixed(1) + '" y="' + (ys / n + 6).toFixed(1) + '" text-anchor="middle" pointer-events="none">' + esc(nm) + '</text>';
    });
    // 己方行军路线与终点（双方指令互相隐藏：只画自己的；敌方指令不显示）
    var routes = '';
    (g.formations || []).forEach(function (f) {
      if (!f.alive || f.side !== g.playerSide || !f.dest || !Array.isArray(f.orderPath) || f.orderPath.length < 2) return;
      var pts = [];
      f.orderPath.forEach(function (rid) { var gr = geo.regions[rid]; if (gr && gr.centroid) pts.push(gr.centroid); });
      if (pts.length < 2) return;
      var ptxt = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      var last = pts[pts.length - 1];
      routes += '<polyline class="sg-route-casing side-' + esc(f.side) + '" points="' + ptxt + '"/>' +
        '<polyline class="sg-route side-' + esc(f.side) + '" points="' + ptxt + '"/>' +
        '<circle class="sg-route-end side-' + esc(f.side) + '" cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="6"/>' +
        '<circle class="sg-route-dot side-' + esc(f.side) + '" cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="2"/>';
    });
    if (routes) svg += '<g class="sg-routes" pointer-events="none">' + routes + '</g>';
    // 城市名/图标/铁路站压在道路、铁路与区域大字之上
    svg += labelLayer;
    // 指北针
    svg += '<g class="sg-compass" transform="translate(' + (geo.mapW - 58) + ',62)" aria-hidden="true">' +
      '<circle r="23" fill="rgba(5,12,22,.78)" stroke="rgba(120,170,220,.35)"/>' +
      '<path d="M0 -15 L6 5 L0 1 L-6 5 Z" fill="#f6c453"/>' +
      '<text x="0" y="18" text-anchor="middle">北</text></g>';
    svg += '</svg>';
    // 部队棋子层
    var unitsHtml = '<div class="sg-unit-layer">';
    DATA.regions.forEach(function (r) {
      var geoR = geo.regions[r.id];
      if (!geoR) return;
      var units = g.formations.filter(function (f) { return f.alive && f.region === r.id; });
      if (!units.length) return;
      units = units.filter(function (f) { return !f.air; }).concat(units.filter(function (f) { return f.air; }));
      // 棋子永远只用于“选中这支队伍”；要下令移动，请点地块空白/顶部标签区（棋子不再抢地块点击）。
      var clickHint = ' · 点击选择';
      // 同格部队太多时只摆前 3 支 + “+N”按钮：不再把整块地图盖满，底下的地块仍然能点到；
      // 全部部队可在“+N”列表里看/选。
      var MAX_CHIPS = 3;
      var shown = units.length > MAX_CHIPS ? units.slice(0, MAX_CHIPS) : units;
      var hiddenCount = units.length - shown.length;
      var chips = '';
      shown.forEach(function (f) {
        var cls2 = 'sg-unit side-' + f.side + (f.air ? ' air' : '') + (f.inBattle ? ' inbattle' : '') + (ST.selected === f.id ? ' selected' : '');
        var hpsum = '';
        if (Array.isArray(f.units) && f.units.length) {
          var damaged = f.units.filter(function (u) { return (u.hp || 0) < (u.maxHp || 0); }).length;
          if (damaged) hpsum = ' · 受损 ' + damaged + '/' + f.units.length;
        }
        chips += '<button type="button" class="' + cls2 + '" data-unit="' + esc(f.id) + '" title="' + esc(f.name + ' · ' + SG.describe(g, f) + ' · ' + rosterTotal(f) + ' 个单位' + hpsum + clickHint) + '">' + esc(shortName(f)) + '</button>';
      });
      if (hiddenCount > 0) {
        chips += '<button type="button" class="sg-unit sg-more" data-stack="' + esc(r.id) + '" title="' + esc('该格另有 ' + hiddenCount + ' 支部队；点击查看全部 ' + units.length + ' 支') + '">+' + hiddenCount + '</button>';
      }
      unitsHtml += '<div class="sg-unit-group" style="left:' + (geoR.centroid.x / geo.mapW * 100).toFixed(2) + '%;top:' + ((geoR.centroid.y + Math.max(20, geo.R * 0.68)) / geo.mapH * 100).toFixed(2) + '%">' + chips + '</div>';
    });
    unitsHtml += '</div>';
    el.innerHTML = svg + unitsHtml;
  }

  /* ============================== 选中部队 ============================== */
  function healInfo(f) {
    // 统计：受伤单位数、可治疗者（单位模板上的 heal/repair 技能）。返回给选中面板提示用。
    var c = strategicContent();
    var units = Array.isArray(f.units) ? f.units : [];
    var roster = f.roster || {};
    var damaged = 0, total = 0, healers = [];
    if (units.length) {
      units.forEach(function (u) {
        total++;
        var tidU = recTid(u);
        var tpl = unitTemplate(tidU);
        if ((u.hp || 0) < (u.maxHp || tpl.hp || 0)) damaged++;
        (tpl.abilities || []).forEach(function (aid) {
          var ab = c.abilities && c.abilities[aid];
          if (ab && (ab.effect === 'heal' || ab.effect === 'repair')) healers.push({ tid: tidU, name: tpl.name || tidU, ability: ab });
        });
      });
    } else {
      Object.keys(roster).forEach(function (tid) {
        var n = roster[tid] || 0; total += n;
        var tpl = unitTemplate(tid);
        (tpl.abilities || []).forEach(function (aid) {
          var ab = c.abilities && c.abilities[aid];
          if (ab && (ab.effect === 'heal' || ab.effect === 'repair')) healers.push({ tid: tid, name: tpl.name || tid, ability: ab, count: n });
        });
      });
    }
    return { damaged: damaged, total: total, healers: healers };
  }
  function renderSelected() {
    var el = $('sg-selected'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var f = ST.selected ? SG.formationById(g, ST.selected) : null;
    if (!f) {
      el.innerHTML = '<h2>部队</h2><div class="sg-empty">点击地图上的部队棋子查看；选中你的部队后，点击地图上的绿色高亮区域移动。<br><br>本模式你控制的是战区里的“部队”；相遇后的战术战斗由双方自动进行，每个战略回合推进 2 个战术回合。<br>点上方<b>战术层</b>进入完整战术战场（可点选单位看单位卡与战报）；点<b>轨道层</b>进入北境上空的成熟舰队战场。</div>';
      return;
    }
    var own = f.side === g.playerSide;
    var h = '<div class="sg-selected-head"><div><h3>' + esc(f.name) + '</h3><div class="sg-muted">' + esc(kindLabel(f.kind)) + ' · ' + (f.alive ? '存活' : '已损失') + '</div></div><div class="sg-sel-tools"><span class="sg-side-badge ' + f.side + '">' + sideName(f.side) + '</span><button type="button" class="sg-btn sg-btn-sm" data-deselect="1" title="取消选择（Esc）">取消选择</button></div></div>';
    var stateTxt;
    if (f.kind === 'bomber') stateTxt = f.acted ? '本回合已行动' : '待命（可飞往任意区域；到位后可轰炸）';
    else {
      stateTxt = f.air ? (f.kind === 'angel' ? '单独行动 · 不受地形' : (f.grounded ? '停在机场' : '滞空 ' + f.loiter + ' / ' + f.maxLoiter)) : (f.mode === 'embarked' ? '两栖运兵船上' : '陆地');
      stateTxt += f.acted ? ' · 本回合已行动' : (own ? ' · 可行动' : '');
    }
    h += '<div class="sg-kv">' +
      '<span>位置</span><span>' + esc(g.regions[f.region] ? g.regions[f.region].name : '—') + (f.inBattle ? ' · <b style="color:#ffd7a1">交战中</b>' : '') + '</span>' +
      '<span>编制</span><span>' + esc(SG.describe(g, f) || '无') + '</span>' +
      '<span>状态</span><span>' + esc(stateTxt) + '</span>';
    if (!f.air && f.fromRegion && f.fromRegion !== f.region) h += '<span>来路</span><span>' + esc(g.regions[f.fromRegion] ? g.regions[f.fromRegion].name : f.fromRegion) + '</span>';
    if (f.leftBehind) h += '<span>留战场</span><span>已留下 ' + f.leftBehind + ' 个步兵班</span>';
    h += '</div>';
    if (own && f.dest) {
      var odName = g.regions[f.dest] ? g.regions[f.dest].name : f.dest;
      h += '<div class="sg-order"><b>行军目标：' + esc(odName) + '</b>' + (f.kind === 'bomber' ? '（本回合飞抵后可轰炸）' : '（每回合按速度沿最短路自动前进）') + ' <button type="button" class="sg-btn sg-btn-sm" data-cancel-order="' + esc(f.id) + '">取消指令</button></div>';
    }
    // 健康与治疗提示
    var hi = healInfo(f);
    if (hi.total) {
      h += '<div class="sg-hp-summary">健康：' + (hi.damaged ? '<b>' + hi.damaged + '</b> / ' + hi.total + ' 个单位不满血' : '全员满血') + '</div>';
      if (!f.inBattle && !f.foughtThisRound && f.alive) {
        if (hi.damaged && hi.healers.length) {
          var hnames = {};
          hi.healers.forEach(function (x) { hnames[x.name] = (hnames[x.name] || 0) + 1; });
          h += '<div class="sg-heal-note">本回合未参战：回合结束时自动治疗，' + Object.keys(hnames).map(function (n) { return esc(n) + '×' + hnames[n]; }).join('、') + ' 会把 AP 用尽或把伤者治到全满（优先健康最差的单位）。</div>';
        } else if (hi.damaged) {
          h += '<div class="sg-muted">本部队没有治疗能力，受损单位不会自动恢复。</div>';
        }
      } else if (f.inBattle && hi.damaged && hi.healers.length) {
        h += '<div class="sg-muted">正在交战：本回合不触发自动治疗（战斗中的治疗由战术层单位自行处理）。</div>';
      }
    }
    // 操作提示
    if (!own) {
      h += '<div class="sg-muted" style="margin-top:8px">这是敌方部队；你只能指挥己方部队。</div>';
    } else if (!f.alive) {
      h += '<div class="sg-muted" style="margin-top:8px">这支部队已经损失。</div>';
    } else if (f.inBattle) {
      if (f.air) {
        if (f.kind === 'angel') {
          h += '<div class="sg-muted" style="margin-top:8px"><b>天使之羽必须钉住敌人</b>：正在交战时不能主动撤离；只要她仍存活且敌方还有残部，战斗就不会因 4 回合上限结束，她会继续留在战场里钉住敌军。</div>';
        } else {
          h += '<div class="sg-muted" style="margin-top:8px">这架空军正在战术战场中。可点击地图上任意区域下达飞离指令（双方同时结算）；也可以留在战场里继续打。</div>';
        }
      } else if (f.withdraw) {
        var wdName = g.regions[f.withdraw.to] ? g.regions[f.withdraw.to].name : f.withdraw.to;
        h += '<div class="sg-order"><b>正在撤出战斗：' + esc(wdName) + '</b>（本回合不能再行动；敌方再行动一回合后沿来路退出战场）</div>';
      } else {
        var wt = (SG.withdrawTarget && own) ? SG.withdrawTarget(g, f.id) : null;
        h += '<div class="sg-muted" style="margin-top:8px">地面部队正在交战：战斗通常每个战略回合推进 2 个战术回合、最多 4 回合；<b>陆军可下令撤出战斗</b>——本回合不能再行动，敌方再行动一回合后沿来路退到战场相邻一格。若敌方天使之羽仍在钉住战场，则无法撤出。</div>';
        if (wt && wt.ok) h += '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-withdraw="' + esc(f.id) + '" title="下令后本回合不能再行动；敌方再行动一回合后沿来路退出">撤出战斗（沿来路退至 ' + esc(wt.toName) + '）</button></div>';
        else if (wt && wt.error) h += '<div class="sg-muted" style="color:#ffd7a1;margin-top:4px">' + esc(wt.error) + '</div>';
      }
    } else if (f.acted) {
      h += '<div class="sg-muted" style="margin-top:8px">本回合已行动；结束本回合后，双方按各自速度同时行军，然后自动结算战斗、治疗与轨道轰炸。</div>';
    } else if (f.air) {
      if (f.kind === 'bomber') {
        h += '<div class="sg-muted" style="margin-top:8px">轰炸机可飞往任意区域（一回合飞抵）；飞到有地面部队的区域后，下回合可在侧栏选择“轰炸这片区域”。<b>正在交战的区域也能轰炸</b>（用真实战斗地图选落点；轰炸机自身不进战斗、不在战术图里显示）。每架轰炸机可投一枚弹，落点数=架数；威力远小于轨道轰炸，只伤地面（含误伤友军）。投弹后会被该格/该战斗中的专业防空武器和敌方战斗机/天使拦截。航路上遇到敌方战斗机（非目标格）或天使之羽会被拦截：不战斗、拦截方不受影响、轰炸机少一架继续；目标格的战斗机/天使仍会在投弹后还击。</div>';
      } else {
        h += '<div class="sg-muted" style="margin-top:8px">' + (f.kind === 'angel' ? '天使之羽一回合可飞抵任意区域；与敌军相遇会开战，也会加入已开打的战斗。与轰炸机在路径/同格相遇时不战斗，直接击落一架轰炸机并继续。' : '战斗机一回合可飞抵任意区域；与敌军相遇会开战，也会加入已开打的战斗；滞空会消耗，请注意返航。') + '</div>';
        if (f.kind !== 'angel') h += '<div class="sg-muted">当前滞空 ' + f.loiter + ' / ' + f.maxLoiter + ' 回合；停在己方机场可以重置。</div>';
      }
    } else if (f.mode === 'embarked') {
      h += '<div class="sg-muted" style="margin-top:8px">两栖运兵船上：点击相邻水域/岸边设移动终点，双方同时结算。</div>';
    } else {
      h += '<div class="sg-muted" style="margin-top:8px">点击地图任意区域设行军终点：双方都下令后，部队按各自速度沿最短路同时行军，可多回合自动继续。绿色是<b>本回合</b>可达范围；途中同格相遇、终点同格、或撞上已开打的战斗，就在那一格停下开打。<b>陆军开进有战斗的格子会作为支援加入那一场战斗</b>（停在该格参战）；每回合战术层推进 2 个回合。</div>';
      var ws = SG.waterAdj(g, f.region);
      var wbuttons = ws.map(function (wid) { return '<button type="button" class="sg-btn" data-embark="' + esc(wid) + '">登船 → ' + esc(g.regions[wid].name) + '</button>'; }).join('');
      if (wbuttons) h += '<div class="sg-actions">' + wbuttons + '</div>';
      var train = f.side === 'concord' ? SG.trainReachable(g, f.id) : {};
      if (Object.keys(train).length) {
        h += '<div class="sg-actions"><button type="button" class="sg-btn" data-train="1">' + (ST.trainMode === f.id ? '取消乘火车' : '搭乘火车（选终点）') + '</button></div>';
      }
      if (f.side === 'apex') {
        var sab = SG.railAdjacent(g, f.region, 'intact');
        if (sab.length) {
          h += '<div class="sg-muted" style="margin-top:6px">破坏铁路（消耗本回合行动）：</div><div class="sg-actions">' + sab.map(function (e) {
            return '<button type="button" class="sg-btn sg-btn-sm" data-sabotage="' + esc(e.key) + '">破坏 ' + esc(g.regions[e.a].name + '—' + g.regions[e.b].name) + '</button>';
          }).join('') + '</div>';
        }
      }
      if (f.railEngineer) {
        var rep = SG.railAdjacent(g, f.region, 'damaged');
        if (rep.length) {
          h += '<div class="sg-muted" style="margin-top:6px">修复铁路（消耗本回合行动）：</div><div class="sg-actions">' + rep.map(function (e) {
            return '<button type="button" class="sg-btn sg-btn-sm" data-repair="' + esc(e.key) + '">修复 ' + esc(g.regions[e.a].name + '—' + g.regions[e.b].name) + '</button>';
          }).join('') + '</div>';
        }
      }
    }
    // 轰炸机：到达目标格后，在这里进入“选落点”轰炸
    if (own && f.alive && f.kind === 'bomber' && global.SGBomber) {
      var bsi = null;
      try { bsi = SGBomber.strikeInfo ? SGBomber.strikeInfo(g, f.id) : { ok: SGBomber.canStrike(g, f.id), count: SGBomber.count(f) }; } catch (e) { bsi = null; }
      if (bsi && bsi.ok) {
        var bN = bsi.count || SGBomber.count(f);
        var hasEnemyGround = SG.aliveGroundAt(g, f.region).some(function (x) { return x.side !== f.side; });
        h += '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-primary" data-bomber-strike="' + esc(f.id) + '">' + (hasEnemyGround ? '轰炸这片区域' : '轰炸这片区域（只有友军，会误伤）') + '（' + bN + ' 架 → 选 ' + bN + ' 个落点）</button></div>';
      } else if (!f.acted) {
        if (g.battles.some(function (b) { return b.regionId === f.region; })) h += '<div class="sg-muted" style="margin-top:6px">这片区域正在交战，但战斗中没有可轰炸的敌方地面单位（轰炸机只炸地面）。</div>';
        else h += '<div class="sg-muted" style="margin-top:6px">飞到有地面部队的区域后，下回合可以在这里选择“轰炸这片区域”。</div>';
      }
    }
    // 轨道轰炸入口（未参战的地面部队）
    if (f.alive && !f.air && !f.inBattle && SG.orbitBombardInfo) {
      var bi = null; try { bi = SG.orbitBombardInfo(g, g.playerSide); } catch (e) {}
      if (bi && bi.remaining > 0) {
        h += '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-bombard-formation="' + esc(f.id) + '">' + (own ? '轨道轰炸这支部队（会误伤）' : '轨道轰炸这支部队（选落点）') + '</button></div>';
      }
    }
    el.innerHTML = h;
  }

  /* ============================== 战斗 / 轨道层卡片 ============================== */
  function stateCounts(b) {
    var out = { concord: 0, apex: 0, ground: { concord: 0, apex: 0 } };
    if (!b || !b.state) return out;
    b.state.arenaOrder.forEach(function (aid) {
      (b.state.arenas[aid].units || []).forEach(function (u) {
        if (out[u.side] != null) out[u.side]++;
        if (out.ground[u.side] != null && !u.strategicAir) out.ground[u.side]++;
      });
    });
    return out;
  }
  function renderBattles() {
    var el = $('sg-battles'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var h = '<h2>战术层 · 战斗</h2>';
    if (!g.battles.length && !g.battleResults.length) {
      h += '<div class="sg-empty">暂无战斗。把部队开进敌方所在区域、或把空军飞到敌方所在区域，结束回合后就会开战。</div>';
    }
    g.battles.slice().reverse().forEach(function (b) {
      var sc = stateCounts(b);
      var last = (b.history && b.history.length) ? b.history[b.history.length - 1] : null;
      h += '<div class="sg-battle"><div class="sg-battle-head"><span><b>' + esc(g.regions[b.regionId] ? g.regions[b.regionId].name : b.regionId) + '</b> · 交战中' + (b.pinned ? ' · 天使钉住' : '') + '</span><span class="sg-muted">' + (b.pinned ? '第 ' + b.rounds + ' 回合（超过上限，继续钉住）' : '第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合') + '</span></div>' +
        '<div class="sg-battle-meta">黑棱 ' + sc.concord + ' 个单位（地面 ' + sc.ground.concord + '） · 高萌 ' + sc.apex + ' 个单位（地面 ' + sc.ground.apex + '）' + (b.attacker ? ' · 进攻方：' + sideShort(b.attacker) : '') + '</div>';
      if (last && last.logs && last.logs.length) {
        h += '<details><summary>最近一轮战况（' + last.logs.length + ' 条）</summary><div class="sg-battle-logs">' + last.logs.slice(-14).map(function (le) { return '<div>' + esc(le.compact || le.text || '') + '</div>'; }).join('') + '</div></details>';
      }
      h += '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm sg-btn-primary" data-view-battle="' + esc(b.id) + '">进入战术层</button></div></div>';
    });
    g.battleResults.slice(-4).reverse().forEach(function (r) {
      var w = r.winner === 'concord' ? '黑棱帝国' : (r.winner === 'apex' ? '高萌联合体' : '双方撤离');
      h += '<div class="sg-battle"><div class="sg-battle-head"><span><b>' + esc(r.regionName) + '</b> · 战斗结束</span><span class="sg-muted">' + r.rounds + ' 回合</span></div><div class="sg-battle-meta">' + w + (r.winner ? ' 获胜' : '') + ' · 地面残余 黑棱 ' + r.count.concord + ' / 高萌 ' + r.count.apex + '</div>' +
        (r.state ? '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm" data-view-battle="' + esc(r.battleId) + '">查看战术层</button></div>' : '') + '</div>';
    });
    el.innerHTML = h;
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
    var vpL = o.vp ? ('VP 黑棱 ' + o.vp.concord + ' : ' + o.vp.apex + ' 高萌（高萌需领先 ' + (o.vpMargin != null ? o.vpMargin : 3) + ' 分才胜）') : '';
    el.innerHTML = '<h2>轨道层 · 北境上空</h2><div class="sg-battle"><div class="sg-battle-head"><span><b>北境上空</b> · 大舰队战</span><span class="sg-muted">第 ' + o.rounds + ' / ' + o.maxRounds + ' 轨道回合</span></div>' +
      '<div class="sg-battle-meta">黑棱 ' + cnt.concord + ' 艘 · 高萌 ' + cnt.apex + ' 艘' + (w ? ' · ' + w : '') + (o.winner && o.winner !== 'draw' ? '已取得制轨权（每回合 +1 战役点）' : '') + (vpL ? ' · ' + vpL : '') + '</div>' +
      (o.winnerReason ? '<div class="sg-muted">' + esc(o.winnerReason) + '</div>' : '') +
      '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-sm sg-btn-primary" data-view-orbit="1">进入轨道层</button></div></div>';
  }

  /* ============================== 轨道轰炸全局技能 ============================== */
  function bombardInfo(side) {
    if (!SG.orbitBombardInfo || !ST.game) return null;
    try { return SG.orbitBombardInfo(ST.game, side || ST.game.playerSide); } catch (e) { return null; }
  }
  function starfallInfo(side) {
    if (!SG.starfallInfo || !ST.game) return null;
    try { return SG.starfallInfo(ST.game, side || ST.game.playerSide); } catch (e) { return null; }
  }
  function renderBombard() {
    var el = $('sg-bombard'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    if (!SG.orbitBombardInfo) { el.innerHTML = '<h2>轨道轰炸</h2><div class="sg-empty">轨道轰炸接口尚未就绪。</div>'; return; }
    var side = g.playerSide;
    var info = bombardInfo(side), enemy = bombardInfo(g.aiSide);
    var h = '<h2>轨道轰炸 · 全局技能</h2>';
    h += '<div class="sg-bombard-uses">' +
      '<span class="sg-bombard-pill' + (info && info.remaining > 0 ? '' : ' off') + '"><span>本回合可用</span><b>' + (info ? info.remaining : 0) + '</b><span>/ ' + (info ? info.maxUses : 0) + '</span></span>' +
      (enemy ? '<span class="sg-bombard-pill enemy"><span>敌方可用</span><b>' + (enemy.remaining || 0) + '</b></span>' : '') +
      '</div>';
    if (info && info.ships && info.ships.length) {
      h += '<div class="sg-muted">轨道轰炸武器：' + info.ships.map(function (s) { return esc(s.name) + (s.uses > 1 ? '×' + s.uses : ''); }).join('、') + '</div>';
    } else {
      h += '<div class="sg-muted">太空中已经没有可用的轨道轰炸武器。</div>';
    }
    if (info && info.reason) h += '<div class="sg-muted" style="color:#ffd7a1;margin-top:4px">' + esc(info.reason) + '</div>';
    if (info && info.remaining > 0) {
      if (g.battles.length) {
        h += '<div class="sg-bombard-group"><h3>进行中的战斗（进入战术层选落点）</h3>';
        g.battles.slice().reverse().forEach(function (b) {
          h += '<div class="sg-bombard-target"><div class="sg-bt-main"><b>' + esc(g.regions[b.regionId] ? g.regions[b.regionId].name : b.regionId) + '</b><small>第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合</small></div><button type="button" class="sg-btn sg-btn-sm" data-bombard-battle="' + esc(b.id) + '">选落点</button></div>';
        });
        h += '</div>';
      }
      var tg = null;
      try { tg = SG.orbitBombardTargets ? SG.orbitBombardTargets(g, side) : null; } catch (e) {}
      var fs = (tg && tg.formations) || [];
      var enemyFs = fs.filter(function (t) { return t.side !== side; });
      var ownFs = fs.filter(function (t) { return t.side === side; });
      if (fs.length) {
        function row(t, own) {
          var sameN = g.formations.filter(function (x) { return x.alive && x.region === t.regionId; }).length;
          return '<div class="sg-bombard-target side-' + esc(t.side) + (own ? ' own' : '') + '"><div class="sg-bt-main"><b>' + esc(t.name) + '</b><small>' + esc(t.regionName || '') + ' · ' + (t.unitCount || 0) + ' 个单位' + (sameN > 1 ? ' · 同格共 ' + sameN + ' 支' : '') + (own ? ' · 友军会误伤' : '') + '</small></div><button type="button" class="sg-btn sg-btn-sm" data-bombard-formation="' + esc(t.id) + '">选落点</button></div>';
        }
        h += '<details' + (enemyFs.length ? ' open' : '') + '><summary>未参战的地面部队（' + fs.length + ' 支）</summary>';
        if (enemyFs.length) {
          h += '<div class="sg-bombard-group"><h3>敌方目标</h3>' + enemyFs.map(function (t) { return row(t, false); }).join('') + '</div>';
        }
        if (ownFs.length) {
          h += '<div class="sg-bombard-group"><h3>己方目标（会误伤）</h3>' + ownFs.map(function (t) { return row(t, true); }).join('') + '</div>';
        }
        h += '</details>';
      }
      h += '<div class="sg-bombard-warn">无差别范围打击：半径 2 内所有地面单位（敌我皆伤）按距离受 28 / 18 / 10 伤害，中心格留下弹坑。<br>没有在战斗的部队会临时把单位分散到整张战术地图上，<b>同格的其他部队（含友军/敌军）也会一起显示</b>，你再选择落点。</div>';
    }
    // v3.8：星陨之手（联合体轨道攻击）——古早版本的舰骸标记形式
    var sf = null;
    try { sf = (SG.starfallInfo && typeof SG.starfallInfo === 'function') ? SG.starfallInfo(g, side) : null; } catch (e) { sf = null; }
    if (sf && (side === 'apex' || sf.tokens > 0)) {
      h += '<div class="sg-starfall-block" style="margin-top:14px;border-top:1px solid rgba(120,170,220,.18);padding-top:10px">';
      h += '<h3 style="margin:0 0 6px;font-size:13px;color:#ffd0e2">星陨之手 · 联合体轨道攻击</h3>';
      h += '<div class="sg-bombard-uses"><span class="sg-bombard-pill' + (sf.canUse ? '' : ' off') + '"><span>舰骸标记</span><b>' + sf.tokens + '</b></span></div>';
      h += '<div class="sg-muted">战舰被毁时，4 格内的天使之羽获得 1 枚舰骸标记；联合体可用它发动星陨之手（40 / 24 / 12，半径 3，无差别，生成舰骸；不占轨道轰炸次数）。</div>';
      if (side !== 'apex') {
        h += '<div class="sg-muted" style="margin-top:4px">只有联合体（高萌）能用星陨之手；' + (sf.tokens > 0 ? '敌方现有 ' + sf.tokens + ' 枚标记。' : '当前没有标记。') + '</div>';
      } else if (sf.canUse) {
        if (g.battles.length) {
          h += '<div class="sg-bombard-group"><h3>星陨之手目标 · 进行中的战斗</h3>';
          g.battles.slice().reverse().forEach(function (b) {
            h += '<div class="sg-bombard-target"><div class="sg-bt-main"><b>' + esc(g.regions[b.regionId] ? g.regions[b.regionId].name : b.regionId) + '</b><small>第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合</small></div><button type="button" class="sg-btn sg-btn-sm" data-starfall-battle="' + esc(b.id) + '">星陨之手</button></div>';
          });
          h += '</div>';
        }
        var tgS = null;
        try { tgS = SG.orbitBombardTargets ? SG.orbitBombardTargets(g, side) : null; } catch (e2) {}
        var fsS = (tgS && tgS.formations) || [];
        var enemyS = fsS.filter(function (t) { return t.side !== side; });
        var ownS = fsS.filter(function (t) { return t.side === side; });
        if (fsS.length) {
          function rowS(t, own) {
            var sameN2 = g.formations.filter(function (x) { return x.alive && x.region === t.regionId; }).length;
            return '<div class="sg-bombard-target side-' + esc(t.side) + (own ? ' own' : '') + '"><div class="sg-bt-main"><b>' + esc(t.name) + '</b><small>' + esc(t.regionName || '') + ' · ' + (t.unitCount || 0) + ' 个单位' + (sameN2 > 1 ? ' · 同格共 ' + sameN2 + ' 支' : '') + (own ? ' · 友军会误伤' : '') + '</small></div><button type="button" class="sg-btn sg-btn-sm" data-starfall-formation="' + esc(t.id) + '">星陨之手</button></div>';
          }
          h += '<details' + (enemyS.length ? ' open' : '') + '><summary>星陨之手目标 · 未参战的地面部队（' + fsS.length + ' 支）</summary>';
          if (enemyS.length) h += '<div class="sg-bombard-group"><h3>敌方目标</h3>' + enemyS.map(function (t) { return rowS(t, false); }).join('') + '</div>';
          if (ownS.length) h += '<div class="sg-bombard-group"><h3>己方目标（会误伤）</h3>' + ownS.map(function (t) { return rowS(t, true); }).join('') + '</div>';
          h += '</details>';
        }
        h += '<div class="sg-bombard-warn">星陨之手：半径 3 内所有地面单位按距离受 40 / 24 / 12 伤害（中心与 1 格 40），无差别（敌我皆伤），落点生成舰骸地形；不消耗轨道轰炸次数。</div>';
      } else {
        h += '<div class="sg-muted" style="color:#ffd7a1;margin-top:4px">' + esc(sf.reason || '暂无舰骸标记') + '</div>';
      }
      h += '</div>';
    }
    el.innerHTML = h;
  }

  /* ============================== 成熟战斗界面 iframe ============================== */
  function ensureOverlay() {
    var ov = $('sg-layer-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'sg-layer-overlay';
    ov.className = 'sg-layer-overlay';
    ov.hidden = true;
    ov.innerHTML = '<div class="sg-layer-loading" id="sg-layer-loading">正在载入战斗界面…</div><iframe id="sg-layer-frame" title="战术层 / 轨道层 战斗界面"></iframe>';
    document.body.appendChild(ov);
    return ov;
  }
  function layerFrame() { var f = $('sg-layer-frame'); return f || null; }
  function battleView() {
    var f = layerFrame();
    if (!f) return null;
    try { return f.contentWindow && f.contentWindow.BattleView ? f.contentWindow.BattleView : null; } catch (e) { return null; }
  }
  var FRAME_READY = false;
  function waitForBattleView(cb, tries) {
    tries = tries || 0;
    var bv = battleView();
    if (bv) { cb(bv); return; }
    if (tries > 1800) { cb(null); return; } // 首次加载战斗界面（ui-game/ui-play）较慢时最多等 72 秒
    setTimeout(function () { waitForBattleView(cb, tries + 1); }, 40);
  }
  // 提前在后台载入 battle-view iframe：战略图先显示，用户点战术层/轨道层时通常已就绪。
  function preloadBattleView() {
    if (ST.preloaded) return;
    ST.preloaded = true;
    var ov = ensureOverlay();
    var frame = layerFrame(); if (!frame || frame.dataset.loaded === '1') return;
    frame.dataset.loaded = '1';
    var q = 'battle-view.html?v=0.75.0-strat26';
    try { frame.src = q; } catch (e) { frame.setAttribute('src', q); }
  }
  function postToFrame(msg) {
    var f = layerFrame(); if (!f) return;
    try { f.contentWindow.postMessage(msg, '*'); } catch (e) {}
  }
  function cloneForPost(st) {
    try { return JSON.parse(JSON.stringify(st)); } catch (e) { return st; }
  }
  function isCrossOriginFrame(frame) {
    try { var w = frame.contentWindow; if (!w) return true; return !w.document; } catch (e) { return true; }
  }
  // file:// 下父页面不能直接读 iframe 的 BattleView；自动退回 postMessage（离线双击也能用）。
  function enterOverlayTarget(target) {
    if (!target) return;
    if (target.type === 'bomber') enterBomberTarget(target);
    else enterBombardTarget(target);
  }
  function onFrameMessage(ev) {
    var m = ev && ev.data; if (!m || typeof m !== 'object' || !m.type) return;
    var f = layerFrame();
    try { if (!f || ev.source !== f.contentWindow) return; } catch (e) { return; }
    if (m.type === 'battleview:ready') {
      FRAME_READY = true;
      if (ST.overlay && ST.overlay.fallback && ST.overlay.pendingTarget) {
        var t = ST.overlay.pendingTarget; ST.overlay.pendingTarget = null;
        setTimeout(function () { enterOverlayTarget(t); }, 30);
      }
      return;
    }
    if (!ST.overlay || !ST.overlay.fallback) return;
    if (m.type === 'battleview:back') { closeOverlay(); }
    else if (m.type === 'battleview:bombard') {
      if (ST.overlay.battleId) enterBombardTarget({ type: 'battle', id: ST.overlay.battleId, state: ST.overlay.state });
    } else if (m.type === 'battleview:pick') {
      if (ST.overlay && ST.overlay.target) {
        if (ST.overlay.target.type === 'bomber') handleBomberPick(ST.overlay.target, m.x, m.y);
        else handleBombardPick(ST.overlay.target, m.x, m.y);
      }
    } else if (m.type === 'battleview:targetcancel') {
      if (ST.overlay && ST.overlay.target && ST.overlay.target.type === 'bomber') closeOverlay();
    }
  }
  function openOverlay(state, opts) {
    if (!state) { toast('没有可显示的战场。'); return; }
    opts = opts || {};
    var ov = ensureOverlay();
    ov.hidden = false;
    document.body.classList.add('sg-overlay-open');
    var loading = $('sg-layer-loading');
    if (loading) { loading.hidden = false; loading.textContent = '正在载入' + (opts.kind === 'orbit' ? '轨道层' : '战术层') + '战斗界面…'; }
    if (ST._loadingTimer) clearTimeout(ST._loadingTimer);
    ST._loadingTimer = setTimeout(function () {
      if (loading && !loading.hidden && ST.overlay) loading.textContent = '首次加载战斗界面较慢（约十几秒），请稍候…';
    }, 7000);
    var frame = layerFrame();
    ST.overlay = { kind: opts.kind || 'tactical', state: state, target: opts.target || null, battleId: opts.battleId || null, formationId: opts.formationId || null, opts: opts, fallback: false, pendingTarget: null };
    function go() {
      if (isCrossOriginFrame(frame)) {
        ST.overlay.fallback = true;
        if (loading) loading.hidden = true;
        postToFrame({
          type: 'battleview:open', state: cloneForPost(state),
          opts: {
            kind: ST.overlay.kind, title: opts.title || '', subtitle: opts.subtitle || '',
            onBombard: opts.onBombard ? true : null,
            bombardLabel: opts.bombardLabel || null
          }
        });
        if (opts.target) {
          if (FRAME_READY) setTimeout(function () { enterOverlayTarget(opts.target); }, 140);
          else ST.overlay.pendingTarget = opts.target;
        }
        return;
      }
      waitForBattleView(function (bv) {
        if (!bv || !ST.overlay) { if (loading) { loading.hidden = false; loading.textContent = '战斗界面载入失败，请刷新页面重试。'; } return; }
        if (loading) loading.hidden = true;
        try {
          bv.open(state, {
            kind: ST.overlay.kind,
            title: opts.title || '',
            subtitle: opts.subtitle || '',
            onBack: closeOverlay,
            onBombard: opts.onBombard || null,
            bombardLabel: opts.bombardLabel || null,
            banner: opts.banner || ''
          });
          if (opts.banner && bv.setBanner) {
            try { bv.setBanner(opts.banner, { ms: 8000 }); } catch (e2) {}
          }
        } catch (e) {
          console.error('打开战斗界面失败', e);
          toast('打开战斗界面失败：' + ((e && e.message) || e));
        }
        if (opts.target) {
          setTimeout(function () { enterOverlayTarget(opts.target); }, 60);
        }
      });
    }
    if (frame.dataset.loaded === '1') { go(); return; }
    frame.dataset.loaded = '1';
    frame.addEventListener('load', function () { go(); }, { once: true });
    var q = 'battle-view.html?v=0.75.0-strat26';
    try { frame.src = q; } catch (e) { frame.setAttribute('src', q); }
  }
  function closeOverlay() {
    var ov = $('sg-layer-overlay');
    if (ov) ov.hidden = true;
    document.body.classList.remove('sg-overlay-open');
    if (ST.overlay && ST.overlay.fallback) {
      postToFrame({ type: 'battleview:exit-target' });
    } else {
      try { var bv = battleView(); if (bv && bv.exitTargetMode) bv.exitTargetMode(); } catch (e) {}
    }
    ST.overlay = null;
    renderAll();
  }
  function targetBombardInfoText(target) {
    var star = !!(target && target.mode === 'starfall');
    var info = star ? starfallInfo(ST.game.playerSide) : bombardInfo(ST.game.playerSide);
    var rem = info ? info.remaining : 0;
    if (star) return '点击战术地图选择落点（星陨之手剩余 ' + rem + ' 枚舰骸标记；40/24/12，半径 3，无差别）';
    return '点击战术地图选择落点（剩余 ' + rem + ' 次；无差别，敌我皆伤）';
  }
  function enterBombardTarget(target) {
    var g = ST.game;
    if (!g || !target) return;
    var ov = ST.overlay;
    if (!ov) return;
    target = ov.target ? ov.target : target;
    var star = target.mode === 'starfall';
    var info = star ? starfallInfo(g.playerSide) : bombardInfo(g.playerSide);
    if (!info || info.remaining <= 0) { toast(star ? ((info && info.reason) || '没有可用舰骸标记。') : '本回合没有可用的轨道轰炸。'); return; }
    ov.target = target;
    var hint = targetBombardInfoText(target);
    var label = star ? '星陨之手' : '轨道轰炸';
    if (ov.fallback) {
      postToFrame({ type: 'battleview:enter-target', label: label, hint: hint });
      return;
    }
    var bv = battleView();
    if (!bv || !bv.enterTargetMode) { toast('战斗界面暂不支持选点，请刷新重试。'); return; }
    if (bv.exitTargetMode) { try { bv.exitTargetMode(); } catch (e) {} }
    bv.enterTargetMode({
      hint: hint,
      label: label,
      remaining: info.remaining,
      onPick: function (x, y) { handleBombardPick(target, x, y); },
      onCancel: function () { if (bv.exitTargetMode) { try { bv.exitTargetMode(); } catch (e) {} } }
    });
  }
  function handleBombardPick(target, x, y) {
    var g = ST.game; if (!g || !target) return;
    var side = g.playerSide;
    var star = target.mode === 'starfall';
    var opName = star ? '星陨之手' : '轨道轰炸';
    var bv = battleView();
    var fb = !!(ST.overlay && ST.overlay.fallback);
    var res = null;
    var popts = target.state ? { state: target.state } : {};
    if (star) popts.mode = 'starfall';
    try {
      if (target.type === 'battle') res = SG.bombard(g, side, { battleId: target.id }, x, y, popts);
      else res = SG.bombard(g, side, { formationId: target.id }, x, y, popts);
    } catch (e) {
      console.error(opName + '失败', e);
      res = { ok: false, error: (e && e.message) || String(e) };
    }
    if (!res || !res.ok) {
      var err = (res && res.error) || (opName + '没有成功');
      toast(err);
      if (fb) postToFrame({ type: 'battleview:toast', text: err });
      else if (bv && bv.toast) { try { bv.toast(err); } catch (e) {} }
      return;
    }
    // 状态：优先复用同一对象；引擎若返回新 state 则切换
    var curState = target.state;
    var stateChanged = false;
    if (res.state && res.state !== curState) {
      stateChanged = true;
      curState = res.state;
      if (target.type === 'formation') target.state = curState;
      if (ST.overlay) ST.overlay.state = curState;
    }
    if (fb) {
      postToFrame({ type: 'battleview:refresh', state: cloneForPost(curState) });
    } else if (stateChanged && bv && bv.setState) {
      try { bv.setState(curState); } catch (e) {}
    } else if (bv && bv.refresh) {
      try { bv.refresh(); } catch (e) {}
    }
    var info = star ? starfallInfo(side) : bombardInfo(side);
    var rem = info ? info.remaining : (res.remaining != null ? res.remaining : 0);
    var lbl = star ? (rem > 0 ? ('星陨之手（剩 ' + rem + ' 枚舰骸标记）') : '星陨之手（标记已用尽）') : (rem > 0 ? ('轨道轰炸（剩 ' + rem + ' 次）') : '轨道轰炸（已用尽）');
    if (fb) postToFrame({ type: 'battleview:set-bombard-label', text: lbl });
    else if (bv && bv.setBombardLabel) { try { bv.setBombardLabel(lbl); } catch (e) {} }
    if (res.summary) {
      if (fb) postToFrame({ type: 'battleview:toast', text: res.summary });
      else if (bv && bv.toast) { try { bv.toast(res.summary); } catch (e) {} }
      else toast(res.summary);
    }
    var ended = !!res.battleEnded || !!res.winner;
    var formationDead = false;
    if (target.type === 'formation') {
      var f = SG.formationById(g, target.id);
      formationDead = !f || !f.alive;
    }
    renderAll();
    if (ended || formationDead || rem <= 0) {
      var why = ended ? (res.summary || '战斗结束') : (formationDead ? '目标已被全歼' : (star ? '舰骸标记已用尽' : '本回合轨道轰炸次数已用尽'));
      if (fb) {
        postToFrame({ type: 'battleview:exit-target' });
        postToFrame({ type: 'battleview:toast', text: why });
      } else {
        if (bv && bv.exitTargetMode) { try { bv.exitTargetMode(); } catch (e) {} }
        if (bv && bv.setBanner) { try { bv.setBanner(why); } catch (e) {} }
      }
      return;
    }
    if (fb) {
      postToFrame({ type: 'battleview:set-target-hint', text: targetBombardInfoText(target) });
      if (stateChanged) setTimeout(function () { enterBombardTarget(target); }, 30);
    } else {
      if (stateChanged) { setTimeout(function () { enterBombardTarget(target); }, 30); }
      else if (bv && bv.setTargetHint) { try { bv.setTargetHint(targetBombardInfoText(target)); } catch (e) {} }
    }
  }
  /* ---------- 轰炸机：选多个落点（每架一枚），轰炸机不进战术图 ---------- */
  function refreshOverlayState(state) {
    var fb = !!(ST.overlay && ST.overlay.fallback);
    var bv = battleView();
    if (fb) postToFrame({ type: 'battleview:refresh', state: cloneForPost(state) });
    else if (bv && bv.refresh) { try { bv.refresh(); } catch (e) {} }
  }
  function bomberTargetHint(target) {
    var left = target.maxPoints - target.points.length;
    return '选择落点 ' + target.points.length + '/' + target.maxPoints + '（每架轰炸机一枚；只伤地面；还剩 ' + left + ' 枚）';
  }
  function enterBomberTarget(target) {
    var g = ST.game, ov = ST.overlay;
    if (!g || !target || !ov) return;
    var hint = bomberTargetHint(target);
    if (ov.fallback) { postToFrame({ type: 'battleview:enter-target', label: '轰炸', hint: hint }); return; }
    var bv = battleView();
    if (!bv || !bv.enterTargetMode) { toast('战斗界面暂不支持选点，请刷新重试。'); return; }
    try { if (bv.exitTargetMode) bv.exitTargetMode(); } catch (e) {}
    bv.enterTargetMode({
      hint: hint,
      label: '轰炸',
      onPick: function (x, y) { handleBomberPick(target, x, y); },
      onCancel: function () { closeOverlay(); }
    });
  }
  function startBomberStrike(fid) {
    var g = ST.game, f = g && SG.formationById(g, fid);
    if (!g || !f) return;
    if (f.side !== g.playerSide) { toast('你只能指挥己方轰炸机。'); return; }
    var SB = global.SGBomber;
    if (!SB || !SB.canStrike) { toast('轰炸模块尚未就绪。'); return; }
    if (!SB.canStrike(g, fid)) {
      var info = SB.strikeInfo ? SB.strikeInfo(g, fid) : null;
      toast((info && info.reason) || '现在不能轰炸这片区域。');
      return;
    }
    var state = SB.scatterState(g, fid);
    if (!state || !state.arenas || !state.arenas.tactical) { toast('无法生成轰炸目标地图。'); return; }
    var count = SB.count(f), reg = g.regions[f.region];
    var isBattle = !!(state.strategicBomber && state.strategicBomber.mode === 'battle');
    openOverlay(state, {
      kind: 'tactical', title: '轰炸 · ' + (reg ? reg.name : '') + (isBattle ? '（战斗中）' : ''),
      subtitle: '轰炸机不进入战场 · ' + (isBattle ? '正在交战 · ' : '') + '选 ' + count + ' 个落点（每架一枚；只伤地面；投完会被防空/敌机还击）',
      target: { type: 'bomber', id: fid, state: state, points: [], maxPoints: count },
      banner: '', onBombard: null, bombardLabel: null
    });
  }
  function handleBomberPick(target, x, y) {
    var g = ST.game; if (!g || !target || !global.SGBomber) return;
    var SB = global.SGBomber, f = SG.formationById(g, target.id);
    if (!f || !f.alive) return;
    if (target.points.length >= target.maxPoints) return;
    var res = null;
    try { res = SB.applyBomb(target.state, x, y); } catch (e) { console.error('轰炸失败', e); res = { ok: false, error: (e && e.message) || String(e) }; }
    if (!res || !res.ok) { toast((res && res.error) || '投弹失败'); return; }
    target.points.push({ x: x, y: y });
    refreshOverlayState(target.state);
    var left = target.maxPoints - target.points.length;
    var bv = battleView(), fb = !!(ST.overlay && ST.overlay.fallback);
    if (left > 0) {
      var hint = bomberTargetHint(target);
      if (fb) postToFrame({ type: 'battleview:set-target-hint', text: hint });
      else if (bv && bv.setTargetHint) { try { bv.setTargetHint(hint); } catch (e) {} }
      return;
    }
    var out = null;
    try { out = SB.finish(g, target.id, target.state); } catch (e) { console.error('轰炸结算失败', e); out = { ok: false, error: (e && e.message) || String(e) }; }
    if (!out || !out.ok) { toast((out && out.error) || '轰炸结算失败'); return; }
    var summary = out.summary || '轰炸完成';
    closeOverlay();
    toast(summary);
  }
  function startBombardBattle(bid) {
    var g = ST.game; if (!g) return;
    var b = g.battles.filter(function (x) { return x.id === bid; })[0];
    if (!b || !b.state) { toast('这场战斗已经结束。'); return; }
    var info = bombardInfo(g.playerSide);
    if (!info || info.remaining <= 0) { toast('本回合没有可用的轨道轰炸。'); return; }
    var regionName = g.regions[b.regionId] ? g.regions[b.regionId].name : '';
    openOverlay(b.state, {
      kind: 'tactical', title: '轨道轰炸 · ' + regionName, subtitle: '进行中的战斗 · 选择落点',
      battleId: b.id,
      target: { type: 'battle', id: b.id, state: b.state },
      banner: '',
      onBombard: null, bombardLabel: null
    });
  }
  function startBombardFormation(fid) {
    var g = ST.game; if (!g) return;
    var info = bombardInfo(g.playerSide);
    if (!info || info.remaining <= 0) { toast('本回合没有可用的轨道轰炸。'); return; }
    var f = SG.formationById(g, fid);
    if (!f || !f.alive || f.air || f.inBattle) { toast('只能轰炸未参战的地面部队。'); return; }
    if (!SG.scatterStateForFormation) { toast('轨道轰炸接口尚未就绪。'); return; }
    var sc = null;
    try { sc = SG.scatterStateForFormation(g, fid); } catch (e) { sc = null; }
    var scState = sc && (sc.state || sc);
    if (!scState || !scState.arenas) { toast('无法生成轰炸目标地图。'); return; }
    openOverlay(scState, {
      kind: 'tactical', title: '轨道轰炸 · ' + f.name, subtitle: '未参战部队 · 同格全部部队一起临时散布到整张战术地图（点落点）',
      formationId: fid,
      target: { type: 'formation', id: fid, state: scState },
      banner: '',
      onBombard: null, bombardLabel: null
    });
  }
  // v3.8：星陨之手——联合体用「舰骸标记」发动的轨道攻击（古早版本形式）
  function startStarfallBattle(bid) {
    var g = ST.game; if (!g) return;
    var b = g.battles.filter(function (x) { return x.id === bid; })[0];
    if (!b || !b.state) { toast('这场战斗已经结束。'); return; }
    var info = starfallInfo(g.playerSide);
    if (!info || info.remaining <= 0) { toast((info && info.reason) || '没有可用舰骸标记。'); return; }
    var regionName = g.regions[b.regionId] ? g.regions[b.regionId].name : '';
    openOverlay(b.state, {
      kind: 'tactical', title: '星陨之手 · ' + regionName, subtitle: '进行中的战斗 · 选择落点（40/24/12 · 半径 3 · 无差别）',
      battleId: b.id,
      target: { type: 'battle', id: b.id, state: b.state, mode: 'starfall' },
      banner: '',
      onBombard: null, bombardLabel: null
    });
  }
  function startStarfallFormation(fid) {
    var g = ST.game; if (!g) return;
    var info = starfallInfo(g.playerSide);
    if (!info || info.remaining <= 0) { toast((info && info.reason) || '没有可用舰骸标记。'); return; }
    var f = SG.formationById(g, fid);
    if (!f || !f.alive || f.air || f.inBattle) { toast('只能对未参战的地面部队使用星陨之手。'); return; }
    if (!SG.scatterStateForFormation) { toast('星陨之手接口尚未就绪。'); return; }
    var sc = null;
    try { sc = SG.scatterStateForFormation(g, fid); } catch (e) { sc = null; }
    var scState = sc && (sc.state || sc);
    if (!scState || !scState.arenas) { toast('无法生成目标地图。'); return; }
    openOverlay(scState, {
      kind: 'tactical', title: '星陨之手 · ' + f.name, subtitle: '未参战部队 · 同格全部部队一起临时散布（40/24/12 · 半径 3 · 无差别）',
      formationId: fid,
      target: { type: 'formation', id: fid, state: scState, mode: 'starfall' },
      banner: '',
      onBombard: null, bombardLabel: null
    });
  }
  function openBattle(battleId) {
    var g = ST.game; if (!g) return;
    var b = g.battles.filter(function (x) { return x.id === battleId; })[0];
    var r = g.battleResults.filter(function (x) { return x.battleId === battleId; })[0];
    var state = b ? b.state : (r && r.state);
    if (!state) { toast('这场战斗没有战术快照。'); return; }
    var regionName = g.regions[(b ? b.regionId : r.regionId)] ? g.regions[(b ? b.regionId : r.regionId)].name : '';
    var info = bombardInfo(g.playerSide);
    var canBomb = !!b && !b.state.winner && info && info.remaining > 0;
    openOverlay(state, {
      kind: 'tactical',
      title: '战术层 · ' + regionName,
      subtitle: b ? ('自动战术战斗 · 第 ' + b.rounds + ' / ' + b.maxRounds + ' 战术回合' + (b.pinned ? '（天使之羽钉住，继续战斗）' : '')) : ('战斗结束 · ' + r.rounds + ' 个战术回合'),
      battleId: battleId,
      banner: b ? '自动战术战斗（每战略回合推进 1 轮）· 可点选单位查看完整单位卡与战报' : '战斗结束 · 可回看战场',
      onBombard: canBomb ? function () { enterBombardTarget({ type: 'battle', id: battleId, state: state }); } : null,
      bombardLabel: canBomb ? ('轨道轰炸（剩 ' + info.remaining + ' 次）') : null
    });
  }
  function openOrbit() {
    var g = ST.game; if (!g || !g.orbit) { toast('轨道层未启用。'); return; }
    var o = g.orbit, state = o.state;
    openOverlay(state, {
      kind: 'orbit', title: '轨道层 · 北境上空',
      subtitle: '独立大舰队战场 · 第 ' + o.rounds + ' / ' + o.maxRounds + ' 轨道回合' + (o.winner ? ' · 已取得制轨权' : ''),
      battleId: null,
      banner: '自动舰队战斗（每战略回合推进 1 轮）· 可点选舰船查看完整信息与战报',
      onBombard: null, bombardLabel: null
    });
  }

  /* ============================== 编制 ============================== */
  function renderRoster() {
    var el = $('sg-roster'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var f = ST.selected ? SG.formationById(g, ST.selected) : null;
    if (!f) {
      el.innerHTML = '<h2>部队编制</h2><div class="sg-empty">点击地图上的部队，这里会显示它下辖的战术单位（按编制逐类列出，并显示每个单位的当前 HP/护盾）。</div>';
      return;
    }
    var units = strategicContent().units || {};
    var tids = Object.keys(f.roster || {}).filter(function (tid) { return (f.roster[tid] || 0) > 0; });
    var h = '<h2>部队编制 · ' + esc(f.name) + '</h2>';
    if (!tids.length) { h += '<div class="sg-empty">这支部队已经没有下辖单位。</div>'; el.innerHTML = h; return; }
    var instAll = Array.isArray(f.units) ? f.units : null;
    var totalHurt = 0, total = 0;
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
      // 每个实例的当前 HP/护盾
      var inst = instAll ? instAll.filter(function (x) { return recTid(x) === tid; }) : null;
      if (!inst || !inst.length) {
        inst = [];
        for (var i = 0; i < count; i++) inst.push({ tid: tid, hp: u.hp, maxHp: u.hp, shield: u.shield || 0, maxShield: u.shield || 0 });
      }
      var chips = inst.map(function (x) {
        total++;
        var hp = x.hp != null ? x.hp : (u.hp || 0), maxHp = x.maxHp != null ? x.maxHp : (u.hp || 0);
        var sh = x.shield || 0, maxSh = x.maxShield != null ? x.maxShield : (u.shield || 0);
        var hurt = hp < maxHp || (maxSh > 0 && sh < maxSh);
        if (hurt) totalHurt++;
        var ratio = (hp + sh) / Math.max(1, maxHp + maxSh);
        var cls = hurt ? (ratio < 0.35 ? ' crit' : ' hurt') : '';
        return '<span class="sg-hp-chip' + cls + '" title="HP ' + hp + '/' + maxHp + (maxSh ? ' · 护盾 ' + sh + '/' + maxSh : '') + '"><i></i>' + hp + '/' + maxHp + (maxSh ? ' 盾' + sh : '') + '</span>';
      }).join('');
      h += '<div class="unit-card side-' + esc(f.side) + ' sg-unit-card">' +
        '<div class="uc-top"><div class="uc-token">' + esc(token) + '</div><div class="uc-id">' +
        '<div class="uc-name-row"><h2>' + esc(name) + '</h2><span class="sg-count">×' + count + '</span></div>' +
        '<div class="uc-sub">' + esc(u.role || u.name || '单位') + '</div></div></div>' +
        (stats ? '<div class="stat-grid sg-roster-stats">' + stats + '</div>' : '') +
        '<div class="sg-hp-row">' + chips + '</div>' +
        (weapons ? '<div class="sg-roster-line"><b>武器</b>' + esc(weapons) + '</div>' : '') +
        (abilities ? '<div class="sg-roster-line"><b>技能</b>' + esc(abilities) + '</div>' : '') +
        '</div>';
    });
    if (totalHurt) h += '<div class="sg-hp-summary">共 <b>' + totalHurt + '</b> / ' + total + ' 个单位不满血（护盾会随战斗回充；未参战的受伤部队在回合结束自动治疗）。</div>';
    el.innerHTML = h;
  }

  /* ============================== 日志 / 总渲染 ============================== */
  function renderLog() {
    var el = $('sg-log'), g = ST.game;
    if (!el) return;
    if (!g) { el.innerHTML = ''; return; }
    var rows = g.log.slice(-90).map(function (e) { return '<div class="sg-log-line ' + esc(e.type || 'info') + '">' + esc(e.text) + '</div>'; }).join('');
    el.innerHTML = rows;
    el.scrollTop = el.scrollHeight;
    var c = $('sg-log-count'); if (c) c.textContent = '最近 ' + Math.min(90, g.log.length) + ' 条';
  }
  function centerMapOnOwn() {
    var g = ST.game; if (!g || ST.scrollInit) return;
    var wrap = $('sg-map-scroll'); if (!wrap) return;
    var geo = buildGeo();
    var own = g.formations.filter(function (f) { return f.alive && f.side === g.playerSide && f.region; });
    if (!own.length) own = g.formations.filter(function (f) { return f.alive && f.region; });
    var xs = 0, ys = 0, n = 0;
    own.forEach(function (f) { var gr = geo.regions[f.region]; if (gr) { xs += gr.centroid.x; ys += gr.centroid.y; n++; } });
    if (!n) return;
    // 等地图尺寸生效后再滚
    setTimeout(function () {
      var sx = xs / n / geo.mapW * wrap.scrollWidth, sy = ys / n / geo.mapH * wrap.scrollHeight;
      wrap.scrollLeft = Math.max(0, sx - wrap.clientWidth / 2);
      wrap.scrollTop = Math.max(0, sy - wrap.clientHeight / 2);
      ST.scrollInit = true;
    }, 20);
  }
  function renderAll() {
    var g = ST.game;
    if (!g) return;
    ST.reach = {};
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (!f || !f.alive) { ST.selected = null; ST.trainMode = null; }
      else if (f.side === g.playerSide) ST.reach = (ST.trainMode === f.id ? SG.trainReachable(g, f.id) : SG.reachable(g, f.id)) || {};
    }
    renderTop(); renderLayerBar(); renderMap(); renderSelected(); renderRoster(); renderBombard(); renderBattles(); renderOrbital(); renderLog();
    centerMapOnOwn();
    if (g.winner && !ST.overShown && !ST.animating) { ST.overShown = true; showVictory(); }
  }

  /* ============================== 交互 ============================== */
  function selectFormation(id) { ST.selected = id; ST.trainMode = null; renderAll(); }
  function clearSelection() { ST.selected = null; ST.trainMode = null; renderAll(); }
  // 当前选中的己方部队能否向该格下达行军指令（可多回合；ST.reach 只用于绿色“本回合可达”提示）。
  function canOrderSelectedTo(rid) {
    var g = ST.game; if (!g) return false;
    var f = ST.selected ? SG.formationById(g, ST.selected) : null;
    if (!f || !f.alive || f.side !== g.playerSide || f.acted) return false;
    if (f.inBattle && (!f.air || f.kind === 'bomber')) return false;
    if (rid === f.region) return false;
    if (ST.trainMode === f.id) return !!(ST.reach && ST.reach[rid]);
    if (f.mode === 'embarked') return !!(ST.reach && ST.reach[rid]);
    if (f.air) return !!g.regions[rid];
    if (!g.regions[rid] || g.regions[rid].terrain === 'water') return false;
    return true;
  }
  // “+N”列表：同格部队超过 3 支时，列出全部；点一支选中它。当前选中的部队能移动到该格时不会走这里，而是直接移动。
  function openStack(rid) {
    var g = ST.game; if (!g) return;
    var reg = g.regions[rid] || { name: rid, terrain: 'plains' };
    var units = g.formations.filter(function (f) { return f.alive && f.region === rid; });
    if (!units.length) return;
    units = units.filter(function (f) { return !f.air; }).concat(units.filter(function (f) { return f.air; }));
    var own = g.owner[rid];
    var h = '<div class="sg-kicker">地块驻军</div><h2>' + esc(reg.name) + ' · ' + units.length + ' 支部队</h2>' +
      '<div class="sg-stack-sub">' + esc((TERRAIN_LABEL[reg.terrain] || reg.terrain) + ' · ' + (own === 'concord' ? '黑棱控制' : own === 'apex' ? '高萌控制' : '未控制') + (reg.vp ? ' · ' + reg.vp + ' 战役点' : '') + (reg.airfield ? ' · 机场' : '') + (reg.port ? ' · 港口' : '')) + '</div>' +
      '<div class="sg-stack-list">';
    units.forEach(function (f) {
      var state = f.inBattle ? ' · 交战中' : (f.air ? (f.kind === 'angel' ? ' · 单独行动' : (f.grounded ? ' · 停在机场' : ' · 滞空 ' + f.loiter + '/' + f.maxLoiter)) : (f.mode === 'embarked' ? ' · 两栖船上' : ''));
      h += '<button type="button" class="sg-stack-item side-' + esc(f.side) + '" data-pick-unit="' + esc(f.id) + '">' +
        '<span><span class="si-name">' + esc(f.name) + '</span><span class="si-sub">' + esc((KIND_LABEL[f.kind] || f.kind) + ' · ' + (SG.describe(g, f) || '无') + ' · ' + rosterTotal(f) + ' 个单位' + state) + '</span></span>' +
        '<span class="si-side ' + esc(f.side) + '">' + esc(sideShort(f.side)) + ' · 选中</span></button>';
    });
    h += '</div><div class="sg-muted" style="margin-top:10px">先点一支部队选中它；选中己方部队后，点地图任意格（地块空白/顶部标签区）设行军终点；点棋子只用于选择/切换部队，不会把先选部队派过去。每回合按速度沿最短路前进，多回合自动继续。</div>';
    h += '<div class="sg-actions"><button type="button" class="sg-btn" data-close="1">关闭</button></div>';
    var modal = $('sg-modal'); modal.hidden = false;
    modal.innerHTML = '<div class="sg-modal-card sg-stack-card">' + h + '</div>';
  }
  function onRegionClick(rid) {
    var g = ST.game; if (!g || g.winner) return;
    if (ST.selected) {
      var f = SG.formationById(g, ST.selected);
      if (!f) { ST.selected = null; renderAll(); return; }
      if (f.side !== g.playerSide) { toast('你只能指挥己方部队。'); return; }
      if (ST.trainMode === f.id) {
        var tr = SG.trainReachable(g, f.id);
        if (!tr[rid]) { toast('这站不在完整铁路线上。'); return; }
        var poT = SG.planOrder(g, f.id, rid, { mode: 'train' });
        if (poT && poT.ok) {
          var tbT = g.battles.some(function (b) { return b.regionId === rid; });
          toast(f.name + ' 已设乘火车终点：' + g.regions[rid].name + (tbT ? '（该地正在战斗：到达后作为陆军支援加入）。' : '（与对方同时结算）。'));
          ST.trainMode = null; renderAll();
        }
        else toast((poT && poT.error) || '无法乘火车。');
        return;
      }
      var res = SG.planOrder(g, f.id, rid);
      if (res && res.ok) {
        var bravo = g.battles.some(function (b) { return b.regionId === rid; });
        if (res.cancel) toast(f.name + ' 已取消行军指令。');
        else toast(f.name + ' 已设行军终点：' + g.regions[rid].name + (f.air ? '（本回合飞抵）' : (bravo ? '（该地正在战斗：到达后作为陆军支援加入）' : '（按速度沿最短路行军，可多回合）')));
        ST.trainMode = null; renderAll();
      } else toast((res && res.error) || '无法下达行军指令。');
      return;
    }
    var units = g.formations.filter(function (x) { return x.alive && x.region === rid; });
    if (!units.length) return;
    var own = units.filter(function (x) { return x.side === g.playerSide; });
    selectFormation((own[0] || units[0]).id);
  }
  function onEmbark(wid) {
    var g = ST.game; if (!g || g.winner) return;
    var f = SG.formationById(g, ST.selected); if (!f) return;
    var r = SG.embark(g, f.id, wid);
    if (r && r.ok) { toast(f.name + ' 已登船。'); renderAll(); }
    else toast((r && r.error) || '不能登船。');
  }
  function onTrain() {
    var g = ST.game, f = g && SG.formationById(g, ST.selected); if (!f) return;
    ST.trainMode = ST.trainMode === f.id ? null : f.id; renderAll();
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
  function prefersReducedMotion() {
    try { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  // 移动阶段：把本回合真正移动过的部队棋子从旧格沿路径平移到新格；动画结束后再整体重绘最终局面。
  function playMoveAnimation(anim, done) {
    var g = ST.game, map = $('sg-map');
    if (!g || !map || !GEO || !anim || !anim.length) { done(); return; }
    var nowFn = function () { return (global.performance && global.performance.now) ? global.performance.now() : Date.now(); };
    var raf = global.requestAnimationFrame ? function (cb) { return global.requestAnimationFrame(cb); } : function (cb) { return setTimeout(cb, 16); };
    var layer = document.createElement('div');
    layer.className = 'sg-move-anim-layer';
    var items = [];
    anim.forEach(function (a, idx) {
      var pts = [];
      (a.path || []).forEach(function (rid) {
        var gr = GEO.regions[rid];
        if (gr && gr.centroid) pts.push({ x: gr.centroid.x, y: gr.centroid.y + Math.max(20, GEO.R * 0.68) });
      });
      if (pts.length < 2) return;
      var f = SG.formationById(g, a.id);
      var tok = document.createElement('div');
      tok.className = 'sg-move-token side-' + esc(a.side) + (a.air ? ' air' : '');
      tok.textContent = f ? shortName(f) : (a.name || a.id);
      tok.style.zIndex = String(10 + idx);
      tok.style.left = (pts[0].x / GEO.mapW * 100).toFixed(2) + '%';
      tok.style.top = (pts[0].y / GEO.mapH * 100).toFixed(2) + '%';
      layer.appendChild(tok);
      // v3.5：平移放慢（约 1.5–3.2 秒；路程越长越慢），让“从哪走到哪”看得清。
      items.push({ el: tok, pts: pts, delay: Math.min(idx * 32, 260), dur: Math.max(1500, Math.min(3200, 1000 + (pts.length - 1) * 360)) });
    });
    if (!items.length) { done(); return; }
    // 先把旧位置上的棋子藏起来（避免“旧棋子 + 移动棋子”同屏），选中高亮也清掉。
    anim.forEach(function (a) {
      try {
        var old = map.querySelectorAll('[data-unit="' + a.id + '"]');
        Array.prototype.forEach.call(old, function (el) { el.style.visibility = 'hidden'; });
      } catch (e) {}
    });
    var sel = map.querySelectorAll('.sg-unit.selected');
    Array.prototype.forEach.call(sel, function (el) { el.classList.remove('selected'); });
    map.appendChild(layer);
    var t0 = nowFn();
    function frame() {
      var elapsed = nowFn() - t0, allDone = true;
      items.forEach(function (it) {
        var p = (elapsed - it.delay) / it.dur;
        if (p < 0) p = 0;
        if (p > 1) p = 1;
        if (p < 1) allDone = false;
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        var seg = e * (it.pts.length - 1), i = Math.floor(seg);
        if (i >= it.pts.length - 1) i = it.pts.length - 2;
        var q = seg - i;
        var x = it.pts[i].x + (it.pts[i + 1].x - it.pts[i].x) * q;
        var y = it.pts[i].y + (it.pts[i + 1].y - it.pts[i].y) * q;
        it.el.style.left = (x / GEO.mapW * 100).toFixed(2) + '%';
        it.el.style.top = (y / GEO.mapH * 100).toFixed(2) + '%';
      });
      if (!allDone) raf(frame);
      else global.setTimeout(function () {
        if (layer.parentNode) layer.parentNode.removeChild(layer);
        done();
      }, 90);
    }
    raf(frame);
  }
  // 双剑图标（两把独立剑；CSS 分别做“抬起变大 → 相交并快速缩回”）
  function swordSvg(cls) {
    return '<svg class="sg-sword ' + cls + '" viewBox="0 0 20 64" aria-hidden="true">' +
      '<path d="M10 1 L14.5 10 L13.2 38 L6.8 38 L5.5 10 Z" fill="#eaf3ff" stroke="#0b1626" stroke-width="1.1" stroke-linejoin="round"/>' +
      '<path d="M10 4 L11.8 11 L11.1 35 L8.9 35 L8.2 11 Z" fill="rgba(255,255,255,.35)"/>' +
      '<rect x="3.4" y="38" width="13.2" height="3.4" rx="1.3" fill="#f6c453" stroke="#0b1626" stroke-width=".8"/>' +
      '<rect x="8.6" y="41.2" width="2.8" height="14" rx="1" fill="#8a5a2b" stroke="#0b1626" stroke-width="0.8"/>' +
      '<circle cx="10" cy="57" r="2.6" fill="#f6c453" stroke="#0b1626" stroke-width=".8"/>' +
      '</svg>';
  }
  // 双剑动画的格子如果不在当前视野里，先把地图滚过去（不改变缩放/布局）。
  function ensureRegionVisible(rid) {
    var wrap = $('sg-map-scroll'), map = $('sg-map');
    if (!wrap || !map || !GEO) return;
    var gr = GEO.regions[rid]; if (!gr || !gr.centroid) return;
    var mr = map.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    if (!mr.width || !mr.height) return;
    var px = mr.left + gr.centroid.x / GEO.mapW * mr.width;
    var py = mr.top + gr.centroid.y / GEO.mapH * mr.height;
    var margin = 80;
    if (px < wr.left + margin || px > wr.right - margin || py < wr.top + margin || py > wr.bottom - margin) {
      wrap.scrollLeft += px - (wr.left + wr.width / 2);
      wrap.scrollTop += py - (wr.top + wr.height / 2);
    }
  }
  // 打起来的格子逐个播放：高亮该格 → 两把剑抬起变大 → 相交并快速缩回 → 下一个。
  function playBattleAnimations(regions, done) {
    var g = ST.game, map = $('sg-map');
    if (!g || !map || !GEO || !regions || !regions.length) { done(); return; }
    var layer = document.createElement('div');
    layer.className = 'sg-battle-anim-layer';
    map.appendChild(layer);
    var idx = 0;
    function step() {
      if (idx >= regions.length) {
        if (layer.parentNode) layer.parentNode.removeChild(layer);
        done();
        return;
      }
      var rid = regions[idx++];
      var regEl = map.querySelector('.sg-territory[data-region="' + rid + '"]');
      var gr = GEO.regions[rid];
      if (!regEl || !gr || !gr.centroid) { step(); return; }
      ensureRegionVisible(rid);
      regEl.classList.add('sg-battle-flash');
      var wrap = document.createElement('div');
      wrap.className = 'sg-battle-swords';
      wrap.style.left = (gr.centroid.x / GEO.mapW * 100).toFixed(2) + '%';
      wrap.style.top = ((gr.centroid.y + 6) / GEO.mapH * 100).toFixed(2) + '%';
      wrap.innerHTML = swordSvg('sg-sword-l') + swordSvg('sg-sword-r');
      layer.appendChild(wrap);
      global.setTimeout(function () {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        regEl.classList.remove('sg-battle-flash');
        global.setTimeout(step, 90);
      }, 1060);
    }
    step();
  }
  function endTurn() {
    var g = ST.game; if (!g || g.winner || g.phase !== 'player' || ST.animating) return;
    var btn = $('sg-end-turn'); if (btn) btn.disabled = true;
    ST.selected = null; ST.trainMode = null;
    var r = SG.endTurn(g);
    var anim = Array.isArray(g.moveAnim) ? g.moveAnim.slice() : [];
    var battles = Array.isArray(g.battleAnim) ? g.battleAnim.slice() : [];
    g.moveAnim = []; g.battleAnim = [];
    var finish = function () {
      ST.animating = false;
      renderAll();
      if (r && r.winner) toast('战役结束：' + sideName(r.winner) + ' 获胜。');
    };
    var startBattle = function (alreadyRendered) {
      if (battles.length && !prefersReducedMotion()) {
        ST.animating = true;
        // 先重绘最终局面（棋子到位、战斗卡出现），再叠双剑/高亮动画；胜利弹窗延后到动画结束。
        if (!alreadyRendered) renderAll();
        playBattleAnimations(battles, finish);
      } else finish();
    };
    if (anim.length && !prefersReducedMotion()) {
      ST.animating = true;
      playMoveAnimation(anim, function () {
        renderAll();               // 平移结束：先落定最终局面，再播战斗动画
        startBattle(true);
      });
    } else startBattle(false);
  }
  function onLayer(layer) {
    var g = ST.game; if (!g) return;
    if (layer === 'strategy') return;
    if (layer === 'orbit') { openOrbit(); return; }
    if (layer === 'tactical') {
      if (g.battles.length) openBattle(g.battles[g.battles.length - 1].id);
      else if (g.battleResults.length) openBattle(g.battleResults[g.battleResults.length - 1].battleId);
      else toast('当前没有战术战斗。');
    }
  }

  /* ============================== 开局 / 结束弹窗 ============================== */
  function showStart() {
    var modal = $('sg-modal');
    modal.hidden = false;
    var meta = (global.STRATEGIC_MAP && global.STRATEGIC_MAP.map) || {};
    var cols = meta.cols || 30, rows = meta.rows || 18;
    modal.innerHTML = '<div class="sg-modal-card">' +
      '<div class="sg-kicker">战略模式 · 北境省</div>' +
      '<h2>选择你指挥的阵营</h2>' +
      '<p>战区图上是部队，不是战术层单位。你负责调兵、占点、两栖、空军与天使的投入；两支部队在同一区域相遇后，进入由双方 AI 自动进行的战术战斗，每个战略回合推进 2 个战术回合，最多 4 个战术回合，残部回到战区图；陆军也可以开进正在战斗的格子作为支援加入。战术层、轨道层都使用完整的三线联动战斗界面，可点上方标签切换。</p>' +
      '<div class="sg-side-pick">' +
        '<button type="button" class="sg-pick concord" data-start="concord"><b>黑棱帝国</b><small>机械化营走公路/铁路机动抢地形；步兵营靠数量围剿森林/城市；战斗机与轰炸机支援全图；轨道舰队与高萌争夺制轨权，并可用轨道轰炸覆盖战场。</small></button>' +
        '<button type="button" class="sg-pick apex" data-start="apex"><b>高萌联合体</b><small>天使之羽作为陆战尖刀（飞到敌机场会直接开打）；合成人小队卡节点，工程师会自动抢修最危险的单位；机器人兵团拖延分割；她们在森林、丘陵与城市更灵活。</small></button>' +
      '</div>' +
      '<h3>本版要点</h3><ul>' +
        '<li>' + cols + '×' + rows + ' 北境省大沙盘：平原、森林、山地、丘陵、沼泽、雪原、城市、江河湖海；公路、铁路、桥梁、浅河、两栖。</li>' +
        '<li>铁路线更密：帝国地面部队在车站可一回合乘火车直达任意连通车站；高萌可破坏铁路，帝国铁道工兵可修复。</li>' +
        '<li><b>战术层 / 轨道层</b>：点地图上方的“战术层/轨道层”标签，进入与三线联动相同的成熟战场界面（完整单位卡、单位编成、日志、缩放；可点选单位查看）。</li>' +
        '<li><b>轨道轰炸</b>：按太空中还存活的轨道轰炸武器计算每回合次数；可在战术层地图选落点，轰炸进行中的战斗，或把未参战的地面部队临时散布到整张战术地图后选择目标。无差别，敌我皆伤。</li>' +
        '<li><b>星陨之手（联合体）</b>：轨道层战舰被毁时，4 格内的天使之羽获得 1 枚舰骸标记；太空中的天使靠近原地残骸（占格距离 ≤1）也能拿 1 枚（同一残骸不重复）。联合体可在“轨道轰炸”面板用标记发动星陨之手（40/24/12，半径 3，无差别，生成舰骸；不占轨道轰炸次数，不需要制轨权）。敌我战舰与炮船被毁都产标记，标记随天使阵亡失效。</li>' +
        '<li><b>战损持久 + 自动治疗</b>：单位 HP/护盾跨战斗保留；本回合没有参战、且部队里有治疗单位的，回合结束自动治疗健康最差的单位，直到治疗单位 AP 用尽或全满。</li>' +
        '<li><b>空军规则</b>：空军飞入敌所在区域会开战；机场被占领时敌方停场飞机会被摧毁，不再出现“敌机停在敌机场却平安无事”。</li>' +
        '<li><b>天使之羽 · 钉住与生存</b>：战略模式中天使之羽使用加强后的 45/90/5/75（HP/盾/甲/闪，每回合回盾 25），并可在轨道层使用；只要她仍存活且敌方还有残部，战斗不会因 4 回合上限结束（会继续钉住），她不会撤退、不能主动飞离战斗；想撤出的敌方陆军也会被她钉住。太空战中的天使之羽会用标记发动星陨之手，且更优先自保。</li>' +
        '<li><b>陆军撤出战斗</b>：选中己方在战斗中的陆军，点“撤出战斗”；下令当回合不能再行动；敌方再行动一回合（本回合战斗结算）后，沿来路退到战场相邻一格（安全相邻格优先），退出战斗；若敌方天使之羽在钉住战场则无法撤出。</li>' +
        '<li>轨道层（v3.9 深空烈度）：北境上空独立大舰队战，52×32、32 艘舰/机（16:16）、5 个据点（引力井/星港船坞/深空中继/远星船坞/北境信标）、最多 10 回合；与地面同回合并行。胜方取得制轨权，每回合 +1 战役点。VP 制胜：高萌（劣势方）必须 VP 领先黑棱至少 3 分才算胜，否则黑棱胜（含 VP 相同）；全歼敌舰的淘汰胜保留。太空中的天使之羽使用 45/90/5/75 战略版数值，更优先自保，并可靠近原地残骸拿舰骸标记。</li>' +
      '</ul>' +
      '<p style="color:var(--gold);font-size:11px">战役目标：控制城市/机场/港口等关键区域，每回合结算战役点；先到 ' + (DATA.vpToWin || 40) + ' 分，或 ' + (DATA.maxRounds || 16) + ' 回合后领先者胜。地图共 ' + (DATA.regions || []).length + ' 个战区格、' + (DATA.formations || []).length + ' 支部队。</p>' +
      '</div>';
  }
  function startGame(side) {
    ST.game = SG.newGame({ playerSide: side, seed: ((Date.now() & 0xffffffff) ^ (Math.random() * 0xffffffff)) >>> 0 || 1 });
    ST.selected = null; ST.trainMode = null; ST.reach = {}; ST.overShown = false; ST.scrollInit = false;
    $('sg-modal').hidden = true;
    renderAll();
    // 后台预热战斗界面（不阻塞地图）；如果已经载入过则不会重复。
    setTimeout(preloadBattleView, 1200);
  }
  function showVictory() {
    var g = ST.game; if (!g || !g.winner) return;
    var modal = $('sg-modal'); modal.hidden = false;
    var title = g.winner === 'draw' ? '平局' : sideName(g.winner) + ' 获胜';
    modal.innerHTML = '<div class="sg-modal-card"><div class="sg-kicker">战役结束</div><h2>' + esc(title) + '</h2>' +
      '<p>最终战役点：黑棱帝国 <b style="color:var(--concord)">' + g.vp.concord + '</b> : <b style="color:var(--apex)">' + g.vp.apex + '</b> 高萌联合体。' + esc(g.endReason || '') + '</p>' +
      '<p>战役用时 ' + g.round + ' 个战略回合；进行过 ' + g.battleResults.length + ' 场战术层战斗。</p>' +
      '<div class="sg-actions"><button type="button" class="sg-btn sg-btn-primary" data-again="1">再来一局</button><button type="button" class="sg-btn" data-close="1">关闭</button><a class="sg-btn sg-btn-ghost" href="index.html">返回主菜单</a></div></div>';
  }

  /* ============================== 绑定 ============================== */
  function bind() {
    global.addEventListener('message', onFrameMessage);
    document.addEventListener('click', function (e) {
      if (ST.animating) return; // 行军动画播放中：暂时不接受操作，避免旧 DOM/新状态错位
      var t = e.target;
      var layerBtn = t.closest('[data-layer]');
      if (layerBtn) { onLayer(layerBtn.getAttribute('data-layer')); return; }
      var again = t.closest('[data-again]');
      if (again) { showStart(); return; }
      var viewBattle = t.closest('[data-view-battle]');
      if (viewBattle) { openBattle(viewBattle.getAttribute('data-view-battle')); return; }
      var viewOrbit = t.closest('[data-view-orbit]');
      if (viewOrbit) { openOrbit(); return; }
      var bb = t.closest('[data-bombard-battle]');
      if (bb) { startBombardBattle(bb.getAttribute('data-bombard-battle')); return; }
      var bf = t.closest('[data-bombard-formation]');
      if (bf) { startBombardFormation(bf.getAttribute('data-bombard-formation')); return; }
      var sfb = t.closest('[data-starfall-battle]');
      if (sfb) { startStarfallBattle(sfb.getAttribute('data-starfall-battle')); return; }
      var sff = t.closest('[data-starfall-formation]');
      if (sff) { startStarfallFormation(sff.getAttribute('data-starfall-formation')); return; }
      var bstrike = t.closest('[data-bomber-strike]');
      if (bstrike) { startBomberStrike(bstrike.getAttribute('data-bomber-strike')); return; }
      var deselectBtn = t.closest('[data-deselect]');
      if (deselectBtn) { clearSelection(); return; }
      var cancelOrd = t.closest('[data-cancel-order]');
      if (cancelOrd) {
        var cof = ST.game ? SG.formationById(ST.game, cancelOrd.getAttribute('data-cancel-order')) : null;
        if (cof) { SG.cancelOrder(ST.game, cof.id); ST.trainMode = null; toast(cof.name + ' 已取消行军指令。'); renderAll(); }
        return;
      }
      var wdBtn = t.closest('[data-withdraw]');
      if (wdBtn) {
        var wr = SG.orderWithdraw(ST.game, wdBtn.getAttribute('data-withdraw'));
        if (wr && wr.ok) { toast(wr.battleName + '：已下令撤出战斗，敌方再行动一回合后沿来路退至 ' + wr.toName + '；本回合不能再行动。'); renderAll(); }
        else toast((wr && wr.error) || '无法下令撤出战斗。');
        return;
      }
      var trainBtn = t.closest('[data-train]');
      if (trainBtn) { onTrain(); return; }
      var sabBtn = t.closest('[data-sabotage]');
      if (sabBtn) { onSabotage(sabBtn.getAttribute('data-sabotage')); return; }
      var repBtn = t.closest('[data-repair]');
      if (repBtn) { onRepair(repBtn.getAttribute('data-repair')); return; }
      var pickUnit = t.closest('[data-pick-unit]');
      if (pickUnit) {
        var pm = $('sg-modal'); if (pm) pm.hidden = true;
        selectFormation(pickUnit.getAttribute('data-pick-unit'));
        return;
      }
      var close = t.closest('[data-close]');
      if (close) {
        var m = $('sg-modal');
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
      var stack = t.closest('[data-stack]');
      if (stack) {
        e.stopPropagation();
        // “+N”只负责展开驻军列表，不再把已选部队派过去；要移动请点地块空白/顶部标签区。
        openStack(stack.getAttribute('data-stack'));
        return;
      }
      var unit = t.closest('[data-unit]');
      if (unit) {
        e.stopPropagation();
        var uidC = unit.getAttribute('data-unit');
        // 点棋子永远只做“选择/取消选择”：先选中的部队不会被派到别的棋子格。
        if (ST.selected === uidC) { clearSelection(); return; }
        selectFormation(uidC);
        return;
      }
      var reg = t.closest('[data-region]');
      if (reg) { onRegionClick(reg.getAttribute('data-region')); return; }
    });
    document.addEventListener('keydown', function (e) {
      if (ST.animating) return;
      if (e.key === 'Escape') {
        if (ST.overlay) { closeOverlay(); return; }
        var m = $('sg-modal');
        if (!ST.game) { startGame('concord'); return; }
        if (m && !m.hidden) { m.hidden = true; return; }
        if (ST.selected) { clearSelection(); return; }
      }
    });
    if (ST.game) { ST.overShown = false; renderAll(); } else { showStart(); }
  }
  ST.init = function () {
    bind();
    var q; try { q = new URLSearchParams(global.location.search || ''); } catch (e) { q = null; }
    var side = q && q.get('side');
    if (side === 'apex' || side === 'concord') startGame(side);
  };
  ST.renderAll = renderAll;
  ST.openBattle = openBattle;
  ST.openOrbit = openOrbit;
  ST.closeOverlay = closeOverlay;
  global.STr = ST;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { ST.init(); });
  else ST.init();
})(typeof window !== 'undefined' ? window : globalThis);
















