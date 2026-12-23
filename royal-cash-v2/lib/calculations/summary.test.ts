import { describe, it, expect } from 'vitest'
import { generateSummaryText, generateWhatsAppSettlementText } from './summary'
import { eveningText } from './evening'
import type { GameResult } from '@/lib/domain/types'

const makeResult = (playerId: string, finalBalance: number): GameResult => ({
  id: crypto.randomUUID(),
  game_id: 'g1',
  player_id: playerId,
  total_buy_in: 0,
  cash_out: 0,
  game_net: 0,
  expense_credit: 0,
  expense_debt: 0,
  final_balance: finalBalance,
  created_at: '',
})

const names = new Map([
  ['roi', 'רועי'],
  ['tamar', 'תמר'],
  ['amit', 'עמית'],
])

describe('generateSummaryText', () => {
  it('generates Hebrew summary matching PRD format', () => {
    const results = [
      makeResult('roi', 150),
      makeResult('tamar', -100),
      makeResult('amit', -50),
    ]
    const settlements = [
      { from: 'tamar', to: 'roi', amount: 100 },
      { from: 'amit', to: 'roi', amount: 50 },
    ]

    const text = generateSummaryText(
      { name: 'שישי בערב' },
      results,
      settlements,
      names,
      'he',
    )

    expect(text).toContain('סיכום Royal Cash')
    expect(text).toContain('משחק: שישי בערב')
    expect(text).toContain('רועי: +150')
    expect(text).toContain('תמר: -100')
    expect(text).toContain('עמית: -50')
    expect(text).toContain('קיזוזים:')
    expect(text).toContain('תמר משלם/ת לרועי: 100')
    expect(text).toContain('עמית משלם/ת לרועי: 50')
  })

  it('generates English summary', () => {
    const results = [
      makeResult('roi', 150),
      makeResult('tamar', -100),
    ]
    const settlements = [
      { from: 'tamar', to: 'roi', amount: 100 },
    ]
    const enNames = new Map([
      ['roi', 'Roi'],
      ['tamar', 'Tamar'],
    ])

    const text = generateSummaryText(
      { name: 'Friday Night' },
      results,
      settlements,
      enNames,
      'en',
    )

    expect(text).toContain('Royal Cash Summary')
    expect(text).toContain('Game: Friday Night')
    expect(text).toContain('Roi: +150')
    expect(text).toContain('Tamar → Roi: 100')
  })

  it('formats WhatsApp settlement with RTL game name and closing line', () => {
    const text = generateWhatsAppSettlementText(
      { name: 'שישי בערב', currency: 'ILS' },
      [{ from: 'tamar', to: 'roi', amount: 100 }],
      names,
    )

    expect(text).toContain('תמר\u200F מעביר לרועי\u200F: 100₪')
    expect(text).toContain('שישי בערב\u200F')
    expect(text).toContain('נתראה בערב הבא !')
    expect(text.trimEnd().endsWith('https://royalcash.app')).toBe(true)
    expect(text).not.toContain('♦')
    expect(text).not.toContain('!נתראה')
  })

  it('keeps every WhatsApp line right-to-left when names are in English', () => {
    const text = generateWhatsAppSettlementText(
      { name: 'Friday', currency: 'ILS' },
      [{ from: 'dvir', to: 'yuval', amount: 150 }],
      new Map([
        ['dvir', 'Dvir'],
        ['yuval', 'Yuval'],
      ]),
    )

    for (const line of text.split('\n').filter(Boolean)) {
      expect(line.startsWith('\u200F')).toBe(true)
    }
    expect(text).toContain('Dvir\u200F מעביר ל-Yuval\u200F: 150₪')
  })
})

describe('messages in English', () => {
  const enNames = new Map([
    ['tamar', 'תמר'],
    ['roi', 'Roi'],
  ])
  const clean = (text: string) => text.replace(/[\u200e\u200f]/g, '')

  it('writes the table summary left to right, with no Hebrew of its own', () => {
    const text = generateWhatsAppSettlementText(
      { name: 'Friday', currency: 'ILS' },
      [{ from: 'tamar', to: 'roi', amount: 150 }],
      enNames,
      'en',
    )
    for (const line of text.split('\n').filter(Boolean)) expect(line.startsWith('\u200E')).toBe(true)
    expect(clean(text)).toContain('Table summary – Royal Cash\nFriday\n\nתמר pays Roi: ₪150')
    expect(clean(text).replace('תמר', '')).not.toMatch(/[א-ת]/)
  })

  it('writes the evening summary in English too', () => {
    const text = clean(
      eveningText({
        groupName: 'Poker Night',
        date: 'Thursday 24/12',
        currency: 'ILS',
        updated: true,
        locale: 'en',
        tournaments: [
          {
            name: 'T',
            buy_in: 100,
            prizes: [100, 50],
            deal: { prizes: [{ player_id: 'roi', amount: 80 }, { player_id: 'tamar', amount: 70 }], winner_id: null },
            players: [
              { player_id: 'roi', entries: 1, out: false, busted_at: null, place: null },
              { player_id: 'tamar', entries: 1, out: false, busted_at: null, place: null },
            ],
          },
        ],
        rows: [],
        transfers: [],
        names: enNames,
      }),
    )
    expect(text).toContain('Updated evening summary – Royal Cash\nPoker Night · Thursday 24/12')
    expect(text).toContain('🏆 Tournament · Split\n• Roi – ₪80\n• תמר – ₪70')
    expect(text).toContain('💸 Transfers\nTransfers: none')
    expect(text.replace('תמר', '')).not.toMatch(/[א-ת]/)
  })
})
