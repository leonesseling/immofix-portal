// assets/js/pages/guard.js
import { auth } from "../firebase/init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

export function requireAuth() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();

      if (user) {
        resolve(user);
        return;
      }

      // nicht eingeloggt -> zurück zu /auth mit next
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/auth?next=${next}`);
    });
  });
}
