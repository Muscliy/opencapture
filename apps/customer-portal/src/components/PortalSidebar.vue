<script setup lang="ts">
import { computed } from 'vue'
import { ElMenu, ElMenuItem } from 'element-plus/es/components/menu/index.mjs'
import 'element-plus/es/components/menu/style/css'
import 'element-plus/es/components/menu-item/style/css'
import { useRoute, useRouter } from 'vue-router'

import type { PortalIconName } from './PortalIcon.vue'
import PortalIcon from './PortalIcon.vue'

const props = withDefaults(
  defineProps<{
    projectName: string
    projectCode: string
    loggingOut?: boolean
    open?: boolean
  }>(),
  { loggingOut: false, open: false },
)

const emit = defineEmits<{ lock: []; navigate: []; close: [] }>()

const route = useRoute()
const router = useRouter()

const NAV_ITEMS: ReadonlyArray<{ name: string; label: string; icon: PortalIconName }> = [
  { name: 'portal-home', label: '首页', icon: 'home' },
  { name: 'portal-issues', label: '问题', icon: 'bug' },
  { name: 'portal-requests', label: '需求', icon: 'request' },
  { name: 'portal-tutorials', label: '使用教程', icon: 'book' },
  { name: 'portal-flow', label: '流程说明', icon: 'flow' },
]

const activeName = computed(() => {
  const name = route.name === 'portal-tutorial-series' ? 'portal-tutorials' : String(route.name ?? '')
  return NAV_ITEMS.some((item) => item.name === name) ? name : ''
})

function handleSelect(name: string): void {
  const item = NAV_ITEMS.find((candidate) => candidate.name === name)
  if (!item) return
  void router.push({ name: item.name, params: { projectCode: props.projectCode } })
  emit('navigate')
}
</script>

<template>
  <aside id="portal-sidebar" class="portal-sidebar" :class="{ 'is-open': open }" aria-label="门户侧边栏">
    <div class="portal-sidebar__head">
      <RouterLink
        class="brand"
        :to="{ name: 'portal-home', params: { projectCode } }"
        @click="emit('navigate')"
      >
        <span class="brand__mark"><PortalIcon name="bug" :size="18" /></span>
        <span class="brand__name">泰源合 客户门户</span>
      </RouterLink>
      <button type="button" class="icon-button portal-sidebar__close" aria-label="关闭导航" @click="emit('close')">
        <PortalIcon name="close" :size="18" />
      </button>
    </div>

    <div class="portal-project" aria-label="当前项目">
      <span class="portal-project__label">当前项目</span>
      <span class="brand__sub">{{ projectName }} · {{ projectCode }}</span>
    </div>

    <ElMenu :default-active="activeName" class="portal-menu" @select="handleSelect">
      <ElMenuItem
        v-for="item in NAV_ITEMS"
        :key="item.name"
        :index="item.name"
        class="portal-nav__link"
        tabindex="0"
        :aria-current="activeName === item.name ? 'page' : undefined"
        @keydown.enter.prevent="handleSelect(item.name)"
        @keydown.space.prevent="handleSelect(item.name)"
      >
        <PortalIcon :name="item.icon" :size="18" />
        <span class="portal-nav__label">{{ item.label }}</span>
      </ElMenuItem>
    </ElMenu>

    <div class="portal-sidebar__footer">
      <button
        type="button"
        class="button button--secondary button--sm portal-sidebar__lock"
        aria-label="退出当前项目访问"
        :disabled="loggingOut"
        @click="emit('lock')"
      >
        <PortalIcon name="lock" :size="15" />
        {{ loggingOut ? '退出中…' : '退出' }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.portal-sidebar {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  flex: 0 0 240px;
  flex-direction: column;
  gap: var(--space-5);
  width: 240px;
  height: 100vh;
  padding: var(--space-5) var(--space-4);
  overflow-y: auto;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
  align-self: flex-start;
}

.portal-sidebar__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.portal-sidebar__close {
  display: none;
  flex: none;
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.brand__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.brand__name {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
}

.portal-project {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
}

.portal-project__label {
  color: var(--color-text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.brand__sub {
  color: var(--color-text);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.portal-menu {
  flex: 1;
  min-height: 0;
  border-right: none;
  background: transparent;
}

.portal-menu :deep(.el-menu) {
  border-right: none;
  background: transparent;
}

.portal-menu :deep(.el-menu-item) {
  height: 44px;
  line-height: 44px;
  margin: 2px 0;
  padding: 0 var(--space-3) !important;
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  font-size: 14px;
  font-weight: 600;
}

.portal-menu :deep(.el-menu-item:hover) {
  background: var(--color-neutral-soft);
  color: var(--color-text);
}

.portal-menu :deep(.el-menu-item.is-active) {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.portal-nav__label {
  margin-left: var(--space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.portal-sidebar__footer {
  margin-top: auto;
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}

.portal-sidebar__lock {
  width: 100%;
}

@media (max-width: 900px) {
  .portal-sidebar {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    visibility: hidden;
    width: min(82vw, 280px);
    transform: translateX(-105%);
    box-shadow: var(--shadow-lg);
    transition:
      transform 200ms ease,
      visibility 200ms ease;
  }

  .portal-sidebar.is-open {
    visibility: visible;
    transform: translateX(0);
  }

  .portal-sidebar__close {
    display: inline-flex;
  }
}
</style>
