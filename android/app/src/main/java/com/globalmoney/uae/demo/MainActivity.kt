package com.globalmoney.uae.demo
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.foundation.clickable

import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.rememberLauncherForActivityResult
import coil.compose.AsyncImage
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors

private val LocalBankLogos =
    compositionLocalOf<Map<String,ByteArray>> { emptyMap() }

private val Emerald = Color(0xFF007E63)
private val Navy = Color(0xFF0D283C)
private val Gold = Color(0xFFDCBB72)
private val Mist = Color(0xFFF2F7F4)
private val Ink = Color(0xFF60756E)
private val Palette = lightColorScheme(primary=Emerald, secondary=Navy, tertiary=Gold, background=Mist, surface=Color.White, onSurface=Navy, onBackground=Navy)

class MainActivity : ComponentActivity() {
    private val api=AccountApi()
    private val executor=Executors.newSingleThreadExecutor()
    private val handler=Handler(Looper.getMainLooper())
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        // Release screens are protected. Debug screenshots use synthetic test data only.
        if (!BuildConfig.DEBUG) {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SECURE
            )
        }
        setContent { PremiumApp(api) { work,done -> executor.execute { val result=runCatching(work);handler.post {if(!isDestroyed)done(result)} } } }
    }
    override fun onDestroy(){api.token=null;executor.shutdownNow();handler.removeCallbacksAndMessages(null);super.onDestroy()}
}

