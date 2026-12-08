# ProjectX

Релизы Android-приложения (APK).

Приложение само проверяет последний релиз этого репозитория
(`https://api.github.com/repos/kAldeshev/ProjectX/releases/latest`)
и предлагает скачать новую версию.

## Как выпустить версию

1. `node scripts/release.js 1.1.0 "Что нового"` — поднимает версию в `app.json` и `android/app/build.gradle`.
2. `cd android && gradlew assembleRelease`
3. `node scripts/release.js publish` — создаёт релиз `v1.1.0` и прикрепляет APK.

Номер тега должен совпадать с версией в `app.json`. Описание релиза пользователь видит в приложении как «что нового».
Черновики и pre-release приложение не видит.

Каждый APK должен быть подписан одним и тем же ключом, иначе Android не установит обновление поверх старой версии.
