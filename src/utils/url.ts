const INSTAGRAM_HOSTS = ['instagram.com', 'www.instagram.com']
const FACEBOOK_HOSTS = ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com', 'fb.me']

const NON_BUSINESS_WEBSITE_HOSTS = [
  ...INSTAGRAM_HOSTS,
  ...FACEBOOK_HOSTS,
  'twitter.com',
  'www.twitter.com',
  'x.com',
  'www.x.com',
  'tiktok.com',
  'www.tiktok.com',
  'wa.me',
  'api.whatsapp.com',
  'youtube.com',
  'www.youtube.com',
  'linkedin.com',
  'www.linkedin.com',
]

function hostnameFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return null
  }
}

function hostMatches(host: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    const normalized = pattern.replace(/^www\./, '').toLowerCase()
    return host === normalized || host.endsWith(`.${normalized}`)
  })
}

/** Convierte dominios sin protocolo (ej. newstadium.com.ar) en URL navegable. */
export function normalizeWebsiteUrl(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null

  let candidate = trimmed
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate.replace(/^\/\//, '')}`
  }

  try {
    const parsed = new URL(candidate)
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null
    return parsed.href
  } catch {
    return null
  }
}

export function isSocialMediaWebsite(url: string | undefined | null): boolean {
  const normalized = normalizeWebsiteUrl(url)
  if (!normalized) return false
  const host = hostnameFromUrl(normalized)
  if (!host) return false
  return hostMatches(host, NON_BUSINESS_WEBSITE_HOSTS)
}

export function isAnalyzableBusinessWebsite(url: string | undefined | null): boolean {
  const normalized = normalizeWebsiteUrl(url)
  if (!normalized) return false
  return !isSocialMediaWebsite(normalized)
}

export interface ResolvedWebsiteLinks {
  website?: string
  instagramUrl?: string
  facebookUrl?: string
}

/** Clasifica un link de Maps: sitio real vs red social mal etiquetada como web. */
export function resolveBusinessWebsite(raw: string | undefined | null): ResolvedWebsiteLinks {
  const normalized = normalizeWebsiteUrl(raw)
  if (!normalized) return {}

  const host = hostnameFromUrl(normalized)
  if (!host) return {}

  if (hostMatches(host, INSTAGRAM_HOSTS)) {
    return { instagramUrl: normalized }
  }
  if (hostMatches(host, FACEBOOK_HOSTS)) {
    return { facebookUrl: normalized }
  }

  return { website: normalized }
}
