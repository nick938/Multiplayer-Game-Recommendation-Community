import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type {
  CoopProfile,
  CrossplayStatus,
  GameCandidate,
  GenreId,
  PlatformId,
  TagId,
} from '@mgc/domain'
import type { MgcDatabase } from './client'
import * as t from './schema'
import type {
  GameContentDescriptors,
  GameMovie,
  GamePriceInfo,
  GameScreenshot,
  GameSteamTag,
  GameSystemRequirements,
} from './schema'

/**
 * Catalog reads. Listing pages filter in SQL and load one page of relations;
 * recommendation still scores the published set in process, but skips long
 * descriptions so a Steam-scale catalog stays inside Worker memory.
 */

/** Localization fallback: requested → zh-hans (for zh-hant) → en. */
export function localizationChain(locale: string): string[] {
  if (locale === 'en') return ['en']
  if (locale === 'zh-hant') return ['zh-hant', 'zh-hans', 'en']
  return [locale, 'en']
}

export interface GroupSizeStat {
  score: number
  count: number
  /** 'editor' until community votes reach EDITOR_OVERRIDE_THRESHOLD. */
  source: 'editor' | 'community'
}

/** Community votes needed before they outrank editorial scores. */
export const EDITOR_OVERRIDE_THRESHOLD = 3

export interface CatalogEntry {
  id: number
  slug: string
  name: string
  aliases: string[]
  /** Localized name when available (game.name otherwise). */
  displayName: string
  shortDescription: string | null
  description: string | null
  supportedLanguages: string | null
  releaseYear: number | null
  releaseDate: string | null
  comingSoon: boolean | null
  developer: string | null
  developers: string[]
  publisher: string | null
  publishers: string[]
  popularity: number
  coverHue: number
  iconUrl: string | null
  coverUrl: string | null
  backgroundUrl: string | null
  screenshots: GameScreenshot[]
  movies: GameMovie[]
  isFree: boolean | null
  price: GamePriceInfo | null
  requiredAge: number | null
  controllerSupport: string | null
  supportedPlatforms: string[]
  website: string | null
  supportUrl: string | null
  supportEmail: string | null
  metacriticScore: number | null
  metacriticUrl: string | null
  steamRecommendations: number | null
  achievementsCount: number | null
  dlcCount: number | null
  steamCategories: GameSteamTag[]
  steamGenres: GameSteamTag[]
  systemRequirements: GameSystemRequirements | null
  contentDescriptors: GameContentDescriptors | null
  featured: boolean
  steamAppId: number | null
  currentPlayers: number | null
  platforms: PlatformId[]
  genres: GenreId[]
  tags: TagId[]
  coop: CoopProfile | null
  crossplay: Array<{ a: PlatformId; b: PlatformId; status: CrossplayStatus; note: string | null }>
  crossSave: boolean
  communityRating: number | null
  ratingCount: number
  ratingSource: 'editor' | 'community'
  groupSizeRatings: Partial<Record<2 | 3 | 4 | 5, GroupSizeStat>>
}

/** Serverless Postgres resilience: retry transient connect/query failures. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
    }
  }
  throw lastError
}

export interface LoadCatalogOptions {
  gameIds?: number[]
  /** When false, skip long descriptions to keep recommendation payloads small. */
  includeDescriptions?: boolean
}

