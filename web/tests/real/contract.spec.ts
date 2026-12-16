/**
 * 跨端契约测试：前端契约层（src/api/contract.ts） ↔ 真实 FastAPI 后端（不是 mock）
 *
 * 与 L1（tests/contract.spec.ts，跑在假后端上）的区别：
 *   · 这里打的是真实后端进程（uvicorn + PostgreSQL + Redis + seed 种子数据）
 *   · 断言《04-前端联调文档》里**已经落地**的契约，以及前端 contract.ts 对真实响应的归一结果
 *   · 最后一组是「已知缺口探测」：后端把这些缺口补上后该组会失败 → 提醒同步 docs/backend-gaps.md
 *
 * 运行条件：
 *   · 需要真实后端已启动并灌过种子数据（backend: alembic upgrade head && python scripts/seed.py）
 *   · 环境变量 REAL_API_BASE，默认 http://127.0.0.1:8000
 *   · 本地默认不跑（vitest.config.ts 已 exclude tests/real）；CI 由 fullstack-contract.yml 负责
 *
 * 用例按顺序共享状态：先只读探测 → 收藏 → 下单 → 支付 → 接单 → 通知已读。
 */
import { beforeAll, describe, expect, it } from 'vitest'
import {
  adaptListingDetail,
  adaptListingPage,
  adaptNoticePage,
  adaptOrderCreateBody,
  adaptOrderDetail,
  adaptOrderPage,
  fieldErrorsFrom,
  mediaUrl,
  objectKeyOf,
} from '@/api/contract'

type Json = any

const BASE = (process.env.REAL_API_BASE ?? 'http://127.0.0.1:8000').replace(/\/+$/, '')
const PASSWORD = 'Passw0rd123'

interface CallOpts {
  method?: string
  token?: string
  body?: unknown
  headers?: Record<string, string>
}

interface ApiRes {
  status: number
  data: Json
  headers: Headers
  text: string
}

/** 发请求：返回 status / 解析后的 body / 响应头 / 原始文本（SSE 用） */
async function call(path: string, opts: CallOpts = {}): Promise<ApiRes> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) }
  if (opts.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  const text = await res.text()
  let data: Json = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  return { status: res.status, data, headers: res.headers, text }
}

async function login(account: string, role: 'tenant' | 'merchant' | 'admin') {
  const res = await call('/api/v1/auth/login', {
    method: 'POST',
    body: { account, password: PASSWORD, role },
  })
  expect(res.status, `登录 ${account} 失败（HTTP ${res.status}）`).toBe(200)
  expect(res.data.access_token, '缺少 access_token').toBeTruthy()
  expect(res.data.refresh_token, '缺少 refresh_token').toBeTruthy()
  return res.data as { access_token: string; refresh_token: string; expires_in: number; user: Json }
}

/* ------------------------------------------------------------------ 共享状态 */

let tenantToken = ''
let merchantToken = ''
let adminToken = ''
let rawList: Json
let rawDetail: Json
let rawOrderDetail: Json
let rawNotifications: Json
let listingIds: number[] = []
let orderId = 0
let orderTotal = 0
let tradeNo = ''

beforeAll(async () => {
  const health = await call('/healthz')
  expect(health.status, `后端未就绪（${BASE}，HTTP ${health.status}）`).toBe(200)

  tenantToken = (await login('tenant01', 'tenant')).access_token
  merchantToken = (await login('merchant01', 'merchant')).access_token
  adminToken = (await login('admin01', 'admin')).access_token

  const list = await call('/api/v1/listings?limit=50&sort=price_asc')
  expect(list.status, `房源列表失败（HTTP ${list.status}）`).toBe(200)
  rawList = list.data
  listingIds = (rawList.items as Json[]).map((item) => item.id as number)
  expect(listingIds.length, '种子房源不足：跨端用例至少需要 3 套在架房源').toBeGreaterThanOrEqual(3)

  const detail = await call(`/api/v1/listings/${listingIds[0]}`)
  expect(detail.status, `房源详情失败（HTTP ${detail.status}）`).toBe(200)
  rawDetail = detail.data
})

