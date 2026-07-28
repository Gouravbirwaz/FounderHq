const amqp = require('amqplib');
const mongoose = require('mongoose');
const { sendEmail, sendColdEmail } = require('../services/email');
const { sendPushNotification } = require('../services/push');
const { sendAppNotification } = require('../services/app');

// Load MongoDB models
const DeliveryLog = require('../models/log');
const NotificationTemplate = require('../models/template');
const UserActivityLog = require('../models/activity');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672/';

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_CONFIG = {
  1: { queue: 'notification.retry.10s', routingKey: 'notification.retry.10s', ttl: 10000 },
  2: { queue: 'notification.retry.30s', routingKey: 'notification.retry.30s', ttl: 30000 },
  3: { queue: 'notification.retry.60s', routingKey: 'notification.retry.60s', ttl: 60000 }
};

/**
 * Seed basic templates in MongoDB if they do not exist
 */
async function seedTemplates() {
  const defaultTemplates = [
    {
      templateId: 'otp_email',
      name: 'One-Time Password (OTP) Email',
      subject: 'FounderHQ Security Verification Code',
      body: '<h1>Security verification initiated</h1><p>Hello <span class="accent">{{name}}</span>,</p><p>We received a request for <span class="accent">{{purpose}}</span> on your account. Please use the following 6-digit verification code to proceed:</p><div class="data-card" style="text-align: center;"><div class="data-value" style="font-size: 32px; letter-spacing: 5px; color: #8b5cf6; padding: 10px 0;">{{otp}}</div></div><p>This code is valid for 10 minutes. If you did not make this request, please ignore this email.</p>',
      type: 'email'
    },
    {
      templateId: 'welcome_email',
      name: 'Welcome Onboarding Email',
      subject: 'Welcome to FounderHQ!',
      body: '<h1>Access Workspace Granted</h1><p>Hello <span class="accent">{{name}}</span>,</p><p>Your identity check has cleared successfully. You are now officially verified and registered as a <span class="accent">{{role}}</span> inside the FounderHQ command center.</p><div class="data-card"><div class="data-row"><div class="data-label">Registered Name</div><div class="data-value">{{name}}</div></div><div class="data-row"><div class="data-label">Ecosystem Role</div><div class="data-value">{{role}}</div></div><div class="data-row"><div class="data-label">Verification Status</div><div class="data-value" style="color: #10b981;">✓ VERIFIED</div></div></div><p>You can now log in, verify your startup metrics, deploy escrows, or browse accreditations.</p><div style="margin-top: 30px; text-align: center;"><a href="#" class="btn">Enter Command Center</a></div>',
      type: 'email'
    }
  ];

  for (const t of defaultTemplates) {
    const exists = await NotificationTemplate.findOne({ templateId: t.templateId });
    if (!exists) {
      await NotificationTemplate.create(t);
      console.log(`✅ Seeded template: ${t.templateId}`);
    }
  }
}

/**
 * Process a message pulled from the queue
 */
