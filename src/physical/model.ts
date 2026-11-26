/** Wire vocabulary mirrors Aède; identity, grading and inventory accounting remain engine-owned. */
export const formats = {
  vinyl: "Vinyle",
  cassette: "K7",
  cd: "CD",
  sacd: "SACD",
  dvd: "DVD",
  bluray: "Blu-ray",
  minidisc: "MiniDisc",
  reel: "Bande magnétique",
  eight_track: "Cartouche 8 pistes",
  boxset: "Coffret",
  book: "Livre / livret",
  poster: "Poster",
  accessory: "Accessoire",
  other: "Autre",
} as const;
export const statuses = {
  owned: "Possédé",
  borrowed: "Emprunté",
  wanted: "À acquérir",
  for_sale: "À vendre",
  sold: "Vendu",
  gifted: "Offert",
  lost: "Perdu",
  archived: "Archivé",
} as const;
export const grades = ["", "M", "NM", "VG+", "VG", "G+", "G", "F", "P", "NA"] as const;
export interface Money {
  minor: number;
  currency: string;
}
export interface Condition {
  media: string;
  sleeve: string;
  case: string;
  booklet: string;
  defects: string;
  tested: boolean;
  inspected: string;
}
export interface Wear {
  edges: number;
  ring: number;
  creases: number;
  fading: number;
  scuffs: number;
}
export interface PhysicalItem {
  artist: string;
  title: string;
  format: keyof typeof formats;
  edition: string;
  barcode: string;
  year: number | null;
  label: string;
  catalogue_number: string;
  country: string;
  matrix: string;
  location: string;
  notes: string;
  tags: string[];
  status: keyof typeof statuses;
  parent: string | null;
  condition: Condition;
  wear: Wear;
  acquisition: {
    date: string;
    source: string;
    seller: string;
    paid: Money | null;
    shipping: Money | null;
  };
  expected: { label: string; quantity: number; present: number }[];
  details: Record<string, string>;
  musicbrainz: string | null;
  discogs: number | null;
  digital_reference: string | null;
  estimated: Money | null;
  asking: Money | null;
  sold: Money | null;
  sold_at: string;
}
export interface Loan {
  borrower: string;
  contact: string;
  started: string;
  due: string;
  returned: string | null;
  notes: string;
}
export interface Photo {
  id: string;
  kind: string;
  caption: string;
  extension: "jpg" | "png";
  source?: string | null;
  credit?: string;
}
export interface PhysicalRecord {
  owner: string;
  id: string;
  revision: number;
  created_at: number;
  updated_at: number;
  item: PhysicalItem;
  loans: Loan[];
  photos: Photo[];
}
export interface PhysicalPageData {
  items: PhysicalRecord[];
  total: number;
  offset: number;
  statistics: {
    copies: number;
    roots: number;
    loaned: number;
    incomplete: number;
    valued: number;
    values: Record<string, number>;
  };
}
export interface Candidate {
  id: string;
  title: string;
  artist: string;
  date: string | null;
  country: string | null;
  label: string | null;
  catalogue_number: string | null;
  formats: string[];
  source: string;
}
export interface PriceObservation {
  source: string;
  fetched_at: number;
  expires_at: number;
  kind: "lowest_asking_price";
  lowest_price: { currency: string; value: number } | null;
  num_for_sale: number | null;
  attribution: string;
}
export function newPhysicalItem(): PhysicalItem {
  return {
    artist: "",
    title: "",
    format: "cd",
    edition: "",
    barcode: "",
    year: null,
    label: "",
    catalogue_number: "",
    country: "",
    matrix: "",
    location: "",
    notes: "",
    tags: [],
    status: "owned",
    parent: null,
    condition: {
      media: "",
      sleeve: "",
      case: "",
      booklet: "",
      defects: "",
      tested: false,
      inspected: "",
    },
    wear: { edges: 0, ring: 0, creases: 0, fading: 0, scuffs: 0 },
    acquisition: { date: "", source: "", seller: "", paid: null, shipping: null },
    expected: [],
    details: {},
    musicbrainz: null,
    discogs: null,
    digital_reference: null,
    estimated: null,
    asking: null,
    sold: null,
    sold_at: "",
  };
}
/** Barcode input remains text so a scanner's leading zeroes survive. */
export function validBarcode(value: string) {
  return (
    [8, 12, 13, 14].includes(value.length) &&
    /^\d+$/.test(value) &&
    Array.from(value)
      .reverse()
      .reduce((sum, c, i) => sum + Number(c) * (i % 2 ? 3 : 1), 0) %
      10 ===
      0
  );
}
export function newPhysicalId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parsePhysicalRecord(raw: unknown): PhysicalRecord {
  const r = raw as PhysicalRecord;
  if (
    !r ||
    !/^[0-9a-f]{64}$/.test(r.id) ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 1 ||
    !r.item ||
    typeof r.item.title !== "string" ||
    typeof r.item.artist !== "string" ||
    !Object.hasOwn(formats, r.item.format) ||
    !Object.hasOwn(statuses, r.item.status) ||
    !r.item.condition ||
    !r.item.wear ||
    !r.item.acquisition ||
    !r.item.details ||
    !Array.isArray(r.item.tags) ||
    !Array.isArray(r.item.expected) ||
    !Array.isArray(r.loans) ||
    r.loans.length > 512 ||
    !Array.isArray(r.photos) ||
    r.photos.length > 20
  )
    throw Error("Collection physique Aède invalide.");
  const item = r.item;
  const validMoney = (m: Money | null) =>
    m === null ||
    (!!m && Number.isSafeInteger(m.minor) && m.minor >= 0 && /^[A-Z]{3}$/.test(m.currency));
  if (
    typeof r.owner !== "string" ||
    !Number.isSafeInteger(r.created_at) ||
    !Number.isSafeInteger(r.updated_at) ||
    typeof item.condition.tested !== "boolean" ||
    [
      item.edition,
      item.barcode,
      item.label,
      item.catalogue_number,
      item.country,
      item.matrix,
      item.location,
      item.notes,
      item.acquisition.date,
      item.acquisition.source,
      item.acquisition.seller,
      item.sold_at,
    ].some((v) => typeof v !== "string") ||
    item.tags.some((v) => typeof v !== "string") ||
    item.expected.some(
      (v) =>
        !v ||
        typeof v.label !== "string" ||
        !Number.isSafeInteger(v.quantity) ||
        !Number.isSafeInteger(v.present) ||
        v.quantity < 1 ||
        v.present < 0 ||
        v.present > v.quantity,
    ) ||
    [item.acquisition.paid, item.acquisition.shipping, item.estimated, item.asking, item.sold].some(
      (v) => !validMoney(v),
    ) ||
    Array.isArray(item.details) ||
    Object.values(item.details).some((v) => typeof v !== "string")
  )
    throw Error("Collection physique Aède invalide.");
  for (const key of ["media", "sleeve", "case", "booklet", "defects", "inspected"] as const)
    if (typeof r.item.condition[key] !== "string") throw Error("État physique Aède invalide.");
  for (const key of ["edges", "ring", "creases", "fading", "scuffs"] as const)
    if (!Number.isInteger(r.item.wear[key]) || r.item.wear[key] < 0 || r.item.wear[key] > 100)
      throw Error("Usure physique Aède invalide.");
  if (
    r.photos.some(
      (p) =>
        !p ||
        !/^[0-9a-f]{64}$/.test(p.id) ||
        !["jpg", "png"].includes(p.extension) ||
        typeof p.caption !== "string" ||
        typeof p.kind !== "string" ||
        (p.credit !== undefined && typeof p.credit !== "string") ||
        (p.source != null &&
          !/^https:\/\/coverartarchive\.org\/(?:release|release-group)\/[0-9a-f-]{36}$/.test(
            p.source,
          )),
    ) ||
    r.loans.some(
      (l) =>
        !l ||
        typeof l.borrower !== "string" ||
        typeof l.started !== "string" ||
        (l.returned !== null && typeof l.returned !== "string"),
    )
  )
    throw Error("Historique physique Aède invalide.");
  return r;
}
export function parsePhysicalPage(raw: unknown): PhysicalPageData {
  const p = raw as PhysicalPageData;
  if (
    !p ||
    !Array.isArray(p.items) ||
    p.items.length > 100 ||
    !Number.isSafeInteger(p.total) ||
    p.total < 0 ||
    !p.statistics ||
    !p.statistics.values ||
    typeof p.statistics.values !== "object" ||
    !Number.isSafeInteger(p.offset) ||
    p.offset < 0 ||
    [
      p.statistics.copies,
      p.statistics.roots,
      p.statistics.loaned,
      p.statistics.incomplete,
      p.statistics.valued,
    ].some((v) => !Number.isSafeInteger(v) || v < 0) ||
    Object.entries(p.statistics.values).some(
      ([currency, minor]) =>
        !/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(minor) || minor < 0,
    )
  )
    throw Error("Collection physique Aède invalide.");
  return { ...p, items: p.items.map(parsePhysicalRecord) };
}
export function moneyText(value: Money | null, language = "fr") {
  if (!value) return "—";
  const formatter = new Intl.NumberFormat(language, {
    style: "currency",
    currency: value.currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(value.minor / 10 ** digits);
}
export function moneyValue(value: Money | null) {
  if (!value) return "";
  const digits =
    new Intl.NumberFormat("en", { style: "currency", currency: value.currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  return (value.minor / 10 ** digits).toFixed(digits);
}
/** Parse decimal input exactly; an empty amount stays unknown. */
export function readMoney(value: string, currency: string): Money | null {
  if (!value.trim()) return null;
  const digits =
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const parts = value.replace(",", ".").split(".");
  if (
    parts.length > 2 ||
    !/^\d+$/.test(parts[0] ?? "") ||
    !/^\d*$/.test(parts[1] ?? "") ||
    (parts[1]?.length ?? 0) > digits
  )
    throw Error("Montant invalide pour cette devise.");
  const minor = Number(`${parts[0]}${(parts[1] ?? "").padEnd(digits, "0")}`);
  if (!Number.isSafeInteger(minor) || minor < 0) throw Error("Montant trop élevé.");
  return { minor, currency };
}