@Composable internal fun PremiumApp(api:AccountApi,run:(()->String,(Result<String>)->Unit)->Unit) {
    var bn by rememberSaveable { mutableStateOf(false) }
    fun t(en:String,bengali:String)=if(bn)bengali else en
    var phase by remember {mutableStateOf("Splash")}
    var page by remember {mutableStateOf("Home")}
    var signedIn by remember {mutableStateOf(false)}
    var busy by remember {mutableStateOf(false)}
    var notice by remember {mutableStateOf("")}
    val loginContext = androidx.compose.ui.platform.LocalContext.current
    val loginPrefs = remember(loginContext) {
        loginContext.getSharedPreferences(
            "gmu_login_preferences",
            android.content.Context.MODE_PRIVATE
        )
    }
    var mobile by remember {
        mutableStateOf(loginPrefs.getString("last_mobile", "") ?: "")
    };var challenge by remember {mutableStateOf("")};var otp by remember {mutableStateOf("")};var syntheticCode by remember {mutableStateOf("")}
    var confirmPassword by remember {mutableStateOf("")}
    var registrationFixture by remember {mutableStateOf("SAMPLE-UAE-ID")}
    var sampleConsent by remember {mutableStateOf(false)}
    var registrationDocument by remember {mutableStateOf<android.net.Uri?>(null)}
    var showRegistrationPassword by remember {mutableStateOf(false)}
    var showConfirmPassword by remember {mutableStateOf(false)}
    val registrationPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
    ) { uri -> registrationDocument = uri }

    var devState by remember {mutableStateOf(JSONObject())}
    var email by remember {mutableStateOf("")};var password by remember {mutableStateOf("")}
    var name by remember {mutableStateOf("")};var account by remember {mutableStateOf("")};var bank by remember {mutableStateOf("")}
    var subject by remember {mutableStateOf("")};var message by remember {mutableStateOf("")}
    var provider by remember {mutableStateOf("bKash")}
    var amount by remember {mutableStateOf("")};var selected by remember {mutableStateOf("")}
    var key by remember {mutableStateOf(UUID.randomUUID().toString())}
    var rows by remember {mutableStateOf(JSONArray())}
    var providerRates by remember {mutableStateOf(JSONArray())}
    var devAccounts by remember {mutableStateOf(JSONArray())}
    var methods by remember {mutableStateOf(JSONArray())}
    var banks by remember {mutableStateOf(JSONArray())}
    var overview by remember {mutableStateOf(JSONObject())}
    var bankLogos by remember {
        mutableStateOf<Map<String,ByteArray>>(emptyMap())
    }
    var historyKind by remember {mutableStateOf("deposit-requests")}
    var ticket by remember {mutableStateOf("")}
    var customerInfo by remember { mutableStateOf(JSONObject()) }
    fun clear(){customerInfo=JSONObject();bankLogos=emptyMap();confirmPassword="";sampleConsent=false;mobile=loginPrefs.getString("last_mobile","") ?: "";challenge="";otp="";syntheticCode="";devState=JSONObject();api.token=null;signedIn=false;phase="MobileLogin";page="Home";rows=JSONArray();methods=JSONArray();devAccounts=JSONArray();banks=JSONArray();overview=JSONObject();name="";email="";password="";account="";bank="";subject="";message="";amount="";selected="";ticket="";key=UUID.randomUUID().toString()}
    fun call(work:()->String,done:(String)->Unit={}) {
        busy=true;notice=""
        run(work){result->busy=false;result.mapCatching{done(it)}.onFailure{error->
            if(error is AccountFailure.Session)clear()
            notice=when(error){
                is AccountFailure.Session->t("Session expired. Please sign in again.","সেশনের মেয়াদ শেষ। আবার লগইন করুন।")
                is AccountFailure.Network->t("Connection unavailable. Check history before retrying a request.","সংযোগ নেই। আবার জমা দেওয়ার আগে ইতিহাস দেখুন।")
                is AccountFailure.Rejected->if(error.status==401)
                    t("Sign-in rejected. Check your mobile number and password.","লগইন ব্যর্থ। মোবাইল নম্বর ও পাসওয়ার্ড পরীক্ষা করুন।")
                else t("Request rejected (${error.status}). Check details or refresh.","অনুরোধ প্রত্যাখ্যাত (${error.status})। তথ্য পরীক্ষা করুন।")
                is AccountFailure.Unavailable ->
    t("Server temporarily unavailable (5xx).",
      "সার্ভার সাময়িকভাবে অনুপলব্ধ।")

is AccountFailure.NotConfigured ->
    t("Account API is not configured.",
      "অ্যাকাউন্ট API কনফিগার করা নেই।")

is IllegalArgumentException -> when(error.message){
    "Only approved preview files accepted" ->
        "Please select the approved preview document."
    "Maximum file size 5 MB" ->
        "File exceeds the 5 MB limit."
    "Unsupported file format" ->
        "Select a JPG, PNG or PDF file."
    "Unknown file format" ->
        "Unable to identify the file format."
    "Unable to read file" ->
        "Unable to read selected document."
    "Empty document" ->
        "Selected document is empty."
    else -> "Invalid registration data."
}

is IllegalStateException->when(error.message){
 "Select receipt photo"->"Select a sample receipt"
 "Receipt image too large"->"Sample image is too large"
 "Unable to open receipt image"->"Unable to open selected image"
 "Select supplied test PNG only"->"Select a test receipt photo from Gallery"
 else->"Development request failed"
}
else->t("Staging service unavailable. Please try again later.","স্টেজিং সেবা অনুপলব্ধ। পরে চেষ্টা করুন।")
            }
        }}
    }
    fun optionalCatalog(path:String):JSONArray {
        return try {
            JSONArray(api.request(path))
        } catch(error:Exception) {
            if(error is AccountFailure.Session) throw error
            if(error is AccountFailure.Rejected &&
                error.status==401) throw error
            JSONArray()
        }
    }



    fun loadHome(){
        customerInfo=JSONObject()
        page="Home"
        overview=JSONObject()
        methods=JSONArray()
        providerRates=JSONArray()

        call({
            JSONObject()
                .put("me",JSONObject(api.request("me")))
                .put("overview",JSONObject(api.request("overview")))
                 .put("dev",try {
                    JSONObject(api.request("dev/account"))
                } catch(error:AccountFailure.Unavailable){
                    JSONObject().put("available",false)
                })
                .put("methods",optionalCatalog("staging-methods"))
                .put("providerRates",optionalCatalog("provider-rates"))
                .put("logos",optionalCatalog("catalog-logos"))
                .toString()
        }){
            val data=JSONObject(it)
            customerInfo=data.getJSONObject("me")
            overview=data.getJSONObject("overview")
            devState=data.getJSONObject("dev")
            methods=data.getJSONArray("methods")
            providerRates=data.getJSONArray("providerRates")
            val logos=data.getJSONArray("logos")
            bankLogos=(0 until logos.length()).mapNotNull { i ->
                val r=logos.getJSONObject(i)
                runCatching {
                    val id=r.getString("category")+":"+r.getString("catalog_key")
                    id to android.util.Base64.decode(
                        r.getString("image"),android.util.Base64.DEFAULT
                    )
                }.getOrNull()
            }.toMap()
        }
    }
    fun navigate(to:String){rows=JSONArray();page=to;selected="";amount="";key=UUID.randomUUID().toString();ticket="";when(to){
        "Home"->loadHome()
        "History"->call({api.request(historyKind)}){rows=JSONArray(it)}
        "Support"->call({api.request("support")}){rows=JSONArray(it)}
        "Profile"->{
            customerInfo=JSONObject()
            call({api.request("me")}){
                customerInfo=JSONObject(it)
                name=customerInfo.getString("name")
            }
        }
        "AddMoney","Methods"->{methods=JSONArray();devAccounts=JSONArray();call({JSONObject().put("methods",JSONArray(api.request("staging-methods"))).put("accounts",JSONArray(api.request("dev/payment-accounts"))).toString()}){val d=JSONObject(it);methods=d.getJSONArray("methods");devAccounts=d.getJSONArray("accounts")}}
        "Beneficiaries"->{
            name=""
            account=""
            bank=""
            providerRates=JSONArray()
            call({
                JSONObject()
                    .put("people",JSONArray(api.request("beneficiaries")))
                    .put("banks",JSONArray(api.request("payout-banks")))
                    .put("providerRates",JSONArray(api.request("provider-rates")))
                    .toString()
            }){
                val data=JSONObject(it)
                rows=data.getJSONArray("people")
                banks=data.getJSONArray("banks")
                providerRates=data.getJSONArray("providerRates")
            }
        }
        "SendMoney"->{
    providerRates=JSONArray()
    call({
        JSONObject()
        .put("people",JSONArray(api.request("beneficiaries")))
        .put("rates",JSONArray(api.request("provider-rates")))
        .toString()
    }){
        val data=JSONObject(it)
        rows=data.getJSONArray("people")
        providerRates=data.getJSONArray("rates")
    }
}
    }}
    val scroll=rememberScrollState()
    LaunchedEffect(page,phase){scroll.scrollTo(0)}
    LaunchedEffect(Unit){delay(800);phase="Welcome"}
    val clipboard=LocalClipboardManager.current
    CompositionLocalProvider(LocalBankLogos provides bankLogos) {
    MaterialTheme(colorScheme=Palette) {
        Scaffold(containerColor=Mist,bottomBar={if(signedIn)NavigationBar(containerColor=Color.White){
            listOf(Triple("Home","হোম","⌂"),Triple("History","ইতিহাস","≡"),Triple("Support","সহায়তা","?"),Triple("Profile","প্রোফাইল","○")).forEach{(en,bengali,icon)->NavigationBarItem(selected=page==en,onClick={if(!busy)navigate(en)},enabled=!busy,icon={Text(icon,fontSize=23.sp)},label={Text(t(en,bengali))})}
        }}){padding->
            if(phase=="Splash")Box(Modifier.fillMaxSize().background(Navy),contentAlignment=Alignment.Center){Column(horizontalAlignment=Alignment.CenterHorizontally){Monogram(76);Spacer(Modifier.height(24.dp));Text("GLOBAL MONEY UAE",color=Color.White,fontWeight=FontWeight.Bold,letterSpacing=2.sp);Text("VERSION ${BuildConfig.VERSION_NAME}",color=Gold,fontSize=11.sp)}}
            else Column(Modifier.fillMaxSize().padding(padding)){
                Row(Modifier.fillMaxWidth().background(if(!signedIn)Navy else Color.White).padding(horizontal=22.dp,vertical=14.dp),verticalAlignment=Alignment.CenterVertically){
                    Monogram(30);Spacer(Modifier.width(12.dp));Column(Modifier.weight(1f)){Text("GLOBAL MONEY",color=if(signedIn)Navy else Color.White,fontWeight=FontWeight.ExtraBold,letterSpacing=1.sp,fontSize=14.sp);Text("UAE  •  VERSION ${BuildConfig.VERSION_NAME}",color=if(signedIn)Ink else Gold,fontSize=9.sp,letterSpacing=1.sp)}
                    TextButton(onClick={bn=!bn},enabled=!busy){Text(if(bn)"English" else "বাংলা",color=if(signedIn)Emerald else Gold)}
                }
                Column(Modifier.weight(1f).verticalScroll(scroll).padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
                    if(notice.isNotBlank())Surface(color=Color(0xFFFFEDE3),shape=RoundedCornerShape(12.dp)){Text(notice,Modifier.padding(14.dp),color=Color(0xFF8F3F22))}
                    if(!signedIn){when(phase){
                        "PilotRegister"->{
                            Heading(t("Create Account","অ্যাকাউন্ট খুলুন"),t("Private Preview • Sample documents only","স্টেজিং নিবন্ধন। শুধু নমুনা পরিচয়পত্র।"))
                            CompactField(name,{name=it},t("Full Name — Required","পুরো নাম লিখুন"),!busy)
                            CompactField(mobile,{mobile=it},t("UAE Mobile (+9715...)","UAE নম্বর লিখুন"),!busy,KeyboardType.Phone)
                            CompactField(email,{email=it},t("Email (Optional, .invalid)","ইমেইল না থাকলে খালি রাখুন"),!busy)
                            Row(Modifier.fillMaxWidth()){listOf("SAMPLE-UAE-ID","SAMPLE-PASSPORT").forEach { fixture ->
                                Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=registrationFixture==fixture,onClick={registrationFixture=fixture},enabled=!busy);Text(if(fixture=="SAMPLE-UAE-ID") "Emirates ID" else "Passport",fontSize=12.sp)}}
                            }

                            Panel {
                                Text("Sample Document",fontSize=13.sp,fontWeight=FontWeight.Bold)
                                Text("JPG / PNG / PDF",fontSize=11.sp)
                                OutlinedButton(
                                    enabled=!busy,
                                    onClick={
                                        registrationPicker.launch(arrayOf("image/jpeg","image/png","application/pdf"))
                                    }
                                ){Text("Select Document")}
                                if(registrationDocument!=null){
                                    Text("Sample file selected locally")
                                    TextButton(onClick={registrationDocument=null}){
                                        Text("Remove / Change File")
                                    }
                                }
                                Text("Preview only • Upload disabled",fontSize=10.sp)
                            }
                            CompactField(password,{password=it.take(128)},type=KeyboardType.Password,label="Create Password (Minimum 12 characters)",visualTransformation=if(showRegistrationPassword) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(),trailingIcon={TextButton(onClick={showRegistrationPassword=!showRegistrationPassword}){Text(if(showRegistrationPassword)"Hide" else "Show")}},modifier=Modifier.fillMaxWidth())
                            CompactField(confirmPassword,{confirmPassword=it.take(128)},type=KeyboardType.Password,label=t("Confirm Password","পাসওয়ার্ড নিশ্চিত করুন"),visualTransformation=if(showConfirmPassword) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(),trailingIcon={TextButton(onClick={showConfirmPassword=!showConfirmPassword}){Text(if(showConfirmPassword)"Hide" else "Show")}},modifier=Modifier.fillMaxWidth())
                            Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked=sampleConsent,onCheckedChange={sampleConsent=it},enabled=!busy);Text(t("I am using synthetic test details only","আমি শুধু পরীক্ষামূলক তথ্য ব্যবহার করছি"))}

                            Text(
                                t("Password: minimum 12 characters. Enter the same password twice.",
                                  "কমপক্ষে ১২ অক্ষরের পাসওয়ার্ড দিন। একই পাসওয়ার্ড দুইবার লিখুন।"),
                                fontSize=12.sp,color=Ink
                            )
                            if(password.isNotEmpty()){
                                Text(
                                    "Password length: "+password.length+" / minimum 12",
                                    fontSize=11.sp,
                                    color=if(password.length>=12) Emerald else Ink
                                )
                            }
                            if(confirmPassword.isNotEmpty()){
                                Text(
                                    if(password==confirmPassword)
                                        t("Passwords match","পাসওয়ার্ড মিলেছে")
                                    else t("Passwords do not match","পাসওয়ার্ড মিলছে না"),
                                    fontSize=11.sp,
                                    color=if(password==confirmPassword)
                                        Emerald else MaterialTheme.colorScheme.error
                                )
                            }
                            Primary(t("Create Account","অ্যাকাউন্ট খুলুন ও Sample KYC জমা দিন"),!busy){

                                // GM_FINAL_REGISTRATION
                                val normalized = mobile.trim()
                                    .replace(" ","")
                                    .replace("-","")
                                    .let {
                                        when {
                                            it.startsWith("971") -> "+"+it
                                            it.startsWith("05") -> "+971"+it.drop(1)
                                            else -> it
                                        }
                                    }

                                val validation = when {
                                    name.isBlank() ->
                                        t("Enter your full name","পুরো নাম লিখুন")
                                    !Regex("^[+]9715[024568][0-9]{7}$").matches(normalized) ->
                                        t("Enter a valid UAE mobile number","সঠিক UAE নম্বর লিখুন")
                                    email.isNotBlank() && !email.trim().endsWith(".invalid",ignoreCase=true) ->
                                        t("Use a sample .invalid email or leave blank","নমুনা ইমেইল দিন অথবা খালি রাখুন")
                                    password.length < 12 ->
                                        t("Password requires at least 12 characters","পাসওয়ার্ড কমপক্ষে ১২ অক্ষরের হতে হবে")
                                    password != confirmPassword ->
                                        t("Passwords do not match","পাসওয়ার্ড দুটি মিলছে না")
                                    !sampleConsent ->
                                        t("Confirm sample data consent","নমুনা তথ্যের সম্মতি দিন")
                                    else -> ""
                                }

                                if(validation.isNotBlank()){
                                    notice=validation
                                }else{
                                val b=JSONObject().put("name",name.trim()).put("mobile",normalized).put("email",email.trim()).put("password",password).put("confirmPassword",confirmPassword).put("fixture",registrationFixture).put("sampleOnly",sampleConsent)
                                password="";confirmPassword="";sampleConsent=false
                                call({api.request("dev/auth/register","POST",b)}){phase="MobileLogin";notice=t("Registration request received. Phone not verified. Please sign in.","রেজিস্ট্রেশন রিকোয়েস্ট গ্রহণ করা হয়েছে। নম্বর যাচাই হয়নি। লগইন করুন।")}
                            }
                            }
                            TextButton(onClick={password="";confirmPassword="";sampleConsent=false;phase="Welcome"}){Text(t("Back","ফিরুন"))}
                        }

                        "PublicMobileRegister"->{
    var legalName by remember{mutableStateOf("")}
    var localMobile by remember{mutableStateOf("")}
    var regPassword by remember{mutableStateOf("")}
    var regConfirm by remember{mutableStateOf("")}
    var consent by remember{mutableStateOf(false)}
    var showPass by remember{mutableStateOf(false)}
    var showConfirm by remember{mutableStateOf(false)}
    var docType by remember{mutableStateOf("Passport")}
    var sampleSelected by remember{mutableStateOf(false)}
    var sampleBack by remember{mutableStateOf(false)}

    var frontUri by remember {
        mutableStateOf<android.net.Uri?>(null)
    }
    var backUri by remember {
        mutableStateOf<android.net.Uri?>(null)
    }

    val frontPicker=rememberLauncherForActivityResult(
        contract=ActivityResultContracts.OpenDocument()
    ){ uri ->
        if(uri!=null) frontUri=uri
    }

    val backPicker=rememberLauncherForActivityResult(
        contract=ActivityResultContracts.OpenDocument()
    ){ uri ->
        if(uri!=null) backUri=uri
    }




    val documentContext =
        androidx.compose.ui.platform.LocalContext.current

    val documentsReady = (frontUri == null && backUri == null) || frontUri != null &&
        (docType == "Passport" || backUri != null)

    fun encodeDocument(
        uri: android.net.Uri,
        slot: String
    ): JSONObject {

        val resolver = documentContext.contentResolver

        val mime = resolver.getType(uri)
            ?: throw IllegalArgumentException(
                "Unknown file format"
            )

        require(mime in listOf(
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf"
        )) { "Unsupported file format" }

        val bytes = resolver.openInputStream(uri)
            ?.use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)

                while(true){
                    val count = input.read(buffer)
                    if(count < 0) break

                    require(output.size()+count <= 5242880){
                        "Maximum file size 5 MB"
                    }

                    output.write(buffer,0,count)
                }

                output.toByteArray()
            } ?: throw IllegalArgumentException(
                "Unable to read file"
            )

        require(bytes.isNotEmpty()){
            "Empty document"
        }

        val hash = java.security.MessageDigest
            .getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { "%02x".format(it) }

        val approved = mapOf(
            "passport" to "6343c111ff02f7be08fccad280bd5abb6476b5b4d831cd76161597ac33c34488",
            "id_front" to "eb4b91c998dd96983b154e2128fd4125b6fbe22a52b173982763e1f10b68c6b9",
            "id_back" to "fb07102be9d6757945ba9697484a5947a1a996cc83af1b3e1ba3c656437f1280"
        )

        val localGalleryPreview =
            BuildConfig.DEBUG &&
            BuildConfig.API_BASE_URL.trimEnd('/') ==
                "http://127.0.0.1:3129"

        val galleryImage = mime in listOf(
            "image/jpeg",
            "image/png",
            "image/webp"
        )

        require(
            (localGalleryPreview && galleryImage) ||
            hash == approved[slot]
        ){
            "Only approved preview files accepted"
        }

        return JSONObject()
            .put("slot",slot)
            .put("mime",mime)
            .put("data",android.util.Base64.encodeToString(
                bytes,android.util.Base64.NO_WRAP
            ))
    }

    val normalized="+971"+localMobile
    val validMobile=Regex(
        "^[+]9715[024568][0-9]{7}$"
    ).matches(normalized)

    Column(
        modifier=Modifier.fillMaxWidth(),
        horizontalAlignment=Alignment.CenterHorizontally,
        verticalArrangement=Arrangement.spacedBy(2.dp)
    ){
        Text(
            "P R E M I E R",
            color=Emerald,
            fontSize=11.sp,
            fontWeight=FontWeight.Bold,
            letterSpacing=2.sp
        )
        Text(
            t("Create Account","অ্যাকাউন্ট খুলুন"),
            color=Navy,
            fontSize=18.sp,
            fontWeight=FontWeight.ExtraBold
        )
        Text(
            t("Preview Registration","প্রিভিউ রেজিস্ট্রেশন"),
            fontSize=11.sp,
            color=Ink
        )
    }

    PremierField(
        legalName,
        {legalName=it.take(100)},
        t("Full Legal Name","পূর্ণ নাম"),
        !busy,
        KeyboardType.Text
    )

    Row(
        modifier=Modifier.fillMaxWidth(),
        verticalAlignment=Alignment.CenterVertically
    ){
        Surface(
            color=Color.White,
            shape=RoundedCornerShape(10.dp)
        ){
            Text(
                "🇦🇪 +971",
                modifier=Modifier.padding(6.dp),
                fontSize=12.sp,
                color=Navy,
                fontWeight=FontWeight.Bold
            )
        }
        Spacer(Modifier.width(6.dp))
        Box(Modifier.weight(1f)){
            PremierField(
                localMobile,
                {localMobile=it.filter{c->
                    c in '0'..'9'
                }.take(9)},
                t("Mobile Number","মোবাইল নম্বর"),
                !busy,
                KeyboardType.Phone
            )
        }
    }

    PremierField(
        regPassword,
        {regPassword=it.take(128)},
        label=t("Password (12+ characters)","পাসওয়ার্ড (১২+)"),
        enabled=!busy,
        type=KeyboardType.Password,
        singleLine=true,
        visualTransformation=if(showPass)
            androidx.compose.ui.text.input.VisualTransformation.None
        else PasswordVisualTransformation(),
        trailingIcon={
            TextButton(onClick={showPass=!showPass}){
                Text(if(showPass)"Hide" else "Show",fontSize=11.sp)
            }
        },
        modifier=Modifier.fillMaxWidth()
    )

    PremierField(
        regConfirm,
        {regConfirm=it.take(128)},
        label=t("Confirm Password","পাসওয়ার্ড নিশ্চিত করুন"),
        enabled=!busy,
        type=KeyboardType.Password,
        singleLine=true,
        visualTransformation=if(showConfirm)
            androidx.compose.ui.text.input.VisualTransformation.None
        else PasswordVisualTransformation(),
        trailingIcon={
            TextButton(onClick={showConfirm=!showConfirm}){
                Text(if(showConfirm)"Hide" else "Show",fontSize=11.sp)
            }
        },
        modifier=Modifier.fillMaxWidth()
    )

    Column(verticalArrangement=Arrangement.spacedBy(2.dp)){
        Text(
            t("Optional Preview Documents","ঐচ্ছিক নমুনা ফাইল"),
            fontSize=12.sp,
            fontWeight=FontWeight.Bold,
            color=Navy
        )

        Row(
            verticalAlignment=Alignment.CenterVertically
        ){
            listOf("Passport","Emirates ID").forEach{item->
                Row(
                    verticalAlignment=Alignment.CenterVertically
                ){
                    RadioButton(
                        selected=docType==item,
                        enabled=!busy,
                        onClick={
                            docType=item
                            sampleSelected=false
                            sampleBack=false;frontUri=null;backUri=null
                        }
                    )
                    Text(item,fontSize=12.sp)
                }
            }
        }

        OutlinedButton(
            modifier=Modifier.fillMaxWidth(),
            enabled=!busy,
            onClick={
        frontPicker.launch(arrayOf(
            "image/jpeg","image/png","image/webp","application/pdf"
        ))
    }
        ){
            Text(
                if(frontUri!=null) "File selected locally"
                else if(docType=="Passport")
                    "Choose Passport File"
                else "Choose ID Front File",
                fontSize=12.sp
            )
        }

        if(docType=="Emirates ID"){
            OutlinedButton(
                modifier=Modifier.fillMaxWidth(),
                enabled=!busy,
                onClick={
        backPicker.launch(arrayOf(
            "image/jpeg","image/png","image/webp","application/pdf"
        ))
    }
            ){
                Text(
                    if(backUri!=null)"Back file selected locally"
                    else "Choose ID Back File",
                    fontSize=12.sp
                )
            }
        }

        Text(
            t(
                "Optional. Approved sample files only. Do not upload real identity documents.",
                "অনুমোদিত নমুনা ফাইল নিবন্ধনের সঙ্গে জমা হবে।"
            ),
            fontSize=10.sp,
            color=Ink
        )
    }

    Row(
        verticalAlignment=Alignment.CenterVertically
    ){
        Checkbox(
            checked=consent,
            onCheckedChange={consent=it},
            enabled=!busy
        )
        Text(
            t(
                "I agree to create an unverified preview account.",
                "আমি যাচাইবিহীন প্রিভিউ অ্যাকাউন্ট খুলতে সম্মত।"
            ),
            fontSize=11.sp
        )
    }

    Primary(
        t("Create Account","অ্যাকাউন্ট খুলুন"),
        !busy && consent && validMobile && documentsReady &&
        legalName.isNotBlank() &&
        regPassword.length>=12 &&
        regPassword==regConfirm
    ){
        val b=JSONObject()
            .put("name",legalName.trim())
            .put("mobile",normalized)
            .put("password",regPassword)
            .put("confirmPassword",regConfirm)
            .put("acceptUnverified",true)



        val selectedFront=frontUri
        val selectedBack=backUri
        val selectedType=docType

        regPassword=""
        regConfirm=""

        call({
            val documents=JSONArray()

            if(selectedFront != null && selectedType=="Passport"){
                documents.put(
                    encodeDocument(
                        requireNotNull(selectedFront),
                        "passport"
                    )
                )
                b.put("fixture","SAMPLE-PASSPORT")
            }else if(selectedFront != null){
                documents.put(
                    encodeDocument(
                        requireNotNull(selectedFront),
                        "id_front"
                    )
                )
                documents.put(
                    encodeDocument(
                        requireNotNull(selectedBack),
                        "id_back"
                    )
                )
                b.put("fixture","SAMPLE-UAE-ID")
            }

            if(documents.length()>0) b.put("documents",documents)

            api.request("auth/mobile/register","POST",b)
        }){
            val registration=JSONObject(it)

            if(registration.optBoolean("accountCreated",false)){
                mobile=normalized
                phase="PublicMobileLogin"
                notice=t(
                    "Preview account created. Please sign in.",
                    "অ্যাকাউন্ট তৈরি হয়েছে। লগইন করুন।"
                )
            }else if(registration.optBoolean("reviewRequired",false)){
                mobile=normalized
                phase="PublicMobileLogin"
                notice=t(
                    "Application received. Review required.",
                    "আবেদন গ্রহণ করা হয়েছে। পর্যালোচনা প্রয়োজন।"
                )
            }else{
                notice=t(
                    "Registration not confirmed.",
                    "রেজিস্ট্রেশন নিশ্চিত হয়নি।"
                )
            }
        }
    }

    TextButton(
        enabled=!busy,
        onClick={phase="PublicMobileLogin"}
    ){
        Text(
            t("Already registered? Sign In","অ্যাকাউন্ট আছে? লগইন করুন"),
            fontSize=12.sp
        )
    }
}

"PublicMobileLogin"->{
                            val publicPassword=androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf("") }
                            Heading("Public account login (staging)","Sign in to your preview account")
                            CompactField(mobile,{mobile=it},"UAE Mobile Number",!busy,KeyboardType.Phone)
                            CompactField(publicPassword.value,{publicPassword.value=it.take(128)},label="Password",singleLine=true,enabled=!busy,visualTransformation=PasswordVisualTransformation(),modifier=Modifier.fillMaxWidth())
                            Primary("Sign In (public staging)",!busy&&mobile.isNotBlank()&&publicPassword.value.length>=12){
                                val normalized=mobile.trim().replace(" ", "").replace("-", "").let {
                                    when { it.startsWith("971") -> "+"+it; it.startsWith("05") -> "+971"+it.drop(1); else -> it }
                                }
                                val b=JSONObject().put("mobile",normalized).put("password",publicPassword.value)
                                publicPassword.value=""
                                call({api.request("auth/mobile/login","POST",b)}){
                                    api.token=JSONObject(it).getString("token")
                                    signedIn=true
                                    loginPrefs.edit().putString("last_mobile",b.getString("mobile")).apply()
                                    loadHome()
                                }
                            }
                            TextButton(enabled=!busy,onClick={phase="MobileLogin"}){Text("Existing account login")}
                        }
                        "MobileLogin"->{
                            TextButton(enabled=!busy,onClick={password="";phase="PublicMobileRegister"}){Text("Create Account • Premier")}
                            TextButton(enabled=!busy,onClick={password="";phase="PublicMobileLogin"}){Text("Public account login (staging)")}

                            Heading(
                                t("Welcome back","স্বাগতম"),
                                t("Sign in to your account","পরীক্ষামূলক অ্যাকাউন্টে লগইন করুন")
                            )
                            CompactField(mobile,{mobile=it},
                                "UAE Mobile Number",!busy,KeyboardType.Phone)
                            CompactField(
                                password,{password=it.take(128)},
                                label="Password",
                                singleLine=true,
                                enabled=!busy,
                                visualTransformation=PasswordVisualTransformation(),
                                modifier=Modifier.fillMaxWidth()
                            )
                            Primary(
                                t("Sign In","লগইন"),
                                !busy&&mobile.isNotBlank()&&password.length>=12
                            ){
                                val b=JSONObject()
                                    .put("mobile",mobile.trim())
                                    .put("password",password)
                                password=""
                                call({api.request("dev/auth/login","POST",b)}){
                                    api.token=JSONObject(it).getString("token")
                                    signedIn=true
                                    loginPrefs.edit()
                                        .putString("last_mobile", b.getString("mobile"))
                                        .apply()
                                    loadHome()
                                }
                            }
                            TextButton(enabled=!busy,onClick={
                                password=""
                                phase="PublicMobileRegister"
                            }){Text("Create New Account")}
                            TextButton(enabled=!busy,onClick={
                                password=""
                                phase="Welcome"
                            }){Text("Back")}
                        }
                        "Welcome"->{
                            Surface(shape=RoundedCornerShape(28.dp),color=Navy){Column(Modifier.fillMaxWidth().padding(28.dp),verticalArrangement=Arrangement.spacedBy(20.dp)){
                                Badge("STAGING  /  স্টেজিং")
                                Text(t("Closer to home.\nEvery step of the way.","দেশের আরও কাছে।\nপ্রতিটি পদক্ষেপে।"),fontSize=36.sp,lineHeight=43.sp,fontWeight=FontWeight.ExtraBold,color=Color.White)
                                Text(t("A considered way to manage your remittance requests from the UAE to Bangladesh.","আমিরাত থেকে বাংলাদেশে অর্থ পাঠানোর অনুরোধ পরিচালনার সহজ উপায়।"),color=Color(0xFFB3CEC8),lineHeight=24.sp)
                                Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){Badge("UAE");Text("→",color=Gold);Badge("BANGLADESH")}
                            }}
                            Heading(t("Built around you","আপনাকে ঘিরেই"),t("Clear requests. One place to stay in control.","স্বচ্ছ অনুরোধ। নিয়ন্ত্রণ এক জায়গায়।"))
                            Panel{Text(t("01   Request with confidence","০১   নিশ্চিন্তে অনুরোধ করুন"),fontWeight=FontWeight.Bold);Text(t("02   Track every staging update","০২   প্রতিটি স্টেজিং আপডেট দেখুন"),fontWeight=FontWeight.Bold);Text(t("03   Get support when you need it","০৩   প্রয়োজনে সহায়তা নিন"),fontWeight=FontWeight.Bold)}
                            Primary(t("Create Account","অ্যাকাউন্ট খুলুন"),!busy){phase="PublicMobileRegister"}


                            OutlinedButton(onClick={phase="MobileLogin"},modifier=Modifier.fillMaxWidth()){Text(t("I already have an account","আমার অ্যাকাউন্ট আছে"))}
                        }
                        else->{TextButton(onClick={phase="MobileLogin"}){Text("Mobile Login")}}
                    }}else{
                        if(page!in listOf("Home","History","Support","Profile"))TextButton(enabled=!busy,onClick={navigate("Home")}){Text(t("← Back to home","← হোমে ফিরুন"))}
                        when(page){

"Home"->{
Column(
    Modifier.fillMaxWidth(),
    verticalArrangement=Arrangement.spacedBy(8.dp)
){
    Surface(
        shape=RoundedCornerShape(16.dp),
        color=Emerald
    ){
        Column(
            Modifier.fillMaxWidth().padding(12.dp),
            verticalArrangement=Arrangement.spacedBy(4.dp)
        ){
            Text(t("Preview Balance","প্রিভিউ ওয়ালেট"),
                color=Color.White,fontSize=12.sp)

            val balance=devState.optString("developmentBalanceMinor")
                .toBigDecimalOrNull()

            Text(
                (balance?.movePointLeft(2)?.setScale(2)?.toPlainString()
                ?: "—")+" AED",
                color=Color.White,fontSize=24.sp,
                fontWeight=FontWeight.Bold
            )

            Text(t("Preview Mode","প্রিভিউ মোড"),
                color=Color.White,fontSize=11.sp)

            Text(t("Account Name","অ্যাকাউন্টের নাম"),
                color=Color.White,fontSize=11.sp)
            Text(customerInfo.optString("name","—"),
                color=Color.White,fontSize=15.sp,
                fontWeight=FontWeight.Bold)

            Text(t("Account Mobile Number","অ্যাকাউন্ট মোবাইল নম্বর"),
                color=Color.White,fontSize=11.sp)
            Text(if(customerInfo.isNull("uae_mobile")) "—"
                else customerInfo.optString("uae_mobile","—"),
                color=Color.White,fontSize=14.sp)
        }
    }

    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement=Arrangement.spacedBy(4.dp)
    ){
        listOf(
            Triple(t("Add Money","অ্যাড মানি"),"+","AddMoney"),
            Triple(t("Send Money","সেন্ড মানি"),"↗","SendMoney"),
            Triple(t("Recipients","প্রাপক"),"♙","Beneficiaries"),
            Triple(t("History","ইতিহাস"),"≡","History")
        ).forEach{item->
            Surface(
                onClick={navigate(item.third)},
                enabled=!busy,
                modifier=Modifier.weight(1f),
                shape=RoundedCornerShape(12.dp),
                color=Color.White
            ){
                Column(
                    Modifier.heightIn(min=64.dp).padding(4.dp),
                    horizontalAlignment=Alignment.CenterHorizontally
                ){
                    Text(item.second,fontSize=22.sp,color=Emerald)
                    Text(item.first,fontSize=11.sp,
                        textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                }
            }
        }
    }

    val rate=overview.optJSONObject("rate")
        ?.optString("value")?.toBigDecimalOrNull()

    Surface(
        shape=RoundedCornerShape(12.dp),
        color=Color.White
    ){
        Row(
            Modifier.fillMaxWidth().padding(10.dp),
            horizontalArrangement=Arrangement.SpaceBetween,
            verticalAlignment=Alignment.CenterVertically
        ){
            Text(t("Indicative Rate","প্রিভিউ রেট"),fontSize=12.sp)
            Text(
                if(rate==null)t("Unavailable","অনুপলব্ধ")
                else "1 AED = "+rate.stripTrailingZeros().toPlainString()+" BDT",
                fontSize=13.sp,fontWeight=FontWeight.Bold
            )
        }
    }

    Text(t("UAE Payment Methods","আমিরাত পেমেন্ট"),
        fontSize=14.sp,fontWeight=FontWeight.Bold)

    if(methods.length()==0){
        Text(t("Methods unavailable","পেমেন্ট অনুপলব্ধ"),
            fontSize=12.sp)
    }

    (0 until methods.length()).map{
        methods.getJSONObject(it)
    }.chunked(3).forEach{group->
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement=Arrangement.spacedBy(4.dp)
        ){
            group.forEach{item->
                Surface(
                    onClick={navigate("AddMoney")},
                    enabled=!busy && item.optBoolean("staging_enabled"),
                    modifier=Modifier.weight(1f),
                    shape=RoundedCornerShape(10.dp),
                    color=Color.White
                ){
                    Column(
                        Modifier.padding(4.dp),
                        horizontalAlignment=Alignment.CenterHorizontally
                    ){
                        NeutralMark(item.optString("name"),
                            item.optString("logo_url")
                            .takeIf{it.startsWith("https://")},
                            "uae:"+item.optString("id"))
                        Text(item.optString("name"),fontSize=11.sp,
                            textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                        if(!item.optBoolean("staging_enabled")){
                            Text(t("Unavailable","বন্ধ"),fontSize=10.sp)
                        }
                    }
                }
            }
            repeat(3-group.size){Spacer(Modifier.weight(1f))}
        }
    }

    Text(t("Bangladesh Payout","বাংলাদেশ পেমেন্ট"),
        fontSize=14.sp,fontWeight=FontWeight.Bold)

    BoxWithConstraints(Modifier.fillMaxWidth()){
        val count=if(maxWidth<300.dp) 3 else 5

        Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
            PremiumCatalog.beneficiaryProviders.chunked(count).forEach{group->
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement=Arrangement.spacedBy(4.dp)
                ){
                    group.forEach{provider->
                        val config=(0 until providerRates.length())
                            .map{providerRates.getJSONObject(it)}
                            .firstOrNull{it.optString("provider")==provider}

                        Surface(
                            onClick={navigate("Beneficiaries")},
                            enabled=!busy,
                            modifier=Modifier.weight(1f),
                            shape=RoundedCornerShape(10.dp),
                            color=Color.White
                        ){
                            Column(
                                Modifier.padding(4.dp),
                                horizontalAlignment=Alignment.CenterHorizontally
                            ){
                                NeutralMark(provider,
                                    config?.optString("logo_url")
                                    ?.takeIf{it.startsWith("https://")})
                                Text(provider,fontSize=11.sp)
                            }
                        }
                    }
                    repeat(count-group.size){Spacer(Modifier.weight(1f))}
                }
            }
        }
    }

    TextButton(
        enabled=!busy,
        onClick={loadHome()},
        modifier=Modifier.fillMaxWidth()
    ){
        Text(t("Refresh dashboard","রিফ্রেশ"),fontSize=12.sp)
    }
}
}

