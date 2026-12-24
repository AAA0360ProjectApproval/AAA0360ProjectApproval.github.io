/* 《星海推演》引擎 v0.1
 * 纯逻辑、可离线运行、可在 Node 中测试。
 * 全局导出 WG；Node 下 module.exports 同时可用。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WG = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SQRT3 = Math.sqrt(3);
  var SIDE_NAMES = { concord: '黑棱帝国', apex: '高萌联合体' };
  var PHASE_NAMES = { orbit: '轨道', theater: '战区', tactical: '战术' };
  var DOMAIN_NAMES = { ground: '地面', air: '空中', space: '太空' };
  var DOMAIN_ORDER = { ground: 0, air: 1, space: 2 };
  // 方向 0..5：东 / 东南 / 西南 / 西 / 西北 / 东北（屏幕角度，y 向下）
  var DIRS = [
    { name: '东', deg: 0 },
    { name: '东南', deg: 60 },
    { name: '西南', deg: 120 },
    { name: '西', deg: 180 },
    { name: '西北', deg: 240 },
    { name: '东北', deg: 300 }
  ];
  var SUPPRESSION_CAP = 5;

  // ---------------------------------------------------------------- 基础工具
  function otherSide(side) { return side === 'concord' ? 'apex' : 'concord'; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function roundInt(v) { return Math.round(v); }
  function keyOf(x, y) { return x + ',' + y; }
  function parseKey(k) { var p = k.split(','); return { x: +p[0], y: +p[1] }; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  // 多领域：单位模板的 domains 集合与当前形态 domain；旧内容缺 domains 时按 [domain] 处理。
  function _domainsOf(tpl) {
    var valid = { ground: true, air: true, space: true };
    var ds = Array.isArray(tpl.domains) ? tpl.domains.filter(function (d) { return valid[d]; }) : [];
    if (!ds.length) ds = [tpl.domain || 'ground'];
    var out = [];
    ds.forEach(function (d) { if (out.indexOf(d) < 0) out.push(d); });
    return out;
  }
  function _arenaTypeIsOrbit(arena) { return !!arena && (arena.type === 'orbit' || arena.type === 'space'); }
  function _arenaAcceptsDomain(arena, domain) { return _arenaTypeIsOrbit(arena) ? domain === 'space' : domain !== 'space'; }
  function _defaultDomainForArena(tpl, arena) {
    var ds = _domainsOf(tpl);
    var pref = (tpl.domain && ds.indexOf(tpl.domain) >= 0) ? tpl.domain : null;
    if (pref && _arenaAcceptsDomain(arena, pref)) return pref;
    for (var i = 0; i < ds.length; i++) if (_arenaAcceptsDomain(arena, ds[i])) return ds[i];
    return pref || ds[0];
  }
  function _domainAdjacent(a, b) { return Math.abs(DOMAIN_ORDER[a] - DOMAIN_ORDER[b]) === 1; }
  function _maxAPFor(state, unit) {
    // v0.8：精英模板可带 ap（如 Angel/圣骑/统领=3；v0.27 起 Angel=4）；其余走 baseAP（2）。空中仍扣 airApPenalty。
    var base = state.rules.baseAP;
    if (unit && isNum(unit.apOverride)) base = unit.apOverride;
    if (unit && unit.domain === 'air') base -= (unit.airApPenalty || 0);
    return Math.max(0, base);
  }

  // ---------------------------------------------------------------- 六角格
  // 坐标系：奇数列右偏的 pointy-top（odd-r）。x=列，y=行。
  function hexToPixel(x, y, size) {
    size = size || 30;
    return { x: size * SQRT3 * (x + 0.5 * (y & 1)), y: size * 1.5 * y };
  }
  function offsetToCube(x, y) {
    var q = x - (y - (y & 1)) / 2;
    return { q: q, r: y, s: -q - y };
  }
  function cubeToOffset(q, r) {
    return { x: q + (r - (r & 1)) / 2, y: r };
  }
  function cubeRound(fq, fr, fs) {
    var rq = Math.round(fq), rr = Math.round(fr), rs = Math.round(fs);
    var dq = Math.abs(rq - fq), dr = Math.abs(rr - fr), ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    else rs = -rq - rr;
    return { q: rq, r: rr, s: rs };
  }
  function pixelToHex(px, py, size) {
    size = size || 30;
    var q = (SQRT3 / 3 * px - 1 / 3 * py) / size;
    var r = (2 / 3 * py) / size;
    var s = -q - r;
    var c = cubeRound(q, r, s);
    // cube → axial → odd-r offset
    return cubeToOffset(c.q, c.r);
  }
  function neighbor(x, y, dir) {
    var odd = y & 1;
    switch (dir) {
      case 0: return { x: x + 1, y: y };
      case 1: return { x: x + (odd ? 1 : 0), y: y + 1 };
      case 2: return { x: x - (odd ? 0 : 1), y: y + 1 };
      case 3: return { x: x - 1, y: y };
      case 4: return { x: x - (odd ? 0 : 1), y: y - 1 };
      case 5: return { x: x + (odd ? 1 : 0), y: y - 1 };
    }
    return { x: x, y: y };
  }
  function neighbors(x, y) {
    var arr = [];
    for (var d = 0; d < 6; d++) {
      var n = neighbor(x, y, d);
      n.dir = d;
      arr.push(n);
    }
    return arr;
  }
  function neighborsIn(arena, x, y) {
    return neighbors(x, y).filter(function (n) { return inBounds(arena, n.x, n.y); });
  }
  function inBounds(arena, x, y) {
    return !!arena && x >= 0 && y >= 0 && x < arena.width && y < arena.height;
  }
  function hexDistance(x1, y1, x2, y2) {
    var a = offsetToCube(x1, y1), b = offsetToCube(x2, y2);
    var dq = a.q - b.q, dr = a.r - b.r, ds = a.s - b.s;
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
  }
  function directionBetween(x1, y1, x2, y2) {
    var a = hexToPixel(x1, y1, 30), b = hexToPixel(x2, y2, 30);
    var deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    return Math.round(deg / 60) % 6;
  }
  function arcContains(facing, arc, x1, y1, x2, y2) {
    arc = isNum(arc) ? arc : 360;
    if (arc >= 360) return true;
    var a = hexToPixel(x1, y1, 30), b = hexToPixel(x2, y2, 30);
    var deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    var face = ((facing % 6) + 6) % 6 * 60;
    var diff = ((deg - face + 540) % 360) - 180;
    return Math.abs(diff) <= arc / 2 + 1e-6;
  }
  function hexLine(x1, y1, x2, y2) {
    var a = offsetToCube(x1, y1), b = offsetToCube(x2, y2);
    var n = hexDistance(x1, y1, x2, y2);
    var out = [], last = null;
    for (var i = 0; i <= n; i++) {
      var t = n === 0 ? 0 : i / n;
      var q = a.q + (b.q - a.q) * t + 1e-6;
      var r = a.r + (b.r - a.r) * t + 1e-6;
      var s = -q - r;
      var c = cubeRound(q, r, s);
      var o = cubeToOffset(c.q, c.r);
      var k = keyOf(o.x, o.y);
      if (k !== last) { out.push({ x: o.x, y: o.y }); last = k; }
    }
    return out;
  }
  function hexesInRadius(x, y, r) {
    var out = [];
    r = Math.max(0, r | 0);
    for (var dy = -r; dy <= r; dy++) {
      for (var dx = -2 * r; dx <= 2 * r; dx++) {
        var nx = x + dx, ny = y + dy;
        if (hexDistance(x, y, nx, ny) <= r) out.push({ x: nx, y: ny });
      }
    }
    return out;
  }
  function dirName(dir) { return (DIRS[dir] || DIRS[0]).name; }

  // ---------------------------------------------------------------- 随机数
  function rand(state) {
    state.rng = (state.rng + 0x6D2B79F5) >>> 0;
    var t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randInt(state, n) {
    if (!(n > 0)) return 0;
    return Math.min(n - 1, Math.floor(rand(state) * n));
  }

  // ---------------------------------------------------------------- 地形辅助
  function _getTerrainDef(state, arena, x, y) {
    if (!inBounds(arena, x, y)) return null;
    var id = arena.terrain[y][x];
    return state.content.terrains[id] || null;
  }
  function _setTerrainCell(state, arena, x, y, terrainId) {
    if (!inBounds(arena, x, y)) return false;
    if (!state.content.terrains[terrainId]) return false;
    arena.terrain[y][x] = terrainId;
    return true;
  }
  function _addTerrain(state, arena, cx, cy, radius, terrainId) {
    if (!terrainId || !state.content.terrains[terrainId]) return [];
    var cells = hexesInRadius(cx, cy, radius || 0);
    var changed = [];
    for (var i = 0; i < cells.length; i++) {
      if (_setTerrainCell(state, arena, cells[i].x, cells[i].y, terrainId)) {
        changed.push(cells[i]);
      }
    }
    return changed;
  }
  function _pickTerrainId(state, ids) {
    for (var i = 0; i < ids.length; i++) if (state.content.terrains[ids[i]]) return ids[i];
    return null;
  }

  // ---------------------------------------------------------------- 状态构建
  function _makeUnit(state, arena, type, opts) {
    opts = opts || {};
    var tpl = state.content.units[type];
    if (!tpl) throw new Error('未知单位模板：' + type);
    var side = opts.side || tpl.side;
    if (!side) throw new Error('单位模板缺少 side：' + type);
    if (tpl.side && tpl.side !== side) throw new Error('单位模板 ' + type + ' 属于 ' + tpl.side + '，不能用于 ' + side);
    var domains = _domainsOf(tpl);
    var domain = (opts.domain && domains.indexOf(opts.domain) >= 0) ? opts.domain : _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0) throw new Error('单位 ' + type + ' 的默认领域不在 domains 中');
    if (!_arenaAcceptsDomain(arena, domain)) throw new Error('单位 ' + type + ' 的领域 ' + domain + ' 不能部署在 ' + arena.type + ' 战场');
    var x = opts.x, y = opts.y;
    if (!inBounds(arena, x, y)) throw new Error('单位 ' + type + ' 的坐标越界：(' + x + ',' + y + ')');
    var facing = opts.facing == null ? 0 : opts.facing;
    if (facing < 0 || facing > 5) throw new Error('单位 ' + type + ' 朝向越界：' + facing);
    var airCap = state.rules.airMaxAltitude || 3;
    var airAltitude = clamp(opts.altitude != null ? opts.altitude : (tpl.altitude != null ? tpl.altitude : 1), 1, airCap);
    var altitude = 0;
    if (domain === 'air') altitude = airAltitude;
    var weapons = (tpl.weapons || []).map(function (w) { return Object.assign({}, w); });
    var abilities = (tpl.abilities || []).slice();
    var maxHp = isNum(tpl.hp) ? tpl.hp : 1;
    var maxShield = isNum(tpl.shield) ? tpl.shield : 0;
    // v0.5：真实跨格 footprint。没有 footprints 的旧内容按单格兼容。
    var shapes = [];
    (tpl.footprints || []).forEach(function (sh) {
      if (!sh) return;
      var cells = (sh.cells || []).map(function (c) { return [Number(c[0]), Number(c[1])]; });
      if (cells.length) shapes.push({ name: sh.name || '队形', cells: cells });
    });
    var shapeIndex = opts.shape != null && shapes[opts.shape] ? Number(opts.shape) : ((tpl.shape != null && shapes[tpl.shape]) ? Number(tpl.shape) : 0);
    var footprint = shapes.length ? shapes[shapeIndex].cells : [[0, 0]];
    var u = {
      uid: 'u' + (++state.uidCounter),
      type: type,
      templateId: type,
      side: side,
      arenaId: arena.id,
      x: x, y: y,
      facing: facing,
      altitude: altitude,
      airAltitude: airAltitude,
      domain: domain,
      domains: domains,
      name: tpl.name || type,
      short: tpl.short || '',
      role: tpl.role || '',
      desc: tpl.desc || '',
      color: tpl.color || null,
      hp: maxHp, maxHp: maxHp,
      shield: maxShield, maxShield: maxShield,
      shieldRegen: tpl.shieldRegen || 0,
      armor: tpl.armor || 0,
      evasion: tpl.evasion || 0,
      move: isNum(tpl.move) ? tpl.move : 0,
      size: footprint.length,
      arc: tpl.arc != null ? tpl.arc : 360,
      orbitPower: tpl.orbitPower != null ? tpl.orbitPower : ((domains.length === 1 && domains[0] === 'space') ? 1 : 0),
      suppressionResist: tpl.suppressionResist || 0,
      rapidSwitch: !!tpl.rapidSwitch,
      switchAPCost: isNum(tpl.switchAPCost) ? Math.max(0, tpl.switchAPCost) : 1,
      airApPenalty: isNum(tpl.airApPenalty) ? Math.max(0, tpl.airApPenalty) : 0,
      wreckOnDeath: tpl.wreckOnDeath != null ? !!tpl.wreckOnDeath : (domains.length === 1 && domains[0] === 'space'),
      deflectMissiles: !!tpl.deflectMissiles,
      orbitalReaction: !!tpl.orbitalReaction,
      commandNode: !!tpl.commandNode,
      flagship: !!tpl.flagship,
      turret: !!tpl.turret,
      // v0.14：分域移动/闪避；陆巡广域护盾；步兵分散上限；委以重任每单位一次。
      domainStats: tpl.domainStats || null,
      wideShield: (tpl.wideShieldMax != null) ? Math.max(0, tpl.wideShieldMax) : 0,
      wideShieldMax: (tpl.wideShieldMax != null) ? Math.max(0, tpl.wideShieldMax) : 0,
      wideShieldRadius: (tpl.wideShieldRadius != null) ? Math.max(0, tpl.wideShieldRadius) : 0,
      infantryDamageCap: (tpl.infantryDamageCap != null) ? tpl.infantryDamageCap : (tpl.infantry ? 12 : null),
      usedOnce: {},
      mission: false,
      descending: false,
      descendingRound: -1,
      footprints: shapes,
      shape: shapeIndex,
      footprint: footprint,
      personnel: isNum(tpl.personnel) ? tpl.personnel : null,
      attackDirs: [],
      weapons: weapons,
      abilities: abilities,
      weaponAmmo: weapons.map(function (w) { return (w.ammo != null && isNum(w.ammo)) ? Math.max(0, Math.floor(w.ammo)) : null; }),
      weaponAmmoMax: weapons.map(function (w) { return (w.ammo != null && isNum(w.ammo)) ? Math.max(0, Math.floor(w.ammo)) : null; }),
      evasionAura: (tpl.evasionAura && isNum(tpl.evasionAura.penalty)) ? { radius: isNum(tpl.evasionAura.radius) ? Math.max(0, tpl.evasionAura.radius) : 1, penalty: Math.max(0, tpl.evasionAura.penalty) } : null,
      weaponUsed: weapons.map(function () { return false; }),
      // v0.29：武器级“永远警戒”（如防空导弹）每阶段一次；自己行动结束后/下一轮重新装填
      weaponOverwatchUsed: weapons.map(function () { return false; }),
      weaponCooldown: weapons.map(function () { return -1; }),
      cooldowns: {},
      suppression: 0,
      ap: 0,
      apOverride: isNum(tpl.ap) ? Math.max(0, Math.floor(tpl.ap)) : null,
      nextApPenalty: 0,
      evasionDebuffUntil: -1,
      // v0.28：过载机动（evasionBuff）；state.round <= evasionBuffUntil 时加 evasionBuffBonus
      evasionBuffUntil: -1,
      evasionBuffBonus: 0,
      turnPenalty: 0,
      overwatch: false,
      alwaysOverwatch: !!tpl.alwaysOverwatch,
      deepStrike: !!tpl.deepStrike,
      infiltrator: !!tpl.infiltrator,
      passThroughEnemy: !!tpl.passThroughEnemy, // v0.27：可穿过同层敌方单位所在格（穿格移动力 ×enemyPassCostMult）
      infantry: !!tpl.infantry,
      ship: !!tpl.ship,
      orbitalDefense: !!tpl.orbitalDefense,
      // v0.17：太空战机（接近命中加成 / 远离后对方命中降低 / 交叉火力支援）
      fighter: !!tpl.fighter,
      carrier: !!tpl.carrier,
      hangar: (tpl.hangar != null) ? Math.max(0, Math.floor(tpl.hangar)) : 0,
      carrierRepair: (tpl.carrierRepair != null) ? Math.max(0, tpl.carrierRepair) : 0,
      fighterTemplate: tpl.fighterTemplate || null,
      awayFrom: {},
      moveStart: null,
      // v0.20 跳帮：舰累计 Angel 近战 HP 伤害；Angel boarded 时不可选中；下回合舰毁。
      meleeDamage: 0,
      boarded: false,
      boardedShipUid: null,
      boardedBy: null,
      moved: false,
      moveCount: 0,
      shipFreeMovesUsed: 0,
      nextMeleeDiscount: 0, // v0.27：移动后下一次近战攻击的行动点折扣（成功移动时设为 rules.meleeMoveDiscount；任何其他行动/结束激活清零）
      steadyAim: isNum(tpl.steadyAim) ? Math.max(0, tpl.steadyAim) : 0,
      angelHuntPenalty: 0, // v0.26 圣印：本回合被圣骑圣裁命中 → 下次激活 AP 降低（最多 2，见 _applyAttack/startPhase）
      wreckTokens: [],
      done: true
    };
    return u;
  }

  function validateContent(content, scenario) {
    if (!content) throw new Error('内容为空');
    if (!scenario) throw new Error('想定不存在');
    if (!scenario.arenas || !Object.keys(scenario.arenas).length) throw new Error('想定没有任何战场');
    if (!content.terrains) throw new Error('缺少 terrains');
    var legend = {};
    Object.keys(content.terrains).forEach(function (id) {
      var t = content.terrains[id];
      if (t && t.char != null) {
        if (legend[t.char] && legend[t.char] !== id) throw new Error('地形字符冲突：' + t.char);
        legend[t.char] = id;
      }
      if (t && t.blocksLaser != null && typeof t.blocksLaser !== 'boolean') throw new Error('地形 ' + id + ' 的 blocksLaser 必须为布尔值');
    });
    Object.keys(content.abilities || {}).forEach(function (abId) {
      var ab = content.abilities[abId];
      if (ab && ab.groundOnly != null && typeof ab.groundOnly !== 'boolean') throw new Error('技能 ' + abId + ' 的 groundOnly 必须为布尔值');
      if (ab && ab.targetDomains != null) {
        if (!Array.isArray(ab.targetDomains)) throw new Error('技能 ' + abId + ' 的 targetDomains 必须为数组');
        ab.targetDomains.forEach(function (d) { if (['ground', 'air', 'space'].indexOf(d) < 0) throw new Error('技能 ' + abId + ' 的 targetDomains 含非法领域：' + d); });
      }
      if (ab && ab.bonusVs != null) {
        if (typeof ab.bonusVs !== 'object' || Array.isArray(ab.bonusVs)) throw new Error('技能 ' + abId + ' 的 bonusVs 必须是对象');
        Object.keys(ab.bonusVs).forEach(function (tid) { if (!isNum(ab.bonusVs[tid])) throw new Error('技能 ' + abId + ' 的 bonusVs.' + tid + ' 必须为数字'); });
      }
      if (ab && ab.friendlyFireWhen != null && typeof ab.friendlyFireWhen !== 'string') throw new Error('技能 ' + abId + ' 的 friendlyFireWhen 必须为模板 id 字符串');
    });
    // 模板内的技能引用
    Object.keys(content.units || {}).forEach(function (uid) {
      var tpl = content.units[uid];
      if (!tpl) return;
      (tpl.abilities || []).forEach(function (ab) {
        if (!content.abilities || !content.abilities[ab]) throw new Error('单位 ' + uid + ' 引用了未知技能 ' + ab);
      });
      if (!tpl.side || ['concord', 'apex'].indexOf(tpl.side) < 0) throw new Error('单位 ' + uid + ' 的 side 非法');
      var validDomains = { ground: true, air: true, space: true };
      if (tpl.domains != null) {
        if (!Array.isArray(tpl.domains) || !tpl.domains.length) throw new Error('单位 ' + uid + ' 的 domains 必须是非空数组');
        tpl.domains.forEach(function (d) {
          if (!validDomains[d]) throw new Error('单位 ' + uid + ' 的 domains 含非法领域：' + d);
        });
      }
      var ds = _domainsOf(tpl);
      if (tpl.domain != null && ds.indexOf(tpl.domain) < 0) throw new Error('单位 ' + uid + ' 的默认 domain 不在 domains 中');
      if (tpl.rapidSwitch != null && typeof tpl.rapidSwitch !== 'boolean') throw new Error('单位 ' + uid + ' 的 rapidSwitch 必须为布尔值');
      if (tpl.switchAPCost != null && (!isNum(tpl.switchAPCost) || tpl.switchAPCost < 0)) throw new Error('单位 ' + uid + ' 的 switchAPCost 必须为非负数字');
      if (tpl.airApPenalty != null && (!isNum(tpl.airApPenalty) || tpl.airApPenalty < 0)) throw new Error('单位 ' + uid + ' 的 airApPenalty 必须为非负数字');
      if (tpl.wreckOnDeath != null && typeof tpl.wreckOnDeath !== 'boolean') throw new Error('单位 ' + uid + ' 的 wreckOnDeath 必须为布尔值');
      if (tpl.deflectMissiles != null && typeof tpl.deflectMissiles !== 'boolean') throw new Error('单位 ' + uid + ' 的 deflectMissiles 必须为布尔值');
      (tpl.weapons || []).forEach(function (w, wi) {
        if (w.ammo != null && (!isNum(w.ammo) || w.ammo < 0 || Math.floor(w.ammo) !== w.ammo)) throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 ammo 必须是非负整数');
        if (w.laser != null && typeof w.laser !== 'boolean') throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 laser 必须为布尔值');
        if (w.antiAir != null && typeof w.antiAir !== 'boolean') throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 antiAir 必须为布尔值');
        if (w.missile != null && typeof w.missile !== 'boolean') throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 missile 必须为布尔值');
        if (w.splash != null && (!isNum(w.splash) || w.splash < 0)) throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 splash 必须为非负数字');
        if (w.splashRadius != null && (!isNum(w.splashRadius) || w.splashRadius < 0)) throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 splashRadius 必须为非负数字');
        if (w.recoil != null && (!isNum(w.recoil) || w.recoil < 0 || Math.floor(w.recoil) !== w.recoil)) throw new Error('单位 ' + uid + ' 武器 ' + (wi + 1) + ' 的 recoil 必须是非负整数');
      });
      if (tpl.evasionAura != null) {
        if (typeof tpl.evasionAura !== 'object') throw new Error('单位 ' + uid + ' 的 evasionAura 必须是对象');
        if (!isNum(tpl.evasionAura.penalty) || tpl.evasionAura.penalty < 0) throw new Error('单位 ' + uid + ' 的 evasionAura.penalty 必须为非负数字');
        if (tpl.evasionAura.radius != null && (!isNum(tpl.evasionAura.radius) || tpl.evasionAura.radius < 0)) throw new Error('单位 ' + uid + ' 的 evasionAura.radius 必须为非负数字');
      }
      if (tpl.footprints != null) {
        if (!Array.isArray(tpl.footprints) || !tpl.footprints.length) throw new Error('单位 ' + uid + ' 的 footprints 必须是非空数组');
        var fpCount = null;
        tpl.footprints.forEach(function (sh, si) {
          if (!sh || !Array.isArray(sh.cells) || !sh.cells.length) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' 缺少 cells');
          if (fpCount == null) fpCount = sh.cells.length;
          else if (sh.cells.length !== fpCount) throw new Error('单位 ' + uid + ' 的各队形格子数必须一致');
          var set = {}, hasRoot = false, cells = [];
          sh.cells.forEach(function (c) {
            if (!Array.isArray(c) || c.length < 2 || !isNum(c[0]) || !isNum(c[1])) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' cells 非法');
            var key = c[0] + ',' + c[1];
            if (set[key]) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' 有重复格 ' + key);
            set[key] = true; cells.push([Number(c[0]), Number(c[1])]);
            if (c[0] === 0 && c[1] === 0) hasRoot = true;
          });
          if (!hasRoot) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' 必须包含 [0,0] 锚点');
          // 6 邻接连通（axial 基本方向）
          var seen = {}, stack = [[0, 0]]; seen['0,0'] = true;
          while (stack.length) {
            var cur = stack.pop();
            [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].forEach(function (d) {
              var nk = (cur[0] + d[0]) + ',' + (cur[1] + d[1]);
              if (set[nk] && !seen[nk]) { seen[nk] = true; stack.push([cur[0] + d[0], cur[1] + d[1]]); }
            });
          }
          if (Object.keys(seen).length !== cells.length) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' 不是全部相邻连通');
        });
        if (tpl.shape != null && (!isNum(tpl.shape) || !tpl.footprints[tpl.shape])) throw new Error('单位 ' + uid + ' 的 shape 索引非法');
      }
    });
    // 战场
    Object.keys(scenario.arenas).forEach(function (aid) {
      var a = scenario.arenas[aid];
      if (!a.type) throw new Error('战场 ' + aid + ' 缺少 type');
      if (!(a.width > 0) || !(a.height > 0)) throw new Error('战场 ' + aid + ' 尺寸非法');
      if (!Array.isArray(a.map) || a.map.length !== a.height) throw new Error('战场 ' + aid + ' 地图行数不等于 height');
      for (var y = 0; y < a.height; y++) {
        if (typeof a.map[y] !== 'string' || a.map[y].length !== a.width) throw new Error('战场 ' + aid + ' 第 ' + (y + 1) + ' 行长度不等于 width');
        for (var x = 0; x < a.width; x++) {
          var ch = a.map[y][x];
          if (!legend[ch]) throw new Error('战场 ' + aid + ' 第 ' + (y + 1) + ' 行出现未定义地形字符「' + ch + '」');
        }
      }
      (a.units || []).forEach(function (ud, i) {
        if (!content.units[ud.type]) throw new Error('战场 ' + aid + ' 第 ' + (i + 1) + ' 个单位引用了未知模板 ' + ud.type);
        if (ud.domain != null && _domainsOf(content.units[ud.type]).indexOf(ud.domain) < 0) {
          throw new Error('战场 ' + aid + ' 第 ' + (i + 1) + ' 个单位的初始领域不在模板 domains 中');
        }
      });
      (a.objectives || []).forEach(function (o) {
        if (o.x < 0 || o.y < 0 || o.x >= a.width || o.y >= a.height) throw new Error('战场 ' + aid + ' 据点 ' + (o.id || o.name) + ' 越界');
      });
      ['concord', 'apex'].forEach(function (s) {
        var es = (a.entry && a.entry[s]) || [];
        es.forEach(function (e) {
          if (e[0] < 0 || e[1] < 0 || e[0] >= a.width || e[1] >= a.height) throw new Error('战场 ' + aid + ' 的入场格越界');
        });
      });
    });
    // 预备队
    Object.keys(scenario.reserves || {}).forEach(function (s) {
      (scenario.reserves[s] || []).forEach(function (tid) {
        var tpl = content.units[tid];
        if (!tpl) throw new Error('预备队引用未知单位 ' + tid);
        if (tpl.side !== s) throw new Error('预备队 ' + tid + ' 的阵营与 ' + s + ' 不符');
      });
    });
    // 战区增援通道引用
    var routes = scenario.campaign && scenario.campaign.reinforceRoutes;
    if (routes) {
      Object.keys(routes).forEach(function (s) {
        var r = routes[s];
        if (!r) return;
        var a = scenario.arenas[r.arena];
        if (!a) return; // 单战场时允许残留
        if (!(a.objectives || []).some(function (o) { return o.id === r.objective; })) {
          throw new Error('增援通道引用了不存在的据点 ' + r.objective);
        }
      });
    }
  }

  function _validateDeployment(state, arena) {
    // v0.5：真实跨格。一个六角格只能属于一个单位；footprint 全部在界内、可通行、互不重叠。
    var owner = {};
    arena.units.forEach(function (u) {
      if (!_arenaAcceptsDomain(arena, u.domain)) throw new Error('战场 ' + arena.id + ' 的 ' + u.name + ' 当前形态 ' + u.domain + ' 不能存在于该类型战场');
      var cells = _unitCells(u);
      cells.forEach(function (c) {
        if (!inBounds(arena, c.x, c.y)) throw new Error('战场 ' + arena.id + ' 的 ' + u.name + ' 的占格越界 (' + c.x + ',' + c.y + ')');
        if (u.domain === 'ground') {
          var t = _getTerrainDef(state, arena, c.x, c.y);
          if (!t || t.passable === false) throw new Error('战场 ' + arena.id + ' 的 ' + u.name + ' 部署在不可进入地形 (' + c.x + ',' + c.y + ')');
        }
        var k = _placeLayer(u.domain) + ':' + keyOf(c.x, c.y);
        if (owner[k] && owner[k].uid !== u.uid) throw new Error('战场 ' + arena.id + ' 的 (' + c.x + ',' + c.y + ') 同层被多个单位占格（' + owner[k].name + ' / ' + u.name + '）');
        owner[k] = u;
      });
    });
  }

  function createGame(content, scenarioId, options) {
    options = options || {};
    var scenario = typeof scenarioId === 'object' && scenarioId ? scenarioId : (content.scenarios || []).find(function (s) { return s.id === scenarioId; });
    if (!scenario) throw new Error('想定不存在：' + scenarioId);
    validateContent(content, scenario);
    var rules = Object.assign({
      baseAP: 2,
      stackingMode: 'slots',
      hexCapacity: 2,
      facingArcs: true,
      losEnabled: true,
      coverPenalty: 8,
      overwatchEnabled: true,
      overwatchPenalty: 10,
      suppressionEnabled: true,
      suppressionPenalty: 5,
      suppressionDecay: 1,
      airMaxAltitude: 3,
      cpPerRound: 2,
      cpCap: 6,
      reinforceCP: 1,
      maxReinforcePerRound: 1
    }, content.rules || {}, scenario.rules || {});
    var campaign = Object.assign({ maxRounds: 8, vpToWin: 6, startCP: { concord: 2, apex: 2 } }, scenario.campaign || {});
    campaign.startCP = Object.assign({ concord: 2, apex: 2 }, campaign.startCP || {});
    var seed = isNum(options.seed) ? (options.seed >>> 0) : 1;
    if (seed === 0) seed = 1;
    var state = {
      content: content,
      scenario: scenario,
      scenarioId: scenario.id,
      rules: rules,
      campaign: campaign,
      seed: seed,
      rng: seed,
      round: 1,
      phaseIndex: 0,
      phase: '',
      arenaOrder: Object.keys(scenario.arenas),
      activeSide: 'apex',
      arenas: {},
      cp: { concord: campaign.startCP.concord || 0, apex: campaign.startCP.apex || 0 },
      vp: { concord: 0, apex: 0 },
      reserves: {
        concord: ((scenario.reserves && scenario.reserves.concord) || []).slice(),
        apex: ((scenario.reserves && scenario.reserves.apex) || []).slice()
      },
      reinforceUsed: { concord: 0, apex: 0 },
      pendingWrecks: [],
      layerCleared: {},
      beams: [],
      beamCounter: 0,
      missions: [],
      missionCounter: 0,
      winner: null,
      endReason: '',
      log: [],
      stats: {
        concord: { kills: 0, losses: 0, orbitalStrikes: 0, orbitalLasers: 0, wrecksPushed: 0, reinforcements: 0, vp: 0, commandNodesLost: 0, dispatches: 0 },
        apex: { kills: 0, losses: 0, orbitalStrikes: 0, orbitalLasers: 0, wrecksPushed: 0, reinforcements: 0, vp: 0, flagshipLost: 0, interceptions: 0 },
        autoWrecks: 0
      },
      uidCounter: 0,
      wreckCounter: 0,
      humanSides: (options.humanSides || []).slice(),
      doctrine: options.doctrine || (campaign.aiDoctrines || {}),
      quiet: !!options.quiet
    };
    // 地图字符表
    var legend = {};
    Object.keys(content.terrains).forEach(function (id) {
      var t = content.terrains[id];
      if (t && t.char != null) legend[t.char] = id;
    });
    // 构建战场
    state.arenaOrder.forEach(function (aid) {
      var def = scenario.arenas[aid];
      var terrain = [];
      for (var y = 0; y < def.height; y++) {
        var row = [];
        for (var x = 0; x < def.width; x++) row.push(legend[def.map[y][x]]);
        terrain.push(row);
      }
      var arena = {
        id: aid,
        type: def.type,
        name: def.name || (PHASE_NAMES[def.type] || aid) + '战场',
        width: def.width,
        height: def.height,
        terrain: terrain,
        objectives: (def.objectives || []).map(function (o) { return Object.assign({ destroyed: false }, o); }),
        units: [],
        entry: {},
        initiative: (def.initiative === 'concord' || def.initiative === 'apex') ? def.initiative : 'apex',
        desc: def.desc || ''
      };
      ['concord', 'apex'].forEach(function (s) {
        arena.entry[s] = ((def.entry && def.entry[s]) || []).map(function (e) { return [e[0], e[1]]; });
      });
      state.arenas[aid] = arena;
      (def.units || []).forEach(function (ud) {
        arena.units.push(_makeUnit(state, arena, ud.type, { x: ud.x, y: ud.y, facing: ud.facing, altitude: ud.altitude, domain: ud.domain, shape: ud.shape }));
      });
      arena.commandNodeExpected = arena.units.some(function (u) { return u.side === 'concord' && u.commandNode; });
      arena.flagshipExpected = arena.units.some(function (u) { return u.side === 'apex' && u.flagship; });
      _validateDeployment(state, arena);
    });
    // 初始阶段
    state.phaseIndex = 0;
    state.phase = state.arenaOrder[0];
    _log(state, '战役开始：' + (scenario.name || '未命名想定'), { type: 'system' });
    startPhase(state);
    if (!checkVictory(state)) advanceTurn(state);
    return state;
  }

  // ---------------------------------------------------------------- 查询
  function getRules(state) { return state.rules; }
  function getScenario(state) { return state.scenario; }
  function getArena(state, id) { return state.arenas[id] || null; }
  function getCurrentArena(state) { return state.arenas[state.phase] || null; }
  function getArenaOrder(state) { return state.arenaOrder.slice(); }
  function getUnit(state, uid) {
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var units = state.arenas[state.arenaOrder[i]].units;
      for (var j = 0; j < units.length; j++) if (units[j].uid === uid) return units[j];
    }
    return null;
  }
  function getUnitAt(state, arenaId, x, y) {
    var arena = state.arenas[arenaId];
    if (!arena) return [];
    return arena.units.filter(function (u) { return _unitCells(u).some(function (c) { return c.x === x && c.y === y; }); });
  }
  function getReadyUnits(state, side) {
    if (state.winner) return [];
    side = side || state.activeSide;
    var arena = getCurrentArena(state);
    if (!arena) return [];
    // v0.26：AP0 但本回合尚未移动 → 仍可行动（0AP 技能/转向/结束；旧版“委以重任”等设计保留）。
    return arena.units.filter(function (u) { return u.side === side && !u.done && !u.boarded && (u.ap > 0 || !u.moved || _hasFreeMove(state, u)); });
  }
  function getTerrain(state, arenaId, x, y) {
    var arena = state.arenas[arenaId];
    if (!arena) return null;
    return _getTerrainDef(state, arena, x, y);
  }
  function getHexOccupancy(state, arenaId, x, y) {
    var arena = state.arenas[arenaId];
    var units = (arena ? arena.units : []).filter(function (u) {
      return _unitCells(u).some(function (c) { return c.x === x && c.y === y; });
    });
    return { used: units.length, cap: 1, mode: 'single', units: units };
  }
  function _objectiveVp(o) {
    // v0.13：被断点破坏的据点不再失效，只是收益减半（向上取整，至少 1）。
    var vp = o.vp == null ? 1 : o.vp;
    return o.destroyed ? Math.max(1, Math.ceil(vp / 2)) : vp;
  }
  function _objectiveController(state, arena, obj) {
    // v0.13：受损据点仍可占领；收益在结算时用 _objectiveVp。
    var sides = {};
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.mission) continue; // 临时任务单位不占据点
      if (_unitCells(u).some(function (c) { return c.x === obj.x && c.y === obj.y; })) sides[u.side] = true;
    }
    var keys = Object.keys(sides);
    if (!keys.length) return null;
    if (keys.length === 1) return keys[0];
    return 'contested';
  }
  function getObjectiveStatuses(state, arenaId) {
    var arena = state.arenas[arenaId];
    if (!arena) return [];
    return arena.objectives.map(function (o) {
      return {
        id: o.id, name: o.name || '据点', x: o.x, y: o.y, vp: o.vp == null ? 1 : o.vp,
        destroyed: !!o.destroyed, effectiveVp: _objectiveVp(o),
        controller: _objectiveController(state, arena, o)
      };
    });
  }
  function getVP(state) { return state.vp; }
  function getOrbitalControl(state) {
    var arena = state.arenas.orbit || null;
    var power = { concord: 0, apex: 0 };
    if (arena) {
      for (var i = 0; i < arena.units.length; i++) {
        var u = arena.units[i];
        power[u.side] += (u.orbitPower || 0);
      }
    }
    var side = null;
    if (power.concord > power.apex) side = 'concord';
    else if (power.apex > power.concord) side = 'apex';
    return { side: side, power: power };
  }
  // ---------------------------------------------------------------- v0.6 指挥链 / 增派 / 遭遇战
  function _layerRank(layer) { return layer === 'orbit' ? 0 : (layer === 'theater' ? 1 : (layer === 'tactical' ? 2 : 9)); }
  function _arenaForLayer(state, layer) {
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var a = state.arenas[state.arenaOrder[i]];
      if (a && a.type === layer) return a;
    }
    return null;
  }
  function _hasMissionFor(state, layer) {
    return (state.missions || []).some(function (m) { return m.targetLayer === layer; });
  }
  // 指挥链状态：每层 expected/hasNode/lost；旗舰是否损失；命中惩罚；帝国轨道技能是否被禁用。
  function getCommandStatus(state) {
    var layers = {
      orbit: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] },
      theater: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] },
      tactical: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] }
    };
    var flagshipLost = false;
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      if (!arena || !layers[arena.type]) return;
      var nodes = arena.units.filter(function (u) { return u.side === 'concord' && u.commandNode && !u.mission; });
      layers[arena.type] = {
        arenaId: aid, expected: !!arena.commandNodeExpected, hasNode: nodes.length > 0,
        lost: !!arena.commandNodeExpected && nodes.length === 0, nodeUids: nodes.map(function (u) { return u.uid; })
      };
      if (arena.flagshipExpected && !arena.units.some(function (u) { return u.side === 'apex' && u.flagship; })) flagshipLost = true;
    });
    var cfg = (state.rules && state.rules.command) || {};
    var cc = {
      orbit: cfg.orbit || { hit: 0, cascade: { theater: -5, tactical: -5 }, orbitalDisabled: true },
      theater: cfg.theater || { hit: -10, cascade: { tactical: -5 } },
      tactical: cfg.tactical || { hit: -10, cascade: {} },
      flagship: cfg.flagship || { apexHit: -8 }
    };
    var hitPenalty = { concord: { orbit: 0, theater: 0, tactical: 0 }, apex: 0 };
    var orbitalDisabled = false;
    ['orbit', 'theater', 'tactical'].forEach(function (layer) {
      if (!layers[layer].lost) return;
      var lc = cc[layer] || {};
      hitPenalty.concord[layer] += (lc.hit || 0);
      if (lc.orbitalDisabled !== false && layer === 'orbit') orbitalDisabled = true;
      Object.keys(lc.cascade || {}).forEach(function (lower) {
        if (hitPenalty.concord[lower] != null) hitPenalty.concord[lower] += Number(lc.cascade[lower]) || 0;
      });
    });
    if (flagshipLost) hitPenalty.apex = Number((cc.flagship && cc.flagship.apexHit) != null ? cc.flagship.apexHit : -8);
    return { layers: layers, flagshipLost: flagshipLost, hitPenalty: hitPenalty, orbitalDisabled: orbitalDisabled };
  }
  function _commandHitPenalty(state, side, arenaId) {
    var st = getCommandStatus(state);
    if (side === 'concord') {
      var arena = state.arenas[arenaId];
      var layer = arena ? arena.type : '';
      return st.hitPenalty.concord[layer] || 0;
    }
    if (side === 'apex') return st.hitPenalty.apex || 0;
    return 0;
  }
  function getMissions(state) {
    return (state.missions || []).map(function (m) {
      return Object.assign({}, m, { remaining: Math.max(0, (m.arrivalRound || 0) - state.round) });
    });
  }
  function getDispatchInfo(state, uid) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, reason: got.error, targets: [] };
    var unit = got.unit;
    if (!unit.commandNode || unit.mission) return { ok: false, reason: '只有存活的帝国指挥节点才能增派指挥节点', targets: [] };
    var arena = state.arenas[unit.arenaId];
    var sourceLayer = arena ? arena.type : '';
    var status = getCommandStatus(state);
    var targets = [];
    ['theater', 'tactical'].forEach(function (layer) {
      if (_layerRank(layer) <= _layerRank(sourceLayer)) return;
      var ta = _arenaForLayer(state, layer);
      if (!ta || !ta.commandNodeExpected) return;
      if (!status.layers[layer].lost) return;
      if (_hasMissionFor(state, layer)) return;
      targets.push({ layer: layer, label: PHASE_NAMES[layer] || layer, arenaId: ta.id, remaining: 0 });
    });
    return { ok: targets.length > 0, reason: targets.length ? '' : '没有可增派的低层级（需该层已失去指挥节点且没有正在进行的增派）', targets: targets, maxEscorts: 2, baseCP: 2, escortCP: 1, apCost: 1, sourceLayer: sourceLayer };
  }
  function _findMissionAnchor(state, arena, side, footprint, domain, near) {
    var cands = [];
    var entry = (arena.entry && arena.entry[side]) || [];
    /** 遭遇战：让拦截者/护航围绕临时指挥车出现，而非各自出生在遥远边缘。 */
    if (near) {
      for (var ny = 0; ny < arena.height; ny++) for (var nx = 0; nx < arena.width; nx++) cands.push({ x: nx, y: ny });
      cands.sort(function (a, b) { return hexDistance(near.x, near.y, a.x, a.y) - hexDistance(near.x, near.y, b.x, b.y); });
      for (var k = 0; k < cands.length; k++) {
        if (hexDistance(near.x, near.y, cands[k].x, cands[k].y) > (near.maxDist == null ? 4 : near.maxDist)) break;
        if (_canPlaceFootprint(state, arena, cands[k].x, cands[k].y, footprint, side, domain, null)) return cands[k];
      }
      return null;
    }
    entry.forEach(function (e) { cands.push({ x: e[0], y: e[1] }); });
    for (var y = 0; y < arena.height; y++) for (var x = 0; x < arena.width; x++) cands.push({ x: x, y: y });
    for (var i = 0; i < cands.length; i++) {
      if (_canPlaceFootprint(state, arena, cands[i].x, cands[i].y, footprint, side, domain, null)) return cands[i];
    }
    return null;
  }
  function _spawnMissionUnit(state, arena, type, side, domain, missionId, near) {
    var tpl = state.content.units && state.content.units[type];
    if (!tpl) return null;
    var fp = _templateFootprint(tpl);
    var pos = _findMissionAnchor(state, arena, side, fp, domain, near);
    if (!pos) return null;
    var cx = Math.floor((arena.width - 1) / 2), cy = Math.floor((arena.height - 1) / 2);
    var facing = directionBetween(pos.x, pos.y, cx, cy);
    var u = _makeUnit(state, arena, type, { side: side, x: pos.x, y: pos.y, facing: facing, domain: domain });
    u.mission = true;
    u.missionId = missionId;
    u.commandNode = false;
    u.flagship = false;
    u.ap = 0;
    u.done = false;
    u.overwatch = false;
    u.weaponUsed = u.weapons.map(function () { return false; });
    arena.units.push(u);
    return u;
  }
  function _removeMissionUnits(state, mission, keepUid) {
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      for (var i = arena.units.length - 1; i >= 0; i--) {
        var u = arena.units[i];
        if (u.mission && u.missionId === mission.id && u.uid !== keepUid) arena.units.splice(i, 1);
      }
    });
  }
  function _resolveMissions(state, arena) {
    if (!state.missions || !state.missions.length) return;
    var layer = arena.type;
    var list = state.missions.slice();
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.targetLayer !== layer || state.round < m.arrivalRound) continue;
      var idx = state.missions.indexOf(m);
      if (idx < 0) continue;
      if (m.status === 'encounter') {
        var cmd = getUnit(state, m.commandUid);
        var success = false;
        if (cmd && cmd.hp > 0) {
          if (m.targetLayer === 'tactical') {
            cmd.commandNode = true;
            cmd.mission = false;
            cmd.missionId = null;
            success = true;
          } else {
            var dest = _arenaForLayer(state, m.targetLayer);
            var pos = dest ? _findMissionAnchor(state, dest, cmd.side, cmd.footprint, cmd.domain) : null;
            if (dest && pos) {
              var oldArena = state.arenas[cmd.arenaId];
              var oi = oldArena.units.indexOf(cmd);
              if (oi >= 0) oldArena.units.splice(oi, 1);
              cmd.x = pos.x; cmd.y = pos.y; cmd.arenaId = dest.id;
              cmd.commandNode = true;
              cmd.mission = false;
              cmd.missionId = null;
              cmd.ap = _maxAPFor(state, cmd);
              cmd.done = false;
              cmd.overwatch = false;
              dest.units.push(cmd);
              success = true;
            }
          }
        }
        _removeMissionUnits(state, m, success ? cmd.uid : null);
        if (success) {
          _log(state, '【增派】指挥节点已抵达' + (PHASE_NAMES[m.targetLayer] || m.targetLayer) + '层，指挥链恢复', { type: 'ability', side: 'concord' });
        } else {
          _log(state, '【增派】护送失败：临时指挥车被击毁，' + (PHASE_NAMES[m.targetLayer] || m.targetLayer) + '层指挥链仍中断', { type: 'ability', side: 'apex' });
        }
      } else {
        var ta = _arenaForLayer(state, m.targetLayer);
        if (ta) {
          var node = _spawnMissionUnit(state, ta, 'concord_cmd', 'concord', 'ground', m.id);
          if (node) {
            node.mission = false;
            node.missionId = null;
            node.commandNode = true;
            node.ap = _maxAPFor(state, node);
            node.done = false;
            state.stats.concord.dispatches = (state.stats.concord.dispatches || 0);
            _log(state, '【增派】新的指挥节点抵达' + (PHASE_NAMES[m.targetLayer] || m.targetLayer) + '层，指挥链恢复', { type: 'ability', side: 'concord' });
          } else {
            _log(state, '【增派】新的指挥节点无法进入' + (PHASE_NAMES[m.targetLayer] || m.targetLayer) + '层（无合法落点）', { type: 'ability' });
          }
        }
      }
      var mi = state.missions.indexOf(m);
      if (mi >= 0) state.missions.splice(mi, 1);
    }
  }
  function dispatchCommand(state, uid, targetLayer, escorts) {
    var info = getDispatchInfo(state, uid);
    if (!info.ok) return { ok: false, error: info.reason };
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    var target = info.targets.filter(function (t) { return t.layer === targetLayer; })[0];
    if (!target) return { ok: false, error: '该层不是可增派的目标（需是已失去指挥节点的低层级）' };
    escorts = Number(escorts) || 0;
    if (escorts < 0 || escorts > info.maxEscorts) return { ok: false, error: '护送数量只能 0~' + info.maxEscorts };
    if ((state.cp[unit.side] || 0) < info.baseCP + escorts * info.escortCP) return { ok: false, error: '指挥点不足（需要 ' + (info.baseCP + escorts * info.escortCP) + '）' };
    if (unit.ap < info.apCost) return { ok: false, error: '行动点不足' };
    var missionId = 'm' + (++state.missionCounter);
    var m = {
      id: missionId, sourceUid: unit.uid, sourceLayer: info.sourceLayer, targetLayer: targetLayer,
      escorts: escorts, arrivalRound: state.round + 2, status: 'pending', intercepted: false,
      commandUid: null, escortUids: [], interceptorUids: [], encounterArena: null, chance: 0, roll: 0
    };
    unit.ap -= info.apCost;
    state.cp[unit.side] -= info.baseCP + escorts * info.escortCP;
    // 联合体在高层级占优才可能察觉：轨道=制轨权；战区=控制据点数量更多。60%。
    var advantage = false;
    if (info.sourceLayer === 'orbit') advantage = getOrbitalControl(state).side === 'apex';
    else if (info.sourceLayer === 'theater') {
      var sts = getObjectiveStatuses(state, 'theater');
      var ac = 0, cc = 0;
      sts.forEach(function (s) { if (s.controller === 'apex') ac++; else if (s.controller === 'concord') cc++; });
      advantage = ac > cc;
    }
    m.chance = advantage ? 0.6 : 0;
    m.roll = rand(state);
    var tactical = state.arenas.tactical || null;
    if (advantage && tactical && m.roll < m.chance) {
      var cmd = _spawnMissionUnit(state, tactical, 'concord_cmd', 'concord', 'ground', missionId, {
        x: Math.floor((tactical.width - 1) / 2), y: Math.floor((tactical.height - 1) / 2), maxDist: 99
      });
      if (cmd) {
        var escUids = [];
        for (var e = 0; e < escorts; e++) {
          var f = _spawnMissionUnit(state, tactical, 'concord_spacefighter', 'concord', 'air', missionId, { x: cmd.x, y: cmd.y, maxDist: 4 });
          if (!f) f = _spawnMissionUnit(state, tactical, 'concord_spacefighter', 'concord', 'air', missionId);
          if (f) escUids.push(f.uid);
        }
        var intUids = [];
        for (var k = 0; k < 2; k++) {
          var it = _spawnMissionUnit(state, tactical, 'apex_interceptor', 'apex', 'air', missionId, { x: cmd.x, y: cmd.y, maxDist: 4 });
          if (it) intUids.push(it.uid);
        }
        m.intercepted = true;
        m.status = 'encounter';
        m.commandUid = cmd.uid;
        m.escortUids = escUids;
        m.interceptorUids = intUids;
        m.encounterArena = 'tactical';
        m.commandUid = cmd.uid;
        state.stats.apex.interceptions = (state.stats.apex.interceptions || 0) + 1;
        _log(state, '【增派】' + SIDE_NAMES.concord + '向' + (PHASE_NAMES[targetLayer] || targetLayer) + '层增派指挥节点，被' + SIDE_NAMES.apex + '察觉：战术层遭遇战！护送指挥车存活至第 ' + m.arrivalRound + ' 轮目标层阶段即可恢复指挥链', { type: 'ability', side: 'apex' });
      } else {
        m.status = 'pending';
        _log(state, '【增派】' + SIDE_NAMES.concord + '向' + (PHASE_NAMES[targetLayer] || targetLayer) + '层增派指挥节点（遭遇战无法布置，按到达处理）', { type: 'ability', side: 'concord' });
      }
    } else {
      _log(state, '【增派】' + SIDE_NAMES.concord + '向' + (PHASE_NAMES[targetLayer] || targetLayer) + '层增派指挥节点；未被察觉，预计第 ' + m.arrivalRound + ' 轮到达', { type: 'ability', side: 'concord' });
    }
    if (!m.intercepted) m.status = 'pending';
    state.missions.push(m);
    state.stats.concord.dispatches = (state.stats.concord.dispatches || 0) + 1;
    postAction(state, unit);
    return { ok: true, missionId: missionId, intercepted: m.intercepted, targetLayer: targetLayer, arrivalRound: m.arrivalRound, escorts: escorts, chance: m.chance, roll: m.roll };
  }
  function getPendingWrecks(state) { return state.pendingWrecks; }
  function getReserves(state, side) { return (state.reserves && state.reserves[side]) || []; }

  // ---------------------------------------------------------------- 占格 / 路径
  function _findEnemyAt(arena, side, x, y) {
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.x === x && u.y === y && u.side !== side) return u;
    }
    return null;
  }
  // v0.5：一个单位的 footprint（相对锚点 [0,0] 的 cells）在某个锚点上的绝对格。
  // footprints[].cells 是相对锚点的 axial 偏移 (dq,dr)：邻居 (1,0),(-1,0),(0,1),(0,-1),(1,-1),(-1,1)。
  function _cellsAt(x, y, footprint) {
    var fp = footprint && footprint.length ? footprint : [[0, 0]];
    var a = offsetToCube(x, y);
    return fp.map(function (c) { return cubeToOffset(a.q + c[0], a.r + c[1]); });
  }
  function _unitCells(u) { return _cellsAt(u.x, u.y, u.footprint); }
  function _unitMinDistance(a, b) {
    var ca = _unitCells(a), cb = _unitCells(b), best = 99;
    for (var i = 0; i < ca.length; i++) for (var j = 0; j < cb.length; j++) {
      var d = hexDistance(ca[i].x, ca[i].y, cb[j].x, cb[j].y);
      if (d < best) best = d;
    }
    return best;
  }
  function _hexToUnitMinDistance(cx, cy, u) {
    var cells = _unitCells(u), best = 99;
    for (var i = 0; i < cells.length; i++) {
      var d = hexDistance(cx, cy, cells[i].x, cells[i].y);
      if (d < best) best = d;
    }
    return best;
  }
  // v0.7：占位分层。air 与 ground 可共享同一格（任意双方）；air-air / ground-ground 仍不叠；space 独立。
  function _placeLayer(domain) { return domain === 'air' ? 'air' : (domain === 'space' ? 'space' : 'ground'); }
  function _unitAtCell(arena, x, y, excludeUid, domain) {
    var lay = domain ? _placeLayer(domain) : null;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.boarded) continue;
      if (excludeUid && u.uid === excludeUid) continue;
      if (lay && _placeLayer(u.domain) !== lay) continue;
      if (_unitCells(u).some(function (c) { return c.x === x && c.y === y; })) return u;
    }
    return null;
  }
  // 核心占位：footprint 全部格在界内/可通行/无同层其他单位。air 可叠 ground；一 hex 一层一单位。
  // allowFriendly：v0.7 移动 BFS 的"经过格"可穿过同层友军（不能停在上面；终点仍用 allowFriendly=false 校验）。
  function _unitsAtCell(arena, x, y, excludeUid, domain) {
    var out = [], lay = domain ? _placeLayer(domain) : null;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.boarded) continue;
      if (excludeUid && u.uid === excludeUid) continue;
      if (lay && _placeLayer(u.domain) !== lay) continue;
      if (_unitCells(u).some(function (c) { return c.x === x && c.y === y; })) out.push(u);
    }
    return out;
  }
  function _canPlaceFootprint(state, arena, x, y, footprint, prioritySide, domain, excludeUid, allowFriendly, allowInfiltrate, allowEnemyPass) {
    var cells = _cellsAt(x, y, footprint);
    for (var i = 0; i < cells.length; i++) {
      var cx = cells[i].x, cy = cells[i].y;
      if (!inBounds(arena, cx, cy)) return false;
      if (domain === 'ground') {
        var t = _getTerrainDef(state, arena, cx, cy);
        if (!t || t.passable === false) return false;
      }
      var occs = _unitsAtCell(arena, cx, cy, excludeUid, domain);
      if (occs.length) {
        if (allowFriendly && occs.length === 1 && occs[0].side === prioritySide) continue; // 穿过友军
        // v0.12：合成人/Angel 只能钻进“恰好 1 个敌方步兵”的格；已有步兵+另一合成人时不能再叠第三个。
        if (allowInfiltrate && domain === 'ground' && occs.length === 1 && occs[0].infantry && occs[0].side !== prioritySide) continue;
        // v0.27：passThroughEnemy（天使之羽）移动经过格可穿过同层敌方单位所在格（终点仍由 _canPlaceUnit 过滤，不能停在非步兵敌格）。
        if (allowEnemyPass) {
          var hasEnemyOcc = false;
          for (var k = 0; k < occs.length; k++) if (occs[k].side !== prioritySide) { hasEnemyOcc = true; break; }
          if (hasEnemyOcc) continue;
        }
        return false;
      }
    }
    return true;
  }
  function _templateFootprint(tpl, shapeIndex) {
    var shapes = (tpl && tpl.footprints) || [];
    if (!shapes.length) return [[0, 0]];
    var i = (shapeIndex != null && shapes[shapeIndex]) ? Number(shapeIndex) : ((tpl.shape != null && shapes[tpl.shape]) ? Number(tpl.shape) : 0);
    return (shapes[i].cells || [[0, 0]]).map(function (c) { return [Number(c[0]), Number(c[1])]; });
  }
  function _canPlaceUnit(state, arena, x, y, side, size, domain, excludeUid, footprint, allowInfiltrate) {
    var fp = footprint;
    if (!fp) {
      if (excludeUid) {
        var ex = arena.units.filter(function (u) { return u.uid === excludeUid; })[0];
        if (ex && ex.footprint) fp = ex.footprint;
      }
      if (!fp) fp = [[0, 0]];
    }
    return _canPlaceFootprint(state, arena, x, y, fp, side, domain, excludeUid, false, allowInfiltrate);
  }
  function _dijkstra(state, arena, unit) {
    var dist = {}, prev = {}, prevDir = {};
    var sk = keyOf(unit.x, unit.y);
    dist[sk] = 0;
    var open = [sk], visited = {};
    var maxCost = _unitMoveOf(unit);
    while (open.length) {
      // 线性找最小（地图很小，足够快）
      var bi = 0;
      for (var i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
      var k = open.splice(bi, 1)[0];
      if (visited[k]) continue;
      visited[k] = true;
      var cur = parseKey(k);
      var c = dist[k];
      for (var d = 0; d < 6; d++) {
        var nb = neighbor(cur.x, cur.y, d);
        if (!inBounds(arena, nb.x, nb.y)) continue;
        // 经过格允许穿过同层友军；终点是否可停由 getReachable/_movePlan 过滤（不能停在友军上）。
        if (!_canPlaceFootprint(state, arena, nb.x, nb.y, unit.footprint, unit.side, unit.domain, unit.uid, true, !!unit.infiltrator, !!unit.passThroughEnemy)) continue;
        var t = _getTerrainDef(state, arena, nb.x, nb.y);
        var stepCost;
        if (unit.domain === 'ground') {
          stepCost = Math.max(1, isNum(t && t.moveCost) ? t.moveCost : 1);
        } else {
          stepCost = 1;
        }
        // v0.27：进入含同层敌方单位的格子 → 该步移动力 ×rules.enemyPassCostMult（只对 passThroughEnemy；其他单位到不了这里）。
        if (unit.passThroughEnemy) {
          var passMult = (state.rules && isNum(state.rules.enemyPassCostMult)) ? state.rules.enemyPassCostMult : 2;
          var targetCells = _cellsAt(nb.x, nb.y, unit.footprint);
          var enemyHere = false;
          for (var pe = 0; pe < targetCells.length && !enemyHere; pe++) {
            var occAt = _unitsAtCell(arena, targetCells[pe].x, targetCells[pe].y, unit.uid, unit.domain);
            for (var po = 0; po < occAt.length; po++) if (occAt[po].side !== unit.side) { enemyHere = true; break; }
          }
          if (enemyHere) stepCost = Math.max(1, roundInt(stepCost * Math.max(1, passMult)));
        }
        var nc = c + stepCost;
        if (nc > maxCost) continue;
        var nk = keyOf(nb.x, nb.y);
        if (dist[nk] == null || nc < dist[nk]) {
          dist[nk] = nc;
          prev[nk] = k;
          prevDir[nk] = d;
          open.push(nk);
        }
      }
    }
    return { dist: dist, prev: prev, prevDir: prevDir };
  }
  function _isActiveUnit(state, uid) {
    if (state.winner) return { error: '对局已经结束' };
    var unit = getUnit(state, uid);
    if (!unit) return { error: '单位不存在' };
    if (unit.boarded) return { error: '正在跳帮中，无法行动' };
    if (unit.arenaId !== state.phase) return { error: '只能操作当前阶段的战场' };
    if (unit.side !== state.activeSide) return { error: '还没轮到该方行动' };
    if (unit.done) return { error: '该单位本阶段已行动完毕' };
    // v0.26：移动耗 AP；仅战舰每回合前 shipFreeMoves 次移动免费。AP 用尽但本回合尚未移动 → 仍可做 0AP 行动（如委以重任/0AP 转场/转向）；已移动且 AP 用尽（无免费舰移）→ 激活结束。
    if (unit.ap <= 0 && unit.moved && !_hasFreeMove(state, unit)) return { error: '该单位没有行动点' };
    return { unit: unit };
  }
  // v0.26 移动 AP：非舰每次 1 AP；战舰每回合前 N 次免费（默认 1），之后每次 1 AP。
  function _moveAPCost(state, unit) {
    var c = state.rules && state.rules.moveAPCost != null ? state.rules.moveAPCost : 1;
    return Math.max(0, isNum(c) ? Math.floor(c) : 1);
  }
  function _shipFreeMoveLimit(state) {
    var n = state.rules && state.rules.shipFreeMoves != null ? state.rules.shipFreeMoves : 1;
    return Math.max(0, isNum(n) ? Math.floor(n) : 1);
  }
  function _hasFreeMove(state, unit) {
    if (!unit || !unit.ship || unit.boarded) return false;
    return (unit.shipFreeMovesUsed || 0) < _shipFreeMoveLimit(state);
  }
  // v0.26：AP0 时是否还有“0 AP 行动”可做（委以重任、0AP 转场、0AP 武器）。没有才自动结束。
  function _hasZeroAPAction(state, unit) {
    if (!unit || unit.done) return false;
    try {
      var legal = getLegalAbilities(state, unit.uid) || [];
      for (var i = 0; i < legal.length; i++) {
        var info = legal[i];
        if (!info || !info.ok) continue;
        var ab = info.ability || {};
        var cost = ab.apCost != null ? ab.apCost : 1;
        if (cost === 0) return true;
      }
      if (unit.rapidSwitch || (unit.switchAPCost != null && unit.switchAPCost === 0)) {
        var sw = getDomainSwitches(state, unit.uid);
        if (sw && sw.ok && (sw.cost || 0) === 0) return true;
      }
    } catch (e) { /* 防御：查询失败按无 0AP 行动处理 */ }
    return false;
  }
  /** 当前单位下一次移动的 AP 信息（UI/AI 共用）：cost=本次应付 AP；free=是否免费；canAfford=是否付得起。 */
  function getMoveInfo(state, uid) {
    var unit = getUnit(state, uid);
    if (!unit) return { ok: false, error: '单位不存在' };
    var baseCost = _moveAPCost(state, unit);
    var free = _hasFreeMove(state, unit);
    var cost = free ? 0 : baseCost;
    return {
      ok: true, cost: cost, baseCost: baseCost, free: free,
      ap: unit.ap, canAfford: unit.ap >= cost,
      ship: !!unit.ship, freeMovesLimit: _shipFreeMoveLimit(state), freeMovesUsed: unit.shipFreeMovesUsed || 0,
      moveCost: _unitMoveOf(unit), moveCount: unit.moveCount || 0, moved: !!unit.moved
    };
  }
  function getReachable(state, uid) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    var arena = state.arenas[unit.arenaId];
    if (!(_unitMoveOf(unit) > 0)) return [];
    // v0.26：移动要付 AP（舰首移免费）；AP 不足时不能移动。
    if (!_hasFreeMove(state, unit) && unit.ap < _moveAPCost(state, unit)) return [];
    var res = _dijkstra(state, arena, unit);
    var out = [];
    Object.keys(res.dist).forEach(function (k) {
      if (k === keyOf(unit.x, unit.y)) return;
      var p = parseKey(k);
      if (!_canPlaceUnit(state, arena, p.x, p.y, unit.side, unit.size, unit.domain, unit.uid, unit.footprint, !!unit.infiltrator)) return;
      out.push({ x: p.x, y: p.y, cost: res.dist[k] });
    });
    out.sort(function (a, b) { return a.cost - b.cost || a.y - b.y || a.x - b.x; });
    return out;
  }
  function _movePlan(state, unit, tx, ty) {
    var arena = state.arenas[unit.arenaId];
    if (tx === unit.x && ty === unit.y) return { error: '原地不动不需要移动；转向请用转向指令' };
    if (!inBounds(arena, tx, ty)) return { error: '目标越界' };
    if (!_canPlaceUnit(state, arena, tx, ty, unit.side, unit.size, unit.domain, unit.uid, unit.footprint, !!unit.infiltrator)) return { error: '目标格无法进入（地形/敌方/占格）' };
    var res = _dijkstra(state, arena, unit);
    var dk = keyOf(tx, ty);
    if (res.dist[dk] == null) return { error: '移动力不足或路径被阻挡' };
    var path = [];
    var k = dk, guard = 0;
    while (k != null && guard++ < 2000) {
      path.push(parseKey(k));
      if (k === keyOf(unit.x, unit.y)) break;
      k = res.prev[k];
    }
    if (path[path.length - 1].x !== unit.x || path[path.length - 1].y !== unit.y) return { error: '路径重建失败' };
    path.reverse();
    var dirs = [];
    for (var i = 1; i < path.length; i++) dirs.push(res.prevDir[keyOf(path[i].x, path[i].y)]);
    // v0.27：统计穿过的敌方占格数（供审计/提示；cost 已含 ×enemyPassCostMult 的移动力）。
    var enemyPassCells = 0;
    if (unit.passThroughEnemy) {
      for (var pi = 1; pi < path.length; pi++) {
        var pcells = _cellsAt(path[pi].x, path[pi].y, unit.footprint);
        var enPass = false;
        for (var pj = 0; pj < pcells.length && !enPass; pj++) {
          var occsP = _unitsAtCell(arena, pcells[pj].x, pcells[pj].y, unit.uid, unit.domain);
          for (var pk = 0; pk < occsP.length; pk++) if (occsP[pk].side !== unit.side) { enPass = true; break; }
        }
        if (enPass) enemyPassCells++;
      }
    }
    return { path: path, dirs: dirs, cost: res.dist[dk], enemyPassCells: enemyPassCells };
  }

  // ---------------------------------------------------------------- 多领域转场
  function _switchFootprint(unit) {
    // 转场用所有已定义队形的并集校验，避免“当前队形放得下、目标形态盖住别人”（AI seed 20261222+19*7919 发现）。
    var keys = {}, out = [];
    var shapes = (unit.footprints && unit.footprints.length) ? unit.footprints : [{ cells: unit.footprint || [[0, 0]] }];
    shapes.forEach(function (sh) {
      (sh.cells || []).forEach(function (c) {
        var k = c[0] + ',' + c[1];
        if (!keys[k]) { keys[k] = true; out.push([c[0], c[1]]); }
      });
    });
    return out.length ? out : (unit.footprint || [[0, 0]]);
  }
  function _domainSwitchTargets(state, unit, toDomain, arena) {
    var out = [];
    var fp = _switchFootprint(unit);
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        if (_canPlaceUnit(state, arena, x, y, unit.side, fp.length, toDomain, unit.uid, fp)) out.push({ x: x, y: y });
      }
    }
    return out;
  }
  /** 当前可执行的转场选项；同战场换形态只给当前位置，跨战场给所有合法落点。 */
  // v0.9：某格是否在敌方“警戒射击范围”内（用于 Angel 深降/增援安全落点）。
  // 只算当前处于 overwatch 或 alwaysOverwatch 的敌方单位；用 _weaponCanHit 的 range/arc/targets/alt/LOS 口径。
  function _enemyOverwatchCovers(state, side, arenaId, x, y, domain) {
    var arena = state.arenas[arenaId];
    if (!arena) return false;
    for (var i = 0; i < arena.units.length; i++) {
      var e = arena.units[i];
      if (e.side === side || e.hp <= 0) continue;
      var normalOw = !!(e.overwatch || e.alwaysOverwatch);
      var autoOw = (e.weapons || []).some(function (w, wi) { return w.alwaysOverwatch && !(e.weaponOverwatchUsed && e.weaponOverwatchUsed[wi]); });
      if (!normalOw && !autoOw) continue; // v0.29：武器级永警戒（防空导弹）也算警戒覆盖
      var dummy = { side: side, domain: domain, x: x, y: y, hp: 1, maxHp: 1, arenaId: arenaId,
        footprint: [[0, 0]], size: 1,
        altitude: domain === 'air' ? (state.rules.airMaxAltitude || 3) : 0,
        descending: false, descendingRound: -1, attackDirs: [], evasion: 0, shield: 0, armor: 0 };
      for (var k = 0; k < (e.weapons || []).length; k++) {
        var wp = e.weapons[k];
        if (!normalOw && !wp.alwaysOverwatch) continue;
        if (wp.alwaysOverwatch && e.weaponOverwatchUsed && e.weaponOverwatchUsed[k]) continue;
        if (_weaponCanHit(state, arena, e, wp, dummy)) return true;
      }
    }
    return false;
  }
  function getDomainSwitches(state, uid) {
    var base = { ok: false, error: '', cost: 0, rapidSwitch: false, options: [] };
    var unit = getUnit(state, uid);
    if (unit) { base.cost = unit.switchAPCost != null ? unit.switchAPCost : 1; base.rapidSwitch = !!unit.rapidSwitch; }
    if (state.winner) { base.error = '对局已经结束'; return base; }
    var got = _isActiveUnit(state, uid);
    if (got.error) { base.error = got.error; return base; }
    unit = got.unit;
    base.cost = unit.switchAPCost != null ? unit.switchAPCost : 1;
    base.rapidSwitch = !!unit.rapidSwitch;
    if (unit.ap < base.cost) { base.error = '行动点不足（转场需要 ' + base.cost + ' AP）'; return base; }
    var from = unit.domain;
    var domains = unit.domains || [from];
    var curArena = state.arenas[unit.arenaId];
    var options = [];
    domains.forEach(function (to) {
      if (to === from) return;
      if (!unit.rapidSwitch && !_domainAdjacent(from, to)) return;
      if (to === 'space') {
        state.arenaOrder.forEach(function (aid) {
          var arena = state.arenas[aid];
          if (!_arenaTypeIsOrbit(arena)) return;
          var targets = _domainSwitchTargets(state, unit, 'space', arena);
          if (targets.length) options.push({ toDomain: 'space', arenaId: aid, arenaName: arena.name, arenaType: arena.type, sameArena: false, targets: targets });
        });
      } else if (_arenaTypeIsOrbit(curArena)) {
        // 从太空进入大气层/地面：任选地面战场与落点
        state.arenaOrder.forEach(function (aid) {
          var arena = state.arenas[aid];
          if (_arenaTypeIsOrbit(arena)) return;
          var targets = _domainSwitchTargets(state, unit, to, arena);
          if (targets.length) options.push({ toDomain: to, arenaId: aid, arenaName: arena.name, arenaType: arena.type, sameArena: false, targets: targets });
        });
      } else {
        // 同一地面战场内换形态（ground ↔ air）
        if (from === 'space') return;
        var pos = { x: unit.x, y: unit.y };
        if (to === 'ground') {
          if (_canPlaceUnit(state, curArena, pos.x, pos.y, unit.side, unit.size, 'ground', unit.uid)) {
            options.push({ toDomain: to, arenaId: unit.arenaId, arenaName: curArena.name, arenaType: curArena.type, sameArena: true, targets: [pos] });
          }
        } else if (to === 'air') {
          options.push({ toDomain: to, arenaId: unit.arenaId, arenaName: curArena.name, arenaType: curArena.type, sameArena: true, targets: [pos] });
        }
      }
    });
    // v0.9 深降：deepStrike 单位跨战场落点只保留“敌警戒射程外”的安全格（不限制 entry）。
    if (unit.deepStrike) {
      options.forEach(function (o) {
        if (o.sameArena) return;
        o.targets = o.targets.filter(function (t) {
          return !_enemyOverwatchCovers(state, unit.side, o.arenaId, t.x, t.y, o.toDomain);
        });
      });
      options = options.filter(function (o) { return o.targets.length > 0; });
    }
    if (!options.length) { base.error = '没有可切换的领域或合法落点（深降：没有敌警戒射程外的安全格）'; return base; }
    base.ok = true;
    base.options = options;
    return base;
  }

  // ---------------------------------------------------------------- 战斗
  function _hasLos(state, arena, a, b) {
    var line = hexLine(a.x, a.y, b.x, b.y);
    for (var i = 1; i < line.length - 1; i++) {
      var t = _getTerrainDef(state, arena, line[i].x, line[i].y);
      if (t && t.blocksLos) return false;
    }
    return true;
  }
  function _coverOf(state, target) {
    if (target.descending && target.descendingRound === state.round) return 0; // 下降中/刚落地：取不到地面掩体
    if (target.domain !== 'ground') return 0;
    var arena = state.arenas[target.arenaId];
    var t = _getTerrainDef(state, arena, target.x, target.y);
    return t && isNum(t.cover) ? t.cover : 0;
  }
  // 围猎光环：同战场内、光环半径内的敌方单位有效闪避降低（多台可叠加）。
  function _evasionAuraPenalty(state, target) {
    var arena = state.arenas[target.arenaId];
    if (!arena) return 0;
    var total = 0;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (!u.evasionAura || u.side === target.side) continue;
      var r = u.evasionAura.radius != null ? u.evasionAura.radius : 1;
      if (hexDistance(u.x, u.y, target.x, target.y) <= r) total += (u.evasionAura.penalty || 0);
    }
    return total;
  }
  // v0.5 交叉火力：目标在两次行动之间被来自不同方向的攻击命中/掠过时，后续攻击按最大夹角降低其闪避。
  function _crossfirePenalty(state, attacker, target) {
    if (!target.attackDirs || !target.attackDirs.length) return 0;
    var dir = directionBetween(attacker.x, attacker.y, target.x, target.y);
    var maxStep = 0;
    for (var i = 0; i < target.attackDirs.length; i++) {
      var diff = Math.abs(target.attackDirs[i] - dir);
      diff = Math.min(diff, 6 - diff);
      if (diff > maxStep) maxStep = diff;
    }
    return maxStep * 8; // v0.8：60°/8、120°/16、180°/24 闪避惩罚
  }
  function _unitSameHex(a, b) {
    if (!a || !b) return false;
    var ca = _unitCells(a), cb = _unitCells(b);
    for (var i = 0; i < ca.length; i++) for (var j = 0; j < cb.length; j++) if (ca[i].x === cb[j].x && ca[i].y === cb[j].y) return true;
    return false;
  }
  // v0.12：合成人/Angel 同格缠斗的敌方步兵（infiltrator × infantry）。
  function _coLocatedEnemyInfantry(state, target) {
    if (!target || !target.infiltrator) return null;
    var arena = state.arenas[target.arenaId];
    if (!arena) return null;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.uid === target.uid || u.side === target.side || !u.infantry) continue;
      if (_unitSameHex(u, target)) return u;
    }
    return null;
  }
  function _domainStatOf(u, key, fallback) {
    var ds = u && u.domainStats && u.domainStats[u.domain];
    if (ds && isNum(ds[key])) return ds[key];
    if (key === 'move') return isNum(u && u.move) ? u.move : fallback;
    return isNum(u && u.evasion) ? u.evasion : fallback;
  }
  function _unitMoveOf(u) { return _domainStatOf(u, 'move', 0); }
  function _unitEvasionOf(u) { return _domainStatOf(u, 'evasion', 0); }
  function _effectiveEvasion(state, target) {
    var e = _unitEvasionOf(target) || 0;
    if (target.evasionDebuffUntil != null && state.round <= target.evasionDebuffUntil) e = Math.floor(e * 0.5);
    // v0.12：近战搏杀（同格有敌步兵）→ 闪避×0.4（55→22、30→12…）。
    if (_coLocatedEnemyInfantry(state, target)) e = Math.floor(e * 0.4);
    // v0.28：过载机动——闪避加成（在透支/同格减益之后相加；55→95 使常规攻击命中压到 5% 下限）。
    if (target.evasionBuffUntil != null && state.round <= target.evasionBuffUntil) e += Math.max(0, target.evasionBuffBonus || 0);
    return e;
  }
  // v0.27：相邻敌方远程惩罚。远程武器（非近战）攻击时，若攻击者与同战场的某敌方单位相邻
  // （占用格最近距离 ≤1，含同格），且目标不是相邻敌人 → 命中 −rules.adjacentRangedPenalty；打贴身的敌人不罚。
  // 必中（autoHit）与激光无掩体 100% 仍走原早退规则，不吃此惩罚。适用于双方、含警戒射击。
  function _adjacentRangedPenalty(state, attacker, target, weapon) {
    if (!state || !state.rules || !attacker || !target || !weapon) return 0;
    var pen = state.rules.adjacentRangedPenalty;
    if (!isNum(pen) || pen <= 0) return 0;
    if (weapon.autoHit) return 0; // 必中武器不吃命中惩罚（与 _calcHitChance 早退一致）
    if (weapon.laser && _coverOf(state, target) === 0) return 0; // 激光打无掩体目标仍 100%
    if (weapon.melee === true || Number(weapon.range) <= 1) return 0; // 近战/贴身武器不是远程
    var arena = state.arenas[attacker.arenaId];
    if (!arena || !arena.units) return 0;
    if (_unitMinDistance(attacker, target) <= 1) return 0; // 打的就是贴身的敌人
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.uid === attacker.uid || u.side === attacker.side || u.hp <= 0 || u.boarded) continue;
      if (_unitMinDistance(attacker, u) <= 1) return pen;
    }
    return 0;
  }
  function _calcHitChance(state, attacker, target, weapon, opts) {
    opts = opts || {};
    var r = state.rules;
    var w = weapon;
    var base = isNum(w.accuracy) ? w.accuracy : 60;
    var cover = _coverOf(state, target);
    // v0.14：必中（Angel 近战）——100，不计算闪避/掩体/压制/警戒/转向。
    if (w.autoHit) return 100;
    // 激光：目标无掩体时必中（100%，无视闪避/压制/警戒）；有掩体按普通公式；烟幕在 _weaponCanHit 里直接挡掉。
    if (w.laser && cover === 0) return 100;
    var aura = _evasionAuraPenalty(state, target);
    var cross = _crossfirePenalty(state, attacker, target);
    var effEv = _effectiveEvasion(state, target);
    var evasion = Math.max(0, effEv - aura - cross);
    var p = base - evasion;
    if (!w.ignoreCover) p -= cover * (r.coverPenalty == null ? 8 : r.coverPenalty);
    if (r.suppressionEnabled && attacker.suppression > 0) p -= attacker.suppression * (r.suppressionPenalty == null ? 5 : r.suppressionPenalty);
    if (opts.overwatch && !opts.noOverwatchPenalty) p -= (r.overwatchPenalty == null ? 10 : r.overwatchPenalty);
    if (attacker.turnPenalty) p -= attacker.turnPenalty; // v0.8 转向命中惩罚
    p += _commandHitPenalty(state, attacker.side, target.arenaId); // v0.6 指挥链/旗舰命中惩罚（负值）
    // v0.15/v0.16/v0.19：战舰（ship）对空中/太空高速目标的专用火控；+30→+20 仍偏帝国（v0.18 orbit 100%），回调为 +10。
    if (attacker.ship && (target.domain === 'air' || target.domain === 'space')) p += 10;
    // v0.26 重武器稳定射击：本回合尚未移动 → 命中 +steadyAim（如主战坦克/自行火炮/重武器班/防空车/激光战车/陆行巡洋舰/天使歼击炮车）。
    if (attacker.steadyAim && !attacker.moved) p += attacker.steadyAim;
    // v0.26 圣裁：圣骑武器只对天使之羽有额外命中；对非 Angel 伤害在 _applyAttack 中 ×nonAngelMult。
    if (weapon.angelBane && target.templateId === 'apex_vanguard') p += (weapon.angelBane.accuracyBonus || 0);
    // v0.17：太空战机——本回合朝目标接近的移动 → 自身武器 +15 命中（仅战机）；远离某单位后，该单位直到战机下次移动前对战机 -20 命中。
    if (attacker.fighter && attacker.moved && attacker.moveStart) {
      var d0 = hexDistance(attacker.moveStart.x, attacker.moveStart.y, target.x, target.y);
      var d1 = hexDistance(attacker.x, attacker.y, target.x, target.y);
      if (d1 < d0) p += 15;
    }
    if (target.fighter && target.awayFrom && target.awayFrom[attacker.uid]) p -= 20;
    // v0.27 相邻敌方远程惩罚（贴脸时远程打别人 −adjacentRangedPenalty；打贴身目标不扣）
    var adjPen = _adjacentRangedPenalty(state, attacker, target, weapon);
    if (adjPen > 0) p -= adjPen;
    return roundInt(clamp(p, 5, 95));
  }
  // v0.7：射程按两个 footprint 的最近格距离（边缘），不是锚点→锚点；近战/range≤1 忽略射界。
  function _nearestTargetCell(attacker, target) {
    var cells = _unitCells(target), best = cells[0], bd = 99;
    for (var i = 0; i < cells.length; i++) {
      var d = hexDistance(attacker.x, attacker.y, cells[i].x, cells[i].y);
      if (d < bd) { bd = d; best = cells[i]; }
    }
    return best;
  }
  function _autoFaceTurret(state, unit) {
    if (!unit.turret || unit.hp <= 0) return;
    var arena = state.arenas[unit.arenaId];
    if (!arena) return;
    var best = null, bestScore = null;
    for (var i = 0; i < arena.units.length; i++) {
      var t = arena.units[i];
      if (t.side === unit.side || t.hp <= 0) continue;
      var can = false, oneShot = false, threat = 0;
      for (var k = 0; k < (unit.weapons || []).length; k++) {
        var w = unit.weapons[k];
        if (!_weaponCanHit(state, arena, unit, w, t, { ignoreArc: true })) continue;
        can = true;
        if ((w.damage || 0) >= (t.shield || 0) + (t.hp || 0) + (t.armor || 0)) oneShot = true;
        threat = Math.max(threat, (w.damage || 0) * ((w.accuracy == null ? 50 : w.accuracy) / 100));
      }
      if (!can) continue;
      var tThreat = 0;
      for (var j = 0; j < (t.weapons || []).length; j++) {
        var tw = t.weapons[j];
        tThreat = Math.max(tThreat, (tw.damage || 0) * ((tw.accuracy == null ? 50 : tw.accuracy) / 100));
      }
      tThreat += ((t.hp || 0) + (t.shield || 0)) * 0.1;
      var score = [oneShot ? 1 : 0, Math.round(tThreat * 100), -_unitMinDistance(unit, t)];
      if (!bestScore || score[0] > bestScore[0] || (score[0] === bestScore[0] && (score[1] > bestScore[1] || (score[1] === bestScore[1] && score[2] > bestScore[2])))) {
        best = t; bestScore = score;
      }
    }
    if (best) {
      var nc = _nearestTargetCell(unit, best);
      unit.facing = directionBetween(unit.x, unit.y, nc.x, nc.y);
    }
  }
  function _laserResistOf(state, target) {
    if (!target || target.domain !== 'ground') return 0;
    var arena = state.arenas[target.arenaId];
    if (!arena) return 0;
    var t = _getTerrainDef(state, arena, target.x, target.y);
    return t && isNum(t.laserResist) ? Math.max(0, Math.min(0.95, t.laserResist)) : 0;
  }
  function _weaponCanHit(state, arena, attacker, weapon, target, opts) {
    opts = opts || {};
    if (attacker && attacker.boarded) return false;
    if (!target || target.hp <= 0 || target.side === attacker.side || target.boarded) return false;
    var targets = weapon.targets || ['ground'];
    // 从太空下降中的单位（本轮刚由 space 降到 ground/air）会被专业防空武器当作空中目标打。
    var antiAirVsDescending = !!weapon.antiAir && !!target.descending && target.descendingRound === state.round;
    // v0.28：地面↔太空转场经过空中（不停留）时，antiAir 武器可按“经过空中”处理（忽略领域/LOS）。仅转场警戒射击传 airTransit。
    var airTransit = !!opts.airTransit && !!weapon.antiAir;
    if (targets.indexOf(target.domain) < 0 && !antiAirVsDescending && !airTransit) return false;
    // v0.8：烟幕不再硬挡激光，改为在伤害结算里按 laserResist 减伤。
    if (target.domain === 'air') {
      var maxAlt = weapon.maxAltitude != null ? weapon.maxAltitude : 0;
      if (target.altitude > maxAlt) return false;
    }
    var d = _unitMinDistance(attacker, target); // v0.7 边缘距离：任一格相邻即可打
    var minR = weapon.minRange != null ? weapon.minRange : 0;
    var maxR = weapon.range != null ? weapon.range : 0;
    if (d < minR || d > maxR) return false;
    var melee = (weapon.melee === true) || (Number(weapon.range) <= 1);
    var sameHex = _unitSameHex(attacker, target);
    if (state.rules.facingArcs && !weapon.indirect && !opts.ignoreArc && !melee && !sameHex) {
      var nc = _nearestTargetCell(attacker, target);
      var effArc = weapon.arc != null ? weapon.arc : attacker.arc; // v0.9：武器自带弧（CIWS 360 / AK 120）优先
      if (!arcContains(attacker.facing, effArc, attacker.x, attacker.y, nc.x, nc.y)) return false;
    }
    if (state.rules.losEnabled && !weapon.indirect && !melee && attacker.domain === 'ground' && target.domain === 'ground' && !antiAirVsDescending && !airTransit) {
      if (!_hasLos(state, arena, attacker, target)) return false;
    }
    return true;
  }
  // v0.8 天使歼击炮：伤害 > 剩余护盾/2 → 护盾过载清空，身体伤害 = 伤害 - 剩余护盾/2（不扣护甲）。
  // 天使可透支灵能：身体伤害会致死时自动触发（v0.8 策略），伤害减半，下次行动 AP-2，1 回合内闪避减半。
  function _damageAngelKiller(state, target, amount, killerSide) {
    var dmg = Math.max(0, roundInt(amount || 0));
    var sh = target.shield || 0;
    if (dmg <= sh / 2) return _damageUnit(state, target, dmg, killerSide);
    var body = dmg - sh / 2;
    var lethal = body >= target.hp;
    var overdraw = lethal;
    if (overdraw) {
      body = Math.round(body / 2);
      target.nextApPenalty = (target.nextApPenalty || 0) + 2;
      target.evasionDebuffUntil = state.round + 1;
    }
    target.shield = 0;
    var hpLoss = Math.min(target.hp, Math.max(0, roundInt(body)));
    target.hp = Math.max(0, target.hp - hpLoss);
    var killed = target.hp <= 0;
    if (killed) _destroyUnit(state, target, killerSide);
    return { damage: dmg, shieldDamage: sh, hpDamage: hpLoss, killed: killed, overload: true, overloadBody: hpLoss, overdraw: overdraw };
  }
  function _damageUnit(state, target, amount, killerSide, opts) {
    var dmg = Math.max(0, roundInt(amount || 0));
    // v0.14：Angel 近战对战舰无视护盾（伤害直接进 HP，护盾保留）。
    var absorbed = (opts && opts.ignoreShield) ? 0 : Math.min(target.shield || 0, dmg);
    target.shield = Math.max(0, (target.shield || 0) - absorbed);
    var remain = dmg - absorbed;
    var hpLoss = Math.min(target.hp, Math.max(0, remain - (target.armor || 0)));
    target.hp = Math.max(0, target.hp - hpLoss);
    var killed = target.hp <= 0;
    if (killed) _destroyUnit(state, target, killerSide);
    return { damage: dmg, shieldDamage: absorbed, hpDamage: hpLoss, killed: killed };
  }
  function _destroyUnit(state, unit, killerSide) {
    var arena = state.arenas[unit.arenaId];
    if (!arena) return;
    // v0.20 跳帮：舰被毁（下回合或提前）→ 释放舰内的 Angel 到该舰位置。
    if (unit.boardedBy) {
      var rescuer = null;
      state.arenaOrder.forEach(function (aid) {
        var ar = state.arenas[aid];
        if (!ar) return;
        var a = ar.units.filter(function (u) { return u.uid === unit.boardedBy; })[0];
        if (a) rescuer = a;
      });
      if (rescuer && rescuer.hp > 0) {
        rescuer.boarded = false; rescuer.boardedShipUid = null;
        rescuer.x = unit.x; rescuer.y = unit.y;
        _log(state, '【跳帮】' + unit.name + ' 被击毁，' + rescuer.name + ' 从舰内脱出，回到 (' + unit.x + ',' + unit.y + ')', { type: 'wreck', side: rescuer.side });
      }
      unit.boardedBy = null;
    }
    var idx = arena.units.indexOf(unit);
    if (idx >= 0) arena.units.splice(idx, 1);
    state.stats[unit.side].losses += 1;
    if (killerSide && state.stats[killerSide]) state.stats[killerSide].kills += 1;
    _log(state, SIDE_NAMES[unit.side] + '「' + unit.name + '」被击毁', { type: 'destruction', side: unit.side });
    // v0.10 战果 VP/CP：帝国杀 Angel +1VP、杀普通合成人 +1CP；Apex 杀帝国指挥单位 +1VP、清空一层 +VP。
    var vpRule = state.rules.vp || {};
    var addVP = function (side, amount, why) {
      if (!(amount > 0)) return;
      state.vp[side] += amount;
      if (state.stats[side]) state.stats[side].vp += amount;
      _log(state, '【战果】' + SIDE_NAMES[side] + ' ' + why + '，VP+' + amount + '（当前 VP ' + state.vp.concord + ':' + state.vp.apex + '）', { type: 'vp', side: side });
    };
    if (killerSide === 'concord' && unit.side === 'apex') {
      if (unit.templateId === 'apex_vanguard') {
        addVP('concord', vpRule.angelKill != null ? vpRule.angelKill : 1, '击毁天使之羽');
      } else if (unit.templateId === 'apex_bulwark' || unit.templateId === 'apex_mage' || unit.templateId === 'apex_commander') {
        var cpGain = vpRule.ordinaryKillCP != null ? vpRule.ordinaryKillCP : 1;
        if (cpGain > 0) {
          var cap = state.rules.cpCap != null ? state.rules.cpCap : 6;
          var beforeCP = state.cp.concord;
          state.cp.concord = Math.min(cap, state.cp.concord + cpGain);
          _log(state, '【战果】黑棱帝国击毁普通合成人「' + unit.name + '」，CP+' + (state.cp.concord - beforeCP) + '（当前 CP ' + state.cp.concord + '）', { type: 'vp', side: 'concord' });
        }
      }
    }
    if (killerSide === 'apex' && unit.commandNode) {
      addVP('apex', vpRule.commandKill != null ? vpRule.commandKill : 1, '击毁帝国指挥单位「' + unit.name + '」');
    }
    if (unit.side === 'concord' && arena) {
      var stillEnemy = arena.units.some(function (u) { return u.side === 'concord' && u.hp > 0; });
      if (!stillEnemy && !state.layerCleared[arena.id]) {
        var lc = (vpRule.layerClear || { orbit: 3, theater: 2, tactical: 2 });
        var val = lc[arena.type] != null ? lc[arena.type] : (arena.type === 'orbit' ? 3 : 2);
        state.layerCleared[arena.id] = true;
        addVP('apex', val, '清空' + (PHASE_NAMES[arena.type] || arena.type) + '层');
      }
    }
    if (unit.commandNode && unit.side === 'concord') {
      state.stats.concord.commandNodesLost = (state.stats.concord.commandNodesLost || 0) + 1;
      _log(state, '【指挥节点损失】' + unit.name + ' 被击毁，' + (PHASE_NAMES[arena.type] || arena.type) + '层指挥链中断（惩罚见指挥链面板）', { type: 'destruction', side: 'concord' });
    }
    if (unit.flagship && unit.side === 'apex') {
      state.stats.apex.flagshipLost = (state.stats.apex.flagshipLost || 0) + 1;
      _log(state, '【旗舰被击沉】' + unit.name + ' 沉没，联合体全体命中 −8（整场）', { type: 'destruction', side: 'apex' });
    }
    if (unit.mission) _log(state, '【临时任务】任务单位「' + unit.name + '」被击毁', { type: 'destruction', side: unit.side });
    if (unit.wreckOnDeath) {
      // 占格放大后（v0.4 的 6~7 格舰船）坠舰仍按 1~4 级折算，避免坠舰伤害随尺寸失控；旧 1~3 级不变。
      var ws = Math.min(unit.size || 1, 4);
      var wreck = {
        id: 'w' + (++state.wreckCounter),
        name: unit.name,
        side: unit.side,
        size: ws,
        damage: 8 + ws * 4,
        impactRadius: ws >= 3 ? 2 : 1,
        terrainRadius: 1,
        terrain: _pickTerrainId(state, ['wreck', 'ruins']),
        turn: state.round
      };
      state.pendingWrecks.push(wreck);
      _log(state, '舰船「' + unit.name + '」崩解，坠舰进入大气层（待处理）', { type: 'wreck', side: unit.side });
      // v0.8：4 格内的天使之羽抓住这艘敌舰的残骸，可花 2AP 指定地面位置砸下。
      var ar = state.arenas[unit.arenaId];
      var bestAngel = null, bestD = 5;
      if (ar) {
        ar.units.forEach(function (u) {
          if (!u.orbitalReaction || u.hp <= 0) return; // v0.9：任何战舰残骸都可利用（敌我舰皆可）
          var d = hexDistance(u.x, u.y, unit.x, unit.y);
          if (d <= 4 && d < bestD) { bestD = d; bestAngel = u; }
        });
      }
      // v0.8b：联动战役里，轨道敌舰残骸会坠向地面；若天使在战区/战术层（不在轨道），仍可抓住跨层舰骸标记。
      if (!bestAngel && state.arenaOrder.length > 1) {
        var crossBest = null, crossD = 999;
        state.arenaOrder.forEach(function (aid) {
          var ar2 = state.arenas[aid];
          if (!ar2) return;
          ar2.units.forEach(function (u) {
            if (!u.orbitalReaction || u.hp <= 0) return;
            var d2 = hexDistance(u.x, u.y, unit.x, unit.y) + (aid === unit.arenaId ? 0 : 100); // 跨层只作后备
            if (d2 < crossD) { crossD = d2; crossBest = u; }
          });
        });
        if (crossBest) { bestAngel = crossBest; bestAngel._crossLayerWreck = true; }
      }
      if (bestAngel) {
        if (!bestAngel.wreckTokens) bestAngel.wreckTokens = [];
        bestAngel.wreckTokens.push(Object.assign({}, wreck, { id: 't' + (++state.wreckCounter), caughtRound: state.round, crossLayer: !!bestAngel._crossLayerWreck }));
        _log(state, '【舰骸】' + bestAngel.name + (bestAngel._crossLayerWreck ? ' 抓住坠向地面的' : ' 附近') + '“' + unit.name + '”残骸，获得 1 枚舰骸标记（可花 2AP 指定地面坠落）', { type: 'wreck', side: bestAngel.side });
        bestAngel._crossLayerWreck = false;
      }
    }
  }
  // 后坐力：开火后沿发射方向的反方向后退 recoil 格（默认直接取离目标最远的合法相邻格）。
  function _applyRecoil(state, attacker, target, weapon, result) {
    var steps = Math.max(0, Math.floor(weapon.recoil || 0));
    if (!steps) return;
    if (!attacker || attacker.hp <= 0) return;
    var arena = state.arenas[attacker.arenaId];
    if (!arena || !target) return;
    var fromX = attacker.x, fromY = attacker.y;
    var moved = false;
    for (var s = 0; s < steps; s++) {
      var curD = hexDistance(attacker.x, attacker.y, target.x, target.y);
      var best = null, bestD = curD;
      for (var d = 0; d < 6; d++) {
        var n = neighbor(attacker.x, attacker.y, d);
        if (!inBounds(arena, n.x, n.y)) continue;
        var dist = hexDistance(n.x, n.y, target.x, target.y);
        if (dist <= bestD) continue; // 必须离目标更远（即发射方向的反方向）
        if (!_canPlaceUnit(state, arena, n.x, n.y, attacker.side, attacker.size, attacker.domain, attacker.uid)) continue;
        best = n; bestD = dist;
      }
      if (!best) break;
      attacker.x = best.x; attacker.y = best.y; moved = true;
    }
    result.recoil = moved ? { fromX: fromX, fromY: fromY, x: attacker.x, y: attacker.y } : null;
    if (moved) {
      _log(state, '【后坐力】' + attacker.name + ' 被震退至 (' + attacker.x + ',' + attacker.y + ')', { type: 'move', side: attacker.side });
    } else {
      _log(state, '【后坐力】' + attacker.name + ' 无处可退，留在原地', { type: 'move', side: attacker.side });
    }
  }
  // 刀劈导弹：直击伤害归零，仅以目标格为中心造成范围伤害（含目标、友军、敌军；目标只算一次）。
  function _applyMissileDeflection(state, attacker, target, weapon, result, opts) {
    var splash = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var arena = state.arenas[target.arenaId];
    var tx = target.x, ty = target.y;
    // v0.29：空中命中（转场拦截 airHit，或目标在 air/space 域）→ 范围伤害发生在空中，不伤地面单位（目标本人除外）。
    var airSplash = !!((opts && opts.airHit) || target.domain === 'air' || target.domain === 'space');
    var victims = arena.units.filter(function (u) {
      if (_hexToUnitMinDistance(tx, ty, u) > sr) return false;
      if (airSplash && u.uid !== target.uid && u.domain === 'ground') return false;
      return true;
    });
    var parts = [];
    result.deflected = true;
    result.splash = splash;
    result.splashRadius = sr;
    result.splashAirOnly = airSplash;
    result.splashTargets = [];
    victims.forEach(function (u) {
      var d = _damageUnit(state, u, splash, attacker.side);
      if (u.uid === target.uid) {
        result.damage = d.damage; result.shieldDamage = d.shieldDamage; result.hpDamage = d.hpDamage; result.killed = d.killed;
      }
      var s = u.name + '：';
      if (d.shieldDamage > 0) s += '护盾-' + d.shieldDamage + ' ';
      if (d.hpDamage > 0) s += 'HP-' + d.hpDamage + ' ';
      s += d.killed ? '→ 击毁' : ('HP ' + u.hp + '/' + u.maxHp);
      parts.push(s);
      result.splashTargets.push({ uid: u.uid, name: u.name, damage: d.damage, shieldDamage: d.shieldDamage, hpDamage: d.hpDamage, killed: d.killed });
    });
    var txt = (result.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」命中 ' + target.name +
      '（' + result.hitChance + '%，掷 ' + result.roll + '）：刀劈导弹！直击伤害被劈开，仅受范围伤害（' + splash + '）';
    if (parts.length) txt += '：' + parts.join('；');
    else txt += '：范围内无单位';
    _log(state, txt, { type: result.overwatch ? 'overwatch' : 'attack', side: attacker.side });
    _applyRecoil(state, attacker, target, weapon, result);
    return result;
  }
  // v0.14：陆行巡洋舰广域护盾：攻击者位于半径外、目标位于半径内 → 远程直接攻击被护盾全额吸收。
  function _wideShieldFor(state, attacker, target, weapon) {
    if ((weapon.range || 1) <= 1 || weapon.melee) return null;
    var arena = state.arenas[target.arenaId];
    if (!arena) return null;
    for (var i = 0; i < arena.units.length; i++) {
      var lc = arena.units[i];
      if (lc.side !== target.side || lc.hp <= 0 || !(lc.wideShieldMax > 0) || !(lc.wideShield > 0)) continue;
      var r = lc.wideShieldRadius || 0;
      if (r <= 0) continue;
      if (_unitMinDistance(target, lc) <= r && _unitMinDistance(attacker, lc) > r) return { lc: lc };
    }
    return null;
  }
  function _applyAttack(state, attacker, target, weaponIndex, opts) {
    opts = opts || {};
    var weapon = attacker.weapons[weaponIndex];
    if (attacker.weaponAmmo && attacker.weaponAmmo[weaponIndex] != null) attacker.weaponAmmo[weaponIndex] = Math.max(0, attacker.weaponAmmo[weaponIndex] - 1);
    var chance = _calcHitChance(state, attacker, target, weapon, opts);
    // v0.10 多段：shots>1（导弹/激光/天使歼击炮除外）每段独立掷命中、独立扣护盾/护甲；一段击杀后剩余段不再结算。
    var shots = Math.max(1, Math.floor(weapon.shots || 1));
    var multi = shots > 1 && !weapon.missile && !weapon.laser && !weapon.angelKiller;
    var rolls = [], hitCount = 0;
    for (var si = 0; si < shots; si++) {
      var rr = Math.floor(rand(state) * 100) + 1;
      rolls.push(rr);
      if (rr <= chance) hitCount++;
    }
    var roll = rolls[0];
    var hit = hitCount > 0;
    var stackedInf = _coLocatedEnemyInfantry(state, target);
    var result = {
      ok: true, attackerUid: attacker.uid, targetUid: target.uid, weaponIndex: weaponIndex,
      hitChance: chance, roll: roll, rolls: rolls, shots: shots, hits: hitCount, hit: hit, damage: 0, shieldDamage: 0, hpDamage: 0,
      killed: false, suppressionAdded: 0, overwatch: !!opts.overwatch, crossfirePenalty: _crossfirePenalty(state, attacker, target),
      selfHit: false, friendlyFire: false, collateral: false,
      steadyAimBonus: (attacker.steadyAim && !attacker.moved) ? attacker.steadyAim : 0,
      angelBaneReduced: false, angelBaneBonus: 0, angelHuntApPenalty: 0,
      adjacentRangedPenalty: _adjacentRangedPenalty(state, attacker, target, weapon)
    };
    if (weapon.cooldown) attacker.weaponCooldown[weaponIndex] = state.round + weapon.cooldown; // v0.8 发射后下一轮禁射
    // v0.14 广域护盾：范围外远程攻击 → 不掷命中/不计规避护甲，全额扣 wideShield（不溢出；护盾归零后失效）。
    var wide = _wideShieldFor(state, attacker, target, weapon);
    if (wide) {
      var wFull = Math.max(0, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * shots));
      var wAbs = Math.min(wide.lc.wideShield, wFull);
      wide.lc.wideShield = Math.max(0, wide.lc.wideShield - wFull);
      result.wideShield = true; result.wideShieldAbsorb = wAbs; result.wideShieldLeft = wide.lc.wideShield;
      result.hit = true; result.hitChance = 100; result.roll = 0; result.rolls = []; result.hits = shots; result.damage = wFull;
      result.shieldDamage = 0; result.hpDamage = 0; result.killed = false;
      _log(state, '【广域护盾】' + wide.lc.name + ' 吸收 ' + attacker.name + ' 的「' + weapon.name + '」：全额 ' + wFull + '（不计规避/护甲；护盾剩 ' + wide.lc.wideShield + '/' + wide.lc.wideShieldMax + '）', { type: 'attack', side: attacker.side });
      return result;
    }
    // v0.12 同格缠斗：同格步兵攻击合成人 → 25% 自伤（打自己，攻击不命中目标）。
    if (stackedInf && attacker.uid === stackedInf.uid) {
      var selfRoll = Math.floor(rand(state) * 100) + 1;
      if (selfRoll <= 25) {
        var sfDmg = Math.max(1, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * shots * 0.5));
        var sd = _damageUnit(state, attacker, sfDmg, attacker.side);
        result.selfHit = true; result.hit = false; result.selfRoll = selfRoll; result.damage = sd.damage;
        result.shieldDamage = sd.shieldDamage; result.hpDamage = sd.hpDamage; result.selfKilled = sd.killed;
        _log(state, (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 在同格近战中用「' + weapon.name + '」攻击 ' + target.name + '：**误伤自己**（自伤判定 ' + selfRoll + '≤25），自身承受 ' + sfDmg + ' 伤害' + (sd.killed ? ' → 被击毁' : '（HP ' + attacker.hp + '/' + attacker.maxHp + '）'), { type: 'attack', side: attacker.side });
        return result;
      }
    }
    // 记录本次攻击方向（命中/未命中/被刀劈都算“吃到攻击”），供目标之后的交叉火力惩罚使用。
    var atkDir = directionBetween(attacker.x, attacker.y, target.x, target.y);
    if (!target.attackDirs) target.attackDirs = [];
    target.attackDirs.push(atkDir);
    result.attackDir = atkDir;
    var atkName = attacker.name;
    if (!hit) {
      var missTxt = (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」攻击 ' + target.name + '：' +
        (multi ? shots + ' 发全失' : '未命中') + '（命中 ' + chance + '%，掷 ' + rolls.join('/') + '）';
      _log(state, missTxt, { type: opts.overwatch ? 'overwatch' : 'attack', side: attacker.side });
      _applyRecoil(state, attacker, target, weapon, result);
      return result;
    }
    // v0.12 同格缠斗：其他单位从格外对同格合成人做远程攻击 → 40% 打中同格步兵（误伤友军/误中）。
    if (stackedInf && attacker.uid !== stackedInf.uid && (weapon.range || 1) > 1) {
      var ffRoll = Math.floor(rand(state) * 100) + 1;
      if (ffRoll <= 40) {
        result.friendlyFire = attacker.side === stackedInf.side;
        result.collateral = !result.friendlyFire;
        result.ffRoll = ffRoll;
        result.hitTargetUid = stackedInf.uid;
        target = stackedInf;
      }
    }
    // 天使之羽等带 deflectMissiles 的单位：刀劈导弹，仅吃范围伤害（导弹不进入多段分支）。
    if (weapon.missile && target.deflectMissiles) return _applyMissileDeflection(state, attacker, target, weapon, result, opts);
    var dmg = isNum(weapon.damage) ? weapon.damage : 0;
    if (weapon.laser) {
      var lr = _laserResistOf(state, target);
      if (lr > 0) { dmg = Math.round(dmg * (1 - lr)); result.laserResist = lr; }
    }
    // v0.26 圣裁：圣骑武器只对天使之羽全额；对任何非 Angel 目标伤害 ×nonAngelMult（至少 1）。AP2 + 低伤害 = 打别的亏。
    if (weapon.angelBane) {
      if (target.templateId === 'apex_vanguard') {
        result.angelBaneBonus = weapon.angelBane.accuracyBonus || 0;
      } else {
        var bm = isNum(weapon.angelBane.nonAngelMult) ? weapon.angelBane.nonAngelMult : 1;
        dmg = Math.max(1, roundInt(dmg * bm));
        result.angelBaneReduced = true;
      }
    }
    // v0.14：帝国步兵分散——受伤后火力下降（攻方因子 0.5+0.5*hp/maxHp）；非范围攻击单次受伤上限（步兵目标）。
    if (attacker.infantry) {
      var powF = attacker.maxHp ? (0.5 + 0.5 * attacker.hp / attacker.maxHp) : 1;
      dmg = Math.max(1, Math.round(dmg * powF));
      result.infantryFirepower = Math.round(powF * 100) / 100;
    }
    var infCap = target.infantry ? (target.infantryDamageCap != null ? target.infantryDamageCap : 12) : 0;
    if (infCap) result.infantryCap = infCap;
    var dmgOpts = { ignoreShield: !!(weapon.ignoreShieldVsShip && target.ship) };
    var d;
    if (multi) {
      var rawSum = 0, shSum = 0, hpSum = 0, killedAny = false;
      for (var mi = 0; mi < shots; mi++) {
        if (rolls[mi] > chance) continue;
        var shotDmg = dmg;
        if (infCap) shotDmg = Math.min(shotDmg, Math.max(0, infCap - rawSum));
        if (shotDmg <= 0) break;
        var one = _damageUnit(state, target, shotDmg, attacker.side, dmgOpts);
        rawSum += one.damage; shSum += one.shieldDamage; hpSum += one.hpDamage;
        if (one.killed) { killedAny = true; break; }
      }
      d = { damage: rawSum, shieldDamage: shSum, hpDamage: hpSum, killed: killedAny };
      result.damage = d.damage; result.shieldDamage = d.shieldDamage; result.hpDamage = d.hpDamage; result.killed = d.killed;
    } else if (weapon.angelKiller && target.orbitalReaction) {
      // v0.8 天使歼击炮：护盾过载 + 身体伤害 + 天使透支灵能（只在身体伤害会致死时自动触发）。
      var ak = _damageAngelKiller(state, target, dmg, attacker.side);
      d = ak;
      result.damage = ak.damage; result.shieldDamage = ak.shieldDamage; result.hpDamage = ak.hpDamage; result.killed = ak.killed;
      result.overload = !!ak.overload; result.overloadBody = ak.overloadBody || 0; result.overdraw = !!ak.overdraw; result.overdrawCost = ak.overdraw ? 2 : 0;
    } else {
      var singleDmg = infCap ? Math.min(dmg, infCap) : dmg;
      d = _damageUnit(state, target, singleDmg, attacker.side, dmgOpts);
      result.damage = d.damage; result.shieldDamage = d.shieldDamage; result.hpDamage = d.hpDamage; result.killed = d.killed;
    }
    // v0.20 跳帮：只累计 Angel 近战对战舰造成的 HP 伤害（无视盾后）。
    if (attacker.templateId === 'apex_vanguard' && (weapon.range || 1) <= 1 && target.ship && !target.boarded) {
      target.meleeDamage = (target.meleeDamage || 0) + (d.hpDamage || 0);
    }
    // v0.26 圣印：圣骑 AngelBane 命中天使之羽 → 其下次激活 AP-1（每轮最多累计 -2；同轮多次命中可叠加）。
    if (weapon.angelBane && (weapon.angelBane.apPenalty || 0) > 0 && target.templateId === 'apex_vanguard' && target.hp > 0) {
      var huntWant = Math.max(0, Math.floor(weapon.angelBane.apPenalty || 0));
      var huntRoom = Math.max(0, 2 - (target.angelHuntPenalty || 0));
      var huntAdd = Math.min(huntWant, huntRoom);
      if (huntAdd > 0) {
        target.angelHuntPenalty = (target.angelHuntPenalty || 0) + huntAdd;
        result.angelHuntApPenalty = huntAdd;
      }
    }
    var supAdded = 0;
    if (state.rules.suppressionEnabled) {
      var sw = weapon.suppression != null ? weapon.suppression : 1;
      supAdded = Math.max(0, sw - (target.suppressionResist || 0));
      // v0.8 交叉压制：按最大夹角档位额外 +1/+2/+3 层，不受 suppressionResist 抵减；让天使也能被交叉火力压住。
      var cfSupp = (state.rules.crossfireSuppression === false) ? 0 : Math.round((result.crossfirePenalty || 0) / 8);
      if (cfSupp > 0) { supAdded += cfSupp; result.crossfireSupp = cfSupp; }
      if (supAdded > 0) target.suppression = Math.min(SUPPRESSION_CAP, (target.suppression || 0) + supAdded);
    }
    result.suppressionAdded = supAdded;
    var perShot = multi ? (dmg + '伤/段 × ' + shots + ' 发，中 ' + hitCount + ' 发') : '';
    var ffPrefix = result.friendlyFire ? '【误伤友军】' : (result.collateral ? '【误中同格】' : '');
    var txt = ffPrefix + (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」' +
      (multi ? ('多段命中 ' + target.name + '（' + perShot + '；命中 ' + chance + '%，掷 ' + rolls.join('/') + '）') : ('命中 ' + target.name + '（' + chance + '%，掷 ' + roll + '）')) + '：';
    if (d.shieldDamage > 0) txt += '护盾-' + d.shieldDamage + ' ';
    if (d.hpDamage > 0) txt += 'HP-' + d.hpDamage + ' ';
    if (result.angelBaneReduced) txt += '【圣裁：非天使目标伤害×' + ((weapon.angelBane && weapon.angelBane.nonAngelMult != null) ? weapon.angelBane.nonAngelMult : 0.25) + '】';
    if (result.angelHuntApPenalty > 0) txt += '【圣印：' + target.name + ' 下次激活 AP-' + result.angelHuntApPenalty + '（累计 -' + (target.angelHuntPenalty || result.angelHuntApPenalty) + '）】';
    if (result.overload) txt += '【护盾过载】';
    if (result.overdraw) txt += '【透支灵能：下次AP-2，闪避减半1回合】';
    if (supAdded > 0) txt += '压制+' + supAdded + ' ';
    txt += d.killed ? '→ 击毁' : ('（HP ' + target.hp + '/' + target.maxHp + '）');
    _log(state, txt, { type: opts.overwatch ? 'overwatch' : 'attack', side: attacker.side });
    _applyRecoil(state, attacker, target, weapon, result);
    return result;
  }
  function _hasAmmo(unit, wi) {
    if (!unit.weaponAmmo) return true;
    var a = unit.weaponAmmo[wi];
    return a == null || a > 0;
  }
  function _weaponOnCooldown(state, unit, wi) {
    var until = unit.weaponCooldown && unit.weaponCooldown[wi];
    return until != null && until >= state.round;
  }
  // v0.27：移动后下一次近战折扣 / 攻击行动点（含折扣）。
  function _meleeMoveDiscountOf(state) {
    var n = state && state.rules ? state.rules.meleeMoveDiscount : null;
    return isNum(n) ? Math.max(0, Math.floor(n)) : 0;
  }
  function _attackAPCost(state, unit, weapon) {
    var base = (weapon && weapon.apCost != null && isNum(weapon.apCost)) ? Math.max(0, Math.floor(weapon.apCost)) : 1;
    var melee = !!(weapon && weapon.melee === true);
    var avail = (unit && unit.nextMeleeDiscount != null && isNum(unit.nextMeleeDiscount)) ? Math.max(0, Math.floor(unit.nextMeleeDiscount)) : 0;
    var discount = (melee && avail > 0) ? Math.min(base, avail) : 0;
    return { baseCost: base, discount: discount, cost: Math.max(0, base - discount), melee: melee, afterMove: avail > 0 };
  }
  /** 当前单位对某武器的实际攻击行动点（含“移动后下一次近战 −1”折扣）：UI/AI 共用。 */
  function getAttackCost(state, uid, wi) {
    var unit = getUnit(state, uid);
    if (!unit) return { ok: false, error: '单位不存在' };
    var weapon = unit.weapons && unit.weapons[Number(wi)];
    if (!weapon) return { ok: false, error: '武器不存在' };
    var ac = _attackAPCost(state, unit, weapon);
    return { ok: true, cost: ac.cost, baseCost: ac.baseCost, discount: ac.discount, melee: ac.melee, afterMove: ac.afterMove, affordable: unit.ap >= ac.cost };
  }
  function getAttackTargets(state, uid, weaponIndex) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    var arena = state.arenas[unit.arenaId];
    var wi = Number(weaponIndex);
    var weapon = unit.weapons[wi];
    if (!weapon) return [];
    if (unit.weaponUsed[wi] && !weapon.unlimited) return [];
    if (!_hasAmmo(unit, wi)) return [];
    if (_weaponOnCooldown(state, unit, wi)) return [];
    var ac = _attackAPCost(state, unit, weapon);
    var apCost = ac.cost;
    if (unit.ap < apCost) return [];
    var out = [];
    arena.units.forEach(function (t) {
      if (!_weaponCanHit(state, arena, unit, weapon, t)) return;
      out.push({
        targetUid: t.uid,
        targetName: t.name,
        targetHp: t.hp,
        targetMaxHp: t.maxHp,
        targetShield: t.shield,
        weaponIndex: wi,
        weaponName: weapon.name,
        hitChance: _calcHitChance(state, unit, t, weapon),
        damage: weapon.damage || 0,
        shots: Math.max(1, Math.floor(weapon.shots || 1)),
        totalDamage: (weapon.damage || 0) * Math.max(1, Math.floor(weapon.shots || 1)),
        distance: hexDistance(unit.x, unit.y, t.x, t.y),
        apCost: apCost,
        baseApCost: ac.baseCost,
        meleeDiscount: ac.discount,
        adjacentRangedPenalty: _adjacentRangedPenalty(state, unit, t, weapon)
      });
    });
    return out;
  }
  function getLegalWeapons(state, uid) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    var out = [];
    unit.weapons.forEach(function (w, wi) {
      if (unit.weaponUsed[wi] && !w.unlimited) return;
      if (!_hasAmmo(unit, wi)) return;
      if (_weaponOnCooldown(state, unit, wi)) return;
      var apCost = _attackAPCost(state, unit, w).cost;
      if (unit.ap < apCost) return;
      if (getAttackTargets(state, uid, wi).length > 0) out.push(wi);
    });
    return out;
  }
  function previewAttack(state, uid, targetUid, weaponIndex) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit, target = getUnit(state, targetUid);
    if (!target) return { ok: false, error: '目标不存在' };
    var arena = state.arenas[unit.arenaId];
    var wi = Number(weaponIndex);
    var weapon = unit.weapons[wi];
    if (!weapon) return { ok: false, error: '武器不存在' };
    if (unit.weaponUsed[wi] && !weapon.unlimited) return { ok: false, error: '该武器本次激活已使用' };
    if (!_hasAmmo(unit, wi)) return { ok: false, error: '该武器弹药已耗尽' };
    if (_weaponOnCooldown(state, unit, wi)) return { ok: false, error: '该武器冷却中（下一轮才能再射击）' };
    var acPv = _attackAPCost(state, unit, weapon);
    if (unit.ap < acPv.cost) return { ok: false, error: '行动点不足' };
    if (!_weaponCanHit(state, arena, unit, weapon, target)) return { ok: false, error: '不在射界/射程/视线内' };
    var pvPerShot = weapon.damage || 0;
    var pvAngelBaneReduced = false;
    if (weapon.angelBane && target.templateId !== 'apex_vanguard') {
      var pvMult = isNum(weapon.angelBane.nonAngelMult) ? weapon.angelBane.nonAngelMult : 1;
      pvPerShot = Math.max(1, roundInt(pvPerShot * pvMult));
      pvAngelBaneReduced = true;
    }
    var pv = { ok: true, hitChance: _calcHitChance(state, unit, target, weapon),
      shots: Math.max(1, Math.floor(weapon.shots || 1)), perShot: pvPerShot,
      totalDamage: pvPerShot * Math.max(1, Math.floor(weapon.shots || 1)),
      steadyAimBonus: (unit.steadyAim && !unit.moved) ? unit.steadyAim : 0,
      angelBaneReduced: pvAngelBaneReduced,
      angelBaneBonus: (weapon.angelBane && target.templateId === 'apex_vanguard') ? (weapon.angelBane.accuracyBonus || 0) : 0,
      angelApPenalty: (weapon.angelBane && target.templateId === 'apex_vanguard') ? (weapon.angelBane.apPenalty || 0) : 0,
      apCost: acPv.cost, baseApCost: acPv.baseCost, meleeDiscount: acPv.discount,
      adjacentRangedPenalty: _adjacentRangedPenalty(state, unit, target, weapon) };
    if (weapon.angelKiller && target.orbitalReaction) {
      var sh = target.shield || 0;
      var dmgv = weapon.damage || 0;
      if (dmgv > sh / 2) {
        var bodyv = dmgv - sh / 2;
        pv.overload = true; pv.overloadBody = Math.round(bodyv); pv.lethal = bodyv >= target.hp; pv.wouldOverdraw = pv.lethal;
        pv.bodyAfterOverdraw = pv.lethal ? Math.round(bodyv / 2) : Math.round(bodyv);
      }
    }
    return pv;
  }
  function _findOverwatchWeapon(state, watcher, target) {
    var arena = state.arenas[watcher.arenaId];
    // v0.8：近防炮（ciws）优先用于警戒射击；都可用时先近防炮。
    for (var pass = 0; pass < 2; pass++) {
      for (var wi = 0; wi < watcher.weapons.length; wi++) {
        var w = watcher.weapons[wi];
        if (!!w.ciws !== (pass === 0)) continue;
        if (!_hasAmmo(watcher, wi)) continue;
        if (_weaponOnCooldown(state, watcher, wi)) continue;
        // v0.29：武器级永警戒（防空导弹）本阶段已打过则不再用（普通警戒也不能重复用同一发）。
        if (w.alwaysOverwatch && watcher.weaponOverwatchUsed && watcher.weaponOverwatchUsed[wi]) continue;
        if (_weaponCanHit(state, arena, watcher, w, target)) return wi;
      }
    }
    return -1;
  }
  // v0.29：不开普通警戒也能用的武器级“永远警戒”武器（当前只有防空车的防空导弹）。
  function _findAutoOverwatchWeapon(state, watcher, target) {
    var arena = state.arenas[watcher.arenaId];
    for (var wi = 0; wi < (watcher.weapons || []).length; wi++) {
      var w = watcher.weapons[wi];
      if (!w.alwaysOverwatch) continue;
      if (watcher.weaponOverwatchUsed && watcher.weaponOverwatchUsed[wi]) continue;
      if (!_hasAmmo(watcher, wi)) continue;
      if (_weaponOnCooldown(state, watcher, wi)) continue;
      if (_weaponCanHit(state, arena, watcher, w, target)) return wi;
    }
    return -1;
  }
  function _triggerOverwatch(state, movingUnit) {
    if (!state.rules.overwatchEnabled) return;
    var arena = state.arenas[movingUnit.arenaId];
    // v0.29：候选不再只限 overwatch 单位——没开警戒也可能有武器级永警戒（防空导弹）。
    var watchers = arena.units.filter(function (u) { return u.side !== movingUnit.side && u.hp > 0; });
    for (var i = 0; i < watchers.length; i++) {
      if (movingUnit.hp <= 0) break;
      var w = watchers[i];
      var wi = -1, usedNormal = false;
      if (w.overwatch) {
        wi = _findOverwatchWeapon(state, w, movingUnit);
        if (wi < 0) continue;
        w.overwatch = false;
        usedNormal = true;
      } else {
        wi = _findAutoOverwatchWeapon(state, w, movingUnit);
        if (wi < 0) continue;
      }
      if (w.weapons[wi].alwaysOverwatch && w.weaponOverwatchUsed) w.weaponOverwatchUsed[wi] = true;
      _applyAttack(state, w, movingUnit, wi, { overwatch: true, noOverwatchPenalty: !!w.weapons[wi].ciws });
      if (!usedNormal) { /* 没开普通警戒：不消耗/不设置 overwatch */ }
    }
  }
  // v0.29：任何形态/层间转场（经过空中）→ 武器级永警戒的防空导弹自动警戒射击；不需要、不消耗、不改变 unit.overwatch。
  // 每次转场每个合格防空车 1 发（用掉该武器的 weaponOverwatchUsed；重新装填后才能再打）；空中命中（airHit）。
  function _transitMissileOverwatch(state, unit) {
    var out = [];
    if (!state || !state.rules || state.rules.overwatchEnabled === false) return out;
    if (!unit || unit.hp <= 0) return out;
    var arena = state.arenas[unit.arenaId];
    if (!arena || !arena.units) return out;
    var watchers = arena.units.filter(function (u) { return u.side !== unit.side && u.hp > 0; });
    for (var i = 0; i < watchers.length; i++) {
      if (unit.hp <= 0) break;
      var w = watchers[i];
      var wi = -1;
      for (var k = 0; k < (w.weapons || []).length; k++) {
        var wp = w.weapons[k];
        if (!(wp.alwaysOverwatch && wp.missile && wp.antiAir)) continue; // 只永警戒的防空导弹（速射高炮不算）
        if (w.weaponOverwatchUsed && w.weaponOverwatchUsed[k]) continue;
        if (!_hasAmmo(w, k)) continue;
        if (_weaponOnCooldown(state, w, k)) continue;
        if (!_weaponCanHit(state, arena, w, wp, unit, { airTransit: true })) continue;
        wi = k; break;
      }
      if (wi < 0) continue;
      if (w.weaponOverwatchUsed) w.weaponOverwatchUsed[wi] = true;
      var res = _applyAttack(state, w, unit, wi, { overwatch: true, airHit: true });
      out.push({ attackerUid: w.uid, attackerName: w.name, weaponIndex: wi, weaponName: w.weapons[wi].name, result: res });
    }
    return out;
  }

  // ---------------------------------------------------------------- 技能
  function _abilityCheck(state, unit, abilityId) {
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return { ok: false, reason: '未知技能' };
    if (!(unit.abilities || []).some(function (a) { return a === abilityId; })) return { ok: false, reason: '未拥有该技能' };
    var cd = unit.cooldowns[abilityId] || 0;
    if (cd > 0) return { ok: false, reason: '冷却中（还需 ' + cd + ' 轮）', cooldown: cd };
    // v0.28：过载机动仍在生效时不能重复施放（防止跨战场结算让冷却提前归零后刷新）。
    if (ab.effect === 'evasionBuff' && unit.evasionBuffUntil != null && state.round <= unit.evasionBuffUntil) {
      return { ok: false, reason: '「' + (ab.name || abilityId) + '」仍在生效（到第 ' + unit.evasionBuffUntil + ' 轮结束）' };
    }
    if (state.winner) return { ok: false, reason: '对局已结束' };
    if (state.arenas[unit.arenaId].type === 'orbit' && ab.targetArena === 'same' && ab.effect === 'wreckPush' && !ab.requiresWreckToken) return { ok: false, reason: '只能在战场使用' };
    if (ab.groundOnly && _arenaTypeIsOrbit(state.arenas[unit.arenaId])) return { ok: false, reason: '只能在地面战场使用' };
    if (ab.sourceArenaType && state.arenas[unit.arenaId].type !== ab.sourceArenaType) return { ok: false, reason: '该技能只能在' + (PHASE_NAMES[ab.sourceArenaType] || ab.sourceArenaType) + '层使用' };
    // v0.14：每单位限一次（委以重任）；整局记录在 unit.usedOnce。
    if (ab.oncePerUnit && unit.usedOnce && unit.usedOnce[abilityId]) return { ok: false, reason: '该单位已使用过「' + (ab.name || abilityId) + '」（每单位限一次）' };
    var apCost = ab.apCost != null ? ab.apCost : 1;
    if (unit.ap < apCost) return { ok: false, reason: '行动点不足' };
    var cpCost = ab.cpCost || 0;
    if ((state.cp[unit.side] || 0) < cpCost) return { ok: false, reason: '指挥点不足' };
    if (ab.requiresOrbitalControl && getOrbitalControl(state).side !== unit.side) return { ok: false, reason: '没有轨道控制权' };
    if (ab.requiresOrbitalControl && unit.side === 'concord' && getCommandStatus(state).orbitalDisabled) return { ok: false, reason: '轨道指挥节点已损失，帝国轨道技能不可用' };
    if (ab.effect === 'boardShip') {
      if (!_boardTargets(state, unit, ab).length) return { ok: false, reason: '没有可跳帮的战舰（需临近，且已累计 Angel 近战伤害 ≥ 舰最大HP的 1/4）' };
    }
    if (ab.effect === 'sabotage') {
      var sArena = state.arenas[unit.arenaId];
      var sRange = ab.range != null ? ab.range : 3;
      var sObj = (sArena && sArena.objectives || []).some(function (o) { return !o.destroyed && hexDistance(unit.x, unit.y, o.x, o.y) <= sRange; });
      if (!sObj) return { ok: false, reason: '当前战场 ' + sRange + ' 格内没有可破坏的据点' };
    }
    if (ab.effect === 'wreckPush') {
      if (ab.requiresWreckToken) {
        if (!(unit.wreckTokens && unit.wreckTokens.length)) return { ok: false, reason: '附近没有可用舰骸（需在 4 格内有敌舰被击毁）' };
      } else if (state.pendingWrecks.length === 0) return { ok: false, reason: '没有待处理的坠舰' };
    }
    if (ab.targetArena === 'anyGround' && !state.arenaOrder.some(function (id) { return state.arenas[id].type !== 'orbit' && state.arenas[id].type !== 'space'; })) {
      return { ok: false, reason: '本局没有地面战场' };
    }
    return { ok: true };
  }
  function getLegalAbilities(state, uid) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    return (unit.abilities || []).map(function (id) {
      var ab = state.content.abilities[id] || { name: id };
      var chk = _abilityCheck(state, unit, id);
      return { id: id, ability: ab, ok: !!chk.ok, reason: chk.reason || '', cooldown: chk.cooldown || 0 };
    });
  }
  function _abilityRange(ab) { return ab.range != null ? ab.range : 99; }
  function _targetArenaIdsFor(state, unit, ab) {
    if (ab.targetArena === 'anyGround') {
      return state.arenaOrder.filter(function (id) {
        var a = state.arenas[id];
        return a.type !== 'orbit' && a.type !== 'space';
      });
    }
    return [unit.arenaId];
  }
  function _boardTargets(state, unit, ab) {
    var out = [];
    if (unit.templateId !== 'apex_vanguard' || unit.boarded) return out;
    var arena = state.arenas[unit.arenaId];
    if (!arena) return out;
    var range = ab.range != null ? ab.range : 1;
    var th = ab.threshold != null ? ab.threshold : 0.25;
    arena.units.forEach(function (u) {
      if (u.side === unit.side || !u.ship || u.hp <= 0 || u.boardedBy) return;
      if (_unitMinDistance(unit, u) > range) return;
      if ((u.meleeDamage || 0) < Math.ceil((u.maxHp || 0) * th)) return;
      out.push({ arenaId: unit.arenaId, x: u.x, y: u.y, targetUid: u.uid, targetName: u.name });
    });
    return out;
  }
  function _abilityTargetLegal(state, unit, ab, target) {
    if (ab.target === 'self') return true;
    if (!target) return false;
    if (ab.effect === 'boardShip') {
      return _boardTargets(state, unit, ab).some(function (t) { return t.targetUid === target.targetUid; });
    }
    var arenaId = ab.targetArena === 'anyGround' ? target.arenaId : unit.arenaId;
    if (!arenaId || !state.arenas[arenaId]) return false;
    if (_targetArenaIdsFor(state, unit, ab).indexOf(arenaId) < 0) return false;
    var arena = state.arenas[arenaId];
    if (!inBounds(arena, target.x, target.y)) return false;
    if (ab.effect === 'orbitalLaser') return !!_laserTargetAt(arena, unit.side, target.x, target.y);
    if (ab.targetArena === 'anyGround') return true;
    var d = hexDistance(unit.x, unit.y, target.x, target.y);
    var minR = ab.minRange != null ? ab.minRange : 0;
    var maxR = _abilityRange(ab);
    if (d < minR || d > maxR) return false;
    if (ab.effect === 'blink') {
      if (d < 1) return false;
      if (!_canPlaceUnit(state, arena, target.x, target.y, unit.side, unit.size, unit.domain, unit.uid)) return false;
    }
    if (ab.effect === 'wreckPush') {
      if (arena.type === 'orbit' || arena.type === 'space') return false;
    }
    return true;
  }
  function getAbilityTargets(state, uid, abilityId) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return [];
    var chk = _abilityCheck(state, unit, abilityId);
    if (!chk.ok) return [];
    if (ab.target === 'self') return [{ arenaId: unit.arenaId, x: unit.x, y: unit.y }];
    var out = [];
    var arenaIds = _targetArenaIdsFor(state, unit, ab);
    if (ab.effect === 'boardShip') return _boardTargets(state, unit, ab);
    if (ab.effect === 'sabotage') {
      var arS = state.arenas[unit.arenaId];
      var rS = ab.range != null ? ab.range : 3;
      (arS.objectives || []).forEach(function (o) {
        if (!o.destroyed && hexDistance(unit.x, unit.y, o.x, o.y) <= rS) out.push({ arenaId: unit.arenaId, x: o.x, y: o.y, objectiveId: o.id });
      });
      return out;
    }
    if (ab.effect === 'orbitalLaser') {
      var seen = {};
      arenaIds.forEach(function (aid) {
        var ar = state.arenas[aid];
        ar.units.forEach(function (u) {
          if (u.side === unit.side || u.domain !== 'ground') return;
          _unitCells(u).forEach(function (c) {
            var k = aid + ':' + c.x + ':' + c.y;
            if (!seen[k]) { seen[k] = true; out.push({ arenaId: aid, x: c.x, y: c.y }); }
          });
        });
      });
      return out;
    }
    arenaIds.forEach(function (aid) {
      var arena = state.arenas[aid];
      var maxR = _abilityRange(ab), minR = ab.minRange || 0;
      for (var y = 0; y < arena.height; y++) {
        for (var x = 0; x < arena.width; x++) {
          var t = { arenaId: aid, x: x, y: y };
          if (ab.targetArena === 'anyGround') {
            out.push(t);
          } else {
            var d = hexDistance(unit.x, unit.y, x, y);
            if (d < minR || d > maxR) continue;
            if (_abilityTargetLegal(state, unit, ab, t)) out.push(t);
          }
        }
      }
    });
    return out;
  }
  function _affectedBy(state, affected, casterSide, target) {
    if (affected === 'enemies') return target.side !== casterSide;
    if (affected === 'allies') return target.side === casterSide;
    return true;
  }
  function _resolveWreckImpact(state, wreck, arenaId, tx, ty, opts) {
    opts = opts || {};
    var arena = state.arenas[arenaId];
    if (!arena) return { affected: 0 };
    var radius = opts.impactRadius != null ? opts.impactRadius : (wreck.impactRadius != null ? wreck.impactRadius : 1);
    var tRadius = opts.terrainRadius != null ? opts.terrainRadius : (wreck.terrainRadius != null ? wreck.terrainRadius : 1);
    var terrain = opts.terrain || wreck.terrain || 'wreck';
    var damage = opts.damage != null ? opts.damage : (wreck.damage || 12);
    var dbd = opts.damageByDistance || null;
    var affected = opts.affects || 'all';
    var casterSide = opts.casterSide || null;
    var killerSide = opts.killerSide || casterSide;
    var victims = arena.units.filter(function (u) {
      return _hexToUnitMinDistance(tx, ty, u) <= radius && _affectedBy(state, affected, casterSide, u);
    });
    var parts = [];
    victims.forEach(function (u) {
      // v0.9：陨星 40/40/24/12（目标+6 格直击）按最近格距；旧 wreck 仍用固定 damage。
      var dist = _hexToUnitMinDistance(tx, ty, u);
      var dmgU = dbd ? (dbd[Math.min(dist, dbd.length - 1)] || 0) : damage;
      var d = _damageUnit(state, u, dmgU, killerSide);
      var s = u.name + '（距' + dist + '，' + dmgU + '伤）' + '：';
      if (d.shieldDamage > 0) s += '护盾-' + d.shieldDamage + ' ';
      if (d.hpDamage > 0) s += 'HP-' + d.hpDamage + ' ';
      s += d.killed ? '→ 击毁' : ('HP ' + u.hp + '/' + u.maxHp);
      parts.push(s);
    });
    var changed = [];
    if (terrain) changed = _addTerrain(state, arena, tx, ty, tRadius, terrain);
    _log(state, (opts.label || '坠舰') + ' 砸向 ' + (PHASE_NAMES[arena.type] || arena.type) + '战场 (' + tx + ',' + ty + ')：' +
      (parts.length ? parts.join('；') : '未波及单位') +
      (changed.length ? '；生成 ' + changed.length + ' 格 ' + ((state.content.terrains[terrain] && state.content.terrains[terrain].name) || terrain) + ' 地形' : ''),
      { type: 'wreck', side: killerSide });
    return { affected: victims.length };
  }
  function _autoCrashWrecks(state) {
    if (!state.pendingWrecks.length) return;
    var groundIds = state.arenaOrder.filter(function (id) {
      var a = state.arenas[id];
      return a.type !== 'orbit' && a.type !== 'space';
    });
    if (!groundIds.length) {
      var n = state.pendingWrecks.length;
      state.pendingWrecks = [];
      state.stats.autoWrecks += n;
      _log(state, '无地面战场，' + n + ' 艘坠舰滑入深空', { type: 'wreck' });
      return;
    }
    var pending = state.pendingWrecks.slice();
    state.pendingWrecks = [];
    for (var i = 0; i < pending.length; i++) {
      var w = pending[i];
      var withUnits = groundIds.filter(function (id) { return state.arenas[id].units.length > 0; });
      var pool = withUnits.length ? withUnits : groundIds;
      var aid = pool[randInt(state, pool.length)];
      var arena = state.arenas[aid];
      var tx, ty;
      if (arena.units.length) {
        var u = arena.units[randInt(state, arena.units.length)];
        tx = u.x; ty = u.y;
      } else {
        tx = randInt(state, arena.width); ty = randInt(state, arena.height);
      }
      _log(state, '坠舰「' + w.name + '」失控坠落', { type: 'wreck', side: w.side });
      _resolveWreckImpact(state, w, aid, tx, ty, { affects: 'all', casterSide: null, killerSide: null, damage: w.damage, impactRadius: w.impactRadius, terrainRadius: w.terrainRadius, terrain: w.terrain, label: '坠舰「' + w.name + '」' });
      state.stats.autoWrecks += 1;
    }
  }
  // v0.5 轨道反应：带 orbitalReaction 的单位（天使之羽）在轨道伤害结算前，按有效闪避尝试向远离中心移动；
  // 普通合成人没有该字段，原地不动。有效闪避受火力压制与围猎光环影响。返回 reaction 记录。
  function _orbitalReactionSteps(state, u) {
    var supPen = state.rules.suppressionPenalty == null ? 5 : state.rules.suppressionPenalty;
    var eff = Math.max(0, _effectiveEvasion(state, u) - (u.suppression || 0) * supPen - _evasionAuraPenalty(state, u));
    return Math.min(3, Math.floor(eff / 10));
  }
  function _orbitalReactionMove(state, arena, u, cx, cy) {
    var steps = _orbitalReactionSteps(state, u);
    var fromX = u.x, fromY = u.y, moved = 0;
    for (var s = 0; s < steps; s++) {
      var curD = _hexToUnitMinDistance(cx, cy, u);
      var best = null, bestD = curD;
      for (var d = 0; d < 6; d++) {
        var nb = neighbor(u.x, u.y, d);
        if (!inBounds(arena, nb.x, nb.y)) continue;
        var nd = _hexToUnitMinDistance(cx, cy, { footprint: u.footprint, x: nb.x, y: nb.y, uid: u.uid });
        if (nd <= bestD) continue;
        if (!_canPlaceFootprint(state, arena, nb.x, nb.y, u.footprint, u.side, u.domain, u.uid)) continue;
        best = nb; bestD = nd;
      }
      if (!best) break;
      u.x = best.x; u.y = best.y; moved++;
    }
    return { moved: moved, fromX: fromX, fromY: fromY, x: u.x, y: u.y, steps: steps };
  }
  function _orbitalReactions(state, arena, cx, cy, radius, result) {
    var list = arena.units.slice();
    var reactions = [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (!u.orbitalReaction) continue;
      if (_hexToUnitMinDistance(cx, cy, u) > radius) continue;
      var r = _orbitalReactionMove(state, arena, u, cx, cy);
      r.uid = u.uid; r.name = u.name;
      reactions.push(r);
      if (r.moved > 0) _log(state, '【轨道规避】' + u.name + ' 向远离中心的方向移动 ' + r.moved + ' 格（有效闪避 ' + Math.max(0, (u.evasion || 0) - (u.suppression || 0) * (state.rules.suppressionPenalty == null ? 5 : state.rules.suppressionPenalty) - _evasionAuraPenalty(state, u)) + '）', { type: 'switch', side: u.side });
    }
    if (result) result.reactions = reactions;
    return reactions;
  }
  // 轨道激光：锁定目标格上的一个敌方地面单位（同格多个取 HP+护盾最高），光束之后每轮追着目标锚点打。
  function _laserTargetAt(arena, side, x, y) {
    var cands = arena.units.filter(function (u) {
      return u.side !== side && u.domain === 'ground' && _unitCells(u).some(function (c) { return c.x === x && c.y === y; });
    });
    cands.sort(function (a, b) { return ((b.hp + b.shield) - (a.hp + a.shield)) || (a.uid < b.uid ? -1 : 1); });
    return cands[0] || null;
  }
  function _tickBeam(state, beam) {
    var result = { ok: true, laser: true, beamId: beam.id, affected: 0, reactions: [] };
    var target = getUnit(state, beam.targetUid);
    if (!target || target.hp <= 0 || target.domain !== 'ground') {
      result.targetGone = true;
      _log(state, '【轨道激光】目标已失效，光束消散', { type: 'ability', side: beam.side });
      return result;
    }
    var arena = state.arenas[target.arenaId];
    var radius = beam.radius != null ? beam.radius : 1;
    var cx = target.x, cy = target.y;
    _orbitalReactions(state, arena, cx, cy, radius, result);
    cx = target.x; cy = target.y; // 追踪：目标（若为天使）移动后，中心跟着它
    var dmgByDist = Array.isArray(beam.damageByDistance) && beam.damageByDistance.length ? beam.damageByDistance : [12, 4];
    var td = beam.targetDomains || ['ground'];
    var victims = arena.units.filter(function (u) {
      if (td.indexOf(u.domain) < 0) return false;
      return _hexToUnitMinDistance(cx, cy, u) <= radius;
    });
    var parts = [];
    victims.forEach(function (u) {
      var dist = _hexToUnitMinDistance(cx, cy, u);
      var dmgU = dmgByDist[Math.min(dist, dmgByDist.length - 1)] || 0;
      var lr = _laserResistOf(state, u);
      if (lr > 0) dmgU = Math.round(dmgU * (1 - lr)); // v0.8 烟雾激光减伤
      var d = _damageUnit(state, u, dmgU, beam.side);
      var s = u.name + '（距' + dist + '，' + dmgU + '伤）' + '：';
      if (d.shieldDamage > 0) s += '护盾-' + d.shieldDamage + ' ';
      if (d.hpDamage > 0) s += 'HP-' + d.hpDamage + ' ';
      s += d.killed ? '→ 击毁' : ('HP ' + u.hp + '/' + u.maxHp);
      parts.push(s);
    });
    _log(state, '【轨道激光】' + (beam.sourceName ? beam.sourceName + ' 的' : '') + '光束追踪 ' + target.name + '：' +
      (parts.length ? parts.join('；') : '未命中任何单位'), { type: 'ability', side: beam.side });
    result.affected = victims.length;
    result.targetUid = target.uid;
    result.targetGone = target.hp <= 0;
    return result;
  }
  function _tickBeams(state, arena) {
    if (!state.beams || !state.beams.length) return;
    var copy = state.beams.slice();
    for (var i = 0; i < copy.length; i++) {
      var beam = copy[i];
      if (state.beams.indexOf(beam) < 0) continue;
      var res = _tickBeam(state, beam);
      beam.remaining -= 1;
      if (beam.remaining <= 0 || res.targetGone) {
        var idx = state.beams.indexOf(beam);
        if (idx >= 0) state.beams.splice(idx, 1);
      }
    }
  }
  function getBeams(state) { return (state && state.beams) ? state.beams.map(function (b) { return Object.assign({}, b); }) : []; }
  // v0.5 队形：同一模板可带多个 footprint 形状；激活时花 1 AP 在锚点不变的前提下换队形（新形状必须合法）。
  function getFormations(state, uid) {
    var unit = getUnit(state, uid);
    if (!unit) return [];
    var arena = state.arenas[unit.arenaId];
    return (unit.footprints || []).map(function (sh, i) {
      var ok = _canPlaceFootprint(state, arena, unit.x, unit.y, sh.cells, unit.side, unit.domain, unit.uid);
      return { index: i, name: sh.name || ('队形' + (i + 1)), cells: sh.cells.map(function (c) { return c.slice(); }), absCells: _cellsAt(unit.x, unit.y, sh.cells), current: i === unit.shape, ok: ok };
    });
  }
  function setFormation(state, uid, shapeIndex) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    var shapes = unit.footprints || [];
    var idx = Number(shapeIndex);
    if (!shapes[idx]) return { ok: false, error: '没有该队形' };
    if (idx === unit.shape) return { ok: false, error: '已经是该队形' };
    var arena = state.arenas[unit.arenaId];
    if (!_canPlaceFootprint(state, arena, unit.x, unit.y, shapes[idx].cells, unit.side, unit.domain, unit.uid)) return { ok: false, error: '新队形有格子被占/不可进入' };
    if (unit.ap < 1) return { ok: false, error: '行动点不足（换队形需要 1 AP）' };
    unit.shape = idx;
    unit.footprint = shapes[idx].cells.map(function (c) { return c.slice(); });
    unit.size = unit.footprint.length;
    unit.ap -= 1;
    _log(state, unit.name + ' 变换队形为「' + (shapes[idx].name || ('队形' + (idx + 1))) + '」', { type: 'move', side: unit.side });
    postAction(state, unit);
    return { ok: true, unitUid: unit.uid, shape: idx, ap: unit.ap };
  }
  function useAbility(state, uid, abilityId, target) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return { ok: false, error: '未知技能' };
    var chk = _abilityCheck(state, unit, abilityId);
    if (!chk.ok) return { ok: false, error: chk.reason };
    if (ab.target !== 'self') {
      if (!target) return { ok: false, error: '需要选择目标' };
      if (!_abilityTargetLegal(state, unit, ab, target)) return { ok: false, error: '目标不合法' };
    }
    var apCost = ab.apCost != null ? ab.apCost : 1;
    var cpCost = ab.cpCost || 0;
    var arena = state.arenas[unit.arenaId];
    var cx = unit.x, cy = unit.y;
    var result = { ok: true, abilityId: abilityId, effect: ab.effect };
    if (ab.effect === 'heal') {
      var heal = ab.heal || 0;
      var before = unit.hp;
      unit.hp = Math.min(unit.maxHp, unit.hp + heal);
      var sh = ab.shield || 0;
      var sbefore = unit.shield;
      if (sh > 0) unit.shield = Math.min(unit.maxShield, unit.shield + sh);
      result.healed = unit.hp - before;
      result.shieldRestored = unit.shield - sbefore;
      _log(state, unit.name + ' 使用「' + ab.name + '」：HP+' + result.healed + (result.shieldRestored ? ' 护盾+' + result.shieldRestored : ''), { type: 'ability', side: unit.side });
    } else if (ab.effect === 'blink') {
      unit.x = target.x; unit.y = target.y;
      result.x = target.x; result.y = target.y;
      _log(state, unit.name + ' 使用「' + ab.name + '」跃迁至 (' + target.x + ',' + target.y + ')', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'strike') {
      var aid = ab.targetArena === 'anyGround' ? target.arenaId : unit.arenaId;
      var tarena = state.arenas[aid];
      var radius = ab.radius != null ? ab.radius : 0;
      var damage = ab.damage != null ? ab.damage : 0;
      var affects = ab.affects || 'enemies';
      var ffTriggered = false;
      // 旧 v0.4 兼容：若旧内容仍带 friendlyFireWhen，则按旧逻辑；v0.5 内容一律 affects:'all'、无特攻。
      if (ab.friendlyFireWhen) {
        ffTriggered = tarena.units.some(function (u) {
          return u.side !== unit.side && u.templateId === ab.friendlyFireWhen && u.domain === 'ground' &&
            hexDistance(u.x, u.y, target.x, target.y) <= radius;
        });
        if (ffTriggered) affects = 'all';
      }
      // v0.5 轨道反应：带 orbitalReaction 的单位（天使）在伤害前尝试远离中心；普通合成人不动。
      if ((ab.requiresOrbitalControl || ab.damageByDistance) && !ab.noOrbitalReaction) _orbitalReactions(state, tarena, target.x, target.y, radius, result);
      var td = Array.isArray(ab.targetDomains) ? ab.targetDomains : null;
      var dmgByDist = Array.isArray(ab.damageByDistance) && ab.damageByDistance.length ? ab.damageByDistance : null;
      var victims = tarena.units.filter(function (u) {
        if (_hexToUnitMinDistance(target.x, target.y, u) > radius) return false;
        if (td && td.indexOf(u.domain) < 0) return false;
        return _affectedBy(state, affects, unit.side, u);
      });
      var parts = [];
      victims.forEach(function (u) {
        var dist = _hexToUnitMinDistance(target.x, target.y, u);
        var extra = (ab.bonusVs && isNum(ab.bonusVs[u.templateId])) ? ab.bonusVs[u.templateId] : 0;
        var dmgU = dmgByDist ? (dmgByDist[Math.min(dist, dmgByDist.length - 1)] || 0) : (damage + extra);
        var d = _damageUnit(state, u, dmgU, unit.side);
        var s = u.name + '（距' + dist + '，' + dmgU + '伤）' + '：';
        if (extra) s += '（对' + u.name + ' +' + extra + '）';
        if (d.shieldDamage > 0) s += '护盾-' + d.shieldDamage + ' ';
        if (d.hpDamage > 0) s += 'HP-' + d.hpDamage + ' ';
        s += d.killed ? '→ 击毁' : ('HP ' + u.hp + '/' + u.maxHp);
        parts.push(s);
      });
      if (ab.addTerrain) _addTerrain(state, tarena, target.x, target.y, ab.terrainRadius != null ? ab.terrainRadius : 0, ab.addTerrain);
      // v0.13：只有帝国「轨道齐射」（concord_orbital_strike）命中天使之羽才 +1 CP；
      // 联合火力网/电磁脉冲蜂群/战略支援等其它 strike 技能不触发（否则 CP 经济失控）。
      var isOrbitalBarrage = unit.side === 'concord' && (ab.id === 'concord_orbital_strike' || ab.name === '轨道齐射');
      var hitAngel = isOrbitalBarrage && victims.some(function (u) { return u.templateId === 'apex_vanguard'; });
      if (hitAngel) {
        var capCP = state.rules.cpCap != null ? state.rules.cpCap : 6;
        var beforeCP = state.cp.concord;
        state.cp.concord = Math.min(capCP, state.cp.concord + 1);
        result.cpRefund = state.cp.concord - beforeCP;
        _log(state, '【嘉奖】「' + ab.name + '」命中天使之羽，黑棱帝国 CP+' + result.cpRefund + '（当前 CP ' + state.cp.concord + '）', { type: 'vp', side: 'concord' });
      }
      var strikeTag = (affects === 'all') ? '【无差别·友军也伤】' : ((td && td.length === 1 && td[0] === 'ground') ? '【对地】' : '');
      _log(state, unit.name + ' 使用「' + ab.name + '」' + strikeTag + '打击 ' + (PHASE_NAMES[tarena.type] || tarena.type) + '战场 (' + target.x + ',' + target.y + ')：' +
        (parts.length ? parts.join('；') : '未命中任何单位'), { type: 'ability', side: unit.side });
      if (ab.requiresOrbitalControl) state.stats[unit.side].orbitalStrikes += 1;
      result.affected = victims.length;
      result.friendlyFire = (affects === 'all') || ffTriggered;
    } else if (ab.effect === 'orbitalLaser') {
      var laid = ab.targetArena === 'anyGround' ? target.arenaId : unit.arenaId;
      var larena = state.arenas[laid];
      if (!larena) return { ok: false, error: '目标战场不存在' };
      var lock = _laserTargetAt(larena, unit.side, target.x, target.y);
      if (!lock) return { ok: false, error: '目标格没有可锁定的敌方地面单位' };
      var beam = {
        id: 'b' + (++state.beamCounter), side: unit.side, targetUid: lock.uid,
        remaining: ab.duration != null ? Math.max(1, Math.floor(ab.duration)) : 3,
        radius: ab.radius != null ? Math.max(0, ab.radius) : 1,
        damageByDistance: Array.isArray(ab.damageByDistance) ? ab.damageByDistance.slice() : [12, 4],
        targetDomains: Array.isArray(ab.targetDomains) ? ab.targetDomains.slice() : ['ground'],
        sourceName: unit.name, abilityName: ab.name
      };
      state.beams.push(beam);
      var tick = _tickBeam(state, beam);
      beam.remaining -= 1;
      if (beam.remaining <= 0 || tick.targetGone) {
        var bidx = state.beams.indexOf(beam);
        if (bidx >= 0) state.beams.splice(bidx, 1);
      }
      result.beamId = beam.id;
      result.targetUid = lock.uid;
      result.laser = true;
      result.affected = tick.affected;
      result.reactions = tick.reactions || [];
      if (ab.requiresOrbitalControl) state.stats[unit.side].orbitalLasers += 1;
    } else if (ab.effect === 'boardShip') {
      // v0.20 跳帮：2AP，进入已累计近战 ≥1/4 最大HP 的邻近战舰；Angel 不可选中，下回合舰毁。
      var bShip = arena.units.filter(function (u) { return u.uid === target.targetUid; })[0];
      if (!bShip || bShip.side === unit.side || !bShip.ship || bShip.hp <= 0) return { ok: false, error: '目标不是可跳帮的舰' };
      if (bShip.boardedBy) return { ok: false, error: '该舰已被跳帮' };
      var bTh = ab.threshold != null ? ab.threshold : 0.25;
      if ((bShip.meleeDamage || 0) < Math.ceil((bShip.maxHp || 0) * bTh)) return { ok: false, error: '近战伤害尚未累计到该舰最大HP的 1/4' };
      if (_unitMinDistance(unit, bShip) > (ab.range != null ? ab.range : 1)) return { ok: false, error: '不在跳帮距离内' };
      bShip.boardedBy = unit.uid;
      unit.boarded = true; unit.boardedShipUid = bShip.uid;
      unit.x = bShip.x; unit.y = bShip.y; unit.ap = 0; unit.done = true;
      result.targetUid = bShip.uid; result.boarded = true; result.shipName = bShip.name;
      _log(state, '【跳帮】' + unit.name + ' 突入「' + bShip.name + '」内部（近战累计 ' + (bShip.meleeDamage || 0) + ' ≥ ' + Math.ceil((bShip.maxHp || 0) * bTh) + '）：不受外来攻击；下回合开始时该舰直接击毁', { type: 'attack', side: unit.side });
      finishActivation(state, unit);
    } else if (ab.effect === 'evasionBuff') {
      // v0.28「过载机动」：2AP，闪避 +evasionBonus（55→95），持续到施放轮 +durationRounds 结束（当轮余下 + 下一轮整轮）。
      var eb = ab.evasionBonus != null ? Number(ab.evasionBonus) : 40;
      var ebDur = ab.durationRounds != null ? Math.max(0, Math.floor(ab.durationRounds)) : 1;
      unit.evasionBuffBonus = eb;
      unit.evasionBuffUntil = state.round + ebDur;
      result.evasionBonus = eb;
      result.untilRound = unit.evasionBuffUntil;
      _log(state, unit.name + ' 使用「' + ab.name + '」：闪避 +' + eb + '（至第 ' + unit.evasionBuffUntil + ' 轮结束）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'restoreAP') {
      // v0.14「委以重任」：3CP/0AP，每单位一次，为自己恢复 AP（不超过最大 AP）。
      var rGain = ab.apGain != null ? ab.apGain : 2;
      var rMax = _maxAPFor(state, unit);
      var rBefore = unit.ap;
      unit.ap = Math.min(rMax, unit.ap + rGain);
      unit.usedOnce[abilityId] = true;
      result.apGain = unit.ap - rBefore; result.ap = unit.ap;
      _log(state, unit.name + ' 使用「' + ab.name + '」：AP+' + result.apGain + '（' + rBefore + '→' + unit.ap + '/' + rMax + '；每单位一次）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'sabotage') {
      // v0.11 断点破坏：当前战场 ≤range 的未破坏据点 → 永久失效 + Apex 一次性 VP。
      var sabArena = state.arenas[unit.arenaId];
      var sabObj = (sabArena.objectives || []).filter(function (o) {
        return o.id === (target.objectiveId != null ? target.objectiveId : '') || (target.objectiveId == null && o.x === target.x && o.y === target.y);
      })[0];
      if (!sabObj) return { ok: false, error: '目标据点不存在' };
      if (sabObj.destroyed) return { ok: false, error: '该据点已经被破坏' };
      if (hexDistance(unit.x, unit.y, sabObj.x, sabObj.y) > (ab.range != null ? ab.range : 3)) return { ok: false, error: '据点不在断点距离内' };
      sabObj.destroyed = true;
      var sabVP = ab.vp != null ? ab.vp : ((state.rules.vp && state.rules.vp.sabotage != null) ? state.rules.vp.sabotage : 3);
      state.vp[unit.side] += sabVP;
      if (state.stats[unit.side]) state.stats[unit.side].vp += sabVP;
      _log(state, '【断点】' + unit.name + ' 破坏「' + (sabObj.name || sabObj.id) + '」：据点受损（仍可占领，收益减半至 ' + _objectiveVp(sabObj) + ' VP），' + SIDE_NAMES[unit.side] + ' VP+' + sabVP + '（当前 VP ' + state.vp.concord + ':' + state.vp.apex + '）', { type: 'vp', side: unit.side });
      result.objectiveId = sabObj.id;
      result.destroyed = true;
      result.vp = sabVP;
    } else if (ab.effect === 'wreckPush') {
      var wreck = null;
      var destArenaId = unit.arenaId;
      if (ab.requiresWreckToken) {
        if (!unit.wreckTokens || !unit.wreckTokens.length) return { ok: false, error: '附近没有可用舰骸（需在 4 格内有敌舰被击毁）' };
        wreck = unit.wreckTokens.shift();
        destArenaId = target.arenaId || unit.arenaId;
        if (state.arenas[destArenaId].type === 'orbit' || state.arenas[destArenaId].type === 'space') return { ok: false, error: '只能砸向地面战场' };
      } else {
        if (!state.pendingWrecks.length) return { ok: false, error: '没有待处理的坠舰' };
        if (target.arenaId && target.arenaId !== unit.arenaId) return { ok: false, error: '只能在当前战场使用' };
        if (arena.type === 'orbit' || arena.type === 'space') return { ok: false, error: '只能在战场推动坠舰' };
        var wiIndex = 0;
        if (target.wreckId) {
          var idx = state.pendingWrecks.findIndex(function (w) { return w.id === target.wreckId; });
          if (idx >= 0) wiIndex = idx;
        }
        wreck = state.pendingWrecks.splice(wiIndex, 1)[0];
        destArenaId = unit.arenaId;
      }
      var imp = _resolveWreckImpact(state, wreck, destArenaId, target.x, target.y, {
        affects: ab.affects || 'enemies',
        casterSide: unit.side,
        killerSide: unit.side,
        damage: ab.damage != null ? ab.damage : wreck.damage,
        damageByDistance: ab.damageByDistance || null,
        directRadius: ab.directRadius != null ? ab.directRadius : null,
        impactRadius: ab.impactRadius != null ? ab.impactRadius : wreck.impactRadius,
        terrainRadius: ab.terrainRadius != null ? ab.terrainRadius : wreck.terrainRadius,
        terrain: ab.terrain || wreck.terrain,
        label: '「' + ab.name + '」' + (ab.requiresWreckToken ? '把舰骸「' + wreck.name + '」砸向' : '推动坠舰「' + wreck.name + '」')
      });
      state.stats[unit.side].wrecksPushed += 1;
      result.wreckId = wreck.id;
      result.affected = imp && imp.affected != null ? imp.affected : (result.affected || 0);
    } else {
      return { ok: false, error: '未知技能效果：' + ab.effect };
    }
    // 扣费（放在效果成功后）
    if (cpCost > 0) state.cp[unit.side] -= cpCost;
    unit.ap = Math.max(0, unit.ap - apCost);
    unit.nextMeleeDiscount = 0; // v0.27：技能也是一次行动 → 移动后的近战折扣被消耗
    unit.cooldowns[abilityId] = ab.cooldown || 0;
    if (unit.hp <= 0) {
      if (!checkVictory(state)) { state.activeSide = otherSide(state.activeSide); advanceTurn(state); }
      return result;
    }
    postAction(state, unit);
    return result;
  }

  // ---------------------------------------------------------------- 行动
  function moveUnit(state, uid, x, y) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    // v0.26：取消「每回合只能移动 1 次」；移动耗 AP，仅战舰每回合首次（前 N 次）免费。
    var freeMove = _hasFreeMove(state, unit);
    var apCost = freeMove ? 0 : _moveAPCost(state, unit);
    if (!freeMove && unit.ap < apCost) return { ok: false, error: '行动点不足（移动需要 ' + apCost + ' AP）' };
    var plan = _movePlan(state, unit, x, y);
    if (plan.error) return { ok: false, error: plan.error };
    var arena = state.arenas[unit.arenaId];
    _log(state, unit.name + ' 从 (' + unit.x + ',' + unit.y + ') 移动至 (' + x + ',' + y + ')' + (freeMove ? '（战舰首移免费）' : '（AP-' + apCost + '）'), { type: 'move', side: unit.side });
    var from = { x: unit.x, y: unit.y };
    // v0.17：战机记录本次激活起点（接近加成）；本次移动远离的敌方单位进入 awayFrom（直到下次移动）。
    if (unit.fighter && !unit.moveStart) unit.moveStart = { x: from.x, y: from.y };
    var survived = true;
    for (var i = 1; i < plan.path.length; i++) {
      unit.x = plan.path[i].x;
      unit.y = plan.path[i].y;
      _triggerOverwatch(state, unit);
      if (unit.hp <= 0) { survived = false; break; }
    }
    if (survived) {
      unit.facing = plan.dirs[plan.dirs.length - 1];
      if (unit.turret) _autoFaceTurret(state, unit); // 坦克炮塔：移动后自动转向（一发可杀/高威胁目标）
      // v0.26：移动消耗 AP（战舰前 N 次免费）；本回合可移动多次，moved 仅表示「本回合已移动」（重武器 steadyAim / 战机接近判定用）。
      if (freeMove) unit.shipFreeMovesUsed = (unit.shipFreeMovesUsed || 0) + 1;
      unit.ap = Math.max(0, unit.ap - apCost);
      unit.moved = true;
      unit.moveCount = (unit.moveCount || 0) + 1;
      unit.nextMeleeDiscount = _meleeMoveDiscountOf(state); // v0.27：移动后下一次近战 −1（下一次行动消耗；再次移动会刷新）
      if (unit.fighter) {
        unit.awayFrom = {};
        arena.units.forEach(function (u) {
          if (u.uid === unit.uid || u.side === unit.side) return;
          var dOld = hexDistance(from.x, from.y, u.x, u.y), dNew = hexDistance(unit.x, unit.y, u.x, u.y);
          if (dNew > dOld) unit.awayFrom[u.uid] = true;
        });
      }
      var res = { ok: true, unitUid: unit.uid, from: from, to: { x: x, y: y }, facing: unit.facing, cost: plan.cost, enemyPassCells: plan.enemyPassCells || 0, apCost: apCost, free: freeMove, ap: unit.ap, moveCount: unit.moveCount, nextMeleeDiscount: unit.nextMeleeDiscount };
      postAction(state, unit);
      return res;
    }
    // 死在路上
    if (!checkVictory(state)) { state.activeSide = otherSide(state.activeSide); advanceTurn(state); }
    return { ok: true, unitUid: unit.uid, from: from, to: { x: unit.x, y: unit.y }, died: true, enemyPassCells: plan.enemyPassCells || 0 };
  }
  function rotateUnit(state, uid, facing) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    facing = Number(facing);
    if (!(facing >= 0 && facing <= 5)) return { ok: false, error: '朝向必须为 0~5' };
    if (facing === unit.facing) return { ok: false, error: '已经朝向该方向' };
    unit.facing = facing;
    unit.nextMeleeDiscount = 0; // v0.27：转向也是一次行动 → 移动后的近战折扣被消耗
    // v0.8：转向不消耗 AP，改为本次激活内命中 -15。
    unit.turnPenalty = 15;
    _log(state, unit.name + ' 转向 ' + dirName(facing) + '（本次激活命中 -15）', { type: 'move', side: unit.side });
    postAction(state, unit);
    return { ok: true, facing: facing, hitPenalty: 15 };
  }
  function attack(state, uid, targetUid, weaponIndex) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    var target = getUnit(state, targetUid);
    if (!target) return { ok: false, error: '目标不存在' };
    var arena = state.arenas[unit.arenaId];
    if (target.arenaId !== unit.arenaId) return { ok: false, error: '目标不在同一战场' };
    var wi = Number(weaponIndex);
    var weapon = unit.weapons[wi];
    if (!weapon) return { ok: false, error: '武器不存在' };
    if (unit.weaponUsed[wi] && !weapon.unlimited) return { ok: false, error: '该武器本次激活已使用' };
    if (!_hasAmmo(unit, wi)) return { ok: false, error: '该武器弹药已耗尽' };
    if (_weaponOnCooldown(state, unit, wi)) return { ok: false, error: '该武器冷却中（下一轮才能再射击）' };
    var acAtk = _attackAPCost(state, unit, weapon);
    var apCost = acAtk.cost;
    if (unit.ap < apCost) return { ok: false, error: '行动点不足' };
    if (!_weaponCanHit(state, arena, unit, weapon, target)) return { ok: false, error: '目标不在射程/射界/视线内' };
    // v0.14：unlimited 武器（Angel 近战）只要还有 AP 就能重复使用，不设 weaponUsed。
    if (!weapon.unlimited) unit.weaponUsed[wi] = true;
    var adjAtkPen = _adjacentRangedPenalty(state, unit, target, weapon);
    var res = _applyAttack(state, unit, target, wi, {});
    unit.ap = Math.max(0, unit.ap - apCost);
    unit.nextMeleeDiscount = 0; // v0.27：本次攻击就是“移动后的下一次行动”；无论是否近战，折扣在此消耗
    if (res && res.ok) {
      res.apCost = apCost; res.baseApCost = acAtk.baseCost; res.meleeDiscount = acAtk.discount;
      res.adjacentRangedPenalty = adjAtkPen;
    }
    postAction(state, unit);
    return res;
  }
  function setOverwatch(state, uid) {
    if (!state.rules.overwatchEnabled) return { ok: false, error: '本局未启用警戒规则' };
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    if (unit.overwatch) return { ok: false, error: '已经在警戒' };
    if (!unit.weapons.length) return { ok: false, error: '没有武器，无法警戒' };
    if (!unit.weapons.some(function (w, wi) { return _hasAmmo(unit, wi); })) return { ok: false, error: '没有可用弹药，无法警戒' };
    if (unit.ap < 1) return { ok: false, error: '行动点不足（警戒需要 1 AP）' };
    unit.overwatch = true;
    unit.ap -= 1;
    unit.nextMeleeDiscount = 0; // v0.27：警戒也是一次行动 → 移动后的近战折扣被消耗
    _log(state, unit.name + ' 进入警戒', { type: 'overwatch', side: unit.side });
    postAction(state, unit);
    return { ok: true };
  }
  function switchDomain(state, uid, toDomain, target) {
    var sw = getDomainSwitches(state, uid);
    if (!sw.ok) return { ok: false, error: sw.error || '当前无法转场' };
    var unit = getUnit(state, uid);
    var choices = sw.options.filter(function (o) { return o.toDomain === toDomain; });
    if (!choices.length) return { ok: false, error: '不能切换到该领域' };
    var choice = null, tx = null, ty = null;
    if (!target || target.arenaId == null) {
      var same = choices.filter(function (o) { return o.sameArena; });
      if (same.length !== 1) return { ok: false, error: '需要选择目标战场与落点' };
      choice = same[0]; tx = unit.x; ty = unit.y;
    } else {
      choice = choices.filter(function (o) { return o.arenaId === target.arenaId; })[0] || null;
      if (!choice) return { ok: false, error: '目标战场不可用或落点不合法' };
      if (choice.sameArena) {
        if (choice.arenaId !== unit.arenaId) return { ok: false, error: '目标战场不可用' };
        tx = unit.x; ty = unit.y;
      } else {
        tx = Number(target.x); ty = Number(target.y);
        if (!choice.targets.some(function (t) { return t.x === tx && t.y === ty; })) return { ok: false, error: '目标落点不合法' };
      }
    }
    var destArena = state.arenas[choice.arenaId];
    if (!destArena) return { ok: false, error: '目标战场不存在' };
    var swFp = _switchFootprint(unit);
    if (!_canPlaceUnit(state, destArena, tx, ty, unit.side, swFp.length, toDomain, unit.uid, swFp)) return { ok: false, error: '目标格无法进入（地形/占格/敌方）' };
    var from = unit.domain;
    var curArena = state.arenas[unit.arenaId];
    var cost = sw.cost || 0;
    var arenaChanged = choice.arenaId !== unit.arenaId;
    // v0.29：任何形态/层间转场（ground↔air / air↔space / ground↔space 等，经过空中）→ 武器级永警戒的防空导弹自动打一发；
    // 不需要防空车开普通警戒。去太空（ground→space、air→space）在离开原战场前用原战场、原位置；其余切换后用目标战场、新位置。
    var transitKind = (from !== toDomain) ? (from + '>' + toDomain) : null;
    var transitOverwatch = [];
    if (transitKind && toDomain === 'space') {
      transitOverwatch = _transitMissileOverwatch(state, unit);
      if (unit.hp <= 0) {
        if (!checkVictory(state)) { state.activeSide = otherSide(state.activeSide); advanceTurn(state); }
        return { ok: true, unitUid: unit.uid, fromDomain: from, toDomain: from, arenaId: unit.arenaId, x: unit.x, y: unit.y, cost: 0, arenaChanged: false, died: true, transitOverwatch: transitOverwatch };
      }
    }
    if (arenaChanged) {
      var idx = curArena.units.indexOf(unit);
      if (idx >= 0) curArena.units.splice(idx, 1);
      unit.arenaId = choice.arenaId;
      unit.x = tx; unit.y = ty;
      destArena.units.push(unit);
    }
    unit.domain = toDomain;
    // “从太空下降”：本轮由 space 降到 ground/air → 直到下一阶段开始前视为下降中（被专业防空当空中目标打）。
    if (from === 'space' && (toDomain === 'ground' || toDomain === 'air')) { unit.descending = true; unit.descendingRound = state.round; }
    else if (toDomain === 'space') { unit.descending = false; unit.descendingRound = -1; }
    if (toDomain === 'air') {
      var cap = state.rules.airMaxAltitude || 3;
      unit.altitude = clamp(unit.airAltitude != null ? unit.airAltitude : 1, 1, cap);
    } else {
      unit.altitude = 0;
    }
    unit.ap = Math.max(0, unit.ap - cost);
    unit.nextMeleeDiscount = 0; // v0.27：转场/换形态也是一次行动 → 移动后的近战折扣被消耗
    if (toDomain === 'air') {
      var maxAirAP = Math.max(0, _maxAPFor(state, unit));
      if (unit.ap > maxAirAP) unit.ap = maxAirAP;
    }
    var verbMap = { 'ground>air': '起飞', 'air>ground': '降落', 'air>space': '升空', 'space>air': '进入大气层', 'space>ground': '降落', 'ground>space': '突入太空' };
    var verb = verbMap[from + '>' + toDomain] || '转场';
    _log(state, unit.name + ' ' + verb + '：' + (DOMAIN_NAMES[from] || from) + ' → ' + (DOMAIN_NAMES[toDomain] || toDomain) +
      (arenaChanged ? '（' + (PHASE_NAMES[destArena.type] || destArena.name) + '战场）' : '') + '，AP-' + cost, { type: 'switch', side: unit.side });
    // 其余转场（space→ground/air、ground/air→ground/air 等）：切换后用目标战场的永警戒防空导弹；目标位置 = 新位置。
    if (transitKind && toDomain !== 'space') {
      transitOverwatch = _transitMissileOverwatch(state, unit);
      if (unit.hp <= 0) {
        if (!checkVictory(state)) { state.activeSide = otherSide(state.activeSide); advanceTurn(state); }
        return { ok: true, unitUid: unit.uid, fromDomain: from, toDomain: toDomain, arenaId: unit.arenaId, x: unit.x, y: unit.y, cost: cost, arenaChanged: arenaChanged, died: true, transitOverwatch: transitOverwatch };
      }
    }
    var result = { ok: true, unitUid: unit.uid, fromDomain: from, toDomain: toDomain, arenaId: unit.arenaId, x: unit.x, y: unit.y, cost: cost, arenaChanged: arenaChanged, transitOverwatch: transitOverwatch };
    if (arenaChanged) {
      if (!checkVictory(state)) finishActivation(state, unit);
    } else {
      postAction(state, unit);
    }
    return result;
  }
  function endActivation(state, uid) {
    if (state.winner) return { ok: true, winner: state.winner };
    var unit = getUnit(state, uid);
    if (!unit) return { ok: false, error: '单位不存在' };
    if (unit.arenaId !== state.phase) return { ok: false, error: '只能结束当前战场单位的行动' };
    if (unit.side !== state.activeSide) return { ok: false, error: '不是该方单位' };
    if (unit.done) return { ok: false, error: '该单位本阶段已行动完毕' };
    finishActivation(state, unit);
    return { ok: true };
  }
  function postAction(state, unit) {
    if (state.winner) return;
    if (checkVictory(state)) return;
    // v0.26：AP 用尽后——已移动（无免费舰移）或没有任何 0AP 行动 → 自动结束；未移动且有 0AP 行动（委以重任/0AP 转场）→ 保留激活。
    if (unit && !unit.done && unit.ap <= 0 && !_hasFreeMove(state, unit)) {
      if (unit.moved || !_hasZeroAPAction(state, unit)) finishActivation(state, unit);
    }
  }
  function finishActivation(state, unit) {
    if (unit) {
      unit.ap = 0;
      unit.done = true;
      unit.nextMeleeDiscount = 0; // v0.27：激活结束清零
      unit.turnPenalty = 0; // 转向命中惩罚只到本次激活结束
      unit.attackDirs = []; // 交叉火力周期：结束自己的激活即清零
      // v0.29：武器级永警戒（防空导弹）结束自己激活后重新装填（与战舰永警戒同口径）；普通 overwatch 不因此改变
      unit.weaponOverwatchUsed = (unit.weapons || []).map(function () { return false; });
      if (unit.alwaysOverwatch) unit.overwatch = true; // 帝国战舰：结束激活后自动重新警戒
    }
    if (state.winner) return;
    state.activeSide = otherSide(state.activeSide);
    advanceTurn(state);
  }

  // ---------------------------------------------------------------- 增援
  function _tacticalArenaId(state) {
    for (var i = 0; i < state.arenaOrder.length; i++) if (state.arenas[state.arenaOrder[i]].type === 'tactical') return state.arenaOrder[i];
    return null;
  }
  function _reinforceRouteStatus(state, side) {
    var routes = state.campaign && state.campaign.reinforceRoutes;
    if (!routes || !routes[side]) return { ok: true };
    var r = routes[side];
    if (!state.arenas[r.arena]) return { ok: true };
    var arena = state.arenas[r.arena];
    var obj = arena.objectives.find(function (o) { return o.id === r.objective; });
    if (!obj) return { ok: false, reason: '增援通道据点不存在' };
    var c = _objectiveController(state, arena, obj);
    if (c !== side) return { ok: false, reason: '未控制战区增援通道「' + (obj.name || obj.id) + '」' };
    return { ok: true };
  }
  function canReinforce(state, side) {
    var base = { ok: false, reason: '', cost: state.rules.reinforceCP, templates: [], entryHexes: [], used: state.reinforceUsed[side] || 0, max: state.rules.maxReinforcePerRound };
    if (state.winner) { base.reason = '对局已结束'; return base; }
    if (state.activeSide !== side) { base.reason = '还没轮到该方行动'; return base; }
    var arena = getCurrentArena(state);
    if (!arena) { base.reason = '当前没有战场'; return base; }
    if (arena.type === 'orbit' || arena.type === 'space') { base.reason = '只能在战场层（地面）增援'; return base; }
    var entries = (arena.entry[side] || []).map(function (e) { return { x: e[0], y: e[1] }; });
    var hasDeep = (state.reserves[side] || []).some(function (tid) { return (state.content.units[tid] || {}).deepStrike; });
    if (!entries.length && !hasDeep) { base.reason = '当前战场没有己方入场边缘'; return base; }
    if (!state.reserves[side] || !state.reserves[side].length) { base.reason = '预备队已空'; return base; }
    var used = state.reinforceUsed[side] || 0;
    base.used = used;
    if (used >= state.rules.maxReinforcePerRound) { base.reason = '本轮增援次数已用尽'; return base; }
    if (state.cp[side] < state.rules.reinforceCP) { base.reason = '指挥点不足（需要 ' + state.rules.reinforceCP + '）'; return base; }
    var route = _reinforceRouteStatus(state, side);
    if (!route.ok) { base.reason = route.reason; return base; }
    var union = {}, unionList = [];
    base.templates = state.reserves[side].map(function (tid, i) {
      var tpl = state.content.units[tid] || {};
      var dom = _defaultDomainForArena(tpl, arena);
      var fp = _templateFootprint(tpl);
      var deep = !!tpl.deepStrike;
      var cands = deep ? (function () { var a = []; for (var yy = 0; yy < arena.height; yy++) for (var xx = 0; xx < arena.width; xx++) a.push({ x: xx, y: yy }); return a; })() : entries;
      var legal = _arenaAcceptsDomain(arena, dom) ? cands.filter(function (e) {
        if (!_canPlaceUnit(state, arena, e.x, e.y, side, fp.length, dom, null, fp)) return false;
        if (deep && _enemyOverwatchCovers(state, side, arena.id, e.x, e.y, dom)) return false;
        return true;
      }) : [];
      legal.forEach(function (e) {
        var k = e.x + ',' + e.y;
        if (!union[k]) { union[k] = true; unionList.push({ x: e.x, y: e.y }); }
      });
      return { index: i, type: tid, name: tpl.name || tid, short: tpl.short || '', size: tpl.size || 1, domain: dom, domains: _domainsOf(tpl), rapidSwitch: !!tpl.rapidSwitch, switchAPCost: tpl.switchAPCost != null ? tpl.switchAPCost : 1, airApPenalty: tpl.airApPenalty || 0, entryHexes: legal };
    });
    base.entryHexes = unionList;
    if (!unionList.length) {
      base.ok = false;
      base.reason = '入场边缘没有可用格';
      return base;
    }
    base.ok = true;
    return base;
  }
  function reinforce(state, side, reserveIndex, x, y) {
    var chk = canReinforce(state, side);
    if (!chk.ok) return { ok: false, error: chk.reason };
    var tid = state.reserves[side][reserveIndex];
    if (!tid) return { ok: false, error: '预备队条目不存在' };
    var arena = getCurrentArena(state);
    var tpl = state.content.units[tid] || {};
    var dom = _defaultDomainForArena(tpl, arena);
    var fp = _templateFootprint(tpl);
    var deep = !!tpl.deepStrike;
    if (!_arenaAcceptsDomain(arena, dom) || !_canPlaceUnit(state, arena, x, y, side, fp.length, dom, null, fp)) {
      return { ok: false, error: '入场格无法进入（已满/地形/敌方）' };
    }
    if (deep) {
      if (_enemyOverwatchCovers(state, side, arena.id, x, y, dom)) return { ok: false, error: '该格在敌方警戒射击范围内，深降只能选警戒射程外的落点' };
    } else if (!(arena.entry[side] || []).some(function (e) { return e[0] === x && e[1] === y; })) {
      return { ok: false, error: '该格不是己方入场边缘' };
    }
    var cx = Math.floor((arena.width - 1) / 2), cy = Math.floor((arena.height - 1) / 2);
    var facing = (cx === x && cy === y) ? 0 : directionBetween(x, y, cx, cy);
    var unit = _makeUnit(state, arena, tid, { side: side, x: x, y: y, facing: facing });
    unit.ap = _maxAPFor(state, unit);
    unit.done = false;
    unit.weaponUsed = unit.weapons.map(function () { return false; });
    unit.overwatch = false;
    arena.units.push(unit);
    state.reserves[side].splice(reserveIndex, 1);
    state.cp[side] -= state.rules.reinforceCP;
    state.reinforceUsed[side] = (state.reinforceUsed[side] || 0) + 1;
    state.stats[side].reinforcements += 1;
    _log(state, SIDE_NAMES[side] + ' 增援：' + unit.name + ' 从 (' + x + ',' + y + ') 进入' + (PHASE_NAMES[arena.type] || '') + '战场', { type: 'reinforce', side: side });
    return { ok: true, unitUid: unit.uid, unit: unit };
  }

  // ---------------------------------------------------------------- 回合 / 胜负
  function _fireOrbitalDefenses(state) {
    // v0.13：每回合开始时（第一个阶段前），帝国轨道防御设施先手攻击轨道上的敌方战舰。
    if (state.winner) return;
    var facilities = [];
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar) return;
      ar.units.forEach(function (u) { if (u.orbitalDefense && u.side === 'concord' && u.hp > 0) facilities.push(u); });
    });
    if (!facilities.length) return;
    facilities.forEach(function (fac) {
      if (fac.hp <= 0 || state.winner) return;
      var ships = [];
      state.arenaOrder.forEach(function (aid) {
        var ar = state.arenas[aid];
        if (!ar || (ar.type !== 'orbit' && ar.type !== 'space')) return;
        ar.units.forEach(function (u) {
          if (u.side === 'concord' || u.hp <= 0 || !u.ship) return;
          ships.push(u);
        });
      });
      if (!ships.length) return;
      // 目标优先级：旗舰 apex_captured → orbitPower 高 → HP 高 → 先入者
      ships.sort(function (a, b) {
        var fa = a.templateId === 'apex_captured' ? 1 : 0, fb = b.templateId === 'apex_captured' ? 1 : 0;
        if (fa !== fb) return fb - fa;
        var oa = (a.orbitPower || 0), ob = (b.orbitPower || 0);
        if (oa !== ob) return ob - oa;
        if ((b.hp || 0) !== (a.hp || 0)) return (b.hp || 0) - (a.hp || 0);
        return (a.uid || 0) - (b.uid || 0);
      });
      var target = ships[0];
      var wi = 0;
      for (var wi2 = 0; wi2 < fac.weapons.length; wi2++) {
        var w = fac.weapons[wi2];
        if ((w.targets || []).indexOf('space') >= 0) { wi = wi2; break; }
      }
      _log(state, '【轨道防御】' + fac.name + ' 先手开火（每回合开始，先于所有单位）：目标 ' + target.name, { type: 'orbitalDefense', side: 'concord' });
      var res = _applyAttack(state, fac, target, wi, { orbitalDefense: true });
      if (fac.weaponUsed) fac.weaponUsed[wi] = true;
      state.stats.concord.orbitalStrikes += 0; // 设施不计入轨道齐射统计
      if (res && res.cpRefund) { /* no-op */ }
      if (state.winner) return;
    });
  }
  function _resolveBoarding(state) {
    // v0.20：上回合跳帮的舰，在本回合开始时直接击毁；Angel 释放（由 _destroyUnit 处理）。
    if (state.winner) return;
    var ships = [];
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar) return;
      ar.units.forEach(function (u) { if (u.boardedBy && u.hp > 0) ships.push(u); });
    });
    ships.forEach(function (ship) {
      if (state.winner || ship.hp <= 0 || !ship.boardedBy) return;
      var angel = null;
      state.arenaOrder.forEach(function (aid) {
        var ar = state.arenas[aid];
        if (!ar) return;
        ar.units.forEach(function (u) { if (u.uid === ship.boardedBy) angel = u; });
      });
      _log(state, '【跳帮】' + (angel ? angel.name : '天使之羽') + ' 从内部引爆「' + ship.name + '」：下回合开始时该舰直接击毁', { type: 'wreck', side: angel ? angel.side : 'apex' });
      _destroyUnit(state, ship, angel ? angel.side : 'apex');
    });
  }
  function _launchCarriers(state, arena) {
    // v0.21：航母在轨道阶段开始时释放机库里的太空战机；3 格内己方战机每轮维修 carrierRepair HP。
    if (!arena || arena.type !== 'orbit') return;
    var carriers = arena.units.filter(function (u) { return u.carrier && u.hp > 0; });
    carriers.forEach(function (c) {
      if (c.carrierRepair > 0) {
        arena.units.forEach(function (u) {
          if (u.side !== c.side || !u.fighter || u.hp <= 0) return;
          if (_unitMinDistance(u, c) > 3) return;
          var heal = Math.min(c.carrierRepair, u.maxHp - u.hp);
          if (heal > 0) {
            u.hp += heal;
            _log(state, '【航母维修】' + c.name + ' 为 ' + u.name + ' 修复 ' + heal + ' HP（' + u.hp + '/' + u.maxHp + '）', { type: 'ability', side: c.side });
          }
        });
      }
      if (!(c.hangar > 0)) return;
      var tid = c.fighterTemplate || 'concord_spacefighter';
      var tpl = state.content.units[tid];
      if (!tpl) return;
      var fp = _templateFootprint(tpl);
      var guard = 0;
      while (c.hangar > 0 && guard < 8) {
        guard++;
        var placed = null;
        for (var radius = 1; radius <= 2 && !placed; radius++) {
          for (var d = 0; d < 6; d++) {
            var nb = neighbor(c.x, c.y, d);
            if (radius === 2) nb = neighbor(nb.x, nb.y, d);
            if (!inBounds(arena, nb.x, nb.y)) continue;
            if (!_canPlaceUnit(state, arena, nb.x, nb.y, c.side, fp.length, 'space', null, fp)) continue;
            placed = nb; break;
          }
        }
        if (!placed) break;
        var nf = _makeUnit(state, arena, tid, { side: c.side, x: placed.x, y: placed.y, facing: c.facing });
        nf.ap = _maxAPFor(state, nf); nf.done = false; nf.moved = false; nf.moveCount = 0; nf.shipFreeMovesUsed = 0;
        nf.weaponUsed = nf.weapons.map(function () { return false; });
        arena.units.push(nf);
        c.hangar -= 1;
        _log(state, '【航母释放】' + c.name + ' 放飞 ' + nf.name + ' 至 (' + placed.x + ',' + placed.y + ')（机库剩 ' + c.hangar + '）', { type: 'ability', side: c.side });
      }
    });
  }
  function startPhase(state) {
    var arena = state.arenas[state.phase];
    if (!arena) return;
    // v0.20：跳帮结算（下回合舰毁）先于轨道防御。
    if (state.phaseIndex === 0) _resolveBoarding(state);
    if (state.winner) return;
    // v0.13：回合开始的轨道防御设施先手（仅每回合第一个阶段前一次）。
    if (state.phaseIndex === 0) _fireOrbitalDefenses(state);
    if (state.winner) return;
    // 下降中标记持续到本轮结束（不因阶段切换立刻消失）；跨轮后自动失效/清理。
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar) return;
      ar.units.forEach(function (u) { if (u.descending && u.descendingRound !== state.round) { u.descending = false; u.descendingRound = -1; } });
    });
    arena.units.forEach(function (u) {
      // v0.8：透支灵能的下次行动 AP-2（到下次行动生效后清零）；精英 AP3/普通 AP2。
      var huntPen = u.angelHuntPenalty || 0;
      u.ap = Math.max(0, _maxAPFor(state, u) - (u.nextApPenalty || 0) - huntPen);
      if (huntPen > 0) _log(state, '【圣印】' + u.name + ' 下次激活 AP-' + huntPen + '（当前 AP ' + u.ap + '）', { type: 'phase', side: u.side });
      u.nextApPenalty = 0;
      u.angelHuntPenalty = 0;
      u.done = false;
      u.moved = false; // v0.26：本回合是否已移动过（steadyAim / 战机接近判定用）
      u.moveCount = 0;
      u.shipFreeMovesUsed = 0; // v0.26：舰每回合前 shipFreeMoves 次移动免费
      u.moveStart = null; // v0.17 战机本回合接近判定；awayFrom 直到下次移动才清
      u.nextMeleeDiscount = 0; // v0.27：移动后近战折扣在每轮/每阶段重置
      u.turnPenalty = 0;
      u.overwatch = !!u.alwaysOverwatch; // 帝国战舰永远警戒（一轮一次，触发后本轮不再自动补）
      u.weaponUsed = u.weapons.map(function () { return false; });
      u.weaponOverwatchUsed = u.weapons.map(function () { return false; }); // v0.29：武器级永警戒（防空导弹）每阶段重新装填
      Object.keys(u.cooldowns).forEach(function (k) {
        if (u.cooldowns[k] > 0) u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
      });
    });
    // v0.21：轨道阶段开始 → 航母释放舰载机 / 维修（在单位重置之后、正式行动之前）。
    if (arena.type === 'orbit') _launchCarriers(state, arena);
    state.activeSide = arena.initiative === 'concord' ? 'concord' : 'apex';
    _log(state, '第' + state.round + '轮·' + (PHASE_NAMES[arena.type] || arena.name) + '阶段开始（先手：' + SIDE_NAMES[state.activeSide] + '）', { type: 'phase' });
    // 临时任务：到期的增派指挥节点在目标层阶段开始结算（到达/遭遇战成功/失败）。
    if (state.missions && state.missions.length) _resolveMissions(state, arena);
    // 轨道激光：每个轨道阶段开始结算一次（施放时的首跳在 useAbility 里已结算，remaining 已减 1）。
    if (arena.type === 'orbit' && state.beams && state.beams.length) {
      _tickBeams(state, arena);
      checkVictory(state);
    }
  }
  function checkVictory(state, roundEnd) {
    if (state.winner) return true;
    var alive = { concord: 0, apex: 0 };
    state.arenaOrder.forEach(function (aid) {
      state.arenas[aid].units.forEach(function (u) { alive[u.side] += 1; });
    });
    if (alive.concord === 0 || alive.apex === 0) {
      if (alive.concord === 0 && alive.apex === 0) _setWinner(state, 'draw', '双方全灭');
      else _setWinner(state, alive.concord > 0 ? 'concord' : 'apex', '全歼敌军');
      return true;
    }
    var target = state.campaign.vpToWin;
    if (isNum(target)) {
      var c = state.vp.concord >= target, a = state.vp.apex >= target;
      if (c || a) {
        if (c && a) {
          if (state.vp.concord === state.vp.apex) _setWinner(state, 'draw', '双方同时达到胜利点');
          else _setWinner(state, state.vp.concord > state.vp.apex ? 'concord' : 'apex', '胜利点达标');
        } else _setWinner(state, c ? 'concord' : 'apex', '胜利点达标');
        return true;
      }
    }
    if (roundEnd) {
      var maxR = state.campaign.maxRounds;
      if (isNum(maxR) && state.round >= maxR) {
        if (state.vp.concord > state.vp.apex) _setWinner(state, 'concord', '回合上限，胜利点领先');
        else if (state.vp.apex > state.vp.concord) _setWinner(state, 'apex', '回合上限，胜利点领先');
        else _setWinner(state, 'draw', '回合上限，胜利点相同');
        return true;
      }
    }
    return false;
  }
  function _setWinner(state, winner, reason) {
    if (state.winner) return;
    state.winner = winner;
    state.endReason = reason || '';
    if (winner === 'draw') _log(state, '对局结束：平局——' + (reason || ''), { type: 'victory' });
    else _log(state, '对局结束：' + SIDE_NAMES[winner] + ' 获胜——' + (reason || '') + '（VP ' + state.vp.concord + ':' + state.vp.apex + '）', { type: 'victory', side: winner });
  }
  function endRound(state) {
    _autoCrashWrecks(state);
    if (checkVictory(state)) return false;
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      arena.objectives.forEach(function (o) {
        var c = _objectiveController(state, arena, o);
        if (c === 'concord' || c === 'apex') {
          var pts = _objectiveVp(o);
          state.vp[c] += pts;
          state.stats[c].vp += pts;
          _log(state, '据点结算：' + (o.name || o.id) + (o.destroyed ? '（受损，收益降低）' : '') + ' 由' + SIDE_NAMES[c] + '控制，VP+' + pts, { type: 'vp', side: c });
        }
      });
    });
    _log(state, '第' + state.round + '轮结束，比分 ' + SIDE_NAMES.concord + ' ' + state.vp.concord + ' : ' + state.vp.apex + ' ' + SIDE_NAMES.apex, { type: 'vp' });
    if (checkVictory(state, true)) return false;
    // 维持
    state.arenaOrder.forEach(function (aid) {
      state.arenas[aid].units.forEach(function (u) {
        if (u.maxShield > 0 && (u.shieldRegen || 0) > 0) u.shield = Math.min(u.maxShield, u.shield + u.shieldRegen);
        if (state.rules.suppressionEnabled) u.suppression = Math.max(0, (u.suppression || 0) - (state.rules.suppressionDecay || 0));
      });
    });
    state.reinforceUsed = { concord: 0, apex: 0 };
    state.cp.concord = Math.min(state.rules.cpCap, state.cp.concord + state.rules.cpPerRound);
    state.cp.apex = Math.min(state.rules.cpCap, state.cp.apex + state.rules.cpPerRound);
    state.round += 1;
    state.phaseIndex = 0;
    state.phase = state.arenaOrder[0];
    startPhase(state);
    return true;
  }
  function advanceTurn(state) {
    var guard = 0;
    while (!state.winner && guard++ < 5000) {
      var cur = getReadyUnits(state, state.activeSide);
      if (cur.length > 0) return;
      var other = otherSide(state.activeSide);
      if (getReadyUnits(state, other).length > 0) {
        state.activeSide = other;
        continue;
      }
      state.phaseIndex += 1;
      if (state.phaseIndex >= state.arenaOrder.length) {
        if (!endRound(state)) return;
      } else {
        state.phase = state.arenaOrder[state.phaseIndex];
        startPhase(state);
      }
    }
    if (!state.winner && guard >= 5000) _setWinner(state, 'draw', '状态机无法推进');
  }

  // ---------------------------------------------------------------- 日志 / 克隆 / 其它
  function _log(state, text, extra) {
    if (state.quiet) return;
    var entry = { round: state.round, phase: state.phase, side: null, type: 'info', text: text };
    if (extra) Object.keys(extra).forEach(function (k) { entry[k] = extra[k]; });
    state.log.push(entry);
    if (state.log.length > 800) state.log.splice(0, state.log.length - 800);
  }
  function cloneState(state, opts) {
    opts = opts || {};
    var content = state.content;
    var rest = {};
    Object.keys(state).forEach(function (k) { if (k !== 'content') rest[k] = state[k]; });
    var copy;
    if (typeof structuredClone === 'function') copy = structuredClone(rest);
    else copy = JSON.parse(JSON.stringify(rest));
    copy.content = content;
    if (opts.keepLog === false) copy.log = [];
    return copy;
  }

  return {
    SIDE_NAMES: SIDE_NAMES,
    PHASE_NAMES: PHASE_NAMES,
    DOMAIN_NAMES: DOMAIN_NAMES,
    DIRS: DIRS,
    createGame: createGame,
    getRules: getRules,
    getScenario: getScenario,
    getArena: getArena,
    getCurrentArena: getCurrentArena,
    getArenaOrder: getArenaOrder,
    getUnit: getUnit,
    getUnitAt: getUnitAt,
    getUnitCells: function (unit) { return _unitCells(unit); },
    unitLayer: function (domain) { return _placeLayer(domain); },
    getUnitMinDistance: function (a, b) { return _unitMinDistance(a, b); },
    hexToUnitMinDistance: function (cx, cy, unit) { return _hexToUnitMinDistance(cx, cy, unit); },
    getBeams: getBeams,
    getCommandStatus: getCommandStatus,
    getDispatchInfo: getDispatchInfo,
    dispatchCommand: dispatchCommand,
    getMissions: getMissions,
    getFormations: getFormations,
    setFormation: setFormation,
    getUnitMove: _unitMoveOf,
    getUnitEvasion: _unitEvasionOf,
    getMoveInfo: getMoveInfo,
    directionBetween: directionBetween,
    getReadyUnits: getReadyUnits,
    getTerrain: getTerrain,
    getTile: getTerrain,
    getHexOccupancy: getHexOccupancy,
    getObjectiveStatuses: getObjectiveStatuses,
    getVP: getVP,
    getOrbitalControl: getOrbitalControl,
    getPendingWrecks: getPendingWrecks,
    getReserves: getReserves,
    getReachable: getReachable,
    getDomainSwitches: getDomainSwitches,
    getLegalWeapons: getLegalWeapons,
    getAttackCost: getAttackCost,
    getAttackTargets: getAttackTargets,
    previewAttack: previewAttack,
    getLegalAbilities: getLegalAbilities,
    getAbilityTargets: getAbilityTargets,
    moveUnit: moveUnit,
    rotateUnit: rotateUnit,
    switchDomain: switchDomain,
    attack: attack,
    setOverwatch: setOverwatch,
    useAbility: useAbility,
    endActivation: endActivation,
    canReinforce: canReinforce,
    reinforce: reinforce,
    checkVictory: checkVictory,
    cloneState: cloneState,
    otherSide: otherSide,
    rand: rand,
    randInt: randInt,
    dirName: dirName,
    hexToPixel: hexToPixel,
    pixelToHex: pixelToHex,
    neighbor: neighbor,
    neighbors: neighbors,
    neighborsIn: neighborsIn,
    hexDistance: hexDistance,
    directionBetween: directionBetween,
    arcContains: arcContains,
    hexLine: hexLine,
    hexesInRadius: hexesInRadius,
    inBounds: inBounds
  };
});
