const { test } = require('node:test'), assert = require('node:assert');
const { src } = require('./setup');
const { parseVoiceInput, findCategoryInText } = src('utils/voiceParser');

for (const [text, amount] of Object.entries({
  '5 тысяч 500 такси': 5500, 'полторы тысячи такси': 1500, 'полтора миллиона квартира': 1500000, 'полтысячи такси': 500,
  'кофе 2 штуки 1500': 1500, 'ткань 5 м 3000': 3000, 'яблоки 1,5 кг 900': 900, '2 билета 3000': 3000,
  'машина 5 м': 5000000, 'машина 5м 200 тысяч': 5200000, '1 млн 200 тыс ремонт': 1200000, '5 миллионов дом': 5000000, '5 миллионов 300 тысяч 200 дом': 5300200,
  'такси 5к': 5000, '500 кофе': 500, 'кофе 12,50': 12.5, '12 500 продукты': 12500, 'такси 20 тыс': 20000, 'пять тысяч пятьсот такси': 5500,
  'такси 2000 и чай 500': 2000, 'кофе 2 штуки': 2, '5 тысяч 2 билета': 5000, 'taxi 20k': 20000, '5 mil 500 taxi': 5500, 'такси 100 лир': 100, '3 дня назад такси 2000': 2000,
})) test(`amount: ${text}`, () => assert.equal(parseVoiceInput(text).amount, amount));

for (const [text, id] of Object.entries({
  'магазин': null, 'чайник': null, 'турник': null, 'залог': null, 'домашний сыр': null, 'ткань 5 метров': null, 'также купил': null,
  'газ': 'transport', 'чай': 'food', 'тур в Турцию': 'travel', 'зал': 'sports', 'для дома': 'home', 'дом': 'home', 'метро': 'transport', 'на еду': 'food',
  'продукты': 'food', 'билет в кино': 'entertainment', 'дома ремонт': 'home', 'в аптеке здоровье': 'health', 'автозаправка': 'transport', 'доставка еды': 'food', 'такси': 'transport', 'супермаркет': 'food',
})) test(`category: ${text}`, () => assert.equal(findCategoryInText(text, 'expense'), id));

for (const [text, type] of Object.entries({
  'купил сандалии 12000': 'expense', 'мне дали 5000': 'income', 'продали телефон 5000': 'income', 'выдали аванс 5000': 'income', 'зарплата 5000': 'income',
  'перевод от Ивана 5000': 'income', 'перевёл с каспи на депозит 5000': 'transfer', 'такси 5000': 'expense',
})) test(`type: ${text}`, () => assert.equal(parseVoiceInput(text).type, type));