"Methods","AddMoney"->{
    Row(
        modifier=Modifier.fillMaxWidth(),
        verticalAlignment=Alignment.CenterVertically
    ){
        Text(
            t(if(page=="Methods") "Payment Methods" else "Add Money",
            if(page=="Methods") "পেমেন্ট পদ্ধতি" else "অ্যাড মানি"),
            fontSize=24.sp,
            fontWeight=FontWeight.Bold,
            color=Navy,
            modifier=Modifier.weight(1f)
        )
        Text("Preview Mode",fontSize=10.sp,color=Ink)
    }

    Text(t("Select Payment Method","পেমেন্ট পদ্ধতি নির্বাচন করুন"),
        fontSize=13.sp,fontWeight=FontWeight.Bold)

    if(methods.length()==0){
        Empty(t("Payment methods unavailable","পেমেন্ট পদ্ধতি অনুপলব্ধ"))
    }

    val items=(0 until methods.length()).map{methods.getJSONObject(it)}

    items.chunked(3).forEach{group->
        Row(
            modifier=Modifier.fillMaxWidth(),
            horizontalArrangement=Arrangement.spacedBy(6.dp)
        ){
            group.forEach{m->
                val id=m.optString("id")
                val enabled=m.optBoolean("staging_enabled",false) && (0 until devAccounts.length()).any { devAccounts.getJSONObject(it).optString("payment_method_id")==id }
                val active=selected==id

                Surface(
                    modifier=Modifier.weight(1f).clickable(
        enabled=page=="AddMoney"&&enabled&&!busy
    ){selected=id},
                    shape=RoundedCornerShape(12.dp),
                    color=if(active) Mist else Color.White,
                    tonalElevation=1.dp
                ){
                    Column(
                        modifier=Modifier.padding(4.dp),
                        horizontalAlignment=Alignment.CenterHorizontally
                    ){
                        Box(Modifier.size(28.dp)){NeutralMark(
                            m.optString("name"),
                            m.optString("logo_url").takeIf{it.startsWith("https://")},
                            "uae:"+id
                        )}
                        Text(
                            m.optString("name"),
                            fontSize=11.sp,
                            fontWeight=FontWeight.Bold
                        )
                        if(page=="AddMoney"){
                            Text(if(active) "Selected ✓" else "Select",fontSize=10.sp,color=Emerald)
                        }
                        Text(
                            if(enabled) "Preview" else "Unavailable",
                            fontSize=10.sp,color=Ink
                        )
                    }
                }
            }
            repeat(3-group.size){
                Spacer(Modifier.weight(1f))
            }
        }
    }

    if(page=="AddMoney"){

val account=(0 until devAccounts.length())
    .map{devAccounts.getJSONObject(it)}
    .firstOrNull{it.optString("payment_method_id")==selected}

if(selected.isNotBlank()){
    Surface(
        modifier=Modifier.fillMaxWidth(),
        shape=RoundedCornerShape(10.dp),
        color=Mist
    ){
        Row(
            modifier=Modifier.padding(8.dp),
            verticalAlignment=Alignment.CenterVertically
        ){
            Column(
                modifier=Modifier.weight(1f),
                verticalArrangement=Arrangement.spacedBy(3.dp)
            ){
                Text("Company Account",fontSize=13.sp,
                    fontWeight=FontWeight.Bold)
                Text("Account Name",fontSize=10.sp,color=Ink)
                Text(account?.optString("label")
                     ?.replaceFirst(Regex("(?i)^TEST\\s*-\\s*"), "")
                    ?.takeIf{it.isNotBlank()&&it!="null"}
                    ?: "Not configured",fontSize=12.sp)
                Text("Account Reference",fontSize=10.sp,color=Ink)
                Text(account?.optString("test_reference")
                    ?.takeIf{it.isNotBlank()&&it!="null"}
                    ?.replaceFirst("TEST-","GM-")
                    ?: "Not configured",fontSize=12.sp)


                val sampleNumber=account?.optString("sample_account_number").orEmpty()
                val validNumber=Regex("^GM-[0-9]{6,20}$").matches(sampleNumber)

                Text("Preview Account Number",fontSize=10.sp)
                Text(
                    if(validNumber) {
    val digits = sampleNumber.removePrefix("GM-")
    if(Regex("^9715[0-9]{8}$").matches(digits))
        "Sample: +$digits"
    else sampleNumber
} else "Not configured",
                    fontSize=13.sp,
                    fontWeight=FontWeight.Bold
                )

                if(validNumber){
                    val numberClipboard=LocalClipboardManager.current
                    TextButton(onClick={
                        numberClipboard.setText(AnnotatedString(sampleNumber))
                    }){
                        Text("Copy Account Number",fontSize=11.sp)
                    }
                }
                val copyRef=account?.optString("test_reference").orEmpty()
                if(Regex("^TEST-[A-Z0-9-]{3,60}$").matches(copyRef)){
                    TextButton(onClick={
                        clipboard.setText(AnnotatedString(copyRef))
                    }){
                        Text("Copy Reference",fontSize=11.sp)
                    }
                }
            }
            Column(
                modifier=Modifier.width(76.dp),
                horizontalAlignment=Alignment.CenterHorizontally
            ){
                Text("Preview QR",fontSize=11.sp,
                    fontWeight=FontWeight.Bold)

                val ref=account?.optString("test_reference").orEmpty()
                val qrEnabled=account?.optBoolean("sample_qr_enabled",false)==true
                val validRef=Regex("^TEST-[A-Z0-9-]{3,60}$").matches(ref)

                if(qrEnabled&&validRef){
                    val qrBitmap=remember(ref){
                        runCatching{
                            val matrix=com.google.zxing.qrcode.QRCodeWriter().encode(
                                "GMU-PREVIEW:"+ref,
                                com.google.zxing.BarcodeFormat.QR_CODE,
                                256,256
                            )
                            val bitmap=android.graphics.Bitmap.createBitmap(
                                256,256,android.graphics.Bitmap.Config.ARGB_8888
                            )
                            for(y in 0 until 256){
                                for(x in 0 until 256){
                                    bitmap.setPixel(x,y,
                                        if(matrix[x,y]) android.graphics.Color.BLACK
                                        else android.graphics.Color.WHITE)
                                }
                            }
                            bitmap.asImageBitmap()
                        }.getOrNull()
                    }
                    if(qrBitmap!=null){
                        androidx.compose.foundation.Image(
                            bitmap=qrBitmap,
                            contentDescription="Sample QR - Not for payment",
                            modifier=Modifier.size(76.dp)
                        )
                        Text("Preview Only",fontSize=9.sp,color=Ink)
                    }else{
                        Text("Unavailable",fontSize=10.sp,color=Ink)
                    }
                }else{
                    Text("Unavailable",fontSize=10.sp,color=Ink)
                }
            }
        }
    }
}


        Field(amount,{amount=it.take(12)},
            t("Amount (AED)","AED পরিমাণ"),
            !busy,KeyboardType.Decimal)


        val context=androidx.compose.ui.platform.LocalContext.current

        var receiptUri by remember(key,selected){
            mutableStateOf<android.net.Uri?>(null)
        }

        var receiptError by remember(key,selected){
            mutableStateOf("")
        }

        val receiptPicker=rememberLauncherForActivityResult(
            contract=ActivityResultContracts.GetContent()
        ){ uri ->
            if(uri!=null){
                receiptUri=null
                receiptError=""
                try{
                    val resolver=context.contentResolver
                    val mime=resolver.getType(uri)
                    if(mime !in listOf("image/jpeg","image/png","image/webp")){
                        receiptError="Select JPG, PNG or WEBP only"
                    }else{
                        val size=resolver.openAssetFileDescriptor(uri,"r")?.use{
                            it.length
                        } ?: -1L
                        if(size<=0L || size>5L*1024*1024){
                            receiptError="Image must be 5 MB or smaller"
                        }else{
                            receiptUri=uri
                        }
                    }
                }catch(e:Exception){
                    receiptError="Unable to open image"
                }
            }
        }

        Text("Upload Receipt Photo",
            fontWeight=FontWeight.Bold)

        Text("Sample images only",
            fontSize=11.sp,color=Ink)

        OutlinedButton(
            onClick={receiptPicker.launch("image/*")},
            enabled=!busy&&selected.isNotBlank(),
            modifier=Modifier.fillMaxWidth()
        ){
            Text(if(receiptUri==null)
                "Select from Gallery"
                else "Change Photo")
        }

        Text("Test receipts only — no real payment receipts",
            fontSize=10.sp,color=Ink)

        if(receiptError.isNotBlank()){
            Text(receiptError,color=MaterialTheme.colorScheme.error)
        }

        if(receiptUri!=null){
            Panel{
                Text("Receipt Preview",
                    fontWeight=FontWeight.Bold)

                AsyncImage(
                    model=receiptUri,
                    contentDescription="Sample receipt photo",
                    modifier=Modifier.fillMaxWidth().height(180.dp)
                )

                TextButton(
                    enabled=!busy,
                    onClick={receiptUri=null}
                ){
                    Text("Remove Photo")
                }

                Text("Receipt Preview",
                    fontSize=10.sp,color=Ink)
            }
        }

        val receiptSelected=receiptUri!=null

        Primary(
            t("Submit Request","অনুরোধ জমা দিন"),
            !busy&&selected.isNotBlank()&&account!=null&&validAmount(amount)&&receiptSelected
        ){
            val payload=JSONObject()
                .put("amountAed",amount)
                .put("paymentMethodId",selected)
                .put("receiptFixtureKey","synthetic:$key")

                .put("idempotencyKey","deposit-$key")

            val chosenReceipt = receiptUri
 call({
   val uri = chosenReceipt
     ?: error("Select receipt photo")

   val bytes = context.contentResolver
     .openInputStream(uri)?.use { input ->
       val out = java.io.ByteArrayOutputStream()
       val buffer = ByteArray(1024)
       while (true) {
         val count = input.read(buffer)
         if (count < 0) break
         if (out.size() + count > 5 * 1024 * 1024)
           error("Receipt image too large")
         out.write(buffer, 0, count)
       }
       out.toByteArray()
     } ?: error("Unable to open receipt image")

   payload.put(
     "receiptImage",
     android.util.Base64.encodeToString(
       bytes, android.util.Base64.NO_WRAP
     )
   )

   api.request(
     "deposit-requests/gallery",
     "POST",
     payload
   )
 }){
                amount=""
                selected=""
                historyKind="deposit-requests"
                navigate("History")
            }
        }

        Text(
            "Simulation only",
            fontSize=10.sp,
            color=Ink
        )
    }

    TextButton(
        enabled=!busy,
        onClick={navigate(page)}
    ){
        Text("Refresh Methods")
    }
}
"SendMoney"->{
                                Heading(t("Send Money","অর্থ পাঠান"),t("Create a staging request. No funds will move.","স্টেজিং অনুরোধ করুন। কোনো অর্থ পাঠানো হবে না।"))
                                if(rows.length()==0)Empty(t("Add a beneficiary to begin.","প্রথমে প্রাপক যোগ করুন।"))
                                for(i in 0 until rows.length()){val row=rows.getJSONObject(i);Panel{Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=selected==row.optString("id"),enabled=!busy,onClick={selected=row.getString("id")});val providerName=row.optString("provider")
val providerConfig=(0 until providerRates.length())
    .map{providerRates.getJSONObject(it)}
    .firstOrNull{it.optString("provider")==providerName}

NeutralMark(
    providerName,
    providerConfig?.optString("logo_url")
        ?.takeIf{it.startsWith("https://")}
)
Spacer(Modifier.width(12.dp))
Column{Text(row.optString("name"),fontWeight=FontWeight.Bold);Text(row.optString("provider"),color=Ink);Text("Account Number: "+row.optString("account","—"),color=Ink)}}}}
                                TextButton(enabled=!busy,onClick={navigate("Beneficiaries")}){Text(t("Manage beneficiaries","প্রাপক পরিচালনা"))}
                                Field(amount,{amount=it.take(12)},t("Amount in AED","AED পরিমাণ"),!busy,KeyboardType.Decimal)
                                val selectedProvider=(0 until rows.length())
    .map{rows.getJSONObject(it)}
    .firstOrNull{it.optString("id")==selected}
    ?.optString("provider")

