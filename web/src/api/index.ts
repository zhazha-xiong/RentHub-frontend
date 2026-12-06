/**
 * 接口门面：按业务域分组。视图层只 import 这里的 `api`，不直接碰 axios / fetch。
 *
 * 与真后端的差异全部由 `./contract` 归一（错误码、details 形态、收藏接口、订单字段名、
 * 通知字段名、缺失字段降级）。页面拿到的类型与 `types.ts` 一致，因此后端补齐字段时
 * **只需动 contract.ts 的对应一行**，页面无需修改。缺口清单见 docs/backend-gaps.md。
 */
import { request, upload } from './http'
import {
  adaptListingCard,
  adaptListingDetail,
  adaptListingPage,
  adaptNoticePage,
  adaptOrderCreateBody,
  adaptOrderDetail,
  adaptOrderPage,
  adaptQualificationFiles,
  objectKeyOf,
  type RawListingCard,
  type RawListingDetail,
  type RawListingPage,
} from './contract'
import type {
  FiltersResp,
  ListingCard,
  ListingDetail,
  ListingQuery,
  ListingWriteReq,
  LoginReq,
  LoginResp,
  MeResp,
  Notice,
  OrderCreateReq,
  Page,
  Payment,
  PriceResp,
  QualificationItem,
  RegisterReq,
  UploadResp,
  User,
} from './types'

/* ---------------- 认证 ---------------- */
export const authApi = {
  /**
   * 注册。真后端 `POST /auth/register` 只返回 { id, account, role, nickname }（不发令牌，gaps #8），
   * 这里在缺令牌时自动补一次登录，保持「注册即登录」的体验；后端将来若直接返回令牌，
   * 这段会自动走上面那个分支，不需要改。
   */
  register: async (body: RegisterReq): Promise<LoginResp> => {
    const resp = await request<Partial<LoginResp> & { id?: number; account?: string; nickname?: string }>({
      url: '/auth/register',
      method: 'POST',
      data: body,
    })
    if (resp.access_token && resp.refresh_token) return resp as LoginResp
    return request<LoginResp>({
      url: '/auth/login',
      method: 'POST',
      data: { account: body.account, password: body.password, role: body.role },
    })
  },
  login: (body: LoginReq) => request<LoginResp>({ url: '/auth/login', method: 'POST', data: body }),
  me: () => request<MeResp>({ url: '/auth/me', method: 'GET' }),
  updateProfile: (body: { nickname?: string; phone?: string; avatar_object_key?: string }) =>
    request<MeResp>({ url: '/users/me', method: 'PATCH', data: body }),
  changePassword: (body: { old_password: string; new_password: string }) =>
    request<void>({ url: '/auth/password', method: 'PUT', data: body }),
  logout: () => request<void>({ url: '/auth/logout', method: 'POST' }),
}

/* ---------------- 字典 ---------------- */
const DEFAULT_DECORATIONS = [
  { code: 'fine', name: '精装' },
  { code: 'simple', name: '简装' },
  { code: 'luxury', name: '豪装' },
  { code: 'rough', name: '毛坯' },
]

export const metaApi = {
  filters: async (): Promise<FiltersResp> => {
    const data = await request<FiltersResp>({ url: '/meta/filters', method: 'GET' })
    return {
      ...data,
      decorations: data.decorations?.length ? data.decorations : DEFAULT_DECORATIONS,
    }
  },
  houseTypes: () => request<FiltersResp>({ url: '/meta/filters', method: 'GET' }).then((f) => f.house_types),
}

/* ---------------- 房源 ---------------- */
export const listingApi = {
  list: async (query: ListingQuery = {}) => {
    const raw = await request<RawListingPage>({ url: '/listings', method: 'GET', params: query })
    return adaptListingPage(raw)
  },
  detail: async (id: number | string) => {
    const raw = await request<RawListingDetail>({ url: `/listings/${id}`, method: 'GET' })
    return adaptListingDetail(raw)
  },
  create: (body: ListingWriteReq) => request<{ id: number; status: string }>({ url: '/listings', method: 'POST', data: body }),
  update: (id: number | string, body: ListingWriteReq) =>
    request<{ id: number; status: string }>({ url: `/listings/${id}`, method: 'PUT', data: body }),
  setStatus: (id: number | string, status: 'online' | 'offline') =>
    request<void>({ url: `/listings/${id}/status`, method: 'PATCH', data: { status } }),
  remove: (id: number | string) => request<void>({ url: `/listings/${id}`, method: 'DELETE' }),
}

