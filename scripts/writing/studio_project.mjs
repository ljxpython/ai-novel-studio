import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fileExists, parseArgs, readJson, sha256, writeJsonAtomic } from './lib/common.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STYLE_TEMPLATES_PATH = path.join(REPO_ROOT, 'assets/styles/templates.json');
const CUSTOM_STYLES_PATH = path.join(REPO_ROOT, 'assets/styles/custom.json');

export async function loadStyleTemplates() {
  const builtin = (await fileExists(STYLE_TEMPLATES_PATH))
    ? ((await readJson(STYLE_TEMPLATES_PATH)).styles ?? [])
    : [];
  const custom = (await fileExists(CUSTOM_STYLES_PATH))
    ? ((await readJson(CUSTOM_STYLES_PATH)).styles ?? [])
    : [];
  return [
    ...builtin.map((s) => ({ ...s, isCustom: false })),
    ...custom.map((s) => ({ ...s, isCustom: true })),
  ];
}

export async function saveCustomStyleTemplate(input = {}) {
  const name = String(input.name ?? '').trim().slice(0, 40);
  if (!name) {
    throw Object.assign(new Error('自定义文风名称不能为空'), { status: 400 });
  }
  const pacing = String(input.pacing ?? '').trim().slice(0, 300) || '节奏清晰，冲突驱动剧情，章末留钩子。';
  const notes = String(input.notes ?? '').trim().slice(0, 400);
  const recommendedWordsPerChapter = Math.max(
    300,
    Math.min(20000, Number(input.recommendedWordsPerChapter) || 2200),
  );
  const slug = name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '') || 'style';
  const id = `custom-${slug}-${Date.now().toString(36).slice(-4)}`;

  const existing = (await fileExists(CUSTOM_STYLES_PATH))
    ? await readJson(CUSTOM_STYLES_PATH)
    : { schemaVersion: 1, styles: [] };
  const styles = Array.isArray(existing.styles) ? existing.styles : [];
  const entry = {
    id,
    name,
    genres: [],
    recommendedWordsPerChapter,
    paragraphRule: {
      maxCharsPerParagraph: 120,
      dialogueOnOwnLine: true,
      style: '按作者自定义偏好执行。',
    },
    pacing,
    dialogueStyle: '按自定义要求与角色身份执行。',
    emotionPolicy: '以动作与具体细节呈现情绪。',
    endingHook: '每章收尾保留悬念或推进钩子。',
    referenceNotes: notes,
    isCustom: true,
    createdAt: new Date().toISOString(),
  };
  styles.push(entry);
  await writeJsonAtomic(CUSTOM_STYLES_PATH, { schemaVersion: 1, styles });
  return entry;
}

export async function deleteCustomStyleTemplate(id) {
  if (!(await fileExists(CUSTOM_STYLES_PATH))) return { deleted: false };
  const existing = await readJson(CUSTOM_STYLES_PATH);
  const styles = Array.isArray(existing.styles) ? existing.styles : [];
  const next = styles.filter((s) => s.id !== id);
  await writeJsonAtomic(CUSTOM_STYLES_PATH, { schemaVersion: 1, styles: next });
  return { deleted: next.length !== styles.length, styles: next };
}

function sanitizeBookName(rawName) {
  const cleaned = String(rawName ?? '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw Object.assign(new Error('书名不能为空或包含非法路径字符'), { status: 400 });
  }
  return cleaned;
}