export async function loadCatalog(
  db: MgcDatabase,
  locale: string,
  options: LoadCatalogOptions = {},
): Promise<CatalogEntry[]> {
  if (options.gameIds && options.gameIds.length === 0) return []

  const chain = localizationChain(locale)
  const platformsA = alias(t.platforms, 'pa')
  const platformsB = alias(t.platforms, 'pb')
  const includeDescriptions = options.includeDescriptions !== false
  const gameFilter = options.gameIds
    ? and(eq(t.games.published, true), inArray(t.games.id, options.gameIds))
    : eq(t.games.published, true)
  const idFilter = options.gameIds

  const [gameRows, locRows, platformRows, genreRows, tagRows, crossplayRows, crossSaveRows, ratingAgg, groupAgg] =
    await Promise.all([
      withRetry(() =>
        db
        .select({
          id: t.games.id,
          slug: t.games.slug,
          name: t.games.name,
          aliases: t.games.aliases,
          releaseYear: t.games.releaseYear,
          releaseDate: t.games.releaseDate,
          comingSoon: t.games.comingSoon,
          developer: t.games.developer,
          developers: t.games.developers,
          publisher: t.games.publisher,
          publishers: t.games.publishers,
          popularity: t.games.popularity,
          coverHue: t.games.coverHue,
          iconUrl: t.games.iconUrl,
          coverUrl: t.games.coverUrl,
          backgroundUrl: includeDescriptions ? t.games.backgroundUrl : sql<string | null>`null`,
          screenshots: includeDescriptions
            ? t.games.screenshots
            : sql<GameScreenshot[]>`'[]'::jsonb`,
          movies: includeDescriptions
            ? t.games.movies
            : sql<GameMovie[]>`'[]'::jsonb`,
          isFree: t.games.isFree,
          price: t.games.price,
          requiredAge: t.games.requiredAge,
          controllerSupport: t.games.controllerSupport,
          supportedPlatforms: t.games.supportedPlatforms,
          website: includeDescriptions ? t.games.website : sql<string | null>`null`,
          supportUrl: includeDescriptions ? t.games.supportUrl : sql<string | null>`null`,
          supportEmail: includeDescriptions ? t.games.supportEmail : sql<string | null>`null`,
          metacriticScore: t.games.metacriticScore,
          metacriticUrl: includeDescriptions ? t.games.metacriticUrl : sql<string | null>`null`,
          steamRecommendations: t.games.steamRecommendations,
          achievementsCount: t.games.achievementsCount,
          dlcCount: t.games.dlcCount,
          steamCategories: includeDescriptions
            ? t.games.steamCategories
            : sql<GameSteamTag[]>`'[]'::jsonb`,
          steamGenres: includeDescriptions
            ? t.games.steamGenres
            : sql<GameSteamTag[]>`'[]'::jsonb`,
          systemRequirements: includeDescriptions
            ? t.games.systemRequirements
            : sql<GameSystemRequirements | null>`null`,
          contentDescriptors: includeDescriptions
            ? t.games.contentDescriptors
            : sql<GameContentDescriptors | null>`null`,
          featured: t.games.featured,
          editorRating: t.games.editorRating,
          steamAppId: t.games.steamAppId,
          currentPlayers: t.games.currentPlayers,
          coop: t.gameCoopProfiles,
        })
        .from(t.games)
        .leftJoin(t.gameCoopProfiles, eq(t.gameCoopProfiles.gameId, t.games.id))
        .where(gameFilter)
        .orderBy(asc(t.games.name))
      ),
      withRetry(() =>
        db
        .select({
          gameId: t.gameLocalizations.gameId,
          locale: t.gameLocalizations.locale,
          name: t.gameLocalizations.name,
          shortDescription: t.gameLocalizations.shortDescription,
          description: includeDescriptions
            ? t.gameLocalizations.description
            : sql<string | null>`null`,
          supportedLanguages: includeDescriptions
            ? t.gameLocalizations.supportedLanguages
            : sql<string | null>`null`,
        })
        .from(t.gameLocalizations)
        .where(
          idFilter
            ? and(inArray(t.gameLocalizations.locale, chain), inArray(t.gameLocalizations.gameId, idFilter))
            : inArray(t.gameLocalizations.locale, chain),
        )
      ),
      withRetry(() =>
        db
        .select({ gameId: t.gamePlatforms.gameId, slug: t.platforms.slug })
        .from(t.gamePlatforms)
        .innerJoin(t.platforms, eq(t.platforms.id, t.gamePlatforms.platformId))
        .where(idFilter ? inArray(t.gamePlatforms.gameId, idFilter) : undefined)
      ),
      withRetry(() =>
        db
        .select({ gameId: t.gameGenres.gameId, slug: t.genres.slug })
        .from(t.gameGenres)
        .innerJoin(t.genres, eq(t.genres.id, t.gameGenres.genreId))
        .where(idFilter ? inArray(t.gameGenres.gameId, idFilter) : undefined)
      ),
      withRetry(() =>
        db
        .select({ gameId: t.gameTags.gameId, slug: t.tags.slug })
        .from(t.gameTags)
        .innerJoin(t.tags, eq(t.tags.id, t.gameTags.tagId))
        .where(idFilter ? inArray(t.gameTags.gameId, idFilter) : undefined)
      ),
      withRetry(() =>
        db
        .select({
          gameId: t.crossplayRules.gameId,
          a: platformsA.slug,
          b: platformsB.slug,
          status: t.crossplayRules.status,
          note: t.crossplayRules.note,
        })
        .from(t.crossplayRules)
        .innerJoin(platformsA, eq(platformsA.id, t.crossplayRules.platformAId))
        .innerJoin(platformsB, eq(platformsB.id, t.crossplayRules.platformBId))
        .where(idFilter ? inArray(t.crossplayRules.gameId, idFilter) : undefined)
      ),
      withRetry(() =>
        db
        .select({ gameId: t.crossSaveRules.gameId })
        .from(t.crossSaveRules)
        .where(
          idFilter
            ? and(eq(t.crossSaveRules.supported, true), inArray(t.crossSaveRules.gameId, idFilter))
            : eq(t.crossSaveRules.supported, true),
        )
      ),
      withRetry(() =>
        db
        .select({
          gameId: t.ratings.gameId,
          avg: sql<number>`avg(${t.ratings.overall})::float`,
          count: sql<number>`count(*)::int`,
        })
        .from(t.ratings)
        .where(idFilter ? inArray(t.ratings.gameId, idFilter) : undefined)
        .groupBy(t.ratings.gameId)
      ),
      withRetry(() =>
        db
        .select({
          gameId: t.groupSizeRatings.gameId,
          size: t.groupSizeRatings.groupSize,
          avg: sql<number>`avg(${t.groupSizeRatings.score})::float`,
          count: sql<number>`count(*)::int`,
        })
        .from(t.groupSizeRatings)
        .where(idFilter ? inArray(t.groupSizeRatings.gameId, idFilter) : undefined)
        .groupBy(t.groupSizeRatings.gameId, t.groupSizeRatings.groupSize)
      ),
    ])

  // Best available localization per game along the fallback chain.
  const locByGame = new Map<number, (typeof locRows)[number]>()
  for (const row of locRows) {
    const current = locByGame.get(row.gameId)
    if (!current || chain.indexOf(row.locale) < chain.indexOf(current.locale)) {
      locByGame.set(row.gameId, row)
    }
  }

  const platformsByGame = groupBy(platformRows, (r) => r.gameId, (r) => r.slug as PlatformId)
  const genresByGame = groupBy(genreRows, (r) => r.gameId, (r) => r.slug as GenreId)
  const tagsByGame = groupBy(tagRows, (r) => r.gameId, (r) => r.slug as TagId)
  const rulesByGame = groupBy(
    crossplayRows,
    (r) => r.gameId,
    (r) => ({ a: r.a as PlatformId, b: r.b as PlatformId, status: r.status, note: r.note }),
  )
  const crossSaveByGame = new Set(crossSaveRows.map((r) => r.gameId))
  const ratingByGame = new Map(ratingAgg.map((r) => [r.gameId, r]))
  const groupByGame = new Map<number, Partial<Record<2 | 3 | 4 | 5, GroupSizeStat>>>()
  for (const row of groupAgg) {
    const bucket = (row.size >= 5 ? 5 : row.size) as 2 | 3 | 4 | 5
    const existing = groupByGame.get(row.gameId) ?? {}
    existing[bucket] = { score: Math.round(row.avg * 10) / 10, count: row.count, source: 'community' }
    groupByGame.set(row.gameId, existing)
  }

  const entries: CatalogEntry[] = []
  for (const row of gameRows) {
    const loc = locByGame.get(row.id)
    const coop = row.coop
    const rating = ratingByGame.get(row.id)
    // Merge editorial + community: community wins once it has enough votes,
    // otherwise the editorial score stands (clearly labelled upstream).
    const editorGroup = (coop?.editorGroupRatings ?? {}) as Record<string, number | undefined>
    const mergedGroup: Partial<Record<2 | 3 | 4 | 5, GroupSizeStat>> = { ...groupByGame.get(row.id) }
    for (const size of [2, 3, 4, 5] as const) {
      const community = mergedGroup[size]
      const editorScore = editorGroup[String(size)]
      if ((!community || community.count < EDITOR_OVERRIDE_THRESHOLD) && editorScore != null) {
        mergedGroup[size] = { score: editorScore, count: community?.count ?? 0, source: 'editor' }
      }
    }

    const communityUsable = rating != null && rating.count >= EDITOR_OVERRIDE_THRESHOLD
    const overallRating = communityUsable ? Math.round(rating.avg * 10) / 10 : (row.editorRating ?? null)

    entries.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      aliases: row.aliases ?? [],
      displayName: loc?.name ?? row.name,
      shortDescription: loc?.shortDescription ?? null,
      description: loc?.description ?? null,
      supportedLanguages: loc?.supportedLanguages ?? null,
      releaseYear: row.releaseYear,
      releaseDate: row.releaseDate ?? null,
      comingSoon: row.comingSoon ?? null,
      developer: row.developer,
      developers: row.developers ?? [],
      publisher: row.publisher,
      publishers: row.publishers ?? [],
      popularity: row.popularity,
      coverHue: row.coverHue,
      iconUrl: row.iconUrl ?? null,
      coverUrl: row.coverUrl ?? null,
      backgroundUrl: row.backgroundUrl ?? null,
      screenshots: row.screenshots ?? [],
      movies: row.movies ?? [],
      isFree: row.isFree ?? null,
      price: row.price ?? null,
      requiredAge: row.requiredAge ?? null,
      controllerSupport: row.controllerSupport ?? null,
      supportedPlatforms: row.supportedPlatforms ?? [],
      website: row.website ?? null,
      supportUrl: row.supportUrl ?? null,
      supportEmail: row.supportEmail ?? null,
      metacriticScore: row.metacriticScore ?? null,
      metacriticUrl: row.metacriticUrl ?? null,
      steamRecommendations: row.steamRecommendations ?? null,
      achievementsCount: row.achievementsCount ?? null,
      dlcCount: row.dlcCount ?? null,
      steamCategories: row.steamCategories ?? [],
      steamGenres: row.steamGenres ?? [],
      systemRequirements: row.systemRequirements ?? null,
      contentDescriptors: row.contentDescriptors ?? null,
      featured: row.featured,
      steamAppId: row.steamAppId ?? null,
      currentPlayers: row.currentPlayers ?? null,
      platforms: [...(platformsByGame.get(row.id) ?? [])].sort((a, b) => platformOrder(a) - platformOrder(b)),
      genres: [...(genresByGame.get(row.id) ?? [])],
      tags: [...(tagsByGame.get(row.id) ?? [])],
      coop: coop ? mapCoop(coop) : null,
      crossplay: [...(rulesByGame.get(row.id) ?? [])],
      crossSave: crossSaveByGame.has(row.id),
      communityRating: overallRating,
      ratingCount: rating?.count ?? 0,
      ratingSource: communityUsable ? 'community' : 'editor',
      groupSizeRatings: mergedGroup,
    })
  }

  return entries
}

