import test from 'node:test'
import assert from 'node:assert/strict'
import { MathUtils, Quaternion, Vector3 } from '../vendor/three.min.js'
import { flightCamera, fliesDirect, lean } from '../src/flight.js'

const turn = (x,y,z,angle) => new Quaternion().setFromAxisAngle(new Vector3(x,y,z).normalize(),angle)
const over = (yaw,tilt) => turn(0,0,1,yaw).multiply(turn(1,0,0,tilt))

// The same timing as in scene.js. The console turns once the table has faded.
function fly(yaw,tilt,aim,rotation=lean) {
  const frames = []
  for (let i=0;i<=90;i++) {
    const t = i/90, focus = t*t*t*(10+t*(6*t-15))
    const console = new Quaternion().slerp(rotation,MathUtils.smoothstep(focus,.4,1))
    const camera = aim(over(yaw,tilt),console,focus,yaw,tilt,rotation)
    frames.push({focus,camera,seen:camera.clone().invert().multiply(console)})
  }
  return frames
}
const direct = (desk,console,focus,yaw,tilt,rotation) => flightCamera(new Quaternion(),desk,rotation,console,focus)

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
  assert.ok(frames.at(-1).seen.angleTo(lean)<1e-6)
})

// Directions all around, to turn the inspected console by hand.
const directions = Array.from({length:60},(_,i) => {
  const z = 1-(2*i+1)/60, r = Math.sqrt(1-z*z)
  return [r*Math.cos(2.4*i),r*Math.sin(2.4*i),z]
})
const degree = Math.PI/180

test('The way back is direct up to a turn of 45 degrees', () => {
  const back = {target:'table',focus:1,lift:1,swap:0}
  for (const direction of directions) {
    const turned = angle => turn(...direction,angle*degree).multiply(lean)
    assert.equal(fliesDirect(true,{...back,rotation:turned(44.9)}),true)
    assert.equal(fliesDirect(true,{...back,rotation:turned(45.1)}),false)
  }
})

test('The camera stays high above the table for as long as the table shows', () => {
  const lowest = angle => Math.min(...directions.flatMap(direction =>
    fly(.403,.696,direct,turn(...direction,angle*degree).multiply(lean)).filter(f=>f.focus<.4)
      .map(({camera}) => new Vector3(0,0,1).applyQuaternion(camera).z)))
  // Dragging the desk view tilts the camera to .63 at most.
  assert.ok(lowest(45)>.63)
  assert.ok(lowest(180)<0)
})

test('A flight keeps its path when it turns back midway', () => {
  for (const current of [true,false]) for (const target of ['table','inspect']) for (const focus of [.01,.5,.99]) {
    assert.equal(fliesDirect(current,{target,focus,lift:focus,swap:0,rotation:lean}),current)
  }
})

test('Flights to the game and with another thing in hand keep their own path', () => {
  const desk = {focus:0,lift:0,swap:0,rotation:lean}, close = {...desk,focus:1}, inspection = {...close,lift:1}
  assert.equal(fliesDirect(false,{...desk,target:'inspect'}),true)
  assert.equal(fliesDirect(true,{...desk,target:'close'}),false)
  assert.equal(fliesDirect(false,{...desk,target:'inspect',swap:1}),false)
  for (const target of ['table','inspect']) assert.equal(fliesDirect(true,{...close,target}),false)
  assert.equal(fliesDirect(true,{...inspection,target:'close'}),false)
  assert.equal(fliesDirect(true,{...inspection,target:'table',swap:1}),false)
})
