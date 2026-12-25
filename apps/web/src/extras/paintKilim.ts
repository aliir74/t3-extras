import type { KilimDesign } from "./kilim.logic";

const yarn = {
  "Crown jewel": ["#24253e", "#b83c2e", "#f2dcaf", "#38978b", "#f6b343", "#602b3c", "#e1764e"],
  "Star chain": ["#112844", "#207497", "#f1e6cc", "#48b6ae", "#ffc659", "#071d33", "#8cc8df"],
  "Ram’s horns": ["#e9d8b7", "#b1432c", "#203a51", "#317775", "#f7ad31", "#5a292c", "#da8056"],
  "Cypress garden": ["#122f31", "#d54a32", "#f3dfb1", "#53a783", "#f5bc51", "#112533", "#f18358"],
  "Jewel lattice": ["#311b32", "#a62d46", "#f6c9a0", "#297775", "#f7ab3c", "#1b2440", "#de6253"],
  "Silk road": ["#192f41", "#ab513a", "#f5deb7", "#4ba69c", "#f7ad3c", "#632e32", "#dc8a56"],
  "Pomegranate orchard": [
    "#81202e",
    "#dc5a37",
    "#ffe1ac",
    "#306a70",
    "#ffba44",
    "#231f37",
    "#f69153",
  ],
} as const satisfies Record<KilimDesign["pattern"], readonly string[]>;

