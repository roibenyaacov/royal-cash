'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { calcSettlements, type SettlementTransfer } from '@/lib/calculations/settlement'
import { useLocale } from '@/lib/i18n/locale-context'
import { contactMailtoUrl } from '@/lib/contact'
import {
  APP_STORE_LIVE,
  APP_STORE_URL,
  BOARD,
  LIVE_START,
  PLAYERS,
  landingCopy,
  type LandingCopy,
} from './copy'
import s from './landing.module.css'

const BUY_IN = 50
const PLAYER = new Map(PLAYERS.map((p) => [p.id, p]))

function money(n: number) {
  return `₪${Math.abs(n).toLocaleString('en-US')}`
}

function signed(n: number) {
  if (n === 0) return '₪0'
  return `${n > 0 ? '+' : '−'}${money(n)}`
}

/** Delay for the n-th part of a section's entrance. */
function delay(n: number): CSSProperties {
  return { '--d': `${n * 80}ms` } as CSSProperties
}

/* ------------------------------------------------------------------ */
/* Entrances: parts of each section rise in once, as it comes into view. */
/* Content is visible without script; the hidden start state only       */
/* applies after the page marks itself ready.                           */
/* ------------------------------------------------------------------ */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const targets = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'))
    const below = targets.filter((t) => t.getBoundingClientRect().top > window.innerHeight * 0.9)
    below.forEach((t) => t.classList.add(s.waiting))
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add(s.shown)
            io.unobserve(e.target)
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    below.forEach((t) => io.observe(t))
    return () => io.disconnect()
  }, [root])
}

