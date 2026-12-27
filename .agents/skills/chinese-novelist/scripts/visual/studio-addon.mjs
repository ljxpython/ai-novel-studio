import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fileExists,
  readJson,
  writeJsonAtomic,
  sha256,
  normalizeNewlines,
} from '../../../../../scripts/writing/lib/common.mjs';
import { setChapterLock, resolveChapterPath } from '../../../../../scripts/writing/write_guard.mjs';
import { analyzeProseQuality } from '../../../../../scripts/writing/check_prose_quality.mjs';
import { checkForeshadowLedger } from '../../../../../scripts/writing/check_foreshadow.mjs';
import { sliceCharacterTimelineBefore, validateCharacterTimeline } from '../../../../../scripts/writing/context_pack.mjs';
import { lintBookWiki } from '../../../../../scripts/writing/lint_wiki.mjs';
import { checkAllFinalizedSettlements } from '../../../../../scripts/writing/check_settlement.mjs';
import { buildAllWrittenSeamCards } from '../../../../../scripts/writing/check_seam.mjs';
import { sliceEventsAt, sliceRelationsAt } from '../../../../../scripts/writing/check_graph_ledgers.mjs';
import { formatForFanqie } from '../../../../../scripts/export/export_fanqie.mjs';
import {
  buildLineDiff,
  createBookProject,
  deleteCustomStyleTemplate,
  loadStyleTemplates,
  saveCustomStyleTemplate,
} from '../../../../../scripts/writing/studio_project.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const DEFAULT_ANTI_AI_RULES_PATH = path.join(REPO_ROOT, 'assets/anti-ai/rules.json');

function padChapter(num) {
  return String(num).padStart(4, '0');
}

function assertInside(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    throw Object.assign(new Error('路径越界，已拒绝访问'), { status: 403 });
  }
  return resolvedTarget;
}

const COVER_FILES = [
  ['cover.png', 'image/png'],
  ['cover.jpg', 'image/jpeg'],
  ['cover.jpeg', 'image/jpeg'],
  ['cover.webp', 'image/webp'],
];

async function findProjectCover(projectDir) {
  for (const [name, mime] of COVER_FILES) {
    const full = assertInside(projectDir, path.join(projectDir, name));
    if (await fileExists(full)) return { name, path: full, mime };
  }
  return null;
}

