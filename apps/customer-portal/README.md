# 泰源合 客户门户（bugtags-admin）

独立 Vue 3 客户门户前端。对外统一入口为门户根地址（本机为 `http://localhost:5173/`，仅回环 HTTP）：客户先在根页手填 OS 系统 Bugtags 项目配置中的项目代号，再输入该项目由 OS 系统生成的门户访问密钥。进入后顶部栏显示服务端确认的项目名称和代号。旧项目深链接 `/#/p/<项目代号>` 保留兼容，但不是必需入口。

当前交付为**可本地运行与验证的 Vue 前端**。OS 系统 `18923` 的 `customer_bugtags`（19.0.1.4.3）已实现门户会话与业务接口，本机 `http://localhost:5173/` HTTP 门户与同源代理已接入；根入口两步流程、任意项目代号路由、匿名访问与错误密钥路径已实测，隔离合法夹具已验证 localhost HTTP 下既有 Secure Cookie 登录/重开恢复，真实雅博密钥/授权会话不可用时的生产登录与业务数据流待复验。

- 本地默认使用**明确标识的浏览器内模拟模式**（页面顶部与页脚均显示“本地模拟模式”，访问页提供演示密钥），不发起任何网络请求；详情页的截图也是带“本地模拟截图 · 未连接 OS 系统”标识的合成图，不是真实上报截图。
- 真实接口客户端已通过单元测试。项目代号对应关系与待联调项见 [docs/API_INTEGRATION.md](docs/API_INTEGRATION.md)。

## 环境与启动

> 本机运行状态（2026-12-21 17:32）：主入口为 `http://localhost:5173/`，由独立 nginx（配置位于 odoo-web 工作区 `.local/odoo-web-oss-e1b992207/portal-yabo/entry-5173/`）仅监听回环 `127.0.0.1/::1:5173` 的 HTTP，直接提供 remote Vue 静态构建（不跳 HTTPS/18444），并将符合后端规则的任意项目代号门户 v1 精确路由（`/customer_bugtags/portal/v1/projects/<project_code>/{session,reports,reports/<id>,reports/<id>/screenshot,reports/<id>/acceptance}`，禁止通用 OS 系统代理）同源代理到 `127.0.0.1:18923`；代理覆盖 `Host` / `X-Forwarded-Host` 为 `localhost:5173`、`X-Forwarded-Proto` 为 `http`、`X-Forwarded-For` 为单个 `$remote_addr`，保留浏览器 `Origin` 并按项目登录 POST 保留限流（12r/m、burst 8）。OS 系统 18923 已升级 `customer_bugtags` 19.0.1.4.3，仅在回环本地 HTTP 例外下信任 `http://localhost:5173`（`customer_bugtags.allow_local_http=1` 且进程 `YABO_ENV=local`）；旧 5173 的 HTTPS 证书文件仅留档未启用。`http://127.0.0.1:5173/` 仅兼容重定向到 `http://localhost:5173/`；旧 `18444` 服务保持原样非主入口。5173 当前静态构建为泰源合品牌 + 宽屏问题列表版 `index-I7bEr1xx.js` + `index-CgJP1J0w.css`（2026-12-21 17:32 备份后原子更新，备份目录 `frontend.backup-pre-tyh-brand-20261221`）。`npm run dev`、`npm run build:mock` 与 `src/mock/` 本地模拟开发命令及数据源码保持不变；需要本地 mock 开发时先停止 5173 HTTP 门户进程再执行 `npm run dev`。

- Node.js `>= 22.12.0`（当前验证环境 v22.12.0）
- 项目独立维护依赖与配置，不引用其他仓库的雅博业务配置
- 新增生产依赖 `element-plus@2.14.10`（MIT，精确锁定），仅在问题/需求列表按需引入 `ElTable`/`ElTableColumn` 与表格样式，不注册全量组件；产物体积影响见下方验证结果

```sh
npm install
npm run dev
```

本地模拟模式启动后打开（注意：当前本机 5173 由 HTTP 真实门户占用，执行 mock 开发前需先停用该占用）：

- 模拟入口页：`http://127.0.0.1:5173/`（通用项目代号表单，不列出或回退演示项目）
- 手填项目代号 `demo-project`，下一步输入共用密钥 `demo-portal-key`
- 另一演示项目代号 `demo-project-b`，共用密钥 `demo-portal-key-b`

