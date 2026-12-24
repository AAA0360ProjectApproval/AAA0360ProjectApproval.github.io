/* 星海推演 · 规则说明（关键数字从当前内容/规则动态生成） */
(function (global) {
  'use strict';
  var UI = global.UI;

  var DEFAULTS = {
    baseAP: 2, stackingMode: 'slots', hexCapacity: 2, facingArcs: true, losEnabled: true, coverPenalty: 8,
    overwatchEnabled: true, overwatchPenalty: 10, suppressionEnabled: true, suppressionPenalty: 5, suppressionDecay: 1,
    airMaxAltitude: 3, cpPerRound: 2, cpCap: 6, reinforceCP: 1, maxReinforcePerRound: 1,
    moveAPCost: 1, shipFreeMoves: 1, adjacentRangedPenalty: 10, meleeMoveDiscount: 1, enemyPassCostMult: 2
  };
  var STACK_NAMES = { slots: '按占格容量叠加', single: '每格最多 1 个单位', unlimited: '不限占格' };
  var EFFECT_NAMES = { strike: '范围打击', orbitalLaser: '轨道激光', blink: '跃迁', heal: '自我治疗', wreckPush: '推动坠舰', evasionBuff: '闪避增益（过载机动）' };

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
      '<li>每个单位每次激活拥有 <b>' + baseAP + ' 点行动点（AP）</b>（v0.8 基础 AP 2；<b>v0.27 天使之羽为 ' + angAP27 + '</b>（原 3）；拟造圣骑 / 高萌统领为 3；天使歼击舰 1）。<b>v0.27：相邻远程惩罚 −' + adjRanged27 + '、近战攻击 ' + angMeleeAP27 + ' AP、移动后下一次近战 −' + meleeDisc27 + '、天使之羽可穿敌（穿格移动力 ×' + passMult27 + '）</b>（详见「四十二、v0.27」）；<b>v0.26：移动耗 AP</b>（非舰每次 1 AP；战舰每回合首移免费、之后 1 AP；有 AP 可多次移动；移动后仍有 AP 不自动结束）；攻击、警戒、使用技能、转场仍消耗各自 AP；<b>转向 0 AP</b>（改为本次激活命中 −15，见「AP / 转向」）；战舰武器 0 AP。详见「轨道防御 · 受损据点 · 战舰武器平台 · 移动/开火分离」。</li>' +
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
      '<li><b>激光武器</b>：<code>laser:true</code> 的武器，目标无掩体时命中率直接 <b>100%</b>（不受闪避 / 压制 / 警戒惩罚影响）；目标有掩体时按上面的普通公式。<b>v0.8 起烟幕不再硬挡激光</b>：烟幕内目标仍可被命中，但激光伤害 <b>−75%</b>（<code>laserResist:0.75</code>，按掩体 2 计命中；见「激光与烟幕」）。</li>' +
      '<li><b>导弹与范围伤害</b>：<code>missile:true</code> 的武器命中后，除直击外还会对半径 <code>splashRadius</code>（默认 1）内所有单位造成 <code>splash</code> 点范围伤害；若目标会<b>刀劈导弹</b>（<code>deflectMissiles</code>），直击伤害为 0，仅结算范围伤害（见「刀劈导弹」）。</li>' +
      '<li><b>专业防空</b>：<code>antiAir:true</code> 只是标签，不额外乘伤——数值已直接写在伤害上；仍按 targets / maxAltitude 判定能否命中（见「专业防空与导弹」）。</li>' +
      '<li><b>交叉火力</b>：目标在本轮受过其它方向的直接武器攻击（<code>attackDirs</code>）时，本次攻击与已有方向的最大夹角每 60° 使其有效闪避 −8（0/8/16/24）；命中率已自动计入；<b>命中后</b>按最大夹角档位额外施加<b>交叉压制 +1/+2/+3 层</b>（不受压制抗性抵减；与武器压制叠加到上限 5）。第一次攻击无惩罚；目标结束自己激活后清空（见「交叉火力」）。</li>' +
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
      '<li>每 1 点压制使该单位攻击时命中率降低 <b>' + supPenalty + '</b> 个百分点。</li>' +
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
      '<li><b>groundOnly</b>：只能在地面战场（战区 / 战术）使用；轨道 / 太空战场不可用（如散射烟雾、地面类范围技能）。</li>' +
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
      '<li><b>战果 VP / CP（v0.10，<code>rules.vp</code> 可调）</b>：黑棱帝国<b>击杀天使之羽 +' + vpInfo0.angelKill + ' VP</b>（最大战果）；黑棱帝国<b>击杀普通合成人 +' + vpInfo0.ordinaryKillCP + ' CP</b>（不是 VP，CP 封顶 <code>cpCap</code>）；高萌联合体<b>击杀帝国指挥单位（commandNode）+</b>' + vpInfo0.commandKill + ' VP</b>；高萌联合体<b>清空一层</b>（该层帝国单位全部被毁；每层一次；只对开局有帝国单位的层）：轨道 <b>+' + vpInfo0.layerClear.orbit + '</b> / 战区 <b>+' + vpInfo0.layerClear.theater + '</b> / 战术 <b>+' + vpInfo0.layerClear.tactical + '</b> VP。日志以【战果】开头写 VP/CP，顶栏 VP / CP 即时更新，toast 会追加「战果 VP+1 / CP+1」。<b>v0.11/v0.12 追加</b>：高萌天使之羽用「断点破坏」使当前战场 1 格内的未破坏据点<b>受损</b>，Apex 立即 <b>+' + vpInfo0.sabotage + ' VP</b>（每据点一次；见「断点破坏 · 大兵团」）。<b>v0.13 修正</b>：受损据点<b>不再失效</b>——<b>仍可占领</b>，仍按 <code>effectiveVp = max(1, ceil(vp/2))</code> 结算（收益减半；1→1、2→1、3→2）；轨道据点 VP 提高为 dock 2 / well 2 / relay 3（linked relay 3）；轨道齐射命中天使之羽 → 黑棱 +1 CP（见「轨道强项」）。</li>' +
      '<li><b>设计意图</b>：Apex 体量小，占点赢了后续也难守 → 主要靠突袭 / 击杀 / 斩首 / 清空层拿 VP；帝国靠击杀天使（+1 VP）与占点，普通合成人给 CP。占点 VP 与 <code>vpToWin</code> 不变（见下方想定速查）。</li>' +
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
      '<li><b>舰船被击毁</b> → 生成一艘<b>待处理坠舰</b>：伤害 = 8 + 舰船 size × 4，冲击半径 = size ≥ 3 时 2 格，否则 1 格，并外带 1 格舰骸地形范围；坠舰记录所属方与回合。</li>' +
      '<li><b>处理坠舰（v0.9）</b>：只有<b>天使之羽</b>有「陨星之手」——消耗 1 枚<b>舰骸标记</b>，在任一地面战场指定格砸下（半径 3；目标格 + 周围 6 格直击 40，距离 2 = 24，距离 3 = 12；无差别；生成舰骸地形）；需要 2 AP / 0 CP；无标记不可用。普通合成人没有灵能技能，不能处理坠舰；未被抓取的坠舰仍回合末自动随机落。</li>' +
      '<li><b>自动坠落</b>：轮末仍未处理的坠舰会随机落到一个地面战场的随机位置（优先有单位的战场），对冲击半径内<b>所有单位</b>造成伤害并生成舰骸地形，计入「自动坠落坠舰」统计。</li>' +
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
      '<tr><td><b>suppression / suppressionResist</b></td><td>当前压制值（上限 5）与每次抵消的压制量。</td></tr>' +
      '<tr><td><b>domains</b></td><td>可作战领域集合（ground 地面 / air 空中 / space 太空，至少 1 个）；旧内容缺省时等价于 <code>[domain]</code>。</td></tr>' +
      '<tr><td><b>domain</b></td><td><b>当前形态</b>（同时是默认形态）；必须在 domains 里。决定此刻的移动 / 占格 / 掩体 / 射界规则。</td></tr>' +
      '<tr><td><b>rapidSwitch</b></td><td>快速转场：true 时可直接切到任意允许领域（含地面↔太空）；false 时只能逐级 地面↔空中↔太空。</td></tr>' +
      '<tr><td><b>switchAPCost</b></td><td>每次转场消耗的 AP（逐级的一级也算一次）；默认 1，0 表示不耗 AP。</td></tr>' +
      '<tr><td><b>airApPenalty</b></td><td>处于空中形态时每阶段 AP 上限减少的数值；默认 0。</td></tr>' +
      '<tr><td><b>wreckOnDeath</b></td><td>可选：击毁时是否生成待处理坠舰。缺省仅「纯太空」单位为 true；多领域单位默认不坠舰。</td></tr>' +
      '<tr><td><b>weapons.targets</b></td><td>武器可打击的领域（按目标形态判定）；<b>maxAltitude</b> 限制对空高度；<b>indirect</b> 无视视线与射界；<b>ignoreCover</b> 无视掩体。</td></tr>' +
      '<tr><td><b>weapons.shots / damage（v0.10）</b></td><td>速射多段：<code>shots</code>=每次攻击发数，<code>damage</code>=每段伤害，总伤 = damage × shots（如 脉冲步枪 3×10=30）；每发单独命中/扣盾甲；缺省 shots=1 为单段；导弹/激光/天使歼击炮/轨道不拆。</td></tr>' +
      '<tr><td><b>rules.vp（v0.10）</b></td><td>战果奖励：<code>angelKill</code>（帝国杀 Angel VP）、<code>ordinaryKillCP</code>（帝国杀普通 CP）、<code>commandKill</code>（Apex 杀指挥 VP）、<code>layerClear</code>（Apex 清层 VP：orbit/theater/tactical）；缺省 1/1/1/3/2/2。</td></tr>' +
      '<tr><td><b>weapons.ammo</b></td><td>有限弹药：该武器整场可开火次数（不随阶段恢复）；缺省 / 留空 = 无限。运行时剩余与上限在 <code>unit.weaponAmmo</code> / <code>weaponAmmoMax</code>（<code>null</code> = 无限）。</td></tr>' +
      '<tr><td><b>weapons.laser</b></td><td>激光武器：目标无掩体时必中（100%）；有掩体按普通公式。烟幕不再硬挡激光：烟幕内仍可命中，伤害 −75%（laserResist）。</td></tr>' +
      '<tr><td><b>weapons.antiAir</b></td><td>专业防空标签（不额外乘伤；数值直接写在伤害上）；仍受 targets / maxAltitude / 射程 / 射界限制。</td></tr>' +
      '<tr><td><b>weapons.missile / splash / splashRadius</b></td><td>导弹（missile）与范围伤害：命中后对半径 splashRadius（默认 1）内所有单位造成 splash 点范围伤害；可被刀劈导弹反制。<b>v0.29 空中溅射</b>：命中空中 / 太空目标，或转场警戒命中（视为在空中）时，只结算同位置的非地面单位；<b>地面单位（含相邻地面合成人）不吃溅射</b>；打地面目标仍按地面溅射（范围内所有单位）。</td></tr>' +
      '<tr><td><b>weapons.recoil</b></td><td>后坐力：开火后（命中与否）沿发射方向反方向后退的格数。</td></tr>' +
      '<tr><td><b>deflectMissiles</b></td><td>刀劈导弹：被导弹命中时直击伤害为 0、不造成直击压制，仅受范围伤害；未命中不触发。</td></tr>' +
      '<tr><td><b>ability.targetDomains / affects / damageByDistance / duration</b></td><td>strike/轨道激光 只结算的领域 / 影响对象（all=无差别）/ 按距离伤害数组 / 轨道激光持续回合数。</td></tr>' +
      '<tr><td><b>weapons.melee（v0.27）</b></td><td>近战武器标记（当前仅天使之羽「近战攻击」为 true）：享受「移动后下一次近战 −<code>rules.meleeMoveDiscount</code> AP」；其他 <code>range:1</code> 武器不加 <code>melee</code>、不享受折扣。近战用于相邻远程惩罚判定时与 <code>range ≤ 1</code> 等同。</td></tr>' +
      '<tr><td><b>passThroughEnemy（v0.27）</b></td><td>可穿过同层敌方单位所在格（当前仅天使之羽为 true）；进入含同层敌方的格子该步移动力 ×<code>rules.enemyPassCostMult</code>（默认 2）；仍不能停在敌方非步兵单位格（可钻入 1 个敌方步兵同格）。</td></tr>' +
      '<tr><td><b>rules.adjacentRangedPenalty / meleeMoveDiscount / enemyPassCostMult（v0.27）</b></td><td>相邻敌方远程惩罚（默认 10）/ 移动后下一次近战行动点折扣（默认 1）/ 穿敌移动力倍率（默认 2）。当前内容：' + adjRanged27 + ' / ' + meleeDisc27 + ' / ' + passMult27 + '。</td></tr>' +
      '<tr><td><b>unit.nextMeleeDiscount（v0.27，运行时）</b></td><td>成功移动后获得的「下一次近战 −N AP」折扣（<code>rules.meleeMoveDiscount</code>）；只作用于下一次行动，非近战行动会消耗掉；再移动刷新；<code>finishActivation</code> / <code>startPhase</code> 清零。UI 单位卡显示「移动后近战 −N（下次 X AP）」chip。</td></tr>' +
      '<tr><td><b>unit.evasionBuffUntil / evasionBuffBonus（v0.28，运行时）</b></td><td>过载机动（<code>evasionBuff</code>）：生效到第 <code>evasionBuffUntil</code> 轮结束（施放轮 + 下一轮整轮），闪避 <code>+evasionBuffBonus</code>；在透支 / 同格减益之后相加；生效中不能重复施放；UI 单位卡显示「过载机动生效中：闪避 ' + ovBuffEv28 + '（至第 X 轮）」chip + trait。</td></tr>' +
      '<tr><td><b>防空导弹（v0.29，concord_aa）</b></td><td>当前值：命中 <b>' + aaMisAcc28 + '</b> / 射程 <b>' + aaMisRange28 + '</b> / 范围伤害 <b>' + aaMisSplash28 + '</b> / 伤害 ' + aaMisDmg28 + '；<code>antiAir:true, missile:true, targets:["air"], alwaysOverwatch:' + (aaMisAlways29 ? 'true' : '未设（v0.29 内容应设为 true）') + '</code>（武器级永警戒：无需开警戒、不占 AP；每阶段 1 发；自己行动结束后 / 下一轮重新装填）；<b>任何形态 / 层间转场</b>时自动警戒射击；命中空中目标时空中溅射不伤地面单位；同车「速射高炮」仍需 1 AP 开警戒（见「四十四、v0.29」）。</td></tr>' +
      '<tr><td><b>weapons.alwaysOverwatch（v0.29）</b></td><td>武器级永远警戒（<code>true</code> 时）：该武器无需 <code>unit.overwatch</code>、不占 AP，即可在敌方移动 / 任何转场时自动警戒射击；每阶段 1 发（<code>weaponOverwatchUsed</code>），自己行动结束后 / 下一阶段重新装填；开火不改变 <code>unit.overwatch</code>。当前仅防空车「防空导弹」；同单位其余武器（速射高炮）仍要 1 AP 开普通警戒。</td></tr>' +
      '<tr><td><b>unit.weaponOverwatchUsed（v0.29，运行时）</b></td><td>每武器布尔：本阶段该 <code>alwaysOverwatch</code> 武器是否已警戒射击过；<code>startPhase</code> 全部清零、<code>finishActivation</code> 清自己；防空车卡「永警戒」chip / 说明。</td></tr>' +
      '<tr><td><b>footprints / footprint / shape / size / personnel</b></td><td>v0.5 真实跨格：footprints 为形状数组 <code>[{name,cells:[[dx,dy]…]}]</code>（含 [0,0]、6 邻接连通、同数）；运行时 <code>unit.footprint</code> 为当前形状 cells，<code>shape</code> 为当前索引，<code>size</code> = 格数，<code>personnel</code> 为步兵人数。</td></tr>' +
      '<tr><td><b>orbitalReaction</b></td><td>轨道反应（天使之羽）：轨道伤害结算前按有效闪避 ÷10 步（上限 3）远离中心；压制 / 围猎会减少步数；普通合成人无反应。</td></tr>' +
      '<tr><td><b>attackDirs</b></td><td>交叉火力：本轮受过的直接武器攻击方向（0–5 / 60°）；结束自己激活时清空；命中率已按最大夹角降低闪避（−8/60°：0/8/16/24），命中后额外交叉压制 +1/2/3 层（result.crossfireSupp）。</td></tr>' +
      '<tr><td><b>orbitalLaser 效果</b></td><td>新技能效果：锁定追踪、持续伤害、光束倒计时；需要制轨权；只打地面；无差别。</td></tr>' +
      '<tr><td><b>commandNode / flagship / mission / missionId</b></td><td>v0.6：commandNode=帝国指挥节点（本层失去会惩罚/轨道禁用，可增派低层）；flagship=联合体旗舰（被击沉 Apex 命中 −8）；mission=临时任务单位（不占据点、不计 VP，任务结束清除）；missionId 关联 state.missions。</td></tr>' +
      '<tr><td><b>airApPenalty</b></td><td>v0.6 新单位属性：在空中形态时每阶段 AP 上限 −N（太空战机 1；拦截者 0）。</td></tr>' +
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
      '<li><b>跨战场转场</b>（轨道 ↔ 地面战场）：转入太空时落点须是轨道战场的合法空格；转入地面 / 空中时，可任选战区或战术层的合法空格。跨战场转场会<b>立即结束本次激活</b>（剩余 AP 作废），该单位要等<b>目标战场的阶段开始</b>才重新获得 AP；若本轮该阶段已过，就等下一轮。</li>' +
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
      '<li><code>weaponUsed</code> 仍限制「同一次激活内同一武器只能开火一次」；阶段开始会清除它，但<b>不会补回弹药</b>。</li>' +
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
      '<li><b>散射烟雾</b>等 <code>groundOnly</code> 技能只能在地面战场使用；施放后在落点半径内生成烟幕。轨道 / 太空战场不可用。</li>' +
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
      '<tr><td><b>轨道层</b>（轨道指挥节点损失）</td><td>帝国轨道技能不可用（轨道齐射 / 轨道激光）</td><td>战区帝国命中 −5；战术帝国命中 −5</td></tr>' +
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
          return '<tr><td>' + UI.esc(x.u.name || '?') + '</td><td class="num">' + (x.u.move != null ? x.u.move : '—') + '</td><td class="num">' + (x.u.airApPenalty != null ? x.u.airApPenalty : '—') + '</td><td>' + (x.id === 'concord_fighter' ? '空天战机：移动 18，无空中 AP 惩罚，可在战术层一次横穿大半张地图' : (x.u.airApPenalty ? '空中每阶段 AP 上限 −' + x.u.airApPenalty : '空中无额外 AP 惩罚')) + '</td></tr>';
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
      '<tr><td>击毁普通合成人（铁壁 / 星术士 / 统领）</td><td>黑棱帝国</td><td>CP（封顶 cpCap）</td><td class="num">+' + vpD.ordinaryKillCP + ' CP</td></tr>' +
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
      '<li><b>形状规则</b>：必须包含 [0,0]、全部唯一、6 邻接连通；同一模板所有形状<b>格子数相同</b>；<code>size</code> = 格数（由形状决定）。</li>' +
      '<li><b>步兵多格 = 多人</b>：机动步兵班 5 格 / 5 人（密集 / 横线 / 楔形）；重武器班 2 格 / 2 人；铁壁守卫 / 裂星炮船 / 拟造圣骑 2 格；主战坦克 / 巡洋舰 / 缴获巡洋舰 7 格；机甲 / 火炮 / 防空 / 激光 / 指挥 / 护卫 6 格；炮艇 / 战机 4 格；无人机 / 天使 / 星术士 / 统领 1 格。</li>' +
      '<li><b>移动 / 部署 / 增援 / 转场</b>：目标锚点上的整个 footprint 必须在地图内、可通行、不被任何其它单位占用（含友军）；移动 BFS 仍在锚点上、按锚点地形消耗。</li>' +
      '<li><b>占点</b>：只要单位<b>任一格</b>踩在据点上就算控制（大单位可同时压多个点）。<b>AoE / 轨道 / 溅射</b>：命中任何一格即受影响，伤害按最近格距取。</li>' +
      '<li><b>换队形</b>：单位卡「队形」区可花 <b>1 AP</b> 切到同模板的其它形状（仅当前激活单位；锚点 / 朝向不变；新形状所有格必须合法）。AI 可不用；人类可换。</li>' +
      '<li><b>编辑器</b>：单位页「占格形状 / 队形」迷你六角网格点选增删；含锚点 / 连通 / 同数自动校验；可新增 / 删除 / 命名队形并设默认队形。</li>' +
      '<li>坠舰伤害与冲击半径按 <code>min(size, 4)</code> 计算（避免 7 格舰的坠舰炸穿平衡）。</li>' +
      '</ul>' +
      '<h4>当前内容的占格速查（按默认队形格数）</h4>' + sizeTable +
      '<p class="dim" style="font-size:11px">v0.5：真实跨格 + 视觉放大；一格一单位；size = footprint 格数。数值随当前内容自动更新。</p>'
    );

    sec('orbital', 'orbit', '十九、轨道齐射与轨道激光',
      '<p>v0.5 的轨道打击是<b>无差别</b>的：不再有「对天使特攻 +12」，也不再只在半径内有天使时才误伤——<b>所有轨道攻击都伤友军</b>，并按距离衰减。</p>' +
      '<ul>' +
      '<li><b>轨道齐射（strike）</b>：半径 2；<code>affects:\'all\'</code>；<code>targetDomains:[\'ground\']</code>（只打地面；空中 / 入轨不吃）；<code>damageByDistance</code>：中心 <b>32</b> / 1 环 <b>20</b> / 2 环 <b>12</b>（按 footprint 最近格距）。帝国「轨道齐射」与高萌「缴获齐射」数值相同、都无差别。' + (orbStrike ? '当前内容：' + UI.esc(orbStrike.name || '') + ' = ' + UI.esc((orbStrike.damageByDistance || []).join(' / ')) + '。' : '') + '</li>' +
      '<li><b>轨道激光（orbitalLaser）</b>' + (orbLaser ? '：当前「' + UI.esc(orbLaser.name || '') + '」' : '') + '。锁定任一地面战场上的一个敌方地面单位（目标格 / 任一格均可；同格多个按最高 HP）→ 立即结算一次；之后每个<b>轨道阶段开始</b>追踪结算，持续 <code>duration</code> 回合（当前 ' + (orbLaser && orbLaser.duration != null ? orbLaser.duration : 3) + ' 回合，含施放当回合）；中心 <b>12</b> / 周围一圈 <b>4</b>（' + (orbLaser && orbLaser.damageByDistance ? orbLaser.damageByDistance.join(' / ') : '12 / 4') + '；无差别，友军也伤；固定伤害、无天使特攻）。目标移动则<b>追踪其当前锚点</b>；目标死亡 / 离开地面 / 升空则光束结束。</li>' +
      '<li><b>光束倒计时</b>：地图上显示持续光束、目标格光圈与「剩余 N 轮」标签；地图 chips 也会列「轨道激光：目标 · 剩余 N 轮」；每轮轨道阶段开始结算后剩余 −1，到 0 消失。</li>' +
      '<li><b>轨道反应</b>' + (allUnitPairs.some(function (x) { return x.u.orbitalReaction; }) ? '（当前：' + allUnitPairs.filter(function (x) { return x.u.orbitalReaction; }).map(function (x) { return UI.esc(x.u.name); }).join('、') + '）' : '') + '：每次轨道伤害（齐射 / 激光每轮 tick）结算<b>前</b>，带 <code>orbitalReaction</code> 的单位按有效闪避（基础闪避 − 压制×5 − 围猎光环）÷10 取步数（上限 3），朝远离中心方向逐格移动；压制 / 围猎会减少步数；普通合成人无反应。齐射时移出半径即不吃伤害，否则按新距离衰减；激光锁定目标移动后仍被追踪。</li>' +
      '<li><b>预览</b>：瞄准 / 悬停时按距离显示每个受影响单位的预计伤害（友军为红色标签），并警告「无差别 · 友军 N 个在半径内」；技能卡标「伤害 32/20/12」「无差别」「持续时间」等。日志前缀【无差别·友军也伤】/【轨道激光】/【轨道规避】。</li>' +
      '<li>要求制轨权、2 CP、1 AP、冷却 2；目标为任一地面战场。轨道激光当前加在帝国护卫舰 / 巡洋舰上；高萌缴获舰不加。</li>' +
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
      '<li><b>导弹</b>（<code>missile:true</code>）：命中后对半径 <code>splashRadius</code>（默认 1）内所有单位造成 <code>splash</code> 范围伤害（含目标、友军、敌军；护盾 / 护甲照常）。导弹会被「刀劈导弹」反制。</li>' +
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
      '<li><b>直击伤害 = 0</b>（即使命中），不造成直击压制；改为以该格为中心，对半径 <code>splashRadius</code>（默认 1）内<b>所有单位</b>（含目标、友军、敌军）各造成 <code>splash</code> 点范围伤害；目标只算一次。</li>' +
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
      '<li><b>交叉压制（v0.8）</b>：命中后按同一档位额外给目标 <b>+1 / +2 / +3 层压制</b>（<code>crossfireSupp</code>），<b>不受压制抗性抵减</b>；与武器压制叠加到上限 5。目的：连 <code>suppressionResist:4</code> 的天使之羽也能被多次交叉火力压住（压制会减少轨道规避步数）。</li>' +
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
      '<li><b>使用</b>：选中本层存活的帝国指挥节点（当前激活 / 有 AP，如巡洋舰或指挥车）→ 单位卡「增派指挥节点…」→ 选目标层 + 护送 0~2 架太空战机 → 确认。也可在 panel 上直接看到不可用原因（未激活 / 没有可增派的低层 / 节点 mission 等）。</li>' +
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
      '<li><b>太空战机 / 拦截者</b>（新单位，仅遭遇战临时生成，默认不在想定里；编辑器可见）：见下表。太空战机 <code>airApPenalty:1</code>（空中每阶段 AP −1，比太空慢）；拦截者 <code>airApPenalty:0</code>，武器可打 air/space/ground（能攻击指挥车）。</li>' +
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
      '<li><b>AP（v0.8）</b>：基础 <code>baseAP=' + baseAP + '</code>；精英保持 3（拟造圣骑 / 高萌统领）；<b>天使之羽 = ' + angAP27 + '（v0.27 由 3 提升）</b>；天使歼击舰 1；缴获舰 2；巡洋 / 护卫 / 炮船各自模板 AP 3；其余 2。移动 / 攻击 / 警戒 / 技能 / 转场消耗不变；转向 0 AP 但命中 −15；空中仍按 <code>airApPenalty</code> 降上限（见下节）。</li>' +
      '<li><b>射程 ×2</b>：武器射程整体翻倍（步枪 4→8、坦克主炮 6→12、机甲等离子 5→10、火炮 9→18、高射炮 7→14、激光 7→14、导弹等；melee 1 仍 1、minRange 0 仍 0、range 99 的轨道/技能不变）。近战与射程按 <b>两个 footprint 的最近格距</b>（不是锚点→锚点）：模型紧贴（任一格相邻）即可用格斗刃（range 1）。</li>' +
      '<li><b>近战 / range ≤ 1 忽略射界</b>：格斗刃与 range 1 武器不受 facing/arc 限制（贴侧后也能用）；远程武器仍按锚点→最近格的 arc。其他单位仍按原朝向；突击机甲 arc 180 仍然生效于远程。</li>' +
      '<li><b>移动 ×1.5</b>：地面 / 空中 / 太空基准重算（步兵 5、坦克 5、机甲 5、无人机 8、炮艇 7/8、火炮 3、护卫 6、巡洋 3…）；<b>空天战机 18</b>（一次可横穿战术层大半；无空中 AP 惩罚）；太空战机 10（空中 AP−1）、拦截者 8。移动/攻击/射程/AP 的实际值以单位卡与下表为准。</li>' +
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
      '<li><b>空中速度</b>：空天战机 18（横穿战术层大半），炮艇 / 无人机 / 天使 / 圣骑 / 太空战机 / 拦截者按 ×1.5 或指定值提高；<code>airApPenalty</code> 保留（太空战机 1；空天战机 0；天使 0）。空中仍不能停在同层空中单位格，可叠地面 / 跨地面。</li>' +
      '<li><b>导弹增强</b>：导弹伤害约 ×2.5（反装甲导弹 9→24、防空导弹 14→32、空空格斗弹 10→24、近程导弹 8→20、微型导弹 4→12；太空战机/拦截者空空格斗弹 24）；子弹/机炮/步枪不变；导弹仍是 <code>missile</code>，命中溅射不变；天使刀劈导弹仍只受溅射（直击 0）；射程/命中按 ×2。详见下方导弹表。</li>' +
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
      '<p>v0.8：基础 AP 回到 <b>2</b>，只有设定上很强的精英保持 3；转向不再花 AP，改成「本次激活命中 −15」。<b>v0.27：天使之羽 AP 提升到 ' + angAP27 + '、近战 ' + angMeleeAP27 + ' AP、移动后下一次近战 −' + meleeDisc27 + '、可穿敌</b>（详见「四十二、v0.27」）。</p>' +
      '<ul>' +
      '<li><b>AP 2 / 精英</b>：<code>rules.baseAP=' + baseAP + '</code>；模板带 <code>ap</code> 的单位优先（<b>天使之羽 = ' + angAP27 + '</b>（v0.27 由 3 提升）；拟造圣骑 / 高萌统领 = 3；天使歼击舰 = 1；缴获舰 = 2；巡洋 / 护卫 / 炮船 = 3）。空中仍扣 <code>airApPenalty</code>。掉 AP 的透支在下次行动生效后清零（见「天使歼击」节）。</li>' +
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
      '<li><b>交叉压制</b>：命中后按同一档位额外施加 <b>+1/+2/+3 层压制</b>（<code>result.crossfireSupp</code>），<b>不受 <code>suppressionResist</code> 抵减</b>；与武器压制叠加到上限 5。目的：连 <code>suppressionResist:4</code> 的天使之羽也能被交叉火力压住（压制会减少轨道规避步数）。结果 / 日志 / toast 会显示「交叉压制 +N」。单位卡的交叉火力 trait 会写明档位与压制。</li>' +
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
      '<li><b>天使之羽（v0.9 / v0.10）</b>：<code>orbitPower</code> 1→<b>2</b>（进轨道对制轨贡献更大）；<code>deepStrike:true</code>（见下节「深降」）；保留全部灵能技能；<b>v0.10：HP 25→15、护盾 25→35</b>（总耐久 50 不变，主要耐久在护盾；甲 3 / 闪 55 / 移 14 / AP3（v0.27 提升为 4）/ 武器技能保留；总 50 &lt; 护卫 60 / 巡洋 85，不比正规舰肉）。</li>' +
      '<li><b>普通合成人（v0.10）</b>：移除了灵能技能（星跃 / 回响 / 陨星 / 手），只保留烟雾；<b>铁壁 18 / 盾 10 / 甲 2 / 闪 30；星术士 14 / 盾 12 / 甲 2 / 闪 38；统领 16 / 盾 14 / 甲 2 / 闪 34</b>（均低于坦克 22 HP，远低于 Angel 总 50；闪避仍全部 &lt; Angel 55）；<b>强火力 + 有限弹药</b>：肩载重炮 12/70·3 发、星火术 12/75·4 发、裂空光束 11/75·3 发（重盾/裁决不动；弹药 1 发/次攻击）。裂星炮船 HP 4 / 无盾 / 无甲 / 闪 30 / 移动 6（一碰就碎，但被击毁也产残骸/标记）。</li>' +
      '</ul>' +
      '<h4>当前内容的天使歼击炮</h4>' + akTable +
      '<h4>当前内容的近防炮</h4>' + ciwsTable +
      '<h4>当前内容的永警戒单位</h4>' + alwaysTable +
      '<h4>天使歼击舰 / 炮车 / 巡洋 / 炮船</h4>' + v08Table
    );

    sec('deep', 'orbit', '三十四、深降：敌警戒射程外任意入场（Angel）',
      '<p>v0.9：天使之羽 <code>deepStrike:true</code>——跨战场转场 & 增援入场不再限制固定 entry 边缘，可落在<b>任意合法空格</b>，只要不在敌方警戒射程内。</p>' +
      '<ul>' +
      '<li><b>敌方警戒覆盖</b> = 目标战场内敌方 <code>overwatch</code> 或 <code>alwaysOverwatch</code> 单位的<b>任一武器</b>：按 targets（入场 domain）、range、arc 覆盖该格；不要求已开火；被压制 / 冷却的武器仍算（保守）。alwaysOverwatch 战舰（巡洋 / 护卫 / 天使歼击舰）永远计入；地面进入 overwatch 的单位按其武器；未设警戒的单位不计入。CIWS 2 / 360° → 2 格禁入圈；舰炮 12/16 弧 120 → 扇形禁入区；air 入场高度按 3 估、校验 maxAltitude。</li>' +
      '<li><b>转场</b>：引擎 <code>getDomainSwitches</code> 对 deepStrike 只列安全格（<code>switchDomain</code> 再校验）；同战场 ground↔air 不属深降入场，保持原规则。若某格在任一敌方警戒武器覆盖内 → 不可选。</li>' +
      '<li><b>增援</b>：deepStrike 模板的预备队（如天使之羽）可落在任意安全合法格（不再只 entry；仍消耗 reinforceCP、每轮 1 次）；非深降模板照旧只在 entry。需要 reserve 里有该模板（linked 的预备队含天使）。</li>' +
      '<li>入场本身不触发警戒（落在安全格）；跨层切换仍结束激活（rapidSwitch 0AP 规则除外）。</li>' +
      '<li><b>界面</b>：转场 / 增援选择模式下，<b>安全落点 = 绿色高亮</b>；<b>敌方警戒覆盖区 = 红色 / 斜线（禁入）</b>，悬停有覆盖来源提示；地图 chip「深降：安全格 N · 禁入区 M」；提示条写明「红/斜线格为敌方警戒禁入区，不可落点」；点禁入格无效（引擎拒绝并 toast）。</li>' +
      '<li><b>没有安全格</b>：约定回退到原入场规则并警告；当前引擎对 deepStrike 无安全格时返回「没有…安全格」/「入场边缘没有可用格」错误（不回退）；若需强制回退由引擎补，UI 会显示原因。</li>' +
      '<li><b>轨道收益</b>：天使之羽 <code>orbitPower:2</code> —— 进入轨道时对制轨权贡献 2（轨道力面板实时显示）；天使单位卡显示「轨道力 2 / 深降」chip 与 trait（深降说明 + 轨道力）。</li>' +
      '</ul>' +
      '<h4>当前内容的深降 / 轨道力单位</h4>' + deepTable
    );

    sec('multishot', 'target', '三十五、速射多段 · 战果 VP/CP',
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
      '<li><b>黑棱帝国</b>：击杀天使之羽 <b>+' + vpD.angelKill + ' VP</b>；击杀普通合成人（铁壁 / 星术士 / 统领）<b>+' + vpD.ordinaryKillCP + ' CP</b>（CP 封顶 <code>cpCap</code>；不是 VP）。</li>' +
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
      '<li><b>标记</b>：<code>infiltrator:true</code> = 高萌地面合成人（天使之羽 / 铁壁 / 星术士 / 统领）；<code>infantry:true</code> = 帝国步兵（步枪班 / 重武器班；防空车 / 坦克 / 机甲 / 指挥车 / 炮车 / 陆行巡洋舰不算步兵）。只有这两类之间生效；旧内容无标记行为不变。</li>' +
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

    sec('v14', 'target', '三十九、战舰级差 · Angel 分域与近战 · 广域护盾 · 步兵分散 · 委以重任',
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
      '<li><b>分域（<code>domainStats</code>）</b>：地面 闪 55 / 移 14；<b>空中 闪 65 / 移 16</b>；<b>太空 闪 75 / 移 18</b>；HP 15 / 盾 35 / 甲 3 不变；<b>AP v0.27 为 ' + angAP27 + '（原 3）</b>；单位卡「闪避 / 移动」随当前形态切换（+「分域闪避/移动」chip 与 trait）；命中率 / 可达格按当前形态。</li>' +
      '<li><b>近战攻击（' + UI.esc(meleeW.name || '近战攻击') + '）</b>：伤害 <b>' + (meleeW.damage != null ? meleeW.damage : 35) + '</b>（原 25）；<b>必中</b>（<code>autoHit</code>：命中=100，不掷骰、不计算闪避 / 掩体 / 压制 / 警戒 / 转向）；<b>对战舰无视护盾</b>（<code>ignoreShieldVsShip</code>：对 ship 目标伤害直接扣 HP，护盾保留，装甲仍生效）；<b>有 AP 就能无限次使用</b>（<code>unlimited</code>：不占 weaponUsed）；<b>v0.27：基础 ' + angMeleeAP27 + ' AP、<code>melee:true</code>；移动后下一次近战 −' + meleeDisc27 + ' AP（只作用于下一次行动；AP ' + angAP27 + ' 可「移动 1 + 近战 ' + Math.max(0, angMeleeAP27 - meleeDisc27) + ' AP」连做两次；原地近战每次 ' + angMeleeAP27 + ' AP）</b>；其他武器不变。</li>' +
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
      '<li><b>单次受伤上限 ' + (infU14.infantryDamageCap != null ? infU14.infantryDamageCap : 12) + '</b>（步枪班 / 重武器班）：<b>非范围直接攻击</b>（多段 / 导弹 / 近战 / 单发）单次<b>原始总伤</b>封顶 ' + (infU14.infantryDamageCap != null ? infU14.infantryDamageCap : 12) + '，再走护盾 / 甲（多段合计也封顶）；范围技能（轨道齐射、陨星、范围 / 溅射技能）不受上限。</li>' +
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
      '<li><b>AI 回合</b>：顶部显示「AI 行动中」，可点 1× / 2× / 4× / 瞬时 调速，或暂停 / 继续。</li>' +
      '<li><b>音效 / 动效</b>：顶栏右侧两枚按钮可静音或关闭打击感动效（只影响表现）。</li>' +
      '<li><b>指挥链 / 增派（v0.6）</b>：侧栏顶部「指挥链」面板查看三层节点 / 损失 / 命中惩罚 / 旗舰 / 轨道禁用；选中帝国指挥节点 → 单位卡「增派指挥节点…」→ 目标层 + 护送 0~2 → 确认（1 AP + 2 CP + 每护航 1 CP；资源不足 / 无目标时按钮禁用并显示原因）。任务条显示剩余轮与是否被拦截；被拦截后切到战术层操作遭遇战单位（临时指挥车 / 太空战机 / 拦截者），保护 / 击毁临时指挥车即可。</li>' +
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
