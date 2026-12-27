import { escapeHtml as e } from './markdown.js';

const REL_LABELS = {
  family: '亲情',
  ally: '盟友',
  partner: '搭档',
  mentor: '师徒',
  superior: '上级',
  subordinate: '下属',
  rival: '戒备/竞争',
  enemy: '敌对',
  creditor: '债主/抵押',
  secret_link: '暗线关联',
  member_of: '所属势力',
};

const EVENT_KIND_LABELS = {
  case: '案件',
  arc: '剧情弧',
  incident: '冲突事件',
  turning_point: '关键转折',
  revelation: '揭秘/反转',
  ritual: '晋阶/仪式',
};

const STATUS_LABELS = {
  active: '活跃',
  resolved: '已结案',
  planned: '规划中',
  dropped: '已弃',
  open: '未回收',
  strained: '紧绷',
  dormant: '沉寂',
  severed: '决裂',
  exited: '已退场',
  dead: '已故',
};

const LAYER_META = [
  ['character', '人物'],
  ['faction', '势力'],
  ['event', '事件/案件'],
  ['foreshadow', '伏笔'],
  ['item', '遗物'],
  ['location', '地点'],
];

const LAYOUT_OPTIONS = [
  ['cose', '力导向'],
  ['breadthfirst', '因果分层'],
  ['concentric', '群像环'],
  ['circle', '环形'],
];

// 默认聚焦清爽的核心人物关系网（避免孤立势力与首屏毛线球）
const DEFAULT_LAYERS = new Set(['character']);

// 柔和国风莫兰迪色板（无立绘角色的首字圆形徽章）
const MONOGRAM_COLORS = [
  ['#3c5a75', '#f4f2ee'], // 靛蓝
  ['#3e6253', '#f4f2ee'], // 黛绿
  ['#7a5442', '#f7f3ed'], // 赭石
  ['#6a527a', '#f5f2f7'], // 绛紫
  ['#806636', '#f8f5ec'], // 琥珀
  ['#4e5d61', '#f3f5f5'], // 青灰
  ['#83433d', '#f9f2f1'], // 枣红
];

const gs = {
  projectId: null,
  cy: null,
  themeObserver: null,
  resizeObserver: null,
  data: null,
  maxChapter: null,
  latestChapter: 1,
  layers: new Set(DEFAULT_LAYERS),
  includeCooccur: undefined,
  includeWikiLinks: false,
  includeSecrets: false,
  layoutName: 'cose',
  showEdgeLabels: false, // 默认仅聚焦/悬停时亮出边文字
  showLegend: false,
  exploreDepth: 1,
  selected: null,
  pathMode: false,
  pathStartId: null,
  highlightedPathIds: null,
  searchQuery: '',
  laidOutKey: '',
  loading: false,
  rootEl: null,
  onNavigate: null,
  apiJson: null,
  toast: null,
  sliderTimer: null,
};

/**
 * 关键修复：Cytoscape Canvas 和 SVG Data URI 均不认识 CSS `light-dark(a, b)` 语法（会退化成纯黑 #000）。
 * 本函数在运行期把 CSS 变量解析成合法的 `#hex` / `rgb(...)` 纯色值。
 */
function resolveCssColor(varName, isDark, fallback) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  if (!raw) return fallback;
  const ld = raw.match(/^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/i);
  const picked = ld ? (isDark ? ld[2].trim() : ld[1].trim()) : raw;
  if (/^(#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/i.test(picked)) return picked;
  // 兜底：通过临时 DOM 探针交给浏览器解析成标准 rgb(...)
  const probe = document.createElement('span');
  probe.style.color = picked;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved || fallback;
}

function readPalette() {
  const app = document.documentElement.dataset.appearance || '';
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = app === 'dark' || (!app && prefersDark);
  const bg = resolveCssColor('--bg', isDark, isDark ? '#141414' : '#f6f5f2');
  const surface = resolveCssColor('--surface', isDark, isDark ? '#1c1c1c' : '#fcfbf9');
  const wash = resolveCssColor('--wash', isDark, isDark ? '#262626' : '#ecebe7');
  const line = resolveCssColor('--line', isDark, isDark ? '#333333' : '#dfdfdc');
  const ink = resolveCssColor('--ink', isDark, isDark ? '#e7e7e6' : '#1b1b1a');
  const dim = resolveCssColor('--dim', isDark, isDark ? '#a1a1a0' : '#5c5c5a');
  const seal = resolveCssColor('--seal', isDark, isDark ? '#d0603f' : '#93271e');

  return {
    isDark,
    bg,
    surface,
    wash,
    line,
    ink,
    dim,
    seal,
    // 关系语义色板（明暗双态清晰对比）
    family: isDark ? '#e6b85c' : '#b7791f',
    ally: isDark ? '#58c4a6' : '#1f7a62',
    mentor: isDark ? '#7aa7f7' : '#2b5ea8',
    rival: isDark ? '#eba152' : '#c05621',
    enemy: isDark ? '#f07167' : '#b03a30',
    creditor: isDark ? '#c69374' : '#8c4f2b',
    secret: isDark ? '#c792ea' : '#6f42a8',
    neutral: isDark ? '#787876' : '#8f8e89',
    eventBg: isDark ? '#1f2b3a' : '#ebf1f8',
    eventBorder: isDark ? '#6f9ce6' : '#3565a8',
    caseBg: isDark ? '#1b1c1f' : '#f0efe9',
    caseBorder: isDark ? '#5c6066' : '#b5b2a6',
    factionBg: isDark ? '#1e2c26' : '#e7f1ec',
    factionBorder: isDark ? '#6fae90' : '#2e6b50',
    fsBg: isDark ? '#382c16' : '#f8eed6',
    fsBorder: isDark ? '#e2be74' : '#b07b1a',
    itemBg: isDark ? '#2a2235' : '#f0eaf7',
    itemBorder: isDark ? '#cda6ec' : '#7c4fb2',
    locBg: isDark ? '#1e2b30' : '#e4eef1',
    locBorder: isDark ? '#78b4c4' : '#357485',
    coreRing: isDark ? '#e06c4d' : '#93271e',
    majorRing: isDark ? '#7aa7f7' : '#2e62a8',
    supportRing: isDark ? '#888887' : '#7c7b77',
  };
}

function relationColor(relType, visibility, p) {
  if (visibility === 'secret' || relType === 'secret_link') return p.secret;
  if (relType === 'family') return p.family;
  if (relType === 'ally' || relType === 'partner') return p.ally;
  if (relType === 'mentor' || relType === 'superior' || relType === 'subordinate') return p.mentor;
  if (relType === 'rival') return p.rival;
  if (relType === 'enemy') return p.enemy;
  if (relType === 'creditor') return p.creditor;
  if (relType === 'member_of') return p.factionBorder;
  return p.neutral;
}

function edgeWidth(strength, minS = 1, maxS = 5) {
  const s = Number.isFinite(Number(strength)) ? Number(strength) : 1;
  const ratio = maxS > minS ? Math.max(0, Math.min(1, (s - minS) / (maxS - minS))) : 0;
  return +(1.5 + 2.6 * Math.sqrt(ratio)).toFixed(2);
}

function hashString(str) {
  let h = 0;
  for (const ch of String(str || '')) h = ((h << 5) - h + ch.codePointAt(0)) | 0;
  return Math.abs(h);
}

// 针对 2:3 竖版全身立绘做「头部优先」居中裁剪缩略图（160×160 PNG 缓存）
// 既保证头顶发髻与五官完整居中，又避免 Cytoscape 重复解码 1024×1536 原图导致首帧白圈。
const portraitCache = new Map();
function cropPortraitFromImage(img, url) {
  if (portraitCache.has(url)) return portraitCache.get(url);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return url;
  const outSize = 160;
  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;
  if (h > w * 1.15) {
    // 竖版全身立绘：取宽度 74% 的正方形，从顶部 1% 往下裁，确保头部完整并居中放大
    const crop = Math.round(Math.min(w, h) * 0.74);
    sw = crop;
    sh = crop;
    sx = Math.round((w - crop) / 2);
    sy = Math.round(h * 0.01);
  } else {
    // 方图或横图：居中裁正方形
    const crop = Math.min(w, h);
    sw = crop;
    sh = crop;
    sx = Math.round((w - crop) / 2);
    sy = Math.round((h - crop) / 2);
  }
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return url;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outSize, outSize);
  try {
    const dataUrl = canvas.toDataURL('image/png');
    portraitCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return url;
  }
}
const monogramCache = new Map();
function nodeMonogramPng(label) {
  const key = String(label || '?').trim();
  if (monogramCache.has(key)) return monogramCache.get(key);
  const ch = Array.from(key)[0] || '?';
  const [bgHex, fgHex] = MONOGRAM_COLORS[hashString(key) % MONOGRAM_COLORS.length];
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fgHex;
    ctx.font = '600 54px "STKaiti","KaiTi","PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, size / 2, size / 2 + 3);
  }
  const url = c.toDataURL('image/png');
  monogramCache.set(key, url);
  return url;
}

