package com.globalmoney.uae.demo.community

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import com.globalmoney.uae.demo.AccountApi
import com.globalmoney.uae.demo.AccountFailure
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellationException
import org.json.JSONObject
import org.json.JSONArray

@Composable
internal fun CommunityScreen(
 api:AccountApi,
 bn:Boolean,
 onSessionExpired:()->Unit
){
 val service=remember(api){CommunityApi(api)}
 val scope=rememberCoroutineScope()

 var language by remember(bn){
  mutableStateOf(if(bn)"bn" else "en")
 }

 var config by remember{
  mutableStateOf<JSONObject?>(null)
 }

 var messages by remember{
  mutableStateOf(JSONArray())
 }

 var opened by remember{mutableStateOf(false)}
 var busy by remember{mutableStateOf(false)}
 var draft by remember{mutableStateOf("")}
 var notice by remember{mutableStateOf("")}

 fun t(en:String,be:String)=
  if(language=="bn")be else en

 fun execute(work:suspend ()->Unit){
  if(busy)return

  busy=true
  notice=""

  scope.launch{
   try{
    work()
   }catch(e:AccountFailure.Session){
    config=null
    messages=JSONArray()
    draft=""
    opened=false
    onSessionExpired()
   }catch(e:CancellationException){
    throw e
   }catch(e:Exception){
    config=null
    messages=JSONArray()
    notice=t(
     "Community unavailable. Please refresh later.",
     "কমিউনিটি এখন উপলব্ধ নয়। পরে চেষ্টা করুন।"
    )
   }finally{
    busy=false
   }
  }
 }

 suspend fun load(){
  config=withContext(Dispatchers.IO){
   service.configuration()
  }

  messages=if(config?.optBoolean("enabled")==true){
   withContext(Dispatchers.IO){
    service.messages()
   }
  }else JSONArray()
 }

 Card(
  modifier=Modifier.fillMaxWidth()
 ){
 Column(
  modifier=Modifier.padding(12.dp),
  verticalArrangement=Arrangement.spacedBy(6.dp)
 ){

  Text(
   "🇦🇪 UAE Premier Community",
   fontSize=17.sp,
   fontWeight=FontWeight.Bold,
   color=MaterialTheme.colorScheme.primary
  )

  Text(
   t("Registered UAE preview customers",
     "নিবন্ধিত ইউএই প্রিভিউ গ্রাহকদের জন্য"),
   fontSize=11.sp
  )

  OutlinedButton(
   modifier=Modifier.fillMaxWidth(),
   enabled=!busy,
   onClick={
    if(opened){
     opened=false
     config=null
     messages=JSONArray()
     draft=""
     notice=""
    }else{
     opened=true
     execute{load()}
    }
   }
  ){
   Text(
    if(opened)t("Close Community","কমিউনিটি বন্ধ করুন")
    else t("Open Community","কমিউনিটি খুলুন")
   )
  }

  if(opened){

   Row(
    horizontalArrangement=Arrangement.spacedBy(6.dp)
   ){
    OutlinedButton(
     enabled=!busy,
     onClick={language="bn"}
    ){Text("বাংলা")}

    OutlinedButton(
     enabled=!busy,
     onClick={language="en"}
    ){Text("English")}
   }

   TextButton(
    enabled=!busy,
    onClick={execute{load()}}
   ){
    Text(t("Refresh Messages","মেসেজ রিফ্রেশ"))
   }

   if(busy){
    LinearProgressIndicator(
     modifier=Modifier.fillMaxWidth()
    )
   }

   val cfg=config

   if(cfg?.optBoolean("enabled")==true){

    Text(
     cfg.optString("name_"+language),
     fontSize=16.sp,
     fontWeight=FontWeight.Bold
    )

    Text(
     cfg.optString("welcome_"+language),
     fontSize=12.sp
    )

    if(messages.length()==0){
     Text(
      t("No published messages yet.",
        "এখনো কোনো প্রকাশিত মেসেজ নেই।"),
      fontSize=12.sp
     )
    }

    for(i in 0 until messages.length()){
     val row=messages.getJSONObject(i)

     Surface(
      modifier=Modifier.fillMaxWidth(),
      shape=MaterialTheme.shapes.medium,
      color=MaterialTheme.colorScheme.surfaceVariant
     ){
      Column(
       modifier=Modifier.padding(10.dp)
      ){
       Text(
        if(row.optString("sender_type")=="admin")
         t("Official Admin","অফিসিয়াল অ্যাডমিন")
        else
         t("🇦🇪 UAE Customer","🇦🇪 ইউএই গ্রাহক"),
        fontSize=11.sp,
        fontWeight=FontWeight.Bold,
        color=MaterialTheme.colorScheme.primary
       )

       if(row.optBoolean("announcement")){
        Text(
         t("Announcement","ঘোষণা"),
         fontSize=10.sp
        )
       }

       Text(
        row.optString("message"),
        fontSize=14.sp
       )
      }
     }
    }

    if(cfg.optBoolean("customer_posting")){

     OutlinedTextField(
      value=draft,
      onValueChange={draft=it.take(2000)},
      enabled=!busy,
      modifier=Modifier.fillMaxWidth(),
      label={
       Text(t("Write a message","মেসেজ লিখুন"))
      },
      maxLines=4
     )

     Button(
      modifier=Modifier.fillMaxWidth(),
      enabled=!busy && draft.isNotBlank(),
      onClick={
       execute{
        val response=withContext(Dispatchers.IO){
         service.sendMessage(draft,language)
        }

        draft=""

        if(response.optString("status")=="pending"){
         notice=t(
          "Message submitted for moderation.",
          "মেসেজ অনুমোদনের জন্য জমা হয়েছে।"
         )
        }else{
         load()
        }
       }
      }
     ){
      Text(t("Send Message","মেসেজ পাঠান"))
     }

    }else{
     Text(
      t("Admin announcements only",
        "শুধু অ্যাডমিনের ঘোষণা"),
      fontSize=12.sp
     )
    }
   }

   if(notice.isNotBlank())Text(
    notice,
    fontSize=12.sp
   )

   Text(
    t(
     "Do not share OTPs, passwords, identity documents or private financial details.",
     "ওটিপি, পাসওয়ার্ড, পরিচয়পত্র বা ব্যক্তিগত লেনদেনের তথ্য প্রকাশ করবেন না।"
    ),
    fontSize=10.sp
   )
  }
 }
 }
}
