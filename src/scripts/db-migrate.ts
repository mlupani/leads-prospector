import '../config/env'
import { runMigrations } from '../db/migrate'
import { closePool, testConnection } from '../db/pool'
import { logger } from '../config/logger'

async function main() {
  logger.info('Aplicando migraciones PostgreSQL...')
  const ok = await testConnection()
  if (!ok) {
    logger.error('No hay conexión a PostgreSQL. Verificá DATABASE_URL y que el contenedor esté corriendo.')
    process.exit(1)
  }
  await runMigrations()
  await closePool()
  logger.info('✅ Migraciones completadas')
  process.exit(0)
}

main().catch((err) => {
  logger.error({ err }, 'Error en migraciones')
  process.exit(1)
})
