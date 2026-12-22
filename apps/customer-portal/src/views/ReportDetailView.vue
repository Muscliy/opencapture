<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { describePortalError } from '@/api/errorMessages'
import { isPortalApiError, isUnauthorizedError } from '@/api/errors'
import { usePortalApi } from '@/api/injection'
import { portalWideContentKey } from '@/composables/portalLayout'
import { usePortalSession } from '@/composables/portalSession'
import { useReportDetail } from '@/composables/useReportDetail'
import { useReportScreenshot } from '@/composables/useReportScreenshot'
import {
  ACCEPTANCE_STATUS_LABELS,
  ACCEPTANCE_STATUS_TONES,
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TONES,
  REPORT_TYPE_LABELS,
  buildProgressSteps,
  formatDateTime,
  parseReportId,
  parseReportStatusFilter,
} from '@/domain/reportDisplay'
import AcceptanceDialog from '@/components/AcceptanceDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import IssueListPane from '@/components/IssueListPane.vue'
import IssueWorkspaceLayout from '@/components/IssueWorkspaceLayout.vue'
import LoadingState from '@/components/LoadingState.vue'
import PortalIcon from '@/components/PortalIcon.vue'
import ProgressTimeline from '@/components/ProgressTimeline.vue'
import ReportScreenshot from '@/components/ReportScreenshot.vue'
import ReportAttachments from '@/components/ReportAttachments.vue'
import ToneBadge from '@/components/ToneBadge.vue'

const props = defineProps<{ reportId: string }>()

const api = usePortalApi()
const session = usePortalSession()
const route = useRoute()
const wideContent = inject(portalWideContentKey, null)

const projectCode = session.projectCode.value
const parsedId = computed(() => parseReportId(props.reportId))

const { report, state, errorMessage, refreshing, refreshError, reload, refresh, applyReport } =
  useReportDetail(api, projectCode, parsedId, {
    onUnauthorized: () => session.expire(),
  })
const {
  state: screenshotState,
  objectUrl: screenshotObjectUrl,
  errorMessage: screenshotErrorMessage,
  reload: reloadScreenshot,
} = useReportScreenshot(api, projectCode, parsedId, {
  onUnauthorized: () => session.expire(),
})

const dialogOpen = ref(false)
const dialogMode = ref<'close' | 'reopen'>('close')
const accepting = ref(false)
const acceptError = ref<string | null>(null)
const feedback = ref<string | null>(null)
const syncNotice = ref<string | null>(null)

const isBugDetail = computed(() => report.value?.report_type === 'bug')

watch(
  isBugDetail,
  (isBug) => {
    if (wideContent) wideContent.value = isBug
  },
  { immediate: true },
)

watch(parsedId, () => {
  dialogOpen.value = false
  acceptError.value = null
  feedback.value = null
  syncNotice.value = null
})

onBeforeUnmount(() => {
  if (wideContent) wideContent.value = false
})

const steps = computed(() =>
  report.value ? buildProgressSteps(report.value.status, report.value.acceptance_status) : [],
)

const showAcceptanceAction = computed(
  () => report.value?.status === 'pending_acceptance' && report.value.acceptance_status === 'pending',
)

const showReopenAction = computed(() => !!api.reopenReport && (
  report.value?.can_reopen === true ||
  (api.mode === 'mock' && (report.value?.status === 'closed' || report.value?.status === 'pending_acceptance'))
))

const showClosedResult = computed(() => report.value?.status === 'closed')

const descriptionTitle = computed(() => (report.value?.report_type === 'request' ? '需求描述' : '问题描述'))

const screenshotAlt = computed(() => {
  const typeLabel = report.value?.report_type === 'request' ? '需求' : '问题'
  return `${typeLabel}截图：${report.value?.title ?? ''}`
})

const showHeaderAcceptanceBadge = computed(() => {
  const acceptance = report.value?.acceptance_status
  return acceptance === 'passed' || acceptance === 'failed'
})

const backRoute = computed(() => {
  if (report.value?.report_type === 'request') return 'portal-requests'
  if (report.value?.report_type === 'bug') return 'portal-issues'
  return 'portal-home'
})

const backLabel = computed(() => {
  if (!report.value) return '首页'
  return REPORT_TYPE_LABELS[report.value.report_type]
})

const backQuery = computed(() => {
  if (report.value?.report_type !== 'bug') return {}
  const query: Record<string, string> = {}
  const status = parseReportStatusFilter(route.query.status)
  if (status !== 'all') query.status = status
  const rawQuery = Array.isArray(route.query.q) ? route.query.q[0] : route.query.q
  const locator = typeof rawQuery === 'string' ? rawQuery.trim() : ''
  if (locator) query.q = locator
  return query
})

