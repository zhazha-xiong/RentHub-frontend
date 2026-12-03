# RentHub-frontend

RentHub：基于 AI 智能体的房屋租赁平台 —— 前端仓库。当前状态：**新前端（demo）+ 两套旧版留档**。

| 目录 | 内容 | 状态 |
| --- | --- | --- |
| [`web/`](web) | 新前端：Vue 3.5 + Vite 5 + Pinia 2 + Vue Router 4 + Ant Design Vue 4 + Axios 1.7 + TS，配套零依赖**假后端**与三层自动化测试 | ✅ 开发中（demo） |
| [`legacy/v1-spa/`](legacy/v1-spa) | 第一版 SPA 原型（Vue 3 + 原生 ESM、零构建），15 个业务页 | 🗄 只作美术/交互参照 |
| [`legacy/v2-static/`](legacy) | 最早的静态站（15 个 HTML + `scripts/build.mjs` 生成器），无框架 | 🗄 只作美术参照 |
| [`docs/`](docs) | 设计评审、索引方案、契约补充、RTM 差异、后端缺口、排错记录 | 📄 文档 |

## 0. 三条基线

| 维度 | 基线 |
| --- | --- |
| 美术与页面结构 | **沿用 `legacy/v2-static`**：`web/src/styles/legacy.css` 与 v2 的 `style.css` 字节一致；页面 class 全是 v2 的 `.topbar/.filters/.masonry/.info/.table/.form` |
| 组件与主题 | Ant Design Vue 4 **只用于**全局主题注入（`a-config-provider`）与 3 个确认弹窗（`a-modal`）；列表、表单、卡片都是 v2 的原生结构 |
| 接口契约 | 以 **《04-前端联调文档》** 为准（真后端按它实现）。与真后端的差异全部收敛在 `web/src/api/contract.ts` 适配层，缺口清单见 [`docs/backend-gaps.md`](docs/backend-gaps.md) |

## 1. 快速开始

**前置**：Node ≥ 18（CI 用 20），npm 9+。

首次克隆后，**进入 `web/` 目录**（有 `package.json` 的那层）执行：

```bat
C:\Users\86177\Desktop\实习实训\frontend-vue\web> npm ci
C:\Users\86177\Desktop\实习实训\frontend-vue\web> npm run dev
```

终端出现 `Local: http://127.0.0.1:5173/` 即成功；浏览器打开 **http://127.0.0.1:5173/** 。

演示账号（密码都是 `renthub123`）：

| 角色 | 账号 | 登录后落地页 |
| --- | --- | --- |
| 租客 | `xiaofs` | `/` |
| 商家 | `xingchen` | `/merchant/listings` |
| 管理员 | `guanli` | `/admin/qualifications` |
| 商家（资质待审） | `haibin` | 演示资质闸门用 |

> `npm run dev` 会由 `vite.config.ts` 的插件**自动拉起假后端**（:8787），不需要另开进程。
> 本机若报 `listen EACCES ... :5173`，是 Windows 的 WinNAT 保留了该端口段，改用 `npm run dev -- --port 5273`。

## 2. 连真后端（前端只负责呈现，不负责启动后端）

> 后端由后端同学部署与启动，**本机不启动、也不安装** Python/PostgreSQL/Redis。
> 前端这一侧只做两件事：把请求代理过去，然后验收各页面的呈现。

### 2.1 确认后端已经可用

后端入口（**2026-12-02 已验证可联通**）：

| 地址 | 用途 |
| --- | --- |
| `http://101.201.209.214` | 服务根 |
| `http://101.201.209.214/healthz` | 连通性自检，返回 `{"status":"ok"}` |
| `http://101.201.209.214/docs` | Swagger 交互式文档（可直接试接口） |
| `http://101.201.209.214/openapi.json` | 可导入 Postman / Apifox 的权威契约 |

在 `web/` 目录的 cmd 窗口里自检：

