import { stripLights } from './polish.js'
import { loadVariations } from './variations.js?v=5'
import * as THREE from '../vendor/three.min.js?v=6'
import { createTable } from './table.js?v=7'
import { TableOrbit } from './orbit.js'
import { flightCamera } from './flight.js'
import { DeskBox, brightness, place } from './box.js?v=7'
import { loadCarton } from './carton.js?v=7'
import { DeskCaps, brightness as capBrightness, createCapUniforms } from './caps.js?v=3'
import { DeskGums, brightness as gumBrightness, createGumUniforms } from './gums.js?v=1'

// How bright a held thing is on the desk and up close. Card and paper this near
// to the lamp would lose their colours at full brightness.
const lights = {box:[brightness,1],cap:[capBrightness,.72],gum:[gumBrightness,.92]}
// Half the width of the area with shadows. Open things reach further.
const reaches = {console:.075,box:.105,cap:.075,gum:.1}
// Milliseconds to open the box or to unwrap a gum.
const openingTimes = {box:1600,gum:3100}
// How the inspected console first leans, and how far from that someone can turn
// it before the direct way back would bring the camera too low over the table.
const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-.8,.5,-.3).normalize(),.32)
const directLimit = Math.PI/4

function studio(renderer,polished=false) {
  const w = 512, h = 256
  const pixels = new Float32Array(w*h*4)
  const panels = [
    [-.95,.88,.55,.44,.32,2.5], [.98,.3,.14,.14,.56,1.5],
    [.2,.64,-1,.78,.23,5.8], [-1,-.15,-.25,.09,.65,2.45],
    [.4,-.94,.5,.51,.11,1.7]
  ]
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const a=((i+.5)/w-.5)*Math.PI*2
    const b=((j+.5)/h-.5)*Math.PI
    const x=Math.cos(a)*Math.cos(b), y=Math.sin(b), z=Math.sin(a)*Math.cos(b)
    let v=.38+.29*y+.095*Math.cos(a*3)
    for(const [cx,cy,cz,sx,sy,power] of panels) {
      const s=Math.hypot(cx,cy,cz)
      const dx=(x-cx/s)/sx, dy=(y-cy/s)/sy, dz=(z-cz/s)/sx
      v+=power*Math.exp(-2*(dx**4+dy**4+dz**4))
    }
    if (polished) v=.73*v+stripLights(x,y,z)
    pixels.set([v*.98,v,v*1.045,1],(j*w+i)*4)
  }
  const sky=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.FloatType)
  sky.mapping=THREE.EquirectangularReflectionMapping
  sky.needsUpdate=true
  const pmrem=new THREE.PMREMGenerator(renderer)
  const result=pmrem.fromEquirectangular(sky)
  pmrem.dispose()
  sky.dispose()
  return result.texture
}