val pricing=(0 until providerRates.length())
    .map{providerRates.getJSONObject(it)}
    .firstOrNull{it.optString("provider")==selectedProvider}

val exchangeRate=pricing?.optString("rate")?.toBigDecimalOrNull()
val transferFee=pricing?.optString("fee_aed")?.toBigDecimalOrNull()
val minimum=pricing?.optString("min_aed")?.toBigDecimalOrNull()
val maximum=pricing?.optString("max_aed")?.toBigDecimalOrNull()
val sendAmount=amount.toBigDecimalOrNull()

val rateReady=pricing?.optBoolean("enabled",false)==true &&
    exchangeRate!=null && exchangeRate.signum()>0 &&
    transferFee!=null && minimum!=null && maximum!=null

val providerAmountValid=rateReady &&
    sendAmount!=null && minimum!=null && maximum!=null &&
    sendAmount>=minimum && sendAmount<=maximum

Panel{
    Text(t("Provider exchange rate","প্রোভাইডার বিনিময় হার"),fontWeight=FontWeight.Bold)

    if(rateReady && exchangeRate!=null && transferFee!=null){
        Text("1 AED = "+exchangeRate.stripTrailingZeros().toPlainString()+" BDT")
        Text(t("Transfer fee: ","ট্রান্সফার ফি: ")+transferFee.toPlainString()+" AED")
        Text("Min: "+minimum+" / Max: "+maximum+" AED")

        if(providerAmountValid && sendAmount!=null){
            val receive=sendAmount.multiply(exchangeRate)
                .setScale(2,java.math.RoundingMode.HALF_UP)

            Text(t("Receiver gets","প্রাপক পাবেন"),color=Ink)
            Text(receive.toPlainString()+" BDT",fontSize=28.sp,color=Emerald,fontWeight=FontWeight.Bold)

            Text(t("Total cost: ","মোট খরচ: ")+
                sendAmount.add(transferFee).setScale(2,java.math.RoundingMode.HALF_UP).toPlainString()+" AED")
        }else{
            Text(t("Enter an amount within provider limits","নির্ধারিত সীমার মধ্যে পরিমাণ লিখুন"))
        }
    }else{
        Text(t("Provider rate unavailable","প্রোভাইডার রেট পাওয়া যাচ্ছে না"))
    }

    Text(t("Estimated staging quote only","শুধু পরীক্ষামূলক আনুমানিক হিসাব"),fontSize=11.sp)
}

