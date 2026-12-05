/**
 * 缺口挖掘助手 · 规则分析引擎
 *
 * 纯函数模块：不访问 DOM、不做网络请求、不使用随机数。
 * 可被 Node 直接 import，也可被浏览器 ES module 引用。
 *
 * 主要导出：
 *   Constants / analyzeCorpus / parseTxt / parseCsv / parseJson / parseFiles
 *   toMarkdown / computeHash / llm
 */

export const CODE_VERSION = '0.2';
export const ALGORITHM_VERSION = '1.0.0';
export const LEXICON_VERSION = '1.0';

export const Constants = Object.freeze({
  codeVersion: CODE_VERSION,
  algorithmVersion: ALGORITHM_VERSION,
  lexiconVersion: LEXICON_VERSION,
  maxPapers: 200,
  maxCharsPerPaper: 80000,
  maxFileBytes: 10 * 1024 * 1024,
  minRow: 3,
  minCol: 3,
  thinRatio: 0.5,
  minConflictConfidence: 0.62,
  minConflictPapersPerSide: 2,
  conditionalJaccard: 0.2,
  maxGaps: 12,
  maxSuggestions: 6,
  maxEvidencePerTag: 2,
  maxGapEvidence: 4,
  recentWindow: 2,
  momentumRising: 0.6,
  momentumDeclining: 0.3,
  scoreWeights: Object.freeze({ deficit: 0.35, support: 0.25, conflict: 0.20, trend: 0.10, feasibility: 0.10 }),
});

const TOPIC_LABELS = {
  genAI: '生成式AI',
  industrialRobot: '工业机器人',
  automation: '自动化',
  digitalTech: '数字技术',
  AItech: '人工智能',
};

const METHOD_LABELS = {
  DID: '双重差分',
  IV: '工具变量',
  RCT: '随机对照',
  panel: '面板数据',
  textML: '文本/机器学习',
  theory: '理论模型',
  survey: '问卷/调查',
  case: '案例研究',
};

const REGION_LABELS = { China: '中国', US: '美国', Europe: '欧洲', global: '全球' };
const OBJECT_LABELS = {
  manufacturing: '制造业',
  service: '服务业',
  platform: '平台',
  graduates: '毕业生',
  women: '女性',
  rural: '农村',
  lowSkill: '低技能',
  firms: '企业',
  cities: '城市',
  health: '健康',
};
const OUTCOME_LABELS = {
  employment: '就业',
  wage: '工资',
  incomeShare: '劳动收入份额',
  skillPremium: '技能溢价',
  genderGap: '性别差距',
  productivity: '生产率',
  laborHours: '劳动时长',
  health: '健康',
  firmExit: '企业退出',
};
const PERIOD_LABELS = { preGenAI: '生成式AI前', genAIEra: '生成式AI时代' };

const DIMENSION_LABELS = {
  method: '方法',
  region: '地区',
  object: '对象',
  period: '时期',
};

/** 受控词表 v1.0（PRD 附录 C） */
export const LEXICON = Object.freeze({
  topics: [
    {
      value: 'genAI', label: TOPIC_LABELS.genAI, priority: 1,
      aliases: ['生成式人工智能', '生成式AI', '生成式', '大语言模型', '大模型',
        'generative AI', 'GenAI', 'large language model', 'LLM', 'ChatGPT'],
    },
    {
      value: 'industrialRobot', label: TOPIC_LABELS.industrialRobot, priority: 2,
      aliases: ['工业机器人', '机器人应用', '机器人', 'industrial robot', 'robot'],
    },
    {
      value: 'automation', label: TOPIC_LABELS.automation, priority: 3,
      aliases: ['自动化', '智能制造', '智能工厂', 'automation', 'smart manufacturing'],
    },
    {
      value: 'digitalTech', label: TOPIC_LABELS.digitalTech, priority: 4,
      aliases: ['数字技术', '数字经济', '数字化转型', 'digital technology', 'digital economy', 'digital transformation'],
    },
    {
      value: 'AItech', label: TOPIC_LABELS.AItech, priority: 5,
      aliases: ['人工智能', 'artificial intelligence', 'AI'],
    },
  ],
  methods: [
    { value: 'DID', label: METHOD_LABELS.DID, aliases: ['双重差分', 'DID', 'difference-in-differences', 'difference in differences'] },
    { value: 'IV', label: METHOD_LABELS.IV, aliases: ['工具变量', 'instrumental variable', 'IV'] },
    { value: 'RCT', label: METHOD_LABELS.RCT, aliases: ['随机对照', 'RCT', 'randomized', 'randomised'] },
    { value: 'panel', label: METHOD_LABELS.panel, aliases: ['面板数据', '面板', 'panel data', '固定效应'] },
    { value: 'textML', label: METHOD_LABELS.textML, aliases: ['文本分析', '文本挖掘', '机器学习', 'machine learning', 'BERT', '自然语言处理'] },
    { value: 'theory', label: METHOD_LABELS.theory, aliases: ['理论模型', '理论分析', '任务模型', '一般均衡', 'theoretical model'] },
    { value: 'survey', label: METHOD_LABELS.survey, aliases: ['问卷调查', '问卷', '调查数据', 'survey'] },
    { value: 'case', label: METHOD_LABELS.case, aliases: ['案例研究', '案例分析', 'case study'] },
  ],
  regions: [
    { value: 'China', label: REGION_LABELS.China, aliases: ['中国', '我国', '中国企业', 'Chinese', 'China'] },
    { value: 'US', label: REGION_LABELS.US, aliases: ['美国', 'United States', 'U.S.', 'US'] },
    { value: 'Europe', label: REGION_LABELS.Europe, aliases: ['欧洲', 'Europe'] },
    { value: 'global', label: REGION_LABELS.global, aliases: ['全球', '跨国', '世界各国', 'cross-country', 'global'] },
  ],
  objects: [
    { value: 'manufacturing', label: OBJECT_LABELS.manufacturing, aliases: ['制造业', 'manufacturing'] },
    { value: 'service', label: OBJECT_LABELS.service, aliases: ['服务业', 'service'] },
    { value: 'platform', label: OBJECT_LABELS.platform, aliases: ['平台', 'platform'] },
    { value: 'graduates', label: OBJECT_LABELS.graduates, aliases: ['毕业生', '大学生', '高校', 'graduate', 'college'] },
    { value: 'women', label: OBJECT_LABELS.women, aliases: ['女性', '性别', 'gender', 'women'] },
    { value: 'rural', label: OBJECT_LABELS.rural, aliases: ['农村', '农户', 'rural'] },
    { value: 'lowSkill', label: OBJECT_LABELS.lowSkill, aliases: ['低技能', 'low-skill', 'low skill'] },
    { value: 'firms', label: OBJECT_LABELS.firms, aliases: ['企业', '上市公司', 'firm'] },
    { value: 'cities', label: OBJECT_LABELS.cities, aliases: ['城市', 'cities', 'urban'] },
    { value: 'health', label: OBJECT_LABELS.health, aliases: ['健康', 'health'] },
  ],
  outcomes: [
    { value: 'employment', label: OUTCOME_LABELS.employment, aliases: ['就业', '劳动力需求', '岗位', 'employment'] },
    { value: 'wage', label: OUTCOME_LABELS.wage, aliases: ['工资', '薪资', '薪酬', 'wage', 'earning', 'pay'] },
    { value: 'incomeShare', label: OUTCOME_LABELS.incomeShare, aliases: ['劳动收入份额', '收入份额', 'income share'] },
    { value: 'skillPremium', label: OUTCOME_LABELS.skillPremium, aliases: ['技能溢价', '技能回报', 'skill premium'] },
    { value: 'genderGap', label: OUTCOME_LABELS.genderGap, aliases: ['性别差距', '性别差异', 'gender gap'] },
    { value: 'productivity', label: OUTCOME_LABELS.productivity, aliases: ['生产率', 'productivity'] },
    { value: 'laborHours', label: OUTCOME_LABELS.laborHours, aliases: ['劳动时长', '工时', 'labor hours', 'working hours'] },
    { value: 'health', label: OUTCOME_LABELS.health, aliases: ['健康', 'health'] },
    { value: 'firmExit', label: OUTCOME_LABELS.firmExit, aliases: ['企业退出', '退出市场', 'firm exit'] },
  ],
  period: [
    { value: 'preGenAI', label: PERIOD_LABELS.preGenAI, rule: 'year < 2022' },
    { value: 'genAIEra', label: PERIOD_LABELS.genAIEra, rule: 'year >= 2022' },
  ],
  polarity: {
    positive: ['提高', '提升', '增加', '促进', '上升', '改善', '增强', '正向', '加剧', '扩大',
      'increase', 'raise', 'improve', 'boost', 'higher', 'gain', 'positive'],
    negative: ['降低', '减少', '下降', '抑制', '负向', '削弱', '缩小', '恶化',
      'decrease', 'reduce', 'lower', 'decline', 'harm', 'negative'],
    zero: ['无显著', '不显著', '没有显著', '未发现', '影响有限',
      'no significant', 'not significant', 'no effect', 'insignificant'],
    negation: ['不', '未', '没有', '无', 'not', 'no', 'without'],
    exclude: ['建议', '规划', '应当', '应该', '预计', '可能', '或许', '政策', '纲要', '文件',
      'policy', 'should', 'likely', 'might', 'plan', 'proposal', 'recommend'],
  },
});

