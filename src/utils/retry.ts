import { logger } from '../config/logger'
import { env } from '../config/env'

export interface RetryOptions {
  maxRetries?: number
  delayMs?: number
  backoffFactor?: number
  onRetry?: (attempt: number, error: Error) => void
}

/**
 * Ejecuta una función con reintentos y backoff exponencial.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxRetries = env.MAX_RETRIES,
    delayMs = env.REQUEST_DELAY_MS,
    backoffFactor = 2,
    onRetry,
  } = options

  let lastError: Error = new Error('Unknown error')

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))

      if (attempt > maxRetries) break

      const waitMs = delayMs * Math.pow(backoffFactor, attempt - 1)
      logger.warn({ attempt, maxRetries, waitMs, error: lastError.message }, 'Reintentando...')

      if (onRetry) onRetry(attempt, lastError)

      await sleep(waitMs)
    }
  }

  throw lastError
}

/**
 * Rate limiter básico: espera un delay entre operaciones.
 */
export async function rateLimit(delayMs: number = env.REQUEST_DELAY_MS): Promise<void> {
  await sleep(delayMs)
}

/**
 * Sleep helper.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Ejecuta una promesa con timeout; devuelve null si expira o falla. */
export async function withTimeout<T>(
  fn: () => Promise<T>,
  ms: number,
  label = 'operación',
): Promise<T | null> {
  try {
    return await Promise.race([
      fn(),
      sleep(ms).then(() => {
        throw new Error(`Timeout ${ms}ms en ${label}`)
      }),
    ])
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    logger.warn({ label, err: msg }, 'Operación cancelada por timeout/error')
    return null
  }
}

export function isBrowserClosedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error)
  return /browser has been closed|Target page, context or browser has been closed/i.test(msg)
}
