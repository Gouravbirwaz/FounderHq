const mongoose = require('mongoose');

const DeliveryLogSchema = new mongoose.Schema({
  eventId: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  userId: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: ['email', 'push', 'sms', 'app'],
    required: true,
  },
  recipient: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['queued', 'delivered', 'failed'],
    default: 'queued',
  },
  retryCount: {
    type: Number,
    default: 0,
  },
  error: {
    type: String,
  },
  sentAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('DeliveryLog', DeliveryLogSchema);
