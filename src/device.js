import * as THREE from '../vendor/three.min.js'
import { createDisplay } from './lcd.js'

const keys = {
  ArrowLeft:'left', ArrowRight:'right', KeyA:'game_a', KeyB:'game_b',
  KeyS:'speed', KeyT:'time', Space:'start', Enter:'start', KeyC:'clock', KeyH:'alarm'
}

// The GLB provides a local pivot and a stroke in metres on every key.
export function connectDevice(view,canvas,{enabled,select,button,back}) {
  const lcd = view.model.getObjectByName('LCD')
  const display = createDisplay()
  const texture = new THREE.CanvasTexture(display.canvas)
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  lcd.material.map.dispose()
  lcd.material.map = texture
  lcd.material.needsUpdate = true

  const controls = new Map()
  view.model.traverse(mesh => {
    const data = mesh.userData.control
    if (data) controls.set(data.id,{mesh,z:mesh.position.z,stroke:data.stroke})
  })
  const owners = new Map()
  const held = new Set()
  function update(id,cancelled=false) {
    const down = [...owners.values()].includes(id)
    if (held.has(id) === down) return
    const key = controls.get(id)
    key.mesh.position.z = key.z - (down ? key.stroke : 0)
    if (down) held.add(id)
    else held.delete(id)
    view.invalidate(true)
    button(id,down,cancelled)
  }
  function press(owner,id) {
    if (owners.has(owner)) return
    owners.set(owner,id)
    update(id)
  }
  function release(owner,cancelled) {
    const id = owners.get(owner)
    if (!id) return
    owners.delete(owner)
    update(id,cancelled)
  }
  function releaseAll() {
    if (gesture) finishOrbit(gesture.id,true)
    owners.clear()
    for (const id of [...held]) update(id,true)
  }

  // In the overhead pose, extend the projected key tops with a touch
  // margin. Choose the nearest centre where two of the margins overlap.
  const point = new THREE.Vector3()
  function pick(event) {
    const rect = canvas.getBoundingClientRect()
    const pixelsPerMetre = rect.height/(view.camera.top-view.camera.bottom)
    const minimum = event.pointerType==='touch' ? 23 : 10
    let closest, distance = Infinity
    for (const [id,{mesh}] of controls) {
      mesh.getWorldPosition(point).project(view.camera)
      const dx = event.clientX - rect.left - (1+point.x)*rect.width/2
      const dy = event.clientY - rect.top - (1-point.y)*rect.height/2
      const radius = id==='alarm' || id==='clock' ? .0022 : .00425
      const d = Math.hypot(dx,dy)
      if (d<distance && d<=Math.max(minimum,radius*pixelsPerMetre)) {
        closest = id
        distance = d
      }
    }
    return closest
  }
  // Wait for release before zooming. An orbit can start on the case or
  // on the desk, and dragging back to the starting point is still a drag.
  let gesture = null
  function beginOrbit(e) {
    if (gesture || !e.isPrimary) return
    gesture = {
      id:e.pointerId, x:e.clientX, y:e.clientY,
      span:Math.min(canvas.clientWidth,canvas.clientHeight),
      threshold:e.pointerType==='touch' ? 8 : 5,
      hit:view.hitsModel(e), dragged:false
    }
    canvas.setPointerCapture(e.pointerId)
    view.orbit.hold()
  }
  function moveOrbit(e) {
    const dx = e.clientX-gesture.x, dy = e.clientY-gesture.y
    const distance = Math.hypot(dx,dy)
    if (distance<=gesture.threshold && !gesture.dragged) return
    gesture.dragged = true
    canvas.style.cursor = 'grabbing'
    const scale = Math.max(0,1-gesture.threshold/Math.max(1,distance))/gesture.span
    view.orbit.drag(dx*scale,dy*scale)
    view.invalidate()
  }
  function finishOrbit(id,cancelled) {
    if (gesture?.id!==id) return
    const zoom = !cancelled && !gesture.dragged && gesture.hit && view.atTable()
    gesture = null
    view.orbit.release(performance.now())
    view.invalidate()
    canvas.style.cursor = 'grab'
    if (zoom) select()
  }
  canvas.addEventListener('pointermove', e => {
    if (gesture) {
      if (e.pointerId===gesture.id) moveOrbit(e)
      return
    }
    if (e.pointerType!=='mouse') return
    if (view.atTable()) canvas.style.cursor = view.hitsModel(e) ? 'pointer' : 'grab'
    else canvas.style.cursor = enabled() && pick(e) ? 'pointer' : 'default'
  })
  canvas.addEventListener('pointerdown', e => {
    if (e.button!==0) return
    e.preventDefault()
    document.activeElement?.blur()
    if (view.atTable()) return beginOrbit(e)
    if (!enabled()) return
    const id=pick(e)
    if (!id) return
    canvas.setPointerCapture(e.pointerId)
    press(e.pointerId,id)
  })
  // Extra thumb targets share the physical keys' press state.
  for (const target of document.querySelectorAll('[data-steer]')) {
    const id = target.dataset.steer
    target.addEventListener('pointerdown', e => {
      if (e.button!==0 || !enabled()) return
      e.preventDefault()
      target.setPointerCapture(e.pointerId)
      press(e.pointerId,id)
    })
    target.addEventListener('click', e => {
      if (e.detail!==0 || !enabled()) return
      press(target,id)
      release(target,false)
    })
  }
  function endPointer(e) {
    const cancelled = e.type!=='pointerup'
    if (gesture?.id===e.pointerId) {
      if (!cancelled) moveOrbit(e)
      finishOrbit(e.pointerId,cancelled)
    }
    release(e.pointerId,cancelled)
  }
  window.addEventListener('pointerup',endPointer)
  window.addEventListener('pointercancel',endPointer)
  window.addEventListener('lostpointercapture',endPointer)

  window.addEventListener('keydown', e=>{
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
    if (e.code==='Escape') return back()
    if (e.target.closest('button') && ['Space','Enter'].includes(e.code)) return
    const id=keys[e.code]
    if (!id) return
    e.preventDefault()
    if (e.repeat) return
    if (!enabled()) {
      if (id==='start') select()
      return
    }
    press(e.code,id)
  })
  window.addEventListener('keyup', e=>release(e.code,false))
  window.addEventListener('blur',releaseAll)
  return {
    releaseAll,
    show(ids) {
      if (display.draw(ids)) {
        texture.needsUpdate = true
        view.invalidate()
      }
    }
  }
}
