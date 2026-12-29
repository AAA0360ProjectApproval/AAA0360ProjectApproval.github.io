/* 星海推演 · 可视化编辑器（单位 / 规则 / 能力 / 想定只读）
 * 修改主内容 → 生成有效内容（停用技能不挂到单位）→ 替换 WG_CONTENT → 新对局生效；自动保存 localStorage。 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var doc = global.document;

  var st = UI.editor = {
    tab: 'units',        // units | rules | abilities | scenarios
    unitId: null,
    abilityId: null,
    scnId: null,
    filter: '',
    dirty: false,
    saveTimer: null
  };

  var EFFECTS = [
    { value: 'strike', label: 'strike · 范围打击' },
    { value: 'orbitalLaser', label: 'orbitalLaser · 轨道激光' },
    { value: 'blink', label: 'blink · 跃迁' },
    { value: 'heal', label: 'heal · 治疗自身' },
    { value: 'wreckPush', label: 'wreckPush · 推坠舰' },
    { value: 'launchFighter', label: 'launchFighter · 放飞空天战机' },
    { value: 'deployTurret', label: 'deployTurret · 布置自动炮塔' },
    { value: 'salvageCharge', label: 'salvageCharge · 废物利用充能' },
    { value: 'salvageTurret', label: 'salvageTurret · 旧废物利用' },
    { value: 'moveBoost', label: 'moveBoost · 开足马力' },
    { value: 'evasionBuff', label: 'evasionBuff · 过载机动（闪避加成）' },
    { value: 'rangeDebuff', label: 'rangeDebuff · 精神干扰（射程削弱）' },
    { value: 'markTarget', label: 'markTarget · 目标标记' },
    { value: 'restoreAP', label: 'restoreAP · 委以重任（回 AP）' },
    { value: 'sabotage', label: 'sabotage · 断点破坏' },
    { value: 'boardShip', label: 'boardShip · 跳帮' },
    { value: 'clearedShipStrike', label: 'clearedShipStrike · 清空舰冲地' },
    { value: 'trainRing', label: 'trainRing · 8号环轨' },
    { value: 'umbrella', label: 'umbrella · 35号高防' },
    { value: 'sermon', label: 'sermon · 52号传教/魅惑' },
    { value: 'teleportShot', label: 'teleportShot · 瞬移弹' },
    { value: 'repair', label: 'repair · 战地抢修（v0.69）' },
    { value: 'aim', label: 'aim · 瞄准（v0.73）' }
  ];
  var TARGETS = [
    { value: 'hex', label: 'hex · 格 / 落点' },
    { value: 'emptyHex', label: 'emptyHex · 空格' },
    { value: 'self', label: 'self · 自身' },
    { value: 'unit', label: 'unit · 敌方单位' },
    { value: 'ship', label: 'ship · 敌方战舰' },
    { value: 'objective', label: 'objective · 据点' }
  ];
  /* v0.68：技能编辑参数元数据（全部当前 effect 的字段；friendlyFireWhen/bonusVs/requiresWreckToken/ignoreInfantryCap 走原始 JSON） */
  var AB_CORE = ['name', 'desc', 'effect', 'apCost', 'cpCost', 'cooldown', 'target', 'usesPerRound', 'enabled'];
  var AB_RAW_ONLY = ['friendlyFireWhen', 'bonusVs', 'requiresWreckToken', 'ignoreInfantryCap'];
  var AB_ALREADY = {
    heal: ['heal', 'shield'],
    blink: ['range'],
    strike: ['targetArena', 'range', 'minRange', 'radius', 'damage', 'affects', 'addTerrain', 'terrainRadius', 'requiresOrbitalControl', 'groundOnly', 'targetDomains', 'damageByDistance'],
    orbitalLaser: ['targetArena', 'radius', 'duration', 'damageByDistance', 'affects', 'requiresOrbitalControl', 'targetDomains'],
    wreckPush: ['range', 'impactRadius', 'damage', 'terrainRadius', 'terrain', 'affects', 'requiresWreckAdjacent', 'wreckRange']
  };
  var AB_PARAMS = {
    strike: ['directRadius', 'targets', 'sourceArenaType', 'noOrbitalReaction', 'clearedShipOnly', 'selfDive', 'requiresAngel', 'angelRange', 'outOfTurn', 'requiresClearedShipAPZero'],
    orbitalLaser: ['range', 'minRange', 'damage', 'directRadius', 'impactRadius', 'terrainRadius', 'addTerrain', 'groundOnly', 'targets', 'sourceArenaType', 'noOrbitalReaction', 'clearedShipOnly', 'selfDive', 'requiresAngel', 'angelRange', 'outOfTurn', 'requiresClearedShipAPZero'],
    wreckPush: ['targetArena', 'minRange', 'radius', 'directRadius', 'addTerrain', 'damageByDistance', 'targetDomains', 'targets', 'requiresOrbitalControl', 'groundOnly', 'sourceArenaType', 'noOrbitalReaction', 'clearedShipOnly', 'selfDive', 'requiresAngel', 'angelRange', 'outOfTurn', 'requiresClearedShipAPZero'],
    evasionBuff: ['range', 'evasionBonus', 'durationRounds'],
    rangeDebuff: ['range', 'radius', 'rangeMultiplier', 'minWeaponRange', 'durationRounds', 'affects', 'targetArena'],
    markTarget: ['range', 'targets', 'markBonus', 'durationRounds', 'targetArena'],
    restoreAP: ['range', 'apGain', 'oncePerUnit'],
    sabotage: ['vp', 'range', 'targetArena'],
    boardShip: ['threshold', 'range', 'targetArena'],
    clearedShipStrike: ['targetArena', 'range', 'minRange', 'radius', 'damage', 'damageByDistance', 'directRadius', 'impactRadius', 'terrainRadius', 'terrain', 'addTerrain', 'targetDomains', 'targets', 'affects', 'requiresOrbitalControl', 'groundOnly', 'sourceArenaType', 'noOrbitalReaction', 'clearedShipOnly', 'selfDive', 'requiresAngel', 'angelRange', 'outOfTurn', 'requiresClearedShipAPZero'],
    deployTurret: ['range', 'minRange', 'groundOnly', 'targetTerrain', 'chargeCost'],
    salvageCharge: ['range', 'minRange', 'groundOnly', 'targetTerrain', 'chargeGain'],
    salvageTurret: ['range', 'minRange', 'groundOnly', 'targetTerrain'],
    launchFighter: ['usesPerRound'],
    moveBoost: ['moveAP', 'evasionBonus'],
    trainRing: ['radius', 'damage', 'durationRounds', 'affects'],
    umbrella: ['armorBonus', 'heal', 'hpRegen', 'durationRounds'],
    sermon: ['radius', 'armorBonus', 'durationRounds', 'charmDurationRounds', 'chargeBountyDurationRounds'],
    teleportShot: ['targetArena', 'range', 'targets', 'damage', 'ignoreShield', 'ignoreArmor'],
    repair: ['targetArena', 'range', 'minRange', 'heal', 'shield', 'targets'],
    aim: ['targetArena', 'range', 'minRange', 'targets', 'maxAltitude', 'weaponIndex', 'aimBonus', 'requiresArc', 'requiresLos']
  };
  var AB_LABELS = {
    range: '射程（格）', aimBonus: '瞄准命中加成', weaponIndex: '武器序号', maxAltitude: '对空高度上限', requiresArc: '需要射界', requiresLos: '需要视线', minRange: '最小射程', radius: '半径', damage: '伤害', directRadius: '直击半径', impactRadius: '冲击半径', terrainRadius: '地形半径',
    targetArena: '目标战场', targets: '目标领域（targets）', targetDomains: '目标领域限制（targetDomains）', affects: '影响对象', terrain: '生成地形（terrain）', addTerrain: '生成地形（addTerrain）', targetTerrain: '目标地形（targetTerrain）',
    sourceArenaType: '来源战场类型', requiresOrbitalControl: '需要轨道控制权', groundOnly: '仅地面战场', noOrbitalReaction: '不触发轨道反应', clearedShipOnly: '仅清空舰', selfDive: '自坠（selfDive）', requiresAngel: '需要天使', outOfTurn: '回合外可用', angelRange: '天使射程', requiresClearedShipAPZero: '清空舰 AP 0 才可用',
    durationRounds: '持续回合', charmDurationRounds: '魅惑持续回合', chargeBountyDurationRounds: '冲锋悬赏持续回合', armorBonus: '护甲加成', heal: '治疗', shield: '护盾', hpRegen: '每轮回血', markBonus: '标记命中加成', moveAP: '额外移动 AP', evasionBonus: '闪避加成', rangeMultiplier: '射程倍率', minWeaponRange: '最低武器射程', apGain: '获得 AP', oncePerUnit: '每单位一次', vp: 'VP', threshold: '跳帮阈值', chargeCost: '充能消耗', chargeGain: '充能获得', ignoreShield: '无视护盾', ignoreArmor: '无视护甲', usesPerRound: '每回合次数', duration: '持续回合（duration）'
  };
  var AB_BOOLS = ['requiresArc', 'requiresLos', 'requiresOrbitalControl', 'groundOnly', 'noOrbitalReaction', 'clearedShipOnly', 'selfDive', 'requiresAngel', 'outOfTurn', 'requiresClearedShipAPZero', 'requiresWreckAdjacent', 'oncePerUnit', 'ignoreShield', 'ignoreArmor'];
  var AB_NUMS = ['aimBonus', 'weaponIndex', 'maxAltitude', 'range', 'minRange', 'radius', 'damage', 'directRadius', 'impactRadius', 'terrainRadius', 'duration', 'durationRounds', 'charmDurationRounds', 'chargeBountyDurationRounds', 'armorBonus', 'heal', 'hpRegen', 'markBonus', 'moveAP', 'evasionBonus', 'rangeMultiplier', 'minWeaponRange', 'apGain', 'vp', 'threshold', 'chargeCost', 'chargeGain', 'usesPerRound', 'angelRange', 'wreckRange', 'shield'];
  var AFFECTS = [
    { value: 'enemies', label: 'enemies · 敌方单位' },
    { value: 'allies', label: 'allies · 友方单位' },
    { value: 'all', label: 'all · 所有单位' }
  ];
  var RULE_GROUPS = [
    {
      title: '行动与占格', icon: 'move',
      rows: [
        { key: 'baseAP', label: '每单位行动点（AP）', hint: '单位每次激活可用的行动点。移动、攻击、转向、警戒、技能都会消耗 AP。', type: 'num', min: 1, max: 6, unit: 'AP' },
        { key: 'stackingMode', label: '占格模式', hint: 'slots：按容量叠加；single：每格最多 1 个单位；unlimited：不限。', type: 'select', options: [{ id: 'slots', name: 'slots · 按容量' }, { id: 'single', name: 'single · 每格 1 个' }, { id: 'unlimited', name: 'unlimited · 不限' }] },
        { key: 'hexCapacity', label: '每格占格容量（同格容量权重）', hint: 'slots 模式下，一格最多容纳多少“占格”权重（v0.4 默认 7）。单位 size 1~7 是同一格内的容量权重，不是跨多格；棋子会按 size 放大。', type: 'num', min: 1, max: 10, unit: '格' },
        { key: 'airMaxAltitude', label: '最大高度层', hint: '空中单位可设置的高度上限（1～N），也决定单位编辑器中高度字段的上限。', type: 'num', min: 1, max: 5, unit: '层' },
        { key: 'activationLock', label: '一次激活锁定（activationLock，v0.72）', hint: '开启后（v0.72 内容）：普通单位一次激活用完；只有天使之羽可暂存分两次（暂存后保留 AP、先激活另一支己方单位、最多两次）；其他单位在当前激活未结束时不可行动/不可切换。旧内容缺省 false → 旧行为。', type: 'bool' },
        { key: 'strayFire', label: '误击（strayFire，v0.73）', hint: '开启后：直瞄非近战武器有未命中弹时，沿延长线误伤最近战舰（最多4格、−10命中、不结算范围/压制/过载；日志【误击】；误击击沉 VP 归对手）。旧内容缺省 false → 不触发。', type: 'bool' },
        { key: 'spaceBlocking', label: '太空阻挡（v0.72）', hint: '开启后：仅轨道/太空层，攻击者→目标锚点连线经过其他战舰单位（含裂星炮船/缴获舰）或舰骸 → 不可攻击；贴脸/相邻不受阻挡；旧“穿骸 −40”改为不可攻击。旧内容缺省 false → 旧规则。', type: 'bool' },
        { key: 'splashDecayDefault', label: '默认范围伤害衰减系数（%）', hint: 'v0.70：新范围规则开关（字符串，默认 50%）；武器没有单独 splashDecay 时用它从直击伤害推导各半径伤害；可写 30%、25%*x 等。', type: 'text', placeholder: '50%' },
      ]
    },
    {
      title: '射界与视线', icon: 'crosshair',
      rows: [
        { key: 'facingArcs', label: '启用朝向 / 射界', hint: '开启后武器只能攻击单位朝向 ± 射界内的目标；关闭则一律视为 360°。', type: 'bool' },
        { key: 'losEnabled', label: '启用视线阻挡', hint: '地形 blocksLos 会阻挡地面与地面单位之间的视线；曲射武器不受影响。', type: 'bool' },
        { key: 'coverPenalty', label: '掩体命中惩罚', hint: '目标地形每 1 级掩体，攻击命中率降低的百分点（无视掩体的武器不受影响）。', type: 'num', min: 0, max: 50, unit: '%' }
      ]
    },
    {
      title: '警戒与压制', icon: 'eye',
      rows: [
        { key: 'overwatchEnabled', label: '启用警戒', hint: '开启后单位可消耗 1 AP 进入警戒，在敌方进入射程时自动射击一次。', type: 'bool' },
        { key: 'overwatchPenalty', label: '警戒命中惩罚', hint: '警戒射击的命中率降低的百分点。', type: 'num', min: 0, max: 60, unit: '%' },
        { key: 'suppressionEnabled', label: '启用压制', hint: '命中后累积压制；压制会降低该单位下一次攻击的命中率。', type: 'bool' },
        { key: 'suppressionPenalty', label: '每点压制命中惩罚', hint: '每 1 点压制减少的命中率百分点。', type: 'num', min: 0, max: 30, unit: '%' },
        { key: 'suppressionDecay', label: '回合末压制衰减', hint: '每轮结束时，每个单位的压制值减少多少。', type: 'num', min: 0, max: 5, unit: '点' }
      ]
    },
    {
      title: '指挥点与增援', icon: 'zap',
      rows: [
        { key: 'cpPerRound', label: '每轮获得 CP', hint: '每方在每个轮次结束时获得的指挥点。', type: 'num', min: 0, max: 10, unit: 'CP' },
        { key: 'cpCap', label: 'CP 上限', hint: '每方最多持有的指挥点。', type: 'num', min: 0, max: 20, unit: 'CP' },
        { key: 'reinforceCP', label: '增援消耗 CP', hint: '在战区 / 战术层部署一名预备队员需要花费的 CP。', type: 'num', min: 0, max: 10, unit: 'CP' },
        { key: 'maxReinforcePerRound', label: '每轮增援次数上限', hint: '每方每轮最多增援多少次。', type: 'num', min: 0, max: 10, unit: '次' }
      ]
    },
    {
      title: '战果 VP / CP（v0.39）', icon: 'target',
      rows: [
        { key: 'vp.angelKill', label: '击杀天使之羽 VP', hint: '帝国击杀天使之羽给的 VP；v0.39 保持 1。', type: 'num', min: 0, max: 10, unit: 'VP' },
        { key: 'vp.ordinaryKillCP', label: '击杀普通合成人 CP', hint: '帝国击杀铁壁 / 灵能者 / 工程师给的 CP；v0.39 改为 0（取消；实际是 CP 不是 VP；旧值 1）。', type: 'num', min: 0, max: 10, unit: 'CP' }
      ]
    }
  ];

  function master() { return UI.masterContent; }
  function esc(s) { return UI.esc(s); }
  function attr(s) { return UI.attr(s); }
  function defaultRules() { return (UI.DEFAULT_CONTENT && UI.DEFAULT_CONTENT.rules) || {}; }
  function ruleGet(obj, key) {
    if (!obj) return undefined;
    var parts = String(key).split('.'), cur = obj;
    for (var i = 0; i < parts.length; i++) { if (cur == null) return undefined; cur = cur[parts[i]]; }
    return cur;
  }
  function rulePut(obj, key, val) {
    if (!obj) return;
    var parts = String(key).split('.'), cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
  }
  function ruleVal(key) {
    var m = master();
    if (m && m.rules) { var v = ruleGet(m.rules, key); if (v !== undefined) return v; }
    var d = defaultRules()[key];
    if (d !== undefined) return d;
    return ruleGet(defaultRules(), key);
  }
  /* v0.70：范围伤害衰减（编辑器；优先用引擎 WG.evalSplashDecay / fitSplashDecay，未就绪时用等价本地实现） */
  function splashEval(expr, x) {
    if (typeof WG !== 'undefined' && WG && typeof WG.evalSplashDecay === 'function') {
      try { var ev = WG.evalSplashDecay(expr, x); if (ev != null && isFinite(ev)) return Number(ev); } catch (e) {}
    }
    if (expr == null) return null;
    var raw = String(expr).trim(); if (!raw) return null;
    var js = raw.replace(/%/g, '').replace(/\^/g, '**');
    if (!/^[0-9xX+\-*/().\s*]+$/.test(js)) return null;
    try { var fn = new Function('x', 'return (' + js + ');'); var v = fn(Number(x)); if (v == null || !isFinite(v)) return null; return Number(v); } catch (e2) { return null; }
  }
  function splashValuesFrom(expr, direct, radius) {
    var D = Number(direct) || 0, R = Math.max(0, Math.min(5, Math.floor(Number(radius) || 0))), out = [];
    if (typeof WG !== 'undefined' && WG && typeof WG.evalSplashDecay === 'function') {
      try {
        var arr = [];
        for (var rr = 1; rr <= R; rr++) {
          var coef = WG.evalSplashDecay(expr, rr);
          if (coef == null || !isFinite(coef)) return null;
          arr.push(Math.max(0, Math.floor(D - rr * (Number(coef) / 100) * D + 1e-6)));
        }
        return arr;
      } catch (e) {}
    }
    for (var r = 1; r <= R; r++) {
      var c = splashEval(expr, r);
      if (c == null) return null;
      out.push(Math.max(0, Math.floor(D - r * (c / 100) * D + 1e-6)));
    }
    return out;
  }
  function splashFitLocal(values, direct) {
    if (typeof WG !== 'undefined' && WG && typeof WG.fitSplashDecay === 'function') {
      try { var f = WG.fitSplashDecay(values, direct); if (f) return f; } catch (e) {}
    }
    var D = Number(direct) || 0, vals = (values || []).map(Number);
    if (!(D > 0) || !vals.length || vals.some(function (v) { return !isFinite(v); })) return { ok: false, expr: null };
    var R = vals.length, ps = [];
    for (var r = 1; r <= R; r++) ps.push(((D - vals[r - 1]) / (r * D)) * 100);
    function fmt(n) { var q = Math.round(n * 1000) / 1000; return (q < 0 ? '-' : '') + Math.abs(q) + '%'; }
    function mkExpr(coefs) {
      var parts = [];
      for (var i = 0; i < coefs.length; i++) {
        var c = Math.round(coefs[i] * 1000) / 1000; if (c === 0) continue;
        var sign = parts.length ? (c < 0 ? '-' : '+') : (c < 0 ? '-' : '');
        var abs = Math.abs(c);
        var term = (i === 0) ? (abs + '%') : (abs + '%*' + (i === 1 ? 'x' : 'x^' + i));
        parts.push(sign + term);
      }
      return parts.length ? parts.join('') : '0%';
    }
    function solve(A, b) {
      var n = b.length, M = A.map(function (row, i) { return row.concat([b[i]]); });
      for (var c = 0; c < n; c++) {
        var piv = c; for (var r2 = c + 1; r2 < n; r2++) if (Math.abs(M[r2][c]) > Math.abs(M[piv][c])) piv = r2;
        if (Math.abs(M[piv][c]) < 1e-12) return null;
        var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
        for (var r3 = 0; r3 < n; r3++) { if (r3 === c) continue; var f2 = M[r3][c] / M[c][c]; for (var k2 = c; k2 <= n; k2++) M[r3][k2] -= f2 * M[c][k2]; }
      }
      return M.map(function (row, i2) { return row[n] / row[i2]; });
    }
    for (var deg = 0; deg <= 2 && deg < R; deg++) {
      var coefs = null;
      if (deg === 0) { var sum = 0; for (var a = 0; a < R; a++) sum += ps[a]; coefs = [sum / R]; }
      else {
        var n = deg + 1, A = [], b = [];
        for (var i = 0; i < n; i++) { A.push([]); for (var j = 0; j < n; j++) { var ssum = 0; for (var rr = 1; rr <= R; rr++) ssum += Math.pow(rr, i + j); A[i].push(ssum); } var bs = 0; for (var rr2 = 1; rr2 <= R; rr2++) bs += Math.pow(rr2, i) * ps[rr2 - 1]; b.push(bs); }
        coefs = solve(A, b);
      }
      if (!coefs) continue;
      var expr = mkExpr(coefs);
      var check = splashValuesFrom(expr, D, R);
      if (check && check.length === R && check.every(function (v, idx) { return v === vals[idx]; })) return { ok: true, expr: expr };
    }
    return { ok: false, expr: null };
  }
  function unitIds() { return Object.keys((master() && master().units) || {}); }
  function abilityIds() { return Object.keys((master() && master().abilities) || {}); }
  function scenarioIds() { return ((master() && master().scenarios) || []).map(function (s) { return s.id; }); }

  st.open = function (opts) {
    opts = opts || {};
    if (!UI.masterContent) { UI.toast('内容尚未加载，无法打开编辑器。', 'error'); return; }
    if (opts.tab) st.tab = opts.tab;
    if (['units', 'rules', 'abilities', 'scenarios'].indexOf(st.tab) < 0) st.tab = 'units';
    var ids = unitIds();
    if (!st.unitId || ids.indexOf(st.unitId) < 0) st.unitId = ids[0] || null;
    var aids = abilityIds();
    if (!st.abilityId || aids.indexOf(st.abilityId) < 0) st.abilityId = aids[0] || null;
    var sids = scenarioIds();
    if (!st.scnId || sids.indexOf(st.scnId) < 0) st.scnId = sids[0] || null;
    if (opts.id) {
      if (st.tab === 'units' && ids.indexOf(opts.id) >= 0) st.unitId = opts.id;
      if (st.tab === 'abilities' && aids.indexOf(opts.id) >= 0) st.abilityId = opts.id;
      if (st.tab === 'scenarios' && sids.indexOf(opts.id) >= 0) st.scnId = opts.id;
    }
    var overlay = UI.openModal({
      id: 'editor', size: 'full', className: 'modal-editor-overlay',
      html: '<div class="editor-shell">' + st.html() + '</div>',
      dismiss: false, closable: true,
      onClose: function () { st.flush(); if (typeof UI.renderAll === 'function') UI.renderAll(); }
    });
    overlay.addEventListener('click', st.onClick);
    overlay.addEventListener('input', st.onInput);
    overlay.addEventListener('change', st.onChange);
  };
  st.close = function () { st.flush(); UI.closeModal('editor'); };

  st.html = function () {
    var m = master();
    if (!m) return '<div class="ed-empty">内容未加载</div>';
    var tabs = [
      { id: 'units', label: '单位', icon: 'shield' },
      { id: 'rules', label: '规则', icon: 'sliders' },
      { id: 'abilities', label: '能力', icon: 'zap' },
      { id: 'scenarios', label: '想定（只读）', icon: 'flag' }
    ].map(function (t) {
      return '<button class="ed-tab' + (st.tab === t.id ? ' is-active' : '') + '" data-ed-tab="' + t.id + '">' + UI.icon(t.icon) + t.label + '</button>';
    }).join('');
    var saveState = '<span class="ed-save-state' + (st.dirty ? ' is-dirty' : '') + '"><span class="sdot"></span>' + (st.dirty ? '正在保存…' : (UI.contentMeta.source === 'local' ? '已保存到本机' : '当前为默认内容，修改后自动保存')) + '</span>';
    return '<div class="editor-head">' +
        '<div class="editor-title"><div class="m-icon">' + UI.icon('sliders') + '</div><div><h2>单位与规则编辑</h2><p>改完立即生效 · 新对局使用最新内容 · 当前对局不回溯</p></div></div>' +
        '<div class="ed-tabs">' + tabs + '</div>' +
        '<div class="editor-head-actions">' +
          saveState +
          '<button class="btn" data-ed-action="export" title="导出全部内容为 JSON 文件">' + UI.icon('download') + '导出 JSON</button>' +
          '<button class="btn" data-ed-action="import" title="从 JSON 文件导入内容">' + UI.icon('upload') + '导入 JSON</button>' +
          '<button class="btn" data-ed-action="reset" title="恢复为内置默认内容">' + UI.icon('refresh') + '恢复默认</button>' +
          '<button class="btn btn-primary" data-ed-action="close">' + UI.icon('check') + '完成</button>' +
        '</div>' +
      '</div>' +
      '<div class="ed-note-bar">' + UI.icon('info') + '所有改动会自动保存到本机浏览器，并立即用于<b>新对局</b>与<b>批量推演</b>；正在进行的对局使用开局时的内容，不会回溯。停用的技能会自动从所有单位身上移除（数据仍保留）。</div>' +
      '<input type="file" accept=".json,application/json" data-ed-file hidden>' +
      '<div class="editor-body">' +
        '<div class="editor-side">' + st.sideHtml() + '</div>' +
        '<div class="editor-main" data-ed-main>' + st.mainHtml() + '</div>' +
      '</div>';
  };

  st.sideHtml = function () {
    var m = master();
    if (!m) return '';
    var h = '';
    if (st.tab === 'units') {
      var filter = (st.filter || '').trim().toLowerCase();
      ['concord', 'apex', 'heaven', 'railway'].forEach(function (side) {
        var ids = unitIds().filter(function (id) { return m.units[id] && m.units[id].side === side; });
        ids = ids.filter(function (id) {
          if (!filter) return true;
          var u = m.units[id];
          return (id + ' ' + (u.name || '') + ' ' + (u.short || '') + ' ' + (u.role || '')).toLowerCase().indexOf(filter) >= 0;
        });
        h += '<div class="ed-group-title ' + side + '"><span class="sdot"></span>' + UI.esc(UI.sideName(side)) + ' · ' + ids.length + '</div>';
        ids.forEach(function (id) {
          var u = m.units[id];
          h += '<button class="ed-item' + (id === st.unitId ? ' is-active' : '') + '" data-ed-unit="' + attr(id) + '">' +
            '<span class="ed-short ' + side + '">' + esc(u.short || (u.name || '?').slice(0, 1)) + '</span>' +
            '<span class="ed-name">' + esc(u.name || id) + '</span>' +
            '<span class="ed-meta">' + esc(UI.unitDomains(u).length > 1 ? (UI.unitDomains(u).length + '域') : UI.domainName(UI.unitForm(u))) + '</span>' +
          '</button>';
        });
        if (!ids.length && side === 'concord' && filter) { /* 空组不显示 */ }
      });
      if (!unitIds().length) h += '<div class="ed-empty">还没有单位</div>';
      return h;
    }
    if (st.tab === 'rules') {
      h += '<div class="editor-side-head"><span class="es-title">规则分组</span></div>';
      RULE_GROUPS.forEach(function (g, gi) {
        h += '<button class="ed-item" data-ed-scroll="ed-rule-g-' + gi + '">' + UI.icon(g.icon) + '<span class="ed-name">' + esc(g.title) + '</span><span class="ed-meta">' + g.rows.length + ' 项</span></button>';
      });
      h += '<div class="ed-group-title"><span class="sdot" style="background:var(--gold)"></span>地形（只读参考）</div>';
      Object.keys(m.terrains || {}).forEach(function (tid) {
        var t = m.terrains[tid];
        h += '<div class="ed-item" style="cursor:default"><span class="ed-short ab" style="background:' + attr(t.color || '#122536') + ';color:' + attr(t.ink || '#9ab') + '">' + esc((t.name || '?').slice(0, 1)) + '</span><span class="ed-name">' + esc(t.name || tid) + '</span><span class="ed-meta">移' + (t.moveCost != null ? t.moveCost : 1) + (t.cover ? ' 掩' + t.cover : '') + (t.blocksLaser ? ' 挡激光' : '') + '</span></div>';
      });
      h += '<div class="field-hint" style="padding:6px 4px">地形与地图在内容数据的 terrains / scenarios 中定义；本版可查看、不可在此修改。</div>';
      return h;
    }
    if (st.tab === 'abilities') {
      h += '<div class="editor-side-head"><span class="es-title">技能列表</span><button class="btn btn-xs" data-ed-action="add-ability">' + UI.icon('plus') + '新建</button></div>';
      abilityIds().forEach(function (id) {
        var ab = m.abilities[id];
        h += '<button class="ed-item' + (id === st.abilityId ? ' is-active' : '') + '" data-ed-ability="' + attr(id) + '">' +
          '<span class="ed-short ab">' + UI.icon('zap') + '</span>' +
          '<span class="ed-name">' + esc(ab.name || id) + '</span>' +
          (ab.enabled === false ? '<span class="ed-off">停用</span>' : '<span class="ed-meta">' + esc(ab.effect || '') + '</span>') +
        '</button>';
      });
      if (!abilityIds().length) h += '<div class="ed-empty">还没有技能</div>';
      return h;
    }
    if (st.tab === 'scenarios') {
      h += '<div class="editor-side-head"><span class="es-title">想定（只读）</span></div>';
      ((m.scenarios) || []).forEach(function (s, i) {
        h += '<button class="ed-item' + (s.id === st.scnId ? ' is-active' : '') + '" data-ed-scn="' + attr(s.id) + '">' +
          '<span class="ed-short ab">' + UI.icon(s.mode === 'orbit' ? 'orbit' : s.mode === 'linked' ? 'layers' : s.mode === 'theater' ? 'flag' : 'crosshair') + '</span>' +
          '<span class="ed-name">' + esc(s.name || s.id) + '</span><span class="ed-meta">' + esc(UI.modeName(s.mode)) + '</span>' +
        '</button>';
      });
      h += '<div class="field-hint" style="padding:8px 4px">想定与地图布局为只读；要改地图、据点或初始部署，请编辑 data/content 并重新生成 content.js。</div>';
      return h;
    }
    return h;
  };

  st.mainHtml = function () {
    if (st.tab === 'units') return st.unitMainHtml();
    if (st.tab === 'rules') return st.rulesMainHtml();
    if (st.tab === 'abilities') return st.abilityMainHtml();
    if (st.tab === 'scenarios') return st.scenarioMainHtml();
    return '';
  };

  /* ============================== 单位表单 ============================== */
  function field(opts) {
    var cls = 'field' + (opts.span ? ' span-' + opts.span : '');
    var control = '';
    if (opts.type === 'select') {
      control = '<select class="select" ' + (opts.attrs || '') + '>' + opts.options.map(function (o) {
        return '<option value="' + attr(o.value) + '"' + (String(o.value) === String(opts.value) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
    } else if (opts.type === 'textarea') {
      control = '<textarea class="textarea" rows="' + (opts.rows || 3) + '" ' + (opts.attrs || '') + '>' + esc(opts.value == null ? '' : opts.value) + '</textarea>';
    } else {
      control = '<input class="input" type="' + (opts.type || 'text') + '" value="' + attr(opts.value == null ? '' : opts.value) + '" ' + (opts.attrs || '') + '>';
    }
    return '<label class="' + cls + '"><span class="field-label">' + esc(opts.label) + (opts.hint ? '<span class="fh">' + esc(opts.hint) + '</span>' : '') + '</span>' + control + '</label>';
  }
  function numField(label, attrs, value, hint, span) {
    return field({ label: label, type: 'number', attrs: attrs, value: value, hint: hint, span: span });
  }
  function toggle(label, attrs, checked, hint) {
    return '<label class="switch"><input type="checkbox" ' + attrs + (checked ? ' checked' : '') + '><span class="tg"></span><span>' + esc(label) + (hint ? ' <span class="dim" style="font-size:10px">' + esc(hint) + '</span>' : '') + '</span></label>';
  }

  /* ============================== v0.5：footprint 形状编辑 ============================== */
  function _ensureFootprints(u) {
    if (!Array.isArray(u.footprints) || !u.footprints.length) {
      u.footprints = [{ name: '默认', cells: [[0, 0]] }];
      u.shape = 0;
    }
    u.footprints.forEach(function (sh, i) {
      if (!sh || typeof sh !== 'object') u.footprints[i] = sh = { name: '队形 ' + (i + 1), cells: [[0, 0]] };
      if (!sh.name) sh.name = '队形 ' + (i + 1);
      if (!Array.isArray(sh.cells) || !sh.cells.length) sh.cells = [[0, 0]];
      sh.cells = sh.cells.map(function (c) { return [Number(c[0]) || 0, Number(c[1]) || 0]; });
    });
    if (u.shape == null || !u.footprints[u.shape]) u.shape = 0;
    return u.footprints;
  }
  function _fpMiniHex(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 6; i++) { var a = Math.PI / 180 * (60 * i - 30); pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1)); }
    return pts.join(' ');
  }
  function _fpMiniGrid(shapes, curIdx) {
    var cur = shapes[curIdx] || shapes[0];
    var on = {};
    (cur.cells || []).forEach(function (c) { on[(Number(c[0]) || 0) + ',' + (Number(c[1]) || 0)] = 1; });
    var scale = 34, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, list = [];
    for (var dy = -3; dy <= 3; dy++) {
      for (var dx = -3; dx <= 3; dx++) {
        /* 形状 cells 是 axial (dq,dr)：用 axial→像素 画迷你网格 */
        var pxA = Math.sqrt(3) * (dx + dy / 2) * scale, pyA = 1.5 * dy * scale;
        var cx = pxA, cy = pyA;
        list.push({ dx: dx, dy: dy, cx: cx, cy: cy });
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
      }
    }
    var pad = 32;
    var vb = (minX - pad).toFixed(0) + ' ' + (minY - pad).toFixed(0) + ' ' + (maxX - minX + pad * 2).toFixed(0) + ' ' + (maxY - minY + pad * 2).toFixed(0);
    var R = 27;
    var html = '<svg class="fp-mini" viewBox="' + vb + '" role="img" aria-label="队形六角格">';
    list.forEach(function (c) {
      var k = c.dx + ',' + c.dy; var isOn = !!on[k]; var isAnchor = c.dx === 0 && c.dy === 0;
      var adj = !isOn && (cur.cells || []).some(function (cc) { return UI.axialAdjacent([Number(cc[0]) || 0, Number(cc[1]) || 0], [c.dx, c.dy]); });
      html += '<g class="fp-cell' + (isOn ? ' is-on' : '') + (isAnchor ? ' is-anchor' : '') + (adj ? ' is-adj' : '') + '" data-fp-cell="' + k + '">' +
        '<title>' + (isAnchor ? '锚点 ' : '') + '(' + c.dx + ',' + c.dy + ')' + (isOn ? ' · 已占格（点击移除）' : adj ? ' · 点击加入' : ' · 需与已有格相邻才能加入') + '</title>' +
        '<polygon points="' + _fpMiniHex(c.cx, c.cy, R) + '"/>' +
        (isAnchor ? '<text x="' + c.cx.toFixed(1) + '" y="' + (c.cy + 0.5).toFixed(1) + '" text-anchor="middle" dominant-baseline="central">锚</text>' : (isOn ? '<circle cx="' + c.cx.toFixed(1) + '" cy="' + c.cy.toFixed(1) + '" r="3.4"/>' : '')) +
        '</g>';
    });
    html += '</svg>';
    return html;
  }

  st.unitMainHtml = function () {
    var m = master();
    var id = st.unitId;
    var u = id && m.units[id];
    if (!u) return '<div class="ed-empty">从左侧选择一个单位开始编辑。</div>';
    var airMax = Math.max(1, Number(ruleVal('airMaxAltitude')) || 3);
    var h = '<div class="ed-main-head">' +
      '<div><h3><span data-ed-title-name>' + esc(u.name || id) + '</span> <span class="ed-id">' + esc(id) + '</span> <span class="chip ' + UI.sideClass(u.side) + '">' + esc(UI.sideName(u.side)) + '</span>' + (UI.unitDomains(u).length > 1 ? ' <span class="chip gold">多域 · ' + UI.unitDomains(u).length + '</span>' : '') + '</h3>' +
      '<p class="ed-desc">修改会立即保存，并用于之后开始的每一场新对局。「复制单位」会生成一个独立的副本，可在想定数据里引用。</p></div>' +
      '<div class="ed-main-head-actions"><button class="btn btn-sm" data-ed-action="dup-unit">' + UI.icon('copy') + '复制单位</button></div>' +
    '</div>';
    // 基本信息
    h += '<div class="form-grid">' +
      field({ label: '名称', span: 2, attrs: 'data-ed-field="name"', value: u.name || '' }) +
      field({ label: '代号（1–2 字符）', hint: '棋子上的字', attrs: 'data-ed-field="short" maxlength="2"', value: u.short || '' }) +
      field({ label: '定位', attrs: 'data-ed-field="role"', value: u.role || '' }) +
      field({ label: '阵营', type: 'select', attrs: 'data-ed-field="side"', value: u.side, options: [{ value: 'concord', label: '黑棱帝国（concord）' }, { value: 'apex', label: '高萌联合体（apex）' }, { value: 'heaven', label: '天堂航空（heaven）' }, { value: 'railway', label: '天堂铁路（railway）' }] }) +
      field({ label: '棋子颜色', hint: '可选，留空用默认', attrs: 'data-ed-field="color" placeholder="#38bdf8"', value: u.color || '' }) +
      field({ label: '描述', type: 'textarea', span: 4, rows: 2, attrs: 'data-ed-field="desc"', value: u.desc || '' }) +
    '</div>';
    // v0.5：占格形状 / 队形（真实跨格；size = 当前默认形状格数）
    var fpShapes = (Array.isArray(u.footprints) && u.footprints.length) ? u.footprints : [{ name: '默认', cells: [[0, 0]] }];
    if (st._shapeUnit !== id) { st._shapeUnit = id; st.shapeIndex = (u.shape != null && fpShapes[u.shape]) ? u.shape : 0; }
    if (st.shapeIndex == null || !fpShapes[st.shapeIndex]) st.shapeIndex = (u.shape != null && fpShapes[u.shape]) ? u.shape : 0;
    var fpCur = fpShapes[st.shapeIndex] || fpShapes[0];
    var fpDefault = (u.shape != null && fpShapes[u.shape]) ? u.shape : 0;
    h += '<div class="ed-section fp-section"><div class="ed-section-title"><h4>' + UI.icon('layers') + '占格形状 / 队形（footprints）</h4><span class="es-note">真实跨格：单位占用全部 cells；锚点 [0,0] = 单位位置；一格一单位</span></div>' +
      '<div class="fp-shapes">' + fpShapes.map(function (sh, i) {
        return '<button class="fp-shape' + (i === st.shapeIndex ? ' is-active' : '') + '" data-fp-shape="' + i + '">' + esc(sh.name || ('队形 ' + (i + 1))) + ' <span class="dim">' + (sh.cells || []).length + ' 格</span>' + (i === fpDefault ? ' <span class="fp-def">默认</span>' : '') + '</button>';
      }).join('') +
      '<button class="btn btn-xs" data-ed-action="fp-add-shape">' + UI.icon('plus') + '新增队形</button>' +
      '<button class="btn btn-xs btn-ghost" data-ed-action="fp-del-shape"' + (fpShapes.length <= 1 ? ' disabled' : '') + '>删除当前</button>' +
      '</div>' +
      '<div class="fp-row">' +
        field({ label: '队形名称', span: 2, attrs: 'data-ed-fp="name"', value: fpCur.name || '' }) +
        '<div class="field span-2"><span class="field-label">占格 / 人数</span><div class="fp-info"><b>' + (fpCur.cells || []).length + ' 格</b>' + (u.personnel != null ? ' · 步兵人数 <b>' + u.personnel + '</b>' : '') + ' · 默认队形 <b>' + esc(fpShapes[fpDefault].name || ('队形 ' + (fpDefault + 1))) + '</b> <button class="btn btn-xs btn-ghost" data-ed-action="fp-default">设为默认</button></div></div>' +
      '</div>' +
      '<div class="fp-editor"><div class="fp-grid-wrap">' + _fpMiniGrid(fpShapes, st.shapeIndex) + '</div>' +
      '<div class="fp-help">点击六角格增删：<b>必须含锚点 [0,0]、6 邻接连通</b>；<b>各队形格数可以不同</b>，改当前队形<b>不会动其它队形</b>。锚点 = 单位位置（射程 / 朝向 / 移动落点 / 技能中心按锚点）；占格 / AoE / 占点按当前队形的全部格子。默认队形用于新单位与内容 <code>size</code>；想定可用 shape 覆盖；切换队形时按该队形的格数占格/移动。</div></div>' +
    '</div>';
    // 战斗属性
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('shield') + '战斗属性</h4><span class="es-note">数值直接决定命中、伤害与生存</span></div><div class="form-grid">' +
      numField('生命 HP', 'data-ed-field="hp" data-ed-num="hp" min="1" max="999"', u.hp, '归零即被击毁', 1) +
      numField('护盾', 'data-ed-field="shield" data-ed-num="shield" min="0" max="999"', u.shield || 0, '先扣护盾再扣生命', 1) +
      numField('护盾回复', 'data-ed-field="shieldRegen" data-ed-num="shieldRegen" min="0" max="50"', u.shieldRegen || 0, '每轮结束恢复', 1) +
      numField('护甲', 'data-ed-field="armor" data-ed-num="armor" min="0" max="20"', u.armor || 0, '每击减少的伤害', 1) +
      numField('闪避', 'data-ed-field="evasion" data-ed-num="evasion" min="0" max="90"', u.evasion || 0, '降低对手命中率 %', 1) +
      numField('移动力', 'data-ed-field="move" data-ed-num="move" min="0" max="20"', u.move || 0, '每张移动消耗 1 AP', 1) +
      numField('初始充能（v0.35 / v0.69）', 'data-ed-field="initialCharges" data-ed-num="initialCharges" min="0" max="9"', u.initialCharges != null ? u.initialCharges : 0, '出场自带充能（工程师 v0.69 起 4 / 4）；其它单位 0', 1) +
      numField('充能上限（v0.35 / v0.69）', 'data-ed-field="maxCharges" data-ed-num="maxCharges" min="0" max="9"', u.maxCharges != null ? u.maxCharges : 0, '充能封顶（工程师 v0.69 起 4 / 4）', 1) +
      numField('机库（v0.36）', 'data-ed-field="hangar" data-ed-num="hangar" min="0" max="99"', u.hangar != null ? u.hangar : 0, '航母可放飞的空天战机数（初始 6）；放飞技能每次 −1', 1) +
      numField('击沉 VP（shipKillVP，v0.37）', 'data-ed-field="shipKillVP" data-ed-num="shipKillVP" min="0" max="9"', u.shipKillVP != null ? u.shipKillVP : 0, '被敌方击沉时给击沉方 +N VP（巡洋舰 3 / 航母 2 / 天谴者 1）；0 = 不给；不叠加 commandKill', 1) +
      numField('纠缠反应命中加成（entangleAccuracyBonus，v0.39）', 'data-ed-field="entangleAccuracyBonus" data-ed-num="entangleAccuracyBonus" min="0" max="60"', u.entangleAccuracyBonus != null ? u.entangleAccuracyBonus : 20, '机器人「纠缠」触发的高精度警戒射击命中加成（+20；机器人群 60→80；不吃警戒 −10）', 1) +
      numField('广域护盾盾容（wideShieldMax，v0.42）', 'data-ed-field="wideShieldMax" data-ed-num="wideShieldMax" min="0" max="999"', u.wideShieldMax != null ? u.wideShieldMax : 0, '陆行巡洋舰 40；0 = 无广域护盾；共享时与自身护盾同池', 1) +
      numField('广域护盾半径（wideShieldRadius，格）', 'data-ed-field="wideShieldRadius" data-ed-num="wideShieldRadius" min="0" max="9"', u.wideShieldRadius != null ? u.wideShieldRadius : 0, '保护范围（LC 占格半径；陆行巡洋舰 3）', 1) +
      field({ label: '广域护盾与自身护盾共用（wideShieldShared）', span: 2, type: 'select', attrs: 'data-ed-wide-shared', value: (u.wideShieldShared != null ? u.wideShieldShared : (UI.gUnitDef(u) || {}).wideShieldShared) ? 'true' : 'false', options: [{ value: 'false', label: '否（旧独立 wideShield 40）' }, { value: 'true', label: '是（v0.42 共享池：池 = LC.shield；被动 0 AP；范围伤害额外削盾）' }] }) +
      numField('轨道力', 'data-ed-field="orbitPower" data-ed-num="orbitPower" min="0" max="30"', u.orbitPower || 0, '在轨道战场计入制轨权', 1) +
      numField('压制抗性', 'data-ed-field="suppressionResist" data-ed-num="suppressionResist" min="0" max="5"', u.suppressionResist || 0, '每次抵消的压制值', 1) +
      field({ label: '射界（度）', hint: 'facingArcs 开启时生效', type: 'select', attrs: 'data-ed-field="arc"', value: u.arc != null ? u.arc : 360, options: [{ value: '360', label: '360° · 全向' }, { value: '180', label: '180° · 前方三向' }, { value: '120', label: '120° · 前方三向' }, { value: '60', label: '60° · 仅正前' }] }) +
      numField('高度（空中形态）', 'data-ed-field="altitude" data-ed-num="altitude" min="0" max="' + airMax + '"', u.altitude || 0, '进入空中形态时使用；1–' + airMax, 1) +
    '</div></div>';
    // 多域与转场（v0.2）
    var doms = UI.unitDomains(u);
    var curDom = UI.unitForm(u);
    var tr = UI.transitionOf(u);
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('layers') + '多域与转场</h4><span class="es-note">领域可多选（至少 1 个）；默认形态用于开局部署与增援</span></div>' +
      '<div class="ed-domain-checks">' + UI.DOMAIN_ORDER.map(function (dm) {
        var on = doms.indexOf(dm) >= 0;
        return '<label class="ed-domain-check' + (on ? ' is-on' : '') + '"><input type="checkbox" data-ed-domain="' + dm + '"' + (on ? ' checked' : '') + '><span><b>' + esc(UI.domainName(dm)) + '</b> <small>' + dm + '</small></span></label>';
      }).join('') + '</div>' +
      '<div class="form-grid" style="margin-top:10px">' +
        field({ label: '默认形态', hint: '部署 / 增援时使用', span: 2, type: 'select', attrs: 'data-ed-field="domain"', value: curDom, options: doms.map(function (dm) { return { value: dm, label: UI.domainName(dm) + '（' + dm + '）' }; }) }) +
        numField('转场 AP 消耗', 'data-ed-field="switchAPCost" data-ed-num="switchAPCost" min="0" max="6"', tr.switchAPCost, '每次转场', 1) +
        numField('空中每阶段 AP 惩罚', 'data-ed-field="airApPenalty" data-ed-num="airApPenalty" min="0" max="4"', tr.airApPenalty, undefined, 1) +
        field({ label: '击毁时生成坠舰', span: 2, type: 'select', attrs: 'data-ed-wreck', value: tr.wreckOnDeath === true ? 'true' : tr.wreckOnDeath === false ? 'false' : '', options: [{ value: '', label: '默认（仅纯太空单位坠舰）' }, { value: 'true', label: '总是坠舰' }, { value: 'false', label: '不坠舰' }] }) +
        '<div class="field span-2" style="justify-content:center"><label class="switch"><input type="checkbox" data-ed-field="rapidSwitch"' + (tr.rapidSwitch ? ' checked' : '') + '><span class="tg"></span><span>快速转场（可直接跨介质切换，不经空中）</span></label></div>' +
      '</div>' +
      '<div class="field-hint" style="margin-top:8px;line-height:1.7">' + esc(UI.transitionText(tr)) + '。未开启快速转场时只能沿 地面 ↔ 空中 ↔ 太空 逐级切换；跨战场（轨道 ↔ 地面战场）转场会结束本次激活。战斗属性里的「高度」用于进入空中形态；「轨道力」在轨道战场计入制轨权。</div>' +
    '</div>';
    // 围猎光环（v0.3）
    var auraDef = u.evasionAura || null;
    var auraOn = !!auraDef;
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('target') + '围猎光环</h4><span class="es-note">同战场、半径内的敌方单位有效闪避降低；多台叠加</span></div>' +
      '<div class="form-grid">' +
        '<div class="field span-2" style="justify-content:center">' + toggle('启用围猎光环', 'data-ed-aura-on', auraOn, '降低附近敌方闪避') + '</div>' +
        field({ label: '光环半径（格）', hint: auraOn ? '同战场距离 ≤ 半径' : '先启用围猎光环', type: 'number', attrs: 'data-ed-aura="radius" data-ed-num="radius" min="0" max="6"' + (auraOn ? '' : ' disabled'), value: auraDef && auraDef.radius != null ? auraDef.radius : 1, span: 1 }) +
        field({ label: '每台减闪避', hint: auraOn ? '命中结算时叠加' : '先启用围猎光环', type: 'number', attrs: 'data-ed-aura="penalty" data-ed-num="penalty" min="0" max="90"' + (auraOn ? '' : ' disabled'), value: auraDef && auraDef.penalty != null ? auraDef.penalty : 10, span: 1 }) +
      '</div>' +
      '<div class="field-hint" style="margin-top:8px;line-height:1.7">敌方单位在光环半径内时，有效闪避 = max(0, 闪避 − 所有光环 penalty 之和)；只影响命中率，不改变原始闪避，也不影响移动 / 占点。激光的「无掩体必中」不受此影响。关闭开关会移除 evasionAura 字段。</div>' +
    '</div>';
    // 特殊特性（v0.4）
    var deflectOn = !!u.deflectMissiles;
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('shield') + '特殊特性</h4><span class="es-note">刀劈导弹：导弹命中时直击伤害为 0，仅受范围伤害</span></div>' +
      '<div class="form-grid">' +
        '<div class="field span-2" style="justify-content:center">' + toggle('刀劈导弹（deflectMissiles）', 'data-ed-deflect', deflectOn, '未命中不触发；只影响导弹') + '</div>' +
        '<div class="field span-2" style="justify-content:center">' + toggle('轨道反应（orbitalReaction）', 'data-ed-reaction', !!u.orbitalReaction, '轨道伤害前按有效闪避远离中心；普通合成人无反应') + '</div>' +
        '<div class="field span-2" style="justify-content:center">' + toggle('指挥节点（commandNode）', 'data-ed-commandnode', !!u.commandNode, '本层指挥链核心；失去会触发命中惩罚/轨道禁用；可增派低层') + '</div>' +
        '<div class="field span-2" style="justify-content:center">' + toggle('旗舰（flagship）', 'data-ed-flagship', !!u.flagship, '联合体旗舰：被击沉后 Apex 全体命中 −8') + '</div>' +
      '<div class="field span-2" style="justify-content:center">' + toggle('免疫击退（knockbackImmune，v0.69）', 'data-ed-field="knockbackImmune"', !!u.knockbackImmune, '陆行巡洋舰：不会被击退移动；日志显示免疫击退') + '</div>' +
      '<div class="field span-2" style="justify-content:center">' + toggle('可抢修（repairable，v0.69）', 'data-ed-field="repairable"', !!u.repairable, '铁壁突击兵：工程师「战地抢修」可修复') + '</div>' +
      '<div class="field span-2" style="justify-content:center">' + toggle('空中载具（vehicle，v0.69）', 'data-ed-field="vehicle"', !!u.vehicle, '妖灵 / 拦截者：可被「战地抢修」修复（不能修舰船/建筑/其他步兵）') + '</div>' +
      '<div class="field span-2" style="justify-content:center">' + toggle('致命伤自动透支（overdrawOnLethal，v0.71）', 'data-ed-field="overdrawOnLethal"', !!u.overdrawOnLethal, '任意致命伤害自动发动透支：身体减半/AP−2/闪避减半；默认 false（旧内容只在 AK 路径触发）') + '</div>' +

      '<div class="field span-2" style="justify-content:center">' + toggle('可分次激活（splitActivation，v0.72）', 'data-ed-field="splitActivation"', !!u.splitActivation, '天使之羽：保留 AP 分两次激活（仅她）；其他单位默认 false；旧内容不启用') + '</div>' +      '</div>' +
      '<div class="field-hint" style="margin-top:8px;line-height:1.7">被 <code>missile:true</code> 的武器命中时：直击伤害变为 0、不造成直击压制；改为以该格为中心，对半径 <code>splashRadius</code>（默认 1）内所有单位各造成 <code>splash</code> 点范围伤害（含目标、友军、敌军；护盾/护甲照常）。未命中不触发；非导弹武器不受影响。</div>' +
    '</div>';
    // 武器
    var weapons = u.weapons || [];
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('sword') + '武器列表</h4><span class="es-note">每把武器每次激活可开火一次；命中率 = accuracy − 闪避 − 掩体 − 压制；激光在目标无掩体且无烟幕时必中；v0.33：枪数 / 段数（shots）可在本栏编辑（≥1 整数；1=单发；多段每段伤害=面板伤害）</span></div>';
    if (!weapons.length) h += '<div class="ed-empty">该单位没有武器。点击下方按钮添加第一把武器。</div>';
    weapons.forEach(function (w, wi) {
      var shotsNow = (w.shots != null && isFinite(Number(w.shots))) ? Math.max(1, Math.floor(Number(w.shots))) : 1;
      var splashR0 = (w.splashRadius != null && Math.floor(Number(w.splashRadius)) >= 1) ? Math.floor(Number(w.splashRadius)) : (Array.isArray(w.splashByRadius) ? w.splashByRadius.length : 0);
      var splashD0 = Number(w.damage) || 0;
      var splashDef0 = ruleVal('splashDecayDefault') || '50%';
      var splashVals0 = null;
      if (Array.isArray(w.splashByRadius)) splashVals0 = w.splashByRadius.slice();
      else if (w.splash != null && splashR0 >= 1) { splashVals0 = []; for (var sr0 = 1; sr0 <= splashR0; sr0++) splashVals0.push(Number(w.splash) || 0); }
      else if (w.splashRadius != null) splashVals0 = splashValuesFrom(w.splashDecay || splashDef0, splashD0, splashR0);
      var splashDecay0 = w.splashDecay || '';
      if (!splashDecay0 && Array.isArray(w.splashByRadius) && splashD0 > 0) { var fitInit = splashFitLocal(w.splashByRadius, splashD0); if (fitInit && fitInit.ok) splashDecay0 = fitInit.expr || ''; }
      var splashList0 = splashVals0 && splashVals0.length ? splashVals0.join('/') : '';
      var sdraft0 = (st.splashDraft && st.splashDraft[wi]) || null;
      if (sdraft0) { if (sdraft0.decay != null) splashDecay0 = sdraft0.decay; if (sdraft0.list != null) splashList0 = sdraft0.list; }
      h += '<div class="ed-weapon">' +
        '<div class="ed-weapon-head"><span class="wn">' + UI.icon('sword') + '武器 <b>' + (wi + 1) + '</b> · ' + esc(w.name || '未命名') + '</span>' +
        '<button class="btn btn-xs btn-ghost" data-ed-action="del-weapon" data-wi="' + wi + '" title="删除这把武器">' + UI.icon('trash') + '删除</button></div>' +
        '<div class="form-grid">' +
          field({ label: '名称', span: 2, attrs: 'data-wf="name" data-wi="' + wi + '"', value: w.name || '' }) +
          field({ label: '射程', attrs: 'data-wf="range" data-wi="' + wi + '" data-wf-num="range" min="0" max="99"', type: 'number', value: w.range != null ? w.range : 1 }) +
          field({ label: '最小射程', attrs: 'data-wf="minRange" data-wi="' + wi + '" data-wf-num="minRange" min="0" max="99"', type: 'number', value: w.minRange || 0 }) +
          field({ label: '抵近射程（closeRangeAccuracy.range；留空=自动）', hint: '留空=按通用规则自动；填值=自定义覆盖（自动：range=max(1,round(射程/4))；不适用于间射/近战/有最小射程武器；自动值不写入字段）', attrs: 'data-wf="crRange" data-wi="' + wi + '" data-wf-num="crRange" min="0" max="99" placeholder="自动"', type: 'number', value: (w.closeRangeAccuracy && w.closeRangeAccuracy.range != null) ? w.closeRangeAccuracy.range : '' }) +
          field({ label: '抵近命中加成（% / closeRangeAccuracy.bonus；留空=自动）', hint: '留空=按通用规则自动；填值=自定义覆盖（自动：bonus=clamp(round(20−(基础命中−40)×10/60),10,20)，40%→+20，100%→+10）', attrs: 'data-wf="crBonus" data-wi="' + wi + '" data-wf-num="crBonus" min="0" max="100" placeholder="自动"', type: 'number', value: (w.closeRangeAccuracy && w.closeRangeAccuracy.bonus != null) ? w.closeRangeAccuracy.bonus : '' }) +
          field({ label: '伤害', attrs: 'data-wf="damage" data-wi="' + wi + '" data-wf-num="damage" min="0" max="99"', type: 'number', value: w.damage || 0 }) +
          field({ label: '基础命中（%）', attrs: 'data-wf="accuracy" data-wi="' + wi + '" data-wf-num="accuracy" min="0" max="100"', type: 'number', value: w.accuracy || 0 }) +
          field({ label: '压制值', attrs: 'data-wf="suppression" data-wi="' + wi + '" data-wf-num="suppression" min="0" max="10"', type: 'number', value: w.suppression != null ? w.suppression : 1 }) +
          field({ label: '枪数 / 段数（多段武器）', hint: '≥1；1 = 单发；多段武器每段伤害 = 面板伤害；导弹 / 激光 / 天使歼击炮不拆段', attrs: 'data-wf="shots" data-wi="' + wi + '" data-wf-num="shots" min="1" step="1" placeholder="1"', type: 'number', value: shotsNow }) +
          field({ label: 'AP 消耗', attrs: 'data-wf="apCost" data-wi="' + wi + '" data-wf-num="apCost" min="0" max="6"', type: 'number', value: w.apCost != null ? w.apCost : 1 }) +
          field({ label: '对空高度上限', hint: '0 = 不能打空中目标', attrs: 'data-wf="maxAltitude" data-wi="' + wi + '" data-wf-num="maxAltitude" min="0" max="' + airMax + '"', type: 'number', value: w.maxAltitude || 0 }) +
          field({ label: '弹药', hint: '留空 = 无限；有限弹药整场累计', span: 2, attrs: 'data-wf="ammo" data-wi="' + wi + '" data-wf-num="ammo" min="0" max="99" placeholder="无限"', type: 'number', value: w.ammo != null ? w.ammo : '' }) +
          field({ label: '范围半径（splashRadius，1..5；0=无）', hint: 'v0.70：半径 R；各半径伤害按数组/系数推导；修改半径后点击「计算」同步', attrs: 'data-wf="splashRadius" data-wi="' + wi + '" data-wf-num="splashRadius" min="0" max="5" placeholder="1"', type: 'number', value: w.splashRadius != null ? w.splashRadius : '' }) +
          '<div class="field span-4 ed-splash-calc-field"><span class="field-label">范围伤害（v0.70：衰减系数 ⇄ 各半径溅射伤害；点击「计算」才生效）</span><div class="ed-splash-calc">' +
            '<div class="ed-splash-col"><label class="ed-splash-lbl">衰减系数（splashDecay；空 = 全局默认 ' + esc(splashDef0) + '）</label><input class="input" type="text" data-ed-splash="decay" data-wi="' + wi + '" value="' + attr(splashDecay0) + '" placeholder="如 30% / 25%*x / 20%+10%*x"></div>' +
            '<button class="btn btn-sm" type="button" data-ed-action="calc-splash" data-wi="' + wi + '">' + UI.icon('zap') + '计算</button>' +
            '<div class="ed-splash-col"><label class="ed-splash-lbl">各半径溅射伤害（splashByRadius，/ 或 , 分隔）</label><input class="input" type="text" data-ed-splash="list" data-wi="' + wi + '" value="' + attr(splashList0) + '" placeholder="如 7/4/1 或 5/0"></div>' +
          '</div><div class="field-hint">左→右：按当前半径 R 与直击 D 算各半径值；右→左：拟合常数/一次/二次并回填系数，拟合失败则系数留空；非法输入会提示且不改数据。</div></div>' +
          numField('转向命中惩罚（turnPenalty，v0.73；仅本武器）', 'data-wf="turnPenalty" data-wi="' + wi + '" data-wf-num="turnPenalty" min="0" max="90" placeholder="0"', w.turnPenalty != null ? w.turnPenalty : '', '普通转向 −15 不连带；AK=30', 1) +
          field({ label: '后坐力（recoil）', hint: '开火后退格数；留空 = 无', attrs: 'data-wf="recoil" data-wi="' + wi + '" data-wf-num="recoil" min="0" max="4" placeholder="无"', type: 'number', value: w.recoil != null ? w.recoil : '' }) +
        '</div>' +
        '<div class="ed-targets"><span class="field-label">可打击领域</span>' + ['ground', 'air', 'space'].map(function (dom) {
          var on = (w.targets || ['ground']).indexOf(dom) >= 0;
          return '<label class="ed-target-check"><input type="checkbox" data-wf-name="targets" data-wf-target="' + dom + '" data-wi="' + wi + '"' + (on ? ' checked' : '') + '><span>' + esc(UI.domainName(dom)) + '（' + dom + '）</span></label>';
        }).join('') + '</div>' +
        '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:8px">' +
          toggle('曲射（无视视线与射界）', 'data-wf-bool="indirect" data-wi="' + wi + '"', !!w.indirect) +
          toggle('无视掩体', 'data-wf-bool="ignoreCover" data-wi="' + wi + '"', !!w.ignoreCover) +
          toggle('激光武器', 'data-wf-bool="laser" data-wi="' + wi + '"', !!w.laser, '无掩体必中；烟幕内无法命中') +
          toggle('防空武器（antiAir）', 'data-wf-bool="antiAir" data-wi="' + wi + '"', !!w.antiAir, '专业防空标签；数值直接写在伤害上') +
          toggle('导弹（missile）', 'data-wf-bool="missile" data-wi="' + wi + '"', !!w.missile, '可被刀劈导弹：直击 0、仅范围伤害') +
          toggle('不可警戒（noOverwatch，v0.73）', 'data-wf-bool="noOverwatch" data-wi="' + wi + '"', !!w.noOverwatch, '该武器不参与警戒准备/自动警戒；同单位其他武器仍可警戒') +
          toggle('仅警戒（overwatchOnly，v0.36）', 'data-wf-bool="overwatchOnly" data-wi="' + wi + '"', !!w.overwatchOnly, '不能主动开火；只能警戒 / 永警戒 / 转场导弹拦截') +
      toggle('纠缠（entangle，v0.39）', 'data-wf-bool="entangle" data-wi="' + wi + '"', !!w.entangle, '命中后目标被纠缠；主动远离 → 机器人用远程武器高精度警戒射击（+20、不吃警戒 −10、每回合 1 次、顶替普通警戒）') +
        '</div>' +
        '<div class="ed-shots-hint dim" data-ed-shots-hint="' + wi + '" style="margin:6px 0 0;font-size:11px">枪数 = ' + shotsNow + '：每段 ' + (Number(w.damage) || 0) + ' 伤 × ' + shotsNow + ' 段' + (shotsNow === 1 ? '（单发）' : '（多段：每段独立掷命中 / 扣盾甲）') + '；枪数可在本栏直接修改（≥1 的整数；1 = 单发）。</div>' +
      '</div>';
    });
    h += '<button class="btn btn-sm" data-ed-action="add-weapon">' + UI.icon('plus') + '添加武器</button></div>';
    // 技能勾选
    var allAbs = abilityIds();
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('zap') + '技能</h4><span class="es-note">勾选该单位拥有的技能；停用的技能不会生效</span></div>';
    if (!allAbs.length) h += '<div class="ed-empty">内容中还没有技能，请到「能力」页新建。</div>';
    else {
      h += '<div class="ed-ab-checks">';
      allAbs.forEach(function (aid) {
        var ab = m.abilities[aid];
        var checked = (u.abilities || []).indexOf(aid) >= 0;
        h += '<label class="ed-ab-check' + (ab.enabled === false ? ' is-off' : '') + '"><input type="checkbox" data-ed-unit-ab="' + attr(aid) + '"' + (checked ? ' checked' : '') + '><span><b>' + esc(ab.name || aid) + (ab.enabled === false ? '<span class="off-tag">已停用</span>' : '') + '</b><span>' + esc(ab.desc || ab.effect || '') + '</span></span></label>';
      });
      h += '</div>';
    }
    h += '</div>';
    return h;
  };

  /* ============================== 规则表单 ============================== */
  st.rulesMainHtml = function () {
    var m = master();
    var h = '<div class="ed-main-head"><div><h3>' + UI.icon('sliders') + '全局规则</h3><p class="ed-desc">这些开关与数值决定整场对局的基础规则，改动对新对局立即生效。想定里的 <code>rules</code> 可以局部覆盖它们。</p></div>' +
      '<div class="ed-main-head-actions"><button class="btn btn-sm" data-ed-action="reset-rules">' + UI.icon('refresh') + '仅重置规则</button></div></div>';
    if (m.rules && Object.keys(m.rules).length !== Object.keys(defaultRules()).length) {
      h += '<div class="ed-note-bar warn" style="margin:0 0 12px">' + UI.icon('alert') + '当前规则项与默认内容不完全一致；缺失项会回落到引擎默认值。</div>';
    }
    RULE_GROUPS.forEach(function (g, gi) {
      h += '<div class="ed-rule-group" id="ed-rule-g-' + gi + '"><div class="ed-rule-group-title">' + UI.icon(g.icon) + g.title + '</div>';
      g.rows.forEach(function (r) {
        var v = ruleVal(r.key);
        var ctrl = '';
        if (r.type === 'bool') {
          ctrl = '<label class="switch"><input type="checkbox" data-ed-rule="' + r.key + '" data-ed-rule-type="bool"' + (v !== false ? ' checked' : '') + '><span class="tg"></span><span>' + (v !== false ? '开启' : '关闭') + '</span></label>';
        } else if (r.type === 'select') {
          ctrl = '<select class="select" data-ed-rule="' + r.key + '" data-ed-rule-type="select">' + r.options.map(function (o) {
            return '<option value="' + attr(o.id) + '"' + (o.id === v ? ' selected' : '') + '>' + esc(o.name) + '</option>';
          }).join('') + '</select>';
        } else if (r.type === 'text') {
          ctrl = '<input class="input" type="text" data-ed-rule="' + r.key + '" data-ed-rule-type="text" placeholder="' + attr(r.placeholder || '') + '" value="' + attr(v == null ? '' : v) + '">';
        } else if (r.type === 'text') {
          ctrl = '<input class="input" type="text" data-ed-rule="' + r.key + '" data-ed-rule-type="text" placeholder="' + attr(r.placeholder || '') + '" value="' + attr(v == null ? '' : v) + '">';
        } else {
          ctrl = '<input class="input" type="number" data-ed-rule="' + r.key + '" data-ed-rule-type="num" data-ed-num="' + r.key + '" min="' + r.min + '" max="' + r.max + '" value="' + attr(v == null ? '' : v) + '"><span class="unit-tag">' + esc(r.unit || '') + '</span>';
        }
        h += '<div class="rule-row"><div class="rl"><b>' + esc(r.label) + ' <span class="dim mono" style="font-size:10px;font-weight:400">' + r.key + '</span></b><p>' + esc(r.hint) + '</p></div><div class="rc">' + ctrl + '</div></div>';
      });
      h += '</div>';
    });
    h += '<div class="ed-note-bar" style="margin:6px 0 0">' + UI.icon('info') + '规则改动不影响引擎实现中的默认值（例如 suppression 上限固定为 5）；若想定自带 <code>rules</code>，想定值会覆盖这里的全局值。</div>';
    return h;
  };

  /* ============================== 能力表单 ============================== */
  st.abilityMainHtml = function () {
    var m = master();
    var id = st.abilityId;
    var ab = id && m.abilities[id];
    if (!ab) return '<div class="ed-empty">从左侧选择一个技能开始编辑，或点击「新建」。</div>';
    var enabled = ab.enabled !== false;
    var h = '<div class="ed-main-head">' +
      '<div><h3><span data-ed-title-name>' + esc(ab.name || id) + '</span> <span class="ed-id">' + esc(id) + '</span> ' + (enabled ? '<span class="chip ok">启用中</span>' : '<span class="chip danger">已停用</span>') + '</h3>' +
      '<p class="ed-desc">技能通过「单位 → 技能」勾选挂到单位身上。停用后所有单位都不再拥有它（原勾选会保留，重新启用后恢复）。</p></div>' +
      '<div class="ed-main-head-actions">' +
        '<button class="btn btn-sm" data-ed-action="toggle-ability">' + UI.icon(enabled ? 'minus' : 'check') + (enabled ? '停用' : '启用') + '</button>' +
        '<button class="btn btn-sm" data-ed-action="dup-ability">' + UI.icon('copy') + '复制为副本</button>' +
      '</div>' +
    '</div>';
    h += '<div class="form-grid">' +
      field({ label: '名称', span: 2, attrs: 'data-ed-ab-field="name"', value: ab.name || '' }) +
      field({ label: '效果类型', type: 'select', attrs: 'data-ed-ab-field="effect"', value: ab.effect || 'strike', options: EFFECTS }) +
      field({ label: '目标类型', type: 'select', attrs: 'data-ed-ab-field="target"', value: ab.target || (ab.effect === 'heal' ? 'self' : ab.effect === 'blink' ? 'emptyHex' : 'hex'), options: TARGETS }) +
      field({ label: 'AP 消耗', type: 'number', attrs: 'data-ed-ab-field="apCost" data-ed-num="apCost" min="0" max="6"', value: ab.apCost != null ? ab.apCost : 1 }) +
      field({ label: 'CP 消耗', type: 'number', attrs: 'data-ed-ab-field="cpCost" data-ed-num="cpCost" min="0" max="10"', value: ab.cpCost || 0 }) +
      field({ label: '冷却（轮）', hint: '0 = 无冷却', type: 'number', attrs: 'data-ed-ab-field="cooldown" data-ed-num="cooldown" min="0" max="20"', value: ab.cooldown || 0 }) +
field({ label: '每回合次数（usesPerRound）', hint: '0 / 留空 = 不限；v0.36：轨道轰炸 2、轨道激光 1、放飞空天战机 1', type: 'number', attrs: 'data-ed-ab-field="usesPerRound" data-ed-num="usesPerRound" min="0" max="20"', value: ab.usesPerRound != null ? ab.usesPerRound : '' }) +
      field({ label: '描述', type: 'textarea', span: 4, rows: 2, attrs: 'data-ed-ab-field="desc"', value: ab.desc || '' }) +
    '</div>';
    var eff = ab.effect || 'strike';
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('target') + '效果参数</h4><span class="es-note">只显示当前效果会用到的字段</span></div><div class="form-grid">';
    if (eff === 'heal') {
      h += numField('恢复生命', 'data-ed-ab-field="heal" data-ed-num="heal" min="0" max="999"', ab.heal || 0, '对自身生效', 1) +
           numField('恢复护盾', 'data-ed-ab-field="shield" data-ed-num="shield" min="0" max="999"', ab.shield || 0, '不超过护盾上限', 1);
    } else if (eff === 'blink') {
      h += numField('跃迁距离（格）', 'data-ed-ab-field="range" data-ed-num="range" min="0" max="99"', ab.range || 0, '只能落在空格', 1);
    } else if (eff === 'strike') {
      var anyG = ab.targetArena === 'anyGround';
      h += field({ label: '目标战场', type: 'select', attrs: 'data-ed-ab-field="targetArena"', value: anyG ? 'anyGround' : 'same', options: [{ value: 'same', label: 'same · 当前战场' }, { value: 'anyGround', label: 'anyGround · 任一地面战场（如轨道轰炸）' }] }) +
        numField('射程（格）', 'data-ed-ab-field="range" data-ed-num="range" min="0" max="99"', ab.range != null ? ab.range : 0, '选择落点的最大距离（anyGround 也生效）', 1) +
        numField('最小射程', 'data-ed-ab-field="minRange" data-ed-num="minRange" min="0" max="99"', ab.minRange || 0, '0 = 无限制', 1) +
        numField('效果半径', 'data-ed-ab-field="radius" data-ed-num="radius" min="0" max="5"', ab.radius != null ? ab.radius : 0, '落点周围多少格内的单位受影响', 1) +
        numField('伤害', 'data-ed-ab-field="damage" data-ed-num="damage" min="0" max="99"', ab.damage || 0, '先扣护盾再扣生命（受护甲减免）', 1) +
        field({ label: '影响对象', type: 'select', attrs: 'data-ed-ab-field="affects"', value: ab.affects || 'enemies', options: AFFECTS }) +
        field({ label: '生成地形', type: 'select', attrs: 'data-ed-ab-field="addTerrain"', value: ab.addTerrain || '', options: [{ value: '', label: '不改变地形' }].concat(Object.keys(m.terrains || {}).map(function (tid) { return { value: tid, label: (m.terrains[tid].name || tid) + '（' + tid + '）' }; })) }) +
        numField('地形半径', 'data-ed-ab-field="terrainRadius" data-ed-num="terrainRadius" min="0" max="5"', ab.terrainRadius != null ? ab.terrainRadius : 0, '0 = 只改中心格', 1) +
        '<div class="field span-2" style="justify-content:center">' + toggle('需要轨道控制权', 'data-ed-ab-bool="requiresOrbitalControl"', !!ab.requiresOrbitalControl, '（如轨道轰炸）') + '</div>' +
        '<div class="field span-2" style="justify-content:center">' + toggle('仅地面战场可用（groundOnly）', 'data-ed-ab-bool="groundOnly"', !!ab.groundOnly, '轨道 / 太空战场不可用') + '</div>' +
        '<div class="field span-4"><span class="field-label">目标领域限制（targetDomains；不勾选 = 不限制）</span><div class="ed-targets" style="margin-top:0;padding-top:0;border-top:0">' + ['ground', 'air', 'space'].map(function (dom) {
          var on = (ab.targetDomains || []).indexOf(dom) >= 0;
          return '<label class="ed-target-check"><input type="checkbox" data-ed-ab-targetdom="' + dom + '"' + (on ? ' checked' : '') + '><span>' + esc(UI.domainName(dom)) + '（' + dom + '）</span></label>';
        }).join('') + '</div><span class="field-hint">不勾选 = 不限制；只勾选「地面」= 只结算地面受击单位（空中的单位不吃这一击）。</span></div>' +
        field({ label: '按距离伤害（damageByDistance）', hint: '逗号分隔：中心 / 环1 / 环2 …，如 32,20,12；留空 = 用「伤害」', span: 4, attrs: 'data-ed-ab-distance placeholder="32,20,12"', value: Array.isArray(ab.damageByDistance) ? ab.damageByDistance.join(', ') : '' }) +
        '<div class="field span-4"><span class="field-hint">v0.5：轨道齐射无差别（affects=all，友军也伤）、按距离衰减；不再有「对天使特攻 / 仅半径内有天使才误伤」。旧字段 if 存在会保留但不参与新引擎逻辑。</span></div>';
    } else if (eff === 'orbitalLaser') {
      var anyGL = ab.targetArena !== 'same';
      h += field({ label: '目标战场', type: 'select', attrs: 'data-ed-ab-field="targetArena"', value: anyGL ? 'anyGround' : 'same', options: [{ value: 'same', label: 'same · 当前战场' }, { value: 'anyGround', label: 'anyGround · 任一地面战场（如轨道激光）' }] }) +
        numField('效果半径', 'data-ed-ab-field="radius" data-ed-num="radius" min="0" max="5"', ab.radius != null ? ab.radius : 1, '锁定目标锚点周围一圈（默认 1）', 1) +
        numField('持续回合（duration）', 'data-ed-ab-field="duration" data-ed-num="duration" min="1" max="10"', ab.duration != null ? ab.duration : 3, '含施放当回合；之后每个轨道阶段开始结算一次', 1) +
        field({ label: '按距离伤害（damageByDistance）', hint: '中心 / 环1 …，如 12,4', span: 2, attrs: 'data-ed-ab-distance placeholder="12,4"', value: Array.isArray(ab.damageByDistance) ? ab.damageByDistance.join(', ') : '' }) +
        field({ label: '影响对象', type: 'select', attrs: 'data-ed-ab-field="affects"', value: ab.affects || 'all', options: AFFECTS }) +
        '<div class="field span-2" style="justify-content:center">' + toggle('需要轨道控制权', 'data-ed-ab-bool="requiresOrbitalControl"', !!ab.requiresOrbitalControl, '（如轨道激光）') + '</div>' +
        '<div class="field span-4"><span class="field-label">目标领域限制（targetDomains；不勾选 = 不限制）</span><div class="ed-targets" style="margin-top:0;padding-top:0;border-top:0">' + ['ground', 'air', 'space'].map(function (dom) {
          var on = (ab.targetDomains || []).indexOf(dom) >= 0;
          return '<label class="ed-target-check"><input type="checkbox" data-ed-ab-targetdom="' + dom + '"' + (on ? ' checked' : '') + '><span>' + esc(UI.domainName(dom)) + '（' + dom + '）</span></label>';
        }).join('') + '</div><span class="field-hint">轨道激光：选一个敌方地面单位所在格（锚点/任一格），锁定后追踪其锚点；目标死亡/离开地面/升空则光束结束；无差别（友军也伤）；施放时立即结算一次。</span></div>';
    } else if (eff === 'wreckPush') {
      h += numField('射程（格）', 'data-ed-ab-field="range" data-ed-num="range" min="0" max="99"', ab.range || 0, '在当前战场内选落点', 1) +
        numField('冲击半径', 'data-ed-ab-field="impactRadius" data-ed-num="impactRadius" min="0" max="5"', ab.impactRadius != null ? ab.impactRadius : 1, '对敌方造成伤害的范围', 1) +
        numField('伤害', 'data-ed-ab-field="damage" data-ed-num="damage" min="0" max="99"', ab.damage || 0, '对冲击半径内敌方单位', 1) +
        numField('地形半径', 'data-ed-ab-field="terrainRadius" data-ed-num="terrainRadius" min="0" max="5"', ab.terrainRadius != null ? ab.terrainRadius : 1, '生成地形范围', 1) +
        field({ label: '生成地形', type: 'select', attrs: 'data-ed-ab-field="terrain"', value: ab.terrain || 'wreck', options: Object.keys(m.terrains || {}).map(function (tid) { return { value: tid, label: (m.terrains[tid].name || tid) + '（' + tid + '）' }; }) }) +
        field({ label: '影响对象', type: 'select', attrs: 'data-ed-ab-field="affects"', value: ab.affects || 'enemies', options: AFFECTS }) +
        '<div class="field span-2" style="justify-content:center">' + toggle('需要相邻原地残骸（requiresWreckAdjacent，v0.40）', 'data-ed-ab-bool="requiresWreckAdjacent"', !!ab.requiresWreckAdjacent, '天使须与残骸同战场相邻（≤1 格）才能推；1 AP；残骸留在原地') + '</div>' +
        numField('残骸相邻范围（wreckRange）', 'data-ed-ab-field="wreckRange" data-ed-num="wreckRange" min="0" max="5"', ab.wreckRange != null ? ab.wreckRange : 1, '占格边缘距离 ≤ 此值才算相邻（默认 1）', 1) +
        (ab.requiresWreckToken ? '<div class="field span-4"><span class="field-hint">旧字段 <code>requiresWreckToken</code>（v0.8–v0.39 舰骸标记）仅旧内容兼容保留；v0.40 起隐藏、不再需要/显示（残骸留在原地，无标记）。</span></div>' : '') +
        '<div class="field span-2" style="justify-content:center"><span class="field-hint">v0.40：残骸留在原地（无标记、不自动坠）；须同战场相邻才能推；推后原地残骸消失；无相邻残骸时自动不可用。</span></div>';
    }
    /* v0.68：其余参数 + 全部 effect 的当前字段（通用字段；已渲染/核心/原始专用键排除） */
    var alreadyAb = (AB_ALREADY[eff] || []).slice();
    var declaredAb = (AB_PARAMS[eff] || []).slice();
    var derivedAb = [];
    Object.keys(m.abilities || {}).forEach(function (aid2) {
      var a2 = m.abilities[aid2];
      if (a2 && a2.effect === eff && aid2 !== id) Object.keys(a2).forEach(function (k2) { derivedAb.push(k2); });
    });
    var extraKeys = [];
    declaredAb.concat(derivedAb).forEach(function (k2) {
      if (AB_CORE.indexOf(k2) >= 0 || AB_RAW_ONLY.indexOf(k2) >= 0 || alreadyAb.indexOf(k2) >= 0 || extraKeys.indexOf(k2) >= 0) return;
      extraKeys.push(k2);
    });
    var terrainOptsAb = Object.keys(m.terrains || {}).map(function (tid) { return { value: tid, label: (m.terrains[tid].name || tid) + '（' + tid + '）' }; });
    extraKeys.forEach(function (k2) {
      var lbl2 = AB_LABELS[k2] || k2;
      var val2 = ab[k2];
      if (k2 === 'targets' || k2 === 'targetDomains') {
        var attr2 = k2 === 'targets' ? 'data-ed-ab-targets' : 'data-ed-ab-targetdom';
        var arr2 = Array.isArray(val2) ? val2 : [];
        h += '<div class="field span-4"><span class="field-label">' + esc(lbl2) + '（不勾选 = 不限制；targets = 可打击领域）</span><div class="ed-targets" style="margin-top:0;padding-top:0;border-top:0">' + ['ground', 'air', 'space'].map(function (dom2) {
          return '<label class="ed-target-check"><input type="checkbox" ' + attr2 + '="' + dom2 + '"' + (arr2.indexOf(dom2) >= 0 ? ' checked' : '') + '><span>' + esc(UI.domainName(dom2)) + '（' + dom2 + '）</span></label>';
        }).join('') + '</div></div>';
        return;
      }
      if (k2 === 'damageByDistance') {
        h += field({ label: lbl2 + '（按距离伤害）', hint: '逗号分隔：中心 / 环1 / 环2 …，如 12,4；留空 = 用「伤害」', span: 4, attrs: 'data-ed-ab-distance placeholder="12,4"', value: Array.isArray(val2) ? val2.join(', ') : '' });
        return;
      }
      if (k2 === 'affects') { h += field({ label: lbl2, type: 'select', attrs: 'data-ed-ab-field="affects"', value: val2 || 'enemies', options: AFFECTS }); return; }
      if (k2 === 'targetArena') { h += field({ label: lbl2, type: 'select', attrs: 'data-ed-ab-field="targetArena"', value: val2 || 'same', options: [{ value: 'same', label: 'same · 当前战场' }, { value: 'anyGround', label: 'anyGround · 任一地面战场' }] }); return; }
      if (k2 === 'sourceArenaType') { h += field({ label: lbl2, type: 'select', attrs: 'data-ed-ab-field="sourceArenaType"', value: val2 || '', options: [{ value: '', label: '（无限制）' }, { value: 'orbit', label: 'orbit · 轨道层' }, { value: 'theater', label: 'theater · 战区' }, { value: 'tactical', label: 'tactical · 战术层' }] }); return; }
      if (k2 === 'terrain' || k2 === 'addTerrain' || k2 === 'targetTerrain') {
        var top2 = (k2 === 'terrain') ? terrainOptsAb.slice() : [{ value: '', label: '（不限制 / 不改）' }].concat(terrainOptsAb);
        h += field({ label: lbl2, type: 'select', attrs: 'data-ed-ab-field="' + k2 + '"', value: val2 != null ? val2 : (k2 === 'terrain' ? 'wreck' : ''), options: top2 });
        return;
      }
      if (AB_BOOLS.indexOf(k2) >= 0 || typeof val2 === 'boolean') {
        h += '<div class="field span-2" style="justify-content:center">' + toggle(lbl2, 'data-ed-ab-bool="' + k2 + '"', !!val2, '') + '</div>';
        return;
      }
      if (AB_NUMS.indexOf(k2) >= 0 || typeof val2 === 'number') {
        h += numField(lbl2, 'data-ed-ab-field="' + k2 + '" data-ed-num="' + k2 + '" min="0" max="999"', val2 != null ? val2 : '', '', 1);
        return;
      }
      h += field({ label: lbl2, attrs: 'data-ed-ab-field="' + k2 + '"', value: val2 != null ? String(val2) : '' });
    });
    h += '</div></div>';
    var rawSnapAb = JSON.stringify(ab, null, 2);
    st._abRawSnap = rawSnapAb;
    h += '<div class="ed-section" data-ed-ab-raw-wrap><div class="ed-section-title"><h4>' + UI.icon('sliders') + '原始 JSON（高级）</h4><span class="es-note">整段技能对象；显式点击「应用 JSON」才生效（JSON.parse 校验；支持任意额外字段）</span></div>' +
      '<textarea class="input" data-ed-ab-raw rows="12" spellcheck="false" style="width:100%;min-height:190px;font-family:var(--mono);font-size:11px;line-height:1.5">' + esc(rawSnapAb) + '</textarea>' +
      '<div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn btn-sm" data-ed-action="apply-ab-raw">' + UI.icon('check') + '应用 JSON</button><span class="field-hint">解析失败或不是对象时会提示并保持原技能不变；应用后保留当前技能 id。</span></div></div>';
    h += '<div class="ed-note-bar" style="margin:14px 0 0">' + UI.icon('info') + 'v0.68：全部 21 个 effect 的参数均可见可改；friendlyFireWhen / bonusVs / requiresWreckToken / ignoreInfantryCap 等旧/稀疏字段仍通过上方「原始 JSON」编辑。冷却按轮结算。</div>';
    return h;
  };

  /* ============================== 想定只读 ============================== */
  st.scenarioMainHtml = function () {
    var m = master();
    var s = null;
    (m.scenarios || []).forEach(function (x) { if (x.id === st.scnId) s = x; });
    if (!s) return '<div class="ed-empty">从左侧选择一个想定查看。</div>';
    var camp = s.campaign || {};
    var h = '<div class="ed-main-head"><div><h3>' + esc(s.name || s.id) + ' <span class="ed-id">' + esc(s.id) + '</span> <span class="chip">' + esc(UI.modeName(s.mode)) + '</span> <span class="chip">' + esc(s.difficulty || '标准') + '</span></h3>' +
      '<p class="ed-desc">' + esc(s.desc || s.tagline || '') + '</p></div><div class="ed-main-head-actions"><span class="chip gold">只读</span></div></div>';
    h += '<div class="form-grid">' +
      '<div class="field"><span class="field-label">回合上限</span><div class="chip">' + (camp.maxRounds || '—') + ' 回合</div></div>' +
      '<div class="field"><span class="field-label">胜利点目标</span><div class="chip gold">' + (camp.vpToWin || '—') + ' VP</div></div>' +
      '<div class="field"><span class="field-label">起始 CP</span><div class="chip">黑棱 ' + ((camp.startCP && camp.startCP.concord) || 0) + ' · 高萌 ' + ((camp.startCP && camp.startCP.apex) || 0) + ' · 天堂 ' + ((camp.startCP && camp.startCP.heaven) || 0) + ' · 铁路 ' + ((camp.startCP && camp.startCP.railway) || 0) + '</div></div>' +
      '<div class="field"><span class="field-label">AI 默认风格</span><div class="chip">黑棱 ' + esc((camp.aiDoctrines && camp.aiDoctrines.concord) || '—') + ' · 高萌 ' + esc((camp.aiDoctrines && camp.aiDoctrines.apex) || '—') + ' · 天堂 ' + esc((camp.aiDoctrines && camp.aiDoctrines.heaven) || '—') + ' · 铁路 ' + esc((camp.aiDoctrines && camp.aiDoctrines.railway) || '—') + '</div></div>' +
    '</div>' +
    (s.factionSelect ? '<div class="ed-note-bar"><b>双方阵营可选</b>：' + esc((s.factionSelect.options || []).map(function (x) { return UI.sideName(x); }).join(' / ')) + '；默认 ' + esc((s.factionSelect.default || []).map(function (x) { return UI.sideName(x); }).join(' vs ')) + '（不可镜像；按选项分组建军，非固定编成）。</div>' : '');
    if (camp.reinforceRoutes) {
      h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('link') + '增援通道条件</h4><span class="es-note">联动战役中：控制对应据点的同时才能增援</span></div>';
      ['concord', 'apex'].forEach(function (side) {
        var r = camp.reinforceRoutes[side]; if (!r) return;
        var ra = s.arenas && s.arenas[r.arena];
        var obj = ra && (ra.objectives || []).filter(function (o) { return o.id === r.objective; })[0];
        h += '<div class="route-row"><span class="rname">' + esc(UI.sideName(side)) + '：' + esc(ra ? ra.name : r.arena) + ' · ' + esc(obj ? obj.name : r.objective) + '</span><span class="rres">' + esc(r.arena) + ' / ' + esc(r.objective) + '</span></div>';
      });
      h += '</div>';
    }
    h += '<div class="ed-section"><div class="ed-section-title"><h4>' + UI.icon('layers') + '战场与地图</h4><span class="es-note">地图字符由 terrains 的 char 映射</span></div>';
    Object.keys(s.arenas || {}).forEach(function (aid) {
      var a = s.arenas[aid];
      var sideCount = { concord: 0, apex: 0, heaven: 0, railway: 0 };
      (a.units || []).forEach(function (u) { var tpl = m.units[u.type]; if (tpl) sideCount[tpl.side] = (sideCount[tpl.side] || 0) + 1; });
      h += '<div class="ed-scn-card"><h4>' + UI.icon(a.type === 'orbit' ? 'orbit' : a.type === 'theater' ? 'flag' : 'crosshair') + esc(a.name || aid) + ' <span class="chip">' + esc(aid) + ' · ' + esc(UI.arenaTypeName(a.type)) + '</span> <span class="chip">' + a.width + '×' + a.height + '</span> <span class="chip">先手：' + esc(UI.sideName(a.initiative)) + '</span></h4>' +
        '<div class="st">初始单位：黑棱 ' + sideCount.concord + ' · 高萌 ' + sideCount.apex + ' · 天堂 ' + sideCount.heaven + ' · 铁路 ' + sideCount.railway + '。预备队：黑棱 ' + (((s.reserves || {}).concord) || []).length + ' · 高萌 ' + (((s.reserves || {}).apex) || []).length + ' · 天堂 ' + (((s.reserves || {}).heaven) || []).length + ' · 铁路 ' + (((s.reserves || {}).railway) || []).length + '。</div>' +
        '<div class="sm">' + (a.objectives || []).map(function (o) { return '<span class="chip gold">' + esc(o.name || o.id) + ' (' + o.x + ',' + o.y + ') · ' + (o.vp != null ? o.vp : 1) + ' VP</span>'; }).join('') + '</div>' +
        '<pre class="ed-maps">' + esc((a.map || []).join('\n')) + '</pre>' +
      '</div>';
    });
    h += '</div>';
    return h;
  };

  /* ============================== 数据更新 ============================== */
  st.markDirty = function () {
    st.dirty = true;
    var ind = UI.$('.ed-save-state');
    if (ind) { ind.classList.add('is-dirty'); ind.innerHTML = '<span class="sdot"></span>正在保存…'; }
    if (st.saveTimer) clearTimeout(st.saveTimer);
    st.saveTimer = setTimeout(function () { st.flush(); }, 260);
  };
  st.flush = function () {
    if (st.saveTimer) { clearTimeout(st.saveTimer); st.saveTimer = null; }
    st.dirty = false;
    if (!master()) return;
    UI.applyContent({ persist: true });
    var ind = UI.$('.ed-save-state');
    if (ind) {
      var ok = UI.contentMeta.source === 'local';
      ind.classList.remove('is-dirty');
      ind.innerHTML = '<span class="sdot"></span>' + (ok ? '已保存到本机' : '当前为默认内容，修改后自动保存');
    }
  };
  st.applyNow = function () {
    UI.applyContent({ persist: true });
    st.dirty = false;
  };
  st.clampNum = function (v, min, max) {
    v = Number(v);
    if (!isFinite(v)) return null;
    if (min != null && v < min) v = min;
    if (max != null && v > max) v = max;
    return v;
  };

  st.onInput = function (e) {
    var t = e.target; if (!t || !master()) return;
    var m = master();
    // 队形名称（v0.5）
    if (t.hasAttribute('data-ed-fp')) {
      var uFn = m.units[st.unitId]; if (!uFn) return;
      var shapesFn = _ensureFootprints(uFn);
      var curFn = shapesFn[st.shapeIndex] || shapesFn[0];
      if (curFn) curFn.name = t.value || '队形';
      st.markDirty(); return;
    }
    // 单位字段
    if (t.hasAttribute('data-ed-field')) {
      if (t.tagName === 'SELECT') return;
      if (t.type === 'checkbox') return; // 布尔开关在 change 里处理
      var u = m.units[st.unitId]; if (!u) return;
      var f = t.getAttribute('data-ed-field');
      var isNum = t.hasAttribute('data-ed-num');
      var val;
      if (isNum) { val = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max')); if (val == null) return; }
      else val = t.value;
      u[f] = val;
      if (f === 'name') st.syncName(u.name || st.unitId);
      st.markDirty(); return;
    }
    // 武器字段
    if (t.hasAttribute('data-wf')) {
      var u2 = m.units[st.unitId]; if (!u2) return;
      var wi = Number(t.getAttribute('data-wi'));
      var w = (u2.weapons || [])[wi]; if (!w) return;
      var wf = t.getAttribute('data-wf');
      if (wf === 'shots') {
        /* v0.33：枪数 / 段数（整数 ≥1；空 / 非数字不写入；0/负数 → 1；小数向下取整）；所有武器可见可改 */
        var rawS = String(t.value).trim();
        var curS = (w.shots != null && isFinite(Number(w.shots))) ? Math.max(1, Math.floor(Number(w.shots))) : 1;
        var hintS = UI.$('[data-ed-shots-hint="' + wi + '"]');
        if (rawS === '' || !isFinite(Number(rawS))) {
          if (hintS) hintS.textContent = '枪数必须是 ≥1 的整数；当前输入无效，未写入（保持 ' + curS + '；1 = 单发）';
          return;
        }
        var rawNumS = Number(rawS);
        var fixedS = Math.max(1, Math.floor(rawNumS));
        w.shots = fixedS;
        if (hintS) hintS.textContent = '枪数 = ' + fixedS + '：每段 ' + (Number(w.damage) || 0) + ' 伤 × ' + fixedS + ' 段' + (fixedS === 1 ? '（单发）' : '（多段：每段独立掷命中 / 扣盾甲）') + (fixedS !== rawNumS ? '（输入 ' + rawS + ' 已钳制为 ' + fixedS + '）' : '');
        st.markDirty(); return;
      }
      if (wf === 'crRange' || wf === 'crBonus') {
        /* v0.61：closeRangeAccuracy {range,bonus}；留空 = 删除该键；两键都空 = 删除整个字段；旧武器不写空字段 */
        var crKeyW = wf === 'crRange' ? 'range' : 'bonus';
        var rawCr = String(t.value).trim();
        if (rawCr === '') {
          if (w.closeRangeAccuracy) {
            try { delete w.closeRangeAccuracy[crKeyW]; } catch (e) { w.closeRangeAccuracy[crKeyW] = undefined; }
            if (Object.keys(w.closeRangeAccuracy).every(function (k) { return w.closeRangeAccuracy[k] == null; })) { try { delete w.closeRangeAccuracy; } catch (e2) { w.closeRangeAccuracy = undefined; } }
          }
          st.markDirty(); return;
        }
        var nvCr = st.clampNum(rawCr, '0', wf === 'crRange' ? '99' : '100');
        if (nvCr == null) return;
        if (!w.closeRangeAccuracy || typeof w.closeRangeAccuracy !== 'object') w.closeRangeAccuracy = {};
        w.closeRangeAccuracy[crKeyW] = Math.floor(nvCr);
        st.markDirty(); return;
      }
      if (wf === 'ammo') {
        /* 留空 = 无限；否则 0–99 的整数 */
        if (String(t.value).trim() === '') { try { delete w.ammo; } catch (e) { w.ammo = undefined; } }
        else { var avW = st.clampNum(t.value, '0', '99'); if (avW == null) return; w.ammo = Math.floor(avW); }
        st.markDirty(); return;
      }
      if (wf === 'turnPenalty') {
        if (String(t.value).trim() === '') { try { delete w.turnPenalty; } catch (eTp) { w.turnPenalty = undefined; } st.markDirty(); return; }
        var tpV = st.clampNum(t.value, '0', '90'); if (tpV == null) return; w.turnPenalty = Math.floor(tpV); st.markDirty(); return;
      }
      if (wf === 'splash' || wf === 'splashRadius' || wf === 'recoil') {
        /* 留空 / 0 = 不写该字段；保留未设置武器的字段干净 */
        if (String(t.value).trim() === '') { try { delete w[wf]; } catch (e) { w[wf] = undefined; } st.markDirty(); return; }
        var nvW = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max'));
        if (nvW == null) return;
        if ((wf === 'splash' || wf === 'recoil') && nvW === 0) { try { delete w[wf]; } catch (e) { w[wf] = undefined; } }
        else w[wf] = nvW;
        st.markDirty(); return;
      }
      var val2 = t.hasAttribute('data-wf-num') ? st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max')) : t.value;
      if (val2 == null) return;
      w[wf] = val2;
      if (wf === 'name') st.syncWeaponName(wi, val2);
      if (wf === 'damage') {
        var hintD = UI.$('[data-ed-shots-hint="' + wi + '"]');
        if (hintD) { var snD = (w.shots != null && isFinite(Number(w.shots))) ? Math.max(1, Math.floor(Number(w.shots))) : 1; hintD.textContent = '枪数 = ' + snD + '：每段 ' + (Number(w.damage) || 0) + ' 伤 × ' + snD + ' 段' + (snD === 1 ? '（单发）' : '（多段：每段独立掷命中 / 扣盾甲）') + '；枪数可在本栏直接修改（≥1 的整数；1 = 单发）。'; }
      }
      st.markDirty(); return;
    }
    // 围猎光环字段（v0.3）
    if (t.hasAttribute('data-ed-aura')) {
      var uAuraIn = m.units[st.unitId]; if (!uAuraIn || !uAuraIn.evasionAura) return;
      var aKeyIn = t.getAttribute('data-ed-aura');
      var aValIn = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max'));
      if (aValIn == null) return;
      uAuraIn.evasionAura[aKeyIn] = aValIn;
      st.markDirty(); return;
    }
    // 规则字段
    if (t.hasAttribute('data-ed-rule')) {
      if (!m.rules) m.rules = {};
      var key = t.getAttribute('data-ed-rule');
      var typ = t.getAttribute('data-ed-rule-type');
      if (typ !== 'num') return; // bool / select / text 在 change 里处理
      var nv = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max'));
      if (nv == null) return;
      rulePut(m.rules, key, nv);
      st.markDirty(); return;
    }
    if (t.hasAttribute('data-ed-splash')) {
      var sWi = Number(t.getAttribute('data-wi')); var sKind = t.getAttribute('data-ed-splash');
      st.splashDraft = st.splashDraft || {}; st.splashDraft[sWi] = st.splashDraft[sWi] || {};
      st.splashDraft[sWi][sKind] = t.value; st.splashLast = st.splashLast || {}; st.splashLast[sWi] = sKind; return;
    }
    // 能力字段
    if (t.hasAttribute('data-ed-ab-field')) {
      if (t.tagName === 'SELECT') return;
      var ab = m.abilities[st.abilityId]; if (!ab) return;
      var af = t.getAttribute('data-ed-ab-field');
      var isNum2 = t.hasAttribute('data-ed-num');
      var av;
      if (isNum2) { av = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max')); if (av == null) return; }
      else av = t.value;
      ab[af] = av;
      if (af === 'name') st.syncName(av || st.abilityId);
      st.markDirty(); return;
    }
  };

  st.syncName = function (name) {
    var el = UI.$('[data-ed-title-name]');
    if (el) el.textContent = name || '';
    var item = UI.$('.ed-item.is-active .ed-name');
    if (item) item.textContent = name || '';
  };
  st.syncWeaponName = function (wi, name) {
    var head = UI.$('.ed-weapon [data-wi="' + wi + '"]');
    // 更新该武器卡片标题（避免重绘）
    var cards = UI.$$('.ed-weapon');
    if (cards[wi]) {
      var wn = cards[wi].querySelector('.wn');
      if (wn) wn.innerHTML = UI.icon('sword') + '武器 <b>' + (wi + 1) + '</b> · ' + esc(name || '未命名');
    }
  };

  st.onChange = function (e) {
    var t = e.target; if (!t || !master()) return;
    var m = master();
    if (t.hasAttribute('data-ed-fp')) { st.flush(); st.render(); return; }
    // 单位 select / 武器 targets / 布尔
    if (t.hasAttribute('data-ed-field')) {
      var u = m.units[st.unitId]; if (!u) return;
      var f = t.getAttribute('data-ed-field');
      if (t.tagName === 'SELECT') {
        if (f === 'domain') {
          /* 默认形态：必须落在当前勾选的领域里；旧内容顺手补上 domains */
          var domsNow = UI.unitDomains(u);
          u.domains = domsNow.slice();
          if (domsNow.indexOf(t.value) < 0) t.value = domsNow[0];
          u.domain = t.value;
        } else {
          u[f] = t.value;
        }
        st.applyNow(); st.render(); return;
      }
      if (t.type === 'checkbox') {
        /* rapidSwitch 等布尔开关 */
        u[f] = t.checked;
        st.applyNow(); st.render(); return;
      }
      // text/number：input 已处理；失焦时把被夹取/空值回写成模型值，并立即保存
      t.value = u[f] == null ? '' : u[f];
      st.flush(); return;
    }
    if (t.hasAttribute('data-ed-domain')) {
      /* 多选领域（至少 1 个）；取消最后一个时提示并还原 */
      var uDom = m.units[st.unitId]; if (!uDom) return;
      var picked = [];
      UI.$$('[data-ed-domain]').forEach(function (b) {
        if (b.checked) { var dm = b.getAttribute('data-ed-domain'); if (UI.DOMAIN_ORDER.indexOf(dm) >= 0 && picked.indexOf(dm) < 0) picked.push(dm); }
      });
      picked.sort(function (a, b) { return UI.DOMAIN_ORDER.indexOf(a) - UI.DOMAIN_ORDER.indexOf(b); });
      if (!picked.length) {
        UI.toast('至少保留一个可作战领域（地面 / 空中 / 太空）。', 'warn');
        st.render();
        return;
      }
      uDom.domains = picked;
      if (picked.indexOf(uDom.domain) < 0) uDom.domain = picked[0];
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-wreck')) {
      /* 击毁是否产生坠舰：默认 / 总是 / 从不 */
      var uWk = m.units[st.unitId]; if (!uWk) return;
      if (t.value === 'true') uWk.wreckOnDeath = true;
      else if (t.value === 'false') uWk.wreckOnDeath = false;
      else { try { delete uWk.wreckOnDeath; } catch (e) { uWk.wreckOnDeath = undefined; } }
      st.applyNow(); return;
    }
    if (t.hasAttribute('data-ed-wide-shared')) {
      /* 广域护盾与自身护盾共用（v0.42） */
      var uWs = m.units[st.unitId]; if (!uWs) return;
      if (t.value === 'true') uWs.wideShieldShared = true;
      else { try { delete uWs.wideShieldShared; } catch (e) { uWs.wideShieldShared = undefined; } }
      st.applyNow(); return;
    }
    if (t.hasAttribute('data-ed-deflect')) {
      /* 刀劈导弹（deflectMissiles） */
      var uDef = m.units[st.unitId]; if (!uDef) return;
      if (t.checked) uDef.deflectMissiles = true;
      else { try { delete uDef.deflectMissiles; } catch (e) { uDef.deflectMissiles = undefined; } }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-reaction')) {
      /* 轨道反应（orbitalReaction） */
      var uRe = m.units[st.unitId]; if (!uRe) return;
      if (t.checked) uRe.orbitalReaction = true;
      else { try { delete uRe.orbitalReaction; } catch (e) { uRe.orbitalReaction = undefined; } }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-commandnode')) {
      var uCn = m.units[st.unitId]; if (!uCn) return;
      if (t.checked) uCn.commandNode = true;
      else { try { delete uCn.commandNode; } catch (e) { uCn.commandNode = undefined; } }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-flagship')) {
      var uFs = m.units[st.unitId]; if (!uFs) return;
      if (t.checked) uFs.flagship = true;
      else { try { delete uFs.flagship; } catch (e) { uFs.flagship = undefined; } }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-ab-targetdom')) {
      /* 技能目标领域限制：全不选或全选都视为不限制（删除字段） */
      var abT = m.abilities[st.abilityId]; if (!abT) return;
      var pickedT = [];
      UI.$$('[data-ed-ab-targetdom]').forEach(function (b) {
        if (b.checked) { var dmT = b.getAttribute('data-ed-ab-targetdom'); if (UI.DOMAIN_ORDER.indexOf(dmT) >= 0 && pickedT.indexOf(dmT) < 0) pickedT.push(dmT); }
      });
      pickedT.sort(function (a, b) { return UI.DOMAIN_ORDER.indexOf(a) - UI.DOMAIN_ORDER.indexOf(b); });
      if (!pickedT.length || pickedT.length === UI.DOMAIN_ORDER.length) { try { delete abT.targetDomains; } catch (e) { abT.targetDomains = undefined; } }
      else abT.targetDomains = pickedT;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-ab-targets')) {
      /* v0.68：技能 targets（可打击领域）复选框组 */
      var abTg = m.abilities[st.abilityId]; if (!abTg) return;
      var pickedTg = [];
      UI.$$('[data-ed-ab-targets]').forEach(function (b) {
        if (b.checked) { var dmTg = b.getAttribute('data-ed-ab-targets'); if (UI.DOMAIN_ORDER.indexOf(dmTg) >= 0 && pickedTg.indexOf(dmTg) < 0) pickedTg.push(dmTg); }
      });
      pickedTg.sort(function (a, b) { return UI.DOMAIN_ORDER.indexOf(a) - UI.DOMAIN_ORDER.indexOf(b); });
      if (!pickedTg.length) { try { delete abTg.targets; } catch (e) { abTg.targets = undefined; } }
      else abTg.targets = pickedTg;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-ab-distance')) {
      /* 按距离伤害：逗号分隔的数字数组（中心/环1/环2…） */
      var abD = m.abilities[st.abilityId]; if (!abD) return;
      var rawD = String(t.value || '').trim();
      if (!rawD) { try { delete abD.damageByDistance; } catch (e) { abD.damageByDistance = undefined; } st.applyNow(); st.render(); return; }
      var arrD = rawD.split(/[,，;；\s]+/).filter(function (x) { return x !== ''; }).map(Number);
      if (!arrD.length || arrD.some(function (n) { return !isFinite(n) || n < 0; })) { UI.toast('按距离伤害应为逗号分隔的非负数字（如 32,20,12）', 'warn'); st.render(); return; }
      abD.damageByDistance = arrD;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-ab-bonus')) {
      /* 对模板额外伤害：模板id:伤害，多个用逗号 */
      var abB = m.abilities[st.abilityId]; if (!abB) return;
      var rawB = String(t.value || '').trim();
      var mapB = {}, okB = true;
      if (rawB) {
        rawB.split(/[,，;；]/).forEach(function (part) {
          var seg = part.trim(); if (!seg) return;
          var mm = /^([A-Za-z0-9_\-]+)\s*[:：]\s*(-?\d+(?:\.\d+)?)$/.exec(seg);
          if (!mm) { okB = false; return; }
          mapB[mm[1]] = Number(mm[2]);
        });
      }
      if (!okB) { UI.toast('特攻加成格式应为「模板id:伤害」，多个用逗号分隔（例：apex_vanguard:12）', 'warn'); st.render(); return; }
      if (Object.keys(mapB).length) abB.bonusVs = mapB;
      else { try { delete abB.bonusVs; } catch (e) { abB.bonusVs = undefined; } }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-aura-on')) {
      /* 启用 / 关闭围猎光环（关闭会移除 evasionAura 字段） */
      var uAu = m.units[st.unitId]; if (!uAu) return;
      if (t.checked) {
        var oldA = uAu.evasionAura || {};
        uAu.evasionAura = { radius: oldA.radius != null ? oldA.radius : 1, penalty: oldA.penalty != null ? oldA.penalty : 10 };
      } else {
        try { delete uAu.evasionAura; } catch (e) { uAu.evasionAura = undefined; }
      }
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-aura')) {
      var uAuraC = m.units[st.unitId]; if (!uAuraC || !uAuraC.evasionAura) return;
      var aKeyC = t.getAttribute('data-ed-aura');
      t.value = uAuraC.evasionAura[aKeyC] == null ? '' : uAuraC.evasionAura[aKeyC];
      st.flush(); return;
    }
    if (t.hasAttribute('data-wf')) {
      var uW = m.units[st.unitId];
      var wiW = Number(t.getAttribute('data-wi'));
      var wW = uW && uW.weapons && uW.weapons[wiW];
      var wfW = t.getAttribute('data-wf');
      if (wW && wfW === 'shots') {
        /* 失焦 / change：把空值 / 非法值回显为模型中合法枪数（缺省 1），并更新提示 */
        var snW = (wW.shots != null && isFinite(Number(wW.shots))) ? Math.max(1, Math.floor(Number(wW.shots))) : 1;
        t.value = snW;
        var hintW = UI.$('[data-ed-shots-hint="' + wiW + '"]');
        if (hintW) hintW.textContent = '枪数 = ' + snW + '：每段 ' + (Number(wW.damage) || 0) + ' 伤 × ' + snW + ' 段' + (snW === 1 ? '（单发）' : '（多段：每段独立掷命中 / 扣盾甲）') + '；枪数可在本栏直接修改（≥1 的整数；1 = 单发）。';
        st.flush(); return;
      }
      if (wW && (wfW === 'crRange' || wfW === 'crBonus')) {
        var crKeyB = wfW === 'crRange' ? 'range' : 'bonus';
        t.value = (wW.closeRangeAccuracy && wW.closeRangeAccuracy[crKeyB] != null) ? wW.closeRangeAccuracy[crKeyB] : '';
        st.flush(); return;
      }
      if (wW) t.value = wW[wfW] == null ? '' : wW[wfW];
      st.flush(); return;
    }
    if (t.hasAttribute('data-wf-bool')) {
      var u3 = m.units[st.unitId]; if (!u3) return;
      var wi = Number(t.getAttribute('data-wi'));
      var w = (u3.weapons || [])[wi]; if (!w) return;
      w[t.getAttribute('data-wf-bool')] = t.checked;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-wf-name')) {
      var u4 = m.units[st.unitId]; if (!u4) return;
      var wi2 = Number(t.getAttribute('data-wi'));
      var w2 = (u4.weapons || [])[wi2]; if (!w2) return;
      var targets = w2.targets || [];
      var dom = t.getAttribute('data-wf-target');
      if (t.checked) { if (targets.indexOf(dom) < 0) targets.push(dom); }
      else targets = targets.filter(function (x) { return x !== dom; });
      w2.targets = targets;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-unit-ab')) {
      var u5 = m.units[st.unitId]; if (!u5) return;
      var aid = t.getAttribute('data-ed-unit-ab');
      var list = u5.abilities || [];
      if (t.checked) { if (list.indexOf(aid) < 0) list.push(aid); }
      else list = list.filter(function (x) { return x !== aid; });
      u5.abilities = list;
      st.applyNow(); st.flush(); return;
    }
    if (t.hasAttribute('data-ed-rule')) {
      if (!m.rules) m.rules = {};
      var key = t.getAttribute('data-ed-rule');
      var typ = t.getAttribute('data-ed-rule-type');
      if (typ === 'bool') { rulePut(m.rules, key, t.checked); st.applyNow(); st.render(); return; }
      if (typ === 'select') { rulePut(m.rules, key, t.value); st.applyNow(); st.render(); return; }
      if (typ === 'text') {
        var tv = String(t.value || '').trim();
        if (key === 'splashDecayDefault' && tv !== '' && splashEval(tv, 1) == null && splashEval(tv, 2) == null) { UI.toast('范围衰减系数表达式非法（如 30%、25%*x、20%+10%*x）；未保存', 'error', { duration: 3600 }); st.render(); return; }
        rulePut(m.rules, key, tv); st.applyNow(); st.render(); return;
      }
      t.value = ruleGet(m.rules, key) == null ? '' : ruleGet(m.rules, key);
      st.flush(); return;
    }
    if (t.hasAttribute('data-ed-ab-field')) {
      var ab = m.abilities[st.abilityId]; if (!ab) return;
      var af = t.getAttribute('data-ed-ab-field');
      if (t.tagName === 'SELECT') {
        ab[af] = t.value;
        if (af === 'friendlyFireWhen' && !t.value) { try { delete ab.friendlyFireWhen; } catch (e) { ab.friendlyFireWhen = undefined; } }
        // 切换效果时自动配对目标类型，并补齐必要默认值
        if (af === 'effect') {
          /* v0.68：全部 effect 的目标类型自动配对 */
          var targetMap = {
            heal: 'self', blink: 'emptyHex', strike: 'hex', wreckPush: 'hex', orbitalLaser: 'hex',
            launchFighter: 'self', deployTurret: 'hex', salvageCharge: 'hex', salvageTurret: 'hex',
            moveBoost: 'self', evasionBuff: 'self', rangeDebuff: 'self', markTarget: 'unit',
            restoreAP: 'self', sabotage: 'objective', boardShip: 'ship', clearedShipStrike: 'hex',
            trainRing: 'self', umbrella: 'self', sermon: 'self', teleportShot: 'unit', repair: 'unit', aim: 'unit'
          };
          if (targetMap[t.value]) ab.target = targetMap[t.value];
          if (t.value === 'strike' && ab.targetArena == null) ab.targetArena = 'same';
          if (t.value === 'wreckPush' && ab.terrain == null) ab.terrain = 'wreck';
          if (t.value === 'repair') {
            if (ab.targetArena == null) ab.targetArena = 'same';
            if (ab.range == null) ab.range = 2;
            if (ab.heal == null) ab.heal = 8;
            if (ab.shield == null) ab.shield = 6;
            if (ab.cooldown == null) ab.cooldown = 1;
          }
          if (t.value === 'orbitalLaser') {
            if (ab.targetArena == null) ab.targetArena = 'anyGround';
            if (ab.radius == null) ab.radius = 1;
            if (ab.duration == null) ab.duration = 3;
            if (!Array.isArray(ab.damageByDistance)) ab.damageByDistance = [12, 4];
            if (ab.affects == null) ab.affects = 'all';
            if (!Array.isArray(ab.targetDomains)) ab.targetDomains = ['ground'];
            if (ab.requiresOrbitalControl == null) ab.requiresOrbitalControl = true;
            if (ab.cpCost == null) ab.cpCost = 2;
            if (ab.cooldown == null) ab.cooldown = 2;
          }
        }
        if (ab.apCost == null) ab.apCost = 1;
        st.applyNow(); st.render(); return;
      }
      if (t.type === 'checkbox') { ab[af] = t.checked; st.applyNow(); st.render(); return; }
      /* v0.68：文本 / 数字 / textarea 的 change 也落盘（不依赖 input 事件） */
      var isNumAb2 = t.hasAttribute('data-ed-num');
      var av2;
      if (isNumAb2) { av2 = st.clampNum(t.value, t.getAttribute('min'), t.getAttribute('max')); if (av2 == null) return; }
      else av2 = t.value;
      ab[af] = av2;
      if (af === 'name') st.syncName(av2 || st.abilityId);
      st.applyNow(); return;
    }
    if (t.hasAttribute('data-ed-ab-bool')) {
      var ab2 = m.abilities[st.abilityId]; if (!ab2) return;
      ab2[t.getAttribute('data-ed-ab-bool')] = t.checked;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-file')) {
      var file = t.files && t.files[0]; if (!file) return;
      st.handleImportFile(file);
      t.value = '';
      return;
    }
  };

  st.onClick = function (e) {
    var t = e.target.closest ? e.target.closest('[data-ed-tab],[data-ed-unit],[data-ed-ability],[data-ed-scn],[data-ed-action],[data-ed-scroll],[data-fp-shape],[data-fp-cell]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-fp-shape')) {
      st.shapeIndex = Number(t.getAttribute('data-fp-shape')) || 0;
      st.render(); return;
    }
    if (t.hasAttribute('data-fp-cell')) {
      var mFp = master(); var uFp = mFp.units[st.unitId]; if (!uFp) return;
      var hadFp = Array.isArray(uFp.footprints) && uFp.footprints.length;
      var snapFp = hadFp ? JSON.stringify(uFp.footprints) : null;
      var shapeIdxFp = st.shapeIndex != null ? st.shapeIndex : (uFp.shape != null ? uFp.shape : 0);
      var shapesFp = _ensureFootprints(uFp);
      if (!shapesFp[shapeIdxFp]) shapeIdxFp = 0;
      var curFp = shapesFp[shapeIdxFp];
      var ppFp = t.getAttribute('data-fp-cell').split(','); var cxFp = Number(ppFp[0]) || 0, cyFp = Number(ppFp[1]) || 0;
      if (Math.abs(cxFp) > 3 || Math.abs(cyFp) > 3) return;
      var cellsFp = (curFp.cells || []).map(function (c) { return [Number(c[0]) || 0, Number(c[1]) || 0]; });
      var hasCell = cellsFp.some(function (c) { return c[0] === cxFp && c[1] === cyFp; });
      function revertFp() {
        if (hadFp) uFp.footprints = JSON.parse(snapFp);
        else { try { delete uFp.footprints; } catch (e) {} try { delete uFp.shape; } catch (e) {} }
        st.render();
      }
      if (hasCell) {
        if (cxFp === 0 && cyFp === 0) { UI.toast('锚点格 [0,0] 必须保留，不能移除', 'warn'); if (!hadFp) { try { delete uFp.footprints; } catch (e) {} try { delete uFp.shape; } catch (e) {} } else { uFp.footprints = JSON.parse(snapFp); } return; }
        cellsFp = cellsFp.filter(function (c) { return !(c[0] === cxFp && c[1] === cyFp); });
        if (!cellsFp.length || !UI.footprintInfo(cellsFp).ok) { UI.toast('移除后队形必须仍包含锚点且 6 邻接连通', 'warn'); revertFp(); return; }
      } else {
        var adjFp = cellsFp.some(function (c) { return UI.axialAdjacent(c, [cxFp, cyFp]); });
        if (!adjFp) { UI.toast('新增格必须与当前队形相邻（6 邻接）', 'warn'); if (!hadFp) { try { delete uFp.footprints; } catch (e) {} try { delete uFp.shape; } catch (e) {} } return; }
        cellsFp = cellsFp.concat([[cxFp, cyFp]]);
        if (!UI.footprintInfo(cellsFp).ok) { UI.toast('队形必须包含锚点且连通', 'warn'); revertFp(); return; }
      }
      curFp.cells = cellsFp;
      // v0.61 编辑器修复：只改当前队形，其它队形原样不动；各队形格数允许不同。
      // size 始终等于“默认队形”的格数（默认队形变了由 setDefaultShape 更新）；当前队形的实际占格由运行时按 footprint 取。
      if (uFp.shape == null || uFp.shape >= shapesFp.length) uFp.shape = shapeIdxFp;
      uFp.size = shapesFp[uFp.shape].cells.length;
      st.shapeIndex = shapeIdxFp;
      st.applyNow(); st.render(); return;
    }
    if (t.hasAttribute('data-ed-tab')) { st.flush(); st.tab = t.getAttribute('data-ed-tab'); st.render(); return; }
    if (t.hasAttribute('data-ed-unit')) { st.flush(); st.unitId = t.getAttribute('data-ed-unit'); st.tab = 'units'; st.render(); return; }
    if (t.hasAttribute('data-ed-ability')) { st.flush(); st.abilityId = t.getAttribute('data-ed-ability'); st.tab = 'abilities'; st.render(); return; }
    if (t.hasAttribute('data-ed-scn')) { st.flush(); st.scnId = t.getAttribute('data-ed-scn'); st.tab = 'scenarios'; st.render(); return; }
    if (t.hasAttribute('data-ed-scroll')) {
      var target = doc.getElementById(t.getAttribute('data-ed-scroll'));
      if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    var action = t.getAttribute('data-ed-action');
    switch (action) {
      case 'close': st.close(); return;
      case 'export': st.exportJson(); return;
      case 'import': { var inp = UI.$('[data-ed-file]'); if (inp) inp.click(); return; }
      case 'reset': st.resetDefault(); return;
      case 'dup-unit': st.dupUnit(); return;
      case 'add-weapon': st.addWeapon(); return;
      case 'del-weapon': st.delWeapon(Number(t.getAttribute('data-wi'))); return;
      case 'add-ability': st.addAbility(); return;
      case 'dup-ability': st.dupAbility(); return;
      case 'toggle-ability': st.toggleAbility(); return;
      case 'reset-rules': st.resetRules(); return;
      case 'fp-add-shape': st.addShape(); return;
      case 'fp-del-shape': st.delShape(); return;
      case 'fp-default': st.setDefaultShape(); return;
      case 'apply-ab-raw': st.applyAbilityRaw(); return;
      case 'calc-splash': st.calcSplash(Number(t.getAttribute('data-wi'))); return;
      default: return;
    }
  };

  st.render = function () {
    var overlay = UI.$('[data-modal-id="editor"]');
    if (!overlay) return;
    var oldMain = overlay.querySelector('[data-ed-main]');
    var mainTop = oldMain ? oldMain.scrollTop : 0;
    var oldSide = overlay.querySelector('.editor-side');
    var sideTop = oldSide ? oldSide.scrollTop : 0;
    var mb = overlay.querySelector('.modal-body');
    if (mb) mb.innerHTML = '<div class="editor-shell">' + st.html() + '</div>';
    var newMain = overlay.querySelector('[data-ed-main]');
    if (newMain) newMain.scrollTop = mainTop;
    var newSide = overlay.querySelector('.editor-side');
    if (newSide) newSide.scrollTop = sideTop;
  };

  /* ============================== 编辑动作 ============================== */
  st.addShape = function () {
    var u = master().units[st.unitId]; if (!u) return;
    var shapes = _ensureFootprints(u);
    var cur = shapes[st.shapeIndex] || shapes[0];
    var cells = (cur.cells || [[0, 0]]).map(function (c) { return [Number(c[0]) || 0, Number(c[1]) || 0]; });
    shapes.push({ name: '队形 ' + (shapes.length + 1), cells: cells });
    st.shapeIndex = shapes.length - 1;
    if (u.shape == null || u.shape >= shapes.length) u.shape = 0;
    // v0.61：size 永远跟默认队形格数（新队形复制当前队形，但默认队形不变，格数可能不同）
    u.size = shapes[u.shape].cells.length;
    st.applyNow(); st.render();
  };
  st.delShape = function () {
    var u = master().units[st.unitId]; if (!u) return;
    var shapes = _ensureFootprints(u);
    if (shapes.length <= 1) { UI.toast('至少保留一个队形', 'warn'); return; }
    var idx = st.shapeIndex != null ? st.shapeIndex : (u.shape || 0);
    if (!shapes[idx]) idx = 0;
    var def = (u.shape != null && shapes[u.shape]) ? u.shape : 0;
    shapes.splice(idx, 1);
    if (def > idx) def -= 1;
    if (def < 0 || def >= shapes.length) def = 0;
    u.shape = def;
    st.shapeIndex = Math.min(idx, shapes.length - 1);
    u.size = shapes[u.shape].cells.length;
    st.applyNow(); st.render();
  };
  st.setDefaultShape = function () {
    var u = master().units[st.unitId]; if (!u) return;
    var shapes = _ensureFootprints(u);
    var idx = st.shapeIndex != null ? st.shapeIndex : 0;
    if (!shapes[idx]) return;
    u.shape = idx;
    u.size = shapes[idx].cells.length;
    st.applyNow(); st.render();
  };
  st.dupUnit = function () {
    var m = master(); var u = m.units[st.unitId]; if (!u) return;
    var base = st.unitId + '_copy';
    var nid = base, n = 2;
    while (m.units[nid]) { nid = base + n; n++; }
    var copy = UI.clone(u);
    copy.name = (u.name || '单位') + '（副本）';
    m.units[nid] = copy;
    st.unitId = nid;
    st.applyNow();
    st.render();
    UI.toast('已复制为「' + copy.name + '」（' + nid + '）', 'ok');
  };
  st.addWeapon = function () {
    var u = master().units[st.unitId]; if (!u) return;
    if (!Array.isArray(u.weapons)) u.weapons = [];
    u.weapons.push({ name: '新武器', range: 4, minRange: 0, damage: 4, accuracy: 65, targets: ['ground'], maxAltitude: 0, indirect: false, apCost: 1, suppression: 1, ignoreCover: false });
    st.applyNow();
    st.render();
    // 滚动到新武器
    var cards = UI.$$('.ed-weapon');
    if (cards.length && cards[cards.length - 1].scrollIntoView) cards[cards.length - 1].scrollIntoView({ block: 'center' });
  };
  st.delWeapon = function (wi) {
    var u = master().units[st.unitId]; if (!u || !u.weapons) return;
    if (u.weapons.length <= 1) {
      UI.confirm({ title: '删除最后一把武器？', message: '这个单位将没有任何武器（不能攻击 / 警戒）。确定删除吗？', confirmText: '删除', danger: true }).then(function (ok) {
        if (!ok) return;
        u.weapons.splice(wi, 1);
        st.applyNow(); st.render();
      });
      return;
    }
    u.weapons.splice(wi, 1);
    st.applyNow(); st.render();
  };
  st.addAbility = function () {
    var m = master();
    var nid = 'ability_new', n = 2;
    while (m.abilities[nid]) { nid = 'ability_new' + n; n++; }
    m.abilities[nid] = {
      name: '新技能', desc: '对 4 格内一个半径 1 的区域造成 5 点伤害。',
      effect: 'strike', apCost: 1, cpCost: 0, cooldown: 1, target: 'hex', range: 4,
      radius: 1, affects: 'enemies', damage: 5
    };
    st.abilityId = nid; st.tab = 'abilities';
    st.applyNow();
    st.render();
    UI.toast('已新建技能「新技能」，可在单位页勾选给单位', 'ok');
  };
  st.dupAbility = function () {
    var m = master(); var ab = m.abilities[st.abilityId]; if (!ab) return;
    var base = st.abilityId + '_copy', nid = base, n = 2;
    while (m.abilities[nid]) { nid = base + n; n++; }
    var copy = UI.clone(ab);
    copy.name = (ab.name || '技能') + '·副本';
    copy.enabled = true;
    m.abilities[nid] = copy;
    st.abilityId = nid;
    st.applyNow();
    st.render();
    UI.toast('已复制为「' + copy.name + '」（' + nid + '）', 'ok');
  };
  st.toggleAbility = function () {
    var m = master(); var ab = m.abilities[st.abilityId]; if (!ab) return;
    ab.enabled = ab.enabled === false ? true : false;
    st.applyNow();
    st.render();
    UI.toast(ab.enabled === false ? '已停用「' + (ab.name || st.abilityId) + '」：新对局中不会生效' : '已启用「' + (ab.name || st.abilityId) + '」', 'ok');
  };
  st.resetRules = function () {
    var m = master();
    UI.confirm({ title: '仅重置规则？', message: '会把全局规则恢复为内置默认值，单位、技能与想定不受影响。', confirmText: '重置规则' }).then(function (ok) {
      if (!ok) return;
      m.rules = UI.clone(defaultRules());
      st.applyNow(); st.render();
      UI.toast('全局规则已恢复默认', 'ok');
    });
  };
  st.resetDefault = function () {
    if (!UI.DEFAULT_CONTENT) { UI.toast('没有可恢复的默认内容。', 'error'); return; }
    UI.confirm({ title: '恢复默认内容？', message: '会丢弃本机保存的全部自定义修改（单位、规则、技能），恢复为内置默认内容。建议先导出 JSON 备份。', confirmText: '恢复默认', danger: true }).then(function (ok) {
      if (!ok) return;
      UI.clearStoredContent();
      UI.masterContent = UI.clone(UI.DEFAULT_CONTENT);
      UI.contentMeta.source = 'default'; UI.contentMeta.savedAt = 0; UI.contentMeta.storedVersion = '';
      UI.content = UI.makeEffective(UI.masterContent);
      global.WG_CONTENT = UI.content;
      st.unitId = unitIds()[0] || null;
      st.abilityId = abilityIds()[0] || null;
      st.scnId = scenarioIds()[0] || null;
      st.render();
      UI.toast('已恢复默认内容', 'ok');
    });
  };
  st.exportJson = function () {
    st.flush();
    if (!UI.masterContent) return;
    var payload = { version: 1, app: '星海推演', exportedAt: new Date().toISOString(), content: UI.masterContent };
    var sc = UI.contentVersion(UI.masterContent) || 'ver';
    var ok = UI.download('星海推演-内容-' + sc + '-' + UI.nowStamp() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    if (ok) UI.toast('内容已导出（JSON）', 'ok');
  };
  st.handleImportFile = function (file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = null;
      try { parsed = JSON.parse(String(reader.result || '')); }
      catch (err) { UI.toast('导入失败：文件不是合法的 JSON。', 'error'); return; }
      var c = parsed && parsed.content ? parsed.content : parsed;
      if (!UI.isValidContent(c)) { UI.toast('导入失败：JSON 结构不符合内容格式（需要 units / abilities / terrains / rules / scenarios）。', 'error', { duration: 5500 }); return; }
      UI.confirm({ title: '导入内容？', message: '导入会<b>替换当前全部内容</b>（单位、规则、技能、想定），并覆盖本机保存的版本。是否继续？', confirmText: '导入并替换', danger: true }).then(function (ok) {
        if (!ok) return;
        var imported = UI.clone(c);
        if (!imported.rules) imported.rules = {};
        imported.rules = Object.assign({}, defaultRules(), imported.rules);
        if (!imported.meta) imported.meta = {};
        UI.masterContent = imported;
        st.unitId = unitIds()[0] || null;
        st.abilityId = abilityIds()[0] || null;
        st.scnId = scenarioIds()[0] || null;
        st.tab = 'units';
        st.applyNow();
        st.render();
        UI.toast('内容已导入并应用（新对局生效）', 'ok');
      });
    };
    reader.onerror = function () { UI.toast('读取文件失败。', 'error'); };
    reader.readAsText(file, 'utf-8');
  };

  /* v0.70：范围伤害双向计算 */
  st.calcSplash = function (wi) {
    var m = master(); var u = m && m.units && m.units[st.unitId]; var w = u && u.weapons && u.weapons[wi]; if (!w) return;
    var D = Number(w.damage) || 0;
    var decayEl = UI.$('[data-ed-splash="decay"][data-wi="' + wi + '"]'), listEl = UI.$('[data-ed-splash="list"][data-wi="' + wi + '"]');
    var last = (st.splashLast && st.splashLast[wi]) || 'decay';
    var defExpr = ruleVal('splashDecayDefault') || '50%';
    if (last === 'list') {
      var rawList = String((listEl && listEl.value) || '').trim();
      var parts = rawList ? rawList.split(/[\/,，;；\s]+/).filter(function (x) { return x !== ''; }) : [];
      if (!parts.length || parts.length > 5 || parts.some(function (x) { return !/^\d+$/.test(x); })) { UI.toast('各半径伤害应为 1..5 个非负整数，用 / 或 , 分隔（如 7/4/1）', 'error', { duration: 3600 }); return; }
      var vals = parts.map(Number);
      w.splashByRadius = vals; w.splashRadius = vals.length; w.splash = vals[0];
      var fitR = D > 0 ? splashFitLocal(vals, D) : { ok: false, expr: null };
      if (fitR && fitR.ok && fitR.expr) w.splashDecay = fitR.expr; else { try { delete w.splashDecay; } catch (e) { w.splashDecay = undefined; } }
      if (decayEl) decayEl.value = (fitR && fitR.ok && fitR.expr) ? fitR.expr : '';
      if (!fitR || !fitR.ok) UI.toast('拟合不出衰减系数（常数/一次/二次均不成立），系数栏留空', 'info', { duration: 2600 });
    } else {
      var expr = String((decayEl && decayEl.value) || '').trim() || defExpr;
      if (splashEval(expr, 1) == null && splashEval(expr, 2) == null) { UI.toast('衰减系数表达式非法（如 30%、25%*x、20%+10%*x）；未改动', 'error', { duration: 3600 }); return; }
      var R = Math.max(0, Math.min(5, Math.floor(Number(w.splashRadius) || 0)));
      if (R < 1) { UI.toast('请先填写范围半径（1..5）', 'warn', { duration: 2800 }); return; }
      var vals2 = splashValuesFrom(expr, D, R);
      if (!vals2 || vals2.length !== R) { UI.toast('衰减系数无法按当前半径计算；未改动', 'error', { duration: 3200 }); return; }
      w.splashByRadius = vals2; w.splash = vals2[0];
      if (String((decayEl && decayEl.value) || '').trim()) w.splashDecay = String(decayEl.value).trim(); else { try { delete w.splashDecay; } catch (e2) { w.splashDecay = undefined; } }
    }
    if (st.splashDraft) delete st.splashDraft[wi];
    st.applyNow(); st.render();
  };

  /* v0.70：范围伤害双向计算 */
  /* v0.68：原始 JSON 应用（校验 JSON / 对象 / 基本字段；保持 abilityId，不破坏其它技能） */
  st.applyAbilityRaw = function () {
    var m = master(); if (!m || !m.abilities) return;
    var ta = UI.$('[data-ed-ab-raw]'); if (!ta) return;
    if (st._abRawSnap != null && ta.value === st._abRawSnap) { UI.toast('原始 JSON 没有改动，未覆盖当前技能', 'info', { duration: 2400 }); return; }
    if (st._abRawSnap != null && st.abilityId != null && m.abilities[st.abilityId] && JSON.stringify(m.abilities[st.abilityId]) !== st._abRawSnap) UI.toast('提示：标签字段已改动，应用原始 JSON 将覆盖这些改动', 'warn', { duration: 3200 });
    var parsed;
    try { parsed = JSON.parse(ta.value); } catch (e) {
      UI.toast('原始 JSON 解析失败：' + ((e && e.message) || e) + '（未改动当前技能）', 'error', { duration: 4600 });
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      UI.toast('原始 JSON 必须是一个技能对象（不是数组 / 数字 / 字符串）；未改动当前技能', 'error', { duration: 4200 });
      return;
    }
    if (typeof parsed.name !== 'string' || !parsed.name.trim() || typeof parsed.effect !== 'string' || !parsed.effect.trim()) {
      UI.toast('技能对象至少需要字符串字段 name 与 effect；未改动当前技能', 'error', { duration: 4200 });
      return;
    }
    var aid = st.abilityId;
    if (!aid || !m.abilities[aid]) { UI.toast('当前没有选中的技能，未应用', 'warn'); return; }
    try { delete parsed.id; } catch (e2) {}
    m.abilities[aid] = parsed;
    st.applyNow();
    st.render();
    UI.toast('已应用原始 JSON 到技能「' + aid + '」', 'ok', { duration: 2400 });
  };

  // 供页面其他部分调用
  UI.editorOpen = function (opts) { st.open(opts); };

})(typeof window !== 'undefined' ? window : globalThis);