本地模拟登录与数据保存在当前浏览器的专用模拟状态（`localStorage`）：`bugtags.mock.sessions.v1` 保存按项目隔离的不透明模拟会话记录，`bugtags.mock.portal.v1` 保存模拟上报与验收状态；首次登录后刷新或关闭再打开同一项目无需重新输入密钥，验收后的状态也会保留。模拟密钥与数据仅存在于 mock 模式构建中，共用密钥本身不会写入任何浏览器存储。

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 以 mock 模式启动开发服务器（默认使用本地模拟数据） |
| `npm run dev:remote` | 以 remote 模式启动开发服务器，请求真实 OS 系统接口 |
| `npm run build` | 类型检查并构建 remote 生产包到 `dist/`（不含模拟代码与演示密钥） |
| `npm run build:mock` | 类型检查并构建 mock 包到 `dist/`（供本地演示与 E2E 使用） |
| `npm run build:extension` | 类型检查并构建泰源合 Clipper 扩展专用 portal 包到 `dist-extension/portal/`（remote、相对资源、无 mock/.env/远程脚本） |
| `npm run preview` | 预览当前 `dist/` |
| `npm run lint` | ESLint（`flat/essential` + TypeScript 推荐规则） |
| `npm run typecheck` | `vue-tsc --noEmit` |
| `npm test` | Vitest 单元与组件测试 |
| `npm run test:e2e` | Playwright 真实 Chrome 端到端验证（自动构建 mock 包并启动预览） |
| `npm run verify` | lint、类型检查、单元测试、remote/mock/extension 构建 |

### 接入真实 OS 系统接口

构建模式由 `npm run` 脚本与 Vite `--mode` 自动提供（无需提交或携带任何 `.env` 文件）；`VITE_PORTAL_API_BASE` 仍可通过进程环境变量或本机未提交的本地环境文件覆盖：

| 变量 | 说明 |
| --- | --- |
| `VITE_PORTAL_API_MODE` | `mock` 或 `remote`；`dev`/`build:mock` 为 mock，`dev:remote`/`build`/`build:extension` 为 remote，脚本自动提供 |
| `VITE_PORTAL_API_BASE` | OS 系统服务源地址，例如 `https://os.example.com`；留空表示与门户同源 |

本地联调可直接用进程环境变量覆盖 API 地址（也可在项目根目录使用被忽略的本地环境文件，但不要提交 `.env`）：

```sh
VITE_PORTAL_API_BASE=https://os.example.com npm run build
```

### 泰源合 Clipper 扩展接入

