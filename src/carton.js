import * as THREE from '../vendor/three.min.js?v=5'

// The complete box for the close look, with an inside and an opening end.
// It is only in memory while someone inspects it.
export const artworkWidths = [2048,1536]
// Both prints fold into the same carton, so they share its model. The cartoon
// print is on white card, the red one on the brown board of the model.
export const card = {'elektroniks-used':'#e0dbcf','elektroniks-new':'#efedea'}
export const shape = kind => kind.replace('elektroniks-','')

function artwork(kind) {
  // Phones save about 19 MB of video memory with the smaller picture.
  const small = Math.min(screen.width,screen.height)<600
  const width = artworkWidths[small ? 1 : 0]
  return new URL(`../assets/carton-${kind}-${width}.webp?v=1`, import.meta.url).href
}

export async function loadCarton(kind,{renderer,scene,camera}) {
  const url = new URL(`../assets/carton-${shape(kind)}.glb?v=1`, import.meta.url).href
  const [file,picture] = await Promise.allSettled([
    new THREE.GLTFLoader().loadAsync(url), new THREE.TextureLoader().loadAsync(artwork(kind))
  ])
  const model = file.value?.scene, map = picture.value
  // The renderer's own shadow material is shared. It would hold on to the
  // artwork after the box is gone and upload it again.
  // Shadows use a native depth texture, so the depth packing does not matter.
  const shade = new THREE.MeshDepthMaterial()
  const materials = new Set()
  model?.traverse(item => {
    if (!item.isMesh) return
    materials.add(item.material)
    item.castShadow = item.receiveShadow = true
    item.customDepthMaterial = shade
    // Bones and dents move vertices outside of the resting bounds.
    item.frustumCulled = false
  })
  function dispose() {
    model?.traverse(item => {
      if (!item.isMesh) return
      item.geometry.dispose()
      item.skeleton?.dispose()
    })
    for (const material of [shade,...materials]) material.dispose()
    map?.dispose()
  }
  try {
    for (const {status,reason} of [file,picture]) if (status==='rejected') throw reason
    map.flipY = false
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const colours = new Map()
    for (const material of materials) {
      if (material.name==='print') material.map = map
      if (material.name==='board' && card[kind]) material.color.set(card[kind])
      colours.set(material,material.color.clone())
    }
    const mixer = new THREE.AnimationMixer(model)
    const action = mixer.clipAction(file.value.animations[0])
    action.setLoop(THREE.LoopOnce)
    action.play()
    // The clip lasts one second. Any time outside of it stops the action for good.
    const open = amount => mixer.setTime(THREE.MathUtils.clamp(amount,0,.9999))
    const measure = amount => {
      open(amount)
      // The lid comes before its bones in the file and would follow old ones.
      model.updateMatrixWorld(true)
      return new THREE.Box3().setFromObject(model,true)
    }
    const opened = measure(1), closed = measure(0)
    const bounds = closed.clone()
    await renderer.compileAsync(model,camera(),scene)
    return {
      kind:'box', key:'box'+kind, model, bounds, dispose,
      upload() { renderer.initTexture(map) },
      open(amount) {
        open(amount)
        bounds.min.lerpVectors(closed.min,opened.min,amount)
        bounds.max.lerpVectors(closed.max,opened.max,amount)
      },
      light(brightness) {
        for (const [material,colour] of colours) material.color.copy(colour).multiplyScalar(brightness)
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}
