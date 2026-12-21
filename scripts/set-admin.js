// Promote an existing account to admin (run once to bootstrap the first admin).
//
//   1. Create the account normally at /login.html (it starts as a customer).
//   2. Download a service-account key (Firebase Console → Project settings →
//      Service accounts) and keep it OUTSIDE the repo / never in /public.
//   3. GOOGLE_APPLICATION_CREDENTIALS=/secure/path/key.json node scripts/set-admin.js you@example.com
//
// Against the emulator instead: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//   GCLOUD_PROJECT=demo-smartfix node scripts/set-admin.js you@example.com
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const email = process.argv[2];
if (!email) { console.error('Usage: node scripts/set-admin.js <email>'); process.exit(1); }
const emulated = !!process.env.FIRESTORE_EMULATOR_HOST;
initializeApp(emulated ? { projectId: process.env.GCLOUD_PROJECT || 'demo-smartfix' } : { credential: applicationDefault() });
const user = await getAuth().getUserByEmail(email);
await getFirestore().doc(`users/${user.uid}`).set({ role: 'admin', email, name: user.displayName || email, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
console.log(`✓ ${email} is now an admin (uid ${user.uid}).`);
process.exit(0);
