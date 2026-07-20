import { logger } from '../config/logger'
import { GoogleMapsScraper } from '../services/GoogleMapsScraper'
import { SoftwareFactoryScoringService } from '../services/SoftwareFactoryScoringService'
import { leadPersistence } from '../services/LeadPersistenceService'
import { EnrichmentSession } from '../services/EnrichmentSession'
import { writeJsonFile } from '../utils/persistence'
import { scrapeCoverageService } from '../services/ScrapeCoverageService'
import { enrichSingleLead } from '../utils/enrichLead'
import { isBrowserClosedError } from '../utils/retry'
import type { MisProductosLead, MapsBatchInput } from '../types/mis-productos-lead'

export interface SoftwareFactoryWorkflowResult {
  scraped: number
  enriched: number
  hot: number
  warm: number
  cold: number
  withInstagram: number
  withWhatsapp: number
  withWebsite: number
  skippedSearches: number
  executedSearches: number
}

export async function runSoftwareFactoryScrapingWorkflow(
  input: MapsBatchInput,
  options: {
    skipEnrichment?: boolean
    skipWebAnalysis?: boolean
    enrichmentSource?: 'google' | 'none'
    saveProgressEvery?: number
    forceRescrape?: boolean
    skippedSearches?: number
  } = {},
): Promise<SoftwareFactoryWorkflowResult> {
  const enrichmentSource = options.enrichmentSource ?? 'google'
  const skippedSearches = options.skippedSearches ?? 0

  const { pending, skipped } = await scrapeCoverageService.filterPendingSearches(
    'softwarefactory',
    input.searches,
    options.forceRescrape,
  )

  if (pending.length === 0) {
    logger.info(
      { skipped: skipped.length },
      'Todas las búsquedas ya están registradas en scrape_coverage. Usá --force para repetirlas.',
    )
    return emptyStats(skippedSearches + skipped.length, 0)
  }

  logger.info(
    { total: input.searches.length, pending: pending.length, skipped: skipped.length, enrichmentSource },
    '▶ Iniciando workflow Software Factory (Google Maps)',
  )

  const saveEvery = options.saveProgressEvery ?? 1
  const scoringService = new SoftwareFactoryScoringService()

  logger.info('── FASE 1/3: Scraping Google Maps ──')
  const mapsScraper = new GoogleMapsScraper()
  await mapsScraper.init()
  let rawLeads: MisProductosLead[] = []
  try {
    rawLeads = await mapsScraper.searchBatch(pending, {
      onSearchComplete: async (search, leads) => {
        await scrapeCoverageService.markSearchCompleted('softwarefactory', search, leads.length)
      },
    })
    logger.info({ count: rawLeads.length }, `Leads scrapeados: ${rawLeads.length}`)
  } finally {
    await mapsScraper.close()
  }

  if (rawLeads.length === 0) {
    logger.warn('No se encontraron leads en las búsquedas pendientes. Verificar keyword y zonas.')
    return emptyStats(skippedSearches + skipped.length, pending.length)
  }

  await writeJsonFile('software-factory-raw.json', rawLeads)

  const preScored = rawLeads.map((l) => scoringService.applyToLead(l))
  await leadPersistence.saveScrapedLeads(preScored, 'softwarefactory', {
    jsonBackupFile: 'software-factory-leads.json',
  })
  logger.info({ count: preScored.length }, 'Leads base guardados en PostgreSQL (pre-enriquecimiento)')

  if (options.skipEnrichment) {
    return buildStats(preScored, skippedSearches + skipped.length, pending.length)
  }

  logger.info('── FASE 2/3: Enriquecimiento web ──')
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
        await leadPersistence.saveScrapedLeads(enrichedLeads, 'softwarefactory', {
          jsonBackupFile: 'software-factory-leads.json',
        })
        logger.info({ saved: enrichedLeads.length, total: rawLeads.length }, 'Progreso guardado')
      }
    }
  } finally {
    await session.close()
  }

  logger.info('── FASE 3/3: Scoring final y persistencia ──')
  enrichedLeads.sort((a, b) => b.leadScore - a.leadScore)
  await leadPersistence.saveScrapedLeads(enrichedLeads, 'softwarefactory', {
    jsonBackupFile: 'software-factory-leads.json',
  })
  const stats = buildStats(enrichedLeads, skippedSearches + skipped.length, pending.length)
  logger.info(stats, '✅ Workflow Software Factory completado')
  return stats
}

function emptyStats(skippedSearches: number, executedSearches: number): SoftwareFactoryWorkflowResult {
  return {
    scraped: 0,
    enriched: 0,
    hot: 0,
    warm: 0,
    cold: 0,
    withInstagram: 0,
    withWhatsapp: 0,
    withWebsite: 0,
    skippedSearches,
    executedSearches,
  }
}

function buildStats(
  leads: MisProductosLead[],
  skippedSearches: number,
  executedSearches: number,
): SoftwareFactoryWorkflowResult {
  return {
    scraped: leads.length,
    enriched: leads.filter((l) => l.enrichedAt).length,
    hot: leads.filter((l) => l.leadTemperature === 'hot').length,
    warm: leads.filter((l) => l.leadTemperature === 'warm').length,
    cold: leads.filter((l) => l.leadTemperature === 'cold').length,
    withInstagram: leads.filter((l) => l.hasInstagram).length,
    withWhatsapp: leads.filter((l) => l.hasWhatsapp).length,
    withWebsite: leads.filter((l) => l.hasWebsite).length,
    skippedSearches,
    executedSearches,
  }
}
