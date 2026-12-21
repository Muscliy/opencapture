<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import PortalIcon from './PortalIcon.vue'

const props = withDefaults(
  defineProps<{
    projectCode: string
    loading: boolean
    error: string | null
    demoAccessKey?: string | null
  }>(),
  { demoAccessKey: null },
)

const emit = defineEmits<{ submit: [accessKey: string]; 'clear-error': [] }>()

const keyInput = ref('')
const showKey = ref(false)
const localError = ref<string | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)

const displayError = computed(() => localError.value ?? props.error ?? null)

watch(keyInput, () => {
  if (localError.value) {
    localError.value = null
  }
  if (props.error) {
    emit('clear-error')
  }
})

watch(
  () => props.projectCode,
  () => {
    keyInput.value = ''
    showKey.value = false
    localError.value = null
  },
)

onMounted(() => {
  void nextTick(() => inputRef.value?.focus())
})

function submit(): void {
  if (props.loading) return
  const trimmed = keyInput.value.trim()
  if (!trimmed) {
    localError.value = '请输入访问密钥'
    inputRef.value?.focus()
    return
  }
  localError.value = null
  emit('submit', trimmed)
}

function fillDemoKey(): void {
  if (!props.demoAccessKey) return
  keyInput.value = props.demoAccessKey
  localError.value = null
  inputRef.value?.focus()
}
</script>

<template>
  <div class="access-view">
    <div class="access-view__card panel">
      <header class="access-view__brand">
        <span class="access-view__mark"><PortalIcon name="bug" :size="22" /></span>
        <div>
          <p class="access-view__product">泰源合 客户门户</p>
          <h1>输入项目访问密钥</h1>
        </div>
      </header>

      <div class="access-view__project">
        <span>项目代号 <code>{{ projectCode }}</code></span>
        <RouterLink class="access-view__change-project" :to="{ name: 'missing-link' }">更换项目</RouterLink>
      </div>

      <form class="access-form" novalidate @submit.prevent="submit">
        <div class="form-field">
          <label for="portal-access-key">访问密钥</label>
          <div class="key-input" :class="{ 'key-input--error': Boolean(displayError) }">
            <span class="key-input__icon"><PortalIcon name="lock" :size="16" /></span>
            <input
              id="portal-access-key"
              ref="inputRef"
              v-model="keyInput"
              :type="showKey ? 'text' : 'password'"
              name="portal-access-key"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="请输入本项目共用密钥"
              :disabled="loading"
              :aria-invalid="displayError ? 'true' : undefined"
              :aria-describedby="displayError ? 'portal-access-error' : undefined"
            />
            <button
              type="button"
              class="key-input__toggle"
              :aria-label="showKey ? '隐藏访问密钥' : '显示访问密钥'"
              :aria-pressed="showKey"
              :disabled="loading"
              @click="showKey = !showKey"
            >
              <PortalIcon :name="showKey ? 'eye-off' : 'eye'" :size="18" />
            </button>
          </div>
          <p v-if="displayError" id="portal-access-error" class="form-error" role="alert">
            {{ displayError }}
          </p>
        </div>

        <button type="submit" class="button button--primary access-form__submit" :disabled="loading">
          {{ loading ? '正在验证…' : '进入门户' }}
        </button>
      </form>

      <div v-if="demoAccessKey" class="demo-hint">
        <div class="demo-hint__text">
          <span class="demo-hint__label">本地模拟密钥</span>
          <code>{{ demoAccessKey }}</code>
        </div>
        <button type="button" class="button button--secondary button--sm" :disabled="loading" @click="fillDemoKey">
          填入
        </button>
      </div>

      <p class="access-view__note">首次验证后本设备将记住本项目登录；共用密钥不会保存在浏览器存储中。</p>
    </div>
  </div>
</template>

<style scoped>
.access-view {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  min-height: calc(100vh - 140px);
  padding: var(--space-8) var(--space-4);
  background:
    radial-gradient(circle at 15% 10%, var(--color-bg-accent), transparent 45%),
    var(--color-bg);
}

.access-view__card {
  width: 100%;
  max-width: 440px;
  padding: var(--space-7);
  box-shadow: var(--shadow-md);
  animation: fade-up 220ms ease both;
}

.access-view__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
}

.access-view__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.access-view__product {
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.access-view__brand h1 {
  font-size: 22px;
}

.access-view__project {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font-size: 13px;
}

.access-view__project code {
  overflow-wrap: anywhere;
  color: var(--color-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
}

.access-view__change-project {
  flex: none;
  color: var(--color-primary);
  text-decoration: underline;
}

.access-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.form-field label {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.key-input {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 46px;
  padding: 0 var(--space-2) 0 var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.key-input:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-focus-ring);
}

.key-input--error {
  border-color: var(--color-danger);
}

.key-input__icon {
  color: var(--color-text-muted);
}

.key-input input {
  flex: 1;
  min-width: 0;
  height: 44px;
  border: none;
  outline: none;
  background: transparent;
  font-size: 15px;
}

.key-input input:focus-visible {
  outline: none;
}

.key-input__toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 38px;
  height: 38px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
}

.key-input__toggle:hover:not(:disabled) {
  background: var(--color-neutral-soft);
  color: var(--color-text);
}

.form-error {
  color: var(--color-danger);
  font-size: 13px;
}

.access-form__submit {
  width: 100%;
  min-height: 46px;
}

.demo-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-5);
  padding: var(--space-3) var(--space-4);
  border: 1px dashed var(--color-warning-border);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
}

.demo-hint__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.demo-hint__label {
  color: var(--color-warning);
  font-size: 12px;
  font-weight: 600;
}

.demo-hint code {
  overflow: hidden;
  color: var(--color-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.access-view__note {
  margin-top: var(--space-5);
  color: var(--color-text-muted);
  font-size: 12px;
  text-align: center;
}

@media (max-width: 480px) {
  .access-view {
    padding: var(--space-5) var(--space-3);
  }

  .access-view__card {
    padding: var(--space-6) var(--space-5);
  }
}
</style>
