# RentHub-frontend

RentHub: A Smart House Rental Platform with AI Agents

前端仓库。当前状态：**新前端（demo）+ 两套旧版留档**。

| 目录 | 内容 | 状态 |
| --- | --- | --- |
| [`web/`](web) | 新前端：Vue 3.5 + Vite 5 + Pinia 2 + Vue Router 4 + Ant Design Vue 4 + Axios 1.7 + TS，配套零依赖**假后端**与三层自动化测试 | ✅ 开发中（demo） |
| [`legacy/v1-spa/`](legacy/v1-spa) | 第一版 SPA 原型（Vue 3 + 原生 ESM、零构建），15 个业务页 | 🗄 只作美术/交互参照 |
| [`legacy/v2-static/`](legacy) | 最早的静态站（15 个 HTML + `scripts/build.mjs` 生成器），无框架 | 🗄 只作美术参照 |
| [`docs/`](docs) | 设计评审、索引方案、参考价与样本不足规则、契约补充说明 | 📄 文档 |

## 一键跑起来

**前置**：Node ≥ 18（CI 用 20），npm 9+。

```bash
git clone git@github.com:zhazha-xiong/RentHub-frontend.git
cd RentHub-frontend/web
npm ci                 # 严格按 package-lock 安装
npm run dev            # http://127.0.0.1:5173/ ，Vite 自动拉起假后端（:8787）
```

打开 `http://127.0.0.1:5173/` 就是首页。演示账号（密码都是 `renthub123`）：租客 `xiaofs`、商家 `xingchen`、管理员 `guanli`、资质待审商家 `haibin`。

其它跑法：

```bash
npm run mock           # 只起假后端 :8787（给 curl / 别的工具用）
npm run build          # 类型检查 + 生产构建 → web/dist
npm run preview        # 预览构建产物 :4173（E2E 走这条）

# 连真后端联调：在 frontend-vue/web/ 目录下执行（PowerShell）
#   cd frontend-vue/web
#   $env:MOCK='0'; $env:API_TARGET='http://101.201.209.214'; npm run dev -- --port 5273
#   浏览器打开 http://127.0.0.1:5273/ ；Ctrl+C 结束后用 Remove-Item Env:MOCK, Env:API_TARGET 清理
```

> 前端已按《04-前端联调文档》的契约实现，与真后端的字段/错误码差异由 `web/src/api/contract.ts` 统一归一；
> 后端尚未提供、前端暂时降级的字段记为 `docs/backend-gaps.md`（G1–G10），后端补齐后只需删对应一行。

> **本地只跑 `npm run dev`，测试全部交给 CI**。受限沙箱里 `vite build` / `vitest` / `playwright` 可能报 `spawn EPERM`（esbuild 起不了子进程），这不是代码问题。
>
> 旧版仍可单独运行（端口 8788），见 [`legacy/README.md`](legacy/README.md)。
>
> 端口、环境变量、常见问题（`EADDRINUSE`、浏览器未安装、未登录被跳登录等）见 [`web/README.md`](web/README.md)。

## 为什么有假后端

现在没有真实后端，所以 `web/mock/` 用 Node 内置 http 实现了一份**与技术文档第 5 章一致的契约**：
Bearer 鉴权、统一错误体、游标分页、订单五态状态机、房源锁定、支付幂等键、资质闸门、SSE 流式 AI、
上传校验……前端只依赖 `/api/v1`，将来接真 FastAPI 只需改 `VITE_API_BASE`。

额外提供测试钩子（`/__mock__/reset`、`/__mock__/state`、`/__mock__/tick`、`/__mock__/listings/bulk`），
让自动测试可以断言内部状态、推进时间、注入故障。

## 测试与 CI

**测试全部在 CI 里跑，本地只需要 `npm run dev`。**

| 层 | 内容 |
| --- | --- |
| L1 | 契约测试（29 例，Vitest，无浏览器） |
| L2 | `vue-tsc` 类型检查 + `vite build` |
| L3 | Playwright E2E：主流程 + 三角色越权 |

CI：[`.github/workflows/web-ci.yml`](.github/workflows/web-ci.yml)，改动 `web/**` 时触发；
npm 依赖走 `setup-node` 缓存，**浏览器不缓存 Chromium**（安装 21s 里 10.8s 是 apt 系统库、缓存不了，改用 runner 预装的 Google Chrome，只装 2MB 的 ffmpeg），L3 复用 L2 的构建产物，失败上传报告 artifact。

美术与页面结构沿用 `legacy/v2-static`（`web/src/styles/legacy.css` 与 v2 的 `style.css` 字节一致），
与需求跟踪矩阵（RTM）的差异和取舍见 [`docs/rtm-differences.md`](docs/rtm-differences.md)。

## 文档

- [`docs/design-review.md`](docs/design-review.md) —— 对《RentHub 技术文档》的设计评审（含待补项）
- [`docs/db-indexes.sql`](docs/db-indexes.sql) —— 索引与并发约束建议（技术文档只给了 DDL，没给索引）
- [`docs/price-reference.md`](docs/price-reference.md) —— 参考价口径降级、样本不足默认行为、Redis 存中位数
- [`docs/contract-supplements.md`](docs/contract-supplements.md) —— 假后端相对文档多出的接口/字段/错误码
- [`docs/ui-v2-alignment.md`](docs/ui-v2-alignment.md) —— 21 个页面与 v2 的对应关系、看房页 sticky 压缩、图片真源
- [`docs/rtm-differences.md`](docs/rtm-differences.md) —— 与《需求跟踪矩阵》的差异台账（已对齐 / 不采纳 / 待拍板）
- [`docs/local-dev-troubleshooting.md`](docs/local-dev-troubleshooting.md) —— 本地环境排错与教训（Windows 端口保留、`.bin` 缺失、spawn EPERM 等）
- [`web/README.md`](web/README.md) —— 新前端的启动方式、端口与环境变量、目录、页面清单与假后端行为

## 约定

- 提交信息：`feat:` / `fix:` / `docs:` / `style:` / `refactor:` / `test:` / `chore:`
- PR 按 [`.github/pull_request_template.md`](.github/pull_request_template.md) 填写
- 不要提交 `node_modules/`、`dist/`、`runtime/`、`.env`、密钥与大二进制文件（已由 `.gitignore` 覆盖）
