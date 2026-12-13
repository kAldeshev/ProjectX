// The currency said next to an amount, in every language of the app: «5 долларов», «20 канадских
// долларов», «5 dollars», «10 Euro», «3 dólares canadienses», «100 lira», «5 TL», «$5», «5 USD»,
// «5ドル», «5美元». Only the words right after the amount (or a sign / code right before it) count, so an
// account called «Т-доллары» later in the phrase does not make the amount dollars.

// Word stems: a stem of 4+ letters also matches the word with an ending («доллар» → «долларов»),
// shorter ones only the exact word (list every form).
interface Family {
  stems: string[];
  /** The currency when no country is said (or the one the user already keeps, see `prefer`). */
  code: string;
  /** Country words that pick another currency of the family: «канадских долларов» → CAD. */
  by?: Record<string, string[]>;
  /** Too common a word to stand alone («real», «mark»): counts only with a country word. */
  needCountry?: boolean;
}

const FAMILIES: Family[] = [
  {
    stems: ['доллар', 'долл', 'бакс', 'dollar', 'dólar', 'dolar', 'dollaro', 'dollari', 'buck', 'bucks', 'usd'],
    code: 'USD',
    by: {
      USD: ['сша', 'америк', 'us', 'usa', 'american', 'americ', 'amerik', 'abd', 'estadounid', 'statunit'],
      CAD: ['канад', 'canad', 'kanad'],
      AUD: ['австрал', 'austral', 'avustral'],
      NZD: ['новозеланд', 'zealand', 'zeland', 'neuseeland', 'zelanda'],
      HKD: ['гонконг', 'hongkong', 'hong', 'гонконгск'],
      SGD: ['сингапур', 'singapur', 'singapore', 'singapore'],
      TWD: ['тайван', 'taiwan', 'tayvan', 'taiwán'],
    },
  },
  { stems: ['евро', 'еуро', 'euro', 'euros', 'avro'], code: 'EUR' },
  { stems: ['тенге', 'теңге', 'tenge', 'тг', 'тнг', 'kzt'], code: 'KZT', by: { KZT: ['казах', 'kazakh', 'kasach', 'kazaj', 'kazak', 'қазақ'] } },
  {
    stems: ['рубл', 'руб', 'ruble', 'rouble', 'rubel', 'rublo', 'rubli', 'rublos'],
    code: 'RUB',
    by: { RUB: ['росс', 'russian', 'russ', 'rus', 'ruso', 'russi'], BYN: ['белорус', 'беларус', 'belarus', 'bielorus', 'weißruss', 'weissruss', 'bielorruso', 'bielorussi', 'beyaz'] },
  },
  { stems: ['юан', 'юань', 'юаня', 'юаней', 'yuan', 'yuanes', 'renminbi', 'жэньминьби', 'rmb'], code: 'CNY', by: { CNY: ['китай', 'chinese', 'chin', 'cines', 'çin'] } },
  {
    stems: ['фунт', 'pound', 'pounds', 'pfund', 'libra', 'libras', 'sterlin', 'sterling', 'стерлинг', 'quid'],
    code: 'GBP',
    by: { GBP: ['британ', 'british', 'brit', 'británic', 'britannic', 'ingiliz', 'англ', 'english'], EGP: ['египет', 'egypt', 'ägypt', 'egipc', 'egizian', 'mısır'] },
  },
  { stems: ['сом', 'сома', 'сомов', 'som', 'soms'], code: 'KGS', by: { UZS: ['узбек', 'uzbek', 'usbek', 'uzbeko', 'özbek'] } },
  { stems: ['сум', 'сума', 'сумов', 'сўм', 'sum', "so'm", 'sums'], code: 'UZS' },
  { stems: ['сомони', 'somoni'], code: 'TJS' },
  { stems: ['манат', 'manat', 'manats'], code: 'AZN', by: { AZN: ['азербайдж', 'azerbai', 'aserbai', 'azerbaiy'], TMT: ['туркмен', 'turkmen', 'türkmen', 'turcoman'] } },
  { stems: ['драм', 'драма', 'драмов', 'dram', 'drams'], code: 'AMD' },
  { stems: ['лари', 'lari'], code: 'GEL' },
  { stems: ['гривн', 'гривен', 'hryvn', 'hrywn', 'grivn', 'griwn'], code: 'UAH' },
  {
    stems: ['лей', 'лея', 'леев', 'leu', 'lei'],
    code: 'RON',
    by: { RON: ['румын', 'romanian', 'rumän', 'rumano', 'rumeno', 'romen'], MDL: ['молдав', 'молдов', 'moldov', 'moldau', 'moldav'] },
  },
  { stems: ['лира', 'лиры', 'лир', 'lira', 'lire', 'liras', 'tl'], code: 'TRY', by: { TRY: ['турец', 'turkish', 'türk', 'turc', 'turk'] } },
  { stems: ['дирхам', 'dirham', 'dirhams', 'dirhem', 'dírham', 'dirhami'], code: 'AED', by: { AED: ['эмират', 'emirat', 'uae', 'оаэ', 'bae'], MAD: ['марокк', 'morocc', 'marokk', 'marroq', 'marocc', 'fas'] } },
  {
    stems: ['риял', 'риал', 'riyal', 'rial', 'riyals', 'rials', 'riales', 'riyales'],
    code: 'SAR',
    by: { SAR: ['саудов', 'saudi', 'saud', 'suudi'], QAR: ['катар', 'qatar', 'katar'], OMR: ['оман', 'oman', 'omán', 'umman'], IRR: ['иран', 'iran', 'irán'] },
  },
  {
    stems: ['динар', 'dinar', 'dinars', 'dinaro', 'dinari', 'dinares'],
    code: 'KWD',
    by: {
      KWD: ['кувейт', 'kuwait', 'kuwe', 'kuveyt'],
      BHD: ['бахрейн', 'bahrain', 'bahrein', 'bahréin', 'bahreyn'],
      JOD: ['иордан', 'jordan', 'jordani', 'giordan', 'ürdün'],
      IQD: ['ирак', 'iraq', 'irak'],
      RSD: ['серб', 'serbi', 'serb', 'sırp'],
      TND: ['тунис', 'tunis', 'tunus', 'tunec'],
      DZD: ['алжир', 'alger', 'algeri', 'cezayir', 'argel'],
    },
  },
  { stems: ['шекел', 'шекель', 'shekel', 'schekel', 'şekel', 'séquel', 'siclo'], code: 'ILS' },
  { stems: ['иена', 'иены', 'иен', 'йена', 'йены', 'йен', 'yen', 'yenes', 'jen'], code: 'JPY', by: { JPY: ['япон', 'japan', 'japon', 'giappon'] } },
  { stems: ['вона', 'воны', 'вон', 'won', 'wons'], code: 'KRW', by: { KRW: ['коре', 'korean', 'korea', 'corean', 'kore'] } },
  { stems: ['тугрик', 'tugrik', 'tögrög', 'tugrug'], code: 'MNT' },
  {
    stems: ['рупи', 'rupee', 'rupees', 'rupia', 'rupias', 'rupie', 'rupien', 'rupi', 'rupisi'],
    code: 'INR',
    by: {
      INR: ['индий', 'indian', 'indisch', 'india', 'indiane', 'hint'],
      PKR: ['пакистан', 'pakistan', 'pakistaní'],
      LKR: ['шри', 'ланк', 'lanka', 'sri'],
      NPR: ['непал', 'nepal'],
      IDR: ['индонез', 'indonesi', 'endonez'],
    },
  },
  { stems: ['рупиа', 'rupiah'], code: 'IDR' },
  { stems: ['така', 'taka'], code: 'BDT' },
  { stems: ['афгани', 'afghani', 'afgani'], code: 'AFN' },
  { stems: ['бат', 'бата', 'батов', 'baht', 'bat'], code: 'THB' },
  { stems: ['донг', 'донга', 'донгов', 'dong', 'dongs'], code: 'VND' },
  { stems: ['ринггит', 'ringgit'], code: 'MYR' },
  {
    stems: ['песо', 'peso', 'pesos'],
    code: 'MXN',
    by: {
      MXN: ['мексик', 'mexic', 'mexik', 'messic', 'meksika'],
      PHP: ['филиппин', 'philippin', 'filipin', 'philippine'],
      ARS: ['аргентин', 'argentin', 'arjantin'],
      CLP: ['чили', 'chile', 'cile', 'şili'],
      COP: ['колумб', 'colomb', 'kolumb', 'kolomb'],
      UYU: ['уругв', 'urugu'],
      DOP: ['доминик', 'dominic', 'dominik', 'domin'],
      CUP: ['куб', 'cuba', 'kuba', 'küba', 'cuban'],
    },
  },
  { stems: ['риел', 'риель', 'riel', 'riels'], code: 'KHR' },
  { stems: ['кип', 'кипа', 'кипов', 'kip', 'kips'], code: 'LAK' },
  { stems: ['кьят', 'kyat', 'kyats'], code: 'MMK' },
  { stems: ['реал', 'реала', 'реалов', 'reais', 'reales'], code: 'BRL' },
  { stems: ['real'], code: 'BRL', needCountry: true, by: { BRL: ['бразил', 'brazil', 'brasil', 'brasilian', 'brezilya'] } },
  { stems: ['соль', 'соля', 'солей', 'sol', 'soles'], code: 'PEN', needCountry: true, by: { PEN: ['перу', 'peru', 'perú', 'perua', 'perú'] } },
  { stems: ['боливиано', 'boliviano', 'bolivianos'], code: 'BOB' },
  { stems: ['гуарани', 'guaraní', 'guarani'], code: 'PYG' },
  { stems: ['боливар', 'bolívar', 'bolivar', 'bolívares', 'bolivares'], code: 'VES' },
  { stems: ['колон', 'колона', 'колонов', 'colón', 'colon', 'colones'], code: 'CRC' },
  { stems: ['кетсал', 'quetzal'], code: 'GTQ' },
  {
    stems: ['франк', 'franc', 'francs', 'franken', 'franco', 'francos', 'franchi', 'frank'],
    code: 'CHF',
    by: { CHF: ['швейцар', 'swiss', 'schweiz', 'suiz', 'svizzer', 'isviçre'], XOF: ['кфа', 'cfa', 'bceao', 'западноафрикан', 'west'], XAF: ['beac', 'центральноафрикан', 'central'] },
  },
  {
    stems: ['крон', 'крона', 'кроны', 'krona', 'krone', 'kronor', 'kroner', 'kronen', 'corona', 'coronas', 'corone', 'kron', 'koruna', 'korun'],
    code: 'CZK',
    by: {
      SEK: ['швед', 'swed', 'schwed', 'suec', 'sved', 'isveç'],
      NOK: ['норв', 'norw', 'noru', 'norveg'],
      DKK: ['датск', 'danish', 'dän', 'danes', 'danés', 'danes', 'danimar', 'danese'],
      ISK: ['исланд', 'iceland', 'island', 'isländ', 'islandes', 'izlanda'],
      CZK: ['чеш', 'czech', 'tschech', 'chec', 'ceca', 'çek'],
    },
  },
  { stems: ['злот', 'zloty', 'złot', 'zł', 'zlot', 'zlotys'], code: 'PLN' },
  { stems: ['форинт', 'forint', 'forints'], code: 'HUF' },
  { stems: ['лев', 'лева', 'левов', 'lev', 'leva', 'levs'], code: 'BGN' },
  { stems: ['денар', 'denar', 'denari'], code: 'MKD' },
  { stems: ['лек', 'лека', 'леков', 'lek', 'leke', 'lekë'], code: 'ALL' },
  { stems: ['марк', 'марки', 'марок', 'mark', 'marks', 'marka', 'marco', 'marcos'], code: 'BAM', needCountry: true, by: { BAM: ['босн', 'bosn', 'bosni', 'конверт', 'convertib', 'konvert'] } },
  { stems: ['рэнд', 'ранд', 'rand', 'rands'], code: 'ZAR' },
  { stems: ['найр', 'naira'], code: 'NGN' },
  {
    stems: ['шиллинг', 'shilling', 'schilling', 'chelín', 'chelines', 'scellin', 'şilin'],
    code: 'KES',
    by: { KES: ['кени', 'kenya', 'kenia', 'kenian'], TZS: ['танзан', 'tanzan'], UGX: ['уганд', 'ugand'] },
  },
  { stems: ['седи', 'cedi', 'cedis'], code: 'GHS' },
  { stems: ['быр', 'бырр', 'birr'], code: 'ETB' },
];

