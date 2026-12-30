import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { and, eq, sql } from 'drizzle-orm'
import { GENRE_IDS, PLATFORM_FAMILIES, PLATFORM_IDS, TAG_IDS } from '@mgc/domain'
import type { MgcDatabase } from '../client'
import * as t from '../schema'
import { fetchJson, fetchText, mapPool, sleep } from './http'
import {
  coopFromDetails,
  detailsFromBrowse,
  editorRatingFromDetails,
  extractSteamDetailFields,
  extractSupportedLanguages,
  hueFromAppId,
  isMultiplayer,
  mapGenres,
  mapTags,
  mergeAliases,
  parseReleaseYear,
  popularityFromPlayers,
  slugify,
  stripHtml,
  type SteamAppDetails,
  type SteamBrowseItem,
} from './map'

const MIN_PLAYERS = 2
const CACHE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.steam-cache')
/** Bump when category1 / type filters change so stale caches are refreshed once. */
const MULTIPLAYER_IDS_CACHE_VERSION = 2
/** Bump when detailsFromBrowse acceptance rules change so cached { missing: true } entries are re-checked. */
const DETAILS_MISSING_VERSION = 2

interface MultiplayerIdsCache {
  version: number
  ids: number[]
}

interface ChartGame {
  appId: number
  name: string
  currentPlayers: number
}

interface StoreSearchResponse {
  success: number
  results_html: string
  total_count: number
}

interface CurrentPlayersResponse {
  response?: { player_count?: number; result?: number }
}

function cachePath(name: string): string {
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  return path.join(CACHE_DIR, name)
}