export async function createBookProject(workspace, options = {}) {
  const title = sanitizeBookName(options.title);
  const targetDir = path.join(path.resolve(workspace), title);
  if (await fileExists(targetDir)) {
    throw Object.assign(new Error(`作品目录「${title}」已存在`), { status: 409 });
  }

  const styles = await loadStyleTemplates();
  let style = null;
  if (options.styleId === 'custom' && options.customStyle) {
    const cs = options.customStyle;
    const customName = String(cs.name ?? '').trim() || '自定义文风';
    if (cs.saveAsPreset) {
      style = await saveCustomStyleTemplate({
        name: customName,
        pacing: cs.pacing,
        notes: cs.notes,
        recommendedWordsPerChapter: options.minWordsPerChapter,
      });
    } else {
      style = {
        id: 'custom-inline',
        name: customName,
        recommendedWordsPerChapter: Number(options.minWordsPerChapter) || 2200,
        pacing: String(cs.pacing ?? '').trim() || '节奏清晰，冲突驱动剧情。',
        dialogueStyle: '按自定义要求与角色身份执行。',
        emotionPolicy: '以动作与具体细节呈现情绪。',
        endingHook: '每章收尾保留悬念或推进钩子。',
        referenceNotes: String(cs.notes ?? '').trim(),
        paragraphRule: { maxCharsPerParagraph: 120 },
      };
    }
  } else {
    const styleId = options.styleId || styles[0]?.id || 'fanqie-fast-payoff';
    style = styles.find((s) => s.id === styleId) || styles[0] || {
      id: 'fanqie-fast-payoff',
      name: '番茄快节奏爽文',
      recommendedWordsPerChapter: 2000,
      pacing: '开篇即冲突，每章留钩子。',
      dialogueStyle: '短促直白。',
      emotionPolicy: '动作与结果体现情绪。',
      endingHook: '停在悬念或反转瞬间。',
      paragraphRule: { maxCharsPerParagraph: 110 },
    };
  }

  const targetChapters = Math.max(1, Math.min(3000, Number(options.targetChapters) || 100));
  const minWordsPerChapter = Math.max(300, Math.min(20000, Number(options.minWordsPerChapter) || style.recommendedWordsPerChapter || 2000));
  const genre = String(options.genre ?? '都市脑洞').trim() || '都市脑洞';
  const subGenre = String(options.subGenre ?? '').trim();
  const audience = ['男频', '女频', '全龄'].includes(options.audience) ? options.audience : '男频';
  const pov = ['第三人称有限', '第一人称', '多视角', '上帝视角'].includes(options.pov) ? options.pov : '第三人称有限';
  const platform = ['番茄', '起点', '知乎', '通用'].includes(options.platform) ? options.platform : '番茄';
  const dormantThresholdChapters = Math.max(1, Math.min(50, Number(options.dormantThresholdChapters) || 5));
  const protagonist = String(options.protagonist ?? '').trim();
  const goldenFinger = String(options.goldenFinger ?? '').trim();
  const references = String(options.references ?? style.referenceNotes ?? '').trim();
  const premise = String(options.premise ?? '').trim();
  const coreContract = String(options.coreContract ?? '').trim();
  const singleSentenceParagraph = options.singleSentenceParagraph !== undefined
    ? Boolean(options.singleSentenceParagraph)
    : (style.paragraphRule?.singleSentenceParagraph ?? true);
  const dialogueOnOwnLine = options.dialogueOnOwnLine !== undefined
    ? Boolean(options.dialogueOnOwnLine)
    : (style.paragraphRule?.dialogueOnOwnLine ?? true);
  const includeSample = Boolean(options.includeSample);
  const now = new Date().toISOString();

  await fs.mkdir(path.join(targetDir, 'wiki', 'characters'), { recursive: true });
  await fs.mkdir(path.join(targetDir, 'wiki', 'factions'), { recursive: true });
  await fs.mkdir(path.join(targetDir, 'wiki', 'locations'), { recursive: true });
  await fs.mkdir(path.join(targetDir, 'raw'), { recursive: true });
  await fs.mkdir(path.join(targetDir, 'summaries'), { recursive: true });
  await fs.mkdir(path.join(targetDir, 'reviews'), { recursive: true });

  await writeJsonAtomic(path.join(targetDir, 'book.json'), {
    schemaVersion: 1,
    title,
    genre,
    subGenre,
    audience,
    pov,
    platform,
    dormantThresholdChapters,
    styleId: style.id,
    styleName: style.name,
    targetChapters,
    minWordsPerChapter,
    maxParagraphChars: style.paragraphRule?.maxCharsPerParagraph ?? 80,
    maxSentencesPerParagraph: singleSentenceParagraph ? 1 : (style.paragraphRule?.maxSentencesPerParagraph ?? null),
    singleSentenceParagraph,
    dialogueOnOwnLine,
    protagonist,
    goldenFinger,
    references,
    premise,
    coreContract,
    createdAt: now,
    updatedAt: now,
  });

  await fs.writeFile(
    path.join(targetDir, '00-人物档案.md'),
    includeSample
      ? `# 人物档案\n\n## 主角\n\n### 林澈\n- 定位：底层数据分析师，意外得到能预判明日异常信息的旧终端。\n- 说话风格：「行，账算清楚就行。」\n- 核心信条：有仇当场报，打脸不过夜。\n\n## 反派\n\n### 赵宇\n- 定位：部门总监，抢功甩锅。\n- 说话风格：「年轻人吃亏是福。」\n`
      : `# 人物档案\n\n## 主角\n\n### 待定主角\n- 定位：${protagonist || '待补充'}\n- 金手指/核心优势：${goldenFinger || '待补充'}\n- 说话风格：\n- 核心目标：\n\n## 反派\n\n## 配角\n`,
    'utf8',
  );

  await fs.writeFile(
    path.join(targetDir, '01-大纲.md'),
    includeSample
      ? `# 大纲与设定词典\n\n## 核心契约\n${coreContract || '主角被抢功裁员后激活能看明天热搜的旧终端；铁律是每条热搜只能提前布局一次，代价是信息变动会反噬旧账；终局揭开旧终端源头并反制幕后资本；主打干脆反杀不隔夜憋屈。'}\n\n## 故事前提\n${premise || '主角在被裁员当晚拿到能提前看见 24 小时异常新闻的旧终端，以信息差破局逆袭。'}\n\n## 章节规划\n\n### 第 1 章：雨夜异变\n- 核心事件：被抢功裁员，旧终端零点重启刷出三条异常热搜。\n- 悬念钩子：第一条热搜指向明早的旧货街。\n\n### 第 2 章：第一桶金\n- 核心事件：主角提前布局捡漏，打脸势利前任与上司。\n- 悬念钩子：赵宇背后的资本浮出水面。\n`
      : `# 大纲与设定词典\n\n- 题材：${genre}${subGenre ? ` · ${subGenre}` : ''}\n- 目标读者：${audience} | 叙事视角：${pov} | 目标平台：${platform}\n\n## 核心契约\n${coreContract || '（公开北极星契约，每章 context:pack 自动带入；严禁写入后期反转剧透，只写总主旨、公开动机、已知规则与代价、舞台上限与禁区。）'}\n\n## 故事前提\n${premise || '待补充核心创意与卖点。'}\n\n## 金手指与核心规则\n- ${goldenFinger || '待补充'}\n\n## 设定词典\n| 名词 | 首次出现章 | 读者已知 | 计划揭示章 |\n| --- | --- | --- | --- |\n\n## 章节规划\n`,
    'utf8',
  );

  await fs.writeFile(
    path.join(targetDir, '03-文风基准.md'),
    `# 文风基准与红线\n\n- 绑定文风：**${style.name}**（\`${style.id}\`）\n- 目标读者：${audience} | 叙事视角：${pov} | 目标平台：${platform}\n- 节奏：${style.pacing}\n- 对话：${style.dialogueStyle}\n- 情绪：${style.emotionPolicy}\n- 章末钩子：${style.endingHook}\n- 单段建议上限：${style.paragraphRule?.maxCharsPerParagraph ?? 80} 字\n- 排版铁律：${singleSentenceParagraph ? '**严格一句一段**' : '短段落为主'}${dialogueOnOwnLine ? ' + **对话独立成行**' : ''}\n${references ? `\n## 参考作品与禁区\n${references}\n` : ''}\n## 全书红线\n- 严禁出现 AI 自述、占位符和模板化套话。\n- 关键道具、金额、时间节点必须与 \`06-硬数字与规则表.json\` 保持一致。\n- 锁定章节（\`locked: true\`）禁止 Agent 覆盖。\n\n## 校准段落\n（第 1 章定稿后，摘录 600–1000 字最佳语态段落放于此处，防跨章文风漂移。）\n`,
    'utf8',
  );

  const sampleChapters = [];
  if (includeSample) {
    const ch1Text = `# 第1章 雨夜异变\n\n会议室的门刚合上，林澈就听见里面传来赵宇的笑声。\n\n桌上那张确认单还摊着，签名栏被人模仿得七八分像。\n\n他嘴角勾起一抹弧度，眼神中闪过一丝冷意，顺手把领带夹摘了下来——其实抽屉里那枚袖扣也被赵宇顺走了。\n\n赵宇端着咖啡踱过来。\n\n“年轻人吃亏是福。”\n\n林澈没接话，拿起纸箱转身出门。\n\n窗外暴雨砸得玻璃发响，这一段故意写得很长用来演示手机竖屏模式下的超长段落预警效果。${'他走在雨里把每一笔账重新算了一遍，心里很清楚明早十点就是反击的时刻。'.repeat(2)}\n\n零点整，旧终端黑屏重启，屏幕上弹出三条红色标题。\n`;
    const ch2Text = `# 第2章 第一桶金\n\n清晨六点，林澈先到了旧货街拐角。\n\n他按着昨晚记下的特征，花了五百块拿下那枚不起眼的错版币。\n\n摊主盯着他看了两秒。\n\n“五百？”\n\n摊主咧嘴笑了一声。\n\n“行，算你识货。”\n\n刚走出巷口，手机震了一下。\n\n买家回话了。\n\n“七十万，现在过来验货。”\n`;
    await fs.writeFile(path.join(targetDir, '第0001章-雨夜异变.md'), ch1Text, 'utf8');
    await fs.writeFile(path.join(targetDir, '第0002章-第一桶金.md'), ch2Text, 'utf8');
    sampleChapters.push(
      {
        chapterNumber: 1,
        title: '雨夜异变',
        sceneTime: '第1天·雨夜',
        openingBridge: null,
        status: 'in_progress',
        locked: false,
        wordCount: ch1Text.replace(/\s+/g, '').length,
        wordCountPass: true,
        content_hash: sha256(ch1Text),
        filePath: '第0001章-雨夜异变.md',
        characters: ['林澈', '赵宇'],
        mustInclude: ['被抢功裁员', '旧终端零点重启刷出异常热搜'],
        mustAvoid: ['不剧透旧终端最终源头'],
        hook: '第一条热搜指向明早旧货街。',
      },
      {
        chapterNumber: 2,
        title: '第一桶金',
        sceneTime: '第2天·清晨',
        openingBridge: '紧接第1章零点旧终端弹出三条红色热搜，清晨直奔旧货街验证。',
        status: 'in_progress',
        locked: false,
        wordCount: ch2Text.replace(/\s+/g, '').length,
        wordCountPass: false,
        content_hash: sha256(ch2Text),
        filePath: '第0002章-第一桶金.md',
        characters: ['林澈'],
        mustInclude: ['五百元捡漏错版币', '买家报价七十万'],
        mustAvoid: ['不无代价跳过资金来源'],
        hook: '七十万买家背后的势力尚不明朗。',
      },
    );
  }

  await writeJsonAtomic(path.join(targetDir, '02-写作计划.json'), {
    novelName: title,
    title,
    genre,
    totalChapters: targetChapters,
    targetChapters,
    minWordsPerChapter,
    writingMode: 'serial',
    chapters: sampleChapters,
  });

  await writeJsonAtomic(path.join(targetDir, '04-伏笔账本.json'), {
    schemaVersion: 1,
    dormantThresholdChapters,
    items: includeSample
      ? [
          {
            id: 'fs_01',
            title: '旧终端凌晨重启的真实来源',
            plantedChapter: 1,
            lastMentionedChapter: 1,
            expectedResolveChapter: 30,
            status: 'open',
            notes: '全书主线核心暗线。',
            revealPlan: [
              { chapter: 1, stage: '暗埋', hint: '零点重启弹出三条红色异常标题', done: true },
              { chapter: 15, stage: '半露', hint: '发现信息变动会带来反噬代价', done: false },
              { chapter: 30, stage: '引爆', hint: '查明旧终端真正源头', done: false },
            ],
          },
          {
            id: 'fs_02',
            title: '赵宇偷走的确认单底稿',
            plantedChapter: 1,
            lastMentionedChapter: 1,
            expectedResolveChapter: 1,
            status: 'open',
            notes: '演示逾期提醒效果。',
          },
        ]
      : [],
  });

  await writeJsonAtomic(path.join(targetDir, '05-角色状态时间线.json'), {
    schemaVersion: 1,
    events: includeSample
      ? [
          {
            chapter: 1,
            character: '林澈',
            location: '城中村出租屋',
            status: '被裁员，激活旧终端',
            known_facts: ['旧终端零点刷新三条异常热搜'],
            inventory_or_money: '存款约 2.3 万',
          },
        ]
      : [],
  });

  await writeJsonAtomic(path.join(targetDir, '06-硬数字与规则表.json'), {
    schemaVersion: 1,
    canonicalTerms: includeSample
      ? [{ canonical: '领带夹', forbiddenAliases: ['袖扣'] }]
      : [],
    exitedCharacters: [],
    hardFacts: includeSample
      ? { currencyUnit: '人民币元', startingCash: '存款约 2.3 万', firstDealOffer: '70 万' }
      : {},
  });

  await writeJsonAtomic(path.join(targetDir, '07-人物关系账本.json'), {
    schemaVersion: 1,
    relationTypes: [
      'family', 'ally', 'partner', 'mentor', 'superior', 'subordinate',
      'rival', 'enemy', 'creditor', 'secret_link', 'member_of',
    ],
    relations: includeSample
      ? [
          {
            id: 'rel_linche_zhaoyu',
            from: '林澈',
            fromType: 'character',
            to: '赵宇',
            toType: 'character',
            directed: false,
            summary: '前下属与抢功上司，开局结下死仇',
            history: [
              {
                chapter: 1,
                relationType: 'enemy',
                label: '抢功结怨',
                attitude: 'hostile',
                strength: 4,
                visibility: 'public',
                triggerEventId: 'evt_layoff',
                evidence: '赵宇抢功并逼走林澈，林澈决心反击',
                status: 'active',
              },
            ],
          },
        ]
      : [],
  });

  await writeJsonAtomic(path.join(targetDir, '08-事件与案件账本.json'), {
    schemaVersion: 1,
    events: includeSample
      ? [
          {
            id: 'evt_layoff',
            title: '雨夜抢功裁员与旧终端重启',
            kind: 'turning_point',
            parentEventId: null,
            volume: 1,
            startChapter: 1,
            endChapter: 1,
            status: 'resolved',
            visibility: 'public',
            summary: '林澈被抢功裁员当晚激活旧终端，刷出三条异常热搜。',
            participants: [
              { name: '林澈', role: 'protagonist' },
              { name: '赵宇', role: 'antagonist' },
            ],
            factions: [],
            locations: ['城中村出租屋'],
            items: [],
            foreshadowIds: ['fs_01', 'fs_02'],
            causalLinks: [
              { targetId: 'evt_first_pot', type: 'leads_to', note: '第一条热搜指向旧货街' },
            ],
          },
          {
            id: 'evt_first_pot',
            title: '旧货街第一桶金',
            kind: 'incident',
            parentEventId: null,
            volume: 1,
            startChapter: 2,
            endChapter: 2,
            status: 'resolved',
            visibility: 'public',
            summary: '五百元捡漏错版币，买家开价七十万。',
            participants: [{ name: '林澈', role: 'protagonist' }],
            factions: [],
            locations: ['旧货街'],
            items: [],
            foreshadowIds: ['fs_01'],
            causalLinks: [],
          },
        ]
      : [],
  });

  await fs.writeFile(
    path.join(targetDir, '99-章节摘要.md'),
    includeSample
      ? `# 章节摘要\n\n## 第1章 雨夜异变\n林澈被总监赵宇抢功裁员，当晚旧终端重启并刷出三条红色热搜。林澈决定从第一条热搜入手反击。\n\n## 第2章 第一桶金\n林澈在旧货街花五百元捡漏错版币，买家报价七十万，完成启动资金积累。\n`
      : '# 章节摘要\n',
    'utf8',
  );

  await fs.writeFile(
    path.join(targetDir, 'wiki', 'index.md'),
    includeSample
      ? `# ${title} · Wiki 索引\n\n## 角色\n- [[林澈]]：主角，信息差破局者\n- [[赵宇]]：前期反派，部门总监\n`
      : `# ${title} · Wiki 索引\n\n（每定稿一章后，由 Agent 执行 Ingest 更新此索引与实体页。）\n`,
    'utf8',
  );
  await fs.writeFile(
    path.join(targetDir, 'wiki', 'log.md'),
    `# Wiki 变更日志\n\n- ${now.slice(0, 10)} 初始化作品 Wiki。\n`,
    'utf8',
  );
  if (includeSample) {
    await fs.writeFile(
      path.join(targetDir, 'wiki', 'characters', '林澈.md'),
      `---\nchapter: 1\n---\n# 林澈\n\n- 身份：前数据分析师\n- 关键关联：[[赵宇]]\n- 现状：第 1 章激活旧终端，第 2 章拿下第一桶金。\n`,
      'utf8',
    );
    await fs.writeFile(
      path.join(targetDir, 'wiki', 'characters', '赵宇.md'),
      `---\nchapter: 1\n---\n# 赵宇\n\n- 身份：部门总监（前期反派）\n- 关键关联：[[林澈]]\n- 现状：第 1 章抢功并逼走林澈，背后资本线待揭晓。\n`,
      'utf8',
    );
  }

  await writeJsonAtomic(path.join(targetDir, 'inbox.json'), {
    schemaVersion: 1,
    tasks: includeSample
      ? [
          {
            id: `task_${Date.now()}`,
            type: 'revise_chapter',
            chapterNumber: 1,
            prompt: '根据质检报告去掉 AI 套话、统一“领带夹”、拆分超长段落。',
            status: 'pending',
            createdAt: now,
          },
        ]
      : [],
  });

  await writeJsonAtomic(path.join(targetDir, 'dialogues.json'), {
    schemaVersion: 1,
    threads: includeSample
      ? [
          {
            id: `th_${Date.now()}`,
            title: '第 1 章结尾钩子力度够不够？',
            chapterNumber: 1,
            excerpt: '零点整，旧终端黑屏重启，屏幕上弹出三条红色标题。',
            status: 'open',
            createdAt: now,
            updatedAt: now,
            messages: [
              {
                id: `msg_${Date.now()}`,
                role: 'user',
                author: '作者',
                content: '这里直接甩三条红色标题，要不要顺手露第一条热搜内容吊胃口？',
                status: 'unread',
                createdAt: now,
              },
            ],
          },
        ]
      : [],
  });

  return { title, path: targetDir, styleId: style.id, includeSample };
}

