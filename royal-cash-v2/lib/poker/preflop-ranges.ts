// What to do before the flop: 8 seats, 100 big blinds, opens to 2.5bb (3bb from
// the small blind), nobody limped or called. Hands not listed are a fold.
//
// Our own summary of a comparison between published charts, described in
// docs/PREFLOP-RESEARCH.md. The starting point is GTO MAX's free charts, which
// ask for a link back. Two-letter keys are hands the charts disagree about:
// the first letter is where they lean, the second is the other option
// (R raise, C call, F fold).

import type { Seat } from './preflop-table'

export type SpotRange = Partial<
  Record<'raise' | 'call' | 'RF' | 'RC' | 'CR' | 'CF' | 'FR' | 'FC', string>
>

/** Everyone before you folded. The big blind has no such decision. */
export const OPEN_RANGES: Record<Exclude<Seat, 'BB'>, SpotRange> = {
  UTG: {
    raise: '77+, ATs+, A5s-A3s, KTs+, QJs, AQo+, KQo',
    RF: 'A9s-A8s, QTs, JTs, AJo',
    FR: 'A7s, K9s, 65s',
  },
  UTG1: {
    raise: '77+, ATs+, A5s-A3s, KTs+, QJs, AJo+, KQo',
    RF: 'A9s-A8s, A6s, K9s, QTs, JTs',
    FR: 'A7s, T9s',
  },
  LJ: {
    raise: '66+, ATs+, A5s-A2s, KTs+, QTs+, JTs, T9s, AJo+, KQo',
    RF: '55, A9s-A6s, K9s-K8s, Q9s, J9s, 98s, ATo, KJo',
    FR: '44-22, K7s-K5s, Q8s, KTo, QJo',
  },
  HJ: {
    raise: '44+, A2s+, K9s+, Q9s+, J9s+, T8s+, 98s, ATo+, KJo+',
    RF: '33-22, K8s-K6s, 87s, KTo, QTo+',
    FR: 'K5s-K4s, Q8s-Q7s, J8s, 65s, 54s, A9o',
  },
  CO: {
    raise: '33+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, A8o+, KTo+, QJo',
    RF: '22, K4s, Q6s, T7s, 54s, QTo, JTo',
    FR: 'K3s-K2s, Q7s, Q5s, J7s, A5o, K9o',
  },
  BTN: {
    raise: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 86s+, 75s+, 64s+, 54s, A4o+, K9o+, Q9o+, J9o+, T9o, 98o',
    RF: 'J5s, T5s, 95s, 85s, A3o, K8o, T8o',
    FR: 'Q3s-Q2s, J4s-J3s, A2o, K7o',
  },
  SB: {
    raise: '22+, A2s+, K2s+, Q4s+, J5s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A4o+, K8o+, Q9o+, J9o+, T9o, 98o',
    RF: 'Q3s-Q2s, J4s, 74s, 53s, 43s, A3o, T8o',
    FR: 'J3s, T5s, A2o, Q8o, 87o',
  },
}

// UTG1 v UTG, LJ v UTG, LJ v UTG1, HJ v UTG, HJ v UTG1
const UTG1_VS_UTG: SpotRange = {
  raise: 'KK+, AKs, A5s-A4s, 65s, AKo',
  RF: 'AQo',
  RC: 'QQ-TT, AQs, KQs',
  FR: 'KJs-KTs',
  FC: '99, AJs-ATs, JTs',
}

// CO v UTG, CO v UTG1
const CO_VS_UTG: SpotRange = {
  raise: 'KK+, AKs, A5s, 65s, AKo',
  RF: 'KJs, AQo',
  RC: 'QQ-TT, AQs, A4s, KQs',
  CF: 'ATs',
  FR: 'KTs',
  FC: '99-88, AJs, A9s, QJs, JTs',
}

// BTN v UTG, BTN v UTG1
const BTN_VS_UTG: SpotRange = {
  raise: 'KK+, AKs, A5s, 65s, AKo',
  RF: 'KJs',
  RC: 'QQ-TT, AQs, A4s, KQs, AQo',
  CF: 'ATs-A9s, QTs',
  FR: 'A8s, KTs',
  FC: '99-77, 55, AJs, QJs, JTs, T9s, 54s',
}

