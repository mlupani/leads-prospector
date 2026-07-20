import { Pool, type PoolConfig, type QueryResultRow } from 'pg'
import { env } from '../config/env'
import { logger } from '../config/logger'

let pool: Pool | null = null

function needsSsl(connectionString: string): boolean {
  return (
    connectionString.includes('sslmode=require')
    || connectionString.includes('neon.tech')
    || connectionString.includes('supabase.co')
  )
}

export function getPool(): Pool {
  if (!pool) {
    const config: PoolConfig = {
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: needsSsl(env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
    }
    pool = new Pool(config)
    pool.on('error', (err) => {
      logger.error({ err }, 'Error inesperado en el pool de PostgreSQL')
    })
  }
  return pool
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  const result = await getPool().query<T>(text, params)
  return result.rows
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T | null> {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end()
    pool = null
  }
}

export async function testConnection(): Promise<boolean> {
  try {
    await query('SELECT 1 AS ok')
    return true
  } catch (err) {
    logger.error({ err }, 'No se pudo conectar a PostgreSQL')
    return false
  }
}
