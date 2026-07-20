import { chromium, type Browser } from 'playwright'
import { logger } from '../config/logger'
import { env } from '../config/env'
import { GoogleSearchEnrichment } from './GoogleSearchEnrichment'
import { InstagramEnrichmentService } from './InstagramEnrichmentService'
import { WebsiteAnalyzer } from './WebsiteAnalyzer'

const BROWSER_ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']

export class EnrichmentSession {
  private browser: Browser | null = null
  websiteAnalyzer: WebsiteAnalyzer | null = null
  googleSearchEnrichment: GoogleSearchEnrichment | null = null
  instagramEnrichment: InstagramEnrichmentService | null = null

  async launch(): Promise<void> {
    await this.close()
    this.browser = await chromium.launch({
      headless: env.PLAYWRIGHT_HEADLESS,
      args: BROWSER_ARGS,
    })
    this.websiteAnalyzer = new WebsiteAnalyzer(this.browser)
    this.googleSearchEnrichment = new GoogleSearchEnrichment(this.browser)
    this.instagramEnrichment = new InstagramEnrichmentService(this.browser)
    logger.info('EnrichmentSession: browser iniciado')
  }

  isAlive(): boolean {
    return !!this.browser?.isConnected()
  }

  async ensureAlive(): Promise<void> {
    if (this.isAlive()) return
    logger.warn('EnrichmentSession: browser caído, reiniciando...')
    await this.launch()
  }

  async close(): Promise<void> {
    await this.googleSearchEnrichment?.close()
    this.googleSearchEnrichment = null
    this.websiteAnalyzer = null
    this.instagramEnrichment = null
    if (this.browser) {
      await this.browser.close().catch(() => undefined)
      this.browser = null
    }
  }
}
