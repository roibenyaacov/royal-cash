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
    invested: string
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
    setup: { title: string; buyIn: string; players: string; open: string }
    table: { pot: string; active: (n: number) => string }
    chat: { header: string; time: string; closing: string }
  }
  inside: {
    heading: string
    items: { title: string; body: string[]; image: string; alt: string; ratio: number }[]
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
    invested: 'נכנס',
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
    heading: 'ערב אחד, שלושה רגעים',
    steps: [
      {
        title: 'פותחים שולחן ומושיבים את החבורה.',
        body: 'בוחרים מי משחק וכמה עולה כניסה. מי שלא בחבורה מקבל קישור צפייה.',
      },
      {
        title: 'כל כניסה היא לחיצה אחת.',
        body: 'הקופה מתעדכנת מיד, אצל כל מי שפתוח על השולחן.',
      },
      {
        title: 'בסוף הערב כולם יודעים מי משלם למי.',
        body: 'מזינים עם כמה כל אחד יצא, והסיכום יוצא לוואטסאפ של החבורה.',
      },
    ],
    setup: { title: 'שולחן חדש', buyIn: 'כניסה', players: 'מי משחק?', open: 'פתיחת שולחן' },
    table: { pot: 'קופה כוללת', active: (n) => `שחקנים פעילים: ${n}` },
    chat: { header: 'פוקר של שישי', time: '01:24', closing: 'נתראה בערב הבא !' },
  },
  inside: {
    heading: 'מה עוד יש בפנים',
    items: [
      {
        title: 'גם הפיצה נכנסת לחשבון',
        body: [
          'מי שילם, על מה, ומי השתתף. אפשר לחלק שווה או לפי סכומים.',
          'ההוצאה מתקזזת עם הכסף של הערב, כך שבסוף יש העברה אחת לכל אחד ולא שתיים.',
        ],
        image: '/landing/expense.webp',
        alt: 'מסך הוספת הוצאה: פיצה ב-180 ש"ח, מחולקת שווה בין שמונה שחקנים',
        ratio: 923 / 1420,
      },
      {
        title: 'מתעדכן אצל כולם בזמן אמת',
        body: [
          'כל מי שפתוח על השולחן רואה כניסה ברגע שהיא נרשמת, בלי לרענן.',
          'רק מי שאחראי על הכספים יכול לערוך. כל השאר רואים.',
        ],
        image: '/landing/table.webp',
        alt: 'שולחן פוקר באפליקציה: שמונה שחקנים, כניסות לכל אחד וקופה של 1,850 ש"ח',
        ratio: 923 / 1540,
      },
      {
        title: 'הגרף שלך, מכל החבורות',
        body: [
          'רווח והפסד לאורך זמן, אחוז ניצחון ושיא אישי.',
          'כל משחק שלך נשמר בהיסטוריה, גם כשאתה משחק בכמה חבורות.',
        ],
        image: '/landing/graph.webp',
        alt: 'גרף רווח עולה לאורך שלושה חודשים, עם רווח כולל של 2,939 ש"ח',
        ratio: 923 / 700,
      },
      {
        title: 'מחשבון סיכויים מובנה',
        body: [
          "Hold'em ואומהה, עד ארבעה יריבים, עם קלפי הלוח שכבר נפתחו.",
          'ולצידו טבלאות פריפלופ לפי פוזיציה.',
        ],
        image: '/landing/odds.webp',
        alt: 'מחשבון סיכויים: אס ומלך מול לוח של עשר, אס ותשע, עם 22% ניצחון',
        ratio: 923 / 1240,
      },
    ],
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
    invested: 'In',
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
    heading: 'One night, three moments',
    steps: [
      {
        title: 'Open a table and seat the group.',
        body: 'Pick who plays and what a buy-in costs. Anyone outside the group gets a view-only link.',
      },
      {
        title: 'Every buy-in is one tap.',
        body: 'The pot updates at once, for everyone who has the table open.',
      },
      {
        title: 'At the end, everyone knows who pays whom.',
        body: "Enter what each player left with, and the summary goes to the group's WhatsApp.",
      },
    ],
    setup: { title: 'New table', buyIn: 'Buy-in', players: 'Who plays?', open: 'Open table' },
    table: { pot: 'Total pot', active: (n) => `Active players: ${n}` },
    chat: { header: 'Friday poker', time: '01:24', closing: 'See you next time!' },
  },
  inside: {
    heading: "What else is inside",
    items: [
      {
        title: 'The pizza counts too',
        body: [
          'Who paid, for what, and who had some. Split it evenly or by amount.',
          "The expense is netted against the night's money, so each player makes one transfer, not two.",
        ],
        image: '/landing/expense.webp',
        alt: 'The add-expense screen: a 180 shekel pizza split evenly between eight players',
        ratio: 923 / 1420,
      },
      {
        title: 'Live for everyone at the table',
        body: [
          'Everyone with the table open sees a buy-in the moment it is recorded, no refresh.',
          'Only the player in charge of the money can edit. Everyone else watches.',
        ],
        image: '/landing/table.webp',
        alt: 'A poker table in the app: eight players, their buy-ins and a 1,850 shekel pot',
        ratio: 923 / 1540,
      },
      {
        title: 'Your chart, across every group',
        body: [
          'Profit and loss over time, win rate and personal best.',
          'Every game you play is kept, even when you play in several groups.',
        ],
        image: '/landing/graph.webp',
        alt: 'A profit chart rising over three months, 2,939 shekels up in total',
        ratio: 923 / 700,
      },
      {
        title: 'A built-in odds calculator',
        body: [
          "Hold'em and Omaha, up to four opponents, with the board cards already out.",
          'Next to it, preflop charts by position.',
        ],
        image: '/landing/odds.webp',
        alt: 'The odds calculator: ace-king against a board of ten, ace, nine, at 22% to win',
        ratio: 923 / 1240,
      },
    ],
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
