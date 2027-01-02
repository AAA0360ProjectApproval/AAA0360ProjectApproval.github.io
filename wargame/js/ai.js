/* 《星海推演》AI v0.1
 * 全局导出 WGAi；Node 下 module.exports 同时可用。
 * 约定：WGAi.act(state, {doctrine}) 只执行 state.activeSide 的一个单位的一次激活
 * （必要时先增援）；绝不改写规则、绝不读取隐藏信息（本引擎无雾战）。
 * 确定性：AI 自身不使用随机数；随机只来自引擎的 state.rng。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WGAi = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var WG = root.WG;
  if (!WG && typeof require === 'function') {
    try { WG = require('./engine.js'); root.WG = WG; } catch (e) { WG = null; }
  }
  if (!WG) throw new Error('WGAi 需要 engine.js（WG）先加载');
  // v0.40/task-45：maxActions 单动作演示时，记录“本次激活还没做完”的单位，下一次 act 优先继续它（AI 内部，不写 state）。
  var partialByState = (typeof WeakMap === 'function') ? new WeakMap() : null;

  // ================================================================ 风格（doctrine）
  // 同一 id 在双方含义/权重不同：concord 的 aggressive = 火力压制 + 正面推进；
  // apex 的 aggressive = 斩首 + 强攻。
  var BASE_WEIGHTS = {
    aggression: 0.5,   // 0 保守站桩 .. 1 贴身强攻（影响理想交战距离）
    caution: 0.5,      // 0 贪 .. 1 怕死（影响被集火/暴露惩罚、回血倾向）
    objective: 0.55,   // 占点/守点权重
    focus: 0.6,        // 优先击杀/集火倾向
    overwatch: 0.6,    // 剩余 AP 警戒倾向
    ability: 0.65,     // 技能倾向（降低使用门槛）
    reinforce: 0.85,   // 增援倾向（>=0.75 时会为增援保留 CP）
    strike: 0.65,      // 轨道/远程火力倾向
    blink: 0.6,        // 跃迁切入倾向（apex）
    kite: 0.55         // 保持理想距离的倾向（concord 风筝）
  };

  var DOCTRINES = {
    concord: [
      { id: 'balanced', name: '均衡', desc: '稳扎稳打：兼顾占点与火力，集火落单目标，适时增援与轨道支援。',
        weights: { aggression: 0.5, caution: 0.55, objective: 0.6, focus: 0.65, overwatch: 0.65, ability: 0.65, reinforce: 0.85, strike: 0.65, blink: 0, kite: 0.55 } },
      { id: 'aggressive', name: '激进', desc: '火力压制、正面推进：主动接敌，优先输出与击毁。',
        weights: { aggression: 0.85, caution: 0.25, objective: 0.45, focus: 0.75, overwatch: 0.35, ability: 0.7, reinforce: 0.85, strike: 0.85, blink: 0, kite: 0.3 } },
      { id: 'cautious', name: '保守', desc: '稳扎稳打：依托掩体与警戒火网，远程风筝，减少暴露。',
        weights: { aggression: 0.3, caution: 0.9, objective: 0.75, focus: 0.7, overwatch: 0.9, ability: 0.55, reinforce: 0.85, strike: 0.55, blink: 0, kite: 0.8 } },
      { id: 'trickster', name: '谋略', desc: '机制流：优先轨道轰炸、联合火力与电磁压制，抢占增援通道。',
        weights: { aggression: 0.5, caution: 0.45, objective: 0.65, focus: 0.55, overwatch: 0.5, ability: 0.95, reinforce: 0.6, strike: 0.95, blink: 0, kite: 0.55 } }
    ],
    apex: [
      { id: 'balanced', name: '均衡', desc: '稳固推进：兼顾占点与击杀，找机会斩杀敌方关键单位。',
        weights: { aggression: 0.6, caution: 0.45, objective: 0.5, focus: 0.75, overwatch: 0.35, ability: 0.75, reinforce: 0.85, strike: 0.65, blink: 0.65, kite: 0.15 } },
      { id: 'aggressive', name: '激进', desc: '斩首强攻：跃迁突进，优先击杀指挥、炮兵与落单单位。',
        weights: { aggression: 0.95, caution: 0.15, objective: 0.35, focus: 0.95, overwatch: 0.15, ability: 0.65, reinforce: 0.8, strike: 0.75, blink: 0.8, kite: 0 } },
      { id: 'cautious', name: '保守', desc: '蓄势待发：利用回血、掩体与跃迁保存实力，等待敌方暴露破绽。',
        weights: { aggression: 0.35, caution: 0.85, objective: 0.6, focus: 0.8, overwatch: 0.55, ability: 0.85, reinforce: 0.85, strike: 0.55, blink: 0.55, kite: 0.1 } },
      { id: 'trickster', name: '谋略', desc: '奇袭机制：陨星之手砸坠舰、星跃切入、裂穹震收割，抢夺据点。',
        weights: { aggression: 0.6, caution: 0.4, objective: 0.65, focus: 0.7, overwatch: 0.4, ability: 0.95, reinforce: 0.55, strike: 0.85, blink: 0.95, kite: 0.1 } }
    ],
    // v0.63：天堂航空（heaven）风格。远距跃迁 blink>0（会用 40 格跃迁）；轻步兵靠通用评分占点/输出。
    heaven: [
      { id: 'balanced', name: '均衡', desc: '机动占点：航空兵远距跃迁抢点，冯中儒瞬移弹点名指挥/重武器。',
        weights: { aggression: 0.55, caution: 0.5, objective: 0.7, focus: 0.65, overwatch: 0.45, ability: 0.8, reinforce: 0.8, strike: 0.55, blink: 0.85, kite: 0.4 } },
      { id: 'aggressive', name: '激进', desc: '跃迁突进：优先切入并击杀敌方关键人员。',
        weights: { aggression: 0.8, caution: 0.3, objective: 0.55, focus: 0.8, overwatch: 0.3, ability: 0.75, reinforce: 0.8, strike: 0.55, blink: 0.95, kite: 0.25 } },
      { id: 'cautious', name: '保守', desc: '轻兵慎行：利用跃迁换位与掩体，先站住点再消耗。',
        weights: { aggression: 0.35, caution: 0.75, objective: 0.75, focus: 0.65, overwatch: 0.65, ability: 0.85, reinforce: 0.8, strike: 0.45, blink: 0.6, kite: 0.45 } },
      { id: 'trickster', name: '谋略', desc: '奇袭机制：瞬移弹优先打关键人员，跃迁抢点/断节奏。',
        weights: { aggression: 0.55, caution: 0.45, objective: 0.75, focus: 0.7, overwatch: 0.4, ability: 0.95, reinforce: 0.65, strike: 0.55, blink: 1.0, kite: 0.3 } }
    ],
    // v0.64：天堂铁路（railway）。安妮三技能 + 铁道兵锁血；blink 为 0（无跃迁），ability 高。
    railway: [
      { id: 'balanced', name: '均衡', desc: '铁道防线：安妮视环/伞/布道时机，铁道兵抱团占点。',
        weights: { aggression: 0.5, caution: 0.55, objective: 0.75, focus: 0.65, overwatch: 0.5, ability: 0.85, reinforce: 0.7, strike: 0.5, blink: 0, kite: 0.45 } },
      { id: 'aggressive', name: '激进', desc: '列车压境：安妮主动开 8 号环消耗，铁道兵前压。',
        weights: { aggression: 0.78, caution: 0.32, objective: 0.62, focus: 0.75, overwatch: 0.35, ability: 0.85, reinforce: 0.7, strike: 0.5, blink: 0, kite: 0.3 } },
      { id: 'cautious', name: '保守', desc: '护伞优先：安妮先开 35 号伞/回血，宁可让点也不送。',
        weights: { aggression: 0.35, caution: 0.8, objective: 0.75, focus: 0.65, overwatch: 0.65, ability: 0.85, reinforce: 0.7, strike: 0.45, blink: 0, kite: 0.5 } },
      { id: 'trickster', name: '谋略', desc: '布道控场：安妮抓魅惑窗口，反制敌方轨道锁定。',
        weights: { aggression: 0.55, caution: 0.45, objective: 0.75, focus: 0.7, overwatch: 0.45, ability: 0.95, reinforce: 0.65, strike: 0.55, blink: 0, kite: 0.4 } }
    ]
  };

  function doctrineList(side) {
    return DOCTRINES[side] || DOCTRINES.concord;
  }
  function getDoctrines(side) {
    return doctrineList(side).map(function (d) { return { id: d.id, name: d.name, desc: d.desc }; });
  }
  function weightsFor(side, id) {
    var list = doctrineList(side);
    var found = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { found = list[i]; break; }
    var src = found ? found.weights : list[0].weights;
    var out = {};
    Object.keys(BASE_WEIGHTS).forEach(function (k) { out[k] = BASE_WEIGHTS[k]; });
    Object.keys(src).forEach(function (k) { if (typeof src[k] === 'number' && isFinite(src[k])) out[k] = src[k]; });
    return out;
  }
  // 把 opts.doctrine / state.doctrine[side] 统一成权重对象。
  // 支持：id 字符串；权重对象（可带 id 作基底）；{concord:..., apex:...} 映射；缺省 balanced。
  function resolveDoctrine(side, raw) {
    if (raw == null) return weightsFor(side, 'balanced');
    if (typeof raw === 'string') return weightsFor(side, raw);
    if (typeof raw === 'object') {
      var src = raw;
      if (src[side] != null && (typeof src[side] === 'string' || (typeof src[side] === 'object' && src[side] !== null && !isWeightLike(src[side])))) src = src[side];
      if (typeof src === 'string') return weightsFor(side, src);
      if (src && typeof src === 'object') {
        var base = weightsFor(side, typeof src.id === 'string' ? src.id : 'balanced');
        Object.keys(src).forEach(function (k) {
          if (k === 'id' || k === 'name' || k === 'desc') return;
          if (typeof src[k] === 'number' && isFinite(src[k]) && k in BASE_WEIGHTS) base[k] = src[k];
        });
        return base;
      }
    }
    return weightsFor(side, 'balanced');
  }
  function isWeightLike(o) {
    if (!o || typeof o !== 'object') return false;
    for (var i = 0; i < WEIGHT_KEYS.length; i++) if (typeof o[WEIGHT_KEYS[i]] === 'number') return true;
    return false;
  }
  var WEIGHT_KEYS = Object.keys(BASE_WEIGHTS);

  // ================================================================ 小工具
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  // v0.63：泛化阵营。旧对局 state.sides 缺省时保持 concord/apex；新对局 state.sides 可为 heaven/concord/apex 任两方。
  function sidesOf(state) {
    if (state && Array.isArray(state.sides) && state.sides.length) return state.sides;
    if (state && state.cp && typeof state.cp === 'object') {
      var ks = Object.keys(state.cp);
      if (ks.length >= 2) return ks;
    }
    return ['concord', 'apex'];
  }
  function other(side, state) {
    if (state) {
      var ss = sidesOf(state);
      for (var si = 0; si < ss.length; si++) if (ss[si] !== side) return ss[si];
    }
    return side === 'concord' ? 'apex' : 'concord';
  }
  function sideKnown(side, state) {
    if (typeof side !== 'string') return false;
    if (state && Array.isArray(state.sides) && state.sides.indexOf(side) >= 0) return true;
    if (side === 'concord' || side === 'apex') return true;
    return !!(typeof WG !== 'undefined' && WG.SIDE_NAMES && WG.SIDE_NAMES[side]);
  }
  function cellKey(x, y) { return x + ',' + y; }
  function parseKey(k) { var p = k.split(','); return { x: +p[0], y: +p[1] }; }

  function terrainAt(ctx, arena, x, y) {
    if (x < 0 || y < 0 || x >= arena.width || y >= arena.height) return null;
    return ctx.content.terrains[arena.terrain[y][x]] || null;
  }
  function coverAt(ctx, arena, x, y) {
    if (x < 0 || y < 0 || x >= arena.width || y >= arena.height) return 0;
    var t = ctx.content.terrains[arena.terrain[y][x]];
    return t && isNum(t.cover) ? t.cover : 0;
  }
  // 烟幕等地形：blocksLaser=true 时激光无法命中该格上的目标。
  function blocksLaserAt(ctx, arena, x, y) {
    var t = terrainAt(ctx, arena, x, y);
    return !!(t && t.blocksLaser);
  }
  // ================================================================ v0.5 footprint 基础
  // unit.footprint = [[dx,dy],...]（相对锚点；[0,0]=锚点）；旧内容/旧引擎没有该字段时按单格。
  // 占位/移动/AoE/占点/队形按 cells；cover/LOS/射界/射程/方向仍按锚点（与引擎一致）。
  function hasFootprintSupport(unit) {
    return !!(unit && Array.isArray(unit.footprint) && unit.footprint.length);
  }
  // 引擎占用格口径探测缓存：'axial'（cells 为 axial 偏移，_cellsAt 语义，应为正确）或 'raw'（_canPlaceFootprint 直接当 offset 增量；
  // 某些引擎版本出现过的口径）。AI 两种都支持，运行时与 WG.getReachable 对照后自动选，不改引擎。
  var placementMode = null;
  function placementCells(unit, x, y, mode) {
    var off = unitOffsets(unit), out = [];
    if (mode === 'raw') {
      for (var i = 0; i < off.length; i++) out.push({ x: x + (off[i][0] || 0), y: y + (off[i][1] || 0) });
      return out;
    }
    var oddY = ((y % 2) + 2) % 2;
    for (var j = 0; j < off.length; j++) {
      var dr = off[j][1] || 0, ny = y + dr, oddNy = ((ny % 2) + 2) % 2;
      out.push({ x: x + (off[j][0] || 0) + Math.round((dr + oddY - oddNy) / 2), y: ny });
    }
    return out;
  }
  function reachMatches(got, eng) {
    if (!got || !eng || got.length !== eng.length) return false;
    var map = {};
    for (var i = 0; i < eng.length; i++) map[cellKey(eng[i].x, eng[i].y)] = eng[i].cost;
    for (var j = 0; j < got.length; j++) {
      if (map[cellKey(got[j].x, got[j].y)] !== got[j].cost) return false;
    }
    return true;
  }
  function unitOffsets(unit) {
    var fp = unit && unit.footprint;
    return (Array.isArray(fp) && fp.length) ? fp : [[0, 0]];
  }
  // unit.footprint 的 cells 是“相对锚点的 axial 偏移 (dq,dr)”（与引擎 _cellsAt 同口径），
  // 不是直接的 offset 增量：锚点 hex→cube 加偏移后再转回 odd-r offset。
  function unitCellsAt(unit, x, y) {
    var off = unitOffsets(unit), out = [];
    var oddY = ((y % 2) + 2) % 2;
    for (var i = 0; i < off.length; i++) {
      var dr = off[i][1] || 0;
      var ny = y + dr;
      var oddNy = ((ny % 2) + 2) % 2;
      var nx = x + (off[i][0] || 0) + Math.round((dr + oddY - oddNy) / 2);
      out.push({ x: nx, y: ny });
    }
    return out;
  }
  function unitCellsNow(unit) {
    if (typeof WG.getUnitCells === 'function') return WG.getUnitCells(unit);
    return unitCellsAt(unit, unit.x, unit.y);
  }
  function cellsMinDistToHex(cells, cx, cy) {
    var best = 99;
    for (var i = 0; i < cells.length; i++) {
      var d = WG.hexDistance(cells[i].x, cells[i].y, cx, cy);
      if (d < best) best = d;
    }
    return best;
  }
  function unitMinDistAt(unit, x, y, cx, cy) {
    return cellsMinDistToHex(unitCellsAt(unit, x, y), cx, cy);
  }
  function unitMinDistToHex(unit, cx, cy) {
    if (typeof WG.hexToUnitMinDistance === 'function') return WG.hexToUnitMinDistance(cx, cy, unit);
    return cellsMinDistToHex(unitCellsNow(unit), cx, cy);
  }
  function unitsMinDist(a, b) {
    if (typeof WG.getUnitMinDistance === 'function') return WG.getUnitMinDistance(a, b);
    var ca = unitCellsNow(a), cb = unitCellsNow(b), best = 99;
    for (var i = 0; i < ca.length; i++) for (var j = 0; j < cb.length; j++) {
      var d = WG.hexDistance(ca[i].x, ca[i].y, cb[j].x, cb[j].y);
      if (d < best) best = d;
    }
    return best;
  }
  // v0.7 分层占位：ground / air / space。air 与 ground 可同格；air-air/ground-ground/space 不叠。
  function layerOfDomain(dom) {
    if (typeof WG.unitLayer === 'function') { try { return WG.unitLayer(dom); } catch (e) { /* fallthrough */ } }
    return dom === 'air' ? 'air' : (dom === 'space' ? 'space' : 'ground');
  }
  function occKey(layer, x, y) { return layer + '|' + cellKey(x, y); }
  // occ 的 value = 占位方 side（v0.7 友军 transit 需要区分友/敌）；key 含层。
  // v0.7 边缘距离：两组 cell 的最近格距；目标最近格（供 arc：攻击者锚点→目标最近格）。
  function minDistBetweenCells(ca, cb) {
    var best = 99;
    for (var i = 0; i < ca.length; i++) for (var j = 0; j < cb.length; j++) {
      var d = WG.hexDistance(ca[i].x, ca[i].y, cb[j].x, cb[j].y);
      if (d < best) best = d;
    }
    return best;
  }
  function nearestCellToHex(cells, cx, cy) {
    var best = cells[0] || { x: cx, y: cy }, bd = 99;
    for (var i = 0; i < cells.length; i++) {
      var d = WG.hexDistance(cx, cy, cells[i].x, cells[i].y);
      if (d < bd) { bd = d; best = cells[i]; }
    }
    return best;
  }
  // 单位在 (x,y) 时，与目标单位（当前位置）的边缘距离。
  function unitEdgeDistAt(unit, x, y, target) {
    return minDistBetweenCells(unitCellsAt(unit, x, y), unitCellsNow(target));
  }
  function weaponIsMelee(wp) {
    return !!wp && (wp.melee === true || Number(wp.range) <= 1);
  }
  // v0.27：移动后近战折扣只认显式 melee:true（格斗刃/圣盾重锤等 range1 武器不享受）。
  function weaponMeleeFlag(wp) { return !!(wp && wp.melee === true); }
  // v0.35：炮塔工程师（能布置/回收炮塔的支援单位）——站位靠后、不贴脸；不主动钻敌步兵格。
  function isTurretSupport(unit) {
    var a = unit && unit.abilities;
    return !!(a && (a.indexOf('apex_deploy_turret') >= 0 || a.indexOf('apex_salvage') >= 0));
  }
  // v0.36：只有警戒武器（overwatchOnly）的单位（天谴者）——不能主动攻击，只当受保护的对地平台；走位靠后、靠友舰掩护。
  function onlyOverwatchPlatform(unit) {
    var ws = unit && unit.weapons;
    if (!ws || !ws.length) return false;
    for (var i = 0; i < ws.length; i++) if (!ws[i].overwatchOnly) return false;
    return true;
  }
  // v0.35：到最近舰骸格的距离（ctx.wrecks 在 buildCtx 预扫；无则 99）。炮塔工程师会靠向舰骸（回收/掩体布置）。
  function nearestWreckDist(ctx, x, y) {
    var ws = (ctx && ctx.wrecks) || [];
    var best = 99;
    for (var i = 0; i < ws.length; i++) {
      var d = WG.hexDistance(x, y, ws[i].x, ws[i].y);
      if (d < best) best = d;
    }
    return best;
  }
  // v0.27：相邻敌方远程惩罚/远程武器口径：非 melee:true 且射程 > 1（与引擎同口径）。
  function weaponIsRangedForPenalty(wp) {
    return !!wp && wp.melee !== true && Number(wp.range) > 1;
  }
  function adjacentRangedPenaltyRule(rules) {
    var p = rules && rules.adjacentRangedPenalty;
    return isNum(p) && p > 0 ? p : 0;
  }
  function meleeMoveDiscountRule(rules) {
    var n = rules && rules.meleeMoveDiscount;
    return isNum(n) ? Math.max(0, Math.floor(n)) : 0;
  }
  function enemyPassCostMultRule(rules) {
    var n = rules && rules.enemyPassCostMult;
    return isNum(n) ? Math.max(1, n) : 2;
  }
  function buildOccupancy(arena, excludeUid) {
    var occ = {};
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (excludeUid && u.uid === excludeUid) continue;
      if (u.boarded) continue; // v0.20 跳帮中：位置跟随舰、不占格（引擎 _unitAtCell 跳过）
      var lay = layerOfDomain(u.domain);
      var cs = unitCellsNow(u);
      for (var j = 0; j < cs.length; j++) { var okk = occKey(lay, cs[j].x, cs[j].y); if (!occ[okk]) occ[okk] = u.side; } // v0.12: first unit wins like engine _unitAtCell
    }
    return occ;
  }
  // footprint 在 (x,y) 锚点是否可放（与引擎 _canPlaceFootprint 同口径）：
  // 全部 cell 在界内；地面形态全部 cell 可通行；同层不被任何其他单位占（敌我都不行；allowFriendly 时允许穿过同层友军）。
  // v0.27：allowEnemyPass（仅 passThroughEnemy 单位、仅移动经过格）允许穿过同层敌方单位所在格；终点仍不允许。
  function footprintPlaceOK(ctx, arena, x, y, unit, domOverride, occ, mode, allowFriendly, allowEnemyPass) {
    var dom = domOverride || unit.domain;
    var lay = layerOfDomain(dom);
    var cells = placementCells(unit, x, y, mode || placementMode || 'axial');
    occ = occ || buildOccupancy(arena, unit.uid);
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (!WG.inBounds(arena, c.x, c.y)) return false;
      if (dom === 'ground') {
        var t = ctx.content.terrains[arena.terrain[c.y][c.x]];
        if (!t || t.passable === false) return false;
      }
      var who = occ[occKey(lay, c.x, c.y)];
      if (who) {
        // v0.12（引擎 ECF1D2）：同格恰好 1 个敌方步兵才允许 infiltrator 进入/穿过；同层恰好 1 个友军才允许 transit。
        var cellOcc = [];
        for (var oi = 0; oi < arena.units.length; oi++) {
          var ou = arena.units[oi];
          if (ou.uid === unit.uid || ou.boarded || layerOfDomain(ou.domain) !== lay) continue;
          var ocs = unitCellsNow(ou);
          for (var oj = 0; oj < ocs.length; oj++) if (ocs[oj].x === c.x && ocs[oj].y === c.y) { cellOcc.push(ou); break; }
        }
        if (unit.infiltrator && dom === 'ground' && who !== unit.side) {
          if (cellOcc.length === 1 && cellOcc[0].infantry && cellOcc[0].side !== unit.side) continue;
        }
        if (allowFriendly && who === unit.side && cellOcc.length === 1) continue; // v0.7：移动经过格可穿过同层友军（恰好 1 个）
        // v0.27：passThroughEnemy 移动经过格可穿过同层敌方单位所在格（与引擎 allowEnemyPass 同口径：任一格有敌方即放行）。
        if (allowEnemyPass) {
          var hasEnemyOcc = false;
          for (var eoi = 0; eoi < cellOcc.length; eoi++) if (cellOcc[eoi].side !== unit.side) { hasEnemyOcc = true; break; }
          if (hasEnemyOcc) continue;
        }
        return false;
      }
    }
    return true;
  }
  // v0.55：交叉火力每步闪避惩罚（引擎 _crossfireStep 默认10；rules.crossfireStepPenalty 可配）——buildCtx 时同步
  var CROSSFIRE_STEP = 10;
  // v0.5 交叉火力：目标 attackDirs 存方向索引 0..5（WG.directionBetween 同一套）；
  // 本次方向与所有已有方向的最大夹角步数 × CROSSFIRE_STEP 加到有效闪避里（引擎 _crossfirePenalty）。
  function crossfirePenaltyFor(target, atkX, atkY, targetX, targetY) {
    var dirs = target && target.attackDirs;
    if (!dirs || !dirs.length) return 0;
    var dir = WG.directionBetween(atkX, atkY, targetX, targetY);
    var maxStep = 0;
    for (var i = 0; i < dirs.length; i++) {
      var diff = Math.abs(dirs[i] - dir);
      diff = Math.min(diff, 6 - diff);
      if (diff > maxStep) maxStep = diff;
    }
    return maxStep * CROSSFIRE_STEP; // v0.55：60°/10、120°/20、180°/30
  }
  // 围猎光环：攻击方阵营中带 evasionAura 的单位，对 (tx,ty) 处目标的有效闪避削减之和（多台可叠加）。
  // mover：若攻击方是“假设移动到 (mx,my) 的单位”，其自身光环按假设位置计算（用于落点估值）。
  function auraPenaltyAt(ctx, auraSide, tx, ty, mover) {
    var list = auraSide === ctx.side ? ctx.allies : ctx.enemies;
    var pen = 0;
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a.evasionAura) continue;
      var ax = (mover && a.uid === mover.uid) ? mover.x : a.x;
      var ay = (mover && a.uid === mover.uid) ? mover.y : a.y;
      var r = a.evasionAura.radius != null ? a.evasionAura.radius : 1;
      if (WG.hexDistance(ax, ay, tx, ty) <= r) pen += (a.evasionAura.penalty || 0);
    }
    return pen;
  }
  // 武器是否还有弹药（v0.3：unit.weaponAmmo[wi]；null/undefined = 无限；旧引擎无该字段按无限处理）。
  function weaponHasAmmo(unit, wi) {
    if (unit.weaponAmmo && unit.weaponAmmo[wi] != null) return unit.weaponAmmo[wi] > 0;
    return true;
  }
  // v0.8：武器可用 = 未用 + 有弹 + 不在冷却（引擎 _weaponOnCooldown：until >= round 不可用）。
  // v0.14：分域属性（domainStats）——当前形态的 move/evasion；无则回退旧字段。
  function unitMoveOf(u) {
    var ds = u && u.domainStats && u.domainStats[u.domain];
    if (ds && isNum(ds.move)) return ds.move;
    return isNum(u && u.move) ? u.move : 0;
  }
  function unitEvasionOf(u) {
    var ds = u && u.domainStats && u.domainStats[u.domain];
    if (ds && isNum(ds.evasion)) return ds.evasion;
    return isNum(u && u.evasion) ? u.evasion : 0;
  }
  // v0.14：帝国步兵受伤后火力下降（0.5+0.5*hp/maxHp）；伤害向下取整至少 1（引擎 _applyAttack 同口径）。
  function attackerFireMul(attacker) {
    if (!attacker || !attacker.infantry) return 1;
    var m = attacker.maxHp || 1;
    return 0.5 + 0.5 * ((attacker.hp || 0) / m);
  }
  function attackerShotDamage(weapon, attacker, target) {
    var d = isNum(weapon.damage) ? weapon.damage : 0;
    if (attacker && attacker.infantry) d = Math.max(1, Math.round(d * attackerFireMul(attacker)));
    // v0.45：反步兵加成（妖灵闪电链等）对步兵直击 ×bonusVsInfantry（与引擎 _applyAttack 同口径）
    if (weapon && weapon.bonusVsInfantry && target && target.infantry) {
      d = Math.max(1, Math.round(d * Math.max(1, Number(weapon.bonusVsInfantry))));
    }
    // v0.26/v0.57 圣裁：对非 Angel 只在 nonAngelMult<1 时减伤（v0.57 圣骑无此减伤；默认1）
    if (weapon && weapon.angelBane && target && target.templateId !== 'apex_vanguard') {
      var bm = isNum(weapon.angelBane.nonAngelMult) ? weapon.angelBane.nonAngelMult : 1;
      d = Math.max(1, Math.round(d * bm));
    }
    return d;
  }
  // v0.46：轨道轰炸拦截镜像——轨道上任意敌方天使之羽（存活、未跳帮、AP≥1）会拦截一次轰炸（轰炸无伤害/无弹坑，天使 AP−1）。
  function orbitalBombardInterceptor(state, attacker) {
    var orbit = null;
    if (state && state.arenas) for (var k in state.arenas) { if (state.arenas[k] && state.arenas[k].type === 'orbit') { orbit = state.arenas[k]; break; } }
    if (!orbit) return null;
    var best = null;
    for (var i = 0; i < (orbit.units || []).length; i++) {
      var u = orbit.units[i];
      if (!u || u.hp <= 0 || u.side === attacker.side || u.boarded) continue;
      if (u.templateId !== 'apex_vanguard') continue;
      if ((u.ap || 0) < 1) continue;
      if (!best || (u.ap || 0) > (best.ap || 0)) best = u;
    }
    return best;
  }
  // v0.46：被敌方轨道激光锁定（beam.targetUid=本单位）时，剩余每跳的期望伤害价值；用于威胁估值与“星跃断光束”收益。
  function beamThreatFor(ctx, unit) {
    if (!unit || !ctx.state || !ctx.state.beams || !ctx.state.beams.length) return 0;
    var worth = worthOf(ctx, unit);
    var total = 0;
    for (var i = 0; i < ctx.state.beams.length; i++) {
      var b = ctx.state.beams[i];
      if (!b || b.targetUid !== unit.uid || b.side === unit.side) continue;
      var remain = Math.max(0, Math.floor(b.remaining != null ? b.remaining : 0));
      if (!(remain > 0)) continue;
      var dmg = (Array.isArray(b.damageByDistance) && b.damageByDistance.length) ? b.damageByDistance[0] : 12;
      var sh = Math.min(unit.shield || 0, dmg);
      var rem = dmg - sh;
      var hp = Math.min(unit.hp || 0, Math.max(0, rem - (unit.armor || 0)));
      total += remain * (hp * worth + sh * worth * 0.3);
    }
    return total;
  }
  // v0.45：妖灵噪音威慑——敌方步兵在妖灵 radius 内时命中 −hitPenalty（不叠层，取最大；与引擎 _noiseDeterrencePenalty 同口径）。
  function noisePenaltyFor(ctx, attacker) {
    if (!attacker || !attacker.infantry) return 0;
    var arena = (ctx.state && ctx.state.arenas && ctx.state.arenas[attacker.arenaId]) || ctx.arena;
    if (!arena || !arena.units) return 0;
    var aCells = unitCellsNow(attacker);
    var pen = 0;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (!u || u.side === attacker.side || u.hp <= 0 || !u.noiseAura) continue;
      var r = u.noiseAura.radius != null ? Math.max(0, Number(u.noiseAura.radius)) : 0;
      if (minDistBetweenCells(aCells, unitCellsNow(u)) > r) continue;
      if (u.noiseAura.infantryOnly !== false && !attacker.infantry) continue;
      var p = u.noiseAura.hitPenalty != null ? Math.max(0, Number(u.noiseAura.hitPenalty)) : 15;
      if (p > pen) pen = p;
    }
    return pen;
  }
  // v0.45：被毁后原地变成另一个单位（妖灵→铁壁）时，击杀价值要扣掉“还站着一个新单位”；目标优先级也不应当作一次清空。
  function spawnWorthOf(ctx, target) {
    if (!target || !target.spawnOnDeath) return 0;
    var tpl = ctx.content && ctx.content.units && ctx.content.units[target.spawnOnDeath];
    if (!tpl) return 0;
    return computeWorth(ctx.content, target.side, tpl.hp || 0, tpl.shield || 0, tpl.orbitPower || 0, tpl.weapons, tpl.abilities, tpl.role);
  }
  // v0.45：普通 splash 的反步兵/集群估值。v0.46：forceBonus=true 时给“全吞但仍结算 splash”的 wide 路径用（所有 splash 武器）。
  function splashUnitsValue(ctx, attacker, weapon, target, p, forceBonus, selfPos) {
    if (!weapon || !(weapon.splash > 0)) return 0;
    if (!forceBonus && !(weapon.bonusVsInfantry > 0)) return 0;
    if (!target || target.domain !== 'ground' || !ctx.arena) return 0;
    var splash = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
    var sr = weapon.splashRadius != null ? Math.max(0, weapon.splashRadius) : 1;
    var bonus = (ctx.rules && ctx.rules.splashOverlapBonus != null) ? Number(ctx.rules.splashOverlapBonus) : 0.25;
    var bvi = (weapon.bonusVsInfantry > 0) ? Math.max(1, Number(weapon.bonusVsInfantry)) : 1;
    var sum = 0;
    for (var i = 0; i < ctx.arena.units.length; i++) {
      var u = ctx.arena.units[i];
      if (!u || u.hp <= 0) continue;
      if (unitMinDistToHex(u, target.x, target.y) > sr) continue;
      var uc = unitCellsNow(u), overlap = 0;
      for (var k = 0; k < uc.length; k++) if (WG.hexDistance(uc[k].x, uc[k].y, target.x, target.y) <= sr) overlap++;
      if (!(overlap > 0)) continue;
      var factor = 1 + bonus * Math.max(0, overlap - 1); // 普通 splash：首格不加成（引擎 _applySplashArea 口径）
      var amount = Math.max(1, Math.round(splash * factor));
      if (u.infantry && bvi > 1) amount = Math.max(1, Math.round(amount * bvi));
      sum += strikeDamageValue(ctx, u, amount, u.side === attacker.side ? -1.6 : 1);
    }
    return p * sum;
  }
  function infantrySplashValue(ctx, attacker, weapon, target, p, selfPos) {
    return splashUnitsValue(ctx, attacker, weapon, target, p, false, selfPos);
  }
  // ================================================================ v0.70：范围伤害 v2（按格独立结算）估值
  // 规则（docs/v0.70）：中心格只直击；半径 r=1..R 每格 P[r]；每个压到溅射格的存活单位各用“自己的命中率”
  // 掷一次（含主目标/友军/自己），压到多格则 cellDamage=ΣP[r]（中心格不加）；每发独立；中心没中也结算；
  // 一次性导弹巢 shots=6：6 发逐发直击 + 6 套范围（每套都按上面算）。旧规则（无 rules.splashDecayDefault）走旧函数。
  function splashV2Profile(ctx, weapon) {
    if (!weapon) return null;
    if (typeof WG.weaponSplashProfile === 'function') {
      try {
        var pr = WG.weaponSplashProfile(weapon, ctx.rules);
        if (pr && pr.enabled && pr.mode === 'v2' && Array.isArray(pr.values) && pr.values.length) return pr;
      } catch (e) { /* fallback below */ }
    }
    if (ctx.rules && ctx.rules.splashDecayDefault != null) {
      var arr = Array.isArray(weapon.splashByRadius) ? weapon.splashByRadius : null;
      if (arr && arr.length) {
        return { enabled: true, radius: Math.max(1, Number(weapon.splashRadius) || arr.length), values: arr.map(Number), mode: 'v2' };
      }
    }
    return null;
  }
  function splashV2Area(ctx, attacker, weapon, target, profile, selfPos) {
    if (!profile || !target || !ctx.arena) return null;
    var values = profile.values || [];
    var radius = Math.max(0, Math.min(values.length, Number(profile.radius) || values.length));
    if (!(radius > 0)) return null;
    var shots = Math.max(1, Math.floor(weapon && weapon.shots ? weapon.shots : 1));
    var bvi = (weapon.bonusVsInfantry > 0) ? Math.max(1, Number(weapon.bonusVsInfantry)) : 1;
    var ax = selfPos ? selfPos.x : attacker.x, ay = selfPos ? selfPos.y : attacker.y;
    var airTarget = target.domain !== 'ground';
    var sum = 0, units = [];
    for (var i = 0; i < ctx.arena.units.length; i++) {
      var u = ctx.arena.units[i];
      if (!u || u.hp <= 0 || u.boarded) continue;
      if (airTarget && u.domain === 'ground') continue; // 空中/太空中心：只溅射非地面单位（旧 splashAirOnly 口径）
      var cells = (u.uid === attacker.uid && selfPos) ? unitCellsAt(u, ax, ay) : unitCellsNow(u);
      var cellDmg = 0, overlap = 0;
      for (var k = 0; k < cells.length; k++) {
        var r = WG.hexDistance(cells[k].x, cells[k].y, target.x, target.y);
        if (r >= 1 && r <= radius) {
          var v = Math.max(0, Number(values[r - 1]) || 0);
          if (v > 0) { cellDmg += v; overlap++; }
        }
      }
      if (!(cellDmg > 0)) continue;
      if (u.infantry && bvi > 1) cellDmg = Math.max(1, Math.round(cellDmg * bvi));
      // 每个被溅射单位用它自己的命中率（自己的闪避/掩体/压制/交叉/抵近等），不是复制中心命中率。
      var coverU = (u.domain === 'ground' && !isDescendingNow(ctx, u)) ? coverAt(ctx, ctx.arena, u.x, u.y) : 0;
      var chance = estimateHit(ctx, attacker, u, weapon, u.x, u.y, coverU, blocksLaserAt(ctx, ctx.arena, u.x, u.y), 0, selfPos || null, crossfirePenaltyFor(u, ax, ay, u.x, u.y));
      if (chance < 0) chance = 0;
      var pU = Math.max(0, Math.min(1, chance / 100));
      if (!(pU > 0)) continue;
      var sign = u.side === attacker.side ? -1.6 : 1;
      var unitVal = pU * strikeDamageValue(ctx, u, cellDmg, sign) * shots;
      sum += unitVal;
      units.push({ uid: u.uid, templateId: u.templateId, isTarget: u.uid === target.uid, overlap: overlap, cellDamage: cellDmg, chance: chance, shots: shots, value: unitVal, side: u.side });
    }
    return { value: sum, units: units, shots: shots, profile: profile };
  }
  function splashV2Value(ctx, attacker, weapon, target, profile, selfPos) {
    var r = splashV2Area(ctx, attacker, weapon, target, profile, selfPos);
    return r ? r.value : 0;
  }
  // v0.26：移动 AP 信息（非舰每次 1AP；战舰每回合前 N 次免费；可多次移动）。
  function moveInfoOf(state, unit) {
    if (typeof WG.getMoveInfo === 'function') {
      try { var mi = WG.getMoveInfo(state, unit.uid); if (mi && mi.ok) return mi; } catch (e) { /* fallback */ }
    }
    return { ok: true, cost: 0, baseCost: 1, free: true, ap: unit.ap, canAfford: true, ship: !!unit.ship, moved: !!unit.moved, moveCost: unitMoveOf(unit), moveCount: unit.moveCount || 0 };
  }
  // v0.42：广域护盾池——wideShieldShared 时与陆巡自身护盾共用（lc.shield）；旧内容仍用独立 lc.wideShield。
  function wideShieldPool(lc) {
    if (!lc) return 0;
    return lc.wideShieldShared ? (lc.shield || 0) : (lc.wideShield || 0);
  }
  // v0.14：陆行巡洋舰广域护盾（范围外攻击者 → 半径内目标；远程直接攻击全额吸收、不掷命中/不计规避护甲、不溢出）。
  // v0.42：共享池（lc.shield）>0 才生效；盾0即失效；旧内容独立 wideShield 兼容。
  function wideShieldFor(ctx, attacker, target, weapon, ax, ay, tx, ty) {
    if (!weapon || !target) return null;
    if ((weapon.range || 1) <= 1 || weapon.melee) return null;
    var arena = (ctx.state && ctx.state.arenas && ctx.state.arenas[target.arenaId]) || (ctx && ctx.arena);
    if (!arena) return null;
    var tCells = unitCellsAt(target, tx != null ? tx : target.x, ty != null ? ty : target.y);
    var aCells = unitCellsAt(attacker, ax != null ? ax : attacker.x, ay != null ? ay : attacker.y);
    for (var i = 0; i < arena.units.length; i++) {
      var lc = arena.units[i];
      if (lc.side !== target.side || lc.hp <= 0) continue;
      var pool = wideShieldPool(lc);
      if (!(pool > 0)) continue;
      if (!lc.wideShieldShared && !(lc.wideShieldMax > 0)) continue;
      var r = lc.wideShieldRadius || 0;
      if (r <= 0) continue;
      var lcCells = unitCellsNow(lc);
      if (minDistBetweenCells(tCells, lcCells) <= r && minDistBetweenCells(aCells, lcCells) > r) return { lc: lc, radius: r };
    }
    return null;
  }
  // v0.42：共享广域护盾会被“武器范围伤害”额外削盾——用引擎预览给攻击估值加/减这部分（友方 LC 被溅射→负）。
  // 直接攻击被广域护盾整次全吞时预览返回 []（不结算 splash），不会重复计。
  function wideSplashShieldValue(ctx, attacker, weapon, target, hitChance) {
    if (!weapon || !(weapon.splash > 0)) return 0;
    if (typeof WG.wideShieldAreaPreview !== 'function') return 0;
    var wi = -1;
    for (var k = 0; k < (attacker.weapons || []).length; k++) if (attacker.weapons[k] === weapon) { wi = k; break; }
    if (wi < 0) return 0;
    var prev = [];
    try { prev = WG.wideShieldAreaPreview(ctx.state, attacker.uid, target.uid, wi) || []; } catch (e) { return 0; }
    if (!prev.length) return 0;
    var p = Math.max(0, Math.min(1, (hitChance || 0) / 100));
    var val = 0;
    for (var i = 0; i < prev.length; i++) {
      var rec = prev[i];
      var lc = WG.getUnit(ctx.state, rec.lcUid);
      if (!lc) continue;
      var sign = (lc.side === attacker.side) ? -1.3 : 1; // 溅射打到自己人的共享盾 → 负价值；敌方盾 → 正价值
      val += p * (rec.damage || 0) * worthOf(ctx, lc) * 0.3 * sign;
    }
    return val;
  }
  // v0.48：是否还有存活的天使歼击舰（Angel 优先近战斩；有它时抑制远程导弹偏好/跳帮别的舰；v0.57 圣骑已另行处理）
  function hasAngelHunterAlive(ctx) {
    for (var i = 0; i < (ctx.enemies || []).length; i++) {
      var e = ctx.enemies[i];
      if (e && e.hp > 0 && hasAngelKillerWeapon(e)) return true; // v0.75：反天使能力，不按 templateId
    }
    return false;
  }
  // ================================================================ v0.69：天使之羽「保护队友」权重
  // 旧逻辑：有 hunter 存活时，非 hunter/非可跳帮舰/非圣骑 -80（远程再 -40）；天谴者 +100 被抵消。
  // 新逻辑：按“目标当前对高萌全体的实际威胁”给天使一个显式保护权重 P；P 叠加在原有 hunter/跳帮/圣骑
  // 优先级之上（-80/-40 保留，跳帮顶层选择不变），只有真正打得疼的支援/火力/重装才配得上 P：
  //   T(target) = Σ 当前站位/射程/领域可命中高萌单位的武器期望伤（damage×shots×命中率）
  //             + Σ 可打到高萌地面/空中单位的轨道技能（首档伤害×usesPerRound；天谴者轰炸/激光）
  //   P = 160 + min(1200, 16×T) + 20×(1-hp/maxHp) + 天谴者固定支援优先 1800  （仅高威胁角色；T=0 不加）
  // 高威胁角色：天谴者/航母/巡洋/护卫/驱逐/天使歼击舰（ship）、轨道防御、自行火炮、坦克/机甲/陆巡/
  // 激光/天使歼击炮车/重武器/防空/炮艇/指挥车/圣骑。普通步兵不在此列，不会被 -80 放过。
  // 天谴者额外固定 1800：它的轨道轰炸/激光跨战场打高萌后排，属于“全队级支援威胁”；实测即使 P=天谴者 2442、
  // 巡洋 1267，巡洋 3VP+船体价值仍让攻击估值略高（2220 vs 2221 的临界），故给足差值让可达时真的先打天谴者。
  // 两步规划：天使当前回合够不到、但下一回合「移动+最大射程」能到的高威胁目标，落点给
  // 0.5×P 的接近分（evalHex/cheapScore），避免只加分却永远到不了；可及时攻击的目标不走这条。
  // 另：本战场天谴者存活时，天使不换场/不转形态（maybeDomainSwitch），避免刚打两下就飞走导致 0 死。
  var ANGEL_PROTECT = { base: 160, perThreat: 16, threatCap: 1200, lowHp: 20, approach: 0.5, supportBonus: 1800 };
  function hasAngelBaneWeapon(u) { return !!(u && u.weapons && u.weapons.some(function (w) { return w && w.angelBane; })); }
  function hasAngelKillerWeapon(u) { return !!(u && u.weapons && u.weapons.some(function (w) { return w && w.angelKiller; })); }
  function hasCrossArenaOrbitalSupport(ctx, u) {
    if (!u || !ctx || !ctx.state || !ctx.state.content) return false;
    var abs = ctx.state.content.abilities || {};
    var list = u.abilities || [];
    for (var i = 0; i < list.length; i++) {
      var ab = abs[list[i]];
      if (!ab) continue;
      if ((ab.effect === 'strike' || ab.effect === 'orbitalLaser') && (ab.targetArena === 'anyGround' || ab.range >= 90)) return true;
    }
    return false;
  }
  function crossArenaSupportUses(ctx, u) {
    if (!u || !ctx || !ctx.state || !ctx.state.content) return 0;
    var abs = ctx.state.content.abilities || {}, n = 0;
    for (var i = 0; i < (u.abilities || []).length; i++) {
      var ab = abs[u.abilities[i]];
      if (!ab) continue;
      if ((ab.effect === 'strike' || ab.effect === 'orbitalLaser') && (ab.targetArena === 'anyGround' || ab.range >= 90)) n += (Number(ab.usesPerRound) || 1);
    }
    return n;
  }
  function angelThreatRole(target, ctx) {
    if (!target) return false;
    if (target.orbitalDefense || target.ship || (target.shipKillVP || 0) > 0) return true;
    if (hasAngelKillerWeapon(target) || hasAngelBaneWeapon(target)) return true;
    if (target.evasionAura) return true;
    // 能跨战场/远程打击的全队支援能力视为高威胁角色；由能力定义判断（不按 templateId）。
    if (ctx && ctx.state && ctx.state.content) {
      var abs = ctx.state.content.abilities || {};
      for (var i = 0; i < (target.abilities || []).length; i++) {
        var ab = abs[target.abilities[i]];
        if (!ab) continue;
        if ((ab.effect === 'strike' || ab.effect === 'orbitalLaser') && (ab.targetArena === 'anyGround' || ab.range >= 90)) return true;
      }
    }
    return false;
  }
  function angelThreatToAllies(ctx, enemy) {
    if (!enemy || enemy.hp <= 0 || !ctx || !ctx.state) return 0;
    var cache = ctx._angelThreatCache || (ctx._angelThreatCache = {});
    if (cache[enemy.uid] != null) return cache[enemy.uid];
    var state = ctx.state;
    var apex = [];
    for (var ai = 0; ai < state.arenaOrder.length; ai++) {
      var ar = state.arenas[state.arenaOrder[ai]];
      if (!ar) continue;
      for (var ui = 0; ui < ar.units.length; ui++) {
        var au = ar.units[ui];
        if (au && au.hp > 0 && !au.boarded && au.side === 'apex') apex.push(au);
      }
    }
    var total = 0;
    // 武器：只算当前站位/射程/领域确实够得着高萌单位的（像 incomingDamageValue 一样按当前局面）。
    for (var wi = 0; wi < (enemy.weapons || []).length; wi++) {
      var w = enemy.weapons[wi];
      if (!w) continue; // 保护权重按“本轮/下轮还能打”的潜力；live.fire 才严格按当前可用武器/弹药
      var raw = (Number(w.damage) || 0) * (Number(w.shots) || 1);
      if (!(raw > 0)) continue;
      var cross = w.crossArena === true;
      var can = false;
      for (var aj = 0; aj < apex.length; aj++) {
        var a = apex[aj];
        if (a.arenaId !== enemy.arenaId && !cross) continue; // 轨道防御炮等 crossArena 可跨战场打太空
        if (!weaponDomainOk(ctx, enemy, w, a)) continue;
        var d = cross ? 0 : unitsMinDist(enemy, a);
        if (d < (w.minRange || 0) || d > effectiveRangeFor(ctx, enemy, w)) continue;
        can = true; break;
      }
      if (can) total += raw * Math.max(0, Math.min(1, (Number(w.accuracy) || 50) / 100));
    }
    // 轨道技能：天谴者/巡洋的轨道轰炸/激光可跨战场打高萌地面/空中；有对应目标才算威胁。
    for (var bi = 0; bi < (enemy.abilities || []).length; bi++) {
      var ab = state.content && state.content.abilities && state.content.abilities[enemy.abilities[bi]];
      if (!ab || (ab.effect !== 'strike' && ab.effect !== 'orbitalLaser')) continue;
      var doms = ab.targetDomains || [];
      var canAb = false;
      for (var ak = 0; ak < apex.length; ak++) {
        var aa = apex[ak];
        if (doms.length && doms.indexOf(aa.domain) < 0) continue;
        if (ab.targetArena === 'anyGround' && aa.domain !== 'ground') continue;
        canAb = true; break;
      }
      if (!canAb) continue;
      var dmg = (ab.damageByDistance && ab.damageByDistance.length) ? Number(ab.damageByDistance[0]) : (Number(ab.damage) || 0);
      total += dmg * (Number(ab.usesPerRound) || 1);
    }
    cache[enemy.uid] = total;
    return total;
  }
  function angelProtectionBonus(ctx, attacker, target) {
    if (!attacker || !attacker.orbitalReaction || !target || target.hp <= 0) return 0;
    if (!angelThreatRole(target, ctx)) return 0;
    var t = angelThreatToAllies(ctx, target);
    var supUses = crossArenaSupportUses(ctx, target);
    var support = supUses > 0 ? 1400 * supUses : 0; // v0.75：按跨战场支援次数（天谴者3次>巡洋2次），不再按 templateId
    if (!(t > 0) && !(support > 0)) return 0;
    var hpFrac = target.maxHp ? Math.max(0, Math.min(1, target.hp / target.maxHp)) : 0;
    return ANGEL_PROTECT.base + Math.min(ANGEL_PROTECT.threatCap, t * ANGEL_PROTECT.perThreat) + (1 - hpFrac) * ANGEL_PROTECT.lowHp + support;
  }
  // v3.9：仅战略轨道战（state.scenario.id==='strategic_orbit'）的轨道层天使自保。
  // 不影响主游戏其它图（包括主游戏 orbit 想定 'orbit'）。
  function isStrategicOrbitState(state) {
    return !!(state && state.scenario && state.scenario.id === 'strategic_orbit');
  }
  function orbitAngelPreserve(ctx, unit) {
    return !!(unit && unit.templateId === 'apex_vanguard' && unit.side === 'apex' && unit.orbitalReaction &&
      ctx && ctx.arena && ctx.arena.type === 'orbit' && isStrategicOrbitState(ctx.state));
  }
  function orbitAngelHpRatio(unit) {
    return unit && unit.maxHp ? Math.max(0, Math.min(1, (unit.hp || 0) / unit.maxHp)) : 0;
  }
  function orbitWreckMarkClaimed(unit, w) {
    if (!unit || !w) return false;
    if (w.shipUid != null && unit._orbitWreckKeys && unit._orbitWreckKeys['ship:' + w.shipUid]) return true;
    if (w.id != null && unit._orbitWreckKeys && unit._orbitWreckKeys['wreck:' + w.id]) return true;
    return (unit.wreckTokens || []).some(function (t) {
      return t && ((w.shipUid != null && t.shipUid === w.shipUid) || (w.id != null && t.wreckId === w.id));
    });
  }
  function angelMaxStrikeRange(ctx, unit) {
    var mx = 0;
    for (var wi = 0; wi < (unit.weapons || []).length; wi++) {
      var w = unit.weapons[wi];
      if (!w || !weaponUsable(unit, wi, ctx.state)) continue;
      var r = effectiveRangeFor(ctx, unit, w);
      if (r > mx) mx = r;
    }
    return mx;
  }
  function angelApproachBonus(ctx, unit, x, y) {
    if (!unit || !unit.orbitalReaction || !ctx || !ctx.enemies || !ctx.arena) return 0;
    var maxR = angelMaxStrikeRange(ctx, unit);
    if (!(maxR > 0)) return 0;
    // v3.9：战略轨道战里低血天使不追“下回合才够得着”的威胁目标，先保命；主游戏其它图不变。
    if (orbitAngelPreserve(ctx, unit) && orbitAngelHpRatio(unit) <= 0.85) return 0;
    var move = unitMoveOf(unit);
    var total = 0;
    var myNow = unitCellsNow(unit), myAt = unitCellsAt(unit, x, y);
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (!e || e.hp <= 0 || e.arenaId !== unit.arenaId) continue;
      var dNow = minDistBetweenCells(myNow, unitCellsNow(e));
      var dDest = minDistBetweenCells(myAt, unitCellsNow(e));
      // v0.75：任务运输舰优先按“能不能靠到可夺位置”算，不受当前攻击线/名义射程跳过影响（太空阻挡也能靠近）。
      // 可夺窗口：仍属黑棱、未 cleared；落点越靠近运输舰越高，离下边缘越近越急迫；相邻格给最高。
      if (isMissionTransport(e)) {
        var tv = transportMissionValue(ctx, e, unit.side, unit);
        var hgt = Math.max(1, (ctx.arena.height || 1) - 1);
        var urgency = 1 + Math.max(0, (e.y / hgt) - 0.3) * 2.2;
        var closeness = dDest <= 1 ? 3200 : Math.max(250, 1800 - Math.max(0, dDest - 1) * 95);
        total += closeness * urgency * ANGEL_PROTECT.approach;
        continue;
      }
      if (dNow <= maxR + move) continue; // 本回合移动+射程就能打 → 攻击估值已处理
      if (dDest > maxR + move) continue; // 下回合也到不了
      if (!angelThreatRole(e, ctx)) continue;
      var t = angelThreatToAllies(ctx, e);
      if (!(t > 0)) continue;
      var hpFrac = e.maxHp ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 0;
      var p = ANGEL_PROTECT.base + Math.min(ANGEL_PROTECT.threatCap, t * ANGEL_PROTECT.perThreat) + (1 - hpFrac) * ANGEL_PROTECT.lowHp;
      var appUses = crossArenaSupportUses(ctx, e);
      if (appUses > 0) p += 1400 * appUses;
      total += p * ANGEL_PROTECT.approach;
    }
    return total;
  }
  // v0.57：圣骑是否真的威胁到天使的友军——移动10 + 光矛射程18 = 约 22 格内可以进入攻击，即视为威胁；更远的孤骑不吸引天使。
  function paladinNearAlliesCount(ctx, pal, attackerUid) {
    var n = 0;
    for (var i = 0; i < (ctx.allies || []).length; i++) {
      var a = ctx.allies[i];
      if (!a || a.uid === attackerUid || a.uid === pal.uid || a.hp <= 0 || a.boarded) continue;
      if (unitsMinDist(a, pal) <= 22) n++;
    }
    return n;
  }
  // v0.47/v0.57：天使之羽优先处理天使歼击舰与“已威胁友军”的拟造圣骑（近战一刀 35 可秒 hunter；孤立圣骑不算紧急目标）。
  function nearestAngelHunterDist(ctx, unit, x, y) {
    var best = 99;
    var myCells = unitCellsAt(unit, x, y);
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (hasAngelBaneWeapon(e)) {
        if (e.hp <= 0 || paladinNearAlliesCount(ctx, e, unit.uid) <= 0) continue;
      } else if (!hasAngelKillerWeapon(e) || e.hp <= 0) continue;
      var d = minDistBetweenCells(myCells, unitCellsNow(e));
      if (d < best) best = d;
    }
    return best;
  }
  // v0.21：航母 3 格内己方战机数（carrierRepair 维修；航母应跟着机群走）。
  function carrierRepairSupport(ctx, unit, x, y) {
    var all = ctx.allies || [];
    var cnt = 0;
    for (var i = 0; i < all.length; i++) {
      var a = all[i];
      if (!a || a.uid === unit.uid || !a.fighter || a.hp <= 0) continue;
      if (unitMinDistAt(unit, x, y, a.x, a.y) <= 3) cnt++;
    }
    return Math.min(3, cnt);
  }
  // 候选落点是否在敌方广域护盾半径内（Apex 需要贴近/进圈，才能正常命中护盾内目标）。
  function wideShieldLCAt(ctx, side, cells) {
    var arena = ctx.arena;
    if (!arena) return null;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.side === side || u.hp <= 0) continue;
      if (!(wideShieldPool(u) > 0)) continue;
      if (!u.wideShieldShared && !(u.wideShieldMax > 0)) continue;
      var r = u.wideShieldRadius || 0;
      if (r > 0 && minDistBetweenCells(cells, unitCellsNow(u)) <= r) return u;
    }
    return null;
  }
  function weaponUsable(unit, wi, state) {
    if (unit.weaponUsed && unit.weaponUsed[wi] && !(unit.weapons && unit.weapons[wi] && unit.weapons[wi].unlimited)) return false;
    if (!weaponHasAmmo(unit, wi)) return false;
    var until = unit.weaponCooldown && unit.weaponCooldown[wi];
    if (until != null && until >= state.round) return false;
    return true;
  }
  // v0.8：烟幕不再硬挡激光，改为目标锚点地形 laserResist（烟幕 0.75 → 伤害 ×0.25）。
  function terrainLaserResist(content, arena, x, y) {
    if (!arena || !arena.terrain || !arena.terrain[y]) return 0;
    var t = content.terrains && content.terrains[arena.terrain[y][x]];
    return (t && isNum(t.laserResist)) ? Math.max(0, Math.min(0.95, t.laserResist)) : 0;
  }
  // v0.12：同格缠斗 —— 敌方步兵与合成人共用格（infiltrator × infantry）。
  function enemyInfantryAtCell(arena, side, x, y) {
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.side === side || !u.infantry || u.hp <= 0 || u.boarded) continue;
      var cs = unitCellsNow(u);
      for (var j = 0; j < cs.length; j++) if (cs[j].x === x && cs[j].y === y) return u;
    }
    return null;
  }
  function coLocatedInfantryList(ctx, side, cells) {
    var out = [];
    if (!cells || !cells.length) return out;
    var arena = ctx.arena;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.side === side || !u.infantry || u.hp <= 0 || u.boarded) continue;
      var uc = unitCellsNow(u);
      for (var a = 0; a < cells.length; a++) {
        var hit = false;
        for (var b = 0; b < uc.length; b++) if (cells[a].x === uc[b].x && cells[a].y === uc[b].y) { hit = true; break; }
        if (hit) { out.push(u); break; }
      }
    }
    return out;
  }
  function coLocatedInfantryOf(ctx, target, tx, ty) {
    if (!target || !target.infiltrator) return null;
    var arena = (ctx.state && ctx.state.arenas && ctx.state.arenas[target.arenaId]) || ctx.arena;
    var cells = unitCellsAt(target, tx != null ? tx : target.x, ty != null ? ty : target.y);
    if (!cells || !cells.length) return null;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.uid === target.uid || u.side === target.side || !u.infantry || u.hp <= 0 || u.boarded) continue;
      var uc = unitCellsNow(u);
      for (var a = 0; a < cells.length; a++) for (var b = 0; b < uc.length; b++) if (cells[a].x === uc[b].x && cells[a].y === uc[b].y) return u;
    }
    return null;
  }
  // v0.8：有效闪避 = 透支后 1 回合内减半（floor）；v0.12：同格有敌步兵 → ×0.4（floor）。
  // v0.28：过载机动（evasionBuff）——在透支/同格减益之后相加（55→95，与引擎 _effectiveEvasion 同口径）。
  function effectiveEvasionOf(ctx, target, tx, ty) {
    var e = unitEvasionOf(target); // v0.14 分域闪避（domainStats）
    if (target.evasionDebuffUntil != null && ctx.state.round <= target.evasionDebuffUntil) e = Math.floor(e * 0.5);
    if (target.infiltrator && coLocatedInfantryOf(ctx, target, tx, ty)) e = Math.floor(e * 0.4);
    if (target.evasionBuffUntil != null && ctx.state.round <= target.evasionBuffUntil) e += Math.max(0, target.evasionBuffBonus || 0);
    // v0.35：开足马力——额外移动 AP 未用完前闪避 +moveBonusEvasion（与引擎 _effectiveEvasion 同口径；在过载/同格之后相加）。
    if ((target.moveBonusAP || 0) > 0) e += Math.max(0, target.moveBonusEvasion || 0);
    return e;
  }
  // v0.8 天使歼击炮：镜像引擎 _damageAngelKiller（只对 orbitalReaction 天使）。
  function angelKillerParts(weapon, target) {
    if (!(weapon && weapon.angelKiller) || !(target && target.orbitalReaction)) return null;
    var dmg = Math.max(0, Math.round(weapon.damage || 0));
    var sh = target.shield || 0;
    if (dmg <= sh / 2) {
      var shD = Math.min(sh, dmg);
      var hpD = Math.min(target.hp, Math.max(0, dmg - shD - (target.armor || 0)));
      return { shieldDamage: shD, hpDamage: hpD, kills: hpD >= target.hp, overdraw: false, overload: false };
    }
    var body = dmg - sh / 2;
    var lethal = body >= target.hp;
    var overdraw = lethal;
    if (overdraw) body = Math.round(body / 2);
    var hpD2 = Math.min(target.hp, Math.max(0, Math.round(body)));
    return { shieldDamage: sh, hpDamage: hpD2, kills: hpD2 >= target.hp, overdraw: overdraw, overload: true };
  }
  // v0.71（最终）：hpLoss 必须是“未按当前 HP 截断”的 raw 身体伤害（扣盾/甲后）。
  // 致命判定 raw >= hp；触发后本次 HP 伤害 = Math.round(raw/2)（不是 round(hp/2)）：
  //   HP5 吃 10 → 5（仍死）；HP20 吃 29 → 15（剩5）；HP20 吃 40 → 20（仍死）。
  // 旧内容无 overdrawOnLethal 时完全不触发（旧 AK 过载仍由 angelKillerParts 单独处理）。
  function overdrawOnLethalHp(target, hpLoss) {
    var raw = Math.max(0, Number(hpLoss) || 0);
    var hp = Math.max(0, Number(target && target.hp) || 0);
    if (target && target.overdrawOnLethal === true && hp > 0 && raw >= hp) {
      var afterRaw = Math.round(raw / 2);
      return { hpDamage: Math.min(hp, afterRaw), kills: afterRaw >= hp, overdraw: true, overdrawCost: 2, overdrawRawHpLoss: raw };
    }
    var kept = Math.min(hp, raw);
    return { hpDamage: kept, kills: raw >= hp, overdraw: false, overdrawCost: 0, overdrawRawHpLoss: raw };
  }
  // 一次命中的实际伤害结果（含刀劈导弹/天使歼击炮；不含 laserResist，由调用方乘）。
  function damageParts(weapon, target, attacker) {
    var ak = angelKillerParts(weapon, target);
    if (ak) return { shieldDamage: ak.shieldDamage, hpDamage: ak.hpDamage, kills: ak.kills, overdraw: ak.overdraw, overdrawCost: ak.overdraw ? 2 : 0, overdrawRawHpLoss: ak.overdrawRawHpLoss };
    if (weapon.missile && target.deflectMissiles) {
      var sp = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
      var sh = Math.min(target.shield || 0, sp);
      var hp = Math.min(target.hp, Math.max(0, sp - sh - (target.armor || 0)));
      return { shieldDamage: sh, hpDamage: hp, kills: hp >= target.hp, overdraw: false, overdrawCost: 0, overdrawRawHpLoss: hp };
    }
    var dmg = attackerShotDamage(weapon, attacker, target);
    var cap = target.infantry ? (target.infantryDamageCap != null ? target.infantryDamageCap : 12) : 0;
    if (cap) dmg = Math.min(dmg, cap); // v0.14 步兵单次受伤上限（先封顶再盾/甲）；v0.57 ignoreInfantryCap 武器不吃
    var ignoreSh = !!(weapon.ignoreShieldVsShip && target.ship); // v0.14 对舰无视护盾（护甲仍生效）
    var sh2 = ignoreSh ? 0 : Math.min(target.shield || 0, dmg);
    var raw2 = Math.max(0, dmg - sh2 - (target.armor || 0)); // 不按当前 HP 截断；helper 用 raw/2
    var od2 = overdrawOnLethalHp(target, raw2);
    return { shieldDamage: sh2, hpDamage: od2.hpDamage, kills: od2.kills, overdraw: od2.overdraw, overdrawCost: od2.overdrawCost, overdrawRawHpLoss: od2.overdrawRawHpLoss };
  }
  // v0.10 多段：每段独立命中/盾/甲；返回期望盾伤/HP伤/击杀概率（单段/特殊走 damageParts 等价）。避免对导弹刀劈/天使歼击炮拆段。
  function expectedDamage(weapon, target, p, attacker) {
    p = Math.max(0, Math.min(1, p == null ? 1 : p));
    var shots = Math.max(1, Math.floor(weapon && weapon.shots ? weapon.shots : 1));
    if (shots > 1 && !(weapon.missile && target.deflectMissiles) && !(weapon.angelKiller && target.orbitalReaction)) {
      var dmg = attackerShotDamage(weapon, attacker, target);
      // v0.38：多段对步兵逐发封顶（每发 min(伤害, cap)）；总期望可超过总 cap/可灭队（与引擎一致）。
      var capM = target.infantry ? (target.infantryDamageCap != null ? target.infantryDamageCap : 12) : 0;
      if (capM) dmg = Math.min(dmg, capM);
      var armor = target.armor || 0;
      var ignoreShM = !!(weapon.ignoreShieldVsShip && target.ship);
      var states = {};
      states[(target.shield || 0) + '|' + target.hp] = 1;
      var eSh = 0, eHp = 0, killP = 0;
      for (var s = 0; s < shots; s++) {
        var nxt = {};
        for (var k in states) {
          if (!Object.prototype.hasOwnProperty.call(states, k)) continue;
          var pr = states[k]; if (!(pr > 0.0000001)) continue;
          var kk = k.split('|'); var sh = Number(kk[0]), hp = Number(kk[1]);
          if (hp <= 0) { killP += pr; continue; }
          nxt[k] = (nxt[k] || 0) + pr * (1 - p); // miss
          var shAbs = ignoreShM ? 0 : Math.min(sh, dmg);
          var rem = dmg - shAbs;
          var hpLossRaw = Math.max(0, rem - armor); // 不先按当前 hp 截断：透支按 raw/2
          // v0.71：每段/发是独立 HP 伤害事件；致命→本次 raw/2、可能不死，下一段继续用剩余 hp 判断
          var odShot = overdrawOnLethalHp({ hp: hp, overdrawOnLethal: target.overdrawOnLethal }, hpLossRaw);
          var hpLoss = odShot.hpDamage;
          eSh += pr * p * shAbs; eHp += pr * p * hpLoss;
          if (hp - hpLoss <= 0) { killP += pr * p; } // 击杀（含减半后仍致死）：剩余段不再结算
          else { var nk = (sh - shAbs) + '|' + (hp - hpLoss); nxt[nk] = (nxt[nk] || 0) + pr * p; }
        }
        states = nxt;
      }
      // v0.38：旧“多段合计 cap（按期望总伤缩放）”已移除；逐发 cap 已在每发伤害处应用。
      return { shieldDamage: eSh, hpDamage: eHp, killProb: Math.min(1, killP) };
    }
    var parts = damageParts(weapon, target, attacker);
    return { shieldDamage: parts.shieldDamage * p, hpDamage: parts.hpDamage * p, killProb: parts.kills ? p : 0 };
  }
  // v0.10 战果 VP/CP 估值：帝国杀 Angel +1VP、杀普通 +1CP；Apex 杀指挥 +1VP、清空层 +3/+2/+2。
  function vpWorthFor(ctx) {
    var st = ctx.state;
    var maxR = (st.campaign && st.campaign.maxRounds) || 8;
    var remaining = Math.max(1, maxR - st.round + 1);
    var horizon = 0.7 + 0.45 * Math.min(remaining, 5);
    return OBJ_SCALE * (ctx.w.objective || 0.55) * horizon;
  }
  function killBonusValue(ctx, attacker, target, killProb) {
    if (!(killProb > 0) || !ctx || !ctx.state) return 0;
    var vp = (ctx.state.rules && ctx.state.rules.vp) || null;
    if (!vp) return 0;
    var b = 0, vw = vpWorthFor(ctx);
    if (attacker.side === 'concord') {
      if (target.orbitalReaction) b += (vp.angelKill != null ? vp.angelKill : 1) * vw;
      else if (target.side === 'apex') b += (vp.ordinaryKillCP != null ? vp.ordinaryKillCP : 1) * 5.0; // CP 按 5 分估
    } else if (attacker.side === 'apex') {
      // v0.37：击沉舰船 VP（巡洋 3 / 航母 2 / 天谴者 1）；有 shipKillVP 的舰不再叠加 commandKill（巡洋总 +3，不是 +4）
      if ((target.shipKillVP || 0) > 0) b += target.shipKillVP * vw;
      else if (target.commandNode) b += (vp.commandKill != null ? vp.commandKill : 1) * vw;
      var arena = target.arenaId && ctx.state.arenas[target.arenaId];
      var lc = vp.layerClear && arena && vp.layerClear[arena.type];
      if (lc && arena) {
        var others = 0;
        for (var i = 0; i < arena.units.length; i++) {
          var u = arena.units[i];
          if (u.uid !== target.uid && u.side !== attacker.side && u.hp > 0) others++;
        }
        if (!others) b += lc * vw;
      }
    } else if (attacker.side === 'heaven' || attacker.side === 'railway') {
      // v0.63/v0.64：天堂航空/铁路的通用击杀价值（舰船 VP / 指挥节点）；无任何 Concord/Apex 专属规则。
      if ((target.shipKillVP || 0) > 0) b += target.shipKillVP * vw;
      else if (target.commandNode) b += (vp.commandKill != null ? vp.commandKill : 1) * vw;
    }
    // v0.45：被毁会 spawn 新单位（妖灵→铁壁）；击杀奖励按“没清空”折价
    if (target.spawnOnDeath) b *= 0.35;
    return killProb * b;
  }
  // v0.13：据点受损（断点后）仍可占领、收益减半：effectiveVp = max(1, ceil(vp/2))。
  function vpOfObj(o) {
    var v = (o && o.vp != null) ? o.vp : 1;
    if (o && o.destroyed) v = Math.max(1, Math.ceil(v / 2));
    return v;
  }
  // v0.72：真实内容的 objective 没有 controller 字段，控制权由 WG.getObjectiveStatuses 现算并写入 ctx.objectives。
  // 断点跳过己方点/控制方倍率必须读这份“当前控制权”，不能读原始 arena.objectives。
  function objectiveControllerOf(ctx, obj) {
    if (!obj) return null;
    var list = (ctx && ctx.objectives) || [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if ((obj.id != null && o.id === obj.id) || (obj.id == null && o.x === obj.x && o.y === obj.y)) return o.controller || null;
    }
    return obj.controller || null; // 旧内容/无 ctx 兜底
  }
  // v0.11 断点破坏：Apex Angel 在据点 ≤range 内 2AP/0CP → 据点永久失效 + +3VP。
  function sabotageGainFor(ctx, obj) {
    var vpCfg = (ctx.state.rules && ctx.state.rules.vp) || {};
    var vw = vpWorthFor(ctx);
    var sabVP = vpCfg.sabotage != null ? vpCfg.sabotage : 3;
    var objVP = vpOfObj(obj);
    var deny = objectiveControllerOf(ctx, obj) === 'apex' ? 0 : objVP * 1.7; // 己方点不按“阻止帝国拿分”估
    return { direct: sabVP * vw, deny: deny * vw, total: (sabVP + deny) * vw };
  }
  function bestSabotage(ctx, unit, info, ab) {
    if (!unit || !ab) return null;
    if (unit.ap < (ab.apCost != null ? ab.apCost : 2)) return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(ctx.state, unit.uid, (info && info.id) || 'apex_sabotage') || []; } catch (e) { targets = []; }
    var arena = ctx.arena;
    if (!targets.length) { // 兜底（调试/非行动方）：按范围枚举当前战场未破坏据点
      var rr = ab.range != null ? ab.range : 3;
      for (var oi0 = 0; oi0 < arena.objectives.length; oi0++) {
        var o0 = arena.objectives[oi0];
        if (!o0.destroyed && WG.hexDistance(unit.x, unit.y, o0.x, o0.y) <= rr) targets.push({ arenaId: unit.arenaId, x: o0.x, y: o0.y, objectiveId: o0.id });
      }
    }
    var best = null;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.arenaId && t.arenaId !== arena.id) continue;
      if (t.x == null || t.y == null) continue;
      var obj = null;
      for (var oj = 0; oj < arena.objectives.length; oj++) {
        var o = arena.objectives[oj];
        if (o.id === t.objectiveId || (t.objectiveId == null && o.x === t.x && o.y === t.y)) { obj = o; break; }
      }
      if (!obj || obj.destroyed) continue;
      var ctrlObj = objectiveControllerOf(ctx, obj);
      if (ctrlObj === 'apex') continue; // v0.72：绝不破坏己方已控据点（读 ctx 当前控制权，含机器人/争夺）
      var g = sabotageGainFor(ctx, obj);
      var mult = 1;
      if (ctrlObj === 'concord') mult = 1.25; // 帝国正靠它拿分 → 断掉收益最大
      // 2 分点 / 高价值据点优先
      var value = (g.direct + g.deny * mult) * 0.92 * (1 + 0.12 * Math.max(0, vpOfObj(obj) - 1));
      if (!best || value > best.value + 1e-9) {
        best = {
          value: value, target: { arenaId: unit.arenaId, x: t.x, y: t.y, objectiveId: obj.id || t.objectiveId },
          objectiveId: obj.id || t.objectiveId, objectiveVp: obj.vp || 1, controller: ctrlObj,
          direct: g.direct, deny: g.deny * mult, mult: mult
        };
      }
    }
    return best;
  }
  // v0.55：帝国弱武器（单发≤12）先打空 attackDirs 的目标后，是否存在“未行动、同战场、单发≥20、能从不同方向打到该目标”的友军
  function crossfireStrongAllySetup(ctx, attacker, target) {
    if (!ctx.arena || target.arenaId !== ctx.arena.id) return false;
    var atkDir = WG.directionBetween(attacker.x, attacker.y, target.x, target.y);
    for (var i = 0; i < (ctx.allies || []).length; i++) {
      var al = ctx.allies[i];
      if (!al || al.uid === attacker.uid || al.done || al.hp <= 0 || al.arenaId !== target.arenaId) continue;
      if (al.side !== attacker.side) continue;
      var bestD = 0, bestR = 0;
      for (var wi = 0; wi < (al.weapons || []).length; wi++) {
        var wp = al.weapons[wi];
        if (!wp || wp.overwatchOnly) continue;
        if (!weaponUsable(al, wi, ctx.state)) continue;
        var dmg = wp.damage || 0;
        if (dmg > bestD) { bestD = dmg; bestR = effectiveRangeFor(ctx, al, wp); }
      }
      if (bestD < 20) continue;
      if (WG.hexDistance(al.x, al.y, target.x, target.y) > bestR) continue;
      if (WG.directionBetween(al.x, al.y, target.x, target.y) === atkDir) continue;
      return true;
    }
    return false;
  }
  // v0.61：空天战机侧后穿插 / 交叉火力。
  // 交叉步骤：已有 attackDirs 与本次来向的最大 60° 夹角步数（0~3）；与引擎 _crossfirePenalty 同口径。
  function crossfireStepToDirs(dirs, dir) {
    if (!dirs || !dirs.length) return 0;
    var maxStep = 0;
    for (var i = 0; i < dirs.length; i++) {
      var diff = Math.abs(dirs[i] - dir);
      diff = Math.min(diff, 6 - diff);
      if (diff > maxStep) maxStep = diff;
    }
    return maxStep;
  }
  function fighterFaceStep(dir, facing) {
    var diff = Math.abs((dir || 0) - (facing || 0));
    return Math.min(diff, 6 - diff);
  }
  // 战机在 (x,y) 能否用某件可用武器打到 target（只判领域/射程/射界；空天战机都是空/太空远程）。
  function fighterCanShootTargetAt(ctx, unit, x, y, target) {
    if (!unit || !unit.fighter || !target || target.hp <= 0 || target.boardedBy) return false;
    if (target.arenaId !== ctx.arena.id) return false;
    var myCells = unitCellsAt(unit, x, y), tCells = unitCellsNow(target);
    var d = minDistBetweenCells(myCells, tCells);
    for (var wi = 0; wi < (unit.weapons || []).length; wi++) {
      var wp = unit.weapons[wi];
      if (!wp || wp.overwatchOnly) continue;
      if (!weaponUsable(unit, wi, ctx.state)) continue;
      if (!weaponDomainOk(ctx, unit, wp, target)) continue;
      if (d < (wp.minRange || 0) || d > effectiveRangeFor(ctx, unit, wp)) continue;
      if (ctx.rules.facingArcs && (unit.arc || 360) < 360 && !wp.indirect && !weaponIsMelee(wp)) {
        var nearT = nearestCellToHex(tCells, x, y);
        if (!WG.arcContains(unit.facing, unit.arc, x, y, nearT.x, nearT.y)) continue;
      }
      return true;
    }
    return false;
  }
  // 空天战机攻击 target 时，为“尚未行动的、同一战场的高伤害友军”（单发伤害≥20）制造/扩大交叉火力的期望收益。
  // 只按方向取增量：同一目标 + 同一战机来向的结果缓存（每回合 buildCtx 一份），位置评估不会重复算。
  function fighterCrossfireSynergy(ctx, fighter, target, selfPos) {
    if (!fighter || !fighter.fighter || !target || !ctx || !ctx.arena) return 0;
    if (target.side === fighter.side || target.hp <= 0 || target.boardedBy || target.arenaId !== ctx.arena.id) return 0;
    var ax = selfPos ? selfPos.x : fighter.x, ay = selfPos ? selfPos.y : fighter.y;
    var dF = WG.directionBetween(ax, ay, target.x, target.y);
    if (!ctx._fighterSynergyCache) ctx._fighterSynergyCache = {};
    var ck = fighter.uid + '|' + target.uid + '|' + dF;
    if (ctx._fighterSynergyCache[ck] != null) return ctx._fighterSynergyCache[ck];
    var dirs = (target.attackDirs || []).slice();
    var dirsAfter = dirs.concat([dF]);
    var worthT = worthOf(ctx, target);
    var cover = ctx.enemyCover[target.uid] || 0;
    var total = 0;
    for (var ai = 0; ai < (ctx.allies || []).length; ai++) {
      var al = ctx.allies[ai];
      if (!al || al.uid === fighter.uid || al.side !== fighter.side || al.hp <= 0 || al.boarded) continue;
      if (al.arenaId !== target.arenaId) continue;
      if (al.done) continue; // 已行动：这一轮不会再吃交叉；它已打出的方向在 attackDirs 里
      var dA = WG.directionBetween(al.x, al.y, target.x, target.y);
      var cfBefore = crossfireStepToDirs(dirs, dA) * CROSSFIRE_STEP;
      var cfAfter = crossfireStepToDirs(dirsAfter, dA) * CROSSFIRE_STEP;
      if (cfAfter <= cfBefore) continue;
      var dAl = unitsMinDist(al, target);
      for (var wi = 0; wi < (al.weapons || []).length; wi++) {
        var wp = al.weapons[wi];
        if (!wp || wp.overwatchOnly) continue;
        if ((wp.damage || 0) < 20) continue; // “高伤害大枪”：与 v0.55 强武器口径一致
        if (!weaponUsable(al, wi, ctx.state)) continue;
        if (!weaponDomainOk(ctx, al, wp, target)) continue;
        if (dAl < (wp.minRange || 0) || dAl > effectiveRangeFor(ctx, al, wp)) continue;
        if (ctx.rules.facingArcs && (al.arc || 360) < 360 && !wp.indirect && !weaponIsMelee(wp)) {
          var nearT = nearestCellToHex(unitCellsNow(target), al.x, al.y);
          if (!WG.arcContains(al.facing, al.arc, al.x, al.y, nearT.x, nearT.y)) continue;
        }
        if (ctx.rules.losEnabled !== false && al.domain === 'ground' && target.domain === 'ground' && !wp.indirect && !weaponIsMelee(wp)) {
          if (!losClear(ctx, ctx.arena, al.x, al.y, target.x, target.y)) continue;
        }
        var hit0 = estimateHit(ctx, al, target, wp, target.x, target.y, cover, false, 0, null, cfBefore);
        var hit1 = estimateHit(ctx, al, target, wp, target.x, target.y, cover, false, 0, null, cfAfter);
        if (!(hit1 > hit0)) continue;
        var ex0 = expectedDamage(wp, target, hit0 / 100, al);
        var ex1 = expectedDamage(wp, target, hit1 / 100, al);
        var gain = (ex1.hpDamage - ex0.hpDamage) * worthT + (ex1.shieldDamage - ex0.shieldDamage) * worthT * 0.3 + (ex1.killProb - ex0.killProb) * worthT * 1.6;
        if (gain > 0) total += gain;
      }
    }
    // 0.65：友军未必仍选该目标/未必活到出手；留余量，但足以让战机优先侧后。
    total = Math.min(70, total * 0.65);
    ctx._fighterSynergyCache[ck] = total;
    return total;
  }
  // 候选落点“拉交叉”价值（只算一次未来大枪收益；战机自身命中已由 estimateHit 的交叉项计入）。
  function fighterFlankValueAt(ctx, unit, x, y) {
    if (!unit || !unit.fighter || !ctx.arena) return 0;
    var best = 0;
    for (var i = 0; i < (ctx.enemies || []).length; i++) {
      var e = ctx.enemies[i];
      if (!e || e.hp <= 0 || e.boardedBy) continue;
      if (!fighterCanShootTargetAt(ctx, unit, x, y, e)) continue;
      var syn = fighterCrossfireSynergy(ctx, unit, e, { x: x, y: y });
      var dF = WG.directionBetween(x, y, e.x, e.y);
      var face = fighterFaceStep(dF, e.facing); // 0=从目标背后来，1=侧面，2=前侧，3=正面
      var faceBonus = face === 0 ? 2.0 : (face === 1 ? 0.8 : 0);
      var v = syn + faceBonus;
      if (v > best) best = v;
    }
    return best;
  }
  // cheapScore 用的快速几何版：不掷期望，只看“来向 vs 现有交叉/友军重武器来向 + 是否侧后”。
  function fighterFlankCheap(ctx, unit, x, y) {
    if (!unit || !unit.fighter) return 0;
    var best = 0;
    for (var i = 0; i < (ctx.enemies || []).length; i++) {
      var e = ctx.enemies[i];
      if (!e || e.hp <= 0 || e.boardedBy) continue;
      if (!fighterCanShootTargetAt(ctx, unit, x, y, e)) continue;
      var dF = WG.directionBetween(x, y, e.x, e.y);
      var dirs = (e.attackDirs || []).slice();
      for (var ai = 0; ai < (ctx.allies || []).length; ai++) {
        var al = ctx.allies[ai];
        if (!al || al.uid === unit.uid || al.hp <= 0 || al.done || al.arenaId !== e.arenaId) continue;
        var heavy = false;
        for (var wi = 0; wi < (al.weapons || []).length; wi++) {
          var wp = al.weapons[wi];
          if (wp && !wp.overwatchOnly && (wp.damage || 0) >= 20 && weaponUsable(al, wi, ctx.state)) { heavy = true; break; }
        }
        if (heavy) dirs.push(WG.directionBetween(al.x, al.y, e.x, e.y));
      }
      var step = crossfireStepToDirs(dirs, dF);
      var face = fighterFaceStep(dF, e.facing);
      var v = step * 2.0 + (face === 0 ? 2.0 : (face === 1 ? 0.8 : 0));
      if (v > best) best = v;
    }
    return best;
  }
  // 战机本回合是否还够得着可打目标：实际在射程内，或（AP≥2）移动后还能留 1AP 开火。
  function fighterStrikePotential(ctx, unit) {
    if (!unit || !unit.fighter || !ctx.arena || !ctx.enemies || !ctx.enemies.length) return { canAttack: false, canReach: false };
    var ap = unit.ap != null ? unit.ap : 2;
    var move = unitMoveOf(unit);
    var canAttack = false, canReach = false;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (!e || e.hp <= 0 || e.boardedBy || e.arenaId !== ctx.arena.id) continue;
      if (spaceBlocked(ctx, spacePosProbe(unit, unit.x, unit.y), e)) continue; // v0.72：当前站位被挡不算可打/可到
      for (var wi = 0; wi < (unit.weapons || []).length; wi++) {
        var wp = unit.weapons[wi];
        if (!wp || wp.overwatchOnly || !weaponUsable(unit, wi, ctx.state)) continue;
        if (!weaponDomainOk(ctx, unit, wp, e)) continue;
        var d = unitsMinDist(unit, e), r = effectiveRangeFor(ctx, unit, wp);
        if (d <= r && ap >= 1) canAttack = true;
        if (d <= r + move && ap >= 2) canReach = true;
      }
    }
    return { canAttack: canAttack, canReach: canReach };
  }
  // v0.8 目标权重：高萌优先压制/击毁带天使歼击炮的单位；摧毁天使 4 格内可坠舰的敌舰（拿舰骸标记）；帝国歼击炮优先打天使。
  // ================================================================ v0.75 实时目标价值（攻击目标评分）
  // 从当前局面算：火力（目标当前可用武器/技能对我方单位的期望威胁）、功能（指挥/维修/航母/轨道/召唤/光环/运输/标记等当前资源）、
  // VP（舰击沉/跳帮/据点/任务奖励）、配合（可跳帮/保护队友/反猎手/交叉火力/spawnOnDeath 净价值等）。
  // 只用运行时字段与能力，不写死目标 templateId；目标评分仍可叠加少数硬性战术规则。
  function liveAbilityUsable(target, id, ab, state) {
    if (!ab || !target) return false;
    if (target.ap != null && ab.apCost != null && Number(target.ap) < Number(ab.apCost)) return false;
    if (ab.usesPerRound && target.roundUses && (target.roundUses[id] || 0) >= ab.usesPerRound) return false;
    if (target.cooldowns && target.cooldowns[id] != null && Number(target.cooldowns[id]) > (state.round || 0)) return false;
    return true;
  }
  // v0.75 未来考量：下一回合时，AP 与每回合次数已重置；仍受冷却/剩余充能限制。
  // 注意：不把“本回合已用过/已无 AP”当成下一回合也没有威胁——这正是“目标已经行动过”时容易低估的地方。
  function liveAbilityUsableNext(target, id, ab, state) {
    if (!ab || !target) return false;
    if (target.cooldowns && target.cooldowns[id] != null && Number(target.cooldowns[id]) > ((state.round || 0) + 1)) return false;
    return true;
  }
  // 目标能对我方（side）造成的期望威胁。nextRound=false 看本回合（已有 AP/武器/每轮次数），
  // nextRound=true 看下一回合（AP/每回合次数重置、武器“本回合已用”重置；弹药/冷却仍算）。
  function liveThreatToSide(ctx, enemy, side, nextRound) {
    if (!enemy || enemy.hp <= 0 || !ctx || !ctx.state) return 0;
    // v0.75 修正：不能因目标 AP 为 0 就判定无威胁——舰炮/轨道防御炮等武器是 0 AP，AP 花完仍能开火。
    // 逐武器按 apCost 判断；技能由 liveAbilityUsable 检查 AP/次数/冷却。
    var state = ctx.state, ours = [];
    for (var ai = 0; ai < state.arenaOrder.length; ai++) {
      var ar = state.arenas[state.arenaOrder[ai]];
      if (!ar) continue;
      for (var ui = 0; ui < ar.units.length; ui++) {
        var au = ar.units[ui];
        if (au && au.hp > 0 && !au.boarded && au.side === side) ours.push(au);
      }
    }
    if (!ours.length) return 0;
    var total = 0;
    for (var wi = 0; wi < (enemy.weapons || []).length; wi++) {
      var w = enemy.weapons[wi];
      if (!w) continue;
      if (nextRound) {
        // 下一回合：只看弹药与冷却；本回合“已使用/已无 AP”不再算限制
        if (!weaponHasAmmo(enemy, wi)) continue;
        if (enemy.weaponCooldown && enemy.weaponCooldown[wi] != null && Number(enemy.weaponCooldown[wi]) >= ((state.round || 0) + 1)) continue;
        if (enemy.ap != null && (Number(w.apCost) || 0) > maxAPForUnit(enemy, state.rules || {})) continue;
      } else {
        if (!weaponUsable(enemy, wi, state)) continue; // v0.75：当前可用（弹药/使用/冷却）
        if (enemy.ap != null && (Number(w.apCost) || 0) > Number(enemy.ap)) continue; // AP 不够的武器不算当前威胁
      }
      var raw = (Number(w.damage) || 0) * (Number(w.shots) || 1);
      if (!(raw > 0)) continue;
      var cross = w.crossArena === true;
      var can = false;
      for (var oj = 0; oj < ours.length; oj++) {
        var o = ours[oj];
        if (o.arenaId !== enemy.arenaId && !cross) continue;
        if (!weaponDomainOk(ctx, enemy, w, o)) continue;
        var d = cross ? 0 : unitsMinDist(enemy, o);
        if (d < (w.minRange || 0) || d > effectiveRangeFor(ctx, enemy, w)) continue;
        can = true; break;
      }
      if (can) total += raw * Math.max(0, Math.min(1, (Number(w.accuracy) || 50) / 100));
    }
    for (var bi = 0; bi < (enemy.abilities || []).length; bi++) {
      var abId = enemy.abilities[bi];
      var ab = state.content && state.content.abilities && state.content.abilities[abId];
      if (!ab || (ab.effect !== 'strike' && ab.effect !== 'orbitalLaser')) continue;
      if (!(nextRound ? liveAbilityUsableNext(enemy, abId, ab, state) : liveAbilityUsable(enemy, abId, ab, state))) continue;
      var doms = ab.targetDomains || [];
      var canAb = false;
      for (var ok = 0; ok < ours.length; ok++) {
        var oa = ours[ok];
        if (doms.length && doms.indexOf(oa.domain) < 0) continue;
        if (ab.targetArena === 'anyGround' && oa.domain !== 'ground') continue;
        canAb = true; break;
      }
      if (!canAb) continue;
      var dmg = (ab.damageByDistance && ab.damageByDistance.length) ? Number(ab.damageByDistance[0]) : (Number(ab.damage) || 0);
      total += dmg * (Number(ab.usesPerRound) || 1) * 0.9;
    }
    return total;
  }
  function liveHasDamagedAlly(ctx, side) {
    for (var i = 0; i < (ctx.allies || []).length; i++) {
      var a = ctx.allies[i];
      if (a && a.side === side && a.hp > 0 && (a.hp < (a.maxHp || 0) || (a.shield || 0) < (a.maxShield || 0))) return true;
    }
    return false;
  }
  // 目标作为“功能单位”的当前价值：指挥/航母/轨道/维修/部署/回收/标记/光环/运输等；随当前 AP/资源/可用性变化。
  // nextRound=true 时按“下一回合已重置 AP/每回合次数”估算，用于把“本回合已用过”的功能平台未来价值算进来。
  function liveFunctionValue(ctx, target, nextRound) {
    if (!target || target.hp <= 0) return 0;
    var f = 0;
    if (target.commandNode) f += 35;
    if (target.carrier) {
      f += 22;
      if (target.hangar) f += Math.min(6, target.hangar) * 2;
      if (target.carrierRepair) f += Math.min(4, target.carrierRepair) * 2;
    }
    if (target.orbitalDefense) f += 50;
    if (target.evasionAura) {
      var rad = target.evasionAura.radius || 0;
      var auraN = 0;
      for (var ai = 0; ai < (ctx.allies || []).length; ai++) {
        var au = ctx.allies[ai];
        if (au && au.uid !== target.uid && au.hp > 0 && unitsMinDist(au, target) <= rad) auraN++;
      }
      f += 8 + Math.min(4, auraN) * 3;
    }
    var abList = target.abilities || [];
    var contentAb = (ctx.content && ctx.content.abilities) || {};
    var active = nextRound ? true : (target.ap == null || target.ap > 0);
    var charges = target.charges != null ? target.charges : target.charge;
    var chargeMax = target.chargesMax != null ? target.chargesMax : target.chargeMax;
    for (var i = 0; i < abList.length; i++) {
      var id = abList[i], ab = contentAb[id];
      if (!ab) continue;
      var usableNow = nextRound ? liveAbilityUsableNext(target, id, ab, ctx.state) : liveAbilityUsable(target, id, ab, ctx.state);
      if (!active || !usableNow) continue; // v0.75：AP/次数/冷却/费用实时
      if ((ab.effect === 'strike' || ab.effect === 'orbitalLaser') && (ab.targetArena === 'anyGround' || ab.range >= 90)) {
        // v0.75：跨战场轨道支援/战略火力按当前可用次数计功能价值（不按 templateId；烟雾等普通 strike 不算）
        f += 100 + (Number(ab.usesPerRound) || 1) * 160;
      } else if (ab.effect === 'repair' || ab.effect === 'heal') {
        if (liveHasDamagedAlly(ctx, target.side)) f += 20;
      } else if (ab.effect === 'deployTurret') {
        if (charges == null || charges >= (ab.chargeCost || 1)) f += 16;
      } else if (ab.effect === 'salvageCharge') {
        if (charges != null && chargeMax != null && charges < chargeMax) f += 8;
      } else if (ab.effect === 'moveBoost') {
        f += 6;
      } else if (ab.effect === 'markTarget') {
        f += 12;
      } else if (ab.effect === 'launchFighter') {
        if ((target.hangar || 0) > 0) f += 14;
      }
    }
    return Math.min(700, f);
  }
  function liveUnitsWorth(ctx, side, units) {
    var total = 0;
    for (var id in (units || {})) {
      if (!Object.prototype.hasOwnProperty.call(units, id)) continue;
      var n = Number(units[id]) || 0;
      if (!(n > 0)) continue;
      var tpl = ctx.content && ctx.content.units && ctx.content.units[id];
      if (!tpl) continue;
      var v = computeWorth(ctx.content, side, tpl.maxHp || tpl.hp || 0, tpl.maxShield || tpl.shield || 0, tpl.orbitPower || 0, tpl.weapons || [], tpl.abilities || [], tpl.role || '');
      if ((tpl.shipKillVP || 0) > 0) v += tpl.shipKillVP * 1.5;
      total += n * v;
    }
    return total;
  }
  function transportMissionDefRaw(ctx, target) {
    if (!target) return null;
    var st = ctx.state, sc = st && st.scenario;
    var ms = (sc && sc.campaign && sc.campaign.missions) || (st && st.missions) || [];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (!m || m.type !== 'transportRun') continue;
      if (target.transportMissionId && m.id !== target.transportMissionId) continue;
      return m;
    }
    return null;
  }
  function transportMissionDef(ctx, target) {
    if (!isMissionTransport(target)) return null;
    return transportMissionDefRaw(ctx, target);
  }
  // 夺舰门槛：已损失 HP 严格大于最大 HP 的 1/4；整数化后“至少要损失多少”。
  function captureLossNeeded(target) {
    var mx = Number(target && target.maxHp) || 0;
    var lost = mx - (Number(target && target.hp) || 0);
    return Math.max(0, Math.floor(mx * 0.25) + 1 - lost);
  }
  function targetBoardableNow(target) {
    return !!(target && target.ship && target.side === 'concord' && target.hp > 0 && captureLossNeeded(target) <= 0 && !target.cleared);
  }
  // 估算“这次攻击/能力之后，夺舰时还剩多少 HP”。关键：为了给撤离留血，天使之羽可以用灵能打击（20 伤）
  // 而不是斩舰刀（35 伤）把 HP 打过 1/4 门槛；取“够过门槛的最小一击”，不按最大伤害算。
  function estPostCaptureHp(ctx, attacker, target) {
    if (!target || target.hp <= 0) return 0;
    var need = captureLossNeeded(target);
    if (need <= 0) return target.hp;
    if (!attacker) return target.hp;
    var best = null, armor = Number(target.armor) || 0, state = ctx && ctx.state;
    for (var wi = 0; wi < (attacker.weapons || []).length; wi++) {
      var w = attacker.weapons[wi];
      if (!w) continue;
      if (!(w.melee === true || (Number(w.range) || 1) <= 1 || w.autoHit)) continue;
      if (state && !weaponUsable(attacker, wi, state)) continue;
      if (attacker.ap != null && (Number(w.apCost) || 0) > Number(attacker.ap)) continue;
      var d = (Number(w.damage) || 0) * Math.max(1, Number(w.shots) || 1);
      if (!(w.ignoreShieldVsShip || w.ignoreShield) && (target.shield || 0) > 0) d = Math.max(0, d - (target.shield || 0));
      d = Math.max(0, d - armor);
      if (d >= need) best = best == null ? d : Math.min(best, d);
    }
    var contentAb = (ctx.content && ctx.content.abilities) || {};
    for (var ai = 0; ai < (attacker.abilities || []).length; ai++) {
      var ab = contentAb[attacker.abilities[ai]];
      if (!ab || ab.effect !== 'strike') continue;
      if (state && attacker.ap != null && (Number(ab.apCost) || 0) > Number(attacker.ap)) continue;
      if (ab.targetArena === 'anyGround' && target.domain !== 'ground') continue;
      if (Array.isArray(ab.targetDomains) && ab.targetDomains.length && ab.targetDomains.indexOf(target.domain) < 0) continue;
      // 只估能打到的目标（同战场 / 射程内）；灵能打击是范围伤害，按主目标算。
      if (target.arenaId !== attacker.arenaId) continue;
      if (unitsMinDist(attacker, target) > (Number(ab.range) || 0)) continue;
      var dmg = (Number(ab.damage) || 0) * Math.max(1, Number(ab.shots) || 1);
      dmg = Math.max(0, dmg - armor);
      if (dmg >= need) best = best == null ? dmg : Math.min(best, dmg);
    }
    return best == null ? target.hp : Math.max(0, target.hp - best);
  }
  // 被夺走的舰/运输舰能成功撤离的概率（0~1）。按“还要几轮才能到边” × 敌方当前能打到它的每轮期望伤害，
  // 与“夺舰后剩余 HP + 护盾×0.7”比较；贴边立即撤离 = 1。属于启发式，不是精确概率。
  function captureEscapeOdds(ctx, target, shipSide, opts) {
    if (!target || target.hp <= 0) return 0;
    var state = ctx && ctx.state;
    var arena = state && state.arenas && state.arenas[target.arenaId];
    if (!arena) return 0.3;
    var cells = unitCellsNow(target), edge = 99;
    for (var ci = 0; ci < cells.length; ci++) {
      var c = cells[ci];
      edge = Math.min(edge, c.x, c.y, arena.width - 1 - c.x, arena.height - 1 - c.y);
    }
    if (edge <= 0) return 1;
    var move = Number(target.move) || 0;
    if (!(move > 0)) return 0.05;
    var turns = Math.max(1, Math.ceil(edge / move));
    var hp = opts && opts.hpOverride != null ? Number(opts.hpOverride) : (Number(target.hp) || 0);
    var effHp = Math.max(1, hp + (Number(target.shield) || 0) * 0.7);
    var enemySide = WG.otherSide ? WG.otherSide(state, shipSide) : (shipSide === 'concord' ? 'apex' : 'concord');
    var dmgPerTurn = 0;
    for (var ui = 0; ui < arena.units.length; ui++) {
      var e = arena.units[ui];
      if (!e || e.hp <= 0 || e.side !== enemySide || e.boarded) continue;
      var dist = unitsMinDist(e, target);
      for (var wi = 0; wi < (e.weapons || []).length; wi++) {
        var w = e.weapons[wi];
        if (!w) continue;
        if (Array.isArray(w.targets) && w.targets.length && w.targets.indexOf(target.domain) < 0) continue;
        if (!weaponHasAmmo(e, wi)) continue;
        if (e.weaponCooldown && e.weaponCooldown[wi] != null && Number(e.weaponCooldown[wi]) >= ((state.round || 0) + 1)) continue;
        if (e.ap != null && (Number(w.apCost) || 0) > maxAPForUnit(e, state.rules || {})) continue;
        var rng = effectiveRangeFor(ctx, e, w);
        if (dist > rng + unitMoveOf(e)) continue;
        var reachFactor = dist <= rng ? 1 : 0.65; // 够不着要花移动；下回合才有威胁
        var acc = Math.max(0, Math.min(1, (Number(w.accuracy) || 50) / 100));
        var shots = Math.max(1, Number(w.shots) || 1);
        dmgPerTurn += (Number(w.damage) || 0) * shots * acc * reachFactor;
      }
    }
    var incoming = dmgPerTurn * turns;
    var p = 0.95 - 1.1 * (incoming / effHp);
    if (!(dmgPerTurn > 0)) p = 0.95;
    return Math.max(0.05, Math.min(0.95, p));
  }

  // 运输舰任务价值：夺舰后的 captureSupport（第5回合支援）+ 黑棱到站增援的阻断 + 击沉/夺舰 VP。
  // captureSupport 由 rulesmith 放在 mission.captureSupport：{side, arena, units:{...}}；用实时模板价值计算，不写死单位。
  function transportMissionValue(ctx, target, attackerSide, attacker) {
    if (!isMissionTransport(target)) return 0;
    var m = transportMissionDef(ctx, target);
    if (!m) return 35; // 旧内容没有 mission 定义时的兜底：仍比普通目标优先
    var cs = m.captureSupport, supVal = 0;
    if (cs && cs.units) supVal = liveUnitsWorth(ctx, cs.side || 'apex', cs.units);
    var rewardVal = 0;
    if (m.reward && m.reward[target.side]) rewardVal = liveUnitsWorth(ctx, target.side, m.reward[target.side].units);
    var boardable = targetBoardableNow(target);
    var canBoard = !!(attacker && attacker.orbitalReaction && (attacker.abilities || []).indexOf('apex_board') >= 0);
    // 未来价值：只有天使之羽能夺舰；用“成功夺下且还能撤离”的概率给撤离奖励与第5回合支援打折。
    // 击沉/夺舰的即时 VP 与“阻止黑棱到站增援”不随撤离概率打折。
    var pEsc = 0.5;
    if (canBoard) {
      var postHp = boardable ? target.hp : estPostCaptureHp(ctx, attacker, target);
      pEsc = captureEscapeOdds(ctx, target, attackerSide, { hpOverride: postHp });
    } else {
      pEsc = captureEscapeOdds(ctx, target, attackerSide, { hpOverride: target.hp });
    }
    // 阻止黑棱到站拿 2 步枪班+2 重武器班，与高萌拿 2 铁壁+2 灵能者是对称的战略收益：同样按 ×6 计入。
    // （之前只按 ×1.2，导致“放跑运输舰、让黑棱拿 2+2”的代价被严重低估。）
    var v = 30 + (target.shipKillVP || 0) * 8 + (target.captureBonusVP || 0) * 3 * pEsc + rewardVal * 6;
    if (cs && cs.side === attackerSide) {
      if (canBoard) v += supVal * 6 * pEsc;
      // 非天使单位只能击沉/阻断，拿不到夺舰支援；不把“自己吃不到的支援”算进它的击沉价值。
    } else if (cs && cs.side !== attackerSide) {
      v += supVal * 1.5; // 阻止对方获得支援
    }
    return v;
  }
  // 已被高萌夺走的任务运输舰（黑棱反制目标）：它不是“任务运输舰”了，但黑棱击沉它能阻止高萌撤离奖励/2+2。
  function isCapturedMissionTransport(target) {
    return !!(target && target.cleared && (target.transportMission === true || target.missionTransport === true) && target.side !== 'concord');
  }
  // 高萌队内“能不能夺”的最佳撤离概率：找同战场还能跳帮的天使之羽；用于决定是否还值得去夺，
  // 以及低撤离时是否允许其他高萌单位转为“击沉/阻断”目标。
  function missionCaptureOddsBest(ctx, target) {
    if (!isMissionTransport(target)) return 0;
    var best = 0;
    for (var i = 0; i < (ctx.allies || []).length; i++) {
      var a = ctx.allies[i];
      if (!a || a.hp <= 0 || a.side !== 'apex' || a.arenaId !== target.arenaId) continue;
      if (!(a.orbitalReaction && (a.abilities || []).indexOf('apex_board') >= 0)) continue;
      var boardable = targetBoardableNow(target);
      var postHp = boardable ? target.hp : estPostCaptureHp(ctx, a, target);
      var p = captureEscapeOdds(ctx, target, 'apex', { hpOverride: postHp });
      if (p > best) best = p;
    }
    return best;
  }
  function isMissionTransportCaptureSupport(ctx, target) {
    var m = transportMissionDef(ctx, target);
    return !!(m && m.captureSupport && m.captureSupport.units && isMissionTransport(target));
  }
  function liveTargetValue(ctx, attacker, target, weapon) {
    var out = { fire: 0, function: 0, future: 0, vp: 0, synergy: 0, protection: 0, transport: 0, mission: 0, total: 0 };
    if (!ctx || !attacker || !target || target.hp <= 0) return out;
    // 火力：目标当前可用武器/技能对我方单位的期望威胁（弹药/使用/冷却/AP 会实时改变）
    var threat = liveThreatToSide(ctx, target, attacker.side);
    out.fire = Math.min(420, threat * 1);
    // 功能
    out.function = liveFunctionValue(ctx, target, false);
    // v0.75 未来考量：下一回合仍能发挥的火力/功能。
    // 目标本回合已行动、AP 用光、每轮次数用光，不代表下一回合没威胁；把“未来值”按 0.35 折现计入。
    var futureThreat = liveThreatToSide(ctx, target, attacker.side, true);
    var futureFn = liveFunctionValue(ctx, target, true);
    // 联动混合对阵实测：下一回合预测对高萌侧有效，但直接给黑棱侧会令其目标选择变差；
    // 本轮先只在高萌侧启用（0.10 小权重），黑棱侧保留运输舰反制等未来价值，下一轮再单独调黑棱。
    out.future = attacker.side === 'apex' ? Math.min(300, Math.min(180, futureThreat * 0.10) + Math.max(0, futureFn - out.function) * 0.10) : 0;
    // 保护队友（仅高萌天使；沿用 angelProtectionBonus 的威胁公式，但内部改用能力/实时威胁）
    if (attacker.orbitalReaction) out.protection = angelProtectionBonus(ctx, attacker, target);
    // 运输舰任务价值（含“夺下后能不能撤离”的未来期望）
    out.transport = transportMissionValue(ctx, target, attacker.side, attacker);
    // 黑棱反制：已夺运输舰的“阻止高萌撤离奖励 + 第5回合 2+2 支援”的期望值。
    // 撤离概率越高，黑棱越值得花火力去打沉它；仍属黑棱的运输舰走上面的运输任务价值。
    if (isCapturedMissionTransport(target)) {
      var cm = transportMissionDefRaw(ctx, target);
      if (cm && cm.captureSupport && cm.captureSupport.units) {
        var pDeny = captureEscapeOdds(ctx, target, target.side, { hpOverride: target.hp });
        var denySup = liveUnitsWorth(ctx, cm.captureSupport.side || 'apex', cm.captureSupport.units);
        out.transport += pDeny * ((target.captureBonusVP || 0) * 8 + denySup * 6);
      }
    }
    // VP
    var vp = 0;
    if ((target.shipKillVP || 0) > 0) vp += target.shipKillVP * 8;
    if ((target.captureBonusVP || 0) > 0) vp += target.captureBonusVP * 2;
    var tCells = unitCellsNow(target);
    for (var oi = 0; oi < (ctx.objectives || []).length; oi++) {
      var o = ctx.objectives[oi];
      if (!o || o.destroyed) continue;
      var on = false;
      for (var ci = 0; ci < tCells.length; ci++) if (tCells[ci].x === o.x && tCells[ci].y === o.y) { on = true; break; }
      if (on) vp += vpOfObj(o) * 7;
      else if (target.orbitalReaction && WG.hexDistance(target.x, target.y, o.x, o.y) <= 3) vp += 12 + (o.vp || 1) * 6;
    }
    out.vp = vp;
    // 配合：可跳帮、spawnOnDeath 净价值、交叉火力、攻击者/武器适配等
    var syn = 0;
    var boardable = targetBoardableNow(target);
    var boardEscapeP = 0.5;
    if (boardable) {
      boardEscapeP = captureEscapeOdds(ctx, target, attacker.side, { hpOverride: target.hp });
      // v0.75 未来考量：可跳帮的价值也要看“夺下后能不能撤走”；撤离希望越低，跳帮加分越低。
      syn += 35 + (target.captureBonusVP || 0) * 4 * boardEscapeP;
    }
    if (target.spawnOnDeath) syn -= Math.max(20, spawnWorthOf(ctx, target) * 9); // 击毁后还会留下新单位 → 净价值下降
    if (target.side === 'concord' && target.domain === 'space' && target.wreckOnDeath !== false) {
      var nearW = false, anyAngel = false;
      for (var wi = 0; wi < (ctx.allies || []).length; wi++) {
        var a = ctx.allies[wi];
        if (a.orbitalReaction && a.hp > 0 && a.arenaId === target.arenaId) {
          anyAngel = true;
          if (WG.hexDistance(target.x, target.y, a.x, a.y) <= 4) nearW = true;
        }
      }
      if (nearW) syn += 12; else if (anyAngel) syn += 5;
    }
    // 交叉火力配合（v0.55 口径，按武器强弱决定吃/建交叉）
    if (weapon) {
      var cfV = crossfirePenaltyFor(target, attacker.x, attacker.y, target.x, target.y);
      var wDmg = (weapon.damage || 0);
      if (target.attackDirs && target.attackDirs.length && cfV > 0) syn += wDmg >= 20 ? cfV * 1.2 : cfV * 0.4;
      else if ((!target.attackDirs || !target.attackDirs.length) && wDmg > 0 && wDmg <= 12 && crossfireStrongAllySetup(ctx, attacker, target)) syn += 8;
    }
    if (weapon && weapon.bonusVsInfantry && target.infantry) syn += 4;
    if (weapon && weapon.closeRangeAccuracy && target.infantry && !(target.armor >= 2)) syn -= 6;
    if (attacker.infiltrator && target.infantry) syn += 6;
    if (attacker.weapons && attacker.weapons.some(function (w) { return w && w.bonusVsInfantry; })) syn += target.infantry ? 4 : -3;
    if (attacker.weapons && attacker.weapons.some(function (w) { return w && w.entangle; })) {
      if (target.orbitalReaction) syn -= 8;
      if (target.ship) syn -= 10;
      if (target.attackDirs && target.attackDirs.length) syn += 3; else syn += 4;
      if (target.commandNode) syn += 2;
    }
    if (target.weapons && target.weapons.some(function (w) { return w && w.angelKiller; })) syn += 7;
    out.synergy = syn;
    var baseTotal = out.fire + out.function + out.future + out.vp + out.synergy + out.protection + out.transport;
    // v0.75 未来考量：任务运输舰的“任务级保底”只在**夺下后撤离概率够高**时触发（阈值 0.6）。
    // 理由：夺舰要花天使的 AP；如果黑棱下一轮几乎必定能打沉，它就不该无条件压过其他目标。
    // 撤离概率 < 0.6 时仍按即时夺舰 VP + 阻断黑棱增援 + 期望支援计分（transport 项），但不再强行抬到最高。
    var missionP = 0;
    if (isMissionTransport(target) && attacker.side === 'apex' && !target.cleared && attacker.orbitalReaction && (attacker.abilities || []).indexOf('apex_board') >= 0) {
      var missionPostHp = boardable ? target.hp : estPostCaptureHp(ctx, attacker, target);
      missionP = captureEscapeOdds(ctx, target, attacker.side, { hpOverride: missionPostHp });
    }
    if (missionP > 0) {
      var hMax = (ctx.arena && ctx.arena.height) ? Math.max(1, ctx.arena.height - 1) : 1;
      var dTr = unitsMinDist(attacker, target);
      var maxW = 0;
      for (var lw = 0; lw < (attacker.weapons || []).length; lw++) {
        var ww = attacker.weapons[lw];
        if (ww && weaponUsable(attacker, lw, ctx.state)) maxW = Math.max(maxW, effectiveRangeFor(ctx, attacker, ww));
      }
      var reach = unitMoveOf(attacker) + maxW + 4;
      var factor = dTr <= reach ? 1 : (dTr <= reach + 8 ? 0.7 : (dTr <= reach + 16 ? 0.45 : 0.25));
      var edgePos = (Number(target.y) || 0) / hMax;
      if (edgePos >= 0.5) factor = Math.min(1.15, factor * 1.08);
      if (edgePos >= 0.8) factor = Math.min(1.25, factor * 1.12);
      var otherMax = 0;
      for (var oe = 0; oe < (ctx.enemies || []).length; oe++) {
        var ot = ctx.enemies[oe];
        if (!ot || ot.uid === target.uid || ot.hp <= 0 || isMissionTransport(ot)) continue;
        var ov = liveTargetValue(ctx, attacker, ot, weapon);
        if (ov && ov.total > otherMax) otherMax = ov.total;
      }
      var floorVal = (otherMax + 250) * factor;
      out.mission = Math.max(0, floorVal - baseTotal);
    }
    out.total = baseTotal + out.mission;
    return out;
  }
  function v08TargetBonus(ctx, attacker, target, weapon) {
    if (!target || !attacker) return 0;
    var b = 0;
    // v0.75：双方攻击目标先用实时价值；下面只保留硬性战术规则/角色差异。
    if (attacker.side === 'concord' || attacker.side === 'apex') b += liveTargetValue(ctx, attacker, target, weapon).total;
    if (attacker.side === 'concord') {
      if (weapon && weapon.angelKiller && target.orbitalReaction) b += 8;
      // v0.57：圣骑不再因 angelBane 获得额外目标权重；按通用重装目标选择（圣裁只保留命中/圣印）
      // v0.75：Angel 靠近未破坏据点（≤3 格）的守点权重由 liveTargetValue.vp 实时给出。
      // v0.61：战机优先打掉压在“未归己方的高价值据点”（如深空中继）上的敌人——清掉占点者，才能又把 3VP 抢回来；
      // 同时该目标往往就在重武器射界内，战机从侧后打它也能给后续大枪拉交叉（一石二鸟）。
      if (attacker.fighter) {
        var tCellsG = unitCellsNow(target);
        for (var fgoi = 0; fgoi < (ctx.objectives || []).length; fgoi++) {
          var fgo = ctx.objectives[fgoi];
          if (!fgo || !(fgo.vp >= 2) || fgo.controller === ctx.side || fgo.destroyed) continue;
          for (var fgci = 0; fgci < tCellsG.length; fgci++) {
            if (tCellsG[fgci].x === fgo.x && tCellsG[fgci].y === fgo.y) {
              // 压点战机必须优先清掉占着据点的敌人（否则它进不去，3VP 一直被高萌拿着）。
              var fIsGuardT = !!(ctx.fighterGuard && ctx.fighterGuard.uid === attacker.uid);
              b += fIsGuardT ? 250 : 60;
              break;
            }
          }
        }
      }
      // v0.75：驱逐舰/交叉火力/妖灵/灵能者/火船的目标权重改由 liveTargetValue（占点/交叉/威胁/spawn 净价值）计算。
      // v0.45：妖灵被毁会原地变成铁壁（满状态）——不当作一次清空；目标优先级降低
      // v0.75：spawnOnDeath 净价值由 liveTargetValue.synergy 计算。
      // v0.57：拟造圣骑不再只追天使；同场不足 4 台时不啃天使，优先打普通目标；4 台齐射才将其视为可威胁目标。
      if (attacker.weapons && attacker.weapons.some(function (w) { return w && w.angelBane; })) {
        var packN = 0;
        for (var ppi = 0; ppi < (ctx.allies || []).length; ppi++) {
          var pp = ctx.allies[ppi];
          if (pp && pp.hp > 0 && pp.weapons && pp.weapons.some(function (w) { return w && w.angelBane; })) packN++;
        }
        if (target.orbitalReaction) b = packN >= 4 ? (b + 20) : Math.min(b, -300); // 同场不足 4 台：硬性压成负权重（不被实时价值抵消）
      }
      return b;
    }
    if (attacker.side === 'apex') {
      // v0.61 追加：重盾冲撞击退——优先把压在据点上的敌人推离（打不死也能赶走，清点/夺点）。
      // 只对带 knockback 的武器加；目标压在任一未毁据点上，价值按据点 VP 加权。
      if (weapon && weapon.knockback > 0) {
        var kbCellsT = unitCellsNow(target), kbBestVp = 0;
        for (var kboi = 0; kboi < (ctx.objectives || []).length; kboi++) {
          var kbo = ctx.objectives[kboi];
          if (!kbo || kbo.destroyed) continue;
          for (var kbci = 0; kbci < kbCellsT.length; kbci++) {
            if (kbCellsT[kbci].x === kbo.x && kbCellsT[kbci].y === kbo.y) { kbBestVp = Math.max(kbBestVp, vpOfObj(kbo)); break; }
          }
        }
        // v0.61：占点目标上的击退估值。仅 +35+vp*10 时，3VP 点上的重盾冲撞（+65）仍远低于
        // 近身格斗 8×7/肩载重炮的伤害与击杀收益（实测 79 vs 163），AI 仍选格斗；补足“清点”权重，
        // 让占点目标上优先把敌人推离（伤害低但直接改变据点控制）。
        if (kbBestVp > 0) b += 35 + kbBestVp * 10 + 150;
      }
      // v0.47/v0.48：Angel 优先靠近并近战斩 hunter（+1VP）；有 hunter 时不用一次性导弹巢/远程武器打别的目标
      // v0.75：运输舰/火力/功能/VP/保护队友/反猎手/交叉/spawn 等价值由 liveTargetValue 计算；以下只留硬性战术规则。
      var hasHunterAlive = hasAngelHunterAlive(ctx);
      var missionTransportTarget = isMissionTransport(target);
      // v0.75 未来考量：运输舰仍留给天使之羽去夺；但如果队里天使夺下后撤离概率很低（<0.6），
      // 不再阻止其他高萌单位把它当“击沉/阻断黑棱 2+2 增援”的目标——否则只能放跑它。
      if (missionTransportTarget && !(attacker.orbitalReaction && (attacker.abilities || []).indexOf('apex_board') >= 0)) {
        if (missionCaptureOddsBest(ctx, target) >= 0.6) b -= 5000;
      }
      var boardableShip = !!(target.ship && target.side === 'concord' && target.hp > 0 && ((target.maxHp || 0) - target.hp) > (target.maxHp || 0) * 0.25 && !target.cleared);
      var isPaladinTarget = !!(target.weapons && target.weapons.some(function (w) { return w && w.angelBane; }));
      var isHunterTarget = !!(target.weapons && target.weapons.some(function (w) { return w && w.angelKiller; }));
      if (attacker.orbitalReaction && isPaladinTarget) {
        var palNearAllies = paladinNearAlliesCount(ctx, target, attacker.uid);
        b += palNearAllies > 0 ? 30 + Math.min(3, palNearAllies) * 8 : 4; // 孤立圣骑只给基础分，不再压过 hunter/其他目标
      }
      if (attacker.orbitalReaction && isHunterTarget) {
        b += (weapon && weapon.autoHit && (weapon.range || 1) <= 1) ? 40 : 14;
      } else if (attacker.orbitalReaction && hasHunterAlive && !boardableShip && !isPaladinTarget && !missionTransportTarget) {
        b -= 80; // 有 hunter 时别的目标大幅降权（低血可跳帮舰、先处理圣骑/运输舰除外）
      }
      if (attacker.orbitalReaction && hasHunterAlive && !boardableShip && !isPaladinTarget && !missionTransportTarget && weapon && !(weapon.autoHit && (weapon.range || 1) <= 1)) {
        b -= 40; // 远离导弹巢/便携炮击：hunter 还活着时 Angel 只接受近战（或先移动/转场）
      }
      // v0.56 跳帮：已损失 HP 超过 1/4 时，近战这一刀把损失打过门槛 → 下回合可跳帮
      if (attacker.orbitalReaction && weapon && weapon.autoHit && (weapon.range || 1) <= 1 && target.ship && target.side === 'concord' && !target.boardedBy) {
        var bMax2 = (target.maxHp || 0), bTh = bMax2 * 0.25;
        var bDmg2 = Math.max(0, (weapon.damage || 0) - (target.armor || 0));
        var bLostNow = bMax2 - (target.hp || 0), bLostAfter = bMax2 - ((target.hp || 0) - bDmg2);
        if (!(bLostNow > bTh) && bLostAfter > bTh) b += 6;
        else if (bLostNow > bTh) b += 2;
      }
      if (attacker.fighter) {
        // v0.17：战机做交叉火力支援（优先战舰/已被打出的方向/制造方向），不指望击杀 Angel
        if (target.mission) b += 14;
        if (target.ship) b += 5;
        if (target.attackDirs && target.attackDirs.length) b += 3;
        if (target.orbitalReaction) b -= 10;
      }
      // v0.61 保留的“高威胁支援平台优先”：裂星炮船的重雷应优先招呼每轮支援次数特别多的平台
      // （天谴者 3 次 > 巡洋舰 2 次）；按当前可用支援次数判断，不按 templateId。
      if (attacker.weapons && attacker.weapons.some(function (w) { return w && w.ammo === 1 && (Number(w.damage) || 0) >= 40 && (Number(w.range) || 0) >= 20; })) {
        if (crossArenaSupportUses(ctx, target) >= 3) b += 30;
      }
    }
    // v0.63：天堂航空的简单通用目标块（不影响 Concord/Apex 现有分支）：先清占点敌人，轻步兵优先，关键节点/舰船次之。
    if (attacker.side === 'heaven') {
      var hCells = unitCellsNow(target), hBestVp = 0;
      for (var hoi = 0; hoi < (ctx.objectives || []).length; hoi++) {
        var ho = ctx.objectives[hoi];
        if (!ho || ho.destroyed || ho.controller === ctx.side) continue;
        for (var hci = 0; hci < hCells.length; hci++) {
          if (hCells[hci].x === ho.x && hCells[hci].y === ho.y) { hBestVp = Math.max(hBestVp, vpOfObj(ho)); break; }
        }
      }
      if (hBestVp > 0) b += 8 + hBestVp * 4;
      if (target.infantry) b += 4;
      if (target.commandNode) b += 6;
      if ((target.shipKillVP || 0) > 0) b += target.shipKillVP * 3;
    }
    // v0.64：天堂铁路通用目标块：占点/指挥/步兵优先；锁血已触发的铁道兵（HP1）不再浪费火力。
    if (attacker.side === 'railway') {
      var rCells = unitCellsNow(target), rBestVp = 0;
      for (var roi = 0; roi < (ctx.objectives || []).length; roi++) {
        var ro = ctx.objectives[roi];
        if (!ro || ro.destroyed || ro.controller === ctx.side) continue;
        for (var rci = 0; rci < rCells.length; rci++) {
          if (rCells[rci].x === ro.x && rCells[rci].y === ro.y) { rBestVp = Math.max(rBestVp, vpOfObj(ro)); break; }
        }
      }
      if (rBestVp > 0) b += 8 + rBestVp * 4;
      if (target.infantry) b += 4;
      if (target.commandNode) b += 6;
      if ((target.shipKillVP || 0) > 0) b += target.shipKillVP * 3;
      if (target.lockBlood && target.hp <= 1) b -= 8; // 锁血触发后别指望击杀
    }
    return b;
  }
  function losClear(ctx, arena, x1, y1, x2, y2) {
    var line = WG.hexLine(x1, y1, x2, y2);
    for (var i = 1; i < line.length - 1; i++) {
      var t = ctx.content.terrains[arena.terrain[line[i].y] ? arena.terrain[line[i].y][line[i].x] : null];
      if (t && t.blocksLos) return false;
    }
    return true;
  }
  // v0.72 太空阻挡：仅 orbit/space 且 rules.spaceBlocking===true；攻击者/目标锚点连线中间有其它 ship 或舰骸 → 挡。
  // 用与引擎 WG.spaceLineBlocked 完全同口径；旧内容/无函数时快速 false（保持旧行为）。
  function spaceBlockingActive(ctx) {
    return !!(ctx && ctx.rules && ctx.rules.spaceBlocking === true && typeof WG.spaceLineBlocked === 'function');
  }
  function spacePosProbe(unit, x, y) {
    return { uid: unit.uid, side: unit.side, arenaId: unit.arenaId, x: x, y: y, footprint: unit.footprint };
  }
  function spaceBlocked(ctx, attacker, target) {
    if (!spaceBlockingActive(ctx) || !attacker || !target) return false;
    try { return WG.spaceLineBlocked(ctx.state, attacker, target) === true; } catch (e) { return false; }
  }
  // v0.4 下降：本轮由 space 降到 ground/air 的单位（到本轮结束前）会被 antiAir 武器当作空中目标打。
  function isDescendingNow(ctx, u) {
    return !!(u && u.descending && u.descendingRound === ctx.state.round);
  }
  function antiAirVsDescending(ctx, weapon, target) {
    return !!(weapon && weapon.antiAir && isDescendingNow(ctx, target));
  }
  // 目标当前有效掩体：下降中（本轮）取不到地面掩体（引擎 _coverOf=0）；其余地面看地形，非地面 0。
  function effectiveCoverAt(ctx, arena, target) {
    if (isDescendingNow(ctx, target)) return 0;
    return target.domain === 'ground' ? coverAt(ctx, arena, target.x, target.y) : 0;
  }
  // 武器能否打该目标（与引擎 _weaponCanHit 的领域/高度口径一致）：
  // 目标领域须在 weapon.targets 内；例外：本轮下降中的 ground/air 单位可被任何 antiAir 武器当空中目标打。
  // v0.33：近战（melee:true 或 range≤1）只能打与攻击者同一层的目标（target.domain === unit.domain）；
  // 地面近战打不到空中/太空，空中/太空近战也只打同层；远程跨层不变。与引擎 _weaponCanHit 同口径。
  function weaponDomainOk(ctx, unit, weapon, target) {
    var targets = weapon.targets || ['ground'];
    if (targets.indexOf(target.domain) < 0 && !antiAirVsDescending(ctx, weapon, target)) return false;
    if (weaponIsMelee(weapon) && target.domain !== unit.domain) return false;
    if (target.domain === 'air') {
      var maxAlt = weapon.maxAltitude != null ? weapon.maxAltitude : 0;
      if ((target.altitude || 0) > maxAlt) return false;
    }
    return true;
  }
  // ================================================================ v0.6 指挥链 / 旗舰 / 临时任务
  function commandStatusOf(state) {
    if (typeof WG.getCommandStatus !== 'function') return null;
    try { return WG.getCommandStatus(state); } catch (e) { return null; }
  }
  // 命中惩罚（与引擎 _commandHitPenalty 同口径）：帝国按“攻击所在战场的层级”取已含连带的总惩罚；联合体旗舰损失 −8。
  function commandHitPenaltyAt(ctx, attackerSide) {
    var st = commandStatusOf(ctx.state);
    if (!st || !st.hitPenalty) return 0;
    if (attackerSide === 'concord') {
      var layer = ctx.arena ? ctx.arena.type : '';
      var c = st.hitPenalty.concord || {};
      return Number(c[layer] || 0) || 0;
    }
    // v0.47：联合体旗舰损失不再 −8（Apex 无指挥链；引擎 hitPenalty.apex=0）；AI 显式 0
    if (attackerSide === 'apex') return 0;
    return 0;
  }
  function orbitalDisabledFor(state, side) {
    if (side !== 'concord') return false;
    var st = commandStatusOf(state);
    return !!(st && st.orbitalDisabled);
  }
  // v0.6 临时任务目标权重：拦截者优先击毁临时指挥车；护航方优先打拦截者/靠近临时指挥车的敌人。
  function missionTargetBonus(ctx, attacker, target) {
    if (!target || !attacker) return 0;
    var atkSide = attacker.side;
    var bonus = 0;
    if (atkSide === 'apex') {
      if (target.side === 'concord' && target.mission && target.commandNode) bonus += 36;
      return bonus;
    }
    if (target.side === 'apex' && target.mission) bonus += 16;
    var cmd = null;
    for (var i = 0; i < ctx.allies.length; i++) {
      var a = ctx.allies[i];
      if (a.mission && a.commandNode) { cmd = a; break; }
    }
    if (cmd && target.side !== atkSide && unitsMinDist(target, cmd) <= 3) bonus += 8;
    return bonus;
  }
  // 与引擎 v0.3 _calcHitChance 同口径（extra 为额外扣减，如警戒惩罚；返回 -1 表示“打不到”）。
  // 激光：目标无掩体（cover=0）必中 100%（无视闪避/压制/警戒/光环/指挥惩罚）；有掩体走普通公式；目标格 blocksLaser 时不可命中。
  // 普通武器：基础 − 有效闪避（闪避 − 围猎光环/交叉火力）− 掩体惩罚 − 压制惩罚 − extra + 指挥链/旗舰惩罚；clamp 5..95。
  // tx,ty = 目标位置（可能是假设落点）；mover = 若攻击方是假设移动到某处的单位，传 {uid,x,y} 让它的光环按假设位置算。
  // crossfire：v0.5 交叉火力惩罚（= 最大夹角步数×6）；与 aura 一起从闪避里扣（引擎同口径）。
  // v0.27：相邻敌方远程惩罚（与引擎 _adjacentRangedPenalty 同口径）：
  // 远程武器（非 melee:true 且射程>1）攻击时，若攻击者相邻（最近格距≤1，含同格）某敌方单位，
  // 且目标不是贴身敌人 → 命中 −rules.adjacentRangedPenalty；只用同一战场；必中/激光无掩体 100 不吃。
  // mover：攻击者假设落点；tx,ty：目标假设位置。
  function adjacentRangedPenaltyFor(ctx, attacker, target, weapon, tx, ty, mover) {
    var pen = adjacentRangedPenaltyRule(ctx.rules);
    if (!(pen > 0)) return 0;
    if (!weapon || weapon.autoHit) return 0;
    if (!weaponIsRangedForPenalty(weapon)) return 0;
    var ax = mover ? mover.x : attacker.x;
    var ay = mover ? mover.y : attacker.y;
    var aCells = unitCellsAt(attacker, ax, ay);
    var tCells = unitCellsAt(target, tx, ty);
    if (minDistBetweenCells(aCells, tCells) <= 1) return 0; // 打的就是贴身的敌人 → 不罚
    var foes = (attacker.side === ctx.side) ? ctx.enemies : ctx.allies;
    for (var i = 0; i < foes.length; i++) {
      var f = foes[i];
      if (!f || f.uid === attacker.uid || f.side === attacker.side || f.boarded || f.hp <= 0) continue;
      var fCells = (f.uid === target.uid) ? tCells : unitCellsNow(f);
      if (minDistBetweenCells(aCells, fCells) <= 1) return pen;
    }
    return 0;
  }
  // v0.73：转向命中惩罚按武器：该武器 turnPenalty（天使歼击炮 −30，可写 -30/30）与 attacker.turnPenalty 取较大；
  // 只有真的转向（attacker.turnPenalty 或假设转向 hypo >0）才生效。武器没字段 → 旧 ±15 不变。
  function turnPenaltyFor(attacker, weapon, hypo) {
    // v0.73 勘误：只在本次激活已转向（attacker.turnPenalty>0 或假设转向 hypo>0）时生效；
    // 未转向不会因武器 turnPenalty=30 常驻扣。已转向：取 max(attacker.turnPenalty, weapon.turnPenalty)。
    var a = Math.max(0, Number(attacker && attacker.turnPenalty) || 0);
    var hy = Math.max(0, Number(hypo) || 0);
    var active = Math.max(a, hy);
    if (!(active > 0)) return 0;
    var w = Number(weapon && weapon.turnPenalty) || 0;
    if (w < 0) w = -w;
    return Math.max(active, w);
  }
  // v0.73：陆地天使歼击炮车「瞄准」状态：unit.aim={targetUid,weaponIndex,bonus,facing,x,y}（跨回合保留）。
  function aimStateOf(unit) {
    return (unit && unit.aim && typeof unit.aim === 'object') ? unit.aim : null;
  }
  function aimTargetUidOf(unit) {
    var a = aimStateOf(unit);
    if (a && a.targetUid != null) return a.targetUid;
    return null;
  }
  function aimBonusOf(unit, weapon) {
    var a = aimStateOf(unit);
    var b = (a && a.bonus != null) ? Number(a.bonus) : ((weapon && weapon.aimBonus != null) ? Number(weapon.aimBonus) : 40);
    return Math.max(0, b || 0);
  }
  function aimAppliesTo(attacker, weapon, target) {
    var a = aimStateOf(attacker);
    if (!a || !target || a.targetUid !== target.uid) return 0;
    if (a.weaponIndex != null && attacker.weapons && attacker.weapons[a.weaponIndex] !== weapon) return 0;
    return aimBonusOf(attacker, weapon);
  }
  function estimateHit(ctx, attacker, target, weapon, tx, ty, targetCover, targetBlocksLaser, extra, mover, crossfire, turnHypo) {
    var r = ctx.rules;
    // v0.8：烟幕不再硬挡激光（laserResist 在伤害结算里减伤）；激光无掩体仍 100。
    if (weapon.autoHit) return 100; // v0.14 必中（Angel 近战）：不掷骰/不计闪避掩体/压制/警戒/转向
    var cover = targetCover || 0;
    if (weapon.laser && cover === 0) return 100;
    var aura = auraPenaltyAt(ctx, attacker.side, tx, ty, mover || null);
    var evasion = Math.max(0, effectiveEvasionOf(ctx, target, tx, ty) - aura - (crossfire || 0));
    var p = isNum(weapon.accuracy) ? weapon.accuracy : 60;
    p -= evasion;
    if (!weapon.ignoreCover) p -= cover * (r.coverPenalty == null ? 8 : r.coverPenalty);
    if (r.suppressionEnabled !== false && (attacker.suppression || 0) > 0) {
      p -= (attacker.suppression || 0) * (r.suppressionPenalty == null ? 5 : r.suppressionPenalty);
    }
    if (extra) p -= extra;
    var wpTp = turnPenaltyFor(attacker, weapon, turnHypo); // v0.73：按武器取 max（避免与 evalHex 的假设转向重复扣）
    if (wpTp) p -= wpTp;
    p += commandHitPenaltyAt(ctx, attacker.side); // v0.6 指挥链/旗舰命中惩罚（负值；引擎同口径）
    if (attacker.ship && (target.domain === 'air' || target.domain === 'space')) p += 10; // v0.19 舰船对空/太空命中 +10（Angel 太空闪75 不降）
    // v0.17 太空战机：本回合朝目标接近移动 → 自身 +15 命中；远离某单位后，该单位直到战机下次移动对战机 −20。
    if (attacker.fighter && attacker.awayFrom !== undefined) {
      var fStart = attacker.moveStart || (attacker.moved ? null : { x: attacker.x, y: attacker.y });
      var fMovedNow = attacker.moved || !!mover;
      if (fStart && fMovedNow) {
        var fPos = mover || attacker;
        var f0 = WG.hexDistance(fStart.x, fStart.y, target.x, target.y);
        var f1 = WG.hexDistance(fPos.x, fPos.y, target.x, target.y);
        if (f1 < f0) p += 15;
      }
    }
    if (target.fighter && target.awayFrom && target.awayFrom[attacker.uid]) p -= 20;
    // v0.26 重武器稳定射击：本回合尚未移动 → +steadyAim（候选落点评估：若移动了（mover 与当前不同）则不享受）
    if (attacker.steadyAim && !attacker.moved) {
      var stayedS = !mover || (mover.x === attacker.x && mover.y === attacker.y);
      if (stayedS) p += attacker.steadyAim;
    }
    if (weapon.angelBane && target.templateId === 'apex_vanguard') p += (weapon.angelBane.accuracyBonus || 20); // v0.26 圣裁对 Angel +命中
    // v0.27 相邻敌方远程惩罚（贴脸时远程打别人 −adjacentRangedPenalty；打贴身目标不扣）
    var adjPen = adjacentRangedPenaltyFor(ctx, attacker, target, weapon, tx, ty, mover);
    if (adjPen > 0) p -= adjPen;
    // v0.41：目标标记——高萌（mark 方）攻击被标记者 +markedBonus（默认 +10），持续到 markedUntilRound
    if (target && target.markedBySide === attacker.side && target.markedUntilRound != null && ctx.state && ctx.state.round <= target.markedUntilRound) {
      p += (target.markedBonus != null ? Number(target.markedBonus) : 10);
    }
    // v0.73：陆地炮车已瞄准该目标 → 天使歼击炮 +aimBonus（引擎同口径；普通武器不吃）
    if (weapon && weapon.angelKiller) { var aimB = aimAppliesTo(attacker, weapon, target); if (aimB) p += aimB; }
    // v0.44：太空/轨道射击穿过舰骸 → 命中 −40（不阻断 LOS；与引擎 _calcHitChance 同口径）
    if (spaceWreckBetween(ctx, attacker, target)) p -= 40;
    // v0.45：妖灵噪音威慑——步兵在噪音半径内命中 −15（不叠层；只步兵）
    var noisePen = noisePenaltyFor(ctx, attacker);
    if (noisePen > 0) p -= noisePen;
    // v0.61 通用抵近：目标占格最近距离 ≤ 有效抵近范围 → 命中 +bonus；
    // 显式 closeRangeAccuracy 优先，否则用引擎通用自动规则（WG.getCloseRangeAccuracy）；
    // 与引擎 _closeRangeAccuracyBonus 同口径；候选落点用 mover（攻击者）/ tx,ty（目标）
    var cra = null;
    if (typeof WG.getCloseRangeAccuracy === 'function') {
      try { cra = WG.getCloseRangeAccuracy(weapon); } catch (eCra) { cra = null; }
    } else if (weapon && weapon.closeRangeAccuracy) {
      cra = weapon.closeRangeAccuracy;
    }
    if (cra) {
      var craR = Number(cra.range), craB = Number(cra.bonus);
      if (craR > 0 && craB > 0) {
        var craAX = mover ? mover.x : attacker.x, craAY = mover ? mover.y : attacker.y;
        var craAC = unitCellsAt(attacker, craAX, craAY);
        var craTC = unitCellsAt(target, tx, ty);
        if (minDistBetweenCells(craAC, craTC) <= craR) p += craB;
      }
    }
    return Math.round(clamp(p, 5, 95));
  }

  // ================================================================ 单位价值（worth）
  // 数值在 2.5~10 之间，用于“击杀/打伤一个单位值多少分”的统一尺度。
  function computeWorth(content, side, hp, shield, orbitPower, weapons, abilities, role) {
    var v = 2.5;
    v += (hp || 0) * 0.045;
    v += (shield || 0) * 0.02;
    v += (orbitPower || 0) * 0.55;
    var bestDmg = 0, indirect = false;
    weapons = weapons || [];
    for (var i = 0; i < weapons.length; i++) {
      var wp = weapons[i];
      if ((wp.damage || 0) > bestDmg) bestDmg = wp.damage || 0;
      if (wp.indirect) indirect = true;
    }
    v += bestDmg * 0.1;
    if (indirect) v += 1.0;
    abilities = abilities || [];
    for (var j = 0; j < abilities.length; j++) {
      var ab = content.abilities && content.abilities[abilities[j]];
      if (!ab) continue;
      if (ab.effect === 'wreckPush') v += 0.5;
      else if (ab.effect === 'heal') v += 0.4;
      else if (ab.effect === 'blink') v += 0.3;
      else if (ab.effect === 'strike') v += ab.damage ? Math.min(1.2, ab.damage * 0.08) : 0.5;
      else if (ab.effect === 'orbitalLaser') v += 1.0;
      if (ab.requiresOrbitalControl) v += 1.6;
    }
    role = role || '';
    if (/指挥|统领/.test(role)) v += 1.2;
    if (/防空/.test(role)) v += 0.5;
    if (/炮兵|火炮/.test(role)) v += 0.4;
    if (side === 'apex') v += 0.4;
    return v;
  }
  function isRobotUnit(unit, content) {
    if (!unit) return false;
    var t = content && content.units && content.units[unit.templateId];
    return !!(unit.robot || (t && t.robot));
  }
  function worthOf(ctx, unit) {
    if (ctx.worth[unit.uid] != null) return ctx.worth[unit.uid];
    var v = computeWorth(ctx.content, unit.side, unit.maxHp, unit.maxShield, unit.orbitPower, unit.weapons, unit.abilities, unit.role);
    // v0.37：击沉高价舰给 VP（巡洋 3 / 航母 2 / 天谴者 1）→ 目标价值与自身保护价值都更高
    if ((unit.shipKillVP || 0) > 0) v += unit.shipKillVP * 1.5;
    // 站在据点上（尤其高 VP / 增援通道）的单位更值得优先击杀：杀掉/赶走它就能翻盘据点。
    if (unit.arenaId === ctx.arena.id) {
      for (var i = 0; i < ctx.objectives.length; i++) {
        var o = ctx.objectives[i];
        if (o.x === unit.x && o.y === unit.y) {
          if (ctx.rules && ctx.rules.objectiveRobotsCanControl === false && isRobotUnit(unit, ctx.content)) continue; // v0.58：机器人不占点，别把它当守点单位
          var bonus = 2.2 * vpOfObj(o);
          if (o.id === ctx.myRouteObj || o.id === ctx.enemyRouteObj) bonus *= 1.4;
          v += bonus;
        }
      }
    }
    ctx.worth[unit.uid] = v;
    return v;
  }

  // ================================================================ 上下文
  // arenaId 可选：多领域 AI 评估“转场到另一个战场”时，用目标战场的视角建 ctx。
  function buildCtx(state, side, w, arenaId) {
    var arena = (arenaId && state.arenas[arenaId]) ? state.arenas[arenaId] : WG.getCurrentArena(state);
    var content = state.content;
    var rules = state.rules;
    // v0.55：与引擎 _crossfireStep 同源（rules.crossfireStepPenalty；缺省 10）
    CROSSFIRE_STEP = (rules && rules.crossfireStepPenalty != null && Number(rules.crossfireStepPenalty) > 0) ? Number(rules.crossfireStepPenalty) : 10;
    var enemies = [], allies = [];
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.side === side) allies.push(u); else enemies.push(u);
    }
    var ctx = {
      state: state, side: side, enemySide: other(side, state), arena: arena,
      rules: rules, content: content, w: w,
      enemies: enemies, allies: allies, worth: {},
      objectives: [], objAllies: {}, enemyCover: {},
      myRouteObj: null, enemyRouteObj: null, hasOverwatch: false,
      wrecks: []
    };
    // v0.35：预扫舰骸格（炮塔工程师靠向舰骸；距离查询用 nearestWreckDist）
    if (arena && arena.terrain) {
      for (var wy = 0; wy < arena.height; wy++) for (var wx = 0; wx < arena.width; wx++) {
        if (arena.terrain[wy] && arena.terrain[wy][wx] === 'wreck') ctx.wrecks.push({ x: wx, y: wy });
      }
    }
    var statuses = WG.getObjectiveStatuses(state, arena.id);
    for (var oi = 0; oi < statuses.length; oi++) {
      var st = statuses[oi];
      var cnt = 0;
      for (var ai = 0; ai < allies.length; ai++) {
        if (allies[ai].mission) continue; // v0.6：临时任务单位不占据点
        if (rules.objectiveRobotsCanControl === false && isRobotUnit(allies[ai], content)) continue; // v0.58：机器人不计入占点
        var acs = unitCellsNow(allies[ai]);
        for (var aci = 0; aci < acs.length; aci++) if (acs[aci].x === st.x && acs[aci].y === st.y) { cnt++; break; }
      }
      ctx.objAllies[st.id] = cnt;
      ctx.objectives.push({ id: st.id, name: st.name, x: st.x, y: st.y, vp: st.vp, controller: st.controller });
    }
    var routes = (state.scenario && state.scenario.campaign && state.scenario.campaign.reinforceRoutes) || {};
    if (routes[side] && routes[side].arena === arena.id) ctx.myRouteObj = routes[side].objective;
    if (routes[other(side, state)] && routes[other(side, state)].arena === arena.id) ctx.enemyRouteObj = routes[other(side, state)].objective;
    // v0.61：高价值据点（≥2VP，如深空中继）若没有己方非战机单位压着，就指定一架“压点战机”；
    // 它负责占住/抢回据点（落在点上仍优先开火），其余战机先去侧后拉交叉。这样不会为了交叉把 3VP 中继整局让给高萌。
    var guardObj = null;
    for (var gi = 0; gi < statuses.length; gi++) {
      var go = statuses[gi];
      if (!go || go.destroyed || !(go.vp >= 2)) continue;
      var heldByOther = false;
      for (var gai = 0; gai < allies.length; gai++) {
        var ga = allies[gai];
        if (!ga || ga.fighter || ga.hp <= 0 || ga.boarded) continue;
        if (ga.mission) continue;
        if (rules.objectiveRobotsCanControl === false && isRobotUnit(ga, content)) continue;
        var gcs = unitCellsNow(ga);
        for (var gci = 0; gci < gcs.length; gci++) if (gcs[gci].x === go.x && gcs[gci].y === go.y) { heldByOther = true; break; }
        if (heldByOther) break;
      }
      if (heldByOther) continue;
      if (!guardObj || go.vp > guardObj.vp) guardObj = go;
    }
    ctx.fighterGuard = null;
    if (guardObj) {
      try {
        var readyFighters = WG.getReadyUnits(state, side) || [];
        var pickF = null, pickD = 999;
        // 据点已归己方：只让“此刻正压在点上的那架战机”继续守；它行动完后，当局其余战机去侧后拉交叉，
        // 不要在同一轮里又派第二架去接力守点（那是旧 AI 的浪费）。
        if (guardObj.controller === side) {
          for (var rfi2 = 0; rfi2 < readyFighters.length; rfi2++) {
            var rf2 = readyFighters[rfi2];
            if (!rf2 || !rf2.fighter || rf2.arenaId !== arena.id || rf2.hp <= 0) continue;
            if (WG.hexDistance(rf2.x, rf2.y, guardObj.x, guardObj.y) === 0) { pickF = rf2; break; }
          }
        } else {
          for (var rfi = 0; rfi < readyFighters.length; rfi++) {
            var rf = readyFighters[rfi];
            if (!rf || !rf.fighter || rf.arenaId !== arena.id || rf.hp <= 0) continue;
            var gd0 = WG.hexDistance(rf.x, rf.y, guardObj.x, guardObj.y);
            if (gd0 < pickD) { pickD = gd0; pickF = rf; }
          }
        }
        if (pickF) ctx.fighterGuard = { uid: pickF.uid, x: guardObj.x, y: guardObj.y, vp: guardObj.vp, id: guardObj.id, name: guardObj.name };
      } catch (eGuard) { ctx.fighterGuard = null; }
    }
    for (var ei = 0; ei < enemies.length; ei++) {
      var e = enemies[ei];
      ctx.enemyCover[e.uid] = effectiveCoverAt(ctx, arena, e);
      if (e.overwatch) ctx.hasOverwatch = true;
    }
    if (rules.overwatchEnabled === false) ctx.hasOverwatch = false;
    return ctx;
  }

  // ================================================================ 站位评分
  function nearestEnemyDist(ctx, unit, x, y) {
    // v0.7：单位在 (x,y) 的所有 cell 到任一敌人 cell 的最近格距。
    var myCells = unit ? unitCellsAt(unit, x, y) : [{ x: x, y: y }];
    var best = 99;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var d = minDistBetweenCells(myCells, unitCellsNow(ctx.enemies[i]));
      if (d < best) best = d;
    }
    return best;
  }

  // 理想交战距离：concord 偏向射程优势；apex 偏向贴身（近战）。
  // v0.43：有效武器射程——精神干扰（rangeDebuff）生效时 base×factor 向下取整、最低 min；未干扰原值。
  // 优先用引擎 WG.getEffectiveWeaponRange（同口径）；旧引擎回退本地镜像。
  function effectiveRangeFor(ctx, unit, weapon) {
    if (typeof WG.getEffectiveWeaponRange === 'function') {
      try { return WG.getEffectiveWeaponRange(ctx.state, unit, weapon); } catch (e) { /* fallback */ }
    }
    var base = weapon && weapon.range != null ? Number(weapon.range) : 0;
    // v0.44/v0.48 fallback：按领域射程；帝国地面单位 ×concordGroundRangeMult（四舍五入、最低1；与引擎同口径）
    if (weapon && weapon.rangeByDomain && unit && unit.domain != null && weapon.rangeByDomain[unit.domain] != null) base = Number(weapon.rangeByDomain[unit.domain]);
    if (!(base > 0)) return base;
    if (unit && unit.side === 'concord' && unit.domain === 'ground' && ctx.state && ctx.state.rules && ctx.state.rules.concordGroundRangeMult != null) {
      var cgrmF = Number(ctx.state.rules.concordGroundRangeMult);
      if (isFinite(cgrmF) && cgrmF > 0 && cgrmF !== 1) base = Math.max(1, Math.round(base * cgrmF));
    }
    if (unit && unit.rangeDebuffUntilRound != null && ctx.state.round <= unit.rangeDebuffUntilRound && unit.rangeDebuffFactor != null && unit.rangeDebuffFactor < 1) {
      var mult = Math.max(0, Number(unit.rangeDebuffFactor));
      var minR = unit.rangeDebuffMinRange != null ? Math.max(0, Math.floor(unit.rangeDebuffMinRange)) : 1;
      return Math.max(minR, Math.floor(base * mult));
    }
    return base;
  }
  function idealRangeFor(ctx, unit, w) {
    var best = 0, bestIndirect = 0, minIndirect = 0, hasMelee = false;
    var weapons = unit.weapons || [];
    for (var i = 0; i < weapons.length; i++) {
      var wp = weapons[i];
      var r = effectiveRangeFor(ctx, unit, wp);
      if (wp.indirect) {
        if (r > bestIndirect) { bestIndirect = r; minIndirect = wp.minRange || 0; }
      } else {
        if (r > best) best = r;
        if (r <= 1) hasMelee = true;
      }
    }
    var ideal;
    // v0.47：舰船不要按 Apex 的 2~3 格贴脸！炮船/缴获舰接近最大射程开火；航母留后排（不放导弹冲锋）。
    if (unit.carrier) ideal = 10;
    else if (unit.ship) {
      ideal = Math.max(5, best - 2);
      if (unit.side === 'apex' && unit.templateId === 'apex_fireboat') ideal = Math.max(ideal, 22); // 裂星 r26：先开火，不冲脸
    }
    else if (unit.side === 'apex' && hasMelee) ideal = 1;
    else if (unit.side === 'apex') ideal = Math.max(2, Math.min(3, best - 2));
    else if (unit.fighter) ideal = Math.max(2, Math.min(9, best - 1)); // v0.61：空天战机退到最大射程附近（太空 r3→2；空中 r10→9），保命并保留接近加成
    else if (bestIndirect > best) ideal = Math.max(minIndirect + 1, Math.min(6, bestIndirect - 3));
    else ideal = Math.max(2, Math.min(5, best - 1));
    ideal += (0.5 - w.aggression) * (unit.side === 'apex' ? 1.4 : 1.8);
    if (unit.templateId === 'concord_paladin') ideal = 2; // v0.57：贴到围猎光环半径 2 当通用重装，不再专职贴脸追天使
    // v0.35：炮塔工程师：有充能时靠到能放“下一轮可开火炮塔”的距离（敌人≤9 格 → 相邻格≤8 在炮塔射程内），
    // 放完（充能 0）就撤到靠后安全距离（约 14 格）；不为开火/放塔贴脸（不到近战距离）。
    if (isTurretSupport(unit)) {
      if ((unit.charge || 0) > 0) ideal = Math.max(ideal, Math.max(6, best - 2));
      else ideal = Math.max(ideal, Math.max(12, best + 4));
    }
    // v0.36：天谴者这类只警戒的对地平台（近防炮 r3）靠后站；它靠轨道轰炸/激光支援，不需要贴脸
    if (onlyOverwatchPlatform(unit)) ideal = Math.max(ideal, 7);
    // v0.54：妖灵单独设 5~6 格（射程7 + 高速 + 噪音光环；不贴陆巡近防炮/圣骑脸）
    if (unit.templateId === 'apex_wraith') ideal = 5.5;
    // v0.56：天谴者退到敌裂星炮船射程外（≥27）保命+用轨道技能；护卫舰一旦已损失>25% HP（可被跳帮）也退，
    // 避免 13/20 被天使跳帮清空。巡洋/航母仍按原理想距离作战（全舰队后撤会丢据点，r3 已证 0 胜）。
    if (unit.side === 'concord' && (unit.templateId === 'concord_harbinger' || unit.templateId === 'concord_carrier' || (unit.templateId === 'concord_frigate' && unit.hp < (unit.maxHp || 1) * 0.75))) {
      var eMaxShipR = 0;
      for (var eiR = 0; eiR < ctx.enemies.length; eiR++) {
        var eR = ctx.enemies[eiR];
        if (!eR || eR.hp <= 0) continue;
        for (var wiR = 0; wiR < (eR.weapons || []).length; wiR++) {
          var wrR = effectiveRangeFor(ctx, eR, eR.weapons[wiR]);
          if (wrR > eMaxShipR) eMaxShipR = wrR;
        }
      }
      if (eMaxShipR >= 26) ideal = Math.max(ideal, eMaxShipR + 1);
    }
    // v0.61：带抵近射击（closeRangeAccuracy）的武器（如驱逐舰重型鱼雷 r14 / 5 格 +30）——
    // 理想距离压到抵近范围附近，别站在 12 格外把 +30 浪费掉。航母/天谴/炮船/护卫无此字段，不受影响。
    var crRangeI = 0, crBonusI = 0;
    for (var cri = 0; cri < weapons.length; cri++) {
      var cw = weapons[cri];
      if (!cw || !cw.closeRangeAccuracy) continue;
      try { if (!weaponUsable(unit, cri, ctx.state)) continue; } catch (eCri) { /* ignore */ }
      var crr = Number(cw.closeRangeAccuracy.range) || 0, crb = Number(cw.closeRangeAccuracy.bonus) || 0;
      if (crr > 0 && crb > 0 && (crb > crBonusI || (crb === crBonusI && crr > crRangeI))) { crRangeI = crr; crBonusI = crb; }
    }
    if (crRangeI > 0) ideal = Math.min(ideal, crRangeI);
    // v0.61：残血天使（≤55%）不再贴脸 1 格近战，理想距离拉开先脱离；低血保命优先于继续换血。
    if (unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * 0.75) ideal = Math.max(ideal, 8);
    return Math.max(1, ideal);
  }

  var OBJ_SCALE = 18;
  // v0.5：地图变大后，占点/争点常被“打一枪/星跃”比下去；落后方更该抢点（落后 1 点 ×1.6，2 点 ×2.2 …）。
  var OBJ_BEHIND = 1.0;
  // 落后 VP 时的“抢点紧迫度”：落后越多越该去占/争点（仍会净值为负/友军误伤时不打）。
  function objUrgency(ctx) {
    var st = ctx.state;
    var my = (st.vp && st.vp[ctx.side]) || 0, en = (st.vp && st.vp[ctx.enemySide]) || 0;
    var deficit = Math.max(0, en - my);
    return 1 + OBJ_BEHIND * Math.min(deficit, 3);
  }

  function objectiveScore(ctx, unit, x, y) {
    if (unit.mission || unit.templateId === 'concord_cmd') return 0; // v0.6/v0.56：临时任务/指挥车不占据点，优先保命
    if (ctx.rules && ctx.rules.objectiveRobotsCanControl === false && isRobotUnit(unit, ctx.content)) return 0; // v0.58：机器人不能占点，别白跑
    var total = 0, w = ctx.w, objs = ctx.objectives;
    // v0.61：高萌据点 VP 落后（207:348）——非机器人单位占点/断点权重 +28%（候选4 在 cand2 1.35 / cand3 1.20 之间）。
    var objWeight = w.objective * (ctx.side === 'apex' ? 1.28 : 1);
    // 据点价值随“剩余回合”放大：越早占住，每轮滚出来的 VP 越多（与击杀同一价值尺度）。
    var maxR = (ctx.state.campaign && ctx.state.campaign.maxRounds) || 8;
    var remaining = Math.max(1, maxR - ctx.state.round + 1);
    var horizon = 0.7 + 0.45 * Math.min(remaining, 5);
    var myCells = unitCellsAt(unit, x, y);
    var curCells = unitCellsAt(unit, unit.x, unit.y);
    function cellsAtObjective(cs, ox, oy) {
      for (var ci = 0; ci < cs.length; ci++) if (cs[ci].x === ox && cs[ci].y === oy) return true;
      return false;
    }
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      // v0.5：任一 cell 在据点上即控制；否则按 footprint 最小格距（决定逼近价值）。
      var onObj = cellsAtObjective(myCells, o.x, o.y);
      var d = onObj ? 0 : cellsMinDistToHex(myCells, o.x, o.y);
      var orbitShipC = unit.ship && ctx.arena.type === 'orbit' && unit.side === 'concord';
      // v0.56：帝国轨道舰不能只在外围绕圈——深空中继（3VP/轮）在 12 格外也要有吸引力，否则永远不进场
      if (d > 12) {
        if (!orbitShipC) continue;
        var farNeed = o.controller === ctx.side ? 0.18 : (o.controller === 'contested' ? 0.9 : 1.0);
        if (o.id === 'relay' && o.controller !== ctx.side) farNeed *= 1.8;
        var vFar = OBJ_SCALE * vpOfObj(o) * farNeed * objWeight * horizon * objUrgency(ctx);
        total += vFar * (0.75 / (0.75 + 0.18 * d));
        continue;
      }
      var isMyRoute = o.id === ctx.myRouteObj;
      var isEnemyRoute = o.id === ctx.enemyRouteObj;
      var need;
      if (o.controller === ctx.side) {
        if (d === 0) {
          var selfWasThere = cellsAtObjective(curCells, o.x, o.y);
          var others = (ctx.objAllies[o.id] || 0) - (selfWasThere ? 1 : 0);
          need = others <= 0 ? 0.9 : 0.18;
          if (isMyRoute) need = others <= 0 ? 1.7 : 0.45;
        } else {
          need = 0.22;
          if (isMyRoute) need = 0.4;
        }
      } else {
        need = o.controller === 'contested' ? 0.8 : (o.controller === ctx.enemySide ? 0.7 : 1.0);
        if (isMyRoute) need *= 1.6;
        if (isEnemyRoute) need *= 1.15;
      }
      var v = OBJ_SCALE * vpOfObj(o) * need * objWeight * horizon * objUrgency(ctx);
      // v0.61：空天战机只在一个据点尚未归己方时，才以“占点”为目标（而且还要能开火，见 evalHex）；
      // 己方已经控住的点不再让战机反复停靠。这样既保留中继的 3VP，又让其余战机去侧后拉交叉。
      var fObjMul = 1;
      if (unit.fighter && ctx.enemies && ctx.enemies.length) fObjMul = (o.controller === ctx.side) ? 0.15 : 1;
      total += (d === 0 ? v : v * (0.6 / (0.6 + 0.45 * d))) * fObjMul;
    }
    return total;
  }

  // 同格/相邻扎堆惩罚（防轨道轰炸、陨星之手等范围技能一锅端）；v0.5 按 footprint 最小格距。
  function clusterPenalty(ctx, unit, x, y) {
    var sum = 0, allies = ctx.allies;
    var myCells = unitCellsAt(unit, x, y);
    var myLayer = layerOfDomain(unit.domain);
    for (var i = 0; i < allies.length; i++) {
      var a = allies[i];
      if (a.uid === unit.uid) continue;
      if (layerOfDomain(a.domain) !== myLayer) continue; // v0.7：air/ground 同格不算扎堆
      var ac = unitCellsNow(a);
      var md = 99;
      for (var ai = 0; ai < myCells.length; ai++) for (var aj = 0; aj < ac.length; aj++) {
        var dd = WG.hexDistance(myCells[ai].x, myCells[ai].y, ac[aj].x, ac[aj].y);
        if (dd < md) md = dd;
      }
      // v0.61：加强散兵线——天谴者轨道轰炸/星陨之手/鱼雷 splash 常一次覆盖 2-3 格；
      // 原来仅同格1.5/相邻0.8，高萌成群（炮船/机器人/天使）被一锅端。2 格内也轻度惩罚，拉开散兵线。
      if (md === 0) sum += 2.2;
      else if (md <= 1) sum += 1.2;
      else if (md <= 2) sum += 0.35;
    }
    // v0.70：新范围规则下，敌方一次范围（尤其6发导弹）会打一整片；散兵线惩罚提高 35%，避免己方扎堆。
  var splashMult = (ctx.rules && ctx.rules.splashDecayDefault != null) ? 1.35 : 1;
  return -sum * (0.7 + 0.5 * ctx.w.caution) * splashMult;
  }
  // v0.64：8号列车环——敌我皆伤；落点任一占格在任意环上（距 owner 锚点恰好 radius）→ 结束单位吃 8 伤。
  // 环只存 ownerUid/radius；中心按 owner 当前锚点（owner 不在则跳过）。用于 evalHex/cheapScore 避免己方踩环。
  function ringPenaltyFor(ctx, unit, x, y) {
    var rings = ctx.state && ctx.state.rings;
    if (!rings || !rings.length) return 0;
    var cells = unitCellsAt(unit, x, y);
    var total = 0;
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      if (!r) continue;
      var owner = r.ownerUid != null ? WG.getUnit(ctx.state, r.ownerUid) : null;
      var cx = owner ? owner.x : r.x, cy = owner ? owner.y : r.y;
      if (cx == null || cy == null) continue;
      var rad = Number(r.radius) || 4;
      var on = false;
      for (var ci = 0; ci < cells.length; ci++) if (WG.hexDistance(cells[ci].x, cells[ci].y, cx, cy) === rad) { on = true; break; }
      if (on) total += (Number(r.damage) || 8) * Math.max(0.5, worthOf(ctx, unit)) * 0.6;
    }
    return total;
  }

  // v0.5：目标（或其任一 cell）压在“敌方/争夺中/中立”据点上 → 优先清除（清点/夺点）；
  // 只对直接武器攻击的期望价值加 p×bonus（守点/踩点单位值得先打）。
  function objectiveHolderBonus(ctx, target) {
    var objs = ctx.objectives;
    if (!objs || !objs.length) return 0;
    if (ctx.rules && ctx.rules.objectiveRobotsCanControl === false && isRobotUnit(target, ctx.content)) return 0; // v0.58：机器人不占点
    var cells = unitCellsNow(target);
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (o.controller === ctx.side) continue;
      for (var ci = 0; ci < cells.length; ci++) {
        if (cells[ci].x === o.x && cells[ci].y === o.y) return 6 * vpOfObj(o) * (ctx.w.objective || 0.55);
      }
    }
    return 0;
  }
  // ================================================================ 攻击估值
  // 确定命中时的伤害价值（strike / splash 用）：护盾吸收 + 护甲后 HP + 击毁加成。
  function strikeDamageValue(ctx, target, amount, sign) {
    var worth = worthOf(ctx, target);
    var dmg = Math.max(0, amount || 0);
    var sh = Math.min(target.shield || 0, dmg);
    var rem = dmg - sh;
    var armor = target.armor || 0;
    var rawHp = Math.max(0, rem - armor);
    var odS = overdrawOnLethalHp(target, rawHp); // v0.71：致命→减半；可能不死
    var hpLoss = odS.hpDamage;
    var kills = odS.kills;
    return (hpLoss * worth + sh * worth * 0.3 + (kills ? worth * 1.8 : 0)) * sign;
  }
  function pairKills(weapon, target, ctx, hitChance, attacker) {
    if (target && target.boardedBy) return false; // v0.40：已跳帮舰不可再被瞄准
    var ak = angelKillerParts(weapon, target);
    if (ak) return ak.kills;
    // v0.10 多段：按期望击杀概率判断（≥0.5 视作可击杀，用于贪心预算的第二发目标跳过）
    if ((weapon.shots || 1) > 1) {
      return expectedDamage(weapon, target, hitChance != null ? hitChance / 100 : 0.6, attacker).killProb >= 0.5;
    }
    // v0.4：导弹打 deflectMissiles 目标 → 直击 0，只按 splash 判是否击毁。
    if (weapon.missile && target.deflectMissiles) {
      var sp = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
      var sh0 = Math.min(target.shield || 0, sp);
      return overdrawOnLethalHp(target, Math.max(0, sp - sh0 - (target.armor || 0))).kills;
    }
    var dmg = attackerShotDamage(weapon, attacker, target); // v0.14 步兵火力因子
    if (target.infantry) dmg = Math.min(dmg, target.infantryDamageCap != null ? target.infantryDamageCap : 12); // v0.14 步兵上限
    if (ctx && weapon.laser) dmg = Math.round(dmg * (1 - terrainLaserResist(ctx.content, ctx.arena, target.x, target.y))); // v0.8 烟幕减伤
    var sh = (weapon.ignoreShieldVsShip && target.ship) ? 0 : Math.min(target.shield || 0, dmg); // v0.14 对舰无视护盾
    return overdrawOnLethalHp(target, Math.max(0, dmg - sh - (target.armor || 0))).kills;
  }
  // v0.30：压制价值换算。每层压制让被压制者命中 −rules.suppressionPenalty（v0.29:5 → v0.30:8）；
  // 每层压制价值按 suppressionPenalty×0.22 计（5→1.1、8→1.76）；武器自身压制项 (0.5+0.3×suppression)
  // 随 suppressionPenalty/5 等比缩放（5→×1、8→×1.6），与每层收益提高保持一致。旧内容/缺省按 5 处理（兼容）。
  function suppressionPerLayerValue(rules) {
    var pen = (rules && rules.suppressionPenalty != null) ? Number(rules.suppressionPenalty) : 5;
    if (!(pen >= 0)) pen = 5;
    return pen * 0.22;
  }
  function suppressionTermScale(rules) {
    var pen = (rules && rules.suppressionPenalty != null) ? Number(rules.suppressionPenalty) : 5;
    if (!(pen > 0)) return 1;
    return pen / 5;
  }
  // 交叉额外压制层数（与引擎 _applyAttack 同口径）：round(交叉闪避惩罚/8) + rules.crossfireSuppressionBonus（仅交叉>0 时加）。
  function crossfireSuppressionLayers(rules, cfPenalty) {
    // v0.55：与引擎同源；step 来自 rules（缺省当前 CROSSFIRE_STEP=10）
    var step = (rules && rules.crossfireStepPenalty != null && Number(rules.crossfireStepPenalty) > 0) ? Number(rules.crossfireStepPenalty) : CROSSFIRE_STEP;
    var n = Math.round((cfPenalty || 0) / step);
    if (n > 0) n += Math.max(0, (rules && rules.crossfireSuppressionBonus != null) ? Number(rules.crossfireSuppressionBonus) : 0);
    return n;
  }
  // selfPos 可选：评估“假设移动到 selfPos 的攻击者”时用（用于自身是否被自己 splash 波及的判断）。
  function attackPairValueBase(ctx, attacker, weapon, target, hitChance, selfPos) {
    var w = ctx.w;
    var p = hitChance / 100;
    var suppScale = suppressionTermScale(ctx.rules);
    var suppLayerVal = suppressionPerLayerValue(ctx.rules);
    // v0.4 刀劈导弹：直击伤害 0，仅以目标格为中心 splashRadius 内全体（含目标/友军/敌军/射手）各吃 splash。
    if (weapon.missile && target.deflectMissiles) {
      // v0.70：刀劈导弹中心直击 0，但每发仍按 v2 按格范围独立结算（中心没中也算；多格主目标吃自身范围）。
      var profD = splashV2Profile(ctx, weapon);
      if (profD) {
        var areaD = splashV2Value(ctx, attacker, weapon, target, profD, selfPos);
        return areaD + p * missionTargetBonus(ctx, attacker, target) + p * v08TargetBonus(ctx, attacker, target, weapon);
      }
      var splash = isNum(weapon.splash) ? Math.max(0, weapon.splash) : 0;
      if (!(splash > 0)) return 0;
      var sr = weapon.splashRadius != null ? weapon.splashRadius : 1;
      var sum = 0;
      var list = ctx.arena.units;
      // v0.5：溅射中心 = 目标锚点；命中按“溅射中心→单位任意 cell 的最小格距”（引擎 _applyMissileDeflection 同口径）。
      for (var i = 0; i < list.length; i++) {
        var u = list[i];
        if (u.uid === attacker.uid) continue;
        if (unitMinDistToHex(u, target.x, target.y) > sr) continue;
        sum += strikeDamageValue(ctx, u, splash, u.side === attacker.side ? -1.6 : 1);
      }
      var ax = selfPos ? selfPos.x : attacker.x, ay = selfPos ? selfPos.y : attacker.y;
      if (cellsMinDistToHex(unitCellsAt(attacker, ax, ay), target.x, target.y) <= sr) {
        sum += strikeDamageValue(ctx, attacker, splash, -1.6);
      }
      return p * sum + p * missionTargetBonus(ctx, attacker, target) + p * v08TargetBonus(ctx, attacker, target, weapon) + killBonusValue(ctx, attacker, target, p * 0.5);
    }
    // v0.8 天使歼击炮：护盾过载/透支保命后的实际结果（含是否击毁）
    var ak = angelKillerParts(weapon, target);
    if (ak) {
      var wak = worthOf(ctx, target);
      var vAk = p * ak.hpDamage * wak + p * ak.shieldDamage * wak * 0.3;
      if (ak.kills) vAk += p * wak * (1.6 + 1.6 * w.focus);
      if (ak.overdraw && !ak.kills) vAk += p * wak * 0.45; // 透支：下次 AP−2 + 闪避减半
      vAk += p * (0.5 + 0.3 * (weapon.suppression || 0)) * suppScale; // v0.30：随 suppressionPenalty/5 缩放
      vAk += p * missionTargetBonus(ctx, attacker, target) + p * v08TargetBonus(ctx, attacker, target, weapon);
      vAk += killBonusValue(ctx, attacker, target, ak.kills ? p : 0);
      return vAk;
    }
    // v0.10 多段（速射）：逐段命中/盾/甲期望
    if ((weapon.shots || 1) > 1) {
      var exM = expectedDamage(weapon, target, p, attacker);
      var worthM = worthOf(ctx, target);
      var valM = exM.hpDamage * worthM + exM.shieldDamage * worthM * 0.3 + exM.killProb * worthM * (1.6 + 1.6 * w.focus);
      valM += p * (0.5 + 0.3 * (weapon.suppression || 0)) * suppScale; // v0.30：随 suppressionPenalty/5 缩放
      var cfPM = crossfirePenaltyFor(target, attacker.x, attacker.y, target.x, target.y);
      var cfLM = crossfireSuppressionLayers(ctx.rules, cfPM); // v0.30：round(cfPM/8) + crossfireSuppressionBonus（+2/+3/+4）
      if (cfLM > 0 && ctx.rules.crossfireSuppression !== false) valM += p * Math.min(cfLM, Math.max(0, 5 - (target.suppression || 0))) * suppLayerVal;
      valM += p * missionTargetBonus(ctx, attacker, target) + p * v08TargetBonus(ctx, attacker, target, weapon);
      valM += killBonusValue(ctx, attacker, target, exM.killProb);
      // v0.70：多发导弹/范围武器——每发一套独立范围（6发=6套；每单位各自命中率；按格叠加；含主目标）。
      var profM = splashV2Profile(ctx, weapon);
      if (profM) valM += splashV2Value(ctx, attacker, weapon, target, profM, selfPos);
      return valM;
    }
    var worth = worthOf(ctx, target);
    var dmg = attackerShotDamage(weapon, attacker, target); // v0.14 步兵火力因子
    if (target.infantry) dmg = Math.min(dmg, target.infantryDamageCap != null ? target.infantryDamageCap : 12); // v0.14 步兵单次上限
    if (weapon.laser) dmg = Math.round(dmg * (1 - terrainLaserResist(ctx.content, ctx.arena, target.x, target.y))); // v0.8 烟幕 −75%
    var sh = (weapon.ignoreShieldVsShip && target.ship) ? 0 : Math.min(target.shield || 0, dmg); // v0.14 对舰无视护盾
    var rem = dmg - sh;
    var armor = target.armor || 0;
    var rawHpLoss = Math.max(0, rem - armor);
    var odD = overdrawOnLethalHp(target, rawHpLoss); // v0.71：普通致命→减半，可能不杀；不再高估击杀
    var hpLoss = odD.hpDamage;
    var kills = odD.kills;
    var val = p * hpLoss * worth + p * sh * worth * 0.3;
    // v0.45：被毁会 spawn（妖灵→铁壁）时，击杀价值扣掉新单位价值，不把妖灵当一次性
    var killW = worth;
    if (target.spawnOnDeath) killW = Math.max(0, worth - spawnWorthOf(ctx, target) * 0.8);
    if (kills) val += p * killW * (1.6 + 1.6 * w.focus);
    val += p * (0.5 + 0.3 * (weapon.suppression || 0)) * suppScale; // v0.30：随 suppressionPenalty/5 缩放
    // v0.45/v0.70：普通 splash。v2 走按格独立范围（不要求中心命中；每单位自己命中率；主目标也吃自身占格）；
    // 旧规则（没有 rules.splashDecayDefault / weaponSplashProfile v2）才保留旧 infantrySplashValue。
    var profS = splashV2Profile(ctx, weapon);
    if (profS) {
      var areaS = splashV2Value(ctx, attacker, weapon, target, profS, selfPos);
      if (areaS) val += areaS;
    } else {
      var spInfVal = infantrySplashValue(ctx, attacker, weapon, target, p, selfPos);
      if (spInfVal) val += spInfVal;
    }
    if (target.hp < target.maxHp) val *= (1 + 0.12 * w.focus);
    // v0.30 交叉压制：命中会给目标额外压制层（旧 +1/+2/+3；v0.30 起 round(交叉/8)+crossfireSuppressionBonus = +2/+3/+4，不受抗性抵减）；
    // 每层价值按 suppressionPenalty×0.22（5→1.1、8→1.76）计，与引擎 _applyAttack 的 cfSupp 同口径。
    var cfP = crossfirePenaltyFor(target, attacker.x, attacker.y, target.x, target.y);
    var cfL = crossfireSuppressionLayers(ctx.rules, cfP);
    if (cfL > 0 && ctx.rules.crossfireSuppression !== false) val += p * Math.min(cfL, Math.max(0, 5 - (target.suppression || 0))) * suppLayerVal;
    val += p * missionTargetBonus(ctx, attacker, target) + p * v08TargetBonus(ctx, attacker, target, weapon);
    val += killBonusValue(ctx, attacker, target, kills ? p : 0); // v0.10 战果 VP/CP
    return val;
  }
  // v0.38：recoil 武器开火后的退位 + 威胁下降估值（与引擎 _applyRecoil 同口径：最多 recoil 步，每步选离目标更远的合法相邻格）。方向/步数与引擎一致（贪心远离目标）；无威胁时只给很小机动值。
  function recoilGainValue(ctx, attacker, target, weapon, selfPos, hitChance) {
    var rc = (weapon && isNum(weapon.recoil)) ? Math.max(0, Math.floor(weapon.recoil)) : 0;
    if (!(rc > 0)) return 0;
    var arena = ctx.arena;
    if (!arena || !target) return 0;
    var sx = selfPos ? selfPos.x : attacker.x, sy = selfPos ? selfPos.y : attacker.y;
    var occ = hasFootprintSupport(attacker) ? buildOccupancy(arena, attacker.uid) : null;
    var x = sx, y = sy;
    for (var s = 0; s < rc; s++) {
      var curD = WG.hexDistance(x, y, target.x, target.y);
      var best = null, bestD = curD;
      for (var d = 0; d < 6; d++) {
        var nb = WG.neighbor(x, y, d);
        if (!WG.inBounds(arena, nb.x, nb.y)) continue;
        var dist = WG.hexDistance(nb.x, nb.y, target.x, target.y);
        if (dist <= bestD) continue; // 必须离目标更远
        if (!canPlaceAt(ctx, arena, nb.x, nb.y, attacker, occ)) continue;
        best = nb; bestD = dist;
      }
      if (!best) break;
      x = best.x; y = best.y;
    }
    if (x === sx && y === sy) return 0;
    var selfProbe = selfPos ? Object.assign({}, attacker, { x: sx, y: sy }) : attacker;
    var probe = Object.assign({}, attacker, { x: x, y: y });
    var before = 0, after = 0;
    try { before = incomingDamageValue(ctx, attacker, selfProbe); after = incomingDamageValue(ctx, attacker, probe); } catch (e) { before = 0; after = 0; }
    var gain = Math.max(0, before - after);
    // v0.38 压制减伤：目标本轮剩余命中 −suppression×suppressionPenalty；灵能冲击 4 层=32%，对其下轮威胁打折。
    var sup = Math.max(0, weapon.suppression || 0);
    var supPen = (ctx.rules && ctx.rules.suppressionPenalty != null) ? Number(ctx.rules.suppressionPenalty) : 5;
    // 高压制（如灵能冲击 4 层=32%）按“对下轮威胁的压制收益”计：灵能冲击=5伤+压制4+后坐力4 的逃离组合
    var supRelief = Math.min(1.0, sup * supPen / 100) * before * 2.0;
    // 目标“解决不掉”且贴身/近距、自己受威胁 → 脱离价值（不鼓励对可击杀目标放弃输出）
    var disengage = 0;
    if (supRelief > 0 || gain > 0.5) {
      var hitP = (hitChance != null) ? Math.max(0, Math.min(1, hitChance / 100)) : 0.6;
      var killP = 0;
      try { killP = expectedDamage(weapon, target, hitP, attacker).killProb; } catch (e) { killP = 0; }
      if (killP < 0.5 && before > 1) {
        var d0 = minDistBetweenCells(unitCellsAt(attacker, sx, sy), unitCellsNow(target));
        if (d0 <= 2) disengage = Math.min(14, before * 0.25 + rc * 1.5);
      }
    }
    // 退开/拉距离本身给 minor 机动值；无意义连放也不至于为 0
    return gain * 1.2 + supRelief + disengage + (gain > 0.5 ? 0.5 : 0.25);
  }
  function debugRecoil(state, uid, targetUid, wi) {
    var u = WG.getUnit(state, uid), t = WG.getUnit(state, targetUid);
    if (!u || !t) return null;
    var wp = u.weapons[wi]; if (!wp || !(wp.recoil > 0)) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    var rc = Math.min(6, Math.max(0, Math.floor(wp.recoil)));
    var arena = ctx.arena, occ = hasFootprintSupport(u) ? buildOccupancy(arena, u.uid) : null;
    var x = u.x, y = u.y;
    for (var s = 0; s < rc; s++) {
      var curD = WG.hexDistance(x, y, t.x, t.y), best = null, bestD = curD;
      for (var d = 0; d < 6; d++) {
        var nb = WG.neighbor(x, y, d); if (!WG.inBounds(arena, nb.x, nb.y)) continue;
        var dist = WG.hexDistance(nb.x, nb.y, t.x, t.y); if (dist <= bestD) continue;
        if (!canPlaceAt(ctx, arena, nb.x, nb.y, u, occ)) continue;
        best = nb; bestD = dist;
      }
      if (!best) break; x = best.x; y = best.y;
    }
    var probe = Object.assign({}, u, { x: x, y: y });
    var before = incomingDamageValue(ctx, u, u), after = incomingDamageValue(ctx, u, probe);
    var covD = effectiveCoverAt(ctx, ctx.arena, t);
    var hitD = estimateHit(ctx, u, t, wp, t.x, t.y, covD, false, 0, null, crossfirePenaltyFor(t, u.x, u.y, t.x, t.y));
    return { from: { x: u.x, y: u.y }, to: { x: x, y: y }, moved: x !== u.x || y !== u.y, threatBefore: before, threatAfter: after, gain: recoilGainValue(ctx, u, t, wp, null, hitD >= 0 ? hitD : 60) };
  }

  // v0.39：纠缠（机器人近战）价值——命中后目标被缠；若目标主动远离，机器人用远程武器做一次 +20 命中反应射击。
  // 价值 = 反应射击期望（按 80% 概算，含击毁）× 目标可能远离的概率 0.5 + 少量控制价值；已被该机器人缠住不重复计。
  function entangleBonusValue(ctx, attacker, target, weapon) {
    if (!(weapon && weapon.entangle) || !attacker || !target) return 0;
    if (target.side === attacker.side) return 0;
    if (target.entangledBy && target.entangledBy.indexOf(attacker.uid) >= 0) return 0;
    var best = 0, worthT = worthOf(ctx, target);
    for (var wi = 0; wi < (attacker.weapons || []).length; wi++) {
      var rw = attacker.weapons[wi];
      if (rw.entangle) continue;
      if (weaponIsMelee(rw) || (rw.range || 1) <= 1) continue;
      if (!weaponUsable(attacker, wi, ctx.state)) continue;
      if (!weaponDomainOk(ctx, attacker, rw, target)) continue;
      var ex = expectedDamage(rw, target, 0.8, attacker);
      var v = ex.hpDamage * worthT + ex.shieldDamage * worthT * 0.3 + (ex.killProb > 0 ? ex.killProb * worthT * 1.6 : 0);
      if (v > best) best = v;
    }
    return best * 0.5 + 0.12 * worthT;
  }
  // v0.12 同格缠斗估值（帝国侧惩罚）：
  //  - 同格步兵攻击同格合成人：25% 自伤（打自己；目标只吃 75% 期望，攻击者吃总伤×0.5）
  //  - 其他帝国单位从格外远程攻击同格合成人：命中后 40% 转打同格帝国步兵（误伤友军）
  function attackPairValue(ctx, attacker, weapon, target, hitChance, selfPos) {
    if (target && target.boardedBy) return 0; // v0.40：跳帮中的舰不再吃其他火力/不再作为攻击目标
    // v0.14 广域护盾：范围外远程直接攻击 → 全额吸收（不掷命中/不计规避护甲/不溢出）；价值按护盾吸收计（低）。
    var axW = selfPos ? selfPos.x : attacker.x, ayW = selfPos ? selfPos.y : attacker.y;
    var wideW = wideShieldFor(ctx, attacker, target, weapon, axW, ayW, target.x, target.y);
    if (wideW) {
      var rawW = Math.max(0, Math.round((isNum(weapon.damage) ? weapon.damage : 0) * Math.max(1, Math.floor(weapon.shots || 1))));
      // v0.42：共享池=lc.shield；吸收量按池计（旧独立=wideShield）；命中仍整次全吞、不溢出（AI 价值按实际削盾）
      var absW = Math.min(wideShieldPool(wideW.lc), rawW);
      var valW = absW * worthOf(ctx, target) * 0.3;
      // v0.46：直攻被共享盾全吞时，带 splash 的攻击仍结算范围：盾额外吃（预览已扣直攻部分）、单位照常吃范围
      if (wideW.lc.wideShieldShared && weapon.splash > 0 && target.domain === 'ground') {
        valW += wideSplashShieldValue(ctx, attacker, weapon, target, 100);
        var profW = splashV2Profile(ctx, weapon);
        if (profW) valW += splashV2Value(ctx, attacker, weapon, target, profW, selfPos); // v0.70：v2 按格范围（每发独立；每单位自己命中率）
        else valW += splashUnitsValue(ctx, attacker, weapon, target, 1, true, selfPos);
      }
      return valW;
    }
    var val = attackPairValueBase(ctx, attacker, weapon, target, hitChance, selfPos);
    if (!(val > 0)) return val;
    // v0.38：后坐力武器的“打了就退”价值（灵能冲击/裂星重雷；退位与威胁镜像见 recoilGainValue）
    var rcGain = recoilGainValue(ctx, attacker, target, weapon, selfPos, hitChance);
    if (rcGain > 0) val += rcGain;
    // v0.39：纠缠命中后的控制/反应射击价值（机器人近战“伤害聊胜于无”但能缠住）
    var enGain = entangleBonusValue(ctx, attacker, target, weapon);
    if (enGain > 0) val += enGain;
    // v0.42：武器 splash 额外削共享广域护盾（引擎预览；敌方盾正、己方盾负；全吞时 [] 不重复）
    var waGain = wideSplashShieldValue(ctx, attacker, weapon, target, hitChance);
    if (waGain) val += waGain;
    if (target.infiltrator && attacker.side !== target.side) {
      var inf = coLocatedInfantryOf(ctx, target);
      if (inf && inf.side === attacker.side) {
        if (attacker.uid === inf.uid) {
          var total = (isNum(weapon.damage) ? weapon.damage : 0) * Math.max(1, Math.floor(weapon.shots || 1));
          var sf = Math.max(1, Math.round(total * 0.5));
          val = val * 0.75 - 0.25 * strikeDamageValue(ctx, attacker, sf, 1);
        } else if ((weapon.range || 1) > 1) {
          var p = Math.max(0, Math.min(1, hitChance / 100));
          var exInf = expectedDamage(weapon, inf, p, attacker);
          var infLoss = (exInf.hpDamage + exInf.shieldDamage * 0.3) * worthOf(ctx, inf);
          if (exInf.killProb > 0) infLoss += exInf.killProb * worthOf(ctx, inf) * 1.6;
          val = val * 0.6 - 0.4 * infLoss * 1.2;
        }
      }
    }
    return val;
  }
  // v0.27：一次攻击的实际行动点（引擎 WG.getAttackCost 优先；旧引擎回退本地同口径）。
  // 只有 weapon.melee===true 享“移动后下一次近战 −1”；afterMove 字段仅诊断用。
  function attackCostOf(state, unit, wi) {
    if (typeof WG.getAttackCost === 'function') {
      try {
        var ac = WG.getAttackCost(state, unit.uid, wi);
        if (ac && ac.ok) return ac;
      } catch (e) { /* fallback */ }
    }
    var wp = (unit && unit.weapons || [])[wi] || {};
    var base = (wp.apCost != null && isNum(wp.apCost)) ? Math.max(0, Math.floor(wp.apCost)) : 1;
    var melee = wp.melee === true;
    var avail = Math.max(0, Math.floor(unit.nextMeleeDiscount || 0));
    var discount = (melee && avail > 0) ? Math.min(base, avail) : 0;
    var cost = Math.max(0, base - discount);
    return { ok: true, cost: cost, baseCost: base, discount: discount, melee: melee, afterMove: avail > 0, affordable: unit.ap >= cost };
  }
  // pairs 上携带的当前可享近战折扣（0 或 rules.meleeMoveDiscount）；用于 sumPairs 起始折扣。
  function pairsDiscount(pairs) {
    var d = 0;
    for (var i = 0; i < pairs.length; i++) if (pairs[i] && pairs[i].discount > d) d = pairs[i].discount;
    return d;
  }
  // 假设落点的可用折扣：移动过去 → 规则值；停在原地 → 单位当前 nextMeleeDiscount（旧内容为 0）。
  function meleeDiscountAvail(ctx, unit, moved) {
    var rule = meleeMoveDiscountRule((ctx && (ctx.rules || (ctx.state && ctx.state.rules))) || null);
    if (moved) return rule;
    return Math.min(rule, Math.max(0, Math.floor((unit && unit.nextMeleeDiscount) || 0)));
  }
  function sortPairs(pairs) {
    return pairs.slice().sort(function (a, b) {
      if (b.value !== a.value) return b.value - a.value;
      if (a.wi !== b.wi) return a.wi - b.wi;
      return a.targetUid < b.targetUid ? -1 : (a.targetUid > b.targetUid ? 1 : 0);
    });
  }
  // 在 apBudget 内贪心取最高价值的 (武器,目标) 组合：每武器一次、同一目标被击毁后不再计。
  // v0.27：动态行动点——pairs 带 baseCost（武器基础 AP）与 melee（weapon.melee===true）。
  // discountStart>0 表示“下一次行动”可享近战折扣：按价值顺序取第一击，若它是近战则 −discount；
  // 第一击无论是否近战都会消耗掉折扣（先打远程/干别的 → 折扣失效）；后续近战按基础 2AP 计。
  function sumPairs(pairs, apBudget, discountStart) {
    if (!pairs.length) return 0;
    if (apBudget < 0) apBudget = 0;
    var sorted = sortPairs(pairs);
    var usedW = {}, dead = {}, total = 0, spent = 0;
    var discount = (discountStart != null && discountStart > 0) ? Math.floor(discountStart) : 0;
    for (var i = 0; i < sorted.length; i++) {
      var p = sorted[i];
      if ((usedW[p.wi] && !p.unlimited) || dead[p.targetUid]) continue;
      var base = (p.baseCost != null) ? p.baseCost : ((p.apCost != null) ? p.apCost : 1);
      var disc = (p.melee && discount > 0) ? Math.min(base, discount) : 0;
      var cost = base - disc;
      if (spent + cost > apBudget) continue;
      total += p.value;
      spent += cost;
      discount = 0; // 这一击就是“下一次行动”，折扣用完即失效
      if (!p.unlimited) usedW[p.wi] = true;
      if (p.kill) dead[p.targetUid] = true;
      if (apBudget > 0 && spent >= apBudget) break;
    }
    return total;
  }
  // v0.36：普通范围攻击（非刀劈导弹；AI 未完整建模普通 splash）若会把自己炸死，则不选这次攻击。
  // 背景：星火术等普通 splash 会伤到射手自己；最后一个单位自爆会让激活结束后的局面“当前方无 ready”——至少避免自杀式攻击。
  function selfSplashLethal(unit, wp, target, hitChance, ctx) {
    if (!wp || !target) return false;
    // v0.70：按格独立范围后再判断自爆——自己的占格压到溅射格时，用自身命中率×每格伤害×发数估期望致死。
    var profSelf = splashV2Profile(ctx, wp);
    if (profSelf) {
      var valsS = profSelf.values || [];
      var radS = Math.max(0, Math.min(valsS.length, Number(profSelf.radius) || valsS.length));
      var cellsS = unitCellsAt(unit, unit.x, unit.y), cellDmgS = 0;
      for (var si = 0; si < cellsS.length; si++) {
        var rs = WG.hexDistance(cellsS[si].x, cellsS[si].y, target.x, target.y);
        if (rs >= 1 && rs <= radS) cellDmgS += Math.max(0, Number(valsS[rs - 1]) || 0);
      }
      if (!(cellDmgS > 0)) return false;
      if (unit.infantry && wp.bonusVsInfantry > 0) cellDmgS = Math.max(1, Math.round(cellDmgS * wp.bonusVsInfantry));
      var coverS = (unit.domain === 'ground' && !isDescendingNow(ctx, unit)) ? coverAt(ctx, ctx.arena, unit.x, unit.y) : 0;
      var chS = estimateHit(ctx, unit, unit, wp, unit.x, unit.y, coverS, blocksLaserAt(ctx, ctx.arena, unit.x, unit.y), 0, null, 0);
      if (chS < 0) return false;
      var shotsS = Math.max(1, Math.floor(wp.shots || 1));
      var pS = Math.max(0, Math.min(1, chS / 100));
      var expS = pS * cellDmgS * shotsS;
      if (unit.overdrawOnLethal === true && expS >= (unit.hp || 0)) expS = Math.round(expS / 2); // raw/2
      return expS >= (unit.hp || 0);
    }
    if (wp.missile && target.deflectMissiles) return false; // 刀劈导弹另有估值
    var sp = isNum(wp.splash) ? Math.max(0, wp.splash) : 0;
    if (!(sp > 0) || !(hitChance > 0)) return false;
    var sr = wp.splashRadius != null ? wp.splashRadius : 1;
    var cells = unitCellsAt(unit, unit.x, unit.y);
    var overlap = 0;
    for (var i = 0; i < cells.length; i++) if (WG.hexDistance(cells[i].x, cells[i].y, target.x, target.y) <= sr) overlap++;
    if (!overlap) return false;
    var bonus = (ctx.rules && ctx.rules.splashOverlapBonus != null) ? Number(ctx.rules.splashOverlapBonus) : 0;
    var dmg = Math.round(sp * (1 + Math.max(0, overlap - 1) * bonus));
    var sh = Math.min(unit.shield || 0, dmg);
    var hpDmg = Math.max(0, dmg - sh - (unit.armor || 0));
    if (unit.overdrawOnLethal === true && hpDmg >= (unit.hp || 0)) hpDmg = Math.round(hpDmg / 2); // raw/2
    return hpDmg >= (unit.hp || 0);
  }
  // 当前站位下、引擎认可的合法攻击（含命中率/射界/视线与动态 AP 折扣）。
  function actualAttackPairs(state, ctx, unit) {
    var out = [];
    for (var wi = 0; wi < unit.weapons.length; wi++) {
      if (!weaponUsable(unit, wi, state)) continue;
      var wp = unit.weapons[wi];
      if (wp.overwatchOnly) continue; // v0.36：只能警戒射击，不能主动攻击（引擎 getAttackTargets 也为空）
      var baseCost = (wp.apCost != null && isNum(wp.apCost)) ? Math.max(0, Math.floor(wp.apCost)) : 1;
      var melee = weaponMeleeFlag(wp);
      var ac = attackCostOf(state, unit, wi);
      if (!ac || !ac.ok || !ac.affordable) continue;
      var firstCost = ac.cost;
      // v0.38：AP0 + 近战折扣的 0AP 攻击在引擎里不会出现（移动耗尽 AP 即结束激活）；不列入当前可选攻击
      if ((unit.ap || 0) <= 0 && firstCost <= 0 && baseCost > 0) continue;
      var ts = WG.getAttackTargets(state, unit.uid, wi);
      if (!ts.length) continue;
      var reps;
      if (wp.unlimited) {
        // 折扣只作用第一击；后续按基础成本。可打次数 = 1 + floor((ap − 首击成本) / 基础成本)
        reps = 1 + (baseCost > 0 ? Math.floor(Math.max(0, unit.ap - firstCost) / baseCost) : 3);
        reps = Math.max(1, Math.min(4, reps));
      } else reps = 1;
      for (var j = 0; j < ts.length; j++) {
        var t = ts[j];
        var target = WG.getUnit(state, t.targetUid);
        if (!target) continue;
        if (target.boardedBy) continue; // v0.40：跳帮舰不可再被瞄准（引擎已排除；AI 双保险）
        if (selfSplashLethal(unit, wp, target, t.hitChance, ctx)) continue; // v0.36：不自爆
        var pv = attackPairValue(ctx, unit, wp, target, t.hitChance);
        for (var rp = 0; rp < reps; rp++) {
          out.push({
            wi: wi, targetUid: target.uid,
            value: pv * (rp ? Math.pow(0.85, rp) : 1),
            apCost: rp === 0 ? firstCost : baseCost,
            baseCost: baseCost, melee: melee, discount: ac.discount || 0,
            kill: rp === 0 ? pairKills(wp, target, ctx, t.hitChance, unit) : false, hitChance: t.hitChance, unlimited: !!wp.unlimited
          });
        }
      }
    }
    // v0.61：战机为后续大枪拉交叉的收益是“每个目标一次”，加到该目标价值最高的那一发上，避免双武器重复计。
    if (unit.fighter && out.length) {
      var bestByT = {};
      for (var fi = 0; fi < out.length; fi++) {
        var fp = out[fi];
        if (!bestByT[fp.targetUid] || fp.value > bestByT[fp.targetUid].value) bestByT[fp.targetUid] = fp;
      }
      for (var ft in bestByT) {
        if (!Object.prototype.hasOwnProperty.call(bestByT, ft)) continue;
        var ftg = WG.getUnit(state, bestByT[ft].targetUid);
        if (!ftg) continue;
        var fsyn = fighterCrossfireSynergy(ctx, unit, ftg, null);
        if (fsyn > 0) bestByT[ft].value += fsyn;
      }
    }
    return out;
  }

  // ================================================================ 落点估值
  // 一次敌人遍历同时算：被威胁程度（threat）、从该点可打出的攻击估值（offense）。
  // base = 据点 + 理想距离 + 掩体 + 扎堆惩罚 - 威胁惩罚。
  // neutral=true：忽略威胁与掩体差异（仅比较“这个形态能打到谁/能占哪”——多领域换形态用，
  // 避免 AI 仅因为空中高度免疫就切形态，保持克制；见 docs/多域机制设计.md）。
  // v0.27：discountOverride 可选——指定“下一次行动”可享的近战折扣（0 或规则值）。
  // 缺省：候选落点 (x,y) 与当前位置不同 → 视为移动过去，折扣刷新；原地 → 用单位当前 nextMeleeDiscount。
  // 转向/跃迁/技能等“非移动行动”在调用处显式传 0（它们会消耗掉移动折扣）。
  function evalHex(ctx, unit, x, y, facing, apAfter, needBase, neutral, turnPenalty, discountOverride) {
    var rules = ctx.rules, arena = ctx.arena, w = ctx.w;
    if (turnPenalty == null) turnPenalty = unit.turnPenalty || 0; // v0.8 转向惩罚（到本次激活结束）
    var discountAvail = (discountOverride != null) ? Math.max(0, Math.floor(discountOverride)) : meleeDiscountAvail(ctx, unit, (x !== unit.x || y !== unit.y));
    var isGround = unit.domain === 'ground';
    var nearest = 99, threat = 0, pairs = [];
    var enemies = ctx.enemies;
    var myWeapons = unit.weapons || [];
    var orbitAngel = orbitAngelPreserve(ctx, unit);
    var orbitAngelRatio = orbitAngel ? orbitAngelHpRatio(unit) : 1;
    var selfCover = 0;
    // v0.4 下降：本轮从 space 降下的单位取不到地面掩体；敌方 antiAir 可把地面上的它当空中目标打。
    var selfDescending = isDescendingNow(ctx, unit);
    if (needBase && isGround && !selfDescending) selfCover = coverAt(ctx, arena, x, y);
    var selfBlocksLaser = needBase ? blocksLaserAt(ctx, arena, x, y) : false;
    var myCells = unitCellsAt(unit, x, y); // v0.7：假设落点的全部 cell（边缘距离/最近格）
    var spaceSelf = spaceBlockingActive(ctx) ? spacePosProbe(unit, x, y) : null; // v0.72：候选落点 probe（多格大船带 footprint）
    var myCoInfs = (unit.infiltrator && unit.domain === 'ground') ? coLocatedInfantryList(ctx, unit.side, myCells) : []; // v0.12 同格敌步兵
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      var eCells = unitCellsNow(e);
      var d = minDistBetweenCells(myCells, eCells); // v0.7：边缘距离（不是锚点距）
      if (needBase && d < nearest) nearest = d;
      var myNearCell = nearestCellToHex(myCells, e.x, e.y); // 敌方锚点→我方最近格（arc 判定的目标格）
      var eNearCell = nearestCellToHex(eCells, x, y); // 我方锚点→敌方最近格（我方 arc 判定的目标格）
      var los = null;
      var losNeed = rules.losEnabled !== false && unit.domain === 'ground' && e.domain === 'ground';
      var eBlocksLaser = -1;
      if (needBase && !neutral) {
        if (spaceBlocked(ctx, e, spaceSelf)) continue; // v0.72：敌人→候选落点被舰船/舰骸挡住 → 该敌火不计威胁
        for (var ei = 0; ei < e.weapons.length; ei++) {
          var ew = e.weapons[ei];
          if (!weaponUsable(e, ei, ctx.state)) continue; // 弹药打光/冷却中/已用 → 不再构成威胁
          if (d < (ew.minRange || 0) || d > effectiveRangeFor(ctx, e, ew)) continue; // v0.43 有效射程（精神干扰）
          if (!weaponDomainOk(ctx, e, ew, unit)) continue;
          var eMelee = weaponIsMelee(ew); // v0.7：近战忽略 arc/LOS
          if (rules.facingArcs && !ew.indirect && !eMelee && !WG.arcContains(e.facing, e.arc, e.x, e.y, myNearCell.x, myNearCell.y)) continue;
          if (losNeed && !ew.indirect && !eMelee && !antiAirVsDescending(ctx, ew, unit)) {
            if (los === null) los = losClear(ctx, arena, x, y, e.x, e.y);
            if (!los) continue;
          }
          var hitE = estimateHit(ctx, e, unit, ew, x, y, selfCover, selfBlocksLaser, 0, null, crossfirePenaltyFor(unit, e.x, e.y, x, y));
          if (hitE < 0) continue;
          // v0.26：每次移动 awayFrom 按 from→new 重算（from=当前位置）；候选评估先撤销当前 awayFrom 的 −20 再按候选算
          if (unit.fighter) {
            var baseHitF = hitE + ((unit.awayFrom && unit.awayFrom[e.uid]) ? 20 : 0);
            var fOld = WG.hexDistance(unit.x, unit.y, e.x, e.y);
            var fNew = WG.hexDistance(x, y, e.x, e.y);
            if (fNew > fOld) baseHitF -= 20;
            hitE = Math.max(5, Math.min(95, Math.round(baseHitF)));
          }
          // v0.4 刀劈/ v0.8 天使歼击炮：按实际伤害结果（过载/透支）估威胁；烟幕激光减伤也算进落点威胁
          var exE = expectedDamage(ew, unit, hitE / 100, e); // v0.10 多段期望 + v0.14 步兵火力因子
          var thrMul = ew.laser ? (1 - terrainLaserResist(ctx.content, arena, x, y)) : 1;
          var coF = 1; // v0.12 同格缠斗：同格步兵 25% 自伤；其他远程 40% 误伤/误中同格步兵
          if (myCoInfs.length) {
            var isSelfInf = false;
            for (var cci = 0; cci < myCoInfs.length; cci++) if (myCoInfs[cci].uid === e.uid) { isSelfInf = true; break; }
            if (isSelfInf) coF = 0.75;
            else if ((ew.range || 1) > 1) coF = 0.6;
          }
          threat += (exE.hpDamage + exE.shieldDamage * 0.4) * 0.4 * thrMul * coF;
        }
      }
      if (apAfter >= 0 && !e.boardedBy) { // v0.13：apAfter=0 仍可打 apCost0 武器（舰船）；v0.40 跳帮中的舰不可再被瞄准
        if (spaceBlocked(ctx, spaceSelf, e)) continue; // v0.72：候选落点→敌人被挡住 → 不把该目标算进攻收益
        for (var wi = 0; wi < myWeapons.length; wi++) {
          if (!weaponUsable(unit, wi, ctx.state)) continue;
          var wp = myWeapons[wi];
          var baseCost = (wp.apCost != null && isNum(wp.apCost)) ? Math.max(0, Math.floor(wp.apCost)) : 1;
          var meleeW = weaponMeleeFlag(wp);
          // v0.27：移动后的第一击若为近战可享折扣；非近战不享。
          var firstCost = baseCost - ((meleeW && discountAvail > 0) ? Math.min(baseCost, discountAvail) : 0);
          if (firstCost > apAfter) continue;
          // v0.38：AP1 单位移动把 AP 用光时引擎会结束激活（不会再给 0AP 折扣近战）；预测不要把“移动后 0AP 近战”算进去。
          // 注意：高 AP 单位（如天使）候选评估里 apAfter 只是预算参数，0AP 借过一下仍应估值（v0.32 旧期望）。
          if (apAfter <= 0 && firstCost <= 0 && baseCost > 0 && (unit.ap || 0) <= 1) continue;
          if (!weaponDomainOk(ctx, unit, wp, e)) continue;
          if (d < (wp.minRange || 0) || d > effectiveRangeFor(ctx, unit, wp)) continue; // v0.43 有效射程
          var meleeArc = weaponIsMelee(wp); // v0.7：近战/range<=1 忽略 arc 与 LOS
          if (rules.facingArcs && !wp.indirect && !meleeArc && !WG.arcContains(facing, unit.arc, x, y, eNearCell.x, eNearCell.y)) continue;
          if (losNeed && !wp.indirect && !meleeArc && !antiAirVsDescending(ctx, wp, e)) {
            if (los === null) los = losClear(ctx, arena, x, y, e.x, e.y);
            if (!los) continue;
          }
          var tCover = ctx.enemyCover[e.uid] != null ? ctx.enemyCover[e.uid] : 0;
          if (eBlocksLaser < 0) eBlocksLaser = blocksLaserAt(ctx, arena, e.x, e.y) ? 1 : 0;
          var hitU = estimateHit(ctx, unit, e, wp, e.x, e.y, tCover, false, 0, { uid: unit.uid, x: x, y: y }, crossfirePenaltyFor(e, x, y, e.x, e.y), turnPenalty || 0);
          if (hitU < 0) continue;
          var pvalU = attackPairValue(ctx, unit, wp, e, hitU, { x: x, y: y });
          var wideE = wideShieldFor(ctx, unit, e, wp, x, y, e.x, e.y);
          var repsU = 1;
          if (wp.unlimited) {
            repsU = 1 + (baseCost > 0 ? Math.floor(Math.max(0, apAfter - firstCost) / baseCost) : 3);
            repsU = Math.max(1, Math.min(4, repsU));
          }
          for (var rpU = 0; rpU < repsU; rpU++) {
            pairs.push({ wi: wi, targetUid: e.uid, value: pvalU, apCost: rpU === 0 ? firstCost : baseCost, baseCost: baseCost, melee: meleeW, discount: (meleeW ? discountAvail : 0), kill: (!wideE && rpU === 0) ? pairKills(wp, e, ctx, hitU, unit) : false, unlimited: !!wp.unlimited });
          }
        }
      }
    }
    // v0.39：被纠缠目标主动远离 → 机器人高精度反应射击；估价迁移成本，别让 AI 自己送（每机器人每回合1次/已反应不计）
    if (needBase && !neutral && (x !== unit.x || y !== unit.y) && unit.entangledBy && unit.entangledBy.length) {
      for (var eui = 0; eui < unit.entangledBy.length; eui++) {
        var euid = unit.entangledBy[eui], ent = null;
        for (var eni = 0; eni < enemies.length; eni++) if (enemies[eni].uid === euid) { ent = enemies[eni]; break; }
        if (!ent || ent.hp <= 0 || ent.arenaId !== arena.id) continue;
        if (ent.entangleShotRound === ctx.state.round) continue;
        if (WG.hexDistance(x, y, ent.x, ent.y) <= WG.hexDistance(unit.x, unit.y, ent.x, ent.y)) continue; // 必须远离
        var rwE = null;
        for (var ewi = 0; ewi < (ent.weapons || []).length; ewi++) {
          var wE = ent.weapons[ewi];
          if (wE.entangle || weaponIsMelee(wE) || (wE.range || 1) <= 1) continue;
          if (!weaponUsable(ent, ewi, ctx.state)) continue;
          if (!weaponDomainOk(ctx, ent, wE, unit)) continue;
          rwE = wE; break;
        }
        if (!rwE) continue;
        var rex = expectedDamage(rwE, unit, 0.8, ent);
        threat += (rex.hpDamage + rex.shieldDamage * 0.4) * 0.4;
      }
    }
    var base = 0;
    if (needBase) {
      var ideal = idealRangeFor(ctx, unit, w);
      var nearestUse = nearest;
      if (unit.templateId === 'apex_vanguard') {
        // v0.61：残血天使不再被 hunter 吸引去贴脸；改用最近敌人拉开距离保命。
        // v3.9：战略轨道战把“健康才追猎”的门槛提高到 85%，低血优先远离。
        if (unit.hp > (unit.maxHp || 1) * (orbitAngel ? 0.85 : 0.75)) {
          var nhP = nearestAngelHunterDist(ctx, unit, x, y);
          if (nhP < 90) nearestUse = nhP; // v0.47：天使优先去找天使歼击舰（近战秒杀拿 VP）
        }
      }
      var idealScore = nearestUse < 90 ? -Math.abs(nearestUse - ideal) * (1.0 + 1.2 * w.kite) : 0;
      // v0.6/v0.56：指挥车（含非临时指挥车）不追敌，越远越安全；优先保指挥节点。
      if (unit.templateId === 'concord_cmd') idealScore = nearest < 90 ? Math.min(8, nearest) * 0.9 : 0;
      var coverScore = (!neutral && isGround) ? selfCover * (0.8 + 1.4 * w.caution) : 0;
      var cluster = clusterPenalty(ctx, unit, x, y);
      // v0.61：战机选位时把“为尚未行动的重武器友军拉交叉”的收益算进来（AP 用光则不再算）。
      var fighterFlank = (!neutral && unit.fighter && apAfter >= 1) ? fighterFlankValueAt(ctx, unit, x, y) : 0;
      // 战机要占点，必须同时能开火：落在据点上却没有攻击（例如 2AP 全用来赶路）＝不给占点价值。
      // 例外：被指定“压点”的那架战机（ctx.fighterGuard）必须先把高价值据点占住/抢回，不要求当回合有攻击。
      var fighterGuardHere = !neutral && ctx.fighterGuard && ctx.fighterGuard.uid === unit.uid;
      var objBase = objectiveScore(ctx, unit, x, y);
      if (!neutral && unit.fighter && ctx.enemies && ctx.enemies.length && !pairs.length && !fighterGuardHere) objBase = 0;
      if (fighterGuardHere) {
        var gdHere = cellsMinDistToHex(myCells, ctx.fighterGuard.x, ctx.fighterGuard.y);
        if (gdHere === 0) objBase += 120;
        else if (gdHere === 1) objBase += 60;
        else if (gdHere === 2) objBase += 20;
      }
      // v0.61：残血天使对来袭威胁的畏惧放大约 2.5 倍，避免低血仍停在敌群里结束激活。
      // v3.9：战略轨道战：健康也保持 1.5 倍畏惧，≤85% 血 4.8 倍，≤50% 血 6.5 倍；低血还奖励拉开距离。
      var lowAngelThreatMul = (unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * 0.75) ? 2.5 : 1;
      if (orbitAngel) {
        lowAngelThreatMul = orbitAngelRatio <= 0.5 ? 6.5 : (orbitAngelRatio <= 0.85 ? 4.8 : 1.5);
      }
      base = objBase + idealScore + coverScore + cluster + fighterFlank - (neutral ? 0 : threat * (0.55 + 2.2 * w.caution) * lowAngelThreatMul);
      if (orbitAngel && !neutral && orbitAngelRatio <= 0.85 && nearest < 90) {
        base += Math.min(10, nearest) * (orbitAngelRatio <= 0.5 ? 1.5 : 0.9);
      }
      if (!neutral) base -= ringPenaltyFor(ctx, unit, x, y); // v0.64：别把己方单位停在 8 号环上
      if (!neutral) base += angelApproachBonus(ctx, unit, x, y); // v0.69：天使下回合够得着的高威胁接近分
      // v0.56：帝国轨道舰抢深空中继时，不能因为“怕裂星炮船”一直躲在 27 格外；中继 3VP/轮，压回部分威胁畏惧
      if (!neutral && unit.side === 'concord' && unit.ship && ctx.arena.type === 'orbit') {
        var relayC = null;
        for (var roi = 0; roi < (ctx.objectives || []).length; roi++) if (ctx.objectives[roi] && ctx.objectives[roi].id === 'relay') { relayC = ctx.objectives[roi]; break; }
        if (relayC && relayC.controller !== 'concord') base += Math.min(14, threat * 0.7);
      }
      // v0.53：清空舰只求尽快开到地图边缘撤离；越贴边越好（占格任一格触边即撤）
      if (unit.cleared) base -= clearedEdgeDistAt(ctx, unit, x, y) * 30;
      // v0.40：天使靠近“原地残骸”（同战场，占格距离≤2）→ 更可能用陨星之手（1AP、需相邻残骸才能推；无 token）
      if (!neutral && unit.orbitalReaction && (unit.abilities || []).indexOf('apex_wreck_push') >= 0 && ctx.state && ctx.state.pendingWrecks) {
        var pws = ctx.state.pendingWrecks, nearWreck = 0;
        var myC0 = unitCellsAt(unit, x, y);
        for (var si = 0; si < pws.length; si++) {
          var pw0 = pws[si];
          if (!pw0) continue;
          if (pw0.arenaId && pw0.arenaId !== arena.id) continue;
          var wc0 = (Array.isArray(pw0.cells) && pw0.cells.length) ? pw0.cells : [{ x: pw0.x, y: pw0.y }];
          if (minDistBetweenCells(myC0, wc0) <= 2) nearWreck++;
        }
        if (nearWreck > 0) base += Math.min(2, nearWreck) * 2.2;
        // v3.9：战略轨道战里，天使与尚未拿过标记的原地残骸相邻（≤1 格）→ 额外靠近分，鼓励去拿舰骸标记。
        if (orbitAngel) {
          var pws2 = ctx.state.pendingWrecks || [], myC2 = unitCellsAt(unit, x, y);
          for (var pi2 = 0; pi2 < pws2.length; pi2++) {
            var pw2 = pws2[pi2];
            if (!pw2 || (pw2.arenaId && pw2.arenaId !== arena.id) || pw2.inPlace === false) continue;
            var wc2 = (Array.isArray(pw2.cells) && pw2.cells.length) ? pw2.cells : [{ x: pw2.x, y: pw2.y }];
            if (minDistBetweenCells(myC2, wc2) <= 1 && !orbitWreckMarkClaimed(unit, pw2)) base += 4;
          }
        }
      }
      // v0.11：有断点能力的 Angel → 向未破坏据点靠拢（≤3 格内可断点；2 分点/高价值优先）
      if (!neutral && (unit.abilities || []).indexOf('apex_sabotage') >= 0 && ctx.content.abilities && ctx.content.abilities.apex_sabotage) {
        var sabAb = ctx.content.abilities.apex_sabotage;
        var sabR = sabAb.range != null ? sabAb.range : 3;
        var sabBest = 0;
        for (var soi = 0; soi < arena.objectives.length; soi++) {
          var so = arena.objectives[soi];
          if (so.destroyed || objectiveControllerOf(ctx, so) === 'apex') continue; // v0.72：断点接近分不引导去自己的点（读当前控制权）
          var sg = sabotageGainFor(ctx, so);
          var sd = WG.hexDistance(x, y, so.x, so.y);
          var sv = 0;
          if (sd <= sabR) sv = sg.total * 0.62;
          else if (sd <= sabR + 8) sv = sg.total * 0.35 * (1 - (sd - sabR) / 9);
          if (sv > sabBest) sabBest = sv;
        }
        base += sabBest;
      }
      // v0.13：己方还有预备队时，守在自己的增援通道据点（否则无法增援；移动免费后容易全员离点）
      if (ctx.state.campaign && ctx.state.campaign.reinforceRoutes && ctx.state.reserves) {
        var rrCfg = ctx.state.campaign.reinforceRoutes[ctx.side];
        var myRes = ctx.state.reserves[ctx.side] || [];
        if (rrCfg && rrCfg.objective && myRes.length && (!rrCfg.arena || rrCfg.arena === arena.id)) {
          for (var roi = 0; roi < arena.objectives.length; roi++) {
            var ro = arena.objectives[roi];
            if (ro.id !== rrCfg.objective || ro.destroyed) continue;
            for (var rci = 0; rci < myCells.length; rci++) {
              if (myCells[rci].x === ro.x && myCells[rci].y === ro.y) { base += 9; break; }
            }
          }
        }
      }
      // v0.21：航母跟着机群（3 格内维修 +2HP/轮；同时保持火力/安全由 threat/ideal 处理）
      if (!neutral && unit.carrier) {
        base += carrierRepairSupport(ctx, unit, x, y) * 2;
      }
      // v0.36：天谴者等只警戒平台受友舰掩护（3 格内友方舰船各 +1.2，封顶 2）
      if (!neutral && onlyOverwatchPlatform(unit)) {
        var escN = 0;
        for (var esi = 0; esi < ctx.allies.length; esi++) {
          var es = ctx.allies[esi];
          if (!es || es.uid === unit.uid || es.hp <= 0 || !es.ship) continue;
          if (unitMinDistAt(unit, x, y, es.x, es.y) <= 3) escN++;
        }
        base += Math.min(2, escN) * 1.2;
      }
      // v0.20：突击机器人当 screen（挡 paladin/护 Angel）：靠近敌方圣骑或己方 Angel
      if (!neutral && unit.templateId === 'apex_robot') {
        var rNearPal = 0, rNearAng = 0;
        for (var rpi = 0; rpi < enemies.length; rpi++) {
          var rpe = enemies[rpi];
          if (rpe.templateId === 'concord_paladin' && unitMinDistAt(unit, x, y, rpe.x, rpe.y) <= 2) rNearPal++;
        }
        var rAll = ctx.allies || [];
        for (var rai = 0; rai < rAll.length; rai++) {
          var ra = rAll[rai];
          if (ra.uid !== unit.uid && ra.orbitalReaction && ra.hp > 0 && unitMinDistAt(unit, x, y, ra.x, ra.y) <= 3) rNearAng++;
        }
        base += Math.min(2, rNearPal) * 3 + (rNearAng ? 2.5 : 0);
      }
      // v0.14：贴近敌方广域护盾（陆行巡洋舰）→ 进入半径后才不被全额吸盾（或近战/范围打）
      if (!neutral && unit.side !== 'concord') {
        var wlcP = wideShieldLCAt(ctx, unit.side, myCells);
        if (wlcP) base += 6;
      }
      // v0.12：合成人/Angel 主动钻进敌步兵格（同格缠斗）：压制其火力 + 25% 自伤风险 + 保护（其他远程 40% 误伤）
      // v0.35：炮塔工程师是支援位，不主动钻敌步兵格（不拿这个贴脸加成）
      if (!neutral && !isTurretSupport(unit) && unit.infiltrator && unit.domain === 'ground' && myCoInfs.length) {
        base += Math.min(2, myCoInfs.length) * (unit.orbitalReaction ? 8.5 : 4.5);
      }
      // v0.35：炮塔工程师靠向舰骸（回收充能 / 带掩体布置）；没有舰骸时无影响
      if (!neutral && isTurretSupport(unit)) {
        var nwE = nearestWreckDist(ctx, x, y);
        if (nwE < 90) base -= Math.min(12, nwE * 0.4);
        // 支援位：在敌火力下别为了抢据点贴脸（据点分打折；无威胁时照常占点）
        var objE = objectiveScore(ctx, unit, x, y);
        if (objE > 0) base -= objE * (threat > 0.5 ? 0.7 : 0.25);
      }
    }
    // v0.47：Angel 主动贴近 hunter（近战一刀35秒 20/10 拿 +1VP）；越近越高，压过对巡洋/天谴者的远程导弹偏好
    if (unit.templateId === 'apex_vanguard') {
      var nhB = nearestAngelHunterDist(ctx, unit, x, y);
      // v3.9：战略轨道战低血时不再为了 hunter 奖励去贴脸。
      if (nhB < 90 && (!orbitAngel || unit.hp > (unit.maxHp || 1) * 0.85)) base += Math.max(0, 20 - nhB) * 2.2; // v0.48：更主动逼近 hunter（大地图也要前压）
    }
    return { base: base, offense: sumPairs(pairs, apAfter, discountAvail), threat: threat };
  }

  function cheapScore(ctx, unit, x, y) {
    var orbitAngel = orbitAngelPreserve(ctx, unit);
    var orbitAngelRatio = orbitAngel ? orbitAngelHpRatio(unit) : 1;
    var nearest = nearestEnemyDist(ctx, unit, x, y);
    if (unit.templateId === 'apex_vanguard') {
      var nhC = nearestAngelHunterDist(ctx, unit, x, y);
      // v0.47：天使追天使歼击舰；v3.9：战略轨道战低血（≤85%）不再把 hunter 当最近敌人（与 evalHex 自保口径一致）。
      if (nhC < 90 && (!orbitAngel || (unit.hp || 0) > (unit.maxHp || 1) * 0.85)) nearest = nhC;
    }
    var ideal = idealRangeFor(ctx, unit, ctx.w);
    var objCheap = objectiveScore(ctx, unit, x, y);
    var s = objCheap * (isTurretSupport(unit) ? 0.5 : 1);
    // v0.61：战机候选若不能从该点开火，则不拿占点价值（防止 2AP 全赶路、一枪不放）；与 evalHex 同口径。
    // 压点战机例外：它必须先去据点。
    var fIsGuardC = !!(unit.fighter && ctx.fighterGuard && ctx.fighterGuard.uid === unit.uid);
    if (unit.fighter && ctx.enemies && ctx.enemies.length && !fIsGuardC) {
      var fShotC = false;
      for (var fci = 0; fci < ctx.enemies.length; fci++) {
        if (fighterCanShootTargetAt(ctx, unit, x, y, ctx.enemies[fci])) { fShotC = true; break; }
      }
      if (!fShotC) s -= objCheap;
    }
    if (fIsGuardC) {
      var gdC = cellsMinDistToHex(unitCellsAt(unit, x, y), ctx.fighterGuard.x, ctx.fighterGuard.y);
      if (gdC === 0) s += 120;
      else if (gdC === 1) s += 60;
      else if (gdC === 2) s += 20;
    }
    if (nearest < 90) s -= Math.abs(nearest - ideal) * (1.0 + 1.2 * ctx.w.kite);
    if (!isTurretSupport(unit) && unit.infiltrator && unit.domain === 'ground') {
      var ciCh = coLocatedInfantryList(ctx, unit.side, unitCellsAt(unit, x, y));
      if (ciCh.length) s += Math.min(2, ciCh.length) * (unit.orbitalReaction ? 8.5 : 4.5);
    }
    if (isTurretSupport(unit)) {
      var nwC = nearestWreckDist(ctx, x, y);
      if (nwC < 90) s -= Math.min(12, nwC * 0.4);
    }
    if (unit.side !== 'concord') {
      var wlcC = wideShieldLCAt(ctx, unit.side, unitCellsAt(unit, x, y));
      if (wlcC) s += 3; // v0.14：贴近陆巡广域护盾圈
    }
    if (unit.carrier) s += carrierRepairSupport(ctx, unit, x, y) * 1.2; // v0.21：航母跟着机群维修
    if (onlyOverwatchPlatform(unit)) {
      var escC = 0;
      for (var eci = 0; eci < ctx.allies.length; eci++) {
        var ec = ctx.allies[eci];
        if (!ec || ec.uid === unit.uid || ec.hp <= 0 || !ec.ship) continue;
        if (unitMinDistAt(unit, x, y, ec.x, ec.y) <= 3) escC++;
      }
      s += Math.min(2, escC) * 0.8; // v0.36：靠友舰掩护
    }
    if (unit.domain === 'ground' && !isDescendingNow(ctx, unit)) s += coverAt(ctx, ctx.arena, x, y) * (0.8 + 1.4 * ctx.w.caution) * 0.5;
    if (unit.fighter) s += fighterFlankCheap(ctx, unit, x, y); // v0.61：候选短名单先偏向侧后拉交叉的位置，精确收益交给 evalHex
    s += clusterPenalty(ctx, unit, x, y) * 0.6;
    s -= ringPenaltyFor(ctx, unit, x, y) * 0.6; // v0.64：8号环落点惩罚
    s += angelApproachBonus(ctx, unit, x, y) * 0.8; // v0.69：候选短名单先保留能靠近高威胁支援的落点
    if (unit.templateId === 'apex_vanguard') {
      var nhS = nearestAngelHunterDist(ctx, unit, x, y);
      // v3.9：战略轨道战低血时不再被 hunter 吸引；健康时保留前压。
      if (nhS < 90 && (!orbitAngel || unit.hp > (unit.maxHp || 1) * 0.85)) s += Math.max(0, 20 - nhS) * 1.8; // v0.48：cheap 搜索也主动逼近 hunter
    }
    if (orbitAngel && orbitAngelRatio <= 0.85) {
      // 低血自保：候选短名单也奖励远离敌人（与 evalHex 的轨道天使自保一致）
      s += (nearest < 90 ? Math.min(10, nearest) : 0) * (orbitAngelRatio <= 0.5 ? 1.3 : 0.8);
      var pwsC = (ctx.state && ctx.state.pendingWrecks) || [];
      for (var pci = 0; pci < pwsC.length; pci++) {
        var pwc = pwsC[pci];
        if (!pwc || (pwc.arenaId && pwc.arenaId !== ctx.arena.id) || pwc.inPlace === false) continue;
        var wcc = (Array.isArray(pwc.cells) && pwc.cells.length) ? pwc.cells : [{ x: pwc.x, y: pwc.y }];
        if (minDistBetweenCells(unitCellsAt(unit, x, y), wcc) <= 1 && !orbitWreckMarkClaimed(unit, pwc)) s += 3;
      }
    }
    if (unit.cleared) s -= clearedEdgeDistAt(ctx, unit, x, y) * 20; // v0.53：清空舰往边缘撤
    return s;
  }

  // ================================================================ v0.44：舰骸（pending wrecks + wreck 地形）阻挡战舰 / 太空射击穿骸 −40
  function shipWreckAt(ctx, arena, x, y) {
    var ws = (ctx.state && ctx.state.pendingWrecks) || [];
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w || (w.arenaId && w.arenaId !== arena.id)) continue;
      var cells = (Array.isArray(w.cells) && w.cells.length) ? w.cells : [{ x: w.x, y: w.y }];
      for (var j = 0; j < cells.length; j++) if (cells[j].x === x && cells[j].y === y) return true;
    }
    var t = ctx.content && ctx.content.terrains && ctx.content.terrains[arena.terrain[y] ? arena.terrain[y][x] : null];
    return !!(t && (t.id === 'wreck' || t.name === '舰骸'));
  }
  function shipWreckBlockedAt(ctx, arena, x, y, unit) {
    // 与引擎 _wreckBlocksShipFootprint 同口径：直接用 unit.footprint 的原生偏移（引擎就是这样加的）
    var fp = (unit && Array.isArray(unit.footprint) && unit.footprint.length) ? unit.footprint : null;
    var cs = fp ? fp.map(function (f) { return { x: x + f[0], y: y + f[1] }; }) : unitCellsAt(unit, x, y);
    for (var i = 0; i < cs.length; i++) if (shipWreckAt(ctx, arena, cs[i].x, cs[i].y)) return true;
    return false;
  }
  // 太空/轨道射击穿过舰骸 → 命中 −40（引擎 _spaceWreckBetween 同口径；不阻断 LOS）。
  function spaceWreckBetween(ctx, attacker, target) {
    var arena = ctx.state && ctx.state.arenas && ctx.state.arenas[attacker.arenaId || (ctx.arena && ctx.arena.id)];
    if (!arena || (arena.type !== 'orbit' && arena.type !== 'space')) return false;
    var line = WG.hexLine(attacker.x, attacker.y, target.x, target.y);
    for (var i = 1; i < line.length - 1; i++) if (shipWreckAt(ctx, arena, line[i].x, line[i].y)) return true;
    return false;
  }
  // ================================================================ 寻路预测（与引擎 _dijkstra / _canPlaceUnit 同口径）
  // 目的：一次算完可达格、moveUnit 之后的朝向（last step dir）与路径（用于敌人警戒风险）。
  // 与 WG.getReachable 相比省掉一次重复的 Dijkstra。
  function spawnGroundCollision(ctx, arena, x, y, unit) {
    // v0.48：地面落点不要压在“会 spawn 地面单位”的敌方单位（妖灵，air）格上——移动途中 overwatch 击杀妖灵
    // 会原地生成铁壁，与落地单位叠格（引擎移动校验在 spawn 之前）。仅用于选位，不改变 AG 可达预测。
    if (!unit || unit.domain !== 'ground' || !arena) return false;
    var gDst = unitCellsAt(unit, x, y);
    for (var si = 0; si < arena.units.length; si++) {
      var su = arena.units[si];
      if (!su || su.uid === unit.uid || su.side === unit.side || su.hp <= 0 || !su.spawnOnDeath || su.domain === 'ground') continue;
      var suc = unitCellsNow(su);
      for (var sdi = 0; sdi < gDst.length; sdi++) for (var sci = 0; sci < suc.length; sci++) if (gDst[sdi].x === suc[sci].x && gDst[sdi].y === suc[sci].y) return true;
    }
    return false;
  }
  function canPlaceAt(ctx, arena, x, y, unit, occ, mode, allowFriendly) {
    if (unit.ship && shipWreckBlockedAt(ctx, arena, x, y, unit)) return false; // v0.44：战舰不可停在/穿过舰骸
    if (hasFootprintSupport(unit)) {
      // v0.7：同层一 hex 一单位（air/ground 可叠）；allowFriendly 仅用于 transit（终点仍 false）。
      return footprintPlaceOK(ctx, arena, x, y, unit, unit.domain, occ || buildOccupancy(arena, unit.uid), mode, allowFriendly);
    }
    // 旧引擎（v0.4 及以前）：同格容量模型
    var others = 0, cnt = 0;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (u.uid === unit.uid || u.x !== x || u.y !== y) continue;
      if (u.side !== unit.side) return false;
      others += (u.size || 1);
      cnt++;
    }
    var mode = ctx.rules.stackingMode;
    if (mode === 'single') return cnt === 0;
    if (mode === 'unlimited') return true;
    return others + (unit.size || 1) <= ctx.rules.hexCapacity;
  }
  function predictReach(ctx, unit) {
    var arena = ctx.arena, content = ctx.content;
    var dist = {}, prev = {}, prevDir = {};
    var startK = cellKey(unit.x, unit.y);
    dist[startK] = 0;
    var open = [startK], visited = {};
    var maxCost = unitMoveOf(unit); // v0.14 分域移动（domainStats）
    var reach = [];
    if (!(maxCost > 0)) return { reach: reach, prev: prev, prevDir: prevDir, dist: dist };
    var fpMode = hasFootprintSupport(unit);
    var occ = fpMode ? buildOccupancy(arena, unit.uid) : null;
    // v0.27：passThroughEnemy 单位可穿同层敌方单位格；进入敌占 footprint 的该步移动力 ×enemyPassCostMult。
    var passEnemy = unit.passThroughEnemy === true;
    var passMult = enemyPassCostMultRule(ctx.rules);
    var myLayer = layerOfDomain(unit.domain);
    var enemyCellMap = null;
    if (passEnemy) {
      enemyCellMap = {};
      for (var epu = 0; epu < arena.units.length; epu++) {
        var epU = arena.units[epu];
        if (epU.uid === unit.uid || epU.side === unit.side || epU.boarded || layerOfDomain(epU.domain) !== myLayer) continue;
        var epCs = unitCellsNow(epU);
        for (var epc = 0; epc < epCs.length; epc++) enemyCellMap[cellKey(epCs[epc].x, epCs[epc].y)] = true;
      }
    }
    while (open.length) {
      var bi = 0;
      for (var i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
      var k = open.splice(bi, 1)[0];
      if (visited[k]) continue;
      visited[k] = true;
      var p = parseKey(k);
      var c = dist[k];
      for (var dir = 0; dir < 6; dir++) {
        var nb = WG.neighbor(p.x, p.y, dir);
        if (!WG.inBounds(arena, nb.x, nb.y)) continue;
        var t = content.terrains[arena.terrain[nb.y][nb.x]];
        if (unit.domain === 'ground' && (!t || t.passable === false)) continue;
        if (unit.ship && shipWreckBlockedAt(ctx, arena, nb.x, nb.y, unit)) continue; // v0.44：战舰不可穿过舰骸
        if (fpMode) {
          // v0.7：经过格允许穿过同层友军（allowFriendly=true）；终点是否可停由下方 canPlaceAt（allowFriendly=false）过滤。
          // v0.27：passThroughEnemy 另允许穿过同层敌方单位格（allowEnemyPass）。
          if (!footprintPlaceOK(ctx, arena, nb.x, nb.y, unit, unit.domain, occ, null, true, passEnemy)) continue;
        } else if (unit.domain === 'ground') {
          // 旧引擎：同格容量 + 敌占
          var blocked = false;
          for (var ui = 0; ui < arena.units.length; ui++) {
            var au = arena.units[ui];
            if (au.x === nb.x && au.y === nb.y && au.side !== unit.side) { blocked = true; break; }
          }
          if (blocked) continue;
        }
        var stepCost = unit.domain === 'ground' ? Math.max(1, isNum(t && t.moveCost) ? t.moveCost : 1) : 1;
        // v0.27：进入含同层敌方单位的 footprint（含终点钻入） → 该步移动力 ×enemyPassCostMult（引擎 _dijkstra 同口径）。
        if (passEnemy && enemyCellMap) {
          var tCells = fpMode ? placementCells(unit, nb.x, nb.y, placementMode || 'axial') : [{ x: nb.x, y: nb.y }];
          var enemyHere = false;
          for (var ptc = 0; ptc < tCells.length; ptc++) if (enemyCellMap[cellKey(tCells[ptc].x, tCells[ptc].y)]) { enemyHere = true; break; }
          if (enemyHere) stepCost = Math.max(1, Math.round(stepCost * Math.max(1, passMult)));
        }
        var nc = c + stepCost;
        if (nc > maxCost) continue;
        var nk = cellKey(nb.x, nb.y);
        if (dist[nk] == null || nc < dist[nk]) {
          dist[nk] = nc; prev[nk] = k; prevDir[nk] = dir; open.push(nk);
        }
      }
    }
    for (var kk in dist) {
      if (kk === startK) continue;
      if (!Object.prototype.hasOwnProperty.call(dist, kk)) continue;
      var pp = parseKey(kk);
      if (!canPlaceAt(ctx, arena, pp.x, pp.y, unit, occ)) continue;
      reach.push({ x: pp.x, y: pp.y, cost: dist[kk] });
    }
    reach.sort(function (a, b) { return a.cost - b.cost || a.y - b.y || a.x - b.x; });
    return { reach: reach, prev: prev, prevDir: prevDir, dist: dist };
  }
  function pathCells(pred, unit, x, y) {
    var out = [], k = cellKey(x, y), guard = 0;
    var startK = cellKey(unit.x, unit.y);
    while (k != null && guard++ < 400) {
      out.push(k);
      if (k === startK) break;
      k = pred.prev[k];
    }
    out.reverse();
    return out;
  }

  // 敌人警戒威胁：对候选路径上每个格子，每个警戒者最多开火一次。
  function buildOverwatchDanger(ctx, unit, cells) {
    var list = [];
    var rules = ctx.rules;
    var owPenalty = rules.overwatchPenalty == null ? 10 : rules.overwatchPenalty;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (!e.overwatch) continue;
      var eCells = unitCellsNow(e);
      var map = null;
      for (var ci = 0; ci < cells.length; ci++) {
        var cell = cells[ci];
        var spaceCell = spaceBlockingActive(ctx) ? spacePosProbe(unit, cell.x, cell.y) : null;
        if (spaceBlocked(ctx, e, spaceCell)) continue; // v0.72：警戒射线被挡 → 该格无危险
        var cover = (unit.domain === 'ground' && !isDescendingNow(ctx, unit)) ? coverAt(ctx, ctx.arena, cell.x, cell.y) : 0;
        var myCellsAt = unitCellsAt(unit, cell.x, cell.y);
        var myNearOW = nearestCellToHex(myCellsAt, e.x, e.y);
        var d = minDistBetweenCells(eCells, myCellsAt);
        // v0.8：镜像引擎 _findOverwatchWeapon —— 先 ciws（免 −10）再普通武器（−10）；只用第一把能打到的武器。
        var chosen = -1, chosenWp = null, chosenPen = 0;
        for (var pass = 0; pass < 2 && chosen < 0; pass++) {
          for (var wi = 0; wi < e.weapons.length; wi++) {
            var wp = e.weapons[wi];
            if (!weaponCanOverwatch(wp)) continue; // v0.73：noOverwatch 主炮不参与警戒/永警戒
            if (!!wp.ciws !== (pass === 0)) continue;
            // v0.49：天使歼击炮不参与对非天使目标的警戒射击（目标不是 Angel 时跳过该武器）
            if (wp.angelKiller && !unit.orbitalReaction) continue;
            if (!weaponUsable(e, wi, ctx.state)) continue;
            if (!weaponDomainOk(ctx, e, wp, unit)) continue;
            if (d < (wp.minRange || 0) || d > effectiveRangeFor(ctx, e, wp)) continue; // v0.43 有效射程
            var eMeleeOW = weaponIsMelee(wp);
            if (rules.facingArcs && !wp.indirect && !eMeleeOW && !WG.arcContains(e.facing, e.arc, e.x, e.y, myNearOW.x, myNearOW.y)) continue;
            if (rules.losEnabled !== false && !wp.indirect && !eMeleeOW && e.domain === 'ground' && unit.domain === 'ground' && !antiAirVsDescending(ctx, wp, unit)) {
              if (!losClear(ctx, ctx.arena, e.x, e.y, cell.x, cell.y)) continue;
            }
            chosen = wi; chosenWp = wp; chosenPen = pass === 0 ? 0 : owPenalty; break;
          }
        }
        if (chosen < 0) continue;
        var hit = estimateHit(ctx, e, unit, chosenWp, cell.x, cell.y, cover, false, chosenPen, null, crossfirePenaltyFor(unit, e.x, e.y, cell.x, cell.y));
        if (hit < 0) continue;
        var exOW = expectedDamage(chosenWp, unit, hit / 100, e); // v0.10 多段期望 + v0.14 步兵火力因子
        var mul = chosenWp.laser ? (1 - terrainLaserResist(ctx.content, ctx.arena, cell.x, cell.y)) : 1;
        var exp = (exOW.hpDamage + exOW.shieldDamage * 0.4) * mul;
        if (!map) map = {};
        var k = cellKey(cell.x, cell.y);
        if (!(map[k] >= exp)) map[k] = exp;
      }
      if (map) list.push(map);
    }
    return list;
  }
  function pathHazard(danger, pathKeys) {
    if (!danger || !danger.length || !pathKeys) return 0;
    var total = 0;
    for (var i = 0; i < danger.length; i++) {
      var m = danger[i], best = 0;
      for (var p = 1; p < pathKeys.length; p++) {
        var v = m[pathKeys[p]];
        if (v && v > best) best = v;
      }
      total += best;
    }
    return total;
  }

  // ================================================================ v0.7 坦克炮塔自动朝向近似
  // 引擎 _autoFaceTurret：移动后从“可打到的敌人（忽略 arc）”里选 一发可杀 > 威胁高（武器期望伤害+0.1 结构/盾）> 更近；
  // facing = 锚点→目标最近格。这里镜像同一选择（不检查 weaponUsed/ammo，与引擎一致），用于移动后的估值/朝向预测。
  function turretCanHitAt(ctx, unit, x, y, wp, e) {
    if (!weaponDomainOk(ctx, unit, wp, e)) return false;
    if (spaceBlocked(ctx, spacePosProbe(unit, x, y), e)) return false; // v0.72：炮塔候选位→敌被挡则打不到
    if (wp.laser && blocksLaserAt(ctx, ctx.arena, e.x, e.y)) return false;
    var d = unitEdgeDistAt(unit, x, y, e);
    if (d < (wp.minRange || 0) || d > effectiveRangeFor(ctx, unit, wp)) return false;
    var melee = weaponIsMelee(wp);
    if (ctx.rules.losEnabled && !wp.indirect && !melee && unit.domain === 'ground' && e.domain === 'ground' && !antiAirVsDescending(ctx, wp, e)) {
      if (!losClear(ctx, ctx.arena, x, y, e.x, e.y)) return false;
    }
    return true;
  }
  function turretFacingAt(ctx, unit, x, y) {
    if (!unit || !unit.turret) return null;
    var best = null, bestScore = null;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var t = ctx.enemies[i];
      if (!t || t.hp <= 0) continue;
      var can = false, oneShot = false;
      for (var k = 0; k < (unit.weapons || []).length; k++) {
        var w = unit.weapons[k];
        if (!turretCanHitAt(ctx, unit, x, y, w, t)) continue;
        can = true;
        if ((w.damage || 0) >= (t.shield || 0) + (t.hp || 0) + (t.armor || 0)) oneShot = true;
      }
      if (!can) continue;
      var tThreat = 0;
      for (var j = 0; j < (t.weapons || []).length; j++) {
        var tw = t.weapons[j];
        tThreat = Math.max(tThreat, (tw.damage || 0) * ((tw.accuracy == null ? 50 : tw.accuracy) / 100));
      }
      tThreat += ((t.hp || 0) + (t.shield || 0)) * 0.1;
      var md = unitEdgeDistAt(unit, x, y, t);
      var sc = [oneShot ? 1 : 0, Math.round(tThreat * 100), -md];
      if (!bestScore || sc[0] > bestScore[0] || (sc[0] === bestScore[0] && (sc[1] > bestScore[1] || (sc[1] === bestScore[1] && sc[2] > bestScore[2])))) {
        best = t; bestScore = sc;
      }
    }
    if (!best) return null;
    var nc = nearestCellToHex(unitCellsNow(best), x, y);
    return WG.directionBetween(x, y, nc.x, nc.y);
  }

  // ================================================================ 候选落点
  function bestMove(ctx, unit, apAfterMove, avoid) {
    var pred = predictReach(ctx, unit);
    var reach = pred.reach;
    if (!reach.length) return null;
    var needArc = ctx.rules.facingArcs !== false && unit.arc < 360;
    var cands = [];
    for (var i = 0; i < reach.length; i++) {
      var h = reach[i];
      if (spawnGroundCollision(ctx, ctx.arena, h.x, h.y, unit)) continue; // v0.48：选位避开“击杀妖灵→原地铁壁”叠格（不改引擎可达集）
      if (avoid && avoid[cellKey(h.x, h.y)]) continue; // v0.54：工程师开马力/额外AP不折返回已走过的格
      var f = unit.facing;
      var k = cellKey(h.x, h.y);
      if (needArc && pred.prevDir[k] != null) f = pred.prevDir[k];
      if (unit.turret) {
        // v0.7：坦克移动后引擎自动朝向（优先一发可杀/高威胁）；无目标则保持移动末向。
        var moveF = pred.prevDir[k] != null ? pred.prevDir[k] : unit.facing;
        var tf = turretFacingAt(ctx, unit, h.x, h.y);
        f = tf != null ? tf : moveF;
      }
      cands.push({ x: h.x, y: h.y, facing: f, k: k, cheap: cheapScore(ctx, unit, h.x, h.y) });
    }
    cands.sort(function (a, b) { return b.cheap - a.cheap || a.y - b.y || a.x - b.x; });
    // v0.61：战机要绕到侧后，落点候选放宽（只在战机移动时增加评估量）。
    var K = unit.fighter ? 24 : 10;
    if (cands.length > K) cands = cands.slice(0, K);
    var danger = null;
    if (ctx.hasOverwatch) {
      var cellSet = {}, cells = [];
      for (var ci = 0; ci < cands.length; ci++) {
        var c = cands[ci];
        c.path = pathCells(pred, unit, c.x, c.y);
        for (var pi = 1; pi < c.path.length; pi++) {
          if (!cellSet[c.path[pi]]) { cellSet[c.path[pi]] = true; cells.push(parseKey(c.path[pi])); }
        }
      }
      danger = buildOverwatchDanger(ctx, unit, cells);
    }
    // v0.37：天使 deepStrike 前压斩首高价值舰（巡洋/航母/天谴者）时，降低警戒/安全权重，别让安全压过斩首
    // v0.61：残血天使不再无视警戒前压/落地，先保命（胜局天使0死，低血落地后被集火是主要死因）。
    var deepAggro = false;
    var orbitAngelMove = orbitAngelPreserve(ctx, unit);
    // v3.9：战略轨道战的天使要健康（>90% 血）才敢无视警戒前压；低血优先保命。
    if (unit.deepStrike && unit.hp > (unit.maxHp || 1) * (orbitAngelMove ? 0.9 : 0.75)) {
      for (var eiA = 0; eiA < ctx.enemies.length; eiA++) if ((ctx.enemies[eiA].shipKillVP || 0) > 0) { deepAggro = true; break; }
    }
    var best = null;
    for (var cj = 0; cj < cands.length; cj++) {
      var c2 = cands[cj];
      var ev = evalHex(ctx, unit, c2.x, c2.y, c2.facing, apAfterMove, true);
      var hazard = 0;
      if (danger && c2.path) hazard = pathHazard(danger, c2.path);
      if (deepAggro) hazard *= 0.35; // 警戒圈不吓退斩首
      var deepRelief = deepAggro ? Math.min(8, (ev.threat || 0) * 0.5) : 0; // 抵掉一部分“被集火”的安全惩罚
      var val = ev.base + ev.offense - hazard + deepRelief;
      if (!best || val > best.value + 1e-9) best = { value: val, x: c2.x, y: c2.y, offense: ev.offense, base: ev.base };
    }
    return best;
  }

  function bestBlink(ctx, unit, info) {
    var state = ctx.state;
    var ab = info.ability || {};
    var targets = WG.getAbilityTargets(state, unit.uid, info.id);
    if (!targets.length) return null;
    var cands = [];
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.arenaId !== unit.arenaId) continue;
      cands.push({ x: t.x, y: t.y, cheap: cheapScore(ctx, unit, t.x, t.y) });
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) { return b.cheap - a.cheap || a.y - b.y || a.x - b.x; });
    if (cands.length > 8) cands = cands.slice(0, 8);
    var apAfter = unit.ap - (ab.apCost != null ? ab.apCost : 1);
    // v0.46：被敌方轨道激光锁定时，星跃 = 断光束（光束丢失目标/移除），把这份威胁价值加进跃迁收益
    var breakVal = beamThreatFor(ctx, unit);
    var best = null;
    for (var j = 0; j < cands.length; j++) {
      var c = cands[j];
      // 跃迁不改变朝向；跃迁是技能（非移动）→ 不刷新/不吃移动后近战折扣（v0.27：discountOverride=0）。
      var ev = evalHex(ctx, unit, c.x, c.y, unit.facing, apAfter, true, false, null, 0);
      var val = ev.base + ev.offense + breakVal;
      if (!best || val > best.value + 1e-9) best = { value: val, x: c.x, y: c.y, breakBeam: breakVal > 0 };
    }
    return best;
  }

  // ================================================================ 多领域转场（克制）
  // 设计基准：docs/多域机制设计.md §4（ai-dev）。原则：
  //   1) 只在当前激活“无事可做”（无攻击、无值得的移动/技能）时才考虑转场；
  //   2) 跨战场转场会结束本次激活，所以只在目标战场有明显收益（高价值目标 / 关键据点 / 制轨需求）
  //      且价值明显超过原地时才做；目标阶段本轮还没到则全值，已过则打折；
  //   3) 同战场换形态只在“新形态能打到/够到原来够不到的”时才做（neutral 口径，不因空中高度免疫而切）；
  //   4) 逐级单位（拟造圣骑）只有确实要进太空/抢制轨时才“先升空、再升空”两步走；
  //   5) 单领域单位/旧引擎（无 getDomainSwitches）完全走原逻辑，行为不变。
  function isMultiDomain(unit) {
    return !!(unit && unit.domains && unit.domains.length > 1);
  }
  function maxAPForUnit(unit, rules) {
    // v0.8：精英模板 apOverride（Angel/圣骑/统领=3）；其余 baseAP=2；空中扣 airApPenalty；透支 nextApPenalty 下次生效。
    var base = (unit && unit.apOverride != null) ? unit.apOverride : (rules.baseAP != null ? rules.baseAP : 2);
    if (unit && unit.domain === 'air') base -= (unit.airApPenalty || 0);
    if (unit && unit.nextApPenalty) base -= unit.nextApPenalty;
    return Math.max(0, base);
  }
  function safeSwitchInfo(state, unit) {
    if (!isMultiDomain(unit)) return null;
    if (typeof WG.getDomainSwitches !== 'function') return null;
    try {
      var sw = WG.getDomainSwitches(state, unit.uid);
      if (!sw || !sw.ok || !sw.options || !sw.options.length) return null;
      return sw;
    } catch (e) { return null; }
  }
  function airAltitudeFor(unit, rules) {
    var alt = unit.airAltitude != null ? unit.airAltitude : (unit.altitude || 1);
    return Math.min(alt, rules.airMaxAltitude || 3);
  }
  function formOverrides(unit, toDomain, rules) {
    return { domain: toDomain, altitude: toDomain === 'air' ? airAltitudeFor(unit, rules) : 0 };
  }
  function targetsSpace(unit) {
    var ws = unit.weapons || [];
    for (var i = 0; i < ws.length; i++) if ((ws[i].targets || []).indexOf('space') >= 0) return true;
    return false;
  }
  // 仅比较“形态能打到谁/能占哪/移动”，忽略威胁与掩体差异——防止 AI 把“空中高度免疫”当换形态收益。
  function formValueNeutral(ctx, probe, apBudget) {
    if (!(apBudget > 0)) apBudget = 0;
    var ev0 = evalHex(ctx, probe, probe.x, probe.y, probe.facing, apBudget, true, true);
    var bestVal = ev0.base + ev0.offense;
    if (apBudget >= 1 && probe.move > 0) {
      var pred = predictReach(ctx, probe);
      var reach = pred.reach;
      if (reach.length) {
        var needArc = ctx.rules.facingArcs !== false && probe.arc < 360;
        var cands = [];
        for (var i = 0; i < reach.length; i++) {
          var h = reach[i];
          var f = probe.facing;
          var k = cellKey(h.x, h.y);
          if (needArc && pred.prevDir[k] != null) f = pred.prevDir[k];
          cands.push({ x: h.x, y: h.y, facing: f, cheap: cheapScore(ctx, probe, h.x, h.y) });
        }
        cands.sort(function (a, b) { return b.cheap - a.cheap || a.y - b.y || a.x - b.x; });
        if (cands.length > 8) cands = cands.slice(0, 8);
        for (var j = 0; j < cands.length; j++) {
          var ev = evalHex(ctx, probe, cands[j].x, cands[j].y, cands[j].facing, apBudget - 1, true, true);
          var v = ev.base + ev.offense;
          if (v > bestVal + 1e-9) bestVal = v;
        }
      }
    }
    return bestVal;
  }
  // 目标战场是轨道战场且己方未掌握制轨：给“去轨道”的额外价值（多领域单位可带 orbitPower / 打太空）。
  function orbitBonusFor(state, side, arena, probe) {
    if (!arena || (arena.type !== 'orbit' && arena.type !== 'space')) return 0;
    var ctl = WG.getOrbitalControl(state);
    if (ctl.side === side) return 0;
    var e = other(side, state);
    var canHitSpace = targetsSpace(probe);
    var orbP = probe.orbitPower || 0;
    if (!canHitSpace && orbP <= 0) return 0;
    var bonus = 6;
    var deficit = (ctl.power[e] || 0) - (ctl.power[side] || 0);
    if (deficit > 0) bonus += Math.min(8, deficit * 1.2);
    if (canHitSpace) bonus += 6;
    bonus += Math.min(4, orbP * 1.5);
    if (probe.deepStrike) bonus += 4; // v0.9：天使轨道突袭加权（所有舰产残骸 + 陨星 40/24/12 + orbitPower2）
    return bonus;
  }
  // 太空形态在轨道战场的合法落点（逐级单位“先升空再入太空”两步走的第二步用）。
  function spaceCanPlace(state, arena, x, y, unit) {
    if (hasFootprintSupport(unit)) {
      // v0.7：space 转场目标 —— footprint 全部界内且不与同层（space）其他单位 cell 重叠（排除自己）。
      var cells = placementCells(unit, x, y, placementMode || 'axial');
      var occ = buildOccupancy(arena, unit.uid);
      var lay = layerOfDomain('space');
      for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (!WG.inBounds(arena, c.x, c.y)) return false;
        if (occ[occKey(lay, c.x, c.y)]) return false;
      }
      return true;
    }
    if (!WG.inBounds(arena, x, y)) return false;
    var others = 0, cnt = 0;
    for (var j = 0; j < arena.units.length; j++) {
      var u = arena.units[j];
      if (u.uid === unit.uid || u.x !== x || u.y !== y) continue;
      if (u.side !== unit.side) return false;
      others += (u.size || 1); cnt++;
    }
    var mode = state.rules.stackingMode;
    if (mode === 'single') return cnt === 0;
    if (mode === 'unlimited') return true;
    return others + (unit.size || 1) <= state.rules.hexCapacity;
  }
  function spaceSwitchOptions(state, unit) {
    var out = [];
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var aid = state.arenaOrder[i];
      var arena = state.arenas[aid];
      if (arena.type !== 'orbit' && arena.type !== 'space') continue;
      if (unit.arenaId === aid) continue; // 同战场内不存在 space 换形态
      var targets = [];
      for (var y = 0; y < arena.height; y++) {
        for (var x = 0; x < arena.width; x++) {
          if (spaceCanPlace(state, arena, x, y, unit)) targets.push({ x: x, y: y });
        }
      }
      if (targets.length) out.push({ toDomain: 'space', arenaId: aid, sameArena: false, targets: targets });
    }
    return out;
  }
  // 评估一次跨战场转场（落到目标战场任意合法格后，下一次激活能做什么）。
  function evalCrossOption(state, ctx, unit, w, option) {
    var targetCtx = buildCtx(state, ctx.side, w, option.arenaId);
    var rules = state.rules;
    var crossOv = Object.assign({
      arenaId: option.arenaId,
      weaponUsed: unit.weapons.map(function () { return false; }),
      ap: 0,
      nextMeleeDiscount: 0 // v0.27：转场是行动、且落点是下一次激活 → 不带移动折扣
    }, formOverrides(unit, option.toDomain, rules));
    // v0.4 下降：从 space 降到 ground/air 本轮视为 descending（antiAir 可打我、取不到掩体）→ 评估落点时计入。
    if (unit.domain === 'space' && option.toDomain !== 'space') { crossOv.descending = true; crossOv.descendingRound = state.round; }
    var probe = probeForm(unit, crossOv);
    var apFull = maxAPForUnit(probe, rules);
    if (apFull <= 0) return null;
    var cands = [];
    for (var i = 0; i < option.targets.length; i++) {
      var t = option.targets[i];
      probe.x = t.x; probe.y = t.y; // 让 objectiveScore 的“自己是否已在该据点”判断按目标落点算
      cands.push({ x: t.x, y: t.y, cheap: cheapScore(targetCtx, probe, t.x, t.y) });
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) { return b.cheap - a.cheap || a.y - b.y || a.x - b.x; });
    if (cands.length > 8) cands = cands.slice(0, 8);
    var orbitBonus = orbitBonusFor(state, ctx.side, targetCtx.arena, probe);
    var factor = (state.arenaOrder.indexOf(option.arenaId) > state.phaseIndex) ? 1.0 : 0.62;
    var deep = !!unit.deepStrike;
    if (deep) factor = Math.max(factor, 0.85); // v0.9：轨道突袭不在未来阶段时也保留较高价值
    // v0.40：天使落点若与原地残骸同战场相邻 → 计入星陨之手（1AP、40/24/12 半径3）的期望价值；无 token
    var wreckGain = 0;
    if (probe.orbitalReaction && (probe.abilities || []).indexOf('apex_wreck_push') >= 0) {
      var wpAb = state.content.abilities && state.content.abilities.apex_wreck_push;
      if (wpAb) {
        var wpProbe = probeForm(probe, { ap: apFull });
        if (wpProbe.arenaId == null) wpProbe.arenaId = option.arenaId;
        var wr = bestWreckPush(targetCtx, wpProbe, { id: 'apex_wreck_push', ability: wpAb });
        if (wr && wr.value > 0) wreckGain = wr.value;
      }
    }
    // v0.9：轨道突袭额外价值（敌舰=舰骸标记/制轨/高价值目标）；有存活天使时任意舰死都给 token
    var shipBonus = 0;
    var deepShipVP = 0;
    if (deep && targetCtx.arena.type === 'orbit') {
      var ships = 0;
      for (var ei2 = 0; ei2 < targetCtx.enemies.length; ei2++) {
        var en2 = targetCtx.enemies[ei2];
        if (en2.domain === 'space' && en2.wreckOnDeath !== false) ships++;
        if (en2.domain === 'space' && (en2.shipKillVP || 0) > 0) deepShipVP += en2.shipKillVP;
      }
      if (ships > 0) shipBonus = Math.min(12, 3 + ships * 2.5);
      // v0.37：斩首高价值舰（巡洋3/航母2/天谴者1）额外收益；船 VP 也计入落点价值
      if (deepShipVP > 0) shipBonus += Math.min(18, deepShipVP * 4);
    }
    var best = null;
    for (var j = 0; j < cands.length; j++) {
      var c = cands[j];
      probe.x = c.x; probe.y = c.y;
      // 跨战场转场后是下一次激活（无移动折扣）；discountOverride=0。
      var ev = evalHex(targetCtx, probe, c.x, c.y, unit.facing, apFull, true, false, null, 0);
      var objGain = objectiveScore(targetCtx, probe, c.x, c.y);
      if (!(ev.offense > 3 || orbitBonus > 4 || objGain > 6 || wreckGain > 10 || shipBonus > 0)) continue;
      // v0.37：天使斩首优先——即使落点被敌方警戒覆盖，也给“突破/斩首”加成，不让安全权重压过船 VP 收益
      var decapBonus = 0;
      if (deep && targetCtx.arena.type === 'orbit' && deepShipVP > 0) {
        decapBonus = Math.min(10, 2 + deepShipVP * 2);
        if (targetCtx.hasOverwatch) {
          var owD = buildOverwatchDanger(targetCtx, probe, [{ x: c.x, y: c.y }]);
          var owSum = 0;
          for (var owI = 0; owI < owD.length; owI++) {
            var owV = owD[owI][cellKey(c.x, c.y)] || 0;
            if (owV > owSum) owSum = owV;
          }
          decapBonus += Math.min(10, owSum * 0.8);
        }
      }
      var raw = ev.base + ev.offense + orbitBonus + shipBonus + wreckGain + decapBonus;
      var value = raw * factor;
      if (!best || value > best.value + 1e-9) {
        best = { value: value, option: option, target: { arenaId: option.arenaId, x: c.x, y: c.y }, raw: raw, orbitBonus: orbitBonus, factor: factor, offense: ev.offense, objective: objGain };
      }
    }
    return best;
  }
  function probeForm(unit, overrides) {
    return Object.assign({}, unit, overrides || {});
  }
  // 当前激活是否“闲着”：没有可打的攻击、没有值得的移动/跃迁/技能。
  function isIdleForSwitch(state, ctx, unit, w) {
    var pairs = actualAttackPairs(state, ctx, unit);
    if (sumPairs(pairs, unit.ap, pairsDiscount(pairs)) > 0.5) return false;
    var curBase = evalHex(ctx, unit, unit.x, unit.y, unit.facing, 0, true).base;
    var miI = moveInfoOf(state, unit);
    if (unitMoveOf(unit) > 0 && miI && miI.ok && miI.canAfford) { // v0.26：移动耗 AP（舰首移免费）；可多次移动
      var mv = bestMove(ctx, unit, unit.ap - (miI.cost || 0));
      if (mv && mv.value > curBase + 5) return false;
    }
    var legal = WG.getLegalAbilities(state, unit.uid);
    for (var i = 0; i < legal.length; i++) {
      var info = legal[i];
      if (!info.ok) continue;
      var ab = info.ability || {};
      if (ab.effect === 'heal') {
        if (healValue(ctx, unit, ab) > 0) return false;
      } else if (ab.effect === 'boardShip') {
        return false; // v0.20：能跳帮就不是“闲着”
      } else if (ab.effect === 'markTarget') {
        var mkv = bestMarkTarget(ctx, unit, info, ab);
        if (mkv && mkv.value >= abilityThreshold(ctx, ab)) return false; // v0.41：值得标记就不是“闲着”
      } else if (ab.effect === 'rangeDebuff') {
        var sjv = bestSpiritJam(ctx, unit, info, ab);
        if (sjv && sjv.value >= abilityThreshold(ctx, ab)) return false; // v0.43：值得精神干扰就不是“闲着”
      } else if (ab.effect === 'sabotage') {
        var sbv = bestSabotage(ctx, unit, info, ab);
        if (sbv && sbv.value >= abilityThreshold(ctx, ab)) return false;
      } else if (ab.effect === 'strike' || ab.effect === 'wreckPush' || ab.effect === 'orbitalLaser') {
        // 烟幕（0 伤地形技）只有在真的值得丢时才不算“闲着”；否则不影响转场判断。
        if (ab.effect === 'strike' && isSmokeAbility(ctx, ab)) {
          var sv = bestSmoke(ctx, unit, info, ab);
          if (sv && sv.value >= smokeThreshold(ctx, ab)) return false;
          continue;
        }
        if (ab.effect === 'orbitalLaser') {
          var lv = bestOrbitalLaser(ctx, unit, info, ab);
          if (lv && lv.value >= abilityThreshold(ctx, ab)) return false;
          continue;
        }
        return false;
      } else if (ab.effect === 'blink') {
        var bv = bestBlink(ctx, unit, info);
        if (bv && bv.value > curBase + 5) return false;
      } else if (ab.effect === 'teleportShot') {
        // v0.63：有值得打的瞬移弹目标就不是“闲着”（不转场/不等）。
        var tvI = bestTeleportShot(ctx, unit, info, ab);
        if (tvI && tvI.value >= abilityThreshold(ctx, ab)) return false;
      }
    }
    return true;
  }
  // 返回 { steps:[{toDomain, target, cross}], summary } 或 null。
  function maybeDomainSwitch(state, ctx, unit, w, opts) {
    if (!isMultiDomain(unit)) return null;
    if (unit.mission) return null; // v0.6：临时任务单位（护航/拦截）留在遭遇战战场，不转场
    // v0.52：同一次激活已经转场过 → 不再转场（防止 0AP 转场在轨道/战区/形态间来回往返卡进度；要转下一轮再转）
    if (unit.switchedThisActivation) return null;
    // v0.46/0.51：被敌方轨道激光锁定 → 先用星跃断光束（不让转场抢走这个选择）
    if (beamThreatFor(ctx, unit) > 0) return null;
    if (typeof WG.getDomainSwitches !== 'function') return null;
    var sw = safeSwitchInfo(state, unit);
    if (!sw) return null;
    var deep = !!unit.deepStrike;
    var hunt = false; // v0.57：圣骑不再跨域追猎天使；只在正常 idle/深打需求时转场
    var idle = isIdleForSwitch(state, ctx, unit, w);
    if (!idle && !deep && !hunt) return null; // v0.9：deepStrike（Angel）非空闲也评估跨层；v0.26 圣骑同理
    // v0.69：本战场还有活着的天谴者时，天使不换场/不转形态去别处——先消灭跨战场轨道支援（保护队友）；
    // 也避免刚打两下就飞走导致 0 死；天谴者清掉后 deepStrike 换场照旧。
    if (unit.orbitalReaction) {
      for (var hbi = 0; hbi < (ctx.enemies || []).length; hbi++) {
        var hbe = ctx.enemies[hbi];
        if (hbe && hbe.templateId === 'concord_harbinger' && hbe.hp > 0) return null;
      }
    }
    // v0.50：地面天使之羽先在地面打，不要开局 AP4 就 0 成本转场把整轮 4AP 浪费掉；
    // 只有已经用掉至少 2AP（或残血/被明显威胁/地面没敌人）才允许转场去升空逃离。
    if (unit.templateId === 'apex_vanguard' && unit.domain === 'ground') {
      var apA = unit.ap || 0;
      var evA = evalHex(ctx, unit, unit.x, unit.y, unit.facing, 0, true);
      var threatA = evA && evA.threat ? evA.threat : 0;
      var lowA = unit.hp <= (unit.maxHp || 1) * 0.75;
      var noEnemyA = !(ctx.enemies && ctx.enemies.length);
      // 只在已经打出一半行动点（≤2）、残血或地面没敌人时才走；单纯移动后仍不逃（避免 AP3 就转场）。
      if (apA > 2 && !lowA && !noEnemyA) return null;
      void threatA;
    }
    // v0.40：与原地残骸同战场相邻且有价值 → 先用星陨之手（1AP、无 token）；不要为了跨层/斩首把残骸留着
    if (deep && (unit.ap || 0) >= 1) {
      var wab0 = state.content.abilities && state.content.abilities.apex_wreck_push;
      if (wab0) {
        var wr0 = bestWreckPush(ctx, unit, { id: 'apex_wreck_push', ability: wab0 });
        if (wr0 && wr0.value > 0) return null;
      }
    }
    var rules = state.rules;
    var curBase = evalHex(ctx, unit, unit.x, unit.y, unit.facing, 0, true).base;

    // 1) 直接跨战场（rapidSwitch 可直切；或处于太空/空中时可跨）
    var bestCross = null;
    for (var i = 0; i < sw.options.length; i++) {
      var o = sw.options[i];
      if (o.sameArena) continue;
      // v0.61：残血天使不主动落地（ground）送集火；留轨道/空中或转回太空保命优先。
      if (unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * 0.75 && o.toDomain === 'ground') continue;
      var r = evalCrossOption(state, ctx, unit, w, o);
      if (r && (!bestCross || r.value > bestCross.value + 1e-9)) bestCross = r;
    }
    if (bestCross) {
      // v0.9：deepStrike 与当前最佳动作比（跨层会结束激活）；非 deep 保持旧门槛
      var deepPass = (deep || hunt)
        ? (opts && opts.bestVal != null ? (bestCross.value > opts.bestVal + 4 && bestCross.value >= 14) : (bestCross.value >= curBase + 10 && bestCross.value >= 14))
        : (bestCross.value >= curBase + 10 && bestCross.value >= 14);
      // v0.61：残血天使在地面时，强制优先跨回太空/空中脱离（“回太空”保命），不再被攻击价值留住。
      if (unit.templateId === 'apex_vanguard' && unit.domain === 'ground' && unit.hp <= (unit.maxHp || 1) * 0.75) {
        deepPass = deepPass || (bestCross.value > 0);
      }
      if (deepPass) return { steps: [{ toDomain: bestCross.option.toDomain, target: bestCross.target, cross: true }], value: bestCross.value };
    }
    // v0.26：非空闲的圣骑（地面）→ 逐级 地→空→空（两步转域）追猎轨道 Angel；与当前最佳动作比
    if (!idle && hunt && unit.domain === 'ground' && (unit.domains || []).indexOf('space') >= 0) {
      var sOptsH = spaceSwitchOptions(state, unit);
      var bestSH = null;
      for (var hi = 0; hi < sOptsH.length; hi++) {
        var hr = evalCrossOption(state, ctx, unit, w, sOptsH[hi]);
        if (hr && (!bestSH || hr.value > bestSH.value + 1e-9)) bestSH = hr;
      }
      // v0.56：轨道有天使且帝国未失制轨 → 圣骑优先逐级上天追猎（哪怕地面还有普通目标可打）；
      // 之前要求 value≥14 且 > 当前最佳+4，导致 100 出场 53 阵亡却几乎不上天。
      var palHuntOrbit = false;
      if (bestSH && bestSH.target && bestSH.target.arenaId) {
        var palTA = state.arenas[bestSH.target.arenaId];
        if (palTA) {
          for (var pai = 0; pai < palTA.units.length; pai++) {
            var pau = palTA.units[pai];
            if (pau && pau.side !== unit.side && pau.hp > 0 && pau.orbitalReaction) { palHuntOrbit = true; break; }
          }
        }
      }
      var palCanHunt = palHuntOrbit;
      try {
        if (typeof WG.getOrbitalControl === 'function') {
          var ocP = WG.getOrbitalControl(state);
          if (ocP && ocP.side && ocP.side !== unit.side) palCanHunt = false; // 敌控轨时不硬闯
        }
      } catch (eOC) { /* ignore */ }
      if (bestSH && ((bestSH.value >= 14 && (!opts || opts.bestVal == null || bestSH.value > opts.bestVal + 4)) || (palCanHunt && bestSH.value > 0))) {
        return { steps: [{ toDomain: 'air', target: null, cross: false }, { toDomain: 'space', target: bestSH.target, cross: true }], value: bestSH.value };
      }
    }
    if (!idle) return null; // 非空闲只给 deepStrike/圣骑跨层机会，不做同战场换形态

    // 2) 同战场换形态（地面战场内 ground ↔ air）
    var sameOpts = [];
    for (var j = 0; j < sw.options.length; j++) if (sw.options[j].sameArena) sameOpts.push(sw.options[j]);
    if (sameOpts.length) {
      var curNeutral = formValueNeutral(ctx, unit, unit.ap);
      for (var k = 0; k < sameOpts.length; k++) {
        var so = sameOpts[k];
        var to = so.toDomain;
        // 换形态是一次行动 → 消耗掉移动后的近战折扣（v0.27）：新形态 probe 不带折扣。
        var probe = probeForm(unit, Object.assign(formOverrides(unit, to, rules), { nextMeleeDiscount: 0 }));
        probe.weaponUsed = unit.weaponUsed; // 同一次激活：保留已用武器
        var apAfter = unit.ap - (sw.cost || 0);
        if (to === 'air') apAfter = Math.min(apAfter, maxAPForUnit(probe, rules));
        if (apAfter > 0) {
          var v = formValueNeutral(ctx, probe, apAfter);
          if (v > curNeutral + 6) {
            return { steps: [{ toDomain: to, target: null, cross: false }], value: v };
          }
          // 逐级单位（拟造圣骑）：地面 → 空中 → 太空 两步走；只有确实有轨道收益才做
          if (to === 'air' && unit.domain === 'ground' && (unit.domains || []).indexOf('space') >= 0) {
            var hasDirectSpace = false;
            for (var q = 0; q < sw.options.length; q++) if (!sw.options[q].sameArena && sw.options[q].toDomain === 'space') hasDirectSpace = true;
            if (!hasDirectSpace) {
              var spaceOpts = spaceSwitchOptions(state, unit);
              var bestSpace = null;
              for (var m = 0; m < spaceOpts.length; m++) {
                var rr = evalCrossOption(state, ctx, unit, w, spaceOpts[m]);
                if (rr && (!bestSpace || rr.value > bestSpace.value + 1e-9)) bestSpace = rr;
              }
              if (bestSpace && bestSpace.value >= curBase + 10 && bestSpace.value >= 14) {
                return {
                  steps: [{ toDomain: 'air', target: null, cross: false }, { toDomain: 'space', target: bestSpace.target, cross: true }],
                  value: bestSpace.value
                };
              }
            }
          }
        } else {
          // 换形态会把 AP 用光（例如圣骑在空中只剩 1 AP）：只有“落地后下一阶段更有用”才落地
          var fullNew = formValueNeutral(ctx, probe, maxAPForUnit(probe, rules));
          var fullCur = formValueNeutral(ctx, unit, maxAPForUnit(unit, rules));
          if (fullNew > 5 && fullNew >= fullCur - 2) {
            return { steps: [{ toDomain: to, target: null, cross: false }], value: fullNew };
          }
        }
      }
    }
    return null;
  }

  // ================================================================ 技能估值
  function abilityThreshold(ctx, ab) {
    var cp = ab.cpCost || 0;
    var base = ab.effect === 'wreckPush' ? (10 + cp * 8) : (7 + cp * 11);
    return base / (0.65 + 0.55 * ctx.w.ability);
  }
  // v0.63：天堂航空「瞬移弹」（teleportShot）——直接 HP 伤害，无视盾/甲。
  // v0.67：受步兵单发上限影响（除非旧内容显式 ignoreInfantryCap:true）；射程变短后只信引擎 getAbilityTargets。
  // 目标只信引擎 getAbilityTargets；按期望直接 HP 伤害×worth + 击杀奖励 + 通用目标权重估值。
  function bestTeleportShot(ctx, unit, info, ab) {
    var state = ctx.state;
    var targets = [];
    try { targets = WG.getAbilityTargets(state, unit.uid, info.id) || []; } catch (e) { return null; }
    if (!targets.length) return null;
    var dmg = Number(ab && ab.damage);
    if (!(dmg > 0)) dmg = 8;
    var best = null;
    for (var i = 0; i < targets.length; i++) {
      var tb = targets[i];
      if (!tb || !tb.targetUid) continue;
      var t = WG.getUnit(state, tb.targetUid);
      if (!t || t.hp <= 0 || t.boarded || t.arenaId !== unit.arenaId) continue;
      var hpLoss = Math.min(dmg, t.hp); // 直接 HP：不扣盾、不扣甲；v0.67 起受步兵 cap
      if (ab.ignoreInfantryCap !== true && t.infantry) {
        var tpCap = t.infantryDamageCap != null ? t.infantryDamageCap : 12;
        if (tpCap > 0) hpLoss = Math.min(hpLoss, tpCap);
      }
      if (!(hpLoss > 0)) continue;
      var worth = worthOf(ctx, t);
      var v = hpLoss * worth;
      if (hpLoss >= t.hp) v += killBonusValue(ctx, unit, t, 1);
      v += v08TargetBonus(ctx, unit, t, null);
      if (!best || v > best.value + 1e-9) {
        best = { value: v, target: { arenaId: t.arenaId, x: t.x, y: t.y, targetUid: t.uid }, hpLoss: hpLoss, kills: hpLoss >= t.hp };
      }
    }
    return best;
  }
  // v0.64：安妮「8号」列车环——以安妮锚点为中心、距离恰好 radius 的环上所有单位（敌我皆伤）。
  // 只有环上有敌人且收益率>0 才用；绝不在只有友军/无目标时浪费。
  function bestTrainRing(ctx, unit, info, ab) {
    var radius = Number(ab && ab.radius) || 4;
    var dmg = Number(ab && ab.damage) || 8;
    var enemyW = 0, allyW = 0, enemyN = 0, allyN = 0;
    var arena = ctx.arena;
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (!u || u.uid === unit.uid || u.hp <= 0 || u.boarded) continue;
      var cells = unitCellsNow(u), on = false;
      for (var ci = 0; ci < cells.length; ci++) {
        if (WG.hexDistance(cells[ci].x, cells[ci].y, unit.x, unit.y) === radius) { on = true; break; }
      }
      if (!on) continue;
      var d = Math.min(dmg, u.hp) * worthOf(ctx, u);
      if (u.side === unit.side) { allyW += d; allyN++; } else { enemyW += d; enemyN++; }
    }
    if (enemyN <= 0) return null;
    // 敌我皆伤：友军权重打折后要仍为正；环持续2轮，给一点封锁/走位收益。
    var value = enemyW - allyW * 1.25 + enemyN * 2;
    if (!(value > 0)) return null;
    return { value: value, target: { arenaId: unit.arenaId, x: unit.x, y: unit.y }, enemies: enemyN, allies: allyN };
  }
  // v0.64：安妮「35号」护伞——不满血/受威胁时开；满血无威胁不浪费。
  function bestUmbrella(ctx, unit, info, ab) {
    if (unit.templateId !== 'railway_annie') return null;
    var incoming = 0;
    try { incoming = incomingDamageValue(ctx, unit, unit); } catch (e) { incoming = 0; }
    var missing = Math.max(0, (unit.maxHp || 0) - (unit.hp || 0));
    if (missing <= 0 && incoming <= 1) return null;
    if (unit.hp >= (unit.maxHp || 1) && incoming <= 1) return null;
    var worth = worthOf(ctx, unit);
    var heal = Math.min(ab && ab.heal != null ? Number(ab.heal) : 10, missing);
    var v = heal * worth + incoming * 0.6;
    if (unit.hp <= (unit.maxHp || 1) * 0.6) v += 10;
    if (ab && ab.hpRegen) v += Math.min(6, Number(ab.hpRegen)) * 0.8;
    return { value: v, target: { arenaId: unit.arenaId, x: unit.x, y: unit.y } };
  }
  // v0.64：安妮「52号」布道（魅惑）——只信引擎 getSermonPreview；blocked 时绝不施放（失败会给敌方步兵送冲锋VP）。
  function bestSermon(ctx, unit, info, ab) {
    if (unit.templateId !== 'railway_annie') return null;
    if (typeof WG.getSermonPreview !== 'function') return null;
    var pv = null;
    try { pv = WG.getSermonPreview(ctx.state, unit.uid); } catch (e) { pv = null; }
    if (!pv || pv.blocked || !pv.targets || !pv.targets.length) return null;
    var sum = 0, n = 0;
    for (var i = 0; i < pv.targets.length; i++) {
      var t = WG.getUnit(ctx.state, pv.targets[i].uid);
      if (!t || t.hp <= 0) continue;
      sum += worthOf(ctx, t); n++;
    }
    if (!n) return null;
    // 魅惑1轮：拿走敌方一回合 + 制造火力/站位差；未 blocked 且 targets>0 就施放（5目标点地图的跑点价值也不能压过2AP控场）。
    // 给强底分，确保“预览有可魅惑目标”时优先 52；blocked/无目标仍是 null。
    var value = sum * 1.2 + n * 6 + 200;
    return { value: value, target: { arenaId: unit.arenaId, x: unit.x, y: unit.y }, targets: pv.targets };
  }
  // ================================================================ v0.5 轨道 AoE（damageByDistance / footprint / 天使反应）
  function groundArenaIds(state) {
    var out = [];
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var a = state.arenas[state.arenaOrder[i]];
      if (a.type !== 'orbit' && a.type !== 'space') out.push(a.id);
    }
    return out;
  }
  // 目标（锚点 px,py）受到的敌方围猎光环削减（与引擎 _evasionAuraPenalty 同口径：按目标锚点）。
  function auraPenaltyForAnchor(ctx, targetSide, px, py) {
    return auraPenaltyAt(ctx, other(targetSide, ctx.state), px, py, null);
  }
  // 天使轨道反应步数：有效闪避 = max(0, evasion − suppression×suppressionPenalty − 围猎光环)；步数 = floor(eff/10)，上限 3。
  // v0.30：压制每层 5→8，因此压制项按 rules.suppressionPenalty 动态算（不再写死 ×5）。
  function reactionStepsAt(ctx, u, px, py) {
    var suppPen = ctx.rules.suppressionPenalty == null ? 5 : ctx.rules.suppressionPenalty;
    var ev = unitEvasionOf(u); // v0.14 分域闪避
    if (u.evasionDebuffUntil != null && ctx.state.round <= u.evasionDebuffUntil) ev = Math.floor(ev * 0.5); // v0.8 透支后半闪避
    if (u.infiltrator && coLocatedInfantryOf(ctx, u, px, py)) ev = Math.floor(ev * 0.4); // v0.12 同格缠斗
    var eff = Math.max(0, ev - (u.suppression || 0) * suppPen - auraPenaltyForAnchor(ctx, u.side, px, py));
    return Math.min(3, Math.floor(eff / 10));
  }
  // 在 posMap/occ 上模拟引擎的轨道反应移动（贪心远离中心；顺序=arena.units；只动 orbitalReaction 且在半径内的单位）。
  function simulateReactions(ctx, arena, centerX, centerY, radius, posMap, occ, hpMap) {
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      if (!u.orbitalReaction) continue;
      if (hpMap && hpMap[u.uid] != null && hpMap[u.uid] <= 0) continue;
      var p = posMap[u.uid] || { x: u.x, y: u.y };
      if (unitMinDistAt(u, p.x, p.y, centerX, centerY) > radius) continue;
      var steps = reactionStepsAt(ctx, u, p.x, p.y);
      if (!(steps > 0)) continue;
      // 从 occ 里拿掉自己（引擎 _canPlaceFootprint 排除自己）；v0.7 occ 按层存
      var rLayer = layerOfDomain(u.domain);
      var curCells = unitCellsAt(u, p.x, p.y);
      for (var ci = 0; ci < curCells.length; ci++) delete occ[occKey(rLayer, curCells[ci].x, curCells[ci].y)];
      for (var s = 0; s < steps; s++) {
        var curD = unitMinDistAt(u, p.x, p.y, centerX, centerY);
        var best = null, bestD = curD;
        for (var d = 0; d < 6; d++) {
          var nb = WG.neighbor(p.x, p.y, d);
          if (!WG.inBounds(arena, nb.x, nb.y)) continue;
          var nd = cellsMinDistToHex(unitCellsAt(u, nb.x, nb.y), centerX, centerY);
          if (nd <= bestD) continue;
          if (!footprintPlaceOK(ctx, arena, nb.x, nb.y, u, u.domain, occ)) continue;
          best = nb; bestD = nd;
        }
        if (!best) break;
        p = { x: best.x, y: best.y };
      }
      posMap[u.uid] = p;
      var ncells = unitCellsAt(u, p.x, p.y);
      for (var ni = 0; ni < ncells.length; ni++) occ[occKey(rLayer, ncells[ni].x, ncells[ni].y)] = u.side;
    }
    return posMap;
  }
  // 一次 strike（v0.5：damageByDistance + footprint min 格距 + 无差别 + 反应移动模拟）的净价值。
  function strikeValueV05(ctx, arena, casterSide, cx, cy, ab) {
    var radius = ab.radius != null ? ab.radius : 0;
    var td = (Array.isArray(ab.targetDomains) && ab.targetDomains.length) ? ab.targetDomains : null;
    var affects = ab.affects || 'enemies';
    var dmgByDist = Array.isArray(ab.damageByDistance) ? ab.damageByDistance : [];
    var pos = {}, occ = {}, hp = {};
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      pos[u.uid] = { x: u.x, y: u.y };
      hp[u.uid] = u.hp;
      var cs = unitCellsNow(u);
      var ulayer = layerOfDomain(u.domain);
      for (var j = 0; j < cs.length; j++) occ[occKey(ulayer, cs[j].x, cs[j].y)] = u.side;
    }
    // 引擎在 (requiresOrbitalControl || damageByDistance) && !noOrbitalReaction 时先做轨道反应；
    // v0.7 战略支援 noOrbitalReaction=true → 不触发天使规避。
    if (!ab.noOrbitalReaction) simulateReactions(ctx, arena, cx, cy, radius, pos, occ, hp);
    var total = 0;
    for (var k = 0; k < arena.units.length; k++) {
      var t = arena.units[k];
      var p = pos[t.uid];
      var md = unitMinDistAt(t, p.x, p.y, cx, cy);
      if (md > radius) continue;
      if (td && td.indexOf(t.domain) < 0) continue;
      if (affects === 'enemies' && t.side === casterSide) continue;
      if (affects === 'allies' && t.side !== casterSide) continue;
      var dmg = dmgByDist[Math.min(md, dmgByDist.length - 1)] || 0;
      // 无差别：友军按负价值 ×1.6 计入；净值不为正不选。
      total += strikeDamageValue(ctx, t, dmg, t.side === casterSide ? -1.6 : 1);
    }
    return total;
  }
  function bestStrikeV05(ctx, unit, ab) {
    var state = ctx.state;
    if (ab.requiresOrbitalControl && orbitalDisabledFor(state, unit.side)) return null; // v0.6：轨道节点损失 → 不可用
    // v0.46：轨道上存活敌方 Angel（AP≥1）会拦截轰炸（无伤害/无弹坑）；不把要施放的轰炸估成正价值
    if (ab.requiresOrbitalControl && ab.effect === 'strike' && orbitalBombardInterceptor(state, unit)) return null;
    // v0.7：来源限制（战略火力支援只能从战区层施放；目标仍可 anyGround 打战区/战术）
    if (ab.sourceArenaType) {
      var srcArena = state.arenas[unit.arenaId];
      if (!srcArena || srcArena.type !== ab.sourceArenaType) return null;
    }
    var anyGround = ab.targetArena === 'anyGround';
    var radius = ab.radius != null ? ab.radius : 0;
    var range = ab.range != null ? ab.range : 99;
    var minR = ab.minRange || 0;
    var td = (Array.isArray(ab.targetDomains) && ab.targetDomains.length) ? ab.targetDomains : null;
    var affects = ab.affects || 'enemies';
    var arenaIds = anyGround ? groundArenaIds(state) : [unit.arenaId];
    var best = null;
    for (var ai = 0; ai < arenaIds.length; ai++) {
      var aid = arenaIds[ai], arena = state.arenas[aid];
      if (!arena) continue;
      for (var y = 0; y < arena.height; y++) {
        for (var x = 0; x < arena.width; x++) {
          if (!anyGround) {
            var dd = WG.hexDistance(unit.x, unit.y, x, y);
            if (dd < minR || dd > range) continue;
          }
          // 快速筛选：初始位置下半径内没有“可受伤”单位 → 价值 ≤0，跳过（反应只会远离中心）。
          // v0.48：中心格必须落在至少一个敌方单位占格上（不能打无人空地/只在边缘蹭）；避免浪费轨道火力。
          var near = false, centerEnemy = false;
          for (var ui = 0; ui < arena.units.length; ui++) {
            var uu = arena.units[ui];
            if (td && td.indexOf(uu.domain) < 0) continue;
            if (affects === 'enemies' && uu.side === unit.side) continue;
            if (affects === 'allies' && uu.side !== unit.side) continue;
            var umdS = unitMinDistToHex(uu, x, y);
            if (umdS <= radius) near = true;
            if (umdS === 0 && uu.side !== unit.side && uu.hp > 0) centerEnemy = true;
          }
          if (!near || !centerEnemy) continue;
          var v = strikeValueV05(ctx, arena, unit.side, x, y, ab);
          // v0.13（engine C3ADDD19）：仅「轨道齐射」命中 Angel → +1CP（CP≈5 分）；联合火力网/电磁蜂群/战略支援不计。
          // v0.37：两种帝国轨道轰炸（旧 concord_orbital_strike / 天谴者 concord_harbinger_bombard）命中 Angel 都给 +1CP
          var cpStrike = !!(ab && (ab.id === 'concord_orbital_strike' || ab.id === 'concord_harbinger_bombard' || /轨道齐射|轨道轰炸/.test(ab.name || '')));
          if (unit.side === 'concord' && cpStrike) {
            for (var cbi = 0; cbi < arena.units.length; cbi++) {
              var cbu = arena.units[cbi];
              if (cbu.side !== 'apex' || !cbu.orbitalReaction || cbu.hp <= 0) continue;
              if (td && td.indexOf(cbu.domain) < 0) continue;
              if (unitMinDistToHex(cbu, x, y) <= radius) v += 5;
            }
          }
          if (!best || v > best.value + 1e-9) best = { value: v, target: { arenaId: aid, x: x, y: y } };
        }
      }
    }
    if (!best || best.value <= 0) return null;
    return best;
  }
  // v0.5 轨道激光：12/4 × duration（追踪目标锚点；反应模拟；友军也吃）；目标死亡则光束提前结束。
  function beamValueV05(ctx, target, ab) {
    var arena = ctx.state.arenas[target.arenaId];
    if (!arena) return 0;
    var radius = ab.radius != null ? ab.radius : 1;
    var duration = ab.duration != null ? Math.max(1, Math.floor(ab.duration)) : 3;
    var dmgByDist = (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) ? ab.damageByDistance : [12, 4];
    var td = (Array.isArray(ab.targetDomains) && ab.targetDomains.length) ? ab.targetDomains : ['ground'];
    var casterSide = ctx.side;
    var pos = {}, occ = {}, hp = {}, sh = {};
    for (var i = 0; i < arena.units.length; i++) {
      var u = arena.units[i];
      pos[u.uid] = { x: u.x, y: u.y };
      hp[u.uid] = u.hp; sh[u.uid] = u.shield || 0;
      var cs = unitCellsNow(u);
      var blayer = layerOfDomain(u.domain);
      for (var j = 0; j < cs.length; j++) occ[occKey(blayer, cs[j].x, cs[j].y)] = u.side;
    }
    var total = 0, targetUid = target.uid;
    for (var tick = 0; tick < duration; tick++) {
      if (!pos[targetUid] || hp[targetUid] <= 0) break;
      var cx = pos[targetUid].x, cy = pos[targetUid].y;
      simulateReactions(ctx, arena, cx, cy, radius, pos, occ, hp);
      cx = pos[targetUid].x; cy = pos[targetUid].y; // 追踪：中心跟着目标锚点
      for (var k = 0; k < arena.units.length; k++) {
        var t = arena.units[k];
        if (hp[t.uid] <= 0) continue;
        var p = pos[t.uid];
        var md = unitMinDistAt(t, p.x, p.y, cx, cy);
        if (md > radius) continue;
        if (td.indexOf(t.domain) < 0) continue;
        var dmg = dmgByDist[Math.min(md, dmgByDist.length - 1)] || 0;
        var blr = terrainLaserResist(ctx.content, arena, p.x, p.y); // v0.8 烟幕对光束每跳也 −75%
        if (blr > 0) dmg = Math.round(dmg * (1 - blr));
        if (!(dmg > 0)) continue;
        var absorbed = Math.min(sh[t.uid], dmg);
        sh[t.uid] -= absorbed;
        var rem = dmg - absorbed;
        var hpl = Math.min(hp[t.uid], Math.max(0, rem - (t.armor || 0)));
        var killed = (rem - (t.armor || 0)) >= hp[t.uid];
        hp[t.uid] -= hpl;
        var wv = worthOf(ctx, t);
        var val = hpl * wv + absorbed * wv * 0.3 + (killed ? wv * 1.8 : 0);
        total += (t.side === casterSide ? -1.6 : 1) * val;
      }
      if (hp[targetUid] <= 0) break; // 目标死亡 → 光束消散
    }
    return total;
  }
  function bestOrbitalLaser(ctx, unit, info, ab) {
    var state = ctx.state;
    if (ab.requiresOrbitalControl && orbitalDisabledFor(state, unit.side)) return null; // v0.6
    var anyGround = ab.targetArena === 'anyGround';
    var arenaIds = anyGround ? groundArenaIds(state) : [unit.arenaId];
    // v0.44：轨道激光只锁 targetDomains（地面+空中，不含轨道/太空）；缺省仍 ground
    var td = (Array.isArray(ab.targetDomains) && ab.targetDomains.length) ? ab.targetDomains : ['ground'];
    var best = null;
    for (var ai = 0; ai < arenaIds.length; ai++) {
      var aid = arenaIds[ai], arena = state.arenas[aid];
      if (!arena) continue;
      for (var ui = 0; ui < arena.units.length; ui++) {
        var t = arena.units[ui];
        if (t.side === unit.side || td.indexOf(t.domain) < 0) continue;
        var v = beamValueV05(ctx, t, ab);
        if (!best || v > best.value + 1e-9) best = { value: v, target: { arenaId: aid, x: t.x, y: t.y }, targetUid: t.uid };
      }
    }
    if (!best || best.value <= 0) return null;
    return best;
  }

  // 范围打击类（strike）：伤害确定、无命中判定。
  // v0.4：targetDomains（只结算这些领域的受击单位）、bonusVs（按模板加伤）、
  // friendlyFireWhen（半径内存在敌方·地面·该模板单位时 affects 视为 "all"，友军也吃；
  // 友军伤害按负价值 ×1.6 计入，净值不为正就不选）。旧字段组合下与原逻辑逐值一致。
  function bestStrike(ctx, unit, info) {
    var state = ctx.state, ab = info.ability || {};
    if (ab.requiresOrbitalControl && orbitalDisabledFor(state, unit.side)) return null; // v0.6
    if (ab.requiresOrbitalControl && ab.effect === 'strike' && orbitalBombardInterceptor(state, unit)) return null; // v0.46 轰炸拦截
    // v0.5：有 damageByDistance 走新衰减/无差别/反应路径；旧 v0.4 内容（无该字段）走旧路径。
    if (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) return bestStrikeV05(ctx, unit, ab);
    var anyGround = ab.targetArena === 'anyGround';
    var radius = ab.radius != null ? ab.radius : 0;
    var dmg = ab.damage != null ? ab.damage : 0;
    var range = ab.range != null ? ab.range : 99;
    var minR = ab.minRange || 0;
    var affects = ab.affects || 'enemies';
    var td = (Array.isArray(ab.targetDomains) && ab.targetDomains.length) ? ab.targetDomains : null;
    var bonusVs = (ab.bonusVs && typeof ab.bonusVs === 'object') ? ab.bonusVs : null;
    var fff = ab.friendlyFireWhen || null;
    var baseHitEnemies = affects === 'enemies' || affects === 'all';
    var baseHitAllies = affects === 'allies' || affects === 'all';
    if (!baseHitEnemies && !baseHitAllies && !fff) return null;
    var arenaIds;
    if (anyGround) {
      arenaIds = [];
      for (var i = 0; i < state.arenaOrder.length; i++) {
        var a = state.arenas[state.arenaOrder[i]];
        if (a.type !== 'orbit' && a.type !== 'space') arenaIds.push(a.id);
      }
    } else {
      arenaIds = [unit.arenaId];
    }
    function cellOK(arena, c) {
      if (!WG.inBounds(arena, c.x, c.y)) return false;
      if (!anyGround) {
        var dd = WG.hexDistance(unit.x, unit.y, c.x, c.y);
        if (dd < minR || dd > range) return false;
      }
      return true;
    }
    // 特批触发中心：半径内含敌方·地面·friendlyFireWhen 模板单位的中心 → 该中心 affects 视为 "all"。
    var triggered = null;
    if (fff) {
      triggered = {};
      for (var ta = 0; ta < arenaIds.length; ta++) {
        var tAid = arenaIds[ta], tArena = state.arenas[tAid];
        for (var tu = 0; tu < tArena.units.length; tu++) {
          var tv = tArena.units[tu];
          if (tv.side === unit.side || tv.domain !== 'ground' || tv.templateId !== fff) continue;
          var tcells = WG.hexesInRadius(tv.x, tv.y, radius);
          for (var tci = 0; tci < tcells.length; tci++) {
            var tc = tcells[tci];
            if (!cellOK(tArena, tc)) continue;
            triggered[tAid + ':' + tc.x + ':' + tc.y] = true;
          }
        }
      }
    }
    var centers = {};
    for (var ai = 0; ai < arenaIds.length; ai++) {
      var aid = arenaIds[ai];
      var arena = state.arenas[aid];
      for (var ui = 0; ui < arena.units.length; ui++) {
        var u = arena.units[ui];
        var isEnemy = u.side !== unit.side;
        if (td && td.indexOf(u.domain) < 0) continue; // 该领域不吃这次 strike
        if (isEnemy ? !(baseHitEnemies || fff) : !(baseHitAllies || fff)) continue;
        var dmgU = dmg + ((bonusVs && isNum(bonusVs[u.templateId])) ? bonusVs[u.templateId] : 0);
        var worth = worthOf(ctx, u);
        var sh = Math.min(u.shield || 0, dmgU);
        var rem = dmgU - sh;
        var armor = u.armor || 0;
        var hpLoss = Math.min(u.hp, Math.max(0, rem - armor));
        var kills = (rem - armor) >= u.hp;
        var unitVal = hpLoss * worth + sh * worth * 0.3 + (kills ? worth * 1.8 : 0);
        var sign = isEnemy ? 1 : -1.6;
        var cells = WG.hexesInRadius(u.x, u.y, radius);
        for (var ci = 0; ci < cells.length; ci++) {
          var c = cells[ci];
          if (!cellOK(arena, c)) continue;
          var k2 = aid + ':' + c.x + ':' + c.y;
          var trig = triggered ? !!triggered[k2] : false;
          var hitE = baseHitEnemies || trig;
          var hitA = baseHitAllies || trig;
          if (isEnemy ? !hitE : !hitA) continue;
          var e = centers[k2];
          if (!e) e = centers[k2] = { arenaId: aid, x: c.x, y: c.y, value: 0 };
          e.value += sign * unitVal;
        }
      }
    }
    var best = null;
    for (var kk in centers) {
      if (!Object.prototype.hasOwnProperty.call(centers, kk)) continue;
      var c2 = centers[kk];
      if (!best || c2.value > best.value + 1e-9) best = c2;
    }
    if (!best || best.value <= 0) return null;
    return { value: best.value, target: { arenaId: best.arenaId, x: best.x, y: best.y } };
  }
  function bestWreckPush(ctx, unit, info) {
    var state = ctx.state, ab = info.ability || {};
    if (ab.requiresWreckToken) {
      // v0.8 陨星之手：2AP / 0CP / anyGround / 需舰骸标记；半径 2 内敌方单位吃 11 伤（affects||enemies）
      if (!(unit.wreckTokens && unit.wreckTokens.length)) return null;
      if (unit.ap < (ab.apCost != null ? ab.apCost : 2)) return null;
      var wRadius = ab.impactRadius != null ? ab.impactRadius : 2;
      var wDmg = ab.damage != null ? ab.damage : 11;
      var wDbd = (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) ? ab.damageByDistance : null; // v0.9：[40,40,24,12]
      var wAffects = ab.affects || 'enemies';
      var wHitEnemies = wAffects === 'enemies' || wAffects === 'all';
      var wHitAllies = wAffects === 'allies' || wAffects === 'all';
      var wArenaIds = groundArenaIds(state);
      var wBest = null;
      for (var wai = 0; wai < wArenaIds.length; wai++) {
        var waid = wArenaIds[wai], wArena = state.arenas[waid];
        if (!wArena) continue;
        for (var wy = 0; wy < wArena.height; wy++) {
          for (var wx = 0; wx < wArena.width; wx++) {
            var wVal = 0, centerEnemyW = false;
            for (var wui = 0; wui < wArena.units.length; wui++) {
              var wu = wArena.units[wui];
              // v0.9：按 中心→单位最近格 的距离分档（引擎 _resolveWreckImpact 用 _hexToUnitMinDistance）
              var wmd = cellsMinDistToHex(unitCellsNow(wu), wx, wy);
              if (wmd > wRadius) continue;
              var wIsEnemy = wu.side !== unit.side;
              if (wIsEnemy ? !wHitEnemies : !wHitAllies) continue;
              if (wmd === 0 && wIsEnemy && wu.hp > 0) centerEnemyW = true; // v0.48：中心必须落在敌方占格
              var wDmgU = wDbd ? (wDbd[Math.min(wmd, wDbd.length - 1)] || 0) : wDmg;
              wVal += strikeDamageValue(ctx, wu, wDmgU, wIsEnemy ? 1 : -1.6);
            }
            if (centerEnemyW && wVal > 0 && (!wBest || wVal > wBest.value + 1e-9)) wBest = { value: wVal, target: { arenaId: waid, x: wx, y: wy } };
          }
        }
      }
      return wBest;
    }
    // v0.40：残骸留在原地（pendingWrecks: arenaId/x/y/cells/inPlace）；不再有 wreckTokens。
    // 天使必须与要推的残骸同战场且占格相邻（≤ wreckRange，默认1）；目标仍是任一地面战场格。
    var unitArena = unit.arenaId || (ctx.arena && ctx.arena.id);
    var pending = state.pendingWrecks || [];
    if (!pending.length) return null;
    var wRange = ab.wreckRange != null ? Number(ab.wreckRange) : 1;
    var unitCells = unitCellsNow(unit);
    // v0.44：跳帮毁舰后的免费星陨（本回合、0AP、一次、只该残骸）；过期/不在场时回退普通星陨
    var freeId = unit.freeWreckPushWreckId;
    var freeUntil = unit.freeWreckPushUntilRound != null ? unit.freeWreckPushUntilRound : -1;
    var freeOn = !!(freeId && state.round <= freeUntil);
    var freeWreck = null, freeAdjacent = false;
    if (freeOn) {
      for (var fi = 0; fi < pending.length; fi++) {
        var fw = pending[fi];
        if (!fw || fw.id !== freeId) continue;
        if (fw.arenaId && fw.arenaId !== unitArena) break;
        var fCells = (Array.isArray(fw.cells) && fw.cells.length) ? fw.cells : [{ x: fw.x, y: fw.y }];
        if (minDistBetweenCells(unitCells, fCells) <= wRange) { freeWreck = fw; freeAdjacent = true; }
        break;
      }
    }
    var freeUse = !!(freeOn && freeWreck && freeAdjacent);
    var apCostW = freeUse ? 0 : (ab.apCost != null ? ab.apCost : 1);
    if (unit.ap < apCostW) return null;
    var wreck = null, wscore = -Infinity;
    if (freeUse) {
      wreck = freeWreck; // 优先用免费这次指定的残骸
    } else {
      for (var i = 0; i < pending.length; i++) {
        var pw = pending[i];
        if (!pw) continue;
        if (pw.arenaId && pw.arenaId !== unitArena) continue;
        var wCells = (Array.isArray(pw.cells) && pw.cells.length) ? pw.cells : [{ x: pw.x, y: pw.y }];
        var wd = minDistBetweenCells(unitCells, wCells);
        if (wd > wRange) continue; // 必须同战场相邻才能推
        var ps = (pw.damage || 12) * (((pw.impactRadius != null ? pw.impactRadius : 1)) + 1) - wd * 0.01;
        if (ps > wscore) { wscore = ps; wreck = pw; }
      }
      if (!wreck) return null;
    }
    var wArenaIds = groundArenaIds(state);
    if (!wArenaIds.length) return null;
    var radius = ab.impactRadius != null ? ab.impactRadius : (wreck.impactRadius != null ? wreck.impactRadius : 1);
    var dmg = ab.damage != null ? ab.damage : (wreck.damage || 12);
    var range = ab.range != null ? ab.range : 99;
    var affects = ab.affects || 'enemies';
    var hitEnemies = affects === 'enemies' || affects === 'all';
    var hitAllies = affects === 'allies' || affects === 'all';
    var dmgByDist = (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) ? ab.damageByDistance : null;
    var best = null;
    for (var wai = 0; wai < wArenaIds.length; wai++) {
      var waid = wArenaIds[wai], wArena = state.arenas[waid];
      if (!wArena) continue;
      for (var wy = 0; wy < wArena.height; wy++) {
        for (var wx = 0; wx < wArena.width; wx++) {
          var wVal = 0, centerEnemyW = false;
          for (var wui = 0; wui < wArena.units.length; wui++) {
            var wu = wArena.units[wui];
            if (!wu || wu.hp <= 0) continue;
            var wmd = cellsMinDistToHex(unitCellsNow(wu), wx, wy);
            if (wmd > radius) continue;
            var wIsEnemy = wu.side !== unit.side;
            if (wIsEnemy ? !hitEnemies : !hitAllies) continue;
            if (wmd === 0 && wIsEnemy) centerEnemyW = true; // v0.48：星陨中心必须落在敌方占格
            var wDmgU = dmgByDist ? (dmgByDist[Math.min(wmd, dmgByDist.length - 1)] || 0) : dmg;
            wVal += strikeDamageValue(ctx, wu, wDmgU, wIsEnemy ? 1 : -1.6);
          }
          if (centerEnemyW && wVal > 0 && (!best || wVal > best.value + 1e-9)) best = { value: wVal, arenaId: waid, x: wx, y: wy };
        }
      }
    }
    if (!best || best.value <= 0) return null;
    return {
      value: best.value,
      target: { arenaId: best.arenaId, x: best.x, y: best.y, wreckId: wreck.id },
      wreckId: wreck.id,
      free: freeUse
    };
  }
  // v0.56：清空舰的“全速冲地 / 陨星之手（清空舰）”不需要舰骸；落点估值与星陨之手相同（40/40/24/12、半径3、无差别），
  // 中心必须落在敌方占格（和星陨之手的 AI 口径一致），避免炸空地。1 CP 砸舰若以后由 AI 使用，也复用这个估值。
  function bestClearedShipStrike(ctx, unit, ab) {
    var state = ctx.state;
    var radius = ab.impactRadius != null ? ab.impactRadius : 3;
    var dmg = ab.damage != null ? ab.damage : 40;
    var affects = ab.affects || 'all';
    var hitEnemies = affects === 'enemies' || affects === 'all';
    var hitAllies = affects === 'allies' || affects === 'all';
    var dmgByDist = (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) ? ab.damageByDistance : null;
    var arenaIds = groundArenaIds(state);
    if (!arenaIds.length) return null;
    var best = null;
    for (var ai = 0; ai < arenaIds.length; ai++) {
      var aid = arenaIds[ai], arena = state.arenas[aid];
      if (!arena) continue;
      for (var y = 0; y < arena.height; y++) {
        for (var x = 0; x < arena.width; x++) {
          var val = 0, centerEnemy = false;
          for (var ui = 0; ui < arena.units.length; ui++) {
            var u = arena.units[ui];
            if (!u || u.hp <= 0) continue;
            var md = cellsMinDistToHex(unitCellsNow(u), x, y);
            if (md > radius) continue;
            var isEnemy = u.side !== unit.side;
            if (isEnemy ? !hitEnemies : !hitAllies) continue;
            if (md === 0 && isEnemy) centerEnemy = true;
            var dmgU = dmgByDist ? (dmgByDist[Math.min(md, dmgByDist.length - 1)] || 0) : dmg;
            val += strikeDamageValue(ctx, u, dmgU, isEnemy ? 1 : -1.6);
          }
          if (centerEnemy && val > 0 && (!best || val > best.value + 1e-9)) best = { value: val, arenaId: aid, x: x, y: y };
        }
      }
    }
    if (!best) return null;
    return { value: best.value, target: { arenaId: best.arenaId, x: best.x, y: best.y } };
  }

  // ---- 烟幕（apex_smoke：strike 0 伤 + addTerrain smoke）：不按“伤害技能”估值，单独算“挡激光”的价值。
  function isSmokeAbility(ctx, ab) {
    if (!ab || ab.effect !== 'strike' || (ab.damage || 0) !== 0 || !ab.addTerrain) return false;
    var t = ctx.content.terrains && ctx.content.terrains[ab.addTerrain];
    return !!(t && (t.blocksLaser === true || ab.addTerrain === 'smoke'));
  }
  function smokeThreshold(ctx, ab) {
    // v0.8：烟幕不再硬挡激光，改为激光 −75% + 掩体 2；只有确实能减伤时才丢（克制）。
    return 11 / (0.65 + 0.55 * ctx.w.ability);
  }
  // v0.8 评估一个烟幕落点：对烟幕内友军，敌方攻击的期望伤害减少（激光 ×0.25 + 掩体 2 级）；
  // 盖住敌人则不利（给敌方掩体/激光减伤），扣分。目标格范围仍由引擎 getAbilityTargets 给。
  function bestSmoke(ctx, unit, info, ab) {
    var state = ctx.state, arena = ctx.arena;
    var terrainRadius = ab.terrainRadius != null ? ab.terrainRadius : (ab.radius != null ? ab.radius : 0);
    if (!(terrainRadius > 0)) return null;
    if (arena.type === 'orbit' || arena.type === 'space') return null;
    var targets = WG.getAbilityTargets(state, unit.uid, info.id);
    if (!targets.length) return null;
    var smokeTerrain = ctx.content.terrains && ctx.content.terrains[ab.addTerrain || 'smoke'];
    var smokeLr = smokeTerrain && isNum(smokeTerrain.laserResist) ? Math.max(0, Math.min(0.95, smokeTerrain.laserResist)) : 0.75;
    var best = null;
    for (var ti = 0; ti < targets.length; ti++) {
      var c = targets[ti];
      if (c.arenaId !== arena.id || !WG.inBounds(arena, c.x, c.y)) continue;
      var alliesIn = [], enemiesIn = [];
      for (var ai = 0; ai < ctx.allies.length; ai++) if (WG.hexDistance(c.x, c.y, ctx.allies[ai].x, ctx.allies[ai].y) <= terrainRadius) alliesIn.push(ctx.allies[ai]);
      if (!alliesIn.length) continue;
      for (var eni = 0; eni < ctx.enemies.length; eni++) if (WG.hexDistance(c.x, c.y, ctx.enemies[eni].x, ctx.enemies[eni].y) <= terrainRadius) enemiesIn.push(ctx.enemies[eni]);
      var gain = 0;
      for (var ei = 0; ei < ctx.enemies.length; ei++) {
        var e = ctx.enemies[ei];
        for (var wi = 0; wi < e.weapons.length; wi++) {
          var wp = e.weapons[wi];
          if (!weaponUsable(e, wi, state)) continue;
          for (var aj = 0; aj < alliesIn.length; aj++) {
            var t = alliesIn[aj];
            if (!weaponDomainOk(ctx, e, wp, t)) continue;
            var d = minDistBetweenCells(unitCellsNow(e), unitCellsNow(t));
            if (d < (wp.minRange || 0) || d > effectiveRangeFor(ctx, e, wp)) continue; // v0.43 有效射程
            var melee2 = weaponIsMelee(wp);
            var nearT = nearestCellToHex(unitCellsNow(t), e.x, e.y);
            if (ctx.rules.facingArcs && !wp.indirect && !melee2 && !WG.arcContains(e.facing, e.arc, e.x, e.y, nearT.x, nearT.y)) continue;
            if (ctx.rules.losEnabled !== false && !wp.indirect && !melee2 && e.domain === 'ground' && t.domain === 'ground' && !antiAirVsDescending(ctx, wp, t)) {
              if (!losClear(ctx, arena, e.x, e.y, t.x, t.y)) continue;
            }
            var oldCover = effectiveCoverAt(ctx, arena, t);
            var newCover = Math.max(oldCover, 2);
            var hit0 = estimateHit(ctx, e, t, wp, t.x, t.y, oldCover, false, 0, null, crossfirePenaltyFor(t, e.x, e.y, t.x, t.y));
            if (hit0 < 0) continue;
            var hit1 = estimateHit(ctx, e, t, wp, t.x, t.y, newCover, false, 0, null, crossfirePenaltyFor(t, e.x, e.y, t.x, t.y));
            var ex0 = expectedDamage(wp, t, hit0 / 100, e), ex1 = (hit1 < 0 ? { hpDamage: 0, shieldDamage: 0 } : expectedDamage(wp, t, hit1 / 100, e));
            if (!(ex0.hpDamage + ex0.shieldDamage > 0)) continue;
            var wv = worthOf(ctx, t);
            var mul1 = wp.laser ? (1 - smokeLr) : 1;
            var v0 = (ex0.hpDamage + ex0.shieldDamage * 0.4) * wv;
            var v1 = (ex1.hpDamage + ex1.shieldDamage * 0.4) * wv * mul1;
            if (v0 - v1 > 0) gain += (v0 - v1);
          }
        }
      }
      if (!(gain > 0)) continue;
      var enemyPenalty = 0;
      for (var ek = 0; ek < enemiesIn.length; ek++) enemyPenalty += worthOf(ctx, enemiesIn[ek]) * 0.45;
      var value = gain * 0.55 - enemyPenalty;
      if (value <= 0) continue;
      if (!best || value > best.value + 1e-9) best = { value: value, target: { x: c.x, y: c.y, arenaId: arena.id }, prevented: gain };
    }
    return best;
  }

  // 炮塔布置点危险度估计：把“炮塔模板属性”的虚拟单位放在 (x,y)，用与引擎同口径的来袭伤害期望
  // （含地形掩体如舰骸 cover2、炮塔护甲/闪避），再除以 unit worth 得到约等于 HP 的期望伤害。
  // 用途：deployTurret 选“能活到下一回合”的位置；避免为了射程内敌人多把塔贴脸送掉。
  function turretThreatAtCell(ctx, unit, tpl, x, y) {
    try {
      var probe = Object.assign({}, unit, {
        x: x, y: y, hp: tpl.hp || 1, maxHp: tpl.hp || 1, shield: 0, maxShield: 0,
        armor: tpl.armor || 0, evasion: tpl.evasion || 0,
        evasionBuffUntil: -1, moveBonusAP: 0, moveBonusEvasion: 0,
        footprint: (tpl.footprints && tpl.footprints[0] && tpl.footprints[0].cells) || unit.footprint || [[0, 0]]
      });
      var w = worthOf(ctx, unit);
      return Math.max(0, incomingDamageValue(ctx, unit, probe) / Math.max(0.5, w));
    } catch (e) { return 0; }
  }
  // v0.35 布置自动炮塔（deployTurret）：消耗 1 充能，在 1 格内空格/舰骸格放炮塔（1AP/0CP；不改地形、舰骸保留）。
  // 合法目标只信引擎 WG.getAbilityTargets；无充能/无合法格/无敌人 → 不用。
  // 选位（v0.35 按 Lead 反馈调整）：优先“炮塔能活到下一回合”——舰骸等掩体格、来袭伤害低/远离敌方火力、
  // 靠后且有友军在侧；射程内敌人多只是小加分（不再为覆盖敌人贴脸送塔）；工程师自身受威胁时也不加位移奖励。
  function bestDeploy(ctx, unit, info, ab) {
    var state = ctx.state, arena = ctx.arena;
    if (arena.type === 'orbit' || arena.type === 'space') return null;
    if (!ctx.enemies || !ctx.enemies.length) return null;
    var chargeCost = ab.chargeCost != null ? Math.max(0, Math.floor(ab.chargeCost)) : 1;
    if ((unit.charge || 0) < chargeCost) return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(state, unit.uid, info.id) || []; } catch (e) { targets = []; }
    if (!targets.length) return null;
    var tpl = ctx.content.units && ctx.content.units[(ab.turretUnit || 'apex_salvage_turret')];
    if (!tpl) return null;
    var tplWorth = computeWorth(ctx.content, unit.side, tpl.hp || 0, tpl.shield || 0, tpl.orbitPower || 0, tpl.weapons, tpl.abilities, tpl.role);
    var range = 8;
    var tws = tpl.weapons || [];
    for (var wi = 0; wi < tws.length; wi++) if ((tws[wi].range || 0) > range) range = tws[wi].range;
    var threat = 0;
    try { threat = incomingDamageValue(ctx, unit, unit); } catch (e) { threat = 0; }
    var hpRef = Math.max(1, tpl.hp || 1);
    var best = null;
    for (var ti = 0; ti < targets.length; ti++) {
      var c = targets[ti];
      if (c.arenaId !== arena.id) continue;
      var near = 0, nearWorth = 0, nearest = 99, approach = 0;
      for (var ei = 0; ei < ctx.enemies.length; ei++) {
        var e = ctx.enemies[ei];
        var d = (typeof WG.hexToUnitMinDistance === 'function') ? WG.hexToUnitMinDistance(c.x, c.y, e) : WG.hexDistance(c.x, c.y, e.x, e.y);
        if (d < nearest) nearest = d;
        if (d <= range) { near++; nearWorth += worthOf(ctx, e); }
        else if (d <= range + 4) approach++;
      }
      // v0.35 反馈①：优先“下一回合射程 8 内至少能打到敌人”的格；射程外（near=0）不随便放，留给移动/开马力去找位置
      if (!(near > 0)) continue;
      var cover = 0;
      try { cover = coverAt(ctx, arena, c.x, c.y) || 0; } catch (e2) { cover = 0; }
      var dangerRaw = turretThreatAtCell(ctx, unit, tpl, c.x, c.y); // 约期望 HP 伤害/轮（含掩体/甲/闪避）
      var survival = Math.max(0, Math.min(1, 1 - dangerRaw / hpRef));
      var nearBonus = Math.min(6, 1.5 + near * 1.0 + nearWorth * 0.25 + Math.min(0.8, approach * 0.25));
      var friendlyNear = 0;
      for (var fi = 0; fi < ctx.allies.length; fi++) {
        var al = ctx.allies[fi];
        if (al.uid === unit.uid || al.hp <= 0 || al.autoTurret) continue;
        if (WG.hexDistance(al.x, al.y, c.x, c.y) <= 2) friendlyNear += 0.5;
      }
      friendlyNear = Math.min(2, friendlyNear);
      // v0.35 反馈：优先“下一轮能开火”（near>0 已硬性；不因生存系数压到阈值以下）——安全在“同样能开火”的格之间排序
      // 权重：舰骸/建筑等掩体、受威胁低（survival）、离敌稍远（nearest）、有友军在侧；射程内敌人数只作小加分
      var value = 10 + tplWorth * 0.9 + nearBonus + cover * 3.0 + friendlyNear + survival * 8
        + Math.min(2, nearest * 0.25) - (dangerRaw > 0 ? 2 : 0) + (threat > 0.5 ? 1 : 0);
      if (!best || value > best.value + 1e-9) best = { value: value, target: { arenaId: arena.id, x: c.x, y: c.y }, near: near, nearest: nearest, approach: approach, cover: cover, dangerRaw: dangerRaw, survival: survival };
    }
    return best;
  }

  // v0.35 废物利用（salvageCharge）：从 1 格内舰骸回收 +1 充能（1AP/0CP；舰骸保留，可反复）；充能满/无舰骸不用。
  // 估值 ≈ 1 点充能 = 炮塔 worth 的一部分（没有充能时更高，可直接解锁布置）；优先射程内敌人更多/靠前的舰骸格（将来原地布置）。
  function bestSalvageCharge(ctx, unit, info, ab) {
    var state = ctx.state, arena = ctx.arena;
    if (arena.type === 'orbit' || arena.type === 'space') return null;
    var chargeMax = unit.chargeMax != null ? Math.max(0, Math.floor(unit.chargeMax)) : 0;
    var charge = unit.charge || 0;
    if (!(chargeMax > 0) || charge >= chargeMax) return null;
    var gain = ab.chargeGain != null ? Math.max(0, Math.floor(ab.chargeGain)) : 1;
    if (!(gain > 0)) return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(state, unit.uid, info.id) || []; } catch (e) { targets = []; }
    if (!targets.length) return null;
    var tpl = ctx.content.units && ctx.content.units[(ab.turretUnit || 'apex_salvage_turret')];
    var tplWorth = tpl ? computeWorth(ctx.content, unit.side, tpl.hp || 0, tpl.shield || 0, tpl.orbitPower || 0, tpl.weapons, tpl.abilities, tpl.role) : 4.5;
    var range = 8;
    if (tpl) { var tws = tpl.weapons || []; for (var wi = 0; wi < tws.length; wi++) if ((tws[wi].range || 0) > range) range = tws[wi].range; }
    var base = 9 + Math.min(1, gain) * (1.2 + tplWorth * 0.9);
    if (charge < 1) base += 3; // 没充能时回收可直接解锁布置
    var best = null;
    for (var ti = 0; ti < targets.length; ti++) {
      var c = targets[ti];
      if (c.arenaId !== arena.id) continue;
      var near = 0, nearest = 99;
      for (var ei = 0; ei < ctx.enemies.length; ei++) {
        var e = ctx.enemies[ei];
        var d = (typeof WG.hexToUnitMinDistance === 'function') ? WG.hexToUnitMinDistance(c.x, c.y, e) : WG.hexDistance(c.x, c.y, e.x, e.y);
        if (d < nearest) nearest = d;
        if (d <= range) near++;
      }
      var dangerRaw = tpl ? turretThreatAtCell(ctx, unit, tpl, c.x, c.y) : 0;
      // 目标选择：优先安全（炮塔以后可原地布置）且靠前的舰骸；动作价值仍按“+1 充能”的 base 计
      var score = Math.min(3, near * 0.6) - Math.min(3, dangerRaw * 0.5);
      if (!best || score > best.score + 1e-9) best = { value: base, score: score, target: { arenaId: arena.id, x: c.x, y: c.y }, near: near, dangerRaw: dangerRaw };
    }
    return best;
  }

  // v0.35 开足马力（moveBoost）：1CP/0AP/冷却1；+2 移动专用 AP，额外移动 AP 用完前闪避 +evasionBonus。
  // 只在“受威胁（+20 闪避能减少来袭伤害）”或“额外移动能到达本来够不到的目标（敌人/舰骸/据点）”时用；不为用而用。
  // 额外 AP 只用于移动，AI 的移动决策走 WG.getMoveInfo / getMoveCost（引擎已把 moveBonusAP 算进 canAfford）；命中/威胁镜像已含闪避加成。
  function bestMoveBoost(ctx, unit, info, ab) {
    if ((unit.moveBonusAP || 0) > 0) return null;
    var mv = unitMoveOf(unit) || 0;
    if (!(mv > 0)) return null;
    var boostAP = ab.moveAP != null ? Math.max(1, Math.floor(ab.moveAP)) : 2;
    var boostEv = ab.evasionBonus != null ? Math.max(0, Number(ab.evasionBonus)) : 20;
    var cpCost = ab.cpCost != null ? ab.cpCost : 1;
    if (cpCost > 0 && cpAvailable(ctx, unit) < cpCost) return null;
    var apN = Math.max(0, unit.ap || 0);
    var probe = Object.assign({}, unit, { moveBonusAP: boostAP, moveBonusEvasion: boostEv });
    var defNow = 0, defBoost = 0;
    try { defNow = incomingDamageValue(ctx, unit, unit); defBoost = incomingDamageValue(ctx, unit, probe); } catch (e) { defNow = 0; defBoost = 0; }
    var defGain = Math.max(0, defNow - defBoost);
    var reachNow = mv * apN;
    var reachBoost = mv * (apN + boostAP);
    var myCells = unitCellsNow(unit);
    var weaponRange = 0;
    var ws = unit.weapons || [];
    for (var wi = 0; wi < ws.length; wi++) {
      var r = effectiveRangeFor(ctx, unit, ws[wi]); // v0.43 有效射程（被精神干扰时减半）
      if (r > weaponRange) weaponRange = r;
    }
    var needReach = false;
    // 目标 1：进入任一武器的射程/近战距离；炮塔工程师不为了追敌开马力（支援位靠后）
    if (!isTurretSupport(unit)) {
      for (var ei = 0; ei < ctx.enemies.length && !needReach; ei++) {
        var e = ctx.enemies[ei];
        var d = minDistBetweenCells(myCells, unitCellsNow(e));
        var need = Math.max(0, d - weaponRange);
        if (need > reachNow + 1e-9 && need <= reachBoost + 1e-9) needReach = true;
      }
    } else if ((unit.charge || 0) > 0) {
      // v0.54：有充能但身边没有“下一轮可开火”的布置格 → 开马力前压到炮塔射程内（实际炮塔射程+1；range10→距敌≤11）
      var nearestE = 99;
      for (var ei2 = 0; ei2 < ctx.enemies.length; ei2++) {
        var dE = minDistBetweenCells(myCells, unitCellsNow(ctx.enemies[ei2]));
        if (dE < nearestE) nearestE = dE;
      }
      var turretR = 8;
      try {
        var tTpl = ctx.content.units && ctx.content.units[(ab.turretUnit || 'apex_salvage_turret')];
        if (tTpl && tTpl.weapons) for (var twi = 0; twi < tTpl.weapons.length; twi++) if ((tTpl.weapons[twi].range || 0) > turretR) turretR = tTpl.weapons[twi].range;
      } catch (eTR) { /* ignore */ }
      var needE = Math.max(0, nearestE - (turretR + 1));
      if (needE > 1e-9 && needE <= reachBoost + 1e-9) needReach = true;
    }
    // 目标 2：到舰骸旁（布置/回收）或据点（站上去）
    var arena = ctx.arena;
    if (!needReach && arena && arena.terrain) {
      for (var y = 0; y < arena.height && !needReach; y++) for (var x = 0; x < arena.width; x++) {
        var tid = arena.terrain[y] && arena.terrain[y][x];
        if (tid !== 'wreck') continue;
        var dw = WG.hexDistance(unit.x, unit.y, x, y);
        var needW = Math.max(0, dw - 1);
        if (needW > reachNow + 1e-9 && needW <= reachBoost + 1e-9) { needReach = true; break; }
      }
    }
    if (!needReach && !isTurretSupport(unit) && ctx.objectives) {
      for (var oi = 0; oi < ctx.objectives.length; oi++) {
        var o = ctx.objectives[oi];
        var dObj = WG.hexDistance(unit.x, unit.y, o.x, o.y);
        if (dObj > reachNow + 1e-9 && dObj <= reachBoost + 1e-9) { needReach = true; break; }
      }
    }
    // v0.40：必须有“明确的移动方案”才开马力（避免只吃闪避 buff / 浪费 1CP）。
    // 用带额外 AP 的 probe 评估最佳落点；纯防御收益但无值得走的位 → 不用。
    var bestMv = null, curVal = 0;
    try {
      var ce = evalHex(ctx, unit, unit.x, unit.y, unit.facing, apN, true);
      curVal = (ce.base || 0) + (ce.offense || 0);
      bestMv = bestMove(ctx, probe, apN);
    } catch (eM) { bestMv = null; }
    if (!bestMv) return null;
    var moveGain = bestMv.value - curVal;
    if (!(moveGain > 1.5 || needReach)) return null; // 没有值得走的位就不为 buff 用
    var gain = 0;
    if (defGain > 0.5) gain += defGain;
    // 需要额外移动才能到位：给足移动收益（高于普通“先走一步”的落点改善，才会先开马力；安全放塔价值仍更高）
    if (needReach) gain += 14;
    if (moveGain > 0) gain += Math.min(8, moveGain * 0.5);
    if (!(gain > 2)) return null;
    return { value: gain, defGain: defGain, needReach: needReach, moveGain: moveGain, plan: { x: bestMv.x, y: bestMv.y } };
  }

  // v0.73 陆地天使歼击炮车「瞄准」：1AP；只对当前天使歼击炮合法目标；+aimBonus 到下一次开火。
  // 已瞄准同一目标不重复；目标非法（getAbilityTargets 已过滤射界/射程/LOS）不空瞄。
  function bestAim(ctx, unit, info, ab) {
    if (!unit || !unit.weapons || typeof WG.getAbilityTargets !== 'function') return null;
    var wi = ab.weaponIndex != null ? Number(ab.weaponIndex) : 0;
    var wp = unit.weapons[wi];
    if (!wp || !weaponUsable(unit, wi, ctx.state)) return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(ctx.state, unit.uid, info.id) || []; } catch (e) { return null; }
    if (!targets.length) return null;
    var bonus = Math.max(0, Number(ab.aimBonus != null ? ab.aimBonus : 40) || 0);
    if (!(bonus > 0)) return null;
    var curAim = aimTargetUidOf(unit);
    var best = null;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      var target = WG.getUnit(ctx.state, t.targetUid || t.uid);
      if (!target || target.hp <= 0 || target.boardedBy || target.side === unit.side) continue;
      if (curAim === target.uid) continue; // 已瞄准该目标，不重复花 AP
      if (!weaponDomainOk(ctx, unit, wp, target)) continue;
      var cover = effectiveCoverAt(ctx, ctx.arena, target);
      var blocks = blocksLaserAt(ctx, ctx.arena, target.x, target.y);
      var hit0 = estimateHit(ctx, unit, target, wp, target.x, target.y, cover, blocks, 0, null, crossfirePenaltyFor(target, unit.x, unit.y, target.x, target.y));
      if (hit0 < 0) continue;
      var hit1 = Math.max(5, Math.min(95, hit0 + bonus));
      var v0 = attackPairValue(ctx, unit, wp, target, hit0);
      var v1 = attackPairValue(ctx, unit, wp, target, hit1);
      var gain = v1 - v0;
      if (!(gain > 0)) continue;
      if (!best || gain > best.value + 1e-9) {
        best = {
          value: gain, bonus: bonus,
          target: { arenaId: unit.arenaId, x: target.x, y: target.y, targetUid: target.uid, targetName: target.name }
        };
      }
    }
    return best;
  }

  // v0.41 目标标记（apex_mark / markTarget）：1AP/0CP/射程10/每回合1次；目标敌方单位。
  // 价值 = 己方所有攻击者对被标记者 +markBonus 命中带来的期望增益（本次+下一轮）+ 目标优先级；已标记/低价值不重复。
  function bestMarkTarget(ctx, unit, info, ab) {
    var state = ctx.state;
    if (typeof WG.getAbilityTargets !== 'function') return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(state, unit.uid, info.id) || []; } catch (e) { return null; }
    if (!targets.length) return null;
    var bonus = ab.markBonus != null ? Number(ab.markBonus) : 10;
    if (!(bonus > 0)) return null;
    var best = null;
    for (var ti = 0; ti < targets.length; ti++) {
      var bt = targets[ti];
      var target = WG.getUnit(state, bt.targetUid || bt.uid);
      if (!target || target.hp <= 0 || target.side === unit.side) continue;
      // 已被己方标记且仍生效：不重复（重复施放只刷新，浪费 1AP；除非已过期）
      if (target.markedBySide === unit.side && target.markedUntilRound != null && state.round <= target.markedUntilRound) continue;
      var coverT = effectiveCoverAt(ctx, ctx.arena, target);
      var blocksT = blocksLaserAt(ctx, ctx.arena, target.x, target.y);
      var gain = 0;
      for (var ai = 0; ai < ctx.allies.length; ai++) {
        var ally = ctx.allies[ai];
        if (!ally || ally.hp <= 0 || ally.boarded) continue;
        for (var wi = 0; wi < (ally.weapons || []).length; wi++) {
          if (!weaponUsable(ally, wi, state)) continue;
          var wp = ally.weapons[wi];
          if (wp.overwatchOnly) continue;
          if (!weaponDomainOk(ctx, ally, wp, target)) continue;
          var dd = minDistBetweenCells(unitCellsNow(ally), unitCellsNow(target));
          if (dd < (wp.minRange || 0) || dd > effectiveRangeFor(ctx, ally, wp)) continue; // v0.43 有效射程
          var h0 = estimateHit(ctx, ally, target, wp, target.x, target.y, coverT, blocksT, 0, null, crossfirePenaltyFor(target, ally.x, ally.y, target.x, target.y));
          if (h0 < 0) continue;
          var h1 = (h0 >= 100) ? 100 : Math.max(5, Math.min(95, h0 + bonus));
          if (h1 <= h0) continue;
          var ex0 = expectedDamage(wp, target, h0 / 100, ally), ex1 = expectedDamage(wp, target, h1 / 100, ally);
          var wt = worthOf(ctx, target);
          var g = (ex1.hpDamage - ex0.hpDamage) * wt + (ex1.shieldDamage - ex0.shieldDamage) * wt * 0.3 + (ex1.killProb - ex0.killProb) * wt * 1.6;
          if (g > 0) gain += g;
        }
      }
      var val = gain + 0.15 * worthOf(ctx, target);
      if (!best || val > best.value + 1e-9) {
        best = { value: val, target: { targetUid: target.uid, arenaId: unit.arenaId, x: target.x, y: target.y }, targetUid: target.uid };
      }
    }
    return best;
  }

  // v0.43 精神干扰（rangeDebuff）：1AP/0CP/冷却1；以自身为中心半径4，同战场敌方武器有效射程减半（最低1），至下一轮。
  // 价值 = 己方全体“来袭伤害”在干扰前后的差值（团队收益）+ 受影响/实际降射程敌人数的小额控制价值；无敌人/无射程变化/收益低不用。
  function bestSpiritJam(ctx, unit, info, ab) {
    var state = ctx.state;
    var radius = ab.radius != null ? Math.max(0, Number(ab.radius)) : 4;
    var mult = ab.rangeMultiplier != null ? Math.max(0.01, Math.min(1, Number(ab.rangeMultiplier))) : 0.5;
    var minR = ab.minWeaponRange != null ? Math.max(0, Math.floor(Number(ab.minWeaponRange))) : 1;
    if (!(radius > 0) || mult >= 1) return null;
    var affected = [], changed = 0;
    var myCells = unitCellsNow(unit);
    for (var ei = 0; ei < ctx.enemies.length; ei++) {
      var e = ctx.enemies[ei];
      if (!e || e.hp <= 0 || e.boarded) continue;
      if (minDistBetweenCells(myCells, unitCellsNow(e)) > radius) continue;
      var any = false;
      for (var wi = 0; wi < (e.weapons || []).length; wi++) {
        var w = e.weapons[wi];
        var base = w && w.range != null ? Number(w.range) : 0;
        if (!(base > 0) || base <= 1) continue;
        var eff = Math.max(minR, Math.floor(base * mult));
        if (eff < base) { any = true; break; }
      }
      if (any) { affected.push(e); changed++; }
    }
    if (!affected.length || !changed) return null;
    var allies = [];
    for (var ai = 0; ai < ctx.allies.length; ai++) {
      var al = ctx.allies[ai];
      if (al && al.hp > 0 && !al.boarded) allies.push(al);
    }
    var before = 0, after = 0, saves = [];
    try {
      for (var bi = 0; bi < allies.length; bi++) before += incomingDamageValue(ctx, allies[bi], allies[bi]);
      for (var si = 0; si < affected.length; si++) {
        var en = affected[si];
        saves.push({ e: en, u: en.rangeDebuffUntilRound, f: en.rangeDebuffFactor, m: en.rangeDebuffMinRange });
        en.rangeDebuffUntilRound = state.round + (ab.durationRounds != null ? Math.max(0, Math.floor(Number(ab.durationRounds))) : 1);
        en.rangeDebuffFactor = mult;
        en.rangeDebuffMinRange = minR;
      }
      for (var af = 0; af < allies.length; af++) after += incomingDamageValue(ctx, allies[af], allies[af]);
    } finally {
      for (var ri = 0; ri < saves.length; ri++) {
        saves[ri].e.rangeDebuffUntilRound = saves[ri].u;
        saves[ri].e.rangeDebuffFactor = saves[ri].f;
        saves[ri].e.rangeDebuffMinRange = saves[ri].m;
      }
    }
    var gain = Math.max(0, before - after);
    // 收益过低（没有实际威胁削减、敌人也少）不为用而用；阈值在 chooseAction 里再过 abilityThreshold
    if (!(gain > 0.2) && changed < 2) return null;
    var val = gain * 1.4 + Math.min(4, changed * 0.5);
    if (!(val > 0)) return null;
    return { value: val, gain: gain, affected: changed, target: { x: unit.x, y: unit.y, arenaId: unit.arenaId }, targetUid: unit.uid };
  }

  // v0.36 放飞空天战机（launchFighter）：2AP/0CP/每回合1次；机库>0/有落点/本轮次数由引擎 legal 保证。
  // 新机本回合可行动（引擎 ready）；航母用 2AP 换 1 架战机（放完余 1AP 可移动/撤离）；无敌人/无战机模板不浪费。
  function bestLaunchFighter(ctx, unit, info, ab) {
    if (!ctx.enemies || !ctx.enemies.length) return null;
    if (!((unit.hangar || 0) > 0)) return null;
    var tpl = ctx.content.units && ctx.content.units[(ab.fighterTemplate || 'concord_spacefighter')];
    var fw = tpl ? computeWorth(ctx.content, unit.side, tpl.hp || 0, tpl.shield || 0, tpl.orbitPower || 0, tpl.weapons, tpl.abilities, tpl.role) : 5;
    var value = 14 + fw * 2.2 + (tpl && tpl.fighter ? 2 : 0);
    return { value: value, target: { arenaId: unit.arenaId, x: unit.x, y: unit.y } };
  }

  function healValue(ctx, unit, ab) {
    var heal = ab.heal || 0, sh = ab.shield || 0;
    var hpDef = Math.min(heal, Math.max(0, unit.maxHp - unit.hp));
    var shDef = Math.min(sh, Math.max(0, unit.maxShield - unit.shield));
    if (hpDef + shDef <= 0) return 0;
    if (hpDef + shDef < (heal + sh) * 0.34) return 0;
    var v = (hpDef * 1.0 + shDef * 0.5) * (1.3 + 0.9 * ctx.w.caution);
    if (unit.hp <= unit.maxHp * 0.5) v *= 1.9;
    else if (unit.hp <= unit.maxHp * 0.72) v *= 1.3;
    return v;
  }

  // v0.69：工程师「战地抢修」（repair）——目标只信 getAbilityTargets（同战场2格友方受损可修单位）。
  // 价值 = 实际回复量（复用 healValue 的残血/谨慎倍率）× 目标价值系数 + 被威胁目标的救援加成；
  // 自身残血且快被打死时不修（先活命/走位），且仍与攻击/占点/移动同尺度比价（不为修人丢点）。
  function bestRepair(ctx, unit, info, ab) {
    if (!unit || unit.templateId !== 'apex_commander') return null;
    if (typeof WG.getAbilityTargets !== 'function') return null;
    var targets = [];
    try { targets = WG.getAbilityTargets(ctx.state, unit.uid, info.id) || []; } catch (e) { return null; }
    if (!targets.length) return null;
    // 活命优先：工程师残血且来袭伤害足以致死时，不为了修人站住送命。
    if (unit.hp <= (unit.maxHp || 1) * 0.35) {
      var selfIn = 0;
      try { selfIn = incomingDamageValue(ctx, unit, unit); } catch (e) { selfIn = 0; }
      if (selfIn >= unit.hp * 0.8) return null;
    }
    var best = null;
    for (var i = 0; i < targets.length; i++) {
      var tb = targets[i];
      if (!tb || !tb.targetUid) continue;
      var t = WG.getUnit(ctx.state, tb.targetUid);
      if (!t || t.hp <= 0 || t.side !== unit.side || t.uid === unit.uid || t.arenaId !== unit.arenaId) continue;
      var hv = healValue(ctx, t, ab);
      if (!(hv > 0)) continue; // 只修受损足够多的目标（不浪费 AP 修 1-2 点）
      var worth = worthOf(ctx, t);
      var v = hv * (0.7 + 0.25 * Math.min(8, Math.max(1, worth)));
      var incT = 0;
      try { incT = incomingDamageValue(ctx, t, t); } catch (e) { incT = 0; }
      v += Math.min(8, incT * 0.12); // 正在被集火的目标更值得救
      if (!best || v > best.value + 1e-9) {
        best = { value: v, target: { arenaId: t.arenaId, x: t.x, y: t.y, targetUid: t.uid } };
      }
    }
    return best;
  }

  // v0.28：敌方在当前站位打进来的“期望伤害价值”（hp×worth + 盾×worth×0.3）。
  // 与 evalHex 的 threat 循环同口径：武器可用/领域/射程/arc/LOS/命中/期望伤害/激光抗性；
  // targetProbe 可传 Object.assign({}, unit, { evasionBuffUntil, evasionBuffBonus }) 估“过载后”的来袭伤害。
  // 用途：过载机动（evasionBuff）价值 ≈ 来袭伤害价值的差值（被威胁才用；完全安全时为 0）。
  function incomingDamageValue(ctx, unit, targetProbe) {
    var arena = ctx.arena, rules = ctx.rules;
    var target = targetProbe || unit;
    var myCells = unitCellsAt(unit, target.x, target.y);
    var selfCover = (unit.domain === 'ground' && !isDescendingNow(ctx, unit)) ? coverAt(ctx, arena, target.x, target.y) : 0;
    var selfBlocksLaser = blocksLaserAt(ctx, arena, target.x, target.y);
    var worth = worthOf(ctx, unit);
    var spaceTarget = spaceBlockingActive(ctx) ? spacePosProbe(unit, target.x, target.y) : null; // v0.72：目标/候选 probe
    var total = 0;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (!e || e.hp <= 0 || e.boarded) continue;
      if (spaceBlocked(ctx, e, spaceTarget)) continue; // v0.72：被友舰/舰骸挡住 → 该敌火不进来袭价值
      var eCells = unitCellsNow(e);
      var d = minDistBetweenCells(myCells, eCells);
      var myNearCell = nearestCellToHex(myCells, e.x, e.y);
      var los = null;
      var losNeed = rules.losEnabled !== false && unit.domain === 'ground' && e.domain === 'ground';
      for (var ei = 0; ei < e.weapons.length; ei++) {
        var ew = e.weapons[ei];
        if (!weaponUsable(e, ei, ctx.state)) continue;
        if (!weaponDomainOk(ctx, e, ew, unit)) continue;
        if (d < (ew.minRange || 0) || d > effectiveRangeFor(ctx, e, ew)) continue; // v0.43 有效射程
        var eMelee = weaponIsMelee(ew);
        if (rules.facingArcs && !ew.indirect && !eMelee && !WG.arcContains(e.facing, e.arc, e.x, e.y, myNearCell.x, myNearCell.y)) continue;
        if (losNeed && !ew.indirect && !eMelee && !antiAirVsDescending(ctx, ew, unit)) {
          if (los === null) los = losClear(ctx, arena, target.x, target.y, e.x, e.y);
          if (!los) continue;
        }
        var hitE = estimateHit(ctx, e, target, ew, target.x, target.y, selfCover, selfBlocksLaser, 0, null, crossfirePenaltyFor(target, e.x, e.y, target.x, target.y));
        if (hitE < 0) continue;
        var exE = expectedDamage(ew, target, hitE / 100, e);
        var thrMul = ew.laser ? (1 - terrainLaserResist(ctx.content, arena, target.x, target.y)) : 1;
        total += (exE.hpDamage * worth + exE.shieldDamage * worth * 0.3) * thrMul;
      }
    }
    total += beamThreatFor(ctx, unit); // v0.46：被轨道激光锁定的持续威胁（只有星跃能断）
    return total;
  }
  // v0.29：防空导弹（antiAir && missile 武器）已自带武器级永远警戒（引擎自动开火、无需开警戒），
  // 所以这里不再有任何“为防空车转场拦截而开警戒”的加成；普通警戒（含速射高炮）按下面的原逻辑评估。

  // v0.73：noOverwatch 武器（天使歼击炮）不参与主动警戒/永警戒；同单位 CIWS/副炮仍可。
  function weaponCanOverwatch(wp) { return !!(wp && wp.noOverwatch !== true); }
  function unitHasOverwatchWeapon(unit) {
    var ws = (unit && unit.weapons) || [];
    for (var i = 0; i < ws.length; i++) if (weaponCanOverwatch(ws[i])) return true;
    return false;
  }
  // 警戒的估计价值：可能打出的伤害 × 折扣 + 剩余 AP 仍可攻击的价值。
  function overwatchValue(ctx, unit, nowPairs, ap) {
    var w = ctx.w;
    if (!(w.overwatch > 0) || !unit.weapons.length) return 0;
    if (!unitHasOverwatchWeapon(unit)) return 0; // v0.73：只有 noOverwatch 武器时不主动开警戒
    if (unit.alwaysOverwatch) return 0; // v0.8 战舰自动警戒（无需主动开）
    var best = 0;
    var owPenalty = ctx.rules.overwatchPenalty == null ? 10 : ctx.rules.overwatchPenalty;
    for (var i = 0; i < ctx.enemies.length; i++) {
      var e = ctx.enemies[i];
      if (spaceBlocked(ctx, spacePosProbe(unit, unit.x, unit.y), e)) continue; // v0.72：当前站位被挡 → 不为该目标主动开警戒
      for (var wi = 0; wi < unit.weapons.length; wi++) {
        var wp = unit.weapons[wi];
        if (!weaponCanOverwatch(wp)) continue; // v0.73：noOverwatch 主炮不参与警戒
        // v0.49：天使歼击炮不参与对非天使目标的警戒（普通主动攻击仍可用）
        if (wp.angelKiller && !e.orbitalReaction) continue;
        if (!weaponUsable(unit, wi, ctx.state)) continue;
        if (!weaponDomainOk(ctx, unit, wp, e)) continue;
        var d = unitsMinDist(unit, e); // v0.7 边缘距离
        if (d > effectiveRangeFor(ctx, unit, wp) + 2) continue; // v0.43 有效射程 + 警戒余量
        var pen = wp.ciws ? 0 : owPenalty; // v0.8 CIWS 免警戒 −10
        var hit = estimateHit(ctx, unit, e, wp, e.x, e.y, ctx.enemyCover[e.uid] || 0, false, pen, { uid: unit.uid, x: unit.x, y: unit.y }, crossfirePenaltyFor(e, unit.x, unit.y, e.x, e.y));
        if (hit < 0) continue;
        var val = attackPairValue(ctx, unit, wp, e, hit);
        if (val > best) best = val;
      }
    }
    // 警戒本身是一次行动 → 移动后的近战折扣被消耗；警戒后剩余 AP 的攻击按无折扣计（v0.27）。
    return best * 0.45 + sumPairs(nowPairs, ap - 1, 0);
  }

  // CP 预留：轨道阶段若还指望本回合地面阶段增援，则为增援留 1 CP。
  function routeSatisfied(state, side) {
    var routes = state.scenario && state.scenario.campaign && state.scenario.campaign.reinforceRoutes;
    if (!routes || !routes[side]) return true;
    var r = routes[side];
    var arena = state.arenas[r.arena];
    if (!arena) return true;
    var sts = WG.getObjectiveStatuses(state, r.arena);
    for (var i = 0; i < sts.length; i++) if (sts[i].id === r.objective) return sts[i].controller === side;
    return true;
  }
  function hasGroundReinforceChance(state, side) {
    if (!state.reserves || !state.reserves[side] || !state.reserves[side].length) return false;
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var a = state.arenas[state.arenaOrder[i]];
      if (a.type === 'orbit' || a.type === 'space') continue;
      if (a.entry && a.entry[side] && a.entry[side].length) return true;
    }
    return false;
  }
  // 轨道阶段：是否为（本回合地面阶段的）增援留 1 CP。
  // 地面阶段：v0.37 旧船回 2CP（巡洋舰轰炸/激光、护卫舰激光）→ 为下一轮留 1 CP；天谴者 0CP 轰炸不占预算（其 1CP 激光仍需）。
  function hasGroundArena(state) {
    for (var i = 0; i < state.arenaOrder.length; i++) {
      var t = state.arenas[state.arenaOrder[i]].type;
      if (t !== 'orbit' && t !== 'space') return true;
    }
    return false;
  }
  function hasOrbitalStrikeUnit(state, side) {
    if (orbitalDisabledFor(state, side)) return false; // v0.6：轨道指挥节点损失 → 帝国轨道技能停摆
    var orbit = state.arenas.orbit;
    if (!orbit) return false;
    for (var i = 0; i < orbit.units.length; i++) {
      var u = orbit.units[i];
      if (u.side !== side) continue;
      for (var j = 0; j < (u.abilities || []).length; j++) {
        var ab = state.content.abilities && state.content.abilities[u.abilities[j]];
        // v0.36：轨道轰炸 0CP/1AP，不再需要为它留 CP；仍需 CP 的轨道技能（激光 2AP1CP）才留
        if (ab && ab.requiresOrbitalControl && (ab.effect === 'strike' || ab.effect === 'orbitalLaser') && (ab.cpCost || 0) > 0) return true;
      }
    }
    return false;
  }
  function groundStrikeReserve(state, side) {
    if (orbitalDisabledFor(state, side)) return 0;
    if (!hasGroundArena(state)) return 0;
    if (!hasOrbitalStrikeUnit(state, side)) return 0;
    var ctl = WG.getOrbitalControl(state);
    var e = other(side, state);
    if (ctl.power[side] < ctl.power[e]) return 0; // 制轨无望，不留
    return state.rules.reinforceCP || 1; // 通用 1 点（同时也是增援的 1 点）
  }
  function cpAvailable(ctx, unit) {
    var state = ctx.state, side = ctx.side, rules = ctx.rules;
    var reserve = 0;
    if (ctx.arena.type === 'orbit' || ctx.arena.type === 'space') {
      if ((state.reinforceUsed[side] || 0) < rules.maxReinforcePerRound &&
          ctx.w.reinforce >= 0.75 && hasGroundReinforceChance(state, side) && routeSatisfied(state, side)) {
        reserve = rules.reinforceCP || 0;
      }
    } else {
      reserve = groundStrikeReserve(state, side);
    }
    return (state.cp[side] || 0) - reserve;
  }

  // ================================================================ 行动选择
  // v0.53：清空舰占格到地图边缘的最小距离（0=已贴边）
  function clearedEdgeDistAt(ctx, unit, x, y) {
    var cs = unitCellsAt(unit, x, y), md = 99;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      md = Math.min(md, c.x, c.y, ctx.arena.width - 1 - c.x, ctx.arena.height - 1 - c.y);
    }
    return md;
  }
  // v0.53：清空舰只向边缘移动（不对轰、不放技能）；引擎在触边移动后自动结算撤离
  function clearedMoveAction(ctx, unit, state) {
    var mi = moveInfoOf(state, unit);
    if (!(mi && mi.ok && mi.canAfford)) return null;
    var bonusPay = Math.min(unit.moveBonusAP || 0, mi.cost || 0);
    var mv = bestMove(ctx, unit, unit.ap - ((mi.cost || 0) - bonusPay));
    if (mv && (mv.x !== unit.x || mv.y !== unit.y)) return { type: 'move', x: mv.x, y: mv.y, value: mv.value };
    return null;
  }
  // v0.74：任务运输舰。只认运行时字段，不写死单位 id；高萌夺走后 cleared=true/side='apex'，交回现有清空舰撤离逻辑。
  function isMissionTransport(u) {
    return !!(u && (u.transportMission === true || u.missionTransport === true) && u.side === 'concord' && !u.cleared);
  }
  function transportMoveAction(ctx, unit, state) {
    var reach = [];
    try {
      if (typeof WG.getReachable === 'function') reach = WG.getReachable(state, unit.uid) || [];
    } catch (eTr) { reach = []; }
    var arena = ctx.arena || {};
    var h = Number(arena.height) || 1;
    var best = null, bestBottom = false, bestY = -Infinity, bestDx = Infinity;
    for (var ri = 0; ri < reach.length; ri++) {
      var c = reach[ri];
      if (!c || c.x == null || c.y == null) continue;
      if (c.x === unit.x && c.y === unit.y) continue; // 原地不算移动
      var onBottom = c.y >= h - 1;
      var dx = Math.abs(c.x - unit.x);
      // 优先下边缘；否则 y 最大（尽量直下）；同 y 优先贴近原列/下一步够到下边缘。
      var better = false;
      if (onBottom !== bestBottom) better = onBottom;
      else if (c.y > bestY) better = true;
      else if (c.y === bestY && dx < bestDx) better = true;
      if (better) { best = c; bestBottom = onBottom; bestY = c.y; bestDx = dx; }
    }
    if (!best) return null;
    return { type: 'move', x: best.x, y: best.y, value: bestY * 10 + (bestBottom ? 500 : 0) };
  }
  function chooseAction(state, ctx, unit) {
    var w = ctx.w, ap = unit.ap, rules = ctx.rules;
    // v0.53：清空舰（cleared，归跳帮方控制）不再对轰/放技能：优先向最近地图边缘撤离（拿 captureBonusVP）
    // v0.56：撤离概率很小时（本回合两步移动也够不到边），改用 1 AP“全速冲地”把舰砸向地面敌军；否则继续撤离。
    if (unit.cleared) {
      var diveAb = ctx.content.abilities && ctx.content.abilities.apex_cleared_ship_dive;
      if (diveAb && typeof WG.getLegalAbilities === 'function') {
        try {
          var legD = (WG.getLegalAbilities(state, unit.uid) || []).filter(function (x) { return x && x.ok && x.id === 'apex_cleared_ship_dive'; })[0];
          if (legD) {
            var infoD = (typeof WG.getCaptureExitInfo === 'function') ? WG.getCaptureExitInfo(state, unit.uid) : null;
            var shipMove = Number(unit.move) || 0;
            // 清空舰每回合有 1 次免费首移 + 1 AP 移动；两步都够不到边才算“撤离概率很小”。
            var canEscapeThisRound = !!(infoD && infoD.ok && infoD.distance != null && infoD.distance <= Math.max(1, shipMove) * 2);
            if (!canEscapeThisRound) {
              var evD = bestClearedShipStrike(ctx, unit, diveAb);
              if (evD && evD.value > 0) {
                return { type: 'ability', abilityId: 'apex_cleared_ship_dive', ab: diveAb, target: evD.target, value: evD.value, label: diveAb.name || '全速冲地' };
              }
            }
          }
        } catch (eDive) { /* ignore */ }
      }
      return clearedMoveAction(ctx, unit, state);
    }
    // v0.74：黑棱任务运输舰专用移动：每次免费移动尽量向下边缘推进（AP0 也不判结束）；不转向、不攻击、不占点。
    if (isMissionTransport(unit)) {
      var trMv = transportMoveAction(ctx, unit, state);
      return trMv || { type: 'end', value: 0 };
    }
    // v0.54：Angel AP 够（≥2）且邻接低血可夺舰（HP<1/4）→ 优先跳帮（不让 hunter 击杀抢走；跳帮立即拿 VP）
    if (unit.orbitalReaction && (unit.abilities || []).indexOf('apex_board') >= 0 && ap >= 2 && typeof WG.getLegalAbilities === 'function') {
      try {
        var legB = (WG.getLegalAbilities(state, unit.uid) || []).filter(function (x) { return x && x.ok && x.id === 'apex_board'; })[0];
        if (legB) {
          var btsB = WG.getAbilityTargets(state, unit.uid, 'apex_board') || [];
          var bestB = null, bestBScore = -Infinity;
          for (var biB = 0; biB < btsB.length; biB++) {
            var tb = btsB[biB], sb = WG.getUnit(state, tb.targetUid);
            if (!sb || sb.hp <= 0 || sb.cleared || sb.boardedBy) continue;
            var edgeB = 99, csB = unitCellsNow(sb);
            for (var ciB = 0; ciB < csB.length; ciB++) {
              var cB = csB[ciB];
              edgeB = Math.min(edgeB, cB.x, cB.y, ctx.arena.width - 1 - cB.x, ctx.arena.height - 1 - cB.y);
            }
            var scB = (sb.shipKillVP || 0) * 4 + (sb.captureBonusVP || 0) * 3 + (edgeB <= 1 ? 8 : (edgeB <= 3 ? 5 : (edgeB <= 6 ? 2 : 0)));
            // 保留 v0.54 的硬规则：低血非任务舰仍可走“顶层优先跳帮”，避免 hunter 击杀抢走。
            // 未来考量只作用于任务运输舰：撤离概率太低时不再走捷径，改走普通评分与其它目标比较。
            if (isMissionTransport(sb)) {
              var scP = captureEscapeOdds(ctx, sb, unit.side, { hpOverride: sb.hp });
              if (scP < 0.6) continue;
              scB += transportMissionValue(ctx, sb, unit.side, unit) * 0.8;
            }
            if (scB > bestBScore) { bestBScore = scB; bestB = { tb: tb, sb: sb }; }
          }
          if (bestB) {
            return { type: 'ability', abilityId: 'apex_board', ab: ctx.content.abilities.apex_board, target: { arenaId: unit.arenaId, x: bestB.tb.x, y: bestB.tb.y, targetUid: bestB.tb.targetUid }, value: 1000, label: (ctx.content.abilities.apex_board || {}).name || '跳帮' };
          }
        }
      } catch (eBrd) { /* ignore */ }
    }
    var curEval = evalHex(ctx, unit, unit.x, unit.y, unit.facing, 0, true);
    var curBase = curEval.base;
    var orbitAngelAct = orbitAngelPreserve(ctx, unit);
    var lowAngelThreshold = orbitAngelAct ? 0.85 : 0.75;
    var nowPairs = actualAttackPairs(state, ctx, unit);
    // v0.61：残血天使不打近战（含斩舰刀/借过），优先回血/过载/星跃拉开；保留顶层跳帮与远程炮击。
    // v3.9：战略轨道战把“残血”门槛从 75% 提到 85%，更早进入保命模式。
    var lowAngelEscape = unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * lowAngelThreshold;
    if (lowAngelEscape) {
      nowPairs = nowPairs.filter(function (p) {
        var w0 = unit.weapons && unit.weapons[p.wi];
        return !(w0 && (weaponIsMelee(w0) || (Number(w0.range) || 1) <= 1));
      });
    }
    // v0.6/v0.56：指挥车（含非临时指挥车）只求存活：不主动开火/放技能/警戒，只用移动远离敌人（见 evalHex 的 idealScore）。
    var isMissionCmd = unit.templateId === 'concord_cmd';
    // v0.27：当前可享的移动后近战折扣（若刚移动过）驱动第一击成本。
    var nowDiscount = isMissionCmd ? 0 : pairsDiscount(nowPairs);
    var attackVal = isMissionCmd ? 0 : sumPairs(nowPairs, ap, nowDiscount);
    var bestVal = curBase + attackVal;
    var best;
    var sorted = sortPairs(nowPairs);
    if (!isMissionCmd && attackVal > 0 && sorted.length) {
      best = { type: 'attack', wi: sorted[0].wi, targetUid: sorted[0].targetUid, value: bestVal, pair: sorted[0] };
    } else {
      best = { type: 'end', value: curBase };
    }

    // ---- 技能：回血 / 范围打击 / 推坠舰
    var legalAbs = isMissionCmd ? [] : WG.getLegalAbilities(state, unit.uid);
    for (var i = 0; i < legalAbs.length; i++) {
      var info = legalAbs[i];
      if (!info.ok) continue;
      var ab = info.ability || {};
      var apCost = ab.apCost != null ? ab.apCost : 1;
      if (ab.effect === 'heal') {
        var hv = healValue(ctx, unit, ab);
        if (hv > 0) {
          // v0.61：残血天使优先星穹回响（低血/高威胁先保命，别把 AP 全换成边际输出）
          var healLowBonus = (unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * lowAngelThreshold) ? (orbitAngelAct ? 85 : 40) : 0;
          var vHeal = curBase + hv + healLowBonus + sumPairs(nowPairs, ap - apCost, 0);
          if (vHeal > bestVal + 1e-6) {
            bestVal = vHeal;
            best = { type: 'ability', abilityId: info.id, ab: ab, target: { x: unit.x, y: unit.y, arenaId: unit.arenaId }, value: vHeal, label: ab.name || info.id };
          }
        }
      } else if (ab.effect === 'repair') {
        // v0.69：战地抢修——按回复量/目标价值/被威胁程度估值；与攻击/占点同尺度比价，工程师残血危险时不修。
        if (ap < apCost) continue;
        var rv = bestRepair(ctx, unit, info, ab);
        if (!rv || !(rv.value > 0)) continue;
        if (rv.value < abilityThreshold(ctx, ab)) continue;
        var vRepair = curBase + rv.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vRepair > bestVal + 1e-6) {
          bestVal = vRepair;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: rv.target, value: vRepair, label: ab.name || info.id };
        }
      } else if (ab.effect === 'evasionBuff') {
        // v0.28 过载机动：被威胁时才用——价值 ≈ 减少的来袭伤害（hp×worth + 盾×worth×0.3）；
        // 已生效不重复用（引擎也禁止）；完全安全（来袭伤害 0）不浪费 2AP；与当前最佳动作同尺度比较，不放弃明显更高价值的攻击。
        // 施放是一次行动：消耗 2AP 与移动后近战折扣，之后能打的攻击按无折扣计。
        if (unit.evasionBuffUntil != null && state.round <= unit.evasionBuffUntil) continue;
        if (ap < apCost) continue;
        var ebBonus = ab.evasionBonus != null ? Number(ab.evasionBonus) : 40;
        var ebDur = ab.durationRounds != null ? Math.max(0, Math.floor(ab.durationRounds)) : 1;
        if (!(ebBonus > 0)) continue;
        var ebProbe = Object.assign({}, unit, { evasionBuffUntil: state.round + ebDur, evasionBuffBonus: ebBonus });
        var dmgNow = incomingDamageValue(ctx, unit, unit);
        if (!(dmgNow > 0.5)) continue; // 完全安全：不浪费 AP
        var dmgBuffed = incomingDamageValue(ctx, unit, ebProbe);
        var buffGain = Math.max(0, dmgNow - dmgBuffed);
        if (!(buffGain > 0.5)) continue;
        // 覆盖面：当轮余下 + 下一轮（durationRounds=1）→ 以当前敌方火力估 1 轮为下限，另按 1.5 倍折算下一轮残余威胁（节制估计）。
        var ebValue = buffGain * 1.5;
        if (unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * lowAngelThreshold) ebValue += (orbitAngelAct ? 95 : 40); // v0.61 残血优先过载保命；v3.9 轨道天使更早/更强保命
        var vEb = curBase + ebValue + sumPairs(nowPairs, ap - apCost, 0);
        if (vEb > bestVal + 1e-6) {
          bestVal = vEb;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: { x: unit.x, y: unit.y, arenaId: unit.arenaId }, value: vEb, label: ab.name || info.id };
        }
      } else if (ab.effect === 'launchFighter') {
        // v0.36 放飞空天战机：2AP/0CP/每回合1次；引擎 legal 已拦机库空/无落点/本轮已用；无敌人不浪费
        if (ap < apCost) continue;
        var lv = bestLaunchFighter(ctx, unit, info, ab);
        if (!lv || !(lv.value > 0)) continue;
        // v0.36：航母的首要任务是放飞（2AP；放完仍余 1AP 移动/撤离；0AP 武器/攻击仍可在之后执行）——先放飞再加权比较
        var vLv = curBase + lv.value + sumPairs(nowPairs, ap - apCost, 0) + 1000;
        if (vLv > bestVal + 1e-6) {
          bestVal = vLv;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: lv.target, value: vLv, label: ab.name || info.id };
        }
      } else if (ab.effect === 'aim') {
        // v0.73 瞄准：1AP；已瞄准且目标合法时攻击 pair 已含 +40，会优先开火；未瞄准且够2AP时 aim→fire；1AP无更好动作时先留瞄准。
        if (ap < apCost) continue;
        var am = bestAim(ctx, unit, info, ab);
        if (!am || !(am.value > 0)) continue;
        var vAim;
        if (ap >= 2) vAim = curBase + sumPairs(nowPairs, ap - apCost, 0) + am.value;
        else vAim = curBase + am.value * 0.5;
        if (vAim > bestVal + 1e-6) {
          bestVal = vAim;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: am.target, value: vAim, label: ab.name || info.id, aimBonus: am.bonus };
        }
      } else if (ab.effect === 'markTarget') {
        // v0.41 目标标记：1AP/0CP/每回合1次；让己方所有攻击对目标 +markBonus 命中（本次+下一轮）；已标记不重复、低价值不浪费
        if (ap < apCost) continue;
        var mk = bestMarkTarget(ctx, unit, info, ab);
        if (!mk || !(mk.value > 0)) continue;
        if (mk.value < abilityThreshold(ctx, ab)) continue;
        var vMk = curBase + mk.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vMk > bestVal + 1e-6) {
          bestVal = vMk;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: mk.target, value: vMk, label: ab.name || info.id };
        }
      } else if (ab.effect === 'rangeDebuff') {
        // v0.43 精神干扰：1AP/0CP/冷却1；以自身为中心半径4；敌方武器有效射程减半（最低1）至下一轮；无伤、不影响技能/轨道/跳帮/陨星。
        if (ap < apCost) continue;
        var sj = bestSpiritJam(ctx, unit, info, ab);
        if (!sj || !(sj.value > 0)) continue;
        if (sj.value < abilityThreshold(ctx, ab)) continue;
        var vSj = curBase + sj.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vSj > bestVal + 1e-6) {
          bestVal = vSj;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: sj.target, value: vSj, label: ab.name || info.id };
        }
      } else if (ab.effect === 'sabotage') {
        var svAb = bestSabotage(ctx, unit, info, ab);
        if (!svAb || !(svAb.value > 0)) continue;
        if (svAb.value < abilityThreshold(ctx, ab)) continue;
        var vSab = curBase + svAb.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vSab > bestVal + 1e-6) {
          bestVal = vSab;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: svAb.target, value: vSab, label: ab.name || info.id };
        }
      } else if (ab.effect === 'deployTurret') {
        // v0.35 布置自动炮塔：消耗 1 充能（1AP/0CP）；无充能/无合法格/无敌人不选；目标只信引擎 getAbilityTargets
        if (ap < apCost) continue;
        var dv = bestDeploy(ctx, unit, info, ab);
        if (!dv || !(dv.value > 0)) continue;
        if (dv.value < abilityThreshold(ctx, ab)) continue;
        var vDv = curBase + dv.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vDv > bestVal + 1e-6) {
          bestVal = vDv;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: dv.target, value: vDv, label: ab.name || info.id };
        }
      } else if (ab.effect === 'salvageCharge') {
        // v0.35 废物利用：舰骸回收 +1 充能（1AP/0CP；舰骸保留）；充能满/无舰骸不选；与攻击比价（无更好行动才回收）
        if (ap < apCost) continue;
        var scv = bestSalvageCharge(ctx, unit, info, ab);
        if (!scv || !(scv.value > 0)) continue;
        if (scv.value < abilityThreshold(ctx, ab)) continue;
        var vSc = curBase + scv.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vSc > bestVal + 1e-6) {
          bestVal = vSc;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: scv.target, value: vSc, label: ab.name || info.id };
        }
      } else if (ab.effect === 'moveBoost') {
        // v0.35 开足马力：0AP/1CP；受威胁或额外移动能到位时才用；生效中引擎不允许重复（bestMoveBoost 也跳过）
        var mbv = bestMoveBoost(ctx, unit, info, ab);
        if (!mbv || !(mbv.value > 0)) continue;
        var vMb = curBase + mbv.value + sumPairs(nowPairs, ap, 0);
        if (vMb > bestVal + 1e-6) {
          bestVal = vMb;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: { arenaId: unit.arenaId, x: unit.x, y: unit.y }, value: vMb, label: ab.name || info.id, boostPlan: mbv.plan || null };
        }
      } else if (ab.effect === 'boardShip') {
        // v0.20 跳帮：2AP；目标舰近战累计≥maxHp×1/4 且 ≤1 格；下回合舰毁、Angel 不可选中
        var bts = [];
        try { bts = WG.getAbilityTargets(state, unit.uid, info.id) || []; } catch (e) { bts = []; }
        for (var bti = 0; bti < bts.length; bti++) {
          var bt = bts[bti];
          var bShip = WG.getUnit(state, bt.targetUid);
          if (!bShip || bShip.hp <= 0 || bShip.boardedBy || bShip.cleared) continue;
          // v0.53 跳帮重做：引擎只给“邻近且当前 HP<maxHp×1/4”的敌舰；成功后该舰转 apex/cleared、
          // 立即按 shipKillVP 给 VP；贴边撤离还拿 captureBonusVP。不再“下回合必毁/不可选中/meleeDamage 门槛”。
          var bWorth = worthOf(ctx, bShip);
          var bVP = vpWorthFor(ctx);
          // 离边近（占格任一格到地图边缘的最小距离）：越近越容易拿 captureBonusVP
          var bEdge = 99, bCells = unitCellsNow(bShip);
          for (var bci = 0; bci < bCells.length; bci++) {
            var bc0 = bCells[bci];
            bEdge = Math.min(bEdge, bc0.x, bc0.y, ctx.arena.width - 1 - bc0.x, ctx.arena.height - 1 - bc0.y);
          }
          // v0.75 未来考量：撤离概率不再只看“离边近不近”，还看敌方下一轮能不能打沉它。
          var escChance = captureEscapeOdds(ctx, bShip, unit.side, { hpOverride: bShip.hp });
          var killVP = (bShip.shipKillVP || 0) * bVP;
          var capVP = (bShip.captureBonusVP || 0) * bVP;
          // 立即船VP + 撤离奖励机会 + 该舰剩余战力/占位（现在归我方，仍可打）+ 近边优先
          var vBoard = killVP + capVP * escChance + (bShip.hp + (bShip.shield || 0) * 0.3 + 1.6) * bWorth * 0.35 + (bEdge <= 3 ? 6 : 0);
          // 任务运输舰：把“撤离成功后的第5回合支援”和“阻止黑棱到站增援”按撤离概率计入跳帮价值。
          if (isMissionTransport(bShip)) {
            var bm = transportMissionDef(ctx, bShip);
            if (bm) {
              if (bm.captureSupport && bm.captureSupport.side === unit.side) {
                vBoard += liveUnitsWorth(ctx, bm.captureSupport.side, bm.captureSupport.units) * 6 * escChance;
              }
              if (bm.reward && bm.reward[bShip.side]) {
                vBoard += liveUnitsWorth(ctx, bShip.side, bm.reward[bShip.side].units) * 1.2;
              }
            }
          }
          var vB = curBase + vBoard + sumPairs(nowPairs, ap - apCost, 0);
          if (vB > bestVal + 1e-6) {
            bestVal = vB;
            best = { type: 'ability', abilityId: info.id, ab: ab, target: { arenaId: unit.arenaId, x: bt.x, y: bt.y, targetUid: bt.targetUid }, value: vB, label: ab.name || info.id };
          }
        }
      } else if (ab.effect === 'teleportShot') {
        // v0.63：瞬移弹（1AP/0CP/cooldown2）——直接 HP 伤害；优先高 worth/可击杀/占点目标。
        if (ap < apCost) continue;
        var tsv = bestTeleportShot(ctx, unit, info, ab);
        if (!tsv || !(tsv.value > 0)) continue;
        if (tsv.value < abilityThreshold(ctx, ab)) continue;
        var vTs = curBase + tsv.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vTs > bestVal + 1e-6) {
          bestVal = vTs;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: tsv.target, value: vTs, label: ab.name || info.id };
        }
      } else if (ab.effect === 'trainRing' || ab.effect === 'umbrella' || ab.effect === 'sermon') {
        // v0.64：安妮三技能（8号环/35号伞/52号布道）——self-target；按环上敌我权重、承伤/回血、魅惑预览估值。
        if (ap < apCost) continue;
        var railV = ab.effect === 'trainRing' ? bestTrainRing(ctx, unit, info, ab)
          : (ab.effect === 'umbrella' ? bestUmbrella(ctx, unit, info, ab) : bestSermon(ctx, unit, info, ab));
        if (!railV || !(railV.value > 0)) continue;
        if (railV.value < abilityThreshold(ctx, ab)) continue;
        var vRail = curBase + railV.value + sumPairs(nowPairs, ap - apCost, 0);
        if (vRail > bestVal + 1e-6) {
          bestVal = vRail;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: railV.target, value: vRail, label: ab.name || info.id };
        }
      } else if (ab.effect === 'restoreAP') {
        // v0.14 委以重任：3CP / 0AP / 每单位一次 / +2AP；比较“多 2AP”后的最佳行动价值 vs 当前最佳（CP 机会成本 +6）
        var cpE = ab.cpCost || 0;
        if (cpE > 0 && cpAvailable(ctx, unit) < cpE) continue;
        if (ab.oncePerUnit && unit.usedOnce && unit.usedOnce[info.id]) continue;
        var maxAPE = maxAPForUnit(unit, rules);
        var gainE = Math.min(maxAPE, ap + (ab.apGain != null ? ab.apGain : 2)) - ap;
        if (gainE <= 0) continue;
        var apNew = ap + gainE;
        var vE;
        var miE = moveInfoOf(state, unit);
        if (unitMoveOf(unit) > 0 && miE && miE.ok && apNew >= (miE.cost || 0)) {
          var mvE = bestMove(ctx, unit, apNew - (miE.cost || 0));
          vE = mvE ? mvE.value : (curBase + sumPairs(actualAttackPairs(state, ctx, unit), apNew, 0));
        } else {
          // 委以重任本身是一次行动 → 移动后的近战折扣被消耗（v0.27）；之后原地攻击无折扣。
          vE = curBase + sumPairs(actualAttackPairs(state, ctx, unit), apNew, 0);
        }
        if (vE > bestVal + 6) {
          bestVal = vE;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: { x: unit.x, y: unit.y, arenaId: unit.arenaId }, value: vE, label: ab.name || info.id };
        }
      } else if (ab.effect === 'strike' || ab.effect === 'wreckPush' || ab.effect === 'orbitalLaser') {
        var cpCost = ab.cpCost || 0;
        if (cpCost > 0 && cpAvailable(ctx, unit) < cpCost) continue;
        if (ab.requiresOrbitalControl && WG.getOrbitalControl(state).side !== ctx.side) continue;
        if (ab.requiresOrbitalControl && orbitalDisabledFor(state, ctx.side)) continue; // v0.6：轨道节点损失 → 帝国轨道技能不可用
        var ev;
        if (ab.effect === 'orbitalLaser') {
          ev = bestOrbitalLaser(ctx, unit, info, ab);
          if (!ev || !(ev.value > 0)) continue;
          if (ev.value < abilityThreshold(ctx, ab)) continue;
        } else if (ab.effect === 'strike' && isSmokeAbility(ctx, ab)) {
          // 烟幕：0 伤地形技能，单独按“挡敌方激光”的价值判断（不当作普通 strike）。
          ev = bestSmoke(ctx, unit, info, ab);
          if (!ev || !(ev.value > 0)) continue;
          if (ev.value < smokeThreshold(ctx, ab)) continue;
        } else {
          ev = ab.effect === 'strike' ? bestStrike(ctx, unit, info) : bestWreckPush(ctx, unit, info);
          if (!ev || !(ev.value > 0)) continue;
          if (ev.value < abilityThreshold(ctx, ab)) continue;
        }
        var actAP = (ab.effect === 'wreckPush' && ev.free) ? 0 : apCost; // v0.44：免费星陨 0AP
        var vAb = curBase + ev.value + sumPairs(nowPairs, ap - actAP, 0);
        if (vAb > bestVal + 1e-6) {
          bestVal = vAb;
          best = { type: 'ability', abilityId: info.id, ab: ab, target: ev.target, value: vAb, label: ab.name || info.id, wreckId: ev.wreckId };
        }
      }
    }

    // ---- 跃迁（apex）：当作一次“瞬移型移动”来比价
    if (w.blink > 0 && !isMissionCmd) {
      for (var bi = 0; bi < legalAbs.length; bi++) {
        var binfo = legalAbs[bi];
        if (!binfo.ok || !binfo.ability || binfo.ability.effect !== 'blink') continue;
        var bv = bestBlink(ctx, unit, binfo);
        // v0.61：残血天使把星跃当脱离手段（bestBlink 已按落点威胁/输出比较；这里提高生存优先级）
        if (bv && unit.templateId === 'apex_vanguard' && unit.hp <= (unit.maxHp || 1) * 0.75) bv.value += 40;
        if (bv && bv.value > bestVal + 1e-6) {
          bestVal = bv.value;
          best = { type: 'ability', abilityId: binfo.id, ab: binfo.ability, target: { x: bv.x, y: bv.y, arenaId: unit.arenaId }, value: bv.value, label: binfo.ability.name || binfo.id };
        }
      }
    }

    // v0.72：工程师能立刻击杀占点敌人时，先打掉（击杀后剩余 AP 再上点）；不为“多走一格”把上点 AP 花掉。
    if (isTurretSupport(unit) && ap >= 1 && sorted && sorted.length) {
      for (var okp = 0; okp < sorted.length; okp++) {
        var pk = sorted[okp];
        if (!pk.kill || pk.apCost > ap) continue;
        var tk = WG.getUnit(state, pk.targetUid);
        if (!tk || tk.hp <= 0) continue;
        var tOnObj = false;
        for (var oko = 0; oko < (ctx.objectives || []).length; oko++) {
          var objK = ctx.objectives[oko];
          if (!objK.destroyed && objK.x === tk.x && objK.y === tk.y) { tOnObj = true; break; }
        }
        if (tOnObj) return { type: 'attack', wi: pk.wi, targetUid: pk.targetUid, value: curBase + pk.value, pair: pk };
      }
    }
    // ---- 移动（v0.26：非舰每次 1AP；战舰每回合前 N 次免费；可多次移动；AP0 有免费舰移仍可动）
    if (unitMoveOf(unit) > 0) {
      var miC = moveInfoOf(state, unit);
      if (miC && miC.ok && miC.canAfford) {
        var mvCost = miC.cost || 0;
        // v0.35：移动优先扣 moveBonusAP（只用于移动）；移动后正常 AP = ap − (cost − 额外AP支付部分)
        var bonusPay = Math.min(unit.moveBonusAP || 0, mvCost);
        // v0.54：工程师开马力时记录已走过的格，后续额外AP只向前推进、不回折；boost 结束即清空
        var engAvoid = null;
        if (isTurretSupport(unit)) {
          if ((unit.moveBonusAP || 0) > 0) {
            if (!unit._aiBoostVisited) unit._aiBoostVisited = {};
            unit._aiBoostVisited[cellKey(unit.x, unit.y)] = true;
            engAvoid = unit._aiBoostVisited;
          } else { delete unit._aiBoostVisited; delete unit._aiBoostPlan; } // v0.72：buff/额外AP 结束即清计划
        }
        // v0.72：同一次激活内没有攻击/技能事件时，不立刻走回刚离开的格（防 A→B→A 抖动）
        var avoidAll = engAvoid;
        if (unit._aiPrevMoveFrom) {
          if (!avoidAll) avoidAll = {};
          else avoidAll = Object.assign({}, avoidAll);
          avoidAll[cellKey(unit._aiPrevMoveFrom.x, unit._aiPrevMoveFrom.y)] = true;
        }
        var mv = bestMove(ctx, unit, ap - (mvCost - bonusPay), avoidAll); // 移动后剩余 AP
        // v0.48/v0.72：工程师（炮塔支援）不要无意义移动空耗移动AP；额外AP也不自动放行
        if (mv && isTurretSupport(unit) && !engineerMoveUseful(ctx, unit, mv, curBase)) mv = null;
        // v0.73 高萌首轮：裂星炮船武器 0AP，先开火再移动；有合法攻击时不让更值钱的 move 抢在攻击前。
        // 仅 apex_fireboat（黑棱/其它单位完全不变）；攻击后若还有 AP/可选目标，后续 chooseAction 仍可移动/占点。
        var apexFireboatFireFirst = (unit.side === 'apex' && unit.templateId === 'apex_fireboat' && attackVal > 1e-9 && sorted && sorted.length && best && best.type === 'attack');
        // v0.73：炮车 2AP 且当前最优是“瞄准→发射”时，不让 move 先花掉 AP（否则只剩 1AP 只能瞄准、当回合无法发射）。
        var aimFirst = (ap >= 2 && best && best.type === 'ability' && best.ab && best.ab.effect === 'aim');
        if (mv && !apexFireboatFireFirst && !aimFirst) {
          if (mv.value > bestVal + 1e-6) {
            bestVal = mv.value;
            best = { type: 'move', x: mv.x, y: mv.y, value: mv.value, offense: mv.offense || 0 };
          }
        }
      }
    }
    // v0.72：取消 v0.40 “开足马力必须先把额外移动 AP 走完”的强制移动；额外 AP 只在移动比当前攻击/技能更值时才用。

    // ---- 转向（v0.8：0 AP，但本次激活命中 −15；转完还能打才值）
    if (!isMissionCmd && rules.facingArcs && unit.arc < 360 && !unit.turnPenalty) {
      var bestF = -1, bestFVal = -Infinity;
      for (var f = 0; f < 6; f++) {
        if (f === unit.facing) continue;
        // 转向是一次行动 → 消耗掉移动后的近战折扣（v0.27）：discountOverride=0。
        var re = evalHex(ctx, unit, unit.x, unit.y, f, ap, false, false, 15, 0);
        var rv = curBase + re.offense;
        if (rv > bestFVal + 1e-9) { bestFVal = rv; bestF = f; }
      }
      if (bestF >= 0 && bestFVal > bestVal + 1e-6) {
        bestVal = bestFVal;
        best = { type: 'rotate', facing: bestF, value: bestFVal };
      }
    }

    // ---- 警戒
    if (!isMissionCmd && rules.overwatchEnabled !== false && !unit.overwatch && !unit.alwaysOverwatch && unitHasOverwatchWeapon(unit) && ap >= 1) {
      var ow = overwatchValue(ctx, unit, nowPairs, ap);
      var vOw = curBase + ow;
      if (vOw > bestVal + 1e-6) {
        bestVal = vOw;
        best = { type: 'overwatch', value: vOw };
      }
    }

    // v0.48：空天战机不发呆——无攻击/无更好技能时，若还有移动力就兜底前压/占位（不原地空过）
    if (unit.fighter && !best) {
      try {
        var mf = moveInfoOf(state, unit);
        if (mf && mf.ok && mf.canAfford) {
          var mvf = bestMove(ctx, unit, ap - ((mf.cost || 0) - Math.min(unit.moveBonusAP || 0, mf.cost || 0)));
          if (mvf && (mvf.x !== unit.x || mvf.y !== unit.y)) return { type: 'move', x: mvf.x, y: mvf.y, value: mvf.value };
        }
      } catch (eF) { /* ignore */ }
    }
    return best;
  }

  // v0.48：工程师移动是否值得（只有部署/回收/占点/躲明显威胁/收益>1.5 才动）
  function engineerMoveUseful(ctx, unit, mv, curBase) {
    if (!mv) return false;
    // v0.72：开马力时记录了“为到达射程/目标”的移动计划，允许走必要步（否则开马力会零移动空放）
    if ((unit.moveBonusAP || 0) > 0 && unit._aiBoostPlan) return true;
    // v0.72：额外移动 AP 不再无条件放行；必须真能占点/部署/躲威胁才动（残值不空耗）
    // v0.48：只有“移动本身”能到部署位（下一轮炮塔能打）/占点/躲致命威胁才动；纯走位不耗AP
    if ((unit.charge || 0) > 0) {
      // 部署：移动到离敌≤8 的格子（下一轮可放炮塔）；不因“旁边有空格”就动
      for (var ed = 0; ed < ctx.enemies.length; ed++) {
        var eD = ctx.enemies[ed];
        if (eD && eD.hp > 0 && WG.hexDistance(mv.x, mv.y, eD.x, eD.y) <= 8) return true;
      }
    }
    for (var oi = 0; oi < (ctx.objectives || []).length; oi++) {
      if (ctx.objectives[oi].x === mv.x && ctx.objectives[oi].y === mv.y) return true; // 占点
    }
    try {
      var before = incomingDamageValue(ctx, unit, unit);
      var probe = Object.assign({}, unit, { x: mv.x, y: mv.y });
      var after = incomingDamageValue(ctx, unit, probe);
      // v0.48：躲“致命威胁”才动（当前 >8 且降幅 >35%），轻微走位不耗AP
      if (before > 8 && before - after > Math.max(3, before * 0.35)) return true;
    } catch (eT) { /* ignore */ }
    return false; // v0.48：纯走位（哪怕评分小涨）不耗AP；只有部署/回收/占点/躲明显威胁才动
  }

  // v0.38：AP0 时是否仍有 0AP 行动（近身格斗 AP1 + 移动后近战折扣 = 0AP；或 0AP 技能）。
  // 旧逻辑只检查 0AP 技能，导致“移动后用 0AP 近身格斗”被提前结束激活；新近战需要它。
  function hasZeroCostAction(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return false;
    try {
      var lz = WG.getLegalAbilities(state, uid) || [];
      for (var zi = 0; zi < lz.length; zi++) {
        if (lz[zi] && lz[zi].ok && lz[zi].ability && (lz[zi].ability.apCost != null ? lz[zi].ability.apCost : 1) === 0) return true;
      }
    } catch (e0) { /* ignore */ }
    for (var wi = 0; wi < (u.weapons || []).length; wi++) {
      var wp = u.weapons[wi];
      if (wp.overwatchOnly) continue;
      var ac = attackCostOf(state, u, wi);
      if (!ac || !ac.ok || !ac.affordable || ac.cost > 0) continue;
      try { if ((WG.getAttackTargets(state, uid, wi) || []).length) return true; } catch (e1) { /* ignore */ }
    }
    return false;
  }

  // ================================================================ 执行一次激活
  // v0.56：清空舰 0 AP 时用 1 CP 借同战场相邻天使的“陨星之手（清空舰）”砸向地面（0 AP、不占当前激活）。
  function maybeClearedShipThrow(state, side, w) {
    if (!state || state.winner) return null;
    if (typeof WG.getOutOfTurnAbilities !== 'function') return null;
    if (((state.cp && state.cp[side]) || 0) < 1) return null;
    var ab = state.content.abilities && state.content.abilities.apex_cleared_ship_throw;
    if (!ab) return null;
    var ctx = null;
    for (var ai = 0; ai < state.arenaOrder.length; ai++) {
      var aid = state.arenaOrder[ai], arena = state.arenas[aid];
      if (!arena || aid !== state.phase) continue;
      for (var ui = 0; ui < arena.units.length; ui++) {
        var ship = arena.units[ui];
        if (!ship || !ship.cleared || ship.side !== side || ship.hp <= 0 || (ship.ap || 0) > 0) continue;
        // v0.56：靠边/本回合两步能撤离的先保撤离（captureBonusVP），不立刻 1CP 砸掉；只有撤离无望才用
        var cinfo = null;
        try { if (typeof WG.getCaptureExitInfo === 'function') cinfo = WG.getCaptureExitInfo(state, ship.uid); } catch (eCI) { cinfo = null; }
        if (cinfo && cinfo.ok) {
          if (cinfo.canEscapeNow) continue;
          var twoStep = Math.max(1, Number(ship.move) || 0) * 2;
          if (cinfo.distance != null && cinfo.distance <= twoStep) continue;
        }
        var outs = [];
        try { outs = WG.getOutOfTurnAbilities(state, ship.uid) || []; } catch (e0) { outs = []; }
        var leg = null;
        for (var oi = 0; oi < outs.length; oi++) if (outs[oi] && outs[oi].id === 'apex_cleared_ship_throw' && outs[oi].ok) { leg = outs[oi]; break; }
        if (!leg) continue;
        if (!ctx) ctx = buildCtx(state, side, w);
        var ev = bestClearedShipStrike(ctx, ship, ab);
        if (!ev || !(ev.value > 0)) continue;
        var th = 6;
        try { th = Math.max(6, abilityThreshold(ctx, ab)); } catch (e1) { th = 6; }
        if (ev.value < th) continue;
        return { shipUid: ship.uid, target: ev.target, value: ev.value, ab: ab };
      }
    }
    return null;
  }

  function runActivation(state, side, uid, w, actOpts) {
    var maxActions = (actOpts && isNum(actOpts.maxActions) && actOpts.maxActions >= 1) ? Math.floor(actOpts.maxActions) : null; // v0.40/task-45：演示用逐动作
    var limitReached = false;
    var held = false;
    var actions = [];
    var summary = [];
    var guard = 0, fails = 0;
    var unit0 = WG.getUnit(state, uid);
    if (!unit0) return { ok: false, error: '单位不存在', summary: '', actions: actions };
    var startArena = unit0.arenaId;
    var switchedTo = {};
    switchedTo[startArena + '|' + unit0.domain] = true; // 防止同一次激活里来回换形态
    var switchTries = 0;
    while (guard++ < 24) {
      if (state.winner) break;
      // v0.56：0 AP 清空舰 + 相邻天使 + 1CP → 先借陨星之手砸地（不占当前单位激活；outOfTurn）
      var outThrow = maybeClearedShipThrow(state, side, w);
      if (outThrow) {
        var ores = WG.useAbility(state, outThrow.shipUid, 'apex_cleared_ship_throw', outThrow.target);
        if (ores && ores.ok) {
          actions.push({
            type: 'ability', abilityId: 'apex_cleared_ship_throw', arenaId: outThrow.target.arenaId,
            x: outThrow.target.x, y: outThrow.target.y, affected: ores.affected, clearedShipStrike: true, clearedShipThrow: true,
            shipUid: outThrow.shipUid, shipName: ores.shipName || undefined, targetArenaId: ores.targetArenaId || outThrow.target.arenaId
          });
          summary.push('清空舰·借陨星之手');
          continue;
        }
        break;
      }
      var u = WG.getUnit(state, uid);
      if (!u || u.done || u.boarded) break; // v0.20：跳帮后 Angel 不可操作
      var miLoop = moveInfoOf(state, uid);
      if (u.ap <= 0) {
        var canMv0 = miLoop && miLoop.ok && miLoop.canAfford;
        // v0.38：0AP 行动（近身格斗移动后折扣 / 0AP 技能）仍可继续；没有才结束
        var zOk0 = hasZeroCostAction(state, uid);
        if (!canMv0 && !zOk0) break;
      }
      if (state.activeSide !== side || (state.phase !== startArena && state.actingUid !== uid)) break; // v0.51：跨场转场后在目的地继续本激活
      var ctx = buildCtx(state, side, w);
      // 多领域：当前激活闲着时，克制地考虑转场（换形态/跨战场）；单领域单位不进入此分支。
      if (isMultiDomain(u) && switchTries < 2 && typeof WG.getDomainSwitches === 'function') {
        var plan = null;
        switchTries++;
        var swOpts = null;
        if (u.deepStrike || u.templateId === 'concord_paladin') {
          // v0.9：与当前最佳动作比（跨层结束激活）；非空闲也可抢轨道/回地面砸陨星；v0.26 圣骑追猎 Angel
          try {
            var bn = chooseAction(state, ctx, u);
            swOpts = { bestVal: (bn && bn.value != null) ? bn.value : null };
          } catch (e2) { swOpts = null; }
        }
        try { plan = maybeDomainSwitch(state, ctx, u, w, swOpts); } catch (e) { plan = null; }
        if (plan && plan.steps && plan.steps.length) {
          var didSwitch = false;
          for (var si = 0; si < plan.steps.length; si++) {
            var step = plan.steps[si];
            var curU = WG.getUnit(state, uid);
            if (!curU || state.winner) break;
            var keyTo = (step.target && step.target.arenaId) || curU.arenaId;
            if (switchedTo[keyTo + '|' + step.toDomain]) break;
            var swRes = WG.switchDomain(state, uid, step.toDomain, step.target || undefined);
            if (!swRes || !swRes.ok) break;
            switchedTo[(swRes.arenaId || keyTo) + '|' + step.toDomain] = true;
            didSwitch = true;
            var dname = (WG.DOMAIN_NAMES && WG.DOMAIN_NAMES[step.toDomain]) || step.toDomain;
            var aname = (state.arenas[swRes.arenaId] && state.arenas[swRes.arenaId].name) || swRes.arenaId || '';
            actions.push({ type: 'switchDomain', toDomain: step.toDomain, fromDomain: swRes.fromDomain, arenaId: swRes.arenaId, x: swRes.x, y: swRes.y, cost: swRes.cost, arenaChanged: !!swRes.arenaChanged, descending: swRes.fromDomain === 'space' && (swRes.toDomain === 'ground' || swRes.toDomain === 'air') });
            summary.push((swRes.arenaChanged ? '转场→' : '换形态→') + dname + (swRes.arenaChanged ? '（' + aname + '）' : ''));
            if (maxActions && actions.length >= maxActions) { limitReached = true; break; }
            if (swRes.arenaChanged) break;
          }
          if (limitReached) break;
          if (didSwitch) {
            if (state.winner) break;
            var uAfter = WG.getUnit(state, uid);
            if (!uAfter || uAfter.done || uAfter.boarded || state.activeSide !== side || (state.phase !== startArena && state.actingUid !== uid)) break;
            var miAfter = moveInfoOf(state, uid);
            if (!(uAfter.ap > 0 || (miAfter && miAfter.ok && miAfter.canAfford))) break;
            continue; // 同战场换形态：本次激活继续
          }
        }
      }
      var choice = chooseAction(state, ctx, u);
      if (!choice || choice.type === 'end') break;
      // v0.73 高萌天使之羽：主动分次激活（只收低价值尾段）。
      // 满足：本次激活已做过行动、仍有 AP、另有可动友军，且当前最佳是“不会带来任何可攻击机会的移动”
      // （bestMove 的 offense≈0，即纯走位），或只剩 1 AP 时的警戒。此时不把尾段 AP 花掉，暂存保留 AP，
      // 等另一支友军行动后再回来用；前方还有攻击/技能的移动不提前收手。仅高萌（apex）天使启用。
      var lowValueTail = false;
      if (choice.type === 'move' && typeof choice.offense === 'number' && choice.offense <= 1e-6) lowValueTail = true;
      else if (choice.type === 'overwatch' && (u.ap || 0) === 1) lowValueTail = true;
      if (side === 'apex' && u.splitActivation === true && (u.ap || 0) >= 1 && state.activationUid === uid && state.activeSide === side && lowValueTail) {
        try {
          var chkPro = (typeof WG.canHoldActivation === 'function') ? WG.canHoldActivation(state, uid) : null;
          if (chkPro && chkPro.ok && typeof WG.holdActivation === 'function') {
            // v0.73 第2轮：只有“另一支友军会真的做动作”时才值得把尾段 AP 留后；若其他可动友军都只会直接结束，
            // 暂存就只是把同一串动作拆成两次激活（纯拆分），不如现在做完。临时解除激活锁来询问友军行动意愿，随后恢复。
            var otherActs = false;
            var meaningfulOthers = [];
            var prevActUid = state.activationUid;
            try {
              state.activationUid = null;
              var otherUids = chkPro.otherUids || [];
              for (var oiPro = 0; oiPro < otherUids.length; oiPro++) {
                var ouPro = WG.getUnit(state, otherUids[oiPro]);
                if (!ouPro || ouPro.uid === uid || ouPro.done || ouPro.boarded || ouPro.arenaId !== state.phase) continue;
                var ocPro = chooseAction(state, ctx, ouPro);
                if (ocPro && ocPro.type !== 'end') meaningfulOthers.push(ouPro);
              }
              // 进一步：只有“会真的先于天使行动”的友军才值得等；若 pickUnit 仍会先选天使，
              // 说明其他友军虽然有事可做（或只是结束的炮船先动后），天使仍会紧接着被选回来，等于纯拆分。
              if (meaningfulOthers.length) {
                var pickList = [u].concat(meaningfulOthers);
                var nextPick = pickUnit(state, ctx, pickList);
                if (nextPick && nextPick.uid !== uid) otherActs = true;
              }
            } finally {
              state.activationUid = prevActUid;
            }
            if (otherActs) {
              var hresPro = WG.holdActivation(state, uid);
              if (hresPro && hresPro.ok) {
                held = true;
                actions.push({ type: 'reserve', unitUid: uid, ap: u.ap, proactive: true });
                summary.push('暂存待命(保留 ' + u.ap + ' AP)');
                break;
              }
            }
          }
        } catch (eProHold) { /* 保持旧行为，继续执行当前动作 */ }
      }
      var res = null, label = '';
      if (choice.type === 'attack') {
        var target = WG.getUnit(state, choice.targetUid);
        var tname = target ? target.name : '目标';
        res = WG.attack(state, uid, choice.targetUid, choice.wi);
        if (res && res.ok) {
          actions.push({ type: 'attack', weaponIndex: choice.wi, targetUid: choice.targetUid, targetX: target ? target.x : undefined, targetY: target ? target.y : undefined, hit: !!res.hit, killed: !!res.killed, damage: res.damage, hpDamage: res.hpDamage, deflected: !!res.deflected, recoil: res.recoil || null, targetDescending: !!(target && target.descending && target.descendingRound === state.round), crossfirePenalty: res.crossfirePenalty || 0 });
          label = (res.hit ? (res.killed ? '击毁 ' : '命中 ') : '未命中 ') + tname;
        }
      } else if (choice.type === 'ability') {
        res = WG.useAbility(state, uid, choice.abilityId, choice.target);
        if (res && res.ok) {
          // v0.72：开马力后记录移动计划（工程师/通用），后续 engineerMoveUseful 允许走朝向目标的必要步
          if (choice.abilityId === 'apex_full_throttle' && choice.boostPlan) {
            var boostU = WG.getUnit(state, uid);
            if (boostU) boostU._aiBoostPlan = choice.boostPlan;
          }
          actions.push({ type: 'ability', abilityId: choice.abilityId, arenaId: (choice.target && choice.target.arenaId) || state.phase, affected: res.affected, healed: res.healed, shieldRestored: res.shieldRestored, friendlyFire: !!res.friendlyFire, laser: !!res.laser, beamId: res.beamId || null, reactions: (res.reactions && res.reactions.length) ? res.reactions.length : 0, x: choice.target && choice.target.x, y: choice.target && choice.target.y, objectiveId: choice.target && choice.target.objectiveId, objectiveVp: res.objectiveVp != null ? res.objectiveVp : undefined, vpGained: res.vpGained != null ? res.vpGained : undefined, apGain: res.apGain, boarded: !!res.boarded, targetUid: res.targetUid || (choice.target && choice.target.targetUid) || undefined, shipName: res.shipName || undefined, clearedShipStrike: !!res.clearedShipStrike, clearedShipDive: !!res.clearedShipDive, clearedShipThrow: !!res.clearedShipThrow });
          label = (choice.label || choice.abilityId) + (res.affected != null ? '×' + res.affected : '');
        }
      } else if (choice.type === 'move') {
        var mvFromX = u.x, mvFromY = u.y; // v0.72：记录这次移动的起点，供同一激活防原路折返
        res = WG.moveUnit(state, uid, choice.x, choice.y);
        if (res && res.ok) {
          var mx = res.to ? res.to.x : choice.x, my = res.to ? res.to.y : choice.y;
          var movedU = WG.getUnit(state, uid);
          if (movedU) movedU._aiPrevMoveFrom = { x: mvFromX, y: mvFromY };
          actions.push({ type: 'move', to: { x: mx, y: my }, died: !!res.died });
          label = '移动(' + mx + ',' + my + ')' + (res.died ? ' 阵亡' : '');
        }
      } else if (choice.type === 'rotate') {
        res = WG.rotateUnit(state, uid, choice.facing);
        if (res && res.ok) { actions.push({ type: 'rotate', facing: choice.facing }); label = '转向'; }
      } else if (choice.type === 'overwatch') {
        res = WG.setOverwatch(state, uid);
        if (res && res.ok) { actions.push({ type: 'overwatch' }); label = '警戒'; }
      } else {
        break;
      }
      if (!res || !res.ok) {
        fails++;
        if (fails >= 3) break;
        continue;
      }
      fails = 0;
      if (label) summary.push(label);
      // v0.72：攻击/技能/警戒等新事件发生 → 解除“不能立刻回到上一格”的防抖
      if (res && res.ok && (choice.type === 'attack' || choice.type === 'ability' || choice.type === 'overwatch' || choice.type === 'rotate')) {
        var actedU = WG.getUnit(state, uid);
        if (actedU) delete actedU._aiPrevMoveFrom;
      }
      if (maxActions && actions.length >= maxActions) { limitReached = true; break; }
      if (choice.type === 'move' && res && res.died) break;
    }
    // 收尾：若该单位仍是当前行动方且没结束，结束它的激活（保证每次调用都有进展）
    // v0.40/task-45：达到 maxActions 时直接停（不提前 endActivation），后续 act 可继续同一单位。
    var fin = WG.getUnit(state, uid);
    // v0.72：天使之羽分次激活——chooseAction 已决定结束、但仍有 AP 且还有别的可动己方单位时，暂存待命（保留 AP），
    // 不结束、不换边；act 下次会选另一支单位。只有 canHoldActivation 允许时才做（无其他单位/已用过分次/转场连续行动等仍走 end）。
    if (!held && !limitReached && !state.winner && fin && !fin.done && fin.splitActivation === true && (fin.ap || 0) > 0 && state.activationUid === uid && state.activeSide === side && (state.phase === startArena || state.actingUid === uid) && typeof WG.canHoldActivation === 'function' && typeof WG.holdActivation === 'function') {
      try {
        var chold = WG.canHoldActivation(state, uid);
        if (chold && chold.ok) {
          var hres = WG.holdActivation(state, uid);
          if (hres && hres.ok) {
            held = true;
            actions.push({ type: 'reserve', unitUid: uid, ap: fin.ap });
            summary.push('暂存待命(保留 ' + fin.ap + ' AP)');
          }
        }
      } catch (eHold) { held = false; }
    }
    // v0.13：AP0 未移动仍可移动；若 AI 选择不再动（结束/没法动）要主动结束激活（否则会卡在 AP0 未 done）
    if (!held && !limitReached && !state.winner && fin && !fin.done && state.activeSide === side && (state.phase === startArena || state.actingUid === uid)) { // v0.26：AI 决定结束时主动结束激活；v0.51 跨场转场后也可结束并恢复原阶段
      var er = WG.endActivation(state, uid);
      if (er && er.ok) { actions.push({ type: 'end' }); }
    }
    if (state.winner) summary.push('战斗结束');
    var after = WG.getUnit(state, uid);
    if (after && !limitReached) delete after._aiPrevMoveFrom; // v0.72：激活结束即清（下一次激活可自由走回）
    var progressed = !!state.winner || !after || after.done || state.activeSide !== side || (state.phase !== startArena && state.actingUid !== uid) || actions.length > 0;
    return {
      ok: progressed, unitUid: uid, summary: summary.join(' → ') || '结束行动', actions: actions,
      error: progressed ? undefined : '无法结束激活'
    };
  }

  // ================================================================ 选单位
  function pickUnit(state, ctx, ready) {
    // v0.74 硬优先级：黑棱任务运输舰先走（每阶段免费移动一次，不能被其它单位挤到最后）。
    for (var tpi = 0; tpi < ready.length; tpi++) {
      if (isMissionTransport(ready[tpi])) return ready[tpi];
    }
    // v0.61 硬优先级：先让能放飞的航母动（战机出场的前提），再让够得着敌人的空天战机动（先拉交叉），
    // 然后才轮到重武器/其他单位。用户观战：只靠加分时，重武器的高攻击值会把航母和战机挤到后面。
    var fLaunch = null;
    for (var li = 0; li < ready.length; li++) {
      var lu = ready[li];
      if (!lu || !lu.carrier) continue;
      var labs = WG.getLegalAbilities(state, lu.uid) || [];
      for (var lj = 0; lj < labs.length; lj++) {
        if (!labs[lj].ok || !labs[lj].ability || labs[lj].ability.effect !== 'launchFighter') continue;
        var lpick = bestLaunchFighter(ctx, lu, labs[lj], labs[lj].ability);
        if (lpick && lpick.value > 0) { fLaunch = lu; break; }
      }
      if (fLaunch) break;
    }
    if (fLaunch) return fLaunch;
    // 压点战机先走：它去占/抢回高价值据点（但不放弃开火）；其余战机随后去侧后拉交叉。
    if (ctx.fighterGuard) {
      for (var gfi = 0; gfi < ready.length; gfi++) {
        if (ready[gfi] && ready[gfi].uid === ctx.fighterGuard.uid) return ready[gfi];
      }
    }
    var fBest = null, fBestScore = -Infinity;
    for (var fi = 0; fi < ready.length; fi++) {
      var fu = ready[fi];
      if (!fu || !fu.fighter) continue;
      var fsp = fighterStrikePotential(ctx, fu);
      if (!fsp.canAttack && !fsp.canReach) continue;
      var fsc = (fsp.canAttack ? 1000 : 500) + (fsp.canReach ? 50 : 0);
      if (fsc > fBestScore + 1e-9) { fBestScore = fsc; fBest = fu; }
    }
    if (fBest) return fBest;
    var best = null, bestScore = -Infinity;
    for (var i = 0; i < ready.length; i++) {
      var u = ready[i];
      var score = 0;
      // v0.6/v0.56：指挥车只求活下去：低优先（让护航/其它单位先动），不主动攻击/放技能。
      var isMissionCmd = u.templateId === 'concord_cmd';
      if (isMissionCmd) score -= 8;
      if (u.templateId === 'concord_paladin') score += 8; // v0.21/v0.57：重装先动靠近，给后续攻击压敌方闪避（光环；不再专指天使）
      var pairs = isMissionCmd ? [] : actualAttackPairs(state, ctx, u);
      var atk = isMissionCmd ? 0 : sumPairs(pairs, u.ap, pairsDiscount(pairs));
      score += atk * 1.6;
      // v0.61：空天战机先于重武器出手——先拉好交叉，后续大枪再吃命中；新放飞的战机也要当回合尽早动。
      if (u.fighter) {
        var fsp = fighterStrikePotential(ctx, u);
        if (fsp.canAttack) score += 400;
        else if (fsp.canReach) score += 300;
        else score += 5;
      }
      if (pairs.length) {
        var sorted = sortPairs(pairs);
        if (sorted[0].kill) score += 18;
        if (u.fighter) { // v0.17：战机优先出手建立交叉方向（先打无 attackDirs 的目标）
          var fTgt = WG.getUnit(state, sorted[0].targetUid);
          score += 10 + ((fTgt && fTgt.attackDirs && fTgt.attackDirs.length) ? 0 : 6);
        }
        if (u.templateId === 'apex_robot') { // v0.20：机器人先出手制造交叉方向（不当输出）
          var rTgt = WG.getUnit(state, sorted[0].targetUid);
          score += 8 + ((rTgt && rTgt.attackDirs && rTgt.attackDirs.length) ? 0 : 5);
        }
        // v0.55：帝国出手顺序——弱武器先给无 attackDirs 的敌人拉交叉；强武器等交叉做好再吃增量
        if (u.side === 'concord' && u.templateId !== 'concord_paladin') {
          var pWp = u.weapons[sorted[0].wi] || {};
          var pDmg = pWp.damage || 0;
          var pTgt = WG.getUnit(state, sorted[0].targetUid);
          var pHas = !!(pTgt && pTgt.attackDirs && pTgt.attackDirs.length);
          if (pDmg > 0 && pDmg <= 12 && !pHas) score += 45;      // 弱武器先打空交叉目标（明显提前，压过强武器基础输出）
          else if (pDmg >= 20 && pHas) score += 25;              // 强武器吃已有交叉
          else if (pDmg >= 20 && !pHas) score -= 18;             // 强武器等交叉，不抢第一手
        }
      }
      var legal = isMissionCmd ? [] : WG.getLegalAbilities(state, u.uid);
      for (var j = 0; j < legal.length; j++) {
        var info = legal[j];
        if (!info.ok) continue;
        var ab = info.ability || {};
        if (ab.effect === 'heal') {
          if (u.hp < u.maxHp || u.shield < u.maxShield) score += 5 + (u.maxHp - u.hp) * 0.35;
        } else if (ab.effect === 'repair') {
          // v0.69：工程师有值得修的目标时先手（修复价值足够才加，不抢无意义行动）。
          var rpPick = bestRepair(ctx, u, info, ab);
          if (rpPick && rpPick.value >= abilityThreshold(ctx, ab)) score += 9 + Math.min(6, rpPick.value * 0.15);
        } else if (ab.effect === 'strike') {
          if (isSmokeAbility(ctx, ab)) score += 1.5; // 烟幕：低优先，不抢输出单位的行动顺序
          else score += 6 + (ab.requiresOrbitalControl ? 7 * ctx.w.strike : 0);
        } else if (ab.effect === 'orbitalLaser') {
          score += 7 + (ab.requiresOrbitalControl ? 7 * ctx.w.strike : 0);
        } else if (ab.effect === 'wreckPush') {
          score += 11;
        } else if (ab.effect === 'sabotage') {
          var sbPick = bestSabotage(ctx, u, info, ab); // v0.72：只剩己方点时不先手
          if (sbPick && sbPick.value > 0) score += 12;
        } else if (ab.effect === 'boardShip') {
          score += 16;
        } else if (ab.effect === 'aim') {
          var avPick = bestAim(ctx, u, info, ab);
          if (avPick && avPick.value > 0) score += 12; // v0.73：炮车先瞄准再开火
        } else if (ab.effect === 'markTarget') {
          score += 9; // v0.56：侦察机器人先手标记，帮后续火力集火
        } else if (ab.effect === 'restoreAP') {
          score += 7;
        } else if (ab.effect === 'blink') {
          score += 2.5;
        } else if (ab.effect === 'teleportShot') {
          // v0.63：瞬移弹能打出足够价值时，让冯中儒/持有者先手点名。
          var tpv = bestTeleportShot(ctx, u, info, ab);
          if (tpv && tpv.value >= abilityThreshold(ctx, ab)) score += 12;
        } else if (ab.effect === 'trainRing' || ab.effect === 'umbrella' || ab.effect === 'sermon') {
          // v0.64：安妮技能有足够价值时先手（环/伞/布道）。
          var rp = ab.effect === 'trainRing' ? bestTrainRing(ctx, u, info, ab)
            : (ab.effect === 'umbrella' ? bestUmbrella(ctx, u, info, ab) : bestSermon(ctx, u, info, ab));
          if (rp && rp.value >= abilityThreshold(ctx, ab)) score += 10;
        } else if (ab.effect === 'launchFighter') {
          // v0.61：航母的放飞是空天战机出场的前提——只要本轮能放飞、场上有敌人，排到最前；
          // 原先 +20 常被重武器/轨道技能的基础攻击分压过，导致战机出场晚。
          var lvPick = bestLaunchFighter(ctx, u, info, ab);
          score += (lvPick && lvPick.value > 0) ? 800 : 20;
        } else if (ab.effect === 'deployTurret' || ab.effect === 'salvageCharge' || ab.effect === 'moveBoost') {
          // v0.61：工程师的布置/回收/开马力此前只活在 chooseAction，pickUnit 没有分，工程师总排到后面；
          // 给它一个先手权（有可用的部署点/回收/开马力才加），让炮塔在工程师被集火前落地。
          try {
            var engPick = ab.effect === 'deployTurret' ? bestDeploy(ctx, u, info, ab)
              : (ab.effect === 'salvageCharge' ? bestSalvageCharge(ctx, u, info, ab) : bestMoveBoost(ctx, u, info, ab));
            if (engPick && engPick.value > 0) score += (ab.effect === 'deployTurret' ? 12 : (ab.effect === 'moveBoost' ? 5 : 4));
          } catch (eEngPick) { /* ignore */ }
        }
      }
      var uCells = unitCellsNow(u);
      if (!u.mission && !(ctx.rules && ctx.rules.objectiveRobotsCanControl === false && isRobotUnit(u, ctx.content))) {
        for (var oi = 0; oi < ctx.objectives.length; oi++) {
          var o = ctx.objectives[oi];
          var onO = false;
          for (var uci = 0; uci < uCells.length; uci++) if (uCells[uci].x === o.x && uCells[uci].y === o.y) { onO = true; break; }
          if (onO) score += (o.controller === ctx.side ? 2 : 9);
        }
      }
      var near = nearestEnemyDist(ctx, u, u.x, u.y);
      if (near < 90) score += (8 - Math.min(8, near)) * 0.7;
      if (u.hp <= u.maxHp * 0.5) score += 5;
      if (u.templateId === 'apex_vanguard' && u.hp <= (u.maxHp || 1) * 0.55) score += 10; // v0.61：残血天使先动，优先回血/过载/星跃脱离
      if (score > bestScore + 1e-9) { bestScore = score; best = u; }
    }
    return best || ready[0];
  }

  // ================================================================ 增援
  function templateWorth(content, tpl) {
    return computeWorth(
      content, tpl.side, tpl.hp, tpl.shield,
      tpl.orbitPower != null ? tpl.orbitPower : (tpl.domain === 'space' ? 1 : 0),
      tpl.weapons, tpl.abilities, tpl.role
    );
  }
  function pickReinforceTarget(state, side, w) {
    var arena = WG.getCurrentArena(state);
    var statuses = WG.getObjectiveStatuses(state, arena.id);
    var routes = (state.scenario && state.scenario.campaign && state.scenario.campaign.reinforceRoutes) || {};
    var myRoute = routes[side] && routes[side].arena === arena.id && routes[side].objective;
    var best = null, bestV = -1;
    for (var i = 0; i < statuses.length; i++) {
      var st = statuses[i];
      if (st.controller === side) continue;
      var v = (st.vp || 1) * (st.controller === 'contested' ? 0.85 : (st.controller === other(side, state) ? 0.75 : 1.0));
      if (st.id === myRoute) v *= 1.8;
      if (v > bestV) { bestV = v; best = { x: st.x, y: st.y }; }
    }
    if (best) return best;
    // 没有需要争的据点：朝敌方重心靠
    var sx = 0, sy = 0, n = 0;
    for (var ai = 0; ai < state.arenaOrder.length; ai++) {
      var a = state.arenas[state.arenaOrder[ai]];
      if (a.type === 'orbit' || a.type === 'space') continue;
      for (var ui = 0; ui < a.units.length; ui++) {
        if (a.units[ui].side !== side) { sx += a.units[ui].x; sy += a.units[ui].y; n++; }
      }
    }
    if (n > 0) return { x: sx / n, y: sy / n };
    return null;
  }
  function tryReinforce(state, side, w) {
    var can = WG.canReinforce(state, side);
    if (!can.ok || !can.templates || !can.templates.length) return null;
    var content = state.content;
    var best = null, bestScore = -Infinity;
    for (var i = 0; i < can.templates.length; i++) {
      var t = can.templates[i];
      if (!t.entryHexes || !t.entryHexes.length) continue;
      var tpl = content.units[t.type] || {};
      var score = templateWorth(content, tpl);
      if (w.aggression > 0.6) {
        var md = 0, mv = tpl.move || 0;
        for (var wi = 0; wi < (tpl.weapons || []).length; wi++) md = Math.max(md, tpl.weapons[wi].damage || 0);
        score += md * 0.12 + mv * 0.15;
      }
      if (w.caution > 0.7) score += ((tpl.hp || 0) + (tpl.shield || 0) * 0.6) * 0.04;
      if (w.ability > 0.8) score += (tpl.abilities || []).length * 0.5;
      if (score > bestScore + 1e-9) { bestScore = score; best = t; }
    }
    if (!best) return null;
    var target = pickReinforceTarget(state, side, w);
    var ctxLike = { content: content };
    var arena = WG.getCurrentArena(state);
    var bestHex = null, bestHexScore = -Infinity;
    for (var j = 0; j < best.entryHexes.length; j++) {
      var h = best.entryHexes[j];
      var hs = 0;
      if (target) hs -= WG.hexDistance(h.x, h.y, target.x, target.y);
      hs += coverAt(ctxLike, arena, h.x, h.y) * (0.8 + w.caution);
      if (hs > bestHexScore + 1e-9) { bestHexScore = hs; bestHex = h; }
    }
    if (!bestHex) return null;
    var res = WG.reinforce(state, side, best.index, bestHex.x, bestHex.y);
    if (!res || !res.ok) return null;
    var name = (res.unit && res.unit.name) || best.name || best.type;
    return { unitUid: res.unitUid, type: best.type, summary: '增援：' + name };
  }

  // ================================================================ v0.6 增派指挥节点（帝国 AI 简单策略）
  // 低层失去指挥节点 + 高层有存活 commandNode（当前激活）+ CP 够 1 护航 → 派 1 次（1 AP + 3 CP）。
  function tryDispatch(state, w) {
    if (typeof WG.getDispatchInfo !== 'function' || typeof WG.dispatchCommand !== 'function') return null;
    var ready = null;
    try { ready = WG.getReadyUnits(state, 'concord'); } catch (e) { ready = null; }
    if (!ready || !ready.length) return null;
    for (var i = 0; i < ready.length; i++) {
      var u = ready[i];
      if (!u.commandNode || u.mission || !(u.ap >= 1)) continue;
      var info = null;
      try { info = WG.getDispatchInfo(state, u.uid); } catch (e) { info = null; }
      if (!info || !info.ok || !info.targets || !info.targets.length) continue;
      for (var ti = 0; ti < info.targets.length; ti++) {
        var tg = info.targets[ti];
        var cp = state.cp.concord || 0;
        var escorts = (cp >= info.baseCP + info.escortCP) ? 1 : 0;
        if (cp < info.baseCP + escorts * info.escortCP) continue;
        var res = null;
        try { res = WG.dispatchCommand(state, u.uid, tg.layer, escorts); } catch (e) { res = null; }
        if (res && res.ok) {
          return {
            ok: true, unitUid: u.uid, kind: 'dispatch',
            summary: '增派指挥节点→' + (tg.label || tg.layer) + (escorts ? '（+1 护航）' : '') + (res.intercepted ? '（被拦截）' : ''),
            actions: [{ type: 'dispatch', targetLayer: tg.layer, targetArenaId: tg.arenaId || null, escorts: escorts, missionId: res.missionId || null, intercepted: !!res.intercepted, arrivalRound: res.arrivalRound || null }]
          };
        }
      }
    }
    return null;
  }

  // ================================================================ 对外接口
  function act(state, opts) {
    if (!state || state.winner) return { ok: false, unitUid: null, error: '对局已经结束' };
    var side = state.activeSide;
    if (!sideKnown(side, state)) return { ok: false, unitUid: null, error: '未知行动方：' + side };
    var maxActions = (opts && isNum(opts.maxActions) && opts.maxActions >= 1) ? Math.floor(opts.maxActions) : null;
    if (!maxActions && partialByState) partialByState.delete(state); // 默认调用保持旧行为
    var raw = null;
    if (opts && opts.doctrine != null) raw = opts.doctrine;
    else if (state.doctrine && state.doctrine[side] != null) raw = state.doctrine[side];
    var w = resolveDoctrine(side, raw);

    // 0) v0.6 增派指挥节点（帝国）：低层丢节点 + 高层有活节点 → 派 1 护航（一次 act）
    if (side === 'concord') {
      var disp = tryDispatch(state, w);
      if (disp) return disp;
    }
    // 1) 增援（仅本方当前阶段且满足全部条件时；每回合 1 次，且是一次有进展的调用）
    var rein = tryReinforce(state, side, w);
    if (rein) {
      return {
        ok: true, unitUid: rein.unitUid, kind: 'reinforce', summary: rein.summary,
        actions: [{ type: 'reinforce', unitUid: rein.unitUid, unitType: rein.type }]
      };
    }
    // 2) 选一个己方未行动单位
    var ready = WG.getReadyUnits(state, side);
    if (!ready.length) {
      // v0.56：本阶段已无可激活单位时，仍可让 AP0 清空舰用 1CP 借相邻天使砸地（outOfTurn），避免错过时机
      var outT = maybeClearedShipThrow(state, side, w);
      if (outT) {
        var oresA = WG.useAbility(state, outT.shipUid, 'apex_cleared_ship_throw', outT.target);
        if (oresA && oresA.ok) {
          return {
            ok: true, unitUid: outT.shipUid, kind: 'clearedThrow', summary: '清空舰·借陨星之手',
            actions: [{ type: 'ability', abilityId: 'apex_cleared_ship_throw', arenaId: outT.target.arenaId, x: outT.target.x, y: outT.target.y, affected: oresA.affected, clearedShipStrike: true, clearedShipThrow: true, shipUid: outT.shipUid, shipName: oresA.shipName || undefined, targetArenaId: oresA.targetArenaId || outT.target.arenaId }]
          };
        }
      }
      return { ok: false, unitUid: null, error: '没有可行动单位' };
    }
    var ctx = buildCtx(state, side, w);
    var unit = null;
    // v0.40/task-45：上次 maxActions 停在半途的单位优先继续（同一单位），保持“移动→攻击→技能”的连贯逐动作演示。
    if (maxActions && partialByState) {
      var mark = partialByState.get(state);
      if (mark && mark.side === side) {
        var marked = WG.getUnit(state, mark.uid);
        if (marked && !marked.done && !marked.boarded && marked.arenaId === state.phase && ready.some(function (x) { return x.uid === mark.uid; })) unit = marked;
      }
      if (!unit) partialByState.delete(state);
    }
    if (!unit) unit = pickUnit(state, ctx, ready);
    if (!unit) return { ok: false, unitUid: null, error: '没有可行动单位' };
    // 3) 执行该单位的一次激活（含其 0~2 AP 动作；传 maxActions 时最多执行 N 个动作）
    var run = runActivation(state, side, unit.uid, w, opts);
    if (maxActions && partialByState) {
      var afterU = WG.getUnit(state, unit.uid);
      if (afterU && !afterU.done && !afterU.boarded && !state.winner && state.activeSide === side && afterU.arenaId === state.phase && run.actions && run.actions.length >= maxActions) {
        partialByState.set(state, { uid: unit.uid, side: side });
      } else {
        partialByState.delete(state);
      }
    }
    return {
      ok: run.ok !== false, unitUid: unit.uid, kind: 'activation',
      summary: run.summary, actions: run.actions, error: run.error,
      maxActions: maxActions || undefined
    };
  }

  // 辅助：从当前状态自动跑到终局（或 maxActs 上限）。批量推演/测试用；UI 演示仍建议逐次调用 act。
  function playGame(state, opts) {
    opts = opts || {};
    var maxActs = opts.maxActs || 4000;
    var acts = 0;
    while (!state.winner && acts < maxActs) {
      var side = state.activeSide;
      var raw = null;
      if (opts.doctrine != null) raw = opts.doctrine;
      else if (state.doctrine && state.doctrine[side] != null) raw = state.doctrine[side];
      var r = act(state, { doctrine: raw });
      acts++;
      if (opts.onAct) { try { opts.onAct(r, state); } catch (e) { /* ignore */ } }
      if (!r || !r.ok) break;
    }
    return { ok: !!state.winner, winner: state.winner || null, acts: acts, stalled: !state.winner, round: state.round };
  }

  // 调试/自检：AI 预测的可达格（应与引擎 WG.getReachable 一致）。仅供测试核对，不是正式接口。
  function debugReach(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u || u.arenaId !== state.phase) return [];
    var miR = moveInfoOf(state, u);
    if (miR && miR.ok && !miR.canAfford) return []; // v0.26：AP 不足且无免费舰移 → 引擎 getReachable=[]
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null));
    return predictReach(ctx, u).reach.map(function (h) { return { x: h.x, y: h.y, cost: h.cost }; });
  }

  // 调试/自检：AI 的命中率预估（应与引擎 v0.4 命中口径一致：ammo/laser/烟幕/围猎光环/下降中 cover=0）。
  // 返回 -1 表示“AI 认为打不到”（目标在烟幕内且武器是激光、或领域/高度不允许）。仅供测试核对，不是正式接口。
  // v0.43 调试/自检：AI 有效射程镜像（应与 WG.getEffectiveWeaponRange 一致；精神干扰时减半）。
  function debugEffectiveRange(state, uid, wi) {
    var u = WG.getUnit(state, uid);
    if (!u || !u.weapons || !u.weapons[wi]) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return effectiveRangeFor(ctx, u, u.weapons[wi]);
  }
  // v0.47 调试/自检：单位当前理想交战距离（ship 近最大射程 / carrier 后排 / Angel 近战=1）。
  function debugIdealRange(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return idealRangeFor(ctx, u, ctx.w);
  }
  function debugHit(state, attackerUid, targetUid, wi) {
    var attacker = WG.getUnit(state, attackerUid), target = WG.getUnit(state, targetUid);
    if (!attacker || !target) return null;
    if (target.boardedBy) return -1; // v0.40：跳帮舰不可再被瞄准
    var wp = attacker.weapons[wi];
    if (!wp) return null;
    var ctx = buildCtx(state, attacker.side, resolveDoctrine(attacker.side, null), attacker.arenaId);
    if (!ctx.arena || target.arenaId !== ctx.arena.id) return -1;
    if (spaceBlocked(ctx, attacker, target)) return -1; // v0.72：被舰/骸挡线 → 不可命中
    if (!weaponDomainOk(ctx, attacker, wp, target)) return -1;
    var cover = effectiveCoverAt(ctx, ctx.arena, target);
    var blocks = blocksLaserAt(ctx, ctx.arena, target.x, target.y);
    return estimateHit(ctx, attacker, target, wp, target.x, target.y, cover, blocks, 0, null, crossfirePenaltyFor(target, attacker.x, attacker.y, target.x, target.y));
  }

  // 调试/自检：AI 对一次攻击的期望价值（v0.4 含刀劈导弹 splash 规则）。仅供测试核对。
  // v0.71 调试：单次伤害/多段期望/贪心击杀判定（验证普通致命被透支减半后不再当击杀）。
  function debugDamageParts(state, attackerUid, targetUid, wi) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t || !a.weapons[wi]) return null;
    return damageParts(a.weapons[wi], t, a);
  }
  function debugExpectedDamage(state, attackerUid, targetUid, wi, hitChance) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t || !a.weapons[wi]) return null;
    var hc = hitChance == null ? 100 : Number(hitChance);
    return expectedDamage(a.weapons[wi], t, hc / 100, a);
  }
  function debugPairKills(state, attackerUid, targetUid, wi, hitChance) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t || !a.weapons[wi]) return false;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    return pairKills(a.weapons[wi], t, ctx, hitChance == null ? 100 : Number(hitChance), a);
  }
  // v0.70 调试：按格独立范围的明细（每单位自己的命中率/每格叠加/各发数；总值用于测试）。
  function debugSplashV2(state, attackerUid, targetUid, wi) {
    var attacker = WG.getUnit(state, attackerUid), target = WG.getUnit(state, targetUid);
    if (!attacker || !target) return null;
    var wp = attacker.weapons[wi];
    if (!wp) return null;
    var ctx = buildCtx(state, attacker.side, resolveDoctrine(attacker.side, null), attacker.arenaId);
    if (!ctx.arena || target.arenaId !== ctx.arena.id) return null;
    var prof = splashV2Profile(ctx, wp);
    if (!prof) return null;
    return splashV2Area(ctx, attacker, wp, target, prof, null);
  }
  function debugAttackValue(state, attackerUid, targetUid, wi) {
    var attacker = WG.getUnit(state, attackerUid), target = WG.getUnit(state, targetUid);
    if (!attacker || !target) return null;
    if (target.boardedBy) return 0; // v0.40：跳帮中的舰不可再被瞄准/估值
    var wp = attacker.weapons[wi];
    if (!wp) return null;
    if (wp.overwatchOnly) return null; // v0.36：只能警戒射击的武器不参与主动攻击估值
    var ctx = buildCtx(state, attacker.side, resolveDoctrine(attacker.side, null), attacker.arenaId);
    if (!ctx.arena || target.arenaId !== ctx.arena.id) return null;
    if (spaceBlocked(ctx, attacker, target)) return 0; // v0.72：被舰/骸挡线 → 攻击价值 0
    if (!weaponDomainOk(ctx, attacker, wp, target)) return null;
    var cover = effectiveCoverAt(ctx, ctx.arena, target);
    var blocks = blocksLaserAt(ctx, ctx.arena, target.x, target.y);
    var hit = estimateHit(ctx, attacker, target, wp, target.x, target.y, cover, blocks, 0, null, crossfirePenaltyFor(target, attacker.x, attacker.y, target.x, target.y));
    if (hit < 0) return null;
    return attackPairValue(ctx, attacker, wp, target, hit);
  }

  // 调试/自检：AI 对某个 strike / orbitalLaser 技能的最佳落点/目标估值。仅供测试核对。
  function debugStrike(state, uid, abilityId) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    if ((u.abilities || []).indexOf(abilityId) < 0) return null; // v0.36：单位未拥有该技能（如护卫舰已无轨道轰炸）
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return null;
    if (ab.requiresOrbitalControl && orbitalDisabledFor(state, u.side)) return null; // v0.6：轨道节点损失 → 不可用
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    var info = { id: abilityId, ability: ab };
    if (ab.effect === 'orbitalLaser') return bestOrbitalLaser(ctx, u, info, ab);
    if (ab.effect === 'wreckPush') return bestWreckPush(ctx, u, info); // v0.8 陨星之手
    if (ab.effect === 'strike' && isSmokeAbility(ctx, ab)) return bestSmoke(ctx, u, info, ab);
    if (ab.effect === 'strike') return bestStrike(ctx, u, info);
    return null;
  }
  // 调试/自检：某个锚点的落点评分（objective/base/offense/threat）与 bestBlink 结果；仅供诊断/测试。
  // 调试/自检：v0.8 警戒危险图（当前落点）：模拟敌方 alwaysOverwatch/警戒者的一发（CIWS 优先、免 −10）。
  function debugOverwatchDanger(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    if (!ctx.arena) return null;
    return buildOverwatchDanger(ctx, u, [{ x: u.x, y: u.y }]);
  }
  // 调试/自检：v0.12 同格缠斗风险（同格步兵 25% 自伤 / 其他远程 40% 误伤同格步兵）——行为不变，仅测试用。
  function debugMeleeRisk(state, aUid, tUid, wi) {
    var a = WG.getUnit(state, aUid), t = WG.getUnit(state, tUid);
    if (!a || !t) return null;
    var wp = a.weapons[wi]; if (!wp) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    var cover = effectiveCoverAt(ctx, ctx.arena, t);
    var hit = estimateHit(ctx, a, t, wp, t.x, t.y, cover, false, 0, null, crossfirePenaltyFor(t, a.x, a.y, t.x, t.y));
    if (hit < 0) return null;
    var base = attackPairValueBase(ctx, a, wp, t, hit, null);
    var adj = attackPairValue(ctx, a, wp, t, hit, null);
    var inf = coLocatedInfantryOf(ctx, t);
    var risk = null;
    if (t.infiltrator && inf && inf.side === a.side) {
      if (a.uid === inf.uid) risk = 'self';
      else if ((wp.range || 1) > 1) risk = 'friendly';
    }
    return { hit: hit, base: base, value: adj, risk: risk, coLocated: !!inf, infName: inf ? inf.name : null };
  }
  // 调试/自检：v0.11 断点破坏估值（Angel 在据点 ≤3 格内时；否则 null）。
  function debugSabotage(state, uid) {
    var u = WG.getUnit(state, uid); if (!u) return null;
    var ab = state.content.abilities && state.content.abilities.apex_sabotage; if (!ab) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return bestSabotage(ctx, u, { id: 'apex_sabotage', ability: ab }, ab);
  }
  // 调试/自检：v0.10 多段期望（每段命中/盾/甲，DP 击杀概率）——返回 {hit, eSh, eHp, killProb}。
  function debugShotExpected(state, aUid, tUid, wi) {
    var a = WG.getUnit(state, aUid), t = WG.getUnit(state, tUid);
    if (!a || !t || t.boardedBy) return null; // v0.40：跳帮舰不可再被瞄准
    var wp = a.weapons[wi]; if (!wp) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    var cover = effectiveCoverAt(ctx, ctx.arena, t);
    var hit = estimateHit(ctx, a, t, wp, t.x, t.y, cover, false, 0, null, crossfirePenaltyFor(t, a.x, a.y, t.x, t.y));
    if (hit < 0) return null;
    var ex = expectedDamage(wp, t, hit / 100);
    return { hit: hit, eSh: ex.shieldDamage, eHp: ex.hpDamage, killProb: ex.killProb };
  }
  // 调试/自检：v0.10 战果 VP/CP 击杀奖励（按命中/多段期望击杀概率）。
  function debugKillBonus(state, aUid, tUid, wi) {
    var a = WG.getUnit(state, aUid), t = WG.getUnit(state, tUid);
    if (!a || !t) return null;
    if (t.boardedBy) return 0; // v0.40：跳帮舰不再作为目标
    var wp = a.weapons[wi]; if (!wp) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    var cover = effectiveCoverAt(ctx, ctx.arena, t);
    var hit = estimateHit(ctx, a, t, wp, t.x, t.y, cover, false, 0, null, crossfirePenaltyFor(t, a.x, a.y, t.x, t.y));
    if (hit < 0) return 0;
    var ex = expectedDamage(wp, t, hit / 100);
    return killBonusValue(ctx, a, t, ex.killProb);
  }
  // 调试/自检：v0.8 最大 AP（apOverride/baseAP − airApPenalty − nextApPenalty）。
  function debugMaxAP(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    return maxAPForUnit(u, state.rules);
  }
  // 调试/自检：v0.8 目标权重（载天使歼击炮单位 / 天使 4 格内可坠舰敌舰 / 歼击炮打天使）。
  function debugTargetBonus(state, aUid, tUid, wi) {
    var a = WG.getUnit(state, aUid), t = WG.getUnit(state, tUid);
    if (!a || !t) return null;
    if (t.boardedBy) return 0; // v0.40：跳帮舰不再作为目标
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    return v08TargetBonus(ctx, a, t, a.weapons[wi] || null);
  }
  // v0.75 调试/自检：实时目标价值四维分解（火力/功能/VP/配合 + 保护/运输）。
  function debugTargetValue(state, aUid, tUid, wi) {
    var a = WG.getUnit(state, aUid), t = WG.getUnit(state, tUid);
    if (!a || !t) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena || t.arenaId !== ctx.arena.id) return null;
    return liveTargetValue(ctx, a, t, (a.weapons || [])[wi] || null);
  }
  // v0.75 未来考量调试：夺舰后撤离概率 / 预估夺舰后 HP（供小战场 A/B 与测试观察）。
  function debugCaptureEscape(state, targetUid, shipSide, hpOverride) {
    var t = WG.getUnit(state, targetUid);
    if (!t) return null;
    var side = shipSide || t.side;
    var ctx = buildCtx(state, side, resolveDoctrine(side, null), t.arenaId);
    if (!ctx.arena) return null;
    return captureEscapeOdds(ctx, t, side, { hpOverride: hpOverride != null ? hpOverride : t.hp });
  }
  function debugPostCaptureHp(state, attackerUid, targetUid) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena) return null;
    return estPostCaptureHp(ctx, a, t);
  }
  // v0.75 未来考量调试：运输舰任务的组成值（撤离概率、夺舰后 HP、支援/到站奖励价值、即时 VP）。
  function debugTransportDetails(state, attackerUid, targetUid) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    if (!ctx.arena) return null;
    var m = transportMissionDef(ctx, t) || transportMissionDefRaw(ctx, t);
    if (!m) return null;
    var cs = m.captureSupport, supVal = 0, rewardVal = 0;
    if (cs && cs.units) supVal = liveUnitsWorth(ctx, cs.side || 'apex', cs.units);
    if (m.reward && m.reward[t.side]) rewardVal = liveUnitsWorth(ctx, t.side, m.reward[t.side].units);
    var boardable = targetBoardableNow(t);
    var canBoard = !!(a.orbitalReaction && (a.abilities || []).indexOf('apex_board') >= 0);
    var postHp = canBoard && !boardable ? estPostCaptureHp(ctx, a, t) : t.hp;
    return { boardable: boardable, canBoard: canBoard, postHp: postHp, pEscape: captureEscapeOdds(ctx, t, a.side, { hpOverride: postHp }), supportVal: supVal, rewardVal: rewardVal, shipKillVP: t.shipKillVP || 0, captureBonusVP: t.captureBonusVP || 0, captureSupport: cs ? cs.side : null };
  }
  // v0.61 调试/自检：空天战机在当前位置给“后续重武器”拉交叉的期望收益；位置价值（启发式）；本回合够不够得着。
  function debugFighterSynergy(state, uid, targetUid) {
    var u = WG.getUnit(state, uid), t = WG.getUnit(state, targetUid);
    if (!u || !t || !u.fighter) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return fighterCrossfireSynergy(ctx, u, t, null);
  }
  function debugFighterFlank(state, uid, x, y) {
    var u = WG.getUnit(state, uid);
    if (!u || !u.fighter) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return fighterFlankValueAt(ctx, u, x, y);
  }
  function debugFighterStrike(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u || !u.fighter) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return fighterStrikePotential(ctx, u);
  }
  function debugFighterGuard(state, side) {
    var ctx = buildCtx(state, side || state.activeSide, resolveDoctrine(side || state.activeSide, null), state.phase);
    return ctx.fighterGuard || null;
  }
  // 调试/自检：v0.27 可选第 7 参 discountOverride（0/1）强制指定“下一次行动”的近战折扣（测试用）。
  function debugEval(state, uid, x, y, facing, apAfter, discountOverride) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    var ev = evalHex(ctx, u, x, y, facing != null ? facing : u.facing, apAfter != null ? apAfter : 0, true, false, null, discountOverride);
    return { base: ev.base, offense: ev.offense, threat: ev.threat, objective: objectiveScore(ctx, u, x, y) };
  }
  // 调试/自检：v0.7 坦克移动到 (x,y) 后 AI 预测的自动朝向（与引擎 _autoFaceTurret 同口径）；无目标返回 null。
  function debugTurretFacing(state, uid, x, y) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    if (!ctx.arena) return null;
    return turretFacingAt(ctx, u, x, y);
  }
  function debugBlink(state, uid, abilityId) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ab = state.content.abilities && state.content.abilities[abilityId];
    if (!ab) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return bestBlink(ctx, u, { id: abilityId, ability: ab });
  }
  // 调试/自检：v0.5 轨道反应步数（与引擎 _orbitalReactionSteps 同口径：evasion − suppression×rules.suppressionPenalty − aura；v0.30 起每层 8）。
  function debugReactionSteps(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return reactionStepsAt(ctx, u, u.x, u.y);
  }
  // 调试/自检：v0.35 工程师三技能估值（deployTurret / salvageCharge / moveBoost）。返回 best helper 结果或 null。
  function debugSkillValue(state, uid, effect) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    var info = null;
    var abs = (typeof WG.getLegalAbilities === 'function') ? (WG.getLegalAbilities(state, uid) || []) : [];
    for (var i = 0; i < abs.length; i++) if (abs[i].ability && abs[i].ability.effect === effect) { info = abs[i]; break; }
    if (!info) return null;
    var ab = info.ability;
    if (effect === 'deployTurret') return bestDeploy(ctx, u, info, ab);
    if (effect === 'salvageCharge') return bestSalvageCharge(ctx, u, info, ab);
    if (effect === 'moveBoost') return bestMoveBoost(ctx, u, info, ab);
    if (effect === 'markTarget') return bestMarkTarget(ctx, u, info, ab);
    if (effect === 'rangeDebuff') return bestSpiritJam(ctx, u, info, ab);
    if (effect === 'repair') return bestRepair(ctx, u, info, ab); // v0.69：战地抢修估值/选目标
    if (effect === 'teleportShot') return bestTeleportShot(ctx, u, info, ab); // v0.67：测试用估值（步兵 cap/射程）
    return null;
  }
  // v0.69 调试：天使保护权重/两步接近分（测试断言用；不改正式行为）。
  function debugAngelProtection(state, attackerUid, targetUid) {
    var a = WG.getUnit(state, attackerUid), t = WG.getUnit(state, targetUid);
    if (!a || !t) return null;
    var ctx = buildCtx(state, a.side, resolveDoctrine(a.side, null), a.arenaId);
    return { threat: angelThreatToAllies(ctx, t), role: angelThreatRole(t, ctx), bonus: angelProtectionBonus(ctx, a, t) };
  }
  function debugAngelApproach(state, uid, x, y) {
    var u = WG.getUnit(state, uid);
    if (!u) return 0;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    return angelApproachBonus(ctx, u, x, y);
  }
  // v3.9 调试：战略轨道战天使自保权重（仅 strategic_orbit；不影响其它图）。
  function debugOrbitAngelSelf(state, uid) {
    var u = WG.getUnit(state, uid);
    if (!u) return null;
    var ctx = buildCtx(state, u.side, resolveDoctrine(u.side, null), u.arenaId);
    var orbit = orbitAngelPreserve(ctx, u);
    var ratio = orbitAngelHpRatio(u);
    var isAngel = u.templateId === 'apex_vanguard';
    var lowThreshold = orbit ? 0.85 : 0.75;
    var healthyForHunt = orbit ? ratio > 0.85 : ratio > 0.75;
    var nearestEnemy = nearestEnemyDist(ctx, u, u.x, u.y);
    var hunterDist = nearestAngelHunterDist(ctx, u, u.x, u.y);
    var cheapNearest = nearestEnemy;
    if (isAngel && hunterDist < 90 && (!orbit || ratio > 0.85)) cheapNearest = hunterDist;
    return {
      orbit: orbit,
      hpRatio: ratio,
      lowThreshold: lowThreshold,
      lowHp: ratio <= lowThreshold,
      threatMul: orbit ? (ratio <= 0.5 ? 6.5 : (ratio <= 0.85 ? 4.8 : 1.5)) : (isAngel && ratio <= 0.75 ? 2.5 : 1),
      hunterAttraction: isAngel && healthyForHunt,
      deepAggroAllowed: isAngel && healthyForHunt,
      approachAllowed: orbit ? (isAngel && ratio > 0.85) : true,
      // 与 cheapScore 的“最近敌人”口径；低血战略轨道不走 hunter 优先（verifier 2027-01-02 发现并补测）
      nearestEnemy: nearestEnemy,
      hunterDist: hunterDist,
      cheapNearest: cheapNearest,
      cheapUsesHunter: !!(isAngel && hunterDist < 90 && cheapNearest === hunterDist && nearestEnemy !== hunterDist)
    };
  }

  return {
    getDoctrines: getDoctrines,
    getDoctrineWeights: function (side, id) { return weightsFor(side, id || 'balanced'); },
    act: act,
    playGame: playGame,
    _debugReach: debugReach,
    _debugHit: debugHit,
    _debugEffectiveRange: debugEffectiveRange,
    _debugIdealRange: debugIdealRange,
    _debugAttackValue: debugAttackValue,
    _debugSplashV2: debugSplashV2,
    _debugDamageParts: debugDamageParts,
    _debugExpectedDamage: debugExpectedDamage,
    _debugPairKills: debugPairKills,
    _debugStrike: debugStrike,
    _debugReactionSteps: debugReactionSteps,
    _debugEval: debugEval,
    _debugBlink: debugBlink,
    _debugTurretFacing: debugTurretFacing,
    _debugMaxAP: debugMaxAP,
    _debugKillBonus: debugKillBonus,
    _debugShotExpected: debugShotExpected,
    _debugSabotage: debugSabotage,
    _debugMeleeRisk: debugMeleeRisk,
    _debugOverwatchDanger: debugOverwatchDanger,
    _debugTargetBonus: debugTargetBonus,
    _debugTargetValue: debugTargetValue,
    _debugCaptureEscape: debugCaptureEscape,
    _debugPostCaptureHp: debugPostCaptureHp,
    _debugTransportDetails: debugTransportDetails,
    _debugFighterSynergy: debugFighterSynergy,
    _debugFighterFlank: debugFighterFlank,
    _debugFighterStrike: debugFighterStrike,
    _debugFighterGuard: debugFighterGuard,
    _debugSkillValue: debugSkillValue,
    _debugAngelProtection: debugAngelProtection,
    _debugAngelApproach: debugAngelApproach,
    _debugOrbitAngelSelf: debugOrbitAngelSelf,
    _debugRecoil: debugRecoil
  };
});