```bat
C:\Users\86177\Desktop\实习实训\frontend-vue\web> curl.exe -i http://101.201.209.214/healthz
```

- `200` + `{"status":"ok"}` → 后端正常，继续 2.2；
- `ECONNREFUSED` / `fetch failed` → **后端没起**。这不是前端问题，找后端同学确认服务与端口，
  也可参照 [`docs/backend-gaps.md`](docs/backend-gaps.md) 第 0 节。

> 实测账号：文档 2.2 的示例 `tenant01 / Passw0rd123` 在服务上是真实可用的（登录返回双令牌）。
> 接口契约以 `/openapi.json` 为准（当前 40 个 path / 47 个操作），与 04 文档的差异见
> [`docs/backend-gaps.md`](docs/backend-gaps.md)。

### 2.2 前端连上去

```bat
C:\Users\86177\Desktop\实习实训\frontend-vue\web> set "MOCK=0"
C:\Users\86177\Desktop\实习实训\frontend-vue\web> set "API_TARGET=http://101.201.209.214"

:: 后端若没走 nginx、直接起在 8000，则改成：
::   set "API_TARGET=http://101.201.209.214:8000"

C:\Users\86177\Desktop\实习实训\frontend-vue\web> npm run dev -- --port 5273
```

浏览器打开 **http://127.0.0.1:5273/** ，用后端提供的账号登录。
终端出现 `Local: http://127.0.0.1:5273/`、且**没有**再启动假后端，即为连上。

收尾（Ctrl+C 停掉后）：

```bat
C:\Users\86177\Desktop\实习实训\frontend-vue\web> set "MOCK="
C:\Users\86177\Desktop\实习实训\frontend-vue\web> set "API_TARGET="
```

### 2.3 连上之后，按这个清单验收前端呈现

| # | 页面 | 看什么 |
| --- | --- | --- |
| 1 | `/` 找房列表 | 瀑布流卡片有图有价；筛选（位置/租金/房型/类型/更多）点了有结果；排序可用；底部继续加载 |
| 2 | `/listings/:id` 详情 | 图集可切换（计数 1/N）；描述与租约四项；位置三行；卧室/公共设施两栏；相关推荐 3 套；右侧 sticky 信息栏不滚屏即可读完 |
| 3 | 收藏 | 点收藏后列表出现；取消后消失；计数同步 |
| 4 | `/booking/:id` 下单 | 房源摘要、租期、入住日期、人数、联系方式、备注；金额四行加总 = 总额 |
| 5 | `/orders`、`/orders/:id` | 订单头（号/时间/状态三色）、内容、金额、按状态出现的操作按钮；状态流水与支付流水 |
| 6 | `/notifications` | 未读角标、类型标签、点击已读并跳转 |
| 7 | `/me` 个人信息 | 账号只读、昵称可改（后端 `PATCH /users/me`）、资料完整度、改密 |
| 8 | 商家端 | 房源表格（状态三色、上下架）、编辑页（设施复选、图片、AI 参考价抽屉）、订单接单/拒单、资质提交与审核记录 |
| 9 | 管理员端 | 资质审核（左表右详情、驳回原因 ≥10 字）、房源强制下架、用户禁用/启用 |
| 10 | 越权 | 租客打开商家端被守卫送回首页；未登录打开受保护页跳登录 |

呈现异常时先分两类：

- **字段缺失/降级** → 大概率是后端缺口 G1–G10，核对 [`docs/backend-gaps.md`](docs/backend-gaps.md) 第 1 节，
  不要改页面；
- **接口报错** → 看 `X-Trace-Id`（响应头与错误体都有），连同请求路径一并报给后端同学。

### 2.4 说明

- `MOCK=0` 不启动假后端；`API_TARGET` 把 `/api` 与 `/files` 代理到真后端；
- **必须走代理**：真后端没有 CORS 中间件，浏览器直连会被跨域拦截（见 [`docs/backend-gaps.md`](docs/backend-gaps.md) G10）；
- 前端代码里的地址仍是 `/api/v1`，不用改；`VITE_API_BASE` 只在前后端不同域名且不用代理时才设置；
- 环境变量只作用于**当前窗口**，不会写进仓库文件。

