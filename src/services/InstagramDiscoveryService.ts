import path from 'path'
import fs from 'fs'
import { type BrowserContext, type Page } from 'playwright'
import { randomUUID } from 'crypto'
import { logger } from '../config/logger'
import { sleep } from '../utils/retry'
import { env } from '../config/env'
import type { MisProductosLead, MapsSearchInput } from '../types/mis-productos-lead'

const RANDOM_DELAY = () => Math.floor(Math.random() * 1500) + 800

/** Ruta por defecto para guardar la sesión de Instagram (cookies/storage). */
export function getInstagramAuthPath(): string {
  if (env.INSTAGRAM_AUTH_FILE) return path.resolve(process.cwd(), env.INSTAGRAM_AUTH_FILE)
  return path.join(process.cwd(), 'src', 'data', 'instagram-auth.json')
}

export function hasInstagramAuthFile(): boolean {
  const p = getInstagramAuthPath()
  return fs.existsSync(p)
}

/**
 * Descubre leads buscando en Instagram los términos configurados (queries).
 * Usa un BrowserContext (con sesión guardada si existe) para poder estar logueado.
 */
export class InstagramDiscoveryService {
  private context: BrowserContext
  private maxResultsDefault: number

  constructor(context: BrowserContext) {
    this.context = context
    this.maxResultsDefault = env.PLACES_MAX_RESULTS
  }

  /**
   * Ejecuta las búsquedas configuradas en Instagram y devuelve un lead por cada perfil encontrado.
   */
  async searchBatch(searches: MapsSearchInput[]): Promise<MisProductosLead[]> {
    const allLeads: MisProductosLead[] = []
    const seenUrls = new Set<string>()

    for (const search of searches) {
      const maxResults = search.maxResults ?? this.maxResultsDefault
      logger.info({ query: search.query, maxResults }, 'Buscando en Instagram')
      try {
        const profiles = await this.searchOne(search.query, maxResults)
        for (const { profileUrl, username } of profiles) {
          if (seenUrls.has(profileUrl)) continue
          seenUrls.add(profileUrl)
          allLeads.push(this.profileToLead(profileUrl, username, search.query))
        }
        await sleep(RANDOM_DELAY())
      } catch (err) {
        logger.error({ query: search.query, err }, 'Error en búsqueda Instagram')
      }
    }

    logger.info({ total: allLeads.length }, 'Descubrimiento Instagram completado')
    return allLeads
  }

  /**
   * Busca un término en Instagram y devuelve hasta maxResults perfiles.
   */
  private async searchOne(query: string, maxResults: number): Promise<Array<{ profileUrl: string; username: string }>> {
    let page: Page | null = null
    try {
      page = await this.context.newPage()
      await this.setupPage(page)

      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 20_000 })
      await sleep(1000 + Math.random() * 500)

      let searchInput = await page.$('input[placeholder="Search"]')
      if (!searchInput) searchInput = await page.$('input[aria-label="Search input"]')

      if (!searchInput) {
        const searchUrl = `https://www.instagram.com/web/search/top/search/?query=${encodeURIComponent(query)}`
        await page.goto(searchUrl, { waitUntil: 'networkidle', timeout: 15_000 })
        await sleep(1500)
        return this.extractProfilesFromPage(page, maxResults)
      }

      await searchInput.click()
      await sleep(300)
      await searchInput.fill(query)
      await sleep(1500 + Math.random() * 1000)

      return this.extractProfilesFromPage(page, maxResults)
    } finally {
      await page?.close()
    }
  }

  private async extractProfilesFromPage(
    page: Page,
    maxResults: number,
  ): Promise<Array<{ profileUrl: string; username: string }>> {
    const links = await page.$$eval(
      'a[href^="/"]',
      (anchors, max) => {
        const seen = new Set<string>()
        const result: Array<{ profileUrl: string; username: string }> = []
        const skip = new Set(['explore', 'reels', 'stories', 'direct', 'accounts', 'p', ''])
        for (const a of anchors) {
          const href = (a.getAttribute('href') || '').trim()
          if (!href || !href.startsWith('/') || href.startsWith('//') || href.includes('?')) continue
          const path = href.split('/')[1]
          if (!path || skip.has(path) || seen.has(path)) continue
          seen.add(path)
          result.push({ profileUrl: `https://www.instagram.com/${path}/`, username: path })
          if (result.length >= max) break
        }
        return result
      },
      maxResults,
    )

    return links
  }

  private profileToLead(profileUrl: string, username: string, sourceQuery: string): MisProductosLead {
    const now = new Date().toISOString()
    return {
      id: randomUUID(),
      businessName: username,
      instagramUrl: profileUrl,
      hasWebsite: false,
      hasInstagram: true,
      hasWhatsapp: false,
      hasEcommerce: false,
      hasCatalog: false,
      sellsViaWhatsappLikely: false,
      brandingWeakLikely: false,
      emails: [],
      phones: [],
      contactado: false,
      enSeguimiento: false,
      sourceQuery,
      scrapedAt: now,
      leadScore: 0,
      leadTemperature: 'cold',
      opportunityReason: [],
    }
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
