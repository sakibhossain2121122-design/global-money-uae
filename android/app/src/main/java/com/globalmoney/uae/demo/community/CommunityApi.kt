package com.globalmoney.uae.demo.community

import com.globalmoney.uae.demo.AccountApi
import org.json.JSONObject
import org.json.JSONArray

internal class CommunityApi(
 private val api:AccountApi
){
 fun configuration():JSONObject =
  JSONObject(
   api.request("community/config")
  )

 fun messages():JSONArray =
  JSONArray(
   api.request("community/messages")
  )

 fun sendMessage(
  message:String,
  language:String
 ):JSONObject{
  val content=message.trim()

  require(content.length in 1..2000)
  require(language=="bn" || language=="en")

  val payload=JSONObject()
   .put("message",content)
   .put("language",language)

  return JSONObject(
   api.request(
    "community/messages",
    "POST",
    payload
   )
  )
 }
}
