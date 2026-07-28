const mongoose = require('mongoose');

const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017/notification_db';

const connectDB = async () => {
  try {
    await mongoose.connect(MONGO_URL);
    console.log('🍃 MongoDB connected successfully inside Notification Service!');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    process.exit(1);
  }
};

module.exports = connectDB;
