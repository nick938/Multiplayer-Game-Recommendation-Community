import { getRuntimeConfig, type Locale } from '@mgc/config'
import { getDb, loadSitemapEntries } from '@mgc/db'
import { escapeXml, localizedUrl, toHtmlLang } from '@/lib/seo'

export const dynamic = 'force-dynamic'

const STATIC_ROUTES: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/games', changefreq: 'daily', priority: '0.9' },
  { path: '/recommend', changefreq: 'weekly', priority: '0.9' },
  { path: '/compare', changefreq: 'weekly', priority: '0.7' },
]

function alternateLinks(pathname: string, locales: Locale[], defaultLocale: Locale): string {
  const lines = locales.map(
    (code) =>
      `    <xhtml:link rel="alternate" hreflang="${escapeXml(toHtmlLang(code))}" href="${escapeXml(localizedUrl(code, pathname))}" />`,
  )
  lines.push(
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(localizedUrl(defaultLocale, pathname))}" />`,
  )
  return lines.join('\n')
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> },
) {
  const { file } = await context.params
  if (!file.endsWith('.xml')) {
    return new Response('Not found', { status: 404 })
  }
  const locale = file.slice(0, -4) as Locale
  const { locales, defaultLocale } = getRuntimeConfig()
  if (!locales.includes(locale)) {
    return new Response('Not found', { status: 404 })
  }

  const { db } = await getDb()
  const games = await loadSitemapEntries(db)
  const latestUpdate = games.reduce<Date | null>(
    (max, item) => (!max || item.updatedAt > max ? item.updatedAt : max),
    null,
  )
  const staticLastmod = latestUpdate ? latestUpdate.toISOString().slice(0, 10) : undefined

  const urls: string[] = []
  for (const route of STATIC_ROUTES) {
    urls.push(`  <url>
    <loc>${escapeXml(localizedUrl(locale, route.path))}</loc>${
      staticLastmod ? `\n    <lastmod>${staticLastmod}</lastmod>` : ''
    }
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
${alternateLinks(route.path, locales, defaultLocale)}
  </url>`)
  }

  for (const game of games) {
    const pathname = `/game/${game.slug}`
    const lastmod = game.updatedAt.toISOString().slice(0, 10)
    urls.push(`  <url>
    <loc>${escapeXml(localizedUrl(locale, pathname))}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
${alternateLinks(pathname, locales, defaultLocale)}
  </url>`)
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    },
  })
}
