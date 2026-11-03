import { expect, it } from "vitest";
import { calendarEvents } from "./calendar-parse";
import { calendarDocument, calendarEvent, recurringCalendar } from "./calendar-test-fixtures";
const now = Date.UTC(2026, 10, 3);
it("expands recurrence, EXDATE, moved instances and cancellation without duplicate events", () => {
  const result = calendarEvents(recurringCalendar, now);
  expect(result.partial).toBe(false);
  expect(result.events.map((e) => [e.title, e.start])).toEqual([
    ["Daily", Date.UTC(2026, 10, 3, 10)],
    ["Moved", Date.UTC(2026, 10, 5, 12)],
  ]);
});
it("retains all-day and local floating dates and never invents an absent timezone", () => {
  const allDay = calendarDocument(
    calendarEvent("UID:day\r\nDTSTART;VALUE=DATE:20261104\r\nSUMMARY:Day\r\n"),
  );
  expect(calendarEvents(allDay, now).events[0]?.allDay).toBe(true);
  const bad = calendarDocument(
    calendarEvent(
      "UID:missing-zone\r\nDTSTART;TZID=Unknown/Zone:20261104T120000\r\nSUMMARY:Unknown\r\n",
    ),
  );
  expect(() => calendarEvents(bad, now)).toThrow("Fuseau");
  const zone =
    "BEGIN:VTIMEZONE\r\nTZID:Fixture/OneHour\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0100\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n";
  const zoned = calendarDocument(
    calendarEvent("UID:zoned\r\nDTSTART;TZID=Fixture/OneHour:20261104T120000\r\nSUMMARY:Zoned\r\n"),
    zone,
  );
  expect(calendarEvents(zoned, now).events[0]?.start).toBe(Date.UTC(2026, 10, 4, 11));
});
it("makes exhausted recurrence budgets explicit and refuses malformed documents", () => {
  const dense = calendarDocument(
    calendarEvent(
      "UID:dense\r\nDTSTART:20260101T000000Z\r\nRRULE:FREQ=SECONDLY\r\nSUMMARY:Small interval\r\n",
    ),
  );
  expect(calendarEvents(dense, now)).toEqual({ events: [], partial: true });
  expect(() => calendarEvents("<html>not a calendar</html>", now)).toThrow();
});

it("honours cancellation of this and future occurrences even without DTSTART", () => {
  const text = calendarDocument(
    calendarEvent(
      "UID:future\r\nDTSTART:20261103T100000Z\r\nDTEND:20261103T110000Z\r\nRRULE:FREQ=DAILY;COUNT=5\r\nSUMMARY:Daily\r\n",
    ) +
      calendarEvent(
        "UID:future\r\nRECURRENCE-ID;RANGE=THISANDFUTURE:20261105T100000Z\r\nSTATUS:CANCELLED\r\n",
      ),
  );
  const result = calendarEvents(text, now);
  expect(result.events.map((row) => row.start)).toEqual([
    Date.UTC(2026, 10, 3, 10),
    Date.UTC(2026, 10, 4, 10),
  ]);
});
