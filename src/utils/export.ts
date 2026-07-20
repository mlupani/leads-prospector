import fs from 'fs'
import path from 'path'
import { logger } from '../config/logger'
import type { MisProductosLead } from '../types/mis-productos-lead'

function getExportValue(lead: MisProductosLead, key: string): unknown {
  if (key.includes('.')) {
    return key.split('.').reduce<unknown>((acc, part) => {
      if (acc && typeof acc === 'object') {
        return (acc as Record<string, unknown>)[part]
      }
      return undefined
    }, lead as unknown)
  }
  return (lead as Record<string, unknown>)[key]
}

const CSV_FIELDS: Array<{ key: keyof MisProductosLead | string; label: string }> = [
  { key: 'businessName', label: 'Nombre' },
  { key: 'category', label: 'Categoría' },
  { key: 'searchCategory', label: 'Rubro búsqueda' },
  { key: 'city', label: 'Ciudad' },
  { key: 'address', label: 'Dirección' },
  { key: 'phone', label: 'Teléfono' },
  { key: 'email', label: 'Email' },
  { key: 'owner.primary.name', label: 'Dueño/Fundador' },
  { key: 'owner.primary.role', label: 'Rol dueño' },
  { key: 'owner.primary.email', label: 'Email dueño' },
  { key: 'owner.primary.phone', label: 'Teléfono dueño' },
  { key: 'website', label: 'Sitio Web' },
  { key: 'googleMapsUrl', label: 'Google Maps URL' },
  { key: 'rating', label: 'Rating' },
  { key: 'reviewCount', label: 'Reseñas' },
  { key: 'instagramUrl', label: 'Instagram' },
  { key: 'whatsappUrl', label: 'WhatsApp URL' },
  { key: 'hasWebsite', label: '¿Tiene Web?' },
  { key: 'hasInstagram', label: '¿Tiene Instagram?' },
  { key: 'hasWhatsapp', label: '¿Tiene WhatsApp?' },
  { key: 'hasEcommerce', label: '¿Tiene E-commerce?' },
  { key: 'hasCatalog', label: '¿Tiene Catálogo?' },
  { key: 'sellsViaWhatsappLikely', label: '¿Vende por WhatsApp?' },
  { key: 'brandingWeakLikely', label: '¿Branding Débil?' },
  { key: 'leadScore', label: 'Score (0-100)' },
  { key: 'leadTemperature', label: 'Temperatura' },
  { key: 'contactado', label: 'Contactado' },
  { key: 'opportunityReason', label: 'Razones de Oportunidad' },
  { key: 'sourceQuery', label: 'Query Origen' },
  { key: 'scrapedAt', label: 'Fecha Scraping' },
]

export function exportToCsv(leads: MisProductosLead[], outputPath: string): void {
  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })

    const header = CSV_FIELDS.map((f) => `"${f.label}"`).join(',')
    const rows = leads.map((lead) => {
      return CSV_FIELDS.map(({ key }) => {
        const value = getExportValue(lead, key)
        if (value === undefined || value === null) return '""'
        if (Array.isArray(value)) return `"${value.join('; ')}"`
        if (typeof value === 'boolean') return value ? '"Sí"' : '"No"'
        return `"${String(value).replace(/"/g, '""')}"`
      }).join(',')
    })

    const csvContent = [header, ...rows].join('\n')
    fs.writeFileSync(outputPath, '\uFEFF' + csvContent, 'utf-8') // BOM para Excel
    logger.info({ path: outputPath, rows: leads.length }, 'CSV exportado correctamente')
  } catch (err) {
    logger.error({ err, path: outputPath }, 'Error exportando CSV')
    throw err
  }
}

export function exportToJson(leads: MisProductosLead[], outputPath: string): void {
  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    fs.writeFileSync(outputPath, JSON.stringify(leads, null, 2), 'utf-8')
    logger.info({ path: outputPath, count: leads.length }, 'JSON exportado correctamente')
  } catch (err) {
    logger.error({ err, path: outputPath }, 'Error exportando JSON')
    throw err
  }
}

/**
 * Prepara estructura compatible con Google Sheets (array de arrays)
 */
export function toSheetsFormat(leads: MisProductosLead[]): string[][] {
  const header = CSV_FIELDS.map((f) => f.label)
  const rows = leads.map((lead) =>
    CSV_FIELDS.map(({ key }) => {
      const value = getExportValue(lead, key)
      if (value === undefined || value === null) return ''
      if (Array.isArray(value)) return value.join('; ')
      if (typeof value === 'boolean') return value ? 'Sí' : 'No'
      return String(value)
    }),
  )
  return [header, ...rows]
}

/**
 * Prepara estructura compatible con Airtable (array de objetos con fieldName → value)
 */
export function toAirtableFormat(leads: MisProductosLead[]): Record<string, unknown>[] {
  return leads.map((lead) => {
    const record: Record<string, unknown> = {}
    for (const { key, label } of CSV_FIELDS) {
      const value = getExportValue(lead, key)
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          record[label] = value.join('; ')
        } else {
          record[label] = value
        }
      }
    }
    return record
  })
}
