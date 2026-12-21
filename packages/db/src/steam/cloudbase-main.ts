import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDb } from '../client'
import { syncCatalogToCloudBase, type CloudBaseScope } from './cloudbase-sync'

function loadRootEnv(): void {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/)
    if (!match) continue
    const key = match[1]!
    if (process.env[key]) continue
    process.env[key] = match[2]!.trim().replace(/^"|"$/g, '')
  }
}

loadRootEnv()

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required to export Steam games from Postgres.')
  process.exit(1)
}

const dryRun = process.argv.includes('--dry-run')
const scope: CloudBaseScope = process.env.TCB_SCOPE === 'development' ? 'development' : 'production'
const forceUpdate = process.env.TCB_FORCE_UPDATE === '1'

const handle = await createDb()
try {
  const result = await syncCatalogToCloudBase(handle.db, { scope, dryRun, forceUpdate })
  console.log(JSON.stringify(result))
} finally {
  await handle.close()
}
