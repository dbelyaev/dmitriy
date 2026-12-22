import test from 'node:test'
import assert from 'node:assert/strict'
import { TableOrbit } from '../src/orbit.js'

test('A swipe from the middle reaches 45 degrees in either direction and reverses immediately', () => {
  for (const direction of [-1,1]) {
    const orbit = new TableOrbit()
    orbit.update(1000,false)
    orbit.hold()
    orbit.drag(.21*direction,0)
    assert.ok(Math.abs(orbit.yaw+direction*Math.PI/8)<.0012)
    orbit.drag(.44*direction,0)
    assert.equal(orbit.yaw,-direction*Math.PI/4)
    assert.equal(Math.hypot(orbit.x,orbit.y),0)
    orbit.drag(.43*direction,0)
    assert.ok(Math.abs(orbit.yaw)<Math.PI/4-.017)
  }
})

test('Dragging is bounded, holding freezes sway, and re-grabbing stops a return', () => {
  const orbit = new TableOrbit()
  orbit.hold()
  orbit.drag(5,-5)
  assert.equal(orbit.yaw,-Math.PI/4)
  assert.ok(orbit.tilt>.19 && orbit.tilt<=11*Math.PI/180)
  const held = [orbit.yaw,orbit.tilt]
  orbit.update(800,false)
  assert.deepEqual([orbit.yaw,orbit.tilt],held)
  orbit.release(800)
  orbit.update(800,false)
  assert.deepEqual([orbit.yaw,orbit.tilt],held)
  orbit.update(950,false)
  const midway = [orbit.yaw,orbit.tilt]
  assert.ok(midway[0]>held[0] && midway[0]<0)
  orbit.hold()
  orbit.drag(0,0)
  orbit.update(1900,false)
  assert.deepEqual([orbit.yaw,orbit.tilt],midway)
})

test('Spring returns with a small overshoot at the same time at different frame rates', () => {
  function sample(step) {
    const orbit = new TableOrbit()
    orbit.hold()
    orbit.drag(-.5,.5)
    orbit.release(0)
    for (let ms=0;ms<560;ms+=step) orbit.update(ms,false)
    orbit.update(560,false)
    return orbit
  }
  const orbit = sample(1000/60)
  assert.deepEqual(orbit,sample(1000/24))
  assert.ok(orbit.yaw<0 && orbit.yaw>-.03)
  assert.ok(orbit.tilt>0 && orbit.tilt<.008)
  orbit.update(1600,false)
  assert.equal(orbit.released,null)
  assert.ok(Math.abs(orbit.yaw)<.0012 && Math.abs(orbit.tilt)<.0015)
})

test('Idle motion stays subtle and reduced motion still permits manual rotation', () => {
  const orbit = new TableOrbit()
  let peak = 0, maxDrift = 0, energy = 0, steps = 0
  for (let ms=0;ms<60000;ms+=33) {
    orbit.update(ms,false)
    peak = Math.max(peak, Math.abs(orbit.yaw), Math.abs(orbit.tilt))
    const pixels = Math.hypot(orbit.x,orbit.y)*720/.142
    maxDrift = Math.max(maxDrift, pixels)
    energy += pixels**2
    steps++
  }
  assert.ok(peak>.001 && peak<.0015)
  assert.ok(Math.sqrt(energy/steps)>.3 && maxDrift<.9)
  orbit.update(60000,true)
  assert.deepEqual([orbit.yaw,orbit.tilt,orbit.x,orbit.y],[0,0,0,0])
  orbit.hold()
  orbit.drag(.25,.25)
  orbit.update(60100,true)
  assert.ok(orbit.yaw<-.1 && orbit.tilt<-.1)
  orbit.release(60200)
  orbit.update(60200,true)
  assert.deepEqual([orbit.yaw,orbit.tilt,orbit.x,orbit.y],[0,0,0,0])
})
