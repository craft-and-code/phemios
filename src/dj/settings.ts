export const characters = {
  marceau: "Marceau · Radio libre",
  solange: "Solange · Nocturne",
  professor: "Le Professeur · Curieux",
  kid: "Kid · Énergique",
  grumbler: "Le Grognon · Pince-sans-rire",
  zed: "Zed · Minimaliste",
} as const;

export const styles = {
  open: "Tous styles",
  metal: "Metal",
  rock: "Rock",
  pop: "Pop",
  classical: "Musique classique",
  electronic: "Électronique",
  jazz: "Jazz",
  hip_hop: "Hip-hop",
  chanson: "Chanson francophone",
} as const;

export const placements = {
  between: "Entre deux titres",
  over_intro: "Parfois sur l’intro",
} as const;

export const lengths = {
  short: "Annonce courte",
  standard: "Chronique courte",
} as const;

export const cadences = {
  "1": "À chaque titre",
  "2": "Tous les 2 titres",
  "3": "Tous les 3 titres",
  "5": "Tous les 5 titres",
  "8": "Tous les 8 titres",
} as const;

export const topics = {
  catalogue: "Albums, genres et dates de parution",
  preferences: "Favoris et notes étoilées",
  listening: "Historique et classements d’écoute",
  collections: "Collections et Écouter plus tard",
  notes: "Notes personnelles",
  weather: "Météo",
  calendar: "Calendrier",
} as const;

export type DjCharacter = keyof typeof characters;
export type DjProfiles = Partial<Record<DjCharacter, string>>;
export type DjTopic = keyof typeof topics;

export interface DjSettings {
  character: DjCharacter;
  partner: DjCharacter | null;
  profiles: DjProfiles;
  instructions: DjProfiles;
  style: keyof typeof styles;
  placement: keyof typeof placements;
  length: keyof typeof lengths;
  cadence: keyof typeof cadences;
  topics: DjTopic[];
}

/** One in-memory exchange in the current test, never part of device settings. */
export interface DjTurn {
  listener: string;
  script: string;
}

/** One request to write a take in the current conversation. */
export interface DjBrief extends Omit<DjSettings, "cadence" | "profiles" | "instructions"> {
  direction?: string;
  partnerDirection?: string;
  instructions?: string;
  partnerInstructions?: string;
  language: import("../i18n").Language;
  listener: string;
  recent: readonly DjTurn[];
  take: number;
}

export interface DjTrack {
  title: string;
  artist: string;
}

export type DjPreviewContext =
  { kind: "fictional" } | { kind: "queue"; current: DjTrack; next?: DjTrack };

export const defaultDjSettings: DjSettings = {
  character: "marceau",
  partner: null,
  profiles: {},
  instructions: {},
  style: "open",
  placement: "between",
  length: "short",
  cadence: "3",
  topics: ["catalogue", "preferences", "listening", "collections"],
};

export const djStorageKey = "phemios.dj.v1";

function member<T extends Record<string, string>>(choices: T, value: unknown): value is keyof T {
  return typeof value === "string" && Object.hasOwn(choices, value);
}

export const profileLimit = 1200;
export const instructionLimit = 600;

/** Keep pasted text compatible with native multi-line directions and listener messages. */
export function djInput(value: string) {
  return value.replace(/\p{Cc}/gu, (ch) => (ch === "\n" ? ch : " "));
}

/** Preserve drafts while editing, but never let both microphones belong to one person. */
export function editDjSettings(previous: DjSettings, patch: Partial<DjSettings>): DjSettings {
  const updated = { ...previous, ...patch };
  if (updated.partner === updated.character) updated.partner = null;
  return updated;
}

/** Topic selection is a set. Hidden hosts can also have saved customizations. */
export function hasDjChanges(value: DjSettings) {
  const defaults = defaultDjSettings;
  return (
    value.character !== defaults.character ||
    value.partner !== defaults.partner ||
    value.style !== defaults.style ||
    value.placement !== defaults.placement ||
    value.length !== defaults.length ||
    value.cadence !== defaults.cadence ||
    Object.keys(value.profiles).length > 0 ||
    Object.keys(value.instructions).length > 0 ||
    value.topics.length !== defaults.topics.length ||
    defaults.topics.some((topic) => !value.topics.includes(topic))
  );
}

function readProfiles(raw: unknown, limit: number) {
  const profiles: DjProfiles = {};
  if (raw && typeof raw === "object") {
    for (const [id, text] of Object.entries(raw)) {
      if (
        member(characters, id) &&
        typeof text === "string" &&
        text.trim() &&
        text.length <= limit &&
        djInput(text) === text
      )
        profiles[id] = text;
    }
  }
  return profiles;
}

/** Restore known fields independently so stale preferences do not remove other saved choices. */
export function parseDjSettings(raw: unknown): DjSettings {
  if (!raw || typeof raw !== "object") return defaultDjSettings;
  const value = raw as Partial<Record<keyof DjSettings, unknown>>;
  const character = member(characters, value.character)
    ? value.character
    : defaultDjSettings.character;
  return {
    character,
    profiles: readProfiles(value.profiles, profileLimit),
    instructions: readProfiles(value.instructions, instructionLimit),
    partner:
      member(characters, value.partner) && value.partner !== character ? value.partner : null,
    style: member(styles, value.style) ? value.style : defaultDjSettings.style,
    placement: member(placements, value.placement) ? value.placement : defaultDjSettings.placement,
    length: member(lengths, value.length) ? value.length : defaultDjSettings.length,
    cadence: member(cadences, value.cadence) ? value.cadence : defaultDjSettings.cadence,
    topics: Array.isArray(value.topics)
      ? [...new Set(value.topics.filter((topic) => member(topics, topic)))]
      : defaultDjSettings.topics,
  };
}