function readCache<T>(name: string): T | null {
  const file = cachePath(name)
  if (!fs.existsSync(file)) return null
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

function writeCache(name: string, value: unknown): void {
  fs.writeFileSync(cachePath(name), JSON.stringify(value))
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

interface SteamChartsRank {
  rank?: number
  appid?: number
  concurrent_in_game?: number
  peak_in_game?: number
}

interface SteamChartsResponse {
  response?: { ranks?: SteamChartsRank[] }
}

const SUPPLEMENTAL_SEARCH_FEEDS = [
  { label: 'games-popularnew', query: 'category1=998&category3=1&filter=popularnew', pages: 2 },
  { label: 'games-topsellers', query: 'category1=998&category3=1&filter=globaltopsellers', pages: 2 },
  { label: 'demos-popularnew', query: 'category1=10&category3=1&filter=popularnew', pages: 2 },
  { label: 'demos-released', query: 'category1=10&category3=1&sort_by=Released_DESC', pages: 2 },
] as const

function extractSearchApps(html: string): Array<{ appId: number; name: string }> {
  const out: Array<{ appId: number; name: string }> = []
  const rowPattern = /<a[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/g
  for (const match of html.matchAll(rowPattern)) {
    const appId = Number(match[1])
    if (!Number.isInteger(appId) || appId <= 0) continue
    const titleMatch = match[2]!.match(/<span class="title">([\s\S]*?)<\/span>/)
    const name = titleMatch ? decodeHtml(titleMatch[1]!.replace(/<[^>]+>/g, '').trim()) : `App ${appId}`
    out.push({ appId, name })
  }
  return out
}

async function mergeOfficialSteamSources(byAppId: Map<number, ChartGame>): Promise<void> {
  // 1) Official Steam Charts API (catches brand-new high-AppID viral games & demos missed by steamcharts.com)
  const pendingPlayerCheck = new Map<number, string>()
  try {
    const ccu = await fetchJson<SteamChartsResponse>(
      'https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/',
      3,
    )
    let added = 0
    for (const rank of ccu.response?.ranks ?? []) {
      const appId = rank.appid
      const players = rank.concurrent_in_game ?? 0
      if (!appId || players <= MIN_PLAYERS) continue
      const existing = byAppId.get(appId)
      if (!existing) {
        byAppId.set(appId, { appId, name: `App ${appId}`, currentPlayers: players })
        added++
      } else if (players > existing.currentPlayers) {
        existing.currentPlayers = players
      }
    }
    console.log(`steam official concurrent chart: ${ccu.response?.ranks?.length ?? 0} ranks, added=${added}`)
  } catch (error) {
    console.warn('steam official concurrent chart failed:', error instanceof Error ? error.message : error)
  }

  try {
    const mostPlayed = await fetchJson<SteamChartsResponse>(
      'https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/',
      3,
    )
    for (const rank of mostPlayed.response?.ranks ?? []) {
      const appId = rank.appid
      if (!appId || byAppId.has(appId)) continue
      pendingPlayerCheck.set(appId, `App ${appId}`)
    }
    console.log(`steam official most-played chart: ${mostPlayed.response?.ranks?.length ?? 0} ranks, pending=${pendingPlayerCheck.size}`)
  } catch (error) {
    console.warn('steam official most-played chart failed:', error instanceof Error ? error.message : error)
  }

  // 2) Steam Store official popular/new/top-seller search feeds for multiplayer Games (998) and Demos (10)
  for (const feed of SUPPLEMENTAL_SEARCH_FEEDS) {
    try {
      let queued = 0
      for (let page = 0; page < feed.pages; page++) {
        const start = page * 100
        const data = await fetchJson<StoreSearchResponse>(
          `https://store.steampowered.com/search/results/?query&start=${start}&count=100&${feed.query}&infinite=1&json=1`,
          3,
        )
        const apps = extractSearchApps(data.results_html ?? '')
        if (apps.length === 0) break
        for (const app of apps) {
          if (byAppId.has(app.appId) || pendingPlayerCheck.has(app.appId)) continue
          pendingPlayerCheck.set(app.appId, app.name)
          queued++
        }
        if (start + 100 >= data.total_count) break
        await sleep(200)
      }
      console.log(`steam store feed ${feed.label}: queued=${queued}`)
    } catch (error) {
      console.warn(`steam store feed ${feed.label} failed:`, error instanceof Error ? error.message : error)
    }
  }

  if (pendingPlayerCheck.size === 0) return

  let addedFromSearch = 0
  await mapPool([...pendingPlayerCheck.entries()], 5, async ([appId, name]) => {
    try {
      const players = await confirmCurrentPlayers(appId, 3)
      if (players > MIN_PLAYERS) {
        byAppId.set(appId, { appId, name, currentPlayers: players })
        addedFromSearch++
      }
    } catch {
      // Ignore transient per-app failures for supplemental candidates
    }
    await sleep(60)
  })
  console.log(`steam supplemental candidates checked=${pendingPlayerCheck.size}, kept=${addedFromSearch}`)
}

async function loadActiveChartGames(): Promise<ChartGame[]> {
  const cached = readCache<ChartGame[]>('charts-active.json')
  if (cached) return cached

  const byAppId = new Map<number, ChartGame>()
  for (let page = 1; page < 500; page++) {
    const url = page === 1 ? 'https://steamcharts.com/top' : `https://steamcharts.com/top/p.${page}`
    const html = await fetchText(url)
    const rows = [...html.matchAll(/<a href="\/app\/(\d+)">\s*([\s\S]*?)\s*<\/a>[\s\S]*?<td class="num">([0-9,]+)<\/td>/g)]
    if (rows.length === 0) break
    let pageMin = Number.POSITIVE_INFINITY
    for (const row of rows) {
      const currentPlayers = Number(row[3]!.replace(/,/g, ''))
      pageMin = Math.min(pageMin, currentPlayers)
      if (currentPlayers > MIN_PLAYERS) {
        const appId = Number(row[1])
        byAppId.set(appId, {
          appId,
          name: decodeHtml(row[2]!.replace(/<[^>]+>/g, '').trim()),
          currentPlayers,
        })
      }
    }
    console.log(`charts page ${page}: kept ${byAppId.size}, pageMin=${pageMin}`)
    if (pageMin <= MIN_PLAYERS) break
    await sleep(250)
  }

  // Supplement steamcharts.com with official Steam Charts & Store feeds so new high-AppID games/demos are never missed.
  await mergeOfficialSteamSources(byAppId)

  const games = [...byAppId.values()].sort((a, b) => b.currentPlayers - a.currentPlayers)
  writeCache('charts-active.json', games)
  return games
}

async function loadMultiplayerAppIds(): Promise<Set<number>> {
  const cached = readCache<MultiplayerIdsCache | number[]>('multiplayer-ids.json')
  if (cached && !Array.isArray(cached) && cached.version === MULTIPLAYER_IDS_CACHE_VERSION && Array.isArray(cached.ids)) {
    return new Set(cached.ids)
  }

  const ids = new Set<number>()
  const collect = (html: string) => {
    for (const match of html.matchAll(/data-ds-appid="(\d+)"/g)) ids.add(Number(match[1]))
  }

  // 998 = Games, 10 = Demos; category3=1 = Multi-player
  for (const category1 of [998, 10]) {
    const first = await fetchJson<StoreSearchResponse>(
      `https://store.steampowered.com/search/results/?query&start=0&count=100&category1=${category1}&category3=1&infinite=1&json=1`,
    )
    collect(first.results_html)
    const total = first.total_count
    const starts: number[] = []
    for (let start = 100; start < total; start += 100) starts.push(start)
    console.log(`steam multiplayer catalog (category1=${category1}): ${total} apps, ${starts.length + 1} pages`)

    await mapPool(starts, 3, async (start) => {
      const page = await fetchJson<StoreSearchResponse>(
        `https://store.steampowered.com/search/results/?query&start=${start}&count=100&category1=${category1}&category3=1&infinite=1&json=1`,
      )
      collect(page.results_html)
      if (start % 1000 === 0) console.log(`store search category1=${category1} start=${start}, ids=${ids.size}`)
      await sleep(200)
    })
  }

  const list = [...ids]
  writeCache('multiplayer-ids.json', { version: MULTIPLAYER_IDS_CACHE_VERSION, ids: list } satisfies MultiplayerIdsCache)
  return ids
}

async function confirmCurrentPlayers(appId: number, attempts = 8): Promise<number> {
  const data = await fetchJson<CurrentPlayersResponse>(
    `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appId}`,
    attempts,
  )
  return data.response?.player_count ?? 0
}

interface TagListResponse {
  response?: { tags?: Array<{ tagid: number; name: string }> }
}

interface BrowseResponse {
  response?: { store_items?: SteamBrowseItem[] }
}

async function loadTagNames(): Promise<Map<number, string>> {
  const cached = readCache<Array<{ tagid: number; name: string }>>('tag-list.json')
  if (cached) return new Map(cached.map((tag) => [tag.tagid, tag.name]))
  const payload = await fetchJson<TagListResponse>(
    'https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english',
  )
  const tags = payload.response?.tags ?? []
  writeCache('tag-list.json', tags)
  return new Map(tags.map((tag) => [tag.tagid, tag.name]))
}

async function loadBrowseDetails(
  appIds: number[],
  locale: 'english' | 'schinese',
  tagNames: Map<number, string>,
): Promise<Map<number, SteamAppDetails | null>> {
  const result = new Map<number, SteamAppDetails | null>()
  const missing: number[] = []
  for (const appId of appIds) {
    const cached = readCache<SteamAppDetails | { missing: true; v?: number }>(`details-${appId}-${locale}.json`)
    const isRich =
      cached != null &&
      ('missing' in cached
        ? cached.v === DETAILS_MISSING_VERSION
        : 'platforms' in cached ||
          'is_free' in cached ||
          'header_image' in cached ||
          'screenshots' in cached)
    if (isRich) result.set(appId, 'missing' in cached ? null : cached)
    else missing.push(appId)
  }
  if (missing.length === 0) return result

  const currency = locale === 'schinese' ? 'CNY' : 'USD'
  const input = {
    ids: missing.map((appid) => ({ appid })),
    context: {
      language: locale,
      country_code: locale === 'schinese' ? 'CN' : 'US',
      steam_realm: 1,
    },
    data_request: {
      include_release: true,
      include_platforms: true,
      include_basic_info: true,
      include_tag_count: 15,
      include_reviews: true,
      include_full_description: true,
      include_assets: true,
      include_screenshots: true,
      include_trailers: true,
      include_supported_languages: true,
      include_links: true,
    },
  }
  const payload = await fetchJson<BrowseResponse>(
    `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
  )
  const byId = new Map((payload.response?.store_items ?? []).map((item) => [item.appid, item]))
  for (const appId of missing) {
    const details = detailsFromBrowse(byId.get(appId), tagNames, currency)
    writeCache(`details-${appId}-${locale}.json`, details ?? { missing: true, v: DETAILS_MISSING_VERSION })
    result.set(appId, details)
  }
  return result
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '')
}

async function ensureDictionaries(db: MgcDatabase): Promise<{
  platformId: Map<string, number>
  genreId: Map<string, number>
  tagId: Map<string, number>
}> {
  for (const [index, slug] of PLATFORM_IDS.entries()) {
    await db
      .insert(t.platforms)
      .values({ slug, family: PLATFORM_FAMILIES[slug], sortOrder: index })
      .onConflictDoUpdate({ target: t.platforms.slug, set: { family: PLATFORM_FAMILIES[slug], sortOrder: index } })
  }
  for (const slug of GENRE_IDS) {
    await db.insert(t.genres).values({ slug }).onConflictDoNothing({ target: t.genres.slug })
  }
  for (const slug of TAG_IDS) {
    await db.insert(t.tags).values({ slug }).onConflictDoNothing({ target: t.tags.slug })
  }
  const platformRows = await db.select({ id: t.platforms.id, slug: t.platforms.slug }).from(t.platforms)
  const genreRows = await db.select({ id: t.genres.id, slug: t.genres.slug }).from(t.genres)
  const tagRows = await db.select({ id: t.tags.id, slug: t.tags.slug }).from(t.tags)
  return {
    platformId: new Map(platformRows.map((r) => [r.slug, r.id])),
    genreId: new Map(genreRows.map((r) => [r.slug, r.id])),
    tagId: new Map(tagRows.map((r) => [r.slug, r.id])),
  }
}

interface DictionaryIds {
  platformId: Map<string, number>
  genreId: Map<string, number>
  tagId: Map<string, number>
}

interface RelationRow {
  gameId: number
  en: SteamAppDetails
  zh: SteamAppDetails | null
  name: string
  currentPlayers: number
  now: Date
}

async function writeRelations(db: MgcDatabase, dict: DictionaryIds, rows: RelationRow[]): Promise<void> {
  if (rows.length === 0) return
  const localizations: Array<typeof t.gameLocalizations.$inferInsert> = []
  const platforms: Array<typeof t.gamePlatforms.$inferInsert> = []
  const genres: Array<typeof t.gameGenres.$inferInsert> = []
  const tags: Array<typeof t.gameTags.$inferInsert> = []
  const coops: Array<typeof t.gameCoopProfiles.$inferInsert> = []
  const sources: Array<typeof t.gameSources.$inferInsert> = []
  const pcId = dict.platformId.get('pc')

  for (const row of rows) {
    const enShort = stripHtml(row.en.short_description).slice(0, 800)
    const enLong = stripHtml(row.en.about_the_game || row.en.detailed_description).slice(0, 8000) || enShort
    const enLangs = extractSupportedLanguages(row.en)
    const zhName = row.zh?.name || row.name
    const zhShort = stripHtml(row.zh?.short_description).slice(0, 800) || enShort
    const zhLong = stripHtml(row.zh?.about_the_game || row.zh?.detailed_description).slice(0, 8000) || enLong
    const zhLangs = (row.zh ? extractSupportedLanguages(row.zh) : null) ?? enLangs
    localizations.push(
      {
        gameId: row.gameId,
        locale: 'en',
        name: row.name,
        shortDescription: enShort,
        description: enLong,
        supportedLanguages: enLangs,
        seoTitle: `${row.name} — co-op / multiplayer`,
      },
      {
        gameId: row.gameId,
        locale: 'zh-hans',
        name: zhName,
        shortDescription: zhShort,
        description: zhLong,
        supportedLanguages: zhLangs,
        seoTitle: `${zhName} — co-op / multiplayer`,
      },
    )
    if (pcId) platforms.push({ gameId: row.gameId, platformId: pcId })
    for (const genre of mapGenres(row.en)) {
      const genreId = dict.genreId.get(genre)
      if (genreId) genres.push({ gameId: row.gameId, genreId })
    }
    for (const tag of mapTags(row.en)) {
      const tagId = dict.tagId.get(tag)
      if (tagId) tags.push({ gameId: row.gameId, tagId })
    }
    const coop = coopFromDetails(row.en)
    coops.push({
      gameId: row.gameId,
      onlineCoop: coop.onlineCoop,
      localCoop: coop.localCoop,
      splitScreen: coop.splitScreen,
      lan: coop.lan,
      minOnlinePlayers: coop.minOnlinePlayers,
      maxOnlinePlayers: coop.maxOnlinePlayers,
      minLocalPlayers: coop.minLocalPlayers,
      maxLocalPlayers: coop.maxLocalPlayers,
      coopCampaign: coop.onlineCoop,
      dedicatedServer: null,
      friendPass: false,
      copiesRequired: 'each_own_copy',
      sessionLength: coop.sessionLength,
      intensity: coop.intensity,
      sourceUrl: `https://store.steampowered.com/app/${row.en.steam_appid}`,
      verifiedAt: row.now,
      verifiedBy: 'steam-sync',
      confidence: 'official',
    })
    sources.push({
      gameId: row.gameId,
      sourceType: 'store_page',
      sourceUrl: `https://store.steampowered.com/app/${row.en.steam_appid}`,
      notes: `Steam sync; current players ${row.currentPlayers}`,
    })
  }

  await Promise.all([
    db.insert(t.gameLocalizations).values(localizations).onConflictDoNothing(),
    platforms.length ? db.insert(t.gamePlatforms).values(platforms).onConflictDoNothing() : Promise.resolve(),
    genres.length ? db.insert(t.gameGenres).values(genres).onConflictDoNothing() : Promise.resolve(),
    tags.length ? db.insert(t.gameTags).values(tags).onConflictDoNothing() : Promise.resolve(),
    db.insert(t.gameCoopProfiles).values(coops).onConflictDoNothing(),
    db.insert(t.gameSources).values(sources),
  ])
}

export async function syncSteamCatalog(db: MgcDatabase): Promise<{
  candidates: number
  imported: number
  updatedExisting: number
  skipped: number
}> {
  const dict = await ensureDictionaries(db)
  const chartGames = await loadActiveChartGames()
  const rawMpCache = readCache<MultiplayerIdsCache | number[]>('multiplayer-ids.json')
  const cachedMpIds =
    rawMpCache &&
    !Array.isArray(rawMpCache) &&
    rawMpCache.version === MULTIPLAYER_IDS_CACHE_VERSION &&
    Array.isArray(rawMpCache.ids)
      ? rawMpCache.ids
      : null
  const candidates = cachedMpIds
    ? chartGames.filter((game) => new Set(cachedMpIds).has(game.appId))
    : chartGames
  console.log(
    `active chart games=${chartGames.length}, candidates=${candidates.length}${cachedMpIds ? ' (cached mp filter)' : ' (filtering via IStoreBrowseService)'}`,
  )

  const existing = await db
    .select({
      id: t.games.id,
      slug: t.games.slug,
      name: t.games.name,
      aliases: t.games.aliases,
      steamAppId: t.games.steamAppId,
      coverUrl: t.games.coverUrl,
      currentPlayers: t.games.currentPlayers,
      featured: t.games.featured,
    })
    .from(t.games)
  const bySteamId = new Map(existing.filter((g) => g.steamAppId != null).map((g) => [g.steamAppId!, g]))
  const byName = new Map(existing.map((g) => [normalizeName(g.name), g]))
  const usedSlugs = new Set(existing.map((g) => g.slug))
  const localizedRows = await db
    .select({ gameId: t.gameLocalizations.gameId })
    .from(t.gameLocalizations)
    .where(eq(t.gameLocalizations.locale, 'en'))
  const hasLocalization = new Set(localizedRows.map((row) => row.gameId))

  const forceDetailRefresh = process.env.STEAM_REFRESH_DETAILS === '1'
  let imported = 0
  let updatedExisting = 0
  let skipped = 0
  let failedBatches = 0
  let processed = 0
  const tagNames = await loadTagNames()
  const batchSize = 40

  for (let offset = 0; offset < candidates.length; offset += batchSize) {
    const batch = candidates.slice(offset, offset + batchSize)
    const appIds = batch.map((game) => game.appId)
    let enById: Map<number, SteamAppDetails | null>
    let zhById: Map<number, SteamAppDetails | null>
    try {
      enById = await loadBrowseDetails(appIds, 'english', tagNames)
      const mpAppIds = appIds.filter((id) => {
        const en = enById.get(id)
        return Boolean(en && isMultiplayer(en))
      })
      zhById = mpAppIds.length > 0 ? await loadBrowseDetails(mpAppIds, 'schinese', tagNames) : new Map()
    } catch (error) {
      failedBatches++
      processed += batch.length
      console.warn(
        `batch ${offset}-${offset + batch.length} skipped after retries:`,
        error instanceof Error ? error.message : error,
      )
      await sleep(2000)
      continue
    }

    const now = new Date()
    const updates: Array<{
      id: number
      appId: number
      players: number
      aliases: string[]
      en: SteamAppDetails
      zh: SteamAppDetails | null
    }> = []
    const playerUpdates: Array<{ id: number; players: number }> = []
    const creates: Array<{
      slug: string
      name: string
      aliases: string[]
      en: SteamAppDetails
      zh: SteamAppDetails | null
      chart: ChartGame
      currentPlayers: number
    }> = []
    const backfills: Array<{
      gameId: number
      name: string
      en: SteamAppDetails
      zh: SteamAppDetails | null
      currentPlayers: number
    }> = []

    for (const chart of batch) {
      const currentPlayers = chart.currentPlayers > MIN_PLAYERS
        ? chart.currentPlayers
        : await confirmCurrentPlayers(chart.appId)
      if (currentPlayers <= MIN_PLAYERS) {
        skipped++
        processed++
        continue
      }

      const en = enById.get(chart.appId) ?? null
      const zh = zhById.get(chart.appId) ?? null
      if (!en || !isMultiplayer(en)) {
        skipped++
        processed++
        continue
      }

      const matched = bySteamId.get(chart.appId) ?? byName.get(normalizeName(en.name ?? chart.name))
      if (matched) {
        const needsBackfill = !hasLocalization.has(matched.id)
        const needsDetailUpdate = forceDetailRefresh || !matched.coverUrl || matched.steamAppId == null
        const needsPlayerUpdate = matched.currentPlayers !== currentPlayers
        if (needsDetailUpdate) {
          const aliases = mergeAliases(matched.aliases, [en.name, zh?.name, chart.name])
          updates.push({ id: matched.id, appId: chart.appId, players: currentPlayers, aliases, en, zh })
          matched.aliases = aliases
          matched.steamAppId = chart.appId
          matched.currentPlayers = currentPlayers
        } else if (needsPlayerUpdate) {
          playerUpdates.push({ id: matched.id, players: currentPlayers })
          matched.currentPlayers = currentPlayers
        }
        if (needsBackfill) {
          backfills.push({
            gameId: matched.id,
            name: en.name ?? chart.name,
            en,
            zh,
            currentPlayers,
          })
        }
        updatedExisting++
      } else {
        const name = en.name ?? chart.name
        const aliases = mergeAliases([], [name, zh?.name, chart.name])
        let slug = slugify(name, chart.appId)
        if (usedSlugs.has(slug)) slug = `steam-${chart.appId}`
        usedSlugs.add(slug)
        creates.push({ slug, name, aliases, en, zh, chart, currentPlayers })
      }
      processed++
    }

    if (playerUpdates.length > 0) {
      await db.execute(sql`
        update ${t.games} as g
        set current_players = v.current_players,
            steam_synced_at = ${now.toISOString()}::timestamptz,
            updated_at = ${now.toISOString()}::timestamptz
        from (values ${sql.join(
          playerUpdates.map((row) => sql`(${row.id}::int, ${row.players}::int)`),
          sql`, `,
        )}) as v(id, current_players)
        where g.id = v.id
      `)
    }

    if (updates.length > 0) {
      await mapPool(updates, 4, async (row) => {
        const details = extractSteamDetailFields(row.en, row.zh)
        await db
          .update(t.games)
          .set({
            steamAppId: row.appId,
            currentPlayers: row.players,
            aliases: row.aliases,
            ...details,
            steamSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(t.games.id, row.id))
        const enLangs = extractSupportedLanguages(row.en)
        const zhLangs = (row.zh ? extractSupportedLanguages(row.zh) : null) ?? enLangs
        if (enLangs) {
          await db
            .update(t.gameLocalizations)
            .set({ supportedLanguages: enLangs })
            .where(and(eq(t.gameLocalizations.gameId, row.id), eq(t.gameLocalizations.locale, 'en')))
        }
        if (zhLangs) {
          await db
            .update(t.gameLocalizations)
            .set({ supportedLanguages: zhLangs })
            .where(and(eq(t.gameLocalizations.gameId, row.id), eq(t.gameLocalizations.locale, 'zh-hans')))
        }
      })
    }

    const relationRows: RelationRow[] = backfills.map((row) => ({
      gameId: row.gameId,
      en: row.en,
      zh: row.zh,
      name: row.name,
      currentPlayers: row.currentPlayers,
      now,
    }))

    if (creates.length > 0) {
      const inserted = await db
        .insert(t.games)
        .values(
          creates.map((row) => {
            const details = extractSteamDetailFields(row.en, row.zh)
            return {
              slug: row.slug,
              name: row.name,
              aliases: row.aliases,
              releaseYear: parseReleaseYear(row.en.release_date?.date),
              developer: row.en.developers?.[0] ?? null,
              publisher: row.en.publishers?.[0] ?? null,
              popularity: popularityFromPlayers(row.currentPlayers),
              editorRating: editorRatingFromDetails(row.en),
              coverHue: hueFromAppId(row.chart.appId),
              featured: false,
              published: true,
              steamAppId: row.chart.appId,
              currentPlayers: row.currentPlayers,
              ...details,
              steamSyncedAt: now,
            }
          }),
        )
        .returning({ id: t.games.id, steamAppId: t.games.steamAppId })

      const idBySteam = new Map(inserted.map((row) => [row.steamAppId, row.id]))
      for (const row of creates) {
        const gameId = idBySteam.get(row.chart.appId)
        if (!gameId) throw new Error(`Steam import missing id for app ${row.chart.appId}`)
        relationRows.push({
          gameId,
          en: row.en,
          zh: row.zh,
          name: row.name,
          currentPlayers: row.currentPlayers,
          now,
        })
        bySteamId.set(row.chart.appId, {
          id: gameId,
          slug: row.slug,
          name: row.name,
          aliases: row.aliases,
          steamAppId: row.chart.appId,
          coverUrl: row.en.header_image ?? null,
          currentPlayers: row.currentPlayers,
          featured: false,
        })
        byName.set(normalizeName(row.name), {
          id: gameId,
          slug: row.slug,
          name: row.name,
          aliases: row.aliases,
          steamAppId: row.chart.appId,
          coverUrl: row.en.header_image ?? null,
          currentPlayers: row.currentPlayers,
          featured: false,
        })
        hasLocalization.add(gameId)
        imported++
      }
    }

    await writeRelations(db, dict, relationRows)
    for (const row of backfills) hasLocalization.add(row.gameId)

    console.log(
      `progress ${processed}/${candidates.length} imported=${imported} updated=${updatedExisting} skipped=${skipped} failedBatches=${failedBatches}`,
    )
    await sleep(400)
  }

  return { candidates: candidates.length, imported, updatedExisting, skipped }
}
