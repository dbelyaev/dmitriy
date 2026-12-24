// Optional offline rebuild of the box on the table, the complete box for the
// close look and the thumbnails.
// node tools/bake-box.js <avtoslalom-box/revisions/r05/build-001> [absolute-path-to-cwebp]
// Requires Playwright Chromium and cwebp. The box on the table keeps only the
// surfaces that its camera can see.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { boxes, place } from '../src/box.js'
import { artworkWidths, card, shape } from '../src/carton.js'
import { repack } from './carton-glb.js'

const [source,cwebp='cwebp'] = process.argv.slice(2)
assert.ok(source,'Pass the folder with the avtoslalom-box-*.glb files')
const root = resolve(import.meta.dirname,'..')
const kinds = boxes.filter(kind=>kind!=='none')
const textureWidth = 1536
// Print atlas of the source model in millimetres, top and height of every area.
const atlas = {width:120,height:232}
const areas = [[0,74],[76,74],[152,16],[170,16],[188,16],[206,16],[224,8]]

function readGLB(path) {
  const bytes = readFileSync(path)
  assert.equal(bytes.toString('latin1',0,4),'glTF',path)
  const length = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8',20,20+length))
  const start = 28+length
  const view = index => {
    const {byteOffset=0,byteLength} = gltf.bufferViews[index]
    return bytes.subarray(start+byteOffset,start+byteOffset+byteLength)
  }
  function values(index) {
    const {bufferView,byteOffset=0,count,componentType,type} = gltf.accessors[index]
    const size = {SCALAR:1,VEC2:2,VEC3:3}[type]
    const data = view(bufferView)
    const stride = gltf.bufferViews[bufferView].byteStride
    const [width,read] = {5126:[4,'readFloatLE'],5125:[4,'readUInt32LE'],5123:[2,'readUInt16LE']}[componentType]
    return Array.from({length:count},(_,i)=>Array.from({length:size},(_,j)=>
      data[read](byteOffset+i*(stride ?? size*width)+j*width)))
  }
  const surfaces = {print:[],board:[]}
  // Animated files store plain translations. The skinned lid needs none.
  function visit(index,parent) {
    const {mesh,children=[],matrix,translation=[0,0,0],rotation,scale} = gltf.nodes[index]
    assert.ok(!matrix && !rotation && !scale,'Expected translations only')
    const origin = parent.map((x,i)=>x+translation[i])
    if (mesh!==undefined) for (const {attributes,indices,material} of gltf.meshes[mesh].primitives) {
      const position = values(attributes.POSITION).map(p=>p.map((x,i)=>x+origin[i]))
      const normal = values(attributes.NORMAL)
      const uv = attributes.TEXCOORD_0===undefined ? null : values(attributes.TEXCOORD_0)
      const order = values(indices).flat()
      const {name} = gltf.materials[material]
      for (let i=0;i<order.length;i+=3) {
        surfaces[name].push(order.slice(i,i+3).map(j=>({position:position[j],normal:normal[j],uv:uv?.[j] ?? [0,0]})))
      }
    }
    for (const child of children) visit(child,origin)
  }
  for (const node of gltf.scenes[gltf.scene ?? 0].nodes) visit(node,[0,0,0])
  return {gltf,surfaces,view,image:view(gltf.images[0].bufferView)}
}

