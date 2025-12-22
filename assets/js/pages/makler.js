import { requireAuth } from "./guard.js";

requireAuth().then(() => {
});

import { auth, db, storage } from "../firebase/init.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  collection,
  query,
  where,
  orderBy,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", () => {
  // Header
  const userEmailEl = document.getElementById("userEmail");
  const btnLogout = document.getElementById("btnLogout");

  // Gate
  const gatePending = document.getElementById("gatePending");
  const gateStatus = document.getElementById("gateStatus");
  const gateEmail = document.getElementById("gateEmail");
  const btnRefresh = document.getElementById("btnRefresh");

  // App content
  const appContent = document.getElementById("appContent");

  // Tabs
  const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
  const panels = {
    zuweisungen: document.getElementById("tab-zuweisungen"),
    messenger: document.getElementById("tab-messenger"),
    profil: document.getElementById("tab-profil"),
  };

  // Leads UI
  const leadsCount = document.getElementById("leadsCount");
  const leadSearch = document.getElementById("leadSearch");
  const leadList = document.getElementById("leadList");
  const leadListEmpty = document.getElementById("leadListEmpty");

  const leadDetailEmpty = document.getElementById("leadDetailEmpty");
  const leadDetail = document.getElementById("leadDetail");

  const dLeadId = document.getElementById("dLeadId");
  const dTitle = document.getElementById("dTitle");
  const dAddress = document.getElementById("dAddress");
  const dShared = document.getElementById("dShared");
  const dType = document.getElementById("dType");
  const dSize = document.getElementById("dSize");

  const btnCreateExpose = document.getElementById("btnCreateExpose");
  const btnOpenMessages = document.getElementById("btnOpenMessages");

  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");

  // Profile UI
  const profileEmailEl = document.getElementById("profileEmail");
  const profileRoleEl = document.getElementById("profileRole");
  const profileBrokerStatusEl = document.getElementById("profileBrokerStatus");
  const profileOnboardedEl = document.getElementById("profileOnboarded");

  const toast = document.getElementById("toast");

  // State
  let currentUser = null;
  let profile = null;

  let leads = []; // assigned to broker
  let selectedLeadId = null;
  let unsubscribeLeads = null;

  // ---- helpers
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  function setActiveTab(tab) {
    tabButtons.forEach(b => b.classList.toggle("is-active", b.dataset.tab === tab));
    Object.entries(panels).forEach(([key, el]) => el.classList.toggle("is-active", key === tab));
  }

  function setStatus(ok, text) {
    statusDot.style.background = ok ? "var(--accent)" : "#D1D5DB";
    statusText.textContent = text;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  async function getOrCreateProfile(user) {
    const ref = doc(db, "profiles", user.uid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      const base = {
        role: "makler",
        brokerStatus: "pending",
        onboarded: true,
        email: user.email ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, base, { merge: true });
      return base;
    }
    return snap.data();
  }

  function showGate(status) {
    gatePending.style.display = "block";
    appContent.classList.add("is-hidden");
    gateStatus.textContent = status || "pending";
    gateEmail.textContent = currentUser?.email ?? "—";
  }

  function showApp() {
    gatePending.style.display = "none";
    appContent.classList.remove("is-hidden");
    setActiveTab("zuweisungen");
  }

  function stopLeadsListener() {
    if (typeof unsubscribeLeads === "function") unsubscribeLeads();
    unsubscribeLeads = null;
  }

  function startLeadsListener() {
    stopLeadsListener();

    // Nur Leads, die dem Makler zugewiesen sind.
    // Optional zusätzlich nur freigegebene Leads:
    const qLeads = query(
      collection(db, "leads"),
      where("assignedBrokerUid", "==", currentUser.uid),
      // Wenn du NUR freigegebene sehen willst, lass diese Zeile aktiv:
      where("sharedWithBrokers", "==", true),
      orderBy("createdAt", "desc")
    );

    unsubscribeLeads = onSnapshot(qLeads, (snap) => {
      leads = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      leadsCount.textContent = String(leads.length);
      renderLeads();
      if (selectedLeadId) renderLeadDetail(selectedLeadId);
    }, (err) => {
      console.error("Leads listener error:", err);
      showToast("Leads konnten nicht geladen werden (Rules prüfen).");
    });
  }

  function renderLeads() {
    const term = (leadSearch.value || "").trim().toLowerCase();

    const filtered = leads.filter(l => {
      const blob = [l.title, l.formattedAddress, l.addressRaw, l.id].join(" ").toLowerCase();
      return !term || blob.includes(term);
    });

    leadList.innerHTML = "";

    if (filtered.length === 0) {
      leadListEmpty.style.display = "block";
      return;
    }
    leadListEmpty.style.display = "none";

    filtered.forEach((l) => {
      const el = document.createElement("div");
      el.className = "lead-item" + (l.id === selectedLeadId ? " is-selected" : "");

      const shared = !!l.sharedWithBrokers;

      el.innerHTML = `
        <div class="lead-top">
          <div>
            <div class="lead-title">${escapeHtml(l.title || "Unbenannt")}</div>
            <div class="lead-sub">${escapeHtml(l.formattedAddress || l.addressRaw || "—")}</div>
            <div class="lead-tags">
              <span class="tag">${escapeHtml(l.objectType || "—")}</span>
              <span class="badge ${shared ? "ok" : "warn"}">${shared ? "Freigegeben" : "Privat"}</span>
            </div>
          </div>
        </div>
      `;

      el.addEventListener("click", () => {
        selectedLeadId = l.id;
        renderLeads();
        renderLeadDetail(l.id);
      });

      leadList.appendChild(el);
    });
  }

  function renderLeadDetail(id) {
    const lead = leads.find(x => x.id === id);
    if (!lead) return;

    leadDetailEmpty.classList.add("is-hidden");
    leadDetail.classList.remove("is-hidden");

    dLeadId.textContent = lead.id;
    dTitle.textContent = lead.title || "—";
    dAddress.textContent = lead.formattedAddress || lead.addressRaw || "—";
    dShared.textContent = lead.sharedWithBrokers ? "Freigegeben" : "Privat";
    dType.textContent = lead.objectType || "—";
    dSize.textContent = (lead.sizeM2 ?? "—") + (lead.sizeM2 ? " m²" : "");

    setStatus(true, "Bereit.");
  }

  // ---- UI events
  tabButtons.forEach(btn => btn.addEventListener("click", () => setActiveTab(btn.dataset.tab)));
  leadSearch.addEventListener("input", renderLeads);

  btnLogout.addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "/landing";
  });

  btnRefresh.addEventListener("click", async () => {
    if (!currentUser) return;
    profile = await getOrCreateProfile(currentUser);
    // Profilbox updaten
    fillProfileUI();
    if (profile.role !== "makler") {
      window.location.href = "/landing";
      return;
    }
    if (profile.brokerStatus !== "verified") {
      showGate(profile.brokerStatus);
      stopLeadsListener();
      return;
    }
    showToast("Status aktualisiert");
    showApp();
    startLeadsListener();
  });

  btnCreateExpose.addEventListener("click", () => {
    if (!selectedLeadId) return showToast("Bitte Akte auswählen");
    showToast("Blueprint/Exposé-Editor kommt als nächster Schritt");
    // später: window.location.href = `/expose?lead=${selectedLeadId}` oder eigener Editor
  });

  btnOpenMessages.addEventListener("click", () => {
    setActiveTab("messenger");
  });

  function fillProfileUI() {
    profileEmailEl.textContent = currentUser?.email ?? "—";
    profileRoleEl.textContent = profile?.role ?? "—";
    profileBrokerStatusEl.textContent = profile?.brokerStatus ?? "—";
    profileOnboardedEl.textContent = profile?.onboarded ? "abgeschlossen" : "offen";
  }

  // ---- Auth + Guards
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "/auth";
      return;
    }

    currentUser = user;
    userEmailEl.textContent = user.email ?? "—";

    profile = await getOrCreateProfile(user);
    fillProfileUI();

    // role guard
    if (profile.role !== "makler") {
      window.location.href = "/landing";
      return;
    }

    // onboarding guard (optional)
    if (!profile.onboarded) {
      window.location.href = "/onboarding";
      return;
    }

    // broker verification gate
    if (profile.brokerStatus !== "verified") {
      showGate(profile.brokerStatus);
      stopLeadsListener();
      return;
    }

    showApp();
    startLeadsListener();
  });
});
