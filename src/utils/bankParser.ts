// A bank notification → a draft operation. Everything happens on the phone; nothing is sent anywhere.
//
// The banks do not publish the wording of their notifications, so the rules are general: an amount
// with a currency that is not a balance or a bonus, a word (or a sign) saying whether the money came
// or went (src/utils/bankWords.ts), and the name of the shop. When the words don't tell, there is no
// draft: the text is kept in the list «Не распознаны» (src/store/useBankStore.ts) instead.
import { ADVERT, CASH, CODE, EXPENSE, GIVEN_BACK, HAS_BALANCE, INCOME, MOVED, NOT_IT, NOT_IT_AFTER, NOT_YET, REFUSED } from './bankWords';

export interface ParsedBank {
  type: 'expense' | 'income';
  amount: number;
  currency: string;
  /** The shop or the person. */
  note: string;
  /** Money taken out in cash. */
  cash: boolean;
  /** The last digits of the card. */
  card?: string;
}

/** How the currencies are written, besides their codes. */
const SIGNS: Record<string, string> = {
  KZT: '₸|[Тт]г|[Тт]енге|[Тт]еңге', RUB: '₽|[Рр]уб(?:лей|ля|ль)?\\.?|RUR|[Рр]\\.?', EUR: '€|[Ee]uros?', GBP: '£', TRY: '₺|TL', GEL: '₾|ლარი',
  KGS: '[Сс]ом', UZS: "[Сс]ум|[Сс]ўм|[Ss]o'm", UAH: '₴|[Гг]рн\\.?', BYN: 'Br', AMD: '֏|դրամ|[Дд]рам', AZN: '₼', MDL: '[Ll]ei', TJS: '[Сс]омони|[Сс]мн', TMT: '',
  CHF: 'S?Fr\\.', CNY: '元|人民币|RMB', KRW: '원|₩', JPY: '円', BRL: 'R\\$|reais', USD: 'US\\$|U\\$[SD]', CAD: 'CA?\\$', AUD: 'AU?\\$', ARS: 'AR\\$', COP: 'COP\\$',
  SEK: '', NOK: '', DKK: '', ISK: '', PLN: 'zł', CZK: 'Kč', HUF: 'Ft', RON: '', INR: '₹', ILS: '₪', THB: '฿', VND: '₫', HKD: 'HK\\$', SGD: 'S\\$', NZD: 'NZ\\$', AED: '', EGP: '', IDR: '', MXN: 'MX\\$',
};
/** Signs several currencies share: the bank's own one is meant, else the first. */
const SHARED: [RegExp, string[]][] = [
  [/^\$$/, ['USD', 'CAD', 'AUD', 'COP', 'ARS', 'MXN', 'HKD', 'SGD', 'NZD']],
  [/^¥$/, ['CNY', 'JPY']],
  [/^kr/i, ['SEK', 'NOK', 'DKK', 'ISK']],
  [/^(?:манат|manat)/i, ['AZN', 'TMT']],
  [/^som$/i, ['KGS', 'UZS']],
  [/^pesos?$/i, ['COP', 'ARS', 'MXN']],
];
const SHARED_SIGNS = '\\$|¥|[Kk]r(?:oner|onor|ónur)?\\.?|[Мм]анат|[Mm]anat|[Ss]om|[Pp]esos?';
// «try» is a word too, so only capitals mean the lira.
const names = (code: string) => [code, ...(code === 'TRY' ? [] : [code.toLowerCase(), code[0] + code.slice(1).toLowerCase()]), ...(SIGNS[code] ? [SIGNS[code]] : [])].join('|');
const BY_NAME = Object.keys(SIGNS).map(code => [new RegExp(`^(?:${names(code)})$`), code] as const);
const UNIT = `${Object.keys(SIGNS).map(names).join('|')}|${SHARED_SIGNS}`;
const NUM = "(?<!\\d)(?<!\\d[.,])(?:\\d{1,3}(?:[ \\u00A0\\u202F',.]\\d{3})+(?!\\d)(?:[.,]\\d{1,2})?|\\d{1,2}(?:,\\d{2})+,\\d{3}(?:\\.\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?![.,]?\\d)";
/** Letters that would make a currency a part of a word; 元 and 원 stand among letters all the time. */
const ABC = 'A-Za-zÀ-ɏЀ-ӿ԰-֏Ⴀ-ჿ';
// A sign counts when it touches the amount or begins the line: « - » between words is a dash.
const SIGN = '(?:(?<![^\\s(:])([+\\-−–])|(?<=^)([+\\-−–])\\s)?';
const AMOUNT = new RegExp(`${SIGN}(?:(${NUM})\\s?(${UNIT})(?![${ABC}])|(?<![${ABC}])(${UNIT})\\s?([+\\-−–]?)\\s?(${NUM})(?:\\s?([A-Z]{3}|元)(?![${ABC}]))?)`, 'gmu');