export async function saveChapterSnapshot(projectDir, chapterNumber, content) {
  const snapDir = path.join(projectDir, 'reviews', '.snapshots');
  await fs.mkdir(snapDir, { recursive: true });
  const snapPath = path.join(snapDir, `ch${String(chapterNumber).padStart(4, '0')}.prev.md`);
  await fs.writeFile(snapPath, content, 'utf8');
  return snapPath;
}

function lcsBacktrack(a, b, maxCells) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const m = midA.length;
  const n = midB.length;
  const ops = [];
  for (let i = 0; i < start; i += 1) ops.push({ kind: 'same', ai: i, bi: i });
  if (m === 0 && n === 0) {
    // identical
  } else if (m === 0) {
    for (let j = 0; j < n; j += 1) ops.push({ kind: 'add', bi: start + j });
  } else if (n === 0) {
    for (let i = 0; i < m; i += 1) ops.push({ kind: 'del', ai: start + i });
  } else if (m * n > maxCells) {
    // 极端大文本降级：避免 DP 表内存飙升
    const k = Math.max(m, n);
    for (let i = 0; i < k; i += 1) {
      if (i < m && i < n && midA[i] === midB[i]) {
        ops.push({ kind: 'same', ai: start + i, bi: start + i });
      } else {
        if (i < m) ops.push({ kind: 'del', ai: start + i });
        if (i < n) ops.push({ kind: 'add', bi: start + i });
      }
    }
  } else {
    const stride = n + 1;
    const dp = new Uint32Array((m + 1) * stride);
    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOff = i * stride;
      const nextOff = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) dp[rowOff + j] = dp[nextOff + j + 1] + 1;
        else dp[rowOff + j] = dp[nextOff + j] >= dp[rowOff + j + 1] ? dp[nextOff + j] : dp[rowOff + j + 1];
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ kind: 'same', ai: start + i, bi: start + j });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        ops.push({ kind: 'del', ai: start + i });
        i += 1;
      } else {
        ops.push({ kind: 'add', bi: start + j });
        j += 1;
      }
    }
    while (i < m) { ops.push({ kind: 'del', ai: start + i }); i += 1; }
    while (j < n) { ops.push({ kind: 'add', bi: start + j }); j += 1; }
  }
  for (let i = 0; i < a.length - endA; i += 1) {
    ops.push({ kind: 'same', ai: endA + i, bi: endB + i });
  }
  return ops;
}

