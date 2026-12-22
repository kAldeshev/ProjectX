// The words bank notifications are read by (src/utils/bankParser.ts), language by language. A word
// matches from its beginning («оплат» = «Оплата», «оплатили»); Chinese, Japanese and Korean have no
// spaces between words, so theirs match anywhere.

const words = (list: string[], anywhere = '') => {
  const start = `(?<!\\p{L})(?:${list.join('|')})`;
  return new RegExp(anywhere ? `${start}|${anywhere}` : start, 'iu');
};
/** The end of a word, for the short ones that begin many others. */
const E = '(?!\\p{L})';

/** Money coming in. */
export const INCOME = words([
  'пополнен|зачисл|поступ(?:ил|лен)|получен|вам перев|перевод от|заработн|зарплат|пенси[яи]|вам отправ', // ru
  `толықтыр|түсті|түсім|жалақы|зарахован|надійшл|надходжен|поповнен|отриман|вам переказ`, // kk, uk
  `popolnen|zachislen|postuplen|zarabotn|perevod ot|transfer (?:received|in${E})`, // Russian in Latin letters
  `tushdi|tushum|kirim${E}|to'ldiril|kelib tush|kartaga o'tkazma|maosh|oylik|тушди|тўлдирил|кирим${E}`, // uz
  `salary|payroll|credited|received|deposit(?!or)|incoming|landed in|you earned|sent you|paid you|paid in|added to your`, // en
  `gutschrift|gutgeschrieben|(?:geld|zahlungs)?eingang${E}|eingegangen|erhalten|empfangen|gehalt${E}|lohn${E}|einzahlung|hat (?:dir|ihnen)${E}`, // de
  `reçu|crédité|versement|vous a (?:envoyé|versé|viré)|en votre faveur|encaiss|salaire`, // fr
  `recib(?:iste|ido|ida|ió|imos)${E}|te (?:envi|transfiri|deposit|pag[óo]|lleg)|le (?:envi|transfiri|consign)|abono${E}|ingres(?:o|aste|ado|aron|ó)${E}|consignaci|nómina|acredit|sueldo|lleg(?:ó|aron)${E}`, // es
  `receb|te (?:enviou|transferiu|pagou)|creditad|crédito em conta|depósito|caiu na|salário`, // pt
  `ricevut|accredit|ti ha (?:inviato|mandato|pagato)|stipendio|in entrata|versamento`, // it
  `ontvangen|bijgeschreven|bijschrijving|gestort|salaris`, // nl
  `insättning|du har fått|mottag|inbetal|lön${E}|satts in|kommit in|har swishat`, // sv
  `mottatt|innskudd|innbetal|lønn${E}|satt inn|kommet inn|modtag|indbetal|indsat|du har fået|løn${E}`, // no, da
  `saapu|sait${E}|olet saanut|vastaanot|talletus|palkka|pano${E}|innborgun|móttek|lagt inn`, // fi, is
  `gelen${E}|hesabınıza.{0,60}(?:geldi|yatt|yatır|aktarıl)|yatırıl|yattı|maaş`, // tr
  `mədaxil|daxil ol|artırıl`, // az
  `primit|creditat|alimentar|încas|мутқабил|մուտք|ստացել|համալր|ჩარიცხ|ჩაირიცხ|შემოსავ`, // ro, hy, ka
], '收入|到账|入账|转入|存入|收到|收款(?!方|人|商)|工资|汇入|입금|받았|받은|급여|환급|충전|入金|受け取|受取|給与|着金|チャージ(?:しました|完了)');

