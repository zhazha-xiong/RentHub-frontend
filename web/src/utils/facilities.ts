/**
 * 设施字典 —— 以**后端字典**为准（`app/constants/dicts.py` 的 BED_FACILITIES / PUBLIC_FACILITIES）
 *
 * 与后端的两个约定（《04-前端联调文档》4.2 / 4.3）：
 *   1. 写入：提交 **code**（`air_conditioner`、`water_heater`、`kitchen`…）；
 *   2. 读取：后端 `_facility_names()` 会把 code **翻译成中文名**再返回（`["床","空调"]`）。
 *
 * 所以这里同时支持「按 code 查」和「按中文名反查」，页面传什么都能拿到正确图标；
 * 旧版本用的是自造 code（`ac`/`water`/`cook`/`hood`…），与后端字典不一致，已废弃。
 *
 * 图标 symbol 定义在 components/IconDefs.vue。
 */
export interface FacilityMeta {
  /** 后端 code */
  code: string
  /** 中文名（与后端字典一致） */
  label: string
  /** IconDefs 里的 symbol id */
  icon: string
  group: 'bed' | 'public'
}

/** 后端 BED_FACILITIES（8 项） */
export const BED_FACILITIES: FacilityMeta[] = [
  { code: 'bed', label: '床', icon: 'i-bed', group: 'bed' },
  { code: 'wardrobe', label: '衣柜', icon: 'i-wardrobe', group: 'bed' },
  { code: 'desk', label: '书桌', icon: 'i-wardrobe', group: 'bed' },
  { code: 'air_conditioner', label: '空调', icon: 'i-ac', group: 'bed' },
  { code: 'heater', label: '暖气', icon: 'i-heater', group: 'bed' },
  { code: 'tv', label: '电视', icon: 'i-tv', group: 'bed' },
  { code: 'balcony', label: '阳台', icon: 'i-balcony', group: 'bed' },
  { code: 'window', label: '独立窗', icon: 'i-balcony', group: 'bed' },
]

/** 后端 PUBLIC_FACILITIES（8 项） */
export const PUBLIC_FACILITIES: FacilityMeta[] = [
  { code: 'wifi', label: '宽带', icon: 'i-wifi', group: 'public' },
  { code: 'washer', label: '洗衣机', icon: 'i-washer', group: 'public' },
  { code: 'fridge', label: '冰箱', icon: 'i-fridge', group: 'public' },
  { code: 'water_heater', label: '热水器', icon: 'i-water', group: 'public' },
  { code: 'kitchen', label: '厨房', icon: 'i-cook', group: 'public' },
  { code: 'bathroom', label: '独立卫浴', icon: 'i-bath', group: 'public' },
  { code: 'sofa', label: '沙发', icon: 'i-sofa', group: 'public' },
  { code: 'elevator', label: '电梯', icon: 'i-balcony', group: 'public' },
]

const ALL: FacilityMeta[] = [...BED_FACILITIES, ...PUBLIC_FACILITIES]

const BY_CODE = new Map(ALL.map((f) => [f.code, f]))
const BY_NAME = new Map(ALL.map((f) => [f.label, f]))

/** 兼容旧调用点：code → meta */
export const BEDROOM_FACILITIES: Record<string, FacilityMeta> = Object.fromEntries(
  BED_FACILITIES.map((f) => [f.code, f]),
)
export const PUBLIC_FACILITIES_MAP: Record<string, FacilityMeta> = Object.fromEntries(
  PUBLIC_FACILITIES.map((f) => [f.code, f]),
)

/** 单个设施：先按 code 查，再按中文名反查（后端返回的是中文名） */
export function facilityOf(value: string): FacilityMeta | undefined {
  return BY_CODE.get(value) ?? BY_NAME.get(value)
}

function toMetas(list: string[] = [], fallbackIcon: string): FacilityMeta[] {
  return list.map((v) => facilityOf(v) ?? { code: v, label: v, icon: fallbackIcon, group: 'bed' })
}

/** 详情页「卧室设施」：输入可以是 code 也可以是中文名 */
export function bedroomFacilities(list: string[] = []): FacilityMeta[] {
  return toMetas(list, 'i-bed')
}

/** 详情页「公共设施」 */
export function publicFacilities(list: string[] = []): FacilityMeta[] {
  return toMetas(list, 'i-sofa')
}

/**
 * 编辑页回显：后端读出来的可能是中文名，而复选框的 value 是 code。
 * 这里把「code 或中文名」统一转成 code，保证勾选状态正确。
 */
export function toFacilityCodes(list: string[] = []): string[] {
  return list
    .map((v) => facilityOf(v)?.code ?? v)
    .filter((v, i, arr) => arr.indexOf(v) === i)
}

/** 编辑页复选框选项（value 用后端 code，与提交格式一致） */
export const BED_OPTIONS = BED_FACILITIES.map((f) => ({ value: f.code, label: f.label }))
export const PUBLIC_OPTIONS = PUBLIC_FACILITIES.map((f) => ({ value: f.code, label: f.label }))
