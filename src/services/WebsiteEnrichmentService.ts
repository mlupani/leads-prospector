import { Browser, Page } from 'playwright'
import * as cheerio from 'cheerio'
import { logger } from '../config/logger'
import { withRetry, rateLimit, sleep } from '../utils/retry'
import {
  extractEmails,
  extractRawPhones,
  extractWhatsAppLinks,
  extractMailtoEmails,
  extractTelLinks,
  extractInstagramUrl,
} from '../utils/regex'
import { deduplicateArray } from '../utils/dedup'
import { normalizeWebsiteUrl } from '../utils/url'
import type { WebEnrichment } from '../types/lead'

// Páginas de contacto comunes a visitar
import { CONTACT_PATHS } from '../constants/contactPaths'

export class WebsiteEnrichmentService {
  private browser: Browser | null = null

  init(browser: Browser): void {
    this.browser = browser
    logger.debug('WebsiteEnrichmentService: browser asignado')
  }

  async close(): Promise<void> {
    // El browser es administrado externamente; no lo cerramos aquí
  }

  /**
   * Enriquece un lead visitando su sitio web.
   */
  async enrichFromWebsite(websiteUrl: string): Promise<WebEnrichment> {
    if (!this.browser) {
      throw new Error('WebsiteEnrichmentService: browser no inicializado. Llamar a init(browser) primero.')
    }

    logger.info({ websiteUrl }, 'Enriqueciendo desde website')

    const enrichment: WebEnrichment = {
      emails: [],
      phones: [],
      whatsappLinks: [],
      enrichmentSource: 'website',
      enrichedAt: new Date().toISOString(),
    }

    const normalizedUrl = normalizeWebsiteUrl(websiteUrl)
    if (!normalizedUrl) {
      enrichment.enrichmentError = `URL inválida: ${websiteUrl}`
      logger.warn({ websiteUrl }, enrichment.enrichmentError)
      return enrichment
    }

    try {
      const page = await this.browser!.newPage()
      await page.setExtraHTTPHeaders({
        'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      })

      try {
        // Visitar página principal
        const homeData = await withRetry(() => this.scrapePage(page, normalizedUrl))
        this.mergeEnrichmentData(enrichment, homeData)

        // Intentar páginas de contacto
        const baseUrl = new URL(normalizedUrl).origin
        for (const contactPath of CONTACT_PATHS) {
          if (enrichment.emails.length > 0 && enrichment.phones.length > 0) break

          const contactUrl = `${baseUrl}${contactPath}`
          try {
            const contactData = await this.scrapePage(page, contactUrl)
            this.mergeEnrichmentData(enrichment, contactData)
            if (contactData.emails.length > 0 || contactData.phones.length > 0) {
              enrichment.contactPageUrl = contactUrl as `http${string}`
            }
            await sleep(500)
          } catch {
            // Página no existe, continuar con la siguiente
          }
        }
      } finally {
        await page.close()
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.warn({ websiteUrl, error: msg }, 'Error enriqueciendo desde website')
      enrichment.enrichmentError = msg
    }

    // Deduplicar todos los arrays
    enrichment.emails = deduplicateArray(enrichment.emails)
    enrichment.phones = deduplicateArray(enrichment.phones)
    enrichment.whatsappLinks = deduplicateArray(enrichment.whatsappLinks)

    logger.debug(
      {
        websiteUrl: normalizedUrl,
        emails: enrichment.emails.length,
        phones: enrichment.phones.length,
        waLinks: enrichment.whatsappLinks.length,
      },
      'Enriquecimiento website completado',
    )

    return enrichment
  }

  private async scrapePage(
    page: Page,
    url: string,
  ): Promise<Pick<WebEnrichment, 'emails' | 'phones' | 'whatsappLinks' | 'instagramUrl' | 'facebookUrl'>> {
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 15_000,
    })

    await rateLimit(500)

    const html = await page.content()
    const text = await page.evaluate(() => document.body?.innerText ?? '')

    return this.parseContent(html, text)
  }

  private parseContent(
    html: string,
    visibleText: string,
  ): Pick<WebEnrichment, 'emails' | 'phones' | 'whatsappLinks' | 'instagramUrl' | 'facebookUrl'> {
    const $ = cheerio.load(html)

    // Extraer emails desde texto visible, atributos href y contenido oculto
    const emailsFromText = extractEmails(visibleText)
    const emailsFromMailto = extractMailtoEmails(html)
    const emailsFromMeta = this.extractEmailsFromMeta($)
    const emails = deduplicateArray([...emailsFromText, ...emailsFromMailto, ...emailsFromMeta])

    // Extraer teléfonos
    const phonesFromText = extractRawPhones(visibleText)
    const phonesFromTel = extractTelLinks(html)
    const phones = deduplicateArray([...phonesFromText, ...phonesFromTel])

    // Extraer links de WhatsApp
    const whatsappLinks = deduplicateArray([
      ...extractWhatsAppLinks(html),
      ...extractWhatsAppLinks(visibleText),
    ])

    // Instagram y Facebook
    const instagramUrl = extractInstagramUrl(html)
    const facebookMatch = html.match(
      /https?:\/\/(?:www\.)?(?:facebook\.com|fb\.com|fb\.me)\/[^\s"'>]*/i,
    )
    const facebookUrl = facebookMatch?.[0]

    return {
      emails,
      phones,
      whatsappLinks,
      instagramUrl,
      facebookUrl,
    }
  }

  private extractEmailsFromMeta($: cheerio.CheerioAPI | ReturnType<typeof cheerio.load>): string[] {
    const emails: string[] = []

    // Buscar en atributos content de meta tags
    $('meta[content]').each((_, el) => {
      const content = $(el).attr('content') ?? ''
      emails.push(...extractEmails(content))
    })

    // Buscar en atributos data-* que puedan tener email
    $('[data-email], [data-mail]').each((_, el) => {
      const val = $(el).attr('data-email') ?? $(el).attr('data-mail') ?? ''
      emails.push(...extractEmails(val))
    })

    return emails
  }

  private mergeEnrichmentData(
    target: WebEnrichment,
    source: Pick<WebEnrichment, 'emails' | 'phones' | 'whatsappLinks' | 'instagramUrl' | 'facebookUrl'>,
  ): void {
    target.emails = deduplicateArray([...target.emails, ...source.emails])
    target.phones = deduplicateArray([...target.phones, ...source.phones])
    target.whatsappLinks = deduplicateArray([...target.whatsappLinks, ...source.whatsappLinks])
    if (!target.instagramUrl && source.instagramUrl) {
      target.instagramUrl = source.instagramUrl
    }
    if (!target.facebookUrl && source.facebookUrl) {
      target.facebookUrl = source.facebookUrl
    }
  }
}