/* ------------------------------------------------------------------ 0. 基础 */

describe('0. 连通性与统一错误体', () => {
  it('GET /healthz 返回 200 {status:"ok"}', async () => {
    const res = await call('/healthz')
    expect(res.status).toBe(200)
    expect(res.data).toEqual({ status: 'ok' })
  })

  it('未登录访问受保护接口：401 + 四字段错误体 + X-Trace-Id 一致', async () => {
    const res = await call('/api/v1/orders')
    expect(res.status).toBe(401)
    expect(Object.keys(res.data).sort()).toEqual(['code', 'details', 'message', 'trace_id'])
    expect(res.data.code).toBe('AUTH_REQUIRED')
    const header = res.headers.get('x-trace-id')
    expect(header).toBeTruthy()
    expect(res.data.trace_id).toBe(header)
  })

  it('不存在的接口：404 NOT_FOUND（仍是统一错误体）', async () => {
    const res = await call('/api/v1/not-exist-endpoint')
    expect(res.status).toBe(404)
    expect(res.data.code).toBe('NOT_FOUND')
    expect(Object.keys(res.data).sort()).toEqual(['code', 'details', 'message', 'trace_id'])
  })

  it('参数校验失败：422 VALIDATION_ERROR 且 details.fields 为 {字段:原因}', async () => {
    const res = await call('/api/v1/auth/register', {
      method: 'POST',
      body: { account: 'ab', password: '1', role: 'tenant' },
    })
    expect(res.status).toBe(422)
    expect(res.data.code).toBe('VALIDATION_ERROR')
    expect(res.data.details).toHaveProperty('fields')
    const fields = res.data.details.fields as Record<string, string>
    expect(Object.keys(fields).length).toBeGreaterThan(0)

    const mapped = fieldErrorsFrom(res.data.details)
    expect(Object.keys(mapped).length).toBeGreaterThan(0)
  })
})

/* ------------------------------------------------------------------ 1. 字典与认证 */

describe('1. 字典与认证', () => {
  it('GET /meta/filters：区域/地铁/户型/朝向/租金档/设施（8+8）齐全', async () => {
    const res = await call('/api/v1/meta/filters')
    expect(res.status).toBe(200)
    const f = res.data
    for (const key of ['regions', 'metro_lines', 'house_types', 'orientations', 'rent_buckets']) {
      expect(Array.isArray(f[key]), `${key} 应为数组`).toBe(true)
      expect(f[key].length, `${key} 不应为空`).toBeGreaterThan(0)
    }
    expect(f.facilities.bed).toHaveLength(8)
    expect(f.facilities.public).toHaveLength(8)
    expect(f.facilities.bed[0]).toEqual(
      expect.objectContaining({ code: expect.any(String), name: expect.any(String) }),
    )
  })

  it('三种角色种子账号都能登录，返回双令牌与用户信息', async () => {
    const t = await login('tenant01', 'tenant')
    expect(t.user.role).toBe('tenant')
    expect(t.expires_in).toBeGreaterThan(0)
    const m = await login('merchant01', 'merchant')
    expect(m.user.role).toBe('merchant')
    const a = await login('admin01', 'admin')
    expect(a.user.role).toBe('admin')
  })

  it('密码错误：401 AUTH_INVALID_CREDENTIAL', async () => {
    const res = await call('/api/v1/auth/login', {
      method: 'POST',
      body: { account: 'tenant02', password: 'WrongPass123', role: 'tenant' },
    })
    expect(res.status).toBe(401)
    expect(res.data.code).toBe('AUTH_INVALID_CREDENTIAL')
  })

  it('登录入口角色不符：403 AUTH_ROLE_MISMATCH', async () => {
    const res = await call('/api/v1/auth/login', {
      method: 'POST',
      body: { account: 'tenant01', password: PASSWORD, role: 'merchant' },
    })
    expect(res.status).toBe(403)
    expect(res.data.code).toBe('AUTH_ROLE_MISMATCH')
  })
})

