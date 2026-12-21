// Regression: ISSUE-005 — mock portal exposes a clearly-labelled synthetic screenshot
// Found by /qa on 2026-12-21
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { describe, expect, it } from 'vitest'

import { createMockPortal } from '@/mock/mockPortal'

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

describe('mockPortal screenshot regression', () => {
  it('ISSUE-005 返回带本地模拟标识的合成截图', async () => {
    const portal = createMockPortal({ latencyMs: 0, storage: null })
    await portal.login('demo-project', 'demo-portal-key')
    const blob = await portal.getReportScreenshot('demo-project', 103)

    expect(blob.type).toBe('image/svg+xml')
    expect(blob.size).toBeGreaterThan(0)
    const text = await readBlobText(blob)
    expect(text).toContain('本地模拟截图')
    expect(text).toContain('未连接 OS 系统')
    expect(text).toContain('扫码上料后工单状态未刷新')
  })

  it('ISSUE-005 截图遵守项目会话隔离与记录不存在错误', async () => {
    const portal = createMockPortal({ latencyMs: 0, storage: null })
    await portal.login('demo-project', 'demo-portal-key')

    await expect(portal.getReportScreenshot('demo-project-b', 201)).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_required',
    })
    await expect(portal.getReportScreenshot('demo-project', 999)).rejects.toMatchObject({
      kind: 'not_found',
    })
  })
})
