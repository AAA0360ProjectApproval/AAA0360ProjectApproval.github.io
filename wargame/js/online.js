/* 星海推演 · 线上对战（房间码 1v1）
 * 只做网络同步层：首页入口、建房 / 加入、行动后上传状态、轮询对方进度、断线续打、重开 / 认输。
 * 不改引擎与规则；状态保存在云端（CloudBase wg_rooms 表），由 /api/wg/* 接口读写。 */
(function (global) {
  'use strict';
  var UI = global.UI, WG = global.WG, doc = global.document;
  if (!UI || !WG || !doc) return;

  var SAVE_KEY = 'xh-online-room-v1';
  var SCN_KEY = 'xh-online-scenario-v1';
  var API_BASE = '/api/wg';
  var DEFAULT_TITLE = doc.title || '星海推演 · 星际不对称兵棋';
  var BLOCK_ACTIONS = {
    formation: 1, 'dispatch-confirm': 1, attack: 1, ability: 1, rotate: 1, overwatch: 1,
    'end-activation': 1, 'reinforce-pick': 1, 'domain-switch': 1, 'domain-target': 1
  };
  var GATE_FUNCS = ['doMove', 'doAttack', 'doRotate', 'doOverwatch', 'doEndActivation', 'doDispatch',
    'doFormation', 'doReinforceAt', 'performDomainSwitch', 'startAttack', 'startAbility', 'startReinforce',
    'startDomainSwitch', 'startDomainTarget'];

  var O = {
    active: false, code: '', token: '', side: '', hostSide: '', meta: null,
    version: 0, gameSeed: 0, pollTimer: null, pushing: false, pendingPush: false,
    retryTimer: null, createTimer: null, creating: false, fetching: false, busy: false,
    lastError: '', versionWarned: false, resigning: false, rematching: false, hooksInstalled: false
  };

  function toast(msg, type, opts) { if (UI && UI.toast) UI.toast(msg, type || 'info', opts || {}); }
  function sideName(s) { return s === 'concord' ? '黑棱帝国' : (s === 'apex' ? '高萌联合体' : '—'); }
  function otherSide(s) { return s === 'concord' ? 'apex' : 'concord'; }
  function contentVersion() { return (UI.content && UI.content.meta && UI.content.meta.version) || ''; }
  function apiPath(p) { return API_BASE + p; }
  function eligible() {
    try {
      if (global.location.protocol === 'file:') return false;
      if (/\.github\.io$/i.test(global.location.hostname || '')) return false;
      return /\/wargame(\/|$)/.test(global.location.pathname || '');
    } catch (e) { return false; }
  }

  /* ============================== 存档 ============================== */
  function saveRecord() {
    try {
      global.localStorage.setItem(SAVE_KEY, JSON.stringify({
        code: O.code, token: O.token, side: O.side, hostSide: O.hostSide,
        scenarioId: O.meta ? O.meta.scenarioId : '', ts: Date.now()
      }));
    } catch (e) { /* ignore */ }
  }
  function loadRecord() {
    try {
      var r = JSON.parse(global.localStorage.getItem(SAVE_KEY) || 'null');
      if (r && r.code && r.token && (r.side === 'concord' || r.side === 'apex')) return r;
    } catch (e) { /* ignore */ }
    return null;
  }
  function clearRecord() { try { global.localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  /* ============================== 网络 ============================== */
  function api(method, path, body, token) {
    var headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    var opts = { method: method, headers: headers, cache: 'no-store' };
    if (body !== undefined) opts.body = JSON.stringify(body);
    var timer = null;
    try {
      if (typeof global.AbortController === 'function') {
        var ctl = new global.AbortController();
        opts.signal = ctl.signal;
        timer = setTimeout(function () { try { ctl.abort(); } catch (e) { /* ignore */ } }, 15000);
      }
    } catch (e) { /* ignore */ }
    return global.fetch(apiPath(path), opts).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.text().then(function (text) {
        var d = null;
        try { d = text ? JSON.parse(text) : null; } catch (e) { d = null; }
        if (!d || typeof d !== 'object') d = { ok: false, message: '服务器返回异常（HTTP ' + r.status + '）' };
        d.__status = r.status;
        return d;
      });
    }, function () {
      if (timer) clearTimeout(timer);
      return { ok: false, __status: 0, network: true, message: '连不上服务器，请检查网络' };
    });
  }

  function mergeMeta(base, res) {
    var m = {};
    var k;
    if (base) for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) m[k] = base[k];
    if (res) ['code', 'status', 'version', 'scenarioId', 'seed', 'hostSide', 'contentVersion', 'activeSide', 'winner', 'seats', 'side', 'updatedAt', 'createdAt', 'resigned'].forEach(function (key) {
      if (res[key] !== undefined) m[key] = res[key];
    });
    return m;
  }

  /* ============================== 状态编码 ============================== */
  function bytesToBase64(u8) {
    var s = '';
    var chunk = 0x8000;
    for (var i = 0; i < u8.length; i += chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    return global.btoa(s);
  }
  function base64ToBytes(b64) {
    var bin = global.atob(b64);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function encodeState(G) {
    var copy = {};
    for (var k in G) if (Object.prototype.hasOwnProperty.call(G, k) && k !== 'content') copy[k] = G[k];
    var text = JSON.stringify(copy);
    if (typeof global.CompressionStream === 'function' && typeof global.Blob === 'function' && typeof global.Response === 'function') {
      try {
        var stream = new global.Blob([text]).stream().pipeThrough(new global.CompressionStream('gzip'));
        return new global.Response(stream).arrayBuffer().then(function (buf) {
          return { encoding: 'gzip-b64', state: bytesToBase64(new Uint8Array(buf)) };
        }, function () { return { encoding: 'json', state: text }; });
      } catch (e) { /* fallthrough */ }
    }
    return Promise.resolve({ encoding: 'json', state: text });
  }
  function decodeState(encoding, text) {
    if (encoding === 'gzip-b64') {
      if (typeof global.DecompressionStream !== 'function' || typeof global.Blob !== 'function' || typeof global.Response !== 'function') {
        return Promise.reject(new Error('这个浏览器不支持解压对局数据，请换用新版浏览器'));
      }
      var bytes = base64ToBytes(text);
      var stream = new global.Blob([bytes]).stream().pipeThrough(new global.DecompressionStream('gzip'));
      return new global.Response(stream).text().then(function (t) { return JSON.parse(t); });
    }
    return Promise.resolve(JSON.parse(text));
  }
  function rehydrate(G) {
    if (!G.content) G.content = UI.content;
    if (!G.scenario || typeof G.scenario !== 'object') G.scenario = UI.findScenario ? UI.findScenario(G.scenarioId) : null;
    return G;
  }

  /* ============================== 轮次判断 ============================== */
  function canAct() {
    if (!O.active) return true;
    var G = UI.state.game;
    if (!G || G.winner) return false;
    if (!O.meta || O.meta.status !== 'playing') return false;
    return G.activeSide === O.side;
  }

  /* ============================== 建房 / 加入 / 续打 ============================== */
  function adopt(meta) {
    O.code = meta.code || O.code;
    O.side = meta.side || O.side;
    O.hostSide = meta.hostSide || O.hostSide;
    if (!O.token && meta.token) O.token = meta.token;
    O.meta = meta;
    O.lastError = '';
    O.versionWarned = false;
    O.gameSeed = 0;
    saveRecord();
  }

  function startAsHost(res) {
    adopt(res);
    O.version = 0;
    O.active = true;
    showWaitingModal(O.code, O.side);
    startPolling();
    createGameForRoom(O.meta);
  }

  function startAsGuest(res) {
    adopt(res);
    O.version = 0; // 加入时房间可能已经有状态（version>=1）；先归零，让第一次轮询把状态拉下来
    O.active = true;
    UI.closeModal('online');
    startPolling();
    toast('已加入房间 ' + O.code + '（你执' + sideName(O.side) + '）', 'ok', { duration: 2400 });
  }

  function resumeRoom(saved) {
    if (O.busy) return;
    O.busy = true;
    api('GET', '/rooms/' + encodeURIComponent(saved.code), undefined, saved.token).then(function (meta) {
      O.busy = false;
      if (!meta || !meta.ok) {
        if (meta && (meta.__status === 404 || meta.__status === 403)) {
          clearRecord();
          showOnlineModal(meta.__status === 404 ? '上次的房间已经过期或被解散了。' : '这台设备已经不在上次的房间里了。');
        } else {
          showOnlineModal((meta && meta.message) || '连不上服务器，请稍后再试。');
        }
        return;
      }
      O.code = meta.code; O.token = saved.token; O.side = meta.side; O.hostSide = meta.hostSide;
      O.version = 0; O.gameSeed = 0; O.active = true;
      adopt(meta);
      UI.closeModal('online');
      startPolling();
    });
  }

  function forgetRoom(saved) {
    api('DELETE', '/rooms/' + encodeURIComponent(saved.code), undefined, saved.token).then(function () {
      clearRecord();
      showOnlineModal('已放弃那个房间。');
    });
  }

  /* ============================== 创建对局（用房间种子，双方各自能算出同一局） ============================== */
  function maybeCreateGame(meta) {
    if (!O.active || !meta || Number(meta.version) !== 0) return;
    var G = UI.state.game;
    if (G && O.gameSeed === Number(meta.seed)) return; // 已经建好，正在上传首帧
    if (O.createTimer || O.creating) return;
    // 房主先建；对方等一会儿还没人上传就自己补位（房主可能没开页面）
    var delay = (O.side === meta.hostSide) ? 150 : 3200;
    O.createTimer = setTimeout(function () {
      O.createTimer = null;
      if (!O.active) return;
      var m = O.meta;
      if (!m || Number(m.version) !== 0 || Number(m.seed) !== Number(meta.seed)) return;
      createGameForRoom(m);
    }, delay);
  }

  function createGameForRoom(meta) {
    if (O.creating || !UI.startNewGame) return;
    O.creating = true;
    O.version = 0;
    O.gameSeed = Number(meta.seed);
    var started = false;
    try {
      started = UI.startNewGame({ scenarioId: meta.scenarioId, mode: 'hotseat', side: O.side, doctrines: {}, seed: Number(meta.seed) });
    } catch (e) {
      console.error('线上对战：创建对局失败', e);
    }
    O.creating = false;
    if (!started) {
      O.lastError = '创建对局失败，请离开后重试';
      updateHud();
      return;
    }
    UI.state.lastConfig = { scenarioId: meta.scenarioId, mode: 'online', side: O.side, doctrines: UI.clone((UI.state.game && UI.state.game.doctrine) || {}) };
    updateHud();
    pushState();
  }

  /* ============================== 上传状态 ============================== */
  function schedulePushRetry() {
    if (O.retryTimer || !O.active) return;
    O.retryTimer = setTimeout(function () {
      O.retryTimer = null;
      if (O.active && !O.pushing) pushState();
    }, 1800);
  }

  function pushState() {
    if (!O.active) return;
    if (O.pushing) { O.pendingPush = true; return; }
    var G = UI.state.game;
    if (!G) return;
    O.pushing = true;
    var targetVersion = (O.version || 0) + 1;
    encodeState(G).then(function (payload) {
      return api('POST', '/rooms/' + encodeURIComponent(O.code) + '/state', {
        version: targetVersion, state: payload.state, encoding: payload.encoding
      }, O.token);
    }).then(function (res) {
      O.pushing = false;
      if (!O.active) return;
      if (res && res.ok) {
        O.version = Number(res.version) || targetVersion;
        O.meta = mergeMeta(O.meta, res);
        O.lastError = '';
        if (O.pendingPush) { O.pendingPush = false; setTimeout(function () { if (O.active) pushState(); }, 30); }
        updateHud();
      } else {
        O.pendingPush = false;
        if (res && (res.__status === 409 || res.__status === 403)) {
          toast((res && res.message) || '和服务器上的进度对不上，正在重新同步…', 'warn', { duration: 3000 });
          resync();
        } else {
          O.lastError = (res && res.message) || '保存失败，重试中…';
          updateHud();
          schedulePushRetry();
        }
      }
    }, function () {
      O.pushing = false;
      O.pendingPush = false;
      if (!O.active) return;
      O.lastError = '保存失败，重试中…';
      updateHud();
      schedulePushRetry();
    });
  }

  /* ============================== 轮询 ============================== */
  function pollingInterval() {
    if (!O.meta) return 1200;
    if (O.meta.status === 'waiting') return 900;
    if (O.meta.status === 'ended') return 1400;
    var G = UI.state.game;
    if (G && G.winner) return 1400;
    if (G && G.activeSide === O.side) return 2600;
    return 1300;
  }
  function stopPolling() {
    if (O.pollTimer) { clearTimeout(O.pollTimer); O.pollTimer = null; }
    if (O.createTimer) { clearTimeout(O.createTimer); O.createTimer = null; }
    if (O.retryTimer) { clearTimeout(O.retryTimer); O.retryTimer = null; }
  }
  function startPolling() { stopPolling(); pollTick(); }
  function pollTick() {
    if (!O.active) return;
    if (doc.hidden) {
      O.pollTimer = setTimeout(pollTick, 1200);
      return;
    }
    var next = function () {
      if (!O.active) return;
      O.pollTimer = setTimeout(pollTick, pollingInterval());
    };
    doPoll().then(next, next);
  }
  function pollNow() {
    if (!O.active) return;
    if (O.pollTimer) { clearTimeout(O.pollTimer); O.pollTimer = null; }
    pollTick();
  }

  function doPoll() {
    if (!O.active || !O.code || !O.token) return Promise.resolve();
    return api('GET', '/rooms/' + encodeURIComponent(O.code), undefined, O.token).then(function (meta) {
      if (!O.active) return;
      if (!meta || !meta.ok) {
        if (meta && meta.__status === 404) { abortRoom('房间不存在或已过期（对方可能解散了房间）。'); return; }
        if (meta && meta.__status === 403) { abortRoom('这台设备已经不在房间里了（请用建房时的浏览器）。'); return; }
        O.lastError = (meta && meta.network) ? '连接中断，重试中…' : ((meta && meta.message) || '同步失败，重试中…');
        updateHud();
        return;
      }
      O.lastError = '';
      if (O.createTimer && Number(meta.version) > 0) { clearTimeout(O.createTimer); O.createTimer = null; }
      var prev = O.meta;
      O.meta = mergeMeta(prev, meta);
      if (prev && prev.status === 'waiting' && meta.status === 'playing') {
        toast('对方已加入房间，对局开始！', 'ok', { duration: 3200 });
        UI.closeModal('online');
      }
      var G = UI.state.game;
      // 版本没变的 winner 只可能是「认输」；版本变了就拉状态（可能只是普通胜利，不能让认输文案盖住真实终局原因）
      if (meta.winner && Number(meta.version) === O.version && (!G || !G.winner)) applyResignWinner(meta.winner);
      if (Number(meta.version) === 0) {
        if (O.version !== 0) { O.version = 0; O.gameSeed = 0; }
        maybeCreateGame(meta);
      } else if (Number(meta.version) > O.version) {
        var hasOwnGame = !!(UI.state.game && O.gameSeed === Number(meta.seed) && !UI.state.game.winner);
        if (meta.status === 'waiting' && hasOwnGame) {
          // 自己刚建好局、首帧还在路上：等候加入时不需要再拉一遍自己的状态
          O.version = Number(meta.version);
        } else {
          fetchAndApply(meta);
        }
      }
      if (meta.contentVersion && contentVersion() && meta.contentVersion !== contentVersion() && !O.versionWarned) {
        O.versionWarned = true;
        toast('网站更新过：你和对方的游戏版本可能不一样，画面异常的话请双方刷新后重开一局。', 'warn', { duration: 5200 });
      }
      updateHud();
    });
  }

  function statePath() {
    // 老浏览器不支持 DecompressionStream：让服务端解压后给 JSON 原文
    return '/rooms/' + encodeURIComponent(O.code) + '/state' + (typeof global.DecompressionStream === 'function' ? '' : '?plain=1');
  }

  function fetchAndApply(meta) {
    if (O.fetching) return;
    O.fetching = true;
    api('GET', statePath(), undefined, O.token).then(function (res) {
      O.fetching = false;
      if (!O.active) return;
      if (!res || !res.ok) {
        O.lastError = (res && res.message) || '读取进度失败，重试中…';
        updateHud();
        return;
      }
      if (res.state == null) { O.version = 0; O.gameSeed = 0; maybeCreateGame(mergeMeta(O.meta, res)); return; }
      var v = Number(res.version) || 0;
      O.meta = mergeMeta(O.meta, res);
      if (v < O.version) return; // 旧状态，忽略
      return decodeState(res.encoding, res.state).then(function (st) {
        if (!O.active) return;
        O.version = v;
        applyRemoteState(st);
      }, function (err) {
        O.lastError = '对局数据解不开：' + ((err && err.message) || err);
        updateHud();
      });
    }, function () {
      O.fetching = false;
      O.lastError = '读取进度失败，重试中…';
      updateHud();
    });
  }

  function resync() {
    if (!O.active) return;
    api('GET', statePath(), undefined, O.token).then(function (res) {
      if (!O.active) return;
      if (!res || !res.ok) {
        if (res && res.__status === 404) { abortRoom('房间不存在或已过期。'); return; }
        O.lastError = (res && res.message) || '同步失败，重试中…';
        updateHud();
        return;
      }
      O.meta = mergeMeta(O.meta, res);
      if (res.state == null) {
        O.version = 0; O.gameSeed = 0;
        maybeCreateGame(res);
        updateHud();
        return;
      }
      var v = Number(res.version) || 0;
      return decodeState(res.encoding, res.state).then(function (st) {
        if (!O.active) return;
        O.version = v;
        applyRemoteState(st);
      });
    });
  }

  /* ============================== 应用远端状态 ============================== */
  function applyRemoteState(st) {
    var G = rehydrate(st);
    var oldG = UI.state.game;
    var oldLogLen = (oldG && oldG.log) ? oldG.log.length : null;
    var wasMyTurn = !!(oldG && oldG.activeSide === O.side && !oldG.winner);
    if (O.meta && O.meta.winner && !G.winner) {
      G.winner = O.meta.winner;
      G.endReason = (O.meta.winner === O.side) ? '对方认输' : '我方认输';
    }
    // v0.59 热修：旧状态里若当前方只剩轨道防御设施（无法操作），先自动推进到能行动的一方。
    try { if (WG.ensureActive) WG.ensureActive(G); } catch (e) { console.error(e); }
    UI.stopAi();
    UI.state.game = G;
    UI.state.view = 'game';
    if (!G.arenas[UI.state.tab]) UI.state.tab = G.phase;
    UI.state.selectedUid = null;
    UI.state.mode = null;
    UI.state.dispatch = null;
    UI.state.victoryShown = false;
    UI.state.derived = UI.computeDerived();
    UI._vpSeenLog = (G.log || []).length;
    UI.forceLogRefresh();
    UI.state.lastConfig = { scenarioId: G.scenarioId, mode: 'online', side: O.side, doctrines: UI.clone(G.doctrine || {}) };
    O.gameSeed = Number(G.seed) || 0;
    UI.closeModal('online');
    UI.closeModal('victory');
    UI.renderAll();
    var nowMyTurn = !!(G.activeSide === O.side && !G.winner);
    if (G.winner) {
      try { UI.maybeShowVictory(); } catch (e) { console.error(e); }
    } else if (oldG && nowMyTurn && !wasMyTurn && O.meta && O.meta.status === 'playing') {
      toast('轮到你行动了（你执' + sideName(O.side) + '）', 'ok', { duration: 2600 });
    }
    if (oldG && oldLogLen != null && (G.log || []).length > oldLogLen) {
      var last = G.log[G.log.length - 1];
      if (last && last.text) toast(String(last.text).slice(0, 140), 'info', { duration: 3000 });
    }
    updateHud();
  }

  /* ============================== 认输 / 重开 ============================== */
  function applyResignWinner(winner) {
    var G = UI.state.game;
    if (!G || G.winner) return;
    G.winner = winner;
    G.endReason = (winner === O.side) ? '对方认输' : '我方认输';
    UI.stopAi();
    UI.state.selectedUid = null;
    UI.state.mode = null;
    UI.state.victoryShown = false;
    UI.state.derived = UI.computeDerived();
    UI.renderGame();
    try { UI.maybeShowVictory(); } catch (e) { /* ignore */ }
    updateHud();
  }

  function requestResign() {
    if (!O.active || O.resigning) return;
    var G = UI.state.game;
    if (!G || G.winner) return;
    UI.confirm({
      title: '认输？', message: '认输后本局判对方获胜。房间会保留，结束后双方都能点「再来一局」。',
      confirmText: '认输', cancelText: '继续对战', danger: true
    }).then(function (yes) {
      if (!yes || !O.active) return;
      O.resigning = true;
      api('POST', '/rooms/' + encodeURIComponent(O.code) + '/resign', {}, O.token).then(function (res) {
        O.resigning = false;
        if (!O.active) return;
        if (res && res.ok) {
          O.meta = mergeMeta(O.meta, res);
          applyResignWinner(res.winner);
        } else {
          toast((res && res.message) || '认输失败，请重试。', 'error');
        }
      });
    });
  }

  function requestRematch() {
    if (!O.active) { if (UI.rematch) UI.rematch(); return; }
    if (O.rematching) return;
    var G = UI.state.game;
    if (!G || !G.winner) { toast('对局还没结束。', 'warn'); return; }
    O.rematching = true;
    var tries = 0;
    var tryOnce = function () {
      if (!O.active) { O.rematching = false; return; }
      if (O.pushing || O.pendingPush) { setTimeout(tryOnce, 300); return; }
      api('POST', '/rooms/' + encodeURIComponent(O.code) + '/rematch', {}, O.token).then(function (res) {
        if (!res || !res.ok) {
          if (res && res.kind === 'notended' && tries < 6) {
            tries += 1;
            setTimeout(tryOnce, 650); // 可能是自己最后一帧还没上传完；等它落盘再重试
            return;
          }
          O.rematching = false;
          if (!O.active) return;
          toast((res && res.message) || '重开失败，请重试。', 'warn');
          pollNow();
          return;
        }
        O.rematching = false;
        O.meta = mergeMeta(O.meta, res);
        O.version = 0;
        O.gameSeed = 0;
        UI.closeModal('victory');
        maybeCreateGame(res);
        updateHud();
        toast('新一局正在准备…', 'info', { duration: 1800 });
      });
    };
    tryOnce();
  }

  /* ============================== 离开 / 断开 ============================== */
  function resetToHome() {
    stopPolling();
    O.active = false;
    O.pushing = false;
    O.pendingPush = false;
    O.fetching = false;
    O.creating = false;
    O.rematching = false;
    O.resigning = false;
    doc.body.classList.remove('online-active');
    var hud = doc.getElementById('online-hud');
    if (hud) { hud.style.display = 'none'; hud.__html = ''; }
    UI.stopAi();
    UI.closeAllModals();
    UI.state.game = null;
    UI.state.view = 'home';
    UI.state.selectedUid = null;
    UI.state.mode = null;
    UI.state.lastPhase = null;
    UI.state.lastRound = null;
    UI.state.victoryShown = false;
    if (UI.state.ai) UI.state.ai.running = false;
    doc.title = DEFAULT_TITLE;
    UI.renderAll();
    updateHud();
  }
  function leaveOnline() {
    if (!O.active) return;
    resetToHome();
    toast('已离开房间；进度还存在云端，可从首页「线上对战」继续。', 'info', { duration: 3600 });
  }
  function abortRoom(message) {
    var code = O.code;
    var saved = loadRecord();
    resetToHome();
    if (saved && saved.code === code) clearRecord();
    toast(message || '房间已断开。', 'warn', { duration: 4200 });
  }
  function promptLeave() {
    if (!O.active) return;
    UI.confirm({
      title: '离开线上房间？', message: '对局进度存在云端。之后在同一台设备 / 同一个浏览器打开首页「线上对战」→「继续上次对战」就能接着打。',
      confirmText: '离开', cancelText: '继续对战'
    }).then(function (yes) { if (yes) leaveOnline(); });
  }

  /* ============================== 界面：首页入口 / 弹窗 / 顶部状态条 ============================== */
  function injectHomeButton() {
    if (!eligible()) return;
    var acts = doc.querySelector('.hero-actions');
    if (!acts || acts.querySelector('[data-online-open]')) return;
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-lg btn-online';
    btn.setAttribute('data-online-open', '1');
    btn.innerHTML = UI.icon('users') + '线上对战';
    acts.appendChild(btn);
  }

  function onlineScenarios() {
    // v0.63：线上房间仍是旧双方协议（只认 concord/apex 房主/对手）；带双方阵营选择的想定暂不进线上。
    return ((UI.content && UI.content.scenarios) || []).filter(function (sc) { return !sc.factionSelect; });
  }
  function defaultScenarioId() {
    var list = onlineScenarios();
    var saved = '';
    try { saved = global.localStorage.getItem(SCN_KEY) || ''; } catch (e) { /* ignore */ }
    for (var i = 0; i < list.length; i += 1) if (list[i].id === saved) return saved;
    for (var j = 0; j < list.length; j += 1) if (list[j].id === 'tactical') return 'tactical';
    return list[0] ? list[0].id : '';
  }

  function showOnlineModal(errText) {
    if (O.active) return;
    var saved = loadRecord();
    var list = onlineScenarios();
    var defId = defaultScenarioId();
    var options = list.map(function (sc) {
      return '<option value="' + UI.attr(sc.id) + '"' + (sc.id === defId ? ' selected' : '') + '>' + UI.esc(sc.name || sc.id) + '</option>';
    }).join('');
    var savedHtml = '';
    if (saved) {
      savedHtml = '<div class="ol-resume">' +
        '<div class="ol-resume-txt"><span>上次的房间</span><b>' + UI.esc(saved.code) + '</b><span>· 你执' + UI.esc(sideName(saved.side)) + '</span></div>' +
        '<div class="ol-resume-btns"><button type="button" class="btn btn-primary" data-online-resume>继续上次对战</button>' +
        '<button type="button" class="btn btn-ghost" data-online-forget>放弃这个房间</button></div>' +
      '</div>';
    }
    var html = '<div class="online-panel">' +
      '<div class="ol-head">' +
        '<div class="ol-title">' + UI.icon('users') + '<b>线上对战</b><span>房间码 1v1</span></div>' +
        '<button type="button" class="icon-btn m-close" data-modal-close title="关闭">' + UI.icon('x') + '</button>' +
      '</div>' +
      '<p class="ol-note">和一位朋友各执一方：一方建房拿 6 位房间码发给对方，对方输入房间码加入。对局进度存在云端，关掉页面、隔天回来都能接着打；建议两个人各用一台设备（同一浏览器清缓存后会丢口令，续不上旧房间）。</p>' +
      savedHtml +
      '<div class="ol-sec">' +
        '<div class="ol-sec-t">创建房间</div>' +
        '<div class="ol-row">' +
          '<label class="ol-field"><span>想定</span><select class="input" data-online-scenario>' + options + '</select></label>' +
          '<div class="ol-field"><span>你执</span><div class="ol-sides">' +
            '<label><input type="radio" name="ol-side" value="concord" checked><span>黑棱帝国</span></label>' +
            '<label><input type="radio" name="ol-side" value="apex"><span>高萌联合体</span></label>' +
          '</div></div>' +
        '</div>' +
        '<button type="button" class="btn btn-primary ol-btn" data-online-create>' + UI.icon('link') + '创建房间</button>' +
      '</div>' +
      '<div class="ol-sec">' +
        '<div class="ol-sec-t">加入房间</div>' +
        '<div class="ol-join-row">' +
          '<input class="input ol-code-input" data-online-code maxlength="6" placeholder="输入 6 位房间码" autocapitalize="characters" autocomplete="off" spellcheck="false">' +
          '<button type="button" class="btn btn-primary ol-btn" data-online-join>加入</button>' +
        '</div>' +
      '</div>' +
      '<div class="ol-err" data-online-err' + (errText ? '' : ' hidden') + '>' + UI.esc(errText || '') + '</div>' +
    '</div>';
    var overlay = UI.openModal({ id: 'online', size: 'md', panelClass: 'online-modal', html: html });
    var errEl = overlay.querySelector('[data-online-err]');
    function showErr(msg) { if (!errEl) return; errEl.textContent = msg || ''; errEl.hidden = !msg; }
    var createBtn = overlay.querySelector('[data-online-create]');
    var joinBtn = overlay.querySelector('[data-online-join]');
    var codeInput = overlay.querySelector('[data-online-code]');
    var scSel = overlay.querySelector('[data-online-scenario]');
    if (codeInput) {
      codeInput.addEventListener('input', function () {
        var v = String(codeInput.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (codeInput.value !== v) codeInput.value = v;
      });
      codeInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (joinBtn) joinBtn.click(); } });
    }
    if (createBtn) createBtn.addEventListener('click', function () {
      if (O.busy) return;
      var scenarioId = scSel ? scSel.value : '';
      var sideEl = overlay.querySelector('input[name="ol-side"]:checked');
      var side = sideEl ? sideEl.value : 'concord';
      O.busy = true; createBtn.disabled = true; showErr('');
      try { global.localStorage.setItem(SCN_KEY, scenarioId); } catch (e) { /* ignore */ }
      api('POST', '/rooms', { scenarioId: scenarioId, hostSide: side, contentVersion: contentVersion() }).then(function (res) {
        O.busy = false; createBtn.disabled = false;
        if (!res || !res.ok) { showErr((res && res.message) || '创建房间失败，请重试。'); return; }
        startAsHost(res);
      });
    });
    if (joinBtn) joinBtn.addEventListener('click', function () {
      if (O.busy) return;
      var code = String(codeInput ? codeInput.value : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) { showErr('房间码是 6 位字母数字，请再核对一下。'); return; }
      O.busy = true; joinBtn.disabled = true; showErr('');
      api('POST', '/rooms/' + encodeURIComponent(code) + '/join', { contentVersion: contentVersion() }).then(function (res) {
        O.busy = false; joinBtn.disabled = false;
        if (!res || !res.ok) { showErr((res && res.message) || '加入房间失败，请核对房间码。'); return; }
        startAsGuest(res);
      });
    });
    var resumeBtn = overlay.querySelector('[data-online-resume]');
    if (resumeBtn && saved) resumeBtn.addEventListener('click', function () { resumeRoom(saved); });
    var forgetBtn = overlay.querySelector('[data-online-forget]');
    if (forgetBtn && saved) forgetBtn.addEventListener('click', function () {
      UI.confirm({ title: '放弃这个房间？', message: '放弃后这个房间会被解散，对方也会被带走；未完成的对局不会保留。', confirmText: '放弃', cancelText: '再想想', danger: true }).then(function (yes) {
        if (yes) forgetRoom(saved);
      });
    });
  }

  function showWaitingModal(code, side) {
    var html = '<div class="online-panel ol-wait">' +
      '<div class="ol-head">' +
        '<div class="ol-title">' + UI.icon('users') + '<b>房间已创建</b><span>把房间码发给朋友</span></div>' +
        '<button type="button" class="icon-btn m-close" data-modal-close title="关闭">' + UI.icon('x') + '</button>' +
      '</div>' +
      '<div class="ol-code" data-online-copy-code title="点击复制房间码">' + UI.esc(code) + '</div>' +
      '<div class="ol-wait-row">' +
        '<button type="button" class="btn btn-primary" data-online-copy>' + UI.icon('copy') + '复制房间码</button>' +
        '<span class="ol-wait-hint">对方打开《星海推演》→「线上对战」→ 输入房间码加入</span>' +
      '</div>' +
      '<p class="ol-note">对方加入后本窗口会自动关闭。你执 <b class="c">' + UI.esc(sideName(side)) + '</b>，对方执 <b class="a">' + UI.esc(sideName(otherSide(side))) + '</b>。等待期间可以先看看战场，但暂时不能行动。</p>' +
      '<div class="ol-wait-foot"><button type="button" class="btn btn-ghost" data-online-enter>进入战场（等对方加入）</button></div>' +
    '</div>';
    var overlay = UI.openModal({ id: 'online', size: 'md', panelClass: 'online-modal', html: html });
    function copy() {
      copyText(code).then(function (ok) { if (ok) toast('房间码已复制：' + code, 'ok', { duration: 2200 }); else toast('复制失败，请手动记下房间码：' + code, 'warn'); });
    }
    var copyBtn = overlay.querySelector('[data-online-copy]');
    if (copyBtn) copyBtn.addEventListener('click', copy);
    var codeEl = overlay.querySelector('[data-online-copy-code]');
    if (codeEl) codeEl.addEventListener('click', copy);
    var enterBtn = overlay.querySelector('[data-online-enter]');
    if (enterBtn) enterBtn.addEventListener('click', function () { UI.closeModal('online'); });
  }

  function copyText(text) {
    try {
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        return global.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) { /* ignore */ }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      doc.body.appendChild(ta);
      ta.focus(); ta.select();
      var ok = doc.execCommand && doc.execCommand('copy');
      doc.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function updateHud() {
    if (!O.active) {
      var h0 = doc.getElementById('online-hud');
      if (h0) { h0.style.display = 'none'; h0.__html = ''; }
      doc.body.classList.remove('online-active');
      return;
    }
    var hud = doc.getElementById('online-hud');
    if (!hud) {
      hud = doc.createElement('div');
      hud.id = 'online-hud';
      doc.body.appendChild(hud);
      hud.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        if (t.closest('[data-online-resign]')) { requestResign(); return; }
        if (t.closest('[data-online-leave]')) { promptLeave(); return; }
        if (t.closest('.oh-room')) { copyText(O.code).then(function (ok) { if (ok) toast('房间码已复制：' + O.code, 'ok', { duration: 2000 }); }); return; }
      });
    }
    hud.style.display = '';
    doc.body.classList.add('online-active');
    var G = UI.state.game;
    var meta = O.meta || {};
    var ended = !!(meta.status === 'ended' || (G && G.winner));
    var waiting = meta.status === 'waiting';
    var status; var cls;
    if (O.lastError) { status = O.lastError; cls = 'is-err'; }
    else if (waiting) { status = '等待对方加入…'; cls = 'is-wait'; }
    else if (!G) { status = '正在进入对局…'; cls = 'is-wait'; }
    else if (ended) { status = '对局已结束'; cls = 'is-end'; }
    else if (G.activeSide === O.side) { status = '轮到你行动'; cls = 'is-me'; }
    else { status = '等待对方行动…'; cls = 'is-wait'; }
    var showResign = !waiting && !ended && !!G && !G.winner && meta.status === 'playing';
    var html = '<span class="oh-room" title="点击复制房间码">房间 ' + UI.esc(O.code) + '</span>' +
      '<span class="oh-side">你执' + UI.esc(sideName(O.side)) + '</span>' +
      '<span class="oh-status ' + cls + '">' + UI.esc(status) + '</span>' +
      (showResign ? '<button type="button" class="oh-btn" data-online-resign>认输</button>' : '') +
      '<button type="button" class="oh-btn" data-online-leave>离开</button>';
    if (hud.__html !== html) { hud.innerHTML = html; hud.__html = html; }
    var title = '星海推演 · 线上房间 ' + O.code + (G && !ended ? (G.activeSide === O.side ? ' · 轮到你' : ' · 等对方') : '');
    if (doc.title !== title) doc.title = title;
  }

  /* ============================== 挂钩 ============================== */
  function installHooks() {
    if (O.hooksInstalled) return;
    O.hooksInstalled = true;

    if (typeof UI.renderHome === 'function') {
      var origRenderHome = UI.renderHome;
      UI.renderHome = function () {
        var r = origRenderHome.apply(this, arguments);
        try { injectHomeButton(); } catch (e) { /* ignore */ }
        return r;
      };
    }

    if (typeof UI.humanModeLabel === 'function') {
      var origModeLabel = UI.humanModeLabel;
      UI.humanModeLabel = function (G) {
        if (O.active && G && G === UI.state.game) return '线上对战 · 房间 ' + O.code;
        return origModeLabel.apply(this, arguments);
      };
    }

    var origAction = UI.handleAction;
    UI.handleAction = function (action, el, e) {
      if (O.active) {
        if (action === 'home') { promptLeave(); return; }
        if (action === 'victory-rematch') { requestRematch(); return; }
        if (action === 'new-game' || action === 'victory-new') {
          toast('线上对战中请用「再来一局」；想开普通对局请先点「离开」。', 'warn', { duration: 2600 });
          return;
        }
        if (BLOCK_ACTIONS[action] && !canAct()) {
          toast(O.meta && O.meta.status === 'waiting' ? '等待对方加入后才能行动。' : '还没轮到你行动。', 'warn', { duration: 1600 });
          return;
        }
      }
      return origAction.apply(this, arguments);
    };

    if (typeof UI.handleHexClick === 'function') {
      var origHex = UI.handleHexClick;
      UI.handleHexClick = function () {
        if (O.active && UI.state.mode && !canAct()) {
          toast(O.meta && O.meta.status === 'waiting' ? '等待对方加入后才能行动。' : '还没轮到你行动。', 'warn', { duration: 1600 });
          return;
        }
        return origHex.apply(this, arguments);
      };
    }

    GATE_FUNCS.forEach(function (name) {
      var orig = UI[name];
      if (typeof orig !== 'function') return;
      UI[name] = function () {
        if (O.active && !canAct()) {
          toast(O.meta && O.meta.status === 'waiting' ? '等待对方加入后才能行动。' : '还没轮到你行动。', 'warn', { duration: 1600 });
          return false;
        }
        return orig.apply(this, arguments);
      };
    });

    var origAfter = UI.afterEngineCall;
    UI.afterEngineCall = function (res, opts) {
      var r = origAfter.apply(this, arguments);
      if (O.active && res && res.ok !== false) pushState();
      return r;
    };

    doc.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-online-open]') : null;
      if (t) { e.preventDefault(); showOnlineModal(); }
    });
    doc.addEventListener('visibilitychange', function () {
      if (O.active && !doc.hidden) pollNow();
    });
  }

  function init() {
    try {
      installHooks();
      injectHomeButton();
      updateHud();
    } catch (e) {
      console.error('线上对战初始化失败：', e);
    }
  }

  global.XHOnline = {
    state: O,
    open: showOnlineModal,
    poll: function () { return doPoll(); },
    resync: function () { return resync(); }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
  else setTimeout(init, 0);
})(typeof window !== 'undefined' ? window : globalThis);
