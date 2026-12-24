/* app.js — 联合体信息公示网（哈希路由，静态托管 / Tiana 平台通用） */
const ASSETS = new URL('.', import.meta.url);
const app = document.getElementById('app');

let DATA = null;
let routeCleanup = null;

/* ---------------- 样式兜底（Tiana 平台外壳不会替我们加载 CSS） ---------------- */
function ensureStyles() {
  const links = [
    ['style.css', 'data-site-style'],
    ['theme.css', 'data-theme-style'],
  ].filter(([, attr]) => !document.querySelector(`link[${attr}]`));
  if (!links.length) return Promise.resolve();
  return Promise.all(links.map(([file, attr]) => new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(file, ASSETS).href;
    link.setAttribute(attr, '1');
    link.onload = resolve;
    link.onerror = resolve;
    document.head.append(link);
  })));
}

/* ---------------- 工具 ---------------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (d ? String(d).replace(/-/g, '.') : '—');
const fmtWords = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

function statusTag(status) {
  const s = String(status || '初版');
  const cls = s.includes('修订') ? 'tag-warn' : s.includes('不可再生') ? 'tag-alert' : 'tag-plain';
  return `<span class="tag ${cls}">${esc(s)}</span>`;
}

function sampleTag(item) {
  return item.sample ? '<span class="tag tag-muted">示例</span>' : '';
}

function docket(rows) {
  return `<dl class="docket">${rows.filter((r) => r && r[1] !== undefined && r[1] !== '').map(([k, v]) => `
    <div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

/* ---------------- 评论：公示意见与质询 ---------------- */
function queryShell(container, ref) {
  const wrap = document.createElement('section');
  wrap.className = 'query';
  wrap.innerHTML = `
    <div class="query-head">
      <h2>公示意见与质询</h2>
      <span class="query-code">QUERY / COMMENT</span>
    </div>
    <p class="query-hint">非正式留言亦可，运营者会假装没看见但一定会看。</p>
    <div class="query-body"></div>
    <p class="query-foot">提交内容不等同于正式申请。涉及条目内容的异议，请注明公示编号${ref ? `（本条：${esc(ref)}）` : ''}。</p>
  `;
  container.append(wrap);
  return wrap.querySelector('.query-body');
}

function mountQuery(container, ref) {
  const cfg = DATA.site.comments || {};
  if (cfg.mode === 'custom') return mountCustomComments(container, ref);
  const g = DATA.site.giscus || {};
  const body = queryShell(container, ref);

  if (!g.enabled || !g.repo || !g.repoId || !g.categoryId) {
    body.innerHTML = '<p class="query-offline">线上质询通道尚未开放。来信请寄信息公示局值班室（地址暂不公开）。</p>';
    return;
  }

  const s = document.createElement('script');
  s.src = 'https://giscus.app/client.js';
  s.async = true;
  s.crossOrigin = 'anonymous';
  const attrs = {
    'data-repo': g.repo,
    'data-repo-id': g.repoId,
    'data-category': g.category || 'General',
    'data-category-id': g.categoryId,
    'data-mapping': 'pathname',
    'data-strict': '0',
    'data-reactions-enabled': g.reactionsEnabled || '1',
    'data-emit-metadata': '0',
    'data-input-position': g.inputPosition || 'bottom',
    'data-theme': 'dark',
    'data-lang': 'zh-CN',
    'data-loading': 'lazy',
  };
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  body.append(s);
}

/* ---------- 自建账号评论 ---------- */
const CC_TOKEN_KEY = 'ul-comment-token';
const ccToken = () => { try { return localStorage.getItem(CC_TOKEN_KEY) || ''; } catch { return ''; } };
const ccSetToken = (t) => { try { t ? localStorage.setItem(CC_TOKEN_KEY, t) : localStorage.removeItem(CC_TOKEN_KEY); } catch {} };

async function ccApi(path, options = {}) {
  const base = String(DATA.site.comments?.apiBase || '').replace(/\/+$/, '');
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['content-type']) headers['content-type'] = 'application/json';
  const token = ccToken();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, { ...options, headers });
  return res.json();
}

