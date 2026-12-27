import { inserts, piles, wrappers } from './gum-piles.js?v=1'
import { height as pictureHeight, project, toBox, toConsole } from './pile.js?v=2'

// Where the chewing gums lie and how they shade each other. Nothing here draws.
// Metres on the desk, like everywhere else in the scene.
export const gum = {length:.044,width:.022,height:.008}
export const capacity = 4
// The desk uses the first width on phones and the second on larger screens.
// The close look takes the third and the last one.
export const wrapperWidths = [256,512,768,1280]
export const insertWidths = [640,896]
export const creaseWidth = 512
// Free space between the console and the gums.
export const spacing = .016
// How much of a pile may lie past the edge of the picture and under the round buttons.
export const hidden = {cut:.006,covered:.02}
export { wrappers, inserts }
const red = 'kent-1986-red'
// Later sheets were printed with the back the other way up.
export const flippedBack = id => id.startsWith('kent-1993')

const times = ([ax,ay,az,aw],[bx,by,bz,bw]) => [
  aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz
]

// A different handful on every visit. Every wrapper has its own car inside, so
// all gums differ. The pile suits the window and would like to lie at `turn`,
// see placeGums().
export function pickGums(width,height,random=Math.random) {
  const draw = list => list.splice(Math.floor(random()*list.length),1)[0]
  const count = random()<.5 ? 3 : 4, layouts = piles.filter(pile=>pile.length===count)
  const free = [...inserts], cars = Object.fromEntries(wrappers.map(id=>[id,draw(free)]))
  // The ZAZ hides in red paper only.
  const found = wrappers.find(id=>cars[id]==='zaz')
  ;[cars[red],cars[found]] = [cars[found],cars[red]]
  const papers = [...wrappers], ids = Array.from({length:count},()=>draw(papers))
  const turn = 2*Math.PI*random()
  let best = null
  while (layouts.length) {
    const pile = {turn,cars,items:lay(draw(layouts),ids,cars,random)}
    const {cut,covered} = placeGums(width,height,pile), excess = Math.max(cut-hidden.cut,covered-hidden.covered)
    if (!best || excess<best.excess) best = {pile,excess}
    if (excess<=0) break
  }
  return best.pile
}
function lay(layout,ids,cars,random) {
  return layout.map(([x,y,z,...rotation],i)=>{
    // A gum looks the same shape upside down and the other way round.
    if (random()<.5) rotation = times(rotation,[1,0,0,0])
    if (random()<.5) rotation = times(rotation,[0,0,1,0])
    const side = 1-2*(rotation[0]**2+rotation[1]**2)>0 ? 'front' : 'back'
    return {x:x/1000, y:y/1000, z:z/1000, rotation, side, id:ids[i], car:cars[ids[i]]}
  })
}
// Position and rotation on the desk of every gum of a pile.
export function arrange({items},{x,y,turn}) {
  const c = Math.cos(turn), s = Math.sin(turn), half = [0,0,Math.sin(turn/2),Math.cos(turn/2)]
  return items.map(item=>({
    position:[x+c*item.x-s*item.y,y+s*item.x+c*item.y,item.z], rotation:times(half,item.rotation)
  }))
}
// Corners and middles of the edges around the top and the underside.
export function outline({position,rotation:[x,y,z,w]}) {
  const points = []
  for (const a of [-1,0,1]) for (const b of [-1,0,1]) for (const c of [-1,1]) {
    if (!a && !b) continue
    const [p,q,r] = [a*gum.length/2,b*gum.width/2,c*gum.height/2]
    points.push([
      position[0]+(1-2*(y*y+z*z))*p+2*(x*y-w*z)*q+2*(x*z+w*y)*r,
      position[1]+2*(x*y+w*z)*p+(1-2*(x*x+z*z))*q+2*(y*z-w*x)*r,
      position[2]+2*(x*z-w*y)*p+2*(y*z+w*x)*q+(1-2*(x*x+y*y))*r
    ])
  }
  return points
}

// Part of the picture under the round buttons, in the same units as project().
function buttons(width,height) {
  const edge = Math.min(38,Math.max(16,.03*width))
  const [w,h] = width>height && height<=650 ? [10+38,edge+5*38+4*10] : [edge+5*44+4*10,edge+44]
  return {left:1-2*w/width,bottom:1-2*h/height}
}

