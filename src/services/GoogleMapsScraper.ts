import { chromium, type Browser, type Page } from 'playwright'
import { logger } from '../config/logger'
import { env } from '../config/env'
import { sleep, withRetry } from '../utils/retry'
import { resolveBusinessWebsite } from '../utils/url'
import { resolveWhatsAppUrl } from '../utils/phone'
import { extractEmails, extractMailtoEmails } from '../utils/regex'
import { filterValidEmails } from '../utils/emailContacts'
import type { MisProductosLead, MapsSearchInput } from '../types/mis-productos-lead'
import { randomUUID } from 'crypto'

const RANDOM_DELAY = () => Math.floor(Math.random() * 700) + 400

export class GoogleMapsScraper {
  private browser: Browser | null = null

  async init(): Promise<void> {
    this.browser = await chromium.launch({
      headless: env.PLAYWRIGHT_HEADLESS,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
      ],
    })
    logger.info('GoogleMapsScraper: browser iniciado')
  }

  async close(): Promise<void> {
    await this.browser?.close()
    this.browser = null
    logger.info('GoogleMapsScraper: browser cerrado')
  }

  async searchBatch(
    searches: MapsSearchInput[],
    options: {
      onSearchComplete?: (search: MapsSearchInput, leads: MisProductosLead[]) => void | Promise<void>
    } = {},
  ): Promise<MisProductosLead[]> {
    if (!this.browser) throw new Error('Browser no inicializado. Llamar a init() primero.')

    const allLeads: MisProductosLead[] = []
    const seen = new Set<string>()

    for (const search of searches) {
      logger.info({ query: search.query, city: search.city }, 'Scrapeando Google Maps')
      let searchLeads: MisProductosLead[] = []
      try {
        searchLeads = await withRetry(() => this.searchOne(search), { maxRetries: 3, delayMs: 3000 })
        for (const lead of searchLeads) {
          const key = `${lead.businessName}|${lead.address ?? ''}`.toLowerCase()
          if (!seen.has(key)) {
            seen.add(key)
            allLeads.push(lead)
          }
        }
        await sleep(RANDOM_DELAY())
        if (options.onSearchComplete) {
          await options.onSearchComplete(search, searchLeads)
        }
      } catch (err) {
        logger.error({ query: search.query, err }, 'Error scrapeando búsqueda')
      }
    }

    logger.info({ total: allLeads.length }, 'Búsqueda en batch completada')
    return allLeads
  }

  private async searchOne(input: MapsSearchInput): Promise<MisProductosLead[]> {
    const page = await this.browser!.newPage()
    const leads: MisProductosLead[] = []
    const maxResults = input.maxResults ?? 20

    try {
      await this.setupPage(page)

      const searchQuery = input.city
        ? `${input.query} en ${input.city}`
        : input.query

      const url = `https://www.google.com/maps/search/${encodeURIComponent(searchQuery)}`
      logger.debug({ url }, 'Navegando a Google Maps')

      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
      await sleep(2000)

      // Esperar el panel de resultados
      const resultsPanel = await page
        .waitForSelector('[role="feed"]', { timeout: 15_000 })
        .catch(() => null)

      if (!resultsPanel) {
        logger.warn({ query: input.query }, 'No se encontró panel de resultados')
        return []
      }

      // Scroll para cargar más resultados
      await this.scrollResults(page, maxResults)

      for (let i = 0; i < maxResults; i++) {
        try {
          // Re-consultar items: los handles se invalidan al volver del panel de detalle
          const items = await page.$$('[role="feed"] > div > div[jsaction]')
          if (i >= items.length) break

          const item = items[i]

          const nameEl = await item.$('a[aria-label]')
          if (!nameEl) continue

          await nameEl.click()
          await sleep(RANDOM_DELAY())

          await page.waitForSelector('[data-section-id="ap"]', { timeout: 8_000 }).catch(() => null)

          const lead = await this.extractLeadFromPanel(page, input.query, searchQuery)
          if (lead && this.passesKeywordFilters(lead, input)) {
            leads.push(lead)
            logger.debug({ name: lead.businessName, index: i + 1 }, 'Lead extraído')
          }

          const backButton = await page.$('button[aria-label="Volver a los resultados"]').catch(() => null)
          if (backButton) {
            await backButton.click()
          } else {
            await page.goBack({ timeout: 5_000 }).catch(() => null)
          }
          await sleep(300)

        } catch (itemErr) {
          logger.debug({ index: i, err: itemErr }, 'Error procesando item, continuando')
          continue
        }
      }

      logger.info({ extracted: leads.length, query: input.query, city: input.city }, 'Leads extraídos de búsqueda')

    } finally {
      await page.close()
    }

    return leads
  }

  private async scrollResults(page: Page, maxResults: number): Promise<void> {
    const feed = await page.$('[role="feed"]')
    if (!feed) return

    let lastCount = 0
    let sameCountTimes = 0
    const maxScrolls = Math.ceil(maxResults / 5) + 3

    for (let i = 0; i < maxScrolls; i++) {
      await feed.evaluate((el) => el.scrollBy(0, 600))
      await sleep(700 + Math.random() * 500)

      const items = await page.$$('[role="feed"] > div > div[jsaction]')
      const currentCount = items.length

      if (currentCount >= maxResults) break

      if (currentCount === lastCount) {
        sameCountTimes++
        if (sameCountTimes >= 3) break
      } else {
        sameCountTimes = 0
      }
      lastCount = currentCount
    }
  }

  private async extractLeadFromPanel(
    page: Page,
    sourceQuery: string,
    _fullSearchQuery: string,
  ): Promise<MisProductosLead | null> {
    try {
      // Nombre
      const nameEl = await page.$('h1[data-attrid], h1.DUwDvf, [data-section-id="title"] h1')
      const businessName = await nameEl?.textContent() ?? null
      if (!businessName?.trim()) return null

      // Categoría
      const categoryEl = await page.$('button[jsaction*="category"] span, .DkEaL')
      const category = (await categoryEl?.textContent())?.trim()

      // Rating
      const ratingEl = await page.$('[data-section-id="ap"] span[aria-hidden="true"]')
      const ratingText = await ratingEl?.textContent()
      const rating = ratingText ? parseFloat(ratingText.replace(',', '.')) : undefined

      // Cantidad de reseñas
      const reviewEl = await page.$('[data-section-id="ap"] span[aria-label*="reseña"]')
      const reviewText = await reviewEl?.getAttribute('aria-label') ?? ''
      const reviewCountMatch = reviewText.match(/[\d.,]+/)
      const reviewCount = reviewCountMatch
        ? parseInt(reviewCountMatch[0].replace(/[.,]/g, ''), 10)
        : undefined

      // Dirección
      const addressEl = await page.$('[data-item-id="address"] .Io6YTe')
      const address = (await addressEl?.textContent())?.trim()

      // Ciudad extraída de la dirección
      const city = this.extractCityFromAddress(address)

      // Teléfono
      const phoneEl = await page.$('[data-item-id^="phone"] .Io6YTe')
      const phone = (await phoneEl?.textContent())?.trim()

      // Sitio web
      const websiteEl = await page.$('[data-item-id="authority"] .Io6YTe')
      const website = (await websiteEl?.textContent())?.trim()
      const websiteLink = await page.$('[data-item-id="authority"] a')
      const websiteHref = await websiteLink?.getAttribute('href')

      // Horarios
      const scheduleEl = await page.$('[data-section-id="oh"] .o0Svhf')
      const schedule = (await scheduleEl?.textContent())?.trim()

      // Descripción / about
      const descEl = await page.$('[data-section-id="description"] .PYvSYb')
      const description = (await descEl?.textContent())?.trim()

      // Link de Google Maps (URL actual)
      const googleMapsUrl = page.url()

      // Detectar WhatsApp en la ficha
      const pageContent = await page.content()
      const hasWhatsappInPage = /whatsapp/i.test(pageContent) ||
        /wa\.me/i.test(pageContent) ||
        /api\.whatsapp/i.test(pageContent)

      // Detectar Instagram en la ficha
      const hasInstagramInPage = /instagram\.com/i.test(pageContent)
      const instagramMatch = pageContent.match(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9_./]+/i)
      const instagramUrl = instagramMatch?.[0]

      // Detectar WhatsApp link
      const waMatch = pageContent.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send[^"'\s]*)/i)
      const whatsappUrl = waMatch?.[0]

      const emailEl = await page.$('[data-item-id^="email"] .Io6YTe')
      const emailFromPanel = (await emailEl?.textContent())?.trim()
      const emailLink = await page.$('[data-item-id^="email"] a[href^="mailto:"]')
      const emailFromMailto = emailLink
        ? (await emailLink.getAttribute('href'))?.replace(/^mailto:/i, '').split('?')[0]?.trim()
        : undefined

      const mapsEmails = filterValidEmails([
        ...(emailFromPanel ? [emailFromPanel] : []),
        ...(emailFromMailto ? [emailFromMailto] : []),
        ...extractEmails(pageContent),
        ...extractMailtoEmails(pageContent),
      ])

      const rawWebsite = websiteHref && websiteHref.startsWith('http')
        ? websiteHref
        : (website && (website.includes('.') || website.startsWith('http')) ? website : undefined)
      const resolvedLinks = resolveBusinessWebsite(rawWebsite)
      const finalWebsite = resolvedLinks.website
      const resolvedInstagram = resolvedLinks.instagramUrl ?? instagramUrl
      const resolvedFacebook = resolvedLinks.facebookUrl
      const rawWhatsapp = hasWhatsappInPage
        ? (whatsappUrl ?? `https://wa.me/${phone?.replace(/\D/g, '')}`)
        : undefined
      const finalWhatsappUrl = resolveWhatsAppUrl(rawWhatsapp, phone)

      const lead: MisProductosLead = {
        id: randomUUID(),
        businessName: businessName.trim(),
        category,
        searchCategory: sourceQuery,
        city,
        address,
        phone,
        email: mapsEmails[0],
        website: finalWebsite,
        googleMapsUrl,
        instagramUrl: resolvedInstagram,
        whatsappUrl: finalWhatsappUrl,
        facebookUrl: resolvedFacebook,
        rating,
        reviewCount,
        description,
        schedule,
        hasWebsite: !!finalWebsite,
        hasInstagram: hasInstagramInPage || !!resolvedInstagram,
        hasWhatsapp: hasWhatsappInPage || !!finalWhatsappUrl,
        hasEcommerce: false,
        hasCatalog: false,
        sellsViaWhatsappLikely: hasWhatsappInPage && !finalWebsite,
        brandingWeakLikely: false,
        leadScore: 0,
        leadTemperature: 'cold',
        opportunityReason: [],
        phones: [],
        emails: mapsEmails,
        contactado: false,
        enSeguimiento: false,
        sourceQuery,
        scrapedAt: new Date().toISOString(),
      }

      return lead
    } catch (err) {
      logger.debug({ err }, 'Error extrayendo datos del panel')
      return null
    }
  }

  private extractCityFromAddress(address?: string): string | undefined {
    if (!address) return undefined
    const parts = address.split(',')
    if (parts.length >= 2) {
      return parts[parts.length - 2]?.trim()
    }
    return parts[0]?.trim()
  }

  private passesKeywordFilters(lead: MisProductosLead, input: MapsSearchInput): boolean {
    const text = `${lead.businessName} ${lead.category ?? ''} ${lead.description ?? ''}`.toLowerCase()

    if (input.negativeKeywords?.length) {
      for (const neg of input.negativeKeywords) {
        if (text.includes(neg.toLowerCase())) return false
      }
    }

    if (input.positiveKeywords?.length) {
      return input.positiveKeywords.some((pos) => text.includes(pos.toLowerCase()))
    }

    return true
  }

  private async setupPage(page: Page): Promise<void> {
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    })

    await page.setViewportSize({ width: 1280, height: 900 })

    // Evitar detección de bot
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
  }
}
