/* 星海推演 · UI 核心：工具函数、内容管理、模态框、通知、图标
 * 经典脚本（无 import/export），挂载到 globalThis.UI。加载顺序在 engine/ai/batch 之后、ui.js 之前。 */
(function (global) {
  'use strict';
  var UI = global.UI = global.UI || {};
  var doc = global.document;

  /* ============================== 基础工具 ============================== */
  UI.$ = function (sel, root) { return (root || doc).querySelector(sel); };
  UI.$$ = function (sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); };
  UI.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  UI.attr = UI.esc;
  UI.clone = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };
  UI.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  UI.num = function (v, fallback) { var n = Number(v); return isFinite(n) ? n : (fallback == null ? 0 : fallback); };
  UI.fmt1 = function (v) { return (Math.round((Number(v) || 0) * 10) / 10).toString(); };
  UI.pct = function (v) { return Math.round((Number(v) || 0) * 100) + '%'; };
  UI.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  UI.nowStamp = function () {
    var d = new Date();
    return d.getFullYear() + UI.pad2(d.getMonth() + 1) + UI.pad2(d.getDate()) + '-' + UI.pad2(d.getHours()) + UI.pad2(d.getMinutes());
  };
  UI.opposite = function (side, sides) {
    if (Array.isArray(sides) && sides.length) {
      for (var i = 0; i < sides.length; i++) if (sides[i] !== side) return sides[i];
      return side;
    }
    return side === 'concord' ? 'apex' : side === 'apex' ? 'concord' : side;
  };
  /* v0.63：对局双方（state.sides；旧对局回退 concord/apex） */
  UI.sidesOf = function (G) {
    if (G && Array.isArray(G.sides) && G.sides.length >= 2) return G.sides.slice(0, 2);
    return ['concord', 'apex'];
  };
  /* v0.65：想定目标点摘要（地图/场景卡/新对局/帮助用；多战场取 factionSelect.armyArena 或全部） */
  UI.objectiveSummaryOf = function (sc, arenaId) {
    if (!sc || !sc.arenas) return { count: 0, total: 0, parts: [], text: '' };
    var aids = arenaId ? [arenaId] : (sc.factionSelect && sc.factionSelect.armyArena ? [sc.factionSelect.armyArena] : Object.keys(sc.arenas));
    var count = 0, total = 0, parts = [];
    aids.forEach(function (aid) {
      ((sc.arenas[aid] || {}).objectives || []).forEach(function (o) {
        var vp = o.vp != null ? Number(o.vp) : 1;
        count++; total += vp;
        parts.push((o.name || o.id) + ' ' + vp + ' VP');
      });
    });
    return { count: count, total: total, parts: parts, text: count ? (count + ' 个目标点 · 每轮共 ' + total + ' 分') : '' };
  };
  UI.sideName = function (side) { return side === 'concord' ? '黑棱帝国' : side === 'apex' ? '高萌联合体' : side === 'heaven' ? '天堂航空' : side === 'railway' ? '天堂铁路' : side === 'draw' ? '平局' : '—'; };
  UI.sideShort = function (side) { return side === 'concord' ? '黑棱' : side === 'apex' ? '高萌' : side === 'heaven' ? '天堂' : side === 'railway' ? '铁路' : side === 'draw' ? '平局' : '—'; };
  UI.sideClass = function (side) { return side === 'concord' ? 'concord' : side === 'apex' ? 'apex' : side === 'heaven' ? 'heaven' : side === 'railway' ? 'railway' : 'neutral'; };
  UI.sideColor = function (side) { return side === 'concord' ? '#4cc9ff' : side === 'apex' ? '#ff5c9d' : side === 'heaven' ? '#f59e0b' : side === 'railway' ? '#a855f7' : '#f6c453'; };
  UI.sideBg = function (side) { return side === 'concord' ? 'rgba(8,30,52,.95)' : side === 'apex' ? 'rgba(48,12,30,.95)' : side === 'heaven' ? 'rgba(52,34,4,.95)' : side === 'railway' ? 'rgba(46,20,70,.95)' : 'rgba(34,28,10,.95)'; };
  /* v0.64：有效护甲（技能 armorBuffs；引擎 getEffectiveArmor 优先；opts.psychic 时不吃技能护甲） */
  UI.armorOf = function (G, u, opts) {
    if (!u) return 0;
    try { if (global.WG && typeof global.WG.getEffectiveArmor === 'function') { var r = global.WG.getEffectiveArmor(G, u, opts || {}); if (r != null && isFinite(Number(r))) return Number(r); } } catch (e) {}
    var base = Number(u.armor) || 0;
    if (opts && opts.psychic) return base;
    var bonus = 0;
    (u.armorBuffs || []).forEach(function (b) { if (b && (b.untilRound == null || !G || G.round <= b.untilRound)) bonus += Number(b.bonus) || 0; });
    return base + bonus;
  };
  UI.modeName = function (mode) { return { orbit: '轨道', theater: '战区', tactical: '战术', linked: '联动' }[mode] || mode || '—'; };
  /* 多领域：领域名称优先取引擎的 WG.DOMAIN_NAMES（v0.2 多域机制） */
  UI.DOMAIN_ORDER = ['ground', 'air', 'space'];
  UI.DOMAIN_FALLBACK = { ground: '地面', air: '空中', space: '太空' };
  UI.domainName = function (d) {
    var map = (global.WG && global.WG.DOMAIN_NAMES) || UI.DOMAIN_FALLBACK;
    return map[d] || UI.DOMAIN_FALLBACK[d] || d || '—';
  };
  /** 单位/模板的可作战领域（旧内容没有 domains 时按 [domain] 处理） */
  UI.unitDomains = function (def) {
    if (!def) return ['ground'];
    var arr = [];
    if (Array.isArray(def.domains)) {
      arr = def.domains.filter(function (d) { return UI.DOMAIN_ORDER.indexOf(d) >= 0; });
    }
    if (!arr.length) arr = [UI.DOMAIN_ORDER.indexOf(def.domain) >= 0 ? def.domain : 'ground'];
    return arr;
  };
  /** 单位/模板的默认/当前形态；若 domain 不在 domains 中则回退到第一个领域 */
  UI.unitForm = function (def) {
    var doms = UI.unitDomains(def);
    return (def && doms.indexOf(def.domain) >= 0) ? def.domain : doms[0];
  };
  /** 多域转场参数（运行时单位优先，其次模板；缺省 rapidSwitch=false / switchAPCost=1 / airApPenalty=0） */
  UI.transitionOf = function (def, fallback) {
    def = def || {}; fallback = fallback || {};
    function pick(k, dflt) {
      if (def[k] != null) return def[k];
      if (fallback[k] != null) return fallback[k];
      return dflt;
    }
    var rapid = !!pick('rapidSwitch', false);
    var cost = Number(pick('switchAPCost', 1));
    var pen = Number(pick('airApPenalty', 0));
    if (!isFinite(cost)) cost = 1;
    if (!isFinite(pen)) pen = 0;
    cost = Math.max(0, cost); pen = Math.max(0, pen);
    var wreck = def.wreckOnDeath != null ? def.wreckOnDeath : (fallback.wreckOnDeath != null ? fallback.wreckOnDeath : undefined);
    return { rapidSwitch: rapid, switchAPCost: cost, airApPenalty: pen, wreckOnDeath: wreck };
  };
  /** 转场规则的一句话说明（单位面板 / 编辑器 / 帮助共用） */
  UI.transitionText = function (tr) {
    var parts = [];
    parts.push((tr.rapidSwitch ? '快速转场：任意形态直接切换' : '逐级转场：地面 ↔ 空中 ↔ 太空') + '，每次消耗 ' + tr.switchAPCost + ' AP');
    if (tr.airApPenalty > 0) parts.push('处于空中时每阶段 AP 上限 -' + tr.airApPenalty);
    return parts.join('；');
  };

  /* ============================== v0.3：弹药 / 激光 / 围猎光环 ============================== */
  /** 武器弹药：返回 {infinite,left,max}。运行时 unit.weaponAmmo / weaponAmmoMax 优先，其次模板 weapon.ammo */
  UI.weaponAmmo = function (unit, weapon, wi, tplWeapon) {
    var left = null, max = null;
    if (unit && Array.isArray(unit.weaponAmmo) && wi != null && wi < unit.weaponAmmo.length) left = unit.weaponAmmo[wi];
    if (unit && Array.isArray(unit.weaponAmmoMax) && wi != null && wi < unit.weaponAmmoMax.length) max = unit.weaponAmmoMax[wi];
    var defAmmo = null;
    if (weapon && weapon.ammo != null) defAmmo = weapon.ammo;
    else if (tplWeapon && tplWeapon.ammo != null) defAmmo = tplWeapon.ammo;
    if (max == null && defAmmo != null && isFinite(Number(defAmmo))) max = Math.max(0, Math.floor(Number(defAmmo)));
    if (max == null) return { infinite: true, left: null, max: null };
    if (left == null) left = max; /* 旧引擎没有运行时弹药数组时的兜底 */
    return { infinite: false, left: Math.max(0, Math.floor(Number(left))), max: Math.max(0, Math.floor(Number(max))) };
  };
  UI.weaponIsLaser = function (unit, wi, weapon, tplWeapon) {
    if (weapon && weapon.laser != null) return !!weapon.laser;
    if (tplWeapon && tplWeapon.laser != null) return !!tplWeapon.laser;
    return false;
  };
  /** 单位自身的围猎光环（运行时优先，其次模板）；没有则 null */
  UI.unitAura = function (unit, tpl) {
    var a = (unit && unit.evasionAura) || (tpl && tpl.evasionAura) || null;
    if (!a || a.penalty == null) return null;
    return { radius: a.radius != null ? Math.max(0, Number(a.radius) || 0) : 1, penalty: Math.max(0, Number(a.penalty) || 0) };
  };
  /** 计算单位受敌方围猎光环影响后的有效闪避（同战场、半径内、可叠加） */
  UI.effectiveEvasion = function (G, unit) {
    var rawBase = (UI.unitEvasionOf ? UI.unitEvasionOf(unit) : ((unit && unit.evasion) || 0)) || 0; var debuff = !!(unit && unit.evasionDebuffUntil != null && G && G.round <= unit.evasionDebuffUntil);
    var base = debuff ? Math.floor(rawBase / 2) : rawBase, pen = 0, sources = [];
    /* v0.12：合成人同格有敌方步兵 → 闪避 ×0.4（向下取整；移开 / 步兵死亡恢复） */
    var duelInf = (UI.duelInfantryOf && G && unit && unit.arenaId) ? UI.duelInfantryOf(G, unit) : null;
    var baseBeforeDuel = base;
    if (duelInf) base = Math.floor(base * 0.4);
    /* v0.28：过载机动（evasionBuff）——在透支 / 同格减益之后相加；持续到 evasionBuffUntil 轮结束 */
    var evBufBonus = 0;
    if (G && unit && unit.evasionBuffUntil != null && G.round <= unit.evasionBuffUntil) evBufBonus = Math.max(0, Number(unit.evasionBuffBonus) || 0);
    var baseBeforeBuff = base;
    if (evBufBonus) base += evBufBonus;
    /* v0.35：开足马力——moveBonusAP>0 期间闪避 +moveBonusEvasion（默认 20）；在过载/同格减益之后相加 */
    var moveBonusAPv = (unit && Number(unit.moveBonusAP) > 0) ? Number(unit.moveBonusAP) : 0;
    var moveBonusEv = 0;
    if (moveBonusAPv > 0) moveBonusEv = Math.max(0, Number(unit.moveBonusEvasion != null ? unit.moveBonusEvasion : 20) || 0);
    /* 注：WG.getUnitEvasion（v0.35）已把开足马力 +moveBonusEvasion 计入 base；此处不再重复相加 */
    var arena = G && G.arenas && G.arenas[unit.arenaId];
    var W = global.WG;
    if (arena && W && W.hexDistance) {
      (arena.units || []).forEach(function (e) {
        if (!e || e.uid === unit.uid || e.side === unit.side) return;
        var a = UI.unitAura(e, UI.gUnitDef(e));
        if (!a || a.penalty <= 0) return;
        if (W.hexDistance(e.x, e.y, unit.x, unit.y) <= a.radius) {
          pen += a.penalty;
          sources.push({ name: (e.name || e.type || '敌方'), penalty: a.penalty, radius: a.radius });
        }
      });
    }
    return { base: base, baseBeforeBuff: baseBeforeBuff, evasionBuff: evBufBonus > 0, evasionBuffBonus: evBufBonus, moveBonusAP: moveBonusAPv, moveBonusEvasion: moveBonusEv, baseBeforeDuel: baseBeforeDuel, rawBase: rawBase, debuff: debuff, duel: !!duelInf, duelInf: duelInf, penalty: pen, effective: Math.max(0, base - pen), sources: sources };
  };
  /** v0.4 轨道特批：判断以 (x,y) 为中心的 strike 是否触发 friendlyFireWhen（半径内有敌方、地面、该模板单位） */
  UI.strikeSpecial = function (G, ab, arenaId, x, y) {
    var res = { triggered: false, friendlyInRadius: 0, enemiesInRadius: 0, template: (ab && ab.friendlyFireWhen) || null, templateName: '', bonus: 0, damage: 0, radius: 0 };
    if (!G || !ab) return res;
    var arena = G.arenas && G.arenas[arenaId];
    if (!arena) return res;
    var name = ab.friendlyFireWhen;
    res.templateName = name ? ((UI.gUnitDef({ type: name }).name) || name) : '';
    res.bonus = (name && ab.bonusVs && ab.bonusVs[name] != null) ? Number(ab.bonusVs[name]) : 0;
    res.damage = ab.damage != null ? Number(ab.damage) : 0;
    res.radius = ab.radius != null ? Number(ab.radius) : 0;
    if (!name) return res;
    var W = global.WG;
    (arena.units || []).forEach(function (u) {
      if (W && W.hexDistance && W.hexDistance(x, y, u.x, u.y) > res.radius) return;
      if (u.side === G.activeSide) { res.friendlyInRadius++; return; }
      res.enemiesInRadius++;
      if (u.domain === 'ground' && u.type === name) res.triggered = true;
    });
    return res;
  };
  /* ============================== v0.5：真实跨格 footprint ============================== */
  /** 单位形状的相对格（缺省 [[0,0]]；旧内容/无 footprints 兼容） */
  UI.shapeCells = function (unitOrTpl, shapeIndex) {
    var o = unitOrTpl || {};
    var tpl = o.footprint ? null : (UI.gUnitDef ? UI.gUnitDef(o) : null);
    var shapes = o.footprints || (tpl && tpl.footprints) || [];
    var idx = shapeIndex != null ? shapeIndex : (o.shape != null ? o.shape : 0);
    if (shapes[idx] && shapes[idx].cells && shapes[idx].cells.length) return shapes[idx].cells;
    if (Array.isArray(o.footprint) && o.footprint.length) return o.footprint;
    if (shapes[0] && shapes[0].cells && shapes[0].cells.length) return shapes[0].cells;
    return [[0, 0]];
  };
  /** 单位占用的绝对格（锚点 + 相对格）；运行时有 unit.footprint 就用它 */
  UI.unitCells = function (u) {
    if (!u) return [];
    var W = global.WG;
    if (W && W.getUnitCells) { try { var ec = W.getUnitCells(u); if (ec && ec.length) return ec; } catch (e) {} }
    var rel = Array.isArray(u.footprint) && u.footprint.length ? u.footprint : UI.shapeCells(u);
    var ax = Number(u.x) || 0, ay = Number(u.y) || 0;
    return rel.map(function (c) { return { x: ax + Number(c[0] || 0), y: ay + Number(c[1] || 0) }; });
  };
  UI.cellsAt = function (x, y, rel) {
    return (rel && rel.length ? rel : [[0, 0]]).map(function (c) { return { x: x + Number(c[0] || 0), y: y + Number(c[1] || 0) }; });
  };
  UI.unitAtCell = function (G, arenaId, x, y, excludeUid) {
    var arena = G && G.arenas && G.arenas[arenaId]; if (!arena) return null;
    var hit = null;
    (arena.units || []).forEach(function (u) {
      if (hit || u.boarded || (excludeUid && u.uid === excludeUid)) return;
      if (UI.unitCells(u).some(function (c) { return c.x === x && c.y === y; })) hit = u;
    });
    return hit;
  };
  /** v0.7：某格上的全部单位（空地可叠；用于选择循环 / 同格切换 / 目标模式） */
  UI.unitsAtCell = function (G, arenaId, x, y) {
    var arena = G && G.arenas && G.arenas[arenaId]; if (!arena) return [];
    var W = global.WG;
    if (W && W.getUnitAt) { try { var arr = W.getUnitAt(G, arenaId, x, y); if (Array.isArray(arr) && arr.length) return arr.slice(); } catch (e) {} }
    var out = [];
    (arena.units || []).forEach(function (u) {
      if (u.boarded) return;
      if (UI.unitCells(u).some(function (c) { return c.x === x && c.y === y; })) out.push(u);
    });
    return out;
  };
  /** v0.5/v0.6：footprint cells 是相对锚点的 axial (dq,dr) 偏移；6 邻接 = (±1,0),(0,±1),(1,-1),(-1,1) */
  UI.axialAdjacent = function (a, b) {
    var dq = (Number(a[0]) || 0) - (Number(b[0]) || 0), dr = (Number(a[1]) || 0) - (Number(b[1]) || 0);
    return (dq === 0 && Math.abs(dr) === 1) || (dr === 0 && Math.abs(dq) === 1) || (dq === 1 && dr === -1) || (dq === -1 && dr === 1);
  };
  /** 形状校验：包含锚点、唯一、6 邻接连通（axial）。cells 为相对偏移。 */
  UI.footprintInfo = function (cells) {
    var list = (cells || []).filter(function (c) { return c && c.length >= 2; });
    var keys = {}, dup = false, has0 = false;
    list.forEach(function (c) { var k = (Number(c[0]) || 0) + ',' + (Number(c[1]) || 0); if (keys[k]) dup = true; keys[k] = 1; if (+c[0] === 0 && +c[1] === 0) has0 = true; });
    var connected = list.length > 0;
    if (connected) {
      var seen = {}, queue = [[0, 0]];
      if (!keys['0,0']) { connected = false; }
      seen['0,0'] = 1;
      while (queue.length) {
        var cur = queue.shift();
        list.forEach(function (c) {
          var kk = (Number(c[0]) || 0) + ',' + (Number(c[1]) || 0);
          if (seen[kk]) return;
          if (UI.axialAdjacent(cur, c)) { seen[kk] = 1; queue.push([Number(c[0]) || 0, Number(c[1]) || 0]); }
        });
      }
      connected = list.length > 0 && list.every(function (c) { return seen[(Number(c[0]) || 0) + ',' + (Number(c[1]) || 0)] === 1; });
    }
    return { count: list.length, hasOrigin: has0, unique: !dup, connected: connected, ok: !!list.length && has0 && !dup && connected };
  };

  /* ============================== v0.5：轨道预览 / 交叉火力 / 锁定 ============================== */
  UI.directionBetween = function (x1, y1, x2, y2) {
    var W = global.WG;
    if (W && W.directionBetween) { try { return W.directionBetween(x1, y1, x2, y2); } catch (e) {} }
    var a = W.hexToPixel(x1, y1, 30), b = W.hexToPixel(x2, y2, 30);
    var deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    return Math.round(deg / 60) % 6;
  };
  /** 交叉火力惩罚（v0.8）：目标已有 attackDirs 时，本次从 (ax,ay) 攻击的最大夹角每 60° 降 8 闪避（0/8/16/24） */
  UI.crossfireStepOf = function (G) {
    var r = (G && G.rules) || (UI.content && UI.content.rules) || {};
    var n = r.crossfireStepPenalty != null ? Number(r.crossfireStepPenalty) : 8;
    return isFinite(n) && n > 0 ? n : 8;
  };
  UI.crossfirePenalty = function (target, ax, ay) {
    if (!target || !target.attackDirs || !target.attackDirs.length) return 0;
    var dir = UI.directionBetween(ax, ay, target.x, target.y);
    var maxStep = 0;
    target.attackDirs.forEach(function (d) {
      var diff = Math.abs(d - dir); diff = Math.min(diff, 6 - diff);
      if (diff > maxStep) maxStep = diff;
    });
    return maxStep * UI.crossfireStepOf(target && target._g);
  };
  /* ============================== v0.30：压制 −8/层 · 交叉额外压制 +2/+3/+4 ============================== */
  /** 每层压制的命中惩罚（rules.suppressionPenalty；缺省 5 兼容旧内容/引擎） */
  UI.suppressionPenaltyOf = function (G) {
    var n = (G && G.rules && G.rules.suppressionPenalty != null) ? Number(G.rules.suppressionPenalty) : 5;
    return isFinite(n) ? Math.max(0, n) : 5;
  };
  /** 交叉火力额外压制层数（v0.30）：round(交叉闪避惩罚/8) + rules.crossfireSuppressionBonus（缺省 0 兼容旧内容）；有交叉时才加 */
  UI.crossfireSuppLayers = function (G, cfPenalty) {
    var n = Math.round((Number(cfPenalty) || 0) / UI.crossfireStepOf(G));
    if (n > 0) {
      var b = (G && G.rules && G.rules.crossfireSuppressionBonus != null) ? Number(G.rules.crossfireSuppressionBonus) : 0;
      if (isFinite(b) && b > 0) n += Math.floor(b);
    }
    return Math.max(0, n);
  };
  /** 三档交叉额外压制层数文字（如 "2/3/4"）；用于帮助与提示 */
  UI.crossfireSuppText = function (G) {
    var b = (G && G.rules && G.rules.crossfireSuppressionBonus != null) ? Number(G.rules.crossfireSuppressionBonus) : 0;
    if (!isFinite(b) || b < 0) b = 0;
    b = Math.floor(b);
    return (1 + b) + '/' + (2 + b) + '/' + (3 + b);
  };
  /* ============================== v0.32：普通范围伤害 · 重叠每多一格 +25% ============================== */
  /** 每多重叠一格的加成（rules.splashOverlapBonus；缺省 0.25） */
  UI.splashOverlapBonusOf = function (G) {
    var b = (G && G.rules && G.rules.splashOverlapBonus != null) ? Number(G.rules.splashOverlapBonus) : 0.25;
    return isFinite(b) ? Math.max(0, b) : 0.25;
  };
  /** 重叠倍率：overlaps=该单位在范围（半径内）的格子数；1 格 → 1；每多 1 格 +bonus（不设上限） */
  UI.splashOverlapMult = function (G, overlaps) {
    var n = Math.max(0, Math.floor(Number(overlaps) || 0));
    return 1 + UI.splashOverlapBonusOf(G) * Math.max(0, n - 1);
  };
  /** 范围伤害：max(1, round(splash × 倍率))；overlaps=重叠格数 */
  UI.splashOverlapDamage = function (G, splash, overlaps) {
    var s = Number(splash) || 0;
    return Math.max(1, Math.round(s * UI.splashOverlapMult(G, overlaps)));
  };
  /** 重叠加成文字（如 "×1 / ×1.25 / ×1.5 / ×2.5"）；用于帮助与武器说明 */
  UI.splashOverlapText = function (G) {
    var b = UI.splashOverlapBonusOf(G);
    return [1, 2, 3, 7].map(function (n) { var m = 1 + b * (n - 1); return '×' + (Math.round(m * 100) / 100); }).join(' / ');
  };
  /** v0.8：AP 上限 = 模板 ap 覆盖（精英/舰船）优先，否则 baseAP；空中再扣 airApPenalty */
  UI.maxAPFor = function (G, u) {
    /* v0.53：被跳帮清空、转为联合体控制的战舰，每回合最大 AP 固定按规则降到 1（与引擎 _maxAPFor 同口径）。 */
    if (u && u.cleared) {
      var cap = (G && G.rules && G.rules.capturedShipAP != null && isFinite(Number(G.rules.capturedShipAP))) ? Number(G.rules.capturedShipAP) : 1;
      return Math.max(0, Math.floor(cap));
    }
    var base = (G && G.rules && G.rules.baseAP != null && isFinite(Number(G.rules.baseAP))) ? Number(G.rules.baseAP) : 2;
    if (u && u.apOverride != null && isFinite(Number(u.apOverride))) base = Number(u.apOverride);
    if (u && u.domain === 'air') {
      var pen = (u.airApPenalty != null && isFinite(Number(u.airApPenalty))) ? Number(u.airApPenalty) : ((UI.transitionOf(u, UI.gUnitDef(u) || {}).airApPenalty) || 0);
      base -= pen;
    }
    return Math.max(0, base);
  };
  /** v0.8：天使歼击炮对天使的预览（与引擎 _damageAngelKiller 同口径；不改变状态） */
  UI.angelKillerPreview = function (target, weapon) {
    if (!target || !weapon || !weapon.angelKiller || !target.orbitalReaction) return null;
    var dmg = Math.max(0, Math.round(Number(weapon.damage) || 0));
    var sh = Number(target.shield) || 0, hp = Number(target.hp) || 0, armor = Number(target.armor) || 0;
    if (dmg <= sh / 2) {
      var absorbed = Math.min(sh, dmg), remain = dmg - absorbed;
      var hpLossN = Math.min(hp, Math.max(0, remain - armor));
      return { angel: true, overload: false, overdraw: false, damage: dmg, shieldBefore: sh, shieldAfter: sh - absorbed, shieldDamage: absorbed, bodyPreview: hpLossN, bodyRaw: null, hpBefore: hp, lethal: hpLossN >= hp, apPenalty: 0 };
    }
    var bodyRaw = dmg - sh / 2;
    var overdraw = bodyRaw >= hp;               // 引擎：身体伤害（未减半）会致死 → 自动透支保命
    var body = overdraw ? Math.round(bodyRaw / 2) : bodyRaw;
    var hpLoss = Math.min(hp, Math.max(0, Math.round(body)));
    return { angel: true, overload: true, overdraw: overdraw, damage: dmg, shieldBefore: sh, shieldAfter: 0, shieldDamage: sh, bodyPreview: hpLoss, bodyRaw: bodyRaw, hpBefore: hp, lethal: hpLoss >= hp, apPenalty: overdraw ? 2 : 0 };
  };
  /** v0.8：天使歼击炮预览短句（单位卡目标列表 / 提示共用） */
  UI.angelKillerText = function (pv) {
    if (!pv) return '';
    if (!pv.overload) return '普通结算：盾 −' + pv.shieldDamage + (pv.bodyPreview ? ' / 身体 −' + pv.bodyPreview : '') + (pv.lethal ? '（会击毁）' : '');
    var t = '护盾过载：盾→0 · 身体 −' + pv.bodyPreview;
    if (pv.overdraw) t += '（自动透支保命：身体减半；下次 AP −2；闪避减半 1 回合）';
    else if (pv.lethal) t += '（会击毁）';
    return t;
  };
  /** v0.8：舰骸标记数（array 或 number 兜底） */
  UI.wreckTokenCount = function (u) {
    if (!u) return 0;
    if (Array.isArray(u.wreckTokens)) return u.wreckTokens.length;
    return Number(u.wreckTokens) || 0;
  };
  /** v0.40：与单位同战场且占格距离 ≤range 的原地残骸（G.pendingWrecks inPlace；旧 token 内容不适用） */
  UI.adjacentWrecksOf = function (G, u, range) {
    if (!G || !u || !u.uid) return [];
    var r = range != null ? Number(range) : 1;
    var uc = (UI.unitCells ? UI.unitCells(u) : [{ x: u.x, y: u.y }]);
    if (!uc.length) uc = [{ x: u.x, y: u.y }];
    return (G.pendingWrecks || []).filter(function (w) {
      if (!w) return false;
      if (w.arenaId && w.arenaId !== u.arenaId) return false;
      var wc = (w.cells && w.cells.length) ? w.cells : [{ x: w.x, y: w.y }];
      var best = 99;
      uc.forEach(function (a) { wc.forEach(function (b) { var d = WG.hexDistance ? WG.hexDistance(a.x, a.y, b.x, b.y) : Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); if (d < best) best = d; }); });
      return best <= r;
    });
  };
  /* ============================== v0.10：多段（shots）与 VP/CP 战果 ============================== */
  UI.shotsOf = function (w) {
    var n = (w && w.shots != null) ? Number(w.shots) : 1;
    if (!isFinite(n) || n < 1) n = 1;
    return Math.floor(n);
  };
  UI.isMultiShot = function (w) { return !(w && w.missile) && UI.shotsOf(w) > 1; };
  /* v0.70：范围伤害 profile（优先引擎 WG.weaponSplashProfile；旧内容=legacy） */
  UI.splashEvalDecay = function (expr, x) {
    if (typeof WG !== 'undefined' && WG && typeof WG.evalSplashDecay === 'function') { try { var ev = WG.evalSplashDecay(expr, x); if (ev != null && isFinite(ev)) return Number(ev); } catch (e) {} }
    var raw = String(expr == null ? '' : expr).trim(); if (!raw) return null;
    var js = raw.replace(/%/g, '').replace(/\^/g, '**');
    if (!/^[0-9xX+\-*/().\s*]+$/.test(js)) return null;
    try { var v = new Function('x', 'return (' + js + ');')(Number(x)); return (v == null || !isFinite(v)) ? null : Number(v); } catch (e2) { return null; }
  };
  UI.splashProfileOf = function (w, rules) {
    if (typeof WG !== 'undefined' && WG && typeof WG.weaponSplashProfile === 'function') { try { var ep = WG.weaponSplashProfile(w, rules); if (ep) return ep; } catch (e) {} }
    var legacy = { enabled: !!(w && Number(w.splash) > 0), radius: (w && w.splashRadius != null ? Number(w.splashRadius) : 1), direct: Number(w && w.damage) || 0, values: [], mode: 'legacy' };
    if (w && Number(w.splash) > 0) { legacy.values = []; for (var li = 0; li < legacy.radius; li++) legacy.values.push(Number(w.splash) || 0); }
    if (!rules || rules.splashDecayDefault == null) return legacy;
    var R = (w && w.splashRadius != null) ? Math.max(0, Math.min(5, Math.floor(Number(w.splashRadius) || 0))) : (w && Array.isArray(w.splashByRadius) ? w.splashByRadius.length : 0);
    var D = Number(w && w.damage) || 0, vals = [];
    if (w && Array.isArray(w.splashByRadius)) vals = w.splashByRadius.slice(0, R < 1 ? w.splashByRadius.length : R).map(Number);
    else if (R >= 1) {
      var expr = (w && w.splashDecay) || rules.splashDecayDefault || '50%';
      for (var r = 1; r <= R; r++) { var c = UI.splashEvalDecay(expr, r); if (c == null) { vals = []; break; } vals.push(Math.max(0, Math.floor(D - r * (c / 100) * D + 1e-6))); }
    }
    if (R < 1 && vals.length) R = vals.length;
    return { enabled: R >= 1 && vals.length > 0, radius: R, direct: D, values: vals, mode: 'v2' };
  };
  /** 伤害显示：每段伤害 × 发数 = 总伤（如 3×10=30，与设定对齐文档/内容一致：damage=3, shots=10）/ 单段 4 */
  UI.damageLabel = function (w) {
    var s = UI.shotsOf(w), d = Number(w && w.damage) || 0;
    if (w && w.missile && s > 1) return Array.isArray(w.splashByRadius) ? ('<b>' + s + '</b> 发逐发 · 每发 <b>' + d + '</b> 直击 + 每发范围') : ('<b>' + d + '</b> 直击 + <b>' + (Number(w.splash) || 0) + '</b> 溅射（' + s + ' 次命中掷骰）');
    return s > 1 ? ('<b>' + d + '×' + s + '</b>=' + (d * s)) : String(d);
  };
  UI.damageText = function (w) {
    var s = UI.shotsOf(w), d = Number(w && w.damage) || 0;
    if (w && w.missile && s > 1) return Array.isArray(w.splashByRadius) ? (s + ' 发逐发 · 每发 ' + d + ' 直击 + 每发范围') : (d + ' 直击 + ' + (Number(w.splash) || 0) + ' 溅射（' + s + ' 次命中掷骰）');
    return s > 1 ? (d + '×' + s + '=' + (d * s)) : String(d);
  };
  /** 多段：期望命中数 / 期望总伤（全中 = shots×damage） */
  UI.expectedHits = function (w, hitChance) {
    var s = UI.shotsOf(w);
    return s * Math.max(0, Math.min(100, Number(hitChance) || 0)) / 100;
  };
  UI.expectedDamage = function (w, hitChance) {
    return UI.expectedHits(w, hitChance) * (Number(w && w.damage) || 0);
  };
  /** v0.10：VP/CP 规则（rules.vp，缺省回退默认；旧内容无该字段按默认） */
  UI.vpRules = function (G) {
    var vp = (G && G.rules && G.rules.vp) || {};
    var lc = vp.layerClear || {};
    return {
      angelKill: vp.angelKill != null ? Number(vp.angelKill) : 1,
      ordinaryKillCP: vp.ordinaryKillCP != null ? Number(vp.ordinaryKillCP) : 1,
      commandKill: vp.commandKill != null ? Number(vp.commandKill) : 1,
      sabotage: vp.sabotage != null ? Number(vp.sabotage) : 3,
      layerClear: { orbit: lc.orbit != null ? Number(lc.orbit) : 3, theater: lc.theater != null ? Number(lc.theater) : 2, tactical: lc.tactical != null ? Number(lc.tactical) : 2 }
    };
  };
  /* ============================== v0.13：设施 / 战舰 / 移动 AP 分离 / 据点受损 ============================== */
  UI.isStructure = function (u) { if (!u) return false; var t = UI.gUnitDef(u) || {}; return !!(u.structure || t.structure || u.orbitalDefense || t.orbitalDefense); };
  UI.isOrbitalDefense = function (u) { if (!u) return false; var t = UI.gUnitDef(u) || {}; return !!(u.orbitalDefense || t.orbitalDefense); };
  UI.isShip = function (u) { if (!u) return false; var t = UI.gUnitDef(u) || {}; return !!(u.ship || t.ship); };
  /** v0.13：受损据点仍可占领；effectiveVp = max(1, ceil(vp/2))（缺省由引擎给 effectiveVp，UI 兜底） */
  UI.objectiveEffectiveVp = function (o) {
    if (!o) return 0;
    if (o.effectiveVp != null && isFinite(Number(o.effectiveVp))) return Number(o.effectiveVp);
    var vp = o.vp == null ? 1 : Number(o.vp) || 0;
    var damaged = !!(o.destroyed === true);
    return damaged ? Math.max(1, Math.ceil(vp / 2)) : vp;
  };
  /** v0.26：移动信息（成本/免费舰移/AP 是否够/已移动次数）；优先用引擎 WG.getMoveInfo（UI/AI 共用）。 */
  UI.moveInfo = function (G, u) {
    if (!G || !u) return { ok: false, cost: 1, baseCost: 1, free: false, ap: 0, canAfford: false, ship: false, freeMovesLimit: 1, freeMovesUsed: 0, moveCount: 0, moved: false };
    try { var mi = WG.getMoveInfo ? WG.getMoveInfo(G, u.uid) : null; if (mi && mi.ok) return mi; } catch (e) {}
    var rules = (G.content && G.content.rules) || G.rules || {};
    var base = Math.max(0, rules.moveAPCost != null ? Number(rules.moveAPCost) : 1);
    var lim = Math.max(0, rules.shipFreeMoves != null ? Number(rules.shipFreeMoves) : 1);
    var free = !!u.ship && !u.boarded && ((u.shipFreeMovesUsed || 0) < lim);
    var cost = free ? 0 : base;
    return { ok: true, cost: cost, baseCost: base, free: free, ap: Number(u.ap) || 0, canAfford: (Number(u.ap) || 0) >= cost, ship: !!u.ship, freeMovesLimit: lim, freeMovesUsed: u.shipFreeMovesUsed || 0, moveCount: u.moveCount || 0, moved: !!u.moved };
  };
  UI.moveApCost = function (G, u) { return UI.moveInfo(G, u).cost; };
  /** v0.26：AP 用尽但仍可做的 0AP 行动（委以重任 / 0AP 转场 / 其他 0AP 技能）；引擎 postAction 据此决定是否自动结束。 */
  UI.hasZeroAPAction = function (G, u) {
    if (!G || !u || u.done) return false;
    try {
      var legal = WG.getLegalAbilities ? (WG.getLegalAbilities(G, u.uid) || []) : [];
      for (var i = 0; i < legal.length; i++) {
        var info = legal[i]; if (!info || !info.ok) continue;
        var ab = info.ability || {}; var cost = ab.apCost != null ? ab.apCost : 1;
        if (cost === 0) return true;
      }
      if (u.rapidSwitch || (u.switchAPCost != null && u.switchAPCost === 0)) {
        var sw = WG.getDomainSwitches ? WG.getDomainSwitches(G, u.uid) : null;
        if (sw && sw.ok && (sw.cost || 0) === 0) return true;
      }
    } catch (e) {}
    return false;
  };
  /** v0.26：单位能否移动（非舰每次 1 AP；战舰每回合首次免费、之后 1 AP；有 AP/免费舰移即可多次移动；不再限制「每回合 1 次」）。 */
  UI.canUnitMove = function (G, u) {
    if (!G || !u || G.winner) return false;
    if (u.arenaId !== G.phase || u.side !== G.activeSide) return false;
    if (u.done) return false;
    if (u.boarded) return false;
    if (!(Number(u.move) > 0)) return false;
    if (UI.isStructure && UI.isStructure(u)) return false;
    var mi = UI.moveInfo(G, u);
    return !!mi.canAfford;
  };

  /* ============================== v0.14：分域属性 / 步兵分散 / 广域护盾 ============================== */
  /** 当前形态的分域属性：domainStats[unit.domain][key]，缺省回退 unit[key]（旧内容） */
  UI.domainStatOf = function (u, key) {
    if (!u) return 0;
    var W = global.WG;
    if (W) {
      if (key === 'move' && typeof W.getUnitMove === 'function') { var mm = W.getUnitMove(u); if (mm != null && isFinite(Number(mm))) return Number(mm); }
      if (key === 'evasion' && typeof W.getUnitEvasion === 'function') { var ee = W.getUnitEvasion(u); if (ee != null && isFinite(Number(ee))) return Number(ee); }
    }
    var ds = u.domainStats && u.domainStats[u.domain];
    if (ds && ds[key] != null && isFinite(Number(ds[key]))) return Number(ds[key]);
    return Number(u[key]) || 0;
  };
  UI.unitMoveOf = function (u) { return UI.domainStatOf(u, 'move'); };
  UI.unitEvasionOf = function (u) { return UI.domainStatOf(u, 'evasion'); };
  /** 步兵分散（v0.38 逐发）：非范围直接攻击的每发伤害上限（缺省 infantry ? 12 : 0；旧内容无 cap 时按 0=不限）；多段每发单独 min(伤害,cap)，总伤可超 cap；范围不吃 cap */
  UI.infantryCapOf = function (u) {
    if (!u) return 0;
    var t = UI.gUnitDef(u) || {};
    var cap = (u.infantryDamageCap != null) ? u.infantryDamageCap : (t.infantryDamageCap != null ? t.infantryDamageCap : (u.infantry || t.infantry ? 12 : 0));
    return Number(cap) || 0;
  };
  /** 步兵受伤后火力系数：0.5 + 0.5 × hp/maxHp（满血 1；半血 0.75；残血 0.5）；非步兵=1 */
  UI.infantryFireFactor = function (u) {
    if (!u || !(u.infantry || (UI.gUnitDef(u) || {}).infantry)) return 1;
    var mx = Number(u.maxHp) || 0, hp = Number(u.hp);
    if (!(mx > 0) || !isFinite(hp)) return 1;
    return 0.5 + 0.5 * Math.max(0, Math.min(mx, hp)) / mx;
  };
  /** 步兵当前火力：每段伤害 round(damage × factor)，至少 1（与引擎一致） */
  UI.infantryShotDamage = function (u, dmg) {
    var base = Number(dmg) || 0;
    if (!base) return 0;
    return Math.max(1, Math.round(base * UI.infantryFireFactor(u)));
  };
  /* v0.17：太空战机——接近 +15 命中；被远离的敌方对战机 −20 命中 */
  UI.isFighter = function (u) { return !!(u && (u.fighter || (UI.gUnitDef(u) || {}).fighter)); };
  UI.fighterApproach = function (G, attacker, target) {
    if (!G || !attacker || !target || !UI.isFighter(attacker) || !attacker.moved || !attacker.moveStart) return null;
    var W = global.WG;
    if (!W || !W.hexDistance) return null;
    var d0 = W.hexDistance(attacker.moveStart.x, attacker.moveStart.y, target.x, target.y);
    var d1 = W.hexDistance(attacker.x, attacker.y, target.x, target.y);
    return { plus: d1 < d0 ? 15 : 0, d0: d0, d1: d1 };
  };
  UI.fighterAwayPenalty = function (G, attacker, target) {
    if (!target || !UI.isFighter(target) || !target.awayFrom || !attacker) return 0;
    return target.awayFrom[attacker.uid] ? -20 : 0;
  };
  /* v0.20：跳帮 / 机器人 */
  UI.isRobot = function (u) { return !!(u && (u.robot || (UI.gUnitDef(u) || {}).robot)); };
  UI.isBoarded = function (u) { return !!(u && u.boarded === true); };
  UI.boardThreshold = function (G, ship) {
    var ab = (G && G.content && G.content.abilities && G.content.abilities.apex_board) || UI.gAbilityDef('apex_board') || {};
    var th = ab.threshold != null ? Number(ab.threshold) : 0.25;
    return Math.ceil((Number(ship && ship.maxHp) || 0) * th);
  };
  /** 两个单位的最小格距（任一占格相交取最小；用于广域护盾半径） */
  UI.unitMinDistance = function (a, b) {
    var W = global.WG;
    if (!a || !b || !W || !W.hexDistance) return 99;
    var ca = UI.unitCells(a), cb = UI.unitCells(b), best = 99;
    for (var i = 0; i < ca.length; i++) for (var j = 0; j < cb.length; j++) {
      var d = W.hexDistance(ca[i].x, ca[i].y, cb[j].x, cb[j].y);
      if (d < best) best = d;
    }
    return best;
  };
  /** v0.14 广域护盾预览（与引擎 _wideShieldFor 同口径）：攻击者在 LC 半径外、目标（含 LC）在半径内、range>1 直接攻击 →
   *  { lc, full, absorb, left, radius }（不掷命中/不计规避/护甲，直接按 damage×shots 扣 wideShield；不溢出）。 */
  UI.wideShieldInfo = function (G, attacker, target, weapon) {
    if (!G || !attacker || !target || !weapon) return null;
    var rng = weapon.range != null ? Number(weapon.range) : 1;
    if (rng <= 1 || weapon.melee) return null;
    var arena = G.arenas && G.arenas[target.arenaId];
    if (!arena || !arena.units) return null;
    var shots = UI.shotsOf(weapon), full = Math.max(0, Math.round((Number(weapon.damage) || 0) * shots));
    for (var i = 0; i < arena.units.length; i++) {
      var lc = arena.units[i];
      if (!lc || lc.uid === attacker.uid || lc.side !== target.side) continue;
      if (!(lc.hp > 0)) continue;
      var shared = !!lc.wideShieldShared;
      var pool = shared ? (Number(lc.shield) || 0) : (Number(lc.wideShield) || 0);
      var maxPool = shared ? (Number(lc.maxShield != null ? lc.maxShield : lc.shield) || 0) : (Number(lc.wideShieldMax) || 0);
      if (shared) { if (!(pool > 0)) continue; } else if (!(maxPool > 0) || !(pool > 0)) continue;
      var r = Number(lc.wideShieldRadius) || 0;
      if (r <= 0) continue;
      if (UI.unitMinDistance(target, lc) <= r && UI.unitMinDistance(attacker, lc) > r) {
        return { lc: lc, full: full, shared: shared, pool: pool, max: maxPool, absorb: shared ? full : Math.min(pool, full), cost: Math.min(pool, full), left: Math.max(0, pool - full), radius: r };
      }
    }
    return null;
  };
  /** v0.42：武器范围伤害额外削共享广域护盾的预览（与引擎 _wideShieldAreaDamage 同口径）
   *  攻击范围（目标锚点半径 splashRadius，缺省 1）与 LC 保护范围（LC 占格半径 wideShieldRadius）重叠 N 格：
   *  护盾额外吃 base splash × (1 + splashOverlapBonus×N)；N=0 不触发；与自身护盾共用池；不溢出（最后一击 floor 0）。
   *  返回 [{ lc, n, factor, amount, cost, left, max, base, radius }]（N>0 且盾>0 的 LC；空中溅射不触发）。 */
  UI.wideAreaInfo = function (G, attacker, target, weapon) {
    if (!G || !attacker || !target || !weapon) return [];
    var W = global.WG;
    if (!W || !W.hexDistance) return [];
    var arena = G.arenas && G.arenas[target.arenaId];
    if (!arena || !arena.units) return [];
    if (target.domain === 'air' || target.domain === 'space') return [];
    var splash = Number(weapon.splash) > 0 ? Number(weapon.splash) : 0;
    if (!(splash > 0)) return [];
    var sr = weapon.splashRadius != null ? Math.max(0, Number(weapon.splashRadius)) : 1;
    var bonus = (G.rules && G.rules.splashOverlapBonus != null) ? Math.max(0, Number(G.rules.splashOverlapBonus)) : 0.25;
    var out = [];
    arena.units.forEach(function (lc) {
      if (!lc || !(lc.hp > 0) || !lc.wideShieldShared || !(Number(lc.wideShieldRadius) > 0)) return;
      var pool = Number(lc.shield) || 0;
      if (!(pool > 0)) return;
      var r = Number(lc.wideShieldRadius) || 0;
      var cells = UI.unitCells(lc), n = 0;
      for (var y = 0; y < arena.height; y++) for (var x = 0; x < arena.width; x++) {
        if (W.hexDistance(x, y, target.x, target.y) > sr) continue;
        for (var i = 0; i < cells.length; i++) { if (W.hexDistance(x, y, cells[i].x, cells[i].y) <= r) { n++; break; } }
      }
      if (!(n > 0)) return;
      var factor = 1 + bonus * n;
      var amount = Math.max(1, Math.round(splash * factor));
      out.push({ lcUid: lc.uid, lcName: lc.name, lc: lc, overlap: n, factor: Math.round(factor * 100) / 100, damage: amount, base: splash, radius: r, absorbed: Math.min(pool, amount), left: Math.max(0, pool - amount), max: Number(lc.maxShield != null ? lc.maxShield : pool) || 0 });
    });
    return out;
  };
  /** v0.42：范围额外削盾预览（优先引擎 WG.wideShieldAreaPreview，保证与结算同口径；缺失时用本地 UI.wideAreaInfo 兜底）。
   *  若本次直接攻击会被广域护盾整次全吞（攻击者在半径外→目标在半径内）则无范围结算 → []。 */
  UI.wideAreaPreview = function (G, attackerUid, targetUid, weaponIndex, attacker, target, weapon) {
    var W = global.WG;
    if (W && typeof W.wideShieldAreaPreview === 'function') {
      try { var arr = W.wideShieldAreaPreview(G, attackerUid, targetUid, weaponIndex); if (Array.isArray(arr)) return arr; } catch (e) {}
    }
    if (UI.wideShieldInfo && attacker && target && weapon && UI.wideShieldInfo(G, attacker, target, weapon)) return [];
    try { return UI.wideAreaInfo(G, attacker, target, weapon); } catch (e2) { return []; }
  };

  /* ============================== v0.12：同格近身搏杀（infiltrator × infantry） ============================== */
  UI.isInfiltrator = function (u) { if (!u) return false; var t = UI.gUnitDef(u) || {}; return !!(u.infiltrator || t.infiltrator); };
  UI.isInfantry = function (u) { if (!u) return false; var t = UI.gUnitDef(u) || {}; return !!(u.infantry || t.infantry); };
  /** 与合成人同格重叠的敌方步兵（任何占格相交；优先返回第一个） */
  UI.duelInfantryOf = function (G, u) {
    if (!G || !u || u.domain !== 'ground' || !UI.isInfiltrator(u)) return null;
    var arena = G.arenas && G.arenas[u.arenaId]; if (!arena) return null;
    var cells = UI.unitCells(u);
    var found = null;
    (arena.units || []).forEach(function (e) {
      if (found || !e || e.uid === u.uid || e.side === u.side || !UI.isInfantry(e)) return;
      var ec = UI.unitCells(e);
      for (var i = 0; i < cells.length; i++) for (var j = 0; j < ec.length; j++) {
        if (cells[i].x === ec[j].x && cells[i].y === ec[j].y) { found = e; return; }
      }
    });
    return found;
  };
  /** 与步兵同格的敌方合成人 */
  UI.duelInfiltratorOf = function (G, u) {
    if (!G || !u || u.domain !== 'ground' || !UI.isInfantry(u)) return null;
    var arena = G.arenas && G.arenas[u.arenaId]; if (!arena) return null;
    var cells = UI.unitCells(u);
    var found = null;
    (arena.units || []).forEach(function (e) {
      if (found || !e || e.uid === u.uid || e.side === u.side || !UI.isInfiltrator(e)) return;
      var ec = UI.unitCells(e);
      for (var i = 0; i < cells.length; i++) for (var j = 0; j < ec.length; j++) {
        if (cells[i].x === ec[j].x && cells[i].y === ec[j].y) { found = e; return; }
      }
    });
    return found;
  };
  /** 攻击风险：target 为被攻击的合成人（同格有敌步兵）时——
   *  同格步兵本人攻击：25% 自伤（自身承受本次总伤×0.5，攻击不命中目标）；
   *  其他单位用 range>1 远程攻击：命中后 40% 转打同格步兵（误伤友军 / 误中）。 */
  UI.duelAttackInfo = function (G, attacker, target, weapon) {
    if (!G || !target || !attacker || !weapon) return null;
    var inf = UI.duelInfantryOf(G, target);
    if (!inf) return null;
    var shots = UI.shotsOf(weapon), dmg = Number(weapon.damage) || 0;
    if (attacker.uid === inf.uid) {
      return { kind: 'self', pct: 25, inf: inf, target: target, selfDmg: Math.max(1, Math.round(dmg * shots * 0.5)), total: dmg * shots };
    }
    var rng = weapon.range != null ? Number(weapon.range) : 1;
    if (rng > 1) return { kind: 'redirect', pct: 40, inf: inf, target: target, friendly: attacker.side === inf.side };
    return null;
  };

  /** v0.11：据点是否已被「断点破坏」永久失效 */
  UI.objectiveDestroyed = function (o) { return !!(o && o.destroyed === true); };
  /** v0.11：断点破坏技能（effect sabotage / target objective） */
  UI.isSabotageAbility = function (ab) {
    return !!(ab && (ab.effect === 'sabotage' || ab.target === 'objective'));
  };
  /** 从文本中提取胜果事件（引擎日志形如「VP+1」「CP+1」，也兼容「+1 VP」），用于 toast 补充 */
  UI.vpEventsFromText = function (text) {
    var out = [];
    if (!text) return out;
    var re = /(VP|CP)\s*([+\-]\s*\d+)|([+\-]\s*\d+)\s*(VP|CP)/g, m;
    while ((m = re.exec(String(text)))) {
      var ev = m[1] ? (m[1] + m[2].replace(/\s+/g, '')) : (m[4] + m[3].replace(/\s+/g, ''));
      if (out.indexOf(ev) < 0) out.push(ev);
    }
    return out;
  };

  /* ============================== v0.9：深降（deepStrike）安全落点 ============================== */
  UI.isDeepStrike = function (o) {
    if (!o) return false;
    if (o.deepStrike === true) return true;
    var tpl = UI.gUnitDef ? UI.gUnitDef(o) : null;
    return !!(tpl && tpl.deepStrike === true);
  };
  UI._dsDirBetween = function (ax, ay, tx, ty) {
    var W = global.WG;
    if (W && W.directionBetween) { try { return W.directionBetween(ax, ay, tx, ty); } catch (e) {} }
    return UI.directionBetween(ax, ay, tx, ty);
  };
  /* 与引擎 _weaponCanHit 同口径的几何小工具（仅用于深降 UI 的禁入区显示） */
  UI._dsPx = function (x, y, size) {
    size = size || 30;
    var SQ3 = Math.sqrt(3);
    return { x: size * SQ3 * (x + 0.5 * (y & 1)), y: size * 1.5 * y };
  };
  UI._dsArc = function (facing, arc, x1, y1, x2, y2) {
    if (arc == null || arc >= 360) return true;
    var a = UI._dsPx(x1, y1, 30), b = UI._dsPx(x2, y2, 30);
    var deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    var face = (((facing % 6) + 6) % 6) * 60;
    var diff = ((deg - face + 540) % 360) - 180;
    return Math.abs(diff) <= arc / 2 + 1e-6;
  };
  UI._dsLine = function (x1, y1, x2, y2) {
    /* 与引擎 hexLine 一致：offset → cube 线性插值 + cubeRound */
    var W = global.WG, n = W.hexDistance(x1, y1, x2, y2), out = [];
    var oq = x1 - (y1 - (y1 & 1)) / 2, or_ = y1;
    var dq = x2 - (y2 - (y2 & 1)) / 2, dr = y2;
    var S = -oq - or_, D = -dq - dr;
    for (var i = 0; i <= n; i++) {
      var t = n === 0 ? 0 : i / n;
      var q = oq + (dq - oq) * t + 1e-6, r = or_ + (dr - or_) * t + 1e-6, s = S + (D - S) * t;
      var rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
      var d1 = Math.abs(rq - q), d2 = Math.abs(rr - r), d3 = Math.abs(rs - s);
      if (d1 > d2 && d1 > d3) rq = -rr - rs; else if (d2 > d3) rr = -rq - rs; else rs = -rq - rr;
      out.push({ x: rq + (rr - (rr & 1)) / 2, y: rr });
    }
    return out;
  };
  UI._dsHasLos = function (G, arena, ax, ay, bx, by) {
    var line = UI._dsLine(ax, ay, bx, by);
    for (var i = 1; i < line.length - 1; i++) {
      var def = null; try { def = global.WG.getTerrain ? global.WG.getTerrain(G, arena.id, line[i].x, line[i].y) : null; } catch (e) { def = null; }
      if (def && def.blocksLos) return false;
    }
    return true;
  };
  /**
   * v0.9 敌方警戒覆盖：返回 { covered:{'x,y':{watcher,weapon}}, watchers:[name], count }
   * 与引擎 _enemyOverwatchCovers/_weaponCanHit 同口径：目标战场内敌方 overwatch||alwaysOverwatch 单位的任一武器，
   * 按 targets / maxAltitude / 最小边缘距离 / 射程 / arcContains / 地面视线（blocksLos）判定；
   * 被压制 / 冷却的武器仍算（保守）；air 高度取 rules.airMaxAltitude||3。
   */
  UI.deepStrikeZones = function (G, arenaId, domain, side) {
    var arena = G && G.arenas && G.arenas[arenaId];
    var out = { covered: {}, watchers: [], count: 0, domain: domain || 'ground' };
    if (!arena) return out;
    var W = global.WG, enemy = side === 'concord' ? 'apex' : 'concord';
    var dom = domain || 'ground';
    var rules = G.rules || {};
    var alt = dom === 'air' ? (rules.airMaxAltitude || 3) : 0;
    arena.units.forEach(function (w) {
      if (!w || w.side === side || w.hp <= 0) return;
      if (!(w.overwatch || w.alwaysOverwatch)) return;
      var cells = W.getUnitCells ? W.getUnitCells(w) : [{ x: w.x, y: w.y }];
      var hitAny = false;
      (w.weapons || []).forEach(function (wp) {
        if (!wp) return;
        var tg = (wp.targets && wp.targets.length) ? wp.targets : ['ground'];
        if (tg.indexOf(dom) < 0) return;
        if (dom === 'air') {
          var maxAlt = wp.maxAltitude != null ? Number(wp.maxAltitude) : 0;
          if (alt > maxAlt) return;
        }
        /* v0.48 起引擎的射程不只是武器原始 range：还有兵种领域射程、帝国地面 ×0.9、精神干扰等。
           警戒覆盖必须与引擎 _weaponCanHit 同口径，否则“红/斜线禁入区”会和可入场格对不上。 */
        var maxR = wp.range != null ? Number(wp.range) : 0;
        if (W.getEffectiveWeaponRange) {
          try {
            var effR = Number(W.getEffectiveWeaponRange(G, w, wp));
            if (isFinite(effR)) maxR = effR;
          } catch (e) { /* 保持原始射程回退 */ }
        }
        var minR = wp.minRange != null ? Number(wp.minRange) : 0;
        if (!(maxR > 0)) return;
        var melee = wp.melee === true || Number(wp.range) <= 1;
        for (var y = 0; y < arena.height; y++) {
          for (var x = 0; x < arena.width; x++) {
            var k = x + ',' + y;
            if (out.covered[k]) continue;
            var d = 99;
            for (var ci = 0; ci < cells.length; ci++) { var dd = W.hexDistance(cells[ci].x, cells[ci].y, x, y); if (dd < d) d = dd; }
            if (d < minR || d > maxR) continue;
            if (rules.facingArcs && !wp.indirect && !melee) {
              var effArc = wp.arc != null ? Number(wp.arc) : Number(w.arc != null ? w.arc : 360);
              if (!UI._dsArc(w.facing, effArc, w.x, w.y, x, y)) continue;
            }
            if (rules.losEnabled && !wp.indirect && !melee && w.domain === 'ground' && dom === 'ground') {
              if (!UI._dsHasLos(G, arena, w.x, w.y, x, y)) continue;
            }
            out.covered[k] = { watcher: w.uid, name: w.name || w.type || '??', weapon: wp.name || '武器', range: maxR, arc: wp.arc != null ? wp.arc : (w.arc != null ? w.arc : 360) };
            out.count++;
            hitAny = true;
          }
        }
      });
      if (hitAny) out.watchers.push(w.name || w.type || '??');
    });
    return out;
  };
  UI.dirLabel = function (d) { if (global.WG && WG.DIRS && WG.DIRS[d]) return WG.DIRS[d].name || ('方向' + d); return '方向' + d; };
  /** 目标当前受过的攻击方向（来向 = 攻击方向的反向） */
  UI.attackDirsHtml = function (target) {
    if (!target || !target.attackDirs || !target.attackDirs.length) return '';
    return target.attackDirs.map(function (d) { return UI.dirLabel((d + 3) % 6); }).join(' / ');
  };
  /** 轨道/范围技能预览：按 footprint 最近格距计算 32/20/12 等伤害与友军误伤 */
  UI.orbitalPreview = function (G, ab, arenaId, x, y) {
    var rad0 = ab && ab.radius != null ? Number(ab.radius) : (ab && ab.impactRadius != null ? Number(ab.impactRadius) : 0);
    var res = { radius: rad0, damages: (ab && Array.isArray(ab.damageByDistance)) ? ab.damageByDistance.map(Number) : null, affects: (ab && ab.affects) || 'enemies', units: [], friendlies: 0, enemies: 0, totalFriendlyDamage: 0, totalEnemyDamage: 0, totalDamage: 0 };
    var arena = G && G.arenas && G.arenas[arenaId]; if (!arena || !ab) return res;
    var caster = G.activeSide, td = Array.isArray(ab.targetDomains) ? ab.targetDomains : null;
    var W = global.WG;
    (arena.units || []).forEach(function (u) {
      if (td && td.length && td.indexOf(u.domain) < 0) return;
      if (res.affects === 'enemies' && u.side === caster) return;
      if (res.affects === 'allies' && u.side !== caster) return;
      var minD = 99;
      UI.unitCells(u).forEach(function (c) { var d = W.hexDistance(x, y, c.x, c.y); if (d < minD) minD = d; });
      if (minD > res.radius) return;
      var dmg = res.damages ? Number(res.damages[Math.min(minD, res.damages.length - 1)] || 0) : Number(ab.damage != null ? ab.damage : 0);
      var fr = u.side === caster;
      res.units.push({ uid: u.uid, name: u.name, side: u.side, friendly: fr, dist: minD, damage: dmg, x: u.x, y: u.y });
      if (fr) { res.friendlies++; res.totalFriendlyDamage += dmg; } else { res.enemies++; res.totalEnemyDamage += dmg; }
      res.totalDamage += dmg;
    });
    return res;
  };
  /** 轨道激光：找出该格上的敌方地面单位（锚点/任一格） */
  UI.laserTargetAt = function (G, arenaId, x, y, casterSide) {
    var arena = G && G.arenas && G.arenas[arenaId]; if (!arena) return null;
    var side = casterSide || G.activeSide, found = null;
    (arena.units || []).forEach(function (u) {
      if (found || u.side === side || u.domain !== 'ground') return;
      if (UI.unitCells(u).some(function (c) { return c.x === x && c.y === y; })) found = u;
    });
    return found;
  };

  /* ============================== v0.5：WebAudio 合成音效（无外部资源；可静音） ============================== */
  UI.sfx = function (name) {
    if (UI.settings && UI.settings.sound === false) return;
    try {
      var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return;
      if (!UI._audio) UI._audio = new AC();
      var ac = UI._audio;
      if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e) {} }
      var t0 = ac.currentTime + 0.005;
      function tone(f1, f2, dur, type, gain, delay) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(f1, t0 + (delay || 0));
        if (f2 != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + (delay || 0) + dur);
        g.gain.setValueAtTime(0.0001, t0 + (delay || 0));
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain || 0.08), t0 + (delay || 0) + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (delay || 0) + dur);
        o.connect(g); g.connect(ac.destination); o.start(t0 + (delay || 0)); o.stop(t0 + (delay || 0) + dur + 0.03);
      }
      function noise(dur, gain, hp, delay) {
        var sr = ac.sampleRate, len = Math.max(1, Math.floor(sr * dur)), buf = ac.createBuffer(1, len, sr), ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
        var src = ac.createBufferSource(); src.buffer = buf;
        var f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 200;
        var g = ac.createGain(); g.gain.setValueAtTime(gain || 0.12, t0 + (delay || 0)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (delay || 0) + dur);
        src.connect(f); f.connect(g); g.connect(ac.destination); src.start(t0 + (delay || 0));
      }
      if (name === 'shot') { tone(520, 160, 0.09, 'square', 0.045); noise(0.06, 0.05, 900); }
      else if (name === 'hit') { tone(190, 70, 0.16, 'triangle', 0.09); noise(0.07, 0.06, 500); }
      else if (name === 'shield') { tone(880, 440, 0.18, 'sine', 0.05); tone(1320, 660, 0.14, 'sine', 0.03, 0.02); }
      else if (name === 'miss') { tone(700, 300, 0.1, 'sine', 0.035); }
      else if (name === 'deflect') { tone(1400, 600, 0.16, 'triangle', 0.06); noise(0.08, 0.07, 2000); }
      else if (name === 'explode') { noise(0.42, 0.2, 90); tone(110, 36, 0.36, 'sawtooth', 0.11); }
      else if (name === 'move') { tone(240, 300, 0.07, 'sine', 0.025); }
      else if (name === 'laser') { tone(1400, 420, 0.3, 'sawtooth', 0.04); tone(2100, 800, 0.22, 'sine', 0.03, 0.04); noise(0.25, 0.04, 1200); }
      else if (name === 'orbital') { noise(0.55, 0.22, 70); tone(90, 28, 0.5, 'sawtooth', 0.12); tone(1600, 300, 0.22, 'sine', 0.04, 0.02); }
      else if (name === 'recoil') { tone(300, 90, 0.16, 'sawtooth', 0.05); noise(0.1, 0.05, 300); }
      else if (name === 'toggle') { tone(660, 880, 0.07, 'sine', 0.04); }
      else if (name === 'warn') { tone(320, 260, 0.14, 'square', 0.035); }
    } catch (e) { /* 音效失败不影响操作 */ }
  };
  UI.fxOn = function () { UI.settings = UI.settings || {}; return UI.settings.motion !== false; };

  /* ============================== v0.6：指挥链 / 旗舰 / 增派 / 任务 ============================== */
  UI.layerName = function (layer) { return { orbit: '轨道', theater: '战区', tactical: '战术' }[layer] || layer || ''; };
  /** 指挥链状态（引擎 WG.getCommandStatus；缺 API 时按内容/单位兜底计算） */
  UI.commandInfo = function (G) {
    if (!G) return null;
    var W = global.WG;
    if (W && W.getCommandStatus) { try { var r = W.getCommandStatus(G); if (r && r.layers) return r; } catch (e) {} }
    var layers = { orbit: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] }, theater: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] }, tactical: { arenaId: null, expected: false, hasNode: false, lost: false, nodeUids: [] } };
    var flagshipLost = false;
    (G.arenaOrder || Object.keys(G.arenas || {})).forEach(function (aid) {
      var ar = G.arenas[aid]; if (!ar || !layers[ar.type]) return;
      var nodes = (ar.units || []).filter(function (u) { return u.side === 'concord' && u.commandNode && !u.mission; });
      var expected = ar.commandNodeExpected != null ? !!ar.commandNodeExpected : nodes.length > 0;
      layers[ar.type] = { arenaId: aid, expected: expected, hasNode: nodes.length > 0, lost: expected && nodes.length === 0, nodeUids: nodes.map(function (u) { return u.uid; }) };
      if (ar.flagshipExpected && !(ar.units || []).some(function (u) { return u.side === 'apex' && u.flagship; })) flagshipLost = true;
    });
    var hp = { concord: { orbit: 0, theater: 0, tactical: 0 }, apex: 0 }, orbDisabled = false;
    if (layers.orbit.lost) { orbDisabled = true; hp.concord.theater -= 5; hp.concord.tactical -= 5; }
    if (layers.theater.lost) { hp.concord.theater -= 10; hp.concord.tactical -= 5; }
    if (layers.tactical.lost) { hp.concord.tactical -= 10; }
    if (flagshipLost) hp.apex = -8;
    return { layers: layers, flagshipLost: flagshipLost, hitPenalty: hp, orbitalDisabled: orbDisabled };
  };
  UI.commandPenaltyFor = function (G, unit) {
    var st = UI.commandInfo(G); if (!st || !unit) return 0;
    var ar = G.arenas && G.arenas[unit.arenaId]; var layer = ar ? ar.type : '';
    if (unit.side === 'concord') return (st.hitPenalty && st.hitPenalty.concord && st.hitPenalty.concord[layer]) || 0;
    if (unit.side === 'apex') return (st.hitPenalty && st.hitPenalty.apex) || 0;
    return 0;
  };
  UI.commandLayerChip = function (layer, st) {
    var L = st && st.layers && st.layers[layer]; if (!L) return '';
    if (!L.expected) return '<span class="cmd-pill is-absent">' + UI.layerName(layer) + ' 无节点</span>';
    if (L.lost) return '<span class="cmd-pill is-lost" title="' + UI.attr(UI.layerName(layer) + '层指挥节点损失') + '">' + UI.layerName(layer) + ' ✗</span>';
    return '<span class="cmd-pill is-ok" title="' + UI.attr(UI.layerName(layer) + '层指挥节点：' + (L.nodeUids || []).length + ' 个') + '">' + UI.layerName(layer) + ' ✓</span>';
  };
  /** 临时任务列表（引擎 WG.getMissions；缺 API 兜底读 G.missions） */
  UI.missionList = function (G) {
    if (!G) return [];
    var W = global.WG;
    if (W && W.getMissions) { try { var list = W.getMissions(G); if (Array.isArray(list)) return list; } catch (e) {} }
    return (G.missions || []).map(function (m) { return Object.assign({}, m, { remaining: Math.max(0, (m.arrivalRound || 0) - (G.round || 0)) }); });
  };
  UI.missionStatusText = function (m) {
    if (!m) return '';
    var s = m.status === 'encounter' || m.intercepted ? '已被拦截 · 战术层遭遇战' : '未被拦截（按第 ' + m.arrivalRound + ' 轮到达）';
    return s;
  };
  UI.dispatchInfoFor = function (G, uid) {
    var W = global.WG;
    if (W && W.getDispatchInfo) { try { return W.getDispatchInfo(G, uid); } catch (e) {} }
    return { ok: false, reason: '引擎尚未提供增派指挥节点接口', targets: [] };
  };

  UI.arenaTypeName = function (type) { return { orbit: '轨道', theater: '战区', tactical: '战术' }[type] || type || '战场'; };
  UI.targetsLabel = function (targets) {
    if (!targets || !targets.length) return '—';
    return targets.map(function (t) { return UI.domainName(t); }).join(' / ');
  };
  UI.download = function (filename, text, mime) {
    try {
      var blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url; a.download = filename;
      doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 300);
      return true;
    } catch (e) {
      UI.toast('导出失败：' + (e && e.message || e), 'error');
      return false;
    }
  };
  UI.copyText = function (text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* ignore */ }
    try {
      var ta = doc.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      doc.body.appendChild(ta); ta.select(); doc.execCommand('copy'); doc.body.removeChild(ta); return true;
    } catch (e2) { return false; }
  };
  UI.csvCell = function (v) {
    var s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };

  /* ============================== 图标（内联 SVG） ============================== */
  var ICONS = {
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    fast: '<path d="m4 4 8 8-8 8zM13 4l8 8-8 8z" fill="currentColor" stroke="none"/>',
    sword: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-8"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>',
    orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-28 12 12)"/><circle cx="20.2" cy="7.4" r="1.3" fill="currentColor" stroke="none"/>',
    flag: '<path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    cpu: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V4M15 8V4M9 20v2M15 20v2M2 13h2M20 13h2"/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/>',
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    star: '<path d="m12 2.6 2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z" fill="currentColor" stroke="none"/>',
    rotate: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v5h-5"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8a6 6 0 0 1 0 8"/><path d="M18.5 5.5a9.5 9.5 0 0 1 0 13"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m16 9 5 5m0-5-5 5"/>',
    motion: '<path d="M3 12h5l2-6 4 12 2-6h5"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 3M17 6h3a3 3 0 0 1-3 3"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="16" cy="16" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    move: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    crosshair: '<circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    skull: '<path d="M12 2a8 8 0 0 0-8 8c0 2.6 1.2 4.6 3 5.8V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-4.2c1.8-1.2 3-3.2 3-5.8a8 8 0 0 0-8-8z"/><circle cx="9" cy="11" r="1.4" fill="currentColor"/><circle cx="15" cy="11" r="1.4" fill="currentColor"/><path d="M10 18v-2M14 18v-2"/>'
  };
  UI.icon = function (name, cls) {
    var inner = ICONS[name] || ICONS.info;
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  };
  UI.brandMark = function (cls) {
    return '<svg class="brand-mark' + (cls ? ' ' + cls : '') + '" viewBox="0 0 48 48" aria-hidden="true">' +
      '<defs><linearGradient id="bm-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ee7ff"/><stop offset=".55" stop-color="#3b82f6"/><stop offset="1" stop-color="#f43f8e"/></linearGradient></defs>' +
      '<path d="M24 2.5 43 13.3v21.4L24 45.5 5 34.7V13.3z" fill="rgba(8,18,34,.85)" stroke="url(#bm-g)" stroke-width="1.6"/>' +
      '<path d="M24 9.5 36.6 16.8v14.4L24 38.5 11.4 31.2V16.8z" fill="none" stroke="rgba(94,231,255,.35)" stroke-width="1"/>' +
      '<path d="m24 13.5 3.1 6.5 7.1 1-5.2 5 1.3 7.1L24 29.6l-6.3 3.5 1.3-7.1-5.2-5 7.1-1z" fill="url(#bm-g)"/>' +
      '<circle cx="24" cy="24" r="2.2" fill="#081222"/>' +
      '</svg>';
  };

  /* ============================== Toast ============================== */
  UI.toast = function (message, type, opts) {
    opts = opts || {};
    var root = doc.getElementById('toast-root');
    if (!root) return;
    type = type || 'info';
    var el = doc.createElement('div');
    el.className = 'toast toast-' + type;
    var iconName = type === 'error' ? 'alert' : type === 'ok' ? 'check' : type === 'warn' ? 'alert' : 'info';
    el.innerHTML = UI.icon(iconName) + '<span class="toast-text">' + UI.esc(message) + '</span>';
    root.appendChild(el);
    while (root.children.length > 4) root.removeChild(root.firstChild);
    setTimeout(function () { el.classList.add('is-out'); }, opts.duration || (type === 'error' ? 4600 : 3200));
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, (opts.duration || (type === 'error' ? 4600 : 3200)) + 400);
    return el;
  };

  /* ============================== 模态框 / 确认 ============================== */
  UI.modalStack = [];
  UI._modalSeq = 0;
  UI.openModal = function (opts) {
    opts = opts || {};
    var root = doc.getElementById('modal-root');
    var id = opts.id || ('m' + (++UI._modalSeq));
    var existing = root.querySelector('[data-modal-id="' + id + '"]');
    if (existing) UI.closeModal(existing);
    var overlay = doc.createElement('div');
    overlay.className = 'modal-overlay ' + (opts.className || '');
    overlay.setAttribute('data-modal-id', id);
    overlay.setAttribute('data-dismiss', opts.dismiss === false ? '0' : '1');
    overlay.innerHTML = '<div class="modal ' + (opts.size ? 'modal-' + opts.size : '') + ' ' + (opts.panelClass || '') + '" role="dialog" aria-modal="true">' +
      '<div class="modal-body">' + (opts.html || '') + '</div></div>';
    root.appendChild(overlay);
    UI.modalStack.push({ el: overlay, id: id, closable: opts.closable !== false, onClose: opts.onClose });
    UI.refreshModalLock();
    if (typeof opts.onMount === 'function') opts.onMount(overlay);
    return overlay;
  };
  UI.closeModal = function (elOrId) {
    var entry = null;
    for (var i = UI.modalStack.length - 1; i >= 0; i--) {
      if (UI.modalStack[i].el === elOrId || (typeof elOrId === 'string' && UI.modalStack[i].id === elOrId)) { entry = UI.modalStack[i]; break; }
    }
    if (!entry) {
      if (elOrId && elOrId.parentNode) elOrId.parentNode.removeChild(elOrId);
      return;
    }
    UI.modalStack = UI.modalStack.filter(function (m) { return m !== entry; });
    if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    UI.refreshModalLock();
    if (typeof entry.onClose === 'function') { try { entry.onClose(); } catch (e) { console.error(e); } }
  };
  UI.closeTopModal = function () {
    for (var i = UI.modalStack.length - 1; i >= 0; i--) {
      if (UI.modalStack[i].closable) { UI.closeModal(UI.modalStack[i].el); return true; }
    }
    return false;
  };
  UI.closeAllModals = function () {
    UI.modalStack.slice().forEach(function (m) { UI.closeModal(m.el); });
  };
  UI.refreshModalLock = function () {
    UI.modalOpen = UI.modalStack.length > 0;
    doc.body.classList.toggle('has-modal', UI.modalOpen);
  };
  UI.anyModalOpen = function () { return UI.modalStack.length > 0; };
  UI.confirm = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (done) return; done = true; UI.closeModal(ov); resolve(v); }
      var html = '<div class="confirm-box">' +
        '<div class="confirm-icon ' + (opts.danger ? 'danger' : 'info') + '">' + UI.icon(opts.danger ? 'alert' : 'info') + '</div>' +
        '<div class="confirm-main"><h3>' + UI.esc(opts.title || '请确认') + '</h3>' +
        '<p>' + (opts.html || UI.esc(opts.message || '')) + '</p></div>' +
        '<div class="confirm-actions">' +
        '<button class="btn btn-ghost" data-cf="0">' + UI.esc(opts.cancelText || '取消') + '</button>' +
        '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-cf="1">' + UI.esc(opts.confirmText || '确定') + '</button>' +
        '</div></div>';
      var ov = UI.openModal({
        className: 'modal-confirm-overlay', size: 'sm', html: html, closable: true, dismiss: false,
        panelClass: 'modal-confirm',
        onClose: function () { finish(false); }
      });
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-cf]');
        if (b) finish(b.getAttribute('data-cf') === '1');
        else if (e.target === ov) finish(false);
      });
    });
  };

  /* ============================== 内容与本地存储 ============================== */
  /* v0.3：内容存档升到 v3，旧 v2 / v1 存档一律忽略（v0.3 设定与用户的天使之羽等修改已并入新默认内容）；v0.27：key 升到 v27，旧 v26 及更早存档忽略；v0.28：key 升到 v28，旧 v27 及更早存档忽略；v0.29：key 升到 v29，旧 v28 及更早存档忽略；v0.30：key 升到 v30，旧 v29 及更早存档忽略 */
  UI.KEYS = { content: 'xinghai.content.v75', settings: 'xinghai.settings.v1', lastGame: 'xinghai.lastgame.v1' };
  UI.LEGACY_CONTENT_KEYS = ['xinghai.content.v74', 'xinghai.content.v73', 'xinghai.content.v72', 'xinghai.content.v71', 'xinghai.content.v70', 'xinghai.content.v69', 'xinghai.content.v68', 'xinghai.content.v67', 'xinghai.content.v66', 'xinghai.content.v65', 'xinghai.content.v64', 'xinghai.content.v63', 'xinghai.content.v62', 'xinghai.content.v61', 'xinghai.content.v60', 'xinghai.content.v59', 'xinghai.content.v58', 'xinghai.content.v57', 'xinghai.content.v55', 'xinghai.content.v54', 'xinghai.content.v53', 'xinghai.content.v48', 'xinghai.content.v47', 'xinghai.content.v46', 'xinghai.content.v45', 'xinghai.content.v44', 'xinghai.content.v43', 'xinghai.content.v42', 'xinghai.content.v41', 'xinghai.content.v40', 'xinghai.content.v39', 'xinghai.content.v38', 'xinghai.content.v37', 'xinghai.content.v36', 'xinghai.content.v35', 'xinghai.content.v34', 'xinghai.content.v33', 'xinghai.content.v32', 'xinghai.content.v31', 'xinghai.content.v30', 'xinghai.content.v29', 'xinghai.content.v28', 'xinghai.content.v27', 'xinghai.content.v26', 'xinghai.content.v25', 'xinghai.content.v24', 'xinghai.content.v23', 'xinghai.content.v22', 'xinghai.content.v21', 'xinghai.content.v20', 'xinghai.content.v19', 'xinghai.content.v18', 'xinghai.content.v17', 'xinghai.content.v16', 'xinghai.content.v15', 'xinghai.content.v14', 'xinghai.content.v13', 'xinghai.content.v12', 'xinghai.content.v11', 'xinghai.content.v10', 'xinghai.content.v9', 'xinghai.content.v8', 'xinghai.content.v7', 'xinghai.content.v6', 'xinghai.content.v5', 'xinghai.content.v4', 'xinghai.content.v3', 'xinghai.content.v2', 'xinghai.content.v1'];
  UI.DEFAULT_CONTENT = null;
  UI.masterContent = null;
  UI.content = null;
  UI.contentMeta = { source: 'default', savedAt: 0, baseVersion: '', storedVersion: '', ignoredLegacy: false };
  UI.settings = { speed: 1, sound: true, motion: true };
  UI.fxQueue = [];

  UI.readLS = function (key) {
    try { var raw = global.localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  };
  UI.writeLS = function (key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); return { ok: true }; }
    catch (e) { return { ok: false, error: e && e.message || String(e) }; }
  };
  UI.removeLS = function (key) { try { global.localStorage.removeItem(key); } catch (e) { /* ignore */ } };

  UI.isValidContent = function (c) {
    return !!(c && typeof c === 'object' && c.units && typeof c.units === 'object' && c.abilities && typeof c.abilities === 'object'
      && c.terrains && typeof c.terrains === 'object' && c.rules && typeof c.rules === 'object'
      && Array.isArray(c.scenarios) && c.scenarios.length > 0);
  };
  UI.contentVersion = function (c) { return (c && c.meta && c.meta.version) || ''; };
  /** v0.4：本地存档版本落后于内置默认内容时返回 {stored,current}（用于提示「恢复默认」载入新版；不强制删除） */
  UI.contentNeedsRefresh = function () {
    if (!UI.content || UI.contentMeta.source !== 'local' || !UI.DEFAULT_CONTENT) return null;
    var stored = UI.contentVersion(UI.content);
    var current = UI.contentVersion(UI.DEFAULT_CONTENT);
    if (!stored || !current || stored === current) return null;
    return { stored: stored, current: current };
  };

  /** 把主内容整理成给引擎用的有效内容：停用的能力从单位的技能列表里剔除 */
  UI.makeEffective = function (master) {
    var eff = UI.clone(master);
    if (!eff) return eff;
    Object.keys(eff.units || {}).forEach(function (uid) {
      var u = eff.units[uid];
      if (!Array.isArray(u.abilities)) { u.abilities = []; return; }
      u.abilities = u.abilities.filter(function (id) {
        var ab = eff.abilities[id];
        return !!ab && ab.enabled !== false;
      });
    });
    return eff;
  };

  UI.applyContent = function (opts) {
    opts = opts || {};
    if (!UI.masterContent) return;
    UI.content = UI.makeEffective(UI.masterContent);
    global.WG_CONTENT = UI.content;
    if (opts.persist !== false) UI.saveContent();
    if (opts.rerender && typeof UI.renderAll === 'function') UI.renderAll();
  };

  UI.saveContent = function () {
    if (!UI.masterContent) return { ok: false };
    var payload = {
      savedAt: Date.now(),
      baseVersion: UI.contentVersion(UI.DEFAULT_CONTENT),
      content: UI.masterContent
    };
    var r = UI.writeLS(UI.KEYS.content, payload);
    if (r.ok) {
      UI.contentMeta.source = 'local';
      UI.contentMeta.savedAt = payload.savedAt;
      UI.contentMeta.storedVersion = payload.baseVersion;
    } else {
      UI.toast('无法写入浏览器本地存储，修改仅在本次会话有效（' + r.error + '）', 'warn', { duration: 5000 });
    }
    return r;
  };

  UI.clearStoredContent = function () {
    UI.removeLS(UI.KEYS.content);
    UI.contentMeta.source = 'default';
  };

  /** 启动时装载内容：优先本地存档，其次 WG_CONTENT 默认内容 */
  UI.initContent = function () {
    var def = global.WG_CONTENT;
    if (!UI.isValidContent(def)) {
      UI.DEFAULT_CONTENT = null;
      UI.masterContent = null;
      UI.content = null;
      return false;
    }
    UI.DEFAULT_CONTENT = UI.clone(def);
    var stored = UI.readLS(UI.KEYS.content);
    var legacy = null;
    try {
      for (var li = 0; li < UI.LEGACY_CONTENT_KEYS.length; li++) {
        var lv = UI.readLS(UI.LEGACY_CONTENT_KEYS[li]);
        if (lv) { legacy = lv; break; }
      }
    } catch (e) { legacy = null; }
    UI.contentMeta.ignoredLegacy = !!(legacy && !(stored && stored.content && UI.isValidContent(stored.content)));
    var master = null;
    if (stored && stored.content && UI.isValidContent(stored.content)) {
      master = stored.content;
      UI.contentMeta.source = 'local';
      UI.contentMeta.savedAt = stored.savedAt || 0;
      UI.contentMeta.storedVersion = stored.baseVersion || '';
    } else if (stored && UI.isValidContent(stored)) {
      master = stored;
      UI.contentMeta.source = 'local';
    } else {
      master = UI.clone(def);
      UI.contentMeta.source = 'default';
    }
    UI.masterContent = master;
    UI.content = UI.makeEffective(master);
    global.WG_CONTENT = UI.content;
    return true;
  };

  UI.loadSettings = function () {
    var s = UI.readLS(UI.KEYS.settings);
    if (s && typeof s === 'object') {
      if (s.speed === 0.5 || s.speed === 1 || s.speed === 2 || s.speed === 4 || s.speed === 999) UI.settings.speed = s.speed;
      if (typeof s.sound === 'boolean') UI.settings.sound = s.sound;
      if (typeof s.motion === 'boolean') UI.settings.motion = s.motion;
    }
  };
  UI.saveSettings = function () { UI.writeLS(UI.KEYS.settings, { speed: UI.settings.speed, sound: UI.settings.sound !== false, motion: UI.settings.motion !== false }); };
  UI.speedLabel = function (sp) { return sp === 999 ? '瞬时' : sp + '×'; };
  /* v0.39 演示节奏：0.5×≈3000ms / 1×≈1800ms（默认）/ 2×≈900ms / 4×≈300ms / 瞬时 0；AI 步间隔覆盖移动补间与特效 */
  UI.aiDelay = function (sp) { if (sp == null) sp = UI.settings.speed; sp = Number(sp); if (!(sp > 0)) sp = 1; return sp >= 999 ? 0 : sp >= 4 ? 300 : sp >= 2 ? 900 : sp >= 1 ? 1800 : 3000; };

  /** 从编辑后的内容/默认内容中查想定 */
  UI.scenarioList = function () {
    var c = UI.content || UI.masterContent;
    return (c && c.scenarios) || [];
  };
  UI.findScenario = function (id) {
    var list = UI.scenarioList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  UI.unitDef = function (typeId) {
    var c = UI.content || {};
    return (c.units && c.units[typeId]) || null;
  };
  UI.abilityDef = function (id) {
    var c = UI.content || {};
    return (c.abilities && c.abilities[id]) || null;
  };
  UI.terrainDef = function (id) {
    var c = UI.content || {};
    return (c.terrains && c.terrains[id]) || { name: id, color: '#16283a', ink: '#8aa', char: '?', moveCost: 1, cover: 0, blocksLos: false, passable: true };
  };

  /** 当前游戏内取模板（以对局创建时的 content 为准） */
  UI.gameContent = function () {
    var G = UI.state && UI.state.game;
    return (G && G.content) || UI.content || {};
  };
  UI.gUnitDef = function (unit) {
    var c = UI.gameContent();
    return (c.units && c.units[unit.type]) || { name: unit.type, short: '?', weapons: [], abilities: [], role: '', desc: '' };
  };
  UI.gAbilityDef = function (id) {
    var c = UI.gameContent();
    return (c.abilities && c.abilities[id]) || null;
  };
  UI.gTerrainDef = function (id) {
    var c = UI.gameContent();
    return (c.terrains && c.terrains[id]) || { name: id, color: '#16283a', ink: '#8aa', char: '?', moveCost: 1, cover: 0, blocksLos: false, passable: true };
  };

  UI.deepClone = UI.clone;
})(typeof window !== 'undefined' ? window : globalThis);
