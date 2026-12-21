> 当前简化界面与项目密钥状态见 [泰源合 Clipper](TYH_CAPTURE.md)；以下保留先前接口及联调记录。

# Bugtags 内部上报版本

2026-12-21：来源 https://github.com/Open-Capture/OpenCapture.git，基点 `bfaa9136fd31deb8b7cf6ea2baa85fef8263308d`，独立目录 `/Users/leehu/Code/yabo/opencapture-extension`，本地分支 `dev`。原同名文档识别工程未修改。

编辑器预览区外新增配置、问题/需求类型与多行描述。项目名称、姓名及服务地址、项目代号保存在扩展本地；限期 API key 仅留当前页面，关闭后需重新输入。提交时显式申请所配置服务的权限，先发送标记后的 PNG，再单独发送描述和截图引用。没有经办人字段或 OSS 密钥。原截图、裁剪、标注、导出路径保留。

管理员提供 HTTPS 服务源地址、项目代号及限期成员 API key；使用者填写项目名称和使用人姓名。仅本地测试允许 localhost/127.0.0.1 的 HTTP。服务端必须核对身份、项目成员及公司。已只读核对服务端实际契约 `/Users/leehu/orca/workspaces/yabo_platform/odoo-web/custom_addons/customer_bugtags/docs/API.md`，使用独立库内新建测试账号完成本地接入。

接口：`POST /customer_bugtags/v1/projects/{project_code}/screenshots`，PNG 原始正文；然后 `POST /customer_bugtags/v1/projects/{project_code}/reports`，JSON 字段为 `project_name, reporter_name, report_type, description, screenshot_ref`。类型值 `bug/request`。截图最多 8 MiB、单边 8192、2000 万像素。非成功响应不清空描述；上传失败不创建报告；超时 30 秒。无自动重试；报告请求失败时在当前编辑器内存中保留原截图引用，同截图同凭据手动重试复用该引用，收到报告回执后清除。关闭页面会丢弃未完成引用。项目、姓名、描述分别限制 120、256、5000 个字符；这些上限使 JSON 小于 64 KiB。服务端代理上传私有 OSS，扩展不直接连接 OSS。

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


## 实际契约联调续办

本次仅在插件仓库修正文本限额与截图引用重试，未修改服务端源码。服务端鉴权范围 `customer_bugtags`，API key 限期发放；项目名和姓名由服务端核对，当前错误页使用 HTTP 状态反馈，保留描述供修正重试。错误码已对照实际 API.md 的 400/401/404/409/413/415/422/503；未新增额外字段或经办人输入。

隔离环境：全新 PostgreSQL 库 `bugtags_extension_edbc20261221`，回环端口 `18898`，独立数据目录位于插件 `artifacts/integration-data/`。没有复用演示库或其他 worker 的 Scrum 测试库。首次安装缺少 OSS SDK 导入路径，补上服务端现有 `.local/bugtags/deps` 后安装成功；使用新建项目成员和一小时临时密钥，内存 OSS 替身仅在本次进程内替换，不改任何服务端文件。

- 真实 Chromium 扩展 → 服务端 HTTP → 独立数据库：1 项端到端通过，真实截图、矩形标注与多行描述写入上报，数据库确认类型为问题且默认经办人已赋值。测试构建有预授予域权限；此项未拦截网络，OSS 使用内存替身。
- 独立真实 HTTP 验证：PNG 上传 201、需求报告创建 201、同引用同报文重试 200 且 ID 不变、修改报文 409、无效密钥 401、姓名不匹配 422。
- 单元测试：19 个文件共 167 项通过，新增报告响应丢失后的引用复用与文本超限提前阻止；类型检查和普通构建通过。
- 普通构建可选域权限探针：申请前无权限，真实用户手势调用后等待原生批准，权限仍未授予；无头 Chromium 无法点击原生弹窗。先用 E2E 构建探针曾因其删除 optional 权限得到“Only permissions specified in the manifest may be requested”，已改用普通构建重新核对，不将该错误视为产品故障。原生弹窗批准与拒绝仍待人工验收。
- 临时 API key 已从本次隔离库撤销，本地凭据文件已删除，端口 18898 的本次进程已停止。隔离库保留测试结果，不含客户或生产数据。真实阿里云 OSS、真实部署域 HTTPS 和人工权限弹窗未验证。

可重跑浏览器集成测试：生成 E2E 构建后用 `BUGTAGS_LIVE_CREDENTIALS` 指向批准的临时测试配置 JSON（服务地址、项目代号、项目名称、使用人姓名和临时 token），执行 `npx playwright test e2e/bugtags.spec.ts`；不设置该变量时沿用模拟 HTTP 验证。凭据文件须放在忽略目录、限制读取权限并在测试后删除，禁止加入源码或交付包。

### 可选附件及上报限流

`assignees` 响应的 `capabilities.report_attachments` 包含 `max_files` 和 `max_bytes`。当前服务限制每次最多五个，单个 50 MiB。截图上传成功后，将每个文件作为 `application/octet-stream` 请求发送到 `/screenshots/{screenshot_ref}/attachments?attachment_ref={32位随机十六进制}`，以 `X-Bugtags-Filename` 传递 URL 编码的原文件名。报告 JSON 可携带 `attachment_refs` 数组。同一次重试复用截图和附件引用；服务确认提交后关闭编辑器。

新上报会话服务端限额正常返回 429，包含 `Retry-After`。插件显示等待秒数，用户可以保留已上传截图及附件后手动重试。
