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
| `netlify/functions/register.js` | Registration → GHL (PNS) + confirmation email + Meta CAPI (+ gated CDR copy). See below. |
| `site/funnel/` | Funnel config, CSS, JS, calendar helper. |
| `scripts/`, `tests/` | .ics builder, GHL custom-field setup, unit tests. Not deployed. |

## Registration funnel (v1)
| URL | File | What |
|---|---|---|
| `/` | `site/index.html` | Registration page, landing v2: Copy's words (`01b_landing_v2.md` v2.2; hero + form from v1.0) on Brand's design (`pns/work/brand/page/`). Form → `/confirmed` (or `/vip` once `vipLive` is on). |
| `/confirmed` | `site/confirmed.html` | Thank-you: calendar (Google + .ics), Readiness Score step, email/text notes, "Send the link". `?vip=1` = VIP view (display only). |
| `/live` | `site/live.html` | Where people watch. Holding message until `liveYoutubeId` is set, then the YouTube embed (+ `liveBuyUrl` button). Every calendar entry and email links here. |
| `/prepared-not-scared-2027.ics`, `/prepared-not-scared-2027-vip.ics` | `site/*.ics` | Apple/Outlook calendar files (4 nights; VIP adds the 4 VIP hours). Generated: `node scripts/build-ics.js`. |

Everything you'd change is in **`site/funnel/config.js`**: session times, VSL Wistia IDs, Meta pixel ID, `vipLive` + VIP checkout URL, Readiness Score URL, `/live` YouTube ID, headline A/B (`heroTest`), offer FAQ (`showOfferFaq`), phone required. Times are said as **6 PM Central only** on every page and email.

**Consent wording** (SMS sms_v3 / WhatsApp whatsapp_v2) lives in ONE place: the `.optin` blocks in `site/index.html` (label text + `data-consent-version` on the same element). The browser sends that exact text + version; the server stores what it receives.

**Submit flow** (`site/funnel/funnel.js`): the form posts to the `register` function (GHL + Meta CAPI) and, in parallel, a Netlify Forms backup (form `funnel-registration`). Then the Meta pixel `CompleteRegistration` (same event ID as the server copy) and the redirect, with `{first_name, email, sms}` in the `#fragment`. `?internal=1` marks a team browser (no pixel, no CAPI, GHL tag `pns2027-internal`); `?internal=0` undoes it. `?hero=control|variant` forces a headline.

