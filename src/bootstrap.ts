export {};

/** Load the application after installing a dependency-free failure screen. */
let failed = false;
function stopSignal() {
  document.getElementById("startup-signal")?.remove();
  const root = document.getElementById("root");
  if (root) root.inert = false;
}
function fail(error: unknown) {
  console.error("Phémios startup failed", error);
  if (failed) return;
  void import("./platform/desktop")
    .then(({ recordDiagnostic }) => recordDiagnostic("frontend_error"))
    .catch(() => {});
  failed = true;
  stopSignal();
  const detail =
    error instanceof Error
      ? `${error.name}: ${error.message}\n${error.stack ?? ""}`
      : String(error);
  const root = document.getElementById("root");
  if (!root) return;
  root.replaceChildren();
  const heading = document.createElement("h1"),
    message = document.createElement("p"),
    trace = document.createElement("pre"),
    retry = document.createElement("button");
  heading.textContent = "Phémios n’a pas pu démarrer";
  message.textContent = "Une erreur a interrompu le chargement de l’interface.";
  trace.textContent = detail;
  retry.textContent = "Recharger l’interface";
  retry.onclick = () => location.reload();
  root.className = "startup-failure";
  root.append(heading, message, trace, retry);
}
function onError(event: ErrorEvent) {
  if (!document.querySelector(".app")) fail(event.error ?? event.message);
}
function onRejection(event: PromiseRejectionEvent) {
  if (!document.querySelector(".app")) fail(event.reason);
}
window.addEventListener("error", onError);
window.addEventListener("unhandledrejection", onRejection);
void import("./main")
  .then(async (app) => {
    await app.startupReady;
    if (document.hidden) return;
    // A fast first view can become ready before the short wordmark entrance ends.
    const reveal = document
      .getElementById("startup-signal")
      ?.querySelector("h1")
      ?.getAnimations()[0];
    await reveal?.finished.catch(() => {});
  })
  .catch(fail)
  .finally(() => {
    stopSignal();
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  });