其它终端的等价写法（只替换 2.2 的启动命令）：

```powershell
# PowerShell（npm 若被执行策略拦，写 npm.cmd）
$env:MOCK='0'; $env:API_TARGET='http://101.201.209.214'; npm run dev -- --port 5273
```

```bash
# bash / Git Bash / WSL
MOCK=0 API_TARGET=http://101.201.209.214 npm run dev -- --port 5273
```

## 3. 端口与环境变量

| 端口 | 用途 | 可改 |
| --- | --- | --- |
| `5173` | Vite dev server（本机若被 WinNAT 保留，用 `--port 5273`） | `--port` |
| `8787` | 假后端（`/api`、`/mock-files` 代理到这里） | `MOCK_PORT` |
| `4173` | `vite preview`（E2E 固定用它） | `--port` |

| 环境变量 | 作用 |
| --- | --- |
| `API_TARGET` | `/api` 与 `/files` 的代理目标，默认假后端 `http://127.0.0.1:8787`；联调时指向真后端 |
| `MOCK` | 设为 `0` 时不启动假后端 |
| `VITE_API_BASE` | 前端请求前缀，默认 `/api/v1`；只在前后端不同源且不用代理时设置 |
| `MOCK_PORT` | 假后端端口，默认 `8787` |
| `MOCK_ACCESS_TTL` | 假后端 access token 有效期（秒），默认 900，便于测 401 刷新 |
| `MOCK_SSE_DELAY` | 假后端 SSE 每个事件的延迟，便于观察流式输出 |
| `MOCK_NOW` | 假后端的「当前时间」，默认 `2026-11-05T09:00:00+08:00` |

## 4. 命令（都在 `web/` 下执行）

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 开发服务器（含假后端、`/api` 与 `/mock-files` 代理） |
| `npm run mock` | 只起假后端 `:8787`（给 curl / 脚本用） |
| `npm run build` | `vue-tsc --noEmit` + `vite build` → `web/dist` |
| `npm run preview` | 预览构建产物 `:4173`（E2E 走这条） |
| `npm run typecheck` | 只做类型检查 |
| `npm test` | L1 契约测试（Vitest，不需要浏览器） |
| `npm run test:e2e` | L3 端到端（Playwright，首次需 `npx playwright install chromium`） |

## 5. 目录

```
frontend-vue/
├─ web/                            ★ 新前端
│  ├─ src/
│  │  ├─ main.ts / App.vue         入口、antd 主题注入
│  │  ├─ theme.ts                  设计令牌 → antd token（仅供弹窗与少量控件）
│  │  ├─ styles/
│  │  │  ├─ legacy.css             与 v2 style.css 字节一致（**不要改**）
│  │  │  └─ global.css             本项目补充：.info-sticky 紧凑化、状态三色、lightbox、骨架
│  │  ├─ api/                      http.ts（Bearer/401 刷新/错误规范化）、contract.ts（真后端适配层）、
│  │  │                            sse.ts、token.ts、index.ts、types.ts
│  │  ├─ stores/                   auth（会话/计数）、meta（筛选字典）
│  │  ├─ router/                   16 条路由 + requiresAuth/roles 守卫
│  │  ├─ layouts/AppLayout.vue     v2 的 .topbar/.sheet/.page/.foot
│  │  ├─ components/               ListingCard（v2 的 .card）、IconDefs（16 个设施图标）
│  │  ├─ utils/                    format（金额/时间/状态三色）、facilities、photos
│  │  └─ views/                    16 个视图
│  ├─ mock/
│  │  ├─ server.mjs                假后端（Node 内置 http，43+ 路由）
│  │  └─ data/seed.mjs             种子数据（12 套房源）
│  │     photos.mjs                9 张实拍图的宽高与图集（单一真源：legacy/v2-static/assets）
│  ├─ tests/contract.spec.ts       L1 契约测试
│  ├─ e2e/flows.spec.ts            L3 端到端
│  └─ vite.config.ts / vitest.config.ts / playwright.config.ts / tsconfig.json
├─ legacy/                         v1-spa、v2-static（只作美术参照）
├─ docs/                           见第 12 节
└─ .github/workflows/web-ci.yml    CI
```