async function readBookOverview(projectId, resolved) {
  const { projectDir, project } = resolved;
  const bookJsonPath = path.join(projectDir, 'book.json');
  const bookMeta = (await fileExists(bookJsonPath)) ? await readJson(bookJsonPath) : {};
  const planPath = path.join(projectDir, '02-写作计划.json');
  const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
  const chapters = plan.chapters ?? [];
  const totalChapters = Number(bookMeta.targetChapters || project.totalChapters || chapters.length || 0);
  const writtenChapters = project.chapters.filter((c) => c.exists).length;
  const finalizedChapters = chapters.filter((c) => c.status === 'finalized' || c.status === 'completed').length;
  const totalWords = Number(project.actualWords ?? chapters.reduce((s, c) => s + (Number(c.wordCount) || 0), 0));
  const latestNum = chapters.reduce((m, c) => Math.max(m, Number(c.number ?? c.chapterNumber) || 0), 1);

  const fsPath = path.join(projectDir, '04-伏笔账本.json');
  const foreshadow = (await fileExists(fsPath))
    ? checkForeshadowLedger(await readJson(fsPath), latestNum).stats
    : null;

  let outlineContract = '';
  let outlinePremise = '';
  const outlinePath = path.join(projectDir, '01-大纲.md');
  if (await fileExists(outlinePath)) {
    const md = await fs.readFile(outlinePath, 'utf8');
    const cc = md.match(/##\s*核心契约\s*\n+([\s\S]*?)(?:\n##\s|$)/);
    if (cc) outlineContract = cc[1].trim();
    const intro = md.match(/##\s*(?:简介|故事简介|一句话卖点)\s*\n+([\s\S]*?)(?:\n##\s|$)/);
    if (intro) outlinePremise = intro[1].trim();
  }

  const cover = await findProjectCover(projectDir);
  const isCompleted = totalChapters > 0 && finalizedChapters >= totalChapters;
  const tags = [
    bookMeta.genre || project.genre,
    bookMeta.audience,
    bookMeta.pov,
    bookMeta.platform,
    bookMeta.styleName,
  ].filter(Boolean);
  if (typeof bookMeta.subGenre === 'string' && bookMeta.subGenre.trim()) {
    for (const t of bookMeta.subGenre.split(/[·、,，/]+/).map((s) => s.trim()).filter(Boolean)) {
      if (!tags.includes(t)) tags.push(t);
    }
  }

  return {
    projectId,
    title: bookMeta.title || project.title || path.basename(projectDir),
    genre: bookMeta.genre || project.genre || '',
    tags: tags.slice(0, 7),
    stage: isCompleted ? '已完结' : (writtenChapters > 0 ? '连载中' : '筹备中'),
    totalChapters,
    writtenChapters,
    finalizedChapters,
    totalWords,
    completionRate: totalChapters > 0 ? Math.round((finalizedChapters / totalChapters) * 100) : 0,
    minWordsPerChapter: Number(bookMeta.minWordsPerChapter || project.minWordsPerChapter || 2000),
    premise: String(bookMeta.premise || outlinePremise || '').trim(),
    coreContract: String(bookMeta.coreContract || outlineContract || '').trim(),
    protagonist: String(bookMeta.protagonist || '').trim(),
    goldenFinger: String(bookMeta.goldenFinger || '').trim(),
    coverUrl: cover ? `/api/studio/projects/${projectId}/cover?v=${encodeURIComponent(cover.name)}` : null,
    foreshadow,
    updatedAt: project.updatedAt || null,
  };
}

async function readBookPipeline(projectId, resolved) {
  const { projectDir, project } = resolved;
  const statIf = async (rel) => {
    const full = assertInside(projectDir, path.join(projectDir, rel));
    if (!(await fileExists(full))) return null;
    try {
      const s = await fs.stat(full);
      return { path: full, size: s.size, mtime: s.mtime.toISOString() };
    } catch { return null; }
  };
  const countMdInDir = async (rel) => {
    const full = assertInside(projectDir, path.join(projectDir, rel));
    if (!(await fileExists(full))) return 0;
    try {
      const entries = await fs.readdir(full, { withFileTypes: true });
      return entries.filter((e) => e.isFile() && /\.md$/i.test(e.name) && !e.name.startsWith('.')).length;
    } catch { return 0; }
  };

  const bookStat = await statIf('book.json');
  const bookMeta = bookStat ? await readJson(bookStat.path).catch(() => ({})) : {};
  const peopleStat = await statIf('00-人物档案.md');
  const styleBase = await statIf('03-文风基准.md');
  const styleRedline = await statIf('03-文风与红线.md');
  const styleStat = styleBase || styleRedline;
  const styleName = styleBase ? '03-文风基准.md' : '03-文风与红线.md';
  const hrStat = await statIf('06-硬数字与规则表.json');
  const hrData = hrStat ? await readJson(hrStat.path).catch(() => ({})) : {};
  const hrCount = Array.isArray(hrData.canonicalTerms) ? hrData.canonicalTerms.length : 0;
  const wikiFiles = await listWikiFiles(projectDir);

  const settingsCoreOk = [bookStat, peopleStat, styleStat].filter((s) => s && s.size > 20).length;
  const settingsStatus = settingsCoreOk === 3 ? 'done' : (settingsCoreOk > 0 || wikiFiles.length > 0 ? 'partial' : 'missing');
  const settingsPct = Math.min(100, Math.round(((settingsCoreOk + (hrCount > 0 ? 1 : 0) + (wikiFiles.length > 0 ? 1 : 0)) / 5) * 100));

  const outlineStat = await statIf('01-大纲.md');
  let hasContract = false;
  if (outlineStat) {
    try {
      const md = await fs.readFile(outlineStat.path, 'utf8');
      hasContract = /##\s*核心契约/.test(md);
    } catch {}
  }
  const planStat = await statIf('02-写作计划.json');
  const plan = planStat ? await readJson(planStat.path).catch(() => ({ chapters: [] })) : { chapters: [] };
  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];
  const targetChapters = Math.max(
    Number(bookMeta.targetChapters || project.totalChapters || chapters.length || 0),
    chapters.length,
  );
  const writtenChapters = project.chapters.filter((c) => c.exists).length;
  const finalizedChapters = chapters.filter((c) => c.status === 'finalized' || c.status === 'completed').length;
  const lockedChapters = chapters.filter((c) => Boolean(c.locked)).length;
  const latestNum = chapters.reduce((m, c) => Math.max(m, Number(c.number ?? c.chapterNumber) || 0), 1);

  const fsStat = await statIf('04-伏笔账本.json');
  const fsData = fsStat ? await readJson(fsStat.path).catch(() => null) : null;
  const fsStats = fsData ? checkForeshadowLedger(fsData, latestNum).stats : null;

  const stateStat = await statIf('05-角色状态时间线.json');
  const stateData = stateStat ? await readJson(stateStat.path).catch(() => null) : null;
  const stateCount = Array.isArray(stateData?.snapshots)
    ? stateData.snapshots.length
    : (stateData && typeof stateData === 'object' ? Object.keys(stateData.chapters || stateData.states || {}).length : 0);
  const summaryDocs = await countMdInDir('summaries');

  const archCoreOk = (outlineStat && outlineStat.size > 40 ? 1 : 0) + (fsStat ? 1 : 0) + (stateStat ? 1 : 0);
  const archStatus = archCoreOk === 3 ? 'done' : (archCoreOk > 0 || summaryDocs > 0 ? 'partial' : 'missing');
  const archPct = Math.min(100, Math.round(((archCoreOk + (summaryDocs > 0 ? 1 : 0)) / 4) * 100));
  const archHint = fsStats?.overdue
    ? `有 ${fsStats.overdue} 条逾期伏笔待回收`
    : (!outlineStat ? '待补充故事大纲' : (fsStats ? `伏笔已收 ${fsStats.resolved}/${fsStats.total}` : '建议建立伏笔账本'));

  const plannedCount = chapters.length;
  const namedCount = chapters.filter((c) => String(c.title || '').trim().length > 0).length;
  const bpCount = await countMdInDir('blueprints');
  const bpPct = targetChapters > 0 ? Math.min(100, Math.round((plannedCount / targetChapters) * 100)) : 0;
  const bpStatus = plannedCount === 0 ? 'missing' : (targetChapters > 0 && plannedCount >= targetChapters ? 'done' : 'partial');
  const bpHint = bpCount > 0
    ? `含 ${bpCount} 份章节蓝图`
    : (plannedCount > 0 && plannedCount < targetChapters ? `滚动弧规划，已排 ${plannedCount}/${targetChapters} 章` : (plannedCount > 0 ? '章节计划已全覆盖' : '待编写写作计划'));

  const summaryStat = await statIf('99-章节摘要.md');
  const openReviewMap = await countAllOpenReviews(projectDir);
  const openReviewTotal = Object.values(openReviewMap).reduce((s, n) => s + n, 0);
  const writePct = targetChapters > 0 ? Math.min(100, Math.round((finalizedChapters / targetChapters) * 100)) : 0;
  const writeStatus = writtenChapters === 0 ? 'missing' : (targetChapters > 0 && finalizedChapters >= targetChapters && openReviewTotal === 0 ? 'done' : 'partial');
  const writeHint = openReviewTotal > 0
    ? `还有 ${openReviewTotal} 条待修批注`
    : (finalizedChapters < writtenChapters ? `${writtenChapters - finalizedChapters} 章待定稿` : (writtenChapters > 0 ? (lockedChapters > 0 ? `已锁定 ${lockedChapters} 章` : '全部已定稿') : '尚未动笔'));

  return {
    projectId,
    stages: [
      {
        id: 'settings',
        label: '设定',
        status: settingsStatus,
        pct: settingsPct,
        metric: `${settingsCoreOk}/3 核心`,
        hint: settingsStatus === 'done' ? `规则 ${hrCount} 条 · 设定集 ${wikiFiles.length} 页` : '待补齐书级元数据/人物/文风',
        items: [
          { key: 'book', label: 'book.json 元数据', status: bookStat ? 'done' : 'missing', detail: bookStat ? `${bookMeta.genre || '已配置'}` : '未创建', target: null },
          { key: 'people', label: '00-人物档案.md', status: peopleStat && peopleStat.size > 20 ? 'done' : 'missing', detail: peopleStat ? `${Math.round(peopleStat.size / 1024 * 10) / 10} KB` : '未创建', target: { kind: 'docs', sub: 'people' } },
          { key: 'style', label: styleName, status: styleStat && styleStat.size > 20 ? 'done' : 'missing', detail: styleStat ? `${Math.round(styleStat.size / 1024 * 10) / 10} KB` : '未创建', target: { kind: 'docs', sub: 'style' } },
          { key: 'rules', label: '06-硬数字与规则表', status: hrCount > 0 ? 'done' : (hrStat ? 'partial' : 'missing'), detail: `${hrCount} 条规范词`, target: { kind: 'ledger', tab: 'rules' } },
          { key: 'wiki', label: 'wiki/ 编译式设定集', status: wikiFiles.length > 0 ? 'done' : 'missing', detail: `${wikiFiles.length} 页`, target: { kind: 'ledger', tab: 'wiki' } },
        ],
      },
      {
        id: 'architecture',
        label: '架构',
        status: archStatus,
        pct: archPct,
        metric: `${archCoreOk}/3 账本`,
        hint: archHint,
        items: [
          { key: 'outline', label: '01-大纲.md', status: outlineStat && outlineStat.size > 40 ? 'done' : 'missing', detail: outlineStat ? (hasContract ? '含核心契约' : `${Math.round(outlineStat.size / 1024 * 10) / 10} KB`) : '未创建', target: { kind: 'docs', sub: 'outline' } },
          { key: 'foreshadow', label: '04-伏笔账本.json', status: fsStats ? (fsStats.overdue > 0 ? 'partial' : 'done') : 'missing', detail: fsStats ? `已收 ${fsStats.resolved}/${fsStats.total}${fsStats.overdue ? ` · 逾期 ${fsStats.overdue}` : ''}` : '未创建', target: { kind: 'ledger', tab: 'foreshadow' } },
          { key: 'states', label: '05-角色状态时间线', status: stateStat ? 'done' : 'missing', detail: stateStat ? (stateCount > 0 ? `${stateCount} 条快照` : '已建立') : '未创建', target: null },
          { key: 'summaries', label: 'summaries/ 卷弧摘要', status: summaryDocs > 0 ? 'done' : 'missing', detail: `${summaryDocs} 份摘要`, target: { kind: 'docs', sub: 'summaries' } },
        ],
      },
      {
        id: 'blueprint',
        label: '蓝图',
        status: bpStatus,
        pct: bpPct,
        metric: `${plannedCount}/${targetChapters || 0}`,
        hint: bpHint,
        items: [
          { key: 'plan', label: '02-写作计划.json', status: bpStatus, detail: `已排 ${plannedCount} 章（具名 ${namedCount} 章）`, target: { kind: 'progress' } },
          { key: 'blueprints', label: 'blueprints/ 单章蓝图', status: bpCount > 0 ? 'done' : 'optional', detail: bpCount > 0 ? `${bpCount} 份` : '可选（当前走滚动弧规划）', target: null },
        ],
      },
      {
        id: 'writing',
        label: '正文',
        status: writeStatus,
        pct: writePct,
        metric: `${finalizedChapters}/${targetChapters || 0}`,
        hint: writeHint,
        items: [
          { key: 'chapters', label: '章节正文进度', status: writeStatus, detail: `已写 ${writtenChapters} · 定稿 ${finalizedChapters} · 锁定 ${lockedChapters}`, target: { kind: 'progress' } },
          { key: 'summary99', label: '99-章节摘要.md', status: summaryStat && summaryStat.size > 40 ? 'done' : 'missing', detail: summaryStat ? `${Math.round(summaryStat.size / 1024 * 10) / 10} KB` : '未创建', target: { kind: 'docs', sub: 'summaries' } },
          { key: 'reviews', label: 'reviews/ 待修批注', status: openReviewTotal === 0 ? 'done' : 'partial', detail: openReviewTotal === 0 ? '无未处理批注' : `${openReviewTotal} 条待修`, target: { kind: 'collab', tab: 'inbox' } },
          { key: 'report', label: '全书审读报告', status: writtenChapters > 0 ? 'done' : 'missing', detail: writtenChapters > 0 ? '可查看节奏/在场/重复' : '尚无正文', target: { kind: 'report' } },
        ],
      },
    ],
  };
}

const AVATAR_EXTS = [
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
];

async function findCharacterAvatar(projectDir, name) {
  const safeName = String(name || '').trim();
  if (!safeName || /[\\/\0]|\.\./.test(safeName)) return null;
  const dir = path.join(projectDir, 'avatars');
  if (!(await fileExists(dir))) return null;
  for (const [ext, mime] of AVATAR_EXTS) {
    const full = assertInside(dir, path.join(dir, `${safeName}${ext}`));
    if (await fileExists(full)) return { file: `${safeName}${ext}`, path: full, mime };
  }
  return null;
}

function pickFieldLine(md, keys) {
  const re = new RegExp(`^-\\s*(?:\\*\\*)?(?:${keys.join('|')})(?:\\*\\*)?[：:]\\s*(.+)$`, 'm');
  const m = md.match(re);
  return m ? m[1].replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1').replace(/\*\*/g, '').trim() : '';
}

function parsePeopleFallback(md) {
  const list = [];
  const parts = String(md || '').split(/\n###\s+/);
  for (let i = 1; i < parts.length; i += 1) {
    const block = parts[i];
    const lines = block.split('\n');
    const name = (lines[0] || '').trim();
    if (!name) continue;
    const body = lines.slice(1).join('\n').trim();
    list.push({
      name,
      status: 'active',
      firstChapterHint: null,
      role: pickFieldLine(body, ['身份', '定位', '形态']) || body.split('\n')[0]?.replace(/^-\s*/, '').slice(0, 60) || '',
      personality: pickFieldLine(body, ['性格核心', '性格']),
      signature: pickFieldLine(body, ['标志道具', '标志', '佩剑']),
      markdown: `# ${name}\n\n${body}`,
      source: '00-人物档案.md',
    });
  }
  return list;
}

async function readCharactersGallery(projectId, resolved) {
  const { projectDir } = resolved;
  const planPath = path.join(projectDir, '02-写作计划.json');
  const plan = (await fileExists(planPath)) ? await readJson(planPath).catch(() => ({ chapters: [] })) : { chapters: [] };
  const statsMap = new Map();
  for (const ch of plan.chapters ?? []) {
    const num = Number(ch.number ?? ch.chapterNumber);
    for (const rawName of ch.characters ?? []) {
      const name = String(rawName || '').trim();
      if (!name) continue;
      const cur = statsMap.get(name) || { appearances: 0, firstChapter: null, lastChapter: null };
      cur.appearances += 1;
      if (Number.isFinite(num)) {
        cur.firstChapter = cur.firstChapter === null ? num : Math.min(cur.firstChapter, num);
        cur.lastChapter = cur.lastChapter === null ? num : Math.max(cur.lastChapter, num);
      }
      statsMap.set(name, cur);
    }
  }

  let rawChars = [];
  const wikiCharDir = path.join(projectDir, 'wiki', 'characters');
  if (await fileExists(wikiCharDir)) {
    const entries = await fs.readdir(wikiCharDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/\.md$/i.test(entry.name) || entry.name.startsWith('.')) continue;
      const name = entry.name.replace(/\.md$/i, '');
      const full = assertInside(wikiCharDir, path.join(wikiCharDir, entry.name));
      const md = await fs.readFile(full, 'utf8');
      const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const fmText = fm ? fm[1] : '';
      const chMatch = fmText.match(/chapter:\s*(\d+)/);
      const stMatch = fmText.match(/status:\s*([a-zA-Z_-]+)/);
      const body = fm ? md.slice(fm[0].length).trim() : md.trim();
      rawChars.push({
        name,
        status: stMatch ? stMatch[1] : 'active',
        firstChapterHint: chMatch ? Number(chMatch[1]) : null,
        role: pickFieldLine(body, ['身份', '定位', '形态', '修为(?:（[^）]*）)?', '称号', '职业', '现状(?:（[^）]*）)?']) || body.split('\n').find((l) => l.startsWith('- '))?.replace(/^-\s*/, '').slice(0, 50) || '',
        personality: pickFieldLine(body, ['性格核心', '性格']),
        signature: pickFieldLine(body, ['标志道具', '标志', '随身道具', '佩剑', '兵器']),
        markdown: body,
        source: `wiki/characters/${entry.name}`,
      });
    }
  }

  if (!rawChars.length) {
    const peoplePath = path.join(projectDir, '00-人物档案.md');
    if (await fileExists(peoplePath)) {
      rawChars = parsePeopleFallback(await fs.readFile(peoplePath, 'utf8'));
    }
  }

  const characters = [];
  for (const c of rawChars) {
    const st = statsMap.get(c.name) || { appearances: 0, firstChapter: c.firstChapterHint, lastChapter: null };
    const av = await findCharacterAvatar(projectDir, c.name);
    let avatarVer = '';
    if (av) {
      try { avatarVer = String(Math.round((await fs.stat(av.path)).mtimeMs)); } catch {}
    }
    characters.push({
      name: c.name,
      status: c.status,
      appearances: st.appearances,
      firstChapter: st.firstChapter ?? c.firstChapterHint ?? null,
      lastChapter: st.lastChapter ?? null,
      tier: st.appearances >= 20 ? 'core' : (st.appearances >= 10 ? 'major' : 'support'),
      role: c.role || '',
      personality: c.personality || '',
      signature: c.signature || '',
      avatarUrl: av ? `/api/studio/projects/${projectId}/avatars/${encodeURIComponent(c.name)}?v=${avatarVer}` : null,
      source: c.source,
      markdown: c.markdown,
    });
  }

  characters.sort((a, b) => (b.appearances - a.appearances) || ((a.firstChapter || 9999) - (b.firstChapter || 9999)) || a.name.localeCompare(b.name));
  const withAvatar = characters.filter((c) => Boolean(c.avatarUrl)).length;
  const coreCount = characters.filter((c) => c.tier === 'core').length;
  return {
    projectId,
    source: rawChars[0]?.source?.startsWith('wiki/') ? 'wiki' : 'people-md',
    total: characters.length,
    withAvatar,
    coreCount,
    characters,
  };
}

async function readBookmarks(projectDir) {
  const filePath = assertInside(projectDir, path.join(projectDir, 'bookmarks.json'));
  if (!(await fileExists(filePath))) return { schemaVersion: 1, bookmarks: [] };
  const data = await readJson(filePath);
  return {
    schemaVersion: 1,
    bookmarks: Array.isArray(data?.bookmarks) ? data.bookmarks : [],
  };
}

async function listWikiFiles(projectDir) {
  const wikiDir = path.join(projectDir, 'wiki');
  if (!(await fileExists(wikiDir))) return [];
  const results = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        const stat = await fs.stat(full);
        results.push({
          path: path.relative(projectDir, full).replace(/\\/g, '/'),
          name: entry.name.replace(/\.md$/i, ''),
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }
  }
  await walk(wikiDir);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

async function getReviewPath(projectDir, chapterNumber) {
  return assertInside(projectDir, path.join(projectDir, 'reviews', `ch${padChapter(chapterNumber)}.json`));
}

async function readChapterReviews(projectDir, chapterNumber) {
  const filePath = await getReviewPath(projectDir, chapterNumber);
  if (!(await fileExists(filePath))) return { chapterNumber, items: [] };
  return readJson(filePath);
}

async function countAllOpenReviews(projectDir) {
  const dir = path.join(projectDir, 'reviews');
  if (!(await fileExists(dir))) return {};
  const counts = {};
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !/^ch\d+\.json$/i.test(entry.name)) continue;
    try {
      const data = await readJson(path.join(dir, entry.name));
      const num = Number(data.chapterNumber ?? entry.name.replace(/\D/g, ''));
      const openCount = (data.items ?? []).filter((item) => item.status !== 'resolved').length;
      if (num > 0 && openCount > 0) counts[num] = openCount;
    } catch {
      // 忽略损坏文件
    }
  }
  return counts;
}

