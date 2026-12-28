import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { modelKeys } from './model-keys.js'

const root = new URL('../', import.meta.url)

test('Static resources contain actual files after Git LFS checkout', async () => {
  const files = [
    ['assets/avtoslalom.glb', 0, 'glTF'],
    ['assets/box-elektroniks-new.glb', 0, 'glTF'],
    ['assets/box-elektroniks-used.glb', 0, 'glTF'],
    ['assets/box-new.glb', 0, 'glTF'],
    ['assets/box-used.glb', 0, 'glTF'],
    ['assets/box-variations.webp', 8, 'WEBP'],
    ['assets/carton-new.glb', 0, 'glTF'],
    ['assets/carton-used.glb', 0, 'glTF'],
    ['assets/piezo.wav', 8, 'WAVE'],
    ['assets/variations.webp', 8, 'WEBP'],
    ['assets/walnut.webp', 8, 'WEBP'],
    ['previews/desk.jpg', 0, '\xff\xd8\xff'],
    ['previews/gum.jpg', 0, '\xff\xd8\xff'],
    ['previews/play.jpg', 0, '\xff\xd8\xff'],
    ['favicon.svg', 0, '<svg'],
    ['favicon.png', 0, '\x89PNG'],
    ['favicon.ico', 0, '\0\0\x01\0'],
    ['apple-touch-icon.png', 0, '\x89PNG'],
    ['assets/share.jpg', 0, '\xff\xd8\xff'],
    ['vendor/three.min.js', 0, '/*!'],
    ['assets/gum.glb', 0, 'glTF'],
    ['assets/gum-open.glb', 0, 'glTF']
  ]
  for (const [name, offset, magic] of files) {
    const bytes = await readFile(new URL(name, root))
    assert.equal(bytes.toString('latin1',offset,offset+magic.length), magic,
      name + ' is missing or invalid. Run git lfs pull and retry.')
  }
})

test('The walnut WebP includes the scratch depth in its alpha channel', async () => {
  const wood = await readFile(new URL('assets/walnut.webp',root))
  assert.equal(wood.toString('ascii',12,16),'VP8X')
  assert.ok(wood[20] & 0x10, 'WebP alpha flag is missing')
  let alpha
  for (let pos=12;pos+8<=wood.length;) {
    const length = wood.readUInt32LE(pos+4)
    if (wood.toString('ascii',pos,pos+4)==='ALPH') alpha = wood.subarray(pos+8,pos+8+length)
    pos += 8 + length + length%2
  }
  assert.ok(alpha, 'WebP alpha chunk is missing')
  // A flat mask compresses to about 100 bytes, the baked scratches to about 28 kB.
  assert.equal(alpha[0] & 3, 1, 'WebP alpha is not compressed')
  assert.ok(alpha.length>10000, 'WebP alpha holds no scratch map')
})

test('The page can load its local ES modules without npm dependencies', async () => {
  const { createScene } = await import('../src/scene.js')
  const { connectDevice } = await import('../src/device.js')
  assert.equal(typeof createScene, 'function')
  assert.equal(typeof connectDevice, 'function')
})