// Rasterize triangle numbers from every camera direction the table allows.
function visible(triangles) {
  const seen = new Set(), facing = new Set(), step = .0001, W = 1500, H = 1500
  const depth = new Float32Array(W*H), owner = new Int32Array(W*H)
  // Resting yaw .403 ± 45° and tilt .696 ± 11° with a margin for the sway.
  for (const tilt of [0,.25,.5,.7,.9]) for (const yaw of [-.4,-.1,.2,.5,.8,1.2]) {
    const a = yaw-place.angle, s = Math.sin(a), c = Math.cos(a), st = Math.sin(tilt), ct = Math.cos(tilt)
    const axes = [[c,s,0],[-s*ct,c*ct,st],[s*st,-c*st,ct]]
    depth.fill(-Infinity); owner.fill(-1)
    triangles.forEach((triangle,index)=>{
      const [p,q,r] = triangle.map(({position:v})=>axes.map((axis,k)=>
        (axis[0]*v[0]+axis[1]*v[1]+axis[2]*v[2])/(k<2 ? step : 1)+(k<2 ? 750 : 0)))
      const area = (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
      if (area<=0) return
      facing.add(index)
      const range = k => [Math.ceil(Math.min(p[k],q[k],r[k])),Math.floor(Math.max(p[k],q[k],r[k]))]
      const [x0,x1] = range(0), [y0,y1] = range(1)
      for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
        const u = ((q[0]-x)*(r[1]-y)-(q[1]-y)*(r[0]-x))/area
        const v = ((r[0]-x)*(p[1]-y)-(r[1]-y)*(p[0]-x))/area
        if (u<0 || v<0 || u+v>1) continue
        const z = u*p[2]+v*q[2]+(1-u-v)*r[2], i = y*W+x
        if (z>depth[i]) { depth[i] = z; owner[i] = index }
      }
    })
    for (const index of owner) if (index>=0) seen.add(index)
  }
  // Thin triangles can fall between samples, so keep facing neighbours too.
  const key = v => v.position.map(x=>Math.round(x*1e6)).join()
  const points = new Set([...seen].flatMap(i=>triangles[i].map(key)))
  return triangles.map((t,i)=>seen.has(i) || facing.has(i) && t.filter(v=>points.has(key(v))).length>1)
}

// Keep the used part of every printed area and stack the parts with a margin.
function layout(triangles) {
  const pad = 1, parts = []
  let top = 0
  for (const [start,height] of areas) {
    const rows = triangles.flat().map(v=>v.uv[1]*atlas.height).filter(y=>y>start-.5 && y<start+height+.5)
    if (!rows.length) continue
    const from = Math.min(...rows)-pad, to = Math.max(...rows)+pad
    parts.push({start,end:start+height,from,to,top})
    top += to-from
  }
  const pixels = Math.ceil(top*textureWidth/atlas.width/4)*4
  const height = pixels*atlas.width/textureWidth
  for (const vertex of triangles.flat()) {
    const y = vertex.uv[1]*atlas.height
    const part = parts.find(p=>y>p.start-.5 && y<p.end+.5)
    assert.ok(part,'Artwork outside the known areas')
    vertex.uv = [vertex.uv[0],(y-part.from+part.top)/height]
  }
  return {parts,pixels}
}

function pack(gltf,binary) {
  const json = Buffer.from(JSON.stringify(gltf))
  const text = Buffer.alloc(Math.ceil(json.length/4)*4,' ')
  json.copy(text)
  const chunk = (type,data) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(data.length,0); head.write(type,4,'latin1')
    return Buffer.concat([head,data])
  }
  const body = Buffer.concat([chunk('JSON',text),chunk('BIN\0',binary)])
  const head = Buffer.alloc(12)
  head.write('glTF',0,'latin1'); head.writeUInt32LE(2,4); head.writeUInt32LE(12+body.length,8)
  return Buffer.concat([head,body])
}

