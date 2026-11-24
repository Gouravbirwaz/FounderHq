import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const {
            company_info = {},
            lead_sample = {},
            campaign_tone = "Professional",
            campaign_type = "B2B SaaS / Product Demo",
            custom_instructions = "",
            service_description = ""
        } = body;

        const companyName = company_info.name || "Founder Venture";
        const companyDesc = company_info.description || "";
        const website = company_info.website || "";
        const senderEmail = company_info.senderEmail || "outbound@founderhq.io";
        const leadName = lead_sample.name || "there";
        const leadCompany = lead_sample.company || "your team";
        const leadRole = lead_sample.role || "Executive Leadership";
        const leadIndustry = lead_sample.industry || "Technology";
        const instructions = custom_instructions || service_description || "";

        // 1. Try Gemini API directly if key is present
        const apiKey = process.env.GEMINI_API_KEY;
        if (apiKey) {
            const prompt = `You are an elite cold email copywriter crafting high-converting outbound outreach for an entrepreneur.

COMPANY INFORMATION:
Name: ${companyName}
Industry: ${company_info.industry || "Technology"}
Website: ${website}
Description: ${companyDesc}
Sender: ${senderEmail}

PROSPECT INFORMATION:
Name: ${leadName}
Company: ${leadCompany}
Role: ${leadRole}
Industry: ${leadIndustry}

CAMPAIGN PARAMETERS:
Objective: ${campaign_type}
Communication Tone: ${campaign_tone}
Entrepreneur's Custom Instructions: ${instructions}

TASK:
Write a personalized, conversion-focused cold email tailored to ${leadName} at ${leadCompany}.
Incorporate the entrepreneur's exact custom instructions and value proposition.
Do NOT use generic cliches like "Hope this email finds you well" or "In today's fast-paced world".
Make it punchy, authentic, and founder-led.
Use {{lead_name}}, {{lead_company}}, {{lead_role}} placeholders where appropriate.

OUTPUT FORMAT:
Return ONLY a strict JSON object with these keys:
{
  "subject": "Compelling subject line",
  "body_html": "<p>Paragraph 1...</p><p>Paragraph 2...</p><p>Call to action...</p>",
  "preview_text": "Short 1-line preview hook",
  "cta_label": "Button text (e.g. Schedule 10-Min Briefing)",
  "cta_url": "${website || '#'}"
}`;

            const models = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-flash-latest"];
            for (const model of models) {
                try {
                    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }],
                            generationConfig: {
                                responseMimeType: "application/json",
                                temperature: 0.7,
                                maxOutputTokens: 2048
                            }
                        })
                    });

                    if (resp.ok) {
                        const json = await resp.json();
                        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
                        if (text) {
                            const parsed = JSON.parse(text);
                            if (parsed.subject && parsed.body_html) {
                                return NextResponse.json(parsed);
                            }
                        }
                    }
                } catch (e) {
                    // Try next model or fallback
                }
            }
        }

        // 2. Intelligent Custom Engine Fallback (guarantees tailored output without failure)
        let subject = "";
        let hook = "";
        let value = "";
        let cta = "";

        if (campaign_type.includes("Fundrais") || instructions.toLowerCase().includes("invest")) {
            subject = `Intro: ${companyName} | Strategic Briefing & Allocation`;
            hook = `I am reaching out following your active investments and market positioning across ${leadCompany} in ${leadIndustry}.`;
            value = instructions || companyDesc || `We are scaling ${companyName} to solve core bottlenecks in ${leadIndustry}. We are currently opening a strategic allocation cohort for select institutional and angel partners.`;
            cta = "Would you be open to a 10-minute introductory call next week to review our traction and materials?";
        } else if (campaign_type.includes("Partner") || instructions.toLowerCase().includes("partner")) {
            subject = `Strategic Alignment: ${companyName} & ${leadCompany}`;
            hook = `I follow ${leadCompany}'s moves in ${leadIndustry} closely and see strong mutual leverage between our platforms.`;
            value = instructions || companyDesc || `At ${companyName}, we provide complementary capabilities designed to unlock immediate operational scale.`;
            cta = `Given your oversight as ${leadRole}, let me know if Thursday or Friday afternoon works for a brief 10-minute briefing.`;
        } else {
            subject = `Solving operational bottlenecks for ${leadCompany}`;
            hook = `I am reaching out to you directly in your capacity as ${leadRole} at ${leadCompany}.`;
            value = instructions || companyDesc || `At ${companyName}, we build high-impact systems that give fast-moving teams an unfair execution advantage.`;
            cta = "Do you have 10 minutes next week to evaluate whether this aligns with your current roadmap?";
        }

        const body_html = `
            <p style="margin-bottom: 16px;">Dear {{lead_name}},</p>
            <p style="margin-bottom: 16px;">${hook}</p>
            <p style="margin-bottom: 16px;">${value}</p>
            <p style="margin-bottom: 20px;">${cta}</p>
            <p style="margin-bottom: 4px; font-weight: 600;">Sincerely,</p>
            <p style="margin: 0; color: #64748b;">
                ${senderEmail}<br/>
                <strong>${companyName}</strong> ${website ? `· <a href="${website}" style="color: #6366f1; text-decoration: none;">${website}</a>` : ""}
            </p>
        `;

        return NextResponse.json({
            subject,
            body_html,
            preview_text: `Outbound inquiry from ${companyName} to ${leadCompany}`,
            cta_label: "Schedule 10-Min Briefing",
            cta_url: website || "#"
        });
    } catch (error: any) {
        return NextResponse.json({
            error: "Failed to process template generation",
            detail: error?.message || String(error)
        }, { status: 500 });
    }
}
