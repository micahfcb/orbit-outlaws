import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, step, arenaInfo, type Game, type Input, type Power } from '../src/game.ts'
const idle: Input = { steer: 0, turbo: false, tap: false, power: false }
function advance(g: Game, ticks: number, input = idle) { for (let i = 0; i < ticks; i++) step(g, input) }
function pair(): Game {
  const g = createGame({ arena: 'ice', walls: true, teams: false })
  for (const c of g.cars) { c.fallen = c.id > 1; c.freeze = 1000 }
  Object.assign(g.cars[0]!, { x: 0, z: 0, a: 0 })
  Object.assign(g.cars[1]!, { x: 20, z: 0, a: Math.PI })
  return g
}
test('spawn contract, independent config, working-car team counts', () => {
  const config = { arena: 'lava' as const, walls: false, teams: true }
  const g = createGame(config)
  assert.equal(g.cars.length, 8)
  assert.deepEqual(g.cars.map(c => c.team), [0, 0, 0, 0, 1, 1, 1, 1])
  assert.equal(g.cars[0]!.fuel, 0)
  assert.equal(g.cars[0]!.power, null)
  config.walls = true; assert.equal(g.config.walls, false)
  for (const c of g.cars.slice(4)) c.hp = 0
  step(g, idle); assert.equal(g.winner, 0)
  const time = g.time; step(g, idle); assert.equal(g.time, time)
})
test('charge arrives at exactly fourteen seconds; top-ups preserve occupied power', () => {
  const g = pair(); advance(g, 839)
  assert.equal(g.cars[0]!.power, null)
  step(g, idle); assert.equal(g.cars[0]!.fuel, 20); assert.ok(g.cars[0]!.power)
  assert.equal(g.events.filter(e => e.kind === 'charge').length, 2)
  const held = g.cars[0]!.power
  g.cars[0]!.fuel = 3; advance(g, 840)
  assert.equal(g.cars[0]!.power, held); assert.equal(g.cars[0]!.fuel, 20)
  step(g, idle); assert.equal(g.events.length, 0)
})
test('turbo tap spends one second; hold consumes fuel in real time', () => {
  const g = pair(), c = g.cars[0]!
  c.freeze = 0; c.fuel = 20
  step(g, { ...idle, tap: true }); advance(g, 59)
  assert.ok(Math.abs(c.fuel - 19) < 1e-8)
  advance(g, 30); assert.ok(Math.abs(c.fuel - 19) < 1e-8)
  advance(g, 120, { ...idle, turbo: true })
  assert.ok(Math.abs(c.fuel - 17) < 1e-8)
  assert.ok(c.boosting)
})
test('front, side and rear damage ignore velocity and turbo', () => {
  for (const [x, z, expected] of [[0, -2.8, 40], [2.8, 0, 25], [0, 2.8, 15]]) for (const velocity of [0, 6, 25]) {
    const g = pair(), c = g.cars[0]!, other = g.cars[1]!
    Object.assign(other, { x, z, fuel: 20, vx: x === 0 ? velocity : 0, vz: x === 0 ? 0 : velocity })
    step(g, { ...idle, turbo: true })
    assert.equal(c.hp, 100 - expected!)
    assert.equal(g.events.find(e => e.id === 0 && e.kind === 'hit')?.damage, expected)
  }
})
test('one damage event per contact, then damage after separation', () => {
  const g = pair(), a = g.cars[0]!, b = g.cars[1]!
  b.x = 2.8; b.z = 0
  step(g, idle); const hp = a.hp
  for (let i = 0; i < 10; i++) { a.x = 0; a.z = 0; b.x = 2.8; b.z = 0; step(g, idle) }
  assert.equal(a.hp, hp)
  b.x = 15; step(g, idle)
  a.x = 0; a.z = 0; b.x = 2.8; b.z = 0; step(g, idle)
  assert.equal(a.hp, hp - 25)
})
test('friendly contact shoves without damage; shield and ghost block hits', () => {
  for (const mode of ['team', 'shield', 'ghost']) {
    const g = pair(), a = g.cars[0]!, b = g.cars[1]!
    b.x = 2.8
    if (mode === 'team') b.team = a.team
    if (mode === 'shield') a.shield = 4
    if (mode === 'ghost') a.ghost = 4
    step(g, idle); assert.equal(a.hp, 100)
    if (mode === 'ghost') assert.equal(b.hp, 100)
    else assert.ok(Math.hypot(a.vx, a.vz) > 0)
  }
})
test('simultaneous final engine wreck is a draw', () => {
  const g = pair(), a = g.cars[0]!, b = g.cars[1]!
  a.hp = 40; b.hp = 40; b.x = 0; b.z = -2.8; b.a = Math.PI
  step(g, idle)
  assert.equal(a.hp, 0); assert.equal(b.hp, 0); assert.equal(g.winner, -1)
  assert.equal(g.events.filter(e => e.kind === 'wreck').length, 2)
})
test('wrecks retain steering and utility, deal half damage, and cannot repair or turbo', () => {
  const g = pair(), a = g.cars[0]!, b = g.cars[1]!
  // A third working opponent keeps the round alive after the utility wreck acts.
  g.cars[2]!.fallen = false; g.cars[2]!.x = -25
  a.hp = 0; a.freeze = 0; a.fuel = 20; a.power = 'repair'; b.x = 2.8
  step(g, { steer: 1, turbo: true, tap: true, power: true })
  assert.equal(b.hp, 87.5); assert.equal(a.hp, 0); assert.equal(a.fuel, 0)
  assert.equal(a.power, null); assert.equal(a.boosting, false); assert.ok(a.a > 0)
  a.power = 'shield'; step(g, { ...idle, power: true }); assert.equal(a.shield, 5)
  advance(g, 838); assert.notEqual(a.power, 'repair')
})
test('each power has its intended effect and is consumed once', () => {
  for (const power of ['shield', 'ghost', 'repair', 'magnet', 'shockwave', 'freeze'] as Power[]) {
    const g = pair(), a = g.cars[0]!, b = g.cars[1]!
    a.hp = 50; a.power = power; b.x = 0; b.z = -10
    step(g, { ...idle, power: true })
    assert.equal(a.power, null)
    assert.equal(g.events.filter(e => e.kind === 'power').length, 1)
    if (power === 'repair') assert.equal(a.hp, 85)
    if (power === 'shield') assert.equal(a.shield, 5)
    if (power === 'ghost') assert.equal(a.ghost, 5)
    if (power === 'freeze') assert.ok(b.freeze <= 2.6 && b.freeze > 2.5)
    if (power === 'magnet') assert.ok(b.vz > 0)
    if (power === 'shockwave') assert.ok(b.vz < 0)
  }
})
test('freeze targets the nearest visible rival in front', () => {
  const g = pair(), a = g.cars[0]!, b = g.cars[1]!, back = g.cars[2]!
  back.fallen = false; back.x = 0; back.z = 5; back.freeze = 0
  b.x = 0; b.z = -15; b.freeze = 0
  a.power = 'freeze'; step(g, { ...idle, power: true })
  assert.ok(b.freeze > 2.5); assert.equal(back.freeze, 0)
})
test('open edges permit falls and ghost does not prevent them; both walls contain cars', () => {
  for (const walls of [true, false]) for (const inner of [true, false]) {
    const g = pair(); g.config.arena = 'lava'; g.config.walls = walls
    const a = g.cars[0]!; a.x = inner ? 5 : 45; a.z = 0; a.ghost = 5
    step(g, idle)
    assert.equal(a.fallen, !walls)
    if (walls) assert.ok(Math.hypot(a.x, a.z) >= 12.49 && Math.hypot(a.x, a.z) <= 36.51)
  }
})
test('crumble warnings precede floor loss and Wreck It keeps its floor', () => {
  const g = pair(); g.config.arena = 'crumble'; g.config.walls = false
  g.time = 23.9; assert.deepEqual(arenaInfo(g), { outer: 38, inner: 0, warning: 0 })
  g.time = 24; assert.deepEqual(arenaInfo(g), { outer: 38, inner: 0, warning: 34 })
  g.time = 27; assert.deepEqual(arenaInfo(g), { outer: 34, inner: 0, warning: 0 })
  g.time = 200; assert.equal(arenaInfo(g).outer, 22)
  g.config.walls = true; assert.equal(arenaInfo(g).outer, 38)
})
test('untouched tangent start is forgiving across every arena', () => {
  for (const arena of ['lava', 'ice', 'crumble'] as const) {
    const g = createGame({ arena, walls: false, teams: true })
    advance(g, 14 * 60)
    assert.equal(g.cars[0]!.fallen, false, arena)
    assert.ok(g.time > 13.99, arena)
    assert.ok(g.cars[0]!.power, arena)
  }
})

