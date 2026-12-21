import { createApp, type App as VueApplication } from 'vue'

import App from '@/App.vue'
import { portalApiKey, runtimeConfigKey } from '@/api/injection'
import { createRemotePortal } from '@/api/remotePortal'
import router from '@/router'
import ExtensionSetupView from './ExtensionSetupView.vue'
import { resolveExtensionPortal, subscribeExtensionEnvironment, type ExtensionGateState } from './runtime'

export async function bootstrapExtension(root: HTMLElement): Promise<() => void> {
  let application: VueApplication | null = null
  let gate: ExtensionGateState | null = null
  let disposed = false
  let evaluating = false
  let rerun = false

  function clear(): void {
    if (application) {
      application.unmount()
      application = null
    }
    root.textContent = ''
    gate = null
  }

  function mountGate(state: ExtensionGateState): void {
    gate = state
    application = createApp(ExtensionSetupView, {
      gate: state,
      onRetry: () => {
        void evaluate()
      },
    })
    application.mount(root)
  }

  async function evaluate(): Promise<void> {
    if (disposed) return
    if (evaluating) {
      rerun = true
      return
    }
    evaluating = true
    try {
      const resolution = await resolveExtensionPortal()
      if (disposed) return
      clear()
      if (resolution.status === 'gate') {
        mountGate(resolution.gate)
        return
      }
      const api = createRemotePortal({
        baseUrl: resolution.config.apiBaseUrl,
        timeoutMs: resolution.config.requestTimeoutMs,
      })
      const portal = createApp(App)
      portal.use(router)
      portal.provide(portalApiKey, api)
      portal.provide(runtimeConfigKey, resolution.config)
      application = portal
      portal.mount(root)
    } catch {
      if (!disposed) {
        clear()
        mountGate({ reason: 'error', errorMessage: '扩展配置或门户启动失败，请重试或检查扩展设置。' })
      }
    } finally {
      evaluating = false
      if (rerun && !disposed) {
        rerun = false
        void evaluate()
      }
    }
  }

  const unsubscribe = subscribeExtensionEnvironment({
    onSettingsChanged: () => {
      void evaluate()
    },
    onPermissionsChanged: () => {
      void evaluate()
    },
    onFocus: () => {
      if (gate) void evaluate()
    },
  })

  await evaluate()
  return () => {
    disposed = true
    unsubscribe()
    clear()
  }
}