function writeGLB(surfaces,image,materials) {
  const all = Object.values(surfaces).flat(2)
  const extent = Math.max(...all.flatMap(v=>v.position.map(Math.abs)))
  const chunks = [], views = [], accessors = []
  let offset = 0
  function append(buffer,extra={}) {
    const padded = Buffer.alloc(Math.ceil(buffer.length/4)*4)
    buffer.copy(padded)
    views.push({buffer:0,byteOffset:offset,byteLength:buffer.length,...extra})
    chunks.push(padded)
    offset += padded.length
    return views.length-1
  }
  const primitives = Object.entries(surfaces).map(([name,triangles],material)=>{
    const lookup = new Map(), rows = [], order = []
    for (const {position,normal,uv} of triangles.flat()) {
      const length = Math.hypot(...normal)
      const row = [...position.map(x=>Math.round(x/extent*32767)),
        ...normal.map(x=>Math.round(x/length*127)),...uv.map(x=>Math.round(Math.min(1,Math.max(0,x))*65535))]
      const key = row.join()
      if (!lookup.has(key)) { lookup.set(key,rows.length); rows.push(row) }
      order.push(lookup.get(key))
    }
    assert.ok(rows.length<65536)
    // Position, normal and artwork interleaved in 16 bytes.
    const data = Buffer.alloc(rows.length*16)
    rows.forEach((row,i)=>{
      for (let j=0;j<3;j++) { data.writeInt16LE(row[j],i*16+j*2); data.writeInt8(row[3+j],i*16+8+j) }
      for (let j=0;j<2;j++) data.writeUInt16LE(row[6+j],i*16+12+j*2)
    })
    const view = append(data,{byteStride:16,target:34962})
    const base = accessors.length
    const limits = f => [0,1,2].map(j=>f(...rows.map(row=>row[j])))
    accessors.push(
      {bufferView:view,componentType:5122,normalized:true,count:rows.length,type:'VEC3',min:limits(Math.min),max:limits(Math.max)},
      {bufferView:view,byteOffset:8,componentType:5120,normalized:true,count:rows.length,type:'VEC3'},
      {bufferView:view,byteOffset:12,componentType:5123,normalized:true,count:rows.length,type:'VEC2'},
      {bufferView:append(Buffer.from(Uint16Array.from(order).buffer),{target:34963}),componentType:5123,count:order.length,type:'SCALAR'})
    const attributes = {POSITION:base,NORMAL:base+1}
    if (name==='print') attributes.TEXCOORD_0 = base+2
    else accessors.splice(base+2,1)
    return {attributes,indices:accessors.length-1,material}
  })
  const gltf = {
    asset:{version:'2.0',generator:'tools/bake-box.js'},
    extensionsUsed:['EXT_texture_webp','KHR_mesh_quantization'],
    extensionsRequired:['EXT_texture_webp','KHR_mesh_quantization'],
    scene:0, scenes:[{nodes:[0]}],
    nodes:[{name:'box',mesh:0,scale:[extent,extent,extent]}],
    meshes:[{primitives}],
    materials:Object.keys(surfaces).map(name=>materials.find(m=>m.name===name)),
    textures:[{sampler:0,extensions:{EXT_texture_webp:{source:0}}}],
    samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],
    images:[{mimeType:'image/webp',bufferView:append(image)}],
    bufferViews:views, accessors, buffers:[{byteLength:offset}]
  }
  return pack(gltf,Buffer.concat(chunks))
}

async function crop([src,parts,width,pixels,atlas]) {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = pixels
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  // Extend the first and last rows past the edges of the source sheet.
  ctx.drawImage(image,0,0,image.width,1,0,0,width,pixels)
  const scale = image.height/atlas.height, target = width/atlas.width
  for (const {from,to,top} of parts) {
    const a = Math.max(0,from), b = Math.min(atlas.height,to)
    ctx.drawImage(image,0,a*scale,image.width,(b-a)*scale,0,(top+a-from)*target,width,(b-a)*target)
  }
  return canvas.toDataURL('image/png').split(',')[1]
}

