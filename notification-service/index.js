const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();
const express = require('express');
const connectDB = require('./src/config/db');
const { startConsumer } = require('./src/queue/consumer');

const app = express();
const PORT = process.env.PORT || 8002;

// Connect to MongoDB
connectDB()
  .then(() => {
    // Start RabbitMQ Event Listener Consumer
    startConsumer();
  })
  .catch((err) => {
    console.error('Failed to initialize database connection. Consumer offline.', err.message);
  });

// Express Middlewares
const cors = require('cors');
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// Routes
const coldEmailRouter = require('./src/routes/coldEmail');
app.use(coldEmailRouter);

// Serve static email preview directory
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health Check API endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    service: 'notification-service',
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date()
  });
});

// Start health check server
app.listen(PORT, () => {
  console.log(`🚀 Notification service health check running on port ${PORT}`);
  console.log(`📂 Preview emails at http://localhost:${PORT}/uploads/emails/<timestamp>_subject.html`);
});
