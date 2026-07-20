# Local Business Prospector

Pipeline de prospección de negocios locales: descubre negocios con Google Places, enriquece sus datos scrapeando web e Instagram, y ejecuta outreach por email o WhatsApp.

---

## Requisitos

- Node.js >= 20
- Cuenta Google Cloud con **Places API** habilitada
- Cuenta SMTP (ej. Gmail con App Password) para email outreach

---

## Instalación

```bash
npm install
npx playwright install chromium
```

---

## Configuración

Copia el archivo de variables de entorno y completa los valores:

```bash
cp .env.example .env
```

Variables obligatorias:

| Variable | Descripción |
|---|---|
| `GOOGLE_PLACES_API_KEY` | API Key de Google Cloud (Places API) |
| `SMTP_HOST` | Host SMTP (ej. `smtp.gmail.com`) |
| `SMTP_PORT` | Puerto SMTP (ej. `587`) |
| `SMTP_USER` | Usuario / email remitente |
| `SMTP_PASS` | Contraseña o App Password |
| `FROM_EMAIL` | Email que aparece como remitente |
| `FROM_NAME` | Nombre que aparece como remitente |

Variables opcionales relevantes:

| Variable | Descripción | Default |
|---|---|---|
| `CONTACT_PRIORITY` | `whatsapp_first` o `email_first` | `whatsapp_first` |
| `DEFAULT_PHONE_COUNTRY` | País ISO para normalización de teléfonos | `AR` |
| `PLACES_MAX_RESULTS` | Máximo resultados por búsqueda | `20` |
| `REQUEST_DELAY_MS` | Delay entre requests (ms) | `1500` |
| `MAX_RETRIES` | Reintentos en caso de error | `3` |
| `PLAYWRIGHT_HEADLESS` | Modo headless del browser | `true` |
| `LOG_LEVEL` | Nivel de log (`trace`/`debug`/`info`/`warn`/`error`) | `info` |
| `WA_CLOUD_API_TOKEN` | Token WhatsApp Cloud API (Modo B) | — |
| `WA_PHONE_NUMBER_ID` | Phone Number ID de Meta (Modo B) | — |

---

## Flujo de uso

### 1. Configurar búsquedas

Edita el array `searches` en `src/scripts/discover.ts` (o en `pipeline.ts` si usas el pipeline completo):

```typescript
const searches: SearchParams[] = [
  { keyword: 'parrillas', location: 'Lanús' },
  { keyword: 'parrillas', location: 'Avellaneda' },
]
```

### 2. Ejecutar los pasos por separado

```bash
# Paso 1 — Busca negocios en Google Places → raw-leads.json
npm run discover

# Paso 2 — Enriquece con datos web e Instagram → enriched-leads.json
npm run enrich

# Paso 3 — Prueba el outreach sin enviar nada (dry run)
npm run outreach -- --dry-run

# Paso 3 — Envía realmente
npm run outreach
```

### 3. O ejecutar el pipeline completo

```bash
# Pipeline completo (discover → enrich → outreach) en dry run
npm run pipeline -- --dry-run

# Pipeline completo enviando realmente
npm run pipeline

# Saltar el descubrimiento si ya tienes raw-leads.json
npm run pipeline -- --skip-discover

# Saltar enriquecimiento si ya tienes enriched-leads.json
npm run pipeline -- --skip-enrich --dry-run
```

---

## Archivos generados

| Archivo | Descripción |
|---|---|
| `raw-leads.json` | Negocios encontrados por Google Places sin procesar |
| `enriched-leads.json` | Leads enriquecidos con email, Instagram y web |
| `whatsapp-queue.json` | Cola de mensajes WhatsApp para envío semi-manual (Modo A) |

---

## WhatsApp

### Modo A — Semi-manual (sin API)

Genera links `wa.me` con el mensaje pre-encodado y exporta `whatsapp-queue.json`. No requiere ninguna credencial adicional. El envío lo hace el operador abriendo cada link.

### Modo B — Cloud API / Twilio (automático)

Adapter desacoplado para Meta WhatsApp Cloud API o Twilio. Se activa configurando `WA_CLOUD_API_TOKEN` y `WA_PHONE_NUMBER_ID` en `.env`.

> **Argentina:** el sistema detecta automáticamente números móviles que requieren el prefijo `+549` para funcionar con WhatsApp.

---

## Características destacadas

- **Deduplicación en tres niveles:** por `placeId` de Google, por hash MD5 de nombre + dirección, y por website normalizado.
- **Rate limiting + reintentos:** backoff exponencial configurable vía `REQUEST_DELAY_MS` y `MAX_RETRIES`.
- **Progreso persistente:** el enriquecimiento guarda el estado cada 10 leads procesados; si falla a mitad puede retomarse sin perder trabajo.
- **Prioridad de contacto:** configurable para intentar WhatsApp primero o email primero según `CONTACT_PRIORITY`.

---

## Stack

| Herramienta | Uso |
|---|---|
| TypeScript + ts-node | Lenguaje y ejecución |
| Axios + Cheerio | HTTP scraping |
| Playwright | Scraping de páginas con JS |
| libphonenumber-js | Normalización internacional de teléfonos |
| Nodemailer | Envío de emails |
| Zod | Validación de esquemas y tipos |
| Pino | Logging estructurado |
| dotenv | Gestión de variables de entorno |
