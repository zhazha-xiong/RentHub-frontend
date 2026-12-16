# 后端缺口与前端降级台账

> 场景：前端已从「自建假后端契约」切到《04-前端联调文档》契约（`web/src/api/contract.ts` 适配层）。
> 后端当前版本**与 04 文档基本一致**（`app/core/errors.py` 的 25 个错误码与文档 1.5 节逐条对应），
> 但存在若干**文档未要求、前端体验需要**的字段缺口。按约定：**本轮前端降级处理，后端下一轮迭代补齐**。
>
> 每一条都写清「后端补什么 → 前端删哪一行」，补齐时不需要重新排查。

## 0. 当前环境事实（2026-12-02 最终实测：**服务已可用**）

| 项 | 结果 |
| --- | --- |
| `http://101.201.209.214/healthz` | ✅ `200 {"status":"ok"}` |
| `http://101.201.209.214/docs` | ✅ Swagger 交互式文档 |
| `http://101.201.209.214/openapi.json` | ✅ 65KB，**40 个 path / 47 个操作**（下文"openapi 确认"均以此为准） |
| CORS 响应头 | ✅ 已接入 `CORSMiddleware`（`CORS_ORIGINS` 白名单默认放行 `localhost:5173` / `127.0.0.1:5173`；使用 `5273` 等其他端口仍需走 Vite 代理） |
| `POST /auth/login`（文档 2.2 示例 `tenant01/Passw0rd123`） | ✅ 200，返回双令牌；`GET /auth/me` → `{id:11, account:"tenant01", nickname:"租客1"}` |
| 匿名 `GET /listings` | ✅ 200（文档 4.1「匿名可调」成立，游客可浏览） |

> 早期（同日更早）曾出现 `80` 端口 `ECONNREFUSED`，随后后端启动；上面的结论以最终实测为准。
> 复现方式：`node .probe/login-probe.mjs`、`.probe/verify-contract.mjs`、`.probe/analyze-openapi.mjs`。

### 实测确认的关键行为

| 断言 | 实测结果 |
| --- | --- |
| 设施读取形态 | `facilities: {"bed":["床","衣柜","空调"],"public":["宽带","洗衣机","冰箱"]}` → **中文名**（前端已做 name→code 反查） |
| 服务费 | `price = {rent:135000, deposit:135000, service_fee:6750}` → 6750 = 135000×5%，**单月、不乘月数** |
| `merchant.verified` | ✅ **存在**（`{"id":13,"name":"商家1","listing_count":8,"verified":true}`），此前判定缺失是误判 |
| 详情缺哪些字段 | `payment_method/viewing_method/parking/related/region_code/favorited` 全部 ❌；`cover_w/published_at/orientation_name` 全部 ❌ |
| `metro` | 只有 `{line, walk_minutes}`，**没有 walk_meters** |
| `GET /orders` | 支持 `status` 参数（`?status=pending` 生效）；返回只有 `items`/`next_cursor`，**无 counts** |
| `OrderDetail` | **无 `can_pay`** |
| `NotificationPage` | 有 `unread_count` ✅ |
| 收藏 | `POST /favorites/{id}` 204、重复 POST 仍 204（幂等）、`DELETE` 204；`GET /favorites` 无分页参数 |
| `GET /admin/users` | ❌ 不存在（只有 `/{user_id}/disable|enable`） |
| `GET /merchant/summary` | ❌ 不存在 |

### 2026-12-02 后端补丁（`6642e5b`）后的缺口状态

后端这轮把一半缺口补上了，前端 `contract.ts` 是 feature-detection（`raw.x ?? 兜底`），
**补上的字段会自动生效，页面不用改**。当前状态：

| 缺口 | 状态 | 说明 |
| --- | --- | --- |
| G1 列表 `total` / `stats` | ✅ 已补 | `ListingPage.total`、`ListingPageStats{total,today_new}` |
| G2 卡片 `orientation_name/decoration_name/published_at/published_label` | ✅ 已补 | 卡片 meta 与“N 天前上架”自动恢复 |
| G3 详情 `payment_method/viewing_method/parking` | ✅ 已补 | 租约四项显示真值 |
| G4 详情 `related` | ❌ **仍缺** | 相关推荐板块仍为空 |
| G5 `verified` | ✅ 一直有 | 此前误判已撤销 |
| G6 `can_pay` | ✅ 已补 | `order_service` 已返回 |
| G7 通知 `created_label` | ❌ 仍缺 | 回退 `created_at` |
| G8 注册返回令牌 | ❌ 仍缺 | 前端注册后自动补一次 login |
| G9 匿名浏览 | ✅ 不是缺口 | 文档 4.1/4.2 明确匿名可调 |
| G10 CORS | ❌ 仍无 | 走 Vite / nginx 代理 |
| G11 `GET /admin/users` | ✅ 已补 | `AdminUserPage` |
| G12 `GET /favorites` 分页 | ✅ 已补 | `limit` / `cursor` |
| （新）`cover_w` / `cover_h` | ❌ 仍缺 | 瀑布流卡片比例退回 4:3 |
| （新）详情 `region_code` / `favorited` | ❌ 仍缺 | 相关推荐按区域拉取、收藏态 |
| （新）`GET /merchant/summary` | ❌ 仍不存在 | 商家资质页“在架房源”为 0 |