const closedHeading = computed(() => {
  if (report.value?.acceptance_status === 'passed') return '验收通过，记录已关闭'
  return '记录已关闭'
})

function openDialog(mode: 'close' | 'reopen'): void {
  dialogMode.value = mode
  acceptError.value = null
  dialogOpen.value = true
}

function closeDialog(): void {
  if (accepting.value) return
  dialogOpen.value = false
  acceptError.value = null
}

function clearAcceptError(): void {
  acceptError.value = null
}

function handleRefresh(): void {
  feedback.value = null
  syncNotice.value = null
  void refresh()
}

async function submitAction(input: string): Promise<void> {
  const currentId = parsedId.value
  if (accepting.value || currentId === null || !report.value) return
  const reopening = dialogMode.value === 'reopen'
  const send = reopening ? api.reopenReport : api.acceptReport
  if (!send) return
  const context = reopening ? 'reopen' : 'acceptance'
  accepting.value = true
  acceptError.value = null
  feedback.value = null
  syncNotice.value = null
  try {
    const updated = await send(projectCode, currentId, input)
    if (parsedId.value !== currentId) return
    applyReport(updated)
    dialogOpen.value = false
    feedback.value = reopening ? '记录已重新打开'
      : updated.status === 'closed' ? '验收结果已提交，状态已更新'
        : `验收结果已提交，当前状态：${REPORT_STATUS_LABELS[updated.status]}`
  } catch (error) {
    if (isUnauthorizedError(error)) {
      dialogOpen.value = false
      session.expire()
      return
    }
    if (isPortalApiError(error) && error.kind === 'conflict') {
      dialogOpen.value = false
      syncNotice.value = describePortalError(error, context)
      await refresh()
      return
    }
    acceptError.value = describePortalError(error, context)
  } finally {
    accepting.value = false
  }
}
</script>

