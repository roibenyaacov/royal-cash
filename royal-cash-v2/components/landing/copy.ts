/**
 * Every word on the landing page, in both languages.
 *
 * The player names and amounts in the fragments are a real-looking night
 * that adds up: buy-ins equal cash-outs, and the transfers are what
 * `calcSettlements` returns for them.
 */
import type { Locale } from '@/lib/i18n/types'

/** Flip to true once the app is live on the App Store. */
export const APP_STORE_LIVE = false
export const APP_STORE_URL = 'https://apps.apple.com/app/id6846509921'

export type LandingCopy = {
  nav: { how: string; inside: string; faq: string; signIn: string; language: string }
  hero: {
    first: string
    second: string
    support: string
    action: string
    appStore: string
    appStoreSoon: string
  }
  live: {
    title: string
    subtitle: string
    invested: (amount: string) => string
    cashOut: string
    less: string
    more: string
    transfers: string
    pays: string
    balanced: (count: number) => string
    over: (amount: string) => string
    under: (amount: string) => string
    reset: string
    share: string
    summaryTitle: string
    summaryLine: (from: string, to: string, amount: number) => string
    summaryClose: string
  }
  table: {
    label: string
    pot: string
    active: (n: number) => string
    open: string
    add: (name: string) => string
    remove: (name: string) => string
  }
  settle: { heading: string; body: string }
  preflop: {
    heading: string
    body: string
    raise: string
    fold: string
    share: (pct: number) => string
    positions: string
  }
  how: {
    heading: string
    steps: { title: string; body: string }[]
    setup: {
      title: string
      buyIn: string
      players: string
      open: string
      opened: (n: number, buyIn: string) => string
      needTwo: string
      continue: string
      edit: string
      less: string
      more: string
    }
    chat: { header: string; time: string; closing: string }
  }
  inside: {
    heading: string
    items: { key: 'expense' | 'graph' | 'odds'; title: string; body: string[] }[]
  }
  expense: {
    label: string
    what: string
    paid: string
    shared: string
    each: (amount: string) => string
    owes: string
    pickSomeone: string
    nets: string
    items: { id: string; emoji: string; name: string; amount: number }[]
  }
  graph: {
    label: string
    ranges: string[]
    net: string
    winRate: string
    best: string
    games: (n: number) => string
  }
  odds: {
    label: string
    you: string
    them: string
    board: string
    win: string
    tie: string
    lose: string
    deal: string[]
    reset: string
    matchups: string
  }
  faq: { heading: string; items: { q: string; a: string }[] }
  cta: { heading: string; body: string; action: string; paintingAlt: string }
  footer: {
    what: string
    privacy: string
    terms: string
    contact: string
    credit: string
  }
}

