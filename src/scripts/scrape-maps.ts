/**
 * Script: scrape-maps
 * Scraping de Google Maps para "Mis Productos" + enriquecimiento + scoring.
 *
 * Uso:
 *   npm run scrape-maps
 *   ts-node src/scripts/scrape-maps.ts
 *
 * Flags:
 *   --discovery-source=X    Origen de leads: maps | instagram (default: maps)
 *   --skip-enrichment       (solo maps) Solo scrapear, sin enriquecimiento
 *   --skip-web-analysis     (solo maps) Saltar análisis de sitios web
 *   --enrichment-source=X   (solo maps) Enriquecer con Google Search: google | none (default: google)
 *   --force                 Re-scrapear aunque la búsqueda ya esté registrada
 *
 * Configurar las búsquedas en src/data/config.json → campo "mapsSearches"
 */

import '../config/env'
import fs from 'fs'
import path from 'path'
import { logger } from '../config/logger'
import { runMapsScrapingWorkflow } from '../workflows/mapsScrapingWorkflow'
import { exportToCsv } from '../utils/export'
import { readJsonFile } from '../utils/persistence'
import type { MapsSearchInput, MisProductosLead } from '../types/mis-productos-lead'

const CONFIG_FILE = path.join(process.cwd(), 'src', 'data', 'config.json')

const DEFAULT_SEARCHES: MapsSearchInput[] = [
  { query: 'tienda de ropa en Rosario', maxResults: 20 },
  { query: 'cosmética en Rosario', maxResults: 20 },
  { query: 'accesorios en Rosario', maxResults: 20 },
  { query: 'repostería en Rosario', maxResults: 15 },
  { query: 'tienda de regalos en Rosario', maxResults: 15 },
  { query: 'artesanías en Rosario', maxResults: 15 },
]

function loadSearches(): MapsSearchInput[] {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    const misproductos = raw?.misproductos
    if (misproductos && Array.isArray(misproductos.mapsSearches) && misproductos.mapsSearches.length > 0) {
      return misproductos.mapsSearches as MapsSearchInput[]
    }
    if (Array.isArray(raw.mapsSearches) && raw.mapsSearches.length > 0) {
      return raw.mapsSearches as MapsSearchInput[]
    }
  } catch { /* fallback */ }
  return DEFAULT_SEARCHES
}

function parseArgs(): {
  discoverySource: 'maps' | 'instagram'
  skipEnrichment: boolean
  skipWebAnalysis: boolean
  enrichmentSource: 'google' | 'none'
  forceRescrape: boolean
} {
  const args = process.argv.slice(2)
  const discoveryArg = args.find((a) => a.startsWith('--discovery-source='))
  const discoveryRaw = discoveryArg?.split('=')?.[1]?.toLowerCase()
  const discoverySource = discoveryRaw === 'instagram' ? 'instagram' : 'maps'

  const skipGoogleSearch = args.includes('--skip-google-search')
  const enrichArg = args.find((a) => a.startsWith('--enrichment-source='))
  const enrichRaw = enrichArg?.split('=')?.[1]?.toLowerCase()
  const enrichmentSource =
    discoverySource === 'instagram' ? 'none' : enrichRaw === 'none' || skipGoogleSearch ? 'none' : 'google'

  return {
    discoverySource,
    skipEnrichment: args.includes('--skip-enrichment'),
    skipWebAnalysis: args.includes('--skip-web-analysis'),
    enrichmentSource,
    forceRescrape: args.includes('--force'),
  }
}

async function main() {
  const searches = loadSearches()
  const { discoverySource, skipEnrichment, skipWebAnalysis, enrichmentSource, forceRescrape } = parseArgs()

  const discoveryMsg =
    discoverySource === 'instagram'
      ? ' (origen: Instagram — búsqueda de términos configurados)'
      : ' (origen: Google Maps)'
  logger.info(
    { searches: searches.length, discoverySource, skipEnrichment, skipWebAnalysis, enrichmentSource },
    `🚀 Iniciando scraping para Mis Productos${discoveryMsg}`,
  )

  const start = Date.now()

  try {
    const result = await runMapsScrapingWorkflow(
      { searches },
      { discoverySource, skipEnrichment, skipWebAnalysis, enrichmentSource, forceRescrape },
    )

    logger.info(result, '✅ Scraping completado')

    // Exportar CSV
    const leads = await readJsonFile<MisProductosLead[]>('mis-productos-leads.json', [])
    if (leads.length > 0) {
      const csvPath = path.join(process.cwd(), 'src', 'data', `mis-productos-${Date.now()}.csv`)
      exportToCsv(leads, csvPath)
      logger.info({ csvPath }, 'CSV exportado')
    }

    const elapsed = ((Date.now() - start) / 1000).toFixed(1)
    logger.info({ elapsed: `${elapsed}s`, ...result }, '🎉 Pipeline Mis Productos finalizado')
    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el scraping')
    process.exit(1)
  }
}

main()
