import { getExpenseCategories, getIncomeCategories, getCategoryById } from '../data/categories';
import { useCategoryMemoryStore } from '../store/useCategoryMemoryStore';
import { startOfDay, subDays, format, isValid } from 'date-fns';
import { Platform } from 'react-native';
import { currencyNear, isCurrencyCode } from './currencyWords';
import { AppSettings } from '../types';
import { tr } from '../i18n';

export interface ParsedTransaction {
  amount: number | null;
  /** The currency said with the amount («5 долларов» → USD); null: not said (the account's one). */
  currency: string | null;
  type: 'expense' | 'income' | 'transfer';
  categoryId: string | null;
  /** The account the text names; for a transfer, the words after «с» / «из» (where the money leaves). */
  accountHint: string | null;
  /** A transfer only: the words after «на» / «в», where the money goes. */
  toAccountHint: string | null;
  date: string;
  note: string;
  confidence: number;
}

const NUM_WORDS: Record<string, number> = {
  'ноль': 0, 'один': 1, 'одна': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4,
  'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10,
  'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14,
  'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18,
  'девятнадцать': 19, 'двадцать': 20, 'тридцать': 30, 'сорок': 40,
  'пятьдесят': 50, 'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80,
  'девяносто': 90, 'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400,
  'пятьсот': 500, 'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800,
  'девятьсот': 900, 'тысяча': 1000, 'тысячи': 1000, 'тысяч': 1000,
  'полтора': 1.5, 'полторы': 1.5, 'полтысячи': 500, 'полмиллиона': 500000,
  'миллион': 1000000, 'миллиона': 1000000, 'миллионов': 1000000,
};

// Letters of the app's languages (Cyrillic with Kazakh, Latin with Turkish and Western European accents):
// words are made of these, so endings and word starts are found in every language.
const L = 'a-z0-9а-яёәғқңөұүһіçğıöşüßáéíóúñàèìòùâêîôûäëïœ';
const WORD = new RegExp(`[${L}]+`, 'g');
const B = `(?:^|[^${L}])`;
// Thousand and million words of the app's languages and what they multiply by.
const MULTIPLIER: Record<string, number> = {
  millionen: 1e6, millones: 1e6, milioni: 1e6, milione: 1e6, million: 1e6, 'millón': 1e6, milyon: 1e6, 'млн': 1e6, mln: 1e6, 'м': 1e6,
  'миллионов': 1e6, 'миллиона': 1e6, 'миллион': 1e6,
  'тысяча': 1e3, 'тысячи': 1e3, 'тысяч': 1e3, 'тыс': 1e3, thousand: 1e3, tausend: 1e3, mila: 1e3, mil: 1e3, bin: 1e3, 'мың': 1e3,
  '千': 1e3, k: 1e3, 'к': 1e3, '万': 1e4,
};
const AMOUNT = new RegExp(`(\\d{1,3}(?:\\s\\d{3})+(?!\\d)(?:[.,]\\d{1,2}(?!\\d))?|\\d+(?:[.,]\\d+)*)\\s*(?:(${Object.keys(MULTIPLIER).sort((x, y) => y.length - x.length).join('|')})(?![${L}]))?`, 'gi');
// «2 штуки», «5 м», «1,5 кг»: how much of something, not what it cost.
const QUANTITY = new RegExp(`^\\s*(?:шт|штук[а-я]*|кг|кило|килограмм[а-я]*|гр?|грамм[а-я]*|л|литр[а-я]*|мл|[скм]?м2?|метр[а-я]*|сантиметр[а-я]*|километр[а-я]*|пар[аыу]?|раза?|пач[а-я]*|бутыл[а-я]*|упаков[а-я]*|порци[а-я]*|чаш[а-я]*|стакан[а-я]*|билет[а-я]*|человек[а-я]*|час[а-я]*|минут[а-я]*|pcs|pieces?|kg|ml|hours?)(?![${L}])`, 'i');
const IS_WORD = new RegExp(`^[${L}]+$`);
const HAS_LETTER = new RegExp(`[${L}]`);
// Short words that would start too many others («card» → «cardio», «kart» → «Kartoffeln»): whole words only.
const WHOLE_WORD_ONLY = new Set(['card', 'kart', 'метро']);
const phrases = new Map<string, RegExp>();

/** Where the text has the keyword: as a word or, for longer ones, the start of a word (an ending added);
 * phrases as whole words; anywhere for Chinese and Japanese. -1 when it is not there. */
function keywordAt(lower: string, kw: string): number {
  if (!IS_WORD.test(kw)) {
    if (!HAS_LETTER.test(kw)) return lower.indexOf(kw);
    let re = phrases.get(kw);
    if (!re) phrases.set(kw, re = new RegExp(`(?:^|[^${L}])(${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![${L}])`));
    const m = re.exec(lower);
    return m ? m.index + m[0].length - m[1].length : -1;
  }
  const prefix = kw.length >= 4 && !WHOLE_WORD_ONLY.has(kw);
  // matchAll works on a copy of WORD, so the shared regex keeps lastIndex 0.
  for (const m of lower.matchAll(WORD)) {
    if (m[0] === kw || (prefix && m[0].startsWith(kw))) return m.index!;
  }
  return -1;
}
const hasKeyword = (lower: string, kw: string) => keywordAt(lower, kw) >= 0;

/** «12,50» and «12.50» are 12.5; «1,500», «1.500» and «1 500» are 1500: one separator before exactly three digits marks thousands. */
function parseNumber(raw: string): number {
  const s = raw.replace(/\s/g, '');
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last < 0) return parseFloat(s);
  const digits = (x: string) => x.replace(/[.,]/g, '');
  const both = s.includes('.') && s.includes(',');
  const repeated = !both && s.split(s[last]).length > 2;
  const thousands = repeated || (!both && s.length - last - 1 === 3 && !s.startsWith('0'));
  return thousands ? parseFloat(digits(s)) : parseFloat(`${digits(s.slice(0, last))}.${s.slice(last + 1)}`);
}

