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

/** 报告列表页：纯 HTML，不带脚本。 */
function renderIndex(entries) {
  const cards = entries.map((entry) => {
    const facts = [
      `<span><b>${entry.dimensions}</b> 个维度</span>`,
      `<span><b>${entry.jobs}</b> 个岗位</span>`,
      `<span><b>${entry.traceRows}</b> 条步骤</span>`,
      `<span><b>${entry.seconds}</b> s</span>`,
    ];
    const top = entry.topJob
      ? `<p class="top">最高匹配：${escapeHtml(entry.topJob.title)} · ${escapeHtml(entry.topJob.company)} <b>${entry.topJob.total}</b></p>`
      : '';
    return [
      '\t\t<li class="card">',
      `\t\t\t<a class="name" href="${escapeHtml(entry.slug)}/">${escapeHtml(entry.fileName)}</a>`,
      `\t\t\t<p class="facts">${facts.join('')}</p>`,
      ...(top ? [`\t\t\t${top}`] : []),
      `\t\t\t<p class="made">分析于 ${escapeHtml(entry.analysedAt.slice(0, 10))} · <a href="${escapeHtml(entry.slug)}/report.json">report.json</a> <code title="运行记录编号">${escapeHtml(entry.runId.slice(0, 8))}</code></p>`,
      '\t\t</li>',
    ].join('\n');
  });

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>Resume Studio 分析报告 · elpis-demo</title>
	<style>
		body { margin: 0; background: #141414; color: #e5eaf3; font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", Helvetica, Arial, sans-serif; }
		main { max-width: 960px; margin: 0 auto; padding: 48px 24px 64px; }
		h1 { margin: 0 0 8px; font-size: 28px; }
		a { color: #409eff; text-decoration: none; }
		a:hover { text-decoration: underline; }
		.lead { margin: 0 0 32px; color: #a3a6ad; max-width: 720px; }
		ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
		.card { border: 1px solid #414243; border-radius: 8px; padding: 16px 18px; background: #1d1e1f; }
		.name { font-size: 18px; font-weight: 600; }
		.top, .made { margin: 4px 0 0; font-size: 13px; color: #a3a6ad; }
		.facts { margin: 12px 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: #a3a6ad; }
		.facts b, .top b { color: #e5eaf3; font-weight: 600; }
		code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: #8d9095; }
		footer { margin-top: 40px; font-size: 13px; color: #8d9095; max-width: 720px; }
	</style>
</head>
<body>
	<main>
		<h1>Resume Studio 分析报告</h1>
		<p class="lead">「简历作战室」对一份简历的分析结果：六维能力画像（每一维都能点开看评分标准的出处和简历里的证据）、岗位匹配排行与差距清单，以及这次分析里队长和每个 worker 走过的每一步。</p>
		<ul>
${cards.join('\n')}
		</ul>
		<footer>这些页面由 <a href="https://github.com/fsiaonma/elpis-demo">elpis-demo</a> 的 <code>npm run export</code> 生成：页面就是线上的分析报告页，数据取自一次真实分析留下的运行记录，没有服务端，不能在这里发起新的分析。</footer>
	</main>
</body>
</html>
`;
}

/** 把新导出的报告并进已有的列表；同一次运行的报告替换旧的。最近分析的排在前面。 */
function mergeEntries(existing, added) {
  const bySlug = new Map(existing.map((entry) => [entry.slug, entry]));
  for (const entry of added) {
    bySlug.set(entry.slug, entry);
  }
  return [...bySlug.values()].sort((a, b) => b.analysedAt.localeCompare(a.analysedAt));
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
