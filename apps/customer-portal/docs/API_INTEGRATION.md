# 门户接口联调说明

更新：2026-12-21。本文档记录门户前端当前对接的接口约定与待联调项。

## 1. 接口基线（历史核对结果）

只读核对 OS 系统已有 `customer_bugtags` 模块（路径 `/Users/leehu/orca/workspaces/yabo_platform/odoo-web/custom_addons/customer_bugtags/`，文档 `docs/API.md`、`controllers.py`、`models/bugtags.py`）结果：

- 已实现接口仅面向截图扩展与内部员工：
  - `POST /customer_bugtags/v1/projects/{project_code}/screenshots`（PNG 上传）
  - `POST /customer_bugtags/v1/projects/{project_code}/reports`（创建上报）
  - `GET /customer_bugtags/reports/{report_id}/screenshot`（内部登录用户查看/下载截图）
- 尚无面向客户的“项目专属链接 + 共用密钥”门户接口：没有密钥生成/校验、门户项目信息、门户上报列表/详情、门户截图与门户验收接口。现有 `/customer_bugtags/reports/{report_id}/screenshot` 要求内部员工登录及 Handler 组权限，无法使用项目共用密钥访问。
- 已有模型中也没有共用门户密钥、验收人姓名、验收时间等字段，尚未实现门户验收自动关单。
- 也没有门户会话接口：尚未实现项目共用密钥换取项目绑定会话、会话恢复与注销（含 HttpOnly Cookie 下发/清除）。

后续提交 `8b068db50` 已实现门户接口，本机 `18923` 于 2026-12-21 进一步升级 `customer_bugtags` 至 `19.0.1.4.3`，实现门户会话、列表/详情/截图/验收与管理接口，并支持严格限定的本机 HTTP 例外（仅回环，`customer_bugtags.portal_origin=http://localhost:5173`、`customer_bugtags.allow_local_http=1`、进程 `YABO_ENV=local`）。本机真实主入口为 `http://localhost:5173/`（独立 HTTP nginx 仅监听回环，提供 remote Vue 静态构建，并将任意项目代号的门户 v1 精确路由同源代理到 `127.0.0.1:18923`），OS 系统可信 Origin 为 `http://localhost:5173`；旧 `18444` 监听保留但非主入口。真实雅博登录成功与会话恢复仍需在 `localhost:5173` 使用有效授权密钥或会话复验（不得读取/回显、重置、轮换或伪造密钥/会话）。

## 2. 前端接口契约（待联调）

基础路径：`/customer_bugtags/portal/v1/projects/{project_code}`

门户首页手填的项目代号与专属链接中的代号共用此路径参数。服务端按 Bugtags 项目配置中的 `code` 精确匹配，成功时返回项目名称和代号供顶部栏展示。

- 鉴权：使用**项目绑定会话**。客户首次输入项目共用密钥，经 `POST .../session` 在服务端校验后建立会话；服务端优先通过 `Set-Cookie` 下发 `HttpOnly` 会话 Cookie（建议 `Secure`、`SameSite=Lax` 同站或 `SameSite=None; Secure` 跨站、`Path=/customer_bugtags/portal/v1/projects/{project_code}` 或全站路径并由服务端绑定项目），会话由服务端绑定到该项目且不可用于其他项目。前端所有门户请求使用 `credentials: 'include'` 与 `cache: 'no-store'`，不发送 `Authorization` 头。
- 前端不保存项目共用密钥或真实会话令牌到 `localStorage`、`sessionStorage`、URL 或日志；真实模式下会话凭据仅存在于浏览器 HttpOnly Cookie 中，页面脚本不可读取。项目共用密钥只在首次登录的 `POST .../session` 请求体中出现一次。
- 会话生命周期：支持过期（服务端返回 401 `session_expired`）与服务端撤销/密钥吊销（401 `session_revoked`）；前端收到后清除当前页面登录状态、退回密钥入口并提示“登录已失效，请重新输入访问密钥。”。没有会话时 `GET .../session` 返回 401 `session_required`，前端静默展示密钥入口。客户点击“退出”调用 `DELETE .../session` 由服务端注销会话并清除 Cookie。
- 若 OS 系统尚未实现会话接口：真实模式必须安全失败——登录或恢复会话失败时不进入门户、不持久化密钥；`GET .../session` 404/5xx 显示可重试错误或密钥入口；不会回退为把密钥写入浏览器存储或 URL。
- 请求/响应均为 JSON；错误响应体 `{"error": "错误代码"}`。
- 时间字段建议使用 ISO 8601（如 `2026-12-21T06:00:00Z`），前端按浏览器本地时区显示。
- 后端必须保证：无效密钥不泄露项目是否存在；一个密钥只能访问对应项目；验收人姓名由服务端校验并持久化；验收通过后由服务端自动关单并记录验收人与时间；响应返回更新后的完整记录。
- 门户部署推荐同源反向代理仅转发门户 v1 精确路由（`/customer_bugtags/portal/v1/projects/{project_code}/session`、`/reports`、`/reports/{id}`、`/reports/{id}/screenshot`、`/reports/{id}/acceptance`，项目代号为单个非空路径段，不开放通用 OS 系统代理；本机 nginx 在 5173 上仅监听回环 HTTP 提供静态前端并代理到 18923，转发 `Host`/`X-Forwarded-Host` 为 `localhost:5173`、`X-Forwarded-Proto: http`、`X-Forwarded-For` 为单个真实客户端地址、保留浏览器 `Origin`，按项目代号登录 POST 保留限流）。本机 HTTP 例外仅允许 `localhost:5173` 且 Odoo 与代理均绑定回环；其他环境和地址使用 HTTPS 并保持 `X-Forwarded-Proto: https`。独立静态站点跨源时 OS 系统需配置 CORS（允许精确 Origin、`Access-Control-Allow-Credentials: true`；Cookie 需 `SameSite=None; Secure`）。Cookie 鉴权的 `POST`/`DELETE` 需服务端配合 `SameSite`、Origin/CSRF 校验与 HTTPS（本机 HTTP 回环例外除外）。Cookie 保留 `Secure`；Chrome 在 HTTP localhost 下已验证该 Cookie 可设置并持久发送。

