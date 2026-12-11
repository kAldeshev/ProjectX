// Languages for voice input. The list comes from the phone's speech recogniser
// (getSupportedLocales, Android 13+); these names, in the language itself, label it,
// and the fallback list is used where the phone does not tell.

/** A language's own name, so the list needs no translation. */
const NAMES: Record<string, string> = {
  af: 'Afrikaans', am: 'አማርኛ', ar: 'العربية', az: 'Azərbaycanca', be: 'Беларуская', bg: 'Български',
  bn: 'বাংলা', bs: 'Bosanski', ca: 'Català', cs: 'Čeština', cy: 'Cymraeg', da: 'Dansk', de: 'Deutsch',
  el: 'Ελληνικά', en: 'English', es: 'Español', et: 'Eesti', eu: 'Euskara', fa: 'فارسی', fi: 'Suomi',
  fil: 'Filipino', fr: 'Français', gl: 'Galego', gu: 'ગુજરાતી', he: 'עברית', iw: 'עברית', hi: 'हिन्दी',
  hr: 'Hrvatski', hu: 'Magyar', hy: 'Հայերեն', id: 'Bahasa Indonesia', in: 'Bahasa Indonesia', is: 'Íslenska',
  it: 'Italiano', ja: '日本語', jv: 'Basa Jawa', ka: 'ქართული', kk: 'Қазақ тілі', km: 'ខ្មែរ', kn: 'ಕನ್ನಡ',
  ko: '한국어', ky: 'Кыргызча', lo: 'ລາວ', lt: 'Lietuvių', lv: 'Latviešu', mk: 'Македонски', ml: 'മലയാളം',
  mn: 'Монгол', mr: 'मराठी', ms: 'Bahasa Melayu', my: 'မြန်မာ', nb: 'Norsk', no: 'Norsk', ne: 'नेपाली',
  nl: 'Nederlands', pa: 'ਪੰਜਾਬੀ', pl: 'Polski', pt: 'Português', ro: 'Română', ru: 'Русский', si: 'සිංහල',
  sk: 'Slovenčina', sl: 'Slovenščina', sq: 'Shqip', sr: 'Српски', su: 'Basa Sunda', sv: 'Svenska',
  sw: 'Kiswahili', ta: 'தமிழ்', te: 'తెలుగు', tg: 'Тоҷикӣ', th: 'ไทย', tk: 'Türkmençe', tr: 'Türkçe',
  uk: 'Українська', ur: 'اردو', uz: 'Oʻzbekcha', vi: 'Tiếng Việt', zh: '中文', zu: 'isiZulu',
};

/** Used when the phone does not list its languages. */
export const FALLBACK_VOICE_TAGS = [
  'ru-RU', 'kk-KZ', 'en-US', 'en-GB', 'zh-CN', 'es-ES', 'it-IT', 'de-DE', 'tr-TR', 'ja-JP', 'fr-FR',
  'pt-BR', 'pt-PT', 'uk-UA', 'uz-UZ', 'ky-KG', 'az-AZ', 'hy-AM', 'ka-GE', 'tg-TJ', 'be-BY', 'pl-PL',
  'cs-CZ', 'nl-NL', 'sv-SE', 'fi-FI', 'ro-RO', 'bg-BG', 'el-GR', 'he-IL', 'ar-SA', 'fa-IR', 'hi-IN',
  'th-TH', 'vi-VN', 'id-ID', 'ko-KR', 'mn-MN',
];

/** «English (US)»; a language with one variant in the list gets no region. */
export function voiceLanguageName(tag: string, all: string[] = []): string {
  const [base, region] = tag.replace('_', '-').split('-');
  const name = NAMES[base.toLowerCase()] ?? tag;
  const variants = all.filter(t => t.replace('_', '-').split('-')[0].toLowerCase() === base.toLowerCase());
  return region && variants.length > 1 ? `${name} (${region.toUpperCase()})` : name;
}

/** The phone's languages (or the fallback list), with names, the interface language first. */
export function voiceLanguageOptions(tags: string[], uiLang: string): { value: string; label: string }[] {
  const list = Array.from(new Set((tags.length ? tags : FALLBACK_VOICE_TAGS).map(t => t.replace('_', '-'))))
    .filter(t => /^[a-z]{2,3}(-|$)/i.test(t));
  const first = (t: string) => (t.toLowerCase().startsWith(uiLang.toLowerCase()) ? 0 : 1);
  return list
    .map(t => ({ value: t, label: voiceLanguageName(t, list) }))
    .sort((a, b) => first(a.value) - first(b.value) || a.label.localeCompare(b.label));
}
