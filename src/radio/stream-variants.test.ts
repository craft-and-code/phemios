import { expect, it } from "vitest";
import { stationStreams, streamFamilyName } from "./stream-variants";
import type { Station } from "./directory";
const station: Station = {
  uuid: "one",
  name: "Example (MP3 128 kbps)",
  country: "France",
  countryCode: "FR",
  website: "https://radio.example.org/live",
  codec: "MP3",
  bitrate: 128,
  tags: "rock",
};
it("offers distinct announced formats and rates without merging namesakes, countries or programmes", () => {
  const variant = { ...station, uuid: "two", name: "Example [AAC 64k]", codec: "AAC", bitrate: 64 };
  expect(
    stationStreams(station, [
      variant,
      { ...variant, uuid: "duplicate" },
      { ...variant, uuid: "other", website: "https://other.example" },
      { ...variant, uuid: "country", countryCode: "CA" },
      { ...variant, uuid: "programme", name: "Example Jazz" },
    ]),
  ).toEqual([station, variant]);
  const { website: _website, ...withoutWebsite } = station;
  expect(stationStreams(withoutWebsite, [variant])).toHaveLength(1);
  const { countryCode: _countryCode, ...legacy } = station;
  expect(stationStreams(legacy, [variant])).toHaveLength(2);
  expect(streamFamilyName("Example (Classical)")).toBe("Example (Classical)");
});

it("recognizes unbracketed quality suffixes while retaining the programme identity", () => {
  expect(streamFamilyName("Example Main Mix (EU) 320k AAC")).toBe("Example Main Mix (EU)");
  expect(streamFamilyName("Example Main Mix FLAC+meta")).toBe("Example Main Mix");
  const selected = { ...station, name: "Example Main Mix 128 AAC" };
  const high = {
    ...selected,
    uuid: "high",
    name: "Example Main Mix FLAC",
    codec: "FLAC",
    bitrate: 1411,
    website: "http://www.radio.example.org/",
  };
  expect(
    stationStreams(selected, [high, { ...high, uuid: "rock", name: "Example Rock Mix FLAC" }]),
  ).toEqual([high, selected]);
});
