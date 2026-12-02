# 后端缺口与前端降级台账

> 场景：前端已从「自建假后端契约」切到《04-前端联调文档》契约（`web/src/api/contract.ts` 适配层）。
> 后端当前版本**与 04 文档基本一致**（`app/core/errors.py` 的 25 个错误码与文档 1.5 节逐条对应），
> 但存在若干**文档未要求、前端体验需要**的字段缺口。按约定：**本轮前端降级处理，后端下一轮迭代补齐**。
>
> 每一条都写清「后端补什么 → 前端删哪一行」，补齐时不需要重新排查。

## 0. 当前环境事实（2026-12-02 实测）

| 项 | 结果 |
| --- | --- |
| `101.201.209.214:22` | ✅ 可连（主机在线） |
| `101.201.209.214:80/443` | ❌ `ECONNREFUSED` —— **没有进程监听**，不是鉴权问题 |
| `8000/8080/5432/6379` 等 | 超时（安全组未放行） |
| `/healthz` | fetch failed（同上） |

**结论**：后端代码已交付，但服务当前未启动。

补充证据（2026-12-02 复测）：按文档 2.2 的示例 `POST /auth/login`
（`{"account":"tenant01","password":"Passw0rd123","role":"tenant","remember":false}`）在
**提升到最高权限（danger-full-access）后仍然是 `ECONNREFUSED`**，而同机 `22` 端口可连。
因此排除沙箱/令牌/DNS/代理因素，判定为**目标主机 80 端口无监听**（或安全组对该来源 REJECT）。

启动前无法做真实联调，适配层只能按 schema 与 04 文档编写；等后端可用后按下节清单彻底接入。

## 1. 缺口清单（前端已在 contract.ts 降级）

| # | 缺口 | 文档/后端现状 | 前端降级方式 | 后端补齐后前端改动 |
| --- | --- | --- | --- | --- |
| **G1** | 列表无 `total` / `stats` | 文档 1.3 只规定 `items` + `next_cursor` | `total` 取不到就返回 `null`，页面显示「已加载 N 套」 | 删 `contract.adaptListingPage` 里的 `total: null` 兜底 |
| **G2** | 卡片缺 `cover_w/cover_h`、`published_at/published_label`、`orientation_name/decoration_name` | `ListingCard` 只有 id/title/cover/region_name/community/layout/area/floor_desc/rent/tags | 无比例 → `--ar` 退化 4:3；无上架文案 / 朝向装修名 → 卡片对应位置不渲染 | 删 `adaptListingCard` 里对应的 `?? ''` / `undefined` |
| **G3** | 详情缺 `payment_method` / `viewing_method` / `parking` | `ListingDetail` 无这三项 | 租约四项显示「未填写」（RTM 37 要求） | 删 `adaptListingDetail` 里三个 `?? null` |
| **G4** | 详情缺 `related`（相关推荐） | 无 | 页面「相关推荐」板块空，或前端自行按区域再拉一次列表 | 删「前端自行拼 related」的分支 |
| **G5** | `MerchantBrief` 缺 `verified` | 只有 id/name/listing_count | 一律按未认证渲染（不显示「资质已认证」） | 删 `verified: raw.merchant?.verified ?? false` |
| **G6** | `OrderDetail` 缺 `can_pay` | 只有 can_confirm/can_reject/can_complete/can_cancel | 推断：`status === 'pending' && 无 pay 流水` | 删 `adaptOrderDetail` 里的推断表达式 |
| **G7** | 通知缺 `created_label` | 只有 `created_at` | 回退显示绝对时间（更真实，可接受） | 页面改用 `created_label` |
| **G8** | 注册不返回令牌 | `POST /auth/register` → `{id, account, role, nickname}`，无 token | `authApi.register` 注册成功后再调一次 `login` 补令牌 | 删 `register` 里的二次登录分支 |
| **G9** | 房源列表/详情要求鉴权 | 文档 1.1：除 register/login/refresh/meta/healthz 外都要 Bearer | 未登录 → 401 → 跳登录页（行为自洽，但**游客看不到任何房源**） | 若后端放开匿名浏览，前端要改守卫与 401 处理 |
| **G10** | 无 CORS 中间件 | 全仓搜不到 `CORSMiddleware` | 本地用 Vite 代理（`API_TARGET`）绕开；生产靠 nginx 同源 | 后端加 CORS 后可去掉代理依赖 |

> G9 值得产品层面确认：一个租房平台如果列表页就要求登录，落地页=登录页，转化会很差。建议后端把
> `GET /listings`、`GET /listings/{id}`、`GET /meta/filters`、`GET /files/*`（公开房源图）放开匿名。

## 2. 已经按文档改好的（前端侧，无需后端配合）