const he: LandingCopy = {
  nav: { how: 'איך זה עובד', inside: 'מה יש בפנים', faq: 'שאלות', signIn: 'כניסה', language: 'English' },
  hero: {
    first: 'סוגרים את הערב',
    second: 'בלי כאב ראש',
    support:
      'Royal Cash מנהלת את הכסף של ערב הפוקר הביתי: כל הכניסות על שולחן אחד, ובסוף הערב רואים מיד מי משלם למי.',
    action: 'פותחים שולחן',
    appStore: 'להורדה ב-App Store',
    appStoreSoon: 'בקרוב ב-App Store',
  },
  table: {
    label: 'שולחן פוקר באפליקציה',
    pot: 'קופה כוללת',
    active: (n) => `שחקנים פעילים: ${n}`,
    open: 'פתח שולחן',
    add: (n) => `כניסה ל${n}`,
    remove: (n) => `ביטול כניסה של ${n}`,
  },
  settle: {
    heading: 'בסוף הערב, מי משלם למי',
    body: 'מזינים עם כמה כל אחד יצא, והחשבון נסגר במינימום העברות. נסו בעצמכם: שנו סכום וראו איך הקיזוזים מתעדכנים.',
  },
  preflop: {
    heading: 'טבלאות פריפלופ',
    body: 'עם אילו ידיים פותחים בהעלאה, לפי המקום שלך בשולחן של שמונה שחקנים. בחרו פוזיציה.',
    raise: 'העלאה',
    fold: 'ויתור',
    share: (p) => `פותחים ב-${p}% מהידיים`,
    positions: 'פוזיציה',
  },
  live: {
    title: 'סגירת שולחן',
    subtitle: 'שישי אצל דביר',
    invested: (a) => `נכנס ב-${a}`,
    cashOut: 'יצא עם',
    less: 'פחות 10',
    more: 'עוד 10',
    transfers: 'קיזוזים',
    pays: 'משלם ל',
    balanced: (n) => (n === 1 ? 'העברה אחת סוגרת את הערב' : `${n} העברות סוגרות את הערב`),
    over: (a) => `יצאו ${a} יותר ממה שנכנס`,
    under: (a) => `נשארו ${a} בקופה שעוד לא חולקו`,
    reset: 'לאפס',
    share: 'שיתוף בוואטסאפ',
    summaryTitle: 'Royal Cash - סיכום שולחן',
    summaryLine: (from, to, amount) => `${from} מעביר ל${to} ${amount}₪`,
    summaryClose: 'נתראה בערב הבא !',
  },
  how: {
    heading: 'מהפתיחה ועד הסגירה',
    steps: [
      {
        title: 'פותחים שולחן ומושיבים את החבורה.',
        body: 'בוחרים מי משחק וכמה עולה כניסה. מי שלא בחבורה מקבל קישור צפייה.',
      },
      {
        title: 'בסוף הערב כולם יודעים מי משלם למי.',
        body: 'מזינים עם כמה כל אחד יצא, והסיכום יוצא לוואטסאפ של החבורה.',
      },
    ],
    setup: {
      title: 'שולחן חדש',
      buyIn: 'כניסה',
      players: 'מי משחק?',
      open: 'פתיחת שולחן',
      opened: (n, b) => `השולחן פתוח: ${n} שחקנים, ${b} לכניסה`,
      needTwo: 'בחרו לפחות שני שחקנים',
      continue: 'להמשיך באפליקציה',
      edit: 'לשנות',
      less: 'להוריד את הכניסה',
      more: 'להעלות את הכניסה',
    },
    chat: { header: 'פוקר של שישי', time: '01:24', closing: 'נתראה בערב הבא !' },
  },
  inside: {
    heading: 'מה עוד יש בפנים',
    items: [
      {
        key: 'expense',
        title: 'גם הפיצה נכנסת לחשבון',
        body: [
          'מי שילם, על מה, ומי השתתף. האפליקציה מחלקת לבד.',
          'ההוצאה מתקזזת עם הכסף של הערב, כך שבסוף יש העברה אחת לכל אחד ולא שתיים.',
        ],
      },
      {
        key: 'graph',
        title: 'הגרף שלך, מכל החבורות',
        body: [
          'רווח והפסד לאורך זמן, אחוז ניצחון ושיא אישי.',
          'כל משחק נשמר בהיסטוריה, גם כשמשחקים בכמה חבורות.',
        ],
      },
      {
        key: 'odds',
        title: 'מחשבון סיכויים מובנה',
        body: [
          "Hold'em ואומהה, עד ארבעה יריבים, עם קלפי הלוח שכבר נפתחו.",
          'בחרו יד ופתחו את הלוח קלף אחרי קלף.',
        ],
      },
    ],
  },
  expense: {
    label: 'הוספת הוצאה',
    what: 'מה הוזמן?',
    paid: 'מי שילם?',
    shared: 'מי השתתף?',
    each: (a) => `${a} לכל אחד`,
    owes: 'מחזיר ל',
    pickSomeone: 'בחרו מי השתתף',
    nets: 'מתקזז אוטומטית עם הכסף של הערב',
    items: [
      { id: 'pizza', emoji: '🍕', name: 'פיצה', amount: 180 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'beer', emoji: '🍺', name: 'בירות', amount: 96 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'sushi', emoji: '🍣', name: 'סושי', amount: 240 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'taxi', emoji: '🚕', name: 'מונית', amount: 60 }, // taste-skill-ignore: emoji the owner asked for
    ],
  },
  graph: {
    label: 'גרף רווח והפסד',
    ranges: ['30 יום', '3 חודשים', 'שנה', 'הכל'],
    net: 'רווח נטו',
    winRate: 'אחוז ניצחון',
    best: 'שיא בערב',
    games: (n) => `${n} משחקים`,
  },
  odds: {
    label: 'מחשבון סיכויים',
    you: 'היד שלך',
    them: 'היריב',
    board: 'הלוח',
    win: 'ניצחון',
    tie: 'תיקו',
    lose: 'הפסד',
    deal: ['לפתוח פלופ', 'לפתוח טרן', 'לפתוח ריבר'],
    reset: 'יד חדשה',
    matchups: 'בחרו יד',
  },
  faq: {
    heading: 'שאלות נפוצות',
    items: [
      {
        q: 'כמה זה עולה?',
        a: 'כלום. Royal Cash חינמית, בלי פרסומות ובלי מנוי.',
      },
      {
        q: 'האפליקציה מעבירה כסף?',
        a: 'לא. היא רק רושמת ומחשבת. ההעברות עצמן קורות אצלכם, בביט או במזומן. היא לא מחזיקה כסף ולא מאפשרת הימורים.',
      },
      {
        q: 'כולם צריכים להירשם?',
        a: 'לא. מי שמנהל את הקופה צריך חשבון. מי שרק רוצה לראות את השולחן מקבל קישור צפייה ופותח אותו בלי להירשם.',
      },
      {
        q: 'יש גרסה לאנדרואיד?',
        a: 'האתר עובד בכל טלפון, כולל אנדרואיד, ומתנהג כמו אפליקציה. אפשר להוסיף אותו למסך הבית.',
      },
      {
        q: 'איך מתחברים?',
        a: 'עם חשבון Google או Apple. אין סיסמה לזכור.',
      },
      {
        q: 'מה קורה לנתונים שלי?',
        a: 'הם משמשים רק להפעלת האפליקציה, בלי פרסום ובלי מעקב. אפשר למחוק את החשבון מעמוד הפרופיל בכל רגע.',
      },
    ],
  },
  cta: {
    heading: 'הערב הבא כבר מסודר',
    body: 'פותחים חבורה, שולחים לכולם קישור, ומשחקים. את החשבון עושה Royal Cash.',
    action: 'פותחים שולחן',
    paintingAlt: 'ציור שמן: חבורת גברים מתכנסת סביב שולחן משחק קלפים',
  },
  footer: {
    what: 'ניהול קופה לערבי פוקר',
    privacy: 'מדיניות פרטיות',
    terms: 'תנאי שימוש',
    contact: 'צור קשר',
    credit: 'הציור: Augustin Théodule Ribot, ‏Card Players, ‏National Gallery of Art ‏(CC0)',
  },
}

