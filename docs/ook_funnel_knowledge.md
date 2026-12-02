# OOK "Designed Backwards" webinar funnel: knowledge doc for the next launch

Source: website/funnel agent transcript (Conductor session `dad7a12f…`, Nov 24 – Dec 1, 2026), plus the briefs Charles and Viktor handed it (conversion brief, revenue-question rev1–rev3, /confirmed brief, Meta tracking spec, copy review).
Purpose: reuse for **"Prepared, Not Scared 2027"** (4-day webinar, Dr. Stella Emmanuel, free GA / $47 VIP / $1K base offer direct checkout / $5K upsell).
**Secrets:** several tokens were pasted into that chat (Typeform personal token, Meta CAPI token, PostHog personal API key, Viktor webhook token). None are reproduced here. Where they live is noted below. All should be treated as leaked and rotated.

---

## 0. One-paragraph summary

A static 3-page funnel (`/` registration → `/vip` $47 upsell → `/confirmed`) lives in the `event/` folder of the GitHub repo `CharlesRomer/order-of-kings-site`. It deploys as its **own Netlify site** (`ook-event`, base directory `event`) on `event.orderofkings.org` (GoDaddy CNAME). Two Netlify functions run behind it: `register` forwards to the GHL inbound webhook and Meta CAPI, and `geo` returns the visitor's country for the phone picker. The VIP checkout is a Whop link with the email prefilled. The scorecard is a Typeform. PostHog shares a project with orderofkings.org and is identified by email. Meta pixel + CAPI events are deduplicated with a shared event ID. A cookie-based 50/50 hero A/B test runs on the page, a PostHog flag acts as a kill switch for the post-registration revenue popup, and an `analytics.js` layer handles deep friction tracking. About 37 PRs (#15–#51) were shipped over 8 days, almost all driven by Charles's design and copy feedback.

---

## 1. Funnel architecture

### Pages and URLs
| Page | URL | File | Purpose |
|---|---|---|---|
| Registration (free GA) | `https://event.orderofkings.org/` | `event/index.html` | Single conversion: register. Primary Meta conversion `CompleteRegistration`. |
| VIP upsell ($47) | `/vip` | `event/vip.html` | One-time offer shown immediately after registering. "Yes" → Whop; "No thanks" → `/confirmed`. |
| Confirmation (free) | `/confirmed` | `event/confirmed.html` | 2 steps: add to calendar, take scorecard. |
| Confirmation (VIP) | `/confirmed?vip=1` | same | Whop's after-checkout redirect. Shows VIP badge, VIP hour, VIP calendar links, fires `Purchase`. |
| Calendar files | `/designed-backwards.ics`, `/designed-backwards-vip.ics` | static | Apple/Outlook. Free = 2 events; VIP = 4 events (2 sessions + 2 VIP hours). 30-min reminder. Times hard-coded in UTC. |
| QA overrides | `/?hero=control`, `/?hero=variant`, `?rq=first|post|off|popup`, `?internal=1` / `?internal=0` | — | Force A/B arm, revenue-question mode, opt a browser out of/into tracking. |
| Scorecard | `https://form.typeform.com/to/V52bbKdg` | Typeform | Linked from `/confirmed` with hidden fields. |
| VIP checkout | `https://whop.com/checkout/plan_5xcBNAqhnkyuj?email=<urlencoded>` | Whop | $47. After-checkout redirect must be `https://event.orderofkings.org/confirmed?vip=1`. |

Pretty URLs (`/vip` → `vip.html`) come from Netlify by default. Side effect: the event pages are also reachable at `orderofkings.org/event/`, which is harmless.

### Flow
1. Ad (UTM-tagged) → `/` → form submit.
2. Submit → (a) Netlify Forms backup POST (`form-name=registration`), (b) `/.netlify/functions/register` → GHL webhook + Meta CAPI, in parallel.
3. Browser fires PostHog `identify` + `event_registered` + pixel `CompleteRegistration` (shared `meta_event_id`), waits 350 ms.
4. **Revenue popup** (default mode `popup`): "Your seat is saved ✓ / One last tap: what's your business revenue?" → answer or Skip → ~0.5 s → `/vip`.
5. Redirect to `vip#r=<base64url JSON {first_name,last_name,email,phone,at}>`. The fragment is stripped from the address bar right away and the data is also stored in sessionStorage + localStorage (`eb_reg`, 3-day expiry).
6. `/vip`: "Yes, add VIP for $47" → POST `vip_checkout_started` to `register` (fetch keepalive) → Whop with `?email=`. "No thanks, continue with free general admission" → `/confirmed`.
7. Whop → `/confirmed?vip=1` (Whop may append `receipt_id`/`payment_id`/`membership_id`/`checkout_id`; these are used as the Purchase event ID).

