# 泰源合 Clipper 内部版本

简介：杭州泰源合客户问题对接插件。简介仅维护 manifest 与现有本地化文案，不新增首屏区块。Chrome 管理页、工具栏、弹窗与编辑器显示名统一为“泰源合 Clipper”，保留上游版权、署名和 AGPL-3.0-or-later。

首页的问题截图、需求截图默认调用原有整页滚动拼接入口，不新增方式选择；原有选区实现保留。两者携带正确类型，完成标注后点击“继续”，在预览外单独填写多行描述并确认上报；返回标注不会上传。

每次工具栏弹窗打开时设置默认折叠。两个按钮共用本地前置校验：服务器地址、项目代号、操作员、当前会话保存的项目密钥必须完整且本地格式有效；缺失时打开设置并聚焦缺项，在此之前不启动截图、编辑器、权限申请或网络。完整配置不做额外网络探测。截图异步失败会在重新打开弹窗时显示简短中文提示。

项目只填代号；原 `bugtagsSettings` 的 server/projectCode/reporterName 和会话授权键保持不变，旧 projectName 可保留但不再读入输入框或提交。唯一“项目密钥”输入仅首次会话授权或明确展开“更换授权”时显示，值不回填，不进入本地持久配置。会话结束后需重新授权。

按协调确认的四字段契约，报告 JSON 仅含 reporter_name、report_type、description、screenshot_ref；项目代号来自既有 URL，不发送 project_name，不以代号或旧名称冒充真实名称。Bearer、PNG 接口、截图回执和会话存储方式不变。新版服务端由项目代号确定真实名称；不能拿新版配置对未经更新的服务端宣称联调通过。本轮未访问服务端、真实 OSS 或客户数据，新的实际入库验证由独立事项处理。

整页截图测试发现上游完成后停在页底，现保存并恢复原窗口和内部滚动容器位置，并在成功或异常的 finally 路径执行页面清理。

## 验证

- `npm run typecheck`：通过。
- `npm test`：20 个文件、171 项通过，含本地配置校验及旧有上报与截图回归。
- `npx playwright test e2e/bugtags.spec.ts e2e/bugtags-popup.spec.ts`（隔离 E2E 构建）：7 项通过。两类型各自整页捕获 3000px 合成页，校验末段像素 RGB(1,253,27)，原滚动位置350px恢复，继续标注与独立描述确认，返回取消零请求，payload 类型正确且不含 project_name。保留的两类选区链路同时通过。
- 首次使用默认折叠、旧设置回填且忽略旧名称、各必填项删除或缺失时两按钮均不调用截图消息、无效远程 HTTP 提示、保存有效设置后路由整页入口均通过隔离浏览器检查。
- 普通构建写回原 dist，另跑弹窗与配置相关回归；最终 manifest 与 locale 核对名称及简介，无 E2E 常驻 host_permissions。
- 网络测试使用明确模拟响应与测试授权；未重新验收原生域权限弹窗、门户项目密钥或真实服务端入库。旧临时权限环境本轮未操作。

## 用户加载

构建命令仍为在 `apps/extension` 中执行 `npm run build`。实际加载目录：

```text
/Users/leehu/Code/yabo/opencapture-extension/apps/extension/dist
```

用户在 Chrome 扩展管理页点击“重新加载”，关闭旧弹窗与旧编辑器后再截图。不用卸载；原存储键与已有配置保留。本轮没有操作日常 Chrome，没有推送、发布或部署。发布 ZIP 和对应源码归档位于 `artifacts/bugtags-chrome.zip`、`artifacts/bugtags-source.tar.gz`。