/* ------------------------------------------------------------------ 2. 房源列表 */

describe('2. 房源列表（G1 total/stats、G2 卡片补齐字段）', () => {
  it('匿名列表 limit=3：游标 + 卡片字段齐全', async () => {
    const res = await call('/api/v1/listings?limit=3')
    expect(res.status).toBe(200)
    expect(res.data.items).toHaveLength(3)
    expect(res.data.next_cursor).toBeTruthy()

    const card = res.data.items[0]
    for (const key of [
      'id',
      'title',
      'cover',
      'region_name',
      'community',
      'layout',
      'area',
      'floor_desc',
      'rent',
      'tags',
    ]) {
      expect(card, `卡片缺字段 ${key}`).toHaveProperty(key)
    }
    expect(typeof card.rent).toBe('number')
    expect(Array.isArray(card.tags)).toBe(true)

    for (const key of ['orientation_name', 'decoration_name', 'published_at', 'published_label']) {
      expect(card, `G2 字段 ${key} 应由后端返回`).toHaveProperty(key)
    }
    expect(typeof res.data.total).toBe('number')
    expect(res.data.stats).toEqual(
      expect.objectContaining({ total: expect.any(Number), today_new: expect.any(Number) }),
    )
  })

  it('游标分页：第二页不重复第一页的房源', async () => {
    const p1 = await call('/api/v1/listings?limit=2')
    expect(p1.status).toBe(200)
    expect(p1.data.next_cursor).toBeTruthy()
    const p2 = await call(
      `/api/v1/listings?limit=2&cursor=${encodeURIComponent(p1.data.next_cursor)}`,
    )
    expect(p2.status).toBe(200)
    const ids1 = (p1.data.items as Json[]).map((i: Json) => i.id as number)
    const ids2 = (p2.data.items as Json[]).map((i: Json) => i.id as number)
    expect(ids1.filter((id) => ids2.includes(id))).toEqual([])
  })

  it('sort=price_asc：租金单调不减', async () => {
    const res = await call('/api/v1/listings?limit=50&sort=price_asc')
    expect(res.status).toBe(200)
    const rents = (res.data.items as Json[]).map((i) => i.rent as number)
    expect(rents.length).toBeGreaterThan(0)
    expect([...rents].sort((a, b) => a - b)).toEqual(rents)
  })

  it('rent_max 生效：结果全部落在区间内且含最便宜的一套房源', async () => {
    const max = rawList.items[0].rent as number
    const res = await call(`/api/v1/listings?limit=50&rent_max=${max}`)
    expect(res.status).toBe(200)
    for (const item of res.data.items as Json[]) expect(item.rent).toBeLessThanOrEqual(max)
    expect((res.data.items as Json[]).some((i) => i.id === listingIds[0])).toBe(true)
  })
})

/* ------------------------------------------------------------------ 3. 房源详情 */

describe('3. 房源详情（G3 补齐字段 + 服务费口径）', () => {
  it('详情：价格/单月服务费/商家 verified/设施中文名/规格', () => {
    expect(rawDetail.id).toBe(listingIds[0])
    expect(rawDetail.status).toBe('online')

    const price = rawDetail.price
    expect(price.rent).toBe(rawDetail.rent)
    /* 文档 4.2/5.1：service_fee 是单月服务费 = round(rent × 费率)，不乘月数 */
    expect(price.service_fee).toBe(Math.round((price.rent as number) * 0.05))
    expect(price.deposit).toBeGreaterThanOrEqual(0)

    expect(typeof rawDetail.merchant.verified).toBe('boolean')
    expect(rawDetail.merchant).toHaveProperty('listing_count')

    /* 设施读取返回中文名 */
    expect(Array.isArray(rawDetail.facilities.bed)).toBe(true)
    expect((rawDetail.facilities.bed as unknown[]).every((x) => typeof x === 'string')).toBe(true)

    expect(rawDetail.spec).toHaveProperty('rooms')
    expect(rawDetail.spec).toHaveProperty('min_lease_months')
    expect(Array.isArray(rawDetail.images)).toBe(true)

    for (const key of ['payment_method', 'viewing_method', 'parking']) {
      expect(rawDetail, `G3 字段 ${key} 应由后端返回`).toHaveProperty(key)
    }
  })
})

