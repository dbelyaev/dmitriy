import * as THREE from '../vendor/three.min.js'
import { createTable } from './table.js'
import { TableOrbit } from './orbit.js'

function studio(renderer) {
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


export async function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'})
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.005,2)
  const device = new URL('../assets/avtoslalom.glb', import.meta.url).href
  const [table, asset] = await Promise.all([
    createTable(), new THREE.GLTFLoader().loadAsync(device)
  ])
  const model = asset.scene
  // Ground the back of the case on the desk, independent of the GLB pivot.
  model.position.z = -new THREE.Box3().setFromObject(model,true).min.z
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
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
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
  function draw(now) {
    request = 0
    // Limit just the resting motion to ~30 fps. Flight, spring, and input
    // use the full refresh rate. The close view still renders on demand.
    if (!dirty && !flight && orbit.released===null && now-lastDraw<32) {
      schedule()
      return
    }
    dirty = false
    lastDraw = now
    if (flight) {
      const {from,target,start,duration,done} = flight
      const t = reduced.matches ? 1 : THREE.MathUtils.clamp((now-start)/duration,0,1)
      focus = THREE.MathUtils.lerp(from,target,t*t*t*(10+t*(6*t-15)))
      if (t===1) {
        flight = null
        orbit.reset()
        if (!target && !reduced.matches) orbit.release(now)
        done()
      }
    } else if (atTable()) {
      orbit.update(now,reduced.matches)
    }
    pose()
    renderer.render(scene,camera)
    if (flight || (atTable() && !orbit.held && !reduced.matches)) schedule()
  }
  function pose() {
    // Parallel projection throughout the flight. At the end the optical
    // axis is perpendicular to the LCD and rows align with the viewport.
    // Straighten large turns before zooming in, so a sideways case still
    // fits the viewport if the user clicks during a spring return.
    const zoom = THREE.MathUtils.lerp(focus,focus*focus,Math.min(1,Math.abs(orbit.yaw)))
    const yaw = .403*(1-focus) + orbit.yaw*(1-focus)**3
    const tilt = (.696 + orbit.tilt) * (1-zoom)
    const distance = .31 - .13*zoom
    const x = Math.sin(yaw), y = -Math.cos(yaw)
    camera.position.set(x*Math.sin(tilt),y*Math.sin(tilt),Math.cos(tilt))
      .multiplyScalar(distance).add(model.position)
    camera.up.set(-x*Math.cos(tilt),-y*Math.cos(tilt),Math.sin(tilt))
    camera.lookAt(model.position)
    camera.translateX(orbit.x*(1-focus))
    camera.translateY(orbit.y*(1-focus))
    const overview = Math.max(.142, .151/aspect)
    const close = Math.max(.086, .119/aspect)
    const height = THREE.MathUtils.lerp(overview,close,zoom)
    const half = height/2
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect})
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
  function hitsModel(event) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height)
    ray.setFromCamera(pointer,camera)
    return ray.intersectObject(model,true).length > 0
  }
  function fly(target,done) {
    // Freeze the current orbit through the flight, even mid-rebound.
    const duration = 880 + 430*Math.abs(orbit.yaw)/Math.PI
    flight = {from:focus,target,done,start:performance.now(),duration}
    invalidate()
  }
  function pauseOrbit(value) {
    paused = value
    invalidate()
  }
  reduced.addEventListener('change',() => invalidate())
  return {model,camera,invalidate,hitsModel,fly,orbit,atTable,pauseOrbit}
}
