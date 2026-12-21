<script setup lang="ts">
import { computed, ref } from 'vue'

import PortalIcon from '@/components/PortalIcon.vue'
import { openExtensionOptions, requestServerPermission, type ExtensionGateState } from './runtime'

const props = defineProps<{ gate: ExtensionGateState }>()
const emit = defineEmits<{ retry: [] }>()

const busy = ref(false)
const actionError = ref<string | null>(null)

const isPermission = computed(() => props.gate.reason === 'permission')
const isUnavailable = computed(() => props.gate.reason === 'unavailable')
const errorText = computed(() => actionError.value ?? props.gate.errorMessage ?? null)

const heading = computed(() => {
  if (props.gate.reason === 'permission') return '授权访问服务器'
  if (props.gate.reason === 'unavailable') return '请在泰源合 Clipper 扩展中打开'
  if (props.gate.reason === 'error') return '门户无法启动'
  return '配置服务器地址'
})

const description = computed(() => {
  if (props.gate.reason === 'permission') {
    return `请授权扩展访问 ${props.gate.apiBaseUrl ?? '已配置的服务器'}，以登录并查看客户门户。`
  }
  if (props.gate.reason === 'unavailable') {
    return '此页面需在泰源合 Clipper 扩展中运行，并从扩展设置读取服务器地址。'
  }
  if (props.gate.reason === 'error') {
    return '扩展配置或门户启动失败，请重试或检查扩展设置。'
  }
  if (props.gate.reason === 'invalid') {
    return '扩展设置中的服务器地址无效，请填写有效的 HTTPS 地址（本机允许 localhost 或 127.0.0.1 的 HTTP 地址），不含路径或凭据，保存后返回本页。'
  }
  return '请先在扩展设置中填写服务器地址（不含路径或凭据），保存后返回本页。'
})

async function handleOpenOptions(): Promise<void> {
  if (busy.value) return
  busy.value = true
  actionError.value = null
  const opened = await openExtensionOptions()
  busy.value = false
  if (!opened) actionError.value = '无法打开扩展设置，请重新加载扩展后重试。'
}

async function handleRequestPermission(): Promise<void> {
  if (busy.value) return
  busy.value = true
  actionError.value = null
  const result = await requestServerPermission(props.gate)
  busy.value = false
  if (result.granted) {
    emit('retry')
  } else {
    actionError.value = result.error ?? '未获得访问该服务器的权限，请重试。'
  }
}

function handleRetry(): void {
  if (busy.value) return
  actionError.value = null
  emit('retry')
}
</script>

<template>
  <div class="extension-setup">
    <main class="extension-setup__main">
      <div class="panel extension-setup__card">
        <span class="extension-setup__mark"><PortalIcon name="bug" :size="24" /></span>
        <p class="extension-setup__product">泰源合 客户门户</p>
        <h1>{{ heading }}</h1>
        <p class="extension-setup__text">{{ description }}</p>
        <p v-if="errorText" class="extension-setup__error" role="alert">{{ errorText }}</p>
        <div v-if="!isUnavailable" class="extension-setup__actions">
          <button
            v-if="isPermission"
            type="button"
            class="button button--primary"
            :disabled="busy"
            @click="handleRequestPermission"
          >
            授权访问服务器
          </button>
          <button
            v-if="gate.reason !== 'error'"
            type="button"
            :class="['button', isPermission ? 'button--secondary' : 'button--primary']"
            :disabled="busy"
            @click="handleOpenOptions"
          >
            打开扩展设置
          </button>
          <button type="button" class="button button--ghost" :disabled="busy" @click="handleRetry">重新检查</button>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.extension-setup {
  display: flex;
  min-height: 100vh;
  background: var(--color-bg);
}

.extension-setup__main {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: var(--space-7) var(--space-4);
}

.extension-setup__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 480px;
  padding: var(--space-7);
  box-shadow: var(--shadow-md);
}

.extension-setup__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.extension-setup__product {
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.extension-setup__text {
  color: var(--color-text-secondary);
  font-size: 14px;
}

.extension-setup__error {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: 13px;
}

.extension-setup__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-2);
}
</style>
