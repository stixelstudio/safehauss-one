# Google Drive filing — setup (SafeHauss ONE)

SafeHauss ONE files every finance PDF into **its own new folder** in your Google Drive:

**My Drive › SAFEHAUSS_ONE_V9.1** (created 24 Dec 2026)
https://drive.google.com/drive/folders/1oi4NNyoDTQrlpWSGIvHGBV7OKXmSPtqC

| Folder | Used for |
|---|---|
| 00 System & Configuration | (empty for now) |
| 01 Properties & Agreements | (later) |
| 02 Booking Records | (later) |
| 03 Finance Documents | INV/OR/DR · RV · PV · RF/DS/OS/HC/PC/CN, by year |
| 04 Housekeeping & Inspection | (later) |
| 05 Maintenance & Assets | (later) |
| 06 Guest Guides & Media | not written by the app |
| 07 Reports & Audit | (later) |
| 99 Backups & Previous Versions | not written by the app |
| _STAGING (demo documents only) | every document made while `STAGING=1` — demo PDFs never mix with real ones |

The old SafeHauss folders, Sheet and Apps Script projects are **not used and not changed**.

## How it connects
The app sends each PDF to a small **new** Apps Script web app (`integrations/drive-bridge/Code.gs`) that runs as you and writes only inside `SAFEHAUSS_ONE_V9.1`.

Each request is protected:
- It is signed with a secret that only the app server and the script know.
- It expires after 5 minutes.
- It can be used only once.
- It carries a checksum of the file.

The script **cannot**:
- read, share, move or delete files;
- write outside the allowed folders.

## Steps (about 10 minutes, one time)
1. Open https://script.google.com and choose **New project**. This is a NEW project; do not open the old SafeHauss scripts. Name it `SafeHauss ONE Drive Bridge`.
2. Delete the sample code. Paste the whole of `integrations/drive-bridge/Code.gs` and save.
3. Open **Project Settings** (gear icon) › **Script Properties** › **Add script property**, and add two properties:
   - `ROOT_FOLDER_ID` = `1oi4NNyoDTQrlpWSGIvHGBV7OKXmSPtqC`
   - `SHARED_SECRET` = a long random value (at least 32 characters).
     - Generate it on the app server with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
     - Do not paste it into chat, email or WhatsApp.
4. Choose **Deploy › New deployment** › type **Web app**, with these settings:
   - Execute as: **Me**
   - Who has access: **Anyone**. The app server has no Google login. Every request without a valid signature is refused, and the URL reveals nothing.
5. Click **Deploy** and **Authorize access**. Google shows "unverified app" because this is your own script: choose Advanced › Go to project. Copy the **Web app URL** (it ends in `/exec`).
6. On the **app server** (staging host), set:
   - `DRIVE_BRIDGE_URL=<the /exec URL>`
   - `DRIVE_BRIDGE_SECRET=<the same secret as step 3>`

   Then restart the app.
7. In the app, go to **Ops › Filing & export**:
   - The card should say **Connected to Google Drive**.
   - Press **Test Drive connection**; you should see `Drive OK · SAFEHAUSS_ONE_V9.1`.
   - Press **File new documents to Drive**.

## Behaviour
- **Running the filing twice** uploads nothing new. Each file stores its sha256 in its Drive description.
- **If Drive or the internet is down**, the run reports the failures. Those documents stay "waiting" and are retried next time. Nothing is lost.
- **Without the two settings**, the app keeps filing into its private server folder and says so clearly.
- **To change the secret:** update the Script Property and the server setting together.
- **To revoke access:** in Apps Script choose Deploy › Manage deployments › Archive.