function pushSeg(arr, kind, ch) {
  if (!ch) return;
  const last = arr[arr.length - 1];
  if (last && last.kind === kind) last.text += ch;
  else arr.push({ kind, text: ch });
}

function buildInlineSegments(oldStr, newStr) {
  const a = Array.from(String(oldStr ?? ''));
  const b = Array.from(String(newStr ?? ''));
  if (!a.length && !b.length) return { oldSegs: [], newSegs: [] };
  if (a.length > 400 || b.length > 400 || a.length * b.length > 16000) {
    return {
      oldSegs: a.length ? [{ kind: 'del', text: oldStr }] : [],
      newSegs: b.length ? [{ kind: 'add', text: newStr }] : [],
    };
  }
  const ops = lcsBacktrack(a, b, 16000);
  const oldSegs = [];
  const newSegs = [];
  for (const op of ops) {
    if (op.kind === 'same') {
      pushSeg(oldSegs, 'same', a[op.ai]);
      pushSeg(newSegs, 'same', b[op.bi]);
    } else if (op.kind === 'del') {
      pushSeg(oldSegs, 'del', a[op.ai]);
    } else {
      pushSeg(newSegs, 'add', b[op.bi]);
    }
  }
  return { oldSegs, newSegs };
}

const netCharLen = (str) => String(str ?? '').replace(/\s+/g, '').length;

