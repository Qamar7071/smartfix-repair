// ---------------------------------------------------------------------------
// Firebase web configuration.
// Replace these values with the ones from Firebase Console →
// Project settings → General → Your apps → SDK setup and configuration.
// These keys are public identifiers (not secrets); access is enforced by
// firestore.rules and storage.rules. NEVER put service-account / Admin SDK
// credentials in any file under /public.
// ---------------------------------------------------------------------------
export const firebaseConfig = {
  apiKey: 'demo-api-key',
  authDomain: 'demo-smartfix.firebaseapp.com',
  projectId: 'demo-smartfix',
  storageBucket: 'demo-smartfix.appspot.com',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000',
};

// Local development talks to the Firebase Emulator Suite automatically.
// Set to false (or open the site from a non-localhost host) to use the real project.
export const useEmulatorsOnLocalhost = true;

// Cloud Functions region (must match functions/index.js).
export const functionsRegion = 'us-central1';