const en: LandingCopy = {
  nav: { how: 'How it works', inside: 'Inside', faq: 'Questions', signIn: 'Sign in', language: 'עברית' },
  hero: {
    first: 'Close the night',
    second: 'without the math',
    support:
      'Royal Cash keeps the money at your home poker game: every buy-in on one table, and at the end of the night everyone sees who pays whom.',
    action: 'Open a table',
    appStore: 'Download on the App Store',
    appStoreSoon: 'Coming to the App Store',
  },
  table: {
    label: 'A poker table in the app',
    pot: 'Total pot',
    active: (n) => `Active players: ${n}`,
    open: 'Open a table',
    add: (n) => `Buy-in for ${n}`,
    remove: (n) => `Undo a buy-in for ${n}`,
  },
  settle: {
    heading: 'At the end, who pays whom',
    body: 'Enter what each player left with, and the night closes in the fewest transfers. Try it: change an amount and watch the transfers update.',
  },
  preflop: {
    heading: 'Preflop charts',
    body: 'Which hands to open with a raise, by your seat at an eight-handed table. Pick a position.',
    raise: 'Raise',
    fold: 'Fold',
    share: (p) => `Opens ${p}% of hands`,
    positions: 'Position',
  },
  live: {
    title: 'Closing the table',
    subtitle: "Friday at Dvir's",
    invested: (a) => `In for ${a}`,
    cashOut: 'Left with',
    less: '10 less',
    more: '10 more',
    transfers: 'Settle up',
    pays: 'pays',
    balanced: (n) => (n === 1 ? 'One transfer closes the night' : `${n} transfers close the night`),
    over: (a) => `${a} more left the table than came in`,
    under: (a) => `${a} still in the pot, not handed out`,
    reset: 'Reset',
    share: 'Share on WhatsApp',
    summaryTitle: 'Royal Cash - table summary',
    summaryLine: (from, to, amount) => `${from} pays ${to} ₪${amount}`,
    summaryClose: 'See you next time!',
  },
  how: {
    heading: 'From open to close',
    steps: [
      {
        title: 'Open a table and seat the group.',
        body: 'Pick who plays and what a buy-in costs. Anyone outside the group gets a view-only link.',
      },
      {
        title: 'At the end, everyone knows who pays whom.',
        body: "Enter what each player left with, and the summary goes to the group's WhatsApp.",
      },
    ],
    setup: {
      title: 'New table',
      buyIn: 'Buy-in',
      players: 'Who plays?',
      open: 'Open table',
      opened: (n, b) => `Table open: ${n} players, ${b} a buy-in`,
      needTwo: 'Pick at least two players',
      continue: 'Continue in the app',
      edit: 'Change',
      less: 'Lower the buy-in',
      more: 'Raise the buy-in',
    },
    chat: { header: 'Friday poker', time: '01:24', closing: 'See you next time!' },
  },
  inside: {
    heading: 'What else is inside',
    items: [
      {
        key: 'expense',
        title: 'The pizza goes on the bill too',
        body: [
          'Who paid, for what, and who shared it. The app splits it for you.',
          'The expense nets against the night\'s money, so in the end each person makes one transfer, not two.',
        ],
      },
      {
        key: 'graph',
        title: 'Your graph, across every group',
        body: [
          'Profit and loss over time, win rate and your best night.',
          'Every game is kept in your history, even when you play in several groups.',
        ],
      },
      {
        key: 'odds',
        title: 'A built-in odds calculator',
        body: [
          "Hold'em and Omaha, up to four opponents, with the board cards already out.",
          'Pick a hand and open the board one card at a time.',
        ],
      },
    ],
  },
  expense: {
    label: 'Add an expense',
    what: 'What was ordered?',
    paid: 'Who paid?',
    shared: 'Who shared it?',
    each: (a) => `${a} each`,
    owes: 'owes',
    pickSomeone: 'Pick who shared it',
    nets: "Nets against the night's money automatically",
    items: [
      { id: 'pizza', emoji: '🍕', name: 'Pizza', amount: 180 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'beer', emoji: '🍺', name: 'Beers', amount: 96 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'sushi', emoji: '🍣', name: 'Sushi', amount: 240 }, // taste-skill-ignore: emoji the owner asked for
      { id: 'taxi', emoji: '🚕', name: 'Taxi', amount: 60 }, // taste-skill-ignore: emoji the owner asked for
    ],
  },
  graph: {
    label: 'Profit and loss graph',
    ranges: ['30 days', '3 months', 'Year', 'All'],
    net: 'Net',
    winRate: 'Win rate',
    best: 'Best night',
    games: (n) => `${n} games`,
  },
  odds: {
    label: 'Odds calculator',
    you: 'Your hand',
    them: 'Opponent',
    board: 'Board',
    win: 'Win',
    tie: 'Tie',
    lose: 'Lose',
    deal: ['Deal the flop', 'Deal the turn', 'Deal the river'],
    reset: 'New hand',
    matchups: 'Pick a hand',
  },
  faq: {
    heading: 'Questions',
    items: [
      { q: 'What does it cost?', a: 'Nothing. Royal Cash is free, with no ads and no subscription.' },
      {
        q: 'Does the app move money?',
        a: 'No. It only records and calculates. The transfers happen between you, by bank app or in cash. It holds no money and offers no gambling.',
      },
      {
        q: 'Does everyone need an account?',
        a: 'No. Whoever runs the money needs one. Anyone who just wants to watch the table gets a view-only link and opens it without signing up.',
      },
      {
        q: 'Is there an Android version?',
        a: 'The site works on any phone, Android included, and behaves like an app. You can add it to your home screen.',
      },
      { q: 'How do I sign in?', a: 'With Google or Apple. No password to remember.' },
      {
        q: 'What happens to my data?',
        a: 'It is used only to run the app: no ads, no tracking. You can delete your account from the profile page at any time.',
      },
    ],
  },
  cta: {
    heading: 'Next game night, sorted',
    body: 'Start a group, send everyone a link, and play. Royal Cash does the math.',
    action: 'Open a table',
    paintingAlt: 'Oil painting: a group of men gathered around a table, playing cards',
  },
  footer: {
    what: 'Money for home poker nights',
    privacy: 'Privacy',
    terms: 'Terms',
    contact: 'Contact',
    credit: 'Painting: Augustin Théodule Ribot, Card Players, National Gallery of Art (CC0)',
  },
}

