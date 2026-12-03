import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import type { HomeMediaItem } from "../../../src/components/home-dashboard/types";
import {
  homeDataFromStatistics,
  homeSummaryWithAccountFavourites,
  parseHomeStatistics,
} from "../../../src/home/projection";
import { homeStatisticsFixture } from "../../../src/home/projection-test-fixtures";
import globalCss from "../../../src/styles.css?inline";
import { Suspense, createMemo, createSignal } from "solid-js";
import { createJSXDecorator, type Meta, type StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, fireEvent, waitFor } from "storybook/test";
import { HomeDashboardView } from "../../../src/components/HomeDashboardView";
import { homeData, homeItems, homeLayout } from "../fixtures/home-dashboard";
import type { PlaybackAlarm } from "../../../src/library/alarm-model";
import type { HomeAvatarInstrument } from "../../../src/home/avatar-instruments";
const meta = {
  title: "Home/Dashboard",
  component: HomeDashboardView,
  args: {
    identity: "fictional-owner",
    profile: { name: "Camille", subtitle: "Votre bibliothèque personnelle" },
    layout: homeLayout,
    limits: { albums: 10, tracks: 5, artists: 5 },
    data: homeData,
    clockNow: Date.UTC(2026, 10, 3, 13, 24),
    onLayoutChange: () => {},
    onLimitsChange: () => {},
    onOpen: () => {},
    onPlay: () => {},
    onAvatarFile: () => {},
    onAvatarUrl: () => true,
    onAvatarInstrument: () => true,
    onAvatarClear: () => true,
    onWeatherConfigure: () => {},
    onWeatherLocate: () => {},
    onAlarmCreate: () => {},
    alarms: { items: [], error: "", available: true, onRemove: async () => true },
  },
  render: (args) => {
    const [layout, setLayout] = createSignal(args.layout),
      [limits, setLimits] = createSignal(args.limits),
      [intent, setIntent] = createSignal(""),
      [instrument, setInstrument] = createSignal<HomeAvatarInstrument | undefined>(
        args.profile.avatarInstrument,
      ),
      [identity, setIdentity] = createSignal(args.identity);
    return (
      <>
        <HomeDashboardView
          {...args}
          identity={identity()}
          profile={{ ...args.profile, avatarInstrument: instrument() }}
          layout={layout()}
          limits={limits()}
          onLayoutChange={setLayout}
          onLimitsChange={setLimits}
          onOpen={(item) => setIntent(`open:${item.id}`)}
          onPlay={(item) => setIntent(`play:${item.id}`)}
          onAvatarFile={(file) => setIntent(`file:${file.name}`)}
          onAvatarUrl={(url) => {
            setIntent(`url:${url}`);
            setInstrument(undefined);
            return true;
          }}
          onAvatarInstrument={(value) => {
            setInstrument(value);
            return true;
          }}
          onAvatarClear={() => {
            setInstrument(undefined);
            setIntent("clear");
            return true;
          }}
          onWeatherConfigure={() => setIntent("weather")}
          onWeatherLocate={() => setIntent("locate")}
          onAlarmCreate={() => setIntent("alarm")}
        />
        <output class="component-readout" aria-label="Action demandée">
          {intent()}
        </output>
        <button type="button" onClick={() => setIdentity({})}>
          Changer de compte de démonstration
        </button>
      </>
    );
  },
} satisfies Meta<typeof HomeDashboardView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const cards = [...canvasElement.querySelectorAll<HTMLElement>(".home-dashboard-grid > li")];
    expect(cards.slice(0, 9).map((row) => row.dataset.homeWidget)).toEqual([
      "profile",
      "clock",
      "weather",
      "events",
      "lastAlbum",
      "completedAlbums",
      "listeningTime",
      "weeklyListening",
      "personalSummary",
    ]);
    expect(cards.slice(-8).map((row) => row.dataset.homeWidget)).toEqual([
      "topArtists",
      "topAlbums",
      "topTracks",
      "genres",
      "radios",
      "podcasts",
      "concerts",
      "achievements",
    ]);
    const ranks = cards
      .filter((row) => ["topArtists", "topAlbums", "topTracks"].includes(row.dataset.homeWidget!))
      .map((row) => row.getBoundingClientRect());
    expect(
      Math.max(...ranks.map((row) => row.height)) - Math.min(...ranks.map((row) => row.height)),
    ).toBeLessThan(1);
    const albums = canvasElement.querySelector<HTMLElement>(
      ".home-widget-topAlbums .home-media-list",
    )!;
    expect(albums.scrollHeight - albums.clientHeight).toBeLessThan(1);
    const summary = canvasElement.querySelector<HTMLElement>(".home-widget-personalSummary")!;
    const weekly = canvasElement.querySelector<HTMLElement>(".home-widget-weeklyListening")!;
    expect(weekly.getBoundingClientRect().bottom).toBeLessThan(summary.getBoundingClientRect().top);
    const grid = canvasElement.querySelector<HTMLElement>(".home-dashboard-grid")!;
    expect(
      Math.abs(summary.getBoundingClientRect().width - grid.getBoundingClientRect().width),
    ).toBeLessThan(1);
    expect(summary.querySelector(".stat-tiles")).not.toBeNull();
    const collection = within(summary);
    expect(collection.getByText("Artistes favoris").parentElement).toHaveTextContent("8");
    expect(collection.getByText("Radios favorites").parentElement).toHaveTextContent("4");
    const completed = canvasElement.querySelector<HTMLElement>(
      ".home-widget-completedAlbums .home-widget-content",
    )!;
    const completedRows = [...completed.querySelectorAll(".home-media-list > li")];
    expect(completedRows).toHaveLength(3);
    expect(completed.scrollHeight).toBeLessThanOrEqual(completed.clientHeight);
    expect(completedRows.at(-1)!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      completed.getBoundingClientRect().bottom,
    );
    const profile = canvasElement.querySelector(".home-profile")!;
    const profileParts = [
      profile.querySelector(".home-profile-main")!,
      profile.querySelector(".home-listen-later")!,
      profile.querySelector(".home-daily-quote")!,
    ];
    expect(profileParts.every(Boolean)).toBe(true);
    expect(
      profileParts[0]!.compareDocumentPosition(profileParts[1]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      profileParts[1]!.compareDocumentPosition(profileParts[2]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(profileParts[1] as HTMLElement).getByText(
        "Ajoutez des artistes, albums ou pistes avec l’icône « À écouter plus tard » des pochettes.",
      ),
    ).toBeVisible();
    expect(canvasElement.querySelectorAll(".home-weather-forecast > div")).toHaveLength(7);
    const weatherButtons = [
      ...canvasElement.querySelectorAll<HTMLElement>(".home-weather-actions button"),
    ];
    expect(
      Math.abs(
        weatherButtons[0]!.getBoundingClientRect().top -
          weatherButtons[1]!.getBoundingClientRect().top,
      ),
    ).toBeLessThan(1);
    for (const button of weatherButtons) {
      const icon = button.querySelector("svg")!.getBoundingClientRect();
      const label = button.querySelector("span")!.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      expect(Math.abs(icon.left + label.right - box.left - box.right)).toBeLessThan(2);
      expect(Math.abs(icon.top + icon.bottom - label.top - label.bottom)).toBeLessThan(2);
    }
    expect(weatherButtons.every((button) => button.getBoundingClientRect().height >= 40)).toBe(
      true,
    );
    expect(weatherButtons.every((button) => button.scrollWidth - button.clientWidth < 2)).toBe(
      true,
    );
    for (const list of canvasElement.querySelectorAll<HTMLElement>(".home-media-list")) {
      expect(list.scrollWidth - list.clientWidth).toBeLessThan(2);
      expect(parseFloat(getComputedStyle(list).paddingRight)).toBeGreaterThanOrEqual(10);
    }
    const c = within(canvasElement);
    expect(c.getByRole("region", { name: "Calendrier" })).toBeVisible();
    expect(canvasElement.querySelector('.home-calendar [aria-current="date"]')).toHaveTextContent(
      "3",
    );
    const calendarHeight = canvasElement
      .querySelector(".home-calendar")!
      .getBoundingClientRect().height;
    expect(c.getByRole("button", { name: "Aujourd’hui" })).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Mois suivant" }));
    expect(c.getByRole("button", { name: "Aujourd’hui" })).not.toBeDisabled();
    expect(
      Math.abs(
        canvasElement.querySelector(".home-calendar")!.getBoundingClientRect().height -
          calendarHeight,
      ),
    ).toBeLessThan(1);
    expect(c.getByRole("button", { name: /décembre 2026/ })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Aujourd’hui" }));
    expect(c.getByRole("button", { name: /novembre 2026/ })).toBeVisible();
    expect(canvasElement.querySelector(".home-daily-quote a")?.getAttribute("href")).toMatch(
      /^https:\/\/fr.wikisource.org\//,
    );
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const Customize: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Personnaliser" }));
    expect(c.queryAllByRole("checkbox")).toHaveLength(0);
    expect(c.queryByRole("button", { name: /^Monter / })).toBeNull();
    expect(c.queryByRole("button", { name: /^Descendre / })).toBeNull();
    const grip = c.getByRole("button", { name: "Déplacer Mon espace" });
    grip.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(
      canvasElement.querySelector(".home-dashboard-grid > li")?.getAttribute("data-home-widget"),
    ).toBe("clock");
    expect(document.activeElement).toBe(grip);
    await userEvent.click(c.getByRole("button", { name: "Masquer Horloge" }));
    expect(canvasElement.querySelector(".home-widget-clock")).toHaveClass("home-widget-hidden");
    expect(canvasElement.querySelector(".home-widget-clock .home-clock")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Afficher Horloge" }));
    expect(canvasElement.querySelector(".home-widget-clock")).not.toHaveClass("home-widget-hidden");
    const albumsLimit = c.getByRole("combobox", { name: "Nombre d’albums affichés" });
    albumsLimit.scrollIntoView({ block: "center" });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await userEvent.click(albumsLimit);
    await userEvent.click(await within(document.body).findByRole("option", { name: "Top 25" }));
    expect(
      canvasElement.querySelectorAll(".home-widget-topAlbums .home-media-list > li"),
    ).toHaveLength(25);
    for (const eye of c.getAllByRole("button", { name: /^Masquer / })) await userEvent.click(eye);
    expect(canvasElement.querySelectorAll(".home-widget-hidden")).toHaveLength(homeLayout.length);
    await userEvent.click(c.getByRole("button", { name: "Personnaliser" }));
    expect(canvasElement.querySelectorAll(".home-dashboard-grid > li")).toHaveLength(0);
    expect(c.getByText("Votre accueil est prêt à composer")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Personnaliser" }));
    await userEvent.click(c.getByRole("button", { name: "Afficher Mon espace" }));
    await userEvent.click(c.getByRole("button", { name: "Personnaliser" }));
    expect(canvasElement.querySelectorAll(".home-dashboard-grid > li")).toHaveLength(1);
    expect(canvasElement.querySelector(".home-widget-profile")).not.toBeNull();
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const AvatarIntent: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    const initial = canvasElement
      .querySelector(".home-widget-profile")!
      .getBoundingClientRect().height;
    await userEvent.click(c.getByRole("button", { name: "Modifier ma photo de profil" }));
    const dialog = body.getByRole("dialog", { name: "Photo de profil" });
    expect(dialog.matches(":modal")).toBe(true);
    expect(
      within(dialog).getByText(
        "PNG, JPEG ou WebP · 16 Mio maximum. La photo est réduite automatiquement.",
      ),
    ).toBeVisible();
    expect(dialog.contains(document.activeElement)).toBe(true);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(body.queryByRole("dialog", { name: "Photo de profil" })).toBeNull();
    expect(c.getByRole("button", { name: "Modifier ma photo de profil" })).toHaveFocus();
    await userEvent.click(c.getByRole("button", { name: "Modifier ma photo de profil" }));
    expect(
      canvasElement.querySelector(".home-widget-profile")!.getBoundingClientRect().height,
    ).toBe(initial);
    const address = body.getByRole("textbox", { name: "Adresse de l’image" });
    await userEvent.type(address, "http://images.example/avatar.png");
    await userEvent.click(body.getByRole("button", { name: "Utiliser cette image" }));
    expect(dialog).toHaveAttribute("open");
    expect(address).toBeInvalid();
    expect(address).toHaveFocus();
    await userEvent.clear(address);
    await userEvent.type(address, "https://images.example/avatar.png");
    await userEvent.click(body.getByRole("button", { name: "Utiliser cette image" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent(
      "url:https://images.example/avatar.png",
    );
    await userEvent.click(c.getByRole("button", { name: "Modifier ma photo de profil" }));
    await userEvent.click(body.getByRole("button", { name: "Choisir sur mon appareil" }));
    await userEvent.upload(
      body.getByLabelText("Choisir une photo sur mon appareil"),
      new File([new Uint8Array([1, 2, 3])], "portrait.png", { type: "image/png" }),
    );
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("file:portrait.png");
    await userEvent.click(c.getByRole("button", { name: "Modifier ma photo de profil" }));
    await userEvent.type(
      body.getByRole("textbox", { name: "Adresse de l’image" }),
      "https://images.example/old.png",
    );
    fireEvent.click(c.getByRole("button", { name: "Changer de compte de démonstration" }));
    expect(body.queryByRole("textbox", { name: "Adresse de l’image" })).toBeNull();
    await userEvent.upload(
      body.getByLabelText("Choisir une photo sur mon appareil"),
      new File([new Uint8Array([4])], "old-owner.png", { type: "image/png" }),
    );
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("file:portrait.png");
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const AvatarValidationRecovery: Story = {
  args: {
    profile: {
      name: "Camille",
      avatarUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XvkQAAAAASUVORK5CYII=",
    },
    layout: [{ id: "profile", visible: true }],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement),
      body = within(document.body),
      trigger = canvas.getByRole("button", { name: "Modifier ma photo de profil" });
    for (const replacement of [false, true]) {
      await userEvent.click(trigger);
      const address = body.getByRole("textbox", { name: "Adresse de l’image" });
      await userEvent.clear(address);
      await userEvent.type(address, "http://images.example/rejected.png");
      await userEvent.click(body.getByRole("button", { name: "Utiliser cette image" }));
      expect(address).toBeInvalid();
      if (replacement)
        fireEvent.click(canvas.getByRole("button", { name: "Changer de compte de démonstration" }));
      else await userEvent.click(body.getByRole("button", { name: "Fermer" }));
      expect(body.queryByRole("dialog", { name: "Photo de profil" })).toBeNull();
      await userEvent.click(trigger);
      const restored = body.getByRole("textbox", { name: "Adresse de l’image" });
      expect(restored).toHaveValue(args.profile.avatarUrl);
      expect(restored).toBeValid();
      await userEvent.click(body.getByRole("button", { name: "Utiliser cette image" }));
      expect(body.queryByRole("dialog", { name: "Photo de profil" })).toBeNull();
      expect(canvas.getByLabelText("Action demandée")).toHaveTextContent(
        `url:${args.profile.avatarUrl}`,
      );
    }
    canvasElement.dataset.avatarValidationRecoveryChecked = "passed";
  },
};
export const InstrumentMedallions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Modifier ma photo de profil" });
    await userEvent.click(trigger);
    const dialog = within(document.body).getByRole("dialog", { name: "Photo de profil" });
    const editor = within(dialog);
    const choices = within(editor.getByRole("group", { name: "Instruments" }));
    const medallions = choices.getAllByRole("button");
    const rows = medallions.map((element) => element.getBoundingClientRect());
    expect(rows).toHaveLength(8);
    expect(rows.slice(0, 4).every((rect) => rect.top === rows[0]?.top)).toBe(true);
    expect(rows.slice(4).every((rect) => rect.top === rows[4]?.top)).toBe(true);
    expect(rows[4]!.top).toBeGreaterThanOrEqual(rows[0]!.bottom);
    expect(rows[7]!.bottom).toBeLessThan(
      editor.getByRole("button", { name: "Choisir sur mon appareil" }).getBoundingClientRect().top,
    );
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);

    const sax = choices.getByRole("button", { name: "Saxophone", pressed: false });
    sax.focus();
    await userEvent.keyboard("{Enter}");
    expect(trigger).toHaveFocus();
    expect(trigger.querySelector(".instrument-avatar")).not.toBeNull();
    await userEvent.click(trigger);
    expect(choices.getByRole("button", { name: "Saxophone", pressed: true })).toBeVisible();
    await userEvent.click(editor.getByRole("button", { name: "Retirer le médaillon" }));
    expect(trigger.querySelector(".instrument-avatar")).toBeNull();

    await userEvent.click(trigger);
    await userEvent.click(choices.getByRole("button", { name: "Violon" }));
    await userEvent.click(trigger);
    expect(choices.getByRole("button", { name: "Violon", pressed: true })).toBeVisible();
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const UnknownHistory: Story = {
  args: {
    data: {
      ...homeData,
      listeningTime: {
        status: "unavailable",
        message: "Durée antérieure au suivi inconnue.",
        incomplete: "La durée complète depuis la création du compte est inconnue.",
      },
      completedAlbums: {
        status: "unavailable",
        message: "Validation des albums indisponible sur ce moteur.",
      },
      radios: { status: "unavailable", message: "Aucune mesure avant le début du suivi radio." },
      podcasts: { status: "loading" },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Durée antérieure au suivi inconnue.")).toBeVisible();
    expect(c.queryByText("128 h 42")).toBeNull();
    const note = c.getByText("La durée complète depuis la création du compte est inconnue.");
    expect(getComputedStyle(note).borderTopStyle).toBe("dashed");
    expect(canvasElement.querySelectorAll(".home-chart-unknown")).toHaveLength(1);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
const quietWeek = ["Sam.", "Dim.", "Lun.", "Mar.", "Mer.", "Jeu.", "Ven."].map((label) => ({
  label,
  amount: 0,
  valueLabel: "0 h 0 min",
}));
const weeklyOnly = homeLayout.map((row) => ({ ...row, visible: row.id === "weeklyListening" }));
export const NoListening: Story = {
  args: {
    layout: weeklyOnly,
    data: { ...homeData, weeklyListening: { status: "ready", value: quietWeek } },
  },
  play: async ({ canvasElement }) => {
    const chart = within(canvasElement).getByRole("list", {
      name: "Écoute des sept derniers jours",
    });
    expect(within(chart).getAllByRole("listitem")).toHaveLength(7);
    for (const day of within(chart).getAllByRole("listitem")) {
      expect(day).toHaveAccessibleName(/0 h 0 min/);
      const bar = day.querySelector<HTMLElement>(".home-chart-bar")!;
      expect(getComputedStyle(bar).backgroundImage).toContain("repeating-linear-gradient");
      expect(bar.getBoundingClientRect().height).toBeGreaterThan(100);
      expect(bar.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        chart.getBoundingClientRect().left,
      );
      expect(bar.getBoundingClientRect().right).toBeLessThanOrEqual(
        chart.getBoundingClientRect().right,
      );
    }
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const UnknownLatestDay: Story = {
  args: {
    layout: weeklyOnly,
    data: {
      ...homeData,
      weeklyListening: {
        status: "ready",
        value: [...quietWeek.slice(0, 6), { label: "Ven." }],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const day = within(canvasElement).getByRole("listitem", { name: "Ven. · Durée inconnue" });
    expect(day).toHaveTextContent("—");
    const bar = day.querySelector<HTMLElement>(".home-chart-bar")!;
    expect(getComputedStyle(bar).backgroundImage).toContain("repeating-linear-gradient");
    expect(bar.getBoundingClientRect().height).toBeGreaterThan(100);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
const briefWeek = homeStatisticsFixture("local");
briefWeek.daily = briefWeek.daily.map((day, index) => ({
  ...day,
  native_ms: index === 6 ? 15000 : 0,
  native_visits: index === 6 ? 1 : 0,
}));
export const ShortListening: Story = {
  args: {
    layout: weeklyOnly,
    data: homeDataFromStatistics(parseHomeStatistics(briefWeek, "local")),
  },
  play: async ({ canvasElement }) => {
    const days = within(canvasElement).getAllByRole("listitem");
    const day = days.at(-1)!;
    expect(day).toHaveTextContent("< 1 min");
    const bar = day.querySelector<HTMLElement>(".home-chart-bar")!;
    expect(getComputedStyle(bar).backgroundImage).toBe("none");
    expect(bar.getBoundingClientRect().height).toBeGreaterThan(0);
    expect(bar.getBoundingClientRect().height).toBeLessThan(40);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const Rain: Story = {
  args: {
    layout: homeLayout.map((row) => ({
      ...row,
      visible: row.id === "weather" || row.id === "clock",
    })),
    data: {
      ...homeData,
      weather: {
        status: "ready",
        value: {
          location: "Ville de démonstration",
          temperature: "12 °C",
          description: "Pluie",
          kind: "rain",
        },
      },
    },
  },
};
export const Snow: Story = {
  args: {
    ...Rain.args,
    data: {
      ...homeData,
      weather: {
        status: "ready",
        value: {
          location: "Ville de démonstration",
          temperature: "−2 °C",
          description: "Neige",
          kind: "snow",
        },
      },
    },
  },
};

export const PreparedIntents: Story = {
  args: {
    data: {
      ...homeData,
      radios: { status: "ready", value: [{ ...homeData.radios.value![0]!, playable: false }] },
      podcasts: { status: "ready", value: [{ ...homeData.podcasts.value![0]!, playable: false }] },
    },
    artwork: () => undefined,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelector(".home-widget-radios .home-media-play")).toBeNull();
    expect(canvasElement.querySelector(".home-widget-podcasts .home-media-play")).toBeNull();
    expect(
      canvasElement.querySelector(".home-widget-topAlbums .home-media-art img"),
    ).not.toBeNull();
    await userEvent.click(canvasElement.querySelector(".home-widget-radios .home-media-open")!);
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("open:radio:one");
    await userEvent.click(c.getByRole("button", { name: "Lire Album 1" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("play:release:0");
    await userEvent.click(c.getByRole("button", { name: "Choisir une ville" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("weather");
    await userEvent.click(c.getByRole("button", { name: "Ma position" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("locate");
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const LiveClockScroll: Story = {
  args: { holidayCountry: "FR" },
  render: (args) => {
    const [now, setNow] = createSignal(Date.UTC(2026, 10, 3, 13, 24));
    return (
      <>
        <Suspense fallback={<div data-calendar-suspended />}>
          <HomeDashboardView {...args} clockNow={now()} />
        </Suspense>
        <button type="button" data-clock-tick onClick={() => setNow((v) => v + 1000)}>
          Avancer l’horloge de démonstration
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const calendar = canvasElement.querySelector<HTMLElement>(".home-calendar")!;
    const cell = calendar.querySelector('time[aria-current="date"]')!;
    const cells = [...calendar.querySelectorAll("time")];
    window.scrollTo({
      top: Math.max(0, calendar.getBoundingClientRect().top + window.scrollY + 80),
      behavior: "instant",
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const top = window.scrollY;
    canvasElement.querySelector<HTMLButtonElement>("[data-clock-tick]")!.click();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const controls = within(calendar);
    for (const name of ["Mois suivant", "Mois suivant", "Mois précédent", "Aujourd’hui"]) {
      const button = controls.getByRole("button", { name });
      button.click();
      expect(canvasElement.querySelector("[data-calendar-suspended]")).toBeNull();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(Math.abs(window.scrollY - top)).toBeLessThan(1);
      expect(calendar.querySelector("time")).toBe(cells[0]);
    }
    expect(cell.isConnected).toBe(true);
    expect(
      [...calendar.querySelectorAll("time")].every((node, index) => node === cells[index]),
    ).toBe(true);
    expect(Math.abs(window.scrollY - top)).toBeLessThan(1);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ForecastFitsExistingWidget: Story = {
  render: (args) => {
    const [days, setDays] = createSignal(3);
    const weather = homeData.weather.value!;
    return (
      <>
        <HomeDashboardView
          {...args}
          data={{
            ...args.data,
            weather: {
              status: "ready",
              value: { ...weather, forecast: weather.forecast!.slice(0, days()) },
            },
          }}
        />
        <button type="button" data-forecast-expand onClick={() => setDays(7)}>
          Afficher sept jours de démonstration
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const card = canvasElement.querySelector(".home-widget-weather")!;
    const before = card.getBoundingClientRect();
    canvasElement.querySelector<HTMLButtonElement>("[data-forecast-expand]")!.click();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const after = card.getBoundingClientRect();
    expect(canvasElement.querySelectorAll(".home-weather-forecast > div")).toHaveLength(7);
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
    expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    for (const day of canvasElement.querySelectorAll<HTMLElement>(".home-weather-forecast > div"))
      expect(day.scrollWidth - day.clientWidth).toBeLessThan(1);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ListeningDetails: Story = {
  args: {
    data: {
      ...homeData,
      listenLater: {
        status: "ready",
        value: [
          {
            id: "release:later",
            kind: "album",
            title: "À découvrir",
            subtitle: "Deux pistes restantes",
          },
        ],
      },
      lastCompilation: {
        status: "ready",
        value: { id: "release:compilation", kind: "album", title: "Une autre collection" },
      },
      listeningTime: {
        status: "ready",
        value: {
          value: "128 h 42",
          detail: "Durée enregistrée",
          secondary: { label: "Écoute de la veille", value: "1 h 12", detail: "Minimum connu" },
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const dividers = canvasElement.querySelectorAll(
      ".home-daily-quote, .home-calendar, .home-weather-forecast, .home-latest-compilation, .home-secondary-metric",
    );
    expect(dividers).toHaveLength(5);
    for (const divider of dividers) {
      const style = getComputedStyle(divider);
      expect(style.borderTopStyle).toBe("dashed");
      expect(style.borderTopWidth).toBe("1px");
      expect(style.borderTopColor).not.toBe(
        getComputedStyle(divider.closest(".home-widget")!).borderTopColor,
      );
    }
    const canvas = within(canvasElement);
    expect(
      within(canvas.getByRole("region", { name: "À écouter plus tard" })).getByText("À découvrir"),
    ).toBeVisible();
    expect(canvas.getByText("Une autre collection")).toBeVisible();
    expect(canvas.getByText("1 h 12")).toBeVisible();
    const latest = canvasElement.querySelector<HTMLElement>(
      ".home-widget-lastAlbum .home-widget-content",
    )!;
    const album = latest.querySelector(".home-media-list")!.getBoundingClientRect();
    const compilation = latest.querySelector(".home-latest-compilation")!.getBoundingClientRect();
    expect(compilation.top - album.bottom).toBeGreaterThanOrEqual(28);
    expect(latest.scrollHeight).toBeLessThanOrEqual(latest.clientHeight + 1);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const CalendarEvents: Story = {
  args: {
    calendarEvents: [
      {
        id: "fixture",
        title: "Rendez-vous de démonstration",
        calendar: "Personal",
        start: Date.UTC(2026, 10, 4, 10),
        end: Date.UTC(2026, 10, 4, 11),
        allDay: false,
        location: "Salle de musique",
      },
    ],
    onCalendarConfigure: () => {},
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("Rendez-vous de démonstration")).toBeVisible();
    const button = canvas.getByRole("button", { name: "Calendriers" });
    expect(button).toBeEnabled();
    const icon = button.querySelector(":scope > svg");
    expect(icon).not.toBeNull();
    const b = button.getBoundingClientRect(),
      i = icon!.getBoundingClientRect();
    expect(Math.abs(b.y + b.height / 2 - i.y - i.height / 2)).toBeLessThan(1);
    const cards = [...canvasElement.querySelectorAll<HTMLElement>(".home-dashboard-grid > li")];
    expect(cards[3]!.dataset.homeWidget).toBe("events");
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ListenLaterControls: Story = {
  render: (args) => (
    <>
      <HomeDashboardView {...args} />
      <style>{globalCss}</style>
    </>
  ),

  args: {
    data: {
      ...homeData,
      listenLater: {
        status: "ready",
        value: Array.from({ length: 15 }, (_, i) => ({
          id: `release:later-${i}`,
          kind: "album" as const,
          title: `Album ${i + 1} au nom assez long`,
          subtitle: "Un artiste au nom long",
        })),
      },
    },
    onListenLaterRemove: () => {},
  },
  play: ({ canvasElement }) => {
    const list = canvasElement.querySelector<HTMLElement>(".home-listen-later .home-media-list")!;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const bounds = list.getBoundingClientRect();
    const heading = list
      .closest(".home-listen-later")!
      .querySelector(".home-listen-later-heading")!;
    const clear = within(heading as HTMLElement).getByRole("button", { name: "Vider la liste" });
    expect(list.children[1]!.getBoundingClientRect().bottom).toBeLessThanOrEqual(bounds.bottom);
    expect(bounds.top - clear.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(8);
    for (const button of list.querySelectorAll<HTMLButtonElement>(
      ".home-media-play,.home-media-remove",
    )) {
      const b = button.getBoundingClientRect(),
        s = button.querySelector("svg")!.getBoundingClientRect();
      expect(b.width).toBe(b.height);
      expect(getComputedStyle(button).padding).toBe("0px");
      expect(Math.abs(b.x + b.width / 2 - s.x - s.width / 2)).toBeLessThan(0.1);
      expect(Math.abs(b.y + b.height / 2 - s.y - s.height / 2)).toBeLessThan(0.1);
      expect(bounds.right - b.right).toBeGreaterThanOrEqual(14);
    }
    const section = list.closest(".home-listen-later")!;
    const titleIcon = section.querySelector("h3 svg")!;
    for (const art of list.querySelectorAll(".home-media-art")) {
      const glyph = art.querySelector("svg")!;
      const a = art.getBoundingClientRect(),
        g = glyph.getBoundingClientRect();
      expect(glyph.getAttribute("class")).toBe(titleIcon.getAttribute("class"));
      expect(Math.abs(a.x + a.width / 2 - g.x - g.width / 2)).toBeLessThan(1);
      expect(Math.abs(a.y + a.height / 2 - g.y - g.height / 2)).toBeLessThan(1);
    }
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ListenLaterRemoval: Story = {
  render: (args) => {
    const [items, setItems] = createSignal([
        { id: "release:first", title: "Premier album", kind: "album" as const },
        { id: "track:second", title: "Seconde piste", kind: "track" as const },
        ...Array.from({ length: 12 }, (_, index) => ({
          id: `release:queued-${index}`,
          title: `Album en attente ${index + 1}`,
          kind: "album" as const,
        })),
      ]),
      [action, setAction] = createSignal("");
    return (
      <>
        <HomeDashboardView
          {...args}
          data={{ ...args.data, listenLater: { status: "ready", value: items() } }}
          onListenLaterRemove={(item) => {
            setAction(`remove:${item.id}`);
            setItems(
              items()
                .filter((row) => row.id !== item.id)
                .map((row) => ({ ...row })),
            );
          }}
          onOpen={(item) => setAction(`open:${item.id}`)}
          onPlay={(item) => setAction(`play:${item.id}`)}
        />
        <output aria-label="List action">{action()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByRole("button", {
      name: "Retirer Premier album de À écouter plus tard",
    });
    expect(first.querySelector(".lucide-trash")).not.toBeNull();
    const list = first.closest("ol")!,
      retained = canvas.getByRole("button", { name: "Seconde piste" });
    await userEvent.click(first);
    expect(canvasElement.querySelector(".home-listen-later .home-media-list")).toBe(list);
    expect(canvas.getByRole("button", { name: "Seconde piste" })).toBe(retained);
    expect(canvas.queryByRole("button", { name: "Premier album" })).toBeNull();
    expect(canvas.getByRole("button", { name: "Seconde piste" })).toBeVisible();
    expect(canvas.getByLabelText("List action")).toHaveTextContent("remove:release:first");
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Seconde piste de À écouter plus tard" }),
    );
    expect(canvas.queryByRole("button", { name: "Seconde piste" })).toBeNull();
    expect(canvas.getByLabelText("List action")).toHaveTextContent("remove:track:second");
    const anchor = canvas.getByRole("button", { name: /^Album en attente 6$/ });
    list.scrollTop =
      anchor.closest("li")!.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const scrollTop = list.scrollTop;
    const anchorTop = anchor.getBoundingClientRect().top;
    expect(scrollTop).toBeGreaterThan(0);
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Album en attente 7 de À écouter plus tard" }),
    );
    expect(canvas.queryByRole("button", { name: /^Album en attente 7$/ })).toBeNull();
    expect(canvas.getByRole("button", { name: /^Album en attente 6$/ })).toBe(anchor);
    expect(list.scrollTop).toBeCloseTo(scrollTop);
    expect(anchor.getBoundingClientRect().top).toBeCloseTo(anchorTop);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ListenLaterClear: Story = {
  render: (args) => {
    const [items, setItems] = createSignal([
      { id: "release:first", title: "Premier album", kind: "album" as const },
      { id: "track:second", title: "Seconde piste", kind: "track" as const },
    ]);
    let attempts = 0;
    return (
      <HomeDashboardView
        {...args}
        data={{ ...args.data, listenLater: { status: "ready", value: items() } }}
        onListenLaterClear={async () => {
          attempts++;
          if (attempts === 1) throw Error("Refus simulé");
          setItems([]);
          return true;
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = canvas.getByRole("region", { name: "À écouter plus tard" });
    const widget = within(panel);
    const title = widget.getByRole("heading", { name: "À écouter plus tard" });
    const clear = widget.getByRole("button", { name: "Vider la liste" });
    expect(clear).toHaveTextContent("Vider la liste");
    const a = title.getBoundingClientRect();
    const b = clear.getBoundingClientRect();
    expect(b.left).toBeGreaterThanOrEqual(a.right);
    expect(b.y + b.height / 2).toBeCloseTo(a.y + a.height / 2, 0);
    const portal = within(document.body);
    const open = async () => {
      await userEvent.click(clear);
      return within(
        portal.getByRole("alertdialog", { name: "Vider la liste À écouter plus tard" }),
      );
    };

    let modal = await open();
    const cancel = modal.getByRole("button", { name: "Annuler" });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(clear).toHaveFocus();
    expect(widget.getByRole("button", { name: "Premier album" })).toBeVisible();
    expect(widget.getByRole("button", { name: "Seconde piste" })).toBeVisible();

    modal = await open();
    await userEvent.click(modal.getByRole("button", { name: "Tout retirer" }));
    await waitFor(() => expect(modal.getByRole("alert")).toHaveTextContent("Refus simulé"));
    expect(widget.getByRole("button", { name: "Premier album", hidden: true })).toBeInTheDocument();
    await userEvent.click(modal.getByRole("button", { name: "Tout retirer" }));
    await waitFor(() => {
      expect(portal.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(clear).toBeDisabled();
      expect(title).toHaveFocus();
    });
    expect(widget.queryByRole("button", { name: "Premier album" })).not.toBeInTheDocument();
    expect(widget.queryByRole("button", { name: "Seconde piste" })).not.toBeInTheDocument();
    canvasElement.dataset.listenLaterClearChecked = "passed";
  },
};

export const ReadyDataRefresh: Story = {
  render: (args) => {
    const [changed, setChanged] = createSignal(false);
    const [queueChanged, setQueueChanged] = createSignal(false);
    const data = createMemo(() =>
      changed()
        ? {
            ...args.data,
            weather: {
              status: "ready" as const,
              value: {
                location: "Autre ville",
                temperature: "12 °C",
                description: "Nuageux",
                kind: "clouds" as const,
              },
            },
            listeningTime: {
              status: "ready" as const,
              value: { value: "2 h 15", detail: "Nouveau total" },
            },
            lastAlbum: {
              status: "ready" as const,
              value: { id: "release:new", title: "Nouvel album", kind: "album" as const },
            },
            personalSummary: {
              status: "ready" as const,
              value: [{ label: "Favoris", value: "5" }],
            },
            topAlbums: {
              status: "ready" as const,
              value: [{ id: "release:new", title: "Nouveau classement", kind: "album" as const }],
            },
          }
        : args.data,
    );
    const dashboardData = createMemo(() => ({
      ...data(),
      get listenLater() {
        return {
          status: "ready" as const,
          value: homeItems("track", 5),
          ...(queueChanged() && {
            incomplete:
              "Actualisation temporairement indisponible. Les dernières données enregistrées restent affichées.",
          }),
        };
      },
    }));
    return (
      <main style={{ height: "720px", overflow: "auto", "overflow-anchor": "none" }}>
        <HomeDashboardView {...args} data={dashboardData()} />
        <button onClick={() => setChanged(true)}>Refresh ready data</button>
        <button onClick={() => setQueueChanged(true)}>Refresh listen later</button>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      temperature = canvasElement.querySelector(".home-weather-temperature")!;
    expect(temperature).toHaveTextContent("18 °C");
    const anchor = canvasElement.querySelector<HTMLElement>(".home-widget-topAlbums")!;
    anchor.scrollIntoView({ block: "start", behavior: "instant" });
    const top = anchor.getBoundingClientRect().top;
    const summary = canvasElement.querySelector(".home-widget-personalSummary")!;
    const initialSize = summary.getBoundingClientRect().height;
    canvas.getByRole("button", { name: "Refresh ready data" }).click();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(summary.getBoundingClientRect().height).toBeLessThan(initialSize);
    expect(Math.abs(anchor.getBoundingClientRect().top - top)).toBeLessThan(1);
    expect(canvasElement.querySelector(".home-weather-temperature")).toBe(temperature);
    expect(temperature).toHaveTextContent("12 °C");
    expect(canvas.getByText("Nouveau total")).toBeVisible();
    expect(canvas.getByText("Nouvel album")).toBeVisible();
    expect(canvas.getByText("Nouveau classement")).toBeVisible();
    const profile = canvasElement.querySelector(".home-widget-profile .home-profile")!;
    const profileSize = profile.getBoundingClientRect().height;
    const beforeQueueRefresh = anchor.getBoundingClientRect().top;
    canvas.getByRole("button", { name: "Refresh listen later" }).click();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(profile.getBoundingClientRect().height).not.toBeCloseTo(profileSize, 0);
    expect(Math.abs(anchor.getBoundingClientRect().top - beforeQueueRefresh)).toBeLessThan(1);
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const SleepAndTrophies: Story = {
  render: (args) => {
    const [phase, setPhase] = createSignal<"idle" | "running" | "fading">("idle"),
      [remaining, setRemaining] = createSignal(0);
    return (
      <HomeDashboardView
        {...args}
        sleepTimer={{
          get phase() {
            return phase();
          },
          get remainingMs() {
            return remaining();
          },
          error: "",
          onStart: (value) => {
            setRemaining(Number(value) * 60000);
            setPhase("running");
            return true;
          },
          onCancel: () => {
            setPhase("idle");
            setRemaining(0);
          },
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    const trophies = canvasElement.querySelector<HTMLElement>(".home-widget-achievements")!;
    expect(within(trophies).getByText("2 / 8 dévoilés")).toBeVisible();
    expect(trophies.querySelectorAll(".achievement-card")).toHaveLength(8);
    expect(trophies.querySelectorAll(".locked")).toHaveLength(6);
    expect(within(trophies).queryByRole("button", { name: /Actualiser/ })).toBeNull();
    expect(trophies.querySelector(".locked strong")).toBeNull();
    const grid = canvasElement.querySelector(".home-dashboard-grid")!;
    expect(
      Math.abs(trophies.getBoundingClientRect().width - grid.getBoundingClientRect().width),
    ).toBeLessThan(1);
    expect(
      trophies.querySelector(".achievement-card")!.getBoundingClientRect().height,
    ).toBeLessThan(170);
    const moon = c.getByRole("button", { name: "Minuterie de veille" });
    await userEvent.click(moon);
    let dialog = body.getByRole("dialog", { name: "Minuterie de veille" });
    for (const label of ["15 min", "30 min", "45 min", "1 h", "2 h"])
      expect(within(dialog).getByRole("button", { name: label })).toBeVisible();
    const input = within(dialog).getByRole("textbox", { name: "Durée personnalisée (min)" });
    await userEvent.type(input, "a-1.5");
    expect(input).toHaveValue("15");
    await userEvent.clear(input);
    await userEvent.type(input, "7");
    await userEvent.click(within(dialog).getByRole("button", { name: "Démarrer" }));
    expect(body.queryByRole("dialog")).toBeNull();
    expect(moon).toHaveAttribute("aria-pressed", "true");
    expect(c.getByLabelText("Temps restant")).toHaveTextContent("7:00");
    await userEvent.click(moon);
    dialog = body.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler la minuterie" }));
    expect(moon).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(within(dialog).getByRole("button", { name: "Fermer" }));
    await userEvent.click(moon);
    dialog = body.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "15 min" }));
    expect(c.getByLabelText("Temps restant")).toHaveTextContent("15:00");
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const FrameAndPosition: Story = {
  render: (args) => {
    const [locating, setLocating] = createSignal(false),
      [error, setError] = createSignal("");
    return (
      <>
        <HomeDashboardView
          {...args}
          profile={{ ...args.profile, name: "P" }}
          sleepTimer={{
            phase: "idle",
            remainingMs: 0,
            error: "",
            onStart: () => true,
            onCancel: () => {},
          }}
          weatherLocating={locating()}
          weatherLocationError={error()}
          onWeatherLocate={() => {
            setError("");
            setLocating(true);
          }}
        />
        <button
          onClick={() => {
            setLocating(false);
            setError(
              "Localisation bloquée par le système ou cette fenêtre. Vérifiez les réglages de localisation de Phémios ou de votre navigateur, puis réessayez. Sinon, recherchez une ville.",
            );
          }}
        >
          Terminer la localisation fictive
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const cards = [...canvasElement.querySelectorAll<HTMLElement>(".home-dashboard-grid > li")];
    expect(cards[3]!.dataset.homeWidget).toBe("events");
    const offsets = cards
      .slice(0, 3)
      .map(
        (card) =>
          card.querySelector("h2")!.getBoundingClientRect().top - card.getBoundingClientRect().top,
      );
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(1);
    const circle = canvasElement.querySelector<HTMLElement>(".home-avatar-button")!,
      initials = circle.querySelector<HTMLElement>(".avatar-initials")!;
    expect(initials).toHaveTextContent("P");
    expect(Math.abs(initials.getBoundingClientRect().width - circle.clientWidth)).toBeLessThan(1);
    expect(Math.abs(initials.getBoundingClientRect().height - circle.clientHeight)).toBeLessThan(1);
    const clockActions = [
      ...canvasElement.querySelectorAll(".home-widget-clock .home-widget-header-actions > button"),
    ];
    expect(clockActions.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Ajouter un réveil",
      "Minuterie de veille",
    ]);
    expect(canvasElement.querySelector(".home-dashboard-actions .home-sleep-toggle")).toBeNull();
    expect(canvasElement.querySelector(".home-dashboard-actions .home-alarm-toggle")).toBeNull();
    expect(canvasElement.querySelector('[data-home-widget="alarms"]')).toBeNull();
    const c = within(canvasElement),
      button = c.getByRole("button", { name: "Ma position" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Terminer la localisation fictive" }));
    expect(button).not.toBeDisabled();
    expect(c.getByRole("alert")).toHaveTextContent(
      "Localisation bloquée par le système ou cette fenêtre. Vérifiez les réglages de localisation de Phémios ou de votre navigateur, puis réessayez. Sinon, recherchez une ville.",
    );
    expect(c.getByRole("heading", { name: "Paris" })).toBeVisible();
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const NarrowFrameAndPosition: Story = {
  ...FrameAndPosition,
  decorators: [
    createJSXDecorator((Story) => (
      <div style={{ width: "390px", "max-width": "100%" }}>
        <Story />
      </div>
    )),
  ],
};

/** The Clock owns creation actions; the header shows only retained programming and management. */
export const HeaderTimers: Story = {
  render: (args) => {
    const [phase, setPhase] = createSignal<"idle" | "running">("running"),
      [remaining, setRemaining] = createSignal(123000),
      [items, setItems] = createSignal<PlaybackAlarm[]>([
        {
          id: "later",
          at: Date.UTC(2030, 10, 5, 7, 30),
          selection: {
            key: "release:later",
            reference: "release:later",
            title: "Réveil suivant",
            detail: "",
            source: "server",
          },
          status: "scheduled",
          message: "",
        },
        {
          id: "first",
          at: Date.UTC(2030, 10, 4, 7, 30),
          selection: {
            key: "release:first",
            reference: "release:first",
            title: "Premier réveil",
            detail: "",
            source: "server",
          },
          status: "scheduled",
          message: "",
        },
      ]),
      [intent, setIntent] = createSignal(""),
      [identity, setIdentity] = createSignal(args.identity);
    return (
      <>
        <HomeDashboardView
          {...args}
          identity={identity()}
          onRefresh={() => setIntent("refresh")}
          onAlarmCreate={() => setIntent("create")}
          alarms={{
            get items() {
              return items();
            },
            error: "",
            available: true,
            onRemove: async (id) => {
              setItems((rows) => rows.filter((row) => row.id !== id));
              return true;
            },
          }}
          sleepTimer={{
            get phase() {
              return phase();
            },
            get remainingMs() {
              return remaining();
            },
            error: "",
            onStart: (value) => {
              setRemaining(Number(value) * 60000);
              setPhase("running");
              return true;
            },
            onCancel: () => setPhase("idle"),
          }}
        />
        <output aria-label="Timer action">{intent()}</output>
        <button onClick={() => setIdentity({})}>Changer le propriétaire</button>
      </>
    );
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement),
      body = within(document.body),
      clockVisible = args.layout.some((row) => row.id === "clock" && row.visible),
      header = canvasElement.querySelector(".home-dashboard-heading")!;
    expect(canvasElement.querySelector('[data-home-widget="alarms"]')).toBeNull();
    expect(header.querySelector(".home-sleep-toggle")).toBeNull();
    expect(header.querySelector(".home-alarm-toggle")).toBeNull();
    if (clockVisible) {
      expect(
        c
          .getByRole("button", { name: "Minuterie de veille" })
          .closest('[data-home-widget="clock"]'),
      ).not.toBeNull();
      expect(
        c.getByRole("button", { name: "Ajouter un réveil" }).closest('[data-home-widget="clock"]'),
      ).not.toBeNull();
    } else {
      expect(c.queryByRole("button", { name: "Minuterie de veille" })).toBeNull();
      expect(c.queryByRole("button", { name: "Ajouter un réveil" })).toBeNull();
    }
    const sleep = c.getByRole("button", { name: "Régler la veille" }),
      alarms = c.getByRole("button", { name: "Gérer les réveils" });
    expect(sleep.closest(".home-dashboard-schedules")).not.toBeNull();
    expect(c.getByLabelText("Temps restant")).toHaveTextContent("2:03");
    expect(alarms).toHaveTextContent("2 réveils");
    expect(alarms).toHaveAccessibleDescription("2 réveils");
    expect(alarms.querySelector("time")).toBeNull();
    expect(alarms).toHaveAttribute("title", "Réveils et minuteurs");
    expect(alarms.getBoundingClientRect().right).toBeLessThanOrEqual(
      c.getByRole("button", { name: "Actualiser" }).getBoundingClientRect().left,
    );
    await userEvent.click(sleep);
    expect(body.getByRole("dialog", { name: "Minuterie de veille" })).toBeVisible();
    fireEvent.click(c.getByRole("button", { name: "Changer le propriétaire" }));
    expect(body.queryByRole("dialog")).toBeNull();
    await userEvent.click(alarms);
    fireEvent.click(c.getByRole("button", { name: "Changer le propriétaire" }));
    expect(body.queryByRole("dialog")).toBeNull();
    await userEvent.click(alarms);
    const dialog = within(await body.findByRole("dialog", { name: "Réveils et minuteurs" }));
    expect(dialog.getByText("Premier réveil")).toBeVisible();
    expect(dialog.getByText("Réveil suivant")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Annuler la minuterie" }));
    expect(c.queryByLabelText("Temps restant")).toBeNull();
    expect(c.queryByRole("button", { name: "Régler la veille" })).toBeNull();
    const trash = dialog.getByRole("button", { name: "Supprimer le réveil Premier réveil" });
    await userEvent.click(trash);
    expect(alarms).toHaveTextContent("2 réveils");
    expect(body.getAllByRole("dialog")).toHaveLength(1);
    const cancel = dialog.getByRole("button", { name: "Annuler" });
    const confirm = dialog.getByRole("button", { name: "Supprimer" });
    expect(cancel).toHaveFocus();
    const row = trash.closest("li")!.getBoundingClientRect();
    const cancelRect = cancel.getBoundingClientRect(),
      confirmRect = confirm.getBoundingClientRect();
    expect(cancelRect.left).toBeGreaterThanOrEqual(row.left);
    expect(confirmRect.right).toBeLessThanOrEqual(row.right);
    const close = dialog.getByRole("button", { name: "Fermer" }).getBoundingClientRect();
    expect(close.top - confirmRect.bottom).toBeGreaterThanOrEqual(8);
    expect(
      Math.max(confirmRect.left - cancelRect.right, confirmRect.top - cancelRect.bottom),
    ).toBeGreaterThanOrEqual(8);
    await userEvent.keyboard("{Escape}");
    expect(trash).toHaveFocus();
    expect(alarms).toHaveTextContent("2 réveils");
    await userEvent.click(trash);
    await userEvent.click(dialog.getByRole("button", { name: "Supprimer" }));
    expect(alarms).toHaveTextContent("1 réveil");
    expect(alarms.querySelector("time")).toHaveAttribute("datetime", "2030-11-05T07:30:00.000Z");
    await userEvent.click(
      dialog.getByRole("button", { name: "Supprimer le réveil Réveil suivant" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Supprimer" }));
    expect(c.queryByRole("button", { name: "Gérer les réveils" })).toBeNull();
    expect(dialog.getByText("Aucun réveil ni minuteur actif.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Ajouter un réveil" }));
    expect(body.queryByRole("dialog")).toBeNull();
    expect(c.getByLabelText("Timer action")).toHaveTextContent("create");
    if (clockVisible) {
      await userEvent.click(c.getByRole("button", { name: "Minuterie de veille" }));
      await userEvent.click(
        within(body.getByRole("dialog")).getByRole("button", { name: "15 min" }),
      );
      expect(c.getByLabelText("Temps restant")).toHaveTextContent("15:00");
      expect(c.getByRole("button", { name: "Minuterie de veille" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};
export const HeaderTimersHiddenClock: Story = {
  ...HeaderTimers,
  args: {
    layout: homeLayout.map((row) => (row.id === "clock" ? { ...row, visible: false } : row)),
  },
};
/** Keep a populated fictional state available for visual inspection. */
export const ScheduledPlayback: Story = { render: HeaderTimers.render! };

export const NarrowScheduledPlayback: Story = {
  render: HeaderTimers.render!,
  decorators: [
    createJSXDecorator((Story) => (
      <div style={{ width: "390px", "max-width": "100%" }}>
        <Story />
      </div>
    )),
  ],
  play: ({ canvasElement }) => {
    const header = canvasElement.querySelector(".home-dashboard-heading")!,
      box = header.getBoundingClientRect();
    expect(box.width).toBeLessThanOrEqual(390);
    for (const button of header.querySelectorAll("button")) {
      const bounds = button.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(box.left);
      expect(bounds.right).toBeLessThanOrEqual(box.right + 1);
    }
    expect(within(canvasElement).getByLabelText("Temps restant")).toHaveTextContent("2:03");
    expect(canvasElement.querySelector(".home-schedule-status time")).toBeVisible();
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

/** An expired timer's failure must stay visible after its countdown has stopped. */
export const SleepFailure: Story = {
  render: (args) => {
    const [error, setError] = createSignal("Sortie sans volume logiciel.");
    return (
      <HomeDashboardView
        {...args}
        sleepTimer={{
          phase: "idle",
          remainingMs: 0,
          get error() {
            return error();
          },
          onStart: () => false,
          onCancel: () => setError(""),
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    expect(c.getByText("Veille interrompue")).toBeVisible();
    expect(c.queryByLabelText("Temps restant")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Régler la veille" }));
    const dialog = within(body.getByRole("dialog"));
    expect(dialog.getByRole("alert")).toHaveTextContent("Sortie sans volume logiciel.");
    await userEvent.click(dialog.getByRole("button", { name: "Effacer le message" }));
    expect(c.queryByText("Veille interrompue")).toBeNull();
    expect(dialog.queryByRole("alert")).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Fermer" }));
    canvasElement.dataset.homeDashboardChecked = "passed";
  },
};

export const ListeningTimeCoverage: Story = {
  args: {
    layout: homeLayout.filter((row) =>
      ["lastAlbum", "completedAlbums", "listeningTime"].includes(row.id),
    ),
    data: {
      ...homeData,
      listeningTime: {
        status: "ready",
        value: {
          value: "128 h 42",
          detail: "Durée de l’historique enregistré.",
          secondary: { label: "Hier", value: "2 h 15", detail: "Durée enregistrée." },
        },
        incomplete: "La durée complète depuis la création du compte est inconnue.",
      },
    },
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const content = canvasElement.querySelector<HTMLElement>(
      ".home-widget-listeningTime .home-widget-content",
    )!;
    expect(content.scrollHeight).toBeLessThanOrEqual(content.clientHeight + 1);
    const completed = canvasElement.querySelector<HTMLElement>(
      ".home-widget-completedAlbums .home-widget-content",
    )!;
    expect(completed.querySelectorAll(".home-media-list > li")).toHaveLength(3);
    expect(completed.scrollHeight).toBeLessThanOrEqual(completed.clientHeight + 1);
    const header = content
      .closest("section")!
      .querySelector(".home-widget-header")!
      .getBoundingClientRect();
    expect(
      content.querySelector(".home-metric > strong")!.getBoundingClientRect().top - header.bottom,
    ).toBeLessThan(2);
    const yesterday = content.querySelector(".home-secondary-metric")!.getBoundingClientRect();
    expect(
      content.querySelector(".home-history-note")!.getBoundingClientRect().top - yesterday.bottom,
    ).toBeGreaterThanOrEqual(24);
    const note = content.querySelector(".home-history-note")!;
    expect(getComputedStyle(note).borderTopStyle).toBe("solid");
    expect(note.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      content.getBoundingClientRect().bottom,
    );
    canvasElement.dataset.listeningChecked = "passed";
  },
};

export const CloudyNight: Story = {
  args: {
    layout: homeLayout.filter((row) => row.id === "weather"),
    data: {
      ...homeData,
      weather: {
        status: "ready",
        value: {
          location: "Ville de démonstration",
          temperature: "9 °C",
          description: "Partiellement nuageux",
          kind: "clouds",
          day: false,
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const scene = canvasElement.querySelector(".home-weather-scene")!,
      orb = scene.querySelector(".home-weather-orb")!;
    expect(getComputedStyle(orb).boxShadow).toBe("none");
    expect(getComputedStyle(orb, "::after").top).toBe("-3px");
    expect(getComputedStyle(scene.querySelector(".home-weather-cloud")!).display).not.toBe("none");
    canvasElement.dataset.cloudyNightChecked = "passed";
  },
};

export const ListenLaterLoading: Story = {
  args: {
    layout: homeLayout.map((row) => ({ ...row, visible: row.id === "profile" })),
    data: { ...homeData, listenLater: { status: "loading" } },
  },
  play: ({ canvasElement }) => {
    const panel = canvasElement.querySelector(".home-listen-later")!;
    const bounds = panel.getBoundingClientRect(),
      heading = panel.querySelector(".home-listen-later-heading")!.getBoundingClientRect();
    const spinner = panel.querySelector(".spinner")!.getBoundingClientRect();
    const bottom =
      bounds.bottom -
      parseFloat(getComputedStyle(panel).paddingBottom) -
      parseFloat(getComputedStyle(panel).borderBottomWidth);
    expect(
      Math.abs(spinner.left + spinner.width / 2 - (bounds.left + bounds.width / 2)),
    ).toBeLessThan(1);
    expect(Math.abs(spinner.top + spinner.height / 2 - (heading.bottom + bottom) / 2)).toBeLessThan(
      1,
    );
    canvasElement.dataset.listenLaterLoadingChecked = "passed";
  },
};
export const ListenLaterLoadingNarrow: Story = {
  ...ListenLaterLoading,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const ClockHeaderSpacing: Story = {
  args: {
    sleepTimer: {
      phase: "idle",
      remainingMs: 0,
      error: "",
      onStart: () => true,
      onCancel: () => {},
    },
    clockNow: new Date(2026, 10, 11, 12).getTime(),
    holidayCountry: "FR",
  },
  play: async ({ canvasElement }) => {
    const clock = canvasElement.querySelector('[data-home-widget="clock"]')!;
    const controls = within(clock as HTMLElement);
    const alarm = controls.getByRole("button", { name: "Ajouter un réveil" });
    const sleep = controls.getByRole("button", { name: "Minuterie de veille" });
    const card = clock.getBoundingClientRect(),
      a = alarm.getBoundingClientRect(),
      b = sleep.getBoundingClientRect();
    const gap = b.left - a.right;
    const border = Number.parseFloat(getComputedStyle(clock).borderTopWidth);
    await waitFor(() => {
      const marker = clock.querySelector<HTMLElement>(
        'time[aria-current="date"] .home-calendar-holiday',
      );
      expect(marker).toBeVisible();
      expect(getComputedStyle(marker!).boxShadow).toContain("inset");
      expect(marker!.getBoundingClientRect().width).toBe(4);
    });
    expect(gap).toBeGreaterThan(0);
    expect(a.top).toBeCloseTo(b.top);
    expect(b.top - card.top - border).toBeCloseTo(gap);
    expect(card.right - b.right - border).toBeCloseTo(gap);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Personnaliser" }));
    const grip = controls.getByRole("button", { name: "Déplacer Horloge" });
    const visibility = controls.getByRole("button", { name: "Masquer Horloge" });
    expect(grip.getBoundingClientRect().left).toBeGreaterThan(
      visibility.getBoundingClientRect().left,
    );
    expect(card.right - grip.getBoundingClientRect().right - border).toBeCloseTo(gap);
    canvasElement.dataset.clockSpacingChecked = "passed";
  },
};

export const PublicHolidays: Story = {
  args: { clockNow: new Date(2026, 10, 11, 12).getTime(), holidayCountry: "FR" },
  render: (args) => {
    const [country, setCountry] = createSignal(args.holidayCountry ?? "");
    return (
      <>
        <button type="button" onClick={() => setCountry("")}>
          Retirer le pays du calendrier
        </button>
        <button type="button" onClick={() => setCountry("FR")}>
          Choisir la France
        </button>
        <HomeDashboardView {...args} holidayCountry={country()} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const calendar = within(within(canvasElement).getByRole("region", { name: "Calendrier" }));
    const holiday = (day: string) => canvasElement.querySelector(`time[datetime="${day}"][title]`);
    await waitFor(() => expect(holiday("2026-11-11")).not.toBeNull());
    const current = holiday("2026-11-11")!;
    await expect(current).toHaveAttribute("aria-current", "date");
    await expect(current).toHaveAttribute("title", "Armistice 1918");
    const marker = current.querySelector(".home-calendar-holiday")!;
    const date = current.getBoundingClientRect(),
      dot = marker.getBoundingClientRect();
    const weekday = current
      .parentElement!.querySelectorAll(".home-calendar-weekday")[2]!
      .getBoundingClientRect();
    const adjacent = current.nextElementSibling!.getBoundingClientRect();
    expect(date.width).toBeCloseTo(date.height);
    expect(adjacent.width).toBeCloseTo(date.width);
    expect(adjacent.height).toBeCloseTo(date.height);
    expect(date.left + date.width / 2).toBeCloseTo(weekday.left + weekday.width / 2, 1);
    await expect(dot.width).toBeGreaterThan(0);
    await expect(dot.bottom).toBeLessThanOrEqual(date.bottom);
    await expect(dot.top).toBeGreaterThanOrEqual(date.top);
    await userEvent.click(calendar.getByRole("button", { name: "Mois suivant" }));
    await waitFor(() => expect(holiday("2026-12-25")).toHaveAttribute("title", "Noël"));
    await userEvent.click(calendar.getByRole("button", { name: "Aujourd’hui" }));
    await waitFor(() => expect(holiday("2026-11-11")).not.toBeNull());
    const controls = within(canvasElement);
    await userEvent.click(controls.getByRole("button", { name: "Retirer le pays du calendrier" }));
    expect(holiday("2026-11-11")).toBeNull();
    expect(calendar.getByRole("link", { name: "Pays du calendrier" })).toHaveAttribute(
      "href",
      "#/settings/language",
    );
    await userEvent.click(controls.getByRole("button", { name: "Choisir la France" }));
    await waitFor(() => expect(holiday("2026-11-11")).toHaveAttribute("title", "Armistice 1918"));
    canvasElement.dataset.holidayChecked = "passed";
  },
};

export const FavouriteTotals: Story = {
  render: (args) => {
    const raw = homeStatisticsFixture();
    const stats = parseHomeStatistics(
      {
        ...raw,
        personal_summary: { ...raw.personal_summary, favourites: 8 },
      },
      "server",
    );
    const data = homeDataFromStatistics(stats);
    return (
      <HomeDashboardView
        {...args}
        layout={homeLayout.map((widget) => ({
          ...widget,
          visible: widget.id === "personalSummary",
        }))}
        data={{
          ...data,
          personalSummary: homeSummaryWithAccountFavourites(data.personalSummary, {
            annotatedCount: 8,
            radioCount: 3,
            collectionCount: 1,
          }),
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(/^Favoris$/).parentElement).toHaveTextContent("9");
    const radio = canvas.getByText(/^Radios favorites$/).parentElement!;
    const collections = canvas.getByText(/^Collections favorites$/).parentElement!;
    expect(radio).toHaveTextContent("3");
    expect(collections).toHaveTextContent("1");
    expect(radio.nextElementSibling).toBe(collections);
    const before = radio.getBoundingClientRect(),
      after = collections.getBoundingClientRect();
    expect(after.top >= before.bottom || after.left >= before.right).toBe(true);
    canvasElement.dataset.homeFavouriteTotalChecked = "passed";
  },
};

export const IconActions: Story = {
  args: {
    ...ListenLaterControls.args,
    sleepTimer: {
      phase: "idle",
      remainingMs: 0,
      error: "",
      onStart: () => true,
      onCancel: () => {},
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Personnaliser" }));
    const swatch = document.createElement("span");
    swatch.style.color = "var(--accent)";
    canvasElement.append(swatch);
    const accent = getComputedStyle(swatch).color;
    swatch.remove();
    for (const selector of [
      '.home-calendar button[aria-label="Mois précédent"]',
      '.home-calendar button[aria-label="Mois suivant"]',
      ".home-alarm-toggle",
      ".home-sleep-toggle",
      ".home-widget-visibility",
      ".home-widget-grip",
      ".home-media-play",
      ".home-media-remove",
    ]) {
      const button = canvasElement.querySelector<HTMLButtonElement>(selector)!;
      expect(button).toBeInTheDocument();
      const resting = getComputedStyle(button).backgroundColor;
      const before = button.getBoundingClientRect();
      await userEvent.tab();
      button.focus();
      const focused = getComputedStyle(button);
      expect(focused.backgroundColor).toBe(resting);
      expect(focused.color).toBe(accent);
      expect(focused.borderTopColor).toBe(accent);
      expect(getComputedStyle(button.querySelector("svg")!).color).toBe(accent);
      const after = button.getBoundingClientRect();
      const glyph = button.querySelector("svg")!.getBoundingClientRect();
      expect([after.width, after.height]).toEqual([before.width, before.height]);
      expect(Math.abs(after.x + after.width / 2 - glyph.x - glyph.width / 2)).toBeLessThan(0.1);
      expect(Math.abs(after.y + after.height / 2 - glyph.y - glyph.height / 2)).toBeLessThan(0.1);
      button.blur();
    }
    canvasElement.dataset.homeIconActionsChecked = "passed";
  },
};

export const ListenLaterRadios: Story = {
  args: { layout: homeLayout.map((row) => ({ ...row, visible: row.id === "profile" })) },
  render: (args) => {
    const [items, setItems] = createSignal([
        {
          id: "12345678-1234-1234-1234-123456789012",
          title: "Radio Horizons",
          kind: "radio" as const,
          subtitle: "Radio en direct",
        },
        { id: "release:later", title: "Une éclaircie", kind: "album" as const, subtitle: "Nacre" },
      ]),
      [action, setAction] = createSignal("");
    return (
      <>
        <HomeDashboardView
          {...args}
          data={{ ...args.data, listenLater: { status: "ready", value: items() } }}
          onPlay={(item) => setAction("play:" + item.id)}
          onOpen={(item) => setAction("open:" + item.id)}
          onListenLaterRemove={(item) => setItems((old) => old.filter((row) => row.id !== item.id))}
        />
        <output aria-label="Radio action">{action()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const play = c.getByRole("button", { name: "Lire Radio Horizons" });
    expect(within(play.closest("li")!).getByText("Radio en direct")).toBeVisible();
    await userEvent.click(play);
    expect(c.getByLabelText("Radio action")).toHaveTextContent(
      "play:12345678-1234-1234-1234-123456789012",
    );
    await userEvent.click(c.getByRole("button", { name: /^Radio Horizons/ }));
    expect(c.getByLabelText("Radio action")).toHaveTextContent(
      "open:12345678-1234-1234-1234-123456789012",
    );
    await userEvent.click(
      c.getByRole("button", { name: "Retirer Radio Horizons de À écouter plus tard" }),
    );
    expect(c.queryByRole("button", { name: "Lire Radio Horizons" })).toBeNull();
    expect(c.getByRole("button", { name: "Lire Une éclaircie" })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.homeRadioLaterChecked = "passed";
  },
};

function RecentAlbumActions(props: { item: HomeMediaItem; onAction: (intent: string) => void }) {
  const [favourite, setFavourite] = createSignal(false),
    [later, setLater] = createSignal(false);
  return (
    <>
      <CoverPlayView
        reference={props.item.id}
        title={props.item.title}
        onPlay={async () => props.onAction(`play:${props.item.id}`)}
      />
      <QueueAppendView
        reference={props.item.id}
        title={props.item.title}
        class="cover-play play-action cover-queue-append"
        onAppend={async () => {
          props.onAction(`append:${props.item.id}`);
          return 1;
        }}
      />
      <CoverFavouriteButton
        title={props.item.title}
        selected={favourite()}
        onToggle={(value) => {
          setFavourite(value);
          props.onAction(`favourite:${props.item.id}`);
        }}
      />
      <ListenLaterButtonView
        title={props.item.title}
        selected={later()}
        onToggle={async () => {
          setLater(!later());
          props.onAction(`later:${props.item.id}`);
        }}
      />
    </>
  );
}

export const DiscoveryWidgets: Story = {
  render: (args) => {
    const [kind, setKind] =
      createSignal<import("../../../src/home/settings").HomeRandomKind>("album");
    const [busy, setBusy] = createSignal(false),
      [intent, setIntent] = createSignal("");
    return (
      <>
        <HomeDashboardView
          {...args}
          layout={[
            { id: "profile", visible: true },
            { id: "randomPlayback", visible: true },
            { id: "subscriptions", visible: true },
            { id: "recentAlbums", visible: true },
          ]}
          randomKind={kind()}
          onRandomKindChange={setKind}
          randomBusy={busy()}
          onRandomPlay={async (animation) => {
            setBusy(true);
            await animation;
            setIntent(`random:${kind()}`);
            setBusy(false);
          }}
          onRecentAlbums={() => setIntent("recent")}
          albumActions={(item) => <RecentAlbumActions item={item} onAction={setIntent} />}
          onOpen={(item) => setIntent(`open:${item.id}`)}
          onPlay={(row) => setIntent(`play:${row.id}`)}
          data={{
            ...homeData,
            subscriptions: {
              status: "ready",
              value: [
                {
                  id: "show-one",
                  kind: "podcast",
                  title: "Les Ondes du soir",
                  subtitle: "Épisode 42 — Une nouvelle saison",
                  unplayed: true,
                },
                {
                  id: "show-two",
                  kind: "podcast",
                  title: "Dans les coulisses de la musique",
                  subtitle: "Épisode 12 — Déjà écouté",
                  unplayed: false,
                },
              ],
            },
            recentAlbums: {
              status: "ready",
              value: homeItems("album", 6).map((row) => ({ ...row, value: undefined })),
            },
          }}
        />
        <output aria-label="Action demandée">{intent()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("button", { name: "Voir les nouveautés" })).toBeNull();
    const profile = c.getByRole("button", { name: "Nouveauté" }),
      random = c.getByRole("button", { name: "Au hasard" });
    expect(
      Math.abs(profile.getBoundingClientRect().top - random.getBoundingClientRect().top),
    ).toBeLessThan(1);
    const card = canvasElement.querySelector(".home-widget-recentAlbums")!,
      grid = card.parentElement!;
    expect(
      Math.abs(card.getBoundingClientRect().width - grid.getBoundingClientRect().width),
    ).toBeLessThan(2);
    expect(card.getBoundingClientRect().height).toBe(window.innerWidth <= 600 ? 347 : 377);
    const art = card.querySelector(".home-recent-artwork")!;
    expect(art.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth <= 600 ? 220 : 250);
    expect(card.querySelector(".home-recent-caption .play-action")).toBeNull();
    expect(art.querySelectorAll("button.cover-play")).toHaveLength(4);
    for (const [name, intent] of [
      ["Ajouter Album 1 aux favoris", "favourite:release:0"],
      ["Ajouter Album 1 à À écouter plus tard", "later:release:0"],
      ["Ajouter Album 1 à la suite", "append:release:0"],
      ["Lire Album 1", "play:release:0"],
    ] as const) {
      const button = within(art as HTMLElement).getByRole("button", { name });
      button.focus();
      await userEvent.click(button);
      expect(c.getByLabelText("Action demandée")).toHaveTextContent(intent!);
    }
    const cornerRects = [...art.querySelectorAll("button.cover-play")].map((button) =>
      button.getBoundingClientRect(),
    );
    expect(new Set(cornerRects.map((box) => Math.round(box.left))).size).toBe(2);
    expect(new Set(cornerRects.map((box) => Math.round(box.top))).size).toBe(2);
    await userEvent.click(c.getByRole("button", { name: "Ouvrir Album 6" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("open:release:5");
    await userEvent.click(profile);
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("recent");
    await userEvent.click(c.getByRole("button", { name: "Lancer les Dés" }));
    await waitFor(() =>
      expect(c.getByLabelText("Action demandée")).toHaveTextContent("random:album"),
    );
    expect(c.getAllByText("Nouvel épisode non écouté")).toHaveLength(1);
    await userEvent.click(c.getByRole("button", { name: "Lire Les Ondes du soir" }));
    expect(c.getByLabelText("Action demandée")).toHaveTextContent("play:show-one");
    for (const button of [profile, random]) {
      const box = button.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(50);
      expect(box.right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right + 1);
    }
    canvasElement.dataset.discoveryChecked = "passed";
  },
};

export const SharedScrollEdges: Story = {
  args: {
    layout: [
      { id: "topAlbums", visible: true },
      { id: "genres", visible: true },
      { id: "radios", visible: true },
      { id: "podcasts", visible: true },
    ],
    data: {
      ...homeData,
      topAlbums: { status: "ready", value: homeItems("album", 40) },
      genres: { status: "ready", value: homeItems("genre", 40) },
      radios: { status: "ready", value: homeItems("radio", 40) },
      podcasts: { status: "ready", value: homeItems("podcast", 40) },
    },
  },
  play: async ({ canvasElement }) => {
    const cards = [...canvasElement.querySelectorAll(".home-widget")],
      edges = cards.map((card) => {
        const content = card.querySelector(".home-widget-content")!;
        expect(content.scrollHeight).toBeGreaterThan(content.clientHeight);
        return card.getBoundingClientRect().right - content.getBoundingClientRect().right;
      });
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
    canvasElement.dataset.sharedScrollChecked = "passed";
  },
};

export const RecentAlbumsUnavailable: Story = {
  args: {
    layout: [{ id: "recentAlbums", visible: true }],
    data: {
      ...homeData,
      recentAlbums: { status: "unavailable", message: "Synchroniser la bibliothèque" },
    },
  },
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector(".home-widget-recentAlbums")!;
    expect(within(card as HTMLElement).getByText("Synchroniser la bibliothèque")).toBeVisible();
    expect(card.querySelector(".spinner")).toBeNull();
    const bounds = card.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.homeRecentUnavailableChecked = "passed";
  },
};
