/**
 * Sends a push notification (FCM simulation / actual fallback).
 */
async function sendPushNotification({ userId, recipient, payload }) {
  console.log(`\n==================================================`);
  console.log(`📣 [FCM PUSH NOTIFICATION DISPATCHED]`);
  console.log(`👉 TO DEVICE TOKEN: ${recipient}`);
  console.log(`👉 USER ID: ${userId}`);
  console.log(`👉 TITLE: ${payload.title}`);
  console.log(`👉 BODY: ${payload.body}`);
  console.log(`==================================================\n`);
  
  // Real FCM integration would use firebase-admin:
  // if (firebaseAdminInitialized) {
  //   await messaging.send({ token: recipient, notification: { title: payload.title, body: payload.body } });
  // }
  
  return true;
}

module.exports = { sendPushNotification };
