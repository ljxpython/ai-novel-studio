import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, normalizeNewlines, parseArgs, readJson } from './lib/common.mjs';

export const RELATION_TYPES = new Set([
  'family',
  'ally',
  'partner',
  'mentor',
  'superior',
  'subordinate',
  'rival',
  'enemy',
  'creditor',
  'secret_link',
  'member_of',
]);

export const ENTITY_TYPES = new Set(['character', 'faction', 'item', 'location']);
export const RELATION_STATUSES = new Set(['planned', 'active', 'strained', 'dormant', 'severed', 'resolved']);
export const EVENT_KINDS = new Set(['case', 'arc', 'incident', 'turning_point', 'revelation', 'ritual']);
export const EVENT_STATUSES = new Set(['planned', 'active', 'resolved', 'dropped']);
export const CAUSAL_LINK_TYPES = new Set(['leads_to', 'causes', 'follows', 'contradicts', 'resolves', 'parallel']);

function isVisibleSnapshot(snap, maxChapter, { exclusive = false, includeSecrets = false } = {}) {
  const ch = Number(snap?.chapter);
  if (!Number.isFinite(ch)) return false;
  if (exclusive ? ch >= maxChapter : ch > maxChapter) return false;
  if (!includeSecrets) {
    if (snap?.status === 'planned') return false;
    if (snap?.visibility === 'secret') {
      const reveal = Number(snap?.revealChapter);
      if (!Number.isFinite(reveal)) return false;
      if (exclusive ? reveal >= maxChapter : reveal > maxChapter) return false;
    }
  }
  return true;
}

/**
 * 按章号切取关系最新快照与可见历史（供 context:pack 与图谱 API 共用）。
 * - exclusive=true：严格 < maxChapter（防剧透，供动笔前 context:pack 使用）
 * - exclusive=false：<= maxChapter（供前端时间滑块使用）
 */
export function sliceRelationsAt(ledger, maxChapter, options = {}) {
  const exclusive = Boolean(options.exclusive);
  const includeSecrets = Boolean(options.includeSecrets);
  const allowChars = Array.isArray(options.characterFilter) && options.characterFilter.length > 0
    ? new Set(options.characterFilter.map((s) => String(s ?? '').trim()).filter(Boolean))
    : null;
  const max = Number(maxChapter);
  const relations = Array.isArray(ledger?.relations) ? ledger.relations : [];
  const results = [];

  for (const rel of relations) {
    if (!rel || typeof rel !== 'object') continue;
    const from = String(rel.from ?? '').trim();
    const to = String(rel.to ?? '').trim();
    if (!from || !to) continue;
    if (allowChars) {
      const touchesFrom = rel.fromType === 'character' || !rel.fromType ? allowChars.has(from) : false;
      const touchesTo = rel.toType === 'character' || !rel.toType ? allowChars.has(to) : false;
      if (!touchesFrom && !touchesTo) continue;
    }

    const rawHistory = Array.isArray(rel.history) ? rel.history : [];
    const visibleHistory = rawHistory
      .filter((h) => h && typeof h === 'object')
      .filter((h) => isVisibleSnapshot(h, max, { exclusive, includeSecrets }))
      .sort((a, b) => Number(a.chapter) - Number(b.chapter));

    if (visibleHistory.length === 0) continue;
    const latest = visibleHistory[visibleHistory.length - 1];
    results.push({
      id: rel.id || `rel_${from}_${to}`,
      from,
      fromType: ENTITY_TYPES.has(rel.fromType) ? rel.fromType : 'character',
      to,
      toType: ENTITY_TYPES.has(rel.toType) ? rel.toType : 'character',
      directed: Boolean(rel.directed),
      summary: String(rel.summary ?? '').trim(),
      current: latest,
      sinceChapter: Number(visibleHistory[0].chapter),
      asOfChapter: Number(latest.chapter),
      history: visibleHistory,
    });
  }

  return results;
}

/**
 * 按章号切取事件/案件节点与因果边（严格防剧透）。
 */