test('Every module has one version, so that no file loads twice', async () => {
  const names = (await readdir(new URL('src/',root))).filter(name=>name.endsWith('.js')).map(name=>'src/'+name)
  const versions = {}
  for (const name of ['index.html',...names]) {
    const text = await readFile(new URL(name,root),'utf8')
    for (const [,path,version=''] of text.matchAll(/["']([\w./-]+\.js)(\?v=\d+)?["']/g)) {
      const file = new URL(path,new URL(name,root)).pathname
      versions[file] ??= version
      assert.equal(version,versions[file],`${path} in ${name}`)
    }
  }
})

test('Every file with browser tests has its own job', async () => {
  const workflow = await readFile(new URL('.github/workflows/validate.yml',root),'utf8')
  const jobs = workflow.match(/^ +file: \[(.+)\]$/m)[1].split(', ')
  const files = (await readdir(new URL('e2e/',root))).filter(name=>name.endsWith('.spec.js'))
  assert.deepEqual(jobs.sort(),files.map(name=>name.replace('.spec.js','')).sort())
})

test('Every physical key has a labelled HTML button in the close view', async () => {
  const controls = modelKeys.map(key=>key.id)
  const html = await readFile(new URL('index.html',root),'utf8')
  const keypad = html.split('id="keypad"')[1].split('id="guide"')[0]
  const buttons = [...keypad.matchAll(/<button\b[^>]*data-key="([^"]+)"[^>]*>/g)]
  assert.deepEqual(buttons.map(match=>match[1]).sort(),controls.sort())
  for (const [tag] of buttons) {
    assert.match(tag,/aria-label="[^"]+"/)
    assert.doesNotMatch(tag,/\bdisabled\b|tabindex="-1"/)
  }
})


test('The page and the GLB expose the same LCD and eight complete finishes', async () => {
  const {segments} = await import('../src/lcd.js')
  const bytes = await readFile(new URL('assets/avtoslalom.glb',root))
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const lcd = gltf.nodes.find(n=>n.name==='LCD').extras.lcd
  assert.deepEqual(segments,lcd.segments)
  assert.ok(segments.includes('alarm'))
  assert.ok(!segments.some(s=>s.startsWith('life.')))
  const ext = 'KHR_materials_variants'
  const variants = gltf.extensions[ext].variants
  assert.deepEqual(variants.map(v=>v.name),[
    'original-light-grey','dark-grey','red','ivory','silver','gold','bronze-dark-grey','autoslalom-rally-red'
  ])
  for (const node of gltf.nodes.filter(n=>n.mesh!==undefined)) {
    const [primitive] = gltf.meshes[node.mesh].primitives
    if (['LCD','steel','alarm','clock'].includes(node.name)) {
      assert.ok(!primitive.extensions?.[ext])
      continue
    }
    const {mappings} = primitive.extensions[ext]
    assert.deepEqual(mappings.flatMap(m=>m.variants),variants.map((_,i)=>i))
    assert.equal(mappings[0].material,primitive.material)
    assert.ok(mappings.every(m=>gltf.materials[m.material]))
  }
})

test('The console stays light and stores every picture once', async () => {
  const bytes = await readFile(new URL('assets/avtoslalom.glb',root))
  assert.ok(bytes.length<1e6,bytes.length+' bytes')
  const length = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8',20,20+length))
  const pictures = gltf.images.map(({mimeType,bufferView})=>{
    assert.notEqual(mimeType,'image/png')
    const {byteOffset,byteLength} = gltf.bufferViews[bufferView]
    return bytes.toString('base64',28+length+byteOffset,28+length+byteOffset+byteLength)
  })
  assert.equal(new Set(pictures).size,pictures.length)
})

test('All boxes stay light enough for phones', async () => {
  const { boxes } = await import('../src/box.js')
  for (const kind of boxes.filter(name=>name!=='none')) {
    const bytes = await readFile(new URL(`assets/box-${kind}.glb`,root))
    assert.ok(bytes.length<350_000,kind+' file size')
    const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    const primitives = gltf.meshes.flatMap(mesh=>mesh.primitives)
    assert.ok(primitives.length<=2,kind+' draw calls')
    const indices = primitives.reduce((sum,p)=>sum+gltf.accessors[p.indices].count,0)
    assert.ok(indices/3<10_000,kind+' triangles')
    const [{bufferView}] = gltf.images
    const start = 28+bytes.readUInt32LE(12)+(gltf.bufferViews[bufferView].byteOffset ?? 0)
    // Lossy WebP without alpha starts with a VP8 frame header.
    assert.equal(bytes.toString('latin1',start+8,start+16),'WEBPVP8 ')
    const width = bytes.readUInt16LE(start+26) & 0x3fff, height = bytes.readUInt16LE(start+28) & 0x3fff
    // Four bytes per pixel and a third more for the mipmaps.
    assert.ok(width*height*4*4/3<20e6,kind+' GPU memory')
  }
})

test('The complete boxes load quickly and open at the right end', async () => {
  const { boxes } = await import('../src/box.js')
  const { artworkWidths, shape } = await import('../src/carton.js')
  for (const kind of boxes.filter(name=>name!=='none')) {
    const bytes = await readFile(new URL(`assets/carton-${shape(kind)}.glb`,root))
    const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    for (const width of artworkWidths) {
      const picture = await readFile(new URL(`assets/carton-${kind}-${width}.webp`,root))
      assert.equal(picture.toString('latin1',8,16),'WEBPVP8 ')
      assert.equal(picture.readUInt16LE(26) & 0x3fff,width)
      assert.ok(bytes.length+picture.length<1_200_000,`${kind} download with ${width} px artwork`)
    }
    // The page attaches the artwork by this name.
    assert.deepEqual(gltf.materials.map(m=>m.name).sort(),['board','print'])
    assert.equal(gltf.images,undefined)
    const [clip,...others] = gltf.animations
    assert.equal(others.length,0)
    const times = clip.samplers.map(s=>gltf.accessors[s.input])
    assert.ok(times.every(t=>t.min[0]===0 && t.max[0]===1),'The clip lasts one second')
    const moving = new Set(clip.channels.map(c=>gltf.nodes[c.target.node].name))
    for (const name of ['lid_back_4','lid_front_4','lid_flap_7','dust_right_top','dust_right_bottom']) {
      assert.ok(moving.has(name),`${kind}: ${name} does not move`)
    }
    assert.ok(![...moving].some(name=>name.includes('left')),'The left end stays shut')
    const lids = gltf.nodes.filter(n=>n.skin!==undefined)
    assert.deepEqual(lids.map(n=>n.name).sort(),['lid_right_board','lid_right_print'])
    for (const {joints} of gltf.skins) assert.ok(joints.length<=20,'Bones per vertex shader')
  }
})

test('Search engines and link previews get consistent page details', async () => {
  const html = await readFile(new URL('index.html',root),'utf8')
  const meta = name => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)">`))?.[1]
  const site = 'https://dmitriy.io/'
  assert.equal(meta('og:title'),html.match(/<title>(.+)<\/title>/)[1])
  assert.equal(meta('og:description'),meta('description'))
  assert.equal(html.match(/<link rel="canonical" href="([^"]+)">/)[1],site)
  assert.equal(meta('og:url'),site)
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([^]+?)<\/script>/)[1])
  assert.equal(data['@type'],'WebSite')
  assert.equal(data.url,site)
  assert.equal(data.name,meta('og:site_name'))
  const image = new URL(meta('og:image'))
  assert.equal(image.origin+'/',site)
  await readFile(new URL('.'+image.pathname,root))
})

