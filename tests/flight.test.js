import test from 'node:test'
import assert from 'node:assert/strict'
import { MathUtils, Quaternion, Vector3 } from '../vendor/three.min.js'
import { flightCamera } from '../src/flight.js'

const turn = (x,y,z,angle) => new Quaternion().setFromAxisAngle(new Vector3(x,y,z).normalize(),angle)
const over = (yaw,tilt) => turn(0,0,1,yaw).multiply(turn(1,0,0,tilt))
const rotation = turn(-.8,.5,-.3,.32)

// The same timing as in scene.js. The console turns once the table has faded.
function fly(yaw,tilt,aim) {
  const frames = []
  for (let i=0;i<=90;i++) {
    const t = i/90, focus = t*t*t*(10+t*(6*t-15))
    const console = new Quaternion().slerp(rotation,MathUtils.smoothstep(focus,.4,1))
    const camera = aim(over(yaw,tilt),console,focus,yaw,tilt)
    frames.push({camera,seen:camera.clone().invert().multiply(console)})
  }
  return frames
}
const direct = (desk,console,focus) => flightCamera(new Quaternion(),desk,rotation,console,focus)

function motion(frames) {
  const steps = frames.slice(1).map(({seen},i) => {
    const step = seen.clone().multiply(frames[i].seen.clone().invert())
    if (step.w<0) step.set(-step.x,-step.y,-step.z,-step.w)
    const axis = new Vector3(step.x,step.y,step.z)
    return {angle:2*Math.atan2(axis.length(),step.w),axis:axis.normalize()}
  })
  const fastest = Math.max(...steps.map(s=>s.angle))
  const visible = steps.filter(s=>s.angle>fastest*.1)
  let veer = 0
  for (const a of visible) for (const b of visible) veer = Math.max(veer,a.axis.angleTo(b.axis))
  const speeds = steps.map(s=>s.angle), top = speeds.indexOf(fastest)
  const onePeak = speeds.every((s,i) => !i || (i<=top ? s>=speeds[i-1]-1e-6 : s<=speeds[i-1]+1e-6))
  return {veer,onePeak}
}

test('The console turns about a single axis on its way to inspection', () => {
  for (const [yaw,tilt] of [[.403,.696],[.403+Math.PI/4,.888],[.403-Math.PI/4,.504]]) {
    const {veer,onePeak} = motion(fly(yaw,tilt,direct))
    assert.ok(veer<.01,`veers by ${veer} rad`)
    assert.ok(onePeak)
  }
  // Straightening the camera separately from the console is what used to veer.
  const separate = (desk,console,focus,yaw,tilt) => over(yaw*(1-focus),tilt*(1-focus))
  assert.ok(motion(fly(.403,.696,separate)).veer>1)
})

test('The flight starts at the desk view and ends straight above the pivot', () => {
  const frames = fly(.403,.696,direct)
  assert.ok(frames[0].camera.angleTo(over(.403,.696))<1e-6)
  assert.ok(frames.at(-1).camera.angleTo(new Quaternion())<1e-6)
  assert.ok(frames.at(-1).seen.angleTo(rotation)<1e-6)
})
