/* 星海推演 · 启动入口（最后加载）
 * 装载顺序：content.js → engine.js → ai.js → batch.js → ui-core.js → ui-game.js → ui-play.js → ui-editor.js → ui-batch.js → ui-help.js → ui.js */
(function (global) {
  'use strict';
  var UI = global.UI;
  var doc = global.document;

  UI.init = function () {
    if (UI._inited) return;
    UI._inited = true;
    try { UI.loadSettings(); } catch (e) { /* ignore */ }
    var hasContent = false;
    try { hasContent = UI.initContent(); } catch (e) { console.error('内容加载失败：', e); }
    UI.state.view = 'home';
    UI.state.game = null;
    try { UI.bindEvents(); } catch (e) { console.error('事件绑定失败：', e); }
    try { UI.renderAll(); } catch (e) { console.error('首屏渲染失败：', e); }
    if (hasContent) {
      try { UI.applyUrlHooks(); } catch (e) { console.warn('URL 测试参数处理失败：', e); }
    }
    if (global.console && console.info) {
      console.info('%c星海推演 v0.1', 'color:#5ee7ff;font-weight:bold', '· 内容 ' + (UI.contentVersion(UI.content) || '—') + ' · UI 已就绪');
    }
  };

  /** 测试 / 截图用的 URL 参数（不影响正常使用）：
   *  index.html?autostart=tutorial&side=concord&speed=999
   *  index.html?panel=editor&edtab=units&edid=concord_rifle
   *  index.html?panel=batch&batchrun=1
   *  index.html?panel=help / newgame
   *  autostart 支持 side=concord|apex|spectate|hotseat，tab=<arenaId>，select=ready，doctrine=<id>，seed=<n>
   */
  UI.applyUrlHooks = function () {
    var q;
    try { q = new URLSearchParams(global.location.search || ''); } catch (e) { return; }
    if (!q || !q.get) return;
    var panel = q.get('panel');
    var auto = q.get('autostart');
    if (auto) {
      var sideRaw = (q.get('side') || 'concord').toLowerCase();
      var mode = sideRaw === 'spectate' ? 'spectate' : sideRaw === 'hotseat' ? 'hotseat' : 'ai';
      var side = sideRaw === 'apex' ? 'apex' : 'concord';
      var sp = Number(q.get('speed'));
      if (sp === 1 || sp === 2 || sp === 4 || sp === 999) { UI.settings.speed = sp; }
      var docs = {
        concord: q.get('doctrine') || q.get('d1') || 'balanced',
        apex: q.get('doctrine2') || q.get('d2') || q.get('doctrine') || 'balanced'
      };
      UI.startNewGame({ scenarioId: auto, mode: mode, side: side, doctrines: docs, seed: q.get('seed') || '' });
      var sel = q.get('select');
      var autoParam = q.get('auto');
      var tabParam = q.get('tab');
      var afterSelect = function () {
        var G = UI.state.game;
        if (!G || G.winner) return;
        if (autoParam) {
          var d = UI.state.derived || UI.computeDerived();
          if (autoParam === 'attack') {
            if (d.sel && d.actionable) {
              for (var wi = 0; wi < d.weapons.length; wi++) {
                if (d.weapons[wi].legal) { UI.startAttack(wi); break; }
              }
            }
          } else if (autoParam.indexOf('ability:') === 0) {
            UI.startAbility(autoParam.slice('ability:'.length));
          } else if (autoParam === 'reinforce') {
            ['concord', 'apex'].forEach(function (s) {
              var can = d.canReinforce && d.canReinforce[s];
              if (can && can.ok && can.templates && can.templates.length && !UI.state.mode) {
                UI.startReinforce(s, can.templates[0].index);
              }
            });
          }
        }
        if (tabParam && UI.state.game && UI.state.game.arenas[tabParam] && UI.state.tab !== tabParam) {
          UI.switchArena(tabParam);
          if (UI.state.tab !== tabParam && UI.state.game && UI.state.game.arenas[tabParam]) {
            UI.state.tab = tabParam; UI.state.selectedUid = null; UI.state.mode = null;
            UI.state.derived = UI.computeDerived(); UI.renderGame();
          }
        }
      };
      var pickReady = function (G, wantTargets) {
        var ready = [];
        try { ready = global.WG.getReadyUnits(G, G.activeSide) || []; } catch (e) { ready = []; }
        if (!ready.length) {
          var cur = G.arenas[G.phase];
          ready = cur ? cur.units.filter(function (u) { return u.side === G.activeSide; }) : [];
        }
        if (wantTargets) {
          for (var i = 0; i < ready.length; i++) {
            var u = ready[i];
            for (var wi = 0; wi < (u.weapons || []).length; wi++) {
              try { if ((global.WG.getAttackTargets(G, u.uid, wi) || []).length) return u; } catch (e) { /* ignore */ }
            }
          }
        }
        return ready[0] || null;
      };
      if (sel && UI.state.game && !UI.state.game.winner) {
        if (sel === 'ready' || sel === 'first' || sel === 'targets') {
          var trySelect = function (attempt) {
            var G = UI.state.game;
            if (!G || G.winner || UI.anyModalOpen()) return;
            if ((G.humanSides || []).indexOf(G.activeSide) < 0) {
              if (attempt < 160) setTimeout(function () { trySelect(attempt + 1); }, 80);
              return;
            }
            var chosen = pickReady(G, sel === 'targets');
            if (chosen) UI.selectUnit(chosen.uid);
            afterSelect();
          };
          setTimeout(function () { trySelect(0); }, 30);
        } else {
          UI.selectUnit(sel);
          afterSelect();
        }
      } else {
        afterSelect();
      }
    }
    if (panel) {
      if (panel === 'newgame') UI.openNewGame(q.get('scenario') || undefined);
      else if (panel === 'editor' && UI.editor) UI.editor.open({ tab: q.get('edtab') || 'units', id: q.get('edid') || undefined });
      else if (panel === 'batch' && UI.batch) UI.batch.open({ scenarioId: q.get('scenario') || undefined, run: q.get('batchrun') === '1', tableOpen: q.get('batchtable') === '1' });
      else if (panel === 'help' && UI.help) UI.help.open();
    }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', UI.init);
  else UI.init();

})(typeof window !== 'undefined' ? window : globalThis);
