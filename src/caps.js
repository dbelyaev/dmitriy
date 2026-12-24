import * as THREE from '../vendor/three.min.js?v=5'
import { cap, capacity, faceWidths, pickPile, placePile, shadeCaps } from './pile.js?v=1'

// Quieter than the console, like the box.
export const brightness = .55
const fadeTime = 350

function picture(id,side,width) {
  return new URL(`../assets/caps/${id}-${side}-${width}.webp?v=1`, import.meta.url).href
}
// One texture can replace any other: every design has the same outline.
async function loadFace(id,side,width) {
  const map = await new THREE.TextureLoader().loadAsync(picture(id,side,width))
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}
const deskWidth = () => faceWidths[Math.min(screen.width,screen.height)<600 ? 0 : 1]

// The table and the caps read the same list, so shadows need no extra pass.
export function createCapUniforms() {
  return {
    // The fourth number is the strength of the shadow. It has to start at 0,
    // because a smaller pile leaves some places unused.
    caps:{value:Array.from({length:capacity},()=>new THREE.Vector4(0,0,0,0))},
    capSlopes:{value:Array.from({length:capacity},()=>new THREE.Vector2())},
    pile:{value:new THREE.Vector2()}
  }
}
function shaded(source,uniforms,slot) {
  const material = source.clone()
  material.color.setScalar(brightness)
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms,{slot:{value:slot}})
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 desk;')
      .replace('#include <project_vertex>','#include <project_vertex>\ndesk = (modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',`#include <common>\nvarying vec3 desk;\nuniform int slot;\n${shadeCaps}`)
      .replace('#include <opaque_fragment>',`
        vec2 capped = shadeCaps(desk,slot+1);
        outgoingLight *= mix(.4,1.,capped.x)*capped.y;
        #include <opaque_fragment>`)
  }
  // All caps share one program.
  material.customProgramCacheKey = () => 'cap'
  return material
}

// A handful of caps on the desk. Every one shows a single face in one draw call.
export class DeskCaps {
  constructor({scene,renderer,camera,uniforms,invalidate,reduced}) {
    Object.assign(this,{scene,renderer,camera,uniforms,invalidate,reduced})
    this.items = []
    this.fade = 1
    this.shapes = null
  }

  get count() {
    return this.items.length
  }

