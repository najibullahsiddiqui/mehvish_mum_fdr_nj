export type MotionCardKind = "number_reveal" | "comparison_bars" | "map_pin" | "quote";

export function renderMotionCardSvg(kind: MotionCardKind, payload: Record<string, string | number>) {
  const title = String(payload.title || "Fact");
  const value = String(payload.value || "");
  if (kind === "number_reveal") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="100%" height="100%" fill="#0f172a"/><text x="540" y="760" fill="#fff" font-size="56" text-anchor="middle" font-family="Arial">${title}</text><text x="540" y="920" fill="#38bdf8" font-size="120" text-anchor="middle" font-family="Arial">${value}</text></svg>`;
  }
  if (kind === "comparison_bars") {
    const left = Number(payload.left || 40);
    const right = Number(payload.right || 70);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="100%" height="100%" fill="#111827"/><text x="540" y="300" fill="#fff" font-size="48" text-anchor="middle">${title}</text><rect x="180" y="500" width="${left * 8}" height="80" fill="#22c55e"/><rect x="180" y="650" width="${right * 8}" height="80" fill="#ef4444"/></svg>`;
  }
  if (kind === "map_pin") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="100%" height="100%" fill="#1e293b"/><circle cx="540" cy="860" r="42" fill="#f59e0b"/><text x="540" y="980" fill="#fff" font-size="42" text-anchor="middle">${title}</text></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="100%" height="100%" fill="#312e81"/><text x="120" y="400" fill="#fff" font-size="52" font-family="Georgia">${title}</text><text x="120" y="520" fill="#c4b5fd" font-size="40" font-family="Georgia">"${value}"</text></svg>`;
}