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

/** 六个维度的小雷达图，纯 SVG。 */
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
    `<svg class="radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(label)}">`,
    ...rings,
    ...spokes,
    `<polygon class="shape" points="${shape}"/>`,
    '</svg>',
  ].join('');
}

function renderCard(entry) {
  const href = `${escapeHtml(entry.slug)}/`;
  const scores = Array.isArray(entry.scores) ? entry.scores : [];
  const top = entry.topJob;
  let score = '<p class="score score--none">—</p><p class="job">没有匹配结果</p>';
  if (top && top.disqualified) {
    score = `<p class="score score--bad">未过门槛</p><p class="job">${escapeHtml(top.title)} · ${escapeHtml(top.company)}</p>`;
  } else if (top) {
    score = `<p class="score">${top.total}</p><p class="job">最高匹配 · ${escapeHtml(top.title)} · ${escapeHtml(top.company)}</p>`;
  }
  // 两种都是模拟简历：绿色那份跑过真实分析，黄色的连模型判定也是模拟的。
  const tag = entry.simulated
    ? '<span class="tag tag--sim">模拟简历</span>'
    : '<span class="tag">模拟简历</span>';
  return [
    '\t\t\t<li>',
    `\t\t\t\t<a class="card" href="${href}">`,
    '\t\t\t\t\t<div class="card-head">',
    `\t\t\t\t\t\t<div><h2>${escapeHtml(entry.candidate || entry.fileName)}</h2><p class="headline">${escapeHtml(entry.headline || '')}</p></div>`,
    `\t\t\t\t\t\t${tag}`,
    '\t\t\t\t\t</div>',
    '\t\t\t\t\t<div class="card-body">',
    `\t\t\t\t\t\t${scores.length >= 3 ? renderRadar(scores) : ''}`,
    `\t\t\t\t\t\t<div class="match">${score}</div>`,
    '\t\t\t\t\t</div>',
    `\t\t\t\t\t<p class="file">${escapeHtml(entry.fileName)}</p>`,
    '\t\t\t\t\t<p class="facts">',
    `\t\t\t\t\t\t<span><b>${entry.dimensions}</b> 维度</span><span><b>${entry.jobs}</b> 岗位</span><span><b>${entry.traceRows}</b> 步骤</span><span><b>${entry.seconds}</b> s</span>`,
    `\t\t\t\t\t\t<time>${escapeHtml(entry.analysedAt.slice(0, 10))}</time>`,
    '\t\t\t\t\t</p>',
    '\t\t\t\t</a>',
    '\t\t\t</li>',
  ].join('\n');
}

