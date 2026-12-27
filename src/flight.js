import { Quaternion } from '../vendor/three.min.js?v=6'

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