/** The amount and where it stands in the text (for the currency said next to it). */
function findAmount(text: string): { value: number; start: number; end: number } | null {
  // A suffix only counts when no letter follows it, so "500 кофе" is not 500 000.
  // «20k», «20 тыс», «20 bin», «20 mil», «2万»: thousands and millions in the app's languages.
  const found: { value: number; start: number; end: number; mult: number; word?: string; quantity: boolean }[] = [];
  // matchAll works on a copy of AMOUNT, so the shared regex keeps lastIndex 0.
  for (const m of text.matchAll(AMOUNT)) {
    const word = m[2]?.toLowerCase();
    const mult = word ? MULTIPLIER[word] : 1;
    const value = parseNumber(m[1]) * mult;
    if (!(value > 0)) continue;
    const start = m.index!, end = start + m[0].length;
    const quantity = !word && QUANTITY.test(text.slice(end));
    const prev = found[found.length - 1];
    // «5 тысяч 500», «1 млн 200 тыс»: one amount said in parts.
    // After «5 м» only «200 тысяч» goes on with it; a number under ten rather counts something.
    if (prev && prev.mult >= 1000 && value < prev.mult && value >= 10 && !quantity && (prev.word !== 'м' || mult >= 1000) && !text.slice(prev.end, start).trim()) {
      prev.value += value;
      prev.end = end;
      prev.mult = mult;
      prev.word = word;
      prev.quantity = false;
      continue;
    }
    // «5 м» is five million only when no other number can be the price; «к» takes no smaller part.
    found.push({ value, start, end, mult: word === 'к' || word === 'k' ? 1 : mult, word, quantity: quantity || word === 'м' });
  }
  const best = found.find(f => !f.quantity) ?? found[0];
  if (best) return { value: best.value, start: best.start, end: best.end };
  let total = 0;
  let current = 0;
  let start = -1, end = -1;
  for (const m of text.toLowerCase().matchAll(/\S+/g)) {
    const stripped = m[0].replace(/[^\wа-яёА-ЯЁ]/gi, '');
    if (NUM_WORDS[stripped] !== undefined) {
      const v = NUM_WORDS[stripped];
      if (start < 0) start = m.index!;
      end = m.index! + m[0].length;
      if (v >= 1000) { if (current === 0) current = 1; total += current * v; current = 0; }
      else current += v;
    }
  }
  if (start < 0) return null;
  total += current;
  return total > 0 ? { value: total, start, end } : null;
}

// Money moved between the user's own accounts, in every language of the app: «перевёл с каспи на
// депозит», «снял наличные с карты», «transferred from Kaspi to cash», «von Karte abgehoben»,
// «saqué de la tarjeta», «kaspi'den nakite aktardım», «Kaspiから現金へ振替», «从Kaspi转到现金».
const TRANSFER_WORDS: RegExp[] = [
  new RegExp(`${B}(?:перевод(?!\\s+от\\s)|перев[её]л(?!и)|перевела|перевести|переведи|перекинул|перекинула|перекинуть|перекинь|перебросил|перебросила|переложил|переложила)`),
  new RegExp(`${B}(?:снял|сняла|снять|сними|обналичил|обналичила)[${L}]*\\s(?:.*\\s)?(?:налич|банкомат|со?\\s+(?:карт|сч[её]т|депозит|вклад|копилк|банк|kaspi|halyk|jusan|forte|alfa|freedom|sber|bcc|tinkoff|каспи|халы|жусан|форте|альф|фридом|сбер|бцк|тинькоф))`),
  new RegExp(`${B}пополнил[аи]?\\s+(?:депозит|вклад|сч[её]т|карт|копилк|накоплен|кошел)`),
  new RegExp(`${B}(?:аудар|шештім|шешіп|ақша шеш)`),                                                       // Kazakh
  new RegExp(`${B}(?:transfer(?:red|ring)?|moved?|withdr(?:ew|aw|awn)|took out|cash(?:ed)? out)(?![${L}])`), // English
  new RegExp(`${B}(?:überw(?:ies|eis)|umgebucht|umbuch|übertrag|abgehoben|abheben)`),                       // German
  new RegExp(`${B}(?:transfer[ií]|transferencia|mov[ií](?![${L}])|retir[ée](?![${L}])|saqu[ée])`),         // Spanish
  new RegExp(`${B}(?:trasferit|trasferiment|spostat|prelevat|preliev|giroconto)`),                          // Italian
  new RegExp(`${B}(?:aktar|transfer|virman|para çek|çektim)`),                                             // Turkish
  /振替|振り替|移し|引き出|下ろし|おろし|转账|转到|转入|转出|划转|取现|取款|提现|从.+转/,                  // Japanese, Chinese
  // «Pasé» and «移動» are also «a pass» and «travel»: a transfer only with both accounts said.
  new RegExp(`${B}pas[ée](?![${L}]).*\\s(?:de|del|desde)\\s.+\\s(?:a|al)\\s`),
  /から.+(?:に|へ).*移動|移動.*から.+(?:に|へ)/,
  // Topping up counts only when the money goes to an account: «topped up savings», not «topped up phone».
  new RegExp(`${B}(?:top(?:ped)? up|aufgeladen|aufladen|recargu[ée]|recargar|ricaricat|yükledim|チャージ)[^.]*(?:deposit|savings|account|konto|cuenta|depósito|ahorro|conto|deposito|risparmi|hesab|mevduat|birikim|預金|口座)`),
  new RegExp(`(?:deposit|savings|account|konto|cuenta|depósito|ahorro|conto|deposito|risparmi|hesab|mevduat|birikim|預金|口座)[^.]*(?:aufgeladen|yükledim|チャージ)`),
];

// Money received: checked first, so «получил перевод», «received a transfer», «收到转账» are income.
const RECEIVE_WORDS = ['получил', 'получила', 'мне перевели', 'перевели мне', 'пришел перевод', 'пришёл перевод', 'поступил',
  'received', 'got paid', 'paid me', 'sent me', 'erhalten', 'bekommen', 'recibí', 'me pagaron', 'me transfirieron', 'me enviaron',
  'ricevut', 'mi hanno pagato', 'mi hanno mandato', 'geldi', 'gelen', 'түсті', 'келіп түсті', '受け取', 'もらった', '入金', '收到', '到账'];
