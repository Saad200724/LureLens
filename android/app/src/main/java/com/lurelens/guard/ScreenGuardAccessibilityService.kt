package com.lurelens.guard

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.ConcurrentHashMap

/**
 * Passive on-screen chat reader for foreground chats & dismissed notifications.
 * Operates 100% offline; reads only chat text from monitored messenger packages.
 */
class ScreenGuardAccessibilityService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var pendingScan: Runnable? = null
    private val seenMessages = ConcurrentHashMap<String, Long>()

    private val timeOrUiRegex = Regex(
        """^(\d{1,2}:\d{2}(\s?[AP]M)?|today|yesterday|type a message|message|messages|compose|online|typing\.\.\.|last seen.*|end-to-end encrypted|profile|mute|search|chat info|customize chat|media & files|privacy & support|audio call|video call|call back|call again|delivered|seen.*)$""",
        RegexOption.IGNORE_CASE
    )

    override fun onServiceConnected() {
        super.onServiceConnected()
        LureLensEngine.ensureLoaded(applicationContext)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val pkg = event.packageName?.toString() ?: return
        if (pkg == packageName) return

        pendingScan?.let { handler.removeCallbacks(it) }
        val task = Runnable { scanActiveWindow(pkg) }
        pendingScan = task
        handler.postDelayed(task, 450L)
    }

    override fun onInterrupt() {
        pendingScan?.let { handler.removeCallbacks(it) }
    }

    private fun scanActiveWindow(pkg: String) {
        val root = rootInActiveWindow ?: return
        val screenWidth = resources.displayMetrics.widthPixels.coerceAtLeast(1)

        val textNodes = mutableListOf<Pair<String, Rect>>()
        collectTextNodes(root, textNodes, depth = 0)
        if (textNodes.isEmpty()) return

        // Top-most text near the app bar (y < 14% of screen height) is typically the contact/chat title
        val screenHeight = resources.displayMetrics.heightPixels.coerceAtLeast(1)
        val headerCandidate = textNodes
            .filter { (txt, r) -> r.top in 1..(screenHeight * 0.16).toInt() && itTextValidHeader(txt) }
            .minByOrNull { (_, r) -> r.top }
            ?.first
            ?: pkg

        val now = System.currentTimeMillis()
        var seq = 0

        for ((rawText, rect) in textNodes) {
            // Skip top header bar and bottom compose bar
            if (rect.top < screenHeight * 0.14 || rect.bottom > screenHeight * 0.90) continue
            val text = rawText.trim()
            if (text.length < 4 || timeOrUiRegex.matches(text)) continue
            if (text == headerCandidate) continue

            val sender = if (rect.left > screenWidth * 0.32) Sender.ME else Sender.OTHER
            val dedupeKey = "$headerCandidate|${sender.name}|$text"
            if (seenMessages.size > 600) {
                seenMessages.entries.removeIf { now - it.value > 1_800_000L }
            }

            if (seenMessages.putIfAbsent(dedupeKey, now) == null) {
                LureLensEngine.ingest(
                    context = applicationContext,
                    contact = headerCandidate,
                    text = text,
                    timestampMs = now + (seq++ * 100L),
                    sender = sender
                )
            }
        }
    }

    private fun itTextValidHeader(text: String): Boolean {
        val t = text.trim()
        return t.length in 2..48 && !timeOrUiRegex.matches(t)
    }

    private fun collectTextNodes(
        node: AccessibilityNodeInfo?,
        out: MutableList<Pair<String, Rect>>,
        depth: Int
    ) {
        if (node == null || depth > 14 || out.size >= 180) return

        val text = node.text?.toString()?.trim()
        if (!text.isNullOrEmpty() && !node.isEditable) {
            val rect = Rect()
            node.getBoundsInScreen(rect)
            if (rect.width() > 0 && rect.height() > 0) {
                out.add(text to rect)
            }
        }

        val count = node.childCount
        for (i in 0 until count) {
            val child = node.getChild(i) ?: continue
            collectTextNodes(child, out, depth + 1)
        }
    }
}