// SB v UTG, SB v UTG1
const SB_VS_UTG: SpotRange = {
  raise: 'QQ+, AKs, AJs, A5s, AKo',
  RF: 'A4s-A2s',
  RC: 'JJ, AQs',
  FR: 'KJs, 65s',
  FC: 'TT, ATs, KQs, JTs',
}

// BB v UTG, BB v UTG1
const BB_VS_UTG: SpotRange = {
  raise: 'QQ+, AKs, A5s, 65s, AKo',
  call: 'JJ-22, AJs-A6s, A3s, K9s+, QTs+, J9s+, T8s+',
  RF: 'KQo',
  RC: 'AQs, A4s, 87s, 76s, 54s, AQo',
  CF: 'A2s, K8s-K5s, Q9s, T7s, 96s+, 86s-85s, 75s, 64s, 53s, 43s, AJo',
  FC: 'K4s-K2s, Q8s-Q4s, J8s-J7s, T6s, 95s, 74s, 63s, 52s, ATo-A9o, KJo-KTo, QTo+, JTo, 65o',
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
    LJ: {
      raise: 'TT+, AQs+, A5s, KQs, AQo+',
      RF: 'A4s, KJs-KTs, 65s',
      FR: '99-88, AJs-ATs',
    },
  },
  CO: {
    UTG: CO_VS_UTG,
    UTG1: CO_VS_UTG,
    LJ: {
      raise: 'TT+, AQs+, A5s, KQs, AQo+',
      RF: 'A4s, 65s',
      FR: '99-88, AJs-A9s, KJs-KTs, QTs+',
    },
    HJ: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: 'A9s, KJs, 65s',
      FR: '99-77, AJs-ATs, A8s, KTs, QTs+',
    },
  },
  BTN: {
    UTG: BTN_VS_UTG,
    UTG1: BTN_VS_UTG,
    LJ: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: '65s',
      FR: '99-77, ATs-A8s, KJs-KTs, QTs+',
      FC: '66, AJs, JTs, T9s, 54s',
    },
    HJ: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: 'A9s, 65s',
      FR: '99-77, ATs, A8s-A6s, KJs-K9s, QTs+, T9s, KQo',
      FC: '66, AJs, JTs',
    },
    CO: {
      raise: 'JJ+, AKs, A5s-A4s, KJs+, AKo',
      RF: 'A3s-A2s, 76s, 65s, 54s',
      RC: 'AQs, K9s',
      CR: 'TT-66, AJs-A6s, KTs, QTs+, J9s+, T9s, AQo-AJo, KQo',
      CF: '55-22, Q9s, T8s, 98s, 87s, KJo, QJo',
    },
  },
  SB: {
    UTG: SB_VS_UTG,
    UTG1: SB_VS_UTG,
    LJ: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: '65s',
      FR: 'KJs-KTs, QTs+, JTs',
      FC: '99-66, AJs-ATs',
    },
    HJ: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: 'KJs, 65s',
      FR: 'KTs, QTs+, JTs, T9s, KQo',
      FC: '99-66, AJs-A8s',
    },
    CO: {
      raise: 'TT+, AQs+, A5s-A4s, KQs, AQo+',
      RF: '65s',
      FR: '99-77, AJs-ATs, A6s, KJs-K9s, QTs+, JTs, T9s, AJo, KQo',
      FC: '66, A9s-A8s',
    },
    BTN: {
      raise: '66+, ATs+, A8s, A5s-A4s, K9s+, QTs+, JTs, ATo+, KJo+',
      RF: 'A2s, 65s',
      RC: 'A9s, A3s',
      FR: 'A7s-A6s, Q9s, J9s, T8s+',
      FC: '55-44, 22',
    },
  },
  BB: {
    UTG: BB_VS_UTG,
    UTG1: BB_VS_UTG,
    LJ: {
      raise: 'QQ+, AQs+, A5s-A4s, 87s, AKo',
      call: 'JJ-22, AJs-A6s, A3s-A2s, KJs-K5s, Q9s+, J9s+, T7s+, 96s+, 86s-85s, 75s, 64s, 53s, 43s, AJo',
      RC: '76s, 65s, 54s, AQo, KQo',
      CR: 'KQs',
      CF: 'Q8s, Q6s, J8s, 63s, ATo',
      FC: 'K4s-K2s, Q7s, Q5s-Q4s, J7s, T6s, 95s, 74s, 52s, A9o, KJo-KTo, QTo+, JTo, 65o',
    },
    HJ: {
      raise: 'QQ+, AQs+, 87s, 65s, AQo+',
      call: 'TT-22, AJs-A6s, A3s-A2s, KQs, KTs-K3s, Q8s+, J8s+, T7s+, 96s+, 86s-85s, 75s, 64s, 53s, 43s, AJo-ATo, KJo, QJo',
      RC: 'A5s-A4s, KJs, 76s, 54s, KQo',
      CR: 'JJ',
      CF: 'Q6s-Q5s, 63s, 52s',
      FC: 'K2s, Q7s, Q4s-Q2s, J7s-J4s, T6s, 95s, 84s, 74s, A9o-A8o, A5o, KTo-K9o, QTo, JTo, 98o, 65o, 54o',
    },
    CO: {
      raise: 'TT+, AQs+, A5s, 87s, 76s, 65s, AQo+, KQo',
      call: '99-22, ATs-A6s, K9s-K2s, Q4s+, J9s-J8s, T8s-T7s, 96s+, 86s-85s, 75s-74s, 64s-63s, 53s, 43s, ATo-A9o, KJo-KTo, QJo, JTo',
      RC: 'A4s-A2s, KJs, T9s, 54s, AJo',
      CR: 'AJs, KQs, KTs, JTs',
      CF: 'J7s-J6s, 52s',
      FC: 'Q3s-Q2s, J5s-J2s, T6s-T4s, 95s, 84s, 73s, 42s, A8o-A3o, K9o, QTo-Q9o, J9o, T9o, 98o, 87o, 65o, 54o',
    },
    BTN: {
      raise: '99+, AJs+, A5s, KJs+, JTs, T9s, 98s, 87s, 76s, 65s, 54s, AJo+, KQo',
      call: '88-22, ATs-A6s, K9s-K2s, QTs-Q2s, J9s-J4s, T7s-T6s, 97s-96s, 86s-85s, 75s-74s, 64s-63s, 53s, 43s, ATo-A8o, KJo-K9o, QTo+, J9o+, T9o',
      RC: 'A4s-A2s, KTs, QJs, T8s, A7o-A5o',
      CF: 'J3s-J2s, T5s, 52s, 42s',
      FC: 'T4s-T2s, 95s-92s, 84s, 73s, 62s, 32s, A4o-A2o, K8o-K5o, Q9o-Q8o, J8o, T8o-T7o, 97o+, 87o, 76o, 65o, 54o',
    },
    SB: {
      raise: '99+, ATs+, A5s-A4s, KTs+, T9s, 76s, 54s, AQo+, A6o, A2o',
      call: '88-22, A9s-A6s, K9s-K2s, Q9s-Q2s, J9s-J6s, J4s-J2s, T8s-T2s, 97s-95s, 86s-84s, 75s-74s, 64s-63s, 53s-52s, 42s+, 32s, ATo-A8o, KJo-K8o, Q9o+, J9o+, T8o+, 98o, 87o, 76o, 65o',
      RC: 'A3s-A2s, QTs+, JTs, 98s, 87s, 65s, AJo, A7o, A5o-A3o, KQo',
      CR: 'J5s',
      FC: '94s-92s, 83s-82s, 73s-72s, 62s, K7o-K4o, Q8o, Q6o-Q5o, J8o-J7o, T7o, 97o, 86o, 75o, 64o, 53o+',
    },
  },
}
