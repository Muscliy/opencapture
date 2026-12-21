<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { SESSION_EXPIRED_MESSAGE, describePortalError, isSessionExpiredError } from '@/api/errorMessages'
import { isPortalApiError } from '@/api/errors'
import { usePortalApi, useRuntimeConfig } from '@/api/injection'
import type { PortalProject } from '@/api/types'
import { portalWideContentKey } from '@/composables/portalLayout'
import {
  portalEntryAuthKey,
  type PortalEntryAuthorizeReason,
} from '@/composables/portalEntryAuth'
import {
  portalSessionKey,
  type PortalSession,
  type PortalSessionState,
} from '@/composables/portalSession'
import AccessView from './AccessView.vue'
import LoadingState from './LoadingState.vue'
import MockModeBanner from './MockModeBanner.vue'
import PortalIcon from './PortalIcon.vue'
import PortalSidebar from './PortalSidebar.vue'

const route = useRoute()
const api = usePortalApi()
const config = useRuntimeConfig()
const entryAuth = inject(portalEntryAuthKey, null)
let entryAttempted = false

const rawProjectCode = computed(() => {
  const value = route.params.projectCode
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
})

const projectCode = ref('')
const project = ref<PortalProject | null>(null)
const state = ref<PortalSessionState>('checking')
const accessError = ref<string | null>(null)
const authenticating = ref(false)
const loggingOut = ref(false)
const logoutError = ref<string | null>(null)
const sidebarOpen = ref(false)
let attempt = 0

const isMock = computed(() => config.mode === 'mock')
const wideContentOverride = ref(false)
provide(portalWideContentKey, wideContentOverride)
const isWideContent = computed(() => route.name === 'portal-issues' || wideContentOverride.value)
const demoAccessKey = computed(() => {
  const demo = api.demoProjects?.find((item) => item.projectCode === projectCode.value)
  return demo?.accessKey ?? null
})

function resetToLocked(message: string | null = null): void {
  attempt += 1
  authenticating.value = false
  loggingOut.value = false
  logoutError.value = null
  project.value = null
  accessError.value = message
  state.value = 'locked'
}

function lock(message: string | null = null): void {
  entryAuth?.cancel('user_cancelled')
  resetToLocked(message)
}

function expire(message = SESSION_EXPIRED_MESSAGE): void {
  entryAuth?.cancel('session_expired')
  resetToLocked(message)
}

function clearAccessError(): void {
  accessError.value = null
}

function entryAuthErrorMessage(reason: PortalEntryAuthorizeReason): string {
  if (reason === 'unauthorized') return '访问密钥无效或已失效，请重新输入。'
  if (reason === 'forbidden') return '没有访问该项目门户的权限。'
  if (reason === 'revoked' || reason === 'expired') return SESSION_EXPIRED_MESSAGE
  if (reason === 'permission_required') return '缺少访问服务器的权限，请重新授权后重试。'
  if (reason === 'network_error') return '无法连接 OS 系统，请检查网络后重试。'
  if (reason === 'snapshot_mismatch') return '服务器或项目配置已改变，请重新进入门户。'
  if (reason === 'unsupported') return '当前扩展版本不支持自动授权，请输入项目访问密钥。'
  if (reason === 'not_available') return '未找到可用的扩展授权，请重新进入门户或输入访问密钥。'
  return '操作失败，请稍后重试。'
}