Primary(t("Submit staging request","স্টেজিং অনুরোধ জমা দিন"),!busy&&selected.isNotBlank()&&validAmount(amount)&&providerAmountValid){
                                    val payload=JSONObject().put("amountAed",amount).put("beneficiaryId",selected).put("idempotencyKey","synthetic:$key")
                                    call({api.request("send-money-requests","POST",payload)}){amount="";selected="";historyKind="send-money-requests";navigate("History")}
                                }
                            }
                            "History"->{
    Text(t("Transaction History","লেনদেনের ইতিহাস"),
        fontSize=19.sp,fontWeight=FontWeight.Bold)

    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
        listOf(
            "deposit-requests" to t("Add Money","অর্থ যোগ"),
            "send-money-requests" to t("Send Money","অর্থ পাঠান")
        ).forEach{(route,label)->
            FilterChip(
                selected=historyKind==route,
                onClick={
                    if(!busy){
                        historyKind=route
                        navigate("History")
                    }
                },
                label={Text(label,fontSize=12.sp)}
            )
        }
    }

    if(rows.length()==0)
        Empty(t("No requests to show.","কোনো অনুরোধ নেই।"))

    for(i in 0 until rows.length()){
        val row=rows.getJSONObject(i)

        fun value(k:String):String =
            row.optString(k,"").takeIf{
                it.isNotBlank()&&it!="null"
            } ?: "Unavailable"

        var expanded by remember(row.optString("id")){
            mutableStateOf(false)
        }

        Surface(
            modifier=Modifier.fillMaxWidth(),
            shape=RoundedCornerShape(12.dp),
            color=Color.White
        ){
            Column(
                Modifier.padding(10.dp),
                verticalArrangement=Arrangement.spacedBy(4.dp)
            ){
                Row(verticalAlignment=Alignment.CenterVertically){
                    Text(value("amount_aed")+" AED",
                        fontSize=18.sp,
                        fontWeight=FontWeight.Bold)
                    Spacer(Modifier.weight(1f))
                    Text(
                        PremiumCatalog.statusLabel(
                            row.optString("status"),bn
                        ),
                        fontSize=11.sp,color=Emerald
                    )
                }

                val transactionTime = runCatching {
                    java.time.OffsetDateTime.parse(
                        value("created_at")
                    ).atZoneSameInstant(
                        java.time.ZoneId.of("Asia/Dubai")
                    )
                }.getOrNull()

                Text(
                    "Transaction Date: " +
                    (transactionTime?.format(
                        java.time.format.DateTimeFormatter.ofPattern(
                            "dd MMM yyyy", java.util.Locale.ENGLISH
                        )
                    ) ?: "Unavailable"),
                    fontSize=12.sp,color=Ink
                )

                Text(
                    "Transaction Time: " +
                    (transactionTime?.format(
                        java.time.format.DateTimeFormatter.ofPattern(
                            "hh:mm:ss a", java.util.Locale.ENGLISH
                        )
                    )?.plus(" (UAE)") ?: "Unavailable"),
                    fontSize=12.sp,color=Ink
                )

                if(historyKind=="send-money-requests"){
                    val providerName=value("provider_snapshot")
                    val config=(0 until providerRates.length())
                        .map{providerRates.getJSONObject(it)}
                        .firstOrNull{
                            it.optString("provider")==providerName
                        }

                    Row(verticalAlignment=Alignment.CenterVertically){
                        if(providerName!="Unavailable"){
                            Box(Modifier.size(28.dp)){
                                NeutralMark(providerName,
                                    config?.optString("logo_url")
                                        ?.takeIf{it.startsWith("https://")})
                            }
                        }

                        Text(providerName,fontSize=12.sp,
                            fontWeight=FontWeight.Bold)

                        Spacer(Modifier.weight(1f))

                        if(!row.isNull("receiver_bdt")){
                            Text(value("receiver_bdt")+" BDT",
                                fontSize=17.sp,color=Emerald,
                                fontWeight=FontWeight.Bold)
                        }
                    }

                    Text("Receiver Name: "+value("receiver_name_snapshot"),
                        fontSize=12.sp)

                    Text("Receiver Number: "+value("receiver_account_snapshot"),
                        fontSize=12.sp)

                    if(!row.isNull("receiver_bank_snapshot"))
                        Text("Bank: "+value("receiver_bank_snapshot"),
                            fontSize=11.sp)

                    val rate=value("rate_snapshot")
                        .toBigDecimalOrNull()

                    Text(
                        if(rate!=null)
                            "Rate: "+rate.stripTrailingZeros().toPlainString()+" BDT"
                        else "Saved rate unavailable",
                        fontSize=11.sp,color=Ink
                    )

                    Text("Fee: "+value("fee_aed_snapshot")+" AED",
                        fontSize=11.sp,color=Ink)
                }

                if(!row.isNull("transaction_reference")&&
                    row.optString("transaction_reference").isNotBlank()){
                    val trx=row.getString("transaction_reference")

                    Row(verticalAlignment=Alignment.CenterVertically){
                        Text("Transaction ID: "+trx,
                            modifier=Modifier.weight(1f),
                            fontSize=11.sp,
                            fontWeight=FontWeight.Bold)

                        TextButton(onClick={
                            clipboard.setText(AnnotatedString(trx))
                            notice="Transaction ID copied"
                        }){
                            Text("Copy",fontSize=11.sp)
                        }
                    }
                }

                TextButton(onClick={expanded=!expanded}){
                    Text(if(expanded)"Hide Details" else "View Details",
                        fontSize=11.sp)
                }

                if(expanded){
                    Text("Request ID: "+value("id"),fontSize=10.sp)
                    Text("Last updated: "+value("updated_at"),fontSize=10.sp)
                }

                Text("Simulation only",
                    fontSize=10.sp,color=Ink)
            }
        }
    }

    OutlinedButton(
        enabled=!busy,
        onClick={navigate("History")},
        modifier=Modifier.fillMaxWidth()
    ){
        Text("Refresh History",fontSize=12.sp)
    }
}
"Beneficiaries"->{
                                Heading(t("People who matter","আপনজনেরা"),t("Manage your Bangladesh recipients.","বাংলাদেশের প্রাপক পরিচালনা করুন।"))
                                Panel{
                                    PremiumCatalog.beneficiaryProviders.forEach{value->Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=provider==value,enabled=!busy,onClick={provider=value});val config=(0 until providerRates.length())
    .map{providerRates.getJSONObject(it)}
    .firstOrNull{it.optString("provider")==value}

NeutralMark(
    value,
    config?.optString("logo_url")
        ?.takeIf{it.startsWith("https://")}
)
Spacer(Modifier.width(10.dp))
Text(value)}}
                                    Field(name,{name=it},t("Recipient name","প্রাপকের নাম"),!busy)
                                    Field(account,{account=it.take(40)},t("Account number • test data only","অ্যাকাউন্ট নম্বর • শুধু পরীক্ষার তথ্য"),!busy)
                                    if(provider=="Bank"){
                                        Text(t("Available Bangladesh banks","বাংলাদেশের উপলব্ধ ব্যাংক"),fontWeight=FontWeight.Bold)
                                        if(banks.length()==0)Text(t("No banks configured by Admin.","অ্যাডমিন কোনো ব্যাংক কনফিগার করেননি।"),color=Ink)
                                        for(i in 0 until banks.length()){val b=banks.getJSONObject(i);Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=bank==b.optString("name"),enabled=!busy,onClick={bank=b.getString("name")});Text(b.optString("name"))}}
                                    }
                                    Primary(t("Save beneficiary","প্রাপক সংরক্ষণ"),!busy&&name.isNotBlank()&&account.length>=6&&(provider!="Bank"||bank.isNotBlank())){
                                        val payload=JSONObject().put("name",name).put("account",account).put("provider",provider).put("bank",bank)
                                        call({api.request("beneficiaries","POST",payload)}){navigate("Beneficiaries")}
                                    }
                                }
                                for(i in 0 until rows.length()){val row=rows.getJSONObject(i);Panel{
val providerName=row.optString("provider")
val config=(0 until providerRates.length())
    .map{providerRates.getJSONObject(it)}
    .firstOrNull{it.optString("provider")==providerName}

NeutralMark(
    providerName,
    config?.optString("logo_url")
        ?.takeIf{it.startsWith("https://")}
)
Text(row.optString("name"),fontWeight=FontWeight.Bold);Text(row.optString("provider"),color=Ink);Text("Account Number: "+row.optString("account","—"),color=Ink);Primary(t("Send Money","অর্থ পাঠান"),!busy){
    val recipientId=row.getString("id")
    navigate("SendMoney")
    selected=recipientId
}
TextButton(enabled=!busy,onClick={call({api.request("beneficiaries/"+row.getString("id"),"DELETE")}){navigate("Beneficiaries")}}){Text(t("Remove beneficiary","প্রাপক মুছুন"))}}}
                            }

