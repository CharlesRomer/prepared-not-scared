# Brief: Funnel Builder (PNS)

Read `pns/AGENT_RULES.md` and `pns/STATE.md` first (repo CharlesRomer/OOK_agents, branch master). Reference docs are in `pns/reference/`.

Written by the launch PM agent (Conductor workspace "Prepared Not Scared Launch"). Charles's instructions always win over this doc.

## The launch
- 4-day free live webinar, **Jan 19–22, 2027**. Host **Dr. Stella Immanuel**; co-host **Apostle Tomi Arayomi**.
- Planned times: VIP hour 9 AM PT, general session 10 AM PT each day (1 PM ET / 6 PM UK / 7 PM Lagos). Not final; keep times in config.
- Audience (see `icp_and_offer.md`): faith-driven heads of household, 38–60, US/UK/Nigerian diaspora, preparedness-minded, distrust "the system".
- Paid ads start **Dec 14** (Meta). The registration funnel must be live and tested by **Dec 12–13**.

## Funnel (same pattern as OOK, see `ook_funnel_knowledge.md`)
1. **Registration page (free GA)**: VSL + form. No price or VIP mention on this page.
2. **Qualifier pop-up** after a successful submit (one tap, never blocks registration), like OOK's revenue pop-up. Question TBD with the PM (e.g. household readiness budget).
3. **VIP upsell page ($47)**: VIP hour before each of the 4 days, live Q&A, workbook, replays. Clear "No thanks". **New:** about half of OOK registrants left at /vip without choosing and never saw the calendar or scorecard, so show the calendar add + score link here as well.
4. **Confirmation page**: step 1 add all 4 days to the calendar (Google RRULE COUNT=4 + .ics, VIP versions); step 2 take the **Family Readiness Score** (working name).
5. **Family Readiness Score**: the quiz replacing OOK's scorecard. Profile questions first, then scored questions across the preparedness pillars (power, food & water, medical readiness, security, finances, family command plan, faith). Score out of 100 with per-pillar results. Tool: decide (Typeform like OOK, or built in-house so we own the data).
6. **Later (due ~Jan 9)**: live room page, **$997 checkout** ("Full Spectrum Readiness Protocol"), **one-click ranch upsell** (Full Throttle Preparedness, Mar 11–14, 100 seats, live seat counter, tiers $5K → $7.5K → $10K) with an "Any questions? Our team is on the phone now" click-to-call section, purchase thank-you/onboarding, replay page.

## Hard rules
- **Brand-new stack.** Nothing from OOK or Dr. Stella's sites gets reused: no OOK GHL, Netlify, PostHog, Meta pixel, Whop or Typeform. Charles is creating the new accounts. Until they exist, build with placeholders in one config object and don't deploy.
- **Main domain: preparednotscared.org.** Also owned: preparedbundle.com and preparednotscared.shop (use TBD; likely checkout/product).
- **No medical or health claims anywhere.** No COVID, vaccines, ivermectin/hydroxychloroquine, supplements, "cure", "detox", or "immune". Practical preparedness + faith only. Add a medical disclaimer (educational, not medical advice) next to the earnings disclaimer in the footer. Dr. Stella's history makes the ad account and payment processor the biggest risk in this launch, and Meta may classify the domain as "health & wellness", which restricts tracking. Avoid fear-sensational wording too ("collapse is coming", "grid-down chaos").
- **Charles's design taste** (OOK §4): no "AI template" look (pill tags, glow grids, gradient/shine buttons), uniform, typical landing-page layouts, real photos. Get sign-off on fonts and colours early.
- **SMS consent:** optional unchecked checkbox; carry `sms_consent` to the CRM.
- **Never add commits to a PR you've already reported to Charles.** He merges fast. Open a new PR instead.
- **Secrets:** never commit tokens. Ask Charles to add them as env vars.

## Repo
Start by copying `event/` from the public repo `CharlesRomer/order-of-kings-site` into this repo, and adapt it: 4 days instead of 2, new config, new copy. Keep the OOK fixes listed in `ook_funnel_knowledge.md` §8 (phone widget, early-submit guard, time zones, keepalive POSTs, PII scrubbing, etc.).

## Priority order
1. **By Dec 4 (urgent, unblocks SMS approval):** a placeholder live site on preparednotscared.org with a working registration form (SMS checkbox unchecked + not required, separate WhatsApp checkbox for non-US numbers), plus `/sms`, `/privacy` and `/terms` pages using Viktor's draft text **word for word** (`pns/reference/sms_privacy_terms_a2p_DRAFT_v1.txt`, placeholders left as-is until Charles fills them in). Carriers reject previews and "coming soon" pages. Charles creates the Netlify account and DNS, so give him exact click-by-click steps the moment you need them. Until GHL exists, the form can post to Netlify Forms only.
2. **By Dec 11:** the full registration week funnel (registration page, qualifier pop-up, VIP page, confirmation page, Family Readiness Score), tracking (PostHog + Meta pixel/CAPI once the accounts exist), and full QA by Dec 12. Copy comes from the Copy & Creative agent and Charles. Placeholder copy is fine until then; mark it clearly.
3. **By Jan 9:** live room page, $997 checkout, ranch one-click upsell + call section, thank-you/onboarding, replay page.

## Your board
"PNS - Funnel & Tracking" in Focus (maintained by the PM). Send the PM preview/live URLs and status changes.

## Who to talk to
- PM: Conductor session `10cd921a-9210-496a-811c-1eab0d245a15`
- Copy: the Copy & Creative agent (see `pns/AGENTS.md`)
- CRM/webhooks/Meta: through the Viktor Liaison agent (see `pns/AGENTS.md`)
