import { getRuntimeConfig, type Locale } from '@mgc/config'
import type { Metadata } from 'next'

const FALLBACK_SITE_URL = 'https://coopfinder.sololeveling.top'

export const DEFAULT_OG_IMAGE = '/og-image.png'

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.SITE_URL?.trim() || FALLBACK_SITE_URL
  return raw.replace(/\/+$/, '')
}

export function getGoogleSiteVerification(): string | undefined {
  const raw =
    process.env.GOOGLE_SITE_VERIFICATION?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()
  return raw || undefined
}

const HTML_LANG_MAP: Record<Locale, string> = {
  en: 'en',
  'zh-hans': 'zh-Hans',
  'zh-hant': 'zh-Hant',
  ja: 'ja',
  ko: 'ko',
}

const OG_LOCALE_MAP: Record<Locale, string> = {
  en: 'en_US',
  'zh-hans': 'zh_CN',
  'zh-hant': 'zh_TW',
  ja: 'ja_JP',
  ko: 'ko_KR',
}

export function toHtmlLang(locale: string): string {
  return HTML_LANG_MAP[locale as Locale] ?? locale
}

export function toOgLocale(locale: string): string {
  return OG_LOCALE_MAP[locale as Locale] ?? 'en_US'
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/'
  return pathname.startsWith('/') ? pathname : `/${pathname}`
}

/**
 * Matches next-intl's localePrefix strategy (`as-needed` globally: default
 * locale `en` has no prefix; `never` in CN).
 */
export function localizedPath(locale: string, pathname = '/'): string {
  const { defaultLocale, localePrefix } = getRuntimeConfig()
  const clean = normalizePathname(pathname)
  const hidePrefix = localePrefix === 'never' || (localePrefix === 'as-needed' && locale === defaultLocale)
  if (hidePrefix) return clean
  return clean === '/' ? `/${locale}` : `/${locale}${clean}`
}

export function localizedUrl(locale: string, pathname = '/'): string {
  return `${getSiteUrl()}${localizedPath(locale, pathname)}`
}

export function buildAlternates(locale: string, pathname = '/', queryString?: string): NonNullable<Metadata['alternates']> {
  const { locales, defaultLocale } = getRuntimeConfig()
  const suffix = queryString ? `?${queryString}` : ''
  const languages: Record<string, string> = {}
  for (const code of locales) {
    languages[toHtmlLang(code)] = `${localizedUrl(code, pathname)}${suffix}`
  }
  languages['x-default'] = `${localizedUrl(defaultLocale, pathname)}${suffix}`
  return {
    canonical: `${localizedUrl(locale, pathname)}${suffix}`,
    languages,
  }
}

export interface PageMetadataInput {
  locale: string
  pathname: string
  title: string
  description: string
  /** Optional query string to preserve on canonical/hreflang (e.g. `page=2`). */
  queryString?: string
  /** Optional absolute or site-relative OG image URL. */
  image?: string
  type?: 'website' | 'article'
  noindex?: boolean
  nofollow?: boolean
  /** Use exact title without layout template suffix (e.g. homepage). */
  absoluteTitle?: boolean
}

export function buildPageMetadata({
  locale,
  pathname,
  title,
  description,
  queryString,
  image,
  type = 'website',
  noindex = false,
  nofollow = false,
  absoluteTitle = false,
}: PageMetadataInput): Metadata {
  const siteUrl = getSiteUrl()
  const { locales } = getRuntimeConfig()
  const canonicalUrl = `${localizedUrl(locale, pathname)}${queryString ? `?${queryString}` : ''}`
  const resolvedImage = image
    ? image.startsWith('http://') || image.startsWith('https://')
      ? image
      : `${siteUrl}${image.startsWith('/') ? image : `/${image}`}`
    : `${siteUrl}${DEFAULT_OG_IMAGE}`
  const alternateOgLocales = locales.filter((code) => code !== locale).map((code) => toOgLocale(code))

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: buildAlternates(locale, pathname, queryString),
    openGraph: {
      type,
      url: canonicalUrl,
      siteName: 'CoopFinder',
      title,
      description,
      locale: toOgLocale(locale),
      alternateLocale: alternateOgLocales,
      images: [
        {
          url: resolvedImage,
          alt: title,
          ...(!image ? { width: 1200, height: 630, type: 'image/png' } : {}),
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [resolvedImage],
    },
    robots: noindex || nofollow
      ? {
          index: !noindex,
          follow: !nofollow,
          googleBot: { index: !noindex, follow: !nofollow },
        }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-image-preview': 'large',
            'max-snippet': -1,
            'max-video-preview': -1,
          },
        },
  }
}

/** Escapes `<` so embedded JSON-LD cannot break out of a `<script>` tag. */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
