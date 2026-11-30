// Generated from aede-mcp's shared contract. Run npm run mcp:types.
export type Content = "audio" | "video";
export type FileTagOperation = "list" | "add" | "stage" | "discard";
export type Filters = {
  display?: string | null;
  genre?: string | null;
  query?: string | null;
  recent?: boolean | null;
  reverse?: boolean | null;
  sort?: string | null;
  year?: number | null;
};
export type MtvOperation =
  "status" | "catalogue" | "select" | "play" | "pause" | "stop" | "volume" | "seek";
export type PodcastOperation =
  "status" | "subscriptions" | "episodes" | "play" | "pause" | "resume" | "stop";
export type Preference =
  | "appearance"
  | "navigation"
  | "home"
  | "shortcuts"
  | "audio"
  | "duration"
  | "keep_awake"
  | "spectrum"
  | "spectrum_style"
  | "visualizer"
  | "session_idle_minutes";
export type Protocol = "airplay" | "chromecast";
export type QueueOperation = "list" | "append" | "remove" | "clear" | "play";
export type RadioOperation = "status" | "search" | "play" | "pause" | "resume" | "stop";
export type SearchKind =
  "artists" | "albums" | "tracks" | "collections" | "works" | "recordings" | "release_groups";
export type TagDraft = { field: string; reference: string; values: Array<string> };
export type TelevisionOperation = "discover" | "inspect" | "start" | "stop" | "status";
export type ApplicationCommand =
  | { type: "capabilities" }
  | {
      edits?: Array<TagDraft> | null;
      limit?: number | null;
      offset?: number | null;
      operation: FileTagOperation;
      references?: Array<string> | null;
      type: "file_tags";
    }
  | {
      kind: SearchKind;
      limit?: number | null;
      offset?: number | null;
      query: string;
      type: "search";
    }
  | { route: string; type: "navigate" }
  | { type: "filters"; values: Filters }
  | { key: Preference; type: "preference"; value?: unknown }
  | {
      limit?: number | null;
      occurrence?: number | null;
      offset?: number | null;
      operation: QueueOperation;
      reference?: string | null;
      type: "queue";
    }
  | { type: "volume"; value: number }
  | { position_ms: number; type: "seek" }
  | {
      limit?: number | null;
      offset?: number | null;
      operation: RadioOperation;
      query?: string | null;
      type: "radio";
      uuid?: string | null;
    }
  | {
      episode?: string | null;
      feed?: string | null;
      limit?: number | null;
      offset?: number | null;
      operation: PodcastOperation;
      type: "podcast";
    }
  | {
      channel?: string | null;
      operation: MtvOperation;
      position_ms?: number | null;
      type: "mtv";
      value?: number | null;
      year?: number | null;
    }
  | {
      content?: Content | null;
      device?: string | null;
      operation: TelevisionOperation;
      protocol: Protocol;
      recognized?: boolean | null;
      replace?: boolean | null;
      type: "television";
    }
  | {
      clear_note?: boolean | null;
      clear_rating?: boolean | null;
      loved?: boolean | null;
      note?: string | null;
      rating?: number | null;
      reference: string;
      tags?: Array<string> | null;
      type: "annotation";
    };
