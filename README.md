# 缺口挖掘助手（Gap Mining Assistant）MVP v0.2

对一批已有文献做结构化诊断：抽取主题、方法、地区、对象、结果变量与时期标签，构建覆盖矩阵，识别研究空白与结论冲突，生成带证据的候选选题，并导出 Markdown / JSON。

- 纯静态前端：无构建步骤、无 npm 依赖、无 CDN、无外部请求。
- 数据不出浏览器：不上传、不写入 localStorage；刷新后需重新导入。
- 输出为规则引擎生成的**候选线索**，不是文献事实或学术结论。

## 公网链接

- GitHub Pages：<https://hjy19960324.github.io/gap-mining-assistant/>
- 代码仓库：<https://github.com/Hjy19960324/gap-mining-assistant>
- 部署方式：`main` 分支根目录；GitHub Pages；`.nojekyll` 已就位。

> 页面首次打开后需点击「加载演示语料（42 篇）」；若显示「正在读取内置语料摘要」，等待片刻或刷新即可。

## 运行方式

在本目录（`06-MVP/`）启动任意静态 HTTP 服务：

```bash
python -m http.server 8000
```

然后访问 <http://localhost:8000/>。

> 必须使用 HTTP 服务，不能直接双击 `index.html`。`file://` 下浏览器会阻止 `fetch` 读取 `data/corpus.json`，ES module 也可能受限。页面会给出提示，此时仍可粘贴/上传，但演示语料不可用。

## 目录结构

```text
06-MVP/
├── index.html          页面骨架
├── .nojekyll           GitHub Pages 忽略 Jekyll（保留以下划线开头的文件/目录）
├── README.md
├── data/
│   └── corpus.json     演示语料（58 篇入库，分析集 42 篇）
└── assets/
    ├── styles.css      样式（墨蓝/米白、serif 标题、矩阵色阶）
    ├── engine.js       纯函数分析引擎（无 DOM / 无网络 / 无随机）
    └── app.js          UI 与交互（ES module，import engine.js）
```

所有资源路径均为相对路径，可直接部署在 GitHub Pages 的子路径（如 `/gap-mining-assistant/`）。`.nojekyll` 为空文件即可。

## 功能

- **演示语料**：读取 `data/corpus.json`，排除 `quality == "needs_review"`（14 篇）与 `duplicateOf != null`（2 篇），载入 42 篇分析集（36 完整 + 6 部分；中 34 / 英 8；2014–2026）。
- **粘贴导入**：独占一行的 `---` 或 `===` 分隔；首行标题；支持行首 `标题:/作者:/年份:` 元数据；空文本提示「未检测到内容」。
- **文件导入**：`.txt/.md/.json/.csv`，多文件合并；UTF-8 失败回退 GBK；处理 BOM/CRLF/引号内逗号与换行；拒绝 PDF；单文件 ≤10MB、合并后 ≤200 篇、单篇 ≤8 万字符；错误逐项提示，不清空旧报告。
- **清单**：标题、年份、语言、摘要状态（完整/部分/缺失）、重复版本标记；点击行查看摘要与摘录；可移除单篇。
- **分析**：受控词表标注（主题单标签按优先级；方法/地区/对象/结果多标签；时期按 `year < 2022`）；四张覆盖矩阵；零格/薄格缺口；同 outcome 正负结论冲突；主题动量；五因子缺口评分；一对一选题建议；证据子串校验。
- **报告**：总览 Top 5、矩阵切换、缺口清单与类别筛选、冲突正负对照、趋势柱状图、选题建议五槽位、证据抽屉（高亮证据句、原文片段、核对范围提示、矩阵格文献列表）。
- **导出**：Markdown 固定 8 章顺序（§0–§8）；JSON 为完整 Report。导出物不含密钥。
- **可访问性/响应式**：键盘可达、焦点可见；375px 无页面横向溢出，矩阵在容器内横向滚动。

## 引擎 API（`assets/engine.js`）

引擎为 ES module，可被 Node 直接 `import`（Node 22+ 支持 `.js` 语法自动识别；本项目自测使用 Node 24）。

```js
import {
  Constants, LEXICON,
  analyzeCorpus, parseTxt, parseCsv, parseJson, parseFiles,
  toMarkdown, computeHash, llm,
} from './assets/engine.js';
```