- **源码入口**：`src/main.ts` 在 `import.meta.env.MODE === 'extension'` 时进入 `src/extension/bootstrap.ts`；运行时适配位于 `src/extension/runtime.ts`，缺配置/权限引导视图位于 `src/extension/ExtensionSetupView.vue`。扩展构建仍然复用同一 `App.vue`、路由、`PortalApi` 与全部登录/列表/详情/截图/验收 UI。
- **构建命令与产物**：`npm run build:extension` 输出 `dist-extension/portal/`，自包含 `index.html`、`favicon.svg` 和本地 `assets/`（`index-*.js`、`index-*.css`、`bootstrap-*.js`、`bootstrap-*.css`）；也可用 `npm run build:extension -- --outDir <目录>` 覆盖输出根目录（根直接包含 `index.html`、`favicon.svg` 与 `assets/`，便于整体复制到扩展 `portal/`）。`index.html` 仅引用 `./assets/...` 相对路径，使用现有 hash 路由，可在 `chrome-extension://<id>/portal/index.html` 子路径下运行；构建禁用 `.env` 加载（`envDir: false`），不包含 mock 分包、演示密钥、远程脚本、内联脚本或读写密钥/Cookie 的代码，满足 MV3 默认 CSP（`script-src 'self'`）。
- **扩展侧打包约定**：将 `dist-extension/portal/` 目录整体复制到扩展产物的 `portal/`（例如 `apps/extension/dist/portal/`），扩展内打开 `chrome.runtime.getURL('portal/index.html')`；无需修改静态资源路径或重写 hash 路由。独立浏览器版 `npm run build` / `build:mock` 产物与行为保持不变。
- **运行时 API 入口与权限契约**：扩展页面从 `chrome.storage.local` 的 `bugtagsSettings.server` 读取服务器地址并严格校验（仅 HTTPS，或 `http://localhost`/`http://127.0.0.1`；必须为 origin，不含路径/查询/hash/凭据），以该 origin 作为 `PortalRuntimeConfig.apiBaseUrl`；**绝不读取或复用旧 `portalUrl`、`bugtagsToken` 或浏览器 Cookie 值**。请求继续使用现有门户 v1 路径、`credentials: 'include'`、无 `Authorization` 头、不写入密钥到浏览器存储。若未配置/地址无效，页面展示引导并优先调用 `chrome.tabs.create({ url: chrome.runtime.getURL('options.html'), active: true })` 在前台新标签打开扩展设置（仅在 tabs 不可用时回退 `chrome.runtime.openOptionsPage()`）；若缺少服务器 host 权限，页面展示授权入口，仅在用户点击后调用 `chrome.permissions.request({ origins: ['<protocol>//<hostname>/*'] })` 申请精确 host 权限（Chrome match pattern 不含端口），并监听 `chrome.storage.onChanged`、`chrome.permissions.onAdded/onRemoved` 与窗口 focus 重新检查。
- **服务端边界（需协调，不在本次擅自修改）**：现有门户会话依赖 `HttpOnly`、`Secure`、`SameSite=Lax` Cookie 与 OS 系统精确可信 Origin（本机为 `http://localhost:5173`）；`chrome-extension://<扩展ID>` 页面直接跨源请求当前不会通过现有 Origin/CSRF 校验，Cookie 跨站发送也需服务端配合。可选协调方案：① 服务端为精确 `chrome-extension://<实际扩展ID>` 增加受控 Origin/CORS/跨站 Cookie 策略并保留限流与 CSRF 校验（需在隔离库验证，不能使用通配符或放宽现有门户）；② 由扩展后台消息桥代发请求并同步调整服务端认证/会话契约；③ 其他经总管与 Clipper Worker/服务端 Worker 确认的专用网关方案。在此之前扩展构建仅复用既有 API 契约与服务端能力，不自行修改插件/Odoo、不放宽 Origin/Cookie/CSP/限流、不读取浏览器凭据；真实扩展内跨源登录需服务端方案落地后再验收。
- **显式入口一次性授权（事项 43 Vue 侧草案）**：Vue 侧新增 `src/extension/entryAuth.ts` 与注入接口 `src/composables/portalEntryAuth.ts`，按已提交总管的草案实现页面端消息客户与状态机，但**不实现 Clipper 外层入口/后台桥，也不修改 Odoo 或现有 dist**。消息名：`tyh-portal:entry-claim`（页面启动时一次性 claim，响应 `{version:1,ok,entryId,server,projectCode}` 或 `{ok:false,reason}`）、`tyh-portal:entry-authorize`（仅在首个 `session_required` 且可信 claim 快照仍与当前路由/server 匹配时调用一次，响应 `tyh-portal:entry-authorize-result` 结构化 `ok/reason`，不含 key/cookie）、`tyh-portal:entry-cancel`（session 有效/撤销/过期/配置变化/退出/卸载/取消时消费并取消在途请求）。页面先 GET 现有 Cookie 会话：有效直接进入并消费 intent（不调用 authorize）；缺配置/权限不 claim 不请求；后台拒绝、401/403、撤销/过期、换服务器或项目、主动退出均不自动重试；页面通过 `requestId/entryId/epoch/当前 server+project 快照` 丢弃迟到响应，页面不读 `bugtagsToken`/Cookie，消息/URL/DOM/日志无密钥。旧插件无消息处理或返回 unsupported 时静默回退现有手工登录；手动 AccessView、既有 API/状态提示和 standalone 构建保持不变。当前隔离验证使用合成 adapter/API 的 22 项单元测试（`tests/unit/entryAuth.test.ts`）及临时 MV3 扩展冒烟；现有 `dist`/最终集成构建由 Clipper Worker 在事项 41/42 完成后统一刷新；后台桥实现与协议最终对齐仍待下一步。

## 功能

