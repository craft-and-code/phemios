import type {
  DirectoryRef,
  FolderEntry,
  FolderPage,
  FolderProvider,
} from "../../../src/components/folder-browser/model";
export const music: DirectoryRef = { id: "music", rootId: "music", name: "Musique" };
export const archive: DirectoryRef = { id: "archive", rootId: "archive", name: "Archives NAS" };
export const demoRoots = [music, archive];
const stamp = Date.UTC(2026, 9, 28, 12);
function entry(
  id: string,
  name: string,
  kind: FolderEntry["kind"],
  parentId = "music",
  rootId = "music",
  extra: Partial<FolderEntry> = {},
): FolderEntry {
  return { id, name, kind, parentId, rootId, modified: stamp, ...extra };
}
const artists = [
  entry("aurora", "Aurora — Sessions", "directory"),
  entry("orchestre", "Orchestre des Dunes", "directory"),
  entry("large", "Grande bibliothèque", "directory"),
  entry("empty", "Dossier vide", "directory"),
  entry("denied", "Dossier inaccessible", "directory", "music", "music", { readable: false }),
  entry("retry", "Erreur temporaire", "directory"),
  entry("slow", "Lecture lente", "directory"),
  entry("link", "Lien vers un autre volume", "link"),
  entry("hidden", ".index", "file", "music", "music", { hidden: true, size: 420 }),
];
export const demoMarkdown =
  '# Notes de session\n\nUn texte **en gras** et *en italique*.\n\n- Premier morceau\n- Deuxième morceau\n\n> Une citation de démonstration.\n\n```json\n{"album": "Sessions"}\n```\n\n[Un lien inerte](https://example.invalid)\n\n![Image distante](https://example.invalid/image.jpg)\n\n<script>window.markdownExecuted = true</script>';
const album = [
  entry("markdown", "Notes.md", "file", "aurora", "music"),
  entry("01", "01 — Horizons.flac", "audio", "aurora", "music", {
    size: 43110240,
    details: {
      Durée: "4:12",
      Format: "FLAC · 24 bits · 96 kHz",
      Artiste: "Aurora",
      Album: "Sessions",
    },
  }),
  entry("02", "02 — Équinoxe.flac", "audio", "aurora", "music", {
    size: 37822464,
    details: { Durée: "3:48", Format: "FLAC · 24 bits · 96 kHz" },
  }),
  entry("03", "03 — Nuit claire.flac", "audio", "aurora", "music", { size: 50122880 }),
  entry("booklet", "Digital Booklet — Sessions.pdf", "pdf", "aurora", "music", {
    size: 2144200,
    details: { Document: "Livret numérique", Pages: "12" },
  }),
  entry("cover", "folder.jpg", "image", "aurora", "music", { size: 510240 }),
  entry("playlist", "album.m3u8", "file", "aurora", "music", { size: 80 }),
  entry("report", "analysis.json", "file", "aurora", "music", { size: 140 }),
  entry("log", "analysis.log", "file", "aurora", "music", { size: 100 }),
  entry("note", "Session notes.txt", "file", "aurora", "music"),
  entry("hidden-a", ".DS_Store", "file", "aurora", "music", { hidden: true, size: 6148 }),
];
/** Fictional read-only catalogue: no Tauri calls, real paths, network or disk access. */
export function demoProvider(delay = 40, longNames = false): FolderProvider {
  let attempts = 0;
  return {
    async preview(entry, signal) {
      if (signal.aborted) throw Error("Aperçu annulé.");
      if (entry.kind === "image") {
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="#163943"/><circle cx="160" cy="110" r="75" fill="#a9c372"/></svg>';
        const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        return { kind: "image", url, dispose: () => URL.revokeObjectURL(url) };
      }
      return {
        kind: "text",
        text: /\.(md|markdown)$/i.test(entry.name)
          ? demoMarkdown
          : entry.name.endsWith(".json")
            ? JSON.stringify({ album: "Sessions", status: "analysed", true_peak_db: -1.3 }, null, 2)
            : /\.m3u8?$/i.test(entry.name)
              ? "#EXTM3U\n#EXTINF:180,First Light\n01 First Light.flac\n"
              : "Analysis complete.\nNo source audio was modified.\n",
      };
    },
    async list(rootId, id, cursor, signal): Promise<FolderPage> {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new DOMException("Annulé", "AbortError"));
          return;
        }
        const cancel = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", cancel);
          reject(new DOMException("Annulé", "AbortError"));
        };
        const timer = setTimeout(
          () => {
            signal.removeEventListener("abort", cancel);
            resolve();
          },
          id === "slow" ? 2500 : delay,
        );
        signal.addEventListener("abort", cancel, { once: true });
      });
      if (id === "denied") throw Error("Accès refusé par le fournisseur.");
      if (id === "retry" && attempts++ === 0)
        throw Error("Le volume est temporairement indisponible.");
      const root = demoRoots.find((r) => r.id === rootId);
      if (!root) throw Error("Racine inconnue.");
      const folders = rootId === "music" ? artists : [];
      const location =
        id === root.id ? root : folders.find((e) => e.id === id && e.kind === "directory");
      if (!location) throw Error("Dossier inconnu.");
      const all =
        id === root.id
          ? folders
          : id === "aurora"
            ? album
            : id === "orchestre"
              ? [
                  entry("symphonie", "Symphonie en lumière.flac", "audio", id, rootId, {
                    size: 210440210,
                  }),
                ]
              : id === "large"
                ? Array.from({ length: 450 }, (_, i) =>
                    entry(
                      `large-${i}`,
                      `${String(i + 1).padStart(3, "0")} — Pièce de démonstration.flac`,
                      "audio",
                      id,
                      rootId,
                      { size: 24000000 + i * 1024 },
                    ),
                  )
                : [];
      const offset = cursor === null ? 0 : Number(cursor);
      if (!Number.isInteger(offset) || offset < 0 || offset > all.length)
        throw Error("Curseur invalide.");
      return {
        location: { ...location, trail: id === root.id ? [root] : [root, location] },
        entries: all.slice(offset, offset + 100).map((value, i) => {
          if (!longNames || id !== "aurora" || i > 2) return value;
          const name = [
            "01 — Horizons — Concert intégral au théâtre des dunes — Édition anniversaire avec les prises alternatives et les répétitions.flac",
            "02_" + "EquinoxeSansEspace".repeat(12) + ".flac",
            "03 — Nuit claire — 日本語の長いファイル名".repeat(6) + ".flac",
          ][i]!;
          return { ...value, name };
        }),
        revision: "fictional-v1",
        nextCursor: offset + 100 < all.length ? String(offset + 100) : null,
      };
    },
  };
}
