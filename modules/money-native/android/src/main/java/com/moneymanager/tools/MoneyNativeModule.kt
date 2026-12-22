package com.moneymanager.tools

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What the app needs from Android and no library gives: going to the background, and bank notifications. */
class MoneyNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("MoneyNative")

    AsyncFunction("minimizeApp") {
      appContext.currentActivity?.moveTaskToBack(true)
      Unit
    }.runOnQueue(Queues.MAIN)

    Function("isBankAccessGranted") {
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
      enabled.split(":").any { ComponentName.unflattenFromString(it)?.packageName == context.packageName }
    }

    AsyncFunction("openBankAccessSettings") {
      val own = ComponentName(context, BankListenerService::class.java)
      val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        // Android 11 and later: straight to the switch of this app.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          context.startActivity(
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
              .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, own.flattenToString())
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
        } else {
          context.startActivity(list)
        }
      } catch (e: Exception) {
        context.startActivity(list)
      }
      Unit
    }.runOnQueue(Queues.MAIN)

    Function("setBankApps") { packages: List<String> ->
      BankInbox.setApps(context, packages)
    }

    Function("readBankNotifications") {
      BankInbox.read(context)
    }

    Function("removeBankNotifications") { ids: List<String> ->
      BankInbox.remove(context, ids)
    }

    AsyncFunction("listApps") {
      val pm = context.packageManager
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
        .filter { it.activityInfo.packageName != context.packageName }
        .map { mapOf("pkg" to it.activityInfo.packageName, "label" to it.loadLabel(pm).toString()) }
        .distinctBy { it["pkg"] }
    }
  }
}
