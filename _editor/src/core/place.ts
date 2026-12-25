type Box = { x: number; y: number; width: number; height: number }
/** 창 위쪽(잡고 옮기는 줄)이 어느 모니터에든 잡을 만큼 보이는지 */
export const seen = (b: Box, areas: Box[]) => [b?.x, b?.y, b?.width, b?.height].every(Number.isFinite) && b.width > 0 && b.height > 0
  && areas.some(a => Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 120 && b.y >= a.y - 10 && b.y <= a.y + a.height - 40)
