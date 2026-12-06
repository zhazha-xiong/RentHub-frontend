<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { listingApi, orderApi } from '@/api'
import { ApiError } from '@/api/http'
import type { ListingDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { money, tomorrow } from '@/utils/format'

/**
 * 确认订单 —— 结构沿用 v2 booking.html：
 *   .crumbs → h1 → .form（左：房源 .order 卡 + 租约信息 .grid2；右：.summary 金额明细）
 */
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const listing = ref<ListingDetail | null>(null)
const loading = ref(true)
const submitting = ref(false)

const form = reactive({ months: 12, check_in_date: tomorrow(), guests: 2, phone: '', note: '' })
const fieldErrors = reactive<Record<string, string>>({})

const minCheckInDate = computed(() => {
  const nextDay = tomorrow()
  const avail = listing.value?.spec.available_date
  return avail && avail > nextDay ? avail : nextDay
})

const maxCheckInDate = computed(() => {
  const d = new Date(Date.now() + 90 * 24 * 3600 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
})

const rent = computed(() => listing.value?.rent ?? 0)
const deposit = computed(() => listing.value?.price.deposit ?? 0)
/**
 * 服务费：文档 4.2 / 5.1 明确「price.service_fee 是单月服务费，与租期无关」，
 * 下单时后端也只是 `rent × 费率`（一次性，不乘月数）。所以这里直接用后端给的金额，
 * 不再用 rate × months 自己算（旧实现乘了月数，12 个月时会多算 12 倍）。
 */
const serviceFee = computed(() => listing.value?.price.service_fee ?? 0)
const total = computed(() => rent.value * form.months + deposit.value + serviceFee.value)

/** 后端接受 1~24 个月；v2 的选项就是 3/6/12/24，这里补全 1 个月的短租 */
const monthOptions = [1, 3, 6, 12, 24]

/** 房源那一行的 meta，顺序与 v2 一致：区域 · 面积 · 朝向 · 楼层 · 装修 */
const listingMeta = computed(() => {
  const d = listing.value
  if (!d) return ''
  return [d.region_name, `${d.area}㎡`, d.spec.orientation, d.floor_desc, d.spec.decoration].filter(Boolean).join(' · ')
})

onMounted(async () => {
  try {
    listing.value = await listingApi.detail(String(route.params.id))
    form.check_in_date = minCheckInDate.value
    if (auth.user?.phone && !form.phone) {
      form.phone = auth.user.phone
    }
    const minLease = listing.value.spec.min_lease_months ?? 1
    if (form.months < minLease) {
      form.months = monthOptions.find((m) => m >= minLease) ?? minLease
    }
  } catch (err) {
    message.error((err as Error).message)
  } finally {
    loading.value = false
  }
})

function clearFieldError(key: string) {
  delete fieldErrors[key]
}

function validateBeforeSubmit(): boolean {
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]

  const minLease = listing.value?.spec.min_lease_months ?? 1
  if (!form.months || form.months < minLease) {
    fieldErrors.months = `该房源最短起租 ${minLease} 个月`
  }

  if (!form.check_in_date) {
    fieldErrors.check_in_date = '请选择入住日期'
  } else if (form.check_in_date < minCheckInDate.value) {
    fieldErrors.check_in_date = `入住日期最早可选 ${minCheckInDate.value}（预约需至少提前一天）`
  } else if (form.check_in_date > maxCheckInDate.value) {
    fieldErrors.check_in_date = `入住日期最晚不超过 90 天内（${maxCheckInDate.value}）`
  }

  const guests = Number(form.guests)
  if (!Number.isInteger(guests) || guests < 1 || guests > 6) {
    fieldErrors.guests = '入住人数请填写 1 ~ 6 之间的整数'
  }

  const finalPhone = form.phone.trim() || auth.user?.phone?.trim() || ''
  if (!finalPhone) {
    fieldErrors.phone = '请填写联系手机号，便于商家确认租约'
  } else if (!/^1\d{10}$|^\+?\d[\d-]{6,18}$/.test(finalPhone)) {
    fieldErrors.phone = '请输入正确的 11 位手机号码'
  }

  const firstReason = Object.values(fieldErrors)[0]
  if (firstReason) {
    message.warning(firstReason)
    return false
  }
  return true
}

async function submit() {
  if (!listing.value) return
  if (!validateBeforeSubmit()) return
  submitting.value = true
  try {
    const order = await orderApi.create({
      listing_id: listing.value.id,
      months: form.months,
      check_in_date: form.check_in_date,
      guests: form.guests,
      phone: form.phone.trim() || auth.user?.phone?.trim() || undefined,
      note: form.note.trim() || undefined,
    })
    message.success(`订单已提交：${order.order_no}`)
    await router.replace(`/orders/${order.id}`)
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.fieldErrors.check_in_date) fieldErrors.check_in_date = err.fieldErrors.check_in_date
      if (err.fieldErrors.months) fieldErrors.months = err.fieldErrors.months
      if (err.fieldErrors.occupant_count) fieldErrors.guests = err.fieldErrors.occupant_count
      if (err.fieldErrors.contact_phone) fieldErrors.phone = err.fieldErrors.contact_phone
    }
    message.error((err as Error).message)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div>
    <p v-if="listing" class="crumbs">
      <router-link to="/">找房</router-link><span>/</span>
      <router-link :to="`/listings/${listing.id}`">{{ listing.title }}</router-link><span>/</span>确认订单
    </p>
    <h1>确认订单</h1>

    <p v-if="loading" class="loading-hint">正在加载房源…</p>
    <p v-else-if="!listing" class="empty">房源不存在或已下架，<router-link to="/">回到列表</router-link></p>

    <div v-else class="form">
      <div>
        <div class="fieldset">
          <h2>房源</h2>
          <div class="order">
            <div class="body">
              <img :src="listing.images[0]" :alt="listing.title" loading="lazy" />
              <div>
                <p class="t">{{ listing.title }}</p>
                <p class="m">{{ listingMeta }}</p>
                <p class="m">
                  商家：{{ listing.merchant.name }} · {{ listing.merchant.verified ? '资质已认证' : '资质未认证' }}
                </p>
              </div>
              <div class="amt">
                <b>{{ money(rent) }}</b>
                <p>押金 {{ money(deposit) }} 元</p>
              </div>
            </div>
          </div>
        </div>

        <div class="fieldset">
          <h2>租约信息</h2>
          <div class="grid2">
            <div class="field" :class="{ 'has-error': fieldErrors.months }">
              <label for="months">租期</label>
              <select id="months" v-model.number="form.months" @change="clearFieldError('months')">
                <option v-for="m in monthOptions" :key="m" :value="m" :disabled="m < (listing.spec.min_lease_months || 1)">
                  {{ m }} 个月{{ m < (listing.spec.min_lease_months || 1) ? '（低于起租期）' : '' }}
                </option>
              </select>
              <p v-if="fieldErrors.months" class="field-error">{{ fieldErrors.months }}</p>
            </div>
            <div class="field" :class="{ 'has-error': fieldErrors.check_in_date }">
              <label for="date">入住日期</label>
              <input
                id="date"
                v-model="form.check_in_date"
                type="date"
                :min="minCheckInDate"
                :max="maxCheckInDate"
                @input="clearFieldError('check_in_date')"
              />
              <p v-if="fieldErrors.check_in_date" class="field-error">{{ fieldErrors.check_in_date }}</p>
            </div>
            <div class="field" :class="{ 'has-error': fieldErrors.guests }">
              <label for="guests">入住人数</label>
              <input id="guests" v-model.number="form.guests" type="number" min="1" max="6" @input="clearFieldError('guests')" />
              <p v-if="fieldErrors.guests" class="field-error">{{ fieldErrors.guests }}</p>
            </div>
            <div class="field" :class="{ 'has-error': fieldErrors.phone }">
              <label for="phone">联系方式</label>
              <input
                id="phone"
                v-model="form.phone"
                type="tel"
                maxlength="20"
                placeholder="请输入 11 位手机号，便于商家联系"
                @input="clearFieldError('phone')"
              />
              <p v-if="fieldErrors.phone" class="field-error">{{ fieldErrors.phone }}</p>
            </div>
            <div class="field wide">
              <label for="note">备注（选填）</label>
              <textarea id="note" v-model="form.note" rows="3" maxlength="200" placeholder="例如：希望能留一个书桌位，周末看房" />
            </div>
          </div>
          <p class="hint">可选最早入住日期为 {{ minCheckInDate }}，最短租期 {{ listing.spec.min_lease_months || 1 }} 个月。</p>
        </div>

        <p class="hint">订单提交后房源会锁定，商家在 24 小时内确认；未确认前你可以随时取消，款项原路退回。</p>
      </div>

      <aside class="summary">
        <h2>金额明细</h2>
        <div class="row"><span>月租 {{ money(rent) }} × {{ form.months }} 个月</span><b>{{ money(rent * form.months) }}</b></div>
        <div class="row"><span>押金</span><b>{{ money(deposit) }}</b></div>
        <div class="row"><span>服务费（月租 × 费率，一次性）</span><b>{{ money(serviceFee) }}</b></div>
        <div class="total"><span>应付总额</span><b>{{ money(total) }}</b></div>
        <button class="btn" type="button" :disabled="submitting" @click="submit">
          {{ submitting ? '提交中…' : '提交订单' }}
        </button>
        <p class="fine">提交后可在「我的订单」里模拟支付、取消或查看状态流水。演示环境不接真实支付。</p>
      </aside>
    </div>
  </div>
</template>