const INCOME_WORDS = ['income', 'salary', 'paycheck', 'refund', 'bonus', 'gehalt', 'einkommen', 'lohn', 'rückerstattung',
  'salario', 'sueldo', 'ingreso', 'reembolso', 'stipendio', 'entrata', 'rimborso', 'maaş', 'gelir', 'iade',
  'жалақы', 'табыс', 'кіріс', '給料', '給与', '収入', '返金', 'ボーナス', '工资', '薪水', '收入', '退款', '奖金'];

function parseType(text: string): 'expense' | 'income' | 'transfer' {
  const lower = text.toLowerCase();
  if (RECEIVE_WORDS.some(w => hasKeyword(lower, w))) return 'income';
  if (TRANSFER_WORDS.some(re => re.test(lower))) return 'transfer';
  const incomeWords = ['заработал', 'заработала', 'доход', 'зарплата', 'зарплату',
    'пришло', 'пришел', 'пришёл', 'поступило', 'перевели', 'перевод от', 'заплатили', 'дали', 'выдали', 'продал', 'вернули',
    'возврат', 'кэшбэк', 'cashback', 'приход', 'прибыль', 'премия'];
  if (incomeWords.some(w => hasKeyword(lower, w)) || INCOME_WORDS.some(w => hasKeyword(lower, w))) return 'income';
  return 'expense';
}

const CATEGORY_KEYWORDS: Array<[string[], string]> = [
  [['еда', 'еду', 'еды', 'ресторан', 'кафе', 'обед', 'ужин', 'завтрак', 'продукты', 'супермаркет',
    'пиццу', 'пицца', 'суши', 'кофе', 'чай', 'ланч', 'перекус', 'фастфуд', 'доставка еды', 'wolt', 'glovo', 'yandex еда'], 'food'],
  [['транспорт', 'бензин', 'автобус', 'метро', 'такси', 'uber', 'yandex', 'яндекс', 'автомобиль',
    'машина', 'парковка', 'заправка', 'автозаправка', 'проезд', 'маршрутка', 'bolt', 'indriver', 'газ', 'каршарыс', 'авиа'], 'transport'],
  [['покупки', 'одежда', 'обувь', 'шопинг', 'маркет', 'базар', 'рынок', 'wildberries', 'ozon', 'kaspiмаг', 'алматы'], 'shopping'],
  [['развлечения', 'кино', 'кинотеатр', 'концерт', 'театр', 'игры', 'netflix', 'spotify',
    'подписка', 'боулинг', 'steam', 'playstation', 'xbox'], 'entertainment'],
  [['здоровье', 'аптека', 'врач', 'больница', 'поликлиника', 'лекарства', 'таблетки', 'анализы',
    'стоматолог', 'зубной', 'медицина', 'фитнес', 'спортзал', 'клиника'], 'health'],
  [['дом', 'аренда', 'квартира', 'комуналка', 'коммуналка', 'свет', 'интернет',
    'телефон', 'ремонт', 'мебель', 'хозяйство', 'kvarplata'], 'home'],
  [['коммунальные', 'комунальные', 'комуналка', 'kvp'], 'utilities'],
  [['образование', 'учеба', 'курсы', 'университет', 'школа', 'книги', 'репетитор', 'обучение'], 'education'],
  [['зарплата', 'оклад', 'salary', 'аванс', 'премия', 'бонус'], 'salary'],
  [['путешествия', 'отпуск', 'отель', 'гостиница', 'авиа', 'билет', 'тур', 'туризм'], 'travel'],
  [['личное', 'парикмахер', 'барбершоп', 'маникюр', 'косметика', 'красота', 'салон'], 'personal'],
  [['подарки', 'подарок', 'сувенир'], 'gifts'],
  [['спорт', 'тренажер', 'спортзал', 'зал', 'gym', 'фитнес клуб', 'плавание', 'теннис', 'футбол'], 'sports'],
  [['страховка', 'страхование', 'полис'], 'insurance'],
  [['животные', 'питомец', 'кошка', 'собака', 'ветеринар', 'корм'], 'pets'],
];

// Words for a kind of account in the app's languages; the longer ones also match with an ending
// («картадан», «nakite», «Sparkonto»).
const ACCOUNT_KEYWORDS: Array<[string[], string]> = [
  [['наличные', 'наличку', 'наличными', 'наличных', 'налички', 'нал', 'кэш', 'cash', 'карман', 'кошелек', 'кошелёк', 'кошелька',
    'наличкой', 'налом', 'налик', 'кэшем', 'кошельком', 'кошельке',
    'қолма', 'нақты', 'bargeld', 'in bar', 'bar bezahlt', 'bar gezahlt', 'efectivo', 'contanti', 'contante', 'nakit', 'wallet', '現金', '现金'], 'Наличные'],
  [['карта', 'картой', 'карту', 'карты', 'карте', 'карточка', 'карточки', 'карточкой', 'банк', 'kaspi', 'каспи', 'halyk', 'халык', 'jusan', 'жусан', 'forte', 'форте',
    'безнал', 'alfa', 'альфа', 'bcc', 'цеснабанк', 'card', 'cards', 'karte', 'tarjeta', 'con carta', 'con la carta', 'kart', 'kartla', 'kartı', 'karttan', 'kartım', 'bank', 'banco', 'banca', 'banka',
    'カード', '銀行', '银行卡', '银行', '卡'], 'Банк'],
  [['депозит', 'депозита', 'депозите', 'вклад', 'вклада', 'вкладе', 'сбережения', 'накопления', 'жинақ', 'deposit', 'savings',
    'sparkonto', 'tagesgeld', 'ersparnis', 'depósito', 'ahorro', 'deposito', 'risparmi', 'mevduat', 'birikim', 'vadeli',
    '預金', '貯金', '存款', '储蓄'], 'Депозит'],
  [['кредит', 'кредитная', 'долг', 'кредитка', 'несие', 'credit', 'kredit', 'crédito', 'credito', 'kredi', 'クレジット', '信用卡'], 'Кредит'],
];

/** Whether the text names this category: a word of it, with an ending («фастфуде», «продуктов»), never the inside of another. */
function namesCategory(text: string, name: string): boolean {
  const n = name.toLowerCase().trim();
  if (!n) return false;
  if (!IS_WORD.test(n)) return keywordAt(text, n) >= 0;
  const words = text.match(WORD) ?? [];
  // A short name takes only a short ending: «дома» is «Дом», «домашний» is not.
  if (n.length < 4) return words.some(w => w.startsWith(n) && w.length <= n.length + 2);
  const stem = n.slice(0, Math.max(4, n.length - 2));
  return words.some(w => w.startsWith(stem));
}