/* ---------------- 收藏 ----------------
 * 文档 4.9：POST /favorites/{listing_id} 收藏、DELETE 同路径取消，均 204、均幂等。
 * 旧的 POST /favorites + {listing_id,on} 在真后端上会 404（gaps #9）。
 */
export const favoriteApi = {
  list: async (query: { limit?: number; cursor?: string } = {}) => {
    const raw = await request<RawListingPage>({ url: '/favorites', method: 'GET', params: query })
    const page = adaptListingPage(raw)
    return { items: page.items, next_cursor: page.next_cursor } as Page<ListingCard>
  },
  toggle: async (listingId: number, on: boolean) => {
    await request<void>({ url: `/favorites/${listingId}`, method: on ? 'POST' : 'DELETE' })
    return { listing_id: listingId, favorited: on }
  },
}

/* ---------------- 订单与支付 ---------------- */
export const orderApi = {
  create: async (body: OrderCreateReq) => {
    const raw = await request<Record<string, unknown> & { id: number }>({
      url: '/orders',
      method: 'POST',
      data: adaptOrderCreateBody(body),
    })
    return adaptOrderDetail(raw)
  },
  list: async (query: { tab?: string; limit?: number; cursor?: string } = {}) => {
    const raw = await request<Page<Record<string, unknown> & { id: number }> & { counts?: Record<string, number> }>({
      url: '/orders',
      method: 'GET',
      params: query,
    })
    return adaptOrderPage(raw)
  },
  detail: async (id: number | string) => {
    const raw = await request<Record<string, unknown> & { id: number }>({ url: `/orders/${id}`, method: 'GET' })
    return adaptOrderDetail(raw)
  },
  confirm: async (id: number | string) => adaptOrderDetail(await request({ url: `/orders/${id}/confirm`, method: 'POST' })),
  reject: async (id: number | string, reason: string) =>
    adaptOrderDetail(await request({ url: `/orders/${id}/reject`, method: 'POST', data: { reason } })),
  complete: async (id: number | string) => adaptOrderDetail(await request({ url: `/orders/${id}/complete`, method: 'POST' })),
  cancel: async (id: number | string, reason?: string) =>
    adaptOrderDetail(await request({ url: `/orders/${id}/cancel`, method: 'POST', data: { reason } })),
  pay: (id: number | string, idempotencyKey: string) =>
    request<Payment>({ url: `/orders/${id}/pay`, method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
  payments: (id: number | string, query: { limit?: number; cursor?: string } = {}) =>
    request<Page<Payment>>({ url: `/orders/${id}/payments`, method: 'GET', params: query }),
}

/* ---------------- 通知 ---------------- */
export const noticeApi = {
  list: async (query: { is_read?: boolean; limit?: number; cursor?: string } = {}) => {
    const raw = await request<{ items?: Notice[]; next_cursor?: string | null; unread_count?: number; unread?: number }>({
      url: '/notifications',
      method: 'GET',
      params: query,
    })
    return adaptNoticePage(raw)
  },
  read: (id: number) => request<void>({ url: `/notifications/${id}/read`, method: 'POST' }),
  readAll: () => request<void>({ url: '/notifications/read-all', method: 'POST' }),
}

/* ---------------- 管理员 ---------------- */
export const adminApi = {
  qualifications: async (status?: string) => {
    const raw = await request<{
      items: (Partial<QualificationItem> & { id: number; user_id?: number; shop_name?: string | null; status: QualificationItem['status'] })[]
      next_cursor?: string | null
    }>({
      url: '/admin/qualifications',
      method: 'GET',
      params: status ? { status } : {},
    })
    return {
      items: (raw.items ?? []).map((item) => ({
        id: item.id,
        merchant_name:
          item.merchant_name ||
          item.shop_name ||
          item.legal_name ||
          (item.user_id != null ? `商家 #${item.user_id}` : '未命名商家'),
        legal_name: item.legal_name ?? '',
        status: item.status,
        files: item.files ?? [],
        submitted_at: item.submitted_at ?? null,
        reviewed_at: item.reviewed_at ?? null,
        reject_reason: item.reject_reason ?? null,
      })),
      next_cursor: raw.next_cursor ?? null,
    }
  },
  approve: (id: number) => request<{ id: number; status: string }>({ url: `/admin/qualifications/${id}/approve`, method: 'POST' }),
  reject: (id: number, reason: string) =>
    request<{ id: number; status: string }>({ url: `/admin/qualifications/${id}/reject`, method: 'POST', data: { reason } }),
  listings: async (query: { keyword?: string; status?: string } = {}) => {
    const raw = await request<{
      items: {
        id: number
        title: string
        merchant_id?: number
        merchant_name?: string
        region_code?: string
        region_name?: string
        rent: number
        status: string
        published_at?: string | null
        updated_at?: string | null
      }[]
      next_cursor?: string | null
    }>({ url: '/admin/listings', method: 'GET', params: query })
    return {
      items: (raw.items ?? []).map((i) => ({
        ...i,
        merchant_name: i.merchant_name || (i.merchant_id != null ? `商家 #${i.merchant_id}` : ''),
        region_name: i.region_name ?? '',
        region_code: i.region_code ?? '',
        published_at: i.published_at ?? i.updated_at ?? null,
      })),
    }
  },
  offline: (id: number, reason: string) =>
    request<void>({ url: `/admin/listings/${id}/offline`, method: 'POST', data: { reason } }),
  users: (query: { keyword?: string } = {}) =>
    request<{ items: (User & { created_at?: string })[]; next_cursor?: string | null }>({
      url: '/admin/users',
      method: 'GET',
      params: query,
    }),
  disable: (id: number, reason: string) =>
    request<void>({ url: `/admin/users/${id}/disable`, method: 'POST', data: { reason } }),
  enable: (id: number) => request<void>({ url: `/admin/users/${id}/enable`, method: 'POST' }),
}

/* ---------------- 商家 ---------------- */
export const merchantApi = {
  /* 文档 4.8 是 GET /listings/mine（商家看自己全部状态）；真后端仅接受 limit/cursor */
  listings: async (query: { status?: string; keyword?: string; limit?: number; cursor?: string } = {}) => {
    const raw = await request<RawListingPage & { counts?: Record<string, number> }>({
      url: '/listings/mine',
      method: 'GET',
      params: {
        ...(query.limit != null ? { limit: query.limit } : {}),
        ...(query.cursor ? { cursor: query.cursor } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.keyword ? { keyword: query.keyword } : {}),
      },
    })
    return {
      items: raw.items?.map((i) => {
        const card = adaptListingCard(i as RawListingCard)
        const extra = i as unknown as { status?: string; view_count?: number; favorite_count?: number }
        return {
          ...card,
          status: extra.status ?? 'online',
          view_count: extra.view_count ?? 0,
          favorite_count: extra.favorite_count ?? 0,
        }
      }) ?? [],
      counts: raw.counts ?? {},
    }
  },
  summary: () =>
    request<{ listings: number; online: number; pending_orders: number; qualification_status: string }>({
      url: '/merchant/summary',
      method: 'GET',
    }),
  qualification: () =>
    request<{
      id?: number
      legal_name?: string
      shop_name?: string | null
      status: string
      files: { id: number; url: string; file_name?: string }[]
      submitted_at?: string | null
      reviewed_at?: string | null
      reject_reason?: string | null
    }>({ url: '/merchant/qualification', method: 'GET' }),
  /** 文档 6.2 是 POST；body.files 需 [{object_key,file_name,file_type}]（gaps #7） */
  saveQualification: (body: { legal_name: string; files: string[]; shop_name?: string; contact_phone?: string; shop_intro?: string }) =>
    request<{ id: number; status: string }>({
      url: '/merchant/qualification',
      method: 'POST',
      data: {
        legal_name: body.legal_name,
        shop_name: body.shop_name,
        contact_phone: body.contact_phone,
        shop_intro: body.shop_intro,
        files: adaptQualificationFiles(body.files),
      },
    }),
}

/* ---------------- AI ---------------- */
export const aiApi = {
  messages: (sessionId: number) =>
    request<{
      items: { id?: number; role: 'user' | 'assistant'; content: string; payload: Record<string, unknown>; created_at: string }[]
      context?: Record<string, unknown>
    }>({ url: `/ai/sessions/${sessionId}/messages`, method: 'GET' }),
  priceReference: (body: { listing_id?: number; region_code?: string; rooms?: number; area?: number; rent_type?: 'whole' | 'shared' }) =>
    request<PriceResp>({ url: '/ai/price-reference', method: 'POST', data: body }),
  copy: (body: {
    listing_id?: number
    draft?: Partial<ListingWriteReq>
    field: 'title' | 'description'
  }) => request<{ candidates: { text: string; valid: boolean; violations?: string[] }[] }>({ url: '/ai/copy', method: 'POST', data: body }),
}

export { upload, objectKeyOf }
export type { ListingCard, ListingDetail, UploadResp }
