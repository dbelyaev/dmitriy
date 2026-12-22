// Angular offsets are in radians. Drag distances are fractions of the
// short side of the viewport.
const yawLimit = Math.PI / 4
const fullDrag = .42
const idleGain = .1
const tiltLimit = 11 * Math.PI / 180
const clamp = (angle, limit) => Math.max(-limit, Math.min(limit, angle))

export class TableOrbit {
  constructor() {
    this.reset()
  }

  reset() {
    this.yaw = this.tilt = this.x = this.y = 0
    this.released = null
    this.held = false
    this.capture()
  }

  capture() {
    this.startYaw = this.yaw
    this.startTilt = this.tilt
    this.startX = this.x
    this.startY = this.y
  }

  hold() {
    this.held = true
    this.capture()
  }

  drag(dx, dy) {
    if (!this.held) return
    const yaw = this.startYaw - yawLimit * dx / fullDrag
    this.yaw = clamp(yaw,yawLimit)
    // Consume excess travel at either stop so reversing responds immediately.
    this.startYaw += this.yaw - yaw
    this.tilt = clamp(this.startTilt - tiltLimit * Math.tanh(3.4*dy),tiltLimit)
    const drift = Math.max(0,1-Math.hypot(dx,dy)/.08)
    this.x = this.startX * drift
    this.y = this.startY * drift
  }

  release(now) {
    this.held = false
    this.released = now
    this.capture()
  }

  update(now, reduced) {
    if (this.held) return
    if (reduced) {
      this.reset()
      return
    }

    // Larger turns take longer to settle, independent of the refresh rate.
    const stretch = 1 + Math.abs(this.startYaw)/Math.PI
    const t = this.released === null ? 0 : Math.max(0,now-this.released)/(1000*stretch)
    if (t >= 1.25) this.released = null
    const spring = this.released === null ? 0 :
      Math.exp(-7.5*t) * (Math.cos(7*t) + 7.5/7*Math.sin(7*t))

    // Breathing, grip corrections and a smaller, faster tremor. Translate
    // along the camera's own axes (metres) so the centre also moves.
    const s = now/1000
    const breath = 1.72*s + .42*Math.sin(.73*s)
    const hand = 14.4*s + 1.4*Math.sin(2.15*s)
    const yaw = .008*Math.sin(1.23*s + .55*Math.sin(.81*s))
              + .0025*Math.sin(4.27*s) + .0009*Math.sin(hand)
    const tilt = .010*Math.sin(breath) + .003*Math.sin(5.31*s)
               + .0012*Math.sin(18.2*s + Math.sin(3.1*s))
    const x = .00078*Math.sin(1.39*s + .6*Math.sin(.91*s))
            + .00031*Math.sin(4.71*s + .4) + .00012*Math.cos(hand)
    const y = .00067*Math.cos(breath) + .00025*Math.sin(6.23*s)
            + .00011*Math.sin(17.1*s + .8*Math.sin(2.62*s))
    const sway = idleGain * (1 - spring)
    this.yaw = this.startYaw * spring + yaw * sway
    this.tilt = this.startTilt * spring + tilt * sway
    this.x = this.startX * spring + x * sway
    this.y = this.startY * spring + y * sway
  }
}
