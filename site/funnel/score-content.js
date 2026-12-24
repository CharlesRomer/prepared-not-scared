// Readiness Score v2 (score_version 'rs_v2_stella30'). Spec: ook_agents pns/work/funnel/readiness/SPEC_v2.md.
// Dr. Stella's own assessment (prepare.drstellamd.com/Assessment, copied with her permission), word for word:
// pns/work/funnel/readiness/stella_form_source.md. EVERY string lives here; score-core.js holds only the math.
//
// Changes from her form (all flagged for Charles):
// - Area 2: the spec's title "First Aid & Household Supplies" and its Q4-Q6 instead of hers (PM executive call,
//   SPEC_v2 part 2: this page carries the Meta pixel). Her exact wording back = a text swap in q4-q6 + the area name.
// - Q7: her "h-e-a-l-t-h-y strategies" -> "good strategies" (Funnel call, same reason: no word from the restricted list on
//   the page; her word back = a one-word swap).
// - Her strings keep her punctuation (her em dashes too).
// - One question per screen; the areas are ASKED in `displayOrder` (PM, Dec 21). Data order stays hers.
// - "About your household" (8 questions, NOT scored) is ours: SPEC_v2 part 3, word for word.
// - Strings marked `draft: true` are ours and not reviewed by Copy yet (?marks=1 shows them in yellow).
//
// STABLE CODES (GHL fields, tags and the register function's allow-lists use these; never rename one):
//   answers      0 Not prepared at all · 1 Just getting started · 2 Somewhat prepared · 3 Mostly prepared · 4 Well prepared
//                pns_rs_answers = the 30 answers q1..q30 in her order, comma-separated: "4,3,1,..."
//   areas (1-10, her order): faith · supplies · mind · food · money · safety · income · utilities · family · community
//                pns_rs_area_N = area N's % (N = position above); pns_rs_lowest_area = an area code
//   bands        getting_started (0-39) · building (40-59) · growing (60-79) · well_prepared (80-100)
//   household    home: house|apt|rural|other · people: 1|2|3_4|5_plus · depends (multi): children|parents|pets|special|none
//                worry (up to 2): power|economy|food|storms|war|cyber|evacuate
//                held_back: start|cost|time|family|overwhelm|next_steps · budget: none|under_100|100_500|500_2000|2000_plus|no_say (Charles, Dec 21: small amounts)
//                ready: now|weeks|looking · trained (optional): yes|no
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNS_SCORE_DATA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    version: 'rs_v2_stella30',

    intro: {
      title: "Dr. Stella's Readiness Score",
      lines: [
        'How prepared are you?',
        'Take this 3-5 minute assessment to discover your current preparedness level and areas you may need to strengthen.',
      ],
      time: { text: '38 quick questions: a few about your home, 30 about how ready you are.', draft: true },
      start: 'Start my assessment',
    },

    // Her 5 answers, the same for all 30 questions.
    scale: [
      { v: 0, label: 'Not prepared at all' },
      { v: 1, label: 'Just getting started' },
      { v: 2, label: 'Somewhat prepared' },
      { v: 3, label: 'Mostly prepared' },
      { v: 4, label: 'Well prepared' },
    ],
    gapMax: 1, // an answer of 0 or 1 is a "priority item" (hers)
    gapStatus: { 0: 'Not prepared', 1: 'Getting started' },

    // Her 10 areas in her order (DATA order: pns_rs_area_1..10, pns_rs_answers and every code follow it; never reorder).
    // `night` = the night that covers it (SPEC_v2 part 4). `short` = the small label above each question.
    areas: [
      { code: 'faith', name: 'Faith & Spiritual Preparedness', short: 'Faith & Spiritual', night: 1 },
      { code: 'supplies', name: 'First Aid & Household Supplies', short: 'First Aid & Household Supplies', night: 4 },
      { code: 'mind', name: 'Mental & Emotional Preparedness', short: 'Mental & Emotional', night: 1 },
      { code: 'food', name: 'Land, Food & Agriculture Preparedness', short: 'Land, Food & Agriculture', night: 4 },
      { code: 'money', name: 'Financial Preparedness', short: 'Financial', night: 4 },
      { code: 'safety', name: 'Safety & Security Preparedness', short: 'Safety & Security', night: 2 },
      { code: 'income', name: 'Income, Business & Future Readiness', short: 'Income & Business', night: 4 },
      { code: 'utilities', name: 'Energy, Water & Utilities Preparedness', short: 'Energy, Water & Utilities', night: 3 },
      { code: 'family', name: 'Family & Household Preparedness', short: 'Family & Household', night: 2 },
      { code: 'community', name: 'Community Preparedness', short: 'Community', night: 2 },
    ],
    // The order the areas are ASKED in (PM executive call, Dec 21: practical areas first, Faith near the end, Charles).
    // Display only: questions inside an area keep her order, and the data above keeps hers.
    displayOrder: ['supplies', 'utilities', 'food', 'safety', 'family', 'money', 'income', 'mind', 'faith', 'community'],

    // Her 30 questions, word for word, in her order (q4-q6: the spec's replacement).
    questions: [
      { code: 'q1', area: 'faith', text: 'Do you have consistent spiritual practices, such as prayer, Scripture study, worship, or fellowship, that help keep you grounded during uncertainty?' },
      { code: 'q2', area: 'faith', text: 'Do you have a trusted faith community, church, ministry, or spiritual support system you can turn to during difficult times?' },
      { code: 'q3', area: 'faith', text: 'Do you feel spiritually prepared to remain anchored in faith and help strengthen your family during a crisis or prolonged period of uncertainty?' },
      { code: 'q4', area: 'supplies', text: 'Does your household have first-aid supplies and the everyday necessities you rely on readily available?' },
      { code: 'q5', area: 'supplies', text: 'Do you have a plan for what you would do if the stores, pharmacy or services you normally rely on were closed for a while?' },
      { code: 'q6', area: 'supplies', text: 'Do you know basic first aid well enough to handle minor injuries until help arrives?' },
      { code: 'q7', area: 'mind', text: 'Do you have good strategies for managing stress, fear, uncertainty, and unexpected change?' },
      { code: 'q8', area: 'mind', text: 'Do you feel able to remain calm, think clearly, and make practical decisions when circumstances become stressful?' },
      { code: 'q9', area: 'mind', text: 'Do you have trusted people, practices, or resources you can turn to for emotional support during difficult periods?' },
      { code: 'q10', area: 'food', text: 'Does your household keep enough food on hand to manage a temporary disruption in normal grocery access?' },
      { code: 'q11', area: 'food', text: 'Do you have knowledge or experience with at least one food-resilience skill, such as gardening, growing food, food preservation, farming, raising animals, or long-term food storage?' },
      { code: 'q12', area: 'food', text: "Do you have a realistic plan for increasing your household's long-term food security or self-sufficiency?" },
      { code: 'q13', area: 'money', text: 'Do you have accessible emergency savings or financial reserves for unexpected expenses?' },
      { code: 'q14', area: 'money', text: 'Could your household continue paying essential expenses if your primary income were temporarily interrupted?' },
      { code: 'q15', area: 'money', text: 'Do you have a financial plan that addresses spending, debt, savings, emergency reserves, and long-term financial stability?' },
      { code: 'q16', area: 'safety', text: 'Does your household have a clear plan for emergencies such as severe weather, fire, evacuation, extended outages, or other unexpected disruptions?' },
      { code: 'q17', area: 'safety', text: 'Do members of your household know where important documents, emergency contacts, essential supplies, and evacuation items are located?' },
      { code: 'q18', area: 'safety', text: 'Have you taken practical measures to improve the safety and security of your home, property, and household?' },
      { code: 'q19', area: 'income', text: 'Does your household have an alternative source of income\u2014or a realistic plan for generating one\u2014if your primary income is disrupted?' },
      { code: 'q20', area: 'income', text: 'Do you have useful skills, a business, profession, trade, or other abilities that could help you generate income if circumstances change?' },
      { code: 'q21', area: 'income', text: 'Are you actively developing opportunities, skills, investments, or income streams that could strengthen your future financial independence?' },
      { code: 'q22', area: 'utilities', text: 'Does your household have an emergency supply of safe drinking water or a reliable alternative source of water?' },
      { code: 'q23', area: 'utilities', text: 'Do you have a method for filtering, purifying, collecting, or otherwise obtaining safe water if your normal supply is interrupted?' },
      { code: 'q24', area: 'utilities', text: 'Could your household maintain essential functions during an extended power or utility outage using backup lighting, charging, cooking, heating/cooling, power, or other alternatives?' },
      { code: 'q25', area: 'family', text: 'Does your family have a preparedness or emergency plan that household members understand?' },
      { code: 'q26', area: 'family', text: 'Have you discussed how your family would communicate, where you would meet, and what you would do if family members became separated during an emergency?' },
      { code: 'q27', area: 'family', text: 'Does your preparedness plan account for the specific needs of children, older adults, pets, people with disabilities, or anyone else who depends on you?' },
      { code: 'q28', area: 'community', text: 'Do you have trusted people nearby\u2014family, neighbors, friends, church members, or others\u2014whom you could rely on during a significant disruption?' },
      { code: 'q29', area: 'community', text: 'Are you connected to a community, church, neighborhood, organization, or network that could work together to provide support during difficult circumstances?' },
      { code: 'q30', area: 'community', text: 'Do you have skills, knowledge, supplies, or other resources that you could use to help others and strengthen your community during a crisis?' },
    ],

    // Her 4 bands and messages, verbatim. Lookup: the first band where pct <= max.
    bands: [
      { code: 'getting_started', name: 'Getting Started', max: 39, message: "You're just getting started on your preparedness journey. Focus on building the basics in each area, one step at a time." },
      { code: 'building', name: 'Building Your Foundation', max: 59, message: "You're building your preparedness foundation. Now identify the areas that need attention and take practical steps to strengthen them." },
      { code: 'growing', name: 'Growing Stronger', max: 79, message: "You're growing stronger in your preparedness journey. Keep building on your progress and shore up the areas that still need attention." },
      { code: 'well_prepared', name: 'Well Prepared', max: 100, message: "You're well prepared. Keep sharpening your skills and helping others in your community do the same." },
    ],

    // 8 questions, NOT scored (h1-h3 first, h4-h8 last) (SPEC_v2 part 3, word for word). `field` = the key posted to the
    // register function. multi: true = pick several (`max` = the most she can pick; `exclusive` clears the others).
    household: {
      title: 'About your household',
      line: { text: "These don't change your score. They help Dr. Stella speak to your home on the four nights.", draft: true },
      // Each question's `at` = how many of the 30 scored questions come before it (Charles, Dec 24: the budget and
      // "how ready" questions near the start, the rest spread through the 30, the optional one last).
      pickAll: 'Pick all that apply',
      pickUpTo: 'Pick up to 2',
      optional: 'Optional',
      questions: [
        { code: 'h1', at: 0, field: 'home', text: 'Where do you live?', options: [
          { code: 'house', label: 'A house' }, { code: 'apt', label: 'An apartment or condo' },
          { code: 'rural', label: 'A farm or rural property' }, { code: 'other', label: 'Other' } ] },
        { code: 'h2', at: 0, field: 'people', text: 'How many people are you getting ready for?', options: [
          { code: '1', label: 'Just me' }, { code: '2', label: '2' }, { code: '3_4', label: '3-4' }, { code: '5_plus', label: '5 or more' } ] },
        { code: 'h3', at: 6, field: 'depends', multi: true, text: 'Does anyone depend on you?', options: [
          { code: 'children', label: 'Children' }, { code: 'parents', label: 'Older parents' }, { code: 'pets', label: 'Pets' },
          { code: 'special', label: 'Someone with special needs' }, { code: 'none', label: 'No one', exclusive: true } ] },
        { code: 'h4', at: 12, field: 'worry', multi: true, max: 2, text: 'What worries you most about 2027?', options: [
          { code: 'power', label: 'The power going out for days' }, { code: 'economy', label: 'The economy or my job' },
          { code: 'food', label: 'Food prices and empty shelves' }, { code: 'storms', label: 'Storms and disasters' },
          { code: 'war', label: 'War' }, { code: 'cyber', label: 'A cyber attack' }, { code: 'evacuate', label: 'Having to leave home fast' } ] },
        { code: 'h5', at: 18, field: 'held_back', text: 'What has held you back so far?', options: [
          { code: 'start', label: "Don't know where to start" }, { code: 'cost', label: 'Cost' }, { code: 'time', label: 'Time' },
          { code: 'family', label: "My family isn't on board" }, { code: 'overwhelm', label: 'It feels overwhelming' },
          { code: 'next_steps', label: "I've started and need next steps" } ] },
        { code: 'h6', at: 0, field: 'budget', text: "What's your current budget to invest in preparedness?", options: [
          { code: 'none', label: 'Nothing set aside yet' }, { code: 'under_100', label: 'Under $100' }, { code: '100_500', label: '$100-$500' },
          { code: '500_2000', label: '$500-$2,000' }, { code: '2000_plus', label: '$2,000+' }, { code: 'no_say', label: 'Prefer not to say' } ] },
        { code: 'h7', at: 3, field: 'ready', text: 'How ready are you to start?', options: [
          { code: 'now', label: "I'm ready to start now" }, { code: 'weeks', label: 'In the next few weeks' }, { code: 'looking', label: "I'm just looking" } ] },
        { code: 'h8', at: 30, field: 'trained', optional: true, text: "Have you joined one of Dr. Stella's trainings before?", options: [
          { code: 'yes', label: 'Yes' }, { code: 'no', label: 'No' } ] },
      ],
      button: 'See my result',
    },

    // Email gate: only when we don't already know who this is (no sign-up on this device, no #r= / #e= link).
    // It saves the result only; it does NOT register her for the event.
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

    // The question screens: one question per screen, "Question {n} of {total}" + the area's short name above it.
    nav: { next: 'Next', back: 'Back', question: 'Question', of: 'of' },

    result: {
      eyebrow: 'Your Readiness Score',
      clipLine: { text: 'A word from Dr. Stella about your score.', draft: true },
      // "Your lowest area is {area}. Night {n} covers it." (SPEC_v2 part 4)
      lowest: ['Your lowest area is ', '. Night ', ' covers it.'],
      byArea: 'Your score by area',
      next: 'What should you do next?',
      // Her intro lines, verbatim. {count} {item|items} {areas} {total}
      introGaps: 'We identified {count} priority {items} in {areas} of {total} areas, listed with your lowest-scoring area first. Address these before moving on to the rest of your plan.',
      introNone: 'Great work \u2014 none of your answers were \u201cNot prepared at all\u201d or \u201cJust getting started.\u201d Keep building on your strengths.',
      clear: 'No priority gaps in this area \u2014 keep building on what you have in place.',
      plan: "In four nights, you'll get a plan for every priority item above.",
      seeYou: 'See you Tuesday, Jan 19 at 6 PM Central',
      calendarLine: 'Add all 4 nights to your calendar.',
      calendarButton: 'Add to Google Calendar',
      calendarAlt: 'Apple or Outlook calendar',
      retake: 'Take it again',
    },

    back: 'Back',
  };
});
