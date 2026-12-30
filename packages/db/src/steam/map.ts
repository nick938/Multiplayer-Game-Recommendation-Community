import type { GenreId, Intensity, SessionLength, TagId } from '@mgc/domain'
import type {
  GameContentDescriptors,
  GameMovie,
  GamePriceInfo,
  GameScreenshot,
  GameSteamTag,
  GameSystemRequirements,
} from '../schema'

export interface SteamRequirementsRaw {
  minimum?: string
  recommended?: string
}

export interface SteamAppDetails {
  type?: string
  name?: string
  steam_appid?: number
  required_age?: number | string
  is_free?: boolean
  controller_support?: string
  dlc?: number[]
  short_description?: string
  detailed_description?: string
  about_the_game?: string
  supported_languages?: string
  header_image?: string
  capsule_image?: string
  capsule_imagev5?: string
  background?: string
  background_raw?: string
  website?: string | null
  pc_requirements?: SteamRequirementsRaw | []
  mac_requirements?: SteamRequirementsRaw | []
  linux_requirements?: SteamRequirementsRaw | []
  developers?: string[]
  publishers?: string[]
  price_overview?: {
    currency?: string
    initial?: number
    final?: number
    discount_percent?: number
    initial_formatted?: string
    final_formatted?: string
  }
  platforms?: { windows?: boolean; mac?: boolean; linux?: boolean }
  metacritic?: { score?: number; url?: string }
  categories?: Array<{ id: number; description: string }>
  genres?: Array<{ id: string; description: string }>
  screenshots?: Array<{ id?: number; path_thumbnail?: string; path_full?: string }>
  movies?: Array<{
    id?: number
    name?: string
    thumbnail?: string
    webm?: { '480'?: string; max?: string }
    mp4?: { '480'?: string; max?: string }
    highlight?: boolean
  }>
  recommendations?: { total?: number }
  achievements?: { total?: number }
  release_date?: { coming_soon?: boolean; date?: string }
  support_info?: { url?: string; email?: string }
  content_descriptors?: { ids?: number[]; notes?: string | null }
}

const GENRE_MAP: Record<string, GenreId> = {
  Action: 'action',
  Adventure: 'adventure',
  RPG: 'rpg',
  Strategy: 'strategy',
  Simulation: 'simulation',
  'Massively Multiplayer': 'mmo',
  Casual: 'party',
  Indie: 'adventure',
  Sports: 'action',
  Racing: 'action',
  Survival: 'survival',
  Crafting: 'crafting',
  Shooter: 'shooter',
  FPS: 'shooter',
  Horror: 'horror',
  Puzzle: 'puzzle',
  Platformer: 'platformer',
  Roguelike: 'roguelike',
  Roguelite: 'roguelike',
  Sandbox: 'sandbox',
  Party: 'party',
}

/** Steam store player-category ids returned by IStoreBrowseService. */
const PLAYER_CATEGORY_NAMES: Record<number, string> = {
  1: 'Multi-player',
  2: 'Single-player',
  9: 'Co-op',
  20: 'MMO',
  24: 'Shared/Split Screen',
  27: 'Cross-Platform Multiplayer',
  36: 'Online PvP',
  37: 'Shared/Split Screen PvP',
  38: 'Online Co-op',
  39: 'Shared/Split Screen Co-op',
  47: 'LAN PvP',
  48: 'LAN Co-op',
  49: 'PvP',
}

