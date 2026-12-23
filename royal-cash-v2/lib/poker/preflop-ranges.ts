// What to do before the flop: 8 seats, 100 big blinds, opens to 2.5bb (3bb from
// the small blind), nobody limped or called. Hands not listed are a
// fold, or a check in the big blind when nobody raised.
//
// Based on GTO MAX's free charts, which ask for a link back, with close hands
// marked by our own rules and equity calculation: docs/PREFLOP-RESEARCH.md.
// Two-letter keys are close hands: the first letter is where they lean, the
// second is the other option (R raise, C call, F fold, X check).

import type { Seat } from './preflop-table'

export type SpotRange = Partial<
  Record<'raise' | 'call' | 'RF' | 'RC' | 'CR' | 'CF' | 'FR' | 'FC' | 'XR', string>
>

/**
 * The big blind when players only called. No free chart covers it, so this is
 * our own estimate: hands with at least 55% against a typical caller raise.
 */
export const BIG_BLIND_UNRAISED: SpotRange = {
  raise: '77+, ATs+, KJs+, AJo+, KQo',
  XR: '66-22, A9s-A2s, KTs-K9s, QJs-Q9s, JTs-J9s, T9s-T8s, 98s, 87s, ATo, KJo',
}

/** Everyone before you folded. */
export const OPEN_RANGES: Record<Exclude<Seat, 'BB'>, SpotRange> = {
  UTG: {
    raise: '77+, ATs+, A5s-A3s, KTs+, QJs, AJo+, KQo',
    FR: '66, A9s, A2s, K9s, QTs, ATo, KJo',
  },
  UTG1: {
    raise: '77+, ATs+, A5s-A3s, KTs+, QJs, AJo+, KQo',
    FR: '66, A9s, A2s, K9s, QTs, ATo, KJo',
  },
  LJ: {
    raise: '55+, ATs+, A5s-A2s, KTs+, QTs+, JTs, T9s, AJo+, KQo',
    RF: '44-22, 98s',
    FR: 'A9s, K9s, Q9s, J9s, T8s, 97s, ATo, KJo',
  },
  HJ: {
    raise: '22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 98s, 87s, ATo+, KJo+',
    FR: 'K8s, Q8s, J8s, T7s, 97s, 86s, A9o, KTo',
  },
  CO: {
    raise: '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, 54s, A8o+, KTo+, QJo',
    FR: 'K4s, Q7s, J7s, T7s, 96s, 86s, 75s, 64s, 53s, A7o, K9o, QTo',
  },
  BTN: {
    raise: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 95s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
    FR: 'Q3s, J5s, T5s, 94s, 84s, 74s, 63s, 53s, K7o, Q8o, J8o, T8o, 97o',
  },
  SB: {
    raise: '22+, A2s+, K2s+, Q4s+, J5s+, T6s+, 96s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
    FR: 'Q3s, J4s, T5s, 95s, 84s, 73s, 63s, 52s, 42s, K7o, Q8o, J8o, T8o, 97o',
  },
}

// UTG1 v UTG, LJ v UTG, LJ v UTG1, HJ v UTG, HJ v UTG1, CO v UTG, CO v UTG1, BTN v UTG, BTN v UTG1
const UTG1_VS_UTG: SpotRange = {
  raise: 'JJ+, AKs, AKo',
  RF: 'A5s-A4s, 65s',
  RC: 'TT, AQs, KQs, AQo',
  FC: '99-55, AJs-A9s, KJs-KTs, QTs+, JTs',
}

// HJ v LJ, CO v LJ, BTN v LJ, SB v LJ
const HJ_VS_LJ: SpotRange = {
  raise: 'TT+, AKs, AKo',
  RF: '65s',
  RC: 'AQs, A5s-A4s, KQs, AQo',
  FC: '99-44, AJs-A6s, KJs-KTs, QTs+, JTs',
}

// CO v HJ, BTN v HJ, SB v HJ
const CO_VS_HJ: SpotRange = {
  raise: 'TT+, AQs+, AQo+',
  RF: '65s',
  RC: 'A5s-A4s, KQs',
  FC: '99-33, AJs-A6s, A3s-A2s, KJs-K9s, QTs+, JTs, AJo-ATo',
}

// SB v UTG, SB v UTG1
const SB_VS_UTG: SpotRange = {
  raise: 'JJ+, AKs, AKo',
  RF: 'A5s-A2s',
  RC: 'AQs-AJs',
  FC: 'TT-55, ATs-A9s, KTs+, QTs+, JTs, AQo',
}

// BB v UTG, BB v UTG1
const BB_VS_UTG: SpotRange = {
  raise: 'QQ+, AKs, AKo',
  call: 'TT-22, AJs-A6s, A3s-A2s, KTs+, QTs+, JTs, T9s, AJo',
  RF: '87s, 76s, 65s, 54s',
  RC: 'AQs, A5s-A4s, AQo, KQo',
  CR: 'JJ',
  CF: 'K9s-K5s, Q9s, J9s, T8s-T7s, 96s+, 86s-85s, 75s, 64s, 53s, 43s',
  FC: 'ATo',
}

