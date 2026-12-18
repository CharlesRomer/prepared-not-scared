// DRAFT, not approved by Charles or checked by Dr. Stella. Statements copied word for word from
// pns/work/offer/pack_tool_spec_DRAFT.md part 6; do not reword (the Pack score carries over).
//
// Readiness Score content (score_version 'rs_v1_pack20'): EVERY statement, label and result string lives here;
// the logic (score-core.js, funnel.js) holds no wording. Copy & Scripts' words drop in with one edit.
// - Statements + scale: the Prepare Pack's "moving score" (part 6), word for word, with the Pack's 3-point scale.
//   17 of its 20: the three week-5 statements are left out of this public page (the Pack asks them at its Start).
//   IDs = the Pack week + a letter (w1a, w1b, w2a ...) so a buyer's first Pack score carries over by email.
// - Profile P1-P4: the Pack's inputs (part 4). P5 (3-month budget) is ours, for segmentation.
// - `draft: true` = wording WE wrote (intro, band messages, gate, result labels, P5). ?marks=1 shows it in yellow.
// - The result is words only: never a number, percentage or "out of". Band names are fixed by the PM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNS_SCORE_DATA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    version: 'rs_v1_pack20',

    intro: {
      title: "Dr. Stella's Readiness Score",
      lines: [
        { text: 'A few quick questions about your home.', draft: true },
        { text: 'At the end you see where your house stands today, and where to start.', draft: true },
      ],
      time: 'About 2 minutes', // measured: see the PR (reading every word at ~200 wpm + ~2 s per tap)
      start: { text: 'Start', draft: true },
    },

    // The Pack's scale, exactly.
    scale: [
      { v: 0, label: 'Not yet' },
      { v: 1, label: 'Partly' },
      { v: 2, label: 'Yes' },
    ],
    gapMax: 1, // "Not yet" or "Partly" = a to-do under "Start here"

    // Profile first (best data first). Not scored. P1-P4 = the Pack's inputs (part 4); no medical-device tick here.
    profile: [
      { code: 'p1', field: 'home_type', text: 'Do you live in a house or an apartment?', options: [
        { code: 'house', label: 'House' }, { code: 'apartment', label: 'Apartment' } ] },
      { code: 'p2', field: 'adults', text: 'How many adults live in your home, including you?', options: [
        { code: '1', label: '1' }, { code: '2', label: '2' }, { code: '3', label: '3' }, { code: '4', label: '4' }, { code: '5_plus', label: '5+' } ] },
      { code: 'p3', field: 'children', text: 'How many children?', options: [
        { code: '0', label: '0' }, { code: '1', label: '1' }, { code: '2', label: '2' }, { code: '3', label: '3' }, { code: '4_plus', label: '4+' } ] },
      { code: 'p4', field: 'household_ticks', multi: true, next: 'Next', text: 'Tick any that apply', options: [
        { code: 'baby', label: 'Baby' }, { code: 'over_70', label: 'Someone over 70' }, { code: 'pet', label: 'A pet' },
        { code: 'all_electric', label: 'All-electric home' }, { code: 'none', label: 'None of these', exclusive: true } ] },
      { code: 'p5', field: 'prep_budget', draft: true, text: 'How much could you set aside to get ready over the next 3 months?', options: [
        { code: 'under_100', label: 'Under $100' }, { code: '100_500', label: '$100 to $500' },
        { code: '500_2000', label: '$500 to $2,000' }, { code: '2000_plus', label: 'More than $2,000' },
        { code: 'no_say', label: "I'd rather not say" } ] },
    ],

    // Areas, in tie-break order (a tie for "Start here" goes to the earlier one). `night` = which night covers it.
    areas: [
      { code: 'plan', name: 'Your first 72 hours', night: 2, draft: true },
      { code: 'water', name: 'Water', night: 3 },
      { code: 'power', name: 'Power and the house', night: 3, draft: true },
      { code: 'food', name: 'Food', night: 4 },
    ],

    // 17 statements, word for word from the Pack (part 6), in Pack-week order. ID = week + letter.
    questions: [
      { code: 'w1a', week: 1, area: 'plan', text: 'Our family plan is written on one page and everyone here has seen it' },
      { code: 'w1b', week: 1, area: 'plan', text: 'We have two meeting places and an out-of-state contact, and everyone knows them' },
      { code: 'w2a', week: 2, area: 'water', text: 'We have 3 days of drinking water for everyone here' },
      { code: 'w2b', week: 2, area: 'food', text: 'We have 3 days of food we can eat without cooking' },
      { code: 'w2c', week: 2, area: 'plan', text: 'There is a packed bag for each person and we could leave in ten minutes' },
      { code: 'w3a', week: 3, area: 'water', text: 'We have 14 days of water stored' },
      { code: 'w3b', week: 3, area: 'water', text: 'We have a water filter and have used it once' },
      { code: 'w4a', week: 4, area: 'food', text: 'We have a written 14-day menu of food we already eat' },
      { code: 'w4b', week: 4, area: 'food', text: 'We have 14 days of food at home' },
      { code: 'w6a', week: 6, area: 'power', text: 'We can light the house and charge our phones for 3 days with no grid' },
      { code: 'w7a', week: 7, area: 'food', text: 'We have 30 days of food at home, dated and rotated' },
      { code: 'w8a', week: 8, area: 'power', text: 'We can cook a hot meal without power, safely' },
      { code: 'w8b', week: 8, area: 'power', text: 'We have a toilet and hand-washing plan with no running water' },
      { code: 'w9a', week: 9, area: 'power', text: 'One room in our home has backup power for what must keep running' },
      { code: 'w10a', week: 10, area: 'power', text: 'Smoke and carbon monoxide alarms work and everyone knows the shut-offs' },
      { code: 'w11a', week: 11, area: 'plan', text: 'Our documents are in one folder we can grab, and we keep cash at home' },
      { code: 'w12a', week: 12, area: 'plan', text: 'One other household near us knows our plan and we know theirs' },
    ],

    // Fixed band names (PM). Cut-offs on the share of the maximum (sum / (2 x 17)): < 0.40, < 0.75, else.
    bands: [
      { code: 'just_starting', name: 'Just starting', below: 0.40, message: 'Most people are right here. Nobody gave them the plan. Night 1 starts there.', draft: true },
      { code: 'partway', name: 'Partway there', below: 0.75, message: "You've started. Now you need the order: what to do next, and what's missing.", draft: true },
      { code: 'well_on_way', name: 'Well on your way', below: Infinity, message: "You've done more than most. These four nights show you what's still missing.", draft: true },
    ],
    goodFrom: 1.25, // an area whose average answer (0-2) is at least this is "In good shape"

    // Email gate: only when we don't already know who this is (no sign-up on this device, no #r= / #e= link).
    gate: {
      title: { text: 'Your result is ready', draft: true },
      line: { text: 'Add your first name and email to see it.', draft: true },
      firstName: 'First name',
      email: 'Email',
      button: { text: 'See my result', draft: true },
      note: { text: 'We keep your result with your seat for the four nights. We never sell your email.', draft: true },
      errName: 'Please type your first name.',
      errEmail: "That email doesn't look right. Please check it.",
    },

    result: {
      heading: 'Your Readiness Score:',
      startHere: { text: 'Start here:', draft: true },
      // {n} night number, {title} night title, {date} "Wed Jan 20"
      nightLine: { text: 'Night {n} covers this: {title}, {date}, 6 PM Central.', draft: true },
      noGaps: { text: 'You have the basics here. Keep building on them.', draft: true },
      next: { text: 'Next', draft: true },
      good: { text: 'In good shape', draft: true },
      calendarTitle: { text: 'Add all 4 nights to your calendar', draft: true },
      calendarButton: 'Add to Google Calendar',
      calendarAlt: 'Apple or Outlook calendar',
      bring: { text: 'Bring this to Night 1.', draft: true },
      retake: { text: 'Retake', draft: true },
    },

    back: 'Back',
  };
});