async function readInbox(projectDir) {
  const inboxPath = path.join(projectDir, 'inbox.json');
  if (!(await fileExists(inboxPath))) return { schemaVersion: 1, tasks: [] };
  const data = await readJson(inboxPath);
  return { schemaVersion: 1, tasks: Array.isArray(data.tasks) ? data.tasks : [] };
}

async function readDialogues(projectDir) {
  const filePath = path.join(projectDir, 'dialogues.json');
  if (!(await fileExists(filePath))) return { schemaVersion: 1, threads: [] };
  const data = await readJson(filePath);
  return { schemaVersion: 1, threads: Array.isArray(data.threads) ? data.threads : [] };
}

function summarizeDialogues(data) {
  const threads = Array.isArray(data?.threads) ? data.threads : [];
  let unreadCount = 0;
  let openThreads = 0;
  for (const th of threads) {
    if (th.status !== 'resolved') openThreads += 1;
    for (const msg of th.messages ?? []) {
      if (msg.role === 'user' && msg.status === 'unread') unreadCount += 1;
    }
  }
  return { unreadCount, openThreads };
}

async function resolveProjectDir(catalog, projectId) {
  const project = catalog.getProject(projectId);
  if (!project) return null;
  const candidate = path.resolve(catalog.workspace, project.relativePath || project.folderName || project.title || '');
  if (await fileExists(candidate)) {
    return { project, projectDir: assertInside(catalog.workspace, candidate) };
  }
  const { idFor } = await import('./paths.mjs');
  if (idFor('.') === projectId) {
    return { project, projectDir: path.resolve(catalog.workspace) };
  }
  const entries = await fs.readdir(catalog.workspace, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const rel = path.relative(catalog.workspace, path.join(catalog.workspace, entry.name));
    if (idFor(rel) === projectId) {
      return { project, projectDir: assertInside(catalog.workspace, path.join(catalog.workspace, entry.name)) };
    }
  }
  return null;
}

async function findPlanEntry(projectDir, chapterNumber) {
  const planPath = path.join(projectDir, '02-写作计划.json');
  if (!(await fileExists(planPath))) return null;
  const plan = await readJson(planPath);
  const entry = (plan.chapters ?? []).find(
    (c) => Number(c.number ?? c.chapterNumber) === Number(chapterNumber),
  );
  return entry ? { plan, entry } : null;
}

async function readChapterText(projectDir, chapterNumber) {
  const found = await findPlanEntry(projectDir, chapterNumber);
  if (found?.entry?.filePath) {
    const chPath = assertInside(projectDir, await resolveChapterPath(projectDir, found.entry));
    if (await fileExists(chPath)) {
      return { text: await fs.readFile(chPath, 'utf8'), entry: found.entry, filePath: chPath };
    }
  }
  return null;
}