- **通用入口、项目代号与共用密钥**：对外入口为 `http://<门户地址>/`（本机 `http://localhost:5173/`）；根页先手填项目代号，下一步输入 OS 系统生成的门户密钥（无项目专属链接必需，也无演示项目回退/预填）。旧项目专属深链接 `http://<门户地址>/#/p/<项目代号>` 保留兼容。首次输入本项目共用密钥后由服务端建立项目绑定会话；真实模式使用 HttpOnly Cookie（前端不保存密钥或真实会话令牌到 `localStorage`/`sessionStorage`/URL/日志），mock 模式使用专用模拟会话状态。首次登录后本设备记住该项目登录：刷新、关闭再打开并手填同一项目代号或打开旧深链接均无需重新输入密钥；每个项目会话独立，未登录项目及他项目密钥仍被拒绝；“退出”注销当前项目会话并回到密钥入口；会话过期或被服务端撤销时回到密钥入口并提示“登录已失效，请重新输入访问密钥。”。旧版 `sessionStorage` 中的原始密钥会在启动时清理。
- **管理后台布局**：登录后采用左侧 Element Plus `ElMenu` 侧边栏（门户品牌、当前项目名称与代号、首页/问题/需求/流程说明、底部退出），导航项进入 Tab 顺序并支持 Enter/Space 激活，沿用现有门户色彩、字体、圆角与图标；窄屏（≤900px）侧边栏收起，由顶部菜单按钮打开抽屉，支持关闭按钮、遮罩点击、Esc 关闭及导航后自动收起，退出按钮仍在侧栏可用。
- **首页**：项目名称、记录总数、待验收提醒，以及“问题 / 需求 / 流程说明”三个入口与各自数量。
- **问题页分栏（桌面）**：问题页（`/issues`）与问题详情（`/reports/:id`）在桌面（≥1200px）采用泰源合自己的左列表 / 右详情同页分栏。左栏保留 Element Plus `ElTabs` 状态页签「全部 / 待处理 / 处理中 / 待验收 / 已关闭」、默认全部、严格按后端处理状态枚举 `todo / in_progress / pending_acceptance / closed` 筛选并展示当前检索结果下的精确数量；筛选同步到 URL `?status=`。左栏提供按编号或标题定位输入（`?q=`，支持 `#编号`/纯数字编号或标题子串，与状态筛选叠加，无结果时可清除定位；状态页签计数随定位结果更新）。左栏问题行为紧凑锚点列表，只展示编号、标题与中文处理状态（待处理/处理中/待验收/已关闭），标题最多两行并保留 `title` 全文提示；当前选中行以主色浅底、左侧主色边线、箭头强调并输出 `aria-current="page"`，支持 Tab 聚焦与 Enter/点击进入详情。`/issues` 桌面右栏显示选择提示；直接访问或点击问题后右栏同页复用既有详情（标题、状态徽标、处理进度、问题描述、处理结果、截图、处理信息/验收操作），不仿制参考产品视觉；右栏人名与日期使用现有字段并对齐/换行治理。详情内切换问题复用已加载左栏、仅刷新右栏并更新选中高亮，不重复请求列表；浏览器前进/后退保留详情切换历史；左栏筛选或定位仅更新列表与查询、不关闭当前详情，返回链接保留当前筛选与定位查询；验收通过后右栏以服务端返回为准更新，并同步左栏选中行的处理状态、状态页签计数与筛选结果。
- **详情顶部与角色操作**：详情顶部操作区显示「客户可用操作」并提供现有“刷新状态”；头部以「当前状态」明确展示处理状态徽标，同时显示类型/验收徽标、上报人、上报时间与可见修复人（无修复人时显示“待分派”）。待验收时的“验收通过”操作与已关闭验收结果紧跟详情头部，便于确认当前状态与可执行动作；仅展示角色已有的读取/验收操作，不新增内部 chatter、活动模块或未授权状态流转。验收关单后同一页面的详情、左栏选中行、状态计数与筛选立即同步，服务端返回状态优先。
- **需求列表**：需求页保持既有 Element Plus `ElTable`/`ElTableColumn` 六列表格（编号、标题、处理状态、验收状态、修复人、上报时间），上报人紧凑副行，无状态页签；需求详情保持原单栏宽度约束，不渲染问题左栏。问题/需求均保留加载、空数据、筛选空态、失败重试、未授权退出与当前项目范围。
- **宽屏与窄屏问题页**：宽屏（1600px）问题分栏使用可用宽度（主内容不受 980px 上限约束），左栏筛选与列表对齐、右栏详情占满剩余宽度并保持可读；需求页与需求详情仍保持原有内容宽度约束。窄屏（<1200px，含 390px）问题页改为分别查看列表/详情：`/issues` 仅显示紧凑问题列表，`/reports/:id` 仅显示详情（左栏隐藏且不占宽度），返回列表保留筛选；问题列表与详情均无整页横向溢出，状态页签仍可操作；需求表格仍只在自身区域横向滚动。
- **详情**：展示四步处理进度（待处理 → 处理中 → 待验收 → 已关闭）、修复人、问题/需求描述、处理结果、验收状态、验收人与验收时间；支持“刷新状态”重新向服务端获取最新数据。
- **截图**：详情页展示上报截图（加载、失败提示与重试、在新窗口查看大图）。mock 模式返回带明确模拟标识的合成 SVG；remote 模式按契约使用会话 Cookie（`credentials: 'include'`）获取图片 Blob 并校验内容类型与大小；已在用户已登录 Chrome 标签只读复验雅博真实 OSS 上报 #1 图片正常加载。
- **验收通过**：待验收记录可点击“验收通过”，在弹窗中填写验收人姓名并确认（必填、去除首尾空白、最多 120 字符、提交中防重复）；弹窗支持 Esc 关闭、焦点陷阱与关闭后焦点恢复、打开时锁定背景滚动；出错保留姓名并提示，编辑时清除旧错误；短视口下背景可滚动访问全部操作。提交后以**服务端返回的记录**驱动界面，自动显示已关闭、验收人与验收时间；若服务端返回其他状态则如实显示该状态。冲突时提示并自动刷新为服务端最新状态。
- **流程说明**：用步骤与状态图例说明上报、分派、处理、验收、自动关单及验收未通过重新打开。
- **窄屏适配**：320px / 390px 宽度下页面无横向溢出；侧边栏收起为抽屉导航；问题页分别查看紧凑列表与详情（定位、状态页签可用，返回保留筛选/定位）；需求表格在自身区域内横向滚动查看全部列；状态页签在窄屏可操作；短视口下验收弹窗可完整滚动操作。

