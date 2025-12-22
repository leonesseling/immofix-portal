// assets/js/pages/onboarding.js
import { auth, db } from "../firebase/init.js";
import { requireAuth } from "../guards/requireAuth.js";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const ADMIN_EMAIL = "admin@immofix-portal.com";

function normRole(r) {
  return String(r || "kunde").trim().toLowerCase();
}

function routeForRole(role, email) {
  const r = normRole(role);
  if (email === ADMIN_EMAIL || r === "admin") return "/admin";
  if (r === "makler") return "/makler";
  return "/kunde";
}

async function getOrCreateProfile(user) {
  const ref = doc(db, "profiles", user.uid);
  const snap = await getDoc(ref);

  if (snap.exists()) return { ref, data: snap.data() };

  // Profil existiert nicht -> anlegen
  const role = user.email === ADMIN_EMAIL ? "admin" : "kunde";
  const profile = {
    email: user.email ?? null,
    role,
    onboarded: false,
    brokerStatus: role === "makler" ? "pending" : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, profile, { merge: true });
  return { ref, data: profile };
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

document.addEventListener("DOMContentLoaded", async () => {
  // --- Auth sicher laden
  const user = await requireAuth(); // redirect to /auth wenn nicht eingeloggt

  // --- Profil laden/erstellen
  const { ref: profileRef, data: profile } = await getOrCreateProfile(user);

  // --- Wenn schon onboarded -> direkt weiter
  if (profile?.onboarded) {
    window.location.replace(routeForRole(profile.role, user.email));
    return;
  }

  // --- UI Elements (null-safe)
  const emailEl = document.getElementById("userEmail");
  const roleSelect = document.getElementById("roleSelect"); // optional
  const btnFinish = document.getElementById("btnFinish");   // optional
  const btnLogout = document.getElementById("btnLogout");   // optional

  if (emailEl) emailEl.textContent = user.email ?? "—";

  // optional: role selection (nur wenn du es im onboarding anbietest)
  if (roleSelect && profile?.role) {
    roleSelect.value = normRole(profile.role);
  }

  btnLogout?.addEventListener("click", async () => {
    await signOut(auth);
    window.location.replace("/landing");
  });

  // --- Abschluss Button
  // Wenn du keinen Button hast, kannst du diesen Listener ignorieren
  btnFinish?.addEventListener("click", async () => {
    try {
      btnFinish.disabled = true;

      const selectedRole = roleSelect ? normRole(roleSelect.value) : normRole(profile?.role);

      // Schutz: admin nur per E-Mail
      const finalRole = (user.email === ADMIN_EMAIL) ? "admin" : (selectedRole || "kunde");

      await updateDoc(profileRef, {
        role: finalRole,
        onboarded: true,
        updatedAt: serverTimestamp(),
      });

      showToast("Onboarding abgeschlossen ✅");
      window.location.replace(routeForRole(finalRole, user.email));
    } catch (e) {
      console.error(e);
      showToast("Speichern fehlgeschlagen");
      btnFinish.disabled = false;
    }
  });

  // --- Falls du im HTML einen form submit hast (Alternative)
  const form = document.getElementById("onboardingForm");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      btnFinish?.click();
    });
  }
});
