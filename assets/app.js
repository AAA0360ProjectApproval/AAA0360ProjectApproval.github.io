/* app.js — 拾光集阅读站前端（哈希路由，静态托管 / Tiana 平台通用） */
const ASSETS = new URL('.', import.meta.url);
const app = document.getElementById('app');

let DATA = null;
let routeCleanup = null;

/* ---------------- 样式兜底（Tiana 平台外壳不会替我们加载 CSS） ---------------- */
function ensureStyles() {
  if (document.querySelector('link[data-site-style]')) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('style.css', ASSETS).href;
    link.dataset.siteStyle = '1';
    link.onload = resolve;
    link.onerror = resolve;
    document.head.append(link);
  });
}

/* ---------------- 工具 ---------------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (d ? String(d).replace(/-/g, '.') : '');
const fmtWords = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const byUpdated = (a, b) => String(b.updated || '').localeCompare(String(a.updated || ''));

function currentTheme() {
  return document.documentElement.dataset.theme || 'light';
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('sg-theme', theme); } catch {}
  const btn = document.querySelector('.theme-toggle');
  if (btn) {
    btn.textContent = theme === 'dark' ? '☀' : '☾';
    btn.setAttribute('aria-label', theme === 'dark' ? '切换到浅色' : '切换到深色');
  }
  const frame = document.querySelector('iframe.giscus-frame');
  if (frame && frame.contentWindow) {
    frame.contentWindow.postMessage({ giscus: { setConfig: { theme: theme === 'dark' ? 'dark' : 'light' } } }, 'https://giscus.app');
  }
}

function initTheme() {
  let saved = 'light';
  try { saved = localStorage.getItem('sg-theme') || ''; } catch {}
  if (!saved) saved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  setTheme(saved);
}

/* ---------------- 评论（Giscus） ---------------- */
function mountComments(container, label) {
  const g = DATA.site.giscus || {};
  const wrap = document.createElement('section');
  wrap.className = 'comments';
  wrap.innerHTML = `<div class="comments-head"><h2>评论</h2><span class="comments-hint">${esc(label || '')}</span></div>`;
  container.append(wrap);

  if (!g.repo || !g.repoId || !g.categoryId) {
    const note = document.createElement('div');
    note.className = 'comments-placeholder';
    note.innerHTML = '<p>评论区正在接通中。</p><p class="dim">接好之后，朋友用 GitHub 账号登录就能在这里留言。</p>';
    wrap.append(note);
    return;
  }

  const s = document.createElement('script');
  s.src = 'https://giscus.app/client.js';
  s.async = true;
  s.crossOrigin = 'anonymous';
  const attrs = {
    'data-repo': g.repo,
    'data-repo-id': g.repoId,
    'data-category': g.category || 'Comments',
    'data-category-id': g.categoryId,
    'data-mapping': 'pathname',
    'data-strict': '0',
    'data-reactions-enabled': g.reactionsEnabled || '1',
    'data-emit-metadata': '0',
    'data-input-position': g.inputPosition || 'bottom',
    'data-theme': currentTheme() === 'dark' ? 'dark' : 'light',
    'data-lang': g.lang || 'zh-CN',
    'data-loading': 'lazy',
  };
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  wrap.append(s);
}

