// Authentication + role helpers.
import { auth, db } from './firebase.js';
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, updateProfile,
  sendPasswordResetEmail, doc, getDoc, writeBatch, serverTimestamp,
} from '../vendor/firebase.js';

export function currentUser() {
  return new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); });
  });
}

export async function getProfile(uid) {
  const s = await getDoc(doc(db, 'users', uid));
  return s.exists() ? { uid, ...s.data() } : null;
}

export const homeFor = (role) => (role === 'admin' || role === 'technician' ? 'admin.html' : 'portal.html');

// Guard a page: resolves with { user, profile } or redirects to the login page.
export async function requireRole(roles) {
  const user = await currentUser();
  if (!user) {
    location.replace(`login.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search + location.hash)}`);
    return new Promise(() => {});
  }
  const profile = await getProfile(user.uid);
  if (!profile || !roles.includes(profile.role)) {
    location.replace(profile ? homeFor(profile.role) : 'login.html');
    return new Promise(() => {});
  }
  return { user, profile };
}

export async function signIn(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return { user: cred.user, profile: await getProfile(cred.user.uid) };
}

// Self-service customer registration: creates the auth user, the users/{uid}
// profile (role is forced to "customer" by security rules) and the customer record.
export async function registerCustomer({ name, email, phone, password }) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(cred.user, { displayName: name });
  const batch = writeBatch(db);
  const base = { name: name.trim(), email: email.trim().toLowerCase(), phone: phone.trim(), createdAt: serverTimestamp() };
  batch.set(doc(db, 'users', cred.user.uid), { ...base, role: 'customer' });
  batch.set(doc(db, 'customers', cred.user.uid), { ...base, uid: cred.user.uid, address: '', source: 'self' });
  await batch.commit();
  return cred.user;
}

export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());
export async function logout() { await signOut(auth); location.href = 'index.html'; }
export { onAuthStateChanged, auth };
