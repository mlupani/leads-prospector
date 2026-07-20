/**
 * Script: enrich
 * Lee raw-leads.json y enriquece cada lead visitando su website e Instagram.
 * Guarda los resultados en enriched-leads.json.
 *
 * Uso:
 *   npm run enrich
 *   ts-node src/scripts/enrich.ts
 */

import '../config/env'
import { logger } from '../config/logger'
import { runEnrichWorkflow } from '../workflows/enrichWorkflow'

async function main() {
  logger.info('🔍 Iniciando enriquecimiento de leads')

  try {
    const result = await runEnrichWorkflow()
    logger.info(result, '✅ Enriquecimiento completado')
    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el workflow de enriquecimiento')
    process.exit(1)
  }
}

main()