export function sliceEventsAt(ledger, maxChapter, options = {}) {
  const exclusive = Boolean(options.exclusive);
  const includeSecrets = Boolean(options.includeSecrets);
  const onlyActiveOrRecent = Boolean(options.onlyActiveOrRecent);
  const recentWindow = Number(options.recentWindow ?? 10);
  const max = Number(maxChapter);
  const events = Array.isArray(ledger?.events) ? ledger.events : [];

  const visible = events.filter((ev) => {
    if (!ev || typeof ev !== 'object' || !ev.id || !ev.title) return false;
    const start = Number(ev.startChapter);
    if (!Number.isFinite(start)) return false;
    if (exclusive ? start >= max : start > max) return false;
    if (!includeSecrets) {
      if (ev.status === 'planned') return false;
      if (ev.visibility === 'secret') {
        const reveal = Number(ev.revealChapter);
        if (!Number.isFinite(reveal)) return false;
        if (exclusive ? reveal >= max : reveal > max) return false;
      }
    }
    if (onlyActiveOrRecent) {
      const end = Number.isFinite(Number(ev.endChapter)) ? Number(ev.endChapter) : start;
      if (ev.status === 'active') return true;
      if (ev.status === 'resolved' && max - end <= recentWindow) return true;
      return false;
    }
    return true;
  });

  const visibleIds = new Set(visible.map((e) => e.id));
  return visible
    .map((ev) => {
      const start = Number(ev.startChapter);
      const rawEnd = Number.isFinite(Number(ev.endChapter)) ? Number(ev.endChapter) : start;
      const effectiveStatus = (ev.status === 'resolved' && (exclusive ? rawEnd >= max : rawEnd > max))
        ? 'active'
        : (ev.status || 'active');
      return {
        ...ev,
        startChapter: start,
        endChapter: Math.min(rawEnd, exclusive ? max - 1 : max),
        status: effectiveStatus,
        parentEventId: ev.parentEventId && visibleIds.has(ev.parentEventId) ? ev.parentEventId : null,
        causalLinks: (Array.isArray(ev.causalLinks) ? ev.causalLinks : [])
          .filter((lnk) => lnk && lnk.targetId && visibleIds.has(lnk.targetId)),
      };
    })
    .sort((a, b) => a.startChapter - b.startChapter || String(a.id).localeCompare(String(b.id)));
}

