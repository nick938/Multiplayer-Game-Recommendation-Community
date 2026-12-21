import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'

/**
 * Lossless Postgres-to-Postgres copy for migrating Neon regions without pg_dump.
 *
 * Usage:
 *   SOURCE_DATABASE_URL="postgresql://..." TARGET_DATABASE_URL="postgresql://..." \
 *     pnpm --filter @mgc/db exec node scripts/copy-db.mjs
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const drizzleDir = path.resolve(here, '..', 'drizzle')

const TABLES_IN_ORDER = [
  'platforms',
  'genres',
  'tags',
  'games',
  'game_localizations',
  'game_platforms',
  'game_genres',
  'game_tags',
  'game_coop_profiles',
  'crossplay_rules',
  'cross_save_rules',
  'game_sources',
  'user',
  'session',
  'account',
  'verification',
  'user_profiles',
  'user_game_status',
  'ratings',
  'group_size_ratings',
  'reviews',
  'review_votes',
  'user_collections',
  'collection_items',
  'game_corrections',
  'reports',
  'audit_logs',
]

function loadSourceFromEnv() {
  const envPath = path.resolve(here, '../../../.env')
  if (!fs.existsSync(envPath)) return ''
  const raw = fs.readFileSync(envPath, 'utf8')
  const match = raw.match(/^DATABASE_URL="([^"]+)"/m) || raw.match(/^DATABASE_URL=(.+)$/m)
  return match ? match[1].trim() : ''
}

const sourceUrl = process.env.SOURCE_DATABASE_URL || loadSourceFromEnv()
const targetUrl = process.env.TARGET_DATABASE_URL || ''
const force = process.argv.includes('--force')

if (!sourceUrl || !targetUrl) {
  console.error('Both SOURCE_DATABASE_URL (or root .env DATABASE_URL) and TARGET_DATABASE_URL are required.')
  process.exit(1)
}
if (sourceUrl === targetUrl) {
  console.error('SOURCE_DATABASE_URL and TARGET_DATABASE_URL must be different databases.')
  process.exit(1)
}

const src = postgres(sourceUrl, { max: 2, prepare: false, ssl: 'require' })
const dst = postgres(targetUrl, { max: 2, prepare: false, ssl: 'require' })

async function applyMigrationsToTarget() {
  const journal = JSON.parse(fs.readFileSync(path.join(drizzleDir, 'meta', '_journal.json'), 'utf8'))
  const existingTables = await dst`
    select tablename from pg_tables where schemaname = 'public' and tablename = 'games'
  `
  if (existingTables.length > 0) {
    const [{ count }] = await dst`select count(*)::int as count from games`
    if (count > 0 && !force) {
      throw new Error(`Target database already has ${count} games. Aborting (pass --force to truncate and replace).`)
    }
    console.log(`Target schema exists (games=${count}); skipping DDL migrations.`)
    return
  }

  for (const entry of journal.entries ?? []) {
    const sqlText = fs.readFileSync(path.join(drizzleDir, `${entry.tag}.sql`), 'utf8')
    const statements = sqlText
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean)
    console.log(`Applying migration ${entry.tag} (${statements.length} statements)...`)
    for (const stmt of statements) {
      await dst.unsafe(stmt)
    }
  }
}

async function main() {
  const [srcVer] = await src`show server_version`
  const [dstVer] = await dst`show server_version`
  console.log(`Source Postgres: ${srcVer.server_version}`)
  console.log(`Target Postgres: ${dstVer.server_version}`)

  await applyMigrationsToTarget()

  const colMeta = await dst`
    select table_name, column_name, data_type
    from information_schema.columns
    where table_schema = 'public'
  `
  const jsonbCols = new Map()
  for (const row of colMeta) {
    if (row.data_type === 'jsonb' || row.data_type === 'json') {
      if (!jsonbCols.has(row.table_name)) jsonbCols.set(row.table_name, new Set())
      jsonbCols.get(row.table_name).add(row.column_name)
    }
  }

  if (force) {
    const reversed = [...TABLES_IN_ORDER].reverse().map((name) => `"${name}"`).join(', ')
    await dst.unsafe(`TRUNCATE TABLE ${reversed} RESTART IDENTITY CASCADE`)
  }

  const summary = []
  for (const table of TABLES_IN_ORDER) {
    const rows = await src.unsafe(`SELECT * FROM "${table}"`)
    if (rows.length === 0) {
      summary.push({ table, src: 0, dst: 0 })
      continue
    }
    const cols = Object.keys(rows[0])
    const jsonSet = jsonbCols.get(table) ?? new Set()
    const chunkSize = 200
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((row) => {
        const prepared = {}
        for (const col of cols) {
          const val = row[col]
          prepared[col] = jsonSet.has(col) && val != null ? dst.json(val) : val
        }
        return prepared
      })
      await dst`INSERT INTO ${dst(table)} ${dst(chunk, ...cols)}`
    }

    // Reset serial sequence if table has an `id` sequence.
    if (cols.includes('id')) {
      const [seqRow] = await dst`select pg_get_serial_sequence(${`public."${table}"`}, 'id') as seq`
      if (seqRow?.seq) {
        await dst.unsafe(
          `SELECT setval('${seqRow.seq}', COALESCE((SELECT MAX(id) FROM "${table}"), 1), (SELECT MAX(id) IS NOT NULL FROM "${table}"))`,
        )
      }
    }

    const [{ count: dstCount }] = await dst.unsafe(`SELECT count(*)::int AS count FROM "${table}"`)
    summary.push({ table, src: rows.length, dst: dstCount })
    console.log(`Copied ${table}: ${rows.length} -> ${dstCount}`)
  }

  const mismatches = summary.filter((row) => row.src !== row.dst)
  if (mismatches.length > 0) {
    throw new Error(`Row count mismatch: ${JSON.stringify(mismatches)}`)
  }
  console.log('Migration complete: all table row counts match.')
}

try {
  await main()
} finally {
  await src.end({ timeout: 5 })
  await dst.end({ timeout: 5 })
}