/* ---------------- 骨架 ---------------- */
function renderShell() {
  const site = DATA.site;
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="#/">
          <span class="brand-mark">${esc(site.title)}</span>
          <span class="brand-sub">${esc(site.tagline)}</span>
        </a>
        <nav class="nav">
          <a href="#/" data-nav="home">首页</a>
          <a href="#/stories" data-nav="stories">故事</a>
          <a href="#/lore" data-nav="lore">设定集</a>
          <a href="#/about" data-nav="about">关于</a>
        </nav>
        <button class="theme-toggle" type="button" aria-label="切换深浅色">☾</button>
      </div>
    </header>
    <main id="view" class="view"></main>
    <footer class="footer">
      ${site.footer ? `<p>${esc(site.footer)}</p>` : ''}
      <p class="dim">© ${new Date().getFullYear()} ${esc(site.author?.name || site.title)}</p>
    </footer>
  `;
  document.querySelector('.theme-toggle').addEventListener('click', () => {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });
  setTheme(currentTheme());
}

function markNav(key) {
  document.querySelectorAll('.nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === key);
  });
}

function setTitle(parts) {
  const site = DATA.site;
  const head = parts.filter(Boolean).join(' · ');
  document.title = head ? `${head} · ${site.title}` : `${site.title} · ${site.tagline}`;
}

/* ---------------- 组件 ---------------- */
function storyCard(story) {
  return `
    <a class="card story-card" href="#/stories/${esc(story.slug)}">
      <div class="card-kicker">${esc(story.status || '故事')} · ${story.chapters.length} 章</div>
      <h3>${esc(story.title)}</h3>
      <p class="card-summary">${esc(story.summary)}</p>
      <div class="card-meta">
        <span>更新 ${fmtDate(story.updated)}</span>
        <span>${fmtWords(story.words)} 字</span>
      </div>
    </a>`;
}

function loreCard(cat) {
  const preview = cat.entries.slice(0, 3).map((e) => `<span>${esc(e.title)}</span>`).join('');
  return `
    <a class="card lore-card" href="#/lore#${esc(cat.slug)}">
      <div class="card-kicker">设定 · ${cat.entries.length} 条</div>
      <h3>${esc(cat.title)}</h3>
      <p class="card-summary">${esc(cat.intro || '还没有条目')}</p>
      <div class="lore-chips">${preview}</div>
    </a>`;
}

/* ---------------- 页面 ---------------- */
function viewHome() {
  markNav('home');
  setTitle([]);
  const site = DATA.site;
  const recent = [];
  for (const s of DATA.stories) {
    s.chapters.forEach((c, i) => recent.push({
      kind: '故事', title: c.title, parent: s.title,
      href: `#/stories/${s.slug}/${c.slug}`, updated: c.updated, index: i + 1,
    }));
  }
  for (const cat of DATA.lore) {
    cat.entries.forEach((e) => recent.push({
      kind: '设定', title: e.title, parent: cat.title, href: `#/lore/${cat.slug}/${e.slug}`, updated: e.updated,
    }));
  }
  recent.sort(byUpdated);

  const hasStories = DATA.stories.length > 0;
  const hasLore = DATA.lore.some((c) => c.entries.length > 0);

  document.getElementById('view').innerHTML = `
    <section class="hero">
      <p class="hero-eyebrow">${esc(site.tagline)}</p>
      <h1>${esc(site.title)}</h1>
      ${site.intro ? `<p class="hero-intro">${esc(site.intro)}</p>` : ''}
      <div class="hero-actions">
        <a class="btn btn-primary" href="#/stories">开始读故事</a>
        <a class="btn" href="#/lore">翻设定集</a>
      </div>
    </section>

    <section class="block">
      <div class="block-head"><h2>故事</h2><a class="more" href="#/stories">全部故事 →</a></div>
      ${hasStories
        ? `<div class="grid">${DATA.stories.map(storyCard).join('')}</div>`
        : '<div class="empty">还没有故事。第一篇会出现在这里。</div>'}
    </section>

    <section class="block">
      <div class="block-head"><h2>设定集</h2><a class="more" href="#/lore">全部设定 →</a></div>
      ${hasLore
        ? `<div class="grid grid-2">${DATA.lore.filter((c) => c.entries.length > 0).map(loreCard).join('')}</div>`
        : '<div class="empty">设定集还是空的。世界观、人物、地点、物品都收在这里。</div>'}
    </section>

    ${recent.length ? `
    <section class="block">
      <div class="block-head"><h2>最近更新</h2></div>
      <ul class="timeline">
        ${recent.slice(0, 5).map((r) => `
          <li>
            <span class="timeline-date">${fmtDate(r.updated)}</span>
            <span class="timeline-kind">${r.kind}</span>
            <a href="${r.href}">${esc(r.title)}</a>
            <span class="dim">— ${esc(r.parent)}</span>
          </li>`).join('')}
      </ul>
    </section>` : ''}
  `;
}

function viewStories() {
  markNav('stories');
  setTitle(['故事']);
  const list = DATA.stories;
  document.getElementById('view').innerHTML = `
    <section class="page-head">
      <p class="hero-eyebrow">Stories</p>
      <h1>故事</h1>
      <p class="page-lead">${list.length ? `一共 ${list.length} 篇。点进去可以按章节读，每章下面都能留言。` : '还没有故事。写好了告诉我，我放上来。'}</p>
    </section>
    ${list.length ? `<div class="grid">${list.map(storyCard).join('')}</div>` : '<div class="empty">这里会列出所有故事，点进去按章节读。</div>'}
  `;
}

