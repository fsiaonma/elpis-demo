# elpis-demo

**[Elpis](https://github.com/fsiaonma/elpis) 的示例业务仓库。** 管理端页面、Nest 风格 TypeScript 模块、Agent、Skill、检索、评测和四个 MCP 服务放在同一个项目里。旗舰产品是 **Resume Studio**：上传一份简历，得到六维画像与岗位排行；每一维分数都挂着 rubric 出处和简历原文。

[English](./README.md) | 简体中文

[![Elpis](https://img.shields.io/npm/v/@fsiaonma/elpis.svg)](https://www.npmjs.com/package/@fsiaonma/elpis)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-5eead4)](https://fsiaonma.github.io/elpis-demo/)
[![License](https://img.shields.io/badge/license-ISC-blue.svg)](./package.json)

**在线站点：**<https://fsiaonma.github.io/elpis-demo/>  
**案例画廊：**<https://fsiaonma.github.io/elpis-demo/resume-studio/>  
**框架文档：**<https://fsiaonma.github.io/elpis/>

静态站点是 Resume Studio 的对外门面。九份报告以静态页形式在浏览器中打开。新的分析在本地 Elpis 进程中运行。

## Elpis 3.0.0 · 核对简历归属

简历控制器 → 归属检查 → 文件记录

临时上传一份简历，再用其他账号请求同一编号。只有上传账号可以读取归属记录指向的简历。其他账号和不存在的编号收到相同错误。

[`resume.owner`](https://fsiaonma.github.io/elpis-demo/site/business.html) · [业务依据](sdd/elpis-3/business.md) · [业务实现](app/modules/resume/resume-access.ts) · [运行回放](scripts/business/replay.cjs)

在本仓库根目录使用 Node.js 22.12+ 和 `@fsiaonma/elpis@3.0.0`。合成数据与固定模型用于验证授权拒绝和回答修复。生产授权和模型质量需要另行验证。

```sh
npm ci --ignore-scripts
npm run build:modules
npm run verify:impact
npm run verify:business
```

本地开发以外的服务端环境须提供新的随机 `DEMO_JWT_SECRET`（至少 32 个字符），停用旧签名密钥并重新登录。需要管理权限时才设置 `DEMO_ADMIN_IDS`，以逗号分隔可信用户编号。空名单不授予管理权限。静态画廊无需这两项配置。

## 这个仓库做什么

Elpis 是框架。本仓库是建在它上面的业务应用，用来展示一套真实产品如何把各层能力接在一起：

1. **Schema 页面与自定义页面共用同一套 Dashboard。** 简历库、岗位库由配置生成；分析报告是自定义 Vue 页。
2. **Agent 与业务服务跑在一起。** 队长负责委派，worker 调用 Skill、检索和 MCP 工具。每一步都会留下记录。
3. **模型负责判定，代码负责算分。** 维度判定和岗位要求判定来自模型；综合分、排序和硬门槛淘汰由确定性规则引擎完成。

线上 Dashboard 与静态画廊共用这一条算分路径。

## Resume Studio

一份简历进去，一份含三个板块的报告出来。

| 板块 | 内容 |
|---|---|
| **能力画像** | 六个固定维度，每维 0–100：技术深度、工程能力、业务理解、项目影响力、协作沟通、成长性。雷达图与列表同源。点开某一维，可见 rubric 片段和简历证据。 |
| **岗位匹配** | 召回岗位、Top 5 条形图，以及当前选中岗位的综合分仪表盘。每条要求标为命中、部分命中或未命中。学历等硬性要求未通过时，该岗位整岗淘汰。 |
| **步骤明细** | 队长与各 worker 的 plan、tool、skill、delegation。缩进行表示委派出去的子任务。一次典型分析大约 47 步。 |

六个维度固定不变。每一维分数都挂着 rubric 出处和简历证据。综合分由代码计算，同一输入得到同一排序。

### 编排

```text
studio-supervisor
  第 1 轮  resume-analyst     把文件解析成结构化字段
  第 2 轮  profile-analyst    六维判定、rubric 检索、证据
           match-scorer       召回岗位、判定要求、排序
  第 3 轮  队长               汇总报告
```

队长负责委派。解析、画像、匹配由 worker 完成。简历结构化之后，画像与匹配并行执行。

### 语言分工

| 运行时 | 职责 |
|---|---|
| **Node / TypeScript** | HTTP、SSE、页面、Agent 声明、评测 |
| **Python** | 解析 PDF / DOCX 简历，写入结构化字段 |
| **Java** | 读取岗位库，运行打分规则 |
| **Go** | 技能归一化，并从岗位目录召回 |

外部能力一律声明为 MCP 服务。Elpis 负责拉起这些进程，并按协议与它们通信。

## 仓库里有什么

| 层 | 位置 | 内容 |
|---|---|---|
| 模型 | `model/` | Dashboard 项目：示例 CRUD、Agent 实验室、Resume Studio（`war-room`） |
| 服务端模块 | `app/modules/` | 登录、用户、商品、简历分析、评测 |
| Agent | `app/agents/` | `studio-supervisor`、`resume-analyst`、`profile-analyst`、`match-scorer`、`project-assistant` |
| Skill、Prompt、RAG、评测 | `app/skills/`、`app/prompts/`、`app/rag/`、`app/eval/` | 业务能力，编译到 `dist/` |
| 页面 | `app/pages/` | 登录、项目列表、Dashboard、Resume Studio 报告 |
| MCP 服务 | `mcp-servers/` | `resume-parser`（Python）、`jd-store`（Java）、`recall`（Go）；filesystem 由 `npx` 拉取 |
| 知识 | `data/knowledge/rubric/` | 六个维度的分级标准 Markdown |
| 静态站点 | `docs/` | 官网与导出画廊，由 GitHub Pages 发布 |
| 设计说明 | `sdd/part4-resume-studio/` | Resume Studio 的规格、计划和任务 |

Agent、Skill、Prompt 的目录约定见对应目录下的 `README.md`。

## 环境要求

### 任何场景都需要

- **Node.js** 22.x
- **MySQL**，库名 `zteam`。默认连接写在 `config/config.default.js` 的 `db` 段，用 `config/config.local.js` 覆盖。
- **Elpis 3.0.0** 随项目依赖从 npm 安装。TypeScript 从项目内解析 Nest 相关包。

Resume Studio 还要求 `zteam` 中已有简历与岗位表（`t_resume`、`t_job`、`t_job_requirement`）。岗位数据导入 MySQL。Dashboard 中的岗位库为只读列表。

### 按功能选装

默认配置里 `ai.mcp.enabled: true`。执行 `npm run dev` 时会拉起 MCP 服务。缺少可执行文件时，进程可能直接退出（例如 `spawn ./recall-go ENOENT`）。

| 目标 | 是否需要 Java / Go / uv | 还需要 |
|---|---|---|
| 项目列表、登录、CRUD、浏览 Dashboard | 否。在 `config.local.js` 中关闭 MCP（见下文） | Node、MySQL、Elpis |
| Agent / 评测 / RAG，不走 Resume MCP | 否。可只保留 `filesystem`，或关闭 MCP | LLM 与 embedding 配置 |
| 完整 Resume Studio | 是 | Java 17+、Maven、Go 1.21+、uv、Python 3.10+ |

Rubric 检索使用 Qdrant，地址为 `http://127.0.0.1:6333`（默认配置中的 `ai.store.vector`）。配好 embedding 后，用 `npm run index:rubric` 写入分级标准。

## 启动

### 1. 安装依赖

```bash
npm ci
```

### 2. 核对 Elpis 版本

```bash
npm ls @fsiaonma/elpis
```

应显示 `@fsiaonma/elpis@3.0.0`，无需单独克隆框架源码。

### 3. 本地配置

创建 `config/config.local.js`（已加入 gitignore）。覆盖数据库账号、LLM `apiKey` 和 embedding `apiKey`。字段名参考 `config/config.default.js` 的 `ai` 段。密钥留在本地配置中。

### 4. 准备 MCP 产物（完整 Resume Studio）

```bash
cd mcp-servers/jd-store-java && mvn -q package
cd ../recall-go && go build -o recall-go .
cd ../resume-parser-py && uv sync
```

`jd-store` 使用与 `db` 相同的主机、库名和账号读取 MySQL，也可用 `MYSQL_*` 环境变量覆盖。

### 5. 编译 TypeScript

```bash
npm run build:modules
```

启动时加载的是 `dist/` 中的编译结果。首次克隆以及拉取 TypeScript 变更后都需要执行。

### 6. 启动两个进程

```bash
npm run build:dev    # 前端，默认 9002；等待首次构建完成
npm run dev          # 接口 8080，同时监听 TypeScript
```

| 入口 | 地址 |
|---|---|
| 项目列表 | <http://localhost:8080/view/project-list> |
| Agent 实验室、Trace、评测 | 从项目列表进入对应项目 |
| Resume Studio | 打开简历库，在某一行点击 **分析** |

## 配置

配置分层合并：先 `config.default.js`，再按 `_ENV` 读取 `config.local.js` / `config.beta.js` / `config.prod.js`。

MCP 声明在 `config/config.default.js` 的 `ai.mcp`。

| 名称 | 工作目录 | 框架代为启动的命令 |
|---|---|---|
| `filesystem` | 仓库根目录 | `npx … @modelcontextprotocol/server-filesystem .` |
| `resume-parser` | `mcp-servers/resume-parser-py` | `uv run python -u server.py` |
| `jd-store` | `mcp-servers/jd-store-java` | `java -jar target/jd-store.jar` |
| `recall` | `mcp-servers/recall-go` | `./recall-go` |

本地只使用 Node、MySQL 和 Elpis 时，关闭 MCP：

```js
module.exports = {
  ai: {
    mcp: { enabled: false },
  },
};
```

此模式下，依赖这些服务的 Resume Studio 能力保持关闭。也可以只从 `ai.mcp.servers` 中去掉用不到的某一项。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run build:modules` | 将 `app/` 下的 TypeScript 编译到 `dist/` |
| `npm run build:modules:watch` | 监听编译（由 `dev` 拉起） |
| `npm run build:dev` | 前端开发构建 |
| `npm run build:prod` | 前端生产构建 |
| `npm run dev` | 编译、监听并启动本地服务 |
| `npm run prod` | 编译模块并以 production 启动 |
| `npm run beta` | beta 进程，端口 8081 |
| `npm run eval` | Agent 回归评测 CLI，报告写入 `data/eval/report.json` |
| `npm run index:rubric` | 将 `data/knowledge/rubric/` 写入向量库 |
| `npm run export -- <runId>` | 把分析报告导出到 `docs/resume-studio/` |

编译产物：

| 源码 | 输出 |
|---|---|
| `app/modules/` | `dist/modules/` |
| `app/agents/` | `dist/agents/` |
| `app/skills/` | `dist/skills/` |
| `app/prompts/` | `dist/prompts/` |
| `app/llm-providers/` | `dist/llm-providers/` |
| `app/rag/` | `dist/rag/` |
| `app/eval/` | `dist/eval/` |

### 评测

1. 启动服务（`npm run dev`），或让 `ai.eval.apiBase` 指向已在运行的接口（默认 `http://localhost:8080/api/ai`）。
2. 执行 `npm run eval`。

CLI 的请求签名逻辑在 `scripts/sign-headers.js`。

### 写入 rubric 索引

配置有效的 embedding `apiKey`，确认 Qdrant 可访问，然后执行 `npm run index:rubric`。源文件是 `data/knowledge/rubric/` 中的六份 Markdown。

## 静态画廊

GitHub Pages 从 `main` 分支的 `docs/` 发布。

- **首页** `docs/index.html`：Resume Studio 介绍。样式在 `docs/site/`。
- **图标** `docs/site/icon.svg`：页面 HTML 内联了同一份图形（`scripts/static-site.js` 中的 `ICON_GLYPH`）。改图标时两处一起改。
- **画廊** `docs/resume-studio/`：导出的报告页。列表由 `npm run export` 生成。

报告页就是线上的 Vue 分析页，以静态快照形式导出。权重控件为只读。

当前画廊有九份报告：

- **一份真实运行。** 简历是演示文件；页面是原样分析界面，由保存下来的运行记录还原。
- **八份模拟运行。** 人物设定和模型判定来自 `scripts/sim-personas.js`。分数、排序和差距清单走与线上相同的规则。每份模拟报告使用 `app/pages/dashboard/resume-studio/report/themes.css` 中的一套静态外观。

导出需要 MySQL 可连接。页面由已保存的运行记录和简历表那一行还原。过程中不调用模型，接口服务可以处于停止状态：

```bash
npm run export -- <runId> [<runId>…]
npm run export -- <runId> --simulated
npm run export -- <runId> --out <目录>
```

`runId` 是 `data/trace/` 里 `studio-supervisor` 那次运行记录的文件名，去掉 `.json` 后缀。报告页「步骤明细」面板也会显示它。

命令会先执行 `build:modules` 和 `build:prod`，写出 `docs/resume-studio/<runId 前 8 位>/`，并更新 `docs/resume-studio/index.html`。

导出页包含简历中的姓名、邮箱和经历。只导出可以公开的简历。提交并推送 `docs/` 即可更新线上页面。

首次启用 Pages：仓库 **Settings → Pages → Deploy from a branch**，分支选 `main`，目录选 `/docs`。

## 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `spawn ./recall-go ENOENT` | 尚未编译 `recall-go` | `cd mcp-servers/recall-go && go build -o recall-go .` |
| `MCP_DISCONNECTED` | 某个 MCP 进程退出 | 查看对应服务日志；补构建，或从配置中移除该服务 |
| `java … jd-store.jar` 失败 | 未安装 JDK，或尚未打包 jar | 安装 JDK 17+，在 `mcp-servers/jd-store-java` 执行 `mvn -q package` |
| TypeScript 无法解析 `@nestjs/*` | 依赖缺失或仍使用旧的本地链接 | 在项目根目录执行 `npm ci` |
| 服务能起来，分析时检索不到 rubric | Qdrant 或 embedding 未就绪 | 启动 Qdrant，配置 embedding 密钥，执行 `npm run index:rubric` |

## 本地数据与 git

`.gitignore` 排除运行时文件和密钥，主要包括：

- `node_modules/`、`dist/`、`app/public/dist/`、`logs/`、`*.log`
- `config.local.js`
- `data/trace/*.json`、`data/memory/*.json`、`data/vector/*`（保留 `.gitkeep`）
- `data/resumes/`（上传简历的落盘目录）

克隆后执行 `npm ci`，并添加 `config.local.js`。

## 相关项目

- [Elpis](https://github.com/fsiaonma/elpis)：本仓库所运行的框架
- [Elpis 3.0 的 RepoMap](https://fsiaonma.github.io/elpis/#guide/repomap.md)

## 许可证

[ISC](./package.json)
