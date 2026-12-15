#!/usr/bin/env node
'use strict';

/**
 * 把一次（或几次）简历分析导出成一组静态文件，放到任何静态托管上都能打开。
 *
 *   npm run export -- <runId> [<runId>…] [--simulated] [--out <目录>]
 *
 * runId 是 `data/trace/` 里那次 studio-supervisor 运行记录的编号。不带 `--out` 时写到 `docs/resume-studio`，
 * GitHub Pages 以 `docs/` 为根。
 *
 * `--simulated` 再加上 8 份模拟报告（scripts/simulate-reports.js）：简历和模型的判定是编的，
 * 分数和排序由线上同一套规则算出。模拟报告在页面上有明确标注。
 *
 * 导出的页面就是线上的分析报告页，数据不再问服务端，而是读同目录的 `report.json`。
 * `report.json` 是用服务端同一套整理函数，从运行记录和简历表那一行算出来的：不调模型，不需要服务在跑。
 *
 * 一次分析的结果平时只在服务的内存里，重启就没了；运行记录（步骤）和简历表那一行是落了盘的，
 * 所以导出只依赖这两样。需要 MySQL 能连上。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const moment = require('moment');

const {
  ExportError,
  collectAppFiles,
  copyApp,
  filesContaining,
  mergeEntries,
  renderIndex,
  renderPage,
  templateAssets,
} = require('./static-site.js');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'app/public/dist/prod');
const TEMPLATE = path.join(ROOT, 'app/public/dist/entry.static.tpl');
const DEFAULT_OUT = 'docs/resume-studio';
const SUPERVISOR = 'studio-supervisor';

function mergeDeep(target, source) {
  for (const key of Object.keys(source)) {
    const sourceValue = source[key];
    const targetValue = target[key];
    if (
      sourceValue && typeof sourceValue === 'object' && !Array.isArray(sourceValue) &&
      targetValue && typeof targetValue === 'object' && !Array.isArray(targetValue)
    ) {
      mergeDeep(targetValue, sourceValue);
      continue;
    }
    target[key] = sourceValue;
  }
  return target;
}

function loadConfig() {
  const configDir = path.join(ROOT, 'config');
  const merged = {};
  mergeDeep(merged, require(path.join(configDir, 'config.default.js')));
  const localPath = path.join(configDir, 'config.local.js');
  if (fs.existsSync(localPath)) {
    mergeDeep(merged, require(localPath));
  }
  return merged;
}

function parseArgs(argv) {
  const runIds = [];
  let out = DEFAULT_OUT;
  let simulated = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      out = argv[i + 1];
      i += 1;
      if (!out) throw new ExportError('--out 后面要跟一个目录。');
    } else if (arg.startsWith('--out=')) {
      out = arg.slice('--out='.length);
    } else if (arg === '--simulated') {
      simulated = true;
    } else if (arg.startsWith('-')) {
      throw new ExportError(`不认识的参数：${arg}`);
    } else {
      runIds.push(arg);
    }
  }
  if (runIds.length === 0 && !simulated) {
    throw new ExportError(
      '用法：npm run export -- <runId> [<runId>…] [--simulated] [--out <目录>]\n' +
      `runId 是 data/trace/ 里 ${SUPERVISOR} 那次运行记录的文件名（不带 .json）。\n` +
      '--simulated 再加上 8 份模拟报告。',
    );
  }
  return { runIds: [...new Set(runIds)], simulated, out: path.resolve(ROOT, out) };
}

function runNpm(script) {
  const result = spawnSync('npm', ['run', script], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  if (result.status !== 0) {
    throw new ExportError(`npm run ${script} 失败：\n${(result.stdout + result.stderr).trim().split('\n').slice(-30).join('\n')}`);
  }
}

/** 先构建。前端构建失败时也会以 0 退出，所以再看一眼页面模板是不是这次写出来的。 */
function build() {
  const startedAt = Date.now();
  runNpm('build:modules');
  runNpm('build:prod');
  if (!fs.existsSync(TEMPLATE) || fs.statSync(TEMPLATE).mtimeMs < startedAt - 1000) {
    throw new ExportError(`前端构建没有写出 ${path.relative(ROOT, TEMPLATE)}，请单独跑 npm run build:prod 看报错。`);
  }
}

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function readRun(traceDir, runId) {
  if (!/^[\w-]+$/.test(runId)) {
    throw new ExportError(`运行记录编号不对：${runId}`);
  }
  const file = path.join(traceDir, `${runId}.json`);
  if (!fs.existsSync(file)) {
    throw new ExportError(`找不到运行记录：${path.relative(ROOT, file)}`);
  }
  const run = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (run.agentName !== SUPERVISOR) {
    throw new ExportError(`${runId} 是 ${run.agentName} 的运行记录；要导出的是 ${SUPERVISOR}（一次完整的简历分析）的记录。`);
  }
  if (!Array.isArray(run.steps) || !run.steps.some((step) => step.type === 'final')) {
    throw new ExportError(`${runId} 这次分析没有跑完（没有最后一步），不导出。`);
  }
  const resumeId = parseMaybeJson(run.input)?.resumeId;
  if (typeof resumeId !== 'string' || !resumeId) {
    throw new ExportError(`${runId} 的输入里没有 resumeId。`);
  }
  return { run, resumeId };
}