"Support"->{
    var supportSection by remember {
        mutableStateOf("Chat")
    }

    Text("Premier Customer Support",
        fontSize=16.sp,
        color=Navy,
        fontWeight=FontWeight.Bold)

    listOf(
        listOf("Chat" to "Chatbot & Live Chat",
               "Community" to "UAE Community"),
        listOf("Tickets" to "Support Tickets",
               "Care" to "Customer Care")
    ).forEach { group ->
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement=Arrangement.spacedBy(4.dp)
        ){
            group.forEach { item ->
                OutlinedButton(
                    modifier=Modifier.weight(1f),
                    enabled=!busy,
                    contentPadding=PaddingValues(4.dp),
                    onClick={supportSection=item.first}
                ){
                    Text(item.second,fontSize=11.sp,
                        color=if(supportSection==item.first)
                            Emerald else Navy)
                }
            }
        }
    }

    when(supportSection){
        "Chat"->{
            com.globalmoney.uae.demo.supportchat.SupportChatScreen(
                api=api,bn=bn,
                onSessionExpired={clear()}
            )
        }
        "Community"->{
            com.globalmoney.uae.demo.community.CommunityScreen(
                api=api,bn=bn,
                onSessionExpired={clear()}
            )
        }
        "Care"->{
            Panel{
                Text("Customer Care Officer",
                    fontSize=12.sp,
                    fontWeight=FontWeight.Bold)
                Text(
                    if(customerInfo.isNull("customer_care_name"))
                        "Not assigned"
                    else customerInfo.optString(
                        "customer_care_name","Not assigned"),
                    fontSize=12.sp
                )
            }
        }
        "Tickets"->{
Heading(t("We're here for you.","আমরা আপনার পাশে।"),t("Never share passwords, banking details or identity documents.","পাসওয়ার্ড, ব্যাংকের তথ্য বা পরিচয়পত্র দেবেন না।"))
                                if(ticket.isBlank()){
                                    Panel{Field(subject,{subject=it},t("Subject","বিষয়"),!busy);Field(message,{message=it},t("How can we help?","কীভাবে সাহায্য করতে পারি?"),!busy)
                                    Primary(t("Send message","বার্তা পাঠান"),!busy&&subject.isNotBlank()&&message.isNotBlank()){
                                        val payload=JSONObject().put("subject",subject).put("message",message);call({api.request("support","POST",payload)}){subject="";message="";navigate("Support")}
                                    }}
                                    for(i in 0 until rows.length()){val row=rows.getJSONObject(i);Panel{Text(row.optString("subject"),fontWeight=FontWeight.Bold);Text(row.optString("status"),color=Ink);TextButton(enabled=!busy,onClick={ticket=row.getString("id");rows=JSONArray();call({api.request("support/$ticket/replies")}){rows=JSONArray(it)}}){Text(t("Open conversation","কথোপকথন খুলুন"))}}}
                                }else{
                                    for(i in 0 until rows.length()){val row=rows.getJSONObject(i);Panel{Text(if(row.optString("role")=="admin")t("Support team","সহায়তা দল") else t("You","আপনি"),color=Emerald,fontWeight=FontWeight.Bold);Text(row.optString("message"))}}
                                    Field(message,{message=it},t("Reply","উত্তর"),!busy)
                                    Primary(t("Send reply","উত্তর পাঠান"),!busy&&message.isNotBlank()){val payload=JSONObject().put("message",message);call({api.request("support/$ticket/replies","POST",payload);api.request("support/$ticket/replies")}){rows=JSONArray(it);message=""}}
                                    TextButton(onClick={navigate("Support")},enabled=!busy){Text(t("All tickets","সব টিকিট"))}
                                }

        }
    }
}
"SampleKyc"->{
                                Heading(t("Identity Verification Preview","নমুনা KYC"),t("Built-in samples only. No photos, files or real identity data.","শুধু নমুনা। ছবি, ফাইল বা প্রকৃত পরিচয়ের তথ্য নয়।"))
                                Text(devState.optJSONObject("kyc")?.optString("status")?:t("No sample submitted","কোনো নমুনা জমা হয়নি"))
                                listOf("SAMPLE-UAE-ID","SAMPLE-PASSPORT").forEach{fixture->OutlinedButton(enabled=!busy,onClick={val b=JSONObject().put("fixture",fixture);call({api.request("dev/kyc","POST",b);api.request("dev/account")}){devState=JSONObject(it)}}){Text(fixture)}}
                                Text(t("Admin sample verification never verifies a real identity.","অ্যাডমিনের নমুনা যাচাই প্রকৃত পরিচয় যাচাই নয়।"),color=Ink)
                            }
                            "Profile"->{
    Text("Premier Profile",fontSize=20.sp,
        fontWeight=FontWeight.Bold)

    val photoContext=androidx.compose.ui.platform.LocalContext.current
val photoPrefs=photoContext.getSharedPreferences(
    "customer_profile_photos",0)
val photoAccount=customerInfo.optString("id","")
var profilePhoto by remember(photoAccount){
    mutableStateOf<android.net.Uri?>(
        if(photoAccount.isBlank()) null
        else photoPrefs.getString(photoAccount,null)
            ?.let{android.net.Uri.parse(it)}
    )
}

    val photoPicker=rememberLauncherForActivityResult(
        contract=ActivityResultContracts.OpenDocument()
    ){uri->
        if(uri!=null && photoAccount.isNotBlank()){
        try{
            photoContext.contentResolver.takePersistableUriPermission(
                uri,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            photoPrefs.edit()
                .putString(photoAccount,uri.toString()).apply()
            profilePhoto=uri
            notice="Profile picture saved on this device."
        }catch(e:Exception){
            notice="Unable to save profile picture."
        }
    }
    }

    Column(
        modifier=Modifier.fillMaxWidth(),
        horizontalAlignment=Alignment.CenterHorizontally,
        verticalArrangement=Arrangement.spacedBy(1.dp)
    ){
        Surface(
            modifier=Modifier.size(76.dp),
            shape=CircleShape,
            color=Gold
        ){
            Box(contentAlignment=Alignment.Center){
                if(profilePhoto!=null){
                    AsyncImage(
                        model=profilePhoto,
                        contentDescription="Profile picture",
                        modifier=Modifier.fillMaxSize(),
                        contentScale=androidx.compose.ui.layout.ContentScale.Crop
                    )
                }else{
                    Text(
                        name.take(2).uppercase(),
                        fontSize=26.sp,
                        fontWeight=FontWeight.Bold,
                        color=Navy
                    )
                }
            }
        }

        TextButton(
            enabled=!busy,
            onClick={photoPicker.launch(arrayOf("image/*"))}
        ){
            Text(
                if(profilePhoto==null)
                    "Select Profile Picture"
                else "Change Picture",
                fontSize=12.sp
            )
        }

        if(profilePhoto!=null){
            TextButton(onClick={
        photoPrefs.edit().remove(photoAccount).apply()
        profilePhoto=null
        notice="Profile picture removed."
    }){
                Text("Remove Picture",fontSize=11.sp)
            }
        }

        Text(name,fontSize=19.sp,
            fontWeight=FontWeight.Bold)

        Text(if(customerInfo.isNull("uae_mobile")) "—"
                    else customerInfo.optString("uae_mobile","—"),
                    fontSize=12.sp,color=Ink)

                Panel{
    val previewKycStatus = customerInfo.optString(
        "preview_kyc_status","unavailable")

    Surface(
        shape=RoundedCornerShape(20.dp),
        color=if(previewKycStatus=="sample_verified")
            Color(0xFFE3F4E9)
        else Color(0xFFFFF3D8)
    ){
        Text(
            when(previewKycStatus){
                "sample_verified" -> "Verified - Preview"
                "sample_under_review" -> "Verification Pending"
                "sample_rejected" -> "Verification Rejected"
                "unverified" -> "Unverified"
                else -> "Verification Unavailable"
            },
            modifier=Modifier.padding(
                horizontal=12.dp,vertical=6.dp),
            color=if(previewKycStatus=="sample_verified")
                Emerald else Navy,
            fontWeight=FontWeight.Bold,
            fontSize=11.sp
        )
    }

    Text("PERSONAL & ACCOUNT INFORMATION",color=Emerald,
        fontWeight=FontWeight.Bold)

Row(
    modifier=Modifier.fillMaxWidth(),
    verticalAlignment=Alignment.CenterVertically
){
    val fullId=customerInfo.optString("id","—")
    Column(Modifier.weight(1f)){
        Text("Account ID",fontSize=12.sp,color=Ink)
        Text(
            fullId.take(8)+(if(fullId.length>8)"..." else ""),
            fontSize=12.sp,
            fontWeight=FontWeight.Bold,
            color=Navy
        )
    }
    OutlinedButton(
        enabled=fullId!="—",
        onClick={
            clipboard.setText(AnnotatedString(fullId))
        }
    ){
        Text("Copy ID",fontSize=12.sp)
    }
}

    Text("Account Status: "+customerInfo.optString("status","—"),color=Emerald,fontWeight=FontWeight.Bold)
    Text("Email Address: "+
        customerInfo.optString("email","")
            .takeIf{it.isNotBlank() && it!="null" && !it.endsWith(".invalid")}
            .orEmpty().ifBlank{"Not added"},color=Ink)
    Text("Customer Care Officer: "+
        if(customerInfo.isNull("customer_care_name"))
            "Not assigned"
        else customerInfo.optString("customer_care_name"))
}



        Text("PREMIER • VERSION 2.6.4",
            fontSize=10.sp,color=Ink)
    }


Text("ACCOUNT MANAGEMENT",
        color=Emerald,
        fontSize=11.sp,
        fontWeight=FontWeight.ExtraBold)

var profileMenu by remember { mutableStateOf("") }

OutlinedButton(
    onClick={
        profileMenu=if(profileMenu=="edit") "" else "edit"
    },
    modifier=Modifier.fillMaxWidth()
){
    Text("Edit Personal Information",fontSize=13.sp,fontWeight=FontWeight.Bold,color=Navy)
}

if(profileMenu=="edit"){
Panel{Text("Edit Profile",fontWeight=FontWeight.Bold);CompactField(name,{name=it},t("Full name","পুরো নাম"),!busy);Primary(t("Save profile","প্রোফাইল সংরক্ষণ"),!busy&&name.isNotBlank()){val payload=JSONObject().put("name",name);call({
    api.request("me","PATCH",payload)
    api.request("me")
}){
    customerInfo=JSONObject(it)
    name=customerInfo.getString("name")
    notice=t("Profile updated.","প্রোফাইল আপডেট হয়েছে।")
}}}
}

Text("SECURITY & LOGIN",
    color=Emerald,
    fontSize=11.sp,
    fontWeight=FontWeight.ExtraBold)

OutlinedButton(
    onClick={
        profileMenu=if(profileMenu=="security") "" else "security"
    },
    modifier=Modifier.fillMaxWidth()
){
    Text("Change Password / Security",fontSize=13.sp,fontWeight=FontWeight.Bold,color=Navy)
}

if(profileMenu=="security"){
Panel{
    var currentPass by remember { mutableStateOf("") }
    var newPass by remember { mutableStateOf("") }
    var confirmPass by remember { mutableStateOf("") }

    Text("Change Password",
        fontWeight=FontWeight.Bold)

    CompactField(
    currentPass,{currentPass=it.take(128)},
    label="Current Password",
    enabled=!busy,
    visualTransformation=PasswordVisualTransformation()
)

    CompactField(
    newPass,{newPass=it.take(128)},
    label="New Password (Minimum 12)",
    enabled=!busy,
    visualTransformation=PasswordVisualTransformation()
)

    CompactField(
    confirmPass,{confirmPass=it.take(128)},
    label="Confirm New Password",
    enabled=!busy,
    visualTransformation=PasswordVisualTransformation()
)

    Primary("Update Password",
        !busy && currentPass.isNotBlank() &&
        newPass.length>=12 &&
        newPass==confirmPass &&
        currentPass!=newPass
    ){
        val payload=JSONObject()
            .put("currentPassword",currentPass)
            .put("newPassword",newPass)
            .put("confirmPassword",confirmPass)

        call({
            api.request("me/password","POST",payload)
        }){
            currentPass=""
            newPass=""
            confirmPass=""
            clear()
            notice="Password updated. Please sign in again."
        }
    }
}
}

Text("IDENTITY VERIFICATION",
    color=Emerald,
    fontSize=11.sp,
    fontWeight=FontWeight.ExtraBold)

OutlinedButton(onClick={page="SampleKyc"},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(t("Identity Verification Preview","নমুনা KYC খুলুন"))}
                                Panel{Text(t("Identity verification","পরিচয় যাচাই"),fontWeight=FontWeight.Bold);Text(t("Unavailable. No identity documents are accepted.","অনুপলব্ধ। কোনো পরিচয়পত্র গ্রহণ করা হয় না।"),color=Ink)}
                                OutlinedButton(enabled=!busy,onClick={call({api.request("auth/logout","POST",JSONObject())}){clear()}},modifier=Modifier.fillMaxWidth()){Text(t("Sign out","লগআউট"))}
                            }
                        }
                    }
                    Surface(shape=RoundedCornerShape(12.dp),color=Color(0xFFE7EEE8)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                        Text(t("VERSION ${BuildConfig.VERSION_NAME} • STAGING","ভার্সন ${BuildConfig.VERSION_NAME} • স্টেজিং"),fontSize=10.sp,fontWeight=FontWeight.ExtraBold,color=Emerald,letterSpacing=1.sp)
                        Text(t("Private Pilot. Payment Gateway Awaiting Activation. Simulated services only.","পেমেন্ট গেটওয়ে: সক্রিয়করণের অপেক্ষায়। শুধু পরীক্ষামূলক সেবা।"),fontSize=11.sp,color=Ink,lineHeight=17.sp)
                    }}
                    Spacer(Modifier.height(6.dp))
                }
            }
        }
    }
}

}

