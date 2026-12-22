package com.moneymanager.tools

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Keeps the notifications of the bank apps the user chose, and only those that name an amount of
 * money: codes from messages and everything from other apps are passed over at once.
 */
class BankListenerService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val context = applicationContext
    if (!BankInbox.isChosen(context, sbn.packageName)) return
    val n = sbn.notification ?: return
    if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0 || sbn.isOngoing) return
    val extras = n.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty().trim()
    val short = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty().trim()
    val long = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty().trim()
    val text = if (long.length > short.length) long else short
    if (!MONEY.containsMatchIn("$title\n$text")) return
    BankInbox.add(context, sbn.packageName, title.take(200), text.take(1000), sbn.postTime)
  }

  private companion object {
    // Wider than the rules of src/utils/bankParser.ts: they make the choice, this only passes over the rest.
    const val UNIT = "\\p{Sc}|\\p{L}\\p{Sc}|тг|тенге|теңге|руб|р(?!\\p{L})|сом|сум|сўм|смн|манат|грн|драм|դրամ|ლარი|som|so.m|manat|lei|" +
      "元|人民币|人民幣|円|원|kr|S?Fr\\.|Br|TL|zł|Kč|Ft|euro|reais|pesos?|" +
      "KZT|RUB|RUR|USD|EUR|GBP|TRY|GEL|KGS|UZS|UAH|BYN|AMD|AZN|MDL|TJS|TMT|CHF|CNY|RMB|KRW|JPY|BRL|CAD|AUD|ARS|COP|" +
      "SEK|NOK|DKK|ISK|PLN|CZK|HUF|RON|INR|ILS|THB|VND|HKD|SGD|NZD|AED|EGP|IDR|MXN"
    val MONEY = Regex("\\d[\\d\\s.,'’\u00A0\u202F]*(?:$UNIT)|(?:$UNIT)[\\s\u00A0\u202F+\\-−–]*\\d", RegexOption.IGNORE_CASE)
  }
}
