<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { listingApi } from '@/api'
import { streamChat } from '@/api/sse'
import { ApiError } from '@/api/http'
import type { ListingCard, ListingDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useMetaStore } from '@/stores/meta'
import { money } from '@/utils/format'
import { renderMarkdown } from '@/utils/markdown'

interface Bubble {
  role: 'user' | 'assistant'
  text: string
  /** 用户从房源详情页发起提问时，随首条消息附带发送出去的房源卡片 */
  sentListing?: ListingDetail
  cards?: ListingCard[]
  options?: { group: string; items: { label: string; value: string }[] }
  conditions?: Record<string, unknown>
  streaming?: boolean
}

const auth = useAuthStore()
const meta = useMetaStore()
const route = useRoute()
const router = useRouter()

const input = ref('')
const sending = ref(false)
const sessionId = ref<number | null>(null)
const bubbles = ref<Bubble[]>([])
const listRef = ref<HTMLElement | null>(null)
const focusListing = ref<ListingDetail | null>(null)
const hasSentFocusCard = ref(false)
let activeAbort: AbortController | null = null

const listingId = route.query.listing_id ? Number(route.query.listing_id) : undefined

/** 右栏「本次候选」：取最近一条带卡片的助手消息（与 v2 的 .side 一致） */
const candidates = computed<ListingCard[]>(() => {
  for (let i = bubbles.value.length - 1; i >= 0; i--) {
    const cards = bubbles.value[i].cards
    if (cards?.length) return cards
  }
  return []
})

const SUGGESTIONS = [
  '沙河口 两室 3000 以内 有电梯',
  '高新园区 合租 1500 以内',
  '近地铁 两室 4000 以内',
  '中山区 三室 带车位',
]

/** v2 的对话是整页流（.chat min-height 640），所以滚 window，而不是给内部容器加滚动条 */
function scrollToBottom() {
  void nextTick(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  })
}

async function send(text?: string) {
  const content = (text ?? input.value).trim()
  if (!content || sending.value) return
  if (!auth.isLoggedIn) {
    void router.push({ path: '/login', query: { redirect: route.fullPath } })
    return
  }

  input.value = ''
  const attachCard = !hasSentFocusCard.value && focusListing.value ? focusListing.value : undefined
  if (attachCard) hasSentFocusCard.value = true
  bubbles.value.push({ role: 'user', text: content, sentListing: attachCard })
  bubbles.value.push({ role: 'assistant', text: '', streaming: true })
  /* 必须通过 bubbles.value[idx] 取响应式代理，直接改原始对象不会触发 Vue 逐字重渲染 */
  const reply = bubbles.value[bubbles.value.length - 1]
  sending.value = true
  scrollToBottom()

  activeAbort?.abort()
  const controller = new AbortController()
  activeAbort = controller
  const timeoutId = setTimeout(() => controller.abort(), 22000)

  try {
    const done = await streamChat(
      {
        session_id: sessionId.value ?? undefined,
        scene: 'find_house',
        message: content,
        listing_id: listingId,
      },
      {
        onDelta: (delta) => {
          reply.text += delta
          scrollToBottom()
        },
        onConditions: (conditions) => {
          reply.conditions = conditions
        },
        onOptions: (group, items) => {
          reply.options = { group, items }
        },
        onCards: (items) => {
          reply.cards = items
        },
        onError: (err) => {
          message.warning(err.message)
        },
      },
      controller.signal,
    )
    if (done?.session_id) {
      sessionId.value = done.session_id
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      message.warning('AI 响应超时，请稍后重试')
      if (!reply.text) reply.text = '（响应超时，请点击上方建议或重新发送重试）'
    } else {
      const apiErr = err as ApiError
      message.error(apiErr.message || '对话失败，请稍后重试')
      if (!reply.text) reply.text = '（本次回答失败，请重试）'
    }
  } finally {
    clearTimeout(timeoutId)
    if (activeAbort === controller) activeAbort = null
    reply.streaming = false
    sending.value = false
    scrollToBottom()
  }
}

