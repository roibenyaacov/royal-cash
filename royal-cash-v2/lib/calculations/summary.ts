import type { Game, GameResult } from '@/lib/domain/types'
import type { Locale } from '@/lib/i18n/types'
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
// The same, for a message in English with Hebrew names in it.
const LRM = '\u200E'
const mark = (locale: Locale) => (locale === 'en' ? LRM : RLM)

const isHebrew = (text: string) => /^[\u0590-\u05FF]/.test(text.trim())

/** A name followed by a mark, so what comes after it keeps the message's direction. */
export const markedName = (name: string, locale: Locale = 'he') => `${name}${mark(locale)}`

/** One line per transfer, or one that says there are none. */
export function transferLines(
  settlements: SettlementTransfer[],
  playerNames: Map<string, string>,
  symbol: string,
  locale: Locale = 'he',
): string[] {
  if (settlements.length === 0) return [locale === 'en' ? 'Transfers: none' : 'קיזוזים: אין']
  return settlements.map((s) => {
    const from = playerNames.get(s.from) ?? s.from
    const to = playerNames.get(s.to) ?? s.to
    if (locale === 'en') {
      return `${markedName(from, locale)} pays ${markedName(to, locale)}: ${symbol}${s.amount}`
    }
    // "ל-Yuval" reads as a name; "לYuval" reads as one strange word.
    const toPrefix = isHebrew(to) ? 'ל' : 'ל-'
    return `${markedName(from)} מעביר ${toPrefix}${markedName(to)}: ${s.amount}${symbol}`
  })
}

// Every summary lands in a group chat full of people who might want the
// app for their own game: the last line says where to get it.
export const shareFooter = (locale: Locale = 'he'): string[] =>
  locale === 'en'
    ? [
        '',
        'See you next time!',
        '',
        'A good night, settled with Royal Cash.',
        `Get it: ${DOWNLOAD_PAGE_URL}`,
      ]
    : [
        '',
        'נתראה בערב הבא !',
        '',
        'ערב טוב נסגר עם רויאל קאש.',
        `להורדה: ${DOWNLOAD_PAGE_URL}`,
      ]

/** Joins the lines so that WhatsApp shows each of them in the message's direction. */
export const shareMessage = (lines: string[], locale: Locale = 'he') =>
  lines.map((line) => (line ? mark(locale) + line : line)).join('\n')

/** "150₪" in Hebrew, "₪150" in English. */
export const shareAmount = (n: number, symbol: string, locale: Locale = 'he') =>
  locale === 'en' ? `${symbol}${n}` : `${n}${symbol}`

export const currencySymbol = (currency: Game['currency']) => CURRENCY_SYMBOLS[currency] ?? '₪'

export function generateWhatsAppSettlementText(
  game: Pick<Game, 'name' | 'currency'>,
  settlements: SettlementTransfer[],
  playerNames: Map<string, string>,
  locale: Locale = 'he',
): string {
  return shareMessage([
    locale === 'en' ? 'Table summary – Royal Cash' : 'סיכום שולחן – Royal Cash',
    markedName(game.name, locale),
    '',
    ...transferLines(settlements, playerNames, currencySymbol(game.currency), locale),
    ...shareFooter(locale),
  ], locale)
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
