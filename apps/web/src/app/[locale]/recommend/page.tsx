import { getTranslations } from 'next-intl/server'
import { FinderForm } from '@/components/finder-form'
import { buildPageMetadata } from '@/lib/seo'
import type { Metadata } from 'next'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const seo = await getTranslations({ locale, namespace: 'seo' })
  return buildPageMetadata({
    locale,
    pathname: '/recommend',
    title: seo('recommendTitle'),
    description: seo('recommendDescription'),
  })
}

export default async function RecommendPage() {
  const t = await getTranslations('finder')

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <header>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="mt-1 text-zinc-400">{t('subtitle')}</p>
      </header>
      <FinderForm />
    </div>
  )
}