/** 用服务端同一套函数，把一次运行记录整理成报告页要的两份数据。 */
async function buildReport(run, resumeId, row) {
  const report = require(path.join(ROOT, 'dist/modules/resume/analyze-report.js'));
  const session = require(path.join(ROOT, 'dist/modules/resume/analysis-session.js'));

  const steps = run.steps;
  if (!report.resumeStepSucceeded(steps)) {
    throw new ExportError(`${run.runId} 这次分析里简历没有读成功，不导出。`);
  }

  const parsed = parseMaybeJson(row.parsed);
  if (!parsed || typeof parsed !== 'object') {
    throw new ExportError(`简历 ${resumeId} 在 t_resume 里没有解析结果（parsed 为空）。画像的技能墙要用它，不导出。`);
  }
  // 画像的分数和技能墙是从「判级 + 整份简历」算出来的；整份简历不在运行记录里，从简历表放回去。
  session.rememberResume(resumeId, parsed);

  const startedAt = Date.parse(run.createdAt);
  if (!Number.isFinite(startedAt)) {
    throw new ExportError(`${run.runId} 的运行记录没有开始时间（createdAt）。`);
  }

  const output = String(run.output ?? '');
  const profile = await report.resolveProfilePayload(steps, resumeId);
  const match = report.resolveMatchPayload(steps);

  let progress = report.syncProgressSteps(steps, report.createInitialProgressSteps(startedAt), startedAt, {
    profilePayloadReady: Array.isArray(profile?.dimensions) && profile.dimensions.length > 0,
    matchPayloadReady: Array.isArray(match?.jobs) && match.jobs.length > 0,
  });
  if (!report.findDelegation(steps, 'profile-analyst') && !report.findDelegation(steps, 'match-scorer')) {
    progress = report.markAllWorkersFailed(progress);
  }
  const unfinished = progress.filter((step) => step.status !== 'done' && step.status !== 'failed');
  if (unfinished.length > 0) {
    throw new ExportError(`${run.runId} 整理出来的进度里还有没结束的步骤（${unfinished.map((step) => step.key).join('、')}），不导出。`);
  }

  const degraded = report.appendWorkerPayloadDegraded(
    report.buildDegradedList(steps, output),
    steps,
    profile,
    match,
  );
  const error = report.resolveAnalyzeError(steps, output, degraded);

  const analyze = {
    // 简历表里的状态可能停在旧值上（服务中途重启过）；这里以这次运行为准：简历读成功了，就是已解析。
    status: 'parsed',
    steps: progress,
    trace: report.flattenSupervisorTrace(steps),
    runId: run.runId,
    profile,
    match,
    degraded,
    cand_name: row.cand_name ?? parsed.basic?.name ?? '',
    email: parsed.basic?.email ?? '',
    top_degree: row.top_degree ?? '',
    last_company: row.last_company ?? '',
    skill_count: row.skill_count ?? 0,
    ...(error ? { error } : {}),
  };

  const resume = {
    id: row.id,
    fileName: row.file_name,
    uploadedAt: moment(row.uploaded_at).format('YYYY-MM-DD HH:mm:ss'),
    status: '已解析',
  };

  return { runId: run.runId, resumeId, resume, analyze };
}

