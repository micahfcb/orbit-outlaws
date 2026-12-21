/** The authoritative 60 Hz Orbit Outlaws simulation. Units: metres and seconds. */
export type Arena = 'lava' | 'ice' | 'crumble'
export type Power = 'shield' | 'magnet' | 'shockwave' | 'freeze' | 'repair' | 'ghost'
export type Config = { arena: Arena; teams: boolean; walls: boolean }
export type Car = { id: number; team: number; x: number; z: number; a: number; vx: number; vz: number; hp: number; fallen: boolean; fuel: number; boosting: boolean; power: Power | null; shield: number; ghost: number; freeze: number; hit: number }
export type GameEvent = { kind: 'hit' | 'wreck' | 'fall' | 'power' | 'charge'; id: number; x: number; z: number; power?: Power; damage?: number }
export type Game = { config: Config; cars: Car[]; time: number; winner: number | null; events: GameEvent[] }
export type Input = { steer: number; turbo: boolean; tap: boolean; power: boolean }

const DT = 1 / 60
const RADIUS = 1.5
const POWERS: Power[] = ['shield', 'magnet', 'shockwave', 'freeze', 'repair', 'ghost']
type State = { contacts: Set<string>; bursts: number[]; magnets: number[]; seed: number }
const states = new WeakMap<Game, State>()
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
function random(s: State) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296 }
function state(game: Game): State {
  let s = states.get(game)
  if (!s) { s = { contacts: new Set(), bursts: Array(8).fill(0), magnets: Array(8).fill(0), seed: 173 }; states.set(game, s) }
  return s
}
function event(g: Game, c: Car, kind: GameEvent['kind'], extra: Partial<GameEvent> = {}) { g.events.push({ kind, id: c.id, x: c.x, z: c.z, ...extra }) }

export function createGame(config: Config): Game {
  const cars: Car[] = Array.from({ length: 8 }, (_, id) => {
    const theta = id * Math.PI / 4
    // Parallel tangent starts leave clear space to learn before the first meeting.
    return { id, team: config.teams ? (id < 4 ? 0 : 1) : id, x: Math.sin(theta) * 26, z: Math.cos(theta) * 26, a: Math.PI / 2 - theta,
      vx: 0, vz: 0, hp: 100, fallen: false, fuel: 0, boosting: false, power: null, shield: 0, ghost: 0, freeze: 0, hit: 0 }
  })
  const g: Game = { config: { ...config }, cars, time: 0, winner: null, events: [] }
  state(g).seed = Math.floor(Math.random() * 4294967296)
  return g
}

export function arenaInfo(game: Game): { outer: number; inner: number; warning: number } {
  if (game.config.arena !== 'crumble' || game.config.walls) return { outer: 38, inner: game.config.arena === 'lava' ? 11 : 0, warning: 0 }
  // Three seconds of visible warning precedes each loss of an outer ring.
  const losses = Math.min(4, Math.max(0, Math.floor((game.time - 27) / 18) + 1))
  const outer = 38 - losses * 4
  const next = 27 + losses * 18
  return { outer, inner: 0, warning: losses < 4 && game.time >= next - 3 ? outer - 4 : 0 }
}

function activate(g: Game, c: Car, s: State) {
  const p = c.power
  if (!p || c.fallen || (c.hp <= 0 && p === 'repair')) return
  c.power = null
  event(g, c, 'power', { power: p })
  if (p === 'shield') c.shield = 5
  if (p === 'ghost') c.ghost = 5
  if (p === 'magnet') s.magnets[c.id] = 5
  if (p === 'repair') c.hp = Math.min(100, c.hp + 35)
  const enemies = g.cars.filter(e => !e.fallen && e.team !== c.team && e.ghost <= 0)
  if (p === 'shockwave') for (const e of enemies) {
    const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz)
    if (d < 16 && d > .01) { const force = 23 * (1 - d / 24); e.vx += dx / d * force; e.vz += dz / d * force; e.hit = .3 }
  }
  if (p === 'freeze') {
    const target = enemies.filter(e => {
      const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz)
      return d < 28 && (dx * Math.sin(c.a) - dz * Math.cos(c.a)) / Math.max(.01, d) > .25
    }).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0]
    if (target) target.freeze = 2.6
  }
}