### Registration page (`/`), final section order
1. **Header/nav**: logo + "Save my seat" button (outlined in control, solid blue in variant). Mobile sticky CTA `#mCta` appears once the form scrolls off screen.
2. **Hero** (two A/B arms, see §3):
   - Control: label "Free 2-day live workshop for business owners · Dec 8 & 9". H1 "**Stuck** in the **business**. No clarity on your **assignment** from **God**. Further from Him than you want to be. Your **life** is screaming for an **operating system.**" Keywords in blue with a subtle glow; "operating system." has a hand-drawn gold pencil underline (#EFBF04, SVG with feTurbulence texture, draws in on load). Subhead: "If faith and work feel like two different lives, and some part of you wonders if you're letting God down, you're not the only one. Two live sessions with Dan Romer to find the operating system underneath it, and put it in place."
   - Variant v2 (`hero_copy=variant_v2`, from Dec 1 ~05:00 UTC): small blue label "Free 2-day live workshop for Christian business owners", H1 "Build a business that runs without you, and get your family and faith back in order.", subline "Two live sessions with Dan Romer · Dec 8 & 9, 10 AM PT. The order of priorities that lets an owner step back from the business without losing his family or his faith.", plus a full-width "Save my free seat →" button above the video on mobile.
   - Below the headline: VSL (Wistia `poaqbg8ztn`, 9:17) on the left with a slim one-row "When / Time / Format" strip under it (about 45 px tall); the form on the right, sticky while scrolling.
   - Form: Full name, Email, Mobile (intl-tel-input flag picker), SMS consent checkbox, honeypot `company`, submit "Save my free seat", reassurance "Free. Join link sent by email.", countdown line ("Day 1 starts in 14d 03h…").
3. **Sound familiar?** "You tried X → Y happened" rows (5, including the isolation row "You looked for someone who gets it → Found men who get the business, or men who get the faith. Never both."). Closer: "Every fix pulled from somewhere else. None of them were ever part of one system. That's why nothing stuck."
4. **The Big Idea** (2 columns, compacted from 1,812 px to 1,032 px tall): story (Noah/Moses/Solomon, "Most of us have flipped it", "Here's the catch") on the left. On the right, a "Designed backwards" Root/Trunk/Fruit box with a **red glow** (the problem) ↓ "The Kings Operating System" box in blue (Faith OS / Family OS / Finance OS). Then "Same hours. Same business. Just running on a system now, not just you." and Matthew 6:33.
5. **What you'll get** (3 outcomes; #02 "Where your operating system is broken — your Faith, Family and Finance, measured with your own scorecard").
6. **Agenda** Day 1 / Day 2 (roman-numeral lists, outcome titles). Day 2 = "Installing the Operating System". Bullets include "Learn the Kings Operating System…" and "Get 3–4 tools for this week — the start of your Faith, Family and Finance OS".
7. **"What changes when the order flips"**: member-proof placeholder with an unattributed sales-call quote ("little fish in a very little pond", captioned "a business owner, describing it on a call with our team"). Still needs real named testimonials.
8. CTA band ("You don't need to do less. You need to run it on a system, not just willpower.").
9. **Who it's for** (Not for you if / Built for you if).
10. **Your host**: Dan headshot with a family photo overlapping its bottom-right corner, tilted (~92% of the column). Bio uses the main site's wording.
11. **Objection CTA**: "I don't have time for this right now".
12. **Everything included when you register** (replaced the Free vs VIP comparison).
13. **FAQ** (`<details>`). "Will there be an offer? Yes. Dan will share how you can keep going with him and a room of men in the Order of Kings…" (no "no pitch" claims anywhere).
14. **Final CTA**: "It's not too late. Come get the operating system for the life you already know is right."
15. **Footer**: Privacy Policy · SMS Terms links + full FTC earnings disclaimer (§2).

Every section ends with a "Save my free seat →" button (`data-to-form`). These scroll to the form and focus Full name synchronously, which is needed for iOS and in-app keyboards.

**Mobile order:** headline → VSL → When/Time/Format → form. Charles first wanted the form first, then changed it to VSL first in PR #37. The variant adds the hero button above the video. No horizontal scroll at 280–430 px.

### VIP page (`/vip`)
- **No header/logo.** In its place is a 16 px animated "loading" bar across the top (blue→gold, fills to ~88% with a moving shine) so the page feels like it is "still confirming".
- H1: "Almost done… what **level of access** do you want?" Sub starts "We're confirming your general admission registration now…".
- VIP VSL (Wistia `fn9m5ehp42`, 4:38, gold player colour `b8945a`) on the left; $47 offer box on the right.
- Offer: a VIP hour with Dan 60 min before each session (9 AM PT), live Q&A, a workbook. "Why" copy: "On a live call with a few hundred men, Dan can teach the framework, but there's no room to slow down, take questions, and go deeper… The VIP hour is a smaller room with Dan before each session…"
- Buttons: solid muted-gold "Yes, add VIP for $47" (×2) and a clear secondary button "No thanks, continue with free general admission" (×2), with "Your free seat is saved either way." underneath.
- VIP FAQ, e.g. "Is it the same content as the main session? No. The main session teaches the framework to everyone. The VIP hour goes deeper, with live Q&A with Dan and a workbook…"
- Champagne-gold accents scoped to `[data-page="vip"]` only: glow behind the headline, gold gradient text on the key phrase and price, a thin gold border/halo on the video and offer box, gold checkmarks.
- Greets by first name from `reg` (`data-fill="first-name"`).

### Confirmation page (`/confirmed`), final (PRs #48–#50)
- "You're in." Subline: "Two things to do before Day 1. Your join link is on its way by email." A VIP badge shows when `?vip=1`.
- The "Seat saved → Upgrade → Confirmation" strip is hidden on mobile.
- **Two identical step cards** (side by side at ≥768 px, stacked on mobile), each with a big blue numbered dot:
  - **Step 1** "Add both days to your calendar": button "Add to Google Calendar" (Google icon, one link with `RRULE:FREQ=DAILY;COUNT=2`). Apple/Outlook (.ics) and the VIP Google link appear as plain links. A mini calendar box lists Day 1/Day 2 times in local time (plus the VIP hour for buyers).
  - **Step 2** "Get your Operating System score": button "Get my score →". A **score preview card** shows "? / 25" bars with dashed borders (deliberately not realistic) and "+ your weakest area". A yellow tilted "3 MINS" circle badge sits on the top-right corner. The agent advised 5 mins, since real completion is ~5–7.5 min; Charles kept 3.
- Time-zone line: "Dates and times above are shown in your time zone (X). Fixed time: **10 AM Pacific / 1 PM Eastern**" (VIP: "VIP hour 9 AM Pacific / 12 PM Eastern").
- Then the texts/spam note, the OOK block ("Already know you want more than two days?"; `showApplySection` exists but is off by default), and the footer.
- **Removed over time:** day video-style cards with custom thumbnails (Dan cut out with rembg in front of "BACKWARDS"/"INSTALL"/a whiteboard), the bouncing scroll arrow, the "Send her the details" wife step, the "you're in" video slot, and the yellow time chips.

### Redirect and state rules (learned the hard way)
- VIP view is shown **only** when the URL has `?vip=1`, never from stored state (bug fixed in PR #29).
- Anyone can type `?vip=1`. It only changes the display, so VIP access (the Zoom link) must come only from Whop purchase data.
- Purchase fires once per buyer via the localStorage guard `ook_vip_purchase_<id>`.

---

## 2. Tech stack and infra

### Repo and hosting
- **Repo:** `github.com/CharlesRomer/order-of-kings-site`, default branch `main`. The event funnel is self-contained in `event/`: `index.html`, `vip.html`, `confirmed.html`, `event.css`, `event.js`, `analytics.js`, `img/` (logo, Dan headshot, family photo, `gcal.png`, old day thumbs), the two `.ics` files, `netlify.toml`, `netlify/functions/register.js`, `netlify/functions/geo.js`, `README.md`.
- The main site (orderofkings.org) lives at the repo root: `index.html`, `styles.css`, `script.js`, `copy-variants.js`, `netlify/functions/typeform-webhook.js`, `/book`, `/thank-you`. **It must not be touched.** The main site's application Typeform is `HFwJlLZg` ("The Orders Of Kings"); never edit it.
- **Netlify:** a separate site `ook-event` (`ook-event.netlify.app`), imported from the same repo, branch `main`, **Base directory `event`**, build command blank. `event/netlify.toml`: `publish="."`, `functions="netlify/functions"`, esbuild bundler, headers `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`. Forms detection is enabled (form name `registration`). Deploy previews are at `deploy-preview-<PR>--ook-event.netlify.app`. They are sometimes stale, and their toolbar covers buttons.
- **Why a separate site:** it isolates the live main funnel. The main site had no redirects file, and adding a host-based rule there was judged riskier.
- **Env vars on `ook-event`** (all marked secret, scope Functions): `GHL_EVENT_WEBHOOK_URL`, `META_CAPI_TOKEN`, `META_TEST_EVENT_CODE` (only while testing; delete and redeploy afterwards). Functions only pick up new vars after a redeploy.
- **"Powered by Netlify" badge:** Netlify adds it by default to free-plan projects created on or after Aug 19, 2026. Turn it off in Project configuration → General → Powered by Netlify badge (no redeploy needed).
- **Workflow convention:** each change goes on its own branch `CharlesRomer/designed-backwards-<topic>` → PR → Charles merges → Netlify deploys in ~30 s. Charles often merged PRs before the agent's follow-up commits landed (see §8).

### Domain and DNS (GoDaddy)
1. Netlify: Domain management → Add domain `event.orderofkings.org`.
2. GoDaddy: My Products → orderofkings.org → DNS. First check the nameservers are GoDaddy's (`…domaincontrol.com`); if they are Netlify's, add the record in Netlify DNS instead. Add **one** record: CNAME `event` → `ook-event.netlify.app`, TTL 1 h. **Do not edit the `@`/`www` records.**
3. HTTPS: Let's Encrypt is auto-issued in minutes to ~1 h. The cert was issued Nov 24, 2:02 PM, valid to Feb 22, 2027. The site 301s http→https and sends HSTS.
4. A "Not Secure" warning after setup was Chrome's cached exception from before the cert existed. Fix: incognito, quit Chrome, or `chrome://net-internals/#sockets` → Flush socket pools.

### Front-end config (`event/event.js` → `window.EVENT_CONFIG`)
`name`, `day1Start: '2026-12-08T10:00:00-08:00'`, `day2Start: '2026-12-09T10:00:00-08:00'`, `sessionMinutes: 90`, `vipMinutesBefore: 60`, `vipCheckoutUrl` (Whop), `vipPrice: 47`, `regVslWistiaId: 'poaqbg8ztn'`, `vipVslWistiaId: 'fn9m5ehp42'`, `scorecardUrl`, `supportEmail: 'support@orderofkings.org'` (never confirmed), `showApplySection: false`, `applyUrl: 'https://orderofkings.org/#apply'`.
Elements with `data-fill="…"` (`day1-date`, `dates-short`, `session-time`, `vip-time`, `pt-time`, `pt-time-short`, `local-time`, `tz-name`, `vip-price`, `support-email`, `first-name`) are filled in from the config. The checkout handler also supports Stripe Payment Links (`prefilled_email`, `client_reference_id`).
Fonts: headings **Inter Tight** 700; body/UI from the main site (DM Sans). Colours: black, white and OOK blue (`--blue-light` ≈ rgb(59,130,246)) only, with gold reserved for VIP and the pencil underline.

### Serverless functions
**`/.netlify/functions/register`** (POST JSON):
- Honeypot: if `company` is filled → 200 and nothing is sent.
- If `event` is present and isn't `"Designed Backwards"`, the request is treated as a **non-registration event**. Allowed list: `vip_checkout_started`, `revenue_selected`. Anything else → 400. Requires an email. The payload forwarded to GHL is `{event, email, first_name, last_name, phone}`, plus `revenue_bracket, qualified, high_value, tags, placement` for `revenue_selected`.
- **Registration payload to GHL** (exact fields): `event: "Designed Backwards"`, `source: "event.orderofkings.org"`, `first_name`, `last_name`, `full_name`, `email` (lowercased), `phone` (**only valid E.164**, otherwise `""`), `phone_raw` (the typed value when not valid), `phone_country` (iso2, e.g. `us`), `sms_consent` (real boolean; forced false when there's no valid phone), `sms_consent_at`, `sms_consent_text` (exact wording agreed to), `sms_consent_source` (page URL), `tags: ["designed-backwards","designed-backwards-ga"]` + `"sms-opt-in"` when consented + revenue tags in `first` mode, `utm_source/medium/campaign/content/term`, `fbclid`, `page`, `timezone` (IANA), `registered_at`, `ph_id` (PostHog distinct id), `hero_variant`, `rq_mode`, `revenue_bracket`/`qualified`/`high_value` (blank in popup mode), diagnostics `ph_loaded`, `pixel_loaded`, `in_app`.
- **GHL forward:** up to 3 attempts (0 / 0.5 / 1.2 s back-off), each capped at 2.5 s; 4xx (except 429) doesn't retry. Response codes: 200 ok / 202 no webhook configured / 502 failed. The browser logs `ghl_forward_failed {email}` to PostHog if GHL didn't return 200. The lead is still in Netlify Forms.
- **Meta CAPI** runs in parallel with the GHL forward (Netlify's ~10 s function limit). Graph `v21.0/1624105552195579/events`. See §3.
- **`/.netlify/functions/geo`**: returns `{country}` from Netlify's `x-country` or the base64 `x-nf-geo` header. No third-party IP service.

### Form behaviour
- **Full name** is split: first word → `first_name`, the rest → `last_name`.
- **Phone:** intl-tel-input **v29.5.12** (`intlTelInputWithUtils.min.js` from jsDelivr), loaded *after* `event.js`. Options: `initialCountryLookup` (calls the geo function, races a 1.5 s timeout, falls back to a time-zone→country map, then `us`), `countryOrder: ['us','ca','gb','au','nz','za']`, `separateDialCode: false` (true swallowed "+44…" input), `countrySearch`, `formatAsYouType`, `strictMode: false`. Validation is **lenient**: any 7+ digits passes. A soft blur hint ("Check the number") never blocks. Without the widget, local numbers are converted to E.164 using the time-zone country. The dropdown is restyled dark with `--iti-*` CSS vars.
- **Early-submit guard:** a `<script>` after `</form>` holds submits until `window.__ebReady` (`data-pending`). It can't be an inline `onsubmit`, because Netlify rewrites inline form handlers and breaks them.
- **Honeypot** `company` is off-screen and `aria-hidden`.
- Error messages: "Please add your full name and a valid email." / "That mobile number looks too short…" / "Please add your mobile number." / "We couldn't save your seat. Please try again, or email support@…".

### SMS consent (compliance)
- A separate **unchecked** checkbox under the phone field. Final state: **optional** (it was made required in PR #39, then reverted in #44).
- Label: bold benefit "**Text me the live link so I don't miss it.**" Legal text visible in small type: "Yes, text me about Designed Backwards. I agree to receive event reminders and updates by text from Order of Kings (Goshen Tribe) at the number above. Message frequency varies. Consent is not required to register. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Privacy Policy · SMS Terms".
- Links: `https://www.goshenites.com/privacy-policy` and `https://www.goshenites.com/sms-terms` (also in every footer).
- GHL blocks texts unless `sms_consent === true`. Proof of consent (time, text, source) is stored on the contact.
- The 10DLC campaign was approved with `goshenites.com/sms`, which returns 404. Charles decided not to rebuild it; the CRM agent should point the campaign opt-in URL at the event page (or attach a form screenshot).
- Copy never promises texts to everyone: "We'll send your join link and reminders by email"; "If you opted in to texts, we'll text you…".

### FTC disclaimer (footer, all pages)
The text is in `event/*.html` `.disc`. It covers: no guarantee of income or of any financial, personal, marriage, family or spiritual result; examples aren't typical; results vary and may be none; business risk; not financial/investment/tax/legal/medical/psychological/counseling advice; Scripture is teaching, not a promise of financial outcomes. Disclosure: the workshop is free, a paid program (Order of Kings) is presented and the company is paid if you join, VIP is a paid product, members aren't paid for statements unless stated. Meta non-affiliation notice. The agent noted it should get a compliance review; it isn't legal advice.

### Time zones
- Times are stored with the PT offset and rendered with `Intl` in the visitor's zone, with PT alongside: e.g. NY "1 PM EST (10 AM PT)", London "6 PM GMT (10 AM PT)", Sydney "Dec 9 & 10 · 5 AM your time (10 AM PT)". Dates shift too.
- Devices reporting UTC/GMT/Etc fall back to "10 AM PT / 1 PM ET".
- The visitor's `timezone` goes to GHL for time-zone-aware reminders. Emails/SMS should say "10 AM PT / 1 PM ET" and push the calendar invite.

### Calendar buttons
- **Google:** a single link for all days using `recur=RRULE:FREQ=DAILY;COUNT=2`; VIP gets a second link for the VIP hours (start 1 h earlier). Event text: "Designed Backwards (live with Dan Romer)". The details text still says "Bring your wife on Day 2" (not cleaned up).
- **Apple/Outlook:** hosted `.ics` files (`text/calendar`), free and VIP versions, 30-min alarm. On Mac Chrome they download; on iPhone they open Calendar. Facebook's iOS in-app browser may not open them. The **times are baked in**, so regenerate the files if the time changes.
- The same links were given to Charles for emails.

### Whop
- Checkout `https://whop.com/checkout/plan_5xcBNAqhnkyuj`. `?email=` prefill is confirmed to work.
- Charles must set the redirect to `/confirmed?vip=1`. It appears to have been set, since `vip_purchased` events were recorded.
- There is **no Whop webhook**, so the server-side Purchase and the GHL purchase sync are not built by the website. The agent suggested Zapier or Viktor.

### Typeform scorecard
- Form **`V52bbKdg`** "Designed Backwards: Scorecard", type quiz. Same workspace (`RgjrgR`) and theme (`EVt8ZnuH`, "Staged": dark, white Raleway, blue buttons) as the OOK application form. Progress bar, question numbers, time-to-complete shown, autosave on.
- **Hidden fields:** `email, first_name, ph_id, utm_source, utm_medium, utm_campaign, utm_content`. They're passed in the URL **fragment**, and the link is built at click time so the PostHog ID is present (fixed Dec 1; before that only 17/79 responses had `ph_id`).
- **Order** (Charles: best data first, because people drop off):
  - **Part B, about you (10):** revenue (Under $100K / $100K–$250K / $250K–$1M / $1M–$5M / $5M+), team size, role, industry (text), marital status, kids at home, country, how heard, prior coach, wife joining Day 2.
  - **Part C, situation (5):** "Which sounds most like you" (ceiling / growing but tired / don't know what I'm building / money tight / good, want further), "What would help most" (men at my level who walk with God / mentor / system / ops help), honest peer at your level, urgency (ready now / few months / exploring), optional open "one thing in 90 days".
  - Statement "Now your score."
  - **Part A, 15 opinion-scale statements 1–5:** 5 Faith, 5 Family, 5 Finance.
- **Scoring:** logic adds each answer to the variables `faith/family/finance`. The end screen shows each /25 with bands 5–11 "running backwards", 12–18 "working, but on willpower", 19–25 "in order". "Bring your lowest number to Day 1". No total. The end-screen title still says "Your Designed Backwards score"; the rename was offered but not done.
- **Proposed segmentation tags** (not confirmed built in GHL): `seg-isolated-scaler` (rev $1M+ and no honest peer), `seg-bottlenecked`, `seg-cash-crunched`, `seg-early-stage`, `lowest-faith/family/finance`, `ready-now`, `wife-day2`.
- **Not connected to GHL** by the website agent; the CRM person was asked to connect it on `email`.
- Real stats: 31 questions, median 5.3 min, Typeform avg 7.5 min, 78% of starters finish.

---

## 3. Tracking

### PostHog
- **Same project as orderofkings.org** (project id `309909`, US cloud, `api_host https://us.i.posthog.com`). The project key sits in each page's `<head>` snippet. Separate the funnels by `$host = event.orderofkings.org` and the custom property `event_name = designed_backwards` (added to every custom event by `track()`).
- **Don't `register` a funnel super-property.** The cookie is shared across `*.orderofkings.org`, so it would leak onto the main site.
- **Identify:** at registration, `posthog.identify(email, {email, name, first_name, last_name, phone, phone_country, sms_consent, timezone, db_registered, db_registered_at, hero_variant}, $set_once {db_first_utm_source/medium/campaign/content, db_first_page})`. `/vip` and `/confirmed` re-identify from `reg`. Person flags: `db_vip_checkout_started(_at)`, `db_is_vip`, `db_vip_purchased_at`, `revenue_bracket`, `qualified`, `db_first_hero_variant`.
- **PII scrubbing:** a `before_send` hook strips `#fragment` and `email/name/phone` query params from any orderofkings.org URL in properties/`$set`/`$set_once`. Typed form values are never sent.
- **Internal traffic:** `?internal=1` → `posthog.opt_out_capturing()` + `localStorage.ook_internal=1`, which also disables the Meta pixel and the CAPI send (`internal:true` in the payload). `?internal=0` reverses it. Test emails follow `charlesromer24+dbtest-…@gmail.com` with 555-01xx phones.
- **Bot filtering:** PostHog drops headless/automated browsers by default, and the Meta pixel also ignores automation, so agent tests never pollute data. The test-account filter was set via API: exclude `$host` localhost/127.0.0.1, person email containing `dbtest`, `@example.com`; default-checked.
- **Project settings turned on (Nov 30):** exception autocapture, dead clicks, surveys, 100% session recording with 5 s minimum, timezone America/Los_Angeles (HogQL timestamps are then read as PT, so use explicit UTC). Free quota: 5,000 recordings/month; 1,455 used on Dec 1, reset Dec 7. The data warehouse was slightly over its free limit from an unrelated sync.
- **Dashboard** "Designed Backwards · Live funnel & friction" (pinned, 18 insights): funnel by variant; Test A by variant × market; reg rate by country; form steps; form errors; field friction; abandonment last field; phone field; engagement on exit; section reach; video; ad-blockers/third parties; speed by connection; in-app browsers; rage/dead clicks; JS exceptions; VIP funnel; VIP decision timing.
- **Feature flag** `revenue_question_mode` (values `popup` [default/hard-coded fallback], `first`, `post`, `off`), set to 100% `popup`. Cached in localStorage `db_rq_mode`; `?rq=` override → `db_rq_qa`.

**Event catalogue (custom):**
- *Registration page:* `cta_clicked {location}`, `hero_cta_clicked`, `reg_form_started {ms_since_load, trigger, field}` (only fires on a trusted pointerdown/keydown, never autofill), `reg_submit_clicked`, `reg_form_error {field, reason}`, `reg_failed`, `ghl_forward_failed {email}`, `event_registered {sms_consent, ghl, utm_source, utm_campaign, revenue_bracket, qualified}`, `faq_opened {question}`, `scroll_depth {percent: 25/50/75/100, page}` (property is `percent`; don't rename), `video_play`, `video_ended`, `video_progress {percent 25/50/75/95}`.
- *Revenue:* `revenue_popup_shown`, `revenue_selected {revenue_bracket, placement: popup|form|vip, ms_to_answer, changed, hero_variant}`, `revenue_skipped {placement}`.
- *VIP:* `vip_offer_viewed`, `vip_checkout_clicked {location}`, `vip_declined`, `vip_decision {choice, ms_since_load, engaged_seconds, video_max_pct, video_watched_seconds}`, `vip_purchased {value:47}`.
- *Confirmed:* `confirmation_viewed {vip, layout: 'steps_top_v2'}`, `step_viewed {step}`, `calendar_added {kind: google|ics, vip}`, `scorecard_clicked {layout}`, `apply_clicked_from_event`, (old: `share_wife_clicked`).
- *`analytics.js` (async, isolated, every block try/caught):*
  - Super-properties: `in_app_browser` (facebook/instagram/linkedin/tiktok/android_webview/none), `net_effective_type`, `net_downlink_mbps`, `net_rtt_ms`, `net_save_data`, `viewport_w/h`, `device_pixel_ratio`, `orientation`, `prefers_reduced_motion`, `device_language`, `device_timezone`, `touch_device`, `cookies_enabled`, and `hero_variant`.
  - Engagement and form events: `engaged_time {seconds 5/10/30/60/120/300/600}`, `section_viewed {section, section_index, sections_total}`, `field_focused`, `field_left {ms_in_field, filled, looks_valid, length_bucket}`, `field_pasted`, `field_autofilled` (input heuristics + CSS `animationstart` hook `ebAutofill`), `field_cleared`, `sms_consent_toggled`, `phone_country_changed`, `phone_country_picker_opened`, `phone_hint_shown`.
  - Video and navigation events: `video_first_play`, `video_resumed`, `video_paused`, `video_seeked`, `video_mute_changed`, `outbound_link_clicked`, `email_link_clicked`, `text_copied`.
  - Performance and exit events: `page_perf` (ttfb/FCP/load/KB/third-party load times), `third_party_status {meta_pixel, wistia, phone_widget, geo_country_lookup, internal_flag}`, `page_restored_from_back_button`, `tab_returned`, `page_exit_summary` (sendBeacon), and `reg_form_abandoned` (form summary: fields filled, last field, field times, autofilled).

### Meta pixel + Conversions API
- Dataset **"Dan Romer Event Data" `1624105552195579`**. The base pixel goes in `<head>` after PostHog on all 3 pages and is skipped when `?internal=1` or `ook_internal`. `PageView` fires everywhere.
- **CompleteRegistration**: the browser generates `meta_event_id = 'reg_' + crypto.randomUUID()` and fires the pixel event `{content_name:'designed_backwards'}` with `{eventID}` **only after a successful save**, then waits 350 ms before redirecting.
- The server sends the same `event_id` from `register`: `action_source: website`, `event_source_url` = landing URL incl. UTMs, `user_data` = SHA-256 of email (lowercase/trim), phone (E.164 digits without +, valid only), fn, ln, plus `client_ip_address` (`x-nf-client-connection-ip`), `client_user_agent`, `fbp` (`_fbp` cookie), `fbc` (`_fbc` cookie or `fb.1.<ms>.<fbclid>`).
- Meta errors are logged only and never block the registration. `META_TEST_EVENT_CODE` adds `test_event_code`.
- **QualifiedRegistration** (custom, $100K+ answers): pixel `trackCustom` plus server event, with event ID `'q' + meta_event_id` and `custom_data {content_name, revenue_bracket}`. `CompleteRegistration` also carries `revenue_bracket` in `first` mode. Dedup was not verified in Events Manager.
- **Purchase** $47, browser only, on `/confirmed?vip=1`: `{value:47, currency:'USD', content_name:'designed_backwards_vip'}`, eventID `vip_<whop id>` or `vip_<email>`, fires once (localStorage guard).
- **Verified Nov 27, 8:37 PM PT:** Netlify log `Meta CAPI 200 {"events_received":1}`; Events Manager showed the server CompleteRegistration as **Deduplicated** with keys email, phone, fn, ln, fbp, IP, UA (fbc was missing because the visit didn't come from an ad). Token stored in Netlify env var `META_CAPI_TOKEN`; the test code was then deleted.
- Netlify log check: Logs → Functions → `register`.
- Ad URL format: `https://event.orderofkings.org/?utm_source=meta&utm_medium=paid&utm_campaign=…&utm_content=…&utm_term=…`. Markets are tagged via `utm_term`. The query string must never be stripped.

### A/B testing
- **Mechanism (Test A, first screen):** an inline script at the very top of `<head>` runs before paint. Priority: `?hero=` → cookie `db_hero` → localStorage `db_hero` → random 50/50. It writes a 60-day cookie and localStorage, sets `<html data-hero>`, and `window.DB_HERO`. CSS `.hv-control`/`.hv-variant` toggles the arm, so there's no flicker, no blank screen and no PostHog dependency (ad blockers can't affect assignment).
- A Netlify edge function was proposed by the ads agent but replaced by this simpler script. Earlier plans to hide the hero up to 1.5 s for a PostHog flag were rejected (a third of visitors leave in under 5 s).
- `hero_variant` is recorded as a PostHog super-property, `db_first_hero_variant` person property, in the GHL payload and in scorecard hidden fields (planned). `hero_copy=variant_v2` marks the second variant headline.
- **Rules agreed in advance:**
  - Judge on main-country (US/CA/GB/AU/NZ) registration rate, with quality as a sanity check (scorecard $100K+ share, VIP rate).
  - All-traffic rate is the tiebreaker.
  - Freeze the page, ads and budgets during the test (the ads agent committed to this).
  - If still close, keep control.
- **Test B (phone optional)** was dropped: too little traffic and too costly in lost phone numbers. The two-step email-first form was deferred to after the event.
- **Results observed:**
  - First ~6 h (old variant "Free 2-day live workshop for Christian business owners"): control 18/64 (28%) vs variant 10/62 (16%), p≈0.1. Main markets 4/32 vs 5/38 (same); the gap came entirely from SA (14/32 vs 5/22). ~1 in 5 visitors had no variant (cached old page).
  - Variant v2 ("Build a business that runs without you…"), Dec 1 checkup, main: control **22.9% (44/192)** vs variant **19.4% (34/175)**, not significant. SA 31.8% vs 37.5%.
  - Decision was due Thu Dec 3, leaning control.

---

## 4. Copy and creative decisions, and Charles's design preferences

**Hard dislikes (don't repeat):**
- **"AI slop" / AI-template look:** pill-shaped date tags, grids of glowing boxes, glowing dots on every section, big countdown boxes, gradient + shine + glow + hover-lift buttons ("Yes, add VIP" looked "super AI like" → plain solid muted-gold button with dark text).
- **Title font:** hated the thin DM Serif Display with gold italics. Wanted "uniform and typical" landing-page layouts. Chose **Inter Tight** bold (option A of 6 rendered side by side).
- **Gold:** "awful and not on brand" on the main pages. The brand is black/white/blue. Gold is acceptable only as the **VIP** accent (muted champagne, "aesthetic not tacky") and as the bright deep gold **#EFBF04** pencil underline (textured, thinner, subtle glow, not solid).
- **Underlines on headline keywords:** disliked. Wanted blue keywords with a very subtle glow instead.
- **Space-hogging sections:** the Big Idea "takes up a TON of space" → 2 columns.
- **Clutter on /confirmed:** "too much going on". Wants dead-clear, equally urgent numbered steps. Removed the day cards and chips, and made the score mock look like a preview rather than a real result.
- **Facts moved into the form:** "looks bad". Reverted to a slim strip under the VSL.

**Likes and asks:**
- Consistent section system (blue label → title → intro, centred, equal columns, alternating backgrounds).
- Form to the right of the VSL; VSL above the form on mobile; bigger VSLs (~630 → 795 px).
- Real photos: a new Dan headshot plus a family photo overlapping diagonally (made bigger).
- Psychological headline emphasis (blue keywords), a red glow on the "problem" box vs a blue "solution" box.
- VIP page should "clearly show it's VIP".
- Loading-bar "still confirming" device on the upsell; no header there.
- A clear "No thanks" so people don't get upset.
- Thumbnails should look distinct and interesting (whiteboard with framework drawings, etc.).

**Copy rules learned:**
- The event was at 10 AM PT, so never say "evenings". This slipped back in twice via Charles's own pasted copy; PR #42 caught it.
- There **will be a pitch**, so never write "no pitch".
- No income claims. Testimonials must be real: the agent refused to say a sales-call prospect "joined" and refused invented outcomes like "a wife who notices the difference first".
- Ads copy rules (brief for the ads agent): avoid "transform/unlock/level up/work-life balance/limited spots"; use order, assignment, rhythm, operating system, your wife, your kids, "men at your level who walk with God"; lead with how life feels; only advertise the free workshop.
- **Messaging evolution:** "order" → "operating system" (Kings Operating System: Faith OS / Family OS / Finance OS). Headline progression: "Tired, stuck, or not sure…" → "Your life is screaming for order." → 4-sentence pain headline → "…screaming for an operating system."
- An outside copy reviewer's suggestions were applied with corrections (honeypot label, isolation row, member-proof placeholder).
- Scorecard time claims should be honest. The brief said "5 minutes"; Charles chose a "3 MINS" badge against data showing 5–7.5 min.

**Assets:**
- VSLs are hosted in Wistia. **Deleting/replacing a Wistia video breaks the live embed** (old VIP `z1k9c9gqav` caused "Media not found").
- Dan's first placeholder photo was a frame from the main-site VSL thumbnail (oEmbed).
- Day thumbnails were made with rembg (`isnet-general-use`) cut-outs plus Anton/Permanent Marker fonts. They were later removed from the page.

---

## 5. Strategy decisions and reasoning

- **Funnel model** (from the challenge-funnel training): a free webinar reg page → one-click-style upsell → confirmation. The agent built a long-form sales-page structure: headline → hero form + video → timer → outcomes → agenda by day → speaker → CTA → (comparison) → objection CTA → FAQ → final CTA, with a CTA in every section.
- **Upsell is never shown side by side with free.** Charles caught a "Free vs $47 VIP" comparison on the reg page: "this violates the strategy". It was removed, along with every VIP/$47 mention on `/`. VIP exists only on `/vip`, right after sign-up. The reg page's only job is the registration.
- **No price tiers or timer to price:** the event is free, so the countdown runs to Day 1.
- **Not built from the training:** call funnel/application on /confirmed (`showApplySection` built but off), live chat bubble with setters, support phone.
- **Separate Netlify site** to protect the live funnel.
- **Revenue qualification:** don't add friction to the form. Ask *after* registration (popup), plus the scorecard.
- **Conversion brief (Nov 30, Viktor/ads agent)**, diagnosis on Nov 28–29 data:
  - Cold mobile main-country visitors convert at 12–16% vs 31% warm.
  - The required SMS box was a bug plus TCPA/A2P risk.
  - No CTA or form on the first mobile screen.
  - The headline was too long.
  - Strict phone validation trapped users.
  - `reg_form_started` was inflated by autofill (89% "started").
  - Possible UTC display.
  - **Shipped to everyone (PR #44):** SMS optional with benefit label; phone required-but-lenient + `phone_raw`; CTA focus fix; phone widget loaded after `event.js`; geo lookup 1.5 s cap; UTC fallback; tracking fixes (`reg_form_started` trusted-only, `reg_submit_clicked`, `reg_form_error`, `hero_cta_clicked`); reassurance line; "for business owners" visible.
  - **Test A** as above.
  - **Agent pushback that was accepted:** keep phone required (setters need it); a clear headline beats a clever metaphor on cold traffic; don't do before/after comparisons; tag the variant on the lead; Meta in-app preloading inflates visitors (compare Meta "Landing page views" to PostHog and judge on cost per registration).
  - **Withdrawn:** cutting SA spend. SA was already its own ad set capped at $140/day, and the campaign was underspending ($589 of $700), so cutting SA would just mean fewer registrations.
- **Revenue question docs:**
  - **rev1** (Nov 30, PR #46): required one-tap question at the top of the form, **before** registering (`first` mode). Codes `not_owner, under_100k, 100k_250k, 250k_1m, 1m_plus`. Qualified = $100K+, high value = $250K+. GHL field "Business revenue (12 mo)" + tags `db_rev_<code>`, `db_qualified`, `db_high_value`. PostHog `revenue_selected`; Meta `QualifiedRegistration` (pixel + CAPI, ID `q`+reg ID) so Meta can optimise for qualified sign-ups. Kill-switch flag with `first|post|off`; switch to `post` if main conversion drops more than 15%.
  - **rev2** (PR #47, **concluded/live**): don't risk any registration. A new `popup` mode becomes the default *and* the fallback when PostHog is blocked. The modal appears after a successful submit; registration events all fire first. There's no close X (only Skip), Esc and background clicks do nothing, and a tap sends `revenue_selected` as a **second webhook** (keepalive) → `/vip` in ~0.5 s. Variant subline replaced.
  - **rev3** (PR #51, live): split `$1M+` into `$1M–$5M` (`1m_5m`) and `$5M+` (`5m_plus`) so bigger operators feel the room is for them. Both are qualified + high value. The server still accepts legacy `1m_plus`. Six stacked options fit an iPhone SE.
  - Result: 87% answer, 14% skip, and no registrations lost.
- **/confirmed brief (Dec 1):** make the 2 steps the hero with the scorecard as the main action, because only 30% clicked the scorecard and steps sat below the day cards. Removed the wife step (Dan raises it on Day 1). Calendar adds rose 56% → 71%; scorecard clicks stayed ~31%.
- **Offer ladder (OOK):** Day 2 pitch is Order of Kings: The Year $36,000 (payment plans), 90-Day Install $10,500, Inner Circle $80,000, application-based. The brief describes coaching as $7.5K–$21K. Ads buy free registrations, $47 VIP offsets ad spend, and the real ROI comes from applications and calls.
- **ICP:** married Christian men owning $250K+ businesses (best fit $1M–$5M, ages 40–55, kids). Best-converting segment is the "Isolated Established Scaler" (35% close rate in sales data). The page says $100K+.

---

## 6. Handoffs to the CRM agent and Viktor

**CRM agent / "CRM guy" (owns GHL):**
- Owns the GHL inbound-webhook workflow behind `GHL_EVENT_WEBHOOK_URL`: tags, confirmation and reminder emails/SMS (24 h, 1 h, "we're live"), field mappings, SMS blocking unless `sms_consent === true`, and the 10DLC campaign.
- **Asked of them (in order):**
  1. Requested `sms_consent` true/false and Privacy/SMS Terms footer links. Warned that `goshenites.com/sms` was 404.
  2. Map `last_name`, `full_name`, `phone_country`.
  3. Branch on `event == "vip_checkout_started"` (not a second GA registration). Treat contacts with no purchase as abandoned VIP checkouts.
  4. Update the 10DLC opt-in URL to `https://event.orderofkings.org/`; confirm whether a required opt-in is allowed (moot after the revert).
  5. Connect Typeform `V52bbKdg` to GHL on `email`.
  6. Map `phone_raw` (custom field/note for setters) and `hero_variant` (on the contact). Backfill `phone_raw` from Netlify Forms.
  7. Revenue (file `.context/crm_agent_revenue_question.md`):
     - **Step 0:** check whether `revenue_selected` webhooks since 04:12 UTC Dec 1 had been run down the registration path (duplicate messages / blanked name or phone).
     - Create the custom field "Business revenue (12 mo)".
     - Branch A `revenue_selected`: update by email, never create; wait ~1 min for the race; don't map name/phone; no messages; no GA tag.
     - Branch B registration: map revenue only if non-blank.
     - Branch C `vip_checkout_started`.
     - Ignore unknown events.
     - Smart lists "DB high value" / "DB qualified".
     - Delete all `charlesromer24+dbtest-` contacts.
- The CRM agent reported done. The website agent ran 11 live test registrations (all webhooks returned 200) but **couldn't see inside GHL**, so the field/tag landing was never verified by the website agent. GHL merges contacts sharing a phone, and tags are additive.

**Viktor** (Charles's Slack AI; Meta ads, ads dashboard, funnel reporting, A/B analysis):
- Wrote the Meta pixel/CAPI spec, the conversion brief, the revenue-question rev1–rev3 briefs and the /confirmed brief.
- Did the GHL update for the rev3 codes (`1m_5m`, `5m_plus`).
- Holds ad budgets steady during tests. SA runs as its own capped ad set.
- Received the Meta test-match note: test email, time 2026-11-27 20:37 PT, event ID `reg_6b17b97e-…`.
- From Dec 1, Viktor can message the website session via the Conductor API (prefix "Viktor:"; Charles's instructions win). The website agent can message Viktor via `VIKTOR_INBOX_URL`, stored outside the repo at `~/.config/ook/secrets.env` in the sandbox; the token was pasted in chat and should be rotated.
- **Protocol:** message Viktor when shipping anything touching the A/B test, tracking, pixel/CAPI or the registration flow, when funnel/ad data is needed, or when blocked. `needs_reply: true` for questions.

**Ads agent:** got a campaign brief (funnel table, ICP, angles, rules, "optimise for registrations").

---

## 7. Metrics observed

| When | Metric |
|---|---|
| Nov 27 (pre-launch) | PostHog showed 23 visitors / 81 pageviews / 34 sessions: all Charles's devices, incognito windows, test emails and shared links. Headless agent tests were not counted. |
| Nov 28–29 (brief) | All Meta 1,690 visitors → 272 reg (16%). Non-Meta warm 119 → 37 (31%). SA 992 → 186 (18.8%). US 347 → 41 (11.8%). CA 103/13, UK 93/12, AU 66/10, NZ 56/10 (12.6–17.9%). Mobile 1,647/1,690. Non-registrants' median scroll 5%; ~1/3 leave under 5 s. Page ~29 KB, ~0.1 s. Chrome 16.6%, FB in-app 14.7%, Safari 15.9%. |
| Ad spend | ~$700/day budget ($589 actually spent one day). SA ad set capped $140/day. CPL ~$4 blended, **~$11 main countries, ~$1.20 SA**. ~850 Meta visitors/day (~330 main), later ~450/day page visitors. |
| Test A, first 6 h | Control 28% (18/64) vs variant 16% (10/62); main 12.5% vs 13%. |
| Nov 27 – Dec 1 | 507 registered. 267 saw /confirmed. 150 calendar adds (56%). 80 scorecard clicks (30%). 11 wife-share (4%). 77 completed scorecards (15% of registrants). 94% of /confirmed on mobile. Only 106/244 scrollers reached 75%. |
| /vip, 4 days | 512 viewed: 250 "No thanks" (249 reached /confirmed), 21 clicked buy, **242 (47%) left without choosing** (median 22 s on page, 42% scroll). /vip loads ~1.5 s. |
| Dec 1 (24 h) | Main-market reg rate **~20% (89/448)**, up from 11–13%; overall 25–27%/day. Popup: 87% answer, 14% skip, 1/168 never saw it. Main 44% $100K+, 30% $250K+. SA 21% $100K+, 53% under $100K. 7 chose $1M+ bands. Calendar adds 71%. Scorecard clicks 31%. **VIP: 9 purchases in 24 h = 4.3% of offer viewers.** Pixel loaded 99.6%, phone widget 99.7%. 0 failed registrations or GHL forwards. ~130 errors/day from FB Android in-app browser ("Java object is gone"), not our code. 14/15 people who hit "phone missing" still registered. 41% of non-registrants leave within 5 s (median scroll 0%), which points to an ad-to-page mismatch. |
| Test A v2, Dec 1 | Main: control 22.9% (44/192) vs variant 19.4% (34/175). SA 31.8% vs 37.5%. |
| Scorecard | 79 completions by Dec 1. Median 5.3 min (avg 7.5). 78% start→finish. 3/79 under 3 min. |
| PostHog quota | Recordings 899 → 1,455 / 5,000 (reset Dec 7). |

---

## 8. Issues, bugs and lessons learned

**Process**
1. **Charles merges PRs early and without reading "before merging" notes.** PR #15 went live with the rejected gold design (fixed via #16), #20 was merged before later commits (#21), and #46 was merged before rev2, so the form-question version was live ~15 min.
   - **Rule adopted:** once a PR is reported, never push to it again. Make a new PR (stacked on the open ones if they conflict) and say "merge #N and close #M". Offer "say 'merge it' and I'll do it".
   - Put prerequisites (env vars, CRM mappings) in the handoff, not in "before merging".
2. **Stacked PRs touching the end of `event.css` conflict** (#50 vs #51). Keep both blocks when resolving.
3. **Preview links:** the Conductor preview server dies after a 2 h limit, and Netlify deploy previews can be stale. Verify on the deploy preview (it runs Netlify's processed HTML/forms) before reporting.
4. **Secrets pasted in chat** (Typeform, Meta CAPI, PostHog personal key, Viktor token): use them via temporary env vars only, never commit, and ask for rotation afterwards.

**Bugs hit**
- **PostHog `register({funnel})`** would have leaked onto the main site via the cross-subdomain cookie. Removed.
- **Mobile horizontal overflow:** countdown `white-space: nowrap`, a date line without spaces, long calendar buttons. Always test at 280/320/360/375/390/414/430 px.
- **The "Leave blank" honeypot label** was readable by screen readers and scrapers. Now hidden and aria-hidden.
- **Wistia video deleted** → live VIP page showed "Media not found". Swap the ID before deleting the old video.
- **VIP state persisted in sessionStorage** → people who declined saw VIP confirmation. Only trust `?vip=1`.
- **Button focus targeted `first_name`** after the field was renamed to `full_name`, so the cursor never landed. Focus must happen synchronously in the tap for iOS/FB in-app keyboards.
- **`reg_form_started` fired on autofill**, inflating starts to 89%. Pre-#44 data isn't comparable.
- **The 314 KB phone widget loaded before `event.js`:** an early tap did a plain browser POST to Netlify Forms, so no GHL record, no /vip and no pixel. Fixed by changing load order and adding a pending-submit guard.
- **Netlify rewrites inline `onsubmit`** → a JS error on every live submit, and the guard never ran. Use a `<script>` instead.
- **intl-tel-input `separateDialCode: true`:** typing "+" opened country search and swallowed the number (UK/AU/ZA users, iPhone autofill). Use false.
- **intl-tel-input v29 API changes:** `initialCountryLookup` (not `geoIpLookup`), `getSelectedCountry()`.
- **Strict phone validation blocked valid numbers** when the wrong flag was selected. Now lenient.
- **A malformed phone can break GHL contact creation**, so send `phone` only when E.164 and put the rest in `phone_raw`.
- **Netlify function ~10 s limit:** run GHL retries and CAPI in parallel; GHL attempts capped at 2.5 s.
- **`sendBeacon` is blocked by uBlock** ("ping"). Use `fetch(..., {keepalive:true})` and keep sendBeacon only as a fallback.
- **PII in URLs** (email on `/vip?email=`) was recorded by PostHog. Use a `#fragment` handoff + `before_send` scrubbing.
- **The PostHog opt-out check isn't readable before the library loads**, so the pixel would fire for the team. Use a dedicated `ook_internal` localStorage flag.
- **Required SMS consent** is a carrier/TCPA risk and blocked conversions. Keep it optional.
- **`revenue_selected` as a second webhook** risked GHL treating it as a new registration. The CRM must branch on `event`. Allow-list event names on the server.
- **Scorecard `ph_id` missing** because the link was built before PostHog loaded. Build it at click time.
- **Typeform UI can't be automated** by headless tests. Don't submit fake responses to real forms; verify through the API.
- **Netlify Forms + JS-off** → Netlify-only (acceptable).
- **Free-plan Netlify badge**: see §2.
- **About 20% of visitors had no `hero_variant`** right after launch (cached old HTML).
- **Facebook Android in-app browser** throws its own errors. FB iOS in-app may not open `.ics`. Meta preloads landing pages, which inflates visitors.
- **The scorecard "3 minutes" claim** is untrue (5–7.5 min).
- **Safari/WebKit couldn't run in the sandbox** (glibc 2.34 vs 2.38). iPhones were emulated in Chrome; Firefox was tested with Playwright. A real-iPhone check by a human is still needed (Safari + FB in-app).
- **GHL merges contacts sharing a phone**, so use distinct test phones. Tags are additive (re-registering keeps the old `db_rev_*` tag).

**What tested well and should be kept**
- Puppeteer flow tests (register → /vip → decline → /confirmed), time-zone emulation (LA/NY/London/Sydney), slow 3G / offline / blocked third parties, device matrix (iPhone SE/13/15 Pro Max, Pixel, Galaxy Fold 280 px, iPad, 1366–2560 desktop, FB/IG in-app UAs).
- A fake-GHL server to test retries, and mocked `fetch` unit tests for `register.js`.

---

## 9. Clone checklist (ordered build tasks for "Prepared, Not Scared 2027")

Adaptations for the new event are marked **[NEW]**.

### A. Decisions and inputs (before any build)
1. **[NEW] Decide brand, domain and host.** Is it OOK-branded, or a Dr. Stella Emmanuel / separate brand? Which subdomain (e.g. `event.<domain>`), registrar, nameservers? Confirm the repo: reuse `order-of-kings-site/event` pattern as a new folder (e.g. `pns2027/`), or a new repo.
2. Collect brand system (logo, colours, heading/body fonts). Get explicit sign-off on the font and accent colour early: Charles rejects serif-thin titles, off-brand gold and "AI template" styling.
3. **[NEW] Lock event facts:** 4 dates, start time + time zone, session length, VIP hour offset, replay policy, support email.
4. **[NEW] Lock the offer ladder and pages:** free GA → $47 VIP → **$1K base offer (direct checkout)** → **$5K upsell**. Decide where the $1K and $5K are sold (live pitch only, a post-event sales page, or in-funnel order bump/upsell), checkout tool (Whop plans vs Stripe), and redirect URLs for each.
5. Gather copy (webinar doc, ICP doc, VSL scripts), the host bio/photos (real headshot + a lifestyle/family proof photo), and real testimonials with permission.
6. Get VSLs into Wistia (GA reg VSL, VIP VSL, and VSLs for any $1K/$5K pages). Note the media IDs; never delete an old video until the page has been switched.
7. Decide compliance owner(s): SMS brand name, Privacy/SMS Terms URLs (must return 200), 10DLC campaign opt-in URL, FTC disclaimer review. **[NEW]** Medical/health disclaimer if Dr. Stella's content touches health (expand the "not medical advice" language).

### B. Repo and hosting
8. Create the branch and a self-contained folder (`index.html`, `vip.html`, `confirmed.html`, `event.css`, `event.js`, `analytics.js`, `img/`, `netlify.toml`, `netlify/functions/`, `README.md`) by copying `event/` from `CharlesRomer/order-of-kings-site`.
9. Replace `EVENT_CONFIG`: name, **4** start times (`day1Start…day4Start`, or refactor to a `sessions[]` array), `sessionMinutes`, `vipMinutesBefore`, `vipCheckoutUrl`, `vipPrice`, Wistia IDs, `scorecardUrl`, `supportEmail`, `applyUrl`/`showApplySection`.
10. **[NEW]** Refactor date fills, the countdown (Day N starts in…) and copy for 4 days (`dates-short` "Mon X–Thu Y", etc.).
11. Create the Netlify site: import repo, branch `main`, base directory = folder, build blank; rename site; enable Forms detection; redeploy.
12. Turn off the "Powered by Netlify" badge (Project configuration → General).
13. Add the domain in Netlify, add a CNAME at the registrar (one record only; don't touch `@`/`www`), wait for HTTPS, verify 301 + HSTS + cert.
14. Set up branch/PR conventions and the "new PR after reporting, never push to a reported PR" rule.

### C. Registration page
15. Build the hero: headline/subhead (test-ready `hv-control`/`hv-variant` blocks), VSL left + slim When/Time/Format strip, form right (sticky), and the mobile order VSL → facts → form (or variant: CTA button above the video).
16. Form fields: Full name (split to first/last), Email, Mobile (intl-tel-input v29 with the settings in §2), SMS checkbox (optional, unchecked, benefit label + legal text + STOP/HELP + links), honeypot `company`, submit, reassurance line, countdown line.
17. Pending-submit guard script (not inline `onsubmit`), lenient phone logic + E.164 conversion fallback, error messages.
18. Body sections: problem rows, big idea (compact 2-column), outcomes, **[NEW] 4-day agenda** with outcome titles, proof, CTA, who it's for, host (headshot + overlap photo), objection CTA, "everything included", FAQ (honest "Will there be an offer? Yes"), final CTA, footer (disclaimer + Privacy/SMS links).
19. A CTA in every section (`data-to-form`), synchronous focus on Full name, mobile sticky CTA.
20. No VIP or price mention on the reg page.
21. Time-zone rendering + UTC fallback; check NY/London/Sydney (and **[NEW]** Lagos/Johannesburg if the audience is African).

### D. Upsell and checkout pages
22. `/vip`: thick loading bar instead of the header, "Almost done… what level of access do you want?", VIP VSL + offer box, why/benefits copy, VIP FAQ, solid buy buttons with the price, a clear "No thanks, continue with free general admission" button + "Your seat is saved either way".
23. VIP-only accent styling scoped to `[data-page="vip"]` (tasteful, no gradients/shine on buttons); Wistia `player-color`.
24. Whop (or Stripe) $47 plan: email prefill (`?email=`), after-checkout redirect `/confirmed?vip=1`.
25. `vip_checkout_started` keepalive POST to `register` before the redirect; registrant handoff via `#r=` fragment + session/localStorage (3-day expiry); strip the address bar.
26. **[NEW]** $1K base-offer direct-checkout page (sales copy, checkout link with email prefill, redirect, `Purchase` value 1000, PostHog `offer_checkout_started`/`offer_purchased`, GHL event).
27. **[NEW]** $5K upsell page after the $1K purchase (one-click if the processor supports it; otherwise a second checkout), with decline path, tracking and GHL events.
28. **[NEW]** Decide whether the $1K/$5K are shown before the event (risky: the strategy says the reg page only registers), and keep upsells sequential, never side by side.

### E. Confirmation page
29. "You're in." + 2 equal step cards (calendar, scorecard), VIP badge/hour when `?vip=1` only, time-zone line with a fixed PT/ET time, texts/spam note, footer.
30. **[NEW]** Calendar: Google link with `RRULE:FREQ=DAILY;COUNT=4` (only if the 4 days are consecutive at the same time; otherwise multiple links or `.ics` only), VIP Google link, regenerated `.ics` files (free = 4 events, VIP = 8), 30-min alarms. Document that times are baked in.
31. Score preview card (illustrative, "? / 25"), honest time badge.
32. VIP Purchase dedupe guard; no persistence of VIP state.

### F. Backend and integrations
33. `register.js`: honeypot, event allow-list (`vip_checkout_started`, `revenue_selected`, **[NEW]** any $1K/$5K events), registration payload (§2 field list with the new `event` name and tags, e.g. `pns-2027`, `pns-2027-ga`), E.164/`phone_raw` rule, `sms_consent` boolean forced false without a phone, GHL retries (2.5 s × 3), CAPI in parallel.
34. `geo.js` country function.
35. Netlify env vars: `GHL_EVENT_WEBHOOK_URL`, `META_CAPI_TOKEN`, `META_TEST_EVENT_CODE` (temporary). All secret, scope Functions; redeploy.
36. Netlify Forms backup (`form-name`), verify on the deploy preview.
37. **[NEW]** Whop/Stripe → GHL purchase sync (webhook or Zapier) and a server-side CAPI `Purchase` (not done for OOK).

### G. Tracking
38. PostHog snippet (decide: same project with `$host` + `event_name` filter, or a new project); `before_send` URL scrubbing; `?internal=1` flag (`localStorage` key); **no** funnel super-property on a shared cookie domain.
39. Identify by email at registration with person props + first-touch UTMs; re-identify on later pages.
40. Port `event.js` custom events and `analytics.js` deep tracking (rename `event_name`, `db_*` prefixes, layout props).
41. PostHog project settings: exception capture, dead clicks, recordings % vs quota, timezone, test-account filters (`dbtest`, `@example.com`, localhost).
42. Build the dashboard (the 18 insights in §3) and a funnel: pageview → `event_registered` → `vip_offer_viewed` → `vip_checkout_clicked` → `vip_purchased` (+ **[NEW]** $1K/$5K steps), broken down by `utm_term`/country and variant.
43. Meta: new or existing dataset, pixel on all pages (skip internal), `CompleteRegistration` with shared `eventID` + 350 ms wait, CAPI with hashed user data + fbp/fbc, `QualifiedRegistration` (ID `q`+reg ID), `Purchase` values (47 / **[NEW]** 1000 / 5000) with dedupe guards.
44. Run the Meta acceptance test with a test event code (Pixel Helper; Netlify log `events_received:1`; Events Manager "Deduplicated"), then delete the code and redeploy. Create a custom conversion for `QualifiedRegistration` if ads will optimise on it.
45. Revenue popup + PostHog flag `revenue_question_mode` (popup default/fallback; first/post/off), codes `under_100k, 100k_250k, 250k_1m, 1m_5m, 5m_plus, not_owner` (**[NEW]** adjust brackets to this audience), tags `db_rev_*`/`db_qualified`/`db_high_value` (rename prefix per event).
46. A/B framework: head-script assignment (cookie + localStorage, `?hero=` override), CSS arm toggles, `hero_variant` on PostHog/GHL/scorecard, pre-agreed decision rule, freeze window.

### H. Scorecard
47. **[NEW]** Duplicate Typeform `V52bbKdg` (same workspace/theme), rewrite the questions for the new topic: profile questions first, situation second, score statements last; score variables; honest time estimate. Hidden fields `email, first_name, ph_id, utm_*, hero_variant` via fragment, link built at click time.
48. Connect Typeform → GHL on `email` and define segmentation tags.

### I. GHL / CRM (CRM agent)
49. Inbound-webhook workflow branches on `event`: registration / `vip_checkout_started` / `revenue_selected` / **[NEW]** purchase events. Unknown events do nothing. Updates by email never create duplicates; a short wait handles the race.
50. Field mappings (`last_name`, `full_name`, `phone_country`, `phone_raw`, `hero_variant`, revenue field, `timezone`, consent fields), tags, SMS block unless `sms_consent === true`.
51. Confirmation + reminder emails/SMS for **4 days** (24 h / 1 h / live), using PT/ET + calendar links; VIP Zoom link only to buyers; abandoned-VIP follow-up.
52. 10DLC campaign opt-in URL pointing at a live page with the checkbox.

### J. Compliance and copy QA
53. FTC/earnings disclaimer on every page (+ **[NEW]** health disclaimer); Meta non-affiliation; Privacy/SMS links return 200; no income claims; no fabricated testimonials; no "no pitch"; no time-of-day words that contradict the schedule ("evenings").
54. Ads brief for the ads agent (funnel table, ICP, angles, rules, UTM format, primary conversion).

### K. QA and launch
55. Device/browser/network matrix (§8), time-zone emulation, blocked third parties, JS off, double-submit, odd names/phones, `+` numbers, slow-3G early tap, overflow at 280–430 px.
56. Live test registrations with `+dbtest-` emails, 555 phones and `?internal=1`; verify GHL contact, tags and single message set; then delete.
57. A real iPhone check in Safari **and** the Facebook in-app browser.
58. Ask everyone on the team to open `?internal=1` on every browser/device; set PostHog internal filters; annotate launch day.
59. Post-launch daily health check: failed registrations, `ghl_forward_failed`, pixel load %, flag serving, quota, Test A by market, /vip leak, scorecard click rate.

---

## 10. Open items / unfinished (as of Dec 1, 2026)

1. **Test A decision** (control vs variant v2) was due Thu Dec 3. It leaned control in main markets (22.9% vs 19.4%, not significant). Plan: switch 100% to the winner Dec 4–9, keep control if close.
2. **GHL verification:** whether the revenue field/tags landed correctly on the 11 test contacts and real registrants was never confirmed by the website agent (no GHL API token was given). Delete all `charlesromer24+dbtest-` contacts.
3. **Meta `QualifiedRegistration` dedupe** was never verified in Events Manager (needs a test code). The custom conversion is not confirmed created.
4. **Server-side Purchase / Whop → GHL purchase sync:** no Whop webhook; VIP purchase tracking is browser-only.
5. **Leaked tokens to rotate:** Meta CAPI token (update `META_CAPI_TOKEN`), Typeform personal token, PostHog personal API key, Viktor inbox token.
6. **/vip leak:** 47% leave /vip without choosing and never see the calendar/scorecard steps. Ideas not built: an "Add to calendar · Get your score" strip on /vip, the scorecard link in the confirmation email, a clearer "No thanks" near the top.
7. **Clickable date rows** on /confirmed step 1 (people tap them expecting a calendar add); not built.
8. **"3 MINS" badge** is misleading (real 5–7.5 min); the agent recommended "5 MINS". Charles hasn't decided.
9. **Typeform end-screen title** still says "Your Designed Backwards score" (rename to "Operating System score" was offered).
10. **Leftover "Bring your wife on Day 2"** text in the Google Calendar event details and on the registration form.
11. **Member proof** is still a placeholder; 2–3 named testimonials with permission are needed.
12. **Unconfirmed copy facts:** Dan's "season he had it backwards" story, `support@orderofkings.org`, Dan bio wording ("marriage still on fire after decades").
13. **10DLC campaign opt-in URL** update (goshenites.com/sms is 404) belongs to the CRM person; completion unconfirmed.
14. **Deferred tests:** two-step (email-first) form; phone optional vs required.
15. **Not built from the training:** live chat with setters, support phone, confirmation-page application/call funnel (`showApplySection` off), GHL reminder copy (offered, not written by this agent).
16. **Watch PostHog quotas:** session recordings at 100% (5,000/month free); data warehouse over its free limit from another sync.
17. **Real-device verification** of the iPhone keyboard focus / `+` number / popup in Safari and the FB in-app browser was requested of Charles but not confirmed.