## 6. 页面与接口

| 路由 | 页面 | 主要接口 |
| --- | --- | --- |
| `/` | 找房列表（一句话搜索、五组筛选、排序、游标分页） | `GET /listings`、`GET /meta/filters` |
| `/listings/:id` | 详情（图集、描述与租约、位置、设施、相关推荐、收藏、下单） | `GET /listings/{id}`、`GET/POST /favorites` |
| `/ai` | AI 找房（SSE 流式、条件回显、候选栏） | `POST /ai/chat` |
| `/login`、`/register` | 登录 / 注册（v2 的 `.auth` 独立布局） | `/auth/*` |
| `/booking/:id` | 确认订单（租期、入住日期、入住人数、联系方式、备注、金额明细） | `POST /orders` |
| `/orders`、`/orders/:id` | 我的订单、订单详情（状态流水、支付、取消） | `/orders*`、`/orders/{id}/pay` |
| `/favorites` | 我的收藏（排序、取消收藏） | `GET /favorites`、`POST/DELETE /favorites/{id}` |
| `/notifications` | 通知中心（类型标签、未读、全部已读、相对时间） | `/notifications*` |
| `/me` | 个人信息与改密 | `GET /auth/me`、`PATCH /users/me`、`PUT /auth/password` |
| `/merchant/listings` | 商家房源管理（搜索/状态筛选、上下架） | `GET /listings/mine`、`PATCH /listings/{id}/status` |
| `/merchant/listings/new`、`/:id/edit` | 新建/编辑房源（设施复选、图片上传、**AI 参考价与文案候选**） | `POST/PUT /listings`、`POST /files`、`POST /ai/price-reference`、`POST /ai/copy` |
| `/merchant/orders` | 商家订单（接单/拒单/完成） | `POST /orders/{id}/{confirm,reject,complete}` |
| `/merchant/qualification` | 资质提交与审核记录 | `GET/POST /merchant/qualification` |
| `/admin/qualifications` | 资质审核（驳回原因 ≥10 字） | `/admin/qualifications*` |
| `/admin/listings` | 房源处置（强制下架） | `GET /admin/listings`、`POST /admin/listings/{id}/offline` |
| `/admin/users` | 用户管理（禁用同步下架） | `/admin/users*` |

## 7. 假后端：怎么「像真的」

`web/mock/` 用 Node 内置 http 实现了一份与契约文档一致的接口：

| 行为 | 实现 |
| --- | --- |
| 鉴权 | `Bearer` access token（15 分钟，`MOCK_ACCESS_TTL` 可调）+ refresh 一次性轮换 |
| 登录锁定 | 连续 5 次密码错误锁 15 分钟（`423 AUTH_LOCKED`），reset 可解 |
| 错误体 | 固定 `{code, message, details, trace_id}` |
| 分页 | 游标 base64，`limit` 默认 20 / 上限 50 |
| 房源锁定 | 下单置 `locked`，重复下单与并发下单返回 `409 LISTING_LOCKED` |
| 状态机 | `pending→confirmed→completed`、`pending→rejected`、`pending|confirmed→cancelled`，其它 `409 ORDER_STATE_INVALID` |
| 支付幂等 | 缺 `Idempotency-Key` → 400；同 key 重放返回同一 `trade_no`；同 key 不同订单 → 409 |
| 资质闸门 | 资质非 `approved` 时发布/上架返回 403 |
| SSE | `delta → conditions → options/cards → done`，`MOCK_SSE_DELAY` 可加延迟 |
| 参考价 | 四级口径降级 + 样本不足返回 `range: null`，按口径缓存 |
| 图片 | `/mock-files/assets/*.jpg` 直接回放 `legacy/v2-static/assets` 的**真实照片**；上传按 key 稳定映射到实拍图；资质证件走 SVG 占位 |
| 真实比例与文案 | 列表返回 `cover_w/cover_h`、`published_label`、`stats`、`related` |
| 相对时间 | 通知返回 `created_label`（假后端时钟固定，前端按浏览器时钟会算错） |
| 一句话搜索 | 原文匹配 → 解析条件并分层放宽 → 仍不中返回随机推荐，带 `relaxed_note`，不返回空列表 |

