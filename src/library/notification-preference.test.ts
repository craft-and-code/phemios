import { describe, expect, it } from "vitest";
import { createNotifications } from "./notifications";
import { notificationToastKey } from "./notification-preference";

function fixture(saved?: string) {
  const data = new Map<string, string>(saved === undefined ? [] : [[notificationToastKey, saved]]);
  let time = 1700000000000,
    failing = false;
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failing) throw Error("Quota");
      data.set(key, value);
    },
  };
  const open = () => {
    const center = createNotifications(storage, () => (time += 2000));
    center.activate("alice");
    return center;
  };
  return { data, open, fail: () => (failing = true) };
}
const saved = { kind: "info", title: "Settings", message: "Saved." } as const;
const refused = { kind: "error", title: "AirPlay", message: "Connection refused" } as const;

describe("confirmation toast preference", () => {
  it("shows confirmations until the user turns them off", () => {
    const center = fixture().open();
    center.publish(saved);
    expect(center.confirmationToasts()).toBe(true);
    expect(center.toasts()).toHaveLength(1);
  });

  it("keeps muted confirmations as read history while errors still appear", () => {
    const center = fixture().open();
    center.setConfirmationToasts(false);
    center.publish(saved);
    center.publish({ ...saved, kind: "success", message: "Copied." });
    expect(center.toasts()).toEqual([]);
    expect(center.entries()).toHaveLength(2);
    expect(center.unread()).toBe(0);
    const error = center.publish(refused);
    expect(center.toasts()).toEqual([error]);
    expect(center.unread()).toBe(1);
  });

  it("retires visible confirmations at once, but not a visible error", () => {
    const center = fixture().open();
    center.publish(saved);
    const error = center.publish(refused);
    center.setConfirmationToasts(false);
    expect(center.toasts()).toEqual([error]);
  });

  it("applies to every account on this device and survives restart", () => {
    const f = fixture();
    f.open().setConfirmationToasts(false);
    const restarted = f.open();
    restarted.activate("bob");
    restarted.publish(saved);
    expect(restarted.toasts()).toEqual([]);
    restarted.setConfirmationToasts(true);
    restarted.publish({ ...saved, message: "Saved again." });
    expect(restarted.toasts()).toHaveLength(1);
  });

  it("reports a failed write and keeps the acknowledged choice", () => {
    const f = fixture();
    const center = f.open();
    f.fail();
    center.setConfirmationToasts(false);
    expect(center.confirmationToasts()).toBe(true);
    expect(center.preferenceError()).not.toBe("");
  });

  it("reports an unreadable choice without overwriting it", () => {
    const f = fixture("maybe");
    const center = f.open();
    expect(center.confirmationToasts()).toBe(true);
    expect(center.preferenceError()).not.toBe("");
    expect(f.data.get(notificationToastKey)).toBe("maybe");
  });
});
