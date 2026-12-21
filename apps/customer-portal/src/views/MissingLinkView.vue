<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { useRuntimeConfig } from '@/api/injection'
import MockModeBanner from '@/components/MockModeBanner.vue'
import PortalIcon from '@/components/PortalIcon.vue'

const config = useRuntimeConfig()
const router = useRouter()

const isMock = computed(() => config.mode === 'mock')
const projectCode = ref('')
const projectCodeError = ref('')
const projectCodeInput = ref<HTMLInputElement | null>(null)

async function openProject(): Promise<void> {
  const code = projectCode.value.trim()
  if (!code || code === '.' || code === '..' || code.includes('/') || code.includes('\\')) {
    projectCodeError.value = code ? '请输入有效的项目代号。' : '请输入项目代号。'
    projectCodeInput.value?.focus()
    return
  }

  await router.push({ name: 'portal-home', params: { projectCode: code } })
}
</script>

<template>
  <div class="missing-link">
    <MockModeBanner v-if="isMock" />
    <main class="missing-link__main">
      <div class="panel missing-link__card">
        <span class="missing-link__mark"><PortalIcon name="bug" :size="24" /></span>
        <p class="missing-link__product">泰源合 客户门户</p>
        <h1>进入项目门户</h1>
        <form class="project-entry" novalidate @submit.prevent="openProject">
          <label for="portal-project-code">项目代号</label>
          <input
            id="portal-project-code"
            ref="projectCodeInput"
            v-model="projectCode"
            name="project-code"
            required
            autocapitalize="off"
            spellcheck="false"
            placeholder="输入 OS 系统中的项目代号"
            :aria-invalid="projectCodeError ? 'true' : undefined"
            :aria-describedby="projectCodeError ? 'project-code-error' : undefined"
            @input="projectCodeError = ''"
          />
          <p v-if="projectCodeError" id="project-code-error" class="project-entry__error" role="alert">
            {{ projectCodeError }}
          </p>
          <button type="submit" class="button button--primary">继续</button>
        </form>

      </div>
    </main>
  </div>
</template>

<style scoped>
.missing-link {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.missing-link__main {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex: 1;
  padding: var(--space-8) var(--space-4);
  background:
    radial-gradient(circle at 15% 10%, var(--color-bg-accent), transparent 45%),
    var(--color-bg);
}

.missing-link__card {
  width: 100%;
  max-width: 520px;
  padding: var(--space-8) var(--space-7);
  box-shadow: var(--shadow-md);
}

.missing-link__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  margin-bottom: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.missing-link__product {
  margin-bottom: var(--space-1);
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.project-entry {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-5);
}

.project-entry label {
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.project-entry input {
  width: 100%;
  min-height: 46px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.project-entry__error {
  color: var(--color-danger);
  font-size: 13px;
}

.project-entry button {
  min-height: 46px;
  margin-top: var(--space-2);
}

@media (max-width: 480px) {
  .missing-link__card {
    padding: var(--space-6) var(--space-5);
  }
}
</style>
