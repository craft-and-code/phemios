/** Bounded decorative motion only; audio and device orientation remain separate concerns. */
export function pointerCoverTilt(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const clamp = (value: number) => Math.max(-12, Math.min(12, value));
  return width > 0 && height > 0
    ? { x: clamp(-(y / height - 0.5) * 24), y: clamp((x / width - 0.5) * 24) }
    : { x: 0, y: 0 };
}

/** A measured RMS envelope moves only the artwork, capped at six percent zoom. */
export function audioCoverScale(levels: readonly number[], active: boolean): number {
  if (!active) return 1;
  const rms = Math.max(
    ...[0, 2].map((index) =>
      Number.isFinite(levels[index]) ? Math.max(0, levels[index] ?? 0) : 0,
    ),
  );
  return 1 + 0.06 * Math.sqrt(Math.min(1, rms));
}
