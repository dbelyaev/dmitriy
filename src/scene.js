import { stripLights } from './polish.js'
import { loadVariations } from './variations.js?v=5'
import * as THREE from '../vendor/three.min.js?v=4'
import { createTable } from './table.js?v=5'
import { TableOrbit } from './orbit.js'
import { DeskBox, brightness, place } from './box.js?v=5'
import { loadCarton } from './carton.js?v=5'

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
  const device = new URL('../assets/avtoslalom.glb?v=5', import.meta.url).href
  const [table, asset] = await Promise.all([
    createTable(), new THREE.GLTFLoader().loadAsync(device)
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
  let lift = 0, scale = 1, targetScale = 1
  // The console and the box share the close look: 0 shows the console and
  // 1 the box. The other one waits outside of the picture.
  let subject = 'console', swap = 0, swapping = null
  let carton = null, cartonRequest = 0, cartonPending = null
  const lid = {amount:0,motion:null}
  const boxRotation = model.quaternion.clone()
  const boxView = new THREE.Vector3(), centre = new THREE.Vector3()
  const placed = model.quaternion.clone().setFromAxisAngle(new THREE.Vector3(0,0,1),place.angle)
  let focus = 0, aspect = 1, flight = null, paused = false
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
    const {from,fromLift,fromSwap,toSwap,fromLid,target,start,duration,done} = flight
    const t = elapsed(now,start,duration)
    const progress = t*t*t*(10+t*(6*t-15))
    focus = THREE.MathUtils.lerp(from,target==='table' ? 0 : 1,progress)
    lift = THREE.MathUtils.lerp(fromLift,target==='inspect' ? 1 : 0,progress)
    swap = THREE.MathUtils.lerp(fromSwap,toSwap,progress)
    if (target!=='inspect') lid.amount = fromLid*Math.max(0,1-1.6*progress)
    if (fromLift || lift) renderer.shadowMap.needsUpdate = true
    if (t<1) return
    flight = null
    if (target==='close' || reduced.matches) orbit.reset()
    if (target==='table' && !reduced.matches) orbit.release(now)
    if (target!=='inspect') releaseBox()
    done()
  }
  // A frame can carry an earlier time than the click that it follows.
  function elapsed(now,start,duration) {
    return reduced.matches || !duration ? 1 : THREE.MathUtils.clamp((now-start)/duration,0,1)
  }
  // Bring the other thing into the picture and move the lid.
  function updateInspection(now) {
    if (swapping) {
      const t = elapsed(now,swapping.start,560)
      swap = THREE.MathUtils.lerp(swapping.from,swapping.to,t*t*(3-2*t))
      if (t===1) swapping = null
      renderer.shadowMap.needsUpdate = true
    }
    if (lid.motion) {
      const {from,to,start,turnFrom} = lid.motion
      const t = elapsed(now,start,1600*Math.abs(to-from))
      lid.amount = THREE.MathUtils.lerp(from,to,t)
      if (turnFrom) boxRotation.slerpQuaternions(turnFrom,openView(turn),THREE.MathUtils.smoothstep(t,0,.4))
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
    const entering = swap ? box.update(dt,0,1-THREE.MathUtils.smoothstep(lift,0,.3)) : box.update(dt,resting*desk,resting)
    renderer.render(scene,camera)
    if (flight || swapping || lid.motion || (entering && focus<1) || scale!==targetScale || (atTable() && !orbit.held && !reduced.matches)) schedule()
  }
  // Height of the picture that fits a turned object above the hint.
  function fitted(limits,quaternion,distance,perspective,width) {
    // Project the corners onto the pivot plane by dividing by 1 - z/d.
    foreshortening.elements[11] = perspective ? -1/distance : 0
    fit.makeRotationFromQuaternion(quaternion).premultiply(foreshortening)
    rotatedBounds.copy(limits).applyMatrix4(fit)
    // Fit the taller half before applying the user's zoom.
    const span = 2*Math.max(rotatedBounds.max.y,-rotatedBounds.min.y)
    return Math.max(.11,width/aspect,span/.78)
  }
  // The box travels between its place on the desk and the pivot. It rises on
  // the way so that it passes above the console.
  function poseBox(aside) {
    if (!carton) return
    carton.model.visible = swap>0
    if (!swap) return
    carton.light(THREE.MathUtils.lerp(brightness,1,focus))
    const {model:held,bounds:limits} = carton
    held.quaternion.copy(placed).slerp(boxRotation,focus)
    limits.getCenter(centre).applyQuaternion(held.quaternion)
    held.position.set(place.x,place.y,box.height).lerp(centre.negate().add(pivot),focus)
    held.position.x -= aside*(1-swap)
    held.position.z += .05*Math.sin(Math.PI*focus)
  }
  function pose() {
    // The framing below depends on how far the lid sticks out.
    if (swap) carton?.open(lid.amount)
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
    const x = Math.sin(yaw), y = -Math.cos(yaw)
    camera.position.set(x*Math.sin(tilt),y*Math.sin(tilt),Math.cos(tilt))
      .multiplyScalar(distance).add(pivot)
    camera.up.set(-x*Math.cos(tilt),-y*Math.cos(tilt),Math.sin(tilt))
    camera.lookAt(pivot)
    camera.translateX(orbit.x*(1-focus))
    camera.translateY(orbit.y*(1-focus))
    const overview = Math.max(.142, .151/aspect)
    const close = Math.max(.086, .119/aspect)
    // The desk must be gone before a tilted case can intersect its plane.
    table.visible = lift < .4
    table.material.uniforms.opacity.value = 1-THREE.MathUtils.smoothstep(lift,0,.4)
    model.quaternion.identity().slerp(rotation,turnProgress)
    let height = THREE.MathUtils.lerp(overview,close,zoom)
    if (lift) {
      let inspection = fitted(bounds,model.quaternion,distance,turnProgress,.144)
      if (swap && carton) {
        carton.bounds.getCenter(centre)
        boxLimits.copy(carton.bounds).translate(centre.negate())
        const width = THREE.MathUtils.lerp(.152,.19,lid.amount)
        inspection = THREE.MathUtils.lerp(inspection,
          fitted(boxLimits,boxRotation,distance,turnProgress,width),swap)
      }
      height += (inspection/scale-close)*lift
    }
    // Far enough to clear the picture sideways at any window shape.
    const aside = height*aspect/2+.1
    const gone = swap*THREE.MathUtils.smoothstep(lift,.4,1)
    model.position.x = pivot.x+aside*gone
    model.visible = gone<1
    poseBox(aside)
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
    if (ray.intersectObject(model,true).length) return 'console'
    return box.hit(ray.ray) ? 'box' : null
  }
  // Show the front and the end that opens.
  function openView(quaternion) {
    quaternion.setFromAxisAngle(axis.set(1,0,0),.2)
    return quaternion.multiply(tilted.setFromAxisAngle(axis.set(0,1,0),-.62))
  }
  // An open box needs a wider lit area for its flaps.
  function choose(kind) {
    subject = kind
    const reach = kind==='box' ? .105 : .075
    Object.assign(daylight.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach})
    daylight.shadow.camera.updateProjectionMatrix()
  }
  // Resolves to false when a later request has replaced this one. Asking twice
  // for the same box shares one download.
  async function prepareBox() {
    const {kind} = box
    if (carton?.kind===kind) {
      forgetPending()
      return true
    }
    if (cartonPending?.kind!==kind) {
      const request = ++cartonRequest
      cartonPending = {kind,ready:loadBox(kind,request)}
    }
    return cartonPending.ready
  }
  async function loadBox(kind,request) {
    let next = null
    try {
      next = await loadCarton(kind,{renderer,scene,camera:()=>camera})
    } catch (error) {
      if (request!==cartonRequest) return false
      cartonPending = null
      throw error
    }
    if (request!==cartonRequest) {
      next.dispose()
      return false
    }
    cartonPending = null
    if (carton) scene.remove(carton.model)
    carton?.dispose()
    carton = next
    carton.model.visible = false
    scene.add(carton.model)
    invalidate(true)
    return true
  }
  function forgetPending() {
    cartonRequest++
    cartonPending = null
  }
  function releaseBox() {
    forgetPending()
    if (carton) scene.remove(carton.model)
    carton?.dispose()
    carton = null
    swap = lid.amount = 0
    lid.motion = swapping = null
    choose('console')
  }
  // Exchange the console and the box without leaving the close look.
  function present(kind) {
    if (kind===subject) return
    choose(kind)
    if (kind==='box' && !swap) openView(boxRotation)
    swapping = {from:swap,to:kind==='box' ? 1 : 0,start:performance.now()}
    targetScale = 1
    invalidate(true)
  }
  function openBox(open) {
    const to = open ? 1 : 0
    // Turn the box around if its opening end points away.
    const hidden = open && boxView.set(1,0,0).applyQuaternion(boxRotation).z<.15
    lid.motion = {from:lid.amount,to,start:performance.now(),turnFrom:hidden ? boxRotation.clone() : null}
    invalidate(true)
  }
  function fly(target,done,kind='console') {
    // Freeze the current orbit through the flight, even mid-rebound.
    if (target==='inspect') {
      rotation.setFromAxisAngle(axis.set(-.8,.5,-.3).normalize(),.32)
      openView(boxRotation)
      scale = 1
      choose(kind)
      swap = kind==='box' ? 1 : 0
    }
    targetScale = scale
    swapping = lid.motion = null
    // The box returns to the desk by itself. The game always needs the console.
    const toSwap = target==='close' ? 0 : Math.round(swap)
    const inspection = lid.amount || swap ? 1000 : 720
    const duration = target==='inspect' || lift ? inspection : 880 + 430*Math.abs(orbit.yaw)/Math.PI
    flight = {
      from:focus, fromLift:lift, fromSwap:swap, toSwap, fromLid:lid.amount,
      target, done, start:performance.now(), duration
    }
    invalidate()
  }
  // Apply turns around screen axes so dragging stays natural even upside down.
  function rotate(dx,dy) {
    const angle = Math.hypot(dx,dy)
    if (!angle) return
    turn.setFromAxisAngle(axis.set(dy,dx,0).normalize(),angle)
    if (subject==='box' && lid.motion) lid.motion.turnFrom = null
    const turned = subject==='box' ? boxRotation : rotation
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
    prepareBox, releaseBox, present, openBox
  }
}
