# 普通 ZIP 原生可选域权限验收记录

2026-12-21，代码基线 `63bca4c`。本次未改产品代码，没有发布或推送。

## 实际执行与证据

核对 `artifacts/bugtags-chrome.zip`，SHA-256：

```text
61afb87ae00ebc00358141bf7d1ad5619e685af0f32fef5a7b16b3c17763e318
```

ZIP 中没有 `host_permissions`，域访问仅声明在 `optional_host_permissions` 中。本次直接解压 ZIP 到 `/tmp/bugtags-headed-yj6ikkuj/extension`，用全新 `/tmp/bugtags-headed-yj6ikkuj/profile` 启动 headed Chromium，通过 `--load-extension` 加载解压目录，未使用日常浏览器或用户 profile。锁屏使“在 Chrome 界面点击加载已解压扩展”未能人工完成；本次加载为程序启动加载。

测试范围仅为回环合成站点 `http://127.0.0.1:18901`。扩展编辑器内注入合成画布和非有效占位 token，以避免为未能操作的权限流程签发密钥或启动后端。点击正式上报按钮后进入真实 `chrome.permissions.request`，没有替换该 API；申请待决时上报请求计数为零。画布为测试注入，不能将本次视为重新验证了截图捕获。

尝试用原生工具定位该测试窗口：

```sh
orca computer list-windows --app com.google.chrome.for.testing --json
```

返回：

```text
code: screen_locked
The Mac's screen is locked or asleep, so Orca can't see or control windows.
Wake and unlock the Mac, then retry.
```

因此“点击拒绝”“再次申请后批准”“批准后的真实服务链路”本轮均未执行，不能记为通过。未唤醒或解锁系统、未修改系统安全设置。已终止本次测试脚本，并关闭其临时 Chromium 与回环测试站。本机忽略目录保留 `artifacts/headed-check.mjs`、`artifacts/headed-evidence.json` 及临时目录定位文件，内容均不含有效凭据；原 ZIP 未改写。

## 解除阻塞后的人工验收

1. 用户自行唤醒并解锁 Mac；确保只操作标题为 `Bugtags isolated permission verification` 的临时 Chromium 窗口，禁止选择日常 Chrome。
2. 使用新的空白临时 profile，在 `chrome://extensions` 开启该 profile 的开发者模式，加载普通 ZIP 解压目录；核对未出现常驻网站访问授权。
3. 管理员在独立本地空白验证库和独立回环端口准备合成测试项目、成员与限期 API key，OSS 仅用内存替身；不得复用演示库。测试时核对数据库筛选和监听地址，密钥不写入报告、截图或日志。
4. 在本地合成站截图并标注，填写独立描述及配置，点击上报。在原生权限弹窗点“拒绝”，确认显示需要连接权限，上传计数和上报记录均为零，描述保留。
5. 再次点击上报，在弹窗点“允许”；确认 PNG 上传和报告请求各自成功，截图保留标记、描述独立、默认分派给项目负责人。检查问题及需求两种类型。该批准必须发生在正式普通构建中，不能用测试构建预授予权限替代。
6. 测试结束撤销临时 API key、删除临时凭据文件、停止本次服务并关闭临时浏览器；保留不含敏感信息的响应状态及记录 ID 作为证据。

此前 `63bca4c` 的真实本地服务端链路已通过，但使用预授予权限的 E2E 构建；不能替代这里的原生弹窗人工验收。

## 非生产 OSS 与 HTTPS 资源只读核对

只读范围为本次任务说明、插件 `docs/BUGTAGS.md`、服务端 `custom_addons/customer_bugtags/docs/API.md` 和 `ARCH.md`。这些资料只要求准备已授权专用测试桶及 HTTPS 地址，未明确提供已授权的实际非生产桶、环境负责人、批准范围、测试 HTTPS 入口或专属测试项目。本次未读取 `.env`、凭据文件、环境变量值或云资源，不尝试猜测生产与测试资源。

结论：在已核对范围内未发现可直接使用的、明确授权的非生产 OSS 与 HTTPS 资源。仍缺测试环境标识与管理员授权、独立测试桶与前缀配置、专用受限服务端凭据的安全注入，以及数据库已绑定的测试 HTTPS 入口与证书。只需要管理员确认并安全配置这些资源；不要在聊天或文档提供实际凭据。真实 OSS 与 HTTPS 合成截图验证未执行。