function entryOf(slug, report, run) {
  const { analyze } = report;
  const times = analyze.steps.flatMap((step) => [step.startedAt, step.endedAt]).filter(Number.isFinite);
  const top = Array.isArray(analyze.match?.jobs) ? analyze.match.jobs[0] : null;
  return {
    slug,
    runId: report.runId,
    simulated: Boolean(report.simulated),
    theme: report.theme || null,
    fileName: report.resume.fileName,
    // 姓名只取第一行：解析出来的姓名有时会把下一行也带上。
    candidate: String(analyze.cand_name ?? '').split('\n')[0].trim(),
    headline: [analyze.last_company, analyze.top_degree].filter(Boolean).join(' · '),
    scores: (analyze.profile?.dimensions ?? []).map((item) => ({ name: item.dimension, score: Number(item.score ?? 0) })),
    analysedAt: run.createdAt,
    dimensions: Array.isArray(analyze.profile?.dimensions) ? analyze.profile.dimensions.length : 0,
    jobs: Array.isArray(analyze.match?.jobs) ? analyze.match.jobs.length : 0,
    traceRows: analyze.trace.length,
    seconds: times.length > 0 ? Number(((Math.max(...times) - Math.min(...times)) / 1000).toFixed(1)) : 0,
    topJob: top
      ? {
          title: String(top.title ?? top.jobTitle ?? ''),
          company: String(top.company ?? ''),
          total: Number(Number(top.total ?? top.score ?? 0).toFixed(1)),
          disqualified: Boolean(top.disqualified),
        }
      : null,
  };
}

/** 不该出现在公开目录里的字符串：配置里的密钥、口令，以及这台机器上的路径。 */
function forbiddenStrings(config) {
  const secrets = new Set();
  const walk = (value, key) => {
    if (value && typeof value === 'object') {
      for (const [childKey, child] of Object.entries(value)) walk(child, childKey);
      return;
    }
    if (typeof value !== 'string' || value.length < 6) return;
    if (/key|secret|password|token/i.test(key)) secrets.add(value);
  };
  walk(config, '');
  return [...secrets, ROOT, os.homedir()];
}

