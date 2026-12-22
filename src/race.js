export const bonuses = [200, 500, 1000, 1200, 1500, 2200, 2500]
export const lapEnd = 2999
export const fastest = 125
export const depth = 6

// Bit 0 is the left lane. Zero is an empty row.
const waves = {
  a: [0b001, 0b010, 0b100, 0b101],
  b: [0b001, 0b010, 0b100, 0b101, 0b011, 0b110]
}

export function tickLength(speed, total) {
  const progress = total / 1200
  return Math.max(fastest, Math.ceil(350 - 12 * (speed - 1) - (350 - fastest) * progress))
}

export class Race {
  mode = null
  speed = 1
  rows = new Array(depth)
  phase = 'off'
  holding = false

  constructor({random = Math.random, best = {a: 0, b: 0}, record = () => {}} = {}) {
    this.random = random
    this.record = record
    this.best = best
    this.reset()
  }

  reset() {
    this.rows.fill(0)
    this.lane = 2
    this.score = 0
    this.total = 0
    this.lives = 3
    this.steps = 0
    this.blinks = 0
  }

  get waiting() {
    return this.phase === 'ready' || this.phase === 'over'
  }

  // Only phase transitions and timer ticks schedule another deadline.
  // Steering can never postpone a collision.
  get delay() {
    switch (this.phase) {
      case 'grid': return this.gridDuration
      case 'starting': return 1000
      case 'racing': return tickLength(this.speed, this.total)
      case 'crash': return 2050
      case 'bonus':
      case 'lap': return 150
      default: return null
    }
  }

  press(id) {
    if (this.phase === 'racing') {
      if (id === 'left') this.lane = Math.max(0, this.lane - 1)
      if (id === 'right') this.lane = Math.min(2, this.lane + 1)
      return
    }
    if (this.holding || !(this.waiting || this.phase === 'off')) return
    if (id === 'game_a' || id === 'game_b') {
      this.mode = id === 'game_a' ? 'a' : 'b'
      this.phase = 'ready'
      this.reset()
    } else if (this.waiting && id === 'speed') {
      this.speed = this.speed % 16 + 1
      this.phase = 'ready'
      this.reset()
    } else if (this.waiting && id === 'start') {
      this.holding = true
      return 'record'
    } else return
    return 'select'
  }

  release(id, cancelled = false) {
    if (id !== 'start' || !this.holding) return
    this.holding = false
    if (cancelled) return
    this.reset()
    // Initial grid in the reference runs from 9.80 to 13.03 seconds.
    this.enterGrid(3250)
    return 'start'
  }

  // The three large positions also show remaining attempts before each
  // start. The rightmost car stays lit throughout the three countdown tones.
  enterGrid(duration=3000) {
    this.phase = 'grid'
    this.gridDuration = duration
    this.lane = 2
    this.rows.fill(0)
    this.steps = 0
    this.countdown = 3
  }

  spawn() {
    if (this.rows[0]) return 0
    const possible = waves[this.mode]
    return possible[Math.floor(this.random() * possible.length)]
  }

  advance() {
    switch (this.phase) {
      case 'grid':
        this.phase = 'starting'
        return 'count'
      case 'starting':
        if (--this.countdown > 0) return 'count'
        this.phase = 'racing'
        return 'go'
      case 'crash':
        if (this.lives) this.enterGrid()
        else {
          this.rows.fill(0)
          this.phase = 'over'
        }
        return
      case 'bonus':
      case 'lap':
        // Enter with digits lit, then seven off/on pairs at 150 ms per half.
        if (++this.blinks < 14) return
        if (this.phase === 'lap') this.score = 0
        this.enterGrid(600)
        return
      case 'racing':
        return this.advanceRoad()
      default:
        return
    }
  }

  advanceRoad() {
    const bottom = this.rows[depth - 1]
    if (bottom & (1 << this.lane)) {
      this.lives--
      this.phase = 'crash'
      return 'crash'
    }
    if (bottom) {
      this.score++
      this.total++
      if (this.total > this.best[this.mode]) {
        this.best[this.mode] = this.total
        this.record(this.mode, this.total)
      }
      if (this.score === lapEnd || bonuses.includes(this.score)) {
        this.phase = this.score === lapEnd ? 'lap' : 'bonus'
        this.lives = 3
        this.blinks = 0
        this.rows.fill(0)
        return 'bonus'
      }
    }
    const incoming = this.spawn()
    this.rows.pop()
    this.rows.unshift(incoming)
    this.steps++
    return bottom ? 'point' : 'tick'
  }
}