type CoopRow = typeof t.gameCoopProfiles.$inferSelect
function mapCoop(coop: CoopRow): CoopProfile {
  return {
    onlineCoop: coop.onlineCoop,
    localCoop: coop.localCoop,
    splitScreen: coop.splitScreen,
    lan: coop.lan,
    minOnlinePlayers: coop.minOnlinePlayers,
    maxOnlinePlayers: coop.maxOnlinePlayers,
    minLocalPlayers: coop.minLocalPlayers,
    maxLocalPlayers: coop.maxLocalPlayers,
    coopCampaign: coop.coopCampaign,
    dedicatedServer: coop.dedicatedServer,
    friendPass: coop.friendPass,
    copiesRequired: coop.copiesRequired,
    sessionLength: coop.sessionLength,
    difficulty: coop.difficulty,
    grind: coop.grind,
    communication: coop.communication,
    intensity: coop.intensity,
    sourceUrl: coop.sourceUrl,
    verifiedAt: coop.verifiedAt?.toISOString() ?? null,
    confidence: coop.confidence,
  }
}

export function toGameCandidate(entry: CatalogEntry): GameCandidate | null {
  const coop = entry.coop
  if (!coop) return null
  return {
    id: entry.id,
    slug: entry.slug,
    name: entry.displayName,
    releaseYear: entry.releaseYear,
    popularity: entry.popularity,
    platforms: entry.platforms,
    genres: entry.genres,
    tags: entry.tags,
    coop,
    crossplayRules: entry.crossplay.map((r) => ({ platformA: r.a, platformB: r.b, status: r.status, note: r.note })),
    crossSaveSupported: entry.crossSave,
    communityRating: entry.communityRating,
    groupSizeRatings: Object.fromEntries(
      Object.entries(entry.groupSizeRatings).map(([size, stat]) => [size, stat.score]),
    ) as Partial<Record<2 | 3 | 4 | 5, number>>,
  }
}