/** Whether the text names this account, allowing for word endings. */
function namesAccount(text: string, name: string): boolean {
  const n = name.toLowerCase().trim();
  if (!n) return false;
  if (text.includes(n)) return true;
  if (/\s/.test(n)) return false;
  const stem = n.length > 4 ? n.slice(0, n.length - 2) : n;
  return (text.match(WORD) ?? []).some(w => w.startsWith(stem));
}

/**
 * Finds the category the text names, or null when nothing in it points to one:
 * the user is then asked which category to use rather than getting a guess.
 */
export function findCategoryInText(text: string, type: 'expense' | 'income'): string | null {
  const lower = text.toLowerCase();
  const cats = type === 'expense' ? getExpenseCategories() : getIncomeCategories();
  // Longer names first, so "Фастфуд" wins over "Еда" and subcategories over their parent.
  const byName = [...cats].sort((x, y) => y.name.length - x.name.length).find(c => namesCategory(lower, c.name));
  if (byName) return byName.id;
  // Then what the user picked before for these words, ahead of the built-in keyword list.
  const learned = useCategoryMemoryStore.getState().suggest(text, type);
  if (learned && cats.some(c => c.id === learned)) return learned;
  for (const [keywords, id] of CATEGORY_KEYWORDS) {
    const cat = cats.find(c => c.id === id);
    if (cat && keywords.some(kw => hasKeyword(lower, kw))) return id;
  }
  return null;
}

// Banks are said in Russian but accounts are often named in Latin letters (and the other way round):
// both sides are compared with the bank names written the same way, so «с каспи» finds «Kaspi Gold».
const BANK_SPELLINGS: Array<[RegExp, string]> = [
  [/каспи[а-яёәғқңөұүһі]*/g, 'kaspi'], [/халы[кқ][а-яёәғқңөұүһі]*/g, 'halyk'], [/жусан[а-яёәғқңөұүһі]*/g, 'jusan'], [/форте[а-яё]*/g, 'forte'],
  [/альф[аеуы]?(?![а-яё])/g, 'alfa'], [/фридом[а-яё]*/g, 'freedom'], [/сбер[а-яё]*/g, 'sber'], [/бцк(?![а-яё])/g, 'bcc'],
  [/тинькоф+[а-яё]*/g, 'tinkoff'], [/евразийск[а-яё]*/g, 'eurasian'], [/хоум\s*кредит[а-яё]*/g, 'home credit'],
];
function bankNorm(s: string): string {
  return BANK_SPELLINGS.reduce((x, [re, latin]) => x.replace(re, latin), s.toLowerCase());
}

/** Where the text says the first word of a name of several words («каспи» for «Kaspi Gold»), or -1. */
function firstWordAt(lower: string, name: string): number {
  const first = name.trim().split(/\s+/);
  if (first.length < 2 || first[0].length < 4) return -1;
  const stem = first[0].length > 4 ? first[0].slice(0, first[0].length - 2) : first[0];
  const m = new RegExp(`(?:^|[^${L}])(${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`).exec(lower);
  return m ? m.index + m[0].length - m[1].length : -1;
}

const ACCOUNT_TYPE_BY_HINT: Record<string, string> = { 'Наличные': 'cash', 'Банк': 'card', 'Депозит': 'savings', 'Кредит': 'loan' };

/**
 * Finds the account the text names: by its name, or by a word like «наличными» / «картой» when
 * exactly one account is of that kind. Null when it is unclear, so the user can be asked.
 */
export function findAccountInText(text: string, accounts: { id: string; name: string; type: string }[]): string | null {
  const lower = bankNorm(text);
  const byName = [...accounts].sort((x, y) => y.name.length - x.name.length).find(a => namesAccount(lower, bankNorm(a.name)));
  if (byName) return byName.id;
  // Only the first word of a longer name, when it points to one account.
  const loose = accounts.filter(a => firstWordAt(lower, bankNorm(a.name)) >= 0);
  if (loose.length === 1) return loose[0].id;
  for (const [keywords, hint] of ACCOUNT_KEYWORDS) {
    if (!keywords.some(kw => hasKeyword(lower, kw)) && lower !== hint.toLowerCase()) continue;
    return soleOfKind(hint, accounts) ?? null;
  }
  return null;
}

/** The user's only account of a kind («cash», «card»…); undefined when there are none or several. */
function soleOfKind(hint: string, accounts: { id: string; type: string }[]): string | undefined {
  const ofKind = accounts.filter(a => a.type === ACCOUNT_TYPE_BY_HINT[hint]);
  return ofKind.length === 1 ? ofKind[0].id : undefined;
}

/** The accounts the text names by their own names, in the order they are said. */
function accountsInOrder(text: string, accounts: { id: string; name: string; type: string }[]): string[] {
  const lower = bankNorm(text);
  const words: { w: string; at: number }[] = [];
  for (const m of lower.matchAll(WORD)) words.push({ w: m[0], at: m.index! });   // a copy of WORD: its lastIndex stays 0
  const found = accounts.map(a => {
    const n = bankNorm(a.name).trim();
    let at = n ? lower.indexOf(n) : -1;
    if (at < 0 && n && !/\s/.test(n)) {
      const stem = n.length > 4 ? n.slice(0, n.length - 2) : n;
      at = words.find(x => x.w.startsWith(stem))?.at ?? -1;
    }
    if (at < 0) at = firstWordAt(lower, n);
    return { id: a.id, at, len: n.length };
  }).filter(x => x.at >= 0);
  // A kind of account («наличные», «cash», «現金») counts when the user has one account of that kind.
  for (const [keywords, hint] of ACCOUNT_KEYWORDS) {
    const id = soleOfKind(hint, accounts);
    if (!id || found.some(f => f.id === id)) continue;
    const at = Math.min(...keywords.map(kw => keywordAt(lower, kw)).filter(i => i >= 0));
    if (Number.isFinite(at)) found.push({ id, at, len: 0 });
  }
  found.sort((x, y) => x.at - y.at || y.len - x.len);
  // «Kaspi Gold» and «Kaspi» found at the same place: the longer name is the one said.
  return found.filter((x, i) => i === 0 || x.at !== found[i - 1].at).map(x => x.id);
}

