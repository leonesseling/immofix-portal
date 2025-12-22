// assets/js/pages/auth.js
import { auth, db } from "../firebase/init.js";

import {
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const ADMIN_EMAIL = "admin@immofix-portal.com";

function readableAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/invalid-credential") return "E-Mail oder Passwort falsch.";
  if (code === "auth/user-not-found") return "Account nicht gefunden.";
  if (code === "auth/wrong-password") return "Passwort falsch.";
  if (code === "auth/email-already-in-use") return "Diese E-Mail ist bereits registriert.";
  if (code === "auth/weak-password") return "Passwort zu schwach (mind. 6 Zeichen).";
  if (code === "auth/invalid-email") return "Bitte eine gültige E-Mail eingeben.";
  if (code === "auth/too-many-requests") return "Zu viele Versuche. Bitte später erneut versuchen.";
  if (code === "auth/network-request-failed") return "Netzwerkfehler (Domain/Adblocker/Internet prüfen).";
  return err?.message || "Unbekannter Fehler.";
}

function getNext() {
  const url = new URL(window.location.href);
  const next = url.searchParams.get("next");
  return next && next.startsWith("/") ? next : null;
}

function normRole(r) {
  return String(r || "kunde").trim().toLowerCase();
}

async function getOrCreateProfile(user, fallbackRole = "kunde") {
  const ref = doc(db, "profiles", user.uid);
  const snap = await getDoc(ref);

  if (snap.exists()) return snap.data();

  const role = user.email === ADMIN_EMAIL ? "admin" : fallbackRole;

  const profile = {
    email: user.email ?? null,
    role,
    onboarded: false,
    brokerStatus: role === "makler" ? "pending" : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, profile, { merge: true });
  return profile;
}

async function routeAfterAuth(user) {
  const profile = await getOrCreateProfile(user, "kunde");
  const role = normRole(profile.role);
  const onboarded = !!profile.onboarded;
  const next = getNext();

  if (!onboarded) {
    window.location.replace("/onboarding");
    return;
  }

  if (role === "admin" || user.email === ADMIN_EMAIL) {
    window.location.replace(next || "/admin");
    return;
  }

  if (role === "makler") {
    window.location.replace(next || "/makler");
    return;
  }

  window.location.replace(next || "/kunde");
}

document.addEventListener("DOMContentLoaded", () => {
  // ---- UI
  const tabs = Array.from(document.querySelectorAll(".tab"));
  const form = document.getElementById("authForm");
  const emailEl = document.getElementById("email");
  const passEl = document.getElementById("password");

  const confirmWrap = document.getElementById("confirmWrap");
  const passConfirmEl = document.getElementById("passwordConfirm");

  const roleWrap = document.getElementById("roleWrap");
  const roleEl = document.getElementById("role");

  const rememberEl = document.getElementById("rememberMe");
  const forgotBtn = document.getElementById("btnForgot");

  const authTitle = document.getElementById("authTitle");
  const authSub = document.getElementById("authSub");
  const btn = document.getElementById("authButton");

  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");

  function setStatus(ok, text) {
    if (statusDot) statusDot.style.background = ok ? "var(--accent)" : "#D1D5DB";
    if (statusText) statusText.textContent = text;
  }

  function setLoading(v) {
    btn.disabled = v;
    btn.dataset._label ??= btn.textContent;
    btn.textContent = v ? "Bitte warten…" : btn.dataset._label;
  }

  if (!form || !emailEl || !passEl || !btn) {
    console.error("auth.js: fehlende IDs (authForm/email/password/authButton)");
    return;
  }

  let mode = "login";

  function applyMode(m) {
    mode = m;
    tabs.forEach(t => t.classList.toggle("is-active", t.dataset.mode === mode));

    if (mode === "login") {
      authTitle && (authTitle.textContent = "Willkommen zurück.");
      authSub && (authSub.textContent = "Melde dich mit E-Mail und Passwort an.");
      btn.textContent = "Einloggen";
      btn.dataset._label = "Einloggen";
      confirmWrap?.classList.add("is-hidden");
      roleWrap?.classList.add("is-hidden");
    } else {
      authTitle && (authTitle.textContent = "Neu bei IMMOFIX?");
      authSub && (authSub.textContent = "Lege jetzt dein Konto an.");
      btn.textContent = "Registrieren";
      btn.dataset._label = "Registrieren";
      confirmWrap?.classList.remove("is-hidden");
      roleWrap?.classList.remove("is-hidden");
    }

    setStatus(true, "Bitte einloggen oder registrieren.");
  }

  // Tabs
  tabs.forEach(t => t.addEventListener("click", () => applyMode(t.dataset.mode)));
  applyMode(window.location.hash === "#register" ? "register" : "login");

  // Schon eingeloggt? -> weiter
  onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    await routeAfterAuth(user);
  });

  // Passwort Reset
  forgotBtn?.addEventListener("click", async () => {
    const email = String(emailEl.value || "").trim();
    if (!email) return setStatus(false, "Bitte E-Mail eingeben.");
    try {
      setLoading(true);
      await sendPasswordResetEmail(auth, email);
      setStatus(true, "Reset-Mail gesendet ✅");
    } catch (e) {
      console.error(e);
      setStatus(false, readableAuthError(e));
    } finally {
      setLoading(false);
    }
  });

  // Submit
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = String(emailEl.value || "").trim();
    const password = String(passEl.value || "");

    if (!email) return setStatus(false, "Bitte E-Mail eingeben.");
    if (!password || password.length < 6) return setStatus(false, "Passwort mind. 6 Zeichen.");

    const remember = rememberEl ? !!rememberEl.checked : true;

    try {
      setLoading(true);

      // Persistenz
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);

      if (mode === "login") {
        setStatus(true, "Login läuft…");
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await routeAfterAuth(cred.user);
        return;
      }

      // Register
      const confirm = String(passConfirmEl?.value || "");
      if (confirmWrap && !confirmWrap.classList.contains("is-hidden") && confirm !== password) {
        setStatus(false, "Passwörter stimmen nicht überein.");
        return;
      }

      const role = normRole(roleEl ? roleEl.value : "kunde");
      setStatus(true, "Registrierung läuft…");

      const cred = await createUserWithEmailAndPassword(auth, email, password);

      // Profil anlegen
      await setDoc(doc(db, "profiles", cred.user.uid), {
        email,
        role,
        onboarded: false,
        brokerStatus: role === "makler" ? "pending" : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }, { merge: true });

      await routeAfterAuth(cred.user);
    } catch (err) {
      console.error(err);
      setStatus(false, readableAuthError(err));
    } finally {
      setLoading(false);
    }
  });
});
