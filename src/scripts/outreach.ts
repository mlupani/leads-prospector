/**
 * Script: outreach
 * Lee enriched-leads.json y ejecuta los envíos (email y/o WhatsApp).
 * Guarda los resultados en outreach-results.json.
 *
 * Uso:
 *   npm run outreach
 *   ts-node src/scripts/outreach.ts
 *
 * Flags:
 *   --dry-run    Solo loguea, no envía nada (ideal para probar)
 *   --priority=high|medium|low|all
 *   --limit=N    Máximo N envíos
 *
 * Ejemplos:
 *   ts-node src/scripts/outreach.ts --dry-run
 *   ts-node src/scripts/outreach.ts --priority=high --limit=10
 */

import '../config/env'
import { logger } from '../config/logger'
import { runOutreachWorkflow } from '../workflows/outreachWorkflow'

// Parsear argumentos de línea de comandos
function parseArgs(): {
  dryRun: boolean
  priority: 'high' | 'medium' | 'low' | 'all'
  limit?: number
} {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')

  const priorityArg = args.find((a) => a.startsWith('--priority='))
  const priorityRaw = priorityArg?.split('=')?.[1] ?? 'all'
  const priority = ['high', 'medium', 'low', 'all'].includes(priorityRaw)
    ? (priorityRaw as 'high' | 'medium' | 'low' | 'all')
    : 'all'

  const limitArg = args.find((a) => a.startsWith('--limit='))
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : undefined

  return { dryRun, priority, limit }
}

async function main() {
  const { dryRun, priority, limit } = parseArgs()

  logger.info(
    { dryRun, priority, limit },
    dryRun ? '🧪 Outreach en modo DRY RUN' : '📤 Iniciando outreach',
  )

  try {
    const result = await runOutreachWorkflow({ dryRun, priority, limit })
    logger.info(result, '✅ Outreach completado')
    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el workflow de outreach')
    process.exit(1)
  }
}

main()