/* ------------------------------------------------------------------ */
/* 基础工具                                                           */
/* ------------------------------------------------------------------ */

const CJK_RE = /[㐀-鿿豈-﫿]/;
const ASCII_RE = /^[\x00-\x7F]+$/;

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function round(n, digits = 4) {
  const f = Math.pow(10, digits);
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
}

function cleanText(value) {
  if (value == null) return '';
  return String(value).replace(/\u0000/g, '').replace(/\r\n?/g, '\n');
}

/** 保留原始换行（CRLF）的字段清洗：证据偏移必须与原始字段一致。 */
function cleanFieldText(value) {
  if (value == null) return '';
  return String(value).replace(/\u0000/g, '');
}

function trimTo(value, max) {
  const s = cleanFieldText(value);
  return s.length > max ? s.slice(0, max) : s;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 匹配用规范化：不用于展示，不影响原文偏移。 */
export function normalizeForMatch(value) {
  let s = cleanText(value);
  try { s = s.normalize('NFKC'); } catch (_) { /* ignore */ }
  s = s.replace(/[​-‏‪-‮﻿]/g, '');
  s = s.toLowerCase();
  s = s.replace(/([一-龥])\s+(?=[一-龥])/g, '$1');
  s = s.replace(/[ \t]+/g, ' ');
  return s;
}

const ASCII_ALIAS_RE = new Map();

function asciiAliasRegex(alias) {
  const key = alias.toLowerCase();
  if (ASCII_ALIAS_RE.has(key)) return ASCII_ALIAS_RE.get(key);
  const body = escapeRegExp(key).replace(/ /g, '\\s+');
  const re = new RegExp(`(^|[^a-z0-9])(?:${body})(?![a-z0-9])`, 'gi');
  ASCII_ALIAS_RE.set(key, re);
  return re;
}

/** haystack 必须已经过 normalizeForMatch。 */
function findAliasPositionsNormalized(hay, alias) {
  const raw = cleanText(alias).trim();
  if (!hay || !raw) return [];
  const a = raw.toLowerCase();
  if (ASCII_RE.test(raw)) {
    const re = asciiAliasRegex(a);
    re.lastIndex = 0;
    const positions = [];
    let m;
    while ((m = re.exec(hay)) !== null) {
      positions.push(m.index + (m[1] ? m[1].length : 0));
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
    return positions;
  }
  const positions = [];
  let from = 0;
  while (from <= hay.length) {
    const idx = hay.indexOf(a, from);
    if (idx < 0) break;
    positions.push(idx);
    from = idx + Math.max(1, a.length);
  }
  return positions;
}

/**
 * 返回别名在文本中的起始位置（已规范化文本的坐标）。
 * 英文别名加词边界；中文别名按字面包含；大小写不敏感。
 */
export function findAliasPositions(haystack, alias) {
  return findAliasPositionsNormalized(normalizeForMatch(haystack), alias);
}

function containsAliasNormalized(hay, alias) {
  return findAliasPositionsNormalized(hay, alias).length > 0;
}

function containsAnyNormalized(hay, aliases) {
  for (const a of aliases) {
    if (containsAliasNormalized(hay, a)) return true;
  }
  return false;
}

function splitSentences(text) {
  const s = cleanFieldText(text);
  const out = [];
  let start = 0;
  const push = (a, b) => {
    let x = a, y = b;
    while (x < y && /\s/.test(s[x])) x += 1;
    while (y > x && /\s/.test(s[y - 1])) y -= 1;
    if (y > x) out.push({ text: s.slice(x, y), start: x, end: y });
  };
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    let cut = false;
    if ('。！？!?；;\n'.includes(ch)) {
      cut = true;
    } else if (ch === '.' && i + 2 < s.length && /\s/.test(s[i + 1])) {
      let j = i + 1;
      while (j < s.length && /\s/.test(s[j])) j += 1;
      if (/[A-Z一-鿿]/.test(s[j])) cut = true;
    }
    if (cut) {
      push(start, i + 1);
      start = i + 1;
    }
  }
  push(start, s.length);
  return out;
}

function splitClauses(text) {
  const s = cleanFieldText(text);
  const re = /(?:，|,|、|；|;|然而|但是|但|\bwhile\b|\bhowever\b|\bwhereas\b|\bbut\b)/gi;
  const out = [];
  let last = 0;
  const push = (a, b) => {
    let x = a, y = b;
    while (x < y && /\s/.test(s[x])) x += 1;
    while (y > x && /\s/.test(s[y - 1])) y -= 1;
    if (y > x) out.push({ text: s.slice(x, y), start: x, end: y });
  };
  let m;
  while ((m = re.exec(s)) !== null) {
    push(last, m.index);
    last = m.index + m[0].length;
    if (m.index === re.lastIndex) re.lastIndex += 1;
  }
  push(last, s.length);
  return out;
}

/**
 * 预计算字段、句子与子句的规范化文本，避免对同一句子重复 normalize。
 */
function preparePaperText(paper) {
  const fields = ['title', 'abstract', 'fulltext_excerpt'];
  const out = [];
  for (const field of fields) {
    const text = cleanFieldText(paper[field]);
    if (!text) continue;
    const fieldRank = field === 'abstract' ? 0 : (field === 'fulltext_excerpt' ? 1 : 2);
    const sentences = splitSentences(text).map(sent => ({
      ...sent,
      norm: normalizeForMatch(sent.text),
      clauses: splitClauses(sent.text).map(c => ({ ...c, norm: normalizeForMatch(c.text) })),
    }));
    out.push({ field, fieldRank, sentences });
  }
  return out;
}

function bestSentenceEvidencePrepared(prepared, def, maxEvidence) {
  const candidates = [];
  for (const block of prepared) {
    for (const sent of block.sentences) {
      let hits = 0;
      for (const alias of def.aliases) hits += findAliasPositionsNormalized(sent.norm, alias).length;
      if (!hits) continue;
      const density = hits / Math.max(20, sent.text.length);
      candidates.push({
        field: block.field,
        sentence: sent.text,
        start: sent.start,
        end: sent.end,
        density,
        fieldRank: block.fieldRank,
        hits,
      });
    }
  }
  if (!candidates.length) return [];
  candidates.sort((a, b) =>
    (b.density - a.density) ||
    (b.hits - a.hits) ||
    (a.fieldRank - b.fieldRank) ||
    (a.start - b.start));
  const out = [];
  const seen = new Set();
  for (const c of candidates) {
    const key = `${c.field}|${c.sentence}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ field: c.field, sentence: c.sentence, start: c.start, end: c.end });
    if (out.length >= maxEvidence) break;
  }
  return out;
}

function tagPaper(paper) {
  const prepared = preparePaperText(paper);
  const dims = { topic: [], method: [], region: [], object: [], outcome: [] };
  const groups = [
    ['method', LEXICON.methods],
    ['region', LEXICON.regions],
    ['object', LEXICON.objects],
    ['outcome', LEXICON.outcomes],
  ];
  for (const [dim, defs] of groups) {
    for (const def of defs) {
      const ev = bestSentenceEvidencePrepared(prepared, def, Constants.maxEvidencePerTag);
      if (ev.length) dims[dim].push({ value: def.value, label: def.label, evidence: ev });
    }
  }
  const sortedTopics = LEXICON.topics.slice().sort((a, b) => a.priority - b.priority);
  let topic = null;
  for (const def of sortedTopics) {
    const ev = bestSentenceEvidencePrepared(prepared, def, Constants.maxEvidencePerTag);
    if (ev.length) {
      topic = { value: def.value, label: def.label, evidence: ev };
      break;
    }
  }
  if (topic) dims.topic.push(topic);
  return { dims, topic, prepared };
}

function periodOf(paper) {
  const year = parseYear(paper.year);
  if (!year) return null;
  return year < 2022 ? 'preGenAI' : 'genAIEra';
}

function parseYear(value) {
  const s = cleanText(value).trim();
  const m = s.match(/(?:19|20)\d{2}/);
  if (!m) return null;
  const n = Number(m[0]);
  return n >= 1900 && n <= 2100 ? n : null;
}

/* ------------------------------------------------------------------ */
/* 哈希与确定性                                                       */
/* ------------------------------------------------------------------ */

/** FNV-1a 32 位，返回 8 位小写十六进制。 */
export function computeHash(text) {
  let h = 0x811c9dc5;
  const s = cleanText(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function corpusCanonical(papers) {
  return papers
    .slice()
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map(p => [p.id, p.title, p.year, p.lang, p.quality, p.abstract, p.fulltext_excerpt].join('\u0001'))
    .join('\u0002');
}

/* ------------------------------------------------------------------ */
/* 导入解析                                                           */
/* ------------------------------------------------------------------ */

function detectLang(text) {
  const s = cleanText(text);
  const cjk = (s.match(/[㐀-鿿]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (cjk === 0 && latin === 0) return 'zh';
  return cjk >= 10 && cjk >= latin * 0.15 ? 'zh' : (latin > 0 ? 'en' : 'zh');
}

function normalizeYear(value) {
  const y = parseYear(value);
  return y ? String(y) : '';
}

function makePaper(raw, fallbackId) {
  const title = trimTo(raw.title, 400).trim();
  // abstract / fulltext_excerpt 保留原始换行，证据 start/end 才能与原始字段对齐。
  const abstract = trimTo(raw.abstract, 200000);
  const excerpt = trimTo(raw.fulltext_excerpt, 200000);
  const year = normalizeYear(raw.year);
  const abstractTrimmed = abstract.trim();
  let quality = raw.quality;
  if (!['ok', 'partial', 'missing', 'needs_review'].includes(quality)) {
    quality = abstractTrimmed ? (abstractTrimmed.length < 30 ? 'partial' : 'ok') : 'missing';
  }
  const id = cleanText(raw.id).trim() || fallbackId;
  return {
    id,
    title: title || `未命名文献 ${fallbackId}`,
    authors: trimTo(raw.authors, 600).trim(),
    year,
    venue: trimTo(raw.venue, 400).trim(),
    abstract,
    fulltext_excerpt: excerpt,
    source_file: cleanText(raw.source_file).trim(),
    lang: ['zh', 'en'].includes(raw.lang) ? raw.lang : detectLang(`${title} ${abstract}`),
    quality,
    duplicateOf: raw.duplicateOf ? cleanText(raw.duplicateOf) : null,
  };
}

const META_RE = {
  title: /^\s*(?:标题|题目|title)\s*[:：]\s*(.*)$/i,
  authors: /^\s*(?:作者|authors?)\s*[:：]\s*(.*)$/i,
  year: /^\s*(?:年份|year)\s*[:：]\s*(.*)$/i,
};

function parseTxtBlock(block, index, options) {
  const warnings = [];
  const lines = block.split('\n');
  const meta = { title: '', authors: '', year: '' };
  const remaining = [];
  lines.forEach((line, i) => {
    if (i < 8) {
      for (const key of ['title', 'authors', 'year']) {
        const m = line.match(META_RE[key]);
        if (m) {
          if (!meta[key]) meta[key] = m[1].trim();
          return;
        }
      }
    }
    remaining.push(line);
  });
  let title = meta.title;
  if (!title) {
    const firstIndex = remaining.findIndex(l => l.trim());
    if (firstIndex >= 0) {
      const first = remaining[firstIndex].trim();
      if (first.length <= 120) title = first;
      remaining.splice(firstIndex, 1);
    }
  }
  if (!title) title = `未命名文献 ${(options.startIndex || 0) + index + 1}`;
  const abstract = remaining.join('\n').trim();
  if (abstract && abstract.length < 30) warnings.push(`第 ${index + 1} 篇摘要少于 30 字，标记为部分摘要。`);
  const paper = makePaper({
    title,
    authors: meta.authors,
    year: meta.year,
    abstract,
    quality: abstract ? (abstract.length < 30 ? 'partial' : 'ok') : 'missing',
    source_file: options.sourceFile || '',
  }, `P${(options.startIndex || 0) + index + 1}`);
  paper.idIsAuto = true;
  return { paper, warnings };
}

export function parseTxt(text, options = {}) {
  const errors = [];
  const warnings = [];
  const src = cleanText(text).replace(/^﻿/, '');
  if (!src.trim()) {
    return { papers: [], errors: ['未检测到内容'], warnings, empty: true };
  }
  const lines = src.split('\n');
  const blocks = [];
  let current = [];
  let emptyBlocks = 0;
  const flush = () => {
    const joined = current.join('\n').trim();
    if (joined) blocks.push(joined);
    else if (current.length) emptyBlocks += 1;
    current = [];
  };
  for (const line of lines) {
    if (/^\s*(?:-{3,}|={3,})\s*$/.test(line)) flush();
    else current.push(line);
  }
  flush();
  if (emptyBlocks) warnings.push(`跳过 ${emptyBlocks} 个空块。`);
  if (!blocks.length) {
    return { papers: [], errors: ['未检测到可用文献内容'], warnings, empty: true };
  }
  const papers = [];
  blocks.forEach((block, i) => {
    const res = parseTxtBlock(block, i, options);
    papers.push(res.paper);
    warnings.push(...res.warnings);
  });
  return { papers, errors, warnings, empty: false };
}

/** 解析 CSV（BOM/CRLF/引号内逗号与换行）。 */
export function parseCsv(text, options = {}) {
  const errors = [];
  const warnings = [];
  let src = cleanText(text).replace(/^﻿/, '');
  if (!src.trim()) return { papers: [], errors: ['CSV 文件为空'], warnings, empty: true };
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      inQuotes = true;
      field = '';
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // CRLF: 忽略 \r
    } else if (ch === '\n') {
      row.push(field);
      rows.push({ cells: row, line: rowStartLine });
      row = [];
      field = '';
      line += 1;
      rowStartLine = line;
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some(c => c.trim())) rows.push({ cells: row, line: rowStartLine });
  if (inQuotes) warnings.push('CSV 存在未闭合的引号，已按文件末尾闭合。');
  if (!rows.length) return { papers: [], errors: ['CSV 没有有效行'], warnings, empty: true };
  const header = rows.shift().cells.map(h => h.replace(/^﻿/, '').trim().toLowerCase());
  const titleIdx = header.indexOf('title');
  if (titleIdx < 0) {
    return { papers: [], errors: ['CSV 缺少必填表头 title'], warnings, fatal: true };
  }
  const idx = {
    abstract: header.indexOf('abstract'),
    authors: header.indexOf('authors'),
    year: header.indexOf('year'),
    id: header.indexOf('id'),
  };
  const papers = [];
  rows.forEach((r, i) => {
    const cells = r.cells;
    if (cells.every(c => !c.trim())) return;
    const title = cleanText(cells[titleIdx]).trim();
    if (!title) {
      errors.push(`第 ${r.line} 行缺少 title，已跳过`);
      return;
    }
    const get = (key) => (idx[key] >= 0 ? cleanText(cells[idx[key]]).trim() : '');
    const explicitId = get('id');
    const paper = makePaper({
      title,
      abstract: get('abstract'),
      authors: get('authors'),
      year: get('year'),
      id: explicitId,
      source_file: options.sourceFile || '',
    }, `C${i + 1}`);
    paper.idIsAuto = !explicitId;
    papers.push(paper);
  });
  if (!papers.length && !errors.length) errors.push('CSV 没有包含 title 的数据行');
  return { papers, errors, warnings, empty: false };
}

export function parseJson(text, options = {}) {
  const errors = [];
  const warnings = [];
  const src = cleanText(text).replace(/^﻿/, '');
  if (!src.trim()) return { papers: [], errors: ['JSON 文件为空'], warnings, empty: true };
  let data;
  try {
    data = JSON.parse(src);
  } catch (err) {
    return { papers: [], errors: [`JSON 解析失败：${err.message}`], warnings, fatal: true };
  }
  let list;
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.papers)) list = data.papers;
  else return { papers: [], errors: ['JSON 需为数组或包含 papers 数组的对象'], warnings, fatal: true };
  if (!list.length) {
    errors.push('JSON 中没有任何文献');
    return { papers: [], errors, warnings, empty: true };
  }
  const papers = [];
  list.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`第 ${i + 1} 项不是对象，已跳过`);
      return;
    }
    if (typeof item.title !== 'string' || !item.title.trim()) {
      errors.push(`第 ${i + 1} 项缺少 title（字符串），已跳过`);
      return;
    }
    const badOptional = ['abstract', 'authors', 'year', 'id', 'fulltext_excerpt', 'venue', 'lang', 'quality']
      .find(k => item[k] != null && typeof item[k] !== 'string' && k !== 'year');
    if (badOptional) {
      errors.push(`第 ${i + 1} 项字段 ${badOptional} 类型错误，已跳过`);
      return;
    }
    if (item.year != null && typeof item.year !== 'string' && typeof item.year !== 'number') {
      errors.push(`第 ${i + 1} 项字段 year 类型错误，已跳过`);
      return;
    }
    const paper = makePaper({
      title: item.title,
      abstract: item.abstract || '',
      authors: item.authors || '',
      year: item.year == null ? '' : String(item.year),
      id: item.id || '',
      venue: item.venue || '',
      fulltext_excerpt: item.fulltext_excerpt || '',
      source_file: item.source_file || options.sourceFile || '',
      lang: item.lang || '',
      quality: item.quality || '',
      duplicateOf: item.duplicateOf || null,
    }, `J${i + 1}`);
    paper.idIsAuto = !item.id;
    papers.push(paper);
  });
  return { papers, errors, warnings, empty: false };
}

function extensionOf(name) {
  const m = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : '';
}

function normTitleKey(title) {
  return normalizeForMatch(title).replace(/[\s\-—_.,，。:：;；'"“”‘’()（）\[\]【】]/g, '');
}

/**
 * 合并解析多个已解码文件。
 * @param {Array<{name:string,text:string}>} files
 * @param {{maxPapers?:number,maxCharsPerPaper?:number,existingPapers?:Array}} options
 */
export function parseFiles(files, options = {}) {
  const maxPapers = options.maxPapers || Constants.maxPapers;
  const maxChars = options.maxCharsPerPaper || Constants.maxCharsPerPaper;
  const errors = [];
  const warnings = [];
  const papers = [];
  const skipped = [];
  const seenIds = new Set();
  const seenTitles = new Set();
  let limitReported = false;

  const existing = Array.isArray(options.existingPapers) ? options.existingPapers : [];
  for (const p of existing) {
    if (p && p.id) seenIds.add(String(p.id));
    if (p && p.title) seenTitles.add(normTitleKey(p.title));
  }

  const reservedIds = new Set();
  let autoCounter = existing.length + 1;
  const nextAutoId = () => {
    while (seenIds.has(`P${autoCounter}`) || reservedIds.has(`P${autoCounter}`)) autoCounter += 1;
    const id = `P${autoCounter}`;
    autoCounter += 1;
    return id;
  };

  const addPaper = (paper, fileName) => {
    const textLength = (paper.title || '').length + (paper.abstract || '').length + (paper.fulltext_excerpt || '').length;
    if (textLength > maxChars) {
      errors.push(`${fileName}：文献「${paper.title}」超过单篇 ${maxChars} 字符上限，已跳过`);
      skipped.push({ id: paper.id, title: paper.title, reason: 'over_chars' });
      return;
    }
    if (papers.length + existing.length >= maxPapers) {
      if (!limitReported) {
        errors.push(`合并后最多 ${maxPapers} 篇，超出部分已跳过`);
        limitReported = true;
      }
      skipped.push({ id: paper.id, title: paper.title, reason: 'over_limit' });
      return;
    }
    const isAutoId = paper.idIsAuto === true;
    const idKey = isAutoId ? '' : (paper.id ? String(paper.id) : '');
    const titleKey = normTitleKey(paper.title);
    // 自动生成的 ID 不按“重复 ID”跳过：跨文件重新分配全局唯一 ID。
    if ((!isAutoId && idKey && seenIds.has(idKey)) || (titleKey && seenTitles.has(titleKey))) {
      warnings.push(`${fileName}：重复文献「${paper.title}」已跳过`);
      skipped.push({ id: paper.id, title: paper.title, reason: 'duplicate' });
      return;
    }
    const id = isAutoId || !paper.id ? nextAutoId() : paper.id;
    const p = { ...paper, id };
    delete p.idIsAuto;
    if (!p.source_file) p.source_file = fileName;
    if (!isAutoId && idKey) seenIds.add(idKey);
    seenIds.add(String(id));
    if (titleKey) seenTitles.add(titleKey);
    papers.push(p);
  };

  const parsedEntries = [];
  for (const entry of files) {
    const name = cleanText(entry && entry.name).trim() || '未命名文件';
    const text = cleanText(entry && entry.text);
    const ext = extensionOf(name);
    if (ext === '.pdf') {
      errors.push(`${name}：MVP 不支持 PDF，请粘贴摘要或转换为文本`);
      continue;
    }
    let res;
    if (ext === '.json') res = parseJson(text, { sourceFile: name });
    else if (ext === '.csv') res = parseCsv(text, { sourceFile: name });
    else if (ext === '.txt' || ext === '.md') res = parseTxt(text, { sourceFile: name });
    else {
      errors.push(`${name}：不支持的文件类型（仅支持 .txt/.md/.json/.csv）`);
      continue;
    }
    for (const e of res.errors) errors.push(`${name}：${e}`);
    for (const w of res.warnings) warnings.push(`${name}：${w}`);
    parsedEntries.push({ name, papers: res.papers });
  }
  // 先预留所有显式 ID，避免自动 ID 抢占后续文件中的显式 ID。
  for (const entry of parsedEntries) {
    for (const p of entry.papers) {
      if (!p.idIsAuto && p.id) reservedIds.add(String(p.id));
    }
  }
  for (const entry of parsedEntries) {
    for (const p of entry.papers) addPaper(p, entry.name);
  }
  return { papers, errors, warnings, skipped, empty: papers.length === 0 };
}

/* ------------------------------------------------------------------ */
/* 覆盖矩阵与缺口                                                     */
/* ------------------------------------------------------------------ */

function lexiconOrder(dimension) {
  const arr = dimension === 'method' ? LEXICON.methods
    : dimension === 'region' ? LEXICON.regions
      : dimension === 'object' ? LEXICON.objects
        : LEXICON.period;
  const map = new Map();
  arr.forEach((d, i) => map.set(d.value, i));
  return map;
}

function buildMatrix(tagged, dimension, options) {
  const N = tagged.length;
  const rowTopicValues = LEXICON.topics
    .slice()
    .sort((a, b) => a.priority - b.priority)
    .map(t => t.value)
    .filter(v => tagged.some(p => p.topic && p.topic.value === v));
  const rows = rowTopicValues.map((value) => {
    const label = TOPIC_LABELS[value] || value;
    const count = tagged.filter(p => p.topic && p.topic.value === value).length;
    return { value, label, count };
  });

  const order = lexiconOrder(dimension);
  const colValueSet = new Set();
  for (const p of tagged) {
    for (const tag of p.dims[dimension] || []) colValueSet.add(tag.value);
  }
  let colValues = Array.from(colValueSet);
  if (dimension === 'period') {
    colValues = ['preGenAI', 'genAIEra'].filter(v => colValueSet.has(v));
  }
  colValues.sort((a, b) => {
    const oa = order.has(a) ? order.get(a) : 999;
    const ob = order.has(b) ? order.get(b) : 999;
    return oa - ob || String(a).localeCompare(String(b));
  });
  const colLabels = dimension === 'period' ? PERIOD_LABELS : (dimension === 'method' ? METHOD_LABELS : dimension === 'region' ? REGION_LABELS : OBJECT_LABELS);
  const cols = colValues.map((value) => ({
    value,
    label: colLabels[value] || value,
    count: tagged.filter(p => (p.dims[dimension] || []).some(t => t.value === value)).length,
  }));

  const cells = {};
  for (const row of rows) {
    for (const col of cols) {
      const paperIds = tagged
        .filter(p => p.topic && p.topic.value === row.value && (p.dims[dimension] || []).some(t => t.value === col.value))
        .map(p => p.id);
      const count = paperIds.length;
      const expected = N ? (row.count * col.count) / N : 0;
      const deficit = clamp01(1 - count / Math.max(1, expected));
      const eligible = row.count >= options.minRow && col.count >= options.minCol;
      cells[`${row.value}|${col.value}`] = {
        row: row.value,
        col: col.value,
        count,
        paperIds,
        expected: round(expected, 4),
        deficit: round(deficit, 4),
        eligible,
        zero: count === 0,
        thin: count <= Math.floor(expected * options.thinRatio),
      };
    }
  }
  return {
    key: `topic${dimension[0].toUpperCase()}${dimension.slice(1)}`,
    dimension,
    title: `主题 × ${DIMENSION_LABELS[dimension]}`,
    N,
    rows,
    cols,
    cells,
  };
}

function pickTopTag(paperList, dimension) {
  const counts = new Map();
  for (const p of paperList) {
    for (const t of p.dims[dimension] || []) counts.set(t.value, (counts.get(t.value) || 0) + 1);
  }
  if (!counts.size) return null;
  const order = lexiconOrder(dimension);
  const arr = Array.from(counts.entries()).map(([value, count]) => ({ value, count }));
  arr.sort((a, b) => (b.count - a.count) || ((order.get(a.value) || 99) - (order.get(b.value) || 99)) || String(a.value).localeCompare(String(b.value)));
  return { ...arr[0], label: labelFor(dimension, arr[0].value) };
}

function labelFor(dimension, value) {
  if (dimension === 'method') return METHOD_LABELS[value] || value;
  if (dimension === 'region') return REGION_LABELS[value] || value;
  if (dimension === 'object') return OBJECT_LABELS[value] || value;
  if (dimension === 'outcome') return OUTCOME_LABELS[value] || value;
  if (dimension === 'period') return PERIOD_LABELS[value] || value;
  if (dimension === 'topic') return TOPIC_LABELS[value] || value;
  return value;
}

function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter += 1;
  const union = A.size + B.size - inter;
  return union ? inter / union : 1;
}

function setOf(paper, dimension) {
  return (paper.dims[dimension] || []).map(t => t.value);
}

/* ------------------------------------------------------------------ */
/* 冲突                                                               */
/* ------------------------------------------------------------------ */

function isNegatedNormalized(text, directionPos) {
  for (const neg of LEXICON.polarity.negation) {
    const positions = findAliasPositionsNormalized(text, neg);
    for (const p of positions) {
      if (p >= directionPos) continue;
      if (directionPos - (p + neg.length) > 8) continue;
      if (neg === '不') {
        const next = text.slice(p, p + 2);
        if (['不断', '不仅', '不但', '不只', '不少', '不同'].includes(next)) continue;
      }
      return true;
    }
  }
  return false;
}

function cuePositionsNormalized(text, aliases) {
  const out = [];
  for (const alias of aliases) {
    for (const p of findAliasPositionsNormalized(text, alias)) out.push(p);
  }
  return out.sort((a, b) => a - b);
}

function analyzeFinding(paper, outcomeDef) {
  const prepared = paper.prepared || preparePaperText(paper);
  const sourceQuality = cleanText(paper.abstract).trim() ? 0.9
    : (cleanText(paper.fulltext_excerpt).trim() ? 0.8 : 0.5);
  let best = null;
  for (const block of prepared) {
    for (const sent of block.sentences) {
      for (const clause of sent.clauses) {
        const clauseText = clause.text;
        const normClause = clause.norm;
        const outcomePositions = [];
        for (const alias of outcomeDef.aliases) {
          for (const p of findAliasPositionsNormalized(normClause, alias)) outcomePositions.push(p);
        }
        if (!outcomePositions.length) continue;
        if (containsAnyNormalized(normClause, LEXICON.polarity.exclude)) continue;
        if (containsAnyNormalized(normClause, LEXICON.polarity.zero)) continue;
        const positive = containsAnyNormalized(normClause, LEXICON.polarity.positive);
        const negative = containsAnyNormalized(normClause, LEXICON.polarity.negative);
        if (positive === negative) continue;
        const polarityBase = positive ? 'positive' : 'negative';
        const cues = cuePositionsNormalized(normClause, positive ? LEXICON.polarity.positive : LEXICON.polarity.negative);
        if (!cues.length) continue;
        let minDistance = Infinity;
        let nearestCue = cues[0];
        for (const cue of cues) {
          for (const oc of outcomePositions) {
            const d = Math.abs(cue - oc);
            if (d < minDistance) { minDistance = d; nearestCue = cue; }
          }
        }
        let polarity = polarityBase;
        if (isNegatedNormalized(normClause, nearestCue)) {
          polarity = polarityBase === 'positive' ? 'negative' : 'positive';
        }
        const proximity = clamp01(1 - minDistance / 80);
        const cueStrength = /显著|大幅/.test(normClause) || normClause.includes('significant') ? 1 : 0.7;
        const confidence = 0.5 * proximity + 0.3 * cueStrength + 0.2 * sourceQuality;
        if (confidence < Constants.minConflictConfidence) continue;
        const fieldStart = sent.start + clause.start;
        const candidate = {
          paperId: paper.id,
          title: paper.title,
          year: paper.year,
          quality: paper.quality,
          polarity,
          confidence: round(confidence, 4),
          evidence: {
            paperId: paper.id,
            title: paper.title,
            field: block.field,
            sentence: clauseText,
            start: fieldStart,
            end: fieldStart + clauseText.length,
          },
        };
        if (!best || candidate.confidence > best.confidence
          || (candidate.confidence === best.confidence && block.field === 'abstract' && best.evidence.field !== 'abstract')) {
          best = candidate;
        }
      }
    }
  }
  return best;
}

function conflictScore(f) {
  const posCount = f.pos.length;
  const negCount = f.neg.length;
  const balance = 1 - Math.abs(posCount - negCount) / (posCount + negCount);
  const volume = Math.min(1, (posCount + negCount) / 4);
  const all = f.pos.concat(f.neg);
  const avgConf = all.reduce((s, x) => s + x.confidence, 0) / Math.max(1, all.length);
  return round(0.45 * balance + 0.35 * volume + 0.20 * avgConf, 4);
}

function buildConflicts(tagged, analysisPapers) {
  const conflicts = [];
  const findingsByOutcome = new Map();
  for (const p of tagged) {
    if (p.partial) continue;
    for (const out of p.dims.outcome || []) {
      const def = LEXICON.outcomes.find(d => d.value === out.value);
      if (!def) continue;
      const finding = analyzeFinding(p, def);
      if (!finding) continue;
      if (!findingsByOutcome.has(out.value)) findingsByOutcome.set(out.value, { label: out.label, findings: [] });
      findingsByOutcome.get(out.value).findings.push(finding);
    }
  }
  for (const [outcome, group] of findingsByOutcome) {
    const pos = group.findings.filter(f => f.polarity === 'positive');
    const neg = group.findings.filter(f => f.polarity === 'negative');
    if (pos.length < Constants.minConflictPapersPerSide || neg.length < Constants.minConflictPapersPerSide) continue;
    const posIds = new Set(pos.map(f => f.paperId));
    const negIds = new Set(neg.map(f => f.paperId));
    if ([...posIds].some(id => negIds.has(id))) continue;
    const posPapers = analysisPapers.filter(p => posIds.has(p.id));
    const negPapers = analysisPapers.filter(p => negIds.has(p.id));
    const posRegions = [...new Set(posPapers.flatMap(p => setOf(p, 'region')))];
    const negRegions = [...new Set(negPapers.flatMap(p => setOf(p, 'region')))];
    const regionJ = jaccard(posRegions, negRegions);
    const methodJ = jaccard(
      [...new Set(posPapers.flatMap(p => setOf(p, 'method')))],
      [...new Set(negPapers.flatMap(p => setOf(p, 'method')))],
    );
    const objectJ = jaccard(
      [...new Set(posPapers.flatMap(p => setOf(p, 'object')))],
      [...new Set(negPapers.flatMap(p => setOf(p, 'object')))],
    );
    const conditional = regionJ < Constants.conditionalJaccard;
    const differenceDimensions = [];
    if (regionJ < Constants.conditionalJaccard && (posRegions.length || negRegions.length)) differenceDimensions.push('region');
    if (methodJ < Constants.conditionalJaccard && (posPapers.length && negPapers.length)) {
      const pm = new Set(posPapers.flatMap(p => setOf(p, 'method')));
      const nm = new Set(negPapers.flatMap(p => setOf(p, 'method')));
      if (pm.size || nm.size) differenceDimensions.push('method');
    }
    if (objectJ < Constants.conditionalJaccard) differenceDimensions.push('object');
    const conflict = {
      id: `conflict-${outcome}`,
      outcome,
      label: group.label,
      type: conditional ? 'conditional' : 'pure',
      typeLabel: conditional ? '条件性冲突' : '纯冲突',
      score: 0,
      pos: pos.sort((a, b) => b.confidence - a.confidence || a.paperId.localeCompare(b.paperId)),
      neg: neg.sort((a, b) => b.confidence - a.confidence || a.paperId.localeCompare(b.paperId)),
      regionJaccard: round(regionJ, 4),
      methodJaccard: round(methodJ, 4),
      objectJaccard: round(objectJ, 4),
      differenceDimensions,
      posRegions,
      negRegions,
      explanation: `${pos.length} 篇正向、${neg.length} 篇负向；正向研究地区：${posRegions.length ? posRegions.map(v => REGION_LABELS[v] || v).join('、') : '未标注'}；负向研究地区：${negRegions.length ? negRegions.map(v => REGION_LABELS[v] || v).join('、') : '未标注'}。`,
      caveat: '不同样本、方法与测量口径可能解释方向差异，需按情境核验；本条为规则引擎候选结论。',
    };
    conflict.score = conflictScore(conflict);
    conflicts.push(conflict);
  }
  conflicts.sort((a, b) => b.score - a.score || a.outcome.localeCompare(b.outcome));
  return conflicts;
}

/* ------------------------------------------------------------------ */
/* 趋势                                                               */
/* ------------------------------------------------------------------ */

function buildTrends(analysisPapers) {
  const yearMap = new Map();
  for (const p of analysisPapers) {
    if (!p.yearNum) continue;
    yearMap.set(p.yearNum, (yearMap.get(p.yearNum) || 0) + 1);
  }
  const yearKeys = Array.from(yearMap.keys()).sort((a, b) => a - b);
  const maxYear = yearKeys.length ? yearKeys[yearKeys.length - 1] : null;
  const years = [];
  if (maxYear !== null) {
    const minYear = yearKeys[0];
    for (let y = minYear; y <= maxYear; y += 1) years.push({ year: y, count: yearMap.get(y) || 0 });
  }
  const recentYears = maxYear !== null ? [maxYear - 1, maxYear] : [];
  const priorPapersAll = maxYear !== null ? analysisPapers.filter(p => p.yearNum && p.yearNum < maxYear - 1) : [];
  const priorYearCount = new Set(priorPapersAll.map(p => p.yearNum)).size;
  const topicValues = LEXICON.topics.slice().sort((a, b) => a.priority - b.priority).map(t => t.value);
  const topics = [];
  for (const value of topicValues) {
    const papers = analysisPapers.filter(p => p.topic && p.topic.value === value);
    if (!papers.length) continue;
    const recentCount = papers.filter(p => p.yearNum && (p.yearNum === maxYear || p.yearNum === maxYear - 1)).length;
    const priorPapers = papers.filter(p => p.yearNum && p.yearNum < maxYear - 1);
    const priorCount = priorPapers.length;
    let status = 'insufficient';
    let momentum = null;
    if (maxYear !== null && priorCount > 0) {
      const recentRate = recentCount / Constants.recentWindow;
      const priorRate = priorCount / Math.max(1, priorYearCount);
      momentum = round(clamp01(Math.log2((recentRate + 0.1) / (priorRate + 0.1)) / 2), 4);
      if (momentum >= Constants.momentumRising && recentCount >= 2) status = 'rising';
      else if (momentum <= Constants.momentumDeclining && priorCount >= 2) status = 'declining';
      else status = 'stable';
    }
    topics.push({
      value,
      label: TOPIC_LABELS[value] || value,
      count: papers.length,
      recentCount,
      priorCount,
      momentum,
      status,
      note: maxYear === null ? '数据不足' : `近两年 ${recentCount} 篇 · 此前 ${priorCount} 篇`,
    });
  }
  return {
    maxYear,
    minYear: yearKeys.length ? yearKeys[0] : null,
    years,
    recentYears,
    priorYearCount,
    topics,
    insufficient: maxYear === null || priorYearCount === 0,
  };
}

/* ------------------------------------------------------------------ */
/* 证据校验                                                           */
/* ------------------------------------------------------------------ */

function locateInField(paper, sentence, field) {
  const text = cleanFieldText(paper[field]);
  if (!text) return null;
  const needle = cleanFieldText(sentence).trim();
  if (!needle) return null;
  const direct = text.indexOf(needle);
  if (direct >= 0) return { field, sentence: needle, start: direct, end: direct + needle.length };
  const tokens = needle.split(/\s+/).map(escapeRegExp);
  if (tokens.length > 1) {
    try {
      const re = new RegExp(tokens.join('\\s+'));
      const m = re.exec(text);
      if (m) return { field, sentence: m[0], start: m.index, end: m.index + m[0].length };
    } catch (_) { /* ignore */ }
  }
  return null;
}

function validateEvidenceList(list, paperMap, warnings, context) {
  const out = [];
  for (const ev of list || []) {
    const paper = paperMap.get(ev.paperId);
    if (!paper) {
      warnings.push(`${context}：证据指向不存在的文献 ${ev.paperId}，已剔除`);
      continue;
    }
    const fields = [ev.field, 'abstract', 'fulltext_excerpt', 'title'].filter(Boolean);
    let located = null;
    for (const field of fields) {
      located = locateInField(paper, ev.sentence, field);
      if (located) break;
    }
    if (!located) {
      warnings.push(`${context}：证据句未能在 ${paper.id} 的 title/abstract/fulltext_excerpt 中定位，已剔除`);
      continue;
    }
    out.push({
      paperId: paper.id,
      title: paper.title,
      field: located.field,
      sentence: located.sentence,
      start: located.start,
      end: located.end,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 缺口与建议                                                         */
/* ------------------------------------------------------------------ */

function gapEvidenceFor(cell, rowTopic, colValue, dimension, tagged, paperMap, warnings) {
  const rowPapers = tagged.filter(p => p.topic && p.topic.value === rowTopic);
  const colPapers = tagged.filter(p => (p.dims[dimension] || []).some(t => t.value === colValue));
  const cellPapers = tagged.filter(p => cell.paperIds.includes(p.id));
  const ordered = [];
  const seen = new Set();
  for (const p of [...cellPapers, ...colPapers, ...rowPapers]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    ordered.push(p);
  }
  const out = [];
  for (const p of ordered) {
    if (out.length >= Constants.maxGapEvidence) break;
    let tag = null;
    if ((p.dims[dimension] || []).some(t => t.value === colValue)) {
      tag = (p.dims[dimension] || []).find(t => t.value === colValue);
    } else if (p.topic && p.topic.value === rowTopic) {
      tag = p.topic;
    }
    if (tag && tag.evidence && tag.evidence.length) {
      const ev = tag.evidence[0];
      out.push({ paperId: p.id, title: p.title, field: ev.field, sentence: ev.sentence, start: ev.start, end: ev.end });
    }
  }
  if (!out.length) {
    for (const p of ordered.slice(0, 2)) {
      out.push({ paperId: p.id, title: p.title, field: 'title', sentence: p.title, start: 0, end: p.title.length });
    }
  }
  return validateEvidenceList(out, paperMap, warnings, `缺口 ${rowTopic}×${colValue}`);
}

function buildGaps(tagged, coverage, conflicts, trends, options, paperMap, warnings) {
  const dims = ['method', 'region', 'object', 'period'];
  const all = [];
  const conflictByTopic = new Map();
  for (const c of conflicts) {
    const ids = c.pos.concat(c.neg).map(f => f.paperId);
    for (const p of tagged) {
      if (!ids.includes(p.id) || !p.topic) continue;
      const prev = conflictByTopic.get(p.topic.value) || 0;
      if (c.score > prev) conflictByTopic.set(p.topic.value, c.score);
    }
  }
  for (const dim of dims) {
    const m = coverage[`topic${dim[0].toUpperCase()}${dim.slice(1)}`];
    if (!m) continue;
    for (const row of m.rows) {
      if (row.value === 'AItech') continue; // 兜底主题不生成缺口
      if (row.count < options.minRow) continue;
      const rowPapers = tagged.filter(p => p.topic && p.topic.value === row.value);
      const rowFulltextRatio = rowPapers.length
        ? rowPapers.filter(p => cleanText(p.abstract).trim()).length / rowPapers.length : 0;
      for (const col of m.cols) {
        const cell = m.cells[`${row.value}|${col.value}`];
        if (!cell || !cell.eligible) continue;
        if (!(cell.zero || cell.thin)) continue;
        const support = clamp01((row.count + col.count - 2 * cell.count) / 12);
        const conflict = conflictByTopic.get(row.value) || 0;
        const trendTopic = trends.topics.find(t => t.value === row.value);
        const trend = trendTopic && trendTopic.momentum != null ? trendTopic.momentum : 0;
        const feasibility = 0.5 + 0.3 * clamp01(col.count / 6) + 0.2 * rowFulltextRatio;
        const score = options.scoreWeights.deficit * cell.deficit
          + options.scoreWeights.support * support
          + options.scoreWeights.conflict * conflict
          + options.scoreWeights.trend * trend
          + options.scoreWeights.feasibility * feasibility;
        const evidence = gapEvidenceFor(cell, row.value, col.value, dim, tagged, paperMap, warnings);
        if (!evidence.length) {
          warnings.push(`缺口 ${row.label} × ${col.label} 无可用证据，已剔除`);
          continue;
        }
        const expectedText = cell.expected.toFixed(2);
        const gap = {
          id: `gap-${dim}-${row.value}-${col.value}`,
          type: dim,
          typeLabel: `${DIMENSION_LABELS[dim]}缺口`,
          dimension: dim,
          row: row.value,
          rowLabel: row.label,
          rowTotal: row.count,
          col: col.value,
          colLabel: col.label,
          colTotal: col.count,
          count: cell.count,
          expected: cell.expected,
          deficit: cell.deficit,
          eligible: cell.eligible,
          zero: cell.zero,
          thin: cell.thin,
          score: round(score, 4),
          scoreParts: {
            deficit: round(cell.deficit, 4),
            support: round(support, 4),
            conflict: round(conflict, 4),
            trend: round(trend, 4),
            feasibility: round(feasibility, 4),
          },
          rationale: `${row.label}主题有 ${row.count} 篇，${DIMENSION_LABELS[dim]}「${col.label}」共 ${col.count} 篇；独立期望 ${expectedText} 篇，实际 ${cell.count} 篇。${cell.zero ? '该组合尚无文献。' : '低于期望的一半，覆盖偏薄。'}`,
          paperIds: cell.paperIds.slice(),
          evidence,
        };
        all.push(gap);
      }
    }
  }
  const byScore = (a, b) => (b.score - a.score)
    || (`${a.row}|${a.col}`).localeCompare(`${b.row}|${b.col}`)
    || a.type.localeCompare(b.type);
  all.sort(byScore);
  const selected = new Set();
  for (const dim of dims) {
    const first = all.find(g => g.type === dim);
    if (first) selected.add(first.id);
  }
  for (const g of all) {
    if (selected.size >= options.maxGaps) break;
    selected.add(g.id);
  }
  const gaps = all.filter(g => selected.has(g.id)).slice(0, options.maxGaps);
  gaps.sort(byScore);
  return gaps;
}

function mostCommonNonPartial(paperList, dimension) {
  return pickTopTag(paperList.filter(p => !p.partial), dimension);
}

function dataNeedFor(objectValue, rowLabel) {
  if (objectValue === 'graduates') return '个体/毕业生调查或招聘平台数据';
  if (objectValue === 'firms') return '企业层面面板数据或工商/招聘数据';
  if (objectValue === 'cities') return '城市/区域层面面板数据';
  if (objectValue === 'manufacturing') return '行业或企业层面的制造业数据';
  if (objectValue === 'rural') return '农户或农村住户调查数据';
  if (objectValue === 'health') return '健康调查或职业伤害数据';
  if (objectValue === 'women') return '分性别的个体调查数据';
  return `与${rowLabel}相关的个体或企业层面数据`;
}

function buildSuggestions(gaps, tagged, paperMap, warnings, options) {
  const suggestions = [];
  for (const gap of gaps.slice(0, options.maxSuggestions)) {
    const rowPapers = tagged.filter(p => p.topic && p.topic.value === gap.row);
    const methodTag = gap.type === 'method'
      ? { value: gap.col, label: gap.colLabel }
      : (mostCommonNonPartial(rowPapers, 'method') || null);
    const objectTag = gap.type === 'object'
      ? { value: gap.col, label: gap.colLabel }
      : (mostCommonNonPartial(rowPapers, 'object') || null);
    const regionTag = gap.type === 'region'
      ? { value: gap.col, label: gap.colLabel }
      : (mostCommonNonPartial(rowPapers, 'region') || null);
    const outcomeTag = mostCommonNonPartial(rowPapers, 'outcome') || null;
    const methodLabel = methodTag ? methodTag.label : '准实验方法';
    const outcomeLabel = outcomeTag ? outcomeTag.label : '相关结果';
    const contextLabel = objectTag && objectTag.label ? objectTag.label : (regionTag ? regionTag.label : '现有');
    const question = `在${contextLabel}情境下，${methodLabel}能否识别${gap.rowLabel}对${outcomeLabel}的影响？`;
    const why = `缺口 ${gap.id}：${gap.rowLabel}主题 ${gap.rowTotal} 篇、${DIMENSION_LABELS[gap.type]}「${gap.colLabel}」${gap.colTotal} 篇、期望 ${gap.expected.toFixed(2)} 篇、实际 ${gap.count} 篇。`;
    const dataNeed = dataNeedFor(objectTag ? objectTag.value : '', gap.rowLabel);
    const design = `建议采用${methodLabel}设计，明确处理组/对照组与识别假设；所需数据：${dataNeed}；识别风险：数据可得性、共同趋势与样本选择。（设计建议，非文献结论）`;
    const risk = '需核查数据可得性、共同趋势与样本选择；规则引擎无法判断识别策略是否成立。';
    const rowEvidence = [];
    for (const p of rowPapers) {
      if (p.partial) continue;
      if (p.topic && p.topic.evidence && p.topic.evidence.length) {
        const ev = p.topic.evidence[0];
        rowEvidence.push({ paperId: p.id, title: p.title, field: ev.field, sentence: ev.sentence, start: ev.start, end: ev.end });
      }
    }
    const gapEvidence = (gap.evidence || []).filter(e => {
      const p = paperMap.get(e.paperId);
      return p && !p.partial;
    });
    const seenEv = new Set();
    const evidence = [];
    for (const e of [...rowEvidence, ...gapEvidence]) {
      const key = `${e.paperId}|${e.sentence}`;
      if (seenEv.has(key)) continue;
      seenEv.add(key);
      evidence.push(e);
    }
    if (!evidence.length) {
      warnings.push(`建议 ${gap.id} 缺少非部分摘要证据，已跳过`);
      continue;
    }
    suggestions.push({
      id: `sug-${gap.id}`,
      gapId: gap.id,
      title: `${gap.rowLabel} × ${gap.colLabel}：${outcomeLabel}的${methodLabel}识别`,
      question,
      why,
      design,
      risk,
      evidence: evidence.slice(0, 3),
      score: gap.score,
    });
  }
  suggestions.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return suggestions.slice(0, options.maxSuggestions);
}

/* ------------------------------------------------------------------ */
/* 主分析入口                                                         */
/* ------------------------------------------------------------------ */

/**
 * @param {Array<object>} papers
 * @param {object} options
 * @returns {object} Report
 */
export function analyzeCorpus(papers, options = {}) {
  const opts = {
    minRow: options.minRow != null ? options.minRow : Constants.minRow,
    minCol: options.minCol != null ? options.minCol : Constants.minCol,
    thinRatio: options.thinRatio != null ? options.thinRatio : Constants.thinRatio,
    maxGaps: options.maxGaps != null ? options.maxGaps : Constants.maxGaps,
    maxSuggestions: options.maxSuggestions != null ? options.maxSuggestions : Constants.maxSuggestions,
    scoreWeights: { ...Constants.scoreWeights, ...(options.scoreWeights || {}) },
    generatedAt: options.generatedAt || new Date().toISOString(),
  };
  const input = Array.isArray(papers) ? papers : [];
  const warnings = [];
  const excluded = [];
  const included = [];
  let needsReview = 0;
  let duplicates = 0;
  let missing = 0;

  input.forEach((raw, i) => {
    const p = makePaper(raw || {}, `X${i + 1}`);
    if (p.quality === 'needs_review') {
      needsReview += 1;
      excluded.push({ id: p.id, title: p.title, reason: 'needs_review', reasonLabel: '质量不可用（扫描/乱码）' });
      return;
    }
    if (p.duplicateOf) {
      duplicates += 1;
      excluded.push({ id: p.id, title: p.title, reason: 'duplicate', reasonLabel: `重复版本（指向 ${p.duplicateOf}）` });
      return;
    }
    const text = cleanText(p.abstract) || cleanText(p.fulltext_excerpt);
    if (!text.trim()) {
      missing += 1;
      excluded.push({ id: p.id, title: p.title, reason: 'no_text', reasonLabel: '缺少摘要/摘录，不参与分析' });
      return;
    }
    const yearNum = parseYear(p.year);
    const partial = p.quality === 'partial' || (!p.abstract.trim() && !!p.fulltext_excerpt.trim());
    const { dims, topic, prepared } = tagPaper(p);
    included.push({
      ...p,
      yearNum,
      partial,
      dims,
      topic: topic || null,
      prepared,
    });
  });

  const paperMap = new Map(included.map(p => [p.id, p]));
  const tagged = included.filter(p => p.topic);
  const untagged = included.filter(p => !p.topic).map(p => ({ id: p.id, title: p.title }));

  // period 标签不进入词表标注，按年份规则注入矩阵列
  for (const p of tagged) {
    const period = periodOf(p);
    p.dims.period = period
      ? [{ value: period, label: PERIOD_LABELS[period], evidence: [] }]
      : [];
  }
  const coverage = {
    topicMethod: buildMatrix(tagged, 'method', opts),
    topicRegion: buildMatrix(tagged, 'region', opts),
    topicObject: buildMatrix(tagged, 'object', opts),
    topicPeriod: buildMatrix(tagged, 'period', opts),
  };

  const conflicts = buildConflicts(tagged, included);
  const trends = buildTrends(included);
  const gaps = buildGaps(tagged, coverage, conflicts, trends, opts, paperMap, warnings);
  const suggestions = buildSuggestions(gaps, tagged, paperMap, warnings, opts);

  const validYears = included.map(p => p.yearNum).filter(Boolean);
  const years = validYears.length ? [Math.min(...validYears), Math.max(...validYears)] : [null, null];
  const langCount = { zh: 0, en: 0 };
  for (const p of included) {
    if (p.lang === 'en') langCount.en += 1;
    else langCount.zh += 1;
  }
  const okCount = included.filter(p => !p.partial).length;
  const partialCount = included.filter(p => p.partial).length;
  const abstractRatio = included.length
    ? included.filter(p => cleanText(p.abstract).trim()).length / included.length : 0;
  const excerptRatio = included.length
    ? included.filter(p => cleanText(p.fulltext_excerpt).trim()).length / included.length : 0;
  const topicSet = new Set(tagged.map(p => p.topic.value));
  const methodSet = new Set(tagged.flatMap(p => (p.dims.method || []).map(t => t.value)));
  const outcomeSet = new Set(tagged.flatMap(p => (p.dims.outcome || []).map(t => t.value)));

  const themes = LEXICON.topics
    .slice()
    .sort((a, b) => a.priority - b.priority)
    .filter(t => topicSet.has(t.value))
    .map(t => ({
      value: t.value,
      label: t.label,
      count: tagged.filter(p => p.topic.value === t.value).length,
      paperIds: tagged.filter(p => p.topic.value === t.value).map(p => p.id),
    }));

  // 证据校验：冲突与建议
  const validConflicts = [];
  for (const c of conflicts) {
    const pos = c.pos.map(f => ({ ...f, evidence: validateEvidenceList([f.evidence], paperMap, warnings, `冲突 ${c.label}`)[0] }))
      .filter(f => f.evidence);
    const neg = c.neg.map(f => ({ ...f, evidence: validateEvidenceList([f.evidence], paperMap, warnings, `冲突 ${c.label}`)[0] }))
      .filter(f => f.evidence);
    if (pos.length < Constants.minConflictPapersPerSide || neg.length < Constants.minConflictPapersPerSide) {
      warnings.push(`冲突 ${c.label} 校验后单侧不足 2 篇，已剔除`);
      continue;
    }
    c.pos = pos;
    c.neg = neg;
    c.score = conflictScore(c);
    validConflicts.push(c);
  }
  validConflicts.sort((a, b) => b.score - a.score || a.outcome.localeCompare(b.outcome));

  const validSuggestions = [];
  for (const s of suggestions) {
    const ev = validateEvidenceList(s.evidence, paperMap, warnings, `建议 ${s.id}`)
      .filter(e => {
        const p = paperMap.get(e.paperId);
        return p && !p.partial;
      });
    if (!ev.length) {
      warnings.push(`建议 ${s.id} 校验后无可用证据，已剔除`);
      continue;
    }
    validSuggestions.push({ ...s, evidence: ev });
  }

  const optionSnapshot = {
    ...opts,
    maxEvidencePerTag: Constants.maxEvidencePerTag,
    minConflictConfidence: Constants.minConflictConfidence,
    minConflictPapersPerSide: Constants.minConflictPapersPerSide,
    conditionalJaccard: Constants.conditionalJaccard,
    momentumRising: Constants.momentumRising,
    momentumDeclining: Constants.momentumDeclining,
  };
  delete optionSnapshot.generatedAt;
  const report = {
    meta: {
      codeVersion: CODE_VERSION,
      algorithmVersion: ALGORITHM_VERSION,
      lexiconVersion: LEXICON_VERSION,
      generatedAt: opts.generatedAt,
      corpusHash: computeHash(corpusCanonical(included)),
      papers: included.length,
      gaps: gaps.length,
      conflicts: validConflicts.length,
      suggestions: validSuggestions.length,
      years,
      langs: langCount,
      options: optionSnapshot,
    },
    corpus: {
      stats: {
        total: input.length,
        included: included.length,
        ok: okCount,
        partial: partialCount,
        missing,
        needsReview,
        duplicates,
      },
      includedPaperIds: included.map(p => p.id),
      excluded,
      untagged,
    },
    overview: {
      paperCount: included.length,
      ok: okCount,
      partial: partialCount,
      years,
      langs: langCount,
      abstractRatio: round(abstractRatio, 4),
      excerptRatio: round(excerptRatio, 4),
      topics: topicSet.size,
      methods: methodSet.size,
      outcomes: outcomeSet.size,
      gaps: gaps.length,
      conflicts: validConflicts.length,
      suggestions: validSuggestions.length,
    },
    themes,
    coverage,
    conflicts: validConflicts,
    trends,
    gaps,
    suggestions: validSuggestions,
    warnings,
  };
  return report;
}

/* ------------------------------------------------------------------ */
/* Markdown 导出                                                      */
/* ------------------------------------------------------------------ */

function mdEscape(value) {
  return cleanText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, ' ');
}

function mdLine(value) {
  return mdEscape(value).replace(/\|/g, '\\|');
}

/** 固定 8 章顺序（PRD §8.5） */
export function toMarkdown(report) {
  if (!report || !report.meta) return '# 缺口挖掘报告\n\n（无报告数据）\n';
  const R = report;
  const L = [];
  const yearText = R.overview.years && R.overview.years[0] != null
    ? `${R.overview.years[0]}–${R.overview.years[1]}` : '无有效年份';
  L.push('# 缺口挖掘报告', '');
  L.push('## 0. 元信息');
  L.push(`- 生成时间：${mdLine(R.meta.generatedAt)}`);
  L.push(`- 代码版本：v${mdLine(R.meta.codeVersion || CODE_VERSION)}`);
  L.push(`- 算法版本：v${mdLine(R.meta.algorithmVersion)} / 词表版本：v${mdLine(R.meta.lexiconVersion)}`);
  L.push(`- 语料规模：${R.meta.papers} 篇（${yearText}；中 ${R.meta.langs.zh} / 英 ${R.meta.langs.en}）`);
  L.push(`- 语料短哈希：${mdLine(R.meta.corpusHash)}`);
  L.push('- 阈值快照：' + mdLine(JSON.stringify(R.meta.options)));
  L.push('');

  L.push('## 1. 方法说明');
  L.push('本报告由纯前端规则引擎生成：基于受控词表对标题、摘要与摘录做主题/方法/地区/对象/结果标注；以主题×方法/地区/对象/时期的覆盖矩阵识别零格与薄格；以方向词、否定词与置信度规则识别同一结果变量上的正负结论；以近两年与之前的年均篇数计算主题动量。');
  L.push(`- 矩阵 eligibility：行、列支持度均 ≥ ${R.meta.options.minRow} 篇；期望值 = 行篇数 × 列篇数 / 有主题标签文献数。`);
  L.push(`- 缺口：零格或 count ≤ floor(expected × ${R.meta.options.thinRatio})；兜底主题「人工智能」不生成缺口与建议。`);
  L.push(`- 冲突：同一 outcome 正负双方各 ≥ ${R.meta.options.minConflictPapersPerSide} 篇不同文献；单条 finding 置信度 ≥ ${R.meta.options.minConflictConfidence}；地区标签 Jaccard < ${R.meta.options.conditionalJaccard} 记为条件性冲突。`);
  L.push('- 局限：仅使用 title/abstract/fulltext_excerpt，未核对全文；规则引擎不理解语义，结果均为候选线索。');
  L.push('');

  L.push('## 2. 总览');
  L.push(`- 分析文献：${R.overview.paperCount} 篇（完整 ${R.overview.ok} / 部分 ${R.overview.partial}；未纳入 ${R.corpus.untagged.length} 篇）`);
  L.push(`- 年份范围：${yearText}；语言：中 ${R.overview.langs.zh} / 英 ${R.overview.langs.en}`);
  L.push(`- 主题数：${R.overview.topics}；方法数：${R.overview.methods}；结果变量数：${R.overview.outcomes}`);
  L.push(`- 研究空白：${R.gaps.length} 条；结论冲突：${R.conflicts.length} 条；选题建议：${R.suggestions.length} 条`);
  if (R.corpus.excluded.length) {
    L.push(`- 未纳入分析：${R.corpus.excluded.map(e => `${e.id}（${e.reasonLabel}）`).join('；')}`);
  }
  L.push('');

  L.push('## 3. 研究空白');
  if (!R.gaps.length) L.push('当前语料未生成满足条件的候选缺口（eligible 组合有限）。');
  R.gaps.forEach((g, i) => {
    L.push(`### 3.${i + 1} ${mdLine(g.rowLabel)} × ${mdLine(g.colLabel)}（${mdLine(g.typeLabel)}，分数 ${g.score.toFixed(2)}）`);
    L.push(`- 依据：${mdLine(g.rationale)}`);
    L.push(`- 分项：缺口度 ${g.scoreParts.deficit} / 支撑度 ${g.scoreParts.support} / 冲突 ${g.scoreParts.conflict} / 趋势 ${g.scoreParts.trend} / 可行性 ${g.scoreParts.feasibility}`);
    L.push(`- 证据：${g.evidence.map(e => `[${e.paperId}] ${mdLine(e.sentence)}（${e.field}）`).join(' ｜ ')}`);
    L.push('');
  });

  L.push('## 4. 结论冲突');
  if (!R.conflicts.length) L.push('当前语料未发现满足条件的结论冲突。');
  R.conflicts.forEach((c, i) => {
    L.push(`### 4.${i + 1} ${mdLine(c.label)}（${mdLine(c.typeLabel)}，分数 ${c.score.toFixed(2)}）`);
    L.push(`- 正向：${c.pos.map(x => `${x.paperId}（${x.year || '年份未知'}，置信度 ${x.confidence}）：${mdLine(x.evidence.sentence)}`).join(' ｜ ')}`);
    L.push(`- 负向：${c.neg.map(x => `${x.paperId}（${x.year || '年份未知'}，置信度 ${x.confidence}）：${mdLine(x.evidence.sentence)}`).join(' ｜ ')}`);
    L.push(`- 解释：${mdLine(c.explanation)}`);
    if (c.type === 'conditional' && c.differenceDimensions.length) {
      L.push(`- 差异维度：${c.differenceDimensions.map(d => DIMENSION_LABELS[d] || d).join('、')}`);
    }
    L.push(`- 注意：${mdLine(c.caveat)}`);
    L.push('');
  });

  L.push('## 5. 趋势');
  if (!R.trends.years.length) {
    L.push('数据不足：分析集中没有有效年份。');
  } else {
    L.push('年度分布：' + R.trends.years.map(y => `${y.year} 年 ${y.count} 篇`).join('；'));
    L.push('');
    R.trends.topics.forEach(t => {
      const statusLabel = { rising: '新兴', declining: '衰退', stable: '平稳', insufficient: '数据不足' }[t.status] || t.status;
      L.push(`- ${t.label}：${statusLabel}${t.momentum != null ? `（动量 ${t.momentum}）` : ''}；${t.note}`);
    });
  }
  L.push('');

  L.push('## 6. 选题建议');
  if (!R.suggestions.length) L.push('当前没有可生成的选题建议。');
  R.suggestions.forEach((s, i) => {
    L.push(`### 6.${i + 1} ${mdLine(s.title)}`);
    L.push(`- 研究问题：${mdLine(s.question)}`);
    L.push(`- 为何现在：${mdLine(s.why)}`);
    L.push(`- 设计建议：${mdLine(s.design)}`);
    L.push(`- 识别风险：${mdLine(s.risk)}`);
    L.push(`- 证据来源：${s.evidence.map(e => `[${e.paperId}] ${mdLine(e.title)}（${mdLine(e.sentence)}）`).join('；')}`);
    L.push('');
  });

  L.push('## 7. 证据清单');
  let n = 0;
  const seen = new Set();
  const pushEv = (e, role) => {
    const key = `${e.paperId}|${e.field}|${e.sentence}`;
    if (seen.has(key)) return;
    seen.add(key);
    n += 1;
    L.push(`${n}. [${e.paperId}] ${mdLine(e.title)} · ${role} · ${e.field}：${mdLine(e.sentence)}`);
  };
  R.gaps.forEach(g => g.evidence.forEach(e => pushEv(e, '缺口')));
  R.conflicts.forEach(c => {
    c.pos.forEach(f => pushEv(f.evidence, '冲突-正向'));
    c.neg.forEach(f => pushEv(f.evidence, '冲突-负向'));
  });
  R.suggestions.forEach(s => s.evidence.forEach(e => pushEv(e, '建议')));
  if (!n) L.push('无证据条目。');
  L.push('');

  L.push('## 8. 免责声明');
  L.push('本报告由规则引擎基于摘要/摘录生成，所有缺口、冲突与选题均为候选线索，不等同于文献事实或学术结论；请核对全文与领域知识后再使用。仅核对到摘要/摘录，未核对全文。');
  L.push('');
  return L.join('\n');
}

/* ------------------------------------------------------------------ */
/* P2 预留接口（本轮不启用、不联网）                                   */
/* ------------------------------------------------------------------ */

export const llm = Object.freeze({
  enabled: false,
  async enhance(_report, _opts = {}) {
    return {
      enabled: false,
      report: null,
      message: 'LLM 增强未启用：本轮仅保留空接口，不发起网络请求，也不接收 API Key。',
    };
  },
});

export default {
  Constants,
  LEXICON,
  CODE_VERSION,
  ALGORITHM_VERSION,
  LEXICON_VERSION,
  analyzeCorpus,
  parseTxt,
  parseCsv,
  parseJson,
  parseFiles,
  toMarkdown,
  computeHash,
  normalizeForMatch,
  findAliasPositions,
  llm,
};
