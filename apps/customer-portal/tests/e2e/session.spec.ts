// Device session persistence and project switch E2E coverage.
import { chromium, expect, test, type Page } from '@playwright/test'

const BASE_URL = `http://127.0.0.1:${process.env.BUGTAGS_E2E_PORT ?? 4173}`
const CHANNEL = process.env.BUGTAGS_E2E_CHANNEL ?? 'chrome'
const SESSION_EXPIRED_TEXT = '登录已失效，请重新输入访问密钥。'

async function loginViaUi(page: Page, projectCode = 'demo-project'): Promise<void> {
  const key = projectCode === 'demo-project' ? 'demo-portal-key' : 'demo-portal-key-b'
  await enterProjectCode(page, projectCode)
  await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
  await page.getByLabel('访问密钥', { exact: true }).fill(key)
  await page.getByRole('button', { name: '进入门户' }).click()
  await expect(page.locator('.brand__sub')).toContainText(projectCode)
}

async function enterProjectCode(page: Page, projectCode: string): Promise<void> {
  await page.goto(`${BASE_URL}/`)
  await expect(page.getByRole('heading', { name: '进入项目门户' })).toBeVisible()
  await expect(page.locator('#portal-project-code')).toHaveValue('')
  await expect(page.locator('.demo-links')).toHaveCount(0)
  await page.getByLabel('项目代号', { exact: true }).fill(projectCode)
  await page.getByRole('button', { name: '继续' }).click()
  await expect(page).toHaveURL(new RegExp(`#\\/p\\/${projectCode}$`))
}

test.describe('会话持久登录与浏览器重开', () => {
  test('首次登录后关闭浏览器再打开同一项目无需密钥，退出后保持未登录', async ({ browserName: _browserName }, testInfo) => {
    const userDataDir = testInfo.outputPath('persistent-profile')
    const launch = () =>
      chromium.launchPersistentContext(userDataDir, {
        channel: CHANNEL,
        locale: 'zh-CN',
        timezoneId: 'Asia/Shanghai',
        viewport: { width: 1280, height: 900 },
      })

    let context = await launch()
    let page = context.pages()[0] ?? (await context.newPage())
    await enterProjectCode(page, 'demo-project')
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key')
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
    await expect(page.getByText('本地模拟模式').first()).toBeVisible()
    await expect(page.getByText('共 6 条记录')).toBeVisible()

    const storageAfterLogin = await page.evaluate(() => ({
      local: JSON.stringify(Object.fromEntries(Object.entries(localStorage))),
      session: JSON.stringify(Object.fromEntries(Object.entries(sessionStorage))),
    }))
    expect(storageAfterLogin.local).not.toContain('demo-portal-key')
    expect(storageAfterLogin.session).toBe('{}')
    await context.close()

    // 关闭浏览器后重新打开根入口，手填同一项目代号：复用有效会话直接进入首页。
    context = await launch()
    page = context.pages()[0] ?? (await context.newPage())
    await enterProjectCode(page, 'demo-project')
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toHaveCount(0)
    await expect(page.getByText('本地模拟模式').first()).toBeVisible()
    await expect(page.getByText('共 6 条记录')).toBeVisible()

    // 项目切换隔离：同一浏览器打开未登录项目 B 仍需密钥。
    await enterProjectCode(page, 'demo-project-b')
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await enterProjectCode(page, 'demo-project')
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()

    // 退出后再次关闭/重开，同一项目保持未登录。
    await page.getByRole('button', { name: '退出当前项目访问' }).click()
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    const sessionsAfterLogout = await page.evaluate(() => localStorage.getItem('bugtags.mock.sessions.v1') ?? '')
    expect(sessionsAfterLogout).not.toContain('demo-project')
    await context.close()

    context = await launch()
    page = context.pages()[0] ?? (await context.newPage())
    await enterProjectCode(page, 'demo-project')
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await context.close()
  })

  test('会话过期、服务端撤销与活动请求撤销均回到密钥入口并提示登录失效', async ({ page }) => {
    await loginViaUi(page)
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
    await expect(page.getByText('共 6 条记录')).toBeVisible()

    // 会话过期：刷新后回到密钥入口并提示。
    await page.evaluate(() => {
      const raw = localStorage.getItem('bugtags.mock.sessions.v1')
      const sessions = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {}
      const current = sessions['demo-project']
      if (!current) throw new Error('missing mock session')
      current.expiresAt = '2000-01-01T00:00:00.000Z'
      sessions['demo-project'] = current
      localStorage.setItem('bugtags.mock.sessions.v1', JSON.stringify(sessions))
    })
    await page.reload()
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText(SESSION_EXPIRED_TEXT)
    const afterExpiry = await page.evaluate(() => localStorage.getItem('bugtags.mock.sessions.v1') ?? '')
    expect(afterExpiry).not.toContain('demo-project')

    // 重新登录后被服务端撤销：刷新后回到密钥入口并提示。
    await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key')
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
    await expect(page.getByText('共 6 条记录')).toBeVisible()
    await page.evaluate(() => {
      const raw = localStorage.getItem('bugtags.mock.sessions.v1')
      const sessions = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {}
      const current = sessions['demo-project']
      if (!current) throw new Error('missing mock session')
      current.revoked = true
      sessions['demo-project'] = current
      localStorage.setItem('bugtags.mock.sessions.v1', JSON.stringify(sessions))
    })
    await page.reload()
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText(SESSION_EXPIRED_TEXT)

    // 重新登录后在活动页面被撤销：下一次数据请求立即退回密钥入口。
    await page.getByLabel('访问密钥', { exact: true }).fill('demo-portal-key')
    await page.getByRole('button', { name: '进入门户' }).click()
    await expect(page.getByRole('heading', { name: '项目门户' })).toBeVisible()
    await expect(page.getByText('共 6 条记录')).toBeVisible()
    await page.evaluate(() => {
      const raw = localStorage.getItem('bugtags.mock.sessions.v1')
      const sessions = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {}
      const current = sessions['demo-project']
      if (!current) throw new Error('missing mock session')
      current.revoked = true
      sessions['demo-project'] = current
      localStorage.setItem('bugtags.mock.sessions.v1', JSON.stringify(sessions))
    })
    await page.locator('.entry-card--bug').click()
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText(SESSION_EXPIRED_TEXT)
  })

  test('旧版 sessionStorage 原始密钥会被清理且不会自动登录', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('bugtags.portal.key.demo-project', 'demo-portal-key')
    })
    await page.goto(`${BASE_URL}/#/p/demo-project`)
    await expect(page.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible()
    const storage = await page.evaluate(() => ({
      legacy: sessionStorage.getItem('bugtags.portal.key.demo-project'),
      session: JSON.stringify(Object.fromEntries(Object.entries(sessionStorage))),
      local: JSON.stringify(Object.fromEntries(Object.entries(localStorage))),
    }))
    expect(storage.legacy).toBeNull()
    expect(storage.session).toBe('{}')
    expect(storage.local).not.toContain('demo-portal-key')
  })
})
