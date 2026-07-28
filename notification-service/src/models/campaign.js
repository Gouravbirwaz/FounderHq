const mongoose = require('mongoose');

const coldEmailCampaignSchema = new mongoose.Schema({
  user_id: { type: String, required: true, index: true },
  company_info: { type: Object, required: true },
  smtp_config: { type: Object, default: null },
  leads: [{ type: Object }],
  leads_count: { type: Number, default: 0 },
  campaign_tone: { type: String, default: 'Professional' },
  service_description: { type: String, default: '' },
  status: { type: String, enum: ['queued', 'processing', 'completed', 'failed'], default: 'queued' },
  emails_sent: { type: Number, default: 0 },
  emails_failed: { type: Number, default: 0 },
  campaign_emails: [{ recipient: String, subject: String, status: String, sent_at: Date }],
  generated_template: { type: Object, default: null },
  created_at: { type: Date, default: Date.now },
  completed_at: { type: Date, default: null }
});

module.exports = mongoose.model('ColdEmailCampaign', coldEmailCampaignSchema);
