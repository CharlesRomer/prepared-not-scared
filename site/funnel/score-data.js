// =====================================================================
// Dr. Stella's Readiness Score, v1.1 (score_version 'rs_v1'): EVERY question, label and result string.
// Copy & Scripts' wording drops in here with one edit; nothing else needs to change.
//
// Source: Dr. Stella's own 30-question Preparedness Assessment (prepare.drstellamd.com/Assessment, captured Dec 2;
// ook_agents pns/work/icp/research/stella_socials_and_sites.md §4). Her 5-point answer scale and labels are used as-is.
// Each question's `src` says where its words come from:
//   'her Qn'      = her wording, verbatim
//   'her Qn trim' = her question, shortened
//   'ours'        = new (not in her assessment)
// Areas kept: the six the four nights teach. Her other four areas are left out on purpose (reasons in the PR).
//
// `draft: true` = wording WE wrote that Copy & Scripts hasn't approved yet. With ?marks=1 it shows in yellow.
// Rules: the result is words only (never a number, percentage or "out of"); band names are fixed by the PM.
// =====================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNS_SCORE_DATA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    version: 'rs_v1',

    intro: {
      title: "Dr. Stella's Readiness Score",
      lines: [
        { text: 'A few quick questions about your home.', draft: true },
        { text: 'At the end you see where your house stands today, and where to start.', draft: true },
      ],
      time: 'About 3 minutes', // measured: see the PR (reading every question at ~200 wpm + ~2 s per tap)
      start: { text: 'Start', draft: true },
    },

    // Her scale, her labels, scored 0-4.
    scale: [
      { v: 0, label: 'Not prepared at all' },
      { v: 1, label: 'Just getting started' },
      { v: 2, label: 'Somewhat prepared' },
      { v: 3, label: 'Mostly prepared' },
      { v: 4, label: 'Well prepared' },
    ],

    // Profile first (best data first). Not scored. All wording ours (PM spec), not yet checked by Copy.
    profile: [
      { code: 'p1', field: 'home_type', draft: true, text: 'What kind of home do you live in?', options: [
        { code: 'house', label: 'House' }, { code: 'apartment', label: 'Apartment or condo' },
        { code: 'mobile_home', label: 'Mobile home' }, { code: 'other', label: 'Other' } ] },
      { code: 'p2', field: 'household_size', draft: true, text: 'How many people live in your home, including you?', options: [
        { code: '1', label: 'Just me' }, { code: '2', label: '2' }, { code: '3_4', label: '3 to 4' }, { code: '5_plus', label: '5 or more' } ] },
      { code: 'p3', field: 'dependents', draft: true, multi: true, next: 'Next', text: 'Who depends on you? Tick all that apply.', options: [
        { code: 'children', label: 'Children' }, { code: 'older_relatives', label: 'Older parents or relatives' },
        { code: 'pets', label: 'Pets' }, { code: 'special_needs', label: 'Someone with special needs' },
        { code: 'none', label: 'No one else', exclusive: true } ] },
      { code: 'p4', field: 'prep_budget', draft: true, text: 'How much could you set aside to get ready over the next 3 months?', options: [
        { code: 'under_100', label: 'Under $100' }, { code: '100_500', label: '$100 to $500' },
        { code: '500_2000', label: '$500 to $2,000' }, { code: '2000_plus', label: 'More than $2,000' },
        { code: 'no_say', label: "I'd rather not say" } ] },
    ],

    // Scored areas, in tie-break order (a tie for "Start here" goes to the earlier one). `night` = which night covers it.
    areas: [
      { code: 'plan', name: 'Your first 72 hours', night: 2, draft: true },
      { code: 'water', name: 'Water', night: 3 },
      { code: 'power', name: 'Power', night: 3 },
      { code: 'food', name: 'Food', night: 4 },
      { code: 'money', name: 'Money', night: 4 },
      { code: 'people', name: 'People you can count on', night: 2, draft: true },
    ],

    // 15 scored questions. `todo` = the short to-do shown under "Start here" when the answer is 0 or 1 (all ours, draft).
    questions: [
      { code: 'plan1', area: 'plan', src: 'her Q16', text: 'Does your household have a clear plan for emergencies such as severe weather, fire, evacuation, extended outages, or other unexpected disruptions?', todo: 'A clear plan for an emergency' },
      { code: 'plan2', area: 'plan', src: 'her Q26', text: 'Have you discussed how your family would communicate, where you would meet, and what you would do if family members became separated during an emergency?', todo: 'How your family reaches each other, and where you meet' },
      { code: 'plan3', area: 'plan', src: 'her Q17', text: 'Do members of your household know where important documents, emergency contacts, essential supplies, and evacuation items are located?', todo: 'Everyone knows where the papers, contacts and supplies are' },
      { code: 'plan4', area: 'plan', src: 'ours', draft: true, text: 'If you had to leave your home in ten minutes, does everyone have a bag ready to grab?', todo: 'A bag ready to grab for everyone' },
      { code: 'plan5', area: 'plan', src: 'her Q27 trim', text: 'Does your plan cover the needs of children, older relatives, pets, or anyone else who depends on you?', todo: 'A plan for everyone who depends on you' },
      { code: 'water1', area: 'water', src: 'her Q22', text: 'Does your household have an emergency supply of safe drinking water or a reliable alternative source of water?', todo: 'An emergency supply of drinking water' },
      { code: 'water2', area: 'water', src: 'her Q23', text: 'Do you have a method for filtering, purifying, collecting, or otherwise obtaining safe water if your normal supply is interrupted?', todo: 'A way to filter or collect water' },
      { code: 'power1', area: 'power', src: 'her Q24 trim', text: 'Could your household get through a power outage of several days, with light, a way to charge phones, cook, and stay warm or cool?', todo: 'Light, charging, cooking and heat or cooling when the power is out' },
      { code: 'food1', area: 'food', src: 'her Q10', text: 'Does your household keep enough food on hand to manage a temporary disruption in normal grocery access?', todo: 'Enough food on hand if the stores are empty' },
      { code: 'food2', area: 'food', src: 'her Q11 trim', text: 'Do you know how to store food for the long term, or grow or preserve your own?', todo: 'Knowing how to store food for the long term' },
      { code: 'food3', area: 'food', src: 'her Q12', text: "Do you have a realistic plan for increasing your household's long-term food security or self-sufficiency?", todo: 'A plan for building up your food over time' },
      { code: 'money1', area: 'money', src: 'her Q13', text: 'Do you have accessible emergency savings or financial reserves for unexpected expenses?', todo: 'Emergency savings you can reach' },
      { code: 'money2', area: 'money', src: 'her Q14', text: 'Could your household continue paying essential expenses if your primary income were temporarily interrupted?', todo: 'A way to pay the essentials if your income stops' },
      { code: 'people1', area: 'people', src: 'her Q28', text: 'Do you have trusted people nearby—family, neighbors, friends, church members, or others—whom you could rely on during a significant disruption?', todo: 'People nearby you can count on' },
      { code: 'people2', area: 'people', src: 'her Q29', text: 'Are you connected to a community, church, neighborhood, organization, or network that could work together to provide support during difficult circumstances?', todo: 'A church or group that would pull together' },
    ],

    // Fixed band names (PM). Cut-offs on the share of the maximum: < 0.40, < 0.75, else.
    bands: [
      { code: 'just_starting', name: 'Just starting', below: 0.40, message: 'Most people are right here. Nobody gave them the plan. Night 1 starts there.', draft: true },
      { code: 'partway', name: 'Partway there', below: 0.75, message: "You've started. Now you need the order: what to do next, and what's missing.", draft: true },
      { code: 'well_on_way', name: 'Well on your way', below: Infinity, message: "You've done more than most. These four nights show you what's still missing.", draft: true },
    ],
    goodFrom: 2.5, // an area whose average answer is at least this is "In good shape"

    // Email gate: only when we don't already know who this is (no sign-up on this device, no #r= link).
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