function bot(g: Game, c: Car): Input {
  const info = arenaInfo(g), r = Math.hypot(c.x, c.z)
  const rivals = g.cars.filter(e => e.id !== c.id && !e.fallen && e.hp > 0 && e.team !== c.team && e.ghost <= 0)
  const aggression = g.time > 45 ? 1 : .8
  const target = rivals.sort((a, b) => {
    const score = (e: Car) => Math.hypot(e.x - c.x, e.z - c.z) + e.hp * .035 + (e.id === (c.id + 3) % 8 ? -4 : 0)
    return score(a) - score(b)
  })[0]
  let tx: number, tz: number
  if (g.time < 8 + (c.id % 3) * .65) {
    const t = Math.atan2(c.x, c.z) + .65
    tx = Math.sin(t) * 25; tz = Math.cos(t) * 25
  } else if (target) {
    const lead = clamp(Math.hypot(target.x - c.x, target.z - c.z) / 15, .2, 1.6)
    tx = target.x + target.vx * lead; tz = target.z + target.vz * lead
    if (g.time > 45) {
      // Cut across a circling rival's path instead of following forever on ice.
      const turn = (target.x * target.vz - target.z * target.vx) / Math.max(100, target.x * target.x + target.z * target.z)
      const prediction = clamp(Math.hypot(target.x - c.x, target.z - c.z) / 10 + 1.1, 1.3, 3)
      const turnAngle = turn * prediction
      tx = target.x * Math.cos(turnAngle) - target.z * Math.sin(turnAngle)
      tz = target.x * Math.sin(turnAngle) + target.z * Math.cos(turnAngle)
    }
    const tr = Math.hypot(tx, tz)
    if (tr > info.outer - 5) { tx *= (info.outer - 5) / tr; tz *= (info.outer - 5) / tr }
    // Aim around the lava hole rather than straight across it.
    const dx = tx - c.x, dz = tz - c.z, length = dx * dx + dz * dz
    const t = clamp(-(c.x * dx + c.z * dz) / Math.max(1, length), 0, 1)
    if (info.inner && Math.hypot(c.x + dx * t, c.z + dz * t) < info.inner + 4) {
      const theta = Math.atan2(c.x, c.z) + ((c.id % 3 === 0) ? -.65 : .65)
      tx = Math.sin(theta) * (info.inner + 8); tz = Math.cos(theta) * (info.inner + 8)
    }
  } else { tx = -c.z * .7; tz = c.x * .7 }
  if (r > info.outer - 5 || (info.warning && r > info.warning - 3)) { tx = c.x * .4 - c.z * .2; tz = c.z * .4 + c.x * .2 }
  if (r < info.inner + 4 && info.inner) { tx = c.x * 2 + c.z * .4; tz = c.z * 2 - c.x * .4 }
  const error = angle(Math.atan2(tx - c.x, -(tz - c.z)) - c.a)
  const distance = target ? Math.hypot(target.x - c.x, target.z - c.z) : 100
  const use = c.power === 'repair' ? c.hp < 80 : c.power === 'shield' ? distance < 11 : c.power === 'freeze' ? Math.abs(error) < .45 && distance < 25 : c.power === 'ghost' ? c.hp < 45 || r > info.outer - 4 : distance < 15
  return { steer: clamp(error * 1.7, -1, 1), turbo: !!target && Math.abs(error) < (g.time > 45 ? .5 : .22) && distance > 6 && distance < 30 && r < info.outer - (g.time > 45 ? 5 : 8) && aggression > .7, tap: false, power: use }
}

function damage(g: Game, victim: Car, source: Car, sourceHp: number) {
  if (victim.hp <= 0 || victim.shield > 0 || victim.team === source.team) return
  const dx = source.x - victim.x, dz = source.z - victim.z, d = Math.max(.001, Math.hypot(dx, dz))
  const nose = (dx * Math.sin(victim.a) - dz * Math.cos(victim.a)) / d
  const amount = (nose >= Math.SQRT1_2 ? 40 : nose <= -Math.SQRT1_2 ? 15 : 25) * (sourceHp <= 0 ? .5 : 1)
  victim.hp = Math.max(0, victim.hp - amount); victim.hit = .3
  event(g, victim, 'hit', { damage: amount })
  if (victim.hp === 0) {
    victim.fuel = 0; victim.boosting = false
    if (victim.power === 'repair') victim.power = null
    event(g, victim, 'wreck')
  }
}