> 部署形态已变为**单端口 nginx SPA**（2026-12-02）：`/` 托管前端 dist，`/api/v1`、`/files`、`/media`
> 转发后端；**`/healthz`、`/docs`、`/openapi.json` 已关闭对外暴露（404）**。
> 探活请改用 `GET /api/v1/meta/filters` 或 `GET /api/v1/listings?limit=1`。

## 1. 缺口清单（前端已在 contract.ts 降级）

| # | 缺口 | 文档/后端现状 | 前端降级方式 | 后端补齐后前端改动 |
| --- | --- | --- | --- | --- |
| **G1** | 列表无 `total` / `stats` | 文档 1.3 只规定 `items` + `next_cursor` | `total` 取不到就返回 `null`，页面显示「已加载 N 套」 | 删 `contract.adaptListingPage` 里的 `total: null` 兜底 |
| **G2** | 卡片缺 `cover_w/cover_h`、`published_at/published_label`、`orientation_name/decoration_name` | `ListingCard` 只有 id/title/cover/region_name/community/layout/area/floor_desc/rent/tags | 无比例 → `--ar` 退化 4:3；无上架文案 / 朝向装修名 → 卡片对应位置不渲染 | 删 `adaptListingCard` 里对应的 `?? ''` / `undefined` |
| **G3** | ~~详情缺 `payment_method` / `viewing_method` / `parking`~~ → **已在 `fix/integration-alignment` 补齐** | 后端 `ListingDetail` 已返回这三项 | 保留 `?? null` 兜底（兼容未填写的房源） | — |
| **G4** | 详情缺 `related`（相关推荐） | 无 | 页面「相关推荐」板块空，或前端自行按区域再拉一次列表 | 删「前端自行拼 related」的分支 |
| **G5** | ~~`MerchantBrief` 缺 `verified`~~ → **不是缺口** | openapi 与实测均确认有 `verified`（`{id,name,listing_count,verified}`） | 前端 `?? false` 只是无害兜底 | 无需改动，可保留兜底 |
| **G6** | ~~`OrderDetail` 缺 `can_pay`~~ → **已在 `fix/integration-alignment` 补齐** | 后端 `OrderDetail` 已返回 `can_pay`（`is_tenant_owner && status == pending && 未支付`） | `adaptOrderDetail` 优先取 `raw.can_pay` | — |
| **G7** | 通知缺 `created_label` | 只有 `created_at` | 回退显示绝对时间（更真实，可接受） | 页面改用 `created_label` |
| **G8** | 注册不返回令牌 | `POST /auth/register` → `{id, account, role, nickname}`，无 token | `authApi.register` 注册成功后再调一次 `login` 补令牌 | 删 `register` 里的二次登录分支 |
| **G9** | ~~房源列表/详情要求鉴权~~ → **不是缺口** | 文档 4.1 / 4.2 明确写「匿名可调」，源码也是匿名可访问 | 游客可正常浏览列表与详情；前端按匿名可用处理 | — |
| **G10** | ~~无 CORS 中间件~~ → **已接入白名单** | 后端已在 `app/main.py` 接入 `CORSMiddleware`（`CORS_ORIGINS` 白名单默认放行 `5173`/`5273`） | 本地开发走 Vite 代理或白名单直连均可 | — |
| **G11** | ~~缺 `GET /admin/users`（用户列表）~~ → **已在 `fix/integration-alignment` 补齐** | 后端已新增 `GET /api/v1/admin/users`（支持 `keyword`/`role`/`status`/`limit`/`cursor`） | 管理员用户管理页可直接拉取并执行禁用/启用 | — |
| **G12** | ~~`GET /favorites` 未实现分页~~ → **已在 `fix/integration-alignment` 补齐** | 后端 `GET /api/v1/favorites` 已支持 `limit`/`cursor` 游标分页 | 前端直接透传 `limit`/`cursor` | — |

