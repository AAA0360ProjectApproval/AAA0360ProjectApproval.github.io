/* 星海推演 · 战略模式数据（地图 v2）
 * 30×18 六角格北境省—东北亚战区沙盘（全 540 格、28 城市、丘陵/沼泽/雪原、东南鲸海、24 个铁路车站/69 段铁路）；
 * 26 支帝国/联合体部队编制；战术地图；战略模式专用单位。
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

  // 战区地图：30×18 六角格（由 strategic-map.js 生成；东北—东北亚地形蓝本）。
  var SM = global.STRATEGIC_MAP;
  var REGIONS = SM.regions;
  var edges = SM.edges;

  // 部队编制：战略图上的棋子；战术层用 roster 展开。26 支（帝国 15 / 联合体 11），起点均为陆地格，空军均在己方机场。
  var FORMATIONS = [
    { id: 'imp_mech_1', side: 'concord', kind: 'mech', name: '帝国第1机械化营', region: SM.cityCells.jiamusi, roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_1', side: 'concord', kind: 'infantry', name: '帝国第1步兵营', region: SM.cityCells.suihua, roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_mech_2', side: 'concord', kind: 'mech', name: '帝国第2机械化营', region: SM.cityCells.mudanjiang, roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_2', side: 'concord', kind: 'infantry', name: '帝国第2步兵营', region: SM.cityCells.jixi, roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_mech_3', side: 'concord', kind: 'mech', name: '帝国第3机械化营', region: SM.cityCells.hegang, roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_3', side: 'concord', kind: 'infantry', name: '帝国第3步兵营', region: SM.cityCells.shuangyashan, roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_rail_engineer', side: 'concord', kind: 'infantry', name: '帝国铁道工兵营', region: SM.cityCells.jiamusi, roster: { concord_rifle: 2, concord_heavy: 1, concord_cmd: 1 }, railEngineer: true },
    { id: 'imp_fighter', side: 'concord', kind: 'fighter', name: '帝国第1战斗机编队', region: SM.cityCells.jiamusi, roster: { concord_spacefighter: 3 }, air: true },
    { id: 'imp_bomber', side: 'concord', kind: 'bomber', name: '帝国第1轰炸机编队', region: SM.cityCells.mudanjiang, roster: { concord_bomber: 2 }, air: true },
    { id: 'imp_mech_4', side: 'concord', kind: 'mech', name: '帝国第4机械化营', region: SM.cityCells.shenyang, roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_inf_4', side: 'concord', kind: 'infantry', name: '帝国第4步兵营', region: SM.cityCells.tongliao, roster: { concord_rifle: 6, concord_heavy: 2 } },
    { id: 'imp_mech_5', side: 'concord', kind: 'mech', name: '帝国第5机械化营', region: SM.cityCells.chifeng, roster: { concord_ifv: 3, concord_rifle: 3, concord_cmd: 1, concord_heavy: 1 } },
    { id: 'imp_fighter_2', side: 'concord', kind: 'fighter', name: '帝国第2战斗机编队', region: SM.cityCells.yichun, roster: { concord_spacefighter: 3 }, air: true },
    { id: 'imp_bomber_2', side: 'concord', kind: 'bomber', name: '帝国第2轰炸机编队', region: SM.cityCells.shenyang, roster: { concord_bomber: 2 }, air: true },
    { id: 'imp_rail_engineer_2', side: 'concord', kind: 'infantry', name: '帝国第二铁道工兵营', region: SM.cityCells.shenyang, roster: { concord_rifle: 2, concord_heavy: 1, concord_cmd: 1 }, railEngineer: true },
    { id: 'apx_synth_1', side: 'apex', kind: 'synth', name: '联合体第1合成人小队', region: SM.cityCells.harbin, roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_synth_2', side: 'apex', kind: 'synth', name: '联合体第2合成人小队', region: SM.cityCells.daqing, roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_robot_1', side: 'apex', kind: 'robot', name: '联合体第1机器人兵团', region: SM.cityCells.qiqihar, roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_robot_2', side: 'apex', kind: 'robot', name: '联合体第2机器人兵团', region: SM.cityCells.heihe, roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_angel', side: 'apex', kind: 'angel', name: '天使之羽', region: SM.cityCells.harbin, roster: { apex_vanguard_strategic: 1 }, air: true, special: 'angel' },
    { id: 'apx_synth_3', side: 'apex', kind: 'synth', name: '联合体第3合成人小队', region: SM.cityCells.changchun, roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_synth_4', side: 'apex', kind: 'synth', name: '联合体第4合成人小队', region: SM.cityCells.daqing, roster: { apex_bulwark: 2, apex_mage: 2, apex_commander: 1 } },
    { id: 'apx_robot_3', side: 'apex', kind: 'robot', name: '联合体第3机器人兵团', region: SM.cityCells.siping, roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_robot_4', side: 'apex', kind: 'robot', name: '联合体第4机器人兵团', region: SM.cityCells.songyuan, roster: { apex_robot: 8, apex_scout_robot: 2, apex_support_robot: 2 } },
    { id: 'apx_interceptor_1', side: 'apex', kind: 'fighter', name: '联合体第1拦截机编队', region: SM.cityCells.qiqihar, roster: { apex_interceptor: 3 }, air: true },
    { id: 'apx_interceptor_2', side: 'apex', kind: 'fighter', name: '联合体第2拦截机编队', region: SM.cityCells.changchun, roster: { apex_interceptor: 3 }, air: true }
  ];

  var DATA = {
    id: 'strategic',
    name: '战略模式 · 北境战役',
    maxRounds: 12,
    vpToWin: 100,
    startRound: 1,
    regions: REGIONS,
    edges: edges,
    railEdges: SM.railEdges || [],
    railStations: SM.railStations || [],
    formations: FORMATIONS,
    tacticalMaps: TACTICAL_MAPS,
    tacticalTerrainByRegion: {
      plains: 'plains', forest: 'forest', mountain: 'mountain', city: 'city', water: 'water',
      // v2 新地形：丘陵→山地战术图、沼泽→水网图、雪原→密林图（战术层沿用现有 5 张图）
      hills: 'mountain', marsh: 'water', tundra: 'forest'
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
    // 战略模式天使之羽：地面/空中/太空统一加强（轨道层也使用这份战略覆盖）。
    // v3.9 生存增强：hp 35→45、shield 70→90、armor 4→5、evasion 70→75、shieldRegen 20→25。
    angelOverrides: {
      id: 'apex_vanguard_strategic',
      name: '天使之羽',
      short: '羽',
      role: '陆战尖刀 · 对舰主力',
      hp: 45, shield: 90, armor: 5, evasion: 75, shieldRegen: 25,
      domainStats: { ground: { move: 14, evasion: 75 }, air: { move: 16, evasion: 75 }, space: { move: 18, evasion: 75 } }
    }
  };

  global.STRATEGIC_DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
















