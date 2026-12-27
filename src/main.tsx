import { interfacePreferences } from "./library/account-preferences";
import { applyPreferences, defaultPreferences, readPreferences } from "./library/preferences";
import { changeLanguage } from "./i18n";
import { render } from "solid-js/web";
import { createSignal } from "solid-js";
import { LibraryProvider } from "./library/context";
import { App } from "./App";
import "./styles.css";

// Unreadable preferences must still leave the interface in its default language.
changeLanguage(defaultPreferences.language);
try {
  applyPreferences(readPreferences(interfacePreferences));
} catch (error) {
  console.error("Appearance preferences could not be restored", error);
}
const root = document.getElementById("root");
if (!root) throw new Error("Phémios root element is missing.");
const showStartup = !!document.getElementById("startup-signal");
let release!: () => void;
export const startupReady = new Promise<void>((resolve) => {
  release = resolve;
});
const [starting, setStarting] = createSignal(showStartup);
// A slow connection can finish in the background after this initial display budget.
const deadline = showStartup ? window.setTimeout(finishStartup, 3500) : undefined;
function finishStartup() {
  window.clearTimeout(deadline);
  setStarting(false);
  release();
}
if (!showStartup) finishStartup();
render(
  () => (
    <LibraryProvider>
      <App onStartupReady={starting() ? finishStartup : undefined} />
    </LibraryProvider>
  ),
  root,
);
