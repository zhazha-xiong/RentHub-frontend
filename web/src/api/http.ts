/**
 * 中间层：唯一的 HTTP 出口
 *
 * 页面与 stores 只依赖这里导出的 `http` / `ApiError` / `upload`，
 * 不知道背后是假后端（web/mock）还是真 FastAPI —— 换后端只改 VITE_API_BASE。
 *
 * 职责：
 *  1. 注入 Bearer
 *  2. 401 → 用 refresh_token 换新 token（并发只刷一次）→ 重放原请求
 *  3. 把后端的 {code,message,details,trace_id} 统一转成 ApiError
 */
import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios'
import type { ApiErrorBody, LoginResp, UploadResp } from './types'
import { clearTokens, getAccessToken, getRefreshToken, notifyUnauthorized, setTokens } from './token'
import { fieldErrorsFrom, friendlyErrorMessage } from './contract'

export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api/v1'

export class ApiError extends Error {
  code: string
  status: number
  details: unknown
  traceId: string
  fieldErrors: Record<string, string>

  constructor(message: string, opts: { code?: string; status?: number; details?: unknown; traceId?: string } = {}) {
    const fieldErrors = fieldErrorsFrom(opts.details ?? null)
    super(friendlyErrorMessage(message, fieldErrors))
    this.name = 'ApiError'
    this.code = opts.code ?? 'UNKNOWN'
    this.status = opts.status ?? 0
    this.details = opts.details ?? null
    this.traceId = opts.traceId ?? ''
    /* 文档形态 details.fields{} 与旧形态 [{field,message}] 都支持（见 contract.fieldErrorsFrom） */
    this.fieldErrors = fieldErrors
  }
}

export const http: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  withCredentials: false,
})

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let refreshing: Promise<string> | null = null

async function refreshAccessToken(): Promise<string> {
  const refresh = getRefreshToken()
  if (!refresh) throw new ApiError('登录已过期，请重新登录', { code: 'AUTH_REQUIRED', status: 401 })
  if (!refreshing) {
    refreshing = axios
      .post<LoginResp>(`${API_BASE}/auth/refresh`, { refresh_token: refresh })
      .then((res) => {
        setTokens(res.data.access_token, res.data.refresh_token)
        return res.data.access_token
      })
      .finally(() => {
        refreshing = null
      })
  }
  return refreshing
}

function toApiError(err: AxiosError<ApiErrorBody>): ApiError {
  const data = err.response?.data
  if (data && typeof data === 'object' && 'code' in data) {
    return new ApiError(data.message || '请求失败', {
      code: data.code,
      status: err.response?.status ?? 0,
      details: data.details,
      traceId: data.trace_id,
    })
  }
  const status = err.response?.status ?? 0
  if (status === 0) {
    return new ApiError(err.code === 'ECONNABORTED' ? '请求超时，请稍后重试' : '网络异常，请检查网络或服务是否在运行', {
      code: 'NETWORK_ERROR',
      status: 0,
    })
  }
  return new ApiError(err.message || `请求失败（${status}）`, { code: 'HTTP_ERROR', status })
}

http.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<ApiErrorBody>) => {
    const config = error.config as InternalAxiosRequestConfig & { __retried?: boolean }
    const status = error.response?.status ?? 0
    const url = config?.url ?? ''
    const isAuthCall = url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/register')

    if (status === 401 && config && !config.__retried && !isAuthCall) {
      config.__retried = true
      try {
        const token = await refreshAccessToken()
        config.headers.Authorization = `Bearer ${token}`
        return http.request(config)
      } catch {
        clearTokens()
        notifyUnauthorized()
        throw new ApiError('登录已过期，请重新登录', { code: 'AUTH_REQUIRED', status: 401 })
      }
    }
    if (status === 401 && !isAuthCall) {
      clearTokens()
      notifyUnauthorized()
    }
    throw toApiError(error)
  },
)

/** 统一断言：拿响应 data */
export async function request<T>(config: Parameters<AxiosInstance['request']>[0]): Promise<T> {
  const res = await http.request<T>(config)
  return res.data
}

/**
 * 取需要鉴权的二进制资源（资质材料）并转成可在 <img> 里用的 blob URL。
 *
 * 文档 3.3：浏览器直接 <img src> 不会带 Authorization → 401，必须自己 fetch。
 * 这里复用 axios 实例，所以 Bearer 注入与 401 刷新逻辑照旧生效；
 * 传进来的 url 可能已经带 `/api/v1` 前缀，用 `baseURL: ''` 避免拼接两次。
 */
export async function fetchBlob(url: string): Promise<string> {
  const res = await http.get(url, { baseURL: '', responseType: 'blob' })
  return URL.createObjectURL(res.data as Blob)
}

/** 文件上传：multipart/form-data，字段名 file + type
 *  注意：不要手动设置 Content-Type —— 交给 axios 由 FormData 自动生成带 boundary 的头，
 *  否则后端拿不到 boundary，multipart 解析会失败。
 */
export async function upload(file: File, type: 'listing_image' | 'qualification'): Promise<UploadResp> {
  const form = new FormData()
  form.append('file', file)
  form.append('type', type)
  return request<UploadResp>({ url: '/files', method: 'POST', data: form })
}
