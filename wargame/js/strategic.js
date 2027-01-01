/* 星海推演 · 战略模式第一版：区域节点战区图
 * 玩家控制战区部队与空军/天使投入；战术层由 SGBattle 自动打，每战略回合推进一个战术回合。
 */
(function (root) {
  'use strict';
  var DATA = root.STRATEGIC_DATA;
  var SGB = root.SGBattle;
  var WG = root.WG;
  var BASE = root.WG_CONTENT;
  var MP = { infantry: 2, mech: 3, robot: 2, synth: 3 };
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
    if (kind === 'mech') return { plains: 1, city: 2, forest: 3, mountain: 4, water: 0 }[t] || 1;
    if (kind === 'synth') return { plains: 1, city: 1, forest: 1, mountain: 2, water: 0 }[t] || 1;
    // infantry / robot 类似
    return { plains: 1, city: 1, forest: 2, mountain: 3, water: 0 }[t] || 1;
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
    return {
      id: f.id, side: f.side, kind: f.kind, name: f.name, air: air, special: f.special || null, railEngineer: !!f.railEngineer,
      region: f.region, fromRegion: f.region, lastLand: f.region,
      roster: clone(f.roster || {}),
      mode: 'land', acted: false, movedThisRound: false, foughtThisRound: false,
      grounded: air && f.kind !== 'angel', loiter: loiter, maxLoiter: loiter,
      inBattle: null, alive: true, leftBehind: 0
    };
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
      orbit: null, railStatus: {}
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
    st.formations.forEach(function (f) {
      if (!f.alive) return;
      f.acted = false; f.movedThisRound = false; f.foughtThisRound = false;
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
  function removeAirFromBattle(st, f) {
    if (!f.inBattle) return;
    var b = st.battles.filter(function (x) { return x.id === f.inBattle; })[0];
    if (b) {
      var surv = SGB.removeFormation(b, f.id);
      f.roster = surv || {};
      if (!f.roster || !Object.keys(f.roster).length) { f.alive = false; log(st, f.name + ' 在战斗中损失', { type: 'battle', side: f.side }); }
    }
    f.inBattle = null;
    f.foughtThisRound = false;
  }
  function resetAirForRound(st) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air) return;
      if (f.grounded) f.loiter = f.maxLoiter;
    });
  }
  function aiTurn(st) {
    var side = st.aiSide;
    st.formations.slice().forEach(function (f) {
      if (!f.alive || f.side !== side || f.acted) return;
      if (f.inBattle && !f.air) return;
      if (f.air) aiAirMove(st, f);
      else aiGroundMove(st, f);
    });
  }
  function aiAirMove(st, f) {
    // 有战斗：优先飞往战斗区；但滞空见底且还在战斗中就先返航
    if (f.inBattle) {
      if (f.kind !== 'angel' && f.loiter <= 1) {
        var af = nearestAirfield(st, f);
        if (af) move(st, f.id, af);
      }
      return;
    }
    var battles = st.battles;
    if (battles.length) {
      var b = battles[0];
      if (f.kind === 'angel' || f.loiter > 1 || f.grounded) {
        var r = reachable(st, f.id);
        if (r[b.regionId]) { move(st, f.id, b.regionId); return; }
      }
    }
    if (!f.grounded && f.loiter <= 1) {
      var af2 = nearestAirfield(st, f);
      if (af2 && af2 !== f.region) move(st, f.id, af2);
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
  function sabotageRail(st, fid, key) {
    var f = formationById(st, fid);
    if (!f || !f.alive) return { ok: false, error: '部队不存在' };
    if (f.side !== 'apex' || f.air || f.mode !== 'land' || f.inBattle || f.acted) return { ok: false, error: '这支部队不能破坏铁路' };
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
    var r = reachable(st, f.id);
    var dests = Object.keys(r);
    if (!dests.length) return;
    var best = null, bestScore = -1e9;
    dests.forEach(function (to) {
      var reg = st.regions[to];
      if (!reg) return;
      var enemyG = aliveGroundAt(st, to).filter(function (g) { return g.side !== f.side; }).length;
      var score = 0;
      if (reg.vp) score += (st.owner[to] === f.side ? 0.5 : 3) * reg.vp;
      if (enemyG) score += 6;
      if (st.owner[to] !== f.side && reg.airfield) score += 2;
      if (f.kind === 'infantry' && (reg.terrain === 'forest' || reg.terrain === 'city')) score += 2;
      if (f.kind === 'mech' && (reg.terrain === 'plains' || reg.terrain === 'city')) score += 1;
      if (f.kind === 'synth' && (reg.terrain === 'forest' || reg.terrain === 'city')) score += 1;
      score -= (r[to].cost || 0) * 0.3;
      if (score > bestScore) { bestScore = score; best = to; }
    });
    if (best && best !== f.region) move(st, f.id, best);
  }
  function createBattles(st) {
    var regions = Object.keys(st.regions);
    regions.forEach(function (rid) {
      if (battleAt(st, rid)) return;
      var ground = aliveGroundAt(st, rid);
      if (!ground.length) return;
      var sides = {};
      ground.forEach(function (f) { sides[f.side] = (sides[f.side] || 0) + 1; });
      if (!sides.concord || !sides.apex) return;
      var moved = { concord: ground.some(function (f) { return f.side === 'concord' && f.movedThisRound; }), apex: ground.some(function (f) { return f.side === 'apex' && f.movedThisRound; }) };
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
      ground.forEach(function (f) { f.inBattle = b.id; });
      st.battles.push(b);
      log(st, '第' + st.round + '回合 · ' + reg.name + '：' + (sides.concord ? '黑棱' : '') + '与' + (sides.apex ? '高萌' : '') + '交战，自动战斗开始（最多 ' + b.maxRounds + ' 个战术回合）', { type: 'battle', regionId: rid });
    });
  }
  function ensureAirInBattles(st) {
    st.battles.slice().forEach(function (b) {
      st.formations.forEach(function (f) {
        if (!f.alive || !f.air || f.region !== b.regionId || f.inBattle || f.side === undefined) return;
        var n = SGB.addAirFormation(b, f);
        f.inBattle = b.id;
        f.grounded = false;
        f.foughtThisRound = false;
        if (b.airFormations.indexOf(f.id) < 0) b.airFormations.push(f.id);
        if (n > 0) log(st, f.name + ' 进入 ' + st.regions[b.regionId].name + ' 的战术战场', { type: 'battle', side: f.side, regionId: b.regionId });
        else log(st, f.name + ' 没有找到合法战术落点，未能进入战斗', { type: 'battle', side: f.side });
      });
    });
  }
  function applyRostersFromBattle(st, b) {
    var surv = SGB.survivors(b);
    var ids = {};
    (b.formations || []).forEach(function (id) { ids[id] = true; });
    (b.airFormations || []).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var f = formationById(st, id);
      if (!f || !f.alive) return;
      f.roster = surv[id] || {};
      if (!Object.keys(f.roster).length) {
        f.alive = false;
        f.inBattle = null;
      }
    });
  }
  function groundStats(b) {
    var cnt = { concord: 0, apex: 0 }, str = { concord: 0, apex: 0 }, all = { concord: 0, apex: 0 };
    b.state.arenaOrder.forEach(function (aid) {
      b.state.arenas[aid].units.forEach(function (u) {
        if (all[u.side] != null) all[u.side]++;
        if (u.strategicAir) return;
        if (cnt[u.side] != null) { cnt[u.side]++; str[u.side] += (u.hp || 0) + (u.shield || 0) * 0.5; }
      });
    });
    return { count: cnt, strength: str, all: all };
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
  function finishBattle(st, b) {
    applyRostersFromBattle(st, b);
    var gs = groundStats(b);
    var winner = null, loser = null;
    var rounds = b.rounds || 0;
    if (gs.count.concord === 0 && gs.count.apex === 0) { winner = null; }
    else if (gs.count.concord === 0) { winner = 'apex'; loser = 'concord'; }
    else if (gs.count.apex === 0) { winner = 'concord'; loser = 'apex'; }
    else if (rounds >= b.maxRounds) {
      if (gs.strength.concord > gs.strength.apex) { winner = 'concord'; loser = 'apex'; }
      else if (gs.strength.apex > gs.strength.concord) { winner = 'apex'; loser = 'concord'; }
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
    // 空军：战斗结束后回到所在区域；若区域是己方机场则降落/重置滞空
    (b.airFormations || []).forEach(function (id) {
      var f = formationById(st, id);
      if (!f || !f.alive) return;
      f.inBattle = null;
      f.foughtThisRound = false;
      if (f.kind !== 'angel' && friendlyAirfield(st, f.region, f.side)) { f.grounded = true; f.loiter = f.maxLoiter; }
    });
    // 战斗结果写入日志
    var regionName = st.regions[b.regionId].name;
    var result = {
      battleId: b.id, regionId: b.regionId, regionName: regionName, round: st.round, rounds: rounds,
      winner: winner, loser: loser, count: gs.count, strength: gs.strength, all: gs.all,
      attacker: b.attacker, history: b.history || [], state: b.state
    };
    st.battleResults.push(result);
    if (winner) log(st, '【战斗结束】' + regionName + '：' + (winner === 'concord' ? '黑棱帝国' : '高萌联合体') + '获胜，' + (loser === 'concord' ? '黑棱帝国' : '高萌联合体') + '残部撤离（' + rounds + ' 个战术回合）', { type: 'battle' });
    else log(st, '【战斗结束】' + regionName + '：双方残部撤离（' + rounds + ' 个战术回合）', { type: 'battle' });
    // 从进行中列表移除
    var idx = st.battles.indexOf(b);
    if (idx >= 0) st.battles.splice(idx, 1);
  }
  function advanceBattles(st) {
    st.battles.slice().forEach(function (b) {
      ensureAirInBattle(st, b); // 单个战场：补入仍在场的空军
      var round = SGB.advanceRound(b);
      b.history = b.history || [];
      b.history.push({ round: b.rounds, logs: (round.logs || []).slice(-80), stalled: !!round.stalled });
      // 空军本轮是否参战
      (b.airFormations || []).forEach(function (id) { var f = formationById(st, id); if (f && f.alive) f.foughtThisRound = true; });
      applyRostersFromBattle(st, b);
      var gs = groundStats(b);
      var ends = gs.count.concord === 0 || gs.count.apex === 0 || b.rounds >= b.maxRounds;
      if (ends) finishBattle(st, b);
      b.lastLogs = round.logs || [];
    });
  }
  function ensureAirInBattle(st, b) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air || f.region !== b.regionId || f.inBattle) return;
      var n = SGB.addAirFormation(b, f);
      f.inBattle = b.id; f.grounded = false; f.foughtThisRound = false;
      if (b.airFormations.indexOf(f.id) < 0) b.airFormations.push(f.id);
      if (n > 0) log(st, f.name + ' 进入 ' + st.regions[b.regionId].name + ' 的战术战场', { type: 'battle', side: f.side, regionId: b.regionId });
    });
  }
  function endAirTurn(st) {
    st.formations.forEach(function (f) {
      if (!f.alive || !f.air || f.kind === 'angel') return;
      if (f.grounded) { f.loiter = f.maxLoiter; return; }
      if (!f.inBattle && friendlyAirfield(st, f.region, f.side)) { f.grounded = true; f.loiter = f.maxLoiter; return; }
      var dec = 1 + (f.foughtThisRound ? 1 : 0);
      f.loiter -= dec;
      if (f.loiter <= 0) {
        if (friendlyAirfield(st, f.region, f.side)) {
          // 在己方机场上空：降落，结束本次出击
          if (f.inBattle) removeAirFromBattle(st, f);
          f.grounded = true; f.loiter = f.maxLoiter;
          log(st, f.name + ' 滞空耗尽，降落在 ' + st.regions[f.region].name, { type: 'battle', side: f.side });
        } else {
          if (f.inBattle) {
            var b = st.battles.filter(function (x) { return x.id === f.inBattle; })[0];
            if (b) { SGB.removeFormation(b, f.id); var bi = b.airFormations.indexOf(f.id); if (bi >= 0) b.airFormations.splice(bi, 1); }
          }
          f.alive = false; f.inBattle = null;
          log(st, f.name + ' 滞空耗尽、未能返航，坠毁', { type: 'battle', side: f.side });
        }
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
  }
  function scoreRound(st) {
    updateOwnership(st);
    var gain = { concord: 0, apex: 0 };
    Object.keys(st.regions).forEach(function (rid) {
      var r = st.regions[rid], o = st.owner[rid];
      if (o && r.vp) gain[o] += r.vp;
    });
    st.vp.concord += gain.concord; st.vp.apex += gain.apex;
    log(st, '第' + st.round + '回合结束：黑棱帝国 ' + st.vp.concord + ' : ' + st.vp.apex + ' 高萌联合体（本回合据点 ' + gain.concord + ':' + gain.apex + '）', { type: 'vp' });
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
    aiTurn(st);
    createBattles(st);
    advanceBattles(st);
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
    // 测试/观战：玩家侧也用简单 AI 走一步；正常界面不调用。
    var side = st.playerSide;
    st.formations.slice().forEach(function (f) {
      if (!f.alive || f.side !== side || f.acted || f.inBattle) return;
      if (f.air) aiAirMove(st, f); else aiGroundMove(st, f);
    });
  }
  function describe(st, f) {
    var units = (SGB && SGB.baseContent ? SGB.baseContent().units : BASE.units);
    var out = [];
    Object.keys(f.roster || {}).forEach(function (tid) { out.push(((units[tid] && units[tid].name) || tid) + '×' + f.roster[tid]); });
    return out.join('、');
  }
  var api = {
    newGame: newGame, formationById: formationById, regionById: regionById, reachable: reachable, move: move, embark: embark,
    endTurn: endTurn, aiTurn: aiTurn, autoPlayer: autoPlayer, createBattles: createBattles, advanceBattles: advanceBattles,
    battleAt: battleAt, aliveGroundAt: aliveGroundAt, aliveAirAt: aliveAirAt, enemyGroundAt: enemyGroundAt,
    friendlyAirfield: friendlyAirfield, friendlyAirfields: friendlyAirfields, nearestAirfield: nearestAirfield,
    regionIndex: regionIndex, waterAdj: waterAdj, landAdjToWater: landAdjToWater, terrainCost: terrainCost, edgeCost: edgeCost,
    trainReachable: trainReachable, trainMove: trainMove, sabotageRail: sabotageRail, repairRail: repairRail, railAdjacent: railAdjacent, railStation: railStation,
    describe: describe, log: log,
    // 测试/调试用（界面不调用）：检验战残与滞空结算
    _applyTransportRule: applyTransportRule, _endAirTurn: endAirTurn, _applyRostersFromBattle: applyRostersFromBattle,
    _edgeCost: edgeCost, _terrainCost: terrainCost
  };
  root.SG = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);