export async function getGameIdBySlug(db: MgcDatabase, slug: string): Promise<number | null> {
  const [row] = await db.select({ id: t.games.id }).from(t.games).where(eq(t.games.slug, slug)).limit(1)
  return row?.id ?? null
}

export async function loadGameBySlug(
  db: MgcDatabase,
  locale: string,
  slug: string,
): Promise<CatalogEntry | null> {
  const id = await getGameIdBySlug(db, slug)
  if (id == null) return null
  const [entry] = await loadCatalog(db, locale, { gameIds: [id] })
  return entry ?? null
}

export interface GameCardItem {
  id: number
  slug: string
  name: string
  displayName: string
  shortDescription: string | null
  coverHue: number
  iconUrl: string | null
  coverUrl: string | null
  isFree: boolean | null
  price: GamePriceInfo | null
  maxOnlinePlayers: number | null
  platforms: PlatformId[]
  hasCrossplay: boolean
  communityRating: number | null
}

const PUBLIC_CACHE_TTL_MS = 60_000
const PUBLIC_CACHE_MAX = 120
const publicCache = new Map<string, { expiresAt: number; value: unknown }>()

async function cachedPublic<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = publicCache.get(key)
  if (hit && hit.expiresAt > now) {
    return hit.value as T
  }
  const value = await load()
  if (publicCache.size >= PUBLIC_CACHE_MAX) {
    const oldest = publicCache.keys().next().value
    if (oldest !== undefined) publicCache.delete(oldest)
  }
  publicCache.set(key, { expiresAt: now + PUBLIC_CACHE_TTL_MS, value })
  return value
}