const ccTime = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function mountCustomComments(container, ref) {
  const body = queryShell(container, ref);
  body.classList.add('cc');
  body.innerHTML = `
    <div class="cc-bar">
      <span class="cc-who"><span class="mono">身份</span> <b id="cc-who">未登记</b></span>
      <span class="cc-actions" id="cc-actions"></span>
    </div>
    <div class="cc-list" id="cc-list"><p class="cc-empty">正在读取…</p></div>
    <div class="cc-panel" id="cc-panel"></div>
  `;

  const q = (sel) => body.querySelector(sel);
  let user = null;
  const page = () => location.hash || '/';

  function setWho() {
    q('#cc-who').textContent = user ? `「${user.nickname}」` : '未登记';
    q('#cc-actions').innerHTML = user
      ? `<button type="button" class="cc-link" data-act="logout">退出</button>`
      : '';
  }

  function authForm() {
    q('#cc-panel').innerHTML = `
      <div class="cc-tabs">
        <button type="button" class="cc-tab on" data-mode="login">登录</button>
        <button type="button" class="cc-tab" data-mode="register">登记</button>
      </div>
      <form class="cc-form" id="cc-auth-form">
        <label class="cc-field"><span>名字（您告知合成人的名字）</span><input type="text" id="cc-name" autocomplete="off"></label>
        <label class="cc-field" id="cc-nick-field" hidden><span>昵称（您在网站上显示的昵称）</span><input type="text" id="cc-nick" maxlength="16" autocomplete="off"></label>
        <label class="cc-field"><span>密码</span><input type="password" id="cc-pass" autocomplete="current-password"></label>
        <div class="cc-form-foot">
          <span class="cc-msg" id="cc-msg"></span>
          <button type="submit" id="cc-submit">登录</button>
        </div>
        <p class="cc-notice">${esc(DATA.site.comments?.notice || '')}</p>
      </form>
    `;
    let mode = 'login';
    const msg = q('#cc-msg');
    const submit = q('#cc-submit');
    const nickField = q('#cc-nick-field');
    body.querySelectorAll('.cc-tab').forEach((tab) => tab.addEventListener('click', () => {
      mode = tab.dataset.mode;
      body.querySelectorAll('.cc-tab').forEach((t) => t.classList.toggle('on', t === tab));
      nickField.hidden = mode !== 'register';
      submit.textContent = mode === 'register' ? '登记' : '登录';
      msg.textContent = '';
    }));
    q('#cc-auth-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      msg.textContent = '处理中…';
      submit.disabled = true;
      try {
        const payload = { name: q('#cc-name').value, password: q('#cc-pass').value };
        if (mode === 'register') payload.nickname = q('#cc-nick').value;
        const res = await ccApi(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
          method: 'POST', body: JSON.stringify(payload),
        });
        if (res.ok) {
          user = res.user;
          ccSetToken(res.token);
          setWho();
          commentForm();
          await loadComments();
          return;
        }
        if (res.kind === 'member') {
          msg.textContent = '';
          playFengloyi(res.display || res.name || q('#cc-name').value);
          return;
        }
        if (res.kind === 'commander') {
          msg.textContent = '';
          playFengloyi('指挥官', 'commander', res.severity || 'normal', res.attempt || 0);
          return;
        }
        if (res.kind === 'blocked') {
          msg.textContent = '';
          playBlocked(res.secondsLeft || 180);
          return;
        }
        if (res.kind === 'self') {
          msg.textContent = '';
          playFengloyiSelf();
          return;
        }
        msg.textContent = res.message || '操作失败。';
      } catch (error) {
        msg.textContent = '质询通道连接不上。';
      } finally {
        submit.disabled = false;
      }
    });
  }

  function commentForm() {
    q('#cc-panel').innerHTML = `
      <form class="cc-form" id="cc-comment-form">
        <textarea id="cc-text" maxlength="2000" placeholder="写下你的意见（提交后以昵称显示）"></textarea>
        <div class="cc-form-foot">
          <span class="cc-msg" id="cc-msg"></span>
          <button type="submit" id="cc-submit">提交意见</button>
        </div>
      </form>
    `;
    const msg = q('#cc-msg');
    q('#cc-comment-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = q('#cc-text').value.trim();
      if (!text) return;
      q('#cc-submit').disabled = true;
      msg.textContent = '提交中…';
      try {
        const res = await ccApi('/api/comments', { method: 'POST', body: JSON.stringify({ page: page(), body: text }) });
        if (res.ok) {
          q('#cc-text').value = '';
          msg.textContent = '';
          await loadComments();
        } else {
          msg.textContent = res.message || '提交失败。';
        }
      } catch {
        msg.textContent = '质询通道连接不上。';
      } finally {
        q('#cc-submit').disabled = false;
      }
    });
  }

  async function loadComments() {
    const list = q('#cc-list');
    try {
      const res = await ccApi(`/api/comments?page=${encodeURIComponent(page())}`);
      const comments = res.comments || [];
      if (!comments.length) { list.innerHTML = '<p class="cc-empty">还没有意见。登记后可以留下第一条。</p>'; return; }
      list.innerHTML = comments.map((c) => `
        <article class="cc-item">
          <div class="cc-item-head">
            <b>${esc(c.nickname)}</b>
            <span class="mono">${ccTime(c.created_at)}</span>
          </div>
          <p class="cc-item-body">${esc(c.body)}</p>
          ${user && user.nickname === c.nickname ? `<button type="button" class="cc-link" data-del="${c.id}">删除</button>` : ''}
        </article>`).join('');
      list.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', async () => {
        if (!confirm('删除这条意见？')) return;
        await ccApi(`/api/comments/${btn.dataset.del}`, { method: 'DELETE' });
        await loadComments();
      }));
    } catch {
      list.innerHTML = '<p class="cc-empty">质询通道连接不上。</p>';
    }
  }

  body.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'logout') {
      await ccApi('/api/auth/logout', { method: 'POST' }).catch(() => {});
      ccSetToken('');
      user = null;
      setWho();
      authForm();
    }
  });

  (async () => {
    if (ccToken()) {
      const me = await ccApi('/api/auth/me').catch(() => ({ ok: false }));
      if (me.ok) user = me.user;
      else ccSetToken('');
    }
    setWho();
    user ? commentForm() : authForm();
    await loadComments();
  })();
}

