package com.moneymanager.tools

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bank notifications waiting for the app to read them. They stay in the app's own storage and are
 * removed once the app has made drafts of them.
 */
internal object BankInbox {
  private const val PREFS = "bank_inbox"
  private const val APPS = "apps"
  private const val ITEMS = "items"
  private const val MAX_ITEMS = 200
  private const val REPEAT_MS = 3 * 60_000L

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun load(context: Context): JSONArray = try {
    JSONArray(prefs(context).getString(ITEMS, "[]"))
  } catch (e: Exception) {
    JSONArray()
  }

  @Synchronized
  fun setApps(context: Context, apps: Collection<String>) {
    val edit = prefs(context).edit().putStringSet(APPS, apps.toSet())
    // Turned off: nothing is kept.
    if (apps.isEmpty()) edit.remove(ITEMS)
    edit.apply()
  }

  fun isChosen(context: Context, pkg: String): Boolean =
    prefs(context).getStringSet(APPS, emptySet())?.contains(pkg) == true

  @Synchronized
  fun add(context: Context, pkg: String, title: String, text: String, time: Long) {
    val items = load(context)
    // An app may post the same notification again when it updates it.
    for (i in 0 until items.length()) {
      val x = items.getJSONObject(i)
      if (x.optString("pkg") == pkg && x.optString("title") == title && x.optString("text") == text &&
        Math.abs(x.optLong("time") - time) < REPEAT_MS) return
    }
    items.put(
      JSONObject()
        .put("id", "${time}_${(pkg + title + text).hashCode()}")
        .put("pkg", pkg).put("title", title).put("text", text).put("time", time)
    )
    while (items.length() > MAX_ITEMS) items.remove(0)
    prefs(context).edit().putString(ITEMS, items.toString()).apply()
  }

  @Synchronized
  fun read(context: Context): List<Map<String, Any>> {
    val items = load(context)
    return (0 until items.length()).map { i ->
      val x = items.getJSONObject(i)
      mapOf(
        "id" to x.optString("id"),
        "pkg" to x.optString("pkg"),
        "title" to x.optString("title"),
        "text" to x.optString("text"),
        "time" to x.optLong("time").toDouble()
      )
    }
  }

  @Synchronized
  fun remove(context: Context, ids: Collection<String>) {
    val gone = ids.toSet()
    val items = load(context)
    val left = JSONArray()
    for (i in 0 until items.length()) {
      val x = items.getJSONObject(i)
      if (!gone.contains(x.optString("id"))) left.put(x)
    }
    prefs(context).edit().putString(ITEMS, left.toString()).apply()
  }
}
