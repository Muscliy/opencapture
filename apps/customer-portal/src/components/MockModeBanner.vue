<template>
  <div class="mock-banner" role="note">
    <span class="mock-banner__dot" aria-hidden="true"></span>
    <span class="mock-banner__text">
      <strong>本地模拟模式</strong>
      <span>当前展示浏览器内模拟数据，未连接 <span class="mock-banner__nowrap">OS 系统</span></span>
    </span>
  </div>
</template>

<style scoped>
.mock-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: 8px var(--space-4);
  background: var(--color-warning-soft);
  border-bottom: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
}

.mock-banner__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-warning);
}

.mock-banner__text {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0 6px;
}

.mock-banner__text strong {
  font-weight: 700;
}

.mock-banner__nowrap {
  white-space: nowrap;
}

@media (max-width: 480px) {
  .mock-banner {
    padding: 7px var(--space-3);
    font-size: 12px;
  }
}
</style>
