const BLOCKED_EMAIL_FRAGMENTS = [
  '@sentry.',
  '@facebook.',
  '@instagram.',
  '@google.',
  '@example.',
  '@test.',
  '@w3.org',
  '@schema.org',
  'noreply@',
  'no-reply@',
  'donotreply@',
  'mailer-daemon@',
]

const BLOCKED_TLD_SUFFIXES = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']

export function isValidBusinessEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase()
  if (!normalized || normalized.length > 120) return false
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) return false
  if (BLOCKED_TLD_SUFFIXES.some((ext) => normalized.endsWith(ext))) return false
  if (BLOCKED_EMAIL_FRAGMENTS.some((frag) => normalized.includes(frag))) return false
  return true
}

export function filterValidEmails(emails: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of emails) {
    const email = raw.trim().toLowerCase()
    if (!isValidBusinessEmail(email) || seen.has(email)) continue
    seen.add(email)
    result.push(email)
  }
  return result
}

export function mergeEmails(...groups: Array<string[] | undefined>): string[] {
  return filterValidEmails(groups.flatMap((g) => g ?? []))
}

export interface LeadEmailSource {
  email?: string | null
  emails?: string[] | null
  owner?: {
    primary?: { email?: string }
    contacts?: Array<{ email?: string }>
  }
}

export function getLeadEmails(lead: LeadEmailSource): string[] {
  const ownerEmails = (lead.owner?.contacts ?? [])
    .map((c) => c.email)
    .filter((email): email is string => !!email)

  if (lead.owner?.primary?.email) {
    ownerEmails.push(lead.owner.primary.email)
  }

  return mergeEmails(
    lead.emails ?? [],
    lead.email ? [lead.email] : [],
    ownerEmails,
  )
}

export function primaryLeadEmail(lead: LeadEmailSource): string | undefined {
  return getLeadEmails(lead)[0]
}
