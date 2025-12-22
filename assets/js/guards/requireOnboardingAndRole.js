// assets/js/guards/requireOnboardingAndRole.js
import { getOrCreateProfile } from "./requireProfile.js";

function normRole(r) {
  return String(r || "kunde").trim().toLowerCase();
}

export async function requireOnboardingAndRole(user, {
  role = "kunde",
  redirectOnboarding = "/onboarding",
} = {}) {
  const profile = await getOrCreateProfile(user);

  // Onboarding check
  if (!profile.onboarded) {
    window.location.replace(redirectOnboarding);
    return null;
  }

  // Role check -> immer zur passenden Portal-Seite, nie Landing
  const actual = normRole(profile.role);
  const expected = normRole(role);

  if (actual !== expected) {
    window.location.replace(
      actual === "admin" ? "/admin" :
      actual === "makler" ? "/makler" :
      "/kunde"
    );
    return null;
  }

  return profile;
}
