// The IM-23 has one primitive per mesh. Resolve materials before swapping
// so an in-progress button press and the live LCD always stay on the same nodes.
export async function loadVariations({parser,scene},makePolishedSky) {
  let polishedSky
  const extension = 'KHR_materials_variants'
  const {variants} = parser.json.extensions[extension]
  const slots = []
  scene.traverse(mesh=>{
    if (!mesh.isMesh) return
    const ref = parser.associations.get(mesh)
    const primitive = parser.json.meshes[ref.meshes].primitives[ref.primitives]
    const data = primitive.extensions?.[extension]
    if (data) slots.push({mesh,original:mesh.material,mappings:data.mappings})
  })
  const options = await Promise.all(variants.map(async ({name,extras},index)=>{
    const materials = await Promise.all(slots.map(({mappings,original})=>{
      const mapping = mappings.find(m=>m.variants.includes(index))
      return mapping ? parser.getDependency('material',mapping.material) : original
    }))
    return {
      name,...extras,
      apply() {
        slots.forEach(({mesh,original},i)=>{
          mesh.material = materials[i]
          if (mesh.material!==original) parser.assignFinalMaterial(mesh)
          if (mesh.material.userData.polished && makePolishedSky) {
            polishedSky ??= makePolishedSky()
            mesh.material.envMap = polishedSky
          }
        })
      }
    }
  }))
  return options
}