test('Both pages offer the same icons in their declared sizes', async () => {
  const icons = async name => [...(await readFile(new URL(name,root),'utf8'))
    .matchAll(/<link rel="(?:icon|apple-touch-icon)" href="\/?([^"]+)"/g)].map(match=>match[1])
  const listed = await icons('index.html')
  assert.deepEqual(listed.map(link=>link.split('?')[0]),
    ['favicon.ico','favicon.png','favicon.svg','apple-touch-icon.png'])
  assert.deepEqual(await icons('404.html'),listed)
  const width = png => png.readUInt32BE(16)
  assert.equal(width(await readFile(new URL('favicon.png',root))),96)
  assert.equal(width(await readFile(new URL('apple-touch-icon.png',root))),180)
  const ico = await readFile(new URL('favicon.ico',root))
  assert.equal(ico.readUInt16LE(4),2)
  assert.deepEqual([0,1].map(i=>width(ico.subarray(ico.readUInt32LE(6+16*i+12)))),[16,32])
})

test('The console sits in the middle of every icon', async () => {
  const read = name => readFile(new URL(name,root))
  const ico = await read('favicon.ico')
  const images = {
    'favicon.png': await read('favicon.png'),
    'apple-touch-icon.png': await read('apple-touch-icon.png'),
    'favicon.ico 16 px': ico.subarray(ico.readUInt32LE(18)),
    'favicon.ico 32 px': ico.subarray(ico.readUInt32LE(34))
  }
  for (const [name,png] of Object.entries(images)) {
    // The bake script writes one IDAT chunk and unfiltered RGBA rows.
    const size = png.readUInt32BE(16), stride = size*4+1
    const start = png.indexOf('IDAT')+4
    const raw = inflateSync(png.subarray(start,start+png.readUInt32BE(start-8)))
    const pixel = (x,y) => raw.readUInt32BE(y*stride+1+x*4)
    const line = [...Array(size).keys()]
    const rows = line.filter(y=>line.some(x=>pixel(x,y)!==pixel(0,0)))
    const columns = line.filter(x=>line.some(y=>pixel(x,y)!==pixel(0,0)))
    assert.equal(rows[0],size-1-rows.at(-1),name+' top and bottom')
    assert.equal(columns[0],size-1-columns.at(-1),name+' left and right')
  }
  const svg = (await read('favicon.svg')).toString()
  const rows = [...svg.matchAll(/M\d+ (\d+)h/g)].map(match=>+match[1])
  assert.equal(Math.min(...rows),31-Math.max(...rows),'favicon.svg top and bottom')
})

test('The page for unknown addresses works at any depth', async () => {
  const html = await readFile(new URL('404.html',root),'utf8')
  const links = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(match=>match[1])
  assert.ok(links.includes('/'))
  for (const link of links) {
    assert.match(link,/^\//)
    if (link!=='/') await readFile(new URL('.'+link.split('?')[0],root))
  }
})

test('Cloudflare Pages gets the rule that lets it compress the models', async () => {
  const headers = await readFile(new URL('_headers',root),'utf8')
  assert.match(headers,/^\/assets\/\*\.glb\n +Content-Type: application\/wasm$/m)
  const build = await readFile(new URL('build.js',root),'utf8')
  assert.match(build,/for \(const file of \[[^\]]*'_headers'/)
})
