import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createMockPortal } from '@/mock/mockPortal'
import { cleanupWrappers, mountPortal } from './testUtils'

const BRAND = '泰源合 客户门户'

afterEach(() => {
  cleanupWrappers()
})

describe('门户品牌文案', () => {
  it('浏览器标题与入口/密钥页统一使用新品牌且不残留旧品牌', async () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain(`<title>${BRAND}</title>`)
    expect(html).not.toContain('Bugtags 客户门户')

    const portal = createMockPortal({ latencyMs: 0, storage: null })
    const root = await mountPortal('/', portal)
    expect(root.wrapper.get('.missing-link__product').text()).toBe(BRAND)
    expect(root.wrapper.text()).not.toContain('Bugtags 客户门户')

    const access = await mountPortal('/p/demo-project', portal)
    expect(access.wrapper.get('.access-view__product').text()).toBe(BRAND)
    expect(access.wrapper.text()).not.toContain('Bugtags 客户门户')
  })

  it('登录后左侧栏、移动顶栏与页脚统一使用新品牌', async () => {
    const portal = createMockPortal({ latencyMs: 0, storage: null })
    await portal.login('demo-project', 'demo-portal-key')
    const { wrapper } = await mountPortal('/p/demo-project', portal)

    expect(wrapper.get('.portal-sidebar .brand__name').text()).toBe(BRAND)
    expect(wrapper.get('.portal-topbar__label').text()).toBe(BRAND)
    expect(wrapper.get('.portal-footer').text()).toContain(BRAND)
    expect(wrapper.text()).not.toContain('Bugtags 客户门户')
  })
})
