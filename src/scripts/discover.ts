/**
 * Script: discover
 * Busca negocios en Google Places y guarda los resultados en raw-leads.json.
 *
 * Uso:
 *   npm run discover
 *   ts-node src/scripts/discover.ts
 *
 * Configura las búsquedas en el array `searches` más abajo.
 */

import '../config/env' // inicializar variables de entorno primero
import fs from 'fs'
import path from 'path'
import { logger } from '../config/logger'
import { runDiscoverWorkflow } from '../workflows/discoverWorkflow'
import type { SearchParams } from '../types/lead'

// ── Búsquedas Parrillas: se leen desde config.json → parrillas.searches ───────
const CONFIG_FILE = path.join(process.cwd(), 'src', 'data', 'config.json')

function loadSearches(): SearchParams[] {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    const parrillas = raw?.parrillas
    if (parrillas && Array.isArray(parrillas.searches) && parrillas.searches.length > 0) {
      return parrillas.searches as SearchParams[]
    }
    // Formato legacy
    if (Array.isArray(raw.searches) && raw.searches.length > 0) {
      return raw.searches as SearchParams[]
    }
  } catch { /* fallback */ }
  return [{ keyword: 'parrillas', location: 'Lanús' }]
}

const searches = loadSearches()

async function main() {
  logger.info('🚀 Iniciando búsqueda de negocios locales')

  try {
    const result = await runDiscoverWorkflow({ searches })
    logger.info(result, '✅ Descubrimiento completado')
    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el workflow de descubrimiento')
    process.exit(1)
  }
}

main()