/* ------------------------------------------------------------------ */
/* Hero fragment: closing the table, for real.                          */
/* ------------------------------------------------------------------ */
function LiveSettle({ c, name }: { c: LandingCopy['live']; name: (id: string) => string }) {
  const [outs, setOuts] = useState(() => LIVE_START.map((p) => p.out))
  const changed = outs.some((o, i) => o !== LIVE_START[i].out)

  const totalIn = LIVE_START.reduce((a, p) => a + p.invested, 0)
  const totalOut = outs.reduce((a, o) => a + o, 0)
  const diff = totalOut - totalIn

  const transfers = useMemo<SettlementTransfer[]>(
    () =>
      diff === 0
        ? calcSettlements(LIVE_START.map((p, i) => ({ playerId: p.id, amount: outs[i] - p.invested })))
        : [],
    [outs, diff],
  )

  function step(i: number, by: number) {
    setOuts((prev) => prev.map((o, k) => (k === i ? Math.max(0, o + by) : o)))
  }

  return (
    <div data-ui className={s.live} aria-label={c.title}>
      <div className={s.liveHead}>
        <div>
          <p className={s.liveTitle}>{c.title}</p>
          <p className={s.liveSub}>{c.subtitle}</p>
        </div>
        {changed && (
          <button type="button" className={s.liveReset} onClick={() => setOuts(LIVE_START.map((p) => p.out))}>
            {c.reset}
          </button>
        )}
      </div>

      <ul className={s.liveRows}>
        {LIVE_START.map((p, i) => {
          const net = outs[i] - p.invested
          return (
            <li key={p.id} className={s.liveRow}>
              <Image src={PLAYER.get(p.id)!.sheep} alt="" width={36} height={36} className={s.avatar} />
              <div className={s.liveWho}>
                <span className={s.liveName}>{name(p.id)}</span>
                <span className={s.liveIn}>
                  {c.invested} {money(p.invested)} ·{' '}
                  <span className={net > 0 ? s.pos : net < 0 ? s.neg : undefined}>{signed(net)}</span>
                </span>
              </div>
              <div className={s.stepper}>
                <button type="button" aria-label={`${name(p.id)}: ${c.less}`} onClick={() => step(i, -10)} disabled={outs[i] === 0}>
                  −
                </button>
                <output aria-live="polite" key={outs[i]} className={s.tick}>
                  {money(outs[i])}
                </output>
                <button type="button" aria-label={`${name(p.id)}: ${c.more}`} onClick={() => step(i, 10)}>
                  +
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <div className={s.liveFoot}>
        <p className={s.liveLabel}>{c.transfers}</p>
        {diff === 0 ? (
          <>
            <ul className={s.transfers}>
              {transfers.map((t) => (
                <li key={`${t.from}-${t.to}`}>
                  <span>
                    {name(t.from)} <span className={s.muted}>{c.pays}</span> {name(t.to)}
                  </span>
                  <span className={s.gold}>{money(t.amount)}</span>
                </li>
              ))}
            </ul>
            <p className={s.liveStatus}>{c.balanced(transfers.length)}</p>
          </>
        ) : (
          <p className={s.liveWarn} role="status">
            {diff > 0 ? c.over(money(diff)) : c.under(money(diff))}
          </p>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* The board: tonight's table as rows.                                  */
/* ------------------------------------------------------------------ */
function Board({ c, name, transfers }: { c: LandingCopy['board']; name: (id: string) => string; transfers: SettlementTransfer[] }) {
  const [open, setOpen] = useState('omri')
  const { locale } = useLocale()

  function detail(id: string) {
    const out = transfers.filter((t) => t.from === id)
    const inn = transfers.filter((t) => t.to === id)
    const list = (ts: SettlementTransfer[], key: 'to' | 'from') =>
      ts.map((t) => `${name(t[key])} ${money(t.amount)}`).join(', ')
    if (locale === 'he') {
      if (out.length) return `משלם ל${list(out, 'to')}`
      if (inn.length) return `מקבל מ${list(inn, 'from')}`
      return 'יצא בדיוק עם מה שנכנס'
    }
    if (out.length) return `Pays ${list(out, 'to')}`
    if (inn.length) return `Gets ${list(inn, 'from')}`
    return 'Left with exactly what came in'
  }

  return (
    <ol data-ui className={s.board}>
      {BOARD.map((r, i) => {
        const invested = r.buyIns * BUY_IN
        const net = r.out - invested
        const isOpen = r.id === open
        return (
          <li key={r.id} className={isOpen ? s.rowOpen : s.row} data-reveal style={delay(i % 4)}>
            <button type="button" className={s.rowBtn} aria-expanded={isOpen} onClick={() => setOpen(r.id)}>
              <span className={s.rowName}>{name(r.id)}</span>
              <span className={s.rowFact}>{c.buyIns(r.buyIns)}</span>
              <span className={s.rowFact}>
                {c.invested} {money(invested)}
              </span>
              <span className={s.rowFact}>
                {c.cashOut} {money(r.out)}
              </span>
              <span className={net > 0 ? s.statusPos : net < 0 ? s.statusNeg : s.statusZero}>{signed(net)}</span>
            </button>
            {isOpen && (
              <div className={s.rowDetail}>
                <p>
                  {c.buyIns(r.buyIns)} · {c.invested} {money(invested)} · {c.cashOut} {money(r.out)}
                </p>
                <p>
                  {r.minutes[0]}–{r.minutes[1]} · {detail(r.id)}
                </p>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/* ------------------------------------------------------------------ */
/* How it works: the stage holds still while three statements pass.    */
/* ------------------------------------------------------------------ */
function HowStage({
  c,
  step,
  name,
  transfers,
  locale,
}: {
  c: LandingCopy['how']
  step: number
  name: (id: string) => string
  transfers: SettlementTransfer[]
  locale: 'he' | 'en'
}) {
  const seated = new Set(['roi', 'michael', 'block', 'omri', 'baba', 'arel'])
  const pot = BOARD.reduce((a, r) => a + r.buyIns * BUY_IN, 0)

  return (
    <div data-ui className={s.stage}>
      <div className={s.state} data-active={step === 0} aria-hidden={step !== 0}>
        <p className={s.sheetTitle}>{c.setup.title}</p>
        <label className={s.fieldLabel}>{c.setup.buyIn}</label>
        <div className={s.field}>
          <span>{BUY_IN}</span>
          <span className={s.muted}>₪</span>
        </div>
        <p className={s.fieldLabel}>{c.setup.players}</p>
        <div className={s.chips}>
          {PLAYERS.map((p) => (
            <span key={p.id} className={seated.has(p.id) ? s.chipOn : s.chip}>
              {locale === 'he' ? p.he : p.en}
            </span>
          ))}
        </div>
        <span className={s.sheetBtn}>{c.setup.open}</span>
      </div>

      <div className={s.state} data-active={step === 1} aria-hidden={step !== 1}>
        <div className={s.potBox}>
          <p className={s.potLabel}>{c.table.pot}</p>
          <p className={s.potValue}>{money(pot)}</p>
          <p className={s.potSub}>{c.table.active(BOARD.length)}</p>
        </div>
        <ul className={s.seats}>
          {BOARD.slice(0, 5).map((r, i) => (
            <li key={r.id} className={i === 0 ? s.seatHot : s.seat}>
              <Image src={PLAYER.get(r.id)!.sheep} alt="" width={32} height={32} className={s.avatar} />
              <span className={s.seatName}>{name(r.id)}</span>
              <span className={s.gold}>{money(r.buyIns * BUY_IN)}</span>
              <span className={s.seatStep}>
                <span>+</span>
                <span>{r.buyIns}</span>
                <span>−</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className={s.state} data-active={step === 2} aria-hidden={step !== 2}>
        <div className={s.chat}>
          <p className={s.chatHeader}>{c.chat.header}</p>
          <div className={s.bubble} dir={locale === 'he' ? 'rtl' : 'ltr'}>
            <p>{locale === 'he' ? 'Royal Cash - סיכום שולחן' : 'Royal Cash - table summary'}</p>
            <p>{c.chat.header}</p>
            <p aria-hidden>&nbsp;</p>
            {transfers.map((t) => (
              <p key={`${t.from}-${t.to}`}>
                {locale === 'he'
                  ? `${name(t.from)} מעביר ל${name(t.to)} ${t.amount}₪`
                  : `${name(t.from)} pays ${name(t.to)} ₪${t.amount}`}
              </p>
            ))}
            <p aria-hidden>&nbsp;</p>
            <p>{c.chat.closing}</p>
            <span className={s.chatTime}>{c.chat.time}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* The page.                                                            */
/* ------------------------------------------------------------------ */
export function Landing() {
  const { locale, setLocale } = useLocale()
  const c = landingCopy[locale]
  const root = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [faq, setFaq] = useState(0)
  const stepRefs = useRef<(HTMLDivElement | null)[]>([])

  useReveal(root)

  const name = (id: string) => {
    const p = PLAYER.get(id)!
    return locale === 'he' ? p.he : p.en
  }

  const boardTransfers = useMemo(
    () => calcSettlements(BOARD.map((r) => ({ playerId: r.id, amount: r.out - r.buyIns * BUY_IN }))),
    [],
  )

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step))
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    )
    stepRefs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <div ref={root} className={s.page}>
      <header className={s.nav}>
        <Link href="/" className={s.wordmark} aria-label="Royal Cash">
          <Image src="/icons/icon-192.png" alt="" width={32} height={32} className={s.mark} priority />
          <span>Royal Cash</span>
        </Link>
        <nav className={s.navLinks} aria-label={locale === 'he' ? 'ניווט' : 'Main'}>
          <a href="#how">{c.nav.how}</a>
          <a href="#inside">{c.nav.inside}</a>
          <a href="#faq">{c.nav.faq}</a>
          <button type="button" className={s.lang} onClick={() => setLocale(locale === 'he' ? 'en' : 'he')}>
            {c.nav.language}
          </button>
          <Link href="/login" className={s.btnSmall}>
            {c.nav.signIn}
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero ------------------------------------------------------- */}
        <section className={s.hero}>
          <h1 className={s.heroTitle}>
            <span className={s.first}>{c.hero.first}</span>{' '}
            <span className={s.second}>{c.hero.second}</span>
          </h1>
          <div className={s.heroFrame}>
            <LiveSettle c={c.live} name={name} />
          </div>
          <div className={s.heroFoot}>
            <p className={s.support}>{c.hero.support}</p>
            <div className={s.actions}>
              <Link href="/login" className={s.btn}>
                {c.hero.action}
              </Link>
              {APP_STORE_LIVE ? (
                <a href={APP_STORE_URL} className={s.textLink}>
                  {c.hero.appStore}
                </a>
              ) : (
                <span className={s.soon}>{c.hero.appStoreSoon}</span>
              )}
            </div>
          </div>
        </section>

        {/* Board ------------------------------------------------------ */}
        <section className={s.boardSection} aria-labelledby="board-h">
          <h2 id="board-h" className={s.h2} data-reveal>
            {c.board.heading}
          </h2>
          <Board c={c.board} name={name} transfers={boardTransfers} />
        </section>

        {/* How it works ---------------------------------------------- */}
        <section id="how" className={s.how} aria-labelledby="how-h">
          <div className={s.howText}>
            <h2 id="how-h" className={s.h2}>
              {c.how.heading}
            </h2>
            {c.how.steps.map((st, i) => (
              <div
                key={st.title}
                ref={(el) => {
                  stepRefs.current[i] = el
                }}
                data-step={i}
                className={step === i ? s.stepOn : s.step}
              >
                <p className={s.stepTitle}>{st.title}</p>
                <p className={s.stepBody}>{st.body}</p>
                <div className={s.stepStage} aria-hidden>
                  <HowStage c={c.how} step={i} name={name} transfers={boardTransfers} locale={locale} />
                </div>
              </div>
            ))}
          </div>
          <div className={s.howStage}>
            <HowStage c={c.how} step={step} name={name} transfers={boardTransfers} locale={locale} />
          </div>
        </section>

        {/* Inside ----------------------------------------------------- */}
        <section id="inside" className={s.inside} aria-labelledby="inside-h">
          <h2 id="inside-h" className={s.h2Sticky} data-reveal>
            {c.inside.heading}
          </h2>
          <div className={s.modules}>
            {c.inside.items.map((it) => (
              <article key={it.title} className={s.module}>
                <div className={s.panel} data-reveal style={delay(0)}>
                  <Image
                    src={it.image}
                    alt={it.alt}
                    width={923}
                    height={Math.round(923 / it.ratio)}
                    sizes="(max-width: 1100px) 92vw, 46vw"
                    className={s.panelImg}
                  />
                </div>
                <div className={s.moduleText}>
                  <h3 className={s.h3} data-reveal style={delay(1)}>
                    {it.title}
                  </h3>
                  {it.body.map((b, k) => (
                    <p key={k} className={s.moduleBody} data-reveal style={delay(2 + k)}>
                      {b}
                    </p>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* FAQ -------------------------------------------------------- */}
        <section id="faq" className={s.faq} aria-labelledby="faq-h">
          <div className={s.faqList}>
            <h2 id="faq-h" className={s.faqHeading}>
              {c.faq.heading}
            </h2>
            <ul>
              {c.faq.items.map((item, i) => (
                <li key={item.q} data-reveal style={delay(i)}>
                  <button
                    type="button"
                    className={faq === i ? s.qOn : s.q}
                    aria-expanded={faq === i}
                    aria-controls={`faq-a-${i}`}
                    onClick={() => setFaq(i)}
                    onMouseEnter={() => setFaq(i)}
                    onFocus={() => setFaq(i)}
                  >
                    <span className={s.dot} aria-hidden />
                    {item.q}
                  </button>
                  <p className={faq === i ? s.inlineAnswerOn : s.inlineAnswer}>{item.a}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className={s.answerPane}>
            <p id={`faq-a-${faq}`} key={faq} className={s.answer} aria-live="polite">
              {c.faq.items[faq].a}
            </p>
          </div>
        </section>

        {/* Call to action -------------------------------------------- */}
        <section className={s.cta} aria-labelledby="cta-h">
          <div className={s.tileSide}>
            <Image
              src="/landing/card-players.webp"
              alt={c.cta.paintingAlt}
              width={1400}
              height={1064}
              sizes="40vw"
              className={s.painting}
            />
          </div>
          <div className={s.tileMain}>
            <h2 id="cta-h" className={s.ctaHeading} data-reveal>
              {c.cta.heading}
            </h2>
            <p className={s.ctaBody} data-reveal style={delay(1)}>
              {c.cta.body}
            </p>
            <div data-reveal style={delay(2)}>
              <Link href="/login" className={s.btnDark}>
                {c.cta.action}
              </Link>
            </div>
          </div>
          <div className={s.tileFlat} aria-hidden />
        </section>
      </main>

      <footer className={s.footer}>
        <p className={s.footWhat}>Royal Cash · {c.footer.what}</p>
        <p className={s.footLinks}>
          <Link href="/legal/privacy">{c.footer.privacy}</Link>
          <Link href="/legal/terms">{c.footer.terms}</Link>
          <a href={contactMailtoUrl('Royal Cash')}>{c.footer.contact}</a>
        </p>
        <p className={s.footYear}>© {new Date().getFullYear()} Royal Cash</p>
        <p className={s.credit}>{c.footer.credit}</p>
      </footer>
    </div>
  )
}
