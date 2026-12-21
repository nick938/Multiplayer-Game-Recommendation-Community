import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { eq, isNotNull, and } from 'drizzle-orm'
import type { MgcDatabase } from '../client'
import * as t from '../schema'
import { mapPool } from './http'

const DEFAULT_ENV_ID = 'cloud1-d9gniyjzh4e2ffb1c'
const CACHE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.steam-cache')

const NAME_MAX = 40
const ORIGINAL_MAX = 120
const ALIAS_MAX = 20
const ALIAS_LEN = 40
const URL_MAX = 500
const DESC_MAX = 800
const STEAM_IMAGE_HOSTS = /(^|\.)(steamstatic\.com|steampowered\.com)$/i

const OS_LABELS: Record<string, string> = {
  windows: 'Windows',
  mac: 'macOS',
  linux: 'Linux',
}

export type CloudBaseScope = 'production' | 'development'

export interface CloudBaseSyncOptions {
  envId?: string
  secretId?: string
  secretKey?: string
  scope?: CloudBaseScope
  dryRun?: boolean
  forceUpdate?: boolean
}

export interface CloudBaseGameDoc {
  _id: string
  name: string
  originalName: string
  aliases: string[]
  searchKeys: string[]
  platform: 'Steam'
  steamAppId: number
  source: 'steam'
  verified: boolean
  maintained: boolean
  icon: string
  cover: string
  description: string
  descriptionSource: 'steam' | 'local'
  screenshots: string[]
  price?: {
    currency: string
    final: number
    initial?: number
    discountPercent?: number
  }
  metascore?: number
  supportedPlatforms?: string[]
  developers?: string[]
  publishers?: string[]
  genres?: string[]
  releaseDate?: string
  currentPlayers?: number
  isFree?: boolean
  enabled: boolean
  revision: number
  createdAt: number
  updatedAt: number
}

export interface SearchIndexItem {
  id: string
  appId: number
  name: string
  originalName: string
  aliases: string[]
  searchKeys: string[]
  platform: 'Steam'
  icon: string
  currentPlayers: number | null
}

function normalizeGameKey(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[:：]/g, '')
}

function steamImageUrl(value: string | null | undefined): string {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (!text || text.length > URL_MAX || !/^https:\/\//i.test(text)) return ''
  try {
    const host = new URL(text).hostname
    if (STEAM_IMAGE_HOSTS.test(host) || host === 'steamcdn-a.akamaihd.net') return text
  } catch {
    return ''
  }
  return ''
}

function cleanStrings(items: string[] | undefined | null, limit = 8, maxLen = 80): string[] {
  if (!Array.isArray(items)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of items) {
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

function normalizeAliases(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    if (typeof raw !== 'string') continue
    const text = raw.trim()
    if (!text || text.length > ALIAS_LEN) continue
    const key = normalizeGameKey(text)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length >= ALIAS_MAX) break
  }
  return out
}

function searchKeysFor(name: string, originalName: string, aliases: string[]): string[] {
  const out = new Set<string>()
  for (const value of [name, ...aliases, originalName]) {
    const key = normalizeGameKey(value)
    if (key) out.add(key)
  }
  return [...out]
}

function stripId(doc: CloudBaseGameDoc): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...doc }
  delete copy._id
  delete copy._openid
  return copy
}

function playersChangedMeaningfully(prev: unknown, next: number | null): boolean {
  if (next == null) return false
  if (typeof prev !== 'number') return true
  const diff = Math.abs(prev - next)
  return diff >= 25 && diff / Math.max(prev, 1) >= 0.1
}

