import { load as cheerioLoad } from 'cheerio'
import { extractEmails, extractRawPhones } from './regex'
import type { LeadOwnerContact } from '../types/lead-owner'
import { mergeOwnerContacts } from '../types/lead-owner'

const ROLE_KEYWORDS = [
  'fundador',
  'fundadora',
  'cofundador',
  'cofundadora',
  'dueño',
  'dueña',
  'propietario',
  'propietaria',
  'ceo',
  'director',
  'directora',
  'gerente',
  'seo',
  'socio',
  'socia',
  'presidente',
  'titular',
  'responsable',
  'contacto comercial',
]

const ROLE_PATTERN = ROLE_KEYWORDS.join('|')

function normalizeName(name: string): string | undefined {
  const cleaned = name
    .replace(/\s+/g, ' ')
    .replace(/[|•·]/g, '')
    .trim()
  if (!cleaned || cleaned.length < 3 || cleaned.length > 60) return undefined
  if (/^\d/.test(cleaned)) return undefined
  if (/^(www|http|info|contacto|email|tel)/i.test(cleaned)) return undefined
  return cleaned
}

function enrichContactFromContext(
  contact: LeadOwnerContact,
  context: string,
): LeadOwnerContact {
  const emails = extractEmails(context)
  const phones = extractRawPhones(context)
  return {
    ...contact,
    email: contact.email ?? emails[0],
    phone: contact.phone ?? phones[0],
  }
}

function extractRoleNameMatches(text: string, source: string): LeadOwnerContact[] {
  const contacts: LeadOwnerContact[] = []
  const roleFirst = new RegExp(
    `(?:${ROLE_PATTERN})\\s*[:\\-–—]?\\s*([A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+(?:\\s+(?:de|del|la|y)\\s+)?[A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+(?:\\s+[A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+)?)`,
    'gi',
  )
  const nameFirst = new RegExp(
    `([A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+(?:\\s+[A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+){0,2})\\s*[,–\\-—]\\s*(?:${ROLE_PATTERN})\\b`,
    'gi',
  )

  for (const regex of [roleFirst, nameFirst]) {
    let match: RegExpExecArray | null
    while ((match = regex.exec(text)) !== null) {
      const rawName = match[1]
      const roleMatch = match[0].toLowerCase()
      const role = ROLE_KEYWORDS.find((k) => roleMatch.includes(k))
      const name = normalizeName(rawName)
      if (!name) continue
      const start = Math.max(0, match.index - 40)
      const end = Math.min(text.length, match.index + match[0].length + 120)
      contacts.push(
        enrichContactFromContext(
          { name, role, source },
          text.slice(start, end),
        ),
      )
    }
  }

  return contacts
}

function extractFromJsonLd(html: string): LeadOwnerContact[] {
  const contacts: LeadOwnerContact[] = []
  const scripts = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? []

  for (const script of scripts) {
    const jsonText = script.replace(/<\/?script[^>]*>/gi, '').trim()
    try {
      const parsed = JSON.parse(jsonText) as unknown
      collectJsonLdPeople(parsed, contacts)
    } catch {
      /* ignore invalid JSON-LD */
    }
  }

  return contacts
}

function collectJsonLdPeople(node: unknown, contacts: LeadOwnerContact[]): void {
  if (!node) return
  if (Array.isArray(node)) {
    node.forEach((item) => collectJsonLdPeople(item, contacts))
    return
  }
  if (typeof node !== 'object') return

  const obj = node as Record<string, unknown>
  const typeValue = obj['@type']
  const types = Array.isArray(typeValue) ? typeValue : typeValue ? [typeValue] : []
  const isPerson = types.some((t) => String(t).toLowerCase() === 'person')

  if (isPerson && typeof obj.name === 'string') {
    const name = normalizeName(obj.name)
    if (name) {
      contacts.push({
        name,
        role: typeof obj.jobTitle === 'string' ? obj.jobTitle.toLowerCase() : undefined,
        email: typeof obj.email === 'string' ? obj.email : undefined,
        phone: typeof obj.telephone === 'string' ? obj.telephone : undefined,
        linkedinUrl: typeof obj.sameAs === 'string' && obj.sameAs.includes('linkedin')
          ? obj.sameAs
          : undefined,
        source: 'json-ld',
      })
    }
  }

  if (obj.founder) collectJsonLdPeople(obj.founder, contacts)
  if (obj.employee) collectJsonLdPeople(obj.employee, contacts)
  if (obj.member) collectJsonLdPeople(obj.member, contacts)
  if (obj.author) collectJsonLdPeople(obj.author, contacts)
  if (obj['@graph']) collectJsonLdPeople(obj['@graph'], contacts)
}

function extractFromAboutSections(html: string): LeadOwnerContact[] {
  const $ = cheerioLoad(html)
  const contacts: LeadOwnerContact[] = []
  const selectors = [
    '[class*="about"]',
    '[class*="nosotros"]',
    '[class*="equipo"]',
    '[class*="team"]',
    '[id*="about"]',
    '[id*="nosotros"]',
    '[id*="equipo"]',
  ]

  for (const selector of selectors) {
    $(selector).each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim()
      if (text.length < 20 || text.length > 4000) return
      contacts.push(...extractRoleNameMatches(text, 'about-section'))
    })
  }

  return contacts
}

function extractFromMeta(html: string): LeadOwnerContact[] {
  const contacts: LeadOwnerContact[] = []
  const authorMatch = html.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i)
  if (authorMatch?.[1]) {
    const name = normalizeName(authorMatch[1])
    if (name) contacts.push({ name, role: 'autor', source: 'meta-author' })
  }
  return contacts
}

export function extractOwners(html: string, text: string): LeadOwnerContact[] {
  const contacts = mergeOwnerContacts([
    ...extractRoleNameMatches(text, 'page-text'),
    ...extractFromAboutSections(html),
    ...extractFromJsonLd(html),
    ...extractFromMeta(html),
  ])

  return contacts.filter((c) => c.name || c.email || c.phone)
}