### 2.1 建立、恢复与注销项目会话

#### 首次登录（建立会话）

`POST /customer_bugtags/portal/v1/projects/{project_code}/session`

请求体：

```json
{ "access_key": "项目共用密钥" }
```

成功 `200`，响应体：

```json
{
  "project": { "code": "demo-project", "name": "示例项目" },
  "session": { "expires_at": "2026-12-28T06:00:00Z" }
}
```

响应头需包含 `Set-Cookie: <会话 Cookie>; HttpOnly; Secure; SameSite=Lax; Path=/customer_bugtags/portal/v1/projects/demo-project; Max-Age=...`（具体名称与属性由服务端确定，必须 HttpOnly，不复用到其他项目）。

错误：`401 invalid_project_key`（密钥错误）、`404 project_not_found`（项目不存在/已归档/密钥不属于该项目）、`429`、`5xx`。无效密钥不泄露项目内数据。

#### 恢复会话（刷新/重新打开同一项目）

`GET /customer_bugtags/portal/v1/projects/{project_code}/session`

无需请求体；浏览器自动携带 Cookie（`credentials: 'include'`）。

成功 `200` 响应体同登录响应 `{ "project": {...}, "session": { "expires_at": "..." } }`（`session` 可省略）。客户端据此直接进入首页，无需重新输入密钥。

错误：

- `401 session_required`：没有会话（首次访问），前端静默展示密钥入口，不提示错误。
- `401 session_expired`：会话过期，服务端应清除/忽略旧 Cookie；前端提示“登录已失效，请重新输入访问密钥。”并回到密钥入口。
- `401 session_revoked`：会话被服务端撤销（例如密钥吊销或管理员强制下线）；前端同样回到密钥入口并提示。
- `401 session_invalid`：Cookie 会话无效或与项目不匹配；前端静默回到密钥入口。
- `404 project_not_found`：项目链接有误或项目不可用，展示“项目不存在或专属链接有误。”。

#### 注销会话

`DELETE /customer_bugtags/portal/v1/projects/{project_code}/session`

无需请求体；浏览器携带 Cookie。成功 `204`（或 `200` 空响应），并应通过 `Set-Cookie` 过期同名 Cookie（`Max-Age=0`）。

服务端语义：注销只使当前项目的该会话失效，不影响同一设备上其他项目的独立会话；重新登录生成新的不透明会话标识。前端点击“退出”后清除页面状态并回到密钥入口；若注销请求失败（网络/5xx）保留当前页面登录并提示“退出登录失败，请检查网络后重试。”可重试，避免误以为已退出。

### 2.2 获取项目上报列表

`GET /customer_bugtags/portal/v1/projects/{project_code}/reports`

成功 `200`：

