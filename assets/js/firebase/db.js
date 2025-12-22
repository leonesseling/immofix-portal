// assets/js/firebase/db.js
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js";

export const ADMIN_EMAIL = "admin@immofix-portal.com";

const firebaseConfig = {
  apiKey: "AIzaSyCvFN0_yO3Qf2vxi-zCRyzyR3Sh4lbYGlE",
  authDomain: "immofix-fixing.firebaseapp.com",
  projectId: "immofix-fixing",
  storageBucket: "immofix-fixing.firebasestorage.app",
  messagingSenderId: "811556898541",
  appId: "1:811556898541:web:a2491e0281366cef772ee4",
  measurementId: "G-84JGW7FVN4"
};

// App nur einmal initialisieren
export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Analytics optional (bricht nicht, wenn nicht unterstützt)
export let analytics = null;
(async () => {
  try {
    if (await isSupported()) analytics = getAnalytics(app);
  } catch {
    analytics = null;
  }
})();