/** 报告列表页：纯 HTML，不带脚本。 */
function renderIndex(entries) {
  const real = entries.filter((entry) => !entry.simulated).length;
  const simulated = entries.length - real;
  const summary = [`${entries.length} 份报告`, real ? `${real} 份真实分析` : '', simulated ? `${simulated} 份模拟分析` : '']
    .filter(Boolean)
    .join(' · ');
  const simulatedNote = simulated
    ? '这里用的都是模拟简历。绿色标签的报告取自一次真实分析留下的运行记录；黄色标签的报告，模型的判定也是模拟的，分数、排序与差距清单由线上同一套规则算出。'
    : '数据取自真实分析留下的运行记录。';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>Resume Studio 分析报告 · elpis-demo</title>
	<style>
		:root { --bg: #0a0c11; --surface: #11141b; --surface-2: #161a23; --border: rgba(255,255,255,.07); --border-strong: rgba(255,255,255,.16); --text: #e9ebf2; --muted: #8b93a7; --faint: #5b6377; --accent: #7c8cff; --accent-2: #5eead4; --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
		* { box-sizing: border-box; }
		body { margin: 0; min-height: 100vh; color: var(--text); font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", Helvetica, Arial, sans-serif; background: radial-gradient(1200px 520px at 15% -10%, rgba(124,140,255,.2), transparent 60%), radial-gradient(900px 460px at 100% 0%, rgba(94,234,212,.1), transparent 60%), var(--bg); background-attachment: fixed; -webkit-font-smoothing: antialiased; }
		a { color: inherit; text-decoration: none; }
		main { max-width: 1200px; margin: 0 auto; padding: 72px 32px 80px; }
		.eyebrow { margin: 0 0 18px; font-size: 12px; font-weight: 600; letter-spacing: .26em; text-transform: uppercase; color: var(--accent); }
		h1 { margin: 0 0 20px; font-size: clamp(34px, 5vw, 52px); font-weight: 650; line-height: 1.12; letter-spacing: .01em; background: linear-gradient(100deg, #fff 20%, #b9c2ff 60%, var(--accent-2)); -webkit-background-clip: text; background-clip: text; color: transparent; }
		.lead { margin: 0; max-width: 720px; font-size: 16px; line-height: 1.8; color: var(--muted); }
		.summary { display: flex; align-items: center; gap: 16px; margin: 56px 0 20px; font-size: 13px; color: var(--muted); }
		.summary::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, var(--border-strong), transparent); }
		ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 20px; }
		.card { position: relative; display: block; height: 100%; padding: 24px 24px 18px; border: 1px solid var(--border); border-radius: 16px; background: linear-gradient(160deg, rgba(124,140,255,.07), transparent 42%), var(--surface); box-shadow: 0 18px 40px -24px rgba(0,0,0,.7); transition: transform .25s cubic-bezier(.22,1,.36,1), border-color .25s, box-shadow .25s; }
		.card:hover { transform: translateY(-4px); border-color: rgba(124,140,255,.5); box-shadow: 0 24px 48px -20px rgba(124,140,255,.28); }
		.card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
		h2 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: .04em; }
		.headline { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
		.tag { flex-shrink: 0; padding: 2px 10px; border-radius: 999px; font-size: 12px; color: #4ade80; background: rgba(74,222,128,.1); border: 1px solid rgba(74,222,128,.28); }
		.tag--sim { color: #fbbf24; background: rgba(251,191,36,.1); border-color: rgba(251,191,36,.3); }
		.card-body { display: flex; align-items: center; gap: 20px; margin: 18px 0 14px; }
		.radar { flex-shrink: 0; width: 132px; height: 132px; }
		.radar .ring { fill: none; stroke: rgba(255,255,255,.09); stroke-width: 1; }
		.radar .shape { fill: rgba(124,140,255,.28); stroke: #8f9cff; stroke-width: 1.5; stroke-linejoin: round; filter: drop-shadow(0 0 6px rgba(124,140,255,.6)); }
		.match { min-width: 0; }
		.score { margin: 0; font: 600 46px/1 var(--mono); letter-spacing: -.02em; background: linear-gradient(120deg, var(--accent), var(--accent-2)); -webkit-background-clip: text; background-clip: text; color: transparent; }
		.score--bad { font-family: inherit; font-size: 20px; line-height: 46px; letter-spacing: .08em; white-space: nowrap; background: none; color: #f87171; }
		.score--none { background: none; color: var(--faint); }
		.job { margin: 10px 0 0; font-size: 12px; line-height: 1.6; color: var(--muted); }
		.file { margin: 0; padding-top: 14px; border-top: 1px solid var(--border); font-size: 12px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.facts { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 8px 0 0; font-size: 12px; color: var(--muted); }
		.facts b { font: 500 12px var(--mono); color: var(--text); }
		.facts time { margin-left: auto; font-family: var(--mono); color: var(--faint); }
		footer { margin-top: 56px; padding-top: 24px; border-top: 1px solid var(--border); max-width: 820px; font-size: 13px; line-height: 1.8; color: var(--faint); }
		footer a { color: #a5b0ff; }
		footer a:hover { color: var(--accent-2); }
		code { font: 12px var(--mono); padding: 1px 6px; border-radius: 4px; background: var(--surface-2); color: var(--muted); }
		@media (max-width: 640px) { main { padding: 48px 16px 56px; } ul { grid-template-columns: 1fr; } }
	</style>
</head>
<body>
	<main>
		<p class="eyebrow">elpis-demo · Resume Studio</p>
		<h1>简历作战室 · 分析报告</h1>
		<p class="lead">一份简历交给一支多智能体小队：队长读简历、同时派出画像与匹配两个 worker。每份报告里有六维能力画像（每一维都能点开看评分标准的出处和简历里的证据）、岗位匹配排行与差距清单，以及这次分析走过的每一步。</p>
		<p class="summary">${summary}</p>
		<ul>
${entries.map(renderCard).join('\n')}
		</ul>
		<footer>
			<p>${simulatedNote}</p>
			<p>这些页面由 <a href="https://github.com/fsiaonma/elpis-demo">elpis-demo</a> 的 <code>npm run export</code> 生成：页面就是线上的分析报告页，没有服务端，不能在这里发起新的分析。</p>
		</footer>
	</main>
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
