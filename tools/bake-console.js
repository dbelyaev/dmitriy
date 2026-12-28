// Optional offline repack of the console: lossless WebP pictures, each stored once.
// node tools/bake-console.js <avtoslalom.glb with PNG pictures> [absolute-path-to-cwebp]
// Requires cwebp. Shapes, materials, finishes and the LCD layout stay as exported.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const [source,cwebp='cwebp'] = process.argv.slice(2)
assert.ok(source,'Pass the exported avtoslalom.glb')
const root = resolve(import.meta.dirname,'..')
const bytes = readFileSync(source), length = bytes.readUInt32LE(12)
const gltf = JSON.parse(bytes.toString('utf8',20,20+length))
assert.ok(gltf.images.some(image=>image.mimeType==='image/png'),'The pictures are already packed')
const view = index => {
  const {byteOffset=0,byteLength} = gltf.bufferViews[index]
  return bytes.subarray(28+length+byteOffset,28+length+byteOffset+byteLength)
}

// Keep the first of equal items. The map leads from old to new positions.
function unique(items,key) {
  const keys = [], kept = []
  const map = items.map(item=>{
    const id = key(item)
    if (!keys.includes(id)) { keys.push(id); kept.push(item) }
    return keys.indexOf(id)
  })
  return {kept,map}
}
const images = unique(gltf.images,image=>view(image.bufferView).toString('base64'))
const samplers = unique(gltf.samplers,sampler=>JSON.stringify(sampler))
for (const texture of gltf.textures) {
  texture.source = images.map[texture.source]
  texture.sampler = samplers.map[texture.sampler]
}
const textures = unique(gltf.textures,texture=>JSON.stringify(texture))
JSON.stringify(gltf.materials,(key,value)=>{
  if (/Texture$/.test(key)) value.index = textures.map[value.index]
  return value
})
Object.assign(gltf,{images:images.kept,samplers:samplers.kept,textures:textures.kept})

const temp = mkdtempSync(join(tmpdir(),'console-'))
const pictures = new Map()
try {
  gltf.images.forEach((image,i)=>{
    let data = view(image.bufferView)
    if (image.mimeType==='image/png') {
      const input = join(temp,i+'.png'), output = join(temp,i+'.webp')
      writeFileSync(input,data)
      // Exact also keeps the colour under transparent pixels.
      execFileSync(cwebp,['-quiet','-lossless','-exact','-z','9',input,'-o',output])
      data = readFileSync(output)
      image.mimeType = 'image/webp'
    }
    pictures.set(image.bufferView,data)
  })
} finally {
  rmSync(temp,{recursive:true})
}
for (const texture of gltf.textures) {
  if (gltf.images[texture.source].mimeType!=='image/webp') continue
  texture.extensions = {...texture.extensions,EXT_texture_webp:{source:texture.source}}
  delete texture.source
}
gltf.extensionsUsed = [...gltf.extensionsUsed,'EXT_texture_webp']
gltf.extensionsRequired = [...gltf.extensionsRequired ?? [],'EXT_texture_webp']

// Copy everything but the dropped pictures. Every view starts on four bytes.
const old = new Set(JSON.parse(bytes.toString('utf8',20,20+length)).images.map(image=>image.bufferView))
const chunks = [], views = [], places = new Map()
let size = 0
gltf.bufferViews.forEach((item,i)=>{
  if (old.has(i) && !pictures.has(i)) return
  const data = pictures.get(i) ?? view(i), padding = Buffer.alloc((4-data.length%4)%4)
  places.set(i,views.push({...item,byteOffset:size,byteLength:data.length})-1)
  chunks.push(data,padding)
  size += data.length+padding.length
})
for (const item of [...gltf.accessors,...gltf.images]) {
  if (item.bufferView!==undefined) item.bufferView = places.get(item.bufferView)
}
gltf.bufferViews = views
gltf.buffers = [{byteLength:size}]

const text = Buffer.from(JSON.stringify(gltf))
const json = Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,' ')])
const header = Buffer.alloc(20), second = Buffer.alloc(8)
header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(28+json.length+size,8)
header.writeUInt32LE(json.length,12); header.write('JSON',16)
second.writeUInt32LE(size); second.write('BIN\0',4)
const output = Buffer.concat([header,json,second,...chunks])
writeFileSync(join(root,'assets/avtoslalom.glb'),output)
console.log('avtoslalom.glb',bytes.length,'→',output.length,'bytes')