export function buildLineDiff(beforeText, afterText) {
  const a = String(beforeText ?? '').replace(/\r\n?/g, '\n').split('\n');
  const b = String(afterText ?? '').replace(/\r\n?/g, '\n').split('\n');
  const ops = lcsBacktrack(a, b, 120000);

  const rows = [];
  const pairs = [];
  let addedWords = 0;
  let removedWords = 0;
  let changedLines = 0;
  let changeBlocks = 0;

  let i = 0;
  while (i < ops.length) {
    const op = ops[i];
    if (op.kind === 'same') {
      const text = b[op.bi] ?? '';
      rows.push({ kind: 'same', line: op.bi + 1, oldLine: op.ai + 1, newLine: op.bi + 1, text });
      pairs.push({
        kind: 'same',
        left: { line: op.ai + 1, text, segments: null },
        right: { line: op.bi + 1, text, segments: null },
      });
      i += 1;
      continue;
    }

    changeBlocks += 1;
    const dels = [];
    const adds = [];
    while (i < ops.length && ops[i].kind !== 'same') {
      if (ops[i].kind === 'del') dels.push(ops[i].ai);
      else adds.push(ops[i].bi);
      i += 1;
    }
    changedLines += Math.max(dels.length, adds.length);

    const pairedCount = Math.min(dels.length, adds.length);
    const delSegsList = [];
    const addSegsList = [];
    for (let k = 0; k < pairedCount; k += 1) {
      const { oldSegs, newSegs } = buildInlineSegments(a[dels[k]], b[adds[k]]);
      delSegsList.push(oldSegs);
      addSegsList.push(newSegs);
    }

    for (let k = 0; k < dels.length; k += 1) {
      const text = a[dels[k]] ?? '';
      const segs = delSegsList[k] || null;
      removedWords += segs
        ? segs.filter((s) => s.kind === 'del').reduce((sum, s) => sum + netCharLen(s.text), 0)
        : netCharLen(text);
      rows.push({
        kind: 'del',
        line: dels[k] + 1,
        oldLine: dels[k] + 1,
        newLine: null,
        text,
        segments: segs,
      });
    }
    for (let k = 0; k < adds.length; k += 1) {
      const text = b[adds[k]] ?? '';
      const segs = addSegsList[k] || null;
      addedWords += segs
        ? segs.filter((s) => s.kind === 'add').reduce((sum, s) => sum + netCharLen(s.text), 0)
        : netCharLen(text);
      rows.push({
        kind: 'add',
        line: adds[k] + 1,
        oldLine: null,
        newLine: adds[k] + 1,
        text,
        segments: segs,
      });
    }

    const pairMax = Math.max(dels.length, adds.length);
    for (let k = 0; k < pairMax; k += 1) {
      const hasL = k < dels.length;
      const hasR = k < adds.length;
      pairs.push({
        kind: hasL && hasR ? 'mod' : (hasL ? 'del' : 'add'),
        left: hasL ? { line: dels[k] + 1, text: a[dels[k]] ?? '', segments: delSegsList[k] || null } : null,
        right: hasR ? { line: adds[k] + 1, text: b[adds[k]] ?? '', segments: addSegsList[k] || null } : null,
      });
    }
  }

  return { changedLines, changeBlocks, addedWords, removedWords, rows, pairs };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const title = positional[0] || flags.title;
  if (!title) {
    console.error('用法：node studio_project.mjs <书名> [--workspace ./books] [--genre 都市脑洞] [--style fanqie-fast-payoff] [--audience 男频] [--pov 第三人称有限] [--platform 番茄] [--chapters 100] [--words 2000] [--premise "..."] [--sample]');
    process.exit(2);
  }
  try {
    const workspace = path.resolve(typeof flags.workspace === 'string' ? flags.workspace : path.join(REPO_ROOT, 'books'));
    const created = await createBookProject(workspace, {
      title,
      genre: typeof flags.genre === 'string' ? flags.genre : undefined,
      subGenre: typeof flags['sub-genre'] === 'string' ? flags['sub-genre'] : undefined,
      audience: typeof flags.audience === 'string' ? flags.audience : undefined,
      pov: typeof flags.pov === 'string' ? flags.pov : undefined,
      platform: typeof flags.platform === 'string' ? flags.platform : undefined,
      styleId: typeof flags.style === 'string' ? flags.style : undefined,
      targetChapters: flags.chapters ? Number(flags.chapters) : undefined,
      minWordsPerChapter: flags.words ? Number(flags.words) : undefined,
      dormantThresholdChapters: flags.dormant ? Number(flags.dormant) : undefined,
      premise: typeof flags.premise === 'string' ? flags.premise : undefined,
      includeSample: Boolean(flags.sample),
    });
    console.log(JSON.stringify(created, null, 2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
