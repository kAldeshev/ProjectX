// Which installed apps are banks. Android has no such category, so they are told by the package and
// the name. Whatever is missed can still be chosen under «Показать все приложения».
import { isKnownBank } from './banks';

/** In package names. */
const PACKAGE = /bank|banq|kaspi|halyk|kkb\.homebank|jusan|\bforte|freedom.*(?:fin|pay|kz)|\.bcc\.|idamob\.tinkoff|sberbank|\bvtb|alfabank|raiffeisen|revolut|transferwise|\bpaypal|monobank|privat24|sparkasse|\bbbva\b|santander|\bn26\b|\bde\.number26|monzo|starling|\bing\.|unicredit|intesasanpaolo|postepay|garanti|akbank|ziraat|isbank|ykb|papara|\buzum|payme\.uz|air\.com\.ssdsoftwaresolutions\.clickuz|mbank|odengi|chase\.sig|wf\.wellsfargo|citi\.|paypay|rakuten.*(?:bank|card)|icbc|\bccb\b|cmbchina|\bboc\b/i;
/** Whole words (or their beginnings, where the name bends) in the names of apps. */
const NAME = /(?<![\p{L}\d])(?:kaspi|каспи|halyk|халык|homebank|jusan|жусан|alatau city|forte|freedom (?:bank|superapp)|bcc(?:\.kz)?|бцк|bereke|береке|eurasian|евразийск\p{L}*|smartbank|altyn|otbasy|отбасы|nurbank|home credit|хоум кредит|rbk|zaman|сбер(?:банк)?(?![\p{L}])|сбол|t-bank|т-банк|тинькофф|tinkoff|втб|vtb|альфа|alfa|райффайзен|raiffeisen|газпромбанк|росбанк|совкомбанк|халва|россельхоз|ю ?money|юmoney|yoomoney|anorbank|uzum|payme|click up|mbank|o!? ?деньги|optima|bakai|revolut|wise|paypal|n26|monzo|starling|bbva|santander|caixa\p{L}*|sparkasse|commerzbank|volksbank|vr banking|dkb|comdirect|unicredit|intesa sanpaolo|postepay|bancoposta|satispay|garanti|akbank|ziraat|i[̇]?şcep|yapı kredi|enpara|papara|paypay|chase|wells fargo|citi|hsbc|barclays|natwest|lloyds)(?![\p{L}])/iu;
const BANK_WORD = /\p{L}*(?:bank|банк|banco|banca|banque)\p{L}*|银行|銀行/iu;
/** «Bank» in the name of something else. */
const NOT_BANK = /power ?bank|пауэр ?банк|банкир|bankrupt|банкрот|фотобанк|banknote|банкнот/iu;

export const isBankApp = (a: { pkg: string; label: string }) => isKnownBank(a.pkg) ||
  !NOT_BANK.test(a.label) && (NAME.test(a.label) || BANK_WORD.test(a.label) || PACKAGE.test(a.pkg));
