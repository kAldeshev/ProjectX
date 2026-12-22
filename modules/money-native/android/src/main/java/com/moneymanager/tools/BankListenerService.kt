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
    const val UNIT = "₸|₽|₺|₾|€|£|¥|[$]|тг|тенге|теңге|руб|сом|KZT|RUB|USD|EUR|KGS|UZS|TRY|GEL|CNY|GBP|AED"
    val MONEY = Regex("\\d[\\d\\s.,'\u00A0\u202F]*(?:$UNIT)|(?:$UNIT)\\s*\\d", RegexOption.IGNORE_CASE)
  }
}