/** Money going out. */
export const EXPENSE = words([
  'покупк|оплат|списан|перевели|перевед[её]н|сняти|снято|выдач|вы отправ', // ru
  `сатып ал|төлем|төлен|аудар|шешіп|шешу|купівл|списанн|зняття|видач|витрат`, // kk, uk
  `oplat|pokupk|spisan|snyati|nalichn|vydach|otmena (?:zachisl|popoln)`, // Russian in Latin letters
  `xarid|to'lov|yech|chiqim|харид|тўлов|чиқим`, // uz
  `purchase|paid|spent|spending|withdr[ae]w|debit(?:ed)?${E}|charged?${E}|bought|you sent|used (?:at|for)|card was used`, // en
  `kartenzahlung|bezahl|gezahlt|zahlst|abbuchung|abgebucht|lastschrift|ausgegeben|abhebung|abgehoben|belast|(?:ein)?kauf(?!land|hof|leute)|(?:geld)?ausgang${E}|gesendet`, // de
  `achat|payé|retrait|prélèvement|prélevé|débit|dépens|vous avez envoyé|réglé`, // fr
  `compra|pag(?:aste|ado|amos)${E}|gast(?:o|aste|ado)${E}|cargo${E}|cobro${E}|d[eé]bito|debit(?:amos|ado|aron|ó)|retir(?:o|aste|ada|ado)${E}|transferiste|enviaste|has enviado|consumo|extracci|recibo${E}`, // es
  `você (?:pagou|enviou|transferiu|gastou)|pagou${E}|debitad|saque|sacou|levantamento`, // pt
  `pagat|speso|acquist|addebit|preliev|hai inviato|utilizzo|spesa${E}`, // it
  `betaald|afgeschreven|afschrijving|uitgegeven|opgenomen|geldopname|overgemaakt|incasso|aankoop|pinbetaling`, // nl
  `(?:kort)?köp${E}|betalat|(?:kontant)?uttag|dragits|autogiro|skickat|debiterat|reserverat|spenderat|du har swishat`, // sv
  `(?:vare|kort)?kjøp${E}|betalt|(?:minibank)?uttak|trukket|avtalegiro|belastet|brukt|sendt|(?:vare|kort)?køb${E}|hævet|hævning|brugt`, // no, da
  `(?:kortti)?osto|maksoit|maksettu|(?:käteis|automaatti)?nosto|veloit|lähetit|käytit|greitt|greiddir|kaup${E}|úttekt`, // fi, is
  `harcama|ödendi|çekil|(?:para )?çekim|alışveriş|satın al|gönderdiniz`, // tr
  `ödəniş|ödən|alış|məxaric|silin|cumpăr|achita|retrager|debitat|plat[ăa]${E}`, // az, ro
  `գնում|վճար|ելք|կանխիկ|გადახდ|განაღდ|ხარჯ|შესყიდვ|пардохт`, // hy, ka, tg
], '消费|支出|扣款|转出|取款|取现|缴费|实付|代扣|승인|결제|출금|사용|인출|지출|일시불|보냈|ご利用|利用金額|利用先|支払|引き落と|引落|出金|引き?出|購入|買い?物|決済');

/** Says that money moved, but not which way: going out, unless an income word is there too. */
export const MOVED = words([
  'плат[её]ж|перевод|переказ|платіж|perevod|platezh|money transfer',
  `payment|transfer|sent${E}|transaction`,
  `zahlung${E}|überweisung|überwiesen|umsatz|paiement|virement`,
  `(?<!mercado )pago${E}|operación|pagamento|pix${E}|enviad|bonifico|transazione`,
  `betaling|betalning|överföring|overfør|maksu|tilisiirto|greiðsl|millifær|færsla`,
  `ödeme|havale|eft${E}|o'tkaz|ўтказ|köçür|փոխանց|გადარიცხ`,
], '转账|汇款|交易|付款|支付(?!宝)|이체|송금|振込|送金|取引');

/** Money of an earlier purchase given back, whatever sign stands by the amount. */
export const GIVEN_BACK = words([
  `возврат(?!\\p{L}*\\s+(?:кредит|долг|займ))|отмена (?:покупк|оплат|операц|списан|плат)|повернен|қайтар|otmena (?:oplat|pokup|spis)|vozvrat|qaytaril`,
  `refund|revers(?:al|ed)|erstattung|rückerstattung|rückzahlung|storno|rembours`,
  `reembols|devoluci|devolvi|estorn|rimbors|terugbetal|återbetal|återköp|tilbakebetal|refusjon|tilbagebetal|palautus|hyvitys|endurgrei`,
  `iade${E}|geri qaytar|ramburs`,
], '退款|退货|撤销|취소|환불|取消|返金|払い戻');