// Japanese and Chinese: written right after the number, longest name first («カナダドル» before «ドル»).
const CJK: Record<string, string> = {
  'ドル': 'USD', '米ドル': 'USD', '美元': 'USD', '美金': 'USD',
  'カナダドル': 'CAD', '加元': 'CAD', '加拿大元': 'CAD',
  '豪ドル': 'AUD', 'オーストラリアドル': 'AUD', '澳元': 'AUD', '澳大利亚元': 'AUD',
  'ニュージーランドドル': 'NZD', '纽元': 'NZD', '新西兰元': 'NZD',
  '香港ドル': 'HKD', '港币': 'HKD', '港元': 'HKD',
  'シンガポールドル': 'SGD', '新加坡元': 'SGD', '新币': 'SGD',
  '台湾ドル': 'TWD', '新台币': 'TWD', '台币': 'TWD',
  'ユーロ': 'EUR', '欧元': 'EUR',
  'テンゲ': 'KZT', '坚戈': 'KZT', '哈萨克斯坦坚戈': 'KZT',
  'ルーブル': 'RUB', 'ロシアルーブル': 'RUB', '卢布': 'RUB', '俄罗斯卢布': 'RUB', '白俄罗斯卢布': 'BYN', 'ベラルーシルーブル': 'BYN',
  '元': 'CNY', '人民元': 'CNY', '人民币': 'CNY', '块': 'CNY', '块钱': 'CNY',
  'ポンド': 'GBP', '英镑': 'GBP', 'エジプトポンド': 'EGP', '埃及镑': 'EGP',
  '円': 'JPY', '日元': 'JPY', '日圆': 'JPY',
  'ウォン': 'KRW', '韩元': 'KRW', '韓元': 'KRW',
  'ソム': 'KGS', '索姆': 'KGS', 'スム': 'UZS', '苏姆': 'UZS',
  'ソモニ': 'TJS', '索莫尼': 'TJS',
  'マナト': 'AZN', '马纳特': 'AZN', 'トルクメニスタンマナト': 'TMT',
  'ドラム': 'AMD', '德拉姆': 'AMD', 'ラリ': 'GEL', '拉里': 'GEL',
  'フリヴニャ': 'UAH', 'グリブナ': 'UAH', '格里夫纳': 'UAH',
  'レイ': 'RON', '列伊': 'RON', 'モルドバレウ': 'MDL', '摩尔多瓦列伊': 'MDL',
  'リラ': 'TRY', 'トルコリラ': 'TRY', '里拉': 'TRY', '土耳其里拉': 'TRY',
  'ディルハム': 'AED', '迪拉姆': 'AED', 'モロッコディルハム': 'MAD',
  'リヤル': 'SAR', 'リアル': 'SAR', '里亚尔': 'SAR', 'カタールリヤル': 'QAR', 'オマーンリアル': 'OMR', 'イランリアル': 'IRR',
  'ディナール': 'KWD', '第纳尔': 'KWD',
  'シェケル': 'ILS', '谢克尔': 'ILS', 'トゥグルグ': 'MNT', '图格里克': 'MNT',
  'ルピー': 'INR', '卢比': 'INR', 'ルピア': 'IDR', '印尼盾': 'IDR', 'タカ': 'BDT', '塔卡': 'BDT',
  'アフガニ': 'AFN', 'バーツ': 'THB', '泰铢': 'THB', 'ドン': 'VND', '越南盾': 'VND',
  'リンギット': 'MYR', '林吉特': 'MYR', 'ペソ': 'MXN', '比索': 'MXN', 'フィリピンペソ': 'PHP', '菲律宾比索': 'PHP',
  'リエル': 'KHR', 'キープ': 'LAK', 'チャット': 'MMK', 'レアル': 'BRL', '雷亚尔': 'BRL',
  'ソル': 'PEN', 'ボリビアーノ': 'BOB', 'グアラニー': 'PYG', 'ボリバル': 'VES', 'コロン': 'CRC', 'ケツァル': 'GTQ',
  'フラン': 'CHF', 'スイスフラン': 'CHF', '法郎': 'CHF', '瑞士法郎': 'CHF',
  'クローナ': 'SEK', 'スウェーデンクローナ': 'SEK', '瑞典克朗': 'SEK', 'クローネ': 'NOK', 'ノルウェークローネ': 'NOK', '挪威克朗': 'NOK',
  'デンマーククローネ': 'DKK', '丹麦克朗': 'DKK', 'コルナ': 'CZK', '克朗': 'CZK', '捷克克朗': 'CZK',
  'ズウォティ': 'PLN', '兹罗提': 'PLN', 'フォリント': 'HUF', '福林': 'HUF', 'レフ': 'BGN', '列弗': 'BGN',
  'ランド': 'ZAR', '兰特': 'ZAR', 'ナイラ': 'NGN', '奈拉': 'NGN', 'シリング': 'KES', '先令': 'KES', 'セディ': 'GHS', 'ブル': 'ETB',
};
const CJK_KEYS = Object.keys(CJK).sort((a, b) => b.length - a.length);

