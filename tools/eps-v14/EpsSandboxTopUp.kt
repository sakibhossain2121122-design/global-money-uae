package com.globalmoney.uae.demo

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import java.math.BigDecimal
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

private fun minorUnits(amount: String): Int? = runCatching {
    amount.toBigDecimal().movePointRight(2).intValueExact()
}.getOrNull()?.takeIf { it in 1..10_000_000 }

private fun displayMinor(amount: Long): String = BigDecimal.valueOf(amount, 2).toPlainString()

private fun sandboxCheckoutUri(value: String): Uri? = Uri.parse(value).takeIf { uri ->
    uri.scheme == "https" && uri.host == "sandboxpg.eps.com.bd" &&
        (uri.port == -1 || uri.port == 443) && uri.userInfo == null
}

@Composable
internal fun EpsSandboxTopUp(api: AccountApi, bn: Boolean, onWalletChanged: () -> Unit) {
    val context = LocalContext.current
    val owner = context as? LifecycleOwner
    val scope = rememberCoroutineScope()
    var ratePaisa by remember(api) { mutableStateOf(0) }
    var amount by remember(api) { mutableStateOf("") }
    var order by remember(api) { mutableStateOf<JSONObject?>(null) }
    var requestKey by remember(api) { mutableStateOf(UUID.randomUUID().toString()) }
    var busy by remember(api) { mutableStateOf(false) }
    var returning by remember(api) { mutableStateOf(false) }
    var notice by remember(api) { mutableStateOf("") }

    fun label(en: String, local: String) = if (bn) local else en

    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject =
        withContext(Dispatchers.IO) { JSONObject(api.request(path, method, body)) }

    fun showCheckout(pending: JSONObject) {
        val url = sandboxCheckoutUri(pending.optString("checkoutUrl")) ?: return
        try {
            returning = true
            val intent = Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)
            if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        } catch (_: android.content.ActivityNotFoundException) {
            returning = false
            notice = label("Open a browser to continue checkout.", "চেকআউটের জন্য ব্রাউজার খুলুন।")
        }
    }

    fun runRequest(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                action()
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                notice = label("Sandbox request failed. Try Check payment or Refresh.", "Sandbox অনুরোধ ব্যর্থ। Check payment বা Refresh চাপুন।")
            } finally {
                busy = false
            }
        }
    }

    fun verify() {
        val current = order ?: return
        if (current.optString("status") != "pending") return
        runRequest {
            val updated = request("eps-sandbox/top-ups/${current.getString("id")}/verify", "POST", JSONObject())
            order = when (updated.optString("status")) {
                "credited" -> {
                    notice = label("Preview balance updated.", "প্রিভিউ ব্যালেন্স যোগ হয়েছে।")
                    onWalletChanged()
                    requestKey = UUID.randomUUID().toString()
                    null
                }
                "failed" -> {
                    notice = label("EPS sandbox payment ended. Start a new checkout.", "EPS sandbox পেমেন্ট শেষ হয়েছে। নতুন চেকআউট শুরু করুন।")
                    requestKey = UUID.randomUUID().toString()
                    null
                }
                else -> {
                    notice = label("Payment still pending.", "পেমেন্ট এখনও অপেক্ষায় আছে।")
                    updated
                }
            }
        }
    }

    LaunchedEffect(api) {
        try {
            val config = request("eps-config")
            if (config.optBoolean("sandboxCheckoutAvailable")) {
                ratePaisa = config.optInt("sandboxRatePaisaPerAed")
                order = request("eps-sandbox/top-ups").optJSONObject("order")
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            if (ratePaisa > 0) notice = label("Tap Refresh to check the sandbox status.", "Sandbox-এর অবস্থা জানতে Refresh চাপুন।")
        }
    }

    DisposableEffect(owner, api) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && returning) {
                returning = false
                verify()
            }
        }
        owner?.lifecycle?.addObserver(observer)
        onDispose { owner?.lifecycle?.removeObserver(observer) }
    }

    if (ratePaisa <= 0) return
    val amountAedMinor = minorUnits(amount)
    val amountBdtMinor = amountAedMinor?.let { ((it.toLong() * ratePaisa + 50L) / 100L).takeIf { n -> n in 1..Int.MAX_VALUE.toLong() } }
    val pending = order
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        Text(label("EPS Sandbox Add Money", "EPS Sandbox অ্যাড মানি"))
        if (pending == null) {
            OutlinedTextField(value = amount, onValueChange = {
                amount = it.take(10)
                requestKey = UUID.randomUUID().toString()
            }, label = { Text("AED") }, enabled = !busy, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
            if (amountBdtMinor != null) Text(label("Sandbox charge", "Sandbox চার্জ") + " BDT ${displayMinor(amountBdtMinor)}")
            Button(enabled = !busy && amountAedMinor != null && amountBdtMinor != null, onClick = {
                runRequest {
                    val started = request("eps-sandbox/top-ups", "POST", JSONObject()
                        .put("requestKey", requestKey).put("amountAedMinor", amountAedMinor)
                        .put("expectedAmountBdtMinor", amountBdtMinor))
                    if (started.optString("status") == "checkout_unavailable") {
                        notice = label("Checkout could not open. Try again.", "চেকআউট খোলেনি। আবার চেষ্টা করুন।")
                        requestKey = UUID.randomUUID().toString()
                    } else {
                        order = started
                        showCheckout(started)
                    }
                }
            }) { Text(label("Open EPS checkout", "EPS চেকআউট খুলুন")) }
        } else if (pending.optString("status") == "pending") {
            OutlinedButton(enabled = !busy, onClick = { showCheckout(pending) }) { Text(label("Resume checkout", "চেকআউটে ফিরুন")) }
            OutlinedButton(enabled = !busy, onClick = { verify() }) { Text(label("Check payment", "পেমেন্ট যাচাই করুন")) }
        }
        OutlinedButton(enabled = !busy, onClick = {
            runRequest {
                order = request("eps-sandbox/top-ups").optJSONObject("order")
                notice = ""
            }
        }) { Text(label("Refresh", "রিফ্রেশ")) }
        if (notice.isNotBlank()) Text(notice)
    }
}
