import { afterEach, expect, it } from "vitest";
import { changeLanguage, t } from "../i18n";
import english from "../i18n/en.json";
import { issueLabels, parseDoctor, severityLabels } from "./doctor";
import { doctorIssueAdvice, doctorMessages } from "./doctor-advice";

afterEach(() => changeLanguage("fr"));

const issue = {
  type: "missing_title",
  label: "Missing title",
  severity: "warning",
  detail: "Missing title in tags",
  files: ["music/01.flac"],
  file_count: 1,
  files_truncated: false,
  subjects: [{ kind: "track", reference: "track:one", name: "One" }],
  facts: { shown_as: "01" },
};
const report = () => ({
  total: 1,
  offset: 0,
  limit: 50,
  scanned_at: 123,
  items: [issue],
  summary: { error: 0, warning: 1, info: 0 },
  unverified_files: 2,
  pending_analyses: 3,
});
it("retains actual findings and bounded file previews without inventing repairs", () => {
  expect(parseDoctor(report(), 0).items[0]).toEqual(issue);
  const files = Array.from({ length: 20 }, (_, i) => `music/${i}.flac`);
  expect(
    parseDoctor(
      { ...report(), items: [{ ...issue, files, file_count: 25, files_truncated: true }] },
      0,
    ).items[0]?.file_count,
  ).toBe(25);
});
it("describes a matching acoustic fingerprint without claiming exact audio equality", () => {
  const evidence = {
    ...issue,
    type: "same_audio",
    label: "the same audio",
    detail: "2 files are the same recording (379.1 kB recoverable)",
  };
  const match = parseDoctor({ ...report(), items: [evidence] }, 0).items[0]!;
  expect(t(issueLabels.same_audio!)).toBe("Empreinte acoustique concordante");
  expect(doctorIssueAdvice(match)).toContain("avant de conclure à un doublon");
  changeLanguage("en");
  expect(t(issueLabels.same_audio!)).toBe("Matching acoustic fingerprint");
  expect(doctorIssueAdvice(match)).toContain("before treating them as duplicates");
  expect(match.detail).toContain("379.1 kB recoverable");
});
it("rejects incomplete pages, summaries and dishonest file previews", () => {
  expect(() => parseDoctor({ ...report(), items: [] }, 0)).toThrow();
  expect(() => parseDoctor(report(), 50)).toThrow();
  expect(() =>
    parseDoctor({ ...report(), summary: { error: 0, warning: 2, info: 0 } }, 0),
  ).toThrow();
  expect(() => parseDoctor({ ...report(), items: [{ ...issue, file_count: 2 }] }, 0)).toThrow();
  expect(() => parseDoctor({ ...report(), items: [{ ...issue, severity: "fatal" }] }, 0)).toThrow();
});

it("accepts findings from an engine without subjects or facts", () => {
  const { subjects: _subjects, facts: _facts, ...older } = issue;
  expect(parseDoctor({ ...report(), items: [older] }, 0).items[0]).toMatchObject({
    subjects: [],
    facts: {},
  });
});
it("refuses a subject that would open another kind of page", () => {
  for (const subjects of [
    [{ kind: "track", reference: "artist:one", name: "One" }],
    [{ kind: "work", reference: "work:one", name: "One" }],
    [null],
    "track:one",
  ])
    expect(() => parseDoctor({ ...report(), items: [{ ...issue, subjects }] }, 0)).toThrow();
  expect(() =>
    parseDoctor({ ...report(), items: [{ ...issue, facts: { year: 1 } }] }, 0),
  ).toThrow();
});

const finding = (type: string, facts: Record<string, string> = {}, severity = "warning") =>
  parseDoctor(
    {
      ...report(),
      summary: { error: 0, warning: 0, info: 0, [severity]: 1 },
      items: [{ ...issue, type, severity, facts }],
    },
    0,
  ).items[0]!;

it("says what to do in the interface language instead of showing engine text", () => {
  changeLanguage("en");
  for (const type of Object.keys(issueLabels)) {
    const text = doctorIssueAdvice(finding(type));
    expect(text, type).not.toBe(issue.detail);
    expect(text, type).not.toContain("technical detail");
    expect(text, type).not.toContain("aede ");
  }
  expect(doctorIssueAdvice(finding("missing_title"))).toContain("Tag editor");
  expect(doctorIssueAdvice(finding("missing_title", {}, "info"))).toContain("That is common");
  expect(doctorIssueAdvice(finding("invented_kind"))).toContain("technical detail");
});
it("quotes the values of a finding when Aède supplies them", () => {
  changeLanguage("en");
  expect(
    doctorIssueAdvice(finding("incomplete_album", { disc: "2", missing_tracks: "3, 4" })),
  ).toBe(
    "Disc 2: tracks missing according to the numbering: 3, 4. Ignore this if you keep only a selection.",
  );
  expect(doctorIssueAdvice(finding("incomplete_album", { missing_discs: "3" }))).toContain(
    "Discs missing according to the numbering: 3.",
  );
  expect(doctorIssueAdvice(finding("suspicious_year", { year: "1006" }))).toContain("1006");
  expect(doctorIssueAdvice(finding("duplicate_track", { tracks: "12" }))).toContain(": 12.");
  expect(
    doctorIssueAdvice(
      finding("source_disagrees", {
        source: "musicbrainz",
        field: "first release date",
        value: "1975",
        local_value: "1992",
      }),
    ),
  ).toBe(
    "MusicBrainz and your tags disagree (first release): “1975” online, “1992” in your tags. Your tags are kept.",
  );
});
it("has an English entry for every label and sentence", () => {
  for (const message of [
    ...doctorMessages,
    ...Object.values(issueLabels),
    ...Object.values(severityLabels),
  ])
    expect(Object.hasOwn(english, message), message).toBe(true);
});