// A deliberately simple external driver exercises the same public input API as the UI.
function autoDrive(g: Game): Input {
  const c = g.cars[0]!, info = arenaInfo(g)
  const targets = g.cars.filter(e => e.team !== c.team && !e.fallen && e.hp > 0 && e.ghost <= 0)
  targets.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))
  const target = targets[0]
  let tx = target ? target.x + target.vx * .3 : 0
  let tz = target ? target.z + target.vz * .3 : 0
  const r = Math.hypot(c.x, c.z)
  if (r > info.outer - 8) { tx = c.x * .4 - c.z * .2; tz = c.z * .4 + c.x * .2 }
  if (info.inner) {
    const dx = tx - c.x, dz = tz - c.z
    const k = Math.max(0, Math.min(1, -(c.x * dx + c.z * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(c.x + dx * k, c.z + dz * k) < info.inner + 4) {
      const a = Math.atan2(c.x, c.z) + .6
      tx = Math.sin(a) * 20; tz = Math.cos(a) * 20
    }
  }
  const delta = Math.atan2(tx - c.x, -(tz - c.z)) - c.a
  const error = Math.atan2(Math.sin(delta), Math.cos(delta))
  return { steer: Math.max(-1, Math.min(1, error * 1.7)), turbo: Math.abs(error) < .2 && r < info.outer - 8, tap: false, power: c.power === 'repair' ? c.hp < 80 : true }
}

test('192 seeded rounds finish in every mode with unattended and automated Nova', () => {
  const originalRandom = Math.random
  let seed = 351
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  try {
    for (const arena of ['lava', 'ice', 'crumble'] as const) for (const walls of [false, true]) for (const teams of [false, true]) {
      for (const automated of [false, true]) for (let round = 0; round < 8; round++) {
        const g = createGame({ arena, walls, teams })
        for (let tick = 0; tick < 180 * 60 && g.winner === null; tick++) step(g, automated ? autoDrive(g) : idle)
        assert.notEqual(g.winner, null, `${arena}, walls=${walls}, teams=${teams}, auto=${automated}, round=${round}`)
        for (const c of g.cars) {
          assert.ok([c.x, c.z, c.a, c.vx, c.vz, c.fuel].every(Number.isFinite))
          assert.ok(c.hp >= 0 && c.hp <= 100)
          assert.ok(c.fuel >= 0 && c.fuel <= 20)
        }
      }
    }
  } finally { Math.random = originalRandom }
})
