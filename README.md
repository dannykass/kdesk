# K Desk

[한국어](README.ko.md)

**An open-source help desk for in-game customer support.** An in-game support screen, ticket management for agents, AI draft replies and FCM / APNs reply notifications — running on Cloudflare's free plan, no servers to manage.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/dannykass/kdesk)

- **One-click install** — press the button, follow the screens, and you have your own K Desk URL in about 5 minutes. No commands, servers or database setup.
- **In-game support screen** — the Unity SDK opens a full-screen portrait chat. Categories, questions and texts are edited in the agent app and apply without an app update.
- **Standard SDK integration** — App ID + user ID, with optional identity verification signed by your server (the same model as Helpshift and similar SDKs).
- **Agent app** — ticket views with custom conditions, auto-assignment by language, reply macros, tags, user fields, incident detection and broadcast, reports, send-first messages.
- **Reply notifications** — K Desk sends FCM and APNs pushes itself. Upload the key files; no game-server work (webhook and CleverTap also available).
- **AI (optional)** — with a Claude or OpenAI key: draft replies, auto-reply rules, inquiry summaries.
- **Languages** — agent app in English (default) or Korean. User screens, macros and notifications in English, Japanese, Traditional Chinese and Korean.

---

## Install (5 minutes)

You need a **Cloudflare account** (free, [sign up](https://dash.cloudflare.com/sign-up)) and a **GitHub account**. It runs on the free plan without a credit card.

1. Press **Deploy to Cloudflare** above.
2. Sign in to Cloudflare and connect GitHub (first time only).
3. In the settings screen, set **SETUP_CODE** to anything you like (e.g. `my-desk-2026`). You'll type it once in the next step.
   Leave the other fields (name, database, storage, queue) as they are — they're created automatically.
4. Press **Deploy** and wait 1–2 minutes for an address like `https://kdesk.<your-account>.workers.dev`.
5. Open it to start the **setup wizard**: language, setup code, service (game) name, admin email and password. Done.

After setup you get a **recovery code**. It's the only way back in if you forget the admin password — write it down.

> To use your own domain (e.g. `support.mygame.com`), add it in the Cloudflare dashboard > Workers > kdesk > Settings > Domains.

### After installing

| To do | Where |
|---|---|
| Preview the user's support screen | **Developers** tab > Test tools > Open chat |
| Invite teammates | **Settings > Agents** > Invite → send the generated message (link) |
| Connect your game | **Developers** tab > copy the App ID and the Integration guide → give them to your developers ([details](docs/INTEGRATION.md)) |
| AI draft replies | **Developers** tab > Secrets > Claude API key → turn on AI drafts in **Settings > Chat SDK** |
| Edit categories, questions, texts | **Settings > Chat SDK** |
| Reply notifications (push) | **Developers** tab > Secrets > load the Firebase service account JSON (and APNs .p8) → Reply notifications = FCM · APNs directly → check with Test notification |
| Switch the agent app to Korean | **Settings > My profile** > Screen language (or Settings > Service info > Install language for everyone) |

Secrets such as API keys are all entered **in the app**. You rarely need the Cloudflare dashboard.

---

## Connect your game

```
[Game app · Unity SDK] ── Support button → portrait WebView /chat  (App ID + user ID → 24h session)
          │
          ▼
[K Desk (Cloudflare Workers)]
  ├ /chat · /cs/*     user support screen · support API
  ├ /                 agent app (tickets · reports · settings · developers)
  ├ D1 · KV · Queues  tickets & settings · attachments · AI / notification jobs
  └ Cron (15 min)     auto-solve unanswered inquiries · close old ones
          │
          ├→ Claude / OpenAI API (optional: AI drafts · auto-replies)
          └→ FCM · APNs directly / webhook / CleverTap (optional: reply notifications)
```

```csharp
var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://kdesk.example.workers.dev");   // App ID: Developers tab > Apps

// after your own login (skip it and the user is anonymous, identified by this install)
kdesk.Login(new Dictionary<string, string> {
    { "userId", "12345" }, { "userName", "Alice" },
    { "userAuthToken", tokenFromYourServer },   // only when Identity verification is on
});
kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 } });

kdesk.ShowConversation();                                                    // support button
FirebaseMessaging.TokenReceived += (s, e) => kdesk.RegisterPushToken(e.Token);   // reply notifications
```

**Identity verification (recommended for production).** Turn it on per app in the Developers tab. Your server signs the user ID with the app secret and the game passes the result as `userAuthToken`:

```js
const userAuthToken = crypto.createHmac('sha256', APP_SECRET).update(userId).digest('hex');
```

- Unity SDK: [`sdk/unity/com.kdesk.sdk`](sdk/unity/com.kdesk.sdk/Documentation~/README.md) — Package Manager > Add package from git URL
  `https://github.com/dannykass/kdesk.git?path=sdk/unity/com.kdesk.sdk`
- HMAC examples in more languages, reply notifications (FCM / APNs keys, token API), webhooks, non-Unity apps: [docs/INTEGRATION.md](docs/INTEGRATION.md)

---

## Cost

A few hundred inquiries a day fit in the **Cloudflare free plan** (100,000 Worker requests per day; D1, KV, Queues and Cron within free limits). If you outgrow it, Workers Paid is $5/month. With AI on, Claude / OpenAI API usage is billed separately.

Attachments are stored in KV by default (so no credit card is needed). With many attachments, uncomment `r2_buckets` in `wrangler.jsonc` to switch to R2 — no code changes.

---

## Updating

The Deploy button creates a K Desk repository in your GitHub; commits to it redeploy automatically. To get a new version, in your repository:

```bash
git remote add upstream https://github.com/dannykass/kdesk.git   # once
git pull upstream main
git push
```

Database migrations are applied automatically on deploy.

---

## Install from the command line (developers)

```bash
git clone https://github.com/dannykass/kdesk.git && cd kdesk
npm install
npx wrangler login
npx wrangler secret put SETUP_CODE     # setup code (recommended)
npm run deploy                         # creates D1 · KV · queue, deploys, runs DB migrations
```

### Local development

```bash
printf 'ENVIRONMENT=local\nDEV_AUTH_EMAIL=admin@example.com\n' > .dev.vars   # local auto sign-in with this email
npm run dev                  # http://localhost:8787
npm test                     # in another terminal: full flow check (session → inquiry → assign → reply → notify → solve → sign-in …)
node tools/push-sign-test.mjs   # FCM / APNs signing and request shape check (offline)
```

- Agent app: `http://localhost:8787/`
- User support screen: `http://localhost:8787/chat?dev=1&usn=1000123&lang=en` (`lang` = en / ja / zh-hant / ko)

### Folders

| Folder | Contents |
|---|---|
| `src/` | Server (Hono). `index.ts` routes, `auth.ts` sign-in, `i18n.ts` server texts (en / ko), `cs/` support API · AI · notifications |
| `public/` | Screens. `index.html` + `app.js` agent app, `chat.html` user support screen, `admin.html` chat SDK settings, `login.html` sign-in · setup |
| `migrations/` | D1 schema |
| `knowledge/` | AI knowledge base examples (`default.md`, `default.ko.md`; overridden in the agent app) |
| `sdk/unity/com.kdesk.sdk/` | Unity SDK (with Android · iOS native WebView) |
| `tools/e2e.mjs` | Full flow check |

Agent app texts are written as `L('English', '한국어')` in `public/*.js|html`, so both languages live next to each other.

### Settings (`wrangler.jsonc` > vars)

| Name | Default | Description |
|---|---|---|
| `AI_MODEL` | `claude-sonnet-5-5` | Model for AI drafts. Starts with `gpt-` → OpenAI |
| `AI_CLASSIFY_MODEL` | `claude-haiku-5-5` | Model for auto-reply checks |
| `TEST_TOOLS` | `true` | Admin test tools (test inquiries, chat preview) |
| `ANDROID_CHANNEL_ID` | (none) | Android notification channel for FCM (optional) |

Secrets (`ANTHROPIC_API_KEY`, `FCM_SERVICE_ACCOUNT`, …) entered in the Developers tab are stored in D1. Values set with `wrangler secret put` take priority.

---

## Security

- Agent sign-in: email + password (PBKDF2), HttpOnly session cookie, 15-minute lock after 10 failures, CSRF protection
- Only someone with the setup code (`SETUP_CODE`) can create the first admin
- Users reach only their own inquiries, with a 24h session from App ID + user ID. With identity verification on, the user ID must be signed by your server (HMAC-SHA256 with the app secret)
- Secrets entered in the app (API keys, Firebase service account, APNs key) are stored only in D1 in your own Cloudflare account

Please report security issues privately to the maintainers rather than in a public issue.

## License

[MIT](LICENSE)
