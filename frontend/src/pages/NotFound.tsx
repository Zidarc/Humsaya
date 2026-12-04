import { ArrowLeft, Mic } from 'lucide-react'
import { Avatar } from '../components/Avatar'
import { Smudge } from '../components/Smudge'
import { TopBar } from '../components/ui'
import { useLang } from '../i18n'

export default function NotFound() {
  const { t } = useLang()
  return (
    <div className="relative isolate min-h-dvh flex flex-col">
      <Smudge />
      <TopBar />
      <main className="flex-1 grid place-items-center px-4 pb-16">
        <section className="on-night relative overflow-hidden rounded-[var(--radius-lg)] bg-night max-w-[560px] w-full p-8 flex flex-col items-center text-center gap-4">
          <div aria-hidden className="absolute inset-0 jaali jaali-fade" />
          <p aria-hidden className="relative num font-bold text-[88px] leading-none text-pink">404</p>
          <Avatar mood="thinking" size={72} onDark className="relative" />
          <h1 className="relative t-2xl font-bold">{t('notFoundTitle')}</h1>
          <p className="relative t-base text-on-night-muted max-w-[40ch]">{t('notFoundBody')}</p>
          <div className="relative flex flex-wrap justify-center gap-3 mt-2">
            <a href="/" className="min-h-12 px-5 rounded-full bg-accent-bright text-ink t-base font-bold inline-flex items-center gap-2 hover:brightness-105">
              <Mic className="w-5 h-5" aria-hidden />{t('askHamna')}
            </a>
            <a href="/sources" className="min-h-12 px-5 rounded-full border border-on-night-muted/40 t-base font-bold inline-flex items-center gap-2 hover:bg-night-2">
              {t('officialSites')}<ArrowLeft className="w-5 h-5 ltr:rotate-180" aria-hidden />
            </a>
          </div>
        </section>
      </main>
    </div>
  )
}