## 目录结构

```text
src/
  api/          接口类型、remote 客户端、响应解析校验、错误映射、依赖注入
  components/   门户布局、Element Plus 侧边栏菜单、密钥入口、Element Plus 数据表格、问题分栏布局/紧凑列表、进度条、状态徽标、验收弹窗等
  composables/  旧版密钥清理、列表/详情/截图数据加载（含竞态、动态详情切换与卸载处理）、布局宽度注入
  domain/       状态标签、进度步骤、编号解析与时间格式化
  extension/    Clipper 扩展运行时配置/权限/选项页适配与引导视图（仅 extension 构建）
  mock/         浏览器内模拟门户数据与验收逻辑（仅 mock 构建引入）
  router/       路由定义（hash 模式）与路由工厂
  styles/       设计 Token 与全局基础样式
  views/        首页、问题分栏工作区、需求列表、详情、流程说明、项目代号入口页
docs/API_INTEGRATION.md  门户接口契约、部署约定与未验证项
tests/unit/     Vitest 单元与组件测试
tests/e2e/      Playwright 真实浏览器端到端测试
```

## 验证结果

以下在项目根目录实际执行（2026-12-21，Node v22.12.0，macOS）：

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| ESLint | `npm run lint` | 通过，无错误与警告 |
| 类型检查 | `npm run typecheck` | 通过 |
| 单元/组件测试 | `npm test` | 17 个测试文件、152 项全部通过（新增 `tests/unit/entryAuth.test.ts` 22 项：消息 adapter/结构化响应、一次性 claim/authorize 与取消迟到丢弃、Cookie 会话优先、首个 session_required 仅一次、拒绝/撤销/过期提示、退出不自动重登、换配置/权限移除取消与迟到响应丢弃、缺配置/缺权限、旧插件兼容、手工登录与无密钥泄漏；其余 130 项保持通过） |
| remote/mock 独立构建 | `npm run build` / `npm run build:mock` | 通过（无需 `.env` 文件，Vite mode 自动提供运行模式）；remote `index-mA8Z1iGf.js` 419.83 kB/gzip 151.30 kB + `index-DIhAOs9C.css` 110.83 kB/gzip 17.20 kB；mock `index-AnWyWrRp.js` 421.14 kB/gzip 151.78 kB + `mockPortal-C4Rp8Vcw.js` 11.47 kB/gzip 4.58 kB + `index-DIhAOs9C.css` 110.83 kB/gzip 17.20 kB；独立浏览器版行为由下方 16 项 E2E 验证 |
| extension 构建 | `npm run build:extension` | 通过；产物 `dist-extension/portal/`（`index.html` + `favicon.svg` + 4 个本地 assets：`index-CaZUm84a.js` 414.76 kB/gzip 149.47 kB、`index-DIhAOs9C.css` 110.83 kB/gzip 17.20 kB、`bootstrap-CSqVWl96.js` 12.30 kB/gzip 4.86 kB、`bootstrap-B0Q9CxOA.css` 1.16 kB/gzip 0.41 kB）；静态审计：`./assets` 相对引用、无内联脚本/外部脚本/远程 URL、无 `eval(`/`new Function(`、无 mockPortal/演示密钥/demo-project、无 `.env` 或硬编码 `localhost:5173`/`127.0.0.1:18923` |
| 扩展独立预览与真实 MV3 冒烟 | 独立临时 MV3 扩展（Chromium，严格 CSP `script-src 'self'`）+ 合成配置/API | 通过：缺配置/无效配置（含仅旧 portalUrl）忽略旧链接并打开 `options.html` 前台新标签（实际 MV3 验证无 Could not create an options page）；精确 host 权限仅在用户点击后申请；真实临时 MV3 扩展从 `chrome-extension://<id>/portal/index.html#/p/demo-project/reports/103` 加载全部本地 assets 200 并显示问题分栏：定位输入过滤到 #103、左栏选中高亮、头部显示当前状态/修复人/客户可用操作、详情与真实截图加载、验收后左栏 #103 同步「已关闭」、状态页签计数与筛选结果同步、切换 #102 保留列表、390px 下左栏隐藏/详情独立/返回列表无整页横溢，0 控制台/页面错误；未读取/写入真实数据或用户 Cookie |
| 隔离真实 Odoo 四态与客户验收联调 | 隔离库 `bugtags_assignee_clipper_verify`（后端 `6d2f10042`，`127.0.0.1:18896`）+ 临时 HTTPS `localhost:4176` 回环代理 + Playwright + 0600 合成客户凭据（仅程序读取，不回显） | 通过：临时代理按约定覆盖 `X-Forwarded-Host: localhost:4176`、`X-Forwarded-Proto: https`、`X-Forwarded-For: 127.0.0.1` 并保留 Origin；初始真实列表四态齐全（全部4/待处理1/处理中1/待验收1/已关闭1），定位 #1 待处理详情显示当前状态、修复人待分派、仅刷新操作；执行隔离脚本 `start` 后刷新为处理中、修复人变为真实开发成员；`approve` 后刷新为待验收并出现客户验收操作；在 Vue 用合成验收人确认后真实 Odoo 自动关单返回已关闭/验收通过，详情、左栏选中行、验收人/验收时间与计数同步，清除定位回到全部4/待处理0/处理中1/待验收1/已关闭2；切待验收筛选该行移出且详情保持关闭，切已关闭筛选显示 #1/#4 且 #1 保持选中，返回保留筛选；390px 列表/详情分离无整页横溢；刷新直达已关闭详情保持，文档 Cookie 为空、URL/Storage 无密钥；仅匿名会话探测预期 401 资源日志，无其他页面/控制台错误；未触及 18923、5173、真实客户数据或生产实例，隔离库合成工作项 #1 已按流程关闭供留档 |
| 真实浏览器 E2E | `npm run test:e2e` | 16 项全部通过：新增 4 项问题分栏/定位 E2E（桌面左栏紧凑行/选中高亮/详情切换复用左栏/浏览器前进后退/详情内筛选与返回保留；直达问题详情与授权/验收同步左栏/详情顶部状态修复人可用操作/状态计数与筛选同步；左栏按编号或标题定位与状态筛选组合、URL/详情选中/返回保留；390px 直达详情、返回筛选列表、定位与无整页横溢），更新既有主流程、Tabs、宽屏分栏（1600px 主内容 >1300px、左栏筛选与列表对齐、右栏详情同页）、项目隔离、需求表格六列与键盘进入详情、390px 侧栏/验收弹窗无横溢、QA 回归（需求描述/截图/焦点陷阱/旧错误清除）及会话持久化全部通过；全程浏览器控制台与页面错误为 0 |
| 依赖与产物体积 | `npm audit --omit=dev` + `npm run build` | `element-plus@2.14.10`（MIT）为唯一新增生产依赖，生产依赖审计 0 个已知漏洞（完整审计中 8 项为原有 Vitest/Tinypool 等开发工具依赖）；按需导入表格、菜单与页签组件及样式，不注册全量组件。问题分栏/定位构建 remote 产物 JS 419.83 kB / gzip 151.30 kB + CSS 110.83 kB / gzip 17.20 kB，较上一版品牌构建（JS 412.11 kB / gzip 148.56 kB + CSS 104.08 kB / gzip 16.14 kB）JS 原始 +7.72 kB / gzip +2.74 kB、CSS 原始 +6.75 kB / gzip +1.06 kB。本次仅在本地构建与验证，未写入 5173 或 Clipper dist、未重启 nginx/OS 系统服务；5173 仍运行此前部署的 `index-I7bEr1xx.js` / `index-CgJP1J0w.css` |
| remote 会话流程浏览器探针 | `npm run build` + `vite preview` + Playwright 拦截合成 Cookie 后端 | 通过：首次 `GET .../session` 401 时静默展示密钥入口；`POST .../session` 在请求体提交密钥并收到 HttpOnly Cookie；`document.cookie` 不可见、`localStorage`/`sessionStorage` 为空且无密钥；刷新自动恢复；项目切换隔离；`DELETE .../session` 清除 Cookie 后退出；服务端返回 `session_expired` 时回到密钥入口并提示；全程无 `Authorization` 头、0 控制台错误 |
| 5173 真实 HTTP 门户（生产 + 隔离夹具） | `http://localhost:5173/` + Chrome Playwright + 隔离合法夹具 | 通过：生产 HTTP 根页直接 200、无 HTTPS/18444 跳转，Chrome 最终地址 `http://localhost:5173/#/`；根页手填项目代号、无演示回退/预填/模拟标识，空提交提示“请输入项目代号。”；`yabo`、非 `yabo` 的 `other-project` 与 32 位十六进制代号均进入密钥页，同源 `GET .../projects/<code>/session` 由 18923 返回 JSON 401 `session_required`（非 nginx HTML 404）；错误密钥 `POST .../session` 经 5173 同源代理返回 401 `invalid_project_key`、页面提示密钥无效、无 Cookie 落盘且 `localStorage`/`sessionStorage` 为空；错误/缺失 `Origin` 403、非本机 Host 421、`127.0.0.1:5173` 302 到 `http://localhost:5173/`、额外路径与 `/odoo`、`/web` 均 404 且不转发；旧深链接 `/#/p/yabo` 兼容；浏览器 0 个页面错误与非预期控制台错误；隔离合法夹具验证：既有 `__Secure-bugtags_portal` Secure/HttpOnly/SameSite=Lax Cookie 在 Chrome HTTP localhost 下可设置并持久发送、关闭重开浏览器后手填同一项目代号无需密钥恢复会话、密钥不落盘、代理头 Host/X-Forwarded-Host=localhost、X-Forwarded-Proto=http、Origin 保留且非 yabo 登录 POST 限流触发 429 JSON |

