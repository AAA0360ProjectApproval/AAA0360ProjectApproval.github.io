/* 星海推演 · 战略模式第一版：区域节点战区图
 * 玩家控制战区部队与空军/天使投入；战术层由 SGBattle 自动打，每战略回合推进一个战术回合。
 */
(function (root) {
  'use strict';
  var DATA = root.STRATEGIC_DATA;
  var SGB = root.SGBattle;
  var WG = root.WG;
  var BASE = root.WG_CONTENT;
  var MP = { infantry: 3, mech: 5, robot: 3, synth: 4 }; // v2 30×18 大地图移动力
  var AIR_LOITER = { fighter: 3, bomber: 2, angel: 0 };
  var graphCache = null;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function regionIndex() {
    if (graphCache) return graphCache;
    var byId = {}, adj = {};
    (DATA.regions || []).forEach(function (r) { byId[r.id] = r; adj[r.id] = []; });
    (DATA.edges || []).forEach(function (e) {
      if (!byId[e.a] || !byId[e.b]) return;
      adj[e.a].push({ to: e.b, type: e.type || 'plain' });
      adj[e.b].push({ to: e.a, type: e.type || 'plain' });
    });
    graphCache = { byId: byId, adj: adj };
    return graphCache;
  }
  function terrainCost(kind, terrain) {
    var t = terrain || 'plains';
    if (kind === 'mech') return { plains: 1, city: 2, forest: 3, mountain: 4, hills: 3, marsh: 4, tundra: 2, water: 0 }[t] || 1;
    if (kind === 'synth') return { plains: 1, city: 1, forest: 1, mountain: 2, hills: 2, marsh: 2, tundra: 1, water: 0 }[t] || 1;
    // infantry / robot 类似
    return { plains: 1, city: 1, forest: 2, mountain: 3, hills: 2, marsh: 2, tundra: 2, water: 0 }[t] || 1;
  }
  // v2 新地形的 AI 偏好分：步兵/机器人略喜丘陵；机械化避沼泽；合成人偏好雪原。
  function terrainAiScore(kind, terrain) {
    if (terrain === 'hills') return kind === 'mech' ? -1.2 : (kind === 'infantry' || kind === 'robot' ? 0.6 : 0.2);
    if (terrain === 'marsh') return kind === 'mech' ? -2.0 : (kind === 'infantry' || kind === 'robot' ? 0.1 : -0.6);
    if (terrain === 'tundra') return kind === 'synth' ? 0.6 : (kind === 'mech' ? 0.2 : 0.0);
    return 0;
  }
  function edgeCost(kind, type, terrain) {
    if (type === 'road') return 0.5;
    if (type === 'bridge') return 1;
    if (type === 'water') return Infinity;
    if (type === 'shallow') {
      if (kind === 'mech') return Infinity;
      // 武装泅渡：比正常进入同名地形稍慢；不能像“多花 1 点”那样把步兵挡在森林外。
      return Math.max(1, terrainCost(kind, terrain) - 0.5);
    }
    return terrainCost(kind, terrain);
  }
  function formationById(state, id) {
    for (var i = 0; i < state.formations.length; i++) if (state.formations[i].id === id) return state.formations[i];
    return null;
  }
  function regionById(state, id) {
    return state.regions[id] || null;
  }
  function aliveGroundAt(state, regionId) {
    return state.formations.filter(function (f) { return f.alive && !f.air && f.region === regionId; });
  }
  function aliveAirAt(state, regionId) {
    return state.formations.filter(function (f) { return f.alive && f.air && f.region === regionId; });
  }
  function enemyGroundAt(state, regionId, side) {
    return state.formations.filter(function (f) { return f.alive && !f.air && f.region === regionId && f.side !== side; });
  }
  function battleAt(state, regionId) {
    for (var i = 0; i < state.battles.length; i++) if (state.battles[i].regionId === regionId) return state.battles[i];
    return null;
  }
  function friendlyAirfield(state, regionId, side) {
    var r = regionById(state, regionId);
    return !!(r && r.airfield && state.owner[regionId] === side);
  }
  function log(state, text, extra) {
    var e = { round: state.round, type: 'info', text: text };
    if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    state.log.push(e);
    if (state.log.length > 800) state.log.splice(0, state.log.length - 800);
  }
  function makeFormation(f) {
    var air = !!f.air;
    var loiter = AIR_LOITER[f.kind] != null ? AIR_LOITER[f.kind] : 0;
    var mf = {
      id: f.id, side: f.side, kind: f.kind, name: f.name, air: air, special: f.special || null, railEngineer: !!f.railEngineer,
      region: f.region, fromRegion: f.region, lastLand: f.region,
      roster: clone(f.roster || {}),
      mode: 'land', acted: false, movedThisRound: false, foughtThisRound: false,
      grounded: air && f.kind !== 'angel', loiter: loiter, maxLoiter: loiter,
      inBattle: null, alive: true, leftBehind: 0
    };
    if (SGB && SGB.ensureFormationUnits) SGB.ensureFormationUnits(mf);
    return mf;
  }
  function newGame(opts) {
    opts = opts || {};
    var playerSide = opts.playerSide === 'apex' ? 'apex' : 'concord';
    var st = {
      data: DATA, seed: (opts.seed >>> 0) || 1, round: 1, phase: 'player', playerSide: playerSide, aiSide: playerSide === 'apex' ? 'concord' : 'apex',
      regions: regionIndex().byId,
      formations: (DATA.formations || []).map(makeFormation),
      battles: [], battleCounter: 0, battleResults: [],
      owner: {}, vp: { concord: 0, apex: 0 }, winner: null, endReason: '', log: [], maxRounds: DATA.maxRounds, vpToWin: DATA.vpToWin,
      orbit: null, railStatus: {}, orbitBombardUsed: { concord: 0, apex: 0 }
    };
    (DATA.regions || []).forEach(function (r) { st.owner[r.id] = r.owner || null; });
    (DATA.railEdges || []).forEach(function (e) { st.railStatus[railKey(e.a, e.b)] = 'intact'; });
    log(st, '战略模式开始：' + DATA.name + '。玩家：' + (playerSide === 'concord' ? '黑棱帝国' : '高萌联合体') + '；对手：AI。');
    if (root.SGO) {
      try {
        st.orbit = root.SGO.createBattle({ seed: (st.seed ^ 0x9e3779b9) >>> 0 || 1 });
        log(st, '轨道层：北境上空大舰队战已展开，与地面同回合并行。', { type: 'orbit' });
      } catch (e) {
        st.orbit = null;
        log(st, '轨道层未启动：' + (e && e.message || e), { type: 'error' });
      }
    }
    return st;
  }
  function resetRound(st) {
    st.orbitBombardUsed = { concord: 0, apex: 0 };
    st.formations.forEach(function (f) {
      if (!f.alive) return;
      f.acted = false; f.movedThisRound = false; f.foughtThisRound = false;
      f.withdraw = null;
      if (f.air && f.grounded) f.loiter = f.maxLoiter;
    });
  }
  // 从 f.region 出发的陆地可达格；不含水、含敌方占格为终点的路，但不在敌方占格中转。
  function groundReachable(st, f) {
    var idx = regionIndex(), adj = idx.adj, mp = MP[f.kind] || 2;
    var dist = {}, prev = {}, out = {};
    var start = f.region;
    if (!idx.byId[start] || idx.byId[start].terrain === 'water' || f.inBattle) return out;
    dist[start] = 0;
    var open = [start];
    while (open.length) {
      open.sort(function (a, b) { return dist[a] - dist[b]; });
      var cur = open.shift();
      if (dist[cur] > mp) continue;
      var curGround = aliveGroundAt(st, cur);
      var curEnemy = curGround.some(function (g) { return g.side !== f.side; }) || aliveAirAt(st, cur).some(function (a) { return a.side !== f.side && a.kind === 'angel'; });
      adj[cur].forEach(function (e) {
        var to = e.to, tr = idx.byId[to];
        if (!tr || tr.terrain === 'water') return;
        if (e.type === 'water') return;
        var cost = edgeCost(f.kind, e.type, tr.terrain);
        if (!isFinite(cost)) return;
        // 不能穿过正在交战的区域；终点也不能是正在交战的区域（地面不能加入已开打战场）
        if (battleAt(st, to)) return;
        var enemyThere = aliveGroundAt(st, to).some(function (g) { return g.side !== f.side; });
        var isDest = (to === f.region);
        // 敌方占格只允许作为终点，不能作为中转（在松弛前先判断：若 to 是敌方，只记录到 out，不继续扩展）
        var nd = dist[cur] + cost;
        if (nd > mp + 1e-9) return;
        if (!(to in dist) || nd < dist[to] - 1e-9) {
          dist[to] = nd; prev[to] = cur;
          if (!enemyThere || to === start) {
            if (open.indexOf(to) < 0) open.push(to);
          } else {
            // 终点可打，但不作为中转
            if (open.indexOf(to) < 0) open.push(to);
          }
        }
      });
    }
    // 还原路径；敌方终点的路径允许，但若路径中段含敌方，则拒绝（只保留纯敌方终点的路径）
    Object.keys(dist).forEach(function (to) {
      if (to === start) return;
      var path = [], cur = to;
      while (cur && cur !== start) { path.unshift(cur); cur = prev[cur]; }
      if (cur !== start) return;
      // 检查中段（不含终点）是否有敌方地面
      var ok = true;
      for (var i = 0; i < path.length - 1; i++) {
        if (aliveGroundAt(st, path[i]).some(function (g) { return g.side !== f.side; })) { ok = false; break; }
      }
      if (!ok) return;
      out[to] = { path: path, cost: dist[to] };
    });
    return out;
  }
  function airReachable(st, f) {
    var out = {};
    Object.keys(st.regions).forEach(function (id) { if (id !== f.region) out[id] = { path: [id], cost: 0 }; });
    return out;
  }
  function waterAdj(st, regionId) {
    var idx = regionIndex(), out = [];
    (idx.adj[regionId] || []).forEach(function (e) {
      var tr = idx.byId[e.to];
      if (tr && tr.terrain === 'water') out.push(e.to);
    });
    return out;
  }
  function landAdjToWater(st, waterId) {
    var idx = regionIndex(), out = [];
    (idx.adj[waterId] || []).forEach(function (e) {
      var tr = idx.byId[e.to];
      if (tr && tr.terrain !== 'water') out.push(e.to);
    });
    return out;
  }
  function reachable(st, fid) {
    var f = formationById(st, fid);
    if (!f || !f.alive || f.acted) return {};
    if (f.inBattle && !f.air) return {};
    if (f.air) return airReachable(st, f);
    if (f.mode === 'embarked') {
      var out = {};
      var idx = regionIndex();
      // 水域上移动（相邻水域，经水路线）
      (idx.adj[f.region] || []).forEach(function (e) {
        var tr = idx.byId[e.to];
        if (tr && tr.terrain === 'water' && e.type === 'water') out[e.to] = { path: [e.to], cost: 0, unload: false };
      });
      landAdjToWater(st, f.region).forEach(function (to) {
        if (battleAt(st, to)) return;
        out[to] = { path: [to], cost: 0, unload: true };
      });
      return out;
    }
    var g = groundReachable(st, f), o = {};
    Object.keys(g).forEach(function (to) { o[to] = { path: g[to].path, cost: g[to].cost, unload: false }; });
    return o;
  }
  function canMoveTo(st, fid, destId) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.acted) return { ok: false, error: '这支部队本回合已经行动过' };
    if (f.inBattle && !f.air) return { ok: false, error: '这支部队正在交战，地面部队不能撤离战场' };
    if (f.inBattle && f.kind === 'angel') return { ok: false, error: '天使之羽正在交战，必须坚持钉住敌人，不能主动撤离战场' };
    var r = reachable(st, fid);
    if (!r[destId]) return { ok: false, error: '无法抵达该区域' };
    return { ok: true, f: f, move: r[destId] };
  }
  function move(st, fid, destId) {
    var chk = canMoveTo(st, fid, destId);
    if (!chk.ok) return chk;
    var f = chk.f, from = f.region;
    if (f.air) {
      // 离开正在进行的战斗：收走它的战术单位（幸存者回编制）
      if (f.inBattle) removeAirFromBattle(st, f);
      f.region = destId;
      f.acted = true; f.movedThisRound = true;
      var hasBattle = !!battleAt(st, destId);
      var enemyGround = enemyGroundAt(st, destId, f.side).length > 0;
      if (f.kind === 'angel') {
        f.grounded = false;
      } else if (!hasBattle && !enemyGround && friendlyAirfield(st, destId, f.side)) {
        f.grounded = true; f.loiter = f.maxLoiter;
      } else {
        f.grounded = false;
      }
      log(st, f.name + ' 飞抵 ' + st.regions[destId].name + (f.grounded ? '，降落' : ''), { type: 'move', side: f.side });
      return { ok: true, regionId: destId };
    }
    if (f.mode === 'embarked') {
      var r = reachable(st, fid)[destId];
      if (!r) return { ok: false, error: '无法抵达' };
      if (r.unload) {
        var previousLand = f.lastLand;
        f.mode = 'land';
        f.region = destId;
        f.lastLand = destId;
        f.fromRegion = previousLand || destId;
        f.acted = true; f.movedThisRound = true;
        log(st, f.name + ' 在 ' + st.regions[destId].name + ' 卸船；本回合不能再行动', { type: 'move', side: f.side });
      } else {
        f.region = destId;
        f.acted = true; f.movedThisRound = true;
        log(st, f.name + ' 乘两栖运兵船移动到 ' + st.regions[destId].name, { type: 'move', side: f.side });
      }
      return { ok: true, regionId: destId };
    }
    var mv = chk.move;
    f.fromRegion = from;
    f.lastLand = destId;
    f.region = destId;
    f.acted = true; f.movedThisRound = true;
    log(st, f.name + ' 从 ' + st.regions[from].name + ' 移动至 ' + st.regions[destId].name + '（消耗 ' + mv.cost + '）', { type: 'move', side: f.side });
    return { ok: true, regionId: destId };
  }
  function embark(st, fid, waterId) {
    var f = formationById(st, fid);
    if (!f || !f.alive || f.air || f.acted || f.inBattle || f.mode !== 'land') return { ok: false, error: '这支部队不能登船' };
    if (f.dest) cancelOrder(st, f.id);
    var ws = waterAdj(st, f.region);
    if (!ws.length) return { ok: false, error: '这里不邻水' };
    var wid = waterId && ws.indexOf(waterId) >= 0 ? waterId : ws[0];
    f.mode = 'embarked';
    f.lastLand = f.region;
    f.fromRegion = f.region;
    f.region = wid;
    f.acted = true; f.movedThisRound = true;
    log(st, f.name + ' 在 ' + st.regions[f.lastLand].name + ' 登上两栖运兵船，进入 ' + st.regions[wid].name + '（下回合可走水路/卸船）', { type: 'move', side: f.side });
    return { ok: true, regionId: wid };
  }
  function friendlyAirfields(st, side) {
    var out = [];
    Object.keys(st.regions).forEach(function (id) { if (friendlyAirfield(st, id, side)) out.push(id); });
    return out;
  }
  function nearestAirfield(st, f) {
    var afs = friendlyAirfields(st, f.side), idx = regionIndex();
    if (!afs.length) return null;
    afs.sort(function (a, b) {
      var da = idx.byId[a], db = idx.byId[b], ra = idx.byId[f.region];
      if (!ra) return 0;
      var ha = Math.abs(da.x - ra.x) + Math.abs(da.y - ra.y), hb = Math.abs(db.x - ra.x) + Math.abs(db.y - ra.y);
      return ha - hb;
    });
    return afs[0];
  }
  function regionHasEnemy(st, rid, side) {
    return aliveGroundAt(st, rid).some(function (g) { return g.side !== side; }) || aliveAirAt(st, rid).some(function (g) { return g.side !== side; });
  }
  // 战斗结束时，败方空军撤往最近己方机场（不能留在敌军头顶）；没有机场就坠毁；天使之羽可退往最近的己方/中立陆地。
  function retreatAirFromBattle(st, f, curRegion) {
    var idx = regionIndex(), ra = idx.byId[curRegion];
    var best = null, bestD = Infinity;
    friendlyAirfields(st, f.side).forEach(function (id) {
      if (id === curRegion) return;
      var rr = idx.byId[id]; if (!rr || !ra) return;
      var d = Math.abs(rr.x - ra.x) + Math.abs(rr.y - ra.y);
      if (d < bestD) { bestD = d; best = id; }
    });
    if (best) {
      f.region = best; f.grounded = true; f.loiter = f.maxLoiter;
      log(st, f.name + ' 从 ' + st.regions[curRegion].name + ' 撤往 ' + st.regions[best].name, { type: 'battle', side: f.side });
      return true;
    }
    if (f.kind === 'angel') {
      var b2 = null, bd2 = Infinity;
      Object.keys(st.regions).forEach(function (id) {
        if (id === curRegion) return;
        if (st.owner[id] === (f.side === 'concord' ? 'apex' : 'concord')) return;
        var rr = idx.byId[id]; if (!rr || !ra) return;
        var d = Math.abs(rr.x - ra.x) + Math.abs(rr.y - ra.y);
        if (d < bd2) { bd2 = d; b2 = id; }
      });
      if (b2) {
        f.region = b2; f.grounded = false; f.loiter = 0;
        log(st, f.name + ' 从 ' + st.regions[curRegion].name + ' 撤往 ' + st.regions[b2].name, { type: 'battle', side: f.side });
        return true;
      }
      log(st, f.name + ' 战败后无处可退，留在 ' + st.regions[curRegion].name, { type: 'battle', side: f.side });
      return false;
    }
    f.alive = false; f.units = []; f.roster = {}; f.inBattle = null; f.grounded = false;
    log(st, f.name + ' 战败后没有可用机场，坠毁', { type: 'battle', side: f.side });
    return false;
  }
  function removeAirFromBattle(st, f) {
    if (!f.inBattle) return;
    var b = st.battles.filter(function (x) { return x.id === f.inBattle; })[0];
    if (b) {
      var su = null;
      if (SGB.survivorUnits) su = (SGB.survivorUnits(b) || {})[f.id];
      var surv = SGB.removeFormation(b, f.id);
      if (su && su.length) {
        f.units = su;
        if (SGB.syncRosterFromUnits) SGB.syncRosterFromUnits(f); else f.roster = surv || {};
      } else {
        f.roster = surv || {};
        f.units = [];
      }
      if (!f.roster || !Object.keys(f.roster).length) { f.alive = false; f.units = []; log(st, f.name + ' 在战斗中损失', { type: 'battle', side: f.side }); }
    }
    f.inBattle = null;
    f.foughtThisRound = true;
  }
  function resetAirForRound(st) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air) return;
      if (f.grounded) f.loiter = f.maxLoiter;
    });
  }
  function aiBomberTarget(st, f) {
    var byReg = {};
    st.formations.forEach(function (g) {
      if (!g.alive || g.side === f.side || g.air) return;
      // v3.2：轰炸机也可以攻击正在进行中的战斗，所以不再排除战斗区域。
      var reg = st.regions[g.region]; if (!reg || reg.terrain === 'water') return;
      var e = byReg[g.region] || (byReg[g.region] = { reg: reg, n: 0, units: 0 });
      e.n++; e.units += (Array.isArray(g.units) ? g.units.length : 0);
    });
    var best = null, bestScore = -1e9;
    var enemyAngels = st.formations.filter(function (g) { return g.alive && g.air && g.kind === 'angel' && g.side !== f.side; });
    var enemyFighters = st.formations.filter(function (g) { return g.alive && g.air && g.kind === 'fighter' && g.side !== f.side; });
    Object.keys(byReg).forEach(function (rid) {
      if (rid === f.region) return;
      var p = airPathPlan(st, f, rid); if (!p) return;
      var e = byReg[rid];
      var sc = (e.reg.vp || 0) * 2.2 + (e.reg.airfield ? 1.0 : 0) + (e.reg.port ? 0.4 : 0) + Math.min(5, e.n) * 0.9 + Math.min(10, e.units) * 0.08 - p.cost * 0.03;
      // AI 只知道敌方天使/战斗机当前所在格（不知道玩家刚下的指令）：
      // 航路经过天使所在格就重罚；经过敌方战斗机所在格也重罚（战斗机可在航路拦截，见 resolveMovement）。
      var danger = false;
      enemyAngels.forEach(function (a) { if (p.path.indexOf(a.region) >= 0) danger = true; });
      enemyFighters.forEach(function (a) { if (a.region !== rid && p.path.indexOf(a.region) >= 0) danger = true; });
      if (danger) sc -= 100;
      // 目标格有敌方战斗机/天使也危险（投弹时会被拦截）；轻度扣分。
      var airThreat = st.formations.filter(function (g) { return g.alive && g.air && g.side !== f.side && g.region === rid; }).length;
      sc -= airThreat * 4;
      if (sc > bestScore) { bestScore = sc; best = rid; }
    });
    return best;
  }
  function aiBomberActions(st, side) {
    if (!root.SGBomber) return;
    var bombers = st.formations.filter(function (f) { return f.alive && f.side === side && f.kind === 'bomber' && !f.acted; });
    bombers.forEach(function (f) {
      if (f.inBattle) return;
      try {
        var res = root.SGBomber.aiStrike ? root.SGBomber.aiStrike(st, f.id) : null;
        if (res && res.ok) return;
      } catch (e) {
        log(st, 'AI 轰炸机结算异常：' + (e && e.message || e), { type: 'error', side: side });
      }
      if (f.acted) return;
      if (!f.dest) {
        var tgt = aiBomberTarget(st, f);
        if (tgt) planOrder(st, f.id, tgt);
      }
    });
  }
  function aiPlanSide(st, side) {
    // 轰炸机：到位先考虑投弹（已到位就炸；没到位就规划目标）。再给没有行军指令的部队下指令。
    aiBomberActions(st, side);
    st.formations.slice().forEach(function (f) {
      if (!f.alive || f.side !== side || f.acted) return;
      if (f.dest) return;           // 已有行军目标：自动继续，不重新下指令
      if (f.inBattle) return;       // 正在交战：不能下移动指令
      if (f.kind === 'bomber') return;
      if (f.air) aiAirMove(st, f);
      else aiGroundMove(st, f);
    });
  }
  function aiTurn(st) { aiPlanSide(st, st.aiSide); }
  function aiAirMove(st, f) {
    // 空军沿最短空中路线一回合飞抵任意区域；有战斗就飞往战斗区，滞空见底则返航。
    if (!f || f.inBattle || f.kind === 'bomber') return;
    var battles = st.battles;
    if (battles.length) {
      var b = battles[0];
      if (f.kind === 'angel' || f.loiter > 1 || f.grounded) {
        planOrder(st, f.id, b.regionId);
        return;
      }
    }
    if (!f.grounded && f.loiter <= 1) {
      var af2 = nearestAirfield(st, f);
      if (af2 && af2 !== f.region) planOrder(st, f.id, af2);
    }
  }
  function railKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function railStation(st, regionId) { return (DATA.railStations || []).indexOf(regionId) >= 0; }
  function railAdjacent(st, regionId, status) {
    var out = [];
    (DATA.railEdges || []).forEach(function (e) {
      if (e.a !== regionId && e.b !== regionId) return;
      var k = railKey(e.a, e.b);
      var s = st.railStatus[k] || 'intact';
      if (status && s !== status) return;
      out.push({ key: k, a: e.a, b: e.b, status: s });
    });
    return out;
  }
  function trainReachable(st, f) {
    var out = {};
    if (typeof f === 'string') f = formationById(st, f);
    if (!f || f.air || f.side !== 'concord' || f.mode !== 'land' || f.inBattle || f.acted) return out;
    if (!railStation(st, f.region)) return out;
    var adj = {};
    (DATA.railEdges || []).forEach(function (e) {
      if ((st.railStatus[railKey(e.a, e.b)] || 'intact') !== 'intact') return;
      (adj[e.a] = adj[e.a] || []).push(e.b);
      (adj[e.b] = adj[e.b] || []).push(e.a);
    });
    var seen = {}, open = [f.region]; seen[f.region] = true;
    while (open.length) {
      var cur = open.shift();
      (adj[cur] || []).forEach(function (n) {
        if (seen[n]) return;
        seen[n] = true; open.push(n);
      });
    }
    Object.keys(seen).forEach(function (rid) {
      if (rid === f.region || !railStation(st, rid)) return;
      if (battleAt(st, rid)) return;
      out[rid] = { path: [rid], cost: 0, train: true };
    });
    return out;
  }
  function trainMove(st, fid, destId) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.acted) return { ok: false, error: '这支部队本回合已经行动过' };
    if (f.inBattle) return { ok: false, error: '正在交战，不能乘火车' };
    var r = trainReachable(st, f);
    if (!r[destId]) return { ok: false, error: '铁路不通或不在此站' };
    var from = f.region;
    f.fromRegion = from; f.lastLand = destId; f.region = destId; f.acted = true; f.movedThisRound = true;
    log(st, f.name + ' 从 ' + st.regions[from].name + ' 乘火车沿铁路线机动至 ' + st.regions[destId].name, { type: 'move', side: f.side, rail: true });
    return { ok: true, regionId: destId };
  }
  // ===================== v3：隐藏行军指令 / 多回合行军 / 同时结算 =====================
  // 双方都只下“终点”指令（可点全图任意区域）；等双方行动完，部队按各自速度沿最短路同时走，
  // 在本回合走到的路段上相遇（同格）、或停在同一格、或撞上已开打的战斗，就在那一格停下开打。
  // 空军仍是一回合飞抵任意区域（沿最短空中路线）；轰炸机不进入战斗，天使与轰炸机路径相遇时只掉一架。
  function pathFromPrev(prev, start, dest) {
    if (dest === start) return [start];
    var p = [dest], cur = dest, guard = 0;
    while (cur !== start) {
      cur = prev[cur];
      if (cur == null || guard++ > 400) return null;
      p.unshift(cur);
    }
    return p;
  }
  function groundDijkstra(st, f) {
    var idx = regionIndex(), adj = idx.adj, start = f.region, regs = idx.byId;
    var dist = {}, prev = {};
    if (!regs[start] || regs[start].terrain === 'water') return { dist: dist, prev: prev };
    dist[start] = 0;
    var open = [start];
    while (open.length) {
      open.sort(function (a, b) { return dist[a] - dist[b]; });
      var cur = open.shift();
      (adj[cur] || []).forEach(function (e) {
        var to = e.to, tr = regs[to];
        if (!tr || tr.terrain === 'water' || e.type === 'water') return;
        var c = edgeCost(f.kind, e.type, tr.terrain);
        if (!isFinite(c)) return;
        var nd = dist[cur] + c;
        if (!(to in dist) || nd < dist[to] - 1e-9) {
          dist[to] = nd; prev[to] = cur;
          if (open.indexOf(to) < 0) open.push(to);
        }
      });
    }
    return { dist: dist, prev: prev };
  }
  function edgeTypeBetween(a, b) {
    var es = regionIndex().adj[a] || [];
    for (var i = 0; i < es.length; i++) if (es[i].to === b) return es[i].type || 'plain';
    return 'plain';
  }
  function groundPathPlan(st, f, destId) {
    if (!st.regions[destId] || st.regions[destId].terrain === 'water') return null;
    var gd = groundDijkstra(st, f);
    if (!(destId in gd.dist)) return null;
    var path = pathFromPrev(gd.prev, f.region, destId);
    if (!path) return null;
    return { path: path, cost: gd.dist[destId] };
  }
  function airPathPlan(st, f, destId) {
    var idx = regionIndex(), start = f.region;
    if (!idx.byId[start] || !idx.byId[destId]) return null;
    if (start === destId) return { path: [start], cost: 0 };
    var prev = {}, seen = {}, open = [start];
    seen[start] = 1;
    while (open.length) {
      var cur = open.shift();
      if (cur === destId) break;
      (idx.adj[cur] || []).forEach(function (e) {
        var to = e.to;
        if (seen[to]) return;
        seen[to] = 1; prev[to] = cur; open.push(to);
      });
    }
    if (!seen[destId]) return null;
    var path = pathFromPrev(prev, start, destId);
    if (!path) return null;
    return { path: path, cost: path.length - 1 };
  }
  function railPathPlan(st, f, destId) {
    if (!f || f.air || f.side !== 'concord' || f.mode !== 'land') return null;
    if (!railStation(st, f.region) || !railStation(st, destId)) return null;
    if (f.region === destId) return { path: [f.region], cost: 0 };
    var adj = {};
    (DATA.railEdges || []).forEach(function (e) {
      if ((st.railStatus[railKey(e.a, e.b)] || 'intact') !== 'intact') return;
      (adj[e.a] = adj[e.a] || []).push(e.b);
      (adj[e.b] = adj[e.b] || []).push(e.a);
    });
    var prev = {}, seen = {}, open = [f.region];
    seen[f.region] = 1;
    while (open.length) {
      var cur = open.shift();
      if (cur === destId) break;
      (adj[cur] || []).forEach(function (n) {
        if (seen[n]) return;
        seen[n] = 1; prev[n] = cur; open.push(n);
      });
    }
    if (!seen[destId]) return null;
    var path = pathFromPrev(prev, f.region, destId);
    if (!path) return null;
    return { path: path, cost: path.length - 1 };
  }
  function cancelOrder(st, fid) {
    var f = formationById(st, fid);
    if (!f) return;
    f.dest = null; f.orderMode = null; f.orderPath = null; f.orderCost = 0;
  }
  // 下达/改写行军指令：返回 {ok, path, cost, mode}；不会立即改位置，等双方行动完同时结算。
  function planOrder(st, fid, destId, opts) {
    opts = opts || {};
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.acted) return { ok: false, error: '这支部队本回合已经行动过' };
    if (f.inBattle && (!f.air || f.kind === 'bomber')) return { ok: false, error: '这支部队正在交战，不能下达移动指令' };
    if (f.inBattle && f.kind === 'angel') return { ok: false, error: '天使之羽正在交战，必须坚持钉住敌人，不能主动撤离战场' };
    if (!st.regions[destId]) return { ok: false, error: '目标区域不存在' };
    if (destId === f.region) { cancelOrder(st, fid); return { ok: true, cancel: true, regionId: destId }; }
    var mode = opts.mode || 'move';
    if (mode === 'train') {
      var tp = railPathPlan(st, f, destId);
      if (!tp) return { ok: false, error: '铁路不通或不在此站' };
      f.dest = destId; f.orderMode = 'train'; f.orderPath = tp.path; f.orderCost = tp.cost;
      return { ok: true, regionId: destId, mode: 'train', path: tp.path, cost: tp.cost };
    }
    if (f.mode === 'embarked') {
      var rr = reachable(st, f.id)[destId];
      if (!rr) return { ok: false, error: '两栖部队只能移动到相邻水域/岸边' };
      f.dest = destId; f.orderMode = 'embark'; f.orderPath = [f.region, destId]; f.orderCost = 1;
      return { ok: true, regionId: destId, mode: 'embark', path: [f.region, destId], cost: 1 };
    }
    var plan = f.air ? airPathPlan(st, f, destId) : groundPathPlan(st, f, destId);
    if (!plan) return { ok: false, error: '无法抵达该区域' };
    f.dest = destId; f.orderMode = 'move'; f.orderPath = plan.path; f.orderCost = plan.cost;
    return { ok: true, regionId: destId, mode: 'move', path: plan.path, cost: plan.cost };
  }
  // v3.9 陆军撤出战斗：本回合不能再行动；敌方再行动一回合后，沿来路退到战场相邻一格。
  function withdrawAdjacentRegions(st, f) {
    var b = f.inBattle ? (st.battles || []).filter(function (x) { return x.id === f.inBattle; })[0] : null;
    var from = b ? b.regionId : f.region;
    var idx = regionIndex();
    if (!idx.byId[from]) return null;
    var adj = (idx.adj[from] || []).map(function (e) { return e.to; }).filter(function (rid) {
      var tr = idx.byId[rid]; return tr && tr.terrain !== 'water';
    });
    return { from: from, adj: adj };
  }
  function safeWithdrawRegion(st, f, rid) {
    return !battleAt(st, rid) && enemyGroundAt(st, rid, f.side).length === 0;
  }
  function chooseWithdrawRegion(st, f) {
    var info = withdrawAdjacentRegions(st, f);
    if (!info || !info.adj.length) return null;
    var route = [];
    if (f.fromRegion && info.adj.indexOf(f.fromRegion) >= 0) route.push(f.fromRegion);
    if (f.lastLand && info.adj.indexOf(f.lastLand) >= 0 && route.indexOf(f.lastLand) < 0) route.push(f.lastLand);
    var safeRoute = route.filter(function (rid) { return safeWithdrawRegion(st, f, rid); });
    if (safeRoute.length) return safeRoute[0];
    var safeAll = info.adj.filter(function (rid) { return safeWithdrawRegion(st, f, rid); });
    if (safeAll.length) return safeAll[0];
    if (route.length) return route[0];           // 来路就是唯一相邻格时仍然沿来路退
    return info.adj[0] || null;
  }
  function withdrawTarget(st, fid) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在或已损失' };
    if (f.air || f.kind === 'bomber') return { ok: false, error: '只有陆军可以撤出战斗' };
    if (!f.inBattle) return { ok: false, error: '这支部队不在战斗中' };
    if (f.withdraw) return { ok: false, error: '已经下令撤出战斗' };
    if (f.acted) return { ok: false, error: '本回合已经行动过，不能再下令撤出' };
    var b = (st.battles || []).filter(function (x) { return x.id === f.inBattle; })[0];
    if (!b) return { ok: false, error: '找不到正在进行的战斗' };
    var pin = battleAngelPinInfo(st, b);
    var enemySide = f.side === 'concord' ? 'apex' : 'concord';
    if (pin.sides[enemySide]) return { ok: false, error: '敌方天使之羽正在钉住战场，陆军无法撤出' };
    var to = chooseWithdrawRegion(st, f);
    if (!to) return { ok: false, error: '战场周围没有可退的相邻陆地' };
    return { ok: true, to: to, toName: st.regions[to].name, battleRegion: b.regionId, battleName: st.regions[b.regionId].name };
  }
  function orderWithdraw(st, fid) {
    var wt = withdrawTarget(st, fid);
    if (!wt.ok) return wt;
    var f = formationById(st, fid);
    cancelOrder(st, fid);
    f.withdraw = { to: wt.to, from: wt.battleRegion, round: st.round };
    f.acted = true;
    f.foughtThisRound = true;
    log(st, f.name + ' 下令撤出 ' + wt.battleName + '：敌方再行动一回合后沿来路退至 ' + wt.toName + '；本回合不能再行动', { type: 'battle', side: f.side, regionId: wt.battleRegion });
    return { ok: true, to: wt.to, toName: wt.toName, battleRegion: wt.battleRegion, battleName: wt.battleName };
  }
  function withdrawDestinationAtExecution(st, f, w) {
    var info = withdrawAdjacentRegions(st, f);
    if (!info || !info.adj.length) {
      // 战斗已结束、f 已被移到其它位置：仍按记录的战场相邻格退
      var idx = regionIndex();
      var adj = (idx.adj[w.from] || []).map(function (e) { return e.to; }).filter(function (rid) { var tr = idx.byId[rid]; return tr && tr.terrain !== 'water'; });
      if (!adj.length) return null;
      if (w.to && adj.indexOf(w.to) >= 0 && safeWithdrawRegion(st, f, w.to)) return w.to;
      var safe = adj.filter(function (rid) { return safeWithdrawRegion(st, f, rid); });
      return safe[0] || (w.to && adj.indexOf(w.to) >= 0 ? w.to : adj[0]);
    }
    if (w.to && info.adj.indexOf(w.to) >= 0 && safeWithdrawRegion(st, f, w.to)) return w.to;
    // 来路仍安全优先；否则再找安全相邻格
    var route = [];
    if (f.fromRegion && info.adj.indexOf(f.fromRegion) >= 0) route.push(f.fromRegion);
    if (f.lastLand && info.adj.indexOf(f.lastLand) >= 0 && route.indexOf(f.lastLand) < 0) route.push(f.lastLand);
    var safeRoute = route.filter(function (rid) { return safeWithdrawRegion(st, f, rid); });
    if (safeRoute.length) return safeRoute[0];
    var safe = info.adj.filter(function (rid) { return safeWithdrawRegion(st, f, rid); });
    if (safe.length) return safe[0];
    if (w.to && info.adj.indexOf(w.to) >= 0) return w.to;
    return info.adj[0] || null;
  }
  function processWithdrawals(st) {
    st.formations.forEach(function (f) {
      if (!f || !f.withdraw) return;
      var w = f.withdraw;
      if (!f.alive) { f.withdraw = null; return; }
      var to = withdrawDestinationAtExecution(st, f, w);
      f.withdraw = null;
      if (!to) { log(st, f.name + ' 撤出战斗失败：没有可退的相邻陆地', { type: 'battle', side: f.side }); return; }
      var from = w.from;
      if (f.inBattle) {
        var b = (st.battles || []).filter(function (x) { return x.id === f.inBattle; })[0];
        if (b) {
          var su = (SGB && SGB.survivorUnits) ? SGB.survivorUnits(b) : null;
          var recs = (su && su[f.id]) ? su[f.id].slice() : [];
          if (SGB && SGB.removeFormation) SGB.removeFormation(b, f.id);
          var fi = (b.formations || []).indexOf(f.id);
          if (fi >= 0) b.formations.splice(fi, 1);
          f.inBattle = null;
          if (recs.length) {
            f.units = recs; f.alive = true;
            if (SGB.syncRosterFromUnits) SGB.syncRosterFromUnits(f); else f.roster = {};
          } else { f.units = []; f.roster = {}; f.alive = false; }
          if (f.alive) {
            var gs = groundStats(b);
            var ends = gs.all.concord === 0 || gs.all.apex === 0 || b.rounds >= b.maxRounds;
            if (ends) finishBattle(st, b);
          }
        } else f.inBattle = null;
      }
      if (!f.alive) { log(st, f.name + ' 在撤出战斗时损失', { type: 'battle', side: f.side }); return; }
      f.region = to; f.fromRegion = from; f.lastLand = to; f.mode = 'land';
      f.acted = true; f.foughtThisRound = true;
      f.dest = null; f.orderMode = null; f.orderPath = null; f.orderCost = 0;
      log(st, f.name + ' 撤出 ' + st.regions[from].name + ' 的战斗，沿来路退至 ' + st.regions[to].name + '；本回合不能再行动', { type: 'battle', side: f.side });
    });
  }
  function orderPlanFor(st, f) {
    if (!f || !f.dest) return null;
    var mode = f.orderMode || 'move';
    if (mode === 'embark') return { mode: 'embark', path: [f.region, f.dest], cost: 1, speed: 1 };
    if (mode === 'train') {
      var tp = railPathPlan(st, f, f.dest);
      if (!tp) return null;
      return { mode: 'train', path: tp.path, cost: tp.cost, speed: tp.cost || 1 };
    }
    if (f.air) {
      var ap = airPathPlan(st, f, f.dest);
      if (!ap) return null;
      return { mode: 'air', path: ap.path, cost: ap.cost, speed: ap.cost || 1 };
    }
    var gp = groundPathPlan(st, f, f.dest);
    if (!gp) return null;
    return { mode: 'ground', path: gp.path, cost: gp.cost, speed: MP[f.kind] || 2 };
  }
  function orderCum(st, f, plan) {
    var cum = [0], i;
    if (plan.mode === 'ground') {
      for (i = 1; i < plan.path.length; i++) {
        var a = plan.path[i - 1], b = plan.path[i];
        var tr = st.regions[b];
        var c = tr ? edgeCost(f.kind, edgeTypeBetween(a, b), tr.terrain) : 1;
        if (!isFinite(c)) c = 1;
        cum.push(cum[i - 1] + c);
      }
    } else {
      for (i = 1; i < plan.path.length; i++) cum.push(i);
    }
    return cum;
  }
  function pathPos(path, cum, t) {
    var i = 0;
    for (var k = 1; k < path.length; k++) { if (cum[k] <= t + 1e-9) i = k; else break; }
    return path[i];
  }
  function airRouteForEncounter(st, f) {
    if (!f || !f.alive || !f.air) return [];
    if (f.inBattle || !f.dest) return [f.region];
    var p = airPathPlan(st, f, f.dest);
    return p ? p.path : [f.region];
  }
  // 天使与轰炸机航路相遇：不战斗，天使不受影响，轰炸机直接少一架（继续向目标前进）。
  function bomberLoseOneLocal(st, f, by) {
    if (!f || !f.alive || f.kind !== 'bomber') return 0;
    if (!Array.isArray(f.units)) { if (SGB && SGB.ensureFormationUnits) SGB.ensureFormationUnits(f); else f.units = []; }
    if (!f.units.length) { f.alive = false; f.dest = null; f.orderMode = null; f.orderPath = null; return 0; }
    f.units.pop();
    if (SGB && SGB.syncRosterFromUnits) SGB.syncRosterFromUnits(f); else f.roster = {};
    var left = f.units.length;
    if (!left) { f.alive = false; f.units = []; f.roster = {}; f.dest = null; f.orderMode = null; f.orderPath = null; f.orderCost = 0; }
    f.foughtThisRound = true;
    log(st, f.name + ' 在航路上遭遇' + (by || '天使之羽') + '，损失 1 架（剩余 ' + left + ' 架）；' + (by || '天使之羽') + ' 不受影响，' + (left ? '轰炸机继续前进。' : '轰炸机编队全灭。'), { type: 'bomb', side: f.side });
    return left;
  }
  function resolveMovement(st) {
    if (!st) return;
    // 0) 已在战术战场中的空军若下达了飞离指令：先收走它在旧战场的战术单位（幸存者回编制）
    var leavingAir = {};
    var moveAnim = [];
    st.formations.forEach(function (f) {
      if (f.alive && f.air && f.kind !== 'bomber' && f.inBattle && f.dest) { removeAirFromBattle(st, f); leavingAir[f.id] = true; }
    });
    // 1) 航路拦截：天使/战斗机 vs 轰炸机 → 不战斗、拦截方不受影响、轰炸机少一架继续
    //    天使：整条航路（含目标格）相交即拦截；战斗机：航路相交即拦截，但目标格留给“投弹后同格拦截”，避免同一架战斗机重复出手。
    var bombers = st.formations.filter(function (f) { return f.alive && f.kind === 'bomber'; });
    var angels = st.formations.filter(function (f) { return f.alive && f.air && f.kind === 'angel'; });
    var fighters = st.formations.filter(function (f) { return f.alive && f.air && f.kind === 'fighter'; });
    bombers.forEach(function (b) {
      if (!b.alive) return;
      var bp = airRouteForEncounter(st, b);
      var targetRegion = bp[bp.length - 1];
      angels.forEach(function (a) {
        if (!b.alive || a.side === b.side) return;
        var ap = airRouteForEncounter(st, a);
        if (ap.some(function (rid) { return bp.indexOf(rid) >= 0; })) bomberLoseOneLocal(st, b, a.name);
      });
      fighters.forEach(function (fi) {
        if (!b.alive || fi.side === b.side) return;
        var fp = airRouteForEncounter(st, fi);
        if (fp.some(function (rid) { return rid !== targetRegion && bp.indexOf(rid) >= 0; })) bomberLoseOneLocal(st, b, fi.name);
      });
    });
    // 2) 规划本回合路线（所有人都从当前格同时起步）
    var existingBattle = {};
    st.battles.forEach(function (b) { existingBattle[b.regionId] = b; });
    var records = [], maxT = 0, embarkOrders = [];
    st.formations.forEach(function (f) {
      if (!f.alive) return;
      var rec = { f: f, start: f.region, path: [f.region], cum: [0], speed: 0, moveT: 0, mode: null, dest: f.dest || null, inBattle: f.inBattle || null, isBomber: f.kind === 'bomber', leaving: !!leavingAir[f.id], stop: null, pos: f.region };
      if (rec.inBattle) { records.push(rec); return; }
      if (f.dest) {
        var plan = orderPlanFor(st, f);
        if (!plan) {
          cancelOrder(st, f.id);
          log(st, f.name + ' 的行军路线受阻，原地待命', { type: 'move', side: f.side });
          records.push(rec); return;
        }
        if (plan.mode === 'embark') { embarkOrders.push(f); records.push(rec); return; }
        rec.mode = plan.mode; rec.path = plan.path; rec.cum = orderCum(st, f, plan);
        rec.speed = plan.speed;
        rec.moveT = plan.mode === 'ground' ? Math.min(plan.speed, rec.cum[rec.cum.length - 1]) : rec.cum[rec.cum.length - 1];
        if (rec.moveT > maxT) maxT = rec.moveT;
      }
      records.push(rec);
    });
    // 3) 0.5 回合步长的同时移动；相遇/撞上战斗就停在该格
    var events = {}, step = 0.5;
    for (var t = 0; t <= maxT + 1e-9; t += step) {
      records.forEach(function (rec) {
        if (rec.stop) { rec.pos = rec.stop; return; }
        if (rec.inBattle) { rec.pos = rec.start; return; }
        rec.pos = pathPos(rec.path, rec.cum, Math.min(t, rec.moveT));
      });
      // 3a 进入已有战斗格 → 停在那里（之后加入战斗）
      records.forEach(function (rec) {
        if (rec.stop || rec.inBattle || rec.isBomber) return;
        if (rec.leaving && rec.pos === rec.start) return; // 刚从旧战场起飞离场：不把它当场按回原战斗
        if (existingBattle[rec.pos]) rec.stop = rec.pos;
      });
      // 3b 新相遇：非轰炸机，未停，同格双方都有 → 建立新战斗格；之后到场的单位也停/加入
      var groups = {};
      records.forEach(function (rec) {
        if (rec.stop || rec.inBattle || rec.isBomber) return;
        (groups[rec.pos] = groups[rec.pos] || []).push(rec);
      });
      Object.keys(groups).forEach(function (rid) {
        if (existingBattle[rid]) return;
        var list = groups[rid];
        if (events[rid]) { list.forEach(function (rec) { rec.stop = rid; }); return; }
        var hasC = list.some(function (rec) { return rec.f.side === 'concord'; });
        var hasA = list.some(function (rec) { return rec.f.side === 'apex'; });
        if (hasC && hasA) { events[rid] = true; list.forEach(function (rec) { rec.stop = rid; }); }
      });
    }
    // 4) 落位、清/保留指令、写日志
    records.forEach(function (rec) {
      var f = rec.f;
      var finalRid = rec.inBattle ? rec.start : (rec.stop || rec.pos);
      if (finalRid !== rec.start) {
        f.fromRegion = rec.start; f.region = finalRid; f.movedThisRound = true;
        if (f.air) f.grounded = false; // 起飞/转场后不再算停场（否则会被“机场被占”误伤，轰炸机也会一直挂 grounded）
        else f.lastLand = finalRid;
        // v3.3 地图移动动画：记录本回合实际经过的路径（起点→终点各格中心），供 UI 平移部队图标。
        var seg = [rec.start];
        if (rec.path && rec.path.length) {
          var fi = rec.path.lastIndexOf(finalRid);
          seg = fi >= 0 ? rec.path.slice(0, fi + 1) : [rec.start, finalRid];
        } else seg = [rec.start, finalRid];
        if (seg.length >= 2) moveAnim.push({ id: f.id, side: f.side, name: f.name, kind: f.kind, air: !!f.air, from: rec.start, to: finalRid, path: seg, mode: rec.mode || 'move' });
      }
      if (rec.stop) cancelOrder(st, f.id);
      else if (f.dest && finalRid === f.dest) cancelOrder(st, f.id);
      if (finalRid !== rec.start) {
        if (f.air) log(st, f.name + ' 飞抵 ' + st.regions[finalRid].name, { type: 'move', side: f.side });
        else if (rec.mode === 'train') log(st, f.name + ' 从 ' + st.regions[rec.start].name + ' 乘火车机动至 ' + st.regions[finalRid].name, { type: 'move', side: f.side, rail: true });
        else log(st, f.name + ' 从 ' + st.regions[rec.start].name + ' 行军至 ' + st.regions[finalRid].name + (f.dest ? '（继续向 ' + st.regions[f.dest].name + ' 行军）' : ''), { type: 'move', side: f.side });
      }
      if (f.dest && finalRid !== f.dest && !rec.stop) {
        var np = orderPlanFor(st, f);
        if (np) { f.orderPath = np.path; f.orderCost = np.cost; } else cancelOrder(st, f.id);
      }
    });
    // 4b 两栖订单（一步）在结算末尾执行
    embarkOrders.forEach(function (f) {
      if (!f.alive || !f.dest) return;
      var dest = f.dest, oldRegion = f.region;
      var r = move(st, f.id, dest);
      if (!r || !r.ok) { cancelOrder(st, f.id); log(st, f.name + ' 的两栖移动未能执行', { type: 'move', side: f.side }); }
      else if (f.region !== oldRegion) moveAnim.push({ id: f.id, side: f.side, name: f.name, kind: f.kind, air: false, from: oldRegion, to: f.region, path: [oldRegion, f.region], mode: 'embark' });
    });
    // 5) 加入已有战斗（地面从己方一侧入场；空军走 addAirFormation）
    st.battles.slice().forEach(function (b) {
      st.formations.forEach(function (f) {
        if (!f.alive || f.kind === 'bomber' || f.region !== b.regionId || f.inBattle) return;
        if (f.air) {
          var n = SGB.addAirFormation(b, f);
          f.inBattle = b.id; f.grounded = false; f.foughtThisRound = true;
          if (b.airFormations.indexOf(f.id) < 0) b.airFormations.push(f.id);
          log(st, f.name + ' 加入 ' + st.regions[b.regionId].name + ' 的战斗' + (n > 0 ? '' : '（未找到落点）'), { type: 'battle', side: f.side, regionId: b.regionId });
        } else {
          if (SGB.addGroundFormation) SGB.addGroundFormation(b, f);
          f.inBattle = b.id; f.foughtThisRound = true;
          log(st, f.name + ' 加入 ' + st.regions[b.regionId].name + ' 的战斗', { type: 'battle', side: f.side, regionId: b.regionId });
        }
      });
    });
    // 6) 本回合新相遇的区域自动建战斗
    createBattles(st);
    // 7) 给 UI 的行军动画数据（只包含本回合真正移动过的部队；移动结束后清空）
    st.moveAnim = moveAnim;
  }
  function sabotageRail(st, fid, key) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.side !== 'apex' || f.air || f.mode !== 'land' || f.inBattle || f.acted) return { ok: false, error: '这支部队不能破坏铁路' };
    if (f.dest) cancelOrder(st, f.id);
    var adj = railAdjacent(st, f.region);
    var e = adj.filter(function (x) { return x.key === key; })[0];
    if (!e) return { ok: false, error: '这里没有可破坏的铁路' };
    if ((st.railStatus[key] || 'intact') !== 'intact') return { ok: false, error: '这段铁路已经断了' };
    st.railStatus[key] = 'damaged';
    f.acted = true; f.movedThisRound = false;
    log(st, f.name + ' 破坏铁路：' + st.regions[e.a].name + '—' + st.regions[e.b].name, { type: 'rail', side: f.side });
    return { ok: true, edge: key };
  }
  function repairRail(st, fid, key) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.side !== 'concord' || !f.railEngineer || f.mode !== 'land' || f.inBattle || f.acted) return { ok: false, error: '只有帝国铁道工兵营能修复铁路' };
    if (f.dest) cancelOrder(st, f.id);
    var adj = railAdjacent(st, f.region);
    var e = adj.filter(function (x) { return x.key === key; })[0];
    if (!e) return { ok: false, error: '这里没有可修复的铁路' };
    if ((st.railStatus[key] || 'intact') === 'damaged') {
      st.railStatus[key] = 'intact';
      f.acted = true; f.movedThisRound = false;
      log(st, f.name + ' 修复铁路：' + st.regions[e.a].name + '—' + st.regions[e.b].name, { type: 'rail', side: f.side });
      return { ok: true, edge: key };
    }
    return { ok: false, error: '这段铁路没有损坏' };
  }
  function formationPower(f) {
    if (!f) return 0;
    var p = 0;
    if (Array.isArray(f.units) && f.units.length) {
      f.units.forEach(function (u) { if (u && (u.hp == null || u.hp > 0)) p += (u.hp || 0) + (u.shield || 0) * 0.5; });
      return p;
    }
    var c = (SGB && SGB.baseContent) ? SGB.baseContent() : BASE;
    Object.keys(f.roster || {}).forEach(function (tid) {
      var tpl = c.units && c.units[tid]; if (!tpl) return;
      p += (f.roster[tid] || 0) * ((tpl.hp || 6) + (tpl.shield || 0) * 0.5);
    });
    return p;
  }
  function groundPowerAt(st, rid, side) {
    var p = 0;
    aliveGroundAt(st, rid).forEach(function (g) { if (g.side === side) p += formationPower(g); });
    return p;
  }
  // 战略 AI：要守要点、要占要点、别带着弱势部队撞强敌、帝国会用铁路；不再一股脑全冲敌方。
  function aiGroundMove(st, f) {
    if (f.mode === 'embarked') return;
    // 高萌 AI：占据铁路枢纽时会破坏一段相邻铁路；帝国铁道工兵优先修复。
    if (f.side === 'apex' && !f.inBattle) {
      var intact = railAdjacent(st, f.region, 'intact');
      if (intact.length && st.round >= 2 && (st.round + f.region.charCodeAt(1)) % 2 === 0) {
        if (sabotageRail(st, f.id, intact[0].key).ok) return;
      }
    }
    if (f.railEngineer) {
      var damaged = railAdjacent(st, f.region, 'damaged');
      if (damaged.length) { if (repairRail(st, f.id, damaged[0].key).ok) return; }
    }
    // v3：任意区域都可以作为行军终点（多回合自动沿最短路走）；AI 也只看当前位置，不看玩家指令。
    var gd = groundDijkstra(st, f);
    var dests = Object.keys(gd.dist);
    if (!dests.length) return;
    var cands = {};
    dests.forEach(function (to) {
      if (to === f.region) return;
      var path = pathFromPrev(gd.prev, f.region, to);
      if (!path) return;
      cands[to] = { cost: gd.dist[to] || 0, train: false, path: path };
    });
    // 帝国 AI 还会考虑乘火车（连通的任一车站）
    if (f.side === 'concord' && !f.inBattle) {
      var tr = trainReachable(st, f.id);
      Object.keys(tr).forEach(function (to) {
        if (!st.regions[to]) return;
        if (cands[to]) cands[to].train = true;
        else {
          // 火车：沿完整铁路；用站间跳数估算成本
          var rp = railPathPlan(st, f, to);
          cands[to] = { cost: rp ? rp.cost : 0, train: true, path: rp ? rp.path : [to] };
        }
      });
    }
    var cur = f.region;
    if (!cands[cur]) cands[cur] = { cost: 0, train: false, stay: true }; // 原地不动也是选项（守要点）
    var curReg = st.regions[cur];
    var othersHere = aliveGroundAt(st, cur).some(function (g) { return g !== f && g.side === f.side; });
    var enemyHere = aliveGroundAt(st, cur).some(function (g) { return g.side !== f.side; });
    var me = formationPower(f);
    var best = null, bestScore = -1e9, bestMode = 'move';
    Object.keys(cands).forEach(function (to) {
      var reg = st.regions[to]; if (!reg) return;
      var enemyG = aliveGroundAt(st, to).filter(function (g) { return g.side !== f.side; });
      var enemyPower = 0;
      enemyG.forEach(function (g) { enemyPower += formationPower(g); });
      var owner = st.owner[to];
      var friendHere = false, friendCount = 0;
      aliveGroundAt(st, to).forEach(function (g) { if (g.side === f.side) { friendCount++; friendHere = true; } });
      // 反堆叠：把“已经在开往该格的友军”也算进去（AI 知道自己人的命令；不知道敌军的）。
      st.formations.forEach(function (g) { if (g !== f && g.alive && g.side === f.side && g.region !== to && g.dest === to) friendCount++; });
      var score = 0;
      if (reg.vp) {
        if (owner === f.side) {
          score += 1.2 * reg.vp; // 守住自己的要点
          if (to === cur && !othersHere && !enemyHere) score += 5 + 0.8 * reg.vp; // 最后一名守军留在原地
          if (!friendHere) score += 1.0 * reg.vp; // 空着的自己要点：回去驻防
        } else {
          score += 2.6 * reg.vp; // 占敌/占中立要点
          if (to === cur && owner == null && !enemyG.length && !othersHere) score += 4; // 已在无人中立要点：留下即占
        }
      } else if (to === cur) {
        score += 0.6;
      }
      if (enemyG.length) {
        // 有敌守备：按双方战力决定是否值得打（成建制对撞，不做自杀冲锋）
        if (me >= enemyPower * 0.9) score += 4.5;
        else if (me >= enemyPower * 0.55) score += 0.5;
        else score -= 7;
      }
      if (owner !== f.side && reg.airfield) score += 1.5;
      if (f.kind === 'infantry' && (reg.terrain === 'forest' || reg.terrain === 'city' || reg.terrain === 'hills')) score += 1.2;
      if (f.kind === 'mech' && (reg.terrain === 'plains' || reg.terrain === 'city')) score += 0.8;
      if (f.kind === 'synth' && (reg.terrain === 'forest' || reg.terrain === 'city' || reg.terrain === 'hills')) score += 1.0;
      if (f.kind === 'robot' && (reg.terrain === 'city' || reg.terrain === 'forest')) score += 0.8;
      score += terrainAiScore(f.kind, reg.terrain) * 0.6;
      // 反堆叠：目标格已有友军时重罚（每多一支更贵）；原地已有 2 支以上也鼓励分流。
      // 这样“一大群人去挤同一个城市”会被自然拆开；要地由 1–2 支守/攻，其余分头去别的要点。
      if (to !== cur && friendCount > 0) score -= 6 + friendCount * 7;
      else if (to === cur && friendCount > 1) score -= 12 + (friendCount - 2) * 9; // 原地 3 支以上重罚，逼多余部队去别处
      score -= (cands[to].cost || 0) * 0.25;
      if (to === cur) score += 0.2;
      if (score > bestScore) { bestScore = score; best = to; bestMode = cands[to].train ? 'train' : 'move'; }
    });
    if (best && best !== f.region) {
      var po = planOrder(st, f.id, best, bestMode === 'train' ? { mode: 'train' } : undefined);
      if ((!po || !po.ok) && bestMode === 'train') planOrder(st, f.id, best);
    }
  }
  function createBattles(st) {
    var regions = Object.keys(st.regions);
    regions.forEach(function (rid) {
      if (battleAt(st, rid)) return;
      var ground = aliveGroundAt(st, rid);
      // v3：轰炸机是战略打击单位，不进入任何战术战斗/战术地图
      var air = aliveAirAt(st, rid).filter(function (f) { return f.kind !== 'bomber'; });
      if (!ground.length && !air.length) return;
      var sides = {};
      ground.concat(air).forEach(function (f) { sides[f.side] = (sides[f.side] || 0) + 1; });
      if (!sides.concord || !sides.apex) return; // 双方空军/空地同区域自动开战
      var allAt = ground.concat(air);
      var moved = { concord: allAt.some(function (f) { return f.side === 'concord' && f.movedThisRound; }), apex: allAt.some(function (f) { return f.side === 'apex' && f.movedThisRound; }) };
      var oldOwner = st.owner[rid];
      var attacker = moved.concord && !moved.apex ? 'concord' : (moved.apex && !moved.concord ? 'apex' : (oldOwner === 'apex' ? 'concord' : 'apex'));
      var reg = st.regions[rid];
      var seed = ((st.seed + (st.battleCounter + 1) * 7919) >>> 0) || 1;
      var spec = { id: 'b' + (st.battleCounter + 1), terrain: DATA.tacticalTerrainByRegion[reg.terrain] || 'plains', regionId: rid, regionName: reg.name, formations: ground, seed: seed };
      var b;
      try { b = SGB.createBattle(spec); } catch (e) {
        log(st, '战斗生成失败：' + (e && e.message || e), { type: 'error' });
        return;
      }
      b.attacker = attacker; b.oldOwner = oldOwner; b.regionId = rid; b.startRound = st.round; b.history = [];
      st.battleCounter++;
      ground.forEach(function (f) { f.inBattle = b.id; f.foughtThisRound = true; });
      st.battles.push(b);
      log(st, '第' + st.round + '回合 · ' + reg.name + '：' + (sides.concord ? '黑棱' : '') + '与' + (sides.apex ? '高萌' : '') + '交战，自动战斗开始（最多 ' + b.maxRounds + ' 个战术回合）', { type: 'battle', regionId: rid });
    });
    // v2：空军/空地在开战当回合就进入战术战场（不再等下一阶段）
    ensureAirInBattles(st);
  }
  function ensureAirInBattles(st) {
    st.battles.slice().forEach(function (b) {
      st.formations.forEach(function (f) {
        if (!f.alive || !f.air || f.kind === 'bomber' || f.region !== b.regionId || f.inBattle || f.side === undefined) return;
        var n = SGB.addAirFormation(b, f);
        f.inBattle = b.id;
        f.grounded = false;
        f.foughtThisRound = true;
        if (b.airFormations.indexOf(f.id) < 0) b.airFormations.push(f.id);
        if (n > 0) { f.foughtThisRound = true; log(st, f.name + ' 进入 ' + st.regions[b.regionId].name + ' 的战术战场', { type: 'battle', side: f.side, regionId: b.regionId }); }
        else log(st, f.name + ' 没有找到合法战术落点，未能进入战斗', { type: 'battle', side: f.side });
      });
    });
  }
  function applyRostersFromBattle(st, b) {
    var surv = SGB.survivors(b);
    var suAll = SGB.survivorUnits ? SGB.survivorUnits(b) : null;
    var ids = {};
    (b.formations || []).forEach(function (id) { ids[id] = true; });
    (b.airFormations || []).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var f = formationById(st, id);
      if (!f || !f.alive) return;
      if (suAll && suAll[id]) {
        f.units = suAll[id];
        if (SGB.syncRosterFromUnits) SGB.syncRosterFromUnits(f); else f.roster = surv[id] || {};
      } else {
        f.roster = surv[id] || {};
        f.units = [];
      }
      if (!Object.keys(f.roster).length) {
        f.alive = false;
        f.units = [];
        f.inBattle = null;
      }
    });
  }
  function groundStats(b) {
    var cnt = { concord: 0, apex: 0 }, str = { concord: 0, apex: 0 }, all = { concord: 0, apex: 0 }, allStr = { concord: 0, apex: 0 };
    b.state.arenaOrder.forEach(function (aid) {
      b.state.arenas[aid].units.forEach(function (u) {
        if (all[u.side] != null) { all[u.side]++; allStr[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5; }
        if (u.strategicAir) return;
        if (cnt[u.side] != null) { cnt[u.side]++; str[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5; }
      });
    });
    return { count: cnt, strength: str, all: all, allStrength: allStr };
  }
  function applyTransportRule(st, f) {
    if (!f || !f.alive || f.kind !== 'mech') return;
    var ifv = f.roster.concord_ifv || 0;
    var infTypes = Object.keys(f.roster).filter(function (tid) { return BASE.units[tid] && BASE.units[tid].infantry === true; });
    var infCount = 0; infTypes.forEach(function (tid) { infCount += f.roster[tid] || 0; });
    if (infCount <= ifv) return;
    var remove = infCount - ifv;
    f.leftBehind = (f.leftBehind || 0) + remove;
    // 先剔除重武器班，再剔除步枪班；保留的步兵按“每车 1 个班”带回去。
    infTypes.sort(function (a, b) { return (BASE.units[b].size || 0) - (BASE.units[a].size || 0); });
    // 优先移除重武器班（名字含重武器）
    infTypes.sort(function (a, b) { return (/heavy/.test(b) ? 1 : 0) - (/heavy/.test(a) ? 1 : 0); });
    for (var i = 0; i < infTypes.length && remove > 0; i++) {
      var tid = infTypes[i];
      var have = f.roster[tid] || 0;
      var take = Math.min(have, remove);
      if (take > 0) { f.roster[tid] = have - take; remove -= take; }
      if (f.roster[tid] <= 0) delete f.roster[tid];
    }
    if (SGB.reconcileUnitsWithRoster) SGB.reconcileUnitsWithRoster(f);
    log(st, f.name + ' 的步战车不足，' + (infCount - ifv) + ' 个步兵班无法带走，留在战场', { type: 'battle', side: f.side });
  }
  function retreatRegion(st, f, fromBattle) {
    var idx = regionIndex(), start = fromBattle.regionId;
    var pref = f.fromRegion || f.lastLand;
    var cands = [];
    if (pref && st.regions[pref] && st.regions[pref].terrain !== 'water' && !battleAt(st, pref)) {
      var enemy = aliveGroundAt(st, pref).some(function (g) { return g.side !== f.side; });
      if (!enemy) cands.push(pref);
    }
    if (!cands.length) {
      // 从战场当前区域向外 BFS，找最近的无敌地面、非水域区域
      var q = [start], seen = {}; seen[start] = true;
      while (q.length) {
        var cur = q.shift();
        (idx.adj[cur] || []).forEach(function (e) {
          if (seen[e.to]) return;
          var tr = idx.byId[e.to];
          if (!tr || tr.terrain === 'water' || e.type === 'water') return;
          seen[e.to] = true;
          var eg = aliveGroundAt(st, e.to).some(function (g) { return g.side !== f.side; });
          if (!eg && !battleAt(st, e.to)) { cands.push(e.to); return; }
          q.push(e.to);
        });
        if (cands.length) break;
      }
    }
    var dest = cands[0] || pref || start;
    f.region = dest;
    f.fromRegion = dest;
    f.lastLand = dest;
    f.mode = 'land';
    f.inBattle = null;
    f.acted = true;
    return dest;
  }
  // v3.9：天使之羽是“钉住敌人”的单位——只要她还活着且敌方还有单位，战斗就不因回合上限而结束，
  // 她也不会在战败时撤退。敌方想撤出时也会被天使钉住（见 orderWithdraw）。
  function battleAngelPinInfo(st, b) {
    var gs = groundStats(b);
    var sides = {};
    (b.airFormations || []).forEach(function (id) {
      var f = formationById(st, id);
      if (f && f.alive && f.kind === 'angel') sides[f.side] = true;
    });
    var arena = b.state && b.state.arenas && b.state.arenas.tactical;
    (arena && arena.units || []).forEach(function (u) {
      if (!u || (u.hp || 0) <= 0) return;
      if (u.templateId !== 'apex_vanguard' && u.templateId !== 'apex_vanguard_strategic') return;
      var f = formationById(st, u.strategicFormationId);
      if (f && f.alive && f.kind === 'angel') sides[f.side] = true;
    });
    var pin = false;
    Object.keys(sides).forEach(function (s) {
      var enemy = s === 'concord' ? 'apex' : 'concord';
      if ((gs.all[enemy] || 0) > 0) pin = true;
    });
    return { pin: pin, sides: sides, gs: gs };
  }
  function finishBattle(st, b) {
    applyRostersFromBattle(st, b);
    var gs = groundStats(b);
    var pinInfo = battleAngelPinInfo(st, b);
    if (pinInfo.pin) {
      if (!b.pinned) {
        b.pinned = true;
        var pinRegion = st.regions[b.regionId] ? st.regions[b.regionId].name : b.regionId;
        log(st, '【钉住】' + pinRegion + '：天使之羽坚持钉住战场，战斗继续（敌方仍有残部，不会因回合上限结束；天使不会撤退）', { type: 'battle', side: 'apex' });
      }
      return false;
    }
    var winner = null, loser = null;
    var rounds = b.rounds || 0;
    if (gs.all.concord === 0 && gs.all.apex === 0) { winner = null; }
    else if (gs.all.concord === 0) { winner = 'apex'; loser = 'concord'; }
    else if (gs.all.apex === 0) { winner = 'concord'; loser = 'apex'; }
    else if (rounds >= b.maxRounds) {
      if (gs.allStrength.concord > gs.allStrength.apex) { winner = 'concord'; loser = 'apex'; }
      else if (gs.allStrength.apex > gs.allStrength.concord) { winner = 'apex'; loser = 'concord'; }
      else { winner = b.attacker === 'concord' ? 'apex' : 'concord'; loser = b.attacker === 'concord' ? 'concord' : 'apex'; }
    }
    // 战残处理：机械化营步战车不足，带不走步兵
    (b.formations || []).forEach(function (id) { var f = formationById(st, id); if (f && f.alive) applyTransportRule(st, f); });
    // 地面部队：败者撤退到出发区域；胜者留下
    var groundIds = (b.formations || []).map(function (id) { return formationById(st, id); }).filter(function (f) { return f && f.alive; });
    groundIds.forEach(function (f) {
      if (winner && f.side === winner) {
        f.inBattle = null;
        f.acted = true;
      } else {
        var dest = retreatRegion(st, f, b);
        if (winner) log(st, f.name + ' 从 ' + st.regions[b.regionId].name + ' 撤退至 ' + st.regions[dest].name, { type: 'battle', side: f.side });
        else log(st, f.name + ' 从 ' + st.regions[b.regionId].name + ' 撤离至 ' + st.regions[dest].name + '（双方均退出）', { type: 'battle', side: f.side });
      }
    });
    // 空军：败方先撤离（不能留在敌军头顶）；胜方/天使留下，机场安全时降落
    (b.airFormations || []).forEach(function (id) {
      var f = formationById(st, id);
      if (!f || !f.alive) return;
      if (winner && f.side !== winner) {
        f.inBattle = null;
        retreatAirFromBattle(st, f, b.regionId);
      }
    });
    (b.airFormations || []).forEach(function (id) {
      var f = formationById(st, id);
      if (!f || !f.alive) return;
      if (winner && f.side !== winner) return;
      f.inBattle = null;
      var enemyHere = regionHasEnemy(st, b.regionId, f.side);
      if (f.kind !== 'angel' && friendlyAirfield(st, f.region, f.side) && !enemyHere) { f.grounded = true; f.loiter = f.maxLoiter; }
    });
    // 战斗结果写入日志
    var regionName = st.regions[b.regionId].name;
    var result = {
      battleId: b.id, regionId: b.regionId, regionName: regionName, round: st.round, rounds: rounds,
      winner: winner, loser: loser, count: gs.count, strength: gs.strength, all: gs.all, allStrength: gs.allStrength,
      attacker: b.attacker, history: b.history || [], state: b.state
    };
    st.battleResults.push(result);
    if (winner) log(st, '【战斗结束】' + regionName + '：' + (winner === 'concord' ? '黑棱帝国' : '高萌联合体') + '获胜，' + (loser === 'concord' ? '黑棱帝国' : '高萌联合体') + '残部撤离（' + rounds + ' 个战术回合）', { type: 'battle' });
    else log(st, '【战斗结束】' + regionName + '：双方残部撤离（' + rounds + ' 个战术回合）', { type: 'battle' });
    // 从进行中列表移除
    var idx = st.battles.indexOf(b);
    if (idx >= 0) st.battles.splice(idx, 1);
    return true;
  }
  function advanceBattles(st) {
    st.battles.slice().forEach(function (b) {
      // v3.6：每个战术回合开始时，补入仍在场但尚未入战的地面/空军（陆军支援可在战斗中途加入）。
      ensureGroundInBattle(st, b);
      ensureAirInBattle(st, b); // 单个战场：补入仍在场的空军
      var round = SGB.advanceRound(b);
      b.history = b.history || [];
      b.history.push({ round: b.rounds, logs: (round.logs || []).slice(-80), stalled: !!round.stalled });
      // 本轮参战（地面/空军都标记；用于回合末自动治疗排除）
      (b.formations || []).forEach(function (id) { var f = formationById(st, id); if (f && f.alive) f.foughtThisRound = true; });
      (b.airFormations || []).forEach(function (id) { var f = formationById(st, id); if (f && f.alive) f.foughtThisRound = true; });
      applyRostersFromBattle(st, b);
      var gs = groundStats(b);
      var ends = gs.all.concord === 0 || gs.all.apex === 0 || b.rounds >= b.maxRounds;
      if (ends) finishBattle(st, b);
      b.lastLogs = round.logs || [];
    });
  }
  function ensureGroundInBattle(st, b) {
    st.formations.forEach(function (f) {
      if (!f.alive || f.air || f.kind === 'bomber' || f.region !== b.regionId || f.inBattle || f.mode === 'embarked') return;
      if (SGB.addGroundFormation) SGB.addGroundFormation(b, f);
      f.inBattle = b.id; f.foughtThisRound = true;
      log(st, f.name + ' 加入 ' + st.regions[b.regionId].name + ' 的战斗（陆军支援）', { type: 'battle', side: f.side, regionId: b.regionId });
    });
  }
  function ensureAirInBattle(st, b) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air || f.kind === 'bomber' || f.region !== b.regionId || f.inBattle) return;
      var n = SGB.addAirFormation(b, f);
      f.inBattle = b.id; f.grounded = false; f.foughtThisRound = true;
      if (b.airFormations.indexOf(f.id) < 0) b.airFormations.push(f.id);
      if (n > 0) log(st, f.name + ' 进入 ' + st.regions[b.regionId].name + ' 的战术战场', { type: 'battle', side: f.side, regionId: b.regionId });
    });
  }
  function endAirTurn(st) {
    st.formations.forEach(function (f) {
      // 轰炸机是战略打击单位：不参与战术战斗，也不按战术滞空规则迫降/坠毁（由移动与轰炸节奏约束）
      if (!f.alive || !f.air || f.kind === 'angel' || f.kind === 'bomber') return;
      if (f.grounded) { f.loiter = f.maxLoiter; return; }
      if (!f.inBattle && !regionHasEnemy(st, f.region, f.side) && friendlyAirfield(st, f.region, f.side)) { f.grounded = true; f.loiter = f.maxLoiter; return; }
      var hadLoiter = f.loiter;
      var dec = 1 + (f.foughtThisRound ? 1 : 0);
      f.loiter -= dec;
      if (f.loiter <= 0) {
        if (f.inBattle) {
          // 滞空耗尽，但所在机场上空还有战斗/敌军：不能安全降落（否则会出现“敌机停在天使面前却从战场消失”）。
          // 继续留在战斗中、仍在战术地图里，直到战斗结束或被打掉。
          if (hadLoiter > 0) log(st, f.name + ' 滞空耗尽，但' + st.regions[f.region].name + '仍有敌军，无法降落，继续留在战斗中', { type: 'battle', side: f.side, regionId: f.region });
          f.loiter = 0;
          return;
        }
        if (friendlyAirfield(st, f.region, f.side) && !regionHasEnemy(st, f.region, f.side)) {
          // 在己方机场上空且无敌军：降落，结束本次出击
          f.grounded = true; f.loiter = f.maxLoiter;
          log(st, f.name + ' 滞空耗尽，降落在 ' + st.regions[f.region].name, { type: 'battle', side: f.side });
        } else {
          f.alive = false; f.inBattle = null; f.grounded = false; f.units = []; f.roster = {};
          log(st, f.name + ' 滞空耗尽、未能返航，坠毁', { type: 'battle', side: f.side });
        }
      }
    });
  }
  // v2：机场被敌方占领 → 敌方停场（grounded）飞机被毁。
  function destroyParkedAircraft(st) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air || !f.grounded) return;
      var reg = st.regions[f.region];
      if (!reg || !reg.airfield) return;
      var owner = st.owner[f.region];
      if (owner && owner !== f.side) {
        f.alive = false; f.inBattle = null; f.grounded = false; f.units = []; f.roster = {};
        log(st, f.name + ' 停场的飞机被敌方占领机场摧毁', { type: 'battle', side: f.side, regionId: f.region });
      }
    });
  }
  function updateOwnership(st) {
    Object.keys(st.regions).forEach(function (rid) {
      var g = aliveGroundAt(st, rid);
      var cs = {}, as = {};
      g.forEach(function (f) { if (f.side === 'concord') cs[f.id] = 1; else as[f.id] = 1; });
      var hasC = Object.keys(cs).length > 0, hasA = Object.keys(as).length > 0;
      if (hasC && !hasA) st.owner[rid] = 'concord';
      else if (hasA && !hasC) st.owner[rid] = 'apex';
    });
    destroyParkedAircraft(st);
  }
  // v2 回合末自动治疗：只治“本回合未参战”（foughtThisRound=false）的部队；
  // 地面用 repair（只治可维修 robot/vehicle/repairable、非舰/非普通步兵）；air 只做 self-target heal（如天使星穹回响）。
  function canRepairRecord(content, rec) {
    var t = content.units && content.units[rec.templateId];
    if (!t) return false;
    if (t.ship) return false;
    if (t.infantry && !t.robot) return false;
    return !!(t.repairable === true || t.robot === true || t.vehicle === true);
  }
  function autoHeal(st) {
    var out = { ok: true, healed: [], totalHp: 0, totalShield: 0, formations: [] };
    if (!st || !st.formations) return out;
    var content = (SGB && SGB.baseContent) ? SGB.baseContent() : BASE;
    st.formations.forEach(function (f) {
      if (!f.alive || f.inBattle || f.foughtThisRound || f.mode === 'embarked') return;
      if (SGB && SGB.ensureFormationUnits) SGB.ensureFormationUnits(f);
      var units = f.units || [];
      if (!units.length) return;
      function tplOf(rec) { return content.units && content.units[rec.templateId]; }
      function defOf(rec) { return tplOf(rec) || {}; }
      function healAbOf(tpl, kind) {
        var abs = tpl.abilities || [];
        for (var i = 0; i < abs.length; i++) {
          var ab = content.abilities && content.abilities[abs[i]];
          if (!ab || ab.effect !== kind) continue;
          if (kind === 'heal' && ab.target !== 'self') continue;
          if (ab.heal == null && ab.shield == null) continue;
          return ab;
        }
        return null;
      }
      var before = { hp: 0, shield: 0 };
      units.forEach(function (rec) { before.hp += rec.hp || 0; before.shield += rec.shield || 0; });
      // 自身治疗（所有单位；air 只允许这一种，不用 repair 目标）
      units.forEach(function (rec) {
        if ((rec.hp || 0) <= 0) return;
        var tpl = tplOf(rec); if (!tpl) return;
        var ab = healAbOf(tpl, 'heal'); if (!ab) return;
        var cost = Math.max(1, Number(ab.apCost) || 1);
        var apLeft = Math.max(0, Number(tpl.ap != null ? tpl.ap : 1) || 1);
        var d = defOf(rec), maxHp = Math.max(1, d.hp || rec.hp || 1), maxSh = Math.max(0, d.shield || 0);
        while (apLeft >= cost && ((rec.hp || 0) < maxHp || (rec.shield || 0) < maxSh)) {
          var hp0 = rec.hp || 0, sh0 = rec.shield || 0;
          rec.hp = Math.min(maxHp, hp0 + Math.max(0, Math.floor(Number(ab.heal) || 0)));
          rec.shield = Math.min(maxSh, sh0 + Math.max(0, Math.floor(Number(ab.shield) || 0)));
          var h = rec.hp - hp0, sr = rec.shield - sh0;
          if (!(h > 0 || sr > 0)) break;
          apLeft -= cost;
          out.healed.push({ formationId: f.id, formationName: f.name, healer: tpl.name || rec.templateId, target: tpl.name || rec.templateId, templateId: rec.templateId, hp: h, shield: sr, targetHp: rec.hp, targetShield: rec.shield });
          out.totalHp += h; out.totalShield += sr;
        }
      });
      // 地面 repair（air 不参与）；只治可维修单位中最差者，且治疗者不能治自己
      if (!f.air) {
        units.forEach(function (healerRec) {
          if ((healerRec.hp || 0) <= 0) return;
          var htpl = tplOf(healerRec); if (!htpl) return;
          var repairAb = healAbOf(htpl, 'repair'); if (!repairAb) return;
          var cost = Math.max(1, Number(repairAb.apCost) || 1);
          var apLeft = Math.max(0, Number(htpl.ap != null ? htpl.ap : 1) || 1);
          while (apLeft >= cost) {
            var worst = null, worstScore = Infinity;
            units.forEach(function (rec) {
              if (rec === healerRec || (rec.hp || 0) <= 0 || !canRepairRecord(content, rec)) return;
              var d = defOf(rec), maxHp = Math.max(1, d.hp || rec.hp || 1), maxSh = Math.max(0, d.shield || 0);
              if ((rec.hp || 0) >= maxHp && (rec.shield || 0) >= maxSh) return;
              var score = (rec.hp || 0) / maxHp + ((rec.shield || 0) / Math.max(1, maxSh)) * 0.25;
              if (score < worstScore - 1e-9 || (Math.abs(score - worstScore) < 1e-9 && (rec.hp || 0) < (worst ? worst.hp || 0 : Infinity))) { worst = rec; worstScore = score; }
            });
            if (!worst) break;
            var wd = defOf(worst), wMaxHp = Math.max(1, wd.hp || worst.hp || 1), wMaxSh = Math.max(0, wd.shield || 0);
            var hp0 = worst.hp || 0, sh0 = worst.shield || 0;
            worst.hp = Math.min(wMaxHp, hp0 + Math.max(0, Math.floor(Number(repairAb.heal) || 0)));
            worst.shield = Math.min(wMaxSh, sh0 + Math.max(0, Math.floor(Number(repairAb.shield) || 0)));
            var h = worst.hp - hp0, sr = worst.shield - sh0;
            if (!(h > 0 || sr > 0)) break;
            apLeft -= cost;
            out.healed.push({ formationId: f.id, formationName: f.name, healer: htpl.name || healerRec.templateId, target: wd.name || worst.templateId, templateId: worst.templateId, hp: h, shield: sr, targetHp: worst.hp, targetShield: worst.shield });
            out.totalHp += h; out.totalShield += sr;
          }
        });
      }
      var after = { hp: 0, shield: 0 };
      units.forEach(function (rec) { after.hp += rec.hp || 0; after.shield += rec.shield || 0; });
      if (after.hp > before.hp || after.shield > before.shield) out.formations.push({ id: f.id, name: f.name, hp: after.hp - before.hp, shield: after.shield - before.shield });
    });
    if (out.healed.length) log(st, '战后自动治疗：' + out.healed.length + ' 次，HP+' + out.totalHp + ' 护盾+' + out.totalShield, { type: 'heal' });
    return out;
  }

  // ---------------- v2 战略全局轨道轰炸（按轨道中存活轰炸舰/武器计每回合次数） ----------------
  function isOrbitalBombardAbility(ab) {
    if (!ab) return false;
    if (ab.effect !== 'strike') return false;
    if (!ab.requiresOrbitalControl) return false;
    if (ab.targetArena !== 'anyGround') return false;
    if (Array.isArray(ab.targetDomains) && ab.targetDomains.length && ab.targetDomains.indexOf('ground') < 0) return false;
    return true;
  }
  function orbitalBombShips(st, side) {
    var out = [];
    if (!st || !st.orbit || !st.orbit.state || !root.SGO) return out;
    var os = st.orbit.state, arena = os.arenas && os.arenas.orbit;
    if (!arena) return out;
    (arena.units || []).forEach(function (u) {
      if (!u || u.hp <= 0 || u.side !== side) return;
      var abs = (os.content && os.content.abilities) || {};
      (u.abilities || []).forEach(function (aid) {
        var ab = abs[aid];
        if (!isOrbitalBombardAbility(ab)) return;
        out.push({ uid: u.uid, name: u.name, templateId: u.templateId, abilityId: aid, abilityName: ab.name || '轨道轰炸', uses: Math.max(1, Number(ab.usesPerRound) || 1) });
      });
    });
    return out;
  }
  function orbitBombardInfo(st, side) {
    if (st && !st.orbitBombardUsed) st.orbitBombardUsed = { concord: 0, apex: 0 };
    var ships = orbitalBombShips(st, side);
    var maxUses = 0;
    ships.forEach(function (sh) { maxUses += sh.uses; });
    var used = Math.max(0, Number((st && st.orbitBombardUsed && st.orbitBombardUsed[side]) || 0));
    var remaining = Math.max(0, maxUses - used);
    var canUse = remaining > 0;
    var reason = canUse ? '' : (maxUses <= 0 ? '轨道层没有存活的可轰炸舰' : '本回合轨道轰炸次数已用尽');
    return { ok: true, side: side, used: used, maxUses: maxUses, remaining: remaining, canUse: canUse, reason: reason, ships: ships };
  }
  // v3.8：古早版本形式的「舰骸标记」——轨道层战舰被毁时，4 格内的天使之羽各得 1 枚（wreckTokens）。
  // 联合体可用这些标记发动「星陨之手」作为轨道攻击（anyGround；40/24/12 半径 3；生成舰骸；不占轨道轰炸次数）。
  function isWreckAngelUnit(u) {
    return !!(u && u.side && (u.hp || 0) > 0 && Array.isArray(u.abilities) && u.abilities.indexOf('apex_wreck_push') >= 0);
  }
  function starfallInfo(st, side) {
    var out = { ok: true, side: side, mode: 'starfall', tokens: 0, maxUses: 0, remaining: 0, canUse: false, reason: '', angels: [] };
    if (!st || !st.orbit || !st.orbit.state) { out.reason = '轨道层未启用'; return out; }
    var arena = st.orbit.state.arenas && st.orbit.state.arenas.orbit;
    if (!arena) { out.reason = '轨道层未启用'; return out; }
    (arena.units || []).forEach(function (u) {
      if (!isWreckAngelUnit(u) || u.side !== side) return;
      var n = Array.isArray(u.wreckTokens) ? u.wreckTokens.length : 0;
      if (n > 0) { out.angels.push({ uid: u.uid, name: u.name, tokens: n }); out.tokens += n; }
    });
    out.maxUses = out.tokens; out.remaining = out.tokens; out.canUse = out.tokens > 0;
    out.reason = out.canUse ? '' : '没有可用舰骸标记（战舰被毁时需有天使之羽在 4 格内）';
    return out;
  }
  function consumeWreckMark(st, side) {
    if (!st || !st.orbit || !st.orbit.state) return null;
    var arena = st.orbit.state.arenas && st.orbit.state.arenas.orbit;
    if (!arena) return null;
    var list = (arena.units || []).filter(function (u) { return isWreckAngelUnit(u) && u.side === side && Array.isArray(u.wreckTokens) && u.wreckTokens.length > 0; });
    if (!list.length) return null;
    var u = list[0];
    var token = u.wreckTokens.shift();
    return { angelName: u.name, angelUid: u.uid, token: token, remaining: u.wreckTokens.length };
  }
  // 可轰炸目标：进行中战斗（战术战场）与非战斗地面部队（临时散布）。
  function orbitBombardTargets(st, side) {
    var out = { ok: true, side: side, battles: [], formations: [] };
    (st.battles || []).forEach(function (b) {
      var reg = st.regions[b.regionId] || {};
      out.battles.push({ type: 'battle', id: b.id, battleId: b.id, regionId: b.regionId, regionName: b.regionName || reg.name || '', terrain: b.terrain, formationIds: (b.formations || []).slice(), airFormationIds: (b.airFormations || []).slice() });
    });
    (st.formations || []).forEach(function (f) {
      if (!f.alive || f.air || f.inBattle || f.mode === 'embarked') return;
      var reg = st.regions[f.region]; if (!reg || reg.terrain === 'water') return;
      var uc = 0;
      if (f.units && f.units.length) f.units.forEach(function (r) { if (r && (r.hp == null || r.hp > 0)) uc++; });
      else { Object.keys(f.roster || {}).forEach(function (k) { uc += Math.max(0, Number(f.roster[k]) || 0); }); }
      if (!(uc > 0)) return;
      out.formations.push({ type: 'formation', id: f.id, formationId: f.id, name: f.name, side: f.side, regionId: f.region, regionName: reg.name, terrain: reg.terrain, unitCount: uc });
    });
    return out;
  }
  function scatterStateForFormation(st, fid) {
    var f = formationById(st, fid);
    if (!f || !f.alive || f.air || f.inBattle || f.mode === 'embarked') return null;
    var reg = st.regions[f.region]; if (!reg || reg.terrain === 'water') return null;
    var terrain = (DATA.tacticalTerrainByRegion || {})[reg.terrain] || 'plains';
    if (!SGB || !SGB.createScatterState) return null;
    // v2.1：同格所有存活部队（包括友军/敌军/空军）一起进入临时战术地图，目标部队放第一位。
    var same = (st.formations || []).filter(function (x) { return x && x.alive && x.region === f.region; });
    var list = [f].concat(same.filter(function (x) { return x.id !== f.id; }));
    return SGB.createScatterState(list, { id: 'scatter_' + f.id + '_r' + st.round, terrain: terrain, regionName: reg.name, seed: (st.seed + st.round * 7919) >>> 0 || 1 });
  }
  function bestBombCenter(state, side, enemySide) {
    var arena = state && state.arenas && state.arenas.tactical;
    if (!arena) return null;
    var enemies = [], friendlies = [];
    (arena.units || []).forEach(function (u) {
      if (!u || u.hp <= 0 || u.domain !== 'ground') return;
      if (u.side === enemySide) enemies.push(u); else if (u.side === side) friendlies.push(u);
    });
    if (!enemies.length) return null;
    var best = null, bestScore = -Infinity;
    enemies.forEach(function (e) {
      var cx = e.x, cy = e.y, en = 0, fr = 0;
      arena.units.forEach(function (u) {
        if (!u || u.hp <= 0 || u.domain !== 'ground') return;
        var d = WG.hexDistance(cx, cy, u.x, u.y);
        if (d != null && d <= 2) { if (u.side === enemySide) en++; else if (u.side === side) fr++; }
      });
      var sc = en * 2 - fr * 3;
      if (sc > bestScore) { bestScore = sc; best = { x: cx, y: cy, enemyCount: en, friendlyCount: fr, score: sc }; }
    });
    return best && best.score > 0 ? best : null;
  }
  function bombard(st, side, target, x, y, opts) {
    opts = opts || {};
    if (!st || !WG.strategicOrbitalStrike) return { ok: false, error: '轨道轰炸接口未就绪' };
    var star = opts.mode === 'starfall';
    var info = star ? starfallInfo(st, side) : orbitBombardInfo(st, side);
    if (!info.canUse) return { ok: false, error: info.reason || (star ? '没有可用舰骸标记' : '轨道轰炸不可用'), remaining: info.remaining };
    var t = target || {};
    var battleId = t.battleId || (t.type === 'battle' ? t.id : null) || (typeof target === 'string' && target.indexOf('b') === 0 ? target : null);
    var fid = t.formationId || (t.type === 'formation' ? t.id : null) || (typeof target === 'string' && !battleId ? target : null);
    var b = null, f = null, state = null, regionId = null, regionName = '';
    if (battleId) {
      b = (st.battles || []).filter(function (bb) { return bb.id === battleId; })[0];
      if (!b) return { ok: false, error: '找不到进行中的战斗' };
      state = b.state; regionId = b.regionId; regionName = b.regionName || (st.regions[regionId] && st.regions[regionId].name) || '';
    } else if (fid) {
      f = formationById(st, fid);
      if (!f || !f.alive || f.air || f.inBattle || f.mode === 'embarked') return { ok: false, error: '目标部队不可轰炸' };
      var reg = st.regions[f.region]; if (!reg || reg.terrain === 'water') return { ok: false, error: '目标部队在水域/不可轰炸地形' };
      regionId = f.region; regionName = reg.name;
      state = opts.state || scatterStateForFormation(st, fid);
      if (!state || !state.arenas || !state.arenas.tactical) return { ok: false, error: '无法生成临时散布战场' };
    } else return { ok: false, error: '必须指定 battleId 或 formationId' };
    var strikeOpts = { side: side, arenaId: 'tactical', x: Number(x), y: Number(y) };
    if (star) {
      // 星陨之手：同 content.apex_wreck_push（半径 3 / 直击 40 / 距离2 24 / 距离3 12 / 无差别 / 生成舰骸地形 R2）。
      strikeOpts.radius = 3;
      strikeOpts.damageByDistance = [40, 40, 24, 12];
      strikeOpts.terrain = 'wreck';
      strikeOpts.terrainRadius = 2;
      strikeOpts.label = '【星陨之手】';
    }
    var res = WG.strategicOrbitalStrike(state, strikeOpts);
    if (!res || !res.ok) return { ok: false, error: (res && res.error) || (star ? '星陨之手失败' : '轨道轰炸失败') };
    if (star) {
      var usedMark = consumeWreckMark(st, side);
      if (!usedMark) return { ok: false, error: '没有可用舰骸标记' };
      res.usedMark = usedMark;
    } else {
      st.orbitBombardUsed[side] = (st.orbitBombardUsed[side] || 0) + 1;
    }
    var info2 = star ? starfallInfo(st, side) : orbitBombardInfo(st, side);
    var out = { ok: true, mode: star ? 'starfall' : 'orbital', side: side, x: Number(x), y: Number(y), affected: res.affected || 0, destroyed: res.destroyed || 0, remaining: info2.remaining, state: state, hits: res.hits || [], regionId: regionId, regionName: regionName };
    if (b) {
      out.battleId = b.id;
      applyRostersFromBattle(st, b);
      var gs = groundStats(b);
      var ended = gs.all.concord === 0 || gs.all.apex === 0 || b.rounds >= b.maxRounds;
      if (ended) {
        var fin = finishBattle(st, b);
        out.battleEnded = fin !== false;
        if (out.battleEnded) {
          var lastRes = st.battleResults[st.battleResults.length - 1];
          out.winner = lastRes ? lastRes.winner : null;
        } else out.pinned = true;
      } else out.battleEnded = false;
    } else if (f) {
      out.formationId = f.id;
      var su = SGB && SGB.survivorUnits ? SGB.survivorUnits({ state: state }) : {};
      // v2.1：临时战术图里包含同格所有部队；轰炸后要把它们的幸存者全部回写，不能只回写目标部队。
      var ids = [];
      if (state.strategicScatter && Array.isArray(state.strategicScatter.formationIds)) ids = state.strategicScatter.formationIds.slice();
      if (ids.indexOf(f.id) < 0) ids.unshift(f.id);
      var updated = [];
      ids.forEach(function (id) {
        var fm = formationById(st, id);
        if (!fm || !fm.alive) return;
        var arr = su[id] || [];
        fm.units = arr;
        if (SGB && SGB.syncRosterFromUnits) SGB.syncRosterFromUnits(fm); else fm.roster = {};
        if (!arr.length) { fm.alive = false; fm.units = []; fm.roster = {}; fm.inBattle = null; }
        else fm.alive = true;
        updated.push({ id: fm.id, name: fm.name, side: fm.side, alive: fm.alive, unitCount: arr.length });
      });
      out.updated = updated;
      out.battleEnded = false;
      out.alive = f.alive;
    }
    if (star) {
      out.usedMark = res.usedMark;
      out.summary = '星陨之手 ' + (regionName || '') + ' (' + out.x + ',' + out.y + ')：命中 ' + out.affected + ' 个单位，击毁 ' + out.destroyed + ' 个；剩余 ' + out.remaining + ' 枚舰骸标记';
    } else {
      out.summary = '轨道轰炸 ' + (regionName || '') + ' (' + out.x + ',' + out.y + ')：命中 ' + out.affected + ' 个单位，击毁 ' + out.destroyed + ' 个；剩余 ' + out.remaining + ' 次';
    }
    log(st, out.summary, { type: star ? 'starfall' : 'orbital', side: side, regionId: regionId });
    return out;
  }
  // AI 轨道轰炸：优先打敌方密集的进行中战斗，其次非战斗地面部队；避免炸自己人。
  function aiOrbitalBombard(st, side) {
    var used = [];
    if (!st || !st.orbit) return used;
    for (var guard = 0; guard < 12; guard++) {
      var starInfo = starfallInfo(st, side);
      var info = orbitBombardInfo(st, side);
      var useStar = !!(starInfo && starInfo.canUse);
      if (!useStar && !info.canUse) break;
      var picked = null;
      (st.battles || []).forEach(function (b) {
        if (picked) return;
        var c = bestBombCenter(b.state, side, side === 'concord' ? 'apex' : 'concord');
        if (c) picked = { target: { battleId: b.id }, x: c.x, y: c.y, kind: 'battle', score: c.score };
      });
      if (!picked) {
        var fs = (st.formations || []).filter(function (f) { return f.alive && !f.air && !f.inBattle && f.side !== side && f.mode !== 'embarked' && st.regions[f.region] && st.regions[f.region].terrain !== 'water'; });
        fs.sort(function (a, b) { return (b.units ? b.units.length : Object.keys(b.roster || {}).length) - (a.units ? a.units.length : Object.keys(a.roster || {}).length); });
        for (var fi = 0; fi < fs.length && !picked; fi++) {
          var f = fs[fi];
          var scState = scatterStateForFormation(st, f.id);
          if (!scState) continue;
          var c2 = bestBombCenter(scState, side, f.side);
          if (c2) picked = { target: { formationId: f.id }, x: c2.x, y: c2.y, kind: 'formation', score: c2.score, state: scState };
        }
      }
      if (!picked) break;
      var bopts = picked.kind === 'formation' ? { state: picked.state } : {};
      if (useStar) bopts.mode = 'starfall';
      var r = bombard(st, side, picked.target, picked.x, picked.y, bopts);
      if (!r || !r.ok) break;
      used.push(r);
    }
    return used;
  }

  function scoreRound(st) {
    updateOwnership(st);
    var gain = { concord: 0, apex: 0 }, contested = [];
    Object.keys(st.regions).forEach(function (rid) {
      var r = st.regions[rid], o = st.owner[rid];
      // v3.4：争夺中且尚未结束的城市（有进行中战斗）不产生战役点，等战斗分出结果后再计。
      if (battleAt(st, rid)) { if (r.vp) contested.push(r.name); return; }
      if (o && r.vp) gain[o] += r.vp;
    });
    st.vp.concord += gain.concord; st.vp.apex += gain.apex;
    log(st, '第' + st.round + '回合结束：黑棱帝国 ' + st.vp.concord + ' : ' + st.vp.apex + ' 高萌联合体（本回合据点 ' + gain.concord + ':' + gain.apex + '）' + (contested.length ? '；争夺中未结束、不计点：' + contested.join('、') : ''), { type: 'vp' });
  }
  function checkWinner(st) {
    if (st.winner) return true;
    var c = st.vp.concord, a = st.vp.apex;
    if (c >= st.vpToWin || a >= st.vpToWin) {
      if (c === a) { st.winner = 'draw'; st.endReason = '双方同时达到战役胜利点'; }
      else { st.winner = c > a ? 'concord' : 'apex'; st.endReason = '战役胜利点达标'; }
      st.phase = 'over';
      log(st, '战役结束：' + (st.winner === 'draw' ? '平局' : (st.winner === 'concord' ? '黑棱帝国' : '高萌联合体') + '获胜') + '（' + c + ':' + a + '）', { type: 'victory' });
      return true;
    }
    if (st.round >= st.maxRounds) {
      if (c === a) { st.winner = 'draw'; st.endReason = '回合上限，胜利点相同'; }
      else { st.winner = c > a ? 'concord' : 'apex'; st.endReason = '回合上限，胜利点领先'; }
      st.phase = 'over';
      log(st, '战役结束：' + (st.winner === 'draw' ? '平局' : (st.winner === 'concord' ? '黑棱帝国' : '高萌联合体') + '获胜') + '（' + c + ':' + a + '）', { type: 'victory' });
      return true;
    }
    return false;
  }
  function endTurn(st) {
    if (st.winner || st.phase !== 'player') return { ok: false, error: '当前不能结束回合' };
    st.phase = 'ai';
    aiTurn(st);               // AI 只看当前局面下指令，看不到玩家刚下的行军终点
    resolveMovement(st);      // 双方同时沿最短路行军；相遇/同格/撞上战斗 → 停下开打（含建战斗/加入战斗）
    // v3.5：本回合所有要打起来的格子（移动后、战斗推进前）；UI 用来轮流播放高亮+双剑动画。
    st.battleAnim = (st.battles || []).map(function (b) { return b.regionId; });
    aiOrbitalBombard(st, st.aiSide);
    // v3.6：战术层一次行动推进两个战术回合（战斗上限仍 4 回合 → 最多持续 2 个战略回合），加快节奏。
    advanceBattles(st);
    advanceBattles(st);
    // v3.9：敌方（AI 阶段）已行动、本回合战斗也结算完；此时才让下令撤退的陆军沿来路退出战场。
    processWithdrawals(st);
    autoHeal(st);
    endAirTurn(st);
    advanceOrbital(st);
    scoreRound(st);
    if (checkWinner(st)) return { ok: true, winner: st.winner };
    st.round += 1;
    resetRound(st);
    st.phase = 'player';
    return { ok: true, winner: null };
  }
  function advanceOrbital(st) {
    if (!st.orbit || !root.SGO) return null;
    if (st.orbit.winner) {
      if (st.orbit.winner === 'concord' || st.orbit.winner === 'apex') {
        st.vp[st.orbit.winner] += 1;
        log(st, '轨道制权：' + (st.orbit.winner === 'concord' ? '黑棱帝国' : '高萌联合体') + ' 每回合 +1 战役点。', { type: 'orbit', side: st.orbit.winner });
      }
      return null;
    }
    var r = null;
    try { r = root.SGO.advanceRound(st.orbit); } catch (e) {
      st.orbit.winner = 'draw';
      log(st, '轨道战异常：' + (e && e.message || e), { type: 'error' });
      return null;
    }
    // v3.8：轨道层舰毁产生的舰骸标记，同步写入战略日志（供星陨之手使用）。
    if (r && Array.isArray(r.wreckMarks)) r.wreckMarks.forEach(function (m) { if (m && m.text) log(st, m.text, { type: 'orbit', side: 'apex' }); });
    // v3.9：轨道层 VP 终局（高萌/劣势方需额外领先 margin 才算胜）写入战略日志。
    if (r && r.winner && st.orbit.winner) {
      var vp = r.vp || st.orbit.vp || { concord: 0, apex: 0 };
      var mgn = r.vpMargin != null ? r.vpMargin : (st.orbit.vpMargin != null ? st.orbit.vpMargin : 3);
      var wName = st.orbit.winner === 'concord' ? '黑棱帝国' : (st.orbit.winner === 'apex' ? '高萌联合体' : '双方');
      log(st, '【轨道终局】VP 黑棱 ' + vp.concord + ' : ' + vp.apex + ' 高萌（高萌需领先 ' + mgn + ' 分才胜）→ ' + wName + (st.orbit.winner === 'draw' ? '平局' : ' 取得制轨权') + '；' + (r.winnerReason || st.orbit.winnerReason || ''), { type: 'orbit', side: st.orbit.winner === 'draw' ? undefined : st.orbit.winner });
    }
    if (st.orbit.winner) {
      if (st.orbit.winner === 'concord' || st.orbit.winner === 'apex') {
        st.vp[st.orbit.winner] += 1;
        log(st, '轨道制权：' + (st.orbit.winner === 'concord' ? '黑棱帝国' : '高萌联合体') + ' 赢得北境上空，每回合 +1 战役点。', { type: 'orbit', side: st.orbit.winner });
      } else {
        log(st, '轨道制权：北境上空两败俱伤，无人取得制轨权。', { type: 'orbit' });
      }
    }
    return r;
  }
  function autoPlayer(st) {
    // 测试/观战：玩家侧也用简单 AI 下指令；正常界面不调用。真正的移动由 endTurn 的 resolveMovement 同时结算。
    var side = st.playerSide;
    aiPlanSide(st, side);
    aiOrbitalBombard(st, side);
  }
  function describe(st, f) {
    var units = (SGB && SGB.baseContent ? SGB.baseContent().units : BASE.units);
    var out = [];
    Object.keys(f.roster || {}).forEach(function (tid) { out.push(((units[tid] && units[tid].name) || tid) + '×' + f.roster[tid]); });
    return out.join('、');
  }
  var api = {
    newGame: newGame, formationById: formationById, regionById: regionById, reachable: reachable, move: move, embark: embark,
    planOrder: planOrder, cancelOrder: cancelOrder, resolveMovement: resolveMovement,
    orderWithdraw: orderWithdraw, withdrawTarget: withdrawTarget,
    endTurn: endTurn, aiTurn: aiTurn, autoPlayer: autoPlayer, createBattles: createBattles, advanceBattles: advanceBattles,
    autoHeal: autoHeal, orbitBombardInfo: orbitBombardInfo, orbitBombardTargets: orbitBombardTargets, starfallInfo: starfallInfo,
    scatterStateForFormation: scatterStateForFormation, bombard: bombard, aiOrbitalBombard: aiOrbitalBombard, terrainAiScore: terrainAiScore,
    battleAt: battleAt, aliveGroundAt: aliveGroundAt, aliveAirAt: aliveAirAt, enemyGroundAt: enemyGroundAt,
    friendlyAirfield: friendlyAirfield, friendlyAirfields: friendlyAirfields, nearestAirfield: nearestAirfield,
    regionIndex: regionIndex, waterAdj: waterAdj, landAdjToWater: landAdjToWater, terrainCost: terrainCost, edgeCost: edgeCost,
    trainReachable: trainReachable, trainMove: trainMove, sabotageRail: sabotageRail, repairRail: repairRail, railAdjacent: railAdjacent, railStation: railStation,
    describe: describe, log: log,
    // 测试/调试用（界面不调用）：检验战残与滞空结算
    _applyTransportRule: applyTransportRule, _endAirTurn: endAirTurn, _applyRostersFromBattle: applyRostersFromBattle, _scoreRound: scoreRound,
    _updateOwnership: updateOwnership, _destroyParkedAircraft: destroyParkedAircraft, _finishBattle: finishBattle,
    _edgeCost: edgeCost, _terrainCost: terrainCost
  };
  root.SG = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);