export async function buildCloudBasePayload(db: MgcDatabase): Promise<{
  docs: CloudBaseGameDoc[]
  index: SearchIndexItem[]
}> {
  const [gameRows, zhRows, enRows] = await Promise.all([
    db
      .select()
      .from(t.games)
      .where(and(eq(t.games.published, true), isNotNull(t.games.steamAppId))),
    db
      .select({
        gameId: t.gameLocalizations.gameId,
        name: t.gameLocalizations.name,
        shortDescription: t.gameLocalizations.shortDescription,
        description: t.gameLocalizations.description,
      })
      .from(t.gameLocalizations)
      .where(eq(t.gameLocalizations.locale, 'zh-hans')),
    db
      .select({
        gameId: t.gameLocalizations.gameId,
        name: t.gameLocalizations.name,
        shortDescription: t.gameLocalizations.shortDescription,
        description: t.gameLocalizations.description,
      })
      .from(t.gameLocalizations)
      .where(eq(t.gameLocalizations.locale, 'en')),
  ])

  const zhByGame = new Map(zhRows.map((row) => [row.gameId, row]))
  const enByGame = new Map(enRows.map((row) => [row.gameId, row]))
  const now = Date.now()

  const docs: CloudBaseGameDoc[] = []
  const index: SearchIndexItem[] = []

  for (const row of gameRows) {
    const appId = row.steamAppId
    if (!appId || !Number.isInteger(appId) || appId <= 0) continue
    const zh = zhByGame.get(row.id)
    const en = enByGame.get(row.id)
    const originalName = (en?.name || row.name).trim().slice(0, ORIGINAL_MAX)
    const preferredName = (zh?.name || row.name).trim().slice(0, NAME_MAX)
    if (!preferredName) continue

    const aliases = normalizeAliases([
      ...(row.aliases ?? []),
      row.name !== preferredName ? row.name : null,
      en?.name && en.name !== preferredName ? en.name : null,
      zh?.name && zh.name !== preferredName ? zh.name : null,
    ])
    const searchKeys = searchKeysFor(preferredName, originalName, aliases)
    const icon = steamImageUrl(row.iconUrl ?? row.coverUrl)
    const cover = steamImageUrl(row.coverUrl ?? row.iconUrl)
    const description = (zh?.shortDescription || en?.shortDescription || zh?.description || en?.description || '')
      .trim()
      .slice(0, DESC_MAX)
    const screenshots = (row.screenshots ?? [])
      .map((shot) => steamImageUrl(shot.full))
      .filter(Boolean)
      .slice(0, 5)
    const supportedPlatforms = (row.supportedPlatforms ?? [])
      .map((os) => OS_LABELS[os] ?? '')
      .filter(Boolean)
    const developers = cleanStrings(row.developers?.length ? row.developers : row.developer ? [row.developer] : [])
    const publishers = cleanStrings(row.publishers?.length ? row.publishers : row.publisher ? [row.publisher] : [])
    const genres = cleanStrings((row.steamGenres ?? []).map((g) => g.description))
    const price =
      row.price &&
      /^[A-Z]{3}$/.test(row.price.currency) &&
      Number.isInteger(row.price.final) &&
      row.price.final >= 0
        ? {
            currency: row.price.currency,
            final: row.price.final,
            ...(Number.isInteger(row.price.initial) && row.price.initial >= row.price.final
              ? { initial: row.price.initial }
              : {}),
            ...(Number.isInteger(row.price.discountPercent) &&
            row.price.discountPercent >= 0 &&
            row.price.discountPercent <= 100
              ? { discountPercent: row.price.discountPercent }
              : {}),
          }
        : undefined
    const id = `steam_${appId}`

    const doc: CloudBaseGameDoc = {
      _id: id,
      name: preferredName,
      originalName,
      aliases,
      searchKeys,
      platform: 'Steam',
      steamAppId: appId,
      source: 'steam',
      verified: false,
      maintained: false,
      icon,
      cover,
      description,
      descriptionSource: 'steam',
      screenshots,
      ...(price ? { price } : {}),
      ...(row.metacriticScore != null && row.metacriticScore > 0 && row.metacriticScore <= 100
        ? { metascore: row.metacriticScore }
        : {}),
      ...(supportedPlatforms.length ? { supportedPlatforms } : {}),
      ...(developers.length ? { developers } : {}),
      ...(publishers.length ? { publishers } : {}),
      ...(genres.length ? { genres } : {}),
      ...(row.releaseDate ? { releaseDate: row.releaseDate.slice(0, 80) } : {}),
      ...(row.currentPlayers != null ? { currentPlayers: row.currentPlayers } : {}),
      ...(typeof row.isFree === 'boolean' ? { isFree: row.isFree } : {}),
      enabled: true,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    }
    docs.push(doc)
    index.push({
      id,
      appId,
      name: preferredName,
      originalName,
      aliases,
      searchKeys,
      platform: 'Steam',
      icon,
      currentPlayers: row.currentPlayers ?? null,
    })
  }

  index.sort((a, b) => (b.currentPlayers ?? 0) - (a.currentPlayers ?? 0) || a.name.localeCompare(b.name, 'zh'))
  return { docs, index }
}

