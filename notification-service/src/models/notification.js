const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema({
  user_id: {
    type: String,
    required: true,
    index: true,
  },
  title: {
    type: String,
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    default: 'general',
  },
  link: {
    type: String,
    default: null,
  },
  read: {
    type: Boolean,
    default: false,
  },
  created_at: {
    type: Date,
    default: Date.now,
  },
}, {
  collection: 'notifications',
  versionKey: false
});

/**
 * Helper function to retrieve the Notification model compiled on the correct
 * database connection (usually 'founderhq' where app tables reside).
 */
function getNotificationModel() {
  const dbName = process.env.APP_DB_NAME || 'founderhq';
  
  if (mongoose.connection.readyState === 1) {
    // Dynamically target the application database (sharing the same connection host)
    const db = mongoose.connection.useDb(dbName, { useCache: true });
    if (db.models.Notification) {
      return db.models.Notification;
    }
    return db.model('Notification', NotificationSchema);
  }
  
  if (mongoose.models.Notification) {
    return mongoose.models.Notification;
  }
  return mongoose.model('Notification', NotificationSchema);
}

module.exports = getNotificationModel;