export interface SteamBrowseItem {
  appid?: number
  success?: number
  type?: number
  name?: string
  store_url_path?: string
  is_free?: boolean
  content_descriptorids?: number[]
  categories?: {
    supported_player_categoryids?: number[]
    feature_categoryids?: number[]
    controller_categoryids?: number[]
  }
  tags?: Array<{ tagid: number }>
  basic_info?: {
    short_description?: string
    publishers?: Array<{ name?: string }>
    developers?: Array<{ name?: string }>
  }
  assets?: {
    asset_url_format?: string
    main_capsule?: string
    small_capsule?: string
    header?: string
    page_background?: string
    raw_page_background?: string
    hero_capsule?: string
    library_capsule?: string
  }
  platforms?: {
    windows?: boolean
    mac?: boolean
    steamos_linux?: boolean
    steam_deck_compat_category?: number
  }
  release?: {
    steam_release_date?: number
    is_coming_soon?: boolean
    custom_release_date_message?: string
  }
  best_purchase_option?: {
    final_price_in_cents?: string | number
    original_price_in_cents?: string | number
    formatted_final_price?: string
    formatted_original_price?: string
    discount_pct?: number
  }
  reviews?: {
    summary_filtered?: {
      review_count?: number
      percent_positive?: number
      review_score?: number
      review_score_label?: string
    }
  }
  screenshots?: {
    all_ages_screenshots?: Array<{ filename?: string; ordinal?: number }>
    mature_content_screenshots?: Array<{ filename?: string; ordinal?: number }>
  }
  trailers?: {
    highlights?: Array<{
      trailer_name?: string
      microtrailer?: Array<{ filename?: string; type?: string }>
    }>
  }
  supported_languages?: Array<{
    elanguage?: number
    supported?: boolean
    full_audio?: boolean
    subtitles?: boolean
  }>
  links?: Array<{ link_type?: number; url?: string }>
  full_description_bbcode?: string
}

const STEAM_ASSET_BASE = 'https://shared.fastly.steamstatic.com/store_item_assets/'
const STEAM_VIDEO_BASE = 'https://video.fastly.steamstatic.com/store_trailers/'

const STEAM_ELANGUAGES: Record<number, string> = {
  0: 'English',
  1: 'German',
  2: 'French',
  3: 'Italian',
  4: 'Korean',
  5: 'Spanish - Spain',
  6: 'Simplified Chinese',
  7: 'Traditional Chinese',
  8: 'Russian',
  9: 'Thai',
  10: 'Japanese',
  11: 'Portuguese - Portugal',
  12: 'Polish',
  13: 'Danish',
  14: 'Dutch',
  15: 'Finnish',
  16: 'Norwegian',
  17: 'Swedish',
  18: 'Hungarian',
  19: 'Czech',
  20: 'Romanian',
  21: 'Turkish',
  22: 'Arabic',
  23: 'Portuguese - Brazil',
  24: 'Bulgarian',
  25: 'Greek',
  26: 'Ukrainian',
  27: 'Spanish - Latin America',
  28: 'Vietnamese',
  29: 'Indonesian',
}

function resolveBrowseAsset(format: string | undefined, filename: string | undefined): string | undefined {
  if (!format || !filename) return undefined
  return `${STEAM_ASSET_BASE}${format.replace('${FILENAME}', filename)}`
}

export function stripMarkup(input: string | undefined): string {
  if (!input) return ''
  const withoutBbcode = input
    .replace(/\[img[\s\S]*?\[\/img\]/gi, ' ')
    .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, '$2')
    .replace(/\[[^\]]+\]/g, ' ')
  return stripHtml(withoutBbcode)
}

const ALLOWED_APP_TYPES = new Set([0, 1]) // 0 = Game, 1 = Demo (EStoreAppType)

