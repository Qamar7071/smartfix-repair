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

## Run locally (Firebase Emulator — no real project needed)
Requires Node 20+ and Java 11+.
```bash
npm install
cd functions && npm install && cd ..
npm run emulators          # terminal 1 — site at http://127.0.0.1:5000
npm run seed               # terminal 2 — demo data (wipes the emulator)
npm run test:e2e           # optional — 21 end-to-end workflow tests (needs Playwright)
```
Demo logins (password `Demo@12345`): `admin@smartfix.test`, `tech@smartfix.test`, `ayesha@example.com`.

## Deploy to your Firebase project
1. Create a project, enable **Email/Password** auth, **Firestore** and **Storage**.
2. Paste your web config into `public/js/firebase-config.js` and your project id into `.firebaserc`.
3. `npx firebase deploy --only hosting,firestore,storage`
4. Sign up on the site, then make yourself admin (service-account key kept **outside** the project):
   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=/secure/key.json node scripts/set-admin.js you@example.com
   ```
5. Optional (Blaze plan): `npx firebase deploy --only functions` — enables *Add staff* and *Give portal access* (creates logins server-side). Everything else works on the free Spark plan.

## Security
- `firestore.rules` / `storage.rules`: customers read only their own repairs, devices, invoices, payments and photos; they can only approve/decline their own estimate. Roles can't be self-assigned. Inventory, expenses and finance are admin-only. Tracking docs can be fetched by ID but never listed and contain no phone, email, IMEI or photos.
- Admin SDK is used only in `functions/` and `scripts/`; no private credentials in `/public`.

## Photos
Real photography from Pexels (Pexels License), optimised to WebP in `public/img` — credits in the site footer.
