/**
 * 契约适配层（前端 ↔ 真后端）
 *
 * 背景：现有页面是按「假后端 + 技术文档 5 章」写的，真后端按《04-前端联调文档》实现，
 * 两边在**错误码、details 形态、收藏接口、订单字段名、通知字段名、若干响应字段**上不一致。
 *
 * 设计原则（为了「下一轮后端补齐后自动生效、前端不用改」）：
 *   1. 只做「形态归一」，不做业务判断——归一后的类型与 `types.ts` 完全一致，页面零改动；
 *   2. 每个降级点都写成 `raw.x ?? 本地推断` 的 feature-detection：后端一补字段，这里自动走真实值；
 *   3. 所有降级点集中在本文件，并逐条登记到 `docs/backend-gaps.md`（含"补齐后删掉哪一行"）。
 *
 * 注意：错误码一律使用**文档/后端的 code**（AUTH_INVALID_CREDENTIAL、VALIDATION_ERROR…），
 * 假后端也已同步成同一套，前端不再出现两套码。
 */
import type {
  ListingCard,
  ListingDetail,
  Notice,
  OrderCreateReq,
  OrderDetail,
  Page,
} from './types'

/* ==========================================================================
 * 1. 错误：details 两种形态 + 字段级错误
 *    文档：VALIDATION_ERROR → details = { fields: { 字段: 原因 } }
 *    旧假后端：details = [{ field, message }]
 *    两种都接受，统一成 Record<string,string>。
 * ========================================================================== */
export function fieldErrorsFrom(details: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!details) return out

  const fromObj = (o: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') out[k] = v
    }
  }

  if (Array.isArray(details)) {
    for (const d of details as { field?: string; message?: string }[]) {
      if (d?.field) out[d.field] = d.message ?? '校验未通过'
    }
    return out
  }
  if (typeof details === 'object') {
    const obj = details as Record<string, unknown>
    if (obj.fields && typeof obj.fields === 'object') fromObj(obj.fields as Record<string, unknown>)
  }
  return out
}

/* ==========================================================================
 * 2. 房源列表 / 详情
 *    后端缺口（见 gaps #1）：cover_w/cover_h、published_at/published_label、
 *    orientation_name/decoration_name、total/stats、详情里的 related/region_code/favorited、
 *    merchant.verified、以及详情 kv 需要的 payment_method/viewing_method/parking。
 * ========================================================================== */
export type RawListingCard = {
  id: number
  title: string
  cover?: string | null
  region_name?: string
  community?: string | null
  layout?: string
  area?: number
  floor_desc?: string | null
  rent?: number
  tags?: string[]
  /* 以下为「后端暂未提供」的期望字段，后端补齐后无需改动本层 */
  cover_w?: number
  cover_h?: number
  published_at?: string | null
  published_label?: string
  orientation_name?: string
  decoration_name?: string
}

/** 卡片：缺失的比例按 4:3 兜底；缺失的上架文案/etc 保持 undefined（页面据此不渲染） */
export function adaptListingCard(raw: RawListingCard): ListingCard {
  const cover = mediaUrl(raw.cover) ?? ''
  return {
    id: raw.id,
    title: raw.title,
    cover,
    cover_w: raw.cover_w,
    cover_h: raw.cover_h,
    region_name: raw.region_name ?? '',
    community: raw.community ?? '',
    layout: raw.layout ?? '',
    area: raw.area ?? 0,
    floor_desc: raw.floor_desc ?? '',
    orientation_name: raw.orientation_name,
    decoration_name: raw.decoration_name,
    rent: raw.rent ?? 0,
    published_at: raw.published_at ?? null,
    published_label: raw.published_label,
    tags: raw.tags ?? [],
  }
}

export type RawListingPage = {
  items?: RawListingCard[]
  next_cursor?: string | null
  /* 后端暂未提供 total/stats（文档 1.3 只规定 items+next_cursor） */
  total?: number
  stats?: { total: number; today_new: number }
}

/** 列表：total 缺失时返回 null，页面显示「已加载 N 套」而不是假的总数 */
export function adaptListingPage(raw: RawListingPage): {
  items: ListingCard[]
  next_cursor: string | null
  total: number | null
  stats?: RawListingPage['stats']
} {
  const items = (raw.items ?? []).map(adaptListingCard)
  return {
    items,
    next_cursor: raw.next_cursor ?? null,
    total: typeof raw.total === 'number' ? raw.total : null,
    stats: raw.stats,
  }
}

export type RawListingDetail = RawListingCard & {
  description?: string | null
  address?: string
  metro?: { line: string; walk_minutes?: number; walk_meters?: number | null } | null
  spec?: Partial<ListingDetail['spec']>
  facilities?: { bed?: string[]; public?: string[] }
  images?: string[]
  price?: Partial<ListingDetail['price']>
  merchant?: { id: number; name: string; listing_count?: number; verified?: boolean }
  status?: ListingDetail['status']
  /* 后端暂未提供（gaps #2） */
  payment_method?: string | null
  viewing_method?: string | null
  parking?: string | null
  related?: RawListingCard[]
  region_code?: string
  favorited?: boolean
}

