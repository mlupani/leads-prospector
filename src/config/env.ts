import * as dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  // Google Places
  GOOGLE_PLACES_API_KEY: z.string().optional(),

  // SMTP
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.string().transform((v) => v === 'true').default('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  FROM_EMAIL: z.string().email().default('desarrollos@novaluptech.com'),
  FROM_NAME: z.string().default('NovaLup Tech - Desarrollos'),

  // WhatsApp Cloud API (Modo B)
  WA_CLOUD_API_TOKEN: z.string().optional(),
  WA_PHONE_NUMBER_ID: z.string().optional(),
  WA_API_VERSION: z.string().default('v19.0'),

  // General
  CONTACT_PRIORITY: z.enum(['whatsapp_first', 'email_first']).default('whatsapp_first'),
  DEFAULT_PHONE_COUNTRY: z.string().default('AR'),
  PLACES_MAX_RESULTS: z.coerce.number().default(20),
  REQUEST_DELAY_MS: z.coerce.number().default(1500),
  MAX_RETRIES: z.coerce.number().default(3),
  PLAYWRIGHT_HEADLESS: z.string().transform((v) => v !== 'false').default('true'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),

  // Instagram: ruta del archivo donde se guarda la sesión (cookies/storage) para reutilizar login
  INSTAGRAM_AUTH_FILE: z.string().optional(),

  // PostgreSQL (Neon: pegá la connection string con ?sslmode=require)
  DATABASE_URL: z.string().default('postgresql://postgres:postgres@localhost:5432/local-scraper'),

  // Server (Railway inyecta PORT)
  PORT: z.coerce.number().default(3030),
  HOST: z.string().default('0.0.0.0'),

  // En Railway: true (solo dashboard). Local: false para poder scrapear.
  DISABLE_SCRAPERS: z
    .string()
    .transform((v) => v === 'true' || v === '1')
    .default('false'),

  // Dashboard KPI
  DAILY_CONTACT_GOAL: z.coerce.number().default(300),
  DASHBOARD_TIMEZONE: z.string().default('America/Argentina/Buenos_Aires'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('❌ Variables de entorno inválidas:')
  console.error(parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
