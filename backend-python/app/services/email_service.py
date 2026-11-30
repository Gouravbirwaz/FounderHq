import os
import time
from datetime import datetime

# Base Directory for Email static output
EMAILS_DIR = os.path.join("uploads", "emails")
os.makedirs(EMAILS_DIR, exist_ok=True)

# Cohesive dark-mode cyber email template
BASE_TEMPLATE = """<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{subject}</title>
  <style>
    body {{
      background-color: #090a0c;
      color: #a1a1aa;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }}
    .wrapper {{
      width: 100%;
      background-color: #090a0c;
      padding: 40px 20px;
      box-sizing: border-box;
    }}
    .container {{
      max-width: 600px;
      margin: 0 auto;
      background-color: #0c0c0e;
      border: 1px solid #1e1e22;
      border-radius: 24px;
      padding: 40px;
      box-sizing: border-box;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
    }}
    .logo-container {{
      text-align: left;
      margin-bottom: 30px;
    }}
    .logo {{
      display: inline-block;
      background: #ffffff;
      color: #000000;
      padding: 10px 18px;
      border-radius: 14px;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.5px;
      text-decoration: none;
    }}
    .logo span {{
      color: #8b5cf6;
    }}
    h1 {{
      color: #ffffff;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.5px;
      margin-top: 0;
      margin-bottom: 16px;
      line-height: 1.2;
    }}
    p {{
      font-size: 15px;
      line-height: 1.6;
      margin-top: 0;
      margin-bottom: 24px;
      color: #a1a1aa;
    }}
    .accent {{
      color: #ffffff;
      font-weight: bold;
    }}
    .data-card {{
      background-color: #121214;
      border: 1px solid #1e1e22;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 30px;
    }}
    .data-row {{
      display: flex;
      justify-content: space-between;
      border-bottom: 1px solid #1e1e22;
      padding: 12px 0;
    }}
    .data-row:last-child {{
      border-bottom: none;
      padding-bottom: 0;
    }}
    .data-row:first-child {{
      padding-top: 0;
    }}
    .data-label {{
      font-size: 13px;
      font-weight: bold;
      color: #71717a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }}
    .data-value {{
      font-size: 14px;
      font-weight: bold;
      color: #ffffff;
    }}
    .btn {{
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
    }}
    .footer {{
      margin-top: 40px;
      border-t: 1px solid #1e1e22;
      padding-top: 24px;
      text-align: center;
      font-size: 11px;
      color: #52525b;
      letter-spacing: 0.5px;
    }}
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
"""

def send_direct_smtp(recipient: str, subject: str, html_content: str, attachments: list = None) -> bool:
    """Sends email directly via SMTP (e.g. Gmail) with full attachment and TLS support."""
    import smtplib
    import ssl
    import base64
    from email.mime.multipart import MIMEMultipart
    from email.mime.text import MIMEText
    from email.mime.base import MIMEBase
    from email import encoders
    from app.env_loader import load_project_env

    load_project_env(__file__)
    smtp_user = os.getenv("SMTP_USER") or os.getenv("ADMIN_EMAIL")
    raw_pass = os.getenv("SMTP_PASS") or os.getenv("APP_CODE")
    if not smtp_user or not raw_pass:
        print("❌ [Direct SMTP] No credentials configured in .env (ADMIN_EMAIL / APP_CODE)")
        return False

    smtp_pass = raw_pass.replace(" ", "")
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "465"))

    msg = MIMEMultipart("mixed")
    msg["Subject"] = subject
    msg["From"] = f"FounderHQ <{smtp_user}>"
    msg["To"] = recipient

    # Wrap inside BASE_TEMPLATE if not already a full document
    if "<html" not in html_content.lower():
        current_year = datetime.now().year
        full_html = BASE_TEMPLATE.format(subject=subject, content=html_content, year=current_year)
    else:
        full_html = html_content

    msg.attach(MIMEText(full_html, "html"))

    # Process attachments
    if attachments:
        for att in attachments:
            try:
                fname = att.get("filename", "attachment.bin")
                raw_content = att.get("content_base64") or att.get("content")
                if raw_content:
                    if isinstance(raw_content, str):
                        # Strip data URL prefix if present
                        if "," in raw_content:
                            raw_content = raw_content.split(",", 1)[1]
                        file_bytes = base64.b64decode(raw_content)
                    else:
                        file_bytes = raw_content
                    part = MIMEBase("application", "octet-stream")
                    part.set_payload(file_bytes)
                    encoders.encode_base64(part)
                    part.add_header("Content-Disposition", "attachment", filename=fname)
                    msg.attach(part)
                    print(f"📎 Attached file '{fname}' ({len(file_bytes)} bytes)")
            except Exception as att_err:
                print(f"⚠️ [Direct SMTP] Failed to attach '{att.get('filename')}': {att_err}")

    try:
        context = ssl.create_default_context()
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, context=context, timeout=20) as server:
                server.login(smtp_user, smtp_pass)
                server.sendmail(smtp_user, [recipient], msg.as_string())
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as server:
                server.starttls(context=context)
                server.login(smtp_user, smtp_pass)
                server.sendmail(smtp_user, [recipient], msg.as_string())
        print(f"✅ [Direct SMTP] Successfully sent email to {recipient} via {smtp_host}:{smtp_port} with {len(attachments or [])} attachment(s)")
        return True
    except Exception as e:
        print(f"❌ [Direct SMTP] Failed to send email to {recipient}: {e}")
        return False

