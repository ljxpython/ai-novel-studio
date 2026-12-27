import { escapeHtml as e, renderMarkdown } from './markdown.js';
import { destroyStoryGraph, mountStoryGraph } from './story-graph.js?v=20261227p8';

const LABELS = {
  sev: { critical: '严重', high: '须改', medium: '建议', low: '提示' },
  fs: { overdue: '逾期', dormant: '沉寂', due_now: '当章', resolved: '已收', open: '进行中', scheduled: '潜伏' },
  reveal: { missed: '漏过', now: '本章', upcoming: '临近', done: '已埋', future: '远期' },
  rev: { revise: '修稿', logic: '逻辑', foreshadow: '伏笔', note: '备注' },
  task: {
    write_chapter: '写新章节',
    revise_chapter: '按批注修稿',
    plan: '规划大纲与蓝图',
    wiki_lint: '设定集一致性体检',
    summarize: '整理卷或弧摘要',
    custom: '自定义指令',
  },
  wikiGroup: {
    root: '总览与日志',
    characters: '角色',
    factions: '势力',
    locations: '地点',
    items: '道具',
    rules: '规则',
  },
};

const TASK_OPTIONS = Object.entries(LABELS.task).map(([value, label]) => ({ value, label }));
const REVIEW_TYPES = Object.entries(LABELS.rev).map(([value, label]) => ({ value, label }));
const GENRE_PRESETS = [
  '都市脑洞', '都市日常', '都市高武', '职场商战',
  '悬疑灵异', '规则怪谈', '无限流', '末世求生',
  '玄幻仙侠', '西幻奇幻', '历史架空', '科幻未来',
  '重生年代', '现言甜宠', '古言宅斗', '大女主逆袭',
];
const AUDIENCES = ['男频', '女频', '全龄'];
const POVS = ['第三人称有限', '第一人称', '多视角', '上帝视角'];
const PLATFORMS = ['番茄', '起点', '知乎', '通用'];

const state = {
  sessionToken: '',
  styles: [],
  projectId: null,
  chapterNumber: null,
  projectStatus: null,
  activePage: null, // null | 'overview' | 'ledger' | 'collab'
  overviewData: null,
  collabTab: 'dialogues', // 'dialogues' | 'inbox'
  ledgerTab: 'plot', // 'characters' | 'plot' | 'rules' | 'wiki'
  libCharSub: 'gallery', // 'gallery' | 'timeline' | 'raw'
  libPlotSub: 'foreshadow', // 'foreshadow' | 'summaries' | 'outline'
  libRuleSub: 'terms', // 'terms' | 'style'
  outlineDoc: null,
  styleDoc: null,
  peopleDoc: null,
  summaryDocMain: null,
  drawerOpen: false,
  drawerTab: 'prose', // 'prose' | 'contract' | 'diff' | 'reviews'
  mobilePreview: false,
  selectedInboxType: 'write_chapter',
  selectedReviewType: 'revise',
  selectedStyleId: 'fanqie-fast-payoff',
  activeThreadId: null,
  mobileThreadOpen: false,
  newThreadOpen: false,
  proseReport: null,
  chapterContract: null,
  diffData: null,
  diffMode: 'changed', // 'changed' | 'all'
  pipelineData: null,
  pipelineProjectId: null,
  activeStageId: null,
  charViewMode: 'gallery', // 'gallery' | 'dossier' | 'raw'
  charFilter: 'all', // 'all' | 'avatar' | 'core'
  charQuery: '',
  charData: null,
  charProjectId: null,
  activeCharName: null,
  reviews: [],
  dialogues: { threads: [], unreadCount: 0, openThreads: 0 },
  inboxTasks: [],
  foreshadow: null,
  timelineData: null,
  timelineChapter: '',
  timelineChar: '',
  healthData: null,
  summariesData: null,
  summariesProjectId: null,
  activeSummaryDoc: null,
  knowledgeList: null,
  activeKnowledgeDoc: null,
  hardRules: null,
  wikiFiles: [],
  wikiPage: null,
};

