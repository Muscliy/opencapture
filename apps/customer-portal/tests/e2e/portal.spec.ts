import { expect, test, type Page } from '@playwright/test'

async function collectConsoleErrors(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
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

test('客户门户主流程：手填项目代号、共用密钥、问题需求入口、验收关单与状态同步', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)

  await page.goto('/')
  await expect(page).toHaveTitle('泰源合 客户门户')
  await expect(page.locator('.missing-link__product')).toHaveText('泰源合 客户门户')
  await expect(page.getByRole('heading', { name: '进入项目门户' })).toBeVisible()
  await expect(page.getByText('本地模拟模式')).toBeVisible()
  await expect(page.locator('#portal-project-code')).toHaveValue('')
  await expect(page.locator('.demo-links')).toHaveCount(0)
  await expect(page.getByText('本地模拟入口')).toHaveCount(0)
  await expect(page.getByText('示例项目')).toHaveCount(0)
  await expect(page.getByText('demo-project')).toHaveCount(0)
  await expect(page.getByText('yabo')).toHaveCount(0)

  await page.getByLabel('项目代号', { exact: true }).fill('demo-project')
  await page.getByRole('button', { name: '继续' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project$/)
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  await expect(page.locator('.access-view__product')).toHaveText('泰源合 客户门户')
  await expect(page.getByText('本地模拟密钥')).toBeVisible()
  await page.screenshot({ path: 'test-results/desktop-access.png', fullPage: true })

  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.getByText('请输入访问密钥')).toBeVisible()

  const keyInput = page.getByLabel('访问密钥', { exact: true })
  await keyInput.fill('wrong-key')
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.getByRole('alert')).toContainText('访问密钥无效或已失效，请重新输入。')
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()

  await page.getByRole('button', { name: '填入' }).click()
  await expect(keyInput).toHaveValue('demo-portal-key')
  await page.getByRole('button', { name: '进入门户' }).click()

  await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
  await expect(page).toHaveTitle('泰源合 客户门户')
  await expect(page.locator('.portal-sidebar .brand__name')).toHaveText('泰源合 客户门户')
  await expect(page.locator('.portal-topbar__label')).toHaveText('泰源合 客户门户')
  await expect(page.locator('.portal-footer')).toContainText('泰源合 客户门户')
  await expect(page.getByText('Bugtags 客户门户')).toHaveCount(0)
  await expect(page.locator('.portal-sidebar .brand__sub')).toContainText('demo-project')
  await expect(page.locator('.portal-sidebar')).toBeVisible()
  await expect(page.locator('.portal-nav__link')).toHaveText(['首页', '问题', '需求', '使用教程', '流程说明'])
  await expect(page.getByRole('button', { name: '退出当前项目访问' })).toBeVisible()
  await expect(page.getByText('2 条记录等待验收')).toBeVisible()
  await expect(page.locator('.entry-card')).toHaveCount(4)
  const storageAfterLogin = await page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(localStorage)),
    session: Object.fromEntries(Object.entries(sessionStorage)),
  }))
  expect(Object.keys(storageAfterLogin.session)).toEqual([])
  expect(JSON.stringify(storageAfterLogin.local)).not.toContain('demo-portal-key')
  expect(storageAfterLogin.local['bugtags.mock.sessions.v1']).toContain('demo-project')
  await page.screenshot({ path: 'test-results/desktop-home.png', fullPage: true })

  await page.locator('.entry-card--bug').click()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.issue-workspace--list')).toBeVisible()
  await expect(page.locator('.issue-placeholder')).toContainText('选择一个问题查看详情')
  await expect(page.locator('.issue-row')).toHaveCount(4)
  const pendingIssueRow = page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' })
  await expect(pendingIssueRow).toContainText('#103')
  await expect(pendingIssueRow).toContainText('已解决')
  await expect(pendingIssueRow).not.toContainText('上报人')
  await expect(page.locator('.issue-row__title', { hasText: '扫码上料后工单状态未刷新' })).toHaveCSS(
    'overflow-wrap',
    'anywhere',
  )

  await page.screenshot({ path: 'test-results/desktop-issues.png', fullPage: true })
  await pendingIssueRow.click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-workspace--detail')).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await expect(page.locator('.timeline__step--current')).toContainText('已解决')
  await expect(page.locator('.info-panel')).toContainText('李工')
  await expect(page.locator('.content-panel', { hasText: '处理结果' })).toContainText(
    '已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。',
  )

  await page.screenshot({ path: 'test-results/desktop-detail.png', fullPage: true })
  await page.getByRole('button', { name: '验收并关闭', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('验收人姓名')).toBeFocused()
  await page.screenshot({ path: 'test-results/desktop-dialog.png' })
  await dialog.getByRole('button', { name: '确认验收通过' }).click()
  await expect(dialog.getByText('请填写验收人姓名')).toBeVisible()
  await dialog.getByLabel('验收人姓名').fill('张三')
  await dialog.getByRole('button', { name: '确认验收通过' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: '验收通过，记录已关闭' })).toBeVisible()
  await expect(page.locator('.acceptance-result')).toContainText('验收人：张三')
  await expect(page.locator('.acceptance-result')).toContainText(/\d{4}年\d{2}月\d{2}日 \d{2}:\d{2}/)
  await expect(page.locator('.detail-header__badges')).toContainText('已关闭')
  await expect(page.locator('.detail-header__badges')).toContainText('验收通过')
  await page.screenshot({ path: 'test-results/desktop-detail-closed.png', fullPage: true })

  await page.reload()
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.acceptance-result')).toContainText('验收人：张三')

  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues$/)
  await expect(page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' })).toContainText('已关闭')

  await page.locator('.portal-nav__link', { hasText: '需求' }).click()
  await expect(page.getByRole('heading', { name: '需求', exact: true })).toBeVisible()
  await expect(page.locator('.report-table__row')).toHaveCount(2)

  await page.locator('.portal-nav__link', { hasText: '流程说明' }).click()
  await expect(page.getByRole('heading', { name: '流程说明', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '验收关单' })).toBeVisible()
  await expect(page.getByText('员工继续在 OS 系统管理任务')).toBeVisible()
  await page.screenshot({ path: 'test-results/desktop-flow.png', fullPage: true })

  await page.getByRole('button', { name: '退出当前项目访问' }).click()
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  const sessionsAfterLogout = await page.evaluate(() => localStorage.getItem('bugtags.mock.sessions.v1'))
  expect(sessionsAfterLogout ?? '').not.toContain('demo-project')
  await page.reload()
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()

  expect(consoleErrors).toEqual([])
})

