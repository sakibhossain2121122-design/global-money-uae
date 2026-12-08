package com.globalmoney.uae.demo.supportchat

import com.globalmoney.uae.demo.AccountApi
import org.json.JSONObject
import org.json.JSONArray
import java.util.UUID

internal class SupportChatApi(
 private val api:AccountApi
){
 fun configuration():JSONObject =
  JSONObject(api.request("support/config"))

 fun conversations():JSONArray =
  JSONArray(api.request(
   "support/chat/conversations"
  ))

 fun createConversation():JSONObject =
  JSONObject(api.request(
   "support/chat/conversations",
   "POST",JSONObject()
  ))

 fun messages(id:String):JSONArray {
  val validId=UUID.fromString(id).toString()

  return JSONArray(api.request(
   "support/chat/messages?conversation_id=$validId"
  ))
 }

 fun sendMessage(
  id:String,message:String
 ):JSONObject {
  val validId=UUID.fromString(id).toString()
  val content=message.trim()

  require(content.length in 1..2000)

  val payload=JSONObject()
   .put("conversation_id",validId)
   .put("message",content)

  return JSONObject(api.request(
   "support/chat/messages",
   "POST",payload
  ))
 }
}