export async function createScene(canvas,finish) {
  const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'})
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new THREE.Scene()
  const parallelCamera = new THREE.OrthographicCamera(-1,1,1,-1,.005,2)
  const inspectionCamera = new THREE.PerspectiveCamera()
  let camera = parallelCamera
  const boxLimits = new THREE.Box3()
  const foreshortening = new THREE.Matrix4()
  const fit = new THREE.Matrix4()
  const capUniforms = createCapUniforms(), gumUniforms = createGumUniforms()
  const device = new URL('../assets/avtoslalom.glb?v=5', import.meta.url).href
  const [table, asset] = await Promise.all([
    createTable({...capUniforms,...gumUniforms}), new THREE.GLTFLoader().loadAsync(device)
  ])
  const model = asset.scene
  const variations = await loadVariations(asset,()=>studio(renderer,true))
  // Apply a remembered finish before the first frame.
  const chosen = variations.find(v=>v.name===finish) ?? variations[0]
  if (chosen!==variations[0]) chosen.apply()
  // Ground the back of the case on the desk, independent of the GLB pivot.
  const bounds = new THREE.Box3().setFromObject(model,true)
  const rotatedBounds = bounds.clone()
  model.position.z = -bounds.min.z
  // Every camera looks at this point, and inspected things turn about it.
  const pivot = model.position.clone()
  model.traverse(item => {
    if (item.isMesh) item.castShadow = item.receiveShadow = true
  })
  scene.environment = studio(renderer)
  const daylight = new THREE.DirectionalLight(0xfff4e6,2.06)
  daylight.position.set(-.26,.125,.225)
  daylight.castShadow = true
  daylight.shadow.mapSize.set(1024,1024)
  daylight.shadow.normalBias = .00008
  daylight.shadow.bias = -.00005
  daylight.shadow.radius = 3
  Object.assign(daylight.shadow.camera,{left:-.075,right:.075,top:.075,bottom:-.075,near:.08,far:.60})
  renderer.shadowMap.needsUpdate = true
  const fill = new THREE.DirectionalLight(0xffdfb6,.56)
  fill.position.set(.17,-.21,.09)
  scene.add(model,table,daylight,fill)

  const orbit = new TableOrbit()
  const axis = new THREE.Vector3()
  const rotation = model.quaternion.clone()
  const turn = rotation.clone()
  const tilted = rotation.clone()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const box = new DeskBox({
    scene, renderer, invalidate, camera:()=>camera, uniforms:table.material.uniforms, reduced:()=>reduced.matches
  })
  const caps = new DeskCaps({scene,renderer,invalidate,camera:()=>camera,uniforms:capUniforms,reduced:()=>reduced.matches})
  const gums = new DeskGums({scene,renderer,invalidate,camera:()=>camera,uniforms:gumUniforms,reduced:()=>reduced.matches})
  let lift = 0, scale = 1, targetScale = 1
  // The console shares the close look with one other thing, the box, a cap or a gum,
  // which is `held`. 0 shows the console and 1 the held one. The other waits
  // outside of the picture.
  let subject = 'console', swap = 0, swapping = null
  let held = null, heldRequest = 0, heldPending = null
  // Two held things change places one after the other. `waiting` comes in once
  // `held` is out of the picture, and only then moves into video memory.
  let waiting = null, exchange = null, away = 0
  let waitingArrived = null
  // `open` is where the lid or the paper is going, `amount` where it is now.
  const lid = {open:false,amount:0,motion:null}
  // Wrappers of the gums that someone has left open, until the page reloads.
  const unwrapped = new Set()
  // The wrapper and the car of the next gum, loaded and waiting for the one in
  // the picture to leave.
  let nextGum = null
  const heldRotation = model.quaternion.clone()
  let turning = null
  const boxView = new THREE.Vector3(), centre = new THREE.Vector3()
  const placed = model.quaternion.clone().setFromAxisAngle(new THREE.Vector3(0,0,1),place.angle)
  const restPosition = new THREE.Vector3(), restRotation = placed.clone()
  const holding = kind => swap>0 && held?.kind===kind
  // On upright phones the buttons take two more rows above an unwrapped gum. The
  // share of the height that remains, and how far its middle lies lower.
  let roomShare = .78, roomDrop = 0
  let focus = 0, aspect = 1, flight = null, paused = false
  // Whether the console flies between the desk and inspection along a single turn.
  let direct = false
  const deskView = model.quaternion.clone()
  let request = 0, lastDraw = -Infinity, dirty = true
  const atTable = () => focus===0 && !flight && !paused && !document.hidden

  function schedule() {
    if (!request && !document.hidden) request = requestAnimationFrame(draw)
  }
  function invalidate(shadows=false) {
    if (shadows) renderer.shadowMap.needsUpdate = true
    dirty = true
    schedule()
  }
  function updateFlight(now) {
    const {from,fromLift,fromSwap,toSwap,fromLid,fromAway,target,start,duration,done} = flight
    const t = elapsed(now,start,duration)
    const progress = t*t*t*(10+t*(6*t-15))
    focus = THREE.MathUtils.lerp(from,target==='table' ? 0 : 1,progress)
    lift = THREE.MathUtils.lerp(fromLift,target==='inspect' ? 1 : 0,progress)
    swap = THREE.MathUtils.lerp(fromSwap,toSwap,progress)
    if (target!=='inspect') lid.amount = fromLid*Math.max(0,1-1.6*progress)
    // The table has to be gone, or the paper would cut through it.
    else if (lid.open) lid.amount = Math.max(0,1.6*progress-.6)
    away = fromAway*(1-progress)
    if (fromLift || lift) renderer.shadowMap.needsUpdate = true
    if (t<1) return
    flight = null
    if (target==='close' || reduced.matches) orbit.reset()
    if (target==='table' && !reduced.matches) orbit.release(now)
    if (target!=='inspect') release()
    done()
  }
  // A frame can carry an earlier time than the click that it follows.
  function elapsed(now,start,duration) {
    return reduced.matches || !duration ? 1 : THREE.MathUtils.clamp((now-start)/duration,0,1)
  }
  // Take the held thing out of the picture, then bring in the waiting one.
  function updateExchange(now) {
    const {from,to,start} = exchange, t = elapsed(now,start,360)
    away = THREE.MathUtils.lerp(from,to,to ? t*t*t : 1-(1-t)**3)
    renderer.shadowMap.needsUpdate = true
    if (t<1) return
    exchange = null
    if (waiting) {
      install(waiting)
      waiting = null
      waitingArrived?.()
    } else if (nextGum) showNext()
    else return
    exchange = {from:1,to:0,start:now}
  }
  function updateTurn(now) {
    const t = elapsed(now,turning.start,520)
    const angle = Math.PI*t*t*(3-2*t)
    heldRotation.premultiply(turn.setFromAxisAngle(axis.set(0,1,0),angle-turning.done)).normalize()
    turning.done = angle
    if (t===1) turning = null
  }
  // Bring the other thing into the picture and move the lid.
  function updateInspection(now) {
    if (swapping) {
      const t = elapsed(now,swapping.start,560)
      swap = THREE.MathUtils.lerp(swapping.from,swapping.to,t*t*(3-2*t))
      if (t===1) swapping = null
      renderer.shadowMap.needsUpdate = true
    }
    if (exchange) updateExchange(now)
    if (turning) updateTurn(now)
    if (lid.motion) {
      const {from,to,start,turnFrom} = lid.motion
      const t = elapsed(now,start,(openingTimes[held?.kind] ?? 0)*Math.abs(to-from))
      lid.amount = THREE.MathUtils.lerp(from,to,t)
      if (turnFrom) heldRotation.slerpQuaternions(turnFrom,held.kind==='gum' ? unwrapView(turn) : openView(turn),THREE.MathUtils.smoothstep(t,0,.4))
      if (t===1) lid.motion = null
      renderer.shadowMap.needsUpdate = true
    }
  }
  function draw(now) {
    request = 0
    // Limit just the resting motion to ~30 fps. Flight, spring, and input
    // use the full refresh rate. The close view still renders on demand.
    if (atTable() && !dirty && orbit.released===null && now-lastDraw<32) {
      schedule()
      return
    }
    dirty = false
    const dt = Math.min(.05,(now-lastDraw)/1000)
    lastDraw = now
    updateInspection(now)
    if (flight) {
      updateFlight(now)
    } else if (atTable()) {
      orbit.update(now,reduced.matches)
    } else if (scale!==targetScale) {
      scale = THREE.MathUtils.damp(scale,targetScale,18,dt)
      if (reduced.matches || Math.abs(scale-targetScale)<.001) scale = targetScale
    }
    pose()
    // Only the desk view shows the box, so nothing distracts from the game.
    const resting = 1-THREE.MathUtils.smoothstep(focus,.55,1)
    // The box goes with the desk. The table fades the shadow by itself.
    const desk = table.material.uniforms.opacity.value
    const boxEntering = holding('box') ? box.update(dt,0,1-THREE.MathUtils.smoothstep(lift,0,.3)) : box.update(dt,resting*desk,resting)
    const capsEntering = caps.update(dt,resting*desk,holding('cap') ? held.slot : -1,lift)
    const gumsEntering = gums.update(dt,resting*desk,holding('gum') ? held.slot : -1,lift)
    const entering = boxEntering || capsEntering || gumsEntering
    renderer.render(scene,camera)
    if (flight || swapping || exchange || turning || lid.motion || (entering && focus<1) || scale!==targetScale || (atTable() && !orbit.held && !reduced.matches)) schedule()
  }
  // Height of the picture that fits a turned object above the hint.
  function fitted(limits,quaternion,distance,perspective,width,smallest=.11,share=.78) {
    // Project the corners onto the pivot plane by dividing by 1 - z/d.
    foreshortening.elements[11] = perspective ? -1/distance : 0
    fit.makeRotationFromQuaternion(quaternion).premultiply(foreshortening)
    rotatedBounds.copy(limits).applyMatrix4(fit)
    // Fit the taller half before applying the user's zoom.
    const span = 2*Math.max(rotatedBounds.max.y,-rotatedBounds.min.y)
    return Math.max(smallest,width/aspect,span/share)
  }
  // The held thing travels between its place on the desk and the pivot. It
  // rises on the way so that it passes above the console.
  function poseHeld(aside,drop) {
    if (!held) return
    held.model.visible = swap>0
    if (!swap) return
    held.light(THREE.MathUtils.lerp(...lights[held.kind],focus))
    if (held.rest) {
      restPosition.copy(held.rest.position)
      restRotation.copy(held.rest.quaternion)
    } else {
      restPosition.set(place.x,place.y,box.height)
      restRotation.copy(placed)
    }
    const {model:thing,bounds:limits} = held
    thing.quaternion.copy(restRotation).slerp(heldRotation,focus)
    limits.getCenter(centre).applyQuaternion(thing.quaternion)
    thing.position.copy(restPosition).lerp(centre.negate().add(pivot),focus)
    thing.position.x -= aside*Math.max(1-swap,away)
    if (held.kind==='gum') thing.position.y -= drop*lid.amount*focus
    thing.position.z += .05*Math.sin(Math.PI*focus)
  }
  // Look down at the desk from the side that `yaw` gives, `tilt` away from overhead.
  function aim(quaternion,yaw,tilt) {
    quaternion.setFromAxisAngle(axis.set(0,0,1),yaw)
    return quaternion.multiply(tilted.setFromAxisAngle(axis.set(1,0,0),tilt))
  }
  function pose() {
    // The framing below depends on how far the lid sticks out or how far the paper lies open.
    if (swap) held?.open?.(lid.amount)
    // Straighten large turns before zooming in, so a sideways case still
    // fits the viewport if the user clicks during a spring return.
    const zoom = THREE.MathUtils.lerp(focus,focus*focus,Math.min(1,Math.abs(orbit.yaw)))
    const yaw = .403*(1-focus) + orbit.yaw*(1-focus)**3
    const tilt = (.696 + orbit.tilt) * (1-zoom)
    // Keep the desk and LCD orthographic. Once the desk fades, ease in
    // perspective from a distant viewpoint to a handheld distance of 38 cm.
    const turnProgress = THREE.MathUtils.smoothstep(lift,.4,1)
    camera = turnProgress ? inspectionCamera : parallelCamera
    const distance = turnProgress ? .38/Math.max(.01,turnProgress) : .31 - .13*zoom
    model.quaternion.identity().slerp(rotation,turnProgress)
    if (direct) {
      aim(deskView,.403+orbit.yaw,.696+orbit.tilt)
      flightCamera(camera.quaternion,deskView,rotation,model.quaternion,focus)
    } else aim(camera.quaternion,yaw,tilt)
    camera.position.set(0,0,distance).applyQuaternion(camera.quaternion).add(pivot)
    camera.translateX(orbit.x*(1-focus))
    camera.translateY(orbit.y*(1-focus))
    const overview = Math.max(.142, .151/aspect)
    const close = Math.max(.086, .119/aspect)
    // The desk must be gone before a tilted case can intersect its plane.
    table.visible = lift < .4
    table.material.uniforms.opacity.value = 1-THREE.MathUtils.smoothstep(lift,0,.4)
    let height = THREE.MathUtils.lerp(overview,close,zoom)
    if (lift) {
      let inspection = fitted(bounds,model.quaternion,distance,turnProgress,.144)
      if (swap && held) {
        held.bounds.getCenter(centre)
        boxLimits.copy(held.bounds).translate(centre.negate())
        // Caps and gums are much smaller than the box, so the camera comes closer.
        const {lerp} = THREE.MathUtils, [width,smallest,share] = {
          box:[lerp(.152,.19,lid.amount)], cap:[.053,.066],
          gum:[lerp(.056,.1,lid.amount),lerp(.058,.09,lid.amount),lerp(.78,roomShare,lid.amount)]
        }[held.kind]
        const size = fitted(boxLimits,heldRotation,distance,turnProgress,width,smallest,share)
        inspection = THREE.MathUtils.lerp(inspection,size,swap)
      }
      height += (inspection/scale-close)*lift
    }
    // Far enough to clear the picture sideways at any window shape.
    const aside = height*aspect/2+.1
    const gone = swap*THREE.MathUtils.smoothstep(lift,.4,1)
    model.position.x = pivot.x+aside*gone
    model.visible = gone<1
    poseHeld(aside,height*roomDrop)
    const half = height/2
    if (turnProgress) {
      // Match the framing at the pivot. Zoom changes only the field of view.
      camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(half/distance))
      camera.aspect = aspect
      camera.near = distance-.18
      camera.far = distance+.18
    } else {
      Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect})
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(4000000/(w*h))))
    renderer.setSize(w,h,false)
    aspect = w/h
    const upright = w<=700 && w<h
    roomShare = upright ? Math.min(.78,1-262/h) : .78
    roomDrop = upright ? 41/h : 0
    caps.resize(aspect)
    gums.resize(w,h)
    pose()
    invalidate()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  // Tells what lies under the pointer on the desk.
  function hit(event) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height)
    ray.setFromCamera(pointer,camera)
    if (ray.intersectObject(model,true).length) return {kind:'console'}
    const slot = caps.hit(ray)
    if (slot>=0) return {kind:'cap',slot}
    const piece = gums.hit(ray)
    if (piece>=0) return {kind:'gum',slot:piece}
    return box.hit(ray.ray) ? {kind:'box'} : null
  }
  // Show the front and the end that opens.
  function openView(quaternion) {
    quaternion.setFromAxisAngle(axis.set(1,0,0),.2)
    return quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,1,0),-.62))
  }
  // Lean a cap or a gum a little towards the side that faces up on the desk.
  function capView(quaternion,{side,upended}) {
    quaternion.setFromAxisAngle(axis.set(1,0,0),-.22)
    quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,1,0),-.3))
    if (side==='back') quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,1,0),Math.PI))
    if (upended) quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,0,1),Math.PI))
    return quaternion
  }
  // The paper closes on the back. Everything inside opens towards the viewer.
  function unwrapView(quaternion) {
    quaternion.setFromAxisAngle(axis.set(1,0,0),-.3)
    return quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,1,0),Math.PI-.16))
  }
  function choose(kind) {
    subject = kind
    const reach = reaches[kind]
    Object.assign(daylight.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach})
    daylight.shadow.camera.updateProjectionMatrix()
  }
  // Resolves to false when a later request has replaced this one. Asking twice
  // for the same thing shares one download.
  function prepare(kind,slot) {
    if (kind==='box') return ready('box'+box.kind,()=>loadCarton(box.kind,{renderer,scene,camera:()=>camera}))
    const pile = kind==='cap' ? caps : gums
    return ready(kind+slot,()=>pile.take(slot))
  }
  async function ready(key,load) {
    if (held?.key===key) {
      forgetPending()
      return true
    }
    if (heldPending?.key!==key) {
      forgetPending()
      heldPending = {key,ready:fetchHeld(load,heldRequest)}
    }
    return heldPending.ready
  }
  async function fetchHeld(load,request) {
    let next = null
    try {
      next = await load()
    } catch (error) {
      if (request!==heldRequest) return false
      heldPending = null
      throw error
    }
    if (request!==heldRequest) {
      next.dispose()
      return false
    }
    heldPending = null
    // Something else is in the picture. It has to leave first.
    if (swap && held && held.kind!==next.kind) waiting = next
    else install(next)
    return true
  }
  function install(thing) {
    dropNext()
    if (held) scene.remove(held.model)
    held?.dispose()
    // Another print of the same box keeps its position and its open lid.
    const changed = held?.kind!==thing.kind
    held = thing
    thing.upload()
    thing.model.visible = false
    if (changed) {
      restoreLid()
      if (swap) resetView()
    }
    scene.add(thing.model)
    invalidate(true)
  }
  // A gum comes back the way it was left. Everything else starts closed.
  function restoreLid() {
    lid.open = held.kind==='gum' && unwrapped.has(held.design)
    lid.amount = lid.open ? 1 : 0
    lid.motion = null
  }
  // Another design of the held cap or gum. Calls `shown` when it is in the picture.
  // Resolves to false if something else has replaced it.
  async function change(id,shown) {
    // A box or another thing that is still loading must not come in instead.
    forgetPending()
    const thing = held
    if (thing.kind!=='gum') {
      if (!await thing.change(id)) return false
      shown()
      return true
    }
    const print = await thing.load(id)
    if (!print) return false
    if (thing!==held || subject!=='gum' || flight) {
      print.drop()
      return false
    }
    // This gum is in the picture already. It turns back if it was on its way out.
    if (id===thing.design) {
      print.drop()
      dropNext()
      return true
    }
    // Another one follows the gum that is on its way out.
    if (nextGum) {
      nextGum.drop()
      nextGum = {...print,shown}
      return true
    }
    nextGum = {...print,shown}
    // If both look alike, only the pictures change. Halfway through the clip there
    // is just white paper to see, so then the next one has to come in.
    const alike = unwrapped.has(id)===lid.open && !lid.motion
    if (alike || reduced.matches) showNext(alike)
    else {
      targetScale = 1
      exchange = {from:away,to:1,start:performance.now()}
    }
    invalidate(true)
    return true
  }
  function showNext(alike=false) {
    const {show,shown} = nextGum
    nextGum = null
    show()
    if (!alike) {
      restoreLid()
      resetView()
      scale = targetScale = 1
    }
    shown()
  }
  function dropNext() {
    if (!nextGum) return
    nextGum.drop()
    nextGum = null
    if (exchange?.to) exchange = {from:away,to:0,start:performance.now()}
    invalidate()
  }
  function resetView() {
    turning = null
    if (held?.kind==='gum' && lid.open) unwrapView(heldRotation)
    else if (held?.rest) capView(heldRotation,held)
    else openView(heldRotation)
  }
  function forgetPending() {
    heldRequest++
    heldPending = null
    if (!waiting) return
    waiting.dispose()
    waiting = null
    // The old one is still there and returns.
    if (exchange) exchange = {from:away,to:0,start:performance.now()}
  }
  function release() {
    forgetPending()
    dropNext()
    if (held) scene.remove(held.model)
    held?.dispose()
    held = null
    swap = lid.amount = away = 0
    lid.open = false
    lid.motion = swapping = exchange = turning = null
    choose('console')
  }
  // Bring another thing into the close look without leaving it. Calls `arrived`
  // if it first had to wait for the previous one to leave.
  function present(kind,arrived) {
    if (kind==='console') forgetPending()
    if (kind===subject && !waiting) return
    dropNext()
    choose(kind)
    targetScale = 1
    if (waiting) {
      waitingArrived = arrived
      swapping = swap<1 ? {from:swap,to:1,start:performance.now()} : null
      exchange = {from:away,to:1,start:performance.now()}
      invalidate(true)
      return
    }
    if (kind!=='console' && !swap) resetView()
    swapping = {from:swap,to:kind==='console' ? 0 : 1,start:performance.now()}
    invalidate(true)
  }
  function flip() {
    if (held?.kind!=='cap') return
    turning ??= {start:performance.now(),done:0}
    invalidate()
  }
  // Opens the box or unwraps the gum, and back.
  function openHeld(open) {
    // Not while the next gum is about to appear, which has a state of its own.
    if (nextGum) return
    const to = open ? 1 : 0
    lid.open = open
    if (held.kind==='gum') {
      if (open) unwrapped.add(held.design)
      else unwrapped.delete(held.design)
    }
    // Turn the box around if its opening end points away. A gum always turns.
    const hidden = open && (held.kind==='gum' || boxView.set(1,0,0).applyQuaternion(heldRotation).z<.15)
    lid.motion = {from:lid.amount,to,start:performance.now(),turnFrom:hidden ? heldRotation.clone() : null}
    invalidate(true)
  }
  function fly(target,done,kind='console') {
    // Freeze the current orbit through the flight, even mid-rebound.
    if (target==='inspect') {
      rotation.copy(lean)
      resetView()
      scale = 1
      choose(kind)
      swap = kind==='console' ? 0 : 1
      lid.amount = 0
    }
    dropNext()
    targetScale = scale
    swapping = lid.motion = exchange = turning = null
    waiting?.dispose()
    waiting = null
    // The box returns to the desk by itself. The game always needs the console.
    const toSwap = target==='close' ? 0 : Math.round(swap)
    // Decide only at either end, so that turning back midway cannot make a jump.
    if (!focus) direct = target==='inspect' && !swap
    else if (focus===1) direct = target==='table' && lift===1 && !swap && rotation.angleTo(lean)<=directLimit
    const inspection = lid.amount || swap ? 1000 : 720
    const duration = target==='inspect' || lift ? inspection : 880 + 430*Math.abs(orbit.yaw)/Math.PI
    flight = {
      from:focus, fromLift:lift, fromSwap:swap, toSwap, fromLid:lid.amount, fromAway:away,
      target, done, start:performance.now(), duration
    }
    invalidate()
  }
  // Apply turns around screen axes so dragging stays natural even upside down.
  function rotate(dx,dy) {
    const angle = Math.hypot(dx,dy)
    if (!angle) return
    turn.setFromAxisAngle(axis.set(dy,dx,0).normalize(),angle)
    if (subject!=='console' && lid.motion) lid.motion.turnFrom = null
    const turned = subject==='console' ? rotation : heldRotation
    turned.premultiply(turn).normalize()
    invalidate(true)
  }
  function magnify(factor) {
    targetScale = THREE.MathUtils.clamp(targetScale*factor,.55,3)
    invalidate()
  }
  function pauseOrbit(value) {
    paused = value
    invalidate()
  }
  reduced.addEventListener('change',() => invalidate())
  return {
    model, variations, finish:chosen.name, box, get camera() { return camera },
    get frames() { return renderer.info.render.frame },
    invalidate, hit, fly, orbit, atTable, pauseOrbit, rotate, magnify,
    caps, gums, prepare, release, present, openHeld, change, flip,
    get held() { return held }, get heldOpen() { return lid.open }, get nextDesign() { return nextGum?.id ?? held?.design }
  }
}