export function detailsFromBrowse(
  item: SteamBrowseItem | undefined,
  tagNames: Map<number, string>,
  currency: 'USD' | 'CNY' = 'CNY',
): SteamAppDetails | null {
  if (!item || item.success !== 1 || !item.name || !item.appid) return null
  if (item.type != null && !ALLOWED_APP_TYPES.has(item.type)) return null
  const categories = (item.categories?.supported_player_categoryids ?? []).map((id) => ({
    id,
    description: PLAYER_CATEGORY_NAMES[id] ?? `category-${id}`,
  }))
  const genres = (item.tags ?? [])
    .map((tag) => tagNames.get(tag.tagid))
    .filter((name): name is string => Boolean(name))
    .map((name) => ({ id: name, description: name }))
  const about = stripMarkup(item.full_description_bbcode) || stripMarkup(item.basic_info?.short_description)
  const releasedAt = item.release?.steam_release_date
  const releaseDateStr = releasedAt
    ? new Date(releasedAt * 1000).toISOString().slice(0, 10)
    : item.release?.custom_release_date_message
  const summary = item.reviews?.summary_filtered
  const positive = summary?.percent_positive
  const reviewCount = summary?.review_count
  const assets = item.assets
  const headerImage = resolveBrowseAsset(assets?.asset_url_format, assets?.header)
  const capsuleImage =
    resolveBrowseAsset(assets?.asset_url_format, assets?.small_capsule) ??
    resolveBrowseAsset(assets?.asset_url_format, assets?.main_capsule) ??
    headerImage
  const background =
    resolveBrowseAsset(assets?.asset_url_format, assets?.raw_page_background) ??
    resolveBrowseAsset(assets?.asset_url_format, assets?.page_background)

  const rawPrice = item.best_purchase_option
  const finalCents = rawPrice?.final_price_in_cents != null ? Number(rawPrice.final_price_in_cents) : NaN
  const initialCents =
    rawPrice?.original_price_in_cents != null ? Number(rawPrice.original_price_in_cents) : finalCents
  const priceOverview = Number.isInteger(finalCents) && finalCents >= 0
    ? {
        currency,
        initial: Number.isInteger(initialCents) && initialCents >= finalCents ? initialCents : finalCents,
        final: finalCents,
        discount_percent: Number.isInteger(rawPrice?.discount_pct) ? rawPrice!.discount_pct! : 0,
        initial_formatted: rawPrice?.formatted_original_price,
        final_formatted: rawPrice?.formatted_final_price,
      }
    : undefined

  const rawShots = item.screenshots?.all_ages_screenshots ?? []
  const screenshots = rawShots
    .map((shot, index) => {
      if (!shot.filename) return null
      const url = `${STEAM_ASSET_BASE}${shot.filename}`
      return { id: shot.ordinal ?? index + 1, path_thumbnail: url, path_full: url }
    })
    .filter((shot): shot is { id: number; path_thumbnail: string; path_full: string } => shot != null)
    .slice(0, 10)

  const movies = (item.trailers?.highlights ?? [])
    .map((trailer, index) => {
      const mp4 = trailer.microtrailer?.find((m) => m.type === 'video/mp4')?.filename
      const webm = trailer.microtrailer?.find((m) => m.type === 'video/webm')?.filename
      if (!trailer.trailer_name || (!mp4 && !webm)) return null
      return {
        id: index + 1,
        name: trailer.trailer_name,
        thumbnail: headerImage ?? capsuleImage ?? '',
        ...(mp4 ? { mp4: { max: `${STEAM_VIDEO_BASE}${mp4}` } } : {}),
        ...(webm ? { webm: { max: `${STEAM_VIDEO_BASE}${webm}` } } : {}),
        highlight: index === 0,
      }
    })
    .filter((movie): movie is NonNullable<typeof movie> => Boolean(movie && movie.thumbnail))
    .slice(0, 4)

  const supportedLanguages = (item.supported_languages ?? [])
    .filter((lang) => lang.supported && lang.elanguage != null && STEAM_ELANGUAGES[lang.elanguage])
    .map((lang) => STEAM_ELANGUAGES[lang.elanguage!]!)
    .join(', ')

  const controllerIds = item.categories?.controller_categoryids ?? []
  const controllerSupport = controllerIds.includes(28)
    ? 'full'
    : controllerIds.includes(18)
      ? 'partial'
      : undefined

  const website = item.links?.find((link) => link.link_type === 0)?.url ?? undefined

  return {
    type: item.type === 1 ? 'demo' : 'game',
    name: item.name,
    steam_appid: item.appid,
    is_free: item.is_free === true || finalCents === 0,
    controller_support: controllerSupport,
    short_description: stripMarkup(item.basic_info?.short_description),
    detailed_description: about,
    about_the_game: about,
    supported_languages: supportedLanguages || undefined,
    header_image: headerImage,
    capsule_image: capsuleImage,
    background,
    website,
    developers: (item.basic_info?.developers ?? []).map((dev) => dev.name).filter((name): name is string => Boolean(name)),
    publishers: (item.basic_info?.publishers ?? []).map((pub) => pub.name).filter((name): name is string => Boolean(name)),
    platforms: {
      windows: item.platforms?.windows === true,
      mac: item.platforms?.mac === true,
      linux: item.platforms?.steamos_linux === true,
    },
    price_overview: priceOverview,
    categories,
    genres,
    screenshots,
    movies,
    recommendations: Number.isInteger(reviewCount) ? { total: reviewCount! } : undefined,
    release_date: releaseDateStr
      ? { date: releaseDateStr, coming_soon: item.release?.is_coming_soon === true }
      : undefined,
    metacritic: positive ? { score: positive } : undefined,
    content_descriptors:
      Array.isArray(item.content_descriptorids) && item.content_descriptorids.length > 0
        ? { ids: item.content_descriptorids, notes: null }
        : undefined,
  }
}