function parseRoute() {
  const hash = location.hash || '';
  const m = hash.match(/^#\/projects\/([a-f\d]{20})(?:\/([^/]+)(?:\/([^/?]+))?)?/);
  if (!m) return { projectId: null, view: '', docId: '' };
  return {
    projectId: m[1],
    view: decodeURIComponent(m[2] || 'progress'),
    docId: decodeURIComponent(m[3] || ''),
  };
}

function toast(msg) {
  let el = document.getElementById('studio-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'studio-toast';
    el.className = 'studio-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2200);
}

function statTile(label, value, sub = '', tone = '') {
  return `<div class="stat-tile${tone ? ` tone-${tone}` : ''}"><span class="stat-label">${e(label)}</span><strong class="stat-value">${e(value)}</strong>${sub ? `<span class="stat-sub">${e(sub)}</span>` : ''}</div>`;
}

/* 自定义墨格下拉组件：彻底替代浏览器原生 <select> 系统弹窗 */
function customSelect(id, name, options, currentValue) {
  const active = options.find((o) => o.value === currentValue) || options[0];
  return `
    <div class="studio-select" data-studio-select="${e(id)}">
      <input type="hidden" name="${e(name)}" value="${e(active.value)}">
      <button type="button" class="studio-select-trigger" data-studio-act="toggle-select" aria-haspopup="listbox" aria-expanded="false">
        <span data-select-label>${e(active.label)}</span>
        <svg class="studio-select-chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.25L6 7.75l3.5-3.5"/></svg>
      </button>
      <div class="studio-select-menu" role="listbox">
        ${options.map((o) => `<button type="button" class="studio-select-opt" role="option" data-studio-act="pick-select" data-value="${e(o.value)}" data-label="${e(o.label)}" aria-selected="${o.value === active.value}"><span>${e(o.label)}</span>${o.hint ? `<small>${e(o.hint)}</small>` : ''}</button>`).join('')}
      </div>
    </div>
  `;
}

function closeAllSelects() {
  document.querySelectorAll('.studio-select.is-open').forEach((el) => {
    el.classList.remove('is-open');
    el.querySelector('.studio-select-trigger')?.setAttribute('aria-expanded', 'false');
  });
}

function renderWikiMarkdown(markdown) {
  const cleanText = String(markdown || '').replace(/^---\n[\s\S]*?\n---\n/, '');
  let html = '';
  try {
    html = renderMarkdown(cleanText, { projectId: state.projectId });
  } catch {
    html = `<pre class="studio-wiki-pre">${e(cleanText)}</pre>`;
  }
  // 将 [[实体名]] 安全转为站内设定集链接按钮
  return html.replace(/\[\[([^\]<>]+)\]\]/g, (_, rawName) => {
    const name = rawName.trim();
    const target = state.wikiFiles.find((f) => f.name === name);
    if (!target) return `<span class="studio-tag">${e(name)}</span>`;
    return `<button type="button" class="studio-wikilink" data-studio-act="wiki-open" data-path="${e(target.path)}">${e(name)}</button>`;
  });
}

async function apiJson(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  if (options.method && options.method !== 'GET' && state.sessionToken) {
    headers['X-Workbench-Token'] = state.sessionToken;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

async function ensureMeta() {
  if (!state.sessionToken) {
    try {
      const meta = await apiJson('/api/projects');
      state.sessionToken = meta.sessionToken || '';
    } catch { /* ignore */ }
  }
  if (!state.styles.length) {
    try {
      const s = await apiJson('/api/studio/meta');
      state.styles = s.styles || [];
      if (state.styles.length && !state.styles.some((x) => x.id === state.selectedStyleId)) {
        state.selectedStyleId = state.styles[0].id;
      }
    } catch { /* ignore */ }
  }
}

async function resolveCurrentContext() {
  const route = parseRoute();
  state.projectId = route.projectId;
  state.chapterNumber = null;
  await ensureMeta();
  if (!route.projectId) {
    state.projectStatus = null;
    state.activePage = null;
    return route;
  }
  try {
    state.projectStatus = await apiJson(`/api/studio/projects/${route.projectId}/status`);
    if (route.view === 'read' && route.docId) {
      const project = await apiJson(`/api/projects/${route.projectId}`);
      const ch = (project.chapters || []).find((c) => c.id === route.docId);
      if (ch && Number.isFinite(Number(ch.number))) state.chapterNumber = Number(ch.number);
    }
  } catch {
    state.projectStatus = null;
  }
  return route;
}

function mountHeaderOverviewButton() {
  const row = document.querySelector('#book-header .book-title-row');
  if (!row) return;
  row.querySelector('.studio-ov-btn')?.remove();
}

function mountSidebarNewButton() {
  if (!document.getElementById('studio-side-new')) {
    const wsBtn = document.getElementById('workspace-label');
    if (wsBtn && wsBtn.parentNode) {
      const btn = document.createElement('button');
      btn.id = 'studio-side-new';
      btn.type = 'button';
      btn.className = 'studio-side-new';
      btn.title = '新建作品';
      btn.dataset.studioAct = 'new-book';
      btn.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg><span class="studio-label">新建作品</span>';
      wsBtn.insertAdjacentElement('afterend', btn);
    }
  }
  if (!document.getElementById('studio-side-kb')) {
    const newBtn = document.getElementById('studio-side-new');
    if (newBtn && newBtn.parentNode) {
      const kbBtn = document.createElement('button');
      kbBtn.id = 'studio-side-kb';
      kbBtn.type = 'button';
      kbBtn.className = 'studio-side-kb';
      kbBtn.title = '创作方法论';
      kbBtn.dataset.studioAct = 'open-knowledge';
      kbBtn.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2.5h7a2 2 0 0 1 2 2v9H5a2 2 0 0 0-2 2z"/><path d="M3 13.5a2 2 0 0 1 2-2h7"/></svg><span class="studio-label">创作方法论</span>';
      newBtn.insertAdjacentElement('afterend', kbBtn);
    }
  }
}

function mountNavTabs() {
  const targets = [
    { el: document.getElementById('navigation'), isMobile: false },
    { el: document.getElementById('mobile-tabs'), isMobile: true },
  ];
  const pending = Number(state.projectStatus?.pendingTasks || 0);
  const unread = Number(state.projectStatus?.unreadDialogues || 0);
  const totalCollab = pending + unread;
  const fsWarn = Number(state.projectStatus?.foreshadowSummary?.overdue || 0)
    + Number(state.projectStatus?.foreshadowSummary?.dormant || 0);
  const sig = `${state.projectId}:${state.activePage || ''}:${totalCollab}:${fsWarn}`;

  for (const { el: nav, isMobile } of targets) {
    if (!nav || !state.projectId) continue;
    if (!isMobile && nav.hidden) continue;
    // 隐藏原版按 .md 格式拆出的「资料」导航入口，统一合流进按内容维度组织的「资料库」
    nav.querySelectorAll('a.view-tab[data-view="docs"]').forEach((a) => { a.hidden = true; });
    if (isMobile) {
      const shortMap = { progress: '进度', read: '正文', docs: '资料', report: '报告' };
      nav.querySelectorAll('a.view-tab[data-view]').forEach((a) => {
        if (a.dataset.view === 'read' || a.dataset.view === 'docs') {
          a.hidden = true;
          return;
        }
        const short = shortMap[a.dataset.view];
        if (short && a.textContent !== short) a.textContent = short;
      });
    }
    if (nav.dataset.studioSig === sig && nav.querySelectorAll('.studio-nav-tab').length === 3) {
      if (state.activePage) {
        nav.querySelectorAll('a.view-tab[aria-current="page"]').forEach((a) => a.removeAttribute('aria-current'));
      }
      continue;
    }
    nav.dataset.studioSig = sig;
    nav.querySelectorAll('.studio-nav-tab').forEach((el) => el.remove());

    const ovBtn = document.createElement('button');
    ovBtn.type = 'button';
    ovBtn.className = 'view-tab studio-nav-tab';
    ovBtn.dataset.studioAct = 'open-page';
    ovBtn.dataset.page = 'overview';
    ovBtn.textContent = '扉页';
    if (state.activePage === 'overview') ovBtn.setAttribute('aria-current', 'page');
    nav.prepend(ovBtn);

    const ledgerBtn = document.createElement('button');
    ledgerBtn.type = 'button';
    ledgerBtn.className = 'view-tab studio-nav-tab';
    ledgerBtn.dataset.studioAct = 'open-page';
    ledgerBtn.dataset.page = 'ledger';
    ledgerBtn.innerHTML = `资料库${fsWarn ? `<span class="studio-dot" title="有 ${fsWarn} 条逾期或沉寂伏笔"></span>` : ''}`;
    if (state.activePage === 'ledger') ledgerBtn.setAttribute('aria-current', 'page');

    const collabBtn = document.createElement('button');
    collabBtn.type = 'button';
    collabBtn.className = 'view-tab studio-nav-tab';
    collabBtn.dataset.studioAct = 'open-page';
    collabBtn.dataset.page = 'collab';
    collabBtn.innerHTML = `协作${totalCollab ? `<span class="studio-nav-count">${totalCollab}</span>` : ''}`;
    if (state.activePage === 'collab') collabBtn.setAttribute('aria-current', 'page');

    if (state.activePage) {
      nav.querySelectorAll('a.view-tab[aria-current="page"]').forEach((a) => a.removeAttribute('aria-current'));
    }
    nav.append(ledgerBtn, collabBtn);
  }
}

function mountReaderActions() {
  const bar = document.querySelector('.reader-bar');
  if (!bar || !state.projectId || !state.chapterNumber) return;
  const settingsBtn = document.getElementById('settings-toggle');
  if (!settingsBtn) return;

  let group = bar.querySelector('.studio-reader-actions');
  if (!group) {
    group = document.createElement('span');
    group.className = 'studio-reader-actions';
    bar.insertBefore(group, settingsBtn);
  }
  const chMeta = state.projectStatus?.chapterMeta?.[state.chapterNumber];
  const locked = Boolean(chMeta?.locked);
  const openRev = Number(chMeta?.openReviews || 0);
  const nextHtml = [
    `<button type="button" class="ghost-btn" data-studio-act="mobile" aria-pressed="${state.mobilePreview}">竖屏</button>`,
    `<button type="button" class="ghost-btn${locked ? ' is-locked' : ''}" data-studio-act="lock">${locked ? '已锁定' : '锁定'}</button>`,
    `<button type="button" class="ghost-btn" data-studio-act="toggle-drawer" aria-pressed="${state.drawerOpen}">检查${openRev ? ` · ${openRev}` : ''}</button>`,
    '<button type="button" class="ghost-btn" data-studio-act="export">导出</button>',
  ].join('');
  if (group.innerHTML !== nextHtml) group.innerHTML = nextHtml;
  // 同步手机沉浸阅读态顶栏按钮状态
  const mLock = document.querySelector('.m-reader-top [data-studio-act="lock"]');
  if (mLock) {
    mLock.textContent = locked ? '已锁定' : '锁定';
    mLock.classList.toggle('is-locked', locked);
  }
  const mCheck = document.querySelector('.m-reader-top [data-studio-act="toggle-drawer"]');
  if (mCheck) mCheck.textContent = openRev ? `检查·${openRev}` : '检查';
}

function markLongParagraphs() {
  const root = document.getElementById('content');
  if (!root) return;
  root.querySelectorAll('p').forEach((p) => {
    const len = (p.textContent || '').trim().length;
    p.classList.toggle('studio-long-para', state.mobilePreview && len > 110);
  });
}

function jumpToExcerpt(excerpt) {
  const needle = (excerpt || '').trim().slice(0, 14);
  if (!needle) return;
  const paragraphs = [...document.querySelectorAll('#content p')];
  const hit = paragraphs.find((p) => (p.textContent || '').includes(needle));
  if (!hit) return;
  document.querySelectorAll('.studio-highlight-para').forEach((el) => el.classList.remove('studio-highlight-para'));
  hit.classList.add('studio-highlight-para');
  hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => hit.classList.remove('studio-highlight-para'), 2600);
}

/* 右侧安静细线校样栏 */
function renderDrawer() {
  let drawer = document.getElementById('studio-drawer');
  if (!drawer) {
    drawer = document.createElement('aside');
    drawer.id = 'studio-drawer';
    drawer.className = 'studio-drawer';
    drawer.hidden = true;
    document.body.appendChild(drawer);
  }
  let backdrop = document.getElementById('studio-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'studio-backdrop';
    backdrop.className = 'studio-backdrop';
    backdrop.dataset.studioAct = 'close-drawer';
    backdrop.hidden = true;
    document.body.appendChild(backdrop);
  }
  const show = state.drawerOpen && state.projectId && state.chapterNumber && !state.activePage;
  drawer.hidden = !show;
  backdrop.hidden = !show;
  document.documentElement.classList.toggle('studio-drawer-open', show);
  if (!show) return;

  const tabs = [['prose', '质检'], ['contract', '合同'], ['diff', '改动'], ['reviews', '批注']];
  drawer.innerHTML = `
    <span class="studio-sheet-handle" aria-hidden="true"></span>
    <div class="studio-drawer-head">
      <span class="studio-drawer-title">第 ${state.chapterNumber} 章 · 校样检查</span>
      <button type="button" class="studio-text-btn" data-studio-act="close-drawer">收起</button>
    </div>
    <div class="studio-drawer-tabs" role="tablist">
      ${tabs.map(([id, label]) => `<button type="button" role="tab" class="studio-drawer-tab" aria-selected="${state.drawerTab === id}" data-studio-act="drawer-tab" data-tab="${id}">${label}</button>`).join('')}
    </div>
    <div class="studio-drawer-body">${renderDrawerBody()}</div>
  `;
}

function renderDiffSegments(segments, fallbackText) {
  if (!Array.isArray(segments) || !segments.length) return e(fallbackText ?? '');
  return segments.map((s) => {
    if (s.kind === 'del') return `<mark class="diff-del">${e(s.text)}</mark>`;
    if (s.kind === 'add') return `<mark class="diff-add">${e(s.text)}</mark>`;
    return e(s.text);
  }).join('');
}

function sliceDiffItems(items, isSame, context = 2) {
  const keep = new Uint8Array(items.length);
  for (let i = 0; i < items.length; i += 1) {
    if (!isSame(items[i])) {
      const lo = Math.max(0, i - context);
      const hi = Math.min(items.length - 1, i + context);
      for (let j = lo; j <= hi; j += 1) keep[j] = 1;
    }
  }
  const out = [];
  let skip = 0;
  for (let i = 0; i < items.length; i += 1) {
    if (keep[i]) {
      if (skip > 0) { out.push({ kind: 'skip', count: skip }); skip = 0; }
      out.push(items[i]);
    } else {
      skip += 1;
    }
  }
  if (skip > 0) out.push({ kind: 'skip', count: skip });
  return out;
}

function renderDiffBody(d) {
  const rows = d.rows || [];
  const hasChange = rows.some((r) => r.kind !== 'same');
  if (!hasChange) return '<p class="studio-empty">与上一版快照完全一致。</p>';
  const view = state.diffMode === 'all' ? rows : sliceDiffItems(rows, (r) => r.kind === 'same', 2);
  return `<div class="studio-diff-box">${view.map((r) => {
    if (r.kind === 'skip') return `<div class="studio-diff-skip">… 略过 ${r.count} 行未改动 …</div>`;
    const prefix = r.kind === 'add' ? '+ ' : (r.kind === 'del' ? '− ' : '  ');
    const lineNo = r.kind === 'del' ? (r.oldLine ?? r.line) : (r.newLine ?? r.line);
    const jumpAttr = r.kind !== 'del' && String(r.text || '').trim() ? ` data-studio-jump="${e(String(r.text).trim().slice(0, 40))}" title="点击定位到正文"` : '';
    return `<div class="studio-diff-line ${e(r.kind)}"${jumpAttr}><span class="studio-diff-ln">${prefix}L${lineNo}</span><span class="studio-diff-tx">${renderDiffSegments(r.segments, r.text)}</span></div>`;
  }).join('')}</div>`;
}

function renderDiffModalContent() {
  const dlg = document.getElementById('studio-diff-dialog');
  const d = state.diffData;
  if (!dlg || !d) return;
  const pairs = d.pairs || [];
  const view = state.diffMode === 'all' ? pairs : sliceDiffItems(pairs, (p) => p.kind === 'same', 2);
  const snapTime = d.snapshotUpdatedAt ? d.snapshotUpdatedAt.slice(0, 16).replace('T', ' ') : '上一快照';
  dlg.innerHTML = `
    <div class="studio-diff-modal-head">
      <div>
        <h2>第 ${e(state.chapterNumber || '?')} 章 · 全屏并排对比</h2>
        <p class="studio-modal-desc" style="margin:0">快照时间：${e(snapTime)} · <span class="diff-stat-add">+${e(d.addedWords ?? 0)} 字</span> / <span class="diff-stat-del">-${e(d.removedWords ?? 0)} 字</span> · ${e(d.changeBlocks ?? 0)} 处改动</p>
      </div>
      <span class="studio-actions-inline">
        <span class="segmented small" role="group">
          <button type="button" data-studio-act="diff-mode" data-mode="changed" aria-pressed="${state.diffMode === 'changed'}">仅看改动</button>
          <button type="button" data-studio-act="diff-mode" data-mode="all" aria-pressed="${state.diffMode === 'all'}">全章对照</button>
        </span>
        <button type="button" class="ghost-btn" data-studio-act="close-diff-modal">关闭</button>
      </span>
    </div>
    <div class="studio-diff-sbs-head"><span>上一版快照</span><span>当前正文</span></div>
    <div class="studio-diff-sbs-body">
      ${view.map((p) => {
        if (p.kind === 'skip') return `<div class="studio-diff-sbs-skip">… 略过 ${p.count} 行未改动 …</div>`;
        const leftHtml = p.left
          ? `<div class="studio-diff-cell ${p.kind === 'same' ? 'same' : 'del'}"><span class="studio-diff-ln">L${p.left.line}</span><span class="studio-diff-tx">${renderDiffSegments(p.left.segments, p.left.text)}</span></div>`
          : '<div class="studio-diff-cell is-empty"></div>';
        const rightHtml = p.right
          ? `<div class="studio-diff-cell ${p.kind === 'same' ? 'same' : 'add'}"><span class="studio-diff-ln">L${p.right.line}</span><span class="studio-diff-tx">${renderDiffSegments(p.right.segments, p.right.text)}</span></div>`
          : '<div class="studio-diff-cell is-empty"></div>';
        return `<div class="studio-diff-sbs-row">${leftHtml}${rightHtml}</div>`;
      }).join('')}
    </div>
  `;
}

function openDiffModal() {
  if (!state.diffData?.hasSnapshot) return;
  let dlg = document.getElementById('studio-diff-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'studio-diff-dialog';
    dlg.className = 'studio-diff-dialog';
    document.body.appendChild(dlg);
  }
  renderDiffModalContent();
  if (!dlg.open) dlg.showModal();
}

function mountPipelineBoard() {
  const { view } = parseRoute();
  const host = document.querySelector('#content .progress-view');
  if (!host || view !== 'progress' || state.activePage) return;
  const data = state.pipelineData;
  if (!data || data.projectId !== state.projectId) return;
  let el = document.getElementById('studio-pipeline-board');
  if (!el) {
    el = document.createElement('section');
    el.id = 'studio-pipeline-board';
    el.className = 'studio-pipeline';
    el.setAttribute('aria-label', '创作阶段看板');
    host.prepend(el);
  }
  const labels = { done: '已齐', partial: '进行中', missing: '未建', optional: '可选' };
  const cardsHtml = (data.stages || []).map((st, idx) => {
    const active = state.activeStageId === st.id;
    return `
      <button type="button" class="studio-stage-card st-${e(st.status)}" data-studio-act="pick-stage" data-stage="${e(st.id)}" aria-expanded="${active}">
        <div class="studio-stage-top">
          <span class="studio-stage-name"><small>0${idx + 1}</small>${e(st.label)}</span>
          <span class="studio-stage-badge st-${e(st.status)}">${e(labels[st.status] || st.status)}</span>
        </div>
        <strong class="studio-stage-metric">${e(st.metric)}</strong>
        <div class="studio-stage-bar"><i style="width:${Number(st.pct) || 0}%"></i></div>
        <span class="studio-stage-hint">${e(st.hint)}</span>
      </button>
    `;
  }).join('');
  const activeStage = (data.stages || []).find((s) => s.id === state.activeStageId);
  const detailHtml = activeStage ? `
    <div class="studio-stage-detail">
      <div class="studio-stage-detail-head">
        <strong>0${(data.stages || []).indexOf(activeStage) + 1} · ${e(activeStage.label)}明细</strong>
        <button type="button" class="studio-text-btn" data-studio-act="pick-stage" data-stage="${e(activeStage.id)}">收起</button>
      </div>
      <div class="studio-stage-items">
        ${(activeStage.items || []).map((it) => {
          const jump = it.target
            ? `<button type="button" class="studio-text-btn" data-studio-act="pipe-jump" data-kind="${e(it.target.kind)}" data-sub="${e(it.target.sub || it.target.tab || '')}">前往</button>`
            : '<span class="studio-card-meta">—</span>';
          return `<div class="studio-stage-item"><span class="studio-stage-dot st-${e(it.status)}"></span><span class="studio-stage-item-label">${e(it.label)}</span><span class="studio-stage-item-detail">${e(it.detail)}</span>${jump}</div>`;
        }).join('')}
      </div>
    </div>
  ` : '';
  el.innerHTML = `<div class="studio-stage-grid">${cardsHtml}</div>${detailHtml}`;
}

async function loadPipelineData() {
  if (!state.projectId) return;
  try {
    state.pipelineData = await apiJson(`/api/studio/projects/${state.projectId}/pipeline`);
    state.pipelineProjectId = state.projectId;
    mountPipelineBoard();
  } catch (err) {
    toast(`阶段看板加载失败：${err.message}`);
  }
}

async function loadCharactersData() {
  if (!state.projectId) return;
  try {
    state.charData = await apiJson(`/api/studio/projects/${state.projectId}/characters`);
    state.charProjectId = state.projectId;
    mountCharacterGallery();
  } catch (err) {
    toast(`人物档案加载失败：${err.message}`);
  }
}

function isSummariesDocsRoute() {
  const r = parseRoute();
  return Boolean(!state.activePage && r.projectId && r.view === 'docs' && r.docId === 'summaries');
}

function mountSummariesPanel() {
  const host = document.getElementById('content');
  const existing = document.getElementById('studio-summaries-panel');
  if (!isSummariesDocsRoute() || !state.summariesData || !host) {
    if (existing) existing.remove();
    return;
  }
  const data = state.summariesData;
  const groups = [
    ['卷总摘要（vol-*）', data.volumes || []],
    ['单元弧摘要（arc-*）', data.arcs || []],
    ['卷前筹备包（*-prep）', data.preps || []],
    ['其他折叠文档', data.others || []],
  ].filter(([, list]) => list.length > 0);
  if (!groups.length && !state.activeSummaryDoc) {
    if (existing) existing.remove();
    return;
  }
  let el = existing;
  if (!el) {
    el = document.createElement('section');
    el.id = 'studio-summaries-panel';
    el.className = 'studio-panel studio-summaries-panel';
    host.prepend(el);
  }
  if (state.activeSummaryDoc) {
    el.innerHTML = `
      <div class="studio-card-top" style="margin-bottom:10px">
        <button type="button" class="ghost-btn" data-studio-act="sum-close">← 收起分层摘要</button>
        <span class="studio-card-meta">${e(state.activeSummaryDoc.path)}</span>
      </div>
      <div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.activeSummaryDoc.text)}</div></div>
    `;
    return;
  }
  el.innerHTML = `
    <p class="studio-panel-title">分层折叠摘要（summaries/）</p>
    <div class="studio-sum-groups">
      ${groups.map(([label, list]) => `
        <div class="studio-sum-group">
          <span class="studio-sum-label">${e(label)}</span>
          <div class="studio-sum-chips">
            ${list.map((it) => `<button type="button" class="ghost-btn studio-sum-chip" data-studio-act="sum-open" data-path="${e(it.path)}">${e(it.name)}</button>`).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

async function loadSummariesData() {
  if (!state.projectId) return;
  try {
    state.summariesData = await apiJson(`/api/studio/projects/${state.projectId}/summaries`);
    state.summariesProjectId = state.projectId;
    mountSummariesPanel();
  } catch (err) {
    toast(`分层摘要加载失败：${err.message}`);
  }
}

async function openKnowledgeModal(fileName = '') {
  let dlg = document.getElementById('studio-kb-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'studio-kb-dialog';
    dlg.className = 'sheet-dialog studio-modal studio-kb-modal';
    document.body.appendChild(dlg);
  }
  if (!state.knowledgeList) {
    state.knowledgeList = (await apiJson('/api/studio/knowledge')).files || [];
  }
  const files = state.knowledgeList;
  const target = fileName || state.activeKnowledgeDoc?.file || files.find((f) => f.file !== 'README.md')?.file || files[0]?.file || '';
  if (target && state.activeKnowledgeDoc?.file !== target) {
    state.activeKnowledgeDoc = await apiJson(`/api/studio/knowledge?file=${encodeURIComponent(target)}`);
  }
  const tabsHtml = files.map((f) => `<button type="button" class="doc-tab studio-nav-tab" data-studio-act="pick-kb" data-file="${e(f.file)}"${state.activeKnowledgeDoc?.file === f.file ? ' aria-current="true"' : ''}>${e(f.title.replace(/（.*?）$/, ''))}</button>`).join('');
  dlg.innerHTML = `
    <div class="studio-kb-head">
      <div>
        <h2>创作方法论</h2>
        <p class="studio-modal-desc">来自仓库 <code>docs/knowledge/</code>，跨题材通用。</p>
      </div>
      <button type="button" class="ghost-btn" data-studio-act="close-kb">关闭</button>
    </div>
    ${files.length ? `<div class="studio-subtabs" role="tablist">${tabsHtml}</div><div class="studio-kb-body markdown">${renderMarkdown(state.activeKnowledgeDoc?.text || '')}</div>` : '<p class="studio-empty">未找到方法论文档。</p>'}
  `;
  if (!dlg.open) dlg.showModal();
}

function renderHealthSummaryHtml(health, compact = false) {
  if (!health) {
    return `<div class="studio-health-bar"><span class="studio-card-meta">点击右侧按钮运行定稿结账、Wiki 一致性与跨章接缝体检。</span><button type="button" class="ghost-btn" data-studio-act="refresh-health">运行体检</button></div>`;
  }
  const st = health.settlement || {};
  const wl = health.wikiLint || {};
  const ws = wl.stats || {};
  const sm = health.seamSummary || {};
  const wikiIssueTotal = (wl.issues || []).length;
  const tiles = `
    <div class="studio-tile-grid cols-3">
      ${statTile('定稿结账', st.checkedCount ? `${st.passedCount}/${st.checkedCount}` : '—', st.passed ? '全部达标' : '存在缺失项', st.checkedCount ? (st.passed ? 'ok' : 'fail') : '')}
      ${statTile('Wiki 体检', `${ws.totalPages ?? 0} 页`, wikiIssueTotal ? `${wikiIssueTotal} 处问题` : '零断链冲突', wikiIssueTotal ? 'fail' : 'ok')}
      ${statTile('跨章接缝', `${sm.pairCount ?? 0} 对`, sm.warningCount ? `${sm.warningCount} 条提醒` : '字段齐全', sm.warningCount ? 'warn' : 'ok')}
    </div>
  `;
  const issueLines = [];
  for (const r of (st.issues || [])) {
    for (const iss of (r.issues || [])) {
      issueLines.push(`<div class="studio-health-issue is-${e(iss.severity)}">[结账 · 第${r.chapterNumber}章] ${e(iss.message)}</div>`);
    }
  }
  for (const iss of (wl.issues || []).slice(0, compact ? 4 : 20)) {
    issueLines.push(`<div class="studio-health-issue is-${e(iss.severity || 'error')}">[Wiki · ${e(iss.file || '')}] ${e(iss.message)}</div>`);
  }
  for (const item of (sm.items || []).slice(0, compact ? 3 : 12)) {
    issueLines.push(`<div class="studio-health-issue is-warning">[接缝 · 第${item.fromChapter}→${item.toChapter}章] ${e((item.warnings || []).join('；'))}</div>`);
  }
  const ts = health.checkedAt ? health.checkedAt.slice(11, 19) : '';
  return `
    <div class="studio-panel studio-health-panel">
      <div class="studio-card-top" style="margin-bottom:10px">
        <span class="studio-panel-title" style="margin:0">工程健康体检${ts ? ` <small class="studio-card-meta">(${e(ts)})</small>` : ''}</span>
        <button type="button" class="ghost-btn" data-studio-act="refresh-health">重新体检</button>
      </div>
      ${tiles}
      ${issueLines.length ? `<div class="studio-health-issues">${issueLines.join('')}</div>` : '<p class="studio-card-note" style="margin-top:8px">结账、Wiki 链接与跨章接缝全部通过，无异常提醒。</p>'}
    </div>
  `;
}

function isPeopleDocsRoute() {
  const r = parseRoute();
  return Boolean(!state.activePage && r.projectId && ((r.view === 'docs' && (!r.docId || r.docId === 'people')) || r.view === 'people'));
}

function filterCharacters(data) {
  const q = state.charQuery.trim().toLowerCase();
  return (data.characters || []).filter((c) => {
    if (state.charFilter === 'avatar' && !c.avatarUrl) return false;
    if (state.charFilter === 'core' && c.tier !== 'core') return false;
    if (q && !(`${c.name} ${c.role} ${c.personality} ${c.signature} ${c.markdown || ''}`.toLowerCase().includes(q))) return false;
    return true;
  });
}

function renderCharGridHtml(data) {
  const list = filterCharacters(data);
  if (!list.length) return '<p class="studio-empty">没有符合筛选条件的角色。</p>';
  return list.map((c) => {
    const media = c.avatarUrl
      ? `<img class="studio-char-img" src="${e(c.avatarUrl)}" alt="${e(c.name)} 全身像" loading="lazy">`
      : `<div class="studio-char-placeholder" aria-hidden="true"><span class="studio-char-seal">${e(c.name.slice(0, 1))}</span><small>${c.tier === 'core' ? '核心待绘' : '待绘立绘'}</small></div>`;
    const badge = c.appearances > 0 ? `<span class="studio-char-count">${c.appearances} 章</span>` : '';
    const sub = c.role || c.personality || '暂无简介';
    return `
      <button type="button" class="studio-char-card${c.avatarUrl ? ' has-art' : ''}" data-studio-act="open-char" data-name="${e(c.name)}">
        <div class="studio-char-frame">${media}${badge}</div>
        <div class="studio-char-meta">
          <div class="studio-char-name-row"><strong>${e(c.name)}</strong>${c.tier === 'core' ? '<span class="studio-char-tier">核心</span>' : ''}</div>
          <p class="studio-char-role">${e(sub)}</p>
        </div>
      </button>
    `;
  }).join('');
}

function renderCharDossierHtml(data) {
  const list = filterCharacters(data);
  if (!list.length) return '<p class="studio-empty">没有符合筛选条件的角色。</p>';
  const tiers = [
    ['core', '核心角色'],
    ['major', '重要配角'],
    ['support', '其他角色'],
  ];
  const groups = tiers
    .map(([key, label]) => ({ key, label, items: list.filter((c) => (c.tier || 'support') === key) }))
    .filter((g) => g.items.length > 0);
  const nameSet = new Set((data.characters || []).map((c) => c.name));
  const linkify = (md) => renderWikiMarkdown(md || '').replace(
    /<button type="button" class="studio-wikilink" data-studio-act="wiki-open" data-path="[^"]*">([^<]+)<\/button>/g,
    (m, label) => (nameSet.has(label.trim())
      ? `<button type="button" class="studio-wikilink" data-studio-act="open-char" data-name="${e(label.trim())}">${e(label.trim())}</button>`
      : m),
  );

  const tocHtml = `
    <aside class="studio-char-toc" aria-label="人物目录">
      <p class="doc-toc-title">人物目录（${list.length}）</p>
      ${groups.map((g) => `
        <div class="studio-char-toc-group">
          <span class="studio-char-toc-heading">${e(g.label)}（${g.items.length}）</span>
          ${g.items.map((c) => `<button type="button" class="studio-char-toc-link" data-studio-act="scroll-char" data-name="${e(c.name)}">${e(c.name)}</button>`).join('')}
        </div>
      `).join('')}
    </aside>
  `;

  const bodyHtml = groups.map((g) => `
    <section class="studio-char-group">
      <h3 class="studio-char-group-title">${e(g.label)} <span>${g.items.length}</span></h3>
      <div class="studio-char-dossier-list">
        ${g.items.map((c) => {
          const thumb = c.avatarUrl
            ? `<img src="${e(c.avatarUrl)}" alt="${e(c.name)}" loading="lazy">`
            : `<span>${e(c.name.slice(0, 1))}</span>`;
          const rangeText = c.firstChapter
            ? `第 ${c.firstChapter}${c.lastChapter && c.lastChapter !== c.firstChapter ? `–${c.lastChapter}` : ''} 章`
            : '';
          const meta = [
            c.appearances > 0 ? `出场 ${c.appearances} 章` : '设定角色',
            rangeText,
          ].filter(Boolean).join(' · ');
          const tierLabel = c.tier === 'core' ? '<span class="studio-char-tier">核心</span>' : (c.tier === 'major' ? '<span class="studio-char-tier is-major">重要</span>' : '');
          return `
            <article class="studio-char-entry" data-char-anchor="${e(c.name)}">
              <div class="studio-char-entry-head">
                <button type="button" class="studio-char-thumb" data-studio-act="open-char" data-name="${e(c.name)}" title="查看大图与详情">${thumb}</button>
                <div class="studio-char-entry-meta">
                  <div class="studio-char-name-row">
                    <h4>${e(c.name)}</h4>${tierLabel}
                    <button type="button" class="studio-text-btn" data-studio-act="open-char" data-name="${e(c.name)}">大图详情</button>
                  </div>
                  <p class="studio-char-entry-sub">${e(meta)}</p>
                </div>
              </div>
              <div class="studio-char-entry-body markdown">${linkify(c.markdown)}</div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `).join('');

  return `<div class="studio-char-dossier-layout"><div class="studio-char-dossier-main">${bodyHtml}</div>${tocHtml}</div>`;
}

function mountCharacterGallery() {
  const content = document.getElementById('content');
  if (!content) return;
  const article = content.querySelector(':scope > article.markdown');
  const existing = document.getElementById('studio-char-wrap');
  if (!isPeopleDocsRoute() || !article) {
    existing?.remove();
    if (article) article.hidden = false;
    return;
  }
  const data = state.charData;
  if (!data || data.projectId !== state.projectId) return;

  let wrap = existing;
  if (!wrap) {
    wrap = document.createElement('section');
    wrap.id = 'studio-char-wrap';
    wrap.className = 'studio-char-wrap';
    article.before(wrap);
  }
  const mode = state.charViewMode === 'raw' ? 'raw' : (state.charViewMode === 'dossier' ? 'dossier' : 'gallery');
  const isRaw = mode === 'raw';
  article.hidden = !isRaw;
  const docToc = content.querySelector(':scope > .doc-toc');
  if (docToc) docToc.hidden = !isRaw;
  const notice = document.getElementById('document-notice');
  if (notice && !isRaw) notice.hidden = true;

  const filters = [
    ['all', `全部 ${data.total}`],
    ['avatar', `已有立绘 ${data.withAvatar}`],
    ['core', `核心 ${data.coreCount}`],
  ];
  const summaryHtml = isRaw
    ? `当前显示开篇立项初稿 <code>00-人物档案.md</code> · 完整 <strong>${data.total}</strong> 位角色请切换至「图鉴视图」或「文字档案」`
    : `共 <strong>${data.total}</strong> 位角色 · 已有立绘 <strong>${data.withAvatar}</strong> 位${data.source === 'wiki' ? '（数据来自 wiki/characters/）' : ''}`;
  const toolbarHtml = isRaw ? '' : `
    <div class="studio-char-toolbar">
      <div class="studio-char-filters">
        ${filters.map(([k, lbl]) => `<button type="button" class="filter-chip" data-studio-act="char-filter" data-filter="${k}" aria-pressed="${state.charFilter === k}">${e(lbl)}</button>`).join('')}
      </div>
      <input id="studio-char-search" class="studio-char-search" type="search" placeholder="搜索姓名 / 身份 / 设定" value="${e(state.charQuery)}">
    </div>
  `;
  const mainHtml = mode === 'gallery'
    ? `<div id="studio-char-grid" class="studio-char-grid">${renderCharGridHtml(data)}</div>`
    : (mode === 'dossier'
      ? `<div id="studio-char-dossier">${renderCharDossierHtml(data)}</div>`
      : '<p class="studio-char-raw-note">提示：此文档仅保留开篇立项时的初始设定，不会随连载自动追加全部新登场人物。</p>');

  wrap.innerHTML = `
    <div class="studio-char-topbar">
      <div class="segmented small" role="group" aria-label="人物视图切换">
        <button type="button" data-studio-act="char-view" data-mode="gallery" aria-pressed="${mode === 'gallery'}">图鉴视图</button>
        <button type="button" data-studio-act="char-view" data-mode="dossier" aria-pressed="${mode === 'dossier'}">文字档案</button>
        <button type="button" data-studio-act="char-view" data-mode="raw" aria-pressed="${mode === 'raw'}">立项初稿</button>
      </div>
      <span class="studio-char-summary">${summaryHtml}</span>
    </div>
    ${toolbarHtml}
    ${mainHtml}
  `;
}

function renderCharDetailHtml(c) {
  const media = c.avatarUrl
    ? `<img class="studio-char-detail-img" src="${e(c.avatarUrl)}" alt="${e(c.name)} 全身像">`
    : `<div class="studio-char-placeholder is-large" aria-hidden="true"><span class="studio-char-seal">${e(c.name.slice(0, 1))}</span><small>暂未生成全身像</small></div>`;
  const rangeText = c.firstChapter ? `首见第 ${c.firstChapter} 章${c.lastChapter && c.lastChapter !== c.firstChapter ? ` · 末见第 ${c.lastChapter} 章` : ''}` : '';
  const bodyMd = renderWikiMarkdown(c.markdown || '').replace(/\[\[([^\]<>]+)\]\]/g, (_, n) => `<button type="button" class="studio-wikilink" data-studio-act="open-char" data-name="${e(n)}">${e(n)}</button>`);
  return `
    <div class="studio-char-detail-head">
      <div>
        <h2>${e(c.name)}${c.tier === 'core' ? ' <span class="studio-char-tier">核心</span>' : ''}</h2>
        <p class="studio-modal-desc" style="margin:0">${c.appearances > 0 ? `出场 ${c.appearances} 章` : '设定角色'}${rangeText ? ` · ${e(rangeText)}` : ''}</p>
      </div>
      <button type="button" class="ghost-btn" data-studio-act="close-char-modal">关闭</button>
    </div>
    <div class="studio-char-detail-body">
      <div class="studio-char-detail-art">${media}</div>
      <div class="studio-char-detail-info">
        <div class="markdown">${bodyMd}</div>
      </div>
    </div>
  `;
}

function openCharModal(name) {
  const data = state.charData;
  if (!data?.characters?.length) return;
  const ch = data.characters.find((x) => x.name === name);
  if (!ch) {
    toast(`暂未收录「${name}」的独立人物卡`);
    return;
  }
  state.activeCharName = name;
  let dlg = document.getElementById('studio-char-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'studio-char-dialog';
    dlg.className = 'studio-char-dialog';
    document.body.appendChild(dlg);
  }
  dlg.innerHTML = renderCharDetailHtml(ch);
  // 将详情中的 [[角色名]] 与普通 Wiki 链接也绑定到卡片切换
  dlg.querySelectorAll('.studio-wikilink').forEach((btn) => {
    const label = btn.textContent.trim();
    if (data.characters.some((x) => x.name === label)) {
      btn.dataset.studioAct = 'open-char';
      btn.dataset.name = label;
    }
  });
  if (!dlg.open) dlg.showModal();
}

function renderDrawerBody() {
  if (state.drawerTab === 'prose') {
    const r = state.proseReport;
    if (!r) return '<p class="studio-empty">正在检测…</p>';
    const tiles = `<div class="studio-tile-grid cols-3">${statTile('字数', r.wordCount)}${statTile('须改', r.summary.critical + r.summary.high, '', r.summary.critical + r.summary.high ? 'fail' : 'ok')}${statTile('建议 / 提示', `${r.summary.medium} / ${r.summary.low}`, '', r.summary.medium ? 'warn' : '')}</div>`;
    if (!r.issues.length) return `${tiles}<p class="studio-empty">未命中去 AI 味、长段或别名冲突。</p>`;
    return `${tiles}<div class="studio-cards">${r.issues.map((item) => `
      <div class="studio-card is-clickable" data-studio-jump="${e(item.excerpt)}">
        <div class="studio-card-top">
          <span class="studio-card-left"><span class="studio-chip ${e(item.severity)}">${e(LABELS.sev[item.severity] || item.severity)}</span><span class="studio-card-meta">第 ${item.line} 行</span></span>
          <span class="studio-card-meta">${e(item.ruleName)}</span>
        </div>
        <div class="studio-card-body">${e(item.excerpt)}</div>
        <div class="studio-card-note">命中「${e(item.match)}」 · ${e(item.suggestion || '')}</div>
      </div>`).join('')}</div>`;
  }

  if (state.drawerTab === 'contract') {
    const c = state.chapterContract;
    if (!c) return '<p class="studio-empty">正在读取本章合同…</p>';
    if (!c.exists) return '<div class="studio-card"><div class="studio-card-body">写作计划中暂未登记本章蓝图。</div></div>';
    const listBlock = (label, items, emptyText) => `
      <div class="studio-card">
        <div class="studio-panel-title">${e(label)}</div>
        ${items.length
          ? `<ul class="studio-contract-list">${items.map((it) => `<li>${e(it)}</li>`).join('')}</ul>`
          : `<div class="studio-card-note">${e(emptyText)}</div>`}
      </div>`;
    return `
      <div class="studio-cards">
        <div class="studio-card">
          <div class="studio-card-top">
            <span class="studio-panel-title" style="margin:0">时间与承接</span>
            <span class="studio-chip ${c.locked ? 'overdue' : 'open'}">${c.locked ? '已锁定' : e(c.status)}</span>
          </div>
          <div class="studio-card-note"><strong>时间坐标：</strong>${e(c.sceneTime || '未填写')}</div>
          <div class="studio-card-note" style="margin-top:6px"><strong>开头承接：</strong>${e(c.openingBridge || '（首章或未填写）')}</div>
          ${c.characters.length ? `<div class="studio-card-note" style="margin-top:6px"><strong>计划出场：</strong>${e(c.characters.join('、'))}</div>` : ''}
        </div>
        ${listBlock('必现要点（mustInclude）', c.mustInclude, '未配置必现要点')}
        ${listBlock('严禁写入（mustAvoid）', c.mustAvoid, '未配置禁写红线')}
        <div class="studio-card">
          <div class="studio-panel-title">章末钩子目标</div>
          <div class="studio-card-body">${e(c.hook || '未填写')}</div>
        </div>
      </div>
    `;
  }

  if (state.drawerTab === 'diff') {
    const d = state.diffData;
    if (!d) return '<p class="studio-empty">正在对比上一版…</p>';
    if (!d.hasSnapshot) return '<div class="studio-card"><div class="studio-card-body">暂无上一版快照</div><div class="studio-card-note">经由 write_guard.mjs 改写正文后，此处自动保存并展示段落级与字级增删对照。</div></div>';
    const snapTime = d.snapshotUpdatedAt ? d.snapshotUpdatedAt.slice(5, 16).replace('T', ' ') : '';
    const stats = `<div class="studio-tile-grid cols-2">${statTile('字数变化', `+${d.addedWords ?? 0} / -${d.removedWords ?? 0}`, snapTime ? `对比 ${snapTime}` : '对比上一版')}${statTile('改动处', `${d.changeBlocks ?? 0} 处`, `共 ${d.changedLines ?? 0} 行`, (d.changeBlocks ?? 0) > 0 ? 'warn' : 'ok')}</div>`;
    const bar = `<div class="studio-diff-toolbar"><span class="segmented small" role="group"><button type="button" data-studio-act="diff-mode" data-mode="changed" aria-pressed="${state.diffMode === 'changed'}">仅看改动</button><button type="button" data-studio-act="diff-mode" data-mode="all" aria-pressed="${state.diffMode === 'all'}">全章</button></span><button type="button" class="ghost-btn studio-diff-sbs-btn" data-studio-act="open-diff-modal">全屏并排</button></div>`;
    return `${stats}${bar}${renderDiffBody(d)}`;
  }

  const seg = `<div class="segmented small studio-seg-full" role="group" aria-label="批注类型">${REVIEW_TYPES.map((t) => `<button type="button" data-studio-act="pick-rev-type" data-value="${e(t.value)}" aria-pressed="${state.selectedReviewType === t.value}">${e(t.label)}</button>`).join('')}</div>`;
  const form = `
    <div class="studio-panel">
      <form class="studio-form" id="studio-review-form">
        <input type="hidden" name="type" value="${e(state.selectedReviewType)}">
        ${seg}
        <input name="excerpt" placeholder="引用原句片段（可选，点击可定位正文）">
        <textarea name="note" required placeholder="写下修改意见，保存后交由 Agent 处理"></textarea>
        <div class="studio-form-foot end"><button type="submit" class="studio-solid-btn">保存批注</button></div>
      </form>
    </div>
  `;
  const list = state.reviews.length
    ? `<div class="studio-cards">${state.reviews.map((item) => `
        <div class="studio-card${item.status === 'resolved' ? ' is-done' : ''}">
          <div class="studio-card-top">
            <span class="studio-chip ${item.status === 'resolved' ? 'resolved' : 'medium'}">${item.status === 'resolved' ? '已处理' : e(LABELS.rev[item.type] || item.type)}</span>
            <span class="studio-card-meta">${e((item.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
          </div>
          ${item.excerpt ? `<button type="button" class="studio-quote studio-text-btn" style="text-decoration:none" data-studio-jump="${e(item.excerpt)}">「${e(item.excerpt)}」</button>` : ''}
          <div class="studio-card-body">${e(item.note)}</div>
          <div class="studio-card-foot">
            <span class="studio-actions-inline">
              <button type="button" class="studio-text-btn" data-studio-act="resolve-review" data-id="${e(item.id)}" data-next="${item.status === 'resolved' ? 'open' : 'resolved'}">${item.status === 'resolved' ? '重新打开' : '标记已处理'}</button>
              <button type="button" class="studio-text-btn danger" data-studio-act="delete-review" data-id="${e(item.id)}">删除</button>
            </span>
          </div>
        </div>`).join('')}</div>`
    : '<p class="studio-empty">本章暂无批注。</p>';
  return form + list;
}

/* 主区扩展页：协作（留言对话 / 任务清单）& 账本与设定集 */
function renderActivePage() {
  if (!state.activePage || !state.projectId) return;
  const content = document.getElementById('content');
  const docTabs = document.getElementById('doc-tabs');
  if (!content) return;
  if (docTabs) docTabs.hidden = true;
  content.classList.remove('reading');

  if (state.activePage === 'overview') {
    const ov = state.overviewData;
    if (!ov) {
      content.innerHTML = '<section class="studio-page"><p class="studio-empty">正在读取作品扉页…</p></section>';
      return;
    }
    const fmtWords = (n) => (n >= 10000 ? `${(n / 10000).toFixed(1)} 万字` : `${n} 字`);
    const fsVal = ov.foreshadow ? `${ov.foreshadow.resolved}/${ov.foreshadow.total}` : '—';
    const fsSub = ov.foreshadow
      ? (ov.foreshadow.open === 0 ? '全部闭环' : `进行中 ${ov.foreshadow.open}`)
      : '未建账本';
    const coverHtml = ov.coverUrl
      ? `<img class="studio-ov-cover-img" src="${e(ov.coverUrl)}" alt="${e(ov.title)} 封面">`
      : `<div class="studio-ov-cover-fallback" aria-hidden="true"><span class="studio-ov-seal">書</span><strong>${e(ov.title.slice(0, 12))}</strong></div>`;
    const tagsHtml = (ov.tags || []).map((t) => `<span class="studio-ov-tag">${e(t)}</span>`).join('');
    const bgStyle = ov.coverUrl ? ` style="--ov-cover:url('${e(ov.coverUrl)}')"` : '';
    const contractHtml = ov.coreContract
      ? `<div class="studio-panel studio-ov-card"><p class="studio-panel-title">北极星核心契约</p><p class="studio-ov-text">${e(ov.coreContract)}</p></div>`
      : '';
    const charsHtml = (ov.protagonist || ov.goldenFinger)
      ? `<div class="studio-ov-grid-2">
          ${ov.protagonist ? `<div class="studio-panel studio-ov-card"><p class="studio-panel-title">主角档案</p><p class="studio-ov-text">${e(ov.protagonist)}</p></div>` : ''}
          ${ov.goldenFinger ? `<div class="studio-panel studio-ov-card"><p class="studio-panel-title">核心机制</p><p class="studio-ov-text">${e(ov.goldenFinger)}</p></div>` : ''}
        </div>`
      : '';
    const readHref = `#/projects/${encodeURIComponent(state.projectId)}/read`;
    const progHref = `#/projects/${encodeURIComponent(state.projectId)}/progress`;
    let readProgressHtml = '';
    try {
      const READ_WPM = 400;
      const d = new Date();
      const tk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const readList = JSON.parse(localStorage.getItem(`novel-workbench:readChapters:${state.projectId}`) || '[]');
      const readCount = Array.isArray(readList) ? readList.length : 0;
      const st = JSON.parse(localStorage.getItem(`novel-workbench:readStats:${tk}`) || '{"seconds":0,"chapters":[]}');
      const todayMin = Math.round((Number(st.seconds) || 0) / 60);
      const todayCh = Array.isArray(st.chapters) ? st.chapters.length : 0;
      const totalCh = Math.max(1, Number(ov.writtenChapters || ov.totalChapters || 1));
      const pct = Math.min(100, Math.round((readCount / totalCh) * 100));
      const avgWords = ov.totalWords > 0 && ov.writtenChapters > 0 ? ov.totalWords / ov.writtenChapters : 2100;
      const remWords = Math.max(0, Math.round(ov.totalWords - readCount * avgWords));
      const remMin = Math.round(remWords / READ_WPM);
      const remText = remMin >= 60 ? `${Math.floor(remMin / 60)} 小时 ${remMin % 60} 分钟` : `${remMin} 分钟`;
      readProgressHtml = `
        <div class="studio-ov-progress">
          <span>整体进度 <strong>${readCount}/${totalCh} 章（${pct}%）</strong> · 全书剩约 <strong>${remText}</strong></span>
          <span class="studio-ov-progress-sep">|</span>
          <span>今日已读 <strong>${todayMin} 分钟</strong> · <strong>${todayCh} 章</strong></span>
        </div>`;
    } catch {}
    content.innerHTML = `
      <section class="studio-page studio-ov-page">
        <div class="studio-ov-hero${ov.coverUrl ? ' has-cover' : ''}"${bgStyle}>
          <div class="studio-ov-hero-bg" aria-hidden="true"></div>
          <div class="studio-ov-hero-inner">
            <div class="studio-ov-cover">${coverHtml}</div>
            <div class="studio-ov-meta">
              <div class="studio-ov-stage-row">
                <span class="studio-chip ${ov.stage === '已完结' ? 'resolved' : 'open'}">${e(ov.stage)}</span>
                ${ov.updatedAt ? `<span class="studio-ov-date">更新于 ${e(ov.updatedAt.slice(0, 10))}</span>` : ''}
              </div>
              <h2 class="studio-ov-title">${e(ov.title)}</h2>
              <div class="studio-ov-tags">${tagsHtml}</div>
              <div class="studio-ov-actions">
                <a class="studio-solid-btn" href="${readHref}">${ov.writtenChapters > 0 ? '继续阅读' : '开始阅读'}</a>
                <a class="ghost-btn" href="${progHref}">查看目录</a>
                <button type="button" class="ghost-btn" data-studio-act="ov-open-ledger">资料库</button>
              </div>
            </div>
          </div>
        </div>
        <div class="studio-tile-grid cols-4 studio-ov-stats">
          ${statTile('篇幅', `${ov.writtenChapters}/${ov.totalChapters} 章`, `定稿率 ${ov.completionRate}%`, ov.completionRate >= 100 ? 'ok' : '')}
          ${statTile('总字数', fmtWords(ov.totalWords), `每章≥${ov.minWordsPerChapter}字`)}
          ${statTile('伏笔闭环', fsVal, fsSub, ov.foreshadow && ov.foreshadow.open === 0 ? 'ok' : '')}
          ${statTile('状态', ov.stage, ov.writtenChapters === ov.finalizedChapters ? '全部已定稿' : `已定稿 ${ov.finalizedChapters} 章`)}
        </div>
        ${readProgressHtml}
        ${ov.premise ? `<div class="studio-panel studio-ov-card"><p class="studio-panel-title">作品简介</p><p class="studio-ov-text">${e(ov.premise)}</p></div>` : ''}
        ${renderHealthSummaryHtml(state.healthData, true)}
        ${contractHtml}
        ${charsHtml}
      </section>
    `;
    return;
  }

  if (state.activePage === 'collab') {
    const bookRel = state.projectStatus?.relativePath || '';
    const dlgCmd = `请按 AGENTS.md 读取 books/${bookRel}/dialogues.json 中未读的留言，与我分析讨论并把回复写回。`;
    const inboxCmd = `请按 AGENTS.md 处理 books/${bookRel}/inbox.json 中的待办任务，并检查 reviews/ 下未解决的批注。`;
    const subTabs = [
      ['dialogues', '留言对话'],
      ['inbox', '任务清单'],
    ];

    let bodyHtml = '';
    if (state.collabTab === 'dialogues') {
      const threads = state.dialogues?.threads || [];
      if (!state.activeThreadId && threads.length) state.activeThreadId = threads[0].id;
      const currentThread = threads.find((t) => t.id === state.activeThreadId) || null;
      const tiles = `<div class="studio-tile-grid cols-3">${statTile('未读留言', state.dialogues?.unreadCount ?? 0, '', state.dialogues?.unreadCount ? 'fail' : 'ok')}${statTile('进行中话题', state.dialogues?.openThreads ?? 0)}${statTile('全部话题', threads.length)}</div>`;

      const newForm = state.newThreadOpen ? `
        <div class="studio-panel">
          <p class="studio-panel-title">发起新讨论话题</p>
          <form class="studio-form" id="studio-new-thread-form">
            <div class="studio-form-row">
              <input name="title" placeholder="话题标题（可选，默认取首句）">
              <input name="chapterNumber" type="number" min="1" placeholder="关联章节号（可选）" value="${state.chapterNumber || ''}">
            </div>
            <input name="excerpt" placeholder="引用正文原句（可选，方便 Agent 定位）">
            <textarea name="content" required placeholder="写下你的想法、疑问或优化方向，回到 Antigravity 说“看下前端留言”即可一起讨论"></textarea>
            <div class="studio-form-foot end">
              <button type="button" class="ghost-btn" data-studio-act="toggle-new-thread">取消</button>
              <button type="submit" class="studio-solid-btn">保存留言</button>
            </div>
          </form>
        </div>
      ` : '';

      const threadList = threads.length
        ? `<div class="studio-dlg-list">${threads.map((th) => {
            const hasUnread = (th.messages || []).some((m) => m.role === 'user' && m.status === 'unread');
            return `
              <button type="button" class="studio-thread-item" data-studio-act="pick-thread" data-id="${e(th.id)}" aria-current="${currentThread?.id === th.id}">
                <div class="studio-thread-meta">
                  <span class="studio-chip ${th.status === 'resolved' ? 'resolved' : (hasUnread ? 'unread' : 'open')}">${th.status === 'resolved' ? '已完结' : (hasUnread ? '未读' : '进行中')}</span>
                  <span>${th.chapterNumber ? `第 ${th.chapterNumber} 章` : '全书'} · ${(th.messages || []).length} 条</span>
                </div>
                <span class="studio-thread-title">${e(th.title)}</span>
                <div class="studio-thread-meta"><span>${e((th.updatedAt || th.createdAt || '').slice(5, 16).replace('T', ' '))}</span></div>
              </button>`;
          }).join('')}</div>`
        : '<div class="studio-panel"><p class="studio-empty">还没有留言话题，点右上角「新建留言」开始。</p></div>';

      const pane = currentThread ? `
        <div class="studio-dlg-pane">
          <div class="studio-dlg-head">
            <button type="button" class="studio-text-btn studio-back-btn" data-studio-act="back-thread-list">← 返回话题列表</button>
            <div class="studio-card-top">
              <h3>${e(currentThread.title)}</h3>
              <span class="studio-chip ${currentThread.status === 'resolved' ? 'resolved' : 'open'}">${currentThread.status === 'resolved' ? '已完结' : '进行中'}</span>
            </div>
            ${currentThread.excerpt ? `<div class="studio-quote">「${e(currentThread.excerpt)}」</div>` : ''}
            <div class="studio-actions-inline" style="margin-top:6px">
              <button type="button" class="studio-text-btn" data-studio-act="thread-to-inbox" data-id="${e(currentThread.id)}">转为任务</button>
              <button type="button" class="studio-text-btn" data-studio-act="resolve-thread" data-id="${e(currentThread.id)}">${currentThread.status === 'resolved' ? '重新打开' : '标为已完结'}</button>
              <button type="button" class="studio-text-btn danger" data-studio-act="delete-thread" data-id="${e(currentThread.id)}">删除</button>
            </div>
          </div>
          <div class="studio-msg-list">
            ${(currentThread.messages || []).map((m) => `
              <div class="studio-msg ${m.role === 'agent' ? 'agent' : 'user'}">
                <div class="studio-msg-meta">
                  <span>${e(m.author || (m.role === 'agent' ? 'Agent' : '作者'))}</span>
                  ${m.role === 'user' && m.status === 'unread' ? '<span class="studio-chip unread">待阅</span>' : ''}
                  ${m.role === 'user' && m.status === 'replied' ? '<span class="studio-chip replied">已阅</span>' : ''}
                  <span>${e((m.createdAt || '').slice(5, 16).replace('T', ' '))}</span>
                </div>
                <div class="studio-msg-text">${e(m.content)}</div>
              </div>`).join('')}
          </div>
          <form class="studio-form" id="studio-reply-form" style="padding-top:10px;border-top:1px solid var(--hairline)">
            <input type="hidden" name="threadId" value="${e(currentThread.id)}">
            <textarea name="content" required placeholder="继续补充你的想法或追问……"></textarea>
            <div class="studio-form-foot end"><button type="submit" class="studio-solid-btn">发送留言</button></div>
          </form>
        </div>
      ` : '<div class="studio-dlg-pane"><p class="studio-empty">选择左侧话题查看对话，或发起新留言。</p></div>';

      const dlgModeClass = state.mobileThreadOpen && currentThread ? 'is-mobile-detail' : 'is-mobile-list';
      bodyHtml = `${tiles}${newForm}<div class="studio-dlg-layout ${dlgModeClass}">${threadList}${pane}</div>`;
    } else {
      const pendingCount = state.inboxTasks.filter((t) => t.status !== 'done').length;
      const doneCount = state.inboxTasks.length - pendingCount;
      const tiles = `<div class="studio-tile-grid cols-3">${statTile('待处理', pendingCount, '', pendingCount ? 'warn' : 'ok')}${statTile('已完成', doneCount, '', doneCount ? 'ok' : '')}${statTile('全部任务', state.inboxTasks.length)}</div>`;
      const list = state.inboxTasks.length
        ? `<div class="studio-cards">${state.inboxTasks.map((t) => `
            <div class="studio-card${t.status === 'done' ? ' is-done' : ''}">
              <div class="studio-card-top">
                <span class="studio-card-left">
                  <button type="button" class="studio-check-box${t.status === 'done' ? ' is-checked' : ''}" data-studio-act="toggle-inbox" data-id="${e(t.id)}" aria-label="${t.status === 'done' ? '重开任务' : '标记完成'}"></button>
                  <span class="studio-chip ${t.status === 'done' ? 'done' : 'pending'}">${t.status === 'done' ? '已完成' : '待处理'}</span>
                  <span class="studio-card-meta">${e(LABELS.task[t.type] || t.type)}${t.chapterNumber ? ` · 第 ${t.chapterNumber} 章` : ''}</span>
                </span>
                <span class="studio-card-meta">${e((t.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
              </div>
              <div class="studio-card-body">${e(t.prompt)}</div>
              <div class="studio-card-foot">
                <span class="studio-card-meta">${t.status === 'done' ? '已结项' : '等待 Agent 执行'}</span>
                <span class="studio-actions-inline">
                  <button type="button" class="studio-text-btn" data-studio-act="toggle-inbox" data-id="${e(t.id)}">${t.status === 'done' ? '重开' : '标完成'}</button>
                  <button type="button" class="studio-text-btn danger" data-studio-act="delete-inbox" data-id="${e(t.id)}">删除</button>
                </span>
              </div>
            </div>`).join('')}</div>`
        : '<p class="studio-empty">任务清单为空。可从留言对话一键转换，或在此直接登记。</p>';
      bodyHtml = `
        ${tiles}
        <div class="studio-panel">
          <p class="studio-panel-title">新建任务</p>
          <form class="studio-form" id="studio-inbox-form">
            <div class="studio-form-row">
              ${customSelect('inbox-type', 'type', TASK_OPTIONS, state.selectedInboxType)}
              <input name="chapterNumber" type="number" min="1" placeholder="章节号（可选）">
            </div>
            <textarea name="prompt" required placeholder="描述需要 AI 完成的事项，例如：把第 2 章结尾改为强冲突悬念钩子"></textarea>
            <div class="studio-form-foot end"><button type="submit" class="studio-solid-btn">加入任务</button></div>
          </form>
        </div>
        ${list}
      `;
    }

    content.innerHTML = `
      <section class="studio-page">
        <div class="studio-page-head">
          <div>
            <h2>协作</h2>
            <p class="studio-page-desc">留言存入 <code>dialogues.json</code>，任务存入 <code>inbox.json</code>；本地与远端终端 AI 均可直接读写。</p>
          </div>
          <span class="studio-actions-inline">
            ${state.collabTab === 'dialogues' ? '<button type="button" class="studio-solid-btn" data-studio-act="toggle-new-thread">新建留言</button>' : ''}
            <button type="button" class="ghost-btn" data-studio-act="copy-cmd" data-cmd="${e(state.collabTab === 'dialogues' ? dlgCmd : inboxCmd)}">${state.collabTab === 'dialogues' ? '复制读留言指令' : '复制执行指令'}</button>
          </span>
        </div>
        <div class="studio-subtabs" role="tablist">
          ${subTabs.map(([id, label]) => `<button type="button" class="doc-tab studio-nav-tab" data-studio-act="collab-tab" data-tab="${id}"${state.collabTab === id ? ' aria-current="true"' : ''}>${label}</button>`).join('')}
        </div>
        ${bodyHtml}
      </section>
    `;
    return;
  }

  // 统一「资料库」（合并原「资料」与「账本」，按内容维度分为：人物 / 剧情 / 关系图谱 / 规范 / 百科）
  const subTabs = [['characters', '人物'], ['plot', '剧情'], ['graph', '关系图谱'], ['rules', '规范'], ['wiki', '百科']];
  const libSwitch = (field, options, current) => `
    <div class="segmented small studio-lib-switch" role="group">
      ${options.map(([val, label]) => `<button type="button" data-studio-act="lib-sub" data-field="${field}" data-value="${val}" aria-pressed="${current === val}">${label}</button>`).join('')}
    </div>`;
  const curTab = subTabs.some(([id]) => id === state.ledgerTab) ? state.ledgerTab : 'plot';
  state.ledgerTab = curTab;
  let bodyHtml = '';

  if (curTab === 'characters') {
    const switcher = libSwitch('libCharSub', [['gallery', '角色档案'], ['timeline', '状态时间线'], ['raw', '档案原文']], state.libCharSub);
    if (state.libCharSub === 'timeline') {
      const tl = state.timelineData;
      if (!tl) {
        bodyHtml = switcher + '<p class="studio-empty">正在读取角色状态时间线…</p>';
      } else if (!tl.exists) {
        bodyHtml = switcher + '<p class="studio-empty">当前作品尚未建立 05-角色状态时间线.json。</p>';
      } else {
        const warnHtml = (tl.warnings || []).length
          ? `<div class="studio-panel studio-warn-box"><p class="studio-panel-title">时间线格式提醒</p>${tl.warnings.map((w) => `<div class="studio-health-issue is-warning">${e(w)}</div>`).join('')}</div>`
          : '';
        const charOpts = ['<option value="">全部角色</option>', ...(tl.characters || []).map((c) => `<option value="${e(c)}"${state.timelineChar === c ? ' selected' : ''}>${e(c)}</option>`)].join('');
        const toolbar = `
          <div class="studio-panel studio-tl-toolbar">
            <label class="studio-tl-field">视角截止（只看 &lt; 第 N 章）<input id="studio-tl-chapter" type="number" min="1" placeholder="最新" value="${e(state.timelineChapter)}"></label>
            <label class="studio-tl-field">筛选角色<select id="studio-tl-char" class="studio-native-select">${charOpts}</select></label>
            <button type="button" class="studio-solid-btn" data-studio-act="tl-apply">查看快照</button>
          </div>
        `;
        const entries = Object.entries(tl.snapshots || {});
        const cardsHtml = entries.length
          ? `<div class="studio-tl-grid">${entries.map(([name, snap]) => `
              <div class="studio-card">
                <div class="studio-card-top">
                  <strong class="studio-card-title">${e(name)}</strong>
                  <span class="studio-chip open">截至第 ${e(snap.asOfChapter)} 章</span>
                </div>
                ${snap.location ? `<div class="studio-card-note"><strong>位置：</strong>${e(snap.location)}</div>` : ''}
                ${snap.status ? `<div class="studio-card-note"><strong>状态：</strong>${e(snap.status)}</div>` : ''}
                ${snap.inventory_or_money ? `<div class="studio-card-note"><strong>资产/道具：</strong>${e(Array.isArray(snap.inventory_or_money) ? snap.inventory_or_money.join('、') : snap.inventory_or_money)}</div>` : ''}
                ${snap.known_facts ? `<div class="studio-card-note"><strong>已知事实：</strong>${e(Array.isArray(snap.known_facts) ? snap.known_facts.join('；') : snap.known_facts)}</div>` : ''}
                ${snap.unknown_or_misbelief ? `<div class="studio-card-note"><strong>未知/误解：</strong>${e(Array.isArray(snap.unknown_or_misbelief) ? snap.unknown_or_misbelief.join('；') : snap.unknown_or_misbelief)}</div>` : ''}
              </div>
            `).join('')}</div>`
          : '<p class="studio-empty">当前筛选条件下暂无状态快照。</p>';
        const evRows = (tl.events || []).slice(0, 40).map((ev) => `
          <div class="studio-card">
            <div class="studio-card-top">
              <span class="studio-card-left"><span class="studio-chip open">第 ${e(ev.chapter)} 章</span><strong>${e(ev.character || '未命名')}</strong></span>
              <span class="studio-card-meta">${e(ev.sceneTime || ev.location || '')}</span>
            </div>
            <div class="studio-card-note">${e([ev.status, ev.inventory_or_money, ev.known_facts].filter(Boolean).map((v) => (Array.isArray(v) ? v.join('、') : v)).join(' · '))}</div>
          </div>
        `).join('');
        const historyHtml = (tl.events || []).length
          ? `<details class="studio-panel studio-tl-history"><summary>历史变更流（共 ${tl.events.length} 条）</summary><div class="studio-cards" style="margin-top:10px">${evRows}</div></details>`
          : '';
        bodyHtml = switcher + warnHtml + toolbar + cardsHtml + historyHtml;
      }
    } else if (state.libCharSub === 'raw') {
      bodyHtml = switcher + (state.peopleDoc
        ? `<div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.peopleDoc.text || '')}</div></div>`
        : '<p class="studio-empty">正在读取 00-人物档案.md…</p>');
    } else {
      bodyHtml = switcher + (state.charData
        ? `<div class="studio-char-grid" id="studio-char-grid">${renderCharGridHtml(state.charData)}</div>`
        : '<p class="studio-empty">正在读取角色档案…</p>');
    }
  } else if (curTab === 'plot') {
    const switcher = libSwitch('libPlotSub', [['foreshadow', '伏笔阶梯'], ['summaries', '分层摘要'], ['outline', '大纲正文']], state.libPlotSub);
    if (state.libPlotSub === 'summaries') {
      const sd = state.summariesData;
      const groups = sd ? [
        ['卷总摘要（vol-*）', sd.volumes || []],
        ['单元弧摘要（arc-*）', sd.arcs || []],
        ['卷前筹备包（*-prep）', sd.preps || []],
        ['其他折叠文档', sd.others || []],
      ].filter(([, list]) => list.length > 0) : [];
      const foldHtml = state.activeSummaryDoc
        ? `<div class="studio-panel"><div class="studio-card-top" style="margin-bottom:10px"><button type="button" class="ghost-btn" data-studio-act="sum-close">← 返回列表</button><span class="studio-card-meta">${e(state.activeSummaryDoc.path)}</span></div><div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.activeSummaryDoc.text)}</div></div></div>`
        : (groups.length
          ? `<div class="studio-panel"><p class="studio-panel-title">分层折叠摘要（summaries/）</p><div class="studio-sum-groups">${groups.map(([label, list]) => `<div class="studio-sum-group"><span class="studio-sum-label">${e(label)}</span><div class="studio-sum-chips">${list.map((it) => `<button type="button" class="ghost-btn studio-sum-chip" data-studio-act="sum-open" data-path="${e(it.path)}">${e(it.name)}</button>`).join('')}</div></div>`).join('')}</div></div>`
          : '<div class="studio-card"><div class="studio-card-note">summaries/ 暂无弧/卷折叠摘要（每 10 章与每卷收官时生成）。</div></div>');
      const mainSumHtml = state.summaryDocMain
        ? `<div class="studio-panel" style="margin-top:12px"><p class="studio-panel-title">逐章摘要（99-章节摘要.md）</p><div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.summaryDocMain.text || '')}</div></div></div>`
        : '';
      bodyHtml = switcher + foldHtml + mainSumHtml;
    } else if (state.libPlotSub === 'outline') {
      bodyHtml = switcher + (state.outlineDoc
        ? `<div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.outlineDoc.text || '')}</div></div>`
        : '<p class="studio-empty">正在读取 01-大纲.md…</p>');
    } else {
      const fs = state.foreshadow;
      const s = fs?.stats || {};
      const currentCh = Number(fs?.currentChapter || 1);
      const tiles = `<div class="studio-tile-grid cols-5">${statTile('进行中', s.open ?? 0)}${statTile('逾期', s.overdue ?? 0, '', s.overdue ? 'fail' : 'ok')}${statTile('沉寂', s.dormant ?? 0, '', s.dormant ? 'warn' : '')}${statTile('潜伏中', s.scheduledLongRange ?? 0, '按台阶推进')}${statTile('已收', s.resolved ?? 0, '', s.resolved ? 'ok' : '')}</div>`;
      const form = `
        <div class="studio-panel">
          <p class="studio-panel-title">新增伏笔</p>
          <form class="studio-form" id="studio-foreshadow-form">
            <input name="title" required placeholder="伏笔名称，例如：旧终端凌晨重启的真正来源">
            <div class="studio-form-row">
              <input name="plantedChapter" type="number" min="1" placeholder="埋设章" value="1">
              <input name="expectedResolveChapter" type="number" min="1" placeholder="预期回收章（可选）">
            </div>
            <input name="notes" placeholder="补充说明（可选）">
            <div class="studio-form-foot end"><button type="submit" class="studio-solid-btn">添加伏笔</button></div>
          </form>
        </div>
      `;
      const alertMap = new Map((fs?.findings || []).map((f) => [f.id, f]));
      const urgencyMap = new Map();
      for (const r of (fs?.upcomingReveals || [])) urgencyMap.set(`${r.id}:${r.targetChapter}`, r.urgency);
      const items = (fs?.items || []).length
        ? `<div class="studio-cards">${fs.items.map((item) => {
            const alert = alertMap.get(item.id);
            const steps = Array.isArray(item.revealPlan) ? item.revealPlan : [];
            const hasFutureStep = steps.some((st) => !st?.done && Number(st?.chapter) > currentCh + 2);
            const tag = item.status === 'resolved'
              ? 'resolved'
              : (alert ? alert.kind : (hasFutureStep ? 'scheduled' : 'open'));
            const planted = Number(item.plantedChapter || 1);
            const expected = item.expectedResolveChapter ? Number(item.expectedResolveChapter) : null;
            const pct = item.status === 'resolved'
              ? 100
              : expected && expected >= planted
                ? Math.min(100, Math.max(8, Math.round(((currentCh - planted + 1) / Math.max(1, expected - planted + 1)) * 100)))
                : 32;
            const revealHtml = steps.length
              ? `<div class="studio-reveal-steps">${steps.map((st) => {
                  const sc = Number(st.chapter);
                  const stateKey = st.done ? 'done' : (urgencyMap.get(`${item.id}:${sc}`) || 'future');
                  return `<div class="studio-reveal-step st-${e(stateKey)}"><span class="studio-reveal-dot"></span><span class="studio-reveal-ch">第 ${sc} 章</span><span class="studio-reveal-stage">${e(st.stage || '推进')}</span><span class="studio-reveal-hint">${e(st.hint || '')}</span>${st.done ? '<span class="studio-reveal-badge">✓</span>' : (stateKey !== 'future' ? `<span class="studio-reveal-badge">${e(LABELS.reveal[stateKey] || stateKey)}</span>` : '')}</div>`;
                }).join('')}</div>`
              : '';
            return `
              <div class="studio-card${item.status === 'resolved' ? ' is-done' : ''}">
                <div class="studio-card-top">
                  <span class="studio-card-left">
                    <span class="studio-chip ${e(tag)}">${e(LABELS.fs[tag] || tag)}</span>
                    <strong class="studio-card-title" style="font-weight:400">${e(item.title)}</strong>
                  </span>
                  <span class="studio-card-meta">第 ${planted} 章 → ${expected ? `第 ${expected} 章` : '未定'}</span>
                </div>
                <div class="studio-span-track"><div class="studio-span-fill ${e(tag)}" style="width:${pct}%"></div></div>
                <div class="studio-span-labels"><span>埋设：第 ${planted} 章</span><span>${item.status === 'resolved' ? '已回收' : (expected ? `目标：第 ${expected} 章` : '长期暗线')}</span></div>
                ${item.notes ? `<div class="studio-card-note">${e(item.notes)}</div>` : ''}
                ${revealHtml}
                ${alert ? `<div class="studio-card-note">${e(alert.message)}</div>` : ''}
                <div class="studio-card-foot">
                  <span class="studio-card-meta">最近提及：第 ${item.lastMentionedChapter ?? planted} 章</span>
                  <span class="studio-actions-inline">
                    <button type="button" class="studio-text-btn" data-studio-act="resolve-fs" data-id="${e(item.id)}">${item.status === 'resolved' ? '重开' : '标已回收'}</button>
                    <button type="button" class="studio-text-btn danger" data-studio-act="delete-fs" data-id="${e(item.id)}">删除</button>
                  </span>
                </div>
              </div>`;
          }).join('')}</div>`
        : '<p class="studio-empty">伏笔账本为空。</p>';
      bodyHtml = switcher + tiles + form + items;
    }
  } else if (curTab === 'rules') {
    const switcher = libSwitch('libRuleSub', [['terms', '称谓与硬事实'], ['style', '文风基准']], state.libRuleSub);
    if (state.libRuleSub === 'style') {
      bodyHtml = switcher + (state.styleDoc
        ? `<div class="studio-wiki-doc"><div class="markdown">${renderMarkdown(state.styleDoc.text || '')}</div></div>`
        : '<p class="studio-empty">正在读取 03-文风基准.md…</p>');
    } else {
      const terms = state.hardRules?.canonicalTerms || [];
      const hardFacts = state.hardRules?.hardFacts && typeof state.hardRules.hardFacts === 'object'
        ? Object.entries(state.hardRules.hardFacts)
        : [];
      const exited = Array.isArray(state.hardRules?.exitedCharacters) ? state.hardRules.exitedCharacters : [];
      const aliasTotal = terms.reduce((sum, t) => sum + (t.forbiddenAliases || []).length, 0);
      const tiles = `<div class="studio-tile-grid cols-4">${statTile('规范词条', terms.length)}${statTile('禁用别名', aliasTotal, '保存后即刻进入质检')}${statTile('硬事实', hardFacts.length)}${statTile('已退场角色', exited.length)}</div>`;
      const form = `
        <div class="studio-panel">
          <p class="studio-panel-title">新增称谓一致性规则</p>
          <form class="studio-form" id="studio-rules-form">
            <div class="studio-form-row">
              <input name="canonical" required placeholder="规范叫法（如：领带夹）">
              <input name="forbiddenAliases" required placeholder="禁用别名，逗号分隔（如：袖扣,领扣）">
            </div>
            <div class="studio-form-foot end"><button type="submit" class="studio-solid-btn">保存规则</button></div>
          </form>
        </div>
      `;
      const list = terms.length
        ? `<div class="studio-cards">${terms.map((t) => `
            <div class="studio-card">
              <div class="studio-term-row">
                <div class="studio-term-pair">
                  ${(t.forbiddenAliases || []).map((a) => `<span class="studio-term-bad">${e(a)}</span>`).join('')}
                  <span class="studio-term-arrow">→</span>
                  <span class="studio-term-good">${e(t.canonical)}</span>
                </div>
                <button type="button" class="studio-text-btn danger" data-studio-act="delete-term" data-canonical="${e(t.canonical)}">删除</button>
              </div>
            </div>`).join('')}</div>`
        : '<p class="studio-empty">尚未配置硬性称谓或禁用别名规则。</p>';
      const factsHtml = hardFacts.length
        ? `<div class="studio-panel" style="margin-top:14px"><p class="studio-panel-title">硬数字与世界规则（hardFacts）</p><div class="studio-facts-table">${hardFacts.map(([k, v]) => `<div class="studio-fact-row"><span class="studio-fact-key">${e(k)}</span><span class="studio-fact-val">${e(Array.isArray(v) ? v.join(' / ') : (typeof v === 'object' ? JSON.stringify(v) : String(v)))}</span></div>`).join('')}</div></div>`
        : '';
      const exitedHtml = exited.length
        ? `<div class="studio-panel" style="margin-top:14px"><p class="studio-panel-title">已退场角色（防误写复活）</p><div class="studio-cards">${exited.map((ch) => `<div class="studio-card"><div class="studio-card-top"><strong>${e(ch.name || '未命名')}</strong><span class="studio-chip overdue">第 ${e(ch.exitedAtChapter ?? '?')} 章退场</span></div>${ch.reason ? `<div class="studio-card-note">${e(ch.reason)}</div>` : ''}</div>`).join('')}</div></div>`
        : '';
      bodyHtml = switcher + tiles + form + list + factsHtml + exitedHtml;
    }
  } else if (curTab === 'graph') {
    bodyHtml = '<div id="studio-graph-mount"></div>';
  } else if (state.wikiPage) {
    bodyHtml = `
      <div class="studio-card-top" style="margin-bottom:12px">
        <button type="button" class="ghost-btn" data-studio-act="wiki-back">← 返回百科</button>
        <span class="studio-card-meta">${e(state.wikiPage.path)}</span>
      </div>
      <div class="studio-wiki-doc"><div class="markdown">${renderWikiMarkdown(state.wikiPage.text)}</div></div>
    `;
  } else if (!state.wikiFiles.length) {
    bodyHtml = renderHealthSummaryHtml(state.healthData) + '<p class="studio-empty">当前作品尚未建立 wiki 设定集目录。</p>';
  } else {
    const hasLog = state.wikiFiles.some((f) => f.path === 'wiki/log.md');
    const quickBar = hasLog
      ? `<div class="studio-card-top" style="margin-bottom:10px"><span class="studio-card-meta">共 ${state.wikiFiles.length} 个设定页面</span><button type="button" class="ghost-btn" data-studio-act="wiki-open" data-path="wiki/log.md">查看变更日志（wiki/log.md）</button></div>`
      : '';
    const groups = new Map();
    for (const f of state.wikiFiles) {
      const parts = f.path.split('/');
      const key = parts.length > 2 ? parts[1] : 'root';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(f);
    }
    bodyHtml = renderHealthSummaryHtml(state.healthData) + quickBar + [...groups.entries()].map(([key, files]) => `
      <div class="studio-wiki-group">
        <h3>${e(LABELS.wikiGroup[key] || key)}</h3>
        <div class="studio-wiki-grid">
          ${files.map((f) => `
            <div class="studio-card is-clickable" data-studio-act="wiki-open" data-path="${e(f.path)}">
              <div class="studio-card-top">
                <span class="studio-card-title">${e(f.name)}</span>
                <span class="studio-card-meta">${e(f.size)} B</span>
              </div>
              <div class="studio-card-note">${e(f.path)}</div>
            </div>`).join('')}
        </div>
      </div>`).join('');
  }

  if (curTab !== 'graph') destroyStoryGraph();

  content.innerHTML = `
    <section class="studio-page${curTab === 'graph' ? ' is-graph-page' : ''}">
      <div class="studio-page-head">
        <div>
          <h2>资料库</h2>
          <p class="studio-page-desc">按内容维度统一收纳人物、剧情、关系图谱、规范与百科。</p>
        </div>
      </div>
      <div class="studio-subtabs" role="tablist">
        ${subTabs.map(([id, label]) => `<button type="button" class="doc-tab studio-nav-tab" data-studio-act="ledger-tab" data-tab="${id}"${curTab === id ? ' aria-current="true"' : ''}>${label}</button>`).join('')}
      </div>
      ${bodyHtml}
    </section>
  `;

  if (curTab === 'graph' && state.projectId) {
    const mount = content.querySelector('#studio-graph-mount');
    if (mount) {
      mountStoryGraph(mount, {
        projectId: state.projectId,
        apiJson,
        toast,
        onNavigate: async (nav) => {
          if (nav.type === 'wiki' && nav.path) {
            state.ledgerTab = 'wiki';
            state.wikiFiles = (await apiJson(`/api/studio/projects/${state.projectId}/wiki`).catch(() => ({ files: [] }))).files || [];
            state.wikiPage = await apiJson(`/api/studio/projects/${state.projectId}/wiki?path=${encodeURIComponent(nav.path)}`).catch(() => null);
            renderActivePage();
          } else if (nav.type === 'chapter' && nav.chapterNumber) {
            destroyStoryGraph();
            state.activePage = null;
            const chId = `ch${String(nav.chapterNumber).padStart(4, '0')}`;
            location.hash = `#/projects/${state.projectId}/read/${chId}`;
          }
        },
      });
    }
  }
}

function openNewBookModal() {
  let dlg = document.getElementById('studio-new-book-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'studio-new-book-dialog';
    dlg.className = 'studio-modal';
    document.body.appendChild(dlg);
  }
  const styles = state.styles.length
    ? state.styles
    : [{ id: 'fanqie-fast-payoff', name: '番茄快节奏爽文', recommendedWordsPerChapter: 2000, pacing: '开篇即冲突，每章留钩子。' }];
  if (state.selectedStyleId !== 'custom' && !styles.some((s) => s.id === state.selectedStyleId)) {
    state.selectedStyleId = styles[0].id;
  }
  const isCustom = state.selectedStyleId === 'custom';
  const defaultWords = styles.find((s) => s.id === state.selectedStyleId)?.recommendedWordsPerChapter || 2000;

  const segGroup = (name, items, current, act) => `
    <div class="segmented small studio-seg-inline" role="group">
      ${items.map((val) => `<button type="button" data-studio-act="${act}" data-field="${name}" data-value="${e(val)}" aria-pressed="${val === current}">${e(val)}</button>`).join('')}
    </div>
  `;

  dlg.innerHTML = `
    <h2>新建小说作品</h2>
    <p class="studio-modal-desc">定好核心方向与文风，自动生成纯文本目录骨架与全套账本。</p>
    <form class="studio-form" id="studio-new-book-form">
      <div class="studio-form-row">
        <label>书名<input name="title" required placeholder="例如：旧城拾遗记"></label>
        <label>题材（可输入或选择）
          <div class="studio-select studio-combobox" data-studio-select="genre">
            <input name="genre" value="都市脑洞" autocomplete="off" placeholder="输入或选择题材">
            <button type="button" class="studio-combo-toggle" data-studio-act="toggle-genre" aria-label="展开预选题材" aria-expanded="false">
              <svg class="studio-select-chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.25L6 7.75l3.5-3.5"/></svg>
            </button>
            <div class="studio-select-menu studio-genre-menu" role="listbox">
              ${GENRE_PRESETS.map((g) => `<button type="button" class="studio-select-opt" role="option" data-studio-act="pick-genre" data-value="${e(g)}" aria-selected="${g === '都市脑洞'}">${e(g)}</button>`).join('')}
            </div>
          </div>
        </label>
      </div>
      <div class="studio-form-row">
        <label>目标读者
          <input type="hidden" name="audience" value="男频">
          ${segGroup('audience', AUDIENCES, '男频', 'pick-modal-seg')}
        </label>
        <label>叙事视角
          <input type="hidden" name="pov" value="第三人称有限">
          ${segGroup('pov', POVS, '第三人称有限', 'pick-modal-seg')}
        </label>
      </div>
      <label>文风流派（预设 + 自定义）
        <input type="hidden" name="styleId" value="${e(state.selectedStyleId)}">
        <div class="studio-style-grid">
          ${styles.map((s) => `<button type="button" class="studio-style-card" data-studio-act="pick-style" data-style-id="${e(s.id)}" data-words="${e(s.recommendedWordsPerChapter || 2000)}" aria-pressed="${s.id === state.selectedStyleId}"><strong>${e(s.name)}</strong>${s.isCustom ? `<span class="studio-style-del" data-studio-act="del-custom-style" data-style-id="${e(s.id)}" title="删除自定义预设">×</span>` : ''}<small>建议 ${e(s.recommendedWordsPerChapter || 2000)} 字 · ${e(s.pacing || '')}</small></button>`).join('')}
          <button type="button" class="studio-style-card is-custom-entry" data-studio-act="pick-style" data-style-id="custom" data-words="2200" aria-pressed="${isCustom}"><strong>+ 自定义文风</strong><small>写下你自己的节奏、对白与禁区，可存为常用预设。</small></button>
        </div>
        <div class="studio-custom-style-box" id="studio-custom-style-box"${isCustom ? '' : ' hidden'}>
          <input name="customStyleName" placeholder="自定义流派名称（如：冷硬短句商战流）">
          <input name="customStylePacing" placeholder="节奏与对白风格（如：多短句多对话，少心理独白，结尾强钩子）">
          <input name="customStyleNotes" placeholder="参考作品或文风禁区（可选）">
          <label style="flex-direction:row;align-items:center;gap:8px;color:var(--ink)"><input name="saveStylePreset" type="checkbox" style="width:auto"> 保存为我的常用文风预设（以后建书可直接选用）</label>
        </div>
      </label>
      <div class="studio-form-row">
        <label>目标章数<input name="targetChapters" type="number" min="1" max="3000" value="100"></label>
        <label>每章字数<input name="minWordsPerChapter" type="number" min="300" max="20000" value="${e(defaultWords)}"></label>
      </div>
      <label>故事前提与核心卖点<textarea name="premise" style="min-height:56px" placeholder="主角遇到什么处境，获得什么优势，主线冲突是什么"></textarea></label>
      <details class="studio-more-details">
        <summary>更多设定（可选：平台 / 伏笔提醒 / 主角与金手指）</summary>
        <div class="studio-more-body">
          <div class="studio-form-row">
            <label>发布平台
              <input type="hidden" name="platform" value="番茄">
              ${segGroup('platform', PLATFORMS, '番茄', 'pick-modal-seg')}
            </label>
            <label>伏笔沉寂提醒（章）<input name="dormantThresholdChapters" type="number" min="1" max="50" value="5"></label>
          </div>
          <label>细分标签<input name="subGenre" placeholder="如：信息差 / 无敌 / 种田 / 破镜重圆"></label>
          <div class="studio-form-row">
            <label>主角一句话<input name="protagonist" placeholder="身份、性格与核心目标"></label>
            <label>金手指 / 核心优势<input name="goldenFinger" placeholder="获取方式、能力与限制"></label>
          </div>
          <label>参考作品与全局禁区<input name="references" placeholder="可选：参考某书节奏，或明确禁止桥段"></label>
        </div>
      </details>
      <label style="flex-direction:row;align-items:center;gap:8px;color:var(--ink)"><input name="includeSample" type="checkbox" style="width:auto"> 同时生成 2 章演示内容（用于体验校样检查）</label>
      <div class="studio-modal-error" id="studio-new-book-err"></div>
      <div class="studio-form-foot end">
        <button type="button" class="ghost-btn" data-studio-act="close-modal">取消</button>
        <button type="submit" class="studio-solid-btn">创建作品</button>
      </div>
    </form>
  `;
  dlg.showModal();
}

async function loadDrawerData() {
  if (!state.projectId || !state.chapterNumber) return;
  try {
    if (state.drawerTab === 'prose') {
      state.proseReport = await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/prose-check`);
    } else if (state.drawerTab === 'contract') {
      state.chapterContract = await apiJson(`/api/studio/projects/${state.projectId}/chapter-contract?chapter=${state.chapterNumber}`);
    } else if (state.drawerTab === 'diff') {
      state.diffData = await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/diff`);
    } else {
      state.reviews = (await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/reviews`)).items || [];
    }
  } catch (err) {
    toast(err.message);
  }
  renderDrawer();
}

async function loadTimelineData() {
  if (!state.projectId) return;
  const qs = new URLSearchParams();
  if (state.timelineChapter) qs.set('chapter', state.timelineChapter);
  if (state.timelineChar) qs.set('character', state.timelineChar);
  const query = qs.toString();
  state.timelineData = await apiJson(`/api/studio/projects/${state.projectId}/timeline${query ? `?${query}` : ''}`);
}

async function loadPageData() {
  if (!state.projectId || !state.activePage) return;
  try {
    if (state.activePage === 'overview') {
      state.overviewData = await apiJson(`/api/studio/projects/${state.projectId}/overview`);
    } else if (state.activePage === 'collab') {
      if (state.collabTab === 'dialogues') {
        state.dialogues = await apiJson(`/api/studio/projects/${state.projectId}/dialogues`);
      } else {
        state.inboxTasks = (await apiJson(`/api/studio/projects/${state.projectId}/inbox`)).tasks || [];
      }
    } else if (state.ledgerTab === 'characters') {
      if (state.libCharSub === 'timeline') {
        await loadTimelineData();
      } else if (state.libCharSub === 'raw') {
        state.peopleDoc = await apiJson(`/api/projects/${state.projectId}/documents/people`).catch(() => ({ text: '' }));
      } else {
        state.charData = await apiJson(`/api/studio/projects/${state.projectId}/characters`);
        state.charProjectId = state.projectId;
      }
    } else if (state.ledgerTab === 'plot') {
      if (state.libPlotSub === 'summaries') {
        state.summariesData = await apiJson(`/api/studio/projects/${state.projectId}/summaries`);
        state.summariesProjectId = state.projectId;
        state.summaryDocMain = await apiJson(`/api/projects/${state.projectId}/documents/summaries`).catch(() => null);
      } else if (state.libPlotSub === 'outline') {
        state.outlineDoc = await apiJson(`/api/projects/${state.projectId}/documents/outline`).catch(() => ({ text: '' }));
      } else {
        state.foreshadow = await apiJson(`/api/studio/projects/${state.projectId}/foreshadow`);
      }
    } else if (state.ledgerTab === 'rules') {
      if (state.libRuleSub === 'style') {
        state.styleDoc = await apiJson(`/api/projects/${state.projectId}/documents/style`).catch(() => ({ text: '' }));
      } else {
        state.hardRules = await apiJson(`/api/studio/projects/${state.projectId}/hard-rules`);
      }
    } else if (state.ledgerTab === 'wiki') {
      state.wikiFiles = (await apiJson(`/api/studio/projects/${state.projectId}/wiki`)).files || [];
    } else if (state.ledgerTab === 'graph') {
      // 由 mountStoryGraph 自行拉取 /graph 并渲染
    }
  } catch (err) {
    toast(err.message);
  }
  renderActivePage();
}

async function syncAll() {
  mountSidebarNewButton();
  await resolveCurrentContext();
  try {
    if (state.projectId && sessionStorage.getItem('studio:openOverview') === state.projectId) {
      sessionStorage.removeItem('studio:openOverview');
      state.activePage = 'overview';
    }
  } catch {}
  mountHeaderOverviewButton();
  mountNavTabs();
  mountReaderActions();
  markLongParagraphs();
  renderDrawer();
  if (state.activePage) await loadPageData();
  else if (parseRoute().view === 'progress' && state.projectId) await loadPipelineData();
  else if (isPeopleDocsRoute() && state.projectId) await loadCharactersData();
  else if (isSummariesDocsRoute() && state.projectId) await loadSummariesData();
}

function bindEvents() {
  let patchTimer = null;
  const scheduleMount = () => {
    clearTimeout(patchTimer);
    patchTimer = setTimeout(() => {
      mountSidebarNewButton();
      mountHeaderOverviewButton();
      mountNavTabs();
      mountReaderActions();
      markLongParagraphs();
      mountPipelineBoard();
      mountCharacterGallery();
      mountSummariesPanel();
    }, 60);
  };
  const headerEl = document.getElementById('book-header');
  if (headerEl) new MutationObserver(scheduleMount).observe(headerEl, { childList: true });
  const navEl = document.getElementById('navigation');
  const mobileNavEl = document.getElementById('mobile-tabs');
  const contentEl = document.getElementById('content');
  if (navEl) new MutationObserver(scheduleMount).observe(navEl, { childList: true });
  if (mobileNavEl) new MutationObserver(scheduleMount).observe(mobileNavEl, { childList: true });
  if (contentEl) new MutationObserver(scheduleMount).observe(contentEl, { childList: true });

  window.addEventListener('hashchange', () => {
    state.activePage = null;
    state.wikiPage = null;
    state.proseReport = null;
    state.chapterContract = null;
    state.diffData = null;
    state.activeSummaryDoc = null;
    if (parseRoute().projectId !== state.summariesProjectId) {
      state.summariesData = null;
    }
    if (parseRoute().projectId !== state.pipelineProjectId) {
      state.pipelineData = null;
      state.activeStageId = null;
      state.healthData = null;
    }
    if (parseRoute().projectId !== state.charProjectId) {
      state.charData = null;
      state.charQuery = '';
      state.charFilter = 'all';
    }
    syncAll();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAllSelects();
  });

  // 题材可输入组合框：聚焦或输入时实时过滤预选项
  document.addEventListener('focusin', (event) => {
    const comboInput = event.target.closest?.('.studio-combobox input[name="genre"]');
    if (!comboInput) return;
    const box = comboInput.closest('.studio-combobox');
    closeAllSelects();
    box.classList.add('is-open');
    box.querySelector('.studio-combo-toggle')?.setAttribute('aria-expanded', 'true');
    box.querySelectorAll('.studio-select-opt').forEach((o) => { o.hidden = false; });
  });
  document.addEventListener('input', (event) => {
    const charSearch = event.target.closest?.('#studio-char-search');
    if (charSearch) {
      state.charQuery = charSearch.value;
      const grid = document.getElementById('studio-char-grid');
      if (grid && state.charData) grid.innerHTML = renderCharGridHtml(state.charData);
      const dossier = document.getElementById('studio-char-dossier');
      if (dossier && state.charData) dossier.innerHTML = renderCharDossierHtml(state.charData);
      return;
    }
    const comboInput = event.target.closest?.('.studio-combobox input[name="genre"]');
    if (!comboInput) return;
    const box = comboInput.closest('.studio-combobox');
    const kw = comboInput.value.trim().toLowerCase();
    box.classList.add('is-open');
    box.querySelectorAll('.studio-select-opt').forEach((o) => {
      const val = (o.dataset.value || '').toLowerCase();
      o.hidden = Boolean(kw) && !val.includes(kw);
      o.setAttribute('aria-selected', String(o.dataset.value === comboInput.value.trim()));
    });
  });

  document.addEventListener('click', async (event) => {
    if (!event.target.closest('.studio-select')) closeAllSelects();

    const nativeNav = event.target.closest('a.view-tab');
    if (nativeNav && state.activePage) {
      state.activePage = null;
      renderDrawer();
      const targetHash = nativeNav.getAttribute('href') || '';
      if (targetHash && location.hash === targetHash) {
        event.preventDefault();
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
    }

    const jumpEl = event.target.closest('[data-studio-jump]');
    if (jumpEl) { jumpToExcerpt(jumpEl.dataset.studioJump); return; }

    const actEl = event.target.closest('[data-studio-act]');
    if (!actEl) return;
    const act = actEl.dataset.studioAct;

    try {
      if (act === 'toggle-select') {
        const box = actEl.closest('.studio-select');
        const wasOpen = box.classList.contains('is-open');
        closeAllSelects();
        if (!wasOpen) {
          box.classList.add('is-open');
          actEl.setAttribute('aria-expanded', 'true');
        }
        return;
      }
      if (act === 'pick-select') {
        const box = actEl.closest('.studio-select');
        const val = actEl.dataset.value;
        const label = actEl.dataset.label;
        box.querySelector('input[type="hidden"]').value = val;
        box.querySelector('[data-select-label]').textContent = label;
        box.querySelectorAll('.studio-select-opt').forEach((o) => o.setAttribute('aria-selected', String(o === actEl)));
        if (box.dataset.studioSelect === 'inbox-type') state.selectedInboxType = val;
        closeAllSelects();
        return;
      }
      if (act === 'toggle-genre') {
        const box = actEl.closest('.studio-combobox');
        const wasOpen = box.classList.contains('is-open');
        closeAllSelects();
        if (!wasOpen) {
          box.classList.add('is-open');
          actEl.setAttribute('aria-expanded', 'true');
          box.querySelectorAll('.studio-select-opt').forEach((o) => { o.hidden = false; });
        }
        return;
      }
      if (act === 'pick-genre') {
        const box = actEl.closest('.studio-combobox');
        const val = actEl.dataset.value;
        box.querySelector('input[name="genre"]').value = val;
        box.querySelectorAll('.studio-select-opt').forEach((o) => o.setAttribute('aria-selected', String(o === actEl)));
        closeAllSelects();
        return;
      }
      if (act === 'pick-rev-type') {
        state.selectedReviewType = actEl.dataset.value;
        const form = document.getElementById('studio-review-form');
        if (form) form.querySelector('input[name="type"]').value = state.selectedReviewType;
        actEl.closest('.segmented')?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === actEl)));
        return;
      }
      if (act === 'pick-modal-seg') {
        const field = actEl.dataset.field;
        const val = actEl.dataset.value;
        const form = document.getElementById('studio-new-book-form');
        if (form && field) {
          const input = form.querySelector(`input[name="${field}"]`);
          if (input) input.value = val;
        }
        actEl.closest('.segmented')?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === actEl)));
        return;
      }
      if (act === 'del-custom-style') {
        event.stopPropagation();
        const delId = actEl.dataset.styleId;
        const res = await apiJson('/api/studio/styles', {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id: delId }),
        });
        state.styles = res.styles || [];
        if (state.selectedStyleId === delId) state.selectedStyleId = state.styles[0]?.id || 'custom';
        toast('已删除自定义文风预设');
        openNewBookModal();
        return;
      }
      if (act === 'pick-style') {
        state.selectedStyleId = actEl.dataset.styleId;
        const form = document.getElementById('studio-new-book-form');
        if (form) {
          form.querySelector('input[name="styleId"]').value = state.selectedStyleId;
          form.querySelector('input[name="minWordsPerChapter"]').value = actEl.dataset.words || '2000';
          const customBox = document.getElementById('studio-custom-style-box');
          if (customBox) customBox.hidden = state.selectedStyleId !== 'custom';
        }
        actEl.closest('.studio-style-grid')?.querySelectorAll('.studio-style-card').forEach((c) => c.setAttribute('aria-pressed', String(c === actEl)));
        return;
      }
      if (act === 'new-book') { await ensureMeta(); openNewBookModal(); return; }
      if (act === 'close-modal') { document.getElementById('studio-new-book-dialog')?.close(); return; }
      if (act === 'open-knowledge') { await openKnowledgeModal(); return; }
      if (act === 'pick-kb') { await openKnowledgeModal(actEl.dataset.file); return; }
      if (act === 'close-kb') { document.getElementById('studio-kb-dialog')?.close(); return; }
      if (act === 'refresh-health' && state.projectId) {
        toast('正在执行体检…');
        state.healthData = await apiJson(`/api/studio/projects/${state.projectId}/health`);
        renderActivePage();
        toast('体检完成');
        return;
      }
      if (act === 'tl-apply' && state.projectId) {
        state.timelineChapter = String(document.getElementById('studio-tl-chapter')?.value || '').trim();
        state.timelineChar = String(document.getElementById('studio-tl-char')?.value || '').trim();
        await loadTimelineData();
        renderActivePage();
        return;
      }
      if (act === 'lib-sub') {
        const field = actEl.dataset.field;
        const val = actEl.dataset.value;
        if (field && val) {
          state[field] = val;
          state.activeSummaryDoc = null;
          await loadPageData();
        }
        return;
      }
      if (act === 'sum-open' && state.projectId) {
        state.activeSummaryDoc = await apiJson(`/api/studio/projects/${state.projectId}/summaries?path=${encodeURIComponent(actEl.dataset.path)}`);
        if (state.activePage === 'ledger') renderActivePage();
        else mountSummariesPanel();
        return;
      }
      if (act === 'sum-close') {
        state.activeSummaryDoc = null;
        if (state.activePage === 'ledger') renderActivePage();
        else mountSummariesPanel();
        return;
      }
      if (act === 'ov-open-ledger' && state.projectId) {
        state.activePage = 'ledger';
        state.ledgerTab = 'plot';
        state.libPlotSub = 'foreshadow';
        mountHeaderOverviewButton();
        mountNavTabs();
        await loadPageData();
        return;
      }
      if (act === 'open-page' && state.projectId) {
        state.activePage = actEl.dataset.page;
        state.drawerOpen = false;
        state.wikiPage = null;
        document.documentElement.classList.remove('reader-immersive', 'reader-chrome-open');
        renderDrawer();
        mountHeaderOverviewButton();
        mountNavTabs();
        await loadPageData();
        return;
      }
      if (act === 'collab-tab') {
        state.collabTab = actEl.dataset.tab;
        await loadPageData();
        return;
      }
      if (act === 'toggle-new-thread') {
        state.newThreadOpen = !state.newThreadOpen;
        renderActivePage();
        return;
      }
      if (act === 'pick-thread') {
        state.activeThreadId = actEl.dataset.id;
        state.mobileThreadOpen = true;
        renderActivePage();
        return;
      }
      if (act === 'back-thread-list') {
        state.mobileThreadOpen = false;
        renderActivePage();
        return;
      }
      if (act === 'resolve-thread' && state.projectId) {
        state.dialogues = await apiJson(`/api/studio/projects/${state.projectId}/dialogues`, {
          method: 'POST',
          body: JSON.stringify({ action: 'resolve-thread', threadId: actEl.dataset.id }),
        });
        toast('已更新话题状态');
        await syncAll();
        return;
      }
      if (act === 'delete-thread' && state.projectId) {
        state.dialogues = await apiJson(`/api/studio/projects/${state.projectId}/dialogues`, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete-thread', threadId: actEl.dataset.id }),
        });
        if (state.activeThreadId === actEl.dataset.id) state.activeThreadId = null;
        toast('话题已删除');
        await syncAll();
        return;
      }
      if (act === 'thread-to-inbox' && state.projectId) {
        await apiJson(`/api/studio/projects/${state.projectId}/dialogues`, {
          method: 'POST',
          body: JSON.stringify({ action: 'to-inbox', threadId: actEl.dataset.id }),
        });
        toast('已转入任务清单');
        await syncAll();
        return;
      }
      if (act === 'ledger-tab') {
        state.ledgerTab = actEl.dataset.tab;
        state.wikiPage = null;
        await loadPageData();
        return;
      }
      if (act === 'toggle-drawer') {
        state.drawerOpen = !state.drawerOpen;
        mountReaderActions();
        renderDrawer();
        if (state.drawerOpen) await loadDrawerData();
        return;
      }
      if (act === 'close-drawer') {
        state.drawerOpen = false;
        mountReaderActions();
        renderDrawer();
        return;
      }
      if (act === 'drawer-tab') {
        state.drawerTab = actEl.dataset.tab;
        renderDrawer();
        await loadDrawerData();
        return;
      }
      if (act === 'diff-mode') {
        state.diffMode = actEl.dataset.mode === 'all' ? 'all' : 'changed';
        renderDrawer();
        if (document.getElementById('studio-diff-dialog')?.open) renderDiffModalContent();
        return;
      }
      if (act === 'open-diff-modal') {
        openDiffModal();
        return;
      }
      if (act === 'close-diff-modal') {
        document.getElementById('studio-diff-dialog')?.close();
        return;
      }
      if (act === 'char-view') {
        const nextMode = actEl.dataset.mode;
        state.charViewMode = nextMode === 'raw' ? 'raw' : (nextMode === 'dossier' ? 'dossier' : 'gallery');
        mountCharacterGallery();
        return;
      }
      if (act === 'scroll-char') {
        const name = actEl.dataset.name;
        const target = [...document.querySelectorAll('[data-char-anchor]')].find((el) => el.dataset.charAnchor === name);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (act === 'char-filter') {
        state.charFilter = actEl.dataset.filter || 'all';
        mountCharacterGallery();
        return;
      }
      if (act === 'open-char') {
        openCharModal(actEl.dataset.name);
        return;
      }
      if (act === 'close-char-modal') {
        document.getElementById('studio-char-dialog')?.close();
        return;
      }
      if (act === 'pick-stage') {
        const sid = actEl.dataset.stage;
        state.activeStageId = state.activeStageId === sid ? null : sid;
        mountPipelineBoard();
        return;
      }
      if (act === 'pipe-jump' && state.projectId) {
        const kind = actEl.dataset.kind;
        const sub = actEl.dataset.sub;
        if (kind === 'docs') {
          state.activePage = 'ledger';
          state.wikiPage = null;
          if (sub === 'people') { state.ledgerTab = 'characters'; state.libCharSub = 'gallery'; }
          else if (sub === 'style') { state.ledgerTab = 'rules'; state.libRuleSub = 'style'; }
          else if (sub === 'summaries') { state.ledgerTab = 'plot'; state.libPlotSub = 'summaries'; }
          else { state.ledgerTab = 'plot'; state.libPlotSub = 'outline'; }
          mountHeaderOverviewButton();
          mountNavTabs();
          await loadPageData();
        } else if (kind === 'report') {
          state.activePage = null;
          location.hash = `#/projects/${encodeURIComponent(state.projectId)}/report`;
        } else if (kind === 'progress') {
          state.activeStageId = null;
          mountPipelineBoard();
          document.querySelector('.chapter-list')?.scrollIntoView({ block: 'start' });
        } else if (kind === 'ledger') {
          state.activePage = 'ledger';
          state.wikiPage = null;
          if (sub === 'timeline') { state.ledgerTab = 'characters'; state.libCharSub = 'timeline'; }
          else if (sub === 'rules') { state.ledgerTab = 'rules'; state.libRuleSub = 'terms'; }
          else if (sub === 'wiki') { state.ledgerTab = 'wiki'; }
          else { state.ledgerTab = 'plot'; state.libPlotSub = 'foreshadow'; }
          mountHeaderOverviewButton();
          mountNavTabs();
          await loadPageData();
        } else if (kind === 'collab') {
          state.activePage = 'collab';
          state.collabTab = sub || 'inbox';
          mountHeaderOverviewButton();
          mountNavTabs();
          await loadPageData();
        }
        return;
      }
      if (act === 'mobile') {
        state.mobilePreview = !state.mobilePreview;
        document.documentElement.classList.toggle('studio-mobile-preview', state.mobilePreview);
        mountReaderActions();
        markLongParagraphs();
        return;
      }
      if (act === 'lock' && state.projectId && state.chapterNumber) {
        const curLocked = Boolean(state.projectStatus?.chapterMeta?.[state.chapterNumber]?.locked);
        await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/lock`, {
          method: 'POST',
          body: JSON.stringify({ locked: !curLocked }),
        });
        toast(!curLocked ? '已锁定本章，禁止 Agent 覆盖' : '已解除本章锁定');
        await syncAll();
        return;
      }
      if (act === 'export' && state.projectId) {
        window.open(`/api/studio/projects/${state.projectId}/export/fanqie${state.chapterNumber ? `?chapter=${state.chapterNumber}` : ''}`, '_blank');
        return;
      }
      if (act === 'copy-cmd') {
        await navigator.clipboard.writeText(actEl.dataset.cmd || '');
        toast('已复制执行指令');
        return;
      }
      if (act === 'resolve-review' && state.projectId && state.chapterNumber) {
        state.reviews = (await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/reviews`, {
          method: 'POST',
          body: JSON.stringify({ action: 'resolve', id: actEl.dataset.id, resolved: actEl.dataset.next === 'resolved' }),
        })).items || [];
        await syncAll();
        await loadDrawerData();
        return;
      }
      if (act === 'delete-review' && state.projectId && state.chapterNumber) {
        state.reviews = (await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/reviews`, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id: actEl.dataset.id }),
        })).items || [];
        await syncAll();
        await loadDrawerData();
        return;
      }
      if (act === 'toggle-inbox' && state.projectId) {
        state.inboxTasks = (await apiJson(`/api/studio/projects/${state.projectId}/inbox`, {
          method: 'POST',
          body: JSON.stringify({ action: 'toggle', id: actEl.dataset.id }),
        })).tasks || [];
        await syncAll();
        return;
      }
      if (act === 'delete-inbox' && state.projectId) {
        state.inboxTasks = (await apiJson(`/api/studio/projects/${state.projectId}/inbox`, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id: actEl.dataset.id }),
        })).tasks || [];
        await syncAll();
        return;
      }
      if (act === 'resolve-fs' && state.projectId) {
        await apiJson(`/api/studio/projects/${state.projectId}/foreshadow`, {
          method: 'POST',
          body: JSON.stringify({ action: 'resolve', id: actEl.dataset.id }),
        });
        await syncAll();
        return;
      }
      if (act === 'delete-fs' && state.projectId) {
        await apiJson(`/api/studio/projects/${state.projectId}/foreshadow`, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id: actEl.dataset.id }),
        });
        await syncAll();
        return;
      }
      if (act === 'delete-term' && state.projectId) {
        state.hardRules = await apiJson(`/api/studio/projects/${state.projectId}/hard-rules`, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete-term', canonical: actEl.dataset.canonical }),
        });
        renderActivePage();
        return;
      }
      if (act === 'wiki-open' && state.projectId) {
        state.wikiPage = await apiJson(`/api/studio/projects/${state.projectId}/wiki?path=${encodeURIComponent(actEl.dataset.path)}`);
        renderActivePage();
        return;
      }
      if (act === 'wiki-back') { state.wikiPage = null; renderActivePage(); }
    } catch (err) {
      toast(err.message);
    }
  });

  document.addEventListener('submit', async (event) => {
    const id = event.target.id;
    if (!['studio-new-book-form', 'studio-review-form', 'studio-inbox-form', 'studio-new-thread-form', 'studio-reply-form', 'studio-foreshadow-form', 'studio-rules-form'].includes(id)) return;
    event.preventDefault();
    const fd = new FormData(event.target);

    try {
      if (id === 'studio-new-thread-form' && state.projectId) {
        const res = await apiJson(`/api/studio/projects/${state.projectId}/dialogues`, {
          method: 'POST',
          body: JSON.stringify({
            action: 'new-thread',
            title: String(fd.get('title') || ''),
            chapterNumber: fd.get('chapterNumber') ? Number(fd.get('chapterNumber')) : null,
            excerpt: String(fd.get('excerpt') || ''),
            content: String(fd.get('content') || ''),
          }),
        });
        state.dialogues = res;
        state.activeThreadId = res.activeThreadId || state.activeThreadId;
        state.newThreadOpen = false;
        toast('留言已保存至 dialogues.json');
        await syncAll();
        return;
      }
      if (id === 'studio-reply-form' && state.projectId) {
        const res = await apiJson(`/api/studio/projects/${state.projectId}/dialogues`, {
          method: 'POST',
          body: JSON.stringify({
            action: 'reply',
            threadId: String(fd.get('threadId') || ''),
            content: String(fd.get('content') || ''),
          }),
        });
        state.dialogues = res;
        state.activeThreadId = res.activeThreadId || state.activeThreadId;
        event.target.reset();
        toast('留言已发送');
        await syncAll();
        return;
      }
      if (id === 'studio-new-book-form') {
        const errBox = document.getElementById('studio-new-book-err');
        try {
          const styleId = String(fd.get('styleId') || '');
          const payload = {
            title: String(fd.get('title') || ''),
            genre: String(fd.get('genre') || ''),
            subGenre: String(fd.get('subGenre') || ''),
            audience: String(fd.get('audience') || '男频'),
            pov: String(fd.get('pov') || '第三人称有限'),
            platform: String(fd.get('platform') || '番茄'),
            dormantThresholdChapters: Number(fd.get('dormantThresholdChapters') || 5),
            protagonist: String(fd.get('protagonist') || ''),
            goldenFinger: String(fd.get('goldenFinger') || ''),
            references: String(fd.get('references') || ''),
            styleId,
            targetChapters: Number(fd.get('targetChapters') || 100),
            minWordsPerChapter: Number(fd.get('minWordsPerChapter') || 2000),
            premise: String(fd.get('premise') || ''),
            includeSample: Boolean(fd.get('includeSample')),
          };
          if (styleId === 'custom') {
            payload.customStyle = {
              name: String(fd.get('customStyleName') || '').trim() || '自定义文风',
              pacing: String(fd.get('customStylePacing') || '').trim(),
              notes: String(fd.get('customStyleNotes') || '').trim(),
              saveAsPreset: Boolean(fd.get('saveStylePreset')),
            };
          }
          await apiJson('/api/studio/books', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (payload.customStyle?.saveAsPreset) state.styles = [];
          document.getElementById('studio-new-book-dialog')?.close();
          toast('作品已创建');
          setTimeout(() => location.reload(), 250);
        } catch (err) {
          if (errBox) errBox.textContent = err.message;
        }
        return;
      }
      if (id === 'studio-review-form' && state.projectId && state.chapterNumber) {
        state.reviews = (await apiJson(`/api/studio/projects/${state.projectId}/chapters/${state.chapterNumber}/reviews`, {
          method: 'POST',
          body: JSON.stringify({
            type: String(fd.get('type') || 'revise'),
            excerpt: String(fd.get('excerpt') || ''),
            note: String(fd.get('note') || ''),
          }),
        })).items || [];
        event.target.reset();
        toast('批注已保存');
        await syncAll();
        renderDrawer();
        return;
      }
      if (id === 'studio-inbox-form' && state.projectId) {
        state.inboxTasks = (await apiJson(`/api/studio/projects/${state.projectId}/inbox`, {
          method: 'POST',
          body: JSON.stringify({
            type: String(fd.get('type') || 'custom'),
            chapterNumber: fd.get('chapterNumber') ? Number(fd.get('chapterNumber')) : null,
            prompt: String(fd.get('prompt') || ''),
          }),
        })).tasks || [];
        event.target.reset();
        toast('已加入待办');
        await syncAll();
        return;
      }
      if (id === 'studio-foreshadow-form' && state.projectId) {
        await apiJson(`/api/studio/projects/${state.projectId}/foreshadow`, {
          method: 'POST',
          body: JSON.stringify({
            title: String(fd.get('title') || ''),
            plantedChapter: Number(fd.get('plantedChapter') || 1),
            expectedResolveChapter: fd.get('expectedResolveChapter') ? Number(fd.get('expectedResolveChapter')) : null,
            notes: String(fd.get('notes') || ''),
          }),
        });
        event.target.reset();
        toast('伏笔已添加');
        await syncAll();
        return;
      }
      if (id === 'studio-rules-form' && state.projectId) {
        state.hardRules = await apiJson(`/api/studio/projects/${state.projectId}/hard-rules`, {
          method: 'POST',
          body: JSON.stringify({
            canonical: String(fd.get('canonical') || ''),
            forbiddenAliases: String(fd.get('forbiddenAliases') || ''),
          }),
        });
        event.target.reset();
        toast('规则已保存');
        renderActivePage();
      }
    } catch (err) {
      toast(err.message);
    }
  });

  const es = new EventSource('/api/events');
  es.addEventListener('catalog', () => {
    if (state.projectId) {
      resolveCurrentContext().then(() => {
        mountNavTabs();
        mountReaderActions();
        if (state.activePage) renderActivePage();
      });
    }
  });
}

bindEvents();
syncAll();
