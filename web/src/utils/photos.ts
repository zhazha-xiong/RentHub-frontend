/**
 * 前端用到的「装饰图」地址
 *
 * 只放**不依赖后端**的 UI 装饰图（登录页左栏那张），随前端静态资源一起发布（`public/assets/`）。
 * 之前这里指向 `/mock-files/...`（假后端专属路径），接真后端时 MOCK=0 会 ECONNREFUSED，
 * 属于前端缺陷，已改为本地静态资源。
 *
 * 房源图片仍然一律由后端返回（`/media/...`），前端不硬编码任何房源图。
 */
export const AUTH_ART = '/assets/login-hero.jpg'