async function readStoryGraph(projectId, resolved, options = {}) {
  const { projectDir } = resolved;
  const planPath = path.join(projectDir, '02-写作计划.json');
  const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];

  let latestChapter = 1;
  for (const ch of chapters) {
    const n = Number(ch?.number ?? ch?.chapterNumber) || 0;
    const isWritten = ch?.status === 'finalized' || ch?.status === 'completed' || Boolean(ch?.content_hash);
    if (isWritten && n > latestChapter) latestChapter = n;
  }

  const relPath = path.join(projectDir, '07-人物关系账本.json');
  const evtPath = path.join(projectDir, '08-事件与案件账本.json');
  const fsPath = path.join(projectDir, '04-伏笔账本.json');
  const tlPath = path.join(projectDir, '05-角色状态时间线.json');

  const hasRelationsLedger = await fileExists(relPath);
  const hasEventsLedger = await fileExists(evtPath);
  const hasForeshadow = await fileExists(fsPath);
  const hasWiki = await fileExists(path.join(projectDir, 'wiki'));

  const relLedger = hasRelationsLedger ? await readJson(relPath).catch(() => null) : null;
  const evtLedger = hasEventsLedger ? await readJson(evtPath).catch(() => null) : null;
  const fsLedger = hasForeshadow ? await readJson(fsPath).catch(() => null) : null;
  const timeline = (await fileExists(tlPath)) ? await readJson(tlPath).catch(() => null) : null;

  // 扩展 latestChapter 以兼容仅有事件或时间线的书
  if (Array.isArray(timeline?.events)) {
    for (const ev of timeline.events) {
      const ch = Number(ev?.chapter) || 0;
      if (ch > latestChapter) latestChapter = ch;
    }
  }
  if (Array.isArray(evtLedger?.events)) {
    for (const ev of evtLedger.events) {
      const end = Number(ev?.endChapter ?? ev?.startChapter) || 0;
      if (ev?.status !== 'planned' && end > latestChapter) latestChapter = end;
    }
  }

  const maxChapter = options.maxChapter !== null && Number.isFinite(Number(options.maxChapter))
    ? Math.max(1, Number(options.maxChapter))
    : latestChapter;
  const includeSecrets = Boolean(options.includeSecrets);
  const layerSet = options.layers instanceof Set && options.layers.size > 0
    ? options.layers
    : new Set(['character', 'faction', 'event', 'foreshadow', 'item', 'location']);

  const fallbackMode = !hasRelationsLedger && !hasEventsLedger;
  const includeCooccur = options.includeCooccur !== undefined ? Boolean(options.includeCooccur) : fallbackMode;
  const includeWikiLinks = options.includeWikiLinks !== undefined ? Boolean(options.includeWikiLinks) : true;

  const nodesMap = new Map();
  const edgesMap = new Map();
  const entityNameToId = new Map();

  const addNode = (node) => {
    if (!node || !node.id || nodesMap.has(node.id)) return;
    nodesMap.set(node.id, node);
    if (node.label) entityNameToId.set(node.label, node.id);
  };
  const addEdge = (edge) => {
    if (!edge || !edge.id || !edge.source || !edge.target || edge.source === edge.target) return;
    if (!nodesMap.has(edge.source) || !nodesMap.has(edge.target)) return;
    if (edgesMap.has(edge.id)) return;
    edgesMap.set(edge.id, edge);
  };

  // 1. 人物节点（复用画廊与头像，附带 <= maxChapter 硬事实切片）
  const gallery = await readCharactersGallery(projectId, resolved);
  const tlSnapshots = timeline ? sliceCharacterTimelineBefore(timeline, maxChapter + 1, []) : {};
  const visibleCharNames = new Set();
  if (layerSet.has('character')) {
    for (const c of gallery.characters || []) {
      const firstCh = c.firstChapter !== null ? Number(c.firstChapter) : 0;
      if (!includeSecrets && firstCh > 0 && firstCh > maxChapter) continue;
      visibleCharNames.add(c.name);
      const snap = tlSnapshots[c.name] || null;
      addNode({
        id: `char:${c.name}`,
        label: c.name,
        type: 'character',
        avatarUrl: c.avatarUrl || null,
        status: snap?.status || c.status || 'active',
        tier: c.tier || 'support',
        appearances: c.appearances || 0,
        firstChapter: c.firstChapter,
        lastChapter: c.lastChapter,
        meta: {
          role: c.role || '',
          personality: c.personality || '',
          signature: c.signature || '',
          source: c.source || '',
          hardFacts: snap,
        },
      });
    }
  }

  // 2. Wiki 势力 / 遗物 / 地点节点
  const wikiEntityDirs = [
    ['factions', 'faction'],
    ['items', 'item'],
    ['locations', 'location'],
  ];
  for (const [sub, type] of wikiEntityDirs) {
    if (!layerSet.has(type)) continue;
    const dir = path.join(projectDir, 'wiki', sub);
    if (!(await fileExists(dir))) continue;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/\.md$/i.test(entry.name) || entry.name.startsWith('.')) continue;
      const name = entry.name.replace(/\.md$/i, '');
      const full = assertInside(dir, path.join(dir, entry.name));
      const raw = await fs.readFile(full, 'utf8');
      const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const chMatch = fm?.[1]?.match(/(?:chapter|introduced_at)\s*:\s*(\d+)/i);
      const firstCh = chMatch ? Number(chMatch[1]) : null;
      if (!includeSecrets && firstCh !== null && firstCh > maxChapter) continue;
      const body = (fm ? raw.slice(fm[0].length) : raw).trim();
      const summaryLine = body.split('\n').find((l) => l.startsWith('- ') || (l.trim() && !l.startsWith('#'))) || '';
      addNode({
        id: `${type}:${name}`,
        label: name,
        type,
        status: 'active',
        firstChapter: firstCh,
        meta: {
          source: `wiki/${sub}/${entry.name}`,
          summary: summaryLine.replace(/^-\s*/, '').slice(0, 140),
        },
      });
    }
  }

  // 3. 08-事件与案件账本节点（含复合分组父子与因果边）
  const slicedEvents = evtLedger
    ? sliceEventsAt(evtLedger, maxChapter, { exclusive: false, includeSecrets })
    : [];
  if (layerSet.has('event')) {
    for (const ev of slicedEvents) {
      // 确保事件引用的势力和地点即使未单独建 Wiki 页也能在对应关系里展示
      if (layerSet.has('faction') && Array.isArray(ev.factions)) {
        for (const fName of ev.factions) {
          if (fName) addNode({ id: `faction:${fName}`, label: fName, type: 'faction', status: 'active', meta: { virtual: true } });
        }
      }
      addNode({
        id: `evt:${ev.id}`,
        label: ev.title,
        type: 'event',
        kind: ev.kind || 'incident',
        parent: ev.parentEventId ? `evt:${ev.parentEventId}` : undefined,
        status: ev.status || 'active',
        visibility: ev.visibility || 'public',
        startChapter: ev.startChapter,
        endChapter: ev.endChapter,
        meta: {
          eventId: ev.id,
          volume: ev.volume ?? null,
          summary: ev.summary || '',
          participants: Array.isArray(ev.participants) ? ev.participants : [],
          factions: Array.isArray(ev.factions) ? ev.factions : [],
          locations: Array.isArray(ev.locations) ? ev.locations : [],
          items: Array.isArray(ev.items) ? ev.items : [],
          foreshadowIds: Array.isArray(ev.foreshadowIds) ? ev.foreshadowIds : [],
        },
      });
    }
  }

  // 4. 04-伏笔账本节点（过滤未来未暴露 revealPlan 台阶 + 默认防剧透脱敏标题）
  const SPOILER_RE = /(?:L[1-4]\s*|深水炸弹|终局|真凶|翻面|预扣收据|最终连带抵押物|A\+B\s*双核|窃位守账者)/i;
  const fsItems = Array.isArray(fsLedger?.items) ? fsLedger.items : [];
  if (layerSet.has('foreshadow')) {
    for (const item of fsItems) {
      const planted = Number(item?.plantedChapter);
      if (!includeSecrets && Number.isFinite(planted) && planted > maxChapter) continue;
      const rawReveal = Array.isArray(item.revealPlan) ? item.revealPlan : [];
      const revealPlan = rawReveal
        .filter((r) => includeSecrets || Number(r?.chapter) <= maxChapter)
        .map((r) => ({ ...r, done: Boolean(r.done && Number(r.chapter) <= maxChapter) }));
      const resolvedAt = Number(item.actualResolveChapter ?? item.resolvedChapter);
      const effectiveStatus = (item.status === 'resolved' && Number.isFinite(resolvedAt) && resolvedAt > maxChapter)
        ? 'open'
        : (item.status || 'open');
      const rawTitle = String(item.title || item.id);
      const hasFutureReveal = rawReveal.some((r) => Number(r?.chapter) > maxChapter && !r.done);
      const needsMask = !includeSecrets && effectiveStatus !== 'resolved' && (hasFutureReveal || SPOILER_RE.test(rawTitle)) && SPOILER_RE.test(rawTitle);
      const safeLabel = needsMask
        ? `伏笔 ${item.id}（第${Number.isFinite(planted) ? planted : '?'}章·未揭晓）`
        : rawTitle;
      addNode({
        id: `fs:${item.id}`,
        label: safeLabel,
        type: 'foreshadow',
        status: effectiveStatus,
        plantedChapter: Number.isFinite(planted) ? planted : null,
        expectedResolveChapter: Number.isFinite(Number(item.expectedResolveChapter)) ? Number(item.expectedResolveChapter) : null,
        meta: {
          foreshadowId: item.id,
          spoilerMasked: needsMask,
          notes: needsMask ? '' : (item.notes || ''),
          revealPlan,
          lastMentionedChapter: item.lastMentionedChapter ?? null,
        },
      });
    }
  }

  // 5. 07-人物关系账本边（时序切片 + 演变历史）
  const slicedRelations = relLedger
    ? sliceRelationsAt(relLedger, maxChapter, { exclusive: false, includeSecrets })
    : [];
  const resolveEntityId = (name, typeHint = 'character') => {
    const typed = `${typeHint}:${name}`;
    if (nodesMap.has(typed)) return typed;
    if (entityNameToId.has(name)) return entityNameToId.get(name);
    return null;
  };
  const explicitPairs = new Set();
  for (const rel of slicedRelations) {
    let sourceId = resolveEntityId(rel.from, rel.fromType);
    let targetId = resolveEntityId(rel.to, rel.toType);
    // 允许势力/人物关系中未单独建 wiki 的虚拟势力节点自动补齐
    if (!targetId && rel.toType === 'faction' && layerSet.has('faction')) {
      targetId = `faction:${rel.to}`;
      addNode({ id: targetId, label: rel.to, type: 'faction', status: 'active', meta: { virtual: true } });
    }
    if (!sourceId && rel.fromType === 'faction' && layerSet.has('faction')) {
      sourceId = `faction:${rel.from}`;
      addNode({ id: sourceId, label: rel.from, type: 'faction', status: 'active', meta: { virtual: true } });
    }
    if (!sourceId || !targetId) continue;

    // 记一对已显式标注的实体，避免共现边重复刷屏
    const pairKey = [sourceId, targetId].sort().join('||');
    explicitPairs.add(pairKey);

    addEdge({
      id: `rel:${rel.id}`,
      source: sourceId,
      target: targetId,
      kind: 'relation',
      relationType: rel.current?.relationType || 'ally',
      label: rel.current?.label || '',
      attitude: rel.current?.attitude || 'neutral',
      strength: Math.max(1, Math.min(5, Number(rel.current?.strength) || 2)),
      directed: Boolean(rel.directed),
      visibility: rel.current?.visibility || 'public',
      status: rel.current?.status || 'active',
      sinceChapter: rel.sinceChapter,
      asOfChapter: rel.asOfChapter,
      summary: rel.summary || '',
      history: rel.history,
    });
  }

  // 6. 事件参演边、伏笔关联边与因果边
  if (layerSet.has('event')) {
    for (const ev of slicedEvents) {
      const evId = `evt:${ev.id}`;
      if (!nodesMap.has(evId)) continue;
      for (const p of Array.isArray(ev.participants) ? ev.participants : []) {
        const pName = typeof p === 'string' ? p : p?.name;
        const pRole = typeof p === 'object' ? (p?.role || '') : '';
        const charId = resolveEntityId(pName, 'character');
        if (charId) {
          addEdge({
            id: `part:${ev.id}:${pName}`,
            source: charId,
            target: evId,
            kind: 'participation',
            label: pRole,
            strength: 2,
            directed: false,
            status: 'active',
          });
        }
      }
      for (const fsid of Array.isArray(ev.foreshadowIds) ? ev.foreshadowIds : []) {
        const fsId = `fs:${fsid}`;
        if (nodesMap.has(fsId)) {
          addEdge({
            id: `evfs:${ev.id}:${fsid}`,
            source: evId,
            target: fsId,
            kind: 'foreshadow_link',
            label: '关联伏笔',
            strength: 1,
            directed: true,
            status: 'active',
          });
        }
      }
      for (const itemName of Array.isArray(ev.items) ? ev.items : []) {
        const itemId = resolveEntityId(itemName, 'item');
        if (itemId) {
          addEdge({
            id: `evit:${ev.id}:${itemName}`,
            source: evId,
            target: itemId,
            kind: 'item_link',
            label: '关键证物',
            strength: 1,
            directed: false,
            status: 'active',
          });
        }
      }
      for (const lnk of Array.isArray(ev.causalLinks) ? ev.causalLinks : []) {
        const tId = `evt:${lnk.targetId}`;
        if (nodesMap.has(tId)) {
          addEdge({
            id: `cause:${ev.id}:${lnk.targetId}:${lnk.type || 'leads_to'}`,
            source: evId,
            target: tId,
            kind: 'causal',
            causalType: lnk.type || 'leads_to',
            label: lnk.note || lnk.type || 'leads_to',
            strength: 3,
            directed: true,
            status: 'active',
          });
        }
      }
    }
  }

  // 7. 可选：Wiki [[双链]] 关联边（仅补充未在 07 显式标注的关联）
  if (includeWikiLinks && hasWiki) {
    const wikiFiles = await listWikiFiles(projectDir);
    for (const wf of wikiFiles) {
      if (wf.path === 'wiki/index.md' || wf.path === 'wiki/log.md') continue;
      const srcType = wf.path.startsWith('wiki/characters/')
        ? 'character'
        : wf.path.startsWith('wiki/factions/')
          ? 'faction'
          : wf.path.startsWith('wiki/items/')
            ? 'item'
            : wf.path.startsWith('wiki/locations/')
              ? 'location'
              : null;
      if (!srcType || !layerSet.has(srcType)) continue;
      const srcId = `${srcType}:${wf.name}`;
      if (!nodesMap.has(srcId)) continue;
      const text = await fs.readFile(path.join(projectDir, wf.path), 'utf8').catch(() => '');
      const clean = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
      for (const m of clean.matchAll(/\[\[([^\]]+)\]\]/g)) {
        const targetName = m[1].split('|')[0].split('#')[0].trim().replace(/\.md$/i, '');
        const tgtId = entityNameToId.get(path.basename(targetName));
        if (!tgtId || tgtId === srcId) continue;
        const pairKey = [srcId, tgtId].sort().join('||');
        if (explicitPairs.has(pairKey)) continue;
        addEdge({
          id: `wiki:${pairKey}`,
          source: srcId,
          target: tgtId,
          kind: 'wikilink',
          label: '设定关联',
          strength: 1,
          directed: false,
          status: 'active',
        });
      }
    }
  }

  // 8. 可选：同场共现虚线边（兼容无 07 账本的旧书）
  if (includeCooccur && layerSet.has('character')) {
    const coWeights = new Map();
    for (const ch of chapters) {
      const chNum = Number(ch?.number ?? ch?.chapterNumber) || 0;
      if (chNum <= 0 || chNum > maxChapter) continue;
      const list = [...new Set((Array.isArray(ch.characters) ? ch.characters : []).map((x) => String(x || '').trim()).filter((x) => visibleCharNames.has(x)))];
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = `char:${list[i]}`;
          const b = `char:${list[j]}`;
          const pairKey = [a, b].sort().join('||');
          if (explicitPairs.has(pairKey)) continue;
          coWeights.set(pairKey, (coWeights.get(pairKey) || 0) + 1);
        }
      }
    }
    for (const [pairKey, count] of coWeights.entries()) {
      const [source, target] = pairKey.split('||');
      addEdge({
        id: `co:${pairKey}`,
        source,
        target,
        kind: 'cooccur',
        label: `同场 ${count} 章`,
        strength: Math.min(5, Math.max(1, Math.round(Math.sqrt(count)))),
        weight: count,
        directed: false,
        status: 'active',
      });
    }
  }

  const nodes = [...nodesMap.values()];
  const edges = [...edgesMap.values()];
  return {
    projectId,
    maxChapter,
    latestChapter,
    sources: {
      hasRelationsLedger,
      hasEventsLedger,
      hasForeshadow,
      hasWiki,
      fallbackMode,
    },
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      characterCount: nodes.filter((n) => n.type === 'character').length,
      factionCount: nodes.filter((n) => n.type === 'faction').length,
      eventCount: nodes.filter((n) => n.type === 'event').length,
      foreshadowCount: nodes.filter((n) => n.type === 'foreshadow').length,
      itemCount: nodes.filter((n) => n.type === 'item').length,
    },
    nodes,
    edges,
  };
}

