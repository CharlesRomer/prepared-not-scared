// Confirmation email, sent once per contact on sign-up (register function, when SEND_CONFIRMATION_EMAIL=1).
// Copy: Copy & Scripts confirmation email v1.0 §1 (ook_agents pns/work/copy/funnel/03_confirmation_email_sms.md),
// word for word. NOT approved yet: Charles approves before SEND_CONFIRMATION_EMAIL is turned on.
// Plain-text look: no banner, no buttons, plain links.
const EVENT = require('./event');

const SUBJECT = "You're in. Your 4 nights start Jan 19";
const PREHEADER = 'Prepared, Not Scared 2027 is my free online event. Here is your link, and two things to do now.';
const FROM = 'Dr. Stella Immanuel <stella@preparednotscared.org>';

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Each inner array = one paragraph; each string = one line. {slots} are filled below.
function paragraphs(greeting) {
  return [
    [greeting],
    ["You're in. Your seat is saved for Prepared, Not Scared 2027, my free online event."],
    ['Four nights, live. You watch from home, on your phone or your computer.'],
    ['Tuesday, January 19: Why we prepare', "Wednesday, January 20: Your family's 72-hour plan", 'Thursday, January 21: Water and power', 'Friday, January 22: Every step, up to three months'],
    ['Every night at 6 PM Central.'],
    ['This is your link to watch. Keep this email:', '{live_link}'],
    ['Now do two things.'],
    ['1. Put all four nights on your calendar.', 'Google Calendar: {google_calendar_link}', 'Apple or Outlook: {ics_link}'],
    // Step 2 = the Readiness Score (Copy's note in 03 §1, for when the score is live). The names step moves under it.
    ['2. Take your Readiness Score. It shows where your house stands today.', '{readiness_score_link}'],
    // DRAFT wording (ours): Copy's note says "move the names step under it as 'one thing to do tonight'".
    ['One thing to do tonight: write down every person who would come to your house if something crazy happens. Just the names. Bring that list to night one.'],
    ['Every night has a workbook. I give you the password to open it at the end of that night. So come, and stay with me to the end.'],
    ["I'll see you Tuesday the 19th."],
    ['God bless,', 'Dr. Stella'],
    ["P.S. Don't prepare by yourself. Forward this email to one person, so they can save a seat too: https://preparednotscared.org"],
  ];
}
const FOOTER = 'You are getting this email because you signed up for Prepared, Not Scared 2027 at preparednotscared.org. Presented by PRGN Live Events LLC, 1500 N Grant St, Denver, CO 80203.';

// Her own link to the Readiness Score: who she is rides in the #fragment (base64url JSON, the same #r= handoff the
// pages use), so /score doesn't ask for her email again. The fragment never reaches a server.
function scoreLink(first, email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return EVENT.siteUrl + '/score';
  return EVENT.siteUrl + '/score#r=' + Buffer.from(JSON.stringify({ first_name: first, email: e })).toString('base64url');
}

function render({ first_name, email } = {}) {
  const first = String(first_name || '').trim();
  const greeting = first ? `Hi ${first},` : 'Hi Family,';
  const slots = { live_link: EVENT.liveUrl, google_calendar_link: EVENT.googleCalendarLink, ics_link: EVENT.icsLink, readiness_score_link: scoreLink(first, email) };
  const unsubscribe = `mailto:${EVENT.supportEmail}?subject=Unsubscribe`;
  const paras = paragraphs(greeting);

  const lineHtml = line => {
    // A slot (or a URL) becomes a plain link; everything else is escaped text.
    const html = escHtml(line).replace(/\{(\w+)\}/g, (m, k) => (slots[k] ? `<a href="${escHtml(slots[k])}">${escHtml(slots[k])}</a>` : m));
    return html.replace(/(^|\s)(https:\/\/preparednotscared\.org)(?=$|\s)/g, '$1<a href="$2">$2</a>');
  };
  const html = [
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>',
    '<body style="margin:0;padding:0;background:#ffffff;">',
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escHtml(PREHEADER)}</div>`,
    '<div style="max-width:600px;margin:0 auto;padding:20px 16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:#1a1a1a;">',
    paras.map(p => `<p style="margin:0 0 16px;">${p.map(lineHtml).join('<br>')}</p>`).join('\n'),
    `<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#777777;">${escHtml(FOOTER)} <a href="${escHtml(unsubscribe)}" style="color:#777777;">Unsubscribe</a>.</p>`,
    '</div></body></html>',
  ].join('\n');

  const text = paras.map(p => p.map(l => l.replace(/\{(\w+)\}/g, (m, k) => slots[k] || m)).join('\n')).join('\n\n')
    + `\n\n--\n${FOOTER} Unsubscribe: ${unsubscribe}\n`;

  return { from: FROM, subject: SUBJECT, preheader: PREHEADER, html, text };
}

module.exports = { render, scoreLink, SUBJECT, PREHEADER, FROM };
