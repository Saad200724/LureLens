package com.lurelens.guard

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.ConcurrentHashMap

class PassiveGuardService : NotificationListenerService() {

    private val monitoredPackages = setOf(
        "com.whatsapp",
        "com.whatsapp.w4b",
        "com.facebook.orca",
        "com.facebook.mlite",
        "com.viber.voip",
        "org.telegram.messenger",
        "org.thunderdog.challegram",
        "com.instagram.android",
        "org.thoughtcrime.securesms",
        "com.discord",
        "com.snapchat.android",
        "com.tencent.mm",
        "com.google.android.apps.messaging"
    )

    // Deduplicate re-posted MessagingStyle notification bundles: key = contact|text|msgTime
    private val seenKeys = ConcurrentHashMap<String, Long>()

    override fun onListenerConnected() {
        super.onListenerConnected()
        LureLensEngine.ensureLoaded(applicationContext)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val notification = sbn.notification ?: return

        // Ignore our own alerts and ongoing/group-summary containers
        if (sbn.packageName == packageName) return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val extras = notification.extras ?: return
        val isKnownMessenger = sbn.packageName in monitoredPackages
        val isMessagingCategory = notification.category == Notification.CATEGORY_MESSAGE ||
            extras.containsKey(Notification.EXTRA_MESSAGES)

        if (!isKnownMessenger && !isMessagingCategory) return

        val fallbackTitle = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()?.trim()
            ?: extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim()
            ?: ""

        // 1. Prefer Android MessagingStyle EXTRA_MESSAGES (used by WhatsApp, Messenger, Viber, Telegram, Signal)
        @Suppress("DEPRECATION")
        val rawMessages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
        if (rawMessages != null && rawMessages.isNotEmpty()) {
            var ingestedAny = false
            for (item in rawMessages) {
                val bundle = item as? Bundle ?: continue
                val msgText = bundle.getCharSequence("text")?.toString()?.trim() ?: continue
                if (msgText.isEmpty() || isSystemNotificationText(msgText)) continue

                val senderName = bundle.getCharSequence("sender")?.toString()?.trim()
                    ?: fallbackTitle.ifEmpty { sbn.packageName }
                val msgTime = bundle.getLong("time", sbn.postTime).let {
                    if (it > 0L) it else System.currentTimeMillis()
                }

                if (markSeenIfNew(senderName, msgText, msgTime)) {
                    LureLensEngine.ingest(
                        context = applicationContext,
                        contact = senderName,
                        text = msgText,
                        timestampMs = msgTime,
                        sender = Sender.OTHER
                    )
                    ingestedAny = true
                }
            }
            if (ingestedAny) return
        }

        // 2. Fallback to EXTRA_TEXT_LINES (InboxStyle summaries used by older Viber/Messenger builds)
        val textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        if (textLines != null && textLines.isNotEmpty() && fallbackTitle.isNotEmpty()) {
            var ingestedAny = false
            for ((idx, lineCs) in textLines.withIndex()) {
                val line = lineCs?.toString()?.trim() ?: continue
                if (line.isEmpty() || isSystemNotificationText(line)) continue
                val ts = (if (sbn.postTime > 0L) sbn.postTime else System.currentTimeMillis()) + idx
                if (markSeenIfNew(fallbackTitle, line, ts)) {
                    LureLensEngine.ingest(
                        context = applicationContext,
                        contact = fallbackTitle,
                        text = line,
                        timestampMs = ts,
                        sender = Sender.OTHER
                    )
                    ingestedAny = true
                }
            }
            if (ingestedAny) return
        }

        // 3. Standard single-message notification (EXTRA_BIG_TEXT or EXTRA_TEXT)
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim()
            ?: return

        if (fallbackTitle.isEmpty() || text.isEmpty() || isSystemNotificationText(text)) return
        val postTs = if (sbn.postTime > 0L) sbn.postTime else System.currentTimeMillis()

        if (markSeenIfNew(fallbackTitle, text, postTs)) {
            LureLensEngine.ingest(
                context = applicationContext,
                contact = fallbackTitle,
                text = text,
                timestampMs = postTs,
                sender = Sender.OTHER
            )
        }
    }

    private fun markSeenIfNew(contact: String, text: String, ts: Long): Boolean {
        val now = System.currentTimeMillis()
        if (seenKeys.size > 400) {
            seenKeys.entries.removeIf { now - it.value > 600_000L }
        }
        val key = "$contact|$text|${ts / 1000L}"
        return seenKeys.putIfAbsent(key, now) == null
    }

    private fun isSystemNotificationText(text: String): Boolean {
        val lower = text.lowercase()
        return lower.contains("checking for new messages") ||
            lower.startsWith("backup in progress") ||
            lower.matches(Regex("""^\d+\s+new\s+messages?$""")) ||
            lower.matches(Regex("""^\d+\s+messages?\s+from\s+\d+\s+chats?$"""))
    }
}
