const releases = "https://github.com/craft-and-code/phemios/releases";
const latest = releases + "/latest";
const platforms = [
  ["macos", "macOS", "Apple Silicon", "macOS-AppleSilicon.dmg", ".dmg"],
  ["windows", "Windows", "x64", "Windows-x64.msi", ".msi"],
  ["linux", "Linux", "x86_64", "Linux-x86_64.AppImage", ".AppImage"],
];

function stableReleaseTag(release) {
  const tag = release?.tag_name;
  if (
    typeof tag === "string" &&
    /^v\d+\.\d+\.\d+$/.test(tag) &&
    release.draft === false &&
    release.prerelease === false
  )
    return tag;
}

/** Publish the README badge from the same metadata as the installer links. */
export function releaseBadge(release) {
  const version = stableReleaseTag(release) ?? "latest release";
  const labelWidth = 62;
  const valueWidth = version.length * 7 + 12;
  const width = labelWidth + valueWidth;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-labelledby="badge-title">
  <title id="badge-title">download: ${version}</title>
  <rect width="${width}" height="20" rx="3" fill="#555"/>
  <path fill="#d8f36a" d="M${labelWidth} 0H${width - 3}a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H${labelWidth}z"/>
  <g font-family="Verdana, sans-serif" font-size="11" text-anchor="middle">
    <text fill="#fff" x="${labelWidth / 2}" y="14">download</text>
    <text fill="#121314" x="${labelWidth + valueWidth / 2}" y="14">${version}</text>
  </g>
</svg>\n`;
}

/** Render platform options from actual installers in the uploaded stable release. */
export function downloadButton(language, release) {
  const french = language === "fr";
  const prefix = french ? "" : "../";
  const label = french ? "Télécharger Phémios" : "Download Phémios";
  const choose = french ? "Choisir un système" : "Choose an operating system";
  const all = french ? "Toutes les versions sur GitHub" : "All releases on GitHub";
  const tag = stableReleaseTag(release);
  const files = new Set(
    tag && Array.isArray(release.assets)
      ? release.assets.filter((asset) => asset?.state === "uploaded").map((asset) => asset.name)
      : [],
  );
  const options = platforms
    .map(([id, name, architecture, suffix, format]) => {
      const file = tag ? `phemios-App-${tag.slice(1)}-${suffix}` : "";
      const direct = files.has(file);
      const href = direct ? `${releases}/download/${tag}/${file}` : latest;
      const target = direct
        ? ` data-installer="${id}" aria-label="${label} ${french ? "pour" : "for"} ${name} · ${architecture}"`
        : "";
      return `<a href="${href}"${target}>
      <img class="download-os-icon" src="${prefix}assets/download-${id}.svg" alt="" width="16" height="16">
      <span>${name}<small>${architecture} · ${format}</small></span>
    </a>`;
    })
    .join("\n");
  return `<div class="download-control" id="telechargement">
    <a class="primary download-main" href="${latest}">${label}</a>
    <details class="download-options" name="download-options">
      <summary aria-label="${choose}" title="${choose}"><span class="download-chevron" aria-hidden="true"></span></summary>
      <div class="download-menu">
        ${options}
        <a class="download-releases" href="${releases}">${all}</a>
      </div>
    </details>
  </div>`;
}
