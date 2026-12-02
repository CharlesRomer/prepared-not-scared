# Setup: new Netlify account + preparednotscared.org DNS (GoDaddy)

For Charles. About 20 minutes of clicking, then up to an hour of waiting for HTTPS.
Checked Dec 2, 2026: preparednotscared.org is registered at **GoDaddy** and uses GoDaddy's nameservers
(`ns41/ns42.domaincontrol.com`). It currently points at GoDaddy's parking page (A records `15.197.148.33` and `3.33.130.190`).
We keep DNS at GoDaddy (like OOK) and only change two records.

**Do this after merging the placeholder PR**, because Netlify deploys the `master` branch.

## A. Create the new Netlify account (brand-new, nothing shared with OOK)
1. Open a **private/incognito window** (so you're not logged in to the OOK Netlify account) and go to https://app.netlify.com/signup
2. Click **Sign up with email**, *not* "Sign up with GitHub". If your GitHub login is already linked to the OOK Netlify account, the GitHub button would just log you into OOK.
   Use the email you're using for the other new PNS accounts. Set a password and click the link in the verification email.
3. Answer the onboarding questions however you like. When it asks for a team name, enter **Prepared Not Scared**. If it offers to deploy a first project, skip it.
4. **Plan (needs your OK, it costs money).** New Netlify accounts use credits. The Free plan has a hard limit of 300 credits/month, each production deploy costs 15 credits (so about 20 merged PRs/month), and bandwidth costs 20 credits/GB.
   When credits run out, **every site is paused** ("Site not available"). That would break the A2P review and the ads. OOK shipped about 37 PRs in 8 days.
   Recommendation: **Pro, $20/month** (3,000 credits) with **auto recharge on** (1,500 credits for $10), set in Team settings → Billing. Personal ($9/month, 1,000 credits) is the cheaper fallback, also with auto recharge on.
   Deploy previews for PRs are free.

## B. Connect the repo
5. On the team page click **Add new project** → **Import an existing project** → **GitHub**.
6. A GitHub window opens. If it asks to **Authorize Netlify**, approve it. Then on **Install / Configure Netlify** (your account CharlesRomer):
   choose **Only select repositories**, add **prepared-not-scared** (keep `order-of-kings-site` in the list if it's already there), and click **Save** / **Install**.
7. Back in Netlify, click **prepared-not-scared**.
8. On the settings screen:
   - Project name: **preparednotscared** (the site becomes `preparednotscared.netlify.app`; if the name is taken, pick another and tell me the name).
   - Branch to deploy: **master**.
   - Leave **Base directory, Build command, Publish directory and Functions directory empty**. The repo's `netlify.toml` sets them (publish `site`). This keeps our internal `docs/` off the web.
   - Click **Deploy preparednotscared**.
9. **Turn on form detection** (new sites have it off): left sidebar **Forms** → **Enable form detection**.
   Then **Deploys** → **Trigger deploy** → **Deploy project**. Detection only works from the next deploy onwards.
10. **Remove the "Powered by Netlify" badge:** Project configuration → General → **Powered by Netlify badge** → turn it off.
11. (Optional) Get an email for each sign-up: Project configuration → Notifications → **Emails** → Add notification → **Form submission notification** → form `registration` → your email.
12. Send me the `…netlify.app` link. I'll check every page and send one test registration.

## C. Add the domain in Netlify
13. Left sidebar **Domain management** → **Add a domain** → type `preparednotscared.org` → **Verify** → **Add domain**.
14. If Netlify offers **"Set up Netlify DNS"** or asks you to change nameservers, **don't**. We keep DNS at GoDaddy.
    The domain will show **"Pending DNS verification"**. Netlify adds `www.preparednotscared.org` too and redirects www to the main domain.

## D. Point the domain at Netlify (GoDaddy)
15. Go to https://dcc.godaddy.com/control/portfolio (or godaddy.com → sign in → **My Products**). Next to **preparednotscared.org**, click **DNS** (or the domain → **DNS** tab).
16. In **DNS Records**, find the two **A** records with Name **@** (values `15.197.148.33` and `3.33.130.190`, GoDaddy's parking page).
    - Edit the first one (pencil icon): Value **`75.2.60.5`**, TTL **1 Hour** → **Save**.
    - **Delete** the second one (trash icon). Both must go, or half of visitors (and the carrier reviewer) would see GoDaddy's parking page.
17. Find the **CNAME** record with Name **www** (value `@` or `preparednotscared.org`). Edit it: Value **`preparednotscared.netlify.app`** (the exact name from step 8), TTL 1 Hour → **Save**.
18. Leave everything else alone: NS, SOA, `_domainconnect`, and `_dmarc`.
    If the domain's **Forwarding** section shows a forward, delete it.

## E. HTTPS
19. Back in Netlify → **Domain management**. Within 5–60 minutes the "Pending DNS verification" warnings go away.
    Under **HTTPS**, click **Verify DNS configuration**, then **Provision certificate** if the button appears. The free Let's Encrypt certificate usually arrives within an hour.
20. If Chrome says "Not Secure" after that, it's a cached result from before the certificate existed. Try an incognito window.
21. Tell me when https://preparednotscared.org loads. I'll check `/`, `/sms`, `/privacy` and `/terms`, the http→https redirect and the certificate, and send a test registration (it lands in Netlify → Forms with the consent fields and IP).

## Before the A2P submission (not Netlify)
- Fill in the `[BRACKETED]` placeholders highlighted in yellow on the pages (legal entity name, address, support email/phone, state of formation, payment processor, refund terms, effective date).
  Send them to me and I'll open a PR. They must match the IRS EIN letter exactly.
- `[SUPPORT EMAIL]` should be an address on the domain (e.g. support@preparednotscared.org), so that mailbox needs to exist first.
