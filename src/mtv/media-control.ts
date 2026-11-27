/** Non-secret playback intents for the existing public player; seeking retains the exact clip. */
export interface MtvMediaControl {
  volume?: number | undefined;
  seek?: { id: string; position: number; revision: number } | undefined;
}
