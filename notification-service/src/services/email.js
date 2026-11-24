const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

// Ensure email static output directory exists
const EMAILS_DIR = path.join(__dirname, '..', '..', 'uploads', 'emails');
fs.mkdirSync(EMAILS_DIR, { recursive: true });

// Cohesive dark-mode cyber email template matching monolithic design
const BASE_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{subject}</title>
  <style>
    body {
      background-color: #090a0c;
      color: #a1a1aa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #090a0c;
      padding: 40px 20px;
      box-sizing: border-box;
    }
    .container {
      max-width: 600px;
      margin: 0 auto;
      background-color: #0c0c0e;
      border: 1px solid #1e1e22;
      border-radius: 24px;
      padding: 40px;
      box-sizing: border-box;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
    }
    .logo-container {
      text-align: left;
      margin-bottom: 30px;
    }
    .logo {
      display: inline-block;
      background: #ffffff;
      color: #000000;
      padding: 10px 18px;
      border-radius: 14px;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.5px;
      text-decoration: none;
    }
    .logo span {
      color: #8b5cf6;
    }
    h1 {
      color: #ffffff;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.5px;
      margin-top: 0;
      margin-bottom: 16px;
      line-height: 1.2;
    }
    p {
      font-size: 15px;
      line-height: 1.6;
      margin-top: 0;
      margin-bottom: 24px;
      color: #a1a1aa;
    }
    .accent {
      color: #ffffff;
      font-weight: bold;
    }
    .data-card {
      background-color: #121214;
      border: 1px solid #1e1e22;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 30px;
    }
    .data-row {
      display: flex;
      justify-content: space-between;
      border-bottom: 1px solid #1e1e22;
      padding: 12px 0;
    }
    .data-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }
    .data-row:first-child {
      padding-top: 0;
    }
    .data-label {
      font-size: 13px;
      font-weight: bold;
      color: #71717a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .data-value {
      font-size: 14px;
      font-weight: bold;
      color: #ffffff;
    }
    .btn {
      display: inline-block;
      background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%);
      color: #ffffff !important;
      padding: 14px 30px;
      border-radius: 14px;
      text-decoration: none;
      font-weight: bold;
      font-size: 14px;
      letter-spacing: 0.5px;
      text-align: center;
      box-shadow: 0 4px 14px rgba(139, 92, 246, 0.2);
    }
    .footer {
      margin-top: 40px;
      border-top: 1px solid #1e1e22;
      padding-top: 24px;
      text-align: center;
      font-size: 11px;
      color: #52525b;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="logo-container">
        <div class="logo">⚡ Founder<span>HQ</span></div>
      </div>
      
      {content}
      
      <div class="footer">
        256-BIT ENCRYPTED · SOC2 COMPLIANT · MCA VERIFIED SYSTEM<br>
        &copy; {year} FounderHQ Technologies Private Limited. All rights reserved.
      </div>
    </div>
  </div>
</body>
</html>
`;

const COLD_EMAIL_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{subject}</title>
  <style>
    body {
      background-color: #090a0c;
      color: #a1a1aa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #090a0c;
      padding: 40px 20px;
      box-sizing: border-box;
    }
    .container {
      max-width: 600px;
      margin: 0 auto;
      background-color: #0c0c0e;
      border: 1px solid #1e1e22;
      border-radius: 24px;
      padding: 40px;
      box-sizing: border-box;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
    }
    .logo-container {
      text-align: left;
      margin-bottom: 30px;
    }
    .logo-container img {
      max-height: 40px;
    }
    h1 {
      color: #ffffff;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.5px;
      margin-top: 0;
      margin-bottom: 16px;
      line-height: 1.2;
    }
    p {
      font-size: 15px;
      line-height: 1.6;
      margin-top: 0;
      margin-bottom: 24px;
      color: #a1a1aa;
    }
    .accent {
      color: {brand_color};
      font-weight: bold;
    }
    .data-card {
      background-color: #121214;
      border: 1px solid #1e1e22;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 30px;
    }
    .data-row {
      display: flex;
      justify-content: space-between;
      border-bottom: 1px solid #1e1e22;
      padding: 12px 0;
    }
    .data-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }
    .data-row:first-child {
      padding-top: 0;
    }
    .data-label {
      font-size: 13px;
      font-weight: bold;
      color: #71717a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .data-value {
      font-size: 14px;
      font-weight: bold;
      color: #ffffff;
    }
    .btn {
      display: inline-block;
      background: {brand_color};
      color: #ffffff !important;
      padding: 14px 30px;
      border-radius: 14px;
      text-decoration: none;
      font-weight: bold;
      font-size: 14px;
      letter-spacing: 0.5px;
      text-align: center;
      box-shadow: 0 4px 14px rgba(0,0,0,0.2);
    }
    .footer {
      margin-top: 40px;
      border-top: 1px solid #1e1e22;
      padding-top: 24px;
      text-align: center;
      font-size: 11px;
      color: #52525b;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="logo-container">
        <img src="{company_logo}" alt="{company_name} Logo">
      </div>
      
      {content}
      
      <div class="footer">
        256-BIT ENCRYPTED · SOC2 COMPLIANT · MCA VERIFIED SYSTEM<br>
        &copy; {year} {company_name}. All rights reserved.
      </div>
    </div>
  </div>
</body>
</html>
`;

/**
 * Replaces mustache placeholders like {{name}} with value from payload.
 */
function interpolate(template, payload) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => {
    return payload[key] !== undefined ? payload[key] : match;
  });
}

