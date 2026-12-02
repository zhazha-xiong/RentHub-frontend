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

**结论**：后端代码已交付，但服务当前未启动。启动前无法做真实联调，前端的适配层只能按 schema 与文档编写。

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

```bash
# 前提：后端 80 端口已启动
cd web
MOCK=0 API_TARGET=http://101.201.209.214 npm run dev -- --port 5273
```

- `/api` 与 `/files` 都代理到真后端，绕开 CORS；
- 前端代码里的 `VITE_API_BASE` 仍是 `/api/v1`，不用改；
- 浏览器打开 `http://127.0.0.1:5273/`。
