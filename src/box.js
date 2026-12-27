import * as THREE from '../vendor/three.min.js?v=6'
import { layer } from './layer.js'

// The carton lies face up behind the console, cropped by the edge of the window.
// Metres on the desk and radians. The models only include the sides seen from here.
export const place = {x:-.124,y:.034,angle:.8}
// The first one lies on the desk until someone chooses. One carton came in two prints.
export const boxes = ['elektroniks-used','elektroniks-new','used','new','none']
// Quieter than the console without looking unlit.
export const brightness = .4
const fadeTime = 350

async function load(kind,{renderer,scene,camera}) {
  const url = new URL('../assets/box-'+kind+'.glb?v=3', import.meta.url).href
  const {scene:model} = await new THREE.GLTFLoader().loadAsync(url)
  const bounds = new THREE.Box3().setFromObject(model,true)
  model.position.set(place.x,place.y,-bounds.min.z)
  model.rotation.z = place.angle
  // A click can come before the first frame.
  model.updateMatrixWorld(true)
  const materials = new Set()
  model.traverse(item => {
    if (!item.isMesh) return
    materials.add(item.material)
  })
  for (const material of materials) {
    material.color.multiplyScalar(brightness)
    material.transparent = true
    if (!material.map) continue
    material.map.anisotropy = 4
    renderer.initTexture(material.map)
  }
  await renderer.compileAsync(model,camera(),scene)
  function dispose() {
    model.traverse(item => { if (item.isMesh) item.geometry.dispose() })
    for (const material of materials) {
      material.map?.dispose()
      material.dispose()
    }
  }
  return {kind,model,bounds,materials,dispose}
}

// Keeps at most one box on the desk. The table draws its shadow.
export class DeskBox {
  constructor({scene,renderer,camera,uniforms,invalidate,reduced}) {
    Object.assign(this,{scene,renderer,camera,uniforms,invalidate,reduced})
    this.current = null
    this.request = 0
    this.fade = 1
    uniforms.box.value = [place.x,place.y,Math.cos(place.angle),Math.sin(place.angle)]
  }

  // Height of the resting model's origin. The complete box has an underside
  // that this one lacks, so it cannot work out the same height by itself.
  get height() {
    return this.current?.model.position.z ?? 0
  }

  get kind() {
    return this.current?.kind ?? 'none'
  }

  // Resolves to false when a later choice has replaced this one. The previous
  // box stays on the desk until its replacement is ready or if loading fails.
  async choose(kind) {
    const request = ++this.request
    if (kind===this.kind) return true
    let next = null
    try {
      if (kind!=='none') next = await load(kind,this)
    } catch (error) {
      if (request===this.request) throw error
    }
    if (request!==this.request) {
      next?.dispose()
      return false
    }
    const previous = this.current
    if (previous) {
      this.scene.remove(previous.model)
      previous.dispose()
    }
    this.current = next
    if (next) {
      this.scene.add(next.model)
      // Swapping one box for the other needs no second entrance.
      this.fade = previous || this.reduced() ? 1 : 0
    }
    this.invalidate()
    return true
  }

  // A plain block is enough to find the box under the pointer.
  hit(ray) {
    if (!this.current) return false
    const {model,bounds} = this.current
    const local = ray.clone().applyMatrix4(model.matrixWorld.clone().invert())
    return local.intersectsBox(bounds)
  }

  // Returns true while the entrance is running. `opacity` fades the box away
  // in the close view and together with the desk. A box that has been picked up
  // leaves only its shadow behind.
  update(dt,opacity,shadow=opacity) {
    this.fade = Math.min(1,this.fade+dt*1000/fadeTime)
    const alpha = this.current ? this.fade*opacity : 0
    this.uniforms.boxOpacity.value = this.current ? this.fade*shadow : 0
    if (!this.current) return false
    const {model} = this.current, order = layer(0,alpha)
    model.visible = alpha>0
    model.traverse(item => { item.renderOrder = order })
    for (const material of this.current.materials) material.opacity = alpha
    return this.fade<1
  }
}