E2E 使用本机 Google Chrome（Playwright `channel: chrome`），自动执行 `build:mock` 与 `vite preview`，未连接真实 OS 系统；若本机没有 Chrome，可先执行 `npx playwright install chromium` 再以 `BUGTAGS_E2E_CHANNEL=chromium npm run test:e2e` 运行。验证截图保存在 `test-results/`（已忽略，不入库）。

### 已验证范围

- 根页通用项目代号入口：手填项目代号再输入密钥；无演示项目列表/回退/预填；空值校验；旧深链接兼容；“更换项目”返回空白根页；密钥入口的空值校验、错误密钥提示、显示/隐藏切换；首次登录后刷新/关闭再打开并手填同一项目自动恢复；退出后刷新/重开保持未登录；项目切换隔离（A/B 会话独立、A 密钥不能登录 B）；会话过期、服务端撤销、活动请求撤销回到密钥入口并提示；旧版 `sessionStorage` 密钥清理；密钥与不透明模拟会话标识不写入 URL/日志，演示密钥不出现在 `localStorage`/`sessionStorage`。
- 项目隔离：模拟门户两个项目密钥互不通用；界面仅展示当前项目数据。
- 首页入口与数量、问题/需求筛选、空状态、错误重试与“刷新状态”。
- 详情字段完整性、进度步骤、验收弹窗校验、验收通过后按服务端返回状态同步、冲突刷新、请求失败保留输入。
- 详情截图加载/失败重试/未授权退出（mock 合成图与 remote 拦截响应）、需求/问题描述标题区分。
- 问题页分栏与定位：桌面紧凑行仅展示编号/标题/状态并清晰高亮选中；左栏按编号或标题定位与状态筛选叠加，无结果空态/清除定位、URL 与返回链接保留；点击/直达详情同页复用标题、状态、进度、描述、处理结果、截图、处理/验收信息与验收操作；详情顶部明确当前状态、可见修复人与客户可用操作（仅现有刷新/验收操作）；详情切换不重复加载左栏、选中随 URL 更新、浏览器前进/后退保留历史；详情内筛选/定位不清空详情且返回保留；验收通过后右栏按服务端状态同步且左栏选中行、状态计数与筛选同步；直接详情、列表加载和详情请求的未授权均回密钥入口；需求详情保持单栏不显示左栏；390px 独立列表/详情视图无整页横溢。
- 需求表格与窄屏：需求页 Element Plus 表格六列完整展示、中文状态标签、上报人紧凑副行、标题长换行、标题链接键盘进入详情、空态/加载/错误/项目隔离保持，窄屏仅在表格区域横向滚动且页面无横向溢出。
- 管理后台侧边栏与状态页签：左侧 ElMenu 项目标识/四导航/退出，导航项支持 Tab 聚焦与 Enter/Space 激活；窄屏侧栏默认收起，可通过顶部按钮打开、关闭按钮/遮罩/Esc/导航后关闭且导航与表格可操作；问题页 Tabs 默认全部、按处理状态枚举筛选、完整列表精确数量、URL 同步、进入明细及返回保留筛选、筛选无结果空态、与验收状态互不混淆；需求页无 Tabs。
- 验收弹窗焦点陷阱、Esc 关闭与焦点恢复、背景滚动锁定、短视口滚动；密钥输入与验收姓名编辑时旧错误清除。
- remote 客户端：登录/恢复/注销会话请求体与路径、无 `Authorization` 头、`credentials: 'include'`、`cache: 'no-store'`、超时与网络错误、HTTP 400/401/403/404/409/415/422/429/5xx 映射、异常响应结构校验（单元使用注入模拟 `fetch`；真实 5173 同源代理匿名与会话失败路径已实测）。

