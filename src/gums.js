import * as THREE from '../vendor/three.min.js?v=6'
import { layer } from './layer.js'
import { arrange, capacity, flippedBack, insertWidths, pickGums, placeGums, shadeGums, wrapperWidths } from './gum-pile.js?v=1'

// Quieter than the console, like the box and the caps.
export const brightness = .55
const fadeTime = 350
const phone = () => Math.min(screen.width,screen.height)<600

async function loadPicture(name) {
  const map = await new THREE.TextureLoader().loadAsync(new URL(`../assets/gums/${name}.webp?v=1`, import.meta.url).href)
  map.flipY = false
  map.anisotropy = 4
  return map
}
async function loadPrint(name,width) {
  const map = await loadPicture(name+'-'+width)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}
async function deskPrint(id) {
  const map = await loadPrint(id,wrapperWidths[phone() ? 0 : 1])
  // Seen from above, the desk needs no more than this.
  map.anisotropy = 2
  return map
}
const closePrint = id => loadPrint(id,wrapperWidths[phone() ? 2 : 3])
const carPrint = car => loadPrint('insert-'+car,insertWidths[phone() ? 0 : 1])
const loadModel = name => new THREE.GLTFLoader().loadAsync(new URL(`../assets/${name}.glb?v=1`, import.meta.url).href)

// All or nothing, without leaving a picture of a failed load in memory.
async function loadAll(loads) {
  const results = await Promise.allSettled(loads)
  const failed = results.find(({status})=>status==='rejected')
  if (!failed) return results.map(({value})=>value)
  for (const {value} of results) value?.dispose?.()
  throw failed.reason
}

// The table and the gums read the same list, so shadows need no extra pass.
export function createGumUniforms() {
  return {
    // The fourth number is the strength of the shadow. It has to start at 0,
    // because a smaller pile leaves a place unused.
    gums:{value:Array.from({length:capacity},()=>new THREE.Vector4(0,0,0,0))},
    gumTurns:{value:Array.from({length:capacity},()=>new THREE.Matrix3())},
    gumRays:{value:Array.from({length:capacity},()=>new THREE.Vector3(0,0,1))},
    gumPile:{value:new THREE.Vector2()}
  }
}
function shaded(material,uniforms,slot) {
  material.color.setScalar(brightness)
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms,{slot:{value:slot}})
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 desk;')
      .replace('#include <project_vertex>','#include <project_vertex>\ndesk = (modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',`#include <common>\nvarying vec3 desk;\nuniform int slot;\n${shadeGums}`)
      .replace('#include <opaque_fragment>',`
        vec2 gummed = shadeGums(desk,slot);
        outgoingLight *= mix(.4,1.,gummed.x)*gummed.y;
        #include <opaque_fragment>`)
  }
  // All gums share one program.
  material.customProgramCacheKey = () => 'gum'
  return material
}

