package com.globalmoney.uae.demo.supportchat

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import com.globalmoney.uae.demo.AccountApi
import com.globalmoney.uae.demo.AccountFailure
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun SupportChatScreen(
 api:AccountApi,
 bn:Boolean,
 onSessionExpired:()->Unit
){
 val chatApi=remember(api){SupportChatApi(api)}
 val scope=rememberCoroutineScope()
 val context=LocalContext.current

 var cfg by remember{
  mutableStateOf<JSONObject?>(null)
 }
 var conversations by remember{
  mutableStateOf(JSONArray())
 }
 var messages by remember{
  mutableStateOf(JSONArray())
 }
 var chatId by remember{mutableStateOf("")}
 var draft by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(false)}
 var notice by remember{mutableStateOf("")}
 var showChat by remember{mutableStateOf(false)}

 fun t(en:String,be:String)=if(bn)be else en

 fun execute(work:suspend ()->Unit){
  if(busy)return
  busy=true
  notice=""

  scope.launch{
   try{
    work()
   }catch(e:AccountFailure.Session){
    cfg=null
    conversations=JSONArray()
    messages=JSONArray()
    draft=""
    onSessionExpired()
   }catch(e:kotlinx.coroutines.CancellationException){
    throw e
   }catch(e:Exception){
    notice=t(
     "Support service unavailable. Try again later.",
     "সহায়তা সেবা এখন উপলব্ধ নয়।"
    )
   }finally{
    busy=false
   }
  }
 }

 fun refresh(){
  execute{
   cfg=withContext(Dispatchers.IO){
    chatApi.configuration()
   }
  }
 }

 fun openLink(value:String){
  try{
   context.startActivity(
    Intent(Intent.ACTION_VIEW,Uri.parse(value))
   )
  }catch(e:Exception){
   notice=t("Unable to open link","লিংক খোলা যায়নি")
  }
 }

 LaunchedEffect(api){refresh()}

 Card(
  modifier=Modifier.fillMaxWidth()
 ){
 Column(
  modifier=Modifier.padding(16.dp),
  verticalArrangement=Arrangement.spacedBy(10.dp)
 ){
  Text(
   t("Help & Live Support","লাইভ সহায়তা"),
   style=MaterialTheme.typography.titleLarge
  )

  TextButton(
   enabled=!busy,
   onClick={refresh()}
  ){Text(t("Refresh support options","রিফ্রেশ"))}

  if(busy)LinearProgressIndicator(
   modifier=Modifier.fillMaxWidth()
  )

  if(notice.isNotBlank())Text(notice)

  val settings=cfg

  if(settings!=null){

   Text(settings.optString("welcome_message"))

   val whatsapp=settings.optString("whatsapp_number")
   if(settings.optBoolean("whatsapp_enabled") &&
      whatsapp.matches(Regex("[+][1-9][0-9]{6,14}"))){
    OutlinedButton(
     modifier=Modifier.fillMaxWidth(),
     onClick={
      openLink("https://wa.me/"+whatsapp.drop(1))
     }
    ){Text("WhatsApp Support")}
   }

   val hotline=settings.optString("hotline_number")
   if(settings.optBoolean("hotline_enabled") &&
      hotline.matches(Regex("[+][1-9][0-9]{6,14}"))){
    OutlinedButton(
     modifier=Modifier.fillMaxWidth(),
     onClick={
      try{
       context.startActivity(
        Intent(Intent.ACTION_DIAL,Uri.parse("tel:"+hotline))
       )
      }catch(e:Exception){
       notice=t("Unable to open dialer","কল অপশন উপলব্ধ নয়")
      }
     }
    ){Text(t("Customer Hotline","হটলাইন"))}
   }

   val group=settings.optString("group_url")
   if(settings.optBoolean("group_enabled") &&
      group.matches(Regex("https://chat[.]whatsapp[.]com/[A-Za-z0-9]{10,100}"))){
    OutlinedButton(
     modifier=Modifier.fillMaxWidth(),
     onClick={openLink(group)}
    ){Text(t("Join Support Group","সাপোর্ট গ্রুপ"))}
   }

   if(settings.optBoolean("chatbot_enabled") ||
      settings.optBoolean("live_chat_enabled")){

    Button(
     modifier=Modifier.fillMaxWidth(),
     enabled=!busy,
     onClick={
      execute{
       conversations=withContext(Dispatchers.IO){
        chatApi.conversations()
       }
       showChat=true
      }
     }
    ){Text(t("Chatbot & Live Chat","চ্যাটবট ও লাইভ চ্যাট"))}
   }
  }

  if(showChat){
   Button(
    enabled=!busy,
    onClick={
     execute{
      val created=withContext(Dispatchers.IO){
       chatApi.createConversation()
      }
      chatId=created.getString("id")
      messages=JSONArray()
      draft=""
     }
    }
   ){Text(t("New Conversation","নতুন চ্যাট"))}

   for(i in 0 until conversations.length()){
    val row=conversations.getJSONObject(i)
    TextButton(
     enabled=!busy,
     onClick={
      execute{
       chatId=row.getString("id")
       messages=withContext(Dispatchers.IO){
        chatApi.messages(chatId)
       }
      }
     }
    ){
     Text(t("Open conversation","চ্যাট খুলুন")+
      " — "+row.optString("status"))
    }
   }
  }

  if(chatId.isNotBlank()){
   Text(t("Private Conversation","ব্যক্তিগত কথোপকথন"))

   TextButton(
    enabled=!busy,
    onClick={
     execute{
      messages=withContext(Dispatchers.IO){
       chatApi.messages(chatId)
      }
     }
    }
   ){Text(t("Refresh messages","মেসেজ রিফ্রেশ"))}

   for(i in 0 until messages.length()){
    val row=messages.getJSONObject(i)
    Text(
     when(row.optString("sender_type")){
      "bot"->"Support Assistant"
      "agent"->"Support Team"
      else->t("You","আপনি")
     },
     color=MaterialTheme.colorScheme.primary
    )
    Text(row.optString("message"))
   }

   OutlinedTextField(
    value=draft,
    onValueChange={
     if(it.length<=2000)draft=it
    },
    modifier=Modifier.fillMaxWidth(),
    enabled=!busy,
    label={Text(t("Message","মেসেজ"))}
   )

   Button(
    modifier=Modifier.fillMaxWidth(),
    enabled=!busy && draft.isNotBlank(),
    onClick={
     execute{
      withContext(Dispatchers.IO){
       chatApi.sendMessage(chatId,draft)
      }
      draft=""
      messages=withContext(Dispatchers.IO){
       chatApi.messages(chatId)
      }
     }
    }
   ){Text(t("Send Message","মেসেজ পাঠান"))}
  }

  Text(
   t(
    "Never share passwords, PINs, OTPs or identity documents.",
    "পাসওয়ার্ড, পিন, ওটিপি বা পরিচয়পত্র শেয়ার করবেন না।"
   ),
   style=MaterialTheme.typography.bodySmall
  )
 }
 }
}
