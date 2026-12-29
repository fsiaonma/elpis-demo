# resume.owner · 核对简历归属

只有上传账号可以读取归属记录指向的简历。其他账号和不存在的编号收到相同错误。

Only the uploader can access the résumé. Missing and unauthorized records have the same response.

## Decision

以 [resume.controller.ts](../../app/modules/resume/resume.controller.ts) 调用的 [ownedId](../../app/modules/resume/resume-access.ts) 为依据。
[合成样例](../../scripts/business/sample.cjs) 只选择 resume-01，实际调用本项目业务函数，限定输出字段。
[独立断言](../../scripts/business/check.cjs) 按上述规则固定预期，修改前需复核业务含义。

在仓库根用 Node.js 22.12+ 执行 `npm ci --ignore-scripts`、`npm run build:modules` 和 `npm run verify:business`。
`node_modules/.bin/elpis capability show resume.owner` 查看声明。check-demo 为验收用 Skill 名称。声明不注册线上接口，离线校验不能证明生产授权或模型质量。
