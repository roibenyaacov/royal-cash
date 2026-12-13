'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { evaluate7, RANKS, SUITS, makeCard, cardRank, cardSuit } from '@/lib/poker/evaluator'
import { PLAYERS, type LandingCopy } from './copy'
import s from './landing.module.css'

const PLAYER = new Map(PLAYERS.map((p) => [p.id, p]))

function money(n: number) {
  const v = Math.round(Math.abs(n) * 10) / 10
  return `₪${v.toLocaleString('en-US')}`
}

function Avatar({ id, size = 28 }: { id: string; size?: number }) {
  return <Image src={PLAYER.get(id)!.sheep} alt="" width={size} height={size} className={s.fAvatar} />
}

/* ------------------------------------------------------------------ */
/* New table: pick the buy-in and who plays, then open it.              */
/* ------------------------------------------------------------------ */
const SETUP_IDS = ['roi', 'michael', 'block', 'omri', 'baba', 'yona', 'arel', 'alon']

export function NewTable({ c, name }: { c: LandingCopy['how']['setup']; name: (id: string) => string }) {
  const [buyIn, setBuyIn] = useState(50)
  const [seated, setSeated] = useState<string[]>(['roi', 'michael', 'block', 'omri', 'baba', 'arel'])
  const [open, setOpen] = useState(false)

  function toggle(id: string) {
    setSeated((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  if (open) {
    return (
      <div className={s.opened}>
        <span className={s.openedMark} aria-hidden>
          ✓ {/* taste-skill-ignore: emoji the owner asked for */}
        </span>
        <p className={s.openedText}>{c.opened(seated.length, money(buyIn))}</p>
        <div className={s.openedFaces}>
          {seated.map((id) => (
            <Avatar key={id} id={id} size={36} />
          ))}
        </div>
        <Link href="/login" className={s.sheetBtn}>
          {c.continue}
        </Link>
        <button type="button" className={s.ghostBtn} onClick={() => setOpen(false)}>
          {c.edit}
        </button>
      </div>
    )
  }

  return (
    <>
      <p className={s.sheetTitle}>{c.title}</p>
      <p className={s.fieldLabel}>{c.buyIn}</p>
      <div className={s.stepField}>
        <button type="button" aria-label={c.less} onClick={() => setBuyIn((b) => Math.max(10, b - 10))}>
          −
        </button>
        <span key={buyIn} className={s.tick}>
          {money(buyIn)}
        </span>
        <button type="button" aria-label={c.more} onClick={() => setBuyIn((b) => Math.min(1000, b + 10))}>
          +
        </button>
      </div>
      <p className={s.fieldLabel}>{c.players}</p>
      <div className={s.chips}>
        {SETUP_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={seated.includes(id)}
            className={seated.includes(id) ? s.chipOn : s.chip}
            onClick={() => toggle(id)}
          >
            {name(id)}
          </button>
        ))}
      </div>
      <button type="button" className={s.sheetBtn} disabled={seated.length < 2} onClick={() => setOpen(true)}>
        {seated.length < 2 ? c.needTwo : c.open}
      </button>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Expense: what was ordered, who paid, who shared it.                  */
/* ------------------------------------------------------------------ */
const EXPENSE_IDS = ['roi', 'michael', 'block', 'omri', 'baba']

export function ExpenseSplit({ c, name }: { c: LandingCopy['expense']; name: (id: string) => string }) {
  const [item, setItem] = useState(0)
  const [payer, setPayer] = useState('roi')
  const [shared, setShared] = useState<string[]>(EXPENSE_IDS)
  const amount = c.items[item].amount
  const each = shared.length ? amount / shared.length : 0
  const owing = shared.filter((id) => id !== payer)

  return (
    <div data-ui className={s.fPanel} aria-label={c.label}>
      <p className={s.fLabel}>{c.what}</p>
      <div className={s.orderRow}>
        {c.items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            aria-pressed={i === item}
            className={i === item ? s.orderOn : s.order}
            onClick={() => setItem(i)}
          >
            <span className={s.orderEmoji} aria-hidden>
              {it.emoji}
            </span>
            <span>{it.name}</span>
            <span className={s.orderAmt}>{money(it.amount)}</span>
          </button>
        ))}
      </div>

      <p className={s.fLabel}>{c.paid}</p>
      <div className={s.faceRow} role="radiogroup" aria-label={c.paid}>
        {EXPENSE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === payer}
            className={id === payer ? s.faceOn : s.face}
            onClick={() => setPayer(id)}
          >
            <Avatar id={id} size={40} />
            <span>{name(id)}</span>
          </button>
        ))}
      </div>

      <p className={s.fLabel}>{c.shared}</p>
      <div className={s.chips}>
        {EXPENSE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={shared.includes(id)}
            className={shared.includes(id) ? s.chipOn : s.chip}
            onClick={() => setShared((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
          >
            {name(id)}
          </button>
        ))}
      </div>

      <div className={s.splitResult} aria-live="polite">
        {shared.length === 0 ? (
          <p className={s.fMuted}>{c.pickSomeone}</p>
        ) : (
          <>
            <p className={s.eachLine} key={`${item}-${shared.length}`}>
              {c.items[item].emoji} {c.each(money(each))}
            </p>
            <ul className={s.oweList}>
              {owing.map((id) => (
                <li key={id}>
                  <Avatar id={id} size={22} />
                  <span>
                    <b>{name(id)}</b> {c.owes}
                    {c.owes.endsWith('ל') ? '' : ' '}
                    <b>{name(payer)}</b>
                  </span>
                  <span className={s.gold}>{money(each)}</span>
                </li>
              ))}
            </ul>
            <p className={s.fNote}>{c.nets}</p>
          </>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Graph: one player's running profit, by range.                        */
/* ------------------------------------------------------------------ */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const GAMES: number[] = (() => {
  const r = seeded(11)
  return Array.from({ length: 64 }, () => Math.round(((r() - 0.42) * 520) / 10) * 10)
})()
const RANGE_GAMES = [5, 14, 36, 64]

export function ProfitGraph({ c }: { c: LandingCopy['graph'] }) {
  const [range, setRange] = useState(1)
  const [hover, setHover] = useState<number | null>(null)
  const games = GAMES.slice(-RANGE_GAMES[range])
  const points = games.reduce<number[]>((acc, g) => [...acc, (acc.at(-1) ?? 0) + g], [0])

  const W = 400
  const H = 190
  const PAD = 12
  const min = Math.min(0, ...points)
  const max = Math.max(0, ...points)
  const x = (i: number) => PAD + (i / (points.length - 1)) * (W - PAD * 2)
  const y = (v: number) => PAD + (1 - (v - min) / (max - min || 1)) * (H - PAD * 2)
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(min).toFixed(1)} L${x(0).toFixed(1)},${y(min).toFixed(1)} Z`

  const net = points.at(-1)!
  const wins = games.filter((g) => g > 0).length
  const best = Math.max(...games)
  const shown = hover ?? points.length - 1

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const rel = ((e.clientX - box.left) / box.width) * W
    const i = Math.round(((rel - PAD) / (W - PAD * 2)) * (points.length - 1))
    setHover(Math.max(0, Math.min(points.length - 1, i)))
  }

  return (
    <div data-ui className={s.fPanel} aria-label={c.label}>
      <div className={s.rangeTabs} role="group" aria-label={c.label}>
        {c.ranges.map((r, i) => (
          <button
            key={r}
            type="button"
            aria-pressed={i === range}
            className={i === range ? s.rangeOn : s.range}
            onClick={() => {
              setRange(i)
              setHover(null)
            }}
          >
            {r}
          </button>
        ))}
      </div>

      <p className={s.graphValue} dir="ltr">
        <span className={points[shown] >= 0 ? s.up : s.down}>
          {points[shown] >= 0 ? '+' : '−'}
          {money(points[shown])}
        </span>
        <span className={s.fMuted}>{c.games(shown)}</span>
      </p>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.graph}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${c.net} ${money(net)}`}
      >
        <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} className={s.zero} />
        <path d={area} className={s.area} key={`a${range}`} />
        <path d={line} className={s.line} pathLength={1} key={`l${range}`} />
        <circle cx={x(shown)} cy={y(points[shown])} r={5} className={s.dot} />
      </svg>

      <dl className={s.stats}>
        <div>
          <dt>{c.net}</dt>
          <dd className={net >= 0 ? s.up : s.down}>
            <span dir="ltr">
              {net >= 0 ? '+' : '−'}
              {money(net)}
            </span>
          </dd>
        </div>
        <div>
          <dt>{c.winRate}</dt>
          <dd>{Math.round((wins / games.length) * 100)}%</dd>
        </div>
        <div>
          <dt>{c.best}</dt>
          <dd className={s.up}>
            <span dir="ltr">+{money(best)}</span>
          </dd>
        </div>
      </dl>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Odds: two hands, open the board, equity follows.                     */
/* Exact count once the flop is out; a fixed-seed sample before it, so  */
/* the server and the browser agree on the numbers.                     */
/* ------------------------------------------------------------------ */
function card(rank: string, suit: number) {
  return makeCard(RANKS.indexOf(rank), suit)
}
const MATCHUPS: { hero: number[]; villain: number[] }[] = [
  { hero: [card('A', 3), card('A', 2)], villain: [card('K', 3), card('K', 1)] },
  { hero: [card('A', 2), card('K', 2)], villain: [card('Q', 0), card('Q', 1)] },
  { hero: [card('7', 2), card('6', 2)], villain: [card('A', 0), card('K', 1)] },
  { hero: [card('J', 3), card('J', 1)], villain: [card('A', 2), card('Q', 2)] },
]

function combos(arr: number[], k: number): number[][] {
  if (k === 0) return [[]]
  const out: number[][] = []
  arr.forEach((v, i) => {
    for (const rest of combos(arr.slice(i + 1), k - 1)) out.push([v, ...rest])
  })
  return out
}

function equity(hero: number[], villain: number[], board: number[]) {
  const known = new Set([...hero, ...villain, ...board])
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !known.has(c))
  const need = 5 - board.length
  let w = 0
  let t = 0
  let n = 0
  const score = (rest: number[]) => {
    const b = [...board, ...rest]
    const h = evaluate7([...hero, ...b])
    const v = evaluate7([...villain, ...b])
    if (h > v) w++
    else if (h === v) t++
    n++
  }
  if (need <= 2) {
    for (const rest of combos(deck, need)) score(rest)
  } else {
    const r = seeded(hero[0] * 53 + villain[0])
    for (let i = 0; i < 6000; i++) {
      const d = [...deck]
      for (let j = 0; j < need; j++) {
        const k = j + Math.floor(r() * (d.length - j))
        ;[d[j], d[k]] = [d[k], d[j]]
      }
      score(d.slice(0, need))
    }
  }
  return { win: w / n, tie: t / n, lose: (n - w - t) / n }
}

