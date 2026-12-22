import type { Game, GameResult } from '@/lib/domain/types'
import type { SettlementTransfer } from './settlement'
import { DOWNLOAD_PAGE_URL } from '@/lib/app-store'

const CURRENCY_SYMBOLS: Record<string, string> = { ILS: '₪', USD: '$', EUR: '€' }

/** Force RTL display for the table name line in WhatsApp (mixed Hebrew/Latin/numbers). */
// WhatsApp picks each line's direction from its first letter, so a line
// that opens with an English name ("Dvir מעביר לYuval 150₪") flips to
// left-to-right and scrambles. An invisible right-to-left mark (RLM) at the
// start of every line keeps it Hebrew, and one after each name stops an
// English name from pulling the amount next to it into its own run.
const RLM = '\u200F'

const isHebrew = (text: string) => /^[\u0590-\u05FF]/.test(text.trim())

/** A name followed by an RLM, so what comes after it stays right-to-left. */
export const rtlName = (name: string) => `${name}${RLM}`

/** One line per transfer, or one that says there are none. */
export function transferLines(
  settlements: SettlementTransfer[],
  playerNames: Map<string, string>,
  symbol: string,
): string[] {
  if (settlements.length === 0) return ['קיזוזים: אין']
  return settlements.map((s) => {
    const from = playerNames.get(s.from) ?? s.from
    const to = playerNames.get(s.to) ?? s.to
    // "ל-Yuval" reads as a name; "לYuval" reads as one strange word.
    const toPrefix = isHebrew(to) ? 'ל' : 'ל-'
    return `${rtlName(from)} מעביר ${toPrefix}${rtlName(to)}: ${s.amount}${symbol}`
  })
}

// Every summary lands in a group chat full of people who might want the
// app for their own game: the last line says where to get it.
export const SHARE_FOOTER = [
  '',
  'נתראה בערב הבא !',
  '',
  'ערב טוב נסגר עם רויאל קאש.',
  `להורדה: ${DOWNLOAD_PAGE_URL}`,
]

/** Joins the lines so that WhatsApp shows each of them right to left. */
export const rtlMessage = (lines: string[]) =>
  lines.map((line) => (line ? RLM + line : line)).join('\n')

export const currencySymbol = (currency: Game['currency']) => CURRENCY_SYMBOLS[currency] ?? '₪'

export function generateWhatsAppSettlementText(
  game: Pick<Game, 'name' | 'currency'>,
  settlements: SettlementTransfer[],
  playerNames: Map<string, string>,
): string {
  return rtlMessage([
    'סיכום שולחן – Royal Cash',
    rtlName(game.name),
    '',
    ...transferLines(settlements, playerNames, currencySymbol(game.currency)),
    ...SHARE_FOOTER,
  ])
}

type PlayerNameMap = Map<string, string>

export function generateSummaryText(
  game: Pick<Game, 'name'>,
  results: GameResult[],
  settlements: SettlementTransfer[],
  playerNames: PlayerNameMap,
  locale: 'he' | 'en' = 'he',
): string {
  if (locale === 'he') return generateHebrew(game, results, settlements, playerNames)
  return generateEnglish(game, results, settlements, playerNames)
}

function formatBalance(amount: number): string {
  return amount >= 0 ? `+${amount}` : `${amount}`
}

function name(id: string, names: PlayerNameMap): string {
  return names.get(id) ?? id
}

function generateHebrew(
  game: Pick<Game, 'name'>,
  results: GameResult[],
  settlements: SettlementTransfer[],
  names: PlayerNameMap,
): string {
  const lines: string[] = [
    `סיכום Royal Cash`,
    `משחק: ${game.name}`,
    '',
    'תוצאות:',
  ]

  const sorted = [...results].sort((a, b) => b.final_balance - a.final_balance)
  for (const r of sorted) {
    lines.push(`${name(r.player_id, names)}: ${formatBalance(r.final_balance)}`)
  }

  if (settlements.length > 0) {
    lines.push('', 'קיזוזים:')
    for (const s of settlements) {
      lines.push(`${name(s.from, names)} משלם/ת ל${name(s.to, names)}: ${s.amount}`)
    }
  }

  return lines.join('\n')
}

function generateEnglish(
  game: Pick<Game, 'name'>,
  results: GameResult[],
  settlements: SettlementTransfer[],
  names: PlayerNameMap,
): string {
  const lines: string[] = [
    'Royal Cash Summary',
    `Game: ${game.name}`,
    '',
    'Results:',
  ]

  const sorted = [...results].sort((a, b) => b.final_balance - a.final_balance)
  for (const r of sorted) {
    lines.push(`${name(r.player_id, names)}: ${formatBalance(r.final_balance)}`)
  }

  if (settlements.length > 0) {
    lines.push('', 'Settlements:')
    for (const s of settlements) {
      lines.push(`${name(s.from, names)} → ${name(s.to, names)}: ${s.amount}`)
    }
  }

  return lines.join('\n')
}
