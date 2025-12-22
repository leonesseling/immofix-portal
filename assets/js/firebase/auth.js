// assets/js/pages/auth.js
import {
  signIn,
  signUp,
  resetPassword,
  routeAfterAuth,
  readableAuthError,
} from "../firebase/auth.js";

import { auth } from "../firebase/init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

document.addEventListener("DOMContentLoaded", () => {
  // ---- UI refs (passen auf deine IDs an!)
  const tabs = Array.from(document.querySelectorAll(".auth-tab"));
  const form = document.getElementById("authForm");
  const emailEl = document.getElementById("email");
  const passEl = document.getElementById("password");
  const rememberEl = document.getElementById("remember"); // checkbox (optional)
  const roleEl = document.getElementById("role"); // select (optional, z.B. kunde/makler)
  const btn = document.getElementById("authButton");

  const titleEl = document.getElementById("authTitle");
  const subEl = document.getElementById("authSub");
  const extraRow = document.getElementById("authExtraRow"); // "Passwort vergessen?" row
  const linkReset = document.getElementById("linkReset"); // a/button (optional)
  const msgEl = document.getElementById("authMsg"); // div (optional)

  // Fallbacks / Guards
  if (!form || !emailEl || !passEl || !btn) {
    console.error(
      "auth.js: Pflicht-Elemente fehlen (authForm/email/password/authButton). Prüfe auth.html IDs!"
    );
    return;
  }

  let mode = "login"; // "login" | "register"

  function setMsg(text = "", ok = false) {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.classList.toggle("ok", !!ok);
    msgEl.classList.toggle("error", !ok && !!text);
  }

  function setLoading(isLoading) {
    btn.disabled = isLoading;
    btn.dataset._label ??= btn.textContent;
    btn.textContent = isLoading ? "Bitte warten…" : btn.dataset._label;
  }

  function applyMode(nextMode) {
    mode = nextMode;

    tabs.forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));

    if (mode === "login") {
      titleEl && (titleEl.textContent = "Willkommen zurück.");
      subEl &&
        (subEl.textContent =
          "Melde dich mit deiner E-Mail und deinem Passwort im IMMOFIX-Portal an.");
      btn.textContent = "Einloggen";
      btn.dataset._label = "Einloggen";
      extraRow && extraRow.classList.remove("hidden");
      roleEl && (roleEl.closest(".form-field")?.classList.add("hidden")); // Role bei Login ausblenden
    } else {
      titleEl && (titleEl.textContent = "Neu bei IMMOFIX?");
      subEl &&
        (subEl.textContent =
          "Lege jetzt dein Konto an und erstelle deine erste digitale Immobilienakte.");
      btn.textContent = "Registrieren";
      btn.dataset._label = "Registrieren";
      extraRow && extraRow.classList.add("hidden");
      roleEl && (roleEl.closest(".form-field")?.classList.remove("hidden")); // Role bei Register anzeigen
    }

    setMsg("");
  }

  // ---- Tab events
  tabs.forEach((t) => {
    t.addEventListener("click", () => applyMode(t.dataset.mode));
  });

  // Default Mode: wenn URL ?mode=register
  try {
    const url = new URL(window.location.href);
    const m = url.searchParams.get("mode");
    if (m === "register") applyMode("register");
    else applyMode("login");
  } catch {
    applyMode("login");
  }

  // ---- Wenn User schon eingeloggt ist: direkt weiter routen
  onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    // Schon eingeloggt -> weiter (onboarding/role routing)
    await routeAfterAuth(user);
  });

  // ---- Passwort Reset (optional)
  async function doReset() {
    const email = String(emailEl.value || "").trim();
    if (!email) return setMsg("Bitte E-Mail eingeben, dann auf „Passwort vergessen?“ klicken.", false);

    try {
      setLoading(true);
      await resetPassword(email);
      setMsg("Reset-Mail wurde gesendet ✅", true);
    } catch (e) {
      console.error(e);
      setMsg(readableAuthError(e), false);
    } finally {
      setLoading(false);
    }
  }

  linkReset?.addEventListener("click", (ev) => {
    ev.preventDefault();
    doReset();
  });

  // Falls du keinen #linkReset hast, aber in extraRow ein <a>…:
  extraRow?.querySelector("a")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    doReset();
  });

  // ---- Submit handler (Login/Register)
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    setMsg("");

    const email = String(emailEl.value || "").trim();
    const password = String(passEl.value || "");
    const remember = rememberEl ? !!rememberEl.checked : true; // default: true
    const role = roleEl ? String(roleEl.value || "kunde").toLowerCase() : "kunde";

    if (!email) return setMsg("Bitte E-Mail eingeben.", false);
    if (!password || password.length < 6) return setMsg("Bitte Passwort eingeben (mind. 6 Zeichen).", false);

    try {
      setLoading(true);

      if (mode === "login") {
        const cred = await signIn(email, password, remember);
        await routeAfterAuth(cred.user);
        return;
      }

      // register
      const cred = await signUp(email, password, role, remember);
      setMsg("Registrierung erfolgreich ✅", true);
      await routeAfterAuth(cred.user);
    } catch (e) {
      console.error(e);
      setMsg(readableAuthError(e), false);
    } finally {
      setLoading(false);
    }
  });

  // Sicherheits-Fallback: falls dein Button type="button" ist, trotzdem submit auslösen
  btn.addEventListener("click", () => {
    // Wenn Button nicht submit ist, triggert das submit evtl. nicht:
    form.requestSubmit?.();
  });
});
