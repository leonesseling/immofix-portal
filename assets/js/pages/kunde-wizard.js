// assets/js/pages/kunde-wizard.js
import { auth, db, storage } from "../firebase/init.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  updateDoc,
  serverTimestamp,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import {
  ref as sRef,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

/* ---------------------------
   0) Helpers
----------------------------*/
const $ = (id) => document.getElementById(id);

function norm(s){ return String(s ?? "").trim(); }

function eqLoose(a,b){
  return norm(a).toLowerCase() === norm(b).toLowerCase();
}

function onlyDigits(str){ return String(str||"").replace(/\D/g, ""); }

function isPlausiblePhone(phone){
  // einfache Plausibilität: 7–16 Ziffern
  const d = onlyDigits(phone);
  return d.length >= 7 && d.length <= 16;
}

function percent(step){
  // 3 Steps: 1=33, 2=66, 3=100
  return step === 1 ? 33 : step === 2 ? 66 : 100;
}

function uid(){
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

/* ---------------------------
   1) UI refs
----------------------------*/
const modal = $("wzBackdrop");
const closeBtn = $("wzClose");
const openBtn = $("btnOpenWizard");

const stepText = $("wzStepText");
const barFill = $("wzBarFill");

const btnBack = $("wzBack");
const btnNext = $("wzNext");
const btnSave = $("wzSave");

// Score
const scoreEl = $("wzScore");
const todosEl = $("wzTodos");
const wzAlert = $("wzAlert");

// Step panels
const panel1 = $("wzStep1");
const panel2 = $("wzStep2");
const panel3 = $("wzStep3");

// Step 1 fields
const fObjectType = $("fObjectType");
const fStreet = $("fStreet");
const fZip = $("fZip");
const fCity = $("fCity");

const fLivingArea = $("fLivingArea");
const fPlotArea = $("fPlotArea");
const fRooms = $("fRooms");
const fYear = $("fYear");
const fCondition = $("fCondition");

const fHeatingType = $("fHeatingType");
const fEnergySource = $("fEnergySource");

const fElevator = $("fElevator");
const fParkingCount = $("fParkingCount");
const fBalconyCount = $("fBalconyCount");
const fTerraceCount = $("fTerraceCount");
const fGarden = $("fGarden");
const fBasement = $("fBasement");

const fUse = $("fUse");

const fRoomsLiving = $("fRoomsLiving");
const fRoomsSleeping = $("fRoomsSleeping");
const fRoomsKitchen = $("fRoomsKitchen");
const fRoomsBath = $("fRoomsBath");
const fRoomsGuestWc = $("fRoomsGuestWc");

// Step 2: Energieausweis type
const fEnergyDocType = $("fEnergyDocType");

// Step 3 chips + contact
const chipsReason = Array.from(document.querySelectorAll("[data-reason]"));
const chipsHorizon = Array.from(document.querySelectorAll("[data-horizon]"));
const fOwnershipText = $("fOwnershipText");
const fTenancyText = $("fTenancyText");
const fPhone = $("fPhone");
const fPrefContact = $("fPrefContact");

/* ---------------------------
   2) State
----------------------------*/
let user = null;
let leadId = null;
let currentStep = 1;

// Upload slot definitions (standard)
const photoSlots = [
  { key:"photo_facade", label:"Außenansicht / Fassade" },
  { key:"photo_living", label:"Wohnzimmer" },
  { key:"photo_kitchen", label:"Küche" },
  { key:"photo_bath", label:"Bad" },
  { key:"photo_highlight", label:"Highlight-Raum / Besonderheit" },
];

const energySlots = [
  { key:"energy_cert", label:"Energieausweis (PDF / Foto)" },
  { key:"energy_costs", label:"Optional: Heizkosten / Verbrauch" },
];

const docSlots = [
  { key:"doc_floorplan_main", label:"Grundriss Erdgeschoss / Wohnung" },
  { key:"doc_floorplan_more", label:"Grundrisse weiterer Etagen" },
  { key:"doc_division", label:"Teilungs-/Aufteilungsplan (ETW)" },
  { key:"doc_rental", label:"Mietvertrag(e)" },
  { key:"doc_weg_minutes", label:"WEG-Protokolle (optional)" },
];

// additional slots (custom)
let customPhotoSlots = [];
let customEnergySlots = [];
let customDocSlots = [];

/* ---------------------------
   3) Firestore Schema
----------------------------*/
function buildBaseLeadDoc(ownerUid){
  return {
    ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),

    archived: false,
    status: "draft",              // draft | eingegangen | inseriert
    sharedWithBrokers: false,

    addressVerified: false,
    currentStep: 1,

    leadScore: 0,
    todos: [],

    // Steps data (filled later)
    step1: {},
    step2: {
      energyDocType: null,
      media: {
        photos: {},
        energy: {},
        docs: {},
        customSlots: { photos: [], energy: [], docs: [] }
      }
    },
    step3: {}
  };
}

/* ---------------------------
   4) Lead Score + Todos
----------------------------*/
function computeScoreAndTodos(draft, authUser){
  const todos = [];
  let score = 0;

  // address verified (20)
  if (draft.addressVerified === true) score += 20;
  else todos.push("Adresse bestätigen (Google Validierung)");

  // basisdaten (25)
  const s1 = draft.step1 || {};
  const hasBasics =
    !!s1.objectType &&
    !!s1.address?.street &&
    !!s1.address?.zip &&
    !!s1.address?.city &&
    Number(s1.facts?.livingAreaM2 || 0) > 0 &&
    Number(s1.facts?.rooms || 0) > 0 &&
    Number(s1.facts?.yearBuilt || 0) > 0 &&
    !!s1.facts?.condition;
  if (hasBasics) score += 25;
  else todos.push("Basisdaten vervollständigen (Wohnfläche, Zimmer, Baujahr, Zustand)");

  // energieausweis vorhanden (10) -> hier: Typ != "nicht vorhanden" UND Upload vorhanden
  const s2 = draft.step2 || {};
  const energyType = s2.energyDocType;
  const energyFiles = s2.media?.energy?.energy_cert || [];
  if (energyType && energyType !== "none" && energyFiles.length > 0) score += 10;
  else todos.push("Energieausweis-Typ wählen und Datei hochladen");

  // grundriss vorhanden (10)
  const floorplanFiles = s2.media?.docs?.doc_floorplan_main || [];
  if (floorplanFiles.length > 0) score += 10;
  else todos.push("Grundriss hochladen");

  // fotos vorhanden (15)
  const somePhotos =
    Object.values(s2.media?.photos || {}).flat().length > 0;
  if (somePhotos) score += 15;
  else todos.push("Fotos hochladen (mind. Wohnzimmer/Küche/Bad)");

  // motivation + horizon (10)
  const s3 = draft.step3 || {};
  if (s3.reason && s3.horizon) score += 10;
  else todos.push("Motivation und Zeithorizont angeben");

  // ownership/tenancy (5)
  if (norm(s3.ownershipSituation) || norm(s3.tenancySituation)) score += 5;
  else todos.push("Eigentums- oder Vermietungssituation ergänzen");

  // email verified (3)
  if (authUser?.emailVerified) score += 3;
  else todos.push("E-Mail verifizieren (Link in Postfach)");

  // phone plausible (2)
  if (isPlausiblePhone(s3.phone)) score += 2;
  else todos.push("Telefonnummer ergänzen/korrigieren");

  // cap 100
  if (score > 100) score = 100;

  return { score, todos };
}

function renderScore(draft){
  const { score, todos } = computeScoreAndTodos(draft, user);
  scoreEl.textContent = `${score}%`;
  todosEl.innerHTML = "";
  todos.slice(0, 8).forEach(t => {
    const li = document.createElement("li");
    li.textContent = t;
    todosEl.appendChild(li);
  });
}

/* ---------------------------
   5) Wizard UI
----------------------------*/
function setStep(step){
  currentStep = step;

  stepText.textContent = `Schritt ${step} von 3`;
  barFill.style.width = `${percent(step)}%`;

  panel1.style.display = step === 1 ? "block" : "none";
  panel2.style.display = step === 2 ? "block" : "none";
  panel3.style.display = step === 3 ? "block" : "none";

  btnBack.disabled = step === 1;
  btnNext.style.display = step < 3 ? "inline-flex" : "none";
  btnSave.style.display = step === 3 ? "inline-flex" : "none";
}

let _prevBodyOverflow = "";

function openWizard(){
  _prevBodyOverflow = document.body.style.overflow || "";
  document.body.style.overflow = "hidden";   // Background-Scroll aus
  modal.classList.add("is-open");
  setStep(1);
}

function closeWizard(){
  modal.classList.remove("is-open");
  document.body.style.overflow = _prevBodyOverflow; // wieder herstellen
  wzAlert.textContent = "";
}


/* ---------------------------
   6) Create lead draft (first time)
----------------------------*/
async function ensureLeadDraft(){
  if (leadId) return leadId;
  const col = collection(db, "leads");
  const docRef = await addDoc(col, buildBaseLeadDoc(user.uid));
  leadId = docRef.id;
  return leadId;
}

async function loadLeadDraft(id){
  const ref = doc(db, "leads", id);
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

async function patchLead(data){
  const ref = doc(db, "leads", leadId);
  await setDoc(ref, { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

/* ---------------------------
   7) Address Validation (final + optional Step 1)
----------------------------*/
async function validateAddressStrict(street, zip, city){
  const composed = `${street}, ${zip} ${city}`;
  const res = await fetch("/api/validateAddress", {
    method:"POST",
    headers: { "Content-Type":"application/json" },
    body: JSON.stringify({ address: composed })
  });

  if (!res.ok) {
    throw new Error(`Address validation failed: ${res.status}`);
  }

  const data = await res.json();
  if (!data.valid) return { ok:false, reason:"Google konnte die Adresse nicht bestätigen." };

  const gZip = data?.components?.postalCode;
  const gCity = data?.components?.locality;

  // PLZ/Ort check (lockerer Vergleich)
  const zipOk = gZip ? eqLoose(gZip, zip) : true;
  const cityOk = gCity ? norm(gCity).toLowerCase().includes(norm(city).toLowerCase()) : true;

  if (!zipOk || !cityOk) {
    return {
      ok:false,
      reason:`Adresse bestätigt, aber PLZ/Ort passen nicht. Google: ${gZip || "?"} / ${gCity || "?"}`
    };
  }

  return {
    ok:true,
    formattedAddress: data.formattedAddress,
    placeId: data.placeId,
    location: data.location,
    components: data.components
  };
}

/* ---------------------------
   8) Uploads
----------------------------*/
function pickFilesFor(slotInputId){
  const input = $(slotInputId);
  input.click();
}

async function uploadFiles(slotGroup, slotKey, files){
  // slotGroup: "photos" | "energy" | "docs"
  const basePath = `leads/${leadId}/${slotGroup}/${slotKey}`;
  const uploaded = [];

  for (const file of files) {
    const safeName = file.name.replace(/[^\w.\-]+/g, "_");
    const path = `${basePath}/${Date.now()}_${safeName}`;
    const r = sRef(storage, path);
    const snap = await uploadBytes(r, file);
    const url = await getDownloadURL(snap.ref);

    uploaded.push({
      name: file.name,
      path,
      url,
      size: file.size,
      contentType: file.type || null,
      uploadedAt: Date.now()
    });
  }

  // in Firestore speichern (arrayUnion pro Datei)
  const leadRef = doc(db, "leads", leadId);
  for (const meta of uploaded) {
    await updateDoc(leadRef, {
      [`step2.media.${slotGroup}.${slotKey}`]: arrayUnion(meta),
      updatedAt: serverTimestamp()
    });
  }

  return uploaded;
}

/* ---------------------------
   9) Save Step 1/2/3
----------------------------*/
function collectStep1(){
  return {
    objectType: norm(fObjectType.value),
    address: {
      street: norm(fStreet.value),
      zip: norm(fZip.value),
      city: norm(fCity.value),
      raw: `${norm(fStreet.value)}, ${norm(fZip.value)} ${norm(fCity.value)}`
    },
    facts: {
      livingAreaM2: Number(fLivingArea.value || 0) || null,
      plotAreaM2: Number(fPlotArea.value || 0) || null,
      rooms: Number(fRooms.value || 0) || null,
      yearBuilt: Number(fYear.value || 0) || null,
      condition: norm(fCondition.value) || null,
      heatingType: norm(fHeatingType.value) || null,
      energySource: norm(fEnergySource.value) || null,
    },
    equipment: {
      elevator: norm(fElevator.value) || null, // ja/nein/teilweise
      parkingCount: Number(fParkingCount.value || 0) || 0,
      balconyCount: Number(fBalconyCount.value || 0) || 0,
      terraceCount: Number(fTerraceCount.value || 0) || 0,
      garden: norm(fGarden.value) || "none",
      basement: norm(fBasement.value) || null
    },
    roomLayout: {
      living: Number(fRoomsLiving.value || 0) || 0,
      sleeping: Number(fRoomsSleeping.value || 0) || 0,
      kitchen: Number(fRoomsKitchen.value || 0) || 0,
      bath: Number(fRoomsBath.value || 0) || 0,
      guestWc: Number(fRoomsGuestWc.value || 0) || 0,
    },
    usage: norm(fUse.value) || null
  };
}

function collectStep3(){
  const reason = chipsReason.find(c => c.classList.contains("is-active"))?.dataset?.reason || null;
  const horizon = chipsHorizon.find(c => c.classList.contains("is-active"))?.dataset?.horizon || null;

  return {
    reason,
    horizon,
    ownershipSituation: norm(fOwnershipText.value),
    tenancySituation: norm(fTenancyText.value),
    phone: norm(fPhone.value),
    preferredContact: norm(fPrefContact.value) || "portal"
  };
}

async function saveStep1(){
  await ensureLeadDraft();
  const step1 = collectStep1();

  await patchLead({
    step1,
    currentStep: Math.max(currentStep, 1)
  });

  const draft = await loadLeadDraft(leadId);
  await updateScore(draft);
  return draft;
}

async function saveStep3(){
  await ensureLeadDraft();
  const step3 = collectStep3();

  await patchLead({
    step3,
    currentStep: 3
  });

  const draft = await loadLeadDraft(leadId);
  await updateScore(draft);
  return draft;
}

async function updateScore(draft){
  const { score, todos } = computeScoreAndTodos(draft, user);
  await patchLead({
    leadScore: score,
    todos
  });
  renderScore({ ...draft, leadScore: score, todos });
}

/* ---------------------------
   10) Final Save with strict checks
----------------------------*/
async function finalSave(){
  wzAlert.textContent = "";

  await ensureLeadDraft();

  // reload latest
  const draft = await loadLeadDraft(leadId);

  // 1) Adresse vollständig?
  const a = draft?.step1?.address || {};
  if (!norm(a.street) || !norm(a.zip) || !norm(a.city)) {
    wzAlert.textContent = "Adresse unvollständig. Bitte Straße/PLZ/Ort ausfüllen.";
    setStep(1);
    return;
  }

  // 2) Google validieren + PLZ/Ort check
  const valid = await validateAddressStrict(a.street, a.zip, a.city);
  if (!valid.ok) {
    wzAlert.textContent = valid.reason || "Adresse konnte nicht bestätigt werden.";
    setStep(1);
    return;
  }

  // 3) phone plausibility (nicht zwingend blockierend, aber Hinweis)
  const phone = draft?.step3?.phone || "";
  if (phone && !isPlausiblePhone(phone)) {
    wzAlert.textContent = "Telefonnummer wirkt unplausibel. Bitte korrigieren.";
    setStep(3);
    return;
  }

  // Write verified address into lead
  await patchLead({
    addressVerified: true,
    step1: {
      ...draft.step1,
      address: {
        ...draft.step1.address,
        formatted: valid.formattedAddress,
        placeId: valid.placeId,
        location: valid.location,
        googleComponents: valid.components
      }
    },
    // Status nach Erstellung:
    status: "eingegangen",
    archived: false
  });

  const after = await loadLeadDraft(leadId);
  await updateScore(after);

  wzAlert.textContent = "Akte gespeichert ✓";
  // Optional: Wizard schließen
  // closeWizard();
}

/* ---------------------------
   11) Render upload slots
----------------------------*/
function renderSlot(containerId, slots, group, customArr){
  const wrap = $(containerId);
  wrap.innerHTML = "";

  const allSlots = [
    ...slots,
    ...customArr
  ];

  allSlots.forEach((slot) => {
    const slotId = `in_${group}_${slot.key}`;
    const div = document.createElement("div");
    div.className = "wz-slot";
    div.innerHTML = `
      <div class="wz-slothead">
        <div class="wz-slottitle">${slot.label}</div>
        <button class="wz-plus" type="button" data-pick="${slotId}">＋</button>
      </div>
      <input id="${slotId}" class="is-hidden" type="file" ${group === "photos" ? 'accept="image/*"' : ""} multiple />
      <div class="wz-files" id="list_${slotId}">
        <div class="wz-small">Noch keine Dateien.</div>
      </div>
    `;

    wrap.appendChild(div);

    // events
    const input = div.querySelector(`#${slotId}`);
    const list = div.querySelector(`#list_${slotId}`);
    div.querySelector(`[data-pick="${slotId}"]`).addEventListener("click", () => input.click());

    input.addEventListener("change", async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;

      try {
        wzAlert.textContent = "Upload läuft…";
        await ensureLeadDraft();
        await uploadFiles(group, slot.key, files);

        // reload + rerender lists
        const draft = await loadLeadDraft(leadId);
        wzAlert.textContent = "";
        fillUploadLists(draft);
        await updateScore(draft);
      } catch (e) {
        console.error(e);
        wzAlert.textContent = "Upload fehlgeschlagen (Rules/Storage prüfen).";
      } finally {
        input.value = "";
      }
    });
  });
}

function fillUploadLists(draft){
  const media = draft?.step2?.media || {};
  const fill = (group, slotKey) => {
    const slotId = `in_${group}_${slotKey}`;
    const list = $(`list_${slotId}`);
    if (!list) return;

    const files = media?.[group]?.[slotKey] || [];
    list.innerHTML = "";

    if (!files.length){
      list.innerHTML = `<div class="wz-small">Noch keine Dateien.</div>`;
      return;
    }

    files.forEach((f) => {
      const row = document.createElement("div");
      row.className = "wz-file";
      row.innerHTML = `<span>${f.name}</span><a href="${f.url}" target="_blank" rel="noreferrer">öffnen</a>`;
      list.appendChild(row);
    });
  };

  // standard + custom
  [...photoSlots, ...customPhotoSlots].forEach(s => fill("photos", s.key));
  [...energySlots, ...customEnergySlots].forEach(s => fill("energy", s.key));
  [...docSlots, ...customDocSlots].forEach(s => fill("docs", s.key));
}

/* ---------------------------
   12) Custom Slot adders
----------------------------*/
async function addCustomSlot(group, label){
  await ensureLeadDraft();
  const newSlot = { key: `${group}_custom_${uid()}`, label: norm(label) || "Weitere Datei" };

  if (group === "photos") customPhotoSlots.push(newSlot);
  if (group === "energy") customEnergySlots.push(newSlot);
  if (group === "docs") customDocSlots.push(newSlot);

  // persist slots in lead doc
  const ref = doc(db, "leads", leadId);
  await updateDoc(ref, {
    [`step2.media.customSlots.${group}`]: arrayUnion(newSlot),
    updatedAt: serverTimestamp()
  });

  const draft = await loadLeadDraft(leadId);
  hydrateCustomSlots(draft);
  renderAllUploads(draft);
}

function hydrateCustomSlots(draft){
  const cs = draft?.step2?.media?.customSlots || {};
  customPhotoSlots = Array.isArray(cs.photos) ? cs.photos : [];
  customEnergySlots = Array.isArray(cs.energy) ? cs.energy : [];
  customDocSlots = Array.isArray(cs.docs) ? cs.docs : [];
}

/* ---------------------------
   13) Hydration (when opening)
----------------------------*/
async function hydrateWizardFromDraft(draft){
  if (!draft) return;

  // Step 1
  const s1 = draft.step1 || {};
  fObjectType.value = s1.objectType || "";
  fStreet.value = s1.address?.street || "";
  fZip.value = s1.address?.zip || "";
  fCity.value = s1.address?.city || "";

  fLivingArea.value = s1.facts?.livingAreaM2 ?? "";
  fPlotArea.value = s1.facts?.plotAreaM2 ?? "";
  fRooms.value = s1.facts?.rooms ?? "";
  fYear.value = s1.facts?.yearBuilt ?? "";
  fCondition.value = s1.facts?.condition ?? "";

  fHeatingType.value = s1.facts?.heatingType ?? "";
  fEnergySource.value = s1.facts?.energySource ?? "";

  fElevator.value = s1.equipment?.elevator ?? "";
  fParkingCount.value = s1.equipment?.parkingCount ?? 0;
  fBalconyCount.value = s1.equipment?.balconyCount ?? 0;
  fTerraceCount.value = s1.equipment?.terraceCount ?? 0;
  fGarden.value = s1.equipment?.garden ?? "none";
  fBasement.value = s1.equipment?.basement ?? "";

  fUse.value = s1.usage ?? "";

  fRoomsLiving.value = s1.roomLayout?.living ?? 0;
  fRoomsSleeping.value = s1.roomLayout?.sleeping ?? 0;
  fRoomsKitchen.value = s1.roomLayout?.kitchen ?? 0;
  fRoomsBath.value = s1.roomLayout?.bath ?? 0;
  fRoomsGuestWc.value = s1.roomLayout?.guestWc ?? 0;

  // Step 2
  fEnergyDocType.value = draft.step2?.energyDocType || "";
  hydrateCustomSlots(draft);

  // Step 3
  const s3 = draft.step3 || {};
  chipsReason.forEach(c => c.classList.toggle("is-active", c.dataset.reason === s3.reason));
  chipsHorizon.forEach(c => c.classList.toggle("is-active", c.dataset.horizon === s3.horizon));
  fOwnershipText.value = s3.ownershipSituation || "";
  fTenancyText.value = s3.tenancySituation || "";
  fPhone.value = s3.phone || "";
  fPrefContact.value = s3.preferredContact || "portal";

  // Score
  renderScore(draft);

  // upload UI
  renderAllUploads(draft);

  // step
  setStep(draft.currentStep ? Math.min(3, Math.max(1, draft.currentStep)) : 1);
}

function renderAllUploads(draft){
  renderSlot("wzPhotoSlots", photoSlots, "photos", customPhotoSlots);
  renderSlot("wzEnergySlots", energySlots, "energy", customEnergySlots);
  renderSlot("wzDocSlots", docSlots, "docs", customDocSlots);
  fillUploadLists(draft);

  // Add custom slot buttons
  $("btnAddPhotoSlot").onclick = () => {
    const label = prompt("Name für weiteres Foto (z.B. 'Balkon'):");
    if (label) addCustomSlot("photos", label);
  };
  $("btnAddEnergySlot").onclick = () => {
    const label = prompt("Name für weitere Energie-Datei:");
    if (label) addCustomSlot("energy", label);
  };
  $("btnAddDocSlot").onclick = () => {
    const label = prompt("Name für weiteres Dokument:");
    if (label) addCustomSlot("docs", label);
  };
}

/* ---------------------------
   14) Events
----------------------------*/
closeBtn.addEventListener("click", closeWizard);
modal.addEventListener("click", (e) => { if (e.target === modal) closeWizard(); });

openBtn?.addEventListener("click", async () => {
  openWizard();
  wzAlert.textContent = "Lade Entwurf…";

  await ensureLeadDraft();
  const draft = await loadLeadDraft(leadId);

  wzAlert.textContent = "";
  await hydrateWizardFromDraft(draft);
});

// chips
chipsReason.forEach(c => c.addEventListener("click", () => {
  chipsReason.forEach(x => x.classList.remove("is-active"));
  c.classList.add("is-active");
}));
chipsHorizon.forEach(c => c.addEventListener("click", () => {
  chipsHorizon.forEach(x => x.classList.remove("is-active"));
  c.classList.add("is-active");
}));

btnBack.addEventListener("click", async () => {
  setStep(Math.max(1, currentStep - 1));
});

btnNext.addEventListener("click", async () => {
  wzAlert.textContent = "";

  try {
    if (currentStep === 1) {
      const draft = await saveStep1();
      renderScore(draft);
      setStep(2);
      return;
    }

    if (currentStep === 2) {
      await ensureLeadDraft();
      await patchLead({
        step2: {
          ...(await loadLeadDraft(leadId)).step2,
          energyDocType: norm(fEnergyDocType.value) || null
        },
        currentStep: 2
      });
      const draft = await loadLeadDraft(leadId);
      await updateScore(draft);
      setStep(3);
      return;
    }
  } catch (e) {
    console.error(e);
    wzAlert.textContent = "Speichern fehlgeschlagen. Bitte erneut versuchen.";
  }
});

btnSave.addEventListener("click", async () => {
  try {
    const draft3 = await saveStep3();
    renderScore(draft3);
    await finalSave();
  } catch (e) {
    console.error(e);
    wzAlert.textContent = "Finales Speichern fehlgeschlagen.";
  }
});

/* ---------------------------
   15) Auth bootstrap
----------------------------*/
onAuthStateChanged(auth, (u) => {
  if (!u) {
    window.location.href = "/auth";
    return;
  }
  user = u;
});
// Öffentliche API für andere Scripts (kunde.js)
window.ImmofixWizard = {
  open: async (existingLeadId) => {
    openWizard();
    wzAlert.textContent = "Lade Entwurf…";

    if (existingLeadId) {
      leadId = existingLeadId;
      const draft = await loadLeadDraft(leadId);
      wzAlert.textContent = "";
      await hydrateWizardFromDraft(draft);
      return;
    }

    await ensureLeadDraft();
    const draft = await loadLeadDraft(leadId);
    wzAlert.textContent = "";
    await hydrateWizardFromDraft(draft);
  }
};
