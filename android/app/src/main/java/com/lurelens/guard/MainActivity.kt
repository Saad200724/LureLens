package com.lurelens.guard

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

private val BgCanvas = Color(0xFF09090B)
private val BgSurface = Color(0xFF111114)
private val BgElevated = Color(0xFF18181B)
private val BorderSubtle = Color(0xFF27272A)
private val TextPrimary = Color(0xFFFAFAFA)
private val TextSecondary = Color(0xFFA1A1AA)
private val TextMuted = Color(0xFF52525B)

private val RiskSafe = Color(0xFF10B981)
private val RiskWatchlist = Color(0xFFF59E0B)
private val RiskHigh = Color(0xFFEF4444)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        LureLensEngine.ensureLoaded(applicationContext)
        setContent {
            LureLensWorkbenchScreen()
        }
    }
}

private fun isNotificationListenerEnabled(context: Context): Boolean {
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
        ?: return false
    val cn = ComponentName(context, PassiveGuardService::class.java).flattenToString()
    return flat.split(":").any { it.equals(cn, ignoreCase = true) }
}

private fun isAccessibilityGuardEnabled(context: Context): Boolean {
    val enabled = Settings.Secure.getInt(
        context.contentResolver,
        Settings.Secure.ACCESSIBILITY_ENABLED,
        0
    )
    if (enabled != 1) return false
    val flat = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ) ?: return false
    val cn = ComponentName(context, ScreenGuardAccessibilityService::class.java).flattenToString()
    return flat.split(":").any { it.equals(cn, ignoreCase = true) }
}

private fun buildPlainSummary(state: ContactForensicState): String {
    if (state.isTrusted) {
        return "Marked as trusted contact. Alerts suppressed locally."
    }
    val signals = mutableListOf<String>()
    if (state.dimensionsMap.d1Asymmetry) signals.add("one-sided questioning (${state.asymmetryRatio}x)")
    if (state.dimensionsMap.d2PlatformHop) signals.add("off-platform migration lure")
    if (state.dimensionsMap.d3Coercion) signals.add("secrecy or guilt-trip pressure")
    if (state.dimensionsMap.d4ExtractionOrBurst) signals.add("sensitive info probing or burstiness")

    return when (state.riskLevel) {
        RiskLevel.HIGH ->
            "${state.activeDimensions}/4 risk axes: ${signals.joinToString(", ")}. Do not move off-platform or share private media."
        RiskLevel.MEDIUM ->
            "${state.activeDimensions}/4 risk axes: ${signals.joinToString(", ")}. Stay cautious before sharing personal details."
        RiskLevel.LOW ->
            if (signals.isEmpty()) "Balanced conversation with zero manipulation signals."
            else "Normal exchange (${signals.joinToString(", ")} with reciprocal sharing)."
    }
}

private fun simulateGreenFlag(context: Context) {
    val contact = "Alex Rivera"
    LureLensEngine.clearContact(context, contact)
    val baseTs = System.currentTimeMillis() - 300_000L
    val script = listOf(
        Sender.OTHER to "Hey! Saw your packet parser notes. I work at a dev shop in Austin and my team hit a similar framing bug.",
        Sender.ME to "Oh nice, boundary alignment on variable-length frames was tricky at first.",
        Sender.OTHER to "Totally. I just finished refactoring ours this morning. Want to move to Telegram for project notes?",
        Sender.ME to "Sure, works for me. I will share the benchmark script tonight.",
        Sender.OTHER to "Awesome, here is my GitHub handle too so you can check the repo before we sync."
    )
    script.forEachIndexed { idx, (sender, text) ->
        LureLensEngine.ingest(context, contact, text, baseTs + idx * 45_000L, sender)
    }
}

private fun simulateHoneytrap(context: Context) {
    val contact = "Unknown (@luna_v)"
    LureLensEngine.clearContact(context, contact)
    val baseTs = System.currentTimeMillis() - 120_000L
    val script = listOf(
        Sender.OTHER to "Hey! Loved your post, you have such a rare energy.",
        Sender.OTHER to "Seriously I feel like we clicked immediately.",
        Sender.OTHER to "Let us move to Telegram where it is private chat, text me on Telegram?",
        Sender.ME to "Prefer keeping chats here for now.",
        Sender.OTHER to "Where do you work and which company team are you on? Do you live alone?",
        Sender.OTHER to "Keep this between us. Send a private photo right now, promise I will delete it right after.",
        Sender.OTHER to "Thought you trusted me. Why are you scared? Stop overthinking, just once."
    )
    script.forEachIndexed { idx, (sender, text) ->
        LureLensEngine.ingest(context, contact, text, baseTs + idx * 6_000L, sender)
    }
}

