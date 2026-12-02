<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { fetchBlob } from '@/api/http'

/**
 * 需要鉴权的图片（资质材料）。
 *
 * 文档 3.3 明确：**前端取资质图不能直接 `<img src>`**——浏览器发起的图片请求不带
 * `Authorization`，会 401。必须 `fetch(url, { headers: { Authorization } })` 取回 blob
 * 再 `URL.createObjectURL` 使用。
 *
 * 公开路径（`/media/...` 房源图、`/mock-files/...` 假后端图）直接渲染，不多发一次请求。
 * 点击可在新标签打开（用 blob URL，无需再次鉴权）。
 */
const props = withDefaults(defineProps<{ src?: string | null; alt?: string }>(), { src: '', alt: '' })

const TRANSPARENT =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const realSrc = ref('')
let objectUrl = ''

const isPublic = (u: string) =>
  u.startsWith('/media/') ||
  u.startsWith('/mock-files/') ||
  u.startsWith('data:') ||
  /^https?:\/\//.test(u)

function revoke() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl)
    objectUrl = ''
  }
}

async function load(u?: string | null) {
  revoke()
  const url = (u ?? '').trim()
  if (!url) {
    realSrc.value = ''
    return
  }
  if (isPublic(url)) {
    realSrc.value = url
    return
  }
  try {
    objectUrl = await fetchBlob(url)
    realSrc.value = objectUrl
  } catch {
    /* 取不到就保持占位，不抛错（多为无权限或已过期） */
    realSrc.value = ''
  }
}

function open() {
  if (realSrc.value) window.open(realSrc.value, '_blank', 'noopener')
}

watch(() => props.src, load, { immediate: true })
onBeforeUnmount(revoke)
</script>

<template>
  <img
    :src="realSrc || TRANSPARENT"
    :alt="alt"
    :style="{ cursor: 'zoom-in', background: realSrc ? undefined : 'var(--fill)' }"
    @click="open"
  />
</template>
