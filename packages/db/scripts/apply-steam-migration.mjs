import fs from 'node:fs'
import postgres from 'postgres'

const env = fs.readFileSync(new URL('../../../.env', import.meta.url), 'utf8')
const match = env.match(/^DATABASE_URL="([^"]+)"/m) || env.match(/^DATABASE_URL=(.+)$/m)
if (!match) throw new Error('DATABASE_URL missing')
const sql = postgres(match[1], { max: 1, prepare: false, fetch_types: false, ssl: 'require' })
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS steam_app_id integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS current_players integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS steam_synced_at timestamptz`
await sql`CREATE UNIQUE INDEX IF NOT EXISTS games_steam_app_id_unique ON games (steam_app_id)`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS aliases jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS release_date text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS coming_soon boolean`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS developers jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS publishers jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS icon_url text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS cover_url text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS background_url text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS screenshots jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS movies jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS is_free boolean`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS price jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS required_age integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS controller_support text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS supported_platforms jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS website text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS support_url text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS support_email text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS metacritic_score integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS metacritic_url text`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS steam_recommendations integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS achievements_count integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS dlc_count integer`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS steam_categories jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS steam_genres jsonb NOT NULL DEFAULT '[]'::jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS system_requirements jsonb`
await sql`ALTER TABLE games ADD COLUMN IF NOT EXISTS content_descriptors jsonb`
await sql`ALTER TABLE game_localizations ADD COLUMN IF NOT EXISTS supported_languages text`
const cols = await sql`select column_name from information_schema.columns where table_name = 'games' and column_name in ('steam_app_id','current_players','steam_synced_at') order by column_name`
const [{ games }] = await sql`select count(*)::int as games from games`
console.log('columns', cols.map((c) => c.column_name).join(','))
console.log('games', games)
await sql.end({ timeout: 5 })
