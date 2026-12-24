import { NextIntlClientProvider, hasLocale } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { routing } from '@/i18n/routing'
import { Header } from '@/components/header'
import { getRuntimeConfig } from '@mgc/config'
import {
  DEFAULT_OG_IMAGE,
  buildAlternates,
  getGoogleSiteVerification,
  getSiteUrl,
  toHtmlLang,
  toOgLocale,
} from '@/lib/seo'
import type { Metadata } from 'next'
import '../globals.css'

interface Props {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'app' })
  const seo = await getTranslations({ locale, namespace: 'seo' })
  const siteUrl = getSiteUrl()
  const googleVerification = getGoogleSiteVerification()
  const title = seo('homeTitle')
  const description = seo('homeDescription')

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: title,
      template: `%s | ${t('name')}`,
    },
    description,
    applicationName: t('name'),
    alternates: buildAlternates(locale, '/'),
    openGraph: {
      type: 'website',
      siteName: t('name'),
      title,
      description,
      locale: toOgLocale(locale),
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          width: 1200,
          height: 630,
          type: 'image/png',
          alt: t('name'),
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    ...(googleVerification ? { verification: { google: googleVerification } } : {}),
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '48x48 32x32 16x16' },
        { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  }
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('footer')
  const { region, features } = getRuntimeConfig()

  return (
    <html lang={toHtmlLang(locale)}>
      <head>
        <link rel="dns-prefetch" href="https://shared.fastly.steamstatic.com" />
        <link rel="preconnect" href="https://shared.fastly.steamstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          <Header />
          <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
          <footer className="mt-16 border-t border-white/10 py-8 text-center text-xs text-zinc-500">
            <p>{t('note')}</p>
            {region === 'cn' && !features.ugc && <p className="mt-1">{t('ugcClosed')}</p>}
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
