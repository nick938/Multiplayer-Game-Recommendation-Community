import { cache } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { getDb, loadGameBySlug, getReviews, getUserGameStatuses, type CatalogEntry } from '@mgc/db'
import { currentUser } from '@/lib/session'
import { getRuntimeConfig } from '@mgc/config'
import { CrossplayMatrix } from '@/components/crossplay-matrix'
import { SaveButtons } from '@/components/save-buttons'
import { ReviewForm } from '@/components/review-form'
import { CorrectionForm } from '@/components/correction-form'
import { MonetizationSlot } from '@/components/monetization-slot'
import { buildPageMetadata, localizedUrl, safeJsonLd, toHtmlLang } from '@/lib/seo'
import type { LibraryStatus } from '@/app/actions/games'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'

const getCachedGame = cache(async (locale: string, slug: string) => {
  const { db } = await getDb()
  return loadGameBySlug(db, locale, slug)
})

interface Props {
  params: Promise<{ locale: string; slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const entry = await getCachedGame(locale, slug)
  if (!entry) return { robots: { index: false, follow: false } }

  const seo = await getTranslations({ locale, namespace: 'seo' })
  const maxPlayers = entry.coop?.maxOnlinePlayers ?? 4
  const description =
    entry.shortDescription?.trim() ||
    entry.description?.trim().slice(0, 160) ||
    seo('gameDescription', { name: entry.displayName, players: maxPlayers })

  return buildPageMetadata({
    locale,
    pathname: `/game/${entry.slug}`,
    title: seo('gameTitle', { name: entry.displayName }),
    description,
    image: entry.coverUrl ?? entry.iconUrl ?? undefined,
    type: 'website',
  })
}

const COPY_KEY: Record<string, string> = {
  each_own_copy: 'copiesEachOwnCopy',
  friend_pass: 'copiesFriendPass',
  single_shared_screen: 'copiesSingleSharedScreen',
}

export default async function GameDetailPage({ params }: Props) {
  const { locale, slug } = await params
  const t = await getTranslations()
  const { db } = await getDb()

  const entry = await getCachedGame(locale, slug)
  if (!entry) notFound()

  const user = await currentUser()
  const features = getRuntimeConfig().features
  const [reviews, statuses] = await Promise.all([
    getReviews(db, entry.id),
    user ? getUserGameStatuses(db, user.id) : Promise.resolve([]),
  ])
  const currentStatus = (statuses.find((s) => s.gameId === entry.id)?.status ?? null) as LibraryStatus | null

  const coop = entry.coop
  const gameUrl = localizedUrl(locale, `/game/${entry.slug}`)
  const platformLabels = entry.platforms.map((p) => t(`platform.${p}`))
  const videoGameJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: entry.displayName,
    url: gameUrl,
    inLanguage: toHtmlLang(locale),
    ...(entry.aliases.length > 0 ? { alternateName: entry.aliases.slice(0, 6) } : {}),
    ...(entry.shortDescription || entry.description
      ? { description: entry.shortDescription || entry.description?.slice(0, 300) }
      : {}),
    ...(entry.coverUrl ?? entry.iconUrl ? { image: entry.coverUrl ?? entry.iconUrl } : {}),
    ...(entry.releaseDate
      ? { datePublished: entry.releaseDate }
      : entry.releaseYear
        ? { datePublished: String(entry.releaseYear) }
        : {}),
    ...(entry.genres.length > 0 ? { genre: entry.genres.map((g) => t(`genre.${g}`)) } : {}),
    ...(platformLabels.length > 0 ? { gamePlatform: platformLabels } : {}),
    ...(entry.developers.length > 0
      ? { author: entry.developers.map((name) => ({ '@type': 'Organization', name })) }
      : entry.developer
        ? { author: { '@type': 'Organization', name: entry.developer } }
        : {}),
    ...(entry.publishers.length > 0
      ? { publisher: entry.publishers.map((name) => ({ '@type': 'Organization', name })) }
      : entry.publisher
        ? { publisher: { '@type': 'Organization', name: entry.publisher } }
        : {}),
    playMode: [
      ...(coop?.onlineCoop ? ['CoOp', 'MultiPlayer'] : []),
      ...(coop?.localCoop || coop?.splitScreen ? ['CoOp'] : []),
    ].filter((v, i, arr) => arr.indexOf(v) === i),
    ...(coop && coop.maxOnlinePlayers >= 1
      ? {
          numberOfPlayers: {
            '@type': 'QuantitativeValue',
            minValue: coop.minOnlinePlayers,
            maxValue: coop.maxOnlinePlayers,
          },
        }
      : {}),
    ...(entry.isFree || entry.price
      ? {
          offers: {
            '@type': 'Offer',
            url: entry.steamAppId ? `https://store.steampowered.com/app/${entry.steamAppId}` : gameUrl,
            priceCurrency: entry.price?.currency ?? 'USD',
            price: entry.isFree || entry.price?.final === 0 ? '0' : ((entry.price?.final ?? 0) / 100).toFixed(2),
            availability: 'https://schema.org/InStock',
          },
        }
      : {}),
    ...(entry.ratingSource === 'community' && entry.communityRating != null && entry.ratingCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: entry.communityRating,
            bestRating: 10,
            worstRating: 1,
            ratingCount: entry.ratingCount,
          },
        }
      : {}),
    ...(entry.steamAppId ? { sameAs: `https://store.steampowered.com/app/${entry.steamAppId}` } : {}),
  }
  const structuredData = [
    videoGameJsonLd,
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'CoopFinder', item: localizedUrl(locale, '/') },
        { '@type': 'ListItem', position: 2, name: t('nav.games'), item: localizedUrl(locale, '/games') },
        { '@type': 'ListItem', position: 3, name: entry.displayName, item: gameUrl },
      ],
    },
  ]

  return (
    <article className="space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }}
      />
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {entry.coverUrl ?? entry.iconUrl ? (
          <div className="h-28 w-full shrink-0 overflow-hidden rounded-2xl bg-white/[0.04] sm:w-52">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={entry.coverUrl ?? entry.iconUrl!}
              alt={entry.displayName}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div
            className="grid h-28 w-full shrink-0 place-items-center rounded-2xl text-3xl font-black text-black/50 sm:w-44"
            style={{
              background: `linear-gradient(135deg, oklch(0.72 0.14 ${entry.coverHue}), oklch(0.55 0.16 ${(entry.coverHue + 60) % 360}))`,
            }}
          >
            {entry.name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">{entry.displayName}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {(entry.developers.length > 0 ? entry.developers.join(', ') : entry.developer) || null}
            {entry.releaseDate
              ? ` · ${entry.releaseDate}`
              : entry.releaseYear
                ? ` · ${entry.releaseYear}`
                : ''}
            {entry.comingSoon ? ` · ${t('game.comingSoon')}` : ''}
            {entry.currentPlayers != null ? ` · ${t('game.currentPlayers', { count: entry.currentPlayers })}` : ''}
          </p>
          {entry.shortDescription && <p className="mt-3 max-w-2xl text-zinc-300">{entry.shortDescription}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-zinc-400">
            {entry.genres.map((genre) => (
              <span key={genre} className="rounded-md bg-white/[0.06] px-2 py-0.5">
                {t(`genre.${genre}`)}
              </span>
            ))}
            {entry.tags.map((tag) => (
              <span key={tag} className="rounded-md bg-white/[0.04] px-2 py-0.5">
                {t(`tag.${tag}`)}
              </span>
            ))}
          </div>
        </div>
        {entry.communityRating != null && (
          <div className="sm:ml-auto sm:text-right">
            <div className="text-3xl font-bold text-emerald-400">{t('game.of10', { score: entry.communityRating })}</div>
            <div className="text-xs text-zinc-500">
              {entry.ratingSource === 'editor' ? t('game.editorTag') : `${t('game.communityTag')} · ${entry.ratingCount}`}
            </div>
          </div>
        )}
      </header>

      <MonetizationSlot placement="detail" />

      {user ? (
        <SaveButtons slug={entry.slug} current={currentStatus} />
      ) : (
        <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm text-zinc-400">
          {t('game.loginToInteract')}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-semibold">{t('game.coopInfo')}</h2>
          {coop && <FactGrid entry={entry} />}
          {entry.description && <p className="pt-2 text-sm leading-relaxed text-zinc-400">{entry.description}</p>}
          {coop?.sourceUrl && (
            <p className="text-xs text-zinc-500">
              {t('game.source')}:{' '}
              <a className="underline underline-offset-4 hover:text-zinc-300" href={coop.sourceUrl} target="_blank" rel="noreferrer">
                {safeHost(coop.sourceUrl)}
              </a>
              {coop.verifiedAt && ` · ${t('game.verified', { date: coop.verifiedAt.slice(0, 10) })}`}
            </p>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="font-semibold">{t('game.crossplayMatrix')}</h2>
          <CrossplayMatrix entry={entry} />
          <p className="text-xs text-zinc-500">
            {t('game.crossSave')}: {entry.crossSave ? t('game.supported') : t('game.notSupported')}
          </p>
        </section>
      </div>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="font-semibold">{t('game.groupSizeRatings')}</h2>
        <GroupSizeBars entry={entry} />
      </section>

      <StoreDetailsSection entry={entry} />

      {entry.screenshots.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t('game.screenshots')}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {entry.screenshots.slice(0, 8).map((shot, idx) => (
              <a
                key={shot.id ?? shot.full}
                href={shot.full}
                target="_blank"
                rel="noreferrer"
                className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shot.thumbnail}
                  alt={`${entry.displayName} ${idx + 1}`}
                  loading="lazy"
                  className="aspect-video w-full object-cover transition hover:scale-105"
                />
              </a>
            ))}
          </div>
        </section>
      )}

      {entry.systemRequirements && <SystemRequirementsSection req={entry.systemRequirements} />}

      <section className="space-y-3">
        <h2 className="font-semibold">{t('game.reviews')}</h2>
        {features.ugc && user && <ReviewForm slug={entry.slug} />}
        {reviews.length === 0 ? (
          <p className="text-sm text-zinc-500">{t('game.reviewEmpty')}</p>
        ) : (
          <ul className="space-y-2">
            {reviews.map((review) => (
              <li key={review.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
                <div className="flex items-baseline gap-2">
                  <span className="font-medium text-zinc-200">{review.author}</span>
                  {review.groupSize != null && (
                    <span className="text-xs text-emerald-400">{t('game.playersCount', { count: review.groupSize })}</span>
                  )}
                  <span className="ml-auto text-xs text-zinc-600">{review.createdAt.toISOString().slice(0, 10)}</span>
                </div>
                <p className="mt-1 text-zinc-300">{review.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CorrectionForm slug={entry.slug} />
    </article>
  )
}

async function FactGrid({ entry }: { entry: CatalogEntry }) {
  const t = await getTranslations()
  const coop = entry.coop!
  const yes = t('game.supported')
  const no = t('game.notSupported')
  const mark = (value: boolean) => (value ? yes : no)
  const facts: Array<[string, string]> = [
    [t('game.onlineCoop'), mark(coop.onlineCoop)],
    [t('game.localCoop'), mark(coop.localCoop)],
    [t('game.splitScreen'), mark(coop.splitScreen)],
    [t('game.lan'), mark(coop.lan)],
    [t('game.maxPlayers'), String(coop.maxOnlinePlayers)],
    [t('game.dedicatedServer'), coop.dedicatedServer == null ? t('game.unknown') : mark(coop.dedicatedServer)],
    [t('game.friendPass'), mark(coop.friendPass)],
    [t('game.copiesRequired'), t(`game.${COPY_KEY[coop.copiesRequired] ?? 'copiesEachOwnCopy'}`)],
    [t('game.session'), t(`session.${coop.sessionLength}`)],
    [t('game.intensity'), t(`intensityWord.${coop.intensity}`)],
  ]
  if (coop.difficulty != null) facts.push([t('game.difficulty'), t('game.of10', { score: coop.difficulty })])
  if (coop.grind != null) facts.push([t('game.grind'), t('game.of10', { score: coop.grind })])
  if (coop.communication != null) facts.push([t('game.communication'), t('game.of10', { score: coop.communication })])

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
      {facts.map(([label, value]) => (
        <div key={label} className="flex flex-col border-b border-white/5 pb-1.5">
          <dt className="text-xs text-zinc-500">{label}</dt>
          <dd className={value === no ? 'text-zinc-500' : 'text-zinc-200'}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

async function GroupSizeBars({ entry }: { entry: CatalogEntry }) {
  const t = await getTranslations()
  const buckets: Array<2 | 3 | 4 | 5> = [2, 3, 4, 5]
  return (
    <div className="space-y-2">
      {buckets.map((size) => {
        const stat = entry.groupSizeRatings[size]
        return (
          <div key={size} className="flex items-center gap-3 text-sm">
            <span className="w-12 shrink-0 text-zinc-400">{size === 5 ? '5+' : size}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
              {stat && <div className="h-full rounded-full bg-emerald-500/80" style={{ width: `${stat.score * 10}%` }} />}
            </div>
            <span className="w-40 shrink-0 text-right text-xs text-zinc-500">
              {stat
                ? `${t('game.of10', { score: stat.score })} · ${stat.source === 'editor' ? t('game.editorTag') : `${t('game.communityTag')} ${stat.count}`}`
                : '—'}
            </span>
          </div>
        )
      })}
    </div>
  )
}

async function StoreDetailsSection({ entry }: { entry: CatalogEntry }) {
  const t = await getTranslations()
  const rows: Array<[string, string]> = []
  const priceText = entry.isFree
    ? t('game.free')
    : entry.price
      ? entry.price.final === 0
        ? t('game.free')
        : `${entry.price.finalFormatted ?? `${entry.price.currency} ${(entry.price.final / 100).toFixed(2)}`}${entry.price.discountPercent > 0 ? ` (-${entry.price.discountPercent}%)` : ''}`
      : null
  if (priceText) rows.push([t('game.price'), priceText])
  const devs = entry.developers.length > 0 ? entry.developers.join(', ') : entry.developer
  if (devs) rows.push([t('game.developers'), devs])
  const pubs = entry.publishers.length > 0 ? entry.publishers.join(', ') : entry.publisher
  if (pubs) rows.push([t('game.publisher'), pubs])
  if (entry.releaseDate) rows.push([t('game.released'), entry.releaseDate])
  if (entry.supportedPlatforms.length > 0) {
    const labelMap: Record<string, string> = { windows: 'Windows', mac: 'macOS', linux: 'Linux' }
    rows.push([t('game.systems'), entry.supportedPlatforms.map((p) => labelMap[p] ?? p).join(' · ')])
  }
  if (entry.controllerSupport) rows.push([t('game.controller'), entry.controllerSupport])
  if (entry.steamRecommendations != null) {
    rows.push([t('game.recommendations'), entry.steamRecommendations.toLocaleString()])
  }
  if (entry.achievementsCount != null && entry.achievementsCount > 0) {
    rows.push([t('game.achievements'), String(entry.achievementsCount)])
  }
  if (entry.dlcCount != null && entry.dlcCount > 0) {
    rows.push([t('game.dlc'), String(entry.dlcCount)])
  }
  if (entry.requiredAge != null && entry.requiredAge > 0) {
    rows.push([t('game.requiredAge'), `${entry.requiredAge}+`])
  }

  const hasLinks = Boolean(entry.website || entry.steamAppId)
  if (rows.length === 0 && !entry.supportedLanguages && !hasLinks) return null

  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('game.steamDetails')}</h2>
        <div className="flex flex-wrap gap-3 text-xs">
          {entry.website && (
            <a className="text-emerald-400 underline underline-offset-4 hover:text-emerald-300" href={entry.website} target="_blank" rel="noreferrer">
              {t('game.website')}
            </a>
          )}
          {entry.steamAppId && (
            <a
              className="text-emerald-400 underline underline-offset-4 hover:text-emerald-300"
              href={`https://store.steampowered.com/app/${entry.steamAppId}`}
              target="_blank"
              rel="noreferrer"
            >
              {t('game.steamPage')}
            </a>
          )}
        </div>
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col border-b border-white/5 pb-1.5">
              <dt className="text-xs text-zinc-500">{label}</dt>
              <dd className="text-zinc-200">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {entry.supportedLanguages && (
        <p className="text-xs leading-relaxed text-zinc-400">
          <span className="text-zinc-500">{t('game.languages')}: </span>
          {entry.supportedLanguages}
        </p>
      )}
    </section>
  )
}

async function SystemRequirementsSection({
  req,
}: {
  req: NonNullable<CatalogEntry['systemRequirements']>
}) {
  const t = await getTranslations()
  const entries: Array<{ os: string; info: { minimum?: string; recommended?: string } }> = []
  if (req.pc?.minimum || req.pc?.recommended) entries.push({ os: 'Windows', info: req.pc })
  if (req.mac?.minimum || req.mac?.recommended) entries.push({ os: 'macOS', info: req.mac })
  if (req.linux?.minimum || req.linux?.recommended) entries.push({ os: 'Linux', info: req.linux })
  if (entries.length === 0) return null

  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="font-semibold">{t('game.systemRequirements')}</h2>
      <div className="space-y-4">
        {entries.map(({ os, info }) => (
          <div key={os} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-400">{os}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {info.minimum && (
                <div className="rounded-xl border border-white/5 bg-black/20 p-3 text-xs leading-relaxed text-zinc-400">
                  <div className="mb-1 font-medium text-zinc-300">{t('game.minimum')}</div>
                  <p className="whitespace-pre-line">{info.minimum}</p>
                </div>
              )}
              {info.recommended && (
                <div className="rounded-xl border border-white/5 bg-black/20 p-3 text-xs leading-relaxed text-zinc-400">
                  <div className="mb-1 font-medium text-zinc-300">{t('game.recommended')}</div>
                  <p className="whitespace-pre-line">{info.recommended}</p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function safeHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
