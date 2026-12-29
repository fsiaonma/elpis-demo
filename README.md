# elpis-demo

**A sample business repository for [Elpis](https://github.com/fsiaonma/elpis).** Admin pages, Nest-style TypeScript modules, agents, skills, retrieval, evals, and four MCP servers live in one project. The flagship product is **Resume Studio**: upload a résumé, get a six-dimension profile and ranked job matches, with every score tied to a rubric line and a quoted résumé line.

English | [简体中文](./README.zh-CN.md)

[![Elpis](https://img.shields.io/npm/v/@fsiaonma/elpis.svg)](https://www.npmjs.com/package/@fsiaonma/elpis)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-5eead4)](https://fsiaonma.github.io/elpis-demo/)
[![License](https://img.shields.io/badge/license-ISC-blue.svg)](./package.json)

**Live site:** <https://fsiaonma.github.io/elpis-demo/>  
**Gallery:** <https://fsiaonma.github.io/elpis-demo/resume-studio/>  
**Framework docs:** <https://fsiaonma.github.io/elpis/> (Chinese)

The static site is the public face of Resume Studio. Nine reports open in the browser as static pages. New analyses run on a local Elpis process.

## Elpis 3.0.0 · Verify résumé ownership

Résumé controller → ownership check → file record

Create one temporary upload and request its ID from another account. Only the uploader can access the résumé. Missing and unauthorized records have the same response.

[`resume.owner`](https://fsiaonma.github.io/elpis-demo/site/business.html) · [Rules](sdd/elpis-3/business.md) · [Implementation](app/modules/resume/resume-access.ts) · [Replay](scripts/business/replay.cjs)

From the repository root with Node.js 22.12+ and `@fsiaonma/elpis@3.0.0`, run the following checks. The replay uses synthetic data and a fixed model. It covers denial and answer correction. Production access and model quality need separate verification.

```sh
npm ci --ignore-scripts
npm run build:modules
npm run verify:impact
npm run verify:business
```

For a server outside local development, supply a new random `DEMO_JWT_SECRET` of at least 32 characters through the deployment environment. Retire previous signing keys and sign in again. Set `DEMO_ADMIN_IDS` to a comma-separated list of trusted user IDs only when admin access is required. An empty list grants no admin access. The static gallery needs neither setting.

## Why this repository exists

Elpis is the framework. This repository is a business application built on it, so you can see how a real product uses the pieces together:

1. **Schema pages and custom pages share one dashboard.** Resume and job lists come from configuration. The analysis report is a custom Vue page.
2. **Agents sit next to the services.** A supervisor delegates; workers call skills, retrieval, and MCP tools. Every step is recorded.
3. **The model judges; code scores.** Dimension verdicts and job-requirement verdicts come from the model. Totals, ranking, and hard-gate disqualification come from a deterministic rule engine.

The live dashboard and the static gallery share that scoring path.

## Resume Studio

One résumé in. A report with three blocks out.

| Block | What you see |
|---|---|
| **Capability profile** | Six fixed dimensions, each scored 0–100: technical depth, engineering, business understanding, project impact, collaboration, and growth. Radar and list views share one source. Open a score to see the rubric excerpt and the résumé evidence. |
| **Job matching** | Recalled roles, a top-five chart, and a gauge for the selected job. Each requirement is hit, partial, or miss. A failed hard requirement (for example education) disqualifies the role. |
| **Step trace** | The supervisor and each worker: plan, tool, skill, delegation. Indented rows are delegated work. A typical run is on the order of 47 steps. |

Six dimensions are fixed. Every score carries a rubric citation and résumé evidence. Composite scores are computed in code so the same inputs produce the same ranking.

### Orchestration

```text
studio-supervisor
  round 1  resume-analyst     parse the file into structured fields
  round 2  profile-analyst    six dimensions, rubric retrieval, evidence
           match-scorer       recall jobs, judge requirements, rank
  round 3  supervisor         assemble the report
```

The supervisor’s job is delegation. Parsing, profiling, and matching belong to the workers. After the résumé is structured, profile and match run in parallel.

### Language split

| Runtime | Role |
|---|---|
| **Node / TypeScript** | HTTP, SSE, pages, agent declarations, evals |
| **Python** | Parse PDF / DOCX résumés into structured fields |
| **Java** | Read the job store and run the scoring rules |
| **Go** | Normalize skills and recall jobs from the catalog |

External capabilities are declared as MCP servers. Elpis starts those processes and talks to them over the protocol.

## What is in the repository

| Layer | Location | Contents |
|---|---|---|
| Models | `model/` | Dashboard projects: sample CRUD apps, the Agent lab, and Resume Studio (`war-room`) |
| Server modules | `app/modules/` | Auth, users, products, résumé analysis, eval |
| Agents | `app/agents/` | `studio-supervisor`, `resume-analyst`, `profile-analyst`, `match-scorer`, `project-assistant` |
| Skills, prompts, RAG, eval | `app/skills/`, `app/prompts/`, `app/rag/`, `app/eval/` | Business capabilities compiled into `dist/` |
| Pages | `app/pages/` | Login, project list, dashboard, Resume Studio report |
| MCP servers | `mcp-servers/` | `resume-parser` (Python), `jd-store` (Java), `recall` (Go); filesystem is pulled with `npx` |
| Knowledge | `data/knowledge/rubric/` | Levelled rubric markdown for the six dimensions |
| Static site | `docs/` | Marketing page and exported gallery, published by GitHub Pages |
| Design notes | `sdd/part4-resume-studio/` | Spec, plan, and tasks for Resume Studio (Chinese) |

Directory conventions for agents, skills, and prompts are in the `README.md` files under those folders.

## Requirements

### Always

- **Node.js** 22.x
- **MySQL** with database `zteam`. Connection defaults are in `config/config.default.js` (`db`). Override them in `config/config.local.js`.
- **Elpis 3.0.0** is installed from npm. TypeScript resolves Nest packages inside this project.

Resume Studio also expects the résumé and job tables in `zteam` (`t_resume`, `t_job`, `t_job_requirement`). Job rows are imported into MySQL. The job list in the dashboard is read-only.

### By feature

Default configuration has `ai.mcp.enabled: true`. `npm run dev` then starts the MCP servers. A missing binary can stop the process (`spawn ./recall-go ENOENT`).

| Goal | Java / Go / uv | Also needed |
|---|---|---|
| Project list, login, CRUD, dashboard browsing | No. Disable MCP in `config.local.js` (see below) | Node, MySQL, Elpis |
| Agent / eval / RAG, skipping Resume MCP | No. Keep `filesystem` or disable MCP | LLM and embedding credentials |
| Full Resume Studio | Yes | Java 17+, Maven, Go 1.21+, uv, Python 3.10+ |

Rubric retrieval uses Qdrant at `http://127.0.0.1:6333` (`ai.store.vector` in the default config). Index the rubric with `npm run index:rubric` after embeddings are configured.

## Quick start

### 1. Install

```bash
npm ci
```

### 2. Verify Elpis

```bash
npm ls @fsiaonma/elpis
```

Expect `@fsiaonma/elpis@3.0.0`. No separate framework checkout is needed.

### 3. Local configuration

Create `config/config.local.js` (gitignored). Override database credentials, LLM `apiKey`, and embedding `apiKey`. Field names follow the `ai` section of `config/config.default.js`. Keep secrets out of git.

### 4. Build MCP artifacts (full Resume Studio)

```bash
cd mcp-servers/jd-store-java && mvn -q package
cd ../recall-go && go build -o recall-go .
cd ../resume-parser-py && uv sync
```

`jd-store` reads MySQL with the same host, database, and credentials as `db`, or with `MYSQL_*` environment variables.

### 5. Compile TypeScript

```bash
npm run build:modules
```

Startup loads compiled files from `dist/`. Run this after a fresh clone and after pulling TypeScript changes.

### 6. Start the two processes

```bash
npm run build:dev    # front end, default port 9002; wait for the first build
npm run dev          # API on 8080; also watches TypeScript
```

| Surface | URL |
|---|---|
| Project list | <http://localhost:8080/view/project-list> |
| Agent lab, trace, eval | Open the corresponding project from the list |
| Resume Studio | Resume list, then **Analyze** on a row |

## Configuration

Layered files: `config.default.js`, then `config.local.js` / `config.beta.js` / `config.prod.js` according to `_ENV`.

MCP is declared under `ai.mcp` in `config/config.default.js`.

| Name | Working directory | Command started by the framework |
|---|---|---|
| `filesystem` | repository root | `npx … @modelcontextprotocol/server-filesystem .` |
| `resume-parser` | `mcp-servers/resume-parser-py` | `uv run python -u server.py` |
| `jd-store` | `mcp-servers/jd-store-java` | `java -jar target/jd-store.jar` |
| `recall` | `mcp-servers/recall-go` | `./recall-go` |

For a local start that uses Node, MySQL, and Elpis alone, disable MCP:

```js
module.exports = {
  ai: {
    mcp: { enabled: false },
  },
};
```

Resume Studio features that call those servers stay offline in this mode. You can also remove a single unused server from `ai.mcp.servers`.

## Commands

| Command | Purpose |
|---|---|
| `npm run build:modules` | Compile TypeScript under `app/` into `dist/` |
| `npm run build:modules:watch` | Watch compile (started by `dev`) |
| `npm run build:dev` | Front-end development build |
| `npm run build:prod` | Front-end production build |
| `npm run dev` | Compile, watch, and start the local server |
| `npm run prod` | Compile modules and start in production |
| `npm run beta` | Beta process on port 8081 |
| `npm run eval` | Agent regression CLI; writes `data/eval/report.json` |
| `npm run index:rubric` | Embed `data/knowledge/rubric/` into the vector store |
| `npm run export -- <runId>` | Export analysis reports into `docs/resume-studio/` |

Compiled output:

| Source | Output |
|---|---|
| `app/modules/` | `dist/modules/` |
| `app/agents/` | `dist/agents/` |
| `app/skills/` | `dist/skills/` |
| `app/prompts/` | `dist/prompts/` |
| `app/llm-providers/` | `dist/llm-providers/` |
| `app/rag/` | `dist/rag/` |
| `app/eval/` | `dist/eval/` |

### Eval

1. Start the server (`npm run dev`), or point `ai.eval.apiBase` at a running API (default `http://localhost:8080/api/ai`).
2. Run `npm run eval`.

Request signing for the CLI is in `scripts/sign-headers.js`.

### Rubric index

Configure a valid embedding `apiKey`, keep Qdrant reachable, then run `npm run index:rubric`. Source files are the six markdown documents in `data/knowledge/rubric/`.

## Static gallery

GitHub Pages publishes `docs/` from `main`.

- **Home** `docs/index.html` — Resume Studio overview. Styles live in `docs/site/`.
- **Icon** `docs/site/icon.svg` — the same glyph is inlined in HTML (`ICON_GLYPH` in `scripts/static-site.js`). Change both together.
- **Gallery** `docs/resume-studio/` — exported report pages. The list is generated by `npm run export`.

The report page is the live Vue analysis view, exported as a static snapshot. Weight controls are read-only.

The current gallery has nine reports:

- **One real run.** The résumé is a demonstration file; the page is the original analysis UI, rebuilt from a saved trace.
- **Eight simulated runs.** Personas and model verdicts come from `scripts/sim-personas.js`. Scores, ranking, and gap lists use the same rules as production. Each simulated report uses a distinct static theme from `app/pages/dashboard/resume-studio/report/themes.css`.

Export needs a reachable MySQL instance. It rebuilds the page from the saved trace and the résumé row. The model stays idle, and the API can stay stopped:

```bash
npm run export -- <runId> [<runId>…]
npm run export -- <runId> --simulated
npm run export -- <runId> --out <directory>
```

`runId` is the `studio-supervisor` trace filename in `data/trace/`, minus the `.json` suffix. It is also shown on the report’s step-trace panel.

The command runs `build:modules` and `build:prod`, writes `docs/resume-studio/<first 8 chars of runId>/`, and refreshes `docs/resume-studio/index.html`.

Exported pages include names, email addresses, and work history from the résumé. Publish only résumés that may be public. Commit and push `docs/` to update the live site.

First-time Pages setup: repository **Settings → Pages → Deploy from a branch**, branch `main`, folder `/docs`.

## Troubleshooting

| Symptom | Cause | What to do |
|---|---|---|
| `spawn ./recall-go ENOENT` | `recall-go` was not built | `cd mcp-servers/recall-go && go build -o recall-go .` |
| `MCP_DISCONNECTED` | An MCP process exited | Read the server log; rebuild the binary or remove that server from config |
| `java … jd-store.jar` fails | JDK missing, or the jar was not packaged | Install JDK 17+, then `mvn -q package` in `mcp-servers/jd-store-java` |
| TypeScript cannot resolve `@nestjs/*` | Missing dependencies or a stale local link | Run `npm ci` in the project root |
| Server starts, analysis cannot retrieve rubric | Qdrant or embeddings are not ready | Start Qdrant, set the embedding key, run `npm run index:rubric` |

## Local data and git

`.gitignore` excludes runtime and secret files, including:

- `node_modules/`, `dist/`, `app/public/dist/`, `logs/`, `*.log`
- `config.local.js`
- `data/trace/*.json`, `data/memory/*.json`, `data/vector/*` (`.gitkeep` stays)
- `data/resumes/` (uploaded résumé files)

After cloning, run `npm ci` and add `config.local.js`.

## Related

- [Elpis](https://github.com/fsiaonma/elpis) — the framework this repository runs on
- [RepoMap in Elpis 3.0](https://fsiaonma.github.io/elpis/en/index.html#guide/repomap.md)

## License

[ISC](./package.json)