def save_and_log_email(email: str, subject: str, content: str) -> str:
    """Helper to delegate email to notification-service via RabbitMQ with direct SMTP fallback."""
    url = ""
    print(f"\n==================================================")
    print(f"📧 EMAIL DISPATCH INITIATED FOR: {email}")
    print(f"👉 SUBJECT: {subject}")
    print(f"🔒 EMAIL STORAGE IS DISABLED FOR SECURITY")
    
    # Delegate to the dedicated notification-service via RabbitMQ queue
    published = False
    try:
        from app.services.queue_publisher import publish_event
        published = publish_event(
            event_type="email",
            user_id=None,
            recipient=email,
            template_id="raw_email",
            payload={
                "subject": subject,
                "body": content
            }
        )
    except Exception as e:
        print(f"⚠️ [Email Service] Queue publisher exception: {e}")
    
    if published:
        print(f"✅ EMAIL SUCCESSFULLY DELEGATED TO DEDICATED NOTIFICATION SERVICE FOR {email}")
    else:
        print(f"⚠️ RabbitMQ broker unavailable. Activating direct SMTP fallback...")
        current_year = datetime.now().year
        full_html = BASE_TEMPLATE.format(subject=subject, content=content, year=current_year)
        send_direct_smtp(email, subject, full_html)
        
    print(f"==================================================\n")
    
    return url

async def send_registration_email(email: str, name: str, role: str):
    """Sends registration confirmation email."""
    subject = "Welcome to FounderHQ!"
    content = f"""
    <h1>Access Workspace Granted</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Your identity check has cleared successfully. You are now officially verified and registered as a <span class="accent">{role.upper()}</span> inside the FounderHQ command center.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Registered Name</div>
        <div class="data-value">{name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Ecosystem Role</div>
        <div class="data-value">{role.upper()}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Verification Status</div>
        <div class="data-value" style="color: #10b981;">✓ VERIFIED</div>
      </div>
    </div>
    
    <p>You can now log in, verify your startup metrics, deploy escrows, or browse accreditations.</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="#" class="btn">Enter Command Center</a>
    </div>
    """
    save_and_log_email(email, subject, content)

async def send_stock_purchase_email(email: str, name: str, ticker: str, shares: int, price: float, total_cost: float, cash_balance: float):
    """Sends confirmation for stock purchase."""
    subject = f"Trade Confirmed: Bought {shares} {ticker}"
    content = f"""
    <h1>Trade Execution Confirmation</h1>
    <p>Dear <span class="accent">{name}</span>,</p>
    <p>This email confirms the successful execution of your buy order on our simulated secondary commodities and stock exchange desk.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Ticker Symbol</div>
        <div class="data-value">{ticker}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Transaction Type</div>
        <div class="data-value" style="color: #10b981;">BUY / ACQUISITION</div>
      </div>
      <div class="data-row">
        <div class="data-label">Shares Acquired</div>
        <div class="data-value">{shares} shares</div>
      </div>
      <div class="data-row">
        <div class="data-label">Execution Price</div>
        <div class="data-value">₹{price:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Total Cash Debited</div>
        <div class="data-value">₹{total_cost:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Remaining Balance</div>
        <div class="data-value">₹{cash_balance:,.2f}</div>
      </div>
    </div>
    
    <p>Your portfolio holdings and transaction ledgers have been updated instantly in your dashboard.</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="#" class="btn">View Portfolio Desk</a>
    </div>
    """
    save_and_log_email(email, subject, content)

