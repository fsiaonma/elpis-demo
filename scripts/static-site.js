'use strict';

/**
 * 静态导出用到的页面与资源处理（scripts/export-report.js 调用）。
 *
 * 构建出来的页面默认从 `/dist/prod/` 取文件；导出的目录可能放在任何路径下，
 * 所以这里把这些地址改成相对的，并且只拷贝静态入口用得到的文件。
 */

const fs = require('fs');
const path = require('path');

/** 构建产物里写死的地址前缀。 */
const BUILD_BASE = '/dist/prod/';
/** 导出页在任何脚本运行之前写好的全局变量：构建文件所在的完整地址。 */
const BASE_GLOBAL = 'window.__RESUME_STUDIO_BASE__';
/** 导出页写给报告页的信息：`{ resumeId, indexUrl? }`。 */
const STATIC_GLOBAL = 'window.__RESUME_STUDIO_STATIC__';

/** 站点图标里的图形：一页简历，中间是六维画像。与 docs/site/icon.svg 同一份，底色由外层给。 */
const ICON_GLYPH = '<g fill="none" stroke="#070914" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.4 5.6h7.9l5.3 5.3v13.5a2 2 0 0 1-2 2H10.4a2 2 0 0 1-2-2V7.6a2 2 0 0 1 2-2z"/><path d="M18.1 5.8v3.5a1.8 1.8 0 0 0 1.8 1.8h3.5"/></g><path d="M16 13.4 20.1 15.9 18.9 20.6 16 22.9 12.3 20.9 11.9 16z" fill="#070914"/>';
/** 完整图标（带渐变底），直接写进页面，任何目录层级下都能用。 */
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7c8cff"/><stop offset="50%" stop-color="#a78bfa"/><stop offset="100%" stop-color="#5eead4"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/>${ICON_GLYPH}</svg>`;
const ICON_LINK = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(ICON_SVG)}">`;
/** 页头品牌位里的图标：底色用 .brand-mark 自己的渐变。 */
const BRAND_MARK = `<span class="brand-mark"><svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">${ICON_GLYPH}</svg></span>`;

class ExportError extends Error {}

/**
 * 构建后的脚本里，凡是以构建地址开头的字符串，都换成「页面给的地址 + 剩下的部分」。
 * 前面留一个空格：压缩后的代码里有 return`…` 这种写法，不能和关键字粘在一起。
 */
