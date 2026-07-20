import { type Browser, type Page } from 'playwright'
import { load as cheerioLoad } from 'cheerio'
import { logger } from '../config/logger'
import { sleep } from '../utils/retry'
import {
  extractEmails,
  extractMailtoEmails,
  extractRawPhones,
  extractTelLinks,
  extractInstagramUrl,
} from '../utils/regex'
import { deduplicateArray } from '../utils/dedup'
import { extractOwners } from '../utils/extractOwners'
import { CONTACT_PATHS } from '../constants/contactPaths'
import { filterValidEmails } from '../utils/emailContacts'
import {
  isSocialMediaWebsite,
  normalizeWebsiteUrl,
} from '../utils/url'
import type { WebsiteAnalysis } from '../types/mis-productos-lead'

type CheerioDoc = ReturnType<typeof cheerioLoad>

export class WebsiteAnalyzer {
  private browser: Browser

  constructor(browser: Browser) {
    this.browser = browser
  }

  async analyze(websiteUrl: string): Promise<WebsiteAnalysis> {
    const analysis: WebsiteAnalysis = {
      hasEcommerce: false,
      hasCatalog: false,
      hasCart: false,
      hasWhatsAppButton: false,
      hasInstagramLink: false,
      hasMenu: false,
      hasGallery: false,
      isLandingOnly: false,
      seemsOutdated: false,
      hasWeakBranding: false,
      detectedTechnologies: [],
      sellsViaWhatsappLikely: false,
      emails: [],
      phones: [],
      owners: [],
    }

    let page: Page | null = null
    const normalizedUrl = normalizeWebsiteUrl(websiteUrl)

    if (!normalizedUrl) {
      analysis.analysisError = `URL inválida: ${websiteUrl}`
      logger.warn({ websiteUrl }, analysis.analysisError)
      return analysis
    }

    if (isSocialMediaWebsite(normalizedUrl)) {
      analysis.analysisError = `No es un sitio web analizable (red social): ${websiteUrl}`
      logger.debug({ websiteUrl: normalizedUrl }, analysis.analysisError)
      return analysis
    }

    try {
      page = await this.browser.newPage()
      await this.setupPage(page)

      await page.goto(normalizedUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 20_000,
      })
      await sleep(1000)

      const html = await page.content()
      const text = (await page.evaluate(() => document.body?.innerText ?? '').catch(() => ''))
      const $ = cheerioLoad(html)
      const url = new URL(normalizedUrl)

      // ── Detectar e-commerce ─────────────────────────────────────────────────
      analysis.hasEcommerce = this.detectEcommerce($, html, url)

      // ── Detectar carrito ────────────────────────────────────────────────────
      analysis.hasCart = this.detectCart($, html, text)

      // ── Detectar catálogo ───────────────────────────────────────────────────
      analysis.hasCatalog = this.detectCatalog($, html, text)

      // ── Detectar botón de WhatsApp ─────────────────────────────────────────
      analysis.hasWhatsAppButton = this.detectWhatsAppButton($, html, text)

      // ── Detectar link de Instagram ──────────────────────────────────────────
      analysis.hasInstagramLink = this.detectInstagramLink($, html)

      // ── Detectar menú de navegación ─────────────────────────────────────────
      analysis.hasMenu = this.detectMenu($)

      // ── Detectar galería ────────────────────────────────────────────────────
      analysis.hasGallery = this.detectGallery($, html)

      // ── Detectar si es solo landing ─────────────────────────────────────────
      analysis.isLandingOnly = this.detectLandingOnly($, analysis)

      // ── Detectar si parece desactualizado ───────────────────────────────────
      analysis.seemsOutdated = await this.detectOutdated(page, $, html)

      // ── Detectar branding débil ─────────────────────────────────────────────
      analysis.hasWeakBranding = this.detectWeakBranding($, html, text)

      // ── Detectar tecnologías ────────────────────────────────────────────────
      analysis.detectedTechnologies = this.detectTechnologies($, html)

      // ── Detectar venta por WhatsApp como canal principal ────────────────────
      analysis.sellsViaWhatsappLikely =
        analysis.hasWhatsAppButton &&
        (!analysis.hasEcommerce || !analysis.hasCart)

      analysis.emails = filterValidEmails(deduplicateArray([
        ...extractEmails(text),
        ...extractEmails(html),
        ...extractMailtoEmails(html),
      ]))

      if (analysis.emails.length === 0) {
        const contactEmails = await this.scrapeContactPages(page, normalizedUrl)
        analysis.emails = filterValidEmails([...analysis.emails, ...contactEmails])
      }

      analysis.phones = deduplicateArray([
        ...extractRawPhones(text),
        ...extractRawPhones(html),
        ...extractTelLinks(html),
      ])
      analysis.owners = extractOwners(html, text)
      if (!analysis.hasInstagramLink) {
        const igFromHtml = extractInstagramUrl(html)
        if (igFromHtml) analysis.hasInstagramLink = true
      }

      logger.debug({ websiteUrl: normalizedUrl, analysis }, 'Análisis de sitio web completado')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.warn({ websiteUrl: normalizedUrl ?? websiteUrl, err: msg }, 'Error analizando sitio web')
      analysis.analysisError = msg
    } finally {
      await page?.close()
    }