function viewStory(slug) {
  const story = DATA.stories.find((s) => s.slug === slug);
  markNav('stories');
  if (!story) return viewMissing('没有找到这篇故事', '可能已经改名，或者链接少了一段。');
  setTitle([story.title]);

  const view = document.getElementById('view');
  view.innerHTML = `
    <div class="narrow">
      <nav class="crumbs"><a href="#/stories">故事</a><span>/</span><span>${esc(story.title)}</span></nav>
      <section class="page-head story-head">
        <h1>${esc(story.title)}</h1>
        <div class="tagrow">${(story.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        <p class="page-lead">${esc(story.summary)}</p>
        <p class="meta-line">${story.chapters.length} 章 · ${fmtWords(story.words)} 字 · 更新于 ${fmtDate(story.updated)}</p>
      </section>
      <section class="block">
        <div class="block-head"><h2>章节</h2></div>
        <ol class="chapter-list">
          ${story.chapters.map((c, i) => `
            <li>
              <a href="#/stories/${story.slug}/${c.slug}">
                <span class="chapter-no">${String(i + 1).padStart(2, '0')}</span>
                <span class="chapter-title">${esc(c.title)}</span>
                <span class="chapter-meta">${fmtWords(c.words)} 字 · ${fmtDate(c.updated)}</span>
              </a>
            </li>`).join('')}
        </ol>
      </section>
      <div class="comment-slot"></div>
    </div>
  `;
  mountComments(view.querySelector('.comment-slot'), `关于《${story.title}》的想法`);
  return undefined;
}

