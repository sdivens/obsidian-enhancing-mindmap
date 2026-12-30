# Release 流水线设计

## 目标

push 无 `v` 前缀的版本 tag（或 GitHub Actions 手动输入版本号）后，自动完成：同步版本号 → 构建 → 校验 → 构建证明 → 打包 zip → 创建并直接发布 GitHub Release。

## 官方约束

- release tag 必须与 `manifest.json` 的 `version` 完全一致，格式 `x.y.z`，不带 `v` 前缀；release 名同 tag。
- release 资产必须包含独立文件 `main.js`、`manifest.json`，`styles.css` 有则带；另附 `obsidian-enhancing-mindmap.zip` 匹配 README 手动安装说明。
- `main.js` 不入库，只作为 release 资产；release 的 `main.js` 为压缩生产构建。
- 使用 `actions/attest@v4` 生成构建证明（公开仓库可用）。

## 变更清单

1. `package.json`
   - `name` 改为 `obsidian-enhancing-mindmap`，`version` 改为 `0.2.5`（与 manifest 对齐），`description` 改为真实描述。
   - scripts 增加 `"version": "node scripts/version-bump.mjs && git add manifest.json versions.json"`、`"test": "node --test scripts/*.test.mjs"`；保留 `dev`、`build`。
   - devDependencies 增加 terser 插件（兼容 rollup 2 的版本，如 `@rollup/plugin-terser@^0.4.4`）。
   - 增加 `engines.node`（>=20）。
2. `.npmrc`：`tag-version-prefix=""`（让 `npm version` 产出无 `v` tag）。
3. `.gitignore`：不再忽略 `package-lock.json`；保持忽略 `main.js`、`*.js.map`、`node_modules`。
4. `package-lock.json`：本地 `npm install` 生成并提交。
5. `main.js`：`git rm --cached main.js`，从 git 跟踪移除（`styles.css` 保持跟踪）。
6. `manifest.json`：保持 `version: 0.2.5`。
7. `versions.json`：补 `"0.2.5": "0.9.12"` 并整理为合法 JSON。
8. `scripts/version-bump.mjs`
   - 用法：`node scripts/version-bump.mjs [version]`，缺省取 `process.env.npm_package_version`。
   - 校验版本格式 `^\d+\.\d+\.\d+$`，拒绝 `v` 前缀或非法格式（非 0 退出）。
   - 更新 `package.json.version`、`manifest.json.version`；读取 `manifest.minAppVersion`，写入 `versions.json[version] = minAppVersion`（保留旧条目，不重复覆盖同值可接受）。
   - 保持各文件原有缩进风格（manifest 用 tab），JSON 末尾换行。
   - 导出纯函数供测试。
9. `scripts/check-release.mjs`
   - 用法：`node scripts/check-release.mjs <version>`。
   - 校验：version 格式合法；`manifest.json.version === package.json.version === version`；根目录 `main.js`、`manifest.json`、`styles.css` 存在且非空。
   - 失败打印明确原因并 exit 1；成功 exit 0。
   - 导出纯函数供测试。
10. `scripts/*.test.mjs`：用 `node:test` + `node:assert`，在临时目录构造夹具，覆盖：
    - version-bump 同步三处文件、保留 versions.json 旧条目、拒绝 `v1.2.3` / `1.2` 等非法版本；
    - check-release 通过场景、版本不一致失败、缺产物失败、非法 version 失败。
11. `rollup.config.js`：`isProd`（`BUILD=production`）时启用 terser 压缩，保留顶部 banner；dev 不压缩；产物仍为根目录 `main.js`。
12. `.github/workflows/release.yml`
    - 触发：`push.tags: ['*']` + `workflow_dispatch.inputs.version`（required string）。
    - 权限：`contents: write`、`id-token: write`、`attestations: write`。
    - `concurrency: { group: release-${{ github.ref }}, cancel-in-progress: false }`。
    - job `build`（ubuntu-latest）步骤：
      1. `actions/checkout@v6`
      2. `actions/setup-node@v6`，node 24，`cache: npm`
      3. 解析版本：tag push 取 `${GITHUB_REF#refs/tags/}`；workflow_dispatch 取 `inputs.version`；写入 step output。
      4. 仅 `workflow_dispatch`：`node scripts/version-bump.mjs "$VERSION"`；配置 github-actions[bot] 身份；`git add package.json manifest.json versions.json` 并在有改动时 commit `chore(release): $VERSION`；`git tag -a "$VERSION" -m "$VERSION"`；`git push origin HEAD:main`；`git push origin "$VERSION"`。（GITHUB_TOKEN 推送不会再触发本 workflow，避免循环）
      5. `npm ci`
      6. `npm test`
      7. `npm run build`
      8. `node scripts/check-release.mjs "$VERSION"`（tag 与 manifest 不一致时失败）
      9. `actions/attest@v4`，`subject-path` 为 `main.js`、`manifest.json`、`styles.css`
      10. 生成 zip：`obsidian-enhancing-mindmap/` 目录内含三个文件，打包为根目录 `obsidian-enhancing-mindmap.zip`
      11. `gh release create "$VERSION" --title "$VERSION" --generate-notes main.js manifest.json styles.css obsidian-enhancing-mindmap.zip`（**不加 --draft，直接发布**），`GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`
13. `README.md` / `Readme-zh.md`：保留手动安装说明，补一句 release 资产清单；新增维护者发布小节：本地 `npm version patch && git push --follow-tags`，或 Actions 页面手动运行 Release workflow 输入版本号。

## 验证

- 本地 Node 24：`npm ci && npm test && npm run build` 通过；`main.js` 压缩、保留 banner。
- `git ls-files main.js` 为空；`styles.css` 仍被跟踪。
- 用 node/yaml 解析检查 workflow YAML 合法。
- 不 push、不改 main。

## 不做

- 不提交插件到 obsidian-releases 社区目录。
- 不改插件业务逻辑。
