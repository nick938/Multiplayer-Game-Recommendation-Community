import { getTranslations } from 'next-intl/server'
import type { CatalogEntry, GameCardItem } from '@mgc/db'
import { Link } from '@/i18n/navigation'

type CardData = GameCardItem | CatalogEntry

/** Uses compact Steam capsule art when available (4x smaller than header), falling back to a procedural gradient. */
function Cover({
  hue,
  name,
  imageUrl,
  priority,
}: {
  hue: number
  name: string
  imageUrl?: string | null
  priority?: boolean
}) {
  if (imageUrl) {
    return (
      <div className="relative h-24 overflow-hidden rounded-xl bg-white/[0.04]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={name}
          width={231}
          height={87}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          className="h-full w-full object-cover transition group-hover:scale-105"
        />
      </div>
    )
  }
  return (
    <div
      className="grid h-24 place-items-center rounded-xl text-xl font-black text-black/50"
      style={{
        background: `linear-gradient(135deg, oklch(0.72 0.14 ${hue}), oklch(0.55 0.16 ${(hue + 60) % 360}))`,
      }}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

function formatPriceLabel(entry: CardData, freeLabel: string): string | null {
  if (entry.isFree) return freeLabel
  if (!entry.price) return null
  if (entry.price.final === 0) return freeLabel
  if (entry.price.finalFormatted) return entry.price.finalFormatted
  const amount = (entry.price.final / 100).toFixed(2)
  return `${entry.price.currency} ${amount}`
}

export async function GameCard({ entry, priority = false }: { entry: CardData; priority?: boolean }) {
  const t = await getTranslations()
  const platforms = entry.platforms.map((p) => t(`platform.${p}`)).join(' · ')
  const priceLabel = formatPriceLabel(entry, t('game.free'))
  const maxPlayers = 'maxOnlinePlayers' in entry ? entry.maxOnlinePlayers : entry.coop?.maxOnlinePlayers ?? null
  const hasCrossplay =
    'hasCrossplay' in entry
      ? entry.hasCrossplay
      : entry.crossplay.some((rule) => rule.status === 'SUPPORTED')

  return (
    <Link
      href={`/game/${entry.slug}`}
      className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-emerald-500/40 hover:bg-white/[0.06]"
    >
      <Cover
        hue={entry.coverHue}
        name={entry.displayName}
        imageUrl={entry.iconUrl ?? entry.coverUrl}
        priority={priority}
      />
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold leading-tight">{entry.displayName}</h3>
          {entry.communityRating != null && (
            <span className="shrink-0 text-sm text-emerald-400">{t('game.of10', { score: entry.communityRating })}</span>
          )}
        </div>
        {entry.shortDescription && (
          <p className="mt-1 line-clamp-2 text-sm text-zinc-400">{entry.shortDescription}</p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="truncate">{platforms}</span>
        <span>·</span>
        <span>
          {t('game.maxPlayers')} {maxPlayers ?? '—'}
        </span>
        {priceLabel && (
          <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-zinc-300">
            {priceLabel}
            {entry.price && entry.price.discountPercent > 0 ? ` -${entry.price.discountPercent}%` : ''}
          </span>
        )}
        {hasCrossplay && (
          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-emerald-400">
            {t('compare.crossplay')}
          </span>
        )}
      </div>
    </Link>
  )
}