```json
{
  "reports": [
    {
      "id": 103,
      "report_type": "bug",
      "title": "扫码上料后工单状态未刷新",
      "reporter_name": "陈工",
      "status": "pending_acceptance",
      "acceptance_status": "pending",
      "assignee_name": "李工",
      "created_at": "2026-12-17T11:00:00Z",
      "updated_at": "2026-12-21T03:15:00Z"
    }
  ]
}
```

字段约定：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | 正整数 | 上报记录 ID |
| `report_type` | `bug` / `request` | 问题 / 需求 |
| `title` | 非空字符串 | 标题；现有模型取描述首行，建议服务端提供 |
| `reporter_name` | 非空字符串 | 上报人姓名（已有字段） |
| `status` | `todo` / `in_progress` / `pending_acceptance` / `closed` | 待处理 / 处理中 / 待验收 / 已关闭 |
| `acceptance_status` | `not_ready` / `pending` / `passed` / `failed` | 未进入验收 / 待验收 / 验收通过 / 验收未通过 |
| `assignee_name` | 字符串或 `null` | 修复人姓名；未分派时为 `null` |
| `created_at` / `updated_at` | ISO 8601 | 创建时间 / 最近更新时间；列表建议按 `updated_at` 倒序 |

### 2.3 获取上报详情

`GET /customer_bugtags/portal/v1/projects/{project_code}/reports/{report_id}`

成功 `200`：