/* ------------------------------------------------------------------ 4. 契约适配层 */

describe('4. 前端 contract.ts 适配层（对真实响应归一）', () => {
  it('adaptListingPage：归一列表响应，total 取真实值', () => {
    const page = adaptListingPage(rawList)
    expect(page.items.length).toBeGreaterThan(0)
    expect(typeof page.items[0].cover).toBe('string')
    expect(page.total).toBe(rawList.total)
    expect(page.stats).toBeTruthy()
  })

  it('adaptListingDetail：字典 code → 中文、价格与设施保留', () => {
    const detail = adaptListingDetail(rawDetail)
    expect(detail.price.service_fee).toBe(rawDetail.price.service_fee)
    expect(detail.merchant.verified).toBe(rawDetail.merchant.verified)
    expect(Array.isArray(detail.facilities.bed)).toBe(true)
    expect(typeof detail.spec.orientation).toBe('string')
    /* seed 数据：payment_method=monthly / viewing_method=appointment → 适配层翻成中文 */
    expect(detail.payment_method).toBe('月付')
    expect(detail.viewing_method).toBe('预约看房')
  })

  it('adaptOrderCreateBody：guests/phone/note → 后端字段名', () => {
    const body = adaptOrderCreateBody({
      listing_id: 1,
      months: 3,
      check_in_date: '2030-01-01',
      guests: 2,
      phone: '13800138000',
      note: '周末看房',
    })
    expect(body).toMatchObject({
      listing_id: 1,
      months: 3,
      occupant_count: 2,
      contact_phone: '13800138000',
      remark: '周末看房',
    })
  })

  it('mediaUrl / objectKeyOf：媒体路径往返', () => {
    expect(mediaUrl('/media/listings/1/x.jpg')).toBe('/media/listings/1/x.jpg')
    expect(mediaUrl('listings/1/x.jpg')).toBe('/files/listings/1/x.jpg')
    expect(objectKeyOf('/media/listings/1/x.jpg')).toBe('listings/1/x.jpg')
    expect(objectKeyOf('https://example.com/files/listings/1/x.jpg')).toBe('listings/1/x.jpg')
  })

  it('fieldErrorsFrom：真实 details.fields 形态可解析并汉化', () => {
    const out = fieldErrorsFrom({ fields: { account: 'String should have at least 4 characters' } })
    expect(out.account).toBeTruthy()
    expect(out.account).not.toContain('String should have')
  })
})

/* ------------------------------------------------------------------ 5. 收藏 */

