import createProxy from 'next-intl/middleware'
import type { NextRequest } from 'next/server'
import { routing } from './i18n/routing'

const intlProxy = createProxy(routing)

const PUBLIC_CATALOG_PATH = /^\/(?:(?:en|zh-hans|zh-hant|ja|ko)(?:\/(?:games|compare)?)?|games|compare)\/?$/

/**
 * next-intl locale negotiation runs as a Next 16 proxy
 * (the renamed middleware convention). Public catalog routes also carry short
 * CDN cache headers so Cloudflare edge PoPs (e.g. HKG) serve repeat views directly.
 */
export default function proxy(request: NextRequest) {
  const response = intlProxy(request)
  if (
    request.method === 'GET' &&
    response.status >= 200 &&
    response.status < 300 &&
    PUBLIC_CATALOG_PATH.test(request.nextUrl.pathname)
  ) {
    response.headers.set('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=300')
  }
  return response
}

export const config = {
  // Skip API routes, Next internals and static files.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
}
