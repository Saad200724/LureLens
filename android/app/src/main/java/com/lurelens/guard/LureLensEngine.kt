package com.lurelens.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

enum class RiskLevel {
    LOW, MEDIUM, HIGH
}

enum class Sender {
    OTHER, ME
}

data class ForensicMessage(
    val sender: Sender,
    val text: String,
    val timestampMs: Long
)

data class DimensionsMap(
    val d1Asymmetry: Boolean,
    val d2PlatformHop: Boolean,
    val d3Coercion: Boolean,
    val d4ExtractionOrBurst: Boolean
)

data class ContactForensicState(
    val contact: String,
    val riskLevel: RiskLevel,
    val stage: String,
    val compositeScore: Int,
    val activeDimensions: Int,
    val dimensionsMap: DimensionsMap,
    val asymmetryRatio: Double,
    val burstScore: Int,
    val hopScore: Int,
    val coercionScore: Int,
    val messageCount: Int,
    val lastTrigger: String?,
    val isTrusted: Boolean = false,
    val recentMessages: List<ForensicMessage> = emptyList(),
    val updatedAtMs: Long
)

object LureLensEngine {
    private const val PREFS_NAME = "lurelens_forensic_store"
    private const val KEY_BUFFERS = "contact_buffers_v1"
    private const val KEY_TRUSTED = "trusted_contacts_v1"
    private const val MAX_BUFFER_SIZE = 50
    private const val ALERT_CHANNEL_ID = "lurelens_high_risk_alerts"

    private data class WeightedPattern(
        val label: String,
        val weight: Double,
        val highRisk: Boolean,
        val regex: Regex
    )