describe('5. 收藏（幂等 + 分页参数，G12）', () => {
  it('POST/DELETE 幂等；GET /favorites 支持 limit/cursor', async () => {
    const idA = listingIds[0]
    const idB = listingIds[1]

    /* 先清干净，避免上次运行残留（DELETE 幂等） */
    expect((await call(`/api/v1/favorites/${idA}`, { method: 'DELETE', token: tenantToken })).status).toBe(204)
    expect((await call(`/api/v1/favorites/${idB}`, { method: 'DELETE', token: tenantToken })).status).toBe(204)

    expect((await call(`/api/v1/favorites/${idA}`, { method: 'POST', token: tenantToken })).status).toBe(204)
    /* 重复 POST 仍然 204（幂等） */
    expect((await call(`/api/v1/favorites/${idA}`, { method: 'POST', token: tenantToken })).status).toBe(204)
    expect((await call(`/api/v1/favorites/${idB}`, { method: 'POST', token: tenantToken })).status).toBe(204)

    const all = await call('/api/v1/favorites', { token: tenantToken })
    expect(all.status).toBe(200)
    const ids = (all.data.items as Json[]).map((i) => i.id as number)
    expect(ids).toContain(idA)
    expect(ids).toContain(idB)

    const p1 = await call('/api/v1/favorites?limit=1', { token: tenantToken })
    expect(p1.status).toBe(200)
    expect(p1.data.items).toHaveLength(1)
    expect(p1.data.next_cursor).toBeTruthy()
    const p2 = await call(
      `/api/v1/favorites?limit=1&cursor=${encodeURIComponent(p1.data.next_cursor)}`,
      { token: tenantToken },
    )
    expect(p2.status).toBe(200)
    expect(p2.data.items).toHaveLength(1)
    expect(p2.data.items[0].id).not.toBe(p1.data.items[0].id)

    /* 收尾：取消收藏、恢复现场 */
    expect((await call(`/api/v1/favorites/${idA}`, { method: 'DELETE', token: tenantToken })).status).toBe(204)
    expect((await call(`/api/v1/favorites/${idB}`, { method: 'DELETE', token: tenantToken })).status).toBe(204)
    const after = await call('/api/v1/favorites', { token: tenantToken })
    const afterIds = (after.data.items as Json[]).map((i) => i.id as number)
    expect(afterIds).not.toContain(idA)
    expect(afterIds).not.toContain(idB)
  })
})

/* ------------------------------------------------------------------ 6. 订单与支付 */