const width = 288;
export function paintKilim(
  ctx: CanvasRenderingContext2D,
  { pattern, today, merged, work, personal, own }: KilimDesign,
) {
  const [groundColor, primaryYarn, contrast, accent, saffron, shadow, highlight] = yarn[pattern];
  const centerYarn = merged ? saffron : contrast;
  const detailed = today > 6;
  const ornate = today > 24;
  ctx.setTransform(3, 0, 0, 3, 0, 0);
  ctx.clearRect(0, 0, width, 84);
  // Keep the grain and fringe still as new threads change the pattern.
  let seed = 82723;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function diamond(x: number, y: number, s: number, color: string, step = 2) {
    for (let t = -s; t <= s; t++) {
      const span = s - Math.abs(t);
      rect(x - span * step - step / 2, y + t * step - step / 2, step * (2 * span + 1), step, color);
    }
  }
  function cross(x: number, y: number, color: string, s = 1.5) {
    rect(x - s * 1.5, y - s / 2, s * 3, s, color);
    rect(x - s / 2, y - s * 1.5, s, s * 3, color);
  }
  function fringe(y: number, bottom: number, color = "#bbad99") {
    for (let x = 4; x < 287; x += 7) {
      const f = 3 + Math.floor(random() * 3);
      for (const off of [0, 1.6]) {
        rect(x + off, y - f, 1, f, color);
        rect(x + off, bottom, 1, f, color);
      }
    }
  }
  function textile(y: number, bottom: number) {
    for (let row = y; row < bottom; row++) {
      rect(0, row, width, 0.4, row % 2 ? "#10051924" : "#fff9e82e");
    }
    for (let x = 0; x < width; x += 1.5) {
      rect(x, y, 0.5, bottom - y, random() > 0.5 ? "#fff9e81a" : "#1b0f2217");
    }
  }
  function dot(x: number, y: number, size: number, color: string) {
    rect(x - size / 2, y - size / 2, size, size, color);
  }
  function star(x: number, y: number, u: number, color: string) {
    for (let i = -8; i <= 8; i++) {
      const w = [9, 8, 7, 6, 6, 6, 6, 2, 1][Math.abs(i)]!;
      rect(x - (w - 0.5) * u, y + (i - 0.5) * u, (2 * w - 1) * u, u, color);
    }
  }
  function flower(x: number, y: number, color: string, heart: string, s = 2) {
    for (const sign of [-1, 1]) {
      dot(x + sign * s * 1.5, y, s * 1.5, color);
      dot(x, y + sign * s * 1.5, s * 1.5, color);
    }
    dot(x, y, s, heart);
  }

  const top =
    pattern === "Silk road" ? 16 : pattern === "Star chain" || pattern === "Jewel lattice" ? 6 : 5;
  const bottom = 84 - top;
  function frame(ground: string, edge: string, stitch: string, style = 0) {
    fringe(top, bottom);
    rect(0, top, width, bottom - top, ground);
    for (const side of [1, -1]) {
      const v = side === 1 ? top : bottom;
      const band = (offset: number, h: number, color: string) =>
        rect(0, side === 1 ? v + offset : v - offset - h, width, h, color);
      band(0, 2, shadow);
      band(2, 5, edge);
      band(7, 1, shadow);
      band(9, 1, stitch);
      for (let x = 0; x < 288; x += 12) {
        const y = v + 4.5 * side;
        if (style === 0) {
          diamond(x + 6, y, 1, stitch, 1.5);
          dot(x, y, 1.5, ground);
        } else if (style === 1) {
          rect(x, y - 1, 6, 2, stitch);
          rect(x + 2, y - 2.5, 2, 5, stitch);
          dot(x + 9, y, 1.5, stitch);
        } else {
          rect(x, y - 2.5, 4, 2.5, stitch);
          rect(x + 4, y, 4, 2.5, stitch);
          rect(x + 8, y - 2.5, 4, 2.5, stitch);
        }
      }
    }
  }
  function knot(
    x: number,
    y: number,
    rings: number,
    outer: string,
    inner: string,
    center: string,
    step = 2,
  ) {
    diamond(x, y, rings, outer, step);
    diamond(x, y, rings - 1, inner, step);
    if (rings >= 3) diamond(x, y, rings - 2, center, step);
    if (rings >= 4) dot(x, y, step, inner);
  }
  function hooked(x: number, y: number, rings: number, color: string, step = 2) {
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        for (const off of [2, rings - 3]) {
          const p = x + sx * step * off,
            q = y + sy * step * (rings - off + 1);
          for (const [dx, dy] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 2],
          ] as const)
            dot(p + dx * step * sx, q + dy * step * sy, step, color);
        }
      }
  }
  function medallion(
    x: number,
    y: number,
    radius: number,
    field: string,
    outline: string,
    inside: string,
    heart: string,
  ) {
    const rings = ornate ? radius : detailed ? radius - 2 : Math.max(4, radius - 5);
    diamond(x, y, rings, outline);
    diamond(x, y, rings - 1, field);
    if (rings >= 7) {
      diamond(x, y, rings - 3, inside);
      diamond(x, y, rings - 4, outline);
      diamond(x, y, rings - 5, groundColor);
    }
    if (rings >= 10) {
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          dot(x + s * 6, y + t * 6, 2, field);
          dot(x + s * 10, y + t * 6, 2, outline);
          dot(x + s * 6, y + t * 10, 2, outline);
        }
    }
    diamond(x, y, rings >= 9 ? 3 : 2, field);
    diamond(x, y, rings >= 9 ? 2 : 1, heart);
    dot(x, y, 2, shadow);
  }
  if (pattern === "Crown jewel") {
    frame(primaryYarn, shadow, contrast);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (let j = 0; j < 11; j++) {
          const w = 42 - j * 4;
          rect(sx < 0 ? 0 : 288 - w, sy < 0 ? 15 + j * 2 : 67 - j * 2, w, 2, groundColor);
        }
        knot(144 + sx * 131, 42 + sy * 20, 3, accent, groundColor, contrast, 1.5);
      }
      for (const [u, v] of [
        [41, 18],
        [86, 19],
        [111, 15],
      ] as const)
        for (const sy of [-1, 1]) {
          const x = 144 + sx * u,
            y = 42 + sy * v;
          if (ornate) flower(x, y, u === 86 ? accent : contrast, shadow, 1.7);
          else cross(x, y, contrast, 1.5);
        }
      for (const x of [40, 85]) {
        const pos = 144 + sx * x;
        knot(pos, 42, detailed ? 4 : 2, contrast, groundColor, accent);
        if (ornate) for (const sy of [-1, 1]) dot(pos, 42 + sy * 12, 2, contrast);
      }
      medallion(144 + sx * 64, 42, 10, accent, contrast, shadow, centerYarn);
      medallion(144 + sx * 109, 42, 7, groundColor, contrast, accent, highlight);
    }
    const rings = ornate ? 13 : detailed ? 11 : 8;
    for (let t = -rings; t <= rings; t++) {
      const w = 2 * (rings - Math.abs(t)) + 6;
      rect(144 - w, 41 + 2 * t, w * 2, 2, contrast);
      if (Math.abs(t) < rings) rect(146 - w, 41 + 2 * t, w * 2 - 4, 2, groundColor);
    }
    if (ornate) hooked(144, 42, 10, accent);
    star(144, 42, detailed ? 2 : 1.5, detailed ? contrast : accent);
    star(144, 42, detailed ? 1.65 : 1.2, primaryYarn);
    knot(144, 42, 4, groundColor, accent, centerYarn);
    for (const s of [-1, 1]) dot(144 + s * 22, 42, 3, contrast);
  }
  if (pattern === "Star chain") {
    frame(groundColor, primaryYarn, contrast, 1);
    for (let x = 0; x <= 288; x += 58) {
      const px = x - 1;
      for (const sy of [-1, 1]) {
        const y = 42 + sy * 17;
        if (ornate) {
          knot(px, y, 4, accent, groundColor, contrast, 1.5);
          for (const s of [-1, 1]) {
            dot(px + s * 9, y, 2, highlight);
            dot(px + s * 7, y - sy * 5, 2, primaryYarn);
          }
        } else cross(px, y, accent, 2);
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = 28 + i * 58,
        unit = ornate ? 2.75 : detailed ? 2.25 : 1.55;
      const outer = i % 2 === 0 ? highlight : accent,
        inside = i % 2 === 0 ? primaryYarn : accent;
      star(x, 42, unit, outer);
      star(x, 42, unit * 0.87, shadow);
      star(x, 42, unit * 0.76, inside);
      if (ornate) {
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            dot(x + sx * 10, 42 + sy * 10, 3, contrast);
            dot(x + sx * 7, 42 + sy * 7, 2, shadow);
          }
      }
      diamond(x, 42, detailed ? 6 : 4, contrast);
      diamond(x, 42, detailed ? 5 : 3, shadow);
      flower(x, 42, outer, i % 2 === 0 ? centerYarn : contrast, detailed ? 3 : 2);
      if (i !== 4) knot(x + 29, 42, detailed ? 3 : 2, contrast, groundColor, accent, 1.5);
    }
  }
  if (pattern === "Ram’s horns") {
    frame(groundColor, contrast, highlight, 2);
    for (let i = 0; i < 5; i++) {
      const x = 32 + 56 * i,
        y = 42,
        color = i % 2 ? accent : primaryYarn,
        other = i % 2 ? primaryYarn : accent,
        rings = ornate ? 9 : detailed ? 8 : 5;
      if (detailed) hooked(x, y, rings, color);
      diamond(x, y, rings, color);
      diamond(x, y, rings - 2, groundColor);
      diamond(x, y, rings - 3, contrast);
      if (detailed) {
        diamond(x, y, rings - 4, other);
        diamond(x, y, rings - 6, contrast);
      }
      dot(x, y, detailed ? 5 : 3, i % 2 ? centerYarn : groundColor);
      for (const s of [-1, 1]) {
        if (detailed) {
          dot(x + s * (2 * rings + 3), y, 3, color);
          dot(x, y + s * (2 * rings + 3), 3, color);
        }
      }
    }
    for (let x = 4; x <= 284; x += 56) {
      for (const sy of [-1, 1]) {
        knot(x, 42 + sy * 17, 3, contrast, groundColor, primaryYarn, 1.5);
        if (ornate) for (const sx of [-1, 1]) dot(x + sx * 9, 42 + sy * 21, 2, accent);
      }
      cross(x, 42, contrast, 2);
    }
  }
  if (pattern === "Cypress garden") {
    frame(groundColor, primaryYarn, contrast, 0);
    const tree = (x: number, y: number, h: number, color: string) => {
      rect(x - 1, y - h, 2, h, contrast);
      const levels = Math.floor(h / 4);
      for (let j = 0; j < levels - 1; j++) {
        const w = Math.min(j + 1, levels - j + 1, 5) * 2;
        rect(x - w + 1, y - h + 4 * j, 2 * w - 2, 4, color);
        if (j > 1) {
          dot(x, y - h + 4 * j + 1, 2, contrast);
          for (const s of [-1, 1]) dot(x + s * (w - 3), y - h + 4 * j + 3, 2, groundColor);
        }
      }
      dot(x, y - h, 2, contrast);
      rect(x - 4, y, 8, 2, highlight);
    };
    for (let i = 0; i < 3; i++) {
      const x = 48 + 96 * i;
      medallion(x, 42, i === 1 ? 12 : 10, primaryYarn, contrast, accent, centerYarn);
      if (ornate)
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            const xx = x + sx * 17,
              yy = 42 + sy * 17;
            flower(xx, yy, highlight, contrast, 2);
            dot(xx + sx * 4, yy - sy * 5, 2, accent);
            dot(xx - sx * 5, yy + sy * 3, 2, accent);
          }
    }
    for (let x = 0; x <= 288; x += 96) {
      tree(x, 62, ornate ? 42 : detailed ? 34 : 22, accent);
      for (const s of [-1, 1]) {
        tree(x + s * 16, 62, ornate ? 26 : 18, accent);
        flower(x + s * 16, 26, primaryYarn, contrast, 1.8);
        if (ornate) dot(x + s * 9, 23, 2, contrast);
      }
    }
  }
  if (pattern === "Jewel lattice") {
    frame(groundColor, shadow, highlight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 16, 288, 52);
    ctx.clip();
    for (let row = -1; row <= 1; row++) {
      for (let x = row === 0 ? 24 : 0; x <= 288; x += 48) {
        const y = 42 + row * 24,
          odd = Math.floor(x / 48) % 2 === 1,
          primary = row === 0 ? (odd ? accent : primaryYarn) : odd ? primaryYarn : accent,
          secondary = row === 0 ? (odd ? primaryYarn : accent) : odd ? accent : primaryYarn;
        const rings = ornate ? 11 : detailed ? 9 : 6;
        diamond(x, y, rings, primary);
        diamond(x, y, rings - 1, ornate ? shadow : groundColor);
        diamond(x, y, rings - 2, primary);
        diamond(x, y, rings - 4, contrast);
        if (rings >= 9) {
          diamond(x, y, rings - 5, shadow);
          diamond(x, y, rings - 7, secondary);
        }
        if (row === 0) flower(x, y, odd ? centerYarn : contrast, shadow, detailed ? 2.4 : 1.5);
        else cross(x, y, highlight, 2);
      }
    }
    ctx.restore();
  }
  if (pattern === "Silk road") {
    frame(groundColor, primaryYarn, contrast);
    for (let i = 0; i < 9; i++) {
      const x = 16 + 32 * i,
        color = [accent, highlight, contrast, highlight][i % 4]!;
      if (detailed)
        for (const s of [-1, 1]) {
          for (let j = 0; j < 7; j++) {
            const xx = x - 12 + 4 * j;
            const yy = 42 + s * (15 - 2 * Math.abs(3 - j));
            rect(xx - 2, yy - 1, 4, 2, color);
          }
        }
      knot(x, 42, ornate ? 5 : detailed ? 4 : 3, color, shadow, i % 2 === 0 ? accent : primaryYarn);
      dot(x, 42, 3, i % 3 === 1 ? centerYarn : contrast);
      if (i < 8) {
        const xx = x + 16;
        for (const s of [-1, 1]) {
          if (ornate) cross(xx, 42 + s * 11, contrast, 1.5);
        }
        diamond(xx, 42, 2, primaryYarn);
        dot(xx, 42, 2, contrast);
      }
    }
  }

  if (pattern === "Pomegranate orchard") {
    frame(groundColor, shadow, contrast);
    for (const x of [48, 144, 240]) {
      const radius = ornate ? 10 : detailed ? 9 : 7;
      for (let t = -radius; t <= radius; t++) {
        const halfWidth = Math.min(radius, radius + 4 - Math.abs(t)) * 2;
        rect(x - halfWidth, 43 + 2 * t, 2 * halfWidth, 2, contrast);
        rect(x - halfWidth + 2, 43 + 2 * t, 2 * halfWidth - 4, 2, primaryYarn);
      }
      for (const dir of [-1, 1]) {
        dot(x + dir * 6, 42 - 2 * radius, 4, contrast);
        dot(x + dir * 8, 40 - 2 * radius, 4, contrast);
        if (ornate) for (const h of [-1, 1]) dot(x + dir * 12, 44 + h * 8, 3, contrast);
        const bird = x + dir * 32;
        rect(bird - 6, 41, 12, 10, accent);
        rect(bird - 4, 51, 8, 2, accent);
        rect(bird - dir * 4 - 2, 33, 4, 10, accent);
        dot(bird - dir * 4, 32, 8, contrast);
        dot(bird - dir * 4, 32, 2, shadow);
        dot(bird - dir * 10, 33, 4, highlight);
        for (let j = 0; j < 4; j++) dot(bird + dir * (6 + j * 2), 46 - 2 * j, 4, accent);
        dot(bird, 45, 4, contrast);
        rect(bird - 1, 53, 2, 6, contrast);
        rect(bird - 3, 58, 6, 2, contrast);
        if (ornate) flower(bird + dir * 6, 22, highlight, contrast);
      }
      dot(x, 41 - 2 * radius, 4, contrast);
      knot(x, 44, detailed ? 6 : 4, shadow, accent, centerYarn);
      if (detailed) flower(x, 44, contrast, centerYarn, 1.7);
    }
  }

  // The lower edge shows this week’s mix even before the first finish today.
  const total = work + personal + own;
  if (total) {
    const split = Math.round((width * work) / total),
      end = Math.round((width * (work + personal)) / total);
    rect(0, bottom - 2, split, 2, highlight);
    rect(split, bottom - 2, end - split, 2, accent);
    rect(end, bottom - 2, width - end, 2, primaryYarn);
  }
  textile(top, bottom);
}
