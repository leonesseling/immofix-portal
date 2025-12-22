// Landing: nur UI-Logik (Scroll + CTA Routing)

document.addEventListener("DOMContentLoaded", () => {
  const btnFeatures = document.getElementById("btnFeatures");
  const btnPortal = document.getElementById("btnPortal");

  btnFeatures?.addEventListener("click", () => {
    document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
  });

  // Portal ansehen:
  // - wenn du später per Firebase checken willst: hier erweitern
  // - für jetzt: direkt zur Auth-Seite (oder /kunde falls du es offen lassen willst)
  btnPortal?.addEventListener("click", () => {
    // Wenn du möchtest, dass eingeloggte direkt ins Portal gehen:
    // window.location.href = "/kunde";
    // Für MVP: erst mal Login
    window.location.href = "/auth";
  });
});
