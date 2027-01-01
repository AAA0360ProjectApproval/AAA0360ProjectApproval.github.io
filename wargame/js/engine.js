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
  var SIDE_NAMES = { concord: '黑棱帝国', apex: '高萌联合体', heaven: '天堂航空', railway: '天堂铁路' };
  // v0.63：第三方阵营（天堂航空）与任意两方 1v1。state.sides 始终是当前对局的两方（旧对局 concord/apex）。
  // v0.64：天堂铁路（railway）。
  var SIDES = ['concord', 'apex', 'heaven', 'railway'];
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
  function _sideList(state) {
    if (state && Array.isArray(state.sides) && state.sides.length === 2) return state.sides;
    return ['concord', 'apex'];
  }
  function otherSide(state, side) {
    // 兼容旧调用 WG.otherSide('concord')；新调用 otherSide(state, side) 按 state.sides 取另一方。
    if (side == null) { side = state; state = null; }
    var sides = _sideList(state);
    return side === sides[0] ? sides[1] : sides[0];
  }
  function _vpText(state) {
    var sides = _sideList(state);
    return (state.vp[sides[0]] || 0) + ':' + (state.vp[sides[1]] || 0);
  }
  function _newSideStats() {
    return {
      kills: 0, losses: 0, orbitalStrikes: 0, orbitalLasers: 0, wrecksPushed: 0, reinforcements: 0, vp: 0,
      commandNodesLost: 0, dispatches: 0, capturedShips: 0, escapedShips: 0, captureVP: 0, clearedShipStrikes: 0,
      flagshipLost: 0, interceptions: 0, angelKills: 0
    };
  }
  // 唯一单位：一局（初始部署 + 预备队 + 后续生成）最多 1 个。
  function _uniqueCount(unitDefs, reserveIds, content) {
    var counts = {};
    function add(type) {
      var tpl = content.units && content.units[type];
      if (!tpl || !tpl.unique) return;
      counts[type] = (counts[type] || 0) + 1;
      if (counts[type] > 1) throw new Error('唯一单位「' + (tpl.name || type) + '」一局只能出现一个');
    }
    (unitDefs || []).forEach(function (ud) { add(ud && ud.type ? ud.type : ud); });
    (reserveIds || []).forEach(function (tid) { add(tid); });
  }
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
    // v0.53：被跳帮清空、转为联合体控制的战舰，每回合最大 AP 固定按规则降到 1（不再走原舰的 AP/指挥惩罚）。
    if (unit && unit.cleared) {
      var cap = state && state.rules && isNum(state.rules.capturedShipAP) ? state.rules.capturedShipAP : 1;
      return Math.max(0, Math.floor(cap));
    }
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
    if (tpl.side && tpl.side !== side && !opts.allowForeignSide) throw new Error('单位模板 ' + type + ' 属于 ' + tpl.side + '，不能用于 ' + side);
    var domains = _domainsOf(tpl);
    var domain = (opts.domain && domains.indexOf(opts.domain) >= 0) ? opts.domain : _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0) throw new Error('单位 ' + type + ' 的默认领域不在 domains 中');
    if (!_arenaAcceptsDomain(arena, domain)) throw new Error('单位 ' + type + ' 的领域 ' + domain + ' 不能部署在 ' + arena.type + ' 战场');
    var x = opts.x, y = opts.y;
    if (tpl.unique) {
      if (!state.uniqueDeployed) state.uniqueDeployed = {};
      if ((state.uniqueDeployed[type] || 0) >= 1) throw new Error('唯一单位「' + (tpl.name || type) + '」一局只能出现一个');
    }
    if (!inBounds(arena, x, y)) throw new Error('单位 ' + type + ' 的坐标越界：(' + x + ',' + y + ')');
    var facing = opts.facing == null ? 0 : opts.facing;
    if (facing < 0 || facing > 5) throw new Error('单位 ' + type + ' 朝向越界：' + facing);
    var airCap = state.rules.airMaxAltitude || 3;
    var airAltitude = clamp(opts.altitude != null ? opts.altitude : (tpl.altitude != null ? tpl.altitude : 1), 1, airCap);
    var altitude = 0;
    if (domain === 'air') altitude = airAltitude;
    // v0.61 追加：合成人（铁壁 / 灵能者 / 工程师 / 天使；天使原本已 unlimited）的所有近战/range≤1 攻击
    // 不再受“每回合一次”的 weaponUsed 限制——只要还有 AP 就能重复使用（重盾冲撞也算近战）。
    // 机器人（突击/侦察/支援）不是合成人，不在此列；纠缠反应仍每台每回合 1 次。
    var synthMeleeUnlimited = (type === 'apex_vanguard' || type === 'apex_bulwark' || type === 'apex_mage' || type === 'apex_commander');
    var weapons = (tpl.weapons || []).map(function (w) {
      var cw = Object.assign({}, w);
      if (synthMeleeUnlimited && (w.melee === true || Number(w.range) <= 1)) cw.unlimited = true;
      // v0.61 追加：铁壁突击兵「重盾冲撞」命中且目标存活 → 沿攻击方向击退 2 格（遇阻/边缘则尽量推）。
      // 运行时字段（不改内容/校验器）；AI/UI 读取 weapon.knockback。
      if (type === 'apex_bulwark' && w.name === '重盾冲撞') cw.knockback = 2;
      return cw;
    });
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
      overdrawOnLethal: !!tpl.overdrawOnLethal, // v0.71：任意致命伤害自动透支保命（天使之羽）
      splitActivation: !!tpl.splitActivation, // v0.72：可保留 AP 分两次激活（仅天使之羽）
      splitUsed: false, // v0.72：本阶段是否已用过「暂存待命」（每阶段最多一次分次）
      commandNode: !!tpl.commandNode,
      flagship: !!tpl.flagship,
      turret: !!tpl.turret,
      // v0.14：分域移动/闪避；陆巡广域护盾；步兵分散上限；委以重任每单位一次。
      domainStats: tpl.domainStats || null,
      wideShield: (tpl.wideShieldMax != null) ? Math.max(0, tpl.wideShieldMax) : 0,
      wideShieldMax: (tpl.wideShieldMax != null) ? Math.max(0, tpl.wideShieldMax) : 0,
      wideShieldRadius: (tpl.wideShieldRadius != null) ? Math.max(0, tpl.wideShieldRadius) : 0,
      // v0.42：与自身护盾共享盾容（池=shield）；无此标记的旧内容仍按独立 wideShield。
      wideShieldShared: !!tpl.wideShieldShared,
      infantryDamageCap: (tpl.infantryDamageCap != null) ? tpl.infantryDamageCap : (tpl.infantry ? 12 : null),
      usedOnce: {},
      // v0.35：工程师充能（布置炮塔）与「开足马力」的额外移动 AP / 闪避加成。
      charge: isNum(tpl.initialCharges) ? Math.max(0, Math.floor(tpl.initialCharges)) : 0,
      chargeMax: isNum(tpl.maxCharges) ? Math.max(0, Math.floor(tpl.maxCharges)) : 0,
      moveBonusAP: 0,
      moveBonusEvasion: 0,
      // v0.36：每回合技能使用计数（轨道轰炸 2 次/轮、轨道激光 1 次/轮、航母放飞 1 次/轮）。
      roundUses: {},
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
      // v0.73：天使歼击炮车「瞄准」状态 { targetUid, weaponIndex, bonus, facing, x, y } 或 null
      aim: null,
      overwatch: false,
      alwaysOverwatch: !!tpl.alwaysOverwatch,
      deepStrike: !!tpl.deepStrike,
      shipKillVP: isNum(tpl.shipKillVP) ? Math.max(0, Math.floor(tpl.shipKillVP)) : 0, // v0.37：击沉本舰给击沉方的 VP
      // v0.39：纠缠（被哪些机器人缠住；每机器人每回合最多反应射击一次）
      entangledBy: [],
      entangleShotRound: -1,
      entangleAccuracyBonus: isNum(tpl.entangleAccuracyBonus) ? Math.max(0, Number(tpl.entangleAccuracyBonus)) : 0,
      // v0.51：若跨场转场提前在目标阶段行动，该阶段真正开始时跳过它（不重复激活）。
      skipPhaseRound: {},
      infiltrator: !!tpl.infiltrator,
      passThroughEnemy: !!tpl.passThroughEnemy, // v0.27：可穿过同层敌方单位所在格（穿格移动力 ×enemyPassCostMult）
      infantry: !!tpl.infantry,
      ship: !!tpl.ship,
      orbitalDefense: !!tpl.orbitalDefense,
      autoTurret: !!tpl.autoTurret, // v0.34：自动炮塔（不主动行动，每回合开始自动开火一次）
      // v0.17：太空战机（接近命中加成 / 远离后对方命中降低 / 交叉火力支援）
      fighter: !!tpl.fighter,
      carrier: !!tpl.carrier,
      hangar: (tpl.hangar != null) ? Math.max(0, Math.floor(tpl.hangar)) : 0,
      carrierRepair: (tpl.carrierRepair != null) ? Math.max(0, tpl.carrierRepair) : 0,
      fighterTemplate: tpl.fighterTemplate || null,
      awayFrom: {},
      moveStart: null,
      // v0.20 跳帮：舰累计 Angel 近战 HP 伤害；Angel boarded 时不可选中；下回合舰毁。
      // v0.53：跳帮改为“清空并俘获”——旧的 meleeDamage/boarded 仅保留用于旧剧本兼容；
      // 新跳帮让战舰 cleared=true、转归跳帮方控制（AP 固定 1），天使随即脱离（不再 boarded）。
      meleeDamage: 0,
      boarded: false,
      boardedShipUid: null,
      boardedBy: null,
      cleared: false,
      capturedBy: null,
      capturedRound: -1,
      captureBonusVP: isNum(tpl.captureBonusVP) ? Math.max(0, Math.floor(tpl.captureBonusVP)) : 0,
      originalSide: tpl.side || null,
      moved: false,
      moveCount: 0,
      shipFreeMovesUsed: 0,
      nextMeleeDiscount: 0, // v0.27：移动后下一次近战攻击的行动点折扣（成功移动时设为 rules.meleeMoveDiscount；任何其他行动/结束激活清零）
      steadyAim: isNum(tpl.steadyAim) ? Math.max(0, tpl.steadyAim) : 0,
      angelHuntPenalty: 0, // v0.26 圣印：本回合被圣骑圣裁命中 → 下次激活 AP 降低（最多 2，见 _applyAttack/startPhase）
      wreckTokens: [],
      // v0.41：目标标记（侦察机器人）；标记方对被标记者攻击命中 +markedBonus，至 markedUntilRound 结束。
      markedBySide: null,
      markedUntilRound: -1,
      markedBonus: 0,
      // v0.43：精神干扰（敌方武器射程 ×factor、向下取整、最低 min；至 untilRound 结束）。
      rangeDebuffUntilRound: -1,
      rangeDebuffFactor: 1,
      rangeDebuffMinRange: 1,
      // v0.45：妖灵——噪音威慑（敌方步兵在半径内命中−15）；被毁原地变为指定单位。
      noiseAura: (tpl.noiseAura && typeof tpl.noiseAura === 'object') ? JSON.parse(JSON.stringify(tpl.noiseAura)) : null,
      spawnOnDeath: tpl.spawnOnDeath || null,
      spawnOnDeathLabel: tpl.spawnOnDeathLabel || null,
      spawnedOnDeath: false, // v0.51：死亡生成的新单位；移动落点若与它重叠，移动结束后就近挪开
      switchedThisActivation: false, // v0.52：本次激活已经转场过（防 AI 0 成本来回转场卡进度；AI 侧读取）

      pilotSynth: !!tpl.pilotSynth,
      unique: !!tpl.unique, // v0.63：唯一英雄（整局最多 1 个）
      // v0.64 天堂铁路
      lockBlood: (tpl.lockBlood && typeof tpl.lockBlood === 'object') ? JSON.parse(JSON.stringify(tpl.lockBlood)) : null,
      lockBloodActive: false,
      armorBuffs: [],
      hpRegenBuffs: [],
      chargeBountyUntil: 0,
      chargeRewards: {},
      rootedUntilRound: 0,
      rootMoveSaved: null,
      charmedFrom: null,
      charmedBy: null,
      charmedUntilRound: -1,
      done: true
    };
    if (tpl.unique) {
      if (!state.uniqueDeployed) state.uniqueDeployed = {};
      state.uniqueDeployed[type] = (state.uniqueDeployed[type] || 0) + 1;
    }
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
      if (!tpl.side || SIDES.indexOf(tpl.side) < 0) throw new Error('单位 ' + uid + ' 的 side 非法');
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
        tpl.footprints.forEach(function (sh, si) {
          if (!sh || !Array.isArray(sh.cells) || !sh.cells.length) throw new Error('单位 ' + uid + ' 的队形 ' + (si + 1) + ' 缺少 cells');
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
      Object.keys(SIDE_NAMES).forEach(function (s) {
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
    var campaign = Object.assign({ maxRounds: 8, vpToWin: 6, startCP: { concord: 2, apex: 2, heaven: 2 } }, scenario.campaign || {});
    // v0.60：开始推演可选胜利点档位（如联动 10/15）；只覆盖本局 campaign.vpToWin，不改内容。
    if (isNum(options.vpToWin) && options.vpToWin > 0) campaign.vpToWin = Math.max(1, Math.floor(options.vpToWin));
    campaign.startCP = Object.assign({ concord: 2, apex: 2, heaven: 2 }, campaign.startCP || {});
    // v0.63：阵营自选与任意两方 1v1（只对 scenario.factionSelect 生效；非 factionSelect 忽略 options.factions）。
    var factionSelect = scenario.factionSelect || null;
    var sides = ['concord', 'apex'];
    var armyArenaId = null;
    var selectedArmies = {};
    if (factionSelect) {
      var fsOptions = Array.isArray(factionSelect.options) ? factionSelect.options : [];
      if (!fsOptions.length) throw new Error('想定 factionSelect 缺少可选阵营');
      var validFsSide = function (s) { return typeof s === 'string' && fsOptions.indexOf(s) >= 0; };
      var wanted = options.factions != null ? options.factions : factionSelect.default;
      if (!Array.isArray(wanted) || wanted.length !== 2) throw new Error('阵营选择必须恰好指定两个阵营（factions）');
      if (wanted[0] === wanted[1]) throw new Error('镜像对局不支持：不能选择相同阵营「' + wanted[0] + '」');
      if (!validFsSide(wanted[0]) || !validFsSide(wanted[1])) throw new Error('阵营选择含未知或不允许的阵营：' + String(wanted[0]) + '、' + String(wanted[1]));
      sides = [wanted[0], wanted[1]];
      armyArenaId = factionSelect.armyArena;
      if (!armyArenaId || !scenario.arenas[armyArenaId]) throw new Error('factionSelect 的 armyArena 不存在：' + armyArenaId);
      var fsArmies = factionSelect.armies || {};
      var fsSlots = ['a', 'b'];
      // 每个可选项的 a/b 军队 + 该阵营预备队，各自都不得出现 >1 个唯一单位（未选用的 b 军队也检查）。
      fsOptions.forEach(function (opt) {
        fsSlots.forEach(function (slot) {
          var list = fsArmies[opt] && fsArmies[opt][slot];
          if (list != null && !Array.isArray(list)) throw new Error('factionSelect 军队定义非法：' + opt + '.' + slot);
          var res = (scenario.reserves && scenario.reserves[opt]) || [];
          _uniqueCount(list || [], res, content);
        });
      });
      selectedArmies[sides[0]] = (fsArmies[sides[0]] && fsArmies[sides[0]].a) || null;
      selectedArmies[sides[1]] = (fsArmies[sides[1]] && fsArmies[sides[1]].b) || null;
      if (!Array.isArray(selectedArmies[sides[0]]) || !Array.isArray(selectedArmies[sides[1]])) throw new Error('factionSelect 缺少所选阵营的军队定义');
      // 本局实际出场：两方所选军队 + 两方预备队，跨阵营合计同样不得 >1。
      var selectedDefs = [];
      // 非 armyArena 战场的静态初始部署（若内容有）也要计入本局唯一单位校验；armyArena 的静态 units 会被所选军队替换。
      Object.keys(scenario.arenas || {}).forEach(function (aid) {
        if (aid === armyArenaId) return;
        (scenario.arenas[aid].units || []).forEach(function (ud) { selectedDefs.push(ud); });
      });
      sides.forEach(function (s) { (selectedArmies[s] || []).forEach(function (ud) { selectedDefs.push(ud); }); });
      var selectedRes = [];
      sides.forEach(function (s) { ((scenario.reserves && scenario.reserves[s]) || []).forEach(function (t) { selectedRes.push(t); }); });
      _uniqueCount(selectedDefs, selectedRes, content);
    } else {
      // 非 factionSelect：忽略 options.factions；唯一单位按所有战场初始 + 两方预备队合计。
      var allDefs = [];
      Object.keys(scenario.arenas || {}).forEach(function (aid) { (scenario.arenas[aid].units || []).forEach(function (ud) { allDefs.push(ud); }); });
      var allRes = [];
      sides.forEach(function (s) { ((scenario.reserves && scenario.reserves[s]) || []).forEach(function (t) { allRes.push(t); }); });
      _uniqueCount(allDefs, allRes, content);
    }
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
      sides: sides.slice(),
      round: 1,
      phaseIndex: 0,
      phase: '',
      arenaOrder: Object.keys(scenario.arenas),
      activeSide: sides[0],
      arenas: {},
      cp: {},
      vp: {},
      reserves: {},
      reinforceUsed: {},
      supportApplied: false,
      capturedEscaped: [],
      transportRuns: {}, // v0.74：运输舰任务运行状态（spawned / escaped / captured / sunk）
      pendingWrecks: [],
      layerCleared: {},
      beams: [],
      beamCounter: 0,
      // v0.64 天堂铁路：8号环形列车轨道（{id,ownerUid,side,arenaId,radius,damage,untilRound}）
      rings: [],
      ringCounter: 0,
      missions: [],
      missionCounter: 0,
      winner: null,
      endReason: '',
      log: [],
      stats: { autoWrecks: 0 },
      uniqueDeployed: {},
      uidCounter: 0,
      wreckCounter: 0,
      humanSides: (options.humanSides || []).slice(),
      doctrine: options.doctrine || (campaign.aiDoctrines || {}),
      quiet: !!options.quiet,
      // v0.51：跨战场转场不结束激活——转场单位可在目的地继续行动；结束后恢复原阶段顺序。
      actingUid: null,
      phaseReturn: null,
      // v0.72：当前未结束激活的单位 / 暂存待命的天使之羽。普通单位一次激活；Angel 可保留 AP 分两次（splitHold）。
      activationUid: null,
      splitHold: null
    };
    sides.forEach(function (s) {
      state.cp[s] = campaign.startCP[s] || 0;
      state.vp[s] = 0;
      state.reserves[s] = ((scenario.reserves && scenario.reserves[s]) || []).slice();
      state.reinforceUsed[s] = 0;
      state.stats[s] = _newSideStats();
    });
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
        initiative: state.sides.indexOf(def.initiative) >= 0 ? def.initiative : state.sides[0],
        desc: def.desc || ''
      };
      state.sides.forEach(function (s) {
        arena.entry[s] = ((def.entry && def.entry[s]) || []).map(function (e) { return [e[0], e[1]]; });
      });
      state.arenas[aid] = arena;
      var arenaDefs = def.units || [];
      if (factionSelect && aid === armyArenaId) {
        // v0.63：按选择顺序 —— 第一方用 armies[side].a，第二方用 armies[side].b；不改 scenario 对象。
        arenaDefs = [];
        state.sides.forEach(function (s) {
          (selectedArmies[s] || []).forEach(function (ud) { arenaDefs.push(ud); });
        });
      }
      arenaDefs.forEach(function (ud) {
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
  // v0.72：严格“一次激活”规则开关。旧内容无 rules.activationLock → 保留旧的隐式可切人行为；
  // 新内容（v0.72）activationLock=true → 普通单位一次激活、只有带 splitActivation 的天使可暂存分两次。
  function _activationLockOn(state) {
    return !!(state && state.rules && state.rules.activationLock === true);
  }
  // v0.72：未过滤当前激活/暂存的基础可行动单位（内部给 getReadyUnits / canHoldActivation 用）。
  function _readyUnitsRaw(state, side) {
    var arena = getCurrentArena(state);
    if (!arena) return [];
    // v0.26：AP0 但本回合尚未移动 → 仍可行动（0AP 技能/转向/结束；旧版“委以重任”等设计保留）。
    // v0.34：自动炮塔不进入行动队列（它会自动开火，不会主动行动）。
    // v0.35：开足马力的额外移动 AP 仍可移动（即使普通 AP=0）。
    // v0.59 热修：轨道防御设施是每回合先手自动开火的建筑，玩家无法操作，不能进入行动队列；否则只剩设施未 done 时会卡在当前方。
    return arena.units.filter(function (u) { return u.side === side && !u.done && !u.boarded && !u.autoTurret && !u.orbitalDefense && (u.ap > 0 || (u.moveBonusAP || 0) > 0 || !u.moved || _hasFreeMove(state, u)); });
  }
  function getReadyUnits(state, side) {
    if (state.winner) return [];
    side = side || state.activeSide;
    // v0.51：跨场转场后的连续行动中，只有该转场单位可行动（防止提前/重复激活目的地其他单位）。
    if (state.actingUid) {
      var au = getUnit(state, state.actingUid);
      if (!au || au.side !== side || au.done || au.boarded || au.autoTurret || au.orbitalDefense) return [];
      return (au.ap > 0 || (au.moveBonusAP || 0) > 0 || !au.moved || _hasFreeMove(state, au)) ? [au] : [];
    }
    // v0.72：当前激活未结束时只有该单位可行动（普通单位一次激活；Angel 暂存后才有第二个机会）。
    if (_activationLockOn(state) && state.activationUid) {
      var act = getUnit(state, state.activationUid);
      if (act && act.side === side) {
        if (act.done || act.boarded || act.arenaId !== state.phase) return [];
        return (act.ap > 0 || (act.moveBonusAP || 0) > 0 || !act.moved || _hasFreeMove(state, act)) ? [act] : [];
      }
    }
    var list = _readyUnitsRaw(state, side);
    if (_activationLockOn(state) && state.splitHold && state.splitHold.side === side) {
      list = list.filter(function (u) { return u.uid !== state.splitHold.uid; });
    }
    return list;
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
  function _isRobotUnit(state, u) {
    if (!u) return false;
    var t = state.content && state.content.units && state.content.units[u.templateId];
    return !!(u.robot || (t && t.robot));
  }
  function _objectiveController(state, arena, obj) {
    // v0.13：受损据点仍可占领；收益在结算时用 _objectiveVp。
    // v0.58：rules.objectiveRobotsCanControl=false → 机器人不能控制或争夺目标点（不影响它们战斗）。
    var skipRobots = !!(state.rules && state.rules.objectiveRobotsCanControl === false);
    var sides = {};
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.mission) continue; // 临时任务单位不占据点
      if (skipRobots && _isRobotUnit(state, u)) continue;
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
    var sides = _sideList(state);
    var power = {};
    sides.forEach(function (s) { power[s] = 0; });
    if (arena) {
      for (var i = 0; i < arena.units.length; i++) {
        var u = arena.units[i];
        if (power[u.side] != null) power[u.side] += (u.orbitPower || 0);
      }
    }
    var side = null;
    if (power[sides[0]] > power[sides[1]]) side = sides[0];
    else if (power[sides[1]] > power[sides[0]]) side = sides[1];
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
    // v0.47：联合体不设指挥链，旗舰损失不影响命中（不再 −8；flagshipLost 仅作状态显示）。
    hitPenalty.apex = 0;
    return { layers: layers, flagshipLost: flagshipLost, hitPenalty: hitPenalty, orbitalDisabled: orbitalDisabled, apexHasCommand: false };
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
    _beginActivation(state, unit); // v0.72：开始该单位的激活（普通单位本阶段只此一次）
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
        if (unit.ship && _wreckBlocksShipFootprint(state, arena, nb.x, nb.y, unit.footprint)) continue; // v0.44：战舰不可穿舰骸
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
    if (unit.autoTurret) return { error: '自动炮塔自动开火，不会主动行动' };
    if (state.actingUid && state.actingUid !== uid) return { error: '当前是转场单位的连续行动，其他单位不能行动' };
    // v0.72：一次只允许一个未结束的激活；只有当前激活单位可行动（Angel 暂存后须等下一次己方回合再选）。旧内容无 activationLock → 不锁。
    if (_activationLockOn(state) && state.activationUid && state.activationUid !== uid) {
      var curAct = getUnit(state, state.activationUid);
      return { error: '当前正在激活「' + (curAct ? curAct.name : '其他单位') + '」；请先结束' + (curAct && curAct.splitActivation ? '/暂存待命' : '') + '其激活' };
    }
    if (_activationLockOn(state) && state.splitHold && state.splitHold.uid === uid) return { error: '已暂存待命（AP已保留）；请先激活另一支己方单位，下一次己方行动再激活她' };
    if (unit.arenaId !== state.phase) return { error: '只能操作当前阶段的战场' };
    if (unit.side !== state.activeSide) return { error: '还没轮到该方行动' };
    if (unit.done) return { error: '该单位本阶段已行动完毕' };
    // v0.26：移动耗 AP；仅战舰每回合前 shipFreeMoves 次移动免费。AP 用尽但本回合尚未移动 → 仍可做 0AP 行动（如委以重任/0AP 转场/转向）；已移动且 AP 用尽（无免费舰移）→ 激活结束。
    if (unit.ap <= 0 && unit.moved && !(unit.moveBonusAP > 0) && !_hasFreeMove(state, unit)) return { error: '该单位没有行动点' };
    return { unit: unit };
  }
  // v0.72：某单位开始行动（首次行动）→ 成为当前激活单位；若此前有暂存的天使，另一单位开始行动即结束她的暂存等待。
  function _beginActivation(state, unit) {
    if (!state || !unit) return;
    if (!_activationLockOn(state)) return; // 旧内容无 activationLock：保持旧的隐式切换行为
    if (state.splitHold && state.splitHold.uid !== unit.uid) state.splitHold = null;
    if (!state.activationUid) state.activationUid = unit.uid;
  }
  // v0.72：天使之羽「暂存待命（保留 AP）」可行性/执行。仅 splitActivation 单位（当前为天使之羽）；
  // 她必须已经是当前激活单位（本次激活至少做过一次行动）；有剩余 AP；本阶段未暂存过；当前没有别的暂存天使；且本阶段还有另一支己方可激活单位（否则会卡住）。
  function canHoldActivation(state, uid) {
    if (!state) return { ok: false, reason: '没有对局' };
    var u = getUnit(state, uid);
    if (!u) return { ok: false, reason: '单位不存在' };
    if (state.winner) return { ok: false, reason: '对局已经结束' };
    if (!_activationLockOn(state)) return { ok: false, reason: '本局未启用一次激活规则（旧内容保持旧行为，无需暂存）' };
    if (u.splitActivation !== true) return { ok: false, reason: '该单位不能分次激活（只有天使之羽可以）' };
    if (u.side !== state.activeSide) return { ok: false, reason: '还没轮到该方行动' };
    if (u.arenaId !== state.phase) return { ok: false, reason: '只能操作当前阶段的战场' };
    if (u.done) return { ok: false, reason: '该单位本阶段已行动完毕' };
    if (state.actingUid === u.uid || state.phaseReturn) return { ok: false, reason: '跨战场转场连续行动中不能暂存' };
    if (state.activationUid !== uid) return { ok: false, reason: '需先在本次激活中执行一次行动，才能暂存并保留 AP' };
    if (state.splitHold) return { ok: false, reason: '已有暂存待命的天使之羽，等这次分次激活完成' };
    if (u.splitUsed) return { ok: false, reason: '本阶段已暂存过一次（天使之羽最多分两次激活）' };
    if (!((u.ap || 0) > 0)) return { ok: false, reason: '没有剩余普通行动点可保留' };
    var others = _readyUnitsRaw(state, state.activeSide).filter(function (x) { return x && x.uid !== u.uid; });
    if (!others.length) return { ok: false, reason: '当前阶段没有其他可激活的己方单位（不能暂存）' };
    return { ok: true, unitUid: u.uid, ap: u.ap, otherUids: others.map(function (x) { return x.uid; }) };
  }
  function holdActivation(state, uid) {
    var chk = canHoldActivation(state, uid);
    if (!chk.ok) return { ok: false, error: chk.reason };
    var u = getUnit(state, uid);
    u.splitUsed = true;
    state.activationUid = null;
    state.splitHold = { uid: u.uid, side: u.side };
    _log(state, '【暂存】' + u.name + ' 暂存待命：保留 ' + u.ap + ' AP · 不结束激活；先激活另一支己方单位，下一次己方行动可再激活她（本阶段仅此一次分次激活）', { type: 'ability', side: u.side });
    return { ok: true, unitUid: u.uid, held: true, ap: u.ap, splitHold: { uid: u.uid, side: u.side }, otherUids: chk.otherUids || [] };
  }
  // v0.56：已经结束激活的单位仍可发动的特殊技能（目前只有清空舰的“陨星之手（清空舰）”：0 AP / 1 CP）。
  function _outOfTurnActor(state, uid, abilityId) {
    var unit = getUnit(state, uid);
    if (!unit) return null;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab || !ab.outOfTurn) return null;
    if (state.winner || unit.boarded) return null;
    if (state.activeSide !== unit.side || state.phase !== unit.arenaId) return null;
    return unit;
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
      ap: unit.ap, moveBonusAP: unit.moveBonusAP || 0,
      canAfford: free || (unit.ap + (unit.moveBonusAP || 0)) >= cost,
      moveBonusEvasion: (unit.moveBonusAP || 0) > 0 ? Math.max(0, unit.moveBonusEvasion || 0) : 0,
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
    // v0.26：移动要付 AP（舰首移免费）；AP 不足时不能移动。v0.35：开足马力的额外移动 AP 也可支付移动。
    if (!_hasFreeMove(state, unit) && (unit.ap + (unit.moveBonusAP || 0)) < _moveAPCost(state, unit)) return [];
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
    if (unit.ship && _wreckBlocksShipFootprint(state, arena, tx, ty, unit.footprint)) return { error: '目标格被舰骸阻挡（战舰不能穿过舰骸）' };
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
      var autoOw = (e.weapons || []).some(function (w, wi) { return w.alwaysOverwatch && !w.noOverwatch && !(e.weaponOverwatchUsed && e.weaponOverwatchUsed[wi]); });
      if (!normalOw && !autoOw) continue; // v0.29：武器级永警戒（防空导弹）也算警戒覆盖
      var dummy = { side: side, domain: domain, x: x, y: y, hp: 1, maxHp: 1, arenaId: arenaId,
        footprint: [[0, 0]], size: 1,
        altitude: domain === 'air' ? (state.rules.airMaxAltitude || 3) : 0,
        descending: false, descendingRound: -1, attackDirs: [], evasion: 0, shield: 0, armor: 0 };
      for (var k = 0; k < (e.weapons || []).length; k++) {
        var wp = e.weapons[k];
        if (wp.noOverwatch) continue; // v0.73：不可警戒的武器不算警戒覆盖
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
    // v0.37：天使之羽（apex_vanguard）转场取消“不能落入敌方警戒射击范围”的限制（深入险地斩首）；增援仍保留安全落点。
    if (unit.deepStrike && unit.templateId !== 'apex_vanguard') {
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
  // v0.44：舰骸（pending wrecks + 战场上的舰骸地形）阻挡战舰通行；太空/轨道射击穿过舰骸命中 −40。
  function _wreckBlocksShipAt(state, arena, x, y) {
    var ws = state.pendingWrecks || [];
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (w.arenaId !== arena.id) continue;
      var cells = _wreckCellsOf(w);
      for (var j = 0; j < cells.length; j++) if (cells[j].x === x && cells[j].y === y) return true;
    }
    var t = _getTerrainDef(state, arena, x, y);
    if (t && (t.id === 'wreck' || t.name === '舰骸')) return true;
    return false;
  }
  function _wreckBlocksShipFootprint(state, arena, x, y, footprint) {
    var fp = footprint || [[0, 0]];
    for (var i = 0; i < fp.length; i++) {
      if (_wreckBlocksShipAt(state, arena, x + fp[i][0], y + fp[i][1])) return true;
    }
    return false;
  }
  function _spaceWreckBetween(state, arena, a, b) {
    if (!arena || (arena.type !== 'orbit' && arena.type !== 'space')) return false;
    var line = hexLine(a.x, a.y, b.x, b.y);
    for (var i = 1; i < line.length - 1; i++) {
      if (_wreckBlocksShipAt(state, arena, line[i].x, line[i].y)) return true;
    }
    return false;
  }
  // v0.72：太空阻挡——轨道/太空层内，攻击者锚点到目标锚点的连线（不含端点）经过其他战舰占格或舰骸 → 攻击被阻挡。
  // 战舰 = ship:true（含裂星炮船/缴获舰/航母/巡洋/护卫/驱逐/天谴者/天使歼击舰等，不区分敌我/清空）；太空战机、天使等不是战舰，不作阻挡物。
  // 攻击者/目标自身占格不阻挡。仅 rules.spaceBlocking === true 时启用；旧内容 false/缺省保留旧 −40 穿骸规则。
  function _spaceLineBlocked(state, attacker, target) {
    if (!state || !state.rules || state.rules.spaceBlocking !== true) return false;
    if (!attacker || !target) return false;
    var arena = state.arenas[attacker.arenaId];
    if (!arena || (arena.type !== 'orbit' && arena.type !== 'space')) return false;
    if (target.arenaId !== attacker.arenaId) return false;
    var line = hexLine(attacker.x, attacker.y, target.x, target.y);
    for (var i = 1; i < line.length - 1; i++) {
      var x = line[i].x, y = line[i].y;
      if (_wreckBlocksShipAt(state, arena, x, y)) return true;
      for (var ui = 0; ui < arena.units.length; ui++) {
        var u = arena.units[ui];
        if (!u || u.hp <= 0 || u.ship !== true) continue;
        if (u.uid === attacker.uid || u.uid === target.uid) continue;
        var cells = _unitCells(u);
        for (var ci = 0; ci < cells.length; ci++) {
          if (cells[ci].x === x && cells[ci].y === y) return true;
        }
      }
    }
    return false;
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
  // v0.61 追加：通用抵近射击（直瞄 + 非近战 + 远程 range>1 + 无最近射程 minRange=0；显式 closeRangeAccuracy 覆盖）
  // 距离 = 最大射程/4（四舍五入，至少 1 格）；加成按基础命中率线性：40%→+20、100%→+10，取整并夹在 10~20；
  // 基础命中越高加成越低。间射（indirect）、近战/range<=1、有最小射程的武器不参与“自动抵近”。
  // v0.69：closeRangeAccuracy 允许只写部分字段（编辑器承诺“留空=自动”）。
  function _closeRangeFormula(weapon) {
    if (!weapon) return null;
    var r = Number(weapon.range);
    if (!(r > 1)) return null;
    var acc = Number(weapon.accuracy);
    if (!isFinite(acc)) acc = 60;
    acc = Math.max(0, Math.min(100, acc));
    var range = Math.max(1, Math.round(r / 4));
    var bonus = Math.max(10, Math.min(20, Math.round(20 - (acc - 40) * 10 / 60)));
    return { range: range, bonus: bonus };
  }
  function _autoCloseRangeAccuracy(weapon) {
    if (!weapon || weapon.indirect || weapon.melee) return null;
    if (!(Number(weapon.range) > 1)) return null;
    if ((Number(weapon.minRange) || 0) > 0) return null;
    var v = _closeRangeFormula(weapon);
    return v ? { range: v.range, bonus: v.bonus, auto: true } : null;
  }
  // 显式值：仅 null/undefined/空串视为“留空”；0 也算显式（可用来关掉该部分）。
  function _closeRangeExplicitNum(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function _hasCloseRangeExplicit(weapon) {
    var ex = weapon && weapon.closeRangeAccuracy;
    if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return false;
    return _closeRangeExplicitNum(ex.range) != null || _closeRangeExplicitNum(ex.bonus) != null;
  }
  // v0.69 部分字段合并：
  //   - closeRangeAccuracy 缺失/空对象/两键都留空 → 按 _autoCloseRangeAccuracy（不适用武器=null）；
  //   - 只给 range → 缺的 bonus 用通用公式自动值；只给 bonus → 缺的 range 用通用公式自动值；显式值优先；
  //   - 只要显式给了任一键，就视为该武器显式启用抵近：原本不参与自动抵近的间射武器也按公式补齐缺项
  //     （否则用户的 一次性导弹巢 {range:10} 会因 indirect 拿不到 bonus 而完全无效）。
  function _effectiveCloseRangeAccuracy(weapon) {
    if (!weapon) return null;
    var ex = weapon.closeRangeAccuracy;
    if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return _autoCloseRangeAccuracy(weapon);
    var rExp = _closeRangeExplicitNum(ex.range), bExp = _closeRangeExplicitNum(ex.bonus);
    if (rExp == null && bExp == null) return _autoCloseRangeAccuracy(weapon);
    var formula = _closeRangeFormula(weapon);
    var range = rExp != null ? rExp : (formula ? formula.range : null);
    var bonus = bExp != null ? bExp : (formula ? formula.bonus : null);
    if (range == null || bonus == null) return null;
    return { range: range, bonus: bonus };
  }
  // v0.61：抵近射击加成——目标（占格最近距离）≤ 有效抵近射程时命中 +bonus；
  // 与射程/近战同口径用 _unitMinDistance（边缘距离）。显式 closeRangeAccuracy 仍优先（如驱逐舰 +30/5 格）；否则用通用规则。
  function _closeRangeAccuracyBonus(state, attacker, target, weapon) {
    if (!attacker || !target || !weapon) return 0;
    var c = _effectiveCloseRangeAccuracy(weapon);
    var range = Number(c && c.range), bonus = Number(c && c.bonus);
    if (!(range > 0) || !(bonus > 0)) return 0;
    return _unitMinDistance(attacker, target) <= range ? bonus : 0;
  }
  // v0.55：交叉火力每 60° 的闪避惩罚（可配；默认 10 → 60°/10、120°/20、180°/30）。
  function _crossfireStep(state) {
    var n = state && state.rules ? state.rules.crossfireStepPenalty : null;
    return isNum(n) ? Math.max(1, Number(n)) : 8;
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
    return maxStep * _crossfireStep(state); // v0.55：默认 10（8→10）；旧规则 8 仍可通过 rules.crossfireStepPenalty 配回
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
  // v0.35：对外显示用（含开足马力的移动闪避加成；_effectiveEvasion 另行叠加过载/同格/减益）。
  function _unitEvasionForDisplay(u) { var e = _unitEvasionOf(u) || 0; if (u && (u.moveBonusAP || 0) > 0) e += Math.max(0, u.moveBonusEvasion || 0); return e; }
  function _effectiveEvasion(state, target) {
    var e = _unitEvasionOf(target) || 0;
    if (target.evasionDebuffUntil != null && state.round <= target.evasionDebuffUntil) e = Math.floor(e * 0.5);
    // v0.12：近战搏杀（同格有敌步兵）→ 闪避×0.4（55→22、30→12…）。
    if (_coLocatedEnemyInfantry(state, target)) e = Math.floor(e * 0.4);
    // v0.28：过载机动——闪避加成（在透支/同格减益之后相加；55→95 使常规攻击命中压到 5% 下限）。
    if (target.evasionBuffUntil != null && state.round <= target.evasionBuffUntil) e += Math.max(0, target.evasionBuffBonus || 0);
    // v0.35：开足马力——额外移动 AP 未用完前闪避 +evasionBonus（与过载/其它加成相加）。
    if ((target.moveBonusAP || 0) > 0) e += Math.max(0, target.moveBonusEvasion || 0);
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
  // v0.45：妖灵噪音威慑——敌方步兵在妖灵噪音半径内命中 −hitPenalty（不叠层，取最大）。
  function _noiseDeterrencePenalty(state, attacker) {
    if (!attacker || !attacker.infantry) return 0;
    var arena = state.arenas[attacker.arenaId];
    if (!arena || !arena.units) return 0;
    var pen = 0;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (!u || u.side === attacker.side || u.hp <= 0 || !u.noiseAura) continue;
      var r = u.noiseAura.radius != null ? Math.max(0, Number(u.noiseAura.radius)) : 0;
      if (_unitMinDistance(attacker, u) > r) continue;
      if (u.noiseAura.infantryOnly !== false && !attacker.infantry) continue;
      var p = u.noiseAura.hitPenalty != null ? Math.max(0, Number(u.noiseAura.hitPenalty)) : 15;
      if (p > pen) pen = p;
    }
    return pen;
  }
  // ================================================================ v0.73 瞄准（陆地天使歼击炮车）
  // unit.aim = { targetUid, weaponIndex, bonus, facing, x, y }；命中时 _calcHitChance 对该目标 +bonus。
  // 失效：炮车转向/移动（含被推/传送）、目标离开 60° 射界（移动路径任一点也算；哪怕之后返回）、目标被毁/离场。
  function _aimArcOkAt(state, aimer, target, weapon, px, py) {
    if (!aimer || !target || !weapon) return false;
    if (aimer.arenaId !== target.arenaId) return false;
    if (aimer.x === px && aimer.y === py) return true; // 同格：射界规则不拦
    var cells = _cellsAt(px, py, target.footprint);
    var nearest = cells[0], bd = 99;
    for (var i = 0; i < cells.length; i++) {
      var d = hexDistance(aimer.x, aimer.y, cells[i].x, cells[i].y);
      if (d < bd) { bd = d; nearest = cells[i]; }
    }
    var effArc = weapon.arc != null ? weapon.arc : aimer.arc;
    return arcContains(aimer.facing, effArc, aimer.x, aimer.y, nearest.x, nearest.y);
  }
  function _clearAim(state, unit, why) {
    if (!unit || !unit.aim) return;
    unit.aim = null;
    if (why) _log(state, '【瞄准失效】' + unit.name + '：' + why + '，需重新瞄准', { type: 'info', side: unit.side });
  }
  function _validateAims(state, movedTarget, path) {
    if (!state) return;
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar) return;
      (ar.units || []).slice().forEach(function (u) {
        if (!u || !u.aim) return;
        var why = '';
        var t = getUnit(state, u.aim.targetUid);
        var w = u.weapons && u.weapons[u.aim.weaponIndex];
        if (!t || t.hp <= 0 || !w) why = '目标已不存在';
        else if (u.hp <= 0) why = '炮车被击毁';
        else if (u.arenaId !== t.arenaId) why = '目标离开战场';
        else if (u.x !== u.aim.x || u.y !== u.aim.y) why = '炮车移动过';
        else if (u.facing !== u.aim.facing) why = '炮车转向过';
        else {
          if (movedTarget && t.uid === movedTarget.uid && path && path.length) {
            for (var pi = 0; pi < path.length; pi++) {
              if (!_aimArcOkAt(state, u, t, w, path[pi].x, path[pi].y)) { why = '目标离开射界'; break; }
            }
          }
          if (!why && !_aimArcOkAt(state, u, t, w, t.x, t.y)) why = '目标离开射界';
        }
        if (why) _clearAim(state, u, why);
      });
    });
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
    // v0.73：转向惩罚按武器字段取较大（天使歼击炮 -30；普通仍 -15）。
    var wpTurnPen = isNum(w.turnPenalty) ? Math.max(0, Number(w.turnPenalty)) : 0;
    // 只在“本次激活已转向”（attacker.turnPenalty > 0）时生效；未转向不因武器字段常驻扣 30。
    var turnPen = (attacker.turnPenalty || 0) > 0 ? Math.max(attacker.turnPenalty || 0, wpTurnPen) : 0;
    if (turnPen) p -= turnPen;
    // v0.73：陆地天使歼击炮的瞄准 +40（只对瞄准的目标、只对天使歼击炮这件武器）。
    if (!opts.ignoreAim && attacker.aim && attacker.aim.targetUid === target.uid && attacker.aim.weaponIndex != null &&
        attacker.weapons[attacker.aim.weaponIndex] === w && isNum(attacker.aim.bonus)) {
      p += Math.max(0, Number(attacker.aim.bonus));
    }
    p += _commandHitPenalty(state, attacker.side, target.arenaId); // v0.6 指挥链/旗舰命中惩罚（负值）
    // v0.15/v0.16/v0.19：战舰（ship）对空中/太空高速目标的专用火控；+30→+20 仍偏帝国（v0.18 orbit 100%），回调为 +10。
    if (attacker.ship && (target.domain === 'air' || target.domain === 'space')) p += 10;
    // v0.26 重武器稳定射击：本回合尚未移动 → 命中 +steadyAim（如主战坦克/自行火炮/重武器班/防空车/激光战车/陆行巡洋舰/天使歼击炮车）。
    if (attacker.steadyAim && !attacker.moved) p += attacker.steadyAim;
    // v0.61：抵近射击命中加成（如驱逐舰的重型鱼雷：目标在 5 格内时命中 +30）。
    p += _closeRangeAccuracyBonus(state, attacker, target, weapon);
    // v0.45：妖灵旋翼噪音威慑敌方步兵（半径内命中 −15，不叠层）。
    var noisePen = _noiseDeterrencePenalty(state, attacker);
    if (noisePen > 0) p -= noisePen;
    // v0.44：太空/轨道射击穿过舰骸 → 命中大幅降低（−40）。v0.72 起启用 spaceBlocking 时改为直接不可攻击（_weaponCanHit），不再走 −40。
    if (state.rules.spaceBlocking !== true && _spaceWreckBetween(state, state.arenas[attacker.arenaId], attacker, target)) p -= 40;
    // v0.26/v0.57 圣裁：圣骑武器对天使之羽有额外命中；对非天使的 nonAngelMult 只在小于 1 时于 _applyAttack 减伤（v0.57 圣骑不再设减伤）。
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
    // v0.41：目标标记——标记方的单位对被标记目标攻击 +markedBonus（不叠层）。
    if (target.markedBySide && target.markedBySide === attacker.side && target.markedUntilRound != null && state.round <= target.markedUntilRound) p += (target.markedBonus || 0);
    // v0.39：纠缠反应等特殊射击的命中加成（在各项修正后相加；仍受 5~95 夹取）。
    if (isNum(opts.accuracyBonus)) p += opts.accuracyBonus;
    // v0.73：流弹误击的额外 -10（不享受瞄准 +40；其余正常修正照算）。
    if (isNum(opts.strayPenalty)) p -= Math.max(0, Number(opts.strayPenalty));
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
        // v0.64：按有效护甲评估；锁血单位永远不可能被一击击杀。
        if (!t.lockBlood) {
          var tEffArmor = _effectiveArmor(state, t, { psychic: _isPsychicAttack(unit, w) });
          if ((w.damage || 0) >= (t.shield || 0) + (t.hp || 0) + tEffArmor) oneShot = true;
        }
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
  // v0.43：有效武器射程——精神干扰生效时 base×factor 向下取整、最低 min；未干扰原值。
  function _effectiveWeaponRange(state, unit, weapon) {
    var base = weapon && weapon.range != null ? Number(weapon.range) : 0;
    // v0.44：按领域射程（空天战机在太空 r10/8→3；空中不变）；再叠加精神干扰。
    if (weapon && weapon.rangeByDomain && unit && unit.domain != null && weapon.rangeByDomain[unit.domain] != null) {
      base = Number(weapon.rangeByDomain[unit.domain]);
    }
    if (!(base > 0)) return base;
    // v0.48：帝国方地面单位有效射程整体 ×concordGroundRangeMult（默认0.9；四舍五入、最低1）；
    // 不改武器原 range；不作用于轨道/太空/空中单位，也不作用于联合体。
    if (unit && unit.side === 'concord' && unit.domain === 'ground' && state.rules && state.rules.concordGroundRangeMult != null) {
      var cgrm = Number(state.rules.concordGroundRangeMult);
      if (isFinite(cgrm) && cgrm > 0 && cgrm !== 1) base = Math.max(1, Math.round(base * cgrm));
    }
    if (unit && unit.rangeDebuffUntilRound != null && state.round <= unit.rangeDebuffUntilRound && unit.rangeDebuffFactor != null && unit.rangeDebuffFactor < 1) {
      var mult = Math.max(0, Number(unit.rangeDebuffFactor));
      var minR = unit.rangeDebuffMinRange != null ? Math.max(0, Math.floor(unit.rangeDebuffMinRange)) : 1;
      return Math.max(minR, Math.floor(base * mult));
    }
    return base;
  }
  function _weaponCanHit(state, arena, attacker, weapon, target, opts) {
    opts = opts || {};
    if (attacker && attacker.boarded) return false;
    // v0.40：已被跳帮的舰（boardedBy）不再能被其他单位选为攻击目标，避免多个天使/友军把火力浪费在必毁的舰上。
    if (!target || target.hp <= 0 || target.side === attacker.side || target.boarded || target.boardedBy) return false;
    var targets = weapon.targets || ['ground'];
    var melee = (weapon.melee === true) || (Number(weapon.range) <= 1);
    // 从太空下降中的单位（本轮刚由 space 降到 ground/air）会被专业防空武器当作空中目标打。
    var antiAirVsDescending = !!weapon.antiAir && !!target.descending && target.descendingRound === state.round;
    // v0.28：地面↔太空转场经过空中（不停留）时，antiAir 武器可按“经过空中”处理（忽略领域/LOS）。仅转场警戒射击传 airTransit。
    var airTransit = !!opts.airTransit && !!weapon.antiAir;
    if (targets.indexOf(target.domain) < 0 && !antiAirVsDescending && !airTransit) return false;
    // v0.33：所有近战（melee:true 或 range≤1）只能攻击与攻击者同一层的目标；地面近战打不到空中/太空，空中/太空近战也只打同层；
    // 远程（range>1 且非 melee）跨层不变。
    if (melee && target.domain !== attacker.domain) return false;
    // v0.8：烟幕不再硬挡激光，改为在伤害结算里按 laserResist 减伤。
    if (target.domain === 'air') {
      var maxAlt = weapon.maxAltitude != null ? weapon.maxAltitude : 0;
      if (target.altitude > maxAlt) return false;
    }
    var d = _unitMinDistance(attacker, target); // v0.7 边缘距离：任一格相邻即可打
    var minR = weapon.minRange != null ? weapon.minRange : 0;
    var maxR = _effectiveWeaponRange(state, attacker, weapon);
    if (d < minR || d > maxR) return false;
    var sameHex = _unitSameHex(attacker, target);
    if (state.rules.facingArcs && !weapon.indirect && !opts.ignoreArc && !melee && !sameHex) {
      var nc = _nearestTargetCell(attacker, target);
      var effArc = weapon.arc != null ? weapon.arc : attacker.arc; // v0.9：武器自带弧（CIWS 360 / AK 120）优先
      if (!arcContains(attacker.facing, effArc, attacker.x, attacker.y, nc.x, nc.y)) return false;
    }
    if (state.rules.losEnabled && !weapon.indirect && !melee && attacker.domain === 'ground' && target.domain === 'ground' && !antiAirVsDescending && !airTransit) {
      if (!_hasLos(state, arena, attacker, target)) return false;
    }
    // v0.72：轨道/太空层武器攻击被其他战舰/舰骸挡线 → 不可选、不可命中（不掷骰/不耗弹药/不触发范围）。
    if (state.rules.spaceBlocking === true && _spaceLineBlocked(state, attacker, target)) return false;
    return true;
  }
  // v0.71 天使之羽「透支灵能」：任意一次 HP 伤害足以致死时自动发动。
  // 规则：扣完护盾/护甲后的身体伤害若 >= 当前 HP → 本次 HP 伤害减半（四舍五入）；下次行动 AP −2（可累计）；闪避减半至本轮+1。
  // 每个独立伤害事件各判定一次（多段每段、范围每次命中、直击与自溅射分别）；减半后仍致死则照常死亡。
  // 口径开关：目标须带 overdrawOnLethal（v0.71 天使之羽）。opts.legacyAngelKiller=true 仅供天使歼击炮兼容旧快照
  // （旧内容没有该字段时，仍按 v0.8 只在天使歼击炮致死时触发）。
  // 注意：hpRaw 是**未按当前 HP 截断**的本次身体伤害（如 HP20 吃 29：29→15，而不是 20→10）；条件与减半都按它算。
  function _applyOverdrawOnLethal(state, target, hpRaw, opts) {
    opts = opts || {};
    var raw = Math.max(0, Number(hpRaw) || 0);
    var eligible = !!(target && target.hp > 0 && (target.overdrawOnLethal === true || opts.legacyAngelKiller === true));
    if (!eligible || raw < target.hp) return { hpLoss: Math.min(target.hp, Math.max(0, roundInt(raw))), overdraw: false, overdrawRawHpLoss: 0 };
    var halved = Math.max(0, roundInt(raw / 2));
    var actual = Math.min(target.hp, halved);
    target.nextApPenalty = (target.nextApPenalty || 0) + 2;
    target.evasionDebuffUntil = state.round + 1;
    _log(state, '【透支灵能】' + target.name + ' 受到致命伤害，自动透支保命：本次 HP 伤害 ' + Math.round(raw) + ' → ' + halved + '（减半，实际扣 HP ' + actual + '）；下次行动 AP −2（累计 −' + target.nextApPenalty + '），闪避减半至第 ' + target.evasionDebuffUntil + ' 轮', { type: 'ability', side: target.side });
    return { hpLoss: actual, overdraw: true, overdrawRawHpLoss: raw };
  }
  // v0.71：攻击结果里汇总透支（主目标 / 范围单位 / 每个单位触发次数）。
  function _addOverdrawResult(result, uid, name, d, isCenter) {
    if (!result || !d || !d.overdraw) return;
    if (!result.overdrawTargets) result.overdrawTargets = [];
    var rec = null;
    for (var i = 0; i < result.overdrawTargets.length; i++) {
      if (result.overdrawTargets[i].uid === uid) { rec = result.overdrawTargets[i]; break; }
    }
    if (!rec) {
      rec = { uid: uid, name: name, count: 0, cost: 0, rawHpLoss: 0 };
      result.overdrawTargets.push(rec);
    }
    rec.count += 1; rec.cost += 2; rec.rawHpLoss += Number(d.overdrawRawHpLoss) || 0;
    result.overdrawAny = true;
    if (isCenter) {
      result.overdraw = true;
      result.overdrawCount = (result.overdrawCount || 0) + 1;
      result.overdrawCost = (result.overdrawCost || 0) + 2;
    }
  }
  // v0.8 天使歼击炮：伤害 > 剩余护盾/2 → 护盾过载清空，身体伤害 = 伤害 - 剩余护盾/2（不扣护甲）。
  // 天使可透支灵能：身体伤害会致死时自动触发（v0.8 策略；v0.71 起任意致命伤害均可触发），伤害减半，下次行动 AP-2，1 回合内闪避减半。
  function _damageAngelKiller(state, target, amount, killerSide) {
    var dmg = Math.max(0, roundInt(amount || 0));
    var sh = target.shield || 0;
    if (dmg <= sh / 2) return _damageUnit(state, target, dmg, killerSide);
    var body = dmg - sh / 2;
    target.shield = 0;
    var od = _applyOverdrawOnLethal(state, target, body, { legacyAngelKiller: true });
    var hpLoss = od.hpLoss;
    target.hp = Math.max(0, target.hp - hpLoss);
    var killed = target.hp <= 0;
    if (killed) _destroyUnit(state, target, killerSide);
    return { damage: dmg, shieldDamage: sh, hpDamage: hpLoss, killed: killed, overload: true, overloadBody: hpLoss, overdraw: od.overdraw, overdrawCost: od.overdraw ? 2 : 0, overdrawRawHpLoss: od.overdrawRawHpLoss };
  }
  // v0.64：有效护甲（base armor + 技能护甲 buff；灵能无视全部技能护甲；ignoreArmor 归零）。
  function _effectiveArmor(state, unit, opts) {
    opts = opts || {};
    if (opts.ignoreArmor) return 0;
    var base = (unit && unit.armor) || 0;
    if (opts.psychic) return base;
    var round = state && state.round != null ? state.round : 0;
    var add = 0;
    ((unit && unit.armorBuffs) || []).forEach(function (b) {
      if (!b) return;
      if (b.untilRound != null && round > b.untilRound) return;
      add += Number(b.bonus) || 0;
    });
    return Math.max(0, base + add);
  }
  // v0.64：灵能攻击——天使之羽、拟造圣骑的全部武器；星火术；或 weapon.psychic 显式标记。
  function _isPsychicAttack(attacker, weapon) {
    if (weapon && weapon.psychic === true) return true;
    if (!attacker) return false;
    if (typeof attacker === 'string') return attacker === 'apex_vanguard' || attacker === 'concord_paladin';
    var aTid = attacker.templateId || attacker.type;
    if (aTid === 'apex_vanguard' || aTid === 'concord_paladin') return true;
    // 容错：直接传模板对象时按名称识别（运行时单位优先 templateId/type）。
    if (!aTid && (attacker.name === '天使之羽' || attacker.name === '拟造圣骑')) return true;
    if (weapon && weapon.name === '星火术') return true;
    return false;
  }
  function _damageUnit(state, target, amount, killerSide, opts) {
    var dmg = Math.max(0, roundInt(amount || 0));
    // v0.53：穿盾（shieldPierce）——武器伤害的一部分绕过护盾，直接进入 HP；护甲只结算一次。
    // 例：裂星重雷 40 伤、穿盾 25% → 10 点走 HP 通道（再减护甲），另 30 点先扣护盾，护盾不够的部分也并入 HP 通道。
    var pierce = 0;
    var ignore = !!(opts && opts.ignoreShield);
    if (ignore) pierce = dmg;
    else if (opts && opts.shieldPierce != null) {
      var sp = Number(opts.shieldPierce);
      if (isFinite(sp) && sp > 0) pierce = Math.min(dmg, Math.max(0, Math.round(dmg * Math.min(1, sp))));
    }
    var guardDmg = dmg - pierce;
    // v0.14：Angel 近战对战舰无视护盾（伤害直接进 HP，护盾保留）。
    var absorbed = ignore ? 0 : Math.min(target.shield || 0, guardDmg);
    target.shield = Math.max(0, (target.shield || 0) - absorbed);
    var remain = guardDmg - absorbed;
    var hpBeforeArmor = pierce + remain;
    // v0.64：护甲用有效护甲（含技能 buff）；opts.ignoreArmor 归零；opts.psychic 只看基础护甲。
    var effArmor = _effectiveArmor(state, target, opts);
    var bodyRaw = Math.max(0, hpBeforeArmor - effArmor);
    var hpLoss = Math.min(target.hp, bodyRaw);
    // v0.71：任意致命伤害均可触发透支（目标带 overdrawOnLethal）；旧快照无该字段则不触发。
    // 传入未截断的身体伤害 bodyRaw：减半按实际来伤算（HP20 吃 29 → 29/2=15，而非 20/2=10）。
    var od = _applyOverdrawOnLethal(state, target, bodyRaw);
    hpLoss = od.hpLoss;
    var lockTriggered = false;
    if (target.lockBlood) {
      var lb = target.lockBlood || {};
      var floor = isNum(lb.hp) ? Math.max(0, Math.floor(lb.hp)) : 1;
      if (target.lockBloodActive) {
        // 已触发：HP 永不低于 floor；在 floor 时 hpLoss=0，不再死亡/改武器。
        if (target.hp > floor) {
          hpLoss = Math.min(hpLoss, target.hp - floor);
          target.hp = Math.max(floor, target.hp - hpLoss);
        } else {
          hpLoss = 0;
        }
      } else if (hpLoss >= target.hp) {
        // 首次致命伤：HP 锁到 floor（默认 1），永久打不死；武器伤害降为 1、射程降为 3。
        lockTriggered = true;
        hpLoss = Math.max(0, target.hp - floor);
        target.hp = floor;
        target.lockBloodActive = true;
        var lbDmg = isNum(lb.damage) ? lb.damage : 1;
        var lbRange = isNum(lb.range) ? lb.range : 3;
        (target.weapons || []).forEach(function (w) {
          w.damage = lbDmg;
          w.range = lbRange;
          if (isNum(w.minRange) && w.minRange > lbRange) w.minRange = 0;
        });
        _log(state, '【锁血】' + target.name + ' 首次受致命伤，HP 锁至 ' + floor + '；武器伤害降为 ' + lbDmg + '、射程降为 ' + lbRange, { type: 'ability', side: target.side });
      } else {
        target.hp = Math.max(floor, target.hp - hpLoss);
      }
    } else {
      target.hp = Math.max(0, target.hp - hpLoss);
    }
    var killed = target.hp <= 0;
    if (killed) _destroyUnit(state, target, killerSide);
    return { damage: dmg, shieldDamage: absorbed, hpDamage: hpLoss, killed: killed, shieldPierced: pierce > 0 ? Math.min(pierce, hpBeforeArmor) : 0, lockBlood: lockTriggered, lockBloodActive: !!target.lockBloodActive, overdraw: od.overdraw, overdrawCost: od.overdraw ? 2 : 0, overdrawRawHpLoss: od.overdraw ? od.overdrawRawHpLoss : 0 };
  }
  // v0.64 魅惑/固定/悬赏/环形轨道的清理辅助。
  function _restoreCharmedUnit(state, u, why) {
    if (!u || !u.charmedFrom) return false;
    var from = u.charmedFrom;
    u.side = from;
    u.charmedFrom = null;
    u.charmedBy = null;
    u.charmedUntilRound = -1;
    _log(state, '【魅惑解除】' + u.name + ' 恢复' + SIDE_NAMES[from] + '控制' + (why ? '（' + why + '）' : ''), { type: 'ability', side: from });
    return true;
  }
  function _releaseCharmedBy(state, ownerUid, why) {
    if (!ownerUid) return 0;
    var n = 0;
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar || !ar.units) return;
      ar.units.forEach(function (u) {
        if (u && u.charmedBy === ownerUid) {
          if (_restoreCharmedUnit(state, u, why)) n++;
        }
      });
    });
    return n;
  }
  function _cleanupAurasOnDeath(state, unit) {
    // 8号：主人死亡 → 她的环移除。
    if (state.rings && state.rings.length) {
      var before = state.rings.length;
      state.rings = state.rings.filter(function (r) { return r.ownerUid !== unit.uid; });
      if (state.rings.length !== before) _log(state, '【8号】' + unit.name + ' 倒下，环形列车轨道消失', { type: 'ability', side: unit.side });
    }
    // 52号：安妮死亡 → 立刻释放所有被魅惑单位。
    _releaseCharmedBy(state, unit.uid, '安妮倒下');
    // 52号：固定/悬赏随主人死亡清理（安妮已不在场，不影响其他单位）。
    if (unit.rootMoveSaved != null) { unit.move = unit.rootMoveSaved; unit.rootMoveSaved = null; }
    unit.rootedUntilRound = 0;
    unit.chargeBountyUntil = 0;
    unit.chargeRewards = {};
  }
  function _destroyUnit(state, unit, killerSide) {
    var arena = state.arenas[unit.arenaId];
    if (!arena) return;
    // v0.20 跳帮：舰被毁（下回合或提前）→ 释放舰内的 Angel 到该舰位置。
    var boardedRescuer = null;
    if (unit.boardedBy) {
      var rescuer = null;
      state.arenaOrder.forEach(function (aid) {
        var ar = state.arenas[aid];
        if (!ar) return;
        var a = ar.units.filter(function (u) { return u.uid === unit.boardedBy; })[0];
        if (a) rescuer = a;
      });
      if (rescuer && rescuer.hp > 0) {
        boardedRescuer = rescuer;
        rescuer.boarded = false; rescuer.boardedShipUid = null;
        rescuer.x = unit.x; rescuer.y = unit.y;
        _log(state, '【跳帮】' + unit.name + ' 被击毁，' + rescuer.name + ' 从舰内脱出，回到 (' + unit.x + ',' + unit.y + ')', { type: 'wreck', side: rescuer.side });
      }
      unit.boardedBy = null;
    }
    // v0.39：纠缠者被击毁 → 解除它缠住的所有目标。
    _clearEntangledByUnit(state, unit.uid);
    var idx = arena.units.indexOf(unit);
    if (idx >= 0) arena.units.splice(idx, 1);
    // v0.64：被魅惑单位损失记原 side（更合理）；安妮死亡释放魅惑/移除环/清固定与悬赏。
    var lossSide = unit.charmedFrom || unit.side;
    _cleanupAurasOnDeath(state, unit);
    if (state.stats[lossSide]) state.stats[lossSide].losses += 1;
    else if (state.stats[unit.side]) state.stats[unit.side].losses += 1;
    if (killerSide && state.stats[killerSide]) {
      state.stats[killerSide].kills += 1;
      if (unit.templateId === 'apex_vanguard') state.stats[killerSide].angelKills = (state.stats[killerSide].angelKills || 0) + 1; // v0.59：供第5回合支援按击杀天使数加强
    }
    _log(state, SIDE_NAMES[lossSide] + '「' + unit.name + '」被击毁' + (unit.charmedFrom ? '（被魅惑中）' : ''), { type: 'destruction', side: lossSide });
    if (unit.transportMission) {
      state.transportRuns = state.transportRuns || {};
      if (state.transportRuns[unit.transportMissionId]) state.transportRuns[unit.transportMissionId].status = 'sunk';
      if (unit.side === 'concord' && killerSide === 'apex') _log(state, '【运输舰】高萌击沉黑棱运输舰「' + unit.name + '」，获得 1 胜利点击沉奖励', { type: 'vp', side: 'apex' });
      else if (unit.side === 'apex' && killerSide === 'concord') _log(state, '【运输舰】已被高萌夺走的「' + unit.name + '」被黑棱击沉', { type: 'vp', side: 'concord' });
    }
    // v0.10 战果 VP/CP：帝国杀 Angel +1VP、杀普通合成人 +1CP；Apex 杀帝国指挥单位 +1VP、清空一层 +VP。
    var vpRule = state.rules.vp || {};
    var addVP = function (side, amount, why) {
      if (!(amount > 0)) return;
      state.vp[side] += amount;
      if (state.stats[side]) state.stats[side].vp += amount;
      _log(state, '【战果】' + SIDE_NAMES[side] + ' ' + why + '，VP+' + amount + '（当前 VP ' + _vpText(state) + '）', { type: 'vp', side: side });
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
    // v0.37：高价值舰船击沉 VP（巡洋舰 3 / 航母 2 / 天谴者 1）；给击沉方；同方/自爆/无 killer 不给。
    // v0.60：被跳帮夺走、仍处于清空状态但已被夺舰的战舰，被帝国击沉时也给 VP（把夺舰战果打回来）；
    //       未被夺走的清空舰（无 capturedBy）仍沿用 v0.56 不给。
    var capturedSunk = !!(unit.cleared && unit.capturedBy);
    var shipVP = ((!unit.cleared || capturedSunk) && isNum(unit.shipKillVP)) ? Math.max(0, Math.floor(unit.shipKillVP)) : 0;
    if (shipVP > 0 && killerSide && killerSide !== unit.side && state.stats[killerSide]) {
      addVP(killerSide, shipVP, '击沉「' + unit.name + '」');
    }
    // v0.37：有 shipKillVP 的舰不再叠加 commandKill（巡洋舰总 +3，不是 +4）；地面指挥车仍走 commandKill。
    if (killerSide === 'apex' && unit.commandNode && !(shipVP > 0)) {
      addVP('apex', vpRule.commandKill != null ? vpRule.commandKill : 1, '击毁帝国指挥单位「' + unit.name + '」');
    }
    if (unit.side === 'concord' && arena && state.sides.indexOf('apex') >= 0) {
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
      _log(state, '【旗舰被击沉】' + unit.name + ' 沉没；联合体不设指挥链，旗舰损失不影响命中', { type: 'destruction', side: 'apex' });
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
        turn: state.round,
        // v0.40：残骸留在被击毁的位置/战场（记录原占格），不再给附近天使发舰骸标记、不再自动坠落。
        arenaId: unit.arenaId,
        x: unit.x,
        y: unit.y,
        cells: _unitCells(unit).map(function (c) { return { x: c.x, y: c.y }; }),
        shipUid: unit.uid,
        inPlace: true
      };
      state.pendingWrecks.push(wreck);
      _log(state, '舰船「' + unit.name + '」被击毁，残骸留在原地 (' + unit.x + ',' + unit.y + ')（需天使之羽在残骸旁边才能推走）', { type: 'wreck', side: unit.side });
      // v0.44：跳帮毁舰 → 下回合（本回合开始时结算）天使获得一次免费星陨之手，专门推这具残骸。
      if (boardedRescuer) {
        boardedRescuer.freeWreckPushWreckId = wreck.id;
        boardedRescuer.freeWreckPushUntilRound = state.round;
        _log(state, '【跳帮】' + boardedRescuer.name + ' 获得一次免费「星陨之手」（本回合有效，0 AP；目标残骸：' + wreck.name + '）', { type: 'ability', side: boardedRescuer.side });
      }
    }
    // v0.45：妖灵被击毁 → 原地变成铁壁守卫（apex_bulwark；地面；满状态；占位则就近空格）。
    if (unit.spawnOnDeath && arena && arena.type !== 'orbit' && arena.type !== 'space') {
      var sTpl = state.content.units && state.content.units[unit.spawnOnDeath];
      if (sTpl) {
        var sFp = null;
        var sPos = null;
        if (_canPlaceUnit(state, arena, unit.x, unit.y, unit.side, sTpl.size || 1, 'ground', null, null)) { sPos = { x: unit.x, y: unit.y }; sFp = null; }
        if (!sPos) {
          // 原地不可放（被占/不可通行）→ 最近的可站空格（半径 1..3）
          var sCand = null, sD = 999;
          for (var sy = 0; sy < arena.height; sy++) for (var sx = 0; sx < arena.width; sx++) {
            var sdd = hexDistance(unit.x, unit.y, sx, sy);
            if (sdd > 3 || sdd >= sD) continue;
            if (!_canPlaceUnit(state, arena, sx, sy, unit.side, sTpl.size || 1, 'ground', null, null)) continue;
            sCand = { x: sx, y: sy }; sD = sdd;
          }
          sPos = sCand;
        }
        if (sPos) {
          var sUnit = _makeUnit(state, arena, unit.spawnOnDeath, { side: unit.side, x: sPos.x, y: sPos.y, facing: unit.facing, domain: 'ground' });
          sUnit.done = true; sUnit.overwatch = false; sUnit.spawnedOnDeath = true;
          arena.units.push(sUnit);
          var sLabel = unit.spawnOnDeathLabel || sUnit.name;
          _log(state, '【妖灵】' + unit.name + ' 被击毁，' + (sPos.x === unit.x && sPos.y === unit.y ? '原地' : '就近') + '变成' + sLabel + '（' + sUnit.name + '）于 (' + sPos.x + ',' + sPos.y + ')', { type: 'wreck', side: unit.side });
        }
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
  // v0.61 追加：击退（重盾冲撞）——命中且目标存活 → 把目标锚点沿“攻击者→目标”方向推 weapon.knockback 格；
  // 逐步检查占格合法（地形/单位/边缘），受阻就停在能走到的位置；不触发警戒/纠缠反应，不算目标主动移动。
  function _applyKnockback(state, attacker, target, weapon, result) {
    var steps = Math.max(0, Math.floor(Number(weapon && weapon.knockback) || 0));
    if (!steps || !result || !result.hit || result.killed || !target || target.hp <= 0) return null;
    if (!attacker || attacker.hp <= 0) return null;
    if (target.structure || target.autoTurret) return null; // 固定设施/自动炮塔不被推
    var arena = state.arenas[target.arenaId];
    if (!arena) return null;
    var fromX = target.x, fromY = target.y;
    var dir = (attacker.x === target.x && attacker.y === target.y) ? attacker.facing : directionBetween(attacker.x, attacker.y, target.x, target.y);
    // v0.69：通用击退免疫——模板字段 knockbackImmune:true（如陆行巡洋舰）；旧快照无此字段 → 仍可被推
    var kbTpl = state.content && state.content.units && state.content.units[target.templateId];
    if (kbTpl && kbTpl.knockbackImmune === true) {
      return { fromX: fromX, fromY: fromY, x: target.x, y: target.y, requested: steps, moved: 0, dir: dir, immune: true };
    }
    var moved = 0;
    for (var s = 0; s < steps; s++) {
      var n = neighbor(target.x, target.y, dir);
      if (!inBounds(arena, n.x, n.y)) break;
      if (!_canPlaceUnit(state, arena, n.x, n.y, target.side, target.size, target.domain, target.uid, target.footprint, false)) break;
      target.x = n.x; target.y = n.y; moved++;
    }
    if (moved > 0 && target.aim) _clearAim(state, target, '被击退');
    return { fromX: fromX, fromY: fromY, x: target.x, y: target.y, requested: steps, moved: moved, dir: dir };
  }
  // 刀劈导弹：直击伤害归零，仅以目标格为中心造成范围伤害（含目标、友军、敌军；目标只算一次）。
  // v0.32：普通攻击的范围伤害实装 + 重叠加成。
  // 用户口径：范围攻击的目标是“范围”；与范围有重叠（≥1 格）的单位保底吃基础伤害 splash；
  // 单位占格在溅射半径内每多重叠一格 → 伤害 +splashOverlapBonus（默认 0.25）；不设上限。
  // 只放大范围伤害（直击不放大）；单格单位 overlaps=1 → 基础伤害；多格单位按 (1 + 0.25×(overlaps−1))。
  function _splashOverlapBonus(state) {
    var b = state && state.rules ? state.rules.splashOverlapBonus : null;
    return isNum(b) ? Math.max(0, b) : 0.25;
  }
  function _splashOverlapCells(u, cx, cy, sr) {
    var cells = _unitCells(u), n = 0;
    for (var i = 0; i < cells.length; i++) if (hexDistance(cells[i].x, cells[i].y, cx, cy) <= sr) n++;
    return n;
  }
  // v0.42：广域护盾（共享盾容）也会被“武器范围伤害”额外打：攻击范围（目标锚点半径 sr）与护盾保护范围（LC 占格半径 r）重叠 N 格，
  // 护盾额外吃 基础 splash × (1 + 25% × N)（首格起算，不扣 1）；N=0 不触发；最后一击可 floor 0、不溢出；范围单位照常吃范围伤害。
  function _wideShieldAreaOverlap(lc, arena, cx, cy, sr) {
    var r = lc.wideShieldRadius || 0;
    if (r <= 0 || sr < 0) return 0;
    var cells = _unitCells(lc), n = 0;
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        if (hexDistance(x, y, cx, cy) > sr) continue;
        for (var i = 0; i < cells.length; i++) {
          if (hexDistance(x, y, cells[i].x, cells[i].y) <= r) { n++; break; }
        }
      }
    }
    return n;
  }
  function _wideShieldAreaDamage(state, attacker, target, weapon, result, airSplash) {
    result.wideShieldArea = [];
    if (airSplash) return; // 空中溅射只打空中/太空，不打地面护盾
    var splash = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
    if (!(splash > 0)) return;
    var arena = state.arenas[target.arenaId];
    if (!arena) return;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var bonus = _splashOverlapBonus(state);
    arena.units.slice().forEach(function (lc) {
      if (lc.hp <= 0 || !lc.wideShieldShared || !(lc.wideShieldRadius > 0)) return;
      var pool = lc.shield || 0;
      if (!(pool > 0)) return;
      var n = _wideShieldAreaOverlap(lc, arena, target.x, target.y, sr);
      if (!(n > 0)) return;
      var factor = 1 + bonus * n;
      var amount = Math.max(1, Math.round(splash * factor));
      var absorbed = Math.min(pool, amount);
      lc.shield = Math.max(0, pool - amount);
      var rec = { lcUid: lc.uid, lcName: lc.name, overlap: n, factor: Math.round(factor * 100) / 100, damage: amount, absorbed: absorbed, left: lc.shield, max: lc.maxShield };
      result.wideShieldArea.push(rec);
      _log(state, '【广域护盾】' + lc.name + ' 的范围护盾被 ' + attacker.name + ' 的「' + weapon.name + '」额外命中：重叠 ' + n + ' 格，基础 ' + splash + ' × ' + factor.toFixed(2) + ' = ' + amount + '（与自身护盾共用；护盾剩 ' + lc.shield + '/' + lc.maxShield + '）', { type: 'attack', side: attacker.side });
    });
  }
  // 对目标位置为中心的范围结算：范围内单位（含目标、友军、敌军、射手自己在范围内也算）各吃一份范围伤害；
  // 空中命中时（airHit 或目标 air/space）目标以外的地面单位不吃（v0.29 口径）。范围伤害不吃步兵 cap，也不加压制。
  function _applySplashArea(state, attacker, target, weapon, result, opts) {
    var splash = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var bonus = _splashOverlapBonus(state);
    var arena = state.arenas[target.arenaId];
    var tx = target.x, ty = target.y;
    var airSplash = !!((opts && opts.airHit) || target.domain === 'air' || target.domain === 'space');
    result.splash = splash;
    result.splashRadius = sr;
    result.splashAirOnly = airSplash;
    result.splashOverlapBonus = bonus;
    result.splashTargets = [];
    if (!(splash > 0) || !arena) return result.splashTargets;
    // v0.42：武器范围伤害额外打共享盾容的广域护盾（先削盾；单位仍照常吃范围伤害）。
    _wideShieldAreaDamage(state, attacker, target, weapon, result, airSplash);
    var victims = arena.units.filter(function (u) {
      if (!u || u.hp <= 0) return false;
      if (_hexToUnitMinDistance(tx, ty, u) > sr) return false;
      if (airSplash && u.uid !== target.uid && u.domain === 'ground') return false;
      return true;
    });
    victims.forEach(function (u) {
      var overlaps = _splashOverlapCells(u, tx, ty, sr);
      var extra = Math.max(0, overlaps - 1);
      var factor = 1 + bonus * extra;
      var amount = Math.max(1, Math.round(splash * factor));
      // v0.45：反步兵范围加成（如闪电链）；对步兵的范围伤也 ×bonusVsInfantry。
      if (weapon.bonusVsInfantry && u.infantry) amount = Math.max(1, Math.round(amount * Math.max(1, Number(weapon.bonusVsInfantry))));
      // v0.64：灵能武器的范围伤害同样无视技能护甲（星火术直击/溅射口径一致）。
      var d = _damageUnit(state, u, amount, attacker.side, { psychic: _isPsychicAttack(attacker, weapon) });
      var isCenter = u.uid === target.uid;
      _addOverdrawResult(result, u.uid, u.name, d, isCenter);
      result.splashTargets.push({
        uid: u.uid, name: u.name, isTarget: isCenter,
        overlap: overlaps, extraOverlap: extra, factor: Math.round(factor * 100) / 100,
        damage: d.damage, shieldDamage: d.shieldDamage, hpDamage: d.hpDamage, killed: d.killed,
        overdraw: !!d.overdraw, overdrawCount: d.overdraw ? 1 : 0
      });
    });
    return result.splashTargets;
  }
  function _splashParts(entries) {
    return entries.map(function (e) {
      var s = e.name + '：范围伤' + e.damage + '（重叠' + e.overlap + '格' + (e.extraOverlap > 0 ? '，+' + Math.round((e.factor - 1) * 100) + '%' : '') + '）';
      if (e.shieldDamage > 0) s += ' 护盾-' + e.shieldDamage;
      if (e.hpDamage > 0) s += ' HP-' + e.hpDamage;
      if (e.killed) s += ' → 击毁';
      return s;
    });
  }
  function _applyMissileDeflection(state, attacker, target, weapon, result, opts) {
    result.deflected = true;
    var entries = _applySplashArea(state, attacker, target, weapon, result, opts);
    var targetEntry = null;
    for (var i = 0; i < entries.length; i++) if (entries[i].uid === target.uid) { targetEntry = entries[i]; break; }
    if (targetEntry) {
      result.damage = targetEntry.damage; result.shieldDamage = targetEntry.shieldDamage; result.hpDamage = targetEntry.hpDamage; result.killed = targetEntry.killed;
    } else {
      result.damage = 0; result.shieldDamage = 0; result.hpDamage = 0; result.killed = false;
    }
    var txt = (result.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」命中 ' + target.name +
      '（' + result.hitChance + '%，掷 ' + result.roll + '）：刀劈导弹！直击伤害被劈开，仅受范围伤害（' + result.splash + '，半径' + result.splashRadius +
      (result.splashAirOnly ? '，空中溅射' : '') + '，重叠每多一格 +' + Math.round(result.splashOverlapBonus * 100) + '%）';
    if (entries.length) txt += '：' + _splashParts(entries).join('；');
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
      if (lc.side !== target.side || lc.hp <= 0) continue;
      // v0.42：共享盾容时池是自身护盾；旧内容仍用独立 wideShield。
      if (lc.wideShieldShared) { if (!(lc.shield > 0)) continue; }
      else if (!(lc.wideShieldMax > 0) || !(lc.wideShield > 0)) continue;
      var r = lc.wideShieldRadius || 0;
      if (r <= 0) continue;
      if (_unitMinDistance(target, lc) <= r && _unitMinDistance(attacker, lc) > r) return { lc: lc };
    }
    return null;
  }
  // v0.69：一次攻击的“直击段数”——导弹/激光/天使歼击炮不拆段（shots>1 只用于命中掷骰）；普通多段 = shots。
  function _directSegments(weapon, shots) {
    var n = Math.max(1, Math.floor(shots != null ? shots : ((weapon && weapon.shots) || 1)));
    if (n > 1 && weapon && !weapon.missile && !weapon.laser && !weapon.angelKiller) return n;
    return 1;
  }
  // v0.69：预览用——目标本人吃到的范围伤（与 _applySplashArea 对目标本人的公式一致；不计护盾/甲）。
  function _targetSplashAmount(state, weapon, target) {
    if (!weapon || !target || !(isNum(weapon.splash) && weapon.splash > 0)) return 0;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var overlaps = _splashOverlapCells(target, target.x, target.y, sr);
    if (!(overlaps > 0)) return 0;
    var amount = Math.max(1, Math.round(weapon.splash * (1 + _splashOverlapBonus(state) * Math.max(0, overlaps - 1))));
    if (weapon.bonusVsInfantry && target.infantry) amount = Math.max(1, Math.round(amount * Math.max(1, Number(weapon.bonusVsInfantry))));
    return amount;
  }
  // v0.69：预览总伤/一炮击毁口径——普通多段 = 每段×发数（旧口径不变）；
  // 导弹/激光/天使歼击炮且 shots>1 = 一次直击（步兵逐发 cap）+ 目标本人一次范围伤（旧内容 shots=1 仍走旧口径）。
  function _previewTotalDamage(state, weapon, target, perShot) {
    var shots = Math.max(1, Math.floor((weapon && weapon.shots) || 1));
    var per = isNum(perShot) ? perShot : (isNum(weapon && weapon.damage) ? weapon.damage : 0);
    var limited = shots > 1 && !!(weapon && (weapon.missile || weapon.laser || weapon.angelKiller));
    if (!limited) return { total: per * shots, splash: 0, limited: false };
    var direct = per;
    if (target && target.infantry) {
      var cap = target.infantryDamageCap != null ? target.infantryDamageCap : 12;
      if (cap > 0) direct = Math.min(direct, cap);
    }
    var splash = _targetSplashAmount(state, weapon, target);
    return { total: direct + splash, splash: splash, limited: true };
  }
  // ================================================================ v0.70 范围伤害 v2：纯函数（UI/引擎/测试共用）
  // evalSplashDecay(expr,x)：百分数表达式求值（30%、25%*x、20%+10%*x、10%*x^2；支持括号/^/负号；非法返回 null，不抛异常）
  function evalSplashDecay(expr, x) {
    if (expr == null) return null;
    var src = String(expr).replace(/%/g, ' ').trim();
    if (!src) return null;
    var xv = Number(x);
    if (!isFinite(xv)) return null;
    var pos = 0;
    function skipWs() { while (pos < src.length && /\s/.test(src[pos])) pos++; }
    function parseNumber() {
      skipWs();
      var m = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/.exec(src.slice(pos));
      if (!m) return NaN;
      pos += m[0].length;
      return Number(m[0]);
    }
    function parsePrimary() {
      skipWs();
      if (src[pos] === '(') {
        pos++;
        var v = parseExpr();
        skipWs();
        if (src[pos] !== ')') throw new Error('paren');
        pos++;
        return v;
      }
      if (src[pos] === 'x' || src[pos] === 'X') { pos++; return xv; }
      return parseNumber();
    }
    function parseUnary() {
      skipWs();
      if (src[pos] === '+') { pos++; return parseUnary(); }
      if (src[pos] === '-') { pos++; return -parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      var base = parsePrimary();
      skipWs();
      if (src[pos] === '^') { pos++; return Math.pow(base, parseUnary()); }
      return base;
    }
    function parseTerm() {
      var v = parseUnary();
      skipWs();
      while (src[pos] === '*' || src[pos] === '/') {
        var op = src[pos++];
        var r = parseUnary();
        v = op === '*' ? v * r : v / r;
        skipWs();
      }
      return v;
    }
    function parseExpr() {
      var v = parseTerm();
      skipWs();
      while (src[pos] === '+' || src[pos] === '-') {
        var op = src[pos++];
        var r = parseTerm();
        v = op === '+' ? v + r : v - r;
        skipWs();
      }
      return v;
    }
    try {
      var val = parseExpr();
      skipWs();
      if (pos !== src.length) return null;
      if (!isFinite(val)) return null;
      return val;
    } catch (e) { return null; }
  }
  // 由百分数表达式按半径 r=1..R 计算各半径伤害：P[r]=max(0, floor(D - r*(c/100)*D + 1e-6))
  function _splashValuesFromDecay(expr, radius, direct) {
    var D = Number(direct); var R = Math.max(0, Math.floor(Number(radius) || 0));
    if (!(D > 0) || !(R > 0)) return null;
    var out = [];
    for (var r = 1; r <= R; r++) {
      var c = evalSplashDecay(expr, r);
      if (c == null) return null;
      var raw = D - r * (c / 100) * D;
      out.push(Math.max(0, Math.floor(raw + 1e-6)));
    }
    return out;
  }
  // 内部：读取规则里的默认系数（空串/缺失=没有）；v2 开关为 rules.splashDecayDefault != null
  function _splashIsV2(rules) { return !!(rules && rules.splashDecayDefault != null); }
  // weaponSplashProfile(weapon,rules) → {enabled,radius,direct,values,mode:'v2'|'legacy'}
  // legacy（旧内容无 rules.splashDecayDefault）：splash 平铺、splashRadius||1；v2：splashByRadius 优先；否则 splashDecay||rules.splashDecayDefault 从 damage 推导。
  function weaponSplashProfile(weapon, rules) {
    if (!weapon || typeof weapon !== 'object') return { enabled: false, radius: 0, direct: 0, values: [], mode: _splashIsV2(rules) ? 'v2' : 'legacy' };
    var v2 = _splashIsV2(rules);
    var direct = isNum(weapon.damage) ? weapon.damage : 0;
    var srRaw = weapon.splashRadius;
    var sr = (srRaw != null && isFinite(Number(srRaw))) ? Math.max(0, Math.floor(Number(srRaw))) : null;
    var arr = Array.isArray(weapon.splashByRadius) ? weapon.splashByRadius : null;
    var hasDecay = weapon.splashDecay != null && String(weapon.splashDecay).trim() !== '';
    var splash = (isNum(weapon.splash) && weapon.splash > 0) ? weapon.splash : 0;
    var radius = 0;
    if (sr === 0) radius = 0;
    else if (sr != null && sr > 0) radius = sr;
    else if (arr && arr.length > 0) radius = arr.length;
    else if (splash > 0 || hasDecay) radius = 1;
    if (sr === 0 || radius <= 0) return { enabled: false, radius: 0, direct: direct, values: [], mode: v2 ? 'v2' : 'legacy' };
    if (!v2) {
      if (!(splash > 0)) return { enabled: false, radius: 0, direct: direct, values: [], mode: 'legacy' };
      var lv = [];
      for (var li = 0; li < radius; li++) lv.push(splash);
      return { enabled: true, radius: radius, direct: direct, values: lv, mode: 'legacy' };
    }
    var signal = (arr && arr.length > 0) || hasDecay || splash > 0 || (sr != null && sr > 0);
    if (!signal) return { enabled: false, radius: 0, direct: direct, values: [], mode: 'v2' };
    var values = null;
    if (arr && arr.length > 0) {
      values = [];
      for (var ai = 0; ai < radius; ai++) {
        var av = Number(arr[ai]);
        values.push(isFinite(av) && av > 0 ? av : 0);
      }
    } else {
      var expr = hasDecay ? weapon.splashDecay : (rules && rules.splashDecayDefault != null ? rules.splashDecayDefault : null);
      values = _splashValuesFromDecay(expr, radius, direct);
      if (values == null) {
        // 非法系数表达式：退回旧 splash 平铺（不抛异常；正常内容由校验器/编辑器保证表达式合法）
        values = [];
        for (var fi = 0; fi < radius; fi++) values.push(splash > 0 ? splash : 0);
      }
    }
    if (!values || !values.length) return { enabled: false, radius: 0, direct: direct, values: [], mode: 'v2' };
    return { enabled: true, radius: radius, direct: direct, values: values, mode: 'v2' };
  }
  function _fmtSplashNum(n) {
    if (!isFinite(n)) return '0';
    if (Math.abs(n) < 1e-9) return '0';
    var s = n.toFixed(10);
    s = s.replace(/\.?0+$/, '');
    if (s === '' || s === '-0') s = '0';
    return s;
  }
  // 多项式拟合（最小二乘，0/1/2 次）；ps[r-1]=p_r；返回系数或 null
  function _splashPolyFit(ps, deg) {
    var n = ps.length, m = deg + 1;
    if (n < m) return null;
    var A = [], B = [];
    for (var i = 0; i < m; i++) { A.push([]); B.push(0); }
    for (var r = 1; r <= n; r++) {
      var x = r, p = ps[r - 1];
      for (var i2 = 0; i2 < m; i2++) {
        B[i2] += p * Math.pow(x, i2);
        for (var j = 0; j < m; j++) A[i2][j] = (A[i2][j] || 0) + Math.pow(x, i2 + j);
      }
    }
    // 高斯消元
    for (var col = 0; col < m; col++) {
      var piv = col;
      for (var r2 = col + 1; r2 < m; r2++) if (Math.abs(A[r2][col]) > Math.abs(A[piv][col])) piv = r2;
      if (Math.abs(A[piv][col]) < 1e-12) return null;
      if (piv !== col) { var ta = A[piv]; A[piv] = A[col]; A[col] = ta; var tb = B[piv]; B[piv] = B[col]; B[col] = tb; }
      for (var r3 = 0; r3 < m; r3++) {
        if (r3 === col) continue;
        var f = A[r3][col] / A[col][col];
        if (!f) continue;
        for (var c2 = col; c2 < m; c2++) A[r3][c2] -= f * A[col][c2];
        B[r3] -= f * B[col];
      }
    }
    var coeffs = [];
    for (var k = 0; k < m; k++) coeffs.push(B[k] / A[k][k]);
    return coeffs;
  }
  function _splashExprFromCoeffs(coeffs) {
    var parts = [];
    for (var i = 0; i < coeffs.length; i++) {
      var c = coeffs[i];
      if (Math.abs(c) < 1e-9) continue;
      var mag = _fmtSplashNum(Math.abs(c));
      var term = (i === 0) ? (mag + '%') : (mag + '%*x' + (i > 1 ? '^' + i : ''));
      if (!parts.length) parts.push((c < 0 ? '-' : '') + term);
      else parts.push((c < 0 ? '-' : '+') + term);
    }
    return parts.length ? parts.join('') : '0%';
  }
  // fitSplashDecay(values,direct)：p_r=((D-v_r)/(r*D))*100 拟合 0/1/2 次多项式（优先最低次）；回验可复现。
  function fitSplashDecay(values, direct) {
    var D = Number(direct);
    if (!(D > 0) || !Array.isArray(values) || !values.length) return { ok: false, expr: null };
    var ps = [];
    for (var r = 1; r <= values.length; r++) {
      var v = Number(values[r - 1]);
      if (!isFinite(v)) return { ok: false, expr: null };
      ps.push(((D - v) / (r * D)) * 100);
    }
    for (var deg = 0; deg <= 2; deg++) {
      if (ps.length < deg + 1) break;
      var coeffs = _splashPolyFit(ps, deg);
      if (!coeffs) continue;
      // 残差检查（p 空间）
      var okP = true;
      for (var ri = 0; ri < ps.length; ri++) {
        var px = 0; for (var ci = 0; ci < coeffs.length; ci++) px += coeffs[ci] * Math.pow(ri + 1, ci);
        if (Math.abs(px - ps[ri]) > 1e-5) { okP = false; break; }
      }
      if (!okP) continue;
      var expr = _splashExprFromCoeffs(coeffs);
      var back = _splashValuesFromDecay(expr, values.length, D);
      if (!back) continue;
      var okV = true;
      for (var vi = 0; vi < values.length; vi++) {
        if (Math.abs(Number(back[vi]) - Number(values[vi])) > 1e-6) { okV = false; break; }
      }
      if (okV) return { ok: true, expr: expr };
    }
    return { ok: false, expr: null };
  }
  // v0.70：单位占格压到的“溅射格”（不含中心格）→ 每命中一次的伤害（各格 P[r] 之和 × bonusVsInfantry）
  function _splashV2CellInfo(profile, u, tx, ty, weapon) {
    var info = { overlap: 0, cellDamage: 0 };
    if (!profile || !profile.enabled || !u || !u.hp || u.hp <= 0) return info;
    var cells = _unitCells(u);
    var sum = 0, n = 0;
    for (var i = 0; i < cells.length; i++) {
      var r = hexDistance(cells[i].x, cells[i].y, tx, ty);
      if (r >= 1 && r <= profile.radius && profile.values[r - 1] > 0) { n++; sum += profile.values[r - 1]; }
    }
    if (n > 0 && weapon && weapon.bonusVsInfantry && u.infantry) sum = Math.max(1, Math.round(sum * Math.max(1, Number(weapon.bonusVsInfantry))));
    info.overlap = n;
    info.cellDamage = n > 0 ? Math.max(1, Math.round(sum)) : 0;
    return info;
  }
  // v0.70：广域护盾“范围额外削盾”（每发一次；基数为半径1伤害 P[1]，沿用旧 splashOverlapBonus；按陆巡汇总 times）
  function _applyV2WideShieldArea(state, attacker, target, profile, result, airSplash, map) {
    if (!profile || !profile.enabled || airSplash) return;
    var p1 = profile.values && profile.values.length ? profile.values[0] : 0;
    if (!(p1 > 0)) return;
    var arena = state.arenas[target.arenaId];
    if (!arena) return;
    var sr = profile.radius || 1;
    var bonus = _splashOverlapBonus(state);
    (arena.units || []).slice().forEach(function (lc) {
      if (lc.hp <= 0 || !lc.wideShieldShared || !(lc.wideShieldRadius > 0)) return;
      var pool = lc.shield || 0;
      if (!(pool > 0)) return;
      var n = _wideShieldAreaOverlap(lc, arena, target.x, target.y, sr);
      if (!(n > 0)) return;
      var factor = 1 + bonus * n;
      var amount = Math.max(1, Math.round(p1 * factor));
      var absorbed = Math.min(pool, amount);
      lc.shield = Math.max(0, pool - amount);
      var rec = map[lc.uid];
      if (!rec) {
        rec = map[lc.uid] = { lcUid: lc.uid, lcName: lc.name, overlap: n, factor: Math.round(factor * 100) / 100, damage: 0, absorbed: 0, left: lc.shield, max: lc.maxShield, times: 0 };
      }
      rec.overlap = n; rec.factor = Math.round(factor * 100) / 100;
      rec.damage += amount; rec.absorbed += absorbed; rec.left = lc.shield; rec.max = lc.maxShield; rec.times += 1;
    });
  }
  function _v2RollsText(arr) {
    return (arr || []).map(function (x) { return x == null ? '—' : String(x); }).join('/');
  }
  // v0.70 范围伤害 v2 攻击结算（仅 rules.splashDecayDefault != null 且该武器 profile.enabled 时走这里；旧内容/无范围武器仍走旧 _applyAttack）
  function _applyAttackSplashV2(state, attacker, target, weaponIndex, opts, weapon, profile) {
    opts = opts || {};
    var shots = Math.max(1, Math.floor(weapon.shots || 1));
    var chance = _calcHitChance(state, attacker, target, weapon, opts);
    var rolls = []; for (var z = 0; z < shots; z++) rolls.push(null);
    var hits = 0, directHits = 0;
    var stackedInf = _coLocatedEnemyInfantry(state, target);
    var result = {
      ok: true, attackerUid: attacker.uid, targetUid: target.uid, weaponIndex: weaponIndex,
      hitChance: chance, roll: 0, rolls: rolls, shots: shots, hits: 0, hit: false, damage: 0, shieldDamage: 0, hpDamage: 0,
      killed: false, suppressionAdded: 0, overwatch: !!opts.overwatch, crossfirePenalty: _crossfirePenalty(state, attacker, target),
      selfHit: false, friendlyFire: false, collateral: false,
      steadyAimBonus: (attacker.steadyAim && !attacker.moved) ? attacker.steadyAim : 0,
      closeRangeAccuracyBonus: _closeRangeAccuracyBonus(state, attacker, target, weapon),
      angelBaneReduced: false, angelBaneBonus: 0, angelHuntApPenalty: 0,
      shieldPierce: 0, adjacentRangedPenalty: _adjacentRangedPenalty(state, attacker, target, weapon),
      areaHit: false, splashKills: 0, directHits: 0, deflected: false,
      splash: profile.values.length ? profile.values[0] : 0, splashRadius: profile.radius,
      splashProfile: { enabled: true, radius: profile.radius, values: profile.values.slice() },
      splashAirOnly: !!((opts && opts.airHit) || target.domain === 'air' || target.domain === 'space'),
      splashOverlapBonus: _splashOverlapBonus(state), splashTargets: [], wideShieldArea: [],
      overdraw: false, overdrawCount: 0, overdrawCost: 0, overdrawAny: false, overdrawTargets: []
    };
    if (weapon.cooldown) attacker.weaponCooldown[weaponIndex] = state.round + weapon.cooldown;
    // v0.12 同格自伤（整次攻击只判一次；自伤量沿用旧式：导弹巢仍 10；触发即返回、不结算范围）
    if (stackedInf && attacker.uid === stackedInf.uid) {
      var selfRoll = Math.floor(rand(state) * 100) + 1;
      if (selfRoll <= 25) {
        var sfDmg = Math.max(1, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * _directSegments(weapon, shots) * 0.5));
        var sd = _damageUnit(state, attacker, sfDmg, attacker.side, { psychic: _isPsychicAttack(attacker, weapon) });
        _addOverdrawResult(result, attacker.uid, attacker.name, sd, true);
        result.selfHit = true; result.hit = false; result.selfRoll = selfRoll; result.damage = sd.damage;
        result.shieldDamage = sd.shieldDamage; result.hpDamage = sd.hpDamage; result.selfKilled = sd.killed;
        _log(state, (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 在同格近战中用「' + weapon.name + '」攻击 ' + target.name + '：**误伤自己**（自伤判定 ' + selfRoll + '≤25），自身承受 ' + sfDmg + ' 伤害' + (sd.killed ? ' → 被击毁' : '（HP ' + attacker.hp + '/' + attacker.maxHp + '）'), { type: 'attack', side: attacker.side });
        return result;
      }
    }
    var atkDir = directionBetween(attacker.x, attacker.y, target.x, target.y);
    if (!target.attackDirs) target.attackDirs = [];
    target.attackDirs.push(atkDir);
    result.attackDir = atkDir;
    // 40% 转移（整次一次；6发共用同一中心目标）；范围仍以最初目标锚点为中心
    var centerTarget = target;
    if (stackedInf && attacker.uid !== stackedInf.uid && (weapon.range || 1) > 1) {
      var ffRoll = Math.floor(rand(state) * 100) + 1;
      if (ffRoll <= 40) {
        result.friendlyFire = attacker.side === stackedInf.side;
        result.collateral = !result.friendlyFire;
        result.ffRoll = ffRoll; result.hitTargetUid = stackedInf.uid;
        centerTarget = stackedInf;
      }
    }
    var anchorX = target.x, anchorY = target.y;
    var airSplash = result.splashAirOnly;
    var arena = state.arenas[target.arenaId];
    // 中心直击的一次性修正（与旧直击口径一致）
    var dmg = isNum(weapon.damage) ? weapon.damage : 0;
    if (weapon.laser) {
      var lr = _laserResistOf(state, centerTarget);
      if (lr > 0) { dmg = Math.round(dmg * (1 - lr)); result.laserResist = lr; }
    }
    if (weapon.angelBane) {
      if (centerTarget.templateId === 'apex_vanguard') result.angelBaneBonus = weapon.angelBane.accuracyBonus || 0;
      else {
        var bm = isNum(weapon.angelBane.nonAngelMult) ? weapon.angelBane.nonAngelMult : 1;
        if (bm < 1) { dmg = Math.max(1, roundInt(dmg * bm)); result.angelBaneReduced = true; }
      }
    }
    if (attacker.infantry) {
      var powF = attacker.maxHp ? (0.5 + 0.5 * attacker.hp / attacker.maxHp) : 1;
      dmg = Math.max(1, Math.round(dmg * powF));
      result.infantryFirepower = Math.round(powF * 100) / 100;
    }
    if (weapon.bonusVsInfantry && centerTarget.infantry) {
      var bvi = Math.max(1, Number(weapon.bonusVsInfantry));
      dmg = Math.max(1, roundInt(dmg * bvi));
      result.bonusVsInfantry = bvi;
    }
    var infCap = centerTarget.infantry ? (centerTarget.infantryDamageCap != null ? centerTarget.infantryDamageCap : 12) : 0;
    if (infCap) result.infantryCap = infCap;
    var dmgOpts = { ignoreShield: !!(weapon.ignoreShieldVsShip && centerTarget.ship), shieldPierce: weapon.shieldPierce != null ? Math.max(0, Math.min(1, Number(weapon.shieldPierce) || 0)) : 0, psychic: _isPsychicAttack(attacker, weapon) };
    if (weapon.shieldPierce != null && Number(weapon.shieldPierce) > 0) result.shieldPierce = Math.max(0, Math.min(1, Number(weapon.shieldPierce)));
    var direct = { damage: 0, shieldDamage: 0, hpDamage: 0, killed: false, overdraw: false, overdrawCount: 0 };
    var deflected = !!(weapon.missile && centerTarget && centerTarget.deflectMissiles);
    var directOnce = (weapon.laser || weapon.angelKiller) && shots > 1;
    var directDone = false;
    var wideAny = false, wideShared = false, wideAbsorb = 0, wideShots = 0, wideLeft = 0, wideLc = null;
    var wideAreaMap = {};
    var splashMap = {}; var splashOrder = [];
    var infoCache = {};
    var areaHit = false, splashKills = 0;
    for (var si = 0; si < shots; si++) {
      var centerAlive = !!(centerTarget && centerTarget.hp > 0);
      if (centerAlive) {
        var wide = _wideShieldFor(state, attacker, target, weapon);
        if (wide) {
          // 广域护盾：该发不掷中心骰、整发 damage 全吞（不溢出、不计 hits、不触发压制）；护盾空后后续发正常
          var wFull = Math.max(0, Math.round(isNum(weapon.damage) ? weapon.damage : 0));
          var wPool = wide.lc.wideShieldShared ? (wide.lc.shield || 0) : wide.lc.wideShield;
          var wAbs = Math.min(wPool, wFull);
          if (wide.lc.wideShieldShared) wide.lc.shield = Math.max(0, wPool - wFull);
          else wide.lc.wideShield = Math.max(0, wPool - wFull);
          wideAny = true; wideShared = !!wide.lc.wideShieldShared; wideLc = wide.lc; wideAbsorb += wAbs; wideShots += 1;
          wideLeft = wide.lc.wideShieldShared ? wide.lc.shield : wide.lc.wideShield;
        } else {
          var rr = Math.floor(rand(state) * 100) + 1;
          rolls[si] = rr;
          if (rr <= chance) {
            hits += 1;
            if (deflected) {
              // 刀劈：中心骰照掷/计 hits，但直击全 0；范围照常；不触发压制
            } else if (!(directOnce && directDone)) {
              if (weapon.angelKiller && centerTarget.orbitalReaction) {
                var ak = _damageAngelKiller(state, centerTarget, dmg, attacker.side);
                direct.damage += ak.damage; direct.shieldDamage += ak.shieldDamage; direct.hpDamage += ak.hpDamage; direct.killed = direct.killed || ak.killed;
                if (ak.overdraw) { direct.overdraw = true; direct.overdrawCount += 1; }
                _addOverdrawResult(result, centerTarget.uid, centerTarget.name, ak, true);
                result.overload = !!ak.overload; result.overloadBody = ak.overloadBody || 0;
              } else {
                var singleDmg = infCap ? Math.min(dmg, infCap) : dmg;
                var one = _damageUnit(state, centerTarget, singleDmg, attacker.side, dmgOpts);
                direct.damage += one.damage; direct.shieldDamage += one.shieldDamage; direct.hpDamage += one.hpDamage; direct.killed = direct.killed || one.killed;
                if (one.overdraw) { direct.overdraw = true; direct.overdrawCount += 1; }
                _addOverdrawResult(result, centerTarget.uid, centerTarget.name, one, true);
              }
              directHits += 1; directDone = true;
            }
          }
        }
      }
      // 每发范围（中心未中/目标已死也结算；只选当时存活单位；中心格不溅射）
      _applyV2WideShieldArea(state, attacker, target, profile, result, airSplash, wideAreaMap);
      if (arena && profile.enabled) {
        (arena.units || []).slice().forEach(function (u) {
          if (!u || u.hp <= 0) return;
          if (airSplash && u.uid !== centerTarget.uid && u.domain === 'ground') return;
          var info = infoCache[u.uid];
          if (!info) { info = infoCache[u.uid] = _splashV2CellInfo(profile, u, anchorX, anchorY, weapon); }
          if (!(info.overlap > 0) || !(info.cellDamage > 0)) return;
          var rec = splashMap[u.uid];
          if (!rec) {
            rec = splashMap[u.uid] = {
              uid: u.uid, name: u.name, isTarget: u.uid === centerTarget.uid,
              overlap: info.overlap, cellDamage: info.cellDamage,
              chance: _calcHitChance(state, attacker, u, weapon, opts),
              rolls: (function () { var a = []; for (var zi = 0; zi < shots; zi++) a.push(null); return a; })(),
              hits: 0, damage: 0, shieldDamage: 0, hpDamage: 0, killed: false, overdraw: false, overdrawCount: 0
            };
            splashOrder.push(rec);
          }
          var r2 = Math.floor(rand(state) * 100) + 1;
          rec.rolls[si] = r2;
          if (r2 <= rec.chance) {
            rec.hits += 1; areaHit = true;
            var sd2 = _damageUnit(state, u, rec.cellDamage, attacker.side, { psychic: _isPsychicAttack(attacker, weapon) });
            rec.damage += sd2.damage; rec.shieldDamage += sd2.shieldDamage; rec.hpDamage += sd2.hpDamage;
            if (sd2.overdraw) { rec.overdraw = true; rec.overdrawCount += 1; }
            _addOverdrawResult(result, u.uid, u.name, sd2, u.uid === centerTarget.uid);
            if (sd2.killed) { rec.killed = true; splashKills += 1; }
          }
        });
      }
    }
    result.rolls = rolls;
    result.hits = hits; result.hit = hits > 0 || wideShots > 0; result.directHits = directHits; result.deflected = deflected;
    result.roll = rolls.find(function (x) { return x != null; }) || 0;
    result.direct = direct; result.areaHit = areaHit; result.splashKills = splashKills;
    result.splashTargets = splashOrder;
    result.wideShieldArea = Object.keys(wideAreaMap).map(function (k) { return wideAreaMap[k]; });
    if (wideAny) {
      result.wideShield = true; result.wideShieldShared = wideShared; result.wideShieldAbsorb = wideAbsorb;
      result.wideShieldLeft = wideLc ? (wideShared ? (wideLc.shield || 0) : (wideLc.wideShield || 0)) : wideLeft;
      result.wideShieldShots = wideShots; result.wideShieldAbsorbedShots = wideShots;
    }
    // 结果合计（主目标：直击 + 主目标自己的溅射；其他单位见 splashTargets）
    var targetRec = null;
    for (var ti = 0; ti < splashOrder.length; ti++) if (splashOrder[ti].uid === centerTarget.uid) { targetRec = splashOrder[ti]; break; }
    result.damage = direct.damage + (targetRec ? targetRec.damage : 0);
    result.shieldDamage = direct.shieldDamage + (targetRec ? targetRec.shieldDamage : 0);
    result.hpDamage = direct.hpDamage + (targetRec ? targetRec.hpDamage : 0);
    result.killed = direct.killed || !!(targetRec && targetRec.killed);
    // 旧“直击后效果”：中心至少真正直击一次才触发（刀劈/广域全吞不触发）；整次只一次
    result.direct = { damage: direct.damage, shieldDamage: direct.shieldDamage, hpDamage: direct.hpDamage, killed: direct.killed, overdraw: !!direct.overdraw, overdrawCount: direct.overdrawCount || 0 };
    if (directHits > 0 && centerTarget && centerTarget.hp > 0) {
      if (weapon.angelBane && (weapon.angelBane.apPenalty || 0) > 0 && centerTarget.templateId === 'apex_vanguard') {
        var huntWant = Math.max(0, Math.floor(weapon.angelBane.apPenalty || 0));
        var huntRoom = Math.max(0, 2 - (centerTarget.angelHuntPenalty || 0));
        var huntAdd = Math.min(huntWant, huntRoom);
        if (huntAdd > 0) { centerTarget.angelHuntPenalty = (centerTarget.angelHuntPenalty || 0) + huntAdd; result.angelHuntApPenalty = huntAdd; }
      }
    }
    var supAdded = 0;
    if (directHits > 0 && state.rules.suppressionEnabled) {
      var sw = weapon.suppression != null ? weapon.suppression : 1;
      supAdded = Math.max(0, sw - (centerTarget.suppressionResist || 0));
      var cfSupp = (state.rules.crossfireSuppression === false) ? 0 : Math.round((result.crossfirePenalty || 0) / _crossfireStep(state));
      if (cfSupp > 0) {
        cfSupp += Math.max(0, state.rules.crossfireSuppressionBonus != null ? state.rules.crossfireSuppressionBonus : 0);
        supAdded += cfSupp; result.crossfireSupp = cfSupp;
      }
      if (supAdded > 0) centerTarget.suppression = Math.min(SUPPRESSION_CAP, (centerTarget.suppression || 0) + supAdded);
    }
    result.suppressionAdded = supAdded;
    result.knockback = (directHits > 0) ? _applyKnockback(state, attacker, centerTarget, weapon, result) : null;
    // 日志（一行概括：中心每发掷骰/命中、直击、广域护盾、每个受影响单位的范围掷骰/命中/每格与合计）
    var ffPrefix = result.friendlyFire ? '【误伤友军】' : (result.collateral ? '【误中同格】' : '');
    var txt = ffPrefix + (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」攻击 ' + centerTarget.name +
      '：中心 ' + shots + ' 发，命中 ' + hits + ' 发（命中 ' + chance + '%，掷 ' + _v2RollsText(rolls) + '）';
    if (deflected) txt += '【刀劈导弹：直击 0】';
    if (wideAny) txt += '【广域护盾】' + (wideLc ? wideLc.name : '陆行巡洋舰') + ' 全吞直击 ' + wideShots + ' 发，共 ' + wideAbsorb + '（不计规避/护甲；' + (wideShared ? '与自身护盾共用；' : '') + '护盾剩 ' + wideLeft + '）';
    if (result.wideShieldArea && result.wideShieldArea.length) {
      txt += '；范围额外削盾：' + result.wideShieldArea.map(function (a) { return a.lcName + ' ' + a.times + ' 次共 ' + a.damage + '（吸 ' + a.absorbed + '，剩 ' + a.left + '/' + a.max + '）'; }).join('、');
    }
    if (direct.damage > 0 || direct.shieldDamage > 0 || direct.hpDamage > 0 || direct.killed) {
      txt += '；直击合计：' + (direct.shieldDamage > 0 ? '护盾-' + direct.shieldDamage + ' ' : '') + (direct.hpDamage > 0 ? 'HP-' + direct.hpDamage + ' ' : '') + (direct.killed ? '→击毁 ' : '');
    } else if (hits > 0) {
      txt += '；直击合计：0';
    }
    txt += '；范围（半径' + profile.radius + '，每格 ' + profile.values.join('/') + '；中心格不溅射；每发独立、每单位各自掷，中心未中/目标已死仍结算）';
    if (splashOrder.length) {
      txt += '：' + splashOrder.map(function (e) {
        return e.name + '：压 ' + e.overlap + ' 格，每命中合计 ' + e.cellDamage + '（各格 P 之和，不乘格数）× 命中 ' + e.hits + '/' + shots + '（' + e.chance + '%，掷 ' + _v2RollsText(e.rolls) + '）' +
          (e.damage || e.shieldDamage || e.hpDamage ? ' → 护盾-' + e.shieldDamage + ' HP-' + e.hpDamage : '') + (e.killed ? ' 击毁' : '') + (e.overdraw ? '【透支×' + (e.overdrawCount || 1) + '】' : '');
      }).join('；');
    } else {
      txt += '：无单位压到溅射格';
    }
    if (weapon.angelBane && result.angelBaneReduced) txt += '【圣裁：非天使目标伤害×' + ((weapon.angelBane && weapon.angelBane.nonAngelMult != null) ? weapon.angelBane.nonAngelMult : 0.25) + '】';
    if (result.angelHuntApPenalty > 0) txt += '【圣印：' + centerTarget.name + ' 下次激活 AP-' + result.angelHuntApPenalty + '（累计 -' + (centerTarget.angelHuntPenalty || result.angelHuntApPenalty) + '）】';
    if (result.overload) txt += '【护盾过载】';
    if (result.overdraw) txt += '【透支灵能' + ((result.overdrawCount || 0) > 1 ? '×' + result.overdrawCount : '') + '：下次AP-' + (2 * (result.overdrawCount || 1)) + '，闪避减半1回合】';
    if (result.overdrawAny && !result.overdraw) txt += '【范围中有单位透支】';
    if (supAdded > 0) txt += ' 压制+' + supAdded;
    if (result.knockback) {
      if (result.knockback.moved > 0) txt += '【击退：' + centerTarget.name + ' 被推至 (' + centerTarget.x + ',' + centerTarget.y + ')，' + result.knockback.moved + ' 格】';
      else if (result.knockback.immune) txt += '【击退：' + centerTarget.name + ' 免疫击退】';
      else txt += '【击退：' + centerTarget.name + ' 前方受阻，未能移动】';
    }
    // 界面显示用的短日志：只留掷骰与毁伤；完整机制说明仍保留在 txt 里（测试/调试用）。
    var compactTxt = ffPrefix + (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」攻击 ' + centerTarget.name +
      '：命中 ' + hits + '/' + shots + '（' + chance + '%，掷 ' + _v2RollsText(rolls) + '）';
    if (deflected) compactTxt += '【刀劈】';
    if (wideAny) compactTxt += '【广域护盾】';
    if (direct.shieldDamage > 0 || direct.hpDamage > 0 || direct.killed) {
      compactTxt += ' → ' + (direct.shieldDamage > 0 ? '护盾-' + direct.shieldDamage + ' ' : '') + (direct.hpDamage > 0 ? 'HP-' + direct.hpDamage : '') + (direct.killed ? ' 击毁' : '');
    } else if (hits > 0) compactTxt += ' → 无伤';
    if (splashOrder.length) {
      compactTxt += '；溅射：' + splashOrder.map(function (e) {
        var s = e.name + ' 掷 ' + _v2RollsText(e.rolls) + (e.hits > 0 ? ' 命中' : ' 未中');
        if (e.shieldDamage > 0 || e.hpDamage > 0 || e.killed) {
          s += ' → ' + (e.shieldDamage > 0 ? '护盾-' + e.shieldDamage + ' ' : '') + (e.hpDamage > 0 ? 'HP-' + e.hpDamage : '') + (e.killed ? ' 击毁' : '');
        }
        return s;
      }).join('；');
    }
    _log(state, txt, { type: opts.overwatch ? 'overwatch' : 'attack', side: attacker.side, compact: compactTxt });
    _applyRecoil(state, attacker, centerTarget, weapon, result);
    if (weapon.entangle && directHits > 0 && centerTarget && centerTarget.hp > 0 && attacker.hp > 0 && centerTarget.side !== attacker.side) {
      if (!centerTarget.entangledBy) centerTarget.entangledBy = [];
      if (centerTarget.entangledBy.indexOf(attacker.uid) < 0) centerTarget.entangledBy.push(attacker.uid);
      result.entangled = true;
      _log(state, '【纠缠】' + centerTarget.name + ' 被 ' + attacker.name + ' 缠住（若主动远离 → 高精度警戒射击）', { type: 'ability', side: attacker.side });
    }
    _resolveStrayFire(state, attacker, target, weaponIndex, result, opts); // v0.73：未命中弹的流弹误击
    return result;
  }
  // ================================================================ v0.73 误击（流弹）
  // 只有战舰体积大会被流弹误伤：ship:true 的舰船 + 陆地巡洋舰。
  function _isStrayWarship(u) {
    if (!u || u.hp <= 0) return false;
    return u.ship === true || u.templateId === 'concord_landcruiser';
  }
  // 沿“攻击者→原目标”的延长线，取原目标后方 1~4 格内的格子（按锚点连线延长）。
  function _strayExtensionCells(arena, attacker, target) {
    var n = hexDistance(attacker.x, attacker.y, target.x, target.y);
    if (!(n > 0) || !arena) return [];
    var a = offsetToCube(attacker.x, attacker.y), t = offsetToCube(target.x, target.y);
    var out = [], seen = {};
    for (var k = 1; k <= 4; k++) {
      var f = k / n;
      var q = t.q + (t.q - a.q) * f + 1e-6;
      var r = t.r + (t.r - a.r) * f + 1e-6;
      var s = -q - r;
      var c = cubeRound(q, r, s);
      var o = cubeToOffset(c.q, c.r);
      if (o.x < 0 || o.y < 0 || o.x >= arena.width || o.y >= arena.height) break;
      var key = o.x + ',' + o.y;
      if (seen[key]) continue;
      seen[key] = true;
      out.push({ x: o.x, y: o.y, step: k });
    }
    return out;
  }
  function _strayVictimFor(state, attacker, target, weapon) {
    var arena = state.arenas[attacker.arenaId];
    if (!arena) return null;
    var cells = _strayExtensionCells(arena, attacker, target);
    if (!cells.length) return null;
    var maxR = _effectiveWeaponRange(state, attacker, weapon);
    var minR = weapon.minRange != null ? weapon.minRange : 0;
    for (var ci = 0; ci < cells.length; ci++) {
      var cell = cells[ci];
      for (var ui = 0; ui < (arena.units || []).length; ui++) {
        var u = arena.units[ui];
        if (!u || u.uid === attacker.uid || u.uid === target.uid) continue;
        if (u.hp <= 0 || !_isStrayWarship(u)) continue;
        if (u.arenaId !== attacker.arenaId) continue;
        var uc = _unitCells(u);
        var onCell = false;
        for (var j = 0; j < uc.length; j++) if (uc[j].x === cell.x && uc[j].y === cell.y) { onCell = true; break; }
        if (!onCell) continue;
        var d = _unitMinDistance(attacker, u);
        if (d < minR || d > maxR) continue;
        return u;
      }
    }
    return null;
  }
  function _strayMissedRolls(result) {
    if (!result || !Array.isArray(result.rolls) || !isNum(result.hitChance)) return 0;
    var n = 0;
    for (var i = 0; i < result.rolls.length; i++) {
      var r = result.rolls[i];
      if (r != null && r > result.hitChance) n++;
    }
    return n;
  }
  // 一次攻击结算后：每个未命中弹各掷一次 -10 误击骰；一次攻击只选背后最近一艘战舰。
  function _resolveStrayFire(state, attacker, target, weaponIndex, result, opts) {
    opts = opts || {};
    if (!state || !state.rules || state.rules.strayFire !== true) return null;
    if (!result || !result.ok || result.selfHit) return null;
    var weapon = attacker && attacker.weapons ? attacker.weapons[weaponIndex] : null;
    if (!weapon) return null;
    if (weapon.indirect || weapon.melee === true || Number(weapon.range) <= 1) return null;
    var misses = _strayMissedRolls(result);
    if (!(misses > 0)) return null;
    var victim = _strayVictimFor(state, attacker, target, weapon);
    if (!victim) return null;
    var chance = _calcHitChance(state, attacker, victim, weapon, {
      strayPenalty: 10, ignoreAim: true,
      overwatch: !!opts.overwatch,
      noOverwatchPenalty: !!opts.noOverwatchPenalty,
      accuracyBonus: 0
    });
    var rolls = [], hitCount = 0, dmgSum = 0, shSum = 0, hpSum = 0, killed = false;
    var dmg = isNum(weapon.damage) ? weapon.damage : 0;
    if (weapon.laser) {
      var lr = _laserResistOf(state, victim);
      if (lr > 0) dmg = Math.round(dmg * (1 - lr));
    }
    if (attacker.infantry && attacker.maxHp) {
      var powF = 0.5 + 0.5 * attacker.hp / attacker.maxHp;
      dmg = Math.max(1, Math.round(dmg * powF));
    }
    var dmgOpts = { ignoreShield: !!(weapon.ignoreShieldVsShip && victim.ship), shieldPierce: weapon.shieldPierce != null ? Math.max(0, Math.min(1, Number(weapon.shieldPierce) || 0)) : 0, psychic: _isPsychicAttack(attacker, weapon) };
    var killerSide = otherSide(state, victim.side); // 误伤击沉：由被击沉方的对手拿击沉 VP/击杀统计
    for (var i = 0; i < misses; i++) {
      var rr = Math.floor(rand(state) * 100) + 1;
      rolls.push(rr);
      if (rr <= chance) {
        hitCount++;
        if (victim.hp > 0) {
          var one = _damageUnit(state, victim, dmg, killerSide, dmgOpts);
          dmgSum += one.damage; shSum += one.shieldDamage; hpSum += one.hpDamage;
          if (one.killed) killed = true;
        }
      }
    }
    var ev = {
      targetUid: target.uid, targetName: target.name, targetX: target.x, targetY: target.y,
      victimUid: victim.uid, victimName: victim.name, victimSide: victim.side, victimX: victim.x, victimY: victim.y,
      weaponIndex: weaponIndex, weaponName: weapon.name, misses: misses, hits: hitCount,
      hitChance: chance, rolls: rolls, damage: dmgSum, shieldDamage: shSum, hpDamage: hpSum,
      killed: killed, killerSide: killerSide
    };
    if (killed && victim.shipKillVP) ev.shipKillVP = victim.shipKillVP;
    if (!result.strayFire) result.strayFire = [];
    result.strayFire.push(ev);
    var txt = '【误击】' + attacker.name + ' 的「' + weapon.name + '」未命中 ' + target.name + '，流弹扫到背后的 ' + victim.name +
      '（' + ev.misses + ' 发未中弹各掷误击，误击命中 ' + chance + '%，掷 ' + ev.misses + ' 发：' + (rolls.length ? rolls.join('/') : '-') + '；命中 ' + hitCount + ' 发）';
    if (hitCount > 0) {
      if (dmgSum > 0 || shSum > 0 || hpSum > 0) txt += '：' + (shSum > 0 ? '护盾-' + shSum + ' ' : '') + (hpSum > 0 ? 'HP-' + hpSum + ' ' : '');
      txt += killed ? '→ 击沉' : ('（HP ' + victim.hp + '/' + victim.maxHp + '）');
    } else {
      txt += '：全失';
    }
    if (killed) txt += '；击沉胜利点归' + SIDE_NAMES[killerSide];
    _log(state, txt, { type: 'attack', side: attacker.side });
    return ev;
  }

  function _applyAttack(state, attacker, target, weaponIndex, opts) {
    opts = opts || {};
    var weapon = attacker.weapons[weaponIndex];
    if (attacker.weaponAmmo && attacker.weaponAmmo[weaponIndex] != null) attacker.weaponAmmo[weaponIndex] = Math.max(0, attacker.weaponAmmo[weaponIndex] - 1);
    // v0.70：v2 范围规则（rules.splashDecayDefault 存在）且有范围 → 按格/每发/每单位独立掷骰；旧内容仍走下面旧路径
    if (_splashIsV2(state.rules)) {
      var _spV2 = weaponSplashProfile(weapon, state.rules);
      if (_spV2.enabled && _spV2.mode === 'v2') return _applyAttackSplashV2(state, attacker, target, weaponIndex, opts, weapon, _spV2);
    }
    var chance = _calcHitChance(state, attacker, target, weapon, opts);
    // v0.10 多段：shots>1（导弹/激光/天使歼击炮除外）每段独立掷命中、独立扣护盾/护甲；一段击杀后剩余段不再结算。
    var shots = Math.max(1, Math.floor(weapon.shots || 1));
    var multi = shots > 1 && !weapon.missile && !weapon.laser && !weapon.angelKiller;
    var directSegments = _directSegments(weapon, shots); // v0.69：导弹/激光/天使歼击炮 shots>1 也只 1 段直击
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
      closeRangeAccuracyBonus: _closeRangeAccuracyBonus(state, attacker, target, weapon),
      angelBaneReduced: false, angelBaneBonus: 0, angelHuntApPenalty: 0,
      shieldPierce: 0,
      adjacentRangedPenalty: _adjacentRangedPenalty(state, attacker, target, weapon),
      overdraw: false, overdrawCount: 0, overdrawCost: 0, overdrawAny: false, overdrawTargets: []
    };
    if (weapon.cooldown) attacker.weaponCooldown[weaponIndex] = state.round + weapon.cooldown; // v0.8 发射后下一轮禁射
    // v0.14 广域护盾：范围外远程攻击 → 不掷命中/不计规避护甲，全额扣盾（不溢出；护盾归零后失效）。
    // v0.42：共享盾容时扣的是自身护盾 lc.shield；最后一击仍整次全吞（不溢出到目标）。
    var wide = _wideShieldFor(state, attacker, target, weapon);
    if (wide) {
      var wFull = Math.max(0, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * directSegments));
      var wPool = wide.lc.wideShieldShared ? (wide.lc.shield || 0) : wide.lc.wideShield;
      var wAbs = Math.min(wPool, wFull);
      if (wide.lc.wideShieldShared) wide.lc.shield = Math.max(0, wPool - wFull);
      else wide.lc.wideShield = Math.max(0, wPool - wFull);
      result.wideShield = true; result.wideShieldAbsorb = wAbs; result.wideShieldLeft = wide.lc.wideShieldShared ? wide.lc.shield : wide.lc.wideShield;
      result.wideShieldShared = !!wide.lc.wideShieldShared;
      result.hit = true; result.hitChance = 100; result.roll = 0; result.rolls = []; result.hits = directSegments; result.damage = wFull;
      result.shieldDamage = 0; result.hpDamage = 0; result.killed = false;
      _log(state, '【广域护盾】' + wide.lc.name + ' 吸收 ' + attacker.name + ' 的「' + weapon.name + '」：全额 ' + wFull + '（不计规避/护甲；' + (wide.lc.wideShieldShared ? '与自身护盾共用；' : '') + '护盾剩 ' + (wide.lc.wideShieldShared ? wide.lc.shield + '/' + wide.lc.maxShield : wide.lc.wideShield + '/' + wide.lc.wideShieldMax) + '）', { type: 'attack', side: attacker.side });
      // v0.46：直攻被全吞 ≠ 范围伤害也被吞。共享盾容时，带 splash 的攻击仍结算范围：
      // 护盾额外吃范围伤（N 格→×），范围内单位照常吃范围；直击部分仍整次全吞（目标不吃直击）。
      if (wide.lc.wideShieldShared && weapon.splash != null && weapon.splash > 0) {
        result.direct = { damage: 0, shieldDamage: 0, hpDamage: 0, killed: false };
        var wsEntries = _applySplashArea(state, attacker, target, weapon, result, opts) || [];
        var wsTarget = null;
        for (var wsi = 0; wsi < wsEntries.length; wsi++) if (wsEntries[wsi].uid === target.uid) { wsTarget = wsEntries[wsi]; break; }
        if (wsTarget && wsTarget.killed) result.killed = true;
        result.wideShieldLeft = wide.lc.shield;
      }
      return result;
    }
    // v0.12 同格缠斗：同格步兵攻击合成人 → 25% 自伤（打自己，攻击不命中目标）。
    if (stackedInf && attacker.uid === stackedInf.uid) {
      var selfRoll = Math.floor(rand(state) * 100) + 1;
      if (selfRoll <= 25) {
        var sfDmg = Math.max(1, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * directSegments * 0.5));
        var sd = _damageUnit(state, attacker, sfDmg, attacker.side, { psychic: _isPsychicAttack(attacker, weapon) });
        _addOverdrawResult(result, attacker.uid, attacker.name, sd, true);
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
      _resolveStrayFire(state, attacker, target, weaponIndex, result, opts); // v0.73：未命中弹的流弹误击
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
    // v0.26/v0.57 圣裁：对天使之羽保留命中加成与圣印；nonAngelMult 缺省/为 1 时对非天使不再减伤。
    if (weapon.angelBane) {
      if (target.templateId === 'apex_vanguard') {
        result.angelBaneBonus = weapon.angelBane.accuracyBonus || 0;
      } else {
        var bm = isNum(weapon.angelBane.nonAngelMult) ? weapon.angelBane.nonAngelMult : 1;
        if (bm < 1) {
          dmg = Math.max(1, roundInt(dmg * bm));
          result.angelBaneReduced = true;
        }
      }
    }
    // v0.14：帝国步兵分散——受伤后火力下降（攻方因子 0.5+0.5*hp/maxHp）；非范围攻击单次受伤上限（步兵目标）。
    if (attacker.infantry) {
      var powF = attacker.maxHp ? (0.5 + 0.5 * attacker.hp / attacker.maxHp) : 1;
      dmg = Math.max(1, Math.round(dmg * powF));
      result.infantryFirepower = Math.round(powF * 100) / 100;
    }
    // v0.45：反步兵加成（闪电链等）；对步兵直击 ×bonusVsInfantry。
    if (weapon.bonusVsInfantry && target.infantry) {
      var bvi = Math.max(1, Number(weapon.bonusVsInfantry));
      dmg = Math.max(1, roundInt(dmg * bvi));
      result.bonusVsInfantry = bvi;
    }
    var infCap = target.infantry ? (target.infantryDamageCap != null ? target.infantryDamageCap : 12) : 0;
    if (infCap) result.infantryCap = infCap;
    var dmgOpts = { ignoreShield: !!(weapon.ignoreShieldVsShip && target.ship), shieldPierce: weapon.shieldPierce != null ? Math.max(0, Math.min(1, Number(weapon.shieldPierce) || 0)) : 0, psychic: _isPsychicAttack(attacker, weapon) };
    // v0.53：穿盾只作用于直击的每段伤害（范围伤害仍按普通结算）；记录在结果里便于 UI/日志/审计。
    if (weapon.shieldPierce != null && Number(weapon.shieldPierce) > 0) result.shieldPierce = Math.max(0, Math.min(1, Number(weapon.shieldPierce)));
    var d;
    var directOverdrawCount = 0;
    if (multi) {
      var rawSum = 0, shSum = 0, hpSum = 0, killedAny = false;
      for (var mi = 0; mi < shots; mi++) {
        if (rolls[mi] > chance) continue;
        var shotDmg = dmg;
        // v0.38：多段对步兵逐发封顶（每发 min(伤害, cap)），不再按总累计扣 cap；多枪可超总 cap/灭队。
        // 单发高伤害仍只在单发分支 min(dmg, infCap)；范围伤害（splash）不吃 cap。
        if (infCap) shotDmg = Math.min(shotDmg, infCap);
        if (shotDmg <= 0) break;
        var one = _damageUnit(state, target, shotDmg, attacker.side, dmgOpts);
        rawSum += one.damage; shSum += one.shieldDamage; hpSum += one.hpDamage;
        if (one.overdraw) { directOverdrawCount += 1; _addOverdrawResult(result, target.uid, target.name, one, true); }
        if (one.killed) { killedAny = true; break; }
      }
      d = { damage: rawSum, shieldDamage: shSum, hpDamage: hpSum, killed: killedAny, overdraw: directOverdrawCount > 0, overdrawCount: directOverdrawCount };
      result.damage = d.damage; result.shieldDamage = d.shieldDamage; result.hpDamage = d.hpDamage; result.killed = d.killed;
    } else if (weapon.angelKiller && target.orbitalReaction) {
      // v0.8 天使歼击炮：护盾过载 + 身体伤害 + 天使透支灵能（v0.71 起任意致命伤害均可触发；旧快照仅本路径）。
      var ak = _damageAngelKiller(state, target, dmg, attacker.side);
      d = ak;
      result.damage = ak.damage; result.shieldDamage = ak.shieldDamage; result.hpDamage = ak.hpDamage; result.killed = ak.killed;
      if (ak.overdraw) { directOverdrawCount += 1; _addOverdrawResult(result, target.uid, target.name, ak, true); }
      result.overload = !!ak.overload; result.overloadBody = ak.overloadBody || 0;
    } else {
      var singleDmg = infCap ? Math.min(dmg, infCap) : dmg;
      d = _damageUnit(state, target, singleDmg, attacker.side, dmgOpts);
      result.damage = d.damage; result.shieldDamage = d.shieldDamage; result.hpDamage = d.hpDamage; result.killed = d.killed;
      if (d.overdraw) { directOverdrawCount += 1; _addOverdrawResult(result, target.uid, target.name, d, true); }
    }
    // v0.32：普通攻击的范围伤害（直击之外结算；主目标也作为范围内单位吃一份基础范围伤害；范围伤害不吃步兵 cap、不加压制）
    var splashEntries = null;
    if (weapon.splash != null && weapon.splash > 0) {
      result.direct = { damage: result.damage, shieldDamage: result.shieldDamage, hpDamage: result.hpDamage, killed: result.killed, overdraw: directOverdrawCount > 0, overdrawCount: directOverdrawCount };
      splashEntries = _applySplashArea(state, attacker, target, weapon, result, opts);
      var targetSplash = null;
      for (var spi = 0; spi < splashEntries.length; spi++) if (splashEntries[spi].uid === target.uid) { targetSplash = splashEntries[spi]; break; }
      if (targetSplash) {
        result.damage += targetSplash.damage; result.shieldDamage += targetSplash.shieldDamage; result.hpDamage += targetSplash.hpDamage;
        result.killed = result.killed || targetSplash.killed;
        d.damage = result.damage; d.shieldDamage = result.shieldDamage; d.hpDamage = result.hpDamage; d.killed = result.killed;
      }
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
      // v0.30：交叉额外层数再 + crossfireSuppressionBonus（v0.30 内容设 1 → 60/120/180° 变为 +2/+3/+4；仍不受抗性抵减，叠到上限 5）。
      // v0.55：交叉压制层数 = round(交叉闪避惩罚 / 交叉步长) + bonus；步长 10 时仍为 1/2/3 + bonus = +2/+3/+4。
      var cfSupp = (state.rules.crossfireSuppression === false) ? 0 : Math.round((result.crossfirePenalty || 0) / _crossfireStep(state));
      if (cfSupp > 0) {
        cfSupp += Math.max(0, state.rules.crossfireSuppressionBonus != null ? state.rules.crossfireSuppressionBonus : 0);
        supAdded += cfSupp; result.crossfireSupp = cfSupp;
      }
      if (supAdded > 0) target.suppression = Math.min(SUPPRESSION_CAP, (target.suppression || 0) + supAdded);
    }
    result.suppressionAdded = supAdded;
    // v0.61 追加：重盾冲撞击退（命中且目标存活、前方 2 格合法；遇阻/边缘尽量推）。
    result.knockback = _applyKnockback(state, attacker, target, weapon, result);
    var perShot = multi ? (dmg + '伤/段 × ' + shots + ' 发，中 ' + hitCount + ' 发') : '';
    var ffPrefix = result.friendlyFire ? '【误伤友军】' : (result.collateral ? '【误中同格】' : '');
    var txt = ffPrefix + (opts.overwatch ? '【警戒】' : '') + attacker.name + ' 用「' + weapon.name + '」' +
      (multi ? ('多段命中 ' + target.name + '（' + perShot + '；命中 ' + chance + '%，掷 ' + rolls.join('/') + '）') : ('命中 ' + target.name + '（' + chance + '%，掷 ' + roll + '）')) + '：';
    if (d.shieldDamage > 0) txt += '护盾-' + d.shieldDamage + ' ';
    if (d.hpDamage > 0) txt += 'HP-' + d.hpDamage + ' ';
    if (weapon.shieldPierce > 0) txt += '【穿盾 ' + Math.round(Math.min(1, Number(weapon.shieldPierce)) * 100) + '%】';
    if (result.angelBaneReduced) txt += '【圣裁：非天使目标伤害×' + ((weapon.angelBane && weapon.angelBane.nonAngelMult != null) ? weapon.angelBane.nonAngelMult : 0.25) + '】';
    if (result.angelHuntApPenalty > 0) txt += '【圣印：' + target.name + ' 下次激活 AP-' + result.angelHuntApPenalty + '（累计 -' + (target.angelHuntPenalty || result.angelHuntApPenalty) + '）】';
    if (result.overload) txt += '【护盾过载】';
    if (result.overdraw) txt += '【透支灵能' + ((result.overdrawCount || 0) > 1 ? '×' + result.overdrawCount : '') + '：下次AP-' + (2 * (result.overdrawCount || 1)) + '，闪避减半1回合】';
    if (result.overdrawAny && !result.overdraw) txt += '【范围中有单位透支】';
    if (supAdded > 0) txt += '压制+' + supAdded + ' ';
    txt += d.killed ? '→ 击毁' : ('（HP ' + target.hp + '/' + target.maxHp + '）');
    if (result.knockback) {
      if (result.knockback.moved > 0) txt += '【击退：' + target.name + ' 被推至 (' + target.x + ',' + target.y + ')，' + result.knockback.moved + ' 格】';
      else if (result.knockback.immune) txt += '【击退：' + target.name + ' 免疫击退】';
      else txt += '【击退：' + target.name + ' 前方受阻，未能移动】';
    }
    if (splashEntries && splashEntries.length) {
      txt += '；范围伤害（基础' + result.splash + '，半径' + result.splashRadius + (result.splashAirOnly ? '，空中溅射' : '') + '，重叠每多一格 +' + Math.round(result.splashOverlapBonus * 100) + '%）：' + _splashParts(splashEntries).join('；');
    }
    _log(state, txt, { type: opts.overwatch ? 'overwatch' : 'attack', side: attacker.side });
    _applyRecoil(state, attacker, target, weapon, result);
    // v0.39：纠缠——命中且目标存活 → 给目标记上“被该机器人纠缠”。
    if (weapon.entangle && result.hit && target && target.hp > 0 && attacker.hp > 0 && target.side !== attacker.side) {
      if (!target.entangledBy) target.entangledBy = [];
      if (target.entangledBy.indexOf(attacker.uid) < 0) target.entangledBy.push(attacker.uid);
      result.entangled = true;
      _log(state, '【纠缠】' + target.name + ' 被 ' + attacker.name + ' 缠住（若主动远离 → 高精度警戒射击）', { type: 'ability', side: attacker.side });
    }
    _resolveStrayFire(state, attacker, target, weaponIndex, result, opts); // v0.73：部分未命中弹的流弹误击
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
    if (weapon.overwatchOnly) return []; // v0.36：只能警戒射击的武器，不能主动开火
    if (unit.weaponUsed[wi] && !weapon.unlimited) return [];
    if (!_hasAmmo(unit, wi)) return [];
    if (_weaponOnCooldown(state, unit, wi)) return [];
    var ac = _attackAPCost(state, unit, weapon);
    var apCost = ac.cost;
    if (unit.ap < apCost) return [];
    var out = [];
    arena.units.forEach(function (t) {
      if (!_weaponCanHit(state, arena, unit, weapon, t)) return;
      var wShots = Math.max(1, Math.floor(weapon.shots || 1));
      var wSp = weaponSplashProfile(weapon, state.rules);
      var wV2 = _splashIsV2(state.rules) && wSp.enabled && wSp.mode === 'v2';
      var wTotal, wSelf = null;
      if (wV2) {
        // v0.70：每发一次中心直击 + 主目标按自身占格吃每发范围；totalDamage=全命中上限（直击+自溅射）×发数
        var wDirect = Number(weapon.damage) || 0;
        if (weapon.bonusVsInfantry && t.infantry) wDirect = Math.max(1, roundInt(wDirect * Math.max(1, Number(weapon.bonusVsInfantry))));
        if (t.infantry) { var wCap = (t.infantryDamageCap != null ? t.infantryDamageCap : 12); if (wCap > 0) wDirect = Math.min(wDirect, wCap); }
        wSelf = _splashV2CellInfo(wSp, t, t.x, t.y, weapon);
        wTotal = (wDirect + wSelf.cellDamage) * wShots;
      } else {
        wTotal = _previewTotalDamage(state, weapon, t, isNum(weapon.damage) ? weapon.damage : 0).total;
      }
      var wEntry = {
        targetUid: t.uid,
        targetName: t.name,
        targetHp: t.hp,
        targetMaxHp: t.maxHp,
        targetShield: t.shield,
        weaponIndex: wi,
        weaponName: weapon.name,
        hitChance: _calcHitChance(state, unit, t, weapon),
        damage: weapon.damage || 0,
        shots: wShots,
        shieldPierce: weapon.shieldPierce != null ? Math.max(0, Math.min(1, Number(weapon.shieldPierce) || 0)) : 0,
        totalDamage: wTotal,
        distance: hexDistance(unit.x, unit.y, t.x, t.y),
        apCost: apCost,
        baseApCost: ac.baseCost,
        meleeDiscount: ac.discount,
        closeRangeAccuracyBonus: _closeRangeAccuracyBonus(state, unit, t, weapon),
        adjacentRangedPenalty: _adjacentRangedPenalty(state, unit, t, weapon)
      };
      if (wV2) {
        wEntry.splashProfile = { enabled: true, radius: wSp.radius, values: wSp.values.slice() };
        wEntry.splashSelf = { overlap: wSelf.overlap, cellDamage: wSelf.cellDamage };
      }
      out.push(wEntry);
    });
    return out;
  }
  function getLegalWeapons(state, uid) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return [];
    var unit = got.unit;
    var out = [];
    unit.weapons.forEach(function (w, wi) {
      if (w.overwatchOnly) return; // v0.36：只能警戒射击，不出现在主动武器列表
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
    if (weapon.overwatchOnly) return { ok: false, error: '该武器只能警戒射击，不能主动开火' };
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
      if (pvMult < 1) {
        pvPerShot = Math.max(1, roundInt(pvPerShot * pvMult));
        pvAngelBaneReduced = true;
      }
    }
    var pvShots = Math.max(1, Math.floor(weapon.shots || 1));
    var pvPsychic = _isPsychicAttack(unit, weapon);
    var pvEffArmor = _effectiveArmor(state, target, { psychic: pvPsychic });
    // v0.69：导弹/激光/天使歼击炮 shots>1 只算 1 次直击（+ 目标本人一次范围伤）；旧口径（普通多段/ shots=1）不变。
    // v0.70：v2 范围——按“每发直击 + 主目标自身占格范围”全命中上限计算 totalDamage/oneShot；splashProfile/splashSelf 供 UI。
    var pvSp = weaponSplashProfile(weapon, state.rules);
    var pvV2 = _splashIsV2(state.rules) && pvSp.enabled && pvSp.mode === 'v2';
    var pvProfile = _previewTotalDamage(state, weapon, target, pvPerShot);
    var pvTotal = pvProfile.total;
    var pvOneShot = !target.lockBlood && pvProfile.total >= ((target.shield || 0) + (target.hp || 0) + pvEffArmor * (pvProfile.splash > 0 ? 2 : 1));
    var pvV2Self = null;
    if (pvV2) {
      var pvDir = pvPerShot;
      if (weapon.bonusVsInfantry && target.infantry) pvDir = Math.max(1, roundInt(pvDir * Math.max(1, Number(weapon.bonusVsInfantry))));
      if (target.infantry) { var pvCap = (target.infantryDamageCap != null ? target.infantryDamageCap : 12); if (pvCap > 0) pvDir = Math.min(pvDir, pvCap); }
      pvV2Self = _splashV2CellInfo(pvSp, target, target.x, target.y, weapon);
      pvTotal = (pvDir + pvV2Self.cellDamage) * pvShots;
      pvOneShot = !target.lockBlood && pvTotal >= ((target.shield || 0) + (target.hp || 0) + pvEffArmor * (pvV2Self.cellDamage > 0 ? 2 : 1));
    }
    var pv = { ok: true, hitChance: _calcHitChance(state, unit, target, weapon),
      shots: pvShots, perShot: pvPerShot,
      totalDamage: pvTotal,
      effectiveArmor: pvEffArmor, psychic: pvPsychic,
      lockBlood: !!target.lockBlood, lockBloodActive: !!target.lockBloodActive,
      oneShot: pvOneShot, lethal: pvOneShot,
      steadyAimBonus: (unit.steadyAim && !unit.moved) ? unit.steadyAim : 0,
      closeRangeAccuracyBonus: _closeRangeAccuracyBonus(state, unit, target, weapon),
      angelBaneReduced: pvAngelBaneReduced,
      angelBaneBonus: (weapon.angelBane && target.templateId === 'apex_vanguard') ? (weapon.angelBane.accuracyBonus || 0) : 0,
      angelApPenalty: (weapon.angelBane && target.templateId === 'apex_vanguard') ? (weapon.angelBane.apPenalty || 0) : 0,
      apCost: acPv.cost, baseApCost: acPv.baseCost, meleeDiscount: acPv.discount,
      shieldPierce: weapon.shieldPierce != null ? Math.max(0, Math.min(1, Number(weapon.shieldPierce) || 0)) : 0,
      adjacentRangedPenalty: _adjacentRangedPenalty(state, unit, target, weapon),
      overdrawOnLethal: target.overdrawOnLethal === true };
    if (pvV2) {
      pv.splashProfile = { enabled: true, radius: pvSp.radius, values: pvSp.values.slice() };
      pv.splashSelf = { overlap: pvV2Self.overlap, cellDamage: pvV2Self.cellDamage };
    }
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
  // v0.42：范围伤害额外打共享广域护盾的预览（不改状态）。字段同结果里的 wideShieldArea：
  // [{lcUid, lcName, overlap, factor, damage, absorbed, left, max}]；直攻被广域护盾全吞时不发生 splash，返回 []。
  function wideShieldAreaPreview(state, attackerUid, targetUid, weaponIndex) {
    var attacker = getUnit(state, attackerUid), target = getUnit(state, targetUid);
    if (!attacker || !target || target.arenaId !== attacker.arenaId) return [];
    var weapon = attacker.weapons && attacker.weapons[Number(weaponIndex)];
    var _wsp = weaponSplashProfile(weapon, state.rules);
    var _v2 = _splashIsV2(state.rules) && _wsp.enabled && _wsp.mode === 'v2';
    if (!weapon || (!(weapon.splash > 0) && !_v2)) return [];
    var arena = state.arenas[target.arenaId];
    if (!arena) return [];
    if (target.domain === 'air' || target.domain === 'space') return []; // 空中溅射不打地面护盾
    // v0.70：v2 广域护盾预览——逐发模拟（每发开始盾>0 才全吞该发直击；每发范围额外削盾按 P[1] 旧公式）；
    // 输出与结果 wideShieldArea 同口径（times/damage/absorbed/left/afterDirect + 直吞汇总）。
    if (_v2) {
      var shots = Math.max(1, Math.floor(weapon.shots || 1));
      var p1 = _wsp.values.length ? _wsp.values[0] : 0;
      var srV = _wsp.radius || 1;
      var bonusV = _splashOverlapBonus(state);
      var outV = [];
      (arena.units || []).forEach(function (lc) {
        if (lc.hp <= 0 || !lc.wideShieldShared || !(lc.wideShieldRadius > 0)) return;
        var pool = lc.shield || 0;
        if (!(pool > 0)) return;
        var r = lc.wideShieldRadius || 0;
        var wideHere = _unitMinDistance(target, lc) <= r && _unitMinDistance(attacker, lc) > r;
        var n = _wideShieldAreaOverlap(lc, arena, target.x, target.y, srV);
        var factor = 1 + bonusV * n;
        var directAbsorbed = 0, directShots = 0, areaDamage = 0, areaAbsorbed = 0, times = 0;
        var p1Use = (p1 > 0 && !(target.domain === 'air' || target.domain === 'space')) ? p1 : 0;
        for (var s = 0; s < shots; s++) {
          if (wideHere && pool > 0) {
            var wFull = Math.max(0, Math.round(isNum(weapon.damage) ? weapon.damage : 0));
            var ab = Math.min(pool, wFull);
            pool = Math.max(0, pool - wFull);
            directAbsorbed += ab; directShots += 1;
          }
          if (p1Use > 0 && n > 0 && pool > 0) {
            var amount = Math.max(1, Math.round(p1Use * factor));
            var ab2 = Math.min(pool, amount);
            pool = Math.max(0, pool - amount);
            areaDamage += amount; areaAbsorbed += ab2; times += 1;
          }
        }
        if (directShots === 0 && times === 0) return;
        outV.push({ lcUid: lc.uid, lcName: lc.name, overlap: n, factor: Math.round(factor * 100) / 100, damage: areaDamage, absorbed: areaAbsorbed, left: pool, max: lc.maxShield, afterDirect: directShots > 0, times: times, directAbsorbed: directAbsorbed, directShots: directShots });
      });
      return outV;
    }
    // v0.46：直攻被全吞时，共享盾容仍吃范围削盾；老独立 wide 不额外吃范围（保持旧行为）。
    var dw = _wideShieldFor(state, attacker, target, weapon);
    if (dw && !dw.lc.wideShieldShared) return [];
    var wdFull = dw ? Math.max(0, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * _directSegments(weapon, Math.max(1, Math.floor(weapon.shots || 1))))) : 0;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var bonus = _splashOverlapBonus(state);
    var out = [];
    arena.units.forEach(function (lc) {
      if (lc.hp <= 0 || !lc.wideShieldShared || !(lc.wideShieldRadius > 0)) return;
      var pool = lc.shield || 0;
      if (dw && dw.lc.uid === lc.uid) pool = Math.max(0, pool - wdFull); // 预览先扣直攻全吞部分，再算范围
      if (!(pool > 0)) return;
      var n = _wideShieldAreaOverlap(lc, arena, target.x, target.y, sr);
      if (!(n > 0)) return;
      var factor = 1 + bonus * n;
      var amount = Math.max(1, Math.round(weapon.splash * factor));
      out.push({ lcUid: lc.uid, lcName: lc.name, overlap: n, factor: Math.round(factor * 100) / 100, damage: amount, absorbed: Math.min(pool, amount), left: Math.max(0, pool - amount), max: lc.maxShield, afterDirect: !!(dw && dw.lc.uid === lc.uid) });
    });
    return out;
  }
  // v0.49：天使歼击炮（angelKiller）不参与对非天使之羽目标的警戒射击（普通主动攻击不受限）。
  function _overwatchWeaponAllowed(weapon, target) {
    if (!weapon) return false;
    if (weapon.noOverwatch) return false; // v0.73：天使歼击炮不可警戒射击
    if (!weapon.angelKiller) return true;
    return !!(target && target.templateId === 'apex_vanguard');
  }
  function _findOverwatchWeapon(state, watcher, target) {
    var arena = state.arenas[watcher.arenaId];
    // v0.8：近防炮（ciws）优先用于警戒射击；都可用时先近防炮。
    for (var pass = 0; pass < 2; pass++) {
      for (var wi = 0; wi < watcher.weapons.length; wi++) {
        var w = watcher.weapons[wi];
        if (!!w.ciws !== (pass === 0)) continue;
        if (!_overwatchWeaponAllowed(w, target)) continue;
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
      if (!_overwatchWeaponAllowed(w, target)) continue;
      if (watcher.weaponOverwatchUsed && watcher.weaponOverwatchUsed[wi]) continue;
      if (!_hasAmmo(watcher, wi)) continue;
      if (_weaponOnCooldown(state, watcher, wi)) continue;
      if (_weaponCanHit(state, arena, watcher, w, target)) return wi;
    }
    return -1;
  }
  // v0.39：纠缠——机器人移动/被毁时解除其所有纠缠。
  function _clearEntangledByUnit(state, uid) {
    state.arenaOrder.forEach(function (aid) {
      var ar = state.arenas[aid];
      if (!ar || !ar.units) return;
      ar.units.forEach(function (u) { if (u.entangledBy && u.entangledBy.length) u.entangledBy = u.entangledBy.filter(function (x) { return x !== uid; }); });
    });
  }
  // v0.39：纠缠——被缠住的单位主动远离时，机器人立即用远程武器做一次高精度警戒射击（命中+entangleAccuracyBonus，不吃警戒−10；每机器人每回合1次；顶替普通警戒防双重）。
  function _triggerEntangleReactions(state, unit, fromX, fromY) {
    if (!unit || !unit.entangledBy || !unit.entangledBy.length) return [];
    var arena = state.arenas[unit.arenaId];
    if (!arena) return [];
    var out = [];
    var ids = unit.entangledBy.slice();
    for (var i = 0; i < ids.length; i++) {
      var uid = ids[i];
      var r = null;
      for (var j = 0; j < arena.units.length; j++) if (arena.units[j].uid === uid) { r = arena.units[j]; break; }
      var idx = unit.entangledBy.indexOf(uid);
      if (idx >= 0) unit.entangledBy.splice(idx, 1);
      if (!r || r.hp <= 0) continue;
      // 只有距离变大才算“远离”；否则保留纠缠
      if (hexDistance(unit.x, unit.y, r.x, r.y) <= hexDistance(fromX, fromY, r.x, r.y)) {
        if (unit.entangledBy.indexOf(uid) < 0) unit.entangledBy.push(uid);
        continue;
      }
      // 远离：纠缠解除；本回合已反应过则不再射
      if (r.entangleShotRound === state.round) continue;
      var wi = -1;
      for (var k = 0; k < (r.weapons || []).length; k++) {
        var w = r.weapons[k];
        if (w.melee === true || Number(w.range) <= 1) continue;
        if (w.overwatchOnly) continue;
        if (!_overwatchWeaponAllowed(w, unit)) continue; // v0.49：天使歼击炮不参与对非天使目标的警戒
        if (_weaponCanHit(state, arena, r, w, unit)) { wi = k; break; }
      }
      if (wi < 0) continue;
      r.entangleShotRound = state.round;
      var wasOw = !!r.overwatch;
      if (wasOw) r.overwatch = false; // 顶替普通警戒，避免同一步再打一发普通警戒
      var bonus = r.entangleAccuracyBonus != null ? Math.max(0, Number(r.entangleAccuracyBonus)) : 20;
      _log(state, '【纠缠】' + r.name + ' 缠住脱离的 ' + unit.name + '：立即用「' + r.weapons[wi].name + '」高精度警戒射击（命中 +' + bonus + '，不吃警戒 −10' + (wasOw ? '；顶替普通警戒' : '') + '）', { type: 'overwatch', side: r.side });
      var res = _applyAttack(state, r, unit, wi, { overwatch: true, noOverwatchPenalty: true, accuracyBonus: bonus, entangleReaction: true });
      out.push(res);
      if (unit.hp <= 0) break;
    }
    return out;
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
        if (wp.noOverwatch) continue; // v0.73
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
  // v0.35：废物利用——射程内的舰骸格（不消耗舰骸；即使上面有单位/炮塔也能回收）。布置自动炮塔——射程内的空格（可含舰骸格）。
  function _salvageTurretId(ab) { return (ab && ab.turretUnit) || 'apex_salvage_turret'; }
  function _salvageTargets(state, unit, ab) {
    var out = [];
    var arena = state.arenas[unit.arenaId];
    if (!arena || arena.type === 'orbit' || arena.type === 'space') return out;
    var terr = (ab && ab.targetTerrain) || 'wreck';
    var maxR = ab && ab.range != null ? ab.range : 1;
    var minR = ab && ab.minRange != null ? ab.minRange : 0;
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        var d = hexDistance(unit.x, unit.y, x, y);
        if (d < minR || d > maxR) continue;
        if (!arena.terrain || !arena.terrain[y] || arena.terrain[y][x] !== terr) continue;
        out.push({ arenaId: unit.arenaId, x: x, y: y });
      }
    }
    return out;
  }
  function _deployTargets(state, unit, ab) {
    var out = [];
    var arena = state.arenas[unit.arenaId];
    if (!arena || arena.type === 'orbit' || arena.type === 'space') return out;
    var tpl = state.content.units && state.content.units[_salvageTurretId(ab)];
    if (!tpl) return out;
    var fp = _templateFootprint(tpl);
    var maxR = ab && ab.range != null ? ab.range : 1;
    var minR = ab && ab.minRange != null ? ab.minRange : 0;
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        var d = hexDistance(unit.x, unit.y, x, y);
        if (d < minR || d > maxR) continue;
        if (!_canPlaceUnit(state, arena, x, y, unit.side, fp.length, 'ground', null, fp)) continue;
        out.push({ arenaId: unit.arenaId, x: x, y: y });
      }
    }
    return out;
  }
  // v0.40：星陨之手——残骸留在原地；天使须与残骸同战场相邻（占格距离 ≤ wreckRange，默认 1）才能推动。
  function _wreckCellsOf(w) {
    if (w && Array.isArray(w.cells) && w.cells.length) return w.cells;
    return w ? [{ x: w.x, y: w.y }] : [];
  }
  function _wreckMinDistToUnit(state, unit, w) {
    if (!w || w.arenaId !== unit.arenaId) return 999;
    var uc = _unitCells(unit), wc = _wreckCellsOf(w), best = 999;
    for (var i = 0; i < uc.length; i++) for (var j = 0; j < wc.length; j++) {
      var d = hexDistance(uc[i].x, uc[i].y, wc[j].x, wc[j].y);
      if (d < best) best = d;
    }
    return best;
  }
  function _adjacentWrecks(state, unit, range) {
    var r = range != null ? Math.max(0, Number(range)) : 1;
    return (state.pendingWrecks || []).filter(function (w) { return _wreckMinDistToUnit(state, unit, w) <= r; });
  }
  // v0.46：广域护盾保护区域（活动陆巡的 wideShieldRadius 内）——星跃不能以其中为起点/终点。
  function _wideShieldActiveZones(state, arenaId) {
    var arena = state.arenas[arenaId]; if (!arena || !arena.units) return [];
    var out = [];
    arena.units.forEach(function (lc) {
      if (!lc || lc.hp <= 0) return;
      var r = lc.wideShieldRadius != null ? Math.max(0, Number(lc.wideShieldRadius)) : 0;
      if (!(r > 0)) return;
      var active = lc.wideShieldShared ? (lc.shield || 0) > 0 : (lc.wideShield || 0) > 0;
      if (!active) return;
      out.push({ lc: lc, radius: r, cells: _unitCells(lc) });
    });
    return out;
  }
  function _pointInWideShield(state, arenaId, x, y) {
    var zones = _wideShieldActiveZones(state, arenaId);
    for (var zi = 0; zi < zones.length; zi++) {
      for (var ci = 0; ci < zones[zi].cells.length; ci++) {
        if (hexDistance(x, y, zones[zi].cells[ci].x, zones[zi].cells[ci].y) <= zones[zi].radius) return true;
      }
    }
    return false;
  }
  // v0.46：轨道轰炸拦截——轨道上任意敌方天使之羽（存活、未被跳帮、剩余 AP≥1）自动拦截一次；
  // 拦截者花 1 AP，轰炸无伤害/无弹坑/无单位伤（攻击方仍支付技能成本）。
  function _orbitalBombardInterceptor(state, attacker) {
    var orbit = null;
    for (var k in state.arenas) { if (state.arenas[k] && state.arenas[k].type === 'orbit') { orbit = state.arenas[k]; break; } }
    if (!orbit) return null;
    var best = null;
    (orbit.units || []).forEach(function (u) {
      if (!u || u.hp <= 0 || u.side === attacker.side || u.boarded) return;
      if (u.templateId !== 'apex_vanguard') return;
      if ((u.ap || 0) < 1) return;
      if (!best || (u.ap || 0) > (best.ap || 0)) best = u;
    });
    return best;
  }
  // v0.69：战地抢修目标——同战场 2 格内友方受损目标：铁壁突击兵(repairable:true) / robot:true 机器人 / vehicle:true 空中载具；
  // 不含舰船/建筑/其他步兵/工程师自己；只对 HP 或护盾未满的目标有效。距离用锚点距离（与其它 unit 目标技能一致）。
  function _isRepairTarget(state, target, engineer, ab) {
    if (!target || target.hp <= 0 || target.uid === engineer.uid) return false;
    if (target.side !== engineer.side || target.arenaId !== engineer.arenaId) return false;
    var tpl = (state.content && state.content.units && state.content.units[target.templateId]) || {};
    if (target.ship || tpl.ship || target.structure || tpl.structure) return false;
    var isRobot = target.robot === true || tpl.robot === true;
    var isVehicle = target.vehicle === true || tpl.vehicle === true;
    var isRepairable = target.repairable === true || tpl.repairable === true;
    if (!isRobot && !isVehicle && !isRepairable) return false;
    if (target.infantry && !isRobot) return false;
    if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(target.domain) < 0) return false;
    var d = hexDistance(engineer.x, engineer.y, target.x, target.y);
    if (d < (ab.minRange || 0) || d > _abilityRange(ab)) return false;
    var hpMissing = target.hp < target.maxHp;
    var shMissing = (target.maxShield || 0) > 0 && (target.shield || 0) < target.maxShield;
    if (!hpMissing && !shMissing) return false;
    return true;
  }
  function _repairTargets(state, unit, ab) {
    var out = [];
    var arena = state.arenas[unit.arenaId];
    if (!arena) return out;
    (arena.units || []).forEach(function (tu) {
      if (_isRepairTarget(state, tu, unit, ab)) out.push({ arenaId: unit.arenaId, x: tu.x, y: tu.y, targetUid: tu.uid, targetName: tu.name });
    });
    return out;
  }
  function _abilityCheck(state, unit, abilityId) {
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return { ok: false, reason: '未知技能' };
    if (!(unit.abilities || []).some(function (a) { return a === abilityId; })) return { ok: false, reason: '未拥有该技能' };
    var cd = unit.cooldowns[abilityId] || 0;
    if (cd > 0) return { ok: false, reason: '冷却中（还需 ' + cd + ' 轮）', cooldown: cd };
    // v0.36：每回合使用次数（轨道轰炸 2 次/轮、轨道激光 1 次/轮、航母放飞 1 次/轮）。
    if (ab.usesPerRound != null && (unit.roundUses[abilityId] || 0) >= ab.usesPerRound) {
      return { ok: false, reason: '本轮已使用（' + (unit.roundUses[abilityId] || 0) + '/' + ab.usesPerRound + ' 次）', roundUses: unit.roundUses[abilityId] || 0, usesPerRound: ab.usesPerRound };
    }
    // v0.28：过载机动仍在生效时不能重复施放（防止跨战场结算让冷却提前归零后刷新）。
    if (ab.effect === 'evasionBuff' && unit.evasionBuffUntil != null && state.round <= unit.evasionBuffUntil) {
      return { ok: false, reason: '「' + (ab.name || abilityId) + '」仍在生效（到第 ' + unit.evasionBuffUntil + ' 轮结束）' };
    }
    // v0.43：精神干扰——以自身为中心半径内必须有敌方单位。
    if (ab.effect === 'rangeDebuff') {
      var rjArena = state.arenas[unit.arenaId];
      var rjR = ab.radius != null ? Math.max(0, Number(ab.radius)) : 0;
      var rjAny = !!(rjArena && (rjArena.units || []).some(function (e) {
        return e.hp > 0 && e.side !== unit.side && _unitMinDistance(unit, e) <= rjR;
      }));
      if (!rjAny) return { ok: false, reason: '半径 ' + rjR + ' 内没有敌方单位' };
    }
    if (state.winner) return { ok: false, reason: '对局已结束' };
    // v0.46：星跃不能以广域护盾内为起点。
    if (ab.effect === 'blink' && _pointInWideShield(state, unit.arenaId, unit.x, unit.y)) {
      return { ok: false, reason: '「' + (ab.name || '星跃') + '」不能以广域护盾内为起点' };
    }
    if (state.arenas[unit.arenaId].type === 'orbit' && ab.targetArena === 'same' && ab.effect === 'wreckPush' && !ab.requiresWreckToken) return { ok: false, reason: '只能在战场使用' };
    if (ab.groundOnly && _arenaTypeIsOrbit(state.arenas[unit.arenaId])) return { ok: false, reason: '只能在地面战场使用' };
    if (ab.sourceArenaType && state.arenas[unit.arenaId].type !== ab.sourceArenaType) return { ok: false, reason: '该技能只能在' + (PHASE_NAMES[ab.sourceArenaType] || ab.sourceArenaType) + '层使用' };
    // v0.14：每单位限一次（委以重任）；整局记录在 unit.usedOnce。
    if (ab.oncePerUnit && unit.usedOnce && unit.usedOnce[abilityId]) return { ok: false, reason: '该单位已使用过「' + (ab.name || abilityId) + '」（每单位限一次）' };
    var apCost = ab.apCost != null ? ab.apCost : 1;
    // v0.44：跳帮免费星陨之手（本回合、0 AP、仅该残骸）。
    var freeWCheck = (ab.effect === 'wreckPush' && unit.freeWreckPushWreckId && state.round <= (unit.freeWreckPushUntilRound != null ? unit.freeWreckPushUntilRound : -1)) ? (state.pendingWrecks || []).filter(function (w) { return w.id === unit.freeWreckPushWreckId; })[0] : null;
    if (freeWCheck) apCost = 0;
    if (unit.ap < apCost) return { ok: false, reason: '行动点不足' };
    var cpCost = ab.cpCost || 0;
    if ((state.cp[unit.side] || 0) < cpCost) return { ok: false, reason: '指挥点不足' };
    if (ab.requiresOrbitalControl && getOrbitalControl(state).side !== unit.side) return { ok: false, reason: '没有轨道控制权' };
    if (ab.requiresOrbitalControl && unit.side === 'concord' && getCommandStatus(state).orbitalDisabled) return { ok: false, reason: '轨道指挥节点已损失，帝国轨道技能不可用' };
    if (ab.effect === 'boardShip') {
      if (!_boardTargets(state, unit, ab).length) return { ok: false, reason: '没有可跳帮的战舰（需临近，且该舰已损失 HP 高于最大HP的 1/4）' };
    }
    if (ab.effect === 'clearedShipStrike') {
      if (!unit.cleared) return { ok: false, reason: '只有被清空的战舰可以发动' };
      if (state.activeSide !== unit.side || state.phase !== unit.arenaId) return { ok: false, reason: '只能在本方行动阶段使用' };
      if (ab.requiresAngel) {
        if ((unit.ap || 0) > 0) return { ok: false, reason: '本舰还有 AP，需先耗尽 AP 才能借陨星之手（可先移动或用 AP）' };
        if (!_adjacentAngelForClearedShip(state, unit, ab)) return { ok: false, reason: '同战场 1 格内没有可协助的天使之羽（已结束激活也可以）' };
      } else if ((unit.ap || 0) < 1) {
        return { ok: false, reason: '本舰已经没有 AP，可改用“陨星之手（清空舰）”（1 CP，需同战场相邻天使）' };
      }
    }
    if (ab.effect === 'sabotage') {
      var sArena = state.arenas[unit.arenaId];
      var sRange = ab.range != null ? ab.range : 3;
      var sObj = (sArena && sArena.objectives || []).some(function (o) { return !o.destroyed && hexDistance(unit.x, unit.y, o.x, o.y) <= sRange; });
      if (!sObj) return { ok: false, reason: '当前战场 ' + sRange + ' 格内没有可破坏的据点' };
    }
    if (ab.effect === 'markTarget') {
      // v0.41：目标标记——同战场射程内必须有可标记的敌方单位。
      var mAr = state.arenas[unit.arenaId];
      var mR = _abilityRange(ab), mMin = ab.minRange || 0;
      var mAny = !!(mAr && (mAr.units || []).some(function (tu) {
        if (tu.side === unit.side || tu.hp <= 0) return false;
        if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(tu.domain) < 0) return false;
        var md = hexDistance(unit.x, unit.y, tu.x, tu.y);
        return md >= mMin && md <= mR;
      }));
      if (!mAny) return { ok: false, reason: '射程内没有可标记的敌方单位' };
    }
    if (ab.effect === 'teleportShot') {
      // v0.63：瞬移弹——同战场、射程内必须有敌方单位（按 targets 过滤领域；不看 LOS/地形）。
      var tArS = state.arenas[unit.arenaId];
      var tRS = _abilityRange(ab), tMinS = ab.minRange || 0;
      var tAnyS = !!(tArS && (tArS.units || []).some(function (tu) {
        if (tu.side === unit.side || tu.hp <= 0 || tu.boarded || tu.boardedBy) return false;
        if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(tu.domain) < 0) return false;
        var tdS = hexDistance(unit.x, unit.y, tu.x, tu.y);
        return tdS >= tMinS && tdS <= tRS;
      }));
      if (!tAnyS) return { ok: false, reason: '射程内没有可瞬移弹攻击的敌方单位' };
    }
    if (ab.effect === 'repair') {
      // v0.69：战地抢修——同战场 2 格内必须有友方受损可维修目标（铁壁 / robot / 载具）
      if (!_repairTargets(state, unit, ab).length) return { ok: false, reason: '2 格内没有可抢修的友方受损目标' };
    }
    if (ab.effect === 'wreckPush') {
      if (ab.requiresWreckAdjacent) {
        // v0.40：残骸留在原地；天使必须与残骸同战场相邻才能推。
        if (!_adjacentWrecks(state, unit, ab.wreckRange != null ? ab.wreckRange : 1).length) return { ok: false, reason: '旁边没有舰骸（需与残骸相邻才能推动）' };
        if (!_targetArenaIdsFor(state, unit, ab).length) return { ok: false, reason: '没有可砸向的地面战场' };
      } else if (ab.requiresWreckToken) {
        if (!(unit.wreckTokens && unit.wreckTokens.length)) return { ok: false, reason: '附近没有可用舰骸（需在 4 格内有敌舰被击毁）' };
      } else if (state.pendingWrecks.length === 0) return { ok: false, reason: '没有待处理的坠舰' };
    }
    if (ab.effect === 'deployTurret') {
      if ((unit.charge || 0) < (ab.chargeCost != null ? ab.chargeCost : 1)) return { ok: false, reason: '没有充能（需先用「废物利用」补充）' };
      if (!_deployTargets(state, unit, ab).length) return { ok: false, reason: '1 格内没有空位可布置自动炮塔' };
    }
    if (ab.effect === 'salvageCharge') {
      if ((unit.charge || 0) >= (unit.chargeMax || 0)) return { ok: false, reason: '充能已满（' + (unit.charge || 0) + '/' + (unit.chargeMax || 0) + '）' };
      if (!_salvageTargets(state, unit, ab).length) return { ok: false, reason: '1 格内没有可回收的舰骸' };
    }
    if (ab.effect === 'moveBoost' && (unit.moveBonusAP || 0) > 0) {
      return { ok: false, reason: '「开足马力」仍在生效（剩余额外移动 ' + unit.moveBonusAP + ' 点）' };
    }
    if (ab.effect === 'launchFighter') {
      if (!unit.carrier) return { ok: false, reason: '只有航母能放飞空天战机' };
      if (!(unit.hangar > 0)) return { ok: false, reason: '机库已空（没有可放飞的战机）' };
      var lTpl = state.content.units[unit.fighterTemplate || 'concord_spacefighter'];
      if (!lTpl || !_carrierLaunchSpot(state, unit, lTpl)) return { ok: false, reason: '航母周围 1–2 格没有空位放飞' };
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
  // v0.56：给“已结束激活”的清空舰列出 0 AP 特殊技能（UI 用来在卡上启用按钮）。
  function getOutOfTurnAbilities(state, uid) {
    var unit = getUnit(state, uid);
    if (!unit || state.winner || unit.boarded) return [];
    if (state.activeSide !== unit.side || state.phase !== unit.arenaId) return [];
    var out = [];
    (unit.abilities || []).forEach(function (id) {
      var ab = state.content.abilities && state.content.abilities[id];
      if (!ab || !ab.outOfTurn) return;
      var chk = _abilityCheck(state, unit, id);
      out.push({ id: id, ability: ab, ok: !!chk.ok, reason: chk.reason || '', cooldown: chk.cooldown || 0 });
    });
    return out;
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
      if (u.side === unit.side || !u.ship || u.hp <= 0 || u.boardedBy || u.cleared) return;
      if (_unitMinDistance(unit, u) > range) return;
      // v0.56：失去的 HP 严格大于最大 HP 的 1/4 即可跳帮（从破损装甲钻入）；不再看“剩余 HP 低于 1/4”，也不再要求天使累计近战伤害。
      // 例：巡洋舰最大 100 → 已损失 26（剩余 74）可跳帮；已损失 25（剩余 75）不可。
      if (!(((u.maxHp || 0) - (u.hp || 0)) > (u.maxHp || 0) * th)) return;
      out.push({ arenaId: unit.arenaId, x: u.x, y: u.y, targetUid: u.uid, targetName: u.name });
    });
    return out;
  }
  // ---------------------------------------------------------------- v0.53 跳帮清空 / 俘获撤离
  function _captureEdgeCell(arena, unit) {
    if (!arena || !unit) return null;
    var cells = _unitCells(unit);
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (c.x === 0 || c.y === 0 || c.x === arena.width - 1 || c.y === arena.height - 1) return { x: c.x, y: c.y };
    }
    return null;
  }
  // 某个落点（锚点）放下该舰后，其占格是否已碰到地图边缘（AI 找撤离点用）。
  function captureEscapeAt(state, uid, x, y) {
    var unit = getUnit(state, uid);
    if (!unit || !unit.cleared) return false;
    var arena = state.arenas[unit.arenaId];
    if (!arena || !isNum(x) || !isNum(y)) return false;
    var cells = _cellsAt(x, y, unit.footprint || [[0, 0]]);
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (c.x < 0 || c.y < 0 || c.x >= arena.width || c.y >= arena.height) return false;
      if (c.x === 0 || c.y === 0 || c.x === arena.width - 1 || c.y === arena.height - 1) return true;
    }
    return false;
  }
  // 给 AI/UI 的清空舰撤离信息：当前是否已贴边、撤离奖励、所有“贴边且合法”的锚点（按距离排序）。
  function getCaptureExitInfo(state, uid) {
    var unit = getUnit(state, uid);
    if (!unit || !unit.cleared) return { ok: false, cleared: false, error: '该舰未被清空' };
    var arena = state.arenas[unit.arenaId];
    if (!arena) return { ok: false, cleared: true, error: '战场不存在' };
    var edgeCell = _captureEdgeCell(arena, unit);
    var edgeTargets = [];
    var fp = unit.footprint || [[0, 0]];
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        if (!captureEscapeAt(state, uid, x, y)) continue;
        // 只回锚点；是否可达由 AI 用 getReachable 过滤（这里不强制占位合法，便于它判断“已贴边”）。
        edgeTargets.push({ x: x, y: y, distance: hexDistance(unit.x, unit.y, x, y) });
      }
    }
    edgeTargets.sort(function (a, b) { return a.distance - b.distance || a.y - b.y || a.x - b.x; });
    var nearest = edgeTargets.length ? edgeTargets[0] : null;
    return {
      ok: true, cleared: true, canEscapeNow: !!edgeCell, edgeCell: edgeCell,
      bonusVP: Math.max(0, Math.floor(unit.captureBonusVP || 0)),
      ap: unit.ap, arenaId: unit.arenaId,
      nearestEdge: nearest ? { x: nearest.x, y: nearest.y } : null,
      distance: nearest ? nearest.distance : null,
      edgeTargets: edgeTargets.slice(0, 24)
    };
  }
  // 清空舰占格碰到地图边缘 → 脱离战场、被控制方夺走，加撤离奖励 VP（不按击毁/损失结算）。
  function _escapeCapturedShip(state, unit, edgeCell) {
    var arena = state.arenas[unit.arenaId];
    if (!arena || !unit || !unit.cleared || unit.hp <= 0) return null;
    var side = unit.side;
    var bonus = Math.max(0, Math.floor(unit.captureBonusVP || 0));
    var idx = arena.units.indexOf(unit);
    if (idx >= 0) arena.units.splice(idx, 1);
    _clearEntangledByUnit(state, unit.uid);
    unit.escaped = true;
    unit.done = true;
    unit.ap = 0;
    unit.boarded = false;
    unit.boardedShipUid = null;
    var stats = state.stats[side] || (state.stats[side] = {});
    if (unit.templateId && !unit.transportMission && (!state.content.units[unit.templateId] || state.content.units[unit.templateId].side !== side)) {
      state.capturedEscaped = state.capturedEscaped || [];
      state.capturedEscaped.push({ templateId: unit.templateId, name: unit.name, escapedRound: state.round }); // v0.59：撤离的缴获舰，第5回合后由高萌后勤修好返回；v0.74 运输舰不进入修复返场池
    }
    if (unit.transportMission) {
      state.transportRuns = state.transportRuns || {};
      if (state.transportRuns[unit.transportMissionId]) {
        state.transportRuns[unit.transportMissionId].status = 'capturedEscaped';
        state.transportRuns[unit.transportMissionId].escapedRound = state.round;
        state.transportRuns[unit.transportMissionId].escapedBy = side;
      }
    }
    stats.escapedShips = (stats.escapedShips || 0) + 1;
    stats.captureVP = (stats.captureVP || 0) + bonus;
    if (bonus > 0) {
      state.vp[side] = (state.vp[side] || 0) + bonus;
      stats.vp = (stats.vp || 0) + bonus;
    }
    _log(state, '【撤离】被清空的「' + unit.name + '」驶到地图边缘 (' + edgeCell.x + ',' + edgeCell.y + ')，脱离战场、被' + (SIDE_NAMES[side] || '') + '夺走' + (bonus > 0 ? '，撤离奖励 VP+' + bonus : '') + '（当前 VP ' + _vpText(state) + '）', { type: 'vp', side: side });
    return { ok: true, arenaId: unit.arenaId, shipUid: unit.uid, shipName: unit.name, side: side, edgeCell: { x: edgeCell.x, y: edgeCell.y }, bonusVP: bonus };
  }
  function _checkCaptureEscape(state, unit) {
    if (!unit || !unit.cleared || unit.hp <= 0) return null;
    var arena = state.arenas[unit.arenaId];
    if (!arena) return null;
    var edge = _captureEdgeCell(arena, unit);
    if (!edge) return null;
    return _escapeCapturedShip(state, unit, edge);
  }
  // 把跳帮天使放回起跳位置；万一被占，就近找合法空格（正常情况下原格必然空着）。
  function _releaseAngelAfterBoarding(state, unit, arena, origin) {
    var placed = null;
    if (origin && _canPlaceUnit(state, arena, origin.x, origin.y, unit.side, unit.size, unit.domain, unit.uid, unit.footprint, !!unit.infiltrator)) placed = { x: origin.x, y: origin.y };
    if (!placed) {
      var best = null, bestD = 999;
      for (var y = 0; y < arena.height; y++) for (var x = 0; x < arena.width; x++) {
        var d = origin ? hexDistance(origin.x, origin.y, x, y) : hexDistance(unit.x, unit.y, x, y);
        if (d >= bestD || d > 6) continue;
        if (!_canPlaceUnit(state, arena, x, y, unit.side, unit.size, unit.domain, unit.uid, unit.footprint, !!unit.infiltrator)) continue;
        best = { x: x, y: y }; bestD = d;
      }
      placed = best;
    }
    if (placed) { unit.x = placed.x; unit.y = placed.y; }
    unit.boarded = false; unit.boardedShipUid = null;
    return placed;
  }
  // v0.56：被清空舰可以请同战场 1 格内的天使（已结束激活也可以）用陨星之手把它砸向地面；返回最近的一名。
  function _adjacentAngelForClearedShip(state, ship, ab) {
    var arena = state.arenas[ship.arenaId];
    if (!arena) return null;
    var range = ab && ab.angelRange != null ? Number(ab.angelRange) : 1;
    var best = null, bestD = 99;
    (arena.units || []).forEach(function (u) {
      if (u.uid === ship.uid || u.side !== ship.side || u.templateId !== 'apex_vanguard' || u.hp <= 0 || u.boarded) return;
      var d = _unitMinDistance(ship, u);
      if (d <= range && d < bestD) { best = u; bestD = d; }
    });
    return best;
  }
  // 清空舰的两个特殊处置：主动冲地 / 1 CP 借天使的陨星之手。只在清空时临时挂到舰上，不改单位模板。
  function _grantClearedShipActions(ship) {
    var ids = ['apex_cleared_ship_dive', 'apex_cleared_ship_throw'];
    ship.abilities = (ship.abilities || []).slice();
    ids.forEach(function (aid) { if (ship.abilities.indexOf(aid) < 0) ship.abilities.push(aid); });
  }
  // 跳帮成功：舰只被清空并转归跳帮方；天使脱离；立即给按击沉的 VP；贴边则立即撤离。
  function _captureShipByBoarding(state, unit, ship, ab, origin) {
    var side = unit.side;
    var arena = state.arenas[ship.arenaId];
    var capVP = Math.max(0, Math.floor(ship.shipKillVP || 0));
    var from = origin ? { x: origin.x, y: origin.y } : { x: unit.x, y: unit.y };
    // 解除旧的跳帮保护状态（新规则不再使用 boarded/boardedBy 把舰变成不可选中）。
    ship.boardedBy = null;
    ship.cleared = true;
    ship.capturedBy = side;
    ship.capturedRound = state.round;
    ship.side = side;
    if (ship.transportMission) {
      state.transportRuns = state.transportRuns || {};
      if (state.transportRuns[ship.transportMissionId]) {
        state.transportRuns[ship.transportMissionId].status = 'captured';
        state.transportRuns[ship.transportMissionId].capturedBy = side;
        state.transportRuns[ship.transportMissionId].capturedRound = state.round;
      }
    }
    // v0.60：被夺走的战舰也成为击杀胜利点来源（原模板没有击沉VP的护卫舰等至少 1 VP）。
    if (ship.ship && !(ship.shipKillVP > 0)) ship.shipKillVP = 1;
    // 被清空当阶段不再行动：done=true 时 ap 必须为 0（状态不变量）；下一阶段 startPhase 再按 capturedShipAP 给 1。
    ship.ap = 0;
    ship.done = true; // 本阶段剩余时间不再行动（战舰每阶段首次激活；转场/状态重置由 startPhase 处理）
    ship.overwatch = false;
    ship.moved = false;
    ship.moveCount = 0;
    ship.shipFreeMovesUsed = 0;
    ship.weaponUsed = (ship.weapons || []).map(function () { return false; });
    ship.weaponOverwatchUsed = (ship.weapons || []).map(function () { return false; });
    ship.nextApPenalty = 0;
    ship.hp = Math.min(ship.hp, ship.maxHp);
    _grantClearedShipActions(ship);
    var placed = _releaseAngelAfterBoarding(state, unit, arena, from);
    unit.ap = 0;
    unit.done = true;
    // 指挥节点随舰被夺 → 帝国对应层失去指挥链（与击沉同等结算；标记记一次，避免重复）。
    if (ship.commandNode && !ship.commandNodeCapturedLogged) {
      ship.commandNodeCapturedLogged = true;
      state.stats.concord.commandNodesLost = (state.stats.concord.commandNodesLost || 0) + 1;
      _log(state, '【指挥节点损失】' + ship.name + ' 被跳帮清空并转为' + SIDE_NAMES[side] + '控制，' + (PHASE_NAMES[arena.type] || arena.type) + '层指挥链中断（惩罚见指挥链面板）', { type: 'destruction', side: 'concord' });
    }
    var stats = state.stats[side] || (state.stats[side] = {});
    stats.capturedShips = (stats.capturedShips || 0) + 1;
    stats.captureVP = (stats.captureVP || 0) + capVP;
    if (capVP > 0) {
      state.vp[side] = (state.vp[side] || 0) + capVP;
      stats.vp = (stats.vp || 0) + capVP;
    }
    _log(state, '【跳帮】' + unit.name + ' 从破损装甲突入「' + ship.name + '」内部（已损失 HP ' + Math.max(0, (ship.maxHp || 0) - (ship.hp || 0)) + ' > 最大HP ' + ship.maxHp + ' 的1/4）：舰被清空，转为' + SIDE_NAMES[side] + '控制（每回合 AP 1，保留移动力）；' + unit.name + ' 脱离，回到 (' + unit.x + ',' + unit.y + ')' + (placed ? '' : '（附近无落点，位置保持）'), { type: 'attack', side: side });
    if (capVP > 0) _log(state, '【战果】' + SIDE_NAMES[side] + ' 跳帮清空「' + ship.name + '」，按击沉 VP+' + capVP + '（当前 VP ' + _vpText(state) + '）', { type: 'vp', side: side });
    var esc = _checkCaptureEscape(state, ship);
    return { vp: capVP, escaped: esc, shipName: ship.name, releasedAt: placed };
  }
  function _abilityTargetLegal(state, unit, ab, target) {
    if (ab.target === 'self') return true;
    if (!target) return false;
    if (ab.effect === 'aim') {
      var atU = target.targetUid != null ? getUnit(state, target.targetUid) : null;
      if (!atU || atU.arenaId !== unit.arenaId) return false;
      var atWp = unit.weapons && unit.weapons[ab.weaponIndex != null ? Math.floor(Number(ab.weaponIndex)) : 0];
      if (!atWp) return false;
      var atAr = state.arenas[unit.arenaId];
      return !!(atAr && _weaponCanHit(state, atAr, unit, atWp, atU));
    }
    if (ab.effect === 'boardShip') {
      return _boardTargets(state, unit, ab).some(function (t) { return t.targetUid === target.targetUid; });
    }
    if (ab.effect === 'markTarget') {
      var mu = target.targetUid != null ? getUnit(state, target.targetUid) : null;
      if (!mu || mu.side === unit.side || mu.hp <= 0 || mu.arenaId !== unit.arenaId) return false;
      if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(mu.domain) < 0) return false;
      var md = hexDistance(unit.x, unit.y, mu.x, mu.y);
      return md >= (ab.minRange || 0) && md <= _abilityRange(ab);
    }
    if (ab.effect === 'teleportShot') {
      var tu = target.targetUid != null ? getUnit(state, target.targetUid) : null;
      if (!tu || tu.side === unit.side || tu.hp <= 0 || tu.arenaId !== unit.arenaId || tu.boarded || tu.boardedBy) return false;
      if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(tu.domain) < 0) return false;
      var td = hexDistance(unit.x, unit.y, tu.x, tu.y);
      return td >= (ab.minRange || 0) && td <= _abilityRange(ab);
    }
    if (ab.effect === 'repair') {
      var rtu = target.targetUid != null ? getUnit(state, target.targetUid) : null;
      if (!rtu) return false;
      return _repairTargets(state, unit, ab).some(function (t) { return t.targetUid === rtu.uid; });
    }
    var arenaId = ab.targetArena === 'anyGround' ? target.arenaId : unit.arenaId;
    if (!arenaId || !state.arenas[arenaId]) return false;
    if (_targetArenaIdsFor(state, unit, ab).indexOf(arenaId) < 0) return false;
    var arena = state.arenas[arenaId];
    if (!inBounds(arena, target.x, target.y)) return false;
    if (ab.effect === 'orbitalLaser') return !!_laserTargetAt(arena, unit.side, target.x, target.y);
    // v0.44：轨道轰炸只地面、轨道激光只地面/空中；任何 anyGround 技能都不能把目标定在轨道/太空。
    if (ab.targetArena === 'anyGround') {
      if (arena.type === 'orbit' || arena.type === 'space') return false;
      return true;
    }
    var d = hexDistance(unit.x, unit.y, target.x, target.y);
    var minR = ab.minRange != null ? ab.minRange : 0;
    var maxR = _abilityRange(ab);
    if (d < minR || d > maxR) return false;
    if (ab.effect === 'blink') {
      if (d < 1) return false;
      if (_pointInWideShield(state, arenaId, target.x, target.y)) return false; // v0.46：不能以护盾内为终点
      if (!_canPlaceUnit(state, arena, target.x, target.y, unit.side, unit.size, unit.domain, unit.uid)) return false;
    }
    if (ab.effect === 'wreckPush') {
      if (arena.type === 'orbit' || arena.type === 'space') return false;
    }
    if (ab.effect === 'deployTurret') {
      return _deployTargets(state, unit, ab).some(function (t) { return t.arenaId === arenaId && t.x === target.x && t.y === target.y; });
    }
    if (ab.effect === 'salvageCharge') {
      return _salvageTargets(state, unit, ab).some(function (t) { return t.arenaId === arenaId && t.x === target.x && t.y === target.y; });
    }
    return true;
  }
  function getAbilityTargets(state, uid, abilityId) {
    var got = _isActiveUnit(state, uid);
    if (got.error) {
      var ouT = _outOfTurnActor(state, uid, abilityId);
      if (!ouT) return [];
      got = { unit: ouT };
    }
    var unit = got.unit;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return [];
    var chk = _abilityCheck(state, unit, abilityId);
    if (!chk.ok) return [];
    if (ab.target === 'self') return [{ arenaId: unit.arenaId, x: unit.x, y: unit.y }];
    var out = [];
    var arenaIds = _targetArenaIdsFor(state, unit, ab);
    if (ab.effect === 'deployTurret') return _deployTargets(state, unit, ab);
    if (ab.effect === 'salvageCharge') return _salvageTargets(state, unit, ab);
    if (ab.effect === 'boardShip') return _boardTargets(state, unit, ab);
    if (ab.effect === 'aim') {
      // v0.73：陆地天使歼击炮「瞄准」——目标须是当前这门炮可打的目标（射程/60°射界/视线/地面/未跳帮）。
      var aimAr = state.arenas[unit.arenaId];
      var aimWi = ab.weaponIndex != null ? Math.floor(Number(ab.weaponIndex)) : 0;
      var aimWp = unit.weapons && unit.weapons[aimWi];
      if (!aimAr || !aimWp) return [];
      (aimAr.units || []).forEach(function (tu) {
        if (!tu || tu.side === unit.side || tu.hp <= 0) return;
        if (!_weaponCanHit(state, aimAr, unit, aimWp, tu)) return;
        out.push({ arenaId: unit.arenaId, x: tu.x, y: tu.y, targetUid: tu.uid, targetName: tu.name });
      });
      return out;
    }
    if (ab.effect === 'markTarget') {
      // v0.41：目标标记——同战场、射程内、按 targets 的敌方单位。
      var mArT = state.arenas[unit.arenaId];
      var mMaxT = _abilityRange(ab), mMinT = ab.minRange || 0;
      (mArT ? mArT.units : []).forEach(function (tu) {
        if (tu.side === unit.side || tu.hp <= 0) return;
        if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(tu.domain) < 0) return;
        var md = hexDistance(unit.x, unit.y, tu.x, tu.y);
        if (md < mMinT || md > mMaxT) return;
        out.push({ arenaId: unit.arenaId, x: tu.x, y: tu.y, targetUid: tu.uid });
      });
      return out;
    }
    if (ab.effect === 'teleportShot') {
      // v0.63：瞬移弹目标——同战场、射程内、按 targets 过滤的敌方单位。
      var tArT = state.arenas[unit.arenaId];
      var tMaxT = _abilityRange(ab), tMinT = ab.minRange || 0;
      (tArT ? tArT.units : []).forEach(function (tu) {
        if (tu.side === unit.side || tu.hp <= 0 || tu.boarded || tu.boardedBy) return;
        if (Array.isArray(ab.targets) && ab.targets.length && ab.targets.indexOf(tu.domain) < 0) return;
        var tdT = hexDistance(unit.x, unit.y, tu.x, tu.y);
        if (tdT < tMinT || tdT > tMaxT) return;
        out.push({ arenaId: unit.arenaId, x: tu.x, y: tu.y, targetUid: tu.uid, targetName: tu.name });
      });
      return out;
    }
    if (ab.effect === 'repair') return _repairTargets(state, unit, ab);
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
          // v0.44：轨道激光可打地面/空中；不能打轨道/太空。
          if (u.side === unit.side || (u.domain !== 'ground' && u.domain !== 'air')) return;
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
    if (!arena) return { affected: 0, overdrawAny: false, overdrawTargets: [] };
    var wrResult = { affected: 0, overdrawAny: false, overdrawTargets: [] };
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
      _addOverdrawResult(wrResult, u.uid, u.name, d, false);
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
    wrResult.affected = victims.length;
    return wrResult;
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
      // v0.44：轨道激光只打地面/空中（不能打轨道/太空）。
      return u.side !== side && (u.domain === 'ground' || u.domain === 'air') && _unitCells(u).some(function (c) { return c.x === x && c.y === y; });
    });
    cands.sort(function (a, b) { return ((b.hp + b.shield) - (a.hp + a.shield)) || (a.uid < b.uid ? -1 : 1); });
    return cands[0] || null;
  }
  function _tickBeam(state, beam) {
    var result = { ok: true, laser: true, beamId: beam.id, affected: 0, reactions: [] };
    var target = getUnit(state, beam.targetUid);
    if (!target || target.hp <= 0 || (target.domain !== 'ground' && target.domain !== 'air')) {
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
      _addOverdrawResult(result, u.uid, u.name, d, false);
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
    _beginActivation(state, unit);
    unit.shape = idx;
    unit.footprint = shapes[idx].cells.map(function (c) { return c.slice(); });
    unit.size = unit.footprint.length;
    unit.ap -= 1;
    _log(state, unit.name + ' 变换队形为「' + (shapes[idx].name || ('队形' + (idx + 1))) + '」', { type: 'move', side: unit.side });
    postAction(state, unit);
    return { ok: true, unitUid: unit.uid, shape: idx, ap: unit.ap };
  }
  // ================================================================ v0.64 天堂铁路辅助
  function _ringHitsUnit(state, ring, unit) {
    if (!unit || unit.hp <= 0 || unit.arenaId !== ring.arenaId) return false;
    if (state.round > ring.untilRound) return false;
    var owner = getUnit(state, ring.ownerUid);
    if (!owner || owner.hp <= 0 || owner.arenaId !== ring.arenaId) return false;
    return _unitCells(unit).some(function (c) { return hexDistance(c.x, c.y, owner.x, owner.y) === ring.radius; });
  }
  function _ringDamageTarget(state, ring, target, why) {
    var d = _damageUnit(state, target, ring.damage, ring.side);
    _log(state, '【8号】环形列车' + (why || '') + '命中 ' + target.name + '：' + (d.shieldDamage ? '护盾-' + d.shieldDamage + ' ' : '') + 'HP-' + d.hpDamage + (d.killed ? ' → 击毁' : '（HP ' + target.hp + '/' + target.maxHp + '）'), { type: 'ability', side: ring.side });
    return d;
  }
  function _applyRingImmediate(state, ring) {
    var arena = state.arenas[ring.arenaId];
    if (!arena) return [];
    var out = [];
    arena.units.slice().forEach(function (u) {
      if (!_ringHitsUnit(state, ring, u)) return;
      var d = _ringDamageTarget(state, ring, u, '施放');
      out.push({ uid: u.uid, name: u.name, damage: d.damage, shieldDamage: d.shieldDamage, hpDamage: d.hpDamage, killed: d.killed });
    });
    return out;
  }
  // 普通移动结束在环上 → 只对移动者结算（不因安妮自己移动去伤害别人）。
  function _triggerRingsOnMove(state, unit) {
    var hits = [];
    (state.rings || []).slice().forEach(function (ring) {
      if (!unit || unit.hp <= 0 || ring.arenaId !== unit.arenaId) return;
      if (!_ringHitsUnit(state, ring, unit)) return;
      var d = _ringDamageTarget(state, ring, unit, '移动落环');
      hits.push({ ringId: ring.id, uid: unit.uid, damage: d.damage, shieldDamage: d.shieldDamage, hpDamage: d.hpDamage, killed: d.killed });
    });
    return hits;
  }
  function _sermonBeamSet(state) {
    var m = {};
    (state.beams || []).forEach(function (b) { if (b && b.targetUid != null) m[b.targetUid] = true; });
    return m;
  }
  // 52号反魅惑（v0.66 修正）：
  //   ① 安妮自己被轨道激光锁定：激光展示帝国科技伟力，士兵不受传教影响；
  //   ② 附近 3 格内有敌方指挥车 / 拟造圣骑 / 陆行巡洋舰：指挥车、拟造圣骑鼓舞士气，陆行巡洋舰展示帝国科技。
  //   —— 这三种单位不需要被激光锁定；只有安妮自己的那条看 beam。被魅惑/已不在敌方的该类单位不再提供鼓舞。
  function _sermonBlocked(state, annie, radius) {
    var beams = _sermonBeamSet(state);
    if (beams[annie.uid]) return { blocked: true, reason: '安妮被轨道激光锁定' };
    var arena = state.arenas[annie.arenaId];
    var blockers = [];
    ((arena && arena.units) || []).forEach(function (u) {
      if (!u || u.hp <= 0 || u.uid === annie.uid || u.arenaId !== annie.arenaId) return;
      if (u.side === annie.side) return; // 已被魅惑/友方的不再鼓舞敌方士兵
      if (['concord_cmd', 'concord_paladin', 'concord_landcruiser'].indexOf(u.templateId) < 0) return;
      if (_unitMinDistance(annie, u) > radius) return;
      blockers.push(u);
    });
    if (blockers.length) return { blocked: true, reason: '附近有' + blockers.map(function (u) { return u.name; }).join('、') };
    return { blocked: false, reason: '' };
  }
  // v0.65：高萌联合体全员免疫 52 号魅惑——Apex 阵营（按当前 side 或模板 side；合成人/机器人一律免疫，机器人不会信教）。
  // v0.67：指挥车 / 拟造圣骑 / 陆行巡洋舰本身也不受魅惑（按模板；即使附近反制之外也排除）。
  // 免疫不是反制：不触发 chargeBounty；仅影响可魅惑目标列表（预览与实际共用本过滤）。
  function _isCharmImmune(state, u) {
    if (!u) return false;
    if (u.side === 'apex') return true;
    if (['concord_cmd', 'concord_paladin', 'concord_landcruiser'].indexOf(u.templateId) >= 0) return true;
    var tpl = state && state.content && state.content.units && state.content.units[u.templateId];
    return !!(tpl && tpl.side === 'apex');
  }
  function _sermonCharmTargets(state, annie, radius) {
    var arena = state.arenas[annie.arenaId];
    var out = [];
    ((arena && arena.units) || []).forEach(function (u) {
      if (!u || u.uid === annie.uid || u.arenaId !== annie.arenaId) return;
      if (u.side === annie.side || u.hp <= 0) return;
      if (_isCharmImmune(state, u)) return;
      if (u.structure || u.autoTurret || u.orbitalDefense || u.mission || u.boarded || u.boardedBy || u.cleared) return;
      if (_unitMinDistance(annie, u) > radius) return;
      out.push(u);
    });
    return out;
  }
  function _sermonInfo(state, annie, ab) {
    var radius = ab && ab.radius != null ? Number(ab.radius) : 3;
    var bl = _sermonBlocked(state, annie, radius);
    return { blocked: bl.blocked, reason: bl.reason, targets: _sermonCharmTargets(state, annie, radius), radius: radius };
  }
  function getSermonPreview(state, uid) {
    var annie = getUnit(state, uid);
    if (!annie) return { blocked: false, reason: '', targets: [], radius: 3 };
    var ab = state.content && state.content.abilities && state.content.abilities.railway_sermon52;
    var info = _sermonInfo(state, annie, ab);
    return {
      blocked: info.blocked, reason: info.reason, radius: info.radius,
      targets: info.targets.map(function (u) { return { uid: u.uid, name: u.name, x: u.x, y: u.y }; })
    };
  }
  function _closeRangeMaxOf(unit) {
    var mx = 0;
    (unit.weapons || []).forEach(function (w) {
      var c = _effectiveCloseRangeAccuracy(w);
      var r = c && Number(c.range);
      if (isFinite(r) && r > mx) mx = r;
    });
    return mx;
  }
  function _cellsMinDist(a, b) {
    var best = 99;
    for (var i = 0; i < a.length; i++) for (var j = 0; j < b.length; j++) {
      var d = hexDistance(a[i].x, a[i].y, b[j].x, b[j].y);
      if (d < best) best = d;
    }
    return best;
  }
  // 52号冲锋悬赏：移动成功后按旧/新占格判定；只对敌方步兵、只给移动方 VP；每项至多一次。
  function _applyChargeBountyOnMove(state, unit, fromX, fromY) {
    var out = [];
    if (!unit || unit.hp <= 0 || !unit.infantry) return out;
    var oldCells = _cellsAt(fromX, fromY, unit.footprint);
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      if (!arena || arena.id !== unit.arenaId) return;
      (arena.units || []).slice().forEach(function (annie) {
        if (!annie || annie.hp <= 0 || annie.uid === unit.uid) return;
        if (!(annie.chargeBountyUntil >= state.round)) return;
        if (unit.side === annie.side) return;
        var rMax = _closeRangeMaxOf(unit);
        var oldD = _cellsMinDist(oldCells, _unitCells(annie));
        var newD = _unitMinDistance(unit, annie);
        if (!annie.chargeRewards) annie.chargeRewards = {};
        var rec = annie.chargeRewards[unit.uid] ? annie.chargeRewards[unit.uid] : { close: false, adj: false };
        var gained = 0;
        if (!rec.close && oldD > rMax && newD <= rMax) {
          rec.close = true; gained += 1;
          _log(state, '【52号·冲锋悬赏】' + SIDE_NAMES[unit.side] + '「' + unit.name + '」从抵近射程外冲入（' + oldD + '→' + newD + '，射程 ' + rMax + '），VP+1', { type: 'vp', side: unit.side });
        }
        if (!rec.adj && oldD > 1 && newD <= 1) {
          rec.adj = true; gained += 1;
          _log(state, '【52号·冲锋悬赏】' + SIDE_NAMES[unit.side] + '「' + unit.name + '」冲到安妮相邻（' + oldD + '→' + newD + '），VP+1', { type: 'vp', side: unit.side });
        }
        if (gained > 0) {
          annie.chargeRewards[unit.uid] = rec;
          // 一次移动可同时 close+adj → 一次 +2 VP（gained 可为 2）。
          state.vp[unit.side] += gained;
          if (state.stats[unit.side]) state.stats[unit.side].vp += gained;
          out.push({ anneUid: annie.uid, unitUid: unit.uid, gained: gained, close: rec.close, adj: rec.adj, oldD: oldD, newD: newD });
        }
      });
    });
    return out;
  }
  function _restoreRooted(state, unit, why) {
    if (!unit || !unit.rootedUntilRound || state.round < unit.rootedUntilRound) return false;
    if (unit.rootMoveSaved != null) unit.move = unit.rootMoveSaved;
    unit.rootMoveSaved = null;
    unit.rootedUntilRound = 0;
    _log(state, '【52号】' + unit.name + ' 的固定解除，移动力恢复' + (why ? '（' + why + '）' : ''), { type: 'ability', side: unit.side });
    return true;
  }
  function _railwayEndRound(state) {
    // 35号：先按仍 active 的回血 buff 回血（round <= untilRound），再清理过期护甲/回血 buff。
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      if (!arena) return;
      ((arena.units || []).slice()).forEach(function (u) {
        if (u.hp <= 0) return;
        (u.hpRegenBuffs || []).forEach(function (b) {
          if (!b) return;
          if (b.untilRound != null && state.round > b.untilRound) return;
          var before = u.hp;
          u.hp = Math.min(u.maxHp, u.hp + Math.max(0, Number(b.amount) || 0));
          if (u.hp > before) _log(state, '【' + (b.label || '回血') + '】' + u.name + ' 回合结束恢复 ' + (u.hp - before) + ' HP', { type: 'ability', side: u.side });
        });
        u.armorBuffs = (u.armorBuffs || []).filter(function (b) { return b && b.id && (b.untilRound == null || state.round < b.untilRound); });
        u.hpRegenBuffs = (u.hpRegenBuffs || []).filter(function (b) { return b && b.id && (b.untilRound == null || state.round < b.untilRound); });
      });
    });
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      if (!arena) return;
      ((arena.units || []).slice()).forEach(function (u) {
        // 魅惑到期归还
        if (u.charmedFrom && u.charmedBy && u.charmedUntilRound != null && state.round >= u.charmedUntilRound) _restoreCharmedUnit(state, u, '持续结束');
        // 固定到期恢复移动力
        _restoreRooted(state, u, '持续结束');
        // 冲锋悬赏到期
        if (u.chargeBountyUntil && state.round >= u.chargeBountyUntil) {
          u.chargeBountyUntil = 0;
          u.chargeRewards = {};
          _log(state, '【52号】' + u.name + ' 的冲锋悬赏到期结束', { type: 'ability', side: u.side });
        }
      });
    });
    // 8号环：到期或主人不在/已死 → 移除（当轮移动已结算完毕）。
    if (state.rings && state.rings.length) {
      state.rings = state.rings.filter(function (r) {
        if (!r) return false;
        if (state.round >= r.untilRound) return false;
        var owner = getUnit(state, r.ownerUid);
        if (!owner || owner.hp <= 0 || owner.arenaId !== r.arenaId) return false;
        return true;
      });
    }
  }
  function useAbility(state, uid, abilityId, target) {
    var got = _isActiveUnit(state, uid);
    var outOfTurn = false;
    if (got.error) {
      var ouA = _outOfTurnActor(state, uid, abilityId);
      if (!ouA) return { ok: false, error: got.error };
      got = { unit: ouA };
      outOfTurn = true;
    }
    var unit = got.unit;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return { ok: false, error: '未知技能' };
    var chk = _abilityCheck(state, unit, abilityId);
    if (!chk.ok) return { ok: false, error: chk.reason };
    if (ab.target !== 'self') {
      if (!target) return { ok: false, error: '需要选择目标' };
      if (ab.targetArena === 'anyGround' && target.arenaId && state.arenas[target.arenaId] && (state.arenas[target.arenaId].type === 'orbit' || state.arenas[target.arenaId].type === 'space')) {
        return { ok: false, error: '轨道支援只能打地面/空中，不能打轨道' };
      }
      // v0.46：星跃不能以广域护盾内为终点（起点由 _abilityCheck 拦）。
      if (ab.effect === 'blink' && target.arenaId && state.arenas[target.arenaId] && _pointInWideShield(state, target.arenaId, target.x, target.y)) {
        return { ok: false, error: '「' + (ab.name || '星跃') + '」不能以广域护盾内为终点' };
      }
      if (!_abilityTargetLegal(state, unit, ab, target)) return { ok: false, error: '目标不合法' };
    }
    if (!outOfTurn) _beginActivation(state, unit); // v0.72：开始该单位的激活（out-of-turn 清空舰技能不影响当前激活）
    var apCost = ab.apCost != null ? ab.apCost : 1;
    var cpCost = ab.cpCost || 0;
    var freeWUse = (ab.effect === 'wreckPush' && unit.freeWreckPushWreckId && state.round <= (unit.freeWreckPushUntilRound != null ? unit.freeWreckPushUntilRound : -1)) ? (state.pendingWrecks || []).filter(function (w) { return w.id === unit.freeWreckPushWreckId; })[0] : null;
    if (freeWUse) apCost = 0;
    var arena = state.arenas[unit.arenaId];
    var cx = unit.x, cy = unit.y;
    var result = { ok: true, abilityId: abilityId, effect: ab.effect };
    var clearedStrikeWasDone = false;
    if (ab.effect === 'aim') {
      // v0.73：陆地天使歼击炮「瞄准」——1AP，记录目标与当前朝向/位置；不转向、不移动。
      var au = getUnit(state, target.targetUid);
      if (!au) return { ok: false, error: '瞄准目标不存在' };
      var awi = ab.weaponIndex != null ? Math.floor(Number(ab.weaponIndex)) : 0;
      if (!unit.weapons || !unit.weapons[awi]) return { ok: false, error: '没有可瞄准的武器' };
      if (unit.aim && unit.aim.targetUid === au.uid && unit.aim.weaponIndex === awi) return { ok: false, error: '已经瞄准该目标' };
      var aimBonus = ab.aimBonus != null ? Math.max(0, Number(ab.aimBonus)) : 40;
      unit.aim = { targetUid: au.uid, weaponIndex: awi, bonus: aimBonus, facing: unit.facing, x: unit.x, y: unit.y };
      result.aimed = true; result.targetUid = au.uid; result.targetName = au.name; result.aimBonus = aimBonus; result.weaponIndex = awi;
      _log(state, '【瞄准】' + unit.name + ' 瞄准 ' + au.name + '：下次「' + unit.weapons[awi].name + '」命中 +' + aimBonus + '（跨回合保留；自身转向/移动、目标离开射界或目标被毁即失效；发射后消耗）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'markTarget') {
      var mu = getUnit(state, target.targetUid);
      if (!mu) return { ok: false, error: '标记目标不存在' };
      mu.markedBySide = unit.side;
      mu.markedUntilRound = state.round + (ab.durationRounds != null ? Math.max(0, Math.floor(ab.durationRounds)) : 0);
      mu.markedBonus = ab.markBonus != null ? Math.max(0, Number(ab.markBonus)) : 10;
      result.targetUid = mu.uid; result.marked = true; result.markedUntilRound = mu.markedUntilRound; result.markBonus = mu.markedBonus;
      _log(state, '【标记】' + unit.name + ' 标记了 ' + mu.name + '：' + SIDE_NAMES[unit.side] + ' 对其攻击命中 +' + mu.markedBonus + '（至第 ' + mu.markedUntilRound + ' 轮结束）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'teleportShot') {
      // v0.63：瞬移弹——直接对目标 HP 造成 ab.damage；无视护盾/护甲；不掷命中、不压制、不溅射。
      // v0.67：受步兵单发上限影响（ab.ignoreInfantryCap === true 仅保留给旧快照/特例；当前内容已移除该字段）。
      var tmu = getUnit(state, target.targetUid);
      if (!tmu) return { ok: false, error: '瞬移弹目标不存在' };
      var tDmg = ab.damage != null ? Math.max(0, roundInt(Number(ab.damage))) : 0;
      var tNoShield = ab.ignoreShield !== false;
      var tNoArmor = ab.ignoreArmor !== false;
      var tCap = 0;
      if (ab.ignoreInfantryCap !== true && tmu.infantry) {
        tCap = tmu.infantryDamageCap != null ? tmu.infantryDamageCap : 12;
        if (tCap > 0 && tDmg > tCap) tDmg = tCap;
      }
      var tRes = _damageUnit(state, tmu, tDmg, unit.side, { ignoreShield: tNoShield, ignoreArmor: tNoArmor });
      _addOverdrawResult(result, tmu.uid, tmu.name, tRes, true);
      result.targetUid = tmu.uid;
      result.targetName = tmu.name;
      result.damage = tRes.damage;
      result.shieldDamage = tRes.shieldDamage;
      result.hpDamage = tRes.hpDamage;
      result.killed = !!tRes.killed;
      result.ignoreShield = tNoShield;
      result.ignoreArmor = tNoArmor;
      result.ignoreInfantryCap = ab.ignoreInfantryCap === true;
      result.infantryCap = tCap || undefined;
      result.lockBlood = !!tRes.lockBlood;
      result.lockBloodActive = !!tRes.lockBloodActive;
      _log(state, unit.name + ' 使用「' + ab.name + '」：瞬移弹穿过护盾与装甲命中 ' + tmu.name + '（穿甲/无视护盾，HP-' + tRes.hpDamage + '）' + (tRes.killed ? ' → 击毁' : '（HP ' + tmu.hp + '/' + tmu.maxHp + '）'), { type: 'ability', side: unit.side });
    } else if (ab.effect === 'heal') {
      var heal = ab.heal || 0;
      var before = unit.hp;
      unit.hp = Math.min(unit.maxHp, unit.hp + heal);
      var sh = ab.shield || 0;
      var sbefore = unit.shield;
      if (sh > 0) unit.shield = Math.min(unit.maxShield, unit.shield + sh);
      result.healed = unit.hp - before;
      result.shieldRestored = unit.shield - sbefore;
      _log(state, unit.name + ' 使用「' + ab.name + '」：HP+' + result.healed + (result.shieldRestored ? ' 护盾+' + result.shieldRestored : ''), { type: 'ability', side: unit.side });
    } else if (ab.effect === 'repair') {
      // v0.69：战地抢修——目标须为友方受损可维修单位（见 _isRepairTarget）；恢复 8 HP + 6 护盾，不超上限。
      var rpU = getUnit(state, target.targetUid);
      if (!rpU || !_isRepairTarget(state, rpU, unit, ab)) return { ok: false, error: '抢修目标不合法' };
      var rpHeal = ab.heal != null ? Math.max(0, Math.floor(Number(ab.heal))) : 8;
      var rpShield = ab.shield != null ? Math.max(0, Math.floor(Number(ab.shield))) : 6;
      var rpHp0 = rpU.hp, rpSh0 = rpU.shield || 0;
      rpU.hp = Math.min(rpU.maxHp, rpU.hp + rpHeal);
      if (rpShield > 0) rpU.shield = Math.min(rpU.maxShield || 0, (rpU.shield || 0) + rpShield);
      result.targetUid = rpU.uid;
      result.targetName = rpU.name;
      result.healed = rpU.hp - rpHp0;
      result.shieldRestored = (rpU.shield || 0) - rpSh0;
      _log(state, unit.name + ' 使用「' + ab.name + '」：HP+' + result.healed + (result.shieldRestored ? ' 护盾+' + result.shieldRestored : '') + '（目标 ' + rpU.name + '；HP ' + rpU.hp + '/' + rpU.maxHp + '，护盾 ' + (rpU.shield || 0) + '/' + (rpU.maxShield || 0) + '）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'trainRing') {
      // v0.64 8号：以安妮当前锚点为中心，距离恰好 radius 的环形轨道立即伤害，持续到第 N+durationRounds 轮结束。
      var ringR = ab.radius != null ? Number(ab.radius) : 4;
      var ringDmg = ab.damage != null ? Number(ab.damage) : 8;
      var ringDur = ab.durationRounds != null ? Number(ab.durationRounds) : 2;
      var ring = { id: 'r' + (++state.ringCounter), ownerUid: unit.uid, side: unit.side, arenaId: unit.arenaId, radius: ringR, damage: ringDmg, untilRound: state.round + ringDur };
      if (!state.rings) state.rings = [];
      state.rings.push(ring);
      var ringHits = _applyRingImmediate(state, ring);
      result.ringId = ring.id; result.radius = ring.radius; result.damage = ring.damage; result.untilRound = ring.untilRound;
      result.hitCount = ringHits.length; result.hits = ringHits;
      _log(state, unit.name + ' 使用「' + ab.name + '」：8号环形列车展开（半径 ' + ring.radius + '，持续至第 ' + ring.untilRound + ' 轮结束；立即命中 ' + ringHits.length + ' 个单位）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'umbrella') {
      // v0.64 35号：护甲 buff 与回血 buff 分离；同 id 刷新替换；立即回复 heal。
      var umbDur = ab.durationRounds != null ? Number(ab.durationRounds) : 2;
      var umbUntil = state.round + umbDur;
      var umbArmor = { id: 'railway_umbrella35', label: '35号', bonus: ab.armorBonus != null ? Number(ab.armorBonus) : 20, untilRound: umbUntil };
      var umbRegen = { id: 'railway_umbrella35', label: '35号', amount: ab.hpRegen != null ? Number(ab.hpRegen) : 6, untilRound: umbUntil };
      unit.armorBuffs = (unit.armorBuffs || []).filter(function (b) { return b && b.id !== umbArmor.id; });
      unit.armorBuffs.push(umbArmor);
      unit.hpRegenBuffs = (unit.hpRegenBuffs || []).filter(function (b) { return b && b.id !== umbRegen.id; });
      unit.hpRegenBuffs.push(umbRegen);
      var umbHpBefore = unit.hp;
      var umbHeal = ab.heal != null ? Math.max(0, Number(ab.heal)) : 10;
      unit.hp = Math.min(unit.maxHp, unit.hp + umbHeal);
      result.armorBuff = umbArmor; result.hpRegenBuff = umbRegen; result.untilRound = umbUntil; result.healed = unit.hp - umbHpBefore;
      _log(state, unit.name + ' 使用「' + ab.name + '」：护甲+' + umbArmor.bonus + '，立即恢复 ' + result.healed + ' HP，每轮结束恢复 ' + umbRegen.amount + ' HP（至第 ' + umbUntil + ' 轮结束）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'sermon') {
      // v0.64 52号：固定 + 护甲 + 传教魅惑；反魅惑条件成立时改为冲锋悬赏。
      var serDur = ab.durationRounds != null ? Number(ab.durationRounds) : 2;
      var serUntil = state.round + serDur;
      var serCharmDur = ab.charmDurationRounds != null ? Number(ab.charmDurationRounds) : 1;
      var serBountyDur = ab.chargeBountyDurationRounds != null ? Number(ab.chargeBountyDurationRounds) : 1;
      var serBuff = { id: 'railway_sermon52', label: '52号', bonus: ab.armorBonus != null ? Number(ab.armorBonus) : 8, untilRound: serUntil };
      unit.armorBuffs = (unit.armorBuffs || []).filter(function (b) { return b && b.id !== serBuff.id; });
      unit.armorBuffs.push(serBuff);
      if (unit.rootMoveSaved == null) unit.rootMoveSaved = unit.move;
      unit.move = 0;
      unit.rootedUntilRound = serUntil;
      result.armorBuff = serBuff; result.rootedUntilRound = serUntil;
      var serInfo = _sermonInfo(state, unit, ab);
      result.blocked = serInfo.blocked; result.reason = serInfo.reason; result.radius = serInfo.radius;
      result.targets = serInfo.targets.map(function (u) { return { uid: u.uid, name: u.name, x: u.x, y: u.y }; });
      if (serInfo.blocked) {
        var serBountyUntil = state.round + serBountyDur;
        unit.chargeBountyUntil = serBountyUntil;
        unit.chargeRewards = {};
        result.chargeBountyUntil = serBountyUntil; result.charmed = [];
        _log(state, unit.name + ' 使用「' + ab.name + '」：魅惑无效（' + serInfo.reason + '）；固定/护甲生效，冲锋悬赏至第 ' + serBountyUntil + ' 轮结束', { type: 'ability', side: unit.side });
      } else {
        unit.chargeBountyUntil = 0;
        unit.chargeRewards = {};
        var serCharmUntil = state.round + serCharmDur;
        var serCharmed = [];
        serInfo.targets.forEach(function (tu) {
          tu.charmedFrom = tu.side;
          tu.charmedBy = unit.uid;
          tu.charmedUntilRound = serCharmUntil;
          tu.side = unit.side;
          tu.done = true;
          tu.overwatch = false;
          serCharmed.push({ uid: tu.uid, name: tu.name, from: tu.charmedFrom });
        });
        result.charmed = serCharmed; result.chargeBountyUntil = 0;
        _log(state, unit.name + ' 使用「' + ab.name + '」：固定/护甲生效；魅惑 ' + (serCharmed.length ? serCharmed.map(function (x) { return x.name; }).join('、') : '无目标') + '（至第 ' + serCharmUntil + ' 轮结束归还）', { type: 'ability', side: unit.side });
      }
    } else if (ab.effect === 'blink') {
      unit.x = target.x; unit.y = target.y;
      result.x = target.x; result.y = target.y;
      // v0.64（可选增强）：星跃落到 8号环上同样触发环伤（普通移动为主；只对落点单位本身结算）。
      result.ringHits = _triggerRingsOnMove(state, unit);
      // v0.46：星跃使正在锁定该天使的敌方轨道激光丢失目标（光束移除）。
      var broken = [];
      if (state.beams && state.beams.length) {
        for (var bki = state.beams.length - 1; bki >= 0; bki--) {
          var bkb = state.beams[bki];
          if (bkb && bkb.targetUid === unit.uid && bkb.side !== unit.side) {
            broken.push({ id: bkb.id, side: bkb.side, sourceName: bkb.sourceName, abilityName: bkb.abilityName });
            state.beams.splice(bki, 1);
          }
        }
      }
      if (broken.length) {
        result.brokenBeams = broken;
        _log(state, '【星跃】' + unit.name + ' 跃迁至 (' + target.x + ',' + target.y + ')，敌方「' + (broken[0].abilityName || '轨道激光') + '」丢失目标（光束结束）', { type: 'ability', side: unit.side });
      } else {
        _log(state, unit.name + ' 使用「' + ab.name + '」跃迁至 (' + target.x + ',' + target.y + ')', { type: 'ability', side: unit.side });
      }
    } else if (ab.effect === 'strike') {
      var interceptA = (ab.requiresOrbitalControl && ab.effect === 'strike') ? _orbitalBombardInterceptor(state, unit) : null;
      if (interceptA) {
        interceptA.ap = Math.max(0, (interceptA.ap || 0) - 1);
        result.intercepted = true; result.interceptedBy = interceptA.uid; result.interceptorName = interceptA.name;
        result.affected = 0; result.damage = 0; result.friendlyFire = false;
        state.stats[unit.side].orbitalStrikes += 0;
        _log(state, '【轨道拦截】' + unit.name + ' 的「' + ab.name + '」被轨道上的' + interceptA.name + '拦截（' + interceptA.name + ' AP−1，剩 ' + interceptA.ap + '）；轰炸未落地、无伤害、无弹坑', { type: 'ability', side: unit.side });
      } else {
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
        _addOverdrawResult(result, u.uid, u.name, d, false);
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
      var isOrbitalBarrage = unit.side === 'concord' && (ab.id === 'concord_orbital_strike' || ab.id === 'concord_harbinger_bombard' || ab.name === '轨道轰炸' || ab.name === '轨道齐射');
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
      }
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
      result.overdrawAny = !!tick.overdrawAny;
      result.overdrawTargets = tick.overdrawTargets || [];
      if (ab.requiresOrbitalControl) state.stats[unit.side].orbitalLasers += 1;
    } else if (ab.effect === 'boardShip') {
      // v0.53 跳帮：2AP，进入“剩余 HP < 最大HP×1/4”的邻近敌方战舰；不再要求天使累计近战伤害。
      // 舰被清空并转归天使一方（AP 固定 1），天使脱离并结束激活；立即按击沉给 VP；贴边则立即撤离加 VP。
      var bShip = arena.units.filter(function (u) { return u.uid === target.targetUid; })[0];
      if (!bShip || bShip.side === unit.side || !bShip.ship || bShip.hp <= 0 || bShip.cleared) return { ok: false, error: '目标不是可跳帮的舰' };
      if (bShip.boardedBy) return { ok: false, error: '该舰已被跳帮' };
      var bTh = ab.threshold != null ? ab.threshold : 0.25;
      if (!(((bShip.maxHp || 0) - (bShip.hp || 0)) > (bShip.maxHp || 0) * bTh)) return { ok: false, error: '目标已损失 HP 必须高于其最大HP的 1/4（当前已损失 ' + Math.max(0, (bShip.maxHp || 0) - (bShip.hp || 0)) + '/' + bShip.maxHp + '）' };
      if (_unitMinDistance(unit, bShip) > (ab.range != null ? ab.range : 1)) return { ok: false, error: '不在跳帮距离内' };
      var bOrigin = { x: unit.x, y: unit.y };
      var cap = _captureShipByBoarding(state, unit, bShip, ab, bOrigin);
      result.targetUid = bShip.uid; result.boarded = true; result.captured = true; result.cleared = true; result.shipName = cap.shipName;
      result.captureVP = cap.vp; result.escaped = cap.escaped || null; result.captureEscape = cap.escaped || null;
      result.captureBonusVP = cap.escaped ? cap.escaped.bonusVP : 0;
      result.releasedAt = cap.releasedAt || null;
      var bWon = checkVictory(state);
      finishActivation(state, unit);
      result.winner = state.winner || null;
      if (bWon) result.victory = true;
    } else if (ab.effect === 'evasionBuff') {
      // v0.28「过载机动」：2AP，闪避 +evasionBonus（55→95），持续到施放轮 +durationRounds 结束（当轮余下 + 下一轮整轮）。
      var eb = ab.evasionBonus != null ? Number(ab.evasionBonus) : 40;
      var ebDur = ab.durationRounds != null ? Math.max(0, Math.floor(ab.durationRounds)) : 1;
      unit.evasionBuffBonus = eb;
      unit.evasionBuffUntil = state.round + ebDur;
      result.evasionBonus = eb;
      result.untilRound = unit.evasionBuffUntil;
      _log(state, unit.name + ' 使用「' + ab.name + '」：闪避 +' + eb + '（至第 ' + unit.evasionBuffUntil + ' 轮结束）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'rangeDebuff') {
      // v0.43「精神干扰」：以自身为中心 radius 内的敌方单位，武器射程 ×rangeMultiplier（向下取整、最低 minWeaponRange），至 round+durationRounds 结束；刷新不叠层。
      var rjAr = state.arenas[unit.arenaId];
      var rjRadius = ab.radius != null ? Math.max(0, Number(ab.radius)) : 0;
      var rjMult = ab.rangeMultiplier != null ? Math.max(0.01, Math.min(1, Number(ab.rangeMultiplier))) : 0.5;
      var rjMin = ab.minWeaponRange != null ? Math.max(0, Math.floor(Number(ab.minWeaponRange))) : 1;
      var rjDur = ab.durationRounds != null ? Math.max(0, Math.floor(Number(ab.durationRounds))) : 1;
      var rjUntil = state.round + rjDur;
      var rjAffected = [];
      (rjAr.units || []).forEach(function (e) {
        if (e.hp <= 0 || e.side === unit.side) return;
        if (ab.affects && ab.affects !== 'enemies') return;
        if (_unitMinDistance(unit, e) > rjRadius) return;
        e.rangeDebuffUntilRound = rjUntil;
        e.rangeDebuffFactor = rjMult;
        e.rangeDebuffMinRange = rjMin;
        rjAffected.push({ uid: e.uid, name: e.name });
      });
      result.affected = rjAffected; result.untilRound = rjUntil; result.radius = rjRadius; result.rangeMultiplier = rjMult; result.minWeaponRange = rjMin;
      _log(state, '【精神干扰】' + unit.name + ' 释放「' + ab.name + '」：半径 ' + rjRadius + ' 内 ' + rjAffected.length + ' 个敌方单位武器射程 ×' + rjMult + '（向下取整，最低 ' + rjMin + '；至第 ' + rjUntil + ' 轮结束；刷新不叠层）', { type: 'ability', side: unit.side });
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
      _log(state, '【断点】' + unit.name + ' 破坏「' + (sabObj.name || sabObj.id) + '」：据点受损（仍可占领，收益减半至 ' + _objectiveVp(sabObj) + ' VP），' + SIDE_NAMES[unit.side] + ' VP+' + sabVP + '（当前 VP ' + _vpText(state) + '）', { type: 'vp', side: unit.side });
      result.objectiveId = sabObj.id;
      result.destroyed = true;
      result.vp = sabVP;
    } else if (ab.effect === 'deployTurret') {
      // v0.35：布置自动炮塔——消耗 1 充能，在相邻空格生成炮塔；不改地形（舰骸保留，炮塔按该格吃掩体）。
      var dArena = state.arenas[target.arenaId || unit.arenaId];
      var turretId = _salvageTurretId(ab);
      var turretTpl = state.content.units && state.content.units[turretId];
      if (!dArena || !turretTpl) return { ok: false, error: '无法生成自动炮塔' };
      var dCost = ab.chargeCost != null ? Math.max(0, Math.floor(ab.chargeCost)) : 1;
      if ((unit.charge || 0) < dCost) return { ok: false, error: '没有充能（需先用「废物利用」补充）' };
      var turret = _makeUnit(state, dArena, turretId, { side: unit.side, x: target.x, y: target.y, facing: unit.facing, domain: 'ground' });
      // v0.43：布置后自动处于警戒模式（不花 AP；自动炮塔不主动行动，每回合开始也会自动回到警戒）。
      turret.done = true; turret.ap = 0; turret.overwatch = true;
      dArena.units.push(turret);
      unit.charge = Math.max(0, (unit.charge || 0) - dCost);
      var coverT = _getTerrainDef(state, dArena, target.x, target.y);
      var coverN = coverT && isNum(coverT.cover) ? coverT.cover : 0;
      result.turretUid = turret.uid; result.turretName = turret.name; result.x = target.x; result.y = target.y; result.cover = coverN; result.charge = unit.charge;
      _log(state, unit.name + ' 使用「' + ab.name + '」：在 (' + target.x + ',' + target.y + ') 布置「' + turret.name + '」（HP' + turret.hp + ' / 甲' + turret.armor + (coverN > 0 ? ' / 掩体' + coverN : '') + '；充能 ' + unit.charge + '/' + (unit.chargeMax || 0) + '；每回合开始自动开火一次）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'salvageCharge') {
      // v0.35：废物利用——回收舰骸零件，+1 充能（上限 3）；舰骸保留，可反复回收。
      var sGain = ab.chargeGain != null ? Math.max(0, Math.floor(ab.chargeGain)) : 1;
      var sBefore = unit.charge || 0;
      unit.charge = Math.min(unit.chargeMax || 0, sBefore + sGain);
      result.charge = unit.charge; result.chargeGain = unit.charge - sBefore; result.x = target.x; result.y = target.y;
      _log(state, unit.name + ' 使用「' + ab.name + '」：从 (' + target.x + ',' + target.y + ') 的舰骸回收零件，充能 +' + (unit.charge - sBefore) + '（' + unit.charge + '/' + (unit.chargeMax || 0) + '；舰骸保留）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'moveBoost') {
      // v0.35：开足马力——+2 移动专用 AP；额外移动 AP 未用完前闪避 +evasionBonus；不跨回合。
      var boostAP = ab.moveAP != null ? Math.max(1, Math.floor(ab.moveAP)) : 2;
      var boostEv = ab.evasionBonus != null ? Math.max(0, Number(ab.evasionBonus)) : 20;
      unit.moveBonusAP = boostAP;
      unit.moveBonusEvasion = boostEv;
      result.moveBonusAP = boostAP; result.evasionBonus = boostEv;
      _log(state, unit.name + ' 使用「' + ab.name + '」：额外移动 AP+' + boostAP + '（只用于移动）、闪避 +' + boostEv + '（额外移动 AP 用完前；剩余 ' + boostAP + '）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'launchFighter') {
      // v0.36：航母主动放飞 1 架（2AP/每回合1次）；新机本回合可行动。
      var cArena = state.arenas[unit.arenaId];
      var fTplId = unit.fighterTemplate || 'concord_spacefighter';
      var fTpl = state.content.units && state.content.units[fTplId];
      if (!cArena || !fTpl) return { ok: false, error: '无法放飞空天战机' };
      if (!(unit.hangar > 0)) return { ok: false, error: '机库已空（没有可放飞的战机）' };
      var fSpot = _carrierLaunchSpot(state, unit, fTpl);
      if (!fSpot) return { ok: false, error: '航母周围 1–2 格没有空位放飞' };
      var nf = _makeUnit(state, cArena, fTplId, { side: unit.side, x: fSpot.x, y: fSpot.y, facing: unit.facing });
      nf.ap = _maxAPFor(state, nf); nf.done = false; nf.moved = false; nf.moveCount = 0; nf.shipFreeMovesUsed = 0;
      nf.weaponUsed = nf.weapons.map(function () { return false; });
      cArena.units.push(nf);
      unit.hangar -= 1;
      result.fighterUid = nf.uid; result.fighterName = nf.name; result.x = fSpot.x; result.y = fSpot.y; result.hangar = unit.hangar;
      _log(state, '【航母释放】' + unit.name + ' 使用「' + ab.name + '」放飞 ' + nf.name + ' 至 (' + fSpot.x + ',' + fSpot.y + ')（机库剩 ' + unit.hangar + '；新机本回合可行动）', { type: 'ability', side: unit.side });
    } else if (ab.effect === 'wreckPush') {
      var wreck = null;
      var destArenaId = unit.arenaId;
      if (ab.requiresWreckAdjacent) {
        // v0.40：从“与天使同战场相邻”的留原地残骸里选一具（target.wreckId 优先，否则最近），推到目标地面战场。
        var adjW = _adjacentWrecks(state, unit, ab.wreckRange != null ? ab.wreckRange : 1);
        if (!adjW.length) return { ok: false, error: '旁边没有舰骸（需与残骸相邻才能推动）' };
        // v0.44：免费星陨之手优先且只推被跳帮舰产生的那具残骸。
        if (freeWUse && adjW.indexOf(freeWUse) >= 0) wreck = freeWUse;
        if (!wreck && target.wreckId) wreck = adjW.filter(function (w) { return w.id === target.wreckId; })[0] || null;
        if (!wreck) { var bestD = 999; adjW.forEach(function (w) { var d = _wreckMinDistToUnit(state, unit, w); if (d < bestD) { bestD = d; wreck = w; } }); }
        destArenaId = target.arenaId || unit.arenaId;
        if (destArenaId === unit.arenaId && (arena.type === 'orbit' || arena.type === 'space')) {
          // 天使在轨道/太空时，target.arenaId 应为地面战场；没给就找第一个地面战场
          var groundIds = state.arenaOrder.filter(function (id) { var a = state.arenas[id]; return a && a.type !== 'orbit' && a.type !== 'space'; });
          destArenaId = groundIds[0] || destArenaId;
        }
        if (!state.arenas[destArenaId] || state.arenas[destArenaId].type === 'orbit' || state.arenas[destArenaId].type === 'space') return { ok: false, error: '只能砸向地面战场' };
        var wIdx = state.pendingWrecks.indexOf(wreck);
        if (wIdx >= 0) state.pendingWrecks.splice(wIdx, 1);
      } else if (ab.requiresWreckToken) {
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
        label: '「' + ab.name + '」' + (ab.requiresWreckAdjacent ? '把舰骸「' + wreck.name + '」砸向' : (ab.requiresWreckToken ? '把舰骸「' + wreck.name + '」砸向' : '推动坠舰「' + wreck.name + '」'))
      });
      state.stats[unit.side].wrecksPushed += 1;
      if (freeWUse && wreck.id === freeWUse.id) {
        unit.freeWreckPushWreckId = null; unit.freeWreckPushUntilRound = -1; result.freeWreckPush = true;
        _log(state, '【跳帮】' + unit.name + ' 用免费「星陨之手」把被跳帮舰的残骸「' + wreck.name + '」砸向地面（0 AP，一次）', { type: 'ability', side: unit.side });
      }
      result.wreckId = wreck.id;
      result.wreckName = wreck.name;
      result.affected = imp && imp.affected != null ? imp.affected : (result.affected || 0);
      result.overdrawAny = !!(imp && imp.overdrawAny);
      result.overdrawTargets = (imp && imp.overdrawTargets) || [];
    } else if (ab.effect === 'clearedShipStrike') {
      var csArenaId = target.arenaId || '';
      var csArena = state.arenas[csArenaId];
      if (!csArena || csArena.type === 'orbit' || csArena.type === 'space') return { ok: false, error: '只能砸向地面战场' };
      var csAngel = ab.requiresAngel ? _adjacentAngelForClearedShip(state, unit, ab) : null;
      if (ab.requiresAngel && !csAngel) return { ok: false, error: '同战场 1 格内没有可协助的天使之羽' };
      clearedStrikeWasDone = !!unit.done;
      var csFrom = state.arenas[unit.arenaId];
      if (csFrom) { var csI = csFrom.units.indexOf(unit); if (csI >= 0) csFrom.units.splice(csI, 1); }
      _clearEntangledByUnit(state, unit.uid);
      unit.spentAsClearedShip = true; unit.spentAsClearedShipRound = state.round;
      var csSide = unit.side;
      var csSt = state.stats[csSide] || (state.stats[csSide] = {});
      csSt.losses = (csSt.losses || 0) + 1;
      csSt.clearedShipStrikes = (csSt.clearedShipStrikes || 0) + 1;
      var csLabel = ab.requiresAngel
        ? '【清空舰】附近天使之羽用陨星之手把被清空的「' + unit.name + '」'
        : '【清空舰】被清空的「' + unit.name + '」全速冲地';
      var csImp = _resolveWreckImpact(state, unit, csArenaId, target.x, target.y, {
        affects: ab.affects || 'all',
        casterSide: csSide, killerSide: csSide,
        damage: ab.damage != null ? ab.damage : 40,
        damageByDistance: ab.damageByDistance || null,
        directRadius: ab.directRadius != null ? ab.directRadius : 1,
        impactRadius: ab.impactRadius != null ? ab.impactRadius : 3,
        terrainRadius: ab.terrainRadius != null ? ab.terrainRadius : 2,
        terrain: ab.terrain || 'wreck',
        label: csLabel
      });
      result.clearedShipStrike = true;
      result.clearedShipDive = !ab.requiresAngel;
      result.clearedShipThrow = !!ab.requiresAngel;
      result.shipUid = unit.uid; result.shipName = unit.name;
      result.targetArenaId = csArenaId; result.target = { x: target.x, y: target.y };
      result.affected = csImp && csImp.affected != null ? csImp.affected : 0;
      result.overdrawAny = !!(csImp && csImp.overdrawAny);
      result.overdrawTargets = (csImp && csImp.overdrawTargets) || [];
      result.clearedShipLoss = 1; result.noKillVP = true;
      if (ab.requiresAngel) _log(state, '【清空舰】' + (csAngel ? csAngel.name : '附近的天使之羽') + ' 释放陨星之手，把已无 AP 的被清空战舰「' + unit.name + '」砸向 ' + (csArena.name || csArenaId), { type: 'ability', side: csSide });
    } else {
      return { ok: false, error: '未知技能效果：' + ab.effect };
    }
    // 扣费（放在效果成功后）
    if (cpCost > 0) state.cp[unit.side] -= cpCost;
    unit.ap = Math.max(0, unit.ap - apCost);
    unit.nextMeleeDiscount = 0; // v0.27：技能也是一次行动 → 移动后的近战折扣被消耗
    unit.cooldowns[abilityId] = ab.cooldown || 0;
    unit.roundUses[abilityId] = (unit.roundUses[abilityId] || 0) + 1; // v0.36：每回合使用次数累计
    if (unit.hp <= 0) {
      _clearActingPhase(state); // v0.72：施放者自伤阵亡 → 清空当前激活
      if (!checkVictory(state)) { state.activeSide = otherSide(state, state.activeSide); advanceTurn(state); }
      return result;
    }
    // v0.56：清空舰冲地/被砸地后已经离开战场；若它本回合还没结束激活，则补结束；已结束的清空舰（1 CP 借陨星之手）不动行动权。
    if (ab.effect === 'clearedShipStrike') {
      unit.done = true;
      postAction(state, unit);
      if (!state.winner && !clearedStrikeWasDone) finishActivation(state, unit);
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
    if (!freeMove && (unit.ap + (unit.moveBonusAP || 0)) < apCost) return { ok: false, error: '行动点不足（移动需要 ' + apCost + ' AP；额外移动 AP ' + (unit.moveBonusAP || 0) + '）' };
    var plan = _movePlan(state, unit, x, y);
    if (plan.error) return { ok: false, error: plan.error };
    _beginActivation(state, unit);
    if (unit.aim) _clearAim(state, unit, '自身移动');
    // v0.39：机器人主动移动 → 放开它缠住的所有目标（纠缠解除）。
    _clearEntangledByUnit(state, unit.uid);
    var arena = state.arenas[unit.arenaId];
    _log(state, unit.name + ' 从 (' + unit.x + ',' + unit.y + ') 移动至 (' + x + ',' + y + ')' + (freeMove ? '（战舰首移免费）' : ((unit.moveBonusAP || 0) > 0 ? '（开足马力 AP-' + Math.min(unit.moveBonusAP, apCost) + '）' : '（AP-' + apCost + '）')), { type: 'move', side: unit.side });
    var from = { x: unit.x, y: unit.y };
    // v0.17：战机记录本次激活起点（接近加成）；本次移动远离的敌方单位进入 awayFrom（直到下次移动）。
    if (unit.fighter && !unit.moveStart) unit.moveStart = { x: from.x, y: from.y };
    var survived = true;
    for (var i = 1; i < plan.path.length; i++) {
      var stepFromX = unit.x, stepFromY = unit.y;
      unit.x = plan.path[i].x;
      unit.y = plan.path[i].y;
      // v0.39：先结算纠缠（被缠住单位远离 → 机器人高精度反应；顶替其普通警戒），再结算普通警戒。
      _triggerEntangleReactions(state, unit, stepFromX, stepFromY);
      if (unit.hp <= 0) { survived = false; break; }
      _triggerOverwatch(state, unit);
      if (unit.hp <= 0) { survived = false; break; }
    }
    if (survived) {
      // v0.51：移动途中警戒击杀触发的死亡生成（如妖灵→铁壁守卫）可能占住移动的终点/路径格；
      // 移动结束后把这类新生成单位就近挪到合法空格，避免同层叠格。
      var moverCells = _unitCells(unit);
      for (var sui = 0; sui < arena.units.length; sui++) {
        var spu = arena.units[sui];
        if (!spu || spu === unit || !spu.spawnedOnDeath || spu.hp <= 0) continue;
        if (spu.arenaId !== unit.arenaId) continue;
        var spCells = _unitCells(spu);
        var clash = spCells.some(function (c) { return moverCells.some(function (m) { return m.x === c.x && m.y === c.y; }); });
        if (!clash) continue;
        var spFp = spu.footprint || [[0, 0]];
        var bestPos = null, bestD = 999;
        for (var sy2 = 0; sy2 < arena.height; sy2++) for (var sx2 = 0; sx2 < arena.width; sx2++) {
          var d2 = hexDistance(unit.x, unit.y, sx2, sy2);
          if (d2 > 5 || d2 >= bestD) continue;
          if (!_canPlaceUnit(state, arena, sx2, sy2, spu.side, spFp.length, spu.domain, spu.uid, spFp)) continue;
          bestPos = { x: sx2, y: sy2 }; bestD = d2;
        }
        if (bestPos) {
          spu.x = bestPos.x; spu.y = bestPos.y;
          _log(state, '【占位】' + spu.name + ' 避开移动后的' + unit.name + '，就近落到 (' + bestPos.x + ',' + bestPos.y + ')', { type: 'info', side: spu.side });
        }
      }
      unit.facing = plan.dirs[plan.dirs.length - 1];
      if (unit.turret) _autoFaceTurret(state, unit); // 坦克炮塔：移动后自动转向（一发可杀/高威胁目标）
      _validateAims(state, unit, plan.path); // v0.73：目标移动路径任一点离开射界 → 瞄准失效
      // v0.26：移动消耗 AP（战舰前 N 次免费）；本回合可移动多次，moved 仅表示「本回合已移动」（重武器 steadyAim / 战机接近判定用）。
      // v0.35：开足马力——优先扣额外移动 AP（只用于移动）；扣完前闪避加成仍生效。
      var usedBonus = 0;
      if (freeMove) unit.shipFreeMovesUsed = (unit.shipFreeMovesUsed || 0) + 1;
      else if (apCost > 0 && (unit.moveBonusAP || 0) > 0) {
        usedBonus = Math.min(unit.moveBonusAP, apCost);
        unit.moveBonusAP -= usedBonus;
        var remainAp = apCost - usedBonus;
        if (remainAp > 0) unit.ap = Math.max(0, unit.ap - remainAp);
      } else unit.ap = Math.max(0, unit.ap - apCost);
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
      var res = { ok: true, unitUid: unit.uid, from: from, to: { x: x, y: y }, facing: unit.facing, cost: plan.cost, enemyPassCells: plan.enemyPassCells || 0, apCost: apCost - usedBonus, bonusApCost: usedBonus, moveBonusAPLeft: unit.moveBonusAP || 0, free: freeMove, ap: unit.ap, moveCount: unit.moveCount, nextMeleeDiscount: unit.nextMeleeDiscount };
      // v0.53：清空舰被开到地图边缘（占格碰边）→ 立即撤离、被控制方夺走并加撤离奖励；本次激活结束。
      var capEsc = _checkCaptureEscape(state, unit);
      if (capEsc) {
        res.escaped = true; res.captureEscape = capEsc; res.captureBonusVP = capEsc.bonusVP;
        var capWon = checkVictory(state);
        finishActivation(state, unit);
        res.winner = state.winner || null; if (capWon) res.victory = true;
        return res;
      }
      // v0.74：运输舰任务——黑棱控制的运输舰抵达下边缘 → 撤离 + 地面增援（不是被夺走的清空舰）。
      var trEsc = _checkTransportExit(state, unit);
      if (trEsc) {
        res.escaped = true; res.transportExit = true; res.transportEscape = trEsc;
        var trWon = checkVictory(state);
        finishActivation(state, unit);
        res.winner = state.winner || null; if (trWon) res.victory = true;
        return res;
      }
      // v0.64：52号冲锋悬赏先于 8号环伤结算（环伤致死也保留已得 VP）；随后只对移动者触发环伤。
      res.chargeBounty = _applyChargeBountyOnMove(state, unit, from.x, from.y);
      res.ringHits = _triggerRingsOnMove(state, unit);
      res.hpAfter = unit.hp;
      res.ringKilled = unit.hp <= 0;
      postAction(state, unit);
      res.winner = state.winner || null;
      return res;
    }
    // 死在路上
    _clearActingPhase(state); // v0.72：行动者在移动途中阵亡/撤退 → 结束本次激活，避免 activationUid 残留卡住
    if (!checkVictory(state)) { state.activeSide = otherSide(state, state.activeSide); advanceTurn(state); }
    return { ok: true, unitUid: unit.uid, from: from, to: { x: unit.x, y: unit.y }, died: true, enemyPassCells: plan.enemyPassCells || 0 };
  }
  function rotateUnit(state, uid, facing) {
    var got = _isActiveUnit(state, uid);
    if (got.error) return { ok: false, error: got.error };
    var unit = got.unit;
    facing = Number(facing);
    if (!(facing >= 0 && facing <= 5)) return { ok: false, error: '朝向必须为 0~5' };
    if (facing === unit.facing) return { ok: false, error: '已经朝向该方向' };
    _beginActivation(state, unit);
    if (unit.aim) _clearAim(state, unit, '自身转向');
    unit.facing = facing;
    unit.nextMeleeDiscount = 0; // v0.27：转向也是一次行动 → 移动后的近战折扣被消耗
    // v0.8：转向不消耗 AP，改为本次激活内命中 -15。
    unit.turnPenalty = 15;
    _log(state, unit.name + ' 转向 ' + dirName(facing) + '（本次激活命中 -15）', { type: 'move', side: unit.side });
    postAction(state, unit);
    return { ok: true, facing: facing, hitPenalty: 15 };
  }
  // v0.32：「借过一下」——攻击后穿过目标落到对侧：从目标锚点沿攻击方向逐格走，跳过目标所占格，
  // 取第一个合法落点（界内/地形可入/无同层其他单位）；最多找 8 格；找不到则只攻击不穿过。
  // 不耗 AP、不触发警戒、不算“移动”动作（不改 moved/朝向）；位置直接落位。
  function _passThroughAfterAttack(state, attacker, target) {
    var arena = state.arenas[attacker.arenaId];
    if (!arena || !target) return { moved: false, reason: '无目标' };
    var from = { x: attacker.x, y: attacker.y };
    var d = directionBetween(attacker.x, attacker.y, target.x, target.y);
    var targetCells = _unitCells(target);
    var fp = attacker.footprint || [[0, 0]];
    var cx = target.x, cy = target.y;
    for (var k = 1; k <= 8; k++) {
      var nb = neighbor(cx, cy, d); cx = nb.x; cy = nb.y;
      if (cx < 0 || cy < 0 || cx >= arena.width || cy >= arena.height) break;
      var inside = false;
      for (var ti = 0; ti < targetCells.length; ti++) if (targetCells[ti].x === cx && targetCells[ti].y === cy) { inside = true; break; }
      if (inside) continue;
      if (_canPlaceUnit(state, arena, cx, cy, attacker.side, fp.length, attacker.domain, attacker.uid, fp)) {
        attacker.x = cx; attacker.y = cy;
        _log(state, '【借过一下】' + attacker.name + ' 穿过 ' + target.name + '，落到 (' + cx + ',' + cy + ')（不耗 AP、不触发警戒）', { type: 'move', side: attacker.side });
        return { moved: true, x: cx, y: cy, from: from, dir: d, steps: k };
      }
    }
    return { moved: false, from: from, dir: d, reason: '对侧无合法落点' };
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
    if (weapon.overwatchOnly) return { ok: false, error: '该武器只能警戒射击，不能主动开火' };
    if (unit.weaponUsed[wi] && !weapon.unlimited) return { ok: false, error: '该武器本次激活已使用' };
    if (!_hasAmmo(unit, wi)) return { ok: false, error: '该武器弹药已耗尽' };
    if (_weaponOnCooldown(state, unit, wi)) return { ok: false, error: '该武器冷却中（下一轮才能再射击）' };
    var acAtk = _attackAPCost(state, unit, weapon);
    var apCost = acAtk.cost;
    if (unit.ap < apCost) return { ok: false, error: '行动点不足' };
    if (!_weaponCanHit(state, arena, unit, weapon, target)) return { ok: false, error: '目标不在射程/射界/视线内' };
    _validateAims(state); // v0.73：开火前再核一次瞄准（目标是否离开过射界等）
    _beginActivation(state, unit);
    // v0.14：unlimited 武器（Angel 近战）只要还有 AP 就能重复使用，不设 weaponUsed。
    if (!weapon.unlimited) unit.weaponUsed[wi] = true;
    var adjAtkPen = _adjacentRangedPenalty(state, unit, target, weapon);
    var res = _applyAttack(state, unit, target, wi, {});
    // v0.73：发射天使歼击炮后消耗本次瞄准（无论命中/是否打原目标；只打自卫机枪不消耗）。
    if (res && res.ok && unit.aim && unit.aim.weaponIndex === wi) {
      unit.aim = null;
      res.aimConsumed = true;
    }
    unit.ap = Math.max(0, unit.ap - apCost);
    unit.nextMeleeDiscount = 0; // v0.27：本次攻击就是“移动后的下一次行动”；无论是否近战，折扣在此消耗
    if (res && res.ok) {
      res.apCost = apCost; res.baseApCost = acAtk.baseCost; res.meleeDiscount = acAtk.discount;
      res.adjacentRangedPenalty = adjAtkPen;
    }
    // v0.32：借过一下——命中且天使存活 → 穿过目标到对侧（不耗 AP/不触发警戒；目标被击毁也照常穿）
    if (res && res.ok && weapon.passThrough && res.hit && unit.hp > 0) {
      var actualTarget = getUnit(state, res.hitTargetUid || target.uid) || target;
      res.passThrough = _passThroughAfterAttack(state, unit, actualTarget);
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
    _beginActivation(state, unit);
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
    _beginActivation(state, unit); // v0.72：转场也是本激活内的行动（跨战场时 actingUid 连续行动）
    var arenaChanged = choice.arenaId !== unit.arenaId;
    // v0.29：任何形态/层间转场（ground↔air / air↔space / ground↔space 等，经过空中）→ 武器级永警戒的防空导弹自动打一发；
    // 不需要防空车开普通警戒。去太空（ground→space、air→space）在离开原战场前用原战场、原位置；其余切换后用目标战场、新位置。
    var transitKind = (from !== toDomain) ? (from + '>' + toDomain) : null;
    var transitOverwatch = [];
    if (transitKind && toDomain === 'space') {
      transitOverwatch = _transitMissileOverwatch(state, unit);
      if (unit.hp <= 0) {
        _clearActingPhase(state); // v0.72：转场途中被防空导弹击毁 → 清空当前激活
        if (!checkVictory(state)) { state.activeSide = otherSide(state, state.activeSide); advanceTurn(state); }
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
    unit.switchedThisActivation = true; // v0.52：本次激活已转场（AI 不再同一激活反复转场；结束/新阶段清零）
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
        _clearActingPhase(state); // v0.72：转场途中被防空导弹击毁 → 清空当前激活
        if (!checkVictory(state)) { state.activeSide = otherSide(state, state.activeSide); advanceTurn(state); }
        return { ok: true, unitUid: unit.uid, fromDomain: from, toDomain: toDomain, arenaId: unit.arenaId, x: unit.x, y: unit.y, cost: cost, arenaChanged: arenaChanged, died: true, transitOverwatch: transitOverwatch };
      }
    }
    var result = { ok: true, unitUid: unit.uid, fromDomain: from, toDomain: toDomain, arenaId: unit.arenaId, x: unit.x, y: unit.y, cost: cost, arenaChanged: arenaChanged, transitOverwatch: transitOverwatch };
    if (arenaChanged) {
      // v0.51：跨场转场不再结束激活。临时把阶段切到目标战场，让该单位在目的地继续用剩余 AP 行动；
      // 激活结束/死亡时恢复原阶段（原阶段的其他单位继续，目的地阶段若尚未到则本回合跳过该单位）。
      if (!state.phaseReturn) state.phaseReturn = { phase: state.phase, phaseIndex: state.phaseIndex };
      var origIdx = state.phaseReturn.phaseIndex;
      var destIdx = state.arenaOrder.indexOf(choice.arenaId);
      if (destIdx > origIdx) {
        unit.skipPhaseRound = unit.skipPhaseRound || {};
        unit.skipPhaseRound[choice.arenaId] = state.round;
      }
      state.phase = choice.arenaId;
      state.phaseIndex = destIdx;
      state.actingUid = unit.uid;
      postAction(state, unit);
    } else {
      postAction(state, unit);
    }
    return result;
  }
  // v0.51：结束“转场后连续行动”时把阶段恢复到转场前的阶段。
  function _clearActingPhase(state) {
    if (state.phaseReturn) {
      state.phase = state.phaseReturn.phase;
      state.phaseIndex = state.phaseReturn.phaseIndex;
      state.phaseReturn = null;
    }
    state.actingUid = null;
    // v0.72：阶段恢复/胜负/行动者死亡/结束激活 → 清空当前激活与暂存状态。
    state.activationUid = null;
    state.splitHold = null;
  }
  function endActivation(state, uid) {
    if (state.winner) return { ok: true, winner: state.winner };
    var unit = getUnit(state, uid);
    if (!unit) return { ok: false, error: '单位不存在' };
    if (state.actingUid && state.actingUid !== uid) return { ok: false, error: '当前是转场单位的连续行动，不能结束其他单位' };
    if (_activationLockOn(state) && state.activationUid && state.activationUid !== uid) {
      var curEnd = getUnit(state, state.activationUid);
      return { ok: false, error: '当前正在激活「' + (curEnd ? curEnd.name : '其他单位') + '」；请先结束' + (curEnd && curEnd.splitActivation ? '/暂存待命' : '') + '其激活' };
    }
    if (_activationLockOn(state) && state.splitHold && state.splitHold.uid === uid) return { ok: false, error: '该单位已暂存待命；请先激活另一支己方单位' };
    if (unit.arenaId !== state.phase) return { ok: false, error: '只能结束当前战场单位的行动' };
    if (unit.side !== state.activeSide) return { ok: false, error: '不是该方单位' };
    if (unit.done) return { ok: false, error: '该单位本阶段已行动完毕' };
    finishActivation(state, unit);
    return { ok: true };
  }
  function postAction(state, unit) {
    if (state.winner) return;
    _validateAims(state); // v0.73：每次行动后核对瞄准（目标出射界/炮车被推/目标被毁等）
    if (checkVictory(state)) { _clearActingPhase(state); return; }
    // v0.36：行动者被自己的范围伤害/反击打死（如灵能者星火术自伤）→ 交还行动权；否则最后一个单位自爆后
    // 会卡在“当前行动方没有可行动单位”的非终局状态。
    if (unit && unit.hp <= 0) {
      _clearActingPhase(state);
      state.activeSide = otherSide(state, state.activeSide);
      advanceTurn(state);
      return;
    }
    // v0.26：AP 用尽后——已移动（无免费舰移）或没有任何 0AP 行动 → 自动结束；未移动且有 0AP 行动（委以重任/0AP 转场）→ 保留激活。
    // v0.35：还有开足马力的额外移动 AP 时，不自动结束（即使普通 AP=0 且已移动）。
    if (unit && !unit.done && unit.ap <= 0 && (unit.moveBonusAP || 0) <= 0 && !_hasFreeMove(state, unit)) {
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
      unit.switchedThisActivation = false; // v0.52：激活结束清零
      // v0.35：开足马力的剩余额外移动 AP / 闪避加成随激活结束清零（不跨回合）。
      unit.moveBonusAP = 0; unit.moveBonusEvasion = 0;
      // v0.29：武器级永警戒（防空导弹）结束自己激活后重新装填（与战舰永警戒同口径）；普通 overwatch 不因此改变
      unit.weaponOverwatchUsed = (unit.weapons || []).map(function () { return false; });
      if (unit.alwaysOverwatch) unit.overwatch = true; // 帝国战舰：结束激活后自动重新警戒
    }
    _clearActingPhase(state); // v0.51：跨场转场连续行动结束 → 恢复原阶段
    if (state.winner) return;
    state.activeSide = otherSide(state, state.activeSide);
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
  // v0.34：自动炮塔——每回合开始（第一个阶段前、轨道防御之后）每座存活炮塔自动开火 1 次：
  // 同战场射程内最近的敌人（距离相同 → 总耐久低 → uid 小）；不耗 AP/不耗弹；用完 weaponUsed[0]=true；可被反击/摧毁。
  function _fireAutoTurrets(state) {
    if (state.winner) return;
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      if (!arena || state.winner) return;
      arena.units.slice().forEach(function (tu) {
        if (state.winner || !tu.autoTurret || tu.hp <= 0 || tu.boarded) return;
        // v0.43：自动炮塔每回合开始自动回到警戒模式（布置后即警戒；若上一轮警戒射击过，本轮重新警戒）。
        tu.overwatch = true;
        if (!tu.weapons || !tu.weapons.length) return;
        var wi = 0;
        if (tu.weaponUsed && tu.weaponUsed[wi]) return;
        var w = tu.weapons[wi];
        var cands = arena.units.filter(function (u) {
          if (!u || u.side === tu.side || u.hp <= 0 || u.boarded) return false;
          return _weaponCanHit(state, arena, tu, w, u);
        });
        if (!cands.length) return;
        cands.sort(function (a, b) {
          var da = _unitMinDistance(tu, a), db = _unitMinDistance(tu, b);
          if (da !== db) return da - db;
          var ta = (a.hp || 0) + (a.shield || 0), tb = (b.hp || 0) + (b.shield || 0);
          if (ta !== tb) return ta - tb;
          return (a.uid || 0) - (b.uid || 0);
        });
        var target = cands[0];
        if (tu.weaponUsed) tu.weaponUsed[wi] = true;
        _log(state, '【自动炮塔】' + tu.name + ' 自动开火（每回合开始；目标射程内最近的敌人）：目标 ' + target.name + '（距 ' + _unitMinDistance(tu, target) + '）', { type: 'autoTurret', side: tu.side });
        _applyAttack(state, tu, target, wi, { autoTurret: true });
        checkVictory(state);
      });
    });
  }
  function _resolveBoarding(state) {
    // v0.53：跳帮改为即时清空俘获（_captureShipByBoarding），不再在下一回合自动击毁被跳帮舰。
    // 旧 v0.20 的“下回合舰毁 → 天使脱出 → 免费星陨”流程已废弃；保留空函数仅防旧调用。
    void state;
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
      // v0.36：不再回合开始自动放飞；放飞改为航母技能 concord_launch_fighter（2AP/每回合1次）。
    });
  }
  // v0.36：航母放飞的落点（航母周围 1–2 格合法空格；先 1 格后 2 格；与旧自动放飞同规则）。
  function _carrierLaunchSpot(state, c, tpl) {
    var arena = state.arenas[c.arenaId];
    if (!arena) return null;
    var fp = _templateFootprint(tpl);
    for (var radius = 1; radius <= 2; radius++) {
      for (var d = 0; d < 6; d++) {
        var nb = neighbor(c.x, c.y, d);
        if (radius === 2) nb = neighbor(nb.x, nb.y, d);
        if (!inBounds(arena, nb.x, nb.y)) continue;
        if (!_canPlaceUnit(state, arena, nb.x, nb.y, c.side, fp.length, 'space', null, fp)) continue;
        return nb;
      }
    }
    return null;
  }
  function startPhase(state) {
    var arena = state.arenas[state.phase];
    if (!arena) return;
    // v0.72：每个阶段是新的激活周期；清空上一阶段未结束的激活/暂存。
    state.activationUid = null;
    state.splitHold = null;
    // v0.36：每回合技能使用次数在回合开始时重置（所有战场，不只是当前阶段）。
    if (state.phaseIndex === 0) {
      state.arenaOrder.forEach(function (aid) {
        var ar = state.arenas[aid];
        if (ar && ar.units) ar.units.forEach(function (u) { u.roundUses = {}; });
      });
    }
    // v0.20：跳帮结算（下回合舰毁）先于轨道防御。
    if (state.phaseIndex === 0) _resolveBoarding(state);
    if (state.winner) return;
    // v0.13：回合开始的轨道防御设施先手（仅每回合第一个阶段前一次）。
    if (state.phaseIndex === 0) _fireOrbitalDefenses(state);
    if (state.winner) return;
    // v0.34：自动炮塔在每回合开始时（轨道防御之后）自动开火一次。
    if (state.phaseIndex === 0) _fireAutoTurrets(state);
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
      u.moveBonusAP = 0; u.moveBonusEvasion = 0; // v0.35：开足马力额外移动 AP 不跨回合
      if (state.phaseIndex === 0) u.roundUses = {}; // v0.36：每回合技能次数在回合开始时重置（不是每阶段）
      u.turnPenalty = 0;
      // v0.43：自动炮塔在回合开始自动回到警戒（_fireAutoTurrets 已置 true，不要被本行清掉）；帝国战舰仍按 alwaysOverwatch。
      u.overwatch = u.autoTurret ? true : !!u.alwaysOverwatch; // 帝国战舰永远警戒（一轮一次，触发后本轮不再自动补）
      u.weaponUsed = u.weapons.map(function () { return false; });
      u.weaponOverwatchUsed = u.weapons.map(function () { return false; }); // v0.29：武器级永警戒（防空导弹）每阶段重新装填
      u.switchedThisActivation = false; // v0.52：新阶段重新允许转场
      u.splitUsed = false; // v0.72：新阶段重新允许天使之羽分次激活（每阶段最多一次）
      // v0.51：跨场转场后提前在目标阶段行动过 → 本回合该阶段真正开始时跳过（不重复激活）。
      if (u.skipPhaseRound) {
        Object.keys(u.skipPhaseRound).forEach(function (k) { if (u.skipPhaseRound[k] < state.round) delete u.skipPhaseRound[k]; });
        if (u.skipPhaseRound[arena.id] === state.round) { u.ap = 0; u.done = true; }
      }
      Object.keys(u.cooldowns).forEach(function (k) {
        if (u.cooldowns[k] > 0) u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
      });
    });
    // v0.53：万一有清空舰在阶段开始时已贴着地图边缘（如被效果挪动/旧状态），同样让它撤离。
    arena.units.slice().forEach(function (u) {
      if (u && u.cleared && u.hp > 0) _checkCaptureEscape(state, u);
    });
    if (checkVictory(state)) return;
    // v0.21：轨道阶段开始 → 航母释放舰载机 / 维修（在单位重置之后、正式行动之前）。
    if (arena.type === 'orbit') _launchCarriers(state, arena);
    state.activeSide = state.sides.indexOf(arena.initiative) >= 0 ? arena.initiative : state.sides[0];
    _log(state, '第' + state.round + '轮·' + (PHASE_NAMES[arena.type] || arena.name) + '阶段开始（先手：' + SIDE_NAMES[state.activeSide] + '）', { type: 'phase' });
    // v0.74：运输舰任务在指定回合的目标战场阶段开始时出现（先于任何单位行动）。
    if (!state.winner) _spawnDueTransportMissions(state);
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
    var sides = _sideList(state);
    var alive = {};
    sides.forEach(function (s) { alive[s] = 0; });
    state.arenaOrder.forEach(function (aid) {
      state.arenas[aid].units.forEach(function (u) {
        if (alive[u.side] != null) alive[u.side] += 1;
        // v0.64：被魅惑单位同时算给控制方与原 side（避免全魅惑=立即全歼）。
        if (u.charmedFrom && u.charmedFrom !== u.side && alive[u.charmedFrom] != null) alive[u.charmedFrom] += 1;
      });
    });
    if (alive[sides[0]] === 0 || alive[sides[1]] === 0) {
      if (alive[sides[0]] === 0 && alive[sides[1]] === 0) _setWinner(state, 'draw', '双方全灭');
      else _setWinner(state, alive[sides[0]] > 0 ? sides[0] : sides[1], '全歼敌军');
      return true;
    }
    var target = state.campaign.vpToWin;
    var margin = isNum(state.campaign.vpMargin) ? Math.max(0, Math.floor(state.campaign.vpMargin)) : 0;
    var v0 = state.vp[sides[0]] || 0, v1 = state.vp[sides[1]] || 0;
    if (isNum(target)) {
      var c0 = v0 >= target, c1 = v1 >= target;
      if (margin > 0) {
        // v0.59：满目标点后还要领先对手至少 margin 点才算赢；未达领先则继续打。
        if (c0 && v0 - v1 >= margin) { _setWinner(state, sides[0], '胜利点达标且领先不少于' + margin); return true; }
        if (c1 && v1 - v0 >= margin) { _setWinner(state, sides[1], '胜利点达标且领先不少于' + margin); return true; }
      } else if (c0 || c1) {
        if (c0 && c1) {
          if (v0 === v1) _setWinner(state, 'draw', '双方同时达到胜利点');
          else _setWinner(state, v0 > v1 ? sides[0] : sides[1], '胜利点达标');
        } else _setWinner(state, c0 ? sides[0] : sides[1], '胜利点达标');
        return true;
      }
    }
    if (roundEnd) {
      var maxR = state.campaign.maxRounds;
      if (isNum(maxR) && state.round >= maxR) {
        if (v0 > v1) _setWinner(state, sides[0], '回合上限，胜利点领先');
        else if (v1 > v0) _setWinner(state, sides[1], '回合上限，胜利点领先');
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
    else _log(state, '对局结束：' + SIDE_NAMES[winner] + ' 获胜——' + (reason || '') + '（VP ' + _vpText(state) + '）', { type: 'victory', side: winner });
  }
  // v0.59：第5回合结束无胜者时的强力支援。
  function _supportNearPoint(arena, side, state) {
    var es = (arena.entry && arena.entry[side]) || [];
    if (es.length) {
      var sx = 0, sy = 0;
      es.forEach(function (e) { sx += e[0]; sy += e[1]; });
      return { x: Math.round(sx / es.length), y: Math.round(sy / es.length), maxDist: 10 };
    }
    var first = state && Array.isArray(state.sides) && state.sides.length ? state.sides[0] : 'concord';
    var ex = side === first ? arena.width - 2 : 1;
    return { x: ex, y: Math.floor(arena.height / 2), maxDist: 12 };
  }
  function _supportArenaFor(state, side, type) {
    if (type === 'concord_paladin' || type === 'apex_vanguard') return state.arenas.theater || state.arenas[state.arenaOrder[0]];
    return state.arenas.orbit || state.arenas[state.arenaOrder[0]];
  }
  function _spawnSupportUnit(state, side, type, allowForeign) {
    var tpl = state.content.units[type];
    if (!tpl) return null;
    var arena = _supportArenaFor(state, side, type);
    if (!arena) return null;
    var domains = _domainsOf(tpl);
    var domain = _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0 || !_arenaAcceptsDomain(arena, domain)) return null;
    var fp = _templateFootprint(tpl);
    var near = _supportNearPoint(arena, side, state);
    var pos = _findMissionAnchor(state, arena, side, fp, domain, near);
    if (!pos) pos = _findMissionAnchor(state, arena, side, fp, domain, null);
    if (!pos) return null;
    var cx = Math.floor((arena.width - 1) / 2), cy = Math.floor((arena.height - 1) / 2);
    var facing = directionBetween(pos.x, pos.y, cx, cy);
    var u = _makeUnit(state, arena, type, { side: side, x: pos.x, y: pos.y, facing: facing, domain: domain, allowForeignSide: !!allowForeign });
    u.supportArrival = true;
    // v0.60：支援/回收来的舰船是胜利点来源；原模板没有击沉VP的（护卫舰/裂星炮船等）至少按 1 VP 计。
    if (u.ship && !(u.shipKillVP > 0)) u.shipKillVP = 1;
    arena.units.push(u);
    return u;
  }
  function _applySupport(state) {
    var sup = state.campaign && state.campaign.support;
    if (!sup || state.supportApplied) return false;
    var after = isNum(sup.afterRound) ? sup.afterRound : 5;
    if (state.round < after) return false;
    state.supportApplied = true;
    var kills = (state.stats.concord && state.stats.concord.angelKills) || 0;
    var made = {};
    state.sides.forEach(function (s) { made[s] = []; });
    function addWave(side, def, per) {
      if (!def) return;
      var types = Object.keys(def);
      // 大型舰先放，减少大 footprint 被小单位挤掉的可能。
      types.sort(function (a, b) {
        var ta = state.content.units[a] || {}, tb = state.content.units[b] || {};
        return (tb.size || 0) - (ta.size || 0);
      });
      types.forEach(function (type) {
        var n = Math.max(0, Math.floor(Number(def[type]) || 0));
        var extra = per && per[type] != null ? Math.max(0, Math.floor(Number(per[type]) || 0)) * kills : 0;
        var total = n + extra;
        for (var i = 0; i < total; i++) {
          var u = _spawnSupportUnit(state, side, type, false);
          if (u) made[side].push({ type: type, name: u.name, x: u.x, y: u.y, arenaId: u.arenaId });
          else _log(state, '【支援】' + SIDE_NAMES[side] + ' 的 ' + ((state.content.units[type] && state.content.units[type].name) || type) + ' 没有合法落点，未部署', { type: 'reinforce', side: side });
        }
      });
    }
    state.sides.forEach(function (s) {
      addWave(s, sup[s] && sup[s].base, sup[s] && sup[s].perAngelKill);
    });
    if (sup.recoveredCapturedShips && state.capturedEscaped && state.capturedEscaped.length && state.sides.indexOf('apex') >= 0) {
      state.capturedEscaped.forEach(function (rec) {
        var u = _spawnSupportUnit(state, 'apex', rec.templateId, true);
        if (u) {
          u.recoveredCapturedShip = true;
          made.apex.push({ type: rec.templateId, name: u.name, x: u.x, y: u.y, arenaId: u.arenaId, recovered: true });
          _log(state, '【支援·修复返场】高萌后勤修好此前撤离的「' + (rec.name || u.name) + '」，以帝国原单位数值回到' + (PHASE_NAMES[u.arenaId] || u.arenaId) + '战场', { type: 'reinforce', side: 'apex' });
        } else {
          _log(state, '【支援·修复返场】「' + (rec.name || rec.templateId) + '」没有合法落点，未能返回', { type: 'reinforce', side: 'apex' });
        }
      });
    }
    var shortName = function (s) { return s === 'concord' ? '黑棱' : (s === 'apex' ? '高萌' : SIDE_NAMES[s]); };
    // v0.75：运输舰被高萌跳帮夺走并驶离（capturedEscaped）→ 第5回合支援结算时给高萌战区额外地面增援；
    // 不替换原支援、不把运输舰放进修复返场池；未撤离/被击沉/正常到站均不触发。
    (state.campaign.missions || []).forEach(function (mission) {
      var cs = mission && mission.captureSupport;
      if (!cs || !cs.side || !cs.units) return;
      var run = state.transportRuns && state.transportRuns[mission.id];
      if (!run || run.status !== 'capturedEscaped') return;
      if (state.sides.indexOf(cs.side) < 0) return;
      var arenaId = cs.arena || 'theater';
      if (!state.arenas[arenaId]) {
        _log(state, '【支援·夺舰】' + shortName(cs.side) + ' 的夺舰地面增援战场不存在（' + arenaId + '），未部署', { type: 'reinforce', side: cs.side });
        return;
      }
      var types = Object.keys(cs.units || {});
      types.sort(function (a, b) { var ta = state.content.units[a] || {}, tb = state.content.units[b] || {}; return (tb.size || 0) - (ta.size || 0); });
      types.forEach(function (type) {
        var total = Math.max(0, Math.floor(Number(cs.units[type]) || 0));
        for (var i = 0; i < total; i++) {
          var u = _spawnTransportRewardUnit(state, cs.side, type, arenaId);
          if (u) {
            u.captureSupportArrival = true;
            made[cs.side] = made[cs.side] || [];
            made[cs.side].push({ type: type, name: u.name, x: u.x, y: u.y, arenaId: u.arenaId, captureSupport: true });
            _log(state, '【支援·夺舰】' + shortName(cs.side) + ' 夺走并撤离的运输舰「' + ((state.content.units[mission.unit] && state.content.units[mission.unit].name) || '运输舰') + '」带来地面增援：' + u.name + ' 于' + (PHASE_NAMES[u.arenaId] || u.arenaId) + ' (' + u.x + ',' + u.y + ') 登场', { type: 'reinforce', side: cs.side });
          } else {
            _log(state, '【支援·夺舰】' + shortName(cs.side) + ' 的夺舰地面增援「' + ((state.content.units[type] && state.content.units[type].name) || type) + '」没有合法落点，未部署', { type: 'reinforce', side: cs.side });
          }
        }
      });
    });
    var parts = state.sides.map(function (s) {
      var arr = (made[s] || []).map(function (x) { return x.name + (x.recovered ? '（修复返场）' : (x.captureSupport ? '（夺舰支援）' : '')); });
      return shortName(s) + '获得：' + (arr.length ? arr.join('、') : '无');
    });
    _log(state, '【支援】第' + after + '回合结束仍未分胜负；' + parts.join('；') + '（此前击杀天使之羽 ' + kills + ' 次；撤离缴获舰 ' + ((state.capturedEscaped || []).length) + ' 艘）', { type: 'reinforce' });
    return true;
  }
  // ---------------------------------------------------------------- v0.74 运输舰任务
  function _transportMissionById(state, id) {
    var ms = (state && state.campaign && state.campaign.missions) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === id) return ms[i];
    return null;
  }
  function _transportEdgeCell(arena, unit, edge) {
    if (!arena || !unit) return null;
    var cells = _unitCells(unit);
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (edge === 'bottom' && c.y === arena.height - 1) return { x: c.x, y: c.y };
      if (edge === 'top' && c.y === 0) return { x: c.x, y: c.y };
      if (edge === 'left' && c.x === 0) return { x: c.x, y: c.y };
      if (edge === 'right' && c.x === arena.width - 1) return { x: c.x, y: c.y };
    }
    return null;
  }
  function _transportSpawnPos(state, arena, mission) {
    var tpl = state.content.units[mission.unit];
    if (!tpl) return null;
    var domains = _domainsOf(tpl);
    var domain = _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0 || !_arenaAcceptsDomain(arena, domain)) return null;
    var fp = _templateFootprint(tpl);
    var sp = mission.spawn || {};
    var edge = sp.edge || 'top';
    var fromEdge = sp.fromEdge || 'right';
    var off = Math.max(0, Math.floor(Number(sp.offset) || 0));
    var desired;
    if (edge === 'top' || edge === 'bottom') {
      desired = { x: fromEdge === 'left' ? off : (arena.width - 1 - off), y: edge === 'top' ? 0 : arena.height - 1 };
    } else {
      desired = { x: edge === 'left' ? 0 : arena.width - 1, y: fromEdge === 'top' ? off : (arena.height - 1 - off) };
    }
    desired.x = Math.max(0, Math.min(arena.width - 1, desired.x));
    desired.y = Math.max(0, Math.min(arena.height - 1, desired.y));
    var cands = [];
    if (edge === 'top' || edge === 'bottom') {
      for (var x = 0; x < arena.width; x++) cands.push({ x: x, y: desired.y });
      cands.sort(function (a, b) { return Math.abs(a.x - desired.x) - Math.abs(b.x - desired.x) || a.x - b.x; });
    } else {
      for (var y = 0; y < arena.height; y++) cands.push({ x: desired.x, y: y });
      cands.sort(function (a, b) { return Math.abs(a.y - desired.y) - Math.abs(b.y - desired.y) || a.y - b.y; });
    }
    for (var i = 0; i < cands.length; i++) {
      if (_canPlaceFootprint(state, arena, cands[i].x, cands[i].y, fp, mission.side, domain, null)) return cands[i];
    }
    return null;
  }
  function _spawnTransportMission(state, mission) {
    var arena = state.arenas[mission.arena];
    if (!arena) {
      _log(state, '【运输舰】任务 ' + mission.id + ' 的战场不存在，未出现', { type: 'info', side: mission.side });
      return null;
    }
    var pos = _transportSpawnPos(state, arena, mission);
    if (!pos) {
      _log(state, '【运输舰】' + SIDE_NAMES[mission.side] + ' 的运输舰没有合法出现位置，未出现', { type: 'info', side: mission.side });
      return null;
    }
    var tpl = state.content.units[mission.unit];
    var domain = _defaultDomainForArena(tpl, arena);
    var facing = directionBetween(pos.x, pos.y, Math.floor((arena.width - 1) / 2), Math.min(arena.height - 1, pos.y + 1));
    var u = _makeUnit(state, arena, mission.unit, { side: mission.side, x: pos.x, y: pos.y, facing: facing, domain: domain });
    u.transportMission = true;
    u.transportMissionId = mission.id;
    u.transportExitEdge = (mission.exit && mission.exit.edge) || 'bottom';
    u.ap = 0;
    u.done = false;
    u.moved = false;
    u.shipFreeMovesUsed = 0;
    u.overwatch = false;
    arena.units.push(u);
    state.transportRuns = state.transportRuns || {};
    state.transportRuns[mission.id] = { id: mission.id, status: 'spawned', round: state.round, unitUid: u.uid, x: pos.x, y: pos.y, arenaId: arena.id };
    _log(state, '【运输舰】第' + state.round + '回合，' + SIDE_NAMES[mission.side] + '运输舰「' + u.name + '」出现在' + (arena.name || arena.id) + '上边缘 (' + pos.x + ',' + pos.y + ')：AP0，每阶段一次免费移动；抵达下边缘即撤离并为地面部队送来增援。高萌击沉得 1 VP，跳帮夺走并撤离再得 3 VP 撤离奖励', { type: 'phase', side: mission.side });
    return u;
  }
  function _spawnDueTransportMissions(state) {
    var ms = (state && state.campaign && state.campaign.missions) || [];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (!m || m.type !== 'transportRun') continue;
      if (!isNum(m.round) || state.round !== Math.floor(m.round)) continue;
      if (m.arena && state.phase !== m.arena) continue;
      state.transportRuns = state.transportRuns || {};
      if (state.transportRuns[m.id]) continue;
      _spawnTransportMission(state, m);
    }
  }
  function _spawnTransportRewardUnit(state, side, type, arenaId) {
    var tpl = state.content.units[type];
    var arena = state.arenas[arenaId];
    if (!tpl || !arena) return null;
    var domains = _domainsOf(tpl);
    var domain = _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0 || !_arenaAcceptsDomain(arena, domain)) return null;
    var fp = _templateFootprint(tpl);
    var near = _supportNearPoint(arena, side, state);
    var pos = _findMissionAnchor(state, arena, side, fp, domain, near);
    if (!pos) pos = _findMissionAnchor(state, arena, side, fp, domain, null);
    if (!pos) return null;
    var cx = Math.floor((arena.width - 1) / 2), cy = Math.floor((arena.height - 1) / 2);
    var facing = directionBetween(pos.x, pos.y, cx, cy);
    var u = _makeUnit(state, arena, type, { side: side, x: pos.x, y: pos.y, facing: facing, domain: domain });
    u.transportArrival = true;
    arena.units.push(u);
    return u;
  }
  function _spawnTransportReward(state, mission) {
    if (!mission || !mission.reward) return [];
    var made = [];
    Object.keys(mission.reward).forEach(function (side) {
      var def = mission.reward[side];
      if (!def || !state.arenas[def.arena]) return;
      var types = Object.keys(def.units || {});
      types.sort(function (a, b) {
        var ta = state.content.units[a] || {}, tb = state.content.units[b] || {};
        return (tb.size || 0) - (ta.size || 0);
      });
      types.forEach(function (type) {
        var n = Math.max(0, Math.floor(Number(def.units[type]) || 0));
        for (var i = 0; i < n; i++) {
          var u = _spawnTransportRewardUnit(state, side, type, def.arena);
          if (u) made.push({ side: side, type: type, name: u.name, arenaId: u.arenaId, x: u.x, y: u.y });
          else _log(state, '【运输舰】' + SIDE_NAMES[side] + ' 的地面增援「' + ((state.content.units[type] && state.content.units[type].name) || type) + '」没有合法落点，未部署', { type: 'reinforce', side: side });
        }
      });
    });
    return made;
  }
  function _checkTransportExit(state, unit) {
    if (!unit || !unit.transportMission || unit.cleared || unit.hp <= 0 || unit.side !== 'concord') return null;
    var arena = state.arenas[unit.arenaId];
    if (!arena) return null;
    var mission = _transportMissionById(state, unit.transportMissionId);
    var edge = (mission && mission.exit && mission.exit.edge) || unit.transportExitEdge || 'bottom';
    var edgeCell = _transportEdgeCell(arena, unit, edge);
    if (!edgeCell) return null;
    var idx = arena.units.indexOf(unit);
    if (idx >= 0) arena.units.splice(idx, 1);
    _clearEntangledByUnit(state, unit.uid);
    unit.escaped = true;
    unit.done = true;
    unit.ap = 0;
    unit.transportEscaped = true;
    state.transportRuns = state.transportRuns || {};
    if (state.transportRuns[unit.transportMissionId]) {
      state.transportRuns[unit.transportMissionId].status = 'escaped';
      state.transportRuns[unit.transportMissionId].escapedRound = state.round;
      state.transportRuns[unit.transportMissionId].escapedAt = { x: edgeCell.x, y: edgeCell.y };
    }
    if (state.stats.concord) state.stats.concord.transportEscaped = (state.stats.concord.transportEscaped || 0) + 1;
    var reward = _spawnTransportReward(state, mission);
    var rewardTxt = reward.length ? reward.map(function (r) { return r.name; }).join('、') : '无';
    _log(state, '【运输舰】黑棱运输舰「' + unit.name + '」抵达' + (edge === 'bottom' ? '下边缘' : '边缘') + ' (' + edgeCell.x + ',' + edgeCell.y + ')，撤离战场；黑棱地面增援：' + rewardTxt, { type: 'reinforce', side: 'concord' });
    return { ok: true, arenaId: arena.id, shipUid: unit.uid, shipName: unit.name, edgeCell: { x: edgeCell.x, y: edgeCell.y }, reward: reward };
  }
  function endRound(state) {
    // v0.40：残骸留在原地，不再回合末自动坠落（只在被天使从旁推走时砸向地面）。
    if (checkVictory(state)) return false;
    state.arenaOrder.forEach(function (aid) {
      var arena = state.arenas[aid];
      arena.objectives.forEach(function (o) {
        var c = _objectiveController(state, arena, o);
        if (state.sides.indexOf(c) >= 0) {
          var pts = _objectiveVp(o);
          state.vp[c] += pts;
          state.stats[c].vp += pts;
          _log(state, '据点结算：' + (o.name || o.id) + (o.destroyed ? '（受损，收益降低）' : '') + ' 由' + SIDE_NAMES[c] + '控制，VP+' + pts, { type: 'vp', side: c });
        }
      });
    });
    _log(state, '第' + state.round + '轮结束，比分 ' + SIDE_NAMES[state.sides[0]] + ' ' + state.vp[state.sides[0]] + ' : ' + state.vp[state.sides[1]] + ' ' + SIDE_NAMES[state.sides[1]], { type: 'vp' });
    if (checkVictory(state, true)) return false;
    // v0.59：第5回合结束且未分胜负 → 双方强力支援（只触发一次）。
    if (state.campaign && state.campaign.support && !state.supportApplied && state.round >= (isNum(state.campaign.support.afterRound) ? state.campaign.support.afterRound : 5)) _applySupport(state);
    // v0.64：天堂铁路回合末结算（35回血/护甲清理、魅惑归还、固定恢复、悬赏到期、8号环到期/主人死亡）。
    _railwayEndRound(state);
    // 维持
    state.arenaOrder.forEach(function (aid) {
      state.arenas[aid].units.forEach(function (u) {
        if (u.maxShield > 0 && (u.shieldRegen || 0) > 0) u.shield = Math.min(u.maxShield, u.shield + u.shieldRegen);
        if (state.rules.suppressionEnabled) u.suppression = Math.max(0, (u.suppression || 0) - (state.rules.suppressionDecay || 0));
      });
    });
    state.sides.forEach(function (s) {
      state.reinforceUsed[s] = 0;
      state.cp[s] = Math.min(state.rules.cpCap, (state.cp[s] || 0) + state.rules.cpPerRound);
    });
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
      var other = otherSide(state, state.activeSide);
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

  // v0.59 热修：读到旧状态时若当前方只剩自动设施（轨道防御设施）/没有可行动单位，自动推进到能行动的一方。
  function ensureActive(state) {
    if (!state || state.winner || state.actingUid) return state;
    if (getReadyUnits(state, state.activeSide).length === 0) advanceTurn(state);
    return state;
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

  // 战略模式专用：在已有战斗状态里临时增删一个单位（空军/天使中途入场、战后回收）。
  // 正常想定不调用；不改内容/不触发胜负，调用方自行检查战斗状态。
  function spawnUnit(state, arenaId, type, opts) {
    opts = opts || {};
    var arena = state.arenas[arenaId];
    if (!arena) return null;
    var tpl = state.content.units && state.content.units[type];
    if (!tpl) return null;
    var side = opts.side || tpl.side;
    var domains = _domainsOf(tpl);
    var domain = (opts.domain && domains.indexOf(opts.domain) >= 0) ? opts.domain : _defaultDomainForArena(tpl, arena);
    if (domains.indexOf(domain) < 0 || !_arenaAcceptsDomain(arena, domain)) return null;
    var fp = _templateFootprint(tpl);
    var near = opts.near || _supportNearPoint(arena, side, state);
    var pos = _findMissionAnchor(state, arena, side, fp, domain, near);
    if (!pos) pos = _findMissionAnchor(state, arena, side, fp, domain, null);
    if (!pos) return null;
    var cx = Math.floor((arena.width - 1) / 2), cy = Math.floor((arena.height - 1) / 2);
    var facing = directionBetween(pos.x, pos.y, cx, cy);
    var u = _makeUnit(state, arena, type, { side: side, x: pos.x, y: pos.y, facing: facing, domain: domain });
    u.strategicFormationId = opts.formationId || null;
    u.strategicAir = !!opts.air;
    // 在阶段开始之后补入的战术单位：默认当作本回合可行动（新回合开始时会再 reset）。
    u.ap = opts.ap != null ? Math.max(0, Number(opts.ap) || 0) : Math.max(0, _maxAPFor(state, u) - (u.nextApPenalty || 0) - (u.angelHuntPenalty || 0));
    u.done = opts.done != null ? !!opts.done : false;
    u.overwatch = u.autoTurret ? true : !!u.alwaysOverwatch;
    arena.units.push(u);
    return u;
  }
  function removeUnit(state, uid) {
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var arena = state.arenas[state.arenaOrder[i]];
      for (var j = 0; j < arena.units.length; j++) {
        if (arena.units[j].uid === uid) {
          var u = arena.units[j];
          arena.units.splice(j, 1);
          _clearEntangledByUnit(state, u.uid);
          return u;
        }
      }
    }
    return null;
  }

  // v2 战略模式：全局轨道轰炸（不消耗战术 AP/CP；次数由战略层 SG.bombard 管理）。
  // 只作用于地面单位（含空中单位不受伤）；伤害 28/18/10（半径 2 按最近格距）；中心半径 1 变弹坑。
  function strategicOrbitalStrike(state, opts) {
    opts = opts || {};
    if (!state || !state.arenas) return { ok: false, error: '缺少战术状态' };
    var arenaId = opts.arenaId || 'tactical';
    var arena = state.arenas[arenaId];
    if (!arena) return { ok: false, error: '战场不存在' };
    if (arena.type === 'orbit' || arena.type === 'space') return { ok: false, error: '轨道轰炸只能打地面战场' };
    var x = Number(opts.x), y = Number(opts.y);
    if (!isFinite(x) || !isFinite(y) || !inBounds(arena, x, y)) return { ok: false, error: '落点越界' };
    var side = opts.side;
    if (state.sides && state.sides.indexOf(side) < 0) return { ok: false, error: '阵营非法' };
    var radius = opts.radius != null ? Math.max(0, Number(opts.radius) || 0) : 2;
    var dbd = Array.isArray(opts.damageByDistance) && opts.damageByDistance.length ? opts.damageByDistance : [28, 18, 10];
    var result = { ok: true, arenaId: arenaId, x: x, y: y, side: side, affected: 0, destroyed: 0, hits: [], terrainChanged: [], reactions: [], radius: radius };
    _orbitalReactions(state, arena, x, y, radius, result);
    var victims = arena.units.filter(function (u) {
      if (!u || u.hp <= 0 || u.domain !== 'ground') return false;
      return _hexToUnitMinDistance(x, y, u) <= radius;
    });
    var parts = [];
    victims.forEach(function (u) {
      var dist = _hexToUnitMinDistance(x, y, u);
      var dmgU = Number(dbd[Math.min(dist, dbd.length - 1)]) || 0;
      if (!(dmgU > 0)) return;
      var d = _damageUnit(state, u, dmgU, side);
      result.hits.push({ uid: u.uid, name: u.name, templateId: u.templateId, formationId: u.strategicFormationId || null, dist: dist, damage: d.damage, shieldDamage: d.shieldDamage, hpDamage: d.hpDamage, killed: !!d.killed });
      if (d.killed) result.destroyed++;
      parts.push(u.name + '（' + dmgU + '伤' + (d.killed ? '，击毁' : '') + '）');
    });
    result.affected = result.hits.length;
    var changed = _addTerrain(state, arena, x, y, opts.terrainRadius != null ? opts.terrainRadius : 1, opts.terrain || 'crater');
    result.terrainChanged = changed;
    _log(state, (opts.label || '【轨道轰炸】') + ' 落点 ' + (PHASE_NAMES[arena.type] || arena.type) + ' (' + x + ',' + y + ')：' + (parts.length ? parts.join('；') : '未命中单位') + (changed.length ? '；生成 ' + changed.length + ' 格弹坑' : ''), { type: 'orbital', side: side });
    return result;
  }

  return {
    SIDE_NAMES: SIDE_NAMES,
    PHASE_NAMES: PHASE_NAMES,
    DOMAIN_NAMES: DOMAIN_NAMES,
    DIRS: DIRS,
    createGame: createGame,
    spawnUnit: spawnUnit,
    strategicOrbitalStrike: strategicOrbitalStrike,
    removeUnit: removeUnit,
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
    getCloseRangeAccuracy: function (weapon) {
      if (!weapon) return null;
      var c = _effectiveCloseRangeAccuracy(weapon);
      if (!c) return null;
      var range = Number(c.range), bonus = Number(c.bonus);
      if (!(range > 0) || !(bonus > 0)) return null;
      return { range: range, bonus: bonus, auto: !_hasCloseRangeExplicit(weapon) };
    },
    // v0.70 范围伤害纯函数（UI/编辑器/测试共用）
    evalSplashDecay: evalSplashDecay,
    weaponSplashProfile: weaponSplashProfile,
    fitSplashDecay: fitSplashDecay,
    hexToUnitMinDistance: function (cx, cy, unit) { return _hexToUnitMinDistance(cx, cy, unit); },
    getBeams: getBeams,
    getCommandStatus: getCommandStatus,
    getDispatchInfo: getDispatchInfo,
    dispatchCommand: dispatchCommand,
    getMissions: getMissions,
    getFormations: getFormations,
    setFormation: setFormation,
    getUnitMove: _unitMoveOf,
    getUnitEvasion: _unitEvasionForDisplay,
    getMoveInfo: getMoveInfo,
    // v0.53：清空舰撤离信息（AI/UI 用）
    getCaptureExitInfo: getCaptureExitInfo,
    captureEscapeAt: captureEscapeAt,
    directionBetween: directionBetween,
    getReadyUnits: getReadyUnits,
    // v0.72：太空阻挡纯函数 / 天使分次激活接口（AI/UI/测试共用）
    spaceLineBlocked: _spaceLineBlocked,
    canHoldActivation: canHoldActivation,
    holdActivation: holdActivation,
    getTerrain: getTerrain,
    getTile: getTerrain,
    getHexOccupancy: getHexOccupancy,
    getObjectiveStatuses: getObjectiveStatuses,
    getVP: getVP,
    applySupport: function (state) { return _applySupport(state); }, // v0.59 支援（测试/调试；正常由第5回合末自动触发）
    // v0.64 天堂铁路（AI/UI 接口）
    getEffectiveArmor: function (state, unit, opts) { if (typeof unit === 'string') unit = getUnit(state, unit); return _effectiveArmor(state, unit, opts); },
    isPsychicAttack: function (attacker, weapon) { return _isPsychicAttack(attacker, weapon); },
    getSermonPreview: getSermonPreview,
    getRings: function (state) { return (state.rings || []).slice(); },
    getOrbitalControl: getOrbitalControl,
    getPendingWrecks: getPendingWrecks,
    getReserves: getReserves,
    getReachable: getReachable,
    getDomainSwitches: getDomainSwitches,
    getLegalWeapons: getLegalWeapons,
    getAttackCost: getAttackCost,
    getAttackTargets: getAttackTargets,
    previewAttack: previewAttack,
    wideShieldAreaPreview: wideShieldAreaPreview,
    getEffectiveWeaponRange: function (state, unit, weapon) { return _effectiveWeaponRange(state, unit, weapon); },
    // v0.30：供测试/调试读轨道反应步数（与 _orbitalReactionSteps 同口径：有效闪避 − 压制×suppressionPenalty − 围猎光环，每 10 点 1 步、上限 3）
    orbitalReactionSteps: function (state, uid) { var u = getUnit(state, uid); return u ? _orbitalReactionSteps(state, u) : 0; },
    getLegalAbilities: getLegalAbilities,
    getOutOfTurnAbilities: getOutOfTurnAbilities,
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
    ensureActive: ensureActive,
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
