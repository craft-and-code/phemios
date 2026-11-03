export interface DustPoint {
  x: number;
  y: number;
  radius: number;
  opacity: number;
}
/** Resident perspective motes fill the viewport; no FFT, lighting or audio processing lives here. */
export function createDustField(count = 1600) {
  let seed = 1729;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const seeds = Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    z: random(),
    size: random(),
    phase: random() * Math.PI * 2,
  })).sort((a, b) => b.z - a.z);
  const points: DustPoint[] = seeds.map(() => ({ x: 0, y: 0, radius: 0, opacity: 0 }));
  const band = (levels: readonly number[], i: number) =>
    Number.isFinite(levels[i]) ? Math.max(0, Math.min(1, levels[i] ?? 0)) : 0;
  return {
    update(
      width: number,
      height: number,
      time: number,
      levels: readonly number[],
      yaw = 0,
      pitch = 0,
    ) {
      const low = band(levels, 0),
        mid = band(levels, 1),
        high = band(levels, 3);
      for (let i = 0; i < points.length; i++) {
        const s = seeds[i]!,
          p = points[i]!,
          depth = 1 - s.z,
          scale = 0.52 + depth * 0.94;
        const x = (((s.x + time * 0.007 + Math.sin(time * 0.12 + s.phase) * 0.009) % 1) + 1) % 1;
        const y = (((s.y - time * 0.01 + Math.sin(time * 0.09 + s.phase) * 0.008) % 1) + 1) % 1;
        p.x = width / 2 + ((x - 0.5) * width * 2.4 - yaw * width * 0.12) * scale;
        p.y = height / 2 + ((y - 0.5) * height * 2.4 + pitch * height * 0.12) * scale;
        p.radius = 0.55 + depth ** 3 * (3.4 + s.size * 2.1) + low * 0.45 * depth;
        p.opacity = Math.min(
          0.86,
          (0.15 + depth * 0.46) * (0.82 + mid * 0.16 + high * 0.1 * Math.sin(time * 1.3 + s.phase)),
        );
      }
      return points;
    },
  };
}
