import { type Browser, type Page } from 'playwright'
import { logger } from '../config/logger'
import { sleep } from '../utils/retry'
import { env } from '../config/env'
import type { MisProductosLead } from '../types/mis-productos-lead'

export interface InstagramSearchResult {
  instagramUrl?: string
}

/**
 * Enriquece un lead buscando su perfil en Instagram mediante búsqueda web con Playwright.
 * Usa la cantidad máxima de resultados indicada en PLACES_MAX_RESULTS.
 */
export class InstagramSearchEnrichment {
  private browser: Browser
  private maxResults: number

  constructor(browser: Browser) {
    this.browser = browser
    this.maxResults = env.PLACES_MAX_RESULTS
  }

  /**
   * Busca en Instagram el perfil del negocio y devuelve la URL si encuentra coincidencia.
   */
  async enrich(lead: MisProductosLead): Promise<InstagramSearchResult> {
    if (lead.instagramUrl) {
      return {}
    }

    const query = this.buildSearchQuery(lead.businessName, lead.city)
    const instagramUrl = await this.searchInstagram(query, lead.businessName)
    if (instagramUrl) {
      logger.debug({ name: lead.businessName, instagramUrl }, 'Instagram encontrado via Instagram Search')
      return { instagramUrl }
    }
    return {}
  }

  private buildSearchQuery(businessName: string, city?: string): string {
    const name = businessName.trim()
    if (city?.trim()) {
      return `${name} ${city.trim()}`
    }
    return name
  }

  private async searchInstagram(query: string, businessName: string): Promise<string | undefined> {
    let page: Page | null = null
    try {
      page = await this.browser.newPage()
      await this.setupPage(page)

      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 20_000 })
      await sleep(1000 + Math.random() * 500)

      // Selector del campo de búsqueda (Instagram web)
      let searchInput = await page.$('input[placeholder="Search"]')
      if (!searchInput) {
        searchInput = await page.$('input[aria-label="Search input"]')
      }
      if (!searchInput) {
        // Intentar URL directa de búsqueda (puede variar según versión de IG)
        const searchUrl = `https://www.instagram.com/web/search/top/search/?query=${encodeURIComponent(query)}`
        await page.goto(searchUrl, { waitUntil: 'networkidle', timeout: 15_000 })
        await sleep(1500)
        return this.extractProfileFromSearchPage(page, businessName)
      }

      await searchInput.click()
      await sleep(300)
      await searchInput.fill(query)
      await sleep(1500 + Math.random() * 1000)

      const profileUrl = await this.extractProfileFromDropdown(page, businessName)
      return profileUrl
    } catch (err) {
      logger.debug({ query, err }, 'Error en Instagram Search')
      return undefined
    } finally {
      await page?.close()
    }
  }

  private async extractProfileFromDropdown(page: Page, businessName: string): Promise<string | undefined> {
    const links = await page.$$eval(
      'a[href^="/"]',
      (anchors, max) => {
        const seen = new Set<string>()
        const result: string[] = []
        for (const a of anchors) {
          const href = (a.getAttribute('href') || '').trim()
          if (href && href.startsWith('/') && !href.startsWith('//') && !href.includes('?')) {
            const path = href.split('/')[1]
            if (path && !['explore', 'reels', 'stories', 'direct', 'accounts', 'p', ''].includes(path) && !seen.has(path)) {
              seen.add(path)
              result.push(`https://www.instagram.com/${path}/`)
              if (result.length >= max) break
            }
          }
        }
        return result
      },
      this.maxResults,
    )

    if (links.length === 0) return undefined

    const best = this.pickBestMatch(links, businessName)
    return best ?? links[0]
  }

  private async extractProfileFromSearchPage(page: Page, businessName: string): Promise<string | undefined> {
    const links = await page.$$eval(
      'a[href*="instagram.com/"]',
      (anchors, max) => {
        const seen = new Set<string>()
        const result: string[] = []
        for (const a of anchors) {
          const href = (a.getAttribute('href') || '').trim()
          const match = href.match(/instagram\.com\/([a-zA-Z0-9_.]+)/)
          if (match) {
            const user = match[1]
            if (!['explore', 'reels', 'stories', 'direct', 'accounts', 'p', 'web'].includes(user) && !seen.has(user)) {
              seen.add(user)
              result.push(`https://www.instagram.com/${user}/`)
              if (result.length >= max) break
            }
          }
        }
        return result
      },
      this.maxResults,
    )

    if (links.length === 0) return undefined
    const best = this.pickBestMatch(links, businessName)
    return best ?? links[0]
  }

  private pickBestMatch(urls: string[], businessName: string): string | undefined {
    const nameLower = businessName.toLowerCase().replace(/\s+/g, '')
    for (const url of urls) {
      const user = url.replace(/https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/$/, '')
      const userNorm = user.toLowerCase().replace(/[_.]/g, '')
      if (userNorm.includes(nameLower) || nameLower.includes(userNorm)) return url
    }
    return undefined
  }

  private async setupPage(page: Page): Promise<void> {
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
  }
}