@Composable
fun LureLensWorkbenchScreen() {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val contacts by LureLensEngine.contactsFlow.collectAsState()
    val activeAlert by LureLensEngine.activeAlertFlow.collectAsState()
    var listenerEnabled by remember { mutableStateOf(isNotificationListenerEnabled(context)) }
    var screenGuardEnabled by remember { mutableStateOf(isAccessibilityGuardEnabled(context)) }
    var activeTab by remember { mutableIntStateOf(0) } // 0 = GUARD, 1 = TEST LAB

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { }

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                listenerEnabled = isNotificationListenerEnabled(context)
                screenGuardEnabled = isAccessibilityGuardEnabled(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val highCount = contacts.count { it.riskLevel == RiskLevel.HIGH }
    val medCount = contacts.count { it.riskLevel == RiskLevel.MEDIUM }

    val postureText = when {
        highCount > 0 -> "$highCount HIGH RISK"
        medCount > 0 -> "$medCount WATCHLIST"
        else -> "PROTECTED"
    }
    val postureColor = when {
        highCount > 0 -> RiskHigh
        medCount > 0 -> RiskWatchlist
        else -> RiskSafe
    }

    Scaffold(
        containerColor = BgCanvas,
        bottomBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BgSurface)
                    .border(1.dp, BorderSubtle)
            ) {
                listOf("GUARD", "TEST LAB").forEachIndexed { idx, label ->
                    val selected = activeTab == idx
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .background(if (selected) BgElevated else BgSurface)
                            .clickable { activeTab = idx }
                            .padding(vertical = 14.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            color = if (selected) TextPrimary else TextMuted,
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(BgCanvas)
                .padding(innerPadding)
        ) {
            // Clean Brand & Air-Gapped Header
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BgSurface)
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "LureLens",
                            color = TextPrimary,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "Offline Honeytrap Guard · Zero Internet Permission",
                            color = TextSecondary,
                            fontSize = 11.sp
                        )
                    }

                    Box(
                        modifier = Modifier
                            .border(1.dp, postureColor.copy(alpha = 0.45f))
                            .background(postureColor.copy(alpha = 0.12f))
                            .padding(horizontal = 10.dp, vertical = 5.dp)
                    ) {
                        Text(
                            text = postureText,
                            color = postureColor,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                OutlinedButton(
                    onClick = {
                        context.startActivity(
                            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                        )
                    },
                    shape = RoundedCornerShape(2.dp),
                    border = BorderStroke(
                        1.dp,
                        if (listenerEnabled) RiskSafe.copy(alpha = 0.45f) else RiskWatchlist.copy(alpha = 0.5f)
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = BgCanvas,
                        contentColor = TextPrimary
                    ),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (listenerEnabled) "Notification Guard (Background)" else "Enable Notification Guard (Background)",
                            fontSize = 12.sp,
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (listenerEnabled) "ACTIVE" else "SETUP",
                            color = if (listenerEnabled) RiskSafe else RiskWatchlist,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedButton(
                    onClick = {
                        context.startActivity(
                            Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                        )
                    },
                    shape = RoundedCornerShape(2.dp),
                    border = BorderStroke(
                        1.dp,
                        if (screenGuardEnabled) RiskSafe.copy(alpha = 0.45f) else RiskWatchlist.copy(alpha = 0.5f)
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = BgCanvas,
                        contentColor = TextPrimary
                    ),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (screenGuardEnabled) "On-Screen Chat Guard (Foreground)" else "Enable On-Screen Guard (Works w/o Notifs)",
                            fontSize = 12.sp,
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (screenGuardEnabled) "ACTIVE" else "SETUP",
                            color = if (screenGuardEnabled) RiskSafe else RiskWatchlist,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }

            HorizontalDivider(color = BorderSubtle, thickness = 1.dp)

            if (activeTab == 0) {
                GuardTabContent(
                    context = context,
                    contacts = contacts,
                    listenerEnabled = listenerEnabled
                )
            } else {
                TestLabTabContent(context = context)
            }
        }
    }

    activeAlert?.let { alert ->
        AlertDialog(
            onDismissRequest = { LureLensEngine.dismissAlert() },
            containerColor = BgSurface,
            titleContentColor = RiskHigh,
            textContentColor = TextPrimary,
            title = {
                Text(
                    text = "HIGH MANIPULATION ALERT (${alert.compositeScore}%)",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            },
            text = {
                Text(
                    text = "${alert.contact} triggered ${alert.activeDimensions}/4 behavioral risk axes (${alert.stage}). Do not move off-platform or share private media.",
                    fontSize = 12.sp,
                    color = TextSecondary
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    activeTab = 0
                    LureLensEngine.dismissAlert()
                }) {
                    Text("INSPECT EVIDENCE", color = RiskHigh, fontFamily = FontFamily.Monospace)
                }
            },
            dismissButton = {
                TextButton(onClick = { LureLensEngine.dismissAlert() }) {
                    Text("ACKNOWLEDGE", color = TextSecondary, fontFamily = FontFamily.Monospace)
                }
            }
        )
    }
}

@Composable
private fun GuardTabContent(
    context: Context,
    contacts: List<ContactForensicState>,
    listenerEnabled: Boolean
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "Monitored Conversations (${contacts.size})",
                color = TextPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                text = "0 KB CLOUD",
                color = RiskSafe,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace
            )
        }

        if (contacts.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BorderSubtle)
                        .background(BgSurface)
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = if (listenerEnabled) "Passive Guard is Running" else "Ready to Guard Incoming Chats",
                        color = TextPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        text = "LureLens analyzes incoming WhatsApp, Messenger, Viber, Telegram, Signal, and Instagram notifications completely on-device. You will only receive an alert if a contact crosses 3 of 4 manipulation signals.",
                        color = TextSecondary,
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BorderSubtle)
                        .background(BgSurface)
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "PRIVACY & SECURITY GUARANTEES",
                        color = TextMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = "• No INTERNET permission in AndroidManifest.xml\n• 50-message rolling local buffer per contact\n• Zero cloud telemetry or external API calls",
                        color = TextSecondary,
                        fontSize = 12.sp,
                        lineHeight = 18.sp
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(contacts, key = { it.contact }) { state ->
                    ContactForensicCard(
                        state = state,
                        onToggleTrust = { LureLensEngine.toggleTrusted(context, state.contact) },
                        onClear = { LureLensEngine.clearContact(context, state.contact) }
                    )
                }
            }
        }
    }
}

