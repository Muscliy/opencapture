import { PortalApiError, isPortalApiError, type PortalErrorKind } from './errors'

export type PortalErrorContext =
  | 'project'
  | 'list'
  | 'detail'
  | 'screenshot'
  | 'acceptance'
  | 'reopen'
  | 'logout'

export const SESSION_EXPIRED_MESSAGE = '登录已失效，请重新输入访问密钥。'

const DEFAULT_MESSAGES: Record<PortalErrorKind, string> = {
  unauthorized: '访问密钥无效或已失效，请重新输入。',
  not_found: '未找到请求的数据，请稍后重试。',
  conflict: '数据状态已发生变化，请刷新后重试。',
  validation: '提交内容不符合要求，请检查后重试。',
  forbidden: '没有访问该项目门户的权限。',
  rate_limited: '操作过于频繁，请稍后重试。',
  server: 'OS 系统暂时无法处理请求，请稍后重试。',
  network: '无法连接 OS 系统，请检查网络后重试。',
  timeout: '请求超时，请稍后重试。',
  unexpected: 'OS 系统返回了无法识别的响应，请稍后重试。',
}

const CONTEXT_MESSAGES: Partial<Record<PortalErrorContext, Partial<Record<PortalErrorKind, string>>>> = {
  project: {
    not_found: '项目不存在或专属链接有误。',
    validation: '访问密钥格式不正确，请检查后重新输入。',
  },
  list: {
    not_found: '项目不存在或专属链接有误，请重新进入。',
  },
  detail: {
    not_found: '未找到该记录，可能已被移除。',
  },
  screenshot: {
    not_found: '未找到该记录的截图。',
  },
  acceptance: {
    conflict: '该记录当前不处于待验收状态，请刷新查看最新状态。',
    not_found: '未找到该记录，请刷新后重试。',
    validation: '验收人姓名不符合要求，请检查后重试。',
  },
  reopen: {
    conflict: '该记录当前无法重新打开，请查看最新状态或联系项目负责人。',
    validation: '请填写有效的重新打开原因。',
  },
  logout: {
    network: '退出登录失败，请检查网络后重试。',
    timeout: '退出登录超时，请检查网络后重试。',
    server: '退出登录失败，OS 系统暂时无法处理请求，请稍后重试。',
    unexpected: '退出登录失败，请稍后重试。',
  },
}

/** 将接口或网络异常转换为面向门户用户的中文提示，不暴露服务端内部细节。 */
export function describePortalError(error: unknown, context: PortalErrorContext = 'detail'): string {
  if (!isPortalApiError(error)) {
    return '操作失败，请稍后重试。'
  }
  if (error.code === 'project_not_configured') return '项目尚未配置，请联系管理员。'
  if (error.code === 'storage_unavailable' || error.code === 'service_unavailable') {
    return 'OS 系统暂时无法处理请求，请稍后重试。'
  }
  return CONTEXT_MESSAGES[context]?.[error.kind] ?? DEFAULT_MESSAGES[error.kind]
}

export function isConflictError(error: unknown): boolean {
  return error instanceof PortalApiError && error.kind === 'conflict'
}

export function isSessionExpiredError(error: unknown): boolean {
  return (
    error instanceof PortalApiError &&
    error.kind === 'unauthorized' &&
    (error.code === 'session_expired' || error.code === 'session_revoked')
  )
}
