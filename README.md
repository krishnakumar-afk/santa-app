# Secret Santa

Everyone gives one. Everyone gets one. Only the giver knows.

- **Website** (`web/`): plain JavaScript, no build step, deployed on **Vercel**. Two pages: the HR dashboard (`/hr`) and each employee's page (`/s/<link code>`).
- **Data**: **one private Google Sheet** with 7 tabs: Employees, Settings, Status, Wishes, Gifts, Messages, Draw.
- **Guard** (`apps-script/Code.gs`): a small JavaScript file attached to the sheet. It is the only thing that reads or writes the sheet. It checks every person's Google sign-in and hands them only their own data. The pairs (Draw) and the chat (Messages) are stored encrypted. No service account.
- **Roster**: the company list (e.g. `Sheet1`) is copied into Employees by `setup()`. Nobody is in the draw until HR ticks them on the dashboard (Employees and roster).
- **E-mails** (`api/send.js`, a Vercel function): sent over **SMTP** from the e-mail ID and password HR enters on the dashboard (**E-mail setup**). The password is stored encrypted in the script's properties, never in the sheet, and never comes back to any browser. HR also writes the subject, a message and the sign-off there, with a live preview. When someone joins or leaves after the e-mails are out, the one affected Santa is told through the same account without HR seeing who.

```
web/            the Vercel site (index, hr, s pages; js/; css/; config.js)
api/            send.js: the SMTP sending function on Vercel (_relay.js holds its logic)
apps-script/    Code.gs + appsscript.json, pasted into the sheet's script editor
dev/            local test server: runs the real Code.gs against a fake sheet (never deployed)
tests/          node --test: the draw, encryption, access rules, roster, list checks, sending
```

## Try it locally (no Google account needed)

```
npm run dev      # http://127.0.0.1:5173/hr   and the test inbox at /dev
npm test
```

Locally, Google sign-in is replaced by an account picker, and the mail server by a test inbox at `/dev`. The guard script and the sending logic are the real ones. In E-mail setup, the password `wrong` acts like a refused login; `bounce@demo.test` acts like an unknown address.

## Put it live (Krishna, once)

### 1. The sheet and its script
1. Open the employee sheet (**ATS Employee Data**) with the Google account that owns it. Share it with no one else who should not see the data.
2. Open **Extensions > Apps Script**. Replace `Code.gs` with `apps-script/Code.gs`.
3. **Project Settings** (gear icon) > tick *Show "appsscript.json" manifest file*. Replace its content with `apps-script/appsscript.json`.
4. Back in the editor, choose the function `setup` and press **Run**. Allow the permissions it asks for. It:
   - adds the 7 tabs next to `Sheet1` and fills **Settings** with defaults;
   - copies everyone from `Sheet1` (Employee Name, Email, Department; only rows whose Status is Active) into **Employees**, not picked yet. `Sheet1` itself is not changed. Run `importEmployees` later to bring in new joiners;
   - makes the secret encryption key and the **RELAY_KEY** (both in Script Properties, never in the sheet).

### 2. Google sign-in (Google Cloud Console, same account)
1. Go to <https://console.cloud.google.com>, create a project, e.g. *Secret Santa*.
2. **OAuth consent screen**: choose **Internal** (all staff use the company's Google Workspace). Sign-in only asks for the e-mail address.
3. **Credentials > Create credentials > OAuth client ID > Web application**.
   *Authorised JavaScript origins*: your Vercel address, e.g. `https://secret-santa.vercel.app`, plus any custom domain. No redirect URIs are needed.
4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). It is not a secret.

### 3. Connect the script to sign-in
1. In Apps Script: **Project Settings > Script properties**: set `CLIENT_ID` to that Client ID. `SECRET_KEY`, `RELAY_KEY` and `DEVELOPER` were filled by `setup()`. **Never share or change `SECRET_KEY`**: without it, the pairs and messages cannot be read.
2. HR accounts are added on the dashboard (step 4.4), not here. The sheet's **Settings** tab still works for it too.
3. **Deploy > New deployment > Web app**: *Execute as*: **Me**; *Who has access*: **Anyone**. Press Deploy and copy the **Web app URL** (ends in `/exec`).
   ("Anyone" only means the address can be called. The script itself refuses every request without a valid Google sign-in.)

