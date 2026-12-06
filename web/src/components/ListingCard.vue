<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ListingCard } from '@/api/types'
import { money } from '@/utils/format'

/**
 * 房源卡片 —— 结构与 class 完全沿用 v2 的 .card（首页、收藏页共用）
 *
 * 封面比例优先使用后端给的 cover_w / cover_h；若后端未返回宽高，则按房源 id 哈希赋予
 * 一组错落有致的摄影构图比例（4:3 / 3:2 / 5:4 / 4:5 / 16:10），使多列瀑布流富有高低节奏感。
 */
const props = withDefaults(
  defineProps<{
    listing: ListingCard
    favorited?: boolean
    /** 传 false 可隐藏收藏按钮（如只读列表） */
    showFav?: boolean
  }>(),
  { favorited: false, showFav: true },
)

const emit = defineEmits<{ (e: 'toggle-favorite', item: ListingCard): void }>()

const RHYTHM_RATIOS: readonly [number, number][] = [
  [4, 3],
  [5, 4],
  [16, 10],
  [4, 4.4],
  [3, 2],
  [6, 5],
  [4, 3.6],
]

const aspect = computed(() => {
  if (props.listing.cover_w && props.listing.cover_h) {
    return `${props.listing.cover_w} / ${props.listing.cover_h}`
  }
  const idx = Math.abs(props.listing.id * 31 + 7) % RHYTHM_RATIOS.length
  const [w, h] = RHYTHM_RATIOS[idx]
  return `${w} / ${h}`
})

const imgLoaded = ref(false)

/** 第二行顺序与 v2 一致：区域 · 面积 · 朝向 · 楼层 · 装修 */
const meta = computed(() =>
  [
    props.listing.region_name,
    `${props.listing.area}㎡`,
    props.listing.orientation_name,
    props.listing.floor_desc,
    props.listing.decoration_name,
  ]
    .filter(Boolean)
    .join(' · '),
)
</script>

<template>
  <router-link class="card" :to="`/listings/${listing.id}`">
    <div class="thumb" :style="{ '--ar': aspect }">
      <img
        :src="listing.cover"
        :alt="`${listing.title} 实拍图`"
        :class="{ 'is-ready': imgLoaded }"
        loading="lazy"
        decoding="async"
        @load="imgLoaded = true"
        @error="imgLoaded = true"
      />
      <button
        v-if="showFav"
        class="fav"
        type="button"
        :aria-label="favorited ? `取消收藏 ${listing.title}` : `收藏 ${listing.title}`"
        :class="{ 'is-on': favorited }"
        @click.prevent.stop="emit('toggle-favorite', listing)"
      >
        {{ favorited ? '已收藏' : '收藏' }}
      </button>
    </div>
    <div class="card-body">
      <h3 class="card-title">{{ listing.title }}</h3>
      <p class="card-meta">{{ meta }}</p>
      <p v-if="listing.tags.length" class="card-tags">
        <span v-for="tag in listing.tags" :key="tag" class="tag">{{ tag }}</span>
      </p>
      <p class="card-foot">
        <span class="when">{{ listing.published_label || '在租' }}</span>
        <span class="price"><b>{{ money(listing.rent) }}</b> 元/月</span>
      </p>
    </div>
  </router-link>
</template>
