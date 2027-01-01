/* 星海推演 · 战斗查看器（battle-view）
 * 把主游戏三线联动的成熟界面作为只读 iframe 页，用于展示战略模式传入的 WG 状态：
 *   战术战斗状态（kind:'tactical'）或轨道舰队状态（kind:'orbit'）。
 * 只读：不自动推进 AI、不执行攻击/移动/技能/结束激活；保留单位点选、卡片、日志、地图缩放/拖动。
 * 落点模式：BattleView.enterTargetMode({onPick(x,y), onCancel, label, hint})，父页面每次落点后
 *   mutate state 再调 refresh()；结果可用 toast/setBanner 显示；exitTargetMode() 恢复只读。
 *
 * 父页面（同源 iframe）：
 *   frame.contentWindow.BattleView.open(state, {kind:'tactical'|'orbit', title, subtitle,
 *       onBack, onBombard, bombardLabel, maxRounds, onClose});
 *   frame.contentWindow.BattleView.enterTargetMode({label:'轨道轰炸', hint:'请选择落点', onPick(x,y){...}, onCancel(){...}});
 *   frame.contentWindow.BattleView.refresh();          // 父页面改完原 state 后调用
 *   frame.contentWindow.BattleView.setTargetHint('剩余 2 次');
 *   frame.contentWindow.BattleView.toast('命中！造成 18 伤害');
 *   frame.contentWindow.BattleView.exitTargetMode();
 *   frame.contentWindow.BattleView.close();
 * 也可用 postMessage：{type:'battleview:open', state, ...}（回调无法跨窗口，结果以 battleview:pick 等消息回传）。
 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var WG = global.WG;
  var doc = global.document;
  var BV = global.BattleView = global.BattleView || {};
  var S = {
    ready: false,
    source: null,
    opts: {},
    display: null,
    arenaId: null,
    target: null,
    closed: false,
    pending: null,
    bannerTimer: null,
    selectedUid: null,
    inited: false,
    readyCbs: []
  };
  var API_VERSION = '1.0';

  function clone(x) {
    try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; }
  }
  function $id(id) { return doc.getElementById(id); }
  function emit(name, detail) {
    var d = detail || {};
    d.type = 'battleview:' + name;
    try {
      if (global.parent && global.parent !== global) global.parent.postMessage(d, '*');
    } catch (e) {}
    try { global.dispatchEvent(new CustomEvent('battleview:' + name, { detail: d })); } catch (e2) {}
  }
  function callOrEmit(name, cb, detail) {
    if (typeof cb === 'function') {
      try { cb(detail || {}); return; } catch (e) { try { console.error('BattleView 回调失败：', name, e); } catch (e2) {} }
    }
    emit(name, detail);
  }

  /* ============================== 只读化（新文件内 monkey-patch；不改既有文件） ============================== */
  function lockReadOnly() {
    if (!UI) return;
    UI.isActionable = function () { return false; };
    UI.isAiTurn = function () { return false; };
    UI.actionBlockReason = function () { return '只读查看（战略战斗查看器，不能行动）'; };
    UI.humanModeLabel = function () { return '只读查看'; };
    UI.scheduleAi = function () {};
    UI.stopAi = function () {};
    UI.resetAi = function () {};
    UI.syncMissionToasts = function () {};
    /* 破坏性/推进动作全部锁死；只保留查看类操作。 */
    ['doDispatch', 'doFormation', 'doMove', 'doAttack', 'startAttack', 'startAbility', 'doRotate', 'doOverwatch',
      'doHoldActivation', 'doEndActivation', 'startReinforce', 'doReinforceAt', 'performDomainSwitch',
      'startDomainSwitch', 'startDomainTarget', 'handleHexClick', 'startNewGame', 'rematch', 'openNewGame',
      'maybeShowVictory', 'showVictory', 'ngStart', 'exportReport', 'doReinforceAt'].forEach(function (fn) {
      if (typeof UI[fn] === 'function') UI[fn] = function () { return false; };
    });
    /* 顶层 action 白名单：选中/查看/切战场/日志/地图缩放；其余（结束行动、攻击、技能、AI…）拒绝。 */
    var ALLOW_ACTIONS = { 'select-unit': 1, 'ready-select': 1, 'toggle-log': 1, 'switch-arena': 1, 'map-zoom-in': 1, 'map-zoom-out': 1, 'map-zoom-fit': 1 };
    var origHandle = UI.handleAction;
    UI.handleAction = function (action, el, e) {
      if (ALLOW_ACTIONS[action]) return origHandle ? origHandle.call(UI, action, el, e) : undefined;
      if (UI.toast) UI.toast('只读查看模式：不能执行操作', 'warn', { duration: 1500 });
      return undefined;
    };
    UI.onMapClick = function (e) { mapClick(e); };
  }

  /* ============================== 状态适配 ============================== */
  function normalizeOpenArgs(a, b) {
    if (a && typeof a === 'object' && a.state && !a.arenas) {
      return { state: a.state, opts: Object.assign({}, a, b || {}) };
    }
    return { state: a, opts: b || {} };
  }
  function pickArena(display, opts) {
    var arenas = display.arenas || {};
    var cand = opts.kind || opts.arenaId || display.phase || 'tactical';
    if (arenas[cand]) return cand;
    if (arenas.tactical) return 'tactical';
    if (arenas.orbit) return 'orbit';
    var keys = Object.keys(arenas);
    return keys[0] || 'tactical';
  }
  function addScenarioToContent(content, sc) {
    if (!content || !sc || !sc.id) return;
    var scs = content.scenarios;
    if (Array.isArray(scs)) {
      for (var i = 0; i < scs.length; i++) { if (scs[i] && scs[i].id === sc.id) { scs[i] = sc; return; } }
      scs.push(sc);
    } else if (scs && typeof scs === 'object') {
      scs[sc.id] = sc;
    } else {
      content.scenarios = [sc];
    }
  }
  function buildDisplay(source, opts, keepSelected) {
    var display = clone(source);
    if (!display || typeof display !== 'object') display = {};
    var content = display.content || (UI.content || global.WG_CONTENT);
    if (!content && UI.DEFAULT_CONTENT) content = clone(UI.DEFAULT_CONTENT);
    if (content) display.content = content;
    var arenaId = pickArena(display, opts);
    display.phase = arenaId;
    /* 只读展示：把双方都视作“人类方”，避免出现 AI 行动/等待的提示；是否可行动由 isActionable=false 控制。 */
    var hs = (UI.sidesOf ? UI.sidesOf(display) : ['concord', 'apex']);
    display.humanSides = (hs && hs.length) ? hs : ['concord', 'apex'];
    /* 战略层 scenario.id 可能是 strategic_battle_bX / strategic_orbit / strategic_bombard_formation，
       内容里可能查不到：把 state.scenario 塞进副本的 UI.content.scenarios。 */
    var sc = Object.assign({}, display.scenario || {});
    var kind = (opts.kind === 'orbit' || (arenaId === 'orbit' && opts.kind !== 'tactical') || (display.arenas && display.arenas.orbit && !display.arenas.tactical)) ? 'orbit' : 'tactical';
    sc.id = sc.id || display.scenarioId || ('strategic_view_' + arenaId);
    sc.name = opts.title || sc.name || (kind === 'orbit' ? '轨道层 · 战略战斗' : '战术层 · 战略战斗');
    if (opts.subtitle) sc.tagline = opts.subtitle;
    sc.mode = kind === 'orbit' ? 'orbit' : 'tactical';
    display.scenario = sc;
    display.scenarioId = sc.id;
    if (content) addScenarioToContent(content, sc);
    if (!display.campaign) display.campaign = {};
    if (opts.maxRounds != null) display.campaign.maxRounds = Number(opts.maxRounds) || 0;
    else if (display.campaign.maxRounds >= 90) display.campaign.maxRounds = 0; /* 战略战斗的 99 回合占位 → 显示 ∞ */
    /* 选中的单位：refresh 时尽量保留；单位已消失则清掉。 */
    var sel = keepSelected || null;
    if (sel && !WG.getUnit(display, sel)) sel = null;
    return { display: display, content: content, arenaId: arenaId, sc: sc, selectedUid: sel };
  }
  function applyDisplay(source, opts, keepSelected) {
    var built = buildDisplay(source, opts, keepSelected);
    S.display = built.display;
    S.arenaId = built.arenaId;
    UI.content = built.content;
    if (built.content) { try { global.WG_CONTENT = built.content; } catch (e) {} }
    UI.state.game = built.display;
    UI.state.view = 'game';
    UI.state.tab = built.arenaId;
    UI.state.selectedUid = built.selectedUid || null;
    UI.state.mode = null;
    UI.state.hoverHex = null;
    UI.state.lastPhase = built.arenaId;
    UI.state.lastRound = built.display.round;
    /* 战略战斗双方从战场两翼展开：默认用“适配整图”（zoom 1），一打开就能看到双方全部单位；
       用户仍可用 − / + 放大。主游戏自己的自动放大逻辑不动。 */
    var _ar = (built.display.arenas && built.display.arenas[built.arenaId]) || {};
    UI.state._zoomKey = built.arenaId + '|' + _ar.width + 'x' + _ar.height;
    UI.state.mapZoom = 1;
    UI.state.mapZoomMode = 'manual';
    UI.state.mapPan = { x: 0, y: 0 };
    UI.state.logLen = -1;
    UI.state.logGame = null;
    UI.state.logCollapsed = false;
    UI.state.victoryShown = true;
    UI.state.ai = { timer: null, running: false, paused: false, stalled: false, error: '', missing: false };
    UI.state.derived = UI.computeDerived();
    try { if (UI.closeAllModals) UI.closeAllModals(); } catch (e2) {}
    return built;
  }
  function render() {
    if (!UI.state.game || !UI.state.view) return;
    S.selectedUid = UI.state.selectedUid || null;
    UI.state.derived = UI.computeDerived();
    UI.renderAll();
    decorateTopbar();
    if (S.target) showTargetBar();
  }

  /* ============================== 顶栏装饰：标题/返回/轨道轰炸/只读标记 ============================== */
  function decorateTopbar() {
    var el = $id('topbar'); if (!el) return;
    if (UI.state.view !== 'game' || !UI.state.game) return;
    el.classList.add('bv-topbar');
    var brand = el.querySelector('.brand');
    if (brand) { brand.removeAttribute('data-action'); brand.setAttribute('title', '只读战斗查看'); }
    var scnName = el.querySelector('.scn-name');
    if (scnName && S.opts.title) scnName.textContent = S.opts.title;
    var scnSub = el.querySelector('.scn-sub');
    if (scnSub && S.opts.subtitle && scnSub.textContent.indexOf(S.opts.subtitle) < 0) scnSub.textContent += ' · ' + S.opts.subtitle;
    var statusGroup = el.querySelector('.status-group');
    if (statusGroup && !statusGroup.querySelector('.bv-ro')) {
      var ro = doc.createElement('span'); ro.className = 'bv-ro'; ro.textContent = '只读'; ro.title = '只读战斗查看器：可点选单位查看完整卡片与日志；不会推进回合或执行操作';
      statusGroup.appendChild(ro);
    }
    var actions = el.querySelector('.top-actions');
    if (actions) {
      var html = '';
      html += '<button type="button" class="btn bv-btn-back" data-bv-action="back" title="返回战略层">' + (UI.icon ? UI.icon('arrow-left') : '') + '<span class="btn-label">返回战略层</span></button>';
      if (S.opts.onBombard) {
        html += '<button type="button" class="btn btn-primary bv-btn-bombard" data-bv-action="bombard" title="选择轨道轰炸落点">' + (UI.icon ? UI.icon('target') : '') + '<span class="btn-label">' + UI.esc(S.opts.bombardLabel || '轨道轰炸') + '</span></button>';
      }
      actions.innerHTML = html;
    }
  }
  function onTopbarClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-bv-action]') : null;
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var act = btn.getAttribute('data-bv-action');
    if (act === 'back') { if (S.target) finishTarget(true, true); callOrEmit('back', S.opts.onBack || S.opts.onReturn, { kind: S.arenaId }); }
    else if (act === 'bombard') { callOrEmit('bombard', S.opts.onBombard, { kind: S.arenaId }); }
  }

  /* ============================== 目标模式（轨道轰炸落点） ============================== */
  function showTargetBar() {
    var bar = $id('bv-target-bar'); if (!bar || !S.target) return;
    bar.hidden = false;
    var lbl = $id('bv-target-label');
    if (lbl) lbl.textContent = S.target.label || '选择目标';
    var hint = $id('bv-target-hint');
    if (hint) hint.textContent = S.target.hint || '请在地图上点击目标格';
    if (doc.body) doc.body.classList.add('bv-targeting');
  }
  function hideTargetBar() {
    var bar = $id('bv-target-bar'); if (bar) bar.hidden = true;
    if (doc.body) doc.body.classList.remove('bv-targeting');
  }
  function relayout() {
    if (!UI.state || UI.state.view !== 'game' || !UI.state.game) return;
    try { UI.state.derived = UI.computeDerived(); UI.renderMap(); } catch (e) {}
  }
  function finishTarget(cancelled, silent) {
    var t = S.target; if (!t) return false;
    S.target = null;
    hideTargetBar();
    /* 让提示条/目标条隐藏后地图重新适配高度；保留当前选中。 */
    relayout();
    try { UI.renderHint(); } catch (e) {}
    if (cancelled && !silent) {
      if (typeof t.onCancel === 'function') { try { t.onCancel(); } catch (e) { console.error('BattleView onCancel 失败：', e); } }
      else emit('targetcancel', { kind: S.arenaId });
    }
    return true;
  }

  /* ============================== 地图点击：只读选中 / 目标落点 ============================== */
  function mapClick(e) {
    var G = UI.state.game; if (!G) return;
    var target = e.target;
    if (target && target.closest && target.closest('.map-zoom, [data-action]')) return;
    if (UI.state._suppressClick) { UI.state._suppressClick = false; return; }
    var unitEl = target && target.closest ? target.closest('[data-uid]') : null;
    var hexEl = target && target.closest ? target.closest('[data-xy]') : null;
    var u = null;
    if (unitEl) { var uid = unitEl.getAttribute('data-uid'); try { u = WG.getUnit(G, uid); } catch (e) { u = null; } }
    if (S.target) {
      var x = -1, y = -1, info = { arenaId: UI.state.tab, uid: null, unitName: '' };
      if (u) {
        x = u.x; y = u.y; info.uid = u.uid;
        info.unitName = (UI.unitDisplayName ? UI.unitDisplayName(u) : (u.name || u.type || ''));
      } else if (hexEl) {
        var p = String(hexEl.getAttribute('data-xy') || '').split(',');
        x = Number(p[0]); y = Number(p[1]);
      }
      if (!(x >= 0) || !(y >= 0)) return;
      info.x = x; info.y = y;
      var ret;
      if (typeof S.target.onPick === 'function') {
        try { ret = S.target.onPick(x, y, info); }
        catch (err) { console.error('BattleView onPick 失败：', err); if (UI.toast) UI.toast('落点处理失败：' + ((err && err.message) || err), 'error'); }
      } else {
        emit('pick', info);
      }
      /* 默认保持目标模式（父页面连续轰炸，每次结算后 refresh()/setTargetHint）；onPick 返回 false 才退出。 */
      if (ret === false) finishTarget(false, true);
      return;
    }
    if (u) {
      if (UI.state.selectedUid !== u.uid) UI.selectUnit(u.uid);
      return;
    }
    if (hexEl) {
      if (UI.state.selectedUid) {
        UI.clearSelection();
        UI.state.derived = UI.computeDerived();
        UI.renderGame();
        decorateTopbar();
      }
    }
  }

  /* ============================== 打开/刷新/关闭 ============================== */
  function applyOpen(state, opts) {
    S.source = state;
    S.opts = Object.assign({}, opts || {});
    S.closed = false;
    S.selectedUid = null;
    var c = $id('bv-closed'); if (c) c.hidden = true;
    var app = $id('app'); if (app) app.classList.remove('bv-hidden');
    if (S.target) { S.target = null; hideTargetBar(); }
    hideBanner();
    applyDisplay(S.source, S.opts, null);
    render();
    /* 目标条不因 render 丢失；进入时再显示。 */
    return true;
  }
  function doRefresh(state) {
    if (state != null) S.source = state;
    if (!S.source) return false;
    var keepSel = UI.state.selectedUid || S.selectedUid;
    /* 重建副本；保留目标模式与提示条 */
    applyDisplay(S.source, S.opts, keepSel);
    render();
    if (S.target) showTargetBar();
    return true;
  }

  function doClose() {
    if (S.target) finishTarget(false, true);
    hideBanner();
    hideTargetBar();
    S.closed = true;
    var app = $id('app'); if (app) app.classList.add('bv-hidden');
    var c = $id('bv-closed'); if (c) c.hidden = false;
    callOrEmit('close', S.opts.onClose, { kind: S.arenaId });
    return true;
  }

  /* ============================== 提示条 ============================== */
  function hideBanner() {
    if (S.bannerTimer) { clearTimeout(S.bannerTimer); S.bannerTimer = null; }
    var b = $id('bv-banner'); if (b) { b.hidden = true; b.textContent = ''; b.className = 'bv-banner'; }
  }
  function setBanner(text, opts) {
    opts = opts || {};
    var b = $id('bv-banner'); if (!b) return;
    if (S.bannerTimer) { clearTimeout(S.bannerTimer); S.bannerTimer = null; }
    if (!text) { hideBanner(); relayout(); return; }
    b.textContent = String(text);
    b.className = 'bv-banner' + (opts.kind ? ' bv-banner-' + opts.kind : '');
    b.hidden = false;
    relayout();
    var ms = (opts.ms != null) ? Number(opts.ms) : (opts.duration != null ? Number(opts.duration) : 0);
    if (ms > 0) S.bannerTimer = setTimeout(function () { S.bannerTimer = null; hideBanner(); relayout(); }, ms);
  }
  function toast(msg, opts) {
    opts = opts || {};
    if (!msg) return;
    setBanner(msg, { kind: opts.kind || opts.type || 'info', ms: opts.ms != null ? opts.ms : (opts.duration != null ? opts.duration : 4200) });
  }

  /* ============================== 对外 API ============================== */
  function ensureReadyScan() { /* 启动流程在 boot()；这里仅确保 _ready 标记 */ }
  function whenReady(fn) {
    if (S.ready) { try { fn(); } catch (e) {} }
    else S.readyCbs.push(fn);
  }
  BV.apiVersion = API_VERSION;
  BV.open = function (state, opts) {
    var a = normalizeOpenArgs(state, opts);
    if (!S.ready) { S.pending = { type: 'open', state: a.state, opts: a.opts }; return true; }
    return applyOpen(a.state, a.opts);
  };
  BV.setState = function (state, opts) {
    var a = normalizeOpenArgs(state, opts);
    if (!S.ready) { S.pending = { type: 'open', state: a.state, opts: a.opts }; return true; }
    if (S.target) finishTarget(false, true);
    S.source = a.state;
    S.opts = Object.assign({}, S.opts || {}, a.opts || {});
    applyDisplay(S.source, S.opts, null);
    render();
    return true;
  };
  BV.refresh = function (state) {
    if (!S.ready) return false;
    return doRefresh(state);
  };
  BV.enterTargetMode = function (o) {
    o = o || {};
    if (!S.ready || !S.source) return false;
    S.target = {
      label: o.label || '选择目标',
      hint: o.hint || '请在地图上点击目标格',
      onPick: (typeof o.onPick === 'function') ? o.onPick : null,
      onCancel: (typeof o.onCancel === 'function') ? o.onCancel : null
    };
    /* 进入落点模式时清空当前选中，避免把卡片操作误当落点；地图仍可点选返回该格。 */
    if (UI.state.selectedUid) {
      UI.clearSelection();
      UI.state.derived = UI.computeDerived();
      UI.renderGame();
      decorateTopbar();
    }
    showTargetBar();
    relayout();
    try { UI.renderHint(); } catch (e) {}
    emit('targetmode', { kind: S.arenaId, label: S.target.label, hint: S.target.hint });
    return true;
  };
  BV.exitTargetMode = function (opts) {
    if (!S.target) return false;
    finishTarget(!!(opts && opts.cancel), false);
    return true;
  };
  BV.setTargetHint = function (text) {
    if (S.target) S.target.hint = (text == null ? '' : String(text));
    var hint = $id('bv-target-hint');
    if (hint) hint.textContent = (text == null ? '' : String(text));
    if (S.target) { try { UI.renderHint(); } catch (e) {} }
    return true;
  };
  BV.setBanner = setBanner;
  BV.toast = toast;
  BV.setBombardLabel = function (text) {
    S.opts.bombardLabel = text || '';
    var el = doc.querySelector('.bv-btn-bombard .btn-label');
    if (el) el.textContent = text || '轨道轰炸';
    return true;
  };
  BV.close = function () {
    if (!S.ready) { S.pending = { type: 'close' }; return true; }
    return doClose();
  };
  BV.onReady = function (cb) { if (typeof cb === 'function') whenReady(cb); return BV; };
  BV.getArenaId = function () { return S.arenaId; };
  BV.getState = function () { return S.source; };
  BV.isTargetMode = function () { return !!S.target; };
  BV._debug = function () { return { ready: S.ready, arenaId: S.arenaId, target: !!S.target, closed: S.closed, selected: UI && UI.state ? UI.state.selectedUid : null }; };

  /* ============================== 启动 ============================== */
  function onKeyDownCapture(e) {
    if (e.key !== 'Escape') return;
    if (!S.target) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    finishTarget(true, false);
  }
  function onMapClickCapture(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.map-zoom, [data-action]')) return;
    if (UI.state._suppressClick) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); UI.state._suppressClick = false; return; }
    mapClick(e);
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }
  function bindLocalEvents() {
    if (S.inited) return;
    S.inited = true;
    var topbar = $id('topbar');
    if (topbar) topbar.addEventListener('click', onTopbarClick, false);
    var wrap = $id('map-wrap');
    if (wrap) wrap.addEventListener('click', onMapClickCapture, true);
    doc.addEventListener('keydown', onKeyDownCapture, true);
    var cancelBtn = $id('bv-target-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      finishTarget(true, false);
    });
    /* 父页面 postMessage 兜底：{type:'battleview:open'|'battleview:refresh'|'battleview:close'|...}；
       回调不能序列化，落点用 battleview:pick 消息（含 x,y）。 */
    global.addEventListener('message', function (ev) {
      var m = ev && ev.data; if (!m || typeof m !== 'object' || !m.type) return;
      if (m.type === 'battleview:open') { BV.open(m.state, m.opts || {}); }
      else if (m.type === 'battleview:refresh') { BV.refresh(m.state); }
      else if (m.type === 'battleview:close') { BV.close(); }
      else if (m.type === 'battleview:exit-target') { BV.exitTargetMode(); }
      else if (m.type === 'battleview:set-target-hint') { BV.setTargetHint(m.text); }
      else if (m.type === 'battleview:set-bombard-label') { BV.setBombardLabel(m.text); }
      else if (m.type === 'battleview:toast') { BV.toast(m.text); }
      else if (m.type === 'battleview:enter-target') {
        S._pmOnPick = true;
        BV.enterTargetMode({ label: m.label, hint: m.hint, onPick: function (x, y, info) { emit('pick', { x: x, y: y, arenaId: info.arenaId, uid: info.uid, unitName: info.unitName }); }, onCancel: function () { emit('targetcancel', { kind: S.arenaId }); } });
      } else if (m.type === 'battleview:target-pick') { /* 无 map 点击时的外部驱动 */ }
    });
  }
  function boot() {
    if (!global.UI || !UI.state || !UI.bindEvents) { setTimeout(boot, 25); return; }
    if (!UI._inited) {
      try { if (typeof UI.init === 'function') UI.init(); } catch (e) { try { console.error(e); } catch (e2) {} }
    }
    /* 如果 UI.init 不是由 ui.js 的 DOMContentLoaded 触发（极端时序），这里确保已绑定。 */
    try { if (!UI._inited) UI.init(); } catch (e3) {}
    bindLocalEvents();
    S.ready = true;
    var pending = S.pending; S.pending = null;
    try {
      if (pending && pending.type === 'open') applyOpen(pending.state, pending.opts);
      else if (pending && pending.type === 'close') doClose();
    } catch (err) {
      try { console.error('BattleView 初始化失败：', err); } catch (e4) {}
      if (UI.toast) UI.toast('战斗查看器初始化失败：' + ((err && err.message) || err), 'error', { duration: 6000 });
    }
    var cbs = S.readyCbs.slice(); S.readyCbs.length = 0;
    cbs.forEach(function (cb) { try { cb(); } catch (e5) {} });
    emit('ready', { apiVersion: API_VERSION });
  }

  /* 在脚本加载时就替换只读钩子与顶栏包装（ui.js 的 DOMContentLoaded 在本脚本之前注册，boot 时 UI.init 已运行）。 */
  lockReadOnly();
  if (UI && typeof UI.renderHint === 'function') {
    var origRenderHint = UI.renderHint;
    UI.renderHint = function () {
      if (!S.ready || !UI.state || UI.state.view !== 'game' || !UI.state.game) return origRenderHint.apply(UI, arguments);
      if (S.target) {
        var elT = $id('hint-bar');
        if (elT) elT.innerHTML = '<div class="hint-main warn">' + (UI.icon ? UI.icon('target') : '') + '<span>' + UI.esc(S.target.label || '选择目标') + '：' + UI.esc(S.target.hint || '请在地图上点击目标格') + '</span></div><div class="hint-keys"><span><kbd>Esc</kbd> 取消</span></div>';
        return;
      }
      origRenderHint.apply(UI, arguments);
      var el = $id('hint-bar'); if (!el) return;
      if (UI.state.selectedUid) {
        var uH = WG.getUnit(UI.state.game, UI.state.selectedUid);
        el.innerHTML = '<div class="hint-main">' + (UI.icon ? UI.icon('eye') : '') + '<span>正在查看 <b>' + UI.esc(uH ? UI.unitDisplayName(uH) : '单位') + '</b>（只读查看：不能行动）。点击地图或右侧单位切换查看；完整卡片见右侧。</span></div><div class="hint-keys"><span><kbd>Esc</kbd> 取消选中</span></div>';
      } else {
        el.innerHTML = '<div class="hint-main">' + (UI.icon ? UI.icon('eye') : '') + '<span>只读查看：点击地图上的单位（或右侧待命列表）查看完整单位卡与事件日志；不会开始激活、自动推进或执行操作。</span></div><div class="hint-keys"></div>';
      }
    };
  }
  if (UI) {
    var origRenderTopbar = UI.renderTopbar;
    UI.renderTopbar = function () {
      var r = origRenderTopbar ? origRenderTopbar.apply(UI, arguments) : undefined;
      try { decorateTopbar(); } catch (e) {}
      return r;
    };
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);

})(typeof window !== 'undefined' ? window : globalThis);