| 导出 | 说明 |
| --- | --- |
| `Constants` | 算法/词表版本、上限、阈值、评分权重（冻结对象） |
| `LEXICON` | 附录 C 受控词表 v1.0 |
| `analyzeCorpus(papers, options?)` | 输入文献数组，返回完整 `Report`；`options` 可覆盖阈值；`options.generatedAt` 仅用于报告时间戳 |
| `parseTxt(text, options?)` | 返回 `{papers, errors, warnings, empty}` |
| `parseCsv(text, options?)` | 同上；缺 `title` 表头时 `fatal: true` |
| `parseJson(text, options?)` | 同上；接受数组或 `{papers:[...]}` |
| `parseFiles(files, options?)` | `files: [{name,text}]`；逐文件分派、去重、总量/单篇上限；返回 `{papers, errors, warnings, skipped, empty}` |
| `toMarkdown(report)` | 固定 8 章 Markdown |
| `computeHash(text)` | FNV-1a 32 位，返回 8 位十六进制短哈希 |
| `llm` | P2 空接口：`enabled: false`；`enhance(report, opts)` 返回未启用说明，不发网络请求 |

`Report` 主要字段：`meta`（算法/词表版本、generatedAt、corpusHash、阈值快照）、`corpus`（统计、纳入 ID、排除项、untagged）、`overview`、`themes`、`coverage`（四张矩阵）、`conflicts`、`trends`、`gaps`、`suggestions`、`warnings`。每条 Gap/Conflict finding/Suggestion 都含 `evidence[]`：`{paperId,title,field,sentence,start,end}`。

### 关键口径

- 矩阵 `N` = 有 topic 标签的文献数；`expected = rowTotal * colTotal / N`；`eligible = rowTotal >= 3 && colTotal >= 3`。
- 零格 `count == 0`；薄格 `count <= floor(expected * 0.5)`；兜底主题 `AItech` 不生成缺口与建议。
- 冲突：同一 outcome；每篇保留置信度最高的一条；双方各 ≥2 篇不同文献；置信度 <0.62 不参与；地区 Jaccard <0.2 记为条件性冲突；partial 不参与。
- 缺口评分：`0.35*deficit + 0.25*support + 0.20*conflict + 0.10*trend + 0.10*feasibility`。
- 趋势：最近两年 vs 更早年份；无 prior 文献输出「数据不足」。
- 确定性：同一输入两次分析，除 `meta.generatedAt` 外结果一致；短哈希基于纳入文献的规范化内容。

### P2 LLM 接口契约

本轮仅预留、默认关闭：

```js
llm.enabled // false
await llm.enhance(report, opts)
// => { enabled:false, report:null, message:'...' }
```

界面不出现 API Key 输入框；不发起任何网络请求；导出物不包含密钥。

## 已知限制

- 规则引擎不做语义理解：中文按词表字面匹配，主题标签可能有噪声；冲突方向依赖方向词、否定词与 8 字符邻近规则，可能误判。
- 只使用 `title / abstract / fulltext_excerpt`，不解析 PDF；证据抽屉固定提示「仅核对到摘要/摘录，未核对全文」。
- 冲突检测的两个结果簇可能来自不同样本、方法与测量口径；报告中标注为候选并附 caveat。
- 小语料外推风险：缺口为候选线索；eligible 组合不足时如实显示、不伪造。
- 已知观察项：缺口为 1–4 条时，页面显示实际条数，但尚未额外提示「eligible 组合有限」（当前仅 0 条时提示）；计划下一版修复，不影响演示语料 12 条的验收路径。
- 不作 PDF 解析、文献检索、真实 LLM 调用、localStorage、打印、多语言、矩阵筛选。
- 性能目标为 42 篇 ≤5s、200 篇 ≤15s（近两年 Chrome/Edge、常规桌面）；实际耗时受设备影响。
- 刷新页面后语料与报告不保留（本轮无持久化）。

## 自测（开发侧）

```bash
node --check assets/engine.js
node --check assets/app.js
python -m http.server 8000
```

开发侧用无头 Edge 截图核对导入页与报告页；生产验收由 Test / Accept 独立执行，本文不构成验收结论。
