<script setup lang="ts">
import type { AcceptanceStatus, ReportStatus } from '@/api/types'
import type { StatusTone } from '@/domain/reportDisplay'
import {
  ACCEPTANCE_STATUS_LABELS,
  ACCEPTANCE_STATUS_TONES,
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TONES,
} from '@/domain/reportDisplay'
import ToneBadge from '@/components/ToneBadge.vue'

interface LegendItem<T extends string> {
  key: T
  label: string
  tone: StatusTone
  description: string
}

const STATUS_LEGEND: LegendItem<ReportStatus>[] = [
  { key: 'todo', label: REPORT_STATUS_LABELS.todo, tone: REPORT_STATUS_TONES.todo, description: '已登记，等待分派或处理。' },
  { key: 'in_progress', label: REPORT_STATUS_LABELS.in_progress, tone: REPORT_STATUS_TONES.in_progress, description: '修复人正在处理并更新结果。' },
  {
    key: 'pending_acceptance',
    label: REPORT_STATUS_LABELS.pending_acceptance,
    tone: REPORT_STATUS_TONES.pending_acceptance,
    description: '处理完成，等待客户在门户验收。',
  },
  { key: 'closed', label: REPORT_STATUS_LABELS.closed, tone: REPORT_STATUS_TONES.closed, description: '验收通过，记录已关闭。' },
]

const ACCEPTANCE_LEGEND: LegendItem<AcceptanceStatus>[] = [
  {
    key: 'not_ready',
    label: ACCEPTANCE_STATUS_LABELS.not_ready,
    tone: ACCEPTANCE_STATUS_TONES.not_ready,
    description: '尚未进入验收阶段。',
  },
  {
    key: 'pending',
    label: ACCEPTANCE_STATUS_LABELS.pending,
    tone: ACCEPTANCE_STATUS_TONES.pending,
    description: '可以在详情页填写验收人姓名并通过验收。',
  },
  {
    key: 'passed',
    label: ACCEPTANCE_STATUS_LABELS.passed,
    tone: ACCEPTANCE_STATUS_TONES.passed,
    description: '系统已自动关单并保存验收人姓名与时间。',
  },
  {
    key: 'failed',
    label: ACCEPTANCE_STATUS_LABELS.failed,
    tone: ACCEPTANCE_STATUS_TONES.failed,
    description: '记录会重新打开，由修复人继续处理。',
  },
]

const FLOW_STEPS = [
  {
    title: '上报登记',
    description: '客户提交问题或需求后，由 OS 系统登记并默认归项目负责人。',
  },
  {
    title: '分派修复',
    description: '项目负责人在 OS 系统中分派修复人，员工继续在 OS 系统管理任务。',
  },
  {
    title: '处理反馈',
    description: '修复人更新进度与处理结果，门户展示服务端返回的最新信息。',
  },
  {
    title: '提交验收',
    description: '处理完成后进入待验收，记录显示在门户详情页与首页待验收提醒中。',
  },
  {
    title: '验收关单',
    description:
      '客户在详情页点击“验收通过”并填写验收人姓名，OS 系统自动关单并记录验收人与时间，门户同步显示已关闭；验收未通过会重新打开处理。',
  },
] as const
</script>

<template>
  <div class="flow-view">
    <header class="page-heading">
      <h1>流程说明</h1>
      <p class="page-heading__lead">门户展示 OS 系统返回的最新处理进度与验收状态。</p>
    </header>

    <section class="panel flow-panel" aria-labelledby="flow-steps-title">
      <h2 id="flow-steps-title">处理与验收流程</h2>
      <ol class="flow-steps">
        <li v-for="(step, index) in FLOW_STEPS" :key="step.title" class="flow-step">
          <span class="flow-step__index" aria-hidden="true">{{ index + 1 }}</span>
          <div class="flow-step__body">
            <h3>{{ step.title }}</h3>
            <p>{{ step.description }}</p>
          </div>
        </li>
      </ol>
    </section>

    <div class="legend-grid">
      <section class="panel legend-panel" aria-labelledby="status-legend-title">
        <h2 id="status-legend-title">处理进度</h2>
        <ul class="legend-list">
          <li v-for="item in STATUS_LEGEND" :key="item.key" class="legend-item">
            <ToneBadge :tone="item.tone" :label="item.label" />
            <span>{{ item.description }}</span>
          </li>
        </ul>
      </section>

      <section class="panel legend-panel" aria-labelledby="acceptance-legend-title">
        <h2 id="acceptance-legend-title">验收状态</h2>
        <ul class="legend-list">
          <li v-for="item in ACCEPTANCE_LEGEND" :key="item.key" class="legend-item">
            <ToneBadge :tone="item.tone" :label="item.label" />
            <span>{{ item.description }}</span>
          </li>
        </ul>
      </section>
    </div>

    <p class="flow-note">状态以 OS 系统返回为准，可在详情页点击“刷新状态”同步最新进度。</p>
  </div>
</template>

<style scoped>
.flow-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.page-heading__lead {
  margin-top: var(--space-2);
  color: var(--color-text-secondary);
}

.flow-panel,
.legend-panel {
  padding: var(--space-6);
}

.flow-steps {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: 0;
  margin-top: var(--space-5);
  list-style: none;
}

.flow-step {
  position: relative;
  display: flex;
  gap: var(--space-4);
}

.flow-step:not(:last-child)::before {
  position: absolute;
  top: 32px;
  bottom: calc(var(--space-5) * -1);
  left: 15px;
  width: 2px;
  background: var(--color-border);
  content: '';
}

.flow-step__index {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: 13px;
  font-weight: 700;
}

.flow-step__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding-top: 5px;
}

.flow-step__body p {
  color: var(--color-text-secondary);
  font-size: 14px;
}

.legend-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: var(--space-5);
}

.legend-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0;
  margin-top: var(--space-4);
  list-style: none;
}

.legend-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  color: var(--color-text-secondary);
  font-size: 13px;
}

.legend-item :deep(.badge) {
  flex: none;
  min-width: 78px;
  justify-content: center;
}

.flow-note {
  color: var(--color-text-muted);
  font-size: 13px;
}

@media (max-width: 520px) {
  .flow-panel,
  .legend-panel {
    padding: var(--space-5);
  }
}
</style>
