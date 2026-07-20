import { type Browser, type Page } from 'playwright'
import { logger } from '../config/logger'
import { sleep } from '../utils/retry'
import { extractEmails } from '../utils/regex'
import { filterValidEmails } from '../utils/emailContacts'
import type { MisProductosLead } from '../types/mis-productos-lead'

const RANDOM_DELAY = () => Math.floor(Math.random() * 800) + 400

interface SearchEnrichmentResult {
  instagramUrl?: string
  whatsappUrl?: string
  emails?: string[]
}

export class GoogleSearchEnrichment {
  private browser: Browser
  private searchPage: Page | null = null

  constructor(browser: Browser) {
    this.browser = browser
  }

  async close(): Promise<void> {
    if (this.searchPage) {
      await this.searchPage.close().catch(() => undefined)
      this.searchPage = null
    }
  }

  /**
   * Enriquece un lead buscando en Google su Instagram, WhatsApp y email.
   */
  async enrich(lead: MisProductosLead): Promise<SearchEnrichmentResult> {
    const result: SearchEnrichmentResult = {}

    const hasEmails = (lead.emails?.length ?? 0) > 0 || !!lead.email
    const needsInstagram = !lead.instagramUrl
    const needsWhatsapp = !lead.whatsappUrl
    const needsEmail = !hasEmails

    if (!needsInstagram && !needsWhatsapp && !needsEmail) {
      return result
    }

    const city = lead.city ?? ''
    const name = lead.businessName

    if (needsInstagram) {
      const instagramUrl = await this.searchInstagram(name, city)
      if (instagramUrl) {
        result.instagramUrl = instagramUrl
        logger.debug({ name, instagramUrl }, 'Instagram encontrado via Google Search')
      }
      await sleep(RANDOM_DELAY())
    }

    if (needsWhatsapp) {
      const whatsappUrl = await this.searchWhatsapp(name, city)
      if (whatsappUrl) {
        result.whatsappUrl = whatsappUrl
        logger.debug({ name, whatsappUrl }, 'WhatsApp encontrado via Google Search')
      }
      await sleep(RANDOM_DELAY())
    }

    if (needsEmail) {
      const emails = await this.searchEmail(name, city)
      if (emails.length > 0) {
        result.emails = emails
        logger.debug({ name, emails }, 'Email encontrado via Google Search')
      }
    }

    return result
  }

  private async searchInstagram(businessName: string, city: string): Promise<string | undefined> {
    const query = city
      ? `"${businessName}" instagram ${city}`
      : `"${businessName}" site:instagram.com`

    try {
      return await this.googleSearch(query, /instagram\.com\/[a-zA-Z0-9_.]+/i)
    } catch {
      return undefined
    }
  }

  private async searchWhatsapp(businessName: string, city: string): Promise<string | undefined> {
    const query = city
      ? `${businessName} whatsapp ${city}`
      : `${businessName} wa.me`

    try {
      const url = await this.googleSearch(
        query,
        /(?:wa\.me\/|api\.whatsapp\.com\/send[^"'\s]*|whatsapp\.com\/[^"'\s]+)/i,
      )
      if (url) {
        return url.startsWith('http') ? url : `https://${url}`
      }
    } catch {
      return undefined
    }
    return undefined
  }

  private async searchEmail(businessName: string, city: string): Promise<string[]> {
    const query = city
      ? `"${businessName}" email contacto ${city}`
      : `"${businessName}" email contacto`

    try {
      const page = await this.getSearchPage()
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=es&gl=ar&num=8`
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 12_000 })
      await sleep(300)

      const content = await page.content()
      const visibleText = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '')

      return filterValidEmails(extractEmails(`${visibleText}\n${content}`)).slice(0, 3)
    } catch (err) {
      logger.debug({ businessName, err }, 'Error buscando email en Google')
      return []
    }
  }

  private async getSearchPage(): Promise<Page> {
    if (this.searchPage && !this.searchPage.isClosed()) {
      return this.searchPage
    }
    this.searchPage = await this.browser.newPage()
    await this.setupPage(this.searchPage)
    return this.searchPage
  }

  private async googleSearch(query: string, pattern: RegExp): Promise<string | undefined> {
    const page = await this.getSearchPage()

    try {
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=es&gl=ar&num=5`
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 12_000 })
      await sleep(300)

      const content = await page.content()

      const matches = content.matchAll(/href="(https?:\/\/[^"]+)"/g)

      for (const match of matches) {
        const href = match[1]
        if (pattern.test(href) && !href.includes('google') && !href.includes('webcache')) {
          const clean = this.cleanUrl(href, pattern)
          if (clean) return clean
        }
      }

      const textMatch = content.match(pattern)
      if (textMatch) {
        return textMatch[0].startsWith('http') ? textMatch[0] : `https://${textMatch[0]}`
      }

      return undefined
    } catch (err) {
      logger.debug({ query, err }, 'Error en Google Search')
      if (this.searchPage && this.searchPage.isClosed()) {
        this.searchPage = null
      }
      return undefined
    }
  }

  private cleanUrl(href: string, pattern: RegExp): string | undefined {
    const match = href.match(pattern)
    if (!match) return undefined

    let url = match[0]

    if (url.includes('instagram.com')) {
      const igMatch = href.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9_.]+)/i)
      if (igMatch) return igMatch[0]
    }

    if (url.includes('wa.me') || url.includes('whatsapp')) {
      const waMatch = href.match(/https?:\/\/(?:wa\.me\/\d+|api\.whatsapp\.com\/send[^"'\s&]*)/i)
      if (waMatch) return waMatch[0]
    }

    return url.startsWith('http') ? url : `https://${url}`
  }

  private async setupPage(page: Page): Promise<void> {
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'es-AR,es;q=0.9',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
  }
}
