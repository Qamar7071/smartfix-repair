// Re-exports the parts of the Firebase Web SDK the app uses.
// Bundled into public/vendor/firebase.js by `npm run build:vendor` so the site
// has no runtime dependency on a CDN.
export { initializeApp } from 'firebase/app';
export {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, updateProfile, sendPasswordResetEmail, connectAuthEmulator, updatePassword,
  EmailAuthProvider, reauthenticateWithCredential
} from 'firebase/auth';
export {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  collection, query, where, orderBy, limit, onSnapshot, serverTimestamp, Timestamp,
  runTransaction, writeBatch, increment, arrayUnion
} from 'firebase/firestore';
export {
  getStorage, connectStorageEmulator, ref as storageRef, uploadBytesResumable, getDownloadURL, deleteObject
} from 'firebase/storage';
export { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
