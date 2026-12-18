// DRAFT, not approved by Charles or checked by Dr. Stella. Statements copied word for word from
// pns/work/offer/pack_tool_spec_DRAFT.md part 6; do not reword (the Pack score carries over).
//
// Readiness Score content (score_version 'rs_v1_pack20'): EVERY statement, label and result string lives here;
// the logic (score-core.js, funnel.js) holds no wording. Copy & Scripts' words drop in with one edit.
// - Statements + scale: the Prepare Pack's "moving score" (part 6), word for word, with the Pack's 3-point scale.
//   17 of its 20: the three week-5 statements are left out of this public page (the Pack asks them at its Start).
//   IDs = the Pack week + a letter (w1a, w1b, w2a ...) so a buyer's first Pack score carries over by email.
// - Profile P1-P4: the Pack's inputs (part 4). P5 (3-month budget) is ours, for segmentation.
// - Every other string: Copy & Scripts v1.0 (pns/work/copy/funnel/05_readiness_score_strings.md, Dec 18), word for word.
//   `draft: true` = wording nobody on Copy has reviewed yet; ?marks=1 shows it in yellow. None left today.
// - The result is words only: never a number, percentage or "out of". Band names are fixed by the PM.
// - Each band's filmed clip (RS1-RS3) goes above its message: Wistia IDs in config.js `scoreBandWistiaIds`.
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
        'How ready would your family be in an emergency?',
        'Read each line about your home and tap Not yet, Partly or Yes. Be honest. There are no wrong answers.',
        'At the end you see where your house stands today, and where to start.',
      ],
      time: 'About 3 minutes', // 2 was measured at a fast reader's pace; Copy rounds up so nobody runs over
      start: 'Start',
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
      { code: 'p5', field: 'prep_budget', text: 'Over the next 3 months, about how much could you put toward getting your house ready?',
        help: 'There is no wrong answer. You can start with very little.', options: [
        { code: 'under_100', label: 'Under $100' }, { code: '100_500', label: '$100 to $500' },
        { code: '500_2000', label: '$500 to $2,000' }, { code: '2000_plus', label: 'More than $2,000' },
        { code: 'no_say', label: "I'd rather not say" } ] },
    ],

    // Areas, in tie-break order (a tie for "Start here" goes to the earlier one). `night` = which night covers it;
    // `nightLine` = the line under "Start here" (says only what that night has promised; dates match config.sessions).
    areas: [
      { code: 'plan', name: "Your family's plan", night: 2, nightLine: 'Night 2 is where you build this. Your first 72 hours, Wed Jan 20, 6 PM Central.' },
      { code: 'water', name: 'Water', night: 3, nightLine: 'Night 3 covers this. Water and power, Thu Jan 21, 6 PM Central.' },
      { code: 'power', name: 'Power and your home', night: 3, nightLine: 'Night 3 covers this. Water and power, Thu Jan 21, 6 PM Central.' },
      { code: 'food', name: 'Food', night: 4, nightLine: 'Night 4 shows you every step, from three days to three months. Fri Jan 22, 6 PM Central.' },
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
      { code: 'w6a', week: 6, area: 'power', text: 'We can light the house and charge our phones for 3 days with the power off' },
      { code: 'w7a', week: 7, area: 'food', text: 'We have 30 days of food at home, dated and rotated' },
      { code: 'w8a', week: 8, area: 'power', text: 'We can cook a hot meal without power, safely' },
      { code: 'w8b', week: 8, area: 'power', text: 'We have a toilet and hand-washing plan with no running water' },
      { code: 'w9a', week: 9, area: 'power', text: 'One room in our home has backup power for what must keep running' },
      { code: 'w10a', week: 10, area: 'power', text: 'Smoke and carbon monoxide alarms work and everyone knows the shut-offs' },
      { code: 'w11a', week: 11, area: 'plan', text: 'Our documents are in one folder we can grab, and we keep cash at home' },
      { code: 'w12a', week: 12, area: 'plan', text: 'One other household near us knows our plan and we know theirs' },
    ],

    // Fixed band names (PM). Cut-offs on the share of the maximum (sum / (2 x 17)): < 0.40, < 0.75, else.
    // Messages = what Dr. Stella says in her filmed result clips (RS1, RS2, RS3), which play above them.
    bands: [
      { code: 'just_starting', name: 'Just starting', below: 0.40, message: 'Good. Now you know where you stand. Nobody ever gave you the plan. These four nights were made for exactly where you are.' },
      { code: 'partway', name: 'Partway there', below: 0.75, message: "You've started. Good. What you need now is the order: what comes next, and what can wait. That is what the four nights give you." },
      { code: 'well_on_way', name: 'Well on your way', below: Infinity, message: "Good. Come to the four nights and check your plan against Dr. Stella's. And bring somebody who has not started." },
    ],
    goodFrom: 1.25, // an area whose average answer (0-2) is at least this is "In good shape"

    // Email gate: only when we don't already know who this is (no sign-up on this device, no #r= / #e= link).
    // It saves the result only; it does NOT register her for the event. So the note is Copy's "stores the result"
    // version, and it is true: the result is kept on her GHL contact and on this device (the page reopens on it).
    gate: {
      title: 'Your result is ready',
      line: 'Add your first name and email to see it.',
      firstName: 'First name',
      email: 'Email',
      button: 'See my result',
      note: 'We keep your result so you can come back to it. We never sell your email.',
      errName: 'Please type your first name.',
      errEmail: "That email doesn't look right. Please check it.",
    },

    result: {
      heading: 'Your Readiness Score:',
      startHere: 'Start here:',
      notDone: 'These are not done yet:', // above the statements, so "We have 3 days of water..." doesn't read as done
      noGaps: 'You have the basics here. Keep building on them.',
      next: 'Next',
      good: 'In good shape',
      calendarTitle: 'Add all 4 nights to your calendar',
      calendarButton: 'Add to Google Calendar',
      calendarAlt: 'Apple or Outlook calendar',
      bring: 'Bring this with you on night one.',
      retake: 'Take it again',
    },

    back: 'Back',
  };
});