function splitStatusLabel(rawStatus) {
  const str = String(rawStatus || 'active').trim();
  const base = STATUS_LABELS[str];
  if (base) return { short: base, detail: '' };
  const m = str.match(/^([a-zA-Z_-]+)\s*[（(](.+)[）)]$/);
  if (m) {
    const codeLabel = STATUS_LABELS[m[1].toLowerCase()] || m[1];
    const short = m[2].includes('停权') ? '停权中' : codeLabel;
    return { short, detail: m[2].trim() };
  }
  if (str.length > 10) return { short: str.slice(0, 6) + '…', detail: str };
  return { short: str, detail: '' };
}

function isExitedStatus(rawStatus) {
  const s = String(rawStatus || '').toLowerCase();
  return s === 'dead' || s === 'exited';
}

function buildCytoscapeStylesheet(p) {
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        color: p.ink,
        'font-family': '"Segoe UI Variable Text","PingFang SC","Microsoft YaHei UI",sans-serif',
        'font-size': 11.5,
        'text-valign': 'bottom',
        'text-margin-y': 6,
        'text-background-color': p.bg,
        'text-background-opacity': 0.9,
        'text-background-padding': '3px',
        'text-background-shape': 'roundrectangle',
        'text-max-width': '116px',
        'text-wrap': 'ellipsis',
        'transition-property': 'opacity, border-width, border-color',
        'transition-duration': '140ms',
      },
    },
    {
      selector: 'node[type="character"]',
      style: {
        width: 'data(size)',
        height: 'data(size)',
        shape: 'ellipse',
        'background-color': p.surface,
        'background-image': 'data(avatarSrc)',
        'background-fit': 'cover',
        'background-position-x': '50%',
        'background-position-y': '12%',
        'background-clip': 'node',
        'border-width': 'data(ringWidth)',
        'border-color': 'data(ringColor)',
        'font-size': 12.5,
        'font-weight': 600,
      },
    },
    {
      selector: 'node[type="faction"]',
      style: {
        shape: 'round-hexagon',
        width: 48,
        height: 48,
        'background-color': p.factionBg,
        'border-width': 2.2,
        'border-color': p.factionBorder,
        'text-valign': 'bottom',
        'font-weight': 600,
      },
    },
    {
      selector: 'node[type="event"]',
      style: {
        shape: 'round-rectangle',
        width: 'label',
        height: 'label',
        padding: '10px',
        'text-valign': 'center',
        'text-halign': 'center',
        'text-margin-y': 0,
        'text-background-opacity': 0,
        'background-color': p.eventBg,
        'border-width': 1.6,
        'border-color': p.eventBorder,
        'font-size': 11,
        'text-wrap': 'wrap',
        'text-max-width': '144px',
        color: p.ink,
      },
    },
    {
      selector: 'node:parent',
      style: {
        'background-color': p.caseBg,
        'background-opacity': 0.85,
        'border-color': p.caseBorder,
        'border-width': 1.5,
        'border-style': 'dashed',
        padding: '32px',
        'text-valign': 'top',
        'text-halign': 'center',
        'text-margin-y': -10,
        'text-background-color': p.surface,
        'text-background-opacity': 0.96,
        'text-background-padding': '4px',
        'text-background-shape': 'roundrectangle',
        'font-size': 12,
        'font-weight': 600,
        color: p.ink,
      },
    },
    {
      selector: 'node[type="foreshadow"]',
      style: {
        shape: 'diamond',
        width: 34,
        height: 34,
        'background-color': p.fsBg,
        'border-width': 1.8,
        'border-color': p.fsBorder,
        'font-size': 10.5,
        'text-max-width': '130px',
      },
    },
    {
      selector: 'node[type="item"]',
      style: {
        shape: 'hexagon',
        width: 34,
        height: 34,
        'background-color': p.itemBg,
        'border-width': 1.8,
        'border-color': p.itemBorder,
        'font-size': 10.5,
      },
    },
    {
      selector: 'node[type="location"]',
      style: {
        shape: 'round-tag',
        width: 34,
        height: 34,
        'background-color': p.locBg,
        'border-width': 1.8,
        'border-color': p.locBorder,
        'font-size': 10.5,
      },
    },
    {
      selector: 'node[?isExited]',
      style: {
        'border-style': 'dashed',
        opacity: 0.72,
      },
    },
    {
      selector: 'node[visibility="secret"]',
      style: {
        'border-style': 'dashed',
        'border-color': p.secret,
      },
    },
    {
      selector: 'edge',
      style: {
        'curve-style': 'bezier',
        width: 'data(width)',
        'line-color': 'data(color)',
        'target-arrow-color': 'data(color)',
        'target-arrow-shape': 'data(arrowShape)',
        'arrow-scale': 0.85,
        'line-style': 'data(lineStyle)',
        opacity: 0.72,
        label: gs.showEdgeLabels ? 'data(shortLabel)' : '',
        color: p.dim,
        'font-size': 10,
        'text-rotation': 'autorotate',
        'text-background-color': p.bg,
        'text-background-opacity': 0.92,
        'text-background-padding': '2px',
        'text-background-shape': 'roundrectangle',
        'transition-property': 'opacity, width, line-color',
        'transition-duration': '140ms',
      },
    },
    {
      selector: 'edge[kind="participation"], edge[kind="cooccur"], edge[kind="wikilink"]',
      style: {
        opacity: 0.36,
      },
    },
    {
      selector: '.sg-dim',
      style: {
        opacity: 0.12,
      },
    },
    {
      selector: '.sg-hi',
      style: {
        opacity: 1,
        'z-index': 99,
      },
    },
    {
      selector: 'node.sg-hi',
      style: {
        'border-width': 3.5,
      },
    },
    {
      selector: 'edge.sg-hi',
      style: {
        width: 3.2,
        label: 'data(shortLabel)',
        color: p.ink,
        'z-index': 98,
      },
    },
    {
      selector: '.sg-path',
      style: {
        opacity: 1,
        'z-index': 120,
      },
    },
    {
      selector: 'node.sg-path',
      style: {
        'border-color': p.seal,
        'border-width': 4,
      },
    },
    {
      selector: 'edge.sg-path',
      style: {
        'line-color': p.seal,
        'target-arrow-color': p.seal,
        width: 4,
        label: 'data(shortLabel)',
        color: p.ink,
      },
    },
    {
      selector: ':selected',
      style: {
        'overlay-color': p.seal,
        'overlay-opacity': 0.14,
        'overlay-padding': 4,
      },
    },
  ];
}

