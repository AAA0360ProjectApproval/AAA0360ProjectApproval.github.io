/* 星海推演 · 玩法交互：选择/移动/攻击/技能/增援、AI 自动回合、新对局、终局结算、导出 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var WG = global.WG;
  var doc = global.document;

  /* ============================== 选择与目标模式 ============================== */
  UI.selectUnit = function (uid) {
    var G = UI.state.game; if (!G) return;
    var u = WG.getUnit(G, uid); if (!u) return;
    UI.state.selectedUid = uid;
    UI.state.mode = null;
    UI.state.tab = u.arenaId;
    UI.state.hoverHex = null;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };
  UI.clearSelection = function () {
    UI.state.selectedUid = null; UI.state.mode = null; UI.state.hoverHex = null;
  };
  UI.cancelMode = function () {
    var G = UI.state.game;
    var wasDomain = UI.state.mode && UI.state.mode.kind === 'domain';
    UI.state.mode = null; UI.state.hoverHex = null;
    /* 取消转场选格时回到单位所在战场，避免停在目标战场却看不到选中单位 */
    if (wasDomain && G && UI.state.selectedUid) {
      var u = WG.getUnit(G, UI.state.selectedUid);
      if (u && G.arenas[u.arenaId]) UI.state.tab = u.arenaId;
    }
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };
  UI.switchArena = function (aid) {
    var G = UI.state.game; if (!G || !G.arenas[aid]) return;
    if (UI.state.tab === aid) return;
    var d = UI.state.derived || {};
    var keepTargeting = (UI.state.mode && UI.state.mode.kind === 'ability' && d.anyGround) || (UI.state.mode && UI.state.mode.kind === 'domain');
    UI.state.tab = aid;
    UI.state.hoverHex = null;
    if (!keepTargeting) { UI.state.selectedUid = null; UI.state.mode = null; }
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  /* ============================== 动作入口 ============================== */
  UI.afterEngineCall = function (res, opts) {
    opts = opts || {};
    var G = UI.state.game;
    if (!res || res.ok === false) {
      UI.toast((res && res.error) || '操作没有成功', 'error');
      UI.state.mode = null;
      if (G) { UI.state.derived = UI.computeDerived(); UI.renderGame(); UI.scheduleAi(); }
      return false;
    }
    UI.state.mode = null;
    UI.state.hoverHex = null;
    if (G) {
      /* v0.10：战果 VP/CP 事件——扫描本次引擎调用新增的日志（+VP / +CP），合并进 toast；顶栏 VP/CP 已自动重绘 */
      var newLogs = [];
      var allLogs = G.log || [];
      if (UI._vpSeenLog == null || UI._vpSeenLog > allLogs.length) UI._vpSeenLog = allLogs.length;
      newLogs = allLogs.slice(UI._vpSeenLog);
      UI._vpSeenLog = allLogs.length;
      var vpEvs = [];
      newLogs.forEach(function (le) { (UI.vpEventsFromText ? UI.vpEventsFromText(le && le.text) : []).forEach(function (ev) { if (vpEvs.indexOf(ev) < 0) vpEvs.push(ev); }); });
      /* v0.13：回合开始轨道防御设施先手开火 → 汇总进 toast（同时保留详细日志） */
      var huntLogs = newLogs.filter(function (le) { return le && /【圣印/.test(le.text || ''); });
      if (huntLogs.length) {
        var huntTxt = huntLogs.map(function (le) { return le.text; }).join('；');
        if (opts.toast) opts.toast += ' · ' + huntTxt.slice(0, 90);
        else { opts.toast = huntTxt.slice(0, 150); opts.toastType = 'warn'; opts.duration = 4400; }
      }
      var cvLogs = newLogs.filter(function (le) { return le && /【航母(释放|维修)】/.test(le.text || ''); });
      if (cvLogs.length) {
        var cvTxt = cvLogs.map(function (le) { return le.text; }).join('；');
        if (opts.toast) opts.toast += ' · ' + cvTxt.slice(0, 90);
        else { opts.toast = cvTxt.slice(0, 150); opts.toastType = 'ok'; opts.duration = 4400; }
      }
      var boardLogs = newLogs.filter(function (le) { return le && /【跳帮】/.test(le.text || ''); });
      if (boardLogs.length) {
        var bTxt = boardLogs[boardLogs.length - 1].text.replace(/^【跳帮】/, '【跳帮】');
        if (opts.toast) opts.toast += ' · ' + bTxt.slice(0, 70);
        else { opts.toast = bTxt.slice(0, 110); opts.toastType = 'warn'; opts.duration = 4600; }
      }
      var defLogs = newLogs.filter(function (le) { return le && /【轨道防御】/.test(le.text || ''); });
      if (defLogs.length) {
        var dTxt = '轨道防御设施先手开火 ' + defLogs.length + ' 次';
        if (vpEvs.length) dTxt += '（' + vpEvs.join(' ') + '）';
        if (opts.toast) opts.toast += ' · ' + dTxt;
        else { opts.toast = dTxt + '（详见日志）'; opts.toastType = 'ok'; opts.duration = 4200; }
      }
      /* v0.71：任意来源触发透支（技能/自伤/广域/刀劈等未在上方 toast 写明的路径）——从新日志补一句，
         已有攻击 toast 自带「透支」文案时不重复。 */
      var odLogs = newLogs.filter(function (le) { return le && /【透支灵能】/.test(le.text || ''); });
      if (odLogs.length && !(opts.toast && /透支/.test(opts.toast))) {
        var odCounts = {};
        odLogs.forEach(function (le) {
          var m = /【透支灵能】(.+?) 受到致命伤害/.exec(le.text || '');
          var nm = m ? m[1] : '目标';
          odCounts[nm] = (odCounts[nm] || 0) + 1;
        });
        var odParts = Object.keys(odCounts).map(function (nm) {
          var c = odCounts[nm];
          return nm + (c > 1 ? '×' + c : '') + '（下次 AP −' + (2 * c) + '）';
        });
        var odAuto = '【透支灵能】' + odParts.join('、') + ' 触发保命：本次 HP 伤害减半，闪避减半 1 回合';
        if (opts.toast) { opts.toast += ' · ' + odAuto; opts.toastType = 'warn'; opts.duration = Math.max(opts.duration || 0, 5400); }
        else { opts.toast = odAuto; opts.toastType = 'warn'; opts.duration = 5400; }
      }
      if (UI.state.selectedUid) {
        var u = WG.getUnit(G, UI.state.selectedUid);
        if (!u || !UI.isActionable(u)) UI.state.selectedUid = null;
      }
      UI.forceLogRefresh();
      UI.state.derived = UI.computeDerived();
      var oldTok = (UI.captureTokens ? UI.captureTokens() : null);
      var mvUids = (UI.fxQueue || []).filter(function (f) { return f && f.type === 'move'; }).map(function (f) { return f.uid; });
      UI.renderGame();
      if (vpEvs.length && opts.toast) opts.toast = opts.toast + ' · 战果 ' + vpEvs.join(' ');
      if (opts.toast) UI.toast(opts.toast, opts.toastType || 'info', { duration: opts.duration || (vpEvs.length ? 4200 : 2300) });
      else if (vpEvs.length) UI.toast('战果：' + vpEvs.join(' · ') + '（顶栏 VP / CP 已更新）', 'ok', { duration: 3800 });
      if (UI.playFxQueue) { try { UI.playFxQueue(); } catch (e) { /* 打击感失败不影响规则 */ } }
      if (UI.tweenTokens && oldTok && mvUids.length) { try { UI.tweenTokens(oldTok, mvUids); } catch (e) {} }
      if (G.winner) { UI.stopAi(); UI.maybeShowVictory(); }
      else { UI.scheduleAi(); }
    }
    return true;
  };

  /* v0.6：增派指挥节点（dispatchCommand；1 AP + 2 CP + 每护航 1 CP；任务 2 轮后到达） */
  UI.doDispatch = function () {
    var G = UI.state.game, d = UI.state.derived || {}, dr = UI.state.dispatch;
    if (!G || !dr || !dr.uid) return false;
    if (!WG.dispatchCommand) { UI.toast('引擎尚未提供增派指挥节点接口', 'warn'); return false; }
    var res;
    try { res = WG.dispatchCommand(G, dr.uid, dr.targetLayer, dr.escorts); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
    var opts = {};
    if (res && res.ok) {
      var enc = !!res.intercepted;
      opts = {
        toast: enc ? ('增派已出发，但被拦截！护送指挥节点 → ' + UI.layerName(dr.targetLayer) + '层 · 战术层遭遇战 · 第 ' + res.arrivalRound + ' 轮到达') : ('增派已出发：' + UI.layerName(dr.targetLayer) + '层 · 护送 ' + dr.escorts + ' 架 · 预计第 ' + res.arrivalRound + ' 轮到达 · 未被拦截'),
        toastType: enc ? 'warn' : 'ok', duration: 4200
      };
      UI.state.dispatch = null;
      if (UI.fxQueue) UI.fxQueue.push({ type: 'formation', uid: dr.uid });
      if (enc && G.arenas.tactical) { UI.state.tab = 'tactical'; UI.state.lastPhase = null; UI.state.lastRound = null; }
    }
    return UI.afterEngineCall(res, opts);
  };

  /* v0.5：换队形（setFormation；1 AP；锚点不变） */
  UI.doFormation = function (shape) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !WG.setFormation) return false;
    var uid = d.sel.uid;
    var res;
    try { res = WG.setFormation(G, uid, shape); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
    var opts = {};
    if (res && res.ok) {
      var uNow = WG.getUnit(G, uid);
      var nm = (uNow && uNow.footprints && uNow.footprints[uNow.shape] && uNow.footprints[uNow.shape].name) || ('队形 ' + (Number(shape) + 1));
      opts = { toast: '已换为「' + nm + '」（1 AP；锚点不变）', toastType: 'ok' };
      if (UI.fxQueue) UI.fxQueue.push({ type: 'formation', uid: uid });
      UI.sfx('move');
    }
    return UI.afterEngineCall(res, opts);
  };

  UI.doMove = function (x, y) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return false;
    if (!d.reachKeys[x + ',' + y]) return false;
    var fromM = { x: d.sel.x, y: d.sel.y };
    var res;
    try { res = WG.moveUnit(G, d.sel.uid, x, y); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
    if (res && res.ok && UI.fxQueue) UI.fxQueue.push({ type: 'move', uid: d.sel.uid, from: [fromM.x, fromM.y], to: [x, y] });
    var mvOpts = {};
    if (res && res.ok) {
      var mvFree = res.free === true || res.apCost === 0;
      var mvAp = res.ap != null ? res.ap : d.sel.ap;
      mvOpts = { toast: '移动：' + (mvFree ? '战舰首移免费（0 AP）' : 'AP −' + (res.apCost != null ? res.apCost : 1)) + '；剩余 AP ' + mvAp + '；本回合已移动 ' + (res.moveCount != null ? res.moveCount : '?') + ' 次' + (mvAp > 0 || (UI.moveInfo && UI.moveInfo(G, WG.getUnit(G, d.sel.uid) || d.sel).free) ? '，可继续行动/再移动' : '，激活自动结束'), toastType: 'ok', duration: 3400 };
    }
    return UI.afterEngineCall(res, mvOpts);
  };

  /* v0.71：透支灵能结果短句（任意来源的致命伤害；攻击/技能结果通用）。
     结果可带 overdrawTargets[{name,count,cost}]；否则退回到主目标 overdraw 字段。 */
  UI.overdrawText = function (res) {
    if (!res || !(res.overdraw || res.overdrawAny || res.overdrawTargets)) return '';
    var arr = Array.isArray(res.overdrawTargets) ? res.overdrawTargets : [];
    var parts = [];
    arr.forEach(function (o) {
      if (!o) return;
      var cnt = Math.max(1, Number(o.count) || 1);
      var nm = o.name || (res.overdraw ? '目标' : '单位');
      parts.push(nm + (cnt > 1 ? '×' + cnt : '') + '（下次 AP −' + (2 * cnt) + (cnt > 1 ? '，每次 −2' : '') + '）');
    });
    if (!parts.length && res.overdraw) parts.push('目标（下次 AP −' + Number(res.overdrawCost || 2) + '）');
    if (!parts.length) return '';
    return '【透支灵能】' + parts.join('、') + '；闪避减半 1 回合（本次 HP 伤害减半）';
  };
  /* v0.70：攻击结果 toast（中心直击与范围分离；每发范围/每单位各自掷；6发；广域/刀劈特例）。
     旧内容（无 splashProfile）仍走 doAttack 里的旧分支。 */
  UI.v70AttackToast = function (res, ctx) {
    ctx = ctx || {};
    var shots = Math.max(1, Number(res.shots) || 1);
    var hits = Math.max(0, Number(res.hits) || 0);
    var preWs = ctx.preWs || null;
    var lcName = (preWs && preWs.lc && preWs.lc.name) || '陆行巡洋舰';
    var tBefore = ctx.tBefore || null;
    var areaSts = (res.splashTargets || []).slice();
    var areaHitSts = areaSts.filter(function (e) { return e && Number(e.hits) > 0; });
    var anyArea = areaHitSts.length > 0;
    var wideShots = Math.max(0, Number(res.wideShieldShots) || 0);
    var wideAbs = Math.max(0, Number(res.wideShieldAbsorb) || 0);
    var ffKind = res.friendlyFire ? '误伤友军' : (res.collateral ? '误中同格' : '');
    var bits = [];
    var lead;
    if (res.deflected) lead = '刀劈导弹！';
    else if (wideShots > 0 && hits === 0 && anyArea) lead = '【广域护盾】全吞直击，范围命中！';
    else if (wideShots > 0 && hits === 0) lead = '【广域护盾】全吞直击！';
    else if (hits > 0) lead = '命中！';
    else if (anyArea) lead = '中心未中，范围命中！';
    else lead = '未命中';
    if (res.deflected) bits.push('刀劈：' + (shots > 1 ? ('中心 ' + shots + ' 发中 ' + hits + ' 发') + '，' : '') + '直击 0');
    else if (hits > 0) { if (shots > 1) bits.push('中心 ' + shots + ' 发中 ' + hits + ' 发'); }
    else if (!wideShots && shots > 1) bits.push('中心 ' + shots + ' 发全失');
    if (wideShots > 0) {
      bits.push((hits > 0 ? '【广域护盾】' : '') + lcName + ' 全吞 ' + wideShots + ' 发直击，共 ' + wideAbs + '（' + (res.wideShieldShared ? '与自身护盾共用，' : '') + '剩 ' + (res.wideShieldLeft != null ? res.wideShieldLeft : '?') + '/' + ((preWs && preWs.max) || '?') + '）');
    }
    var dr = res.direct || null;
    if (dr) {
      var db = [];
      if (dr.shieldDamage) db.push('盾-' + dr.shieldDamage);
      if (dr.hpDamage) db.push('HP-' + dr.hpDamage);
      if (dr.killed) db.push('击毁');
      if (db.length) bits.push('直击：' + db.join(' '));
      else if (hits > 0 && !res.deflected && !wideShots) bits.push('直击：0');
    }
    var areaTxt;
    if (areaHitSts.length) {
      var sorted = areaHitSts.slice().sort(function (a, b) {
        var ak = a.killed ? 1 : 0, bk = b.killed ? 1 : 0;
        if (ak !== bk) return bk - ak;
        var da = (Number(a.hpDamage) || 0) + (Number(a.shieldDamage) || 0);
        var db2 = (Number(b.hpDamage) || 0) + (Number(b.shieldDamage) || 0);
        return db2 - da;
      });
      var top = sorted.slice(0, 2);
      var rest = sorted.slice(2);
      var terms = top.map(function (e) {
        var who = e.isTarget ? '主目标' : (e.name || '单位');
        var seg = who + ' 压' + e.overlap + '格，每命中合计' + e.cellDamage + '，命中' + e.hits + '/' + shots;
        var dd = [];
        if (e.shieldDamage) dd.push('盾-' + e.shieldDamage);
        if (e.hpDamage) dd.push('HP-' + e.hpDamage);
        if (e.killed) dd.push('击毁');
        return seg + (dd.length ? ' → ' + dd.join(' ') : '');
      });
      if (rest.length) {
        var rHp = 0, rSh = 0, rKills = 0;
        rest.forEach(function (e) { rHp += Number(e.hpDamage) || 0; rSh += Number(e.shieldDamage) || 0; if (e.killed) rKills++; });
        terms.push('另 ' + rest.length + ' 个单位（合计盾-' + rSh + ' HP-' + rHp + (rKills ? '，击毁 ' + rKills : '') + '）');
      }
      areaTxt = '范围：' + terms.join('；');
    } else if (areaSts.length) {
      areaTxt = '范围：' + areaSts.length + ' 个单位压到溅射格，但全部未命中';
    } else {
      areaTxt = '';
    }
    var wsa = res.wideShieldArea || [];
    var wsaTxt = '';
    if (wsa.length) {
      wsaTxt = '；范围额外削盾：' + wsa.map(function (a) {
        return (a.lcName || '陆行巡洋舰') + ' ' + (a.times || 1) + ' 次共 ' + (a.damage || 0);
      }).join('、');
    }
    var killTxt = (res.killed && !(dr && dr.killed)) ? '；主目标被击毁' : '';
    var odTxt = UI.overdrawText(res);
    var toast = (ffKind ? '【' + ffKind + '】' : '') + lead + (bits.length ? ' ' + bits.join('；') : '') + (areaTxt ? (bits.length ? '；' : ' ') + areaTxt : '') + wsaTxt + killTxt + (odTxt ? '；' + odTxt : '');
    var good = (hits > 0 || anyArea || !!res.deflected) && !(wideShots > 0 && hits === 0 && !anyArea);
    return { toast: toast, toastType: (res.overdraw || res.overdrawAny || ffKind || wideShots > 0) ? 'warn' : (good ? 'ok' : 'warn'), duration: Math.min(7600, 3600 + String(toast).length * 9) };
  };

  UI.doAttack = function (target) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable || !target) return false;
    var aFrom = { x: d.sel.x, y: d.sel.y };
    var tBefore = WG.getUnit(G, target.targetUid);
    var aTo = tBefore ? { x: tBefore.x, y: tBefore.y } : { x: aFrom.x, y: aFrom.y };
    /* v0.12：攻击前先记录同格搏杀信息（目标被转打/自伤后仍用来写 toast） */
    var preDuel = (UI.duelAttackInfo && tBefore && d.sel && d.sel.weapons && d.sel.weapons[target.weaponIndex]) ? UI.duelAttackInfo(G, d.sel, tBefore, d.sel.weapons[target.weaponIndex]) : null;
    /* v0.14：必中 / 对舰无视盾 / 广域护盾 / 步兵分散与火力下降（攻击前记录，供结果 toast） */
    var preW = (d.sel && d.sel.weapons) ? d.sel.weapons[target.weaponIndex] : null;
    var preAutoW = !!(preW && preW.autoHit), preIgnW = !!(preW && preW.ignoreShieldVsShip);
    var preWs = (UI.wideShieldInfo && preW) ? UI.wideShieldInfo(G, d.sel, tBefore, preW) : null;
    var preInfCap = (tBefore && UI.isInfantry && UI.isInfantry(tBefore) && UI.infantryCapOf) ? UI.infantryCapOf(tBefore) : 0;
    var preInfFire = (d.sel && UI.infantryFireFactor) ? UI.infantryFireFactor(d.sel) : 1;
    var res;
    try { res = WG.attack(G, d.sel.uid, target.targetUid, target.weaponIndex); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
    var opts = {};
    if (res && res.ok) {
      if (UI.fxQueue) UI.fxQueue.push({ type: 'attack', result: res, ax: aFrom.x, ay: aFrom.y, tx: aTo.x, ty: aTo.y });
      var wsAreaTxtN = (res.wideShieldArea && res.wideShieldArea.length) ? res.wideShieldArea.map(function (a) { return '【广域护盾】范围额外吸收 ' + a.damage + '（重叠 ' + a.overlap + ' 格 → 基础 splash × ' + Number(a.factor).toFixed(2) + '；护盾 -' + a.absorbed + '，剩 ' + a.left + '/' + (a.max != null ? a.max : '?') + '；与自身护盾共用；最后一击 floor 0、不溢出；范围内单位仍照常吃范围伤害）'; }).join('；') : '';
      var isV2Res = !res.selfHit && !!(res.splashProfile && res.splashProfile.enabled);
      if (isV2Res) {
        opts = UI.v70AttackToast(res, { tBefore: tBefore, preWs: preWs });
      } else if (res.selfHit) {
        opts = { toast: '同格近战误伤自己（自伤判定 ' + res.selfRoll + '≤25）：自身承受 ' + (res.damage || 0) + ' 伤害' + (res.selfKilled ? ' → 被击毁' : '') + (res.shieldDamage ? '（护盾 -' + res.shieldDamage + '）' : '') + '；攻击不命中目标', toastType: 'warn', duration: 4400 };
      } else if (res.wideShield) {
        var wsLcN = (preWs && preWs.lc && preWs.lc.name) || '陆行巡洋舰';
        var wsMaxN = (preWs && preWs.max) || (preWs && preWs.lc && preWs.lc.wideShieldMax) || '?';
        if (res.wideShieldShared) {
          opts = { toast: '【广域护盾】' + wsLcN + ' 整次全吞 ' + (res.damage || 0) + '（与自身护盾共用；护盾 -' + (res.wideShieldAbsorb != null ? res.wideShieldAbsorb : 0) + '，剩 ' + (res.wideShieldLeft != null ? res.wideShieldLeft : '?') + '/' + wsMaxN + '；不掷命中 / 不计规避 / 护甲；最后一击也全吞、不溢出到目标；目标未受伤' + (wsAreaTxtN ? '；直击全吞后仍结算范围 → ' + wsAreaTxtN + '；范围内单位照常吃范围伤害' : '；无范围伤害') + '）', toastType: 'warn', duration: 5200 };
        } else {
          opts = { toast: '【广域护盾】' + wsLcN + ' 吸收 ' + (res.wideShieldAbsorb != null ? res.wideShieldAbsorb : 0) + '（全额 ' + (res.damage || 0) + '；不计规避 / 护甲 / 命中；护盾剩 ' + (res.wideShieldLeft != null ? res.wideShieldLeft : '?') + '/' + wsMaxN + '）；目标未受伤', toastType: 'warn', duration: 4200 };
        }
      } else if (res.deflected) {
        var sTxt = (res.splash != null ? ' ' + res.splash + ' 点' : '') + (res.splashTargets && res.splashTargets.length ? '（波及 ' + res.splashTargets.length + ' 个单位）' : '');
        opts = { toast: '刀劈导弹！直击被劈开，仅受范围伤害' + sTxt + (wsAreaTxtN ? '；' + wsAreaTxtN : ''), toastType: 'ok' };
      } else if (res.hit) {
        var bits = [];
        var mShot = res.shots != null && Number(res.shots) > 1;
        if (mShot) bits.push(Number(res.shots) + ' 发中 ' + Number(res.hits != null ? res.hits : '?') + ' 发');
        if (res.shieldDamage) bits.push('护盾 -' + res.shieldDamage);
        if (res.hpDamage) bits.push('生命 -' + res.hpDamage);
        if (res.killed && tBefore && tBefore.spawnOnDeath) bits.push('【妖灵】被毁 → ' + (tBefore.spawnOnDeathLabel || '铁壁守卫') + ' 原地/就近出现（满状态；不产舰骸）');
        if (res.laserResist && !mShot) bits.push('烟幕减伤 −' + Math.round(Number(res.laserResist) * 100) + '%');
        if (res.overload) bits.push('【护盾过载】' + (res.overloadBody ? '身体 -' + res.overloadBody : ''));
        var odOld = UI.overdrawText(res);
        if (odOld) bits.push(odOld);
        if (res.crossfireSupp) bits.push('交叉压制 +' + res.crossfireSupp);
        if (res.suppressionAdded) bits.push('压制 +' + res.suppressionAdded);
        if (res.infantryFirepower != null && res.infantryFirepower < 1) bits.push('步兵火力 ' + Math.round(res.infantryFirepower * 100) + '%');
        if (res.infantryCap && !res.wideShield) bits.push('步兵分散每发上限 ' + res.infantryCap);
        if (preIgnW && tBefore && tBefore.ship) bits.push('对舰无视护盾（直扣 HP）');
        var ffKind = res.friendlyFire ? '误伤友军' : (res.collateral ? '误中同格' : '');
        var infNameD = (preDuel && preDuel.inf && preDuel.inf.name) || '同格步兵';
        var leadTxt = ffKind ? ('【' + ffKind + '】命中转为同格步兵「' + infNameD + '」' + (res.ffRoll != null ? '（40% 转打，判定 ' + res.ffRoll + '≤40）' : '') + '：') : '命中！';
        opts = { toast: leadTxt + (bits.length ? bits.join('，') : '造成伤害') + (wsAreaTxtN ? '；' + wsAreaTxtN : '') + (mShot ? '（逐段结算；总伤 ' + ((res.shieldDamage || 0) + (res.hpDamage || 0)) + '）' : '') + (res.killed ? (ffKind ? ' · 击毁同格步兵' : ' · 击毁目标') : '') + (preAutoW ? '（必中）' : (mShot || res.killed ? '' : (ffKind ? '' : '（掷 ' + res.roll + ' ≤ ' + res.hitChance + '）'))), toastType: (res.overdraw || res.overdrawAny || ffKind) ? 'warn' : 'ok', duration: (res.overdraw || res.overdrawAny || res.overload || mShot || ffKind) ? 4200 : undefined };
      } else {
        var mShot0 = res.shots != null && Number(res.shots) > 1;
        opts = { toast: '未命中' + (mShot0 ? '（' + Number(res.shots) + ' 发中 ' + Number(res.hits != null ? res.hits : 0) + ' 发）' : '（掷出 ' + res.roll + '，需要 ≤ ' + res.hitChance + '）'), toastType: 'warn' };
      }
    }
    return UI.afterEngineCall(res, opts);
  };

  UI.startAttack = function (wi) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    if (UI.state.mode && UI.state.mode.kind === 'attack' && UI.state.mode.weaponIndex === wi) {
      UI.cancelMode(); return;
    }
    var w = d.weapons[wi]; if (!w) return;
    if (!w.legal) {
      UI.toast(w.used ? '该武器本次激活已经射击过' : !w.apOk ? '行动点不足' : '当前没有可攻击的目标', 'warn');
      return;
    }
    if (UI.state.tab !== d.sel.arenaId) UI.state.tab = d.sel.arenaId;
    UI.state.mode = { kind: 'attack', weaponIndex: wi };
    UI.state.hoverHex = null;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  UI.startAbility = function (id) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel) return;
    if (UI.state.mode && UI.state.mode.kind === 'ability' && UI.state.mode.abilityId === id) {
      UI.cancelMode(); return;
    }
    var a = null;
    for (var i = 0; i < d.abilities.length; i++) if (d.abilities[i].id === id) a = d.abilities[i];
    if (!a) return;
    if (!a.ok) { UI.toast(a.reason || '当前无法使用该技能', 'warn'); return; }
    var ab = a.ability || {};
    /* v0.56：回合外技能（清空舰的“陨星之手（清空舰）”：0 AP / 1 CP）即使本阶段已行动完毕也可发动。 */
    if (!d.actionable && !ab.outOfTurn) return;
    if (ab.targetArena !== 'anyGround' && UI.state.tab !== d.sel.arenaId) UI.state.tab = d.sel.arenaId;
    if (ab.effect === 'heal' || ab.target === 'self') {
      var res;
      try { res = WG.useAbility(G, d.sel.uid, id, { x: d.sel.x, y: d.sel.y, arenaId: d.sel.arenaId }); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
      var opts = {};
      if (res && res.ok) {
        var bits = [];
        if (res.healed) bits.push('生命 +' + res.healed);
        if (res.shieldRestored) bits.push('护盾 +' + res.shieldRestored);
        if (res.apGain != null) bits.push('AP +' + res.apGain + '（' + (res.ap - res.apGain) + '→' + res.ap + '/' + (UI.maxAPFor ? UI.maxAPFor(G, d.sel) : '?') + (res.apGain === 0 ? '；已满' : '') + '）');
        if (ab.effect === 'restoreAP') bits.push((ab.cpCost != null ? ab.cpCost : 3) + ' CP；每单位一次');
        if (ab.effect === 'rangeDebuff') {
          var jamN = (res.affected && res.affected.length) || 0;
          bits.push('半径 ' + (res.radius != null ? res.radius : (ab.radius != null ? ab.radius : 4)) + ' 内 ' + jamN + ' 个敌方单位武器射程 ×' + (res.rangeMultiplier != null ? res.rangeMultiplier : (ab.rangeMultiplier != null ? ab.rangeMultiplier : 0.5)) + '（向下取整、最低 ' + (res.minWeaponRange != null ? res.minWeaponRange : (ab.minWeaponRange != null ? ab.minWeaponRange : 1)) + '；至第 ' + (res.untilRound != null ? res.untilRound : (G.round + (ab.durationRounds != null ? ab.durationRounds : 1))) + ' 轮结束；刷新不叠加；无伤；不影响技能/轨道/跳帮/陨星）');
        }
        opts = { toast: (ab.name || '技能') + '：' + (bits.join('，') || '已生效'), toastType: ab.effect === 'rangeDebuff' ? 'warn' : 'ok', duration: (ab.effect === 'restoreAP' || ab.effect === 'rangeDebuff') ? 4600 : undefined };
      }
      if (res && res.ok && ab.effect === 'rangeDebuff' && UI.fxQueue) UI.fxQueue.push({ type: 'ability', ab: ab, result: res, cx: d.sel.x, cy: d.sel.y, arenaId: d.sel.arenaId, casterX: d.sel.x, casterY: d.sel.y, victims: res.affected || [] });
      UI.afterEngineCall(res, opts);
      return;
    }
    UI.state.mode = { kind: 'ability', abilityId: id };
    UI.state.hoverHex = null;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  UI.doRotate = function (dir) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    var res;
    try { res = WG.rotateUnit(G, d.sel.uid, dir); } catch (e) { res = { ok: false, error: e.message }; }
    UI.afterEngineCall(res, res && res.ok ? { toast: UI.unitDisplayName(d.sel) + ' 转向 → ' + UI.dirName(dir) + '：0 AP；本次激活命中 −' + (res.hitPenalty != null ? res.hitPenalty : 15) + '（攻击后 / 结束激活清除）', toastType: 'warn', duration: 2400 } : null);
  };

  UI.doOverwatch = function () {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    var res;
    try { res = WG.setOverwatch(G, d.sel.uid); } catch (e) { res = { ok: false, error: e.message }; }
    UI.afterEngineCall(res, res && res.ok ? { toast: UI.unitDisplayName(d.sel) + ' 进入警戒', toastType: 'ok', duration: 1800 } : null);
  };

  /* v0.72：天使之羽暂存待命（保留 AP，不结束激活） */
  UI.doHoldActivation = function () {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    if (!WG.holdActivation) { UI.toast('引擎尚未提供暂存待命接口', 'warn'); return; }
    var uid = d.sel.uid, name = UI.unitDisplayName(d.sel);
    var res;
    try { res = WG.holdActivation(G, uid); } catch (e) { res = { ok: false, error: e.message }; }
    if (res && res.ok) UI.clearSelection();
    UI.afterEngineCall(res, (res && res.ok) ? { toast: '「' + name + '」AP 已保留：请先激活另一支己方单位；之后可再次激活她（本阶段最多两次）', toastType: 'ok', duration: 3600 } : null);
  };

  UI.doEndActivation = function () {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    var uid = d.sel.uid, name = UI.unitDisplayName(d.sel), ap = d.sel.ap;
    var run = function () {
      var res;
      try { res = WG.endActivation(G, uid); } catch (e) { res = { ok: false, error: e.message }; }
      UI.afterEngineCall(res);
    };
    if (ap > 0) {
      UI.confirm({
        title: '结束行动？',
        message: '「' + name + '」还有 ' + ap + ' 点行动点未使用，确定结束它的激活吗？',
        confirmText: '结束行动'
      }).then(function (ok) { if (ok) run(); });
    } else {
      run();
    }
  };

  UI.startReinforce = function (side, index) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || G.winner) return;
    var can = d.canReinforce && d.canReinforce[side];
    if (!can || !can.ok) { UI.toast((can && can.reason) || '当前无法增援', 'warn'); return; }
    if (UI.state.mode && UI.state.mode.kind === 'reinforce' && UI.state.mode.side === side && UI.state.mode.reserveIndex === index) {
      UI.cancelMode(); return;
    }
    var tpl = null;
    for (var i = 0; i < can.templates.length; i++) if (can.templates[i].index === index) tpl = can.templates[i];
    if (!tpl || !tpl.entryHexes || !tpl.entryHexes.length) { UI.toast('该单位当前没有可用的入场格', 'warn'); return; }
    if (UI.state.tab !== G.phase) UI.state.tab = G.phase;
    UI.state.mode = { kind: 'reinforce', side: side, reserveIndex: index };
    UI.state.hoverHex = null;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  UI.doReinforceAt = function (x, y) {
    var G = UI.state.game, m = UI.state.mode, d = UI.state.derived || {};
    if (!G || !m || m.kind !== 'reinforce') return;
    if (!d.entryHexes || !d.entryHexes.some(function (h) { return h.x === x && h.y === y; })) return;
    var res;
    try { res = WG.reinforce(G, m.side, m.reserveIndex, x, y); } catch (e) { res = { ok: false, error: e.message }; }
    if (res && res.ok) {
      var justName = (d.reinforceTemplate && d.reinforceTemplate.name) || '预备队';
      UI.state.selectedUid = res.unitUid || null;
      UI.state.mode = null;
      UI.state.derived = UI.computeDerived();
      UI.afterEngineCall(res, { toast: '增援抵达：' + justName + ' 已进入战场', toastType: 'ok' });
    } else {
      UI.afterEngineCall(res);
    }
  };

  /* ============================== 多域转场 ============================== */
  /** 执行一次转场（同战场或跨战场）；target = {arenaId,x,y} */
  UI.performDomainSwitch = function (toDomain, target) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return false;
    if (!WG.switchDomain) { UI.toast('当前引擎不支持转场（缺少 WG.switchDomain）。', 'error'); return false; }
    if (!target || target.arenaId == null) { UI.toast('缺少转场落点。', 'error'); return false; }
    var res;
    try { res = WG.switchDomain(G, d.sel.uid, toDomain, { arenaId: target.arenaId, x: target.x, y: target.y }); }
    catch (e) { console.error(e); res = { ok: false, error: e.message }; }
    var opts = {};
    if (res && res.ok) {
      var name = UI.unitDisplayName(d.sel);
      var toName = UI.domainName(res.toDomain || toDomain);
      var changed = !!res.arenaChanged;
      var dest = G.arenas[res.arenaId || target.arenaId];
      var cost = res.cost != null ? res.cost : ((d.switchInfo && d.switchInfo.cost != null) ? d.switchInfo.cost : (d.transition ? d.transition.switchAPCost : 0));
      opts = {
        toast: name + (changed ? ' 转场至 ' + (dest ? dest.name : '目标战场') + '：' : ' 转为') + '「' + toName + '」形态（消耗 ' + cost + ' AP）' + (changed ? '；本次激活结束' : ''),
        toastType: 'ok', duration: 2800
      };
      /* 跨战场后本次激活结束：视图回到当前阶段战场（若阶段已推进到目标战场则切到它） */
      if (changed) UI.state.tab = G.phase;
    }
    return UI.afterEngineCall(res, opts);
  };

  /** 同战场直切按钮（ground ↔ air）；target 传当前格 */
  UI.startDomainSwitch = function (toDomain, arenaId, x, y) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    UI.performDomainSwitch(toDomain, { arenaId: arenaId, x: Number(x), y: Number(y) });
  };

  /** 跨战场转场：进入选格模式并切到目标战场 */
  UI.startDomainTarget = function (toDomain, arenaId) {
    var G = UI.state.game, d = UI.state.derived || {};
    if (!G || !d.sel || !d.actionable) return;
    if (!WG.switchDomain || !WG.getDomainSwitches) { UI.toast('当前引擎不支持转场。', 'error'); return; }
    var sw = d.switchInfo;
    if (!sw || !sw.ok || !Array.isArray(sw.options)) { UI.toast((sw && sw.error) || '当前无法转场', 'warn'); return; }
    var opt = sw.options.filter(function (o) { return !o.sameArena && o.toDomain === toDomain && o.arenaId === arenaId; })[0];
    if (!opt || !Array.isArray(opt.targets) || !opt.targets.length) { UI.toast('该战场当前没有合法落点。', 'warn'); return; }
    /* 再次点击同一个按钮 → 取消 */
    if (UI.state.mode && UI.state.mode.kind === 'domain' && UI.state.mode.toDomain === toDomain && UI.state.mode.arenaId === arenaId) {
      UI.cancelMode(); return;
    }
    UI.state.mode = { kind: 'domain', toDomain: toDomain, arenaId: arenaId };
    UI.state.tab = arenaId;
    UI.state.hoverHex = null;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  /* ============================== 地图点击 ============================== */
  UI.handleHexClick = function (x, y, fromUid) {
    var G = UI.state.game;
    if (!G || G.winner || (UI.anyModalOpen && UI.anyModalOpen())) return;
    var d = UI.state.derived || UI.computeDerived();
    var mode = UI.state.mode;
    var tab = UI.state.tab;
    var xyKey = x + ',' + y;
    var key = tab + ',' + xyKey;
    var clickedU = fromUid ? WG.getUnit(G, fromUid) : null;
    var clickedEnemy = !!(clickedU && d.sel && clickedU.side !== d.sel.side);
    if (mode && mode.kind === 'attack') {
      /* v0.7 #9：目标模式点敌人 = 选目标（含 footprint 任意格 / 空地同格先按 uid 匹配），绝不打开敌方面板 */
      var t = (fromUid && d.attackTargets[fromUid]) || d.attackByHex[xyKey];
      if (t) { UI.doAttack(t); return; }
      UI.state.mode = null;
      if (clickedEnemy) { UI.state.derived = UI.computeDerived(); UI.renderGame(); if (UI.toast) UI.toast('该格不是当前武器的合法目标（点击己方单位切换 / Esc 取消）', 'warn', { duration: 1500 }); return; }
      if (fromUid && fromUid !== UI.state.selectedUid) UI.state.selectedUid = fromUid;
      UI.state.derived = UI.computeDerived();
      UI.renderGame();
      return;
    }
    if (mode && mode.kind === 'ability') {
      var abG = d.currentAbility || {};
      if (abG.targetArena === 'anyGround' && G.arenas && G.arenas[tab] && G.arenas[tab].type === 'orbit') {
        UI.state.mode = null;
        UI.state.derived = UI.computeDerived();
        UI.renderGame();
        if (UI.toast) UI.toast('轨道支援只能选地面 / 空中目标（不能把目标定在轨道层）', 'warn', { duration: 2200 });
        return;
      }
      var at = d.abilityKeys[key];
      /* v0.63：按目标单位选目标的技能（如瞬移弹）：点到 footprint 非锚点格时也能通过 fromUid 命中 */
      if (!at && fromUid != null) {
        var atU = (d.abilityTargets || []).filter(function (t) { return t && t.targetUid === fromUid; })[0];
        if (atU) at = atU;
      }
      /* 若点的是背景格（无 fromUid），也按占格上的实际单位找合法 targetUid */
      if (!at && fromUid == null && UI.unitAtCell) {
        var uAt63 = UI.unitAtCell(G, tab, x, y);
        if (uAt63) {
          var atU2 = (d.abilityTargets || []).filter(function (t) { return t && t.targetUid === uAt63.uid; })[0];
          if (atU2) at = atU2;
        }
      }
      if (at) {
        var ab = d.currentAbility || {};
        var res;
        var specialBefore = UI.strikeSpecial ? UI.strikeSpecial(G, ab, tab, x, y) : null;
        var lockFx = ab.effect === 'orbitalLaser' ? UI.laserTargetAt(G, tab, x, y) : null;
        var cxFx = lockFx ? lockFx.x : x, cyFx = lockFx ? lockFx.y : y;
        var pvFx = UI.orbitalPreview ? UI.orbitalPreview(G, ab, tab, cxFx, cyFx) : null;
        var abTgtObj = { x: x, y: y, arenaId: tab };
        if (at && at.targetUid != null) abTgtObj.targetUid = at.targetUid;
        if (at && at.objectiveId != null) abTgtObj.objectiveId = at.objectiveId;
        try { res = WG.useAbility(G, d.sel.uid, mode.abilityId, abTgtObj); } catch (e) { console.error(e); res = { ok: false, error: e.message }; }
        var opts = {};
        if (res && res.ok) {
          if (UI.fxQueue) UI.fxQueue.push({ type: 'ability', ab: ab, result: res, cx: cxFx, cy: cyFx, arenaId: tab, victims: pvFx ? pvFx.units : [] });
          if (ab.effect === 'boardShip') {
            var bShipN = res.shipName || ((WG.getUnit(G, res.targetUid) || {}).name) || '敌舰';
            opts = { toast: '跳帮：' + UI.unitDisplayName(d.sel) + ' 从破损装甲突入「' + bShipN + '」（已损失 HP 高于最大HP×1/4）→ 该舰清空、转联合体控制（每回合 AP1；保留 HP/盾/武器/移动力；不毁不产舰骸）；立刻按击沉给 VP；Angel 结束激活并脱离；占格贴边即撤离并额外 VP；帝国击沉清空舰不给 VP', toastType: 'warn', duration: 5000 };
          } else if (ab.effect === 'orbitalLaser') {
            opts = { toast: (ab.name || '技能') + '：已锁定目标，命中 ' + (res.affected || 0) + ' 个单位（无差别，含友军）', toastType: 'warn' };
          } else if (ab.effect === 'strike') {
            if (res.intercepted) {
              opts = { toast: '【轨道拦截】' + (res.interceptorName || '天使之羽') + ' 在轨道拦截了「' + (ab.name || '轨道轰炸') + '」（天使之羽 AP −1；轰炸未落地、无伤害、无弹坑）', toastType: 'warn', duration: 4600 };
            } else {
            var terrainTxt = ab.addTerrain ? UI.terrainName(ab.addTerrain) : '';
            var noDisc = !!(ab.affects === 'all' || res.friendlyFire || (specialBefore && specialBefore.triggered));
            var toastTxt;
            if (noDisc) toastTxt = (ab.name || '技能') + '：无差别命中 ' + (res.affected || 0) + ' 个单位（含友军）' + (terrainTxt ? '，生成「' + terrainTxt + '」' : '');
            else if (ab.addTerrain && !(Number(ab.damage) > 0)) toastTxt = (ab.name || '技能') + '：已生成「' + terrainTxt + '」';
            else toastTxt = (ab.name || '技能') + '：命中 ' + (res.affected || 0) + ' 个单位' + (ab.addTerrain ? '，生成「' + terrainTxt + '」' : '');
            /* v0.13：帝国轨道轰炸（原轨道齐射）命中天使之羽 → 黑棱 +1 CP（每发最多 1；缴获齐射不触发；封顶 cpCap） */
            if (res.cpRefund != null && Number(res.cpRefund) > 0) toastTxt += '；命中天使之羽：黑棱 +' + res.cpRefund + ' CP（轨道轰炸嘉奖）';
            opts = { toast: toastTxt, toastType: noDisc ? 'warn' : 'ok' };
            }
          } else if (ab.effect === 'wreckPush') {
            if (ab.requiresWreckToken) opts = { toast: (ab.name || '陨星之手') + '：舰骸砸落！' + (res.affected != null ? '命中 ' + res.affected + ' 个单位' : '') + '（消耗 1 枚舰骸标记；生成舰骸地形）', toastType: 'warn', duration: 3200 };
            else if (ab.requiresWreckAdjacent) opts = { toast: (ab.name || '陨星之手') + '：舰骸砸落！' + (res.affected != null ? '命中 ' + res.affected + ' 个单位' : '') + '（1 AP；残骸从原地消失并砸向目标；生成舰骸地形）', toastType: 'warn', duration: 3200 };
          } else if (ab.effect === 'clearedShipStrike') {
            opts = { toast: (res.clearedShipThrow ? '陨星之手（清空舰）：附近天使把清空舰砸向地面' : '全速冲地：清空舰冲向地面') + '！' + (res.affected != null ? '命中 ' + res.affected + ' 个单位（无差别，含友军）' : '未波及单位') + '（生成舰骸地形；战舰被消耗、不产舰骸、不给帝国 VP）', toastType: 'warn', duration: 4200 };
          } else if (ab.effect === 'markTarget') {
            var mkU = res && res.targetUid != null ? WG.getUnit(G, res.targetUid) : null;
            opts = { toast: (ab.name || '目标标记') + '：' + ((mkU && UI.unitDisplayName(mkU)) || '目标') + ' 被标记 · 高萌攻击 +' + (ab.markBonus != null ? ab.markBonus : 10) + ' 命中（至第 ' + (res.markedUntilRound != null ? res.markedUntilRound : (G.round + (ab.durationRounds != null ? ab.durationRounds : 1))) + ' 轮结束；不叠层）', toastType: 'warn', duration: 3600 };
          } else if (ab.effect === 'sabotage' || ab.target === 'objective') {
            var objS = null;
            var arS = G.arenas[tab];
            if (arS && at.objectiveId) objS = (arS.objectives || []).filter(function (o) { return o.id === at.objectiveId; })[0];
            var sabVpS = (res && res.vp != null) ? res.vp : (UI.vpRules ? UI.vpRules(G).sabotage : 3);
            opts = { toast: (ab.name || '断点破坏') + '：据点「' + ((objS && objS.name) || at.objectiveId || '?') + '」已受损 → 收益减半（仍可占领；有效 VP ' + (objS ? UI.objectiveEffectiveVp(objS) : '?') + ' / 原 ' + (objS && objS.vp != null ? objS.vp : '?') + '）· Apex +' + sabVpS + ' VP', toastType: 'warn', duration: 4200 };
          }
        }
        UI.afterEngineCall(res, opts);
      } else {
        UI.state.mode = null;
        if (clickedEnemy) { UI.state.derived = UI.computeDerived(); UI.renderGame(); if (UI.toast) UI.toast('该格不是当前技能的合法目标 / 落点（Esc 取消）', 'warn', { duration: 1500 }); return; }
        if (fromUid && fromUid !== UI.state.selectedUid) UI.state.selectedUid = fromUid;
        UI.state.derived = UI.computeDerived();
        UI.renderGame();
      }
      return;
    }
    if (mode && mode.kind === 'domain') {
      var dt = d.domainKeys && d.domainKeys[key];
      if (dt) {
        UI.performDomainSwitch(mode.toDomain, { arenaId: tab, x: x, y: y });
      } else {
        UI.state.mode = null;
        if (clickedEnemy) { UI.state.derived = UI.computeDerived(); UI.renderGame(); if (UI.toast) UI.toast('该格不是可转场的落点（Esc 取消）', 'warn', { duration: 1500 }); return; }
        if (fromUid && fromUid !== UI.state.selectedUid) {
          UI.state.selectedUid = fromUid;
          UI.state.tab = tab;
        } else if (d.sel && d.sel.arenaId) {
          UI.state.tab = d.sel.arenaId;
        }
        UI.state.derived = UI.computeDerived();
        UI.renderGame();
      }
      return;
    }
    if (mode && mode.kind === 'reinforce') {
      if (d.entryHexes && d.entryHexes.some(function (h) { return h.x === x && h.y === y; })) {
        UI.doReinforceAt(x, y);
      } else {
        UI.state.mode = null;
        UI.state.derived = UI.computeDerived();
        UI.renderGame();
      }
      return;
    }
    // 空闲状态：移动 / 取消选择
    if (d.sel && d.actionable && d.sel.arenaId === tab && d.reachKeys[xyKey]) {
      UI.doMove(x, y);
      return;
    }
    if (fromUid) {
      UI.state.selectedUid = fromUid; UI.state.mode = null;
      UI.state.derived = UI.computeDerived(); UI.renderGame();
      return;
    }
    if (UI.state.selectedUid) {
      UI.clearSelection();
      UI.state.derived = UI.computeDerived();
      UI.renderGame();
    }
  };

  UI.onMapClick = function (e) {
    var G = UI.state.game;
    if (!G || G.winner) return;
    if (UI.state._suppressClick) { UI.state._suppressClick = false; return; }
    if (UI.anyModalOpen && UI.anyModalOpen()) return;
    var unitEl = e.target && e.target.closest ? e.target.closest('[data-uid]') : null;
    if (unitEl) {
      var uid = unitEl.getAttribute('data-uid');
      var u = WG.getUnit(G, uid);
      if (!u) return;
      if (UI.state.mode) { UI.handleHexClick(u.x, u.y, uid); return; }
      if (UI.state.selectedUid === uid) {
        /* 同格多单位（空地叠）：再次点击当前单位循环到同格下一个单位 */
        var stackNow = UI.unitsAtCell ? UI.unitsAtCell(G, UI.state.tab, u.x, u.y) : [];
        if (stackNow.length > 1) {
          var idxS = -1; stackNow.forEach(function (su, i) { if (su.uid === uid) idxS = i; });
          var nxtS = stackNow[(idxS + 1) % stackNow.length];
          if (nxtS && nxtS.uid !== uid) UI.selectUnit(nxtS.uid);
        }
        return;
      }
      UI.selectUnit(uid);
      return;
    }
    var hexEl = e.target && e.target.closest ? e.target.closest('[data-xy]') : null;
    if (hexEl) {
      var p = hexEl.getAttribute('data-xy').split(',');
      UI.handleHexClick(+p[0], +p[1]);
    }
  };

  /* v0.7 大地图：拖拽平移（wrap 用 CSS 缩放） */
  UI.onMapDown = function (e) {
    if (!UI.state.mapGeom || e.button !== 0) return;
    var t = e.target;
    if (t && t.closest && t.closest('.map-zoom')) return;
    var pan = UI.state.mapPan || { x: 0, y: 0 };
    UI.state._drag = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, moved: false };
  };
  UI.onMapDrag = function (e) {
    var dr = UI.state._drag; if (!dr) return;
    var dx = e.clientX - dr.sx, dy = e.clientY - dr.sy;
    if (!dr.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    dr.moved = true;
    var z = Number(UI.state.mapZoom) || 1;
    var wrap = UI.$('#map-wrap');
    var maxX = Math.max(60, (wrap ? wrap.clientWidth : 1000) * 0.5 * Math.max(0, z - 1) + 40);
    var maxY = Math.max(60, (wrap ? wrap.clientHeight : 700) * 0.5 * Math.max(0, z - 1) + 40);
    UI.state.mapPan = { x: UI.clamp(dr.px + dx, -maxX, maxX), y: UI.clamp(dr.py + dy, -maxY, maxY) };
    UI.state.mapZoomMode = 'manual';
    if (UI.applyMapTransform) UI.applyMapTransform();
    if (UI.clearHoverPreview) UI.clearHoverPreview();
    if (e.cancelable) e.preventDefault();
  };
  UI.onMapUp = function () {
    var dr = UI.state._drag; if (!dr) return;
    UI.state._drag = null;
    if (dr.moved) { UI.state._suppressClick = true; setTimeout(function () { UI.state._suppressClick = false; }, 80); }
  };
  UI.onMapWheel = function (e) {
    if (!UI.state.mapGeom) return;
    if (e.cancelable) e.preventDefault();
    var z = Number(UI.state.mapZoom) || 1;
    var nz = UI.clamp(z * (e.deltaY < 0 ? 1.13 : 0.885), 0.7, 3);
    if (UI.setMapZoom) UI.setMapZoom(nz, 'manual');
  };

  /* 悬停：技能范围预览 / 攻击目标提示 */
  UI.onMapMove = function (e) {
    var G = UI.state.game; var geom = UI.state.mapGeom;
    if (!G || !geom || geom.arenaId !== UI.state.tab) return;
    var svg = UI.$('.map-svg'); if (!svg) return;
    var rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var sx = (e.clientX - rect.left) * (geom.svgW / rect.width);
    var sy = (e.clientY - rect.top) * (geom.svgH / rect.height);
    var hex = WG.pixelToHex((sx - geom.tx) / geom.size, (sy - geom.ty) / geom.size, 1);
    var arena = G.arenas[UI.state.tab];
    if (!WG.inBounds(arena, hex.x, hex.y)) { UI.clearHoverPreview(); return; }
    var key = hex.x + ',' + hex.y;
    if (UI.state.hoverHex === key) return;
    UI.state.hoverHex = key;
    var layer = svg.querySelector('.hover-layer'); if (!layer) return;
    var d = UI.state.derived || {};
    var mode = UI.state.mode;
    var html = '';
    if (mode && mode.kind === 'ability' && d.currentAbility) {
      var ab = d.currentAbility;
      var radiusAb = ab.radius != null ? Number(ab.radius) : (ab.impactRadius != null ? Number(ab.impactRadius) : 0);
      var hoverValid = d.anyGround ? true : !!d.abilityKeys[UI.state.tab + ',' + key];
      var centerHex = null, lockUnit = null;
      if (ab.effect === 'orbitalLaser') {
        lockUnit = UI.laserTargetAt(G, UI.state.tab, hex.x, hex.y);
        if (lockUnit) { centerHex = { x: lockUnit.x, y: lockUnit.y }; hoverValid = true; }
        else hoverValid = false;
      } else if (ab.effect === 'strike' || ab.effect === 'wreckPush') {
        centerHex = { x: hex.x, y: hex.y };
      }
      if (centerHex && hoverValid) {
        var radiusUse = ab.effect === 'strike' ? radiusAb : (ab.effect === 'orbitalLaser' ? (radiusAb || 1) : Math.max(ab.impactRadius || 0, ab.terrainRadius || 0));
        if (radiusUse > 0) {
          var cells = WG.hexesInRadius(centerHex.x, centerHex.y, radiusUse);
          for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!WG.inBounds(arena, c.x, c.y)) continue;
            var center = (function (cx, cy) {
              var p = geom.centers[cx + ',' + cy]; if (!p) return null;
              return { x: p.x * geom.size + geom.tx, y: p.y * geom.size + geom.ty };
            })(c.x, c.y);
            if (!center) continue;
            html += '<polygon class="hl-blast" points="' + UI._hexPoints(center.x, center.y, geom.size - 2) + '"/>';
          }
        }
      }
      /* v0.5：轨道齐射 / 轨道激光按距离预览（无差别、友军也伤、按 footprint 最近格距） */
      var isOrbPreview = centerHex && hoverValid && (ab.effect === 'orbitalLaser' || ab.effect === 'wreckPush' || (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) || (ab.effect === 'strike' && ab.affects === 'all'));
      if (isOrbPreview) {
        try {
          var pv = UI.orbitalPreview(G, ab, UI.state.tab, centerHex.x, centerHex.y);
          pv.units.forEach(function (v) {
            var pu = geom.centers[v.x + ',' + v.y]; if (!pu) return;
            var ux = pu.x * geom.size + geom.tx, uy = pu.y * geom.size + geom.ty;
            html += '<g class="hover-dmg' + (v.friendly ? ' friendly' : '') + '" transform="translate(' + ux.toFixed(1) + ',' + (uy - geom.size * 0.86).toFixed(1) + ')"><rect x="-18" y="-9" width="36" height="18" rx="5"/><text x="0" y="0.5" text-anchor="middle" dominant-baseline="central" fill="' + (v.friendly ? '#ff9db0' : '#ffe7a8') + '">-' + v.damage + '</text></g>';
          });
          var dmgAb = Array.isArray(ab.damageByDistance) ? ab.damageByDistance : [];
          var wlabelV5;
          if (ab.effect === 'orbitalLaser') wlabelV5 = '锁定 ' + (lockUnit ? lockUnit.name : '目标') + ' · 无差别 ' + (dmgAb[0] != null ? dmgAb[0] : 12) + '/' + (dmgAb[1] != null ? dmgAb[1] : 4) + ' · 友军 ' + pv.friendlies + ' 个';
          else if (ab.effect === 'wreckPush') {
            var wfDmg = (Array.isArray(ab.damageByDistance) && ab.damageByDistance.length) ? ab.damageByDistance.slice(0, 4).join('/') : (ab.damage != null ? ab.damage : 11);
            wlabelV5 = (ab.affects === 'all' ? '无差别 ' : '') + wfDmg + ' · 半径 ' + (ab.impactRadius != null ? ab.impactRadius : 3) + (ab.affects === 'all' ? ' · 友军 ' + pv.friendlies + ' 个在半径内' : ' · 命中敌方 ' + pv.enemies + ' 个') + (ab.requiresWreckAdjacent ? ' · 需相邻舰骸（同战场 ≤1 格；1 AP）' : ' · 需舰骸 1 枚');
          } else wlabelV5 = '无差别 ' + dmgAb.slice(0, 3).join('/') + ' · 友军 ' + pv.friendlies + ' 个在半径内';
          var pcH = geom.centers[centerHex.x + ',' + centerHex.y];
          if (pcH) {
            var wcx = pcH.x * geom.size + geom.tx, wcy = pcH.y * geom.size + geom.ty;
            var wlw = Math.min(geom.svgW - 12, Math.max(120, wlabelV5.length * 11 + 28));
            var wlx = Math.max(wlw / 2 + 6, Math.min(geom.svgW - wlw / 2 - 6, wcx));
            var wly = Math.max(26, wcy - geom.size * 2.35);
            html += '<g class="hover-warn" transform="translate(' + wlx.toFixed(1) + ',' + wly.toFixed(1) + ')">' +
              '<rect x="' + (-wlw / 2).toFixed(1) + '" y="-13" width="' + wlw.toFixed(1) + '" height="26" rx="7"/>' +
              '<text x="0" y="0.5" text-anchor="middle" dominant-baseline="central">' + UI.esc(wlabelV5) + '</text></g>';
          }
        } catch (e) { /* 预览失败不影响操作 */ }
      } else if (centerHex && hoverValid && ab.friendlyFireWhen && UI.strikeSpecial) {
        /* 旧 v0.4 内容兼容：仅半径内有敌方地面天使时提示「特批无差别」 */
        try {
          var trigH = UI.strikeSpecial(G, ab, UI.state.tab, hex.x, hex.y);
          if (trigH && trigH.triggered) {
            var pcH2 = geom.centers[key];
            if (pcH2) {
              var wcx2 = pcH2.x * geom.size + geom.tx, wcy2 = pcH2.y * geom.size + geom.ty;
              var wlabel2 = trigH.friendlyInRadius > 0 ? ('特批无差别 · 友军 ' + trigH.friendlyInRadius + ' 个在半径内') : '特批无差别 · 友军也会受伤';
              var wlw2 = wlabel2.length * 11.5 + 26;
              var wlx2 = Math.max(wlw2 / 2 + 6, Math.min(geom.svgW - wlw2 / 2 - 6, wcx2));
              var wly2 = Math.max(26, wcy2 - geom.size * 2.35);
              html += '<g class="hover-warn" transform="translate(' + wlx2.toFixed(1) + ',' + wly2.toFixed(1) + ')">' +
                '<rect x="' + (-wlw2 / 2).toFixed(1) + '" y="-13" width="' + wlw2.toFixed(1) + '" height="26" rx="7"/>' +
                '<text x="0" y="0.5" text-anchor="middle" dominant-baseline="central">' + UI.esc(wlabel2) + '</text></g>';
            }
          }
        } catch (e) { /* 预览失败不影响操作 */ }
      }
    }
    layer.innerHTML = html;
  };
  UI.clearHoverPreview = function () {
    UI.state.hoverHex = null;
    var svg = UI.$('.map-svg');
    if (svg) { var layer = svg.querySelector('.hover-layer'); if (layer) layer.innerHTML = ''; }
  };

  /* ============================== AI 自动回合 ============================== */
  UI.stateSig = function (G) {
    var units = 0, unitSig = [];
    Object.keys(G.arenas || {}).forEach(function (a) {
      ((G.arenas[a] && G.arenas[a].units) || []).forEach(function (u) {
        units++;
        // v0.39：把单位自身状态也算进签名；否则“只结束激活/只转向/只进入警戒”这类不写日志的动作会被误判成没进展，AI 演示就卡住。
        unitSig.push([u.uid, u.x, u.y, u.hp, u.shield, u.ap, u.done ? 1 : 0, u.facing, u.overwatch ? 1 : 0, u.suppression || 0, (u.entangledBy || []).join('.')].join(':'));
      });
    });
    unitSig.sort();
    return [G.round, G.phase, G.activeSide, G.log ? G.log.length : 0, G.winner || '', G.vp ? G.vp.concord : 0, G.vp ? G.vp.apex : 0,
      G.cp ? G.cp.concord : 0, G.cp ? G.cp.apex : 0, units, (G.pendingWrecks || []).length, G.uidCounter || 0, unitSig.join(',')].join('|');
  };
  UI.resetAi = function () {
    var ai = UI.state.ai;
    if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
    ai.running = false; ai.paused = false; ai.stalled = false; ai.error = ''; ai.missing = false;
  };
  UI.stopAi = function () {
    var ai = UI.state.ai;
    if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
    ai.running = false;
  };
  UI.scheduleAi = function () {
    var G = UI.state.game, ai = UI.state.ai;
    if (!G || G.winner || !UI.isAiTurn()) {
      if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
      ai.running = false;
      return;
    }
    if (!UI.aiAvailable()) {
      ai.missing = true; ai.running = false;
      if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
      UI.renderArenaBar(); UI.renderHint();
      return;
    }
    ai.missing = false;
    if (ai.timer) return;
    if (ai.paused) { ai.running = true; return; }
    ai.running = true;
    ai.timer = setTimeout(UI.aiTick, UI.aiDelay(UI.settings.speed));
  };
  UI.aiTick = function () {
    var ai = UI.state.ai;
    ai.timer = null;
    var G = UI.state.game;
    if (!G || G.winner) { ai.running = false; return; }
    if (ai.paused) { return; }
    if (UI.anyModalOpen && UI.anyModalOpen()) { ai.timer = setTimeout(UI.aiTick, 260); return; }
    /* v0.40：战略支援演出（聚焦→警示→柱→爆炸→回镜头）播完再走下一步，避免下一步 render 把警示/柱子清掉 */
    if (UI.supportActive && UI.supportActive()) { ai.timer = setTimeout(UI.aiTick, 120); return; }
    if (!UI.isAiTurn()) { ai.running = false; UI.state.derived = UI.computeDerived(); UI.renderGame(); return; }
    if (!UI.aiAvailable()) {
      ai.running = false; ai.missing = true;
      UI.state.derived = UI.computeDerived(); UI.renderGame();
      return;
    }
    var sp = UI.settings.speed;
    var steps = sp >= 999 ? 8 : 1;
    var progressed = 0;
    var err = '';
    var aiFx = { fx: [], moveUids: [] }, oldTok = null, aiRes = null, aiPre = null;
    for (var i = 0; i < steps; i++) {
      if (!G || G.winner || !UI.isAiTurn()) break;
      var before = UI.stateSig(G);
      var res = null;
      var pre = { units: {} };
      Object.keys(G.arenas || {}).forEach(function (aid) {
        ((G.arenas[aid] && G.arenas[aid].units) || []).forEach(function (u) { pre.units[u.uid] = { x: u.x, y: u.y, arenaId: u.arenaId, hp: u.hp, shield: u.shield, suppression: u.suppression }; });
      });
      var oldT = (!oldTok && UI.captureTokens) ? UI.captureTokens() : oldTok;
      try {
        res = global.WGAi.act(G, { doctrine: (G.doctrine || {})[G.activeSide], maxActions: sp >= 999 ? 0 : 1 });
      } catch (e) {
        console.error('AI 执行出错：', e);
        err = (e && e.message) || String(e);
      }
      var after = UI.stateSig(G);
      if (before === after) {
        if (!err) err = (res && res.error) || (res && res.ok === false ? 'AI 无法行动' : 'AI 行动未推进对局状态');
        break;
      }
      progressed++;
      if (sp < 999) {
        aiRes = res; aiPre = pre; oldTok = oldT;
        // 特效生成失败绝不能中断 AI 计时器（否则演示会“突然卡住”）。
        if (UI.aiFxFromActions && res) { try { var gen = UI.aiFxFromActions(res, pre, G); aiFx = gen || aiFx; } catch (eFx) { console.warn('AI 特效生成失败：', eFx); } }
      }
    }
    if (!progressed) {
      ai.paused = true; ai.stalled = true; ai.error = err || 'AI 行动未推进';
      UI.state.derived = UI.computeDerived();
      UI.renderGame();
      UI.toast('AI 行动未推进：' + ai.error + '。已暂停自动回合，可点击「继续」重试。', 'error', { duration: 6000 });
      return;
    }
    ai.stalled = false;
    /* 如果这一轮交给了人类或对局结束，先把 AI 状态清掉再渲染（否则顶栏会残留“AI 行动中”） */
    var stillAi = !G.winner && UI.isAiTurn();
    if (!stillAi) ai.running = false;
    UI.forceLogRefresh();
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
    if (sp < 999 && aiRes) {
      if (aiFx.fx.length) { UI.fxQueue = (UI.fxQueue || []).concat(aiFx.fx); try { UI.playFxQueue(); } catch (e) { /* 打击感失败不影响规则 */ } }
      if (UI.tweenTokens && oldTok && aiFx.moveUids.length) { try { UI.tweenTokens(oldTok, aiFx.moveUids); } catch (e) {} }
      if (UI.actionBanner) {
        try {
          var au = WG.getUnit(G, aiRes.unitUid);
          var sum = aiRes.summary || (aiRes.actions || []).map(function (a) { return a && a.type; }).filter(Boolean).join(' → ');
          UI.actionBanner('AI 行动：' + ((au && UI.unitDisplayName(au)) || ('单位#' + (aiRes.unitUid != null ? aiRes.unitUid : '?'))) + (sum ? ' · ' + sum : ''));
        } catch (eBn) { /* 播报失败不影响 AI */ }
      }
    }
    if (G.winner) { ai.running = false; UI.maybeShowVictory(); return; }
    if (!stillAi) { ai.running = false; return; }
    ai.timer = setTimeout(UI.aiTick, sp >= 999 ? 16 : UI.aiDelay(sp));
  };
  UI.setSpeed = function (sp) {
    if (sp !== 0.5 && sp !== 1 && sp !== 2 && sp !== 4 && sp !== 999) return;
    UI.settings.speed = sp;
    UI.saveSettings();
    var G = UI.state.game, ai = UI.state.ai;
    if (G && UI.isAiTurn() && !ai.paused && ai.running) {
      if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
      ai.timer = setTimeout(UI.aiTick, sp >= 999 ? 16 : Math.min(UI.aiDelay(sp), 120));
    }
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };
  UI.toggleAiPause = function () {
    var G = UI.state.game, ai = UI.state.ai;
    if (!G || !UI.isAiTurn()) return;
    if (!UI.aiAvailable()) { UI.toast('未找到 AI 模块（js/ai.js），无法继续 AI 回合。', 'error'); return; }
    if (ai.timer) { clearTimeout(ai.timer); ai.timer = null; }
    if (ai.paused) {
      ai.paused = false; ai.stalled = false; ai.error = '';
      ai.running = true;
      ai.timer = setTimeout(UI.aiTick, 80);
      UI.toast('AI 继续行动', 'info', { duration: 1400 });
    } else {
      ai.paused = true;
      ai.running = true;
      UI.toast('AI 已暂停', 'info', { duration: 1400 });
    }
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
  };

  /* ============================== 新对局 ============================== */
  UI.ngDoctrines = function (side) {
    if (global.WGAi && typeof global.WGAi.getDoctrines === 'function') {
      try {
        var list = global.WGAi.getDoctrines(side);
        if (list && list.length) return list;
      } catch (e) { /* ignore */ }
    }
    return [
      { id: 'balanced', name: '均衡', desc: '稳扎稳打，兼顾占点与火力输出。' },
      { id: 'aggressive', name: '激进', desc: '主动前压，优先接敌。' },
      { id: 'cautious', name: '保守', desc: '依托掩体与据点，减少暴露。' }
    ];
  };
  UI.ngDefaultDoctrine = function (scenario, side) {
    var list = UI.ngDoctrines(side);
    var want = scenario && scenario.campaign && scenario.campaign.aiDoctrines && scenario.campaign.aiDoctrines[side];
    for (var i = 0; i < list.length; i++) if (list[i].id === want) return want;
    return list[0].id;
  };
  /* v0.63：想定自带 factionSelect 时的双方阵营解析（不镜像；缺省取 default） */
  UI.factionOptions = function (sc) {
    var fs = sc && sc.factionSelect;
    if (!fs || !Array.isArray(fs.options) || fs.options.length < 2) return null;
    return fs.options.slice();
  };
  UI.defaultFactions = function (sc) {
    var opts = UI.factionOptions(sc);
    if (!opts) return null;
    var fs = sc.factionSelect;
    var d = (fs && Array.isArray(fs.default) && fs.default.length >= 2) ? fs.default : opts.slice(0, 2);
    var a = opts.indexOf(d[0]) >= 0 ? d[0] : opts[0];
    var b = opts.indexOf(d[1]) >= 0 ? d[1] : (opts[0] === a ? opts[1] : opts[0]);
    if (b === a) b = opts.filter(function (x) { return x !== a; })[0] || a;
    return { a: a, b: b };
  };
  UI.ngDoctrineMap = function (sc, sides) {
    var map = {};
    (sides && sides.length ? sides : ['concord', 'apex']).forEach(function (s) { map[s] = UI.ngDefaultDoctrine(sc, s); });
    return map;
  };
  UI.ngSides = function (ng, sc) {
    var s = UI.findScenario(ng && ng.scenarioId) || sc;
    var opts = UI.factionOptions(s);
    if (!opts) return ['concord', 'apex'];
    var f = (ng && ng.factions) || UI.defaultFactions(s) || {};
    var a = opts.indexOf(f.a) >= 0 ? f.a : opts[0];
    var b = opts.indexOf(f.b) >= 0 ? f.b : opts[1];
    if (b === a) b = opts.filter(function (x) { return x !== a; })[0] || b;
    return [a, b];
  };
  UI.openNewGame = function (scenarioId) {
    var scenarios = UI.scenarioList();
    if (!scenarios.length) { UI.toast('没有可用的想定，请检查内容数据。', 'error'); return; }
    var sc = (scenarioId && UI.findScenario(scenarioId)) || scenarios[0];
    var aiOk = UI.aiAvailable();
    var f0 = UI.defaultFactions(sc);
    var dSides = f0 ? [f0.a, f0.b] : ['concord', 'apex'];
    UI.state.ng = {
      scenarioId: sc.id,
      mode: aiOk ? 'ai' : 'hotseat',
      side: 'concord',
      factions: f0,
      doctrines: UI.ngDoctrineMap(sc, dSides),
      vpToWin: (sc.campaign && sc.campaign.vpToWin) || 0,
      seed: '',
      adv: false,
      error: ''
    };
    var overlay = UI.openModal({
      id: 'newgame', size: 'lg', className: 'modal-newgame-overlay',
      html: UI.ngHtml(), dismiss: true, closable: true
    });
    overlay.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-ng-scn],[data-ng-mode],[data-ng-side],[data-ng-faction],[data-ng-vp],[data-ng-adv],[data-ng-cancel],[data-ng-start]') : null;
      if (!t) return;
      var ng = UI.state.ng; if (!ng) return;
      if (t.hasAttribute('data-ng-scn')) {
        ng.scenarioId = t.getAttribute('data-ng-scn'); ng.error = '';
        var s2 = UI.findScenario(ng.scenarioId);
        if (s2) {
          var f2 = UI.defaultFactions(s2);
          ng.factions = f2;
          ng.doctrines = UI.ngDoctrineMap(s2, f2 ? [f2.a, f2.b] : ['concord', 'apex']);
          ng.vpToWin = (s2.campaign && s2.campaign.vpToWin) || 0;
          if (ng.mode === 'ai') ng.side = 'concord';
        }
        UI.refreshNewGame();
      } else if (t.hasAttribute('data-ng-mode')) {
        var m = t.getAttribute('data-ng-mode');
        if ((m === 'ai' || m === 'spectate') && !UI.aiAvailable()) { ng.error = '未检测到 AI 模块（js/ai.js），目前只能进行双人热座对局。'; UI.refreshNewGame(); return; }
        ng.mode = m; ng.error = '';
        if (m === 'ai' && (ng.side !== 'concord' && ng.side !== 'apex')) ng.side = 'concord';
        UI.refreshNewGame();
      } else if (t.hasAttribute('data-ng-side')) {
        ng.side = t.getAttribute('data-ng-side');
        UI.refreshNewGame();
      } else if (t.hasAttribute('data-ng-faction')) {
        var fk = t.getAttribute('data-ng-faction') === 'b' ? 'b' : 'a';
        var fv = t.getAttribute('data-faction-value') || '';
        var scF = UI.findScenario(ng.scenarioId);
        var optsF = UI.factionOptions(scF);
        if (optsF && optsF.indexOf(fv) >= 0) {
          var fcur = UI.defaultFactions(scF);
          if (ng.factions && optsF.indexOf(ng.factions.a) >= 0 && optsF.indexOf(ng.factions.b) >= 0) fcur = { a: ng.factions.a, b: ng.factions.b };
          if (fcur[fk] !== fv) {
            var oldVal = fcur[fk];
            var other = fk === 'a' ? 'b' : 'a';
            if (fcur[other] === fv) fcur[other] = oldVal; /* 禁止镜像：与另一方相同则交换 */
            fcur[fk] = fv;
          }
          ng.factions = fcur;
          UI.refreshNewGame();
        }
      } else if (t.hasAttribute('data-ng-vp')) {
        var vpPick = Number(t.getAttribute('data-ng-vp'));
        if (isFinite(vpPick) && vpPick > 0) { ng.vpToWin = vpPick; ng.error = ''; UI.refreshNewGame(); }
      } else if (t.hasAttribute('data-ng-adv')) {
        ng.adv = !ng.adv;
        UI.refreshNewGame();
      } else if (t.hasAttribute('data-ng-cancel')) {
        UI.closeModal('newgame');
      } else if (t.hasAttribute('data-ng-start')) {
        UI.ngStart();
      }
    });
    overlay.addEventListener('change', function (e) {
      var sel = e.target.closest ? e.target.closest('[data-ng-doc]') : null;
      if (!sel) return;
      var ng = UI.state.ng; if (!ng) return;
      ng.doctrines[sel.getAttribute('data-ng-doc')] = sel.value;
      UI.refreshNewGame();
    });
    overlay.addEventListener('input', function (e) {
      var inp = e.target.closest ? e.target.closest('[data-ng-seed]') : null;
      if (!inp) return;
      if (UI.state.ng) UI.state.ng.seed = inp.value;
    });
  };

  UI.refreshNewGame = function () {
    var overlay = UI.$('[data-modal-id="newgame"]');
    if (!overlay) return;
    var body = overlay.querySelector('.modal-body');
    if (!body) return;
    /* 点击想定/对局方式/AI 风格/胜利点档位时只换内容，不把新对局弹窗的滚动位置打回顶部 */
    var oldBody = overlay.querySelector('.ng-body');
    var keepTop = oldBody ? oldBody.scrollTop : 0;
    var keepLeft = oldBody ? oldBody.scrollLeft : 0;
    body.innerHTML = UI.ngHtml();
    var newBody = overlay.querySelector('.ng-body');
    if (newBody) { newBody.scrollTop = keepTop; newBody.scrollLeft = keepLeft; }
  };

  UI.ngHtml = function () {
    var ng = UI.state.ng; if (!ng) return '';
    var scenarios = UI.scenarioList();
    var sc = UI.findScenario(ng.scenarioId) || scenarios[0];
    var aiOk = UI.aiAvailable();
    var fOpts = UI.factionOptions(sc);
    var fCur = fOpts ? UI.defaultFactions(sc) : null;
    if (fCur && ng.factions && fOpts.indexOf(ng.factions.a) >= 0 && fOpts.indexOf(ng.factions.b) >= 0 && ng.factions.a !== ng.factions.b) fCur = { a: ng.factions.a, b: ng.factions.b };
    var sidesNow = fOpts ? [fCur.a, fCur.b] : ['concord', 'apex'];
    var scCards = scenarios.map(function (s) {
      var camp = s.campaign || {};
      var arenas = Object.keys(s.arenas || {}).length;
      var osN = UI.objectiveSummaryOf ? UI.objectiveSummaryOf(s) : { count: 0, text: '' };
      return '<button class="ng-scn' + (s.id === ng.scenarioId ? ' is-sel' : '') + '" data-ng-scn="' + UI.attr(s.id) + '">' +
        '<span class="ng-scn-top"><span class="mode-badge mode-' + UI.esc(s.mode || 'tactical') + '">' + UI.esc(UI.modeName(s.mode)) + '</span><span class="diff-badge' + (s.difficulty === '硬核' ? ' diff-hard' : s.difficulty === '进阶' ? ' diff-mid' : '') + '">' + UI.esc(s.difficulty || '标准') + '</span></span>' +
        '<span class="ng-scn-name"><span class="sel-tick">' + UI.icon('check') + '</span>' + UI.esc(s.name || s.id) + '</span>' +
        '<span class="ng-scn-tag">' + UI.esc(s.tagline || s.desc || '') + '</span>' +
        (osN.count ? '<span class="ng-scn-obj"><span class="chip gold">' + UI.icon('target') + ' ' + UI.esc(osN.text) + '</span></span>' : '') +
        '<span class="ng-scn-meta"><span>' + (camp.maxRounds || '—') + ' 回合</span><span>' + (camp.vpChoices && camp.vpChoices.length ? camp.vpChoices.join('/') : (camp.vpToWin || '—')) + ' VP 获胜</span><span>' + arenas + ' 战场</span>' + (s.factionSelect ? '<span class="faction-hint">双方阵营可选</span>' : '') + '</span>' +
      '</button>';
    }).join('');
    var scInfo = '';
    if (sc) {
      var c2 = sc.campaign || {};
      var arenaNames = Object.keys(sc.arenas || {}).map(function (aid) { return UI.esc(sc.arenas[aid].name || UI.arenaTypeName(sc.arenas[aid].type)); }).join(' · ');
      var osSc = UI.objectiveSummaryOf ? UI.objectiveSummaryOf(sc) : { count: 0, total: 0, parts: [], text: '' };
      scInfo = '<div class="ng-selected-info">' +
        '<div><b>' + UI.esc(sc.name || '') + '</b>' + (sc.tagline ? ' · ' + UI.esc(sc.tagline) : '') + '</div>' +
        '<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:5px"><span class="chip">' + (c2.maxRounds || '—') + ' 回合上限</span><span class="chip gold">' + (ng.vpToWin || c2.vpToWin || '—') + ' VP 获胜' + (c2.vpMargin ? ' · 领先 ' + c2.vpMargin : '') + '</span>' +
          (osSc.count ? '<span class="chip">' + UI.icon('target') + ' ' + UI.esc(osSc.text) + '</span>' : '') +
          (fOpts ? '<span class="chip heaven">双方阵营：' + UI.esc(UI.sideShort(sidesNow[0])) + '（A） vs ' + UI.esc(UI.sideShort(sidesNow[1])) + '（B）</span>' : '') +
          '<span class="chip">起始 CP ' + UI.esc(UI.sideShort(sidesNow[0])) + ' ' + ((c2.startCP && c2.startCP[sidesNow[0]]) || 0) + ' / ' + UI.esc(UI.sideShort(sidesNow[1])) + ' ' + ((c2.startCP && c2.startCP[sidesNow[1]]) || 0) + '</span><span class="chip">预备队 ' + ((sc.reserves && sc.reserves[sidesNow[0]]) || []).length + ' / ' + ((sc.reserves && sc.reserves[sidesNow[1]]) || []).length + '</span></div>' +
        '<div style="margin-top:6px" class="dim">战场：' + arenaNames + (osSc.count ? ' · ' + UI.esc(osSc.text) + '（' + UI.esc(osSc.parts.join('、')) + '）' : '') + '</div>' +
        (fOpts ? '<div style="margin-top:6px" class="dim">联动 = 与别的世界观交汇；本想让定由你在下方选择<b>双方阵营</b>（不可选相同阵营）；默认 ' + UI.esc(UI.sideName(fCur.a)) + '（左 · A）vs ' + UI.esc(UI.sideName(fCur.b)) + '（右 · B）。</div>' : '') +
      '</div>';
    }
    var modeCard = function (id, title, desc, icon, disabled) {
      return '<button class="mode-card' + (ng.mode === id ? ' is-sel' : '') + '" data-ng-mode="' + id + '"' + (disabled ? ' disabled title="需要 AI 模块（js/ai.js）"' : '') + '>' +
        '<span class="mc-ic">' + UI.icon(icon) + '</span><span><b>' + title + '</b><span>' + desc + '</span></span></button>';
    };
    var aiSides = fOpts ? (ng.mode === 'spectate' ? sidesNow.slice() : ng.mode === 'ai' ? [fCur.b] : []) : (ng.mode === 'spectate' ? ['concord', 'apex'] : ng.mode === 'ai' ? [UI.opposite(ng.side)] : []);
    var docHtml = '';
    if (ng.mode === 'hotseat') {
      docHtml = '<div class="field-hint" style="line-height:1.7">热座模式没有 AI：双方都由你在同一台设备上轮流操作。适合两个人对着同一块屏幕推演。</div>';
    } else {
      docHtml = '<div class="ng-doctrines">';
      aiSides.forEach(function (s) {
        var list = UI.ngDoctrines(s);
        var cur = ng.doctrines[s];
        if (!list.some(function (d) { return d.id === cur; })) cur = list[0].id;
        docHtml += '<div class="ng-doc-row ' + UI.sideClass(s) + '"><span class="doc-side"><span class="sdot"></span>' + UI.esc(UI.sideShort(s)) + ' AI</span>' +
          '<select class="select sm" data-ng-doc="' + s + '">' + list.map(function (d) {
            return '<option value="' + UI.attr(d.id) + '"' + (d.id === cur ? ' selected' : '') + '>' + UI.esc(d.name || d.id) + (d.desc ? ' — ' + UI.esc(d.desc) : '') + '</option>';
          }).join('') + '</select></div>';
      });
      docHtml += '</div><div class="ng-doc-desc">' + (ng.mode === 'spectate' ? '观战演示：双方 AI 会自动逐单位行动，可随时调速或暂停。' : 'AI 会自动逐单位行动，可随时调速或暂停。') + '</div>';
    }
    var sideHtml = '';
    if (fOpts) {
      /* v0.63：联动想定的双方阵营选择（A 左 / B 右；禁止镜像） */
      var fpBtn = function (key, pick) {
        var cur = fCur[key];
        return fOpts.map(function (s) {
          return '<button class="side-btn ' + UI.sideClass(s) + (cur === s ? ' is-sel' : '') + '" data-ng-faction="' + key + '" data-faction-value="' + UI.attr(s) + '"><span class="sdot"></span>' + UI.esc(UI.sideName(s)) + '</button>';
        }).join('');
      };
      var tA = ng.mode === 'ai' ? '我方阵营（左 · A · 你）' : ng.mode === 'hotseat' ? '左侧阵营（左 · A）' : '左侧阵营（左 · A · AI）';
      var tB = ng.mode === 'ai' ? '敌方阵营（右 · B · AI）' : ng.mode === 'hotseat' ? '右侧阵营（右 · B）' : '右侧阵营（右 · B · AI）';
      sideHtml = '<div class="faction-pick-grid">' +
        '<div class="faction-pick"><div class="fp-title">' + tA + '</div><div class="side-pick">' + fpBtn('a') + '</div></div>' +
        '<div class="faction-pick"><div class="fp-title">' + tB + '</div><div class="side-pick">' + fpBtn('b') + '</div></div>' +
        '</div><div class="field-hint" style="margin-top:7px;line-height:1.6">联动 = 与别的世界观交汇：在这里选择<b>双方阵营</b>（黑棱帝国 / 高萌联合体 / 天堂航空）。<b>不能选相同阵营</b>——点选对方已占用的阵营会自动交换左右。' + (ng.mode === 'ai' ? '你执掌左侧 A，右侧 B 由 AI 操作。' : ng.mode === 'spectate' ? '双方均由 AI 操作。' : '热座：两人轮流指挥左右两方。') + '</div>';
    } else if (ng.mode === 'ai') {
      sideHtml = '<div class="side-pick">' +
        '<button class="side-btn concord' + (ng.side === 'concord' ? ' is-sel' : '') + '" data-ng-side="concord"><span class="sdot"></span>黑棱帝国</button>' +
        '<button class="side-btn apex' + (ng.side === 'apex' ? ' is-sel' : '') + '" data-ng-side="apex"><span class="sdot"></span>高萌联合体</button>' +
      '</div>';
    } else if (ng.mode === 'hotseat') {
      sideHtml = '<div class="field-hint" style="line-height:1.7">两人共用一台设备，依次指挥<b>黑棱帝国</b>与<b>高萌联合体</b>。当前行动方会显示在顶部。</div>';
    } else {
      sideHtml = '<div class="field-hint" style="line-height:1.7">你不需要操作任何一方：双方 AI 会自动完成整场对局，适合观察战术或测试平衡。</div>';
    }
    var aiWarn = '';
    if (!aiOk) aiWarn = '<div class="ng-error">' + UI.icon('alert') + ' <b>未检测到 AI 模块（js/ai.js）。</b>人机对战与观战演示暂不可用，目前只能开始双人热座对局。</div>';
    var vpHtml = '';
    if (sc && sc.campaign && Array.isArray(sc.campaign.vpChoices) && sc.campaign.vpChoices.length > 1) {
      var vpNow = Number(ng.vpToWin) || Number(sc.campaign.vpToWin) || 0;
      vpHtml = '<div class="ng-opt" style="grid-column:1/-1"><div class="ng-opt-title">胜利点档位 · 满档后仍要领先 ' + ((sc.campaign.vpMargin != null) ? sc.campaign.vpMargin : 0) + '</div><div class="side-pick">' +
        sc.campaign.vpChoices.map(function (v) {
          return '<button class="side-btn' + (Number(v) === vpNow ? ' is-sel' : '') + '" data-ng-vp="' + UI.attr(v) + '"><span class="sdot"></span>' + UI.esc(v) + ' 胜利点档</button>';
        }).join('') +
        '</div><div class="field-hint" style="margin-top:7px;line-height:1.6">默认 15 档（对局更长、第 5 回合支援更常出现）；10 档为原来的短档。其他想定固定胜利点。</div></div>';
    }
    var error = '';
    if (ng.error) error = '<div class="ng-error">' + UI.icon('alert') + ' ' + UI.esc(ng.error) + '</div>';
    return '<div class="m-head">' +
        '<div class="m-title"><div class="m-icon">' + UI.icon('play') + '</div><div><h2>新对局</h2><p>选择想定与对局方式；当前内容来自' + (UI.contentMeta.source === 'local' ? '本机保存的自定义内容' : '默认内容') + '，修改单位 / 规则后新对局立即生效。</p></div></div>' +
        '<button class="icon-btn m-close" data-ng-cancel title="关闭">' + UI.icon('x') + '</button>' +
      '</div>' +
      '<div class="ng-body">' +
        aiWarn + error +
        '<div class="ng-section"><div class="ng-label"><span>选择想定</span><span class="ng-label-note">共 ' + scenarios.length + ' 个</span></div><div class="ng-scn-grid">' + scCards + '</div>' + scInfo + '</div>' +
        '<div class="ng-section"><div class="ng-label"><span>对局方式</span><span class="ng-label-note">人机 / 热座 / AI 观战</span></div>' +
          '<div class="mode-cards">' +
            modeCard('ai', '人机对战', '你执掌一方，另一方由 AI 操作。', 'users', !aiOk) +
            modeCard('hotseat', '双人热座', '双方都由你操作，轮流行动。', 'move', false) +
            modeCard('spectate', '观战演示', 'AI 对 AI 实时推演，可调速观看。', 'eye', !aiOk) +
          '</div>' +
          '<div class="ng-opts">' +
            '<div class="ng-opt' + (fOpts ? ' ng-opt-wide' : '') + '"><div class="ng-opt-title">' + (fOpts ? (ng.mode === 'ai' ? '双方阵营 · 我方（左 A） / 敌方（右 B）' : '双方阵营 · 左侧（A） / 右侧（B）') : (ng.mode === 'hotseat' ? '操作方式' : ng.mode === 'spectate' ? '观战说明' : '我方阵营')) + '</div>' + sideHtml + '</div>' +
            '<div class="ng-opt"><div class="ng-opt-title">AI 风格' + (fOpts && ng.mode === 'ai' ? '（敌方 B）' : fOpts && ng.mode === 'spectate' ? '（A / B 双方）' : '') + '</div>' + docHtml + '</div>' +
            vpHtml +
          '</div>' +
        '</div>' +
        '<div class="ng-section ng-advanced">' +
          '<button class="ng-adv-toggle' + (ng.adv ? ' is-open' : '') + '" data-ng-adv>' + UI.icon('chevron') + '高级选项（随机种子）</button>' +
          '<div class="ng-adv-box"' + (ng.adv ? '' : ' hidden') + '><div class="ng-seed-row"><label class="field"><span class="field-label">随机种子 <span class="fh">留空则每局随机</span></span><input class="input" data-ng-seed type="text" inputmode="numeric" placeholder="例如 20261222" value="' + UI.attr(ng.seed || '') + '"></label></div>' +
          '<div class="ng-doc-desc">固定种子可让 AI 的掷骰结果可复现（便于对比两套规则或战术）。</div></div>' +
        '</div>' +
      '</div>' +
      '<div class="m-foot"><span class="foot-note">' + (ng.mode === 'hotseat' ? '双人热座：双方轮流操作。' : '对局中 AI 会自动逐单位行动，可随时调速或暂停。') + '</span>' +
        '<button class="btn btn-ghost" data-ng-cancel>取消</button>' +
        '<button class="btn btn-primary" data-ng-start>' + UI.icon('play') + '开始推演</button></div>';
  };

  UI.ngStart = function () {
    var ng = UI.state.ng; if (!ng) return;
    var sc = UI.findScenario(ng.scenarioId);
    if (!sc) { ng.error = '想定不存在，请重新选择。'; UI.refreshNewGame(); return; }
    if (ng.mode !== 'hotseat' && !UI.aiAvailable()) { ng.error = '未检测到 AI 模块（js/ai.js），只能开始双人热座对局。'; UI.refreshNewGame(); return; }
    if (UI.state._ngBusy) return;
    UI.state._ngBusy = true;
    var G = UI.state.game;
    var proceed = function () {
      UI.state._ngBusy = false;
      UI.closeModal('newgame');
      UI.startNewGame({ scenarioId: ng.scenarioId, mode: ng.mode, side: ng.side, factions: ng.factions ? { a: ng.factions.a, b: ng.factions.b } : null, doctrines: UI.clone(ng.doctrines), seed: ng.seed, vpToWin: ng.vpToWin });
    };
    if (G && !G.winner) {
      UI.confirm({
        title: '开始新对局？',
        message: '当前对局尚未结束，开始新对局会中断它（不会保存进度）。',
        confirmText: '开始新对局'
      }).then(function (ok) {
        if (ok) proceed(); else UI.state._ngBusy = false;
      });
    } else {
      proceed();
    }
  };

  UI.startNewGame = function (cfg) {
    cfg = cfg || {};
    if (!UI.content || !WG.createGame) {
      UI.toast('无法开始对局：内容或引擎未加载。', 'error');
      return false;
    }
    var sc = UI.findScenario(cfg.scenarioId);
    if (!sc) { UI.toast('想定不存在：' + cfg.scenarioId, 'error'); return false; }
    var mode = cfg.mode === 'hotseat' || cfg.mode === 'spectate' ? cfg.mode : 'ai';
    if (mode !== 'hotseat' && !UI.aiAvailable()) { UI.toast('未检测到 AI 模块（js/ai.js），无法进行人机 / 观战对局。', 'error'); return false; }
    /* v0.63：带 factionSelect 的想定：解析并校验双方阵营（不同且在 options 内；缺省取 default） */
    var fOpts = UI.factionOptions(sc);
    var factions = null;
    var fixedSides = ['concord', 'apex'];
    if (fOpts) {
      var fd = UI.defaultFactions(sc) || { a: fOpts[0], b: fOpts[1] };
      var fa = cfg.factions && cfg.factions.a, fb = cfg.factions && cfg.factions.b;
      if (fOpts.indexOf(fa) < 0) fa = fd.a;
      if (fOpts.indexOf(fb) < 0) fb = fd.b;
      if (fa === fb) fb = fOpts.filter(function (x) { return x !== fa; })[0] || fd.b;
      factions = { a: fa, b: fb };
      fixedSides = [fa, fb];
    }
    var humanSides = mode === 'hotseat' ? fixedSides.slice() : mode === 'spectate' ? [] : [factions ? factions.a : (cfg.side === 'apex' ? 'apex' : 'concord')];
    var doctrines = {};
    (fOpts ? fOpts : ['concord', 'apex']).forEach(function (s) { doctrines[s] = (cfg.doctrines && cfg.doctrines[s]) || UI.ngDefaultDoctrine(sc, s); });
    var seed = null;
    if (cfg.seed !== '' && cfg.seed != null && isFinite(Number(cfg.seed))) {
      seed = Math.abs(Number(cfg.seed)) >>> 0;
    }
    if (!seed) seed = ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    if (!seed) seed = 1;
    UI.stopAi();
    UI.closeModal('victory');
    var G;
    try {
      var gameOpts = { seed: seed, humanSides: humanSides, doctrine: doctrines };
      if (factions) gameOpts.factions = [factions.a, factions.b];
      if (cfg.vpToWin != null && isFinite(Number(cfg.vpToWin)) && Number(cfg.vpToWin) > 0) gameOpts.vpToWin = Number(cfg.vpToWin);
      G = WG.createGame(UI.content, cfg.scenarioId, gameOpts);
    } catch (e) {
      console.error('创建对局失败：', e);
      UI.toast('创建对局失败：' + ((e && e.message) || e), 'error', { duration: 6500 });
      return false;
    }
    G.startStamp = Date.now() + '-' + Math.random();
    UI.state.game = G;
    UI._vpSeenLog = (G.log || []).length;
    UI.state.view = 'game';
    UI.state.tab = G.phase;
    UI.state.selectedUid = null;
    UI.state.mode = null;
    UI.state.dispatch = null;
    UI.state.mapZoom = null; UI.state._zoomKey = null; UI.state.mapPan = { x: 0, y: 0 };
    UI.state.lastPhase = null; UI.state.lastRound = null; UI.state.lastPhaseKey = '';
    UI.state.logLen = -1; UI.state.logGame = null;
    UI.state.victoryShown = false;
    UI.state.hoverHex = null;
    UI.state.lastConfig = {
      scenarioId: cfg.scenarioId, mode: mode,
      side: factions ? factions.a : (cfg.side === 'apex' ? 'apex' : 'concord'),
      factions: factions ? { a: factions.a, b: factions.b } : null,
      doctrines: UI.clone(doctrines),
      vpToWin: G.campaign ? G.campaign.vpToWin : null
    };
    UI.resetAi();
    var trNew = UI.$('#toast-root'); if (trNew) trNew.innerHTML = '';
    UI.state.derived = UI.computeDerived();
    UI.renderAll();
    var defLogs0 = (G.log || []).filter(function (le) { return /【轨道防御】/.test(le.text || ''); });
    if (defLogs0.length) UI.toast('轨道防御设施先手开火 ' + defLogs0.length + ' 次（回合开始自动射击轨道战舰，详见日志）', 'ok', { duration: 4200 });
    var cvLogs0 = (G.log || []).filter(function (le) { return /【航母(释放|维修)】/.test(le.text || ''); });
    if (cvLogs0.length) UI.toast(cvLogs0.map(function (le) { return le.text; }).join('；').slice(0, 180), 'ok', { duration: 4800 });
    if (G.winner) { UI.maybeShowVictory(); }
    else { UI.scheduleAi(); }
    return true;
  };

  UI.configFromGame = function (G) {
    var hs = G.humanSides || [];
    var mode = hs.length === 0 ? 'spectate' : hs.length >= 2 ? 'hotseat' : 'ai';
    var sc = UI.findScenario(G.scenarioId) || {};
    var fsel = UI.factionOptions(sc) !== null;
    var gs = UI.sidesOf(G);
    return { scenarioId: G.scenarioId, mode: mode, side: hs.length === 1 ? hs[0] : 'concord', factions: fsel || (G.sides && G.sides.length) ? { a: gs[0], b: gs[1] } : null, doctrines: UI.clone(G.doctrine || {}), vpToWin: G.campaign ? G.campaign.vpToWin : null };
  };
  UI.rematch = function () {
    var G = UI.state.game;
    var cfg = UI.state.lastConfig || (G ? UI.configFromGame(G) : null);
    if (!cfg) { UI.openNewGame(); return; }
    if (cfg.mode !== 'hotseat' && !UI.aiAvailable()) { UI.toast('未检测到 AI 模块（js/ai.js），无法重开人机 / 观战对局。', 'error'); return; }
    UI.closeModal('victory');
    UI.startNewGame({ scenarioId: cfg.scenarioId, mode: cfg.mode, side: cfg.side, factions: cfg.factions || null, doctrines: cfg.doctrines, seed: '', vpToWin: cfg.vpToWin });
  };

  /* ============================== 终局结算 ============================== */
  UI.showVictory = function () {
    var G = UI.state.game;
    if (!G || !G.winner) return;
    var win = G.winner;
    var wcls = win === 'draw' ? 'winner-draw' : ('winner-' + UI.sideClass(win));
    UI.openModal({
      id: 'victory', size: 'lg', className: 'modal-victory-overlay',
      panelClass: 'modal-victory ' + wcls,
      html: UI.victoryHtml(), dismiss: false, closable: false
    });
  };
  UI.maybeShowVictory = function () {
    var G = UI.state.game;
    if (!G || !G.winner) return;
    if (UI.state.victoryShown) return;
    UI.state.victoryShown = true;
    UI.stopAi();
    UI.showVictory();
  };

  UI.victoryHtml = function () {
    var G = UI.state.game; if (!G) return '';
    var win = G.winner;
    var sc = G.scenario || UI.findScenario(G.scenarioId) || {};
    var sidesV = UI.sidesOf(G);
    var sideA = sidesV[0], sideB = sidesV[1];
    var vp = G.vp || { concord: 0, apex: 0 };
    var vpA = vp[sideA] || 0, vpB = vp[sideB] || 0;
    var vpWin = UI.vpTarget(G);
    var st = G.stats || {};
    var scs = st[sideA] || {}; var sas = st[sideB] || {};
    var killsC = scs.kills || 0, killsA = sas.kills || 0;
    var lossC = scs.losses || 0, lossA = sas.losses || 0;
    var autoW = st.autoWrecks || 0;
    var title = win === 'draw' ? '平 局' : UI.sideName(win) + ' 获胜';
    var kicker = win === 'draw' ? '势均力敌 · 未分胜负' : (UI.sideName(win) + ' · 胜利');
    var barC = vpWin ? UI.clamp(vpA / vpWin * 100, 0, 100) : 0;
    var barA = vpWin ? UI.clamp(vpB / vpWin * 100, 0, 100) : 0;
    var modeLbl = UI.humanModeLabel(G);
    var rows = [
      ['击毁敌方单位', killsC, killsA],
      ['战损（被击毁）', lossC, lossA],
      ['据点得分（VP）', scs.vp || 0, sas.vp || 0],
      ['轨道轰炸', scs.orbitalStrikes || 0, sas.orbitalStrikes || 0],
      ['推坠舰', scs.wrecksPushed || 0, sas.wrecksPushed || 0],
      ['增援', scs.reinforcements || 0, sas.reinforcements || 0]
    ].map(function (r) {
      return '<tr><td>' + r[0] + '</td><td class="c">' + r[1] + '</td><td class="a">' + r[2] + '</td></tr>';
    }).join('');
    return '<div class="vc-body">' +
      '<div class="vc-head">' +
        '<div class="vc-kicker">' + UI.esc(kicker) + '</div>' +
        '<div class="vc-trophy">' + UI.icon(win === 'draw' ? 'flag' : 'trophy') + '</div>' +
        '<h2>' + UI.esc(title) + '</h2>' +
        '<div class="vc-sub">' + UI.esc(sc.name || G.scenarioId || '对局') + ' · ' + UI.esc(modeLbl) + ' · 共 ' + G.round + ' 回合' + (G.endReason ? ' · <b>' + UI.esc(G.endReason) + '</b>' : '') + '</div>' +
      '</div>' +
      '<div class="vc-score">' +
        '<div class="vc-team ' + UI.sideClass(sideA) + '"><div class="tname"><span class="sdot"></span>' + UI.esc(UI.sideName(sideA)) + '</div><div class="tval">' + vpA + '<small>VP</small></div><div class="tbar"><i style="width:' + barC + '%"></i></div></div>' +
        '<div class="vc-colon">:</div>' +
        '<div class="vc-team ' + UI.sideClass(sideB) + '"><div class="tname">' + UI.esc(UI.sideName(sideB)) + '<span class="sdot"></span></div><div class="tval">' + vpB + '<small>VP</small></div><div class="tbar"><i style="width:' + barA + '%"></i></div></div>' +
      '</div>' +
      '<div class="vc-metrics">' +
        '<div class="vc-metric"><span class="mk">终局回合</span><span class="mv">' + G.round + '<small>/ ' + (UI.maxRounds(G) || '—') + ' 回合</small></span></div>' +
        '<div class="vc-metric"><span class="mk">击毁合计</span><span class="mv">' + (killsC + killsA) + '<small>单位</small></span><span class="mv" style="font-size:11px;font-weight:500"><span class="c">' + UI.esc(UI.sideShort(sideA)) + ' ' + killsC + '</span> · <span class="a">' + UI.esc(UI.sideShort(sideB)) + ' ' + killsA + '</span></span></div>' +
        '<div class="vc-metric"><span class="mk">战损合计</span><span class="mv">' + (lossC + lossA) + '<small>单位</small></span><span class="mv" style="font-size:11px;font-weight:500"><span class="c">' + UI.esc(UI.sideShort(sideA)) + ' ' + lossC + '</span> · <span class="a">' + UI.esc(UI.sideShort(sideB)) + ' ' + lossA + '</span></span></div>' +
        '<div class="vc-metric"><span class="mk">自动坠落坠舰</span><span class="mv">' + autoW + '<small>艘</small></span><span class="mv" style="font-size:11px;font-weight:500;color:var(--muted)">' + ((scs.wrecksPushed || 0) + (sas.wrecksPushed || 0)) + ' 艘被推坠</span></div>' +
      '</div>' +
      '<div class="vc-stats"><table><thead><tr><th>战报统计</th><th>' + UI.esc(UI.sideName(sideA)) + '</th><th>' + UI.esc(UI.sideName(sideB)) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="vc-reason">终局原因：<b>' + UI.esc(G.endReason || '—') + '</b>' + (vpWin ? ' · 胜利点目标 ' + vpWin + ' VP' : '') + '</div>' +
      '<div class="vc-actions">' +
        '<button class="btn btn-primary btn-lg" data-action="victory-rematch">' + UI.icon('refresh') + '再来一局</button>' +
        '<button class="btn btn-lg" data-action="victory-export">' + UI.icon('download') + '导出战报</button>' +
        '<button class="btn btn-lg" data-action="victory-new">' + UI.icon('play') + '新对局</button>' +
        '<button class="btn btn-ghost btn-lg" data-action="victory-close">' + UI.icon('eye') + '查看战场</button>' +
      '</div>' +
    '</div>';
  };

  UI.buildReport = function () {
    var G = UI.state.game; if (!G) return null;
    var sc = G.scenario || {};
    var arenas = {};
    Object.keys(G.arenas || {}).forEach(function (aid) {
      var a = G.arenas[aid];
      arenas[aid] = {
        id: aid, name: a.name, type: a.type,
        units: (a.units || []).map(function (u) {
          return { uid: u.uid, name: u.name, type: u.type, side: u.side, x: u.x, y: u.y, hp: u.hp, maxHp: u.maxHp, shield: u.shield, ap: u.ap, done: u.done };
        })
      };
    });
    return {
      schema: 'xinghai-report/1',
      exportedAt: new Date().toISOString(),
      scenario: { id: G.scenarioId, name: sc.name || '', mode: sc.mode || '', difficulty: sc.difficulty || '' },
      seed: G.seed, humanSides: G.humanSides || [], doctrine: G.doctrine || {},
      winner: G.winner, endReason: G.endReason || '',
      round: G.round, maxRounds: UI.maxRounds(G),
      vp: G.vp, cp: G.cp, stats: G.stats,
      pendingWrecks: G.pendingWrecks || [],
      arenas: arenas,
      log: G.log || []
    };
  };
  UI.exportReport = function () {
    var report = UI.buildReport();
    if (!report) { UI.toast('当前没有对局可以导出。', 'warn'); return; }
    var sc = report.scenario;
    var ok = UI.download('星海推演-战报-' + (sc.id || 'game') + '-' + UI.nowStamp() + '.json', JSON.stringify(report, null, 2), 'application/json');
    if (ok) UI.toast('战报已导出（JSON 文件）', 'ok');
  };

  /* ============================== 动作分发 & 全局绑定 ============================== */
  UI.handleAction = function (action, el, e) {
    var G = UI.state.game;
    switch (action) {
      case 'home': {
        if (UI.state.view !== 'game') return;
        if (G && !G.winner) {
          UI.confirm({ title: '返回首页？', message: '当前对局尚未结束，返回首页会中断对局（不会保存进度）。', confirmText: '返回首页' }).then(function (ok) {
            if (!ok) return;
            UI.stopAi(); UI.closeAllModals();
            UI.state.game = null; UI.state.view = 'home'; UI.state.selectedUid = null; UI.state.mode = null;
            UI.state.lastPhase = null; UI.state.lastRound = null;
            UI.renderAll();
          });
        } else {
          UI.stopAi(); UI.closeAllModals();
          UI.state.game = null; UI.state.view = 'home'; UI.state.selectedUid = null; UI.state.mode = null;
          UI.renderAll();
        }
        return;
      }
      case 'new-game': UI.openNewGame(); return;
      case 'start-scenario': UI.openNewGame(el.getAttribute('data-scenario')); return;
      case 'open-editor': if (UI.editor) UI.editor.open(); else UI.toast('编辑器未加载。', 'error'); return;
      case 'open-batch': if (UI.batch) UI.batch.open(); else UI.toast('批量推演面板未加载。', 'error'); return;
      case 'open-help': if (UI.help) UI.help.open(); else UI.toast('规则说明未加载。', 'error'); return;
      case 'switch-arena': UI.switchArena(el.getAttribute('data-arena')); return;
      case 'speed': UI.setSpeed(Number(el.getAttribute('data-speed'))); return;
      case 'formation': UI.doFormation(Number(el.getAttribute('data-shape'))); return;
      case 'map-zoom-in': UI.setMapZoom((Number(UI.state.mapZoom) || 1) * 1.2, 'manual'); return;
      case 'map-zoom-out': UI.setMapZoom((Number(UI.state.mapZoom) || 1) / 1.2, 'manual'); return;
      case 'map-zoom-fit': UI.state.mapZoom = 1; UI.state.mapZoomMode = 'manual'; UI.state.mapPan = { x: 0, y: 0 }; UI.applyMapTransform(); return;
      case 'select-unit': UI.selectUnit(el.getAttribute('data-uid')); return;
      case 'dispatch-open': {
        var dDs = UI.state.derived || {};
        if (dDs.sel && UI.dispatchInfoFor) {
          var dInfo = UI.dispatchInfoFor(UI.state.game, dDs.sel.uid);
          var dTg = (dInfo.targets && dInfo.targets[0]) ? (dInfo.targets[0].layer || dInfo.targets[0]) : '';
          UI.state.dispatch = { uid: dDs.sel.uid, targetLayer: dTg, escorts: 0 };
          UI.renderSidebar();
        }
        return;
      }
      case 'dispatch-target': if (UI.state.dispatch) { UI.state.dispatch.targetLayer = el.getAttribute('data-layer'); UI.renderSidebar(); } return;
      case 'dispatch-escort': if (UI.state.dispatch) { UI.state.dispatch.escorts = Number(el.getAttribute('data-n')) || 0; UI.renderSidebar(); } return;
      case 'dispatch-cancel': UI.state.dispatch = null; UI.renderSidebar(); return;
      case 'dispatch-confirm': UI.doDispatch(); return;
      case 'toggle-sound': UI.settings.sound = !(UI.settings.sound !== false); UI.saveSettings(); UI.renderTopbar(); if (UI.settings.sound) UI.sfx('toggle'); UI.toast('音效已' + (UI.settings.sound ? '开启' : '静音'), 'ok'); return;
      case 'toggle-motion': UI.settings.motion = !(UI.settings.motion !== false); UI.saveSettings(); UI.renderTopbar(); UI.toast('打击感动效已' + (UI.settings.motion ? '开启' : '关闭（不阻塞操作）'), 'ok'); return;
      case 'ai-pause': UI.toggleAiPause(); return;
      case 'ready-select': UI.selectUnit(el.getAttribute('data-uid')); return;
      case 'deselect': UI.clearSelection(); UI.state.derived = UI.computeDerived(); UI.renderGame(); return;
      case 'attack': UI.startAttack(Number(el.getAttribute('data-w'))); return;
      case 'ability': UI.startAbility(el.getAttribute('data-id')); return;
      case 'rotate': UI.doRotate(Number(el.getAttribute('data-dir'))); return;
      case 'overwatch': UI.doOverwatch(); return;
      case 'end-activation': UI.doEndActivation(); return;
      case 'hold-activation': UI.doHoldActivation(); return;
      case 'cancel-mode': UI.cancelMode(); return;
      case 'reinforce-pick': UI.startReinforce(el.getAttribute('data-side'), Number(el.getAttribute('data-index'))); return;
      case 'domain-switch': UI.startDomainSwitch(el.getAttribute('data-todomain'), el.getAttribute('data-arena'), el.getAttribute('data-x'), el.getAttribute('data-y')); return;
      case 'domain-target': UI.startDomainTarget(el.getAttribute('data-todomain'), el.getAttribute('data-arena')); return;
      case 'domain-arena': UI.switchArena(el.getAttribute('data-arena')); return;
      case 'toggle-log': UI.state.logCollapsed = !UI.state.logCollapsed; UI.applyLogCollapse(); return;
      case 'reopen-victory': UI.showVictory(); return;
      case 'victory-rematch': UI.rematch(); return;
      case 'victory-new': UI.openNewGame(G ? G.scenarioId : null); return;
      case 'victory-export': UI.exportReport(); return;
      case 'victory-close': UI.closeModal('victory'); return;
      default: return;
    }
  };

  UI.bindEvents = function () {
    // 所有 data-action（顶栏 / 首页 / 战场标签 / 侧栏 / 结算）
    doc.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!t || t.disabled) return;
      var action = t.getAttribute('data-action');
      if (!action) return;
      e.preventDefault();
      try { UI.handleAction(action, t, e); }
      catch (err) { console.error('操作处理失败：', err); UI.toast('操作失败：' + ((err && err.message) || err), 'error'); }
    });
    // 模态框：背景点击关闭 / data-modal-close
    var modalRoot = UI.$('#modal-root');
    if (modalRoot) {
      modalRoot.addEventListener('click', function (e) {
        var closeBtn = e.target.closest ? e.target.closest('[data-modal-close]') : null;
        if (closeBtn) {
          var ov0 = closeBtn.closest('.modal-overlay');
          if (ov0) UI.closeModal(ov0);
          return;
        }
        if (e.target && e.target.classList && e.target.classList.contains('modal-overlay') && e.target.getAttribute('data-dismiss') === '1') {
          UI.closeModal(e.target);
        }
      });
    }
    // 地图
    var wrap = UI.$('#map-wrap');
    if (wrap) {
      wrap.addEventListener('click', UI.onMapClick);
      wrap.addEventListener('mousemove', UI.onMapMove);
      wrap.addEventListener('mouseleave', UI.clearHoverPreview);
      wrap.addEventListener('mousedown', UI.onMapDown);
      wrap.addEventListener('wheel', UI.onMapWheel, { passive: false });
      window.addEventListener('mousemove', UI.onMapDrag);
      window.addEventListener('mouseup', UI.onMapUp);
    }
    // 键盘
    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (UI.modalStack && UI.modalStack.length) { e.preventDefault(); UI.closeTopModal(); return; }
      if (UI.state.view !== 'game' || !UI.state.game) return;
      e.preventDefault();
      if (UI.state.mode) { UI.cancelMode(); return; }
      if (UI.state.selectedUid) { UI.clearSelection(); UI.state.derived = UI.computeDerived(); UI.renderGame(); }
    });
    // 窗口尺寸变化：重新适配地图
    var resizeTimer = null;
    global.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (UI.state.view === 'game' && UI.state.game) {
          UI.state.derived = UI.computeDerived();
          UI.renderMap();
        }
      }, 120);
    });
    // 侧栏 / 顶栏的内联滚动条位置保持由 renderSidebar 处理
  };

})(typeof window !== 'undefined' ? window : globalThis);
