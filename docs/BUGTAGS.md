# Bugtags 内部上报版本

2026-12-21：来源 https://github.com/Open-Capture/OpenCapture.git，基点 `bfaa9136fd31deb8b7cf6ea2baa85fef8263308d`，独立目录 `/Users/leehu/Code/yabo/opencapture-extension`，本地分支 `dev`。原同名文档识别工程未修改。

编辑器预览区外新增配置、问题/需求类型与多行描述。项目名称、姓名及服务地址、项目代号保存在扩展本地；限期 API key 仅留当前页面，关闭后需重新输入。提交时显式申请所配置服务的权限，先发送标记后的 PNG，再单独发送描述和截图引用。没有经办人字段或 OSS 密钥。原截图、裁剪、标注、导出路径保留。

管理员提供 HTTPS 服务源地址、项目代号及限期成员 API key；使用者填写项目名称和使用人姓名。仅本地测试允许 localhost/127.0.0.1 的 HTTP。服务端必须核对身份、项目成员及公司。当前按协调提供的两步契约实现，未取得服务端实际 API.md 文件或真实测试账号。

接口：`POST /customer_bugtags/v1/projects/{project_code}/screenshots`，PNG 原始正文；然后 `POST /customer_bugtags/v1/projects/{project_code}/reports`，JSON 字段为 `project_name, reporter_name, report_type, description, screenshot_ref`。类型值 `bug/request`。截图最多 8 MiB、单边 8192、2000 万像素。非成功响应不清空描述；上传失败不创建报告；超时 30 秒。无自动重试，用户手动重试依赖服务端同截图同报文幂等。服务端代理上传私有 OSS，扩展不直接连接 OSS。

构建在 `apps/extension` 执行：

```sh
npm ci
# 本机 npm 锁文件缺少 arm64 optional 包时，仅修复本机安装，不改锁文件：
npm install --no-save --package-lock=false @rollup/rollup-darwin-arm64
cargo install wasm-bindgen-cli --version 0.2.100 --locked --root /tmp/bugtags-wasm-bindgen
PATH=/tmp/bugtags-wasm-bindgen/bin:$PATH npm run build
npm run typecheck
npm test
```

使用 Node 22（本机 `/Users/leehu/.nvm/versions/node/v22.23.1/bin`）。在 Chrome 的 `chrome://extensions` 开启开发者模式，加载 `apps/extension/dist`；修改后重新构建并点重新加载。不要手动安装带 `OPENCAPTURE_E2E=1` 的测试构建，交付产物必须由普通构建生成。

许可证保持 AGPL-3.0-or-later，根 LICENSE 及原作者声明保留。内部交付包同时提供对应源码归档（包含本次修改、vendor-src、构建脚本和许可证）；保留本地 Git 提交用于关联交付版本。私有 watermark 子模块未获取，沿用上游公共源码的 fallback；不声称付费水印功能可用。

实际验证结果见本次交付记录；真实服务、OSS、成员权限、幂等和到期凭据更新均仍需联调。仓库既有依赖存在 npm audit 告警，未进行无关升级或自动修复。

## 本次验证结果

- `npm run typecheck`：WASM 生成后通过。
- `npm test`：19 个测试文件、165 项通过；新增成功两步上报、上传失败停止、超限截图阻止及服务地址验证。
- `OPENCAPTURE_E2E=1 npm run build` 后运行 `npx playwright test e2e/bugtags.spec.ts`：1 项通过，Chromium 加载扩展、真实可见区域截图、矩形标注、独立多行描述及两步请求验证。权限对话框替换为测试返回值，网络由 Playwright 拦截；不是服务端联调。
- 普通 `npm run build`：通过，最终 dist 不含测试 `<all_urls>` 常驻权限，打包前重新生成。
- 首次检查因未生成 WASM、缺少 Rollup arm64 optional 依赖和 Chromium 版本而失败，补齐本机构建工具后重跑通过；锁文件及生产依赖声明未改。
- `git diff --check`：通过。真实服务端、OSS、账号鉴权与人工点击权限弹窗未验证。未在用户日常浏览器安装或操作演示数据、生产数据。