export function stripHtml(input: string | undefined): string {
  if (!input) return ''
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function slugify(name: string, appId: number): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${base || 'steam'}-${appId}`
}

export function parseReleaseYear(date: string | undefined): number | null {
  if (!date) return null
  const match = date.match(/(19|20)\d{2}/)
  return match ? Number(match[0]) : null
}

export function parseMaxPlayers(text: string): number | null {
  const patterns = [
    /(\d+)\s*[-–~to]+\s*(\d+)\s*(?:players?|player co-?op)/i,
    /(?:up to|max(?:imum)?(?: of)?)\s*(\d+)\s*players?/i,
    /(\d+)\s*players?\s*(?:online|co-?op|multiplayer)/i,
    /(\d+)\s*人/,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (!match) continue
    const value = Number(match[2] ?? match[1])
    if (value >= 2 && value <= 128) return value
  }
  return null
}

export function mapGenres(details: SteamAppDetails): GenreId[] {
  const out = new Set<GenreId>()
  for (const genre of details.genres ?? []) {
    const mapped = GENRE_MAP[genre.description]
    if (mapped) out.add(mapped)
  }
  const categories = categorySet(details)
  if (categories.has('massively multiplayer') || [...(details.genres ?? [])].some((g) => /massively/i.test(g.description))) {
    out.add('mmo')
  }
  if (out.size === 0) out.add('action')
  return [...out]
}

export function mapTags(details: SteamAppDetails): TagId[] {
  const categories = categorySet(details)
  const tags = new Set<TagId>()
  if ([...categories].some((c) => c.includes('pvp'))) {
    tags.add('pvp')
    tags.add('competitive')
  }
  if ([...categories].some((c) => c.includes('co-op') || c.includes('coop'))) tags.add('pve')
  if (categories.has('online co-op') || categories.has('co-op')) tags.add('pve')
  return [...tags]
}

export function categorySet(details: SteamAppDetails): Set<string> {
  return new Set((details.categories ?? []).map((c) => c.description.toLowerCase()))
}

export function isMultiplayer(details: SteamAppDetails): boolean {
  if (details.type && details.type !== 'game' && details.type !== 'demo') return false
  const categories = categorySet(details)
  return [...categories].some(
    (c) =>
      c.includes('multi-player') ||
      c.includes('multiplayer') ||
      c.includes('co-op') ||
      c.includes('pvp') ||
      c.includes('mmo'),
  )
}

export function coopFromDetails(details: SteamAppDetails): {
  onlineCoop: boolean
  localCoop: boolean
  splitScreen: boolean
  lan: boolean
  minOnlinePlayers: number
  maxOnlinePlayers: number
  minLocalPlayers: number
  maxLocalPlayers: number
  sessionLength: SessionLength
  intensity: Intensity
} {
  const categories = categorySet(details)
  const text = `${details.short_description ?? ''} ${stripHtml(details.about_the_game)} ${stripHtml(details.detailed_description)}`
  const localCoop = [...categories].some((c) => c.includes('local co-op') || c.includes('shared/split screen co-op'))
  const splitScreen = [...categories].some((c) => c.includes('split screen'))
  const lan = [...categories].some((c) => c.includes('lan'))
  const onlineCoop = [...categories].some(
    (c) => c.includes('multi-player') || c.includes('online co-op') || c.includes('co-op') || c.includes('pvp') || c.includes('mmo'),
  )
  const parsed = parseMaxPlayers(text)
  const isCoop = [...categories].some((c) => c.includes('co-op'))
  const maxOnlinePlayers = parsed ?? (categories.has('massively multiplayer') ? 16 : isCoop ? 4 : 8)
  const maxLocalPlayers = localCoop || splitScreen ? Math.min(parsed ?? 4, 4) : 1
  return {
    onlineCoop,
    localCoop,
    splitScreen,
    lan,
    minOnlinePlayers: 1,
    maxOnlinePlayers,
    minLocalPlayers: 1,
    maxLocalPlayers,
    sessionLength: categories.has('massively multiplayer') ? 'long' : 'medium',
    intensity: [...categories].some((c) => c.includes('pvp')) ? 'medium' : 'casual',
  }
}

export function popularityFromPlayers(players: number): number {
  if (players <= 0) return 1
  return Math.max(1, Math.min(100, Math.round(Math.log10(players + 1) * 20)))
}

export function hueFromAppId(appId: number): number {
  return (appId * 47) % 360
}

export function editorRatingFromDetails(details: SteamAppDetails): number | null {
  if (details.metacritic?.score) return Math.round((details.metacritic.score / 10) * 10) / 10
  return null
}

function safeHttpsUrl(value: string | null | undefined, maxLen = 1000): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || text.length > maxLen) return null
  if (!/^https?:\/\//i.test(text)) return null
  try {
    const parsed = new URL(text)
    if (!parsed.hostname) return null
    return parsed.protocol === 'http:' && /steamstatic\.com|steampowered\.com/i.test(parsed.hostname)
      ? text.replace(/^http:\/\//i, 'https://')
      : text
  } catch {
    return null
  }
}

function cleanStringList(input: string[] | undefined, limit = 16, maxLen = 120): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    const value = raw.trim().slice(0, maxLen)
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
    if (out.length >= limit) break
  }
  return out
}

export function extractSupportedLanguages(details: SteamAppDetails): string | null {
  const cleaned = stripHtml(details.supported_languages).replace(/\*/g, '').trim()
  return cleaned ? cleaned.slice(0, 1000) : null
}

export function extractPrice(en: SteamAppDetails, zh: SteamAppDetails | null): GamePriceInfo | null {
  const raw = zh?.price_overview ?? en.price_overview
  if (!raw || typeof raw.currency !== 'string' || !/^[A-Z]{3}$/.test(raw.currency)) return null
  if (!Number.isInteger(raw.final) || raw.final! < 0) return null
  const initial = Number.isInteger(raw.initial) && raw.initial! >= raw.final! ? raw.initial! : raw.final!
  const discountPercent =
    Number.isInteger(raw.discount_percent) && raw.discount_percent! >= 0 && raw.discount_percent! <= 100
      ? raw.discount_percent!
      : 0
  return {
    currency: raw.currency,
    initial,
    final: raw.final!,
    discountPercent,
    ...(typeof raw.initial_formatted === 'string' && raw.initial_formatted.trim()
      ? { initialFormatted: raw.initial_formatted.trim().slice(0, 40) }
      : {}),
    ...(typeof raw.final_formatted === 'string' && raw.final_formatted.trim()
      ? { finalFormatted: raw.final_formatted.trim().slice(0, 40) }
      : {}),
  }
}

export function extractSupportedPlatforms(details: SteamAppDetails): string[] {
  const out: string[] = []
  if (details.platforms?.windows) out.push('windows')
  if (details.platforms?.mac) out.push('mac')
  if (details.platforms?.linux) out.push('linux')
  return out
}

export function extractScreenshots(details: SteamAppDetails, limit = 10): GameScreenshot[] {
  if (!Array.isArray(details.screenshots)) return []
  const out: GameScreenshot[] = []
  for (const item of details.screenshots) {
    const full = safeHttpsUrl(item?.path_full)
    if (!full) continue
    const thumbnail = safeHttpsUrl(item?.path_thumbnail) ?? full
    out.push({
      ...(Number.isInteger(item?.id) ? { id: item.id } : {}),
      thumbnail,
      full,
    })
    if (out.length >= limit) break
  }
  return out
}

export function extractMovies(details: SteamAppDetails, limit = 6): GameMovie[] {
  if (!Array.isArray(details.movies)) return []
  const out: GameMovie[] = []
  for (const item of details.movies) {
    const thumbnail = safeHttpsUrl(item?.thumbnail)
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 120) : ''
    if (!thumbnail || !name) continue
    const webm = safeHttpsUrl(item?.webm?.max ?? item?.webm?.['480'])
    const mp4 = safeHttpsUrl(item?.mp4?.max ?? item?.mp4?.['480'])
    out.push({
      ...(Number.isInteger(item?.id) ? { id: item.id } : {}),
      name,
      thumbnail,
      ...(webm ? { webm } : {}),
      ...(mp4 ? { mp4 } : {}),
      ...(typeof item?.highlight === 'boolean' ? { highlight: item.highlight } : {}),
    })
    if (out.length >= limit) break
  }
  return out
}

function normalizeReq(raw: SteamRequirementsRaw | [] | undefined): { minimum?: string; recommended?: string } | undefined {
  if (!raw || Array.isArray(raw)) return undefined
  const minimum = stripHtml(raw.minimum).slice(0, 1500)
  const recommended = stripHtml(raw.recommended).slice(0, 1500)
  if (!minimum && !recommended) return undefined
  return {
    ...(minimum ? { minimum } : {}),
    ...(recommended ? { recommended } : {}),
  }
}

export function extractSystemRequirements(
  en: SteamAppDetails,
  zh: SteamAppDetails | null,
): GameSystemRequirements | null {
  const pc = normalizeReq(zh?.pc_requirements) ?? normalizeReq(en.pc_requirements)
  const mac = normalizeReq(zh?.mac_requirements) ?? normalizeReq(en.mac_requirements)
  const linux = normalizeReq(zh?.linux_requirements) ?? normalizeReq(en.linux_requirements)
  if (!pc && !mac && !linux) return null
  return {
    ...(pc ? { pc } : {}),
    ...(mac ? { mac } : {}),
    ...(linux ? { linux } : {}),
  }
}

export function extractSteamTags(
  items: Array<{ id: string | number; description: string }> | undefined,
): GameSteamTag[] {
  if (!Array.isArray(items)) return []
  const out: GameSteamTag[] = []
  const seen = new Set<string>()
  for (const item of items) {
    const description = typeof item?.description === 'string' ? item.description.trim().slice(0, 80) : ''
    if (!description) continue
    const key = String(item.id)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ id: item.id, description })
  }
  return out
}

export function extractContentDescriptors(
  en: SteamAppDetails,
  zh: SteamAppDetails | null,
): GameContentDescriptors | null {
  const raw = zh?.content_descriptors ?? en.content_descriptors
  if (!raw) return null
  const ids = Array.isArray(raw.ids) ? raw.ids.filter((id) => Number.isInteger(id)) : []
  const notes = typeof raw.notes === 'string' && raw.notes.trim() ? stripHtml(raw.notes).slice(0, 600) : null
  if (ids.length === 0 && !notes) return null
  return { ids, notes }
}

export function extractRequiredAge(details: SteamAppDetails): number | null {
  if (details.required_age == null) return null
  const value = Number(details.required_age)
  return Number.isInteger(value) && value >= 0 && value <= 21 ? value : null
}

export function mergeAliases(existing: string[] | undefined, candidates: Array<string | undefined | null>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of [...(existing ?? []), ...candidates]) {
    if (typeof raw !== 'string') continue
    const value = raw.trim().slice(0, 120)
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
    if (out.length >= 24) break
  }
  return out
}

export function extractSteamDetailFields(en: SteamAppDetails, zh: SteamAppDetails | null) {
  const primaryMedia = en.header_image ? en : (zh ?? en)
  const developers = cleanStringList(en.developers ?? zh?.developers)
  const publishers = cleanStringList(en.publishers ?? zh?.publishers)
  const releaseDateRaw = zh?.release_date?.date ?? en.release_date?.date
  const releaseDate = typeof releaseDateRaw === 'string' && releaseDateRaw.trim() ? releaseDateRaw.trim().slice(0, 80) : null
  const comingSoon =
    typeof en.release_date?.coming_soon === 'boolean'
      ? en.release_date.coming_soon
      : typeof zh?.release_date?.coming_soon === 'boolean'
        ? zh.release_date.coming_soon
        : null
  const supportInfo = zh?.support_info ?? en.support_info
  const supportUrl = safeHttpsUrl(supportInfo?.url, 500)
  const supportEmail =
    typeof supportInfo?.email === 'string' && supportInfo.email.trim()
      ? supportInfo.email.trim().slice(0, 200)
      : null
  const metacriticScore =
    Number.isInteger(en.metacritic?.score) && en.metacritic!.score! > 0 && en.metacritic!.score! <= 100
      ? en.metacritic!.score!
      : Number.isInteger(zh?.metacritic?.score) && zh!.metacritic!.score! > 0 && zh!.metacritic!.score! <= 100
        ? zh!.metacritic!.score!
        : null
  const metacriticUrl = safeHttpsUrl(en.metacritic?.url ?? zh?.metacritic?.url, 500)
  const steamRecommendations = Number.isInteger(en.recommendations?.total)
    ? en.recommendations!.total!
    : Number.isInteger(zh?.recommendations?.total)
      ? zh!.recommendations!.total!
      : null
  const achievementsCount = Number.isInteger(en.achievements?.total)
    ? en.achievements!.total!
    : Number.isInteger(zh?.achievements?.total)
      ? zh!.achievements!.total!
      : null
  const dlcCount = Array.isArray(en.dlc) ? en.dlc.length : Array.isArray(zh?.dlc) ? zh!.dlc.length : null
  const controllerRaw = en.controller_support ?? zh?.controller_support
  const controllerSupport =
    typeof controllerRaw === 'string' && controllerRaw.trim() ? controllerRaw.trim().toLowerCase().slice(0, 40) : null
  const isFree =
    typeof en.is_free === 'boolean' ? en.is_free : typeof zh?.is_free === 'boolean' ? zh.is_free : null

  return {
    releaseDate,
    comingSoon,
    developers,
    publishers,
    iconUrl: safeHttpsUrl(
      primaryMedia.capsule_image || primaryMedia.capsule_imagev5 || primaryMedia.header_image,
      500,
    ),
    coverUrl: safeHttpsUrl(primaryMedia.header_image || primaryMedia.capsule_image, 500),
    backgroundUrl: safeHttpsUrl(primaryMedia.background_raw || primaryMedia.background, 500),
    screenshots: extractScreenshots(primaryMedia),
    movies: extractMovies(primaryMedia),
    isFree,
    price: extractPrice(en, zh),
    requiredAge: extractRequiredAge(en) ?? (zh ? extractRequiredAge(zh) : null),
    controllerSupport,
    supportedPlatforms: extractSupportedPlatforms(en.platforms ? en : (zh ?? en)),
    website: safeHttpsUrl(en.website ?? zh?.website, 500),
    supportUrl,
    supportEmail,
    metacriticScore,
    metacriticUrl,
    steamRecommendations,
    achievementsCount,
    dlcCount,
    steamCategories: extractSteamTags(en.categories ?? zh?.categories),
    steamGenres: extractSteamTags(en.genres ?? zh?.genres),
    systemRequirements: extractSystemRequirements(en, zh),
    contentDescriptors: extractContentDescriptors(en, zh),
  }
}