internal fun validAmount(value:String)=value.matches(Regex("[0-9]{1,6}(\\.[0-9]{1,2})?"))&&(value.toBigDecimalOrNull()?.let{it>=java.math.BigDecimal("0.01")&&it<=java.math.BigDecimal("100000")}?:false)
@Composable private fun Monogram(size:Int){Box(Modifier.size(size.dp).background(Gold,RoundedCornerShape((size/3).dp)),contentAlignment=Alignment.Center){Text("GM",fontSize=(size/2.8).sp,fontWeight=FontWeight.Black,color=Navy)}}
@Composable private fun Badge(text:String){Surface(color=Color(0xFF214336),shape=RoundedCornerShape(30.dp)){Text(text,Modifier.padding(horizontal=12.dp,vertical=7.dp),color=Gold,fontSize=10.sp,fontWeight=FontWeight.Bold,letterSpacing=1.sp)}}
@Composable private fun NeutralMark(
    name:String,
    logo:String?=null,
    catalogKey:String?=null
){
    val key=catalogKey ?: when(name.lowercase()){
        "bkash"->"bd:bKash"
        "nagad"->"bd:Nagad"
        "rocket"->"bd:Rocket"
        "upay"->"bd:Upay"
        "bank"->"bd:Bank"
        else->""
    }
    val bytes=LocalBankLogos.current[key]
    val model:Any?=remember(bytes,logo,key){
        if(bytes!=null){
            runCatching {
                val options=android.graphics.BitmapFactory.Options()
                options.inJustDecodeBounds=true
                android.graphics.BitmapFactory.decodeByteArray(
                    bytes,0,bytes.size,options
                )
                var sample=1
                while(maxOf(options.outWidth,options.outHeight)/sample>512){
                    sample*=2
                }
                options.inJustDecodeBounds=false
                options.inSampleSize=sample
                android.graphics.BitmapFactory.decodeByteArray(
                    bytes,0,bytes.size,options
                )
            }.getOrNull()
        }else if(key.isEmpty()) logo else null
    }
    Box(
        Modifier.size(40.dp).background(Mist,CircleShape),
        contentAlignment=Alignment.Center
    ){
        if(model!=null){
            AsyncImage(
                model=model,
                contentDescription=name+" logo",
                modifier=Modifier.matchParentSize(),
                contentScale=androidx.compose.ui.layout.ContentScale.Fit
            )
        }else{
            Text(name.take(2).uppercase(),
                color=Emerald,fontWeight=FontWeight.Bold)
        }
    }
}
@Composable private fun Heading(title:String,subtitle:String){Column(verticalArrangement=Arrangement.spacedBy(7.dp)){Text(title,fontSize=20.sp,lineHeight=26.sp,fontWeight=FontWeight.ExtraBold,color=Navy);Text(subtitle,color=Ink,lineHeight=21.sp,fontSize=13.sp)}}
@Composable private fun Panel(content:@Composable ColumnScope.()->Unit){Surface(shape=RoundedCornerShape(18.dp),color=Color.White,modifier=Modifier.fillMaxWidth(),tonalElevation=1.dp){Column(Modifier.padding(10.dp),verticalArrangement=Arrangement.spacedBy(6.dp),content=content)}}
@Composable private fun Primary(label:String,enabled:Boolean,onClick:()->Unit){Button(onClick=onClick,enabled=enabled,shape=RoundedCornerShape(12.dp),contentPadding=PaddingValues(10.dp),modifier=Modifier.fillMaxWidth()){Text(label,fontWeight=FontWeight.Bold)}}
@Composable private fun ActionTile(label:String,symbol:String,modifier:Modifier,enabled:Boolean,onClick:()->Unit){FilledTonalButton(onClick=onClick,enabled=enabled,modifier=modifier.height(96.dp),shape=RoundedCornerShape(18.dp),colors=ButtonDefaults.filledTonalButtonColors(containerColor=Color.White,contentColor=Emerald)){Column(horizontalAlignment=Alignment.CenterHorizontally){Text(symbol,fontSize=30.sp);Text(label,fontWeight=FontWeight.Bold)}}}
@Composable private fun Field(value:String,change:(String)->Unit,label:String,enabled:Boolean=true,type:KeyboardType=KeyboardType.Text){OutlinedTextField(value,{change(it.take(120))},label={Text(label)},singleLine=true,enabled=enabled,shape=RoundedCornerShape(12.dp),keyboardOptions=KeyboardOptions(keyboardType=type),modifier=Modifier.fillMaxWidth())}
@Composable private fun Empty(message:String){Panel{Text(message,color=Ink,modifier=Modifier.padding(vertical=20.dp))}}


