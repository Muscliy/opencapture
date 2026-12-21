export type PortalErrorKind =
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'forbidden'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'unexpected'

export interface PortalApiErrorOptions {
  status?: number
  code?: string | null
  cause?: unknown
}

export class PortalApiError extends Error {
  readonly kind: PortalErrorKind
  readonly status: number | null
  readonly code: string | null

  constructor(kind: PortalErrorKind, message: string, options: PortalApiErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'PortalApiError'
    this.kind = kind
    this.status = options.status ?? null
    this.code = options.code ?? null
  }
}

export function isPortalApiError(error: unknown): error is PortalApiError {
  return error instanceof PortalApiError
}

export function isUnauthorizedError(error: unknown): boolean {
  return isPortalApiError(error) && error.kind === 'unauthorized'
}
