<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { usePortalApi } from '@/api/injection'
import type { PortalTutorial, PortalTutorialStep, PortalTutorialSummary } from '@/api/types'

const api = usePortalApi()
const route = useRoute()
const projectCode = computed(() => String(route.params.projectCode))
const tutorialId = computed(() => Number(route.params.tutorialId) || null)
const keyword = ref('')
const query = ref('')
const page = ref(1)
const records = ref<PortalTutorialSummary[]>([])
const hasMore = ref(false)
const detail = ref<PortalTutorial>()
const listLoading = ref(false)
const detailLoading = ref(false)
const listError = ref(false)
const detailError = ref(false)
const media = ref<Record<number, { url?: string; busy?: boolean; error?: boolean }>>({})
let mediaRevision = 0

function search() {
  page.value = 1
  query.value = keyword.value.trim()
}

function clearMedia() {
  mediaRevision++
  for (const { url } of Object.values(media.value)) if (url) URL.revokeObjectURL(url)
  media.value = {}
}

watch(projectCode, () => {
  keyword.value = ''
  search()
})
watch([projectCode, query, page], async ([code, term, selectedPage], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  records.value = []
  listError.value = false
  hasMore.value = false
  listLoading.value = true
  try {
    const result = await api.listTutorials?.(code, term, selectedPage)
    if (!current || !result) return
    records.value = result.tutorials
    hasMore.value = result.has_more
  } catch {
    if (current) listError.value = true
  } finally {
    if (current) listLoading.value = false
  }
}, { immediate: true })

watch([projectCode, tutorialId], async ([code, id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  clearMedia()
  detail.value = undefined
  detailError.value = false
  detailLoading.value = !!id
  if (!id) return
  try {
    const result = await api.getTutorial?.(code, id)
    if (current) {
      detail.value = result
      detailError.value = !result
    }
  } catch {
    if (current) detailError.value = true
  } finally {
    if (current) detailLoading.value = false
  }
}, { immediate: true })

async function openMedia(step: PortalTutorialStep) {
  const id = tutorialId.value
  if (!id || !api.getTutorialMedia || media.value[step.id]?.busy || media.value[step.id]?.url) return
  const revision = mediaRevision
  media.value[step.id] = { busy: true }
  try {
    const blob = await api.getTutorialMedia(projectCode.value, id, step.id)
    if (revision === mediaRevision) media.value[step.id] = { url: URL.createObjectURL(blob) }
  } catch {
    if (revision === mediaRevision) media.value[step.id] = { error: true }
  }
}

onBeforeUnmount(clearMedia)
</script>

<template>
  <section class="tutorials">
    <header class="tutorials__header">
      <h1>使用教程</h1>
      <RouterLink v-if="tutorialId" class="button button--secondary" :to="{ name: 'portal-tutorials', params: { projectCode, tutorialId: '' } }">
        返回教程列表
      </RouterLink>
      <form v-else class="tutorials__search" role="search" @submit.prevent="search">
        <input v-model="keyword" type="search" aria-label="搜索教程" placeholder="搜索功能或操作步骤" maxlength="120">
        <button class="button button--primary" type="submit">搜索</button>
      </form>
    </header>
    <template v-if="tutorialId">
      <p v-if="detailLoading" role="status">正在加载教程…</p>
      <p v-else-if="detailError" role="alert">无法读取这个教程，请返回列表。</p>
      <article v-else-if="detail" class="tutorials__detail">
        <h2>{{ detail.title }}</h2>
        <p v-if="detail.summary" class="tutorials__text">{{ detail.summary }}</p>
        <ol class="tutorials__steps">
          <li v-for="step in detail.steps" :key="step.id">
            <h3>{{ step.title }}</h3>
            <p v-if="step.body" class="tutorials__text">{{ step.body }}</p>
            <template v-if="step.media_type">
              <template v-if="media[step.id]?.url">
                <video v-if="step.media_type.startsWith('video/')" :src="media[step.id]?.url" controls preload="metadata" :aria-label="step.media_name || step.title" />
                <a v-else :href="media[step.id]?.url" target="_blank" rel="noopener">
                  <img :src="media[step.id]?.url" :alt="step.media_name || step.title">
                </a>
              </template>
              <button v-else class="button button--secondary" type="button" :disabled="media[step.id]?.busy" @click="openMedia(step)">
                {{ media[step.id]?.busy ? '正在加载…' : step.media_type.startsWith('video/') ? '查看视频' : '查看图片' }}
              </button>
              <p v-if="media[step.id]?.error" role="alert">媒体加载失败，请重试。</p>
            </template>
          </li>
        </ol>
      </article>
    </template>
    <template v-else>
      <p v-if="listLoading" role="status">正在加载教程…</p>
      <p v-else-if="listError" role="alert">教程暂时无法加载，请刷新后重试。</p>
      <p v-else-if="!records.length">{{ query ? '没有找到匹配的教程。' : '当前项目暂无已发布的教程。' }}</p>
      <template v-else>
        <ul class="tutorials__results">
          <li v-for="tutorial in records" :key="tutorial.id">
            <RouterLink :to="{ name: 'portal-tutorials', params: { projectCode, tutorialId: tutorial.id } }">
              <strong>{{ tutorial.title }}</strong>
              <span v-if="tutorial.summary">{{ tutorial.summary }}</span>
            </RouterLink>
          </li>
        </ul>
        <nav v-if="page > 1 || hasMore" class="tutorials__pagination" aria-label="教程分页">
          <button type="button" class="button button--secondary" :disabled="page === 1" @click="page--">上一页</button>
          <span>第 {{ page }} 页</span>
          <button type="button" class="button button--secondary" :disabled="!hasMore" @click="page++">下一页</button>
        </nav>
      </template>
    </template>
  </section>
</template>

<style scoped>
.tutorials { display: grid; gap: 16px; }
.tutorials__header, .tutorials__search, .tutorials__pagination { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.tutorials__header { justify-content: space-between; }
.tutorials h1, .tutorials h2, .tutorials h3, .tutorials p { margin: 0; }
.tutorials__search input { min-width: min(100%, 220px); padding: 9px 12px; border: 1px solid var(--color-border); border-radius: 8px; font: inherit; }
.tutorials__results { padding: 0; margin: 0; list-style: none; display: grid; gap: 10px; }
.tutorials__results a, .tutorials__detail { display: block; padding: 18px; border: 1px solid var(--color-border); border-radius: 10px; background: var(--color-surface); }
.tutorials__results a { text-decoration: none; }
.tutorials__results span { display: block; margin-top: 4px; }
.tutorials__detail, .tutorials__steps li { display: grid; gap: 10px; justify-items: start; }
.tutorials__steps { padding-inline-start: 24px; margin: 0; width: 100%; }
.tutorials__steps li { display: list-item; margin: 14px 0; }
.tutorials__steps li > * + * { margin-top: 8px; }
.tutorials__text { white-space: pre-wrap; overflow-wrap: anywhere; }
.tutorials video, .tutorials img { display: block; width: auto; max-width: 100%; max-height: 520px; border-radius: 6px; }
</style>
