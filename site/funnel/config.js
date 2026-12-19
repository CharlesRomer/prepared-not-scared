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
  nightTitles: ['Why we prepare', 'Your first 72 hours', 'Water and power', 'Every step after that'], // Copy v2.2: sentence case everywhere
  sessionMinutes: 90,    // PLACEHOLDER: confirm session length with Charles (only used for calendar end times)
  vipMinutesBefore: 60,  // VIP hour at 5 PM Central, before each night
  liveUrl: 'https://preparednotscared.org/live', // calendar + emails point here; it becomes the live-room link later
  // /live page (webinar platform = YouTube Live). Blank = holding page (Night 1 date + calendar buttons).
  liveYoutubeId: '',     // YouTube video ID of the live stream -> 16:9 embed on /live
  liveBuyUrl: '',        // set during the pitch -> one solid button under the video
  liveBuyLabel: 'Get started', // PLACEHOLDER button text for liveBuyUrl

  // Funnel order (Charles, Dec 12): sign-up -> VIP offer -> thank-you.
  // vipLive:false = sign-ups go straight to the thank-you page (VIP checkout not ready yet).
  vipLive: false,
  vipCheckoutUrl: '',    // Whop $47 checkout. Its after-checkout redirect must be https://preparednotscared.org/confirmed?vip=1
  vipPrice: 47,
  emailParam: 'email',   // query param the checkout uses to prefill the email ('' = don't prefill)
  purchaseIdParams: ['receipt_id', 'payment_id', 'membership_id', 'checkout_id'], // first one present = Purchase event ID

  // Wistia media IDs. Blank = a neutral "video coming" box.
  regVslWistiaId: '',
  // While regVslWistiaId is blank: true = her photo + the red play square + "Video coming" (fine for previews);
  // false = her photo only. MUST be false (or the ID set) the day ads start (Copy + Brand, Dec 18).
  regVslComingSoon: false,
  vipVslWistiaId: '',

  // Readiness Score (built in-house, v1.1: /score, words in /funnel/score-content.js). Blank = the thank-you page
  // shows the "we're sending it to your email" version of step 2 instead of the button.
  scoreUrl: '/score',
  scoreMinutes: 3,       // Copy v1.0: 2 was measured at a fast reader's pace; say 3 so nobody runs over
  // Dr. Stella's filmed result clips (RS1-RS3), one per band, shown above the band message. Blank = no video box.
  scoreBandWistiaIds: { just_starting: '', partway: '', well_on_way: '' },

  supportEmail: 'support@preparednotscared.org',

  // Meta pixel (dataset ID on Dr. Stella's ad account). Blank = no pixel loads.
  metaPixelId: '',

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
