/* 星海推演 · 战略模式大地图数据（北境省 / 黑龙江地形蓝本）
 * 18×12 六角格；按真实东北/黑龙江山川与城市位置生成地形、道路、河流、机场、港口与战役点。
 * 这是离线生成的程序化地图：没有引用外部地图图片，也不改原想定/原单位。
 */
(function (global) {
  'use strict';

  var COLS = 18, ROWS = 12;
  var LON0 = 121.0, LON1 = 135.5, LAT0 = 43.0, LAT1 = 53.5;
  var W = Math.sqrt(3), H = 2;

  var SHAPE = [
    [121.3, 53.2], [122.2, 52.6], [123.2, 52.1], [124.6, 51.8], [125.6, 51.2], [126.6, 50.5],
    [127.6, 50.2], [128.4, 49.6], [129.0, 48.9], [130.0, 48.5], [131.0, 48.0], [132.0, 47.8],
    [133.0, 48.0], [134.5, 48.3], [134.8, 47.9], [134.0, 47.4], [133.4, 46.8], [133.0, 46.0],
    [132.5, 45.4], [132.0, 45.0], [131.2, 44.8], [130.2, 44.7], [129.2, 44.5], [128.2, 44.5],
    [127.2, 44.8], [126.2, 45.0], [125.2, 45.3], [124.2, 45.5], [123.2, 46.0], [122.2, 46.5],
    [121.6, 47.0], [120.9, 48.0], [120.9, 49.0], [121.2, 50.0], [121.4, 51.0], [121.3, 52.0]
  ];

  // 真实城市/地标的大致经纬度；VP 只标在关键城市。
  var CITIES = [
    { id: 'harbin', name: '哈尔滨', lon: 126.64, lat: 45.75, vp: 4, airfield: true, port: true, owner: 'apex' },
    { id: 'qiqihar', name: '齐齐哈尔', lon: 123.92, lat: 47.35, vp: 3, airfield: true, port: true, owner: 'apex' },
    { id: 'daqing', name: '大庆', lon: 125.10, lat: 46.59, vp: 2, owner: 'apex' },
    { id: 'mudanjiang', name: '牡丹江', lon: 129.63, lat: 44.55, vp: 2, airfield: true, owner: 'concord' },
    { id: 'jiamusi', name: '佳木斯', lon: 130.36, lat: 46.80, vp: 2, airfield: true, port: true, owner: 'concord' },
    { id: 'heihe', name: '黑河', lon: 127.53, lat: 50.25, vp: 2, airfield: true, port: true, owner: null },
    { id: 'yichun', name: '伊春', lon: 128.90, lat: 47.73, vp: 1, airfield: true, owner: 'concord' },
    { id: 'suihua', name: '绥化', lon: 126.97, lat: 46.65, vp: 1, owner: 'concord' },
    { id: 'jixi', name: '鸡西', lon: 130.97, lat: 45.30, vp: 1, owner: 'concord' },
    { id: 'hegang', name: '鹤岗', lon: 130.30, lat: 47.60, vp: 1, owner: null },
    { id: 'shuangyashan', name: '双鸭山', lon: 131.16, lat: 46.65, vp: 1, owner: null },
    { id: 'qitaihe', name: '七台河', lon: 131.00, lat: 45.77, vp: 1, owner: null }
  ];

  var LAKES = [
    { name: '兴凯湖', lon: 132.35, lat: 45.25 },
    { name: '镜泊湖', lon: 128.95, lat: 44.05 },
    { name: '五大连池', lon: 126.05, lat: 48.65 }
  ];

  function lonOf(col) { return LON0 + (col + 0.5) / COLS * (LON1 - LON0); }
  function latOf(row) { return LAT1 - (row + 0.5) / ROWS * (LAT1 - LAT0); }
  function colOf(lon) { return Math.max(0, Math.min(COLS - 1, Math.floor((lon - LON0) / (LON1 - LON0) * COLS))); }
  function rowOf(lat) { return Math.max(0, Math.min(ROWS - 1, Math.floor((LAT1 - lat) / (LAT1 - LAT0) * ROWS))); }
  function inShape(lon, lat) {
    var inside = false;
    for (var i = 0, j = SHAPE.length - 1; i < SHAPE.length; j = i++) {
      var xi = SHAPE[i][0], yi = SHAPE[i][1], xj = SHAPE[j][0], yj = SHAPE[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function cityAt(col, row) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].col === col && CITIES[i].row === row) return CITIES[i];
    return null;
  }
  function lakeAt(col, row) {
    for (var i = 0; i < LAKES.length; i++) if (LAKES[i].col === col && LAKES[i].row === row) return LAKES[i];
    return null;
  }
  function zoneOf(lon, lat) {
    if (lon < 125.5 && lat > 49.5) return '大兴安岭';
    if (lon >= 127.0 && lon < 130.2 && lat > 48.0 && lat < 50.6) return '小兴安岭';
    if (lon > 128.4 && lat < 46.2) return '张广才岭';
    if (lon > 130.5) return '三江平原';
    if (lat > 48.0) return '黑龙江畔';
    return '松嫩平原';
  }
  function terrainOf(lon, lat) {
    if (lon < 125.5 && lat > 49.5) return 'mountain';
    if (lon >= 127.0 && lon < 130.2 && lat > 48.0 && lat < 50.6) return 'mountain';
    if (lon > 128.4 && lat < 46.2) return 'mountain';
    if (lat > 48.0 || lon > 130.5) return 'forest';
    return 'plains';
  }
  function idOf(col, row) { return 'h' + col + '_' + row; }
  function edgeKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

  // 先把城市/湖泊映射到六角格。
  CITIES.forEach(function (c) { c.col = colOf(c.lon); c.row = rowOf(c.lat); });
  LAKES.forEach(function (l) { l.col = colOf(l.lon); l.row = rowOf(l.lat); });

  // 生成省份轮廓内的所有格子（城市格强制保留）。
  var cells = {}, cellList = [];
  for (var y = 0; y < ROWS; y++) {
    for (var x = 0; x < COLS; x++) {
      var lon = lonOf(x), lat = latOf(y);
      var city = cityAt(x, y);
      var lakeHere = lakeAt(x, y);
      // 18×12 全部保留为战区格：网格更密，城市/河流/铁路都落在格子上。
      // 省域轮廓仍记录在 map.shape 里，供底图/说明使用。
      var c = { id: idOf(x, y), x: x, y: y, lon: lon, lat: lat, name: (zoneOf(lon, lat) + '·' + x + ',' + y), terrain: terrainOf(lon, lat), vp: 0, owner: null };
      if (city) {
        c.name = city.name; c.terrain = 'city'; c.vp = city.vp; c.owner = city.owner;
        c.city = city.id; c.airfield = !!city.airfield; c.port = !!city.port;
      }
      var lake = lakeAt(x, y);
      if (lake) { c.name = lake.name; c.terrain = 'water'; c.lake = lake.name; }
      cells[c.id] = c; cellList.push(c);
    }
  }

  // 六角邻接（odd-r 偏移；与 UI 的六角排布一致）。
  var edges = [];
  function edgeOf(a, b) {
    for (var i = 0; i < edges.length; i++) if (edges[i].a === a && edges[i].b === b) return edges[i];
    return null;
  }
  function addEdge(a, b, type) {
    if (!cells[a] || !cells[b]) return;
    if (a > b) { var t = a; a = b; b = t; }
    var e = edgeOf(a, b);
    if (e) { e.type = type; return e; }
    e = { a: a, b: b, type: type || 'plain' };
    edges.push(e);
    return e;
  }
  cellList.forEach(function (c) {
    var odd = c.y & 1;
    var offs = odd ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]] : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    offs.forEach(function (o) {
      var n = cells[idOf(c.x + o[0], c.y + o[1])];
      if (n && c.id < n.id) addEdge(c.id, n.id, 'plain');
    });
  });

  // 主要河流：沿真实城市/地理走向取格链，格链上的边是水线/浅滩；公路跨河时改成桥。
  var RIVERS = [
    { name: '松花江', cells: [[7, 8], [8, 8], [8, 7], [9, 7], [10, 7], [11, 7], [11, 6], [12, 7], [13, 7], [14, 7], [15, 7]] },
    { name: '嫩江', cells: [[8, 4], [7, 4], [7, 5], [6, 5], [5, 6], [4, 6], [3, 6]] },
    { name: '牡丹江', cells: [[11, 9], [10, 8], [10, 7]] },
    { name: '黑龙江', cells: [[8, 1], [9, 1], [10, 1], [11, 1], [12, 1], [13, 1], [14, 2], [15, 2], [16, 3], [16, 4]] },
    { name: '乌苏里江', cells: [[16, 4], [16, 5], [15, 6], [15, 7], [15, 8], [14, 9]] }
  ];
  var riverEdges = {};
  RIVERS.forEach(function (r, ri) {
    for (var i = 0; i < r.cells.length - 1; i++) {
      var a = idOf(r.cells[i][0], r.cells[i][1]), b = idOf(r.cells[i + 1][0], r.cells[i + 1][1]);
      if (!cells[a] || !cells[b]) continue;
      var e = addEdge(a, b, (i % 4 === 2) ? 'shallow' : 'water');
      if (e) { e.river = r.name; if (i % 4 === 2) riverEdges[edgeKey(a, b)] = 'shallow'; }
    }
  });

  // A*：城市间修路；A* 可跨河（成桥），不穿水体格。
  function neighbors(id) {
    var c = cells[id]; if (!c) return [];
    var odd = c.y & 1;
    var offs = odd ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]] : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    var out = [];
    offs.forEach(function (o) { var n = cells[idOf(c.x + o[0], c.y + o[1])]; if (n) out.push(n.id); });
    return out;
  }
  function stepCost(id, e) {
    var to = cells[id];
    if (!to || to.terrain === 'water') return 1e9;
    if (e.type === 'water') return 30;
    if (e.type === 'shallow') return 18;
    return to.terrain === 'mountain' ? 5 : (to.terrain === 'forest' ? 3 : 1);
  }
  function findPath(start, goal) {
    var open = [start], g = {}, came = {}, f = {};
    g[start] = 0; f[start] = 0;
    while (open.length) {
      open.sort(function (a, b) { return f[a] - f[b]; });
      var cur = open.shift();
      if (cur === goal) break;
      neighbors(cur).forEach(function (nb) {
        var e = edges.filter(function (x) { return (x.a === cur && x.b === nb) || (x.a === nb && x.b === cur); })[0];
        if (!e) return;
        var cost = stepCost(nb, e);
        if (!isFinite(cost) || cost >= 1e8) return;
        // 不能穿过城市格，除非是终点（让道路绕开别的城市中心）
        if (nb !== goal && cells[nb].city) return;
        var ng = g[cur] + cost;
        if (g[nb] == null || ng < g[nb]) { g[nb] = ng; came[nb] = cur; f[nb] = ng + Math.abs(cells[nb].x - cells[goal].x) + Math.abs(cells[nb].y - cells[goal].y); if (open.indexOf(nb) < 0) open.push(nb); }
      });
    }
    if (came[goal] == null && start !== goal) return null;
    var path = [goal], p = goal;
    while (p !== start) { p = came[p]; if (p == null) return null; path.unshift(p); }
    return path;
  }
  var ROAD_PAIRS = [
    ['harbin', 'daqing'], ['daqing', 'qiqihar'], ['harbin', 'suihua'], ['suihua', 'yichun'], ['harbin', 'mudanjiang'],
    ['harbin', 'jiamusi'], ['jiamusi', 'shuangyashan'], ['shuangyashan', 'qitaihe'], ['qitaihe', 'jixi'], ['jixi', 'mudanjiang'],
    ['jiamusi', 'hegang'], ['hegang', 'yichun'], ['yichun', 'heihe'], ['qiqihar', 'heihe'], ['suihua', 'heihe']
  ];
  var roadEdges = {};
  ROAD_PAIRS.forEach(function (pair) {
    var ca = CITIES.filter(function (c) { return c.id === pair[0]; })[0];
    var cb = CITIES.filter(function (c) { return c.id === pair[1]; })[0];
    if (!ca || !cb) return;
    var a = idOf(ca.col, ca.row), b = idOf(cb.col, cb.row);
    var path = findPath(a, b);
    if (!path) return;
    for (var i = 0; i < path.length - 1; i++) {
      var e = edgeOf(path[i], path[i + 1]) || edgeOf(path[i + 1], path[i]);
      if (!e) continue;
      e.road = true;
      if (e.type === 'water' || e.type === 'shallow') { e.type = 'bridge'; e.river = e.river || '桥'; }
      else e.type = 'road';
      roadEdges[edgeKey(e.a, e.b)] = e.type;
    }
  });

  // 城市旁的跨河点作为桥（哈尔滨跨松花江等）；其余河段保持水线/浅滩。
  edges.forEach(function (e) {
    if ((e.type === 'water' || e.type === 'shallow') && (cells[e.a].city || cells[e.b].city)) {
      e.type = 'bridge'; e.bridge = true;
    }
  });

  // 铁路网：在城市间沿真实铁路走向取格链；与公路并存，铁路单独记录，不代替公路。
  var RAIL_PAIRS = [
    ['harbin', 'daqing'], ['daqing', 'qiqihar'], ['harbin', 'suihua'], ['suihua', 'yichun'], ['harbin', 'mudanjiang'],
    ['harbin', 'jiamusi'], ['jiamusi', 'shuangyashan'], ['shuangyashan', 'qitaihe'], ['qitaihe', 'jixi'], ['jixi', 'mudanjiang'],
    ['jiamusi', 'hegang'], ['hegang', 'yichun'], ['yichun', 'heihe'], ['qiqihar', 'heihe']
  ];
  var railMap = {};
  RAIL_PAIRS.forEach(function (pair) {
    var ca = CITIES.filter(function (c) { return c.id === pair[0]; })[0];
    var cb = CITIES.filter(function (c) { return c.id === pair[1]; })[0];
    if (!ca || !cb) return;
    var path = findPath(idOf(ca.col, ca.row), idOf(cb.col, cb.row));
    if (!path) return;
    for (var i = 0; i < path.length - 1; i++) {
      var e = edgeOf(path[i], path[i + 1]) || edgeOf(path[i + 1], path[i]);
      if (!e) continue;
      railMap[edgeKey(e.a, e.b)] = { a: e.a, b: e.b };
    }
  });
  var railEdges = Object.keys(railMap).map(function (k) { return railMap[k]; });
  var railStations = CITIES.map(function (c) { return idOf(c.col, c.row); });

  // 轻量校验：所有城市格都要在图上。
  var cities = CITIES.map(function (c) {
    return { id: c.id, name: c.name, x: c.col, y: c.row, cellId: idOf(c.col, c.row), vp: c.vp, owner: c.owner, airfield: !!c.airfield, port: !!c.port };
  });
  var zones = [
    { name: '大兴安岭', x: 4, y: 3 }, { name: '小兴安岭', x: 9, y: 3 }, { name: '松嫩平原', x: 5, y: 8 },
    { name: '三江平原', x: 14, y: 6 }, { name: '张广才岭', x: 11, y: 10 }, { name: '黑龙江', x: 11, y: 0 },
    { name: '松花江', x: 9, y: 8 }, { name: '嫩江', x: 5, y: 6 }, { name: '乌苏里江', x: 15, y: 6 }, { name: '牡丹江', x: 10, y: 9 }
  ];
  var map = { cols: COLS, rows: ROWS, lon0: LON0, lon1: LON1, lat0: LAT0, lat1: LAT1, shape: SHAPE, zones: zones };
  global.STRATEGIC_MAP = { map: map, cells: cellList, regions: cellList, edges: edges, cities: cities, cityCells: cities.reduce(function (o, c) { o[c.id] = c.cellId; return o; }, {}), rivers: RIVERS, lakes: LAKES, railEdges: railEdges, railStations: railStations };
})(typeof window !== 'undefined' ? window : globalThis);

