import {
  Constants,
  analyzeCorpus,
  parseFiles,
  toMarkdown,
} from './engine.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  papers: [],
  skipped: [],
  importWarnings: [],
  report: null,
  demo: null,
  source: null,
  matrixDim: 'method',
  gapFilter: 'all',
  status: 'idle',
  lastFocus: null,
};

const STAGES = [
  '规范化文本与分句',
  '主题与方法标注',
  '构建覆盖矩阵',
  '检测结论冲突',
  '计算趋势与缺口评分',
  '生成选题建议',
];

let toastTimer = null;

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function escAttr(value) {
  return esc(value).replace(/[\r\n]+/g, ' ');
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


function showFatal(message) {
  showErrors([message], '页面初始化失败');
}

function showErrors(messages, title = '操作未完成') {
  const list = Array.isArray(messages) ? messages : [messages];
  const box = $('#globalError');
  const ul = $('#globalErrorList');
  $('#globalErrorIntro').textContent = title;
  ul.innerHTML = '';
  list.filter(Boolean).slice(0, 40).forEach((msg) => {
    const li = document.createElement('li');
    li.textContent = String(msg);
    ul.appendChild(li);
  });
  if (list.length > 40) {
    const li = document.createElement('li');
    li.textContent = `另有 ${list.length - 40} 条提示未显示`;
    ul.appendChild(li);
  }
  $('#showReportBtn').hidden = !state.report;
  box.hidden = false;
}

function hideErrors() {
  $('#globalError').hidden = true;
}

/* ---------------- steps & views ---------------- */

function setSteps(stage) {
  ['step1', 'step2', 'step3', 'step4'].forEach((id) => {
    const el = document.getElementById(id);
    el.classList.remove('active', 'done');
  });
  if (stage === 'import') {
    $('#step1').classList.add('active');
  } else if (stage === 'analyzing') {
    $('#step1').classList.add('done');
    $('#step2').classList.add('active');
  } else if (stage === 'report') {
    $('#step1').classList.add('done');
    $('#step2').classList.add('done');
    $('#step3').classList.add('active');
    $('#step4').classList.add('active');
  }
}

function showImportView() {
  $('#view-analyzing').hidden = true;
  $('#view-report').hidden = true;
  $('#view-import').hidden = false;
  setSteps('import');
  state.status = state.papers.length ? 'corpus_ready' : 'idle';
}

function showReportView() {
  if (!state.report) return;
  $('#view-import').hidden = true;
  $('#view-analyzing').hidden = true;
  $('#view-report').hidden = false;
  setSteps('report');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ---------------- import tabs ---------------- */

function setImportTab(key) {
  $$('[data-imptab]').forEach((tab) => {
    const active = tab.dataset.imptab === key;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  ['demo', 'paste', 'upload'].forEach((k) => {
    $(`#panel-${k}`).hidden = k !== key;
  });
}

/* ---------------- stats & corpus ---------------- */

function parseYearLocal(value) {
  const m = String(value || '').match(/(?:19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}

function qualityOf(p) {
  if (p.quality === 'partial') return 'partial';
  if (!String(p.abstract || '').trim() && !String(p.fulltext_excerpt || '').trim()) return 'missing';
  if (String(p.abstract || '').trim().length < 30) return 'partial';
  return 'ok';
}

function corpusStats(papers) {
  const years = papers.map(p => parseYearLocal(p.year)).filter(Boolean);
  const zh = papers.filter(p => p.lang !== 'en').length;
  const en = papers.filter(p => p.lang === 'en').length;
  const ok = papers.filter(p => qualityOf(p) === 'ok').length;
  const partial = papers.filter(p => qualityOf(p) === 'partial').length;
  const missing = papers.filter(p => qualityOf(p) === 'missing').length;
  return {
    count: papers.length,
    years: years.length ? [Math.min(...years), Math.max(...years)] : null,
    zh,
    en,
    ok,
    partial,
    missing,
  };
}

function setStats(papers, sourceLabel) {
  const s = corpusStats(papers);
  if (!s.count) {
    $('#statPapers').textContent = '—';
    $('#statYears').textContent = '—';
    $('#statLangs').textContent = '—';
    $('#statQuality').textContent = '—';
    return;
  }
  $('#statPapers').textContent = String(s.count);
  $('#statYears').textContent = s.years ? `${s.years[0]}–${s.years[1]}` : '年份未知';
  $('#statLangs').textContent = `${s.zh} / ${s.en}`;
  $('#statQuality').textContent = s.missing
    ? `${s.ok}+${s.partial}+${s.missing}缺`
    : `${s.ok}+${s.partial}`;
  const note = $('.stat-card .note');
  if (note && sourceLabel) {
    note.textContent = sourceLabel === 'demo'
      ? '演示语料只保留题录、摘要与摘录，不上传 PDF 原件；所有计算在浏览器本地完成。'
      : '当前语料来自你粘贴或上传的文本，只保留在本次页面会话中；所有计算在本地完成。';
  }
}

function qualityBadge(p) {
  const q = qualityOf(p);
  if (q === 'ok') return '<span class="q-ok">完整摘要</span>';
  if (q === 'partial') return '<span class="q-partial">部分摘要</span>';
  return '<span class="q-missing">缺摘要</span>';
}

function renderCorpus() {
  const papers = state.papers;
  const wrap = $('#corpusBlock');
  if (!papers.length) {
    wrap.hidden = true;
    $('#readyCount').textContent = '0';
    $('#analyzeBtn').disabled = true;
    setStats([], state.source);
    return;
  }
  wrap.hidden = false;
  $('#analyzeBtn').disabled = false;
  $('#readyCount').textContent = String(papers.length);
  $('#corpusTitle').textContent = `当前清单（${papers.length} 篇）`;
  $('#corpusSub').textContent = state.source === 'demo' ? '演示语料 · 点击行可查看摘要' : '自备语料 · 点击行可查看摘要';
  setStats(papers, state.source);

  const s = corpusStats(papers);
  const chips = [`共 ${s.count} 篇`, `完整 ${s.ok}`, `部分 ${s.partial}`];
  if (s.missing) chips.push(`缺摘要 ${s.missing}`);
  chips.push(`中 ${s.zh} / 英 ${s.en}`);
  const reviewCount = (state.skipped || []).filter(x => x.reason === 'needs_review').length;
  const dupCount = (state.skipped || []).filter(x => x.reason === 'duplicate').length;
  if (reviewCount || dupCount) {
    const parts = [];
    if (reviewCount) parts.push(`${reviewCount} 不可用`);
    if (dupCount) parts.push(`${dupCount} 重复`);
    chips.push(`已排除 ${reviewCount + dupCount} 篇（${parts.join(' / ')}）`);
  }
  $('#corpusChips').innerHTML = chips.map(c => `<span class="mini-chip">${esc(c)}</span>`).join('');

  const rows = papers.map((p) => {
    const q = qualityOf(p);
    const dup = p.duplicateOf ? `<span class="tag-dup">重复版本 → ${esc(p.duplicateOf)}</span>` : '';
    const author = p.authors ? `${esc(p.authors)} · ` : '';
    return `<tr data-paper="${escAttr(p.id)}" tabindex="0" aria-label="查看文献 ${escAttr(p.title)}">
      <td style="white-space:nowrap;color:#6b6a66">${esc(p.id)}</td>
      <td><div class="cell-title">${esc(p.title)}${dup}</div><div class="cell-sub">${author}${esc(p.venue || '来源未标注')}</div></td>
      <td style="white-space:nowrap">${esc(p.year || '未知')}</td>
      <td style="white-space:nowrap">${p.lang === 'en' ? '英文' : '中文'}</td>
      <td style="white-space:nowrap">${qualityBadge(p)}</td>
      <td style="white-space:nowrap"><button class="row-action" type="button" data-action="remove" data-id="${escAttr(p.id)}">移除</button></td>
    </tr>`;
  }).join('');
  $('#corpusTable').innerHTML = `<table><thead><tr><th>ID</th><th>标题 / 作者</th><th>年份</th><th>语言</th><th>摘要状态</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;

  const skipped = state.skipped || [];
  if (skipped.length) {
    $('#skippedWrap').hidden = false;
    $('#skippedSummary').textContent = `已排除/跳过 ${skipped.length} 篇（未进入当前清单）`;
    $('#skippedList').innerHTML = skipped.slice(0, 80).map((x) => {
      const reason = x.reasonLabel || ({
        needs_review: '质量不可用（扫描/乱码）',
        duplicate: '重复版本',
        no_text: '缺少摘要/摘录',
        over_chars: '超过单篇字符上限',
        over_limit: '超过总篇数上限',
      }[x.reason] || x.reason || '已跳过');
      return `<li>${esc(x.id || '—')} ${esc(x.title || '')} · ${esc(reason)}</li>`;
    }).join('');
  } else {
    $('#skippedWrap').hidden = true;
    $('#skippedList').innerHTML = '';
  }

  const warnings = state.importWarnings || [];
  $('#importWarnings').textContent = warnings.length
    ? `导入提示：${warnings.slice(0, 6).join('；')}${warnings.length > 6 ? `；另有 ${warnings.length - 6} 条` : ''}`
    : '';
}

function invalidateReport() {
  state.report = null;
  $('#showReportBtn').hidden = true;
}

function removePaper(id) {
  const idx = state.papers.findIndex(p => p.id === id);
  if (idx < 0) return;
  const [removed] = state.papers.splice(idx, 1);
  invalidateReport();
  renderCorpus();
  toast(`已移除「${removed.title}」`);
  if (!state.papers.length) showImportView();
}

/* ---------------- demo corpus ---------------- */

function demoUrl() {
  return new URL('../data/corpus.json', import.meta.url);
}

async function fetchDemo(force = false) {
  if (state.demo && !force) return state.demo;
  const res = await fetch(demoUrl(), { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.papers)) throw new Error('corpus.json 缺少 papers 数组');
  state.demo = data;
  return data;
}

function demoAnalysisSet(data) {
  const all = Array.isArray(data.papers) ? data.papers : [];
  const analysis = all.filter(p => p.quality !== 'needs_review' && !p.duplicateOf);
  const skipped = all
    .filter(p => p.quality === 'needs_review' || p.duplicateOf)
    .map(p => ({
      id: p.id,
      title: p.title,
      reason: p.duplicateOf ? 'duplicate' : 'needs_review',
      reasonLabel: p.duplicateOf ? `重复版本（指向 ${p.duplicateOf}）` : '质量不可用（扫描/乱码）',
    }));
  return { analysis, skipped };
}

async function loadDemo() {
  const buttons = [$('#loadDemoBtn'), $('#loadDemoBtn2')];
  buttons.forEach(b => { b.disabled = true; });
  try {
    const data = await fetchDemo();
    const { analysis, skipped } = demoAnalysisSet(data);
    state.papers = analysis;
    state.skipped = skipped;
    state.importWarnings = [];
    state.source = 'demo';
    invalidateReport();
    renderCorpus();
    setImportTab('demo');
    hideErrors();
    $('#demoStatus').textContent = `内置语料 ${data.papers.length} 篇 → 分析集 ${analysis.length} 篇`;
    $('#demoMetaLine').textContent = `已载入 ${analysis.length} 篇 · 点击下方清单查看摘要`;
    toast(`已加载演示语料 ${analysis.length} 篇`);
  } catch (err) {
    const hint = location.protocol === 'file:'
      ? '当前以 file:// 直接打开，浏览器会阻止读取 data/corpus.json。请在本目录运行 python -m http.server 后访问。'
      : '请检查 data/corpus.json 是否存在且为有效 JSON。';
    showErrors([`无法读取演示语料：${err.message}`, hint], '演示语料加载失败');
    $('#demoStatus').textContent = '演示语料不可用，可使用粘贴或上传';
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
}

/* ---------------- paste ---------------- */

function mergeResult(res, label, options = {}) {
  const added = res.papers || [];
  if (added.length) {
    state.papers = state.papers.concat(added);
    if (!state.source) state.source = label;
    else if (state.source !== label) state.source = 'mixed';
    if (!options.keepReport) invalidateReport();
  }
  if (res.skipped && res.skipped.length) {
    state.skipped = state.skipped.concat(res.skipped.map(s => ({
      ...s,
      reasonLabel: s.reason === 'duplicate' ? '重复文献（ID 或标题重复）'
        : s.reason === 'over_chars' ? `超过单篇 ${Constants.maxCharsPerPaper} 字符上限`
          : s.reason === 'over_limit' ? `超过 ${Constants.maxPapers} 篇总量上限` : s.reason,
    })));
  }
  if (res.warnings && res.warnings.length) {
    state.importWarnings = state.importWarnings.concat(res.warnings);
  }
  renderCorpus();
  return added;
}

function handlePaste() {
  const text = $('#pasteInput').value;
  const feedback = $('#pasteFeedback');
  if (!text.trim()) {
    feedback.textContent = '未检测到内容：请粘贴至少一篇文献。';
    showErrors(['未检测到内容'], '粘贴解析失败');
    return;
  }
  let res;
  try {
    res = parseFiles([{ name: '粘贴文本.txt', text }], { existingPapers: state.papers });
  } catch (err) {
    showErrors([`粘贴文本解析失败：${err.message}`], '粘贴解析失败');
    return;
  }
  const added = mergeResult(res, 'paste', { keepReport: res.errors.length > 0 });
  if (res.errors.length) {
    showErrors(res.errors, added.length ? `已加入 ${added.length} 篇，部分内容未导入` : '粘贴解析失败');
    feedback.textContent = added.length
      ? `已加入 ${added.length} 篇，部分内容未导入，详见顶部错误提示。`
      : '没有解析出可用文献，详见顶部错误提示。';
  } else {
    hideErrors();
    feedback.textContent = `已解析并加入 ${added.length} 篇（当前清单 ${state.papers.length} 篇）。`;
    toast(`已加入 ${added.length} 篇`);
  }
}

/* ---------------- file upload ---------------- */

function fileExt(name) {
  const m = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : '';
}

async function decodeFile(file) {
  const buf = await file.arrayBuffer();
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch (_) {
    try {
      text = new TextDecoder('gbk', { fatal: true }).decode(buf);
    } catch (_err) {
      throw new Error('UTF-8 与 GBK 解码均失败，请转换编码后重试');
    }
  }
  return text.replace(/^﻿/, '');
}

function renderFileList(records) {
  if (!records.length) {
    $('#fileList').innerHTML = '';
    return;
  }
  $('#fileList').innerHTML = records.map((r, i) => `
    <div class="file-row ${r.ok === false ? 'error' : ''}">
      <div><b>${esc(r.name)}</b><div class="meta">${(r.size / 1024).toFixed(1)} KB${r.detail ? ` · ${esc(r.detail)}` : ''}</div></div>
      <span class="tag">${esc(r.status)}</span>
    </div>`).join('');
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  $('#analyzeBtn').disabled = true;
  const records = files.map(f => ({ name: f.name, size: f.size, status: '读取中', detail: '', ok: null }));
  renderFileList(records);
  const entries = [];
  const errors = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const rec = records[i];
    const ext = fileExt(file.name);
    if (ext === '.pdf') {
      rec.status = '拒绝'; rec.ok = false; rec.detail = 'MVP 不支持 PDF';
      errors.push(`${file.name}：MVP 不支持 PDF，请粘贴摘要或转换为文本`);
      continue;
    }
    if (!['.txt', '.md', '.json', '.csv'].includes(ext)) {
      rec.status = '拒绝'; rec.ok = false; rec.detail = '不支持的文件类型';
      errors.push(`${file.name}：不支持的文件类型（仅支持 .txt/.md/.json/.csv）`);
      continue;
    }
    if (file.size > Constants.maxFileBytes) {
      rec.status = '拒绝'; rec.ok = false; rec.detail = '超过 10MB';
      errors.push(`${file.name}：文件 ${(file.size / 1024 / 1024).toFixed(1)}MB，超过单文件 10MB 上限`);
      continue;
    }
    try {
      const text = await decodeFile(file);
      entries.push({ name: file.name, text });
      rec.status = '已读取'; rec.ok = true;
    } catch (err) {
      rec.status = '失败'; rec.ok = false; rec.detail = err.message;
      errors.push(`${file.name}：${err.message}`);
    }
  }

  if (entries.length) {
    let res;
    try {
      res = parseFiles(entries, { existingPapers: state.papers });
    } catch (err) {
      renderFileList(records);
      $('#analyzeBtn').disabled = state.papers.length === 0;
      showErrors([...errors, `解析失败：${err.message}`], '文件导入失败');
      return;
    }
    const added = mergeResult(res, 'upload', { keepReport: errors.length > 0 || res.errors.length > 0 });
    if (added.length) {
      records.forEach((r) => { if (r.ok) { r.status = '已解析'; } });
    }
    errors.push(...res.errors);
    if (errors.length) {
      showErrors(errors, added.length ? `已加入 ${added.length} 篇，部分文件未导入` : '文件导入失败');
    } else {
      hideErrors();
      toast(`已加入 ${added.length} 篇`);
    }
  } else {
    showErrors(errors, '文件导入失败');
  }
  renderFileList(records);
  $('#analyzeBtn').disabled = state.papers.length === 0;
}

/* ---------------- analysis ---------------- */

async function runAnalysis() {
  if (!state.papers.length) {
    showErrors(['清单为空：请先加载演示语料，或粘贴/上传文献。'], '无法开始诊断');
    return;
  }
  hideErrors();
  state.status = 'analyzing';
  $('#view-import').hidden = true;
  $('#view-report').hidden = true;
  $('#view-analyzing').hidden = false;
  setSteps('analyzing');
  $('#analyzingSub').textContent = `将分析 ${state.papers.length} 篇文献；规则引擎在本地完成，不会上传任何内容。`;
  const wrap = $('#stages');
  wrap.innerHTML = STAGES.map((s, i) => `<div class="stage" data-i="${i}"><span class="tick">${i + 1}</span><span>${esc(s)}</span></div>`).join('');
  let report = null;
  let failure = null;
  try {
    for (let i = 0; i < STAGES.length; i += 1) {
      const el = wrap.querySelector(`[data-i="${i}"]`);
      if (i > 0) {
        const prev = wrap.querySelector(`[data-i="${i - 1}"]`);
        prev.classList.remove('running');
        prev.classList.add('done');
        prev.querySelector('.tick').textContent = '✓';
      }
      el.classList.add('running');
      await sleep(i === 0 ? 140 : 90);
    }
    report = analyzeCorpus(state.papers, {});
    const last = wrap.querySelector(`[data-i="${STAGES.length - 1}"]`);
    if (last) {
      last.classList.remove('running');
      last.classList.add('done');
      last.querySelector('.tick').textContent = '✓';
    }
    await sleep(160);
  } catch (err) {
    failure = err;
  }
  $('#view-analyzing').hidden = true;
  if (failure) {
    if (state.report) {
      showReportView();
    } else {
      showImportView();
    }
    showErrors([`分析失败：${failure.message}`], '诊断中断');
    return;
  }
  state.status = (report.warnings.length || report.corpus.untagged.length || !report.gaps.length || !report.conflicts.length)
    ? 'degraded' : 'report_ready';
  renderReport(report);
  showReportView();
}

/* ---------------- report: shared bits ---------------- */

function gapCard(g, compact = false) {
  return `<article class="gap-card">
    <div class="gap-top">
      <div>
        <div class="gap-title">${esc(g.rowLabel)} × ${esc(g.colLabel)}</div>
        <div class="gap-body">${esc(g.rationale)}</div>
      </div>
      <div style="text-align:right">
        <div class="score">${g.score.toFixed(2)}<small> / 1</small></div>
        <span class="gap-type">${esc(g.typeLabel)}</span>
      </div>
    </div>
    ${compact ? '' : `<div class="parts">
      <span class="part">缺口度 ${g.scoreParts.deficit.toFixed(2)}</span>
      <span class="part">支撑度 ${g.scoreParts.support.toFixed(2)}</span>
      <span class="part">冲突 ${g.scoreParts.conflict.toFixed(2)}</span>
      <span class="part">趋势 ${g.scoreParts.trend.toFixed(2)}</span>
      <span class="part">可行性 ${g.scoreParts.feasibility.toFixed(2)}</span>
    </div>`}
    <div class="ev-btn">
      <button class="btn small" type="button" data-action="gap-evidence" data-gap="${escAttr(g.id)}">查看证据 · ${g.evidence.length} 条（相邻文献）</button>
    </div>
  </article>`;
}

function reportNotice(report) {
  const issues = [];
  if (!report.overview.paperCount) {
    issues.push('证据不足，暂无法诊断：没有可用于分析的文献（缺少摘要/摘录）。');
  }
  if (report.corpus.untagged.length) {
    if (report.overview.paperCount && report.corpus.untagged.length === report.overview.paperCount) {
      issues.push(`全部 ${report.corpus.untagged.length} 篇未识别到主题词，请检查文献语言与受控词表。`);
    } else {
      issues.push(`${report.corpus.untagged.length} 篇未识别到主题词，未纳入主题矩阵。`);
    }
  }
  if (report.warnings.length) {
    issues.push(`${report.warnings.length} 条证据/结果在校验后被剔除或受限。`);
  }
  if (report.overview.paperCount && !report.gaps.length) {
    issues.push('未生成满足条件的候选缺口：eligible 组合有限，不伪造结果。');
  }
  if (report.overview.paperCount && !report.conflicts.length) {
    issues.push('当前语料未发现满足“双方各 ≥2 篇”的结论冲突。');
  }
  const el = $('#reportNotice');
  const text = $('#reportNoticeText');
  if (issues.length) {
    el.className = 'notice warn';
    const warnLines = report.warnings.length
      ? `<details style="margin-top:6px"><summary>查看剔除与限制提示</summary><ul>${report.warnings.slice(0, 12).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>`
      : '';
    text.innerHTML = `<b>结果受限：</b>${issues.map(esc).join(' ')}${warnLines}`;
  } else {
    el.className = 'notice';
    text.textContent = '报告由本地规则引擎生成；每条结论均附证据，可在抽屉中核对原文片段。仅核对到摘要/摘录，未核对全文。';
  }
}

function renderTopGaps(report) {
  const root = $('#topGaps');
  if (!report.gaps.length) {
    root.innerHTML = `<div class="empty">${report.overview.paperCount
      ? '当前语料未生成满足条件的候选缺口（eligible 组合有限）。可到「研究空白」查看覆盖矩阵。'
      : '证据不足，暂无法诊断。请返回导入，加入带摘要的文献后重试。'}</div>`;
    return;
  }
  root.innerHTML = report.gaps.slice(0, 5).map(g => gapCard(g, true)).join('');
}

function renderMatrixTabs(report) {
  const dims = [['method', '方法'], ['region', '地区'], ['object', '对象'], ['period', '时期']];
  $('#matrixTabs').innerHTML = dims.map(([k, label]) => `<button class="chip-btn ${state.matrixDim === k ? 'active' : ''}" type="button" data-action="matrix-tab" data-dim="${k}">${label}</button>`).join('');
}

function cellClass(cell) {
  if (!cell.eligible) return 'na';
  if (cell.zero) return 'zero';
  if (cell.thin) return 'thin';
  if (cell.count <= 2) return 's1';
  if (cell.count <= 4) return 's2';
  return 's3';
}

function renderMatrix(report) {
  const dim = state.matrixDim;
  const key = `topic${dim[0].toUpperCase()}${dim.slice(1)}`;
  const m = report.coverage[key];
  const root = $('#matrix');
  if (!m || !m.rows.length || !m.cols.length) {
    root.style.gridTemplateColumns = '1fr';
    root.innerHTML = '<div class="empty" style="border:none">没有可构建的矩阵：可能需要更多带主题标签与摘要的文献。</div>';
    $('#matrixHint').textContent = '';
    return;
  }
  const cols = m.cols.length + 1;
  root.style.gridTemplateColumns = `minmax(104px, 1.3fr) repeat(${m.cols.length}, minmax(64px, 1fr))`;
  const parts = [];
  parts.push('<div class="m-head">主题 \\ ' + esc(m.dimension === 'method' ? '方法' : m.dimension === 'region' ? '地区' : m.dimension === 'object' ? '对象' : '时期') + '</div>');
  m.cols.forEach((c) => {
    parts.push(`<div class="m-head">${esc(c.label)}<br><span style="font-weight:400">${c.count} 篇</span></div>`);
  });
  m.rows.forEach((r) => {
    parts.push(`<div class="m-row-label">${esc(r.label)}<span>${r.count}</span></div>`);
    m.cols.forEach((c) => {
      const cell = m.cells[`${r.value}|${c.value}`];
      const cls = cellClass(cell);
      const title = `${r.label} × ${c.label}：${cell.count} 篇 / 期望 ${cell.expected.toFixed(2)} 篇${cell.eligible ? (cell.zero ? ' · 零格' : cell.thin ? ' · 薄格' : '') : ' · 样本不足'}`;
      parts.push(`<button class="cell ${cls}" type="button" data-action="cell" data-dim="${dim}" data-row="${escAttr(r.value)}" data-col="${escAttr(c.value)}" title="${escAttr(title)}" aria-label="${escAttr(title)}">${cell.count}</button>`);
    });
  });
  root.innerHTML = parts.join('');
  $('#matrixHint').textContent = `N = ${m.N} 篇有主题标签的文献；eligible = 行 ≥ ${report.meta.options.minRow} 篇且列 ≥ ${report.meta.options.minCol} 篇。点击任意单元格可列出对应文献。兜底主题「人工智能」仅展示覆盖情况，不生成缺口与选题建议。`;
}

function renderGapFilters(report) {
  const types = [['all', '全部'], ['method', '方法缺口'], ['region', '地区缺口'], ['object', '对象缺口'], ['period', '时期缺口']];
  $('#gapFilters').innerHTML = types.map(([k, label]) => `<button class="chip-btn ${state.gapFilter === k ? 'active' : ''}" type="button" data-action="gap-filter" data-type="${k}">${label}</button>`).join('');
  $('#gapCountLabel').textContent = `共 ${report.gaps.length} 条候选缺口 · 按分数排序`;
}

function renderGaps(report) {
  const list = report.gaps.filter(g => state.gapFilter === 'all' || g.type === state.gapFilter);
  $('#gapList').innerHTML = list.length
    ? list.map(g => gapCard(g, false)).join('')
    : `<div class="empty">${report.gaps.length ? '该类别暂无满足条件的缺口。' : '当前语料未生成满足条件的候选缺口（eligible 组合有限）。'}</div>`;
}

function findingHtml(f, side, ci, i) {
  const sentence = f.evidence.sentence;
  const short = sentence.length > 150 ? `${sentence.slice(0, 150)}…` : sentence;
  return `<div class="finding">
    <div>${side === 'pos' ? '↑' : '↓'} ${esc(short)}</div>
    <div class="src">${esc(f.title)} · ${esc(f.year || '年份未知')} · 置信度 ${Number(f.confidence).toFixed(2)} ·
      <button type="button" data-action="conflict-evidence" data-c="${ci}" data-side="${side}" data-i="${i}">查看原文片段</button>
    </div>
  </div>`;
}

function renderConflicts(report) {
  if (!report.conflicts.length) {
    $('#conflictList').innerHTML = '<div class="empty">当前语料未发现显著的结论冲突（需同一结果变量、正负双方各 ≥2 篇不同文献）。</div>';
    return;
  }
  $('#conflictList').innerHTML = report.conflicts.map((c, ci) => `
    <article class="conflict-card">
      <div class="conflict-head">
        <div>
          <h4>${esc(c.label)}：方向不一致</h4>
          <div class="sub hint" style="margin-top:4px">冲突分 ${c.score.toFixed(2)} · ${c.pos.length} 正 / ${c.neg.length} 负</div>
        </div>
        <span class="pill ${c.type}">${esc(c.typeLabel)}</span>
      </div>
      <div class="conflict-cols">
        <div class="conflict-col"><h5>正向结论</h5>${c.pos.map((f, i) => findingHtml(f, 'pos', ci, i)).join('')}</div>
        <div class="conflict-col"><h5>负向结论</h5>${c.neg.map((f, i) => findingHtml(f, 'neg', ci, i)).join('')}</div>
      </div>
      <div class="explain">${esc(c.explanation)}</div>
      ${c.type === 'conditional' && c.differenceDimensions.length ? `<div class="explain">差异维度：${c.differenceDimensions.map(d => esc({ region: '地区', method: '方法', object: '对象' }[d] || d)).join('、')}</div>` : ''}
      <div class="caveat">⚠ ${esc(c.caveat)}</div>
    </article>`).join('');
}

function renderTrends(report) {
  const t = report.trends;
  if (!t.years.length) {
    $('#yearBars').innerHTML = '<div class="empty" style="border:none;width:100%">数据不足：分析集中没有有效年份。</div>';
    $('#yearLabels').innerHTML = '';
    $('#trendNote').textContent = '需要至少一篇带 4 位年份的文献才能计算年度分布与动量。';
    $('#topicTrends').innerHTML = '<div class="empty">数据不足。</div>';
    return;
  }
  const max = Math.max(...t.years.map(y => y.count), 1);
  $('#yearBars').innerHTML = t.years.map(y => `<div class="bar-col" title="${y.year} 年：${y.count} 篇"><div class="bar" style="height:${Math.max(3, y.count / max * 100)}%"></div></div>`).join('');
  $('#yearLabels').innerHTML = t.years.map(y => `<span>${String(y.year).slice(2)}</span>`).join('');
  $('#trendNote').textContent = t.insufficient
    ? '数据不足：缺少 maxYear-1 之前的文献，不输出动量数值。'
    : `maxYear = ${t.maxYear}；recent 为最近两年，prior 为更早年份；prior 覆盖 ${t.priorYearCount} 个年份。`;
  const statusLabel = { rising: '新兴', declining: '衰退', stable: '平稳', insufficient: '数据不足' };
  $('#topicTrends').innerHTML = t.topics.map(x => `
    <div class="trend-item">
      <div><b>${esc(x.label)}</b><div class="muted">${esc(x.note)}${x.momentum != null ? ` · 动量 ${x.momentum.toFixed(2)}` : ''}</div></div>
      <span class="badge ${x.status}">${statusLabel[x.status] || x.status}</span>
    </div>`).join('');
}

function renderSuggestions(report) {
  if (!report.suggestions.length) {
    $('#suggestionList').innerHTML = '<div class="empty">当前没有可生成的选题建议：需要至少一条带非部分摘要证据的候选缺口。</div>';
    return;
  }
  $('#suggestionList').innerHTML = report.suggestions.map((s, i) => `
    <article class="sug-card">
      <h4>${i + 1}. ${esc(s.title)}</h4>
      <div class="sug-row"><span class="k">研究问题</span><span>${esc(s.question)}</span></div>
      <div class="sug-row"><span class="k">为何现在</span><span>${esc(s.why)}</span></div>
      <div class="sug-row"><span class="k">设计建议</span><span>${esc(s.design)}</span></div>
      <div class="sug-row"><span class="k">识别风险</span><span>${esc(s.risk)}</span></div>
      <div class="sug-row"><span class="k">证据来源</span><span>${s.evidence.map(e => `[${esc(e.paperId)}] ${esc(e.title)}`).join('；')}</span></div>
      <div class="sug-actions">
        <button class="btn small" type="button" data-action="sug-all" data-s="${i}">查看证据（${s.evidence.length} 条）</button>
      </div>
    </article>`).join('');
}

function renderUntagged(report) {
  const untagged = report.corpus.untagged;
  const note = $('#untaggedNote');
  if (!untagged.length) {
    note.hidden = true;
    note.innerHTML = '';
    return;
  }
  note.hidden = false;
  note.innerHTML = `<b>未识别主题词（未纳入主题矩阵）：</b>${untagged.slice(0, 12).map(p => `${esc(p.id)} ${esc(p.title)}`).join('；')}${untagged.length > 12 ? `；另有 ${untagged.length - 12} 篇` : ''}`;
}

function renderReport(report) {
  state.report = report;
  state.matrixDim = 'method';
  state.gapFilter = 'all';
  const meta = report.meta;
  let time = String(meta.generatedAt || '').replace('T', ' ').replace('Z', '');
  const parsed = new Date(meta.generatedAt);
  if (!Number.isNaN(parsed.getTime())) {
    time = parsed.toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-');
  }
  $('#reportMeta').textContent = `代码 v${meta.codeVersion || '0.2'} · 算法 v${meta.algorithmVersion} · 词表 v${meta.lexiconVersion} · 生成于 ${time} · 语料短哈希 ${meta.corpusHash}`;
  $('#rcPapers').textContent = String(report.overview.paperCount);
  $('#rcGaps').textContent = String(report.gaps.length);
  $('#rcConflicts').textContent = String(report.conflicts.length);
  $('#rcSuggestions').textContent = String(report.suggestions.length);
  reportNotice(report);
  renderTopGaps(report);
  renderUntagged(report);
  renderMatrixTabs(report);
  renderMatrix(report);
  renderGapFilters(report);
  renderGaps(report);
  renderConflicts(report);
  renderTrends(report);
  renderSuggestions(report);
  setReportTab('overview');
}

function setReportTab(key) {
  $$('[data-rtab]').forEach((tab) => {
    const active = tab.dataset.rtab === key;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  ['overview', 'gaps', 'conflicts', 'trends', 'suggestions'].forEach((k) => {
    $(`#rpanel-${k}`).hidden = k !== key;
  });
}

/* ---------------- drawer ---------------- */

function fieldText(paper, field) {
  if (!paper) return '';
  if (field === 'title') return paper.title || '';
  if (field === 'fulltext_excerpt') return paper.fulltext_excerpt || '';
  return paper.abstract || '';
}

function highlightSource(source, sentence) {
  const src = String(source || '');
  const sent = String(sentence || '').trim();
  if (!src) return { html: '（无原文片段）', found: false };
  if (!sent) return { html: esc(src.slice(0, 1200)), found: false };
  const idx = src.indexOf(sent);
  if (idx < 0) return { html: esc(src.slice(0, 1600)) + (src.length > 1600 ? '…' : ''), found: false };
  const start = Math.max(0, idx - 260);
  const end = Math.min(src.length, idx + sent.length + 260);
  const html = `${start > 0 ? '…' : ''}${esc(src.slice(start, idx))}<mark>${esc(src.slice(idx, idx + sent.length))}</mark>${esc(src.slice(idx + sent.length, end))}${end < src.length ? '…' : ''}`;
  return { html, found: true };
}

function evidenceBlock(e) {
  const paper = state.papers.find(p => p.id === e.paperId);
  const source = fieldText(paper, e.field);
  const hl = highlightSource(source, e.sentence);
  return `<div class="ev-block">
    <div class="ev-label">${esc(e.paperId)} · ${esc(e.title || (paper && paper.title) || '')} · 来源字段：${esc(e.field || 'abstract')}</div>
    <div class="ev-sentence">${esc(e.sentence)}</div>
    <div class="ev-label">原文片段（已高亮）</div>
    <div class="source-text">${hl.html}</div>
    ${hl.found ? '' : '<div class="caveat">证据句未能在当前原文片段中定位，请核对摘要/摘录范围。</div>'}
  </div>`;
}

function openDrawer(title, meta, bodyHtml) {
  state.lastFocus = document.activeElement;
  $('#drawerTitle').textContent = title;
  $('#drawerMeta').textContent = meta || '';
  $('#drawerBody').innerHTML = bodyHtml;
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#drawerMask').classList.add('open');
  $('#drawerBody').scrollTop = 0;
  $('#drawerClose').focus();
}

function closeDrawer() {
  const drawer = $('#drawer');
  if (!drawer.classList.contains('open')) return;
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  $('#drawerMask').classList.remove('open');
  if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
    state.lastFocus.focus();
  }
}

function openPaper(id) {
  const p = state.papers.find(x => x.id === id);
  if (!p) {
    toast('未找到对应文献');
    return;
  }
  const abstract = String(p.abstract || '').trim();
  const excerpt = String(p.fulltext_excerpt || '').trim();
  const body = `
    <div class="ev-label">题录</div>
    <div class="source-text">${esc(p.title)}\n${esc(p.authors || '作者未标注')} · ${esc(p.year || '年份未知')} · ${p.lang === 'en' ? '英文' : '中文'} · ${p.quality === 'partial' ? '部分摘要' : '完整摘要'}</div>
    <div class="ev-label">摘要</div>
    <div class="source-text">${esc(abstract || '（无摘要）')}</div>
    ${excerpt ? `<div class="ev-label">原文摘录（前 4000 字，本页展示前 2000 字）</div><div class="source-text">${esc(excerpt.slice(0, 2000))}${excerpt.length > 2000 ? '…' : ''}</div>` : ''}
    <div class="drawer-note">仅核对到摘要/摘录，未核对全文。语料不包含 PDF 原件。</div>`;
  openDrawer(p.title, `${p.id} · ${p.authors || '作者未标注'} · ${p.year || '年份未知'}`, body);
}

function openEvidence(paperId, sentence, field) {
  const paper = state.papers.find(p => p.id === paperId);
  if (!paper) {
    toast('未找到对应文献');
    return;
  }
  let usedField = field || 'abstract';
  let source = fieldText(paper, usedField);
  let hl = highlightSource(source, sentence);
  // 来源字段优先级：abstract > fulltext_excerpt > title
  if (!hl.found || usedField !== 'abstract') {
    for (const f of ['abstract', 'fulltext_excerpt', 'title']) {
      const s = fieldText(paper, f);
      const h = highlightSource(s, sentence);
      if (h.found) {
        usedField = f;
        source = s;
        hl = h;
        break;
      }
    }
  }
  const body = `
    <div class="ev-label">证据句</div>
    <div class="ev-sentence">${esc(sentence || '（无证据句）')}</div>
    <div class="ev-label">原文片段（已高亮）</div>
    <div class="source-text">${hl.html}</div>
    ${hl.found ? '' : '<div class="caveat">证据句未能在原文片段中定位；请核对摘要/摘录范围。</div>'}
    <div class="drawer-note">仅核对到摘要/摘录，未核对全文。</div>`;
  openDrawer(`证据 · ${paper.title}`, `${paper.id} · ${paper.authors || '作者未标注'} · ${paper.year || '年份未知'} · 来源字段：${usedField}`, body);
}

function openGapEvidence(g) {
  const body = g.evidence.map(evidenceBlock).join('') + `
    <div class="drawer-note">零格/薄格缺口的证据来自相邻文献（同主题或同维度），用于说明该组合已有研究基础，不代表该组合已被研究。仅核对到摘要/摘录，未核对全文。</div>`;
  openDrawer(`${g.rowLabel} × ${g.colLabel}`, `${g.typeLabel} · 分数 ${g.score.toFixed(2)} · ${g.count} 篇 / 期望 ${g.expected.toFixed(2)} 篇`, body);
}

function openConflictEvidence(c, side, index) {
  const f = c[side] && c[side][index];
  if (!f) return;
  const body = evidenceBlock({ ...f.evidence, paperId: f.paperId, title: f.title }) + `
    <div class="drawer-note">冲突证据为规则引擎在单个子句中判定的方向，未核对上下文与全文。仅核对到摘要/摘录，未核对全文。</div>`;
  openDrawer(`${c.label} · ${side === 'pos' ? '正向' : '负向'}证据`, `${f.paperId} · ${f.year || '年份未知'} · 置信度 ${Number(f.confidence).toFixed(2)}`, body);
}

function openSuggestionEvidence(s, index) {
  const list = index == null ? s.evidence : [s.evidence[index]];
  const body = list.filter(Boolean).map(evidenceBlock).join('') + `
    <div class="drawer-note">建议证据只使用完整摘要文献；部分摘要不参与选题建议证据。仅核对到摘要/摘录，未核对全文。</div>`;
  openDrawer(`建议证据 · ${s.title}`, `对应缺口 ${s.gapId}`, body);
}

function openCell(dim, row, col) {
  if (!state.report) return;
  const key = `topic${dim[0].toUpperCase()}${dim.slice(1)}`;
  const m = state.report.coverage[key];
  if (!m) return;
  const r = m.rows.find(x => x.value === row);
  const c = m.cols.find(x => x.value === col);
  const cell = m.cells[`${row}|${col}`];
  if (!r || !c || !cell) return;
  const status = cell.count === 0 ? '零格' : cell.thin ? '薄格' : '有覆盖';
  const papers = cell.paperIds.map(id => state.papers.find(p => p.id === id)).filter(Boolean);
  const listHtml = papers.length
    ? papers.map(p => `<div class="ev-block"><div class="ev-label">${esc(p.id)} · ${esc(p.year || '年份未知')} · ${esc(p.title)}</div><button class="btn small" type="button" data-action="paper" data-id="${escAttr(p.id)}">查看本篇摘要</button></div>`).join('')
    : '<div class="empty">该组合没有文献（0 篇）。</div>';
  const body = `
    <div class="ev-label">矩阵单元格</div>
    <div class="source-text">${esc(r.label)} × ${esc(c.label)}\n实际 ${cell.count} 篇 / 期望 ${cell.expected.toFixed(2)} 篇 · ${status}${cell.eligible ? '' : ' · 样本不足'}</div>
    <div class="ev-label">对应文献（${papers.length} 篇）</div>
    ${listHtml}
    <div class="drawer-note">期望值 = 行篇数 × 列篇数 / 有主题标签文献数。仅核对到摘要/摘录，未核对全文。</div>`;
  openDrawer(`${r.label} × ${c.label}`, `主题 × ${dim === 'method' ? '方法' : dim === 'region' ? '地区' : dim === 'object' ? '对象' : '时期'}`, body);
}

function openHelp() {
  const body = `
    <div class="ev-label">三步走</div>
    <div class="source-text">1. 加载演示语料，或粘贴/上传自己的文献（.txt/.md/.json/.csv）。\n2. 点击「开始诊断」，在本地运行规则引擎。\n3. 查看缺口、冲突、趋势与建议；点开任意结论核对证据，再导出 Markdown/JSON。</div>
    <div class="ev-label">导入格式</div>
    <div class="source-text">粘贴/文本文件：每篇用独占一行的 --- 或 === 分隔；首行可为标题；支持行首元数据「标题: / 作者: / 年份:」。\nJSON：数组或 {"papers":[...]}，每项至少含 title。\nCSV：首行表头必须含 title，可选 abstract,authors,year,id。</div>
    <div class="ev-label">边界</div>
    <div class="source-text">MVP 不支持 PDF；单文件 ≤10MB，合并后最多 200 篇，单篇 ≤8 万字符。规则引擎只核对摘要/摘录，不核对全文。\n所有数据只在本页会话中处理，不写入 localStorage，也不上传。</div>`;
  openDrawer('使用说明', '缺口挖掘助手 MVP', body);
}

/* ---------------- export ---------------- */

function download(filename, text, mime) {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function exportReport(kind) {
  if (!state.report) {
    showErrors(['尚未生成可导出的报告，请先完成一次诊断。'], '导出失败');
    return;
  }
  try {
    const hash = state.report.meta.corpusHash;
    if (kind === 'md') {
      download(`缺口挖掘报告_${hash}.md`, toMarkdown(state.report), 'text/markdown');
    } else {
      download(`缺口挖掘报告_${hash}.json`, JSON.stringify(state.report, null, 2), 'application/json');
    }
    toast('已开始下载；若浏览器拦截，请允许下载或右键另存。');
  } catch (err) {
    showErrors([`导出失败：${err.message}`, '请允许浏览器下载，或使用右键另存。'], '导出失败');
  }
}

/* ---------------- event wiring ---------------- */

function bindStaticEvents() {
  $('#helpBtn').addEventListener('click', openHelp);
  $('#errorClose').addEventListener('click', hideErrors);
  $('#showReportBtn').addEventListener('click', showReportView);
  $('#backBtn').addEventListener('click', showImportView);

  $$('[data-imptab]').forEach(tab => tab.addEventListener('click', () => setImportTab(tab.dataset.imptab)));
  $$('[data-rtab]').forEach(tab => tab.addEventListener('click', () => setReportTab(tab.dataset.rtab)));

  $('#loadDemoBtn').addEventListener('click', loadDemo);
  $('#loadDemoBtn2').addEventListener('click', loadDemo);
  $('#pasteJumpBtn').addEventListener('click', () => {
    setImportTab('paste');
    $('#pasteInput').focus();
  });
  $('#uploadJumpBtn').addEventListener('click', () => {
    setImportTab('upload');
    $('#dropzone').focus();
  });
  $('#parsePasteBtn').addEventListener('click', handlePaste);
  $('#clearBtn').addEventListener('click', () => {
    state.papers = [];
    state.skipped = [];
    state.importWarnings = [];
    state.source = null;
    invalidateReport();
    renderCorpus();
    showImportView();
    toast('清单已清空');
  });
  $('#analyzeBtn').addEventListener('click', runAnalysis);
  $('#exportMdBtn').addEventListener('click', () => exportReport('md'));
  $('#exportJsonBtn').addEventListener('click', () => exportReport('json'));

  const input = $('#fileInput');
  const dropzone = $('#dropzone');
  const pick = () => input.click();
  $('#pickFileBtn').addEventListener('click', (e) => { e.stopPropagation(); pick(); });
  dropzone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    pick();
  });
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick();
    }
  });
  input.addEventListener('change', () => {
    handleFiles(input.files);
    input.value = '';
  });
  ['dragenter', 'dragover'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add('drag');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag');
    });
  });
  dropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  });

  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#drawerMask').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab' && $('#drawer').classList.contains('open')) {
      const focusables = $$('#drawer button, #drawer a[href], #drawer textarea, #drawer input, #drawer [tabindex]:not([tabindex="-1"])')
        .filter(el => !el.disabled && el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  $('#corpusTable').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const tr = e.target.closest('tr[data-paper]');
    if (tr) openPaper(tr.dataset.paper);
  });
  $('#corpusTable').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tr = e.target.closest('tr[data-paper]');
    if (!tr) return;
    e.preventDefault();
    openPaper(tr.dataset.paper);
  });

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'remove') {
      e.stopPropagation();
      removePaper(el.dataset.id);
      return;
    }
    if (action === 'matrix-tab') {
      state.matrixDim = el.dataset.dim;
      if (state.report) {
        renderMatrixTabs(state.report);
        renderMatrix(state.report);
      }
      return;
    }
    if (action === 'gap-filter') {
      state.gapFilter = el.dataset.type;
      if (state.report) {
        renderGapFilters(state.report);
        renderGaps(state.report);
      }
      return;
    }
    if (!state.report) return;
    if (action === 'gap-evidence') {
      const g = state.report.gaps.find(x => x.id === el.dataset.gap);
      if (g) openGapEvidence(g);
      return;
    }
    if (action === 'cell') {
      openCell(el.dataset.dim, el.dataset.row, el.dataset.col);
      return;
    }
    if (action === 'conflict-evidence') {
      const c = state.report.conflicts[Number(el.dataset.c)];
      if (c) openConflictEvidence(c, el.dataset.side, Number(el.dataset.i));
      return;
    }
    if (action === 'sug-all') {
      const s = state.report.suggestions[Number(el.dataset.s)];
      if (s) openSuggestionEvidence(s, null);
      return;
    }
    if (action === 'paper') {
      openPaper(el.dataset.id);
    }
  });
}