export async function getCatalogStats(db: MgcDatabase): Promise<{ games: number; crossplayFacts: number }> {
  return cachedPublic('stats', async () => {
    const [[gameRow], [ruleRow]] = await Promise.all([
      db.select({ games: sql<number>`count(*)::int` }).from(t.games).where(eq(t.games.published, true)),
      db.select({ facts: sql<number>`count(*)::int` }).from(t.crossplayRules),
    ])
    return { games: gameRow?.games ?? 0, crossplayFacts: ruleRow?.facts ?? 0 }
  })
}

export async function loadFeaturedGames(db: MgcDatabase, locale: string, limit = 8): Promise<CatalogEntry[]> {
  return cachedPublic(`featured:${locale}:${limit}`, async () => {
    const rows = await db
      .select({ id: t.games.id })
      .from(t.games)
      .where(and(eq(t.games.published, true), eq(t.games.featured, true)))
      .orderBy(desc(t.games.popularity), asc(t.games.name))
      .limit(limit)
    return loadCatalog(db, locale, { gameIds: rows.map((row) => row.id), includeDescriptions: false })
  })
}

/**
 * Single-query paginated card listing for `/games`.
 * Collapses the former 11 Neon HTTP round-trips (3 sequential waves) into 1 query
 * with a short in-isolate TTL cache for public catalog traffic.
 */