```json
{
  "report": {
    "id": 103,
    "report_type": "bug",
    "title": "扫码上料后工单状态未刷新",
    "reporter_name": "陈工",
    "status": "pending_acceptance",
    "acceptance_status": "pending",
    "assignee_name": "李工",
    "created_at": "2026-12-17T11:00:00Z",
    "updated_at": "2026-12-21T03:15:00Z",
    "description": "扫码上料成功后，工单看板仍停留在“待上料”状态。",
    "resolution": "已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。",
    "accepted_by_name": null,
    "accepted_at": null
  }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `description` | 字符串 | 上报描述 |
| `resolution` | 字符串或 `null` | 处理结果；未填写时为 `null` |
| `accepted_by_name` | 字符串或 `null` | 验收人姓名；通过验收后由服务端记录 |
| `accepted_at` | ISO 8601 或 `null` | 验收通过并关单时间 |

### 2.4 验收通过

`POST /customer_bugtags/portal/v1/projects/{project_code}/reports/{report_id}/acceptance`

请求体：

```json
{ "acceptor_name": "张三" }
```

成功 `200`（返回更新后的完整记录，前端完全以该响应驱动界面）：

```json
{
  "report": {
    "id": 103,
    "report_type": "bug",
    "title": "扫码上料后工单状态未刷新",
    "reporter_name": "陈工",
    "status": "closed",
    "acceptance_status": "passed",
    "assignee_name": "李工",
    "created_at": "2026-12-17T11:00:00Z",
    "updated_at": "2026-12-21T06:00:00Z",
    "description": "扫码上料成功后，工单看板仍停留在“待上料”状态。",
    "resolution": "已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。",
    "accepted_by_name": "张三",
    "accepted_at": "2026-12-21T06:00:00Z"
  }
}
```

服务端语义要求：

- 仅 `status = pending_acceptance` 且 `acceptance_status = pending` 的记录允许验收通过；否则返回 `409`。
- 校验 `acceptor_name`：去除首尾空白后非空、长度不超过 120（前端同样限制，服务端为准）。
- 同一事务内：记录 `accepted_by_name`、`accepted_at`；自动关闭关联任务（置于完成阶段/状态）；更新上报为 `status = closed`、`acceptance_status = passed`；内外端读取同一状态。
- 并发或重复验收：已关闭记录再次提交返回 `409`，不应覆盖首次验收人与时间。

### 2.5 获取上报截图

`GET /customer_bugtags/portal/v1/projects/{project_code}/reports/{report_id}/screenshot`

成功 `200`：

- 响应正文为图片二进制，建议 `Content-Type: image/png`（与截图扩展上传的标记后 PNG 一致）；前端也接受其他 `image/*` 类型，按二进制 `Blob` 读取。
- 响应头建议 `Cache-Control: private, no-store`。
- 上限与上传接口一致：不超过 8 MiB；空响应或超过 8 MiB、非 `image/*` 类型时前端按异常响应处理。
- 鉴权与项目隔离同其他门户接口：依赖项目绑定会话 Cookie，只允许返回当前会话对应项目、且属于该项目的上报截图。
- 截图对象仍由服务端从私有 OSS 读取，不向门户暴露 OSS 密钥或对象键。

错误响应仍为 JSON `{"error": "错误代码"}`：

| HTTP | 建议错误码 | 说明 |
| --- | --- | --- |
| 401 | `session_required` / `session_expired` / `session_revoked` / `session_invalid` | 会话不存在或失效，前端退回密钥输入界面（过期/撤销给出提示） |
| 404 | `report_not_found` / `screenshot_not_found` | 记录不存在或截图尚未上传/缺失，前端显示“未找到该记录的截图。”并可重试 |
| 503 | `storage_unavailable` | 对象存储暂时不可用，前端提示稍后重试 |

### 2.6 错误约定

前端 `src/api/remotePortal.ts` 按 HTTP 状态映射，并读取 `error` 字段用于定位：

| HTTP | 建议错误码 | 前端行为 |
| --- | --- | --- |
| 400 / 415 / 422 | `invalid_acceptor_name`、`invalid_request` 等 | 表单内或页面提示，保留输入 |
| 401 | 登录：`invalid_project_key`；会话：`session_required` / `session_expired` / `session_revoked` / `session_invalid` | 登录时提示密钥无效；会话失效时清除页面登录状态回到密钥入口，过期/撤销提示“登录已失效，请重新输入访问密钥。” |
| 403 | `forbidden` | 提示无访问权限 |
| 404 | `project_not_found` / `report_not_found` / `screenshot_not_found` | 项目链接有误或记录/截图不存在提示 |
| 409 | `acceptance_not_available` 等 | 关闭验收弹窗，提示状态已变化并自动刷新详情 |
| 429 | `too_many_requests` | 提示稍后重试 |
| 5xx / 503 | `storage_unavailable` 等 | 提示 OS 系统暂时无法处理，可重试 |

前端同时处理网络异常、15 秒超时、非 JSON 错误页与响应结构不符（提示稍后重试）。字段和枚举以 `src/api/parsers.ts` 校验为准。

## 3. 本地模拟实现（非真实接口）

mock 模式由 `src/mock/mockPortal.ts` 在浏览器内实现上述接口语义（延迟、会话登录/恢复/注销、项目隔离、过期与撤销、验收冲突、姓名校验、按上报生成合成截图），仅通过 `npm run dev` / `npm run build:mock` 引入，remote 生产构建不包含该模块与演示密钥。mock 截图返回 `image/svg+xml`，画面内明确标注“本地模拟截图 · 未连接 OS 系统”，不代表真实上报截图。

专用模拟状态（仅 mock 模式使用 `localStorage`）：

- `bugtags.mock.sessions.v1`：按项目代号保存不透明模拟会话记录 `{ sessionId, projectCode, expiresAt, revoked }`；`sessionId` 为随机不透明标识，不是项目共用密钥，不包含或派生自演示密钥。默认有效期 7 天。
- `bugtags.mock.portal.v1`：模拟上报数据与验收状态（不包含项目访问密钥字段）。
- 演示共用密钥仅存在于 mock 代码与页面提示中；登录时只用于校验，不写入任何浏览器存储。旧版本 `sessionStorage` 中的 `bugtags.portal.key.*` 原始密钥会在应用启动时清理。
- 模拟服务端过期/撤销可通过令 `expiresAt` 过期或将对应记录 `revoked` 置为 `true` 演示：恢复会话与业务请求会返回 `session_expired` / `session_revoked`，前端清理页面状态并回到密钥入口；前端每次模拟请求读取该存储以模拟服务端撤销即时生效。

| 演示项目代号 | 项目名称 | 共用密钥 | 初始记录 |
| --- | --- | --- | --- |
| `demo-project` | 示例项目 | `demo-portal-key` | 6 条（问题 4、需求 2；含待验收、已关闭、验收未通过与待分派） |
| `demo-project-b` | 示例项目 B | `demo-portal-key-b` | 2 条（用于验证项目隔离） |

## 4. 待联调与待确认清单

1. **门户会话接口**：OS 系统 18923 已升级至 19.0.1.4.3 并设可信来源 `http://localhost:5173`；5173 HTTP 同源代理已验证 yabo 与非 yabo 项目代号的匿名 `GET .../session` 返回 401 `session_required`、错误密钥 `POST .../session` 返回 401 `invalid_project_key`，以及错误/缺失 Origin 403、非本机 Host 421；隔离 stub 后端验证非 yabo 项目 5 类 v1 路由均到达后端且非门户路由不转发、登录限流生效；真实 19.0.1.4.3 隔离库与独立 Chrome 已验证 HTTP localhost 下 `__Secure-bugtags_portal` Secure/HttpOnly/SameSite=Lax Cookie 的登录、刷新、重开、退出与撤销。仍需在 `http://localhost:5173/` 使用有效授权密钥或会话验证真实雅博登录成功、刷新/重开恢复、项目隔离、退出、过期与撤销（当前无可用真实密钥/会话，不得重置、轮换或伪造）。
2. **门户业务接口**：OS 系统已实现；真实登录后的上报列表、详情、验收与截图仍需在 `http://localhost:5173/` 使用授权会话复验。
3. **会话安全要求**：Cookie `HttpOnly`（前端不读）、`Secure`、按项目隔离与 `SameSite`/CSRF/Origin 防护；会话到期时间与续期策略；服务端撤销入口（密钥轮换/吊销或管理员强制下线时应使相关会话立即失效）；Cookie 与响应不得写入访问日志。真实联调前需确认会话接口与 Cookie 名称/路径/有效期。
4. **项目共用密钥管理**：在 OS 系统项目配置中生成、查看/重新生成、吊销密钥，并确定是否设置有效期与轮换方式；密钥只保存哈希更安全。
5. **验收自动关单与审计**：服务端需新增验收人姓名、验收时间字段；验收通过在同一事务中自动关单并记录姓名与时间；确认关闭范围（关联原生任务置为完成/关闭，以及门户上报状态）。
6. **验收未通过**：流程图包含“验收失败 → 重新打开”，目前门户只提供“验收通过”入口；是否需要客户在门户提交验收不通过及原因，需确认接口与操作规则。
7. **字段补齐**：列表 `title` 来源（现有模型仅有描述）；`resolution`（处理结果）由内部员工在何处填写并同步到上报；`assignee_name` 取自分派后的修复人。
8. **CORS / 部署**：独立静态门户域名与 OS 系统域的跨域 Cookie 配置（`Access-Control-Allow-Credentials`、精确 Origin、`SameSite=None; Secure`）或同源反向代理；HTTPS；缓存头 `Cache-Control: no-store`。
9. **入口形式**：对外统一入口为门户根地址（本机 `http://localhost:5173/`，OS 系统项目表单「客户门户入口」指向该根地址）；客户在根页先手填项目代号，再输入密钥。旧项目专属深链接 `http://<门户地址>/#/p/<project_code>` 保留兼容，但不再是必需入口。
10. **门户截图接口**：OS 系统已实现 `GET .../reports/{report_id}/screenshot`；5173 真实登录后的真实 PNG 复验待授权会话，mock 截图仍为合成图，remote 单元/拦截验证不能替代真实登录联调。
11. **安全与滥用防护**：失败鉴权限流、密钥/会话值不写入日志、验收接口幂等/并发控制；确认所有上报是否都始终存在截图及缺失时的展示方式。
12. **真实联调验证**：HTTP 5173 根入口两步流程、无演示回退、无 HTTPS/18444 重定向、任意项目代号门户 v1 代理、匿名/错误密钥/Origin/Host/限流校验已实测；隔离合法夹具已用真实 19.0.1.4.3 隔离库与独立 Chrome 验证 localhost HTTP Secure Cookie 登录、刷新、重开、退出与撤销；真实雅博登录成功、Cookie 恢复、浏览器重开、退出、过期/撤销及真实 OSS 截图/验收关单的浏览器复验待有效授权密钥或会话（不读取/回显、重置、轮换或伪造），此前主机 `127.0.0.1` Cookie 不会跨到 `localhost`，需在 `http://localhost:5173/` 首次重新登录。

## 使用教程

以下路径沿用项目门户会话。新登录或恢复现有会话时，若凭据有效但门户项目未关联可用的 OS 系统项目，服务端返回 `403 project_not_configured`，页面提示联系管理员。

- `GET /tutorials?q=<keyword>&page=<number>` 返回 `series`、`tutorials` 和 `has_more`。首页仅返回系列和独立教程，搜索也返回匹配的章节。
- `GET /tutorials/series/<series_id>?page=<number>` 返回 `series`、有序章节 `tutorials` 和 `has_more`。精确路径代理需同时放行这一接口。
- `GET /tutorials/<tutorial_id>` 返回教程和有序步骤。章节的 `series` 摘要含所属系列的 ID 和标题，`public` 表示公共内容。
- `GET /tutorials/<tutorial_id>/steps/<step_id>/media` 返回已授权的图片或视频。

教程步骤可选的 `images` 数组包含按上传顺序排列的附加图片 ID 和文件名。前端向同一步骤的媒体请求加 `?image_id=<id>` 读取指定图片。原有媒体字段仍用于首个图片或视频。
