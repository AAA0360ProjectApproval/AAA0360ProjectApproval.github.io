/* 星海推演 · 手机端增强
 * 触摸手势：单指拖动平移、双指缩放；长按单位查看属性；横屏提示与全屏锁定；/wargame/ 下注入返回公示网链接。
 * 只影响触摸设备/小屏，不改动规则与桌面交互。 */
(function (global) {
  'use strict';
  var UI = global.UI;
  var doc = global.document;
  if (!UI || !doc) return;

  var PHONE_MAX = 900;
  function isTouch() { return (global.navigator && global.navigator.maxTouchPoints > 0) || ('ontouchstart' in global); }
  function isPhone() { return (global.innerWidth || 0) <= PHONE_MAX; }

  function $(sel) { return doc.querySelector(sel); }

  /* ---------- 返回公示网（只在站点 /wargame/ 路径下出现） ---------- */
  function addBackLink() {
    try {
      if (!/\/wargame\//.test(global.location.pathname || '')) return;
      if (doc.getElementById('back-site')) return;
      var a = doc.createElement('a');
      a.id = 'back-site';
      a.href = '../';
      a.title = '返回联合体信息公示网';
      a.textContent = '← 联合体信息公示网';
      doc.body.appendChild(a);
    } catch (e) { /* ignore */ }
  }

  /* ---------- 横屏提示 / 全屏锁定 ---------- */
  function enterLandscape() {
    var root = doc.documentElement;
    function lock() {
      try {
        if (global.screen && global.screen.orientation && global.screen.orientation.lock) {
          var p = global.screen.orientation.lock('landscape');
          if (p && p.catch) p.catch(function () {});
        }
      } catch (e) { /* ignore */ }
    }
    try {
      if (!doc.fullscreenElement && root.requestFullscreen) {
        var r = root.requestFullscreen();
        if (r && r.then) { r.then(lock).catch(function () { lock(); }); return; }
      }
    } catch (e) { /* ignore */ }
    lock();
  }

  function ensureRotateHint() {
    if (doc.getElementById('rotate-hint')) return;
    var d = doc.createElement('div');
    d.id = 'rotate-hint';
    d.innerHTML =
      '<div class="rh-box">' +
        '<div class="rh-icon" aria-hidden="true"><svg viewBox="0 0 48 48" width="54" height="54" fill="none" stroke="#5ee7ff" stroke-width="2.4" stroke-linecap="round"><rect x="16" y="7" width="16" height="34" rx="3"/><line x1="21" y1="36" x2="27" y2="36"/><path d="M37 17a11 11 0 0 1 0 14" stroke="#ffd76a"/><path d="M11 17a11 11 0 0 0 0 14" stroke="#ffd76a"/></svg></div>' +
        '<h2>请横屏推演</h2>' +
        '<p>横屏后地图更大、操作更顺手。</p>' +
        '<button type="button" class="btn btn-primary" id="rh-full">横屏全屏</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="rh-skip">仍然竖屏浏览</button>' +
      '</div>';
    doc.body.appendChild(d);
    d.querySelector('#rh-full').addEventListener('click', enterLandscape);
    d.querySelector('#rh-skip').addEventListener('click', function () {
      doc.documentElement.classList.add('rotate-skipped');
    });
  }

  var lastView = null;
  function syncView() {
    var work = doc.getElementById('work');
    var inGame = !!(work && !work.hidden);
    var view = inGame ? 'game' : 'home';
    doc.documentElement.dataset.view = view;
    if (view !== lastView) {
      var prev = lastView;
      lastView = view;
      if (!inGame) doc.documentElement.classList.remove('rotate-skipped');
      if (inGame && prev !== 'game' && isTouch() && isPhone()) {
        /* 手机上默认收起事件日志，把空间留给地图和操作 */
        UI.state.logCollapsed = true;
        if (UI.applyLogCollapse) UI.applyLogCollapse();
      }
    }
  }

  /* ---------- 触摸手势 ---------- */
  function clampPan(p, z) {
    var wrap = $('#map-wrap');
    var maxX = Math.max(60, (wrap ? wrap.clientWidth : 1000) * 0.5 * Math.max(0, z - 1) + 40);
    var maxY = Math.max(60, (wrap ? wrap.clientHeight : 700) * 0.5 * Math.max(0, z - 1) + 40);
    return { x: UI.clamp(p.x, -maxX, maxX), y: UI.clamp(p.y, -maxY, maxY) };
  }
  function dist(a, b) {
    var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function mid(a, b) { return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; }

  var T = { mode: null, pan0: null, z0: 1, c0: null, sx: 0, sy: 0, moved: false, longTimer: null, longFired: false, pinch: null };

  function clearLong() { if (T.longTimer) { clearTimeout(T.longTimer); T.longTimer = null; } }
  function suppressClick() {
    UI.state._suppressClick = true;
    setTimeout(function () { UI.state._suppressClick = false; }, 450);
  }

  function onTouchStart(e) {
    var wrap = $('#map-wrap');
    if (!wrap || !UI.state.mapGeom) return;
    if (!e.touches || !e.touches.length) return;

    if (e.touches.length >= 2) {
      clearLong();
      T.mode = 'pinch';
      T.moved = true;
      T.longFired = false;
      var svg = wrap.querySelector('.map-svg');
      if (!svg) return;
      var r = svg.getBoundingClientRect();
      var p = UI.state.mapPan || { x: 0, y: 0 };
      T.pan0 = { x: p.x, y: p.y };
      T.z0 = Number(UI.state.mapZoom) || 1;
      T.c0 = { x: r.left + r.width / 2 - p.x, y: r.top + r.height / 2 - p.y };
      T.pinch = { d0: dist(e.touches[0], e.touches[1]) || 1 };
      if (e.cancelable) e.preventDefault();
      return;
    }

    var t = e.touches[0];
    var p0 = UI.state.mapPan || { x: 0, y: 0 };
    T.mode = 'pan';
    T.sx = t.clientX; T.sy = t.clientY;
    T.pan0 = { x: p0.x, y: p0.y };
    T.z0 = Number(UI.state.mapZoom) || 1;
    T.moved = false;
    T.longFired = false;
    T.pinch = null;
    clearLong();
    var unitEl = e.target && e.target.closest ? e.target.closest('[data-uid]') : null;
    if (unitEl) {
      var uid = unitEl.getAttribute('data-uid');
      T.longTimer = setTimeout(function () {
        T.longTimer = null;
        T.longFired = true;
        try { UI.showUnitInfo(uid); } catch (err) { console.error(err); }
        suppressClick();
      }, 480);
    }
  }

  function onTouchMove(e) {
    if (!e.touches || !e.touches.length) return;

    if (e.touches.length >= 2) {
      if (T.mode !== 'pinch') { onTouchStart(e); return; }
      var wrap = $('#map-wrap');
      var svg = wrap ? wrap.querySelector('.map-svg') : null;
      if (!svg || !T.pinch) return;
      var d = dist(e.touches[0], e.touches[1]) || 1;
      var z1 = UI.clamp(T.z0 * d / T.pinch.d0, 0.7, 3);
      var m = mid(e.touches[0], e.touches[1]);
      var c0 = T.c0, p0 = T.pan0, z0 = T.z0;
      /* 保持两指中点下的地图位置不动：pan1 = m - C0 - z1*(m - C0 - pan0)/z0 */
      var pan1 = {
        x: m.x - c0.x - z1 * (m.x - c0.x - p0.x) / z0,
        y: m.y - c0.y - z1 * (m.y - c0.y - p0.y) / z0
      };
      UI.state.mapZoom = z1;
      UI.state.mapZoomMode = 'manual';
      UI.state.mapPan = clampPan(pan1, z1);
      if (UI.applyMapTransform) UI.applyMapTransform();
      if (e.cancelable) e.preventDefault();
      return;
    }

    if (T.mode === 'pan') {
      var t = e.touches[0];
      var dx = t.clientX - T.sx, dy = t.clientY - T.sy;
      if (!T.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
      if (!T.moved) { T.moved = true; clearLong(); }
      UI.state.mapPan = clampPan({ x: T.pan0.x + dx, y: T.pan0.y + dy }, T.z0);
      UI.state.mapZoomMode = 'manual';
      if (UI.applyMapTransform) UI.applyMapTransform();
      if (e.cancelable) e.preventDefault();
    }
  }

  function onTouchEnd(e) {
    clearLong();
    if (e.touches && e.touches.length >= 2) return;
    if (e.touches && e.touches.length === 1) {
      /* 双指松开一指：剩下的手指继续拖动 */
      var t = e.touches[0];
      var p = UI.state.mapPan || { x: 0, y: 0 };
      T.mode = 'pan'; T.sx = t.clientX; T.sy = t.clientY;
      T.pan0 = { x: p.x, y: p.y }; T.z0 = Number(UI.state.mapZoom) || 1;
      T.moved = true; T.longFired = false; T.pinch = null;
      return;
    }
    if (T.moved || T.longFired) suppressClick();
    T.mode = null; T.pinch = null; T.moved = false; T.longFired = false;
  }

  function bindTouch() {
    var wrap = $('#map-wrap');
    if (!wrap) return;
    wrap.addEventListener('touchstart', onTouchStart, { passive: false });
    wrap.addEventListener('touchmove', onTouchMove, { passive: false });
    wrap.addEventListener('touchend', onTouchEnd, { passive: false });
    wrap.addEventListener('touchcancel', onTouchEnd, { passive: false });
  }

  /* ---------- 长按单位：查看完整属性（复用桌面版单位卡片，只读） ---------- */
  UI.showUnitInfo = function (uid) {
    var G = UI.state.game;
    if (!G || !global.WG) return;
    var u = global.WG.getUnit(G, uid);
    if (!u) return;

    /* 临时把选中换成这个单位，算一份对应的派生数据（不改变实际选中/模式） */
    var prevUid = UI.state.selectedUid;
    var prevTab = UI.state.tab;
    var prevDerived = UI.state.derived;
    var d;
    try {
      UI.state.selectedUid = uid;
      if (u.arenaId && G.arenas[u.arenaId]) UI.state.tab = u.arenaId;
      d = UI.computeDerived ? UI.computeDerived() : (prevDerived || {});
    } catch (err) {
      d = prevDerived || {};
    } finally {
      UI.state.selectedUid = prevUid;
      UI.state.tab = prevTab;
      UI.state.derived = prevDerived;
    }

    var html =
      '<div class="usheet">' +
        '<div class="usheet-head"><span class="usheet-t">单位详情</span><span class="usheet-sub">长按单位打开 · 点空白处关闭</span>' +
          '<button type="button" class="icon-btn sm usheet-close" data-modal-close title="关闭">' + UI.icon('x') + '</button></div>' +
        (UI.unitCardHtml ? UI.unitCardHtml(u, d) : '') +
      '</div>';

    var openedAt = Date.now();
    var overlay = UI.openModal({ id: 'unit-info', size: 'md', className: 'unit-info-overlay', panelClass: 'unit-sheet-modal', html: html });
    /* 长按抬起时可能补发一次 click；短时间内忽略遮罩上的关闭点击 */
    if (overlay && overlay.addEventListener) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay && Date.now() - openedAt < 450) {
          e.stopPropagation();
          e.preventDefault();
        }
      }, true);
    }
  };

  /* ---------- 增量更新地图：AI 每一步不再整张 SVG 重建（只替换真正变了的图层），避免来回闪 ---------- */
  var MAP_LAYERS = ['hex-layer', 'foot-layer', 'wreck-layer', 'hl-layer', 'ds-layer', 'arc-layer', 'obj-layer', 'unit-layer', 'beam-layer', 'tag-layer'];

  function patchMapSvg(html) {
    var wrap = $('#map-wrap');
    if (!wrap) return false;
    var oldSvg = wrap.querySelector('.map-svg');
    if (!oldSvg) return false;
    try {
      var tmp = doc.createElement('div');
      tmp.innerHTML = html;
      var newSvg = tmp.querySelector('svg.map-svg');
      if (!newSvg) return false;
      if (oldSvg.getAttribute('width') !== newSvg.getAttribute('width') ||
          oldSvg.getAttribute('height') !== newSvg.getAttribute('height') ||
          oldSvg.getAttribute('viewBox') !== newSvg.getAttribute('viewBox')) return false;
      var oldDefs = oldSvg.querySelector('defs'), newDefs = newSvg.querySelector('defs');
      if (oldDefs && newDefs && oldDefs.innerHTML !== newDefs.innerHTML) oldDefs.innerHTML = newDefs.innerHTML;
      for (var i = 0; i < MAP_LAYERS.length; i += 1) {
        var cls = MAP_LAYERS[i];
        var o = oldSvg.querySelector('.' + cls), n = newSvg.querySelector('.' + cls);
        if (!o || !n) return false;
        if (o.innerHTML !== n.innerHTML) o.innerHTML = n.innerHTML;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function installIncrementalMap() {
    var wrap = $('#map-wrap');
    if (!wrap || wrap.__incMapPatched) return;
    var desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (!desc || !desc.set) return;
    wrap.__incMapPatched = true;
    try {
      Object.defineProperty(wrap, 'innerHTML', {
        configurable: true,
        get: function () { return desc.get.call(this); },
        set: function (html) {
          if (typeof html === 'string' && html.indexOf('class="map-svg"') >= 0 && patchMapSvg(html)) return;
          desc.set.call(this, html);
        },
      });
    } catch (e) { /* ignore */ }
  }

  /* ---------- 手机渲染节流：看 AI 对打（尤其瞬时/高速）时，整张地图每 16ms 重建一次会不停闪 ---------- */
  function installRenderThrottle() {
    if (UI._mobileRenderPatched || !UI.renderGame) return;
    UI._mobileRenderPatched = true;
    var orig = UI.renderGame;
    var MIN_GAP = 160;           /* 高速 AI 时全图最多约 6 次/秒重建 */
    var last = 0;
    var pending = null;
    UI.renderGame = function () {
      var ai = UI.state && UI.state.ai;
      var sp = UI.settings ? Number(UI.settings.speed) : 1;
      var fastAi = !!(ai && ai.running && sp >= 999);
      if (!fastAi) {
        if (pending) { clearTimeout(pending); pending = null; }
        last = (global.performance && performance.now) ? performance.now() : Date.now();
        return orig.apply(this, arguments);
      }
      var now = (global.performance && performance.now) ? performance.now() : Date.now();
      var wait = MIN_GAP - (now - last);
      if (wait <= 0) {
        last = now;
        return orig.apply(this, arguments);
      }
      if (pending) return;
      pending = setTimeout(function () {
        pending = null;
        last = (global.performance && performance.now) ? performance.now() : Date.now();
        try { if (UI.state && UI.state.view === 'game' && UI.state.game) orig.call(UI); } catch (e) { /* ignore */ }
      }, wait);
    };
  }

  function init() {
    addBackLink();
    ensureRotateHint();
    bindTouch();
    installIncrementalMap();
    installRenderThrottle();
    syncView();
    var work = doc.getElementById('work');
    if (work && global.MutationObserver) {
      try { new MutationObserver(syncView).observe(work, { attributes: true, attributeFilter: ['hidden'] }); } catch (e) { /* ignore */ }
    }
    /* 在手机上点「开始推演」时顺手进入全屏并尝试锁定横屏（不支持就静默忽略） */
    doc.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-ng-start]') : null;
      if (t && isTouch() && isPhone()) enterLandscape();
    }, true);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();

})(typeof window !== 'undefined' ? window : globalThis);
