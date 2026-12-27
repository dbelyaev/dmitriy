import { Quaternion, Vector3 } from '../vendor/three.min.js?v=6'

// How the inspected console first leans, and how far from that someone can turn
// it before the direct way back would bring the camera too low over the table.
export const lean = new Quaternion().setFromAxisAngle(new Vector3(-.8,.5,-.3).normalize(),.32)
const directLimit = Math.PI/4
const view = new Quaternion()

// Turn the camera on the way between the desk and the inspected console.
// The camera leaves the desk view while the console turns to its own angle, and
// the console has to wait for the table to fade. Seen together, the two turns
// used to veer sideways. So blend what the viewer sees, along a single axis, and
// let the camera make up for however far the console has turned.
// `desk` is the camera over the desk, `rotation` the inspected console,
// `turned` the console now, and `focus` goes from 0 at the desk to 1.
export function flightCamera(camera,desk,rotation,turned,focus) {
  view.copy(desk).invert().slerp(rotation,focus)
  return camera.copy(turned).multiply(view.invert())
}

// Whether the console flies between the desk and inspection along a single turn.
// Decide only at either end, so that turning back midway cannot make a jump.
export function fliesDirect(current,{target,focus,lift,swap,rotation}) {
  if (!focus) return target==='inspect' && !swap
  if (focus<1) return current
  return target==='table' && lift===1 && !swap && rotation.angleTo(lean)<=directLimit
}