> 说明（曾误判，已更正）：
> - 不要拿「源码没加鉴权依赖」推断契约允许匿名——**匿名与否以文档 4.1/4.2 的明文为准**；
> - 但反过来，**文档比源码严格时以文档为准**：例如 4.9 要求收藏分页而源码没实现，记为源码缺口，
>   不判前端误用。
> - G9 原先把「文档 1.1 的通用鉴权要求」当成全站规则，与 4.1/4.2 的具体条款冲突；
>   具体条款优先，游客可浏览。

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
| **设施字典** | 前端自造 code（`ac`/`water`/`cook`/`hood`/`stove`/`gas`/`parking`…） | 后端 `BED_FACILITIES`/`PUBLIC_FACILITIES` 各 8 项；**写入用 code、读取返回中文名**，前端已支持双向（code 查表 + 中文名反查），编辑页回显把中文名转回 code |
| **资质材料图** | 直接 `<img src>` | 文档 3.3 要求 `fetch` 带 Authorization 取 blob → 新组件 `components/AuthedImage.vue` |
| **服务费** | 前端 `rent × rate × months` | 文档 4.2/5.1：`price.service_fee` 是单月、一次性，前端直接用后端金额 |
| **支付幂等键** | 每次点击新 UUID | 文档 5.4：同一笔支付重试复用同一 key（组件内按订单缓存） |
| **订单状态筛选** | 传 `tab`（文档未定义，源码只认 `status`） | 改为一次拉取 + 前端本地过滤与计数 |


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

1. ✅ **已完成** 连通性与契约实测：`.probe/login-probe.mjs`（healthz / 登录 / meta / 列表 / me）
2. ✅ **已完成** 关键假设验证：`.probe/verify-contract.mjs`（匿名列表、设施形态、服务费、订单 status、通知 unread_count、收藏幂等）
3. ✅ **已完成** 契约对账：`.probe/analyze-openapi.mjs`（以 `/openapi.json` 的 40 path / 47 操作为准）
   → 结论已回填到第 0、1 节；G5 撤销、G11/G12 确认
4. ⬜ **待做** 联调走查：`MOCK=0 API_TARGET=http://101.201.209.214 npm run dev -- --port 5273`
   按 04 文档第 10.2 节的顺序过一遍：登录 → 列表 → 详情 → 收藏 → 下单 → 支付 → 订单流转 → 资质 → 审核
   （重点看：设施图标是否正确、资质材料图是否不再 401、确认订单金额是否与后端一致）
5. ⬜ **待做** mock 对齐文档（P2）：错误码、收藏接口、订单字段、通知字段改成与文档一致，
   让本地 `npm run dev` 与联调走同一套契约
6. ⬜ **测试接入**（两个硬障碍，需要后端配合）：
   - L1 契约测试依赖 `POST /__mock__/reset`、`/__mock__/tick`、`/__mock__/listings/bulk` 三个钩子，
     真后端没有 → 要么后端提供测试种子重置接口，要么 L1 只跑 mock、真后端用第 1–3 步脚本兜底
   - L3 E2E 同样依赖这些钩子，且会写数据（订单/资质）污染真库 → 建议 E2E 继续只在 mock 上跑
7. ⬜ **CI**：现有 `web-ci.yml` 全部基于 mock，**不要**直接切真后端；
   若要真后端 smoke，单独一个 workflow 只跑只读探测，用 `workflow_dispatch` 手动触发。

> 后端可用后的已知待办（前后端 `fix/integration-alignment` 联调更新）：
> - ✅ 前端已完成：`mine` 的 status/keyword 筛选与草稿上下架支持；`walk_meters` 回退显示 `walk_minutes`；商家资质页与编辑页去除 `/mock-files/` 硬编码；管理员房源处置/资质审核缺省字段回退展示；AI 参考价按 `sample_count > 0` 判断无样本。
> - ✅ 后端已完成：新增 `GET /admin/users`；`GET /listings/mine` 返回 `status`/`view_count`/`favorite_count`/`published_at`/`counts` 并支持 `status`/`keyword`；`GET /favorites` 支持 `limit`/`cursor` 分页；`OrderDetail` 返回 `can_pay`；`ListingDetail` 返回 `payment_method`/`viewing_method`/`parking`；`GET /admin/listings` 返回 `merchant_name`/`region_name`/`published_at`；`GET /admin/qualifications` 返回 `merchant_name`/`reviewed_at`/`reject_reason`；`LLM_TIMEOUT_SECONDS` 默认值提升至 30s；`scripts/seed.py` 自动落盘占位图片文件。


