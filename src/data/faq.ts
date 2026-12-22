// Questions and answers for Settings → «Вопросы и ответы». Each text in Russian and English.
export interface FaqItem { q: [string, string]; a: [string, string] }
export interface FaqSection { title: [string, string]; icon: string; items: FaqItem[] }

export const FAQ: FaqSection[] = [
  {
    title: ['Операции', 'Operations'], icon: 'receipt-long',
    items: [
      {
        q: ['Как добавить операцию?', 'How do I add an operation?'],
        a: ['На вкладке «Операции» есть кнопки внизу экрана: «+» — обычная форма со всеми полями, микрофон — голосовой ввод, строка — ввод одной фразой, шаги — пошаговый ввод, камера — чек по фото. Лишние кнопки можно скрыть: Настройки → «Способы заполнения операций».',
          'The buttons at the bottom of the «Operations» tab: «+» is the regular form with all fields, the microphone is voice input, the line is one-phrase input, steps is step-by-step input, the camera is a receipt photo. Hide the ones you don\'t need in Settings → «Operation input methods».'],
      },
      {
        q: ['Как работает голосовой ввод?', 'How does voice input work?'],
        a: ['Нажмите микрофон и скажите, например: «кофе 1500 с карты» или «зарплата 300000 вчера». Приложение найдёт сумму, категорию, счёт и дату. Если категория или счёт неясны, приложение спросит — выберите из списка. Фраза «добавь в заметку …» записывает текст в заметку. С подключённым ИИ распознавание точнее. Язык голоса выбирается в Настройках: доступны все языки распознавания речи на телефоне. Без ИИ операции понимаются по-русски и по-английски.',
          'Tap the microphone and say, for example, «coffee 1500 from card» or «salary 300000 yesterday». The app finds the amount, category, account and date. If the category or account is unclear, the app asks — pick it from the list. With AI connected recognition is more accurate. The voice language is set in Settings: every language of the phone\'s speech recognition is available. Without AI, operations are understood in Russian and English.'],
      },
      {
        q: ['Что такое ввод строкой и пошаговый ввод?', 'What are one-line and step-by-step input?'],
        a: ['Ввод строкой — напишите «кофе 1500 каспи», и поля заполнятся сами. Пошаговый ввод ведёт по шагам: тип → дата → категория → счёт → сумма → заметка; частые категории, суммы и заметки показаны сразу.',
          'One-line input: type «coffee 1500 kaspi» and the fields fill in by themselves. Step-by-step input walks you through type → date → category → account → amount → note, with frequent categories, amounts and notes shown right away.'],
      },
      {
        q: ['Как добавить чек по фото?', 'How do I add a receipt photo?'],
        a: ['Нажмите камеру, сфотографируйте чек целиком. ИИ разложит покупки по категориям, вы проверите позиции и сохраните одной операцией или по категориям. Нужен подключённый ИИ: бесплатный стандартный или свой ключ с моделью, которая понимает изображения.',
          'Tap the camera and photograph the whole receipt. AI sorts the purchases into categories; you check the items and save them as one operation or by category. Needs AI connected: the free standard one, or your own key with a model that understands images.'],
      },
      {
        q: ['Как добавлять операции из уведомлений банка?', 'How do I add operations from bank notifications?'],
        a: ['Только на Android: Настройки → «Способы заполнения операций» → «Из уведомлений банка». Включите, откройте доступ к уведомлениям и выберите приложения банков: установленные стоят первыми, остальные разложены по странам, искать можно по стране или названию. Уведомление об оплате или поступлении станет черновиком: на вкладке «Операции» появится строка, где его можно добавить, изменить или пропустить. Уведомления разбираются на телефоне и никуда не отправляются.',
          'Android only: Settings → «Operation input methods» → «From bank notifications». Turn it on, open access to notifications and choose the bank apps: the installed ones come first, the others are grouped by country, and you can search by country or name. A notification about a payment or incoming money becomes a draft: a line appears on the «Operations» tab where you can add, edit or skip it. Notifications are processed on the phone and sent nowhere.'],
      },
      {
        q: ['Что такое избранное и автоповтор?', 'What are favorites and repeat?'],
        a: ['Звёздочка в шапке операции сохраняет её в избранное — потом её можно внести одним касанием (★ на вкладке «Операции»). Значок повтора включает автоповтор: каждый день, неделю, месяц или год операция будет записываться сама — удобно для зарплаты, аренды, подписок.',
          'The star at the top of an operation saves it to favorites, so you can enter it again in one tap (★ on the «Operations» tab). The repeat icon turns on auto-repeat: the operation is recorded by itself every day, week, month or year — handy for salary, rent and subscriptions.'],
      },
      {
        q: ['Как записать перевод между счетами?', 'How do I record a transfer between accounts?'],
        a: ['В форме операции выберите тип «Перевод», укажите счёт списания и счёт зачисления. Перевод не считается ни доходом, ни расходом. Можно указать комиссию.',
          'In the operation form choose the «Transfer» type and pick the from and to accounts. A transfer counts as neither income nor expense. You can add a fee.'],
      },
      {
        q: ['Как оформить возврат?', 'How do I record a refund?'],
        a: ['Откройте расход и нажмите «Возврат». Деньги вернутся на тот же счёт, а расходы по категории уменьшатся. Дату можно взять как у исходной операции или сегодняшнюю.',
          'Open an expense and tap «Refund». The money returns to the same account and the category\'s spending goes down. The date can be the original one or today.'],
      },
      {
        q: ['Как вести общий счёт с другим человеком?', 'How do I keep an account together with someone?'],
        a: ['Настройки → «Совместные счета»: войдите через Google, выберите счёт и пригласите человека по его почте Google. Он войдёт в своём приложении под этой почтой и примет приглашение. Операции по счёту появляются у всех участников, значок облака рядом со счётом показывает, синхронизирован ли он. В облако попадают только совместные счета, остальные данные остаются на телефоне.',
          'Settings → «Shared accounts»: sign in with Google, choose an account and invite the person by their Google email. They sign in with that email in their app and accept. The account\'s operations appear for every member; the cloud icon next to the account shows whether it is synced. Only shared accounts go to the cloud; other data stays on the phone.'],
      },
      {
        q: ['Как вести долги?', 'How do I track debts?'],
        a: ['Выберите счёт-долг (группа «Долги») и укажите человека в поле «Человек». На вкладке «Счета» → «Долги по людям» видно, кто сколько должен вам и кому должны вы. Поиск находит операции по имени человека.',
          'Choose a debt account (the «Debts» group) and enter the person in the «Person» field. «Accounts» → «Debts by person» shows who owes you and whom you owe. Search finds operations by the person\'s name.'],
      },
      {
        q: ['Можно ли отменить изменение или удаление?', 'Can I undo an edit or deletion?'],
        a: ['Да. После изменения или удаления внизу появляется кнопка «Отменить» на несколько секунд. Её можно выключить в Настройках.',
          'Yes. After an edit or deletion an «Undo» button appears at the bottom for a few seconds. It can be turned off in Settings.'],
      },
      {
        q: ['Как изменить дату и время операции?', 'How do I change an operation\'s date and time?'],
        a: ['В форме операции нажмите на дату, чтобы выбрать день в календаре, и на время, чтобы выбрать часы и минуты.',
          'In the operation form tap the date to pick a day in the calendar, and the time to pick hours and minutes.'],
      },
    ],
  },
  {
    title: ['Просмотр и поиск', 'Viewing and search'], icon: 'calendar-month',
    items: [
      {
        q: ['Что показывают вкладки День, Календарь, Месяц, Итог?', 'What do the Day, Calendar, Month and Summary tabs show?'],
        a: ['День — список операций по дням. Календарь — суммы доходов и расходов на каждый день. Месяц — итоги по неделям. Итог — бюджет месяца, свободные деньги, прогноз и выгрузка в Excel. Стрелки ‹ › листают месяцы.',
          'Day is a list of operations by day. Calendar shows income and spending for each day. Month shows totals by week. Summary has the month\'s budget, free money, forecast and Excel export. The ‹ › arrows flip months.'],
      },
      {
        q: ['Как найти операцию?', 'How do I find an operation?'],
        a: ['Нажмите лупу на вкладке «Операции». Поиск ищет по категории, заметке, счёту, сумме и человеку. Ползунки (фильтр) показывают только доходы, расходы или переводы.',
          'Tap the magnifier on the «Operations» tab. Search looks through category, note, account, amount and person. The sliders (filter) show only income, expenses or transfers.'],
      },
      {
        q: ['Как следить за подписками?', 'How do I track subscriptions?'],
        a: ['Карточка «Подписки» находится в «Аналитика» → «Расходы» за месяц. Приложение само предлагает расходы, которые повторяются через равное время. Подписку можно отметить и самим: откройте операцию, нажмите «Это подписка», выберите период и сохраните. Вы увидите сумму в месяц и в год, дату следующего списания и подорожание. Там же включается напоминание за день до списания.',
          'The «Subscriptions» card is in «Analytics» → «Expenses» for a month. The app suggests expenses that repeat at equal intervals. You can also mark one yourself: open the operation, tap «This is a subscription», choose the period and save. You will see the total per month and year, the next charge date and price rises. A reminder the day before a charge is turned on there too.'],
      },
      {
        q: ['Где посмотреть аналитику?', 'Where is the analytics?'],
        a: ['Вкладка «Аналитика»: диаграмма по категориям за неделю, месяц, год или свой период, список категорий (нажмите, чтобы увидеть операции) и динамика за полгода.',
          'The «Analytics» tab: a chart by category for a week, month, year or custom period, a list of categories (tap to see the operations) and the six-month trend.'],
      },
    ],
  },
  {
    title: ['Счета', 'Accounts'], icon: 'account-balance-wallet',
    items: [
      {
        q: ['Чем актив отличается от пассива?', 'What\'s the difference between an asset and a liability?'],
        a: ['Актив — ваши деньги: наличные, карты, вклады (синий цвет). Пассив — то, что вы должны: кредиты, долги (красный цвет). Пассивы показываются без минуса, а Баланс = Активы − Пассивы.',
          'An asset is your money: cash, cards, deposits (blue). A liability is what you owe: loans and debts (red). Liabilities are shown without a minus, and Balance = Assets − Liabilities.'],
      },
      {
        q: ['Как исправить остаток на счёте?', 'How do I correct an account balance?'],
        a: ['Откройте счёт → ✏️ и введите текущий остаток. Приложение предложит записать разницу операцией «Корректировка» или просто сохранить новый остаток.',
          'Open the account → ✏️ and enter the current balance. The app offers to record the difference as an «Adjustment» operation or just save the new balance.'],
      },
      {
        q: ['Что значит «Учитывать в общем балансе»?', 'What does «Include in total balance» mean?'],
        a: ['Если выключить, счёт не попадёт в общий баланс на вкладке «Счета» — удобно для накоплений или чужих денег.',
          'When off, the account is left out of the total balance on the «Accounts» tab — handy for savings or someone else\'s money.'],
      },
    ],
  },
  {
    title: ['Бюджет / Лимит', 'Budget / Limit'], icon: 'pie-chart',
    items: [
      {
        q: ['Чем лимит отличается от бюджета?', 'What is the difference between a limit and a budget?'],
        a: ['Лимит — одна сумма на все траты месяца: например, доход 500 000, откладываете 20% — лимит 400 000. Бюджет — отдельные суммы на категории: продукты, кафе, транспорт. В Настройки → «Бюджет / Лимит» выберите режим: «Общий лимит» (только лимит), «Бюджет» (суммы по категориям, лимит — их сумма) или «Комбинированный» (общий лимит и бюджеты отдельных категорий внутри него; остаток лимита — на всё остальное).',
          'A limit is one amount for all of the month\'s spending: say your income is 500,000 and you save 20% — the limit is 400,000. A budget is a separate amount per category: groceries, cafes, transport. In Settings → «Budget / Limit» choose a mode: «Total limit» (the limit only), «Budget» (amounts by category; the limit is their sum) or «Combined» (a total limit with budgets for some categories inside it; the rest of the limit is for everything else).'],
      },
      {
        q: ['Как создать бюджет?', 'How do I create a budget?'],
        a: ['В режиме «Бюджет» или «Комбинированный»: Настройки → «Бюджет / Лимит» → «+». Выберите «Расход» (лимит трат) или «Доход» (план поступлений), категорию или подкатегорию, сумму и период — месяц или год. Бюджет на категорию учитывает и её подкатегории. Годовые бюджеты в месячный лимит не входят.',
          'In the «Budget» or «Combined» mode: Settings → «Budget / Limit» → «+». Choose «Expense» (a spending limit) or «Income» (an income plan), a category or subcategory, the amount and the period — month or year. A category budget also counts its subcategories. Yearly budgets are not part of the monthly limit.'],
      },
      {
        q: ['Что такое обязательный платёж?', 'What is a mandatory payment?'],
        a: ['Аренда, кредит, связь — то, что нужно платить каждый месяц. Отметьте категорию как обязательную (Настройки → «Категории» → категория) и укажите сумму и день оплаты — можно примерно. Платёж резервируется в лимите и учитывается в «Свободно до дохода» и прогнозе. Пока в месяце нет операций по этой категории, берутся указанные сумма и день; после оплаты — фактическая сумма. Если платите частями, до дня оплаты прогноз ждёт остаток. Оплату записывайте именно в эту категорию.',
          'Rent, a loan, a phone bill — things you pay every month. Mark the category as mandatory (Settings → «Categories» → the category) and set the amount and the payment day — rough figures are fine. The payment is reserved in the limit and counted in «Free until income» and the forecast. Until there are operations in that category this month, the set amount and day are used; after paying, the actual amount. If you pay in parts, the forecast expects the rest until the payment day. Record the payment in exactly that category.'],
      },
      {
        q: ['Как считается «Свободно до дохода»?', 'How is «Free until income» calculated?'],
        a: ['Деньги на счетах минус оставшиеся обязательные платежи до даты дохода, а также сколько можно тратить в день. Укажите дни получения дохода в Настройки → «Бюджет / Лимит» → «Доход». Этот же расчёт показывает виджет «Свободно до дохода». Полоску на вкладке «Операции» можно скрыть: Настройки → «Оформление».',
          'Money on your accounts minus the mandatory payments left before your income date, plus how much you can spend per day. Set your income days in Settings → «Budget / Limit» → «Income». The «Free until income» widget shows the same figure. The strip on the «Operations» tab can be hidden: Settings → «Appearance».'],
      },
    ],
  },
  {
    title: ['Категории', 'Categories'], icon: 'category',
    items: [
      {
        q: ['Как добавить или изменить категорию?', 'How do I add or change a category?'],
        a: ['Настройки → «Категории». Можно добавить категорию или подкатегорию (выберите родительскую), сменить название, цвет и иконку, удалить даже стандартные категории и вернуть их обратно. Новую категорию можно создать и прямо из формы операции.',
          'Settings → «Categories». Add a category or subcategory (pick a parent), change the name, color and icon, delete even built-in categories and bring them back. You can also create a category right from the operation form.'],
      },
      {
        q: ['Почему приложение само подставляет категорию?', 'Why does the app pick the category by itself?'],
        a: ['Оно запоминает, какую категорию вы выбираете для слов из заметки, и подставляет её в следующий раз. Выученное можно забыть: Настройки → «Способы заполнения операций» → «Забыть выученные категории».',
          'It remembers which category you choose for words in the note and fills it in next time. You can reset this: Settings → «Operation input methods» → «Forget learned categories».'],
      },
    ],
  },
  {
    title: ['Данные и резервные копии', 'Data and backups'], icon: 'backup',
    items: [
      {
        q: ['Где хранятся мои данные?', 'Where is my data stored?'],
        a: ['Только на вашем телефоне. Приложение не отправляет данные на свои серверы. Наружу они уходят, только если вы сами включите Google Диск, синхронизацию с ПК или ИИ.',
          'Only on your phone. The app doesn\'t send data to any servers of its own. Data leaves the phone only if you turn on Google Drive, PC sync or AI yourself.'],
      },
      {
        q: ['Как работают резервные копии?', 'How do backups work?'],
        a: ['При открытии приложения делается автоматическая копия — ежедневно, еженедельно или ежемесячно, хранится заданное число копий. Копию можно сохранять в дополнительную папку и на Google Диск. Нажмите на копию, чтобы отправить её как .json или .txt.',
          'When the app opens it makes an automatic copy — daily, weekly or monthly — and keeps the number of copies you set. Copies can also go to an extra folder and to Google Drive. Tap a copy to send it as .json or .txt.'],
      },
      {
        q: ['Как перенести данные на новый телефон?', 'How do I move my data to a new phone?'],
        a: ['На старом телефоне сделайте копию (или включите Google Диск). На новом: Настройки → «Резервные копии» → «Восстановить из файла» или «Восстановить с Google Диска». Перед восстановлением текущие данные сохраняются отдельной копией, так что его можно отменить.',
          'On the old phone make a copy (or turn on Google Drive). On the new one: Settings → «Backups» → «Restore from file» or «Restore from Google Drive». Before a restore the current data is saved as a separate copy, so it can be undone.'],
      },
      {
        q: ['Как подключить Google Диск?', 'How do I connect Google Drive?'],
        a: ['Настройки → «Резервные копии» → «Подключить Google Диск» и войдите в свой аккаунт Google. Копии будут сами загружаться в папку «MoneyDaily backups» на вашем Диске. Приложение видит только свои файлы.',
          'Settings → «Backups» → «Connect Google Drive» and sign in with your Google account. Copies are uploaded automatically to the «MoneyDaily backups» folder on your Drive. The app sees only its own files.'],
      },
      {
        q: ['Как выгрузить операции в Excel?', 'How do I export operations to Excel?'],
        a: ['Настройки → «Экспорт и импорт» → «Выгрузить в Excel». Выберите период, счета, категории и тип операций. В файле — дашборд факт/бюджет, динамика по месяцам, графики и таблица операций.',
          'Settings → «Export and import» → «Export to Excel». Choose the period, accounts, categories and operation type. The file has an actual/budget dashboard, monthly trend, charts and the operations table.'],
      },
      {
        q: ['Как загрузить данные из файла?', 'How do I import data from a file?'],
        a: ['Настройки → «Экспорт и импорт» → «Импорт». Операции — из файла .json или .txt (если счёта из файла нет, он будет создан). Бюджет — из Excel-шаблона: скачайте шаблон, впишите лимиты и загрузите.',
          'Settings → «Export and import» → «Import». Operations come from a .json or .txt file (accounts missing in the app are created). The budget comes from an Excel template: download it, enter the limits and upload it.'],
      },
    ],
  },
  {
    title: ['Компьютер, ИИ и виджеты', 'Computer, AI and widgets'], icon: 'devices',
    items: [
      {
        q: ['Как синхронизировать с компьютером?', 'How do I sync with a computer?'],
        a: ['Установите программу для компьютера, откройте в ней «Файл → Подключить телефон…» и отсканируйте QR-код в Настройки → «Связь с ПК». Телефон и компьютер должны быть в одной сети Wi-Fi. Данные идут напрямую, без облака, и зашифрованы. Версии на телефоне и компьютере должны быть свежими: старый QR-код больше не подходит.',
          'Install the desktop program, open «File → Connect phone…» in it and scan the QR code in Settings → «PC connection». The phone and computer must be on the same Wi-Fi. Data goes directly, with no cloud, and is encrypted. Both the phone and the computer need a recent version: an old QR code no longer works.'],
      },
      {
        q: ['Зачем подключать ИИ?', 'Why connect AI?'],
        a: ['С ИИ точнее работают голосовой ввод и ввод одной строкой, появляется чек по фото и можно задавать вопросы о своих финансах в «Спросить ИИ». Настройки → «ИИ / API»: «Стандартный ИИ» бесплатный (вход через OpenRouter, до 50 запросов в день), либо укажите ключ своего провайдера. Ключ хранится только на этом устройстве: он не попадает в резервные копии и не передаётся на компьютер. Без ИИ всё остальное работает.',
          'With AI, voice and one-line input are more accurate, receipt photos become available, and you can ask questions about your finances in «Ask AI». Settings → «AI / API»: «Standard AI» is free (sign in with OpenRouter, up to 50 requests a day), or enter a key from your own provider. The key is stored only on this device: it is not put into backups or passed to the computer. Everything else works without AI.'],
      },
      {
        q: ['Как добавить виджет?', 'How do I add a widget?'],
        a: ['Долгое нажатие на пустом месте главного экрана → «Виджеты» → найдите приложение. Есть быстрый ввод, отдельные кнопки для каждого способа и «Свободно до дохода». Размер виджета можно менять: долгое нажатие на виджет и потяните за края. В Настройки → «Виджеты» выбирается, спрашивать ли PIN-код перед вводом с виджета и оставаться ли в приложении после ввода (иначе оно сворачивается).',
          'Long-press an empty spot on the home screen → «Widgets» → find the app. There\'s quick input, separate buttons for each method and «Free until income». Widgets can be resized: long-press the widget and drag its edges. Settings → «Widgets» sets whether to ask for the PIN before input from a widget and whether to stay in the app after it (otherwise it is minimized).'],
      },
      {
        q: ['Как настроить напоминания?', 'How do I set up reminders?'],
        a: ['Настройки → «Напоминания»: время и дни недели. Уведомление напомнит внести траты за день. Работает без интернета.',
          'Settings → «Reminders»: the time and weekdays. A notification reminds you to enter the day\'s spending. Works offline.'],
      },
    ],
  },
  {
    title: ['Настройки и обновления', 'Settings and updates'], icon: 'settings',
    items: [
      {
        q: ['Как защитить приложение?', 'How do I protect the app?'],
        a: ['Настройки → «Защита» → PIN-код. Он спрашивается при запуске и после минуты в фоне. Можно входить по отпечатку или лицу. PIN хранится только на телефоне.',
          'Settings → «Security» → PIN. It\'s asked at launch and after a minute in the background. You can also unlock with fingerprint or face. The PIN is stored only on the phone.'],
      },
      {
        q: ['Как сменить язык, тему, валюту, размер текста?', 'How do I change the language, theme, currency or text size?'],
        a: ['Всё в Настройках: «Язык», «Тема» (светлая, тёмная, системная), «Валюта» и «Курс валют», «Масштаб текста», «Начало недели», «Показывать копейки».',
          'All in Settings: «Language», «Theme» (light, dark, system), «Currency» and «Exchange rates», «Text size», «Week starts on», «Show cents».'],
      },
      {
        q: ['Как обновить приложение?', 'How do I update the app?'],
        a: ['Когда выходит новая версия, вверху появляется плашка. Нажмите «Обновить» — новая версия скачается внутри приложения (видна полоска загрузки), затем Android попросит подтвердить установку. В первый раз Android попросит разрешить установку из этого приложения. Данные при обновлении сохраняются. Проверить вручную: Настройки → «Обновления».',
          'When a new version is out, a banner appears at the top. Tap «Update» — the new version downloads inside the app (with a progress bar), then Android asks you to confirm the install. The first time, Android asks to allow installs from this app. Your data is kept. To check by hand: Settings → «Updates».'],
      },
      {
        q: ['Как пройти обучение снова?', 'How do I take the tour again?'],
        a: ['Настройки → «Обучение».', 'Settings → «Tour».'],
      },
    ],
  },
];
