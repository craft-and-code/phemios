/** Fictional calendar documents; no account, live subscription URL or external resource is loaded. */
export const calendarDocument = (events: string, timezone = "") =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Fixture//Calendar//EN\r\n${timezone}${events}END:VCALENDAR\r\n`;
export const calendarEvent = (fields: string) => `BEGIN:VEVENT\r\n${fields}END:VEVENT\r\n`;
export const recurringCalendar = calendarDocument(
  [
    calendarEvent(
      "UID:one\r\nDTSTART:20261103T100000Z\r\nDTEND:20261103T110000Z\r\nRRULE:FREQ=DAILY;COUNT=4\r\nEXDATE:20261104T100000Z\r\nSUMMARY:Daily\r\n",
    ),
    calendarEvent(
      "UID:one\r\nRECURRENCE-ID:20261105T100000Z\r\nDTSTART:20261105T120000Z\r\nDTEND:20261105T130000Z\r\nSUMMARY:Moved\r\n",
    ),
    calendarEvent("UID:one\r\nRECURRENCE-ID:20261106T100000Z\r\nSTATUS:CANCELLED\r\n"),
  ].join(""),
);
