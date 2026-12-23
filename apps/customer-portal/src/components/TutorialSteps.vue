<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'

import { usePortalApi } from '@/api/injection'
import type { PortalTutorialStep } from '@/api/types'
import PortalIcon from '@/components/PortalIcon.vue'

const props = defineProps<{ projectCode: string; tutorialId: number; steps: PortalTutorialStep[] }>()
const api = usePortalApi()
const titleId = useId()

interface Media {
  stepId: number
  imageId?: number
  name: string
  kind: 'video' | 'image'
}

const cards = computed(() => props.steps.map(step => {
  const media: Media[] = step.images.map(image => ({
    stepId: step.id, imageId: image.id, name: image.name, kind: 'image',
  }))
  if (step.media_type) {
    media.unshift({
      stepId: step.id,
      name: step.media_name || step.title,
      kind: step.media_type.startsWith('video/') ? 'video' : 'image',
    })
  }
  const images = media.filter(item => item.kind === 'image')
  return { ...step, media, cover: media[0], coverImage: images[0], imageCount: images.length }
}))

const grid = ref<HTMLOListElement>()
const dialog = ref<HTMLDialogElement>()
const preview = ref<(typeof cards.value)[number]>()
const selectedIndex = ref(0)
const selected = computed(() => preview.value?.media[selectedIndex.value])
const urls = ref<Record<string, string>>({})
const pending = new Map<string, Promise<string | undefined>>()
const loadError = ref(false)
const renderError = ref(false)
const selectedUrl = computed(() => selected.value && urls.value[mediaKey(selected.value)])
let observer: IntersectionObserver | undefined
let active = true

function mediaKey(item: Media) {
  return `${item.stepId}:${item.imageId ?? 'primary'}`
}

async function loadMedia(item: Media) {
  const key = mediaKey(item)
  if (urls.value[key]) return urls.value[key]
  const existing = pending.get(key)
  if (existing) return existing
  const request = (async () => {
    try {
      const blob = await api.getTutorialMedia?.(props.projectCode, props.tutorialId, item.stepId, item.imageId)
      if (active && blob) {
        urls.value[key] = URL.createObjectURL(blob)
        return urls.value[key]
      }
    } catch {
      // A thumbnail may fail silently. Opening it shows the preview error and retry action.
      return undefined
    }
  })()
  pending.set(key, request)
  try {
    return await request
  } finally {
    pending.delete(key)
  }
}

async function selectMedia(index: number) {
  selectedIndex.value = index
  loadError.value = false
  renderError.value = false
  const item = selected.value
  if (!item) return
  const url = await loadMedia(item)
  if (active && selected.value === item) loadError.value = !url
}

function openPreview(card: (typeof cards.value)[number], imagesOnly = false) {
  if (!dialog.value || dialog.value.open) return
  preview.value = card
  dialog.value.showModal()
  const index = imagesOnly ? card.media.findIndex(item => item.kind === 'image') : 0
  void selectMedia(index)
}

function closePreview() {
  dialog.value?.close()
  preview.value = undefined
}

onMounted(() => {
  const imageCovers = new Map(cards.value.map(card => [String(card.id), card.coverImage]))
  if (!imageCovers.size) return
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer?.unobserve(entry.target)
      const item = imageCovers.get(entry.target.getAttribute('data-step') ?? '')
      if (item) void loadMedia(item)
    }
  }, { rootMargin: '160px' })
  grid.value?.querySelectorAll('[data-step]').forEach(target => observer?.observe(target))
})

onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  closePreview()
  Object.values(urls.value).forEach(url => URL.revokeObjectURL(url))
})
</script>

