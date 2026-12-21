import { createApp, type App as VueApplication } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

import App from '@/App.vue'
import { portalApiKey, runtimeConfigKey } from '@/api/injection'
import type { PortalApi } from '@/api/types'
import { createRemotePortal } from '@/api/remotePortal'
import { portalEntryAuthKey, type PortalEntryCancelReason } from '@/composables/portalEntryAuth'
import type { PortalRuntimeConfig } from '@/config'
import router from '@/router'
import ExtensionSetupView from './ExtensionSetupView.vue'
import {
  createChromeEntryAuthAdapter,
  createPortalEntryAuthController,
  type PortalEntryAuthAdapter,
  type PortalEntryAuthController,
} from './entryAuth'
import { resolveExtensionPortal, subscribeExtensionEnvironment, type ExtensionGateState } from './runtime'

export interface ExtensionBootstrapOptions {
  entryAuthAdapter?: PortalEntryAuthAdapter
  createApi?: (config: PortalRuntimeConfig) => PortalApi
  router?: Router
}

function readRouteProject(route: RouteLocationNormalizedLoaded): string | null {
  const raw = route.params.projectCode
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value.length > 0 ? value : null
}

export async function bootstrapExtension(
  root: HTMLElement,
  options: ExtensionBootstrapOptions = {},
): Promise<() => void> {
  const activeRouter = options.router ?? router
  let application: VueApplication | null = null
  let currentController: PortalEntryAuthController | null = null
  let gate: ExtensionGateState | null = null
  let disposed = false
  let evaluating = false
  let rerun = false
  let pendingReason: PortalEntryCancelReason = 'unmounted'
  let scheduled: ReturnType<typeof setTimeout> | null = null
  let scheduledReason: PortalEntryCancelReason = 'unmounted'

  function clear(reason: PortalEntryCancelReason = 'unmounted'): void {
    if (currentController) {
      currentController.cancel(reason)
      currentController = null
    }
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
        scheduleEvaluate('unmounted')
      },
    })
    application.mount(root)
  }

  function scheduleEvaluate(reason: PortalEntryCancelReason): void {
    scheduledReason = reason
    if (scheduled !== null) return
    scheduled = setTimeout(() => {
      scheduled = null
      if (!disposed) void evaluate(scheduledReason)
    }, 0)
  }

  async function evaluate(reason: PortalEntryCancelReason = 'unmounted'): Promise<void> {
    if (disposed) return
    if (evaluating) {
      rerun = true
      pendingReason = reason
      return
    }
    evaluating = true
    try {
      const resolution = await resolveExtensionPortal()
      if (disposed) return
      clear(reason)
      if (resolution.status === 'gate') {
        mountGate(resolution.gate)
        return
      }
      const api = options.createApi
        ? options.createApi(resolution.config)
        : createRemotePortal({
            baseUrl: resolution.config.apiBaseUrl,
            timeoutMs: resolution.config.requestTimeoutMs,
          })
      const adapter = options.entryAuthAdapter ?? createChromeEntryAuthAdapter()
      const controller = createPortalEntryAuthController(adapter, {
        expectedServer: resolution.endpoint.apiBaseUrl,
      })
      currentController = controller
      const portal = createApp(App)
      portal.use(activeRouter)
      await activeRouter.isReady()
      if (disposed) return

      const claim = await controller.claimEntry()
      if (disposed) return
      if (claim) {
        const current = activeRouter.currentRoute.value
        const routeProject = readRouteProject(current)
        if (routeProject === null) {
          if (current.name === 'missing-link') {
            try {
              await activeRouter.replace({
                name: 'portal-home',
                params: { projectCode: claim.projectCode },
              })
            } catch {
              controller.cancel('route_changed')
            }
          } else {
            controller.cancel('snapshot_mismatch')
          }
        } else if (routeProject !== claim.projectCode) {
          controller.cancel('snapshot_mismatch')
        }
        if (disposed) return
      }

      portal.provide(portalApiKey, api)
      portal.provide(runtimeConfigKey, resolution.config)
      portal.provide(portalEntryAuthKey, controller)
      application = portal
      portal.mount(root)
    } catch {
      if (!disposed) {
        clear('restore_failed')
        mountGate({ reason: 'error', errorMessage: '扩展配置或门户启动失败，请重试或检查扩展设置。' })
      }
    } finally {
      evaluating = false
      if (rerun && !disposed) {
        rerun = false
        const nextReason = pendingReason
        pendingReason = 'unmounted'
        void evaluate(nextReason)
      }
    }
  }

  const unsubscribe = subscribeExtensionEnvironment({
    onSettingsChanged: () => {
      currentController?.cancel('config_changed')
      scheduleEvaluate('config_changed')
    },
    onPermissionsChanged: () => {
      currentController?.cancel('permission_required')
      scheduleEvaluate('permission_required')
    },
    onFocus: () => {
      if (gate) scheduleEvaluate('unmounted')
    },
  })

  await evaluate()
  return () => {
    disposed = true
    if (scheduled !== null) {
      clearTimeout(scheduled)
      scheduled = null
    }
    unsubscribe()
    clear('unmounted')
  }
}