export function adaptListingDetail(raw: RawListingDetail): ListingDetail {
  const card = adaptListingCard(raw)
  return {
    ...card,
    description: raw.description ?? '',
    address: raw.address ?? '',
    metro: raw.metro
      ? {
          line: raw.metro.line,
          walk_minutes: raw.metro.walk_minutes ?? 0,
          walk_meters: raw.metro.walk_meters ?? null,
        }
      : null,
    spec: {
      rooms: raw.spec?.rooms ?? 0,
      halls: raw.spec?.halls ?? 0,
      baths: raw.spec?.baths ?? 0,
      floor: raw.spec?.floor ?? null,
      total_floor: raw.spec?.total_floor ?? null,
      orientation: raw.spec?.orientation ?? '',
      decoration: raw.spec?.decoration ?? '',
      house_type: raw.spec?.house_type ?? '',
      rent_type: (raw.spec?.rent_type as 'whole' | 'shared') ?? 'whole',
      available_date: raw.spec?.available_date ?? '',
      min_lease_months: raw.spec?.min_lease_months ?? 0,
    },
    facilities: {
      bed: raw.facilities?.bed ?? [],
      public: raw.facilities?.public ?? [],
    },
    images: (raw.images ?? []).map((u) => mediaUrl(u) ?? u),
    price: {
      rent: raw.price?.rent ?? raw.rent ?? 0,
      deposit: raw.price?.deposit ?? 0,
      service_fee: raw.price?.service_fee ?? 0,
      service_fee_rate: raw.price?.service_fee_rate,
    },
    merchant: {
      id: raw.merchant?.id ?? 0,
      name: raw.merchant?.name ?? '',
      listing_count: raw.merchant?.listing_count ?? 0,
      /* 后端 MerchantBrief 无 verified（gaps #2），缺失时按 false 处理，页面不再显示"已认证" */
      verified: raw.merchant?.verified ?? false,
    },
    status: raw.status ?? 'online',
    payment_method: raw.payment_method ?? null,
    viewing_method: raw.viewing_method ?? null,
    parking: raw.parking ?? null,
    related: raw.related?.map(adaptListingCard),
    region_code: raw.region_code,
    favorited: raw.favorited,
  }
}

/* ==========================================================================
 * 3. 订单
 *    前端表单字段 guests/phone/note → 后端 occupant_count/contact_phone/remark（gaps #3）
 * ========================================================================== */
export function adaptOrderCreateBody(body: OrderCreateReq): Record<string, unknown> {
  const out: Record<string, unknown> = {
    listing_id: body.listing_id,
    months: body.months,
    check_in_date: body.check_in_date,
  }
  if (body.guests != null) out.occupant_count = body.guests
  if (body.phone) out.contact_phone = body.phone
  if (body.note) out.remark = body.note
  return out
}

type RawOrder = Partial<OrderDetail> & { id: number }

/** can_pay：后端没有该字段（gaps #4），按「pending 且尚无成功支付流水」推断 */
export function adaptOrderDetail(raw: RawOrder): OrderDetail {
  const payments = raw.payments ?? []
  const paid = payments.some((p) => p.type === 'pay')
  return {
    ...(raw as OrderDetail),
    cover: mediaUrl(raw.cover) ?? '',
    payments,
    can_pay: raw.can_pay ?? (raw.status === 'pending' && !paid),
  }
}

export function adaptOrderPage(raw: Page<RawOrder> & { counts?: Record<string, number> }) {
  return {
    items: (raw.items ?? []).map(adaptOrderDetail),
    next_cursor: raw.next_cursor ?? null,
    counts: raw.counts ?? {},
  }
}

/* ==========================================================================
 * 4. 通知：后端字段是 unread_count，前端内部统一叫 unread（gaps #5）
 *    时间文案 created_label 后端没有（gaps #6）→ 页面回退到 created_at
 * ========================================================================== */
export function adaptNoticePage(raw: { items?: Notice[]; next_cursor?: string | null; unread_count?: number; unread?: number }) {
  return {
    items: raw.items ?? [],
    next_cursor: raw.next_cursor ?? null,
    unread: raw.unread_count ?? raw.unread ?? 0,
  }
}

/* ==========================================================================
 * 5. 资质提交：后端要 [{object_key, file_name, file_type}]，前端只有 object_key 数组（gaps #7）
 * ========================================================================== */
export function adaptQualificationFiles(keys: string[]): { object_key: string; file_name: string; file_type: 'other' }[] {
  return keys.map((key, i) => ({
    object_key: key,
    file_name: key.split('/').pop() ?? `file-${i + 1}`,
    file_type: 'other',
  }))
}

/* ==========================================================================
 * 6. 媒体 URL
 *    真后端：房源 cover 是完整 URL 或 /files/{key}；材料走 GET /files/{key}（需鉴权）
 *    假后端：/mock-files/{key}
 *    两者都原样使用；只有明确是相对 key 时才拼成 /files/{key}。
 * ========================================================================== */
export function mediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined
  if (/^(https?:)?\/\//.test(url) || url.startsWith('/')) return url
  return `/files/${url}`
}

/** 反向：把媒体 URL 还原成 object_key（提交房源/资质时用） */
export function objectKeyOf(url?: string | null): string {
  if (!url) return ''
  return url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/(files|mock-files)\//, '')
}