function stopGenerating() {
  activeAbort?.abort()
}

function sendOption(group: string, opt: { label: string; value: string }) {
  const val = opt.value.includes('=') ? opt.value : `${group}=${opt.value}`
  void send(val)
}

function conditionText(cond?: Record<string, unknown>) {
  if (!cond) return ''
  const regionMap = new Map((meta.filters?.regions ?? []).map((r) => [r.code, r.name]))
  const parts: string[] = []
  const region = cond.region
  if (region) parts.push(`区域 ${regionMap.get(String(region)) ?? String(region)}`)
  const rooms = cond.rooms
  if (rooms) parts.push(`${rooms} 室`)
  const rentType = cond.rent_type ?? cond.rentType
  if (rentType) parts.push(rentType === 'shared' ? '合租' : '整租')
  const rentMin = cond.rent_min ?? cond.rentMin
  const rentMax = cond.rent_max ?? cond.rentMax
  if (rentMin && rentMax) parts.push(`预算 ${money(Number(rentMin))}–${money(Number(rentMax))} 元`)
  else if (rentMax) parts.push(`预算上限 ${money(Number(rentMax))} 元`)
  else if (rentMin) parts.push(`预算下限 ${money(Number(rentMin))} 元`)
  if (cond.has_elevator || cond.hasElevator) parts.push('有电梯')
  if (cond.near_metro || cond.nearMetro) parts.push('近地铁')
  if (cond.metro_line) parts.push(`${cond.metro_line} 号线`)
  if (cond.keyword) parts.push(`关键词「${cond.keyword}」`)
  return parts.join(' · ')
}

onMounted(async () => {
  void meta.ensure()
  if (listingId) {
    bubbles.value.push({ role: 'assistant', text: '我可以基于这套房源帮你比较同区域的租金与相似房源，直接问我就行。' })
    focusListing.value = await listingApi.detail(listingId).catch(() => null)
  } else {
    bubbles.value.push({
      role: 'assistant',
      text: '你好，我是找房助手。告诉我区域、预算、户型、是否要电梯，我会帮你筛选并在详情里做对比。',
    })
  }
  const initialQuery = typeof route.query.q === 'string' ? route.query.q.trim() : ''
  if (initialQuery) {
    await send(initialQuery)
  }
})

onBeforeUnmount(() => {
  activeAbort?.abort()
})
</script>

