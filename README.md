# ProjectX

Релизы Android-приложения MoneyControl (APK).

Приложение само проверяет последний релиз этого репозитория
(`https://api.github.com/repos/kAldeshev/ProjectX/releases/latest`)
и предлагает скачать новую версию.

## Как выпустить версию

1. `node scripts/release.js 1.1.0 "Что нового"` — поднимает версию в `app.json` и `android/app/build.gradle`.
2. `cd android && gradlew assembleRelease`
3. Переименовать `android/app/build/outputs/apk/release/app-release.apk` в `MoneyControl-1.1.0.apk`.
4. **Releases → Draft a new release**:
   - тег `v1.1.0` (номер должен совпадать с версией в `app.json`);
   - в описании — что нового (это текст увидит пользователь в приложении);
   - прикрепить файл `.apk`;
   - **Publish release** (не Pre-release и не Draft — их приложение не видит).

Каждый APK должен быть подписан одним и тем же ключом, иначе Android не установит обновление поверх старой версии.
