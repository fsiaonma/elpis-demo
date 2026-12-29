# 3.0 复验

[规格](spec.md) · [计划](plan.md)

按 APP-05 升级 → APP-12 业务 → APP-13 影响 → APP-14 运行 → APP-17 展示 → APP-19 重装 → APP-20 公开验收推进。

## APP-05

原锁 2.2.0 下 node scripts/verify-elpis.cjs 如期拒绝。更新清单和锁，npm ci --ignore-scripts、node scripts/verify-elpis.cjs、npm run build:modules、npm run build:prod、npm run test 通过。从 430054e 的已提交差异承接身份、对象授权、SSE 与构建适配，排除 RC 归档及原工作区。先复现项目查询内部路径断言失败，改用公开 ProjectService。3.0 尚未公开 ModelService，保留旧模型加载路径并核对摘要字段和缺失项目。12/12 通过、5 张模板。未对接真实账号、业务库和外部模型，部署前需提供 DEMO_JWT_SECRET 与管理员名单，未配置时不授予管理员权限。

## APP-12

原 CLI 均报 MANIFEST_NOT_FOUND。用应用内 elpis capability list、show、verify 逐项核对实现、规则、证据、验收引用。npm run verify:business 对合成输入实调业务函数并检查反例，通过。尚未验证运行时注册。

## APP-13

npm run verify:impact 通过。核对真实入口及规则行，重扫声明目录内的直接引用。隔离副本新增调用方后，快速检查仍 matched、严格扫描 stale（退出 3），移除后恢复 matched。别名、包、目录外及间接引用需另查。直接引用 2 处。

## APP-14

原声明没有可执行的验收 Skill。npm run verify:business 和 npm run verify:impact 通过。scripts/business/replay.cjs 在临时 Job 装配真实 Skill、固定模型和合成对象。核对注册和版本，拒绝时零读取，授权后实调业务，四次 Trace flush 和回读通过。Observe 复核步骤，Eval 区分错误回答与修复（answer-mismatch → passed），错范围、对象、字段、缺取数记录或无审核均不得通过。审核和版本为测试值，不替代线上模型或生产授权。

## APP-17

先复现站点缺少入口。新增双语业务示例、可核对的实现链接和 README 操作步骤。node scripts/check-site.cjs 通过。静态示例不调用用户后端。

## APP-19

APP-17 的应用提交在独立临时目录通过离线 npm ci --ignore-scripts、完整构建、原业务测试、verify:impact、verify:business、站点检查。Chrome 从首页进入业务页，检查 320、390、761、1366 宽度并打开原示例。中央检查器原先错误解析到框架自身，改为从应用清单解析并补缺失入口反例。同步检查器后各仓再跑 npm run verify:elpis 和 node scripts/check-site.cjs 通过。双语指南补充非本地部署密钥和管理员名单。

## APP-20

PR 通过只读的 Verify Elpis application 工作流执行干净安装、依赖核验、构建、原业务测试、直接调用方和业务回放、静态站点检查。无需模型密钥。工作流配置已经本地核对。合并前核对公开检查和提交版本，合并后单独确认 Pages 和匿名访问。以 GitHub Actions、部署记录和主仓 Part 8 验收表为准。
