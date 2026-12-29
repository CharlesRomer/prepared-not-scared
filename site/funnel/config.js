// =====================================================================
// PREPARED, NOT SCARED 2027: funnel settings (registration / thank-you / live / VIP)
// Everything you might need to change lives here. Loaded in <head> on every funnel page.
// Empty keys = that integration stays off.
// If you change `sessions`, `sessionMinutes` or `vipMinutesBefore`, run `node scripts/build-ics.js`
// (and update netlify/functions/lib/event.js, which the confirmation email uses).
// =====================================================================
window.PNS_CONFIG = {
  name: 'Prepared, Not Scared 2027',
  host: 'Dr. Stella Immanuel',
  siteUrl: 'https://preparednotscared.org',

  // The 4 live nights, 6 PM Central (Central only, everywhere: Charles, Dec 12). -06:00 = CST in January.
  sessions: [
    '2027-01-19T18:00:00-06:00',
    '2027-01-20T18:00:00-06:00',
    '2027-01-21T18:00:00-06:00',
    '2027-01-22T18:00:00-06:00',
  ],
  nightTitles: ['Why we prepare', "Your family's 72-hour plan", 'Water and power', 'Every step, up to three months'], // Copy v2.2: sentence case everywhere
  sessionMinutes: 90,    // PLACEHOLDER: confirm session length with Charles (only used for calendar end times)
  vipMinutesBefore: 60,  // VIP hour at 5 PM Central, before each night
  liveUrl: 'https://preparednotscared.org/live', // calendar + emails point here; it becomes the live-room link later
  // /live page (webinar platform = YouTube Live). Blank = holding page (Night 1 date + calendar buttons).
  liveYoutubeId: '',     // YouTube video ID of the live stream -> 16:9 embed on /live
  liveBuyUrl: '',        // set during the pitch -> one solid button under the video
  liveBuyLabel: 'Get started', // PLACEHOLDER button text for liveBuyUrl
  // /replay (replay ads + emails): one YouTube ID per night; blank = "goes up the morning after". Free replays end here.
  replayYoutubeIds: ['', '', '', ''],
  replayEndsAt: '2027-01-24T23:59:59-06:00',
  // /pack (offer ads + sales emails): the sales page or checkout. Blank = a holding page. Email + ad tags are added.
  packUrl: '',

  // Funnel order (Charles, Dec 12): sign-up -> VIP offer -> thank-you.
  // vipLive:false = sign-ups go straight to the thank-you page (VIP checkout not ready yet).
  vipLive: true,
  vipCheckoutUrl: 'https://whop.com/checkout/ch_RVAqKs2BSL6pSOk/',    // Whop $47 checkout. Its after-checkout redirect must be https://preparednotscared.org/confirmed?vip=1
  vipPrice: 47,
  emailParam: 'email',   // query param the checkout uses to prefill the email ('' = don't prefill)
  purchaseIdParams: ['receipt_id', 'payment_id', 'membership_id', 'checkout_id'], // first one present = Purchase event ID

  // Wistia media IDs. Blank = a neutral "video coming" box.
  regVslWistiaId: '9xduumj0mn',        // V-01, registration video, full (about 4 min)
  regVslShortWistiaId: 'xx1ok7uney',   // V-02, the short take (about 50 s); shown instead of V-01 when regVslUseShort is true
  regVslUseShort: false,
  // While regVslWistiaId is blank: true = her photo + the red play square + "Video coming" (fine for previews);
  // false = her photo only. MUST be false (or the ID set) the day ads start (Copy + Brand, Dec 18).
  regVslComingSoon: false,
  vipVslWistiaId: '3sp9j93icp', // V-08, 1:23
  // Thank-you page video (/confirmed, free seat). V-09 ends on 'take your Readiness Score'; V-11 is the same video with the
  // fallback ending (write down names), used automatically while scoreUrl is blank. Blank = no video box.
  tyVslWistiaId: 'ci64qeg643',
  tyVslFallbackWistiaId: 'ow9hu5a007',
  // Readiness Score result clips, by band: V-13 just starting (getting_started), V-14 partway there (building + growing),
  // V-15 well on your way (well_prepared). Blank = no clip for that band.
  // Poster frames for the players above (Viktor's stills; Wistia's own thumbnails are the blue-default ones). Path on this site.
  wistiaStills: { '9xduumj0mn': '/assets/lp/stills/PNS-V-01_still.jpg', 'xx1ok7uney': '/assets/lp/stills/PNS-V-02_still.jpg',
    'ci64qeg643': '/assets/lp/stills/PNS-V-09_still.jpg', 'ow9hu5a007': '/assets/lp/stills/PNS-V-11_still.jpg',
    'h461b53m7w': '/assets/lp/stills/PNS-V-13_still.jpg', 'ao2zs7ruwt': '/assets/lp/stills/PNS-V-14_still.jpg', 'qc1j2yv3ls': '/assets/lp/stills/PNS-V-15_still.jpg', '3sp9j93icp': '/assets/lp/stills/PNS-V-08_still.jpg' },
  scoreResultWistiaIds: { getting_started: 'h461b53m7w', building: 'ao2zs7ruwt', growing: 'ao2zs7ruwt', well_prepared: 'qc1j2yv3ls' },

  // Readiness Score (built in-house, v2: Dr. Stella's own 30-question assessment; /score, words in /funnel/score-content.js).
  // Blank = the thank-you page shows the "we're sending it to your email" version of step 2 instead of the button.
  scoreUrl: '/score',
  scoreMinutes: '3-5',   // her own estimate ("Takes 3-5 minutes"); /confirmed says "Takes {scoreMinutes} minutes"

  supportEmail: 'support@preparednotscared.org',

  // PostHog project API key (phc_...) and host (US cloud default). Blank = PostHog off.
  posthogKey: 'phc_X4yMXtjgnMJuJ9uGEOTsM4iYtha4OdWSpcJSLrgDA0m', // public project key (PostHog 'Default project', shared with Charles's other sites; filter by project = pns2027)
  posthogHost: 'https://us.i.posthog.com',

  // Meta pixel (dataset ID on Dr. Stella's ad account). Blank = no pixel loads.
  metaPixelId: '1734873388165661', // PNS dataset in Dr. Stella's business (Dec 24)
  metaPixelId2: '1128708909227959',               // second dataset (Goshen ad account, Tomi's ads). Blank = off. Same events, same event IDs.

  // Registration form. PENDING DECISION (Charles): mobile required (lenient: any 7+ digits) or optional.
  phoneRequired: true,

  // Headline A/B test (Copy v1.0: A = control "If Something Crazy Happens In 2027...", B = variant "You've Had The Warnings...").
  // false = everyone sees A. QA override: ?hero=control|variant (sticks via cookie + localStorage for 60 days).
  heroTest: false,

  // FAQ "Is there an offer?" PENDING Charles (Dec 12 rule: registration assets say nothing about an offer). false = hidden.
  showOfferFaq: false,

  // Dr. Stella section: "From people she has taught" (Foundation: Message + Copy). Real messages only, with permission;
  // none exist yet. false = hidden. Add them as <li> in index.html [data-student-messages] first, then set true.
  showStudentMessages: false,

  // Yellow highlight on wording we invented (<span class="ph-copy">; only the VIP-hours calendar link today). ?marks=1 shows it for one visit.
  showCopyMarks: false,
};