test('左侧栏与问题状态 Tabs：可靠数量、筛选、明细返回保留 Tab、需求保持表格', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await loginViaUi(page)
  await expect(page.locator('.portal-sidebar')).toBeVisible()
  await expect(page.locator('.portal-project .brand__sub')).toContainText('示例项目 · demo-project')

  await page.locator('.portal-nav__link', { hasText: '问题' }).click()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.status-tabs')).toBeVisible()
  const tabTexts = (await page.locator('.status-tabs .el-tabs__item').allInnerTexts()).map((text) =>
    text.replace(/\s+/g, ''),
  )
  expect(tabTexts).toEqual(['全部4', '打开1', '重新打开0', '进行中1', '已解决1', '已关闭1'])
  await expect(page.locator('.issue-row')).toHaveCount(4)
  for (const label of ['全部', '打开', '重新打开', '进行中', '已解决', '已关闭']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${label}(?:\\s|$)`) })).toBeVisible()
  }

  await page.locator('.status-tabs .el-tabs__item', { hasText: '已解决' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await expect(page.locator('.issue-row')).toHaveCount(1)
  const pendingRow = page.locator('.issue-row')
  await expect(pendingRow).toContainText('扫码上料后工单状态未刷新')
  await expect(pendingRow).toContainText('#103')
  await expect(pendingRow).toContainText('已解决')
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('已解决')

  await pendingRow.click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-workspace--detail')).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('已解决')
  await expect(page.locator('.issue-row')).toHaveCount(1)

  await page.locator('.status-tabs .el-tabs__item', { hasText: '已关闭' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=closed$/)
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('登录页提示文案错别字')
  await expect(page.locator('.issue-row')).toContainText('已关闭')

  await page.locator('.status-tabs .el-tabs__item', { hasText: '全部' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues$/)
  await expect(page.locator('.issue-row')).toHaveCount(4)

  await page.locator('.portal-nav__link', { hasText: '需求' }).click()
  await expect(page.getByRole('heading', { name: '需求', exact: true })).toBeVisible()
  await expect(page.locator('.status-tabs')).toHaveCount(0)
  await expect(page.locator('.report-table__row')).toHaveCount(2)
  expect(consoleErrors).toEqual([])
})

test('宽屏问题分栏使用可用宽度，左栏筛选与紧凑列表对齐、右栏详情同页显示', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await page.setViewportSize({ width: 1600, height: 960 })
  await loginViaUi(page)
  await page.locator('.portal-nav__link', { hasText: '问题' }).click()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.portal-main')).toHaveClass(/portal-main--wide/)
  await expect(page.locator('.portal-sidebar')).toBeVisible()
  await expect(page.locator('.issue-row')).toHaveCount(4)
  await expect(page.locator('.issue-placeholder')).toBeVisible()

  const wideLayout = await page.evaluate(() => {
    const main = document.querySelector('.portal-main')
    const heading = document.querySelector('.page-heading')
    const firstTab = document.querySelector('.status-tabs .el-tabs__item')
    const list = document.querySelector('.issue-list')
    const side = document.querySelector('.issue-workspace__side')
    const detailPane = document.querySelector('.issue-workspace__main')
    if (!main || !heading || !firstTab || !list || !side || !detailPane) {
      throw new Error('missing layout element')
    }
    return {
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      mainWidth: main.getBoundingClientRect().width,
      headingLeft: heading.getBoundingClientRect().left,
      tabLeft: firstTab.getBoundingClientRect().left,
      listLeft: list.getBoundingClientRect().left,
      sideWidth: side.getBoundingClientRect().width,
      sideRight: side.getBoundingClientRect().right,
      detailPaneWidth: detailPane.getBoundingClientRect().width,
      lastTabRight:
        document.querySelector('.status-tabs .el-tabs__item:last-child')?.getBoundingClientRect().right ?? 0,
    }
  })
  expect(wideLayout.scrollWidth).toBeLessThanOrEqual(wideLayout.viewportWidth)
  expect(wideLayout.mainWidth).toBeGreaterThan(1300)
  expect(wideLayout.sideWidth).toBeGreaterThanOrEqual(300)
  expect(wideLayout.detailPaneWidth).toBeGreaterThan(800)
  expect(Math.abs(wideLayout.headingLeft - wideLayout.tabLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(wideLayout.headingLeft - wideLayout.listLeft)).toBeLessThanOrEqual(1)
  expect(wideLayout.lastTabRight).toBeLessThanOrEqual(wideLayout.sideRight + 1)
  await page.screenshot({ path: 'test-results/desktop-wide-issues.png', fullPage: true })

  await page.locator('.status-tabs .el-tabs__item', { hasText: '已解决' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.locator('.issue-workspace--detail')).toBeVisible()
  await expect(page.locator('.issue-row--selected')).toContainText('#103')
  await expect(page.locator('.issue-placeholder')).toHaveCount(0)
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await expect(page.locator('.issue-row')).toHaveCount(1)

  await page.locator('.portal-nav__link', { hasText: '需求' }).click()
  await expect(page.getByRole('heading', { name: '需求', exact: true })).toBeVisible()
  await expect(page.locator('.portal-main')).not.toHaveClass(/portal-main--wide/)
  await expect(page.locator('.report-table__row')).toHaveCount(2)
  const requestsWidth = await page.locator('.portal-main').evaluate((element) => element.getBoundingClientRect().width)
  expect(requestsWidth).toBeLessThan(wideLayout.mainWidth)
  expect(consoleErrors).toEqual([])
})

test('项目密钥隔离：B 项目拒绝 A 项目密钥并展示独立项目', async ({ page }) => {
  await page.goto('/#/p/demo-project-b')
  await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key')
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.getByRole('alert')).toContainText('访问密钥无效或已失效')

  await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key-b')
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.locator('.brand__sub')).toContainText('示例项目 B · demo-project-b')
  await expect(page.getByText('共 2 条记录')).toBeVisible()
  await expect(page.getByText('设备点检表保存后图片模糊')).toHaveCount(0)

  await page.locator('.entry-card--bug').click()
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-row')).toContainText('设备点检表保存后图片模糊')
})

test('列表标题链接支持键盘进入详情，表格列与长标题可读', async ({ page }) => {
  const consoleErrors = await collectConsoleErrors(page)
  await page.goto('/#/p/demo-project')
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  await page.getByRole('button', { name: '填入' }).click()
  await page.getByRole('button', { name: '进入门户' }).click()
  await page.locator('.entry-card--request').click()
  await expect(page.getByRole('heading', { name: '需求', exact: true })).toBeVisible()
  await expect(page.locator('.report-table__row')).toHaveCount(2)
  const titleLink = page.locator('.report-table__title-link', { hasText: '希望支持按班次汇总不良品数量' })
  await expect(titleLink).toBeVisible()
  await titleLink.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/104$/)
  await expect(page.getByRole('heading', { name: '希望支持按班次汇总不良品数量' })).toBeVisible()
  expect(consoleErrors).toEqual([])
})

test.describe('窄屏布局', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('移动端页面无横向溢出，详情与验收弹窗可用', async ({ page }) => {
    const consoleErrors = await collectConsoleErrors(page)
    await page.goto('/#/p/demo-project')
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await page.getByRole('button', { name: '填入' }).click()
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
  await expect(page.locator('.portal-topbar__label')).toHaveText('泰源合 客户门户')
  await expectNoHorizontalOverflow(page)
  await expect(page.locator('.portal-sidebar')).toBeHidden()
  await expect(page.getByRole('button', { name: '打开导航' })).toBeVisible()
  await page.screenshot({ path: 'test-results/mobile-home.png', fullPage: true })

  await page.getByRole('button', { name: '打开导航' }).click()
  await expect(page.locator('.portal-sidebar')).toBeVisible()
  await expect(page.getByRole('button', { name: '退出当前项目访问' })).toBeVisible()
  await page.screenshot({ path: 'test-results/mobile-sidebar.png', fullPage: true })
  await page.locator('.portal-nav__link', { hasText: '问题' }).click()
  await expect(page.locator('.portal-sidebar')).toBeHidden()
  await expect(page.getByRole('heading', { name: '问题', exact: true })).toBeVisible()
  await expect(page.locator('.status-tabs')).toBeVisible()
  await expect(page.locator('.issue-workspace--list')).toBeVisible()
  await expect(page.locator('.issue-placeholder')).toBeHidden()
  await expect(page.locator('.issue-row')).toHaveCount(4)
  await expectNoHorizontalOverflow(page)
  await page.locator('.status-tabs .el-tabs__item', { hasText: '已解决' }).click()
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expectNoHorizontalOverflow(page)
  await page.screenshot({ path: 'test-results/mobile-issues.png', fullPage: true })

  await page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expect(page.locator('.issue-list-pane')).toBeHidden()
  await expect(page.locator('.issue-placeholder')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await page.screenshot({ path: 'test-results/mobile-detail.png', fullPage: true })

  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/issues\?status=pending_acceptance$/)
  await expect(page.locator('.status-tabs .el-tabs__item.is-active')).toContainText('已解决')
  await expect(page.locator('.issue-row')).toHaveCount(1)
  await expect(page.locator('.issue-list-pane')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.locator('.issue-row', { hasText: '扫码上料后工单状态未刷新' }).click()
  await expect(page).toHaveURL(/#\/p\/demo-project\/reports\/103\?status=pending_acceptance$/)
  await expect(page.getByRole('heading', { name: '扫码上料后工单状态未刷新' })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.getByRole('button', { name: '验收并关闭', exact: true }).click()
  const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const box = await dialog.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(390)
    await page.screenshot({ path: 'test-results/mobile-dialog.png' })
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: '打开导航' }).click()
  await expect(page.locator('.portal-sidebar')).toBeVisible()
  await page.locator('.portal-nav__link', { hasText: '流程说明' }).click()
  await expect(page.locator('.portal-sidebar')).toBeHidden()
  await expect(page.getByRole('heading', { name: '流程说明', exact: true })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await page.screenshot({ path: 'test-results/mobile-flow.png', fullPage: true })

    expect(consoleErrors).toEqual([])
  })
})


test('客户只能验收关闭已解决的问题，并可填写原因重新打开已关闭的问题', async ({ page }) => {
  await loginViaUi(page)
  await page.goto('/#/p/demo-project/reports/102')
  await expect(page.locator('.detail-header__current-status')).toContainText('进行中')
  await expect(page.getByRole('button', { name: '验收并关闭' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '重新打开' })).toHaveCount(0)

  await page.goto('/#/p/demo-project/reports/103')
  await expect(page.locator('.detail-header__current-status')).toContainText('已解决')
  await page.getByRole('button', { name: '验收并关闭' }).click()
  await page.getByLabel('验收人姓名').fill('验收操作员')
  await page.getByRole('button', { name: '确认验收通过' }).click()
  await expect(page.locator('.detail-header__current-status')).toContainText('已关闭')
  await page.getByRole('button', { name: '重新打开' }).click()
  await page.getByRole('button', { name: '确认重新打开' }).click()
  await expect(page.getByRole('alert')).toContainText('请填写重新打开原因')
  await page.getByLabel('重新打开原因').fill('重新连接后又出现了相同问题')
  await page.getByRole('button', { name: '确认重新打开' }).click()
  await expect(page.locator('.detail-header__current-status')).toContainText('重新打开')
  await expect(page.getByText('重新连接后又出现了相同问题', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '验收并关闭' })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.detail-header__current-status')).toContainText('重新打开')
});
