// Browser regression coverage for gstack /qa findings.
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { expect, test, type Page } from '@playwright/test'

async function loginViaUi(page: Page, projectCode = 'demo-project'): Promise<void> {
  const key = projectCode === 'demo-project' ? 'demo-portal-key' : 'demo-portal-key-b'
  await page.goto(`/#/p/${projectCode}`)
  await page.getByLabel('访问密钥', { exact: true }).fill(key)
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.locator('.brand__sub')).toContainText(projectCode)
}

test.describe('QA regressions', () => {
  test('ISSUE-001/ISSUE-005 需求详情显示“需求描述”与本地模拟截图', async ({ page }) => {
    await loginViaUi(page)
    await page.goto('/#/p/demo-project/reports/104')
    await expect(page.getByRole('heading', { name: '希望支持按班次汇总不良品数量' })).toBeVisible()

    const descriptionPanel = page.locator('.content-panel').filter({ hasText: '需求描述' })
    await expect(descriptionPanel.getByRole('heading', { name: '需求描述' })).toBeVisible()

    const screenshotPanel = page.locator('.screenshot-panel')
    await expect(screenshotPanel.getByRole('heading', { name: '截图' })).toBeVisible()
    const image = screenshotPanel.locator('img')
    await expect(image).toHaveAttribute('alt', '需求截图：希望支持按班次汇总不良品数量')
    await expect(image).toHaveAttribute('src', /^blob:/)
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0))
      .toBe(true)
    await expect(screenshotPanel.getByRole('link', { name: '在新窗口查看大图' })).toBeVisible()
    await page.screenshot({ path: 'test-results/after-request-detail-screenshot.png', fullPage: true })
  })

  test('ISSUE-002/ISSUE-004 验收弹窗焦点陷阱、焦点恢复与短视口可滚动', async ({ page }) => {
    await loginViaUi(page)
    await page.setViewportSize({ width: 320, height: 320 })
    await page.goto('/#/p/demo-project/reports/103')
    await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()

    const trigger = page.getByRole('button', { name: '验收并关闭', exact: true })
    await trigger.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const input = dialog.getByLabel('验收人姓名')
    await expect(input).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')

    // 初始打开时弹窗不应被视口上边缘裁切；短视口下通过背景滚动访问全部操作。
    const dialogBox = await dialog.boundingBox()
    expect(dialogBox).not.toBeNull()
    expect(dialogBox!.y).toBeGreaterThanOrEqual(0)
    expect(dialogBox!.width).toBeLessThanOrEqual(320)
    const backdropScrollable = await page
      .locator('.dialog-backdrop')
      .evaluate((element) => element.scrollHeight > element.clientHeight)
    expect(backdropScrollable).toBe(true)

    const activeInsideDialog = async (): Promise<boolean> =>
      page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))
    const activeLabel = async (): Promise<string> =>
      page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim())

    await page.keyboard.press('Tab')
    expect(await activeInsideDialog()).toBe(true)
    expect(await activeLabel()).toBe('取消')
    await page.keyboard.press('Tab')
    expect(await activeInsideDialog()).toBe(true)
    expect(await activeLabel()).toBe('确认验收通过')
    await page.keyboard.press('Tab')
    expect(await activeInsideDialog()).toBe(true)
    expect(await activeLabel()).toBe('关闭')
    await page.keyboard.press('Tab')
    expect(await activeInsideDialog()).toBe(true)
    expect(await activeLabel()).toBe('')
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('acceptor-name')

    await page.getByRole('button', { name: '关闭', exact: true }).focus()
    await page.keyboard.press('Shift+Tab')
    expect(await activeInsideDialog()).toBe(true)
    expect(await activeLabel()).toBe('确认验收通过')

    const cancel = page.getByRole('button', { name: '取消' })
    await page.locator('.dialog-backdrop').evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    await page.waitForTimeout(50)
    const cancelBox = await cancel.boundingBox()
    expect(cancelBox).not.toBeNull()
    expect(cancelBox!.y).toBeGreaterThanOrEqual(0)
    expect(cancelBox!.y + cancelBox!.height).toBeLessThanOrEqual(320.5)
    await page.screenshot({ path: 'test-results/after-short-viewport-dialog.png' })

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  })

  test('ISSUE-003 输入新访问密钥后旧错误提示立即消失', async ({ page }) => {
    await page.goto('/#/p/demo-project')
    const keyInput = page.getByLabel('访问密钥', { exact: true })
    await keyInput.fill('wrong-key')
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.locator('#portal-access-error')).toContainText('访问密钥无效或已失效')
    await keyInput.fill('demo-portal-key')
    await expect(page.locator('#portal-access-error')).toHaveCount(0)
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
  })
})
