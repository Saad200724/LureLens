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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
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

private fun simulateGreenFlag(context: Context) {
    val contact = "Alex (Peer Demo)"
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
    var listenerEnabled by remember { mutableStateOf(isNotificationListenerEnabled(context)) }
    var activeTab by remember { mutableIntStateOf(0) } // 0 = GUARD, 1 = AUDIT & HARNESS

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
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val highCount = contacts.count { it.riskLevel == RiskLevel.HIGH }
    val medCount = contacts.count { it.riskLevel == RiskLevel.MEDIUM }
    val lowCount = contacts.count { it.riskLevel == RiskLevel.LOW }

    val postureText = when {
        highCount > 0 -> "CRITICAL ($highCount HIGH)"
        medCount > 0 -> "WATCHLIST ($medCount MED)"
        else -> "NOMINAL"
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
                listOf("PASSIVE GUARD", "AUDIT & HARNESS").forEachIndexed { idx, label ->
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
            // Top Air-Gapped Status Header
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BgSurface)
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "LureLens // ANDROID GUARD",
                        color = TextPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace
                    )
                    Box(
                        modifier = Modifier
                            .border(1.dp, RiskSafe.copy(alpha = 0.4f))
                            .background(RiskSafe.copy(alpha = 0.1f))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = "0 KB CLOUD",
                            color = RiskSafe,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "INTERNET PERMISSION: NONE (AIR-GAPPED)",
                    color = TextSecondary,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )

                Spacer(modifier = Modifier.height(8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    listOf("WHATSAPP", "TELEGRAM", "INSTAGRAM").forEach { pkg ->
                        Box(
                            modifier = Modifier
                                .border(1.dp, BorderSubtle)
                                .background(BgCanvas)
                                .padding(horizontal = 7.dp, vertical = 3.dp)
                        ) {
                            Text(
                                text = pkg,
                                color = if (listenerEnabled) RiskSafe else TextMuted,
                                fontSize = 9.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                    Spacer(modifier = Modifier.weight(1f))
                    Text(
                        text = postureText,
                        color = postureColor,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.align(Alignment.CenterVertically)
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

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
                        if (listenerEnabled) RiskSafe.copy(alpha = 0.5f) else BorderSubtle
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = BgCanvas,
                        contentColor = TextPrimary
                    ),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "NOTIFICATION LISTENER ACCESS",
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = if (listenerEnabled) "[ENABLED]" else "[ENABLE]",
                            color = if (listenerEnabled) RiskSafe else RiskWatchlist,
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
                    highCount = highCount,
                    medCount = medCount,
                    lowCount = lowCount
                )
            } else {
                AuditHarnessTabContent(
                    context = context,
                    contacts = contacts
                )
            }
        }
    }
}

@Composable
private fun GuardTabContent(
    context: Context,
    contacts: List<ContactForensicState>,
    highCount: Int,
    medCount: Int,
    lowCount: Int
) {
    var probeContact by remember { mutableStateOf("Manual Probe") }
    var probeText by remember { mutableStateOf("") }

    Column(modifier = Modifier.fillMaxSize()) {
        // Live Local Probe Bar
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(BgSurface)
                .padding(horizontal = 16.dp, vertical = 10.dp)
        ) {
            Text(
                text = "LOCAL MESSAGE PROBE (TEST ANY SUSPICIOUS DM)",
                color = TextMuted,
                fontSize = 9.sp,
                fontFamily = FontFamily.Monospace
            )
            Spacer(modifier = Modifier.height(6.dp))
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
                        .padding(horizontal = 10.dp, vertical = 9.dp)
                ) {
                    if (probeText.isEmpty()) {
                        Text(
                            text = "Paste DM e.g. Move to Telegram, live alone?",
                            color = TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    BasicTextField(
                        value = probeText,
                        onValueChange = { probeText = it },
                        singleLine = true,
                        textStyle = TextStyle(
                            color = TextPrimary,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        ),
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
                                contact = probeContact,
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
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 9.dp)
                ) {
                    Text(
                        text = "INGEST",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        HorizontalDivider(color = BorderSubtle, thickness = 1.dp)

        // Section Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "MONITORED CONTACTS (${contacts.size})",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = "H:$highCount M:$medCount L:$lowCount · TAP TO INSPECT",
                color = TextMuted,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace
            )
        }

        if (contacts.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp)
                    .border(1.dp, BorderSubtle)
                    .background(BgSurface),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(24.dp)
                ) {
                    Text(
                        text = "PASSIVE GUARD STANDBY",
                        color = TextSecondary,
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Listening for WhatsApp, Telegram & Instagram notifications. Use AUDIT & HARNESS tab for 1-tap scenario verification.",
                        color = TextMuted,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(contacts, key = { it.contact }) { state ->
                    ContactForensicCard(
                        state = state,
                        onClear = { LureLensEngine.clearContact(context, state.contact) }
                    )
                }
            }
        }
    }
}

@Composable
private fun AuditHarnessTabContent(
    context: Context,
    contacts: List<ContactForensicState>
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(BgSurface)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = "VALIDATION TEST HARNESS (LOCAL ENGINE)",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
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
                        text = "Simulate Green Flag",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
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
                        text = "Simulate Honeytrap",
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        HorizontalDivider(color = BorderSubtle, thickness = 1.dp)

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "FORENSIC TELEMETRY SUMMARY",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = "BUFFER: 50 MSGS/CONTACT",
                color = TextMuted,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace
            )
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(contacts, key = { "audit-${it.contact}" }) { state ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, BorderSubtle)
                        .background(BgSurface)
                        .padding(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = state.contact,
                            color = TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "SCORE ${state.compositeScore}/100",
                            color = TextSecondary,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "ASYM=${state.asymmetryRatio} · BURST=${state.burstScore} · HOP=${state.hopScore} · COERC=${state.coercionScore}",
                        color = TextMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                    state.lastTrigger?.let {
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = "LAST TRIGGER: $it",
                            color = TextSecondary,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ContactForensicCard(
    state: ContactForensicState,
    onClear: () -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val riskColor = when (state.riskLevel) {
        RiskLevel.HIGH -> RiskHigh
        RiskLevel.MEDIUM -> RiskWatchlist
        RiskLevel.LOW -> RiskSafe
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, BorderSubtle)
            .background(BgSurface)
            .clickable { expanded = !expanded }
            .padding(12.dp)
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
                        .size(7.dp)
                        .background(riskColor, CircleShape)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = state.contact,
                    color = TextPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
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
                    text = "${state.riskLevel.name} ${state.activeDimensions}/4",
                    color = riskColor,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // 4-Axis Gate Mini-Bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            val pills = listOf(
                "D1:ASYM" to state.dimensionsMap.d1Asymmetry,
                "D2:HOP" to state.dimensionsMap.d2PlatformHop,
                "D3:COER" to state.dimensionsMap.d3Coercion,
                "D4:EXT" to state.dimensionsMap.d4ExtractionOrBurst
            )
            pills.forEach { (tag, tripped) ->
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .border(1.dp, if (tripped) RiskHigh.copy(alpha = 0.5f) else BorderSubtle)
                        .background(if (tripped) RiskHigh.copy(alpha = 0.12f) else BgCanvas)
                        .padding(vertical = 3.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = tag,
                        color = if (tripped) RiskHigh else TextMuted,
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(6.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "ASYMMETRY: ${state.asymmetryRatio}",
                color = TextSecondary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = "SCORE: ${state.compositeScore}/100",
                color = TextPrimary,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace
            )
        }

        Spacer(modifier = Modifier.height(4.dp))

        Text(
            text = "${state.stage} · ${state.messageCount} msgs" +
                (state.lastTrigger?.let { " · $it" } ?: ""),
            color = TextMuted,
            fontSize = 10.sp,
            fontFamily = FontFamily.Monospace,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )

        if (expanded) {
            Spacer(modifier = Modifier.height(10.dp))
            HorizontalDivider(color = BorderSubtle, thickness = 1.dp)
            Spacer(modifier = Modifier.height(8.dp))

            val gates = listOf(
                "D1 Asymmetry >= 2.2" to state.dimensionsMap.d1Asymmetry,
                "D2 Platform Hop >= 1" to state.dimensionsMap.d2PlatformHop,
                "D3 Secrecy/Coercion" to state.dimensionsMap.d3Coercion,
                "D4 Extraction/Burst" to state.dimensionsMap.d4ExtractionOrBurst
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
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = if (tripped) "[TRIPPED]" else "[PASS]",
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
                        text = "[${msg.sender.name}] ${msg.text}",
                        color = if (msg.sender == Sender.OTHER) TextPrimary else TextSecondary,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(vertical = 2.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            OutlinedButton(
                onClick = onClear,
                shape = RoundedCornerShape(2.dp),
                border = BorderStroke(1.dp, BorderSubtle),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = "CLEAR CONTACT BUFFER",
                    color = TextSecondary,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )
            }
        }
    }
}
