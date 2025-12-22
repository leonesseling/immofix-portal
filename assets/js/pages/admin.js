import { requireAuth } from "./guard.js";

requireAuth().then(() => {
});

import { auth, db, storage } from "../firebase/init.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  setDoc,
  updateDoc,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", () => {
  const ADMIN_EMAIL = "admin@immofix-portal.com";

  // Header
  const userEmailEl = document.getElementById("userEmail");
  const btnLogout = document.getElementById("btnLogout");

  // Tabs
  const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
  const panels = {
    leads: document.getElementById("tab-leads"),
    profiles: document.getElementById("tab-profiles"),
    brokers: document.getElementById("tab-brokers"),
  };

  // Leads UI
  const leadsCount = document.getElementById("leadsCount");
  const leadSearch = document.getElementById("leadSearch");
  const leadList = document.getElementById("leadList");
  const leadListEmpty = document.getElementById("leadListEmpty");

  const leadDetailEmpty = document.getElementById("leadDetailEmpty");
  const leadDetail = document.getElementById("leadDetail");

  const dLeadId = document.getElementById("dLeadId");
  const dOwnerUid = document.getElementById("dOwnerUid");
  const dTitle = document.getElementById("dTitle");
  const dAddress = document.getElementById("dAddress");
  const dShared = document.getElementById("dShared");
  const dAssigned = document.getElementById("dAssigned");

  const assignBroker = document.getElementById("assignBroker");
  const btnAssign = document.getElementById("btnAssign");
  const btnUnassign = document.getElementById("btnUnassign");
  const leadStatusDot = document.getElementById("leadStatusDot");
  const leadStatusText = document.getElementById("leadStatusText");

  // Profiles UI
  const profilesCount = document.getElementById("profilesCount");
  const profileSearch = document.getElementById("profileSearch");
  const profilesTbody = document.getElementById("profilesTbody");
  const profilesEmpty = document.getElementById("profilesEmpty");

  // Brokers UI
  const brokersCount = document.getElementById("brokersCount");
  const brokerSearch = document.getElementById("brokerSearch");
  const brokerList = document.getElementById("brokerList");
  const brokerEmpty = document.getElementById("brokerEmpty");

  const toast = document.getElementById("toast");

  // State
  let currentUser = null;
  let currentProfile = null;

  let leads = [];       // {id, ...data}
  let profiles = [];    // {id(uid), ...data}
  let brokers = [];     // subset profiles role=makler
  let verifiedBrokers = [];

  let selectedLeadId = null;

  // ---- helpers
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  function setLeadStatus(ok, text) {
    leadStatusDot.style.background = ok ? "var(--accent)" : "#D1D5DB";
    leadStatusText.textContent = text;
  }

  function setActiveTab(tab) {
    tabButtons.forEach(b => b.classList.toggle("is-active", b.dataset.tab === tab));
    Object.entries(panels).forEach(([key, el]) => el.classList.toggle("is-active", key === tab));
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function fmtBool(v) {
    return v ? "ja" : "nein";
  }

  function isAdmin(user, profile) {
    if (!user) return false;
    if (user.email === ADMIN_EMAIL) return true;
    if (profile?.role === "admin") return true;
    return false;
  }

  function routeOut() {
    window.location.href = "/landing";
  }

  // ---- tabs
  tabButtons.forEach(btn => btn.addEventListener("click", () => setActiveTab(btn.dataset.tab)));
  setActiveTab("leads");

  // ---- logout
  btnLogout.addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "/landing";
  });

  // ---- auth + admin guard
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "/auth";
      return;
    }

    currentUser = user;
    userEmailEl.textContent = user.email ?? "—";

    currentProfile = await getOrCreateOwnProfile(user);

    if (!isAdmin(user, currentProfile)) {
      routeOut();
      return;
    }

    // Start listeners (nur wenn Admin)
    startProfilesListener(); // benötigt passende Rules (siehe Hinweis unten)
    startLeadsListener();
  });

  // ---- profile doc (eigener)
  async function getOrCreateOwnProfile(user) {
    const ref = doc(db, "profiles", user.uid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      const base = {
        role: user.email === ADMIN_EMAIL ? "admin" : "kunde",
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

  // ---- Firestore listeners
  function startLeadsListener() {
    // Admin darf laut deinen Leads-Rules alles lesen
    const qLeads = query(collection(db, "leads"), orderBy("createdAt", "desc"));

    onSnapshot(qLeads, (snap) => {
      leads = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      leadsCount.textContent = String(leads.length);
      renderLeads();
      // wenn Selected existiert: details refresh
      if (selectedLeadId) renderLeadDetail(selectedLeadId);
    }, (err) => {
      console.error("Leads listener error:", err);
      showToast("Leads konnten nicht geladen werden (Rules prüfen).");
    });
  }

  function startProfilesListener() {
    // Achtung: Dafür müssen Rules admin-read erlauben (siehe Hinweis unten)
    const col = collection(db, "profiles");

    onSnapshot(col, (snap) => {
      profiles = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      profilesCount.textContent = String(profiles.length);

      brokers = profiles.filter(p => p.role === "makler");
      brokersCount.textContent = String(brokers.length);

      verifiedBrokers = brokers.filter(b => b.brokerStatus === "verified");

      renderProfiles();
      renderBrokers();
      refreshBrokerDropdown();
    }, (err) => {
      console.error("Profiles listener error:", err);
      showToast("Profile konnten nicht geladen werden (Rules anpassen).");
    });
  }

  // ---- render: leads
  function renderLeads() {
    const term = (leadSearch.value || "").trim().toLowerCase();

    const filtered = leads.filter(l => {
      const blob = [
        l.id,
        l.title,
        l.formattedAddress,
        l.addressRaw,
        l.ownerUid,
        l.assignedBrokerUid,
        l.assignedBrokerEmail
      ].join(" ").toLowerCase();
      return !term || blob.includes(term);
    });

    leadList.innerHTML = "";

    if (filtered.length === 0) {
      leadListEmpty.style.display = "block";
      return;
    }
    leadListEmpty.style.display = "none";

    filtered.forEach((l) => {
      const shared = !!l.sharedWithBrokers;
      const hasBroker = !!l.assignedBrokerUid;

      const el = document.createElement("div");
      el.className = "lead-item" + (l.id === selectedLeadId ? " is-selected" : "");

      el.innerHTML = `
        <div class="lead-top">
          <div>
            <div class="lead-title">${escapeHtml(l.title || "Unbenannt")}</div>
            <div class="lead-sub">${escapeHtml(l.formattedAddress || l.addressRaw || "—")}</div>
            <div class="lead-tags">
              <span class="tag">Owner: ${escapeHtml(l.ownerUid || "—")}</span>
              <span class="badge ${shared ? "ok" : "warn"}">${shared ? "Freigegeben" : "Privat"}</span>
              <span class="badge ${hasBroker ? "ok" : ""}">${hasBroker ? "Zugewiesen" : "Unassigned"}</span>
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

  leadSearch.addEventListener("input", renderLeads);

  // ---- lead detail + actions
  function renderLeadDetail(leadId) {
    const lead = leads.find(x => x.id === leadId);
    if (!lead) return;

    leadDetailEmpty.classList.add("is-hidden");
    leadDetail.classList.remove("is-hidden");

    dLeadId.textContent = lead.id;
    dOwnerUid.textContent = lead.ownerUid || "—";
    dTitle.textContent = lead.title || "—";
    dAddress.textContent = lead.formattedAddress || lead.addressRaw || "—";
    dShared.textContent = lead.sharedWithBrokers ? "Freigegeben" : "Privat";
    dAssigned.textContent = lead.assignedBrokerUid
      ? `${lead.assignedBrokerEmail || lead.assignedBrokerUid}`
      : "—";

    // preselect dropdown if assigned
    assignBroker.value = lead.assignedBrokerUid || "";

    setLeadStatus(true, "Bereit.");
  }

  function refreshBrokerDropdown() {
    const prev = assignBroker.value;

    assignBroker.innerHTML = `<option value="">— keinen —</option>`;
    verifiedBrokers.forEach((b) => {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = `${b.email || b.id} (verified)`;
      assignBroker.appendChild(opt);
    });

    // restore if possible
    assignBroker.value = prev;
  }

  btnAssign.addEventListener("click", async () => {
    if (!selectedLeadId) return showToast("Bitte Lead auswählen");
    const brokerUid = assignBroker.value;
    if (!brokerUid) return showToast("Bitte Makler auswählen");

    const lead = leads.find(x => x.id === selectedLeadId);
    if (!lead) return;

    // optional: nur zuweisen, wenn Kunde freigegeben hat
    if (!lead.sharedWithBrokers) {
      showToast("Lead ist noch privat (nicht freigegeben).");
      setLeadStatus(false, "Nicht freigegeben – Zuweisung trotzdem möglich, wenn du willst (Logik anpassbar).");
      // Du kannst hier auch return; setzen, wenn du es erzwingen willst:
      // return;
    }

    const broker = verifiedBrokers.find(b => b.id === brokerUid);

    btnAssign.disabled = true;
    setLeadStatus(false, "Weise zu…");

    try {
      await updateDoc(doc(db, "leads", selectedLeadId), {
        assignedBrokerUid: brokerUid,
        assignedBrokerEmail: broker?.email || null,
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setLeadStatus(true, "Zuweisung gespeichert ✅");
      showToast("Makler zugewiesen");
    } catch (e) {
      console.error(e);
      setLeadStatus(false, "Fehler bei Zuweisung.");
      showToast("Zuweisung fehlgeschlagen (Rules?)");
    } finally {
      btnAssign.disabled = false;
    }
  });

  btnUnassign.addEventListener("click", async () => {
    if (!selectedLeadId) return showToast("Bitte Lead auswählen");

    btnUnassign.disabled = true;
    setLeadStatus(false, "Entferne Zuweisung…");

    try {
      await updateDoc(doc(db, "leads", selectedLeadId), {
        assignedBrokerUid: null,
        assignedBrokerEmail: null,
        assignedAt: null,
        updatedAt: serverTimestamp(),
      });

      setLeadStatus(true, "Zuweisung entfernt ✅");
      showToast("Zuweisung entfernt");
    } catch (e) {
      console.error(e);
      setLeadStatus(false, "Fehler beim Entfernen.");
      showToast("Entfernen fehlgeschlagen (Rules?)");
    } finally {
      btnUnassign.disabled = false;
    }
  });

  // ---- render: profiles table
  function renderProfiles() {
    const term = (profileSearch.value || "").trim().toLowerCase();
    const filtered = profiles.filter(p => {
      const blob = [p.id, p.email, p.role, String(p.onboarded), p.brokerStatus].join(" ").toLowerCase();
      return !term || blob.includes(term);
    });

    profilesTbody.innerHTML = "";

    if (filtered.length === 0) {
      profilesEmpty.style.display = "block";
      return;
    }
    profilesEmpty.style.display = "none";

    filtered.forEach((p) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="mono">${escapeHtml(p.id)}</td>
        <td>${escapeHtml(p.email || "—")}</td>
        <td>${escapeHtml(p.role || "—")}</td>
        <td>${fmtBool(!!p.onboarded)}</td>
        <td>${escapeHtml(p.brokerStatus || "—")}</td>
      `;
      profilesTbody.appendChild(tr);
    });
  }

  profileSearch.addEventListener("input", renderProfiles);

  // ---- render: brokers list + verify/revoke
  function renderBrokers() {
    const term = (brokerSearch.value || "").trim().toLowerCase();
    const filtered = brokers.filter(b => {
      const blob = [b.id, b.email, b.brokerStatus].join(" ").toLowerCase();
      return !term || blob.includes(term);
    });

    brokerList.innerHTML = "";

    if (filtered.length === 0) {
      brokerEmpty.style.display = "block";
      return;
    }
    brokerEmpty.style.display = "none";

    filtered.forEach((b) => {
      const status = b.brokerStatus || "pending";

      const el = document.createElement("div");
      el.className = "broker-item";

      el.innerHTML = `
        <div class="broker-top">
          <div>
            <div class="broker-title">${escapeHtml(b.email || "—")}</div>
            <div class="broker-sub mono">UID: ${escapeHtml(b.id)} · Status: <strong>${escapeHtml(status)}</strong></div>
          </div>
          <span class="badge ${status === "verified" ? "ok" : "warn"}">${escapeHtml(status)}</span>
        </div>

        <div class="broker-actions">
          <button class="btn btn-outline" data-action="pending" data-uid="${escapeHtml(b.id)}" type="button">
            Auf pending setzen
          </button>
          <button class="btn btn-primary" data-action="verified" data-uid="${escapeHtml(b.id)}" type="button">
            Verifizieren
          </button>
        </div>
      `;

      brokerList.appendChild(el);
    });

    brokerList.querySelectorAll("button[data-action]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const uid = btn.getAttribute("data-uid");
        const action = btn.getAttribute("data-action");
        await setBrokerStatus(uid, action);
      });
    });
  }

  brokerSearch.addEventListener("input", renderBrokers);

  async function setBrokerStatus(uid, status) {
    try {
      await updateDoc(doc(db, "profiles", uid), {
        brokerStatus: status,
        updatedAt: serverTimestamp(),
      });
      showToast(`Makler-Status: ${status}`);
    } catch (e) {
      console.error(e);
      showToast("Makler-Status konnte nicht gesetzt werden (Rules?)");
    }
  }
});
