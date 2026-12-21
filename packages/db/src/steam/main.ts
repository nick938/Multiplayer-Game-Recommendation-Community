import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDb } from '../client'
import { syncSteamCatalog } from './sync'

function loadRootEnv(): void {
  if (process.env.DATABASE_URL) return
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^DATABASE_URL=(.*)$/)
    if (!match) continue
    process.env.DATABASE_URL = match[1]!.trim().replace(/^"|"$/g, '')
  }
}

loadRootEnv()

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required to sync Steam games into the target database.')
  process.exit(1)
}

const handle = await createDb()
try {
  const result = await syncSteamCatalog(handle.db)
  console.log(JSON.stringify(result))
} finally {
  await handle.close()
}