  // Loads after everything else. Without its pictures there is no pile.
  async load() {
    const {scene:model} = await new THREE.GLTFLoader().loadAsync(new URL('../assets/cap.glb?v=1', import.meta.url).href)
    const items = pickPile(), width = deskWidth()
    // One picture after another, so that a phone never stops to take in all six.
    const maps = []
    try {
      for (const {id,side} of items) {
        const map = await loadFace(id,side,width)
        maps.push(map)
        this.renderer.initTexture(map)
      }
    } catch (error) {
      for (const map of maps) map.dispose()
      throw error
    }
    this.shapes = Object.fromEntries(['front-up','back-up','back'].map(name=>[name,model.getObjectByName(name)]))
    const up = new THREE.Vector3(0,0,1), normal = new THREE.Vector3()
    const spin = new THREE.Quaternion(), flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI)
    for (const [slot,item] of items.entries()) {
      const shape = this.shapes[item.side+'-up']
      item.material = shaded(shape.material,this.uniforms,slot)
      item.material.map = maps[slot]
      item.material.transparent = true
      item.mesh = new THREE.Mesh(shape.geometry,item.material)
      item.mesh.quaternion.setFromUnitVectors(up,normal.set(-item.slope[0],-item.slope[1],1).normalize())
        .multiply(spin.setFromAxisAngle(up,item.turn))
      if (item.side==='back') item.mesh.quaternion.multiply(flip)
      // Upper caps first, so that fading ones do not show those below them.
      item.mesh.renderOrder = 10-slot
      item.opacity = 0
      this.uniforms.capSlopes.value[slot].fromArray(item.slope)
    }
    const group = new THREE.Group()
    group.add(...items.map(item=>item.mesh))
    await this.renderer.compileAsync(group,this.camera(),this.scene)
    this.items = items
    this.place()
    this.scene.add(group)
    this.fade = this.reduced() ? 1 : 0
    this.invalidate()
  }

  // Keep the same pile, but move it to where this window has room for it.
  resize(aspect) {
    this.aspect = aspect
    this.place()
  }

  place() {
    if (!this.count) return
    const {x,y} = placePile(this.aspect)
    this.uniforms.pile.value.set(x,y)
    for (const [slot,item] of this.items.entries()) {
      item.mesh.position.set(x+item.x,y+item.y,item.z)
      item.mesh.updateMatrixWorld(true)
      this.uniforms.caps.value[slot].copy(item.mesh.position).setW(item.opacity)
    }
  }

  // The cap under the pointer, or -1.
  hit(raycaster) {
    const [nearest] = raycaster.intersectObjects(this.items.map(item=>item.mesh),false)
    return nearest ? this.items.findIndex(item=>item.mesh===nearest.object) : -1
  }

  // Returns true while the entrance is running. The `held` cap is drawn by the
  // close look. Those lying on it clear the way first, as `lift` begins.
  update(dt,opacity,held=-1,lift=0) {
    if (!this.count) return false
    this.fade = Math.min(1,this.fade+dt*1000/fadeTime)
    for (const [slot,item] of this.items.entries()) {
      let alpha = this.fade*opacity
      if (held>=0 && slot>held) alpha *= 1-THREE.MathUtils.smoothstep(lift,0,.02)
      item.opacity = slot===held ? this.fade*(1-THREE.MathUtils.smoothstep(lift,0,.3)) : alpha
      this.uniforms.caps.value[slot].w = item.opacity
      item.mesh.visible = slot!==held && alpha>0
      item.material.opacity = alpha
    }
    return this.fade<1
  }

  // The complete cap for the close look. Its pictures stay outside of video
  // memory until upload().
  async take(slot) {
    const item = this.items[slot]
    const loadBoth = async id => {
      const loads = await Promise.allSettled(['front','back'].map(side=>loadFace(id,side,faceWidths.at(-1))))
      const failed = loads.find(({status})=>status==='rejected')
      if (!failed) return loads.map(({value})=>value)
      for (const {value} of loads) value?.dispose()
      throw failed.reason
    }
    const materials = ['front-up','back'].map(name=>shaded(this.shapes[name].material,this.uniforms,slot))
    const model = new THREE.Group()
    model.add(...['front-up','back'].map((name,i)=>new THREE.Mesh(this.shapes[name].geometry,materials[i])))
    const show = maps => maps.forEach((map,i)=>{
      materials[i].map?.dispose()
      materials[i].map = map
    })
    const {renderer} = this
    let request = 0, disposed = false
    try {
      show(await loadBoth(item.id))
      await renderer.compileAsync(model,this.camera(),this.scene)
    } catch (error) {
      for (const material of materials) { material.map?.dispose(); material.dispose() }
      throw error
    }
    const half = new THREE.Vector3(cap.radius,cap.radius,cap.thickness/2)
    return {
      kind:'cap', key:'cap'+slot, slot, model, rest:item.mesh,
      side:item.side, bounds:new THREE.Box3(half.clone().negate(),half),
      get design() { return item.id },
      upload() { for (const {map} of materials) renderer.initTexture(map) },
      light(value) { for (const material of materials) material.color.setScalar(value) },
      // Print another design on this cap, here and on the desk. Resolves to
      // false when a later choice has replaced this one.
      change:async id => {
        const current = ++request
        if (id===item.id) return true
        const small = loadFace(id,item.side,deskWidth())
        const [large,desk] = await Promise.allSettled([loadBoth(id),small])
        const failed = [large,desk].find(({status})=>status==='rejected')
        if (failed || disposed || current!==request) {
          for (const map of [...(large.value ?? []),desk.value]) map?.dispose()
          if (failed && !disposed && current===request) throw failed.reason
          return false
        }
        show(large.value)
        item.material.map.dispose()
        item.material.map = desk.value
        item.id = id
        this.invalidate()
        return true
      },
      dispose() {
        disposed = true
        for (const material of materials) { material.map?.dispose(); material.dispose() }
      }
    }
  }
}
