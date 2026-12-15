# Secret Santa

Everyone gives one. Everyone gets one. Only the giver knows.

- **Website** (`web/`): plain JavaScript, no build step, deployed on **Vercel**. Two pages: the HR dashboard (`/hr`) and each employee's page (`/s/<link code>`).
- **Data**: **one private Google Sheet** with 7 tabs: Employees, Settings, Status, Wishes, Gifts, Messages, Draw.
- **Guard** (`apps-script/Code.gs`): a small JavaScript file attached to the sheet. It is the only thing that reads or writes the sheet. It checks every log-in and hands each person only their own data. The pairs (Draw) and the chat (Messages) are stored encrypted. No service account.
- **Log-in, no Google account needed**: HR logs in at `/hr` with their e-mail and their own password. Each employee opens the link from their e-mail and types the **random password** that came with it (8 letters and digits, kept in the Employees tab's **Password** column). After 5 wrong tries the link (or HR account) waits 15 minutes.
- **Roster**: the company list (e.g. `Sheet1`) is copied into Employees by `setup()`. Nobody is in the draw until HR ticks them on the dashboard (Employees and roster).
- **E-mails** (`api/send.js`, a Vercel function): sent over **SMTP** from the e-mail ID and password HR enters on the dashboard (**E-mail setup**). The password is stored encrypted in the script's properties, never in the sheet, and never comes back to any browser. HR also writes the subject, a message and the sign-off there, with a live preview. When someone joins or leaves after the e-mails are out, the one affected Santa is told through the same account without HR seeing who.

```
web/            the Vercel site (index, hr, s pages; js/; css/; config.js)
api/            send.js: the SMTP sending function on Vercel (_relay.js holds its logic)
apps-script/    Code.gs + appsscript.json, pasted into the sheet's script editor
dev/            local test server: runs the real Code.gs against a fake sheet (never deployed)
tests/          node --test: the draw, encryption, access rules, roster, list checks, sending
```

## Try it locally

```
npm run dev      # http://127.0.0.1:5173/hr   and the test inbox at /dev
npm test
```

Locally, HR logs in as `hr@demo.test` / `santa-hr-demo`; each demo person's password appears in their e-mail at `/dev`. The mail server is replaced by a test inbox at `/dev`. The guard script and the sending logic are the real ones. In E-mail setup, the password `wrong` acts like a refused login; `bounce@demo.test` acts like an unknown address.

## Put it live (Krishna, once)

### 1. The sheet and its script
1. Open the employee sheet (**ATS Employee Data**) with the Google account that owns it. Share it with no one else who should not see the data.
2. Open **Extensions > Apps Script**. Replace `Code.gs` with `apps-script/Code.gs`.
3. **Project Settings** (gear icon) > tick *Show "appsscript.json" manifest file*. Replace its content with `apps-script/appsscript.json`.
4. Back in the editor, choose the function `setup` and press **Run**. Allow the permissions it asks for. It:
   - adds the 7 tabs next to `Sheet1` and fills **Settings** with defaults;
   - copies everyone from `Sheet1` (Employee Name, Email, Department, **Employee Code**; only rows whose Status is Active) into **Employees**, not picked yet, and gives each person a random **Password**. `Sheet1` itself is not changed. Run `importEmployees` later to bring in new joiners;
   - makes the secret encryption key and the **RELAY_KEY** (both in Script Properties, never in the sheet);
   - e-mails a first **HR password** to every address in Settings > **HR accounts** (from the sheet owner's Gmail).

### 2. Publish the script
1. **Deploy > New deployment > Web app**: *Execute as*: **Me**; *Who has access*: **Anyone**. Press Deploy and copy the **Web app URL** (ends in `/exec`).
   ("Anyone" only means the address can be called. The script refuses every request without a valid log-in.)
2. **Project Settings > Script properties**: copy the value of `RELAY_KEY`. `SECRET_KEY`, `RELAY_KEY` and `DEVELOPER` were filled by `setup()`. **Never share or change `SECRET_KEY`**: without it, the pairs and messages cannot be read.

### 3. HR passwords
- HR accounts are listed in the sheet's **Settings** tab (**HR accounts**, comma-separated). `setup()` already e-mailed each one a first password.
- Adding HR later: an HR person adds the e-mail in the dashboard's **Settings**; the new person gets a first password by e-mail. (Or put it in the sheet and run `setHrPasswords` in the script editor.)
- Forgotten password: run `resetHrPasswords` in the script editor; every HR account gets a new one by e-mail and old log-ins end.
- HR changes their own password under **Settings > Change my password**.

### 4. The website on Vercel
1. Put the `/exec` URL in `web/config.js` (`apiUrl`). It is the only value there.
2. On Vercel, **Settings > Environment Variables**, add:
   - `GUARD_URL` = the same `/exec` URL
   - `RELAY_KEY` = the value of `RELAY_KEY` from Script properties (it lets the sending function, and only it, collect the SMTP account)
3. Deploy this folder to Vercel: import the Git repository, or run `vercel deploy --prod`. Framework preset: **Other**, no build command. `vercel.json` sets the output folder (`web`), the `/hr` and `/s/<code>` addresses and the security headers; `api/send.js` becomes the `/api/send` function and Vercel installs `nodemailer` from `package.json`.
4. HR logs in at `https://<your-site>/hr` and, in **Settings**, checks that **App address** is the Vercel address (it is used in the e-mail links).

### 5. HR's part (dashboard only)
1. **E-mail setup**: enter the e-mail ID the mails go from and its password, save, and **Send me a test e-mail**. For Google Workspace (ramagyagroup.com and ramagyaschool.com both are) the password must be an **App Password**: turn on 2-Step Verification for that account, then create one at <https://myaccount.google.com/apppasswords>. The normal password is refused. Then write the subject, your message and the sign-off; the preview shows the first e-mail, the reminder and the "person changed" notice.
2. **Employees and roster**: tick who takes part (filters by department, "Pick N shown" for a whole department). Each person's password is made automatically (at import, when added, and at the latest at the draw). Nobody needs to type one. To make passwords for rows typed straight into the sheet, run `makePasswords`. To give someone a new password before sending, clear their cell and run `makePasswords`.
3. **The draw** > **E-mails** > **Send**. Each employee first fills a wish list or picks "Nothing special"; only then do the gift box, scratch card and spin open. Then watch the dashboard and send reminders.

## Changing the script later
Edit `Code.gs`, then **Deploy > Manage deployments > (pencil) > Version: New version > Deploy**. The `/exec` address stays the same. A brand-new deployment would get a new address, and then `config.js` must change too.

## Next year
Make a copy of the sheet (**File > Make a copy**). In the copy, clear every tab except Employees and Settings (leave the header rows) and update the dates in Settings. The copy has its own script: run `setup()` once (it keeps the tabs), deploy it as a web app as in step 2, set the HR passwords (step 3), and point `config.js` at the new `/exec` address. HR runs a new draw.

## What each person can see
| Who | Sees | Never sees |
|---|---|---|
| HR | The list with Employee Codes, checks, status per person, counts (opened, revealed, gifts ready, wish lists), reported messages without the sender | Who buys for whom, the name behind any link, the sheet |
| Employee | Their own person and that person's wish list, their own chat threads, their own Santa on gift day | Anyone else's pair; another person's link does not open with their code |
| Developer | Everything technical (sheet, script, keys, the SMTP account, Google's log of script runs) | No screen lists the pairs. Reading one would take deliberate decrypting. The developer may take part like anyone else, trusting themself not to decrypt the Draw tab. |

## Limits worth knowing
- **Bounces**: an address the mail server refuses straight away is marked *Bounced* automatically. A bounce that arrives later in the sending account's inbox has to be marked by HR (Employees > *Mark bounced*), then *Fix e-mail* resends.
- **Sending volume**: a Google Workspace account can send about 2,000 e-mails a day over SMTP. The dashboard sends 5 per call, so a long list just takes a little longer.
- **The SMTP password** is readable by the developer (it is decrypted with the script's key to send). If HR changes it, enter the new one in E-mail setup. Before the account is set up, change notices fall back to the script's own mail (the sheet owner's account).
- **A log-in** lasts 12 hours in that browser tab, after which the page asks again.
- **The password is in the e-mail.** The link and the password arrive together, so anyone who can read a person's e-mail can open their page. The password mainly stops a forwarded or copied link from working alone.
- **Passwords are in plain text in the sheet** (Employees > Password) so they can be e-mailed. Only the sheet owner sees the sheet; HR's dashboard never shows them.
- **Privacy of the developer**: the developer holds the key and could technically decrypt pairs. That is why no screen shows them, and why Google logs every script run.