| 项 | 旧（假后端） | 新（文档） |
| --- | --- | --- |
| 错误码 | `AUTH_INVALID_CREDENTIALS`、`AUTH_ACCOUNT_TAKEN`、`QUALIFICATION_REQUIRED`、`ORDER_STATE_INVALID`、`VALIDATION_FAILED` | `AUTH_INVALID_CREDENTIAL`、`AUTH_ACCOUNT_EXISTS`、`QUAL_NOT_APPROVED`、`ORDER_STATUS_INVALID`、`VALIDATION_ERROR` |
| `details` | `[{field,message}]` | `{fields:{字段:原因}}`（适配层两种都接受） |
| 收藏 | `POST /favorites` + `{listing_id,on}` | `POST /favorites/{id}` / `DELETE /favorites/{id}`，204、幂等 |
| 下单字段 | `guests/phone/note` | `occupant_count/contact_phone/remark` |
| 通知未读数 | `unread` | `unread_count` |
| 商家房源列表 | `GET /merchant/listings` | `GET /listings/mine`（文档 4.8） |
| 资质提交 | `PUT /merchant/qualification` + `files: string[]` | `POST /merchant/qualification` + `files: [{object_key,file_name,file_type}]` |
| 设置房源状态 | 返回 `{id,status}` | 文档 4.6 是 204 无正文 |
| 管理员下架/禁用 | 返回 `{id,status}` | 204 无正文 |

## 3. 中间态与待办

1. **假后端还没对齐文档**（下一步 P2）：`web/mock/server.mjs` 仍在用旧错误码与旧收藏接口，
   所以本地 `npm run dev`（默认走 mock）会看到旧契约。**联调请用 `MOCK=0 API_TARGET=...`**。
2. L1 契约测试 / L3 E2E 需要跟着 mock 改动同步（下一轮）。
3. 后端补齐 G1–G8 后，只需改 `web/src/api/contract.ts`，页面与测试都不用动。

## 4. 联调怎么跑

**目录**：`frontend-vue/web/`（仓库的 `web/`，有 `package.json` 的那层）。

```powershell
## 前提：后端 80 端口已启动（curl.exe -i http://101.201.209.214/healthz 返回 200）
cd C:\Users\86177\Desktop\实习实训\frontend-vue\web

# 首次或依赖损坏时
npm ci

# 启动：不启用假后端，/api 与 /files 代理到真后端（PowerShell 写法）
$env:MOCK       = '0'
$env:API_TARGET = 'http://101.201.209.214'
npm run dev -- --port 5273

# 验证：浏览器打开 http://127.0.0.1:5273/ 登录；Ctrl+C 停止后用下面命令清理环境变量
Remove-Item Env:MOCK, Env:API_TARGET
```

bash / WSL 等价单行：`MOCK=0 API_TARGET=http://101.201.209.214 npm run dev -- --port 5273`

- `/api` 与 `/files` 都代理到真后端，绕开 CORS；
- 前端代码里的 `VITE_API_BASE` 仍是 `/api/v1`，不用改；
- 浏览器打开 `http://127.0.0.1:5273/`。

## 5. 后端可用后的「彻底接入测试」清单

服务一上线，按顺序做（前面几步不改代码，只验证）：

1. **连通性与契约实测**：`node .probe/login-probe.mjs`
   → 用文档 2.2 示例登录，打印 TCP、状态码、`X-Trace-Id`、是否真有 CORS 头。
2. **逐个接口采样**：`node .probe/backend-probe.mjs`
   → 注册/登录/`meta/filters`/列表/详情/收藏/通知/错误体形态，原始 JSON 落到 `.probe/backend-samples/`。
3. **回填缺口判定**：拿实测响应逐条改 `docs/backend-gaps.md` 的 G1–G10 ——
   确认哪些是真缺口、哪些后端其实给了（文档没写），把 confirm 过的降级行从 `contract.ts` 删掉。
4. **联调走查**：`MOCK=0 API_TARGET=http://101.201.209.214 npm run dev -- --port 5273`
   按 04 文档第 10.2 节的建议顺序过一遍：登录 → 列表 → 详情 → 收藏 → 下单 → 支付 → 订单流转 → 资质 → 审核。
5. **mock 对齐文档**（P2，可并行）：把 `web/mock/server.mjs` 的错误码、收藏接口、订单字段、通知字段
   改成与文档一致，让本地开发与联调同一套契约。
6. **测试接入**（有两个硬障碍，需要后端配合）：
   - L1 契约测试：目前依赖 `POST /__mock__/reset` 重置种子、`/__mock__/tick` 推进时间、
     `/__mock__/listings/bulk` 造样本。真后端**没有这些钩子** →
     要么后端提供测试环境的种子重置接口，要么 L1 只跑 mock、真后端用第 1–2 步的脚本兜底。
   - L3 E2E：同样依赖上面三个钩子，且用例会创建订单/资质等**写操作**（污染真库）。
     建议：E2E 继续只在 mock 上跑；真后端联调走第 4 步的人工/脚本走查。
7. **CI**：现有 `web-ci.yml` 全部基于 mock，**不要**直接切真后端（会因无测试钩子而红）。
   若要加"真后端 smoke"，应单独一个 workflow、只跑第 1 步的只读探测，并配 `workflow_dispatch` 手动触发。

