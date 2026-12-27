// Optional offline rebuild of the chewing gums on the table: pictures, shapes and piles.
// node tools/bake-gums.js <turbo-gum/revisions/r05/build-001> [absolute-path-to-cwebp]
// Requires cwebp.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { repack } from './carton-glb.js'
import { creaseWidth, insertWidths, wrapperWidths } from '../src/gum-pile.js'

const [source,cwebp='cwebp'] = process.argv.slice(2)
assert.ok(source,'Pass the folder with turbo-gum.glb, turbo-gum-open.glb and pictures')
const root = resolve(import.meta.dirname,'..')

const steps = 200
function open(name) {
  const bytes = readFileSync(join(source,name)), length = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8',20,20+length))
  const view = index => {
    const {byteOffset=0,byteLength} = gltf.bufferViews[index]
    return bytes.subarray(28+length+byteOffset,28+length+byteOffset+byteLength)
  }
  return {gltf,view}
}
// Bone weights are always one or zero. Points are whole steps of 5 µm, which the bones
// and the node of the bare gum turn back into millimetres.
const encoders = skins => ({
  WEIGHTS_0:values=>({array:Uint8Array.from(values,x=>Math.round(x*255)),componentType:5121,normalized:true}),
  ...(skins && {
    POSITION(values) {
      const array = new Int16Array(values.length/3*4)
      values.forEach((x,i)=>{ array[Math.floor(i/3)*4+i%3] = Math.round(x*steps) })
      return {array,componentType:5122,byteStride:8}
    },
    matrix:values=>({array:Float32Array.from(values,(x,i)=>i%16<12 ? x/steps : x),componentType:5126})
  })
})
// The page attaches the pictures and shows the white side of the paper from the same triangles.
function keepPrints(gltf) {
  const materials = []
  for (const mesh of gltf.meshes) {
    mesh.primitives = mesh.primitives.filter(({material})=>gltf.materials[material].name!=='paper')
    for (const primitive of mesh.primitives) {
      delete primitive.extensions
      const {name,pbrMetallicRoughness} = gltf.materials[primitive.material]
      const label = name.startsWith('kent') ? 'wrapper' : name.replace(/-.*/,'')
      primitive.material = materials.push({name:label,pbrMetallicRoughness})-1
    }
  }
  gltf.materials = materials
  delete gltf.extensions
  return materials
}
function write(output,{gltf,binary}) {
  const text = JSON.stringify(gltf), json = Buffer.from(text.padEnd(text.length+(4-text.length%4)%4))
  const header = Buffer.alloc(20), second = Buffer.alloc(8)
  header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(28+json.length+binary.length,8)
  header.writeUInt32LE(json.length,12); header.write('JSON',16)
  second.writeUInt32LE(binary.length); second.write('BIN\0',4)
  const bytes = Buffer.concat([header,json,second,binary])
  writeFileSync(join(root,'assets',output),bytes)
  console.log(output,bytes.length,'bytes')
}
// Its desk is Z-up, like the scripts of the model, and a gum turns about its middle.
function save(name,output,keep) {
  const {gltf,view} = open(name), materials = keepPrints(gltf)
  const top = gltf.nodes[0]
  delete top.rotation
  delete top.translation
  const packed = repack(gltf,view,{generator:'tools/bake-gums.js',encode:encoders(gltf.skins)})
  if (gltf.skins) {
    packed.gltf.nodes.find(node=>node.name==='gum').scale = new Array(3).fill(1/steps)
    for (const {min,max,componentType} of packed.gltf.accessors) if (componentType===5122) {
      for (const list of [min,max]) list.forEach((x,i)=>{ list[i] = Math.round(x*steps) })
    }
  }
  assert.deepEqual(materials.map(m=>m.name),keep)
  write(output,packed)
}
save('turbo-gum.glb','gum.glb',['wrapper'])
save('turbo-gum-open.glb','gum-open.glb',['wrapper','insert','gum'])

const names = open('turbo-gum.glb').gltf.extensions.KHR_materials_variants.variants.map(v=>v.name)
const inserts = ['cagiva','civic','dodge','lincoln','lancia','zaz']
const folder = join(root,'assets/gums')
mkdirSync(folder,{recursive:true})
const jobs = [
  ...names.flatMap(name=>wrapperWidths.map(width=>({name,width,quality:width>512 ? 70 : 72,limit:150_000}))),
  ...inserts.flatMap(name=>insertWidths.map(width=>({name:'insert-'+name,width,quality:72,limit:48_000}))),
  {name:'creases',width:creaseWidth,quality:80,limit:10_000}
]
async function work() {
  while (jobs.length) {
    const job = jobs.shift(), {name,width,quality,limit} = job
    const output = join(folder,name==='creases' ? 'creases.webp' : `${name}-${width}.webp`)
    await promisify(execFile)(cwebp,['-quiet','-m','6','-q',String(quality),'-sharp_yuv','-resize',String(width),'0',
      join(source,'pictures',name+'.webp'),'-o',output])
    // Coarse scans hold noise that costs much and shows nothing.
    if (readFileSync(output).length>limit) jobs.push({...job,quality:quality-6})
  }
}
await Promise.all([1,2,3,4].map(work))

const piles = JSON.parse(readFileSync(join(source,'..','piles.json'),'utf8'))
writeFileSync(join(root,'src/gum-piles.js'),`// Generated by tools/bake-gums.js. Every pile lists its gums from the bottom up:
// middle in millimetres, then the rotation as a quaternion x, y, z, w.
export const wrappers = ${JSON.stringify(names).replaceAll('"',"'").replaceAll(',',', ')}
export const inserts = ${JSON.stringify(inserts).replaceAll('"',"'").replaceAll(',',', ')}
export const piles = [
${piles.map(p=>'  [\n'+p.map(g=>'    ['+g.join(', ')+']').join(',\n')+'\n  ]').join(',\n')}
]
`)