/**
 * The two accounts of a spoken transfer: from the words after «с» / «из» and «на» / «в»;
 * failing that, the accounts in the order they are named, the first giving and the second getting.
 */
export function findTransferAccounts(
  text: string, fromHint: string | null, toHint: string | null, accounts: { id: string; name: string; type: string }[],
): { from: string | null; to: string | null } {
  let from = fromHint ? findAccountInText(fromHint, accounts) : null;
  let to = toHint ? findAccountInText(toHint, accounts) : null;
  if (from && from === to) to = null;
  const named = accountsInOrder(text, accounts);
  if (!from) from = named.find(id => id !== to) ?? null;
  if (!to) to = named.find(id => id !== from) ?? null;
  return { from, to };
}

// Words before the account the money leaves and the one it goes to («с … на …», «from … to …»,
// «von … auf …», «de … a …», «da … a …»).
const FROM_WORDS = 'с|со|из|изо|from|von|vom|aus|de|desde|del|da|dal|dalla|dallo|dai';
const TO_WORDS = 'на|в|во|to|into|onto|auf|nach|zu|zum|zur|ins|in|a|al|hacia|ai|agli|alla|allo|su|sul|sulla|nel|nella|verso';
const FROM_PART = new RegExp(`\\s(?:${FROM_WORDS})\\s+(.+?)(?=\\s(?:${TO_WORDS})\\s|$)`);
const TO_PART = new RegExp(`\\s(?:${TO_WORDS})\\s+(.+?)(?=\\s(?:${FROM_WORDS})\\s|$)`);
// Taking out cash: the money goes to the cash account.
const WITHDRAW = /снял|сняла|снять|сними|обналич|шештім|шешіп|ақша шеш|withdr|took out|cash(?:ed)? out|abgehoben|abheben|retir[ée]|saqu[ée]|retirar|sacar|prelevat|preliev|çekt|para çek|引き出|下ろし|おろし|取现|取款|提现/;

/** Where a transfer goes from and to, as said: «с каспи на депозит», «from Kaspi to cash», «kaspi'den», «Kaspiから現金へ». */
function splitTransfer(text: string): { from: string | null; to: string | null } {
  const lower = ` ${text.toLowerCase().replace(/[,.!?;:]/g, ' ').replace(/['’]/g, '')} `;
  let from = lower.match(FROM_PART)?.[1].trim() || null;
  let to = lower.match(TO_PART)?.[1].trim() || null;
  // Japanese and Chinese: «Xから Yへ», «从X转到Y».
  if (!from) from = lower.match(/^(.+?)から/)?.[1].trim() || lower.match(/(?:从|由)(.+?)(?:转|到|至|给|取|$)/)?.[1].trim() || null;
  if (!to) to = lower.match(/から(.+?)(?:へ|に|まで)/)?.[1].trim() || lower.match(/(?:转到|转入|到|至)(.+)$/)?.[1].trim() || null;
  // Turkish and Kazakh mark «from» with an ending: «kaspiden», «каспиден»; the other account is found by order.
  if (!from) from = (lower.match(WORD) ?? []).find(w => w.length > 4 && /(?:dan|den|tan|ten|дан|ден|тан|тен|нан|нен)$/.test(w)) ?? null;
  // «Снял с карты» puts the money in cash; «пополнил депозит» names the account it goes to.
  if (!to && WITHDRAW.test(lower)) to = 'cash';
  if (!to) to = lower.match(/(?:пополнил[аи]?|topped up|top up)\s+(\S+)/)?.[1] ?? null;
  return { from, to };
}

function parseCategoryId(text: string, type: 'expense' | 'income', _customCategoryNames: string[] = []): string | null {
  return findCategoryInText(text, type);
}

function parseAccountHint(text: string, accountNames: string[] = []): string | null {
  const lower = text.toLowerCase();
  // Check real account names first
  for (const name of accountNames) {
    if (lower.includes(name.toLowerCase())) return name;
  }
  for (const [keywords, hint] of ACCOUNT_KEYWORDS) {
    if (keywords.some(kw => hasKeyword(lower, kw))) return hint;
  }
  return null;
}

const MONTH_NAMES: Record<string, number> = {
  'январ': 0, 'феврал': 1, 'март': 2, 'апрел': 3, 'май': 4, 'мая': 4,
  'июн': 5, 'июл': 6, 'август': 7, 'сентябр': 8, 'октябр': 9, 'ноябр': 10, 'декабр': 11,
};

// A date in figures: «12.12.26», «12/12/2026», «2026-12-12».
const NUM_DATE = /(?:^|[^\d.,])((\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})|(\d{4})-(\d{2})-(\d{2}))(?![\d.,]?\d)/;

function numericDate(text: string): { date: string; at: number; len: number } | null {
  const m = NUM_DATE.exec(text);
  if (!m) return null;
  const [y, mo, d] = m[5] ? [+m[5], +m[6], +m[7]] : [m[4].length === 2 ? 2000 + +m[4] : +m[4], +m[3], +m[2]];
  const dt = new Date(y, mo - 1, d);
  if (mo < 1 || mo > 12 || dt.getDate() !== d) return null;
  return { date: format(dt, 'yyyy-MM-dd'), at: m.index + m[0].length - m[1].length, len: m[1].length };
}

const DAYS_AGO = /(\d+)\s*дн[еяей][а-яё]*(?:\s+назад)?/;
/** «5 декабря»: the day and the month's name with its ending («март» → «марта», but not «мартини»). */
const monthDate = (prefix: string) => new RegExp(`(?<!\\d)(\\d{1,2})\\s*${prefix}[а-яё]{0,2}(?![а-яё])`);

/** The text without the numbers of its date («3 дня назад», «5 декабря», «12.12.26»), so they are not
 * taken for the amount; blanks keep the length and the positions. */