<template>
  <IssueWorkspaceLayout :mode="isBugDetail ? 'detail' : 'single'">
    <template v-if="isBugDetail" #side>
      <IssueListPane :selected-report-id="report?.id ?? parsedId" :live-report="report" />
    </template>
    <div class="detail-view">
      <template v-if="parsedId === null || state === 'not_found'">
      <RouterLink class="back-link" :to="{ name: 'portal-home', params: { projectCode } }">
        <PortalIcon name="arrow-left" :size="16" />
        返回首页
      </RouterLink>
      <EmptyState icon="report" title="未找到该记录" description="记录可能已被移除，或链接中的编号有误。">
        <RouterLink class="button button--secondary" :to="{ name: 'portal-home', params: { projectCode } }">
          返回首页
        </RouterLink>
      </EmptyState>
    </template>

    <LoadingState v-else-if="state === 'loading'" label="正在加载记录…" />

    <ErrorState v-else-if="state === 'error'" title="无法加载记录" :message="errorMessage" @retry="reload" />

    <article v-else-if="report" class="report-detail" :class="{ 'report-detail--workspace': isBugDetail }">
      <div class="detail-topbar">
        <RouterLink class="back-link" :to="{ name: backRoute, params: { projectCode }, query: backQuery }">
          <PortalIcon name="arrow-left" :size="16" />
          {{ backLabel }}
        </RouterLink>
        <div class="detail-topbar__actions">
          <button v-if="showReopenAction" type="button" class="button button--secondary button--sm"
                  :disabled="accepting || refreshing" @click="openDialog('reopen')">重新打开</button>
          <button
            type="button"
            class="button button--ghost button--sm"
            :disabled="refreshing"
            @click="handleRefresh"
          >
            <PortalIcon name="refresh" :size="15" :class="{ 'is-spinning': refreshing }" />
            {{ refreshing ? '同步中…' : '刷新状态' }}
          </button>
        </div>
      </div>

      <div v-if="refreshError" class="inline-notice inline-notice--danger" role="alert">
        <PortalIcon name="alert" :size="16" />
        <span>{{ refreshError }}</span>
        <button type="button" class="inline-link" @click="handleRefresh">重试</button>
      </div>
      <div v-if="syncNotice" class="inline-notice inline-notice--warning" role="alert">
        <PortalIcon name="alert" :size="16" />
        <span>{{ syncNotice }}</span>
      </div>
      <div v-if="feedback" class="inline-notice inline-notice--success" role="status">
        <PortalIcon name="check" :size="16" />
        <span>{{ feedback }}</span>
      </div>

      <header class="panel detail-header">
        <div class="detail-header__badges">
          <ToneBadge tone="info" :label="REPORT_TYPE_LABELS[report.report_type]" />
          <span class="detail-header__current-status">
            <span class="detail-header__current-status-label">当前状态</span>
            <ToneBadge
              :tone="REPORT_STATUS_TONES[report.status]"
              :label="REPORT_STATUS_LABELS[report.status]"
            />
          </span>
          <ToneBadge
            v-if="showHeaderAcceptanceBadge"
            :tone="ACCEPTANCE_STATUS_TONES[report.acceptance_status]"
            :label="ACCEPTANCE_STATUS_LABELS[report.acceptance_status]"
          />
        </div>
        <h1>{{ report.title }}</h1>
        <p class="detail-header__meta">
          <span class="meta-item">#{{ report.id }}</span>
          <span class="meta-item">
            <PortalIcon name="user" :size="14" />
            {{ report.reporter_name }}
          </span>
          <span class="meta-item">
            <PortalIcon name="clock" :size="14" />
            {{ formatDateTime(report.created_at) }}
          </span>
          <span class="meta-item">
            <PortalIcon name="wrench" :size="14" />
            修复人：{{ report.assignee_name ?? '待分派' }}
          </span>
        </p>
      </header>

      <div v-if="report.acceptance_status === 'failed'" class="notice notice--danger" role="status">
        <PortalIcon name="alert" :size="18" />
        <div>
          <strong>验收未通过，已重新处理</strong>
          <span>修复人更新处理结果后将再次提交验收。</span>
        </div>
      </div>

      <section
        v-if="showAcceptanceAction"
        class="panel acceptance-cta"
        aria-labelledby="acceptance-action-title"
      >
        <div class="acceptance-cta__text">
          <span class="acceptance-cta__icon"><PortalIcon name="check" :size="20" /></span>
          <div>
            <h2 id="acceptance-action-title">等待验收</h2>
            <p>验收通过后将自动关闭记录，并保存验收人与验收时间。</p>
          </div>
        </div>
        <button type="button" class="button button--primary" @click="openDialog('close')">验收并关闭</button>
      </section>

      <section
        v-else-if="showClosedResult"
        class="panel acceptance-result acceptance-result--success"
        role="status"
        aria-labelledby="acceptance-result-title"
      >
        <span class="acceptance-result__icon"><PortalIcon name="check" :size="22" /></span>
        <div>
          <h2 id="acceptance-result-title">{{ closedHeading }}</h2>
          <p class="acceptance-result__line">
            <span>验收人：<strong>{{ report.accepted_by_name ?? '—' }}</strong></span>
            <span class="acceptance-result__dot" aria-hidden="true">·</span>
            <span>验收时间：{{ formatDateTime(report.accepted_at) }}</span>
          </p>
        </div>
      </section>

      <section class="panel progress-panel" aria-labelledby="progress-title">
        <h2 id="progress-title">处理进度</h2>
        <ProgressTimeline :steps="steps" />
      </section>

      <div class="detail-grid">
        <div class="detail-main">
          <section class="panel content-panel" aria-labelledby="description-title">
            <h2 id="description-title">{{ descriptionTitle }}</h2>
            <p class="preserve-lines">{{ report.description }}</p>
          </section>
          <section v-if="report.reopened_reason" class="panel content-panel" aria-labelledby="reopen-title">
            <h2 id="reopen-title">重新打开原因</h2>
            <p class="preserve-lines">{{ report.reopened_reason }}</p>
            <p v-if="report.reopened_at">{{ formatDateTime(report.reopened_at) }}</p>
          </section>
          <section class="panel content-panel" aria-labelledby="resolution-title">
            <h2 id="resolution-title">处理结果</h2>
            <p v-if="report.resolution" class="preserve-lines">{{ report.resolution }}</p>
            <p v-else class="muted-text">暂未填写处理结果</p>
          </section>
          <ReportAttachments :project-code="projectCode" :report-id="report.id" :attachments="report.attachments ?? []" @unauthorized="session.expire()" />
          <ReportScreenshot
            :state="screenshotState"
            :object-url="screenshotObjectUrl"
            :error-message="screenshotErrorMessage"
            :alt="screenshotAlt"
            @retry="reloadScreenshot"
          />
        </div>

        <aside class="detail-aside">
          <section class="panel info-panel" aria-labelledby="info-title">
            <h2 id="info-title">处理信息</h2>
            <dl class="info-list">
              <div class="info-row">
                <dt>修复人</dt>
                <dd>{{ report.assignee_name ?? '待分派' }}</dd>
              </div>
              <div class="info-row">
                <dt>验收状态</dt>
                <dd>
                  <ToneBadge
                    size="sm"
                    :tone="ACCEPTANCE_STATUS_TONES[report.acceptance_status]"
                    :label="ACCEPTANCE_STATUS_LABELS[report.acceptance_status]"
                  />
                </dd>
              </div>
              <div class="info-row">
                <dt>验收人</dt>
                <dd>{{ report.accepted_by_name ?? '—' }}</dd>
              </div>
              <div class="info-row">
                <dt>验收时间</dt>
                <dd>{{ formatDateTime(report.accepted_at) }}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      <AcceptanceDialog
        :open="dialogOpen"
        :loading="accepting"
        :mode="dialogMode"
        :error="acceptError"
        @close="closeDialog"
        @confirm="submitAction"
        @clear-error="clearAcceptError"
      />
      </article>
    </div>
  </IssueWorkspaceLayout>