function toCytoscapeElements(graphData, p) {
  const nodes = (graphData.nodes || []).map((n) => {
    const isChar = n.type === 'character';
    const tier = n.tier || 'support';
    const size = tier === 'core' ? 58 : (tier === 'major' ? 48 : 40);
    const ringWidth = tier === 'core' ? 3.2 : (tier === 'major' ? 2.4 : 2);
    const ringColor = tier === 'core' ? p.coreRing : (tier === 'major' ? p.majorRing : p.supportRing);
    const rawAvatar = n.avatarUrl;
    const avatarSrc = isChar
      ? (rawAvatar ? (portraitCache.get(rawAvatar) || rawAvatar) : nodeMonogramPng(n.label))
      : undefined;
    return {
      data: {
        ...n,
        size,
        ringWidth,
        ringColor,
        avatarSrc,
        isExited: isExitedStatus(n.status),
        rawNode: n,
      },
    };
  });

  const edges = (graphData.edges || []).map((ed) => {
    let color = p.neutral;
    let lineStyle = 'solid';
    let arrowShape = ed.directed ? 'triangle' : 'none';
    let width = edgeWidth(ed.strength);
    let shortLabel = ed.label || '';

    if (ed.kind === 'relation') {
      color = relationColor(ed.relationType, ed.visibility, p);
      if (ed.visibility === 'secret' || ed.relationType === 'secret_link' || ed.relationType === 'creditor') {
        lineStyle = 'dashed';
      }
      if (!shortLabel) shortLabel = REL_LABELS[ed.relationType] || '';
      if (shortLabel.length > 10) shortLabel = shortLabel.slice(0, 9) + '…';
    } else if (ed.kind === 'causal') {
      color = ed.causalType === 'contradicts'
        ? p.enemy
        : (ed.causalType === 'resolves' ? p.ally : p.eventBorder);
      lineStyle = ed.causalType === 'contradicts' ? 'dashed' : 'solid';
      arrowShape = 'triangle';
      width = 2.4;
      shortLabel = shortLabel.slice(0, 10);
    } else if (ed.kind === 'participation') {
      color = p.neutral;
      lineStyle = 'solid';
      width = 1.2;
      shortLabel = '';
    } else if (ed.kind === 'foreshadow_link') {
      color = p.fsBorder;
      lineStyle = 'dotted';
      width = 1.4;
      shortLabel = '';
    } else if (ed.kind === 'item_link') {
      color = p.itemBorder;
      lineStyle = 'dotted';
      width = 1.3;
      shortLabel = '';
    } else if (ed.kind === 'cooccur') {
      color = p.neutral;
      lineStyle = 'dashed';
      width = edgeWidth(ed.strength, 1, 5) * 0.65;
      shortLabel = '';
    } else if (ed.kind === 'wikilink') {
      color = p.neutral;
      lineStyle = 'dotted';
      width = 1.2;
      shortLabel = '';
    }

    return {
      data: {
        id: ed.id,
        source: ed.source,
        target: ed.target,
        kind: ed.kind,
        color,
        lineStyle,
        arrowShape,
        width,
        shortLabel,
        rawEdge: ed,
      },
    };
  });

  return [...nodes, ...edges];
}

function getLayoutConfig(name) {
  const pad = window.innerWidth <= 768 ? 32 : 64;
  if (name === 'breadthfirst') {
    return { name: 'breadthfirst', directed: true, padding: pad, spacingFactor: 1.35, animate: false };
  }
  if (name === 'concentric') {
    return {
      name: 'concentric',
      padding: pad,
      minNodeSpacing: 68,
      animate: false,
      concentric: (node) => {
        const d = node.data();
        if (d.type === 'character' && d.tier === 'core') return 100;
        if (d.type === 'character' && d.tier === 'major') return 70;
        if (d.type === 'event') return 50;
        return 30 + (node.degree() || 0);
      },
    };
  }
  if (name === 'circle') {
    return { name: 'circle', padding: pad, avoidOverlap: true, animate: false };
  }
  return {
    name: 'cose',
    padding: pad,
    animate: false,
    randomize: true,
    componentSpacing: 110,
    nodeOverlap: 28,
    idealEdgeLength: (edge) => (edge.data('kind') === 'participation' ? 120 : 185),
    nodeRepulsion: 24000,
    edgeElasticity: 85,
    nestingFactor: 1.25,
    gravity: 0.25,
    numIter: 1200,
  };
}

function sizeShellToViewport() {
  if (!gs.rootEl) return;
  const rect = gs.rootEl.getBoundingClientRect();
  const mobileBarH = window.innerWidth <= 768 ? 64 : 18;
  const avail = Math.floor(window.innerHeight - rect.top - mobileBarH);
  const minH = window.innerWidth <= 768 ? 460 : 520;
  const clamped = Math.max(minH, Math.min(820, avail));
  gs.rootEl.style.height = `${clamped}px`;
}