### Registration page design (landing v2)
- `site/funnel/landing.css` is the ONLY stylesheet on `/` (no `funnel.css`). Part 1 = Brand's `page.css`, lifted as is (asset paths only: PNG marks → WebP in `site/assets/lp/`, the font → `site/assets/fonts/LibreFranklin-VF.woff2`, a 36 KB Latin subset of the variable font). Part 2 = the form, A/B arms, video embed, footer. To take a new Brand version, paste their `page.css` over Part 1 and redo the path changes. Part 3 = Brand's hero wall B (`hero_wall.css`), pasted as is; the pictures are in `site/assets/lp/wall/` (phones get the 780 px one only, via `<picture>`). Part 4 = Brand's section pictures, drop 1 (`visuals.css` @ 940367f), pasted as is; pictures in `site/assets/lp/vis/` (walk-away table, the seven tags, six government papers, Dr. Stella's wall), all lazy-loaded. Keep the `<source media>` lines and the width/height on `<source>` as Brand wrote them (the tags picture switches between a tall and a wide file). Part 5 = drop 2 (`visuals2.css` @ 5d729d1): a picture on each night card (`picture.np`, first child of each `li.night`) and the workbooks under "Free with your seat" (`figure.shot.seat-pic`); /confirmed card 2 has `picture.step-pic` (score on a phone, `/assets/lp/after/score_1056`). Part 6 = Funnel, Charles's Dec 19 feedback: under 900 px the hero is one column in this order (date, headline, video, sub, the four, facts, form) via `display: contents` on `.head`, `.hv-control`/`.hv-variant` and `.l`, so the video is on the first phone screen (checked down to 375x548); the wall sits dimmed behind the date and headline instead of as a band; a smaller facts strip on phones and one row of four from 600 to 899. The government strip (Part 4 `.gov`) is gone from the markup; its CSS stays in Part 4 unused. The news carousel in `#fear` (end of Part 6 + `initNews()` in funnel.js) replaces the red-string tags picture: the cards are plain HTML in `index.html`, generated from Copy's `pns/work/copy/funnel/carousel_cards.csv` (rows with status "use", in Copy's order), and each card's source is in the Sources list under it. To change a card, edit both the card and its Sources line. Cards are not links (Copy + PM). Part 7 = Brand's screenshot cards (`handoff4/carousel2.css` @ a058b4d), pasted as is: each card is a remade page (outlet name in our type, plain site address, the real headline word for word, a picture on nine cards; no dates on the cards, Charles Dec 19, they stay in Sources), written into `index.html` by Brand's `handoff4/build_cards.py` from Copy's csv; two columns (CSS `columns`) from 600 to 899 and from 1100 up. A `<mark>` gets a red ring/underline drawn over the card. Still list (reduced motion, no JS): the first four cards (six in two columns); all 18 are in Sources (with dates), then the picture credit. The card pictures switch from lazy to eager when the window is within about a screen of view (Brand). Part 8 = Brand's pictures redo (`handoff3/pictures.css` @ 5d15749): new night pictures under the same names, the whole picture on phones, night titles sized to fit three lines on the four-up cards, and the `.warn-pic` figure (part B). `#warn` and `#host` are rebuilt to Copy's 01c (Message's brief): six questions in `#warn` (`data-night` = the night that answers each; with hero B the h2 swaps to its `.hv-variant`), and in `#host` the Texas 2021 headline, four facts (the `data-today` one is pending Charles) and a hidden `[data-student-messages]` slot that shows only when `PNS_CONFIG.showStudentMessages` is true and it has at least one `<li>`.
- **/confirmed and /vip in the new look** (Brand, `pns/work/brand/pages_after/` @ a660493): whole pages from Brand, `body.after`, load `landing.css` then `/funnel/after.css` (everything scoped to `body.after`), no `funnel.css`, no Google fonts. Same words and hooks; the opt-in block, footer and VIP FAQ are byte for byte. /confirmed shows `/assets/lp/wall/wall_1920` behind its first screen on wide screens (keep that path) and the calendar picture from `/assets/lp/after/`. **/score and /live** followed (Brand @ 1e128a7): same route, `body.after`, landing.css + after.css; the score app markup and score-content.js are untouched (the look is CSS on what funnel.js writes); /live has four `data-live="holding"` elements (initLive hides them all). No page loads `funnel.css` any more (the file is kept for now); the plain pages (about, contact, privacy, terms, sms, text, thanks, 404) use `/assets/site.css`, untouched. The Wistia player is D6281B everywhere.
- Marker marks: `.mk.mk-swipe|mk-ring|mk-line` + `data-mk`. `funnel.js` adds `html.mk-anim` and `.on` as each scrolls into view, so they draw themselves on; with no JS, reduced motion or `?still` they are simply there.
- Sticky phone button `#m-cta`: shows once the form has scrolled off the top, and hides while any section button is on screen.
- **Short form (Charles, Dec 18: too much text).** The SMS/WhatsApp consent box(es) appear only once a mobile number is being typed (`data-optin-on-phone` on `#reg-form`, logic in `initForm` in funnel.js); if the number is cleared they hide and are unticked. A box never starts ticked (unticked on load, `autocomplete="off"`, and again on a back-button restore), and an unticked box never blocks submit (Accounts' conditions, Dec 18). Consent wording is unchanged (sms_v3 / whatsapp_v2) and is still stored exactly as shown. Under the button: one reassurance line + one Terms/Privacy line. /sms is not affected.
- **Second chance for reminders on /confirmed (Accounts, Dec 18).** If no box was ticked, the form leaves `pns_optin` in sessionStorage (this tab only, never in a URL, because the pixel reports page addresses) and /confirmed shows one unticked box (SMS for US numbers, WhatsApp otherwise) with the same wording and version as /. "Send me reminders" posts event `messaging_optin` to the register function: the consent fields, `pns_*_consent_page` = /confirmed, tags `pns2027-sms-optin` / `pns2027-whatsapp-optin` + `pns2027-optin-thankyou`. No email, no Meta, no CDR, no ad fields. Netlify Forms backup `messaging-optin`. `tests/consent-wording.test.js` keeps the labels on /, /confirmed and /sms identical. New GHL fields `pns_sms_consent_page`, `pns_whatsapp_consent_page` (also written on sign-up): run `scripts/ghl-setup-fields.js --apply` once; until then they are skipped.

### `netlify/functions/register.js`: what each env var turns on
Set in Netlify → Site configuration → Environment variables (secret, scope Functions), then redeploy. Nothing is sent anywhere while they're blank; the Netlify Forms backup always works.
| Env var | Effect |
|---|---|
| `GHL_PIT_PNS` (fallback `GHL_PIT`) | PNS sub-account Private Integration token: upsert contact + `pns_*` custom fields, tags `pns2027`, `pns2027-registered`, `pns2027-sms-optin` / `pns2027-whatsapp-optin` (when ticked), `pns2027-internal` |
| `GHL_LOCATION_ID` | default `TVXBIkNqrQ4ZS0UvnoKk` |
| `SEND_CONFIRMATION_EMAIL=1` | sends the confirmation email (`lib/confirmation-email.js`) from "Dr. Stella Immanuel" <stella@preparednotscared.org>, once per contact ever (tag `pns2027-confirmation-sent`) |
| `META_DATASET_ID` + `META_CAPI_TOKEN` | Conversions API `CompleteRegistration`, deduplicated with the pixel |
| `META_TEST_EVENT_CODE` / `META_PURCHASE_TEST_CODE` | test codes still count in the dataset (Meta does not drop test-coded events; they are used for targeting and measurement). Set only for a one-off test and remove right after. Leave both unset while ads run. `META_PURCHASE_TEST_CODE` applies to $0 (promo) Whop orders only; without it those send nothing |
| `CDR_SYNC_ENABLED=1` + `GHL_PIT_CDR` (+ `GHL_CDR_LOCATION_ID`, default `DFP2ZxMAUJBlGkoQlwyI`) | copies SMS opt-ins to the CDR sub-account (backup texting number). Runs ONLY when the consent version is not `sms_v3` (sms_v3 names PRGN only) |

GHL token scopes: contacts.write, contacts.readonly, conversations/message.write, locations/customFields.readonly (+ .write for the setup script).
Custom fields: `node scripts/ghl-setup-fields.js --location <id> [--token-env GHL_PIT_PNS] [--apply]` (dry run by default; never prints the token).
The function answers `200 {ok, ghl, meta, cdr}` (each `ok` / `skipped` / `failed`) and never fails a registration because GHL or Meta failed. Logs: Netlify → Logs → Functions → `register`.

Tests: `node --test tests/*.test.js` (mocked fetch; no network).

### Ad attribution (ads are judged on buyers)
- Every funnel page remembers the last ad click (`utm_source/medium/campaign/content/term` + `fbclid`) in localStorage `pns_attr` for 45 days, so a visitor who clicks an ad, leaves and comes back later still counts for that ad. A URL with UTMs always replaces the stored click.
- The sign-up sends those values to GHL: `pns_utm_*` = the latest sign-up's ad; `pns_first_utm_*` + `pns_first_registered_at` = the contact's FIRST sign-up's ad, written once and never overwritten. `utm_content` is the ad (Viktor sets `{{ad.name}}` / `{{ad.id}}`).
- Checkout links (VIP `vipCheckoutUrl`, the `/live` buy button `liveBuyUrl`, later the Prepare Pack) get `?email=` plus the same UTMs. Whop may not keep UTMs from a hosted link, so the dependable join is **purchase email → GHL contact → `pns_first_utm_content`**. When Whop is live: create checkouts through Whop's API with `metadata` (email + utm_content) and add a Whop `payment.succeeded` webhook → GHL purchase tag + server-side Meta Purchase.

### Readiness Score (`/score`, v2, `rs_v2_stella30`)
- Dr. Stella's own assessment (copied with her permission; spec `pns/work/funnel/readiness/SPEC_v2.md`, source `stella_form_source.md`): 30 questions, 10 areas x 3, her words, her 5 answers (0-4). Takes 3-5 minutes (`scoreMinutes`).
- Dec 21 redo (Charles: nicer, easier for all ages, mobile first): ONE question per screen (38 with the household ones), big full-width answers (filled ink + tick when chosen), a tap moves on after 250 ms; multi-select screens and the optional last one have a Next button; Back (always, keeps answers) + "Question 7 of 38" + a thin bar stuck to the top; the area name small above the question; no footer while answering. Areas are ASKED in `displayOrder` (score-content.js: First Aid first, Faith 9th); the DATA (pns_rs_answers, pns_rs_area_1..10, codes) stays in her order, and the result's bars and priority list keep her rules.
- Changes from hers (flag for Charles): area 2 is "First Aid & Household Supplies" with the spec's Q4-Q6 (no medical words); Q7 says "good strategies" (hers: one word from the restricted list). Both are text swaps in `score-content.js`.
- Her math (`score-core.js`, unit-tested): pct = round(sum/120*100); area % = round(sum/12*100), red bar below 50; bands Getting Started (0-39), Building Your Foundation (40-59), Growing Stronger (60-79), Well Prepared (80-100) with her messages; priority items = answers 0/1, cards sorted gaps first, then lowest %, then most gaps. "Your lowest area is X. Night N covers it." (lowest %; tie -> more gaps, then her order).
- Then "About your household" (8 questions, not scored), the gate (only when we don't know who she is), and the result: %, area bars, band, lowest area, her priority cards, "In four nights...", the calendar ("See you Tuesday, Jan 19 at 6 PM Central"). No offer, no price.
- Every code (answers, areas, bands, household answers) is listed at the top of `site/funnel/score-content.js`.
- Saved via the register function (`event: score_completed`). The server recomputes every number from `pns_rs_answers` and refuses a post whose numbers disagree or whose household answers are off the allow-lists. GHL fields: `pns_rs_version`, `pns_rs_pct`, `pns_rs_band`, `pns_rs_area_1`..`10`, `pns_rs_lowest_area`, `pns_rs_night`, `pns_rs_priority_count`, `pns_rs_answers` ("4,3,1,..."), `pns_rs_at`, `pns_rs_home`, `pns_rs_people`, `pns_rs_depends`, `pns_rs_worry`, `pns_rs_held_back`, `pns_rs_budget`, `pns_rs_ready`, `pns_rs_trained` (run `scripts/ghl-setup-fields.js --apply` once; missing fields are skipped). Tags: `pns2027-score-done`, `pns2027-score-<band>`, `pns2027-lowest-<area>`, `pns_home_*`, `pns_people_*`, `pns_dep_*`, `pns_worry_*`, `pns_heldback_*`, `pns_budget_*`, `pns_ready_*`, `pns_trained_*`, `pns2027-hot-lead` (ready to start now). Netlify Forms backup `readiness-score`. No email, no Meta CAPI, no CDR. Pixel: `trackCustom ReadinessScoreCompleted` with no parameters (no answers ever go to Meta).
- Kept on the device (localStorage `pns_score`, 120 days, same email + same version): coming back reopens the result. Who she is: `#r=`, `#e=&n=`, or stored on the device.
- The page has no word from the restricted list (tested), so its footer says "Not professional, legal or financial advice."

## Other pages (A2P / legal)
| URL | File | Purpose |
|---|---|---|
| `/sms` | `site/sms.html` | Opt-in form: first name, email, mobile (optional), SMS box (US numbers), WhatsApp box (other countries), Register. `/sms` is the opt-in URL given to the carriers. |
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
