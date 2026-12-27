import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { arrange, capacity, gum, hidden, insertWidths, inserts, outline, pickGums, placeGums, wrapperWidths, wrappers } from '../src/gum-pile.js'
import { piles } from '../src/gum-piles.js'
import { project, toConsole } from '../src/pile.js'

const asset = name => new URL('../assets/'+name,import.meta.url)
const read = async name => {
  const bytes = await readFile(asset(name))
  return {bytes,gltf:JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))}
}
const half = [gum.length,gum.width,gum.height].map(v=>v*500)
// Columns are the directions of length, width and height on the desk.
const axes = ([x,y,z,w]) => [
  [1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)], [2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)], [2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]
]
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const solid = ([x,y,z,...q]) => ({middle:[x,y,z],axes:axes(q)})
const reach = ({axes},n) => axes.reduce((sum,axis,i)=>sum+half[i]*Math.abs(dot(axis,n)),0)
// Largest gap along any separating direction. Below zero the gums overlap.
function gap(a,b) {
  const between = b.middle.map((v,i)=>v-a.middle[i])
  const directions = [...a.axes,...b.axes,...a.axes.flatMap(p=>b.axes.map(q=>cross(p,q)))]
  let best = -Infinity
  for (const d of directions) {
    const length = Math.hypot(...d)
    if (length<1e-3) continue
    const n = d.map(v=>v/length)
    best = Math.max(best,Math.abs(dot(between,n))-reach(a,n)-reach(b,n))
  }
  return best
}

test('Every wrapper and car has its pictures and stays light', async () => {
  const limits = {256:25_000,512:80_000,768:125_000,1280:151_000,640:49_000,896:49_000}
  const names = [
    ...wrappers.flatMap(id=>wrapperWidths.map(width=>`${id}-${width}.webp`)),
    ...inserts.flatMap(id=>insertWidths.map(width=>`insert-${id}-${width}.webp`)), 'creases.webp'
  ]
  assert.deepEqual((await readdir(asset('gums/'))).sort(),[...names].sort())
  const sizes = {}
  for (const name of names) {
    const bytes = await readFile(asset('gums/'+name))
    sizes[name] = bytes.length
    assert.equal(bytes.toString('latin1',8,16),'WEBPVP8 ',name+' is missing. Run git lfs pull and retry.')
    const width = Number(name.match(/-(\d+)\.webp$/)?.[1])
    if (!width) continue
    assert.equal(bytes.readUInt16LE(26) & 0x3fff,width,name)
    assert.ok(bytes.length<limits[width],name+' file size')
  }
  // The heaviest pile and the heaviest close look.
  const heaviest = (ids,width,count) => ids.map(id=>sizes[`${id}-${width}.webp`]).sort((a,b)=>b-a).slice(0,count).reduce((a,b)=>a+b)
  const shape = (await read('gum.glb')).bytes.length, opening = (await read('gum-open.glb')).bytes.length
  assert.ok(shape+heaviest(wrappers,512,capacity)<250_000,'Pile on desktop')
  assert.ok(shape+heaviest(wrappers,256,capacity)<110_000,'Pile on phones')
  const cars = inserts.map(id=>'insert-'+id)
  assert.ok(opening+sizes['creases.webp']+heaviest(wrappers,1280,1)+heaviest(cars,896,1)<280_000,'Close look')
})

test('A gum on the desk is one draw call with few triangles and the measured size', async () => {
  const {gltf} = await read('gum.glb')
  assert.equal(gltf.meshes.length,1)
  const [primitive,...others] = gltf.meshes[0].primitives
  assert.equal(others.length,0)
  assert.ok(gltf.accessors[primitive.indices].count/3<=400)
  const {min,max} = gltf.accessors[primitive.attributes.POSITION]
  for (const i of [0,1,2]) assert.ok(Math.abs(max[i]-min[i]-2*half[i])<.02)
})

test('The complete gum has one clip and the parts that the page fills in', async () => {
  const {gltf} = await read('gum-open.glb')
  assert.deepEqual(gltf.materials.map(m=>m.name).sort(),['gum','insert','wrapper'])
  assert.equal(gltf.images,undefined)
  assert.equal(gltf.animations.length,1)
  const moving = new Set(gltf.animations[0].channels.map(c=>gltf.nodes[c.target.node].name))
  for (const name of ['side+4','back-4','end1front','end-1side+','insert','insertR','insertSL1','insertER-1','gum']) assert.ok(moving.has(name),name)
  assert.ok(gltf.meshes.flatMap(m=>m.primitives).reduce((sum,p)=>sum+gltf.accessors[p.indices].count/3,0)<4000)
})

test('Gums in every pile rest on something without passing through each other', () => {
  assert.deepEqual([3,4].map(n=>piles.filter(p=>p.length===n).length),[5,12])
  for (const [n,pile] of piles.entries()) {
    const list = pile.map(solid)
    for (const [i,one] of list.entries()) {
      const floor = one.middle[2]-reach(one,[0,0,1])
      const gaps = list.filter(other=>other!==one).map(other=>gap(one,other))
      assert.ok(Math.min(floor,...gaps)>-.05,`pile ${n} gum ${i} overlaps by ${-Math.min(floor,...gaps)} mm`)
      assert.ok(Math.min(floor,...gaps)<.1,`pile ${n} gum ${i} floats`)
    }
    // They are heavy, so all but one lie flat on the desk and none makes a third layer.
    const raised = list.filter(one=>Math.abs(one.middle[2]-half[2])>.1 || Math.abs(one.axes[2][2])<.999)
    assert.ok(raised.length<=1,`pile ${n} is a tower`)
    assert.ok(Math.max(...list.map(one=>one.middle[2]+reach(one,[0,0,1])))<25,`pile ${n} is too high`)
  }
})

