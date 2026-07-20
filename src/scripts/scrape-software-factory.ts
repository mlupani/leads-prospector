/**
 * Script: scrape-software-factory
 * Scraping de Google Maps para prospectar negocios B2B (software factory).
 *
 * Uso:
 *   npm run scrape-software-factory
 *   npm run scrape-software-factory -- --keyword=logistica y distribucion
 *   npm run scrape-software-factory -- --keyword=inmobiliaria --location=Lanus
 *   npm run scrape-software-factory -- --skip-enrichment
 *
 * Flags:
 *   --keyword=X           Rubro a buscar (ej: gimnasio, logistica y distribucion)
 *   --location=X          Zona específica (ej: Lanus, Avellaneda). Si no se pasa, usa todas las zonas del config
 *   --skip-enrichment     Solo scrapear, sin enriquecimiento
 *   --skip-web-analysis   Saltar análisis de sitios web
 *   --enrichment-source=X google | none (default: google)
 *   --force                 Re-scrapear aunque localidad × rubro ya esté registrado
 *
 * Zonas y rubros por defecto: src/data/config.json → softwarefactory
 */

import '../config/env'
import path from 'path'
import { logger } from '../config/logger'
import { runSoftwareFactoryScrapingWorkflow } from '../workflows/softwareFactoryScrapingWorkflow'
import { exportToCsv } from '../utils/export'
import { readJsonFile } from '../utils/persistence'
import {
  buildSoftwareFactorySearches,
  loadSoftwareFactoryConfig,
} from '../utils/softwareFactoryConfig'
import type { MisProductosLead } from '../types/mis-productos-lead'

function parseArgs(): {
  keyword?: string
  location?: string
  skipEnrichment: boolean
  skipWebAnalysis: boolean
  enrichmentSource: 'google' | 'none'
  forceRescrape: boolean
} {
  const args = process.argv.slice(2)

  const keywordArg = args.find((a) => a.startsWith('--keyword='))
  const locationArg = args.find((a) => a.startsWith('--location='))
  const enrichArg = args.find((a) => a.startsWith('--enrichment-source='))
  const enrichRaw = enrichArg?.split('=')?.[1]?.toLowerCase()

  let keyword = keywordArg?.split('=')?.slice(1).join('=')?.trim() || undefined
  if (keywordArg) {
    const keywordIndex = args.indexOf(keywordArg)
    for (let i = keywordIndex + 1; i < args.length; i++) {
      const nextArg = args[i]
      if (!nextArg || nextArg.startsWith('--')) break
      keyword = `${keyword ?? ''} ${nextArg}`.trim()
    }
  }

  let location = locationArg?.split('=')?.slice(1).join('=')?.trim() || undefined
  if (locationArg) {
    const locationIndex = args.indexOf(locationArg)
    for (let i = locationIndex + 1; i < args.length; i++) {
      const nextArg = args[i]
      if (!nextArg || nextArg.startsWith('--')) break
      location = `${location ?? ''} ${nextArg}`.trim()
    }
  }

  return {
    keyword,
    location,
    skipEnrichment: args.includes('--skip-enrichment'),
    skipWebAnalysis: args.includes('--skip-web-analysis'),
    enrichmentSource: enrichRaw === 'none' ? 'none' : 'google',
    forceRescrape: args.includes('--force'),
  }
}

async function main() {
  const config = loadSoftwareFactoryConfig()
  const { keyword, location, skipEnrichment, skipWebAnalysis, enrichmentSource, forceRescrape } = parseArgs()
  const searches = buildSoftwareFactorySearches(config, { keyword, location })

  if (searches.length === 0) {
    logger.error('No hay búsquedas para ejecutar. Configurá zonas y rubros en config.json')
    process.exit(1)
  }

  logger.info(
    {
      searches: searches.length,
      keyword: keyword ?? 'todos los rubros',
      location: location ?? 'todas las zonas',
      skipEnrichment,
      skipWebAnalysis,
      enrichmentSource,
      forceRescrape,
    },
    '🚀 Iniciando scraping Software Factory',
  )

  const start = Date.now()

  try {
    const result = await runSoftwareFactoryScrapingWorkflow(
      { searches },
      { skipEnrichment, skipWebAnalysis, enrichmentSource, forceRescrape },
    )

    logger.info(result, '✅ Scraping completado')

    const leads = await readJsonFile<MisProductosLead[]>('software-factory-leads.json', [])
    if (leads.length > 0) {
      const csvPath = path.join(process.cwd(), 'src', 'data', `software-factory-${Date.now()}.csv`)
      exportToCsv(leads, csvPath)
      logger.info({ csvPath }, 'CSV exportado')
    }

    const elapsed = ((Date.now() - start) / 1000).toFixed(1)
    logger.info({ elapsed: `${elapsed}s`, ...result }, '🎉 Pipeline Software Factory finalizado')
    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el scraping Software Factory')
    process.exit(1)
  }
}

main()