/** Nothing happened. */
export const REFUSED = words([
  `отказ|отклон[её]н|недостаточно|не ?успешн|не выполнен|не прош[её]л|не удал[оа]сь|отмен[её]н|қабылданбады|жеткіліксіз|відхилен|відмов|недостатньо|otkaz|otklonen|nedostatochno`,
  `declined|failed|rejected|insufficient|not approved|unsuccessful|abgelehnt|fehlgeschlagen|nicht (?:ausgeführt|genehmigt|ausreichend)|refusé|échoué|rejeté|insuffisant`,
  `rechazad|denegad|declinad|fallid|insuficiente|no (?:se )?pud|recusad|negada|não (?:foi )?(?:autorizad|aprovad|realizad|conclu)|rifiutat|negat[oa]${E}|non autorizzat|non riuscit|respint|insufficient`,
  `geweigerd|mislukt|onvoldoende|nekad|misslyck|avvisad|avvist|avslått|mislykke|afvist|hylätty|epäonnistu|ei riitä|hafnað`,
  `reddedil|başarısız|yetersiz|rədd|uğursuz|rad etil|yetarli emas|muvaffaqiyatsiz|respins`,
], '失败|拒绝|不足|未成功|거절|실패|부족|승인불가|失敗|承認されません|ご利用いただけません');

/** It is only going to happen, or waits for the owner's consent. */
export const NOT_YET = words([
  `будет списан|будут списан|спишем|предстоящ|напомин|подтвердите|пополните|внесите|буде списан|підтвердіть|растаңыз|tasdiqlang`,
  `will be (?:charged|debited|withdrawn|taken|deducted)|upcoming|scheduled|payment due|is due|due (?:on|date)|(?:approve|confirm) (?:this|the|your|a)${E}`,
  `fällig|wird (?:am|in) |freigeben|freizugeben|bestätigen sie|sera (?:prélevé|débité)|validez|confirmez|autorisez`,
  `solicitud de|solicit(?:a|ou)${E}|payment request|requests? (?:money|payment)|requested|запрос\\p{L}* (?:перевод|плат|ден)|zahlungsanforderung|demande de paiement|richiesta di pagamento`,
  `vence|vencimiento|vencimento|confirme${E}|confirma (?:tu|la|el|sua)${E}|autoriza (?:tu|la|el)${E}|in scadenza|autorizza (?:il|la|l')|conferma (?:il|la|l')`,
  `bevestig|godkänn|förfall|forfall|forfald|godkend${E}|godkjenn${E}|vahvista${E}|erääntyy|eräpäivä|onaylayın|son ödeme|təsdiqləyin`,
], '将于|即将|待支付|待付款|请确认|还款日|应还|账单日|예정|청구금액|청구서|予定|ご請求|期日');

/** An offer. Believed only when the text has neither a card number nor a balance. */
export const ADVERT = words([
  `одобрен|рассрочк|акци[яию]|скидк|выгодн|оформите|получите|успейте|розыгрыш|предложени|жеңілдік|знижк|пропозиц|skidk|aksiya|chegirma`,
  `apply now|offer|discount|voucher|win up to|angebot|jetzt sichern|rabatt|gutschein|offre${E}|profitez|réduction|parrain`,
  `oferta|descuento|aprovech|preaprobad|sorteo|desconto|aproveite|pré-aprovad|concorra|offerta|sconto|approfitta|aanbieding|korting`,
  `erbjudande|tilbud|tarjou|alennu|tilboð|kampanya|fırsat|indirim|kazan|endirim`,
], '抽奖|限时|满减|优惠券|광고|이벤트|쿠폰|대출|キャンペーン|クーポン|抽選');

