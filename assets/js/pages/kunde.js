// assets/js/pages/kunde.js
// Kunde-Portal: Tabs + Profilbox + Lead-Liste (Wizard liegt in kunde-wizard.js)

import { requireAuth } from "./guard.js";
import { auth, db } from "../firebase/init.js";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

document.addEventListener("DOMContentLoaded", async () => {
  // -----------------------
  // 1) Auth Guard
  // -----------------------
  const user = await requireAuth(); // redirects to /auth?next=... wenn nicht eingeloggt
  if (!user) return;

  // -----------------------
  // 2) Profil laden & prüfen
  // -----------------------
  const profileRef = doc(db, "profiles", user.uid);
  const profileSnap = await getDoc(profileRef);
  const profile = profileSnap.exists() ? (profileSnap.data() || {}) : null;

  if (!profile) {
    window.location.replace("/onboarding");
    return;
  }

  if (!profile.onboarded) {
    window.location.replace("/onboarding");
    return;
  }

  // Role robust normalisieren (verhindert "1 Sek drin, dann /landing")
  const rawRole = profile.role ?? "kunde";
  let role = String(rawRole).trim().toLowerCase();
  if (!["kunde", "admin", "makler"].includes(role)) role = "kunde";

  // Falls role fehlt/unsauber: einmalig korrigieren
  if (!profile.role || String(profile.role).trim().toLowerCase() !== role) {
    try {
      await setDoc(profileRef, { role, updatedAt: serverTimestamp() }, { merge: true });
    } catch (e) {
      // kein harter Abbruch – Seite darf trotzdem nutzbar bleiben
      console.warn("Konnte role nicht korrigieren:", e);
    }
  }

  // Nur Kunde darf hier bleiben
  if (role !== "kunde") {
    window.location.replace(role === "admin" ? "/admin" : "/makler");
    return;
  }

  // -----------------------
  // 3) UI Refs (null-safe)
  // -----------------------
  const userEmailEl = document.getElementById("userEmail");
  const profileEmailEl = document.getElementById("profileEmail");
  const profileRoleEl = document.getElementById("profileRole");
  const profileOnboardedEl = document.getElementById("profileOnboarded");
  const btnLogout = document.getElementById("btnLogout");

  const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
  const panelImmobilien = document.getElementById("tab-immobilien");
  const panelMessenger = document.getElementById("tab-messenger");
  const panelProfil = document.getElementById("tab-profil");

  const leadList = document.getElementById("leadList");
  const leadListEmpty = document.getElementById("leadListEmpty");
  const toast = document.getElementById("toast");

  const btnOpenWizard = document.getElementById("btnOpenWizard");

  if (!leadList) {
    console.error("kunde.js: #leadList nicht gefunden. Bitte kunde.html prüfen.");
    return;
  }

  // -----------------------
  // 4) Helpers
  // -----------------------
  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  function setActiveTab(tab) {
    tabButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.tab === tab));
    panelImmobilien?.classList.toggle("is-active", tab === "immobilien");
    panelMessenger?.classList.toggle("is-active", tab === "messenger");
    panelProfil?.classList.toggle("is-active", tab === "profil");
  }

  function formatScore(s) {
    const n = Number(s);
    if (!Number.isFinite(n)) return "—";
    return `${Math.max(0, Math.min(100, Math.round(n)))}%`;
  }

  function leadTitleFromDraft(d) {
    const obj = d?.step1?.objectType || "Immobilie";
    const a = d?.step1?.address || {};
    const addr = [a.street, a.zip, a.city].filter(Boolean).join(", ");
    return addr ? `${obj} · ${addr}` : obj;
  }

  function statusLabel(lead) {
    // archived=true interpretieren wir als "inseriert/freigegeben"
    if (lead?.archived) return "inseriert";
    return lead?.status || "eingegangen";
  }

  function openWizard(leadId = null) {
    const api = window.ImmofixWizard;
    if (!api?.open) {
      showToast("Wizard noch nicht geladen. Seite kurz neu laden.");
      return;
    }
    api.open(leadId);
  }

  // -----------------------
  // 5) Initial UI fill
  // -----------------------
  userEmailEl && (userEmailEl.textContent = user.email ?? "—");
  profileEmailEl && (profileEmailEl.textContent = profile.email ?? user.email ?? "—");
  profileRoleEl && (profileRoleEl.textContent = role);
  profileOnboardedEl && (profileOnboardedEl.textContent = profile.onboarded ? "abgeschlossen" : "offen");

  setActiveTab("immobilien");

  tabButtons.forEach((b) => {
    b.addEventListener("click", () => setActiveTab(b.dataset.tab));
  });

  btnLogout?.addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "/landing";
  });

  btnOpenWizard?.addEventListener("click", () => openWizard(null));

  // -----------------------
  // 6) Leads Listener
  // -----------------------
  const qLeads = query(
    collection(db, "leads"),
    where("ownerUid", "==", user.uid),
    orderBy("createdAt", "desc")
  );

  let unsubscribe = null;

  function render(leads) {
    leadList.innerHTML = "";

  if (!leads.length) {
  // Wenn keine Akten: nur die "Neue Akte" Plus-Karte zeigen
  leadList.classList.add("hidden");
  leadListEmpty?.classList.remove("hidden");
  return;
}

// Wenn Akten vorhanden: Liste zeigen, Empty-State ausblenden
leadList.classList.remove("hidden");
leadListEmpty?.classList.add("hidden");


    for (const item of leads) {
      const { id, data } = item;

      const title = leadTitleFromDraft(data);
      const score = formatScore(data?.score);
      const status = statusLabel(data);
      const verified = data?.addressVerified ? "✓ Adresse bestätigt" : "Adresse nicht bestätigt";

      const checked = !!data?.archived;

      const html = `
        <article class="lead-card" data-id="${escapeHtml(id)}">
          <div class="lead-top">
            <div class="lead-title">${escapeHtml(title)}</div>
            <div class="lead-pill">${escapeHtml(score)}</div>
          </div>

          <div class="lead-meta">
            <span class="lead-status">${escapeHtml(status)}</span>
            <span class="lead-verified">${escapeHtml(verified)}</span>
          </div>

          <div class="lead-actions">
            <label class="toggle">
              <input type="checkbox" class="toggle-input" ${checked ? "checked" : ""} />
              <span class="toggle-ui"></span>
              <span class="toggle-text">Für Makler freigeben</span>
            </label>

            <div class="lead-btnrow">
              <button class="btn btn-outline btn-edit" type="button">Bearbeiten</button>
              <button class="btn btn-outline btn-msg" type="button">Messenger</button>
              <button class="btn btn-danger btn-del" type="button">Löschen</button>
            </div>
          </div>
        </article>
      `;

      leadList.insertAdjacentHTML("beforeend", html);
    }
  }

  function attachEvents() {
    leadList.addEventListener("click", async (e) => {
      const card = e.target.closest?.(".lead-card");
      if (!card) return;

      const leadId = card.dataset.id;

      if (e.target.closest?.(".btn-edit")) {
        openWizard(leadId);
        return;
      }

      if (e.target.closest?.(".btn-msg")) {
        setActiveTab("messenger");
        return;
      }

      if (e.target.closest?.(".btn-del")) {
        const ok = window.confirm("Diese Akte wirklich endgültig löschen?");
        if (!ok) return;
        try {
          await deleteDoc(doc(db, "leads", leadId));
          showToast("Akte gelöscht");
        } catch (err) {
          console.error(err);
          showToast("Löschen fehlgeschlagen");
        }
        return;
      }
    });

    leadList.addEventListener("change", async (e) => {
      const input = e.target;
      if (!input?.classList?.contains("toggle-input")) return;

      const card = input.closest(".lead-card");
      const leadId = card?.dataset?.id;
      if (!leadId) return;

      const isInserted = !!input.checked;

      try {
        await updateDoc(doc(db, "leads", leadId), {
          archived: isInserted,
          status: isInserted ? "inseriert" : "eingegangen",
          updatedAt: serverTimestamp(),
        });
        showToast(isInserted ? "Für Makler freigegeben" : "Freigabe deaktiviert");
      } catch (err) {
        console.error(err);
        showToast("Status-Update fehlgeschlagen");
        // revert UI
        input.checked = !isInserted;
      }
    });
  }

  attachEvents();

  unsubscribe = onSnapshot(
    qLeads,
    (snap) => {
      const rows = [];
      snap.forEach((d) => rows.push({ id: d.id, data: d.data() }));
      render(rows);
    },
    (err) => {
      console.error("Leads Listener Error:", err);
      showToast("Konnte Leads nicht laden (Rules?)");
    }
  );

  // cleanup
  window.addEventListener("beforeunload", () => {
    try { unsubscribe && unsubscribe(); } catch {}
  });
});