export async function listGameCards(
  db: MgcDatabase,
  locale: string,
  filters: GameListFilters,
): Promise<{ entries: GameCardItem[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 24, 1), 48)
  const page = Math.max(filters.page ?? 1, 1)
  const q = filters.q?.trim() ?? ''
  const cacheKey = `cards:${locale}:${q}:${filters.platform ?? ''}:${filters.genre ?? ''}:${filters.players ?? ''}:${filters.crossplayOnly ? 1 : 0}:${page}:${pageSize}`

  return cachedPublic(cacheKey, async () => {
    const chain = localizationChain(locale)
    const chainSql = sql.join(chain.map((code) => sql`${code}`), sql`, `)
    const localeRank = sql`array_position(ARRAY[${chainSql}]::text[], gl.locale)`
    const conditions = [sql`g.published = true`]

    if (q) {
      const pattern = `%${q.replace(/[%_]/g, '\\$&')}%`
      conditions.push(sql`(
        g.name ilike ${pattern}
        or g.aliases::text ilike ${pattern}
        or exists (
          select 1 from game_localizations gl
          where gl.game_id = g.id
            and gl.locale in (${chainSql})
            and gl.name ilike ${pattern}
        )
      )`)
    }
    if (filters.platform) {
      conditions.push(sql`exists (
        select 1 from game_platforms gp
        inner join platforms p on p.id = gp.platform_id
        where gp.game_id = g.id and p.slug = ${filters.platform}
      )`)
    }
    if (filters.genre) {
      conditions.push(sql`exists (
        select 1 from game_genres gg
        inner join genres ge on ge.id = gg.genre_id
        where gg.game_id = g.id and ge.slug = ${filters.genre}
      )`)
    }
    if (filters.players != null && Number.isFinite(filters.players)) {
      conditions.push(sql`exists (
        select 1 from game_coop_profiles cp
        where cp.game_id = g.id and cp.max_online_players >= ${filters.players}
      )`)
    }
    if (filters.crossplayOnly) {
      conditions.push(sql`exists (
        select 1 from crossplay_rules cr
        where cr.game_id = g.id and cr.status = 'SUPPORTED'
      )`)
    }

    const whereSql = sql.join(conditions, sql` and `)
    const offset = (page - 1) * pageSize

    const raw = await db.execute(sql`
      with matched as (
        select g.id, count(*) over()::int as total
        from games g
        where ${whereSql}
        order by g.popularity desc, g.name asc
        limit ${pageSize}
        offset ${offset}
      )
      select
        m.total,
        g.id,
        g.slug,
        g.name,
        g.cover_hue,
        g.icon_url,
        g.cover_url,
        g.is_free,
        g.price,
        g.editor_rating,
        (
          select gl.name
          from game_localizations gl
          where gl.game_id = g.id and gl.locale in (${chainSql}) and gl.name is not null
          order by ${localeRank} asc
          limit 1
        ) as display_name,
        (
          select gl.short_description
          from game_localizations gl
          where gl.game_id = g.id and gl.locale in (${chainSql}) and gl.short_description is not null
          order by ${localeRank} asc
          limit 1
        ) as short_description,
        (
          select cp.max_online_players
          from game_coop_profiles cp
          where cp.game_id = g.id
          limit 1
        ) as max_online_players,
        coalesce((
          select array_agg(p.slug order by p.sort_order asc)
          from game_platforms gp
          inner join platforms p on p.id = gp.platform_id
          where gp.game_id = g.id
        ), array[]::text[]) as platforms,
        exists (
          select 1 from crossplay_rules cr
          where cr.game_id = g.id and cr.status = 'SUPPORTED'
        ) as has_crossplay,
        (
          select avg(r.overall)::float
          from ratings r
          where r.game_id = g.id
        ) as rating_avg,
        (
          select count(*)::int
          from ratings r
          where r.game_id = g.id
        ) as rating_count
      from matched m
      inner join games g on g.id = m.id
      order by g.popularity desc, g.name asc
    `)

    const rows = (Array.isArray(raw) ? raw : ((raw as { rows?: unknown[] }).rows ?? [])) as Array<Record<string, unknown>>
    const total = rows.length > 0 ? Number(rows[0]!.total ?? 0) : 0
    const entries: GameCardItem[] = rows.map((row) => {
      const ratingCount = Number(row.rating_count ?? 0)
      const ratingAvg = row.rating_avg != null ? Number(row.rating_avg) : null
      const editorRating = row.editor_rating != null ? Number(row.editor_rating) : null
      const communityRating =
        ratingCount >= EDITOR_OVERRIDE_THRESHOLD && ratingAvg != null
          ? Math.round(ratingAvg * 10) / 10
          : editorRating
      return {
        id: Number(row.id),
        slug: String(row.slug),
        name: String(row.name),
        displayName: (row.display_name as string | null) ?? String(row.name),
        shortDescription: (row.short_description as string | null) ?? null,
        coverHue: Number(row.cover_hue ?? 220),
        iconUrl: (row.icon_url as string | null) ?? null,
        coverUrl: (row.cover_url as string | null) ?? null,
        isFree: (row.is_free as boolean | null) ?? null,
        price: (row.price as GamePriceInfo | null) ?? null,
        maxOnlinePlayers: row.max_online_players != null ? Number(row.max_online_players) : null,
        platforms: (Array.isArray(row.platforms) ? row.platforms : []) as PlatformId[],
        hasCrossplay: Boolean(row.has_crossplay),
        communityRating,
      }
    })

    // If page > 1 returns 0 rows (e.g. out-of-range page), return exact total via a quick count fallback
    if (entries.length === 0 && page > 1) {
      const [countRow] = await db.execute(sql`select count(*)::int as total from games g where ${whereSql}`).then((res) =>
        Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? []),
      ) as Array<{ total?: number }>
      return { entries: [], total: Number(countRow?.total ?? 0), page, pageSize }
    }

    return { entries, total, page, pageSize }
  })
}

