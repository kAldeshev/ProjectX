// A bank notification → a draft operation. Everything happens on the phone; nothing is sent anywhere.
//
// The banks do not publish the wording of their notifications, so the rules are general: an amount
// with a currency that is not a balance or a bonus, a word (or a sign) saying whether the money came
// or went, and what is left of the text as the name of the shop. When the words don't tell, there is
// no draft: the text is kept in the list «Не распознаны» (src/store/useBankStore.ts) instead.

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

const CURRENCY: [RegExp, string][] = [
  [/^(?:₸|тг|тенге|теңге|kzt)$/i, 'KZT'], [/^(?:₽|руб\.?|рублей|рубля|р\.|rub|rur)$/i, 'RUB'], [/^(?:\$|usd)$/i, 'USD'],
  [/^(?:€|eur)$/i, 'EUR'], [/^(?:₺|try|tl)$/i, 'TRY'], [/^(?:£|gbp)$/i, 'GBP'], [/^(?:₾|gel)$/i, 'GEL'],
  [/^(?:kgs|сом)$/i, 'KGS'], [/^(?:uzs|сум)$/i, 'UZS'], [/^(?:cny|¥)$/i, 'CNY'], [/^aed$/i, 'AED'],
];
const UNIT = '₸|тг|тенге|теңге|KZT|₽|рублей|рубля|руб\\.?|RUB|RUR|\\$|USD|€|EUR|₺|TRY|TL|£|GBP|₾|GEL|KGS|сом|UZS|сум|CNY|¥|AED';
const NUM = '\\d{1,3}(?:[ \\u00A0\\u202F\',.]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const AMOUNT = new RegExp(`([+\\-−–])?\\s?(?:(${NUM})\\s?(${UNIT})(?![\\p{L}])|(?<![\\p{L}])(${UNIT})\\s?(${NUM}))`, 'giu');

