<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { ACCEPTOR_NAME_MAX_LENGTH, REOPEN_REASON_MAX_LENGTH } from '@/api/types'
import PortalIcon from './PortalIcon.vue'

const props = defineProps<{
  open: boolean
  loading: boolean
  error: string | null
  mode?: 'close' | 'reopen'
}>()

const emit = defineEmits<{ close: []; confirm: [acceptorName: string]; 'clear-error': [] }>()

const acceptorName = ref('')
const localError = ref<string | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)

const titleId = 'acceptance-dialog-title'
const noteId = 'acceptance-dialog-note'
const errorId = 'acceptance-dialog-error'
const reopening = computed(() => props.mode === 'reopen')
const fieldId = computed(() => reopening.value ? 'reopen-reason' : 'acceptor-name')
const fieldLabel = computed(() => reopening.value ? '重新打开原因' : '验收人姓名')
const maxLength = computed(() => reopening.value ? REOPEN_REASON_MAX_LENGTH : ACCEPTOR_NAME_MAX_LENGTH)
const displayError = computed(() => localError.value ?? props.error ?? null)
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let returnFocusElement: HTMLElement | null = null
let previousBodyOverflow = ''
let bodyScrollLocked = false

function lockBodyScroll(): void {
  if (typeof document === 'undefined' || bodyScrollLocked) return
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  bodyScrollLocked = true
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined' || !bodyScrollLocked) return
  document.body.style.overflow = previousBodyOverflow
  bodyScrollLocked = false
}

function getFocusableElements(): HTMLElement[] {
  const panel = panelRef.value
  if (!panel) return []
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
}

function focusFallback(): void {
  if (typeof document === 'undefined') return
  document.querySelector<HTMLElement>('main')?.focus()
}

function handleOpen(): void {
  const active = typeof document !== 'undefined' ? document.activeElement : null
  returnFocusElement =
    active instanceof HTMLElement && active !== document.body && active !== document.documentElement
      ? active
      : null
  acceptorName.value = ''
  localError.value = null
  lockBodyScroll()
  void nextTick(() => {
    inputRef.value?.focus()
  })
}

function handleClose(): void {
  unlockBodyScroll()
  const target = returnFocusElement
  returnFocusElement = null
  void nextTick(() => {
    if (target && target.isConnected) {
      target.focus()
    } else {
      focusFallback()
    }
  })
}

watch(
  () => props.open,
  (open, previous) => {
    if (open) {
      handleOpen()
      syncKeydownListener(true)
    } else if (previous) {
      syncKeydownListener(false)
      handleClose()
    }
  },
  { immediate: true },
)

watch(acceptorName, () => {
  if (localError.value) {
    localError.value = null
  }
  if (props.error) {
    emit('clear-error')
  }
})

function requestClose(): void {
  if (!props.loading) {
    emit('close')
  }
}

function submit(): void {
  if (props.loading) return
  const trimmed = acceptorName.value.trim()
  if (!trimmed) {
    localError.value = `请填写${fieldLabel.value}`
    inputRef.value?.focus()
    return
  }
  if (trimmed.length > maxLength.value) {
    localError.value = `${fieldLabel.value}不能超过 ${maxLength.value} 个字符`
    return
  }
  localError.value = null
  emit('confirm', trimmed)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    requestClose()
    return
  }
  if (event.key !== 'Tab') return
  const panel = panelRef.value
  if (!panel) return
  const focusable = getFocusableElements()
  if (focusable.length === 0) {
    event.preventDefault()
    panel.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first || !last) {
    event.preventDefault()
    return
  }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  if (!active || !panel.contains(active)) {
    event.preventDefault()
    first.focus()
    return
  }
  if (event.shiftKey) {
    if (active === first) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last) {
    event.preventDefault()
    first.focus()
  }
}

function syncKeydownListener(active: boolean): void {
  if (typeof window === 'undefined') return
  if (active) {
    window.addEventListener('keydown', onKeydown)
  } else {
    window.removeEventListener('keydown', onKeydown)
  }
}

onBeforeUnmount(() => {
  syncKeydownListener(false)
  unlockBodyScroll()
})
</script>

<template>
  <div v-if="open" class="dialog-backdrop" @click.self="requestClose">
    <div
      ref="panelRef"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="noteId"
      tabindex="-1"
    >
      <header class="dialog-header">
        <h2 :id="titleId">{{ reopening ? '重新打开' : '验收通过' }}</h2>
        <button type="button" class="icon-button" aria-label="关闭" :disabled="loading" @click="requestClose">
          <PortalIcon name="close" :size="18" />
        </button>
      </header>

      <form class="dialog-body" novalidate @submit.prevent="submit">
        <p :id="noteId" class="dialog-note">
          {{ reopening ? '填写需要继续处理的原因，提交后记录会回到处理队列。'
            : '确认后，OS 系统将自动关闭该记录，并保存验收人姓名与验收时间。' }}
        </p>

        <div class="form-field">
          <label :for="fieldId">{{ fieldLabel }}</label>
          <input
            :id="fieldId"
            ref="inputRef"
            v-model="acceptorName"
            type="text"
            :name="fieldId"
            :maxlength="maxLength"
            :autocomplete="reopening ? 'off' : 'name'"
            :placeholder="`请输入${fieldLabel}`"
            :disabled="loading"
            :aria-invalid="displayError ? 'true' : undefined"
            :aria-describedby="displayError ? errorId : undefined"
          />
          <p v-if="displayError" :id="errorId" class="form-error" role="alert">{{ displayError }}</p>
        </div>

        <div class="dialog-actions">
          <button type="button" class="button button--secondary" :disabled="loading" @click="requestClose">
            取消
          </button>
          <button type="submit" class="button button--primary" :disabled="loading">
            {{ loading ? '提交中…' : reopening ? '确认重新打开' : '确认验收通过' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  overflow-y: auto;
  padding: var(--space-4);
  background: var(--color-overlay);
  animation: fade-in 150ms ease both;
}

.dialog-panel {
  width: 100%;
  max-width: 460px;
  margin: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-lg);
  animation: fade-up 180ms ease both;
}

.dialog-panel:focus {
  outline: none;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-5) var(--space-6) 0;
}

.dialog-header h2 {
  font-size: 19px;
}

.dialog-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-4) var(--space-6) var(--space-6);
}

.dialog-note {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font-size: 13px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.form-field label {
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.form-field input {
  width: 100%;
  min-height: 44px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  font-size: 15px;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.form-field input:focus {
  border-color: var(--color-primary);
  outline: none;
  box-shadow: 0 0 0 3px var(--color-focus-ring);
}

.form-field input[aria-invalid='true'] {
  border-color: var(--color-danger);
}

.form-error {
  color: var(--color-danger);
  font-size: 13px;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (max-width: 480px) {
  .dialog-header {
    padding: var(--space-4) var(--space-4) 0;
  }

  .dialog-body {
    padding: var(--space-3) var(--space-4) var(--space-5);
  }

  .dialog-actions {
    flex-direction: column-reverse;
  }

  .dialog-actions .button {
    width: 100%;
  }
}
</style>
