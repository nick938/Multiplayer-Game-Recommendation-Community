const USER_AGENT = 'CoopFinderSteamSync/1.0 (catalog import; contact via site)'

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

export async function fetchText(url: string, attempts = 8): Promise<string> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json,text/html;q=0.9,*/*;q=0.8' },
        signal: AbortSignal.timeout(25_000),
      })
      if (response.status === 429 || response.status >= 500) {
        await sleep(Math.min(1000 * (attempt + 1) * 2, 12000))
        continue
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`)
      }
      return await response.text()
    } catch (error) {
      lastError = error
      await sleep(Math.min(1000 * (attempt + 1) * 2, 12000))
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`)
}

export async function fetchJson<T>(url: string, attempts = 8): Promise<T> {
  const text = await fetchText(url, attempts)
  return JSON.parse(text) as T
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function run(): Promise<void> {
    while (next < items.length) {
      const index = next++
      results[index] = await worker(items[index]!, index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()))
  return results
}
