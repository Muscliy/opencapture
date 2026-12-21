import { expect, test, type Page } from '@playwright/test'

async function collectConsoleErrors(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => {
    errors.push(error.message)
  })
  return errors
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

async function loginViaUi(page: Page, projectCode = 'demo-project', key = 'demo-portal-key'): Promise<void> {
  await page.goto(`/#/p/${projectCode}`)
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  await page.getByLabel('访问密钥', { exact: true }).fill(key)
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.locator('.brand__sub')).toContainText(projectCode)
}

test('问题页分栏：左栏紧凑选中高亮、详情切换复用左栏、浏览器历史与筛选保留', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await loginViaUi(page)
  await page.locator('.portal-nav__link', { hasText: '问题' }).click()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.issue-workspace--list')).toBeVisible()
  await expect(page.locator('.issue-placeholder')).toContainText('选择一个问题查看详情')
  await expect(page.locator('.issue-row')).toHaveCount(4)
  await expect(page.locator('.issue-row--selected')).toHaveCount(0)

  const pendingRow = page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' })
  await expect(pendingRow).toContainText('#103')
  await expect(pendingRow).toContainText('待验收')
  const rowBox = await pendingRow.boundingBox()
  expect(rowBox).not.toBeNull()
  expect(rowBox!.height).toBeLessThan(100)

  const sideBox = await page.locator('.issue-workspace__side').boundingBox()
  expect(sideBox).not.toBeNull()
  for (const label of ['全部', '待处理', '处理中', '待验收', '已关闭']) {
    const tab = page.locator('.status-tabs .el-tabs__item', { hasText: label })
    await expect(tab).toBeVisible()
    const tabBox = await tab.boundingBox()
    expect(tabBox).not.toBeNull()
    expect(tabBox!.x + tabBox!.width).toBeLessThanOrEqual(sideBox!.x + sideBox!.width + 1)
  }
  await page.screenshot({ path: 'test-results/desktop-issue-split-list.png', fullPage: true })

  await pendingRow.click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-workspace--detail')).toBeVisible()
  await expect(page.locator('.issue-list-pane')).toBeVisible()
  const selected = page.locator('.issue-row--selected')
  await expect(selected).toContainText('#103')
  await expect(selected).toHaveAttribute('aria-current', 'page')
  const selectedStyle = await selected.evaluate((element) => ({
    background: getComputedStyle(element).backgroundColor,
    borderLeft: getComputedStyle(element).borderLeftColor,
  }))
  const normalStyle = await page
    .locator('.issue-row:not(.issue-row--selected)')
    .first()
    .evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      borderLeft: getComputedStyle(element).borderLeftColor,
    }))
  expect(selectedStyle.background).not.toBe(normalStyle.background)
  expect(selectedStyle.borderLeft).not.toBe(normalStyle.borderLeft)

  await page.locator('.issue-row', { hasText: '模具保养记录导出缺少操作员列' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/102$/)
  await expect(page.getByRole('heading', { name: '模具保养记录导出缺少操作员列' })).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#102')
  await expect(page.locator('.issue-list-pane')).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(4)

  await page.goBack()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await page.goForward()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/102$/)
  await expect(page.getByRole('heading', { name: '模具保养记录导出缺少操作员列' })).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#102')

  await page.locator('.status-tabs .el-tabs__item', { hasText: '待验收' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/102\?status=pending_acceptance$/)
  await expect(page.getByRole('heading', { name: '模具保养记录导出缺少操作员列' })).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('扫码上料后工单状态未刷新')
  await expect(page.locator('.issue-row--selected')).toHaveCount(0)

  await page.locator('.issue-row').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('待验收')
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-placeholder')).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  expect(consoleErrors).toEqual([])
})

