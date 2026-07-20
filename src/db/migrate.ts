import fs from 'fs'
import path from 'path'
import { getPool } from './pool'
import { logger } from '../config/logger'

export async function runMigrations(): Promise<void> {
  const schemaPath = path.join(process.cwd(), 'src', 'db', 'schema.sql')
  const sql = fs.readFileSync(schemaPath, 'utf-8')
  const client = await getPool().connect()
  try {
    await client.query(sql)
    logger.info('Migraciones PostgreSQL aplicadas correctamente')
  } finally {
    client.release()
  }
}