export interface SitemapEntry {
  slug: string
  updatedAt: Date
}

export async function loadSitemapEntries(db: MgcDatabase): Promise<SitemapEntry[]> {
  return cachedPublic('sitemap-entries', async () => {
    const rows = await withRetry(() =>
      db
        .select({
          slug: t.games.slug,
          updatedAt: t.games.updatedAt,
        })
        .from(t.games)
        .where(eq(t.games.published, true))
        .orderBy(desc(t.games.popularity), asc(t.games.name)),
    )
    return rows
  })
}

export interface GameIndexEntry {
  slug: string
  displayName: string
}

export async function loadGameIndex(db: MgcDatabase, locale: string): Promise<GameIndexEntry[]> {
  const chain = localizationChain(locale)
  const rows = await db
    .select({
      slug: t.games.slug,
      name: t.games.name,
      locName: t.gameLocalizations.name,
      locale: t.gameLocalizations.locale,
    })
    .from(t.games)
    .leftJoin(
      t.gameLocalizations,
      and(eq(t.gameLocalizations.gameId, t.games.id), inArray(t.gameLocalizations.locale, chain)),
    )
    .where(eq(t.games.published, true))
    .orderBy(asc(t.games.name))

  const best = new Map<string, GameIndexEntry & { locale: string | null }>()
  for (const row of rows) {
    const current = best.get(row.slug)
    if (!current || (row.locale && chain.indexOf(row.locale) < chain.indexOf(current.locale ?? ''))) {
      best.set(row.slug, {
        slug: row.slug,
        displayName: row.locName ?? row.name,
        locale: row.locale,
      })
    }
  }
  return [...best.values()]
    .map(({ slug, displayName }) => ({ slug, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
}

export interface GameListFilters {
  q?: string
  platform?: PlatformId
  genre?: GenreId
  players?: number
  crossplayOnly?: boolean
  page?: number
  pageSize?: number
}

export async function listGames(
  db: MgcDatabase,
  locale: string,
  filters: GameListFilters,
): Promise<{ entries: CatalogEntry[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 24, 1), 48)
  const page = Math.max(filters.page ?? 1, 1)
  const chain = localizationChain(locale)
  const conditions = [eq(t.games.published, true)]

  const q = filters.q?.trim()
  if (q) {
    const pattern = `%${q.replace(/[%_]/g, '\\$&')}%`
    conditions.push(
      or(
        ilike(t.games.name, pattern),
        sql`${t.games.aliases}::text ilike ${pattern}`,
        sql`exists (
          select 1 from ${t.gameLocalizations}
          where ${t.gameLocalizations.gameId} = ${t.games.id}
            and ${t.gameLocalizations.locale} in (${sql.join(chain.map((localeCode) => sql`${localeCode}`), sql`, `)})
            and ${t.gameLocalizations.name} ilike ${pattern}
        )`,
      )!,
    )
  }
  if (filters.platform) {
    conditions.push(sql`exists (
      select 1 from ${t.gamePlatforms}
      inner join ${t.platforms} on ${t.platforms.id} = ${t.gamePlatforms.platformId}
      where ${t.gamePlatforms.gameId} = ${t.games.id} and ${t.platforms.slug} = ${filters.platform}
    )`)
  }
  if (filters.genre) {
    conditions.push(sql`exists (
      select 1 from ${t.gameGenres}
      inner join ${t.genres} on ${t.genres.id} = ${t.gameGenres.genreId}
      where ${t.gameGenres.gameId} = ${t.games.id} and ${t.genres.slug} = ${filters.genre}
    )`)
  }
  if (filters.players != null && Number.isFinite(filters.players)) {
    conditions.push(sql`exists (
      select 1 from ${t.gameCoopProfiles}
      where ${t.gameCoopProfiles.gameId} = ${t.games.id}
        and ${t.gameCoopProfiles.maxOnlinePlayers} >= ${filters.players}
    )`)
  }
  if (filters.crossplayOnly) {
    conditions.push(sql`exists (
      select 1 from ${t.crossplayRules}
      where ${t.crossplayRules.gameId} = ${t.games.id}
        and ${t.crossplayRules.status} = 'SUPPORTED'
    )`)
  }

  const where = and(...conditions)
  const [countRow] = await db.select({ total: sql<number>`count(*)::int` }).from(t.games).where(where)
  const total = countRow?.total ?? 0
  const idRows = await db
    .select({ id: t.games.id })
    .from(t.games)
    .where(where)
    .orderBy(desc(t.games.popularity), asc(t.games.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const entries = await loadCatalog(db, locale, {
    gameIds: idRows.map((row) => row.id),
    includeDescriptions: false,
  })
  const order = new Map(idRows.map((row, index) => [row.id, index]))
  entries.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  return { entries, total, page, pageSize }
}

export interface ReviewRow {
  id: number
  author: string
  body: string
  groupSize: number | null
  createdAt: Date
}

export async function getReviews(db: MgcDatabase, gameId: number): Promise<ReviewRow[]> {
  const rows = await db
    .select({
      id: t.reviews.id,
      body: t.reviews.body,
      groupSize: t.reviews.groupSize,
      createdAt: t.reviews.createdAt,
      author: t.userProfiles.displayName,
      fallbackName: t.user.name,
    })
    .from(t.reviews)
    .innerJoin(t.user, eq(t.user.id, t.reviews.userId))
    .leftJoin(t.userProfiles, eq(t.userProfiles.userId, t.reviews.userId))
    .where(eq(t.reviews.gameId, gameId))
    .orderBy(desc(t.reviews.createdAt))
    .limit(50)
  return rows.map((r) => ({
    id: r.id,
    author: r.author ?? r.fallbackName,
    body: r.body,
    groupSize: r.groupSize,
    createdAt: r.createdAt,
  }))
}

export async function getUserGameStatuses(db: MgcDatabase, userId: string) {
  return db
    .select({ gameId: t.userGameStatus.gameId, status: t.userGameStatus.status })
    .from(t.userGameStatus)
    .where(eq(t.userGameStatus.userId, userId))
}

/** Games in the signed-in user's library, joined with catalog data. */
export async function getUserLibrary(db: MgcDatabase, userId: string, locale: string) {
  const statuses = await getUserGameStatuses(db, userId)
  const catalog = await loadCatalog(db, locale, {
    gameIds: statuses.map((row) => row.gameId),
    includeDescriptions: false,
  })
  const statusByGame = new Map(statuses.map((s) => [s.gameId, s.status]))
  return catalog
    .filter((entry) => statusByGame.has(entry.id))
    .map((entry) => ({ entry, status: statusByGame.get(entry.id)! }))
}

const PLATFORM_ORDER: PlatformId[] = ['pc', 'ps5', 'ps4', 'xbox-series', 'xbox-one', 'switch']
function platformOrder(p: PlatformId): number {
  const index = PLATFORM_ORDER.indexOf(p)
  return index === -1 ? 99 : index
}

function groupBy<T, K>(rows: T[], key: (row: T) => number, map: (row: T) => K): Map<number, Set<K>> {
  const out = new Map<number, Set<K>>()
  for (const row of rows) {
    const k = key(row)
    const set = out.get(k) ?? new Set<K>()
    set.add(map(row))
    out.set(k, set)
  }
  return out
}

// Re-export for convenience so callers don't import drizzle internals.
export { and, eq }
