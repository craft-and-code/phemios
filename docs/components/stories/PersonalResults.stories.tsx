import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { PersonalResults } from "../../../src/components/PersonalResults";
import type { PersonalItem } from "../../../src/library/personal-items";

const artist: PersonalItem = {
  reference: "artist:one",
  kind: "artist",
  title: "Artiste conservé",
  metadata: "Jazz",
  rating: 3,
};
const album: PersonalItem = {
  reference: "release:one",
  kind: "album",
  title: "Album conservé",
  metadata: "2000",
  rating: 4,
};
const track: PersonalItem = {
  reference: "track:one",
  kind: "track",
  title: "Titre chargé",
  metadata: "Album conservé",
  rating: 5,
};
const meta = {
  title: "Library/PersonalResults",
  component: PersonalResults,
  args: {
    mode: "ratings",
    kind: "all",
    artists: [artist],
    albums: [album],
    tracks: [],
    tracksPending: true,
    tracksError: "",
    onRetry: () => {},
    artwork: () => undefined,
    actions: () => undefined,
  },
  render: (args) => {
    const [pending, setPending] = createSignal(true);
    const [failure, setFailure] = createSignal("");
    const [tracks, setTracks] = createSignal<PersonalItem[]>([]);
    return (
      <>
        <PersonalResults
          {...args}
          tracks={tracks()}
          tracksPending={pending()}
          tracksError={failure()}
          onRetry={() => setFailure("")}
          artwork={() => undefined}
          actions={(item) => <button type="button">Lire {item.title}</button>}
        />
        <button
          type="button"
          onClick={() => {
            setTracks([track]);
            setPending(false);
          }}
        >
          Recevoir les titres
        </button>
        <button
          type="button"
          onClick={() => {
            setTracks([]);
            setFailure("Lecture indisponible");
          }}
        >
          Simuler un échec
        </button>
      </>
    );
  },
} satisfies Meta<typeof PersonalResults>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RetainedArtistAndAlbumFocus: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const artistButton = c.getByRole("button", { name: "Lire Artiste conservé" });
    const albumButton = c.getByRole("button", { name: "Lire Album conservé" });
    for (const caption of ["Recevoir les titres", "Simuler un échec"]) {
      artistButton.focus();
      // Deliver a separate asynchronous result without moving the listener's keyboard focus.
      c.getByRole("button", { name: caption }).click();
      await Promise.resolve();
      expect(c.getByRole("button", { name: "Lire Artiste conservé" })).toBe(artistButton);
      expect(c.getByRole("button", { name: "Lire Album conservé" })).toBe(albumButton);
      expect(artistButton).toHaveFocus();
    }
    expect(c.getByText("Lecture indisponible")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Réessayer" })).toBeEnabled();
    canvasElement.dataset.personalResultsChecked = "passed";
  },
};