### 未验证项

- 真实 OS 系统已通过 `http://localhost:5173/` 验证匿名根入口、通用项目代号到密钥两步流程、任意项目代号同源转发及错误密钥登录响应；隔离合法夹具已在真实 19.0.1.4.3 HTTP 隔离库与独立 Chrome 中验证 HTTP localhost Secure Cookie 登录、刷新、重开、退出与撤销。已在用户已登录 Chrome 标签只读复验：刷新后会话保持、新侧边栏显示「雅博电器 · yabo」与首页/问题/需求/流程说明/退出、问题页 Tabs 实时显示「全部 2 / 待处理 1 / 处理中 0 / 待验收 0 / 已关闭 1」且表格包含 #3 待处理与 #2 已关闭/验收通过、此前需求 #1 真实 OSS 截图正常加载与 #2 详情「验收通过，记录已关闭」；为避免干扰用户当前操作，未在真实标签上连续切换 Tabs，真实标签交互切换与明细返回保留筛选由 E2E 验证；未读取或导出密钥/Cookie、未退出或修改用户数据。
- 未验证真实会话过期与撤销的浏览器流程、真实并发验收与幂等；真实登录成功后的 Cookie 属性由服务端与代理配置保持（Secure/HttpOnly/SameSite=Lax 与精确 Origin 已按已验证设计保留）。
- 未验证服务端自动关单及验收人、验收时间落库与内部任务状态联动。
- 未做真实截图上传联调；真实已有 OSS 上报截图读取已通过用户已登录 Chrome 只读复验，mock 截图为合成图，remote 截图单元测试仅用拦截的合成响应验证。
- 验收不通过（退回重开）在门户暂无操作入口，仅展示服务端返回的“验收未通过”状态；是否需要门户入口待业务确认。
- 本次问题页分栏、定位与扩展构建仅在本地隔离工作区验证，未部署到 5173、未写入 Clipper 扩展 dist；真实 OS 系统隔离库已验证四态与客户验收自动关单流程（合成项目，仅程序读取受限凭据），但未对真实客户数据或生产 18923 写入；5173 仍为先前部署版本，Clipper 本地 dist 由 Home/Clipper Worker 按交接契约更新后再验收；真实扩展跨源 Odoo 会话/Origin/Cookie 兼容仍待服务端协调。