test('问题详情直达与验收授权：登录后分栏复用右栏详情，验收同步左侧选中项与状态', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/#/p/demo-project/reports/103')
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(0)
  await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key')
  await page.getByRole('button', { name: '进入门户' }).click()

  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-workspace--detail')).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(4)
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await expect(page.locator('.detail-header__badges')).toContainText('待验收')
  await expect(page.locator('.detail-header__badges')).toContainText('当前状态')
  await expect(page.locator('.detail-header__meta')).toContainText('陈工')
  await expect(page.locator('.detail-header__meta')).toContainText(/2026年12月17日 \d{2}:\d{2}/)
  await expect(page.locator('.detail-header__meta')).toContainText('修复人：李工')
  await expect(page.locator('.detail-topbar__actions-label')).toHaveText('客户可用操作')
  await expect(page.getByRole('button', { name: '刷新状态' })).toBeVisible()
  await expect(page.locator('.acceptance-cta')).toBeVisible()
  await expect(page.locator('.info-panel')).toContainText('李工')
  await expect(page.locator('.info-row', { hasText: '验收人' })).toContainText('—')
  await expect(page.locator('.content-panel', { hasText: '问题描述' })).toContainText(
    '扫码上料成功后，工单看板仍停留在“待上料”状态',
  )
  await expect(page.locator('.content-panel', { hasText: '处理结果' })).toContainText(
    '已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。',
  )
  const image = page.locator('.screenshot-panel img')
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0))
    .toBe(true)
  await page.screenshot({ path: 'test-results/desktop-issue-split-detail.png', fullPage: true })

  await page.getByRole('button', { name: '验收通过', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('验收人姓名').fill('张三')
  await dialog.getByRole('button', { name: '确认验收通过' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: '验收通过，记录已关闭' })).toBeVisible()
  await expect(page.locator('.detail-header__badges')).toContainText('已关闭')
  await expect(page.locator('.acceptance-result')).toContainText('验收人：张三')
  await expect(page.locator('.acceptance-result')).toContainText(/\d{4}年\d{2}月\d{2}日 \d{2}:\d{2}/)
  await expect(page.locator('.info-panel')).toContainText('张三')
  await expect(page.locator('.info-row', { hasText: '验收时间' })).toContainText(/\d{4}年\d{2}月\d{2}日 \d{2}:\d{2}/)
  await expect(page.getByRole('button', { name: '验收通过', exact: true })).toHaveCount(0)

  const selected = page.locator('.issue-row--selected')
  await expect(selected).toContainText('#103')
  await expect(selected).toContainText('已关闭')
  await expect(selected).not.toContainText('待验收')
  const tabTexts = (await page.locator('.status-tabs .el-tabs__item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ''),
  )
  expect(tabTexts).toEqual(['全部4', '待处理1', '处理中1', '待验收0', '已关闭2'])
  const detailLayout = await page.evaluate(() => {
    const selectors = ['.detail-header', '.info-panel', '.acceptance-result', '.detail-view']
    return selectors.map((selector) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`missing ${selector}`)
      return {
        selector,
        overflow: element.scrollWidth - element.clientWidth,
      }
    })
  })
  for (const item of detailLayout) {
    expect(item.overflow, item.selector).toBeLessThanOrEqual(1)
  }
  await expectNoHorizontalOverflow(page)
  await page.screenshot({ path: 'test-results/desktop-issue-split-closed.png', fullPage: true })

  await page.locator('.status-tabs .el-tabs__item', { hasText: '待验收' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.locator('.issue-row')).toHaveCount(0)
  await expect(page.locator('.issue-placeholder')).toHaveCount(0)
  await expect(page.getByText('暂无待验收问题')).toBeVisible()
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await page.locator('.status-tabs .el-tabs__item', { hasText: '已关闭' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=closed$/)
  await expect(page.locator('.issue-row')).toHaveCount(2)
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await expect(page.locator('.issue-row--selected')).toContainText('已关闭')
  await expect(page.locator('.back-link')).toHaveAttribute('href', '#/p/demo-project/issues?status=closed')
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=closed$/)
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('已关闭')
  await expect(page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' })).toContainText('已关闭')
  await expect(page.locator('.issue-placeholder')).toBeVisible()
  expect(consoleErrors).toEqual([])
})