@Composable
private fun CompactField(
    value:String,
    change:(String)->Unit,
    label:String,
    enabled:Boolean=true,
    type:KeyboardType=KeyboardType.Text,
    singleLine:Boolean=true,
    visualTransformation:androidx.compose.ui.text.input.VisualTransformation =
        androidx.compose.ui.text.input.VisualTransformation.None,
    trailingIcon:(@Composable ()->Unit)?=null,
    modifier:Modifier=Modifier.fillMaxWidth()
){
    Column(modifier,verticalArrangement=Arrangement.spacedBy(2.dp)){
        Text(label,fontSize=11.sp,color=Ink)
        Surface(
            shape=RoundedCornerShape(9.dp),
            color=Color.White,
            border=androidx.compose.foundation.BorderStroke(
                1.dp,Color(0xFFD5E2DB)
            )
        ){
            Row(
                Modifier.fillMaxWidth().heightIn(min=48.dp)
                    .padding(horizontal=10.dp),
                verticalAlignment=Alignment.CenterVertically
            ){
                androidx.compose.foundation.text.BasicTextField(
                    value=value,
                    onValueChange=change,
                    enabled=enabled,
                    singleLine=singleLine,
                    visualTransformation=visualTransformation,
                    keyboardOptions=KeyboardOptions(
                        keyboardType=if(type == KeyboardType.Password || visualTransformation is PasswordVisualTransformation) KeyboardType.Password else type
                    ),
                    textStyle=androidx.compose.ui.text.TextStyle(
                        color=Navy,fontSize=14.sp
                    ),
                    modifier=Modifier.weight(1f)
                )
                trailingIcon?.invoke()
            }
        }
    }
}


@Composable
private fun PremierField(
    value:String,
    change:(String)->Unit,
    label:String,
    enabled:Boolean=true,
    type:KeyboardType=KeyboardType.Text,
    singleLine:Boolean=true,
    visualTransformation:androidx.compose.ui.text.input.VisualTransformation =
        androidx.compose.ui.text.input.VisualTransformation.None,
    trailingIcon:(@Composable ()->Unit)?=null,
    modifier:Modifier=Modifier.fillMaxWidth()
){
    Column(modifier,verticalArrangement=Arrangement.spacedBy(2.dp)){
        Text(label,fontSize=11.sp,color=Ink)
        Surface(
            shape=RoundedCornerShape(9.dp),
            color=Color.White,
            border=androidx.compose.foundation.BorderStroke(
                1.dp,Color(0xFFD5E2DB)
            )
        ){
            Row(
                Modifier.fillMaxWidth().heightIn(min=44.dp)
                    .padding(horizontal=8.dp),
                verticalAlignment=Alignment.CenterVertically
            ){
                androidx.compose.foundation.text.BasicTextField(
                    value=value,
                    onValueChange=change,
                    enabled=enabled,
                    singleLine=singleLine,
                    visualTransformation=visualTransformation,
                    keyboardOptions=KeyboardOptions(
                        keyboardType=if(type == KeyboardType.Password || visualTransformation is PasswordVisualTransformation) KeyboardType.Password else type
                    ),
                    textStyle=androidx.compose.ui.text.TextStyle(
                        color=Navy,fontSize=12.sp
                    ),
                    modifier=Modifier.weight(1f)
                )
                trailingIcon?.invoke()
            }
        }
    }
}