async function processMessage(channel, msg) {
  let messageContent;
  try {
    messageContent = JSON.parse(msg.content.toString());
  } catch (err) {
    console.error('❌ Failed to parse message JSON:', err.message);
    // Discard malformed messages directly to avoid infinite loops
    channel.nack(msg, false, false);
    return;
  }

  let { eventType, userId, recipient, templateId, payload, retryCount = 0 } = messageContent;
  if (!recipient && eventType === 'app') {
    recipient = userId || 'system';
  }
  const eventId = messageContent.eventId || new mongoose.Types.ObjectId().toString();

  console.log(`📬 Received event: [${eventType}] for User: ${userId} (Attempt: ${retryCount})`);

  // Handle activity logging events separately (these require no retry logic or template lookups)
  if (eventType === 'activity') {
    try {
      await UserActivityLog.create({
        userId,
        action: payload.action,
        details: payload,
        timestamp: payload.timestamp || new Date()
      });
      console.log(`📝 Logged user activity for ${userId}: ${payload.action}`);
      channel.ack(msg);
    } catch (error) {
      console.error(`❌ Failed to log user activity: ${error.message}`);
      // NACK and place back in the queue for a retry if it's database connectivity error
      channel.nack(msg, false, true);
    }
    return;
  }

  // Find delivery log or create it
  let deliveryLog = await DeliveryLog.findOne({ eventId });
  if (!deliveryLog) {
    deliveryLog = await DeliveryLog.create({
      eventId,
      userId,
      type: eventType,
      recipient,
      status: 'queued',
      retryCount
    });
  }

  // Retrieve the template from MongoDB
  let template = null;
  if (templateId !== 'raw_email' && templateId !== 'custom' && templateId !== 'cold_email') {
    template = await NotificationTemplate.findOne({ templateId });
    if (!template && eventType === 'email') {
      const errorMsg = `Template ${templateId} not found in database.`;
      console.error(`❌ ${errorMsg}`);
      deliveryLog.status = 'failed';
      deliveryLog.error = errorMsg;
      await deliveryLog.save();
      // Move to DLQ as this is a code/configuration error and retries will not fix it
      channel.nack(msg, false, false);
      return;
    }
  }

  try {
    // Attempt dispatch
    if (templateId === 'cold_email') {
      await sendColdEmail({
        recipient,
        subject: payload.subject,
        body: payload.body,
        companyInfo: payload.company_info,
        senderConfig: payload.smtp_config
      });
    } else if (eventType === 'email') {
      const subject = template ? template.subject : (payload.subject || 'Notification');
      const templateBody = template ? template.body : (payload.body || '');
      
      // Simulate/Trigger Email
      await sendEmail({
        recipient,
        subject,
        templateBody,
        payload,
        senderConfig: payload.smtp_config
      });
    } else if (eventType === 'push') {
      // Simulate/Trigger Push Notification
      await sendPushNotification({
        userId,
        recipient,
        payload
      });
    } else if (eventType === 'app') {
      // Create/Save In-App Notification
      await sendAppNotification({
        userId,
        payload
      });
    } else {
      throw new Error(`Unsupported event type: ${eventType}`);
    }

    // Success: Update delivery log
    deliveryLog.status = 'delivered';
    deliveryLog.retryCount = retryCount;
    deliveryLog.sentAt = new Date();
    deliveryLog.error = null;
    await deliveryLog.save();

    console.log(`✅ Successfully processed and delivered ${eventType} notification to ${recipient}`);
    channel.ack(msg);
  } catch (error) {
    console.error(`⚠️ Delivery attempt failed: ${error.message}`);
    
    const nextRetry = retryCount + 1;
    deliveryLog.error = error.message;

    if (nextRetry > MAX_RETRIES) {
      // Exceeded limit: Mark as failed and dead-letter
      console.error(`❌ Max retries reached for event ${eventId}. Routing to Dead Letter Queue.`);
      deliveryLog.status = 'failed';
      await deliveryLog.save();
      
      // basic_nack with requeue=false will route this message to the Dead Letter Exchange (DLX)
      // which is configured on the queue declaration
      channel.nack(msg, false, false);
    } else {
      // Exponential Backoff: route to specific TTL retry queue
      const config = RETRY_CONFIG[nextRetry];
      console.log(`⏳ Retry scheduled. Routing to backoff queue: ${config.queue} (Delay: ${config.ttl}ms)`);
      
      deliveryLog.status = 'queued';
      deliveryLog.retryCount = nextRetry;
      await deliveryLog.save();

      // Publish updated message to the exchange targeting the delay queue's routing key
      const updatedMessage = {
        ...messageContent,
        eventId,
        retryCount: nextRetry
      };

      channel.publish(
        'notification.exchange',
        config.routingKey,
        Buffer.from(JSON.stringify(updatedMessage)),
        { deliveryMode: 2 } // persistent message
      );

      // Acknowledge the current message as we've safely published its copy to the delay queue
      channel.ack(msg);
    }
  }
}

/**
 * Connects and configures the queues, exchanges, bindings, and consumer
 */
async function startConsumer() {
  try {
    const connection = await amqp.connect(RABBITMQ_URL);
    const channel = await connection.createChannel();
    console.log('🐇 Connected to RabbitMQ successfully inside Consumer!');

    // 1. Declare Exchanges
    // Main Exchange
    await channel.assertExchange('notification.exchange', 'direct', { durable: true });
    // Dead Letter Exchange (DLX)
    await channel.assertExchange('notification.dlx', 'direct', { durable: true });

    // 2. Declare Queues
    // Dead Letter Queue (DLQ)
    await channel.assertQueue('notification.dlq', { durable: true });
    // Bind DLQ to DLX
    await channel.bindQueue('notification.dlq', 'notification.dlx', 'notification.dead');

    // Main Queue (linked to DLX)
    await channel.assertQueue('notification.queue', {
      durable: true,
      deadLetterExchange: 'notification.dlx',
      deadLetterRoutingKey: 'notification.dead'
    });
    // Bind Main Queue to Main Exchange
    await channel.bindQueue('notification.queue', 'notification.exchange', 'notification');

    // 3. Declare and Bind Backoff Retry Queues (plugin-free implementation)
    for (const [level, config] of Object.entries(RETRY_CONFIG)) {
      await channel.assertQueue(config.queue, {
        durable: true,
        deadLetterExchange: 'notification.exchange',
        deadLetterRoutingKey: 'notification', // dead-letters back to the main queue
        messageTtl: config.ttl // delay in milliseconds
      });
      // Bind the delay queue to the main exchange so we can publish to it
      await channel.bindQueue(config.queue, 'notification.exchange', config.routingKey);
    }

    // Seed templates
    await seedTemplates();

    // 4. Prefetch count (throttling consumer load)
    channel.prefetch(10);

    // 5. Start consuming
    console.log('📢 Waiting for notification and email events...');
    channel.consume('notification.queue', async (msg) => {
      if (msg !== null) {
        await processMessage(channel, msg);
      }
    });

    // Handle connection drops
    connection.on('error', (err) => {
      console.error('RabbitMQ connection error:', err.message);
      setTimeout(startConsumer, 5000);
    });

    connection.on('close', () => {
      console.log('RabbitMQ connection closed. Reconnecting...');
      setTimeout(startConsumer, 5000);
    });

  } catch (error) {
    console.error('❌ Failed to establish RabbitMQ Consumer:', error.message);
    setTimeout(startConsumer, 5000);
  }
}

module.exports = { startConsumer };