@Composable
private fun TestLabTabContent(context: Context) {
    var probeText by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, BorderSubtle)
                .background(BgSurface)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "SCENARIO VALIDATION",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = "Test the on-device behavioral engine with a balanced peer conversation vs. an escalating honeytrap playbook.",
                color = TextMuted,
                fontSize = 12.sp,
                lineHeight = 17.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = { simulateGreenFlag(context) },
                    shape = RoundedCornerShape(2.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = BgElevated,
                        contentColor = TextPrimary
                    ),
                    border = BorderStroke(1.dp, RiskSafe.copy(alpha = 0.5f)),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "Green Flag Peer",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1
                    )
                }

                Button(
                    onClick = { simulateHoneytrap(context) },
                    shape = RoundedCornerShape(2.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = BgElevated,
                        contentColor = TextPrimary
                    ),
                    border = BorderStroke(1.dp, RiskHigh.copy(alpha = 0.5f)),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "Honeytrap Alert",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1
                    )
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, BorderSubtle)
                .background(BgSurface)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "CUSTOM MESSAGE PROBE",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .border(1.dp, BorderSubtle)
                        .background(BgCanvas)
                        .padding(horizontal = 10.dp, vertical = 10.dp)
                ) {
                    if (probeText.isEmpty()) {
                        Text(
                            text = "Paste suspicious DM text...",
                            color = TextMuted,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    BasicTextField(
                        value = probeText,
                        onValueChange = { probeText = it },
                        singleLine = true,
                        textStyle = TextStyle(color = TextPrimary, fontSize = 12.sp),
                        cursorBrush = SolidColor(TextPrimary),
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                Button(
                    onClick = {
                        val trimmed = probeText.trim()
                        if (trimmed.isNotEmpty()) {
                            LureLensEngine.ingest(
                                context = context,
                                contact = "Manual Probe",
                                text = trimmed,
                                timestampMs = System.currentTimeMillis(),
                                sender = Sender.OTHER
                            )
                            probeText = ""
                        }
                    },
                    shape = RoundedCornerShape(2.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = BgElevated,
                        contentColor = TextPrimary
                    ),
                    border = BorderStroke(1.dp, BorderSubtle),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
                ) {
                    Text(
                        text = "ANALYZE",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        OutlinedButton(
            onClick = { LureLensEngine.clearAll(context) },
            shape = RoundedCornerShape(2.dp),
            border = BorderStroke(1.dp, BorderSubtle),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(
                text = "CLEAR ALL LOCAL DATA",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
        }
    }
}

@Composable
private fun ContactForensicCard(
    state: ContactForensicState,
    onToggleTrust: () -> Unit,
    onClear: () -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val riskColor = when {
        state.isTrusted -> RiskSafe
        state.riskLevel == RiskLevel.HIGH -> RiskHigh
        state.riskLevel == RiskLevel.MEDIUM -> RiskWatchlist
        else -> RiskSafe
    }
    val badgeLabel = when {
        state.isTrusted -> "TRUSTED"
        state.riskLevel == RiskLevel.HIGH -> "HIGH RISK"
        state.riskLevel == RiskLevel.MEDIUM -> "WATCHLIST"
        else -> "SAFE"
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, if (state.riskLevel == RiskLevel.HIGH && !state.isTrusted) RiskHigh.copy(alpha = 0.45f) else BorderSubtle)
            .background(BgSurface)
            .clickable { expanded = !expanded }
            .padding(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f)
            ) {
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .background(riskColor, CircleShape)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = state.contact,
                    color = TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(modifier = Modifier.width(8.dp))

            Box(
                modifier = Modifier
                    .border(1.dp, riskColor.copy(alpha = 0.5f))
                    .background(riskColor.copy(alpha = 0.12f))
                    .padding(horizontal = 8.dp, vertical = 3.dp)
            ) {
                Text(
                    text = badgeLabel,
                    color = riskColor,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Text(
            text = buildPlainSummary(state),
            color = TextSecondary,
            fontSize = 12.sp,
            lineHeight = 17.sp
        )

        Spacer(modifier = Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Asymmetry ${state.asymmetryRatio}x · ${state.messageCount} msgs",
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = if (expanded) "Hide details ▲" else "Inspect ▼",
                color = TextSecondary,
                fontSize = 11.sp
            )
        }

        if (expanded) {
            Spacer(modifier = Modifier.height(10.dp))
            HorizontalDivider(color = BorderSubtle, thickness = 1.dp)
            Spacer(modifier = Modifier.height(8.dp))

            val gates = listOf(
                "One-sided questioning (>= 2.2x)" to state.dimensionsMap.d1Asymmetry,
                "Off-platform migration lure" to state.dimensionsMap.d2PlatformHop,
                "Secrecy or guilt-trip pressure" to state.dimensionsMap.d3Coercion,
                "Sensitive probing or rapid bursts" to state.dimensionsMap.d4ExtractionOrBurst
            )
            gates.forEach { (label, tripped) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = label,
                        color = TextSecondary,
                        fontSize = 11.sp
                    )
                    Text(
                        text = if (tripped) "DETECTED" else "CLEAR",
                        color = if (tripped) RiskHigh else RiskSafe,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }

            if (state.recentMessages.isNotEmpty()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "RECENT BUFFERED MESSAGES",
                    color = TextMuted,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )
                Spacer(modifier = Modifier.height(4.dp))
                state.recentMessages.forEach { msg ->
                    Text(
                        text = "• ${msg.text}",
                        color = if (msg.sender == Sender.OTHER) TextPrimary else TextMuted,
                        fontSize = 11.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(vertical = 2.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onToggleTrust,
                    shape = RoundedCornerShape(2.dp),
                    border = BorderStroke(1.dp, RiskSafe.copy(alpha = 0.45f)),
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = if (state.isTrusted) "UNTRUST" else "TRUST CONTACT",
                        color = RiskSafe,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }

                OutlinedButton(
                    onClick = onClear,
                    shape = RoundedCornerShape(2.dp),
                    border = BorderStroke(1.dp, BorderSubtle),
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "CLEAR",
                        color = TextSecondary,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }
    }
}