async function collectKnownEntityNames(bookDir) {
  const names = {
    character: new Set(),
    faction: new Set(),
    item: new Set(),
    location: new Set(),
    all: new Set(),
  };

  const wikiDir = path.join(bookDir, 'wiki');
  const mapDirToType = {
    characters: 'character',
    factions: 'faction',
    items: 'item',
    locations: 'location',
  };
  for (const [sub, type] of Object.entries(mapDirToType)) {
    const dir = path.join(wikiDir, sub);
    if (!(await fileExists(dir))) continue;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
      const name = entry.name.replace(/\.md$/i, '');
      names[type].add(name);
      names.all.add(name);
    }
  }

  // 从 00-人物档案.md 标题兜底提取角色名（兼容未建全 wiki 页的早期角色）
  const peoplePath = path.join(bookDir, '00-人物档案.md');
  if (await fileExists(peoplePath)) {
    const text = normalizeNewlines(await fs.readFile(peoplePath, 'utf8'));
    for (const m of text.matchAll(/^#{2,4}\s*(?:\d+[.、]\s*)?([^\n（(]+)/gm)) {
      const cleaned = m[1].trim().replace(/·.*$/, (x) => (m[1].includes('·') ? x : ''));
      const full = m[1].trim().split(/[（(·—\-]/)[0].trim();
      const rawTitle = m[1].trim();
      if (rawTitle && !/核心四人|重要人物|反派|终局|说明/.test(rawTitle)) {
        names.character.add(rawTitle);
        names.all.add(rawTitle);
      }
      if (full && full !== rawTitle) {
        names.character.add(full);
      }
      if (cleaned) names.all.add(cleaned);
    }
  }

  return names;
}

function scanAliasesInText(text, terms, file, location, issues) {
  let count = 0;
  const str = String(text ?? '');
  if (!str) return 0;
  for (const term of terms) {
    const aliases = Array.isArray(term?.forbiddenAliases) ? term.forbiddenAliases : [];
    for (const alias of aliases) {
      if (!alias) continue;
      if (str.includes(alias)) {
        count += 1;
        issues.push({
          severity: 'error',
          code: 'forbidden_alias_conflict',
          file,
          location,
          message: `发现禁用别名「${alias}」（${location}），应统一为「${term.canonical}」。`,
        });
      }
    }
  }
  return count;
}

export async function validateGraphLedgers(bookDir) {
  const relPath = path.join(bookDir, '07-人物关系账本.json');
  const evtPath = path.join(bookDir, '08-事件与案件账本.json');
  const hasRelations = await fileExists(relPath);
  const hasEvents = await fileExists(evtPath);
  const issues = [];
  const stats = {
    hasRelations,
    hasEvents,
    relationsCount: 0,
    snapshotsCount: 0,
    eventsCount: 0,
    causalLinksCount: 0,
    brokenRefs: 0,
    aliasConflicts: 0,
    errors: 0,
    warnings: 0,
  };

  if (!hasRelations && !hasEvents) {
    return { passed: true, bookDir, stats, issues };
  }

  const hardRulesPath = path.join(bookDir, '06-硬数字与规则表.json');
  const hardRules = (await fileExists(hardRulesPath)) ? await readJson(hardRulesPath) : null;
  const canonicalTerms = Array.isArray(hardRules?.canonicalTerms) ? hardRules.canonicalTerms : [];

  const fsPath = path.join(bookDir, '04-伏笔账本.json');
  const fsLedger = (await fileExists(fsPath)) ? await readJson(fsPath) : null;
  const fsIds = new Set((Array.isArray(fsLedger?.items) ? fsLedger.items : []).map((i) => i.id).filter(Boolean));

  const known = await collectKnownEntityNames(bookDir);

  let relLedger = null;
  let evtLedger = null;
  try {
    if (hasRelations) relLedger = await readJson(relPath);
  } catch (err) {
    issues.push({ severity: 'error', code: 'invalid_json', file: '07-人物关系账本.json', message: `JSON 解析失败：${err.message}` });
  }
  try {
    if (hasEvents) evtLedger = await readJson(evtPath);
  } catch (err) {
    issues.push({ severity: 'error', code: 'invalid_json', file: '08-事件与案件账本.json', message: `JSON 解析失败：${err.message}` });
  }

  const eventIds = new Set();
  if (evtLedger) {
    if (!Array.isArray(evtLedger.events)) {
      issues.push({ severity: 'error', code: 'invalid_schema', file: '08-事件与案件账本.json', message: '缺少顶层 events 数组。' });
    } else {
      stats.eventsCount = evtLedger.events.length;
      for (let i = 0; i < evtLedger.events.length; i += 1) {
        const ev = evtLedger.events[i];
        if (!ev || typeof ev !== 'object' || !ev.id) {
          issues.push({ severity: 'error', code: 'invalid_event', file: '08-事件与案件账本.json', message: `events[${i}] 缺少 id。` });
          continue;
        }
        if (eventIds.has(ev.id)) {
          issues.push({ severity: 'error', code: 'duplicate_event_id', file: '08-事件与案件账本.json', message: `事件 id 重复：${ev.id}` });
        }
        eventIds.add(ev.id);
      }

      for (const ev of evtLedger.events) {
        if (!ev || !ev.id) continue;
        if (!ev.title) {
          issues.push({ severity: 'error', code: 'missing_event_title', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 缺少 title。` });
        }
        if (ev.kind && !EVENT_KINDS.has(ev.kind)) {
          issues.push({ severity: 'warning', code: 'unknown_event_kind', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 kind「${ev.kind}」不在推荐枚举中。` });
        }
        if (ev.status && !EVENT_STATUSES.has(ev.status)) {
          issues.push({ severity: 'warning', code: 'unknown_event_status', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 status「${ev.status}」不在推荐枚举中。` });
        }
        const start = Number(ev.startChapter);
        if (!Number.isFinite(start) || start < 0) {
          issues.push({ severity: 'error', code: 'invalid_event_chapter', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 startChapter 无效。` });
        }
        if (ev.endChapter !== undefined && ev.endChapter !== null) {
          const end = Number(ev.endChapter);
          if (!Number.isFinite(end) || end < start) {
            issues.push({ severity: 'error', code: 'invalid_event_chapter_range', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 endChapter(${ev.endChapter}) 小于 startChapter(${start})。` });
          }
        }
        if (ev.parentEventId) {
          if (ev.parentEventId === ev.id) {
            stats.brokenRefs += 1;
            issues.push({ severity: 'error', code: 'event_self_parent', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 parentEventId 不能指向自身。` });
          } else if (!eventIds.has(ev.parentEventId)) {
            stats.brokenRefs += 1;
            issues.push({ severity: 'error', code: 'broken_event_parent', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 引用了不存在的 parentEventId「${ev.parentEventId}」。` });
          }
        }
        if (Array.isArray(ev.foreshadowIds) && fsIds.size > 0) {
          for (const fsid of ev.foreshadowIds) {
            if (!fsIds.has(fsid)) {
              stats.brokenRefs += 1;
              issues.push({ severity: 'error', code: 'broken_foreshadow_ref', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 引用了不存在的伏笔「${fsid}」。` });
            }
          }
        }
        if (Array.isArray(ev.causalLinks)) {
          for (const lnk of ev.causalLinks) {
            stats.causalLinksCount += 1;
            if (!lnk || !lnk.targetId) {
              issues.push({ severity: 'error', code: 'invalid_causal_link', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 存在缺少 targetId 的 causalLink。` });
              continue;
            }
            if (lnk.targetId === ev.id) {
              stats.brokenRefs += 1;
              issues.push({ severity: 'error', code: 'causal_self_loop', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 causalLink 不能指向自身。` });
            } else if (!eventIds.has(lnk.targetId)) {
              stats.brokenRefs += 1;
              issues.push({ severity: 'error', code: 'broken_causal_target', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 causalLink 指向不存在的事件「${lnk.targetId}」。` });
            }
            if (lnk.type && !CAUSAL_LINK_TYPES.has(lnk.type)) {
              issues.push({ severity: 'warning', code: 'unknown_causal_type', file: '08-事件与案件账本.json', message: `事件 ${ev.id} 的 causalLink type「${lnk.type}」不在推荐枚举中。` });
            }
          }
        }
        stats.aliasConflicts += scanAliasesInText(ev.title, canonicalTerms, '08-事件与案件账本.json', `${ev.id}.title`, issues);
        stats.aliasConflicts += scanAliasesInText(ev.summary, canonicalTerms, '08-事件与案件账本.json', `${ev.id}.summary`, issues);
      }
    }
  }

  if (relLedger) {
    if (!Array.isArray(relLedger.relations)) {
      issues.push({ severity: 'error', code: 'invalid_schema', file: '07-人物关系账本.json', message: '缺少顶层 relations 数组。' });
    } else {
      stats.relationsCount = relLedger.relations.length;
      const relIds = new Set();
      for (let i = 0; i < relLedger.relations.length; i += 1) {
        const rel = relLedger.relations[i];
        if (!rel || typeof rel !== 'object') {
          issues.push({ severity: 'error', code: 'invalid_relation', file: '07-人物关系账本.json', message: `relations[${i}] 不是对象。` });
          continue;
        }
        const rid = rel.id || `relations[${i}]`;
        if (rel.id) {
          if (relIds.has(rel.id)) {
            issues.push({ severity: 'error', code: 'duplicate_relation_id', file: '07-人物关系账本.json', message: `关系 id 重复：${rel.id}` });
          }
          relIds.add(rel.id);
        }
        if (!rel.from || !rel.to) {
          issues.push({ severity: 'error', code: 'missing_relation_endpoints', file: '07-人物关系账本.json', message: `关系 ${rid} 缺少 from 或 to。` });
          continue;
        }
        if (rel.from === rel.to && (rel.fromType || 'character') === (rel.toType || 'character')) {
          issues.push({ severity: 'error', code: 'relation_self_loop', file: '07-人物关系账本.json', message: `关系 ${rid} 的 from 与 to 相同（${rel.from}）。` });
        }
        // 仅在已知集合非空时提醒未登记角色（warning，允许前期规划占位）
        if ((rel.fromType === 'character' || !rel.fromType) && known.character.size > 0 && !known.character.has(rel.from)) {
          issues.push({ severity: 'warning', code: 'unregistered_entity', file: '07-人物关系账本.json', message: `关系 ${rid} 的 from「${rel.from}」未在 wiki/characters 或 00-人物档案.md 中登记。` });
        }
        if ((rel.toType === 'character' || !rel.toType) && known.character.size > 0 && !known.character.has(rel.to)) {
          issues.push({ severity: 'warning', code: 'unregistered_entity', file: '07-人物关系账本.json', message: `关系 ${rid} 的 to「${rel.to}」未在 wiki/characters 或 00-人物档案.md 中登记。` });
        }
        if (!Array.isArray(rel.history) || rel.history.length === 0) {
          issues.push({ severity: 'warning', code: 'empty_relation_history', file: '07-人物关系账本.json', message: `关系 ${rid} 的 history 为空。` });
        } else {
          stats.snapshotsCount += rel.history.length;
          for (let j = 0; j < rel.history.length; j += 1) {
            const snap = rel.history[j];
            const ch = Number(snap?.chapter);
            if (!Number.isFinite(ch) || ch < 0) {
              issues.push({ severity: 'error', code: 'invalid_snapshot_chapter', file: '07-人物关系账本.json', message: `关系 ${rid}.history[${j}] 缺少有效 chapter。` });
            }
            if (snap?.relationType && !RELATION_TYPES.has(snap.relationType)) {
              issues.push({ severity: 'warning', code: 'unknown_relation_type', file: '07-人物关系账本.json', message: `关系 ${rid}.history[${j}] 的 relationType「${snap.relationType}」不在推荐枚举中。` });
            }
            if (snap?.status && !RELATION_STATUSES.has(snap.status)) {
              issues.push({ severity: 'warning', code: 'unknown_relation_status', file: '07-人物关系账本.json', message: `关系 ${rid}.history[${j}] 的 status「${snap.status}」不在推荐枚举中。` });
            }
            if (snap?.triggerEventId && hasEvents && eventIds.size > 0 && !eventIds.has(snap.triggerEventId)) {
              stats.brokenRefs += 1;
              issues.push({ severity: 'error', code: 'broken_trigger_event', file: '07-人物关系账本.json', message: `关系 ${rid}.history[${j}] 引用了不存在的 triggerEventId「${snap.triggerEventId}」。` });
            }
            stats.aliasConflicts += scanAliasesInText(snap?.evidence, canonicalTerms, '07-人物关系账本.json', `${rid}.history[${j}].evidence`, issues);
            stats.aliasConflicts += scanAliasesInText(snap?.label, canonicalTerms, '07-人物关系账本.json', `${rid}.history[${j}].label`, issues);
          }
        }
        stats.aliasConflicts += scanAliasesInText(rel.summary, canonicalTerms, '07-人物关系账本.json', `${rid}.summary`, issues);
      }
    }
  }

  stats.errors = issues.filter((i) => i.severity === 'error').length;
  stats.warnings = issues.filter((i) => i.severity === 'warning').length;
  return {
    passed: stats.errors === 0,
    bookDir,
    stats,
    issues,
  };
}

async function main() {
  const { positional } = parseArgs(process.argv.slice(2));
  const [bookDirArg] = positional;
  if (!bookDirArg) {
    console.error('用法：node check_graph_ledgers.mjs <bookDir>');
    process.exit(2);
  }
  try {
    const report = await validateGraphLedgers(path.resolve(bookDirArg));
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.passed ? 0 : 1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