describe('6. 订单与支付（金额公式 / 锁房源 / 幂等 / 状态机）', () => {
  it('下单：金额 = 月租×月数 + 押金 + 单月服务费；房源被锁定', async () => {
    const listingId = listingIds[1]
    const detail = await call(`/api/v1/listings/${listingId}`)
    expect(detail.status).toBe(200)
    const p = detail.data.price

    const checkIn = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
    const body = {
      listing_id: listingId,
      months: 3,
      check_in_date: checkIn,
      occupant_count: 2,
      contact_phone: '13800138000',
      remark: 'CI 跨端契约测试',
    }
    const res = await call('/api/v1/orders', { method: 'POST', token: tenantToken, body })
    expect(res.status, `下单失败（HTTP ${res.status}）`).toBe(201)
    const order = res.data
    orderId = order.id
    orderTotal = order.total_amount
    expect(order.status).toBe('pending')
    expect(order.total_amount).toBe(p.rent * 3 + p.deposit + p.service_fee)
    expect(order.service_fee).toBe(Math.round(p.rent * 0.05))

    /* 同一房源再下单 → 409 LISTING_LOCKED */
    const again = await call('/api/v1/orders', { method: 'POST', token: tenantToken, body })
    expect(again.status).toBe(409)
    expect(again.data.code).toBe('LISTING_LOCKED')
  })

  it('订单列表按 status 过滤；详情带 can_pay', async () => {
    const pending = await call('/api/v1/orders?status=pending', { token: tenantToken })
    expect(pending.status).toBe(200)
    expect((pending.data.items as Json[]).map((o) => o.id)).toContain(orderId)

    const completed = await call('/api/v1/orders?status=completed', { token: tenantToken })
    expect((completed.data.items as Json[]).map((o) => o.id)).not.toContain(orderId)

    const detail = await call(`/api/v1/orders/${orderId}`, { token: tenantToken })
    expect(detail.status).toBe(200)
    rawOrderDetail = detail.data
    expect(typeof detail.data.can_pay).toBe('boolean')
    expect(detail.data.can_pay).toBe(true)
  })

  it('支付：缺 Idempotency-Key 为 422；同 key 重放同流水；换 key 409', async () => {
    const noKey = await call(`/api/v1/orders/${orderId}/pay`, {
      method: 'POST',
      token: tenantToken,
    })
    expect(noKey.status).toBe(422)
    expect(noKey.data.code).toBe('VALIDATION_ERROR')

    const key = `ci-key-${Date.now()}`
    const first = await call(`/api/v1/orders/${orderId}/pay`, {
      method: 'POST',
      token: tenantToken,
      headers: { 'Idempotency-Key': key },
    })
    expect(first.status, `支付失败（HTTP ${first.status}）`).toBe(200)
    expect(first.data.type).toBe('pay')
    expect(first.data.amount).toBe(orderTotal)
    expect(typeof first.data.trade_no).toBe('string')
    tradeNo = first.data.trade_no

    const replay = await call(`/api/v1/orders/${orderId}/pay`, {
      method: 'POST',
      token: tenantToken,
      headers: { 'Idempotency-Key': key },
    })
    expect(replay.status).toBe(200)
    expect(replay.data.trade_no).toBe(tradeNo)

    const other = await call(`/api/v1/orders/${orderId}/pay`, {
      method: 'POST',
      token: tenantToken,
      headers: { 'Idempotency-Key': `${key}-b` },
    })
    expect(other.status).toBe(409)
    expect(other.data.code).toBe('PAYMENT_NOT_ALLOWED')

    const after = await call(`/api/v1/orders/${orderId}`, { token: tenantToken })
    expect(after.data.can_pay).toBe(false)
    expect((after.data.payments as Json[]).some((p) => p.type === 'pay')).toBe(true)
  })

  it('订单适配层：adaptOrderDetail / adaptOrderPage 读取真响应', async () => {
    const detail = adaptOrderDetail(rawOrderDetail)
    expect(detail.can_pay).toBe(true)
    expect(typeof detail.can_pay).toBe('boolean')

    const list = await call('/api/v1/orders?limit=10', { token: tenantToken })
    expect(list.status).toBe(200)
    const page = adaptOrderPage(list.data)
    expect(page.items.length).toBeGreaterThan(0)
    expect(page.items.every((o) => typeof o.can_pay === 'boolean')).toBe(true)
  })

  it('商家接单：confirm 后订单变 confirmed、不能再支付', async () => {
    const confirmed = await call(`/api/v1/orders/${orderId}/confirm`, {
      method: 'POST',
      token: merchantToken,
    })
    expect(confirmed.status, `接单失败（HTTP ${confirmed.status}）`).toBe(200)
    expect(confirmed.data.status).toBe('confirmed')

    const detail = await call(`/api/v1/orders/${orderId}`, { token: tenantToken })
    expect(detail.data.status).toBe('confirmed')
    expect(detail.data.can_pay).toBe(false)
  })
})

/* ------------------------------------------------------------------ 7. 通知 */

describe('7. 通知（unread_count 形态、已读归零）', () => {
  it('GET /notifications 返回 unread_count；read-all 后归零', async () => {
    const before = await call('/api/v1/notifications', { token: tenantToken })
    expect(before.status).toBe(200)
    expect(Array.isArray(before.data.items)).toBe(true)
    expect(typeof before.data.unread_count).toBe('number')
    expect(before.data).toHaveProperty('next_cursor')
    rawNotifications = before.data

    const read = await call('/api/v1/notifications/read-all', {
      method: 'POST',
      token: tenantToken,
    })
    expect(read.status).toBe(204)

    const after = await call('/api/v1/notifications', { token: tenantToken })
    expect(after.data.unread_count).toBe(0)

    const mapped = adaptNoticePage(before.data)
    expect(mapped.unread).toBe(before.data.unread_count)
  })
})

/* ------------------------------------------------------------------ 8. 商家与管理端 */

