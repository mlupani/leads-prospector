import { chromium } from 'playwright'
import { logger } from '../config/logger'
import { WebsiteEnrichmentService } from '../services/WebsiteEnrichmentService'
import { InstagramEnrichmentService } from '../services/InstagramEnrichmentService'
import { LeadScoringService } from '../services/LeadScoringService'
import { enrichedLeadToInput, leadRepository } from '../repositories/LeadRepository'
import { readJsonFile, writeJsonFile } from '../utils/persistence'
import { rateLimit } from '../utils/retry'
import { deduplicateEnrichedLeads } from '../utils/dedup'
import type { RawLead, EnrichedLead } from '../types/lead'
import type { WebEnrichment } from '../types/lead'
import { env } from '../config/env'

export interface EnrichWorkflowResult {
  processed: number
  enriched: number
  withWhatsApp: number
  withEmail: number
  withNoContact: number
}

/**
 * Workflow de enriquecimiento de leads.
 * Lee raw-leads.json, enriquece cada lead y guarda en enriched-leads.json.
 */
export async function runEnrichWorkflow(): Promise<EnrichWorkflowResult> {
  logger.info('▶ Iniciando workflow de enriquecimiento')

  const rawLeads = await readJsonFile<RawLead[]>('raw-leads.json', [])

  if (rawLeads.length === 0) {
    logger.warn('No hay leads crudos para enriquecer. Ejecuta primero el workflow de descubrimiento.')
    return { processed: 0, enriched: 0, withWhatsApp: 0, withEmail: 0, withNoContact: 0 }
  }

  logger.info({ total: rawLeads.length }, `Enriqueciendo ${rawLeads.length} leads`)

  const browser = await chromium.launch({
    headless: env.PLAYWRIGHT_HEADLESS,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })

  const websiteService = new WebsiteEnrichmentService()
  websiteService.init(browser)

  const instagramService = new InstagramEnrichmentService(browser)
  const scoringService = new LeadScoringService()

  const enrichedLeads: EnrichedLead[] = []

  try {
    for (let i = 0; i < rawLeads.length; i++) {
      const raw = rawLeads[i]
      logger.info({ index: i + 1, total: rawLeads.length, name: raw.name }, 'Enriqueciendo lead')

      let webEnrichment: WebEnrichment | undefined

      // Enriquecer desde website
      if (raw.website) {
        try {
          webEnrichment = await websiteService.enrichFromWebsite(raw.website)
          await rateLimit()
        } catch (error) {
          logger.warn({ name: raw.name, error }, 'Error enriqueciendo desde website')
        }
      }

      // Si el website no reveló Instagram pero lo detectamos, intentar enriquecer desde ahí
      const instagramUrl =
        webEnrichment?.instagramUrl ??
        (raw.website?.includes('instagram.com') ? raw.website : undefined)

      if (instagramUrl && (!webEnrichment?.emails?.length || !webEnrichment?.phones?.length)) {
        try {
          const igData = await instagramService.enrichFromInstagram(instagramUrl)
          webEnrichment = mergeEnrichments(webEnrichment, igData)
          await rateLimit()
        } catch (error) {
          logger.warn({ name: raw.name, error }, 'Error enriqueciendo desde Instagram')
        }
      }

      const enriched = scoringService.scoreAndEnrich(raw, webEnrichment)
      enrichedLeads.push(enriched)

      // Guardar progreso cada 10 leads para no perder trabajo en caso de error
      if ((i + 1) % 10 === 0) {
        await writeJsonFile('enriched-leads.json', enrichedLeads)
        logger.debug({ saved: enrichedLeads.length }, 'Progreso guardado')
      }
    }
  } finally {
    await websiteService.close()
    await browser.close()
  }

  // Deduplicar leads enriquecidos finales
  const deduped = deduplicateEnrichedLeads(enrichedLeads)
  await writeJsonFile('enriched-leads.json', deduped)
  await leadRepository.upsertMany(deduped.map(enrichedLeadToInput))

  const stats = calculateStats(deduped)
  logger.info(stats, '✅ Enriquecimiento completado. Leads guardados en PostgreSQL y enriched-leads.json')

  return stats
}

function mergeEnrichments(
  base: WebEnrichment | undefined,
  additional: Partial<WebEnrichment>,
): WebEnrichment {
  const merged: WebEnrichment = base ?? {
    emails: [],
    phones: [],
    whatsappLinks: [],
    enrichmentSource: 'none',
  }

  // Combinar arrays
  merged.emails = [...new Set([...merged.emails, ...(additional.emails ?? [])])]
  merged.phones = [...new Set([...merged.phones, ...(additional.phones ?? [])])]
  merged.whatsappLinks = [
    ...new Set([...merged.whatsappLinks, ...(additional.whatsappLinks ?? [])]),
  ]

  // Campos opcionales: tomar el primero que no sea undefined
  merged.instagramUrl = merged.instagramUrl ?? additional.instagramUrl
  merged.facebookUrl = merged.facebookUrl ?? additional.facebookUrl

  return merged
}

function calculateStats(leads: EnrichedLead[]): EnrichWorkflowResult {
  return {
    processed: leads.length,
    enriched: leads.filter((l) => l.preferredChannel !== 'none').length,
    withWhatsApp: leads.filter((l) => l.preferredChannel === 'whatsapp').length,
    withEmail: leads.filter((l) => l.preferredChannel === 'email').length,
    withNoContact: leads.filter((l) => l.preferredChannel === 'none').length,
  }
}
