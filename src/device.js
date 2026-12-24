import * as THREE from '../vendor/three.min.js?v=5'
import { createDisplay } from './lcd.js?v=4'

const keys = {
  ArrowLeft:'left', ArrowRight:'right', KeyA:'game_a', KeyB:'game_b',
  KeyS:'speed', KeyT:'time', Space:'start', Enter:'start', KeyC:'clock', KeyH:'alarm'
}

// The GLB provides a local pivot and a stroke in metres on every key.
export function connectDevice(view,canvas,{enabled,inspecting,select,button,back}) {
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
    if (pointers.size) {
      pointers.clear()
      canvas.style.cursor = 'grab'
    }
    owners.clear()
    for (const id of held) update(id,true)
  }

  // The close view is stationary. Project each physical key once when the
  // overlay appears or resizes. The canvas uses the same centres for near misses.
  const keypad = document.querySelector('#keypad')
  const point = new THREE.Vector3()
  function positionKeys() {
    if (keypad.hidden) return
    const {width,height} = canvas.getBoundingClientRect()
    const scale = height/(view.camera.top-view.camera.bottom)
    for (const target of keypad.querySelectorAll('[data-key]')) {
      const id = target.dataset.key
      const key = controls.get(id)
      key.mesh.getWorldPosition(point).project(view.camera)
      key.x = (1+point.x)*width/2
      key.y = (1-point.y)*height/2
      const pin = id==='alarm' || id==='clock'
      key.radius = (pin ? .0022 : .00425)*scale
      // Leave space between the closely spaced mode keys and clock pins.
      const diameter = Math.max(24,Math.min(2*key.radius,.0074*scale))
      target.style.left = key.x+'px'
      target.style.top = key.y+'px'
      target.style.width = diameter+'px'
      target.style.height = diameter+'px'
    }
  }
  new ResizeObserver(positionKeys).observe(keypad)

  function pick(event) {
    const rect = canvas.getBoundingClientRect()
    const minimum = event.pointerType==='touch' ? 23 : 10
    let closest, distance = Infinity
    for (const [id,key] of controls) {
      const d = Math.hypot(event.clientX-rect.left-key.x,event.clientY-rect.top-key.y)
      if (d<distance && d<=Math.max(minimum,key.radius)) {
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
      hit:view.hit(e), dragged:false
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
    const hit = !cancelled && !gesture.dragged && view.atTable() ? gesture.hit : null
    gesture = null
    view.orbit.release(performance.now())
    view.invalidate()
    canvas.style.cursor = 'grab'
    if (hit) select(hit)
  }

  // The inspection gesture is independent of the spring-loaded desk orbit.
  // Track both contacts so lifting either finger can resume a one-finger turn.
  const pointers = new Map()
  function moveInspection(e) {
    const previous = pointers.get(e.pointerId)
    if (!previous) return
    const dx = e.clientX-previous.clientX, dy = e.clientY-previous.clientY
    if (pointers.size===1) {
      const radians = Math.PI/(.65*Math.min(canvas.clientWidth,canvas.clientHeight))
      view.rotate(dx*radians,dy*radians)
    } else {
      const other = [...pointers.values()].find(p=>p.pointerId!==e.pointerId)
      const distance = p => Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY)
      if (distance(previous)>0 && distance(e)>0) view.magnify(distance(e)/distance(previous))
    }
    pointers.set(e.pointerId,e)
  }
  canvas.addEventListener('wheel', e => {
    if (!inspecting()) return
    e.preventDefault()
    let unit = 1
    if (e.deltaMode===WheelEvent.DOM_DELTA_LINE) unit = 16
    else if (e.deltaMode===WheelEvent.DOM_DELTA_PAGE) unit = canvas.clientHeight
    view.magnify(Math.exp(-e.deltaY*unit*.0018))
  },{passive:false})
  canvas.addEventListener('pointermove', e => {
    if (inspecting()) return moveInspection(e)
    if (gesture) {
      if (e.pointerId===gesture.id) moveOrbit(e)
      return
    }
    if (e.pointerType!=='mouse') return
    if (view.atTable()) canvas.style.cursor = view.hit(e) ? 'pointer' : 'grab'
    else canvas.style.cursor = enabled() && pick(e) ? 'pointer' : 'default'
  })
  canvas.addEventListener('pointerdown', e => {
    if (e.button!==0) return
    e.preventDefault()
    document.activeElement?.blur()
    if (inspecting()) {
      if (pointers.size===2) return
      pointers.set(e.pointerId,e)
      canvas.setPointerCapture(e.pointerId)
      canvas.style.cursor = 'grabbing'
      return
    }
    if (view.atTable()) return beginOrbit(e)
    if (!enabled()) return
    const id=pick(e)
    if (!id) return
    canvas.setPointerCapture(e.pointerId)
    press(e.pointerId,id)
  })
  // Native buttons, thumb targets and the model share the same press state.
  for (const target of document.querySelectorAll('[data-key]')) {
    const id = target.dataset.key
    target.addEventListener('pointerdown', e => {
      if (e.button!==0 || !enabled()) return
      e.preventDefault()
      document.activeElement?.blur()
      target.setPointerCapture(e.pointerId)
      press(e.pointerId,id)
    })
    // Assistive technology can activate a button without a pointer sequence.
    target.addEventListener('click', e => {
      if (e.detail!==0 || !enabled()) return
      press(target,id)
      release(target,false)
    })
  }
  function endPointer(e) {
    const cancelled = e.type!=='pointerup'
    if (pointers.has(e.pointerId)) {
      if (!cancelled) moveInspection(e)
      pointers.delete(e.pointerId)
      if (!pointers.size) canvas.style.cursor = 'grab'
    }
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
    if (inspecting()) {
      const step = Math.PI/12
      switch (e.key) {
        case 'ArrowLeft': view.rotate(-step,0); break
        case 'ArrowRight': view.rotate(step,0); break
        case 'ArrowUp': view.rotate(0,-step); break
        case 'ArrowDown': view.rotate(0,step); break
        case '+': case '=': view.magnify(1.2); break
        case '-': view.magnify(1/1.2); break
        default: return
      }
      e.preventDefault()
      return
    }
    const focused = e.target.closest('button')
    const activate = focused && (e.code==='Space' || e.code==='Enter')
    const id = activate ? focused.dataset.key : keys[e.code]
    if (!id) return
    e.preventDefault()
    if (e.repeat) return
    if (!enabled()) {
      if (id==='start') select({kind:'console'})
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
