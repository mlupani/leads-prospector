import { z } from 'zod'

export const LeadOwnerContactSchema = z.object({
  name: z.string().optional(),
  role: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  linkedinUrl: z.string().optional(),
  source: z.string().optional(),
})
export type LeadOwnerContact = z.infer<typeof LeadOwnerContactSchema>

export const LeadOwnerSchema = z.object({
  contacts: z.array(LeadOwnerContactSchema).default([]),
  primary: LeadOwnerContactSchema.optional(),
})
export type LeadOwner = z.infer<typeof LeadOwnerSchema>

export function pickPrimaryOwner(contacts: LeadOwnerContact[]): LeadOwnerContact | undefined {
  if (contacts.length === 0) return undefined
  const withEmail = contacts.find((c) => c.email)
  if (withEmail) return withEmail
  const withPhone = contacts.find((c) => c.phone)
  if (withPhone) return withPhone
  return contacts[0]
}

export function formatOwnerSummary(owner?: LeadOwner): string {
  const primary = owner?.primary ?? pickPrimaryOwner(owner?.contacts ?? [])
  if (!primary) return ''
  const parts = [primary.name, primary.role ? `(${primary.role})` : ''].filter(Boolean)
  const contact = primary.email ?? primary.phone
  if (contact) parts.push(contact)
  return parts.join(' ').trim()
}

export function ownerContactKey(contact: LeadOwnerContact): string {
  return [
    contact.name?.toLowerCase().trim(),
    contact.role?.toLowerCase().trim(),
    contact.email?.toLowerCase().trim(),
    contact.phone?.trim(),
  ].join('|')
}

export function mergeOwnerContacts(contacts: LeadOwnerContact[]): LeadOwnerContact[] {
  const seen = new Set<string>()
  const merged: LeadOwnerContact[] = []
  for (const contact of contacts) {
    const normalized: LeadOwnerContact = {
      name: contact.name?.trim() || undefined,
      role: contact.role?.trim() || undefined,
      email: contact.email?.trim().toLowerCase() || undefined,
      phone: contact.phone?.trim() || undefined,
      linkedinUrl: contact.linkedinUrl?.trim() || undefined,
      source: contact.source?.trim() || undefined,
    }
    if (!normalized.name && !normalized.email && !normalized.phone) continue
    const key = ownerContactKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(normalized)
  }
  return merged
}

export function mergeLeadOwner(
  current?: LeadOwner,
  incomingContacts: LeadOwnerContact[] = [],
): LeadOwner | undefined {
  const contacts = mergeOwnerContacts([...(current?.contacts ?? []), ...incomingContacts])
  if (contacts.length === 0) return current?.contacts?.length ? current : undefined
  const primary = pickPrimaryOwner(contacts)
  return { contacts, primary }
}
