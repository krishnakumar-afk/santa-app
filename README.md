# Secret Santa

Everyone gives one. Everyone gets one. Only the giver knows.

- **Website** (`web/`): plain JavaScript, no build step, deployed on **Vercel**. Two pages: the HR dashboard (`/hr`) and each employee's page (`/s/<link code>`).
- **Data**: **one private Google Sheet** with 7 tabs: Employees, Settings, Status, Wishes, Gifts, Messages, Draw.
- **Guard** (`apps-script/Code.gs`): a small JavaScript file attached to the sheet. It is the only thing that reads or writes the sheet. It checks every person's Google sign-in and hands them only their own data. The pairs (Draw) and the chat (Messages) are stored encrypted. No service account and no keys on Vercel.
- **E-mails**: the invitations go from **HR's own Gmail**, sent from HR's browser after HR allows it once. When someone joins or leaves after the e-mails are out, the script e-mails the one affected Santa itself, so HR never learns whose person changed.

```
web/            the Vercel site (index, hr, s pages; js/; css/; config.js)
apps-script/    Code.gs + appsscript.json, pasted into the sheet's script editor
dev/            local test server: runs the real Code.gs against a fake sheet (never deployed)
tests/          node --test: the draw, encryption, access rules, list checks
```

## Try it locally (no Google account needed)

```
npm run dev      # http://127.0.0.1:5173/hr   and the test inbox at /dev
npm test
```

Locally, Google sign-in is replaced by an account picker, and Gmail by a test inbox at `/dev`. The guard script is the real one. Send yourself to `bounce@demo.test` to see a bounce.

## Put it live (Krishna, once)

### 1. The sheet and its script
1. In `krishna.kuma@ramagyagroup.com`'s Google Drive, create a new Google Sheet, e.g. *Secret Santa 2026 · Data*. Share it with no one.
2. Open **Extensions > Apps Script**. Replace `Code.gs` with `apps-script/Code.gs`.
3. **Project Settings** (gear icon) > tick *Show "appsscript.json" manifest file*. Replace its content with `apps-script/appsscript.json`.
4. Back in the editor, choose the function `setup` and press **Run**. Allow the permissions it asks for. This creates the 7 tabs, the Settings rows and the secret encryption key (kept in Script Properties, never in the sheet).

### 2. Google sign-in (Google Cloud Console, same account)
1. Go to <https://console.cloud.google.com>, create a project, e.g. *Secret Santa*.
2. **APIs & Services > Library**: enable the **Gmail API**. HR's browser uses it to send.
3. **OAuth consent screen**: choose **Internal** if every employee and HR use accounts in the same Google Workspace. That needs no Google review, even for "send e-mail". Choose External only if some staff use other accounts (the Gmail send permission then needs Google's verification).
4. **Credentials > Create credentials > OAuth client ID > Web application**.
   *Authorised JavaScript origins*: your Vercel address, e.g. `https://secret-santa.vercel.app`, plus any custom domain. No redirect URIs are needed.
5. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). It is not a secret.

### 3. Connect the script to sign-in
1. In Apps Script: **Project Settings > Script properties**: set `CLIENT_ID` to that Client ID. `SECRET_KEY` and `DEVELOPER` were filled by `setup()`. **Never share or change `SECRET_KEY`**: without it, the pairs and messages cannot be read.
2. In the sheet's **Settings** tab, put HR's Google e-mail(s) in **HR accounts**, comma-separated.
3. **Deploy > New deployment > Web app**: *Execute as*: **Me**; *Who has access*: **Anyone**. Press Deploy and copy the **Web app URL** (ends in `/exec`).
   ("Anyone" only means the address can be called. The script itself refuses every request without a valid Google sign-in.)

### 4. The website on Vercel
1. Put the two values in `web/config.js`: `apiUrl` (the `/exec` URL) and `googleClientId`.
2. Deploy this folder to Vercel: import the Git repository, or run `vercel deploy --prod`. Framework preset: **Other**, no build command. `vercel.json` already sets the output folder (`web`), the `/hr` and `/s/<code>` addresses and the security headers.
3. Open `https://<your-site>/hr`, sign in as HR, and in **Settings** check that **App address** is the Vercel address (it is used in the e-mail links).

### 5. HR's part (dashboard only)
Employees > Add people (paste or the CSV template) > The draw > E-mails > Send. Then watch the dashboard and send reminders.

## Changing the script later
Edit `Code.gs`, then **Deploy > Manage deployments > (pencil) > Version: New version > Deploy**. The `/exec` address stays the same. A brand-new deployment would get a new address, and then `config.js` must change too.

## Next year
Make a copy of the sheet (**File > Make a copy**). In the copy, clear every tab except Employees and Settings (leave the header rows) and update the dates in Settings. The copy has its own script: run `setup()` once (it keeps the tabs), check `CLIENT_ID` in Script properties, deploy it as a web app as in step 3, and point `config.js` at the new `/exec` address. HR runs a new draw.

## What each person can see
| Who | Sees | Never sees |
|---|---|---|
| HR | The list, checks, status per person, counts (opened, revealed, gifts ready, wish lists), reported messages without the sender | Who buys for whom, the name behind any link, the sheet |
| Employee | Their own person and that person's wish list, their own chat threads, their own Santa on gift day | Anyone else's pair; a link sent to someone else shows "This link is not for you" |
| Developer | Everything technical (sheet, script, key, Google's log of script runs) | No screen lists the pairs. Reading one would take deliberate decrypting. The developer is organiser only and cannot be on the list. |

## Limits worth knowing
- **Bounces**: an address Gmail rejects straight away is marked *Bounced* automatically. A bounce that arrives later in HR's inbox has to be marked by HR (Employees > *Mark bounced*), then *Fix e-mail* resends.
- **Sending volume**: a Google Workspace account can send about 2,000 e-mails a day. The script's change notices use the developer account's daily mail quota (1,500 on Workspace).
- **Sign-in** lasts about an hour, after which the page asks again.
- **Privacy of the developer**: the developer holds the key and could technically decrypt pairs. That is why no screen shows them, and why Google logs every script run.