async function restore(codeValue: string, allowEntryAuth = false): Promise<void> {
  const ticket = ++attempt
  projectCode.value = codeValue
  project.value = null
  accessError.value = null
  authenticating.value = false
  loggingOut.value = false
  logoutError.value = null
  if (!codeValue) {
    state.value = 'error'
    accessError.value = '项目专属链接缺少项目代号。'
    return
  }
  state.value = 'checking'
  try {
    const result = await api.restoreSession(codeValue)
    if (ticket !== attempt) return
    entryAuth?.cancel('session_valid')
    project.value = result.project
    state.value = 'ready'
  } catch (error) {
    if (ticket !== attempt) return
    if (isPortalApiError(error) && error.kind === 'unauthorized') {
      const code = error.code
      if (code === 'session_revoked' || code === 'session_expired') {
        entryAuth?.cancel(code === 'session_expired' ? 'session_expired' : 'session_revoked')
        accessError.value = isSessionExpiredError(error) ? SESSION_EXPIRED_MESSAGE : null
        state.value = 'locked'
        return
      }
      if (
        code === 'session_required' &&
        allowEntryAuth &&
        !entryAttempted &&
        entryAuth?.canAuthorize(codeValue)
      ) {
        entryAttempted = true
        const outcome = await entryAuth.authorize(codeValue)
        if (ticket !== attempt || rawProjectCode.value !== codeValue) return
        if (outcome.reason === 'cancelled') return
        if (outcome.ok && outcome.reason === 'authenticated') {
          await restore(codeValue, false)
          return
        }
        entryAuth?.cancel('restore_failed')
        accessError.value = entryAuthErrorMessage(outcome.reason)
        state.value = 'locked'
        return
      }
      entryAuth?.cancel('restore_failed')
      // 没有会话时静默展示密钥入口；会话过期或被服务端撤销时给出明确提示。
      accessError.value = isSessionExpiredError(error) ? SESSION_EXPIRED_MESSAGE : null
      state.value = 'locked'
      return
    }
    entryAuth?.cancel('restore_failed')
    if (isPortalApiError(error) && error.kind === 'not_found') {
      accessError.value = describePortalError(error, 'project')
      state.value = 'locked'
      return
    }
    accessError.value = describePortalError(error, 'project')
    state.value = 'error'
  }
}

async function retry(): Promise<void> {
  accessError.value = null
  await restore(projectCode.value, false)
}

async function unlock(rawKey: string): Promise<void> {
  const keyValue = rawKey.trim()
  if (!keyValue || authenticating.value) return
  entryAuth?.cancel('manual_login')
  const codeValue = projectCode.value
  const ticket = ++attempt
  authenticating.value = true
  accessError.value = null
  logoutError.value = null
  try {
    const result = await api.login(codeValue, keyValue)
    if (ticket !== attempt) return
    project.value = result.project
    state.value = 'ready'
  } catch (error) {
    if (ticket !== attempt) return
    accessError.value = describePortalError(error, 'project')
    state.value = 'locked'
  } finally {
    if (ticket === attempt) {
      authenticating.value = false
    }
  }
}

async function logout(): Promise<void> {
  if (loggingOut.value) return
  entryAuth?.cancel('user_logout')
  const codeValue = projectCode.value
  const ticket = attempt
  loggingOut.value = true
  logoutError.value = null
  try {
    await api.logout(codeValue)
    if (ticket !== attempt) return
    resetToLocked(null)
  } catch (error) {
    if (ticket !== attempt) return
    loggingOut.value = false
    if (isPortalApiError(error) && error.kind === 'unauthorized') {
      resetToLocked(null)
      return
    }
    logoutError.value = describePortalError(error, 'logout')
  }
}

watch(rawProjectCode, (value, previous) => {
  if (entryAuth?.claim && entryAuth.claim.projectCode !== value) {
    entryAuth.cancel('route_changed')
  }
  void restore(value, previous === undefined)
}, { immediate: true })

watch(() => route.fullPath, () => {
  sidebarOpen.value = false
})

watch(state, (value) => {
  if (value !== 'ready') sidebarOpen.value = false
})

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && sidebarOpen.value) {
    sidebarOpen.value = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  entryAuth?.cancel('unmounted')
  attempt += 1
  window.removeEventListener('keydown', handleKeydown)
})

function viewKey(currentRoute: { name?: unknown; params: Record<string, unknown> }): string {
  const projectCodeParam = currentRoute.params.projectCode
  const code = Array.isArray(projectCodeParam) ? (projectCodeParam[0] ?? '') : (projectCodeParam ?? '')
  return `${String(currentRoute.name ?? '')}:${String(code)}`
}

const session: PortalSession = {
  projectCode,
  project,
  state,
  accessError,
  lock,
  expire,
}

provide(portalSessionKey, session)
</script>

