package com.globalmoney.uae.demo

import org.junit.Assert.*
import org.junit.Test

class PremierTest {
    @Test fun restrictPrivateInvitations() {
        val link = "https://chat.whatsapp.com/" + "A".repeat(22)
        assertTrue(validInvitation(link))
        assertFalse(validInvitation(link.replace("https:", "http:")))
        assertFalse(validInvitation(link.replace(".com/", ".com.evil.org/")))
        assertFalse(validInvitation(link + "?redirect=example.org"))
    }
}
