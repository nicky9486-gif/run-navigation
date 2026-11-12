/** [경도, 위도] 두 점 사이 거리(m) */
export function distanceM([x1, y1]: [number, number], [x2, y2]: [number, number]): number {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (y2 - y1) * rad
  const dLng = (x2 - x1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(y1 * rad) * Math.cos(y2 * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}