## gstack QA 自查（2026-12-21）

按 gstack `/qa` 业务流在隔离的本地 mock 预览与 Playwright 拦截的合成 remote 后端上完成自查；未连接真实 OS 系统、未操作真实数据。完整报告、基线/修复后截图与观察记录见 `.gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md`。

共确认并修复 5 项问题：需求详情误用“问题描述”标题；验收弹窗缺少焦点陷阱与焦点恢复；输入修正时旧错误提示不清除；短视口弹窗顶部被裁切；详情页缺少截图展示。除门户截图真实接口尚未由服务端实现（修复状态 best-effort）外，其余均通过回归测试与真实 Chrome 复验。

## 安全与边界

- 共用密钥不硬编码在真实生产构建产物中（mock 演示密钥仅存在于 mock 模式构建）；真实模式不把共用密钥或会话令牌写入 `localStorage`/`sessionStorage`/URL/日志，会话由服务端 HttpOnly Cookie 管理；mock 模式 `localStorage` 仅保存不透明模拟会话记录与模拟业务数据，不包含演示密钥，可随时“退出”注销当前项目会话。
- 前端不承担权限隔离职责：服务端必须按项目会话绑定项目身份，并仅返回对应项目数据；Cookie 鉴权接口需服务端配合 `SameSite`/CSRF/Origin 校验与 HTTPS。

## 会话持久登录（2026-12-21 补充）

- 依赖接口（详见 `docs/API_INTEGRATION.md`）：`POST /customer_bugtags/portal/v1/projects/{project_code}/session`（共用密钥换项目绑定会话并下发 HttpOnly Cookie）、`GET .../session`（恢复会话，区分 `session_required` / `session_expired` / `session_revoked` / `session_invalid`）、`DELETE .../session`（注销并清除 Cookie）；列表/详情/截图/验收接口统一改为 Cookie 会话鉴权。
- 真实模式安全回退：会话接口未实现或失败时停留在密钥入口或可重试错误，不进入门户、不持久化密钥；退出请求失败保留当前登录并提示重试，避免假性退出。
- 真实模式：5173 HTTP 同源代理已与 OS 系统 18923（19.0.1.4.3，可信来源 `http://localhost:5173`）打通并验证匿名/错误密钥请求；隔离合法夹具已用 Chrome 验证 localhost HTTP 下 Secure HttpOnly Cookie 的登录持久化与浏览器重开恢复。完整真实雅博登录与会话恢复仍待有效授权密钥或会话在 `http://localhost:5173/` 复验。远程客户端单元测试使用注入模拟 `fetch` 验证请求方法、路径、请求体、`credentials: 'include'`、无 `Authorization` 头及响应/错误解析。
- 根入口与 mock 会话已用全新持久 Chrome profile 验证：根页手填项目代号后再输入密钥，首次登录后关闭浏览器再打开并手填同一项目代号直接进入首页，退出后关闭再打开保持密钥入口，页面无密钥落盘到 `localStorage`/`sessionStorage`，控制台零错误。
- 门户未新增遥测、外部字体或第三方脚本；未操作生产数据、其他仓库、未部署、未推送、未发送外部消息。
