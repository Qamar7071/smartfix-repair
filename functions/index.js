// SmartFix — server-side operations (Cloud Functions for Firebase, Node.js).
// Anything that needs the Admin SDK lives here, never in the browser:
// creating accounts for other people, changing roles, and re-linking records.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { randomBytes } from 'node:crypto';

setGlobalOptions({ region: 'us-central1', maxInstances: 10 });
initializeApp();
const db = getFirestore();
const auth = getAuth();

async function roleOf(uid) {
  if (!uid) return null;
  const s = await db.doc(`users/${uid}`).get();
  return s.exists ? s.get('role') : null;
}
async function requireRole(req, roles) {
  const role = await roleOf(req.auth?.uid);
  if (!roles.includes(role)) throw new HttpsError('permission-denied', 'Not allowed.');
  return role;
}
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const tempPassword = () => randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 10) + '7a';

// Admin creates a technician or another admin.
export const createStaff = onCall(async (req) => {
  await requireRole(req, ['admin']);
  const name = clean(req.data?.name, 120);
  const email = clean(req.data?.email, 200).toLowerCase();
  const role = req.data?.role === 'admin' ? 'admin' : 'technician';
  if (!name || !emailOk(email)) throw new HttpsError('invalid-argument', 'Name and a valid email are required.');
  const password = clean(req.data?.password, 100) || tempPassword();
  if (password.length < 8) throw new HttpsError('invalid-argument', 'Password must be at least 8 characters.');
  let user;
  try { user = await auth.createUser({ email, password, displayName: name }); }
  catch (e) { throw new HttpsError('already-exists', e.code === 'auth/email-already-exists' ? 'That email already has an account.' : e.message); }
  await db.doc(`users/${user.uid}`).set({ name, email, phone: clean(req.data?.phone, 40), role, active: true, createdAt: FieldValue.serverTimestamp(), createdBy: req.auth.uid });
  return { uid: user.uid, password };
});

// Admin changes a user's role or disables a staff account.
export const setUserRole = onCall(async (req) => {
  await requireRole(req, ['admin']);
  const { uid, role, active } = req.data || {};
  if (!uid) throw new HttpsError('invalid-argument', 'uid is required.');
  if (uid === req.auth.uid) throw new HttpsError('failed-precondition', 'You cannot change your own role.');
  const patch = {};
  if (role) {
    if (!['admin', 'technician', 'customer'].includes(role)) throw new HttpsError('invalid-argument', 'Unknown role.');
    patch.role = role;
  }
  if (typeof active === 'boolean') { patch.active = active; await auth.updateUser(uid, { disabled: !active }); }
  await db.doc(`users/${uid}`).set(patch, { merge: true });
  return { ok: true };
});

// Staff gives a walk-in customer portal access: creates their login and links
// every existing record (repairs, devices, invoices, payments, tracking) to it.
export const inviteCustomer = onCall(async (req) => {
  await requireRole(req, ['admin', 'technician']);
  const customerId = clean(req.data?.customerId, 128);
  if (!customerId) throw new HttpsError('invalid-argument', 'customerId is required.');
  const cref = db.doc(`customers/${customerId}`);
  const cs = await cref.get();
  if (!cs.exists) throw new HttpsError('not-found', 'Customer not found.');
  const c = cs.data();
  if (c.uid) throw new HttpsError('already-exists', 'This customer already has portal access.');
  const email = clean(req.data?.email || c.email, 200).toLowerCase();
  if (!emailOk(email)) throw new HttpsError('invalid-argument', 'The customer needs a valid email address.');

  const password = tempPassword();
  let user;
  try { user = await auth.createUser({ email, password, displayName: c.name }); }
  catch (e) { throw new HttpsError('already-exists', e.code === 'auth/email-already-exists' ? 'That email already has an account.' : e.message); }
  const uid = user.uid;

  await db.doc(`users/${uid}`).set({ name: c.name, email, phone: c.phone || '', role: 'customer', createdAt: FieldValue.serverTimestamp(), invitedBy: req.auth.uid });

  // Re-key the customer record to the uid so the portal can read it, then backfill.
  const writer = db.bulkWriter();
  writer.set(db.doc(`customers/${uid}`), { ...c, email, uid, legacyId: customerId, linkedAt: FieldValue.serverTimestamp() });
  for (const col of ['repairs', 'devices', 'invoices', 'payments']) {
    const snap = await db.collection(col).where('customerId', '==', customerId).get();
    snap.forEach((d) => {
      writer.update(d.ref, { customerUid: uid, customerId: uid });
      if (col === 'repairs' && d.get('code')) writer.set(db.doc(`tracking/${d.get('code')}`), { ownerUid: uid }, { merge: true });
    });
  }
  writer.delete(cref);
  await writer.close();
  return { uid, email, password };
});
