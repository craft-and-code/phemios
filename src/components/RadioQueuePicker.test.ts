import { createRoot, createSignal, type ComponentProps } from "solid-js";
import { expect, it, vi } from "vitest";
import { RadioQueuePicker } from "./RadioQueuePicker";
import type { RadioQueuePickerView } from "./RadioQueuePickerView";
import { radioAccountKey, type RadioFavouriteOwner } from "../radio/account-favourites";

const fixture = vi.hoisted(() => ({
  preferences: vi.fn(),
  search: vi.fn(),
  view: vi.fn<(props: ComponentProps<typeof RadioQueuePickerView>) => void>(),
}));
vi.mock("../platform/desktop", () => ({
  requestAede: fixture.preferences,
  searchRadio: fixture.search,
}));
vi.mock("../radio/logo-provider", () => ({ loadRadioLogo: vi.fn() }));
vi.mock("./RadioQueuePickerView", () => ({ RadioQueuePickerView: fixture.view }));

it("shows the account's favourites on entry and after clearing a directory search", async () => {
  const session = {
    server: "https://demo.example",
    account: { id: "first", username: "listener", role: "user" },
  };
  const favourite = {
    uuid: "12345678-1234-1234-1234-123456789012",
    name: "Radio favorite",
    country: "France",
    tags: "rock",
    codec: "MP3",
    bitrate: 128,
  };
  fixture.preferences
    .mockResolvedValueOnce({
      values: { [radioAccountKey]: { version: 1, stations: [favourite] } },
    })
    .mockResolvedValueOnce({ values: {} });
  fixture.search.mockResolvedValue([
    {
      stationuuid: "12345678-1234-1234-1234-123456789013",
      name: "Jazz en direct",
      country: "France",
      tags: "jazz",
      codec: "MP3",
      bitrate: 192,
    },
  ]);
  const [owner, setOwner] = createSignal<RadioFavouriteOwner>({ source: "server", session });
  const dispose = createRoot((end) => {
    RadioQueuePicker({
      get owner() {
        return owner();
      },
      disabled: false,
      onAppend: async () => 1,
    });
    return end;
  });
  try {
    const view = fixture.view.mock.calls[0]![0];
    await vi.waitFor(() => expect(view.result?.stations).toEqual([favourite]));
    expect(view.favourites).toBe(true);
    expect(fixture.preferences).toHaveBeenCalledExactlyOnceWith(
      "/api/me/v1/preferences",
      {},
      "GET",
      null,
      "server",
      session,
    );
    expect(fixture.search).not.toHaveBeenCalled();

    view.onQuery("Jazz");
    view.onSearch();
    await vi.waitFor(() => expect(view.result?.stations[0]?.name).toBe("Jazz en direct"));
    expect(view.favourites).toBe(false);
    expect(fixture.search).toHaveBeenCalledExactlyOnceWith("Jazz", "", "", 0, true);

    view.onQuery("");
    expect(view.result).toEqual({ stations: [favourite], more: false });
    expect(view.favourites).toBe(true);
    setOwner({
      source: "local",
      session: { ...session, account: { ...session.account, id: "second" } },
    });
    expect(view.result?.stations).toEqual([]);
    await vi.waitFor(() => expect(view.favouritesLoading).toBe(false));
    expect(fixture.preferences).toHaveBeenLastCalledWith(
      "/api/me/v1/preferences",
      {},
      "GET",
      null,
      "local",
      owner().session,
    );
  } finally {
    dispose();
  }
});
