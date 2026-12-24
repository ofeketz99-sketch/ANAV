// The icons a sector of the plan can have (drawn in icons.js), each with the words it is found by, in Hebrew and in English.
// A new sector gets the icon whose word is in its name (suggestIcon), until the user chooses one.
export const SECTOR_ICONS = {
  zap: 'חשמל אנרגיה תשתיות כוח electricity power energy grid utilities',
  plug: 'חיבור תקע טעינה קישוריות plug charging connectivity',
  lightbulb: 'נורה תאורה רעיון light idea',
  'battery-charging': 'סוללה סוללות אגירה ליתיום battery storage lithium',
  sun: 'שמש סולארי מתחדשת solar renewable',
  wind: 'רוח טורבינה wind turbine',
  flame: 'גז אש חום gas heat fire',
  fuel: 'נפט דלק oil fuel petrol',
  atom: 'גרעין גרעיני אטום nuclear atom',
  radiation: 'אורניום קרינה uranium radiation',
  cpu: 'שבב שבבים מוליכים מעבד טכנולוגיה chip chips semiconductors semiconductor processor technology tech',
  'circuit-board': 'מעגל אלקטרוניקה חומרה electronics hardware circuit',
  server: 'שרת שרתים servers server data center hosting',
  network: 'רשת רשתות אופטיקה network networking optics',
  cloud: 'ענן cloud saas',
  code: 'קוד תוכנה פיתוח code software developer',
  database: 'דאטה נתונים מסד data database analytics',
  brain: 'בינה מלאכותית מוח ai artificial intelligence brain',
  bot: 'רובוט רובוטיקה אוטומציה robot robotics automation',
  landmark: 'בנק בנקים פיננסים ביטוח bank banks financials insurance',
  'credit-card': 'תשלומים אשראי פינטק payments payment credit fintech',
  banknote: 'מזומן כסף אג״ח cash money bonds',
  coins: 'מטבעות דיבידנד coins dividend income',
  wallet: 'ארנק חיסכון wallet savings',
  bitcoin: 'קריפטו ביטקוין crypto bitcoin blockchain',
  'chart-pie': 'מדד מדדים קרן סל index etf fund diversified',
  'trending-up': 'צמיחה מומנטום growth momentum',
  globe: 'עולם גלובלי שווקים global world international emerging',
  shield: 'ביטחון ביטחוני הגנה סייבר defense defence security cyber',
  crosshair: 'כוונת נשק חימוש weapons target arms',
  drone: 'רחפן רחפנים כטב״ם drone drones uav',
  plane: 'תעופה מטוס מטוסים airline aviation aerospace plane',
  satellite: 'לוויין לוויינים satellite satellites',
  rocket: 'חלל טיל שיגור space rocket launch',
  'heart-pulse': 'בריאות health healthcare',
  stethoscope: 'רפואה מכשור רופא medical medicine devices doctor',
  pill: 'תרופה תרופות פארמה pharma drugs pill',
  dna: 'ביוטק ביוטכנולוגיה גנטיקה biotech biotechnology genetics genomics dna',
  pickaxe: 'כרייה מכרות mining miners mine',
  gem: 'זהב כסף מתכות יקרות gold silver metals precious',
  layers: 'חומרים חומר מתכת פלדה materials steel copper',
  factory: 'תעשייה מפעל ייצור industry industrials manufacturing factory',
  cog: 'מכונות מכניקה machinery engineering machines',
  hammer: 'בנייה עבודה construction building tools',
  truck: 'לוגיסטיקה הובלה משאיות logistics shipping trucks delivery',
  car: 'תחבורה רכב מכוניות transport transportation cars automotive ev',
  'train-front': 'רכבת rail train railway',
  ship: 'ימי אונייה ספנות marine maritime ship shipping',
  anchor: 'נמל עוגן port anchor',
  droplets: 'מים water',
  wheat: 'חקלאות מזון דגנים agriculture grain farming food',
  sprout: 'צמח סביבה קיימות plant environment green sustainability',
  'shopping-cart': 'צריכה קמעונאות חנות consumer retail shopping ecommerce',
  utensils: 'מסעדות אוכל restaurants dining',
  'gamepad-2': 'משחקים גיימינג games gaming',
  'building-2': 'נדל״ן נדלן מבנים real estate reit property buildings',
  house: 'בית דיור מגורים home housing',
  radio: 'תקשורת אנטנה סלולר telecom communication communications wireless',
  tv: 'מדיה טלוויזיה סטרימינג media television streaming entertainment',
  shapes: 'כללי אחר שונות other general mixed',
};
export const NO_ICON = 'shapes';

const clean = s => String(s ?? '').toLowerCase().replace(/["״'׳]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const WORDS = Object.entries(SECTOR_ICONS).map(([id, words]) => [id, clean(words + ' ' + id).split(' ')]);
/** The icons that answer what was typed: every typed word starts one of the icon's words. */
export function findIcons(text) {
  const typed = clean(text).split(' ').filter(Boolean);
  return WORDS.filter(([, words]) => typed.every(t => words.some(w => w.startsWith(t)))).map(([id]) => id);
}
/** The icon for a name, or '': the first word of the name that an icon knows, also after the letters ו, ה, ב, ל. */
export function suggestIcon(name) {
  for (const word of clean(name).split(' ').filter(Boolean)) {
    for (const w of [word, ...(/^[והבל]/.test(word) && word.length > 3 ? [word.slice(1)] : [])]) {
      const hit = WORDS.find(([, words]) => words.includes(w));
      if (hit) return hit[0];
    }
  }
  return '';
}
