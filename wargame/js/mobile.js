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
      if (UI.clearHoverPreview) UI.clearHoverPreview();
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
      if (UI.clearHoverPreview) UI.clearHoverPreview();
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

  /* ---------- 长按单位：查看具体属性 ---------- */
  UI.showUnitInfo = function (uid) {
    var G = UI.state.game;
    if (!G || !global.WG) return;
    var u = global.WG.getUnit(G, uid);
    if (!u) return;
    var tpl = (UI.gUnitDef ? UI.gUnitDef(u) : null) || {};
    var esc = UI.esc;
    var sideCls = UI.sideClass ? UI.sideClass(u.side) : (u.side === 'apex' ? 'apex' : 'concord');
    var maxHp = u.maxHp != null ? u.maxHp : (tpl.hp != null ? tpl.hp : '—');
    var maxShield = u.maxShield != null ? u.maxShield : (tpl.shield != null ? tpl.shield : 0);
    var maxAp = UI.maxAPFor ? UI.maxAPFor(G, u) : (u.ap != null ? u.ap : '—');
    var move = UI.unitMoveOf ? UI.unitMoveOf(u) : (u.move != null ? u.move : tpl.move);
    var ev = UI.effectiveEvasion ? UI.effectiveEvasion(G, u) : null;
    var evBase = u.evasion != null ? u.evasion : tpl.evasion;
    var form = UI.domainName ? UI.domainName(u.domain || tpl.domain || 'ground') : '';
    var stats = [
      ['HP', (u.hp != null ? u.hp : maxHp) + ' / ' + maxHp],
      ['护盾', (u.shield || 0) + ' / ' + maxShield],
      ['护甲', u.armor != null ? u.armor : (tpl.armor != null ? tpl.armor : 0)],
      ['闪避', evBase != null ? (evBase + '%' + (ev && ev.effective != null && ev.effective !== evBase ? ' → ' + ev.effective + '%' : '')) : '—'],
      ['移动力', move != null ? move : '—'],
      ['AP', (u.ap != null ? u.ap : '—') + ' / ' + maxAp],
      ['朝向', UI.dirName ? UI.dirName(u.facing) : '—'],
      ['占格', u.size != null ? u.size : (tpl.size != null ? tpl.size : 1)]
    ];
    var chips = [];
    if (u.overwatch) chips.push('<span class="chip concord">警戒中</span>');
    if (u.moved) chips.push('<span class="chip plain">本回合已移动</span>');
    if (u.boarded) chips.push('<span class="chip gold">跳帮中</span>');
    if (u.descending) chips.push('<span class="chip gold">下降中</span>');
    if (u.acted) chips.push('<span class="chip plain">已行动</span>');

    var weapons = (u.weapons || []).map(function (w) {
      var parts = [];
      if (w.range != null) parts.push('射程 ' + (w.minRange ? w.minRange + '–' : '') + w.range);
      if (w.damage != null) parts.push('伤害 ' + w.damage + (w.shots ? '×' + w.shots : ''));
      if (w.accuracy != null) parts.push('命中 ' + w.accuracy + '%');
      if (w.apCost != null) parts.push('AP ' + w.apCost);
      if (w.ammo != null) parts.push('弹药 ' + w.ammo);
      var tags = [];
      if (w.autoHit) tags.push('必中');
      if (w.melee) tags.push('近战');
      if (w.indirect) tags.push('间射');
      if (w.ignoreShieldVsShip) tags.push('对舰无视盾');
      if (w.missile) tags.push('导弹');
      if (w.laser) tags.push('激光');
      if (w.ciws) tags.push('近防');
      return '<div class="us-w"><div class="us-w-name">' + esc(w.name || '武器') + '</div>' +
        '<div class="us-w-meta">' + esc(parts.join(' · ')) + (tags.length ? ' <span class="us-w-tags">' + esc(tags.join(' / ')) + '</span>' : '') + '</div></div>';
    }).join('') || '<p class="us-empty">没有武器</p>';

    var abilities = (u.abilities || []).map(function (id) {
      var a = UI.abilityDef ? UI.abilityDef(id) : null;
      return '<span class="us-ability">' + esc((a && a.name) || id) + '</span>';
    }).join('');

    var html =
      '<div class="unit-sheet">' +
        '<div class="us-head">' +
          '<div class="us-token side-' + sideCls + '">' + esc(UI.unitShort ? UI.unitShort(u) : '?') + '</div>' +
          '<div class="us-title"><h3>' + esc(UI.unitDisplayName ? UI.unitDisplayName(u) : (u.name || '单位')) + '</h3>' +
            '<div class="us-sub"><span class="chip ' + sideCls + '">' + esc(UI.sideName ? UI.sideName(u.side) : '') + '</span>' +
            (u.role || tpl.role ? '<span>' + esc(u.role || tpl.role) + '</span>' : '') +
            (form ? '<span>' + esc(form) + '</span>' : '') +
            '<span>坐标 ' + esc(u.x) + ',' + esc(u.y) + '</span></div>' +
          '</div>' +
          '<button type="button" class="icon-btn sm" data-modal-close title="关闭">' + UI.icon('x') + '</button>' +
        '</div>' +
        (chips.length ? '<div class="us-chips">' + chips.join('') + '</div>' : '') +
        '<div class="us-stats">' + stats.map(function (s) { return '<div class="us-stat"><span>' + esc(s[0]) + '</span><b>' + esc(s[1]) + '</b></div>'; }).join('') + '</div>' +
        '<div class="us-sec"><h4>武器</h4>' + weapons + '</div>' +
        (abilities ? '<div class="us-sec"><h4>技能</h4><div class="us-abilities">' + abilities + '</div></div>' : '') +
        '<p class="us-tip">长按单位可随时查看属性；单击单位是选择。</p>' +
      '</div>';

    UI.openModal({ id: 'unit-info', size: 'md', className: 'unit-info-overlay', panelClass: 'unit-sheet-modal', html: html });
  };

  function init() {
    addBackLink();
    ensureRotateHint();
    bindTouch();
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