// Signs before or after the number; the longer ones first («HK$» before «$»).
const SIGNS: [string, string][] = ([
  ['hk$', 'HKD'], ['nt$', 'TWD'], ['nz$', 'NZD'], ['us$', 'USD'], ['mx$', 'MXN'], ['ar$', 'ARS'], ['rd$', 'DOP'],
  ['s$', 'SGD'], ['a$', 'AUD'], ['c$', 'CAD'], ['r$', 'BRL'],
  ['$', 'USD'], ['€', 'EUR'], ['₸', 'KZT'], ['₽', 'RUB'], ['£', 'GBP'], ['₺', 'TRY'], ['₴', 'UAH'], ['₩', 'KRW'],
  ['₹', 'INR'], ['₼', 'AZN'], ['₾', 'GEL'], ['₪', 'ILS'], ['฿', 'THB'], ['₫', 'VND'], ['₱', 'PHP'], ['₦', 'NGN'],
  ['₮', 'MNT'], ['֏', 'AMD'], ['₲', 'PYG'], ['₡', 'CRC'], ['₵', 'GHS'], ['₭', 'LAK'], ['৳', 'BDT'],
  ['zł', 'PLN'], ['kč', 'CZK'], ['¥', 'CNY'], ['￥', 'CNY'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length);

// ISO codes said or typed as a word («5 USD», «EUR 20»); not the ones that are common words.
const CODE_WORDS = new Set(['usd', 'eur', 'kzt', 'rub', 'cny', 'gbp', 'kgs', 'uzs', 'tjs', 'tmt', 'azn', 'amd', 'gel', 'byn', 'uah', 'mdl', 'try',
  'aed', 'sar', 'qar', 'kwd', 'bhd', 'omr', 'ils', 'egp', 'jod', 'irr', 'iqd', 'jpy', 'krw', 'hkd', 'twd', 'mnt', 'inr', 'pkr', 'bdt', 'lkr',
  'npr', 'afn', 'thb', 'vnd', 'idr', 'myr', 'sgd', 'php', 'khr', 'lak', 'mmk', 'aud', 'nzd', 'cad', 'mxn', 'brl', 'ars', 'clp', 'cop',
  'uyu', 'pyg', 'ves', 'crc', 'dop', 'gtq', 'chf', 'sek', 'nok', 'dkk', 'isk', 'pln', 'czk', 'huf', 'ron', 'bgn', 'rsd', 'mkd', 'bam',
  'zar', 'ngn', 'kes', 'ghs', 'tnd', 'dzd', 'etb', 'tzs', 'ugx', 'xof', 'xaf']);

/** An ISO code of a currency the app knows («USD»). */
export const isCurrencyCode = (c: unknown): c is string =>
  typeof c === 'string' && /^[A-Z]{3}$/.test(c) && (CODE_WORDS.has(c.toLowerCase()) || ['ALL', 'MAD', 'BOB', 'PEN', 'CUP'].includes(c));

const LETTERS = 'a-z0-9а-яёәғқңөұүһіçğıöşüßáéíóúñàèìòùâêîôûäëïœ\'';
const TOKEN = new RegExp(`[${LETTERS}]+`, 'g');

const stemHits = (token: string, stem: string) => token === stem || (stem.length >= 4 && token.startsWith(stem));

/** The currency code said around the amount at text[start, end), or null.
 *  `prefer`: the user's currencies, chosen when a word fits several («крона» with SEK kept → SEK). */
export function currencyNear(text: string, start: number, end: number, prefer: string[] = []): string | null {
  const lower = text.toLowerCase();
  const before = lower.slice(Math.max(0, start - 4), start).replace(/\s+$/, '');
  const after = lower.slice(end).replace(/^\s+/, '');
  for (const [sign, code] of SIGNS) {
    if (before.endsWith(sign) || after.startsWith(sign)) return code;
  }
  for (const key of CJK_KEYS) if (after.startsWith(key)) return CJK[key];

  const tokens = (after.slice(0, 60).match(TOKEN) ?? []).slice(0, 4);
  const prev = lower.slice(Math.max(0, start - 8), start).match(TOKEN)?.pop();
  if (prev && CODE_WORDS.has(prev)) return prev.toUpperCase();
  if (tokens[0] && CODE_WORDS.has(tokens[0])) return tokens[0].toUpperCase();

  // The currency word is the first word after the amount, or comes after a country word:
  // «5 долларов», «5 канадских долларов», «5 Hong Kong dollars», «5 dollari canadesi».
  for (let i = 0; i < Math.min(3, tokens.length); i++) {
    const token = tokens[i];
    // Longest stem first: «rupiah» is not «rupi».
    let best: Family | null = null, bestLen = 0;
    for (const f of FAMILIES) for (const s of f.stems) if (s.length > bestLen && stemHits(token, s)) { best = f; bestLen = s.length; }
    if (!best) continue;
    const around = tokens.filter((_, j) => j !== i);
    const country = Object.entries(best.by ?? {}).find(([, words]) => around.some(t => words.some(w => stemHits(t, w) || (w.length >= 3 && t.startsWith(w)))));
    if (i > 0 && !country) continue;   // the words before were something else: «500 с Т-доллары»
    if (country) return country[0];
    if (best.needCountry) continue;
    const kin = [best.code, ...Object.keys(best.by ?? {})];
    return prefer.find(c => kin.includes(c)) ?? best.code;
  }
  return null;
}
