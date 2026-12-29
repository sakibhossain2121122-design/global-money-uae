# GLOBAL MONEY UAE Premier 2.6.5 Preview

Run the backend migration command against a disposable preview database before testing. Migration 004 adds only support tables and an index. It does not change logins, balances, transactions or the posting lock.

In Admin Panel → Premier, choose a customer by email. Paste a canonical WhatsApp group URL with a 22-character code. Use a separate group for each customer and enable participant approval in WhatsApp. Removing an assignment hides it in the app. Reset the link in WhatsApp to invalidate copies. Treat the database and backups as sensitive because invitations must be retrievable.

In Android → Support, select Administrator, Relationship Manager or Accounts Officer. These are three queues within the existing admin team. An authenticated administrator selects the reply role and the database records the actual sender. Chat refreshes every five seconds while open. The latest 100 events are displayed. Incoming replies and invitation changes also appear in Inbox. Existing support tickets remain available below chat.

## Optional push setup

Use an Android Firebase app for com.globalmoney.uae.demo. Supply Gradle properties google_app_id, google_api_key, gcm_defaultSenderId and project_id from that app, along with the existing HTTPS API_BASE_URL. Keep credentials out of source control. Set FCM_PROJECT_ID on the backend and provide Application Default Credentials with permission to send FCM messages for that project.

Select Enable push notifications in Support after signing in. Registration is session-specific. Re-enable after signing in again or rotating the device token. Logout and suspension remove registrations. Expired sessions are excluded. Delivery is best effort after commit, with a generic notification and no message text or link. The inbox works without Firebase.

For a device smoke test use two synthetic customer accounts. Assign an invitation and reply to one. Verify only that account sees the invitation, reply and unread status. Verify marking read persists, removing the invitation hides it, and logging out stops new push sends.
