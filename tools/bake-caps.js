// Optional offline rebuild of the caps on the table: pictures, shapes and piles.
// node tools/bake-caps.js <chupa-caps/revisions/r01/build-001> [absolute-path-to-cwebp]
// Requires cwebp.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { faceWidths } from '../src/pile.js'
import { radius, random, scatter, thickness } from './settle-caps.js'

const [source,cwebp='cwebp'] = process.argv.slice(2)
assert.ok(source,'Pass the folder with chupa-caps-variants.glb and faces')
const root = resolve(import.meta.dirname,'..')
const bytes = readFileSync(join(source,'chupa-caps-variants.glb'))
const length = bytes.readUInt32LE(12)
const gltf = JSON.parse(bytes.toString('utf8',20,20+length))

// Shapes. The source is Y-up with the back at zero. The desk is Z-up, and a
// cap turns over about its middle.
function read(index) {
  const {bufferView,count,componentType,type} = gltf.accessors[index]
  const size = {SCALAR:1,VEC2:2,VEC3:3}[type], start = 28+length+gltf.bufferViews[bufferView].byteOffset
  return Array.from({length:count},(_,i)=>Array.from({length:size},(_,j)=>
    componentType===5126 ? bytes.readFloatLE(start+4*(i*size+j)) : bytes.readUInt16LE(start+2*(i*size+j))))
}
const upright = ([x,y,z]) => [x,-z,y]
const surfaces = Object.fromEntries(gltf.meshes.map(({name,primitives:[{attributes,indices}]})=>[name,{
  position:read(attributes.POSITION).map(upright).map(([x,y,z])=>[x,y,z-thickness/2000]),
  normal:read(attributes.NORMAL).map(upright), uv:read(attributes.TEXCOORD_0), index:read(indices).flat()
}]))
// The desk only shows the upper face and the cut edge, in one draw call.
const shapes = {'front-up':['front','edge'],'back-up':['back','edge'],back:['back']}
const chunks = [], bufferViews = [], accessors = []
let offset = 0
function add(array,accessor,target,byteStride) {
  const data = Buffer.from(array.buffer), pad = (4-data.length%4)%4
  chunks.push(data,Buffer.alloc(pad))
  bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target,...(byteStride && {byteStride})})
  offset += data.length+pad
  return accessors.push({bufferView:bufferViews.length-1,...accessor})-1
}
const meshes = Object.entries(shapes).map(([name,parts])=>{
  const position = [], normal = [], uv = [], index = []
  for (const part of parts) {
    index.push(...surfaces[part].index.map(i=>i+position.length))
    position.push(...surfaces[part].position)
    normal.push(...surfaces[part].normal)
    uv.push(...surfaces[part].uv)
  }
  const count = position.length, f32 = Math.fround
  return {name,primitives:[{
    attributes:{
      POSITION:add(Float32Array.from(position.flat()),{componentType:5126,count,type:'VEC3',
        min:[0,1,2].map(k=>Math.min(...position.map(p=>f32(p[k])))),max:[0,1,2].map(k=>Math.max(...position.map(p=>f32(p[k]))))},34962),
      NORMAL:add(Int8Array.from(normal.flatMap(n=>[...n.map(v=>Math.round(v*127)),0])),{componentType:5120,normalized:true,count,type:'VEC3'},34962,4),
      TEXCOORD_0:add(Uint16Array.from(uv.flat(),v=>Math.round(v*65535)),{componentType:5123,normalized:true,count,type:'VEC2'},34962)
    },
    indices:add(Uint16Array.from(index),{componentType:5123,count:index.length,type:'SCALAR'},34963),
    material:name.startsWith('back') ? 1 : 0
  }]}
})
const roughness = side => gltf.materials.find(m=>m.name.endsWith(side)).pbrMetallicRoughness.roughnessFactor
const document = {
  asset:{version:'2.0',generator:'bake-caps'}, extensionsUsed:['KHR_mesh_quantization'], extensionsRequired:['KHR_mesh_quantization'],
  scene:0, scenes:[{nodes:meshes.map((_,i)=>i)}], nodes:meshes.map(({name},mesh)=>({name,mesh})),
  materials:['front','back'].map(name=>({name,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:roughness(name)}})),
  meshes, accessors, bufferViews, buffers:[{byteLength:offset}]
}
const text = JSON.stringify(document)
const json = Buffer.from(text.padEnd(text.length+(4-text.length%4)%4))
const binary = Buffer.concat(chunks), header = Buffer.alloc(20), second = Buffer.alloc(8)
header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(28+json.length+binary.length,8)
header.writeUInt32LE(json.length,12); header.write('JSON',16)
second.writeUInt32LE(binary.length); second.write('BIN\0',4)
writeFileSync(join(root,'assets/cap.glb'),Buffer.concat([header,json,second,binary]))

// Pictures. The desk uses the small ones, the close look the largest.
const folder = join(root,'assets/caps')
mkdirSync(folder,{recursive:true})
const designs = gltf.extensions.KHR_materials_variants.variants.map(v=>Number(v.name))
const jobs = designs.flatMap(id=>['front','back'].flatMap(side=>faceWidths.map(width=>({id,side,width}))))
let total = 0
async function work() {
  for (let job;(job = jobs.shift());) await convert(job)
}
async function convert({id,side,width}) {
  const output = join(folder,`${id}-${side}-${width}.webp`)
  await promisify(execFile)(cwebp,['-quiet','-m','6','-q',width===faceWidths.at(-1) ? '84' : '80','-sharp_yuv',
    '-resize',String(width),String(width),join(source,'faces',`${id}-${side}.webp`),'-o',output])
  total += readFileSync(output).length
}
await Promise.all([1,2,3,4].map(work))

// Piles in millimetres: centre of the underside, then its slopes along x and y.
const next = random(23), piles = []
for (const count of [4,5,6]) for (let n=0;n<4;) {
  const discs = scatter(count,next,{spread:17,tappable:4.8,steepest:.2})
  // Some should lean, or the pile looks like a neat stack.
  if (discs.filter(d=>Math.hypot(d.a,d.b)>.035).length<count-2) continue
  const [x,y] = ['x','y'].map(k=>(Math.min(...discs.map(d=>d[k]))+Math.max(...discs.map(d=>d[k])))/2)
  const centred = discs.map(d=>[d.x-x,d.y-y,d.z,d.a,d.b].map((v,i)=>+v.toFixed(i<3 ? 2 : 4)))
  if (centred.some(d=>Math.hypot(d[0],d[1])+radius>36)) continue
  piles.push(centred)
  n++
}
writeFileSync(join(root,'src/piles.js'),`// Generated by tools/bake-caps.js. Every pile lists its caps from the bottom up in
// millimetres: x, y and height of the underside, then its slopes along x and y.
export const designs = ${JSON.stringify(designs).replaceAll(',',', ')}
export const piles = [
${piles.map(p=>'  [\n'+p.map(d=>'    ['+d.join(', ')+']').join(',\n')+'\n  ]').join(',\n')}
]
`)
console.log(piles.length+' piles, pictures '+total+' bytes, shapes '+(28+json.length+binary.length)+' bytes')
