// Drops discs one by one and lets each come to rest. All lengths in millimetres.
// Every disc is {x,y,z,a,b}: the underside passes through (x,y,z) with the
// slopes a and b. Later discs lie on earlier ones.
export const radius = 20.7, thickness = 1.25
const samples = Array.from({length:72},(_,i)=>[radius*Math.cos(i*Math.PI/36),radius*Math.sin(i*Math.PI/36)])

// The highest points below a disc at x,y are on the rims that cross there.
function supports(x,y,below) {
  const points = samples.map(([u,v])=>[u,v,0])
  for (const disc of below) {
    const top = (u,v) => disc.z+disc.a*(u-disc.x)+disc.b*(v-disc.y)+thickness*Math.hypot(1,disc.a,disc.b)
    for (const [u,v] of samples) {
      const p = disc.x+u, q = disc.y+v
      if (Math.hypot(p-x,q-y)<=radius) points.push([p-x,q-y,top(p,q)])
      if (Math.hypot(x+u-disc.x,y+v-disc.y)<=radius) points.push([u,v,top(x+u,y+v)])
    }
  }
  return points
}

function* triples(points) {
  for (let i=0;i<points.length;i++) for (let j=i+1;j<points.length;j++) for (let k=j+1;k<points.length;k++) {
    yield [points[i],points[j],points[k]]
  }
}
function planeThrough([p,q,r]) {
  const det = (q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1])
  if (Math.abs(det)<1e-6) return null
  const a = ((q[2]-p[2])*(r[1]-p[1])-(r[2]-p[2])*(q[1]-p[1]))/det
  const b = ((r[2]-p[2])*(q[0]-p[0])-(q[2]-p[2])*(r[0]-p[0]))/det
  return {z:p[2]-a*p[0]-b*p[1],a,b}
}
// How far a point sticks out above a plane.
const excess = ({z,a,b},[u,v,height]) => height-z-a*u-b*v
function lowestPlane(points) {
  let best = null
  for (const three of triples(points)) {
    const plane = planeThrough(three)
    if (!plane || (best && plane.z>=best.z)) continue
    if (points.every(point=>excess(plane,point)<=1e-7)) best = plane
  }
  return best
}

// A disc settles with its centre as low as the points under it allow. That is
// the smallest z with z + a·u + b·v >= height at every point.
export function settle(x,y,below) {
  const points = supports(x,y,below), active = [points[0],points[24],points[48]]
  for (let round=0;round<200;round++) {
    const plane = lowestPlane(active)
    if (!plane) return null
    let worst = 1e-5, missed = null
    for (const point of points) {
      const depth = excess(plane,point)
      if (depth>worst) { worst = depth; missed = point }
    }
    if (!missed) return {x,y,...plane}
    active.push(missed)
  }
  return null
}

// The largest circle of a disc that no later disc covers, seen from above.
export function uncovered(discs,index) {
  const {x,y} = discs[index], above = discs.slice(index+1)
  let best = {r:0,x,y}
  for (let u=-radius;u<=radius;u+=.6) for (let v=-radius;v<=radius;v+=.6) {
    const r = Math.min(radius-Math.hypot(u,v),...above.map(d=>Math.hypot(x+u-d.x,y+v-d.y)-radius))
    if (r>best.r) best = {r,x:x+u,y:y+v}
  }
  return best
}

// Repeatable random numbers.
export function random(seed) {
  return () => {
    seed = (seed+0x6d2b79f5)>>>0
    let t = Math.imul(seed^(seed>>>15),1|seed)
    t = (t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/2**32
  }
}

export function scatter(count,next,{spread,tappable,steepest}) {
  for (let tries=0;tries<200000;tries++) {
    const discs = []
    while (discs.length<count) {
      const r = spread*Math.sqrt(next()), t = 2*Math.PI*next()
      const disc = settle(r*Math.cos(t),r*Math.sin(t),discs)
      if (!disc || Math.hypot(disc.a,disc.b)>steepest) break
      discs.push(disc)
      // Later discs only cover more.
      if (discs.some((_,i)=>uncovered(discs,i).r<tappable)) break
    }
    if (discs.length<count || discs.some((_,i)=>uncovered(discs,i).r<tappable)) continue
    return discs
  }
  throw new Error('No layout for '+count+' discs')
}