function blankDate(text: string): string {
  const num = numericDate(text);
  if (num) return text.slice(0, num.at) + ' '.repeat(num.len) + text.slice(num.at + num.len);
  for (const re of [DAYS_AGO, ...Object.keys(MONTH_NAMES).map(monthDate)]) {
    const m = re.exec(text.toLowerCase());
    if (m) return text.slice(0, m.index) + ' '.repeat(m[0].length) + text.slice(m.index + m[0].length);
  }
  return text;
}

function parseDate(text: string): string {
  const lower = text.toLowerCase();
  const today = new Date();
  const num = numericDate(text);
  if (num) return num.date;
  if (lower.includes('сегодня') || lower.includes('сейчас')) return format(today, 'yyyy-MM-dd');
  // «Позавчера» contains «вчера», so it goes first.
  if (lower.includes('позавчера')) return format(subDays(today, 2), 'yyyy-MM-dd');
  if (lower.includes('вчера')) return format(subDays(today, 1), 'yyyy-MM-dd');
  const daysAgoMatch = lower.match(DAYS_AGO);
  if (daysAgoMatch) return format(subDays(today, parseInt(daysAgoMatch[1])), 'yyyy-MM-dd');
  for (const [prefix, month] of Object.entries(MONTH_NAMES)) {
    const m = lower.match(monthDate(prefix));
    if (m) {
      const day = parseInt(m[1]);
      const d = new Date(today.getFullYear(), month, day);
      if (isValid(d) && d <= today) return format(d, 'yyyy-MM-dd');
    }
  }
  return format(today, 'yyyy-MM-dd');
}

// The note is only what the user dictates after an explicit command:
// "добавь в заметку …", "добавь в заметки …", "запиши в заметку …", "в заметку …", "заметка: …".
// Speech recognizers vary the wording and punctuation ("Добавь в заметку:", "в заметке", "взаметку", "заметка —"),
// so any form of «заметка» / «примечание» / «комментарий» counts, with or without a verb in front.
const NOTE_COMMAND = /(?:^|[\s.,!?;:])(?:(?:добав\S*|запиш\S*|внес\S*|сделай|пометь)\s+)?(?:во?\s*)?(?:заметк|примечани|комментари)[а-яё]*[\s:,.!?\-—]*/i;

export function splitNote(text: string): { main: string; note: string } {
  const m = NOTE_COMMAND.exec(text);
  if (!m) return { main: text, note: '' };
  const note = text.slice(m.index + m[0].length).trim().replace(/\s+/g, ' ');
  return { main: text.slice(0, m.index).trim(), note: note.charAt(0).toUpperCase() + note.slice(1) };
}

