import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { cap, capacity, designs, faceWidths, pickPile, pileRadius, placePile, project } from '../src/pile.js'
import { piles } from '../src/piles.js'
import { radius, thickness, uncovered } from '../tools/settle-caps.js'

const asset = name => new URL('../assets/'+name,import.meta.url)
const discs = pile => pile.map(([x,y,z,a,b])=>({x,y,z,a,b}))

test('Every design has both faces in all sizes and stays light', async () => {
  assert.equal(designs.length,14)
  const names = designs.flatMap(id=>['front','back'].flatMap(side=>faceWidths.map(width=>`${id}-${side}-${width}.webp`)))
  assert.deepEqual((await readdir(asset('caps/'))).sort(),names.sort())
  const limits = {256:25_000,512:70_000,768:160_000}
  for (const name of names) {
    const bytes = await readFile(asset('caps/'+name))
    const width = Number(name.match(/-(\d+)\.webp$/)[1])
    // Lossy WebP without alpha starts with a VP8 frame header.
    assert.equal(bytes.toString('latin1',8,16),'WEBPVP8 ',name+' is missing. Run git lfs pull and retry.')
    assert.equal(bytes.readUInt16LE(26) & 0x3fff,width,name)
    assert.equal(bytes.readUInt16LE(28) & 0x3fff,width,name)
    assert.ok(bytes.length<limits[width],name+' file size')
  }
})

test('A cap is one draw call with few triangles and the measured size', async () => {
  const bytes = await readFile(asset('cap.glb'))
  assert.ok(bytes.length<30_000)
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.deepEqual(gltf.meshes.map(m=>m.name),['front-up','back-up','back'])
  for (const {name,primitives} of gltf.meshes) {
    assert.equal(primitives.length,1,name)
    assert.ok(gltf.accessors[primitives[0].indices].count/3<1000,name)
  }
  const {min,max} = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION]
  assert.ok(Math.abs(max[0]-min[0]-2*cap.radius)<1e-6)
  assert.ok(Math.abs(max[2]-min[2]-cap.thickness)<1e-6)
  assert.ok(Math.abs(cap.radius*1000-radius)<1e-9 && Math.abs(cap.thickness*1000-thickness)<1e-9)
})

test('Caps in every pile rest without passing through each other or the desk', () => {
  for (const [n,pile] of piles.entries()) {
    const list = discs(pile)
    assert.ok(list.length>=4 && list.length<=capacity)
    for (const [i,disc] of list.entries()) {
      const lean = Math.hypot(1,disc.a,disc.b)
      let lowest = Infinity
      // Compare the underside of this cap with the top of everything below.
      for (let r=0;r<=1;r+=.1) for (let t=0;t<2*Math.PI;t+=Math.PI/60) {
        const x = disc.x+radius*r*Math.cos(t), y = disc.y+radius*r*Math.sin(t)
        const z = disc.z+disc.a*(x-disc.x)+disc.b*(y-disc.y)
        let gap = z
        for (const below of list.slice(0,i)) {
          if (Math.hypot(x-below.x,y-below.y)>radius) continue
          const top = below.z+below.a*(x-below.x)+below.b*(y-below.y)+thickness*Math.hypot(1,below.a,below.b)
          gap = Math.min(gap,z-top)
        }
        lowest = Math.min(lowest,gap/lean)
      }
      assert.ok(lowest>-.05,`pile ${n} cap ${i} overlaps by ${-lowest} mm`)
      assert.ok(lowest<.15,`pile ${n} cap ${i} floats by ${lowest} mm`)
    }
  }
})

test('Every cap can be tapped', () => {
  // 24 CSS pixels across on the narrowest common phone, where a cap is 99 wide.
  for (const [n,pile] of piles.entries()) for (let i=0;i<pile.length;i++) {
    const {r} = uncovered(discs(pile),i)
    assert.ok(2*r*99/(2*radius)>=22,`pile ${n} cap ${i} shows a circle of ${2*r} mm`)
  }
})

test('A visit gets four to six different designs with a random side up', () => {
  const counts = new Set(), sides = new Set()
  for (let i=0;i<200;i++) {
    const pile = pickPile()
    counts.add(pile.length)
    assert.equal(new Set(pile.map(item=>item.id)).size,pile.length)
    for (const {id,side,x,y} of pile) {
      assert.ok(designs.includes(id))
      sides.add(side)
      assert.ok(Math.hypot(x,y)+cap.radius<=pileRadius+1e-4)
    }
  }
  assert.deepEqual([...counts].sort(),[4,5,6])
  assert.deepEqual([...sides].sort(),['back','front'])
})

test('The pile fits below the console in every window', () => {
  // The edge of a cap may leave the picture by 2.5 % of its height.
  for (const [w,h] of [[1440,900],[1920,1080],[1024,768],[844,390],[768,1024],[390,844],[360,640],[640,400],[2560,1080]]) {
    const {x,y} = placePile(w/h), size = w+'×'+h
    const [cx,cy] = [Math.max(0,Math.abs(x)-.056),Math.max(0,Math.abs(y)-.0335)]
    assert.ok(Math.hypot(cx,cy)>=pileRadius,size+' touches the console')
    assert.ok(y<0,size)
    for (let t=0;t<2*Math.PI;t+=.1) {
      const [u,v] = project(x+pileRadius*Math.cos(t),y+pileRadius*Math.sin(t),-.005,w/h)
      assert.ok(u>-1.05 && v>-1.05,`${size} cuts the pile at ${u}, ${v}`)
    }
  }
})
