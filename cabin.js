// считаем, как звук колонок гуляет по салону и приходит в каждое ухо
// x вперёд, y влево, z вверх, метры

const ROOM = [2.7, 1.42, 1.15]
const EARS = { driver: [1.45, 1.06, 0.85], passenger: [1.45, 0.36, 0.85], back: [0.5, 0.74, 0.82] }

// колонки левого борта, правые зеркально. громкость в трёх полосах: низ, середина, верх
const SPEAKERS = [
  { at: [2.05, 1.36, 0.3], g: [1, 1, 0.3] },      // дверь
  { at: [2.35, 1.3, 0.78], g: [0, 0.25, 1] },     // пищалка у стойки
  { at: [0.8, 1.36, 0.35], g: [0.8, 0.55, 0.25] } // задняя дверь
]

// сколько звука возвращает каждая стенка в тех же полосах
const WALLS = {
  rear: [0.88, 0.5, 0.3],
  front: [0.9, 0.82, 0.75],
  side: [0.9, 0.76, 0.62],
  floor: [0.88, 0.4, 0.15],
  roof: [0.88, 0.5, 0.25]
}

const SOUND = 343
const REACH = 27 // дальше отражения уже не слышно

function onePole(d, freq, rate) {
  const k = 1 - Math.exp(-2 * Math.PI * freq / rate)
  const out = new Float32Array(d.length)
  let a = 0
  let b = 0
  for (let i = 0; i < d.length; i++) {
    a += (d[i] - a) * k
    b += (a - b) * k
    out[i] = b
  }
  return out
}

function joinBands([low, mid, high], rate) {
  const l = onePole(low, 350, rate)
  const m1 = onePole(mid, 350, rate)
  const m2 = onePole(mid, 3000, rate)
  const h = onePole(high, 3000, rate)
  return l.map((v, i) => v + m2[i] - m1[i] + high[i] - h[i])
}

// side: 0 левый канал, 1 правый. отдаёт прямой звук и отражения, по два уха
function cabinResponse(rate, seat, open, side) {
  const len = Math.ceil((REACH / SOUND + 0.01) * rate)
  const make = () => [0, 1].map(() => [0, 1, 2].map(() => new Float32Array(len)))
  const direct = make()
  const reflected = make()
  const head = EARS[seat]
  const sideWall = WALLS.side.map(v => v * (open ? 0.4 : 1))
  let seed = 11
  const jitter = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  const N = ROOM.map(l => Math.ceil(REACH / 2 / l))

  for (const sp of SPEAKERS) {
    const src = [sp.at[0], side ? ROOM[1] - sp.at[1] : sp.at[1], sp.at[2]]
    for (let nx = -N[0]; nx <= N[0]; nx++) for (let px = 0; px < 2; px++) {
      const x = (px ? -src[0] : src[0]) + 2 * nx * ROOM[0] - head[0]
      if (Math.abs(x) > REACH) continue
      for (let ny = -N[1]; ny <= N[1]; ny++) for (let py = 0; py < 2; py++) {
        const y = (py ? -src[1] : src[1]) + 2 * ny * ROOM[1] - head[1]
        if (x * x + y * y > REACH * REACH) continue
        for (let nz = -N[2]; nz <= N[2]; nz++) for (let pz = 0; pz < 2; pz++) {
          const z = (pz ? -src[2] : src[2]) + 2 * nz * ROOM[2] - head[2]
          if (x * x + y * y + z * z > REACH * REACH) continue

          const hits = [Math.abs(nx - px), Math.abs(nx), Math.abs(ny - py) + Math.abs(ny), Math.abs(nz - pz), Math.abs(nz)]
          const order = hits[0] + hits[1] + hits[2] + hits[3] + hits[4]
          const wobble = order > 2 ? 1 + jitter() * 0.05 : 1 // салон не идеальная коробка
          const g = [0, 1, 2].map(b => sp.g[b] *
            WALLS.rear[b] ** hits[0] * WALLS.front[b] ** hits[1] * sideWall[b] ** hits[2] *
            WALLS.floor[b] ** hits[3] * WALLS.roof[b] ** hits[4])

          for (let ear = 0; ear < 2; ear++) {
            const s = ear ? -1 : 1
            const ey = y - s * 0.085
            const dist = Math.sqrt(x * x + ey * ey + z * z) * wobble
            const facing = (s * y / Math.sqrt(x * x + y * y + z * z) + 1) / 2 // 1 прямо в ухо, 0 за головой
            const shade = [1, 0.6 + 0.4 * facing, 0.2 + 0.8 * facing]
            const pos = dist / SOUND * rate
            const i = Math.floor(pos)
            if (i + 1 >= len) continue
            const f = pos - i
            const fade = 1 - (dist / REACH) ** 4
            const to = (order ? reflected : direct)[ear]
            for (let b = 0; b < 3; b++) {
              const v = g[b] * shade[b] * fade / dist
              to[b][i] += v * (1 - f)
              to[b][i + 1] += v * f
            }
          }
        }
      }
    }
  }
  return { direct: direct.map(e => joinBands(e, rate)), reflected: reflected.map(e => joinBands(e, rate)) }
}
