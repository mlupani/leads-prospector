import { chromium } from 'playwright'
import { logger } from '../config/logger'
import { env } from '../config/env'
import { GoogleMapsScraper } from '../services/GoogleMapsScraper'
import {
  InstagramDiscoveryService,
  getInstagramAuthPath,
  hasInstagramAuthFile,
} from '../services/InstagramDiscoveryService'
import { MisProductosScoringService } from '../services/MisProductosScoringService'
import { leadPersistence } from '../services/LeadPersistenceService'
import { EnrichmentSession } from '../services/EnrichmentSession'
import { enrichSingleLead } from '../utils/enrichLead'
import { isBrowserClosedError } from '../utils/retry'
import { writeJsonFile } from '../utils/persistence'
import { scrapeCoverageService } from '../services/ScrapeCoverageService'
import type { MisProductosLead, MapsBatchInput } from '../types/mis-productos-lead'

export interface MapsWorkflowResult {
  scraped: number
  enriched: number
  hot: number
  warm: number
  cold: number
  withInstagram: number
  withWhatsapp: number
  withWebsite: number
}

export async function runMapsScrapingWorkflow(
  input: MapsBatchInput,
  options: {
    /** Origen de los leads: Google Maps o búsqueda en Instagram (mismas queries configuradas). */
    discoverySource?: 'maps' | 'instagram'
    skipEnrichment?: boolean
    skipWebAnalysis?: boolean
    /** @deprecated Use enrichmentSource instead */
    skipGoogleSearch?: boolean
    /** Solo cuando discoverySource=maps: fuente para buscar Instagram/WhatsApp por lead. */
    enrichmentSource?: 'google' | 'none'
    saveProgressEvery?: number
    forceRescrape?: boolean
  } = {},
): Promise<MapsWorkflowResult> {
  const discoverySource = options.discoverySource ?? 'maps'
  const enrichmentSource = options.enrichmentSource ?? (options.skipGoogleSearch ? 'none' : 'google')

  logger.info(
    { searches: input.searches.length, discoverySource, enrichmentSource: discoverySource === 'maps' ? enrichmentSource : 'N/A' },
    discoverySource === 'instagram'
      ? '▶ Iniciando descubrimiento desde Instagram (términos configurados)'
      : '▶ Iniciando workflow: Google Maps + enriquecimiento',
  )

  const saveEvery = options.saveProgressEvery ?? 1
  const scoringService = new MisProductosScoringService()
  let rawLeads: MisProductosLead[] = []

  // ── Fase 1: Descubrimiento (Maps o Instagram) ───────────────────────────────
  if (discoverySource === 'instagram') {
    logger.info('── FASE 1/2: Búsqueda en Instagram (términos configurados) ──')
    const authPath = getInstagramAuthPath()
    const useAuth = hasInstagramAuthFile()
    if (useAuth) {
      logger.info({ authPath }, 'Usando sesión guardada de Instagram')
    } else {
      logger.info('Sin sesión de Instagram. Ejecutá: npm run instagram-login (y logueate una vez)')
    }
    const browser = await chromium.launch({
      headless: env.PLAYWRIGHT_HEADLESS,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    })
    try {
      const context = await browser.newContext(
        useAuth ? { storageState: authPath } : {},
      )
      try {
        const instagramDiscovery = new InstagramDiscoveryService(context)
        rawLeads = await instagramDiscovery.searchBatch(input.searches)
      } finally {
        await context.close()
      }
    } finally {
      await browser.close()
    }
    if (rawLeads.length === 0) {
      logger.warn('No se encontraron perfiles en Instagram. Verificar términos de búsqueda.')
      return { scraped: 0, enriched: 0, hot: 0, warm: 0, cold: 0, withInstagram: 0, withWhatsapp: 0, withWebsite: 0 }
    }
    await writeJsonFile('mis-productos-raw.json', rawLeads)
    const scored = rawLeads.map((l) => scoringService.applyToLead(l))
    scored.sort((a, b) => b.leadScore - a.leadScore)
    await leadPersistence.saveScrapedLeads(scored, 'misproductos', {
      jsonBackupFile: 'mis-productos-leads.json',
    })
    logger.info('── FASE 2/2: Scoring y persistencia ──')
    const stats = buildStats(scored)
    logger.info(stats, '✅ Descubrimiento Instagram completado')
    return stats
  }

  // ── discoverySource === 'maps': Google Maps + enriquecimiento opcional ───────
  const { pending, skipped } = await scrapeCoverageService.filterPendingSearches(
    'misproductos',
    input.searches,
    options.forceRescrape,
  )

  if (pending.length === 0) {
    logger.info(
      { skipped: skipped.length },
      'Todas las búsquedas ya están registradas en scrape_coverage. Usá --force para repetirlas.',
    )
    return { scraped: 0, enriched: 0, hot: 0, warm: 0, cold: 0, withInstagram: 0, withWhatsapp: 0, withWebsite: 0 }
  }

  logger.info('── FASE 1/3: Scraping Google Maps ──')
  const mapsScraper = new GoogleMapsScraper()
  await mapsScraper.init()
  try {
    rawLeads = await mapsScraper.searchBatch(pending, {
      onSearchComplete: async (search, leads) => {
        await scrapeCoverageService.markSearchCompleted('misproductos', search, leads.length)
      },
    })
    logger.info(
      { count: rawLeads.length, pending: pending.length, skipped: skipped.length },
      `Leads scrapeados de Google Maps: ${rawLeads.length}`,
    )
  } finally {
    await mapsScraper.close()
  }

  if (rawLeads.length === 0) {
    logger.warn('No se encontraron leads. Verificar queries de búsqueda.')
    return { scraped: 0, enriched: 0, hot: 0, warm: 0, cold: 0, withInstagram: 0, withWhatsapp: 0, withWebsite: 0 }
  }

  await writeJsonFile('mis-productos-raw.json', rawLeads)
  logger.info('Leads crudos guardados en mis-productos-raw.json')

  const preScored = rawLeads.map((l) => scoringService.applyToLead(l))
  await leadPersistence.saveScrapedLeads(preScored, 'misproductos', {
    jsonBackupFile: 'mis-productos-leads.json',
  })
  logger.info({ count: preScored.length }, 'Leads base guardados en PostgreSQL (pre-enriquecimiento)')

  if (options.skipEnrichment) {
    return buildStats(preScored)
  }

  const enrichmentLabel = enrichmentSource === 'google' ? 'Google Search (Instagram + WhatsApp)' : 'ninguna'
  logger.info('── FASE 2/3: Enriquecimiento web ──')
  logger.info({ fuente: enrichmentLabel }, `Fuente de enriquecimiento: ${enrichmentLabel}`)

  const session = new EnrichmentSession()
  await session.launch()
  const enrichedLeads: MisProductosLead[] = []

  try {
    for (let i = 0; i < rawLeads.length; i++) {
      const lead = rawLeads[i]
      logger.info(
        { index: i + 1, total: rawLeads.length, name: lead.businessName },
        'Enriqueciendo lead',
      )

      try {
        const enriched = await enrichSingleLead(session, lead, {
          skipWebAnalysis: options.skipWebAnalysis,
          enrichmentSource,
        })
        enrichedLeads.push(scoringService.applyToLead(enriched))
      } catch (err) {
        if (isBrowserClosedError(err)) {
          logger.warn('Browser de enriquecimiento caído, reiniciando...')
          await session.launch()
          try {
            const enriched = await enrichSingleLead(session, lead, {
              skipWebAnalysis: options.skipWebAnalysis,
              enrichmentSource,
            })
            enrichedLeads.push(scoringService.applyToLead(enriched))
          } catch (retryErr) {
            logger.warn({ name: lead.businessName, err: retryErr }, 'Lead omitido tras reintento')
            enrichedLeads.push(scoringService.applyToLead(lead))
          }
        } else {
          logger.warn({ name: lead.businessName, err }, 'Error enriqueciendo lead')
          enrichedLeads.push(scoringService.applyToLead(lead))
        }
      }

      if ((i + 1) % saveEvery === 0 || i + 1 === rawLeads.length) {
        await leadPersistence.saveScrapedLeads(enrichedLeads, 'misproductos', {
          jsonBackupFile: 'mis-productos-leads.json',
        })
        logger.info({ saved: enrichedLeads.length, total: rawLeads.length }, 'Progreso guardado')
      }
    }
  } finally {
    await session.close()
  }

  logger.info('── FASE 3/3: Scoring final y persistencia ──')
  enrichedLeads.sort((a, b) => b.leadScore - a.leadScore)
  await leadPersistence.saveScrapedLeads(enrichedLeads, 'misproductos', {
    jsonBackupFile: 'mis-productos-leads.json',
  })
  const stats = buildStats(enrichedLeads)
  logger.info(stats, '✅ Workflow completado')
  return stats
}

function buildStats(leads: MisProductosLead[]): MapsWorkflowResult {
  return {
    scraped: leads.length,
    enriched: leads.filter((l) => l.enrichedAt).length,
    hot: leads.filter((l) => l.leadTemperature === 'hot').length,
    warm: leads.filter((l) => l.leadTemperature === 'warm').length,
    cold: leads.filter((l) => l.leadTemperature === 'cold').length,
    withInstagram: leads.filter((l) => l.hasInstagram).length,
    withWhatsapp: leads.filter((l) => l.hasWhatsapp).length,
    withWebsite: leads.filter((l) => l.hasWebsite).length,
  }
}