    return analysis
  }

  // ── Detectores ──────────────────────────────────────────────────────────────

  private detectEcommerce($: CheerioDoc, html: string, url: URL): boolean {
    const ecomPlatforms = [
      'shopify',
      'tiendanube',
      'woocommerce',
      'prestashop',
      'magento',
      'vtex',
      'jumpseller',
      'mercadoshops',
      'lenceria',
    ]

    // Verificar dominio y plataformas conocidas
    for (const platform of ecomPlatforms) {
      if (url.hostname.includes(platform) || html.toLowerCase().includes(platform)) {
        return true
      }
    }

    // Detectar elementos de e-commerce
    const ecomSelectors = [
      'form[action*="cart"]',
      'input[name*="add-to-cart"]',
      'button[name="add-to-cart"]',
      '.woocommerce',
      '#shopify-section',
      '.product-add-to-cart',
      '[data-product-id]',
      '.add_to_cart_button',
      'form.cart',
    ]

    return ecomSelectors.some((sel) => $(sel).length > 0)
  }

  private detectCart($: CheerioDoc, _html: string, text: string): boolean {
    const cartKeywords = ['carrito', 'cart', 'cesta', 'bolsa de compras', 'checkout', 'pagar']
    const hasCartKeyword = cartKeywords.some((k) => text.toLowerCase().includes(k))

    const cartSelectors = [
      '.cart',
      '#cart',
      '[href*="cart"]',
      '[href*="carrito"]',
      '.shopping-cart',
      '.cart-icon',
      '[data-cart]',
    ]
    const hasCartSelector = cartSelectors.some((sel) => $(sel).length > 0)

    return hasCartKeyword || hasCartSelector
  }

  private detectCatalog($: CheerioDoc, _html: string, text: string): boolean {
    const catalogKeywords = [
      'catálogo',
      'catalogo',
      'productos',
      'colección',
      'coleccion',
      'tienda',
      'shop',
      'nuestros productos',
      'ver productos',
    ]

    const hasCatalogKeyword = catalogKeywords.some((k) => text.toLowerCase().includes(k))

    const catalogSelectors = [
      '.products',
      '.product-grid',
      '.catalog',
      '.collection',
      '[class*="product"]',
      '.wc-products',
      '.product-list',
    ]
    const hasCatalogSelector = catalogSelectors.some((sel) => $(sel).length > 0)

    return hasCatalogKeyword || hasCatalogSelector
  }

  private detectWhatsAppButton($: CheerioDoc, html: string, text: string): boolean {
    const waPatterns = [
      /wa\.me\/\d+/i,
      /api\.whatsapp\.com\/send/i,
      /whatsapp\.com\/[^"'\s]+/i,
    ]
    const hasWaLink = waPatterns.some((p) => p.test(html))

    const waKeywords = ['escribinos por whatsapp', 'contactar por whatsapp', 'pedir por whatsapp', 'whatsapp']
    const hasWaText = waKeywords.some((k) => text.toLowerCase().includes(k))

    // Buscar botón flotante de WhatsApp
    const waFloatSelectors = [
      '[class*="whatsapp"]',
      '[href*="wa.me"]',
      '[href*="whatsapp"]',
      'a[href*="api.whatsapp"]',
    ]
    const hasWaButton = waFloatSelectors.some((sel) => $(sel).length > 0)

    return hasWaLink || hasWaText || hasWaButton
  }

  private detectInstagramLink($: CheerioDoc, html: string): boolean {
    return /instagram\.com/i.test(html) || $('[href*="instagram.com"]').length > 0
  }

  private detectMenu($: CheerioDoc): boolean {
    const menuSelectors = ['nav', 'header nav', '.navbar', '.navigation', 'ul.menu', '.main-menu', '#menu']
    return menuSelectors.some((sel) => $(sel).length > 0)
  }

  private detectGallery($: CheerioDoc, html: string): boolean {
    const gallerySelectors = [
      '.gallery',
      '.photo-gallery',
      '[class*="galeria"]',
      '[class*="gallery"]',
      '.slider',
      '.swiper',
      '.carousel',
    ]
    return gallerySelectors.some((sel) => $(sel).length > 0) ||
      /galería|galeria/i.test(html)
  }

  private detectLandingOnly($: CheerioDoc, analysis: WebsiteAnalysis): boolean {
    const hasMultiplePages = analysis.hasMenu || analysis.hasCatalog || analysis.hasEcommerce
    const hasMinimalLinks = $('a').length < 5

    return !hasMultiplePages && hasMinimalLinks
  }

  private async detectOutdated(_page: Page, $: CheerioDoc, html: string): Promise<boolean> {
    // Buscar años en el copyright
    const currentYear = new Date().getFullYear()
    const copyrightMatch = html.match(/©\s*(\d{4})/i)
    if (copyrightMatch) {
      const year = parseInt(copyrightMatch[1], 10)
      if (year < currentYear - 3) return true
    }

    // Buscar meta generator con versiones muy antiguas
    const generatorMeta = $('meta[name="generator"]').attr('content') ?? ''
    const versionMatch = generatorMeta.match(/(\d+)\./)
    if (versionMatch && parseInt(versionMatch[1], 10) < 4) return true

    // Detectar tecnologías muy antiguas
    const outdatedTech = ['jquery-1', 'jquery-2', 'jquery/1', 'jquery/2', 'bootstrap/2', 'bootstrap/3']
    return outdatedTech.some((tech) => html.toLowerCase().includes(tech))
  }

  private detectWeakBranding($: CheerioDoc, html: string, text: string): boolean {
    // Heurísticas de branding débil:
    // - No tiene logo (img con "logo" en src o alt)
    const hasLogo = $('img[src*="logo"], img[alt*="logo"], .logo, #logo, .brand-logo').length > 0

    // - Pocas imágenes en general
    const imageCount = $('img').length
    const hasFewImages = imageCount < 3

    // - Texto muy corto
    const wordCount = text.split(/\s+/).length
    const hasLittleContent = wordCount < 50

    // - Usa plantilla muy genérica
    const genericPlatforms = ['wix.com', 'weebly.com', 'wordpress.com', 'blogspot', 'sites.google']
    const usesGenericPlatform = genericPlatforms.some((p) => html.includes(p))

    return !hasLogo || hasFewImages || (hasLittleContent && !usesGenericPlatform)
  }

  private detectTechnologies(_$: CheerioDoc, html: string): string[] {
    const techs: string[] = []

    const techSignatures: Record<string, string | RegExp> = {
      'WordPress': /wp-content|wp-includes/i,
      'Tienda Nube': /tiendanube\.com|nuvemshop/i,
      'Shopify': /cdn\.shopify\.com|shopify/i,
      'WooCommerce': /woocommerce/i,
      'Wix': /wix\.com|wixsite/i,
      'Squarespace': /squarespace\.com/i,
      'Webflow': /webflow\.io|webflow\.com/i,
      'Google Sites': /sites\.google\.com/i,
      'Bootstrap': /bootstrap\.min/i,
      'React': /_reactRootContainer|__NEXT_DATA__|react-dom/i,
      'Next.js': /__NEXT_DATA__/i,
      'Vue.js': /vue\.min\.js|vue@/i,
      'jQuery': /jquery\.min\.js|jquery\.js/i,
      'PrestaShop': /prestashop/i,
      'Magento': /magento|mage\//i,
    }

    for (const [name, signature] of Object.entries(techSignatures)) {
      const pattern = typeof signature === 'string'
        ? new RegExp(signature, 'i')
        : signature
      if (pattern.test(html)) {
        techs.push(name)
      }
    }

    return techs
  }

  private async scrapeContactPages(page: Page, baseUrl: string): Promise<string[]> {
    const collected: string[] = []
    const origin = new URL(baseUrl).origin

    for (const contactPath of CONTACT_PATHS) {
      try {
        await page.goto(`${origin}${contactPath}`, {
          waitUntil: 'domcontentloaded',
          timeout: 8_000,
        })
        await sleep(500)

        const html = await page.content()
        const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '')

        collected.push(
          ...extractEmails(text),
          ...extractEmails(html),
          ...extractMailtoEmails(html),
        )

        if (filterValidEmails(collected).length > 0) break
      } catch {
        continue
      }
    }

    return filterValidEmails(collected)
  }

  private async setupPage(page: Page): Promise<void> {
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'es-AR,es;q=0.9',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    })
    await page.route('**/*.{png,jpg,jpeg,gif,svg,woff,woff2,ttf,ico}', (route) => route.abort())
  }
}
