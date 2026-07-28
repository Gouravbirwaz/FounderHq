const mongoose = require('mongoose');

const TemplateSchema = new mongoose.Schema({
  templateId: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
  },
  subject: {
    type: String,
  },
  body: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: ['email', 'push', 'sms'],
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('NotificationTemplate', TemplateSchema);