interface CloudBaseCollection {
  doc: (id: string) => {
    get: () => Promise<{ data?: Array<Record<string, unknown>> | Record<string, unknown> }>
    set: (payload: { data: Record<string, unknown> }) => Promise<unknown>
    update: (payload: { data: Record<string, unknown> }) => Promise<unknown>
  }
  orderBy: (field: string, order: string) => {
    skip: (offset: number) => {
      limit: (count: number) => {
        get: () => Promise<{ data?: Array<Record<string, unknown>> }>
      }
    }
  }
}

async function readAllExisting(collection: CloudBaseCollection): Promise<Map<string, Record<string, unknown>>> {
  const byId = new Map<string, Record<string, unknown>>()
  for (let offset = 0; offset < 20000; offset += 100) {
    const res = await collection.orderBy('_id', 'asc').skip(offset).limit(100).get()
    const rows = Array.isArray(res?.data) ? res.data : []
    for (const row of rows) {
      if (row && typeof row._id === 'string') byId.set(row._id, row)
    }
    if (rows.length < 100) break
  }
  return byId
}

function mergeIntoExisting(
  existing: Record<string, unknown>,
  incoming: CloudBaseGameDoc,
  forceUpdate: boolean,
): Record<string, unknown> | null {
  const isProtected = existing.enabled === false || existing.maintained === true || existing.verified === true
  const patch: Record<string, unknown> = {}

  if (forceUpdate || playersChangedMeaningfully(existing.currentPlayers, incoming.currentPlayers ?? null)) {
    if (incoming.currentPlayers != null) patch.currentPlayers = incoming.currentPlayers
  }

  // Always fill missing metadata without clobbering curated values.
  for (const key of ['icon', 'cover', 'description', 'releaseDate'] as const) {
    if ((!existing[key] || (!isProtected && forceUpdate)) && incoming[key]) {
      patch[key] = incoming[key]
    }
  }
  if ((!Array.isArray(existing.screenshots) || existing.screenshots.length === 0 || (!isProtected && forceUpdate)) && incoming.screenshots.length > 0) {
    patch.screenshots = incoming.screenshots
  }
  if (incoming.price && (forceUpdate || JSON.stringify(existing.price) !== JSON.stringify(incoming.price))) {
    patch.price = incoming.price
  }
  if (incoming.metascore != null && (forceUpdate || existing.metascore == null)) {
    patch.metascore = incoming.metascore
  }
  if (incoming.isFree != null && (forceUpdate || existing.isFree == null)) {
    patch.isFree = incoming.isFree
  }
  for (const key of ['supportedPlatforms', 'developers', 'publishers', 'genres'] as const) {
    if (incoming[key]?.length && (forceUpdate || !Array.isArray(existing[key]) || existing[key].length === 0)) {
      patch[key] = incoming[key]
    }
  }

  // Merge aliases non-destructively.
  const prevAliases = Array.isArray(existing.aliases) ? (existing.aliases as string[]) : []
  const mergedAliases = normalizeAliases([...prevAliases, ...incoming.aliases])
  if (mergedAliases.length > prevAliases.length) {
    patch.aliases = mergedAliases
    const existingName = typeof existing.name === 'string' ? existing.name : incoming.name
    const existingOriginal = typeof existing.originalName === 'string' ? existing.originalName : incoming.originalName
    patch.searchKeys = searchKeysFor(existingName, existingOriginal, mergedAliases)
  }

  if (Object.keys(patch).length === 0) return null
  patch.updatedAt = Date.now()
  patch.revision = (Number(existing.revision) || 1) + 1
  return patch
}