function currencyOf(unit: string, home?: string): string | undefined {
  const own = BY_NAME.find(([re]) => re.test(unit))?.[1];
  if (own) return own;
  const list = SHARED.find(([re]) => re.test(unit))?.[1];
  return list && (home && list.includes(home) ? home : list[0]);
}

/** «12 500,50», «1,234.56», «5.000», «1'250.00» → a number. */
export function readNumber(s: string): number {
  const t = s.replace(/[\s\u00A0\u202F']/g, '');
  const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(t)!;
  return Number(m[1].replace(/[.,]/g, '') + (m[2] ? `.${m[2]}` : ''));
}

const CARD = /(?:[*•·]{1,4}\s?|(?<![\p{L}\d])#\s?|(?<!\p{L})[xх]{1,4}\s?|(?<!\p{L})(?:карт\p{L}*|kart[ae]?|card|visa|mir|мир|mastercard)[\s:-]\s?(?:№\s?)?|(?:visa|mir|мир)(?=\d{4})|ending (?:in |with )?|terminad[ao] en |final |endet auf |endziffern? |(?:尾号|账户|账号|末尾)[为:]?\s?)(\d{4})(?![\d.,]\d|[\d\p{L}])/iu;
const CARD_ALL = new RegExp(CARD.source, 'giu');

/** Words that say what happened or belong to the bank, not to the shop. */
const NOISE = new RegExp(`^(?:${[
  'вам|перевел\\p{L}*|клиент\\p{L}*|налич\\p{L}*|банкомат\\p{L}*|успешн\\p{L}*|сумма|карт\\p{L}*|сч[её]т\\p{L}*|операци\\p{L}*|доступн\\p{L}*|остат\\p{L}*|баланс\\p{L}*|сатып|алу|аударым\\p{L}*|қалдық|на|в|во|от|с|со|из|для|по|у|з|рахун\\p{L}*',
  'kaspi(?:\\.kz)?|gold|halyk|homebank|\\p{L}*bank|\\p{L}*банк|visa|mastercard|debit|credit|amount|cards?|account|acct|available|balance|successful\\p{L}*|completed|approved|summa|miqdor|qoldiq|karta\\p{L}*|chil|mcc:?\\d*|data|tel|dostupno|ostatok',
  'ach|atm|otmena|platy|\\p{L}*card|le|informa|y|ya|hjá|'
    + Object.keys(SIGNS).join('|'),
  'at|to|from|in|on|of|for|the|a|an|you|your|was|were|has|have|been|made|with|via|by|and',
  'karte|konto|betrag|bei|von|an|auf|mit|der|die|das|ihre?r?|deine?r?|du|sie|hast|haben|eur|carte|compte|montant|chez|de|du|la|le|les|un|une|votre|par|vers|vous|avez|en|el|los|con|tu|su|por|para|has|tarjeta|cuenta|monto|valor|no|na|em|do|da|dia|cartão|conta|você|uma?|presso|il|lo|hai|carta|importo|per|di|bij|van|aan|naar|je|hebt|met|rekening|pas|på|hos|till|til|från|fra|kort\\p{L}*|har|med|kortti\\p{L}*|tili\\p{L}*|google|apple|pay|wallet|aprovad[ao]|realizad[ao]|confirmad[ao]',
  "ile|için|tutarında|yapıldı|tarihinde|hesab\\p{L}*",
  '\\p{L}*카드|\\p{L}*은행|승인취소|누적|잔액|님|현대|신한|삼성|롯데|국민|우리|하나|알림|체크|[(\\[]?web발신[)\\]]?',
].join('|')})$`, 'iu');
const DATE_TIME = /\d{1,4}[./-]\d{1,2}[./-]\d{2,4}(?:\s?г\.?)?|\d{1,2}[./]\d{1,2}|\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?(?:\s(?:[ECMP][DS]?T|CES?T|GMT|BST|UTC|MSK)(?!\p{L}))?|(?:à\s)?\d{1,2}h\d{2}(?:m\d{2}s)?/giu;
const CJK = /[\u3040-\u30FF\u4E00-\u9FFF]/u;

/** «Merchant: …» and the ways Chinese and Japanese name the other side. */
const NAMED = [
  /(?:利用先|加盟店|取引先|支払先|收款方|收款人|商户名?称?|付款方|merchant|comercio|estabelecimento|händler|commerçant)\s*[\]】:]\s*([^\n◇◆【|;]+)/iu,
  /在\s?【([^】\n]+)】/u, /tarihinde\s+(?:[\d-]*-\s?)?([^\n]+?)\s+(?:firmasında|işyerinde)/u,
  /付款给\s?([^,.\n|]+)/u, /来自\s?([^,.\n|]+?)的(?:转账|付款|汇款)/u, /向\s?([^,.\n|]+?)(?:付款|转账|支付|转出)/u, /用于\s?([^,.\n|]+)/u,
  /在\s?【?([^,.\n|】]+?)】?\s?(?:发生|消费|支付|支出)/u, /([^\s,.\n|]+)で\s?[¥\d]/u, /([^\s,.\n|]+?)(?:さん|様)から/u,
];
/** «at STARBUCKS on 12/03», «bei REWE mit Karte»: a name between a preposition and the next clause. */
const PLACE = new RegExp(`(?<!\\p{L})(?:at|with|to|from|bei|an|von|chez|à|vers|en|a|em|para|per:?|hjá|presso|da|de|bij|aan|van|på|hos|till|til|från|fra)\\s+(?!(?:the|your|an?|la|le|el|tu|su|deine?r?|ihre?r?|votre|sua|din|je)\\s)`
  + `([\\p{L}\\d][^\\n;,|()]{1,60}?)(?=\\s+(?:on(?=\\s+(?:\\d|your|the|card|debit|credit|[A-Z][a-z]{2}\\s))|at|with|using|via|for|from|card|ending|am|um|mit|auf|le|du|avec|par|con|el|por|desde|usando|com|dia|às|il|alle|op|met|om|den|med|kl\\.?|info:?|if|was|has|the)(?!\\p{L})|\\s*[.!](?:\\s|$)|[\\n;,|()]|:\\s|\\s[-–—]\\s|\\s*$)`, 'giu');
/** Not a shop but the card, the account or a message to the reader. */
const NOT_SHOP = /(?<!\p{L})(?:account|acct|konto|cuenta|cta|conta|compte|conto|rekening|card|karte|tarjeta|carta|carte|cartão|kort|tili|stop|view|visa|mastercard|apple pay|google pay)(?!\p{L})/iu;
/** «Reply STOP to end these alerts» and the like. */
const ADVICE = /(?<!\p{L})(?:reply|txt|text|view|call|visit|if you|not you|si no|se não|se non|wenn sie|falls)(?!\p{L})[^\n]*/giu;
/** «Anna sent you …»: the name ends where the verb begins. */
const VERB = /\s(?:(?:te|le|ti ha|vous a|hat dir|hat ihnen|heeft je|har)\s\p{L}+|(?:te|hat|sent|paid)(?:\s(?:dir|ihnen|you))?)$/iu;

/** The kind of money is worth keeping: «Зарплата». */
const KEEP = /^(?:зарплат|заработн|пенси|жалақы|salary|payroll|gehalt|lohn|salaire|nómina|sueldo|salário|stipendio|maaş|급여|给与)/iu;

const isNoise = (w: string) => !KEEP.test(w) && (NOISE.test(w) || !/[\p{L}\d]/u.test(w) || [INCOME, EXPENSE, MOVED, GIVEN_BACK].some(re => re.exec(w)?.index === 0));

/** Only the ends are trimmed: «Магазин на углу» keeps its «на». */
function trimmed(part: string): string {
  const words = part.replace(/[«»"“”【】]/g, ' ').trim().split(/\s+/).filter(Boolean);
  while (words.length && isNoise(words[0])) words.shift();
  // «Марат С»: a capital letter at the end is an initial, not a preposition.
  while (words.length && !/^\p{Lu}$/u.test(words[words.length - 1]) && isNoise(words[words.length - 1])) words.pop();
  // The number of the shop's terminal.
  if (words.length > 1 && /^#?\d{6,}$/.test(words[words.length - 1])) words.pop();
  return words.join(' ').replace(/[\s.,:;-]+$/, '').slice(0, 60);
}

function shopFrom(title: string, text: string): string {
  const full = `${text}\n${title}`;
  for (const re of NAMED) {
    const name = re.exec(full)?.[1]?.replace(AMOUNT, ' ').trim();
    if (name && /\p{L}{2}/u.test(name)) return name.slice(0, 60);
  }
  // What the rules above don't find in Chinese and Japanese can't be told from the rest of the text.
  if (CJK.test(text)) return '';
  const bare = (s: string) => s.replace(ADVICE, '').replace(AMOUNT, '\n').replace(CARD_ALL, '\n').replace(DATE_TIME, ' ').replace(/\([^)\n]*\)/g, '\n');
  for (const m of bare(text).matchAll(PLACE)) {
    const name = trimmed(m[1]);
    if (/\p{L}{2}/u.test(name) && !NOT_SHOP.test(m[1])) return name;
  }
  const parts = bare(full).split(/[\n;|()]|\.(?:\s|$)|,\s|:\s|\s[—–-]\s/)
    .filter(p => !/님\s*$/.test(p) && !NOT_SHOP.test(p)).map(p => trimmed(p.trim().replace(VERB, '')))
    // A clause of the sentence is not a name.
    .filter(p => /\p{L}{2}/u.test(p) && NOT_IT.exec(`${p} `)?.index !== 0 && p.split(' ').length < (/^\p{Ll}/u.test(p) ? 3 : 7));
  return parts[0] ?? '';
}

/** One kind of apostrophe and space; the wide forms of digits and letters become the usual ones. */
const plain = (s: string) => s.replace(/[，、]/g, ', ').replace(/。/g, '. ').replace(/；/g, '; ').normalize('NFKC').replace(/[’‘ʻʼ`´]/g, "'");

/**
 * The operation a notification tells about, or null when it is not one (or can't be told).
 * `home` is the currency of the bank's country: it tells the dollars, the crowns and the ¥ apart.
 */
export function parseBankNotification(title: string, text: string, home?: string): ParsedBank | null {
  title = plain(title);
  text = plain(text);
  const full = `${title}\n${text}`;
  if (REFUSED.test(full) || NOT_YET.test(full)) return null;
  const found: { sign: string; amount: number; currency: string }[] = [];
  for (const m of full.matchAll(AMOUNT)) {
    const at = m.index!;
    if (NOT_IT.test(full.slice(Math.max(0, at - 50), at)) || NOT_IT_AFTER.test(full.slice(at + m[0].length))) continue;
    const currency = (m[8] && currencyOf(m[8], home)) || currencyOf(m[4] ?? m[5], home);
    const amount = readNumber(m[3] ?? m[7]);
    if (currency && amount > 0) found.push({ sign: m[1] ?? m[2] ?? m[6] ?? '', amount, currency });
  }
  const it = found[0];
  if (!it) return null;
  const card = CARD.exec(full)?.[1];
  // The word that comes first decides: «Покупка. Получен кэшбэк» is spending.
  const inc = INCOME.exec(full), exp = EXPENSE.exec(full), back = GIVEN_BACK.test(full);
  const signed = it.sign === '+' ? 'income' : it.sign ? 'expense' : null;
  const known = inc || exp || back || MOVED.test(full);
  if (!signed && (!known || CODE.test(full) || (ADVERT.test(full) && !card && !HAS_BALANCE.test(full)))) return null;
  const type = back ? 'income' : signed ?? (inc && (!exp || inc.index <= exp.index) ? 'income' : 'expense');
  return { type, amount: it.amount, currency: it.currency, note: shopFrom(title, text), cash: type === 'expense' && CASH.test(full), ...(card ? { card } : {}) };
}