</template>

<style scoped>
.detail-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.report-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.detail-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.detail-topbar__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  color: var(--color-text-secondary);
  font-size: 14px;
  font-weight: 600;
  transition: color var(--transition-fast);
}

.back-link:hover {
  color: var(--color-primary);
}

.inline-notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font-size: 13px;
  font-weight: 500;
}

.inline-notice--danger {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.inline-notice--warning {
  border-color: var(--color-warning-border);
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.inline-notice--success {
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
  color: var(--color-success);
}

.inline-link {
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
}

.detail-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
}

.detail-header__badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.detail-header__current-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.detail-header__current-status-label {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.detail-header h1 {
  font-size: clamp(18px, 2.3vw, 22px);
  overflow-wrap: anywhere;
}

.detail-header__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  color: var(--color-text-secondary);
  font-size: 13px;
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.progress-panel {
  padding: var(--space-3) var(--space-4);
}

.progress-panel h2,
.acceptance-cta h2,
.acceptance-result h2 {
  font-size: 16px;
}

.notice {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
}

.notice--danger {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.notice div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.notice span {
  font-size: 13px;
}

.acceptance-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
  border-color: var(--color-primary-border);
  background: var(--color-primary-soft);
}

.acceptance-cta__text {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.acceptance-cta__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.acceptance-cta__text p {
  margin-top: 2px;
  color: var(--color-text-secondary);
  font-size: 13px;
}

.acceptance-result {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
}

.acceptance-result--success {
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
}

.acceptance-result__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--color-success);
  color: var(--color-on-primary);
}

.acceptance-result--success h2 {
  color: var(--color-success);
}

.acceptance-result__line {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: 4px;
  color: var(--color-text-secondary);
  font-size: 13px;
}

.acceptance-result__line strong {
  color: var(--color-text);
}

.acceptance-result__dot {
  color: var(--color-text-muted);
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(180px, 230px);
  gap: var(--space-4);
  align-items: start;
}

.detail-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.detail-aside {
  min-width: 0;
}

.content-panel,
.info-panel {
  padding: var(--space-3) var(--space-4);
}

.content-panel h2,
.info-panel h2 {
  margin-bottom: var(--space-3);
  font-size: 16px;
}

.content-panel p {
  color: var(--color-text);
  font-size: 14px;
}

.info-list {
  display: flex;
  flex-direction: column;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 6px 0;
  border-top: 1px solid var(--color-border);
  font-size: 13px;
}

.info-row:first-child {
  border-top: none;
  padding-top: 0;
}

.info-row:last-child {
  padding-bottom: 0;
}

.info-row dt {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
}

.info-row dd {
  min-width: 0;
  font-weight: 600;
  text-align: right;
  overflow-wrap: anywhere;
}

/* One connected detail surface with section dividers in the issue workspace. */
.report-detail--workspace {
  gap: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
}

.report-detail--workspace .detail-topbar {
  padding: 6px var(--space-4);
  border-bottom: 1px solid var(--color-border);
}

.report-detail--workspace .panel {
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.report-detail--workspace .detail-header,
.report-detail--workspace .progress-panel,
.report-detail--workspace .content-panel,
.report-detail--workspace .acceptance-cta,
.report-detail--workspace .acceptance-result {
  border-bottom: 1px solid var(--color-border);
}

.report-detail--workspace .detail-grid,
.report-detail--workspace .detail-main {
  gap: 0;
}

.report-detail--workspace .detail-aside {
  border-inline-start: 1px solid var(--color-border);
  align-self: stretch;
}

@media (max-width: 820px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .report-detail--workspace .detail-aside {
    border-inline-start: 0;
    border-top: 1px solid var(--color-border);
  }
}

@media (max-width: 560px) {
  .detail-header,
  .progress-panel,
  .acceptance-cta,
  .acceptance-result,
  .content-panel,
  .info-panel {
    padding: var(--space-4);
  }

  .acceptance-cta .button {
    width: 100%;
  }
}
</style>
