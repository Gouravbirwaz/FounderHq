const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const http = require('http');
const ColdEmailCampaign = require('../models/campaign');
const { sendColdEmail } = require('../services/email');

const JWT_SECRET = process.env.JWT_SECRET || 'founderhq-super-secret-key-2024';
const AGENTIC_SERVICE_URL = process.env.AGENTIC_SERVICE_URL || 'http://agentic-service:8004';
const RECOMMENDATION_SERVICE_URL = process.env.RECOMMENDATION_SERVICE_URL || 'http://recommendation-service:8003';

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ detail: 'No token provided' });
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = { id: decoded.sub, email: decoded.email, role: decoded.role, name: decoded.name };
    next();
  } catch (err) {
    return res.status(401).json({ detail: 'Invalid token' });
  }
}

function interpolate(template, lead) {
  if (!template) return '';
  return template
    .replace(/\{\{\s*lead_name\s*\}\}/g, lead.name || '')
    .replace(/\{\{\s*company_name\s*\}\}/g, lead.company || '')
    .replace(/\{\{\s*lead_company\s*\}\}/g, lead.company || '');
}

async function fetchGenerateTemplate(payload) {
  let targetUrl = AGENTIC_SERVICE_URL;
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = 'http://' + targetUrl;
  }
  if (targetUrl.includes('localhost')) {
    targetUrl = targetUrl.replace('localhost', '127.0.0.1');
  }
  
  const fullUrl = `${targetUrl}/api/v1/cold-email/generate-template`;
  const response = await fetch(fullUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const bodyText = await response.text();
  if (response.ok) {
    try {
      return JSON.parse(bodyText);
    } catch (e) {
      return bodyText;
    }
  } else {
    throw new Error(`Agentic service returned ${response.status}: ${bodyText}`);
  }
}

async function processCampaign(campaignId) {
  try {
    const campaign = await ColdEmailCampaign.findById(campaignId);
    if (!campaign) return;

    campaign.status = 'processing';
    await campaign.save();

    for (const lead of campaign.leads) {
      try {
        let subject, bodyHtml;

        if (campaign.generated_template && campaign.generated_template.subject && campaign.generated_template.body_html) {
          subject = interpolate(campaign.generated_template.subject, lead);
          bodyHtml = interpolate(campaign.generated_template.body_html, lead);
        } else {
          const payload = {
            company_info: campaign.company_info,
            lead_sample: lead,
            campaign_tone: campaign.campaign_tone,
            service_description: campaign.service_description
          };
          const templateResult = await fetchGenerateTemplate(payload);
          subject = templateResult.subject;
          bodyHtml = templateResult.body_html;
        }

        await sendColdEmail({
          recipient: lead.email,
          subject: subject,
          body: bodyHtml,
          companyInfo: campaign.company_info,
          senderConfig: campaign.smtp_config
        });

        campaign.emails_sent += 1;
        campaign.campaign_emails.push({
          recipient: lead.email,
          subject: subject,
          status: 'sent',
          sent_at: new Date()
        });
      } catch (err) {
        console.error(`Failed to send email to ${lead.email}:`, err);
        campaign.emails_failed += 1;
        campaign.campaign_emails.push({
          recipient: lead.email,
          subject: 'Unknown',
          status: 'failed',
          sent_at: new Date()
        });
      }

      await new Promise(r => setTimeout(r, 500));
    }

    campaign.status = 'completed';
    campaign.completed_at = new Date();
    await campaign.save();
  } catch (err) {
    console.error(`Error processing campaign ${campaignId}:`, err);
    try {
      const campaign = await ColdEmailCampaign.findById(campaignId);
      if (campaign) {
        campaign.status = 'failed';
        await campaign.save();
      }
    } catch (e) {}
  }
}

router.post('/api/v1/cold-email/launch-campaign', authenticateToken, async (req, res) => {
  try {
    const { company_info, leads, campaign_tone, service_description, smtp_config, generated_template } = req.body;

    const campaign = new ColdEmailCampaign({
      user_id: req.user.id,
      company_info,
      leads: leads || [],
      leads_count: leads ? leads.length : 0,
      campaign_tone,
      service_description,
      smtp_config,
      generated_template
    });

    await campaign.save();

    setImmediate(() => {
      processCampaign(campaign._id);
    });

    return res.status(201).json({
      campaign_id: campaign._id,
      status: 'queued',
      leads_count: campaign.leads_count
    });
  } catch (err) {
    console.error('Launch campaign error:', err);
    return res.status(500).json({ error: 'Failed to launch campaign' });
  }
});

router.post('/api/v1/cold-email/match-leads', authenticateToken, async (req, res) => {
  try {
    const { description, query, limit } = req.body;
    const searchText = query || description || '';
    
    let targetUrl = RECOMMENDATION_SERVICE_URL;
    if (!targetUrl.startsWith('http')) targetUrl = 'http://' + targetUrl;
    // Replace localhost with 127.0.0.1 to ensure IPv4 resolution when running locally
    if (targetUrl.includes('localhost')) {
      targetUrl = targetUrl.replace('localhost', '127.0.0.1');
    }

    const fullUrl = `${targetUrl}/recommendation/search-leads`;
    const payloadData = { query: searchText, description: searchText, limit: limit || 20 };

    try {
      const response = await fetch(fullUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadData)
      });

      const bodyText = await response.text();
      let responseData;
      try {
        responseData = JSON.parse(bodyText);
      } catch (e) {
        responseData = bodyText;
      }

      return res.status(response.status).json(responseData);
    } catch (fetchErr) {
      console.error('Match leads proxy error:', fetchErr);
      return res.status(500).json({ error: `Failed to contact recommendation service: ${fetchErr.message}` });
    }
  } catch (err) {
    console.error('Match leads error:', err);
    return res.status(500).json({ error: 'Failed to match leads' });
  }
});

router.get('/api/v1/cold-email/campaigns', authenticateToken, async (req, res) => {
  try {
    const campaigns = await ColdEmailCampaign.find({ user_id: req.user.id })
      .sort({ created_at: -1 });
    return res.json(campaigns);
  } catch (err) {
    console.error('Fetch campaigns error:', err);
    return res.status(500).json({ error: 'Failed to fetch campaigns' });
  }
});

router.get('/api/v1/cold-email/campaigns/:id', authenticateToken, async (req, res) => {
  try {
    const campaign = await ColdEmailCampaign.findById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }
    if (campaign.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    return res.json(campaign);
  } catch (err) {
    console.error('Fetch campaign error:', err);
    return res.status(500).json({ error: 'Failed to fetch campaign' });
  }
});

router.post('/api/v1/send-email', async (req, res) => {
  try {
    const { recipient, subject, templateBody, payload } = req.body;
    await sendEmail({
      recipient,
      subject,
      templateBody: templateBody || '<p>{{content}}</p>',
      payload: payload || {}
    });
    return res.json({ status: 'success', message: 'Email sent successfully' });
  } catch (err) {
    console.error('Send email error:', err);
    return res.status(500).json({ error: 'Failed to send email' });
  }
});

module.exports = router;