<template>
  <!-- 结构与 class 完全沿用 v2 agent.html：.head / .chatwrap(.chat + .side) / .thread / .msg / .composer -->
  <div>
    <p class="crumbs"><router-link to="/">找房</router-link><span>/</span>AI 找房</p>
    <div class="head">
      <div>
        <h1>AI 找房</h1>
      </div>
      <div class="right">
        <router-link class="btn ghost" to="/" style="display: inline-flex; align-items: center; text-decoration: none">回到列表</router-link>
      </div>
    </div>

    <div class="chatwrap">
      <div class="chat">
        <div ref="listRef" class="thread">
          <div v-for="(b, i) in bubbles" :key="i" class="msg" :class="b.role">
            <p class="who">
              <template v-if="b.role === 'user'"><span class="ava-u">{{ auth.initial || '我' }}</span></template>
              <template v-else><span class="ava-a">助</span>找房助手</template>
            </p>
            <router-link
              v-if="b.role === 'user' && b.sentListing"
              class="sent-listing-card"
              :to="`/listings/${b.sentListing.id}`"
            >
              <img :src="b.sentListing.cover || b.sentListing.images?.[0]" :alt="b.sentListing.title" />
              <div class="sent-listing-body">
                <div class="sent-listing-tag">已发送房源卡片</div>
                <p class="sent-listing-title">{{ b.sentListing.title }}</p>
                <p class="sent-listing-meta">
                  {{ b.sentListing.region_name }} · {{ b.sentListing.spec.rooms }}室{{ b.sentListing.spec.halls }}厅 · {{ b.sentListing.area }}㎡
                </p>
                <p class="sent-listing-price"><b>{{ money(b.sentListing.rent) }}</b> 元/月</p>
              </div>
            </router-link>
            <div class="bubble">
              <template v-if="b.role === 'user'">
                <div class="md-user">{{ b.text }}</div>
              </template>
              <template v-else>
                <span v-if="b.streaming && !b.text" class="ai-thinking">正在思考并检索房源…</span>
                <!-- renderMarkdown 先对源串做 HTML 实体转义再生成基础排版标签，无 XSS 风险 -->
                <div v-else class="md-body" v-html="renderMarkdown(b.text)" />
                <span v-if="b.streaming" class="stream-caret" aria-hidden="true">▍</span>
              </template>

              <p v-if="conditionText(b.conditions)" class="hint">
                已识别条件：{{ conditionText(b.conditions) }}
              </p>

              <div v-if="b.options" class="q">
                <button v-for="opt in b.options.items" :key="opt.value" type="button" :disabled="sending" @click="sendOption(b.options.group, opt)">
                  {{ opt.label }}
                </button>
                <button type="button" class="skip" :disabled="sending" @click="send('跳过这一步')">跳过</button>
              </div>

              <div v-if="b.cards?.length" class="mini">
                <router-link v-for="card in b.cards.slice(0, 3)" :key="card.id" :to="`/listings/${card.id}`">
                  <img :src="card.cover" :alt="card.title" loading="lazy" />
                  <div class="b">
                    <p class="t">{{ card.title }}</p>
                    <p class="p"><b>{{ money(card.rent) }}</b> 元/月</p>
                  </div>
                </router-link>
              </div>
            </div>

            <!-- 首条助手消息带 4 个建议问法（v2 的点选按钮就是 .q） -->
            <div v-if="i === 0 && !listingId" class="q">
              <button v-for="s in SUGGESTIONS" :key="s" type="button" :disabled="sending" @click="send(s)">{{ s }}</button>
            </div>
          </div>
        </div>

        <div v-if="focusListing && !hasSentFocusCard" class="composer-attachment">
          <img :src="focusListing.cover || focusListing.images?.[0]" :alt="focusListing.title" />
          <div class="composer-attachment-info">
            <span>即将发送房源卡片：<b>{{ focusListing.title }}</b></span>
            <em>{{ focusListing.region_name }} · {{ money(focusListing.rent) }} 元/月</em>
          </div>
        </div>
        <form class="composer" @submit.prevent="send()">
          <textarea
            v-model="input"
            aria-label="继续提问"
            placeholder="继续问，例如「这两套哪个更划算」"
            @keydown.enter.exact.prevent="send()"
          />
          <button v-if="sending" class="btn ghost send" type="button" @click="stopGenerating">停止</button>
          <button v-else class="btn send" type="submit">发送</button>
        </form>
        <p class="hint">Enter 发送 · Shift + Enter 换行 · 回答基于平台真实在架房源与租金统计</p>
      </div>

      <aside class="side">
        <div class="hd"><b>本次候选</b><span>{{ candidates.length }} 套</span></div>
        <router-link
          v-for="c in candidates"
          :key="c.id"
          class="result"
          :to="`/listings/${c.id}`"
          style="text-decoration: none; color: inherit"
        >
          <img :src="c.cover" :alt="c.title" loading="lazy" />
          <div>
            <p class="t">{{ c.title }}</p>
            <p class="m">{{ c.region_name }} · {{ c.area }}㎡ · {{ c.orientation_name || c.layout }}</p>
            <p class="p"><b>{{ money(c.rent) }}</b> 元/月</p>
          </div>
        </router-link>
        <p v-if="!candidates.length" class="hint">还没有候选，先告诉助手你的条件。</p>
        <p class="hint" style="margin-top: 12px">
          助手会结合多轮对话条件实时检索平台在架房源，点击候选卡片即可查看详情或直接预定。
        </p>
      </aside>
    </div>
  </div>
</template>