function applyNeighborhoodHighlight(focusId, depth = gs.exploreDepth) {
  const cy = gs.cy;
  if (!cy) return;
  cy.elements().removeClass('sg-dim sg-hi');

  if (gs.highlightedPathIds) {
    cy.elements().addClass('sg-dim');
    gs.highlightedPathIds.forEach((id) => {
      cy.getElementById(id).removeClass('sg-dim').addClass('sg-path');
    });
    return;
  }
  cy.elements().removeClass('sg-path');

  if (!focusId) return;
  const target = cy.getElementById(focusId);
  if (!target || target.empty()) return;

  const keepIds = new Set([focusId]);
  if (target.isEdge()) {
    keepIds.add(target.source().id());
    keepIds.add(target.target().id());
  } else {
    let frontier = [target];
    const maxD = Math.max(1, Math.min(3, depth));
    for (let d = 0; d < maxD; d += 1) {
      const next = [];
      for (const node of frontier) {
        node.connectedEdges().forEach((ed) => {
          keepIds.add(ed.id());
          const other = ed.source().id() === node.id() ? ed.target() : ed.source();
          if (!keepIds.has(other.id())) {
            keepIds.add(other.id());
            next.push(other);
          }
        });
        if (node.parent().nonempty()) keepIds.add(node.parent().id());
      }
      frontier = next;
    }
  }

  cy.elements().addClass('sg-dim');
  keepIds.forEach((id) => {
    const el = cy.getElementById(id);
    if (el.nonempty()) el.removeClass('sg-dim').addClass('sg-hi');
  });
}

function runShortestPath(targetId) {
  if (!gs.cy || !gs.pathStartId || !targetId || gs.pathStartId === targetId) return;
  const src = gs.cy.getElementById(gs.pathStartId);
  const dst = gs.cy.getElementById(targetId);
  if (src.empty() || dst.empty()) return;
  const res = gs.cy.elements().aStar({ root: src, goal: dst, directed: false });
  if (!res.found) {
    gs.toast?.('这两个节点在当前图层/章号下没有连通路径');
    gs.pathMode = false;
    gs.pathStartId = null;
    updateHudDom();
    return;
  }
  const ids = new Set();
  res.path.forEach((el) => ids.add(el.id()));
  gs.highlightedPathIds = ids;
  gs.pathMode = false;
  gs.pathStartId = null;
  applyNeighborhoodHighlight(null);
  gs.toast?.(`已找到最短关系链（共 ${Math.floor(res.path.length / 2)} 步）`);
  updateHudDom();
}

function focusNodeById(id, openDetail = true) {
  if (!gs.cy || !id) return;
  const el = gs.cy.getElementById(id);
  if (el.empty()) return;
  gs.highlightedPathIds = null;
  gs.selected = { kind: el.isEdge() ? 'edge' : 'node', id };
  applyNeighborhoodHighlight(id, gs.exploreDepth);
  if (el.isNode()) {
    gs.cy.animate({ center: { eles: el }, zoom: Math.max(gs.cy.zoom(), 1.05) }, { duration: 240 });
  }
  if (openDetail) renderDetailDrawer();
  updateHudDom();
}

