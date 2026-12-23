<script setup lang="ts">
import { computed } from 'vue'

export type PortalIconName =
  | 'home'
  | 'menu'
  | 'bug'
  | 'request'
  | 'flow'
  | 'book'
  | 'report'
  | 'arrow-left'
  | 'arrow-right'
  | 'refresh'
  | 'close'
  | 'play'
  | 'image'
  | 'expand'
  | 'lock'
  | 'check'
  | 'alert'
  | 'clock'
  | 'eye'
  | 'eye-off'
  | 'user'
  | 'wrench'

const ICON_PATHS: Record<PortalIconName, readonly string[]> = {
  home: ['M3 10.5 12 3l9 7.5', 'M5 9.5V21h14V9.5', 'M9 21v-6h6v6'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  bug: [
    'M8 2l1.9 1.9',
    'M14.1 3.9L16 2',
    'M9 7.1V6a3 3 0 0 1 6 0v1.1',
    'M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6Z',
    'M12 11v9',
    'M4 5c0 1.7 1.6 3 3.5 3.2',
    'M20 5c0 1.7-1.6 3-3.5 3.2',
    'M2 13h4',
    'M18 13h4',
    'M5 21c0-2 1.7-3.7 3.8-3.9',
    'M19 21c0-2-1.7-3.7-3.8-3.9',
  ],
  request: [
    'M9 18h6',
    'M10 22h4',
    'M15.1 14c.2-1 .7-1.7 1.4-2.5A4.7 4.7 0 0 0 18 8a6 6 0 0 0-12 0c0 1 .2 2.2 1.5 3.5.8.8 1.2 1.5 1.4 2.5',
  ],
  book: ['M12 6v14', 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1', 'M12 6c3-2 6-2 9-1v14c-3-1-6-1-9 1'],
  flow: [
    'M6 3v12',
    'M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    'M18 9a9 9 0 0 1-9 9',
  ],
  report: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z', 'M14 2v6h6', 'M8 13h8', 'M8 17h5'],
  'arrow-left': ['M19 12H5', 'M12 19l-7-7 7-7'],
  'arrow-right': ['M5 12h14', 'M12 5l7 7-7 7'],
  refresh: ['M21 12a9 9 0 1 1-2.6-6.4', 'M21 3v6h-6'],
  close: ['M18 6L6 18', 'M6 6l12 12'],
  play: ['M9 5v14l11-7Z'],
  image: ['M3 4h18v16H3Z', 'M3 15l5-5 4 4 3-3 6 6', 'M16 8h.1'],
  expand: ['M9 3H3v6', 'M15 3h6v6', 'M3 15v6h6', 'M21 15v6h-6'],
  lock: ['M5 11h14v10H5Z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  check: ['M20 6L9 17l-5-5'],
  alert: [
    'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
    'M12 9v4',
    'M12 17h.01',
  ],
  clock: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 7v5l3 2'],
  eye: ['M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  'eye-off': [
    'M3 3l18 18',
    'M10.6 5.2A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18.5 18.5 0 0 1-3.2 4.1',
    'M6.6 6.7C3.2 9 1 12 1 12s4 7 11 7c1.6 0 3-.3 4.3-.9',
    'M9.9 9.9a3 3 0 0 0 4.2 4.2',
  ],
  user: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  wrench: [
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z',
  ],
}

const props = withDefaults(defineProps<{ name: PortalIconName; size?: number }>(), { size: 20 })

const paths = computed(() => ICON_PATHS[props.name])
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(d, index) in paths" :key="index" :d="d" />
  </svg>
</template>
