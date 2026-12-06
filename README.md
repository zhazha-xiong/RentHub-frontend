# RentHub Web（栖居前端）

RentHub（栖居）智能房屋租赁平台前端工程，基于 Vue 3 与 TypeScript 构建，覆盖租客找房签约、商家房源经营与平台治理三大角色工作台。

## 系统架构

生产环境通过单端口网关统一提供前端服务，前端静态产物由 Nginx 在 `80` 端口直出，同源转发业务请求与静态媒体，后端应用进程仅绑定回环地址，不直接向公网暴露端口或接口文档。

```text
Browser ──► :80 Nginx ──┬── /                ──► web/dist (SPA try_files -> /index.html)
                        ├── /media/*         ──► 公开房源图集直出
                        ├── /files/*         ──► 127.0.0.1:8000 (私有资质材料鉴权读取)
                        └── /api/v1/*        ──► 127.0.0.1:8000 (REST & SSE 业务接口)
```

## 功能模块

- **租客端**：多维条件检索（大连 13 个区域、地铁线路、租金区间、户型、整租/合租、朝向、配套设施）与综合排序、SSE 多轮对话找房（条件回显、追问选项、实时房源卡片推荐）、房源详情与多图画廊、收藏夹、预约下单、幂等支付与订单跟踪、站内通知。
- **商家端**：商家主体资质提交与审核记录查看、房源全字段编辑与图片上传、同区域租金分位参考价与对标样本抽屉、基于已填字段的 AI 文案候选生成、订单接单/拒单/履约完成。
- **管理员端**：商家资质审核（材料在线预览、通过与原因驳回）、违规房源强制下架、用户账号启用与禁用联动下架。

## 技术栈

- 核心框架：Vue 3.5（`<script setup>`）+ TypeScript 5.7 + Vite 5.4
- 状态与路由：Pinia 2.3 + Vue Router 4.5
- UI 与通信：Ant Design Vue 4.2（主题令牌与弹窗反馈）+ 原生定制样式体系（蓝为主 `#0958d9`、橙为价 `#d4380d`）+ Axios 1.7 + Fetch SSE
- 自动化测试：`vue-tsc` + Vitest 2 + Playwright

## 目录结构

```text
RentHub-frontend/
└── web/
    ├── src/
    │   ├── api/            # Axios 实例（令牌自动刷新、统一错误翻译）、SSE 客户端、契约适配层
    │   ├── components/     # 房源卡片、鉴权图片、SVG 设施图标集
    │   ├── layouts/        # 顶栏导航、角色切换与页脚骨架
    │   ├── router/         # 路由表与登录态 / 角色权限守卫
    │   ├── stores/         # 会话状态（auth）与筛选项字典（meta）
    │   ├── styles/         # 全局设计令牌、卡片瀑布流与表单样式
    │   ├── utils/          # 分/元金额换算、日期格式化、设施码映射、轻量 Markdown 渲染
    │   └── views/          # 租客端、商家端（merchant/）、管理员端（admin/）视图
    ├── mock/               # 零外部依赖的内存级 Mock 服务端与种子数据
    ├── tests/              # Vitest 接口契约与适配层测试
    ├── e2e/                # Playwright 端到端渲染与权限守卫测试
    └── vite.config.ts      # 构建分包与开发代理配置
```

## 本地开发

前置环境要求 Node.js >= 18（推荐 20 LTS）与 npm >= 9，所有命令在 `web/` 目录下执行：

```bash
cd web
npm ci
```

### 内置 Mock 模式

默认执行 `npm run dev` 时，Vite 插件自动在本地拉起内存 Mock 服务（默认 `:8787`），无需启动后端即可运行完整页面链路：

```bash
npm run dev
```

内置 Mock 模式演示账号为租客 `xiaofs`、商家 `xingchen`、待审商家 `haibin`、管理员 `guanli`（密码统一为 `renthub123`）。

### 连接真实后端

设置 `MOCK=0` 与 `API_TARGET` 将前端请求反向代理至本地或内网后端实例（登录页底部演示账号快捷入口会自动切换为后端种子账号）：

```bash
# Linux / macOS / Git Bash
MOCK=0 API_TARGET=http://127.0.0.1:8000 npm run dev
```

```powershell
# Windows PowerShell
$env:MOCK = '0'
$env:API_TARGET = 'http://127.0.0.1:8000'
npm run dev
```

## 构建与质量门禁

```bash
npm run typecheck    # TypeScript 严格类型检查
npm test             # Vitest 契约测试
npm run test:e2e     # Playwright 端到端测试
npm run build        # 类型检查并生成生产静态包 web/dist
```

## 生产部署

1. 在 `web/` 目录执行 `MOCK=0 npm run build`，将生成的 `web/dist/` 同步至服务器静态目录（如 `/srv/renthub-web/dist`）。
2. 配置 Nginx 监听 `80` 端口作为唯一对外入口：`/` 使用 `try_files $uri $uri/ /index.html` 承载前端历史路由，仅将前端所需的 `/api/v1/`、`/files/` 转发至本机 `127.0.0.1:8000`（`/api/v1/ai/chat` 关闭 `proxy_buffering`），`/media/` 直出静态图片，不再对外暴露后端 `/docs`、`/openapi.json` 等裸接口入口。

## 工程规范

- 金额字段在传输层统一使用人民币「分」（整数），前端仅在渲染与输入框绑定边界换算为「元」。
- 提交信息遵循 `<type>(<scope>): <说明>`（`feat` / `fix` / `docs` / `style` / `refactor` / `test` / `chore`）。
- 严禁提交 `.env`、真实服务器地址、密钥凭据、`dist/` 与 `node_modules/`。