function renderDetailDrawer() {
  if (!gs.rootEl) return;
  const drawer = gs.rootEl.querySelector('.sg-drawer');
  if (!drawer) return;

  if (!gs.selected || !gs.data) {
    drawer.hidden = true;
    drawer.innerHTML = '';
    return;
  }

  const nodeById = new Map((gs.data.nodes || []).map((n) => [n.id, n]));
  const edges = gs.data.edges || [];

  if (gs.selected.kind === 'node') {
    const node = nodeById.get(gs.selected.id);
    if (!node) { drawer.hidden = true; return; }

    const relEdges = edges.filter((ed) => ed.source === node.id || ed.target === node.id);
    const charRels = relEdges.filter((ed) => ed.kind === 'relation' || ed.kind === 'cooccur' || ed.kind === 'wikilink');
    const eventRels = relEdges.filter((ed) => ed.kind === 'participation');
    const hf = node.meta?.hardFacts || null;
    const statusInfo = splitStatusLabel(node.status);

    let body = '';
    if (node.type === 'character') {
      body += `
        <div class="sg-drawer-hero">
          ${node.avatarUrl
            ? `<img class="sg-hero-avatar" src="${e(portraitCache.get(node.avatarUrl) || node.avatarUrl)}" alt="${e(node.label)}">`
            : `<img class="sg-hero-avatar" src="${e(nodeMonogramPng(node.label))}" alt="${e(node.label)}">`}
          <div>
            <h4>${e(node.label)}</h4>
            <div class="sg-drawer-badges">
              <span class="sg-badge">${e(node.tier === 'core' ? '核心' : (node.tier === 'major' ? '重要' : '配角'))}</span>
              <span class="sg-badge">${e(statusInfo.short)}</span>
              ${node.appearances ? `<span class="sg-badge">出场 ${e(node.appearances)} 章</span>` : ''}
            </div>
          </div>
        </div>
        ${statusInfo.detail ? `<div class="sg-status-note">${e(statusInfo.detail)}</div>` : ''}
        ${node.meta?.role ? `<p class="sg-drawer-desc">${e(node.meta.role)}</p>` : ''}
        <div class="sg-depth-row">
          <span>邻域深度：</span>
          ${[1, 2, 3].map((d) => `<button type="button" class="sg-chip-btn${gs.exploreDepth === d ? ' is-on' : ''}" data-sg-act="depth" data-depth="${d}">${d} 度</button>`).join('')}
          <button type="button" class="sg-chip-btn${gs.pathMode ? ' is-on' : ''}" data-sg-act="start-path" data-id="${e(node.id)}">${gs.pathMode ? '请点终点…' : '查路径'}</button>
        </div>
      `;
      if (hf) {
        body += `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">截至第 ${e(hf.asOfChapter)} 章硬事实</div>
            ${hf.location ? `<div class="sg-kv"><span>位置</span><span>${e(hf.location)}</span></div>` : ''}
            ${hf.inventory_or_money ? `<div class="sg-kv"><span>现装/资产</span><span>${e(hf.inventory_or_money)}</span></div>` : ''}
            ${hf.known_facts ? `<div class="sg-kv"><span>已知</span><span>${e(Array.isArray(hf.known_facts) ? hf.known_facts.join('；') : hf.known_facts)}</span></div>` : ''}
            ${hf.unknown_or_misbelief ? `<div class="sg-kv"><span>未知/误解</span><span>${e(Array.isArray(hf.unknown_or_misbelief) ? hf.unknown_or_misbelief.join('；') : hf.unknown_or_misbelief)}</span></div>` : ''}
          </div>
        `;
      }
      if (charRels.length) {
        body += `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">直连关系（${charRels.length}）</div>
            <div class="sg-rel-list">
              ${charRels.slice(0, 18).map((ed) => {
                const otherId = ed.source === node.id ? ed.target : ed.source;
                const other = nodeById.get(otherId);
                return `<button type="button" class="sg-rel-row" data-sg-act="select-edge" data-id="${e(ed.id)}">
                  <span class="sg-rel-name">${e(other?.label || otherId)}</span>
                  <span class="sg-rel-tag">${e(ed.label || REL_LABELS[ed.relationType] || (ed.kind === 'cooccur' ? '共现' : '双链'))}</span>
                </button>`;
              }).join('')}
            </div>
          </div>
        `;
      }
      if (eventRels.length) {
        body += `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">参与事件（${eventRels.length}）</div>
            <div class="sg-rel-list">
              ${eventRels.map((ed) => {
                const evtId = ed.source === node.id ? ed.target : ed.source;
                const evt = nodeById.get(evtId);
                return `<button type="button" class="sg-rel-row" data-sg-act="focus-node" data-id="${e(evtId)}">
                  <span class="sg-rel-name">${e(evt?.label || evtId)}</span>
                  <span class="sg-rel-tag">${e(ed.label || '')}</span>
                </button>`;
              }).join('')}
            </div>
          </div>
        `;
      }
      if (node.meta?.source?.startsWith('wiki/')) {
        body += `<div class="sg-drawer-actions"><button type="button" class="studio-solid-btn" data-sg-act="open-wiki" data-path="${e(node.meta.source)}">打开 Wiki 档案</button></div>`;
      }
    } else if (node.type === 'event') {
      const m = node.meta || {};
      const chRange = node.endChapter && node.endChapter !== node.startChapter
        ? `第 ${node.startChapter}～${node.endChapter} 章`
        : `第 ${node.startChapter} 章`;
      const causal = edges.filter((ed) => ed.kind === 'causal' && (ed.source === node.id || ed.target === node.id));
      body += `
        <div class="sg-drawer-head-plain">
          <div class="sg-drawer-badges">
            <span class="sg-badge">${e(EVENT_KIND_LABELS[node.kind] || node.kind || '事件')}</span>
            <span class="sg-badge">${e(statusInfo.short)}</span>
            <span class="sg-badge">${e(chRange)}</span>
          </div>
          <h4>${e(node.label)}</h4>
        </div>
        ${m.summary ? `<p class="sg-drawer-desc">${e(m.summary)}</p>` : ''}
        ${(m.participants || []).length ? `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">参演角色</div>
            <div class="sg-rel-list">
              ${m.participants.map((pt) => {
                const pname = typeof pt === 'string' ? pt : pt.name;
                const prole = typeof pt === 'object' ? (pt.role || '') : '';
                return `<button type="button" class="sg-rel-row" data-sg-act="focus-node" data-id="${e(`char:${pname}`)}">
                  <span class="sg-rel-name">${e(pname)}</span>
                  <span class="sg-rel-tag">${e(prole)}</span>
                </button>`;
              }).join('')}
            </div>
          </div>` : ''}
        ${(m.foreshadowIds || []).length ? `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">关联伏笔</div>
            <div class="sg-rel-list">
              ${m.foreshadowIds.map((fsid) => {
                const fNode = nodeById.get(`fs:${fsid}`);
                return `<button type="button" class="sg-rel-row" data-sg-act="focus-node" data-id="${e(`fs:${fsid}`)}">
                  <span class="sg-rel-name">${e(fNode?.label || fsid)}</span>
                  <span class="sg-rel-tag">${e(fsid)}</span>
                </button>`;
              }).join('')}
            </div>
          </div>` : ''}
        ${causal.length ? `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">事件因果链</div>
            <div class="sg-rel-list">
              ${causal.map((ed) => {
                const isOut = ed.source === node.id;
                const other = nodeById.get(isOut ? ed.target : ed.source);
                return `<button type="button" class="sg-rel-row" data-sg-act="focus-node" data-id="${e(isOut ? ed.target : ed.source)}">
                  <span class="sg-rel-name">${isOut ? '→ ' : '← '}${e(other?.label || '')}</span>
                  <span class="sg-rel-tag">${e(ed.label || ed.causalType || '')}</span>
                </button>`;
              }).join('')}
            </div>
          </div>` : ''}
        <div class="sg-drawer-actions">
          <button type="button" class="studio-solid-btn" data-sg-act="open-chapter" data-ch="${e(node.startChapter)}">跳至第 ${e(node.startChapter)} 章</button>
        </div>
      `;
    } else if (node.type === 'foreshadow') {
      const m = node.meta || {};
      body += `
        <div class="sg-drawer-head-plain">
          <div class="sg-drawer-badges">
            <span class="sg-badge">伏笔 ${e(m.foreshadowId || '')}</span>
            <span class="sg-badge">${e(statusInfo.short)}</span>
            ${node.plantedChapter ? `<span class="sg-badge">第 ${e(node.plantedChapter)} 章埋</span>` : ''}
          </div>
          <h4>${e(node.label)}</h4>
        </div>
        ${m.spoilerMasked ? '<p class="sg-drawer-desc">当前处于防剧透模式，核心底牌标题已脱敏。点击底部「暗线剧透」可查看完整说明。</p>' : (m.notes ? `<p class="sg-drawer-desc">${e(m.notes)}</p>` : '')}
        ${(m.revealPlan || []).length ? `
          <div class="sg-drawer-sec">
            <div class="sg-drawer-sec-title">暴露阶梯（截至当前章）</div>
            <div class="sg-timeline">
              ${m.revealPlan.map((step) => `
                <div class="sg-tl-item${step.done ? ' is-done' : ''}">
                  <div class="sg-tl-ch">第 ${e(step.chapter)} 章 · ${e(step.stage)}</div>
                  <div class="sg-tl-note">${e(step.hint || '')}</div>
                </div>`).join('')}
            </div>
          </div>` : ''}
      `;
    } else {
      body += `
        <div class="sg-drawer-head-plain">
          <div class="sg-drawer-badges"><span class="sg-badge">${e(node.type)}</span></div>
          <h4>${e(node.label)}</h4>
        </div>
        ${node.meta?.summary ? `<p class="sg-drawer-desc">${e(node.meta.summary)}</p>` : ''}
        ${node.meta?.source?.startsWith('wiki/') ? `<div class="sg-drawer-actions"><button type="button" class="studio-solid-btn" data-sg-act="open-wiki" data-path="${e(node.meta.source)}">打开 Wiki 页面</button></div>` : ''}
      `;
    }

    drawer.innerHTML = `<button type="button" class="sg-drawer-close" data-sg-act="close-drawer" aria-label="关闭详情">×</button>${body}`;
    drawer.hidden = false;
    return;
  }

  const edge = edges.find((ed) => ed.id === gs.selected.id);
  if (!edge) { drawer.hidden = true; return; }
  const src = nodeById.get(edge.source);
  const dst = nodeById.get(edge.target);
  const hist = Array.isArray(edge.history) ? edge.history : [];
  let body = `
    <div class="sg-drawer-head-plain">
      <div class="sg-drawer-badges">
        <span class="sg-badge">${e(edge.kind === 'relation' ? (REL_LABELS[edge.relationType] || edge.relationType) : edge.kind)}</span>
        ${edge.visibility === 'secret' ? '<span class="sg-badge is-secret">暗线</span>' : ''}
        ${edge.strength ? `<span class="sg-badge">强度 ${e(edge.strength)}/5</span>` : ''}
      </div>
      <h4>${e(src?.label || edge.source)} ${edge.directed ? '→' : '↔'} ${e(dst?.label || edge.target)}</h4>
    </div>
    ${edge.summary ? `<p class="sg-drawer-desc">${e(edge.summary)}</p>` : ''}
    ${edge.label && !hist.length ? `<p class="sg-drawer-desc">${e(edge.label)}</p>` : ''}
  `;
  if (hist.length) {
    body += `
      <div class="sg-drawer-sec">
        <div class="sg-drawer-sec-title">关系演变时间轴（${hist.length} 次记录）</div>
        <div class="sg-timeline">
          ${hist.map((h) => `
            <div class="sg-tl-item is-done">
              <div class="sg-tl-ch">第 ${e(h.chapter)} 章 · ${e(h.label || REL_LABELS[h.relationType] || '')}
                ${h.visibility === 'secret' ? '<span class="sg-badge is-secret">暗线</span>' : ''}
              </div>
              ${h.evidence ? `<div class="sg-tl-note">${e(h.evidence)}</div>` : ''}
              ${h.triggerEventId ? `<button type="button" class="sg-inline-link" data-sg-act="focus-node" data-id="${e(`evt:${h.triggerEventId}`)}">查看触发事件 →</button>` : ''}
            </div>`).join('')}
        </div>
      </div>
    `;
  }
  drawer.innerHTML = `<button type="button" class="sg-drawer-close" data-sg-act="close-drawer" aria-label="关闭详情">×</button>${body}`;
  drawer.hidden = false;
}

