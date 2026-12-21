# SmartFix — Smart Mobile Repair Management

Apple-inspired repair shop website + management system.
**Stack:** HTML5 · CSS3 · Vanilla JavaScript · Node.js (Cloud Functions & scripts) · Firebase Authentication · Cloud Firestore · Firebase Storage · Firebase Hosting. No frontend framework.

## How the shop works

| # | Step | Where |
|---|------|-------|
| 1 | Customer hands over the phone. Shopkeeper asks them to create an account at `/login.html`. | Customer: **Create account** · Admin: *New repair* → pick the customer (or register a walk-in and later press **Link website account**) |
| 2 | Shopkeeper inspects, writes the problems, uploads photos and the estimate (parts from inventory + labour). | Admin → Repair page |
| 3 | Customer sees photos, problems and price and chooses **Approve** or **Decline**. | Customer portal |
| 4 | Status shows **Waiting for Approval** → **In Processing** → shopkeeper presses **Mark as Done** → Delivered. | Both, plus public `track.html` |
| 5 | Warehouse-style inventory: parts, quantity, purchase/selling price, add/remove stock, low-stock alerts. **Admin only.** | Admin → Inventory |
| 6 | Monthly report: mobiles repaired, income, expenses, profit/loss (printable), plus CSV export. | Admin → Finance |

Stages: Inspection → Estimate Sent → Waiting for Approval → In Processing → Done → Delivered (or Estimate Declined).
Marking a repair **Done** deducts its parts from inventory automatically.

## Pages
- `index.html` — landing page · `book.html` — book a repair · `track.html` — public tracking by Repair ID
- `login.html` — sign in / sign up / reset · `portal.html` — customer portal · `admin.html` — shop console · `invoice.html` — printable invoice

## Run locally with Firebase (no Firebase account needed)
Uses the official Firebase Emulator Suite: Auth, Firestore, Storage and Functions all run on your computer.

**One-time setup (Windows / Mac / Linux):**
1. Install **Node.js 20+** — https://nodejs.org
2. Install **Java 21 (JDK)** — https://adoptium.net (needed by the Firestore emulator)
3. In a terminal:
   ```bash
   git clone https://github.com/Qamar7071/smartfix-repair.git
   cd smartfix-repair
   npm install
   ```

**Every time:**
```bash
npm start
```
On Windows you can instead double-click **`start-windows.bat`**: it checks Node and Java, installs packages the first time, starts everything and opens the browser.
Then open **http://localhost:5000** (website) and **http://localhost:4000** (Firebase UI: users, data, photos).
Logins (password `Demo@12345`): `admin@smartfix.test` (shopkeeper), `tech@smartfix.test`, `ayesha@example.com` (customer).
Demo data is reset each time `npm start` runs. Stop with Ctrl+C.

Tests (optional): `npx playwright install chromium` once, then with `npm start` running: `npm run test:e2e`.

## Deploy to your Firebase project (automatic with GitHub Actions)
Every push to `main` deploys the site. One-time setup in Firebase Console (https://console.firebase.google.com):
1. **Add project** (e.g. `smartfix-repair`).
2. **Build → Authentication → Get started → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode).
4. **Build → Storage → Get started** (may require the Blaze plan).
5. **Project settings → Service accounts → Generate new private key** (downloads a JSON file).
6. In Google Cloud **IAM** (https://console.cloud.google.com/iam-admin/iam), give the `firebase-adminsdk-…` account the roles **Firebase Admin** and **Service Usage Consumer**.
7. In this GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**, name `FIREBASE_SERVICE_ACCOUNT`, paste the whole JSON. Then delete the downloaded file.
8. **Actions → Deploy to Firebase → Run workflow.** The site goes live at `https://<project-id>.web.app` (the web config is generated automatically).
9. Sign up on the live site, then **Actions → Make admin → Run workflow** with your email — that account becomes the shopkeeper.

Cloud Functions (*Add staff*, *Give portal access*) need the Blaze plan: run the deploy workflow with **Also deploy Cloud Functions** ticked.
Manual alternative: put your config in `public/js/firebase-config.js`, set the project in `.firebaserc`, run `npx firebase deploy`.

## Security
- `firestore.rules` / `storage.rules`: customers read only their own repairs, devices, invoices, payments and photos; they can only approve/decline their own estimate. Roles can't be self-assigned. Inventory, expenses and finance are admin-only. Tracking docs can be fetched by ID but never listed and contain no phone, email, IMEI or photos.
- Admin SDK is used only in `functions/` and `scripts/`; no private credentials in `/public`.

## Photos
Real photography from Pexels (Pexels License), optimised to WebP in `public/img` — credits in the site footer.