// Same view, 5:3 frame and vertical stack as assets/variations.webp.
async function thumbnails([urls,width,height]) {
  const THREE = await import('./vendor/three.min.js')
  const sheet = document.createElement('canvas')
  sheet.width = width; sheet.height = height*urls.length
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(width*2,height*2,false)
  renderer.toneMapping = THREE.NeutralToneMapping
  for (const [i,url] of urls.entries()) {
    const scene = new THREE.Scene()
    scene.add((await new THREE.GLTFLoader().loadAsync(url)).scene)
    for (const [x,y,z,power] of [[-.3,.5,1,2.2],[.5,-.6,.6,1.3],[1,.2,.2,1]]) {
      const light = new THREE.DirectionalLight(0xffffff,power)
      light.position.set(x,y,z)
      scene.add(light)
    }
    const camera = new THREE.OrthographicCamera(-.064,.064,.0384,-.0384,.01,2)
    camera.position.z = .5
    renderer.render(scene,camera)
    const ctx = sheet.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(canvas,0,i*height,width,height)
  }
  return sheet.toDataURL('image/png').split(',')[1]
}

const temp = mkdtempSync(join(tmpdir(),'bake-box-'))
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage()
  await page.route('https://bake.local/**',route=>{
    const {pathname} = new URL(route.request().url())
    if (pathname==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html>'})
    return route.fulfill({path:pathname.startsWith('/source/') ? join(source,pathname.slice(8)) : join(root,pathname)})
  })
  await page.goto('https://bake.local/')
  const webp = (png,output,quality) => {
    const input = join(temp,'input.png')
    writeFileSync(input,Buffer.from(png,'base64'))
    execFileSync(cwebp,['-quiet','-m','6','-q',String(quality),'-sharp_yuv',input,'-o',output])
  }
  const shapes = new Map()
  for (const kind of kinds) {
    const {gltf,surfaces,view,image} = readGLB(join(source,`avtoslalom-box-${kind}.glb`))
    const triangles = [...surfaces.print,...surfaces.board]
    const keep = visible(triangles)
    const print = surfaces.print.filter((_,i)=>keep[i])
    const board = surfaces.board.filter((_,i)=>keep[i+surfaces.print.length])
    const {parts,pixels} = layout(print)
    const png = await page.evaluate(crop,['data:image/jpeg;base64,'+image.toString('base64'),parts,textureWidth,pixels,atlas])
    const texture = join(temp,kind+'.webp')
    webp(png,texture,80)
    const picture = readFileSync(texture)
    const glb = writeGLB({print,board},picture,gltf.materials)
    writeFileSync(join(root,'assets',`box-${kind}.glb`),glb)
    console.log(`${kind}: ${print.length+board.length} of ${triangles.length} triangles, ${textureWidth} × ${pixels} texture (${picture.length} bytes), ${glb.length} bytes`)
    const full = repack(gltf,view)
    const name = `carton-${shape(kind)}.glb`
    const paper = full.gltf.materials.find(m=>m.name==='board').pbrMetallicRoughness
    if (card[kind]) {
      // The page colours the card itself, so that both prints can share a model.
      const linear = [1,3,5].map(i=>Number.parseInt(card[kind].slice(i,i+2),16)/255).map(x=>x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4)
      assert.ok(linear.every((x,i)=>Math.abs(x-paper.baseColorFactor[i])<1e-4),kind+' card differs from src/carton.js')
      delete paper.baseColorFactor
      shapes.set(name,pack(full.gltf,full.binary))
    } else {
      const carton = pack(full.gltf,full.binary)
      delete paper.baseColorFactor
      assert.ok(shapes.get(name)?.equals(pack(full.gltf,full.binary)),name+' differs between the prints')
      writeFileSync(join(root,'assets',name),carton)
    }
    const artwork = join(temp,kind+'.jpg')
    writeFileSync(artwork,image)
    for (const width of artworkWidths) {
      execFileSync(cwebp,['-quiet','-m','6','-q','80','-sharp_yuv','-resize',String(width),'0',artwork,
        '-o',join(root,'assets',`carton-${kind}-${width}.webp`)])
    }
  }
  const urls = kinds.map(kind=>`/source/avtoslalom-box-${kind}.glb`)
  webp(await page.evaluate(thumbnails,[urls,240,144]),join(root,'assets/box-variations.webp'),84)
} finally {
  await browser.close()
  rmSync(temp,{recursive:true,force:true})
}
