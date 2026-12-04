import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type Lang = 'ur' | 'en'

// Fixed words and copy from DESIGN.md + docs/design/03-spec.md. Use exactly these.
const STRINGS = {
  speak: ['بولیں', 'Speak'],
  listening: ['سن رہی ہوں…', 'Listening…'],
  thinking: ['سوچ رہی ہوں…', 'Thinking…'],
  speaking: ['بول رہی ہوں…', 'Speaking…'],
  tapToStop: ['روکنے کے لیے دبائیں', 'Tap to stop'],
  haveIt: ['موجود ہے', 'Have it'],
  missing: ['نہیں ہے', 'Missing'],
  notChecked: ['ابھی چیک نہیں ہوا', 'Not checked'],
  unclear: ['تصویر صاف نہیں', 'Photo unclear'],
  expired: ['میعاد ختم', 'Expired'],
  wrongType: ['یہ وہ کاغذ نہیں', 'Wrong paper'],
  checking: ['چیک کر رہی ہوں…', 'Checking…'],
  checkPhoto: ['تصویر سے چیک کریں', 'Check with a photo'],
  dontHave: ['یہ میرے پاس نہیں', "I don't have this"],
  factChecked: ['معلومات کی جانچ ہو گئی', 'Fact-checked'],
  factChecking: ['جانچ ہو رہی ہے…', 'Fact-checking…'],
  lastChecked: ['آخری بار چیک کیا', 'Last checked'],
  confirmOffice: ['دفتر سے تصدیق کر لیں', 'Please confirm at the office'],
  tryAgain: ['دوبارہ کوشش کریں', 'Try again'],
  free: ['مفت ہے۔ شناختی کارڈ نمبر نہیں چاہیے۔', 'Free. No CNIC number needed.'],
  headline: ['سرکاری کام کے لیے کیا ساتھ لے کر جانا ہے؟', 'What do you need to take to the office?'],
  headlineMark: ['پوچھ لیں۔', 'Just ask.'],
  tagline: ['ہر سرکاری کام میں آپ کا ساتھ', 'Your neighbour for every government task'],
  howTitle: ['یہ کیسے کام کرتا ہے', 'How it works'],
  how1: ['بولیں', 'Speak'],
  how1d: ['اپنا کام اپنے الفاظ میں بتائیں، جیسے کسی ہمسائے کو بتاتے ہیں۔', 'Say what you need in your own words, like you would tell a neighbour.'],
  how2: ['فہرست لیں', 'Get your list'],
  how2d: ['کون سے کاغذ، کتنی فیس اور کون سا دفتر، سب ایک جگہ۔', 'The exact papers, fee and office for your case, in one place.'],
  how3: ['گھر پر چیک کریں', 'Check at home'],
  how3d: ['ہر کاغذ کی تصویر لیں۔ جو کمی ہے وہ گھر سے نکلنے سے پہلے پتا چل جائے۔', 'Snap each paper. Find out what is missing before you leave home.'],
  promiseFree: ['مفت', 'Free'],
  promiseFreeD: ['کوئی فیس نہیں، کوئی ایجنٹ نہیں۔', 'No fee and no middleman.'],
  promiseSources: ['ذرائع ساتھ', 'Sources shown'],
  promiseSourcesD: ['ہر جواب کے ساتھ سرکاری ویب سائٹ کا لنک اور آخری جانچ کی تاریخ۔', 'Every answer links the official site and the date it was last checked.'],
  promisePrivate: ['آپ کی معلومات آپ کی', 'Your data stays yours'],
  promisePrivateD: ['شناختی کارڈ نمبر نہیں مانگتے۔ تصویر محفوظ نہیں کرتے۔', 'We never ask for your CNIC number and never keep your photos.'],
  example: ['مثال', 'Example'],
  exampleTitle: ['شناختی کارڈ کی تجدید + ب فارم', 'CNIC renewal + B-form'],
  exOldCnic: ['پرانا شناختی کارڈ', 'Old CNIC'],
  exFatherCnic: ['والد کا شناختی کارڈ', "Father's CNIC"],
  exMotherCnic: ['والدہ کا شناختی کارڈ', "Mother's CNIC"],
  exBirth: ['پیدائش کا سرٹیفکیٹ', 'Birth certificate'],
  toolsDone: ['کام مکمل', 'steps done'],
  nextStep: ['اگلا قدم', 'Next step'],
  of: ['میں سے', 'of'],
  caseLeadMissing: ['جو کاغذ نہیں ہے، پہلے وہ بنوائیں، پھر دفتر جائیں۔', 'Get the missing paper first, then go to the office.'],
  caseLeadCheck: ['ہر کاغذ کی تصویر لے کر چیک کریں، پھر بے فکر ہو کر دفتر جائیں۔', 'Check each paper with a photo, then go to the office with confidence.'],
  keepList: ['یہ فہرست اپنے پاس رکھیں', 'Keep this list'],
  hint: ['ایسے پوچھیں جیسے کسی ہمسائے سے پوچھتے ہیں', "Ask the way you'd ask a neighbour"],
  pickTask: ['یا اپنا کام چنیں', 'Or pick your task'],
  more: ['مزید', 'More'],
  typeInstead: ['لکھ کر پوچھیں', 'Type instead'],
  typePlaceholder: ['اپنا سوال لکھیں…', 'Type your question…'],
  send: ['بھیجیں', 'Send'],
  footer: ['ہم سرکاری ادارہ نہیں ہیں۔ معلومات سرکاری ویب سائٹس سے لی گئی ہیں۔', 'Humsaya is not a government service. Information comes from official websites, with links.'],
  greeting: ['السلام علیکم، میں حمنہ ہوں۔ بتائیے، کس سرکاری کام میں مدد چاہیے؟ آپ کسی کاغذ کی تصویر بھی بھیج سکتے ہیں۔', "Assalam-o-alaikum, I'm Hamna. Which government task can I help with? You can also send me a photo of a paper."],
  micAsk: ['مائیک کی اجازت دیں تاکہ میں آپ کی بات سن سکوں', 'Allow the mic so I can hear you'],
  micDenied: ['مائیک بند ہے۔ اپنا کام نیچے سے چنیں یا لکھ کر پوچھیں۔', 'The mic is off. Pick your task below or type instead.'],
  offline: ['انٹرنیٹ نہیں مل رہا۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔', 'No internet. Check your connection and try again.'],
  aiError: ['ابھی جواب نہیں مل سکا۔ دوبارہ کوشش کریں۔', "I couldn't get an answer just now. Please try again."],
  aiOff: ['سرور پر AI ابھی چالو نہیں۔', 'The AI is not switched on on the server yet.'],
  notFoundTitle: ['یہ صفحہ نہیں ملا', "This page doesn't exist"],
  notFoundBody: ['شاید لنک پرانا ہے یا اس میں کوئی غلطی ہے۔ آپ حمنہ سے سیدھا پوچھ سکتے ہیں۔', 'The link may be old or mistyped. You can ask Hamna directly.'],
  goHome: ['ہوم پر جائیں', 'Go home'],
  askHamna: ['حمنہ سے پوچھیں', 'Ask Hamna'],
  crashTitle: ['کچھ غلط ہو گیا', 'Something went wrong'],
  crashBody: ['معذرت، یہ صفحہ ٹھیک سے نہیں کھلا۔ دوبارہ لوڈ کریں، آپ کی فہرست محفوظ ہے۔', "Sorry, this page didn't load properly. Reload it; your checklist is safe."],
  reload: ['دوبارہ لوڈ کریں', 'Reload'],
  offlineBanner: ['آپ آف لائن ہیں۔ انٹرنیٹ آنے پر دوبارہ کوشش کریں۔', "You're offline. Try again when you're back online."],
  imageTooBig: ['تصویر بہت بڑی ہے۔ چھوٹی تصویر بھیجیں۔', 'That photo is too big. Please send a smaller one.'],
  notImage: ['یہ تصویر نہیں ہے۔ کاغذ کی تصویر بھیجیں۔', "That isn't a picture. Please send a photo of the paper."],
  rateLimited: ['ابھی بہت سوال ہو گئے۔ چند منٹ بعد دوبارہ پوچھیں۔', 'Too many questions just now. Please ask again in a few minutes.'],
  unsure: ['مجھے اس کا پکا علم نہیں۔ براہِ کرم دفتر سے تصدیق کر لیں۔', "I'm not sure about this. Please confirm at the office."],
  checklistReady: ['آپ کی فہرست تیار ہے', 'Your checklist is ready'],
  open: ['کھولیں', 'Open'],
  yourChecklist: ['آپ کی فہرست', 'Your checklist'],
  papers: ['کاغذ', 'papers'],
  notCheckedYet: ['ابھی چیک نہیں ہوئے', 'not checked yet'],
  ready: ['تیار', 'ready'],
  toGetFirst: ['پہلے بنوانا ہے', 'to get first'],
  allReady: ['سب کاغذ پورے ہیں۔ اب دفتر جا سکتے ہیں۔', 'All papers ready. You can go to the office.'],
  howToGet: ['کیسے بنوائیں؟', 'How to get it?'],
  optional: ['اگر لاگو ہو', 'If it applies'],
  fee: ['فیس', 'Fee'],
  payAtOffice: ['دفتر میں ادا کریں', 'Pay at the office'],
  days: ['دن', 'days'],
  normal: ['نارمل', 'normal'],
  urgent: ['ارجنٹ', 'urgent'],
  executive: ['ایگزیکٹو', 'executive'],
  free0: ['مفت', 'Free'],
  steps: ['کیا کرنا ہے', 'What to do'],
  nearestOffice: ['قریبی دفتر', 'Nearest office'],
  directions: ['راستہ دیکھیں', 'Directions'],
  callOffice: ['فون کریں', 'Call'],
  openNow: ['ابھی کھلا ہے', 'Open now'],
  closedNow: ['ابھی بند ہے', 'Closed now'],
  today: ['آج', 'Today'],
  kmAway: ['کلومیٹر دور', 'km away'],
  seeAllMap: ['سب نقشے پر دیکھیں', 'See all on the map'],
  findingOffices: ['قریبی دفاتر ڈھونڈ رہی ہوں…', 'Finding nearby offices…'],
  changePlace: ['جگہ بدلیں', 'Change place'],
  allowLocation: ['اپنا قریبی دفتر دیکھنے کے لیے لوکیشن کی اجازت دیں', 'Allow location to see your nearest office'],
  useLocation: ['میری لوکیشن سے ڈھونڈیں', 'Use my location'],
  pickCity: ['اپنا شہر چنیں', 'Pick your city'],
  sources: ['ذرائع', 'Sources'],
  listen: ['سن کر دیکھیں', 'Listen'],
  sendWhatsApp: ['واٹس ایپ پر بھیجیں', 'Send on WhatsApp'],
  copyLink: ['لنک کاپی کریں', 'Copy link'],
  copied: ['لنک کاپی ہو گیا', 'Link copied'],
  showAtCounter: ['یہ فہرست دفتر میں دکھا سکتے ہیں', 'You can show this list at the office'],
  caseNotFound: ['یہ فہرست نہیں ملی۔', "We couldn't find this checklist."],
  startAgain: ['نئے سرے سے شروع کریں', 'Start again'],
  snapGuide: ['کاغذ کو سیدھا رکھیں، پورا کاغذ تصویر میں آئے', 'Hold the paper flat and fit all of it in the photo'],
  sampleLike: ['نمونہ: ایسا دکھنا چاہیے', 'Sample: it should look like this'],
  takePhoto: ['تصویر لیں', 'Take a photo'],
  fromGallery: ['گیلری سے چنیں', 'Choose from gallery'],
  photoPrivacy: ['تصویر محفوظ نہیں کی جاتی۔ ہم صرف قسم، تاریخ اور نام دیکھتے ہیں، اصلی ہونے کا فیصلہ دفتر کرے گا۔', "Your photo is not saved. We only check the type, date and name. Whether it's genuine is for the office to decide."],
  resHave: ['یہ درست کاغذ لگتا ہے۔', 'This looks like the right paper.'],
  resExpiredOk: ['میعاد ختم ہے، تجدید کے لیے یہی چاہیے۔', "It has expired; that's fine for renewal."],
  resExpired: ['اس کی میعاد ختم ہو چکی ہے۔', 'This has expired.'],
  resWrong: ['یہ مطلوبہ کاغذ نہیں لگتا۔', "This doesn't look like the paper we need."],
  resUnclear: ['تصویر صاف نہیں۔ روشنی میں دوبارہ لیں۔', 'The photo is unclear. Take it again in good light.'],
  name: ['نام', 'Name'],
  retake: ['دوبارہ تصویر لیں', 'Retake'],
  done: ['ٹھیک ہے', 'Done'],
  close: ['بند کریں', 'Close'],
  getFirst: ['یہ پہلے بنوانا ہوگا', 'You need to get this first'],
  back: ['واپس', 'Back'],
  language: ['English', 'اردو'],
  officialSites: ['سرکاری ویب سائٹس', 'Official websites'],
  officialSitesLead: ['یہ پاکستان کی وفاقی، صوبائی اور ریگولیٹری سرکاری ویب سائٹس ہیں جن سے معلومات لی جاتی ہیں۔', 'The federal, provincial and regulatory government websites of Pakistan that answers come from.'],
  search: ['تلاش کریں', 'Search'],
  directoryCredit: ['یہ فہرست AskPakistan (pakistangov.online) کی ڈائریکٹری سے لی گئی ہے۔', "List adapted from AskPakistan's directory (pakistangov.online)."],
  unverifiedService: ['اس کام کی معلومات ابھی پوری طرح چیک نہیں ہوئیں', 'This task is not fully checked yet'],
  feeVaries: ['فیس دفتر سے پوچھیں', 'Ask the office for the fee'],
  didntCatch: ['معاف کیجیے، آواز سمجھ نہیں آئی۔ دوبارہ بولیں۔', "Sorry, I didn't catch that. Please say it again."],
  tapToTalk: ['دبائیں اور بولیں', 'Tap and talk'],
  listenHint: ['اردو، رومن اردو یا انگریزی میں بولیں…', 'Speak Urdu, Roman Urdu or English…'],
  cancel: ['رہنے دیں', 'Cancel'],
  stopAudio: ['آواز بند کریں', 'Stop audio'],
  fullAnswer: ['پوری تفصیل دیکھیں', 'Full answer'],
  fromWeb: ['سرکاری ویب سائٹس سے (انگریزی میں)', 'From official websites'],
  type: ['قسم', 'Type'],
  sendPhoto: ['کاغذ کی تصویر بھیجیں', 'Send a photo of a paper'],
  photoSent: ['کاغذ کی تصویر', 'Photo of a paper'],
  photoLooksLike: ['یہ لگتا ہے:', 'This looks like:'],
  photoExpiredOn: ['میعاد ختم ہوئی:', 'Expired on'],
  photoValidTill: ['میعاد باقی ہے، آخری تاریخ:', 'Valid until'],
  photoNotDoc: ['یہ کوئی سرکاری کاغذ نہیں لگتا۔ کاغذ کو سیدھا رکھ کر پوری تصویر لیں۔', "This doesn't look like a document. Lay the paper flat and take the whole page."],
  photoTicked: ['آپ کی فہرست میں اس پر نشان لگا دیا ہے۔', "I've marked it on your list."],
  photoNotOnList: ['یہ کاغذ آپ کی موجودہ فہرست میں نہیں ہے۔', "This paper isn't on your current list."],
  photoExpiredHint: ['اگر آپ اس کی تجدید کروانا چاہتے ہیں تو مجھے بتائیں، میں فہرست بنا دوں گی۔', "If you want to renew it, tell me and I'll make your list."],
  tapToInterrupt: ['بات کاٹنے کے لیے دبائیں', 'Tap to interrupt'],
} as const

export type Key = keyof typeof STRINGS

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'ur', setLang: () => {} })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') === 'en' ? 'en' : 'ur'))
  useEffect(() => {
    localStorage.setItem('lang', lang)
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr'
  }, [lang])
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>
}

export function useLang() {
  const { lang, setLang } = useContext(LangContext)
  const t = (key: Key) => STRINGS[key][lang === 'ur' ? 0 : 1]
  // Pick the right field of a bilingual record, e.g. pick(item, 'name') -> item.name_ur
  const pick = <T extends Record<string, unknown>>(obj: T, field: string) =>
    String(obj[`${field}_${lang}`] ?? obj[`${field}_en`] ?? '')
  return { lang, setLang, t, pick }
}

/** Which script a piece of text is mostly in (by letters, so an Urdu comma in an English address doesn't count). */
export function scriptLang(text: string): Lang {
  const urdu = (text.match(/[\u0621-\u064A\u0671-\u06D3]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return urdu > latin ? 'ur' : 'en'
}

export const formatRs = (n: number) => `Rs ${n.toLocaleString('en-US')}`

export function formatDate(iso: string | null, lang: Lang) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  const months = lang === 'ur'
    ? ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}
