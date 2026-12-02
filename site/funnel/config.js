// =====================================================================
// PREPARED, NOT SCARED 2027 — funnel settings (register / vip / confirmed / score)
// Everything you might need to change lives here. Loaded in <head> on every funnel page,
// so tracking can start early. Empty keys = that integration stays off.
// If you change `sessions`, `sessionMinutes` or `vipMinutesBefore`, run `node scripts/build-ics.js`.
// =====================================================================
window.PNS_CONFIG = {
  name: 'Prepared, Not Scared',
  host: 'Dr. Stella Immanuel',

  // The 4 live sessions. Always write them with the Pacific offset (-08:00 in January).
  // 10:00 AM Pacific each day (placeholder times, not final). Visitors see them in their own time zone.
  sessions: [
    '2027-01-19T10:00:00-08:00',
    '2027-01-20T10:00:00-08:00',
    '2027-01-21T10:00:00-08:00',
    '2027-01-22T10:00:00-08:00',
  ],
  sessionMinutes: 90,    // PLACEHOLDER: confirm session length
  vipMinutesBefore: 60,  // the VIP hour starts this many minutes before each main session

  // $47 VIP checkout (GHL order form on Stripe). Set its after-payment redirect to:
  //   https://preparednotscared.org/confirmed?vip=1
  vipCheckoutUrl: '',
  vipPrice: 47,
  emailParam: 'email',   // query param the checkout uses to prefill the email ('' = don't prefill)
  // Query params the checkout may add on its redirect; the first one present becomes the Purchase event ID.
  purchaseIdParams: ['order_id', 'transaction_id', 'payment_id', 'invoice_id'],
  offerCheckoutUrl: '',  // $997 Full Spectrum Readiness Protocol (later, ~Jan 9)

  // Wistia media IDs. Blank = a neutral "video coming" box.
  regVslWistiaId: '',
  vipVslWistiaId: '',

  // Family Readiness Score (built in-house). Email/first name are passed in the #fragment, never the query string.
  scoreUrl: '/score',
  scoreMinutes: 5,       // shown on the confirmation page badge; keep it honest

  supportEmail: '',      // e.g. support@preparednotscared.org once the mailbox exists

  // Tracking. All blank until the new PNS accounts exist; nothing loads while blank.
  posthogKey: '',
  posthogHost: 'https://us.i.posthog.com',
  metaPixelId: '',

  // Registration form
  phoneRequired: false,

  // Qualifier pop-up after a successful registration (one tap, never blocks registration).
  // Mode: 'popup' (default) or 'off'. Live value: PostHog flag "qualifier_mode". QA override: ?q=popup|off
  // Codes must match QUALIFIER_CODES in netlify/functions/register.js.
  qualifier: {
    title: "What's your household's preparedness budget for the next 3 months?",   // PLACEHOLDER copy
    note: 'So we can tailor the event to you. Never shared.',                     // PLACEHOLDER copy
    options: [
      { code: 'under_500', label: 'Under $500' },
      { code: '500_2k', label: '$500–$2K' },
      { code: '2k_5k', label: '$2K–$5K' },
      { code: '5k_plus', label: '$5K+' },
      { code: 'not_sure', label: 'Not sure' },
    ],
    qualifiedCodes: ['2k_5k', '5k_plus'], // PLACEHOLDER: which answers count as "qualified" (Meta QualifiedRegistration)
  },

  // A/B test on the first screen (hv-control / hv-variant blocks). Off = everyone sees control.
  heroTest: false,

  // Yellow highlight on placeholder copy (<span class="ph-copy">). Turn off once real copy is in.
  showCopyMarks: true,
};
