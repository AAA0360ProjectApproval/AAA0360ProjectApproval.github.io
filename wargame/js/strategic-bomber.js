/* 星海推演 · 战略模式：战略轰炸机打击模块（v1）
 *
 * 规则（Lead 2027-01-01 确认）：
 *  - 轰炸机到达目标格后，有几架轰炸机就能选几个落点；每个落点 = 一架轰炸机投一枚弹。
 *  - 只炸地面单位（同格友军地面也会误伤），不炸空中；不把轰炸机放进战术地图/不创建战斗。
 *  - 投弹后，目标格内敌方地面专业防空武器 + 同格敌方战斗机/天使之羽拦截还击；
 *    地面专业防空 = targets 含 air 且武器名匹配 高射/防空/近防/速射高炮；非专业地面武器不还击。
 *  - 轰炸机损失写回 f.units / roster；全灭 alive=false；投完炸弹即 acted=true / foughtThisRound=true，
 *    清 dest / orderMode，不进入战斗。
 *
 * 依赖（运行时已在全局）：WG, SG, SGBattle, STRATEGIC_DATA。
 * 只被 Lead 的移动/UI 模块调用；不修改 strategic.js 等既有文件。
 */
(function (root) {
  'use strict';

  var BOMB_RADIUS = 1;
  var BOMB_DAMAGE_BY_DISTANCE = [12, 6]; // 铁炸弹：中心 12 / 1 格 6（轨道轰炸为 28/18/10 半径2）
  var BOMB_TERRAIN = '__bomber_no_crater__'; // 引擎 terrainRadius:0 仍会在中心生成弹坑；传不存在的地形 id 使 _addTerrain 返回空 → 不生成弹坑
  var AA_NAME_RE = /高射|防空|近防|速射高炮/;
  var AA_HIT_PENALTY = 30; // 轰炸机 evasion = 30
  var AA_HIT_MIN = 5, AA_HIT_MAX = 95;

  function WG() { return root.WG; }
  function SG() { return root.SG; }
  function SGB() { return root.SGBattle; }
  function DATA() { return root.STRATEGIC_DATA || {}; }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function formationById(st, fid) {
    if (!st || !Array.isArray(st.formations)) return null;
    for (var i = 0; i < st.formations.length; i++) if (st.formations[i] && st.formations[i].id === fid) return st.formations[i];
    return null;
  }
  function _log(st, text, extra) {
    var sg = SG();
    if (sg && typeof sg.log === 'function') return sg.log(st, text, extra || {});
    var e = { round: st.round, type: 'info', text: text };
    if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    if (!Array.isArray(st.log)) st.log = [];
    st.log.push(e);
    return e;
  }
  function _battleAt(st, regionId) {
    var sg = SG();
    if (sg && typeof sg.battleAt === 'function') return sg.battleAt(st, regionId);
    var bs = (st && st.battles) || [];
    for (var i = 0; i < bs.length; i++) if (bs[i] && bs[i].regionId === regionId) return bs[i];
    return null;
  }

  // ---------------------------------------------------------------- 基础查询
  function isBomber(f) {
    if (!f) return false;
    if (f.kind === 'bomber') return true;
    return !!(f.roster && Number(f.roster.concord_bomber) > 0);
  }
  function count(f) {
    if (!f) return 0;
    if (Array.isArray(f.units)) return f.units.filter(function (r) { return r && (r.hp == null || Number(r.hp) > 0); }).length;
    return Math.max(0, Math.floor(Number(f.roster && f.roster.concord_bomber) || 0));
  }
  function _ensureBomberUnits(f) {
    if (!f) return [];
    var sgb = SGB();
    if (!Array.isArray(f.units)) {
      if (sgb && typeof sgb.ensureFormationUnits === 'function') sgb.ensureFormationUnits(f);
    }
    if (!Array.isArray(f.units)) f.units = [];
    f.units = f.units.filter(function (r) { return r && r.templateId && (r.hp == null || Number(r.hp) > 0); });
    return f.units;
  }
  function _sum(records, key) {
    return (records || []).reduce(function (s, r) { return s + Math.max(0, Number(r && r[key]) || 0); }, 0);
  }

  function _airOversight(st, f) {
    if (!st || !f) return { ok: false, reason: '部队不存在' };
    if (!isBomber(f)) return { ok: false, reason: '这支部队不是轰炸机' };
    if (!f.alive) return { ok: false, reason: '轰炸机已全灭' };
    if (f.acted) return { ok: false, reason: '轰炸机本回合已经行动过' };
    if (f.inBattle) return { ok: false, reason: '轰炸机正在战斗中，不能执行轰炸' };
    if (count(f) <= 0) return { ok: false, reason: '轰炸机已没有存活单位' };
    var reg = st.regions && st.regions[f.region];
    if (!reg) return { ok: false, reason: '目标区域不存在' };
    var b = _battleAt(st, f.region);
    if (b) {
      // 战斗中的目标：直接使用该战斗的战术状态作为落点图（轰炸机不进入战斗/不在战术图里）。
      var bArena = b.state && b.state.arenas && b.state.arenas.tactical;
      var bEnemyGround = (bArena && bArena.units || []).filter(function (u) { return u && u.hp > 0 && u.domain === 'ground' && u.side !== f.side; });
      if (!bEnemyGround.length) return { ok: false, reason: '目标区域战斗中已无可轰炸的敌方地面单位' };
      return { ok: true, bomber: f, region: reg, grounds: [], count: count(f), battle: b };
    }
    var grounds = _groundsAt(st, f.region);
    if (!grounds.length) return { ok: false, reason: '目标区域没有地面部队' };
    return { ok: true, bomber: f, region: reg, grounds: grounds, count: count(f) };
  }
  function _groundsAt(st, regionId) {
    var sgb = SGB();
    return ((st && st.formations) || []).filter(function (x) {
      if (!x || !x.alive || x.air) return false;
      if (x.region !== regionId) return false;
      if (x.mode === 'embarked') return false;
      if (sgb && typeof sgb.formationUnitRecords === 'function' && sgb.formationUnitRecords(x).length === 0) return false;
      return true;
    });
  }
  // UI 用：strikeInfo 返回 {ok, reason, count, maxPoints, regionId, regionName, side, bomberId}；
  // canStrike 是布尔便捷版（建议 UI 用它控制按钮，用 strikeInfo 取原因/数量）。
  function strikeInfo(st, fid) {
    var f = formationById(st, fid);
    var info = _airOversight(st, f);
    if (!info.ok) return { ok: false, reason: info.reason };
    return { ok: true, reason: '', count: info.count, maxPoints: info.count, regionId: f.region, regionName: info.region.name, side: f.side, bomberId: f.id, bomberName: f.name, mode: info.battle ? 'battle' : 'scatter', battleId: info.battle ? info.battle.id : null };
  }
  function canStrike(st, fid) { return strikeInfo(st, fid).ok; }

  // ---------------------------------------------------------------- 散布状态（只含地面部队）
  function scatterState(st, fid) {
    var f = formationById(st, fid);
    var info = _airOversight(st, f);
    if (!info.ok) return null;
    var sgb = SGB();
    if (!sgb || typeof sgb.createScatterState !== 'function') return null;
    var reg = info.region;
    if (info.battle) {
      // 战斗中的部队：用真实战斗 state（含空/地单位与已有战损）；轰炸机不在其中。
      var bstate = info.battle.state;
      if (!bstate || !bstate.arenas || !bstate.arenas.tactical) return null;
      bstate.strategicBomber = {
        bomberId: f.id, bomberName: f.name, side: f.side,
        regionId: f.region, regionName: reg.name,
        maxPoints: info.count, bombs: [], mode: 'battle', battleId: info.battle.id
      };
      return bstate;
    }
    var terrain = ((DATA().tacticalTerrainByRegion || {})[reg.terrain]) || 'plains';
    var state = sgb.createScatterState(info.grounds, {
      id: 'bomber_scatter_' + f.id + '_r' + st.round,
      terrain: terrain,
      regionName: reg.name,
      seed: (((Number(st.seed) || 1) + (Number(st.round) || 1) * 7919) >>> 0) || 1
    });
    if (!state || !state.arenas || !state.arenas.tactical) return null;
    state.strategicBomber = {
      bomberId: f.id, bomberName: f.name, side: f.side,
      regionId: f.region, regionName: reg.name,
      maxPoints: info.count, bombs: []
    };
    return state;
  }

  // ---------------------------------------------------------------- 单枚炸弹（不生成弹坑、不改战略层）
  function applyBomb(state, x, y) {
    if (!state || !state.arenas || !state.arenas.tactical) return { ok: false, error: '缺少轰炸战场' };
    var sb = state.strategicBomber;
    if (!sb) return { ok: false, error: '缺少轰炸任务信息' };
    var wg = WG();
    if (!wg || typeof wg.strategicOrbitalStrike !== 'function') return { ok: false, error: '引擎轰炸接口未就绪' };
    var res = wg.strategicOrbitalStrike(state, {
      side: sb.side,
      arenaId: 'tactical',
      x: Number(x), y: Number(y),
      radius: BOMB_RADIUS,
      damageByDistance: BOMB_DAMAGE_BY_DISTANCE,
      terrainRadius: 0,
      // 传不存在的地形：引擎 terrainRadius:0 仍会生成中心弹坑；此 id 让 _addTerrain 返回空，实现“不生成弹坑”。
      terrain: BOMB_TERRAIN,
      label: '【轰炸】'
    });
    if (res && res.ok) {
      if (!Array.isArray(sb.bombs)) sb.bombs = [];
      sb.bombs.push({ x: Number(x), y: Number(y), hits: (res.hits || []).slice(), destroyed: res.destroyed || 0, affected: res.affected || 0, terrainChanged: (res.terrainChanged || []).slice() });
    }
    return res;
  }

  // ---------------------------------------------------------------- 还击/拦截辅助
  function isProfessionalAA(weapon) {
    if (!weapon || !Array.isArray(weapon.targets) || weapon.targets.indexOf('air') < 0) return false;
    return AA_NAME_RE.test(String(weapon.name || ''));
  }
  function bestInterceptWeapon(unit) {
    if (!unit || !Array.isArray(unit.weapons)) return null;
    var best = null, bd = -1;
    unit.weapons.forEach(function (w) {
      if (!w || !Array.isArray(w.targets) || w.targets.indexOf('air') < 0) return;
      // 单发最高：用单发 damage 比较，刻意不使用多管武器的 shots 总数（如一次性导弹巢 6×20 不会被选中）。
      var d = Number(w.damage) || 0;
      if (d > bd) { bd = d; best = w; }
    });
    return best;
  }
  // 确定性 RNG：只由 st.seed / st.round / 调用计数决定（不依赖 Math.random、不改 st）。
  function makeRng(st, salt) {
    var base = (((Number(st && st.seed) || 1) >>> 0) ^ Math.imul((Number(st && st.round) || 1) >>> 0, 0x9e3779b1) ^ ((salt || 0) >>> 0)) >>> 0;
    var ctr = 0;
    return function () {
      ctr++;
      var x = (base + Math.imul(ctr, 0x6d2b79f5)) >>> 0;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function _rollD100(rng) { return Math.floor(rng() * 100) + 1; }
  function _hitChance(accuracy) { return clamp((Number(accuracy) || 0) - AA_HIT_PENALTY, AA_HIT_MIN, AA_HIT_MAX); }
  function _applyBomberHit(state, f, rng, amount) {
    if (!f.units || !f.units.length) return null;
    var idx = Math.floor(rng() * f.units.length);
    if (idx >= f.units.length) idx = f.units.length - 1;
    var rec = f.units[idx];
    var dmg = Math.max(0, Math.round(Number(amount) || 0));
    var shieldBefore = Math.max(0, Number(rec.shield) || 0);
    var absorbed = Math.min(shieldBefore, dmg);
    rec.shield = shieldBefore - absorbed;
    var hpBefore = Math.max(0, Number(rec.hp) || 0);
    var hpLoss = Math.min(hpBefore, dmg - absorbed);
    rec.hp = hpBefore - hpLoss;
    var killed = rec.hp <= 0;
    var tpl = state && state.content && state.content.units && state.content.units[rec.templateId];
    var out = {
      targetIndex: idx, templateId: rec.templateId,
      unitName: (tpl && tpl.name) || rec.templateId,
      weaponDamage: dmg, shieldDamage: absorbed, hpDamage: hpLoss,
      hpBefore: hpBefore, hpAfter: rec.hp, shieldAfter: rec.shield, killed: killed
    };
    if (killed) f.units.splice(idx, 1);
    return out;
  }

  function finish(st, fid, state) {
    var f = formationById(st, fid);
    if (!f || !isBomber(f)) return { ok: false, error: '轰炸机不存在' };
    if (!state || !state.arenas || !state.arenas.tactical) return { ok: false, error: '缺少轰炸战场' };
    var sb = state.strategicBomber || { bomberId: fid, side: f.side, regionId: f.region, regionName: '', bombs: [] };
    var bomberSide = sb.side || f.side;
    var sgb = SGB();
    var arena = state.arenas.tactical;
    // 战斗中的目标：state 是真实战斗 state，结束后要把幸存者回写并按战斗规则结算。
    var battle = (sb.mode === 'battle' && sb.battleId) ? (((st && st.battles) || []).filter(function (b) { return b && b.id === sb.battleId; })[0] || null) : null;
    _ensureBomberUnits(f);
    var initialUnits = f.units.length;
    var initialHp = _sum(f.units, 'hp');
    var initialShield = _sum(f.units, 'shield');

    // 汇总炸弹命中（供返回/日志）；applyBomb 已把结果缓存在 state.strategicBomber.bombs
    var bombs = Array.isArray(sb.bombs) ? sb.bombs : [];
    var hits = [], destroyed = 0;
    bombs.forEach(function (b, bi) {
      destroyed += Math.max(0, Number(b.destroyed) || 0);
      (b.hits || []).forEach(function (h) {
        var x = Object.assign({}, h);
        x.bombIndex = bi; x.bx = b.x; x.by = b.y;
        hits.push(x);
      });
    });

    var rng = makeRng(st, 0xB0B7);
    var aa = [];
    // 1) 地面单位专业防空武器还击：只打轰炸机敌方、存活地面单位；逐件武器、按 shots||1 发
    var groundUnits = (arena.units || []).filter(function (u) { return u && u.hp > 0 && u.domain === 'ground'; });
    groundUnits.forEach(function (u) {
      if (u.side === bomberSide) return; // 己方地面不还击
      (u.weapons || []).forEach(function (w) {
        if (!isProfessionalAA(w)) return;
        if (!f.units.length) return;
        var shots = Math.max(1, Math.floor(Number(w.shots) || 1));
        var chance = _hitChance(w.accuracy);
        var rec = {
          kind: 'aa', unitUid: u.uid, unitName: u.name, templateId: u.templateId,
          formationId: u.strategicFormationId || null, side: u.side,
          weapon: w.name, weaponDamage: Math.max(0, Math.round(Number(w.damage) || 0)),
          chance: chance, shots: shots, hits: 0, shieldDamage: 0, hpDamage: 0, damage: 0, kills: 0, rolls: [], targets: []
        };
        for (var s = 0; s < shots; s++) {
          if (!f.units.length) break;
          var roll = _rollD100(rng);
          rec.rolls.push(roll);
          if (roll <= chance) {
            var d = _applyBomberHit(state, f, rng, w.damage);
            if (d) {
              rec.hits++; rec.shieldDamage += d.shieldDamage; rec.hpDamage += d.hpDamage;
              rec.damage += d.shieldDamage + d.hpDamage;
              if (d.killed) rec.kills++;
              rec.targets.push(d);
            }
          }
        }
        aa.push(rec);
      });
    });
    // 2) 敌方战斗机/天使之羽拦截：每个存活单位一次，用单发 damage 最高的对空武器
    //    战斗目标：用真实战斗 state 里的空中单位（Angel 的战术 domain 可能是 ground，但所属 formation 是空中编队）
    //    非战斗目标：用该格战略层的敌方空中编队（f.units）
    var interceptorUnits = [];
    if (battle) {
      (arena.units || []).forEach(function (u) {
        if (!u || u.hp <= 0 || u.side === bomberSide) return;
        var af = formationById(st, u.strategicFormationId);
        if (!af || !af.air || (af.kind !== 'fighter' && af.kind !== 'angel')) return;
        var tplU = state.content && state.content.units && state.content.units[u.templateId];
        if (!tplU) return;
        interceptorUnits.push({ af: af, tpl: tplU, templateId: u.templateId, unitName: tplU.name });
      });
    } else {
      var enemyAir = ((st && st.formations) || []).filter(function (af) {
        return af && af.alive && af.air && af.id !== f.id && af.region === f.region && af.side !== bomberSide &&
          (af.kind === 'fighter' || af.kind === 'angel');
      });
      enemyAir.forEach(function (af) {
        var airRecs = [];
        if (sgb && typeof sgb.ensureFormationUnits === 'function') sgb.ensureFormationUnits(af);
        if (Array.isArray(af.units)) airRecs = af.units.filter(function (r) { return r && r.templateId && (r.hp == null || Number(r.hp) > 0); });
        else {
          Object.keys(af.roster || {}).forEach(function (tid) {
            var n = Math.max(0, Math.floor(Number(af.roster[tid]) || 0));
            for (var i = 0; i < n; i++) airRecs.push({ templateId: tid, hp: 1, shield: 0 });
          });
        }
        airRecs.forEach(function (recU) {
          var tplU = state.content && state.content.units && state.content.units[recU.templateId];
          if (!tplU) return;
          interceptorUnits.push({ af: af, tpl: tplU, templateId: recU.templateId, unitName: tplU.name });
        });
      });
    }
    interceptorUnits.forEach(function (it) {
      if (!f.units.length) return;
      var af = it.af, tpl = it.tpl;
      var w = bestInterceptWeapon(tpl);
      if (!w) return;
      var chance = w.autoHit === true ? 100 : _hitChance(w.accuracy);
      var roll = _rollD100(rng);
      var rec = {
        kind: 'interceptor', formationId: af.id, formationName: af.name, formationKind: af.kind,
        templateId: it.templateId, unitName: it.unitName, side: af.side,
        weapon: w.name, weaponDamage: Math.max(0, Math.round(Number(w.damage) || 0)),
        chance: chance, shots: 1, hits: 0, shieldDamage: 0, hpDamage: 0, damage: 0, kills: 0, rolls: [roll], targets: []
      };
      if (roll <= chance) {
        var d = _applyBomberHit(state, f, rng, w.damage);
        if (d) {
          rec.hits++; rec.shieldDamage += d.shieldDamage; rec.hpDamage += d.hpDamage;
          rec.damage += d.shieldDamage + d.hpDamage;
          if (d.killed) rec.kills++;
          rec.targets.push(d);
        }
      }
      aa.push(rec);
    });

    // 把还击/拦截结果写回轰炸机
    f.units = f.units.filter(function (r) { return r && (r.hp == null || Number(r.hp) > 0); });
    if (sgb && typeof sgb.syncRosterFromUnits === 'function') sgb.syncRosterFromUnits(f);
    else {
      f.roster = {};
      f.units.forEach(function (r) { f.roster[r.templateId] = (f.roster[r.templateId] || 0) + 1; });
    }
    if (!f.units.length) { f.units = []; f.alive = false; f.roster = {}; }
    f.acted = true;
    f.foughtThisRound = true;
    f.inBattle = null;
    f.grounded = false;
    f.dest = null;
    f.orderMode = null;

    var battleEnded = false, battleWinner = null;
    if (battle) {
      // 战斗目标：战斗 state 已被炸弹/拦截原地修改；把幸存者回写到所有参战编制（地面+空军），
      // 并按和轨道轰炸/战斗推进相同的条件决定是否结束战斗。
      var sg = SG();
      var counts = {};
      (arena.units || []).forEach(function (u) { if (u && u.hp > 0) counts[u.side] = (counts[u.side] || 0) + 1; });
      var shouldEnd = !counts.concord || !counts.apex || ((battle.rounds || 0) >= (battle.maxRounds || 4));
      if (shouldEnd && sg && typeof sg._finishBattle === 'function') {
        // v3.9：若天使之羽仍活着且敌方残部尚在，finishBattle 返回 false（钉住，战斗继续）。
        var fin = sg._finishBattle(st, battle);
        battleEnded = fin !== false;
        if (battleEnded) {
          var lastRes = (st.battleResults || [])[(st.battleResults || []).length - 1];
          battleWinner = lastRes ? lastRes.winner : null;
        }
      } else if (sg && typeof sg._applyRostersFromBattle === 'function') {
        sg._applyRostersFromBattle(st, battle);
      }
    } else {
      // 非战斗目标：把目标格所有地面 formation 的幸存者写回（遍历 state.strategicScatter.formationIds）
      var su = (sgb && typeof sgb.survivorUnits === 'function') ? sgb.survivorUnits({ state: state }) : {};
      var ids = (state.strategicScatter && Array.isArray(state.strategicScatter.formationIds)) ? state.strategicScatter.formationIds.slice() : [];
      ids.forEach(function (id) {
        var fm = formationById(st, id);
        if (!fm) return;
        var arr = (su[id] || []).slice();
        fm.units = arr;
        if (sgb && typeof sgb.syncRosterFromUnits === 'function') sgb.syncRosterFromUnits(fm);
        else { fm.roster = {}; arr.forEach(function (r) { fm.roster[r.templateId] = (fm.roster[r.templateId] || 0) + 1; }); }
        if (!arr.length) { fm.alive = false; fm.units = []; fm.roster = {}; }
        else fm.alive = true;
      });
    }

    // aa 结果数组附带聚合字段（数组本身可迭代；.attacks 为同一数组的非枚举别名）
    var aaShots = aa.reduce(function (s, r) { return s + r.shots; }, 0);
    var aaHits = aa.reduce(function (s, r) { return s + r.hits; }, 0);
    var aaDamage = aa.reduce(function (s, r) { return s + r.damage; }, 0);
    var aaKills = aa.reduce(function (s, r) { return s + r.kills; }, 0);
    var aaGround = aa.filter(function (r) { return r.kind === 'aa'; });
    var aaInterceptors = aa.filter(function (r) { return r.kind === 'interceptor'; });
    aa.ground = aaGround; aa.interceptors = aaInterceptors;
    aa.shots = aaShots; aa.hits = aaHits; aa.damage = aaDamage; aa.kills = aaKills;
    try { Object.defineProperty(aa, 'attacks', { value: aa, enumerable: false }); } catch (e) { /* ignore */ }

    var bomberUnits = f.units.length;
    var bomberHp = _sum(f.units, 'hp');
    var bomberShield = _sum(f.units, 'shield');
    var regionName = sb.regionName || (st.regions && st.regions[f.region] && st.regions[f.region].name) || '';
    var hitText = hits.length ? hits.map(function (h) {
      if (h.killed) return h.name + '击毁';
      var parts = [];
      if (h.shieldDamage) parts.push('盾-' + h.shieldDamage);
      if (h.hpDamage) parts.push('HP-' + h.hpDamage);
      return h.name + (parts.length ? '(' + parts.join('/') + ')' : '');
    }).join('、') : '未命中地面单位';
    _log(st, '【轰炸】' + f.name + ' 对 ' + regionName + ' 投弹 ' + bombs.length + ' 点：' + hitText + '（命中 ' + hits.length + ' 个地面单位，击毁 ' + destroyed + ' 个）',
      { type: 'bomb', side: bomberSide, regionId: f.region });
    var groundShots = aaGround.reduce(function (s, r) { return s + r.shots; }, 0);
    var groundHits = aaGround.reduce(function (s, r) { return s + r.hits; }, 0);
    var interceptorHits = aaInterceptors.reduce(function (s, r) { return s + r.hits; }, 0);
    var aaText = '地面专业防空 ' + aaGround.length + ' 件/' + groundShots + ' 发（命中 ' + groundHits + ' 发）；空中拦截 ' + aaInterceptors.length + ' 次（命中 ' + interceptorHits + ' 发）；击落轰炸机 ' + (initialUnits - bomberUnits) + ' 架';
    _log(st, '【防空还击】' + regionName + '：' + aaText + '；轰炸机剩余 ' + bomberUnits + ' 架（HP ' + bomberHp + '，盾 ' + bomberShield + '）',
      { type: 'aa', side: bomberSide, regionId: f.region });
    var summary = '轰炸 ' + regionName + '：投弹 ' + bombs.length + ' 点，命中 ' + hits.length + ' 个地面单位（击毁 ' + destroyed + ' 个）；' +
      '防空/' + '拦截命中 ' + aaHits + ' 发，击落轰炸机 ' + (initialUnits - bomberUnits) + ' 架；轰炸机剩余 ' + bomberUnits + ' 架（HP ' + bomberHp + '，盾 ' + bomberShield + '）';
    if (battleEnded) summary += '；战斗结束' + (battleWinner ? '（' + (battleWinner === 'concord' ? '黑棱' : '高萌') + '胜）' : '');

    return {
      ok: true,
      hits: hits,
      destroyed: destroyed,
      aa: aa,
      bomberAlive: !!f.alive,
      bomberUnits: bomberUnits,
      bomberHp: bomberHp,
      bomberShield: bomberShield,
      bomberId: f.id,
      bomberName: f.name,
      side: bomberSide,
      regionId: f.region,
      regionName: regionName,
      bombs: bombs.length,
      bomberInitialUnits: initialUnits,
      bomberInitialHp: initialHp,
      bomberInitialShield: initialShield,
      bomberRecords: f.units.map(function (r) { return { templateId: r.templateId, hp: r.hp, shield: r.shield || 0 }; }),
      aaShots: aaShots, aaHits: aaHits, aaDamage: aaDamage,
      battleId: battle ? battle.id : null,
      battleEnded: battleEnded,
      winner: battleWinner,
      summary: summary
    };
  }

  // ---------------------------------------------------------------- 整次轰炸
  function strike(st, fid, points, opts) {
    opts = opts || {};
    var f = formationById(st, fid);
    if (!f || !isBomber(f)) return { ok: false, error: '轰炸机不存在' };
    var state = opts.state || scatterState(st, fid);
    if (!state) return { ok: false, error: '该轰炸机当前不可执行轰炸' };
    var need = count(f);
    if (!Array.isArray(points) || points.length !== need) {
      return { ok: false, error: '落点数量必须等于存活轰炸机数量（' + need + ' 个）' };
    }
    var arena = state.arenas && state.arenas.tactical;
    if (!arena) return { ok: false, error: '缺少轰炸战场' };
    for (var i = 0; i < points.length; i++) {
      var p = points[i] || {};
      var x = Number(p.x), y = Number(p.y);
      if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x >= arena.width || y >= arena.height) {
        return { ok: false, error: '落点越界或非法：' + JSON.stringify(p) };
      }
    }
    for (var j = 0; j < points.length; j++) {
      var res = applyBomb(state, Number(points[j].x), Number(points[j].y));
      if (!res || !res.ok) return { ok: false, error: (res && res.error) || '轰炸落点失败', pointIndex: j };
    }
    var out = finish(st, fid, state);
    if (out && out.ok) {
      out.points = points.map(function (p) { return { x: Number(p.x), y: Number(p.y) }; });
      out.state = state;
    }
    return out;
  }

  // ---------------------------------------------------------------- 途中拦截：只减一架
  function loseOne(st, fid, reason) {
    var f = formationById(st, fid);
    if (!f || !isBomber(f)) return { ok: false, error: '不是轰炸机' };
    if (!f.alive) return { ok: false, error: '轰炸机已全灭' };
    _ensureBomberUnits(f);
    if (!f.units.length) {
      f.alive = false; f.dest = null; f.orderMode = null;
      return { ok: false, error: '轰炸机已没有存活单位' };
    }
    var lost = f.units.pop();
    var sgb = SGB();
    if (sgb && typeof sgb.syncRosterFromUnits === 'function') sgb.syncRosterFromUnits(f);
    else { f.roster = {}; f.units.forEach(function (r) { f.roster[r.templateId] = (f.roster[r.templateId] || 0) + 1; }); }
    if (!f.units.length) { f.units = []; f.roster = {}; f.alive = false; f.inBattle = null; }
    f.dest = null;
    f.orderMode = null;
    var units = f.units.length;
    var hp = _sum(f.units, 'hp');
    _log(st, '【拦截】' + f.name + ' 在途中遭遇' + (reason || '拦截') + '，损失 1 架轰炸机（剩余 ' + units + ' 架）', { type: 'intercept', side: f.side, regionId: f.region });
    return {
      ok: true, lost: 1, bomberId: f.id, bomberName: f.name,
      bomberAlive: !!f.alive, bomberUnits: units, bomberHp: hp,
      reason: reason || '拦截', summary: f.name + ' 损失 1 架轰炸机（剩余 ' + units + ' 架）'
    };
  }

  // ---------------------------------------------------------------- AI：确定性选点（覆盖敌方地面多、尽量少友军）
  function aiStrike(st, fid) {
    var f = formationById(st, fid);
    if (!f || !isBomber(f)) return null;
    var state = scatterState(st, fid);
    if (!state) return null;
    var arena = state.arenas && state.arenas.tactical;
    if (!arena) return null;
    var wg = WG();
    var units = (arena.units || []).filter(function (u) { return u && u.hp > 0 && u.domain === 'ground'; });
    var enemies = units.filter(function (u) { return u.side !== f.side; });
    if (!enemies.length) return null; // 只炸地面友军时 AI 不炸
    var n = count(f);
    if (!(n > 0)) return null;
    var cands = [];
    for (var y = 0; y < arena.height; y++) {
      for (var x = 0; x < arena.width; x++) {
        var e = 0, fr = 0;
        units.forEach(function (u) {
          var d = wg && typeof wg.hexToUnitMinDistance === 'function' ? wg.hexToUnitMinDistance(x, y, u) : Math.max(Math.abs(x - u.x), Math.abs(y - u.y));
          if (d <= BOMB_RADIUS) { if (u.side === f.side) fr++; else e++; }
        });
        if (e > 0) cands.push({ x: x, y: y, e: e, fr: fr, score: e * 100 - fr * 10 });
      }
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) {
      return b.score - a.score || b.e - a.e || a.fr - b.fr || a.y - b.y || a.x - b.x;
    });
    // 先取覆盖敌方最多的；若数量不够（理论上不会），再从全图补足（仍按分数/坐标确定）。
    var chosen = cands.slice(0, n);
    if (chosen.length < n) {
      var chosenKey = {};
      chosen.forEach(function (c) { chosenKey[c.x + ',' + c.y] = true; });
      var all = [];
      for (var yy = 0; yy < arena.height; yy++) for (var xx = 0; xx < arena.width; xx++) {
        if (chosenKey[xx + ',' + yy]) continue;
        var ee = 0, ff = 0;
        units.forEach(function (u) {
          var d = wg && typeof wg.hexToUnitMinDistance === 'function' ? wg.hexToUnitMinDistance(xx, yy, u) : Math.max(Math.abs(xx - u.x), Math.abs(yy - u.y));
          if (d <= BOMB_RADIUS) { if (u.side === f.side) ff++; else ee++; }
        });
        all.push({ x: xx, y: yy, e: ee, fr: ff, score: ee * 100 - ff * 10 });
      }
      all.sort(function (a, b) { return b.score - a.score || b.e - a.e || a.fr - b.fr || a.y - b.y || a.x - b.x; });
      chosen = chosen.concat(all.slice(0, n - chosen.length));
    }
    var points = chosen.slice(0, n).map(function (c) { return { x: c.x, y: c.y }; });
    var res = strike(st, fid, points, { state: state });
    if (res && res.ok) res.points = points;
    return res;
  }

  var api = {
    isBomber: isBomber,
    count: count,
    scatterState: scatterState,
    applyBomb: applyBomb,
    finish: finish,
    strike: strike,
    loseOne: loseOne,
    aiStrike: aiStrike,
    canStrike: canStrike,
    strikeInfo: strikeInfo,
    // 透明化/测试辅助
    BOMB_RADIUS: BOMB_RADIUS,
    BOMB_DAMAGE_BY_DISTANCE: BOMB_DAMAGE_BY_DISTANCE,
    BOMB_TERRAIN: BOMB_TERRAIN,
    AA_NAME_RE: AA_NAME_RE,
    AA_HIT_PENALTY: AA_HIT_PENALTY,
    isProfessionalAA: isProfessionalAA,
    bestInterceptWeapon: bestInterceptWeapon,
    makeRng: makeRng
  };
  root.SGBomber = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
