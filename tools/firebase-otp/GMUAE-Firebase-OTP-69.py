"""Add Firebase UAE phone verification to the verified APK 68 project."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

REPLACEMENTS = {'app/build.gradle.kts': ('01ef20f6872dc1509d10db956b985dc8f2b5eb748c6c27ef9f4d296a579d1ea4',
                          '186ad303f8aa813113a5629d2dc3f597646c8511906ded5bfcde464fd4ad2678',
                          [('        applicationId = "com.globalmoney.uae.premium"\n'
                            '        minSdk = 26\n'
                            '        targetSdk = 35\n'
                            '        versionCode = 68\n'
                            '        versionName = "2.6.5"\n'
                            '        val apiUrl = '
                            'providers.gradleProperty("API_BASE_URL").orElse("https://global-money-uae-staging-api.onrender.com").get()\n'
                            '        require(\n',
                            '        applicationId = "com.globalmoney.uae.premium"\n'
                            '        minSdk = 26\n'
                            '        targetSdk = 35\n'
                            '        versionCode = 69\n'
                            '        versionName = "2.6.5"\n'
                            '        val apiUrl = '
                            'providers.gradleProperty("API_BASE_URL").orElse("https://global-money-uae-staging-api.onrender.com").get()\n'
                            '        require(\n'),
                           ('    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }\n'
                            '}\n'
                            'dependencies {\n'
                            '    debugImplementation(platform("com.google.firebase:firebase-bom:33.7.0"))\n'
                            '    debugImplementation("com.google.firebase:firebase-messaging")\n'
                            '    implementation("com.google.zxing:core:3.5.3")\n'
                            '    implementation(platform("androidx.compose:compose-bom:2024.12.01"))\n',
                            '    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }\n'
                            '}\n'
                            'dependencies {\n'
                            '    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))\n'
                            '    implementation("com.google.firebase:firebase-auth")\n'
                            '    debugImplementation("com.google.firebase:firebase-messaging")\n'
                            '    implementation("com.google.zxing:core:3.5.3")\n'
                            '    implementation(platform("androidx.compose:compose-bom:2024.12.01"))\n')]),
 'app/src/main/java/com/globalmoney/uae/demo/MainActivity.kt': ('de8469276e7308572294d4e25ca6a6fa1bbbe99f110ec31b067d54701bd74d14',
                                                                '613a08d6f01bdb581a702cb88e21f637c1caec7e0e1d01e4c54ef71ce840e8fe',
                                                                [('    var registrationStep by remember { '
                                                                  'mutableStateOf(1) }\n'
                                                                  '    var legalName by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var localMobile by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var regPassword by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var regConfirm by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var consent by '
                                                                  'remember{mutableStateOf(false)}\n',
                                                                  '    var registrationStep by remember { '
                                                                  'mutableStateOf(1) }\n'
                                                                  '    var legalName by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var localMobile by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var phoneProof by remember { '
                                                                  'mutableStateOf<RegistrationPhoneProof?>(null) '
                                                                  '}\n'
                                                                  '    var regPassword by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var regConfirm by '
                                                                  'remember{mutableStateOf("")}\n'
                                                                  '    var consent by '
                                                                  'remember{mutableStateOf(false)}\n'),
                                                                 ('    val validMobile=Regex(\n'
                                                                  '        "^[+]9715[024568][0-9]{7}$"\n'
                                                                  '    ).matches(normalized)\n'
                                                                  '\n'
                                                                  '    // GM265_V11_PREMIUM_REGISTRATION\n'
                                                                  '    Surface(\n',
                                                                  '    val validMobile=Regex(\n'
                                                                  '        "^[+]9715[024568][0-9]{7}$"\n'
                                                                  '    ).matches(normalized)\n'
                                                                  '    val useFirebasePhone = '
                                                                  'BuildConfig.DEBUG &&\n'
                                                                  '        BuildConfig.API_BASE_URL == '
                                                                  '"https://global-money-uae-staging-204.onrender.com"\n'
                                                                  '    val verifiedMobile = '
                                                                  'phoneProof?.mobile == normalized\n'
                                                                  '    val phoneStepReady = validMobile && '
                                                                  '(!useFirebasePhone || verifiedMobile)\n'
                                                                  '\n'
                                                                  '    // GM265_V11_PREMIUM_REGISTRATION\n'
                                                                  '    Surface(\n'),
                                                                 ('        Box(Modifier.weight(1f)){\n'
                                                                  '            PremierField(\n'
                                                                  '                localMobile,\n'
                                                                  '                '
                                                                  '{localMobile=it.filter{c->\n'
                                                                  "                    c in '0'..'9'\n"
                                                                  '                }.take(9)},\n'
                                                                  '                t("Mobile Number","মোবাইল '
                                                                  'নম্বর"),\n'
                                                                  '                !busy,\n'
                                                                  '                KeyboardType.Phone\n',
                                                                  '        Box(Modifier.weight(1f)){\n'
                                                                  '            PremierField(\n'
                                                                  '                localMobile,\n'
                                                                  '                {\n'
                                                                  '                    val digits = '
                                                                  "it.filter { c -> c in '0'..'9' }.take(9)\n"
                                                                  '                    if (digits != '
                                                                  'localMobile) phoneProof = null\n'
                                                                  '                    localMobile = digits\n'
                                                                  '                },\n'
                                                                  '                t("Mobile Number","মোবাইল '
                                                                  'নম্বর"),\n'
                                                                  '                !busy,\n'
                                                                  '                KeyboardType.Phone\n'),
                                                                 ('        }\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    if (BuildConfig.DEBUG) {\n'
                                                                  '        MobileOtpPreview(localMobile, '
                                                                  '!busy)\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    Text(\n'
                                                                  '        "Preview only: mobile ownership '
                                                                  'is not verified.",\n'
                                                                  '        fontSize=11.sp,\n'
                                                                  '        color=Ink\n'
                                                                  '    )\n'
                                                                  '    Primary(t("Continue to password and '
                                                                  'sample files","পাসওয়ার্ড ও নমুনা ফাইল '
                                                                  'দিন"),!busy && validMobile){\n'
                                                                  '        registrationStep=3\n'
                                                                  '    }\n'
                                                                  '    '
                                                                  'TextButton(onClick={registrationStep=1},enabled=!busy){\n',
                                                                  '        }\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    if (useFirebasePhone) {\n'
                                                                  '        RegistrationPhoneOtp(normalized, '
                                                                  '!busy && validMobile, bn, verifiedMobile) '
                                                                  '{ phoneProof = it }\n'
                                                                  '    } else {\n'
                                                                  '        if (BuildConfig.DEBUG) '
                                                                  'MobileOtpPreview(localMobile, !busy)\n'
                                                                  '        Text("Preview only: mobile '
                                                                  'ownership is not verified.", '
                                                                  'fontSize=11.sp, color=Ink)\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    Primary(t("Continue to password and '
                                                                  'sample files","পাসওয়ার্ড ও নমুনা ফাইল '
                                                                  'দিন"),!busy && phoneStepReady){\n'
                                                                  '        registrationStep=3\n'
                                                                  '    }\n'
                                                                  '    '
                                                                  'TextButton(onClick={registrationStep=1},enabled=!busy){\n'),
                                                                 ('        )\n'
                                                                  '        Text(\n'
                                                                  '            t(\n'
                                                                  '                "I agree to create an '
                                                                  'unverified preview account.",\n'
                                                                  '                "আমি যাচাইবিহীন প্রিভিউ '
                                                                  'অ্যাকাউন্ট খুলতে সম্মত।"\n'
                                                                  '            ),\n'
                                                                  '            fontSize=11.sp\n'
                                                                  '        )\n',
                                                                  '        )\n'
                                                                  '        Text(\n'
                                                                  '            t(\n'
                                                                  '                "I agree to create a '
                                                                  'preview account using sample '
                                                                  'documents.",\n'
                                                                  '                "আমি নমুনা ডকুমেন্ট দিয়ে '
                                                                  'প্রিভিউ অ্যাকাউন্ট খুলতে সম্মত।"\n'
                                                                  '            ),\n'
                                                                  '            fontSize=11.sp\n'
                                                                  '        )\n'),
                                                                 ('\n'
                                                                  '    Primary(\n'
                                                                  '        t("Create Account","অ্যাকাউন্ট '
                                                                  'খুলুন"),\n'
                                                                  '        !busy && consent && validMobile '
                                                                  '&& documentsReady &&\n'
                                                                  '        legalName.isNotBlank() &&\n'
                                                                  '        regPassword.length>=12 &&\n'
                                                                  '        regPassword==regConfirm\n',
                                                                  '\n'
                                                                  '    Primary(\n'
                                                                  '        t("Create Account","অ্যাকাউন্ট '
                                                                  'খুলুন"),\n'
                                                                  '        !busy && consent && '
                                                                  'phoneStepReady && documentsReady &&\n'
                                                                  '        legalName.isNotBlank() &&\n'
                                                                  '        regPassword.length>=12 &&\n'
                                                                  '        regPassword==regConfirm\n'),
                                                                 ('            .put("password",regPassword)\n'
                                                                  '            '
                                                                  '.put("confirmPassword",regConfirm)\n'
                                                                  '            '
                                                                  '.put("acceptUnverified",true)\n'
                                                                  '\n'
                                                                  '\n'
                                                                  '\n',
                                                                  '            .put("password",regPassword)\n'
                                                                  '            '
                                                                  '.put("confirmPassword",regConfirm)\n'
                                                                  '            '
                                                                  '.put("acceptUnverified",true)\n'
                                                                  '        if (useFirebasePhone) '
                                                                  'b.put("phoneIdToken", '
                                                                  'requireNotNull(phoneProof).idToken)\n'
                                                                  '\n'
                                                                  '\n'
                                                                  '\n'),
                                                                 ('        }\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    '
                                                                  'TextButton(onClick={registrationStep=2},enabled=!busy){\n'
                                                                  '        Text("Back")\n'
                                                                  '    }\n'
                                                                  '    }\n',
                                                                  '        }\n'
                                                                  '    }\n'
                                                                  '\n'
                                                                  '    '
                                                                  'TextButton(onClick={phoneProof=null;registrationStep=2},enabled=!busy){\n'
                                                                  '        Text("Back")\n'
                                                                  '    }\n'
                                                                  '    }\n')])}

NEW_FILE = 'app/src/main/java/com/globalmoney/uae/demo/RegistrationPhoneOtp.kt'
OTP_SOURCE = ('package com.globalmoney.uae.demo\n'
 '\n'
 'import android.app.Activity\n'
 'import android.content.ContextWrapper\n'
 'import androidx.compose.foundation.layout.fillMaxWidth\n'
 'import androidx.compose.foundation.text.KeyboardOptions\n'
 'import androidx.compose.material3.OutlinedButton\n'
 'import androidx.compose.material3.OutlinedTextField\n'
 'import androidx.compose.material3.Text\n'
 'import androidx.compose.runtime.Composable\n'
 'import androidx.compose.runtime.DisposableEffect\n'
 'import androidx.compose.runtime.LaunchedEffect\n'
 'import androidx.compose.runtime.getValue\n'
 'import androidx.compose.runtime.mutableStateOf\n'
 'import androidx.compose.runtime.remember\n'
 'import androidx.compose.runtime.rememberUpdatedState\n'
 'import androidx.compose.runtime.setValue\n'
 'import androidx.compose.ui.Modifier\n'
 'import androidx.compose.ui.platform.LocalContext\n'
 'import androidx.compose.ui.text.input.KeyboardType\n'
 'import com.google.firebase.FirebaseException\n'
 'import com.google.firebase.auth.FirebaseAuth\n'
 'import com.google.firebase.auth.PhoneAuthCredential\n'
 'import com.google.firebase.auth.PhoneAuthOptions\n'
 'import com.google.firebase.auth.PhoneAuthProvider\n'
 'import java.util.concurrent.TimeUnit\n'
 'import kotlinx.coroutines.delay\n'
 '\n'
 'internal class RegistrationPhoneProof(val mobile: String, val idToken: String)\n'
 '\n'
 '@Composable\n'
 'internal fun RegistrationPhoneOtp(\n'
 '    mobile: String,\n'
 '    enabled: Boolean,\n'
 '    bn: Boolean,\n'
 '    verified: Boolean,\n'
 '    onVerified: (RegistrationPhoneProof) -> Unit\n'
 ') {\n'
 '    val context = LocalContext.current\n'
 '    val activity = remember(context) {\n'
 '        generateSequence(context) { (it as? ContextWrapper)?.baseContext }\n'
 '            .filterIsInstance<Activity>().firstOrNull()\n'
 '    }\n'
 '    val auth = remember { runCatching { FirebaseAuth.getInstance() }.getOrNull() }\n'
 '    val currentOnVerified by rememberUpdatedState(onVerified)\n'
 '    val active = remember(mobile) { mutableStateOf(true) }\n'
 '    DisposableEffect(mobile) {\n'
 '        active.value = true\n'
 '        onDispose { active.value = false }\n'
 '    }\n'
 '\n'
 '    var code by remember(mobile) { mutableStateOf("") }\n'
 '    var verificationId by remember(mobile) { mutableStateOf<String?>(null) }\n'
 '    var resendToken by remember(mobile) { mutableStateOf<PhoneAuthProvider.ForceResendingToken?>(null) }\n'
 '    var sending by remember(mobile) { mutableStateOf(false) }\n'
 '    var verifying by remember(mobile) { mutableStateOf(false) }\n'
 '    var resendReady by remember(mobile) { mutableStateOf(true) }\n'
 '    var notice by remember(mobile) { mutableStateOf("") }\n'
 '\n'
 '    fun label(en: String, local: String) = if (bn) local else en\n'
 '\n'
 '    LaunchedEffect(mobile, resendReady) {\n'
 '        if (!resendReady) {\n'
 '            delay(60_000)\n'
 '            resendReady = true\n'
 '            sending = false\n'
 '        }\n'
 '    }\n'
 '\n'
 '    fun complete(credential: PhoneAuthCredential) {\n'
 '        val phoneAuth = auth ?: return\n'
 '        if (!active.value || verifying) return\n'
 '        sending = false\n'
 '        verifying = true\n'
 '        phoneAuth.signInWithCredential(credential).addOnCompleteListener { signIn ->\n'
 '            val user = if (signIn.isSuccessful) signIn.result?.user else null\n'
 '            if (user == null || user.phoneNumber != mobile || !active.value) {\n'
 '                if (user != null && phoneAuth.currentUser?.uid == user.uid) phoneAuth.signOut()\n'
 '                if (active.value) {\n'
 '                    verifying = false\n'
 '                    notice = label("Could not verify the code. Try again.", "কোড যাচাই হয়নি। আবার চেষ্টা '
 'করুন।")\n'
 '                }\n'
 '                return@addOnCompleteListener\n'
 '            }\n'
 '            user.getIdToken(false).addOnCompleteListener { tokenResult ->\n'
 '                val token = if (tokenResult.isSuccessful) tokenResult.result?.token else null\n'
 '                if (phoneAuth.currentUser?.uid == user.uid) phoneAuth.signOut()\n'
 '                if (active.value) {\n'
 '                    verifying = false\n'
 '                    if (token.isNullOrBlank()) {\n'
 '                        notice = label("Could not finish phone verification. Try again.", "নম্বর যাচাই শেষ '
 'হয়নি। আবার চেষ্টা করুন।")\n'
 '                    } else {\n'
 '                        code = ""\n'
 '                        currentOnVerified(RegistrationPhoneProof(mobile, token))\n'
 '                    }\n'
 '                }\n'
 '            }\n'
 '        }\n'
 '    }\n'
 '\n'
 '    fun sendCode() {\n'
 '        val host = activity ?: return\n'
 '        val phoneAuth = auth ?: return\n'
 '        sending = true\n'
 '        resendReady = false\n'
 '        notice = ""\n'
 '        val callbacks = object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {\n'
 '            override fun onVerificationCompleted(credential: PhoneAuthCredential) = complete(credential)\n'
 '            override fun onVerificationFailed(error: FirebaseException) {\n'
 '                if (!active.value) return\n'
 '                sending = false\n'
 '                notice = label("SMS could not be sent. Retry in a minute.", "SMS পাঠানো যায়নি। এক মিনিট পর '
 'আবার চেষ্টা করুন।")\n'
 '            }\n'
 '            override fun onCodeSent(id: String, token: PhoneAuthProvider.ForceResendingToken) {\n'
 '                if (!active.value) return\n'
 '                verificationId = id\n'
 '                resendToken = token\n'
 '                code = ""\n'
 '                sending = false\n'
 '                notice = label("Enter the code from your SMS.", "SMS-এ পাওয়া কোড লিখুন।")\n'
 '            }\n'
 '        }\n'
 '        try {\n'
 '            val options = PhoneAuthOptions.newBuilder(phoneAuth)\n'
 '                .setPhoneNumber(mobile)\n'
 '                .setTimeout(60L, TimeUnit.SECONDS)\n'
 '                .setActivity(host)\n'
 '                .setCallbacks(callbacks)\n'
 '            resendToken?.let { options.setForceResendingToken(it) }\n'
 '            PhoneAuthProvider.verifyPhoneNumber(options.build())\n'
 '        } catch (_: RuntimeException) {\n'
 '            sending = false\n'
 '            notice = label("Could not start SMS verification.", "SMS যাচাই শুরু করা যায়নি।")\n'
 '        }\n'
 '    }\n'
 '\n'
 '    if (verified) {\n'
 '        Text(label("Mobile number verified", "মোবাইল নম্বর যাচাই হয়েছে"))\n'
 '        return\n'
 '    }\n'
 '    if (activity == null || auth == null) {\n'
 '        Text(label("Phone verification is unavailable.", "মোবাইল নম্বর যাচাই এখন অনুপলব্ধ।"))\n'
 '        return\n'
 '    }\n'
 '    OutlinedButton(\n'
 '        onClick = { sendCode() },\n'
 '        enabled = enabled && resendReady && !sending && !verifying,\n'
 '        modifier = Modifier.fillMaxWidth()\n'
 '    ) {\n'
 '        Text(if (verificationId == null) label("Send SMS code", "SMS কোড পাঠান")\n'
 '             else label("Resend SMS code", "আবার SMS কোড পাঠান"))\n'
 '    }\n'
 '    val id = verificationId\n'
 '    if (id != null) {\n'
 '        OutlinedTextField(\n'
 "            value = code, onValueChange = { code = it.filter { digit -> digit in '0'..'9' }.take(6) },\n"
 '            label = { Text(label("SMS code", "SMS কোড")) },\n'
 '            enabled = enabled && !sending && !verifying, singleLine = true,\n'
 '            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),\n'
 '            modifier = Modifier.fillMaxWidth()\n'
 '        )\n'
 '        OutlinedButton(\n'
 '            onClick = { complete(PhoneAuthProvider.getCredential(id, code)) },\n'
 '            enabled = enabled && !sending && !verifying && code.length == 6,\n'
 '            modifier = Modifier.fillMaxWidth()\n'
 '        ) { Text(label("Verify SMS code", "SMS কোড যাচাই করুন")) }\n'
 '    }\n'
 '    if (notice.isNotBlank()) Text(notice)\n'
 '}\n')

def digest(value: bytes) -> str:
    return sha256(value).hexdigest()


def write_file(path: Path, data: bytes) -> None:
    with NamedTemporaryFile(dir=path.parent, prefix=".firebase-otp-", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.flush()
            if path.exists():
                temporary.chmod(path.stat().st_mode & 0o777)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("android_root", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = args.android_root.resolve()
    originals = {name: (root / name).read_bytes() for name in REPLACEMENTS}
    otp_path = root / NEW_FILE
    otp_bytes = OTP_SOURCE.encode("utf-8")
    if (all(digest(originals[name]) == info[1] for name, info in REPLACEMENTS.items())
            and otp_path.is_file() and otp_path.read_bytes() == otp_bytes):
        print("Firebase OTP patch already present. VersionCode 69.")
        return

    updated = {}
    for name, (before_hash, after_hash, replacements) in REPLACEMENTS.items():
        original = originals[name]
        if digest(original) != before_hash:
            raise SystemExit(f"Source changed since upload: {name}. No files changed.")
        source = original.decode("utf-8")
        for before, after in replacements:
            if source.count(before) != 1:
                raise SystemExit(f"Patch anchor did not match: {name}. No files changed.")
            source = source.replace(before, after, 1)
        data = source.encode("utf-8")
        if digest(data) != after_hash:
            raise SystemExit(f"Patch output did not match: {name}. No files changed.")
        updated[name] = data

    backups = {name: (root / name).with_name(Path(name).name + ".before-firebase69") for name in originals}
    if otp_path.exists() or any(path.exists() for path in backups.values()):
        raise SystemExit("Existing OTP file or backup found. No files changed.")
    if args.check:
        print("APK 68 source matches. Ready to apply Firebase OTP patch.")
        return

    for name, backup in backups.items():
        with backup.open("xb") as stream:
            stream.write(originals[name])
    done = []
    try:
        for name, value in (*updated.items(), (NEW_FILE, otp_bytes)):
            write_file(root / name, value)
            done.append(name)
    except OSError:
        for name in reversed(done):
            if name == NEW_FILE:
                (root / name).unlink()
            else:
                write_file(root / name, originals[name])
        raise
    print("Firebase Phone OTP added. VersionCode 69. Original files backed up.")


if __name__ == "__main__":
    main()
