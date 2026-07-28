const getNotificationModel = require('../models/notification');

/**
 * Saves an in-app notification to the database.
 * 
 * @param {Object} params
 * @param {string} params.userId - Target user ID
 * @param {Object} params.payload - Notification details (title, body/content, type, link)
 */
async function sendAppNotification({ userId, payload }) {
  console.log(`\n==================================================`);
  console.log(`📱 [IN-APP APP NOTIFICATION DISPATCHED]`);
  console.log(`👉 USER ID: ${userId}`);
  console.log(`👉 TITLE: ${payload.title}`);
  console.log(`👉 BODY: ${payload.body || payload.content}`);
  console.log(`👉 TYPE: ${payload.type || 'general'}`);
  console.log(`👉 LINK: ${payload.link || null}`);
  console.log(`==================================================\n`);

  const Notification = getNotificationModel();
  
  const notif = new Notification({
    user_id: userId,
    title: payload.title,
    content: payload.body || payload.content,
    type: payload.type || 'general',
    link: payload.link || null,
    read: false,
    created_at: new Date()
  });

  await notif.save();
  return true;
}

module.exports = { sendAppNotification };
