# 核对简历归属 · resume.owner

先看分支、当前提交和未提交改动，保留已有工作。阅读 [业务规则](sdd/elpis-3/business.md) 与 [复验记录](sdd/elpis-3/tasks.md)。
在独立检出使用 Node.js 22.12+ 和 npm ci --ignore-scripts。构建用 npm run build:modules。

```sh
cli=node_modules/.bin/elpis
"$cli" capability list
"$cli" capability show resume.owner
"$cli" capability verify resume.owner
"$cli" capability impact resume.owner --strict
"$cli" capability snapshot --check
npm run verify:impact
npm run verify:business
```

先核对 coverage.rescan、scan 和 limits，再核对 impact.state。只在 matched 时采用覆盖范围内的位置。扫描只处理声明目录里的直接引用，包、别名、动态调用和运行时装配另查。快速查询无法发现新增调用方。

更新业务实现或调用方后，用 `"$cli" capability snapshot` 生成候选，逐行复核新增、删除和引用变化后再更新 elpis.impact.json，重跑上述检查和原业务回归。避免把真实身份、密钥和运行记录放入样例。离线声明和固定输入的验收不代表线上授权或模型表现。
