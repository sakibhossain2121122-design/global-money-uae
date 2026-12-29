package com.globalmoney.uae.demo

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import org.json.JSONObject

internal fun validInvitation(link: String) =
    Regex("https://chat[.]whatsapp[.]com/[A-Za-z0-9_-]{22}").matches(link)

@Composable
internal fun Premier(api: AccountApi, busy: Boolean, call: (() -> String, (String) -> Unit) -> Unit, bn: Boolean) {
    val context = LocalContext.current
    var thread by remember { mutableStateOf<JSONObject?>(null) }
    var officer by remember { mutableStateOf("Administrator") }
    var draft by remember { mutableStateOf("") }
    var inbox by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    val blocked by rememberUpdatedState(busy)
    val currentCall by rememberUpdatedState(call)
    fun label(en: String, bengali: String) = if (bn) bengali else en
    fun update(body: JSONObject, done: () -> Unit = {}) {
        currentCall({ api.request("premier","POST",body) }) { thread = JSONObject(it); done() }
    }
    LaunchedEffect(api) {
        while (true) {
            if (!blocked) currentCall({ api.request("premier") }) { thread = JSONObject(it) }
            delay(5000)
        }
    }
    val scope = rememberCoroutineScope()
    fun register() {
        val session = api.token ?: return
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (!scope.isActive || session != api.token) return@addOnCompleteListener
            if (!task.isSuccessful) notice = "Push unavailable"
            else currentCall({ api.request("premier","POST",JSONObject().put("action","device").put("token",task.result)) }) {
                notice = label("Notifications enabled", "বিজ্ঞপ্তি চালু হয়েছে")
            }
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it) register() else notice = label("Permission denied", "অনুমতি দেওয়া হয়নি")
    }
    Text("Premier 2.6.5 Preview", style = MaterialTheme.typography.titleLarge)
    Text(label("Your support team", "আপনার সহায়তা দল"))
    thread?.let { data ->
        val team = data.getJSONArray("officers")
        for (i in 0 until team.length()) {
            val role = team.getString(i)
            TextButton(onClick = { officer = role; inbox = false }) {
                Text(if (!inbox && officer == role) "✓ $role" else role)
            }
        }
        val link = data.optString("link")
        if (validInvitation(link)) OutlinedButton(onClick = {
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link))) }
                .onFailure { notice = "WhatsApp unavailable" }
        }) { Text(label("Join private WhatsApp group", "ব্যক্তিগত WhatsApp গ্রুপে যোগ দিন")) }
        if (FirebaseApp.getApps(context).isNotEmpty()) TextButton(onClick = {
            if (Build.VERSION.SDK_INT >= 33) permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
            else register()
        }, enabled = !busy) { Text(label("Enable push notifications", "পুশ বিজ্ঞপ্তি চালু করুন")) }
        if (notice.isNotEmpty()) Text(notice)
        val events = data.getJSONArray("events")
        val items = (0 until events.length()).map { events.getJSONObject(it) }
        val incoming = items.filterNot { it.getBoolean("outgoing") }
        OutlinedButton(onClick = { inbox = !inbox }) {
            Text(if (inbox) label("Live chat","লাইভ চ্যাট") else label("Inbox","ইনবক্স") + " · " + incoming.count { it.isNull("read_at") })
        }
        if (!inbox) {
            Text(label("Live chat with ", "লাইভ চ্যাট • ") + officer)
            Text(label("Never share passwords or banking details.", "পাসওয়ার্ড বা ব্যাংকের তথ্য দেবেন না।"))
            OutlinedTextField(draft, { draft = it.take(2000) }, label = { Text(label("Message","বার্তা")) })
            Button(enabled = !busy && draft.isNotBlank(), onClick = {
                update(JSONObject().put("action","chat").put("officer",officer).put("message",draft)) { draft = "" }
            }) { Text(label("Send","পাঠান")) }
        }
        val visible = if (inbox) incoming else items.filter { it.getString("officer") == officer }
        if (visible.isEmpty()) Text(label("No messages yet","কোনো বার্তা নেই"))
        for (item in visible) {
            Text(if (item.getBoolean("outgoing")) label("You","আপনি") else item.getString("officer"), style = MaterialTheme.typography.labelLarge)
            Text(item.getString("message"))
            if (inbox && item.isNull("read_at")) TextButton(enabled = !busy, onClick = {
                update(JSONObject().put("action","read").put("id",item.getString("id")))
            }) { Text(label("Mark read","পঠিত চিহ্নিত করুন")) }
        }
        HorizontalDivider()
    }
}