function updateHudDom() {
  if (!gs.rootEl) return;
  const statsEl = gs.rootEl.querySelector('.sg-stats');
  if (statsEl && gs.data?.stats) {
    const s = gs.data.stats;
    statsEl.textContent = `${s.characterCount} 人 · ${s.eventCount} 事件 · ${s.foreshadowCount} 伏笔 · ${s.edgeCount} 连线`;
  }
  const legendEl = gs.rootEl.querySelector('.sg-legend');
  if (legendEl) legendEl.hidden = !gs.showLegend;
  gs.rootEl.querySelectorAll('[data-sg-act="toggle-legend"]').forEach((btn) => btn.classList.toggle('is-on', gs.showLegend));
  gs.rootEl.querySelectorAll('[data-sg-act="toggle-edge-labels"]').forEach((btn) => btn.classList.toggle('is-on', gs.showEdgeLabels));
  gs.rootEl.querySelectorAll('[data-sg-act="toggle-wikilinks"]').forEach((btn) => btn.classList.toggle('is-on', gs.includeWikiLinks));
  gs.rootEl.querySelectorAll('[data-sg-act="toggle-secrets"]').forEach((btn) => btn.classList.toggle('is-on', gs.includeSecrets));
  gs.rootEl.querySelectorAll('[data-sg-act="layout"]').forEach((btn) => btn.classList.toggle('is-on', btn.dataset.layout === gs.layoutName));
  const pathHint = gs.rootEl.querySelector('.sg-path-banner');
  if (pathHint) pathHint.hidden = !gs.pathMode;
}

function mountCytoscape(preservePositions = false) {
  if (!gs.rootEl || !gs.data) return;
  if (typeof window.cytoscape !== 'function') {
    const canvas = gs.rootEl.querySelector('.sg-canvas');
    if (canvas) canvas.innerHTML = '<div class="sg-fallback-msg">未加载 Cytoscape.js（请检查 /vendor/cytoscape.min.js）</div>';
    return;
  }

  const canvas = gs.rootEl.querySelector('.sg-canvas');
  if (!canvas) return;
  sizeShellToViewport();
  const p = readPalette();
  const prevPositions = {};
  if (preservePositions && gs.cy) {
    gs.cy.nodes().forEach((n) => { prevPositions[n.id()] = { ...n.position() }; });
  }
  if (gs.cy) {
    try { gs.cy.destroy(); } catch {}
    gs.cy = null;
  }

  const elements = toCytoscapeElements(gs.data, p);
  const layoutKey = `${gs.projectId}|${[...gs.layers].sort().join(',')}|${gs.layoutName}|${gs.includeWikiLinks ? 1 : 0}`;
  const reusePos = preservePositions && Object.keys(prevPositions).length > 0 && gs.laidOutKey === layoutKey;

  const cy = window.cytoscape({
    container: canvas,
    elements,
    style: buildCytoscapeStylesheet(p),
    layout: reusePos ? { name: 'preset', fit: false } : getLayoutConfig(gs.layoutName),
    wheelSensitivity: 0.25,
    minZoom: 0.25,
    maxZoom: 3,
  });

  if (reusePos) {
    cy.nodes().forEach((n) => {
      if (prevPositions[n.id()]) n.position(prevPositions[n.id()]);
    });
  } else {
    gs.laidOutKey = layoutKey;
  }

  cy.on('tap', 'node', (evt) => {
    const id = evt.target.id();
    if (gs.pathMode && gs.pathStartId) {
      runShortestPath(id);
      return;
    }
    gs.highlightedPathIds = null;
    gs.selected = { kind: 'node', id };
    applyNeighborhoodHighlight(id, gs.exploreDepth);
    renderDetailDrawer();
  });

  cy.on('tap', 'edge', (evt) => {
    const id = evt.target.id();
    gs.highlightedPathIds = null;
    gs.selected = { kind: 'edge', id };
    applyNeighborhoodHighlight(id, 1);
    renderDetailDrawer();
  });

  cy.on('tap', (evt) => {
    if (evt.target === cy) {
      gs.selected = null;
      gs.pathMode = false;
      gs.pathStartId = null;
      gs.highlightedPathIds = null;
      applyNeighborhoodHighlight(null);
      renderDetailDrawer();
      updateHudDom();
    }
  });

  cy.on('mouseover', 'node', (evt) => {
    if (!gs.selected && !gs.highlightedPathIds) {
      applyNeighborhoodHighlight(evt.target.id(), 1);
    }
  });
  cy.on('mouseout', 'node', () => {
    if (!gs.selected && !gs.highlightedPathIds) {
      applyNeighborhoodHighlight(null);
    }
  });

  gs.cy = cy;
  // 预加载并按「头部优先」裁剪竖版立绘为 160×160 PNG，缓存复用且彻底消除切头与白圈
  const charAvatarNodes = (gs.data.nodes || []).filter((n) => n.type === 'character' && n.avatarUrl);
  for (const n of charAvatarNodes) {
    if (portraitCache.has(n.avatarUrl)) continue;
    const img = new Image();
    img.onload = async () => {
      try { await img.decode?.(); } catch {}
      if (gs.cy !== cy) return;
      const cropped = cropPortraitFromImage(img, n.avatarUrl);
      const el = cy.getElementById(n.id);
      if (el.nonempty()) {
        el.data('avatarSrc', cropped);
        el.style('background-image', cropped);
      }
      if (gs.selected?.kind === 'node' && gs.selected.id === n.id) {
        renderDetailDrawer();
      }
    };
    img.src = n.avatarUrl;
  }
  if (gs.selected) applyNeighborhoodHighlight(gs.selected.id, gs.exploreDepth);
  renderDetailDrawer();
  updateHudDom();

  // 兜底：手机端动态视口/WebView 排版可能晚于 Cytoscape 初始化，下一帧强制 resize + fit，防画布空白或偏移
  const fitPad = window.innerWidth <= 768 ? 28 : 48;
  requestAnimationFrame(() => {
    if (gs.cy !== cy) return;
    cy.resize();
    if (!reusePos && cy.elements().nonempty()) cy.fit(undefined, fitPad);
    cy.forceRender();
  });
}