测试钩子（真后端不实现）：`/__mock__/reset`、`/__mock__/state`、`/__mock__/tick?days=N`、`/__mock__/listings/bulk`，以及 `X-Mock-Fail` / `X-Mock-Delay` 故障注入。

## 8. 美术基线

- 改样式前先看 `web/src/styles/legacy.css`：它与 `legacy/v2-static/public/style.css` **字节一致**，是 v2 美术的对照基准，**不要修改**。
- 新版需要、v2 没有的样式统一写进 `web/src/styles/global.css`。
- 校验脚本：`node .probe/style-audit.mjs`（工作区外），列出「页面用了但没有 v2 样式的 class」。
- 与需求跟踪矩阵（RTM）的差异与取舍：[`docs/rtm-differences.md`](docs/rtm-differences.md)。

## 9. 自动化测试与 CI

**约定：本地只跑 `npm run dev` 看页面，所有测试交给 GitHub Actions。**

改动 `web/**` 推到 `main` / `feat/**` / `fix/**`，或开 PR 时触发 [`.github/workflows/web-ci.yml`](.github/workflows/web-ci.yml)。

| 层 | 内容 | 命令 |
| --- | --- | --- |
| L1 契约 | 29 例：错误体、鉴权与锁定、refresh 轮换、列表筛选/游标、详情字段、收藏、下单金额与锁定、状态机、越权、支付幂等、资质闸门、审核校验、禁用联动、通知已读、SSE 序列、参考价降级、tick 自动关单 | `npm test` |
| L2 类型/构建 | `vue-tsc` 严格模式 + `vite build` | `npm run typecheck` / `npm run build` |
| L3 E2E | **只验证渲染与权限守卫，不模拟点击**：业务状态用 API 直接制造，页面注入令牌后断言内容；公开页也先登录 | `npm run test:e2e` |

> **测试只跑假后端，不要切真后端**：L1/L3 依赖 `/__mock__/reset`、`tick`、`bulk` 三个钩子（真后端没有），
> 且 E2E 有写操作会污染真库。真后端联调走 [`docs/backend-gaps.md`](docs/backend-gaps.md) 第 5 节的走查清单。

CI 的时间都花在哪（实测）：npm 依赖走 `setup-node` 缓存（约 5s 安装）；**不缓存 Chromium**（安装 21s 里 10.8s 是 apt 系统库，缓存不了；改用 runner 预装的 Google Chrome，只装 2MB 的 ffmpeg）；L3 复用 L2 的 `web/dist`；同一 ref 的新提交取消上一次运行。失败时上传 `playwright-report` 与 `test-results`。

## 10. 常见问题

