<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

import { isUnauthorizedError } from '@/api/errors'
import { usePortalApi } from '@/api/injection'
import type { PortalAttachment } from '@/api/types'

const props = defineProps<{ projectCode: string; reportId: number; attachments: PortalAttachment[] }>()
const emit = defineEmits<{ unauthorized: [] }>()
const api = usePortalApi()
const urls = ref<Record<number, { url: string; type: string }>>({})
const errors = ref<Record<number, boolean>>({})
let generation = 0
function release() {
  for (const item of Object.values(urls.value)) URL.revokeObjectURL(item.url)
  urls.value = {}
}
async function load(item: PortalAttachment, ticket = generation) {
  errors.value[item.id] = false
  try {
    if (!api.getReportAttachment) throw new Error('Attachments unavailable')
    const blob = await api.getReportAttachment(props.projectCode, props.reportId, item.id)
    if (ticket !== generation) return
    if (urls.value[item.id]) URL.revokeObjectURL(urls.value[item.id]!.url)
    urls.value[item.id] = { url: URL.createObjectURL(blob), type: blob.type }
  } catch (error) {
    if (ticket !== generation) return
    if (isUnauthorizedError(error)) emit('unauthorized')
    else errors.value[item.id] = true
  }
}
watch(() => [props.projectCode, props.reportId, props.attachments] as const, () => {
  ++generation
  release()
  errors.value = {}
  for (const item of props.attachments) void load(item)
}, { immediate: true })
onBeforeUnmount(() => { ++generation; release() })
</script>

<template>
  <section v-if="attachments.length" class="panel attachment-panel" aria-label="附件">
    <h2>附件</h2>
    <figure v-for="item in attachments" :key="item.id">
      <template v-if="urls[item.id]">
        <video v-if="urls[item.id]!.type.startsWith('video/')" :src="urls[item.id]!.url" controls preload="metadata" :aria-label="item.name" />
        <audio v-else-if="urls[item.id]!.type.startsWith('audio/')" :src="urls[item.id]!.url" controls preload="metadata" :aria-label="item.name" />
        <img v-else-if="urls[item.id]!.type.startsWith('image/')" :src="urls[item.id]!.url" :alt="item.name" />
        <figcaption><a :href="urls[item.id]!.url" :download="item.name">{{ item.name }}</a> · {{ Math.ceil(item.size / 1024) }} KB</figcaption>
      </template>
      <button v-else-if="errors[item.id]" type="button" @click="load(item)">{{ item.name }} 加载失败，重试</button>
      <p v-else role="status">正在加载 {{ item.name }}…</p>
    </figure>
  </section>
</template>

<style scoped>
.attachment-panel { padding: 20px; min-width: 0; }
h2 { margin: 0 0 16px; font-size: 16px; }
figure { margin: 0 0 20px; }
video, img { display: block; width: 100%; max-height: 60vh; object-fit: contain; }
audio { display: block; width: 100%; }
figcaption { margin-top: 8px; overflow-wrap: anywhere; }
</style>