async function main() {
  const { runIds, simulated, out } = parseArgs(process.argv.slice(2));
  // 打分用的几个模块按当前目录找规则文件。
  process.chdir(ROOT);
  const config = loadConfig();
  const traceDir = path.resolve(ROOT, config.ai?.store?.trace || './data/trace');

  // 先读运行记录：编号写错了就不必等构建。
  const runs = runIds.map((runId) => readRun(traceDir, runId));

  console.log('构建中…');
  build();

  const mysql = require('mysql2/promise');
  const connection = await mysql.createConnection(config.db.connection);
  const reports = [];
  try {
    for (const { run, resumeId } of runs) {
      const [rows] = await connection.query('SELECT * FROM t_resume WHERE id = ?', [resumeId]);
      if (rows.length === 0) {
        throw new ExportError(`${run.runId} 分析的简历 ${resumeId} 不在 t_resume 里了，不导出。`);
      }
      reports.push({ run, report: await buildReport(run, resumeId, rows[0]) });
    }
    if (simulated) {
      const { buildSimulatedReports } = require('./simulate-reports.js');
      reports.push(...(await buildSimulatedReports({ root: ROOT, connection })));
    }
  } finally {
    await connection.end();
  }

  const template = fs.readFileSync(TEMPLATE, 'utf8');
  const assets = templateAssets(template);
  if (assets.js.length === 0) {
    throw new ExportError('页面模板里没有列出脚本，构建产物不对。');
  }
  // 只含样式的模块，构建会把它那个空脚本丢掉，但页面模板里还列着（线上页面会多一个 404）。
  // 没有别的文件引用它时，导出页直接不列它；有引用就是构建坏了。
  const dropped = assets.js.filter((file) => !fs.existsSync(path.join(BUILD_DIR, file)));
  if (dropped.length > 0) {
    const stillUsed = filesContaining(BUILD_DIR, dropped.map((file) => path.posix.basename(file)));
    if (stillUsed.length > 0) {
      throw new ExportError(`构建目录里缺少 ${dropped.join('、')}，但这些文件还在引用它：${stillUsed.join('、')}`);
    }
    assets.js = assets.js.filter((file) => !dropped.includes(file));
  }
  const appFiles = collectAppFiles(BUILD_DIR, [...assets.css, ...assets.js]);
  const normalizeCss = path.join(ROOT, 'node_modules/@fsiaonma/elpis/app/public/static/normalize.css');

  const written = [];
  try {
    fs.mkdirSync(out, { recursive: true });
    copyApp(BUILD_DIR, appFiles, normalizeCss, path.join(out, 'app'));
    written.push(path.join(out, 'app'));

    const entries = [];
    for (const { run, report } of reports) {
      const slug = run.runId.slice(0, 8);
      const dir = path.join(out, slug);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      written.push(dir);
      fs.writeFileSync(path.join(dir, 'report.json'), `${JSON.stringify(report)}\n`);
      fs.writeFileSync(
        path.join(dir, 'index.html'),
        renderPage({
          title: `${report.resume.fileName} · Resume Studio 分析报告`,
          appBase: '../app/',
          css: assets.css,
          js: assets.js,
          info: {
            resumeId: report.resumeId,
            indexUrl: '../',
            simulated: Boolean(report.simulated),
            // 模拟报告各用一套外观；真实分析的那份不指定，页面保持原样。
            ...(report.theme ? { theme: report.theme } : {}),
          },
        }),
      );
      entries.push(entryOf(slug, report, run));
    }

    const listFile = path.join(out, 'reports.json');
    const existing = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : [];
    // 列表里只留目录还在的报告。
    const merged = mergeEntries(existing, entries).filter((entry) =>
      fs.existsSync(path.join(out, entry.slug, 'report.json')),
    );
    fs.writeFileSync(listFile, `${JSON.stringify(merged, null, 2)}\n`);
    fs.writeFileSync(path.join(out, 'index.html'), renderIndex(merged));

    const leaked = filesContaining(out, forbiddenStrings(config));
    if (leaked.length > 0) {
      throw new ExportError(
        `导出的文件里出现了配置里的密钥或这台机器上的路径，已撤回这次写出的内容：\n  ${leaked.join('\n  ')}`,
      );
    }

    const bytes = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile())
        .reduce((sum, entry) => sum + fs.statSync(path.join(entry.parentPath ?? entry.path, entry.name)).size, 0);
    console.log(`已导出到 ${path.relative(ROOT, out) || '.'}（共 ${(bytes(out) / 1024 / 1024).toFixed(1)} MB）：`);
    for (const entry of entries) {
      console.log(`  ${entry.slug}/  ${entry.simulated ? '[模拟] ' : ''}${entry.fileName} · ${entry.dimensions} 个维度 · ${entry.jobs} 个岗位 · ${entry.traceRows} 条步骤`);
    }
  } catch (error) {
    if (error instanceof ExportError && /已撤回/.test(error.message)) {
      for (const target of written) fs.rmSync(target, { recursive: true, force: true });
      fs.rmSync(path.join(out, 'reports.json'), { force: true });
      fs.rmSync(path.join(out, 'index.html'), { force: true });
    }
    throw error;
  }
}

main().catch((error) => {
  if (error instanceof ExportError) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exit(1);
});