test('问题左栏定位：按编号或标题检索并与状态筛选组合，URL、详情选中与返回保留', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await loginViaUi(page)
  await page.locator('.portal-nav__link', { hasText: '问题' }).click()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(4)

  const locator = page.getByLabel('按编号或标题定位问题')
  await expect(locator).toBeVisible()
  await locator.fill('103')
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?q=103$/)
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('#103')
  await expect(page.locator('.issue-row')).toContainText('扫码上料后工单状态未刷新')
  await expect(page.locator('.page-heading__meta')).toHaveText('共 1 条')
  expect(
    (await page.locator('.status-tabs .el-tabs__item').allInnerTexts()).map((text) => text.replace(/\s+/g, '')),
  ).toEqual(['全部1', '待处理0', '处理中0', '待验收1', '已关闭0'])

  await locator.fill('模具')
  await expect
    .poll(() => page.evaluate(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('q')))
    .toBe('模具')
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('#102')
  await expect(page.locator('.issue-row')).toContainText('模具保养记录导出缺少操作员列')

  await locator.fill('不存在')
  await expect(page.locator('.issue-row')).toHaveCount(0)
  await expect(page.getByText('未找到匹配的问题')).toBeVisible()
  await expect(page.getByText('没有编号或标题匹配“不存在”的问题')).toBeVisible()
  await page.getByRole('button', { name: '清除定位' }).click()
  await expect
    .poll(() => page.evaluate(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('q')))
    .toBeNull()
  await expect(page.locator('.issue-row')).toHaveCount(4)

  await locator.fill('扫码')
  await page.locator('.status-tabs .el-tabs__item', { hasText: '待验收' }).click()
  await expect(page.locator('.issue-row')).toHaveCount(1)
  const query = await page.evaluate(() => ({
    status: new URLSearchParams(location.hash.split('?')[1] ?? '').get('status'),
    q: new URLSearchParams(location.hash.split('?')[1] ?? '').get('q'),
  }))
  expect(query).toEqual({ status: 'pending_acceptance', q: '扫码' })
  await page.locator('.issue-row').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance&q=/)
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await expect(page.locator('.back-link')).toHaveAttribute('href', /status=pending_acceptance&q=%E6%89%AB%E7%A0%81/)
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance&q=%E6%89%AB%E7%A0%81/)
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('待验收')
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('#103')
  await expect(page.locator('.issue-row--selected')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  expect(consoleErrors).toEqual([])
})

test.describe('窄屏问题分栏', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('直达问题详情仅显示详情，返回列表保留筛选且列表/详情均无整页横溢', async ({ page }) => {
    const consoleErrors = await collectConsoleErrors(page)
    await page.goto('/#/p/demo-project/reports/103?status=pending_acceptance')
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await page.getByRole('button', { name: '填入' }).click()
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
    await expect(page.locator('.issue-workspace--detail')).toBeVisible()
    await expect(page.locator('.issue-list-pane')).toBeHidden()
    await expect(page.locator('.issue-placeholder')).toHaveCount(0)
    await expect(page.locator('.acceptance-cta')).toBeVisible()
    await expect(page.locator('.back-link')).toHaveAttribute(
      'href',
      '#/p/demo-project/issues?status=pending_acceptance',
    )
    await expectNoHorizontalOverflow(page)
    await page.screenshot({ path: 'test-results/mobile-issue-split-detail.png', fullPage: true })

    await page.locator('.back-link').click()
    await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
    await expect(page.locator('.issue-workspace--list')).toBeVisible()
    await expect(page.locator('.issue-list-pane')).toBeVisible()
    await expect(page.locator('.issue-placeholder')).toBeHidden()
    await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('待验收')
    await expect(page.locator('.issue-row')).toHaveCount(1)
    await expect(page.locator('.issue-row')).toContainText('扫码上料后工单状态未刷新')
    const locator = page.getByLabel('按编号或标题定位问题')
    await locator.fill('不存在')
    await expect(page.locator('.issue-row')).toHaveCount(0)
    await expect(page.getByText('未找到匹配的问题')).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await page.getByRole('button', { name: '清除定位' }).click()
    await locator.fill('扫码')
    await expect(page.locator('.issue-row')).toHaveCount(1)
    await locator.fill('')
    await expect(page.locator('.issue-row')).toHaveCount(1)
    await expectNoHorizontalOverflow(page)
    await page.screenshot({ path: 'test-results/mobile-issue-split-list.png', fullPage: true })
    expect(consoleErrors).toEqual([])
  })
})
