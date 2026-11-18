export const homeAvatarInstruments = {
  "flying-v": "Guitare Flying V",
  drums: "Batterie",
  bass: "Basse",
  keys: "Clavier",
  sax: "Saxophone",
  trumpet: "Trompette",
  violin: "Violon",
  accordion: "Accordéon",
} as const;

export type HomeAvatarInstrument = keyof typeof homeAvatarInstruments;

export function isHomeAvatarInstrument(value: unknown): value is HomeAvatarInstrument {
  return typeof value === "string" && Object.hasOwn(homeAvatarInstruments, value);
}
