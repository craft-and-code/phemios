import type { HomeAvatarInstrument } from "../home/avatar-instruments";

const artwork = {
  "flying-v": () => (
    <g transform="rotate(22 32 32)">
      <path fill="currentColor" d="M29 15h6v19h-6z M29 15l-2-6 10-5-2 11z" />
      <path fill="currentColor" d="M28 32 13 57l16-7 3-5 3 5 16 7-15-25Z" />
      <path stroke="var(--background)" d="M28 37h8m-8 5h8m-4-24v18m-4-27-3 1m11-3 3-1m1 42 3 2" />
    </g>
  ),
  drums: () => (
    <>
      <path d="M11 18v33m-4 4 4-4 4 4m38-42v38m-4 4 4-4 4 4M20 45l-3 11m29-10 3 10" />
      <path
        fill="currentColor"
        d="M4 17c4-5 11-5 15 0-4 2-11 2-15 0Zm41-4c3-5 12-5 16 0-4 2-13 2-16 0ZM18 23h12v9H18Zm14-4h13v12H32ZM43 34h13v12H43Z"
      />
      <circle fill="currentColor" cx="31" cy="43" r="12" />
      <circle stroke="var(--background)" cx="31" cy="43" r="8" />
      <path stroke="var(--background)" d="M21 26h6m8-3h7m4 14h7" />
    </>
  ),
  bass: () => (
    <g transform="rotate(31 32 32)">
      <path fill="currentColor" d="M28 11h6v28h-6z M27 11V5l8-1v7z" />
      <path
        fill="currentColor"
        d="M29 37c-6 0-3-7-7-6-4 1-2 8-4 12-5 10 1 16 12 16 10 0 16-5 13-15-2-5 0-13-5-13-3 0 0 6-4 7z"
      />
      <path stroke="var(--background)" d="M26 43h9m-9 6h9m-4-35v29m7 10h1" />
      <path d="M24 6h3m8 0h3m-14 4h3m8 0h3" />
    </g>
  ),
  keys: () => (
    <g transform="rotate(-10 32 32)">
      <rect fill="currentColor" x="9" y="18" width="46" height="29" rx="3" />
      <path
        stroke="var(--background)"
        d="M10 25h44M16 25v21m6-21v21m7-21v21m7-21v21m6-21v21m6-21v21"
      />
      <path stroke="var(--background)" stroke-width="3.6" d="M16 26v9m6-9v9m14-9v9m6-9v9m6-9v9" />
      <path stroke="var(--background)" d="M15 22h5m3 0h4m18 0h4" />
    </g>
  ),
  sax: () => (
    <>
      <path
        fill="currentColor"
        d="M48 10H37c-6 0-9 4-10 9l-6 28c-1 5-5 6-7 1-1-3-1-7 1-11l5-8-15 1 1 16c1 14 18 17 22 2l6-27c1-4 2-6 6-6h8Z"
      />
      <ellipse
        fill="var(--background)"
        cx="13"
        cy="31"
        rx="8"
        ry="3"
        transform="rotate(-13 13 31)"
      />
      <path fill="currentColor" d="m45 11 9-2 4 1-5 4h-8Z" />
      <path stroke="var(--background)" d="m28 26 2 .4m-3 6 2 .4m-3 6 2 .4m-3 6 2 .4" />
      <path d="m33 25 4 1m-5 5 4 1m-5 5 4 1" />
    </>
  ),
  trumpet: () => (
    <>
      <path
        fill="currentColor"
        d="M11 26h29c6 0 12-4 16-7v22c-5-4-10-8-16-8H14c-6 0-6 11 1 11h18v5H14C1 49 2 28 11 26Z"
      />
      <path d="M6 26H3m54-8v24m-38-16v-9m8 9v-9m8 9v-9m-19 0h6m2 0h6m2 0h6" />
      <path stroke="var(--background)" d="M15 29h25m10-4v10" />
    </>
  ),
  violin: () => (
    <g transform="rotate(26 32 32)">
      <path
        fill="currentColor"
        d="M25 28c-6-4-12-1-13 5-1 4 3 6 3 8 0 3-5 4-5 10 0 7 6 10 15 10s15-3 15-10c0-6-5-7-5-10 0-2 4-4 3-8-1-6-7-9-13-5Z"
      />
      <path fill="currentColor" d="M22 12h6v21h-6zm-1 0V8a4 4 0 1 1 8 0v4Zm2 34h4l2 10h-8Z" />
      <path d="M19 13h3m6 3h3M46 7v50h-3m0-43v43" />
      <path
        stroke="var(--background)"
        d="M25 15v28m-4 0h8m-11-6c-4 2 1 6-3 8m17-8c4 2-1 6 3 8m-11 8h2"
      />
    </g>
  ),
  accordion: () => (
    <g transform="rotate(-10 32 32)">
      <path fill="currentColor" d="M8 17h13v32H8zm35 0h13v32H43z" />
      <path d="M21 20h22m-22 25h22m-18-24v23m5-23v23m5-23v23m5-23v23" />
      <path
        stroke="var(--background)"
        d="M9 24h11m-11 5h11m-11 5h11m-11 5h11m-11 5h11m28-18h1m3 4h1m-5 4h1m3 4h1m-5 4h1"
      />
    </g>
  ),
} satisfies Record<HomeAvatarInstrument, () => unknown>;

export function InstrumentAvatar(props: { instrument: HomeAvatarInstrument }) {
  return (
    <svg
      class="instrument-avatar"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      stroke-width="2.6"
      stroke-linejoin="round"
      stroke-linecap="round"
      aria-hidden="true"
    >
      {artwork[props.instrument]()}
    </svg>
  );
}