/** A code to confirm something with. */
export const CODE = new RegExp(`(?<!\\p{L})(?:код|пароль|коду|құпиясөз|code|otp|kod|kodi|kodu|kode|koodi|clave|código|codigo|codice|senha|parol|parola|şifre|şifrə|kennwort|tan)${E}|验证码|校验码|动态码|인증번호|認証|ワンタイム|パスワード`, 'iu');

export const CASH = words([
  `сняти|снято|выдач\\p{L}* нал|банкомат|шешіп ал|қолма-қол|зняття|готівк|snyati|nalichn|bankomat|naqd|nağd`,
  `withdr[ae]w|atm${E}|geldautomat|bargeld|abhebung|abgehoben|retrait|distributeur|cajero|retir(?:o|aste|ada)${E}|extracci|saque|sacou|levantamento|preliev`,
  `geldopname|opgenomen|(?:kontant)?uttag|(?:minibank)?uttak|minibank|kontant|hævning|(?:käteis|automaatti)?nosto|úttekt|para çek|para çekim|retrager|կանխիկ|განაღდ`,
], '取款|取现|현금|인출|引き?出');

/** Amounts after these words are not the operation itself: what is left, limits, fees, bonuses. */
const ASIDE = [
  `доступн\\p{L}*|остат\\p{L}*|баланс\\p{L}*|қалдық|қалды|қолжетімді|теңгерім|комисс\\p{L}*|бонус\\p{L}*|кэшб[еэ]к\\p{L}*|кешб[еэ]к\\p{L}*|лимит\\p{L}*|долг\\p{L}*|задолженност\\p{L}*|до|от|накоплен\\p{L}*`,
  `залиш\\p{L}*|ліміт\\p{L}*|комісі\\p{L}*|dostupno|ostatok|balans\\p{L}*|qoldiq|qoldig'?i|mavjud|komissiya|қолдиқ|мавжуд|qalıq|mövcud`,
  `balance|available|avail|bal|limit\\p{L}*|fees?|cashback|bonus\\p{L}*|above the|over the|threshold|up to|remaining`,
  `kontostand|saldo|sald|verfügbar\\p{L}*|gebühr\\p{L}*|bis zu|solde|disponib\\p{L}*|disponív\\p{L}*|plafond|frais|jusqu'à`,
  `límite|cupo|comisi\\p{L}*|hasta|até|taxa|limite|commission\\p{L}*|fino a|disponibilità|beschikbaar|limiet|tot|kosten`,
  `disponibelt|tillgänglig\\p{L}*|kvar|upp till|avgift|tilgjengelig|gebyr|inntil|rådighed|op til|käytettävissä|kate|jopa|enintään|staða|til ráðstöfunar`,
  `bakiye\\p{L}*|kullanılabilir|komisyon\\p{L}*|sold|disponibil|մնացորդ\\p{L}*|ნაშთი|ბალანსი`,
].join('|');
const ASIDE_CJK = '余额(?!变动|变更)|可用|额度|手续费|立减|优惠|最高|잔액|누적|한도|잔여|수수료|최대|포인트|할인|残高|限度額|利用可能|手数料|最大|ポイント|累計';
const END = "\\.?[^\\d\\n.;|]{0,20}$";
export const NOT_IT = new RegExp(`(?:(?<!\\p{L})(?:${ASIDE})(?!\\p{L})|${ASIDE_CJK})${END}`, 'iu');
export const NOT_IT_AFTER = new RegExp(`^\\s*(?:(?:бонус|кэшб|кешб|cashback|bonus|points|bal${E}|available${E}|left${E}|remaining${E})|分|相当|ポイント|포인트)`, 'iu');
/** The text names a balance: advertisements don't. */
export const HAS_BALANCE = new RegExp(`(?<!\\p{L})(?:доступно|остаток|баланс|қалдық|қолжетімді|залишок|dostupno|ostatok|balans|qoldiq|(?:available )?balance|avail|kontostand|saldo|solde|bakiye\\p{L}*|мавжуд|қолдиқ)(?!\\p{L})|余额|잔액|누적|残高`, 'iu');