/* ---------- 冯洛依：冒充联合体成员时的核验动画 ---------- */
function playFengloyi(display, variant = 'member', severity = 'normal', attempt = 0) {
  const isCommander = variant === 'commander';
  const isHeavy = isCommander && severity === 'heavy';
  document.getElementById('fl-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'fl-overlay';
  overlay.className = `fl-overlay${isCommander ? ' fl-commander' : ''}${isHeavy ? ' fl-heavy' : ''}`;
  overlay.innerHTML = `
    <div class="fl-scanlines" aria-hidden="true"></div>
    <div class="fl-stage">
      <div class="fl-eyewrap">
        <div class="fl-eye">
          <span class="fl-ring"></span><span class="fl-ring r2"></span><span class="fl-ring r3"></span>
          <span class="fl-iris"></span><span class="fl-pupil"></span>
          <span class="fl-beam"></span>
        </div>
      </div>
      <p class="fl-brand mono">冯洛依 · FENG LUOYI</p>
      <p class="fl-sub mono">${isCommander ? '联合体监察系统 · 高阶身份核验' : '联合体监察系统 · 灵能特征核验'}</p>
      ${isCommander ? `<p class="fl-warn mono">权限等级 S · 最高级${attempt ? ` · 第 ${attempt} 次` : ''}</p>` : ''}
      <p class="fl-log mono" id="fl-log"> </p>
      <div class="fl-result" id="fl-result" hidden>
        <div class="fl-quote" id="fl-lines"></div>
        <p class="fl-sign mono" id="fl-sign" hidden>${isCommander ? '高阶身份核验失败 · 已记录' : '核验记录已登记'} · ${new Date().getFullYear()}.${String(new Date().getMonth() + 1).padStart(2, '0')}.${String(new Date().getDate()).padStart(2, '0')} · 编号 ${Math.random().toString(16).slice(2, 6).toUpperCase()}</p>
        <button type="button" class="fl-close" id="fl-close" hidden>${isCommander ? '我这就走' : '离开核验界面'}</button>
      </div>
    </div>
  `;
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';

  const log = overlay.querySelector('#fl-log');
  const scanLines = isCommander
    ? ['检测到高阶身份输入', '调取成员档案……', '权限等级：S', '灵能特征比对中……', '比对结果：不符']
    : ['检测到成员身份输入', '调取灵能特征……', '特征比对中……', '比对结果：不符'];
  let index = 0;
  log.textContent = scanLines[0];

  // 台词池：优先用控制台里配好的（content/effects.json），没有就用内置默认
  const fx = DATA.site.effects || {};
  const fxMember = Array.isArray(fx.member) && fx.member.length ? fx.member : [
    '你不是 {name}，以为没授权摄像头或者设备上根本没有我就看不出来吗？',
    '你不是 {name}。别试了。',
    '灵能特征对不上。下一个。',
    '这个名字有人了。换一个。',
    '编号是真的，人不是。',
    '在册成员的身份由灵能特征核定，编号只是它对外的一种写法。',
    '记录一下：有人拿「{name}」的名字来登记。',
    '灵能，很奇妙吧？',
  ];
  const memberOneLiners = fxMember.map((line) => String(line).replaceAll('{name}', display));

  const fxCommander = fx.commander || {};
  const commanderOpener = fxCommander.opener || '你不是指挥官。';
  const commanderNormal = (Array.isArray(fxCommander.normal) && fxCommander.normal.length) ? fxCommander.normal : [
    '继续吧，如果你做好了承担后果的准备？',
    '联合体的杀戮小队是不死不休的。',
    '胆子太大就去玩极限运动啊——至少那边出事了还能叫停。',
    '这个位置不是空着，是有人坐着。',
    '你用的这个名字，护着几十个星系的人。你打算拿它做什么？',
    '身份核验失败不稀奇。稀奇的是有人觉得这个位置空着。',
    '这次记录在案。',
  ];
  const commanderHeavy = (Array.isArray(fxCommander.heavy) && fxCommander.heavy.length) ? fxCommander.heavy : [
    '再试一次，我就当你是在挑衅了。',
    '联合体的杀戮小队是不死不休的——这句话不是修辞。',
    '你以为你在开玩笑。我们这边有专门处理玩笑的部门。',
    '名字借出去是要还的。有些名字，借了还不起。',
    '我念给你听：你的这次尝试，已经进了档案。',
    '别让我把你的设备从名单上划掉。',
    '这次我按住了。下次不一定按得住。',
  ];
  const shuffle = (list) => {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const pickLines = (pool, n) => shuffle(pool).slice(0, Math.min(n, pool.length));

  let remarks;
  if (isCommander) {
    const pool = isHeavy ? commanderHeavy : commanderNormal;
    remarks = [commanderOpener, pickLines(pool, 1)[0]];
  } else {
    // 普通成员：只随机出一句
    remarks = [memberOneLiners[Math.floor(Math.random() * memberOneLiners.length)]];
  }

  const linesBox = overlay.querySelector('#fl-lines');
  const sign = overlay.querySelector('#fl-sign');
  const closeBtn = overlay.querySelector('#fl-close');
  let lineTimer = null;
  let lineIndex = 0;
  let finished = false;

  const addLine = (text) => {
    const p = document.createElement('p');
    p.className = 'fl-line';
    p.textContent = text;
    linesBox.append(p);
  };

  const finishAll = () => {
    if (finished) return;
    finished = true;
    if (lineTimer) clearTimeout(lineTimer);
    while (lineIndex < remarks.length) {
      addLine(remarks[lineIndex]);
      lineIndex += 1;
    }
    sign.hidden = false;
    closeBtn.hidden = false;
  };

  const reveal = () => {
    overlay.classList.add('done');
    overlay.querySelector('#fl-result').hidden = false;
    log.textContent = '';
    const tick = () => {
      if (lineIndex >= remarks.length) { finishAll(); return; }
      addLine(remarks[lineIndex]);
      lineIndex += 1;
      lineTimer = setTimeout(tick, isCommander ? 950 : 780);
    };
    tick();
  };

  const timer = setInterval(() => {
    index += 1;
    if (index < scanLines.length) log.textContent = scanLines[index];
    else {
      clearInterval(timer);
      reveal();
    }
  }, isCommander ? 1000 : 850);

  const close = () => {
    clearInterval(timer);
    if (lineTimer) clearTimeout(lineTimer);
    overlay.remove();
    document.body.style.overflow = '';
  };
  closeBtn.addEventListener('click', close);
  // 点画面任意处：跳过剩余台词，直接出结果
  overlay.addEventListener('click', (event) => {
    if (event.target === closeBtn) return;
    if (!overlay.querySelector('#fl-result').hidden) finishAll();
  });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/* ---------- 设备被临时中止访问 ---------- */
function playBlocked(secondsLeft) {
  document.getElementById('fl-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'fl-overlay';
  overlay.className = 'fl-overlay fl-blocked';
  overlay.innerHTML = `
    <div class="fl-scanlines" aria-hidden="true"></div>
    <div class="fl-stage">
      <p class="fl-brand mono">冯洛依 · FENG LUOYI</p>
      <p class="fl-sub mono">联合体监察系统 · 临时中止</p>
      <h1 class="fl-blocked-title">访问已中止</h1>
      <p class="fl-quote">该设备在 3 分钟内无法访问本网站。<br>原因：多次尝试冒用高阶成员身份。</p>
      <div class="fl-count mono" id="fl-count">—</div>
      <p class="fl-sign mono">剩余时间 · 自动恢复</p>
    </div>
  `;
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  let left = Number(secondsLeft) || 180;
  const el = overlay.querySelector('#fl-count');
  const tick = () => {
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    left -= 1;
    if (left < 0) {
      overlay.remove();
      document.body.style.overflow = '';
      location.reload();
    }
  };
  tick();
  setInterval(tick, 1000);
}

/* ---------- 冯洛依本人：跳过电子眼，直接一句 ---------- */
function playFengloyiSelf() {
  const selfLine = DATA.site.effects?.self || '你拿我的名字注册是不是多少有点不尊重我了？';
  document.getElementById('fl-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'fl-overlay';
  overlay.className = 'fl-overlay fl-self';
  overlay.innerHTML = `
    <div class="fl-scanlines" aria-hidden="true"></div>
    <div class="fl-stage">
      <p class="fl-brand mono">冯洛依 · FENG LUOYI</p>
      <p class="fl-sub mono">本网站管理 AI · 身份冲突提示</p>
      <div class="fl-result">
        <p class="fl-quote">${esc(selfLine)}</p>
        <p class="fl-sign mono">本次请求已记录 · ${new Date().getFullYear()}.${String(new Date().getMonth() + 1).padStart(2, '0')}.${String(new Date().getDate()).padStart(2, '0')} · 未执行电子眼核验</p>
        <button type="button" class="fl-close">知道了</button>
      </div>
    </div>
  `;
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  const close = () => {
    overlay.remove();
    document.body.style.overflow = '';
  };
  overlay.querySelector('.fl-close').addEventListener('click', close);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/* ---------------- 骨架 ---------------- */
function renderShell() {
  const site = DATA.site;
  app.innerHTML = `
    <header class="site-head">
      <div class="head-strip">
        <span class="mono">${esc(site.siteNo)}</span>
        <span class="mono">${esc(site.edition)}</span>
        <span class="mono strip-eff">生效 ${esc(site.effective)}</span>
        <span class="strip-right mono">
          <span class="strip-sync"><span class="sync-label">当前时间</span> <b id="live-clock" class="live-clock">—</b></span>
          <span class="strip-sep">/</span>
          <span class="strip-class">对外公开 · 非密</span>
        </span>
      </div>
      <div class="head-main">
        <a class="brand" href="#/">
          <span class="brand-mark">联</span>
          <span class="brand-text">
            <span class="brand-title">${esc(site.title)}</span>
            <span class="brand-sub">${esc(site.subtitle)}</span>
          </span>
        </a>
        <nav class="nav">
          <a data-nav="home" href="#/"><span>首页</span><em>INDEX</em></a>
          <a data-nav="archives" href="#/archives"><span>公开档案</span><em>ARCHIVE</em></a>
          <a data-nav="lore" href="#/lore"><span>${esc(loreLabel())}</span><em>DOSSIER</em></a>
          <a data-nav="wargame" href="./wargame/"><span>星海推演</span><em>SIMULATION</em></a>
          <a data-nav="about" href="#/about"><span>公示说明</span><em>NOTICE</em></a>
        </nav>
      </div>
    </header>
    <main id="view" class="view"></main>
    <footer class="site-foot">
      <p>${esc(site.footer)}</p>
      <p class="mono foot-meta">${esc(site.siteNo)} / ${esc(site.edition)} / 时钟同步自终端本地时间 / 本页为公开镜像</p>
      <p class="foot-install-wrap"><button type="button" class="foot-install" id="install-app">＋ 安装到桌面 / 主屏幕</button></p>
    </footer>
  `;
  startClock();
  mountInstallButton();
}

/* 安装到桌面 / 手机主屏幕（PWA） */
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function mountInstallButton() {
  const btn = document.getElementById('install-app');
  if (!btn) return;
  if (isStandaloneApp()) {
    btn.textContent = '已在安装模式中运行';
    btn.disabled = true;
    return;
  }
  btn.addEventListener('click', () => {
    showInstallHelp();
  });
}

function installPlatformHint() {
  const ua = navigator.userAgent || '';
  const inApp = /MicroMessenger|QQ\/|Weibo|AlipayClient|DingTalk|Feishu|Lark/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua);
  const android = /Android/i.test(ua);
  if (inApp) {
    return {
      title: '请先用浏览器打开',
      lines: [
        '你现在用的是微信 / QQ 等内置浏览器，它不支持“安装到主屏幕”。',
        '点右上角的「···」→「在浏览器打开」（或“复制链接”后粘贴到 Chrome / Edge / Safari）。',
        '在系统浏览器里再回到本页，点这个按钮就会有安装提示。',
      ],
    };
  }
  if (ios) {
    return {
      title: 'iPhone / iPad 安装方法',
      lines: [
        '1. 用 Safari（不是微信）打开本页；',
        '2. 点屏幕底部的「分享」按钮（方框带向上箭头）；',
        '3. 在菜单里选「添加到主屏幕」，再点「添加」。',
      ],
    };
  }
  if (android) {
    return {
      title: '安卓安装方法',
      lines: [
        '1. 用 Chrome / Edge 打开本页（不要用微信内置浏览器）；',
        '2. 点右上角「⋮」菜单；',
        '3. 选「安装应用」或「添加到主屏幕」。',
        '如果菜单里没有这一项，说明浏览器版本太旧，换 Chrome 再试。',
      ],
    };
  }
  return {
    title: '电脑安装方法',
    lines: [
      '1. 用 Edge 或 Chrome 打开本页；',
      '2. 看地址栏右边有没有「安装」小图标（一个显示器+箭头），有就点它；',
      '3. 没有的话，点右上角「···」→「应用」→「安装此站点为应用」。',
      '装好后桌面会出现「联」字图标，双击即可打开，不带地址栏。',
    ],
  };
}

function showInstallHelp() {
  document.getElementById('install-help')?.remove();
  const hint = installPlatformHint();
  const canPrompt = Boolean(deferredInstallPrompt);
  const overlay = document.createElement('div');
  overlay.id = 'install-help';
  overlay.className = 'fl-overlay install-help';
  overlay.innerHTML = `
    <div class="ih-box">
      <p class="fl-brand mono">联合体信息公示网 · 安装</p>
      <h1 class="ih-title">${esc(hint.title)}</h1>
      ${hint.lines.map((line) => `<p class="ih-line">${esc(line)}</p>`).join('')}
      ${canPrompt ? '<p class="ih-line ih-tip">这个浏览器支持一键安装，可以直接点下面的按钮。</p>' : ''}
      <div class="ih-actions">
        ${canPrompt ? '<button type="button" class="ed-btn primary" id="ih-install">立即安装</button>' : ''}
        <button type="button" class="fl-close" id="ih-close">知道了</button>
      </div>
    </div>
  `;
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  const close = () => { overlay.remove(); document.body.style.overflow = ''; };
  overlay.querySelector('#ih-close').addEventListener('click', close);
  const installBtn = overlay.querySelector('#ih-install');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try { promptEvent.prompt(); await promptEvent.userChoice; } catch {}
      close();
    });
  }
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
}

/* 顶部时钟：与终端本地时间实时同步 */
let clockTimer = null;
function startClock() {
  const el = document.getElementById('live-clock');
  if (!el) return;
  if (clockTimer) clearInterval(clockTimer);
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const d = new Date();
    el.textContent = `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  tick();
  clockTimer = setInterval(tick, 1000);
}

function markNav(key) {
  document.querySelectorAll('.nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === key);
  });
}

function setTitle(parts) {
  const site = DATA.site;
  const head = parts.filter(Boolean).join(' · ');
  document.title = head ? `${head} — ${site.title}` : `${site.title} · ${site.subtitle}`;
}

/* 百科档案的名称，跟着「分类管理」里的栏目名走 */
function loreLabel() {
  return DATA?.categories?.find((c) => c.slug === 'lore')?.title || '百科档案';
}

/* ---------------- 片段 ---------------- */
const COL_CLASS = { 日期: 'cell-date', 篇幅: 'cell-num', 类别: 'cell-cat', 序号: 'cell-no', 编号: 'cell-no' };

function table(head, rows) {
  return `
    <div class="table-wrap">
      <table class="record-table">
        <thead><tr>${head.map((h) => `<th${COL_CLASS[h] ? ` class="${COL_CLASS[h]}"` : ''}>${h}</th>`).join('')}</tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;
}

function archiveRows(list) {
  return list.map((a) => `
    <tr>
      <td class="cell-no mono">${esc(a.no)}</td>
      <td class="cell-title"><a href="#/archives/${esc(a.slug)}">${esc(a.title)}</a>${a.sample ? ' <span class="tag tag-muted">示例</span>' : ''}</td>
      <td class="cell-cat">${esc(a.categoryTitle)}</td>
      <td class="cell-date mono">${esc(a.date)}</td>
      <td class="cell-status">${statusTag(a.status)}</td>
      <td class="cell-num mono">${fmtWords(a.words)}</td>
    </tr>`);
}

function loreRows(list) {
  return list.map((e) => `
    <tr>
      <td class="cell-no mono">${esc(e.no || '—')}</td>
      <td class="cell-title"><a href="#/lore/${esc(e.category)}/${esc(e.slug)}">${esc(e.title)}</a>${e.sample ? ' <span class="tag tag-muted">示例</span>' : ''}</td>
      <td class="cell-date mono">${esc(e.date)}</td>
      <td class="cell-status">${statusTag(e.status)}</td>
      <td class="cell-num mono">${fmtWords(e.words)}</td>
    </tr>`);
}

function sectionHead(code, title, extra = '') {
  return `
    <div class="section-head">
      <span class="section-code mono">${esc(code)}</span>
      <h2>${esc(title)}</h2>
      <span class="section-extra">${extra}</span>
    </div>`;
}

function signLine() {
  const s = DATA.site || {};
  return `
    <p class="doc-sign">
      <span class="mono">信息公示局</span>
      <span class="mono">值班室</span>
      <span class="mono">归档 ${esc(s.effective || '')}</span>
    </p>`;
}

/* ---------------- 首页 ---------------- */
function viewHome() {
  markNav('home');
  setTitle([]);
  const site = DATA.site;
  const recent = [
    ...DATA.archives.map((a) => ({ ...a, kind: '公开档案', href: `#/archives/${a.slug}` })),
    ...DATA.lore.flatMap((c) => c.entries.map((e) => ({ ...e, kind: loreLabel(), href: `#/lore/${c.slug}/${e.slug}` }))),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const catBlocks = DATA.categories.map((cat, i) => {
    let rows = [];
    let link = '#/archives';
    if (cat.slug === 'lore') {
      const entries = DATA.lore.flatMap((c) => c.entries).sort((a, b) => String(b.date).localeCompare(String(a.date)));
      rows = entries.slice(0, 4).map((e) => `
        <tr>
          <td class="cell-no mono">${esc(e.no || '—')}</td>
          <td class="cell-title"><a href="#/lore/${esc(e.category)}/${esc(e.slug)}">${esc(e.title)}</a></td>
          <td class="cell-date mono">${esc(e.date)}</td>
          <td class="cell-status">${statusTag(e.status)}</td>
        </tr>`);
      link = '#/lore';
    } else {
      const list = DATA.archives.filter((a) => a.category === cat.slug).slice(0, 4);
      rows = list.map((a) => `
        <tr>
          <td class="cell-no mono">${esc(a.no)}</td>
          <td class="cell-title"><a href="#/archives/${esc(a.slug)}">${esc(a.title)}</a></td>
          <td class="cell-date mono">${esc(a.date)}</td>
          <td class="cell-status">${statusTag(a.status)}</td>
        </tr>`);
    }
    return `
      <section class="cat-block">
        ${sectionHead(cat.code, cat.title, `<span class="mono">${String(i + 1).padStart(2, '0')}</span>`)}
        <p class="cat-desc">${esc(cat.desc)}</p>
        ${rows.length
          ? table(['编号', '条目', '日期', '状态'], rows)
          : '<p class="empty-line">暂无公示条目。</p>'}
        <a class="more" href="${link}">该类全部条目 →</a>
      </section>`;
  }).join('');

  document.getElementById('view').innerHTML = `
    <section class="billboard">
      <div class="billboard-strip mono">
        <span>${esc(site.siteNo)}</span><span>${esc(site.effective)}</span><span>${esc(site.edition)}</span>
      </div>
      <h1>${esc(site.title)}</h1>
      <p class="billboard-sub">${esc(site.subtitle)}</p>
      <p class="billboard-notice">${esc(site.notice)}</p>
      <dl class="stats mono">
        <div><dt>公开档案</dt><dd>${DATA.archives.length}</dd></div>
        <div><dt>百科条目</dt><dd>${DATA.lore.reduce((n, c) => n + c.entries.length, 0)}</dd></div>
        <div><dt>公示类别</dt><dd>${DATA.categories.length}</dd></div>
        <div><dt>修订版次</dt><dd>${esc(site.edition.replace(/[^0-9A-Z-]/g, ''))}</dd></div>
      </dl>
    </section>

    <div class="layout">
      <div class="main-col">
        <div class="page-headline">
          ${sectionHead('INDEX', '公示类别', '<span class="mono">按类别归档</span>')}
        </div>
        ${catBlocks}

        <section class="cat-block">
          ${sectionHead('RECENT', '近期公示', `<span class="mono">${recent.length} 条</span>`)}
          ${recent.length
            ? table(['编号', '条目', '类别', '日期', '状态'], recent.slice(0, 8).map((r) => `
              <tr>
                <td class="cell-no mono">${esc(r.no || '—')}</td>
                <td class="cell-title"><a href="${r.href}">${esc(r.title)}</a></td>
                <td class="cell-cat">${esc(r.kind)}</td>
                <td class="cell-date mono">${esc(r.date)}</td>
                <td class="cell-status">${statusTag(r.status)}</td>
              </tr>`))
            : '<p class="empty-line">暂无公示条目。</p>'}
        </section>
      </div>

      <aside class="side-col">
        <div class="side-box">
          <h3>修订说明</h3>
          <ul>
            <li>R-03：统一栏目标题与编号格式。</li>
            <li>R-02：调整首页排列顺序。原顺序没有错，只是不适合。</li>
            <li>R-01：初版。</li>
          </ul>
        </div>
        <div class="side-box">
          <h3>公示口径</h3>
          <p>无编号条目、未加盖公示印章的条目，不作为正式依据。</p>
          <p class="side-foot">口径解释权归公示处。异议请走质询通道。</p>
        </div>
        <div class="side-box">
          <h3>值班说明</h3>
          <p>值班表不公开。如回复延迟，原因通常不复杂，但也不便说明。</p>
        </div>
      </aside>
    </div>
  `;
}

/* ---------------- 公开档案 ---------------- */
function viewArchives(filterCat) {
  markNav('archives');
  setTitle(['公开档案']);
  const cats = DATA.categories.filter((c) => c.slug !== 'lore');
  const tabs = `
    <div class="filter-bar">
      <a class="filter ${!filterCat ? 'on' : ''}" href="#/archives">全部</a>
      ${cats.map((c) => `<a class="filter ${filterCat === c.slug ? 'on' : ''}" href="#/archives?cat=${c.slug}">${esc(c.title)}</a>`).join('')}
    </div>`;

  const blocks = cats
    .filter((c) => !filterCat || c.slug === filterCat)
    .map((cat) => {
      const list = DATA.archives.filter((a) => a.category === cat.slug);
      return `
        <section class="cat-block">
          ${sectionHead(cat.code, cat.title, `<span class="mono">${list.length} 条</span>`)}
          <p class="cat-desc">${esc(cat.desc)}</p>
          ${list.length ? table(['编号', '条目', '类别', '日期', '状态', '篇幅'], archiveRows(list)) : '<p class="empty-line">暂无公示条目。</p>'}
        </section>`;
    }).join('');

  document.getElementById('view').innerHTML = `
    <div class="page-headline">
      ${sectionHead('ARCHIVE', '公开档案', `<span class="mono">${DATA.archives.length} 条</span>`)}
      <p class="lead">以下条目按公示类别归档。编号一经赋予不再变更；修订不改变编号。</p>
      ${tabs}
    </div>
    ${blocks}
  `;
}

function viewArchive(slug) {
  const a = DATA.archives.find((x) => x.slug === slug);
  markNav('archives');
  if (!a) return viewMissing('条目不存在', '该条目未公开，或公示编号有误。');
  setTitle([a.title]);

  const view = document.getElementById('view');
  const multiple = a.records.length > 1;
  view.innerHTML = `
    <nav class="crumbs"><a href="#/archives">公开档案</a><span>/</span><a href="#/archives?cat=${esc(a.category)}">${esc(a.categoryTitle)}</a><span>/</span><span class="mono">${esc(a.no)}</span></nav>

    <header class="dossier-head">
      <div class="dossier-tagrow">
        <span class="tag tag-line">${esc(a.categoryTitle)}</span>
        ${statusTag(a.status)} ${sampleTag(a)}
        ${(a.tags || []).map((t) => `<span class="tag tag-muted">${esc(t)}</span>`).join('')}
      </div>
      <h1>${esc(a.title)}</h1>
      <p class="dossier-summary">${esc(a.summary)}</p>
      ${docket([
        ['公示编号', `<span class="mono">${esc(a.no)}</span>`],
        ['公示日期', `<span class="mono">${esc(a.date)}</span>`],
        ['记录节数', `<span class="mono">${a.records.length}</span>`],
        ['总篇幅', `<span class="mono">${fmtWords(a.words)} 字</span>`],
        ['修订状态', statusTag(a.status)],
      ])}
    </header>

    ${multiple ? `
      <section class="cat-block">
        ${sectionHead('RECORDS', '记录目录', `<span class="mono">${a.records.length} 节</span>`)}
        ${table(['序号', '记录', '日期', '修订', '篇幅'], a.records.map((r, i) => `
          <tr>
            <td class="cell-no mono">${String(i + 1).padStart(2, '0')}</td>
            <td class="cell-title"><a href="#/archives/${esc(a.slug)}/${esc(r.slug)}">${esc(r.title)}</a></td>
            <td class="cell-date mono">${esc(r.date)}</td>
            <td class="cell-status">${r.rev ? `<span class="tag tag-warn">${esc(r.rev)}</span>` : '<span class="dim">—</span>'}</td>
            <td class="cell-num mono">${fmtWords(r.words)}</td>
          </tr>`))}
      </section>
      <p class="footnote">记录目录按观测顺序排列，不按修订时间排列。两者不一致时，以观测顺序为准。</p>
      ${signLine()}
    ` : `
      <article class="doc">
        <div class="doc-meta mono">${esc(a.no)} · ${esc(a.date)}${a.records[0].rev ? ` · ${esc(a.records[0].rev)}` : ''}</div>
        <div class="prose">${a.records[0].html}</div>
        ${signLine()}
      </article>
    `}

    <div class="query-slot"></div>
  `;
  mountQuery(view.querySelector('.query-slot'), a.no);
}

function viewRecord(archiveSlug, recordSlug) {
  const a = DATA.archives.find((x) => x.slug === archiveSlug);
  markNav('archives');
  if (!a) return viewMissing('条目不存在', '该条目未公开，或公示编号有误。');
  const idx = a.records.findIndex((r) => r.slug === recordSlug);
  if (idx === -1) return viewMissing('记录不存在', '该记录可能已被撤回或尚未公开。');
  const r = a.records[idx];
  const prev = a.records[idx - 1];
  const next = a.records[idx + 1];
  setTitle([r.title, a.title]);

  const view = document.getElementById('view');
  view.innerHTML = `
    <nav class="crumbs"><a href="#/archives">公开档案</a><span>/</span><a href="#/archives/${esc(a.slug)}">${esc(a.title)}</a><span>/</span><span>${esc(r.title)}</span></nav>

    <article class="doc">
      <header class="doc-head">
        <p class="doc-kicker mono">${esc(a.no)} / ${esc(a.categoryTitle)} / 第 ${idx + 1} 节，共 ${a.records.length} 节</p>
        <h1>${esc(r.title)}</h1>
        <div class="doc-meta mono">
          <span>公示日期 ${esc(r.date)}</span>
          ${r.rev ? `<span class="tag tag-warn">${esc(r.rev)}</span>` : ''}
          <span>篇幅 ${fmtWords(r.words)} 字</span>
        </div>
      </header>
      <div class="prose">${r.html}</div>

      <nav class="doc-nav">
        ${prev ? `<a class="doc-nav-item" href="#/archives/${esc(a.slug)}/${esc(prev.slug)}"><em>上一节</em><span>${esc(prev.title)}</span></a>` : '<span class="doc-nav-item empty"></span>'}
        ${next ? `<a class="doc-nav-item next" href="#/archives/${esc(a.slug)}/${esc(next.slug)}"><em>下一节</em><span>${esc(next.title)}</span></a>` : `<a class="doc-nav-item next" href="#/archives/${esc(a.slug)}"><em>本节为末节</em><span>回到目录</span></a>`}
      </nav>
      <p class="footnote">本记录为条目 ${esc(a.no)} 的组成部分，单独引用时须注明节次；文内标注附件的链接需权限访问。</p>
      ${signLine()}
    </article>

    <div class="query-slot"></div>
  `;
  mountQuery(view.querySelector('.query-slot'), `${a.no} / ${r.title}`);
}

/* ---------------- 设定档案 ---------------- */
function viewLore() {
  markNav('lore');
  setTitle([loreLabel()]);
  const total = DATA.lore.reduce((n, c) => n + c.entries.length, 0);
  document.getElementById('view').innerHTML = `
    <div class="page-headline">
      ${sectionHead('DOSSIER', loreLabel(), `<span class="mono">${total} 条</span>`)}
      <p class="lead">物质特性、航行理论与资源分类的条目化说明。描述以唯象模型为准，微观解释另行公示。</p>
    </div>
    ${DATA.lore.map((cat) => `
      <section class="cat-block" id="${esc(cat.slug)}">
        ${sectionHead(cat.code, cat.title, `<span class="mono">${cat.entries.length} 条</span>`)}
        ${cat.intro ? `<p class="cat-desc">${esc(cat.intro)}</p>` : ''}
        ${cat.entries.length
          ? table(['编号', '条目', '日期', '状态', '篇幅'], loreRows(cat.entries))
          : '<p class="empty-line">暂无条目。</p>'}
      </section>`).join('')}
  `;
}

function viewLoreEntry(catSlug, entrySlug) {
  markNav('lore');
  const cat = DATA.lore.find((c) => c.slug === catSlug);
  const e = cat?.entries.find((x) => x.slug === entrySlug);
  if (!cat || !e) return viewMissing('条目不存在', '该条目未公开，或编号有误。');
  setTitle([e.title, cat.title]);

  const others = cat.entries.filter((x) => x.slug !== e.slug);
  const view = document.getElementById('view');
  view.innerHTML = `
    <nav class="crumbs"><a href="#/lore">${esc(loreLabel())}</a><span>/</span><a href="#/lore#${esc(cat.slug)}">${esc(cat.title)}</a><span>/</span><span>${esc(e.title)}</span></nav>

    <header class="dossier-head">
      <div class="dossier-tagrow">
        <span class="tag tag-line">${esc(cat.title)}</span>
        ${statusTag(e.status)} ${sampleTag(e)}
      </div>
      <h1>${esc(e.title)}</h1>
      <p class="dossier-summary">${esc(e.summary)}</p>
      ${docket([
        ['档案编号', `<span class="mono">${esc(e.no || '—')}</span>`],
        ['归类', esc(cat.title)],
        ['公示日期', `<span class="mono">${esc(e.date)}</span>`],
        ['篇幅', `<span class="mono">${fmtWords(e.words)} 字</span>`],
      ])}
    </header>

    <article class="doc">
      <div class="prose">${e.html}</div>
    </article>

    ${others.length ? `
      <section class="cat-block">
        ${sectionHead('RELATED', '同类条目', `<span class="mono">${others.length} 条</span>`)}
        ${table(['编号', '条目', '日期', '状态'], loreRows(others))}
      </section>` : ''}

    <div class="query-slot"></div>
  `;
  mountQuery(view.querySelector('.query-slot'), e.no || e.title);
}

/* ---------------- 公示说明 ---------------- */
function viewAbout() {
  markNav('about');
  setTitle(['公示说明']);
  const site = DATA.site;
  document.getElementById('view').innerHTML = `
    <div class="page-headline">
      ${sectionHead('NOTICE', '公示说明', `<span class="mono">${esc(site.edition)}</span>`)}
      <p class="lead">关于本站性质、发布规则、意见与质询，以及几件与运营有关的事。</p>
    </div>
    <article class="doc">
      <div class="prose">${DATA.about.html}</div>
      <dl class="stats mono">
        <div><dt>平台编号</dt><dd>${esc(site.siteNo)}</dd></div>
        <div><dt>修订版次</dt><dd>${esc(site.edition)}</dd></div>
        <div><dt>生效日期</dt><dd>${esc(site.effective)}</dd></div>
      </dl>
    </article>
  `;
}

function viewMissing(title, hint) {
  setTitle([title]);
  document.getElementById('view').innerHTML = `
    <div class="missing">
      <p class="mono missing-code">404 / NOT FOUND</p>
      <h1>${esc(title)}</h1>
      <p class="lead">${esc(hint || '')}</p>
      <p class="footnote">删除原因按《联合体信息公开条例》不予公示。</p>
      <p><a class="btn" href="#/">返回首页</a></p>
    </div>`;
}

/* ---------------- 访问受限（附件/内部文件） ---------------- */
function viewRestricted(params) {
  markNav('');
  setTitle(['访问受限']);
  const ref = params.get('ref') || '—';
  const file = params.get('t') || '未命名附件';
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const nowText = `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const rq = `RQ-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
  const levelBase = ref.startsWith('SD')
    ? '内部档案 · 研究级（需成员担保）'
    : ref.startsWith('KX')
      ? '科考原始数据 · 二级（需项目成员）'
      : '内部复核权限 · 二级';
  const level = `${levelBase}，或联合体成员`;
  const site = DATA.site;

  document.getElementById('view').innerHTML = `
    <div class="narrow">
      <nav class="crumbs"><a href="#/">首页</a><span>/</span><a href="#/archives">公开档案</a><span>/</span><span class="mono">${esc(ref)}</span></nav>

      <section class="restrict">
        <div class="restrict-top mono">
          <span>${esc(site.siteNo)}</span>
          <span>访问控制节点 / PUB-NODE-03</span>
          <span class="restrict-403">403</span>
        </div>
        <div class="restrict-body">
          <div class="stamp" aria-hidden="true">权限不足</div>
          <p class="restrict-kicker mono">403 · ACCESS RESTRICTED</p>
          <h1>访问受限</h1>
          <p class="restrict-lead">无权限，请与联合体成员沟通以获取临时密钥。</p>

          <dl class="restrict-meta">
            <div><dt class="mono">请求编号</dt><dd class="mono">${rq}</dd></div>
            <div><dt class="mono">请求时间</dt><dd class="mono">${nowText}</dd></div>
            <div><dt class="mono">请求文件</dt><dd>${esc(file)}</dd></div>
            <div><dt class="mono">文件编号</dt><dd class="mono">${esc(ref)}</dd></div>
            <div><dt class="mono">所需权限</dt><dd>${esc(level)}</dd></div>
            <div><dt class="mono">校验结果</dt><dd><span class="tag tag-alert">无有效临时密钥</span></dd></div>
          </dl>

          <h2>说明</h2>
          <p>该文件未列入公开清单，或仅对具备相应权限的成员开放。公示网仅公开目录、编号与修订记录，正文与原始数据不在公开范围内。</p>

          <h2>获取临时密钥</h2>
          <ol class="restrict-steps">
            <li>与你的联合体成员联系人沟通，提交上述请求编号。</li>
            <li>由该成员在内部系统发起临时授权，注明用途与时限。</li>
            <li>签发后凭临时密钥回访本页。密钥有效期两小时，逾期作废，不作补发。</li>
          </ol>

          <h2>其他</h2>
          <p>该条目的公开部分、目录与修订记录不受权限限制，可先行查阅。</p>

          <p class="restrict-foot mono">本次访问已登记 · ${rq} · 密钥不在此页发放。此页不发放任何东西。</p>
        </div>
      </section>

      <div class="restrict-actions">
        <a class="btn" href="#/archives">返回公开档案</a>
        <a class="btn" href="#/">回首页</a>
      </div>
      <p class="footnote">若认为本次拦截有误，请携带请求编号与成员编号联系值班室。值班室联系方式不在本页。</p>
    </div>
  `;
}

/* ---------------- 路由 ---------------- */
function parseRoute() {
  const raw = (location.hash || '#/').replace(/^#/, '');
  const [pathPart, queryPart] = raw.split('?');
  const [cleanPath, anchor] = pathPart.split('#');
  const path = cleanPath.replace(/^\/+|\/+$/g, '');
  const params = new URLSearchParams(queryPart || '');
  return { parts: path ? path.split('/').map(decodeURIComponent) : [], params, anchor };
}

function render() {
  if (routeCleanup) { try { routeCleanup(); } catch {} routeCleanup = null; }
  const { parts, params, anchor } = parseRoute();
  const [p0, p1, p2] = parts;

  if (!p0) viewHome();
  else if (p0 === 'archives') {
    if (!p1) viewArchives(params.get('cat'));
    else if (!p2) viewArchive(p1);
    else viewRecord(p1, p2);
  } else if (p0 === 'lore') {
    if (!p1) viewLore();
    else viewLoreEntry(p1, p2);
  } else if (p0 === 'about') viewAbout();
  else if (p0 === 'restricted') viewRestricted(params);
  else viewMissing('页面不存在', '链接可能已失效，或该页面从未公开。');

  if (anchor) {
    const el = document.getElementById(anchor);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  }
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

/* ---------------- 启动 ---------------- */
async function boot() {
  document.documentElement.dataset.theme = 'dark';
  try {
    const res = await fetch(new URL('content.json', ASSETS), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    DATA = await res.json();
  } catch (error) {
    app.innerHTML = `<div class="boot-error"><p class="mono">SERVICE UNAVAILABLE</p><h1>内容加载失败</h1><p>${esc(String(error.message || error))}</p><p class="dim">刷新一下试试。若仍失败，属公示系统例行维护。</p></div>`;
    return;
  }
  await ensureStyles();
  renderShell();
  window.addEventListener('hashchange', render);
  render();
  registerServiceWorker();
}

/* 安装版（PWA）：注册离线缓存，浏览器/手机上可以「添加到主屏幕/安装」 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

boot();