function viewChapter(storySlug, chapterSlug) {
  const story = DATA.stories.find((s) => s.slug === storySlug);
  markNav('stories');
  if (!story) return viewMissing('没有找到这篇故事', '可能已经改名，或者链接少了一段。');
  const idx = story.chapters.findIndex((c) => c.slug === chapterSlug);
  if (idx === -1) return viewMissing('没有找到这一章', '回到故事页看看章节列表吧。');
  const chapter = story.chapters[idx];
  const prev = story.chapters[idx - 1];
  const next = story.chapters[idx + 1];
  setTitle([chapter.title, story.title]);

  const view = document.getElementById('view');
  view.innerHTML = `
    <div class="progress" aria-hidden="true"><span id="progress-bar"></span></div>
    <div class="narrow">
    <nav class="crumbs"><a href="#/stories">故事</a><span>/</span><a href="#/stories/${story.slug}">${esc(story.title)}</a><span>/</span><span>${esc(chapter.title)}</span></nav>
    <article class="reader">
      <header class="reader-head">
        <p class="reader-story">${esc(story.title)}</p>
        <h1>${esc(chapter.title)}</h1>
        <p class="meta-line">第 ${idx + 1} / ${story.chapters.length} 章 · ${fmtWords(chapter.words)} 字 · ${fmtDate(chapter.updated)}</p>
      </header>
      <div class="prose prose-story">${chapter.html}</div>
      <nav class="chapter-nav">
        ${prev ? `<a class="chapter-nav-item prev" href="#/stories/${story.slug}/${prev.slug}"><span>上一章</span><strong>${esc(prev.title)}</strong></a>` : '<span></span>'}
        ${next ? `<a class="chapter-nav-item next" href="#/stories/${story.slug}/${next.slug}"><span>下一章</span><strong>${esc(next.title)}</strong></a>` : `<a class="chapter-nav-item next" href="#/stories/${story.slug}"><span>已读完</span><strong>回到目录</strong></a>`}
      </nav>
      <div class="reader-foot"><a class="more" href="#/stories/${story.slug}">← 回《${esc(story.title)}》目录</a></div>
      <div class="comment-slot"></div>
    </article>
    </div>
  `;

  mountComments(view.querySelector('.comment-slot'), `读《${chapter.title}》的想法`);

  const bar = document.getElementById('progress-bar');
  const onScroll = () => {
    const h = document.documentElement;
    const total = h.scrollHeight - h.clientHeight;
    bar.style.width = total > 0 ? `${Math.min(100, (h.scrollTop / total) * 100)}%` : '0%';
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  routeCleanup = () => {
    window.removeEventListener('scroll', onScroll);
    document.querySelector('.progress')?.remove();
  };
  return undefined;
}

function viewLore() {
  markNav('lore');
  setTitle(['设定集']);
  const total = DATA.lore.reduce((n, c) => n + c.entries.length, 0);
  const visible = DATA.lore.filter((c) => c.entries.length > 0);
  document.getElementById('view').innerHTML = `
    <section class="page-head">
      <p class="hero-eyebrow">Lore</p>
      <h1>设定集</h1>
      <p class="page-lead">${total ? `${DATA.lore.length} 个分类、${total} 条设定。故事里没能写下的部分，都收在这里。` : '世界观、人物、地点、物品，四类都在这里。现在还是空的。'}</p>
    </section>
    ${total
      ? visible.map((cat) => `
      <section class="block lore-section" id="${esc(cat.slug)}">
        <div class="block-head"><h2>${esc(cat.title)}</h2><span class="dim">${cat.entries.length} 条</span></div>
        ${cat.intro ? `<p class="section-intro">${esc(cat.intro)}</p>` : ''}
        <div class="grid grid-2">
          ${cat.entries.map((e) => `
            <a class="card entry-card" href="#/lore/${cat.slug}/${e.slug}">
              <h3>${esc(e.title)}</h3>
              <p class="card-summary">${esc(e.summary)}</p>
              <div class="card-meta"><span>${fmtDate(e.updated)}</span><span>${fmtWords(e.words)} 字</span></div>
            </a>`).join('')}
        </div>
      </section>`).join('')
      : `<div class="empty">设定集还空着。想加设定的时候告诉我分类和内容就行。</div>`}
  `;
}

function viewLoreEntry(catSlug, entrySlug) {
  markNav('lore');
  const cat = DATA.lore.find((c) => c.slug === catSlug);
  const entry = cat?.entries.find((e) => e.slug === entrySlug);
  if (!cat || !entry) return viewMissing('没有找到这条设定', '回到设定集看看分类吧。');
  setTitle([entry.title, cat.title]);

  const others = cat.entries.filter((e) => e.slug !== entry.slug);
  const view = document.getElementById('view');
  view.innerHTML = `
    <div class="narrow">
    <nav class="crumbs"><a href="#/lore">设定集</a><span>/</span><a href="#/lore#${cat.slug}">${esc(cat.title)}</a><span>/</span><span>${esc(entry.title)}</span></nav>
    <article class="reader">
      <header class="reader-head">
        <p class="reader-story">${esc(cat.title)}</p>
        <h1>${esc(entry.title)}</h1>
        <p class="meta-line">${fmtDate(entry.updated)} · ${fmtWords(entry.words)} 字</p>
      </header>
      <div class="prose">${entry.html}</div>
      ${others.length ? `
        <aside class="related">
          <h3>同类的其他设定</h3>
          <ul>${others.map((e) => `<li><a href="#/lore/${cat.slug}/${e.slug}">${esc(e.title)}</a><span class="dim">${esc(e.summary)}</span></li>`).join('')}</ul>
        </aside>` : ''}
      <div class="comment-slot"></div>
    </article>
    </div>
  `;
  mountComments(view.querySelector('.comment-slot'), `关于「${entry.title}」`);
}

function viewAbout() {
  markNav('about');
  setTitle(['关于']);
  const site = DATA.site;
  document.getElementById('view').innerHTML = `
    <div class="narrow">
    <section class="page-head">
      <p class="hero-eyebrow">About</p>
      <h1>关于</h1>
      <p class="page-lead">关于这个网站，也关于写这些字的人。</p>
    </section>
    <article class="reader">
      ${DATA.about.html.trim() ? `<div class="prose">${DATA.about.html}</div>` : '<div class="empty">作者简介还没写。你把想说的话发我，我放上来。</div>'}
      ${site.author?.name ? `
      <aside class="author-card">
        <div class="author-avatar">${esc(site.author.name.slice(0, 1))}</div>
        <div>
          <strong>${esc(site.author.name)}</strong>
          <p>${esc(site.author.bio || '')}</p>
        </div>
      </aside>` : ''}
    </article>
    </div>
  `;
}

function viewMissing(title, hint) {
  setTitle([title]);
  document.getElementById('view').innerHTML = `
    <section class="page-head missing">
      <h1>${esc(title)}</h1>
      <p class="page-lead">${esc(hint || '')}</p>
      <p><a class="btn" href="#/">回首页</a></p>
    </section>`;
}

/* ---------------- 路由 ---------------- */
function parseRoute() {
  const raw = (location.hash || '#/').replace(/^#/, '');
  const [pathPart, anchor] = raw.split('#');
  const path = pathPart.replace(/^\/+|\/+$/g, '');
  return { parts: path ? path.split('/').map(decodeURIComponent) : [], anchor };
}

function render() {
  if (routeCleanup) { try { routeCleanup(); } catch {} routeCleanup = null; }
  const { parts, anchor } = parseRoute();
  const [p0, p1, p2] = parts;

  if (!p0) viewHome();
  else if (p0 === 'stories') {
    if (!p1) viewStories();
    else if (!p2) viewStory(p1);
    else viewChapter(p1, p2);
  } else if (p0 === 'lore') {
    if (!p1) viewLore();
    else if (!p2) viewLoreEntry(p1);
    else viewLoreEntry(p1, p2);
  } else if (p0 === 'about') viewAbout();
  else viewMissing('页面不存在', '链接可能过期了。');

  if (anchor) {
    const el = document.getElementById(anchor);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  }
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

/* ---------------- 启动 ---------------- */
async function boot() {
  initTheme();
  try {
    const res = await fetch(new URL('content.json', ASSETS), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    DATA = await res.json();
  } catch (error) {
    app.innerHTML = `<div class="boot-error"><h1>内容加载失败</h1><p>${esc(String(error.message || error))}</p><p class="dim">刷新一下试试。</p></div>`;
    return;
  }
  await ensureStyles();
  renderShell();
  window.addEventListener('hashchange', render);
  render();
}

boot();
