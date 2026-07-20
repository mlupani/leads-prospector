import { Browser, Page } from 'playwright'
import { logger } from '../config/logger'
import { extractEmails, extractRawPhones, extractWhatsAppLinks } from '../utils/regex'
import { deduplicateArray } from '../utils/dedup'
import { filterValidEmails } from '../utils/emailContacts'
import { sleep } from '../utils/retry'
import type { WebEnrichment } from '../types/lead'

export interface InstagramData {
  bio?: string
  externalUrl?: string
  emails: string[]
  phones: string[]
  whatsappLinks: string[]
}

export class InstagramEnrichmentService {
  private readonly browser: Browser

  constructor(browser: Browser) {
    this.browser = browser
  }

  /**
   * Intenta extraer datos de un perfil de Instagram sin login.
   * Solo funciona con perfiles públicos y datos visibles en la bio.
   * Si falla, registra el error y devuelve un objeto vacío.
   */
  async enrichFromInstagram(instagramUrl: string): Promise<Partial<WebEnrichment>> {
    logger.info({ instagramUrl }, 'Intentando enriquecer desde Instagram')

    const enrichment: Partial<WebEnrichment> = {
      emails: [],
      phones: [],
      whatsappLinks: [],
    }

    let page: Page | null = null

    try {
      page = await this.browser.newPage()

      await page.setExtraHTTPHeaders({
        'Accept-Language': 'es-AR,es;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      })

      await page.goto(instagramUrl, {
        waitUntil: 'networkidle',
        timeout: 20_000,
      })

      await sleep(2000)

      // Intentar obtener la bio y el link externo del perfil
      const profileData = await this.extractProfileData(page)

      if (profileData.bio) {
        enrichment.emails = filterValidEmails(extractEmails(profileData.bio))
        enrichment.phones = extractRawPhones(profileData.bio)
        enrichment.whatsappLinks = [
          ...extractWhatsAppLinks(profileData.bio),
          ...(profileData.externalUrl ? extractWhatsAppLinks(profileData.externalUrl) : []),
        ]
      }

      // Si hay un link externo, puede ser un linktree o wa.me directo
      if (profileData.externalUrl) {
        if (profileData.externalUrl.includes('wa.me') || profileData.externalUrl.includes('whatsapp')) {
          enrichment.whatsappLinks = deduplicateArray([
            ...(enrichment.whatsappLinks ?? []),
            profileData.externalUrl,
          ])
        }
        if (profileData.externalUrl.includes('mailto:')) {
          const email = profileData.externalUrl.replace('mailto:', '').trim().split('?')[0]
          enrichment.emails = filterValidEmails([
            ...(enrichment.emails ?? []),
            email,
          ])
        }
      }

      enrichment.enrichmentSource = 'instagram'
      enrichment.enrichedAt = new Date().toISOString()

      logger.debug(
        {
          instagramUrl,
          emails: enrichment.emails?.length ?? 0,
          phones: enrichment.phones?.length ?? 0,
          waLinks: enrichment.whatsappLinks?.length ?? 0,
        },
        'Enriquecimiento Instagram completado',
      )
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.warn(
        { instagramUrl, error: msg },
        'Error al enriquecer desde Instagram (esperado si perfil privado o bloqueo)',
      )
      enrichment.enrichmentError = msg
    } finally {
      if (page) await page.close()
    }

    return enrichment
  }

  private async extractProfileData(page: Page): Promise<InstagramData> {
    try {
      // Intentar extraer datos de la bio visible
      const data = await page.evaluate(() => {
        // Bio del perfil
        const bioEl =
          document.querySelector('span._ap3a._aaco._aacu._aacx._aad7._aade') ??
          document.querySelector('div.-vDIg span') ??
          document.querySelector('section main div span')

        const bio = bioEl?.textContent?.trim() ?? ''

        // Link externo del perfil
        const linkEl =
          document.querySelector('a.x1i10hfl[href]') ??
          document.querySelector('div._aa_8 a[href]') ??
          document.querySelector('a[rel="me nofollow noopener noreferrer"]')

        const externalUrl = (linkEl as HTMLAnchorElement)?.href ?? ''

        return { bio, externalUrl }
      })

      return {
        bio: data.bio,
        externalUrl: data.externalUrl,
        emails: [],
        phones: [],
        whatsappLinks: [],
      }
    } catch {
      return { emails: [], phones: [], whatsappLinks: [] }
    }
  }
}