/** One raise before you: your seat, then the seat that raised. */
export const VS_RAISE_RANGES: Partial<Record<Seat, Partial<Record<Seat, SpotRange>>>> = {
  UTG1: {
    UTG: UTG1_VS_UTG,
  },
  LJ: {
    UTG: UTG1_VS_UTG,
    UTG1: UTG1_VS_UTG,
  },
  HJ: {
    UTG: UTG1_VS_UTG,
    UTG1: UTG1_VS_UTG,
    LJ: HJ_VS_LJ,
  },
  CO: {
    UTG: UTG1_VS_UTG,
    UTG1: UTG1_VS_UTG,
    LJ: HJ_VS_LJ,
    HJ: CO_VS_HJ,
  },
  BTN: {
    UTG: UTG1_VS_UTG,
    UTG1: UTG1_VS_UTG,
    LJ: HJ_VS_LJ,
    HJ: CO_VS_HJ,
    CO: {
      raise: 'JJ+, AKs, AKo',
      call: '88-22, AJs-A6s, KTs-K9s, Q9s+, J9s+, T9s, AQo-AJo, KQo',
      RF: '76s, 65s, 54s',
      RC: 'A5s-A2s, KJs+',
      CR: 'TT-99, AQs',
      CF: 'T8s, 98s, 87s, KJo, QJo',
      FC: 'K8s-K6s, ATo-A9o',
    },
  },
  SB: {
    UTG: SB_VS_UTG,
    UTG1: SB_VS_UTG,
    LJ: HJ_VS_LJ,
    HJ: CO_VS_HJ,
    CO: {
      raise: 'TT+, AQs+, AQo+',
      RF: '65s',
      RC: 'A5s-A4s, KQs',
      FC: '99-22, AJs-A6s, A3s-A2s, KJs-K6s, Q9s+, J9s+, T9s, AJo-A9o, KQo',
    },
    BTN: {
      raise: '66+, A9s+, KQs, ATo+',
      RF: '65s',
      RC: 'A8s, A5s-A2s, KJs-K9s, QTs+, JTs, KJo+',
      FC: '55-22, A7s-A6s, K8s-K2s, Q9s-Q4s, J9s-J7s, T7s+, 98s, A9o-A3o, KTo-K9o, QJo',
    },
  },
  BB: {
    UTG: BB_VS_UTG,
    UTG1: BB_VS_UTG,
    LJ: {
      raise: 'QQ+, AKs, AKo',
      call: '99-22, AJs-A6s, A3s-A2s, K5s+, Q9s+, J9s+, T7s+, 96s+, 86s-85s, 75s, 64s, AJo',
      RF: '65s, 54s',
      RC: 'AQs, A5s-A4s, 87s, 76s, AQo, KQo',
      CR: 'JJ-TT',
      CF: '53s, 43s',
      FC: 'K4s, Q8s-Q6s, J8s-J7s, ATo-A5o, KJo-KTo, QJo',
    },
    HJ: {
      raise: 'QQ+, AQs+, AQo+',
      call: '99-22, AJs-A6s, A3s-A2s, K3s+, Q8s+, J8s+, T7s+, 96s+, 86s-85s, 75s, 64s, 53s, 43s, AJo-ATo, KJo, QJo',
      RF: '54s',
      RC: 'A5s-A4s, 87s, 76s, 65s, KQo',
      CR: 'JJ-TT',
      FC: 'K2s, Q7s-Q4s, J7s-J6s, A9o-A2o, KTo-K9o, QTo, JTo',
    },
    CO: {
      raise: 'TT+, AQs+, AJo+',
      call: '88-22, AJs-A6s, K2s+, Q4s+, J8s+, T7s+, 96s+, 86s-85s, 75s-74s, 64s-63s, 53s, 43s, ATo-A9o, KJo-KTo, QJo, JTo',
      RC: 'A5s-A2s, 87s, 76s, 65s, 54s, KQo',
      CR: '99',
      FC: 'Q3s-Q2s, J7s-J3s, T6s, 95s, A8o-A2o, K9o-K7o, QTo-Q9o, J9o',
    },
    BTN: {
      raise: '99+, AJs+, KQs, AJo+',
      call: '77-22, A9s-A6s, KTs-K2s, QTs-Q2s, J9s-J4s, T8s-T6s, 97s-96s, 86s-85s, 75s-74s, 64s-63s, 53s, 43s, A9o-A8o, KJo-K9o, QTo+, J9o+, T9o',
      RC: 'A5s-A2s, KJs, QJs, JTs, T9s, 98s, 87s, 76s, 65s, 54s, A7o-A5o, KQo',
      CR: '88, ATs, ATo',
      FC: 'J3s-J2s, T5s-T2s, 95s, 84s, A4o-A2o, K8o-K2o, Q9o-Q4o, J8o-J7o, T8o, 98o',
    },
    SB: {
      raise: '99+, ATs+, KQs, AJo+',
      call: '77-22, A9s-A6s, K9s-K2s, Q9s-Q2s, J9s-J2s, T8s-T2s, 97s-95s, 86s-84s, 75s-74s, 64s-63s, 53s-52s, 43s, A9o-A8o, KJo-K8o, Q9o+, J9o+, T8o+, 98o, 87o',
      RC: 'A5s-A2s, KJs-KTs, QTs+, JTs, T9s, 98s, 87s, 76s, 65s, 54s, A7o-A2o, KQo',
      CR: '88, ATo',
      CF: '42s, 32s, 76o, 65o',
      FC: 'K7o-K3o, Q8o-Q7o, J8o',
    },
  },
}
