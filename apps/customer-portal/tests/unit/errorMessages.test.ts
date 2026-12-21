import { describe, expect, it } from 'vitest'

import {
  SESSION_EXPIRED_MESSAGE,
  describePortalError,
  isSessionExpiredError,
} from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'

describe('describePortalError', () => {
  it('按上下文映射项目与验收错误', () => {
    expect(describePortalError(new PortalApiError('not_found', 'x'), 'project')).toBe('项目不存在或专属链接有误。')
    expect(describePortalError(new PortalApiError('not_found', 'x'), 'detail')).toBe('未找到该记录，可能已被移除。')
    expect(describePortalError(new PortalApiError('conflict', 'x'), 'acceptance')).toContain('待验收')
    expect(describePortalError(new PortalApiError('validation', 'x'), 'acceptance')).toContain('验收人姓名')
    expect(describePortalError(new PortalApiError('validation', 'x'), 'project')).toContain('访问密钥')
  })

  it('映射网络、超时与服务端错误', () => {
    expect(describePortalError(new PortalApiError('network', 'x'), 'list')).toContain('无法连接 OS 系统')
    expect(describePortalError(new PortalApiError('timeout', 'x'), 'list')).toContain('请求超时')
    expect(describePortalError(new PortalApiError('server', 'x'), 'detail')).toContain('OS 系统暂时无法处理请求')
    expect(describePortalError(new PortalApiError('rate_limited', 'x'), 'list')).toContain('操作过于频繁')
  })

  it('未识别异常返回通用失败提示', () => {
    expect(describePortalError(new Error('boom'), 'detail')).toBe('操作失败，请稍后重试。')
    expect(describePortalError('boom', 'detail')).toBe('操作失败，请稍后重试。')
  })

  it('存储不可用错误提示稍后重试', () => {
    const error = new PortalApiError('server', 'x', { status: 503, code: 'storage_unavailable' })
    expect(describePortalError(error, 'detail')).toContain('稍后重试')
  })

  it('映射退出登录失败信息', () => {
    expect(describePortalError(new PortalApiError('network', 'x'), 'logout')).toBe(
      '退出登录失败，请检查网络后重试。',
    )
    expect(describePortalError(new PortalApiError('timeout', 'x'), 'logout')).toBe(
      '退出登录超时，请检查网络后重试。',
    )
    expect(describePortalError(new PortalApiError('server', 'x'), 'logout')).toContain('退出登录失败')
    expect(describePortalError(new PortalApiError('unexpected', 'x'), 'logout')).toBe('退出登录失败，请稍后重试。')
  })

  it('区分会话过期/撤销与普通未授权错误', () => {
    expect(SESSION_EXPIRED_MESSAGE).toBe('登录已失效，请重新输入访问密钥。')
    expect(
      isSessionExpiredError(new PortalApiError('unauthorized', 'x', { status: 401, code: 'session_expired' })),
    ).toBe(true)
    expect(
      isSessionExpiredError(new PortalApiError('unauthorized', 'x', { status: 401, code: 'session_revoked' })),
    ).toBe(true)
    expect(
      isSessionExpiredError(new PortalApiError('unauthorized', 'x', { status: 401, code: 'session_required' })),
    ).toBe(false)
    expect(
      isSessionExpiredError(new PortalApiError('unauthorized', 'x', { status: 401, code: 'invalid_project_key' })),
    ).toBe(false)
  })
})
