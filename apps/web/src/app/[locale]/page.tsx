import { getTranslations } from 'next-intl/server'
import { getDb, getCatalogStats, loadFeaturedGames } from '@mgc/db'
import { Link } from '@/i18n/navigation'
import { GameCard } from '@/components/game-card'
import { MonetizationSlot } from '@/components/monetization-slot'
import { buildPageMetadata, getSiteUrl, localizedUrl, safeJsonLd, toHtmlLang } from '@/lib/seo'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const seo = await getTranslations({ locale, namespace: 'seo' })
  return buildPageMetadata({
    locale,
    pathname: '/',
    title: seo('homeTitle'),
    description: seo('homeDescription'),
    absoluteTitle: true,
  })
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations('home')
  const seo = await getTranslations({ locale, namespace: 'seo' })

  const { db } = await getDb()
  const [stats, featured] = await Promise.all([getCatalogStats(db), loadFeaturedGames(db, locale, 8)])

  const siteUrl = getSiteUrl()
  const homeUrl = localizedUrl(locale, '/')
  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'CoopFinder',
      url: homeUrl,
      inLanguage: toHtmlLang(locale),
      description: seo('homeDescription'),
      potentialAction: {
        '@type': 'SearchAction',
        target: `${localizedUrl(locale, '/games')}?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'CoopFinder',
      url: siteUrl,
      logo: `${siteUrl}/apple-touch-icon.png`,
    },
  ]

  return (
    <div className="space-y-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }}
      />
      <section className="mx-auto max-w-3xl py-10 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{t('heroTitle')}</h1>
        <p className="mx-auto mt-4 max-w-xl text-zinc-400">{t('heroSubtitle')}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/recommend"
            className="rounded-xl bg-emerald-500 px-6 py-3 font-semibold text-emerald-950 transition hover:bg-emerald-400"
          >
            {t('ctaFinder')}
          </Link>
          <Link
            href="/games"
            className="rounded-xl border border-white/15 px-6 py-3 font-medium text-zinc-200 transition hover:bg-white/5"
          >
            {t('ctaBrowse')}
          </Link>
        </div>
        <dl className="mx-auto mt-10 grid max-w-md grid-cols-3 gap-4 text-sm text-zinc-400">
          <div>
            <dt className="text-2xl font-bold text-zinc-100">{stats.games}</dt>
            <dd>{t('statGames')}</dd>
          </div>
          <div>
            <dt className="text-2xl font-bold text-zinc-100">{stats.crossplayFacts}</dt>
            <dd>{t('statCrossplayRules')}</dd>
          </div>
          <div>
            <dt className="text-2xl font-bold text-emerald-400">✓</dt>
            <dd>{t('statAccuracy')}</dd>
          </div>
        </dl>
      </section>

      <MonetizationSlot placement="home" />

      <section>
        <h2 className="mb-4 text-xl font-semibold">{t('featured')}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((entry) => (
            <GameCard key={entry.id} entry={entry} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-6 text-xl font-semibold">{t('howItWorks')}</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((step) => (
            <li key={step} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="text-sm font-bold text-emerald-400">{step}</span>
              <h3 className="mt-2 font-medium">{t(`step${step}Title`)}</h3>
              <p className="mt-1 text-sm text-zinc-400">{t(`step${step}Body`)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