| 现象 | 处理 |
| --- | --- |
| `EADDRINUSE :8787` | 已有假后端在跑：`set "MOCK_PORT=8788"` 后再 `npm run dev`，或先关掉旧进程 |
| `listen EACCES ... :5173` | Windows 的 WinNAT（Hyper-V/WSL2/Docker）保留了 5173 所在段（常见 `5141–5240`）。换 `--port 5273`；或管理员 `net stop winnat && net start winnat`。查保留段：`netsh interface ipv4 show excludedportrange protocol=tcp`。详见 [`docs/local-dev-troubleshooting.md`](docs/local-dev-troubleshooting.md) |
| `'vite' 不是内部或外部命令` | `node_modules/.bin` 缺失（依赖不是 npm 正常装的），执行 `npm ci` 重装 |
| `无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本` | PowerShell 执行策略拦了 npm 的 `.ps1` 入口。改用 **cmd**（见第 1、2 节），或 PowerShell 里写 `npm.cmd run dev ...`；根治：`Unblock-File C:\nvm4w\nodejs\npm.ps1` 或 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `spawn EPERM`（构建/测试起不来） | 受限沙箱里 esbuild 无法 spawn 子进程，改用 CI 或完整权限环境；**不是代码问题** |
| `Executable doesn't exist .../ms-playwright` | 本地没装浏览器：`npx playwright install chromium`。不要把 `PLAYWRIGHT_BROWSERS_PATH` 设成 `~/...`（Actions 不展开 `~`） |
| 联调时 `fetch failed` / `ECONNREFUSED` | 后端服务没起（`ECONNREFUSED` 是 TCP 层拒绝，不是 401）。服务器上 `ss -lntp \| grep ':80'`、`curl -i http://127.0.0.1/healthz`；详见 [`docs/backend-gaps.md`](docs/backend-gaps.md) 第 0 节 |
| 浏览器控制台报 CORS | 别写绝对地址，用 `API_TARGET` 走 Vite 代理（真后端无 CORS 中间件） |
| 未登录打开首页却跳到 `/login` | 真后端契约下 `GET /listings` 也要求鉴权（文档 1.1），属符合契约的行为；要游客可浏览需后端放开匿名（G9） |
| 房源图片 404 | 假后端从 `legacy/v2-static/assets` 读真实照片，删了 `legacy/` 就没图；真后端图片走 `/files/{key}`，已由代理转发 |

## 11. 已知取舍（demo 范围）

1. 假后端数据在内存里，重启即恢复种子；没有持久化。
2. 未实现真实图片上传/OSS、真实支付、真实大模型；AI 用规则式条件抽取 + 检索。
3. 详情页图库的 8 张图来自不同房源（只有 9 张实拍图，不新增房源），肉眼能看出不是同一套。
4. 未实现：图片拖拽排序、AI 生成对比表、商家店铺简介编辑。
5. 本地受限沙箱里 `vite build` / `vitest` / `playwright` 可能起不来（`spawn EPERM`），以 CI 为准。

## 12. 文档

- [`docs/backend-gaps.md`](docs/backend-gaps.md) —— **后端缺口 G1–G10 + 联调步骤 + 后端可用后的接入测试清单**
- [`docs/rtm-differences.md`](docs/rtm-differences.md) —— 与《需求跟踪矩阵》的差异台账（已对齐 / 不采纳 / 待拍板）
- [`docs/ui-v2-alignment.md`](docs/ui-v2-alignment.md) —— 21 个页面与 v2 的对应关系、看房页 sticky 压缩、图片真源
- [`docs/local-dev-troubleshooting.md`](docs/local-dev-troubleshooting.md) —— 本地环境排错与教训（WinNAT 端口保留、`.bin` 缺失、spawn EPERM、401 跳登录）
- [`docs/design-review.md`](docs/design-review.md) —— 对《RentHub 技术文档》的设计评审（含待补项）
- [`docs/db-indexes.sql`](docs/db-indexes.sql) —— 索引与并发约束建议
- [`docs/price-reference.md`](docs/price-reference.md) —— 参考价口径降级、样本不足默认行为
- [`docs/contract-supplements.md`](docs/contract-supplements.md) —— 假后端相对文档多出的接口/字段/错误码

## 13. 约定

- 提交信息：`feat:` / `fix:` / `docs:` / `style:` / `refactor:` / `test:` / `chore:`
- PR 按 [`.github/pull_request_template.md`](.github/pull_request_template.md) 填写
- 不要提交 `node_modules/`、`dist/`、`runtime/`、`.env`、密钥与大二进制文件（已由 `.gitignore` 覆盖）
