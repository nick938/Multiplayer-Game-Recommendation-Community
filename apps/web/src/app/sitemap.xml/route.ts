import { getRuntimeConfig } from '@mgc/config'
import { escapeXml, getSiteUrl } from '@/lib/seo'

export const dynamic = 'force-dynamic'

/**
 * Sitemap index pointing at one sitemap per enabled locale (`/sitemaps/<locale>.xml`).
 * Splitting by locale keeps each XML payload small on Cloudflare Workers and lets
 * Google Search Console report coverage per language.
 */
export async function GET() {
  const siteUrl = getSiteUrl()
  const { locales } = getRuntimeConfig()

  const entries = locales
    .map(
      (locale) => `  <sitemap>
    <loc>${escapeXml(`${siteUrl}/sitemaps/${locale}.xml`)}</loc>
  </sitemap>`,
    )
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</sitemapindex>
`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    },
  })
}