function Card({ c, small }: { c: number | null; small?: boolean }) {
  if (c === null) return <span className={small ? s.cardEmptySm : s.cardEmpty} />
  const suit = cardSuit(c)
  const red = suit === 1 || suit === 2
  return (
    <span className={`${small ? s.cardSm : s.card} ${red ? s.red : ''}`} key={c}>
      <b>{RANKS[cardRank(c)]}</b>
      <i>{SUITS[suit]}</i>
    </span>
  )
}

function handName(h: number[]) {
  const [a, b] = h
  const ra = RANKS[cardRank(a)]
  const rb = RANKS[cardRank(b)]
  if (ra === rb) return ra + rb
  return ra + rb + (cardSuit(a) === cardSuit(b) ? 's' : 'o')
}

export function OddsLab({ c }: { c: LandingCopy['odds'] }) {
  const [m, setM] = useState(0)
  const [board, setBoard] = useState<number[]>([])
  const { hero, villain } = MATCHUPS[m]
  const eq = useMemo(() => equity(hero, villain, board), [hero, villain, board])
  const street = board.length === 0 ? 0 : board.length - 2

  function deal() {
    const known = new Set([...hero, ...villain, ...board])
    const deck = Array.from({ length: 52 }, (_, i) => i).filter((x) => !known.has(x))
    const n = board.length === 0 ? 3 : 1
    const next = [...board]
    for (let i = 0; i < n; i++) {
      const k = Math.floor(Math.random() * deck.length)
      next.push(deck.splice(k, 1)[0])
    }
    setBoard(next)
  }

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`

  return (
    <div data-ui className={s.fPanel} aria-label={c.label}>
      <p className={s.fLabel}>{c.matchups}</p>
      <div className={s.rangeTabs} role="group" aria-label={c.matchups} dir="ltr">
        {MATCHUPS.map((mu, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={i === m}
            className={i === m ? s.rangeOn : s.range}
            onClick={() => {
              setM(i)
              setBoard([])
            }}
          >
            {handName(mu.hero)} vs {handName(mu.villain)}
          </button>
        ))}
      </div>

      <div className={s.hands}>
        <div>
          <p className={s.fLabel}>{c.you}</p>
          <div className={s.cards} dir="ltr">
            {hero.map((x) => (
              <Card key={x} c={x} />
            ))}
          </div>
        </div>
        <div>
          <p className={s.fLabel}>{c.them}</p>
          <div className={s.cards} dir="ltr">
            {villain.map((x) => (
              <Card key={x} c={x} />
            ))}
          </div>
        </div>
      </div>

      <p className={s.fLabel}>{c.board}</p>
      <div className={s.boardRow} dir="ltr">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={board[i] ?? `e${i}`} c={board[i] ?? null} small />
        ))}
      </div>

      <div className={s.eqBar} dir="ltr" aria-hidden>
        <span className={s.eqWin} style={{ width: pct(eq.win) }} />
        <span className={s.eqTie} style={{ width: pct(eq.tie) }} />
        <span className={s.eqLose} style={{ width: pct(eq.lose) }} />
      </div>
      <dl className={s.stats} aria-live="polite">
        <div>
          <dt>{c.win}</dt>
          <dd className={s.up}>{pct(eq.win)}</dd>
        </div>
        <div>
          <dt>{c.tie}</dt>
          <dd>{pct(eq.tie)}</dd>
        </div>
        <div>
          <dt>{c.lose}</dt>
          <dd className={s.down}>{pct(eq.lose)}</dd>
        </div>
      </dl>

      <div className={s.oddsActions}>
        {board.length < 5 ? (
          <button type="button" className={s.sheetBtn} onClick={deal}>
            {c.deal[street]}
          </button>
        ) : (
          <button type="button" className={s.sheetBtn} onClick={() => setBoard([])}>
            {c.reset}
          </button>
        )}
      </div>
    </div>
  )
}
