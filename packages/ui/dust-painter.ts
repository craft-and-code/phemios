import { createDustField } from "./dust-field";
/** One cached tint sprite per theme; blur and size vary by depth without per-frame gradients. */
export function createDustPainter() {
  const field = createDustField();
  let sprite: HTMLCanvasElement | undefined,
    tint = "";
  return (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    time: number,
    levels: readonly number[],
    color: string,
    yaw: number,
    pitch: number,
  ) => {
    if (!sprite || tint !== color) {
      tint = color;
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = 48;
      const paint = sprite.getContext("2d");
      if (!paint) return;
      const glow = paint.createRadialGradient(24, 24, 0, 24, 24, 24);
      glow.addColorStop(0, color);
      glow.addColorStop(0.22, color);
      glow.addColorStop(1, "transparent");
      paint.fillStyle = glow;
      paint.fillRect(0, 0, 48, 48);
    }
    for (const p of field.update(w, h, time, levels, yaw, pitch)) {
      if (p.x < -15 || p.x > w + 15 || p.y < -15 || p.y > h + 15) continue;
      ctx.globalAlpha = p.opacity;
      ctx.drawImage(sprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
    }
    ctx.globalAlpha = 1;
  };
}
