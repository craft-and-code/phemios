import type { JSX } from "solid-js";
import type { HomeAvatarInstrument } from "../../home/avatar-instruments";
/** Presentation identities only; the host owns account scoping, source data and persistence. */
export type HomeWidgetId =
  | "randomPlayback"
  | "subscriptions"
  | "recentAlbums"
  | "achievements"
  | "concerts"
  | "events"
  | "personalSummary"
  | "profile"
  | "topAlbums"
  | "topTracks"
  | "topArtists"
  | "lastAlbum"
  | "completedAlbums"
  | "listeningTime"
  | "weeklyListening"
  | "radios"
  | "podcasts"
  | "genres"
  | "weather"
  | "clock";
export interface HomeWidgetLayout {
  id: HomeWidgetId;
  visible: boolean;
}
export interface HomeDashboardLimits {
  albums: 5 | 10 | 25 | 50 | 100;
  tracks: 5 | 10 | 25 | 50 | 100;
  artists: 5 | 10 | 25 | 50 | 100;
}
/** Unknown/incomplete history remains explicit instead of being rendered as zero. */
export interface HomeResource<T> {
  status: "ready" | "loading" | "unavailable" | "error";
  value?: T | undefined;
  message?: string | undefined;
  incomplete?: string | undefined;
}
export interface HomeMediaItem {
  id: string;
  kind?: "album" | "track" | "artist" | "radio" | "podcast" | "genre" | undefined;
  title: string;
  playable?: boolean | undefined;
  subtitle?: string | undefined;
  image?: string | undefined;
  releaseReference?: string | undefined;
  exactEdition?: boolean | undefined;
  feedUrl?: string | undefined;
  unplayed?: boolean | undefined;
  value?: string | undefined;
}
export interface HomeMetric {
  secondary?: { label: string; value: string; detail?: string | undefined } | undefined;
  value: string;
  detail?: string | undefined;
  items?: readonly HomeMediaItem[] | undefined;
}
export interface HomeListeningDay {
  label: string;
  /** Measured listening milliseconds supplied by the host, never inferred from other widgets. */
  amount?: number | undefined;
  valueLabel?: string | undefined;
}
export interface HomeWeather {
  location: string;
  temperature: string;
  description: string;
  kind: "clear" | "clouds" | "rain" | "snow" | "storm" | "fog" | "night";
  /** Provider-local day/night flag; older supplied scenes may omit it. */
  day?: boolean;
  detail?: string | undefined;
  forecast?:
    | readonly { label: string; minimum: string; maximum: string; kind: HomeWeather["kind"] }[]
    | undefined;
}
export interface HomeSummaryItem {
  label: string;
  value: string;
  detail?: string | undefined;
}
export interface HomeDashboardData {
  subscriptions?: HomeResource<readonly HomeMediaItem[]> | undefined;
  recentAlbums?: HomeResource<readonly HomeMediaItem[]> | undefined;
  achievements?: HomeResource<import("../../library/achievements").Achievements> | undefined;
  listenLater?: HomeResource<readonly HomeMediaItem[]> | undefined;
  lastCompilation?: HomeResource<HomeMediaItem | null> | undefined;
  personalSummary: HomeResource<readonly HomeSummaryItem[]>;
  topAlbums: HomeResource<readonly HomeMediaItem[]>;
  topTracks: HomeResource<readonly HomeMediaItem[]>;
  topArtists: HomeResource<readonly HomeMediaItem[]>;
  lastAlbum: HomeResource<HomeMediaItem | null>;
  completedAlbums: HomeResource<HomeMetric>;
  listeningTime: HomeResource<HomeMetric>;
  weeklyListening: HomeResource<readonly HomeListeningDay[]>;
  radios: HomeResource<readonly HomeMediaItem[]>;
  podcasts: HomeResource<readonly HomeMediaItem[]>;
  genres: HomeResource<readonly HomeMediaItem[]>;
  weather: HomeResource<HomeWeather>;
}
/** Stateless host intents: no filesystem, network, player or storage capability enters the view. */
export interface HomeDashboardProps {
  /** Replacing the owner retires local avatar drafts and active gestures. */
  identity: unknown;
  randomKind?: import("../../home/settings").HomeRandomKind | undefined;
  onRandomKindChange?: ((kind: import("../../home/settings").HomeRandomKind) => void) | undefined;
  onRandomPlay?: ((animation: Promise<unknown>) => Promise<void>) | undefined;
  randomBusy?: boolean | undefined;
  randomError?: string | undefined;
  onRecentAlbums?: (() => void) | undefined;
  alarms?:
    | {
        items: readonly import("../../library/alarm-model").PlaybackAlarm[];
        error: string;
        available: boolean;
        onRemove: (id: string) => Promise<boolean>;
      }
    | undefined;
  onAlarmCreate?: (() => void) | undefined;
  onAlarmEdit?: ((item: import("../../library/alarm-model").PlaybackAlarm) => void) | undefined;
  sleepTimer?: import("../../library/sleep-timer").SleepTimerView | undefined;
  holidayCountry?: string | undefined;
  calendarEvents?: readonly import("../../home/calendar").CalendarItem[] | undefined;
  calendarBusy?: boolean | undefined;
  calendarConfigured?: boolean | undefined;
  calendarError?: string | undefined;
  calendarPartial?: boolean | undefined;
  onCalendarConfigure?: (() => void) | undefined;
  account?:
    | {
        connected: boolean;
        busy: boolean;
        error?: string | undefined;
        onConnect: () => void;
        onDisconnect: () => void;
      }
    | undefined;
  profile: {
    name: string;
    subtitle?: string | undefined;
    avatarUrl?: string | undefined;
    avatarInstrument?: HomeAvatarInstrument | undefined;
  };
  layout: readonly HomeWidgetLayout[];
  limits: HomeDashboardLimits;
  topMaximum?: { albums: number; tracks: number; artists: number } | undefined;
  onListenLaterRemove?: ((item: HomeMediaItem) => void) | undefined;
  onListenLaterClear?: (() => Promise<boolean>) | undefined;
  listenLaterBusy?: boolean | undefined;
  data: HomeDashboardData;
  busy?: boolean | undefined;
  refreshing?: boolean | undefined;
  error?: string | undefined;
  message?: string | undefined;
  /** A fixed instant supports deterministic previews; omitted means the local clock. */
  clockNow?: number | undefined;
  onLayoutChange: (layout: HomeWidgetLayout[]) => void;
  onLimitsChange: (limits: HomeDashboardLimits) => void;
  artwork?: ((item: HomeMediaItem, fallbackIcon?: string) => JSX.Element) | undefined;
  albumActions?: ((item: HomeMediaItem) => JSX.Element) | undefined;
  onOpen: (item: HomeMediaItem) => void;
  onPlay?: ((item: HomeMediaItem) => void) | undefined;
  onAvatarFile: (file: File) => void;
  onAvatarUrl: (url: string) => boolean;
  onAvatarInstrument: (instrument: HomeAvatarInstrument) => boolean;
  onAvatarClear: () => boolean;
  onWeatherConfigure: () => void;
  renderConcerts?: () => JSX.Element;
  weatherLocating?: boolean | undefined;
  weatherLocationError?: string | undefined;
  onWeatherLocate?: (() => void) | undefined;
  onRefresh?: (() => void) | undefined;
}
