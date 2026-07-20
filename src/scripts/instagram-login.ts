/**
 * Script: instagram-login
 * Abre Instagram en el navegador para que inicies sesión una vez.
 * La sesión se guarda en src/data/instagram-auth.json y se reutiliza en el scraper.
 *
 * Uso:
 *   npm run instagram-login
 *   npx ts-node src/scripts/instagram-login.ts
 *
 * Ejecutalo una vez, logueate en la ventana que se abre y esperá a que guarde la sesión.
 */

import '../config/env'
import fs from 'fs'
import path from 'path'
import { chromium } from 'playwright'
import { getInstagramAuthPath } from '../services/InstagramDiscoveryService'
import { logger } from '../config/logger'

const AUTH_TIMEOUT_MS = 120_000 // 2 minutos para loguearse

async function main() {
  const authPath = getInstagramAuthPath()
  logger.info({ authPath }, 'Abriendo Instagram para que inicies sesión (una sola vez)')

  const browser = await chromium.launch({
    headless: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  })

  const page = await context.newPage()

  try {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30_000 })
    logger.info('Iniciá sesión en la ventana del navegador. Cuando veas tu feed, la sesión se guardará automáticamente.')

    // Esperar a que aparezca el campo de búsqueda (indica que está logueado) o timeout
    await Promise.race([
      page.waitForSelector('input[placeholder="Search"]', { timeout: AUTH_TIMEOUT_MS }),
      page.waitForSelector('input[aria-label="Search input"]', { timeout: AUTH_TIMEOUT_MS }),
    ]).catch(() => {
      logger.warn('Timeout: no se detectó sesión iniciada. Guardando estado actual por si ya estabas logueado.')
    })

    fs.mkdirSync(path.dirname(authPath), { recursive: true })
    await context.storageState({ path: authPath })
    logger.info({ authPath }, 'Sesión guardada. En los próximos scrapings de Instagram se reutilizará.')
  } finally {
    await browser.close()
  }

  process.exit(0)
}

main().catch((err) => {
  logger.error({ err }, 'Error en instagram-login')
  process.exit(1)
})