async def send_investment_email(email: str, name: str, campaign_title: str, amount: float, equity_pct: float, escrow_balance: float):
    """Sends confirmation for investment in a campaign."""
    subject = f"Investment Committed: {campaign_title}"
    content = f"""
    <h1>Escrow Investment Confirmed</h1>
    <p>Dear <span class="accent">{name}</span>,</p>
    <p>Thank you for backing <span class="accent">{campaign_title}</span>. Your capital commitment of <span class="accent">₹{amount:,.2f}</span> is now secured inside the escrow vault registry.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Startup Campaign</div>
        <div class="data-value">{campaign_title}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Capital Committed</div>
        <div class="data-value">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Dilution/Equity Share</div>
        <div class="data-value">{equity_pct:.4f}%</div>
      </div>
      <div class="data-row">
        <div class="data-label">Escrow Ledger Lock</div>
        <div class="data-value" style="color: #06b6d4;">ESCROW-LOCKED</div>
      </div>
    </div>
    
    <p>These funds are legally locked inside the escrow vault and will only be disbursed in milestone-based tranches as specified in the vetting docs.</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="#" class="btn">Track Venture Milestones</a>
    </div>
    """
    save_and_log_email(email, subject, content)

async def send_otp_email(email: str, otp_code: str, action: str = "Verification"):
    """Sends OTP verification code via email."""
    subject = f"Your FounderHQ Code: {otp_code}"
    content = f"""
    <h1>2-Step Verification</h1>
    <p>Please enter the following 6-digit authentication code to verify your <span class="accent">{action}</span> session:</p>
    
    <div class="data-card" style="text-align: center; padding: 30px 15px;">
      <span style="font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #8b5cf6; font-family: monospace;">{otp_code}</span>
    </div>
    
    <p>This code is valid for 10 minutes. If you did not request this code, you can safely ignore this email.</p>
    """
    save_and_log_email(email, subject, content)


async def send_recharge_receipt_email(email: str, name: str, amount: float, method: str, receipt_no: str, new_balance: float):
    """Sends confirmation receipt for a vault recharge."""
    subject = f"Vault Recharge Successful - {receipt_no}"
    content = f"""
    <h1>Vault Recharge Confirmation</h1>
    <p>Dear <span class="accent">{name}</span>,</p>
    <p>We are pleased to inform you that your recharge request has been successfully processed and credited to your personal ecosystem vault balance.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Receipt Number</div>
        <div class="data-value">{receipt_no}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Amount Credited</div>
        <div class="data-value" style="color: #10b981;">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Payment Gateway</div>
        <div class="data-value">{method.upper()}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Updated Vault Cash</div>
        <div class="data-value">₹{new_balance:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Status</div>
        <div class="data-value" style="color: #10b981;">SUCCESSFUL</div>
      </div>
    </div>
    
    <p>You can now use these funds for trading secondary equities or booking paid huddle consultations instantly.</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="#" class="btn">View My Vault</a>
    </div>
    """
    save_and_log_email(email, subject, content)


async def send_huddle_proposal_email(recipient_email: str, recipient_name: str, requester_name: str, proposed_time: str, booking_id: str):
    """Sends a huddle call invitation to the recipient."""
    subject = f"Huddle Invitation from {requester_name}"
    base_url = os.getenv("BASE_URL", "http://localhost:8000").rstrip("/")
    accept_link = f"{base_url}/api/v1/vault/huddle/{booking_id}/respond?status=accepted"
    reject_link = f"{base_url}/api/v1/vault/huddle/{booking_id}/respond?status=rejected"

    content = f"""
    <h1>Huddle Invitation</h1>
    <p>Hello <span class="accent">{recipient_name}</span>,</p>
    <p><span class="accent">{requester_name}</span> invited you to a Huddle consultation call.</p>

    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Invited By</div>
        <div class="data-value">{requester_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Proposed Time</div>
        <div class="data-value">{proposed_time}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Access</div>
        <div class="data-value">Covered by FounderHQ Plan</div>
      </div>
    </div>

    <p>Accepting will immediately provision your Huddle room:</p>

    <div style="margin-top: 30px; text-align: center;">
      <a href="{accept_link}" class="btn" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%) !important; margin-right: 10px; display: inline-block;">Accept &amp; Provision Room</a>
      <a href="{reject_link}" class="btn" style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%) !important; display: inline-block;">Decline</a>
    </div>
    """
    save_and_log_email(recipient_email, subject, content)


