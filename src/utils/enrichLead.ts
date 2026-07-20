import { logger } from '../config/logger'
import type { EnrichmentSession } from '../services/EnrichmentSession'
import type { MisProductosLead } from '../types/mis-productos-lead'
import { getLeadEmails } from './emailContacts'
import { mergeLeadContacts, mergeWebEnrichmentIntoLead } from './leadContacts'
import { isAnalyzableBusinessWebsite } from './url'
import { resolveWhatsAppUrl } from './phone'
import { isBrowserClosedError, rateLimit, sleep, withTimeout } from './retry'

const WEBSITE_TIMEOUT_MS = 25_000
const GOOGLE_SEARCH_TIMEOUT_MS = 20_000
const INSTAGRAM_TIMEOUT_MS = 20_000

export interface EnrichLeadOptions {
  skipWebAnalysis?: boolean
  enrichmentSource?: 'google' | 'none'
}

async function enrichFromInstagramIfNeeded(
  session: EnrichmentSession,
  lead: MisProductosLead,
): Promise<MisProductosLead> {
  if (getLeadEmails(lead).length > 0 || !lead.instagramUrl) {
    return lead
  }

  try {
    const igEnrichment = await withTimeout(
      () => session.instagramEnrichment!.enrichFromInstagram(lead.instagramUrl!),
      INSTAGRAM_TIMEOUT_MS,
      `ig:${lead.businessName}`,
    )
    if (igEnrichment) {
      return mergeWebEnrichmentIntoLead(lead, igEnrichment)
    }
  } catch (err) {
    if (isBrowserClosedError(err)) throw err
    logger.warn({ name: lead.businessName, err }, 'Error enriqueciendo desde Instagram')
  }

  return lead
}

export async function enrichSingleLead(
  session: EnrichmentSession,
  lead: MisProductosLead,
  options: EnrichLeadOptions,
): Promise<MisProductosLead> {
  await session.ensureAlive()
  let enriched = lead

  if (
    !options.skipWebAnalysis &&
    enriched.hasWebsite &&
    enriched.website &&
    isAnalyzableBusinessWebsite(enriched.website)
  ) {
    const websiteAnalysis = await withTimeout(
      () => session.websiteAnalyzer!.analyze(enriched.website!),
      WEBSITE_TIMEOUT_MS,
      `web:${enriched.businessName}`,
    )
    if (websiteAnalysis) {
      enriched = mergeLeadContacts(
        {
          ...enriched,
          websiteAnalysis,
          hasEcommerce: websiteAnalysis.hasEcommerce,
          hasCatalog: websiteAnalysis.hasCatalog,
          sellsViaWhatsappLikely: websiteAnalysis.sellsViaWhatsappLikely,
          brandingWeakLikely: websiteAnalysis.hasWeakBranding,
        },
        websiteAnalysis,
      )
    }
    await sleep(300)
  }

  enriched = await enrichFromInstagramIfNeeded(session, enriched)

  const needsGoogleSearch =
    options.enrichmentSource === 'google' &&
    (!enriched.instagramUrl || !enriched.whatsappUrl || getLeadEmails(enriched).length === 0)

  if (needsGoogleSearch) {
    try {
      const searchResult = await withTimeout(
        () => session.googleSearchEnrichment!.enrich(enriched),
        GOOGLE_SEARCH_TIMEOUT_MS,
        `google:${enriched.businessName}`,
      )
      if (searchResult?.instagramUrl) {
        enriched = { ...enriched, instagramUrl: searchResult.instagramUrl, hasInstagram: true }
      }
      if (searchResult?.whatsappUrl) {
        const whatsappUrl = resolveWhatsAppUrl(
          searchResult.whatsappUrl,
          enriched.phone,
          enriched.phones,
        )
        enriched = {
          ...enriched,
          whatsappUrl,
          hasWhatsapp: !!whatsappUrl,
        }
      }
      if (searchResult?.emails?.length) {
        enriched = mergeWebEnrichmentIntoLead(enriched, { emails: searchResult.emails })
      }
    } catch (err) {
      if (isBrowserClosedError(err)) throw err
      logger.warn({ name: enriched.businessName, err }, 'Error en Google Search')
    }
    await rateLimit(500)
  }

  enriched = await enrichFromInstagramIfNeeded(session, enriched)

  const whatsappUrl = resolveWhatsAppUrl(enriched.whatsappUrl, enriched.phone, enriched.phones)
  const emails = getLeadEmails(enriched)

  return {
    ...enriched,
    emails,
    email: emails[0] ?? enriched.email,
    enrichedAt: new Date().toISOString(),
    whatsappUrl,
    hasWhatsapp: enriched.hasWhatsapp || !!whatsappUrl,
  }
}