// Radius in millimetres of the largest circle of each gum that is open to the sky.
function open(pile) {
  const list = pile.map(solid), step = .5, cells = new Map()
  for (let x=-50;x<=50;x+=step) for (let y=-50;y<=50;y+=step) {
    let top = 0, owner = -1
    for (const [i,{middle,axes}] of list.entries()) {
      let near = -Infinity, far = Infinity
      for (const k of [0,1,2]) {
        const at = (x-middle[0])*axes[k][0]+(y-middle[1])*axes[k][1]-middle[2]*axes[k][2], slope = axes[k][2] || 1e-9
        const ends = [(-half[k]-at)/slope,(half[k]-at)/slope]
        near = Math.max(near,Math.min(...ends))
        far = Math.min(far,Math.max(...ends))
      }
      if (far>near && far>top) { top = far; owner = i }
    }
    cells.set(x+','+y,{x,y,owner})
  }
  const all = [...cells.values()]
  return list.map((_,i)=>{
    const rim = all.filter(c=>c.owner!==i && [[step,0],[-step,0],[0,step],[0,-step]].some(([a,b])=>cells.get((c.x+a)+','+(c.y+b))?.owner===i))
    return Math.max(...all.filter(c=>c.owner===i).map(c=>rim.reduce((r,o)=>Math.min(r,Math.hypot(c.x-o.x,c.y-o.y)),99)))
  })
}
test('Every gum can be tapped', () => {
  // At least 20 CSS pixels across on the narrowest common phone, at 2.39 per millimetre.
  for (const [n,pile] of piles.entries()) for (const [i,r] of open(pile).entries()) {
    assert.ok(2*r*2.39>=20,`pile ${n} gum ${i} shows a circle of ${2*r} mm`)
  }
})

test('A visit gets three or four gums with different wrappers and cars', () => {
  assert.equal(inserts.length,wrappers.length)
  const counts = new Set(), sides = new Set(), dealt = new Set()
  for (let i=0;i<300;i++) {
    const {items:pile,turn,cars} = pickGums(...[[1440,900],[1024,768],[390,844]][i%3])
    assert.deepEqual(Object.keys(cars).sort(),[...wrappers].sort())
    assert.deepEqual(Object.values(cars).sort(),[...inserts].sort())
    assert.equal(cars['kent-1986-red'],'zaz')
    for (const [id,car] of Object.entries(cars)) dealt.add(id+car)
    assert.ok(turn>=0 && turn<2*Math.PI)
    counts.add(pile.length)
    assert.equal(new Set(pile.map(item=>item.id)).size,pile.length)
    assert.equal(new Set(pile.map(item=>item.car)).size,pile.length)
    for (const {id,car,side,rotation} of pile) {
      assert.ok(wrappers.includes(id))
      sides.add(side)
      assert.equal(car,cars[id])
      assert.equal(axes(rotation)[2][2]>0 ? 'front' : 'back',side)
    }
  }
  assert.deepEqual([...counts].sort(),[3,4])
  assert.deepEqual([...sides].sort(),['back','front'])
  assert.equal(dealt.size,26,'Any other car can be in any other wrapper')
})

test('Every pile fits at the upper right in every window', () => {
  for (const [w,h] of [[1440,900],[1920,1080],[1024,768],[844,390],[768,1024],[390,844],[360,640],[640,400],[2560,1080]]) {
    for (const [n,layout] of piles.entries()) for (const turn of [0,2,4]) {
      const items = layout.map(([x,y,z,...rotation])=>({x:x/1000,y:y/1000,z:z/1000,rotation}))
      const pile = {turn,items}, place = placeGums(w,h,pile), size = `pile ${n} in ${w}×${h}`
      const [u,v] = project(place.x,place.y,0,w/h)
      assert.ok(u>.1 && v>.1,`${size} is not at the upper right`)
      assert.deepEqual(placeGums(w,h,pile),place)
      for (const one of arrange(pile,place)) {
        // Along the whole outline, also between the points that the search looks at.
        const points = outline(one)
        for (const a of points) for (const b of points) for (const t of [0,.25,.5,.75]) {
          assert.ok(toConsole(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]))>=.0159,size+' is too close to the console')
        }
        // The middle of every gum stays in the picture, also after the window changed.
        const [x,y] = project(one.position[0],one.position[1],one.position[2]-.005,w/h)
        assert.ok(x<.985 && y<.985,`${size} hides a gum at ${x}, ${y}`)
      }
    }
  }
})

test('A visit gets a pile that the window shows, three and four gums equally often', () => {
  for (const [w,h] of [[1440,900],[1920,1080],[1280,720],[1024,768],[844,390],[768,1024],[390,844],[320,568],[640,400]]) {
    const looks = new Set()
    let fours = 0
    for (let i=0;i<120;i++) {
      const pile = pickGums(w,h), {cut,covered} = placeGums(w,h,pile)
      assert.ok(cut<=hidden.cut && covered<=hidden.covered,`${pile.items.length} gums in ${w}×${h}: ${cut} past the edge, ${covered} under the buttons`)
      if (pile.items.length===4) fours++
      looks.add(pile.items.map(item=>item.z+Math.hypot(item.x,item.y)).join())
    }
    assert.ok(fours>30 && fours<90,`${fours} of 120 with four gums in ${w}×${h}`)
    assert.ok(looks.size>=9,`only ${looks.size} layouts in ${w}×${h}`)
  }
})