async def send_huddle_confirmation_email(email: str, name: str, counterparty_name: str, proposed_time: str, duration: int, cost: float, link: str):
    """Sends confirmation for a scheduled huddle call."""
    subject = "Huddle Call Confirmed: Meeting Room Link Inside"
    content = f"""
    <h1>Huddle Call Confirmed</h1>
    <p>Dear <span class="accent">{name}</span>,</p>
    <p>Your Huddle call with <span class="accent">{counterparty_name}</span> is confirmed under your FounderHQ plan and ready to join.</p>

    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Meeting Partner</div>
        <div class="data-value">{counterparty_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Scheduled Time</div>
        <div class="data-value">{proposed_time}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Duration</div>
        <div class="data-value">{duration} minutes</div>
      </div>
      <div class="data-row">
        <div class="data-label">Billing</div>
        <div class="data-value" style="color: #10b981;">Included in Plan</div>
      </div>
      <div class="data-row">
        <div class="data-label">Call Link</div>
        <div class="data-value" style="color: #06b6d4;">Ready in Huddle</div>
      </div>
    </div>

    <p>You will receive a reminder 30 minutes before the call starts. Click below to open the Huddle room:</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="{link}" class="btn">Join Huddle Room</a>
    </div>
    """
    save_and_log_email(email, subject, content)


async def send_huddle_reminder_email(email: str, name: str, counterparty_name: str, proposed_time: str, link: str):
    """Sends a reminder that a huddle starts in 30 minutes."""
    subject = f"Huddle Reminder: Call with {counterparty_name} starts in 30 mins"
    content = f"""
    <h1>Huddle Call Starting Soon</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>This is a reminder that your Huddle call with <span class="accent">{counterparty_name}</span> is scheduled to begin in <span class="accent">30 minutes</span>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Meeting Partner</div>
        <div class="data-value">{counterparty_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Scheduled Time</div>
        <div class="data-value">{proposed_time}</div>
      </div>
    </div>
    
    <p>Please make sure your microphone and camera permissions are configured before joining.</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="{link}" class="btn">Join Huddle Room</a>
    </div>
    """
    save_and_log_email(email, subject, content)


# ──────────────────────────────────────────────────────────────────────────────
# Fundraise Feature Email Templates
# ──────────────────────────────────────────────────────────────────────────────