// The free space at the upper right depends on the window, because the buttons
// keep their size. Find the spot and the turn that show the most of this pile.
// Small windows may hide its outer edge. `cut` and `covered` tell in metres how
// far it reaches past the picture and under the buttons.
export function placeGums(width,height,pile) {
  const aspect = width/height, nav = buttons(width,height)
  let best = {cost:Infinity}
  const turns = Array.from({length:16},(_,i)=>{
    const turn = pile.turn+i*Math.PI/8, points = arrange(pile,{x:0,y:0,turn}).flatMap(outline)
    // The desk lies about 5 mm below the point the camera looks at.
    return {turn,points,seen:points.map(([x,y,z])=>project(x,y,z-.005,aspect)),wish:.25*(1-Math.cos(i*Math.PI/8))}
  })
  function attempt(x,y,{turn,points,seen,wish}) {
    const [u,v] = project(x,y,0,aspect)
    if (u<.1 || v<.1) return
    let cost = wish+1.2*(1-u)+(1-v), cut = 0, covered = 0
    if (cost>=best.cost) return
    for (const [a,b] of seen) {
      cut = Math.max(cut,(u+a-1)*aspect,v+b-1)
      covered = Math.max(covered,Math.min((u+a-nav.left)*aspect,v+b-nav.bottom))
    }
    cost += 60*cut+12*covered
    if (cost>=best.cost) return
    for (const [a,b] of points) if (toConsole(x+a,y+b)<spacing || toBox(x+a,y+b)<.006) return
    // A corner of the console could still reach between two points of an edge.
    const c = Math.cos(turn), s = Math.sin(turn)
    for (const px of [-.056,.056]) for (const py of [-.0335,.0335]) {
      const dx = px-x, dy = py-y
      if (pile.items.some(item=>touches(item,c*dx+s*dy,c*dy-s*dx))) return
    }
    best = {cost,cut,covered,x,y,turn,shape:turns.find(t=>t.turn===turn)}
  }
  for (const shape of turns) {
    for (let x=-.04;x<=.2;x+=.008) for (let y=-.03;y<=.24;y+=.008) attempt(x,y,shape)
  }
  if (!best.shape) return {x:.1,y:.09,turn:pile.turn,cut:Infinity,covered:Infinity}
  const {x,y,shape} = best
  for (let i=-3;i<=3;i++) for (let j=-3;j<=3;j++) attempt(x+i*.002,y+j*.002,shape)
  const metres = pictureHeight(aspect)/2
  return {x:best.x,y:best.y,turn:best.turn,cut:best.cut*metres,covered:best.covered*metres}
}
// Whether a point lies on a gum or too close to it, seen from above. The edge of a
// leaning one reaches a little further out.
function touches({x,y,rotation:[a,b,c,d]},px,py) {
  const ax = 1-2*(b*b+c*c), ay = 2*(a*b+d*c), size = Math.hypot(ax,ay)
  const along = ((px-x)*ax+(py-y)*ay)/size, across = ((py-y)*ax-(px-x)*ay)/size
  const reach = spacing+gum.height/2*Math.sqrt(Math.max(0,1-(1-2*(a*a+b*b))**2))
  return Math.abs(along)<gum.length/2+reach && Math.abs(across)<gum.width/2+reach
}

// Shadow of the window light and dimming where surfaces nearly touch. `gums`
// holds the middle of each gum and its opacity, `gumTurns` turns the desk into
// its axes and `gumRays` point to the window in them. Pixels away from the pile stop at the first comparison.
export const shadeGums = /* glsl */`
  uniform vec4 gums[${capacity}];
  uniform mat3 gumTurns[${capacity}];
  uniform vec3 gumRays[${capacity}];
  uniform vec2 gumPile;
  vec2 shadeGums(vec3 p, int self) {
    vec2 light = vec2(1.);
    vec2 away = p.xy-gumPile;
    if (dot(away,away)>.0039) return light;
    const vec3 size = vec3(${gum.length/2},${gum.width/2},${gum.height/2});
    for (int i=0;i<${capacity};i++) {
      if (i==self || gums[i].w==0.) continue;
      vec3 d = p-gums[i].xyz;
      // Half the way to the end of its shadow. Most pixels are out of reach of most gums.
      vec2 between = d.xy+vec2(.31,-.275)*d.z;
      float reach = .03-.42*min(d.z,0.);
      if (dot(between,between)>reach*reach) continue;
      vec3 q = gumTurns[i]*d, ray = gumRays[i];
      light.y *= 1.-gums[i].w*.55*exp(-length(max(abs(q)-size,0.))*420.);
      // Length of the ray inside the gum. Below zero it passes beside.
      vec3 a = -q/ray, b = size/abs(ray);
      vec3 enter = a-b, leave = a+b;
      float near = max(max(enter.x,enter.y),enter.z), far = min(min(leave.x,leave.y),leave.z);
      if (far<=0.) continue;
      float soft = .0006+.35*max(near,0.);
      light.x = min(light.x,1.-gums[i].w*smoothstep(-soft,soft,far-max(near,0.)));
    }
    return light;
  }`