// The gum for the close look with paper that opens, the bare gum and the car.
// It is only in memory while someone inspects it.
async function loadOpening(item,slot,{items,pile,renderer,scene,camera,uniforms}) {
  const [file,creases,paper,car] = await loadAll([
    loadModel('gum-open'), loadPicture('creases'), closePrint(item.id), carPrint(item.car)
  ])
  const model = file.scene, parts = {}
  model.traverse(part => { if (part.isMesh) parts[part.material.name] = part })
  const {wrapper,insert} = parts
  shaded(wrapper.material,uniforms,slot)
  wrapper.material.map = paper
  wrapper.material.normalMap = creases
  insert.material.map = car
  // The same triangles from behind are the white side of the paper.
  const white = new THREE.MeshStandardMaterial({color:0xe9e6dd,roughness:.7,side:THREE.BackSide})
  for (const part of [wrapper,insert]) {
    const back = part.clone()
    back.material = white
    part.parent.add(back)
  }
  // The renderer's own shadow material is shared and would hold on to the pictures.
  const shade = new THREE.MeshDepthMaterial()
  const colours = new Map()
  model.traverse(part => {
    if (!part.isMesh) return
    colours.set(part.material,part===wrapper ? new THREE.Color(1,1,1) : part.material.color.clone())
    part.castShadow = part.receiveShadow = true
    part.customDepthMaterial = shade
    // Bones move points outside of the resting bounds.
    part.frustumCulled = false
  })
  let disposed = false, request = 0
  function dispose() {
    disposed = true
    const skeletons = new Set()
    model.traverse(part => {
      if (!part.isMesh) return
      part.geometry.dispose()
      if (part.skeleton) skeletons.add(part.skeleton)
    })
    for (const skeleton of skeletons) skeleton.dispose()
    for (const map of [wrapper.material.map,creases,insert.material.map]) map.dispose()
    for (const material of [shade,...colours.keys()]) material.dispose()
  }
  try {
    const clip = file.animations[0]
    const mixer = new THREE.AnimationMixer(model)
    const action = mixer.clipAction(clip)
    action.setLoop(THREE.LoopOnce)
    action.play()
    // A time outside of the clip stops the action for good.
    const pose = amount => mixer.setTime(clip.duration*THREE.MathUtils.clamp(amount,0,.9999))
    // The picture has to make room before the paper gets there, so every step
    // also covers the next ones.
    const steps = 24, boxes = []
    for (let i=0;i<=steps;i++) {
      pose(i/steps)
      model.updateMatrixWorld(true)
      boxes.push(new THREE.Box3().setFromObject(model,true))
    }
    const room = boxes.map((_,i)=>boxes.slice(0,i+4).reduce((all,box)=>all.union(box),new THREE.Box3()))
    // Average the steps, or the camera would stop and start.
    const smooth = room.map((_,i)=>{
      const near = i===0 ? [boxes[0]] : room.slice(Math.max(0,i-3),i+4), box = new THREE.Box3()
      for (const end of ['min','max']) {
        box[end].set(0,0,0)
        for (const other of near) box[end].addScaledVector(other[end],1/near.length)
      }
      return box
    })
    pose(0)
    const bounds = boxes[0].clone()
    await renderer.compileAsync(model,camera(),scene)
    return {
      kind:'gum', key:'gum'+slot, slot, model, rest:item.mesh, side:item.side, bounds, dispose,
      get design() { return item.id },
      get upended() { return item.side==='back' && flippedBack(item.id) },
      upload() { for (const map of [wrapper.material.map,creases,insert.material.map]) renderer.initTexture(map) },
      open(amount) {
        pose(amount)
        const at = amount*steps, i = Math.min(steps-1,Math.floor(at))
        for (const end of ['min','max']) bounds[end].lerpVectors(smooth[i][end],smooth[i+1][end],at-i)
      },
      light(value) { for (const [material,colour] of colours) material.color.copy(colour).multiplyScalar(value) },
      // Load another wrapper and the car that belongs to it. Call `show` or `drop`
      // on the result. Resolves to null when a later choice has replaced this one.
      load:async id => {
        const current = ++request
        if (id===item.id) return {id,show() {},drop() {}}
        const stale = () => disposed || current!==request
        const onDesk = () => items.find(one=>one!==item && one.id===id)
        let maps
        try {
          maps = await loadAll([closePrint(id),carPrint(pile.cars[id]),...(onDesk() ? [] : [deskPrint(id)])])
        } catch (error) {
          if (stale()) return null
          throw error
        }
        const drop = () => { for (const map of maps) map.dispose() }
        if (stale()) {
          drop()
          return null
        }
        // Now, because a frame in the middle of the motion has no time for it.
        for (const map of maps) renderer.initTexture(map)
        // If this wrapper lies on the desk already, both gums change places, so that all differ.
        const show = () => {
          const other = onDesk()
          if (other) {
            [item.material.map,other.material.map] = [other.material.map,item.material.map]
            Object.assign(other,{id:item.id,car:item.car})
          }
          const materials = [wrapper.material,insert.material,item.material]
          for (const [i,map] of maps.entries()) {
            materials[i].map.dispose()
            materials[i].map = map
          }
          Object.assign(item,{id,car:pile.cars[id]})
        }
        return {id,show,drop}
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}

// A few wrapped gums on the desk, one draw call each.
export class DeskGums {
  constructor({scene,renderer,camera,uniforms,invalidate,reduced}) {
    Object.assign(this,{scene,renderer,camera,uniforms,invalidate,reduced})
    this.items = []
    this.fade = 1
  }

  get count() {
    return this.items.length
  }

  // Loads after everything else. Without its pictures there is no pile.
  async load() {
    const {scene:model} = await loadModel('gum')
    const pile = pickGums(...this.size), {items} = pile
    // One picture after another, so that a phone never stops to take in all of them.
    const maps = []
    try {
      for (const {id} of items) {
        const map = await deskPrint(id)
        maps.push(map)
        this.renderer.initTexture(map)
      }
    } catch (error) {
      for (const map of maps) map.dispose()
      throw error
    }
    let shape
    model.traverse(part => { if (part.isMesh) shape = part })
    for (const [slot,item] of items.entries()) {
      item.material = shaded(shape.material.clone(),this.uniforms,slot)
      item.material.map = maps[slot]
      item.material.transparent = true
      item.mesh = new THREE.Mesh(shape.geometry,item.material)
      item.mesh.scale.copy(shape.scale)
      item.opacity = 0
    }
    const group = new THREE.Group()
    group.add(...items.map(item=>item.mesh))
    await this.renderer.compileAsync(group,this.camera(),this.scene)
    this.items = items
    this.pile = pile
    this.place()
    this.scene.add(group)
    this.fade = this.reduced() ? 1 : 0
    this.invalidate()
  }

  // Keep the same pile, but move it to where this window has room for it.
  resize(width,height) {
    this.size = [width,height]
    this.place()
  }

  place() {
    if (!this.count) return
    const place = placeGums(...this.size,this.pile), matrix = new THREE.Matrix4()
    const {gumPile,gumTurns,gumRays,gums} = this.uniforms
    gumPile.value.set(place.x,place.y)
    for (const [slot,{position,rotation}] of arrange(this.pile,place).entries()) {
      const {mesh,opacity} = this.items[slot]
      mesh.position.fromArray(position)
      mesh.quaternion.fromArray(rotation)
      mesh.updateMatrixWorld(true)
      gums.value[slot].copy(mesh.position).setW(opacity)
      gumTurns.value[slot].setFromMatrix4(matrix.makeRotationFromQuaternion(mesh.quaternion)).transpose()
      // No part may be zero, because the shader divides by it.
      gumRays.value[slot].set(-.62,.55,1).normalize().applyMatrix3(gumTurns.value[slot]).addScalar(1e-5)
    }
  }

  // The gum under the pointer, or -1.
  hit(raycaster) {
    const [nearest] = raycaster.intersectObjects(this.items.map(item=>item.mesh),false)
    return nearest ? this.items.findIndex(item=>item.mesh===nearest.object) : -1
  }

  // Returns true while the entrance is running. The `held` gum is drawn by the
  // close look. Those lying on it clear the way first, as `lift` begins.
  update(dt,opacity,held=-1,lift=0) {
    if (!this.count) return false
    this.fade = Math.min(1,this.fade+dt*1000/fadeTime)
    for (const [slot,item] of this.items.entries()) {
      let alpha = this.fade*opacity
      if (held>=0 && slot>held) alpha *= 1-THREE.MathUtils.smoothstep(lift,0,.02)
      item.opacity = slot===held ? this.fade*(1-THREE.MathUtils.smoothstep(lift,0,.3)) : alpha
      this.uniforms.gums.value[slot].w = item.opacity
      item.mesh.visible = slot!==held && alpha>0
      item.material.opacity = alpha
      item.mesh.renderOrder = layer(slot,alpha)
    }
    return this.fade<1
  }

  take(slot) {
    return loadOpening(this.items[slot],slot,this)
  }
}