async def send_fundraise_application_received_email(email: str, name: str, company_name: str, round_type: str, funding_goal: float):
    """Venture application submission notification."""
    subject = "Application Received, Under Review"
    content = f"""
    <h1>Venture Application Received</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Thank you for submitting your fundraising application for <span class="accent">{company_name}</span>. Our team is reviewing the details.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Round Type</div>
        <div class="data-value">{round_type.upper()}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Target Funding</div>
        <div class="data-value">₹{funding_goal:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Status</div>
        <div class="data-value" style="color: #06b6d4;">UNDER REVIEW</div>
      </div>
    </div>
    
    <p>You will receive a notification as soon as business verification (KYB) and compliance checks are complete.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_kyb_passed_email(email: str, name: str, company_name: str):
    """Notification that business verification checks passed."""
    subject = "KYB Verification Passed"
    content = f"""
    <h1>KYB Verification Passed</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>We are pleased to inform you that the Know-Your-Business (KYB) verification for <span class="accent">{company_name}</span> has passed successfully.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Verification Status</div>
        <div class="data-value" style="color: #10b981;">PASSED</div>
      </div>
    </div>
    
    <p>Your application is now under final manual review by our investment committee. You will be updated shortly.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_approved_email(email: str, name: str, company_name: str, slot_fee: float, duration_minutes: int, checkout_url: str):
    """Application approved, prompt for slot fee payment."""
    subject = "Application Approved! Pay Slot Fee"
    content = f"""
    <h1>Application Approved!</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Fantastic news! Your fundraising application for <span class="accent">{company_name}</span> has been approved. To schedule your live fundraising session, please pay the slot fee from your Vault balance.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Duration Requested</div>
        <div class="data-value">{duration_minutes} minutes</div>
      </div>
      <div class="data-row">
        <div class="data-label">Slot Fee Due</div>
        <div class="data-value" style="color: #10b981;">₹{slot_fee:,.2f}</div>
      </div>
    </div>
    
    <p>Click the button below to complete your slot fee payment via Vault:</p>
    <div style="margin-top: 30px; text-align: center;">
      <a href="{checkout_url}" class="btn">Pay Slot Fee via Vault</a>
    </div>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_rejected_email(email: str, name: str, company_name: str, reason: str):
    """Application rejected notice."""
    subject = "Application Update"
    content = f"""
    <h1>Fundraising Application Update</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Thank you for your interest in raising capital on FounderHQ. Unfortunately, after reviewing your application for <span class="accent">{company_name}</span>, we are unable to proceed at this time.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Decision</div>
        <div class="data-value" style="color: #ef4444;">DECLINED</div>
      </div>
    </div>
    
    <p><span class="accent">Reason:</span> {reason}</p>
    <p>If you have any questions or would like to re-apply in the future, please reach out to support.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_info_requested_email(email: str, name: str, company_name: str, message: str):
    """Venture needs to provide more info."""
    subject = "More Information Needed"
    content = f"""
    <h1>Additional Information Required</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Our team is reviewing the fundraising application for <span class="accent">{company_name}</span>, and we need a few more details before we can make a decision.</p>
    
    <div class="data-card">
      <p style="margin: 0; color: #ffffff;">{message}</p>
    </div>
    
    <p>Please update your application form or reply directly to this email with the requested information.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_payment_confirmed_email(email: str, name: str, company_name: str, amount: float, payment_id: str):
    """Slot fee payment confirmation receipt."""
    subject = "Slot Fee Payment Confirmed"
    content = f"""
    <h1>Slot Fee Paid Successfully</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>We have successfully received your slot fee payment for <span class="accent">{company_name}</span>. Your slot is now locked.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Amount Paid</div>
        <div class="data-value">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Transaction ID</div>
        <div class="data-value">{payment_id}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Status</div>
        <div class="data-value" style="color: #10b981;">PAID</div>
      </div>
    </div>
    
    <p>Our team will contact you shortly to schedule your live pitching session.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_session_scheduled_email(email: str, name: str, company_name: str, scheduled_at: str, duration_minutes: int):
    """Fundraise session scheduled."""
    subject = "Session Scheduled!"
    content = f"""
    <h1>Fundraising Session Scheduled</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Your live fundraising session for <span class="accent">{company_name}</span> has been officially scheduled!</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Scheduled Time</div>
        <div class="data-value">{scheduled_at}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Duration</div>
        <div class="data-value">{duration_minutes} minutes</div>
      </div>
    </div>
    
    <p>Please ensure you are online at least 10 minutes prior to the start time to test your connection.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_session_reminder_email(email: str, name: str, company_name: str, scheduled_at: str, session_id: str):
    """24h reminder to session watchers."""
    subject = f"24h Reminder: {company_name} going live tomorrow"
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    link = f"{base_url}/fundraise/sessions/{session_id}"
    
    content = f"""
    <h1>Starting in 24 Hours</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>This is a reminder that the live fundraising session for <span class="accent">{company_name}</span> is starting in <span class="accent">24 hours</span>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Scheduled Time</div>
        <div class="data-value">{scheduled_at}</div>
      </div>
    </div>
    
    <div style="margin-top: 30px; text-align: center;">
      <a href="{link}" class="btn">View Pitch Details</a>
    </div>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_session_live_email(email: str, name: str, company_name: str, session_id: str):
    """Session is now live, join now."""
    subject = f"{company_name} is LIVE! Join now"
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    link = f"{base_url}/fundraise/sessions/{session_id}/live"
    
    content = f"""
    <h1>Session is now LIVE!</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>The live fundraising session for <span class="accent">{company_name}</span> has just started. Join the room to ask questions, view the live pitch, and make a pledge.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Status</div>
        <div class="data-value" style="color: #ef4444; font-weight: bold; animation: pulse 2s infinite;">● LIVE</div>
      </div>
    </div>
    
    <div style="margin-top: 30px; text-align: center;">
      <a href="{link}" class="btn">Join Live Session</a>
    </div>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_pledge_confirmed_email(email: str, name: str, company_name: str, amount: float):
    """Investor pledge authorization notification."""
    subject = "Pledge Authorized"
    content = f"""
    <h1>Pledge Authorized Successfully</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Thank you for submitting a pledge for <span class="accent">{company_name}</span>. Your pledge has been authorized via Stripe.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Amount Pledged</div>
        <div class="data-value">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Pledge Status</div>
        <div class="data-value" style="color: #10b981;">AUTHORIZED</div>
      </div>
    </div>
    
    <p>Your card has NOT been charged yet. Funds will only be captured if the venture successfully hits their soft cap by the end of the round.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_round_success_email(email: str, name: str, company_name: str, total_raised: float, investor_count: int, round_type: str):
    """Venture round successfully closed."""
    subject = f"Fundraising Round Successful: {company_name}"
    content = f"""
    <h1>Congratulations! Round Successful</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>Fantastic achievement! Your fundraising round for <span class="accent">{company_name}</span> successfully completed and met the funding goals.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Total Raised</div>
        <div class="data-value" style="color: #10b981;">₹{total_raised:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Total Investors</div>
        <div class="data-value">{investor_count}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Round Type</div>
        <div class="data-value">{round_type.upper()}</div>
      </div>
    </div>
    
    <p>Our team is processing the Stripe transactions and transferring the funds to your connected Stripe account (after platform fees). You will receive disbursement confirmations soon.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_investor_charged_email(email: str, name: str, company_name: str, amount: float, round_type: str, payment_intent_id: str):
    """Investor charged notice (pledge captured)."""
    subject = f"Pledge Charged - {company_name}"
    content = f"""
    <h1>Pledge Charged</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>The fundraising round for <span class="accent">{company_name}</span> has closed successfully. As a result, your authorized pledge has now been captured and processed.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Amount Charged</div>
        <div class="data-value">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Round Type</div>
        <div class="data-value">{round_type.upper()}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Stripe Charge ID</div>
        <div class="data-value">{payment_intent_id}</div>
      </div>
    </div>
    
    <p>The venture will be in touch with share certificates, SAFE agreements, or revenue share terms as applicable.</p>
    """
    save_and_log_email(email, subject, content)


async def send_fundraise_round_failed_email(email: str, name: str, company_name: str, amount: float):
    """Round closed below soft cap, pledges cancelled."""
    subject = f"Refund Notice: {company_name} Round Closed"
    content = f"""
    <h1>Fundraising Round Unsuccessful</h1>
    <p>Hello <span class="accent">{name}</span>,</p>
    <p>The fundraising round for <span class="accent">{company_name}</span> has closed without meeting its soft cap goal.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Pledge Released</div>
        <div class="data-value">₹{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Status</div>
        <div class="data-value" style="color: #ef4444;">CANCELLED / RELEASED</div>
      </div>
    </div>
    
    <p>As per our funding terms, your pledge authorization has been released and cancelled. Your card has NOT been charged, and no funds were captured.</p>
    """
    save_and_log_email(email, subject, content)


# ─── Institutional SAFE & Deal Desk Email Dispatches ─────────────────────────

async def send_safe_created_email(
    email: str,
    investor_name: str,
    company_name: str,
    amount: float,
    currency: str,
    valuation_cap: float,
    safe_link: str
):
    """Fired when founder drafts a SAFE agreement pending investor signature."""
    subject = f"Action Required: SAFE Agreement for {company_name} Ready for Execution"
    symbol = "₹" if currency == "INR" else "$"
    content = f"""
    <h1>SAFE Agreement Ready For Signature</h1>
    <p>Hello <span class="accent">{investor_name}</span>,</p>
    <p><span class="accent">{company_name}</span> has issued a standard Y Combinator Post-Money SAFE note for your review and digital execution.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Venture</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Investment Amount</div>
        <div class="data-value" style="color: #10b981;">{symbol}{amount:,.2f} {currency}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Post-Money Cap</div>
        <div class="data-value" style="color: #f5c563;">{symbol}{valuation_cap:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Agreement Type</div>
        <div class="data-value">YC POST-MONEY SAFE (MFN + PRO-RATA)</div>
      </div>
    </div>
    
    <p>You can review the full legal provisions and execute your electronic signature directly inside the FounderHQ Deal Desk:</p>
    <p style="text-align: center; margin: 30px 0;">
      <a href="{safe_link}" class="btn">Review & Execute SAFE Note</a>
    </p>
    """
    save_and_log_email(email, subject, content)


async def send_safe_signed_email(
    email: str,
    recipient_name: str,
    company_name: str,
    signer_name: str,
    signer_role: str,
    signature_hash: str,
    safe_link: str
):
    """Fired when one party affixes their verified electronic signature."""
    subject = f"Signature Affixed: {company_name} SAFE Note Signed by {signer_name}"
    content = f"""
    <h1>Electronic Signature Affixed</h1>
    <p>Hello <span class="accent">{recipient_name}</span>,</p>
    <p><span class="accent">{signer_name}</span> ({signer_role.capitalize()}) has officially executed their electronic signature on the SAFE agreement for <span class="accent">{company_name}</span>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Signatory</div>
        <div class="data-value">{signer_name} ({signer_role.upper()})</div>
      </div>
      <div class="data-row">
        <div class="data-label">Signature Hash</div>
        <div class="data-value" style="font-family: monospace; color: #10b981;">{signature_hash}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Verification Standard</div>
        <div class="data-value">ESIGN & UETA CRYPTOGRAPHIC AUDIT</div>
      </div>
    </div>
    
    <p style="text-align: center; margin: 30px 0;">
      <a href="{safe_link}" class="btn">View Updated Agreement</a>
    </p>
    """
    save_and_log_email(email, subject, content)


async def send_safe_executed_email(
    email: str,
    recipient_name: str,
    company_name: str,
    amount: float,
    currency: str,
    valuation_cap: float,
    founder_name: str,
    investor_name: str,
    safe_link: str
):
    """Fired when both signatures are affixed and the SAFE is fully executed."""
    subject = f"Executed & Binding: {company_name} SAFE Agreement Closed"
    symbol = "₹" if currency == "INR" else "$"
    content = f"""
    <h1 style="color: #10b981;">SAFE Agreement Fully Executed</h1>
    <p>Hello <span class="accent">{recipient_name}</span>,</p>
    <p>All required signatures have been affixed. The Y Combinator Post-Money SAFE agreement for <span class="accent">{company_name}</span> is now <strong>legally binding and fully executed</strong>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Purchase Amount</div>
        <div class="data-value" style="color: #10b981;">{symbol}{amount:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Valuation Cap</div>
        <div class="data-value" style="color: #f5c563;">{symbol}{valuation_cap:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Founder Signatory</div>
        <div class="data-value">{founder_name} ✓</div>
      </div>
      <div class="data-row">
        <div class="data-label">Investor Signatory</div>
        <div class="data-value">{investor_name} ✓</div>
      </div>
      <div class="data-row">
        <div class="data-label">Legal Status</div>
        <div class="data-value" style="color: #10b981; font-weight: 800;">FULLY EXECUTED & SEALED</div>
      </div>
    </div>
    
    <p style="text-align: center; margin: 30px 0;">
      <a href="{safe_link}" class="btn">Download Executed Contract</a>
    </p>
    """
    save_and_log_email(email, subject, content)


# ─── Monthly Investor Updates Email Dispatch ─────────────────────────────────

async def send_investor_update_email(
    email: str,
    recipient_name: str,
    company_name: str,
    month_year: str,
    mrr: float,
    cash_in_bank: float,
    net_burn: float,
    runway_months: float,
    highlights: list,
    asks: list,
    update_link: str
):
    """Fired when founder broadcasts a monthly investor update."""
    subject = f"Investor Update: {company_name} — {month_year}"
    highlights_html = "".join([f"<li style='margin-bottom: 8px;'>{h}</li>" for h in highlights[:4]])
    asks_html = "".join([f"<li style='margin-bottom: 8px;'>★ {a}</li>" for a in asks[:3]])
    
    content = f"""
    <h1>Monthly Update: {month_year}</h1>
    <p>Hello <span class="accent">{recipient_name}</span>,</p>
    <p><span class="accent">{company_name}</span> has published their monthly investor update and financial vitals scorecard.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Current MRR</div>
        <div class="data-value" style="color: #10b981;">${mrr:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Cash In Bank</div>
        <div class="data-value">${cash_in_bank:,.2f}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Monthly Net Burn</div>
        <div class="data-value" style="color: #ef4444;">${net_burn:,.2f}/mo</div>
      </div>
      <div class="data-row">
        <div class="data-label">Runway</div>
        <div class="data-value" style="color: #f5c563; font-weight: 800;">{runway_months} Months</div>
      </div>
    </div>
    
    <h3 style="color: #ffffff; font-size: 16px; margin: 20px 0 10px;">🚀 Highlights & Wins</h3>
    <ul style="color: #a1a1aa; font-size: 14px; line-height: 1.6; padding-left: 20px;">
      {highlights_html}
    </ul>
    
    <h3 style="color: #f5c563; font-size: 16px; margin: 20px 0 10px;">🤝 How Angels Can Help</h3>
    <ul style="color: #ffffff; font-size: 14px; line-height: 1.6; padding-left: 20px;">
      {asks_html}
    </ul>
    
    <p style="text-align: center; margin: 30px 0;">
      <a href="{update_link}" class="btn">View Full Report & Respond</a>
    </p>
    """
    save_and_log_email(email, subject, content)


# ─── DocSend Pitch Deck View Alert ───────────────────────────────────────────

async def send_docsend_view_alert_email(
    email: str,
    founder_name: str,
    document_title: str,
    viewer_email: str,
    viewer_firm: str,
    duration_seconds: int,
    completion_percent: float,
    vault_link: str
):
    """Fired when an investor opens and views a pitch deck in Document Vault."""
    subject = f"Pitch Deck Alert: {viewer_email} viewed '{document_title}'"
    mins = duration_seconds // 60
    secs = duration_seconds % 60
    time_str = f"{mins}m {secs}s" if mins > 0 else f"{secs}s"
    
    content = f"""
    <h1 style="color: #06b6d4;">Pitch Deck Viewer Activity</h1>
    <p>Hello <span class="accent">{founder_name}</span>,</p>
    <p>An investor is currently reviewing your pitch deck <span class="accent">'{document_title}'</span>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Viewer Email</div>
        <div class="data-value" style="color: #f5c563;">{viewer_email}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Affiliated Firm</div>
        <div class="data-value">{viewer_firm or 'Angel / Syndicate'}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Time Spent Reading</div>
        <div class="data-value" style="color: #10b981;">{time_str}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Deck Completion</div>
        <div class="data-value">{completion_percent}%</div>
      </div>
      <div class="data-row">
        <div class="data-label">Dynamic Watermark</div>
        <div class="data-value" style="color: #10b981;">ENABLED (Anti-Leak)</div>
      </div>
    </div>
    
    <p>You can inspect slide-by-slide drop-off analytics or manage link permissions in your Document Vault:</p>
    <p style="text-align: center; margin: 30px 0;">
      <a href="{vault_link}" class="btn">Open DocSend Telemetry</a>
    </p>
    """
    save_and_log_email(email, subject, content)


# ─── AI Deal Memo Alert ───────────────────────────────────────────────────────

async def send_deal_memo_alert_email(
    email: str,
    founder_name: str,
    company_name: str,
    score: int,
    tier: str,
    memo_link: str
):
    """Fired when an institutional deal memo is generated for a venture."""
    subject = f"Diligence Alert: Institutional Deal Memo Synthesized for {company_name}"
    content = f"""
    <h1 style="color: #f5c563;">Venture Audit Scorecard Ready</h1>
    <p>Hello <span class="accent">{founder_name}</span>,</p>
    <p>FounderHQ's Autonomous Venture Diligence Engine has synthesized an institutional 1-page investment memo for <span class="accent">{company_name}</span>.</p>
    
    <div class="data-card">
      <div class="data-row">
        <div class="data-label">Company</div>
        <div class="data-value">{company_name}</div>
      </div>
      <div class="data-row">
        <div class="data-label">Venture Conviction Score</div>
        <div class="data-value" style="color: #f5c563; font-size: 18px;">{score} / 100</div>
      </div>
      <div class="data-row">
        <div class="data-label">Syndicate Tier</div>
        <div class="data-value" style="color: #10b981;">{tier}</div>
      </div>
      <div class="data-row">
        <div class="data-label">5-Axis Audit</div>
        <div class="data-value">TAM, MOAT, TRACTION, TEAM, VELOCITY</div>
      </div>
    </div>
    
    <p style="text-align: center; margin: 30px 0;">
      <a href="{memo_link}" class="btn">View 1-Page Deal Memo</a>
    </p>
    """
    save_and_log_email(email, subject, content)