export function step(game: Game, input: Input): void {
  game.events.length = 0
  if (game.winner !== null) return
  const s = state(game), oldTime = game.time
  game.time += DT
  const info = arenaInfo(game)
  const charge = Math.floor((game.time + 1e-7) / 14) > Math.floor((oldTime + 1e-7) / 14)
  for (const c of game.cars) {
    if (c.fallen) continue
    for (const key of ['shield', 'ghost', 'freeze', 'hit'] as const) c[key] = Math.max(0, c[key] - DT)
    s.magnets[c.id] = Math.max(0, s.magnets[c.id] - DT)
    s.bursts[c.id] = Math.max(0, s.bursts[c.id] - DT)
    if (charge) {
      if (c.hp > 0) c.fuel = 20
      if (!c.power) {
        const choices = c.hp > 0 ? POWERS : POWERS.filter(p => p !== 'repair')
        c.power = choices[Math.floor(random(s) * choices.length)]!
      }
      event(game, c, 'charge')
    }
    const drive = c.id === 0 ? input : bot(game, c)
    if (drive.power) activate(game, c, s)
    if (c.hp <= 0) { c.fuel = 0; if (c.power === 'repair') c.power = null }
    if (drive.tap && c.hp > 0) s.bursts[c.id] = Math.min(1, c.fuel)
    c.boosting = c.hp > 0 && c.freeze <= 0 && c.fuel > 0 && (drive.turbo || s.bursts[c.id] > 0)
    if (c.boosting) c.fuel = Math.max(0, c.fuel - DT)
    let steer = clamp(Number.isFinite(drive.steer) ? drive.steer : 0, -1, 1)
    // A light rim assist saves an untouched start, while deliberate steering wins.
    const r = Math.hypot(c.x, c.z)
    const radial = r > .01 ? (Math.sin(c.a) * c.x - Math.cos(c.a) * c.z) / r : 0
    if (!game.config.walls && c.id === 0 && Math.abs(steer) < .15 && c.freeze <= 0) {
      let target: number | null = null
      if (r > info.outer - 10) {
        const side = (Math.sin(c.a) * c.z + Math.cos(c.a) * c.x) >= 0 ? 1 : -1
        const pull = clamp((r - (info.outer - 11)) * .14, .15, 1.1)
        target = Math.atan2(c.z * side - c.x * pull, c.x * side + c.z * pull)
      }
      if (info.inner && r < info.inner + 8 && radial < -.05) target = Math.atan2(c.x - c.z, -c.z - c.x)
      if (target !== null) steer += clamp(angle(target - c.a), -.65, .65)
    }
    if (c.freeze <= 0) c.a = angle(c.a + steer * (c.boosting ? 1.6 : 2.05) * DT)
    const speed = c.freeze > 0 ? 0 : c.hp <= 0 ? 4.5 : c.boosting ? 18 : 9.8 + (c.id ? Math.sin(c.id * 7.1) * .7 : 0)
    const grip = game.config.arena === 'ice' ? 1.35 : 3.5
    const blend = 1 - Math.exp(-grip * DT)
    c.vx += (Math.sin(c.a) * speed - c.vx) * blend
    c.vz += (-Math.cos(c.a) * speed - c.vz) * blend
    if (c.freeze > 0) { c.vx *= .86; c.vz *= .86 }
    c.x += c.vx * DT; c.z += c.vz * DT
  }
  for (const c of game.cars) if (!c.fallen && s.magnets[c.id]! > 0) for (const e of game.cars) {
    const dx = c.x - e.x, dz = c.z - e.z, d = Math.hypot(dx, dz)
    if (!e.fallen && e.team !== c.team && e.ghost <= 0 && d < 19 && d > 2) { e.vx += dx / d * 11 * DT; e.vz += dz / d * 11 * DT }
  }
  for (let i = 0; i < game.cars.length; i++) for (let j = i + 1; j < game.cars.length; j++) {
    const a = game.cars[i]!, b = game.cars[j]!, key = `${i}:${j}`
    const dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz)
    if (a.fallen || b.fallen || a.ghost > 0 || b.ghost > 0 || dist > RADIUS * 2 + .4) { s.contacts.delete(key); continue }
    if (dist >= RADIUS * 2) continue
    if (!s.contacts.has(key)) {
      // Snapshot both sources: a simultaneous final head-on wreck is a draw.
      const ahp = a.hp, bhp = b.hp
      damage(game, a, b, bhp)
      damage(game, b, a, ahp)
      s.contacts.add(key)
    }
    const nx = dist > .001 ? dx / dist : 1, nz = dist > .001 ? dz / dist : 0
    const overlap = (3 - dist) / 2 + .005
    a.x -= nx * overlap; a.z -= nz * overlap; b.x += nx * overlap; b.z += nz * overlap
    const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
    if (closing > -.4) {
      const impulse = Math.max(2, closing * .78 + 1.5)
      a.vx -= nx * impulse; a.vz -= nz * impulse; b.vx += nx * impulse; b.vz += nz * impulse
    }
  }
  for (const c of game.cars) {
    if (c.fallen) continue
    const r = Math.hypot(c.x, c.z)
    if (game.config.walls) {
      const edge = r > info.outer - RADIUS ? info.outer - RADIUS : info.inner && r < info.inner + RADIUS ? info.inner + RADIUS : null
      if (edge !== null) {
        const nx = r > .001 ? c.x / r : 1, nz = r > .001 ? c.z / r : 0
        c.x = nx * edge; c.z = nz * edge
        const radial = c.vx * nx + c.vz * nz
        if ((edge === info.outer - RADIUS && radial > 0) || (edge === info.inner + RADIUS && radial < 0)) { c.vx -= nx * radial * 1.65; c.vz -= nz * radial * 1.65 }
      }
    } else if (r > info.outer + .8 || (info.inner && r < info.inner - .7)) {
      c.fallen = true; c.boosting = false; c.fuel = 0; event(game, c, 'fall')
    }
  }
  const teams = new Set(game.cars.filter(c => !c.fallen && c.hp > 0).map(c => c.team))
  if (teams.size <= 1) game.winner = teams.size === 0 ? -1 : [...teams][0]!
}
