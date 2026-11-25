import type { AlbumVideo } from "./album-video-model";
export type ExcludedVideoAlbum = { reference: string; title: string; items: readonly AlbumVideo[] };
export const EXCLUDED_VIDEO_PAGE_SIZE = 10;
