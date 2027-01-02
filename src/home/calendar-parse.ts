import { t } from "../i18n";
import ICAL from "ical.js";
export interface CalendarEvent {
  id: string;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
}
export interface CalendarEvents {
  events: CalendarEvent[];
  partial: boolean;
}
type Time = InstanceType<typeof ICAL.Time>;
/** RFC 5545 parsing stays in a cancellable worker; only passive, bounded occurrences leave it. */
export function calendarEvents(text: string, now: number): CalendarEvents {
  if (text.length > 4 * 1024 * 1024 || !Number.isFinite(now))
    throw Error(t("Calendrier ICS invalide."));
  ICAL.TimezoneService.reset();
  const root = new ICAL.Component(ICAL.parse(text));
  if (root.name !== "vcalendar" || root.getFirstPropertyValue("version") !== "2.0")
    throw Error(t("Calendrier ICS invalide."));
  for (const zone of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(zone);
  const components = root.getAllSubcomponents("vevent");
  if (components.length > 10000) throw Error("Calendrier trop volumineux.");
  for (const component of components)
    for (const property of component.getAllProperties()) {
      const tzid = property.getParameter("tzid");
      if (typeof tzid === "string" && !ICAL.TimezoneService.has(tzid))
        throw Error(t("Fuseau ICS absent de l’abonnement."));
    }
  const until = now + 31 * 86400000,
    rows = new Map<string, CalendarEvent>();
  let steps = 0,
    partial = false;
  const cancelled = (event: InstanceType<typeof ICAL.Event>) =>
    String(event.component.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED";
  const put = (event: InstanceType<typeof ICAL.Event>, start: Time, end: Time, key: string) => {
    if (cancelled(event)) return;
    const from = start.toJSDate().getTime(),
      to = end.toJSDate().getTime();
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from)
      throw Error(t("Dates ICS invalides."));
    if (from >= until || to < now || (to === now && to > from)) return;
    rows.set(key, {
      id: key,
      title: String(event.summary || t("Événement")).slice(0, 1024),
      start: from,
      end: to,
      allDay: start.isDate,
      location: String(event.location || "").slice(0, 512),
    });
  };
  const masters = new Map<string, InstanceType<typeof ICAL.Component>>();
  const exceptionsByUid = new Map<string, InstanceType<typeof ICAL.Component>[]>();
  for (const component of components) {
    const uid = String(component.getFirstPropertyValue("uid") || "");
    if (!uid || uid.length > 1024) throw Error(t("Identité ICS invalide."));
    if (component.hasProperty("recurrence-id")) {
      const rows = exceptionsByUid.get(uid) ?? [];
      rows.push(component);
      exceptionsByUid.set(uid, rows);
      continue;
    }
    const known = masters.get(uid);
    if (
      !known ||
      Number(component.getFirstPropertyValue("sequence") || 0) >=
        Number(known.getFirstPropertyValue("sequence") || 0)
    )
      masters.set(uid, component);
  }
  if ([...exceptionsByUid.keys()].some((uid) => !masters.has(uid))) partial = true;
  for (const [uid, component] of masters) {
    const exceptions = exceptionsByUid.get(uid) ?? [];
    // Cancellations may omit DTSTART. ICAL.js still needs a non-rendered
    // date to resolve exception ranges; the recurrence identity supplies it.
    for (const exception of exceptions)
      if (
        String(exception.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED" &&
        !exception.hasProperty("dtstart")
      ) {
        const recurrence = exception.getFirstPropertyValue("recurrence-id");
        if (!(recurrence instanceof ICAL.Time)) throw Error(t("Annulation ICS invalide."));
        exception.addPropertyWithValue("dtstart", recurrence.clone());
      }
    const event = new ICAL.Event(component, { exceptions });
    if (cancelled(event)) continue;
    if (!component.hasProperty("dtstart")) throw Error("Date ICS absente.");
    if (!event.isRecurring()) {
      put(event, event.startDate, event.endDate, uid);
      continue;
    }
    const iterator = event.iterator();
    let occurrence: Time | undefined;
    while ((occurrence = iterator.next())) {
      // ponytail: bounded historical expansion; add library-supported seeking if real feeds exceed it.
      if (++steps > 20000) {
        partial = true;
        break;
      }
      if (occurrence.toJSDate().getTime() >= until) break;
      const detail = event.getOccurrenceDetails(occurrence);
      put(detail.item, detail.startDate, detail.endDate, uid + ":" + occurrence.toString());
    }
    for (const exception of exceptions) {
      const item = new ICAL.Event(exception);
      put(item, item.startDate, item.endDate, uid + ":" + item.recurrenceId.toString());
    }
    if (steps > 20000) break;
  }
  const events = [...rows.values()].sort(
    (a, b) => a.start - b.start || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  );
  return { events: events.slice(0, 100), partial: partial || events.length > 100 };
}
