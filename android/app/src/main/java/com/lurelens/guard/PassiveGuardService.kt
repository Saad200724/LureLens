package com.lurelens.guard

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class PassiveGuardService : NotificationListenerService() {

    private val monitoredPackages = setOf(
        "com.whatsapp",
        "org.telegram.messenger",
        "com.instagram.android"
    )

    override fun onListenerConnected() {
        super.onListenerConnected()
        LureLensEngine.ensureLoaded(applicationContext)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        if (sbn.packageName !in monitoredPackages) return

        val notification = sbn.notification ?: return

        // Filter out group summaries and ongoing/system notifications
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: return
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: return

        if (title.isEmpty() || text.isEmpty()) return
        if (isSystemNotificationText(text)) return

        LureLensEngine.ingest(
            context = applicationContext,
            contact = title,
            text = text,
            timestampMs = System.currentTimeMillis(),
            sender = Sender.OTHER
        )
    }

    private fun isSystemNotificationText(text: String): Boolean {
        val lower = text.lowercase()
        return lower.contains("checking for new messages") ||
            lower.contains("messages from") ||
            lower.startsWith("backup in progress") ||
            lower.endsWith("new messages")
    }
}
