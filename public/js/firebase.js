// Single Firebase initialisation shared by every page.
import {
  initializeApp, getAuth, connectAuthEmulator, getFirestore, connectFirestoreEmulator,
  getStorage, connectStorageEmulator, getFunctions, connectFunctionsEmulator,
} from '../vendor/firebase.js';
import { firebaseConfig, useEmulatorsOnLocalhost, functionsRegion } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, functionsRegion);

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const usingEmulators = local && useEmulatorsOnLocalhost;
if (usingEmulators) {
  // Emulators listen on 127.0.0.1; 'localhost' can resolve to IPv6 (::1) on Windows.
  const host = location.hostname === 'localhost' ? '127.0.0.1' : location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectStorageEmulator(storage, host, 9199);
  connectFunctionsEmulator(functions, host, 5001);
}
