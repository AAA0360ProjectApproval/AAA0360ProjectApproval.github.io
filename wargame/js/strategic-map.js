/* 星海推演 · 战略模式大地图数据（北境省 / 黑龙江—东北亚地形蓝本，v2）
 * 30×18 六角格（全 540 格）：新增 hills 丘陵 / marsh 沼泽 / tundra 雪原，东南为鲸海。
 * 28 座城市按真实经纬度蓝本取格并拉开间距（任意两城不相邻）；公路/铁路程序化连通，湖泊与鲸海为 water 格。
 * 这是离线生成的程序化地图：没有引用外部地图图片，也不改原想定/原单位。
 */
(function (global) {
  'use strict';

  var COLS = 30, ROWS = 18;
  var LON0 = 116.0, LON1 = 136.0, LAT0 = 41.5, LAT1 = 54.0;

  // 全图参考轮廓（30×18 全部保留为战区格；shape 仅供底图/说明使用）。
  var SHAPE = [
    [116.0, 54.0], [136.0, 54.0], [136.0, 41.5], [116.0, 41.5]
  ];

  // 真实城市/地标的大致经纬度；为拉开间距对少数密集城市取相邻外侧格位（仍在本区域地理蓝本内）。
  var CITIES = [
    { id: 'harbin', name: '哈尔滨', lon: 126.333, lat: 46.014, vp: 4, airfield: true, port: true, owner: 'apex' },
    { id: 'qiqihar', name: '齐齐哈尔', lon: 123.667, lat: 47.403, vp: 3, airfield: true, port: true, owner: 'apex' },
    { id: 'daqing', name: '大庆', lon: 125.0, lat: 46.708, vp: 2, owner: 'apex' },
    { id: 'mudanjiang', name: '牡丹江', lon: 129.667, lat: 44.625, vp: 2, airfield: true, owner: 'concord' },
    { id: 'jiamusi', name: '佳木斯', lon: 130.333, lat: 46.708, vp: 2, airfield: true, port: true, owner: 'concord' },
    { id: 'heihe', name: '黑河', lon: 127.667, lat: 50.181, vp: 2, airfield: true, port: true, owner: null },
    { id: 'yichun', name: '伊春', lon: 129.0, lat: 47.403, vp: 1, airfield: true, owner: 'concord' },
    { id: 'suihua', name: '绥化', lon: 127.667, lat: 46.708, vp: 1, owner: 'concord' },
    { id: 'jixi', name: '鸡西', lon: 131.0, lat: 45.319, vp: 1, owner: 'concord' },
    { id: 'hegang', name: '鹤岗', lon: 131.0, lat: 48.097, vp: 1, owner: null },
    { id: 'shuangyashan', name: '双鸭山', lon: 131.667, lat: 46.708, vp: 1, owner: 'concord' },
    { id: 'qitaihe', name: '七台河', lon: 132.333, lat: 45.319, vp: 1, owner: 'concord' },
    { id: 'changchun', name: '长春', lon: 125.0, lat: 43.931, vp: 3, airfield: true, owner: 'apex' },
    { id: 'shenyang', name: '沈阳', lon: 123.667, lat: 41.847, vp: 3, airfield: true, owner: 'concord' },
    { id: 'siping', name: '四平', lon: 123.667, lat: 43.236, vp: 1, owner: null },
    { id: 'songyuan', name: '松原', lon: 125.0, lat: 45.319, vp: 1, owner: null },
    { id: 'baicheng', name: '白城', lon: 123.0, lat: 45.319, vp: 1, owner: null },
    { id: 'ulanhot', name: '乌兰浩特', lon: 121.667, lat: 46.014, vp: 1, owner: null },
    { id: 'tongliao', name: '通辽', lon: 122.333, lat: 43.931, vp: 1, owner: 'concord' },
    { id: 'chifeng', name: '赤峰', lon: 119.0, lat: 42.542, vp: 1, owner: 'concord' },
    { id: 'hailar', name: '海拉尔', lon: 119.667, lat: 49.486, vp: 1, owner: null },
    { id: 'manzhouli', name: '满洲里', lon: 117.667, lat: 49.486, vp: 1, owner: null },
    { id: 'yanji', name: '延吉', lon: 129.667, lat: 43.236, vp: 1, owner: null },
    { id: 'fuyuan', name: '抚远', lon: 134.333, lat: 48.097, vp: 1, port: true, owner: null },
    { id: 'tongjiang', name: '同江', lon: 133.0, lat: 47.403, vp: 1, port: true, owner: null },
    { id: 'khabarovsk', name: '伯力', lon: 135.0, lat: 49.486, vp: 1, airfield: true, port: true, owner: null },
    { id: 'vladivostok', name: '海参崴', lon: 132.333, lat: 43.236, vp: 1, airfield: true, port: true, owner: null },
    { id: 'hulin', name: '虎林', lon: 133.667, lat: 46.014, vp: 1, port: true, owner: null }
  ];

  var LAKES = [
    { name: '兴凯湖', lon: 132.9, lat: 45.1 },
    { name: '镜泊湖', lon: 128.95, lat: 44.05 },
    { name: '五大连池', lon: 126.05, lat: 48.65 },
    { name: '查干湖', lon: 124.3, lat: 45.2 }
  ];

  // 鲸海（东南海域）：只在东南角；海参崴为临海港口城市（城市格覆盖海格）。
  var SEA = { name: '鲸海' };
  function inSea(lon, lat) {
    if (lat < 45.0 && lon > 133.2) return true;
    if (lat < 43.5 && lon > 131.8) return true;
    return false;
  }

  function lonOf(col) { return LON0 + (col + 0.5) / COLS * (LON1 - LON0); }
  function latOf(row) { return LAT1 - (row + 0.5) / ROWS * (LAT1 - LAT0); }
  function colOf(lon) { return Math.max(0, Math.min(COLS - 1, Math.floor((lon - LON0) / (LON1 - LON0) * COLS))); }
  function rowOf(lat) { return Math.max(0, Math.min(ROWS - 1, Math.floor((LAT1 - lat) / (LAT1 - LAT0) * ROWS))); }
  function cityAt(col, row) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].col === col && CITIES[i].row === row) return CITIES[i];
    return null;
  }
  function lakeAt(col, row) {
    for (var i = 0; i < LAKES.length; i++) if (LAKES[i].col === col && LAKES[i].row === row) return LAKES[i];
    return null;
  }
  function zoneOf(lon, lat) {
    if (inSea(lon, lat)) return '鲸海';
    if (lon < 123.5 && lat > 48.5) return '大兴安岭';
    if (lon >= 126.5 && lon < 130.5 && lat > 47.8 && lat < 50.7) return '小兴安岭';
    if (lon >= 127.2 && lon < 131.2 && lat >= 42.9 && lat < 46.9) return '张广才岭';
    if (lon >= 131.0 && lon < 134.5 && lat >= 45.2 && lat < 47.8) return '完达山';
    if (lon >= 131.5 && lat >= 46.8 && lat < 49.2) return '三江平原';
    if (lon < 123.0 && lat >= 45.0 && lat < 48.5) return '呼伦贝尔高原';
    if (lat >= 50.3) return '黑龙江畔';
    return '松嫩平原';
  }
  function terrainOf(lon, lat) {
    if (inSea(lon, lat)) return 'water';
    var z = zoneOf(lon, lat);
    if (lat >= 52.2 && lon < 127.0) return 'tundra';
    if (z === '大兴安岭') return lat > 50.2 ? 'forest' : 'mountain';
    if (z === '小兴安岭') return lat > 49.2 ? 'hills' : 'forest';
    if (z === '张广才岭') return lat > 44.6 ? 'mountain' : 'forest';
    if (z === '完达山') return 'hills';
    if (z === '三江平原') return 'marsh';
    if (z === '呼伦贝尔高原') return lat > 49.0 ? 'tundra' : 'plains';
    if (z === '黑龙江畔') return 'forest';
    if (z === '松嫩平原') return (lat > 46.6 && lon < 126.3) ? 'marsh' : 'plains';
    return 'plains';
  }
  function idOf(col, row) { return 'h' + col + '_' + row; }
  function edgeKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

  // 先把城市/湖泊映射到六角格（城市格强制为陆地）。
  CITIES.forEach(function (c) { c.col = colOf(c.lon); c.row = rowOf(c.lat); });
  LAKES.forEach(function (l) { l.col = colOf(l.lon); l.row = rowOf(l.lat); });

  // 30×18 全部 540 格都保留为战区格；东南为鲸海，湖泊为 water 格。
  var cells = {}, cellList = [];
  for (var y = 0; y < ROWS; y++) {
    for (var x = 0; x < COLS; x++) {
      var lon = lonOf(x), lat = latOf(y);
      var city = cityAt(x, y);
      var lake = lakeAt(x, y);
      var sea = !city && !lake && inSea(lon, lat);
      var c = { id: idOf(x, y), x: x, y: y, lon: Number(lon.toFixed(3)), lat: Number(lat.toFixed(3)), name: (zoneOf(lon, lat) + '·' + x + ',' + y), terrain: terrainOf(lon, lat), vp: 0, owner: null };
      if (city) {
        c.name = city.name; c.terrain = 'city'; c.vp = city.vp; c.owner = city.owner;
        c.city = city.id; c.airfield = !!city.airfield; c.port = !!city.port;
      } else if (lake) {
        c.name = lake.name; c.terrain = 'water'; c.lake = lake.name;
      } else if (sea) {
        c.name = SEA.name; c.terrain = 'water'; c.sea = SEA.name;
      }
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

  // 海域内部边为水路线（两栖船可走）；湖/海与陆地的边保留普通边，由 terrain==='water' 阻止地面进入。
  edges.forEach(function (e) {
    if (cells[e.a].terrain === 'water' && cells[e.b].terrain === 'water') e.type = 'water';
  });

  function neighbors(id) {
    var c = cells[id]; if (!c) return [];
    var odd = c.y & 1;
    var offs = odd ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]] : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    var out = [];
    offs.forEach(function (o) { var n = cells[idOf(c.x + o[0], c.y + o[1])]; if (n) out.push(n.id); });
    return out;
  }
  function edgeBetween(a, b) { return edgeOf(a, b) || edgeOf(b, a); }
  function stepCost(id, e) {
    var to = cells[id];
    if (!to || to.terrain === 'water') return 1e9;
    if (e.type === 'water') return 30;
    if (e.type === 'shallow') return 18;
    if (to.terrain === 'mountain') return 5;
    if (to.terrain === 'forest' || to.terrain === 'hills') return 3;
    if (to.terrain === 'marsh' || to.terrain === 'tundra') return 2;
    return 1;
  }
  function findPath(start, goal) {
    var open = [start], g = {}, came = {}, f = {};
    g[start] = 0; f[start] = 0;
    while (open.length) {
      open.sort(function (a, b) { return f[a] - f[b]; });
      var cur = open.shift();
      if (cur === goal) break;
      neighbors(cur).forEach(function (nb) {
        var e = edgeBetween(cur, nb);
        if (!e) return;
        var cost = stepCost(nb, e);
        if (!isFinite(cost) || cost >= 1e8) return;
        // 不能穿过城市格，除非是终点（让道路/铁路绕开别的城市中心）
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
  function cityCell(id) {
    var c = CITIES.filter(function (x) { return x.id === id; })[0];
    return c ? idOf(c.col, c.row) : null;
  }

  // 主要河流：以城市/地理走向为锚点，沿格链铺水线/浅滩；跨河公路变桥。
  var RIVER_DEFS = [
    { name: '松花江', via: ['songyuan', 'harbin', 'jiamusi', 'tongjiang'] },
    { name: '嫩江', via: ['qiqihar', 'daqing', 'songyuan'] },
    { name: '牡丹江', via: ['mudanjiang', 'jiamusi'] },
    { name: '黑龙江', via: ['heihe', 'tongjiang', 'fuyuan'] },
    { name: '乌苏里江', via: ['hulin', 'tongjiang', 'khabarovsk'] },
    { name: '图们江', via: ['yanji', 'vladivostok'] },
    { name: '辽河', via: ['siping', 'shenyang', 'tongliao'] }
  ];
  var RIVERS = [];
  RIVER_DEFS.forEach(function (rd) {
    var chain = [], ok = true;
    for (var i = 0; i < rd.via.length - 1; i++) {
      var p = findPath(cityCell(rd.via[i]), cityCell(rd.via[i + 1]));
      if (!p) { ok = false; break; }
      chain = chain.concat(i ? p.slice(1) : p);
    }
    if (!ok) return;
    var rc = { name: rd.name, cells: chain.map(function (id) { return [cells[id].x, cells[id].y]; }) };
    RIVERS.push(rc);
    for (var j = 0; j < chain.length - 1; j++) {
      var a = chain[j], b = chain[j + 1];
      var e = edgeBetween(a, b);
      if (!e) continue;
      var t = (j % 4 === 2) ? 'shallow' : 'water';
      addEdge(a, b, t);
      e.river = rd.name;
    }
  });

  // 城市旁的跨河点作为桥（哈尔滨跨松花江等）；其余河段保持水线/浅滩。
  edges.forEach(function (e) {
    if ((e.type === 'water' || e.type === 'shallow') && (cells[e.a].city || cells[e.b].city)) {
      e.type = 'bridge'; e.bridge = true;
    }
  });

  // 公路网：连接各城市（A* 可跨河成桥，不穿水体格）。
  var ROAD_PAIRS = [
    ['harbin', 'daqing'], ['daqing', 'qiqihar'], ['harbin', 'suihua'], ['suihua', 'yichun'], ['harbin', 'mudanjiang'], ['harbin', 'jiamusi'], ['jiamusi', 'hegang'], ['hegang', 'yichun'], ['yichun', 'heihe'], ['qiqihar', 'heihe'], ['suihua', 'heihe'],
    ['mudanjiang', 'jixi'], ['jixi', 'qitaihe'], ['qitaihe', 'shuangyashan'], ['shuangyashan', 'jiamusi'], ['jiamusi', 'tongjiang'], ['tongjiang', 'fuyuan'], ['hulin', 'tongjiang'], ['hulin', 'qitaihe'], ['hulin', 'fuyuan'],
    ['qiqihar', 'hailar'], ['hailar', 'manzhouli'], ['hailar', 'baicheng'], ['baicheng', 'ulanhot'], ['baicheng', 'songyuan'], ['songyuan', 'harbin'], ['songyuan', 'changchun'], ['changchun', 'siping'], ['siping', 'shenyang'], ['siping', 'tongliao'], ['tongliao', 'chifeng'], ['changchun', 'shenyang'], ['shenyang', 'chifeng'], ['ulanhot', 'tongliao'], ['mudanjiang', 'yanji'], ['yanji', 'hulin'], ['yanji', 'vladivostok'], ['mudanjiang', 'vladivostok'], ['tongjiang', 'khabarovsk'], ['fuyuan', 'khabarovsk'], ['hulin', 'vladivostok']
  ];
  ROAD_PAIRS.forEach(function (pair) {
    var a = cityCell(pair[0]), b = cityCell(pair[1]);
    if (!a || !b) return;
    var path = findPath(a, b);
    if (!path) return;
    for (var i = 0; i < path.length - 1; i++) {
      var e = edgeBetween(path[i], path[i + 1]);
      if (!e) continue;
      e.road = true;
      if (e.type === 'water' || e.type === 'shallow') { e.type = 'bridge'; e.river = e.river || '桥'; }
      else e.type = 'road';
    }
  });

  // 铁路网：24 个铁路车站（城市/枢纽）连成一棵覆盖所有车站的树；银白虚线，与公路并存。
  var RAIL_PAIRS = [
    ['ulanhot', 'baicheng'], ['baicheng', 'songyuan'], ['songyuan', 'daqing'], ['daqing', 'qiqihar'], ['daqing', 'harbin'],
    ['harbin', 'suihua'], ['suihua', 'yichun'], ['yichun', 'heihe'], ['harbin', 'mudanjiang'], ['mudanjiang', 'jixi'],
    ['jixi', 'qitaihe'], ['qitaihe', 'shuangyashan'], ['shuangyashan', 'jiamusi'], ['jiamusi', 'hegang'], ['hegang', 'yichun'],
    ['jiamusi', 'tongjiang'], ['tongjiang', 'fuyuan'], ['tongjiang', 'hulin'], ['hulin', 'vladivostok'],
    ['harbin', 'changchun'], ['changchun', 'siping'], ['siping', 'shenyang'], ['siping', 'tongliao'], ['mudanjiang', 'yanji']
  ];
  var railMap = {};
  var railStationSet = {};
  RAIL_PAIRS.forEach(function (pair) {
    var a = cityCell(pair[0]), b = cityCell(pair[1]);
    if (!a || !b) return;
    railStationSet[a] = true; railStationSet[b] = true;
    var path = findPath(a, b);
    if (!path) return;
    for (var i = 0; i < path.length - 1; i++) {
      var e = edgeBetween(path[i], path[i + 1]);
      if (!e) continue;
      railMap[edgeKey(e.a, e.b)] = { a: e.a, b: e.b };
    }
  });
  var railEdges = Object.keys(railMap).map(function (k) { return railMap[k]; });
  var railStations = CITIES.filter(function (c) { return railStationSet[idOf(c.col, c.row)]; }).map(function (c) { return idOf(c.col, c.row); });

  var cities = CITIES.map(function (c) {
    return { id: c.id, name: c.name, x: c.col, y: c.row, cellId: idOf(c.col, c.row), vp: c.vp, owner: c.owner, airfield: !!c.airfield, port: !!c.port };
  });
  var zones = [
    { name: '大兴安岭', x: 3, y: 4 }, { name: '小兴安岭', x: 15, y: 4 }, { name: '呼伦贝尔高原', x: 5, y: 8 },
    { name: '松嫩平原', x: 11, y: 9 }, { name: '三江平原', x: 23, y: 6 }, { name: '张广才岭', x: 19, y: 11 },
    { name: '完达山', x: 24, y: 8 }, { name: '长白山地', x: 18, y: 15 }, { name: '黑龙江畔', x: 16, y: 1 },
    { name: '鲸海', x: 27, y: 15 },
    { name: '松花江', x: 16, y: 11 }, { name: '嫩江', x: 11, y: 11 }, { name: '牡丹江', x: 20, y: 12 },
    { name: '黑龙江', x: 16, y: 2 }, { name: '乌苏里江', x: 25, y: 9 }, { name: '图们江', x: 22, y: 15 }, { name: '辽河', x: 10, y: 16 }
  ];
  var seaCells = cellList.filter(function (c) { return c.sea === SEA.name; }).map(function (c) { return c.id; });
  var map = { cols: COLS, rows: ROWS, lon0: LON0, lon1: LON1, lat0: LAT0, lat1: LAT1, shape: SHAPE, zones: zones, sea: { name: SEA.name, cells: seaCells } };
  global.STRATEGIC_MAP = {
    map: map, cells: cellList, regions: cellList, edges: edges, cities: cities,
    cityCells: cities.reduce(function (o, c) { o[c.id] = c.cellId; return o; }, {}),
    rivers: RIVERS, lakes: LAKES, sea: SEA, seaCells: seaCells,
    railEdges: railEdges, railStations: railStations
  };
})(typeof window !== 'undefined' ? window : globalThis);