/* ---------------- init ---------------- */

async function init() {
  bindStaticEvents();
  setImportTab('demo');
  renderCorpus();
  $('#analyzeBtn').disabled = true;
  if (location.protocol === 'file:') {
    showErrors([
      '当前以 file:// 直接打开：浏览器会阻止读取 data/corpus.json，ES module 也可能受限。',
      '请在本目录运行 python -m http.server 8000，然后访问 http://localhost:8000/。',
    ], '建议使用本地 HTTP 服务');
  }
  try {
    const data = await fetchDemo();
    const { analysis } = demoAnalysisSet(data);
    $('#demoStatus').textContent = `内置语料 ${data.papers.length} 篇 → 分析集 ${analysis.length} 篇（点击加载）`;
    $('#demoMetaLine').textContent = `内置分析集 ${analysis.length} 篇 · 2014–2026 · 中 34 / 英 8`;
  } catch (err) {
    const hint = location.protocol === 'file:'
      ? '请通过本地 HTTP 服务打开，例如 python -m http.server 8000。'
      : '请确认 data/corpus.json 存在且为有效 JSON。';
    showErrors([`无法读取内置演示语料：${err.message}`, hint, '你仍可以使用粘贴或上传导入自己的文献。'], '演示语料不可用');
    $('#demoStatus').textContent = '演示语料不可用，可使用粘贴或上传';
    $('#demoMetaLine').textContent = 'data/corpus.json 未能读取';
  }
}

init().catch((err) => {
  showFatal(`页面初始化失败：${err.message}`);
});