### 4. The website on Vercel
1. Put the two values in `web/config.js`: `apiUrl` (the `/exec` URL) and `googleClientId`.
2. On Vercel, **Settings > Environment Variables**, add:
   - `GUARD_URL` = the same `/exec` URL
   - `RELAY_KEY` = the value of `RELAY_KEY` from Script properties (it lets the sending function, and only it, collect the SMTP account)
3. Deploy this folder to Vercel: import the Git repository, or run `vercel deploy --prod`. Framework preset: **Other**, no build command. `vercel.json` sets the output folder (`web`), the `/hr` and `/s/<code>` addresses and the security headers; `api/send.js` becomes the `/api/send` function and Vercel installs `nodemailer` from `package.json`.
4. Open `https://<your-site>/hr` and sign in with **your own (developer) account**, which always has access. In **Settings**, add HR's Google e-mail(s) under **HR accounts** and check that **App address** is the Vercel address (it is used in the e-mail links). From then on HR signs in themselves; HR can add colleagues there but cannot remove their own access.

### 5. HR's part (dashboard only)
1. **E-mail setup**: enter the e-mail ID the mails go from and its password, save, and **Send me a test e-mail**. For Google Workspace (ramagyagroup.com and ramagyaschool.com both are) the password must be an **App Password**: turn on 2-Step Verification for that account, then create one at <https://myaccount.google.com/apppasswords>. The normal password is refused. Then write the subject, your message and the sign-off; the preview shows the first e-mail, the reminder and the "person changed" notice.
2. **Employees and roster**: tick who takes part (filters by department, "Pick N shown" for a whole department).
3. **The draw** > **E-mails** > **Send**. Then watch the dashboard and send reminders.

## Changing the script later
Edit `Code.gs`, then **Deploy > Manage deployments > (pencil) > Version: New version > Deploy**. The `/exec` address stays the same. A brand-new deployment would get a new address, and then `config.js` must change too.

## Next year
Make a copy of the sheet (**File > Make a copy**). In the copy, clear every tab except Employees and Settings (leave the header rows) and update the dates in Settings. The copy has its own script: run `setup()` once (it keeps the tabs), check `CLIENT_ID` in Script properties, deploy it as a web app as in step 3, and point `config.js` at the new `/exec` address. HR runs a new draw.

## What each person can see
| Who | Sees | Never sees |
|---|---|---|
| HR | The list, checks, status per person, counts (opened, revealed, gifts ready, wish lists), reported messages without the sender | Who buys for whom, the name behind any link, the sheet |
| Employee | Their own person and that person's wish list, their own chat threads, their own Santa on gift day | Anyone else's pair; a link sent to someone else shows "This link is not for you" |
| Developer | Everything technical (sheet, script, keys, the SMTP account, Google's log of script runs) | No screen lists the pairs. Reading one would take deliberate decrypting. The developer is organiser only and cannot be on the list. |

## Limits worth knowing
- **Bounces**: an address the mail server refuses straight away is marked *Bounced* automatically. A bounce that arrives later in the sending account's inbox has to be marked by HR (Employees > *Mark bounced*), then *Fix e-mail* resends.
- **Sending volume**: a Google Workspace account can send about 2,000 e-mails a day over SMTP. The dashboard sends 5 per call, so a long list just takes a little longer.
- **The SMTP password** is readable by the developer (it is decrypted with the script's key to send). If HR changes it, enter the new one in E-mail setup. Before the account is set up, change notices fall back to the script's own mail (the sheet owner's account).
- **Sign-in** lasts about an hour, after which the page asks again.
- **Privacy of the developer**: the developer holds the key and could technically decrypt pairs. That is why no screen shows them, and why Google logs every script run.
