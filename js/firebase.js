import { firebaseConfig, OWNER_UID, SITE_NAME } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, increment, serverTimestamp, runTransaction, writeBatch,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

/** False until firebase-config.js has real values instead of the PASTE_ placeholders. */
export const ready = !Object.values(firebaseConfig).some((v) => String(v).includes("PASTE_"));
export const ownerSet = !OWNER_UID.includes("PASTE_");

export const app = ready ? initializeApp(firebaseConfig) : null;
export const db = ready ? getFirestore(app) : null;
export const auth = ready ? getAuth(app) : null;

export {
  OWNER_UID, SITE_NAME,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, increment, serverTimestamp, runTransaction, writeBatch,
  onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
};
