/* 星海推演 · 规则说明（关键数字从当前内容/规则动态生成） */
(function (global) {
  'use strict';
  var UI = global.UI;

  var DEFAULTS = {
    baseAP: 2, stackingMode: 'slots', hexCapacity: 2, facingArcs: true, losEnabled: true, coverPenalty: 8,
    overwatchEnabled: true, overwatchPenalty: 10, suppressionEnabled: true, suppressionPenalty: 5, suppressionDecay: 1,
    crossfireSuppressionBonus: 0,
    airMaxAltitude: 3, cpPerRound: 2, cpCap: 6, reinforceCP: 1, maxReinforcePerRound: 1,
    moveAPCost: 1, shipFreeMoves: 1, adjacentRangedPenalty: 10, meleeMoveDiscount: 1, enemyPassCostMult: 2,
    splashOverlapBonus: 0.25
  };
  var STACK_NAMES = { slots: '按占格容量叠加', single: '每格最多 1 个单位', unlimited: '不限占格' };
  var EFFECT_NAMES = { strike: '范围打击', orbitalLaser: '轨道激光', blink: '跃迁', heal: '自我治疗', wreckPush: '推动坠舰', evasionBuff: '闪避增益（过载机动）', repair: '战地抢修', aim: '瞄准', salvageTurret: '废物利用（自动炮塔·旧）', deployTurret: '布置自动炮塔', salvageCharge: '废物利用（充能）', moveBoost: '开足马力（移动 AP / 闪避）', launchFighter: '放飞空天战机' };

  function rv(key) {
    var c = UI.content || UI.masterContent || {};
    if (c.rules && c.rules[key] !== undefined) return c.rules[key];
    return DEFAULTS[key];
  }
  function onOff(v) { return v === false ? '<b>关闭</b>' : '<b>开启</b>'; }

  function abilityCost(ab) {
    var parts = [];
    if (ab.apCost) parts.push(ab.apCost + ' AP');
    if (ab.cpCost) parts.push(ab.cpCost + ' CP');
    if (ab.cooldown) parts.push('冷却 ' + ab.cooldown + ' 轮');
    return parts.length ? parts.join(' · ') : '无消耗';
  }
  function abilityTargetText(ab) {
    if (ab.effect === 'heal') return '自身';
    if (ab.effect === 'evasionBuff' || ab.target === 'self') return '自身';
    if (ab.targetArena === 'anyGround') return '任一地面战场';
    if (ab.effect === 'blink') return (ab.range || 0) + ' 格内空格';
    var r = ab.range != null ? ab.range : '—';
    return r + ' 格内';
  }

  function content() {
    var c = UI.content || UI.masterContent;
    if (!c) return { meta: {}, rules: DEFAULTS, terrains: {}, abilities: {}, units: {}, scenarios: [] };
    return c;
  }

  UI.help = {
    open: function () {
      var overlay = UI.openModal({
        id: 'help', size: 'full', className: 'modal-help-overlay',
        html: '<div class="help-shell">' + UI.helpHtml() + '</div>',
        dismiss: true, closable: true
      });
      overlay.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('[data-help-close]')) { UI.closeModal('help'); return; }
        var j = e.target.closest ? e.target.closest('[data-help-jump]') : null;
        if (j) {
          e.preventDefault();
          var el = UI.$('#help-sec-' + j.getAttribute('data-help-jump'));
          if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
      });
    }
  };

  UI.helpHtml = function () {
    var c = content();
    var rules = c.rules || {};
    var terr = c.terrains || {};
    var listTerr = Object.keys(terr).map(function (id) { return terr[id]; });
    var abilities = c.abilities || {};
    var abIds = Object.keys(abilities);
    var baseAP = rv('baseAP');
    var cap = rv('hexCapacity');
    var stk = rv('stackingMode');
    var coverPenalty = rv('coverPenalty');
    var owPenalty = rv('overwatchPenalty');
    var supPenalty = rv('suppressionPenalty');
    var supDecay = rv('suppressionDecay');
    var airMax = rv('airMaxAltitude');
    var cpRound = rv('cpPerRound'), cpCap = rv('cpCap'), reinfCP = rv('reinforceCP'), reinfMax = rv('maxReinforcePerRound');
    var facing = rv('facingArcs') !== false, los = rv('losEnabled') !== false, ow = rv('overwatchEnabled') !== false, sup = rv('suppressionEnabled') !== false;
    /* v0.27：相邻远程惩罚 / 近战行动点 / 移动后折扣 / 穿敌倍率（从 content.rules 读取，缺省回退 DEFAULTS） */
    var angU27 = (c.units || {}).apex_vanguard || {};
    var angAP27 = angU27.ap != null ? Number(angU27.ap) : 4;
    var angMeleeW27 = (angU27.weapons || []).filter(function (w) { return w.melee === true || w.name === '近战攻击'; })[0] || {};
    var angMeleeAP27 = angMeleeW27.apCost != null ? Number(angMeleeW27.apCost) : 2;
    var angPass27 = angU27.passThroughEnemy === true;
    var adjRanged27 = Number(rv('adjacentRangedPenalty'));
    var meleeDisc27 = Number(rv('meleeMoveDiscount'));
    var passMult27 = Number(rv('enemyPassCostMult'));
    /* v0.28：防空导弹 / 转场警戒 / 过载机动（值以当前内容为准，缺省回退） */
    var aaU28 = (c.units || {}).concord_aa || {};
    var aaMis28 = (aaU28.weapons || []).filter(function (w) { return w.name === '防空导弹'; })[0] || {};
    var aaMisAcc28 = aaMis28.accuracy != null ? Number(aaMis28.accuracy) : 85;
    var aaMisRange28 = aaMis28.range != null ? Number(aaMis28.range) : 24;
    var aaMisSplash28 = aaMis28.splash != null ? Number(aaMis28.splash) : 5;
    var aaMisDmg28 = aaMis28.damage != null ? Number(aaMis28.damage) : 10;
    var ov28 = (c.abilities || {}).apex_overload || {};
    var ovName28 = ov28.name || '过载机动';
    var ovAp28 = ov28.apCost != null ? Number(ov28.apCost) : 2;
    var ovCd28 = ov28.cooldown != null ? Number(ov28.cooldown) : 2;
    var ovBonus28 = ov28.evasionBonus != null ? Number(ov28.evasionBonus) : 40;
    var ovDur28 = ov28.durationRounds != null ? Number(ov28.durationRounds) : 1;
    var angBaseEv28 = angU27.evasion != null ? Number(angU27.evasion) : 55;
    var ovBuffEv28 = angBaseEv28 + ovBonus28;
    /* v0.29：防空导弹武器级永警戒 / 速射高炮仍需开警戒 / 空中溅射 */
    var aaGun29 = (aaU28.weapons || []).filter(function (w) { return w.name === '速射高炮'; })[0] || {};
    var aaMisAlways29 = aaMis28.alwaysOverwatch === true;
    var aaGunAlways29 = aaGun29.alwaysOverwatch === true;
    /* v0.30：压制每层 −8 / 交叉额外压制 +2/+3/+4 / 轨道反应压制×8 */
    var supPen30 = Number(rv('suppressionPenalty'));
    if (!isFinite(supPen30) || supPen30 < 0) supPen30 = 5;
    var cfBonus30 = Number(rv('crossfireSuppressionBonus'));
    if (!isFinite(cfBonus30) || cfBonus30 < 0) cfBonus30 = 0;
    cfBonus30 = Math.floor(cfBonus30);
    var cfSuppTxt30 = (1 + cfBonus30) + '/' + (2 + cfBonus30) + '/' + (3 + cfBonus30);
    var cfSuppPlus30 = '+' + (1 + cfBonus30) + '/+' + (2 + cfBonus30) + '/+' + (3 + cfBonus30);
    var supMax30 = 5 * supPen30;
    var angDomEv30 = angU27.domainStats || {};
    var angEvG30 = (angDomEv30.ground && angDomEv30.ground.evasion != null) ? Number(angDomEv30.ground.evasion) : 55;
    var angEvA30 = (angDomEv30.air && angDomEv30.air.evasion != null) ? Number(angDomEv30.air.evasion) : 65;
    var angEvS30 = (angDomEv30.space && angDomEv30.space.evasion != null) ? Number(angDomEv30.space.evasion) : 75;
    /* v0.31：找回用户自定义（只读展示当前内容值；不改规则） */
    var u31 = c.units || {};
    var u31ang = u31.apex_vanguard || {};
    var u31bw = u31.apex_bulwark || {};
    var u31mg = u31.apex_mage || {};
    var u31fg = u31.concord_fighter || {};
    var u31sf = u31.concord_spacefighter || {};
    function wN31(id, idx) { var w = ((u31[id] || {}).weapons || [])[idx] || {}; return w.name || ''; }
    /* v0.32：普通范围伤害 / 重叠 +25% / 机器人步兵 / 借过一下 */
    var splBonus32 = Number(rv('splashOverlapBonus'));
    if (!isFinite(splBonus32) || splBonus32 < 0) splBonus32 = 0.25;
    var splPct32 = Math.round(splBonus32 * 100);
    var splOvTxt32 = [1, 2, 3, 7].map(function (n) { return '×' + (Math.round((1 + splBonus32 * (n - 1)) * 100) / 100); }).join(' / ');
    var robot32 = (c.units || {}).apex_robot || {};
    var passW32 = (u31ang.weapons || []).filter(function (w) { return w.passThrough === true; })[0] || {};
    /* v0.33：近战只打同层（melee:true 或 range≤1） */
    var meleeW33 = [];
    Object.keys(u31).forEach(function (uid) { (u31[uid].weapons || []).forEach(function (w) { if (w.melee === true || (w.range != null && Number(w.range) <= 1)) meleeW33.push({ unit: u31[uid].name || uid, w: w }); }); });
    var meleeNames33 = meleeW33.map(function (x) { return UI.esc(x.w.name || '?'); }).join(' / ');
    /* v0.34：找回编辑器改动 / 高萌工程师 / 废物利用 / 自动炮塔 */
    var eng34 = (c.units || {}).apex_commander || {};
    var turret34 = (c.units || {}).apex_salvage_turret || {};
    var sal34 = (c.abilities || {}).apex_salvage || {};
    var engW34 = (eng34.weapons || [])[0] || {};
    var turW34 = (turret34.weapons || [])[0] || {};
    /* v0.35：工程师充能 / 布置炮塔 / 废物利用充能 / 开足马力 / 炮塔 HP20 掩体 */
    var dep35 = (c.abilities || {}).apex_deploy_turret || {};
    var sal35 = (c.abilities || {}).apex_salvage || {};
    var thr35 = (c.abilities || {}).apex_full_throttle || {};
    /* v0.36 轨道轮：航母放飞 / 轨道轰炸 / 轨道激光 / 天谴者 */
    var carrier36 = (c.units || {}).concord_carrier || {};
    var harb36 = (c.units || {}).concord_harbinger || {};
    var harbW36 = (harb36.weapons || [])[0] || {};
    var strike36 = (c.abilities || {}).concord_orbital_strike || {};
    var laser36 = (c.abilities || {}).concord_orbital_laser || {};
    var launch36 = (c.abilities || {}).concord_launch_fighter || {};
    /* v0.36 历史快照（v0.37 已回调；帮助 51 节保持当时数字） */
    var strike36Hist = { name: '轨道轰炸', apCost: 1, cpCost: 0, usesPerRound: 2, targetArena: 'anyGround', radius: 2, damageByDistance: [32, 20, 12] };
    var laser36Hist = { name: '轨道激光', apCost: 2, cpCost: 1, usesPerRound: 1, duration: 3, damageByDistance: [12, 4] };
    /* v0.37：天谴者专享新技能 / 船击沉 VP / 旧船回原版 */
    var strike37 = (c.abilities || {}).concord_harbinger_bombard || {};
    var laser37 = (c.abilities || {}).concord_harbinger_laser || {};
    var strikeOld37 = (c.abilities || {}).concord_orbital_strike || {};
    var laserOld37 = (c.abilities || {}).concord_orbital_laser || {};
    var cruiser37 = (c.units || {}).concord_cruiser || {};
    var frigate37 = (c.units || {}).concord_frigate || {};
    var carrier37 = (c.units || {}).concord_carrier || {};
    var harb37 = (c.units || {}).concord_harbinger || {};

    var sections = [];
    function sec(id, icon, title, html) {
      sections.push({ id: id, icon: icon, title: title, html: html });
    }

    sec('overview', 'layers', '一、三层联动总览',
      '<p>《星海推演》是一场围绕同一场战役的三层六角格兵棋：<b>轨道层</b>、<b>战区层</b>、<b>战术层</b>。三层共享同一个回合、同一套 VP 与每方各自的 CP。</p>' +
      '<ul>' +
      '<li><b>轨道层（orbit）</b>：舰船在深空中对决，有朝向、射界与护盾。存活舰船<b>轨道力</b>之和更高的一方掌握制轨权，其舰船可对任一地面战场发动<b>轨道轰炸</b>。</li>' +
      '<li><b>战区层（theater）</b>：较大规模的地面战，决定己方的<b>增援通道</b>据点是否能守住，从而决定战术层能否补员。</li>' +
      '<li><b>战术层（tactical）</b>：小队级战斗，是占点、击杀与技能交锋的主战场。</li>' +
      '</ul>' +
      '<div class="help-callout">' + UI.icon('link') + '<div><b>三条联动链：</b>① 轨道控制 → 轨道轰炸；② 任意战舰被击毁 → 残骸：4 格内天使获得「舰骸标记」/ 坠舰进入待处理（未抓取则回合末随机坠落），天使之羽用「陨星之手」把整艘舰骸砸向指定地面格（直击 40 / 距离2 24 / 距离3 12，半径 3，无差别）；③ 战区控制增援通道据点 → 战术/战区层可花 CP 让预备队入场。</div></div>' +
      '<p>每个战场在每轮中按想定里 <code>arenas</code> 的顺序依次进入「阶段」（例如轨道 → 战区 → 战术）。只有当前阶段的战场可以行动。</p>'
    );

    sec('turn', 'clock', '二、回合与行动',
      '<p>本作采用<b>单位激活交替</b>制：不是整方回合，而是双方轮流激活一个未行动的单位。</p>' +
      '<ul>' +
      '<li>每个单位每次激活拥有 <b>' + baseAP + ' 点行动点（AP）</b>（v0.8 基础 AP 2；<b>v0.27 天使之羽为 ' + angAP27 + '</b>（原 3）；拟造圣骑 / 高萌工程师为 3；天使歼击舰 1）。<b>v0.27：相邻远程惩罚 −' + adjRanged27 + '、' + UI.esc(angMeleeW27.name || '斩舰刀斩击') + ' ' + angMeleeAP27 + ' AP、移动后下一次近战 −' + meleeDisc27 + '、天使之羽可穿敌（穿格移动力 ×' + passMult27 + '）</b>（详见「四十二、v0.27」）；<b>v0.26：移动耗 AP</b>（非舰每次 1 AP；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动；移动后仍有 AP 不自动结束）；攻击、警戒、使用技能、转场仍消耗各自 AP；<b>转向 0 AP</b>（改为本次激活命中 −15，见「AP / 转向」）；战舰武器 0 AP。详见「轨道防御 · 受损据点 · 战舰武器平台 · 移动/开火分离」。</li>' +
      '<li>处于空中形态、且带有「空中 AP 惩罚」的单位，每阶段 AP 上限会相应减少（见「多域与转场」）。</li>' +
      '<li>一个单位 AP 用尽时<b>自动结束激活</b>；也可以随时点「结束行动」主动结束（剩余 AP 作废）。</li>' +
      '<li>结束一个单位的激活后，轮到对方在<b>同一战场</b>激活一个单位。若一方没有可行动单位，引擎会自动跳过；双方都没有可行动单位时，进入下一个战场阶段。</li>' +
      '<li>一个阶段开始时：该战场所有单位的 AP 回满、已行动标记与武器使用记录清空、警戒状态清除；技能冷却减 1 轮。</li>' +
      '<li>所有战场阶段结束后进入<b>轮末结算</b>（见「VP 与胜负」），然后进入下一轮。</li>' +
      '</ul>' +
      '<p>行动顺序由想定中每个战场的 <code>initiative</code>（先手方）决定，每个阶段都从先手方开始交替。</p>'
    );

    sec('move', 'move', '三、移动、地形与占格',
      '<ul>' +
      '<li><b>移动耗 AP（v0.26）</b>：非舰每次移动 <b>1 AP</b>；战舰每回合首次移动免费（<code>shipFreeMovesUsed</code>，上限 <code>rules.shipFreeMoves</code> 默认 1），之后每次 1 AP；<b>有 AP 可在一回合内多次移动</b>（<code>moveCount</code>，取消「每回合只能移动 1 次」）；一次移动可以走完单位的全部 <b>移动力</b>（<code>move</code>），但只能停在一个可达格上；移动后朝向变为<b>最后一步的方向</b>；移动后若仍有 AP 不会自动结束激活，可继续开火/技能/再移动；AP 用尽且无免费舰移 → 激活结束；AP 不足且无免费舰移时不可移动。移动力 / 路径 / 警戒 / 地形照旧。</li>' +
      '<li><b>地面单位</b>每进入一格消耗该地形的移动力（见下方地形表），不能进入 <code>passable:false</code> 的地形，也不能进入有敌方单位的格。' + (angPass27 ? '<b>v0.27 例外</b>：带 <code>passThroughEnemy:true</code> 的<b>天使之羽</b>可以穿过与自身同层的敌方单位所在格，每进入一个这样的格子该步移动力 <b>×' + passMult27 + '</b>；但仍<b>不能停在</b>敌方非步兵单位所在格（可钻入恰好 1 个敌方步兵同格）。' : '') + '</li>' +
      '<li><b>空中 / 太空单位</b>无视地形：每格消耗 1 点移动力，可以越过任何地形（但不能与敌方单位同格）。' + (angPass27 ? '<b>v0.27 例外</b>：天使之羽可穿过同层敌方单位所在格（空 / 太每格 1→' + passMult27 + ' 移动力），但不能停在敌方非步兵单位格。' : '') + '</li>' +
      '<li>当前占格模式：<b>' + (STACK_NAMES[stk] || stk) + '</b>（<code>' + UI.esc(stk) + '</code>）' + (stk === 'single' ? '（<b>一格只能有一个单位</b>；v0.5 真实跨格 footprint）' : '') + '。v0.5 每个单位按 <code>footprints</code> 占用多个六角格（多格步兵 = 多人），棋子在锚点；<b>一格一单位</b>，敌我友均不可同格。详见「占格与队形」。</li>' +
      '<li>移动途中若经过敌方警戒单位的射程，会触发<b>警戒射击</b>（见下）。</li>' +
      '</ul>' +
      '<table class="help-table"><thead><tr><th>地形</th><th>字符</th><th>移动消耗</th><th>掩体</th><th>阻挡视线</th><th>阻挡激光</th><th>可进入</th></tr></thead><tbody>' +
      listTerr.map(function (t) {
        return '<tr><td><b>' + UI.esc(t.name || '') + '</b></td><td class="num">' + UI.esc(t.char === ' ' ? '（空格）' : t.char || '') + '</td><td class="num">' + (t.moveCost != null ? t.moveCost : 1) + '</td><td class="num">' + (t.cover || 0) + '</td><td>' + (t.blocksLos ? '是' : '—') + '</td><td>' + (t.blocksLaser ? '是' : '—') + '</td><td>' + (t.passable === false ? '<span style="color:#ffb3c1">否</span>' : '是') + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p>地形会随着轨道轰炸、坠舰冲击而改变（例如出现<b>弹坑</b>、<b>舰骸</b>），这些变化会立刻影响移动消耗、掩体与视线。</p>'
    );

    sec('facing', 'rotate', '四、朝向与射界',
      '<p>朝向 / 射界规则当前' + onOff(facing) + '。方向共 6 个：<b>东、东南、西南、西、西北、东北</b>（按屏幕顺时针，0°～300°，步进 60°）。</p>' +
      '<ul>' +
      '<li>单位的 <b>arc</b> 是射界宽度：360° 全向、180° / 120°（前方三向）、60°（仅正前方）。</li>' +
      '<li>武器通常只能攻击射界内的目标；<b>曲射（indirect）</b>武器无视射界与视线；<b>无视掩体（ignoreCover）</b>的武器只忽略掩体，仍受射界限制。</li>' +
      '<li>转向 <b>0 AP</b>，可转到任意方向（移动也会顺带改变朝向）；v0.8 起手动转向后本次激活内<b>命中 −15</b>（<code>turnPenalty</code>，攻击后 / 结束激活清除；多次转向不叠加；坦克炮塔自动朝向不触发）。</li>' +
      '<li>选中单位后，地图上会显示它的射界扇形（半透明色块），绿色/粉色小箭头表示当前朝向。</li>' +
      '</ul>' +
      '<p>当射界规则关闭时，所有武器都视为 360° 全向，转向也不再有意义。</p>'
    );

    sec('los', 'eye', '五、视线与掩体',
      '<ul>' +
      '<li>视线阻挡当前<b>' + (los ? '开启' : '关闭') + '</b>。只有 <b>blocksLos</b> 的地形（如密林、建筑、舰骸）会阻挡视线，而且只阻挡<b>地面单位对地面单位</b>的视线；空中、太空单位不受地形阻挡。</li>' +
      '<li>视线被阻挡时不能攻击（曲射武器除外）。按六角格连线判定，穿过阻挡地形的中间格即算被挡。</li>' +
      '<li>目标所在格每有 1 级<b>掩体（cover）</b>，攻击命中率降低 <b>' + coverPenalty + '</b> 个百分点（<code>ignoreCover</code> 武器除外）。</li>' +
      '<li>掩体只对地面目标生效；空中目标不看地形掩体。</li>' +
      '</ul>'
    );

    sec('combat', 'sword', '六、命中与伤害',
      '<p>每次攻击掷 1～100 的随机数，小于等于命中率即命中。命中率由以下公式计算（结果限制在 5%～95%）：</p>' +
      '<div class="help-formula">命中率 = 武器基础命中(accuracy)\n        − 目标闪避(evasion)\n        − 目标地形掩体(cover) × ' + coverPenalty + '\n        − 攻击方压制(suppression) × ' + supPenalty + (ow ? '\n        − 警戒射击惩罚 ' + owPenalty : '') + '\n        （再限制在 5 ～ 95 之间）</div>' +
      '<ul>' +
      '<li><b>围猎光环</b>：若目标处于敌方单位的 <code>evasionAura</code> 范围内，其<b>有效闪避</b>会先按 <code>max(0, 闪避 − 所有光环之和)</code> 计算，命中率随之提高；多台光环可叠加（见「围猎光环」）。上面的公式适用于普通武器；激光另见下一条。</li>' +
      '<li><b>相邻远程惩罚（v0.27）</b>：用<b>远程武器</b>（<code>!(weapon.melee === true || range ≤ 1)</code>）攻击时，若你与任一<b>敌方单位相邻</b>（同战场存活、未跳帮，最近格距 ≤1，含同格），且<b>目标不是贴身敌人</b>（最近格距 &gt;1）→ 命中 <b>−' + adjRanged27 + '</b>（<code>rules.adjacentRangedPenalty</code>）。目标就是贴身敌人（包括多个贴身敌人之一）→ 不扣；<code>autoHit</code>（必中）与激光无掩体 100% 不变；其余远程（含间射 / 导弹）都扣；同战场按领域内几何距离算，分层不改变距离。命中率已由引擎计入；目标列表标「相邻远程 −' + adjRanged27 + '」。</li>' +
      '<li><b>通用抵近射击（v0.61）</b>：所有 <code>!indirect</code>、<code>!melee</code>、<code>range&gt;1</code>、<code>minRange=0</code> 的武器，若没有显式 <code>closeRangeAccuracy</code>，自动获得抵近：<code>range=max(1,round(射程/4))</code>、<code>bonus=clamp(round(20−(基础命中−40)×10/60),10,20)</code>（基础命中 40%→+20，100%→+10；越高越低）；目标占格最近距离 ≤ range 时命中加 bonus（与稳态/圣裁等叠加；最终命中仍按闪避、舰船+10、掩体等结算；引擎字段 <code>closeRangeAccuracyBonus</code>）；显式 closeRangeAccuracy 优先（如驱逐舰 +30/5）；不适用于间射、近战、有最小射程武器。UI 武器卡/目标行按 WG.getCloseRangeAccuracy 显示并标「自动/自定义」（旧武器不写字段）。</li>' +
      '<li><b>击退（v0.61，铁壁「重盾冲撞」）</b>：重盾冲撞命中且目标存活 → 把目标沿「攻击者 → 目标」方向<b>推 2 格</b>（<code>knockback=2</code>）；路径遇阻（单位 / 不可通行地形）或到地图边缘 → <b>尽量推，能推几格算几格；前方完全受阻则不动</b>；<b>不推自动炮塔 / 设施</b>（结构物不受击退）；<b>不触发警戒 / 纠缠</b>；可把站在据点上的敌方单位推离据点（回合末结算不再占点）；日志【击退：… 被推至 (x,y)，N 格】/【击退：… 前方受阻，未能移动】。UI 武器卡显示「击退 2 格」chip + 规则说明，目标行标「击退 2 格」。</li>' +
      '<li><b>激光武器</b>：<code>laser:true</code> 的武器，目标无掩体时命中率直接 <b>100%</b>（不受闪避 / 压制 / 警戒惩罚影响）；目标有掩体时按上面的普通公式。<b>v0.8 起烟幕不再硬挡激光</b>：烟幕内目标仍可被命中，但激光伤害 <b>−75%</b>（<code>laserResist:0.75</code>，按掩体 2 计命中；见「激光与烟幕」）。</li>' +
      '<li><b>普通攻击的范围伤害（v0.32）</b>：任何 <code>splash &gt; 0</code> 的武器命中后，除直击外还会在目标锚点格产生半径 <code>splashRadius</code>（默认 1）的范围伤害，基础 <code>splash</code>；范围内所有单位（含主目标、友军、敌军、射手自己）都吃；<b>重叠每多一格 +' + splPct32 + '%</b>（范围与单位占格的重叠格数；单格保底基础；不设上限；只放大范围伤害、直击不放大）；主目标先吃直击、再吃一份范围；范围伤害不吃步兵 cap、不加压制。空中命中时目标以外的地面单位不吃（v0.29）。若目标会<b>刀劈导弹</b>（<code>deflectMissiles</code>），直击伤害为 0，仅结算范围伤害（见「刀劈导弹」）。详见「四十七、v0.32」。</li>' +
      '<li><b>专业防空</b>：<code>antiAir:true</code> 只是标签，不额外乘伤——数值已直接写在伤害上；仍按 targets / maxAltitude 判定能否命中（见「专业防空与导弹」）。</li>' +
      '<li><b>交叉火力</b>：目标在本轮受过其它方向的直接武器攻击（<code>attackDirs</code>）时，本次攻击与已有方向的最大夹角每 60° 使其有效闪避 −8（0/8/16/24）；命中率已自动计入；<b>命中后</b>按最大夹角档位额外施加<b>交叉压制 +' + cfSuppTxt30 + ' 层</b>（不受压制抗性抵减；与武器压制叠加到上限 5；v0.30：每层压制使被压制者命中 −' + supPen30 + '%）。第一次攻击无惩罚；目标结束自己激活后清空（见「交叉火力」）。</li>' +
      '<li><b>指挥链 / 旗舰惩罚</b>（v0.6）：帝国某层失去指挥节点 → 该层帝国命中受惩罚并向下层连带；联合体旗舰被击沉 → Apex 全体命中 −8。命中率由引擎自动计入，与围猎 / 交叉火力叠加（见「指挥链与失去惩罚」）。</li>' +
      '<li><b>后坐力</b>：带 <code>recoil</code> 的武器开火后（命中与否）攻击者会后退（见「后坐力」）。</li>' +
      '<li><b>伤害结算</b>：先扣护盾（shield），剩余伤害减去目标护甲（armor），再扣生命（hp）。护盾每轮结束按 <code>shieldRegen</code> 回复。</li>' +
      '<li>命中后按武器 <code>suppression</code> 给目标增加压制值（扣除目标的 <code>suppressionResist</code>），压制上限 5 点。</li>' +
      '<li>每个武器在每个单位的每次激活中<b>只能射击一次</b>；武器有各自的 <code>apCost</code>。</li>' +
      '<li>武器只能攻击 <code>targets</code> 中列出的领域（地面 / 空中 / 太空）；对空中目标还需要武器 <code>maxAltitude ≥ 目标高度</code>。</li>' +
      '<li>生命降到 0 的单位被击毁，从战场移除；只有纯太空单位（或显式设置 <code>wreckOnDeath</code>）被击毁才产生坠舰 —— 多领域单位默认不坠舰，详见「多域与转场」。</li>' +
      '</ul>'
    );

    sec('suppression', 'alert', '七、压制',
      '<p>压制规则当前' + onOff(sup) + '。压制代表单位被火力压得抬不起头：</p>' +
      '<ul>' +
      '<li>命中时，目标增加 <code>max(0, 武器压制值 − 目标压制抗性)</code> 点压制，上限 5 点。</li>' +
      '<li>每 1 点压制使该单位攻击时命中率降低 <b>' + supPenalty + '</b> 个百分点（v0.30：上限 5 层 → 最多 <b>−' + (5 * Number(supPenalty)) + '%</b>；本内容 rules.suppressionPenalty = ' + supPenalty + '）。</li>' +
      '<li>每轮结束时压制衰减 <b>' + supDecay + '</b> 点。</li>' +
      '<li>地图棋子右上角的橙色数字就是压制值；「压制抗性」越高，越不容易被压制。</li>' +
      '</ul>'
    );

    sec('overwatch', 'target', '八、警戒与机会射击',
      '<p>警戒规则当前' + onOff(ow) + '。单位可花 <b>1 AP</b> 进入警戒（该单位必须至少有一把武器）。</p>' +
      '<ul>' +
      '<li>当敌方单位<b>移动到警戒单位的射程、射界、视线内</b>时，警戒单位立刻用一把可命中的武器射击一次（命中率额外降低 <b>' + owPenalty + '</b> 个百分点）。</li>' +
      '<li>一次警戒只触发一次；警戒状态在下一阶段开始时清除。移动中的单位被击毁则停在原地（死在路上）。</li>' +
      '<li><b>转场不触发警戒射击（v0.29 例外：防空导弹）</b>：一般转场不是移动、普通武器不触发警戒；但<b>任何形态 / 层间转场</b>（<code>ground↔air</code>、<code>air↔space</code>、<code>ground↔space</code>，六个方向，视为经过空中）时，敌方防空车的「防空导弹」自带<b>永远警戒</b>（<code>alwaysOverwatch</code>：<b>无需开警戒、不占 AP</b>、每阶段 1 发、自己行动结束后 / 下一轮重新装填）且射程 / 射界覆盖转场中的单位 → 自动对其<b>警戒射击一次</b>（按警戒 −' + owPenalty + ' 命中；开火后该武器本阶段已用，不改变 / 不消耗 <code>unit.overwatch</code>；目标视为经过空中、忽略 LOS 与领域限制；命中被刀劈 → 仅范围伤害 ' + aaMisSplash28 + '，空中溅射不伤地面单位）；速射高炮不享受永警戒、转场不会触发；普通移动的警戒仍按原规则（永警戒导弹无需开警戒，其余武器仍需 1 AP 开警戒）；详见「四十四、v0.29」。</li>' +
      '<li>警戒不会消耗 AP 以外的资源；已经进入警戒的单位不能再警戒。</li>' +
      '</ul>'
    );

    sec('ability', 'zap', '九、技能',
      '<p>技能通过单位的 <code>abilities</code> 列表获得，使用消耗 AP、部分技能还消耗 CP，并有轮次冷却。冷却在每个单位所在战场进入新阶段时减 1。</p>' +
      '<ul>' +
      '<li><b>范围打击 strike</b>：选一个落点，对半径 <code>radius</code> 内指定对象（敌军 / 友军 / 全部）造成 <code>damage</code> 伤害（同样先扣护盾、再扣护甲）；可生成地形。若 <code>targetArena:"anyGround"</code>，可打击<b>任一地面战场</b>（需切换战场标签选落点），且忽略射程；否则在当前战场、射程内选落点。</li>' +
      '<li><b>跃迁 blink</b>：传送到 <code>range</code> 内一个空格，无视地形与路径，但仍受占格限制。</li>' +
      '<li><b>治疗 heal</b>：只能对自己使用，恢复生命与护盾。</li>' +
      '<li><b>闪避增益 evasionBuff（v0.28）</b>：只能对自己使用（<code>target:"self"</code>）；当前为天使之羽「<code>' + UI.esc(ovName28) + '</code>」：' + ovAp28 + ' AP / 0 CP / 冷却 ' + ovCd28 + ' 轮；闪避 +' + ovBonus28 + '（' + angBaseEv28 + '→' + ovBuffEv28 + '），持续到施放后的下一轮结束；生效中不能重复施放；常规攻击命中被压到 5% 下限，必中 / 激光打无掩体 100% 仍 100%（见「四十三、v0.28」）。</li>' +
      '<li><b>推坠舰 wreckPush</b>：消耗一艘待处理坠舰，在当前战场范围内选落点，对冲击半径内敌方造成伤害并生成舰骸地形。没有待处理坠舰时无法使用。</li>' +
      '<li><b>requiresOrbitalControl</b>：需要己方掌握制轨权才能使用（轨道轰炸类技能）。</li>' +
      '<li><b>groundOnly</b>：只能在地面战场（战区 / 战术）使用；轨道 / 太空战场不可用（如废物利用、地面类范围技能；散射烟雾定义保留，天使之羽 / 铁壁突击兵 / 合成人灵能者仍拥有；v0.34 起高萌工程师不带散射烟雾）。</li>' +
      '<li><b>生成地形</b>：strike / wreckPush 类技能可带 <code>addTerrain</code>（如 smoke）与 <code>terrainRadius</code>，施放后在落点范围生成地形。</li>' +
      '<li><b>targetDomains</b>：只结算列出的领域。轨道齐射 / 轨道激光只结算<b>地面</b>（升空 / 入轨的目标不吃轨道）。</li>' +
      '<li><b>damageByDistance</b>（v0.5）：按受击单位 footprint 到中心/锁定锚点的最近格距取伤害；轨道齐射 32/20/12（中心/环1/环2），轨道激光 12/4（中心/周围一圈）。缺省则用 damage。</li>' +
      '<li><b>orbitalLaser</b>（v0.5）：新效果。锁定一个敌方地面单位 → 立即结算，之后每个轨道阶段开始追踪结算，持续 duration 回合；只打地面、无差别（含友军）；目标死亡 / 离开地面 / 升空则光束结束。地图显示光束与倒计时（state.beams / WG.getBeams）。</li>' +
      '<li><b>无差别（affects:all）</b>：v0.5 轨道齐射/激光都是 all（友军也伤）；旧 v0.4 的 friendlyFireWhen / bonusVs（仅半径内有天使才误伤、对天使 +12）已移除；轨道不再有天使特攻。</li>' +
      '</ul>' +
      '<h4>当前内容的技能速查</h4>' +
      (abIds.length
        ? '<table class="help-table"><thead><tr><th>技能</th><th>效果</th><th>目标</th><th>消耗 / 冷却</th><th>说明</th></tr></thead><tbody>' +
          abIds.map(function (id) {
            var ab = abilities[id] || {};
            return '<tr><td><b>' + UI.esc(ab.name || id) + '</b>' + (ab.enabled === false ? ' <span style="color:#ffb3c1">（已停用）</span>' : '') + '</td><td>' + UI.esc(EFFECT_NAMES[ab.effect] || ab.effect || '') + '</td><td>' + UI.esc(abilityTargetText(ab)) + (ab.groundOnly ? ' · 仅地面' : '') + (ab.targetDomains && ab.targetDomains.length ? ' · 只结算 ' + UI.esc(ab.targetDomains.map(function (dm) { return UI.domainName(dm); }).join('/')) : '') + (ab.effect === 'orbitalLaser' ? ' · 锁定敌方地面单位' : '') + (ab.damageByDistance ? ' · 伤害 ' + UI.esc(ab.damageByDistance.join('/')) : '') + (ab.affects === 'all' ? ' · 无差别（含友军）' : (ab.friendlyFireWhen ? ' · 特批无差别' : '')) + '</td><td class="num">' + UI.esc(abilityCost(ab)) + '</td><td>' + UI.esc(ab.desc || '') + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="dim">当前内容没有技能。</p>')
    );

    sec('cp', 'zap', '十、指挥点与增援',
      '<ul>' +
      '<li>每方每轮获得 <b>' + cpRound + '</b> 点指挥点（CP），上限 <b>' + cpCap + '</b> 点。CP 用于轨道轰炸 / 推坠舰类技能与增援。</li>' +
      '<li><b>增援</b>：在任意<b>地面战场阶段</b>（战区或战术），当前行动方可以花 <b>' + reinfCP + ' CP</b> 把一名预备队员从己方入场边缘放进战场；每轮每方最多增援 <b>' + reinfMax + '</b> 次。</li>' +
      '<li>增援需要同时满足：处于己方行动回合、当前是地面战场、预备队非空、本阶段有可用的入场格、CP 足够；联动想定中还必须<b>控制己方的增援通道据点</b>。</li>' +
      '<li>每个预备队模板有各自的入场格（由单位占格大小决定能否放入）；增援不影响当前单位的激活，新单位在轮到己方时即可行动。</li>' +
      '<li>增援单位入场即拥有完整 AP、未行动状态。</li>' +
      '</ul>'
    );

    var vpInfo0 = UI.vpRules({ rules: { vp: (c.rules || {}).vp } });
    sec('vp', 'trophy', '十一、VP 与胜负',
      '<ul>' +
      '<li>每个据点（objective）有对应的 VP（0 分据点不计分，只用于增援通道等判定，如联动想定里的星门 / 裂隙）。每轮结束时结算：一个据点格上<b>只有一方</b>的单位，该方获得该据点的 VP；双方都有单位则是争夺中，都不获得；没有单位也没有 VP。</li>' +
      '<li><b>胜利条件</b>：一方 VP 达到想定的 <code>vpToWin</code>（双方同时达到时取 VP 高者，相同则平局）；回合用尽后 VP 高者获胜；或一方在所有战场的单位全灭，对方获胜（同时全灭则平局）。</li>' +
      '<li><b>战果 VP / CP（v0.10，<code>rules.vp</code> 可调）</b>：黑棱帝国<b>击杀天使之羽 +' + vpInfo0.angelKill + ' VP</b>（最大战果；v0.39 保持 1）；<b>v0.39 起击杀普通合成人不再给 +1 CP/VP</b>（<code>ordinaryKillCP=' + vpInfo0.ordinaryKillCP + '</code>；v0.10–v0.38 曾 +1 CP，不是 VP，封顶 <code>cpCap</code>）；高萌联合体<b>击杀帝国指挥单位（commandNode）+</b>' + vpInfo0.commandKill + ' VP</b>；高萌联合体<b>清空一层</b>（该层帝国单位全部被毁；每层一次；只对开局有帝国单位的层）：轨道 <b>+' + vpInfo0.layerClear.orbit + '</b> / 战区 <b>+' + vpInfo0.layerClear.theater + '</b> / 战术 <b>+' + vpInfo0.layerClear.tactical + '</b> VP。日志以【战果】开头写 VP/CP，顶栏 VP / CP 即时更新，toast 会追加「战果 VP+1 / CP+1」。<b>v0.11/v0.12 追加</b>：高萌天使之羽用「断点破坏」使当前战场 1 格内的未破坏据点<b>受损</b>，Apex 立即 <b>+' + vpInfo0.sabotage + ' VP</b>（每据点一次；见「断点破坏 · 大兵团」）。<b>v0.13 修正</b>：受损据点<b>不再失效</b>——<b>仍可占领</b>，仍按 <code>effectiveVp = max(1, ceil(vp/2))</code> 结算（收益减半；1→1、2→1、3→2）；轨道据点 VP 提高为 dock 2 / well 2 / relay 3（linked relay 3）；轨道齐射命中天使之羽 → 黑棱 +1 CP（见「轨道强项」）。</li>' +
      '<li><b>设计意图</b>：Apex 体量小，占点赢了后续也难守 → 主要靠突袭 / 击杀 / 斩首 / 清空层拿 VP；帝国靠击杀天使（+1 VP）与占点；<b>v0.39 起击杀普通合成人不再给 CP/VP</b>（v0.10–v0.38 曾 +1 CP）。占点 VP 与 <code>vpToWin</code> 不变（见下方想定速查）。</li>' +
      '<li>每轮结束的顺序：自动坠落未处理坠舰 → 据点 VP 结算 → 胜负检查 → 护盾回复、压制衰减、获得 CP、进入下一轮。</li>' +
      '<li>想定中会设定回合上限与 VP 目标；当前想定的数值见下方「想定速查」与结算界面。</li>' +
      '</ul>'
    );

    sec('orbit', 'orbit', '十二、轨道层：制轨权与坠舰',
      '<ul>' +
      '<li><b>制轨权</b>：轨道战场上存活单位的 <code>orbitPower</code> 之和更高的一方掌握制轨权（相同或都无 → 无人控制）。顶栏与地图上方的「制轨权」会实时显示双方轨道力；多领域单位以太空形态位于轨道战场时，也会计入己方轨道力。</li>' +
      '<li>只有掌握制轨权一方的舰船才能使用带 <code>requiresOrbitalControl</code> 的技能（如轨道齐射 / 坠星裁决）对地面战场实施轨道轰炸。</li>' +
      '<li><b>高萌没有正规战舰</b>：其轨道力量由<b>缴获舰</b>（<code>apex_captured</code>，保留轨道齐射）、<b>一次性裂星炮船</b>（<code>apex_fireboat</code>，单发重雷）与能升空作战的<b>天使之羽</b>组成；缴获舰被击沉后，高萌不能再发动轨道齐射（见「激光与烟幕」末的轨道 / 太空单位速查）。</li>' +
      '<li><b>v0.5 轨道打击</b>：轨道齐射/缴获齐射都是<b>无差别</b>（友军也伤）、按 32/20/12 距离衰减、只打地面、<b>无天使特攻</b>；新增帝国「轨道激光」（锁定追踪、12/4、持续 3 轮）；天使之羽对轨道伤害有<b>轨道反应</b>（按有效闪避远离中心）。详见「轨道齐射与轨道激光」。</li>' +
      '<li><b>舰船被击毁（v0.40）</b> → 残骸<b>留在被击毁原地 / 原战场</b>（<code>pendingWrecks</code> 带 <code>arenaId,x,y,cells,inPlace</code>）：伤害 = 8 + 舰船 size × 4，冲击半径 = size ≥ 3 时 2 格，否则 1 格，并外带 1 格舰骸地形范围；<b>不再给附近天使发舰骸标记</b>，<b>不再回合末自动坠落</b>；只有 <code>wreckOnDeath</code> 舰才产残骸。</li>' +
      '<li><b>处理残骸（v0.40）</b>：只有<b>天使之羽</b>有「星陨之手」——<b>1 AP / 0 CP</b>；<b>须与原地残骸同战场且相邻（占格距离 ≤1）</b>才能推（不邻不可用）；<b>没有舰骸标记</b>；推后残骸从原地消失并砸向任一地面战场指定格（半径 3；目标格 + 周围 6 格直击 40，距离 2 = 24，距离 3 = 12；无差别；生成舰骸地形）；普通合成人没有灵能技能。</li>' +
      '<li><b>自动坠落（v0.40 取消）</b>：残骸留在原地，<b>不再回合末自动随机坠落</b>；只有被天使之羽推走才会砸向地面战场（旧 v0.39 及更早的自动坠落规则为历史）。</li>' +
      '<li>舰骸（wreck）提供掩体、阻挡视线并提高移动消耗，可被后续战斗改变地形覆盖。</li>' +
      '</ul>'
    );

    sec('units', 'shield', '十三、单位属性速查',
      '<table class="help-table"><thead><tr><th>字段</th><th>含义</th></tr></thead><tbody>' +
      '<tr><td><b>hp</b></td><td>生命值，归零即被击毁。</td></tr>' +
      '<tr><td><b>shield / shieldRegen</b></td><td>护盾值与每轮回复量；伤害先扣护盾。</td></tr>' +
      '<tr><td><b>armor</b></td><td>护甲：每段伤害超过护盾的部分会被护甲减免（伤害 − 护甲）。</td></tr>' +
      '<tr><td><b>evasion</b></td><td>闪避：直接降低攻击方命中率（百分点）。</td></tr>' +
      '<tr><td><b>move</b></td><td>一次移动可用的移动力。</td></tr>' +
      '<tr><td><b>size</b></td><td>v0.5：当前 footprint 的<b>格数</b>（真实跨格；由 footprints 形状决定；一格一单位）。棋子/血条随格数放大。</td></tr>' +
      '<tr><td><b>rules.hexCapacity</b></td><td>每格容量（同一格内所有单位 size 之和上限）；v0.4 默认 7。</td></tr>' +
      '<tr><td><b>arc / facing</b></td><td>射界宽度与当前朝向（0～5：东/东南/西南/西/西北/东北）。</td></tr>' +
      '<tr><td><b>altitude</b></td><td>进入空中形态时使用的高度（1～' + airMax + '）；武器 maxAltitude ≥ 目标高度才能对空。</td></tr>' +
      '<tr><td><b>orbitPower</b></td><td>在轨道战场用于计算制轨权的轨道力（多领域单位以太空形态在场时也计入）。</td></tr>' +
      '<tr><td><b>suppression / suppressionResist</b></td><td>当前压制值（上限 5）与每次抵消的压制量；v0.30：每层命中 −' + supPen30 + '%（<code>rules.suppressionPenalty</code>），满 5 层 −' + supMax30 + '%。</td></tr>' +
      '<tr><td><b>rules.suppressionPenalty / crossfireSuppressionBonus（v0.30）</b></td><td>每层压制命中惩罚（当前 ' + supPen30 + '）/ 交叉额外压制加成（当前 ' + cfBonus30 + ' → 额外 +' + cfSuppTxt30 + ' 层；缺省 0 兼容旧内容）。</td></tr>' +
      '<tr><td><b>domains</b></td><td>可作战领域集合（ground 地面 / air 空中 / space 太空，至少 1 个）；旧内容缺省时等价于 <code>[domain]</code>。</td></tr>' +
      '<tr><td><b>domain</b></td><td><b>当前形态</b>（同时是默认形态）；必须在 domains 里。决定此刻的移动 / 占格 / 掩体 / 射界规则。</td></tr>' +
      '<tr><td><b>rapidSwitch</b></td><td>快速转场：true 时可直接切到任意允许领域（含地面↔太空）；false 时只能逐级 地面↔空中↔太空。</td></tr>' +
      '<tr><td><b>switchAPCost</b></td><td>每次转场消耗的 AP（逐级的一级也算一次）；默认 1，0 表示不耗 AP。</td></tr>' +
      '<tr><td><b>airApPenalty</b></td><td>处于空中形态时每阶段 AP 上限减少的数值；默认 0。</td></tr>' +
      '<tr><td><b>wreckOnDeath</b></td><td>可选：击毁时是否生成待处理坠舰。缺省仅「纯太空」单位为 true；多领域单位默认不坠舰。</td></tr>' +
      '<tr><td><b>weapons.targets</b></td><td>武器可打击的领域（按目标形态判定）；<b>maxAltitude</b> 限制对空高度；<b>indirect</b> 无视视线与射界；<b>ignoreCover</b> 无视掩体。</td></tr>' +
      '<tr><td><b>weapons.shots / damage（v0.10 / v0.33 编辑器可改）</b></td><td>速射多段：<code>shots</code>=每次攻击发数，<code>damage</code>=每段伤害，总伤 = damage × shots（如 脉冲步枪 3×10=30）；每发单独命中/扣盾甲；缺省 shots=1 为单段；导弹/激光/天使歼击炮/轨道不拆。<b>v0.33：枪数 / 段数（shots）可在编辑器武器栏直接改</b>（整数 ≥1；缺省 1 = 单发；所有武器可见可改，含已有速射的脉冲步枪 10 / 机器人群 5 / 高射机枪 2 / 速射高炮 3 / 近防炮 6）。</td></tr>' +
      '<tr><td><b>rules.vp（v0.10 / v0.39 编辑器可改）</b></td><td>战果奖励：<code>angelKill</code>（帝国杀 Angel VP，v0.39 保持 1）、<code>ordinaryKillCP</code>（帝国杀普通合成人 CP，<b>v0.39 = 0 取消</b>；v0.10–v0.38 为 1）、<code>commandKill</code>（Apex 杀指挥 VP）、<code>layerClear</code>（Apex 清层 VP：orbit/theater/tactical）；当前 1/0/1/3/2/2（规则编辑器可调）。</td></tr>' +
      '<tr><td><b>weapons.ammo</b></td><td>有限弹药：该武器整场可开火次数（不随阶段恢复）；缺省 / 留空 = 无限。运行时剩余与上限在 <code>unit.weaponAmmo</code> / <code>weaponAmmoMax</code>（<code>null</code> = 无限）。</td></tr>' +
      '<tr><td><b>weapons.laser</b></td><td>激光武器：目标无掩体时必中（100%）；有掩体按普通公式。烟幕不再硬挡激光：烟幕内仍可命中，伤害 −75%（laserResist）。</td></tr>' +
      '<tr><td><b>weapons.antiAir</b></td><td>专业防空标签（不额外乘伤；数值直接写在伤害上）；仍受 targets / maxAltitude / 射程 / 射界限制。</td></tr>' +
      '<tr><td><b>weapons.missile / splash / splashRadius</b></td><td>导弹（missile）与范围伤害：<b>v0.32 起普通攻击范围伤害实装</b>——任何 splash &gt; 0 的武器命中后，对半径 splashRadius（默认 1）内所有单位造成基础 splash 范围伤害；与范围重叠的单位保底基础伤害，<b>每多重叠一格 +' + splPct32 + '%</b>（规则 <code>rules.splashOverlapBonus=' + splBonus32 + '</code>；不设上限；只放大范围伤害；直击不放大）；主目标先吃直击再吃一份范围；范围伤害不吃步兵 cap、不加压制；可被刀劈导弹反制（直击 0、范围照旧）。<b>v0.29 空中溅射</b>：命中空中 / 太空目标，或转场警戒命中（视为在空中）时，目标以外的地面单位不吃溅射；打地面目标仍按地面溅射（范围内所有单位）。</td></tr>' +
      '<tr><td><b>weapons.recoil</b></td><td>后坐力：开火后（命中与否）沿发射方向反方向后退的格数。</td></tr>' +
      '<tr><td><b>deflectMissiles</b></td><td>刀劈导弹：被导弹命中时直击伤害为 0、不造成直击压制，仅受范围伤害；未命中不触发。</td></tr>' +
      '<tr><td><b>ability.targetDomains / affects / damageByDistance / duration</b></td><td>strike/轨道激光 只结算的领域 / 影响对象（all=无差别）/ 按距离伤害数组 / 轨道激光持续回合数。</td></tr>' +
      '<tr><td><b>weapons.melee（v0.27 / v0.33 只打同层）</b></td><td>近战定义：<code>weapon.melee === true</code> <b>或</b> <code>range ≤ 1</code>（当前 ' + meleeW33.length + ' 件：' + meleeNames33 + '）。<b>v0.33：近战武器只能攻击与攻击者同一层的目标</b>（地面近战打不到空中/太空；空中/太空近战也打不到地面/另一层；同层照旧）；<code>targets</code> 保留，不靠改 targets 实现；远程（range&gt;1 且非 melee）跨层不变。享受「移动后下一次近战 −<code>rules.meleeMoveDiscount</code> AP」的仍是带 <code>melee:true</code> 的武器（天使「' + UI.esc(angMeleeW27.name || '斩舰刀斩击') + '」与「' + UI.esc(passW32.name || '借过一下') + '」）；其他 <code>range:1</code> 武器不加 <code>melee</code>、不享受折扣。近战用于相邻远程惩罚判定时与 <code>range ≤ 1</code> 等同。</td></tr>' +
      '<tr><td><b>passThroughEnemy（v0.27）</b></td><td>可穿过同层敌方单位所在格（当前仅天使之羽为 true）；进入含同层敌方的格子该步移动力 ×<code>rules.enemyPassCostMult</code>（默认 2）；仍不能停在敌方非步兵单位格（可钻入 1 个敌方步兵同格）。</td></tr>' +
      '<tr><td><b>rules.adjacentRangedPenalty / meleeMoveDiscount / enemyPassCostMult（v0.27）</b></td><td>相邻敌方远程惩罚（默认 10）/ 移动后下一次近战行动点折扣（默认 1）/ 穿敌移动力倍率（默认 2）。当前内容：' + adjRanged27 + ' / ' + meleeDisc27 + ' / ' + passMult27 + '。</td></tr>' +
      '<tr><td><b>unit.nextMeleeDiscount（v0.27，运行时）</b></td><td>成功移动后获得的「下一次近战 −N AP」折扣（<code>rules.meleeMoveDiscount</code>）；只作用于下一次行动，非近战行动会消耗掉；再移动刷新；<code>finishActivation</code> / <code>startPhase</code> 清零。UI 单位卡显示「移动后近战 −N（下次 X AP）」chip。</td></tr>' +
      '<tr><td><b>unit.evasionBuffUntil / evasionBuffBonus（v0.28，运行时）</b></td><td>过载机动（<code>evasionBuff</code>）：生效到第 <code>evasionBuffUntil</code> 轮结束（施放轮 + 下一轮整轮），闪避 <code>+evasionBuffBonus</code>；在透支 / 同格减益之后相加；生效中不能重复施放；UI 单位卡显示「过载机动生效中：闪避 ' + ovBuffEv28 + '（至第 X 轮）」chip + trait。</td></tr>' +
      '<tr><td><b>防空导弹（v0.29，concord_aa）</b></td><td>当前值：命中 <b>' + aaMisAcc28 + '</b> / 射程 <b>' + aaMisRange28 + '</b> / 范围伤害 <b>' + aaMisSplash28 + '</b> / 伤害 ' + aaMisDmg28 + '；<code>antiAir:true, missile:true, targets:["air"], alwaysOverwatch:' + (aaMisAlways29 ? 'true' : '未设（v0.29 内容应设为 true）') + '</code>（武器级永警戒：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填）；<b>任何形态 / 层间转场</b>时自动警戒射击；命中空中目标时空中溅射不伤地面单位；同车「速射高炮」仍需 1 AP 开警戒（见「四十四、v0.29」）。</td></tr>' +
      '<tr><td><b>weapons.alwaysOverwatch（v0.29）</b></td><td>武器级永远警戒（<code>true</code> 时）：该武器无需 <code>unit.overwatch</code>、不占 AP，即可在敌方移动 / 任何转场时自动警戒射击；每阶段 1 发（<code>weaponOverwatchUsed</code>），自己行动结束后 / 下一阶段重新装填；开火不改变 <code>unit.overwatch</code>。当前仅防空车「防空导弹」；同单位其余武器（速射高炮）仍要 1 AP 开普通警戒。</td></tr>' +
      '<tr><td><b>unit.weaponOverwatchUsed（v0.29，运行时）</b></td><td>每武器布尔：本阶段该 <code>alwaysOverwatch</code> 武器是否已警戒射击过；<code>startPhase</code> 全部清零、<code>finishActivation</code> 清自己；防空车卡「永警戒」chip / 说明。</td></tr>' +
      '<tr><td><b>infantryDamageCap（v0.38 逐发上限）</b></td><td>步兵目标每发伤害上限（当前内容：机器人 5；帝国步枪班 / 重武器班 5——旧内容缺省 12 时按 12；普通合成人「近身格斗」6×5 打 cap5 步兵每发 5、总可 25）。<b>非范围直接攻击每发单独 min(每发伤害, cap)</b>，多枪总伤可超过 cap（可灭队）；<b>单发高伤仍只 cap</b>；范围伤害 / 轨道 / 陨星不吃 cap；受伤后火力因子照旧。</td></tr>' +
      '<tr><td><b>footprints / footprint / shape / size / personnel</b></td><td>v0.5 真实跨格：footprints 为形状数组 <code>[{name,cells:[[dx,dy]…]}]</code>（含 [0,0]、6 邻接连通；<b>各队形格数可不同</b>）；内容里 <code>size</code> = 默认队形格数；运行时 <code>unit.footprint</code> 为当前形状 cells，<code>shape</code> 为当前索引，<code>unit.size</code> = 当前队形格数，<code>personnel</code> 为步兵人数。</td></tr>' +
      '<tr><td><b>orbitalReaction</b></td><td>轨道反应（天使之羽）：轨道伤害结算前按有效闪避 ÷10 步（上限 3）远离中心；压制 / 围猎会减少步数；普通合成人无反应。</td></tr>' +
      '<tr><td><b>attackDirs</b></td><td>交叉火力：本轮受过的直接武器攻击方向（0–5 / 60°）；结束自己激活时清空；命中率已按最大夹角降低闪避（−8/60°：0/8/16/24），命中后额外交叉压制 +' + cfSuppTxt30 + ' 层（result.crossfireSupp；v0.30 起 = round(交叉闪避惩罚/8) + rules.crossfireSuppressionBonus，不受抗性抵减）。</td></tr>' +
      '<tr><td><b>orbitalLaser 效果</b></td><td>新技能效果：锁定追踪、持续伤害、光束倒计时；需要制轨权；只打地面；无差别。</td></tr>' +
      '<tr><td><b>commandNode / flagship / mission / missionId</b></td><td>v0.6：commandNode=帝国指挥节点（本层失去会惩罚/轨道禁用，可增派低层）；flagship=联合体旗舰（被击沉 Apex 命中 −8）；mission=临时任务单位（不占据点、不计 VP，任务结束清除）；missionId 关联 state.missions。</td></tr>' +
      '<tr><td><b>airApPenalty</b></td><td>v0.6 新单位属性：在空中形态时每阶段 AP 上限 −N（空天战机 1；拦截者 0）。</td></tr>' +
      '<tr><td><b>state.missions / WG.getMissions</b></td><td>临时任务：targetLayer/sourceLayer/arrivalRound/escorts/status/intercepted/chance，getMissions 另给 remaining（剩余轮）。</td></tr>' +
      '<tr><td><b>evasionAura</b></td><td>围猎光环 <code>{radius, penalty}</code>：同战场、半径内敌方单位的有效闪避 −penalty；多台可叠加。</td></tr>' +
      '<tr><td><b>blocksLaser / laserResist</b>（地形）</td><td>blocksLaser=true 仍直接阻挡激光（当前默认内容无此地形）；v0.8 烟幕改用 <code>laserResist:0.75</code>：不再阻挡激光，而是激光伤害 −75%（对激光武器与轨道激光每跳都生效）。</td></tr>' +
      '<tr><td><b>groundOnly</b>（技能）</td><td>仅地面战场可用；轨道 / 太空战场不可用。</td></tr>' +
      '<tr><td><b>descending</b>（运行时）</td><td>下降中：本轮由太空降下；防空武器可将其列为目标（掩体按 0、无视地面视线阻挡）；跨轮失效。</td></tr>' +
      '</tbody></table>'
    );

    var multiUnitIds = Object.keys(c.units || {}).filter(function (id) { return UI.unitDomains(c.units[id]).length > 1; });
    var multiTable = multiUnitIds.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>可作战领域</th><th>默认形态</th><th>转场方式</th><th>每次 AP</th><th>空中 AP 惩罚</th><th>坠舰</th></tr></thead><tbody>' +
        multiUnitIds.map(function (id) {
          var mu = c.units[id]; var mdom = UI.unitDomains(mu); var mtr = UI.transitionOf(mu);
          var wk = mtr.wreckOnDeath === true ? '总是坠舰' : mtr.wreckOnDeath === false ? '不坠舰' : '默认（不坠舰）';
          return '<tr><td><b>' + UI.esc(mu.name || id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(id) + '</div></td><td>' + UI.esc(mdom.map(function (dm) { return UI.domainName(dm); }).join(' / ')) + '</td><td>' + UI.esc(UI.domainName(UI.unitForm(mu))) + '</td><td>' + (mtr.rapidSwitch ? '快速直切' : '逐级') + '</td><td class="num">' + mtr.switchAPCost + ' AP</td><td class="num">' + mtr.airApPenalty + '</td><td>' + wk + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容还没有多领域单位；可在编辑器中为单位勾选多个领域（如地面 + 空中 + 太空）。</p>';
    sec('domain', 'layers', '十四、多域与转场',
      '<p>从 v0.2 起，单位的「领域」不再只有一个：模板可以拥有多个<b>可作战领域</b>（<code>domains</code>），并可在战斗中花 AP 切换<b>当前形态</b>（<code>domain</code>），甚至跨战场转场。</p>' +
      '<ul>' +
      '<li><b>形状决定规则</b>：单位当前处于哪个形态，就用哪套移动 / 占格 / 掩体 / 射界规则；武器按目标的<b>当前形态</b>（<code>targets</code>）判断能否命中。同一单位可以在地面、空中、太空三种形态下使用不同的移动方式，并用自己的武器打击对应形态的目标。</li>' +
      '<li><b>战场与形态</b>：轨道战场只容纳<b>太空</b>形态；地面战场（战区 / 战术）容纳<b>地面 / 空中</b>形态。默认形态（<code>domain</code>）用于部署 / 增援；若与目标战场不兼容，会自动改用第一个兼容的领域。</li>' +
      '<li><b>邻接规则</b>：未开启快速转场的单位只能逐级切换：<b>地面 ↔ 空中 ↔ 太空</b>（地面不能直接切太空）；开启<b>快速转场 rapidSwitch</b> 后，可任意两个允许的领域直接切换。</li>' +
      '<li><b>AP 消耗</b>：每次转场消耗 <code>switchAPCost</code> AP（逐级的一级也算一次；0 表示不耗 AP）；AP 不足时不能转场。</li>' +
      '<li><b>同战场换形态</b>（地面战场内 地面 ↔ 空中）：位置不变；从空中降落到地面时，下方格子必须可进入（地形 / 占格 / 无敌军）。转场后<b>继续当前激活</b>，剩余 AP 可继续行动。</li>' +
      '<li><b>跨战场转场</b>（轨道 ↔ 地面战场）：转入太空时落点须是轨道战场的合法空格；转入地面 / 空中时，可任选战区或战术层的合法空格。<b>v0.51：跨战场转场不再结束激活</b>——转场后临时在目标战场继续本激活，<b>剩余 AP 保留</b>，可在目的地继续移动/攻击/放技能（满 AP 的天使之羽可作为奇兵转场后继续行动）；结束时恢复原阶段顺序。若目标战场的阶段尚未到，本回合该阶段开始时会<b>跳过该单位</b>（不重复激活）；已行动过就等下一轮。<b>v0.52：AI 每次激活最多转场一次</b>（防止 0 成本在轨道/战区/形态间来回往返卡进度；玩家手动操作不受此限）。</li>' +
      '<li><b>空中 AP 惩罚</b>：单位处于空中形态时，每阶段 AP 上限 = <code>baseAP − airApPenalty</code>；从其他形态切入空中时，当前 AP 也立即被压到这个上限，离开空中不会补回已损失的 AP。</li>' +
      '<li><b>下降中 descending（v0.4）</b>：本轮由 <b>太空</b> 转到 <b>地面 / 空中</b> 后，该单位在本轮剩余时间内处于「下降中」：专业防空武器可把它当空中目标打（即使武器只列 air），掩体按 0、无视地面视线阻挡；本轮结束后失效。升回太空会立即清除；单位卡会显示「下降中」标签与提示（详见「专业防空与导弹」）。</li>' +
      '<li><b>击毁与坠舰</b>：只有<b>纯太空</b>单位（或显式 <code>wreckOnDeath:true</code> 的单位）被击毁才生成坠舰；多领域单位在太空被击毁默认不会变成舰船。可在编辑器把「击毁时生成坠舰」设为 总是 / 不坠舰。</li>' +
      '<li><b>转场不触发</b>警戒射击（它不是移动），也不改变朝向、护盾、冷却与武器已用标记；到达后按新的形态参与后续阶段的战斗。<b>v0.29 例外（防空导弹）</b>：<b>任何形态 / 层间转场</b>（<code>ground↔air</code> / <code>air↔space</code> / <code>ground↔space</code> 六向）时，敌方防空车的「防空导弹」自带永远警戒（<code>alwaysOverwatch</code>，无需开警戒、不占 AP、每阶段 1 发）对其<b>警戒射击一次</b>（转入太空：离开原战场前用原战场、目标=原位置；其余：切换后用目标战场、目标=新位置；−' + owPenalty + ' 命中；不改变 / 不消耗 <code>unit.overwatch</code>；命中被刀劈 → 仅范围伤害 ' + aaMisSplash28 + '，空中溅射不伤地面单位）；速射高炮不触发；「深降」安全落点判定不变（防空导弹 targets=air，不计入落点禁入区）。</li>' +
      '</ul>' +
      '<div class="help-callout">' + UI.icon('layers') + '<div><b>怎么操作：</b>选中己方多域单位 → 单位面板「形态与转场」。同战场换形态直接点「转为 空中 / 地面」；跨战场转场点「转场 → 太空 · 战场名」进入选格模式，地图<b>紫色高亮格</b>为合法落点，可点击上方战区 / 战术 / 轨道标签切换目标战场，Esc 取消。面板会显示当前形态、可用领域、转场规则与消耗；空中形态的 AP 上限会显示为 <code>当前/上限</code>。</div></div>' +
      '<h4>当前内容的多域单位速查</h4>' + multiTable +
      '<p class="dim" style="font-size:11px">以上数值随当前内容（编辑器保存的版本）自动更新。领域名称与转场判定以引擎 <code>getDomainSwitches</code> 为准。</p>'
    );

    /* ---------- v0.3：有限弹药 / 激光与烟幕 / 围猎光环（动态速查） ---------- */
    var allUnitPairs = Object.keys(c.units || {}).map(function (id) { return { id: id, u: c.units[id] || {} }; });
    var ammoRows = [];
    allUnitPairs.forEach(function (x) {
      (x.u.weapons || []).forEach(function (w, wi) {
        if (w.ammo != null) ammoRows.push('<tr><td><b>' + UI.esc(x.u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(w.name || ('武器 ' + (wi + 1))) + '</td><td class="num">' + w.ammo + '</td><td class="num">' + (w.range != null ? w.range : '—') + '</td><td class="num">' + (w.damage || 0) + '</td><td>' + UI.esc(UI.targetsLabel(w.targets)) + '</td></tr>');
      });
    });
    var ammoTable = ammoRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>武器</th><th>弹药</th><th>射程</th><th>伤害</th><th>可打击</th></tr></thead><tbody>' + ammoRows.join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有有限弹药武器。</p>';
    sec('ammo', 'zap', '十五、有限弹药',
      '<p>有些武器不是无限射击的：模板里写 <code>weapon.ammo</code>（非负整数）后，该武器<b>整场</b>只能开火这么多次（无论命中与否），<b>不随阶段恢复</b>。缺省 / 留空 = 无限。</p>' +
      '<ul>' +
      '<li>运行时剩余与上限在 <code>unit.weaponAmmo</code> / <code>unit.weaponAmmoMax</code> 数组里（<code>null</code> = 无限）；开火成功或未命中都会扣 1。</li>' +
      '<li><code>weaponUsed</code> 仍限制「同一次激活内同一武器只能开火一次」；阶段开始会清除它，但<b>不会补回弹药</b>。<b>v0.61 例外：合成人近战不限次数</b>——铁壁「重盾冲撞 / 近身格斗」、灵能者 / 工程师「近身格斗」、天使（原本已无限）的近战 / range≤1 武器在运行时 <code>unlimited=true</code>，<b>不受 weaponUsed 限制、可连续使用，但每次仍耗 AP</b>；<b>机器人（robot）的「纠缠」仍是单次</b>（不是合成人近战，不 unlimited）。</li>' +
      '<li>弹药为 0 时该武器不可选：按钮显示「弹药耗尽」，引擎的 <code>getAttackTargets / getLegalWeapons / previewAttack / attack</code> 与警戒都会拒绝。</li>' +
      '<li>武器卡显示「弹药 剩余/上限」；无限弹药的武器不显示。编辑器里的「弹药」留空即无限。</li>' +
      '</ul>' +
      '<h4>当前内容的有限弹药速查</h4>' + ammoTable +
      '<p class="dim" style="font-size:11px">表中未列出的武器为无限弹药；数值随当前内容（编辑器保存的版本）自动更新。</p>'
    );

    var laserRows = [], laserCount = 0;
    allUnitPairs.forEach(function (x) {
      (x.u.weapons || []).forEach(function (w, wi) {
        if (!w.laser) return;
        laserCount++;
        laserRows.push('<tr><td><b>' + UI.esc(x.u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(w.name || ('武器 ' + (wi + 1))) + '</td><td class="num">' + (w.range != null ? w.range : '—') + '</td><td class="num">' + (w.damage || 0) + '</td><td class="num">' + (w.accuracy || 0) + '%</td><td>' + UI.esc(UI.targetsLabel(w.targets)) + '</td></tr>');
      });
    });
    var laserTable = laserRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>激光武器</th><th>射程</th><th>伤害</th><th>基础命中</th><th>可打击</th></tr></thead><tbody>' + laserRows.join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有激光武器。</p>';
    var blockTerrs = listTerr.filter(function (t) { return t.blocksLaser; });
    var blockTerrTable = blockTerrs.length
      ? '<table class="help-table"><thead><tr><th>地形</th><th>字符</th><th>掩体</th><th>阻挡激光</th><th>说明</th></tr></thead><tbody>' + blockTerrs.map(function (t) {
          return '<tr><td><b>' + UI.esc(t.name || '') + '</b></td><td class="num">' + UI.esc(t.char || '') + '</td><td class="num">' + (t.cover || 0) + '</td><td>是</td><td>' + ((t.cover || 0) >= 2 ? '普通武器可打入，按掩体 ' + (t.cover || 0) + ' 级计算；激光无法命中其中的目标。' : '位于其中的目标不会被激光命中。') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有阻挡激光的地形。</p>';
    var smokeAbIds = abIds.filter(function (id) { var a = abilities[id] || {}; return a.groundOnly || a.addTerrain; });
    var smokeAbTable = smokeAbIds.length
      ? '<table class="help-table"><thead><tr><th>技能</th><th>效果</th><th>生成地形 / 限制</th><th>消耗 / 冷却</th><th>说明</th></tr></thead><tbody>' + smokeAbIds.map(function (id) {
          var a = abilities[id] || {};
          var tag = (a.addTerrain ? '生成 ' + ((c.terrains && c.terrains[a.addTerrain] && c.terrains[a.addTerrain].name) || a.addTerrain) : '—') + (a.groundOnly ? ' · 仅地面' : '');
          return '<tr><td><b>' + UI.esc(a.name || id) + '</b></td><td>' + UI.esc(EFFECT_NAMES[a.effect] || a.effect || '') + '</td><td>' + UI.esc(tag) + '</td><td class="num">' + UI.esc(abilityCost(a)) + '</td><td>' + UI.esc(a.desc || '') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有生成烟幕 / 仅地面的技能。</p>';
    var spacePairs = allUnitPairs.filter(function (x) {
      var u = x.u;
      return UI.unitDomains(u).indexOf('space') >= 0 || (u.weapons || []).some(function (w) { return (w.targets || []).indexOf('space') >= 0; });
    });
    var spaceTable = spacePairs.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>可作战领域</th><th>轨道力</th><th>坠舰</th><th>武器（弹药 / 激光）</th><th>技能</th></tr></thead><tbody>' + spacePairs.map(function (x) {
          var u = x.u; var doms = UI.unitDomains(u); var wk = u.wreckOnDeath === true ? '总是' : u.wreckOnDeath === false ? '不' : '默认';
          var wl = (u.weapons || []).map(function (w) { return UI.esc(w.name || '?') + (w.ammo != null ? '（弹药 ' + w.ammo + '）' : '') + (w.laser ? '（激光）' : ''); }).join('、') || '—';
          var abs = (u.abilities || []).map(function (id) { return UI.esc((abilities[id] && abilities[id].name) || id); }).join('、') || '—';
          return '<tr><td><b>' + UI.esc(u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(u.side)) + '</td><td>' + UI.esc(doms.map(function (dm) { return UI.domainName(dm); }).join(' / ')) + '</td><td class="num">' + (u.orbitPower || 0) + '</td><td>' + wk + '</td><td>' + wl + '</td><td>' + abs + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有轨道 / 太空单位。</p>';
    sec('laser', 'zap', '十六、激光与烟幕',
      '<p>激光是黑棱帝国的定向能武器（<code>weapon.laser: true</code>）；高萌合成人则用烟幕反制。</p>' +
      '<ul>' +
      '<li><b>无掩体必中</b>：目标没有掩体（cover = 0）时，命中率直接 <b>100%</b> —— 不看闪避、压制与警戒惩罚（v0.8：烟幕有掩体 2，因此烟幕内不是 100%，按普通公式命中，但激光伤害 −75%）。</li>' +
      '<li><b>有掩体</b>：照普通公式计算（基础命中 − 有效闪避 − 掩体 × ' + coverPenalty + ' − 压制等）；围猎光环在此公式里照常生效。</li>' +
      '<li><b>烟幕减伤（v0.8）</b>：烟幕不再带 <code>blocksLaser</code>——激光仍可瞄准 / 命中烟幕内目标（目标列表 / 命中标签会出现，命中率按掩体 2 计），但结算伤害 <b>−75%</b>（<code>laserResist:0.75</code>；对激光武器与轨道激光每跳都生效）。旧「烟幕里打不到」作废。</li>' +
      '<li>仍受射程、最小射程、射界、目标领域与对空高度限制。</li>' +
      '<li><b>烟幕（smoke）</b>：掩体 2 级、可进入、不挡视线、<b>激光伤害 −75%</b>（<code>laserResist:0.75</code>，不再硬挡激光）；普通武器与激光都可打进烟幕，均按掩体 2 级结算，激光再乘 0.25 伤害。</li>' +
      '<li><b>groundOnly</b> 技能（如 v0.34「废物利用」）只能在地面战场使用；轨道 / 太空战场不可用。<b>散射烟雾</b>的定义仍保留（生成烟幕），天使之羽 / 铁壁突击兵 / 合成人灵能者仍拥有；v0.35 起高萌工程师带「自卫手枪 + 布置自动炮塔 / 废物利用 / 开足马力」，不再拥有散射烟雾（旧存档/编辑器可自行加回）。</li>' +
      '<li>单位面板的武器卡会标出「激光」并显示说明；瞄准时命中率标签来自引擎的实际结算（无掩体目标显示 100% 并以青色标出）。</li>' +
      '</ul>' +
      '<h4>当前内容的激光武器速查</h4>' + laserTable +
      '<h4>阻挡激光的地形</h4>' + blockTerrTable +
      '<h4>地形生成 / 仅地面技能速查</h4>' + smokeAbTable +
      '<h4>轨道 / 太空单位速查</h4>' +
      '<p>高萌没有正规战舰：轨道上的战斗力来自缴获舰、一次性裂星炮船，以及能转场升空的天使之羽。缴获舰被击沉后高萌不能再发动轨道齐射；炮船的弹药打光后就没有武器可用。</p>' +
      spaceTable +
      '<p class="dim" style="font-size:11px">以上数据随当前内容（编辑器保存的版本）自动更新；激光 / 弹药 / 光环字段可在编辑器中修改。</p>'
    );

    var auraPairs = allUnitPairs.filter(function (x) { var a = x.u.evasionAura; return a && a.penalty != null; });
    var auraTable = auraPairs.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>光环半径</th><th>每台减闪避</th><th>叠加 / 说明</th></tr></thead><tbody>' + auraPairs.map(function (x) {
          var a = x.u.evasionAura || {};
          return '<tr><td><b>' + UI.esc(x.u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td class="num">' + (a.radius != null ? a.radius : 1) + ' 格</td><td class="num">−' + (a.penalty != null ? a.penalty : 0) + '%</td><td>' + UI.esc(x.u.desc || '') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有带围猎光环的单位；可在编辑器单位页的「围猎光环」中启用。</p>';
    var auraSample = auraPairs.length ? (auraPairs[0].u.evasionAura || {}) : null;
    sec('aura', 'target', '十七、围猎光环',
      '<p><code>unit.evasionAura</code>（<code>{radius, penalty}</code>）是拟造圣骑等单位的围猎能力：同战场内、距离 ≤ radius 的<b>敌方</b>单位，其有效闪避会被压低。</p>' +
      '<ul>' +
      '<li>有效闪避 = <code>max(0, 闪避 − 所有光环 penalty 之和)</code>；多台光环叠加。</li>' +
      '<li>影响所有针对该目标的命中率结算（普通武器，以及激光有掩体时的普通公式）；激光「无掩体必中」仍为 100%。</li>' +
      '<li>不改变目标原始的 <code>evasion</code> 字段，也不影响移动 / 占点；只影响命中计算。</li>' +
      '<li>单位卡会显示「围猎光环 R? · −? 闪避」以及当前单位「受围猎压制」后的有效闪避；地图 tooltip 与命中率标签同样反映这一结果。</li>' +
      '</ul>' +
      (auraSample ? '<div class="help-callout">' + UI.icon('target') + '<div><b>示例：</b>基础闪避 25% 的目标，在一台半径 ' + (auraSample.radius != null ? auraSample.radius : 1) + '、−' + auraSample.penalty + ' 的光环内有效闪避为 ' + Math.max(0, 25 - auraSample.penalty) + '%；被两台覆盖时为 ' + Math.max(0, 25 - 2 * auraSample.penalty) + '%（最低 0%）。</div></div>' : '') +
      '<h4>当前内容的围猎光环速查</h4>' + auraTable +
      '<p class="dim" style="font-size:11px">数值随当前内容（编辑器保存的版本）自动更新。</p>'
    );

    /* ---------- v0.5：真实跨格 footprint / 队形 / 轨道无差别+衰减 / 轨道激光 / 专业防空 / 刀劈 / 后坐力 ---------- */
    var sizeMap = {};
    allUnitPairs.forEach(function (x) {
      var fp = (x.u.footprints || []);
      var cells = fp.length ? ((fp[x.u.shape || 0] && fp[x.u.shape || 0].cells) || fp[0].cells) : [[0, 0]];
      var n = cells.length;
      var rec = { u: x.u, shapes: fp.map(function (sh) { return (sh.name || '队形') + ' ' + (sh.cells || []).length + '格'; }).join(' / '), personnel: x.u.personnel != null ? x.u.personnel : null };
      (sizeMap[n] = sizeMap[n] || []).push(rec);
    });
    var sizeTable = '<table class="help-table"><thead><tr><th>占格（默认队形格数）</th><th>单位（人数 / 可选队形）</th></tr></thead><tbody>' + Object.keys(sizeMap).map(Number).sort(function (a, b) { return b - a; }).map(function (sz) {
      return '<tr><td class="num"><b>' + sz + '</b> 格</td><td>' + sizeMap[sz].map(function (r) { return UI.esc(r.u.name || '?') + (r.personnel != null ? '<span class="dim">（' + r.personnel + ' 人）</span>' : '') + '<div class="dim" style="font-size:10.5px">' + UI.esc(r.shapes || '单格') + '</div>'; }).join('、') + '</td></tr>';
    }).join('') + '</tbody></table>';
    var aaRows = [], missileRows = [], recoilRows = [];
    allUnitPairs.forEach(function (x) {
      (x.u.weapons || []).forEach(function (w) {
        if (w.antiAir) aaRows.push({ u: x.u, w: w });
        if (w.missile) missileRows.push({ u: x.u, w: w });
        if (w.recoil) recoilRows.push({ u: x.u, w: w });
      });
    });
    var aaTable = aaRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>防空武器</th><th>伤害</th><th>命中</th><th>射程</th><th>对空≤</th><th>导弹 / 范围</th><th>警戒（v0.29）</th></tr></thead><tbody>' + aaRows.map(function (r) {
          return '<tr><td><b>' + UI.esc(r.u.name || '?') + '</b></td><td>' + UI.esc(r.w.name || '?') + '</td><td class="num">' + (r.w.damage || 0) + '</td><td class="num">' + (r.w.accuracy || 0) + '%</td><td class="num">' + (r.w.range != null ? r.w.range : '—') + '</td><td class="num">' + (r.w.maxAltitude != null ? r.w.maxAltitude : '—') + '</td><td>' + (r.w.missile ? '导弹' : '—') + (r.w.splash != null && r.w.splash > 0 ? ' · 范围 ' + r.w.splash : '') + '</td><td>' + (r.w.alwaysOverwatch === true ? '永警戒（无需开警戒 / 不占 AP）' : (r.w.antiAir ? '需 1 AP 开警戒' : '—')) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有专业防空武器。</p>';
    var missileTable = missileRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>导弹武器</th><th>伤害</th><th>命中</th><th>范围伤害</th><th>半径</th><th>防空</th></tr></thead><tbody>' + missileRows.map(function (r) {
          return '<tr><td><b>' + UI.esc(r.u.name || '?') + '</b></td><td>' + UI.esc(r.w.name || '?') + '</td><td class="num">' + (r.w.damage || 0) + '</td><td class="num">' + (r.w.accuracy || 0) + '%</td><td class="num">' + (r.w.splash != null ? r.w.splash : 0) + '</td><td class="num">' + (r.w.splashRadius != null ? r.w.splashRadius : 1) + '</td><td>' + (r.w.antiAir ? '是' : '—') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有导弹武器。</p>';
    var recoilTable = recoilRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>武器</th><th>后坐力</th><th>说明</th></tr></thead><tbody>' + recoilRows.map(function (r) {
          return '<tr><td><b>' + UI.esc(r.u.name || '?') + '</b></td><td>' + UI.esc(r.w.name || '?') + '</td><td class="num">' + r.w.recoil + ' 格</td><td>开火后（命中 / 未命中）沿反方向后退；无合法格则原地不动。</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有带后坐力的武器。</p>';
    var deflectPairs = allUnitPairs.filter(function (x) { return x.u.deflectMissiles === true; });
    var deflectTable = deflectPairs.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>闪避</th><th>说明</th></tr></thead><tbody>' + deflectPairs.map(function (x) {
          return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(x.u.side)) + '</td><td class="num">' + (x.u.evasion || 0) + '%</td><td>' + UI.esc(x.u.role || x.u.desc || '') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有会刀劈导弹的单位。</p>';
    var orbitalRows = abIds.filter(function (id) { var a = abilities[id] || {}; return a.targetArena === 'anyGround' || a.effect === 'orbitalLaser' || (a.damageByDistance && a.damageByDistance.length); });
    var orbitalTable = orbitalRows.length
      ? '<table class="help-table"><thead><tr><th>技能</th><th>效果</th><th>按距离伤害</th><th>半径</th><th>持续</th><th>只结算</th><th>友军</th></tr></thead><tbody>' + orbitalRows.map(function (id) {
          var a = abilities[id] || {};
          var dd = a.damageByDistance && a.damageByDistance.length ? a.damageByDistance.join(' / ') : (a.damage != null ? a.damage : '—');
          var ff = a.affects === 'all' ? '也伤（无差别）' : '不伤（enemies）';
          return '<tr><td><b>' + UI.esc(a.name || id) + '</b></td><td>' + UI.esc(a.effect === 'orbitalLaser' ? '轨道激光' : '范围打击') + '</td><td class="num">' + UI.esc(dd) + '</td><td class="num">' + (a.radius != null ? a.radius : 0) + '</td><td class="num">' + (a.effect === 'orbitalLaser' ? (a.duration != null ? a.duration + ' 回合（追踪）' : '—') : '—') + '</td><td>' + UI.esc(a.targetDomains && a.targetDomains.length ? a.targetDomains.map(function (d) { return UI.domainName(d); }).join(' / ') : '不限') + '</td><td>' + UI.esc(ff) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有轨道技能。</p>';
    var orbStrike = null, orbLaser = null;
    orbitalRows.forEach(function (id) { var a = abilities[id] || {}; if (a.effect === 'strike' && a.damageByDistance && !orbStrike) orbStrike = a; if (a.effect === 'orbitalLaser' && !orbLaser) orbLaser = a; });
    /* v0.6：指挥节点/旗舰表、增派/遭遇战新单位表 */
    var cmdUnitRows = allUnitPairs.filter(function (x) { return x.u.commandNode || x.u.flagship; });
    var cmdTable = cmdUnitRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>指挥节点</th><th>旗舰</th><th>说明</th></tr></thead><tbody>' + cmdUnitRows.map(function (x) {
          return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + ' · ' + UI.esc((x.u.domains || []).map(function (d) { return UI.domainName(d); }).join('/')) + '</div></td><td>' + UI.esc(UI.sideName(x.u.side)) + '</td><td>' + (x.u.commandNode ? '是' : '—') + '</td><td>' + (x.u.flagship ? '是' : '—') + '</td><td>' + UI.esc(x.u.role || x.u.desc || '') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有指挥节点 / 旗舰单位。</p>';
    var cmdPenaltyTable = '<table class="help-table"><thead><tr><th>失去的层 / 单位</th><th>本层惩罚</th><th>连带 / 轨道禁用</th></tr></thead><tbody>' +
      '<tr><td><b>轨道层</b>（轨道指挥节点损失）</td><td>帝国轨道技能不可用（轨道轰炸（原轨道齐射） / 轨道激光）</td><td>战区帝国命中 −5；战术帝国命中 −5</td></tr>' +
      '<tr><td><b>战区层</b>（战区指挥节点损失）</td><td>战区帝国命中 −10</td><td>战术帝国命中 −5</td></tr>' +
      '<tr><td><b>战术层</b>（战术指挥节点损失）</td><td>战术帝国命中 −10</td><td>—</td></tr>' +
      '<tr><td><b>旗舰（联合体）</b>（apex_captured 被击沉）</td><td colspan="2">Apex 全体命中 −8（整场永久）；想定无旗舰则无；联合体没有指挥链惩罚</td></tr></tbody></table>';
    var newUnitRows = allUnitPairs.filter(function (x) { return x.id === 'concord_spacefighter' || x.id === 'apex_interceptor'; });
    var newUnitTable = newUnitRows.length
      ? '<table class="help-table"><thead><tr><th>遭遇战单位</th><th>阵营</th><th>领域</th><th>空中 AP 惩罚</th><th>移动</th><th>HP / 盾 / 甲 / 闪</th><th>占格</th><th>武器</th></tr></thead><tbody>' + newUnitRows.map(function (x) {
          var u = x.u, cells = (u.footprints && u.footprints[u.shape || 0] && u.footprints[u.shape || 0].cells) || (u.footprints && u.footprints[0] && u.footprints[0].cells) || [[0, 0]];
          var ws = (u.weapons || []).map(function (w) { return UI.esc(w.name || '') + ' ' + (w.damage != null ? w.damage : '?') + '/' + (w.accuracy != null ? w.accuracy : '?') + '%（' + UI.esc((w.targets || []).map(function (t) { return UI.domainName(t); }).join('/')) + '，射程 ' + (w.range != null ? w.range : '?') + '）'; }).join('<br>');
          return '<tr><td><b>' + UI.esc(u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(u.side)) + '</td><td>' + UI.esc((u.domains || []).map(function (d) { return UI.domainName(d); }).join(' / ')) + '</td><td class="num">' + (u.airApPenalty != null ? u.airApPenalty : '—') + '</td><td class="num">' + (u.move != null ? u.move : '—') + '</td><td class="num">' + (u.hp != null ? u.hp : '?') + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + ' / ' + (u.evasion != null ? u.evasion : 0) + '%</td><td class="num">' + cells.length + ' 格</td><td>' + ws + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有遭遇战新单位。</p>';
    /* v0.7：地图尺寸 / 射程 / 炮塔 / 空中速度 / 战略支援 */
    var mapTable = '<table class="help-table"><thead><tr><th>想定</th><th>战场尺寸（v0.7 ×1.5）</th></tr></thead><tbody>' + (c.scenarios || []).map(function (s) {
      var dims = Object.keys(s.arenas || {}).map(function (aid) { var a = s.arenas[aid] || {}; return UI.esc(UI.layerName((a.type || aid))) + ' ' + (a.width || '?') + '×' + (a.height || '?'); }).join(' · ');
      return '<tr><td><b>' + UI.esc(s.name || s.id) + '</b></td><td>' + dims + '</td></tr>';
    }).join('') + '</tbody></table>';
    var rangeRows = [];
    allUnitPairs.forEach(function (x) { (x.u.weapons || []).forEach(function (w) { rangeRows.push({ u: x.u, w: w }); }); });
    var rangeTable = rangeRows.length
      ? '<table class="help-table"><thead><tr><th>单位</th><th>武器</th><th>伤害</th><th>射程（×2；近战=1）</th><th>命中</th><th>导弹 / 范围</th><th>目标</th></tr></thead><tbody>' + rangeRows.map(function (r) {
          return '<tr><td>' + UI.esc(r.u.name || '?') + '</td><td>' + UI.esc(r.w.name || '?') + '</td><td class="num">' + (r.w.damage != null ? r.w.damage : '?') + '</td><td class="num">' + (r.w.range != null ? r.w.range : '1') + '</td><td class="num">' + (r.w.accuracy != null ? r.w.accuracy : '?') + '%</td><td>' + (r.w.missile ? '导弹' : '—') + (r.w.splash != null && r.w.splash > 0 ? ' · 溅射 ' + r.w.splash : '') + '</td><td>' + UI.esc((r.w.targets || []).map(function (t) { return UI.domainName(t); }).join('/')) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有武器。</p>';
    var turretUnits = allUnitPairs.filter(function (x) { return x.u.turret === true; });
    var turretTable = turretUnits.length
      ? '<table class="help-table"><thead><tr><th>炮塔单位</th><th>当前朝向规则</th></tr></thead><tbody>' + turretUnits.map(function (x) { return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>移动后自动朝向射界/射程内「可一发击毁」或威胁最高的目标；炮塔只影响 facing / 射界，不消耗额外 AP。</td></tr>'; }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有炮塔单位。</p>';
    var airUnits = allUnitPairs.filter(function (x) { return (x.u.domains || []).indexOf('air') >= 0; });
    var airMoveTable = airUnits.length
      ? '<table class="help-table"><thead><tr><th>可空中的单位</th><th>移动</th><th>空中 AP 惩罚</th><th>说明</th></tr></thead><tbody>' + airUnits.map(function (x) {
          return '<tr><td>' + UI.esc(x.u.name || '?') + '</td><td class="num">' + (x.u.move != null ? x.u.move : '—') + '</td><td class="num">' + (x.u.airApPenalty != null ? x.u.airApPenalty : '—') + '</td><td>' + (x.id === 'concord_fighter' ? UI.esc(x.u.name || '大气猎手') + '：移动 ' + (x.u.move != null ? x.u.move : 18) + '，无空中 AP 惩罚，可在战术层一次横穿大半张地图' : (x.u.airApPenalty ? '空中每阶段 AP 上限 −' + x.u.airApPenalty : '空中无额外 AP 惩罚')) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有可空中的单位。</p>';
    var supportAb = abilities.concord_strategic_support || {};
    var supportUs = allUnitPairs.filter(function (x) { return (x.u.abilities || []).indexOf('concord_strategic_support') >= 0; });
    var supportTable = supportUs.length
      ? '<table class="help-table"><thead><tr><th>使用单位</th><th>阵营</th><th>技能字段</th></tr></thead><tbody>' + supportUs.map(function (x) {
          return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(x.u.side)) + '</td><td>来源 <code>' + UI.esc(supportAb.sourceArenaType || 'theater') + '</code> · 目标 <code>' + UI.esc(supportAb.targetArena || 'anyGround') + '</code> · 半径 ' + (supportAb.radius != null ? supportAb.radius : 2) + ' · 伤害 ' + UI.esc((supportAb.damageByDistance || [14, 8, 4]).join('/')) + ' · ' + (supportAb.affects === 'all' ? '无差别' : 'enemies') + ' · ' + (supportAb.requiresOrbitalControl ? '需制轨权' : '不消耗制轨权') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="dim">当前内容没有战略火力支援技能。</p>';
    /* v0.8：AP / 精英 / 永警戒 / 天使歼击炮 / 近防炮 / 烟雾减伤 / 新单位 / 陨星之手 */
    var apUnits = allUnitPairs.filter(function (x) { return x.u.ap != null; });
    var apTable = '<table class="help-table"><thead><tr><th>单位</th><th>AP</th><th>说明</th></tr></thead><tbody>' + apUnits.map(function (x) { return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td class="num"><b>' + x.u.ap + '</b></td><td>' + (x.u.ap > baseAP ? '精英：高于基础 AP（' + baseAP + '）' : '低于基础 AP：舰船 / 特殊模板') + '</td></tr>'; }).join('') + '</tbody></table>';
    var alwaysUnits = allUnitPairs.filter(function (x) { return x.u.alwaysOverwatch === true; });
    var alwaysTable = alwaysUnits.length ? '<table class="help-table"><thead><tr><th>永警戒单位</th><th>近防炮</th><th>说明</th></tr></thead><tbody>' + alwaysUnits.map(function (x) { return '<tr><td><b>' + UI.esc(x.u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + ((x.u.weapons || []).some(function (w) { return w.ciws; }) ? '有（警戒优先 / 不吃 −10）' : '无') + '</td><td>每轮开始 / 结束激活后自动警戒；一轮一次。</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有永警戒单位。</p>';
    var akRows = [], ciwsRows = [], v08Rows = [];
    allUnitPairs.forEach(function (x) {
      if (['concord_angel_hunter', 'concord_angel_hunter_ground', 'concord_cruiser', 'apex_fireboat'].indexOf(x.id) >= 0) v08Rows.push(x);
      (x.u.weapons || []).forEach(function (w) { if (w.angelKiller) akRows.push({ u: x.u, w: w }); if (w.ciws) ciwsRows.push({ u: x.u, w: w }); });
    });
    var akTable = akRows.length ? '<table class="help-table"><thead><tr><th>单位</th><th>天使歼击炮</th><th>伤害 / 命中</th><th>射程 / 射界</th><th>冷却</th><th>压制</th></tr></thead><tbody>' + akRows.map(function (r) { return '<tr><td>' + UI.esc(r.u.name || '?') + '</td><td><b>' + UI.esc(r.w.name || '?') + '</b></td><td class="num">' + (r.w.damage != null ? r.w.damage : '?') + ' / ' + (r.w.accuracy != null ? r.w.accuracy : '?') + '%</td><td class="num">' + (r.w.range != null ? r.w.range : '?') + ' / ' + (r.w.arc != null ? r.w.arc + '°' : '—') + '</td><td class="num">' + (r.w.cooldown != null ? r.w.cooldown : '—') + '</td><td class="num">' + (r.w.suppression != null ? r.w.suppression : 0) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有天使歼击炮。</p>';
    var ciwsTable = ciwsRows.length ? '<table class="help-table"><thead><tr><th>单位</th><th>近防炮</th><th>伤害 / 命中</th><th>射程 / 射界</th><th>AP</th></tr></thead><tbody>' + ciwsRows.map(function (r) { return '<tr><td>' + UI.esc(r.u.name || '?') + '</td><td><b>' + UI.esc(r.w.name || '?') + '</b></td><td class="num">' + (r.w.damage != null ? r.w.damage : '?') + ' / ' + (r.w.accuracy != null ? r.w.accuracy : '?') + '%</td><td class="num">' + (r.w.range != null ? r.w.range : '?') + ' / ' + (r.w.arc != null ? r.w.arc + '°' : '360°') + '</td><td class="num">' + (r.w.apCost != null ? r.w.apCost : 1) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有近防炮。</p>';
    var v08Table = v08Rows.length ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>HP / 盾 / 甲 / 闪</th><th>移动 / AP</th><th>永警戒</th><th>武器</th></tr></thead><tbody>' + v08Rows.map(function (x) {
      var u = x.u, ws = (u.weapons || []).map(function (w) { return UI.esc(w.name || '') + ' ' + (w.damage != null ? w.damage : '?') + '/' + (w.range != null ? w.range : '?') + (w.angelKiller ? '（天使歼击' + (w.cooldown ? '·冷却' + w.cooldown : '') + '）' : '') + (w.ciws ? '（近防炮）' : '') + (w.suppression ? ' 压' + w.suppression : ''); }).join('<br>');
      return '<tr><td><b>' + UI.esc(u.name || x.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(u.side)) + '</td><td class="num">' + (u.hp != null ? u.hp : '?') + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + ' / ' + (u.evasion != null ? u.evasion : 0) + '%</td><td class="num">' + (u.move != null ? u.move : '?') + ' / ' + (u.ap != null ? u.ap : baseAP) + '</td><td>' + (u.alwaysOverwatch ? '是' : '否') + '</td><td>' + ws + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有天使歼击舰 / 炮车。</p>';
    var smokeTerrs = Object.keys(c.terrains || {}).filter(function (tid) { var t = c.terrains[tid]; return t && (t.laserResist != null || t.blocksLaser === true); });
    var smokeTable = smokeTerrs.length ? '<table class="help-table"><thead><tr><th>地形</th><th>掩体</th><th>挡激光</th><th>激光减伤</th><th>说明</th></tr></thead><tbody>' + smokeTerrs.map(function (tid) { var t = c.terrains[tid]; return '<tr><td><b>' + UI.esc(t.name || tid) + '</b> <span class="dim">' + UI.esc(tid) + '</span></td><td class="num">' + (t.cover != null ? t.cover : 0) + '</td><td>' + (t.blocksLaser ? '是' : '否') + '</td><td class="num">' + (t.laserResist ? '−' + Math.round(t.laserResist * 100) + '%' : '—') + '</td><td>' + (t.laserResist ? '激光仍可命中，伤害 ×' + (1 - t.laserResist) + '（按掩体 ' + (t.cover != null ? t.cover : 0) + ' 计命中）' : '阻挡激光') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有激光相关地形。</p>';
    var wreckAb = abilities.apex_wreck_push || {};
    /* v0.10：速射多段 / 战果 VP-CP / 普通合成人加强 */
    var vpR = (c.rules && c.rules.vp) || {};
    var vpD = UI.vpRules({ rules: { vp: vpR } });
    var multiRows = [];
    allUnitPairs.forEach(function (x) { (x.u.weapons || []).forEach(function (w) { if ((Number(w.shots) || 1) > 1) multiRows.push({ u: x.u, w: w }); }); });
    var multiTable = multiRows.length ? '<table class="help-table"><thead><tr><th>单位</th><th>速射武器</th><th>每段×发数=总伤</th><th>命中</th><th>射程 / 弧</th><th>压制</th><th>对甲 2 时每段</th></tr></thead><tbody>' + multiRows.map(function (r) { var w = r.w; return '<tr><td>' + UI.esc(r.u.name || '?') + '<div class="dim" style="font-size:10.5px">' + UI.esc(r.u.id) + '</div></td><td><b>' + UI.esc(w.name || '?') + '</b></td><td class="num"><b>' + (Number(w.damage) || 0) + '×' + w.shots + '=' + ((Number(w.damage) || 0) * w.shots) + '</b></td><td class="num">' + (w.accuracy != null ? w.accuracy + '%' : '—') + '</td><td class="num">' + (w.range != null ? w.range : '?') + (w.arc != null ? ' / ' + w.arc + '°' : '') + '</td><td class="num">' + (w.suppression != null ? w.suppression : 0) + '</td><td class="num">' + Math.max(0, (Number(w.damage) || 0) - 2) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有速射多段武器。</p>';
    var vpTable = '<table class="help-table"><thead><tr><th>战果</th><th>获得者</th><th>奖励</th><th>当前内容值</th></tr></thead><tbody>' +
      '<tr><td>击毁天使之羽</td><td>黑棱帝国</td><td>VP</td><td class="num">+' + vpD.angelKill + ' VP</td></tr>' +
      '<tr><td>击毁普通合成人（铁壁突击兵 / 合成人灵能者 / 高萌工程师）</td><td>黑棱帝国</td><td>v0.39 取消（0）</td><td class="num">0（v0.10–v0.38 曾 +1 CP）</td></tr>' +
      '<tr><td>击毁帝国指挥单位（commandNode）</td><td>高萌联合体</td><td>VP</td><td class="num">+' + vpD.commandKill + ' VP</td></tr>' +
      '<tr><td>断点破坏据点（apex_sabotage，每据点一次；据点受损、收益减半、仍可占）</td><td>高萌联合体</td><td>VP</td><td class="num">+' + vpD.sabotage + ' VP</td></tr>' +
      '<tr><td>清空轨道层（该层帝国单位全灭）</td><td>高萌联合体</td><td>VP（每层一次）</td><td class="num">+' + vpD.layerClear.orbit + ' VP</td></tr>' +
      '<tr><td>清空战区层</td><td>高萌联合体</td><td>VP（每层一次）</td><td class="num">+' + vpD.layerClear.theater + ' VP</td></tr>' +
      '<tr><td>清空战术层</td><td>高萌联合体</td><td>VP（每层一次）</td><td class="num">+' + vpD.layerClear.tactical + ' VP</td></tr>' +
      '<tr><td>占领据点</td><td>双方</td><td>VP（不变）</td><td class="num">按想定据点 / 轮末结算</td></tr>' +
      '</tbody></table>';
    var ordIds = ['apex_bulwark', 'apex_mage', 'apex_commander'];
    var ordUnits = allUnitPairs.filter(function (x) { return ordIds.indexOf(x.id) >= 0; });
    var ordTable = ordUnits.length ? '<table class="help-table"><thead><tr><th>普通合成人</th><th>HP / 盾 / 甲 / 闪避</th><th>AP</th><th>强度武器（每段×发数 / 弹药）</th></tr></thead><tbody>' + ordUnits.map(function (x) { var u = x.u; var ws = (u.weapons || []).map(function (w) { return UI.esc(w.name || '') + ' ' + (w.shots > 1 ? (w.damage + '×' + w.shots) : w.damage) + (w.ammo != null ? '（ammo ' + w.ammo + '）' : ''); }).join(' / '); return '<tr><td><b>' + UI.esc(u.name || x.id) + '</b></td><td class="num">' + (u.hp != null ? u.hp : '?') + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + ' / ' + (u.evasion != null ? u.evasion : 0) + '%</td><td class="num">' + (u.ap != null ? u.ap : baseAP) + '</td><td>' + ws + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有普通合成人。</p>';
    /* v0.11：断点破坏 / 大兵团 */
    var sabAb = abilities.apex_sabotage || {};
    var sabOwners = allUnitPairs.filter(function (x) { return (x.u.abilities || []).indexOf('apex_sabotage') >= 0; });
    var sabTable = '<table class="help-table"><thead><tr><th>技能</th><th>拥有者</th><th>AP / CP</th><th>目标 / 距离</th><th>效果</th></tr></thead><tbody><tr><td><b>' + UI.esc(sabAb.name || '断点破坏') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(sabAb.effect || 'sabotage') + '</div></td><td>' + (sabOwners.length ? sabOwners.map(function (x) { return UI.esc(x.u.name || x.id) + ' <span class="dim">' + UI.esc(x.id) + '</span>'; }).join('<br>') : '—') + '</td><td class="num">' + (sabAb.apCost != null ? sabAb.apCost : 2) + ' AP / ' + (sabAb.cpCost != null ? sabAb.cpCost : 0) + ' CP</td><td>据点（<code>' + UI.esc(sabAb.target || 'objective') + '</code>）；当前战场距离 ≤' + (sabAb.range != null ? sabAb.range : 3) + '；不跨层</td><td>据点 <code>destroyed:true</code> 永久失效（双方不再得分）；Apex <b>+' + vpD.sabotage + ' VP</b>（<code>rules.vp.sabotage</code>）；每据点一次</td></tr></tbody></table>';
    var forceRows = [];
    (c.scenarios || []).forEach(function (sc) {
      if (!sc.arenas) return;
      Object.keys(sc.arenas).forEach(function (aid) {
        var ar = sc.arenas[aid]; var cc = 0, aa = 0;
        (ar.units || []).forEach(function (ud) { var sd = (c.units[ud.type] || {}).side || ud.side; if (sd === 'concord') cc++; else if (sd === 'apex') aa++; });
        if (!cc && !aa) return;
        forceRows.push({ sc: sc.name || sc.id, scid: sc.id, aid: aid, type: ar.type || aid, cc: cc, aa: aa, total: cc + aa });
      });
    });
    var forceTable = forceRows.length ? '<table class="help-table"><thead><tr><th>想定</th><th>战场</th><th>黑棱帝国</th><th>高萌联合体</th><th>合计</th></tr></thead><tbody>' + forceRows.map(function (r) { return '<tr><td>' + UI.esc(r.sc) + '<div class="dim" style="font-size:10.5px">' + UI.esc(r.scid) + '</div></td><td>' + UI.esc(UI.layerName(r.type)) + '</td><td class="num"><b>' + r.cc + '</b></td><td class="num">' + r.aa + '</td><td class="num">' + r.total + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有想定。</p>';
    /* v0.12：同格搏杀 / 陆行巡洋舰 */
    var duelUnits = allUnitPairs.filter(function (x) { return x.u.infiltrator === true || x.u.infantry === true; });
    var duelTable = duelUnits.length ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>标记</th><th>HP / 盾 / 甲 / 闪</th><th>同格规则</th></tr></thead><tbody>' + duelUnits.map(function (x) { var u = x.u; return '<tr><td><b>' + UI.esc(u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(u.side)) + '</td><td><code>' + (u.infiltrator ? 'infiltrator' : 'infantry') + '</code></td><td class="num">' + (u.hp != null ? u.hp : '?') + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + ' / ' + (u.evasion != null ? u.evasion : 0) + '%</td><td>' + (u.infiltrator ? '可钻入敌方步兵格；同格有敌步兵时闪避 ×0.4、被步兵近战 25% 自伤、被其他远程 40% 误伤/误中。' : '被敌方合成人钻入同格：自己攻击它 25% 自伤；其他友军远程（range>1）攻击它命中后 40% 误伤/误中。') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有同格搏杀单位。</p>';
    var landU = (c.units || {}).concord_landcruiser || {};
    var landTable = landU.weapons ? '<table class="help-table"><thead><tr><th>陆行巡洋舰武器</th><th>伤害</th><th>命中</th><th>射程 / 最小</th><th>弧</th><th>弹药 / 冷却</th><th>特殊</th></tr></thead><tbody>' + landU.weapons.map(function (w) { return '<tr><td><b>' + UI.esc(w.name || '?') + '</b></td><td class="num">' + (w.shots > 1 ? (w.damage + '×' + w.shots + '=' + (w.damage * w.shots)) : (w.damage != null ? w.damage : '?')) + '</td><td class="num">' + (w.accuracy != null ? w.accuracy + '%' : '—') + '</td><td class="num">' + (w.range != null ? w.range : '?') + (w.minRange ? ' / min ' + w.minRange : '') + '</td><td class="num">' + (w.arc != null ? w.arc + '°' : '—') + '</td><td class="num">' + (w.ammo != null ? 'ammo ' + w.ammo : '—') + (w.cooldown ? ' / cd ' + w.cooldown : '') + '</td><td>' + (w.angelKiller ? '天使歼击（舰载）' : '') + (w.ciws ? '近防炮 CIWS' : '') + (w.suppression ? ' 压制 ' + w.suppression : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有陆行巡洋舰。</p>';
    var deepRows = allUnitPairs.filter(function (x) { return x.u.deepStrike === true || (Number(x.u.orbitPower) || 0) > 0; });
    var deepTable = deepRows.length ? '<table class="help-table"><thead><tr><th>单位</th><th>阵营</th><th>深降</th><th>轨道力</th><th>残骸</th><th>说明</th></tr></thead><tbody>' + deepRows.map(function (x) { var u = x.u; return '<tr><td><b>' + UI.esc(u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td>' + UI.esc(UI.sideName(u.side)) + '</td><td>' + (u.deepStrike ? '是' : '—') + '</td><td class="num">' + (u.orbitPower || 0) + '</td><td>' + (u.wreckOnDeath ? '是' : '—') + '</td><td>' + (u.deepStrike ? '跨战场转场 / 增援：任意安全格（敌警戒射程外）；进入轨道贡献 ' + (u.orbitPower || 0) + ' 轨道力。' : '进入轨道时按 orbitPower 计制轨权；被击毁产残骸。') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有深降 / 轨道力单位。</p>';

    sec('size', 'move', '十八、占格与队形（真实跨格）',
      '<p>v0.5 起，占格是<b>真正的跨格 footprint</b>：每个单位模板有一组形状（<code>footprints</code>），每个形状是若干相对锚点 [0,0] 的六角格；单位占用这些格（地图上渲染为多格轮廓）。<b>一 hex 只容一个单位</b>（敌我友均不可重叠），v0.4 的「同格容量权重」成为历史。</p>' +
      '<ul>' +
      '<li><b>锚点</b>：单位位置 <code>x,y</code> 总是某个格；射程 / 朝向 / 射界 / 视线 / 掩体 / 移动落点 / 技能中心按锚点；占格 / 占点 / AoE / 溅射按「任一格」（取 footprint 最近格距）。</li>' +
      '<li><b>形状规则</b>：必须包含 [0,0]、全部唯一、6 邻接连通；<b>各队形格数可以不同</b>；内容 <code>size</code> = 默认队形格数，运行时按当前队形格数占格。</li>' +
      '<li><b>占格 / 尺寸（v0.34 随用户编辑器改动）</b>：机动步兵班 5 格 / 5 人（密集 / 横线 / 楔形）；重武器班 2 格 / 2 人；<b>大气猎手 / 空天战机 1 格</b>；无人机 / 天使 / 合成人灵能者 / 高萌工程师 / 铁壁突击兵 / 自动炮塔 1 格；裂星炮船 / 拟造圣骑 / 天使歼击舰 2 格；<b>突击机器人 3 格</b>；武装炮艇 / 自行火炮 / 防空车 / 护卫舰 / 轨道防御设施 4 格；<b>天使歼击炮车 5 格</b>；主战坦克 / 突击机甲 / 激光战车 / 指挥车 / 巡洋舰 / 缴获巡洋舰 7 格；陆行巡洋舰 / 航空母舰 12 格；具体以编辑器 / 单位卡为准。</li>' +
      '<li><b>移动 / 部署 / 增援 / 转场</b>：目标锚点上的整个 footprint 必须在地图内、可通行、不被任何其它单位占用（含友军）；移动 BFS 仍在锚点上、按锚点地形消耗。</li>' +
      '<li><b>占点</b>：只要单位<b>任一格</b>踩在据点上就算控制（大单位可同时压多个点）。<b>AoE / 轨道 / 溅射</b>：命中任何一格即受影响，伤害按最近格距取。</li>' +
      '<li><b>换队形</b>：单位卡「队形」区可花 <b>1 AP</b> 切到同模板的其它形状（仅当前激活单位；锚点 / 朝向不变；新形状所有格必须合法）。AI 可不用；人类可换。</li>' +
      '<li><b>编辑器</b>：单位页「占格形状 / 队形」迷你六角网格点选增删；含锚点 / 连通校验；<b>各队形格数可不同</b>，改当前队形不会动其它队形；内容 <code>size</code> 跟默认队形，切换队形时按该队形格数占格/移动；可新增 / 删除 / 命名队形并设默认队形。</li>' +
      '<li>坠舰伤害与冲击半径按 <code>min(size, 4)</code> 计算（避免 7 格舰的坠舰炸穿平衡）。</li>' +
      '</ul>' +
      '<h4>当前内容的占格速查（按默认队形格数）</h4>' + sizeTable +
      '<p class="dim" style="font-size:11px">v0.5：真实跨格 + 视觉放大；一格一单位；size = footprint 格数。数值随当前内容自动更新。</p>'
    );

    sec('orbital', 'orbit', '十九、轨道轰炸（原轨道齐射）与轨道激光（v0.37：旧船回原版 / 天谴者专享）',
      '<p>v0.5 的轨道打击是<b>无差别</b>的：不再有「对天使特攻 +12」，也不再只在半径内有天使时才误伤——<b>所有轨道攻击都伤友军</b>，并按距离衰减。<b>v0.36</b>「轨道齐射」改名<b>「轨道轰炸」</b>；<b>v0.37 回调</b>：<b>只有天谴者</b>享受便宜轨道（专享 0 CP / 1 AP / 每回合 2 次轰炸 + 2 AP / 1 CP / 每回合 1 次激光）；巡洋舰回原版（轨道轰炸 2 CP / 1 AP / 冷却 1；轨道激光 1 AP / 2 CP / 冷却 1）；护卫舰无轨道轰炸、只剩原版轨道激光（1 AP / 2 CP / 冷却 1）；高萌「缴获齐射」不变（2 CP / 1 AP / 冷却 2）。</p>' +
      '<ul>' +
      '<li><b>轨道轰炸（strike，原轨道齐射）</b>：半径 2；<code>affects:\'all\'</code>；<code>targetDomains:[\'ground\']</code>（只打地面；空中 / 入轨不吃）；<code>damageByDistance</code>：中心 <b>32</b> / 1 环 <b>20</b> / 2 环 <b>12</b>（按 footprint 最近格距）。帝国「轨道轰炸」与高萌「缴获齐射」数值相同、都无差别；<b>v0.37 分两种</b>：巡洋舰用原版 <code>concord_orbital_strike</code>（<b>2 CP / 1 AP / 冷却 1 轮</b>，无 usesPerRound）；天谴者用专享 <code>concord_harbinger_bombard</code>（<b>0 CP / 1 AP / 无冷却 / 每回合 2 次</b>）；命中天使仍 +1 CP（两种帝国轨道轰炸都按 id / 名称判定）。' + (orbStrike ? '当前巡洋舰版：' + UI.esc(orbStrike.name || '') + ' = ' + UI.esc((orbStrike.damageByDistance || []).join(' / ')) + '（' + (orbStrike.apCost != null ? orbStrike.apCost : '?') + ' AP / ' + (orbStrike.cpCost || 0) + ' CP / ' + (orbStrike.usesPerRound != null ? '每回合 ' + orbStrike.usesPerRound + ' 次' : '冷却 ' + (orbStrike.cooldown != null ? orbStrike.cooldown : 1) + ' 轮') + '）。' : '') + (strike37.name ? ' 天谴者专享：' + UI.esc(strike37.name) + ' = ' + (strike37.apCost != null ? strike37.apCost : 1) + ' AP / ' + (strike37.cpCost || 0) + ' CP / 每回合 ' + (strike37.usesPerRound != null ? strike37.usesPerRound : 2) + ' 次。' : '') + '</li>' +
      '<li><b>轨道激光（orbitalLaser）</b>' + (orbLaser ? '：当前「' + UI.esc(orbLaser.name || '') + '」' : '') + '。<b>v0.37 分两种</b>：巡洋舰 / 护卫舰用原版 <code>concord_orbital_laser</code>（<b>' + (laserOld37.apCost != null ? laserOld37.apCost : 1) + ' AP / ' + (laserOld37.cpCost != null ? laserOld37.cpCost : 2) + ' CP / 冷却 ' + (laserOld37.cooldown != null ? laserOld37.cooldown : 1) + ' 轮</b>，无 usesPerRound）；天谴者用专享 <code>concord_harbinger_laser</code>（<b>' + (laser37.apCost != null ? laser37.apCost : 2) + ' AP / ' + (laser37.cpCost != null ? laser37.cpCost : 1) + ' CP / 每回合 ' + (laser37.usesPerRound != null ? laser37.usesPerRound : 1) + ' 次</b>）。锁定任一地面战场上的一个敌方地面单位（目标格 / 任一格均可；同格多个按最高 HP）→ 立即结算一次；之后每个<b>轨道阶段开始</b>追踪结算，持续 <code>duration</code> 回合（当前 ' + (orbLaser && orbLaser.duration != null ? orbLaser.duration : 3) + ' 回合，含施放当回合）；中心 <b>12</b> / 周围一圈 <b>4</b>（' + (orbLaser && orbLaser.damageByDistance ? orbLaser.damageByDistance.join(' / ') : '12 / 4') + '；无差别，友军也伤；固定伤害、无天使特攻）。目标移动则<b>追踪其当前锚点</b>；目标死亡 / 离开地面 / 升空则光束结束。</li>' +
      '<li><b>光束倒计时</b>：地图上显示持续光束、目标格光圈与「剩余 N 轮」标签；地图 chips 也会列「轨道激光：目标 · 剩余 N 轮」；每轮轨道阶段开始结算后剩余 −1，到 0 消失。</li>' +
      '<li><b>轨道反应</b>' + (allUnitPairs.some(function (x) { return x.u.orbitalReaction; }) ? '（当前：' + allUnitPairs.filter(function (x) { return x.u.orbitalReaction; }).map(function (x) { return UI.esc(x.u.name); }).join('、') + '）' : '') + '：每次轨道伤害（齐射 / 激光每轮 tick）结算<b>前</b>，带 <code>orbitalReaction</code> 的单位按有效闪避（基础闪避（地面 ' + angEvG30 + ' / 空中 ' + angEvA30 + ' / 太空 ' + angEvS30 + '，经透支/同格/过载修正后）− 压制×' + supPen30 + ' − 围猎光环）÷10 取步数（上限 3），朝远离中心方向逐格移动；压制 / 围猎会减少步数；普通合成人无反应。齐射时移出半径即不吃伤害，否则按新距离衰减；激光锁定目标移动后仍被追踪。</li>' +
      '<li><b>预览</b>：瞄准 / 悬停时按距离显示每个受影响单位的预计伤害（友军为红色标签），并警告「无差别 · 友军 N 个在半径内」；技能卡标「伤害 32/20/12」「无差别」「持续时间」等。日志前缀【无差别·友军也伤】/【轨道激光】/【轨道规避】。</li>' +
      '<li><b>v0.37 费用 / 次数 / 拥有者</b>：<b>巡洋舰</b>——原版轨道轰炸 <b>2 CP / 1 AP / 冷却 1</b> + 原版轨道激光 <b>1 AP / 2 CP / 冷却 1</b>；<b>护卫舰</b>——<b>只有原版轨道激光 1 AP / 2 CP / 冷却 1</b>（无轨道轰炸）；<b>天谴者</b>——专享轨道轰炸 <b>0 CP / 1 AP / 每回合 2 次</b> + 专享轨道激光 <b>2 AP / 1 CP / 每回合 1 次</b>（只有它享受便宜轨道；每回合 2 次/1 次按单位 roundUses 计数，回合开始重置）；高萌缴获舰只有缴获齐射（2 CP / 1 AP / 冷却 2，不改）。均要求制轨权，目标为任一地面战场。</li>' +
      '<li><b>指挥链中断（v0.6）</b>：帝国轨道指挥节点（巡洋舰）损失 → <code>orbitalDisabled</code>：帝国所有 <code>requiresOrbitalControl</code> 的轨道技能不可用（按钮禁用且技能卡标「轨道禁用」）；轨道层不可增派，故整场禁用。Apex 的缴获齐射不受影响。</li>' +
      '</ul>' +
      '<h4>当前内容的轨道技能速查</h4>' + orbitalTable +
      '<p class="dim" style="font-size:11px">按距离伤害 = damageByDistance（中心 / 环1 / 环2…）；友军列 = affects；数值随当前内容自动更新。</p>'
    );

    sec('antiair', 'target', '二十、专业防空与导弹',
      '<p><code>antiAir:true</code> 标记专业防空武器：不额外乘伤，数值直接写在伤害上；通常只打空中（targets 含 air + maxAltitude）。</p>' +
      '<ul>' +
      '<li>防空武器仍受射程、射界、视线与对空高度限制；目标通常是当前形态为空中（air）的单位——包括从轨道切入空中 / 下降中的天使之羽。</li>' +
      '<li>其他可打空中的武器（步枪、同轴机枪、等离子等）保留低空兼职定位，不标防空。</li>' +
      '<li>本轮新增「下降中」：从太空转入空中 / 地面的单位在本轮内也可被防空武器攻击（掩体 0、无视地面视线），详见下方「从太空下降」。</li>' +
      '<li><b>导弹 / 范围伤害</b>（<code>missile:true</code> / <code>splash &gt; 0</code>）：命中后对半径 <code>splashRadius</code>（默认 1）内所有单位造成 <code>splash</code> 范围伤害（含目标、友军、敌军、射手自己；护盾 / 护甲照常）；<b>v0.32：与范围重叠每多一格 +' + splPct32 + '%</b>（单格保底；不设上限；只放大范围伤害）；主目标先吃直击再吃范围；范围伤害不吃步兵 cap、不加压制。导弹会被「刀劈导弹」反制（直击 0、范围照旧）；空中命中时目标以外的地面单位不吃。</li>' +
      '<li><b>非导弹防空</b>：高射机枪 / 高射炮 / 速射高炮 / 机炮 / 脉冲机炮等不是导弹，<b>不会被「刀劈导弹」劈开</b>；打天使之羽时它们比导弹可靠（高射炮是纯对空重火力，数值直接写在伤害上）。</li>' +
      '<li><b>下降中</b>（<code>unit.descending</code>）：本轮由太空转到地面 / 空中的单位，防空武器可将其列为目标（即使武器 targets 只写 air）；掩体按 0、无视地面视线阻挡；仍受射程 / 射界 / 对空高度限制；跨轮自动失效。</li>' +
      '</ul>' +
      '<h4>从太空下降</h4>' +
      '<p>多域单位从<b>太空</b>切到<b>地面</b>或<b>空中</b>后，会在本轮剩余时间内标记为「下降中」（引擎字段 <code>unit.descending</code> / <code>descendingRound</code>）。这是给防空武器打的窗口：地面常规武器打不到她，但专业防空（<code>antiAir</code>）可以——包括只列了 <code>air</code> 的防空导弹 / 高炮，因为下降中的地面单位按空中目标处理，且掩体按 0、无视地面视线阻挡。升回太空会立即清除；跨轮自动失效。</p>' +
      '<ul>' +
      '<li>界面：单位卡出现「下降中」标签与说明；防空武器目标列表会给下降中的目标标「下降中」，地图命中标签悬停也会提示；目标能否被列入由引擎按上述规则计算。</li>' +
      '<li>注意：它只在「本轮」有效——下轮她落地站稳后，只列 air 的防空武器就选不到她了（需要能打地面的武器，或等她再次升空）。</li>' +
      '</ul>' +
      '<h4>当前内容的专业防空武器速查</h4>' + aaTable +
      '<h4>当前内容的导弹武器速查</h4>' + missileTable
    );

    sec('deflect', 'shield', '二十一、刀劈导弹',
      '<p><code>deflectMissiles:true</code> 的单位（当前为天使之羽）被 <code>missile:true</code> 的武器<b>命中</b>时，直击被劈开：</p>' +
      '<ul>' +
      '<li><b>直击伤害 = 0</b>（即使命中），不造成直击压制；改为以该格为中心，对半径 <code>splashRadius</code>（默认 1）内<b>所有单位</b>（含目标、友军、敌军、射手自己）各造成 <code>splash</code> 点范围伤害（<b>v0.32：按重叠格数加成，每多一格 +' + splPct32 + '%</b>；单格保底；不设上限）；目标只算一次；主目标与范围伤害分开结算。</li>' +
      '<li>未命中不触发；非导弹武器不受影响；其他单位不触发。</li>' +
      '<li><b>只劈导弹</b>：高射机枪 / 高射炮 / 速射高炮 / 机炮 / 脉冲机炮 / 激光等非导弹武器照常直击；高射炮、速射高炮等专业防空是打天使之羽的可靠手段。</li>' +
      '<li>护盾 / 护甲照常结算范围伤害。因此对天使之羽使用反装甲导弹通常只剩小范围溅射；可改用非导弹武器 / 激光 / 防空，或让范围伤害顺带清理她的邻格。</li>' +
      '<li><b>界面提示</b>：导弹瞄准会刀劈导弹的目标时，命中率标签显示「仅范围 N」，武器卡目标列表标「仅范围伤害」；命中后 toast 提示「刀劈导弹！直击被劈开，仅受范围伤害…」。</li>' +
      '</ul>' +
      '<h4>当前内容中会刀劈导弹的单位</h4>' + deflectTable +
      '<h4>当前内容的导弹武器速查</h4>' + missileTable
    );

    sec('recoil', 'fast', '二十二、后坐力',
      '<p><code>weapon.recoil</code>：开火后（<b>命中或未命中都算</b>）攻击者沿「发射方向的反方向」后退指定格数（当前 1 格）。</p>' +
      '<ul>' +
      '<li>从攻击者相邻格中选离目标最远、在界内、地形可通行且能合法放置的格；无合法格则原地不动并记录「后坐力被阻挡」。</li>' +
      '<li>只移动位置：不改朝向、不触发警戒 / 占点额外结算；同一攻击只退 1 格（<code>recoil</code> 可扩展整数步）。</li>' +
      '<li>后坐力不消耗额外 AP / 弹药，也不影响伤害；弹药照常扣 1。</li>' +
      '<li><b>界面提示</b>：武器卡显示「后坐力 N」标签与说明；开火后地图上单位位置会变更。</li>' +
      '</ul>' +
      '<h4>当前内容的后坐力武器速查</h4>' + recoilTable
    );

    sec('crossfire', 'target', '二十三、交叉火力（攻击方向）',
      '<p>v0.5：目标在两次行动之间被来自不同方向的直接武器攻击「吃到」后，后续攻击会按其闪避惩罚——侧翼夹击更有效。</p>' +
      '<ul>' +
      '<li>单位被直接武器攻击时（<b>命中 / 未命中 / 被刀劈都算</b>；警戒射击也算），会把攻击方向（攻击者锚点 → 目标锚点，6 向 / 60°）记入 <code>unit.attackDirs</code>；技能 / 轨道激光不产生方向。</li>' +
      '<li>下一次直接武器攻击命中判定时：取本次方向与<b>所有已有方向的最大夹角</b>（0/60/120/180°）；夹角每 60° 目标有效闪避 <b>−8</b>（0/8/16/24）。第一次攻击无惩罚。</li>' +
      '<li><b>交叉压制（v0.8 / v0.30）</b>：命中后按同一档位额外施加 <b>交叉压制 +' + cfSuppTxt30 + ' 层</b>（<code>crossfireSupp</code>；<code>round(交叉闪避惩罚/8) + rules.crossfireSuppressionBonus</code>，当前 bonus=' + cfBonus30 + '），<b>不受压制抗性抵减</b>；与武器压制叠加到上限 5（每层命中 −' + supPen30 + '%，满 5 层 −' + supMax30 + '%）。目的：连 <code>suppressionResist:4</code> 的天使之羽也能被多次交叉火力压住（压制会减少轨道规避步数）。</li>' +
      '<li>与围猎光环叠加：<code>有效闪避 = max(0, 闪避 − 围猎 − 交叉火力)</code>；命中率引擎已自动计入。激光「无掩体必中 100%」仍不受影响。</li>' +
      '<li><b>清空</b>：单位<b>结束自己的激活</b>时清空 attackDirs（被攻击—行动—再被攻击是新周期）；初始为空。</li>' +
      '<li><b>界面</b>：单位卡显示「交叉火力 ×N」chip 与受击来向 / trait；攻击目标列表与命中标签会标「交叉火力 −X」；命中率数字旁标出，toast/飘字也会提示；地图上可看到单位当前受击方向说明。</li>' +
      '<li><b>策略</b>：先用一个方向打一下（哪怕未命中），再让侧翼 / 背后的单位补刀，可把目标闪避压到 0；相反的，自己行动结束时 attackDirs 清零，别让天使在行动后再吃一轮「同向无惩罚」的伤害。</li>' +
      '</ul>'
    );

    sec('feel', 'zap', '二十四、打击感（不影响规则）',
      '<p>v0.5 新增了纯表现的打击感：移动轨迹 / 残影、攻击枪口火光 / 弹道 / 命中火花 / 护盾波纹 / 伤害飘字、受击闪白与轻震、击毁爆炸、轨道光柱与扩散环、轨道激光持续光束、刀劈弧光、后坐力尾焰、轨道规避残影；音效由 WebAudio 本地合成（无外部资源）。</p>' +
      '<ul>' +
      '<li><b>不影响规则</b>：所有特效只是 DOM/CSS 叠加层与合成音，不改变状态 / 命中 / 伤害 / 移动；关闭动效或静音后规则照常。</li>' +
      '<li><b>开关</b>：游戏顶栏右侧「音效」按钮（♪ / 静音）与「动效」按钮（关闭后无动画、不阻塞操作）；偏好保存在本机设置里。</li>' +
      '<li><b>不阻塞</b>：动画是异步叠加层，操作立即生效；自测不依赖动画（只验证队列 / 状态 / 按钮）。</li>' +
      '<li><b>降动效</b>：系统开启「减少动态效果」时，CSS 动画时长自动压到最短；也可以在顶栏手动关掉动效。</li>' +
      '</ul>'
    );

    sec('command', 'layers', '二十五、指挥链与失去惩罚',
      '<p>v0.6：帝国在每个存在的层级都有<b>指挥节点</b>；失去节点会削弱命中 / 禁用轨道，并<b>向下层连带</b>。联合体没有指挥链，但旗舰被击沉会让 Apex 全体命中 −8。</p>' +
      '<ul>' +
      '<li><b>分层</b>：轨道层（巡洋舰 <code>concord_cruiser</code>，commandNode）、战区层（指挥车 <code>concord_cmd</code>）、战术层（指挥车 <code>concord_cmd</code>）。每个想定每个存在层级开局都有节点；<code>linked</code> 三层都有，战术层新增 1 辆指挥车。</li>' +
      '<li><b>判定</b>：某层开局有帝国 commandNode，当前该层没有存活 commandNode 帝国单位 → 该层<b>指挥节点损失</b>（临时任务的指挥车 <code>mission:true / commandNode:false</code> 不算，到达后才恢复）。</li>' +
      '<li><b>命中惩罚</b>（见下表）：轨道层失去 → 轨道技能不可用 + 战区 / 战术命中 −5；战区层失去 → 战区命中 −10 + 战术 −5；战术层失去 → 战术 −10。多层同时失去会<b>叠加</b>（全失：战术 −20）。只作用于帝国；不改变闪避/护甲；最低 5% 不变。</li>' +
      '<li><b>旗舰</b>：联合体 <code>apex_captured</code>（缴获巡洋舰）<code>flagship:true</code>；被击沉 → Apex 全体命中 <b>−8</b>（整场永久）。想定没有旗舰则无此减益；联合体没有指挥链惩罚。</li>' +
      '<li><b>界面</b>：顶栏「指挥链」三枚状态（轨 / 战 / 术，✗ = 损失；另有「轨道禁用」「旗舰损失 −8」标记）；侧栏顶部「指挥链」面板列出每层节点 / 损失 / 该层命中惩罚、旗舰状态、轨道禁用与当前临时任务；单位卡显示「指挥节点 / 旗舰 / 临时任务 / 指挥链 −X 命中」chip 与 trait；攻击预览 banner 注明「指挥链 / 旗舰惩罚：本次命中率已 −X」；命中率由引擎自动计入（与围猎 / 交叉火力叠加）。</li>' +
      '<li><b>日志</b>：节点被击毁记录「指挥节点损失」；旗舰记录「旗舰被击沉」。</li>' +
      '</ul>' +
      '<h4>当前内容的指挥节点 / 旗舰</h4>' + cmdTable +
      '<h4>失去指挥节点 / 旗舰的惩罚</h4>' + cmdPenaltyTable
    );

    sec('dispatch', 'flag', '二十六、增派指挥节点（临时任务）',
      '<p>高层级还有存活指挥节点时，可向<b>失去指挥节点的低层级</b>增派新的指挥节点（临时任务）；到达（或遭遇战护送成功）后恢复该层指挥链。轨道层是最顶层，<b>不可补</b>。</p>' +
      '<ul>' +
      '<li><b>可派方向</b>：<code>orbit → theater / tactical</code>、<code>theater → tactical</code>；不允许 <code>theater→orbit</code>、<code>tactical→</code> 任何层。目标层必须已损失节点、该想定存在该层且当前没有同层任务。</li>' +
      '<li><b>使用</b>：选中本层存活的帝国指挥节点（当前激活 / 有 AP，如巡洋舰或指挥车）→ 单位卡「增派指挥节点…」→ 选目标层 + 护送 0~2 架空天战机 → 确认。也可在 panel 上直接看到不可用原因（未激活 / 没有可增派的低层 / 节点 mission 等）。</li>' +
      '<li><b>消耗</b>：<b>1 AP + 2 CP</b>，每架护航 <b>+1 CP</b>（0~2 架，最多 4 CP）。AP / CP 不足、目标未损失、目标已有任务 → 拒绝（按钮禁用 + 原因）。由高层指挥节点在其激活中执行；被击毁的同轮不能立刻补。</li>' +
      '<li><b>到达</b>：<code>arrivalRound = 当前轮 + 2</code>；在目标层阶段开始结算。未被拦截 → 在目标层生成 <code>concord_cmd</code>，<code>commandNode:true</code>，该层指挥链恢复；日志【增派】新的指挥节点抵达…。</li>' +
      '<li><b>察觉 / 拦截</b>：若联合体在<b>高层级占优</b>，60% 概率察觉：从轨道派出看制轨权（<code>getOrbitalControl().side</code> 为 apex）；从战区派出看战区据点数量（Apex 多于帝国）。不占优 0%。</li>' +
      '<li><b>被拦截 → 战术层遭遇战</b>：详见下一节；若想定没有 tactical 战场则按未拦截到达处理。</li>' +
      '<li><b>界面</b>：顶栏/侧栏「临时任务」条显示目标层、剩余轮数、是否被拦截；地图 chip 也显示「临时任务：战区层 · 剩余 N 轮 · 未被拦截 / 已拦截·遭遇战」；任务被拦截 / 到达 / 失败时 toast + 日志；增派面板列出目标层、护送 0~2、费用与资源不足原因。</li>' +
      '</ul>'
    );

    sec('encounter', 'sword', '二十七、临时任务与遭遇战（护送 / 拦截）',
      '<p>被拦截的增派会在<b>战术层</b>生成一场遭遇战：护送方（帝国）要保住临时指挥车到 <code>arrivalRound</code> 的目标层阶段开始；拦截方（联合体）要击毁它。战术层原有战斗继续，任务单位只是额外力量。</p>' +
      '<ul>' +
      '<li><b>护送方</b>：1 个临时 <code>concord_cmd</code>（<code>mission:true, commandNode:false</code>，坐在遭遇战里）+ 玩家选择的 0~2 架 <code>concord_spacefighter</code>（<code>mission:true</code>，空中形态）。</li>' +
      '<li><b>拦截方</b>：2 个临时 <code>apex_interceptor</code>（<code>mission:true</code>，空中形态）。</li>' +
      '<li><b>任务单位</b>：<code>mission:true</code>；<b>不占据点控制、不计 VP</b>；可被攻击/击杀、可正常移动与行动；任务结束（到达 / 失败）后全部清除。临时指挥车到达后转正：目标层是战术则留在战术；目标是战区则移入战区合法格并使 <code>commandNode:true</code>。</li>' +
      '<li><b>胜负</b>：指挥车活到目标层阶段开始 → 成功，目标层指挥链恢复、清除护航/拦截者/任务标记；临时指挥车被击毁 → 失败，任务清除、该层仍失去节点（仍可下一轮再增派）。</li>' +
      '<li><b>空天战机 / 拦截者</b>（新单位，仅遭遇战临时生成，默认不在想定里；编辑器可见）：见下表。空天战机 <code>airApPenalty:1</code>（空中每阶段 AP −1，比太空慢）；拦截者 <code>airApPenalty:0</code>，武器可打 air/space/ground（能攻击指挥车）。</li>' +
      '<li><b>AI</b>：临时遭遇单位可正常行动（拦截者优先击杀临时指挥车；护送方保护 / 移动指挥车）；帝国 AI 是否主动增派在 v0.6 为可选（人类可手动；若 AI 不主动增派，节点损失后保持惩罚）。</li>' +
      '<li><b>提示</b>：临时目标层的任务条会变为红色「已拦截·遭遇战」；单位卡显示「临时任务 · 不占点」；日志：拦截【增派】…被察觉：战术层遭遇战、成功【增派】指挥节点已抵达…、失败【增派】护送失败…。</li>' +
      '</ul>' +
      '<h4>当前内容的遭遇战新单位</h4>' + newUnitTable
    );

    sec('map', 'chart', '二十八、大地图 · AP2/精英3 · 射程×2 · 近战按边缘',
      '<p>v0.7 的 10 条体验修复：地图整体 ×1.5、武器射程 ×2、移动 ×1.5、近战按边缘判定；界面提供大地图缩放/平移。<b>v0.8 回调</b>：基础 AP 2（精英 3；天使歼击舰 1；转向 0 AP + 命中 −15）。<b>v0.12 再放大</b>：地图 ×1.25（教学 25×18、战术 38×25、战区 45×30、轨道 25×15）；远程武器 range≥2 ×1.25（近战 1 不变、minRange 同乘、技能不乘）。</p>' +
      '<ul>' +
      '<li><b>地图（v0.12 ×1.25）</b>：tutorial 25×18、tactical 38×25、theater 45×30、orbit 25×15、linked 25×15 / 45×30 / 38×25（宽高向上取整）。地形/据点/入口/单位按比例重排（初始互不重叠）；大地图自动缩放/拖拽平移，默认自动（hex≈26px，可 适配 / 缩放 / 滚轮）。</li>' +
      '<li><b>远程射程（v0.12 ×1.25）</b>：所有 <code>range≥2</code> 武器 ×1.25 向上取整（近战 range1 不变；<code>minRange</code> 同乘；技能 range 不乘，如断点破坏 range 1）；例：脉冲步枪 8→10、主战坦克主炮 12→15、巡洋天使歼击炮 12→15、高射机枪 10→13、反装甲导弹 10→13；具体见各武器卡/速查表（随内容自动更新）。</li>' +
      '<li><b>可读性</b>：地图默认按「可读自动」缩放（大图 hex 至少约 26px，视口放不下时可拖/滚轮看全场）；右下角 <b>− / 适配 / ＋</b> 可手动缩放：<b>适配</b> = 整张地图全景（×1），<b>＋</b> = 放大，按住空地拖动 = 平移；滚轮 = 缩放。地图点击/悬停/高亮按实际缩放后的 SVG 坐标换算，缩放平移不影响目标选择。</li>' +
      '<li><b>AP（v0.8）</b>：基础 <code>baseAP=' + baseAP + '</code>；精英保持 3（拟造圣骑 / 高萌工程师）；<b>天使之羽 = ' + angAP27 + '（v0.27 由 3 提升）</b>；天使歼击舰 1；缴获舰 2；巡洋 / 护卫 / 炮船各自模板 AP 3；其余 2。移动 / 攻击 / 警戒 / 技能 / 转场消耗不变；转向 0 AP 但命中 −15；空中仍按 <code>airApPenalty</code> 降上限（见下节）。</li>' +
      '<li><b>射程 ×2</b>：武器射程整体翻倍（步枪 4→8、坦克主炮 6→12、机甲等离子 5→10、火炮 9→18、高射炮 7→14、激光 7→14、导弹等；melee 1 仍 1、minRange 0 仍 0、range 99 的轨道/技能不变）。近战与射程按 <b>两个 footprint 的最近格距</b>（不是锚点→锚点）：模型紧贴（任一格相邻）即可用格斗刃（range 1）。</li>' +
      '<li><b>近战 / range ≤ 1 忽略射界</b>：格斗刃与 range 1 武器不受 facing/arc 限制（贴侧后也能用）；远程武器仍按锚点→最近格的 arc。其他单位仍按原朝向；突击机甲 arc 180 仍然生效于远程。</li>' +
      '<li><b>移动 ×1.5</b>：地面 / 空中 / 太空基准重算（步兵 5、坦克 5、机甲 5、无人机 8、炮艇 7/8、火炮 3、护卫 6、巡洋 3…）；<b>大气猎手 18</b>（一次可横穿战术层大半；无空中 AP 惩罚）；空天战机 10（空中 AP−1）、拦截者 8。移动/攻击/射程/AP 的实际值以单位卡与下表为准。</li>' +
      '<li><b>界面</b>：单位卡 / 武器卡 / 帮助全部读当前内容（AP 上限、射程、移动、命中、导弹伤害自动更新）；地图缩放在右下角。</li>' +
      '</ul>' +
      '<h4>当前内容的地图尺寸</h4>' + mapTable +
      '<h4>当前内容的武器射程速查（v0.7 ×2）</h4>' + rangeTable
    );

    sec('stack', 'layers', '二十九、炮塔自动朝向 · 空地同格 · 导弹增强',
      '<p>v0.7 明确了「炮塔」「空中 / 地面」与「导弹」三件事。</p>' +
      '<ul>' +
      '<li><b>坦克炮塔自动朝向</b>（<code>turret:true</code>）：移动结束后引擎自动把朝向转向可攻击目标：优先「一发可击毁」，否则威胁最高（按目标最高武器伤害 + 0.5×射程/威胁）；无目标则保持移动末向。只影响 facing 与射界，<b>不消耗额外 AP</b>、不改变移动规则；不移动/不转向时仍按原朝向，攻击前可手动转向。坦克主炮/同轴都随朝向；单位卡会显示「炮塔自动朝向」chip 与说明。</li>' +
      '<li><b>空中 / 地面同格</b>（v0.7）：<code>air</code> 与 <code>ground</code> 可共享同一格（任意双方）；<b>air-air 不可共享，ground-ground 不可共享</b>；space 独立。空中可飞越/停在 ground 上；ground 可停在 air 下、不被 air 阻挡。<b>占点</b>仍按任一格；敌我空地同格可造成 contested。</li>' +
      '<li><b>地图显示与选择</b>：同格空地单位图标会横向错开（都可见）；空中单位有「空」徽标 / 虚线圆环。普通查看模式点击某个图标选中该单位；再次点击同格单位可循环；单位卡顶部有「同格 N 个单位」按钮可直接切换。</li>' +
      '<li><b>目标模式（#9）</b>：进入攻击目标 / 联合火力网 / 轨道或技能落点 / 转场 / 增援等选择模式时，<b>点击敌人所在格优先完成目标选择</b>（点单位按 uid 匹配、点 footprint 任意格也归于该单位；空地同格先匹配你点的那个单位），<b>不再弹出敌方单位面板</b>；若该格不是合法目标，只会取消模式并提示（不会打开敌方面板）。要查看敌方面板，退出目标模式（Esc）后普通点击即可。</li>' +
      '<li><b>空中速度</b>：大气猎手 18（横穿战术层大半），炮艇 / 无人机 / 天使 / 圣骑 / 空天战机 / 拦截者按 ×1.5 或指定值提高；<code>airApPenalty</code> 保留（空天战机 1；大气猎手 0；天使 0）。空中仍不能停在同层空中单位格，可叠地面 / 跨地面。</li>' +
      '<li><b>导弹增强</b>：导弹伤害约 ×2.5（反装甲导弹 9→24、防空导弹 14→32、空空格斗弹 10→24、近程导弹 8→20、微型导弹 4→12；空天战机/拦截者空空格斗弹 24）；子弹/机炮/步枪不变；导弹仍是 <code>missile</code>，命中溅射不变；天使刀劈导弹仍只受溅射（直击 0）；射程/命中按 ×2。详见下方导弹表。</li>' +
      '</ul>' +
      '<h4>当前内容的炮塔单位</h4>' + turretTable +
      '<h4>当前内容的空中单位与速度</h4>' + airMoveTable +
      '<h4>当前内容的导弹武器（增强后）</h4>' + missileTable
    );

    sec('support', 'target', '三十、战略火力支援（战区 → 战术）',
      '<p>v0.7 的「战区打向战术」部分：战区层的火炮 / 重武器班可以用<b>战略火力支援</b>把火力打进任一地面战场（含战术层）；完整部队编制 / 多战术战场是 v0.8 的事，本版不把没做的说成做了。</p>' +
      '<ul>' +
      '<li><b>技能</b>「' + UI.esc(supportAb.name || '战略火力支援') + '」：效果 <code>strike</code>、目标 <code>anyGround</code>（战区 / 战术任一地面战场）、射程 99、半径 ' + (supportAb.radius != null ? supportAb.radius : 2) + '、<code>damageByDistance</code> ' + UI.esc((supportAb.damageByDistance || [14, 8, 4]).join('/')) + '（中心 / 环1 / 环2）、只打地面、<code>affects:all</code>（无差别，含友军）、无天使特攻、<code>noOrbitalReaction</code>（不触发天使轨道规避）。</li>' +
      '<li><b>来源限制</b>：<code>sourceArenaType:\'theater\'</code> —— <b>只能在战区层使用</b>（在战术层不能放）；目标可选战区或战术任一地面格；打自己所在战区也可以，但主要用于支援战术层。</li>' +
      '<li><b>消耗</b>：1 AP + 1 CP，冷却 2 轮；<b>不需要制轨权</b>（<code>requiresOrbitalControl:false</code>）——即使轨道指挥链中断，战略支援仍可用（它是战区火炮/导弹，不属于轨道技能）。</li>' +
      '<li><b>界面</b>：选中的战区火炮 / 重武器班在战区阶段（当前激活）会显示「战略火力支援」技能卡：伤害 14/8/4、无差别、仅战区使用、任意地面战场、不消耗制轨权；点击后进入落点模式，可切到战术层悬停预览（友军红色标签 + 「无差别 14/8/4 · 友军 N 个在半径内」）；点击落点后 toast/日志前缀【无差别·友军也伤】。技能卡会标「仅战术 / 仅战区」等来源限制。</li>' +
      '<li><b>远程交火玩法</b>：战区层长射程武器（射程已 ×2）在敌方进入射程且未被地形遮挡时，可在<b>自己激活时</b>正常开火（先远距离交火再接触）；v0.7 <b>不做自动无 AP 交火</b>，也不做「接敌后强制进入战术层」——这两项随 v0.8 部队编制一起做。</li>' +
      '</ul>' +
      '<h4>当前内容的战略支援使用单位 / 字段</h4>' + supportTable
    );

    sec('ap', 'fast', '三十一、AP2 / 精英3 · 转向 0 AP + 命中 −15',
      '<p class="help-callout"><b>v0.71 已更新</b>：天使之羽「透支灵能」现对<b>任意致命伤害</b>触发（旧 v0.8 仅在天使歼击炮身体伤害致死时触发）；AP−2/闪避减半与过载规则不变。详见「七十九、v0.71」。</p>' +
      '<p>v0.8：基础 AP 回到 <b>2</b>，只有设定上很强的精英保持 3；转向不再花 AP，改成「本次激活命中 −15」。<b>v0.27：天使之羽 AP 提升到 ' + angAP27 + '、近战 ' + angMeleeAP27 + ' AP、移动后下一次近战 −' + meleeDisc27 + '、可穿敌</b>（详见「四十二、v0.27」）。</p>' +
      '<ul>' +
      '<li><b>AP 2 / 精英</b>：<code>rules.baseAP=' + baseAP + '</code>；模板带 <code>ap</code> 的单位优先（<b>天使之羽 = ' + angAP27 + '</b>（v0.27 由 3 提升）；拟造圣骑 / 高萌工程师 = 3；天使歼击舰 = 1；缴获舰 = 2；巡洋 / 护卫 / 炮船 = 3）。空中仍扣 <code>airApPenalty</code>。掉 AP 的透支在下次行动生效后清零（见「天使歼击」节）。</li>' +
      '<li><b>转向 0 AP</b>：<code>rotateUnit</code> 不再扣 AP，改为给单位 <code>turnPenalty=15</code>——本次激活内所有攻击命中 <b>−15</b>；多次转向不叠加；攻击后 / 结束激活清除（<code>finishActivation</code> 清 turnPenalty；坦克炮塔自动朝向不触发转向惩罚）。</li>' +
      '<li><b>界面</b>：转向按钮区标题「转向 0 AP · 命中 −15」；转向后单位卡出现「转向 −15 命中」chip 与 trait，攻击预览 banner 也会注明「转向惩罚：本次激活命中 −15」；AP 不再因转向减少。引擎命中率已自动计入（最低 5%）。</li>' +
      '<li>近战 / 射程按边缘、移动 ×1.5、射程 ×2 保留（见「大地图」节）；坦克炮塔自动朝向照旧只影响 facing，不算手动转向。</li>' +
      '</ul>' +
      '<h4>当前内容中模板 AP 与基础不同的单位</h4>' + apTable
    );

    sec('crossfire2', 'target', '三十二、交叉火力 8/16/24 · 交叉压制 · 烟雾 −75%',
      '<p>v0.8：交叉火力更疼，并附带「交叉压制」；烟幕不再让激光完全失效，改成强减伤。</p>' +
      '<ul>' +
      '<li><b>交叉火力</b>：目标本轮已受过其它方向的直接武器攻击时，本次与已有方向的最大夹角每 60° 降其有效闪避 <b>8</b>：0 / 8 / 16 / 24（旧 6/12/18）；命中率自动计入。</li>' +
      '<li><b>交叉压制</b>：命中后按同一档位额外施加 <b>交叉压制 +' + cfSuppTxt30 + ' 层</b>（<code>result.crossfireSupp</code>；v0.30 = <code>round(交叉闪避惩罚/8) + rules.crossfireSuppressionBonus</code>，当前 bonus=' + cfBonus30 + '），<b>不受 <code>suppressionResist</code> 抵减</b>；与武器压制叠加到上限 5（v0.30：每层压制命中 −' + supPen30 + '%，满 5 层 −' + supMax30 + '%）。目的：连 <code>suppressionResist:4</code> 的天使之羽也能被交叉火力压住（压制会减少轨道规避步数）。结果 / 日志 / toast 会显示「交叉压制 +N」。单位卡的交叉火力 trait 会写明档位与压制。</li>' +
      '<li><b>烟雾减伤</b>：烟幕地形移除 <code>blocksLaser</code>，改为 <code>laserResist:0.75</code>——激光仍可瞄准 / 命中烟幕内目标（按掩体 2 计命中，不再必中），但伤害 <b>−75%</b>（激光武器与轨道激光每跳都乘 0.25）；普通武器照旧按掩体 2 结算。命中标签 / 目标列表 / 日志会标「烟幕减伤 −75%」。</li>' +
      '<li><b>界面</b>：命中标签、目标列表、单位卡 trait 的交叉火力数值更新为 0/8/16/24；激光说明 / 武器卡 / 地形提示改为「烟幕：激光伤害 −75%」，不再出现「烟幕内无法命中」。</li>' +
      '</ul>' +
      '<h4>当前内容的激光相关地形（烟幕）</h4>' + smokeTable
    );

    sec('angel', 'zap', '三十三、天使歼击炮 / 透支 / 天使歼击舰 / 永警戒 / 陨星之手',
      '<p>v0.8 的高萌反制与黑棱新反制：天使怕「天使歼击炮」，但可透支保命；帝国战舰永远警戒；天使可在附近敌舰被毁后花 2 AP 指定地面砸舰。</p>' +
      '<ul>' +
      '<li><b>天使歼击炮</b>（<code>angelKiller:true</code>）：对<b>天使之羽</b>（<code>orbitalReaction</code>）命中时——若伤害 &gt; 剩余护盾/2：<b>护盾过载</b>（盾直接→0；身体伤害 = 伤害 − 剩余护盾/2，<b>不再减护甲</b>）；否则按普通护盾结算。身体伤害会致死时，天使自动<b>透支灵能</b>保命：身体伤害减半（四舍五入）；代价：<b>下次行动 AP −2</b>、<b>闪避减半 1 回合</b>（<code>evasionDebuffUntil = 当前轮+1</code>；命中与轨道规避都用减半后的闪避）。不致死时<b>不</b>透支。结果字段 <code>overload / overloadBody / overdraw / overdrawCost</code>；日志/ toast 出现【护盾过载】【透支灵能…】。对非天使正常结算。</li>' +
      '<li><b>天使歼击炮预览</b>：选中有天使歼击炮的单位进入攻击模式后，目标列表会为每个天使目标显示「天使歼击预览」：护盾过载 → 盾→0 / 身体 −X；若会致死 → 「自动透支保命：下次 AP −2 / 闪避减半 1 回合」；未过载显示普通护盾结算。单位卡也有「天使歼击」武器 chip 与完整规则说明；天使单位卡有「受天使歼击炮」trait 与透支 chip / 闪避减半提示。</li>' +
      '<li><b>天使歼击舰</b>（<code>concord_angel_hunter</code>）：space，HP 6 / 盾 0 / 甲 0 / 闪 25 / 移动 4 / 2 格 / <b>AP 1</b>；天使歼击炮（当前 25/70，射程 10 弧 120，<code>cooldown:1</code>，发射后下一轮禁射）+ 近防炮 3/65 射程 2 弧 360（<code>ciws</code>）；<code>alwaysOverwatch</code>；编制 orbit +4 / linked orbit +3（具体数值以单位卡/下表为准）。</li>' +
      '<li><b>天使歼击炮车</b>（<code>concord_angel_hunter_ground</code>）：ground，HP 10 / 甲 1 / 闪 10 / 移动 2 / 4 格 / AP 2；天使歼击炮（当前 20/65，射程 10 弧 120，冷却 1）+ 自卫机枪；tactical/theater/linked 各 1~2 辆。</li>' +
      '<li><b>巡洋 / 护卫 / 近防炮 / 永警戒</b>：巡洋舰加天使歼击炮 36/80 射程 12 弧 120 + 近防炮；巡洋 / 护卫 / 天使歼击舰均 <code>alwaysOverwatch</code>：每轮开始自动警戒，结束自己激活后自动重新警戒，无需 AP；<b>一轮一次</b>警戒射击（用掉后到下次装填 / 下一轮），不是无限连射；<b>近防炮优先用于警戒</b>且不吃警戒 −10 命中惩罚，普通武器警戒仍 −10。单位卡显示「永警戒」chip / trait、近防炮与冷却提示。</li>' +
      '<li><b>冷却</b>：<code>cooldown:1</code> 的武器开火后下一轮禁射（<code>weaponCooldown</code>）；目标列表 / 按钮显示「冷却中」；本轮 / 下一轮禁射提示。</li>' +
      '<li><b>陨星之手（<code>apex_wreck_push</code>，v0.9）</b>：仅天使之羽；<b>2 AP / 0 CP / 无冷却</b>；目标 <code>anyGround</code>（任一地面战场指定格；无地面战场不可用）；<b>半径 3</b>——<b>目标格 + 周围 6 格（距离 ≤1）直击 40</b>；距离 2 = <b>24</b>；距离 3 = <b>12</b>（<code>damageByDistance:[40,40,24,12]</code>、<code>directRadius:1</code>、<code>impactRadius:3</code>；<b>无差别 affects:all</b>，敌我友都吃；无天使特攻）；并生成半径 2 舰骸地形；<b>需要并消耗 1 枚舰骸标记</b>（<code>requiresWreckToken</code>）。</li>' +
      '<li><b>舰骸标记（v0.9）</b>：任意<b>战舰</b>（敌我皆可；<b>含炮船</b>；所有战舰 <code>wreckOnDeath:true</code>）被击毁时，4 格内（同战场）的任意存活天使各得 1 枚（同一舰只给最近的一只天使；可累计；<b>联动可跨层</b>——轨道舰毁，战区/战术的天使也能抓）；未抓取的坠舰仍回合末随机落。没有标记时技能按钮不可用并显示原因；单位卡 / 工具栏显示「舰骸标记 ×N」，地图单位带「骸N」角标；悬停预览显示 40/24/12 与「需舰骸 1 枚」。</li>' +
      '<li><b>天使之羽（v0.9 / v0.10）</b>：<code>orbitPower</code> 1→<b>2</b>（进轨道对制轨贡献更大）；<code>deepStrike:true</code>（见下节「深降」）；保留全部灵能技能；<b>v0.10：HP 25→15、护盾 25→35</b>（v0.31 找回用户值：<b>HP 20 / 盾 35</b>，总耐久 55；甲 3 / 闪 55 / 移 14 / AP3（v0.27 提升为 4）/ 武器技能保留；总 55 &lt; 护卫 60 / 巡洋 85，不比正规舰肉）。</li>' +
      '<li><b>普通合成人（v0.10）</b>：移除了灵能技能（星跃 / 回响 / 陨星 / 手），只保留烟雾；<b>铁壁突击兵 14 / 盾 15 / 甲 2 / 闪 30；合成人灵能者 12 / 盾 10 / 回盾 10 / 移 5 / 甲 2 / 闪 38（3 武器：星火术 12/75·4 发，溅射 12 / 半径 2；灵能冲击 5/100/压制 4/射程 4；自卫手枪 4/65/射程 10）；高萌工程师 12 / 盾 5 / 回盾 5 / 移 8 / 甲 2 / 闪 34（v0.34；原高萌统领 16 / 盾 14 / 移 5；v0.35 起带自卫手枪 + 布置自动炮塔 / 废物利用 / 开足马力；裁决 / 裂空光束 / 散射烟雾已移除）</b>（均低于坦克 22 HP；闪避仍全部 &lt; Angel 55）；<b>有限弹药</b>：肩载重炮 12/70·3 发、星火术 12/75·4 发（重盾不动；裂空光束随工程师 v0.34 移除；弹药 1 发/次攻击）。裂星炮船 HP 4 / 无盾 / 无甲 / 闪 30 / 移动 6（一碰就碎，但被击毁也产残骸/标记）。</li>' +
      '</ul>' +
      '<h4>当前内容的天使歼击炮</h4>' + akTable +
      '<h4>当前内容的近防炮</h4>' + ciwsTable +
      '<h4>当前内容的永警戒单位</h4>' + alwaysTable +
      '<h4>天使歼击舰 / 炮车 / 巡洋 / 炮船</h4>' + v08Table
    );

    sec('deep', 'orbit', '三十四、深降：天使转场可入警戒圈 / 增援仍安全落点（v0.37）',
      '<p>v0.9：天使之羽 <code>deepStrike:true</code>——跨战场转场 & 增援入场不再限制固定 entry 边缘，可落在<b>任意合法空格</b>，只要不在敌方警戒射程内。<b>v0.37 调整</b>：<b>天使之羽转场时取消“必须在敌警戒射程外”的过滤</b>，可以<b>落入敌方警戒圈</b>（万军丛中斩首巡洋舰 / 航母 / 天谴者）；<b>增援入场仍只落安全格</b>（不变）；其它 deepStrike 单位仍受旧限制。</p>' +
      '<ul>' +
      '<li><b>敌方警戒覆盖</b> = 目标战场内敌方 <code>overwatch</code> 或 <code>alwaysOverwatch</code> 单位的<b>任一武器</b>：按 targets（入场 domain）、range、arc 覆盖该格；不要求已开火；被压制 / 冷却的武器仍算（保守）。alwaysOverwatch 战舰（巡洋 / 护卫 / 天谴者）永远计入；地面进入 overwatch 的单位按其武器；未设警戒的单位不计入。CIWS 3 / 360° → 3 格覆盖圈；舰炮 12/16 弧 120 → 扇形覆盖区；air 入场高度按 3 估、校验 maxAltitude。</li>' +
      '<li><b>转场</b>：引擎 <code>getDomainSwitches</code> 对<b>天使之羽</b>（<code>apex_vanguard</code>）不再用警戒覆盖过滤（覆盖格也可选；<code>switchDomain</code> 不再拒绝）；<b>其它 deepStrike 单位</b>仍只列安全格。同战场 ground↔air 不属深降入场，保持原规则。</li>' +
      '<li><b>增援</b>：deepStrike 模板的预备队（如天使之羽）<b>仍只落安全合法格</b>（v0.37 未改；<code>canReinforce</code> / entryHexes 过滤保留）；仍消耗 reinforceCP、每轮 1 次；非深降模板照旧只在 entry。需要 reserve 里有该模板（linked 的预备队含天使）。</li>' +
      '<li>入场本身不触发警戒（转场不触发移动警戒；落入警戒圈后，落点/后续按既有覆盖与转场规则结算，不新增额外警戒射击）；<b>v0.51 起跨层切换不再结束激活</b>（rapidSwitch 0AP 规则保留），转场后可在目的地继续用剩余 AP 行动。</li>' +
      '<li><b>界面</b>：天使转场时，<b>所有合法落点 = 绿色高亮（含敌方警戒覆盖格）</b>；覆盖格 = 红色 / 斜线但<b>仅提示</b>（标注「v0.37 天使可落入；仅提示」，不禁入）；地图 chip「深降（天使）：可落点 N · 警戒覆盖 M（不禁入）」；提示条写明可落入红/斜线覆盖格。<b>增援 / 其它深降单位</b>仍为：安全格绿色、覆盖格红色/斜线禁入，chip「深降：安全格 N · 禁入区 M」，点禁入格无效。</li>' +
      '<li><b>没有安全格</b>：约定回退到原入场规则并警告；当前引擎对 deepStrike 无安全格时返回「没有…安全格」/「入场边缘没有可用格」错误（不回退）；若需强制回退由引擎补，UI 会显示原因。</li>' +
      '<li><b>轨道收益</b>：天使之羽 <code>orbitPower:2</code> —— 进入轨道时对制轨权贡献 2（轨道力面板实时显示）；天使单位卡显示「轨道力 2 / 深降」chip 与 trait（深降说明 + 轨道力）。</li>' +
      '</ul>' +
      '<h4>当前内容的深降 / 轨道力单位</h4>' + deepTable
    );

    sec('multishot', 'target', '三十五、v0.10（历史）：速射多段 · 战果 VP/CP',
      '<p class="help-callout"><b>v0.39 已更新</b>：<b>击杀普通合成人不再给 +1 CP</b>（ordinaryKillCP=0；用户所谓“VP”实际是 CP，不是 VP）；击杀天使之羽 VP 保持 <b>1</b>（原本已 1，不叠加其它天使 VP）。v0.10–v0.38“普通合成人 +1 CP”是当时规则，本节已静态锁旧值；现状见「五十四、v0.39」。</p>' +
      '<p>v0.10：速射武器一次攻击打出多发，每发单独结算；同时加入世界观战果奖励——杀 Angel、杀普通、斩首、清层都能换 VP/CP。</p>' +
      '<h4>速射多段（shots）</h4>' +
      '<ul>' +
      '<li><b>字段</b>：<code>shots</code> = 每次攻击的发数；<code>damage</code> 是<b>每段</b>伤害；总伤 = 每段伤害 × 发数（如脉冲步枪 <b>3×10=30</b>：每段 3 伤害、10 发）。单发武器（主炮 / 导弹 / 激光 / 火炮 / 高射炮 / 天使近战·飞刃 / 格斗刃 / 天使歼击炮 / 轨道）不拆。</li>' +
      '<li><b>结算</b>：每发单独掷命中（同一命中率）、单独扣护盾 / 护甲；一段击毁后剩余段不再结算；<b>一次攻击只耗 1 AP / 1 发弹药，只触发一次警戒 / 后坐力 / 交叉方向</b>；压制 / 交叉压制按一次攻击计（不按命中数翻倍）。</li>' +
      '<li><b>装甲逐段</b>：脉冲步枪 30 总伤；对甲 2：每段 3−2=1 → 10 段 10 伤；对甲 1：2×10=20；对甲 3：0（旧 4 伤对甲 2=2）。总伤更高，但甲越高衰减越狠；高射速同理。</li>' +
      '<li><b>引擎结果</b>：<code>result.shots / hits / rolls / hit / damage / shieldDamage / hpDamage</code>；日志「多段命中 目标（3伤/段 × 10 发，中 Y 发；命中 60%，掷 …）」；全失写「10 发全失」。</li>' +
      '<li><b>界面</b>：武器卡按「每段伤害×发数=总伤」显示（meta、速射 chip、说明）；目标列表标「10 发 · 期望 X 中」；速射预览对前 3 个目标显示「命中% → 期望 N 发中 / 约 X 总伤（对甲后每段 Y）」；攻击结果 toast 写「10 发中 Y 发：护盾 -X，生命 -Y（逐段结算；总伤 Z）」；命中标签仍是单发命中率。</li>' +
      '</ul>' +
      '<h4>当前内容的速射武器</h4>' + multiTable +
      '<h4>战果 VP / CP（rules.vp，可调）</h4>' +
      '<ul>' +
      '<li><b>黑棱帝国（v0.10–v0.38 当时规则）</b>：击杀天使之羽 <b>+1 VP</b>；击杀普通合成人（铁壁突击兵 / 合成人灵能者 / 统领）<b>+1 CP</b>（CP 封顶 <code>cpCap</code>；不是 VP；v0.39 起取消）。</li>' +
      '<li><b>高萌联合体</b>：击杀帝国指挥单位（commandNode：轨道巡洋舰 / 战区·战术指挥车）<b>+' + vpD.commandKill + ' VP</b>；<b>清空层</b>（该层帝国单位全部被毁，每层一次，只对开局有帝国单位的层）：轨道 <b>+' + vpD.layerClear.orbit + '</b> / 战区 <b>+' + vpD.layerClear.theater + '</b> / 战术 <b>+' + vpD.layerClear.tactical + '</b> VP。</li>' +
      '<li>占点 VP 与 <code>vpToWin</code> 不变；<code>rules.vp</code> 可在内容中调。</li>' +
      '<li><b>界面</b>：引擎日志以【战果】写「VP+1 / CP+1」；顶栏 VP/CP 即时刷新（VP 提示里列出全部来源）；操作后 toast 自动追加「战果 VP+1 / CP+1」；日志保留【战果】行。</li>' +
      '</ul>' + vpTable +
      '<h4>当前内容的普通合成人（v0.10 加强）</h4>' + ordTable
    );

    sec('sabotage', 'zap', '三十六、断点破坏（Angel）· 帝国大兵团',
      '<p>v0.11：联合体体量小、靠 Angel 的功能性（断点/深降/陨星）搞破坏；帝国体量大——扩军成「大兵团」牵制 Angel、压制普通合成人。目标不是拉 50/50。</p>' +
      '<h4>断点破坏（<code>apex_sabotage</code>，仅天使之羽；v0.12 调参）</h4>' +
      '<ul>' +
      '<li><b>消耗（v0.12）</b>：<b>' + (sabAb.apCost != null ? sabAb.apCost : 3) + ' AP / ' + (sabAb.cpCost != null ? sabAb.cpCost : 0) + ' CP / 冷却 0</b>；射程 <b>' + (sabAb.range != null ? sabAb.range : 1) + '</b>（必须站到据点格或相邻格；原来的 2AP/3 格/+3VP 已回调）；目标：<b>当前战场内距离 ≤' + (sabAb.range != null ? sabAb.range : 1) + ' 格的一个未破坏据点</b>（<code>target: objective</code>、<code>effect: sabotage</code>；不跨层、不消耗 CP）。3 AP = Angel 一次激活全花在断点上。</li>' +
      '<li><b>效果（v0.13 改）</b>：该据点 <code>destroyed:true</code> = <b>受损</b>（<b>不再失效</b>）——双方<b>仍可占领</b>，<code>_objectiveController</code> 照常按单位控制；每轮仍结算，但用 <code>effectiveVp = max(1, ceil(vp/2))</code> 的<b>收益减半</b>（1→1、2→1、3→2）；据点仍留在地图上；Apex 立即获得 <b>+' + vpD.sabotage + ' VP</b>（<code>rules.vp.sabotage=2</code>）；<b>每据点只能破坏一次</b>；与「清空层 / 斩首 / 杀 Angel / 占点」独立并存。</li>' +
      '<li><b>目标与不可用原因</b>：需要 Angel 站到据点格或相邻格（射程 1；她得杀进去 / 跳进去）；没有未受损且在 1 格内的据点时，技能按钮禁用并显示引擎原因；已受损据点不再是合法目标；超距 / 其他战场 / 无据点 → 不可用；轨道 relay 也可断（若 Angel 在轨道且相邻）；轨道据点 VP：dock 2 / well 2 / relay 3（linked relay 3）。</li>' +
      '<li><b>界面</b>：技能卡显示「据点 · 距离 ≤1」「+2 VP」「仅当前战场」「3 AP」chips + 断点说明（站到据点格或相邻格；受损仍可占、收益减半）；进入目标模式后，合法据点以 <b>红色 hl-sabotage</b> 高亮并带「断点 +2VP」标签；chip「选择据点（1 格内未受损，站到据点或相邻格）…」+ banner / 提示条写明 3AP/0CP、受损收益减半仍可占、+2VP、每据点一次；成功后 toast「断点破坏：据点「…」已受损 → 收益减半（仍可占领；有效 VP X / 原 Y）· Apex +2 VP · 战果 VP+2」；日志【断点】…据点受损，收益减半，高萌联合体 VP+2；顶栏 VP 即时 +2。</li>' +
      '<li><b>受损据点显示（v0.13）</b>：地图据点改用<b>金色虚线环 + 「损」角标</b>（不再画红叉 ✕），徽标显示 <b>effectiveVp</b>；仍按控制方着色（仍可占）；title「受损据点（收益减半）· 有效 VP X / 原 Y · 控制方」；战场态势面板该行高亮，名字带「受损」标签、显示「有效 X VP / 原 Y（减半）」+ 实际控制方「…控制（仍可占）」（无人控制则「无人控制（仍可占）」）；<b>不再使用「失效 / 不计 VP」</b>。</li>' +
      '</ul>' + sabTable +
      '<h4>帝国大兵团（v0.11 扩军；联合体不变）</h4>' +
      '<ul>' +
      '<li><b>帝国（v0.11 扩军 + v0.12 陆行巡洋舰 + v0.13 轨道防御设施）</b>：教学 7 单位（6 黑棱 + 1 天使）；战术 23（19 黑棱 + 4 高萌）；战区 33（29 + 4）；联动战区 <b>20</b>（16 黑棱 + 4 高萌；含 <b>1 轨道防御设施</b>，仅联动战区）；轨道不加舰（Apex 轨道正面仍弱）；战术 / 战区 / 联动战区各 +1 陆行巡洋舰（见下节）。</li>' +
      '<li><b>联合体</b>：1 Angel + 3 普通/战区（linked 战术 2 普通）+ 轨道 7（缴获 / 炮船 / 歼击舰）——保持「小体量、精锐、突袭」；不靠加 Apex 人头解决问题。</li>' +
      '<li><b>目的</b>：铺开的帝国大兵团形成战线 / 交叉火力 / 占点压力，牵制 Angel、压制普通合成人；不是把普通合成人改成 10HP 站桩（普通 18/14/16、闪 30/38/34、强武器 + 弹药仍保留）。</li>' +
      '</ul>' +
      '<h4>当前内容兵力（自动统计）</h4>' + forceTable
    );

    sec('duel', 'target', '三十七、同格近身搏杀 · 陆行巡洋舰 · 大地图/长射程',
      '<p>v0.12：合成人 / Angel 是“单独一个人”，可以钻进帝国步兵阵型<b>同格近战</b>；帝国靠大兵团、陆行巡洋舰、误伤风险与压制应对。</p>' +
      '<h4>同格搏杀（<code>infiltrator</code> × <code>infantry</code>）</h4>' +
      '<ul>' +
      '<li><b>标记</b>：<code>infiltrator:true</code> = 高萌地面合成人（天使之羽 / 铁壁突击兵 / 合成人灵能者 / 高萌工程师）；<code>infantry:true</code> = 帝国步兵（步枪班 / 重武器班；防空车 / 坦克 / 机甲 / 指挥车 / 炮车 / 陆行巡洋舰不算步兵）。只有这两类之间生效；旧内容无标记行为不变。</li>' +
      '<li><b>移动 / 叠放</b>：infiltrator 地面合成人可把<b>敌方步兵所在格</b>作为落点（同战场 ground；跨层落地同格同样允许）；敌方非步兵仍阻挡。同格时每格最多「1 个合成人 + 1 个敌步兵」（不允许第三个）；步兵不能主动走进合成人格；步兵可离开 / 攻击 / 己方远程。<b>初始 / 增援不强制同格</b>。</li>' +
      '<li><b>搏杀降闪避</b>：合成人与敌步兵同格（任一占格相交）时，该合成人<b>有效闪避 ×0.4</b>（向下取整：55→22、30→12、38→15、34→13）；对<b>所有攻击</b>生效（命中率/预览已计入）；移开或步兵死亡恢复。单位卡显示「搏杀 ×0.4（基础 X%）」与「同格搏杀」chip / trait；地图带「搏」角标。</li>' +
      '<li><b>步兵攻击同格合成人 → 自伤 25%</b>：同格步兵<b>本人</b>攻击同格合成人时先掷 1d100：≤25 → 攻击<b>不命中目标</b>，攻击者吃<b>本次武器总伤×0.5</b>（多段按总伤；用正常护甲/护盾结算；一次攻击只判一次）；结果 <code>selfHit / selfRoll / selfKilled</code>；日志「**误伤自己**（自伤判定 X≤25），自身承受 N 伤害」；toast「同格近战误伤自己（自伤判定 X≤25）：自身承受 N 伤害…；攻击不命中目标」。否则（>25）照常攻击合成人。</li>' +
      '<li><b>其他友军远程攻击同格合成人 → 误伤/误中 40%</b>：非该步兵的单位用 <b>range&gt;1</b> 攻击同格有步兵的合成人：先按原目标掷命中（合成人闪避 ×0.4 已计入）；<b>命中后</b> 40% 转打同格步兵（<code>friendlyFire</code> 攻击者与该步兵同侧=误伤友军；<code>collateral</code> 异侧=误中）；转打按正常护盾/甲；结果 <code>ffRoll / hitTargetUid</code>（<code>targetUid</code> 仍是原合成人）；日志前缀【误伤友军】/【误中同格】；toast「【误伤友军】/【误中同格】命中转为同格步兵「X」（40% 转打，判定 X≤40）：…」。range 1 近战不触发误伤。</li>' +
      '<li><b>界面</b>：同格单位错开显示 + 点击循环 / 单位卡「同格 N 个单位（空/地可叠 · 近身搏杀）」切换按钮（带「搏」）；合成人卡「同格搏杀 · 闪避 ×0.4」+ trait；步兵卡「同格搏杀 · 敌方合成人」+ trait（未同格时也列规则）；目标列表标「⚠ 自伤 25% / ⚠ 误伤 40% / ⚠ 误中 40%」；武器卡「同格搏杀」预览条（自伤约 -X / 转打 40%）；banner 同步。</li>' +
      '</ul>' +
      '<h4>当前内容的同格单位</h4>' + duelTable +
      '<h4>陆行巡洋舰（<code>concord_landcruiser</code>，v0.12 新单位）</h4>' +
      '<ul>' +
      '<li><b>定位 / 属性</b>：地面；体积 <b>12</b>（4×3 密集 / 横列 footprint，比坦克 / 机甲 7 格更大）；HP <b>' + (landU.hp != null ? landU.hp : 60) + '</b> / 盾 <b>' + (landU.shield != null ? landU.shield : 20) + '</b> / 甲 <b>' + (landU.armor != null ? landU.armor : 4) + '</b> / 闪 <b>' + (landU.evasion != null ? landU.evasion : 5) + '%</b> / 移 <b>' + (landU.move != null ? landU.move : 3) + '</b> / AP <b>' + (landU.ap != null ? landU.ap : 4) + '</b>；<code>alwaysOverwatch</code>（大舰永远警戒；一轮一次）；<b>不是指挥节点</b>（不参与指挥链）；<b>不产舰骸</b>（陆行不算战舰）；不占轨道。</li>' +
      '<li><b>4 门武器</b>：舰载天使歼击炮（25/70、r10、ammo 2、arc120、angelKiller——对 Angel 过载/透支）、重型主炮（14/65、r15、minRange 2、压制 3）、副炮组（9/70、r10、压制 2）、近防炮（2×3=6、r2、arc360、CIWS 优先警戒、压制 2）；具体见下表。</li>' +
      '<li><b>落位 / 判定</b>：教学不加；战术 / 战区 / 联动战区各 +1（合法落位）；大体积占多格、闪低，怕近身与侧后；被毁不产残骸；高萌仍 4/4/2/5 单位不变。</li>' +
      '</ul>' + landTable +
      '<h4>大地图 ×1.25 · 远程射程 ×1.25</h4>' +
      '<ul>' +
      '<li><b>地图</b>：tutorial 25×18（450 格）、tactical 38×25（950 格）、theater 45×30（1350 格）、orbit 25×15（375 格）；linked = 25×15 / 45×30 / 38×25。地形 / 据点 / 入口 / 初始单位按比例重排；大地图自动缩放（hex≈26px）+ 拖拽平移 / 滚轮 / 适配。</li>' +
      '<li><b>射程</b>：所有武器 <code>range≥2</code> ×1.25 向上取整；近战 range1 不变；<code>minRange</code> 同乘（如主战坦克主炮 min 2→3）；技能 range 不乘（断点破坏 range 1、陨星半径 3 等不变）；具体见武器卡 / 速查表（随内容自动更新）。</li>' +
      '</ul>'
    );

    /* v0.13：轨道防御设施 / 舰船武器平台 / 轨道据点 */
    var defU = (c.units || {}).concord_orbital_defense || {};
    var defW = (defU.weapons || [])[0] || {};
    var defTable = defU.name ? '<table class="help-table"><thead><tr><th>轨道防御设施</th><th>属性</th><th>武器（每回合开始先手自动开火 1 次）</th><th>落位</th></tr></thead><tbody><tr><td><b>' + UI.esc(defU.name) + '</b><div class="dim" style="font-size:10.5px">concord_orbital_defense</div></td><td>HP ' + (defU.hp != null ? defU.hp : 40) + ' / 盾 ' + (defU.shield != null ? defU.shield : 10) + ' / 甲 ' + (defU.armor != null ? defU.armor : 4) + ' / 闪 ' + (defU.evasion != null ? defU.evasion : 0) + '%；AP 0 / 移 0；占格 ' + (defU.size != null ? defU.size : 4) + '（2×2）；建筑 / 设施；不占指挥节点、不产残骸</td><td><b>' + UI.esc(defW.name || '轨道防御炮') + '</b> ' + (defW.damage != null ? defW.damage : 24) + '/' + (defW.accuracy != null ? defW.accuracy : 70) + '、射程 ' + (defW.range != null ? defW.range : 99) + '、仅 space、跨战场、arc ' + (defW.arc != null ? defW.arc : 360) + '、ignoreCover、压制 ' + (defW.suppression != null ? defW.suppression : 2) + '、AP 0' + '</td><td><b>仅联动战区</b>（帝国底线，东侧）；战区 / 战术 / 轨道 / 教学不加</td></tr></tbody></table>' : '<p class="dim">当前内容没有轨道防御设施。</p>';
    var shipPairs = allUnitPairs.filter(function (x) { return x.u.ship === true; });
    var shipTable = shipPairs.length ? '<table class="help-table"><thead><tr><th>战舰（ship）</th><th>HP / 盾 / 甲 / 闪</th><th>AP</th><th>武器（全部 0 AP；每门每次激活 1 次）</th></tr></thead><tbody>' + shipPairs.map(function (x) { var u = x.u; return '<tr><td><b>' + UI.esc(u.name || '?') + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td class="num">' + (u.hp != null ? u.hp : '?') + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + ' / ' + (u.evasion != null ? u.evasion : 0) + '%</td><td class="num">' + (u.ap != null ? u.ap : '?') + '</td><td>' + (u.weapons || []).map(function (w) { return UI.esc(w.name || '?') + '（' + (w.shots > 1 ? (w.damage + '×' + w.shots) : (w.damage != null ? w.damage : '?')) + '/' + (w.accuracy != null ? w.accuracy : '?') + ' r' + (w.range != null ? w.range : '?') + (w.ammo != null ? ' ammo' + w.ammo : '') + (w.cooldown ? ' cd' + w.cooldown : '') + (w.apCost != null ? ' AP' + w.apCost : '') + '）'; }).join('、') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="dim">当前内容没有战舰。</p>';
    var orbitVpRows = [];
    (c.scenarios || []).forEach(function (sc) {
      Object.keys(sc.arenas || {}).forEach(function (aid) {
        var ar = sc.arenas[aid]; if (!ar || ar.type !== 'orbit') return;
        (ar.objectives || []).forEach(function (o) { orbitVpRows.push('<tr><td>' + UI.esc(sc.name || sc.id) + ' / ' + UI.esc(ar.name || aid) + '</td><td>' + UI.esc(o.name || o.id) + '</td><td class="num">' + (o.vp != null ? o.vp : 1) + ' VP</td><td class="num">' + (o.vp != null ? o.vp : 1) + ' → 受损 ' + Math.max(1, Math.ceil((o.vp != null ? o.vp : 1) / 2)) + '</td></tr>'); });
      });
    });
    var orbitVpTable = orbitVpRows.length ? '<table class="help-table"><thead><tr><th>想定 / 战场</th><th>轨道据点</th><th>VP（v0.13）</th><th>受损后 effectiveVp</th></tr></thead><tbody>' + orbitVpRows.join('') + '</tbody></table>' : '';

    sec('orbitstrong', 'orbit', '三十八、轨道防御设施 · 受损据点 · 战舰武器平台 · 移动/开火分离',
      '<p>v0.13：轨道是帝国强项——战区（仅联动战区）的轨道防御设施先手打轨道战舰；轨道据点 VP 提高（2/2/3）；战舰是 0 AP 武器平台；移动与开火 AP 分离；轨道齐射命中天使返 CP。</p>' +
      '<h4>轨道防御设施（<code>concord_orbital_defense</code>，仅联动战区）</h4>' +
      '<ul>' +
      '<li><b>落位</b>：<b>只在联动战区的战区层</b>（帝国底线 / 东侧，当前 @(38,8)）；<b>战区想定 / 战术 / 轨道 / 教学都不放</b>（theater 单想定没有 orbit，不放）；联动战区帝国 15→16。</li>' +
      '<li><b>属性</b>：地面建筑/设施（<code>structure:true</code>、<code>orbitalDefense:true</code>）；HP 40 / 盾 10 / 甲 4 / 闪 0；AP 0 / 移 0 / 2×2（4 格）；不主动行动、不占指挥节点、不产舰骸；可被地面单位攻击/摧毁；被毁后不再射击。</li>' +
      '<li><b>轨道防御炮</b>：24/70、射程 99、仅 <code>space</code>、<code>crossArena:true</code>、arc 360、ignoreCover、压制 2、AP 0；<b>只打轨道上的敌方战舰</b>（<code>ship</code>；Angel / 战机不是战舰，设施不打）。</li>' +
      '<li><b>每回合开始先手</b>：在回合第一个阶段开始前，所有存活设施各自动开火 <b>1 次</b>（不耗 AP；每回合 1 次；先于所有单位正常行动；第 1 回合在开局时即先手）；目标自动选：优先<b>旗舰（缴获巡洋舰 apex_captured）</b> → orbitPower → HP；无舰不开火；命中/伤害/击沉走正常结算（含舰骸、VP、清层等）。人类帝国方也自动开火（无手动选靶）。</li>' +
      '<li><b>日志 / 界面</b>：日志带【轨道防御】标记（先手开火 + 逐发结果/击沉）；开局与回合切换时 toast 汇总「轨道防御设施先手开火 N 次」；设施卡有「轨道防御」chip + trait + 武器「跨战场 / 仅太空」标签与说明（AP 0、不主动行动）。</li>' +
      '</ul>' + defTable +
      '<h4>受损据点（v0.13；替代 v0.11/v0.12 的「失效」）</h4>' +
      '<ul>' +
      '<li><b>断点后不再失效</b>：<code>destroyed:true</code> 表示<b>受损</b>；双方<b>仍可占领</b>（<code>_objectiveController</code> 照常）；仍按有效 VP 结算：<code>effectiveVp = max(1, ceil(vp/2))</code>（1→1、2→1、3→2）；<code>getObjectiveStatuses</code> 含 <code>effectiveVp</code>；不能重复破坏。</li>' +
      '<li><b>轨道据点 VP 提高</b>：orbit 想定 dock 2 / well 2 / relay 3；linked relay 3（见下表）。</li>' +
      '<li><b>显示</b>：地图据点金色虚线环 + 「损」角标 + 徽标显示 effectiveVp，仍按控制方着色；战场态势行「受损」标签 + 「有效 X VP / 原 Y（减半）」+ 控制方「…控制（仍可占）」；不再出现「失效 / 不计 VP」。</li>' +
      '</ul>' + orbitVpTable +
      '<h4>战舰 = 武器平台（<code>ship:true</code>，5 艘）</h4>' +
      '<ul>' +
      '<li><b>武器 0 AP</b>：每门武器每次激活可开火 1 次，不耗 AP；一艘多武器舰可在同一次激活里<b>依次打出所有武器、打不同目标</b>；AP 仍用于技能（战舰无技能）；每回合可打更多次/更多目标；<code>alwaysOverwatch</code> 等保留。</li>' +
      '<li><b>新搭载武器</b>（v0.13 追加；<b>v0.14 数值见下一节</b>）：巡洋 +导弹发射器；护卫 +副炮组；缴获 +近防炮；炮船 +自卫机枪；天使歼击舰 +副炮；均 AP 0。</li>' +
      '<li><b>界面</b>：战舰卡「战舰 · 0AP 武器」chip + trait；武器行标「0 AP」；开火后 AP 不减少、其余武器仍可用（可连续打不同目标）；移动耗 AP（v0.26）：战舰首移免费、之后 1 AP；有 AP 可多次移动；移动后仍有 AP 不自动结束；AP 用尽且无免费舰移自动结束；移动后仍可全武器开火。</li>' +
      '</ul>' + shipTable +
      '<h4>移动与开火 AP 分离（所有单位）</h4>' +
      '<ul>' +
      '<li><b>移动耗 AP（v0.26）</b>：非舰每次 1 AP；战舰每回合首移免费、之后 1 AP；有 AP 可在一回合内多次移动（<code>moveCount</code>；<code>moved</code> 仅表示本回合已移动，供 steadyAim / 战机接近判定）；移动后仍有 AP 不自动结束；AP 用尽且无免费舰移 → 结束；AP 不足且无免费舰移时不可移动。</li>' +
      '<li><b>开火 / 技能</b>：仍消耗各自 <code>apCost</code>（战舰武器 0 AP）；<b>移动不再让 AP−1</b>。</li>' +
      '<li><b>界面 / 提示（v0.26）</b>：单位卡显示「下次移动 X AP」「舰 · 免费首移 可用/已用（剩 N）」「已移动 N 次」「可移动（X AP）/不可移动」；操作区「移动：X AP · 本回合已移动 N 次」；hint 显示本次移动 AP、免费舰移剩余（「移动后若还有 AP 不会自动结束激活」）；待命列表也列出 AP 0 但仍有免费舰移的战舰。</li>' +
      '</ul>' +
      '<h4>轨道齐射命中天使之羽 → 黑棱 +1 CP</h4>' +
      '<ul>' +
      '<li>帝国轨道齐射（<code>concord_orbital_strike</code>）命中<b>天使之羽</b>（任意一个受害者，无论护盾是否吸收 / 是否击杀）→ 黑棱帝国 <b>CP+1</b>（每发齐射最多 1；封顶 <code>cpCap</code>）；不改变轨道齐射伤害 / VP；<b>缴获齐射不触发</b>（帝国嘉奖帝国战士）；轨道激光不算（只给齐射）。</li>' +
      '<li><b>界面</b>：齐射技能卡 chip「命中 Angel +1 CP」+ 说明；结果 toast 追加「命中天使之羽：黑棱 +1 CP（轨道齐射嘉奖）」；日志【嘉奖】…CP+1；afterEngineCall 自动追加「战果 CP+1」；顶栏 CP 即时更新；CP 封顶时 result.cpRefund=0（不提示）。</li>' +
      '</ul>'
    );

    /* v0.14：舰船新数值 / Angel 分域&近战 / 广域护盾 / 步兵分散 / 委以重任 */
    var shipV14Pairs = allUnitPairs.filter(function (x) { return x.u.ship === true; });
    var shipV14Table = '<table class="help-table"><thead><tr><th>战舰（v0.14 数值）</th><th>HP / 盾 / 甲</th><th>主炮（min）</th><th>近防炮 CIWS</th><th>其他武器</th></tr></thead><tbody>' + shipV14Pairs.map(function (x) {
      var u = x.u, ws = u.weapons || [];
      var mainW = ws.filter(function (w) { return w.minRange; })[0] || {};
      var ciw = ws.filter(function (w) { return w.ciws; })[0] || {};
      var others = ws.filter(function (w) { return !w.ciws && !w.minRange; }).map(function (w) { return UI.esc(w.name) + ' ' + (w.shots > 1 ? (w.damage + '×' + w.shots) : w.damage) + '/' + w.accuracy + ' r' + w.range; }).join('、');
      return '<tr><td><b>' + UI.esc(u.name) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(x.id) + '</div></td><td class="num">' + u.hp + ' / ' + (u.shield != null ? u.shield : 0) + ' / ' + (u.armor != null ? u.armor : 0) + '</td><td>' + (mainW.name ? UI.esc(mainW.name) + ' ' + mainW.damage + '/' + mainW.accuracy + ' r' + mainW.range + ' · <b>min ' + mainW.minRange + '</b>' : '—') + '</td><td>' + (ciw.name ? '<b>' + UI.esc(ciw.name) + ' ' + ciw.damage + '×' + ciw.shots + '=' + (ciw.damage * ciw.shots) + '</b> · ' + ciw.accuracy + '% · r' + ciw.range + ' · arc' + ciw.arc + ' · 对空/对地 · 0 AP' : '—') + '</td><td>' + others + '</td></tr>';
    }).join('') + '</tbody></table>';
    var entrustAb = abilities.apex_entrust || {};
    var angU14 = (c.units || {}).apex_vanguard || {};
    var angDomTable = '<table class="help-table"><thead><tr><th>形态</th><th>移动</th><th>闪避</th></tr></thead><tbody>' + ['ground', 'air', 'space'].map(function (dm) { var ds = (angU14.domainStats || {})[dm] || {}; return '<tr><td>' + UI.esc(UI.domainName(dm)) + '</td><td class="num">' + (ds.move != null ? ds.move : '—') + '</td><td class="num">' + (ds.evasion != null ? ds.evasion + '%' : '—') + '</td></tr>'; }).join('') + '</tbody></table>';
    var meleeW = (angU14.weapons || []).filter(function (w) { return w.autoHit; })[0] || {};
    var lcU14 = (c.units || {}).concord_landcruiser || {};
    var infU14 = (c.units || {}).concord_rifle || {};
    var infHeavy14 = (c.units || {}).concord_heavy || {};

    sec('v14', 'target', '三十九、v0.14（历史）：战舰级差 · Angel 分域与近战 · 广域护盾 · 步兵分散 · 委以重任',
      '<p class="help-callout"><b>v0.38 已更新</b>：步兵上限改为<b>逐发</b>（每发单独 min(伤害,cap)；多枪总伤可超 cap、可灭队；单发高伤仍 cap；范围不吃 cap）；本节 v0.14 / v0.17 的“单次原始总伤封顶 5 / 多段合计也封顶”为当时规则，现状见「五十三、v0.38」。</p>' +
      '<p>v0.14：战舰对地面是<b>断档强</b>；Angel 是反舰单位——空中 / 太空闪避与移动更高，近战必中、对舰无视护盾、有 AP 就无限用；陆行巡洋舰有广域护盾；帝国步兵分散（单次上限 5）且受伤后火力下降；Angel 新增「委以重任」。</p>' +
      '<p><b>v0.15 小补 / v0.16 微调</b>：步枪班 HP <b>10</b>（三刀）、重武器班 HP <b>8</b>（两刀）（仍 &lt; 坦克 22；cap 5，甲1 → 每次 4）；陆行巡洋舰 HP <b>70</b> / 盾 <b>25</b>（广域护盾 40 / 半径 3 不变）；舰船对<b>空中 / 太空</b>目标命中 <b>+10</b>（v0.19 由 +20 回调；v0.15 为 +30；Angel 太空闪避 75 仍不降；对地面不加）；其余 v0.14 全保留。</p>' +
      '<p><b>v0.17</b>：步兵单次受伤上限 <b>5</b>（步枪班 HP <b>10</b> 三刀、重武器班 HP <b>8</b> 两刀；甲1 → 每次 4）；轨道（orbit 与 linked orbit）各 +2 太空战机（<b>v0.18 回调为各 +1</b>）（<code>concord_spacefighter</code>，闪 <b>60</b> / 移 <b>20</b> / <code>fighter:true</code>；空空格斗弹 12/75 r10、脉冲机炮 3×2=6/65 r8；HP8 / 盾0 / 甲1）；战机 <b>接近</b>目标（本次移动后比起点更近）→ 自身武器命中 <b>+15</b>；本次移动后<b>远离</b>它的敌方单位在它下次移动前对它 <b>−20 命中</b>（<code>awayFrom</code>）；武器较弱、靠<b>交叉火力支援</b>；其余 v0.14~v0.16 全保留。</p>' +
      '<p><b>v0.18</b>：轨道太空战机 <b>2→1</b>（orbit &amp; linked orbit 各保留 1 架 @(18,8)，删除 (17,10)）；orbit 帝国 <b>8</b>（轨道力 <b>12</b>:3）、linked orbit 帝国 <b>6</b>（轨道力 <b>9</b>:3）；Apex 不变；linked 战区 16 / 战术 8（帝国数）不变；其余 v0.17 全部保留；key v18。</p>' +
      '<p><b>v0.19</b>：舰船对<b>空中 / 太空</b>目标命中 <b>+20→+10</b>（v0.16 曾为 +20、v0.15 为 +30；旧 +20 文案已清除）；数值 / 编成全部未动（步兵 HP10/8 · cap5、LC 70/25、Angel/近战、舰船/CIWS、orbit 8/7、linked orbit 6/5）；其余 v0.18 全保留；key v19。</p>' +
      '<p><b>v0.20</b>：Angel「<b>跳帮</b>」（<code>apex_board</code>，仅 Angel；2 AP / 0 CP / 射程 1；目标：邻近敌方战舰，该舰累计承受 Angel 近战 HP 伤害 ≥ <b>最大HP 的 1/4</b>（阈值 0.25，向上取整；只累计 Angel 近战、无视盾后）；每舰一次；成功后 Angel <code>boarded</code>：不受任何外来攻击/技能/范围伤害、不可选中/不可行动、不占格/不阻挡；<b>下回合开始</b>该舰直接击毁、Angel 在该舰位置重新出现；若舰提前被击毁立即释放；结束本次激活）；<b>太空战机 orbitPower 1→0</b>（不贡献制轨）；orbit / linked orbit 各 <b>+1 护卫</b>（orbit 帝国 9 / 轨道力 14:3；linked orbit 帝国 7 / 轨道力 11:3）；新增「<b>突击机器人</b>」（<code>apex_robot</code>；Apex 陆军，HP6/盾0/甲0/闪20/移5/AP2/1 格；机器人群 2×4=8 r8 55% 压制2 AP1；<code>robot:true</code>；无技能/无 infiltrator/infantry/ship、不产舰骸、不吃步兵 cap/火力；用于交叉火力/压制/堵路/挡圣骑）；Apex 编成 tactical 7 / theater 8 / linked 战区 7 / linked 战术 4；其余 v0.19 全保留；key v20。</p>' +
      '<p><b>v0.21</b>：<b>拟造圣骑</b>移速 5→<b>10</b>（分域 地面 10 / 空中 12 / 太空 14；围猎光环 radius1/−10 保留）；入编 tactical 2 / theater 2 / linked 战区 2 / linked 战术 1；<b>新「航空母舰」</b>（<code>concord_carrier</code>；space/ship/carrier；HP <b>120</b> / 盾 <b>70</b> / 甲4 / 闪0 / 移3 / AP <b>3</b> / 轨道力 <b>4</b>；机库 <b>3</b> / 维修 <b>2</b>；4×3 / 12 格；近防炮 10×6 + 导弹发射器 24/65 r14，无主炮；<b>预置太空战机移除</b>——orbit & linked orbit 各 1 艘航母 @(16,6)；轨道阶段开始时释放机库战机到周围 1~2 格合法空格（优先相邻；放不下留到下一轮；新机当回合可行动）；同时航母 3 格内己方太空战机各回复 2 HP（≤上限；只修战机）；航母被毁：已放飞战机仍在、未放飞库丢失）；战机 orbitPower 0；<b>突击机器人</b> HP 6→<b>8</b>、机器人群 2×5=<b>10</b>、命中 55→<b>60</b>；orbit 帝国 8（轨道力 15:3）/ linked orbit 帝国 6（12:3）；Apex 编成不变（tactical 7/theater 8/linked 战区 7/战术 4）；其余 v0.20 全保留；key v21。</p>' +
      '<p><b>v0.22</b>：航母 hangar <b>2</b> / 维修 <b>1</b> / 轨道力 <b>3</b>（HP120/盾70/CIWS/导弹不变）；圣骑各 <b>1 台</b>（tactical @(28,12)、theater @(32,14)、linked 战区 @(34,14)、linked 战术 @(31,4)）；帝国 tactical <b>20</b> / theater <b>30</b> / linked 战区 <b>17</b> / linked 战术 <b>8</b>；orbit 帝国 8 / linked orbit 6（轨道力 <b>14</b> / <b>11:3</b>）；Apex 7/5/7/4 不变；其余 v0.21 全保留；key v22。</p>' +
      '<p><b>v0.23</b>：航母 HP 120→<b>100</b> / 盾 70→<b>50</b> / 维修 1→<b>0</b> / 轨道力 3→<b>2</b>（hangar 2、CIWS/导弹/4×3 不变）；圣骑回 <b>2 台</b>（tactical @(28,12)/(30,12)、theater @(32,14)/(33,13)、linked 战区 @(34,14)/(35,13)、linked 战术 @(31,4)/(30,12)）；Apex 各 +1 <b><code>apex_mage</code></b>（tactical @(5,12)、theater @(6,15)、linked 战区 @(8,14)、linked 战术 @(5,13)）；编成 tutorial <b>6/1</b>、tactical <b>21/8</b>、theater <b>31/9</b>、orbit <b>8/7</b>（轨道力 <b>13</b>）、linked 战区 <b>18/8</b>、linked 战术 <b>9/5</b>、linked orbit <b>6/5</b>（轨道力 <b>10:3</b>）；其余 v0.22 全保留；key v23。</p>' +
      '<p><b>v0.24</b>：航母 <b>hangar 2→1</b>（HP100/盾50/轨道力2/维修0、CIWS/导弹/4×3 不变；开局只放飞 1 架太空战机）；圣骑仍各 2 台；其余（Apex 各 +1 mage、编成、轨道力 13 / 10:3）全部保留；key v24。</p>' +
      '<p><b>v0.25</b>：Apex 轨道各 <b>+1 炮船</b> @(8,7)——orbit 帝国 8 + 高萌 <b>8</b>、linked orbit 帝国 6 + 高萌 <b>6</b>（轨道力 <b>13</b> / <b>10:3</b> 不变；炮船 orbitPower 0）；其余全部保留（航母 hangar 1、圣骑 2、Apex 法师、robot、编成 29/40/26/14 等）；key v25。</p>' +
      '<p><b>v0.26</b>：<b>移动耗 AP（v0.26）</b>——非舰每次移动 <b>1 AP</b>；战舰每回合前 1 次移动 <b>免费</b>（<code>shipFreeMovesUsed</code>），之后每次 <b>1 AP</b>；<b>有 AP 可在一回合内多次移动</b>（取消「每回合只能移动 1 次」;<code>moveCount</code> 记录次数）；移动后若仍有 AP <b>不会自动结束激活</b>，AP 用尽且无免费舰移才自动结束；AP 不足 / 无免费舰移时不可移动；单位卡显示「下次移动 X AP」「舰 · 免费首移 可用/已用」「已移动 N 次」。<b>圣骑反 Angel</b>：圣裁光矛 <b>28/65 AP2</b>、圣盾重锤 <b>27/80 AP2</b>；<code>angelBane</code>：对天使之羽命中 <b>+20</b> / <b>全额伤害</b>，对非天使伤害 <b>×0.25</b>（命中 +20 仅对天使）；<b>圣印</b>：命中 Angel → 其下次激活 AP−1（<code>angelHuntPenalty</code>，同轮最多累计 −2；下次激活开始扣 AP 并清零；Angel 卡「圣印 −N 下次 AP」+ 下次 AP 预估；目标预览「圣印 −N 下次 AP」；日志【圣印】）；围猎光环半径 <b>2</b> / 闪避 <b>−15</b>；围猎 R2/−15。重武器 <b><code>steadyAim</code>（稳态射击）</b>：本回合未移动 → 命中 <b>+15</b>；本回合一旦移动（任意一次，含免费舰移）即失效；命中预览/目标列表/武器说明均标「未移动 +15」/「steadyAim 失效」；适用重武器班、主战坦克、自行火炮、防空车、激光战车、陆行巡洋舰、天使歼击炮车（ground）；其余 v0.25 全保留；key v26。</p>' +
      '<p><b>v0.27</b>：<b>相邻敌方远程惩罚</b>——远程武器（非近战）攻击者与任一敌方单位相邻（含同格）且目标不贴身 → 命中 <b>−' + adjRanged27 + '</b>（<code>adjacentRangedPenalty</code>；目标就是贴身敌人时不扣；必中 / 激光无掩体 100% 不变；同战场按最近格距判定）。<b>天使之羽</b>：AP 3→<b>' + angAP27 + '</b>；「近战攻击」1→<b>' + angMeleeAP27 + ' AP</b>（<code>melee:true</code>；仍必中 / 对舰无视盾 / 无限 / 35 伤）；<b>移动后下一次近战 −' + meleeDisc27 + ' AP</b>（<code>meleeMoveDiscount</code>，只作用于下一次行动；远程 / 技能 / 转向 / 警戒 / 转场会消耗折扣；再移动刷新；AP ' + angAP27 + ' 可「移动 1 + 近战 ' + Math.max(0, angMeleeAP27 - meleeDisc27) + ' AP」连做两次，原地近战每次 ' + angMeleeAP27 + ' AP）；<b>可穿敌</b>（<code>passThroughEnemy</code>）——可穿过同层敌方单位所在格，每进入一个含同层敌方的格子该步移动力 ×<b>' + passMult27 + '</b>（<code>enemyPassCostMult</code>；地面地形成本 ×' + passMult27 + '，空 / 太每格 1→' + passMult27 + '），仍不能停在敌方非步兵单位格（可钻入 1 个敌方步兵同格）；其他单位不受影响；其余 v0.26 全保留；key v27。</p>' +
      '<h4>战舰（<code>ship:true</code>，5 艘；陆行巡洋舰是地面单位，不享此档）</h4>' +
      '<ul>' +
      '<li><b>v0.14 数值</b>：巡洋 HP 100 / 盾 60 / 甲 4；护卫 70 / 40 / 3；缴获 60 / 30 / 3；炮船 24 / 8 / 2；天使歼击舰 20 / 10 / 1（详见下表；旧章节里的舰船 HP / 盾 / 武器为历史值，以本节为准）。</li>' +
      '<li><b>近防炮 CIWS（5 舰统一）</b>：<b>10 伤 × 6 发 = 60</b>（= 主战坦克主炮威力 × 6）、65%、r3、arc 360、对空 / 对地、antiAir、0 AP；武器卡显示「速射 10×6=60」与「近防炮 CIWS」说明。</li>' +
      '<li><b>主炮最短射程（防 Angel 贴脸）</b>：巡洋 / 缴获 重离子主炮 min 5；护卫 磁轨炮 min 4；炮船 裂星重雷 min 4；天使歼击舰 天使歼击炮 min 3；CIWS 仍 360° / 短程 → Angel 可钻主炮盲区，但会吃 CIWS；武器卡显示「射程 5–20」等。</li>' +
      '<li><b>武器仍 0 AP / 全武器 / 多目标（v0.13）</b>：每门每次激活 1 次；可依次全武器打不同目标；移动耗 AP（v0.26；战舰首移免费、之后 1 AP；有 AP 可多次移动）；新数值下巡洋：重离子主炮 26/65 r20 min5、副炮组 18/70 r13、天使歼击炮 48/70 r15、导弹发射器 24/65 r14、近防炮 10×6；护卫：磁轨炮 20/65 r15 min4、近程导弹 28/65 r13、副炮组 14/70 r10、CIWS；缴获：主炮 26、副炮 18、CIWS；炮船：裂星重雷 40/65 r15 min4、自卫机枪 2×2、CIWS；歼击舰：天使歼击炮 30/70 r13 min3、副炮 14/70 r10、CIWS。</li>' +
      '</ul>' + shipV14Table +
      '<h4>Angel：分域属性 + 近战必中 / 无视护盾 / 无限</h4>' +
      '<ul>' +
      '<li><b>分域（<code>domainStats</code>）</b>：地面 闪 55 / 移 14；<b>空中 闪 65 / 移 16</b>；<b>太空 闪 75 / 移 18</b>；HP 20（v0.31 找回用户值，原 15）/ 盾 35 / 甲 3；<b>AP v0.27 为 ' + angAP27 + '（原 3）</b>；单位卡「闪避 / 移动」随当前形态切换（+「分域闪避/移动」chip 与 trait）；命中率 / 可达格按当前形态。</li>' +
      '<li><b>' + UI.esc(meleeW.name || '斩舰刀斩击') + '（天使之羽近战）</b>：伤害 <b>' + (meleeW.damage != null ? meleeW.damage : 35) + '</b>（原 25）；<b>必中</b>（<code>autoHit</code>：命中=100，不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向）；<b>对战舰无视护盾</b>（<code>ignoreShieldVsShip</code>：对 ship 目标伤害直接扣 HP，护盾保留，装甲仍生效）；<b>有 AP 就能无限次使用</b>（<code>unlimited</code>：不占 weaponUsed）；<b>v0.27：基础 ' + angMeleeAP27 + ' AP、<code>melee:true</code>；移动后下一次近战 −' + meleeDisc27 + ' AP（只作用于下一次行动；AP ' + angAP27 + ' 可「移动 1 + 近战 ' + Math.max(0, angMeleeAP27 - meleeDisc27) + ' AP」连做两次；原地近战每次 ' + angMeleeAP27 + ' AP）</b>；其他武器不变。</li>' +
      '<li><b>UI</b>：武器卡「必中」「对舰无视盾」「无限」标签 + 说明；目标列表「100% 必中 / 无视护盾（对舰）」；对步兵目标显示「上限 5」；近战命中 toast 写「（必中）」，对舰命中写「对舰无视护盾（直扣 HP）」。</li>' +
      '</ul>' + angDomTable +
      '<h4>委以重任（<code>apex_entrust</code>，仅 Angel）</h4>' +
      '<ul>' +
      '<li><b>' + (entrustAb.cpCost != null ? entrustAb.cpCost : 3) + ' CP / ' + (entrustAb.apCost || 0) + ' AP / 冷却 0</b>；仅对自己；<b>恢复 +' + (entrustAb.apGain != null ? entrustAb.apGain : 2) + ' AP</b>（min(maxAP, ap+2)）；<b>每单位（每个 Angel）整局一次</b>（<code>usedOnce</code> / <code>oncePerUnit:true</code>）；0 AP 也可用（本次已移动且 AP 0 → 激活结束不可用）；不占 AP，可在用完 AP 后接；无冷却。</li>' +
      '<li><b>UI</b>：技能卡 chips「3 CP」「AP +2」「0 AP」「每单位一次」「仅自身」+ 说明；使用后 AP 立即 +2（不超过上限）、CP −3；toast「委以重任：AP +2（1→3/3），3 CP；每单位一次」；日志「…使用「委以重任」：AP+2（1→3/3；每单位一次）」；第二次起按钮禁用并显示原因「该单位已使用过「委以重任」（每单位限一次）」。</li>' +
      '</ul>' +
      '<h4>陆行巡洋舰：广域护盾（<code>wideShield</code>）</h4>' +
      '<ul>' +
      '<li><b>' + (lcU14.wideShield != null ? lcU14.wideShield : 40) + ' / ' + (lcU14.wideShieldMax != null ? lcU14.wideShieldMax : 40) + '，半径 ' + (lcU14.wideShieldRadius != null ? lcU14.wideShieldRadius : 3) + ' 格</b>；与 LC 普通护盾（25）分开、<b>不自动回充</b>；LC 被毁则失效。</li>' +
      '<li><b>规则</b>：敌方从<b>护盾半径外</b>对<b>半径内</b>（含 LC）目标发动 <b>range&gt;1 的直接攻击</b>（含多段 / 导弹；不含近战、范围技能 / 轨道 / 陨星）→ <b>不掷命中、不计规避 / 护甲</b>，直接按全额伤害（damage × shots）扣广域护盾（不溢出；护盾 0 后失效）；攻击者在半径内或目标在半径外 → 正常闪避 / 护甲；近战 / 范围攻击 / 技能不受影响。</li>' +
      '<li><b>UI / 日志</b>：LC 卡「广域护盾 40 / 40 · 半径 3」chip（随吸收减少）+ trait；目标列表「广域护盾吸收」；武器卡「广域护盾（v0.14）：LC 会全额吸收 X…」预览；命中前目标仍按正常命中显示（实际被吸收）；结果 toast「【广域护盾】陆行巡洋舰 吸收 15（全额 15；不计规避/护甲/命中；护盾剩 25/40）；目标未受伤」；日志【广域护盾】…吸收 15（不计规避/护甲；护盾剩 25/40）。</li>' +
      '</ul>' +
      '<h4>帝国步兵：分散上限 + 受伤火力下降</h4>' +
      '<ul>' +
      '<li><b>单次受伤上限 5</b>（步枪班 / 重武器班；v0.14 / v0.17 当时规则）：<b>非范围直接攻击</b>（多段 / 导弹 / 近战 / 单发）单次<b>原始总伤</b>封顶 5，再走护盾 / 甲（多段合计也封顶）；范围技能（轨道齐射、陨星、范围 / 溅射技能）不受上限。v0.38 起改逐发（每发 min(伤害,cap)），见第五十三节。</li>' +
      '<li><b>受伤后火力下降</b>：步兵作为攻击者时伤害 ×(0.5 + 0.5 × HP/maxHP)（round，至少 1；满血 100%、半血 75%、残血 50%）；多段每段同缩放；命中 / 精度不变。</li>' +
      '<li><b>UI</b>：步兵卡「步兵分散 · 上限 5 · 火力 X%」chip + trait（当前 HP / 系数 / 每段伤害）；武器卡「步兵火力 X% → 每段 N」；目标列表对步兵显示「上限 5」；命中 toast 追加「步兵火力 X%」「步兵分散上限 5」；武器说明「步兵分散 / 火力下降」。</li>' +
      '</ul>'
    );

    sec('control', 'move', '四十、操作速查',
      '<ul>' +
      '<li><b>选中</b>：点击单位占用的<b>任一格</b>（多格单位的每个占格都可点），或点击右侧「待命单位」列表。选中己方可行动单位后，地图会显示蓝色可达格（锚点）；选中单位周围会显示它的射界扇形。</li>' +
      '<li><b>移动</b>：点击蓝色高亮格（锚点落点）；整个 footprint 必须合法。</li>' +
      '<li><b>换队形</b>：单位卡「队形」区点击其它队形（1 AP；锚点 / 朝向不变；新队形须全部合法）；AI 不用队形。</li>' +
      '<li><b>攻击</b>：在单位面板点武器的「攻击」，地图高亮可攻击目标（红色高亮为其全部占格）并标出命中率；点击目标即可开火。再次点击该武器或按 Esc 取消。武器卡会显示「弹药 剩余/上限」与「激光」标记；弹药耗尽的武器整场不可再用；激光对无掩体且不在烟幕内的目标必中（100%），烟幕内的目标不会高亮。</li>' +
      '<li><b>预览提示（v0.5）</b>：武器卡会标出「防空 / 导弹 / 后坐力 / 弹药 / 激光 / 交叉火力 −X」；导弹瞄准会刀劈导弹的目标时，命中标签显示「仅范围 N」、目标列表标「仅范围伤害」；轨道技能瞄准时按距离显示每个单位预计伤害（友军红色）并警告「无差别 · 友军 N 个在半径内」；轨道激光悬停会显示「锁定 目标 · 12/4」。</li>' +
      '<li><b>v0.27 提示</b>：武器卡 / 攻击按钮的行动点按 <code>WG.getAttackCost</code> 动态显示（近战攻击基础 ' + angMeleeAP27 + ' AP、移动后下一次近战 −' + meleeDisc27 + ' AP）；远程武器卡标「相邻远程 −' + adjRanged27 + '」，目标列表在真正吃惩罚时标「相邻远程 −' + adjRanged27 + '」「移动后近战 −' + meleeDisc27 + '」；天使之羽移动后单位卡显示「移动后近战 −' + meleeDisc27 + '」chip，穿敌单位卡显示「可穿敌 · 穿格 ×' + passMult27 + '」。</li>' +
      '<li><b>技能</b>：点技能按钮；范围 / 锁定 / 跃迁 / 推坠舰类技能会进入选择模式（落点或目标单位），黄色高亮为合法落点 / 目标格。轨道轰炸 / 轨道激光需要先切换到地面战场标签。</li>' +
      '<li><b>转向 / 警戒 / 结束行动</b>：在单位面板下方；「结束行动」在还有 AP 时会二次确认（并清空自己的交叉火力受击方向）。</li>' +
      '<li><b>切换领域（多域单位）</b>：在单位面板「形态与转场」中，同战场换形态直接点按钮；跨战场转场点目标战场按钮后，点击地图上<b>紫色高亮格</b>，可用顶部战场标签切换目标战场；按 Esc 取消。</li>' +
      '<li><b>增援</b>：在右侧「预备队与增援」中点击可部署的预备单位，然后点击地图上的绿色入场格（锚点；整个 footprint 须合法）。不可用时面板会写明原因（如增援通道未控制）。</li>' +
      '<li><b>AI 回合</b>：顶部显示「AI 行动中」，可点 <b>0.5× / 1× / 2× / 4× / 瞬时</b> 调速（默认 1×；v0.39 放慢：约 3000 / 1800 / 900 / 300 / 0 ms 每步，含移动补间/特效），或暂停 / 继续；地图顶部有「AI 行动：单位 · 动作摘要」播报；移动 / 攻击 / 技能均有特效（见第五十四节）。</li>' +
      '<li><b>音效 / 动效</b>：顶栏右侧两枚按钮可静音或关闭打击感动效（只影响表现）。</li>' +
      '<li><b>指挥链 / 增派（v0.6）</b>：侧栏顶部「指挥链」面板查看三层节点 / 损失 / 命中惩罚 / 旗舰 / 轨道禁用；选中帝国指挥节点 → 单位卡「增派指挥节点…」→ 目标层 + 护送 0~2 架空天战机 → 确认（1 AP + 2 CP + 每护航 1 CP；资源不足 / 无目标时按钮禁用并显示原因）。任务条显示剩余轮与是否被拦截；被拦截后切到战术层操作遭遇战单位（临时指挥车 / 太空战机 / 拦截者），保护 / 击毁临时指挥车即可。</li>' +
      '<li><b>快捷键</b>：Esc 取消目标选择 / 取消选中 / 关闭对话框 / 取消增派面板。</li>' +
      '</ul>'
    );

    sec('scenarios', 'flag', '四十一、当前内容的想定速查',
      ((c.scenarios || []).length
        ? '<table class="help-table"><thead><tr><th>想定</th><th>模式</th><th>难度</th><th>回合</th><th>VP 目标</th><th>战场</th><th>预备队（黑棱 / 高萌）</th></tr></thead><tbody>' +
          c.scenarios.map(function (s) {
            var camp = s.campaign || {};
            return '<tr><td><b>' + UI.esc(s.name || s.id) + '</b><div class="dim" style="font-size:10.5px">' + UI.esc(s.tagline || '') + '</div></td><td>' + UI.esc(UI.modeName(s.mode)) + '</td><td>' + UI.esc(s.difficulty || '—') + '</td><td class="num">' + (camp.maxRounds || '—') + '</td><td class="num">' + (camp.vpToWin || '—') + '</td><td>' + Object.keys(s.arenas || {}).map(function (aid) { return UI.esc(s.arenas[aid].name || UI.arenaTypeName(s.arenas[aid].type)); }).join('、') + '</td><td class="num">' + (((s.reserves || {}).concord) || []).length + ' / ' + (((s.reserves || {}).apex) || []).length + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="dim">当前内容没有想定。</p>') +
      ((c.scenarios || []).length
        ? '<h4>各想定提示（brief）</h4>' + c.scenarios.map(function (s) {
            var bf = s.brief || {};
            return '<div class="help-brief"><b>' + UI.esc(s.name || s.id) + '</b>' +
              (bf.concord ? '<div><span class="c">黑棱：</span>' + UI.esc(bf.concord) + '</div>' : '') +
              (bf.apex ? '<div><span class="a">高萌：</span>' + UI.esc(bf.apex) + '</div>' : '') +
            '</div>';
          }).join('')
        : '') +
      '<p class="dim" style="font-size:11px">以上关键数字随当前内容（编辑器保存的版本）自动更新。内容版本：' + UI.esc((c.meta && c.meta.version) || '—') + '。</p>'
    );

    sec('v27', 'sword', '四十二、v0.27：相邻远程 −' + adjRanged27 + ' · 天使之羽 AP' + angAP27 + ' / 近战 ' + angMeleeAP27 + 'AP · 穿插与穿敌',
      '<p><b>v0.27</b> 改动三件事（都从当前 <code>content.rules</code> / 单位字段读取；下表随内容自动更新）：</p>' +
      '<ul>' +
      '<li><b>相邻敌方远程惩罚（<code>adjacentRangedPenalty=' + adjRanged27 + '</code>）</b>：用<b>远程武器</b>攻击时，若攻击者与任一敌方单位<b>相邻</b>（同战场、存活、未跳帮，最近格距 ≤1，含同格），且<b>目标不是贴身敌人</b>（>&gt;1 格）→ 命中 <b>−' + adjRanged27 + '</b>。目标就是贴身敌人（含多个贴身敌人之一）→ 不扣。适用所有单位与警戒射击；<code>autoHit</code>（必中）与激光打无掩体 100% 保持 100% 不扣；其余远程（含间射 / 导弹）都扣。只看同战场；分层不改变距离几何。</li>' +
      '<li><b>天使之羽 AP 3→' + angAP27 + '</b>（<code>ap: ' + angAP27 + '</code>，<code>apOverride</code> 自动 ' + angAP27 + '；起手 / 回合重置 / 委以重任上限都按最大 AP）。</li>' +
      '<li><b>近战攻击 1→' + angMeleeAP27 + ' AP</b>（<code>apCost: ' + angMeleeAP27 + '</code>、<code>melee:true</code>；仍 <code>unlimited:true</code>、必中、对舰无视盾、伤害 35）。<b>只有</b>「近战攻击」带 <code>melee:true</code>；其他 <code>range:1</code> 武器（格斗刃、圣盾重锤、重盾冲撞、高萌裁决）<b>不</b>享受移动后折扣。</li>' +
      '<li><b>移动后下一次近战 −' + meleeDisc27 + ' AP</b>（<code>meleeMoveDiscount=' + meleeDisc27 + '</code>）：成功移动后单位获得 <code>nextMeleeDiscount</code>；<b>只作用于下一次行动</b>——若下一次行动是用带 <code>melee:true</code> 的武器攻击 → 该次行动点 −' + meleeDisc27 + '（' + angMeleeAP27 + '→' + Math.max(0, angMeleeAP27 - meleeDisc27) + '，最低 0）；若下一次行动是别的（远程 / 技能 / 转向 / 警戒 / 转场）→ 折扣消耗掉、不生效；再移动会刷新；<code>finishActivation</code> / <code>startPhase</code> 清零。结果：AP ' + angAP27 + ' 下「移动（1 AP）+ 近战（' + Math.max(0, angMeleeAP27 - meleeDisc27) + ' AP）」可以连续做两次；原地近战每次 ' + angMeleeAP27 + ' AP（AP ' + angAP27 + ' 可砍 2 次）——鼓励机动穿插、不站桩。</li>' +
      '<li><b>天使之羽可穿过敌方单位</b>（<code>passThroughEnemy:true</code>，当前仅她）：寻路 / 可达格允许穿过<b>与自身同层</b>（地 / 空 / 太）的敌方单位所在格；<b>每进入一个含同层敌方的格子（含终点同格钻入），该步移动力 ×<code>enemyPassCostMult=' + passMult27 + '</code></b>（地面按地形成本 ×' + passMult27 + '：平原 1→' + passMult27 + '、林 / 废墟 2→' + (2 * passMult27) + '、建筑 3→' + (3 * passMult27) + '……；空 / 太每格 1→' + passMult27 + '）；<b>仍不能停在敌方非步兵单位所在格</b>（停止合法性不变；可钻入恰好 1 个敌方步兵同格）；每次移动仍 1 AP；警戒按路径逐格触发照旧。其他单位照旧不能穿敌。</li>' +
      '<li><b>与旧规则的关系</b>：v0.26 的移动耗 AP（非舰每次 1；战舰首移免费）、圣骑 <code>angelBane</code> / 圣印、<code>steadyAim</code>、以及 v0.25 及更早的全部数值与机制<b>保留不变</b>；v0.27 只是叠加以上三条。存档 key 升为 <code>xinghai.content.v27</code>（key v27），旧 v26 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容天使之羽（v0.27）速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>AP</b></td><td class="num">' + angAP27 + '</td><td>v0.27 由 3 提升；最大 AP 走 <code>apOverride</code> / <code>_maxAPFor</code></td></tr>' +
      '<tr><td><b>' + UI.esc(angMeleeW27.name || '近战攻击') + '</b></td><td class="num">' + angMeleeAP27 + ' AP</td><td>基础 ' + angMeleeAP27 + ' AP、<code>melee:' + (angMeleeW27.melee === true ? 'true' : '未设（v0.27 内容应设为 true）') + '</code>；35 伤 / 必中 / 对舰无视盾 / 无限；移动后下一次近战 ' + angMeleeAP27 + '→' + Math.max(0, angMeleeAP27 - meleeDisc27) + ' AP</td></tr>' +
      '<tr><td><b>移动后近战折扣</b></td><td class="num">−' + meleeDisc27 + ' AP</td><td><code>nextMeleeDiscount</code>；只作用于下一次行动；再移动刷新；其他行动消耗；结束激活 / 新阶段清零</td></tr>' +
      '<tr><td><b>穿敌</b></td><td class="num">' + (angPass27 ? '可穿（×' + passMult27 + '）' : '未启用（v0.27 内容应设 passThroughEnemy:true）') + '</td><td>穿过同层敌方单位格；该步移动力 ×' + passMult27 + '；不能停在敌方非步兵单位格</td></tr>' +
      '<tr><td><b>相邻远程惩罚</b></td><td class="num">−' + adjRanged27 + '</td><td>远程武器；攻击者相邻敌方且目标不贴身；必中 / 激光无掩体 100% 不扣</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：武器卡会按 <code>WG.getAttackCost</code> 动态显示本次 AP（含「移动后近战 −' + meleeDisc27 + '」标签）；远程武器说明标「相邻远程 −' + adjRanged27 + '」；目标列表标「相邻远程 −' + adjRanged27 + '」「移动后近战 −' + meleeDisc27 + '」；单位卡天使之羽显示「可穿敌 · 穿格 ×' + passMult27 + '」「近战 ' + angMeleeAP27 + ' AP / 移动后近战 −' + meleeDisc27 + '」。</p>'
    );

    sec('v28', 'target', '四十三、v0.28：防空导弹 ' + aaMisAcc28 + '/' + aaMisRange28 + ' 范围 ' + aaMisSplash28 + ' · 转场警戒 · 过载机动（闪避 +' + ovBonus28 + '）',
      '<p><b>v0.28</b> 是机制轮（不做平衡测试）；数值与技能都从当前内容动态读取。<b>注意：v0.29 已修正本节两条口径</b>——防空导弹自带永远警戒（不再要求先开警戒）、<b>任何</b>形态 / 层间转场都触发；导弹命中空中目标的范围伤害只结算空中、不伤地面单位。以「四十四、v0.29」为准。</p>' +
      '<ul>' +
      '<li><b>防空车「防空导弹」（v0.28 新数值）</b>：命中 <b>' + aaMisAcc28 + '</b>、射程 <b>' + aaMisRange28 + '</b>、范围伤害 <b>' + aaMisSplash28 + '</b>（<code>splash:' + aaMisSplash28 + '</code>，<code>splashRadius</code> 默认 1）、伤害 ' + aaMisDmg28 + '、仅对空（<code>targets:["air"]</code>、<code>antiAir:true</code>、<code>missile:true</code>、maxAltitude 3）、1 AP；防空车 <code>steadyAim:15</code>（未移动命中 +15，上限 95）不变。目的：让天使之羽不能无代价升降。</li>' +
      '<li><b>刀劈导弹后仍有一定威胁</b>：命中天使之羽时会被「刀劈导弹」→ 直击 0，只结算半径 1 内所有单位的 <b>' + aaMisSplash28 + '</b> 点范围伤害（护盾 / 护甲照常）；无盾时 ' + aaMisSplash28 + '−甲3 = ' + Math.max(0, aaMisSplash28 - 3) + ' 点生命。单辆防空车每轮最多 2 发（2 AP）→ 每发刀劈后 ' + aaMisSplash28 + '，恰好压平 Angel 每轮护盾回复 10，<b>打不光、更杀不死</b>（不能单靠防空导弹击杀天使之羽）。</li>' +
      '<li><b>转场警戒射击（地面 ↔ 太空）</b>：只有当单位 <code>switchDomain</code> 且 <b>ground→space</b> 或 <b>space→ground</b> 时；需要敌方防空车<b>已处于警戒</b>（<code>overwatch</code>，花 1 AP 开的警戒）；用 <code>antiAir && missile</code> 的武器（当前为防空导弹），不用速射高炮。上升：离开原战场前用<b>原战场</b>的敌方警戒单位找武器；下降：落地后用<b>目标战场</b>的敌方警戒单位。射程 / 射界照常，<b>忽略目标领域与 LOS</b>（视为经过空中，虽然她不停留）；按目标实际位置取掩体（转场中无掩体；下降落地后 <code>descending</code> 使掩体为 0）。这是<b>警戒射击</b>（−' + owPenalty + ' 命中；CIWS 的免罚不适用）；开火后按普通警戒规则 <code>overwatch=false</code>（一次）；所有满足条件的警戒防空车各打一次；目标死亡则停止；命中天使之羽 → 刀劈、只剩范围伤害 ' + aaMisSplash28 + '；未命中无伤害。引擎 <code>switchDomain</code> 结果带 <code>transitOverwatch</code>，日志用【警戒】。</li>' +
      '<li><b>其他转场仍不触发</b>：地面 ↔ 空中、空中 ↔ 太空等维持「转场不触发警戒射击」；「深降」安全落点判定不变（<code>_enemyOverwatchCovers</code> 仍只按现有武器范围过滤落地格；防空导弹 targets=air 不覆盖地面落点，所以她仍可落在警戒射程外但被防空导弹射程覆盖的格子，并在转场时被射击）。</li>' +
      '<li><b>天使之羽新技能「' + UI.esc(ovName28) + '」（<code>apex_overload</code>，仅天使之羽）</b>：<b>' + ovAp28 + ' AP / ' + (ov28.cpCost != null ? ov28.cpCost : 0) + ' CP / 冷却 ' + ovCd28 + ' 轮</b>；<code>target:"self"</code>（只对自己）、<code>effect:"evasionBuff"</code>；<b>闪避 +' + ovBonus28 + '</b>（' + angBaseEv28 + '→' + ovBuffEv28 + '）；<b>持续到施放后的下一轮结束</b>（当轮余下时间也生效；<code>evasionBuffUntil = 当前轮 + ' + ovDur28 + '</code>）；生效中不能重复施放（「仍在生效」）；冷却 ' + ovCd28 + ' 轮。常规攻击命中被压到 <b>5% 下限</b>；<b>必中（autoHit）与激光打无掩体 100% 仍 100%</b>（不吃闪避 / 过载机动）；过期自动恢复（<code>evasionBuffUntil</code> 作废）。</li>' +
      '<li><b>与旧规则的关系</b>：v0.27（相邻远程 −10、天使之羽 AP' + angAP27 + '、近战 ' + angMeleeAP27 + ' AP、移动后近战折扣、可穿敌）与 v0.26 及更早全部保留不变；v0.28 只叠加以上防空导弹 / 转场警戒 / 过载机动。存档 key 升为 <code>xinghai.content.v28</code>（key v28），旧 v27 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.28 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>防空导弹（防空车）</b></td><td class="num">' + aaMisAcc28 + ' / ' + aaMisRange28 + ' / 范围 ' + aaMisSplash28 + '</td><td>命中 / 射程 / 范围伤害；伤害 ' + aaMisDmg28 + '；刀劈后仅范围 ' + aaMisSplash28 + '；单辆每轮最多 2 发</td></tr>' +
      '<tr><td><b>转场警戒射击</b></td><td class="num">ground ↔ space</td><td>v0.28 口径：需防空车处于警戒、仅 ground↔space、其他转场不触发。<b>v0.29 已改为：防空导弹自带永警戒（无需开警戒）、任何转场都触发、空中溅射不伤地面</b>（见「四十四、v0.29」）。</td></tr>' +
      '<tr><td><b>' + UI.esc(ovName28) + '</b></td><td class="num">' + ovAp28 + ' AP / CD ' + ovCd28 + '</td><td>闪避 +' + ovBonus28 + '（' + angBaseEv28 + '→' + ovBuffEv28 + '）；持续到下一轮结束；仅自身；生效中不可重放</td></tr>' +
      '<tr><td><b>常规攻击命中</b></td><td class="num">5% 下限</td><td>过载机动期间闪避 ' + ovBuffEv28 + '；必中（autoHit）与激光打无掩体仍为 100%</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：天使之羽技能列表显示「' + UI.esc(ovName28) + '」（' + ovAp28 + ' AP / CD ' + ovCd28 + ' / 闪避 +' + ovBonus28 + ' / 持续到下一轮结束 / 仅自身；按钮「使用」）；生效时单位卡显示「过载机动生效中：闪避 ' + ovBuffEv28 + '（至第 X 轮）」chip 与 trait，闪避数值同步按有效闪避显示（常规攻击 5% 命中下限）；防空车武器卡显示「防空导弹 · 转场警戒（v0.28）」说明；转场面板提示 ground↔space 可能吃防空导弹警戒射击。</p>'
    );

    sec('v29', 'target', '四十四、v0.29：防空导弹自带永远警戒 · 任何转场触发 · 空中溅射不伤地面',
      '<p><b>v0.29</b> 机制轮（不做平衡测试）；以下从当前内容 / 引擎口径读取：</p>' +
      '<ul>' +
      '<li><b>防空导弹自带永远警戒（武器级 <code>alwaysOverwatch:' + (aaMisAlways29 ? 'true' : '未设') + '</code>，当前仅防空导弹）</b>：<b>不需要开警戒、不占 AP</b>；敌方单位进入射程 / 射界（并按武器规则可命中）时，防空车自动用防空导弹<b>警戒射击</b>（−' + owPenalty + ' 命中；<code>weaponOverwatchUsed</code> 标记本阶段已用）。<b>每阶段 1 发</b>；<b>自己行动结束后</b>（finishActivation）或<b>下一阶段开始</b>（startPhase）自动重新装填。与战舰「永警戒」同口径（结束自己激活后重新装填）。开火<b>不改变 / 不消耗</b> <code>unit.overwatch</code>（本身不需要开警戒）。</li>' +
      '<li><b>速射高炮仍需开警戒（1 AP）</b>：防空车其余武器不享受永远警戒；想让速射高炮参与普通移动警戒，仍需花 1 AP 进入普通警戒（<code>unit.overwatch</code>），按普通警戒规则（一轮一次、开后解除；<code>_findOverwatchWeapon</code> 优先级 / 武器顺序不变）。开了普通警戒不会让导弹更强（导弹本来就永警戒）；导弹打完后仍可用其他武器按普通警戒规则打。</li>' +
      '<li><b>转场：任何形态 / 层间切换都触发（视为经过空中）</b>：<code>ground↔air</code>、<code>air↔space</code>、<code>ground↔space</code> 六个方向全部触发；只要转场单位在敌方防空车「防空导弹」的射程 / 射界内（忽略目标领域与 LOS），该车自动警戒射击一次（−' + owPenalty + ' 命中；<b>不需要、不消耗、不改变</b> <code>unit.overwatch</code>；每次都占该武器本阶段 1 发，未重新装填不连发；每个合格防空车每次转场 1 发；目标死亡则停止）。位置：<b>转入太空</b>在离开原战场前、用原战场（目标=原位置）；<b>其余切换</b>在切换后、用目标战场（目标=新位置，air→ground 即落点）。命中被刀劈 → 直击 0 + 范围伤害 ' + aaMisSplash28 + '；未命中无伤；死亡处理同普通转场。引擎 <code>switchDomain</code> 结果带 <code>transitOverwatch</code>。</li>' +
      '<li><b>空中溅射：不伤地面单位</b>：当导弹命中<b>空中 / 太空目标</b>，或<b>转场警戒命中</b>（<code>airHit</code>，无论 ground→space / space→ground / ground→air / air→space / air→ground / space→air，都视为在空中被击中）时，范围伤害（半径 1 内）只结算<b>同位置的非地面单位</b>；<b>地面单位（含相邻的地面合成人、地面帝国单位）不吃溅射</b>（<code>splashAirOnly</code>）。<b>打地面目标</b>（例如地面天使之羽被其它导弹击中）仍按原规则范围结算（范围内所有单位）。普通对空导弹主动打空中 / 空中的天使之羽也按空中溅射；无盾时每发 ' + aaMisSplash28 + '−甲3 = ' + Math.max(0, aaMisSplash28 - 3) + ' 点生命。</li>' +
      '<li><b>与旧规则的关系</b>：v0.28 的防空导弹 85/24/5、过载机动（2AP / 闪避 +40 / 持续到下一轮结束 / 冷却 2）、以及 v0.27 及更早全部保留不变；v0.29 只改：防空导弹武器级永远警戒、任何转场触发、空中溅射只结算空中。存档 key 升为 <code>xinghai.content.v29</code>（key v29），旧 v28 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.29 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>防空导弹</b></td><td class="num">' + aaMisAcc28 + ' / ' + aaMisRange28 + ' / 范围 ' + aaMisSplash28 + '</td><td>命中 / 射程 / 范围伤害；<b>alwaysOverwatch=' + (aaMisAlways29 ? 'true' : '未设') + '</b>：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填</td></tr>' +
      '<tr><td><b>速射高炮</b></td><td class="num">' + (aaGun29.accuracy != null ? aaGun29.accuracy : 70) + '% / ' + (aaGun29.range != null ? aaGun29.range : 10) + '</td><td>命中 / 射程；<b>不享受永警戒</b>（alwaysOverwatch=' + (aaGunAlways29 ? 'true（应为 false）' : '未设/否') + '）：仍需 1 AP 开普通警戒</td></tr>' +
      '<tr><td><b>转场警戒</b></td><td class="num">任何转场</td><td>ground↔air / air↔space / ground↔space 六向都触发；防空导弹自带永警戒；−' + owPenalty + ' 命中；不消耗 unit.overwatch</td></tr>' +
      '<tr><td><b>空中溅射</b></td><td class="num">不伤地面</td><td>命中空中 / 太空目标或转场命中时，只结算同位置非地面单位；打地面目标仍地面溅射</td></tr>' +
      '<tr><td><b>装填</b></td><td class="num">每阶段 1 发</td><td><code>weaponOverwatchUsed</code>：startPhase 全清；finishActivation 清自己</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：防空车武器卡显示「防空导弹」chip「永警戒」+ 说明「无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填；任何转场触发；空中溅射不伤地面」；「速射高炮」显示「本武器不享受永远警戒：仍需 1 AP 开警戒」；单位卡 chip「导弹永警戒」+ trait；转场面板提示任何转场可能吃防空导弹警戒射击。</p>'
    );

    sec('v30', 'alert', '四十五、v0.30：压制每层 −' + supPen30 + '%（满 5 层 −' + supMax30 + '%）· 交叉额外压制 ' + cfSuppPlus30 + ' · 轨道反应 ×' + supPen30,
      '<p><b>v0.30</b> 机制轮（提高交叉火力的压制效果与压制收益；先做小战场/机制验证，不做平衡结论）；数值从当前 <code>content.rules</code> 读取：</p>' +
      '<ul>' +
      '<li><b>每层压制命中惩罚：5→' + supPen30 + '</b>（<code>rules.suppressionPenalty=' + supPen30 + '</code>）：被压制单位每 1 层使其攻击命中 <b>−' + supPen30 + '</b>；上限仍 <b>5 层</b> → 最多 <b>−' + supMax30 + '%</b>（原 5 层 −25%）；每轮结束仍 <b>−1</b> 层（<code>suppressionDecay=1</code>）。命中率公式里的「压制 × ' + supPen30 + '」；<b>必中（autoHit）</b>与<b>激光打无掩体 100%</b> 仍不受压制影响。来源：武器压制（<code>max(0, 武器压制值 − 目标 suppressionResist)</code>）＋ 交叉额外压制（不受抗性抵减）；一次攻击只加一次、命中才加（未命中 / 被刀劈的导弹不加）。</li>' +
      '<li><b>交叉火力额外压制：+' + cfSuppTxt30 + ' 层</b>（60°/120°/180°；<code>rules.crossfireSuppressionBonus=' + cfBonus30 + '</code>）：公式 <code>round(交叉闪避惩罚 / 8) + bonus</code>，有交叉时才加；<b>不受 <code>suppressionResist</code> 抵减</b>；与武器压制叠加到上限 5 层。例：天使（抗性 4）被交叉命中 → 直击压制被抵掉，但额外 <b>+' + cfSuppTxt30 + '</b> 层仍生效（−' + (2 * supPen30) + ' / −' + (3 * supPen30) + ' / −' + (4 * supPen30) + '%）；武器压制 1–2 层 + 60° 交叉 → 3–4 层（−' + (3 * supPen30) + ' / −' + (4 * supPen30) + '%）；180° 基本到 4–5 层（−' + (4 * supPen30) + ' / −' + supMax30 + '%）。</li>' +
      '<li><b>交叉火力闪避惩罚不变</b>：仍 −8 / −16 / −24（每 60° −8）；本轮只提高「压制」部分（<code>result.crossfireSupp</code> 现在为 ' + cfSuppTxt30 + '；交叉闪避仍 0/8/16/24）；第一次攻击无惩罚；目标结束自己激活后清空 attackDirs。</li>' +
      '<li><b>天使轨道反应：压制按 ×' + supPen30 + '</b>：轨道伤害结算前，有效闪避 = 有效闪避（基础闪避：地面 ' + angEvG30 + ' / 空中 ' + angEvA30 + ' / 太空 ' + angEvS30 + '，经透支 / 同格 / 过载修正）− <b>压制 × ' + supPen30 + '</b> − 围猎光环；每 10 点 1 步（上限 3）。例：4 层压制从 −20 变 <b>−' + (4 * supPen30) + '</b>；无光环时 地面 ' + angEvG30 + '−' + (4 * supPen30) + '=' + Math.max(0, angEvG30 - 4 * supPen30) + ' → ' + Math.min(3, Math.floor(Math.max(0, angEvG30 - 4 * supPen30) / 10)) + ' 步（旧规则 ' + angEvG30 + '−20=35 → 3 步）；有圣骑光环 15 时 ' + angEvG30 + '−' + (4 * supPen30) + '−15=' + Math.max(0, angEvG30 - 4 * supPen30 - 15) + ' → ' + Math.min(3, Math.floor(Math.max(0, angEvG30 - 4 * supPen30 - 15) / 10)) + ' 步（旧规则 55−20−15=20 → 2 步）。</li>' +
      '<li><b>压制 / 抗性 / 消退/上限规则不变</b>：上限 5；每轮结束消退 1；武器压制先扣目标抗性（最低 0）；交叉额外层不吃抗性；压制不改变闪避 / 护甲 / 移动 / 占点，只影响攻击方命中与轨道反应步数。</li>' +
      '<li><b>与旧规则的关系</b>：v0.29（防空导弹永警戒 / 任何转场 / 空中溅射）及更早全部保留不变；v0.30 只改：<code>suppressionPenalty</code> 5→' + supPen30 + '、新增 <code>crossfireSuppressionBonus=' + cfBonus30 + '</code>（交叉额外压制 +' + cfSuppTxt30 + '）、轨道反应按 ×' + supPen30 + '。存档 key 升为 <code>xinghai.content.v30</code>（key v30），旧 v29 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.30 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>rules.suppressionPenalty</b></td><td class="num">' + supPen30 + '</td><td>每层压制命中 −' + supPen30 + '%；上限 5 层 → −' + supMax30 + '%；每轮结束 −1；抗性规则不变</td></tr>' +
      '<tr><td><b>rules.crossfireSuppressionBonus</b></td><td class="num">' + cfBonus30 + '</td><td>交叉额外压制 = round(交叉闪避惩罚/8) + ' + cfBonus30 + ' → +' + cfSuppTxt30 + ' 层（60°/120°/180°）；有交叉才加；不吃抗性</td></tr>' +
      '<tr><td><b>交叉闪避惩罚</b></td><td class="num">0 / 8 / 16 / 24</td><td>不变（每 60° −8）；本轮只提高压制部分</td></tr>' +
      '<tr><td><b>压制上限 / 消退</b></td><td class="num">5 / −1 轮</td><td>不变；与武器压制叠到 5 层；交叉额外层不受抗性抵减</td></tr>' +
      '<tr><td><b>轨道反应</b></td><td class="num">压制 ×' + supPen30 + '</td><td>有效闪避 = 有效闪避（地面 ' + angEvG30 + ' / 空中 ' + angEvA30 + ' / 太空 ' + angEvS30 + ' 等）− 压制×' + supPen30 + ' − 围猎光环；÷10 步（上限 3）</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：单位卡交叉火力 chip/trait 显示「交叉压制 +' + cfSuppTxt30 + ' 层」；受压制时显示 chip「受压制 N 层 · 命中 −X%」+ trait「受压制（v0.30）：每层 −' + supPen30 + '%，当前 N 层 → 命中 −X，上限 5 层 → −' + supMax30 + '%」；命中标签 / 目标列表的交叉提示按 <code>round(交叉/8)+bonus</code> 显示额外层数；攻击预览 banner 与轨道反应 trait 同步更新（基础闪避按形态取 ' + angEvG30 + ' / ' + angEvA30 + ' / ' + angEvS30 + '，压制×' + supPen30 + '）。</p>'
    );

    sec('v31', 'refresh', '四十六、v0.31：找回用户自定义（不是平衡改动）· 旧存档没丢 · key v31',
      '<p><b>v0.31 不是平衡改动</b>：把用户之前自行调整的单位数值 / 名字 / 描述找回来（合并用户 v28、v29 两次浏览器存档编辑，晚的 v29 优先）。<b>规则本身不变</b>：v0.29 防空导弹永警戒 / 任何转场 / 空中溅射 与 v0.30 压制每层 −8 / 交叉额外 +2/+3/+4 全部保留。</p>' +
      '<ul>' +
      '<li><b>为什么之前“被改回去”</b>：每次更新版本号就换 Local Storage 键（<code>xinghai.content.vNN</code>），旧键被新版忽略；用户两次编辑在 v28 / v29 键上，<b>存档并没有丢</b>，只是不再被读取。v0.31 把这两份编辑合并进默认内容（v28 改帝国单位 / 描述，v29 改 Apex / 步枪 / 技能；冲突取 v29）。旧 v30 键仍留在本机（被忽略、未删除）。</li>' +
      '<li><b>改名（找回）</b>：' + UI.esc(u31fg.name || '大气猎手') + '（原空天战机，concord_fighter）；' + UI.esc(u31sf.name || '空天战机') + '（原太空战机，concord_spacefighter）；' + UI.esc(u31bw.name || '铁壁突击兵') + '（原铁壁守卫）；' + UI.esc(u31mg.name || '合成人灵能者') + '（原星术士）；天使之羽武器「' + UI.esc(wN31('apex_vanguard', 0) || '斩舰刀斩击') + '」（原近战攻击）、「' + UI.esc(wN31('apex_vanguard', 2) || '便携炮击') + '」（原追星飞刃）；统领武器「' + UI.esc(wN31('apex_commander', 0) || '裁决') + '」（原高萌裁决）；技能「' + UI.esc((c.abilities.apex_blink || {}).name || '快速跃迁') + '」（原星跃，range ' + ((c.abilities.apex_blink || {}).range != null ? c.abilities.apex_blink.range : 25) + '）、「' + UI.esc((c.abilities.apex_sunder || {}).name || '灵能打击') + '」（原裂穹震）。</li>' +
      '<li><b>数值 / 占格（找回）</b>：天使之羽 HP <b>' + (u31ang.hp != null ? u31ang.hp : 20) + '</b>（原 15）、便携炮击压制 <b>' + ((u31ang.weapons || [])[2] && (u31ang.weapons || [])[2].suppression != null ? (u31ang.weapons || [])[2].suppression : 1) + '</b>、一次性导弹巢伤害 <b>' + ((u31ang.weapons || [])[3] && (u31ang.weapons || [])[3].damage != null ? (u31ang.weapons || [])[3].damage : 20) + '</b>（原 18）、技能顺序（过载机动在 blink 前）；铁壁突击兵 HP <b>' + (u31bw.hp != null ? u31bw.hp : 14) + '</b> / 盾 <b>' + (u31bw.shield != null ? u31bw.shield : 15) + '</b>；合成人灵能者 HP <b>' + (u31mg.hp != null ? u31mg.hp : 12) + '</b> / 盾 <b>' + (u31mg.shield != null ? u31mg.shield : 10) + '</b> / 回盾 <b>' + (u31mg.shieldRegen != null ? u31mg.shieldRegen : 10) + '</b> / 移 <b>' + (u31mg.move != null ? u31mg.move : 5) + '</b>，3 武器（' + (u31mg.weapons || []).map(function (w) { return UI.esc(w.name || ''); }).join(' / ') + '；星火术溅射 12 / 半径 2、灵能冲击 5/100/压制 4/射程 4、自卫手枪 4/65/射程 10）；' + UI.esc(u31fg.name || '大气猎手') + ' / ' + UI.esc(u31sf.name || '空天战机') + ' 均 <b>size 1 / 单格 footprint</b>（' + UI.esc(u31fg.name || '大气猎手') + ' 两种队形各 1 格；' + UI.esc(u31sf.name || '空天战机') + ' 只留 1 种）；重武器班第 2 队形「队形 3」为 [[0,0],[1,-1]]；主战坦克只留 1 个「密集」7 格队形；机甲 格斗刃命中 70；无人机 微型导弹命中 70 / 溅射 2；机动步兵班 枪挂榴弹伤害 6。</li>' +
      '<li><b>20 条单位描述</b>：用户 v28 的 17 条 + v29 的 3 条，逐字保留（含用户原文的措辞 / 笔误，如“可靠的的”“高度度”，不代改）。</li>' +
      '<li><b>没改什么</b>：其他单位 / 技能 / 想定 / 地形；用户描述里的版本注记按用户版本；v0.29 / v0.30 规则与帮助照旧。其他单位描述 / 想定 / 历史版本说明里仍可能保留旧称；本帮助当前条目已尽量按新名显示，历史说明保留旧名以便对照。</li>' +
      '<li><b>旧存档</b>：旧 v28/v29 编辑已合并进 v0.31 默认；旧 v30 键仍保留但被忽略（不删除）；无需手动恢复。想继续自定义请在编辑器改后自动保存到 <code>xinghai.content.v31</code>。存档 key 升为 <code>xinghai.content.v31</code>（key v31），旧 v30 及更早存档忽略。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.31 找回速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值（找回后）</th><th>原值 / 说明</th></tr></thead><tbody>' +
      '<tr><td><b>' + UI.esc(u31fg.name || '大气猎手') + '</b>（原空天战机）</td><td>size ' + (u31fg.size != null ? u31fg.size : 1) + '，移 ' + (u31fg.move != null ? u31fg.move : 18) + '，闪 ' + (u31fg.evasion != null ? u31fg.evasion : 30) + '%</td><td>concord_fighter；原 size 3 / 3 格</td></tr>' +
      '<tr><td><b>' + UI.esc(u31sf.name || '空天战机') + '</b>（原太空战机）</td><td>size ' + (u31sf.size != null ? u31sf.size : 1) + '，移 ' + (u31sf.move != null ? u31sf.move : 20) + '，闪 ' + (u31sf.evasion != null ? u31sf.evasion : 60) + '%</td><td>concord_spacefighter；原 size 4 / 4 格，现只留 1 种队形</td></tr>' +
      '<tr><td><b>' + UI.esc(u31ang.name || '天使之羽') + '</b></td><td>HP ' + (u31ang.hp != null ? u31ang.hp : 20) + ' / 盾 ' + (u31ang.shield != null ? u31ang.shield : 35) + '；武器 ' + (u31ang.weapons || []).map(function (w) { return UI.esc(w.name || ''); }).join(' / ') + '</td><td>原 HP 15；原「近战攻击 / 追星飞刃」；一次性导弹巢 18→' + ((u31ang.weapons || [])[3] && (u31ang.weapons || [])[3].damage != null ? (u31ang.weapons || [])[3].damage : 20) + '</td></tr>' +
      '<tr><td><b>' + UI.esc(u31bw.name || '铁壁突击兵') + '</b>（原铁壁守卫）</td><td>HP 14 / 盾 15 / 甲 ' + (u31bw.armor != null ? u31bw.armor : 2) + ' / 闪 ' + (u31bw.evasion != null ? u31bw.evasion : 30) + '%</td><td>原 18 / 10 / 2 / 30%（v0.31 当时值；v0.41 已加强为 18/20）</td></tr>' +
      '<tr><td><b>' + UI.esc(u31mg.name || '合成人灵能者') + '</b>（原星术士）</td><td>HP 12 / 盾 10 / 回盾 ' + (u31mg.shieldRegen != null ? u31mg.shieldRegen : 10) + ' / 移 ' + (u31mg.move != null ? u31mg.move : 5) + '；' + (u31mg.weapons || []).length + ' 武器</td><td>原 14 / 12 / ? / 4，1 武器（星火术）；现 3 武器：星火术 / 灵能冲击 / 自卫手枪（v0.31 当时值；v0.41 已加强为 14/16）</td></tr>' +
      '<tr><td><b>改名武器 / 技能</b></td><td>斩舰刀斩击 / 便携炮击 / 裁决 / 快速跃迁（range ' + ((c.abilities.apex_blink || {}).range != null ? c.abilities.apex_blink.range : 25) + '）/ 灵能打击</td><td>原 近战攻击 / 追星飞刃 / 高萌裁决 / 星跃 / 裂穹震</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：单位卡 / 武器卡 / 技能列表名称多由当前内容动态读取（已随新名显示）；本帮助当前条目按新名更新，历史版本说明保留旧称对照；v0.31 不改规则与引擎，仅内容找回。</p>'
    );

    sec('v32', 'target', '四十七、v0.32（历史）：普通范围伤害 + 重叠每多一格 +' + splPct32 + '% · 突击机器人=步兵 · 借过一下',
      '<p class="help-callout"><b>v0.38 已更新</b>：突击机器人 cap5 的“非范围直击单次原始总伤上限 5（多段合计）”是 v0.32–v0.37 当时规则；v0.38 起改为<b>逐发上限</b>（每发单独 min(伤害,cap)，多枪总伤可超 cap、可灭队；单发高伤仍 cap）；范围伤害不吃 cap 保持有效。现状见「五十三、v0.38」。</p>' +
      '<p><b>v0.32</b> 机制轮（先小战场 / 定向验证，不做平衡结论）；数值从当前内容读取：</p>' +
      '<ul>' +
      '<li><b>普通攻击的范围伤害（实装）</b>：任何 <code>splash &gt; 0</code> 的武器命中后，在<b>目标锚点格</b>产生半径 <code>splashRadius</code>（默认 1）的范围伤害，基础 <code>splash</code>；范围内<b>所有单位</b>都吃：主目标本人（直击后还活着就再吃一份范围）、友军、敌军、<b>射手自己</b>（若在范围内）。范围伤害<b>不吃步兵 cap</b>（例外，可击杀步兵 / 机器人）、<b>不加压制</b>；只有命中才触发（未命中不触发；刀劈导弹是命中但直击 0，范围照旧）。<b>主目标</b>先吃直击（多段 / 步兵 cap / 火力因子 / 圣裁 / 激光抗性等原规则不变），再吃范围伤害；<code>result.damage / shieldDamage / hpDamage / killed</code> 为两者合计，<code>result.direct</code> 另存直击。<b>空中限制（v0.29）</b>：目标在 air / space 或转场警戒命中（<code>airHit</code>）时，<b>目标以外的地面单位不吃</b>范围伤害；打地面目标则范围内全吃。</li>' +
      '<li><b>重叠加成（每多一格 +' + splPct32 + '%，不设上限）</b>：范围伤害的目标是“范围本身”——与范围<b>重叠（≥1 格）</b>的单位保底吃基础 <code>splash</code>；<code>overlaps</code> = 该单位在半径内的格子数；<code>倍率 = 1 + ' + splBonus32 + ' × max(0, overlaps − 1)</code>；伤害 <code>max(1, round(splash × 倍率))</code>。单格 1 格 → ×1；2 格 → ×1.25；3 格 → ×1.5；7 格 → ×2.5（例：范围 5 → 5 / 6 / 8 / 13；星火术 12 → 12 / 15 / 18 / 30）；1/2/3/7 格倍率：' + splOvTxt32 + '。<b>只作用于范围伤害；直击伤害不放大</b>；多格主目标也按它在范围内的格数吃重叠加成；<code>result.splashTargets</code> 每项含 overlap / extraOverlap / bonus / damage / isTarget 等；规则 <code>rules.splashOverlapBonus=' + splBonus32 + '</code>。</li>' +
      '<li><b>突击机器人 = 步兵（v0.32）</b>：<code>apex_robot</code> 加 <code>infantry:true</code>、<code>infantryDamageCap:5</code>（保留 <code>robot:true</code>）；<b>非范围直击</b>单次原始总伤上限 <b>5</b>（多段合计；甲1 → 每次最多 4）；受伤后火力因子 <code>0.5 + 0.5 × HP / maxHP</code> 下降；同格 / 钻入等按步兵规则；<b>范围伤害不吃 cap、仍可一次击杀</b>；不产舰骸；用于交叉火力 / 压制 / 堵路。UI 机器人 trait 已去掉「不吃步兵 cap / 火力」，改显示「机器人 · 步兵」。</li>' +
      '<li><b>天使之羽新近战「' + UI.esc(passW32.name || '借过一下') + '」</b>：伤害 <b>' + (passW32.damage != null ? passW32.damage : 6) + '</b> / <b>' + (passW32.apCost != null ? passW32.apCost : 1) + ' AP</b> / <b>必中</b> / <b>无压制</b> / 无限 / 不对舰无视盾；<code>melee:true</code> + <code>apCost:' + (passW32.apCost != null ? passW32.apCost : 1) + '</code> → 吃移动后近战折扣：<b>移动后下一次近战 −' + meleeDisc27 + '（1→0 AP）</b>、原地 ' + (passW32.apCost != null ? passW32.apCost : 1) + ' AP，与斩舰刀斩击共用同一个 <code>nextMeleeDiscount</code>（只作用于下一次行动；其他行动消耗；再移动刷新；每次移动仍 1 AP，所以「移动 + 借过一下」可 1 AP 完成）；<code>unlimited</code> 有 AP 可重复用；不加压制、不无视护盾；目标域与斩舰刀相同（ground / air / space），但<b>v0.33 起近战只打同层</b>——地面天使打不到空中/太空目标、同层照旧（见「四十八、v0.33」）。</li>' +
      '<li><b>借过一下 · 穿过目标（<code>passThrough:true</code>）</b>：攻击结算后，方向 d = 天使锚点→目标锚点，从目标锚点沿 d 逐格前进（跳过目标所占格），取<b>第一个合法落点</b>（界内、地形可入、无同层其他单位）作为目标对侧落点；最多找 6 格；<b>找不到 → 只攻击、不穿过</b>（仍可正常使用）。落点成功：直接改 <code>unit.x / y</code>（<b>不耗 AP、不触发警戒、不额外算移动、不改 <code>moved</code>、不改朝向</b>）；<code>result.passThrough = {moved:true, x, y, from, dir, steps}</code> + 日志「借过一下：穿过…到 (x,y)」；目标被击毁仍按原位置照常穿过；同格自伤不穿；<b>无合法落点 / 未穿过也不触发警戒</b>（本轮口径）。穿过后位置 = 目标对侧第一个合法格（地图上你会出现在目标另一侧）。</li>' +
      '<li><b>与旧规则的关系</b>：v0.31 找回的用户自定义（改名 / 数值 / 20 条描述含笔误）、v0.29 防空规则、v0.30 压制规则全部保留；v0.32 只加：普通范围伤害 + 重叠每多一格 +' + splPct32 + '%（<code>rules.splashOverlapBonus</code>）、机器人步兵、借过一下。存档 key 升为 <code>xinghai.content.v32</code>（key v32），旧 v31 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.32 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>rules.splashOverlapBonus</b></td><td class="num">' + splBonus32 + '</td><td>每多重叠一格 +' + splPct32 + '%；与范围重叠 ≥1 格保底基础伤害；不设上限；只放大范围伤害</td></tr>' +
      '<tr><td><b>重叠倍率</b></td><td class="num">' + splOvTxt32 + '</td><td>1 / 2 / 3 / 7 格；伤害 = max(1, round(splash × 倍率))；范围 5 → 5 / 6 / 8 / 13；星火术 12 → 12 / 15 / 18 / 30</td></tr>' +
      '<tr><td><b>主目标</b></td><td>直击 + 范围</td><td>先结算直击（不放大），再吃一份范围伤害；范围伤害不吃步兵 cap、不加压制；未命中不触发</td></tr>' +
      '<tr><td><b>突击机器人</b></td><td>infantry:true / cap 5</td><td>步兵：非范围直击单次原始上限 5（v0.32–v0.37 历史；v0.38 起逐发）、受伤火力因子、范围可杀；robot:true 保留</td></tr>' +
      '<tr><td><b>' + UI.esc(passW32.name || '借过一下') + '</b></td><td class="num">' + (passW32.damage != null ? passW32.damage : 6) + ' 伤 / ' + (passW32.apCost != null ? passW32.apCost : 1) + ' AP</td><td>必中 / 无压制 / 无限；移动后下一次近战 −1（1→0 AP）；攻击后穿过目标到对侧第一个合法落点；无合法落点只攻击不穿过；不触发警戒</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：武器卡显示「范围 N · 重叠 +' + splPct32 + '%/格」chip + 说明（范围内所有单位含主目标/友军/射手自己；重叠 1/2/3/7 格倍率与伤害示例；直击不放大；主目标直击+范围；范围伤害不吃步兵 cap/不加压制；空中限制）；「借过一下」显示「穿过目标」chip + 说明（AP/移动后 0 AP/穿过对侧第一个合法落点/无落点只攻击/不触发警戒）；单位卡显示「机器人 · 步兵」chip 与步兵 trait、天使卡显示「借过一下 · 穿过目标」chip + trait。</p>'
    );

    sec('v33', 'sword', '四十八、v0.33：近战只打同层 · 编辑器可改武器枪数（shots）',
      '<p><b>v0.33</b> 两项改动：<b>① 所有近战攻击只能打攻击者同一层</b>（规则）；<b>② 编辑器可编辑武器「枪数 / 段数」（shots）</b>（编辑器能力）。<b>规则数值不变</b>（v0.32 的范围伤害/重叠/机器人步兵/借过一下、v0.31 用户自定义、v0.29/v0.30 规则全部保留）。</p>' +
      '<ul>' +
      '<li><b>近战定义（沿用引擎）</b>：<code>weapon.melee === true</code> <b>或</b> <code>range ≤ 1</code>。当前共 <b>' + meleeW33.length + ' 件</b>：' + meleeNames33 + '（突击机甲 格斗刃 / 拟造圣骑 圣盾重锤 / 天使 斩舰刀斩击、借过一下 / 铁壁突击兵 重盾冲撞 / v0.38：铁壁突击兵、合成人灵能者、高萌工程师 各 + 通用近身格斗）。</li>' +
      '<li><b>同层规则</b>：近战武器只能攻击 <code>target.domain === attacker.domain</code> 的目标——<b>地面近战打不到空中 / 太空</b>；空中 / 太空近战也打不到地面 / 另一层；<b>地面→地面、空中→空中、太空→太空</b> 同层照旧。例：地面 Angel 的「' + UI.esc(angMeleeW27.name || '斩舰刀斩击') + '」/「' + UI.esc(passW32.name || '借过一下') + '」打不到空中拦截者 / 空中天使；地面圣骑「圣盾重锤」打不到空中 Angel；空中 Angel 可用近战打空中目标；太空天使近战打太空目标照旧。近战武器的 <code>targets</code> 字段保留（仍写 ground/air/space），<b>不靠改 targets 实现</b>；<code>angelBane</code> 仍只对 Angel 生效。</li>' +
      '<li><b>远程不变</b>：<code>range &gt; 1</code> 且非 <code>melee</code> 的远程武器仍可跨层——高射炮 / 防空导弹 / 对空导弹 / 星火术 / 远程炮等照旧可打不同层（受各自 targets / maxAltitude / 领域规则限制）。</li>' +
      '<li><b>界面</b>：单位卡 / 武器卡 / 帮助的「近战」处补「只打同层」；武器卡说明「近战只打同层（v0.33）：地面近战打不到空中/太空；同层照旧；远程跨层不变」；天使「借过一下」说明同步（仍为近战 → 只打同层，穿过后落点规则不变）。</li>' +
      '<li><b>编辑器「枪数 / 段数（shots）」</b>：武器编辑栏新增数字输入（标签「枪数 / 段数（多段武器）」）；读取 <code>weapon.shots</code>（缺省显示 <b>1</b> = 单发）；保存写回整数 <code>shots</code>（≥1；建议 1~20，填更大按整数接受）；<b>所有武器</b>可见可改（含已有速射：脉冲步枪 10、机器人群 5、高射机枪 2、速射高炮 3、近防炮 6）；其他武器字段不受影响；自动保存同旧（260ms 写入 localStorage，重开编辑器 / 新对局即读到新枪数）。<b>非法输入</b>：空 / 非数字不写入并提示（保持原值）；0 / 负数钳制为 1；小数向下取整；失焦 / change 回显合法值。输入旁说明「多段武器每段伤害 = 面板伤害；枪数=1 为单发；导弹 / 激光 / 天使歼击炮不拆段」。</li>' +
      '<li><b>与旧规则的关系</b>：v0.32 及更早规则/数值不变；v0.33 只加近战同层限制与编辑器 shots 能力（内容数值不改，用户想改枪数自己去编辑器改）；存档 key 升为 <code>xinghai.content.v33</code>（key v33），旧 v32 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.33 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>近战武器</b></td><td class="num">' + meleeW33.length + ' 件</td><td>' + meleeNames33 + '</td></tr>' +
      '<tr><td><b>近战可打层</b></td><td class="num">仅同层</td><td>地面→地面 / 空中→空中 / 太空→太空；跨层不可（target.domain ≠ attacker.domain）</td></tr>' +
      '<tr><td><b>远程跨层</b></td><td class="num">不变</td><td>range&gt;1 且非 melee：高射炮 / 防空导弹 / 星火术等照旧受 targets / maxAltitude 限制</td></tr>' +
      '<tr><td><b>编辑器 shots</b></td><td class="num">整数 ≥1</td><td>缺省 1 = 单发；多段武器每段伤害 = 面板伤害；非法输入提示 / 钳制（空不写入；0/负→1；小数向下取整）；所有武器可见可改</td></tr>' +
      '<tr><td><b>已有速射武器</b></td><td class="num">10 / 5 / 2 / 3 / 6</td><td>脉冲步枪 10、机器人群 5、高射机枪 2、速射高炮 3、近防炮 6；编辑器显示当前值、可改</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：武器卡「近战 · 只打同层 / 只打同层」chip + 说明；天使卡「借过一下」trait 补只打同层；编辑器武器栏新增枪数 / 段数输入 + 即时提示（当前枪数 / 每段伤害 / 输入被钳制 / 非法未写入）；应用后在顶栏「内容版本 / 已保存到本机」与帮助内容版本可见。</p>'
    );

    sec('v34', 'target', '四十九、v0.34（历史）：找回编辑器改动 · 高萌工程师 · 废物利用 → 自动炮塔',
      '<p class="help-callout"><b>v0.35 已更新</b>：废物利用改为「从舰骸回收零件：+1 充能、不清除舰骸」；炮塔改由「布置自动炮塔」放置（消耗 1 充能；可放 1 格内任意空格，含舰骸）；自动炮塔 HP 20、在舰骸格吃掩体（cover 2）。下面 v0.34 的“废物利用清舰骸 → 造塔”“炮塔 HP 12”“工程师只带 2 技能”均为历史说明，<b>现状以「五十、v0.35」为准</b>。</p>' +
      '<p><b>v0.34（历史）</b>：找回用户 v31 / v32 / v33 三次浏览器编辑器里的改动（队形 / 尺寸 / 描述 / 数值，后者覆盖前者），并按用户要求把高萌统领改为<b>高萌工程师</b>（只带自卫手枪 + 废物利用），新增<b>废物利用</b>与<b>自动炮塔</b>。<b>规则数值</b>（近战只打同层、范围伤害与重叠、借过一下、机器人步兵等）<b>全部保留</b>。</p>' +
      '<ul>' +
      '<li><b>找回的用户编辑器改动</b>：v31 的队形 / 尺寸（步枪班队形；自行火炮 size 4；防空车 size 4；铁壁突击兵 size 1；拦截者 size 1；天使歼击炮车 size 5；航空母舰队形；轨道防御设施描述）；v32 的工程师与描述 / 机器人 size 3（队形「竖列」[[0,0],[1,-1],[1,-2]] 与「横列」[[0,0],[1,0],[-1,0]]；v32 覆盖 v31 的机器人队形）；v33 的工程师改名。用户 20 条描述与既有找回项保留；当前：突击机器人 ' + (u31.apex_robot ? u31.apex_robot.size : 3) + ' 格、铁壁突击兵 ' + (u31.apex_bulwark ? u31.apex_bulwark.size : 1) + ' 格、拦截者 ' + (u31.apex_interceptor ? u31.apex_interceptor.size : 1) + ' 格、自行火炮 ' + (u31.concord_artillery ? u31.concord_artillery.size : 4) + ' 格、防空车 ' + (u31.concord_aa ? u31.concord_aa.size : 4) + ' 格、天使歼击炮车 ' + (u31.concord_angel_hunter_ground ? u31.concord_angel_hunter_ground.size : 5) + ' 格。</li>' +
      '<li><b>' + UI.esc(eng34.name || '高萌工程师') + '（原高萌统领，id 仍 apex_commander）</b>：<b>HP ' + 12 + ' / 盾 ' + 5 + ' / 回盾 ' + (eng34.shieldRegen != null ? eng34.shieldRegen : 5) + ' / 移 ' + (eng34.move != null ? eng34.move : 8) + ' / 甲 ' + (eng34.armor != null ? eng34.armor : 2) + ' / 闪 ' + (eng34.evasion != null ? eng34.evasion : 34) + ' / AP ' + (eng34.ap != null ? eng34.ap : 3) + '</b>；<code>infiltrator:true</code> 保留；<b>武器只留「' + UI.esc(engW34.name || '自卫手枪') + '」</b>（' + (engW34.damage != null ? engW34.damage : 4) + ' 伤 / ' + (engW34.accuracy != null ? engW34.accuracy : 65) + '% / 射程 ' + (engW34.range != null ? engW34.range : 10) + ' / 仅地面 / AP ' + (engW34.apCost != null ? engW34.apCost : 1) + ' / 压制 ' + (engW34.suppression || 0) + '）；<b>技能只留「' + UI.esc(sal34.name || '废物利用') + '」</b>；<b>去掉</b> 工程师的 裁决 / 裂空光束 / 散射烟雾（散射烟雾定义保留，天使之羽 / 铁壁突击兵 / 合成人灵能者仍拥有，只是工程师不再拥有）；用户 v32 完整版描述（“收破烂”那版）原样保留。</li>' +
      '<li><b>废物利用（<code>' + UI.esc(sal34.name || '废物利用') + '</code>，<code>apex_salvage</code>）</b>：<b>' + (2) + ' AP / ' + 0 + ' CP / 无冷却 / 射程 ' + (1) + '</b>；<code>effect:salvageTurret</code>、<code>target:hex</code>、<code>groundOnly:true</code>、<code>targetTerrain:wreck</code>。目标：<b>当前地面战场内距离工程师 ≤' + (1) + ' 的一格舰骸地形（wreck）</b>，且该格未被同层单位占用、能放下自动炮塔；<b>消耗该格舰骸</b>（地形恢复平原）→ <b>原地生成自动炮塔</b>（Apex 方；<code>result</code> 含 turretUid / turretName / x / y）。无冷却、无每单位次数限制；每个舰骸格只能用一次；可在多个舰骸格重复施放（受 AP 限制）；没有合法舰骸 / AP 不足 / 非地面战场 → 按钮禁用并显示原因；<code>getAbilityTargets</code> 只返回合法舰骸格。</li>' +
      '<li><b>自动炮塔（<code>' + UI.esc(turret34.name || '自动炮塔') + '</code>，<code>apex_salvage_turret</code>）</b>：Apex 地面单位，<b>HP ' + (12) + ' / 甲 ' + (turret34.armor != null ? turret34.armor : 2) + ' / 无盾 / 闪 0 / 不移动 / AP 0 / 占 1 格</b>；<code>structure:true</code>、<code>autoTurret:true</code>、<code>wreckOnDeath:false</code>（被毁<b>不产舰骸</b>）；<b>不主动行动</b>（不在可操作单位列表；玩家不能让它移动 / 攻击；AI 行动队列也不含它）；可被攻击 / 摧毁。武器「' + UI.esc(turW34.name || '近防炮') + '」：<b>射程 ' + 8 + '、枪数 ' + (Number(turW34.shots) || 5) + '、每发 ' + 10 + ' 伤、命中 ' + 65 + '%、360°、可打地面 / 空中 / 太空、高度 ≤' + (turW34.maxAltitude != null ? turW34.maxAltitude : 3) + '、压制 ' + (turW34.suppression != null ? turW34.suppression : 2) + '、CIWS、AP0</b>。</li>' +
      '<li><b>自动开火</b>：每<b>回合开始</b>（第一个阶段之前、在轨道防御设施之后）每座存活炮塔自动开火 <b>1 次</b>（不耗 AP / 不耗弹）：在同一战场内选<b>射程内最近的敌人</b>（同距取总耐久低、再 uid 小；按 <code>_weaponCanHit</code>：射程 8 / 高度 / 视线 / 领域等），用近防炮攻击（5 段 × 每段 10 伤、每段 65%、压制 2、CIWS）；日志前缀<b>【自动炮塔】</b>；击毁照常结算 VP / 清层；打完 checkVictory；若已分胜负停止；炮塔被毁后不再射击。首回合开始即开火。</li>' +
      '<li><b>与旧规则的关系</b>：v0.33 的<b>近战只打同层</b>与<b>编辑器枪数（shots）</b>、v0.32 的<b>普通范围伤害 / 重叠每多一格 +25% / 机器人步兵 / 借过一下</b>、v0.31 及更早找回项与规则全部保留；v0.34 只做：找回用户编辑器改动、工程师重做、新增废物利用与自动炮塔（近战只打同层规则不变；裁决随工程师移除后当时为 <b>5 件</b>近战；其余单位 / 武器未动；v0.38 又加 3 把通用近身格斗，当前 8 件）。存档 key 升为 <code>xinghai.content.v34</code>（key v34），旧 v33 及更早存档忽略（不删除）。</li>' +
      '<li><b>帮助历史节说明</b>：v0.10 / v0.12 / v0.14 等历史节里的「高萌统领 / 裁决 / 裂空光束 / 16·盾14·移5」是当时版本（裁决已随 v0.34 工程师改配删除；散射烟雾天使 / 铁壁 / 灵能者仍拥有）；v0.34 现状以本节为准（高萌工程师 12 / 5 / 8；只带自卫手枪 + 废物利用）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.34 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>' + UI.esc(eng34.name || '高萌工程师') + '</b></td><td>HP 12 / 盾 5 / 移 ' + (eng34.move != null ? eng34.move : 8) + ' / AP ' + (eng34.ap != null ? eng34.ap : 3) + '</td><td>回盾 ' + (eng34.shieldRegen != null ? eng34.shieldRegen : 5) + ' / 甲 ' + (eng34.armor != null ? eng34.armor : 2) + ' / 闪 ' + (eng34.evasion != null ? eng34.evasion : 34) + '；武器：' + UI.esc(engW34.name || '自卫手枪') + '；技能：' + (eng34.abilities || []).map(function (a) { var ad = (c.abilities || {})[a] || {}; return UI.esc(ad.name || a); }).join(' / ') + '（v0.34 当时值；v0.41 已加强为 14/8）</td></tr>' +
      '<tr><td><b>' + UI.esc(sal34.name || '废物利用') + '</b></td><td class="num">' + (2) + ' AP / ' + 0 + ' CP / 射程 ' + (1) + '</td><td>目标：1 格内舰骸格（wreck；未被占用、可放炮塔）；消耗舰骸 → 原地生成自动炮塔；无冷却 / 每格一次 / 可重复（受 AP 限制）</td></tr>' +
      '<tr><td><b>' + UI.esc(turret34.name || '自动炮塔') + '</b></td><td class="num">HP ' + (12) + ' / 甲 ' + (turret34.armor != null ? turret34.armor : 2) + ' / 无盾</td><td>不动 / AP0 / 结构 / 不主动行动；每回合开始自动开火一次打射程 8 内最近敌人；被毁不产舰骸</td></tr>' +
      '<tr><td><b>自动炮塔武器</b></td><td class="num">' + UI.esc(turW34.name || '近防炮') + ' ' + 8 + ' / ' + (Number(turW34.shots) || 5) + '×' + 10 + '</td><td>命中 ' + 65 + '%、360°、地/空/太空、高度 ≤' + (turW34.maxAltitude != null ? turW34.maxAltitude : 3) + '、压制 ' + (turW34.suppression != null ? turW34.suppression : 2) + '、CIWS；不耗 AP / 弹药</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：工程师卡显示新高萌工程师 / 12·盾5·移8 / 自卫手枪 / 废物利用（无裁决 / 裂空光束 / 散射烟雾 chip 或 trait）；废物利用按钮「选择舰骸格」，进入选格模式后仅 1 格内合法舰骸格高亮可点，卡内说明与原因（无舰骸 / AP 不足 / 非地面）；自动炮塔卡显示「自动炮塔 · 每回合自动开火」chip + 说明（结构 / 不动 / AP0 / 5×10 / 65% / 360° / 地空太 / 压制 2 / 被毁不产舰骸 / 每回合开始自动开火一次）；自动开火日志前缀【自动炮塔】；编辑器仍可改工程师 / 炮塔 / 枪数（shots）。</p>'
    );

    sec('v35', 'zap', '五十、v0.35（历史）：工程师充能 · 布置自动炮塔 · 废物利用充能 · 开足马力 · 炮塔 HP20/掩体',
      '<p class="help-callout"><b>v0.36 已更新</b>：v0.35 的工程师充能 / 三技能 / 炮塔 HP20 与舰骸掩体<b>仍然有效</b>，本节保留为历史记录；v0.36 只改航母 / 轨道轰炸 / 轨道激光 / 护卫舰，并新增「天谴者」。航母、轨道与天谴者现状以「五十一、v0.36」为准。</p>' +
      '<p><b>v0.35</b> 工程师重做（初始取值，后续按强度测试可调）：<b>充能</b> 1 / 上限 3；三技能「布置自动炮塔」「废物利用（充能）」「开足马力」；自动炮塔 <b>HP 20</b>、在舰骸格吃掩体（cover 2）。<b>不改其它单位 / 旧规则</b>（近战 5 件只打同层、范围伤害与重叠、借过一下、机器人步兵、用户自定义与描述、编辑器 shots 全部保留）。</p>' +
      '<ul>' +
      '<li><b>工程师充能（charge）</b>：<code>initialCharges=' + 1 + '</code>、<code>maxCharges=3</code>；单位状态 <code>charge</code> 初始 = initialCharges、<code>chargeMax</code> = maxCharges（当前 1 / 3）；不继承到其它单位；没有充能不能用需要充能的技能；UI 单位卡显示「充能 N / M」chip + trait。</li>' +
      '<li><b>布置自动炮塔（<code>' + UI.esc(dep35.name || '布置自动炮塔') + '</code>，<code>apex_deploy_turret</code>，<code>effect:deployTurret</code>）</b>：<b>' + (dep35.apCost != null ? dep35.apCost : 1) + ' AP / ' + (dep35.cpCost != null ? dep35.cpCost : 0) + ' CP / 无冷却 / 射程 ' + 1 + ' / 消耗 ' + (dep35.chargeCost != null ? dep35.chargeCost : 1) + ' 充能</b>；目标：当前地面战场内距离 ≤' + 1 + ' 的<b>空格</b>（未被同层单位占用、地形可入；<b>可以是舰骸格</b>；不能放自己脚下 / 已有单位格）；点击高亮空格 → 消耗 1 充能 → 在该格生成 <b>自动炮塔</b>（Apex）；<b>不改地形</b>（舰骸保留；炮塔在舰骸格自动获得舰骸掩体 cover 2，命中 −16；普通地形无掩体；其它地形按自身 cover）；炮塔初始 <code>done=true / ap=0</code>，不主动行动；每回合开始自动开火照旧；无充能 / 无空格 / 非地面战场 → 不可用并显示原因；<code>getAbilityTargets</code> 只列可布置空格。</li>' +
      '<li><b>废物利用（<code>' + UI.esc(sal35.name || '废物利用') + '</code>，<code>apex_salvage</code>，<code>effect:salvageCharge</code>）</b>：<b>' + (sal35.apCost != null ? sal35.apCost : 1) + ' AP / ' + (sal35.cpCost || 0) + ' CP / 无冷却 / 射程 ' + 1 + '</b>；目标：当前地面战场内距离 ≤' + 1 + ' 的一格<b>舰骸地形（wreck）</b>；<b>即使该格有单位（含炮塔）也可回收</b>；点击高亮舰骸格 → <b>充能 +' + (sal35.chargeGain != null ? sal35.chargeGain : 1) + '</b>（封顶 ' + (eng34.maxCharges != null ? eng34.maxCharges : 3) + '）；<b>不清除 / 不改变舰骸</b>（可反复回收，受 AP / 充能上限限制）；<b>不再直接生成炮塔</b>（炮塔由「布置自动炮塔」放置）；已满 ' + (eng34.maxCharges != null ? eng34.maxCharges : 3) + '（“充能已满”）/ 1 格内没有舰骸 / AP 不足 / 非地面战场 → 不可用并显示原因；<code>getAbilityTargets</code> 只列舰骸格。旧 v0.34「消耗舰骸→自动炮塔」流程已废弃（仅历史说明）。</li>' +
      '<li><b>开足马力（<code>' + UI.esc(thr35.name || '开足马力') + '</code>，<code>apex_full_throttle</code>，<code>effect:moveBoost</code>）</b>：<b>' + (thr35.cpCost != null ? thr35.cpCost : 1) + ' CP / ' + (thr35.apCost != null ? thr35.apCost : 0) + ' AP / 冷却 ' + (thr35.cooldown != null ? thr35.cooldown : 1) + ' 轮 / 仅自身</b>；获得 <b>' + (thr35.moveAP != null ? thr35.moveAP : 2) + ' 点只能用于移动的额外 AP</b>（不能攻击 / 技能 / 转向；移动时优先扣额外 AP，用完才扣普通 AP；普通 AP=0 时仍可继续移动 / 仍可选）；<b>额外 AP 用完之前闪避 +' + (thr35.evasionBonus != null ? thr35.evasionBonus : 20) + '</b>（在过载 / 同格减益之后相加；工程师 34→54；立即生效，移动途中被警戒射击也吃加成）；额外 AP 用完 → 闪避加成结束；<b>激活结束时剩余额外 AP 与闪避加成清零（不跨回合）</b>；生效期间不能重复使用（避免叠加）；每轮冷却 −1（每轮一次）；<code>getMoveInfo / getReachable / AI 移动范围</code> 已把额外移动 AP 算入；命中预估 / 闪避显示含加成。</li>' +
      '<li><b>自动炮塔（<code>apex_salvage_turret</code>）</b>：<b>HP ' + 20 + '</b>（v0.35：12→20）/ 盾 0 / 甲 ' + (turret34.armor != null ? turret34.armor : 2) + ' / 闪 0 / 移 0 / AP 0 / 1 格 / 360°；<code>structure:true</code>、<code>autoTurret:true</code>、<code>wreckOnDeath:false</code>（被毁不产舰骸）；不主动行动 / 不在可操作列表 / AI 队列也不含它；每回合开始自动开火 1 次打同一战场射程 8 内最近敌人（近防炮 10×5、65%、360°、地/空/太空、压制 2、CIWS；不耗 AP / 弹）；<b>在舰骸格时吃该格掩体（舰骸 cover 2 → 命中 −16）</b>；普通地形无掩体；「布置」不清除 / 不改变地形；可被攻击 / 摧毁。</li>' +
      '<li><b>与旧规则的关系</b>：v0.34 的用户自定义 / 队形 / 尺寸 / 描述、v0.33 近战只打同层与编辑器 shots、v0.32 范围伤害 / 重叠 / 机器人步兵 / 借过一下、更早规则全部保留；v0.35 只改工程师（充能 + 三技能）与炮塔（HP 20 / 掩体 / 布置），其它单位数值不变。存档 key 升为 <code>xinghai.content.v35</code>（key v35），旧 v34 及更早存档忽略（不删除）。</li>' +
      '<li><b>帮助历史节说明</b>：v0.34 节的“废物利用清舰骸→自动炮塔 / 炮塔 HP 12 / 工程师只带 2 技能”是 v0.34 当时流程，v0.35 现状以本节为准。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.35 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>工程师充能</b></td><td class="num">' + 1 + ' / ' + (eng34.maxCharges != null ? eng34.maxCharges : 3) + '</td><td>初始 / 上限；布置消耗 1；废物利用 +1；不继承；满 3 不可回收；没有充能不能用充能技能</td></tr>' +
      '<tr><td><b>' + UI.esc(dep35.name || '布置自动炮塔') + '</b></td><td class="num">' + (dep35.apCost != null ? dep35.apCost : 1) + ' AP / ' + (dep35.cpCost || 0) + ' CP / 射程 ' + 1 + '</td><td>消耗 ' + (dep35.chargeCost != null ? dep35.chargeCost : 1) + ' 充能；1 格内空格（含舰骸）；不改地形；生成炮塔 HP ' + 20 + '</td></tr>' +
      '<tr><td><b>' + UI.esc(sal35.name || '废物利用') + '</b></td><td class="num">' + (sal35.apCost != null ? sal35.apCost : 1) + ' AP / ' + (sal35.cpCost || 0) + ' CP / 射程 ' + 1 + '</td><td>选 1 格内舰骸格（有单位也可）；充能 +' + (sal35.chargeGain != null ? sal35.chargeGain : 1) + '（上限 ' + (eng34.maxCharges != null ? eng34.maxCharges : 3) + '）；不清除舰骸；不再生成炮塔</td></tr>' +
      '<tr><td><b>' + UI.esc(thr35.name || '开足马力') + '</b></td><td class="num">' + (thr35.cpCost != null ? thr35.cpCost : 1) + ' CP / ' + (thr35.apCost != null ? thr35.apCost : 0) + ' AP / CD ' + (thr35.cooldown != null ? thr35.cooldown : 1) + '</td><td>+' + (thr35.moveAP != null ? thr35.moveAP : 2) + ' 移动专用 AP；期间闪避 +' + (thr35.evasionBonus != null ? thr35.evasionBonus : 20) + '；用完 / 激活结束清零；每轮一次</td></tr>' +
      '<tr><td><b>' + UI.esc(turret34.name || '自动炮塔') + '</b></td><td class="num">HP ' + 20 + ' / 甲 ' + (turret34.armor != null ? turret34.armor : 2) + ' / 无盾</td><td>舰骸格 cover 2（命中 −16）；不主动行动；每回合开始自动开火；被毁不产舰骸</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：工程师卡「充能 1 / 3」chip + 充能 trait，三技能卡（布置：消耗 1 充能 / 相邻空格可含舰骸 / 不改地形；废物利用：舰骸格 / 充能 +1 / 不清除舰骸；开足马力：额外移动 AP +2 / 闪避 +20 / 仅移动 / 冷却）；布置按钮「选择空格」、废物利用「选择舰骸格」，只高亮 WG.getAbilityTargets 返回的格；无充能 / 无空格 / 无舰骸 / 满充能 / CP 不足 / 冷却中 / 生效中 → 按钮禁用并显示引擎原因；开足马力生效时单位卡显示「额外移动 AP N · 闪避 +20」chip + trait，移动范围与闪避含加成；自动炮塔卡 HP 20 + 舰骸掩体说明；编辑器可改工程师 initialCharges / maxCharges / 三技能 / 炮塔 HP 20。</p>'
    );

    sec('v36', 'orbit', '五十一、v0.36（历史）：轨道轮：航母主动放飞 · 轨道轰炸 0CP/1AP·每回合2次 · 轨道激光 2AP/1CP·每回合1次 · 天谴者',
      '<p class="help-callout"><b>v0.37 已回调</b>：只有天谴者享受便宜轨道（专享 0CP/1AP/每回合2次轰炸 + 2AP/1CP/每回合1次激光）；巡洋舰/护卫舰回原版（2CP/1AP/冷却1、1AP/2CP/冷却1）；天谴者移动 6→4；天使之羽转场可落入警戒圈；击沉舰船专享 VP（巡洋舰3/航母2/天谴者1）。以下 v0.36‘全局 0CP/2次、2AP1CP/1次’为历史，现状见「五十二、v0.37」。</p>' +
      '<p><b>v0.36 轨道轮</b>：提高帝国轨道强度与对地支援——航母改为<b>主动</b>用 2 AP 放飞 1 架空天战机；轨道轰炸降为 <b>0 CP / 1 AP / 每回合 2 次</b>；轨道激光改为 <b>2 AP / 1 CP / 每回合 1 次</b>；护卫舰移除轨道轰炸（保留激光）；新增专业轨道轰炸舰<b>「天谴者」</b>（护卫舰面板、只有一门只能警戒的近防炮、带轨道轰炸 + 轨道激光）。<b>其它单位数值 / 旧规则 / 工程师 v0.35 全部保留</b>（近战 5 件只打同层、范围伤害与重叠、借过一下、机器人步兵、用户自定义与描述、编辑器 shots 等）。</p>' +
      '<ul>' +
      '<li><b>航母放飞空天战机（<code>' + UI.esc(launch36.name || '放飞空天战机') + '</code>，<code>concord_launch_fighter</code>，<code>effect:launchFighter</code>）</b>：航母 <code>hangar</code> 1→<b>' + (carrier36.hangar != null ? carrier36.hangar : 6) + '</b>（当前机库，初始 6）；新增主动技能 <b>' + (launch36.apCost != null ? launch36.apCost : 2) + ' AP / ' + (launch36.cpCost || 0) + ' CP / 无冷却 / 每回合限 ' + (launch36.usesPerRound != null ? launch36.usesPerRound : 1) + ' 次 / 仅自身</b>（<code>usesPerRound:' + (launch36.usesPerRound != null ? launch36.usesPerRound : 1) + '</code>）；消耗 <b>1 机库</b>，在航母周围 <b>1–2 格</b>合法空格生成 1 架 <code>concord_spacefighter</code>（沿用旧落点规则：先 1 格后 2 格）；新机本回合可行动（<code>ap=最大 AP / done=false / moved=false / weaponUsed 重置</code>）；日志仍为 <code>【航母释放】…放飞…（机库剩 N）</code>；航母 AP3 放飞后余 1 AP 可移动 1 次；<b>不再在轨道阶段自动放飞</b>（<code>_launchCarriers</code> 只保留航母维修）；机库 0 / 周围无空位 / 本轮已用 1 次 / AP 不足 → 不可用并显示原因；航母其它值（HP100/盾50/甲4/闪0/移3/AP3/轨道力2/CIWS/导弹/4×3）不变；维修 <code>carrierRepair</code> 循环保留。</li>' +
      '<li><b>轨道轰炸（<code>' + UI.esc(strike36Hist.name || '轨道轰炸') + '</code>，<code>concord_orbital_strike</code>，原「轨道齐射」改名，id 不变）</b>：<b>' + (strike36Hist.apCost != null ? strike36Hist.apCost : 1) + ' AP / ' + (strike36Hist.cpCost || 0) + ' CP / 无冷却 / 每回合 ' + (strike36Hist.usesPerRound != null ? strike36Hist.usesPerRound : 2) + ' 次</b>（<code>usesPerRound:' + (strike36Hist.usesPerRound != null ? strike36Hist.usesPerRound : 2) + '</code>）；半径 2、<code>affects:all</code>、只打地面、32/20/12 距离衰减、弹坑、<code>requiresOrbitalControl</code>、<code>targetArena:anyGround</code> 全部不变；命中天使仍 +1 CP（按 id 触发，原「轨道齐射嘉奖」现称「轨道轰炸嘉奖」）；每艘船每回合最多 2 次（同一回合两次各 1 AP / 0 CP；不同船各自计数；回合开始重置）；<b>拥有者：巡洋舰、天谴者</b>；<b>护卫舰已移除轨道轰炸（v0.36）</b>；Apex 缴获齐射不变（2 CP / 1 AP / 冷却 2）。</li>' +
      '<li><b>轨道激光（<code>' + UI.esc(laser36Hist.name || '轨道激光') + '</code>，<code>concord_orbital_laser</code>）</b>：<b>' + (laser36Hist.apCost != null ? laser36Hist.apCost : 2) + ' AP / ' + (laser36Hist.cpCost != null ? laser36Hist.cpCost : 1) + ' CP / 无冷却 / 每回合 ' + (laser36Hist.usesPerRound != null ? laser36Hist.usesPerRound : 1) + ' 次</b>（<code>usesPerRound:' + (laser36Hist.usesPerRound != null ? laser36Hist.usesPerRound : 1) + '</code>）；半径 1、12/4、持续 3 轮、<code>requiresOrbitalControl</code>、<code>targetArena:anyGround</code>、<code>affects:all</code>、只结算地面全部不变；每艘船每回合最多 1 次（2 AP 后通常用尽 AP；回合开始重置）；<b>拥有者：巡洋舰、护卫舰（保留）、天谴者</b>。</li>' +
      '<li><b>每回合次数（usesPerRound）</b>：与冷却 / 每单位一次不同——单位 <code>roundUses</code> 记录本轮各技能已用次数；每个<b>回合开始</b>（不是每阶段）重置；冷却仍可同时为 0；本轮已用完 / 行动点不足 / 指挥点不足 / 无制轨权 / 指挥节点损失 / 未拥有技能 → 按钮禁用并显示引擎原因；UI 技能卡显示「本轮剩余 X / Y 次」+「0 CP」；不同船各自计数。</li>' +
      '<li><b>护卫舰（<code>concord_frigate</code>）</b>：v0.36 移除 <code>concord_orbital_strike</code>，<b>只剩轨道激光</b>；面板 / 其它武器 / 数值不变；巡洋舰仍带轨道轰炸 + 轨道激光。</li>' +
      '<li><b>新舰「天谴者」（<code>' + UI.esc(harb36.name || '天谴者') + '</code>，<code>concord_harbinger</code>）</b>：Concord / space / ship；<b>面板=护卫舰</b>：HP ' + (harb36.hp != null ? harb36.hp : 70) + ' / 盾 ' + (harb36.shield != null ? harb36.shield : 40) + ' / 盾回 ' + (harb36.shieldRegen != null ? harb36.shieldRegen : 4) + ' / 甲 ' + (harb36.armor != null ? harb36.armor : 3) + ' / 闪 ' + (harb36.evasion != null ? harb36.evasion : 10) + ' / 移 ' + 6 + ' / AP ' + (harb36.ap != null ? harb36.ap : 2) + ' / ' + (harb36.size != null ? harb36.size : 4) + ' 格 / 轨道力 ' + (harb36.orbitPower != null ? harb36.orbitPower : 3) + ' / 压制抗性 ' + (harb36.suppressionResist != null ? harb36.suppressionResist : 2) + ' / 2 个护卫舰队形（密集 / 横列）/ <code>alwaysOverwatch:true</code> / <code>wreckOnDeath:true</code>；<b>武器只有一门近防炮</b>（' + UI.esc(harbW36.name || '近防炮') + '：r' + (harbW36.range != null ? harbW36.range : 3) + ' / ' + (Number(harbW36.shots) || 6) + ' 发 / ' + (harbW36.damage != null ? harbW36.damage : 10) + ' 伤 / ' + (harbW36.accuracy != null ? harbW36.accuracy : 65) + '% / 360° / 地·空·太空 / CIWS·对空 / 压制 ' + (harbW36.suppression != null ? harbW36.suppression : 2) + ' / 0 AP），带 <code>overwatchOnly:true</code>——<b>不能主动攻击</b>（攻击目标列表为空、合法武器排除、攻击 / 预览报「该武器只能警戒射击，不能主动开火」），<b>只能警戒射击</b>（普通警戒 / 永警戒 / 转场导弹自动拦截照常；<code>alwaysOverwatch</code> 让它每回合自动处于警戒）；不设主炮 / 导弹 / 副炮；<b>技能：轨道轰炸 + 轨道激光</b>；role「轨道轰炸 · 专业对地支援」、short「谴」；入编轨道 / 联动·轨道各 +1 艘 @(18,9)；单位总数 29→30、技能 19→20。</li>' +
      '<li><b>与旧规则的关系</b>：v0.35 工程师（充能 / 布置自动炮塔 / 废物利用充能 / 开足马力 / 炮塔 HP20 + 掩体）、v0.34 用户编辑器改动、v0.33 近战只打同层与 shots、v0.32 范围伤害 / 重叠 / 机器人步兵 / 借过一下、更早规则全部保留；v0.36 只改航母 / 轨道轰炸 / 轨道激光 / 护卫舰 + 新增天谴者。存档 key 升为 <code>xinghai.content.v36</code>（key v36），旧 v35 及更早存档忽略（不删除）。</li>' +
      '<li><b>帮助历史节说明</b>：v0.21–v0.24 节的航母「自动放飞 / hangar 1–3」、v0.5 轨道节的「轨道齐射 2 CP / 1 AP / 冷却 2」、v0.13 的「轨道齐射嘉奖」均为当时版本；v0.36 现状以本节与第十九节为准（轨道齐射已改名轨道轰炸；航母主动放飞）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.36 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>航母放飞空天战机</b></td><td class="num">' + (launch36.apCost != null ? launch36.apCost : 2) + ' AP / ' + (launch36.cpCost || 0) + ' CP / 每回合 ' + (launch36.usesPerRound != null ? launch36.usesPerRound : 1) + ' 次</td><td>机库 1→' + (carrier36.hangar != null ? carrier36.hangar : 6) + '（当前初始）；消耗 1 机库；周围 1–2 格空格生成空天战机；新机本回合可行动；不再自动放飞</td></tr>' +
      '<tr><td><b>' + UI.esc(strike36Hist.name || '轨道轰炸') + '</b></td><td class="num">' + (strike36Hist.apCost != null ? strike36Hist.apCost : 1) + ' AP / ' + (strike36Hist.cpCost || 0) + ' CP / 每回合 ' + (strike36Hist.usesPerRound != null ? strike36Hist.usesPerRound : 2) + ' 次</td><td>原轨道齐射改名（id 不变）；32/20/12、半径 2、无差别、只打地面、弹坑；巡洋舰 / 天谴者；护卫舰已移除；命中天使 +1 CP</td></tr>' +
      '<tr><td><b>' + UI.esc(laser36Hist.name || '轨道激光') + '</b></td><td class="num">' + (laser36Hist.apCost != null ? laser36Hist.apCost : 2) + ' AP / ' + (laser36Hist.cpCost != null ? laser36Hist.cpCost : 1) + ' CP / 每回合 ' + (laser36Hist.usesPerRound != null ? laser36Hist.usesPerRound : 1) + ' 次</td><td>12/4、半径 1、持续 3 轮、无差别、只打地面；巡洋舰 / 护卫舰（保留）/ 天谴者</td></tr>' +
      '<tr><td><b>' + UI.esc(harb36.name || '天谴者') + '</b></td><td class="num">HP ' + (harb36.hp != null ? harb36.hp : 70) + ' / 盾 ' + (harb36.shield != null ? harb36.shield : 40) + ' / 甲 ' + (harb36.armor != null ? harb36.armor : 3) + ' / 移 ' + 6 + '</td><td>护卫舰面板；仅近防炮（仅警戒，不能主动开火）；轨道轰炸 + 轨道激光；AP ' + (harb36.ap != null ? harb36.ap : 2) + ' / 轨道力 ' + (harb36.orbitPower != null ? harb36.orbitPower : 3) + ' / 4 格 / alwaysOverwatch</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：航母卡「航母 · 机库 N · 维修 N」chip + trait（v0.36 不再自动放飞；主动技能「放飞空天战机」按钮「放飞」，2 AP / 0 CP / 本轮剩余 1/1、机库 N、消耗 1 机库、周围 1–2 格空格；机库 0 / 无空位 / 本轮已用 / AP 不足显示引擎原因；日志【航母释放】）；轨道技能卡显示 0 CP / AP 与「本轮剩余 X / Y 次」（读 roundUses / usesPerRound），轨道轰炸改名并标「命中 Angel +1 CP」；护卫舰技能列表只剩轨道激光；天谴者卡显示护卫舰面板 + 近防炮「仅警戒 · 不能主动开火」chip / 武器「只能警戒」按钮 / 攻击列表为空 + trait（alwaysOverwatch、两轨道技能、无主炮导弹副炮）；编辑器可改航母 hangar、技能 usesPerRound、武器 overwatchOnly、新单位与三技能。</p>'
    );

    sec('v37', 'orbit', '五十二、v0.37（历史）：只有天谴者便宜轨道 · 旧船回原版 · 天谴者移4 · 天使可落警戒圈 · 船击沉 VP',
      '<p class="help-callout"><b>v0.38 已更新</b>：三型普通合成人（铁壁 / 灵能者 / 工程师）加通用近战「近身格斗」；步兵上限改为逐发；灵能冲击（r4 / 5伤 / 100% / 压制4 / 后坐力4）确认。v0.37 的轨道费用拆分 / 天谴者移 4 / 天使转场可入警戒圈 / 船击沉 VP 均<b>仍然有效</b>；现状见「五十三、v0.38」。</p>' +
      '<p><b>v0.37</b>：口径回调 + 小数值 / 规则——<b>只有天谴者</b>享受便宜轨道（专享技能 id）；巡洋舰 / 护卫舰回原版轨道费用与冷却 1；天谴者移动 6→4；<b>天使之羽转场可落入敌方警戒圈</b>（增援仍只落安全格）；<b>击沉舰船 VP</b>：巡洋舰 3 / 航母 2 / 天谴者 1。旧规则 / 用户自定义描述 / 工程师 v0.35 / 航母主动放飞 v36 全部保留。</p>' +
      '<ul>' +
      '<li><b>轨道技能拆分（v0.37）</b>：<br>• 巡洋舰：原版 <code>concord_orbital_strike</code> 轨道轰炸 <b>' + (strikeOld37.cpCost != null ? strikeOld37.cpCost : 2) + ' CP / ' + (strikeOld37.apCost != null ? strikeOld37.apCost : 1) + ' AP / 冷却 ' + (strikeOld37.cooldown != null ? strikeOld37.cooldown : 1) + ' 轮</b>（无 usesPerRound）+ 原版 <code>concord_orbital_laser</code> 轨道激光 <b>' + (laserOld37.apCost != null ? laserOld37.apCost : 1) + ' AP / ' + (laserOld37.cpCost != null ? laserOld37.cpCost : 2) + ' CP / 冷却 ' + (laserOld37.cooldown != null ? laserOld37.cooldown : 1) + ' 轮</b>；<br>• 护卫舰：<b>无轨道轰炸</b>，只剩原版轨道激光（' + (laserOld37.apCost != null ? laserOld37.apCost : 1) + ' AP / ' + (laserOld37.cpCost != null ? laserOld37.cpCost : 2) + ' CP / 冷却 ' + (laserOld37.cooldown != null ? laserOld37.cooldown : 1) + ' 轮）；<br>• 天谴者：专享 <code>concord_harbinger_bombard</code> 轨道轰炸 <b>0 CP / 1 AP / 无冷却 / 每回合 ' + (strike37.usesPerRound != null ? strike37.usesPerRound : 2) + ' 次</b> + 专享 <code>concord_harbinger_laser</code> 轨道激光 <b>2 AP / 1 CP / 无冷却 / 每回合 ' + (laser37.usesPerRound != null ? laser37.usesPerRound : 1) + ' 次</b>；<br>• 高萌缴获齐射 <code>apex_orbital_strike</code> 不变（2 CP / 1 AP / 冷却 2）。伤害 / 半径 / 持续 / 无差别 / 弹坑 / 需制轨权 / 任意地面 / 只打地面全部沿用；命中天使 +1 CP 对两种帝国轨道轰炸都生效（按 id / 名称）；旧船不再有「0 CP / 每回合 2 次 / 2 AP 1 CP」待遇。</li>' +
      '<li><b>冷却 1 轮</b>：原版轨道轰炸 / 轨道激光使用后进入冷却 1 轮（下次该阶段开始转好 → 每轮可用 1 次；不是每单位一次，也不是每回合 2 次）；巡洋舰两项各算各的冷却；没有 <code>usesPerRound</code>（技能卡无「本轮剩余」chip）。天谴者两个专享技能仍用 <code>usesPerRound</code>（每回合 2 次 / 1 次，按 roundUses 计数，回合开始重置），无冷却。</li>' +
      '<li><b>天谴者移动力</b>：<code>move</code> <b>6 → ' + (harb37.move != null ? harb37.move : 4) + '</b>（面板其余不变：HP70 / 盾40 / 甲3 / 闪10 / 占4格 / 轨道力3 / AP2 / 压制抗性2；仅近防炮 overwatchOnly 只警戒；alwaysOverwatch；两专享轨道技能）；移动力 4 同时用于 AI 站位 / 可达格 / 卡上移动显示。</li>' +
      '<li><b>天使之羽转场可落入警戒圈</b>：取消“deepStrike 跨战场转场落点必须在敌方警戒射程外”的过滤——<b>天使之羽（<code>apex_vanguard</code>）</b>转场可落到有敌方 <code>overwatch</code> / <code>alwaysOverwatch</code> 覆盖的格（深入险地斩首巡洋舰 / 航母 / 天谴者）；红/斜线只作覆盖提示、不禁入；<b>不改增援</b>：<code>canReinforce</code> / 增援入场仍只落安全格（即使模板是天使）；其它 deepStrike 单位仍受旧限制；转场本身仍不触发移动警戒（落点按既有转场规则）。</li>' +
      '<li><b>击沉舰船 VP（<code>shipKillVP</code>）</b>：<b>巡洋舰 +' + (cruiser37.shipKillVP != null ? cruiser37.shipKillVP : 3) + ' / 航空母舰 +' + (carrier37.shipKillVP != null ? carrier37.shipKillVP : 2) + ' / 天谴者 +' + (harb37.shipKillVP != null ? harb37.shipKillVP : 1) + ' VP</b>（仅这三型帝国舰；缴获巡洋舰 <code>apex_captured</code> 不设）。击沉时按 <code>killerSide</code> 给击沉方加 VP（同方 / 自爆 / 无 killer 不给）；与清层 VP 可叠加；坠落 / 陨星 / 跳帮 / 自动坠舰导致击沉且 killerSide 为敌方时照常给。<b>有 shipKillVP 的舰不再叠加 commandKill</b>：巡洋舰总 +3（不是 +4；指挥节点失效 / 轨道禁用 / 连锁 −5 等照旧）；航母 / 天谴者原本无船 VP，现分别 +2 / +1；缴获巡洋舰旗舰 −8 命中照旧；<code>rules.vp</code> 不加新键。</li>' +
      '<li><b>与旧规则的关系</b>：v0.36 航母主动放飞（2 AP / 0 CP / 每回合 1 次 / 机库 6）/ 天谴者仅近防炮只警戒 / 轨道轰炸改名 / 护卫舰无轰炸、v0.35 工程师（充能 / 布置 / 废物利用 / 开足马力 / 炮塔 HP20 + 掩体）、v0.34 用户自定义、v0.33 近战同层 + shots、v0.32 范围 / 重叠 / 机器人步兵 / 借过一下及更早规则全部保留；v0.37 只改轨道技能费用/冷却拆分、天谴者 move、天使转场覆盖过滤、船击沉 VP。存档 key 升为 <code>xinghai.content.v37</code>（key v37），旧 v36 及更早存档忽略（不删除）。</li>' +
      '<li><b>帮助历史节说明</b>：v0.36 节（第五十一节）的「全局轨道轰炸 0 CP / 1 AP / 每回合 2 次、轨道激光 2 AP / 1 CP / 每回合 1 次、天谴者移 6」为 v0.36 当时口径，v0.37 已回调为旧船原版 + 天谴者专享；现状以本节与第十九节为准。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.37 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>拥有者 / 说明</th></tr></thead><tbody>' +
      '<tr><td><b>轨道轰炸（原版）</b></td><td class="num">' + (strikeOld37.cpCost != null ? strikeOld37.cpCost : 2) + ' CP / ' + (strikeOld37.apCost != null ? strikeOld37.apCost : 1) + ' AP / 冷却 ' + (strikeOld37.cooldown != null ? strikeOld37.cooldown : 1) + ' 轮</td><td>巡洋舰；<code>concord_orbital_strike</code>；无 usesPerRound</td></tr>' +
      '<tr><td><b>轨道轰炸（天谴者专享）</b></td><td class="num">' + (strike37.apCost != null ? strike37.apCost : 1) + ' AP / ' + (strike37.cpCost || 0) + ' CP / 每回合 ' + (strike37.usesPerRound != null ? strike37.usesPerRound : 2) + ' 次</td><td>天谴者；<code>concord_harbinger_bombard</code>；冷却 0；唯一便宜轨道轰炸</td></tr>' +
      '<tr><td><b>轨道激光（原版）</b></td><td class="num">' + (laserOld37.apCost != null ? laserOld37.apCost : 1) + ' AP / ' + (laserOld37.cpCost != null ? laserOld37.cpCost : 2) + ' CP / 冷却 ' + (laserOld37.cooldown != null ? laserOld37.cooldown : 1) + ' 轮</td><td>巡洋舰、护卫舰；<code>concord_orbital_laser</code>；无 usesPerRound；护卫舰无轨道轰炸</td></tr>' +
      '<tr><td><b>轨道激光（天谴者专享）</b></td><td class="num">' + (laser37.apCost != null ? laser37.apCost : 2) + ' AP / ' + (laser37.cpCost != null ? laser37.cpCost : 1) + ' CP / 每回合 ' + (laser37.usesPerRound != null ? laser37.usesPerRound : 1) + ' 次</td><td>天谴者；<code>concord_harbinger_laser</code>；冷却 0</td></tr>' +
      '<tr><td><b>天谴者</b></td><td class="num">HP ' + (harb37.hp != null ? harb37.hp : 70) + ' / 盾 ' + (harb37.shield != null ? harb37.shield : 40) + ' / 甲 ' + (harb37.armor != null ? harb37.armor : 3) + ' / 移 ' + (harb37.move != null ? harb37.move : 4) + '</td><td>移动 6→4；仅近防炮只警戒；两专享轨道技能；击沉 +' + (harb37.shipKillVP != null ? harb37.shipKillVP : 1) + ' VP</td></tr>' +
      '<tr><td><b>击沉舰船 VP</b></td><td class="num">巡洋舰 +' + (cruiser37.shipKillVP != null ? cruiser37.shipKillVP : 3) + ' / 航空母舰 +' + (carrier37.shipKillVP != null ? carrier37.shipKillVP : 2) + ' / 天谴者 +' + (harb37.shipKillVP != null ? harb37.shipKillVP : 1) + '</td><td>按 killerSide；与清层 VP 叠加；有 shipKillVP 不再走 commandKill（巡洋舰总 +3）；缴获舰不设</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：巡洋舰技能卡显示「2 CP / 1 AP / CD 1」（无本轮剩余）；护卫舰只显轨道激光「1 AP / 2 CP / CD 1」；天谴者显示专享轨道轰炸「0 CP / 1 AP / 本轮剩余 2 / 2 次」+ 轨道激光「2 AP / 1 CP / 本轮剩余 1 / 1 次」，移动显示 4；巡洋舰 / 航母 / 天谴者卡新增「击沉 +3 / +2 / +1 VP」chip + 击沉奖励 trait；击沉日志 / 战果由引擎 addVP 输出；天使卡「深降 · 可落警戒圈」+ trait，转场覆盖格红/斜线仅提示（可点、可落入），增援仍只落安全格并标禁入；编辑器可改 shipKillVP / 新技能 / 天谴者移动 4；旧档提示 v37。</p>'
    );

    sec('v38', 'target', '五十三、v0.38（历史）：普通合成人通用近战「近身格斗」 · 灵能冲击后坐力确认 · 步兵上限改逐发',
      '<p class="help-callout"><b>v0.39 已更新</b>：铁壁突击兵「近身格斗」由 6×5 加强为 <b>8 伤 × 7 枪</b>（灵能者 / 工程师仍 6×5）；突击机器人加「纠缠」；取消击杀普通合成人 +1 CP；天使击杀 VP 保持 1。v0.38 的步兵逐发上限 / 灵能冲击 / 近身格斗框架仍有效；现状见「五十四、v0.39」。</p>' +
      '<p><b>v0.38</b>：三型普通合成人（<b>铁壁突击兵 / 合成人灵能者 / 高萌工程师</b>）各加同一把通用近战<b>「近身格斗」</b>；<b>灵能冲击</b>（r4 / 5伤 / 100% / 压制4 / 后坐力4）确认；<b>步兵上限改逐发</b>：多枪每发单独 min(伤害, cap)，总伤可超 cap、可灭队；单发高伤仍 cap；范围不吃 cap。旧规则 / 用户描述 / 工程师 v0.35 / 轨道 v0.37 全部保留；单位仍 30、技能 22、想定 5、地形 11。</p>' +
      '<ul>' +
      '<li><b>近身格斗（普通合成人通用近战）</b>：<b>铁壁突击兵 <code>apex_bulwark</code>、合成人灵能者 <code>apex_mage</code>、高萌工程师 <code>apex_commander</code></b> 各追加同一把：<b>6 伤 / 5 枪 / 70% / 射程 1 / AP1 / 压制1 / 近战</b>（<code>melee:true</code>；<code>targets:[\'ground\']</code>；<code>maxAltitude:0</code>；无范围伤害）。<b>机器人（<code>apex_robot</code>）与天使之羽（<code>apex_vanguard</code>）没有</b>。近战只打同层（地面近战打不到空中 / 太空）；可吃移动后下一次近战 −1 AP；多段 5 次独立命中判定、每发单独扣盾/甲；对步兵按逐发 cap；旧 5 件近战（格斗刃 / 圣盾重锤 / 斩舰刀斩击 / 借过一下 / 重盾冲撞）保留 → 近战共 <b>8 件</b>；新武器自带一句说明，旧单位 desc 不动。</li>' +
      '<li><b>灵能冲击（核对，不改数值）</b>：<code>apex_mage</code> 的「灵能冲击」= <b>射程 4 / 5 伤 / 命中 100% / AP1 / 仅地面 / 压制 4 / 后坐力 4</b>；开火后（命中或未命中都触发后坐力）施放者沿<b>目标反方向</b>后退最多 <b>4</b> 格（每一步必须离目标更远且为合法空格；无路则留原地）；日志前缀 <b>【后坐力】</b>；配合压制 +4（目标压制上限 5、实际扣除压制抗性）用于“打了就跑”。</li>' +
      '<li><b>步兵逐发上限（v0.38）</b>：非范围直接攻击对 <code>infantry</code> 目标——<b>每一发单独 <code>min(每发伤害, infantryDamageCap)</code></b>，不再用总累计扣上限；多枪总伤<b>可超过 cap</b>，有机会直接灭队；<b>单发高伤仍只有 cap</b>；<b>范围伤害（splash）不吃 cap</b>（v0.32 既有）；对非步兵（cap=0）不变。当前内容：机器人 cap <b>5</b>；帝国步枪班 / 重武器班 cap <b>5</b>（旧内容无 cap 时缺省 12）；普通合成人（铁壁 / 灵能者 / 工程师）是 <code>infiltrator</code> 不是 <code>infantry</code>。例：帝国脉冲步枪 3 伤 ×10 枪打机器人（cap5）→ 每发 3、最高 30（旧总伤 ≤5）；帝国主炮 35 单发打步兵 cap5 → 仍只有 5；近身格斗 6 伤 ×5 枪打 cap5 步兵 → 每发 5、最高 25（可一回合灭 8HP 步枪班）；范围伤害 / 轨道 / 陨星照旧不吃 cap。<code>result.infantryCap</code> 保留；日志 / 帮助 / 武器说明 / 目标列表 / 预览改「每发上限」；AI 期望与斩杀概率同步逐发。</li>' +
      '<li><b>旧节历史</b>：v0.14 / v0.17 的“步兵单次原始总伤上限 5（多段合计）”与 v0.32 的“机器人非范围直击单次原始总伤上限 5（多段合计）”为当时规则，帮助中已标「（历史）」并静态锁旧数值；v0.37 节标「（历史）」（轨道 / 船 VP / 天谴者移 4 / 天使可入警戒圈仍有效）；现状以本节为准。</li>' +
      '<li><b>与旧规则的关系</b>：v0.37 轨道费用拆分 / 护卫舰旧激光 / 天谴者专享 2 次与 1 次 / move4 / 船击沉 VP 3-2-1、v0.36 航母主动放飞 / 天谴者仅近防炮只警戒、v0.35 工程师三技能 / 充能 / 炮塔 HP20 + 掩体、v0.34 用户自定义、v0.33 近战同层 + shots、v0.32 范围 / 重叠 / 机器人步兵 / 借过一下及更早规则全部保留；存档 key 升为 <code>xinghai.content.v38</code>（key v38），旧 v37 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.38 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>近身格斗</b></td><td class="num">6 伤 / 5 枪 / 70% / 射程 1 / AP1 / 压制1</td><td>近战 melee:true；仅地面同层；5 次独立命中；铁壁 / 灵能者 / 工程师各 1 把；机器人 / 天使没有；近战共 8 件</td></tr>' +
      '<tr><td><b>灵能冲击</b></td><td class="num">射程 4 / 5 伤 / 100% / AP1 / 压制4 / 后坐力4</td><td>心灵术士（合成人灵能者）；命中与否都触发后坐力（沿目标反方向后退最多 4 格）；100% 必中；仅地面</td></tr>' +
      '<tr><td><b>步兵逐发上限</b></td><td class="num">机器人 cap 5 / 帝国步兵 cap 5（缺省 12）</td><td>非范围直接攻击每发 min(伤害, cap)；多枪总伤可超 cap（可灭队）；单发高伤仍 cap；范围不吃 cap；<code>result.infantryCap</code> 保留</td></tr>' +
      '<tr><td><b>示例</b></td><td class="num">3×10 步枪打机器人 → 最高 30；35 主炮打步兵 → 5；6×5 近身格斗打步兵 → 最高 25</td><td>逐发 vs 单发 vs 多枪；当前内容步兵 cap5（旧内容缺省 12）；机器人（cap5）每发 2 的机器人群最多 10（旧 5）</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：三型普通合成人卡显示「近身格斗」武器（速射 6×5=30、近战只打同层、AP1、压制1、移动后近战 −1）与通用近战说明；机器人 / 天使卡无该武器；灵能冲击卡显示后坐力 4 说明（开火后沿目标反方向后退最多 4 格；命中/未命中均触发）、压制4、100% 必中；步兵卡 chip 改「步兵分散 · 每发上限 N · 火力 X%」+ trait（逐发）；武器说明 / 目标列表「每发上限 N」/ 多段预览（逐发 cap 后每发与最高总伤）/ 命中说明改 v0.38；帮助第三十九 / 四十七节标历史并锁旧值；编辑器里新武器自动可见可改。</p>'
    );

    sec('v39', 'target', '五十四、v0.39（历史）：铁壁近身格斗 8伤×7枪 · 突击机器人「纠缠」 · 取消击杀普通合成人 +1CP · 天使 VP=1',
      '<p class="help-callout"><b>v0.40 已更新</b>：星陨之手改为 <b>1 AP</b>、残骸<b>留在原地</b>、需天使与残骸<b>同战场相邻（≤1 格）</b>才能推（无舰骸标记、不再回合末自动坠）；跳帮中的舰<b>不可再被选为攻击目标/预览/合法武器</b>；战略支援演出改为「先聚焦→危险警示闪两下→柱子自上而下→爆炸→镜头回原视角」；AI 开足马力会把 2 点额外移动 AP 用于机动。v0.39 的铁壁 8×7 / 纠缠 / 取消普通合成人 +1CP / 天使 VP=1 仍有效；现状见「五十五、v0.40」。</p>' +
      '<p><b>v0.39</b>：铁壁突击兵的「近身格斗」加强为 <b>8 伤 × 7 枪</b>（命中 70% / 射程 1 / AP1 / 压制1 / 近战不变；灵能者、工程师仍 <b>6 伤 × 5 枪</b>）；突击机器人新增近战<b>「纠缠」</b>（1 伤 × 5 枪 / 80% / 近战 / 压制 0；命中后目标被纠缠，主动远离会触发机器人高精度警戒射击）；<b>取消击杀普通合成人的 +1 CP 奖励</b>（实际是 CP 不是 VP；<code>ordinaryKillCP:1→0</code>）；<b>天使击杀 VP 保持 1</b>（原本已 1）。旧规则 / 用户描述 / 工程师 v0.35 / 轨道 v0.37 / 近身格斗 v0.38 全部保留；单位仍 30、技能 22、想定 5、地形 11。</p>' +
      '<ul>' +
      '<li><b>铁壁近战加强</b>：<code>apex_bulwark</code> 的「近身格斗」<b>8 伤 × 7 枪</b>（70% / r1 / AP1 / 压制1 / 近战 / 仅同层相邻地面）；灵能者 / 工程师仍 <b>6 伤 × 5 枪</b>；其余武器 / 单位不动。逐发步兵上限仍按 v0.38：对步兵（cap 5）每发 min(伤害,5) → 铁壁每发 5、<b>最高 35</b>；对非步兵每发 8、最高 56。</li>' +
      '<li><b>突击机器人「纠缠」（<code>entangle:true</code>）</b>：追加在「机器人群」之后的近战：<b>1 伤 × 5 枪 / 80% / 近战 / 压制 0 / 仅同层相邻地面 / AP1</b>；机器人新增 <code>entangleAccuracyBonus:20</code>；近战武器 8→<b>9</b> 件（<code>melee:true</code> 6 件：Angel 2 + 三型近身格斗 3 + 纠缠 1）。<b>命中（至少 1 发）且目标存活</b> → 目标被纠缠（<code>entangledBy</code> 记录机器人 uid；被击毁不记）。目标<b>主动移动</b>时每一步比较与机器人锚点距离：<b>距离变大</b>才算远离 → 该机器人立即用「机器人群」做一次<b>高精度警戒射击</b>（命中 <b>+20</b>：60→80；<b>不吃警戒 −10</b>）；<b>每台机器人每回合 1 次</b>（<code>entangleShotRound</code>）；若机器人原本在警戒，这次反应<b>顶替普通警戒、不双重射击</b>；无论是否开出这一枪，该机器人对目标的纠缠解除；<b>机器人主动移动 / 被毁</b>解除其全部纠缠；目标靠近 / 绕行 / 不移动不触发、不解除；强制位移（后坐力 / 陨星 / 传送）不算主动移动、不触发；反应不耗 AP / 不占激活 / 不置 weaponUsed；缠结不跨回合自动清（每回合仍最多 1 次）。</li>' +
      '<li><b>取消击杀普通合成人奖励</b>：<code>rules.vp.ordinaryKillCP</code> 1→<b>0</b>——帝国击杀铁壁 / 灵能者 / 工程师不再给 +1 CP（也没有 VP；<b>实际是 CP 不是 VP</b>；v0.10–v0.38 曾 +1 CP，帮助旧节已静态锁旧值）；日志不再出现该【战果】行；顶栏 / 帮助 / 战果表已改。</li>' +
      '<li><b>天使击杀 VP = 1</b>：<code>rules.vp.angelKill</code> 保持 <b>1</b>（原本已 1，无需再降）；不叠加其它天使 VP；<code>layerClear</code>（轨道 3 / 战区 2 / 战术 2）、<code>commandKill</code> 1、<code>sabotage</code> 2 等其它 VP 不变；清层 VP 照旧。</li>' +
      '<li><b>编辑器</b>：机器人单位字段 <code>entangleAccuracyBonus</code>（默认 20）；武器开关 <code>entangle</code>；规则新增「战果 VP / CP（v0.39）」组：<code>vp.angelKill</code> / <code>vp.ordinaryKillCP</code> 可改（支持嵌套点路径）。</li>' +
      '<li><b>演示节奏 / 特效（v0.39 体验）</b>：AI 演示速度档 <b>0.5× / 1× / 2× / 4× / 瞬时</b>（默认 <b>1×</b>；步间隔约 <b>3000 / 1800 / 900 / 300 / 0 ms</b>，含移动补间与特效预算；旧版 520ms 太快）；移动使用<b>单位 token 真实补间</b>（约 650–1100ms，按距离；起点尘环 + 残影 + 轨迹 + 终点落点环），不再瞬移；攻击有枪口脉冲 / 多发弹道 / 目标冲击环 / 火花 / 更大伤害数字 / 未命中弹道 / 击毁爆闪 + 震屏（伤害数字约 1.9s 停留）；技能有施法环 + 技能名浮字 + 目标/范围落点环（轨道光柱 / 激光 / 爆炸保留）；地图顶部显示「AI 行动：<单位> · <动作摘要>」播报（到下步／约 2s 自动淡出，不挡操作）；AI 行动也会生成完整 FX（不再只有人类操作有）；关闭动效 / 瞬时档跳过补间与特效；人类移动同样补间。</li>' +
      '<li><b>与旧规则的关系</b>：v0.38 逐发步兵上限 / 灵能冲击后坐力 / 三型近身格斗框架、v0.37 轨道费用拆分 / 天谴者专享 / move4 / 船击沉 VP / 天使转场、v0.36 航母主动放飞 / 天谴者仅警戒、v0.35 工程师三技能 / 炮塔 HP20 + 掩体、v0.34 用户自定义、v0.33 近战同层 + shots、v0.32 范围 / 重叠 / 机器人步兵 / 借过一下及更早规则全部保留；存档 key 升为 <code>xinghai.content.v39</code>（key v39），旧 v38 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.39 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>近身格斗</b></td><td class="num">铁壁 8 伤 × 7 枪；灵能者 / 工程师 6 伤 × 5 枪（70% / r1 / AP1 / 压制1）</td><td>近战 melee:true；仅同层相邻地面；逐发步兵上限：打 cap5 步兵每发 5、铁壁最高 35 / 其余最高 25；非步兵每发 8 / 6</td></tr>' +
      '<tr><td><b>纠缠（机器人）</b></td><td class="num">1 伤 × 5 枪 / 80% / 近战 / 压制0 / AP1</td><td>命中后目标被纠缠；主动远离 → 机器人群高精度警戒：命中 +20、不吃警戒 −10、每台每回合 1 次、顶替普通警戒不双重；机器人移动 / 被毁 / 目标远离解除；强制位移不触发</td></tr>' +
      '<tr><td><b>击杀普通合成人</b></td><td class="num">0（取消）</td><td>v0.39 起不给 CP/VP；v0.10–v0.38 曾 +1 CP（不是 VP）；<code>ordinaryKillCP</code></td></tr>' +
      '<tr><td><b>击杀天使之羽</b></td><td class="num">+1 VP</td><td>保持 1；不叠加其它天使 VP；<code>angelKill</code></td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：铁壁 / 灵能者 / 工程师卡显示对应近身格斗数值（铁壁 8×7=56 / 其余 6×5=30）；机器人卡显示「纠缠」武器（速射 1×5=5、近战只打同层、压制0、纠缠标签 + 完整说明）与「纠缠」chip + trait（命中缠结 / 远离 → 机器人群 +20 高精度警戒 / 不吃警戒 −10 / 每回合 1 次 / 顶替普通警戒 / 机器人移动·被毁·目标远离解除）；被纠缠单位显示「被纠缠 ×N」chip + trait；顶栏 CP / VP 提示与帮助战果表改为“击杀普通合成人不再给 CP/VP”；帮助 53→54，v0.10 战果节 / v0.38 节标历史并静态锁旧值；编辑器可改 entangle / entangleAccuracyBonus / vp.angelKill / vp.ordinaryKillCP。</p>'
    );

    sec('v40', 'target', '五十五、v0.40（历史）：战略支援演出（聚焦→警示→柱下伸→爆炸→回镜头）· 星陨之手 1AP/残骸原地/相邻 · 跳帮舰不可选 · AI 开足马力机动',
      '<p class="help-callout"><b>v0.41 已更新</b>：新增两个弱机器人（侦察机器人 / 火力支援机器人）与「目标标记」apex_mark；合成人数值加强（铁壁 18/20、灵能 14/16、工程师 14/8、机器人 10/25、天使 20/40）；编成 linked/theater 各 +2、tactical +1 侦察。v0.40 的战略支援演出 / 星陨 1AP 相邻 / 残骸原地 / 跳帮舰不可选 / AI 开足马力仍有效；现状见「五十六、v0.41」。</p>' +
      '<p><b>v0.40</b>：<b>战略支援演出</b>（轨道轰炸·旧巡洋舰/天谴者/缴获、轨道激光、陨星之手）改为完整时间线：<b>先移镜头到目标 → 目标区黄底黑字 <code>!</code> 危险警示闪两下（约 0.7s）→ 柱子从画面上方快速向下延伸（约 0.35s）→ 爆炸/震动/环/伤害 → 镜头回原视角</b>（原 tab/缩放/平移；期间用户手动改镜头则不抢；新支援以最新为准；「适配」仍复位；烟幕不闪警示）；<b>星陨之手</b>：<b>2 AP → 1 AP</b>、<b>无舰骸标记</b>；战舰被毁后<b>残骸留在原地/原战场</b>（不再给附近天使加标记、不再回合末自动坠落），天使之羽须与残骸<b>同战场且相邻（占格距离 ≤1）</b>才能推（不邻 → 技能不可用 + 引擎原因）；<b>跳帮中的舰</b>（<code>boardedBy</code>）<b>不可再被选为攻击目标/预览/合法武器</b>；<b>AI 开足马力</b>会把 2 点额外移动 AP 真正用于机动；旧规则 / 内容（v0.39 铁壁 8×7、纠缠、取消普通合成人奖励、天使 VP1、v0.37 轨道等）全部保留。</p>' +
      '<ul>' +
      '<li><b>战略支援演出时间线</b>：0ms 聚焦（目标格居中，<code>mapZoom≥1.3</code>；跨战场先切 tab）→ 0–0.7s 目标区 <b>黄底黑字 <code>!</code></b> 六角危险警示<b>闪两下</b>（亮-灭-亮-灭）→ 0.7s 起 <b>柱子从画面顶部向下延伸</b>（<code>fx-beam</code>，transform-origin 顶部，约 0.35s 到位；不是从底往上长）→ 约 1.05s 爆炸/震屏/冲击环/伤害飘字 → 约 2.4s <b>镜头回到原视角</b>（原 tab / 缩放 / 平移）。人类与 AI 同路径；AI 演出播完前不会走下一步；0.5×/1×/2×/4× 下时长略按速度缩放仍清楚；瞬时/关动效走简化（聚焦→结算→回镜头），不跳规则；连续多次支援取消旧演出、以最新一次为准、最终回第一次之前的视角；期间用户手动缩放/平移/切 tab → 不回镜头、不抢操作；「适配」复位照旧。</li>' +
      '<li><b>星陨之手（<code>apex_wreck_push</code>，v0.40）</b>：<b>1 AP / 0 CP / 无冷却</b>；<code>requiresWreckToken</code> 移除、<code>requiresWreckAdjacent:true</code>；目标任一地面战场、半径 3（直击 40 / 距离2 24 / 距离3 12、无差别）、生成舰骸地形 R2、无天使特攻全部不变。<b>残骸留在原地</b>：战舰被毁时记录 <code>arenaId,x,y,cells</code> 进 <code>pendingWrecks</code>（<code>inPlace:true</code>），<b>不再给附近天使发 <code>wreckTokens</code></b>，<b>不再回合末自动坠落</b>；只有 <code>wreckOnDeath</code> 舰才留残骸。天使须与残骸<b>同战场且占格边缘距离 ≤ <code>wreckRange</code>（默认 1）</b>才能推；不邻 → 技能不可用/报错「旁边没有舰骸（需与残骸相邻才能推动）」；推动消耗 1 AP，从相邻残骸中选（给 <code>target.wreckId</code> 或最近一具），<b>从原地移除</b>并砸向目标地面格；推后原地残骸消失；无地面战场不可用；没有标记概念。</li>' +
      '<li><b>残骸 UI</b>：轨道 / 太空 / 地面地图上原地显示<b>残骸占格标记</b>（「舰骸·原地」标签）；地图 chip 与战场态势列表显示「舰骸（原地）」（不再显示「舰骸标记 ×N」/「坠舰待处理」）；天使卡显示「相邻残骸 N · 1 AP」chip + trait（不邻时红/禁用并显示引擎原因）；与所选天使相邻的残骸高亮（<code>.hl-wreck.is-adj</code>）；星陨目标预览标「需相邻舰骸（同战场 ≤1 格；1 AP）」；施放后原地残骸消失并落地生成舰骸地形。</li>' +
      '<li><b>跳帮中的舰不可再被攻击（v0.40）</b>：跳帮成功后 <code>ship.boardedBy</code> 已设；引擎 <code>_weaponCanHit</code> 对 <code>target.boardedBy</code> 的舰返回 false（与 <code>boarded</code> 同等不可攻击）；<b>目标列表 / 合法武器 / 预览 / 攻击 / AI 估值全部排除</b>；其他舰不受影响；同一回合先被其他火力打再跳帮照旧，跳帮后即不可再被选；跳帮 Angel 仍按下回合自动毁舰 / 舰毁脱出；舰卡显示「被跳帮 · 不可攻击」chip + trait。</li>' +
      '<li><b>AI 开足马力（<code>apex_move_boost</code> / full_throttle）</b>：0 AP 领 2 点额外移动 AP + 闪避 +20；v0.40 AI 只在存在「用额外 AP 能改善的明确移动方案」时才选，并在后续动作优先把额外移动 AP 用于机动（进射程 / 掩体 / 布置回收位 / 占点 / 脱离威胁），不再只为闪避 buff 而浪费 1 CP；没有好落点则不用；引擎数值/0AP 机制不变。</li>' +
      '<li><b>编辑器</b>：技能可改 <code>apCost</code>（1）、<code>requiresWreckAdjacent</code> 开关、<code>wreckRange</code>（默认 1）；旧 <code>requiresWreckToken</code> 字段仅旧内容兼容保留、v0.40 起隐藏。</li>' +
      '<li><b>与旧规则的关系</b>：v0.39 铁壁 8×7 / 纠缠 / 取消击杀普通合成人 +1CP / 天使 VP=1、v0.38 逐发步兵上限 / 灵能冲击 / 近身格斗、v0.37 轨道费用拆分 / 天谴者移 4 / 船击沉 VP / 天使转场、v0.36 航母 / 天谴者仅警戒、v0.35 工程师三技能 / 炮塔 HP20 + 掩体、更早规则全部保留；存档 key 升为 <code>xinghai.content.v40</code>（key v40），旧 v39 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.40 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>星陨之手</b></td><td class="num">1 AP / 0 CP / 冷却 0</td><td>需与原地残骸同战场相邻（≤1 格）；无舰骸标记；残骸留原地、不自动坠；推后原地消失；直击 40 / 24 / 12，半径 3，生成舰骸地形 R2</td></tr>' +
      '<tr><td><b>残骸</b></td><td class="num">原地（inPlace）</td><td>战舰被毁位置/战场；<code>pendingWrecks</code> 带 arenaId/x/y/cells；不进 <code>wreckTokens</code>；回合末不自动坠落</td></tr>' +
      '<tr><td><b>跳帮中的舰</b></td><td class="num">不可选为目标</td><td><code>boardedBy</code>：目标列表 / 合法武器 / 预览 / 攻击 / AI 全部排除；其他舰照旧</td></tr>' +
      '<tr><td><b>战略支援演出</b></td><td class="num">聚焦→警示×2→柱下伸→爆炸→回镜头</td><td>约 0.7s 警示 + 0.35s 柱 + 1.05s 爆炸 + 2.4s 回镜头；跨战场回原 tab；用户改镜头不抢；烟幕不闪警示</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：轨道轰炸 / 轨道激光 / 陨星落点先聚焦再演出；黄底黑字「!」警示（<code>.fx-warn</code>，闪两下）；柱子从顶部下伸（<code>.fx-beam</code>，transform-origin 顶部，0.35s）；爆炸 / 震屏 / 环 / 伤害飘字；结束后回原 tab/缩放/平移；原地残骸标记 + 「舰骸（原地）」chip/列表；天使卡「相邻残骸 N · 1 AP」；星陨目标预览标「需相邻舰骸」；被跳帮舰卡「被跳帮 · 不可攻击」；帮助 55、v0.39 节历史；key v40。</p>'
    );

    sec('v41', 'target', '五十六、v0.41（历史）：两个弱机器人补位（侦察 / 火力支援）· 目标标记 apex_mark · 合成人数值加强 · 编成 +2',
      '<p class="help-callout"><b>v0.42 已更新</b>：陆行巡洋舰自身护盾提到 <b>40</b>，与广域护盾<b>共享同一池</b>（<code>wideShieldShared</code>，被动 0 AP、半径 3）；范围外→内直接攻击<b>整次全吞</b>（最后一击也全吞）；<b>武器范围伤害额外削盾</b>（重叠 N 格 → 基础 splash×(1+25%×N)）。v0.41 的侦察/火力支援机器人、目标标记、合成人数值、编成仍有效；现状见「五十七、v0.42」。</p>' +
      '<p><b>v0.41</b>：联合体新增两个<b>弱机器人</b>补功能位——<b>侦察机器人</b>（侦察 + 目标标记）与<b>火力支援机器人</b>（轻迫击炮间接 + 轻型防空导弹），<b>机器人只补位、能力弱；核心仍是合成人</b>；合成人数值加强：铁壁 18/20、灵能 14/16、工程师 14/8、机器人 10/25、天使 20/40；编成 linked/theater 各 +2（侦察 + 火力支援）、tactical +1 侦察。旧规则 / 内容（v0.40 星陨 1AP 相邻 / 残骸原地 / 战略支援演出 / 跳帮舰不可选、v0.39 铁壁 8×7 / 纠缠 / 取消普通合成人奖励、v0.38 逐发步兵上限、v0.37 轨道等）全部保留；单位 30→<b>32</b>、技能 22→<b>23</b>、想定 5、地形 11。</p>' +
      '<ul>' +
      '<li><b>侦察机器人 <code>apex_scout_robot</code></b>：联合体 / ground / robot:true（不设为 infantry、不产舰骸）；<b>HP 6 / 盾 0 / 甲 0 / 闪 30 / 移 8 / AP 2 / 占 1 格</b>；武器<b>轻型脉冲枪</b> r7 / 2 伤 / 3 枪 / 命中 50% / AP1 / 压制1 / 对地；技能<b>目标标记 <code>apex_mark</code></b>：1 AP / 0 CP / 冷却 0 / 射程 10 / 每回合 1 次（<code>usesPerRound:1</code>）/ 目标同战场射程内敌方单位（targets 默认仅 ground）/ 不造成伤害 / 不叠层。定位：侦察 · 目标标记；脆快但火力弱；核心是合成人。</li>' +
      '<li><b>火力支援机器人 <code>apex_support_robot</code></b>：联合体 / ground / robot:true（不 infantry、不产舰骸）；<b>HP 7 / 盾 0 / 甲 0 / 闪 10 / 移 3 / AP 2 / 占 2 格</b>；武器1 <b>轻迫击炮</b> r14 / <b>minRange 6</b> / 5 伤 / 2 枪 / 命中 50% / <b>间接</b>（无视视线/射界）/ AP1 / 压制1 / 对地；武器2 <b>轻型防空导弹</b> r11 / 4 伤 / 2 枪 / 命中 65% / AP1 / targets <code>["air","space"]</code>（打空中/太空；对地无效）；无技能；不产舰骸；低伤害、慢、脆；弱防空保护合成人。</li>' +
      '<li><b>目标标记（<code>markTarget</code>，v0.41）</b>：命中目标打上标记（<code>markedBySide</code> = 施放方 / <code>markedUntilRound</code> / <code>markedBonus</code>，默认 +10）；<b>高萌联合体所有单位</b>对它的攻击命中 <b>+10</b>（已计入目标列表/预览命中率）；持续到<b>下一轮结束</b>（<code>durationRounds:1</code>：施放当轮 + 下一轮；<code>state.round &lt;= markedUntilRound</code>）；<b>重复施放只刷新持续回合、不叠层</b>；日志前缀 <b>【标记】</b>；不造成伤害；被标记后不限制移动/行动；过期后不生效；无法被高萌攻击时无效果。引擎 <code>_calcHitChance</code> 对标记方 +markBonus；AI 估值镜像同步。</li>' +
      '<li><b>合成人数值加强（内容）</b>：铁壁突击兵 HP <b>18</b> / 盾 <b>20</b>（原 14/15）；合成人灵能者 <b>14/16</b>（原 12/10）；高萌工程师 <b>14/8</b>（原 12/5）；突击机器人 HP <b>10</b> / 闪 <b>25</b>（原 8/20）；天使之羽 <b>HP 20 / 盾 40</b>（原 20/35）；其余数值/单位不改；血怒/闪避/移动其它字段不变。</li>' +
      '<li><b>编成</b>：linked.theater <b>+1 侦察 +1 火力支援</b>；theater <b>+1 侦察 +1 火力支援</b>；tactical <b>+1 侦察</b>（火力支援不加入小图；minRange 6 慎用）；tutorial / orbit 不加；units 30→32、abilities 22→23。</li>' +
      '<li><b>UI</b>：侦察机器人卡（HP6/闪30/移8/AP2；轻型脉冲枪 2×3=6 / 50% / 压制1；目标标记 1 AP / 射程10 / 每回合1次 / +10 命中 / 至第N轮 / 不叠层）；火力支援机器人卡（轻迫击炮 5×2=10 / 50% / 间接 / minRange6；轻型防空导弹 4×2=8 / 65% / 对空·太空）；目标标记技能按钮/目标选择（敌方单位高亮，点击施放）；被标记单位卡「被标记 · 高萌 +10 命中（至第 N 轮）」chip + trait；地图角标「标」；目标列表/预览命中率已含 +10 并标「被标记 +N」；施放 toast/日志【标记】；重复施放刷新；过期后 chip/trait 消失。</li>' +
      '<li><b>编辑器</b>：新单位/技能自动可见可改；<code>apex_mark</code> 的 AP/射程/usesPerRound/durationRounds/markBonus 可由内容/编辑器维护；旧内容兼容。</li>' +
      '<li><b>与旧规则的关系</b>：v0.40 战略支援演出 / 星陨 1AP 相邻 / 残骸原地 / 跳帮舰不可选 / AI 开足马力、v0.39 铁壁 8×7 / 纠缠 / 取消普通合成人 +1CP / 天使 VP=1、v0.38 逐发步兵上限 / 灵能冲击 / 近身格斗、v0.37 轨道拆分 / 船击沉 VP 等全部保留；存档 key 升为 <code>xinghai.content.v41</code>（key v41），旧 v40 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.41 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>侦察机器人</b></td><td class="num">HP6 / 闪30 / 移8 / AP2；轻脉冲枪 2×3/50；目标标记</td><td>apex_scout_robot；ground / robot；不产舰骸；1 格；弱火力 / 脆快</td></tr>' +
      '<tr><td><b>火力支援机器人</b></td><td class="num">HP7 / 闪10 / 移3 / AP2；轻迫击炮 5×2/50 间接 r14 min6；轻防空 4×2/65 对空/太空</td><td>apex_support_robot；ground / robot；不产舰骸；2 格；无技能；弱防空</td></tr>' +
      '<tr><td><b>目标标记</b></td><td class="num">1 AP / 0 CP / 射程10 / 每回合1次 / +10 命中 / 持续到下一轮结束</td><td>apex_mark；高萌全单位对目标 +10 命中；重复施放只刷新不叠层；不造成伤害；日志【标记】</td></tr>' +
      '<tr><td><b>合成人数值</b></td><td class="num">铁壁 18/20；灵能 14/16；工程师 14/8；机器人 10/25；天使 20/40</td><td>HP/盾（机器人 HP/闪）；其余单位不改；核心是合成人</td></tr>' +
      '<tr><td><b>编成</b></td><td class="num">linked/theater 各 +1 侦察 +1 支援；tactical +1 侦察</td><td>units 32 / abilities 23；tutorial/orbit 不加</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：新机器人卡/武器/说明（弱补位）；目标标记技能目标选择（敌方单位高亮/射程10/每回合1次）；被标记 chip+trait（至第N轮、+10、不叠层）+ 地图「标」角标；目标列表命中率含 +10 并标「被标记 +N」；日志/toast【标记】；帮助 56、v0.40 节历史；key v41/旧档；编辑器新单位/技能自动可见。</p>'
    );

    sec('v42', 'shield', '五十七、v0.42（历史）：陆行巡洋舰 40 盾与广域护盾共享同池 · 直接全吞（最后一击也全吞）· 范围伤害额外削盾 N格/倍率 · key v42',
      '<p class="help-callout"><b>v0.43 已更新</b>：天使之羽新增「精神干扰」（apex_spirit_jam：半径4、武器射程减半、冷却1、至下一轮结束）；自动炮塔布置后自动处于警戒模式（每回合开始自动回到警戒）。v0.42 的共享 40 盾 / 直攻全吞 / 范围额外削盾公式仍有效；现状见「五十八、v0.43」。</p>' +
      '<p><b>v0.42</b>：<b>陆行巡洋舰</b>（<code>concord_landcruiser</code>）自身护盾 <b>70 HP / 40 盾</b>；<b>广域护盾与自身护盾共享同一个池</b>（<code>wideShieldShared:true</code>；<b>被动 0 AP</b>；半径 <b>3</b> 格；池 = <code>LC.shield</code>；不自动回充；LC 被毁则失效；盾被吸收后自身护盾与广域护盾显示同步）；旧内容（独立 <code>wideShield</code> 40）仍兼容。</p>' +
      '<ul>' +
      '<li><b>直接攻击（范围外 → 内）</b>：攻击者在保护半径外、目标在半径内、武器 <code>range&gt;1</code> 且非近战 → <b>整次全吞</b>：不掷命中、不计规避 / 护甲；扣共享池 <code>LC.shield</code>；<b>最后一击也全吞</b>（池不足时整次伤害由护盾承担，护盾归零、<b>不溢出到目标</b>）；池 0 后恢复正常结算。结果仍 <code>wideShield:true</code>、<code>wideShieldAbsorb=min(池, 全额)</code>、<code>wideShieldLeft</code>、<code>wideShieldShared:true</code>；卡 / 预览 / toast / 日志均标「<b>与自身护盾共用</b>」与「整次全吞 / 最后一击也全吞」。</li>' +
      '<li><b>武器范围伤害额外削盾</b>：攻击范围（目标锚点半径 <code>splashRadius</code>，缺省 1）与护盾保护范围（LC 占格半径 3）<b>重叠 N 格</b> → 护盾额外吃 <b>基础 splash × (1 + 25% × N)</b>（<b>首格起算</b>，不扣 1；例如星火术 splash 12、splashRadius 2：N=7 → 12×2.75=<b>33</b>；N=19 → 12×4.75=<b>69</b>；N=16 → 12×5=<b>60</b>）。<b>N=0 不触发</b>；<b>最后一击 floor 0、不溢出</b>（<code>absorbed=min(当前盾, damage)</code>、<code>left=max(0, 当前盾-damage)</code>）；盾在范围伤害之前扣；<b>范围内单位仍照常吃范围伤害</b>（该吃多少吃多少，护盾是额外吃）。</li>' +
      '<li><b>仅实际发生范围结算时</b>才削盾：若本次直接攻击被广域护盾<b>整次全吞</b>（攻击者半径外 → 目标半径内），则<b>不发生范围伤害、也不额外削盾</b>；攻击者在半径内打半径内目标、或目标在半径外但溅射覆盖护盾时，才走范围削盾。仅武器 <code>splash</code> 且非空中溅射、非旧独立 wide、仅 <code>wideShieldShared</code> 的 LC；<b>轨道轰炸 / 轨道激光 / 陨星之手不算</b>（不走范围结算）；空中溅射不打地面护盾。</li>' +
      '<li><b>结果与预览</b>：每击结果新增 <code>res.wideShieldArea=[{lcUid,lcName,overlap,factor,damage,absorbed,left,max}]</code>；日志「【广域护盾】…的范围护盾被…额外命中：重叠 N 格，基础 splash × 倍率 = 伤害（与自身护盾共用；护盾剩 X/40）」；toast 追加「【广域护盾】范围额外吸收…（重叠 N 格 → 基础 splash × 倍率；护盾 -吸收，剩 left/max；最后一击 floor 0、不溢出；范围内单位仍照常吃范围伤害）」；预览 <code>WG.wideShieldAreaPreview</code> 与 UI 同口径，显示基础 splash / N / 倍率 1+25%N / 护盾会掉多少（按当前盾；直攻全吞时 []，不显示）。</li>' +
      '<li><b>旧内容兼容</b>：没有 <code>wideShieldShared</code> 的旧 content 仍按旧独立 <code>wideShield</code> 池（40/40、吸收 min、不溢出）与旧卡/预览文案；v0.42 内容才有共享池与范围削盾。存档 key 升为 <code>xinghai.content.v42</code>（key v42），旧 v41 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.42 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>陆行巡洋舰</b></td><td class="num">HP 70 / 盾 40（原 25）</td><td>shield 40、maxShield 40；wideShieldShared:true；wideShieldMax 40 / radius 3 保留</td></tr>' +
      '<tr><td><b>广域护盾（共享）</b></td><td class="num">与自身护盾共用 40 / 被动 0 AP / 半径 3</td><td>池 = LC.shield；不自动回充；LC 被毁失效；卡/预览/结果同步；旧独立 wide 兼容</td></tr>' +
      '<tr><td><b>直接攻击</b></td><td class="num">整次全吞；最后一击也全吞、不溢出</td><td>范围外→内、range>1、非近战；不掷命中/不计规避/护甲；扣共享池；目标 0 伤</td></tr>' +
      '<tr><td><b>范围额外削盾</b></td><td class="num">基础 splash × (1+25%×N)；N=7→33 / N=19→69 / N=16→60</td><td>攻击锚点 splashRadius ∩ LC 占格半径 3；首格起算；N=0 不触发；floor 0 不溢出；单位仍吃范围；仅实际范围结算；轨道/陨星/空中溅射不算</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：陆巡卡 70/40；chip「广域护盾 · 与自身护盾共用 40/40 · 被动 0 AP · 半径 3」+ trait（v0.42 共享池/直攻全吞/最后一击/范围削盾公式）；自身盾与广域显示随盾同步；直攻预览/结果加「与自身护盾共用」「整次全吞 / 最后一击也全吞」；范围预览显示 N / 倍率 / 护盾会掉多少（按当前盾与剩余），结果 toast 含「【广域护盾】范围额外吸收」；帮助 57、v0.41 节历史；key v42/旧档 v42 摘要；编辑器 LC shield 40、wideShieldMax/Radius、wideShieldShared 可见可改。</p>'
    );

    sec('v43', 'alert', '五十八、v0.43（历史）：天使「精神干扰」（半径4 · 敌方武器射程减半 · 冷却1 · 至下一轮结束）· 自动炮塔布置后自动警戒 · key v43',
      '<p class="help-callout"><b>v0.44 已更新</b>：舰骸标签统一只写「舰骸」；轨道轰炸警示改为 5 闪、由慢到快（约 0.9s）；有效射程按形态/干扰显示（空天战机太空 3、裂星 20、开马力 3 AP、轨道 28/18/10）；轨道支援目标只能选地面/空中（不能选轨道层）；跳帮毁舰下回合天使免费星陨之手（本回合 0 AP、一次、仅该舰骸）；战舰不能穿舰骸、太空穿骸命中 −40；炮塔 desc 复原（自动警戒仍在行为/帮助）。v0.43 的精神干扰 / 炮塔自动警戒仍有效；现状见「五十九、v0.44」。</p>' +
      '<p><b>v0.43</b>：<b>天使之羽</b>新增技能「<b>精神干扰</b>」（<code>apex_spirit_jam</code>，<code>effect:' + "rangeDebuff" + '</code>）：<b>1 AP / 0 CP / 冷却 1 轮</b>；以<b>自身为中心、半径 4 格</b>，同战场内<b>所有敌方单位</b>（含地面 / 空中 / 太空）；<b>武器有效射程 ×0.5 向下取整、最低 1</b>（如 10→5；范围 / 间接 / 防空等所有武器均按有效射程）；持续到<b>下一轮结束</b>（<code>durationRounds:1</code>：施放当轮 + 下一轮）；<b>重复施放只刷新持续回合、不叠层</b>；<b>无伤</b>；<b>不影响技能 / 轨道 / 跳帮 / 陨星</b>；不限制移动 / 行动；半径 4 内没有敌方单位时不可用（显示引擎原因）；按钮直接施放、无需选目标。</p>' +
      '<ul>' +
      '<li><b>精神干扰（rangeDebuff）</b>：引擎字段 <code>rangeDebuffUntilRound</code> / <code>rangeDebuffFactor</code> / <code>rangeDebuffMinRange</code>；引擎 <code>WG.getEffectiveWeaponRange(state, unit, weapon)</code> 计算有效射程（未干扰原值；干扰时 <code>max(min, floor(base×factor))</code>）。<b>不影响</b>：技能本身（含轨道轰炸 / 轨道激光 / 跳帮 / 陨星之手）、技能射程与能力判定；<b>只影响武器射程</b>（攻击目标列表 / 预览 / 卡面射程显示全按有效射程）；无伤、无压制、无其他减益。</li>' +
      '<li><b>UI / 表现</b>：天使卡技能按钮「精神干扰」带 1 AP / 0 CP / 冷却 1 / 半径 4 说明；按钮禁用时显示引擎原因（<b>半径 4 内没有敌方单位 / 冷却中 / 行动点不足</b>）；施放为自身中心、无目标选择；toast/日志【精神干扰】列半径、受影响数量、倍率、至第 N 轮；地图受影响敌方显示「扰」角标；受影响单位卡显示「<b>精神干扰 · 武器射程减半（至第 N 轮）</b>」chip + trait（rangeDebuffUntilRound/Factor/Min、本轮+下一轮、不叠层、无伤、不影响技能/轨道/跳帮/陨星）；武器卡射程显示为有效射程（如「射程 5（基础 10；精神干扰 ×0.5 向下取整、最低 1 → 5）」），目标列表 / 预览 / 武器说明同步；过期后恢复原射程、chip/trait/角标消失；重复施放只刷新。</li>' +
      '<li><b>自动炮塔布置后自动处于警戒模式（v0.43）</b>：工程师「布置自动炮塔」生成的炮塔 <code>overwatch=true</code>（不花 AP；炮塔仍不主动行动、AP0/不动）；每回合开始自动回到 <code>overwatch=true</code>（不花 AP；自动开火保留）；警戒射击消耗 overwatch 后，下一轮开始恢复；可被攻击/摧毁，被毁不产舰骸；舰骸格掩体 cover 2 保留。<b>UI</b>：炮塔卡「警戒中」+ chip「自动炮塔 · 自动警戒 · 每回合自动开火」+ trait 写「布置后自动处于警戒模式」；「布置自动炮塔」技能说明/目标提示同步；帮助 v0.35 历史节保留当时描述。</li>' +
      '<li><b>与旧规则的关系</b>：v0.42 陆巡 40 盾共享 / 直攻整次全吞（最后一击也全吞）/ 范围额外削盾公式（N=7→33、N=19→69、N=16→60；首格起算；N=0 不触发；floor0 不溢出；单位仍吃范围；仅实际范围结算；轨道/陨星不算）、v0.41 侦察/火力支援机器人 + apex_mark + 合成人数值 + 编成、v0.40 星陨 1AP 相邻 / 残骸原地 / 战略支援演出 / 跳帮舰不可选、v0.39 铁壁 8×7 / 纠缠 / 取消普通合成人 CP、v0.38 逐发步兵上限、v0.37 轨道等全部保留；<b>Abilities 22→23→24</b>（v0.43 新增 apex_spirit_jam；v0.41 的 23 保留）；units 32、想定 5、地形 11；存档 key 升为 <code>xinghai.content.v43</code>（key v43），旧 v42 及更早存档忽略（不删除）。</li>' +
      '</ul>' +
      '<h4>当前内容 v0.43 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>精神干扰</b></td><td class="num">1 AP / 0 CP / 冷却 1 / 半径 4 / 每回合？不限（冷却 1）</td><td>apex_spirit_jam；自身为中心；同战场内所有敌方单位；武器射程 ×0.5 向下取整、最低1；至下一轮结束；刷新不叠层；无伤；不影响技能/轨道/跳帮/陨星；半径内无敌不可用</td></tr>' +
      '<tr><td><b>被精神干扰</b></td><td class="num">武器射程 ×0.5（10→5）</td><td>rangeDebuffUntilRound/Factor/Min；目标列表/预览/卡面按 WG.getEffectiveWeaponRange；范围/间接/防空同样；chip/trait「精神干扰 · 武器射程减半（至第N轮）」+ 地图「扰」</td></tr>' +
      '<tr><td><b>天使之羽技能</b></td><td class="num">9 个（原 8 + 精神干扰）</td><td>apex_heal / apex_wreck_push / apex_smoke / apex_sabotage / apex_entrust / apex_board / apex_overload / apex_blink / apex_spirit_jam</td></tr>' +
      '<tr><td><b>自动炮塔</b></td><td class="num">布置后自动警戒；每回合开始自动回到警戒</td><td>不花 AP；不主动行动；自动开火保留；警戒射击消耗 overwatch，下轮恢复；HP20 / 甲2 / 无盾 / 掩体 cover2；被毁不产舰骸</td></tr>' +
      '<tr><td><b>内容规模</b></td><td class="num">units 32 / abilities 24 / 想定 5 / 地形 11</td><td>Apex 天使 9 技能；旧 v0.42 回归保留</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：天使卡「精神干扰」按钮（1 AP / 0 CP / 冷却1 / 半径4 / 无目标选择；禁用原因=半径内无敌人/冷却/AP）；toast/日志【精神干扰】；被干扰敌方 chip/trait「精神干扰 · 武器射程减半（至第N轮）」+ 地图「扰」；武器卡射程按有效射程（10→5）并显示基础与倍率，目标列表/预览同步；炮塔卡「警戒中」+ chip/trait「布置后自动处于警戒模式」；帮助 58、v0.42 节历史；key v43/旧档 v43 摘要；编辑器 apex_spirit_jam 自动可见。</p>'
    );

    sec('v44', 'target', '五十九、v0.44（历史）：舰骸标签统一 · 轨道警示5闪由慢到快 · 有效射程按形态/干扰 · 轨道目标只能地面/空中 · 跳帮免费星陨 · 舰骸阻挡/穿骸−40 · key v44',
      '<p class="help-callout"><b>v0.72 已更新（历史口径）</b>：v0.44 的“穿骸 −40”在 v0.72 新内容中改为<b>太空阻挡/不可攻击</b>（仅轨道/太空层，经过其他战舰或舰骸即挡线）；旧快照（无 spaceBlocking）仍保留 −40。现状见「八十、v0.72」。</p>' +
      '<p class="help-callout"><b>v0.45 已更新</b>：新增妖灵（空中高速反步兵：闪电链范围/对步兵×1.5；噪音威慑敌方步兵命中−15；被毁原地变铁壁守卫）；units 33；tactical/theater/linked.theater 各 +1。v0.44 的舰骸标签/警示5闪/有效射程/轨道目标域/免费星陨仍有效；现状见「六十、v0.45」。</p>' +
      '<p><b>v0.44</b>：<b>① 舰骸标签统一「舰骸」</b>——地图标记 / 地图 chip / 战场态势列表 / 残骸面板只写「<b>舰骸</b>」（不再出现「舰骸·原地」「舰骸（原地）」「（原地）」；内部 <code>inPlace</code>/<code>arenaId/x/y/cells</code> 字段保留）。<b>② 轨道轰炸危险警示</b>：黄底黑字 <code>!</code> 六角危险警示由 v0.43 的 2 闪 0.7s 改为 <b>5 闪、由慢到快</b>（亮 6%；灭的间隔 13%→12%→10%→8%；总 <b>0.9s</b>）；仍保留<b>先聚焦 → 警示 → 柱子从顶部下伸 0.35s → 爆炸/震屏/环 → 回原镜头</b>；烟幕不闪警示；0.5×/2×/4× 比例缩放；用户手动改镜头不抢；连续支援以最新为准。<b>③ 有效射程</b>：武器卡 / 目标列表 / 预览按 <code>WG.getEffectiveWeaponRange</code> 显示——空天战机太空 <b>3</b>（空中 10 / 8 不变）、裂星重雷 <b>r20</b>、开足马力 <b>3 AP</b>（<code>moveAP:3</code>）、轨道轰炸 <b>28/18/10</b>（<code>damageByDistance</code>）、轨道激光目标域 <b>ground+air</b>（不显示轨道目标）；并叠加精神干扰（×0.5 向下取整、最低1）。<b>④ 轨道支援目标域</b>：轰炸只能选<b>地面战场</b>；激光只能选<b>地面 / 空中</b>单位；<b>不能把目标定在轨道层</b>（点击轨道层 → 不进入/取消目标并提示；引擎也对轨道目标提交拒绝）；目标列表 / 结算范围按 <code>targetDomains</code>。<b>⑤ 跳帮免费星陨</b>：被跳帮的舰被击毁后，下回合天使之羽获得<b>免费星陨之手</b>（<code>freeWreckPushWreckId</code>/<code>freeWreckPushUntilRound</code>）：<b>本回合有效、0 AP、仅一次、只推该舰骸</b>；仍须同战场相邻（占格≤1）；使用后/过期消失并恢复 1 AP 正常星陨。<b>⑥ 舰骸阻挡/穿骸</b>：战舰不能穿过/进入舰骸格（移动错误「目标格被舰骸阻挡（战舰不能穿过舰骸）」）；太空单位穿骸命中 <b>−40</b>（规则/提示）。<b>⑦ 炮塔</b>：desc 复原为「从舰骸中修复的自动炮塔；每回合开始自动开火一次（不主动行动，可被击毁，被毁不产舰骸）。」；自动警戒仍在行为/帮助（v0.43）。旧规则 / 内容全部保留；units 32 / abilities 24 / 想定 5 / 地形 11；key <code>xinghai.content.v44</code>（旧 v43 及更早忽略、不删除）。</p>' +
      '<h4>当前内容 v0.44 速查</h4>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>舰骸标签</b></td><td class="num">只写「舰骸」</td><td>地图/面板/列表统一；内部 inPlace 字段保留；星陨之手仍需相邻（≤1）</td></tr>' +
      '<tr><td><b>危险警示</b></td><td class="num">5 闪 · 由慢到快 · 0.9s</td><td>亮 6%，灭间隔 13%→12%→10%→8%；聚焦→警示→柱0.35s→爆炸→回镜头；烟幕不闪；用户改镜头不抢；新支援最新为准</td></tr>' +
      '<tr><td><b>有效射程</b></td><td class="num">空天战机 太空3 / 空中10/8；裂星 r20；开马力 3AP；轨道 28/18/10；激光 ground+air</td><td>WG.getEffectiveWeaponRange（rangeByDomain + 精神干扰）；武器卡/目标列表/预览</td></tr>' +
      '<tr><td><b>轨道目标域</b></td><td class="num">轰炸=地面；激光=地面+空中；不含轨道</td><td>UI 不能点/不能提交轨道目标；引擎拒绝；targetDomains 结算</td></tr>' +
      '<tr><td><b>免费星陨</b></td><td class="num">跳帮毁舰后下回合 · 0 AP · 一次 · 仅该舰骸</td><td>freeWreckPushWreckId/UntilRound；卡 chip「免费星陨之手（本回合，0 AP）」；用后/过期清空</td></tr>' +
      '<tr><td><b>舰骸阻挡</b></td><td class="num">战舰不能穿/进舰骸；太空穿骸命中 −40</td><td>移动错误「目标格被舰骸阻挡（战舰不能穿过舰骸）」；规则/提示</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：舰骸标签只「舰骸」；警示 5 闪 slow-fast 0.9s（data-flashes=5/data-pattern=slow-fast）；武器卡有效射程（太空3/空中10/8、裂星20、轨道28/18/10、激光域）；轨道目标不能选轨道；天使卡「免费星陨之手（本回合，0 AP）」chip + trait + 1 AP→0 AP 说明；炮塔 desc 复原、自动警戒帮助；帮助 59、v0.43 节历史；key v44/旧档 v44 摘要。</p>'
    );

    sec('v45', 'alert', '六十、v0.45（历史）：妖灵（空中高速反步兵 · 闪电链范围×1.5 · 噪音威慑命中−15 · 被毁原地变铁壁守卫）· units 33 · key v45',
      '<p class="help-callout"><b>v0.46 已更新</b>：星火范围修正（直攻全吞仍结算范围、afterDirect）；联动Angel入轨（8,5）/战区无Angel/炮船后移；快速跃迁改名星跃；星跃不能以广域护盾内为起点/终点；星跃摆脱轨道激光锁定（光束消失）；轨道轰炸遇轨道 AP≥1 敌方天使被拦截（AP−1、无伤害无弹坑）。v0.45 妖灵仍有效；现状见「六十一、v0.46」。</p>' +
      '<p class="help-callout"><b>v0.45 修正（共享护盾 + 范围伤害）</b>：直攻被共享护盾<b>整次全吞</b>时，带 <code>splash</code> 的攻击<b>仍结算范围</b>——直击部分目标 0 伤、护盾先吃直击（例 40→28）；范围再按<b>直攻后剩余盾</b>额外吃 <code>基础 splash×(1+25%×N)</code>（例 N=16 → 60，盾 28→0）；<b>范围内单位照常吃范围伤害</b>（例步兵被范围 10 伤击毁）；预览不再为空（<code>WG.wideShieldAreaPreview</code> 返回 <code>afterDirect:true</code>）；预览标「【直击全吞后】」、toast/日志同时显示「直击全吞 X」+「范围额外吸收」。仅直攻、无 <code>splash</code> 时仍无范围、不削盾。</p>' +
      '<p><b>v0.45</b>：联合体新增空中单位「<b>妖灵</b>」（<code>apex_wraith</code>）——<b>空中高速反步兵</b>：HP <b>14</b> / 盾 <b>10</b> / 甲 <b>1</b> / 闪 <b>65</b> / 移 <b>16</b> / AP <b>3</b> / 占 1 格 / 空中（<code>pilotSynth:true</code>：由合成人驾驶；不产舰骸）。<b>武器「闪电链」</b>：射程 <b>7</b>、<b>7 伤</b>、<b>75%</b>、<b>范围 6（半径 1）</b>、AP1、<b>压制 2</b>、对地；<b>对步兵伤害 ×1.5</b>（直击与范围均乘，已计入预览）。<b>噪音威慑</b>：半径 <b>3</b> 格内<b>敌方步兵命中 −15</b>（不叠层、取最大；对非步兵无效；已计入命中率；妖灵被毁后消失）。<b>被毁</b>：原地（占位则就近 1–3 格）变成 <b>铁壁守卫</b>（<code>apex_bulwark</code>，满状态、地面；<b>不产舰骸</b>）；日志前缀【妖灵】。编成：tactical / theater / linked.theater 各 <b>+1 妖灵</b>；units 32→<b>33</b>、abilities 24、想定 5、地形 11。</p>' +
      '<ul>' +
      '<li><b>妖灵卡</b>：HP14 / 盾10 / 甲1 / 闪65 / 移16 / AP3 / 空中；闪电链卡显示范围 6（半径 1）、压制 2、<b>对步兵 ×1.5</b>；chip「噪音威慑 · 半径3 · 敌方步兵命中 −15」「被毁 → 原地变铁壁守卫」+ trait。</li>' +
      '<li><b>命中/伤害显示</b>：目标列表/预览的命中率已含噪音 −15（妖灵半径3内敌方步兵攻击时）；对步兵目标标「对步兵 ×1.5」并计入直击/范围预览；范围 6 半径 1 由武器 splash 自动显示；日志/结果含被毁变铁壁守卫提示。</li>' +
      '<li><b>与旧规则的关系</b>：v0.44 舰骸标签/警示 5 闪/有效射程/轨道目标域/免费星陨、v0.43 精神干扰/炮塔自动警戒、v0.42 共享40盾/范围削盾、v0.41 侦察/火力支援/目标标记、更早规则全部保留；key <code>xinghai.content.v45</code>（旧 v44 及更早忽略、不删除）。</li>' +
      '</ul>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>妖灵</b></td><td class="num">HP14 / 盾10 / 甲1 / 闪65 / 移16 / AP3 · 空中</td><td>apex_wraith；1 格；pilotSynth；不产舰骸</td></tr>' +
      '<tr><td><b>闪电链</b></td><td class="num">r7 / 7伤 / 75% / 范围6 半径1 / 压制2 / 对步兵×1.5</td><td>直击与范围均 ×1.5（步兵）；已计入预览</td></tr>' +
      '<tr><td><b>噪音威慑</b></td><td class="num">半径3 · 敌方步兵命中 −15</td><td>不叠层取最大；已计入命中率；非步兵无效；被毁消失</td></tr>' +
      '<tr><td><b>被毁</b></td><td class="num">原地变铁壁守卫（满状态；无残骸）</td><td>占位就近 1–3 格；日志【妖灵】</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：妖灵卡/武器行（对步兵×1.5/范围6/压制2）；噪音威慑 chip/trait + 步兵武器说明「命中 −15」（已计）；被毁 → 铁壁守卫 chip/trait + 击杀 toast；帮助 60、v0.44 节历史；key v45/旧档 v45 摘要；编辑器 apex_wraith 自动可见。</p>'
    );

    sec('v46', 'orbit', '六十一、v0.46（历史）：星火全吞仍结算范围 · 联动Angel入轨/战区无Angel/炮船后移 · 星跃（原快速跃迁）· 星跃禁盾内起终点 · 断轨道激光 · 轨道拦截 · key v46',
      '<p class="help-callout"><b>v0.47 / v0.48 / v0.49 已更新</b>：轨道/联动轨道 40×24；裂星炮船 r26/命中55；航母无导弹；天使歼击舰 +1VP；联合体不设指挥链、旗舰损失不影响命中（0）；妖灵噪音半径6；帝国地面射程×0.9；地形/机器人；天使歼击炮只在警戒时对天使之羽（主动攻击不限）。现状见「六十三、v0.48 / v0.49」。</p>' +
      '<p><b>v0.46</b>：<b>① 星火/范围修正</b>：直攻被共享广域护盾<b>整次全吞</b>时，带 <code>splash</code> 的攻击<b>仍结算范围</b>——直击部分目标 0 伤、护盾先吃直击（例 40→28），范围再按<b>直攻后剩余盾</b>额外吃 <code>基础 splash×(1+25%×N)</code>（例 N=16→60，盾 28→0）；<b>范围内单位照常吃范围伤害</b>；预览不再为空（<code>WG.wideShieldAreaPreview</code> 返回 <code>afterDirect:true</code>；UI 标「【直击全吞后】」），toast/日志同时显示「直击全吞 X」+「范围额外吸收」。仅直攻无 splash 仍无范围、不削盾。<b>② 联动开局</b>：天使之羽入轨（<code>linked orbit @(8,5)</code>）、战区无 Angel、炮船后移；编成：linked orbit 14 / linked theater 28 / linked tactical 14；tactical 31 / theater 43 / orbit 17。<b>③ 快速跃迁改名「星跃」</b>（<code>apex_blink</code>；名字/说明/卡/编辑器/日志按内容显示）。<b>④ 星跃限制</b>：<b>不能以广域护盾内为起点或终点</b>（起点在共享护盾保护内 → 技能不可用并显示引擎原因；终点在护盾内 → 目标非法/不可选；旧独立 wide 不限制）。<b>⑤ 星跃断激光</b>：被轨道激光锁定的天使之羽施放星跃后，光束消失、日志丢失目标（<code>result.brokenBeams</code>；<code>WG.getBeams</code> 移除；UI 光束层同步）。<b>⑥ 轨道拦截</b>：轨道轰炸若轨道上有 <b>AP≥1 的敌方天使之羽</b> → 被拦截：天使 AP−1、<b>无伤害、无弹坑</b>（<code>result.intercepted/interceptedBy/interceptorName</code>）；UI toast/日志【轨道拦截】；目标/确认/预览提示会被拦截；无 AP 的天使不拦截；缴获齐射/轨道激光按引擎。<b>⑦ 拟造圣骑不改</b>；旧规则 / 内容全部保留；key <code>xinghai.content.v46</code>（旧 v45 及更早忽略、不删除）。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>星火全吞 + 范围</b></td><td class="num">直击全吞 12 + 范围 N=16→60（盾 28→0）</td><td>afterDirect:true；直击部分 0 伤、单位仍吃范围；预览/toast/日志</td></tr>' +
      '<tr><td><b>联动编成</b></td><td class="num">Angel 入轨 @(8,5)；战区无 Angel；炮船后移</td><td>linked orbit 14 / theater 28 / tactical 14；tactical 31 / theater 43 / orbit 17</td></tr>' +
      '<tr><td><b>星跃</b></td><td class="num">1 AP / 射程 25 / 原快速跃迁</td><td>不能以广域护盾内为起点/终点（禁用/原因/非法目标）；摆脱轨道激光锁定（光束消失）</td></tr>' +
      '<tr><td><b>轨道拦截</b></td><td class="num">轨道有 AP≥1 敌方天使 → 拦截（AP−1；无伤/无弹坑）</td><td>result.intercepted/interceptorName；toast/日志【轨道拦截】；无 AP 不拦截</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：星火全吞+范围预览/结果（【直击全吞后】/afterDirect）；联动开局 Angel 入轨、战区无 Angel；星跃按钮/说明（禁盾内起终点、断激光）；轨道拦截提示+toast/日志；帮助 61、v0.45 节历史；key v46/旧档 v46 摘要；编辑器星跃名/限制说明可见。</p>'
    );

    sec('v47', 'layers', '六十二、v0.47：轨道/联动轨道 40×24 · 炮船 r26/55 · 航母无导弹 · 天使歼击舰 +1VP · 联合体不设指挥链/旗舰不−8',
      '<p><b>v0.47</b>：轨道与联动轨道地图改为 <b>40×24</b>（小地图/坐标/落点随新图）；裂星炮船 <b>裂星重雷 r26 / 命中55</b>（原 r20），linked/orbit 编成 <b>7 / 8 艘</b>；航空母舰<b>无导弹</b>（只近防炮）；天使歼击舰 <b>shipKillVP 1</b>（击沉方 +1VP）；联合体<b>不设指挥链</b>、<b>旗舰损失不再−8</b>（Apex 命中惩罚 0，仅状态显示）；key <code>xinghai.content.v47</code>。</p>');
    sec('v48', 'target', '六十三、v0.48（历史）：妖灵噪音半径6 · 帝国地面单位射程×0.9 · 地形复杂化/机器人更多更散 · v0.49 天使歼击炮只在警戒时对天使之羽 · key v48',
      '<p class="help-callout"><b>v0.56 已更新（跳帮门槛 / 清空舰处置）</b>：跳帮改为「<b>已损失 HP 严格大于最大HP×1/4</b>（等价于当前剩余 HP 低于最大HP×3/4；例：100 血舰已损失 26 可跳帮，已损失 25 不可）」；<b>帝国击沉/击毁被清空的战舰不给 VP</b>（跳帮时已按击沉给的 VP 不扣回；撤离奖励不变）；清空舰新增两种处置：<b>1 AP / 0 CP 自己“全速冲地”</b>，或在 <b>AP 已为 0</b> 时由<b>同战场 1 格内</b>的己方天使之羽（<b>已结束激活也可以</b>）花 <b>1 CP / 0 AP</b> 释放<b>“陨星之手（清空舰）”</b>把它砸向任一地面战场格；两者都按陨星之手（直击 40 / 距离2 24 / 距离3 12、半径3、无差别、生成舰骸地形）结算，<b>战舰被消耗、不产舰骸、不按击沉给任何一方 VP</b>；<b>只有被清空的战舰可以这样用，舰骸不行</b>；详见下方 v0.56 段。</p>' +
      '<p class="help-callout"><b>v0.53 已更新（跳帮重做）</b>：跳帮改为「已损失 HP 严格大于最大HP×1/4 的邻近敌方战舰」（v0.56 修正；等价于剩余 HP 低于最大HP×3/4），不再看 Angel 累计近战伤害；跳帮后战舰<b>不清毁、不变舰骸</b>，而是<b>清空并转联合体控制</b>（<code>cleared=true</code>，每回合 AP 1，保留 HP/盾/武器/移动力；Angel 结束激活并脱离）；<b>立刻按击沉给 VP</b>；清空舰占格碰到地图边缘即<b>撤离</b>并额外 VP；<b>裂星重雷 25% 伤害穿盾直达 HP</b>（仍过护甲）；<b>v0.20/v0.40/v0.44 的「下回合直接击毁 / 免费星陨 / 跳帮中的舰不可选中」不再适用</b>；详见「六十四、v0.53」。</p>' +
      '<p><b>v0.48</b>：妖灵噪音威慑半径 <b>6</b>（原 3；敌方步兵命中 −15 不变）；<b>帝国地面单位有效射程 ×0.9</b>（<code>WG.getEffectiveWeaponRange</code>；卡/目标列表/预览/帮助按有效射程）；地形更复杂、机器人更多更散（内容自动显示）；编成/数值以内容为准；key <code>xinghai.content.v48</code>（旧 v47 及更早忽略、不删除）。</p>' +
      '<p class="help-callout"><b>v0.49 规则（已并入）</b>：<b>天使歼击炮只在警戒时对天使之羽</b>——不参与对非天使之羽目标的警戒射击（不消耗在非天使目标上）；<b>普通主动攻击不受限</b>，仍可打任意合法目标。UI 武器行/说明同步（「警戒仅对天使之羽」）；引擎 <code>_overwatchWeaponAllowed</code>。</p>');
    sec('v53', 'target', '六十四、v0.53–v0.56：跳帮重做（已损失HP>1/4 邻近敌舰 → 清空并转联合体控制 · 立即VP · 边缘撤离额外VP · 帝国击沉清空舰无VP · 清空舰1AP全速冲地 / 1CP借天使砸地）· 裂星重雷 25% 穿盾 · 机器人前移 · v0.54 数值（妖灵16/12、工程师16/10/初始充能2、布置回收射程2、炮塔26/r10/11伤/70命中）· key v56',
      '<p><b>v0.53（跳帮重做）</b>：<b>跳帮目标</b>：当前战场内距离 ≤1 的邻近敌方战舰，且其<b>已损失 HP 严格大于最大HP × 1/4</b>（v0.56 修正；等价于当前剩余 HP 低于最大HP×3/4；不再要求 Angel 累计近战伤害；<code>meleeDamage</code> 旧累计不再作为门槛）；<b>2 AP / 0 CP</b>，仅天使之羽。<b>跳帮后</b>：目标战舰<b>不被击毁、不产舰骸</b>，而是<b>清空并转为联合体控制</b>（<code>cleared=true</code>）：保留当前 <b>HP / 盾 / 武器 / 移动力</b>，每回合 <b>AP 1</b>；Angel <b>结束本次激活并脱离</b>（不再在舰内、不再变舰骸）。<b>VP</b>：跳帮<b>立刻按击沉给 VP</b>（按舰种：巡洋舰 3 / 航母 2 / 天谴者 1；以引擎口径为准）；<b>清空舰占格碰到地图边缘即撤离</b>，并给<b>额外 VP</b>（按舰种，引擎口径）。<b>旧规则不再适用</b>：「下回合开始直接击毁」「跳帮毁舰 → 免费星陨之手」「跳帮中的舰不可再被攻击/不可选中」全部取消；清空舰是联合体单位，按正常单位规则行动/受击。<b>裂星炮船「裂星重雷」</b>：<b>25% 伤害穿盾直达 HP</b>（仍过护甲；其余先扣盾）——预览/日志/帮助按引擎口径。<b>机器人初始站位前移</b>（数据）；其余 v0.46-v0.49 规则（星火全吞+范围、轨道拦截、星跃、天使入轨 40×24 图、炮船 r26/55、航母无导弹、hunter +1VP、妖灵噪音半径6、帝国地面射程×0.9、天使歼击炮只警戒对天使之羽）保留。</p>' +
      '<p class="help-callout"><b>v0.54 数值（上一版 v0.53 规则不变）</b>：妖灵 <b>HP 14→16 / 盾 10→12</b>；高萌工程师 <b>HP 14→16 / 盾 8→10</b>、<b>初始充能 1→2</b>、<b>布置自动炮塔 / 废物利用（回收）射程 1→2</b>；自动炮塔 <b>HP 20→26</b>、近防炮 <b>射程 8→10 / 伤害 10→11 / 命中 65→70</b>；<b>开足马力数值不变</b>（AI 修折返）；单位 desc / 妖灵 desc / 炮塔 desc 未改；其余 v0.53 跳帮重做、裂星重雷 25% 穿盾、机器人前移等全部保留；key <code>xinghai.content.v54</code>（旧 v53 及更早按旧档忽略/保留、不删除）。</p>' +
      '<p class="help-callout"><b>v0.55 交叉火力（只改帝国侧规则/数值；高萌数值不动）</b>：交叉闪避惩罚 <b>每 60° 8 → 10</b>（同向 0 / ±60° 10 / ±120° 20 / 180° <b>24 → 30</b>）；<b>交叉额外压制不变</b>（+2 / +3 / +4）；<code>rules.crossfireStepPenalty = 10</code>；帝国 AI 改为<b>弱武器先手建立交叉</b>、<b>强武器吃交叉命中增益</b>；天使 / 妖灵 / 工程师数值不动；key <code>xinghai.content.v55</code>（旧 v54 及更早按旧档忽略/保留、不删除）。</p>' +
      '<p class="help-callout"><b>v0.56 规则（跳帮门槛 / 清空舰 / 不给帝国 VP）</b>：<br>' +
      '① <b>跳帮门槛</b>：目标敌舰的<b>已损失 HP 严格大于最大HP×1/4</b>（<code>threshold 0.25</code> 不变；等价于当前剩余 HP 低于最大HP×3/4；例：满 100 血舰，已损失 26 即可、已损失 25 不可；不再要求近战累计）。<br>' +
      '② <b>帝国击沉清空舰不给 VP</b>：跳帮清空时高萌已立刻拿到按击沉的 VP；此后帝国击沉/击毁被清空的战舰<b>不再给帝国 VP</b>（及时止损）；撤离奖励不变。<br>' +
      '③ <b>全速冲地</b>（清空舰自带，1 AP / 0 CP）：选择任一地面战场一格，按陨星之手结算（直击 40 / 距离2 24 / 距离3 12，半径3，无差别，生成半径2舰骸地形）；<b>战舰被消耗</b>、不产舰骸、不按击沉给任何一方 VP；只有在本方行动阶段、本舰仍有 AP 时才能自己发动。<br>' +
      '④ <b>陨星之手（清空舰）</b>（清空舰自带，1 CP / 0 AP，回合外）：本舰 <b>AP 为 0</b> 时，同战场 <b>1 格内</b>有己方天使之羽（<b>已结束激活也可以</b>），由该天使释放陨星之手把清空舰砸向任一地面战场一格；伤害与消耗同上；<b>只有被清空的战舰可以这样用，舰骸不可以</b>；需要本舰 AP 为 0、附近有天使且在本方行动阶段。<br>' +
      '⑤ AI：跳帮判断同步改为“已损失 HP &gt; 最大HP×1/4”；清空舰在两步移动也够不到地图边缘时，改用 1 AP「全速冲地」；1 CP 砸舰是玩家/热座可直接使用的回合外选项。key <code>xinghai.content.v56</code>（旧 v55 及更早按旧档忽略/保留、不删除）。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>跳帮</b></td><td class="num">2 AP / 邻近（≤1）敌舰 / 已损失HP &gt; 最大HP×1/4</td><td>v0.56 修正；等价剩余HP &lt; 最大HP×3/4；不再看 Angel 近战累计；仅天使之羽</td></tr>' +
      '<tr><td><b>跳帮结果</b></td><td class="num">清空 cleared=true → 联合体控制</td><td>保留 HP/盾/武器/移动力；每回合 AP1；Angel 结束激活并脱离；不产舰骸</td></tr>' +
      '<tr><td><b>VP</b></td><td class="num">跳帮立刻按击沉给 VP；边缘撤离额外 VP；帝国击沉清空舰不给 VP</td><td>按舰种；引擎口径</td></tr>' +
      '<tr><td><b>清空舰处置</b></td><td class="num">1 AP 全速冲地 / AP0 时 1 CP 借相邻天使砸地</td><td>按陨星之手结算；消耗战舰；不给帝国 VP；仅清空舰，舰骸不行</td></tr>' +
      '<tr><td><b>裂星重雷</b></td><td class="num">25% 伤害穿盾直达 HP（仍过护甲）</td><td>其余先扣盾；预览/日志按引擎</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI 同步：帮助 64 节；v0.56 已把当前单位卡（跳帮门槛、已清空/清空舰处置、帝国击沉清空舰不给 VP）、技能卡（跳帮、全速冲地、陨星之手（清空舰））、落点提示与 toast 同步；帮助的旧 v0.20 章节保留为历史。key <code>xinghai.content.v56</code>（旧 v55 及更早按旧档忽略/保留、不删除）。</p>'
    );

    sec('v57', 'target', '六十五、v0.57：拟造圣骑改「通用重装」· 圣裁/圣盾 20/20 · 移除对非天使×0.25 · ignoreInfantryCap 全额 · 联动战区 4 台（阈值/与炮车配合）· key v57',
      '<p><b>v0.57（拟造圣骑改版）</b>：拟造圣骑定位/描述改为<b>「通用重装」</b>（不再只做反天使专职）；<b>圣裁光矛</b> 伤害 28→<b>20</b>（命中 65、AP2、射程 <b>18</b>；地面有效射程 16）、<b>圣盾重锤</b> 伤害 27→<b>20</b>（命中 80、AP2、近战 1）；<code>angelBane</code> <b>移除 <code>nonAngelMult</code></b>——<b>对非天使目标不再 ×0.25 减伤</b>，改为全额伤害；<b>保留对天使命中 +20、圣印（命中天使 → 下次激活 AP−1，同轮最多 −2）</b>；v0.57 曾给两武器加 <code>ignoreInfantryCap:true</code>；<b>v0.58 已撤销</b>——<b>步兵/机器人仍吃单次上限 5</b>（20 点伤害会被单次上限截到 5）；<b>联动战区圣骑 2→4 台</b>（战术 2 台不变）；可与<b>炮塔</b>等配合：圣骑压前线、<b>地面天使歼击炮车</b>等反天使火力补刀，不再只靠反天使专项。</p>' +
      '<p><b>阈值与编成</b>：<b>4 台圣骑</b>的围猎光环（<b>radius 2 / 闪避 −15</b>，可叠加；v0.21 起即 2/15、v0.26 起保留）可覆盖更多前线位置，把天使/关键目标的闪避压低；但 v0.57 圣骑本体输出 20/20，需要与<b>地面天使歼击炮车</b>等反天使火力/轨道火力配合收割；<b>圣印</b>仍只对天使生效（命中天使的 AP−1 累积最多 −2），对非天使不触发命中 +20/圣印，只吃全额 20 伤害。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>v0.57 当前</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>拟造圣骑</b></td><td class="num">通用重装；圣裁 20/65 r18（地面有效 16）AP2；圣盾 20/80 近战 r1 AP2</td><td>role/desc 改为通用重装；联动战区 4 台、战术 2 台</td></tr>' +
      '<tr><td><b>angelBane</b></td><td class="num">对天使命中 +20；圣印 AP−1（最多−2）；非天使不减伤</td><td>已删除 nonAngelMult ×0.25；对非天使全额 20</td></tr>' +
      '<tr><td><b>ignoreInfantryCap</b></td><td class="num">v0.58 已撤销；步兵/机器人仍吃单次上限 5</td><td>v0.57 曾加，现已去掉</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：angelBane 说明/trait/目标列表/武器卡按字段动态——无 nonAngelMult 不显示×0.25；ignoreInfantryCap 已于 v0.58 撤销（不再显示「无视步兵单次上限/全额」）；帮助 65 节；key <code>xinghai.content.v57</code>（旧 v56 及更早按旧档）；v0.26 等历史章节保留（史实）。</p>'
    );

    sec('v58', 'flag', '六十六、v0.58（历史）：撤销 ignoreInfantryCap（步兵/机器人仍吃单次上限 5）· 联动新增 4 个 1VP 目标点（战区 2 / 战术 2）· 机器人不能控制/争夺目标点（objectiveRobotsCanControl=false）· 联动圣骑回退 2+2（战区 2 / 战术 2）· key v58',
      '<p class="help-callout"><b>v0.59 已更新</b>：联动胜利改为 <b>VP ≥ 10 且领先 ≥ 5</b>；第 5 回合结束无胜者触发<b>双方支援（仅一次）</b>；详情见「六十七、v0.59」。</p>' +
      '<p><b>v0.58</b>：<b>① 撤销 ignoreInfantryCap</b>——拟造圣骑圣裁光矛/圣盾重锤<b>不再无视步兵单次上限</b>；<b>步兵/机器人仍吃单次上限 5</b>（20 点伤害会被单次上限截到 5）；圣骑仍为 <b>20/20</b>、<b>无 nonAngelMult</b>（对非天使不减伤）、保留<b>对天使命中 +20 与圣印</b>。<b>② 联动新增 4 个 1VP 目标点</b>：战区<b>东侧补给站 (30,24)</b>、<b>东侧观测站 (28,7)</b>；战术<b>东侧哨站 (25,5)</b>、<b>东侧高地 (25,20)</b>（各 1 VP；占点仍按回合结束唯一一方占格结算）。<b>③ 机器人不能控制/争夺目标点</b>：<code>rules.objectiveRobotsCanControl=false</code>——<b>机器人（robot:true）不能控制/争夺目标点</b>（不占点、不参与争点；电脑 AI 也不再派机器人去占点）；据点仍需非机器人单位占领；机制在引擎/AI，UI 机器人卡 trait 同步提示。<b>④ 编成回退</b>：<b>v0.57 的联动战区圣骑 4 台已回退到 2 台</b>——联动<b>战区 2 台、战术 2 台</b>（回到原编成）；v0.57 历史章节中的「联动战区 4 台」保留为史实。<b>⑤</b> key <code>xinghai.content.v58</code>（旧 v57 及更早按旧档忽略、不删除）；v0.57 圣骑改版（20/20、无 nonAngelMult、圣印）保留，其 ignoreInfantryCap 说明为历史（已撤销）。</p>' +
      '<p class="dim" style="font-size:11px">UI：拟造圣骑武器卡/trait 不再显示“无视步兵单次上限/20点全额”；机器人卡加「不能控制/争夺目标点（v0.58）」；帮助 66 节；v0.57 节保留史实并标注撤销；key v58。</p>'
    );

    sec('v59', 'flag', '六十七、v0.59（历史）：联动胜利条件 VP≥10 且领先≥5（回合上限 10）· 第 5 回合结束无胜者双方支援（仅一次）· 击杀天使追加护卫/圣骑 · 撤离缴获舰修好返回 · key v59',
      '<p class="help-callout"><b>v0.60 已更新</b>：联动默认胜利点升为 <b>15 档</b>，新对局可选 <b>10 / 15</b> 档（<code>campaign.vpChoices</code>；<code>vpMargin</code> 仍 5）；支援/被夺/回收舰船的击沉 VP 规则补全（支援舰与回收舰无原 VP 按 1、被夺舰至少 1；支援量按战果）。详见「六十八、v0.60」。</p>' +
      '<p><b>v0.59（联动胜利条件 / 双方支援）</b>：<b>① 胜利条件</b>：联动改为<b>己方胜利点 ≥ 10 且领先对手 ≥ 5</b> 才算赢（<code>campaign.vpToWin=10</code>、<code>campaign.vpMargin=5</code>；回合上限仍为 10）。<b>达到上限（第 10 回合结束）仍未满足时，仍按原回合上限规则结算</b>（VP 高者胜、相同平局）。<b>② 第 5 回合结束无胜者 → 双方支援（只触发一次）</b>：<b>帝国</b>基础 <b>3 护卫舰 + 2 拟造圣骑 + 1 巡洋舰</b>，此前<b>每击杀 1 个天使之羽额外 +1 护卫舰 +1 拟造圣骑</b>；<b>高萌</b>基础 <b>2 天使之羽 + 8 裂星炮舰</b>；此前<b>跳帮并从边缘成功撤离的缴获舰</b>由高萌后勤修好返回，<b>使用帝国原单位数值</b>（如巡洋舰 100/60，不削弱）。支援<b>只触发一次</b>；战斗日志显示【支援】。</p>' +
      '<p><b>支援触发</b>：第 5 回合结束（<code>support.afterRound=5</code>）且尚无胜者时自动结算：帝国按 base + perAngelKill 追加；高萌 base + 修好的撤离缴获舰；部署到各战场合规落点，日志【支援】。已在第 5 回合前获胜（VP≥10 且领先≥5）则不会触发。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>v0.59 当前</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>联动胜利</b></td><td class="num">VP ≥ 10 且领先 ≥ 5；回合上限 10</td><td>到上限未满足仍按原回合上限规则（VP 高者胜/平局）</td></tr>' +
      '<tr><td><b>帝国支援</b></td><td class="num">3 护卫舰 + 2 拟造圣骑 + 1 巡洋舰；每击杀 1 天使 +1 护卫舰 +1 圣骑</td><td>第 5 回合结束无胜者；仅一次</td></tr>' +
      '<tr><td><b>高萌支援</b></td><td class="num">2 天使之羽 + 8 裂星炮舰 + 修好的撤离缴获舰</td><td>缴获舰用帝国原值（如巡洋舰 100/60，不削弱）</td></tr>' +
      '<tr><td><b>日志</b></td><td class="num">【支援】</td><td>触发/部署/无合法落点均有日志</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：想定卡显示「VP 获胜 · 且领先 5」与支援摘要；帮助 67 节；key <code>xinghai.content.v59</code>（旧 v58 及更早按旧档）；v0.58 节保留史实。</p>'
    );

    sec('v60', 'flag', '六十八、v0.60（历史）：联动默认胜利点 15 档 / 新对局可选 10 或 15 档（vpChoices；vpMargin 仍 5）· 支援/被夺/回收舰船击沉 VP（支援舰与回收舰无原 VP 按 1、被夺舰至少 1）· 支援量按战果 · key v60',
      '<p class="help-callout"><b>v0.61 已更新</b>：新增帝国驱逐舰（重型鱼雷 / 舰炮 / 近防炮 / 抵近射击）；轨道与联动轨道各 +1 驱逐舰、各 +2 裂星炮船；详情见「六十九、v0.61」。</p>' +
      '<p><b>v0.60（胜利点档位 / 支援舰船 VP）</b>：<b>① 联动默认胜利点改为 15 档</b>：<code>campaign.vpToWin=15</code>、<code>campaign.vpChoices=[10,15]</code>，<b>领先仍 5</b>（<code>vpMargin=5</code>）；新对局弹窗在「开始推演」前可选 <b>10 胜利点档</b>或 <b>15 胜利点档</b>：选 10 → 新局 <code>campaign.vpToWin=10</code>，选 15 → <code>=15</code>；首页想定卡显示 <b>10/15</b> 档；其他想定固定胜利点。线上对战默认使用 <b>15 档</b>（本轮线上暂不提供选档）。<b>② 第 5 回合支援不变</b>：结束无胜者时双方支援一次（帝国 3 护卫舰 + 2 拟造圣骑 + 1 巡洋舰，此前每击杀 1 天使额外 +1 护卫舰 +1 圣骑；高萌 2 天使之羽 + 8 裂星炮舰；撤离缴获舰修好后返回，帝国原值不削弱）；<b>支援量按战果</b>（击杀天使数等）。<b>③ 支援 / 被夺 / 回收舰船的击沉 VP</b>：<b>支援舰与回收舰</b>若原模板没有击沉 VP，<b>按 1 VP</b> 计；<b>被夺舰至少 1 VP</b>（不因原模板无 VP 而 0）；击沉时按 killerSide 给，与清层等 VP 可叠加；战斗日志会标【支援】/【支援·修复返场】。回合上限仍 10；到上限未满足（VP≥档位且领先≥5）时按原回合上限规则结算。</p>' +
      '<p class="dim" style="font-size:11px">UI：新对局弹窗档位按钮（data-ng-vp）默认 15、可选 10；想定卡显示「10/15 VP 获胜 · 且领先 5」；支援/回收舰卡 trait 显示「支援/回收舰：无原 VP 按 1」「被夺舰至少 1」；帮助 68 节；key <code>xinghai.content.v60</code>（旧 v59 及更早按旧档）；v0.59 节保留史实。</p>'
    );

    sec('v61', 'ship', '六十九、v0.61（历史）：帝国驱逐舰（重型鱼雷/舰炮/近防炮 · 永警戒 · 击沉1VP）· 抵近射击 ≤5 格命中 +30 · 轨道/联动轨道 +1 驱逐舰 +2 裂星炮船 · key v61',
      '<p class="help-callout"><b>v0.62 已更新</b>：联动战区 2 个机动步兵班站位调整到中央指挥枢纽 (21,15) 与东侧补给站 (30,24)（散兵线/前置占点）；AI 采用 <b>c1 平衡</b>（第三轮定稿；4seed 48/32、seed26 12/8、AngelKills 70→66）；无新单位/技能/数值，详见「七十、v0.62」。</p>' +
      '<p><b>v0.61（帝国驱逐舰 / 抵近射击）</b>：<b>① 新单位「驱逐舰」</b>（<code>concord_destroyer</code>）：HP <b>64</b> / 盾 <b>32</b> / 甲 <b>3</b> / 闪 <b>15</b> / 移 <b>9</b> / 轨道力 <b>2</b> / 击沉 <b>1 VP</b> / 占格 <b>4</b> / <b>永警戒</b>（alwaysOverwatch）。武器：<b>重型鱼雷</b> r14 / <b>42 伤</b> / <b>40% 命中</b> / <b>弹药 2</b> / <b>导弹</b>（可被「刀劈导弹」：直击 0、仅吃范围）/ <b>溅射 4</b> / <b>抵近 ≤5 格命中 +30</b>；<b>舰炮</b> r12 / 16 伤 / 65% / min 3；<b>近防炮</b> 10×6 / r3 / 65% / 对地空太 / CIWS。<b>② 抵近射击</b>（<code>closeRangeAccuracy:{range,bonus}</code>）：按目标占格最近距离判断，<b>≤5 格命中 +30</b>；武器卡写「抵近射击：≤5 格命中 +30」；目标行显示「抵近 +30（已生效）」或「抵近 +30（未生效）」，命中率/预览已计入；与 steadyAim（稳态射击）、angelBane（圣裁）等叠加；不破坏导弹/刀劈提示。<b>③ 为什么能驱赶占点船</b>：驱逐舰占 4 格、耐久 64/32/甲 3，配永警戒与 2 发重型鱼雷（抵近 ≤5 格：武器基础命中 40%→70%；最终命中仍按目标闪避/舰船对太空 +10 结算，对裂星炮船预览 50%）；占点船多为大型舰/运输船，进入其 14 格与 ≤5 格抵近圈会吃高伤鱼雷/舰炮（溅射还可打占点格周围），配合炮船/巡洋舰可把占点船赶出据点或直接击沉（击沉 +1VP 来自舰船 VP 规则）。<b>④ 轨道编成变化</b>：想定3「轨道」与想定4「联动」的轨道战场<b>各 +1 驱逐舰、各 +2 裂星炮船</b>（炮船增多；驱逐舰自带轨道力 2）。</p>' +
      '<p><b>重盾冲撞击退 2 格（v0.61）</b>：铁壁突击兵「重盾冲撞」命中且目标存活后，把目标沿「攻击者 → 目标」方向推 <b>2 格</b>（运行时 <code>knockback=2</code>）；遇阻（单位 / 不可通行地形）或地图边缘 → <b>尽量推</b>（能推几格算几格；完全受阻则不动）；<b>不推自动炮塔 / 设施</b>，<b>不触发警戒 / 纠缠</b>；可把占点单位推离据点；日志【击退】。武器卡显示「击退 2 格」+ 规则说明；目标行标「击退 2 格」（炮塔/设施目标不标）。</p>' +
      '<p><b>合成人近战不限次数（v0.61）</b>：<b>铁壁「重盾冲撞 / 近身格斗」、灵能者 / 工程师「近身格斗」、天使（原本已无限）</b>的近战 / range≤1 武器运行时 <code>unlimited=true</code>：<b>同一激活内可连续使用</b>（不再占 <code>weaponUsed</code>），<b>但每次仍按武器卡消耗 AP</b>（AP 用完仍不能打）；<b>机器人（apex_robot）的「纠缠」不是合成人近战，仍为单次</b>；其他远程武器仍受 weaponUsed / 弹药限制。UI 单位卡的近战武器显示「无限」chip + 说明。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>v0.61 当前</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>驱逐舰</b></td><td class="num">HP64 / 盾32 / 甲3 / 闪15 / 移9 / 轨道力2 / 4格 / 永警戒 / 击沉1VP</td><td>concord_destroyer；轨道与联动轨道各 +1</td></tr>' +
      '<tr><td><b>重型鱼雷</b></td><td class="num">r14 / 42伤 / 40% / 弹药2 / 导弹 / 溅射4 / 抵近≤5 +30</td><td>可被刀劈（直击 0、仅范围）；2 发；抵近 ≤5 格武器基础 40%→70%，最终仍按目标闪避/舰船+10 结算（对裂星炮船预览 50%）</td></tr>' +
      '<tr><td><b>舰炮 / 近防炮</b></td><td class="num">舰炮 r12 16/65% min3；近防炮 10×6 r3 65% 对地空太 CIWS</td><td>近防炮永警戒/CIWS 可用</td></tr>' +
      '<tr><td><b>抵近射击</b></td><td class="num">通用自动：range=max(1,round(射程/4))，bonus=clamp(round(20−(基础命中−40)×10/60),10,20)；显式优先（驱逐舰 +30/5）</td><td>非间射/非近战/射程&gt;1/无最小射程自动；目标行「已生效/未生效」+「自动/自定义」；已计入命中率/预览；可与 steadyAim/圣裁叠加</td></tr>' +
      '<tr><td><b>轨道编成</b></td><td class="num">轨道 +1 驱逐舰 +2 裂星炮船；联动轨道 +1 驱逐舰 +2 裂星炮船</td><td>驱逐舰轨道力 2；炮船数量增加</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：单位卡自动显示驱逐舰面板/武器/永警戒；重型鱼雷行显示导弹/弹药/溅射/抵近射击；目标列「抵近 +30（已生效/未生效）」；编辑器武器表单可编辑抵近射程/命中加成（留空不写空字段）；帮助 69 节；key <code>xinghai.content.v61</code>（旧 v60 及更早按旧档）；v0.60 节保留史实。</p>'
    );

    sec('v62', 'move', '七十、v0.62（历史）：联动战区 2 个机动步兵班改散兵线站位（(26,10)→(21,15) 中央指挥枢纽；(28,18)→(30,24) 东侧补给站）· AI c1 平衡（4seed 48/32、seed26 12/8、AngelKills 70→66）· 无新单位/技能/数值 · key v62',
      '<p class="help-callout"><b>v0.63 已更新</b>：新增想定「联动 · 异界交汇」（<code>crossover</code>）支持<b>选择双方阵营</b>；新增阵营<b>天堂航空</b>（2 单位 2 技能）；联动 = 与别的世界观交汇，不是三线联动。详见「七十一、v0.63」。</p>' +
      '<p><b>v0.62（联动散兵线站位 / AI 平衡）</b>：<b>① 联动战区 2 个机动步兵班站位调整</b>：<code>(26,10) → (21,15)</code>（中央指挥枢纽 / hub）、<code>(28,18) → (30,24)</code>（东侧补给站 / mid_depot）——两个班改为<b>散兵线/前置占点</b>站位，更靠近中央与东侧目标，便于帝国步兵提前建立占点与交叉支援；除此之外<b>无新单位、无新技能、无数值改动</b>（units 34 / abilities 26 / 想定 5 不变）。<b>② AI 采用 c1 平衡（第三轮定稿）</b>：4 seed 合计 <b>48 / 32</b>；seed26 <b>12 / 8</b>；<b>AngelKills 70→66</b>（80 局）；步枪兵占点率 <b>86.3%</b>（站位调整后步兵占点/占线表现更稳定；具体数据为平衡测试摘要）；<b>历史对照</b>：Round 2 的 cand4 为 4 seed <b>49 / 31</b>（已由 c1 取代）。<b>③ 旧规则全部保留</b>：v0.61 帝国驱逐舰/重型鱼雷（2 发、导弹可被刀劈、抵近 40%→70% 基础、最终按闪避/舰船+10 结算）、通用自动抵近、合成人近战不限次数（机器人纠缠仍单次）、重盾冲撞击退 2 格等。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>v0.62 当前</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>联动战区步兵班</b></td><td class="num">(21,15) 中央指挥枢纽 / (30,24) 东侧补给站</td><td>原 (26,10) / (28,18)；散兵线前置占点；仅站位改动</td></tr>' +
      '<tr><td><b>AI 平衡</b></td><td class="num">c1（第三轮定稿）；4seed 48/32；seed26 12/8；AngelKills 70→66（80局）；步枪占点 86.3%</td><td>Round 2 cand4 49/31 为历史对照；无单位/技能/数值改动</td></tr>' +
      '<tr><td><b>编成/内容</b></td><td class="num">units 34 / abilities 26 / 想定 5</td><td>与 v0.61 相同；无新单位/技能/数值</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：新对局弹窗只显示想定基本信息（不再显示长想定描述和双方长简报），切换想定/对局方式/AI 风格/胜利点档位时保持当前滚动位置；首页/旧档/编辑器旧版提示 v0.62 摘要；帮助 70 节；key <code>xinghai.content.v62</code>（旧 v61 及更早按旧档）；v0.61 节保留史实。</p>'
    );

    sec('v63', 'layers', '七十一、v0.63（历史）：想定「联动 · 异界交汇」双方阵营选择（黑棱/高萌/天堂航空）· 新阵营天堂航空（2 单位 2 技能）· 联动=异界交汇 · key v63',
      '<p class="help-callout"><b>v0.64 已更新</b>：新阵营<b>天堂铁路</b>（railway；铁道兵 / 安妮 / 8号、35号、52号）；crossover 双方阵营可选 <b>4 方</b>；详见「七十二、v0.64」。</p>' +
      '<p class="help-callout"><b>v0.67 已更新</b>：瞬移弹改为<b>射程 2</b>（须抵近，比航空步枪 8 更短）且<b>受步兵单发上限影响</b>（通常 5 则 12 伤截为 5）；52 的可魅惑目标排除<b>指挥车 / 拟造圣骑 / 陆行巡洋舰</b>（三单位本身不受魅惑）。详见「七十五、v0.67」。</p>' +
      '<p class="help-callout"><b>v0.68 已更新</b>：瞬移弹伤害 8→<b>12</b>（对步兵仍受单发上限截断，如通常 5 则 12 伤截为 5）；技能编辑器扩展为 21 effect / 6 target / 原始 JSON。详见「七十六、v0.68」。</p>' +
      '<p><b>v0.63（双方阵营选择 / 天堂航空）</b>：<b>① 新想定「联动 · 异界交汇」</b>（<code>crossover</code>，战术单战场 <code>crossroads</code>，24×16）：这里的<b>联动 = 与别的世界观交汇</b>（不是三条战线的联动）；接入方式是在想定里新增<b>「选择双方阵营」</b>——新对局中会显示两个阵营选择器，从<b>黑棱帝国 / 高萌联合体 / 天堂航空</b>中为左右两方各选一个，默认 <b>天堂航空（左 · A） vs 黑棱帝国（右 · B）</b>；<b>不能选相同阵营</b>（点到对方已占用的阵营会自动交换左右）。<b>② 人机</b>：标题「我方阵营（左 · A · 你）」与「敌方阵营（右 · B · AI）」，玩家执 A；<b>热座</b>：「左侧阵营 / 右侧阵营」，双方都由你操作；<b>观战</b>：A / B 两行 AI 风格，双方 AI 操作；AI 风格行也按此显示。<b>③ 信息与呈现</b>：想定卡的回合 / VP / 起始 CP / 预备队按当前选择的两方显示；对局内顶栏 VP/CP、行动方药丸、双方名称、预备队、轨道制权、据点控制标签/颜色、日志、胜利结算全部按双方（<code>state.sides</code>）泛化；<b>天堂航空</b>（短名「天堂」）使用琥珀金主题（<code>#f59e0b / #fde68a</code>），与黑棱蓝、高萌粉区分。<b>④ 指挥链</b>：天堂航空不设指挥链；<code>heaven vs concord</code> 仍显示帝国指挥链；<code>heaven vs apex</code> 无黑棱帝国 → 显示「本局无指挥链」（高萌不设指挥链、无旗舰损失）。<b>⑤ 编成</b>：<code>units 36 / abilities 28 / 想定 6</code>；新单位 <code>heaven_aviator</code>、<code>heaven_fengzhongru</code>，新技能 <code>heaven_blink</code>、<code>heaven_teleport_shot</code>；无预备队。<b>⑥ 其他</b>：编辑器阵营分组/单位阵营下拉加入天堂航空；场景概览按三方显示起始 CP / AI 默认风格 / 单位计数 / 预备队；<b>批次与在线</b>仍为旧双方逻辑，批次下拉已排除带 <code>factionSelect</code> 的想定（在线部分由站点另行处理）；固定想定（其余 5 个）保持原有单方选择与 <code>data-ng-side</code> 行为。</p>' +
      '<table class="help-table"><thead><tr><th>项目</th><th>v0.63 当前</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td><b>新想定</b></td><td class="num">crossover · 联动 · 异界交汇 · tactical · crossroads 24×16</td><td>factionSelect options: concord/apex/heaven；default: [heaven, concord]；单战场、无预备队</td></tr>' +
      '<tr><td><b>天堂航空</b></td><td class="num">heaven · 天堂航空（短名 天堂）· 琥珀金</td><td>heaven_aviator / heaven_fengzhongru；heaven_blink / heaven_teleport_shot；不设指挥链</td></tr>' +
      '<tr><td><b>选择器</b></td><td class="num">data-ng-faction=a/b + data-faction-value；拒绝镜像（自动交换）</td><td>AI：我方 A / 敌方 B；热座：左 A / 右 B；观战：A/B 两行 AI 风格；固定想定仍 data-ng-side</td></tr>' +
      '<tr><td><b>内容规模</b></td><td class="num">units 36 / abilities 28 / 想定 6</td><td>相对 v0.62：+2 单位、+2 技能、+1 想定</td></tr>' +
      '<tr><td><b>批次 / 在线</b></td><td class="num">暂不支持 crossover（旧双方逻辑）</td><td>批次下拉排除 factionSelect；在线列表/默认想定同步排除（站点侧处理）</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：key <code>xinghai.content.v63</code>（旧 v62 及更早按旧档）；帮助 71 节；v0.62 节保留史实。</p>'
    );

    sec('v64', 'flag', '七十二、v0.64（历史）：天堂铁路（铁道兵锁血 / 安妮 8号·35号·52号 / 环轨·护甲·魅惑·冲锋悬赏）· crossover 4 阵营选择 · key v64',
      '<p class="help-callout"><b>v0.65 已更新</b>：联动「异界交汇」改为 <b>5 个目标点</b>（中央信标 2 分 + 四角前哨各 1 分 = 每轮 6 分；仍 8 VP / 6 轮）；高萌联合体全员免疫 52 魅惑（合成人 / 机器人；预览自动排除）。详见「七十三、v0.65」。</p>' +
      '<p class="help-callout"><b>v0.66 已更新</b>：8号 / 35号 / 52号 技能卡去掉重复说明（desc 已完整），52 只保留运行时短条（可魅惑 N 个目标 / 被反制原因）；52 反制修订为：附近敌方指挥车 / 拟造圣骑 / 陆行巡洋舰（<b>无需被激光锁定</b>）或安妮本人被轨道激光锁定 → 魅惑无效。详见「七十四、v0.66」。</p>' +
      '<p><b>v0.64（天堂铁路 / 4 阵营选择）</b>：<b>① 新阵营「天堂铁路」</b>（<code>railway</code>，短名「铁路」，紫罗兰主题 <code>#a855f7 / #ede9fe</code>）：新想定「联动 · 异界交汇」的双方阵营可选 <b>黑棱帝国 / 高萌联合体 / 天堂航空 / 天堂铁路</b>（4 选 1，仍不可镜像；默认仍 <b>天堂航空（A） vs 黑棱帝国（B）</b>）；编成 <code>units 38 / abilities 31 / 想定 6</code>，crossover 的 railway 每方 6 单位；无预备队。<b>② 铁道兵</b>（<code>railway_soldier</code>）：HP <b>22</b> / 甲 <b>3</b> / 闪 <b>5</b> / 移 <b>6</b> / AP <b>2</b> / 占格 <b>7</b>（与主战坦克同 7 格 footprint）/ 步兵班组（吃步兵 cap 5、可占点）；武器「航空步枪」<b>10 发 × 2 伤 / 60% / 射程 8</b>；新字段 <code>lockBlood</code>（被动）：首次受到致命伤后 <b>HP 永久锁定 1</b>、不会死，触发后武器变为 <b>每发 1 伤 / 射程 3</b>（运行时 <code>u.lockBloodActive</code>）；单位卡显示「锁血（被动）」与「锁血已触发 · HP 锁定 1 · 每发 1 伤 / 射程 3」，武器卡/预览随运行时武器自动更新（不会显示能一击杀）。<b>③ 安妮</b>（<code>railway_annie</code>，<code>unique</code> 唯一英雄）：HP <b>28</b> / 甲 3 / 闪 10 / 移 8 / AP 3；武器自卫手枪；三技能：</p>' +
      '<ul>' +
      '<li><b>8号</b>（<code>railway_train8</code>，<code>effect:trainRing</code>）：<b>1 AP / 0 CP / 冷却 2 / 半径 4 / 8 伤 / 持续至第 N+2 轮</b>；以安妮为中心、恰好 4 格的环形轨道；<b>施放时立即</b>对占格碰到环轨的所有单位（<b>敌我皆伤</b>）造成 8 伤；持续期间任何单位移动到环轨上（占格任意一格）立刻再受 8 伤；<code>state.rings</code> 条目 <code>{ownerUid,side,radius,damage,untilRound}</code>；地图紫色环轨高亮（<code>.hl-train</code>，每帧按安妮当前占格重算，安妮死亡/过期消失）；按钮「使用」。</li>' +
      '<li><b>35号</b>（<code>railway_umbrella35</code>，<code>effect:umbrella</code>）：<b>1 AP / 0 CP / 冷却 4 / 护甲 +20 / 立即回 10 HP / 高防中每轮回 6 HP / 至第 N+2 轮</b>；<b>灵能攻击</b>（天使之羽与拟造圣骑的全部攻击、星火术）<b>无视所有技能护甲</b>、按基础护甲结算；安妮没有魔抗；单位卡有效护甲显示如 <b>3（+20）= 23</b>，并显示「高防 +20 / 回血 +6 至第 N 轮」；按钮「使用」。</li>' +
      '<li><b>52号</b>（<code>railway_sermon52</code>，<code>effect:sermon</code>）：<b>2 AP / 0 CP / 冷却 5 / 半径 3 / 固定至第 N+2 轮（移动力 0）/ 护甲 +8</b>；向附近 3 格内可被控制的敌方单位（建筑/自动炮塔等结构除外）传教魅惑 1 回合：成功时目标临时改由安妮一方控制、当轮已结束行动，至第 N+1 轮结束归还（单位卡显示「被魅惑（来自安妮，至第 N 轮结束）」+ 原阵营名；地图侧色变铁路色）；<b>反制</b>：施放时安妮自己被轨道激光锁定，或附近 3 格内有敌方指挥车 / 拟造圣骑 / 陆行巡洋舰（<b>不需要被激光锁定</b>）→ 魅惑无效；至第 N+1 轮结束，敌方步兵从抵近射击范围外冲入范围得 <b>+1 VP</b>、达到相邻格（从 >1 格到 ≤1 格）再 <b>+1 VP</b>（每个步兵每次各项至多 1 次，VP 给冲锋步兵一方）；技能卡用 <code>WG.getSermonPreview</code> 显示「可魅惑 N 个目标」或「魅惑会被反制（原因）」；按钮「使用」；<b>默认地图没有轨道激光</b>，安妮被激光锁定一项需在带轨道激光的想定/编辑器；指挥车 / 圣骑 / 陆巡在编成内即可反制（v0.66 修订）。</li>' +
      '</ul>' +
      '<p><b>④ UI/其他</b>：4 个阵营按钮在 A/B 两组与固定想定选择器（仅固定想定仍二选一）中显示，2×2 换行；镜像自动交换对 4 选项通用；<code>UI.sideName/Short/Class/Color/Bg</code> 支持 railway；编辑器阵营分组/下拉加 railway 并按 4 方显示场景概览；批次与在线继续排除 <code>factionSelect</code> 的 crossover（railway 只能通过 crossover 选）；帮助 72 节。</p>' +
      '<p class="dim" style="font-size:11px">UI：key <code>xinghai.content.v64</code>（旧 v63 及更早按旧档）；帮助 72 节；v0.63 节保留史实。</p>'
    );

    sec('v65', 'flag', '七十三、v0.65（历史）：联动「异界交汇」5 个目标点（中央信标 2 + 四角前哨各 1 = 每轮 6 分；仍 8VP/6轮）· 高萌全员免疫 52 魅惑（合成人/机器人；预览自动排除）· key v65',
      '<p class="help-callout"><b>v0.66 已更新</b>：52 反制规则修订（附近敌方指挥车 / 拟造圣骑 / 陆行巡洋舰无需被激光锁定，或安妮本人被激光锁定 → 魅惑无效）；8号 / 35号 / 52号 技能卡去掉重复说明；详见「七十四、v0.66」。</p>' +
      '<p><b>v0.65（联动 5 目标点 / 高萌免疫魅惑）</b>：<b>① 联动「异界交汇」改为 5 个目标点</b>：<b>中央信标 (12,8) 2 VP</b>；四角前哨 <b>西北前哨 (7,3)</b>、<b>东北前哨 (17,3)</b>、<b>西南前哨 (7,12)</b>、<b>东南前哨 (17,12)</b> 各 <b>1 VP</b>；共 <b>5 个目标点、每轮合计 6 分</b>（占领规则不变：轮末据点格仅一方单位则得分、争夺/无人不得分）；胜利条件仍 <b>8 VP / 6 轮</b>（<code>vpToWin=8</code>、<code>maxRounds=6</code>），无预备队、无轨道/战区层。场景卡与新对局信息会显示「5 个目标点 · 每轮共 6 分」及目标明细；地图上 5 个据点标记与占点/VP 显示按 <code>objectives</code> 自动生成。<b>② 高萌联合体全员免疫 52 号魅惑</b>：合成人与机器人（apex 全员）不能被 52 号魅惑；引擎 <code>getSermonPreview</code> 的 targets 自动排除 apex，技能卡「可魅惑 N 个目标」会自然更少；黑棱帝国 / 天堂航空 / 天堂铁路仍可被魅惑；不额外显示免疫 trait/横幅。52 反制规则见 v0.66 修订：附近敌方指挥车 / 拟造圣骑 / 陆行巡洋舰（<b>不需要被激光锁定</b>）或安妮本人被轨道激光锁定 → 魅惑无效；默认地图没有轨道激光，但指挥车等编成内即可反制。<b>③ 不变</b>：旧内容 / 旧想定、4 阵营选择（默认仍天堂航空 vs 黑棱帝国）、铁道兵锁血、安妮 8号/35号/52号、天堂航空/铁路主题等全部保留。</p>' +
      '<table class="help-table"><thead><tr><th>目标点</th><th>坐标</th><th>VP / 轮</th></tr></thead><tbody>' +
      '<tr><td><b>中央信标</b>（beacon）</td><td class="num">(12,8)</td><td class="num">2</td></tr>' +
      '<tr><td><b>西北前哨</b>（nw_post）</td><td class="num">(7,3)</td><td class="num">1</td></tr>' +
      '<tr><td><b>东北前哨</b>（ne_post）</td><td class="num">(17,3)</td><td class="num">1</td></tr>' +
      '<tr><td><b>西南前哨</b>（sw_post）</td><td class="num">(7,12)</td><td class="num">1</td></tr>' +
      '<tr><td><b>东南前哨</b>（se_post）</td><td class="num">(17,12)</td><td class="num">1</td></tr>' +
      '<tr><td><b>合计</b></td><td class="num">5 个目标点</td><td class="num"><b>6</b> / 轮</td></tr>' +
      '</tbody></table>' +
      '<p class="dim" style="font-size:11px">UI：key <code>xinghai.content.v65</code>（旧 v64 及更早静默忽略；首页/编辑器不显示旧内容横幅）；帮助 73 节；v0.64 节保留史实。</p>'
    );

    sec('v66', 'flag', '七十四、v0.66（历史）：8号/35号/52号技能卡去掉重复说明；52 只保留运行时短条（可魅惑 N / 被反制原因）；52 反制修订：附近敌方指挥车/圣骑/陆巡（无需被激光锁定）或安妮本人被激光锁定 → 魅惑无效 · key v66',
      '<p class="help-callout"><b>三单位本身免疫</b>：指挥车 / 拟造圣骑 / 陆行巡洋舰<b>本身也不受 52 魅惑</b>（目标列表排除；不只是反制）。<b>v0.67 已更新</b>：瞬移弹射程 2 且受步兵单发上限；52 目标排除三单位。详见「七十五、v0.67」。</p>' +
      '<p><b>v0.66（52 反制文案修订 / 技能卡去重）</b>：<b>① 技能卡去重</b>：8号、35号、52号 的技能描述（desc）已完整显示在技能名下方，因此移除 v0.64 追加的三块完整说明，避免同一段规则在卡片上出现两遍；52号只保留一行<b>运行时短条</b>：「可魅惑 N 个目标」或「魅惑会被反制（原因）」（由 <code>WG.getSermonPreview</code> 实时给出）。<b>② 52号反制规则修订</b>：施放时若<b>安妮本人正被轨道激光锁定</b>，或<b>附近 3 格内有敌方指挥车 / 拟造圣骑 / 陆行巡洋舰</b>，魅惑无效——后三者<b>不需要被轨道激光锁定</b>（此前文案误写为三者需被激光锁定）。反制仍触发冲锋悬赏：至第 N+1 轮结束，敌方步兵从抵近射击范围外冲入范围 +1 VP、到相邻格再 +1 VP（每个步兵每次各项至多 1 次，VP 给冲锋方）。<b>③ 不变</b>：高萌联合体全员免疫魅惑（合成人/机器人；预览自动排除 apex）、5 目标点、4 阵营选择、安妮 8号/35号/52号效果数值、铁道兵锁血等全部保留；<b>默认地图没有轨道激光</b>——安妮被激光锁定这一反制条件需带轨道激光的想定/编辑器，而指挥车/圣骑/陆巡在编成内即可反制。<b>④ key/帮助</b>：key <code>xinghai.content.v66</code>（旧 v65 及更早静默忽略、首页/编辑器无旧内容横幅）；帮助 74 节；v0.64/v0.65 旧节已同步修订并保留史实。</p>'
    );

    sec('v67', 'target', '七十五、v0.67（历史）：瞬移弹射程 2 + 受步兵单发上限（12 伤对步兵按单发上限截断，如通常 5 则截 5）；52 目标排除指挥车 / 拟造圣骑 / 陆行巡洋舰（三单位本身不受魅惑）· key v67',
      '<p class="help-callout"><b>v0.68 已更新</b>：瞬移弹伤害 8→<b>12</b>（对步兵仍受单发上限截断，如通常 5 则 12 伤截为 5）；技能编辑器扩展为全部 21 个 effect / 6 种目标类型 + 原始 JSON。详见「七十六、v0.68」。</p>' +
      '<p><b>v0.67（瞬移弹射程 / 52 三单位不受魅惑）</b>：<b>① 瞬移弹改为短射程</b>：射程从 16 改为 <b>2</b>——须抵达抵近射击的射程（比航空步枪正常射程 8 更短）；仍是 1 AP / 0 CP / 冷却 2 轮、<b>12 点 HP 伤害</b>，<b>无视护盾、护甲</b>；但<b>受步兵单发上限影响</b>：目标为步兵时按目标步兵单发上限截断（如通常 5 则 12 伤截为 5）；不造成压制、不触发范围伤害、不掷命中（必中）。UI 的射程/伤害/上限文案全部改为读取技能数据，不再写死 16 或「无视步兵上限」。</p>' +
      '<p><b>② 52 号三单位本身不受魅惑</b>：<b>指挥车 / 拟造圣骑 / 陆行巡洋舰</b>不仅会在安妮附近 3 格内反制 52（无需被激光锁定），它们<b>本身也不能被魅惑</b>——引擎可魅惑目标列表已排除这三类，<code>WG.getSermonPreview</code> 的「可魅惑 N 个目标」会自然不计它们；其余可被控制的敌方单位仍按原规则（高萌全员免疫；黑棱/天堂/铁路普通单位可被魅惑）。52 反制条件仍为：安妮本人正被轨道激光锁定，或附近 3 格内有敌方指挥车 / 拟造圣骑 / 陆行巡洋舰 → 魅惑无效并触发冲锋悬赏。</p>' +
      '<p class="dim" style="font-size:11px">UI：key <code>xinghai.content.v67</code>（旧 v66 及更早静默忽略；首页/编辑器无旧内容横幅）；帮助 75 节；v0.63/v0.66 节已加 v0.67 / 三单位本身免疫 callout；v0.64/v0.65 保留史实。</p>'
    );

    sec('v68', 'sliders', '七十六、v0.68（历史）：技能编辑器大扩展（全部 21 个 effect / 6 种目标类型 / 当前字段全可见可改 / 原始 JSON 应用与校验）· 瞬移弹伤害 8→12（对步兵仍 cap 5→5）· key v68',
      '<p class="help-callout"><b>v0.69 已更新</b>：工程师「战地抢修」（apex_field_repair，target unit / 射程 2 / 冷却 1 / 回 8 HP + 6 护盾 / 不耗充能；可修铁壁、机器人、妖灵/拦截者）；工程师充能 4 / 4；废物利用 1 格 / 上限 4；陆行巡洋舰免疫击退；精神干扰 / 断点破坏 / 废物利用的用户改动描述不再在技能卡重复；编辑器加 repair 与 knockbackImmune / repairable / vehicle。详见「七十七、v0.69」。</p>' +
      '<p><b>v0.68（技能编辑器扩展 / 瞬移弹伤害 12）</b>：<b>① 瞬移弹伤害 8→12</b>：1 AP / 0 CP / 冷却 2 轮、射程 2、无视护盾/护甲，<b>对步兵仍受单发上限截断</b>（如通常 5 则 12 伤截为 5）；不造成压制、不触发范围伤害、不掷命中（必中）；UI 描述/数值全部读内容，自动显示 12。此前 v0.63/v0.67 的 8 伤口径已更新为 12。<b>② 技能编辑器</b>：效果类型下拉现在包含当前全部 <b>21 个 effect</b>（strike / orbitalLaser / blink / heal / wreckPush / launchFighter / deployTurret / salvageCharge / salvageTurret / moveBoost / evasionBuff / rangeDebuff / markTarget / restoreAP / sabotage / boardShip / clearedShipStrike / trainRing / umbrella / sermon / teleportShot）；目标类型加入 <b>unit / ship / objective</b>（共 6 种）。<b>每个当前效果的字段都可见可改</b>（数值 / 文本 / 布尔 / 下拉 / 领域复选 / 按距离伤害；例如瞬移弹的 targetArena/range/targets/damage/ignoreShield/ignoreArmor，8号的 radius/damage/durationRounds/affects，35号的 armorBonus/heal/hpRegen/durationRounds，52号的 radius/armorBonus/durationRounds/charmDurationRounds/chargeBountyDurationRounds 等）；切换 effect 会自动配对目标类型（全部 21 种）。<b>③ 原始 JSON</b>：编辑器底部新增整段技能对象文本框 + 「应用 JSON」按钮；只在显式点击时生效，<code>JSON.parse</code> 校验并友好报错（解析失败 / 非对象 / 缺 name/effect 均不改动当前技能），应用时保留当前技能 id、可添加任意额外字段。<b>④ 不入带标签输入</b>：<code>friendlyFireWhen / bonusVs / requiresWreckToken / ignoreInfantryCap</code> 仍不显示为普通字段（旧测试要求），继续通过原始 JSON 编辑；<code>targets</code> 领域复选框与 <code>damageByDistance</code> 专用输入保留/新增处理；文本 / 数字 / 布尔 / select 的 input 与 change 路径都能落盘。<b>⑤ 其他</b>：key <code>xinghai.content.v68</code>（旧 v67 静默忽略；首页/编辑器无旧内容横幅）；帮助 76 节。</p>' +
      '<p class="dim" style="font-size:11px">UI：key <code>xinghai.content.v68</code>；帮助 76 节；v0.63 text callout / v0.67 节已同步 12 伤；v0.64/v0.65/v0.66 保留史实。</p>'
    );

    sec('v69', 'plus', '七十七、v0.69：工程师「战地抢修」（可修铁壁/机器人/妖灵/拦截者，回复 8 HP + 6 护盾，射程 2，不耗充能）· 工程师充能 4/4 · 废物利用 1 格/上限 4 · 陆行巡洋舰免疫击退 · 用户改动描述不重复 · 编辑器 repair/knockbackImmune/repairable/vehicle · key v69',
      '<p class="help-callout"><b>v0.70 已更新</b>：武器范围伤害改为「中心直击 + 周围每格按半径伤害；每个单位各自按自己命中率掷；多格叠加；中心未中仍结算」；一次性导弹巢 6 发逐发（每发中心直击 + 每发独立范围）；旧「重叠 +25%/格」「命中后溅射」「v0.69 只结算一次」作废；编辑器新增范围衰减系数 ⇄ 各半径伤害双向计算与拟合。详见「七十八、v0.70」。</p>' +
      '<p><b>v0.69（战地抢修 / 工程师充能 4/4 / 击退免疫）</b>：<b>① 新能力「战地抢修」</b>（<code>apex_field_repair</code>，<code>effect:repair</code>，<code>target:unit</code>，工程师专属）：<b>1 AP / 0 CP / 冷却 1 轮 / 射程 2</b>（同战场）；维修一个<b>友方受损目标</b>：恢复 <b>8 HP</b> 与 <b>6 护盾</b>（不超过上限）；<b>不耗充能</b>；只对 HP 或护盾未满的目标有效。<b>可抢修</b>：铁壁突击兵（<code>repairable:true</code>）、机器人（<code>robot:true</code>）、空中载具妖灵 / 拦截者（<code>vehicle:true</code>）；<b>不能修</b>舰船、建筑、其他步兵或工程师自己。UI 通过引擎 <code>getAbilityTargets</code> 返回的 <code>targetUid</code> 高亮/施放，技能卡、日志与效果名均识别 repair。</p>' +
      '<p><b>② 工程师与废物利用</b>：工程师（<code>apex_commander</code>）初始充能 <b>4 / 4</b>（上限 4）（卡/日志显示 4/4）；「废物利用」<b>射程 1 格</b>、每次 +1 充能、<b>上限 4</b>；布置炮塔仍消耗 1 充能。<b>③ 击退免疫</b>：陆行巡洋舰 <code>knockbackImmune:true</code>，不会被击退移动，结算日志显示「免疫击退」；单位卡显示免疫击退 / 可抢修 / 空中载具标签。<b>④ 描述不重复</b>：用户改动后的「精神干扰（灵能打击）/ 断点破坏 / 废物利用」完整 desc 已足够，技能卡不再追加重复长说明（chips/desc 保留）；其它旧说明仍保留。</p>' +
      '<p><b>⑤ 技能编辑器</b>：效果类型新增 <code>repair</code>（默认 target unit / range 2 / heal 8 / shield 6 / cooldown 1；全部字段可改）；单位编辑器可改 <code>knockbackImmune</code>（陆行巡洋舰）、<code>repairable</code>（铁壁）、<code>vehicle</code>（妖灵/拦截者），以及工程师 <code>initialCharges / maxCharges</code>；原始 JSON 保留。<b>⑥ 版本</b>：key <code>xinghai.content.v69</code>（旧 v68 及更早静默忽略、无旧内容横幅）；帮助 <b>77 节</b>；内容 38 单位 / 32 技能 / 6 想定。<b>⑦ 联动编成（inf6）</b>：联动新增 <b>6 个机动步兵班</b>——黑棱 <b>战区 18→21</b>（总 30→33）、<b>战术 9→12</b>（总 16→19）、轨道 19 不变；联动总 <b>65→71</b> 单位（战区 33 / 战术 19 / 轨道 19）。</p>'
    );

    sec('v70', 'target', '七十八、v0.70：武器范围伤害按格结算（中心直击 + 周围每格；每单位各自命中；多格叠加；中心未中仍结算）· 一次性导弹巢 6 发逐发（每发中心直击 + 每发独立范围）· 旧重叠+25%/命中后溅射作废 · 编辑器范围系数⇄半径双向计算与拟合',
      '<p class="help-callout"><b>v0.71 已更新</b>：天使之羽「透支灵能」扩展为<b>任意来源的致命伤害</b>均可自动发动（不再只限天使歼击炮）；每个独立 HP 伤害事件各判一次、可多次累计；护盾/护甲后判定、身体伤害减半四舍五入、下次 AP−2、闪避减半 1 回合；旧快照（无 overdrawOnLethal）仍只在天使歼击炮路径触发。详见「七十九、v0.71」。</p>' +
      '<p><b>v0.70（武器范围伤害 / 六发导弹巢 / 编辑器范围计算）</b>：<b>① 只改武器范围伤害</b>（技能 damageByDistance 不变）。半径 r=1..R 每格伤害由 <code>splashByRadius</code> 数组，或 <code>splashDecay</code>/<code>rules.splashDecayDefault</code> 从直击伤害 D 推导：<code>P[r]=max(0, floor(D − r×(系数/100)×D + ε))</code>。默认全局系数 <b>50%</b>（如 D10/R2 → 5/0；D10/R3/30% → 7/4/1）。</p>' +
      '<p><b>② 结算口径</b>：中心格只算直击（该发中心目标按自身命中率掷一次；命中才吃 D）；周围半径 1..R 每格按 P[r] 形成范围；<b>范围内每个单位</b>（含主目标若其占格也压到溅射格、友军、射手自己）用自己的命中率各自掷一次；<b>压到几格就叠加几格伤害</b>；<b>中心没中范围照算</b>；不造成压制、不吃步兵逐发上限、不再有「重叠每多 1 格 +25%」。</p>' +
      '<p><b>③ 一次性导弹巢（shots:6）</b>：<b>6 发逐发</b>——每发各掷一次中心直击（命中 20），并且每发都产生一套独立范围（半径1 15；压在周围的单位各自按自己命中率掷）。主目标为多格单位时：中心格吃直击，另外压到的半径1格每发范围命中时各吃 15（多格叠加）。6 发不是「6 次命中骰只结算一次直击+溅射」；导弹不拆多段。</p>' +
      '<p><b>④ 特殊规则</b>：广域护盾保持「每发中心直击整发全吞」特例，范围额外削盾仍用旧公式；刀劈导弹中心直击为 0，范围照常；同格自伤/误伤每整次攻击只判一次；一次攻击只耗一次弹药/冷却，压制/纠缠/击退等仍只在中心至少命中一次时触发。</p>' +
      '<p><b>⑤ 编辑器</b>：武器范围改为两栏 + 中间「计算」——左<b>衰减系数</b>（<code>splashDecay</code>，如 30%、25%*x、20%+10%*x；空=全局默认）、右<b>各半径伤害</b>（<code>splashByRadius</code>，<code>/</code> 或 <code>,</code> 分隔）。<b>按最后编辑的一侧决定方向</b>：系数→各半径（按当前半径 R 与直击 D 计算）；列表→拟合常数/一次/二次（优先最低次），成功回填系数，拟合不出则系数留空不显示；<b>只有点击「计算」才生效</b>，非法输入提示且不破坏数据；同步 <code>splash</code>（=半径1）与 <code>splashRadius</code>。示例：D10/R3/30% → 7/4/1；7/4/1 → 30%；D10/R2/50% → 5/0。规则页可改 <code>rules.splashDecayDefault</code>（默认 50%）；已有数组（如导弹 [15]、星火术 [12,12]）不丢，并尝试拟合回显系数。</p>' +
      '<p><b>⑥ 版本</b>：key <code>xinghai.content.v70</code>（旧 v69 及更早静默忽略、无旧内容横幅）；帮助 <b>78 节</b>；旧 v0.32/v0.42/v0.69 节已加历史/callout，旧口径不用于当前。</p>'
    );

    sec('v71', 'zap', '七十九、v0.71：天使之羽「透支灵能」扩展到任意致命伤害（任意来源；每致命事件一次、可多次累计；护盾/护甲后判定；身体减半四舍五入；AP−2 / 闪避减半 1 回合；仍可能死亡）· 旧快照仍只在 AK 路径触发 · 编辑器 overdrawOnLethal',
      '<p class="help-callout"><b>v0.72 已更新</b>：新增<b>太空阻挡</b>（轨道/太空层：攻击者→目标锚点连线经过其他战舰/舰骸 → 不可攻击；旧“穿骸 −40”作废）与<b>天使之羽分次激活</b>（保留剩余 AP 暂存待命，先激活另一支己方单位，之后再次激活她；其他单位仍一次用完）；另含电脑方不再自毁己方据点/不再空耗移动。详见「八十、v0.72」。</p>' +
      '<p><b>v0.71（透支灵能：任意致命伤害）</b>：<b>① 触发范围</b>：天使之羽（单位字段 <code>overdrawOnLethal:true</code>）在<b>任意来源</b>的伤害中，扣完护盾/护甲后，若本次 HP 伤害会使 HP 降到 <b>0 或以下</b>，就自动发动透支——不再只限天使歼击炮；武器直击/多段每段、范围伤害（v0.70 按格范围每发每单位）、轨道轰炸/激光、陨星/坠舰、战略支援、环形列车/瞬移弹等技能伤害、同格误伤/自伤都算。</p>' +
      '<p><b>② 次数与代价</b>：<b>每个独立 HP 伤害事件</b>各自判断、各触发一次；同一攻击可多次触发（如直击+自溅射、连续两段都致命）；每次触发：本次身体伤害 <b>减半（<code>Math.round(hpLoss/2)</code> 四舍五入）</b>、<b>下次行动 AP −2</b>（<code>nextApPenalty</code> 累加，最低 0）、<b>闪避减半 1 回合</b>（至本轮+1，轨道规避同用）。这是「伤害减半」不是锁血/免死：减半后若仍足以打到 0，目标仍死亡；护盾/护甲/过载顺序不变，本次 <code>shieldDamage</code> 不变，<code>hpDamage</code> 记减半后实际伤害（另记 <code>overdrawRawHpLoss</code> 供审计）。</p>' +
      '<p><b>③ 天使歼击炮</b>：护盾过载规则不变（伤害 &gt; 剩余护盾/2 → 盾→0；身体 = 伤害 − 盾/2、不扣甲）；过载后的身体伤害若致死同样触发透支（现在任意致命伤害也触发）。<b>旧快照</b>（v0.70 及更早、没有 <code>overdrawOnLethal</code>）保持旧口径：只有天使歼击炮路径触发，避免改写旧存档/旧测试。</p>' +
      '<p><b>④ UI</b>：单位卡显示「透支灵能（v0.71：任意致命伤害）」与「透支保命 · 任意致命伤害」chip，并保留 AP−2/闪避减半 chip；目标列表对带 <code>overdrawOnLethal</code> 的目标显示「透支保命 · 任意致命」tag（tooltip 说明不是只限 AK）；天使歼击预览继续给 overload/wouldOverdraw/bodyAfterOverdraw 精确字段；编辑器单位特殊特性区新增「致命伤自动透支（overdrawOnLethal，v0.71）」开关（默认 false，保存/读回/未知字段保留）。</p>' +
      '<p><b>⑤ 版本</b>：key <code>xinghai.content.v71</code>（旧 v70 及更早静默忽略、无旧内容横幅）；帮助 <b>79 节</b>；旧 v0.8/v0.70 已加 v0.71 callout。</p>'
    );

    sec('v72', 'orbit', '八十、v0.72：太空阻挡（仅轨道/太空层；其他战舰/舰骸挡锚点连线；原穿骸−40→不可攻击）· 天使之羽分次激活（暂存待命保留 AP、先激活另一支己方单位、之后再次激活；其他单位一次用完）· 电脑方不再自毁己方据点/不空耗移动',
      '<p class="help-callout"><b>v0.73 已更新</b>：天使歼击炮（两型）射界 60°、不可警戒、转向命中 −30；陆地天使歼击炮车改为「瞄准（1AP/0CP，+40，目标需在射界/射程/视线内）→ 发射（1AP）」并在转向/移动/目标离开射界/目标被毁时失效；太空天使歼击舰无瞄准流程；新增误击（<code>rules.strayFire</code>）：未命中弹沿延长线误伤最近战舰，日志 <b>【误击】</b>。详见「八十一、v0.73」。</p>' +
      '<p><b>v0.72（太空阻挡 / 分次激活 / 电脑方修复）</b>：<b>① 太空阻挡</b>：仅<b>轨道/太空层</b>（arena type orbit/space）且 <code>rules.spaceBlocking:true</code> 时启用，适用于<b>所有武器攻击</b>（主动/警戒/自动炮塔等，含天使、战舰、太空战机）。取攻击者锚点到目标锚点的 <code>hexLine</code>（不含两端锚点）；经过除攻击者/目标外的<b>任何战舰单位</b>（<code>ship:true</code>，含航母/巡洋/护卫/驱逐/天谴者/天使歼击舰/裂星炮船/缴获舰，不论敌我/是否清空）或<b>舰骸</b>（pendingWrecks 占格 / wreck 地形）→ 该攻击被<b>阻挡</b>，目标不可选/不可命中；不掷骰、不耗弹药/冷却/AP、不产生压制/范围等。贴脸/相邻（中间无格）不受阻挡；太空战机/天使/普通合成人/炮塔/设施不是战舰、不作阻挡物，但他们的攻击同样受阻挡。旧 v0.44「穿骸 −40」在 v0.72 内容中改为不可攻击；旧快照（无 spaceBlocking）仍保留 −40。</p>' +
      '<p><b>② 天使之羽分次激活</b>：只有带 <code>splitActivation:true</code> 的单位（当前仅天使之羽）可把本阶段一次激活分成两次；其他单位仍只能激活一次、必须一次用完。流程：开始激活并至少执行一个行动后，若仍有剩余 AP、本阶段未用过分次、且当前阶段还有另一支可激活己方单位 → 可点「<b>暂存待命（保留 AP）</b>」；不结束激活、不换边；AP/位置/朝向/已用武器与技能/开足马力额外 AP 全部保留；标记本阶段已用分次（<code>splitUsed</code>）。暂存后不能立刻再选她，下一支必须激活另一支己方单位（其结束后才换对方）；之后己方回合可再次激活她（用保留 AP），本阶段最多两次，不能再次暂存。无其他可激活单位/无剩余 AP/已用分次/转场连续行动中 → 不能暂存（按钮禁用并显示原因）。未用完 AP 在阶段结束/最终结束激活时作废；阶段结束清空分次状态。旧内容无 splitActivation：仍按旧行为。</p>' +
      '<p><b>③ 一次激活规则</b>：v0.72 内容启用 <code>rules.activationLock:true</code>（编辑器规则页可改），普通单位一次激活用完；只有天使之羽可暂存分两次；旧内容缺省 false → 保持旧行为（可切换）。<b>④ UI</b>：当前激活的 Angel 卡显示「暂存待命（保留 AP）」按钮（仅 Angel；其他单位无此按钮）；点击后提示 AP 已保留、请先激活另一支己方单位，并清除选中/刷新待命列表；暂存后待命列表不含她、其他单位可选；选中非当前激活单位显示「当前正在激活 X」，不可行动；结束行动只对当前激活；暂存后她再次激活时不再显示暂存；编辑器特殊特性区新增「可分次激活（splitActivation，v0.72）」开关，规则页新增「太空阻挡（spaceBlocking）」开关（默认/当前 true；旧内容 false）。</p>' +
      '<p><b>⑤ 电脑方修复</b>：不再破坏己方（Apex）稳控据点（自毁）；不再为用完开足马力额外 AP 做无意义残值移动/来回空转；工程师优先保证击杀后能上点，保留有效移动 AP；同一次激活内无新事件不做原路折返。</p>' +
      '<p><b>⑥ 版本</b>：key <code>xinghai.content.v72</code>（旧 v71 及更早静默忽略、无旧内容横幅）；帮助 <b>80 节</b>；旧 v0.71/v0.44 已加 v0.72 callout。</p>'
    );


    sec('v73', 'target', '八十一、v0.73：天使歼击炮（射界60°/不可警戒/转向−30；陆地炮车瞄准1AP+发射1AP、瞄准+40、失效/消耗；太空歼击舰无瞄准）· 误击（未命中弹沿延长线误伤最近战舰，日志【误击】）· 编辑器 noOverwatch/turnPenalty/aim/strayFire',
      '<p class="help-callout"><b>v0.74 已更新</b>：联动想定新增<b>运输舰任务</b>——第2回合黑棱运输舰从轨道上边缘距黑棱侧 3 格（36,0）出现、向下边缘行驶；AP0 但每阶段一次免费移动（move 12，两次可到下边缘）；抵达下边缘即撤离并给黑棱战区增援 2 机动步兵班 + 2 重武器班；高萌击沉得 1VP，跳帮夺走并驶离轨道再得 3VP；第5回合支援不回收运输舰。详见「八十二、v0.74」。</p>' +
      '<p><b>v0.73（天使歼击炮 / 误击）</b>：<b>① 两型天使歼击炮通用</b>：射界 <b>60°</b>（原 120°）；<b>不能警戒射击</b>（<code>noOverwatch</code>：不参与警戒准备/自动警戒；同单位其他武器仍可警戒）；<b>转向命中 −30</b>（<code>turnPenalty:30</code>；只作用这件武器，普通转向 −15 不连带）。天使歼击舰命中 70 不变，<b>不需要瞄准流程</b>，保留原射界/弹药/冷却/最小射程/AP 规则。陆地「天使歼击炮车」基础命中 <b>65→25（−40）</b>，通过<b>瞄准 +40</b>回到 65。</p>' +
      '<p><b>② 陆地炮车瞄准→发射</b>：<b>瞄准（<code>angel_hunter_aim</code>，1 AP / 0 CP）</b>：目标必须是当前天使歼击炮可打的同一战场地面目标（在 60° 射界内、在射程内、有视线、未上跳帮）；瞄准本身不转向、不改朝向。瞄准成功后对该目标的<b>下一次天使歼击炮开火命中 +40</b>（跨回合保留）；<b>转向/移动（含强制）/目标离开 60° 射界（即使回来）/目标被毁或离场</b> → 立刻失效，需重新瞄准；<b>发射天使歼击炮后无论是否命中/是否原目标即消耗</b>；只打自卫机枪不消耗；目标暂时离开射程但仍在射界内不失效（开火时仍需在射程内）。瞄准 +40、稳定射击、转向 −30 等按正常顺序相加夹取 5~95。炮车通常 2 AP＝瞄准 1 AP + 发射 1 AP；UI 可用「瞄准」能力选目标（沿用能力目标选择/高亮），单位卡显示是否已瞄准、目标与 +40 状态、失效/消耗原因。太空天使歼击舰没有瞄准按钮。</p>' +
      '<p><b>③ 误击（<code>rules.strayFire</code>，v0.73 新内容启用；旧内容无该字段不触发）</b>：一次直瞄、非近战武器攻击结算后只要有<b>未命中的弹</b>（多段/多武器按未命中发数各掷；刀劈/广域全吞等“命中为真”不算），沿“攻击者锚点→原目标锚点”的延长线，在原目标后方<b>最多 4 格且仍在该武器射程内</b>的战舰（<code>ship:true</code> + 陆行巡洋舰，敌我皆可、不含攻击者/原目标）中取<b>最近一艘</b>；每发未命中弹各掷一次，命中率＝该武器对误击目标的正常命中率 <b>−10</b>（不计瞄准 +40、不做射界检查）；命中按单发正常直击伤害结算（盾/甲照常），<b>不结算范围/压制/天使歼击炮过载/透支/命中后附加效果</b>；误击击沉战舰的击沉 VP 归其<b>对手</b>；不耗额外 AP/弹药/冷却、不递归；日志带 <b>【误击】</b>。目标列表/武器说明提示“未命中会沿延长线误伤最近战舰”；编辑器规则页 <code>strayFire</code> 开关。旧“穿骸−40/同格误伤”等其它规则不变。</p>' +
      '<p><b>④ 编辑器</b>：武器可改 <code>noOverwatch</code>、<code>turnPenalty</code>；能力效果类型新增 <code>aim</code>（瞄准）；规则页新增 <code>strayFire</code> 开关；保存/读回/旧内容兼容。</p>' +
      '<p><b>⑤ 版本</b>：key <code>xinghai.content.v73</code>（旧 v72 及更早静默忽略、无旧内容横幅）；帮助 <b>81 节</b>；旧 v0.72 已加 v0.73 callout。</p>'
    );

    sec('v74', 'target', '八十二、v0.74：运输舰任务（联动想定轨道；第2回合出现/上边缘距黑棱侧3格；AP0 每阶段一次免费移动；下边缘撤离→黑棱战区增援 2 机动步兵班+2 重武器班；击沉 1VP；跳帮夺走并驶离再得 3VP；第5回合支援不回收）',
      '<p class="help-callout"><b>v0.75 已更新</b>：高萌若跳帮夺走运输舰并让它驶离任一地图边缘，第 5 回合高萌支援会在原有 2 天使之羽 + 8 裂星炮船之上<b>额外 +2 铁壁突击兵 + 2 合成人灵能者</b>；运输舰本身不返场（不进修复返场池）。AI 的攻击目标价值改为实时计算（火力 / 功能 / 胜利点 / 配合）。详见「八十三、v0.75」。</p>' +
      '<p><b>v0.74（运输舰任务）</b>：仅 <b>linked（联动）</b>想定的战役任务 <code>supply_run</code>，只此一局；第 <b>2 回合</b>在轨道层出现<b>黑棱运输舰</b>（<code>concord_transport</code>）：从轨道<b>上边缘、距黑棱侧（右边缘）3 格</b>的 <b>(36,0)</b> 进入，沿轨道向下边缘行驶。</p>' +
      '<p><b>运输舰</b>：黑棱 / 太空 / 战舰（<code>ship:true</code>）、单格、HP 60 / 护盾 20 / 护甲 2 / 闪避 10 / 移动 12、<b>无武装</b>；<b>AP 0</b>，但<b>每阶段一次免费移动</b>（AP0 也能移动；每阶段一次免费移动额度，move 12，两次移动即可从上边缘到达下边缘）。它不主动攻击，也不能警戒。</p>' +
      '<p><b>抵达下边缘</b>：运输舰移动到轨道<b>下边缘</b>即<b>撤离</b>，为黑棱战区增援 <b>2 个机动步兵班（concord_rifle）+ 2 个重武器班（concord_heavy）</b>。第 5 回合的常规支援<b>不回收</b>运输舰（不会把它算进支援/回收）。</p>' +
      '<p><b>击沉 / 跳帮</b>：高萌<b>击沉</b>运输舰得 <b>1 胜利点（1VP）</b>；高萌<b>跳帮夺走</b>运输舰并把它<b>驶离轨道战场</b>，再得 <b>3VP 撤离奖励</b>（跳帮规则照常：夺船后由高萌控制，驶离即算撤离奖励；不要和击沉 1VP 混淆）。</p>' +
      '<p><b>界面</b>：运输舰单位卡新增「<b>运输舰任务</b>」说明（出现位置/回合、AP0+每阶段一次免费移动、抵达下边缘撤离与增援、击沉 1VP/夺走驶离再 3VP、第5回合支援不回收）；名称「运输舰」、太空战舰图标不加新模块。帮助文本与单位描述均不使用英文阵营名/缩写（「黑棱」「高萌」）。</p>' +
      '<p><b>版本</b>：key <code>xinghai.content.v74</code>（旧 v73 及更早静默忽略、无旧内容横幅）；帮助 <b>82 节</b>；旧 v0.73 已加 v0.74 callout。</p>'
    );

    sec('v75', 'fast', '八十三、v0.75：运输舰夺舰后的第5回合支援（仅高萌跳帮夺走并驶离后触发；额外 +2 铁壁突击兵 + 2 合成人灵能者，叠加在 2 天使之羽+8 裂星炮船之上；运输舰不返场；第5回合支援前结束不触发）· AI 攻击目标实时价值（火力/功能/胜利点/配合；公式见文档）',
      '<p><b>v0.75（运输舰夺舰后的第 5 回合支援 / AI 攻击目标实时价值）</b>：<b>① 夺舰后的第 5 回合支援（仅联合体/高萌）</b>：仅当联动想定的运输舰任务 <code>supply_run</code> 状态为 <b><code>capturedEscaped</code></b>——即高萌<b>跳帮夺走运输舰</b>，并且这艘运输舰<b>驶离了任一地图边缘</b>——时，第 <b>5 回合</b>（<code>afterRound:5</code>）的高萌支援会在原有 <b>2 天使之羽（apex_vanguard）+ 8 裂星炮船（apex_fireboat）</b>之上<b>额外</b>带来 <b>2 铁壁突击兵（apex_bulwark）+ 2 合成人灵能者（apex_mage）</b>；是叠加，不是替换。</p>' +
      '<p><b>② 触发边界</b>：只是跳帮夺走但<b>还没驶离</b>、夺走后被黑棱击沉、运输舰到站撤离、或运输舰被击沉——都<b>不触发</b>这批地面增援。运输舰本身在第 5 回合<b>不返场</b>（不进入常规 <code>recoveredCapturedShips</code> 修复返场池），改为上述地面单位。若对局在<b>第 5 回合支援结算前结束</b>（已分胜负/提前结束），则<b>不触发</b>；第 5 回合支援正常结算时才生效。</p>' +
      '<p><b>③ AI 攻击目标实时价值</b>：AI 选择<b>攻击目标</b>时，改为<b>按当前局面实时计算</b>，不再主要靠写死的单位清单/固定加分：<b>火力</b>看目标当前还能用的武器和技能对己方的威胁（弹药打光、冷却中、AP 不够的不算；0 AP 的舰炮仍算）；<b>功能</b>看指挥、航母、轨道支援、维修、光环、任务等当前还能发挥的作用；<b>胜利点</b>看击沉/跳帮/占点/任务；<b>配合</b>看现在能不能跳帮、要不要保护队友、能否拉交叉火力、击毁后是否会留下新单位等。权重仍在公式里，但输入随战局变化；另有少量硬性战术规则保留（例如高萌天使优先处理天使歼击舰、拟造圣骑 4 台齐射才把天使当目标）。</p>' +
      '<p><b>③-补 运输舰在 AI 眼里</b>：<b>高萌</b>只有天使之羽会把“夺舰”当作任务目标；会先估“夺下后还能不能撤离”——撤离希望高时，其他高萌单位不抢着把运输舰打沉，留给天使跳帮；撤离希望低时，其他高萌单位可以转为击沉/阻断，避免黑棱把 2 步兵 + 2 重武器送到战区。天使自己也会按撤离概率给跳帮加分，低概率时不冒险登舰。<b>黑棱</b>会把已被夺走的运输舰当作可击沉的敌舰来打，所以夺舰后要尽快撤离。夺舰并驶离后，第 5 回合才会多来 2 铁壁 + 2 灵能者；对局在第 5 回合前结束、或被黑棱击沉，都不会触发。</p>' +
      '<p><b>④ 版本</b>：key <code>xinghai.content.v75</code>（旧 v74 及更早静默忽略、无旧内容横幅）；帮助 <b>83 节</b>；旧 v0.74 已加 v0.75 callout；单位描述（desc）不变。</p>'
    );

    var nav = sections.map(function (s, i) {
      return '<a href="#help-sec-' + s.id + '" data-help-jump="' + s.id + '"><span class="hn-n">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>' + UI.icon(s.icon) + UI.esc(s.title.replace(/^[一二三四五六七八九十]+、/, '')) + '</a>';
    }).join('');
    var body = sections.map(function (s) {
      return '<section id="help-sec-' + s.id + '"><h3>' + UI.icon(s.icon) + UI.esc(s.title) + '</h3>' + s.html + '</section>';
    }).join('');
    return '<div class="help-head"><div class="m-icon gold">' + UI.icon('book') + '</div><div><h2>规则说明</h2><p>关键数字随当前内容 / 规则自动更新 · 共 ' + sections.length + ' 节</p></div>' +
      '<button class="icon-btn m-close" data-help-close title="关闭">' + UI.icon('x') + '</button></div>' +
      '<div class="help-body"><div class="help-layout"><nav class="help-nav">' + nav + '</nav><div class="help-content">' + body + '</div></div></div>';
  };

})(typeof window !== 'undefined' ? window : globalThis);