/**
 * Sends an email (simulated + SMTP fallback).
 */
async function sendEmail({ recipient, subject, templateBody, payload, senderConfig }) {
  const content = interpolate(templateBody, payload);
  const currentYear = new Date().getFullYear();
  
  // Inject content into the Base HTML layout
  const html = BASE_TEMPLATE
    .replace('{subject}', subject)
    .replace('{content}', content)
    .replace('{year}', currentYear);

  // Write static visual file for testing/development inspection
  const timestamp = Date.now();
  const safeSubject = subject.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const filename = `${timestamp}_${safeSubject}.html`;
  const filepath = path.join(EMAILS_DIR, filename);

  // fs.writeFileSync(filepath, html, 'utf8');
  const fileUrl = "";

  console.log(`\n==================================================`);
  console.log(`📧 [EMAIL CONSTRUCTED] TO: ${recipient}`);
  console.log(`👉 SUBJECT: ${subject}`);
  console.log(`🔒 EMAIL STORAGE IS DISABLED FOR SECURITY`);

  // Setup SMTP NodeMailer if credentials exist
  const smtpUser = process.env.SMTP_USER || process.env.ADMIN_EMAIL;
  const rawSmtpPass = process.env.SMTP_PASS || process.env.APP_CODE;
  const smtpPass = rawSmtpPass ? rawSmtpPass.replace(/\s+/g, '') : '';
  
  if (senderConfig && senderConfig.user && senderConfig.pass) {
    const smtpPort = parseInt(senderConfig.port || '465');
    const transporter = nodemailer.createTransport({
      host: senderConfig.host || 'smtp.gmail.com',
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: senderConfig.user,
        pass: senderConfig.pass.replace(/\s+/g, ''),
      },
    });

    await transporter.sendMail({
      from: senderConfig.user,
      to: recipient,
      subject: subject,
      html: html,
    });
    console.log(`✅ SMTP email successfully dispatched to ${recipient} using custom credentials`);
  } else if (smtpUser && smtpPass) {
    const smtpPort = parseInt(process.env.SMTP_PORT || '465');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: smtpUser,
      to: recipient,
      subject: subject,
      html: html,
    });
    console.log(`✅ SMTP email successfully dispatched to ${recipient}`);
  } else {
    console.log(`⚠️ SMTP credentials not configured. SMTP dispatch simulated.`);
  }
  console.log(`==================================================\n`);
  
  return fileUrl;
}

async function sendColdEmail({ recipient, subject, body, companyInfo, senderConfig }) {
  const currentYear = new Date().getFullYear();
  const html = COLD_EMAIL_TEMPLATE
    .replace(/{subject}/g, subject)
    .replace(/{content}/g, body)
    .replace(/{year}/g, currentYear)
    .replace(/{company_name}/g, companyInfo.name)
    .replace(/{company_logo}/g, companyInfo.logo_url)
    .replace(/{brand_color}/g, companyInfo.brand_color || '#8b5cf6');

  console.log(`\n==================================================`);
  console.log(`📧 [COLD EMAIL CONSTRUCTED] TO: ${recipient}`);
  console.log(`👉 SUBJECT: ${subject}`);
  console.log(`🏢 BRAND: ${companyInfo.name}`);
  console.log(`🔒 EMAIL STORAGE IS DISABLED FOR SECURITY`);

  const smtpUser = process.env.SMTP_USER || process.env.ADMIN_EMAIL;
  const rawSmtpPass = process.env.SMTP_PASS || process.env.APP_CODE;
  const smtpPass = rawSmtpPass ? rawSmtpPass.replace(/\s+/g, '') : '';

  if (senderConfig && senderConfig.user && senderConfig.pass) {
    const smtpPort = parseInt(senderConfig.port || '465');
    const transporter = nodemailer.createTransport({
      host: senderConfig.host || 'smtp.gmail.com',
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: senderConfig.user,
        pass: senderConfig.pass,
      },
    });

    await transporter.sendMail({
      from: senderConfig.user,
      to: recipient,
      subject: subject,
      html: html,
    });
    console.log(`✅ SMTP cold email successfully dispatched to ${recipient} using custom credentials`);
  } else if (smtpUser && smtpPass) {
    const smtpPort = parseInt(process.env.SMTP_PORT || '465');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: smtpUser,
      to: recipient,
      subject: subject,
      html: html,
    });
    console.log(`✅ SMTP cold email successfully dispatched to ${recipient}`);
  } else {
    console.log(`⚠️ SMTP credentials not configured. SMTP dispatch simulated.`);
  }
  console.log(`==================================================\n`);
}

module.exports = { sendEmail, sendColdEmail };
