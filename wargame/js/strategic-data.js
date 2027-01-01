/* 星海推演 · 战略模式第一版数据
 * 六角格战区地图 4×4；道路/桥梁/浅河/水域；部队编制；战术地图；战略模式专用单位。
 * 这是独立模式数据，不进入原五想定，也不改原单位 desc / 原内容 key。
 */
(function (global) {
  'use strict';

  // 32×20 战术地图生成：边缘留给双方部署，中间放地形。
  function tacticalMap(width, height, features) {
    var w = width || 32, h = height || 20;
    var rows = [];
    for (var y = 0; y < h; y++) {
      var row = [];
      for (var x = 0; x < w; x++) row.push('.');
      rows.push(row);
    }
    (features || []).forEach(function (f) {
      for (var yy = f.y0; yy <= f.y1; yy++) {
        for (var xx = f.x0; xx <= f.x1; xx++) {
          if (yy >= 0 && yy < h && xx >= 0 && xx < w) rows[yy][xx] = f.ch;
        }
      }
    });
    // 部署区强制留空（左 0~5、右 w-6~w-1）
    for (var y2 = 0; y2 < h; y2++) {
      for (var x2 = 0; x2 < 6; x2++) {
        rows[y2][x2] = '.';
        rows[y2][w - 1 - x2] = '.';
      }
    }
    return { width: w, height: h, map: rows.map(function (r) { return r.join(''); }) };
  }

  var TACTICAL_MAPS = {
    plains: Object.assign({ name: '平原战场' }, tacticalMap(32, 20, [
      { x0: 10, x1: 13, y0: 5, y1: 8, ch: 'f' },
      { x0: 18, x1: 20, y0: 11, y1: 14, ch: 'r' },
      { x0: 23, x1: 26, y0: 4, y1: 6, ch: 'h' },
      { x0: 8, x1: 10, y0: 14, y1: 16, ch: 'h' }
    ])),
    forest: Object.assign({ name: '密林战场' }, tacticalMap(32, 20, [
      { x0: 8, x1: 14, y0: 3, y1: 9, ch: 'f' },
      { x0: 16, x1: 23, y0: 7, y1: 14, ch: 'f' },
      { x0: 9, x1: 13, y0: 12, y1: 17, ch: 'f' },
      { x0: 20, x1: 22, y0: 15, y1: 18, ch: 'r' }
    ])),
    mountain: Object.assign({ name: '山地战场' }, tacticalMap(32, 20, [
      { x0: 9, x1: 12, y0: 2, y1: 8, ch: 'h' },
      { x0: 18, x1: 22, y0: 4, y1: 11, ch: 'h' },
      { x0: 12, x1: 16, y0: 12, y1: 17, ch: 'h' },
      { x0: 24, x1: 26, y0: 13, y1: 17, ch: 'f' }
    ])),
    city: Object.assign({ name: '城市战场' }, tacticalMap(32, 20, [
      { x0: 8, x1: 11, y0: 3, y1: 7, ch: 'b' },
      { x0: 13, x1: 15, y0: 10, y1: 14, ch: 'b' },
      { x0: 17, x1: 21, y0: 2, y1: 6, ch: 'b' },
      { x0: 19, x1: 23, y0: 11, y1: 16, ch: 'b' },
      { x0: 12, x1: 14, y0: 16, y1: 18, ch: 'r' },
      { x0: 24, x1: 26, y0: 7, y1: 10, ch: 'r' }
    ])),
    water: Object.assign({ name: '水网战场' }, tacticalMap(32, 20, [
      { x0: 14, x1: 16, y0: 0, y1: 8, ch: 'w' },
      { x0: 14, x1: 16, y0: 11, y1: 19, ch: 'w' },
      { x0: 8, x1: 11, y0: 4, y1: 8, ch: 'f' },
      { x0: 19, x1: 23, y0: 12, y1: 16, ch: 'b' },
      { x0: 11, x1: 13, y0: 13, y1: 16, ch: 'r' }
    ]))
  };

  // 区域图：4 列 × 4 行。x/y 为显示网格坐标（0~3）。
  var REGIONS = [
    { id: 'north_ridge', name: '北岭', x: 0, y: 0, terrain: 'mountain', vp: 0, owner: null },
    { id: 'imperial_airbase', name: '帝国机场', x: 1, y: 0, terrain: 'plains', vp: 1, airfield: true, owner: 'concord' },
    { id: 'ironbridge', name: '铁桥城', x: 2, y: 0, terrain: 'city', vp: 2, bridge: true, owner: 'concord' },
    { id: 'east_bank', name: '东岸', x: 3, y: 0, terrain: 'plains', vp: 0, owner: 'concord' },
    { id: 'west_forest', name: '西林', x: 0, y: 1, terrain: 'forest', vp: 0, owner: null },
    { id: 'stonebridge', name: '石桥原', x: 1, y: 1, terrain: 'plains', vp: 0, bridge: true, owner: null },
    { id: 'riverbend', name: '河湾', x: 2, y: 1, terrain: 'water', vp: 0, owner: null },
    { id: 'east_forest', name: '东林', x: 3, y: 1, terrain: 'forest', vp: 0, owner: null },
    { id: 'union_airbase', name: '联合体机场', x: 0, y: 2, terrain: 'plains', vp: 1, airfield: true, owner: 'apex' },
    { id: 'south_city', name: '南城', x: 1, y: 2, terrain: 'city', vp: 2, owner: 'apex' },
    { id: 'riverport', name: '河港', x: 2, y: 2, terrain: 'city', vp: 1, port: true, owner: 'apex' },
    { id: 'broken_bridge', name: '断桥原', x: 3, y: 2, terrain: 'plains', vp: 0, bridge: true, owner: null },
    { id: 'west_port', name: '西港', x: 0, y: 3, terrain: 'city', vp: 1, port: true, owner: 'apex' },
    { id: 'south_lake', name: '南湖', x: 1, y: 3, terrain: 'water', vp: 0, owner: null },
    { id: 'south_ridge', name: '南岭', x: 2, y: 3, terrain: 'mountain', vp: 0, owner: null },
    { id: 'east_outpost', name: '东哨', x: 3, y: 3, terrain: 'plains', vp: 1, airfield: true, owner: 'concord' }
  ];

  // 4 邻接全部先建为普通陆路；再覆盖道路/桥梁/浅河；水域只保留水路线。
  var GRID = [
    ['north_ridge', 'imperial_airbase', 'ironbridge', 'east_bank'],
    ['west_forest', 'stonebridge', 'riverbend', 'east_forest'],
    ['union_airbase', 'south_city', 'riverport', 'broken_bridge'],
    ['west_port', 'south_lake', 'south_ridge', 'east_outpost']
  ];
  var EDGE_OVERRIDE = {
    'imperial_airbase|ironbridge': 'road',
    'ironbridge|east_bank': 'road',
    'east_bank|east_forest': 'road',
    'west_forest|union_airbase': 'road',
    'union_airbase|south_city': 'road',
    'south_city|riverport': 'road',
    'riverport|broken_bridge': 'bridge',
    'broken_bridge|east_outpost': 'road',
    'east_outpost|south_ridge': 'road',
    'north_ridge|imperial_airbase': 'road',
    'north_ridge|west_forest': 'shallow',
    'west_forest|stonebridge': 'plain',
    'stonebridge|riverbend': 'water',
    'stonebridge|south_city': 'bridge',
    'ironbridge|riverbend': 'water',
    'riverbend|east_forest': 'water',
    'riverbend|riverport': 'water',
    'west_port|union_airbase': 'road',
    'west_port|south_lake': 'water',
    'south_lake|south_city': 'water',
    'south_lake|south_ridge': 'water',
    'south_lake|west_port': 'water',
    'south_ridge|broken_bridge': 'shallow',
    'south_ridge|south_lake': 'water',
    'riverport|south_lake': 'plain',
    'east_forest|east_bank': 'road',
    'east_forest|riverbend': 'water',
    'stonebridge|west_forest': 'plain',
    'union_airbase|west_forest': 'road'
  };
  function edgeKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  var EDGE_NORM = {};
  Object.keys(EDGE_OVERRIDE).forEach(function (k) {
    var p = k.split('|');
    EDGE_NORM[edgeKey(p[0], p[1])] = EDGE_OVERRIDE[k];
  });
  var edges = [];
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      var a = GRID[y][x];
      if (x < 3) {
        var b = GRID[y][x + 1];
        var t = EDGE_NORM[edgeKey(a, b)] || 'plain';
        edges.push({ a: a, b: b, type: t });
      }
      if (y < 3) {
        var c = GRID[y + 1][x];
        var t2 = EDGE_NORM[edgeKey(a, c)] || 'plain';
        edges.push({ a: a, b: c, type: t2 });
      }
    }
  }

  // 部队编制：战略图上的棋子；战术层用 roster 展开。
  var FORMATIONS = [
    { id: 'imp_mech_1', side: 'concord', kind: 'mech', name: '帝国第1机械化营', region: 'imperial_airbase', roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_1', side: 'concord', kind: 'infantry', name: '帝国第1步兵营', region: 'ironbridge', roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_mech_2', side: 'concord', kind: 'mech', name: '帝国第2机械化营', region: 'east_bank', roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_2', side: 'concord', kind: 'infantry', name: '帝国第2步兵营', region: 'east_outpost', roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_fighter', side: 'concord', kind: 'fighter', name: '帝国第1战斗机编队', region: 'imperial_airbase', roster: { concord_spacefighter: 3 }, air: true },
    { id: 'imp_bomber', side: 'concord', kind: 'bomber', name: '帝国第1轰炸机编队', region: 'east_outpost', roster: { concord_bomber: 2 }, air: true },
    { id: 'apx_synth_1', side: 'apex', kind: 'synth', name: '联合体第1合成人小队', region: 'union_airbase', roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_synth_2', side: 'apex', kind: 'synth', name: '联合体第2合成人小队', region: 'south_city', roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_robot_1', side: 'apex', kind: 'robot', name: '联合体第1机器人兵团', region: 'riverport', roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_robot_2', side: 'apex', kind: 'robot', name: '联合体第2机器人兵团', region: 'west_port', roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_angel', side: 'apex', kind: 'angel', name: '天使之羽', region: 'union_airbase', roster: { apex_vanguard_strategic: 1 }, air: true, special: 'angel' }
  ];

  var DATA = {
    id: 'strategic',
    name: '战略模式 · 北境战役',
    maxRounds: 10,
    vpToWin: 24,
    startRound: 1,
    regions: REGIONS,
    edges: edges,
    formations: FORMATIONS,
    tacticalMaps: TACTICAL_MAPS,
    tacticalTerrainByRegion: {
      plains: 'plains', forest: 'forest', mountain: 'mountain', city: 'city', water: 'water'
    },
    // 战略模式专用单位：不写回原内容；只在战略模式战斗里覆盖/新增。
    newUnits: {
      concord_ifv: {
        side: 'concord', name: '步战车', short: '车', role: '机械化步兵载具',
        desc: '帝国机械化营的步战车：运载机动步兵班，车载机炮与轻型反装甲导弹提供伴随火力；车体被毁时，无法带走所载步兵。',
        hp: 30, shield: 12, armor: 2, evasion: 25, move: 8, ap: 2,
        domains: ['ground'], size: 2,
        footprints: [{ name: '车体', cells: [[0, 0], [1, 0]] }],
        weapons: [
          { name: '25毫米机炮', range: 10, damage: 8, shots: 3, accuracy: 60, targets: ['ground'], apCost: 1, suppression: 1 },
          { name: '反装甲导弹', range: 12, damage: 16, accuracy: 60, targets: ['ground'], apCost: 1, missile: true, splash: 3, splashRadius: 1 }
        ],
        abilities: []
      },
      concord_bomber: {
        side: 'concord', name: '轰炸机', short: '轰', role: '战区轰炸',
        desc: '帝国轰炸机编队：载有高爆航弹与自卫机炮，能对地面集群实施轰炸；滞空时间短，需要机场保障。',
        hp: 26, shield: 8, armor: 1, evasion: 30, move: 16, ap: 2,
        domains: ['air'], size: 1, altitude: 2,
        footprints: [{ name: '单格', cells: [[0, 0]] }],
        weapons: [
          { name: '高爆航弹', range: 6, damage: 20, accuracy: 60, targets: ['ground'], apCost: 1, splash: 12, splashRadius: 2, ammo: 2 },
          { name: '自卫机炮', range: 8, damage: 5, shots: 2, accuracy: 60, targets: ['ground', 'air'], apCost: 1 }
        ],
        abilities: []
      }
    },
    // 战略模式天使之羽：陆战形态（地面/空中）加强；太空形态以后再单独配。
    angelOverrides: {
      id: 'apex_vanguard_strategic',
      name: '天使之羽',
      short: '羽',
      role: '陆战尖刀 · 对舰主力',
      hp: 35, shield: 70, armor: 4, evasion: 70, shieldRegen: 20,
      domainStats: { ground: { move: 14, evasion: 70 }, air: { move: 16, evasion: 70 }, space: { move: 18, evasion: 70 } }
    }
  };

  global.STRATEGIC_DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);














