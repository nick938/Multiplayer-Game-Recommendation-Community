import { getTranslations } from 'next-intl/server'
import { getDb, listGameCards } from '@mgc/db'
import { PLATFORM_IDS, GENRE_IDS, type PlatformId, type GenreId } from '@mgc/domain'
import { GameCard } from '@/components/game-card'
import { Link } from '@/i18n/navigation'
import { buildPageMetadata, localizedUrl, safeJsonLd } from '@/lib/seo'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

interface SearchParams {
  q?: string
  p?: string
  g?: string
  players?: string
  crossplay?: string
  page?: string
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<SearchParams>
}): Promise<Metadata> {
  const { locale } = await params
  const sp = await searchParams
  const seo = await getTranslations({ locale, namespace: 'seo' })
  const hasFilters = Boolean(sp.q || sp.p || sp.g || sp.players || sp.crossplay === '1')
  const pageNum = sp.page ? Number(sp.page) : 1
  const validPage = Number.isFinite(pageNum) && pageNum > 1 ? Math.floor(pageNum) : 1

  return buildPageMetadata({
    locale,
    pathname: '/games',
    title: validPage > 1 ? `${seo('gamesTitle')} (${validPage})` : seo('gamesTitle'),
    description: seo('gamesDescription'),
    queryString: !hasFilters && validPage > 1 ? `page=${validPage}` : undefined,
    noindex: hasFilters,
  })
}

export default async function GamesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<SearchParams>
}) {
  const { locale } = await params
  const sp = await searchParams
  const t = await getTranslations('games')
  const nav = await getTranslations({ locale, namespace: 'nav' })
  const seo = await getTranslations({ locale, namespace: 'seo' })

  const { db } = await getDb()
  const platform = PLATFORM_IDS.includes(sp.p as PlatformId) ? (sp.p as PlatformId) : undefined
  const genre = GENRE_IDS.includes(sp.g as GenreId) ? (sp.g as GenreId) : undefined
  const players = sp.players ? Number(sp.players) : null
  const crossplayOnly = sp.crossplay === '1'
  const page = sp.page ? Number(sp.page) : 1

  const result = await listGameCards(db, locale, {
    q: sp.q,
    platform,
    genre,
    players: players != null && Number.isFinite(players) ? players : undefined,
    crossplayOnly,
    page: Number.isFinite(page) ? page : 1,
  })

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize))
  const query = new URLSearchParams()
  if (sp.q) query.set('q', sp.q)
  if (platform) query.set('p', platform)
  if (genre) query.set('g', genre)
  if (sp.players) query.set('players', sp.players)
  if (crossplayOnly) query.set('crossplay', '1')

  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams(query)
    if (nextPage > 1) next.set('page', String(nextPage))
    const qs = next.toString()
    return qs ? `/games?${qs}` : '/games'
  }

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: seo('gamesTitle'),
      description: seo('gamesDescription'),
      url: localizedUrl(locale, '/games'),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'CoopFinder', item: localizedUrl(locale, '/') },
        { '@type': 'ListItem', position: 2, name: nav('games'), item: localizedUrl(locale, '/games') },
      ],
    },
  ]

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }}
      />
      <h1 className="text-2xl font-bold">{t('title')}</h1>

      <form className="flex flex-wrap items-center gap-2 text-sm">
        <input
          name="q"
          defaultValue={sp.q ?? ''}
          placeholder={t('searchPlaceholder')}
          className="w-48 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 outline-none placeholder:text-zinc-600 focus:border-emerald-500/50"
        />
        <select name="p" defaultValue={platform ?? ''} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <option value="">{t('filterPlatform')}: {t('all')}</option>
          {PLATFORM_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`platform.${id}`)}
            </option>
          ))}
        </select>
        <select name="g" defaultValue={genre ?? ''} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <option value="">{t('filterGenre')}: {t('all')}</option>
          {GENRE_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`genre.${id}`)}
            </option>
          ))}
        </select>
        <select name="players" defaultValue={sp.players ?? ''} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <option value="">{t('filterPlayers')}: {t('all')}</option>
          {[2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n}
              {n === 5 ? '+' : ''}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <input type="checkbox" name="crossplay" value="1" defaultChecked={crossplayOnly} />
          {t('filterCrossplay')}
        </label>
        <button type="submit" className="rounded-xl bg-emerald-500 px-4 py-2 font-medium text-emerald-950">
          {t('all')}
        </button>
        <span className="ml-auto text-zinc-500">{t('count', { count: result.total })}</span>
      </form>

      {result.entries.length === 0 ? (
        <p className="py-16 text-center text-zinc-400">{t('empty')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {result.entries.map((entry, idx) => (
            <GameCard key={entry.id} entry={entry} priority={idx < 4} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="rounded-xl border border-white/15 px-3 py-2 hover:bg-white/5">
              {t('prev')}
            </Link>
          ) : (
            <span className="rounded-xl border border-white/5 px-3 py-2 text-zinc-600">{t('prev')}</span>
          )}
          <span className="text-zinc-500">{t('page', { page: result.page, pages: totalPages })}</span>
          {result.page < totalPages ? (
            <Link href={pageHref(result.page + 1)} className="rounded-xl border border-white/15 px-3 py-2 hover:bg-white/5">
              {t('next')}
            </Link>
          ) : (
            <span className="rounded-xl border border-white/5 px-3 py-2 text-zinc-600">{t('next')}</span>
          )}
        </nav>
      )}
    </div>
  )
}
