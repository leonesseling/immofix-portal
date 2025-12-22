// assets/js/firebase/init.js
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

// Deine Firebase Config (wie von dir gepostet)
const firebaseConfig = {
  apiKey: "AIzaSyCvFN0_yO3Qf2vxi-zCRyzyR3Sh4lbYGlE",
  authDomain: "immofix-fixing.firebaseapp.com",
  projectId: "immofix-fixing",
  storageBucket: "immofix-fixing.firebasestorage.app",
  messagingSenderId: "811556898541",
  appId: "1:811556898541:web:a2491e0281366cef772ee4",
  measurementId: "G-84JGW7FVN4",
};

// App nur einmal initialisieren
export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

// Services exportieren (das erwartet dein Frontend)
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