/** «12 500,50», «1,234.56», «5.000» → a number. */
export function readNumber(s: string): number {
  const t = s.replace(/[\s\u00A0\u202F']/g, '');
  const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(t)!;
  return Number(m[1].replace(/[.,]/g, '') + (m[2] ? `.${m[2]}` : ''));
}

// Amounts after these words are not the operation itself.
const NOT_IT = /(?:доступн\p{L}*|остат\p{L}*|баланс\p{L}*|қалдық|қалды|қолжетімді|теңгерім|balance|available|комисс\p{L}*|бонус\p{L}*|кэшб[еэ]к\p{L}*|кешб[еэ]к\p{L}*|cashback|bonus\p{L}*|лимит\p{L}*|limit|долг\p{L}*|задолженност\p{L}*|\bfee|(?<!\p{L})(?:до|от))[^\d\n]{0,14}$/iu;
const BONUS_AFTER = /^\s*(?:бонус|кэшб|кешб|cashback|bonus)/iu;

const REFUSED = /отказ|отклон[её]н|недостаточно|не\s?успешн|не выполнен|не прош[её]л|не удал[оа]сь|отмен[её]н|declined|failed|rejected|insufficient|қабылданбады|жеткіліксіз/iu;
const ADVERT = /одобрен|рассрочк|акци[яию]|скидк|выгодн|оформите|получите|успейте|розыгрыш|предложени|apply now|offer|жеңілдік/iu;
const CODE = /(?:код|пароль|code|otp|құпиясөз)(?!\p{L})/iu;

const INCOME = /пополнен|зачислен|поступ(?:ил|лен)|получен|вам перев|перевод от|возврат|заработн|зарплат|пенси[яи]|salary|credited|received|refund|deposit|толықтыр|түсті|түсім|қайтар|жалақы/iu;
const EXPENSE = /покупк|оплат|списан|плат[её]ж|перевод|перевели|перевед[её]н|сняти|снято|выдач|purchase|payment|paid|spent|withdraw|debited|transfer|сатып ал|төлем|төлен|аудар|шешіп|шешу/iu;
const CASH = /сняти|снято|выдач\p{L}* нал|банкомат|withdraw|atm|шешіп ал|қолма-қол/iu;
const CARD = /(?:[*•·xх]{1,4}\s?|карт\p{L}*\s(?:№\s?)?)(\d{4})(?!\d)/iu;

/** Words that say what happened or belong to the bank, not to the shop. */
const NOISE = /^(?:вам|перевел\p{L}*|клиент\p{L}*|налич\p{L}*|банкомат\p{L}*|покупк\p{L}*|оплат\p{L}*|списан\p{L}*|плат[её]ж\p{L}*|перевод\p{L}*|снят\p{L}*|пополнен\p{L}*|зачислен\p{L}*|поступл\p{L}*|возврат\p{L}*|успешн\p{L}*|сумма|карт\p{L}*|сч[её]т\p{L}*|операци\p{L}*|доступн\p{L}*|остат\p{L}*|баланс\p{L}*|purchase|payment|paid|spent|transfer|withdrawal|refund|amount|card|account|available|balance|сатып\p{L}*|алу|төлем\p{L}*|аударым\p{L}*|қалдық|kaspi(?:\.kz)?|gold|halyk|homebank|bank|банк|visa|mastercard|на|в|во|от|с|со|из|для|по|at|to|from|in|on)$/iu;
const DATE_TIME = /\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?:\s?г\.?)?|\d{1,2}:\d{2}(?::\d{2})?/g;

function shopFrom(title: string, text: string): string {
  const clean = `${text}\n${title}`
    .replace(AMOUNT, '\n').replace(new RegExp(CARD.source, 'giu'), '\n').replace(DATE_TIME, ' ');
  const parts = clean.split(/[\n;|]|\.(?:\s|$)|,\s|:\s|\s[—–-]\s/)
    .map(p => {
      const words = p.replace(/[«»"“”]/g, '').trim().split(/\s+/).filter(Boolean);
      // Only the ends are trimmed: «Магазин на углу» keeps its «на».
      while (words.length && (NOISE.test(words[0]) || !/[\p{L}\d]/u.test(words[0]))) words.shift();
      // «Марат С»: a capital letter at the end is an initial, not a preposition.
      while (words.length && !/^\p{Lu}$/u.test(words[words.length - 1]) && (NOISE.test(words[words.length - 1]) || !/[\p{L}\d]/u.test(words[words.length - 1]))) words.pop();
      return words.join(' ');
    })
    .filter(p => /\p{L}{2}/u.test(p) && !NOT_IT.test(`${p} `));
  return (parts[0] ?? '').slice(0, 60);
}

/** The operation a notification tells about, or null when it is not one (or can't be told). */
export function parseBankNotification(title: string, text: string): ParsedBank | null {
  const full = `${title}\n${text}`;
  if (REFUSED.test(full)) return null;
  const found: { sign: string; amount: number; currency: string }[] = [];
  for (const m of full.matchAll(AMOUNT)) {
    const at = m.index!;
    if (NOT_IT.test(full.slice(Math.max(0, at - 40), at)) || BONUS_AFTER.test(full.slice(at + m[0].length))) continue;
    const unit = m[3] ?? m[4];
    const currency = CURRENCY.find(([re]) => re.test(unit))?.[1];
    const amount = readNumber(m[2] ?? m[5]);
    if (currency && amount > 0) found.push({ sign: m[1] ?? '', amount, currency });
  }
  const it = found[0];
  if (!it) return null;
  // The word that comes first decides: «Перевод. Получен от …» is rare, «Возврат покупки» is not.
  const inc = INCOME.exec(full), exp = EXPENSE.exec(full);
  const signed = it.sign === '+' ? 'income' : it.sign ? 'expense' : null;
  if (!signed && (!inc && !exp || CODE.test(full) || ADVERT.test(full))) return null;
  const type = signed ?? (inc && (!exp || inc.index <= exp.index) ? 'income' : 'expense');
  const card = CARD.exec(full)?.[1];
  return { type, amount: it.amount, currency: it.currency, note: shopFrom(title, text), cash: type === 'expense' && CASH.test(full), ...(card ? { card } : {}) };
}