<template>
  <div class="portal-layout">
    <MockModeBanner v-if="isMock" />

    <template v-if="state === 'ready' && project">
      <div class="portal-shell">
        <PortalSidebar
          :project-name="project.name"
          :project-code="project.code"
          :logging-out="loggingOut"
          :open="sidebarOpen"
          @lock="logout"
          @navigate="sidebarOpen = false"
          @close="sidebarOpen = false"
        />
        <button
          v-if="sidebarOpen"
          type="button"
          class="portal-sidebar-backdrop"
          aria-label="关闭导航"
          @click="sidebarOpen = false"
        />
        <div class="portal-workspace">
          <header class="portal-topbar">
            <button
              type="button"
              class="icon-button portal-topbar__menu"
              aria-label="打开导航"
              :aria-expanded="sidebarOpen"
              aria-controls="portal-sidebar"
              @click="sidebarOpen = true"
            >
              <PortalIcon name="menu" :size="20" />
            </button>
            <div class="portal-topbar__project">
              <span class="portal-topbar__label">泰源合 客户门户</span>
              <span class="portal-topbar__name">{{ project.name }} · {{ project.code }}</span>
            </div>
          </header>
          <main class="portal-main" :class="{ 'portal-main--wide': isWideContent }" tabindex="-1">
            <div v-if="logoutError" class="logout-notice" role="alert">
              <PortalIcon name="alert" :size="16" />
              <span>{{ logoutError }}</span>
              <button type="button" class="inline-link" :disabled="loggingOut" @click="logout">重试</button>
            </div>
            <RouterView v-slot="{ Component, route: currentRoute }">
              <component :is="Component" :key="viewKey(currentRoute)" />
            </RouterView>
          </main>
          <footer class="portal-footer">
            <span>泰源合 客户门户</span>
            <span v-if="isMock">本地模拟模式</span>
          </footer>
        </div>
      </div>
    </template>

    <div v-else-if="state === 'checking'" class="portal-center">
      <LoadingState label="正在确认项目访问权限…" />
    </div>

    <div v-else-if="state === 'error'" class="portal-center">
      <div class="panel session-error">
        <span class="session-error__icon"><PortalIcon name="alert" :size="24" /></span>
        <h1>无法加载项目</h1>
        <p role="alert">{{ accessError }}</p>
        <div class="session-error__actions">
          <button type="button" class="button button--primary" @click="retry">重试</button>
          <button type="button" class="button button--secondary" @click="lock()">使用其他密钥</button>
        </div>
      </div>
    </div>

    <AccessView
      v-else
      :key="projectCode"
      :project-code="projectCode"
      :loading="authenticating"
      :error="accessError"
      :demo-access-key="demoAccessKey"
      @submit="unlock"
      @clear-error="clearAccessError"
    />
  </div>
</template>

<style scoped>
.portal-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.portal-shell {
  display: flex;
  flex: 1;
  min-height: 100vh;
  min-width: 0;
}

.portal-workspace {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.portal-topbar {
  display: none;
  position: sticky;
  top: 0;
  z-index: 20;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}

.portal-topbar__menu {
  flex: none;
}

.portal-topbar__project {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.portal-topbar__label {
  color: var(--color-text-muted);
  font-size: 11px;
  font-weight: 600;
}

.portal-topbar__name {
  overflow-wrap: anywhere;
  color: var(--color-text);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
}

.portal-sidebar-backdrop {
  display: none;
}

.portal-main {
  flex: 1;
  width: 100%;
  min-width: 0;
  max-width: calc(var(--content-max) + 48px);
  margin: 0 auto;
  padding: var(--space-7) var(--space-6) var(--space-8);
}

.portal-main:focus {
  outline: none;
}

.portal-main--wide {
  max-width: none;
  margin: 0;
  padding: var(--space-7) clamp(20px, 2vw, 32px) var(--space-8);
}

.logout-notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: 13px;
  font-weight: 500;
}

.inline-link {
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
}

.inline-link:disabled {
  opacity: 0.6;
}

.portal-footer {
  display: flex;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-5) var(--space-4) var(--space-6);
  color: var(--color-text-muted);
  font-size: 12px;
}

.portal-center {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: var(--space-8) var(--space-4);
}

.session-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  max-width: 460px;
  padding: var(--space-8) var(--space-6);
  text-align: center;
}

.session-error__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.session-error p {
  color: var(--color-text-secondary);
}

.session-error__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

@media (max-width: 640px) {
  .portal-main {
    padding: var(--space-5) var(--space-4) var(--space-7);
  }
}

@media (max-width: 900px) {
  .portal-topbar {
    display: flex;
  }

  .portal-sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 35;
    padding: 0;
    border: none;
    background: var(--color-overlay);
  }
}
</style>