function attachObservers() {
  if (!gs.themeObserver) {
    gs.themeObserver = new MutationObserver(() => {
      // 切换明/暗/纸张主题时仅重刷色板，绝不重跑布局打乱坐标
      if (gs.cy) gs.cy.style(buildCytoscapeStylesheet(readPalette())).update();
    });
    gs.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance'] });
  }
  if (!gs.resizeObserver && gs.rootEl && typeof ResizeObserver === 'function') {
    let lastW = 0;
    let lastH = 0;
    gs.resizeObserver = new ResizeObserver((entries) => {
      if (!gs.cy) return;
      const rect = entries[0]?.contentRect;
      const w = rect ? rect.width : gs.cy.width();
      const h = rect ? rect.height : gs.cy.height();
      gs.cy.resize();
      if ((lastW === 0 || lastH === 0) && w > 0 && h > 0 && gs.cy.elements().nonempty()) {
        gs.cy.fit(undefined, window.innerWidth <= 768 ? 28 : 48);
        gs.cy.forceRender();
      }
      lastW = w;
      lastH = h;
    });
    gs.resizeObserver.observe(gs.rootEl);
  }
}

export function destroyStoryGraph() {
  if (gs.sliderTimer) { clearTimeout(gs.sliderTimer); gs.sliderTimer = null; }
  if (gs.cy) {
    try { gs.cy.destroy(); } catch {}
    gs.cy = null;
  }
  if (gs.themeObserver) {
    gs.themeObserver.disconnect();
    gs.themeObserver = null;
  }
  if (gs.resizeObserver) {
    gs.resizeObserver.disconnect();
    gs.resizeObserver = null;
  }
  gs.rootEl = null;
}

export function renderStoryGraphHtml() {
  const maxCh = gs.maxChapter ?? gs.latestChapter ?? 1;
  const latestCh = Math.max(1, gs.latestChapter ?? 1);
  const fallbackBanner = gs.data?.sources?.fallbackMode
    ? '<div class="sg-fallback-banner">未建立 07/08 结构化账本，当前已自动降级为 Wiki 双链 + 章节共现 + 伏笔图谱。</div>'
    : '';
  return `
    <div class="sg-shell" data-sg-root="1">
      <div class="sg-canvas" aria-label="人物关系与事件图谱画布"></div>

      <!-- 左上浮层：图层筛选 + 搜索定位（借鉴 LightRAG） -->
      <div class="sg-hud sg-hud-tl">
        <div class="sg-layer-chips">
          ${LAYER_META.map(([id, label]) => `<button type="button" class="sg-chip-btn${gs.layers.has(id) ? ' is-on' : ''}" data-sg-act="layer" data-layer="${id}">${label}</button>`).join('')}
          <button type="button" class="sg-chip-btn${gs.includeWikiLinks ? ' is-on' : ''}" data-sg-act="toggle-wikilinks" title="叠加 Wiki 双向链接">双链</button>
        </div>
        <div class="sg-search-row">
          <input type="search" class="sg-search-input" placeholder="搜索人物 / 事件 / 伏笔…" value="${e(gs.searchQuery)}" aria-label="搜索图谱节点">
          <div class="sg-search-results" hidden></div>
        </div>
        ${fallbackBanner}
        <div class="sg-path-banner" hidden>路径模式：请点击另一个目标节点（空白处取消）</div>
      </div>

      <!-- 左下浮层：紧凑竖排工具胶囊（借鉴 LightRAG，不侵占底部滑块区） -->
      <div class="sg-hud sg-hud-bl">
        <div class="sg-rail-group">
          ${LAYOUT_OPTIONS.map(([id, label]) => `<button type="button" class="sg-tool-btn${gs.layoutName === id ? ' is-on' : ''}" data-sg-act="layout" data-layout="${id}">${label}</button>`).join('')}
        </div>
        <div class="sg-rail-sep"></div>
        <div class="sg-rail-grid">
          <button type="button" class="sg-tool-btn" data-sg-act="zoom-in" title="放大">+</button>
          <button type="button" class="sg-tool-btn" data-sg-act="zoom-out" title="缩小">−</button>
          <button type="button" class="sg-tool-btn" data-sg-act="fit" title="适应画布">适应</button>
          <button type="button" class="sg-tool-btn" data-sg-act="fullscreen" title="全屏">全屏</button>
          <button type="button" class="sg-tool-btn${gs.showEdgeLabels ? ' is-on' : ''}" data-sg-act="toggle-edge-labels" title="常显边文字">边字</button>
          <button type="button" class="sg-tool-btn${gs.showLegend ? ' is-on' : ''}" data-sg-act="toggle-legend" title="图例">图例</button>
          <button type="button" class="sg-tool-btn is-wide" data-sg-act="export-png" title="导出高清 PNG">导出 PNG</button>
        </div>
      </div>

      <!-- 底部居中窄条：防剧透时间滑块 -->
      <div class="sg-hud sg-hud-bc">
        <label class="sg-slider-label">
          <span>截至第 <strong class="sg-ch-num">${e(maxCh)}</strong> 章</span>
          <input type="range" class="sg-ch-slider" min="1" max="${e(latestCh)}" value="${e(Math.min(maxCh, latestCh))}">
        </label>
        <button type="button" class="sg-chip-btn${gs.includeSecrets ? ' is-on' : ''}" data-sg-act="toggle-secrets" title="默认防剧透，开启后显示尚未揭露的暗线与完整伏笔标题">暗线剧透</button>
        <span class="sg-stats"></span>
      </div>

      <!-- 右上浮层：平时隐藏，点击节点或边才浮现 -->
      <aside class="sg-hud sg-drawer" hidden aria-label="图谱节点或关系详情"></aside>

      <!-- 右下浮层：图例（默认收起） -->
      <div class="sg-hud sg-legend" hidden>
        <div class="sg-legend-row"><i style="background:#b7791f"></i>亲情 <i style="background:#1f7a62"></i>盟友/搭档 <i style="background:#2b5ea8"></i>师徒/上下级</div>
        <div class="sg-legend-row"><i style="background:#c05621"></i>戒备 <i style="background:#b03a30"></i>敌对 <i style="background:#6f42a8"></i>暗线(虚线)</div>
        <div class="sg-legend-row">○ 人物 · ⬡ 势力/遗物 · ▭ 事件 · ◇ 伏笔</div>
      </div>
    </div>
  `;
}

export async function mountStoryGraph(container, { projectId, apiJson, toast, onNavigate }) {
  gs.apiJson = apiJson;
  gs.toast = toast;
  gs.onNavigate = onNavigate;
  if (gs.projectId !== projectId) {
    gs.projectId = projectId;
    gs.maxChapter = null;
    gs.selected = null;
    gs.highlightedPathIds = null;
    gs.pathMode = false;
    gs.pathStartId = null;
    gs.laidOutKey = '';
  }

  container.innerHTML = renderStoryGraphHtml();
  const root = container.querySelector('[data-sg-root="1"]');
  gs.rootEl = root;
  sizeShellToViewport();
  attachObservers();
  bindRootEvents(root);
  await reloadGraphData({ preservePositions: false });
}