describe('8. 商家端与管理端', () => {
  it('商家 /listings/mine：全状态 + counts；资质 approved', async () => {
    const mine = await call('/api/v1/listings/mine', { token: merchantToken })
    expect(mine.status).toBe(200)
    expect(Array.isArray(mine.data.items)).toBe(true)
    expect(mine.data.items.length).toBeGreaterThan(0)
    expect(mine.data.items[0]).toHaveProperty('status')
    expect(typeof mine.data.counts).toBe('object')
    expect(typeof mine.data.counts.all).toBe('number')

    const qual = await call('/api/v1/merchant/qualification', { token: merchantToken })
    expect(qual.status).toBe(200)
    expect(qual.data.status).toBe('approved')
  })

  it('管理员：/admin/users 含种子账号；待审资质非空；/admin/listings 字段齐全', async () => {
    const users = await call('/api/v1/admin/users', { token: adminToken })
    expect(users.status).toBe(200)
    expect((users.data.items as Json[]).map((u) => u.account)).toContain('tenant01')

    const quals = await call('/api/v1/admin/qualifications?status=pending', { token: adminToken })
    expect(quals.status).toBe(200)
    expect(quals.data.items.length).toBeGreaterThan(0)
    expect(quals.data.items[0]).toHaveProperty('merchant_name')

    const listings = await call('/api/v1/admin/listings', { token: adminToken })
    expect(listings.status).toBe(200)
    expect(listings.data.items.length).toBeGreaterThan(0)
    for (const key of ['merchant_name', 'region_name', 'published_at']) {
      expect(listings.data.items[0], `admin/listings 缺 ${key}`).toHaveProperty(key)
    }
  })
})

/* ------------------------------------------------------------------ 9. AI */

describe('9. AI（无 LLM 时规则降级）', () => {
  it('商家参考价：返回结构稳定', async () => {
    const res = await call('/api/v1/ai/price-reference', {
      method: 'POST',
      token: merchantToken,
      body: { listing_id: listingIds[0] },
    })
    expect(res.status, `参考价失败（HTTP ${res.status}）`).toBe(200)
    expect(typeof res.data.sample_count).toBe('number')
    expect(typeof res.data.relaxed).toBe('boolean')
    expect(typeof res.data.note).toBe('string')
    expect(Array.isArray(res.data.peers)).toBe(true)
  })

  it('租客 AI 找房：SSE 事件流（delta … done）', async () => {
    const res = await call('/api/v1/ai/chat', {
      method: 'POST',
      token: tenantToken,
      body: { scene: 'find_house', message: '沙河口 两室 3000 以内' },
    })
    expect(res.status, `AI 对话失败（HTTP ${res.status}）`).toBe(200)
    expect(res.headers.get('content-type') ?? '').toContain('text/event-stream')
    expect(res.text).toMatch(/^event: delta$/m)
    expect(res.text).toMatch(/^event: done$/m)
  })
})

/* ------------------------------------------------------------------ 10. 已知缺口探测 */

describe('10. 已知缺口探测（后端补齐后本组会失败 → 请同步 docs/backend-gaps.md）', () => {
  it('房源详情仍无 related / region_code / favorited（G4）', () => {
    expect('related' in rawDetail).toBe(false)
    expect('region_code' in rawDetail).toBe(false)
    expect('favorited' in rawDetail).toBe(false)
  })

  it('列表卡片仍无 cover_w / cover_h', () => {
    const card = rawList.items[0]
    expect('cover_w' in card).toBe(false)
    expect('cover_h' in card).toBe(false)
  })

  it('通知项仍无 created_label（G7）', () => {
    const items = (rawNotifications?.items ?? []) as Json[]
    for (const item of items) expect('created_label' in item).toBe(false)
  })

  it('GET /merchant/summary 仍为 404 NOT_FOUND', async () => {
    const res = await call('/api/v1/merchant/summary', { token: merchantToken })
    expect(res.status).toBe(404)
    expect(res.data.code).toBe('NOT_FOUND')
  })
})