/**
 * 处理 /api/studio/* 增强接口；未命中返回 false，交回原有 server.mjs 逻辑。
 */
export async function handleStudioRoute({ req, res, url, pathname, catalog, sessionToken, readBody, broadcast, json }) {
  if (!pathname.startsWith('/api/studio/')) return false;

  const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (isWrite && req.headers['x-workbench-token'] !== sessionToken) {
    json(403, { error: '写操作需要当前会话授权（X-Workbench-Token）' });
    return true;
  }

  try {
    // 0. 元数据（文风模板列表，供前端新建作品弹窗使用）
    if (pathname === '/api/studio/meta' && req.method === 'GET') {
      json(200, {
        styles: await loadStyleTemplates(),
        workspace: catalog.workspace,
      });
      return true;
    }

    // 0.2 自定义文风模板管理（写入 assets/styles/custom.json，不污染内置模板）
    if (pathname === '/api/studio/styles' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req, 16 * 1024));
      if (body.action === 'delete' && body.id) {
        await deleteCustomStyleTemplate(String(body.id));
        json(200, { styles: await loadStyleTemplates() });
        return true;
      }
      const created = await saveCustomStyleTemplate(body);
      json(201, { created, styles: await loadStyleTemplates() });
      return true;
    }

    // 0.5 新建作品（或一键生成带 2 章样例的演示书）
    if (pathname === '/api/studio/books' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req, 32 * 1024));
      const created = await createBookProject(catalog.workspace, body);
      await broadcast();
      json(201, created);
      return true;
    }

    // 1. 项目审阅总览
    const statusMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/status$/);
    if (statusMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, statusMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const { projectDir } = resolved;
      const planPath = path.join(projectDir, '02-写作计划.json');
      const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
      const reviewCounts = await countAllOpenReviews(projectDir);
      const chapterMeta = {};
      let latestChapter = 1;
      for (const ch of plan.chapters ?? []) {
        const num = Number(ch.number ?? ch.chapterNumber);
        if (!Number.isFinite(num)) continue;
        if (ch.status !== 'pending' || Boolean(ch.content_hash) || Number(ch.wordCount) > 0) {
          latestChapter = Math.max(latestChapter, num);
        }
        chapterMeta[num] = {
          number: num,
          title: ch.title ?? '',
          status: ch.status ?? 'pending',
          locked: Boolean(ch.locked),
          content_hash: ch.content_hash ?? null,
          openReviews: reviewCounts[num] ?? 0,
          qualityDebtCount: Array.isArray(ch.quality_debt) ? ch.quality_debt.length : 0,
        };
      }
      const foreshadowPath = path.join(projectDir, '04-伏笔账本.json');
      const foreshadowSummary = (await fileExists(foreshadowPath))
        ? checkForeshadowLedger(await readJson(foreshadowPath), latestChapter).stats
        : null;
      const inbox = await readInbox(projectDir);
      const pendingTasks = inbox.tasks.filter((t) => t.status !== 'done').length;
      const dialogues = await readDialogues(projectDir);
      const dlgSummary = summarizeDialogues(dialogues);
      const wikiFiles = await listWikiFiles(projectDir);
      json(200, {
        projectId: statusMatch[1],
        projectTitle: resolved.project.title || path.basename(projectDir),
        relativePath: path.relative(catalog.workspace, projectDir).replace(/\\/g, '/'),
        chapterMeta,
        foreshadowSummary,
        pendingTasks,
        unreadDialogues: dlgSummary.unreadCount,
        openDialogueThreads: dlgSummary.openThreads,
        wikiCount: wikiFiles.length,
        hasHardRules: await fileExists(path.join(projectDir, '06-硬数字与规则表.json')),
      });
      return true;
    }

    // 1.5 四阶段看板只读聚合（设定 → 架构 → 蓝图 → 正文）
    const pipeMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/pipeline$/);
    if (pipeMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, pipeMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      json(200, await readBookPipeline(pipeMatch[1], resolved));
      return true;
    }

    // 2. 锁定 / 解锁章节（WriteGuard）
    const lockMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/chapters\/(\d+)\/lock$/);
    if (lockMatch && req.method === 'POST') {
      const resolved = await resolveProjectDir(catalog, lockMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const body = JSON.parse(await readBody(req, 4096));
      const result = await setChapterLock(resolved.projectDir, Number(lockMatch[2]), Boolean(body.locked));
      await broadcast();
      json(200, result);
      return true;
    }

    // 3. 单章正文质量体检
    const proseMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/chapters\/(\d+)\/prose-check$/);
    if (proseMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, proseMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const chapterNumber = Number(proseMatch[2]);
      const loaded = await readChapterText(resolved.projectDir, chapterNumber);
      if (!loaded) { json(404, { error: `未找到第 ${chapterNumber} 章正文` }); return true; }
      const ruleSet = (await fileExists(DEFAULT_ANTI_AI_RULES_PATH))
        ? await readJson(DEFAULT_ANTI_AI_RULES_PATH)
        : { rules: [] };
      const hardRulesPath = path.join(resolved.projectDir, '06-硬数字与规则表.json');
      const hardRules = (await fileExists(hardRulesPath)) ? await readJson(hardRulesPath) : null;
      const maxChars = Number(url.searchParams.get('maxParagraphChars') || 110);
      const report = analyzeProseQuality({
        content: loaded.text,
        rules: ruleSet.rules ?? [],
        hardRules,
        chapterNumber,
        maxParagraphChars: Number.isFinite(maxChars) && maxChars >= 40 ? maxChars : 110,
      });
      json(200, {
        chapterNumber,
        locked: Boolean(loaded.entry.locked),
        content_hash: sha256(loaded.text),
        ...report,
      });
      return true;
    }

    // 3.5 章节版本 Diff（对比本地快照 .snapshots/chXXXX.prev.md）
    const diffMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/chapters\/(\d+)\/diff$/);
    if (diffMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, diffMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const chapterNumber = Number(diffMatch[2]);
      const loaded = await readChapterText(resolved.projectDir, chapterNumber);
      if (!loaded) { json(404, { error: `未找到第 ${chapterNumber} 章正文` }); return true; }
      const snapPath = path.join(resolved.projectDir, 'reviews', '.snapshots', `ch${padChapter(chapterNumber)}.prev.md`);
      if (!(await fileExists(snapPath))) {
        json(200, { hasSnapshot: false, changedLines: 0, rows: [] });
        return true;
      }
      const prev = await fs.readFile(snapPath, 'utf8');
      const snapStat = await fs.stat(snapPath);
      json(200, { hasSnapshot: true, snapshotUpdatedAt: snapStat.mtime.toISOString(), ...buildLineDiff(prev, loaded.text) });
      return true;
    }

    // 4. 章节批注读取与写入
    const reviewMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/chapters\/(\d+)\/reviews$/);
    if (reviewMatch) {
      const resolved = await resolveProjectDir(catalog, reviewMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const chapterNumber = Number(reviewMatch[2]);
      if (req.method === 'GET') {
        json(200, await readChapterReviews(resolved.projectDir, chapterNumber));
        return true;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        const current = await readChapterReviews(resolved.projectDir, chapterNumber);
        const items = Array.isArray(current.items) ? current.items : [];
        if (body.action === 'resolve' && body.id) {
          const target = items.find((item) => item.id === body.id);
          if (!target) { json(404, { error: '未找到该批注' }); return true; }
          target.status = body.resolved === false ? 'open' : 'resolved';
          target.updatedAt = new Date().toISOString();
        } else if (body.action === 'delete' && body.id) {
          const idx = items.findIndex((item) => item.id === body.id);
          if (idx === -1) { json(404, { error: '未找到该批注' }); return true; }
          items.splice(idx, 1);
        } else {
          const note = String(body.note ?? '').trim();
          if (!note) { json(400, { error: '批注内容不能为空' }); return true; }
          items.unshift({
            id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: ['revise', 'logic', 'foreshadow', 'note'].includes(body.type) ? body.type : 'revise',
            excerpt: String(body.excerpt ?? '').trim().slice(0, 120),
            note: note.slice(0, 1000),
            status: 'open',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
        const next = { chapterNumber, items };
        await writeJsonAtomic(await getReviewPath(resolved.projectDir, chapterNumber), next);
        await broadcast();
        json(200, next);
        return true;
      }
    }

    // 4.5 待办收件箱（路线 1：前端下单 → inbox.json → 任意 Agent 执行）
    const inboxMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/inbox$/);
    if (inboxMatch) {
      const resolved = await resolveProjectDir(catalog, inboxMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const inboxPath = path.join(resolved.projectDir, 'inbox.json');
      if (req.method === 'GET') {
        json(200, await readInbox(resolved.projectDir));
        return true;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        const inbox = await readInbox(resolved.projectDir);
        if (body.action === 'toggle' && body.id) {
          const task = inbox.tasks.find((t) => t.id === body.id);
          if (!task) { json(404, { error: '未找到待办任务' }); return true; }
          task.status = task.status === 'done' ? 'pending' : 'done';
          task.updatedAt = new Date().toISOString();
        } else if (body.action === 'delete' && body.id) {
          const idx = inbox.tasks.findIndex((t) => t.id === body.id);
          if (idx === -1) { json(404, { error: '未找到待办任务' }); return true; }
          inbox.tasks.splice(idx, 1);
        } else {
          const prompt = String(body.prompt ?? '').trim();
          if (!prompt) { json(400, { error: '任务内容不能为空' }); return true; }
          inbox.tasks.unshift({
            id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: ['plan', 'write_chapter', 'revise_chapter', 'wiki_lint', 'summarize', 'custom'].includes(body.type)
              ? body.type
              : 'custom',
            chapterNumber: body.chapterNumber ? Number(body.chapterNumber) : null,
            prompt: prompt.slice(0, 1500),
            status: 'pending',
            createdAt: new Date().toISOString(),
          });
        }
        await writeJsonAtomic(inboxPath, inbox);
        await broadcast();
        json(200, inbox);
        return true;
      }
    }

    // 4.6 异步对话信箱（dialogues.json：前端留言 ↔ 终端 AI 读取分析并回写）
    const dlgMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/dialogues$/);
    if (dlgMatch) {
      const resolved = await resolveProjectDir(catalog, dlgMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const dlgPath = path.join(resolved.projectDir, 'dialogues.json');
      if (req.method === 'GET') {
        const data = await readDialogues(resolved.projectDir);
        json(200, { ...data, ...summarizeDialogues(data) });
        return true;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req, 32 * 1024));
        const data = await readDialogues(resolved.projectDir);
        const now = new Date().toISOString();
        const action = body.action || 'new-thread';

        if (action === 'new-thread') {
          const content = String(body.content ?? '').trim();
          if (!content) { json(400, { error: '留言内容不能为空' }); return true; }
          const title = String(body.title ?? '').trim() || content.slice(0, 26);
          const role = body.role === 'agent' ? 'agent' : 'user';
          const thread = {
            id: `th_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: title.slice(0, 80),
            chapterNumber: body.chapterNumber ? Number(body.chapterNumber) : null,
            excerpt: String(body.excerpt ?? '').trim().slice(0, 160),
            status: 'open',
            createdAt: now,
            updatedAt: now,
            messages: [
              {
                id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                role,
                author: String(body.author || (role === 'agent' ? 'Agent' : '作者')).slice(0, 32),
                content: content.slice(0, 4000),
                status: role === 'agent' ? 'replied' : 'unread',
                createdAt: now,
              },
            ],
          };
          data.threads.unshift(thread);
          await writeJsonAtomic(dlgPath, data);
          await broadcast();
          json(201, { ...data, activeThreadId: thread.id, ...summarizeDialogues(data) });
          return true;
        }

        const thread = data.threads.find((t) => t.id === body.threadId);
        if (!thread) { json(404, { error: '未找到该对话话题' }); return true; }

        if (action === 'reply') {
          const content = String(body.content ?? '').trim();
          if (!content) { json(400, { error: '回复内容不能为空' }); return true; }
          const role = body.role === 'agent' ? 'agent' : 'user';
          if (role === 'agent') {
            for (const m of thread.messages ?? []) {
              if (m.role === 'user' && m.status === 'unread') m.status = 'replied';
            }
          }
          thread.messages = Array.isArray(thread.messages) ? thread.messages : [];
          thread.messages.push({
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            role,
            author: String(body.author || (role === 'agent' ? 'Agent' : '作者')).slice(0, 32),
            content: content.slice(0, 4000),
            status: role === 'agent' ? 'replied' : 'unread',
            createdAt: now,
          });
          thread.status = 'open';
          thread.updatedAt = now;
          await writeJsonAtomic(dlgPath, data);
          await broadcast();
          json(200, { ...data, activeThreadId: thread.id, ...summarizeDialogues(data) });
          return true;
        }

        if (action === 'resolve-thread') {
          const nextStatus = thread.status === 'resolved' ? 'open' : 'resolved';
          thread.status = nextStatus;
          if (nextStatus === 'resolved') {
            for (const m of thread.messages ?? []) {
              if (m.status === 'unread') m.status = 'resolved';
            }
          }
          thread.updatedAt = now;
          await writeJsonAtomic(dlgPath, data);
          await broadcast();
          json(200, { ...data, activeThreadId: thread.id, ...summarizeDialogues(data) });
          return true;
        }

        if (action === 'delete-thread') {
          data.threads = data.threads.filter((t) => t.id !== thread.id);
          await writeJsonAtomic(dlgPath, data);
          await broadcast();
          json(200, { ...data, ...summarizeDialogues(data) });
          return true;
        }

        if (action === 'to-inbox') {
          const inboxPath = path.join(resolved.projectDir, 'inbox.json');
          const inbox = await readInbox(resolved.projectDir);
          const lastMsg = [...(thread.messages ?? [])].reverse()[0];
          const taskPrompt = String(body.prompt || `${thread.title}：${lastMsg?.content || ''}`).trim().slice(0, 1500);
          inbox.tasks.unshift({
            id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: thread.chapterNumber ? 'revise_chapter' : 'custom',
            chapterNumber: thread.chapterNumber ?? null,
            prompt: taskPrompt,
            sourceThreadId: thread.id,
            status: 'pending',
            createdAt: now,
          });
          await writeJsonAtomic(inboxPath, inbox);
          await broadcast();
          json(200, { ok: true, inbox, ...summarizeDialogues(data) });
          return true;
        }

        json(400, { error: `不支持的操作：${action}` });
        return true;
      }
    }

    // 5. 伏笔账本读取与可视化维护
    const fsMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/foreshadow$/);
    if (fsMatch) {
      const resolved = await resolveProjectDir(catalog, fsMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const ledgerPath = path.join(resolved.projectDir, '04-伏笔账本.json');
      if (req.method === 'GET') {
        if (!(await fileExists(ledgerPath))) {
          json(200, { exists: false, items: [], findings: [], stats: null });
          return true;
        }
        const ledger = await readJson(ledgerPath);
        const planPath = path.join(resolved.projectDir, '02-写作计划.json');
        const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
        const writtenChapters = (plan.chapters ?? [])
          .filter((c) => c.status !== 'pending' || Boolean(c.content_hash) || Number(c.wordCount) > 0)
          .map((c) => Number(c.number ?? c.chapterNumber) || 1);
        const maxCh = Math.max(1, ...(writtenChapters.length > 0 ? writtenChapters : [1]));
        const requested = Number(url.searchParams.get('chapter') || maxCh);
        const report = checkForeshadowLedger(ledger, requested);
        json(200, { exists: true, items: ledger.items ?? [], ...report });
        return true;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        const ledger = (await fileExists(ledgerPath))
          ? await readJson(ledgerPath)
          : { schemaVersion: 1, dormantThresholdChapters: 5, items: [] };
        const items = Array.isArray(ledger.items) ? ledger.items : [];
        if (body.action === 'resolve' && body.id) {
          const item = items.find((i) => i.id === body.id);
          if (!item) { json(404, { error: '未找到该伏笔' }); return true; }
          item.status = item.status === 'resolved' ? 'open' : 'resolved';
        } else if (body.action === 'delete' && body.id) {
          const idx = items.findIndex((i) => i.id === body.id);
          if (idx === -1) { json(404, { error: '未找到该伏笔' }); return true; }
          items.splice(idx, 1);
        } else {
          const title = String(body.title ?? '').trim();
          if (!title) { json(400, { error: '伏笔标题不能为空' }); return true; }
          const planted = Number(body.plantedChapter || 1);
          items.unshift({
            id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            title: title.slice(0, 120),
            plantedChapter: planted,
            lastMentionedChapter: planted,
            expectedResolveChapter: body.expectedResolveChapter ? Number(body.expectedResolveChapter) : null,
            status: 'open',
            notes: String(body.notes ?? '').trim().slice(0, 400),
          });
        }
        ledger.items = items;
        await writeJsonAtomic(ledgerPath, ledger);
        await broadcast();
        json(200, ledger);
        return true;
      }
    }

    // 5.5 硬数字与规则表（统一叫法 & 禁用别名可视化维护）
    const hardMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/hard-rules$/);
    if (hardMatch) {
      const resolved = await resolveProjectDir(catalog, hardMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const hrPath = path.join(resolved.projectDir, '06-硬数字与规则表.json');
      if (req.method === 'GET') {
        const data = (await fileExists(hrPath))
          ? await readJson(hrPath)
          : { schemaVersion: 1, canonicalTerms: [], exitedCharacters: [] };
        json(200, data);
        return true;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        const data = (await fileExists(hrPath))
          ? await readJson(hrPath)
          : { schemaVersion: 1, canonicalTerms: [], exitedCharacters: [] };
        const terms = Array.isArray(data.canonicalTerms) ? data.canonicalTerms : [];
        if (body.action === 'delete-term' && body.canonical) {
          const idx = terms.findIndex((t) => t.canonical === body.canonical);
          if (idx !== -1) terms.splice(idx, 1);
        } else {
          const canonical = String(body.canonical ?? '').trim();
          const aliases = String(body.forbiddenAliases ?? '')
            .split(/[,，、;\s]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!canonical || aliases.length === 0) {
            json(400, { error: '请填写规范词和至少一个禁用别名' });
            return true;
          }
          const existing = terms.find((t) => t.canonical === canonical);
          if (existing) {
            existing.forbiddenAliases = [...new Set([...(existing.forbiddenAliases || []), ...aliases])];
          } else {
            terms.push({ canonical, forbiddenAliases: aliases });
          }
        }
        data.canonicalTerms = terms;
        await writeJsonAtomic(hrPath, data);
        await broadcast();
        json(200, data);
        return true;
      }
    }

    // 6. LLM Wiki 列表与单页预览
    const wikiMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/wiki$/);
    if (wikiMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, wikiMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const reqPath = url.searchParams.get('path');
      if (reqPath) {
        const normalizedRel = normalizeNewlines(reqPath).replace(/^\/+/, '');
        if (!normalizedRel.startsWith('wiki/') || !normalizedRel.endsWith('.md')) {
          json(403, { error: '仅允许读取 wiki/ 目录下的 Markdown 文件' });
          return true;
        }
        const safe = assertInside(path.join(resolved.projectDir, 'wiki'), path.join(resolved.projectDir, normalizedRel));
        if (!(await fileExists(safe))) { json(404, { error: 'Wiki 页面不存在' }); return true; }
        json(200, { path: normalizedRel, text: await fs.readFile(safe, 'utf8') });
        return true;
      }
      json(200, { files: await listWikiFiles(resolved.projectDir) });
      return true;
    }

    // 6.5 角色状态时间线（只读快照，带 < N 章防剧透围栏与 Schema 校验警告）
    const tlMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/timeline$/);
    if (tlMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, tlMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const tlPath = path.join(resolved.projectDir, '05-角色状态时间线.json');
      if (!(await fileExists(tlPath))) {
        json(200, { exists: false, targetChapter: 1, maxChapter: 1, characters: [], snapshots: {}, events: [], warnings: [] });
        return true;
      }
      const timeline = await readJson(tlPath);
      const schema = validateCharacterTimeline(timeline);
      const events = Array.isArray(timeline?.events) ? timeline.events : [];
      const planPath = path.join(resolved.projectDir, '02-写作计划.json');
      const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
      const planMax = (plan.chapters ?? []).reduce((m, c) => Math.max(m, Number(c.number ?? c.chapterNumber) || 0), 1);
      const evMax = events.reduce((m, ev) => Math.max(m, Number(ev?.chapter) || 0), 0);
      const maxChapter = Math.max(1, planMax, evMax + 1);
      const reqChapter = url.searchParams.get('chapter');
      const targetChapter = reqChapter !== null && Number.isFinite(Number(reqChapter))
        ? Math.max(1, Number(reqChapter))
        : maxChapter + 1;
      const charFilter = String(url.searchParams.get('character') || '').trim();
      const charSet = new Set(events.map((ev) => ev?.character).filter((c) => typeof c === 'string' && c.trim()));
      const snapshots = sliceCharacterTimelineBefore(
        timeline,
        targetChapter,
        charFilter ? [charFilter] : [],
      );
      const filteredEvents = events
        .filter((ev) => ev && typeof ev === 'object' && (!charFilter || ev.character === charFilter))
        .filter((ev) => Number(ev.chapter) < targetChapter)
        .sort((a, b) => Number(b.chapter) - Number(a.chapter));
      json(200, {
        exists: true,
        targetChapter,
        maxChapter,
        characters: [...charSet].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
        snapshots,
        events: filteredEvents,
        warnings: schema.warnings,
      });
      return true;
    }

    // 6.6 分层摘要（summaries/：卷摘要 / 弧摘要 / 筹备包 / 其他）
    const sumMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/summaries$/);
    if (sumMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, sumMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const sumDir = path.join(resolved.projectDir, 'summaries');
      const reqPath = url.searchParams.get('path');
      if (reqPath) {
        const normalizedRel = normalizeNewlines(reqPath).replace(/^\/+/, '');
        if (!normalizedRel.startsWith('summaries/') || !normalizedRel.endsWith('.md')) {
          json(403, { error: '仅允许读取 summaries/ 目录下的 Markdown 文件' });
          return true;
        }
        const safe = assertInside(sumDir, path.join(resolved.projectDir, normalizedRel));
        if (!(await fileExists(safe))) { json(404, { error: '摘要文件不存在' }); return true; }
        json(200, { path: normalizedRel, name: path.basename(safe, '.md'), text: await fs.readFile(safe, 'utf8') });
        return true;
      }
      const buckets = { volumes: [], arcs: [], preps: [], others: [] };
      if (await fileExists(sumDir)) {
        const entries = (await fs.readdir(sumDir, { withFileTypes: true }))
          .filter((e) => e.isFile() && e.name.endsWith('.md'))
          .sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
          const full = assertInside(sumDir, path.join(sumDir, entry.name));
          const st = await fs.stat(full);
          const item = { path: `summaries/${entry.name}`, name: path.basename(entry.name, '.md'), size: st.size, mtime: st.mtime.toISOString() };
          const lower = entry.name.toLowerCase();
          if (lower.includes('-prep')) buckets.preps.push(item);
          else if (lower.startsWith('vol-')) buckets.volumes.push(item);
          else if (lower.startsWith('arc-')) buckets.arcs.push(item);
          else buckets.others.push(item);
        }
      }
      json(200, { exists: await fileExists(sumDir), ...buckets });
      return true;
    }

    // 6.7 一站式健康体检（复用 settlement / lint:wiki / seam 纯函数）
    const healthMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/health$/);
    if (healthMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, healthMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const [settlement, wikiLint, seamAll] = await Promise.all([
        checkAllFinalizedSettlements(resolved.projectDir),
        lintBookWiki(resolved.projectDir),
        buildAllWrittenSeamCards(resolved.projectDir, { paragraphs: 2 }),
      ]);
      const failedSettlements = (settlement.results || [])
        .filter((r) => !r.passed || (r.issues || []).length > 0)
        .map((r) => ({ chapterNumber: r.chapterNumber, passed: r.passed, issues: r.issues }));
      const seamWarnings = (seamAll.cards || [])
        .filter((c) => (c.warnings || []).length > 0)
        .map((c) => ({ fromChapter: c.previousChapter, toChapter: c.targetChapter, warnings: c.warnings }));
      json(200, {
        checkedAt: new Date().toISOString(),
        settlement: {
          passed: settlement.passed,
          checkedCount: settlement.checkedCount,
          passedCount: (settlement.results || []).filter((r) => r.passed).length,
          issues: failedSettlements,
        },
        wikiLint,
        seamSummary: {
          pairCount: seamAll.pairCount ?? 0,
          ok: seamAll.ok ?? true,
          warningCount: seamAll.warningCount ?? 0,
          items: seamWarnings,
        },
      });
      return true;
    }

    // 6.8 单章蓝图写作合同（sceneTime / openingBridge / mustInclude / mustAvoid / hook）
    const contractMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/chapter-contract$/);
    if (contractMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, contractMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const num = Number(url.searchParams.get('chapter'));
      if (!Number.isFinite(num) || num <= 0) { json(400, { error: '请提供有效章节号' }); return true; }
      const planPath = path.join(resolved.projectDir, '02-写作计划.json');
      const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
      const ch = (plan.chapters ?? []).find((c) => Number(c.number ?? c.chapterNumber) === num) ?? null;
      if (!ch) { json(200, { exists: false, chapterNumber: num }); return true; }
      json(200, {
        exists: true,
        chapterNumber: num,
        title: ch.title || '',
        status: ch.status || 'pending',
        locked: Boolean(ch.locked),
        sceneTime: ch.sceneTime ?? null,
        openingBridge: ch.openingBridge ?? null,
        mustInclude: Array.isArray(ch.mustInclude) ? ch.mustInclude : [],
        mustAvoid: Array.isArray(ch.mustAvoid) ? ch.mustAvoid : [],
        hook: ch.hook ?? null,
        characters: Array.isArray(ch.characters) ? ch.characters : [],
      });
      return true;
    }

    // 6.9 通用创作方法论只读入口（严格白名单限定 docs/knowledge/*.md）
    const kbMatch = pathname.match(/^\/api\/studio\/knowledge$/);
    if (kbMatch && req.method === 'GET') {
      const kbDir = path.join(REPO_ROOT, 'docs', 'knowledge');
      if (!(await fileExists(kbDir))) {
        json(200, { files: [] });
        return true;
      }
      const reqFile = url.searchParams.get('file');
      if (reqFile) {
        if (reqFile.includes('/') || reqFile.includes('\\') || !reqFile.endsWith('.md')) {
          json(403, { error: '仅允许读取 knowledge 目录下的 Markdown 文档' });
          return true;
        }
        const safe = assertInside(kbDir, path.join(kbDir, reqFile));
        if (!(await fileExists(safe))) { json(404, { error: '方法论文档不存在' }); return true; }
        json(200, { file: reqFile, title: path.basename(reqFile, '.md'), text: await fs.readFile(safe, 'utf8') });
        return true;
      }
      const entries = (await fs.readdir(kbDir, { withFileTypes: true }))
        .filter((e) => e.isFile() && e.name.endsWith('.md'))
        .sort((a, b) => a.name.localeCompare(b.name));
      const files = [];
      for (const entry of entries) {
        const full = assertInside(kbDir, path.join(kbDir, entry.name));
        const text = await fs.readFile(full, 'utf8');
        const heading = (text.match(/^#\s+(.+)$/m)?.[1] || path.basename(entry.name, '.md')).trim();
        files.push({ file: entry.name, title: heading });
      }
      json(200, { files });
      return true;
    }

    // 7. 一键导出番茄发布版 .txt
    const expMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/export\/fanqie$/);
    if (expMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, expMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const onlyFinalized = url.searchParams.get('onlyFinalized') === '1';
      const chapterParam = url.searchParams.get('chapter');
      const minSplit = Number(url.searchParams.get('minSplit') || 42);
      const chunks = [];
      if (chapterParam) {
        const loaded = await readChapterText(resolved.projectDir, Number(chapterParam));
        if (!loaded) { json(404, { error: `未找到第 ${chapterParam} 章正文` }); return true; }
        const title = loaded.entry.title ? `第${chapterParam}章 ${loaded.entry.title}` : `第${chapterParam}章`;
        chunks.push(`${title}\n\n${formatForFanqie(loaded.text, { minSplitLength: minSplit }).trim()}`);
      } else {
        const planPath = path.join(resolved.projectDir, '02-写作计划.json');
        const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
        const chapters = [...(plan.chapters ?? [])].sort(
          (a, b) => Number(a.number ?? a.chapterNumber) - Number(b.number ?? b.chapterNumber),
        );
        for (const ch of chapters) {
          if (onlyFinalized && ch.status !== 'finalized' && ch.status !== 'completed') continue;
          if (!ch.filePath) continue;
          const chPath = assertInside(resolved.projectDir, await resolveChapterPath(resolved.projectDir, ch));
          if (!(await fileExists(chPath))) continue;
          const raw = await fs.readFile(chPath, 'utf8');
          const num = Number(ch.number ?? ch.chapterNumber);
          const title = ch.title ? `第${num}章 ${ch.title}` : `第${num}章`;
          chunks.push(`${title}\n\n${formatForFanqie(raw, { minSplitLength: minSplit }).trim()}`);
        }
      }
      const txt = `${chunks.join('\n\n\n')}\n`;
      const baseName = `${resolved.project.title || 'novel'}${chapterParam ? `-ch${padChapter(chapterParam)}` : ''}-fanqie.txt`;
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(baseName)}`,
      });
      res.end(txt);
      return true;
    }

    // 9. 作品概览扉页与封面图片
    const ovMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/overview$/);
    if (ovMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, ovMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      json(200, await readBookOverview(ovMatch[1], resolved));
      return true;
    }

    const coverMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/cover$/);
    if (coverMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const resolved = await resolveProjectDir(catalog, coverMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const cover = await findProjectCover(resolved.projectDir);
      if (!cover) { json(404, { error: '暂未设置封面' }); return true; }
      const data = await fs.readFile(cover.path);
      res.writeHead(200, {
        'Content-Type': cover.mime,
        'Content-Length': data.length,
        'Cache-Control': 'private, max-age=3600',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
      return true;
    }

    // 9.5 人物图鉴画廊与全身立绘资源
    const graphMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/graph$/);
    if (graphMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, graphMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const rawMax = url.searchParams.get('maxChapter');
      const maxChapter = rawMax !== null && rawMax !== '' && Number.isFinite(Number(rawMax))
        ? Number(rawMax)
        : null;
      const rawLayers = url.searchParams.get('layers');
      const layers = rawLayers
        ? new Set(rawLayers.split(',').map((s) => s.trim()).filter(Boolean))
        : null;
      const rawCo = url.searchParams.get('includeCooccur');
      const includeCooccur = rawCo === null ? undefined : (rawCo === '1' || rawCo === 'true');
      const rawWl = url.searchParams.get('includeWikiLinks');
      const includeWikiLinks = rawWl === null ? undefined : (rawWl === '1' || rawWl === 'true');
      const includeSecrets = url.searchParams.get('includeSecrets') === '1' || url.searchParams.get('includeSecrets') === 'true';
      json(200, await readStoryGraph(graphMatch[1], resolved, {
        maxChapter,
        layers,
        includeCooccur,
        includeWikiLinks,
        includeSecrets,
      }));
      return true;
    }

    const charsMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/characters$/);
    if (charsMatch && req.method === 'GET') {
      const resolved = await resolveProjectDir(catalog, charsMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      json(200, await readCharactersGallery(charsMatch[1], resolved));
      return true;
    }

    const avatarMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/avatars\/([^/]+)$/);
    if (avatarMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const resolved = await resolveProjectDir(catalog, avatarMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      let charName = '';
      try { charName = decodeURIComponent(avatarMatch[2]); } catch { json(400, { error: '无效角色名' }); return true; }
      const av = await findCharacterAvatar(resolved.projectDir, charName);
      if (!av) { json(404, { error: '该角色暂无立绘' }); return true; }
      const data = await fs.readFile(av.path);
      res.writeHead(200, {
        'Content-Type': av.mime,
        'Content-Length': data.length,
        'Cache-Control': 'private, max-age=86400',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
      return true;
    }

    // 8. 轻量书签持久化（books/<书名>/bookmarks.json）
    const bmMatch = pathname.match(/^\/api\/studio\/projects\/([a-f\d]{20})\/bookmarks$/);
    if (bmMatch && (req.method === 'GET' || req.method === 'POST')) {
      const resolved = await resolveProjectDir(catalog, bmMatch[1]);
      if (!resolved) { json(404, { error: '作品不存在' }); return true; }
      const bmPath = assertInside(resolved.projectDir, path.join(resolved.projectDir, 'bookmarks.json'));
      if (req.method === 'GET') {
        json(200, await readBookmarks(resolved.projectDir));
        return true;
      }
      const body = JSON.parse(await readBody(req, 32 * 1024));
      const data = await readBookmarks(resolved.projectDir);
      const action = body.action || 'toggle';

      if (action === 'remove') {
        const id = String(body.id || '').trim();
        const chId = String(body.chapterId || '').trim();
        data.bookmarks = data.bookmarks.filter((b) => (id ? b.id !== id : b.chapterId !== chId));
        await writeJsonAtomic(bmPath, data);
        await broadcast();
        json(200, data);
        return true;
      }

      if (action === 'note') {
        const id = String(body.id || '').trim();
        const targetIdx = data.bookmarks.findIndex((b) => b.id === id);
        if (targetIdx < 0) {
          json(404, { error: '书签不存在' });
          return true;
        }
        data.bookmarks[targetIdx] = {
          ...data.bookmarks[targetIdx],
          note: String(body.note || '').trim().slice(0, 200),
          updatedAt: new Date().toISOString(),
        };
        await writeJsonAtomic(bmPath, data);
        await broadcast();
        json(200, { ...data, item: data.bookmarks[targetIdx] });
        return true;
      }

      const chapterId = String(body.chapterId || '').trim();
      const chapterNumber = Number(body.chapterNumber || 0);
      if (!chapterId && !(chapterNumber > 0)) {
        json(400, { error: '缺少章节标识' });
        return true;
      }

      const normChId = chapterId || `ch${padChapter(chapterNumber)}`;
      const existingIdx = data.bookmarks.findIndex((b) => (chapterId ? b.chapterId === chapterId : Number(b.chapterNumber) === chapterNumber));
      if (action === 'toggle' && existingIdx >= 0) {
        data.bookmarks.splice(existingIdx, 1);
        await writeJsonAtomic(bmPath, data);
        await broadcast();
        json(200, { ...data, removed: true });
        return true;
      }

      const scrollRatio = Math.round(Math.min(1, Math.max(0, Number(body.scrollRatio || 0))) * 1000) / 1000;
      const explicitId = String(body.id || '').trim();
      // add 支持同章多条：仅在显式传 id 或同章位置极其接近（< 0.02）时原地更新防手抖
      const matchIdx = explicitId
        ? data.bookmarks.findIndex((b) => b.id === explicitId)
        : data.bookmarks.findIndex((b) => b.chapterId === normChId && Math.abs(Number(b.scrollRatio || 0) - scrollRatio) < 0.02);
      const nowIso = new Date().toISOString();
      if (matchIdx >= 0) {
        const prev = data.bookmarks[matchIdx];
        const nextItem = {
          ...prev,
          chapterId: normChId,
          chapterNumber: chapterNumber || prev.chapterNumber || null,
          title: body.title !== undefined ? String(body.title || '').slice(0, 120) : prev.title,
          scrollRatio,
          excerpt: body.excerpt !== undefined ? String(body.excerpt || '').trim().slice(0, 120) : prev.excerpt,
          note: body.note !== undefined ? String(body.note || '').trim().slice(0, 200) : (prev.note || ''),
          updatedAt: nowIso,
        };
        data.bookmarks[matchIdx] = nextItem;
        await writeJsonAtomic(bmPath, data);
        await broadcast();
        json(200, { ...data, added: false, item: nextItem });
        return true;
      }

      const item = {
        id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        chapterId: normChId,
        chapterNumber: chapterNumber || null,
        title: String(body.title || '').slice(0, 120),
        scrollRatio,
        excerpt: String(body.excerpt || '').trim().slice(0, 120),
        note: String(body.note || '').trim().slice(0, 200),
        createdAt: nowIso,
      };
      data.bookmarks.unshift(item);
      await writeJsonAtomic(bmPath, data);
      await broadcast();
      json(200, { ...data, added: true, item });
      return true;
    }

    json(404, { error: '未知的 Studio 接口' });
    return true;
  } catch (error) {
    json(error.status || 500, { error: error.message || 'Studio 接口执行失败' });
    return true;
  }
}
