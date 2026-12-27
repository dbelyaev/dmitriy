// Repacks the complete, animated carton for the close look. Its artwork is
// stored apart, so phones can fetch a smaller picture for the same model.
const sizes = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const readers = {5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}
const vertexTarget = 34962, indexTarget = 34963

function read(gltf,view,index) {
  const {bufferView,byteOffset=0,count,componentType,type} = gltf.accessors[index]
  const [width,method] = readers[componentType]
  const size = sizes[type], data = view(bufferView)
  const stride = gltf.bufferViews[bufferView].byteStride ?? size*width
  return Array.from({length:count*size},(_,i)=>data[method](byteOffset+Math.floor(i/size)*stride+i%size*width))
}
// Normals fit one signed byte and artwork two. Vertex rows align to four bytes.
const encodings = {
  NORMAL(values) {
    const out = new Int8Array(values.length/3*4)
    for (let i=0;i<values.length/3;i++) {
      const v = values.slice(i*3,i*3+3), length = Math.hypot(...v)
      v.forEach((x,j)=>{ out[i*4+j] = Math.round(x/length*127) })
    }
    return {array:out,componentType:5120,normalized:true,byteStride:4}
  },
  TEXCOORD_0:values => ({
    array:Uint16Array.from(values,x=>Math.round(Math.min(1,Math.max(0,x))*65535)),componentType:5123,normalized:true
  }),
  JOINTS_0:values => ({array:Uint8Array.from(values),componentType:5121}),
  indices:values => ({array:Uint16Array.from(values),componentType:5123})
}

// Returns the JSON and binary parts of the new GLB.
export function repack(source,view,{generator='tools/bake-box.js',encode={}}={}) {
  const gltf = structuredClone(source)
  const chunks = [], accessors = [], bufferViews = [], done = new Map()
  let offset = 0
  function convert(index,usage,target) {
    if (done.has(index)) return done.get(index)
    const {count,type,min,max} = source.accessors[index]
    const values = read(source,view,index)
    const {array,byteStride,...format} = (encode[usage] ?? encodings[usage])?.(values) ?? {array:Float32Array.from(values),componentType:5126}
    const bytes = Buffer.from(array.buffer)
    const padded = Buffer.alloc(Math.ceil(bytes.length/4)*4)
    bytes.copy(padded)
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,
      ...(byteStride && {byteStride}),...(target && {target})})
    chunks.push(padded)
    offset += padded.length
    const limits = ['POSITION','input'].includes(usage) ? {min,max} : {}
    accessors.push({bufferView:bufferViews.length-1,...format,count,type,...limits})
    done.set(index,accessors.length-1)
    return accessors.length-1
  }
  const attributes = list => {
    for (const name of Object.keys(list)) list[name] = convert(list[name],name,vertexTarget)
  }
  for (const {primitives} of gltf.meshes) for (const primitive of primitives) {
    attributes(primitive.attributes)
    primitive.targets?.forEach(attributes)
    primitive.indices = convert(primitive.indices,'indices',indexTarget)
  }
  for (const skin of gltf.skins ?? []) skin.inverseBindMatrices = convert(skin.inverseBindMatrices,'matrix')
  for (const {samplers} of gltf.animations ?? []) for (const sampler of samplers) {
    sampler.input = convert(sampler.input,'input')
    sampler.output = convert(sampler.output,'output')
  }
  for (const {pbrMetallicRoughness} of gltf.materials) delete pbrMetallicRoughness.baseColorTexture
  for (const unused of ['images','textures','samplers']) delete gltf[unused]
  Object.assign(gltf,{
    asset:{version:'2.0',generator},
    extensionsUsed:['KHR_mesh_quantization'], extensionsRequired:['KHR_mesh_quantization'],
    accessors, bufferViews, buffers:[{byteLength:offset}]
  })
  return {gltf,binary:Buffer.concat(chunks)}
}