export function parseVoiceInput(
  text: string,
  options: { accountNames?: string[]; customCategoryNames?: string[]; currencies?: string[] } = {}
): ParsedTransaction {
  if (!text.trim()) {
    return { amount: null, currency: null, type: 'expense', categoryId: null, accountHint: null, toAccountHint: null,
      date: format(new Date(), 'yyyy-MM-dd'), note: '', confidence: 0 };
  }
  const { main, note } = splitNote(text);
  // The date's numbers are not the amount: «5 долларов на еду 12.12.26», «3 дня назад такси 2000».
  const forAmount = blankDate(main);
  const found = findAmount(forAmount);
  const amount = found ? found.value : null;
  const currency = found ? currencyNear(forAmount, found.start, found.end, options.currencies) : null;
  const type = parseType(main);
  const date = parseDate(main);
  // A transfer has no category, only the two accounts.
  const transfer = type === 'transfer' ? splitTransfer(main) : null;
  // The category is looked for without the amount, its currency and the account's name: «со счёта
  // Т-карта потрачено 100 лир» names no category, and the user is asked for one.
  let forCategory = forAmount;
  if (found) {
    let end = found.end;
    if (currency) end += /^\s*\S*/.exec(forAmount.slice(end))![0].length;
    forCategory = forAmount.slice(0, found.start) + ' ' + forAmount.slice(end);
  }
  for (const name of options.accountNames ?? []) {
    if (name.trim()) forCategory = forCategory.replace(new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  }
  const categoryId = type === 'transfer' ? null : parseCategoryId(forCategory, type, options.customCategoryNames ?? []);
  const accountHint = transfer ? transfer.from : parseAccountHint(main, options.accountNames ?? []);
  const toAccountHint = transfer ? transfer.to : null;

  let confidence = 0;
  if (amount !== null && amount > 0) confidence += 0.5;
  if (categoryId || (transfer && transfer.from && transfer.to)) confidence += 0.3;
  if (accountHint) confidence += 0.1;
  if (date !== format(new Date(), 'yyyy-MM-dd')) confidence += 0.1;

  return { amount, currency, type, categoryId, accountHint, toAccountHint, date, note, confidence };
}

export interface AIOptions {
  apiKey: string;
  provider: string;
  model: string;
  baseUrl: string;
}

const NOTE_RULES = `Исправь ошибки распознавания речи (слова, похожие по звучанию, слитные и разорванные слова), расставь знаки препинания и заглавные буквы.
Не добавляй ничего от себя, не сокращай, не пересказывай и не меняй смысл. Числа пиши цифрами.`;

/** One turn of a conversation with the model; a user turn may carry a picture (base64). */
export interface AIMessage {
  role: 'user' | 'assistant';
  text: string;
  image?: { base64: string; mime: string };
}

export interface AskOptions {
  maxTokens?: number;
  /** How hard a Claude model thinks before answering. */
  effort?: 'low' | 'medium' | 'high';
}

/** «Стандартный ИИ»: free models through the user's own OpenRouter sign-in (src/utils/openrouter.ts). */
export const STANDARD_AI = 'standard';
const STANDARD_URL = 'https://openrouter.ai/api/v1';
/** OpenRouter picks a free model for each request that can do it (reads a photo when there is one). */
const STANDARD_MODEL = 'openrouter/free';

/** The AI settings from the app settings, or null when the user has not set them up. */
export function aiOptionsFrom(s: Pick<AppSettings, 'aiMode' | 'aiStandardKey' | 'aiApiKey' | 'aiProvider' | 'aiModel' | 'aiBaseUrl'>): AIOptions | null {
  if (s.aiMode === 'off') return null;
  if (s.aiMode === 'standard') {
    return s.aiStandardKey ? { apiKey: s.aiStandardKey, provider: STANDARD_AI, model: STANDARD_MODEL, baseUrl: STANDARD_URL } : null;
  }
  if (!(s.aiApiKey && s.aiProvider && s.aiModel)) return null;
  return { apiKey: s.aiApiKey, provider: s.aiProvider, model: s.aiModel, baseUrl: (s.aiBaseUrl || '').replace(/\/+$/, '') };
}

/** Sends a conversation to the configured AI provider and returns the text of its reply. */
export async function askAIChat(options: AIOptions, system: string, messages: AIMessage[], opts: AskOptions = {}): Promise<string> {
  const isAnthropic = options.provider === 'anthropic';
  const url = isAnthropic ? `${options.baseUrl}/messages` : `${options.baseUrl}/chat/completions`;

  let body: string;
  let headers: Record<string, string>;

  if (isAnthropic) {
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': options.apiKey,
      'anthropic-version': '2023-06-01',
    };
    // Browser and desktop builds call the API straight from the page.
    if (Platform.OS === 'web') headers['anthropic-dangerous-direct-browser-access'] = 'true';
    body = JSON.stringify({
      model: options.model,
      // Room for the model's thinking before the answer; low effort keeps it quick.
      max_tokens: opts.maxTokens ?? 2000,
      output_config: { effort: opts.effort ?? 'low' },
      system,
      messages: messages.map(m => ({
        role: m.role,
        content: m.image
          ? [
              { type: 'image', source: { type: 'base64', media_type: m.image.mime, data: m.image.base64 } },
              { type: 'text', text: m.text },
            ]
          : m.text,
      })),
    });
  } else {
    headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${options.apiKey}`,
    };
    body = JSON.stringify({
      model: options.model,
      // OpenAI's own models count their reasoning in the limit and accept only the newer name for it.
      ...(options.provider === 'openai'
        ? { max_completion_tokens: Math.max(opts.maxTokens ?? 2000, 4000) }
        : options.provider === STANDARD_AI
          ? { max_tokens: Math.max(opts.maxTokens ?? 2000, 4000) }
          : { max_tokens: Math.min(opts.maxTokens ?? 800, 4000) }),
      messages: [
        { role: 'system', content: system },
        ...messages.map(m => ({
          role: m.role,
          content: m.image
            ? [
                { type: 'text', text: m.text },
                { type: 'image_url', image_url: { url: `data:${m.image.mime};base64,${m.image.base64}` } },
              ]
            : m.text,
        })),
      ],
    });
  }

  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers, body });
  } catch {
    throw new Error(tr('нет связи с сервисом ИИ'));
  }
  if (!response.ok) {
    const standard = options.provider === STANDARD_AI;
    const reason = response.status === 401 ? (standard ? tr('подключение к ИИ больше не действует: подключите его заново в «ИИ / API»') : tr('неверный API-ключ'))
      : response.status === 404 ? (standard ? tr('нет доступной бесплатной модели: попробуйте позже или разрешите бесплатные модели на openrouter.ai → Settings → Privacy') : tr('неверный адрес или модель'))
      : response.status === 413 ? tr('слишком большой запрос (фото)')
      : response.status === 429 ? (standard ? tr('бесплатные запросы на сейчас закончились (до 20 в минуту и 50 в день), попробуйте позже') : tr('превышен лимит запросов, попробуйте позже'))
      : response.status === 400 && messages.some(m => m.image) ? tr('модель не принимает фото или фото не подошло: выберите модель с поддержкой изображений')
      : tr('сервис ответил ошибкой {status}', { status: response.status });
    throw new Error(reason);
  }
  const data = await response.json();

  // Claude's reply can start with a thinking block: take the text blocks, not the first one.
  const content: string | undefined = isAnthropic
    ? data.content?.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
    : data.choices?.[0]?.message?.content;
  if (!content) throw new Error(tr('сервис ИИ вернул пустой ответ'));
  return content;
}

/** One question, one answer. */
function askAI(options: AIOptions, system: string, user: string): Promise<string> {
  return askAIChat(options, system, [{ role: 'user', text: user }]);
}

/** The first JSON object or array in a model's reply (it may wrap it in ``` or prose). */
export function extractJson(reply: string): any {
  const start = reply.search(/[[{]/);
  if (start < 0) throw new Error(tr('сервис ИИ ответил не по формату'));
  const open = reply[start], close = open === '{' ? '}' : ']';
  const end = reply.lastIndexOf(close);
  try {
    return JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error(tr('сервис ИИ ответил не по формату'));
  }
}

export async function parseVoiceInputWithAI(
  text: string,
  options: AIOptions & {
    accountNames?: string[];
    categories?: { id: string; name: string }[];
  }
): Promise<ParsedTransaction> {
  const today = format(new Date(), 'yyyy-MM-dd');
  // The note is only what followed "добавь в заметку"; the model just tidies it up.
  const { main, note } = splitNote(text);
  const categories = options.categories ?? [];
  const systemPrompt = `Ты разбираешь расшифровку голосовой команды для приложения учёта финансов.
Текст может быть на любом языке (русском, английском, казахском, немецком, испанском, итальянском, турецком, японском, китайском), получен распознаванием речи и может содержать ошибки распознавания: учитывай похожие по звучанию слова.
Счета пользователя: ${(options.accountNames ?? []).join(', ') || 'нет'}.
Категории пользователя: ${categories.map(c => c.name).join(', ') || 'нет'}.
Сегодня: ${today}. «Вчера», «позавчера», «3 дня назад», «5 декабря» считай от этой даты.

Сообщение пользователя состоит из команды и, возможно, заметки.
Из команды извлеки операцию. Заметку не разбирай как операцию, а только приведи в порядок:
${NOTE_RULES}

Ответь только JSON-объектом без пояснений, в таком виде:
{"amount": число или null, "currency": трёхбуквенный код ISO 4217 или null, "type": "expense", "income" или "transfer", "category": название категории или null, "account": название счёта или null, "toAccount": название счёта или null, "date": "YYYY-MM-DD", "note": исправленная заметка или ""}
"currency" — валюта, названная вместе с суммой («5 долларов» — "USD", «20 евро» — "EUR", «100 лир» — "TRY", «5ドル» — "USD"). Если валюта у суммы не названа, ставь null: название счёта (например, «Т-доллары») — не валюта суммы.
Названия категории и счёта пиши точно так, как они даны в списках выше. Если подходящих нет, ставь null.
"transfer" — перевод между счетами пользователя: «перевёл с Каспи на депозит», «перекинул 5000 на карту», «снял наличные с карты», «пополнил депозит».
Для перевода "account" — счёт, с которого деньги ушли, "toAccount" — счёт, на который пришли, "category" — null. Снятие наличных — перевод на счёт наличных.
«Мне перевели», «перевод от Ивана», «пришёл перевод» — это доход ("income"), а не перевод. Для дохода и расхода "toAccount" — null.
Категорию указывай, только если она названа или однозначно следует из сказанного (например, «бензин» — транспорт, «аптека» — здоровье).
Если категория не названа и по смыслу неясна, обязательно ставь null: пользователя спросят отдельно. Не угадывай.`;

  const user = note ? `Команда: ${main}\nЗаметка: ${note}` : `Команда: ${main}\nЗаметка: нет`;
  const content = await askAI(options, systemPrompt, user);

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error(tr('сервис ИИ ответил не по формату'));
  const parsed = extractJson(jsonMatch[0]);

  const byName = (name: unknown) => {
    if (typeof name !== 'string') return null;
    const lower = name.trim().toLowerCase();
    return categories.find(c => c.name.toLowerCase() === lower)?.id ?? null;
  };
  const date = typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today;
  // Keep the user's own words if the model dropped the note or returned one when none was dictated.
  const cleanNote = note && typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : note;

  return {
    amount: typeof parsed.amount === 'number' && parsed.amount > 0 ? parsed.amount : null,
    currency: isCurrencyCode(parsed.currency) ? parsed.currency : null,
    type: parsed.type === 'income' || parsed.type === 'transfer' ? parsed.type : 'expense',
    categoryId: parsed.type === 'transfer' ? null : byName(parsed.category),
    accountHint: typeof parsed.account === 'string' ? parsed.account : null,
    toAccountHint: parsed.type === 'transfer' && typeof parsed.toAccount === 'string' ? parsed.toAccount : null,
    date,
    note: cleanNote,
    confidence: 0.9,
  };
}

/** Tidies up a dictated note: fixes recognition errors and punctuation without changing the meaning. */
export async function cleanNoteWithAI(text: string, options: AIOptions): Promise<string> {
  const system = `Тебе дают заметку к финансовой операции, надиктованную голосом на русском языке и распознанную автоматически.
${NOTE_RULES}
Ответь только исправленным текстом заметки, без кавычек и пояснений.`;
  const reply = (await askAI(options, system, text)).trim().replace(/^["«]|["»]$/g, '').trim();
  // A reply wildly longer than the input means the model went off script; keep the original then.
  return reply && reply.length <= text.length * 2 + 20 ? reply : text;
}

/**
 * Picks an item (a category or an account) from the user's spoken answer to "which one?".
 * Returns its id, or null if the answer matches none of them.
 */
export async function pickFromListWithAI(
  answer: string,
  operation: string,
  what: 'категорию' | 'счёт',
  items: { id: string; name: string }[],
  options: AIOptions,
): Promise<string | null> {
  const system = `Пользователь записывает финансовую операцию. Его спросили, на какой ${what} её записать, и он ответил голосом.
Ответ распознан автоматически и может содержать ошибки распознавания: учитывай похожие по звучанию слова.
Варианты: ${items.map(c => c.name).join(', ')}.
Выбери вариант, который назвал или имел в виду пользователь. Ответь только его названием точно как в списке, без пояснений.
Если ни один не подходит, ответь словом «нет».`;
  const reply = (await askAI(options, system, `Операция: ${operation}\nОтвет пользователя: ${answer}`))
    .trim().replace(/^["«]|["».]$/g, '').trim().toLowerCase();
  return items.find(c => c.name.toLowerCase() === reply)?.id ?? null;
}

// ---------- receipts ----------

export interface ReceiptItem {
  name: string;
  amount: number;
  categoryId: string | null;
}

export interface ParsedReceipt {
  store: string;
  date: string | null;   // YYYY-MM-DD
  total: number | null;
  items: ReceiptItem[];
}

/**
 * Reads a photo of a receipt: the store, the date, each purchase with its price, and the
 * category every purchase belongs to (from the user's own expense categories).
 */
export async function parseReceiptWithAI(
  image: { base64: string; mime: string },
  options: AIOptions,
  categories: { id: string; name: string }[],
): Promise<ParsedReceipt> {
  const system = `Ты читаешь фото кассового чека для приложения учёта расходов.
Категории расходов пользователя: ${categories.map(c => c.name).join(', ')}.
Извлеки магазин, дату, итоговую сумму и каждую позицию с её итоговой ценой (с учётом количества и скидки на позицию).
Каждой позиции назначь самую подходящую категорию из списка, точно как она написана. Если ни одна не подходит, ставь null.
Скидки на весь чек распредели по позициям пропорционально, чтобы сумма позиций совпала с итогом.
Ответь только JSON без пояснений:
{"store": "название или пусто", "date": "YYYY-MM-DD" или null, "total": число или null, "items": [{"name": "краткое понятное название", "amount": число, "category": "категория" или null}]}
Если на фото не чек или он нечитаем, верни {"store": "", "date": null, "total": null, "items": []}.`;
  const reply = await askAIChat(options, system, [{ role: 'user', text: 'Разбери этот чек.', image }], { maxTokens: 6000, effort: 'low' });
  const data = extractJson(reply);
  const byName = new Map(categories.map(c => [c.name.toLowerCase(), c.id]));
  const num = (v: any) => {
    const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(x) ? x : null;
  };
  const items: ReceiptItem[] = (Array.isArray(data.items) ? data.items : [])
    .map((i: any) => ({
      name: String(i.name ?? '').trim() || 'Покупка',
      amount: num(i.amount) ?? 0,
      categoryId: i.category ? byName.get(String(i.category).toLowerCase()) ?? null : null,
    }))
    .filter((i: ReceiptItem) => i.amount > 0);
  return {
    store: String(data.store ?? '').trim(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date ?? '')) ? data.date : null,
    total: num(data.total),
    items,
  };
}