async function reloadGraphData({ preservePositions = false } = {}) {
  if (!gs.projectId || !gs.apiJson) return;
  gs.loading = true;
  const params = new URLSearchParams();
  if (gs.maxChapter !== null) params.set('maxChapter', String(gs.maxChapter));
  params.set('layers', [...gs.layers].join(','));
  if (gs.includeCooccur !== undefined) params.set('includeCooccur', gs.includeCooccur ? '1' : '0');
  params.set('includeWikiLinks', gs.includeWikiLinks ? '1' : '0');
  if (gs.includeSecrets) params.set('includeSecrets', '1');

  try {
    const data = await gs.apiJson(`/api/studio/projects/${gs.projectId}/graph?${params.toString()}`);
    gs.data = data;
    gs.latestChapter = Math.max(1, Number(data.latestChapter) || 1);
    if (gs.maxChapter === null || gs.maxChapter > gs.latestChapter) {
      gs.maxChapter = gs.latestChapter;
    }
    const slider = gs.rootEl?.querySelector('.sg-ch-slider');
    const numEl = gs.rootEl?.querySelector('.sg-ch-num');
    if (slider) { slider.max = String(gs.latestChapter); slider.value = String(gs.maxChapter); }
    if (numEl) numEl.textContent = String(gs.maxChapter);
    mountCytoscape(preservePositions);
  } catch (err) {
    gs.toast?.(err.message || '图谱加载失败');
  } finally {
    gs.loading = false;
  }
}

function bindRootEvents(root) {
  root.addEventListener('click', async (evt) => {
    const btn = evt.target.closest('[data-sg-act]');
    if (!btn) return;
    const act = btn.dataset.sgAct;
    if (act === 'layer') {
      const layer = btn.dataset.layer;
      if (gs.layers.has(layer)) {
        if (gs.layers.size > 1) gs.layers.delete(layer);
      } else {
        gs.layers.add(layer);
      }
      btn.classList.toggle('is-on', gs.layers.has(layer));
      await reloadGraphData({ preservePositions: false });
    } else if (act === 'toggle-wikilinks') {
      gs.includeWikiLinks = !gs.includeWikiLinks;
      await reloadGraphData({ preservePositions: true });
    } else if (act === 'layout') {
      gs.layoutName = btn.dataset.layout;
      if (gs.cy) {
        gs.cy.layout(getLayoutConfig(gs.layoutName)).run();
        gs.laidOutKey = `${gs.projectId}|${[...gs.layers].sort().join(',')}|${gs.layoutName}|${gs.includeWikiLinks ? 1 : 0}`;
      }
      updateHudDom();
    } else if (act === 'zoom-in' && gs.cy) {
      gs.cy.zoom({ level: gs.cy.zoom() * 1.25, renderedPosition: { x: gs.cy.width() / 2, y: gs.cy.height() / 2 } });
    } else if (act === 'zoom-out' && gs.cy) {
      gs.cy.zoom({ level: gs.cy.zoom() * 0.8, renderedPosition: { x: gs.cy.width() / 2, y: gs.cy.height() / 2 } });
    } else if (act === 'fit' && gs.cy) {
      gs.cy.resize();
      gs.cy.fit(undefined, window.innerWidth <= 768 ? 28 : 48);
      gs.cy.forceRender();
    } else if (act === 'fullscreen') {
      if (!document.fullscreenElement) await root.requestFullscreen?.().catch(() => {});
      else await document.exitFullscreen?.().catch(() => {});
    } else if (act === 'toggle-edge-labels') {
      gs.showEdgeLabels = !gs.showEdgeLabels;
      if (gs.cy) gs.cy.style(buildCytoscapeStylesheet(readPalette())).update();
      updateHudDom();
    } else if (act === 'toggle-legend') {
      gs.showLegend = !gs.showLegend;
      updateHudDom();
    } else if (act === 'toggle-secrets') {
      gs.includeSecrets = !gs.includeSecrets;
      await reloadGraphData({ preservePositions: true });
    } else if (act === 'export-png' && gs.cy) {
      const url = gs.cy.png({ full: true, scale: 2, bg: readPalette().bg });
      const a = document.createElement('a');
      a.href = url;
      a.download = `story-graph-ch${gs.maxChapter || 1}.png`;
      a.click();
    } else if (act === 'close-drawer') {
      gs.selected = null;
      gs.highlightedPathIds = null;
      gs.pathMode = false;
      applyNeighborhoodHighlight(null);
      renderDetailDrawer();
      updateHudDom();
    } else if (act === 'depth') {
      gs.exploreDepth = Number(btn.dataset.depth) || 1;
      if (gs.selected) applyNeighborhoodHighlight(gs.selected.id, gs.exploreDepth);
      renderDetailDrawer();
    } else if (act === 'start-path') {
      gs.pathMode = true;
      gs.pathStartId = btn.dataset.id;
      updateHudDom();
      renderDetailDrawer();
    } else if (act === 'focus-node' || act === 'select-edge') {
      focusNodeById(btn.dataset.id, true);
    } else if (act === 'open-wiki') {
      gs.onNavigate?.({ type: 'wiki', path: btn.dataset.path });
    } else if (act === 'open-chapter') {
      gs.onNavigate?.({ type: 'chapter', chapterNumber: Number(btn.dataset.ch) });
    }
  });

  const slider = root.querySelector('.sg-ch-slider');
  const numEl = root.querySelector('.sg-ch-num');
  if (slider) {
    slider.addEventListener('input', () => {
      const val = Number(slider.value) || 1;
      gs.maxChapter = val;
      if (numEl) numEl.textContent = String(val);
      if (gs.sliderTimer) clearTimeout(gs.sliderTimer);
      gs.sliderTimer = setTimeout(() => { reloadGraphData({ preservePositions: true }); }, 140);
    });
  }

  const searchInput = root.querySelector('.sg-search-input');
  const resultsBox = root.querySelector('.sg-search-results');
  if (searchInput && resultsBox) {
    searchInput.addEventListener('input', () => {
      gs.searchQuery = searchInput.value.trim();
      if (!gs.searchQuery || !gs.data?.nodes) {
        resultsBox.hidden = true;
        resultsBox.innerHTML = '';
        return;
      }
      const q = gs.searchQuery.toLowerCase();
      const hits = gs.data.nodes
        .filter((n) => String(n.label || '').toLowerCase().includes(q))
        .slice(0, 8);
      if (!hits.length) {
        resultsBox.hidden = true;
        resultsBox.innerHTML = '';
        return;
      }
      resultsBox.innerHTML = hits.map((n) => `<button type="button" class="sg-search-item" data-sg-act="focus-node" data-id="${e(n.id)}"><span>${e(n.label)}</span><small>${e(n.type)}</small></button>`).join('');
      resultsBox.hidden = false;
    });
    resultsBox.addEventListener('click', () => {
      resultsBox.hidden = true;
      searchInput.blur();
    });
  }
}
