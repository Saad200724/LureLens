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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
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

    Scaffold(
        containerColor = BgCanvas
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(BgCanvas)
                .padding(innerPadding)
        ) {
            // Top Air-Gapped Status Bar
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
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace
                )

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

            // 1-Tap Demo Playback Controls
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BgSurface)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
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
                    text = "ROLLING BUFFER: 50 MSGS",
                    color = TextMuted,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )
            }

            // Monitored Contacts List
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
                            text = "Listening for WhatsApp, Telegram & Instagram notifications, or tap a demo trigger above.",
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
                        ContactForensicCard(state = state)
                    }
                }
            }
        }
    }
}

@Composable
private fun ContactForensicCard(state: ContactForensicState) {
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
                    text = state.riskLevel.name,
                    color = riskColor,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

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
                text = "DIMENSIONS: ${state.activeDimensions}/4",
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
        }
    }
}
