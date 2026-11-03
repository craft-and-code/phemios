interface Crest {
  height: number;
  opacity: number;
  velocity: number;
  age: number;
  level: number;
}
/** Presentation-only crests: short hold, accelerated fall, finite fade; no audio measurements. */
export function createFallingPeaks() {
  const rows: Crest[] = Array.from({ length: 24 }, () => ({
    height: 0,
    opacity: 0,
    velocity: 0,
    age: 0,
    level: 0,
  }));
  let identity = "",
    previous = 0;
  return {
    observe(levels: readonly number[], position: number, reference: string) {
      const reset = identity !== reference || position < previous;
      identity = reference;
      previous = position;
      rows.forEach((r, i) => {
        const raw = levels[i] ?? 0,
          level = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
        if (reset) Object.assign(r, { height: 0, opacity: 0, velocity: 0, age: 0, level: 0 });
        if (level > r.level + 0.015 && (level >= r.height || r.opacity === 0))
          Object.assign(r, { height: level, opacity: 1, velocity: 0, age: 0 });
        r.level = level;
      });
    },
    step(seconds: number): readonly Crest[] {
      const dt = Number.isFinite(seconds) ? Math.max(0, Math.min(0.1, seconds)) : 0;
      for (const r of rows) {
        const falling = Math.max(0, r.age + dt - 0.12) - Math.max(0, r.age - 0.12);
        r.age += dt;
        r.height = Math.max(
          r.level,
          r.height - r.velocity * falling - 0.5 * 1.8 * falling * falling,
        );
        r.velocity += 1.8 * falling;
        r.opacity = Math.max(0, 1 - Math.max(0, r.age - 0.25) / 0.95) * (r.height > 0 ? 1 : 0);
      }
      return rows;
    },
  };
}