function rewriteScriptBase(source) {
  const rewritten = source.replaceAll(/([`'"])\/dist\/prod\//g, ` ${BASE_GLOBAL}+$1`);
  if (rewritten.includes(BUILD_BASE)) {
    throw new ExportError(`构建后的脚本里有一处 ${BUILD_BASE} 的写法，导出不知道怎么改写。`);
  }
  return rewritten;
}

/** 构建后的样式在 `css/` 里，构建目录下的其它文件在它的上一级。 */
function rewriteStyleBase(source) {
  const rewritten = source.replaceAll(/url\((["']?)\/dist\/prod\//g, 'url($1../');
  if (rewritten.includes(BUILD_BASE)) {
    throw new ExportError(`构建后的样式里有一处 ${BUILD_BASE} 的写法，导出不知道怎么改写。`);
  }
  return rewritten;
}

/** 页面模板里列出的样式和脚本，相对构建目录。 */
function templateAssets(template) {
  const collect = (pattern) => [...template.matchAll(pattern)].map((match) => match[1]);
  return {
    css: collect(/<link rel="stylesheet" href="\/dist\/prod\/([^"]+)">/g),
    js: collect(/<script type="module" src="\/dist\/prod\/([^"]+)"/g),
  };
}

function listFiles(dir, relative = '') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listFiles(dir, name));
    } else if (entry.isFile()) {
      files.push(name);
    }
  }
  return files;
}

/**
 * 从入口列出的文件出发，找出页面真正用得到的构建文件：脚本和样式里提到了谁，就把谁带上，一层层找下去。
 * 文件名里带内容哈希，按文件名查找不会认错。
 *
 * `assets/` 下的 `.js` 是 Worker 脚本（代码编辑器的），不是页面的资源，报告页不会启动它们，不拷贝。
 */
function collectAppFiles(buildDir, entryFiles) {
  const all = listFiles(buildDir);
  const wanted = new Set();
  const queue = [...entryFiles];

  while (queue.length > 0) {
    const file = queue.pop();
    if (wanted.has(file)) continue;
    if (!all.includes(file)) {
      throw new ExportError(`页面模板列出的文件不在构建目录里：${file}`);
    }
    wanted.add(file);
    if (!/\.(js|css)$/.test(file)) continue;

    const content = fs.readFileSync(path.join(buildDir, file), 'utf8');
    for (const candidate of all) {
      if (wanted.has(candidate)) continue;
      if (candidate.startsWith('assets/') && candidate.endsWith('.js')) continue;
      if (content.includes(path.posix.basename(candidate))) {
        queue.push(candidate);
      }
    }
  }

  return [...wanted].sort();
}

/** 把选中的构建文件拷到 `appDir`，地址改成相对的；再带上页面起始用的 normalize.css。 */
function copyApp(buildDir, files, normalizeCss, appDir) {
  fs.rmSync(appDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });

  for (const file of files) {
    const from = path.join(buildDir, file);
    const to = path.join(appDir, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (file.endsWith('.js')) {
      fs.writeFileSync(to, rewriteScriptBase(fs.readFileSync(from, 'utf8')));
    } else if (file.endsWith('.css')) {
      fs.writeFileSync(to, rewriteStyleBase(fs.readFileSync(from, 'utf8')));
    } else {
      fs.copyFileSync(from, to);
    }
  }

  fs.copyFileSync(normalizeCss, path.join(appDir, 'normalize.css'));
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 可以放进 `<script>` 里的 JSON。 */
function scriptJson(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

/**
 * 一份报告的页面。
 * @param options.appBase 构建文件相对页面的位置，以 `/` 结尾
 * @param options.info 写给报告页的信息：`{ resumeId, indexUrl? }`
 */
function renderPage({ title, appBase, css, js, info }) {
  return [
    '<!DOCTYPE html>',
    '<html class="dark" lang="zh-CN">',
    '<head>',
    '\t<meta charset="utf-8">',
    '\t<meta name="viewport" content="width=device-width, initial-scale=1">',
    `\t<title>${escapeHtml(title)}</title>`,
    `\t${ICON_LINK}`,
    `\t<link rel="stylesheet" href="${appBase}normalize.css">`,
    ...css.map((file) => `\t<link rel="stylesheet" href="${appBase}${file}">`),
    '\t<script>',
    // 写成完整地址：构建后的脚本是相对它自己的位置去找文件的，不是相对页面。
    `\t\t${BASE_GLOBAL} = new URL(${scriptJson(appBase)}, document.baseURI).href;`,
    `\t\t${STATIC_GLOBAL} = ${scriptJson(info)};`,
    '\t</script>',
    '</head>',
    '<body style="margin: 0;">',
    '\t<div id="root"></div>',
    ...js.map((file) => `\t<script type="module" src="${appBase}${file}" crossorigin></script>`),
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

const THEME_LABEL = {
  midnight: { zh: '午夜', en: 'Midnight' },
  paper: { zh: '白纸', en: 'Paper' },
  emerald: { zh: '翡翠', en: 'Emerald' },
  navy: { zh: '藏青', en: 'Navy' },
  sunset: { zh: '落日', en: 'Sunset' },
  graphite: { zh: '石墨', en: 'Graphite' },
  mint: { zh: '薄荷', en: 'Mint' },
  violet: { zh: '紫藤', en: 'Violet' },
};

function formatNumber(value) {
  return Number(value).toLocaleString('zh-CN');
}

function galleryTotals(entries) {
  let traceRows = 0;
  let seconds = 0;
  for (const entry of entries) {
    traceRows += entry.traceRows ?? 0;
    seconds += entry.seconds ?? 0;
  }
  return {
    reports: entries.length,
    real: entries.filter((entry) => !entry.simulated).length,
    simulated: entries.filter((entry) => entry.simulated).length,
    traceRows,
    seconds: Math.round(seconds),
  };
}

/** 六个维度的小雷达图，纯 SVG（画廊浅色主题）。 */
function renderRadar(scores) {
  const size = 132;
  const center = size / 2;
  const radius = 50;
  const count = scores.length;
  const point = (index, ratio) => {
    const angle = (-90 + (360 / count) * index) * (Math.PI / 180);
    return `${(center + Math.cos(angle) * radius * ratio).toFixed(1)},${(center + Math.sin(angle) * radius * ratio).toFixed(1)}`;
  };
  const ring = (ratio) => scores.map((_, index) => point(index, ratio)).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map((ratio) => `<polygon class="ring" points="${ring(ratio)}"/>`);
  const spokes = scores.map((_, index) => {
    const [x, y] = point(index, 1).split(',');
    return `<line class="ring" x1="${center}" y1="${center}" x2="${x}" y2="${y}"/>`;
  });
  const shape = scores.map((item, index) => point(index, Math.max(0, Math.min(100, item.score)) / 100)).join(' ');
  const label = scores.map((item) => `${item.name} ${item.score}`).join('，');
  return [
    `<svg class="rs-radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(label)}">`,
    ...rings,
    ...spokes,
    `<polygon class="shape" points="${shape}"/>`,
    '</svg>',
  ].join('');
}

function renderScoreBlock(entry) {
  const top = entry.topJob;
  if (!top) {
    return [
      '<p class="rs-score rs-score--none">—</p>',
      '<p class="rs-match" data-lang="zh">没有匹配结果</p>',
      '<p class="rs-match" data-lang="en" hidden>No match results</p>',
    ].join('');
  }
  if (top.disqualified) {
    return [
      '<p class="rs-score rs-score--bad" data-lang="zh">未过门槛</p>',
      '<p class="rs-score rs-score--bad" data-lang="en" hidden>Below threshold</p>',
      `<p class="rs-match">${escapeHtml(top.title)} · ${escapeHtml(top.company)}</p>`,
    ].join('');
  }
  return [
    `<p class="rs-score">${top.total}</p>`,
    `<p class="rs-match" data-lang="zh">最高匹配 · ${escapeHtml(top.title)} · ${escapeHtml(top.company)}</p>`,
    `<p class="rs-match" data-lang="en" hidden>Top match · ${escapeHtml(top.title)} · ${escapeHtml(top.company)}</p>`,
  ].join('');
}

function renderCard(entry) {
  const href = `${escapeHtml(entry.slug)}/`;
  const scores = Array.isArray(entry.scores) ? entry.scores : [];
  const pill = entry.simulated
    ? '<span class="rs-pill rs-pill--sim" data-lang="zh">模拟简历</span><span class="rs-pill rs-pill--sim" data-lang="en" hidden>Sample résumé</span>'
    : '<span class="rs-pill rs-pill--real" data-lang="zh">模拟简历</span><span class="rs-pill rs-pill--real" data-lang="en" hidden>Sample résumé</span>';
  const pillNote = entry.simulated
    ? '<span class="rs-theme-badge" data-lang="zh">模拟分析</span><span class="rs-theme-badge" data-lang="en" hidden>Simulated run</span>'
    : '<span class="rs-theme-badge" data-lang="zh">真实分析</span><span class="rs-theme-badge" data-lang="en" hidden>Real run</span>';
  const theme = entry.theme && THEME_LABEL[entry.theme];
  const themeBadge = theme
    ? `<span class="rs-theme-badge" data-lang="zh">${theme.zh}外观</span><span class="rs-theme-badge" data-lang="en" hidden>${theme.en} theme</span>`
    : '<span class="rs-theme-badge" data-lang="zh">原样页</span><span class="rs-theme-badge" data-lang="en" hidden>Default UI</span>';

  return [
    '\t\t<li class="gallery-card">',
    '\t\t\t<div class="gallery-card-top">',
    '\t\t\t\t<div>',
    `\t\t\t\t\t<a class="name" href="${href}">${escapeHtml(entry.candidate || entry.fileName)}</a>`,
    `\t\t\t\t\t<p class="headline">${escapeHtml(entry.headline || '')}</p>`,
    '\t\t\t\t</div>',
    '\t\t\t\t<div class="badges">',
    pill,
    pillNote,
    themeBadge,
    '\t\t\t\t</div>',
    '\t\t\t</div>',
    '\t\t\t<div class="gallery-card-body">',
  `\t\t\t\t<p class="rs-file">${escapeHtml(entry.fileName)}</p>`,
    '\t\t\t\t<div class="rs-card-visual">',
    scores.length >= 3 ? renderRadar(scores) : '',
    `\t\t\t\t\t<div class="rs-score-wrap">${renderScoreBlock(entry)}</div>`,
    '\t\t\t\t</div>',
    '\t\t\t\t<div class="metrics metrics--rs">',
    `\t\t\t\t\t<div class="metric"><b>${entry.dimensions}</b><span data-lang="zh">维度</span><span data-lang="en" hidden>dims</span></div>`,
    `\t\t\t\t\t<div class="metric"><b>${entry.jobs}</b><span data-lang="zh">岗位</span><span data-lang="en" hidden>jobs</span></div>`,
    `\t\t\t\t\t<div class="metric"><b>${entry.traceRows}</b><span data-lang="zh">步骤</span><span data-lang="en" hidden>steps</span></div>`,
    `\t\t\t\t\t<div class="metric"><b>${entry.seconds}</b><span>s</span></div>`,
    '\t\t\t\t</div>',
    '\t\t\t</div>',
    '\t\t\t<div class="gallery-card-foot">',
    `\t\t\t\t<p class="made" data-lang="zh">分析于 ${escapeHtml(entry.analysedAt.slice(0, 10))} · <a href="${href}report.json">report.json</a></p>`,
    `\t\t\t\t<p class="made" data-lang="en" hidden>Analysed ${escapeHtml(entry.analysedAt.slice(0, 10))} · <a href="${href}report.json">report.json</a></p>`,
    `\t\t\t\t<a class="btn btn-outline btn-sm" href="${href}" data-lang="zh">打开报告</a>`,
    `\t\t\t\t<a class="btn btn-outline btn-sm" href="${href}" data-lang="en" hidden>Open report</a>`,
    '\t\t\t</div>',
    '\t\t</li>',
  ].join('\n');
}

/** 报告列表页：与 docs/site 官网同风格的画廊。 */
function renderIndex(entries) {
  const totals = galleryTotals(entries);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>案例画廊 · 智能简历分析</title>
	${ICON_LINK}
	<meta name="description" content="Static analysis reports exported from elpis-demo Resume Studio: profile, job matching, and agent traces.">
	<link rel="stylesheet" href="../site/site.css">
</head>
<body>
	<header class="site-header">
		<a class="brand" href="../">
			${BRAND_MARK}
			<span class="brand-text">
				<strong>Resume Studio</strong>
				<span data-lang="zh">证据链上的简历分析</span>
				<span data-lang="en" hidden>Audit-ready résumé analysis</span>
			</span>
		</a>
		<nav class="site-nav">
			<a href="../" data-lang="zh">首页</a>
			<a href="../" data-lang="en" hidden>Home</a>
			<a href="./" class="active" data-lang="zh">案例画廊</a>
			<a href="./" class="active" data-lang="en" hidden>Gallery</a>
			<a href="https://github.com/fsiaonma/elpis-demo" class="nav-github" rel="noopener noreferrer">GitHub</a>
			<div class="lang-switch" aria-label="Language">
				<button type="button" data-lang="zh" class="active">中文</button>
				<button type="button" data-lang="en">EN</button>
			</div>
		</nav>
	</header>
	<div class="page-hero">
		<h1 data-lang="zh">案例画廊</h1>
		<h1 data-lang="en" hidden>Gallery</h1>
		<p class="lead" data-lang="zh">九份可离线打开的分析报告：页面与线上一致，含六维画像、岗位排行、差距清单与完整步骤 trace。绿色「模拟简历」标签代表真实分析运行；黄色代表连模型判定也是模拟的，但分数仍由同一套规则引擎计算。</p>
		<p class="lead" data-lang="en" hidden>Nine offline reports—the same Vue analysis page as production. Green sample résumé badges mark a real analysis run; yellow marks simulated judgments with the same scoring rules.</p>
		<div class="gallery-stats">
			<span class="gallery-stat"><b>${formatNumber(totals.reports)}</b><span data-lang="zh">份报告</span><span data-lang="en" hidden>reports</span></span>
			<span class="gallery-stat"><b>${formatNumber(totals.real)}</b><span data-lang="zh">真实分析</span><span data-lang="en" hidden>real runs</span></span>
			<span class="gallery-stat"><b>${formatNumber(totals.simulated)}</b><span data-lang="zh">模拟分析</span><span data-lang="en" hidden>simulated</span></span>
			<span class="gallery-stat"><b>${formatNumber(totals.traceRows)}</b><span data-lang="zh">条 trace（合计）</span><span data-lang="en" hidden>trace rows</span></span>
		</div>
	</div>
	<ul class="gallery-grid">
${entries.map(renderCard).join('\n')}
	</ul>
	<footer class="site-footer">
		<div class="site-footer-inner">
			<p data-lang="zh">由 <a href="https://github.com/fsiaonma/elpis-demo">elpis-demo</a> 的 <code>npm run export</code> 生成并提交到 <code>docs/resume-studio/</code>。报告页不能在这里发起新的分析。</p>
			<p data-lang="en" hidden>Generated by <code>npm run export</code> in <a href="https://github.com/fsiaonma/elpis-demo">elpis-demo</a> into <code>docs/resume-studio/</code>. You cannot start new analyses from these static pages.</p>
		</div>
	</footer>
	<script src="../site/site.js"></script>
</body>
</html>
`;
}

/** 把新导出的报告并进已有的列表；同一次运行的报告替换旧的。同一类里最近分析的排在前面。 */
function mergeEntries(existing, added) {
  const bySlug = new Map(existing.map((entry) => [entry.slug, entry]));
  for (const entry of added) {
    bySlug.set(entry.slug, entry);
  }
  // 真实运行的排在模拟数据前面。
  return [...bySlug.values()].sort(
    (a, b) => Number(Boolean(a.simulated)) - Number(Boolean(b.simulated)) || b.analysedAt.localeCompare(a.analysedAt),
  );
}

/** `dir` 下包含 `needles` 中任意一个字符串的文件。 */
function filesContaining(dir, needles) {
  const buffers = needles.map((needle) => Buffer.from(needle, 'utf8'));
  if (buffers.length === 0) return [];
  return listFiles(dir)
    .filter((file) => {
      const content = fs.readFileSync(path.join(dir, file));
      return buffers.some((needle) => content.includes(needle));
    })
    .sort();
}

module.exports = {
  ExportError,
  collectAppFiles,
  copyApp,
  filesContaining,
  mergeEntries,
  renderIndex,
  renderPage,
  templateAssets,
};