export async function syncCatalogToCloudBase(
  db: MgcDatabase,
  options: CloudBaseSyncOptions = {},
): Promise<{
  total: number
  created: number
  updated: number
  skipped: number
  indexPath: string
  uploadedIndex: boolean
}> {
  const scope: CloudBaseScope = options.scope === 'development' ? 'development' : 'production'
  const envId = options.envId || process.env.TCB_ENV_ID || DEFAULT_ENV_ID
  const secretId = options.secretId || process.env.TCB_SECRET_ID
  const secretKey = options.secretKey || process.env.TCB_SECRET_KEY
  const prefix = scope === 'development' ? 'dev_' : ''
  const gamesCollectionName = `${prefix}games`
  const metaCollectionName = `${prefix}games_meta`
  const cloudIndexPath = scope === 'development' ? 'dev/games/search-index.json' : 'games/search-index.json'

  const { docs, index } = await buildCloudBasePayload(db)
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  const localIndexPath = path.join(CACHE_DIR, 'miniprogram-search-index.json')
  const localGamesPath = path.join(CACHE_DIR, 'cloudbase-games.jsonl')
  const indexPayload = JSON.stringify({
    version: 1,
    scope,
    generatedAt: new Date().toISOString(),
    count: index.length,
    games: index,
  })
  fs.writeFileSync(localIndexPath, indexPayload)

  if (options.dryRun) {
    const jsonl = docs.map((doc) => JSON.stringify(doc)).join('\n') + '\n'
    fs.writeFileSync(localGamesPath, jsonl)
    console.log(
      `[cloudbase dry-run] scope=${scope} games=${docs.length} jsonlBytes=${Buffer.byteLength(jsonl)} indexBytes=${Buffer.byteLength(indexPayload)}`,
    )
    console.log(`[cloudbase dry-run] exported:\n  - ${localGamesPath}\n  - ${localIndexPath}`)
    return {
      total: docs.length,
      created: 0,
      updated: 0,
      skipped: docs.length,
      indexPath: localIndexPath,
      uploadedIndex: false,
    }
  }

  if (!secretId || !secretKey) {
    throw new Error('TCB_SECRET_ID and TCB_SECRET_KEY are required to sync to CloudBase.')
  }

  const cloudbaseModule = await import('@cloudbase/node-sdk')
  const cloudbase = cloudbaseModule.default ?? cloudbaseModule
  const app = cloudbase.init({ env: envId, secretId, secretKey })
  const tcbDb = app.database()
  const gamesCol = tcbDb.collection(gamesCollectionName) as unknown as CloudBaseCollection
  const metaCol = tcbDb.collection(metaCollectionName) as unknown as CloudBaseCollection

  const existingById = await readAllExisting(gamesCol)
  const existingByAppId = new Map<number, Record<string, unknown>>()
  for (const row of existingById.values()) {
    if (Number.isInteger(row.steamAppId)) existingByAppId.set(Number(row.steamAppId), row)
  }
  console.log(`[cloudbase] scope=${scope} env=${envId} existing=${existingById.size} source=${docs.length}`)

  const toCreate: CloudBaseGameDoc[] = []
  const toUpdate: Array<{ id: string; patch: Record<string, unknown> }> = []
  let skipped = 0

  for (const doc of docs) {
    const existing = existingById.get(doc._id) ?? existingByAppId.get(doc.steamAppId)
    if (!existing) {
      toCreate.push(doc)
      continue
    }
    const patch = mergeIntoExisting(existing, doc, options.forceUpdate === true)
    if (!patch) {
      skipped++
      continue
    }
    toUpdate.push({ id: String(existing._id), patch })
  }

  await mapPool(toCreate, 6, async (doc) => {
    await gamesCol.doc(doc._id).set({ data: stripId(doc) })
  })
  await mapPool(toUpdate, 6, async (item) => {
    await gamesCol.doc(item.id).update({ data: item.patch })
  })

  if (toCreate.length > 0 || toUpdate.length > 0) {
    const metaRes = await metaCol.doc('games_meta').get()
    const currentMeta = Array.isArray(metaRes?.data) ? metaRes.data[0] : metaRes?.data
    const version = (Number(currentMeta?.version) || 0) + 1
    const disabled = Array.isArray(currentMeta?.disabled) ? currentMeta.disabled : []
    await metaCol.doc('games_meta').set({
      data: { version, disabled, updatedAt: Date.now() },
    })
  }

  await app.uploadFile({
    cloudPath: cloudIndexPath,
    fileContent: Buffer.from(indexPayload, 'utf8'),
  })

  console.log(
    `[cloudbase] done created=${toCreate.length} updated=${toUpdate.length} skipped=${skipped} index=${cloudIndexPath}`,
  )
  return {
    total: docs.length,
    created: toCreate.length,
    updated: toUpdate.length,
    skipped,
    indexPath: cloudIndexPath,
    uploadedIndex: true,
  }
}