export const landingCopy: Record<Locale, LandingCopy> = { he, en }

/** The night shown on the page. Names are the app's own sample players. */
export type SamplePlayer = { id: string; he: string; en: string; sheep: string }

export const PLAYERS: SamplePlayer[] = [
  { id: 'roi', he: 'רועי', en: 'Roi', sheep: '/sheep/sheep-01.jpg' },
  { id: 'michael', he: 'יואב', en: 'Yoav', sheep: '/sheep/sheep-02.jpg' },
  { id: 'block', he: 'גלעד', en: 'Gilad', sheep: '/sheep/sheep-03.jpg' },
  { id: 'omri', he: 'רז', en: 'Raz', sheep: '/sheep/sheep-04.jpg' },
  { id: 'baba', he: "ג'אנה", en: 'Jana', sheep: '/sheep/sheep-05.jpg' },
  { id: 'yona', he: 'כפיר', en: 'Kfir', sheep: '/sheep/sheep-06.jpg' },
  { id: 'arel', he: 'יובל', en: 'Yuval', sheep: '/sheep/sheep-07.jpg' },
  { id: 'alon', he: 'דביר', en: 'Dvir', sheep: '/sheep/sheep-08.jpg' },
]

/** A ₪50 buy-in night: 37 buy-ins, ₪1,850 in, ₪1,850 out. */
export const BOARD: { id: string; buyIns: number; out: number; minutes: [string, string] }[] = [
  { id: 'michael', buyIns: 13, out: 480, minutes: ['21:10', '01:20'] },
  { id: 'roi', buyIns: 6, out: 440, minutes: ['21:05', '01:20'] },
  { id: 'block', buyIns: 5, out: 300, minutes: ['21:30', '01:20'] },
  { id: 'omri', buyIns: 5, out: 300, minutes: ['21:15', '01:10'] },
  { id: 'arel', buyIns: 3, out: 80, minutes: ['21:40', '00:30'] },
  { id: 'baba', buyIns: 2, out: 200, minutes: ['21:05', '01:20'] },
  { id: 'yona', buyIns: 2, out: 0, minutes: ['22:00', '23:45'] },
  { id: 'alon', buyIns: 1, out: 50, minutes: ['21:00', '01:20'] },
]

/** The live fragment in the hero: four players, ₪800 in. */
export const LIVE_START: { id: string; invested: number; out: number }[] = [
  { id: 'alon', invested: 200, out: 340 },
  { id: 'arel', invested: 300, out: 120 },
  { id: 'baba', invested: 100, out: 250 },
  { id: 'yona', invested: 200, out: 90 },
]
