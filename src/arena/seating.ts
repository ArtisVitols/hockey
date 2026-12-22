import { RINK } from '../config'

// Seating bowl that runs around the whole rink, corners included. Distances
// `d` are metres outside the boards.
export const ROWS = 16
export const ROW_STEP = 0.85
export const ROW_RISE = 0.48
export const FRONT = 3.1       // wall between the ice-level walkway and the seats
export const FLOOR = 1.72      // height of the first row
const SEAT = 0.6
const AISLE = 14               // every 14th place on a straight is a stairway

export const rowDistance = (row: number) => FRONT + 0.55 + row * ROW_STEP
export const rowHeight = (row: number) => FLOOR + row * ROW_RISE

// `yaw` turns a model that faces +Z towards the ice
export interface Place { x: number, y: number, z: number, yaw: number, row: number }

export function layoutSeats(): { seats: Place[], stairs: Place[] } {
  const seats: Place[] = []
  const stairs: Place[] = []
  const flatX = RINK.halfLength - RINK.cornerRadius
  const flatZ = RINK.halfWidth - RINK.cornerRadius
  for (let row = 0; row < ROWS; row++) {
    const d = rowDistance(row)
    const y = rowHeight(row)
    const put = (list: Place[], x: number, z: number, outX: number, outZ: number) =>
      list.push({ x, y, z, yaw: Math.atan2(-outX, -outZ), row })
    // straights: the same columns in every row, so the stairs line up
    for (const [length, along] of [[flatX * 2, true], [flatZ * 2, false]] as const) {
      const count = Math.floor(length / SEAT)
      for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
        const t = (i + 0.5) * length / count - length / 2
        const list = i % AISLE === AISLE - 1 ? stairs : seats
        if (along) put(list, t, side * (RINK.halfWidth + d), 0, side)
        else put(list, side * (RINK.halfLength + d), t, side, 0)
      }
    }
    // corners: two blocks each, more seats the further back
    const radius = RINK.cornerRadius + d
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const at = (list: Place[], angle: number) => {
        const ox = Math.cos(angle) * sx
        const oz = Math.sin(angle) * sz
        put(list, sx * flatX + ox * radius, sz * flatZ + oz * radius, ox, oz)
      }
      at(stairs, 0.45 / radius)
      at(stairs, Math.PI / 4)
      for (const start of [0.95 / radius, Math.PI / 4 + 0.5 / radius]) {
        const end = start < 0.5 ? Math.PI / 4 - 0.5 / radius : Math.PI / 2 - 0.1 / radius
        const count = Math.floor((end - start) * radius / SEAT)
        for (let i = 0; i < count; i++) at(seats, start + (i + 0.5) * (end - start) / count)
      }
    }
  }
  return { seats, stairs }
}
