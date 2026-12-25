import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeNewlines, parseArgs, readJson, stripFrontmatter } from '../writing/lib/common.mjs';

/**
 * 将正文按番茄手机竖屏习惯断成短段落，同时严密保护引号内对话不被拆碎。
 */
export function splitSmartParagraphs(paragraph, minSplitLength = 42) {
  const text = paragraph.trim();
  if (!text) return [];
  if (text.length <= minSplitLength) return [text];

  const segments = [];
  let buffer = '';
  let quoteDepth = 0;
  let asciiQuoteOpen = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    buffer += ch;

    if (ch === '“' || ch === '「') {
      quoteDepth += 1;
      continue;
    }
    if (ch === '”' || ch === '」') {
      quoteDepth = Math.max(0, quoteDepth - 1);
      if (quoteDepth === 0 && !asciiQuoteOpen) {
        const next = text[i + 1] ?? '';
        // 收引号紧接句末标点时保留在一起，否则直接换行成独立对话段
        if (next && !/[。！？!?，,；;：:）)]/.test(next)) {
          segments.push(buffer.trim());
          buffer = '';
        }
      }
      continue;
    }
    if (ch === '"') {
      asciiQuoteOpen = !asciiQuoteOpen;
      continue;
    }

    if (quoteDepth === 0 && !asciiQuoteOpen && /[。！？!?]/.test(ch)) {
      const next = text[i + 1] ?? '';
      if (next && /[”」"')）]/.test(next)) {
        continue;
      }
      segments.push(buffer.trim());
      buffer = '';
    }
  }
  if (buffer.trim()) {
    segments.push(buffer.trim());
  }
  return segments.filter(Boolean);
}

export function formatForFanqie(markdown, { minSplitLength = 42 } = {}) {
  const body = stripFrontmatter(markdown)
    .replace(/^#{1,6}\s+(.+)$/gm, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();

  const rawParagraphs = normalizeNewlines(body)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const formatted = [];
  for (const para of rawParagraphs) {
    formatted.push(...splitSmartParagraphs(para, minSplitLength));
  }
  return `${formatted.join('\n\n')}\n`;
}

export async function exportBookToFanqieTxt(bookDir, outputPath, options = {}) {
  const plan = await readJson(path.join(bookDir, '02-写作计划.json'));
  let minSplitLength = options.minSplitLength;
  if (minSplitLength === undefined) {
    try {
      const bookMeta = await readJson(path.join(bookDir, 'book.json'));
      minSplitLength = bookMeta.singleSentenceParagraph ? 1 : 42;
    } catch {
      minSplitLength = 42;
    }
  }
  const chapters = [...(plan.chapters ?? [])].sort(
    (a, b) => Number(a.number ?? a.chapterNumber) - Number(b.number ?? b.chapterNumber),
  );
  const chunks = [];
  for (const ch of chapters) {
    if (options.onlyFinalized && ch.status !== 'finalized' && ch.status !== 'completed') {
      continue;
    }
    if (!ch.filePath) continue;
    const chPath = path.isAbsolute(ch.filePath) ? ch.filePath : path.join(bookDir, ch.filePath);
    const raw = await fs.readFile(chPath, 'utf8');
    const num = Number(ch.number ?? ch.chapterNumber);
    const title = ch.title ? `第${num}章 ${ch.title}` : `第${num}章`;
    chunks.push(`${title}\n\n${formatForFanqie(raw, { ...options, minSplitLength }).trim()}`);
  }
  const output = `${chunks.join('\n\n\n')}\n`;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, output, 'utf8');
  return { chapterCount: chunks.length, outputPath, bytes: Buffer.byteLength(output, 'utf8') };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [targetPath, outputArg] = positional;
  if (!targetPath || !outputArg) {
    console.error('用法：node export_fanqie.mjs <chapter.md | bookDir> <output.txt> [--only-finalized] [--min-split 42]');
    process.exit(2);
  }
  try {
    const resolvedTarget = path.resolve(targetPath);
    const resolvedOutput = path.resolve(outputArg);
    const stat = await fs.stat(resolvedTarget);
    const minSplitLength = flags['min-split'] ? Number(flags['min-split']) : 42;
    if (stat.isDirectory()) {
      const res = await exportBookToFanqieTxt(resolvedTarget, resolvedOutput, {
        onlyFinalized: Boolean(flags['only-finalized']),
        minSplitLength,
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      const raw = await fs.readFile(resolvedTarget, 'utf8');
      const formatted = formatForFanqie(raw, { minSplitLength });
      await fs.mkdir(path.dirname(resolvedOutput), { recursive: true });
      await fs.writeFile(resolvedOutput, formatted, 'utf8');
      console.log(JSON.stringify({ outputPath: resolvedOutput, bytes: Buffer.byteLength(formatted, 'utf8') }, null, 2));
    }
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