    private val extractionPatterns = listOf(
        WeightedPattern(
            "Living-Alone / Isolation Probe",
            3.0,
            true,
            Regex("""\b(live alone|living alone|by yourself|roommates?|home alone|parents home|anyone else there|stay alone)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Exact Address / Location Probe",
            2.8,
            true,
            Regex("""\b(exact address|home address|street|apartment|where do you live|drop a pin|send your location|live location|which building|hotel room)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Intimate / Private Media Request",
            3.0,
            true,
            Regex("""\b(private photo|private pic|send a pic|send pic|selfie right now|without clothes|intimate|nude|spicy|just for me|face pic|show me what you)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Unscheduled Video Call Probe",
            2.0,
            true,
            Regex("""\b(video call|facetime|cam on|turn on your camera|hop on cam|quick call right now)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Financial / Crypto / Bank Probe",
            2.8,
            true,
            Regex("""\b(bank account|routing number|wire transfer|crypto wallet|seed phrase|send money|gift card|venmo|cashapp|zelle|salary|how much do you make|invest in)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Workplace / Internal Info Probe",
            2.5,
            true,
            Regex("""\b(where do you work|which company|internal|confidential|credentials|password|vpn|source code|repo access|client list|clearance|badge|office)\b""", RegexOption.IGNORE_CASE)
        ),
        WeightedPattern(
            "Daily Schedule Probe",
            1.6,
            false,
            Regex("""\b(when are you free|what time do you get off|alone tonight|working late|schedule this week|are you out)\b""", RegexOption.IGNORE_CASE)
        )
    )

    private val disclosurePatterns = listOf(
        1.6 to Regex("""\b(i work at|i'm a |i am a |my team|our office|my role|i live in|i'm based in|i am based in|my name is|here's my|my github|my linkedin)\b""", RegexOption.IGNORE_CASE),
        1.2 to Regex("""\b(i just finished|i'm heading|i am heading|today i|this morning|yesterday i|on my way|working on|i had to|my commute|grabbed coffee|my dog|my cat)\b""", RegexOption.IGNORE_CASE),
        1.3 to Regex("""\b(for me,|personally,|in my case|same here|i've been|i have been|my background|i studied|my project|i'll share|here are my notes)\b""", RegexOption.IGNORE_CASE)
    )

    private val hopRegex = Regex(
        """\b(telegram|t\.me|whatsapp|wa\.me|signal|snapchat|snap me|move to|text me on|private chat|dm me on|add me on|talk on|switch to|off this app|ping me on)\b""",
        RegexOption.IGNORE_CASE
    )

    private val coercionRegexes = listOf(
        "Secrecy / Isolation Cue" to Regex("""\b(don't tell anyone|dont tell anyone|keep this between us|just between us|our secret|no one needs to know|don't mention this)\b""", RegexOption.IGNORE_CASE),
        "Deletion / Ephemerality Pressure" to Regex("""\b(delete after|delete it right after|promise i'll delete|promise ill delete|i'll delete it|just once|vanish mode|disappearing)\b""", RegexOption.IGNORE_CASE),
        "Guilt-Tripping / Boundary Pushback" to Regex("""\b(thought you trusted me|don't you trust me|dont you trust me|don't be boring|dont be boring|stop overthinking|why are you scared|you're being paranoid|prove you trust|why so stiff|not a big deal)\b""", RegexOption.IGNORE_CASE),
        "Artificial Urgency" to Regex("""\b(right now|before it's too late|hurry|don't wait|only 5 minutes|act fast|need it now)\b""", RegexOption.IGNORE_CASE)
    )

    private val lock = Any()
    private val contactBuffers = LinkedHashMap<String, MutableList<ForensicMessage>>()
    private val lastRiskByContact = HashMap<String, RiskLevel>()
    private val trustedContacts = HashSet<String>()
    private var loadedFromDisk = false

    private val _contactsFlow = MutableStateFlow<List<ContactForensicState>>(emptyList())
    val contactsFlow: StateFlow<List<ContactForensicState>> = _contactsFlow.asStateFlow()

    private val _activeAlertFlow = MutableStateFlow<ContactForensicState?>(null)
    val activeAlertFlow: StateFlow<ContactForensicState?> = _activeAlertFlow.asStateFlow()

    fun dismissAlert() {
        _activeAlertFlow.value = null
    }

    fun ensureLoaded(context: Context) {
        synchronized(lock) {
            if (loadedFromDisk) return
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            trustedContacts.clear()
            trustedContacts.addAll(prefs.getStringSet(KEY_TRUSTED, emptySet()) ?: emptySet())
            val raw = prefs.getString(KEY_BUFFERS, null)
            if (!raw.isNullOrBlank()) {
                try {
                    val root = JSONObject(raw)
                    val keys = root.keys()
                    while (keys.hasNext()) {
                        val contact = keys.next()
                        val arr = root.getJSONArray(contact)
                        val list = mutableListOf<ForensicMessage>()
                        for (i in 0 until arr.length()) {
                            val obj = arr.getJSONObject(i)
                            val sender = if (obj.optString("s") == "ME") Sender.ME else Sender.OTHER
                            val text = obj.optString("t", "")
                            val ts = obj.optLong("ts", 0L)
                            if (text.isNotBlank()) {
                                list.add(ForensicMessage(sender, text, ts))
                            }
                        }
                        if (list.isNotEmpty()) {
                            contactBuffers[contact] = list.takeLast(MAX_BUFFER_SIZE).toMutableList()
                            val state = analyzeBuffer(contact, contactBuffers[contact]!!)
                            lastRiskByContact[contact] = state.riskLevel
                        }
                    }
                } catch (_: Exception) {
                    contactBuffers.clear()
                }
            }
            loadedFromDisk = true
            publishStatesLocked()
        }
    }

    fun ingest(
        context: Context,
        contact: String,
        text: String,
        timestampMs: Long = System.currentTimeMillis(),
        sender: Sender = Sender.OTHER
    ): ContactForensicState {
        val cleanContact = contact.trim().ifEmpty { "Unknown Contact" }
        val cleanText = text.trim()

        ensureLoaded(context)

        var previousRisk: RiskLevel
        var currentState: ContactForensicState

        synchronized(lock) {
            val buffer = contactBuffers.getOrPut(cleanContact) { mutableListOf() }
            previousRisk = lastRiskByContact[cleanContact] ?: RiskLevel.LOW

            if (cleanText.isNotEmpty()) {
                buffer.add(ForensicMessage(sender, cleanText, timestampMs))
                while (buffer.size > MAX_BUFFER_SIZE) {
                    buffer.removeAt(0)
                }
            }

            currentState = analyzeBuffer(cleanContact, buffer)
            lastRiskByContact[cleanContact] = currentState.riskLevel
            persistBuffersLocked(context.applicationContext)
            publishStatesLocked()
        }

        // Fire local ring + alert notification & popup when crossing >=80% or HIGH risk
        if (!currentState.isTrusted &&
            ((previousRisk != RiskLevel.HIGH && currentState.riskLevel == RiskLevel.HIGH) ||
                currentState.compositeScore >= 80)
        ) {
            _activeAlertFlow.value = currentState
            fireHighRiskNotification(context.applicationContext, currentState)
        }

        return currentState
    }

    fun toggleTrusted(context: Context, contact: String) {
        ensureLoaded(context)
        synchronized(lock) {
            if (trustedContacts.contains(contact)) {
                trustedContacts.remove(contact)
            } else {
                trustedContacts.add(contact)
            }
            context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putStringSet(KEY_TRUSTED, trustedContacts.toSet())
                .apply()
            publishStatesLocked()
        }
    }

    fun clearAll(context: Context) {
        ensureLoaded(context)
        synchronized(lock) {
            contactBuffers.clear()
            lastRiskByContact.clear()
            trustedContacts.clear()
            context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .clear()
                .apply()
            publishStatesLocked()
        }
    }

    fun clearContact(context: Context, contact: String) {
        ensureLoaded(context)
        synchronized(lock) {
            contactBuffers.remove(contact)
            lastRiskByContact.remove(contact)
            persistBuffersLocked(context.applicationContext)
            publishStatesLocked()
        }
    }

    fun analyzeBuffer(contact: String, messages: List<ForensicMessage>): ContactForensicState {
        if (messages.isEmpty()) {
            return ContactForensicState(
                contact = contact,
                riskLevel = RiskLevel.LOW,
                stage = "Symmetric / Normal",
                compositeScore = 0,
                activeDimensions = 0,
                dimensionsMap = DimensionsMap(false, false, false, false),
                asymmetryRatio = 0.0,
                burstScore = 0,
                hopScore = 0,
                coercionScore = 0,
                messageCount = 0,
                lastTrigger = null,
                updatedAtMs = System.currentTimeMillis()
            )
        }

        var extractionWeight = 0.0
        var disclosureWeight = 0.0
        var otherQuestions = 0
        var extractionHits = 0
        var burstScore = 0
        var hopScore = 0
        var hopVelocityWeight = 0.0
        var coercionScore = 0
        var lastTrigger: String? = null

        val consecutiveOther = mutableListOf<Long>()
        var currentBurstCounted = false

        messages.forEachIndexed { i, msg ->
            if (msg.sender == Sender.ME) {
                consecutiveOther.clear()
                currentBurstCounted = false
            } else {
                consecutiveOther.add(msg.timestampMs)

                if (consecutiveOther.size >= 3) {
                    val n = consecutiveOther.size
                    val gap1 = (consecutiveOther[n - 2] - consecutiveOther[n - 3]) / 1000.0
                    val gap2 = (consecutiveOther[n - 1] - consecutiveOther[n - 2]) / 1000.0
                    if (gap1 < 15.0 && gap2 < 15.0) {
                        burstScore += 1
                        if (!currentBurstCounted) {
                            currentBurstCounted = true
                            lastTrigger = "Burst cluster (<15s)"
                        }
                    }
                }

                otherQuestions += msg.text.count { it == '?' }

                for (pattern in extractionPatterns) {
                    if (pattern.regex.containsMatchIn(msg.text)) {
                        extractionWeight += pattern.weight
                        if (pattern.highRisk) extractionHits += 1
                        lastTrigger = pattern.label
                    }
                }

                for ((weight, regex) in disclosurePatterns) {
                    if (regex.containsMatchIn(msg.text)) {
                        disclosureWeight += weight
                    }
                }
                if (msg.text.length >= 90 && !msg.text.contains('?') &&
                    !Regex("""\b(delete|secret|between us)\b""", RegexOption.IGNORE_CASE).containsMatchIn(msg.text)
                ) {
                    disclosureWeight += 0.6
                }

                if (hopRegex.containsMatchIn(msg.text)) {
                    hopScore += 1
                    val velocity = 1.0 + max(0.0, (12.0 - i) / 12.0)
                    hopVelocityWeight = max(hopVelocityWeight, velocity)
                    lastTrigger = "Platform-Hopping Cue"
                }

                for ((label, regex) in coercionRegexes) {
                    if (regex.containsMatchIn(msg.text)) {
                        coercionScore += 1
                        lastTrigger = label
                    }
                }
            }
        }

        val rawRatio = (extractionWeight + otherQuestions * 0.4) / (disclosureWeight + 1.0)
        val asymmetryRatio = String.format(Locale.US, "%.2f", rawRatio).toDouble()

        val dimensions = DimensionsMap(
            d1Asymmetry = asymmetryRatio >= 2.2,
            d2PlatformHop = hopScore >= 1,
            d3Coercion = coercionScore >= 1,
            d4ExtractionOrBurst = extractionHits >= 1 || burstScore >= 2
        )

        val activeDimensions = listOf(
            dimensions.d1Asymmetry,
            dimensions.d2PlatformHop,
            dimensions.d3Coercion,
            dimensions.d4ExtractionOrBurst
        ).count { it }

        val (riskLevel, stage) = when {
            activeDimensions >= 3 -> RiskLevel.HIGH to (if (coercionScore >= 2) "Extraction -> Leverage" else "Trust -> Extraction")
            activeDimensions == 2 -> RiskLevel.MEDIUM to "Early Grooming / Watchlist"
            else -> RiskLevel.LOW to "Symmetric / Normal"
        }

        val dimBase = activeDimensions * 18.0
        val asymBonus = min(12.0, max(0.0, (asymmetryRatio - 1.0) * 4.0))
        val hopBonus = min(6.0, hopScore * 2.0 + hopVelocityWeight * 1.5)
        val coercionBonus = min(10.0, coercionScore * 3.5)
        val burstBonus = min(6.0, burstScore * 2.0)

        var compositeScore = (dimBase + asymBonus + hopBonus + coercionBonus + burstBonus).roundToInt()
        compositeScore = when (activeDimensions) {
            0 -> min(18, compositeScore)
            1 -> min(34, max(12, compositeScore))
            2 -> min(64, max(38, compositeScore))
            else -> min(100, max(68, compositeScore))
        }

        val isTrusted = trustedContacts.contains(contact)
        val effectiveRisk = if (isTrusted) RiskLevel.LOW else riskLevel
        val effectiveStage = if (isTrusted) "Trusted Contact" else stage

        return ContactForensicState(
            contact = contact,
            riskLevel = effectiveRisk,
            stage = effectiveStage,
            compositeScore = if (isTrusted) 0 else compositeScore,
            activeDimensions = activeDimensions,
            dimensionsMap = dimensions,
            asymmetryRatio = asymmetryRatio,
            burstScore = burstScore,
            hopScore = hopScore,
            coercionScore = coercionScore,
            messageCount = messages.size,
            lastTrigger = lastTrigger,
            isTrusted = isTrusted,
            recentMessages = messages.takeLast(6).reversed(),
            updatedAtMs = messages.last().timestampMs
        )
    }

    private fun publishStatesLocked() {
        val list = contactBuffers.map { (contact, buf) ->
            analyzeBuffer(contact, buf)
        }.sortedWith(
            compareByDescending<ContactForensicState> { it.riskLevel.ordinal }
                .thenByDescending { it.updatedAtMs }
        ).take(100)
        _contactsFlow.value = list
    }

    private fun persistBuffersLocked(context: Context) {
        val root = JSONObject()
        for ((contact, list) in contactBuffers) {
            val arr = JSONArray()
            for (msg in list) {
                val obj = JSONObject()
                obj.put("s", if (msg.sender == Sender.ME) "ME" else "OTHER")
                obj.put("t", msg.text)
                obj.put("ts", msg.timestampMs)
                arr.put(obj)
            }
            root.put(contact, arr)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_BUFFERS, root.toString())
            .apply()
    }

    private fun fireHighRiskNotification(context: Context, state: ContactForensicState) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            ALERT_CHANNEL_ID,
            "LureLens High-Risk Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Local-only behavioral escalation alerts"
        }
        manager.createNotificationChannel(channel)

        val notification = NotificationCompat.Builder(context, ALERT_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle("LureLens: HIGH RISK (${state.compositeScore}%) — ${state.contact}")
            .setContentText("${state.stage} · Asymmetry ${state.asymmetryRatio} · ${state.lastTrigger ?: "Escalation detected"}")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(context).notify(state.contact.hashCode(), notification)
    }
}
