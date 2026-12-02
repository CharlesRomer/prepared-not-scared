# Prepared, Not Scared 2027

Funnel for the 4-day "Prepared, Not Scared" webinar with Dr. Stella Immanuel (Jan 19-22, 2027).
Main domain: preparednotscared.org. Pattern cloned from the Order of Kings event funnel (CharlesRomer/order-of-kings-site, `event/`).

- `docs/launch_brief.md`: what we're building and the rules
- `docs/ook_funnel_knowledge.md`: everything learned building the OOK funnel (architecture, tracking, bugs, Charles's design preferences, 59-step clone checklist)
- `docs/icp_and_offer.md`: ICP ("Marcus, the Watchman Father") + the $997 offer
- `docs/setup_netlify_and_dns.md`: click-by-click Netlify account + GoDaddy DNS setup

## Layout
| Path | What |
|---|---|
| `site/` | Everything that gets published (Netlify publish directory). `docs/` is never deployed. |
| `netlify.toml` | Netlify settings: publish `site`, functions, the `/sms` rewrite, headers. Leave the build settings blank in the Netlify UI. |
| `netlify/functions/geo.js` | Returns the visitor's country (Netlify's own geolocation) so the phone field preselects the right flag. |

## Pages (placeholder phase, for the SMS carrier / A2P 10DLC review)
| URL | File | Purpose |
|---|---|---|
| `/` and `/sms` | `site/index.html` | Opt-in form: first name, email, mobile (optional), SMS box (US numbers), WhatsApp box (other countries), Register. `/sms` is the opt-in URL given to the carriers. |
| `/privacy` | `site/privacy.html` | Privacy Policy (Viktor's draft v1, Part 2A, word for word) |
| `/terms` | `site/terms.html` | Terms and Conditions (draft v1, Part 2B, word for word) |
| `/thanks` | `site/thanks.html` | Success page when the form is sent without JavaScript |

Legal and consent wording comes from `docs/sms_privacy_terms_a2p_DRAFT.txt`. Don't edit it on the page without changing the draft (and the A2P submission text) too. `[BRACKETED]` placeholders are highlighted in yellow until Charles fills them in.

## Form data
Submissions go to **Netlify Forms** (form name `registration`) until the new GHL account exists. Each one stores:
`first_name, email, phone` (as typed), `phone_e164, phone_country, sms_consent, whatsapp_consent` (true/false),
`sms_consent_at / whatsapp_consent_at` (ISO time), `sms_consent_version / whatsapp_consent_version` (`sms_v1` / `whatsapp_v1`),
`sms_consent_text / whatsapp_consent_text` (exact checkbox wording), `consent_boxes_shown` (`sms` / `whatsapp` / `both`),
`page_url, timezone, submitted_at, utm_*, fbclid`. Netlify adds the IP address and user agent itself.

Which consent box shows: the SMS box for US numbers (and US territories), the WhatsApp box for every other country (Canada included,
because the A2P campaign covers US numbers only), and both boxes when the country can't be detected. Switching the phone's
country unticks any box that gets hidden. Ticking a box without a phone number asks for the number.
