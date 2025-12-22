import { auth } from "../firebase/init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

export function requireAuth({ redirectTo = "/auth" } = {}) {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      if (!user) window.location.href = redirectTo;
      else resolve(user);
    });
  });
}