<template>
  <ol ref="grid" class="tutorial-steps" aria-label="教程步骤">
    <li v-for="(card, index) in cards" :key="card.id" class="step-card">
      <button v-if="card.cover" type="button" class="step-cover"
              :class="{ 'step-cover--video': card.cover.kind === 'video' }"
              :data-step="card.coverImage ? card.id : undefined"
              :aria-label="`${card.cover.kind === 'video' ? '查看视频' : '查看图片'} · ${card.title}`"
              aria-haspopup="dialog" @click="openPreview(card)">
        <img v-if="card.coverImage && urls[mediaKey(card.coverImage)]"
             :src="urls[mediaKey(card.coverImage)]" :alt="card.coverImage.name">
        <span v-if="card.cover.kind === 'video'" class="step-cover__play"><PortalIcon name="play" :size="26" /></span>
        <PortalIcon v-else-if="!urls[mediaKey(card.cover)]" name="image" :size="28" />
        <span class="step-cover__type">{{ card.cover.kind === 'video' ? '视频' : '图片' }}</span>
        <span v-if="card.cover.kind === 'image'" class="step-cover__expand"><PortalIcon name="expand" :size="16" /></span>
      </button>
      <div class="step-copy">
        <h3>{{ index + 1 }}. {{ card.title }}</h3>
        <p v-if="card.body">{{ card.body }}</p>
        <small v-if="card.cover">{{ card.cover.name }}</small>
        <button v-if="card.imageCount > 1 || (card.imageCount && card.cover?.kind === 'video')"
                class="button button--secondary step-images" type="button" aria-haspopup="dialog"
                @click="openPreview(card, true)">{{ card.imageCount }} 张图片</button>
      </div>
    </li>
  </ol>

  <dialog ref="dialog" class="tutorial-preview" :aria-labelledby="titleId"
          @click.self="closePreview" @cancel.prevent="closePreview">
    <div class="tutorial-preview__panel">
      <header>
        <h2 :id="titleId">{{ preview?.title }}</h2>
        <button class="button button--secondary" type="button" aria-label="关闭预览" autofocus @click="closePreview">
          <PortalIcon name="close" />
        </button>
      </header>
      <div v-if="selected" class="tutorial-preview__media">
        <p v-if="renderError" role="alert">此文件无法预览。</p>
        <div v-else-if="loadError" class="tutorial-preview__error">
          <p role="alert">媒体加载失败。</p>
          <button class="button button--secondary" type="button" @click="selectMedia(selectedIndex)">重试</button>
        </div>
        <p v-else-if="!selectedUrl" role="status">正在加载…</p>
        <video v-else-if="selected.kind === 'video'" :key="selectedUrl" :src="selectedUrl"
               :aria-label="selected.name" controls autoplay playsinline @error="renderError = true" />
        <img v-else :key="selectedUrl" :src="selectedUrl" :alt="selected.name" @error="renderError = true">
      </div>
      <footer v-if="preview && preview.media.length > 1" aria-label="媒体切换">
        <button class="button button--secondary" type="button" :disabled="selectedIndex === 0"
                aria-label="上一个媒体" @click="selectMedia(selectedIndex - 1)"><PortalIcon name="arrow-left" /></button>
        <span role="status">{{ selectedIndex + 1 }} / {{ preview.media.length }}</span>
        <button class="button button--secondary" type="button" :disabled="selectedIndex === preview.media.length - 1"
                aria-label="下一个媒体" @click="selectMedia(selectedIndex + 1)"><PortalIcon name="arrow-right" /></button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.tutorial-steps {
  list-style: none;
  padding: 0;
  margin: 0;
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, max(220px, calc((100% - 48px) / 4))), 1fr));
  gap: 16px;
}
.step-card {
  min-width: 0;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 8px;
  background: var(--color-surface);
}
.step-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 0;
  border-radius: 6px;
  padding: 0;
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font: inherit;
  cursor: pointer;
}
.step-cover--video { background: linear-gradient(125deg, var(--color-text), var(--color-text-secondary)); }
.step-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.step-cover--video img { filter: brightness(.66); }
.step-cover:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.step-cover__play, .step-cover__expand { display: grid; place-items: center; }
.step-cover__play {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  color: var(--color-on-primary);
  background: var(--color-primary);
}
.step-cover__play :deep(svg) { fill: currentColor; }
.step-cover:hover .step-cover__play { background: var(--color-primary-hover); }
.step-cover__type, .step-cover__expand {
  position: absolute;
  border-radius: 4px;
  color: var(--color-on-primary);
  background: color-mix(in srgb, var(--color-text) 86%, transparent);
}
.step-cover__type { inset: 8px auto auto 8px; padding: 2px 6px; font-size: .75rem; }
.step-cover__expand { inset: auto 8px 8px auto; padding: 5px; }
.step-copy { display: grid; gap: 6px; justify-items: start; padding: 9px 4px 4px; overflow-wrap: anywhere; }
.step-copy h3, .step-copy p, .tutorial-preview h2, .tutorial-preview p { margin: 0; }
.step-copy h3 { font-size: 1rem; }
.step-copy p { white-space: pre-wrap; }
.step-copy small { color: var(--color-text-muted); }
.step-images { font-size: .85rem; min-height: 32px; padding: 4px 9px; }
.tutorial-preview {
  padding: 0;
  width: min(960px, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-surface);
  color: var(--color-text);
}
.tutorial-preview::backdrop { background: color-mix(in srgb, var(--color-text) 68%, transparent); }
.tutorial-preview__panel { display: grid; gap: 12px; padding: 14px; }
.tutorial-preview header, .tutorial-preview footer, .tutorial-preview__error {
  display: flex;
  align-items: center;
  gap: 12px;
}
.tutorial-preview header { justify-content: space-between; }
.tutorial-preview footer { justify-content: center; }
.tutorial-preview h2 { font-size: 1.1rem; overflow-wrap: anywhere; }
.tutorial-preview__media { display: grid; place-items: center; min-height: 100px; background: var(--color-surface-subtle); }
.tutorial-preview__media img, .tutorial-preview__media video {
  display: block;
  max-width: 100%;
  max-height: 72dvh;
  object-fit: contain;
}
</style>
