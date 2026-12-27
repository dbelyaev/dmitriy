import { designs, piles } from './piles.js?v=1'

// Where the caps lie and how they shade each other. Nothing here draws.
// Metres on the desk, like everywhere else in the scene.
export const cap = {radius:.0207,thickness:.00125}
export const capacity = 6
// Phones show 256 px on the desk, larger screens 512 px. The close look takes 768 px.
export const faceWidths = [256,512,768]
export const pileRadius = .036
export { designs }

// A different handful on every visit.
export function pickPile(random=Math.random) {
  const pile = piles[Math.floor(random()*piles.length)]
  const turn = 2*Math.PI*random(), c = Math.cos(turn), s = Math.sin(turn)
  const left = [...designs]
  return pile.map(([x,y,z,a,b])=>({
    // Position of the middle of the cap relative to the middle of the pile.
    x:(c*x-s*y)/1000, y:(s*x+c*y)/1000, z:z/1000+cap.thickness/2,
    slope:[c*a-s*b,s*a+c*b],
    turn:2*Math.PI*random(),
    id:left.splice(Math.floor(random()*left.length),1)[0],
    side:random()<.5 ? 'front' : 'back'
  }))
}

// The resting camera of scene.js. Its picture is at least this tall and wide.
const yaw = .403, tilt = .696
// Metres that the picture shows from top to bottom.
export const height = aspect => Math.max(.142,.151/aspect)
// Distance from a point to a rectangle around the origin.
const spot = (x,y,halfWidth,halfHeight) => Math.hypot(Math.max(0,Math.abs(x)-halfWidth),Math.max(0,Math.abs(y)-halfHeight))
const boxAngle = .8
// Distance to the console and to the box on the desk.
export const toConsole = (x,y) => spot(x,y,.056,.0335)
export function toBox(x,y) {
  const bx = x+.124, by = y-.034, c = Math.cos(boxAngle), s = Math.sin(boxAngle)
  return spot(c*bx+s*by,c*by-s*bx,.0585,.0355)
}

// Desk position to the picture, from -1 to 1 on both axes with y up.
export function project(x,y,z,aspect) {
  const h = height(aspect)/2
  return [(Math.cos(yaw)*x+Math.sin(yaw)*y)/(h*aspect),
    (Math.cos(tilt)*(Math.cos(yaw)*y-Math.sin(yaw)*x)+Math.sin(tilt)*z)/h]
}

// The free space under the console depends on the shape of the window. Look for
// a spot at the lower left that touches neither the console, the box nor the hint.
export function placePile(aspect,floor=-.005) {
  const h = height(aspect), wide = 2*pileRadius/(h*aspect), tall = 2*pileRadius*Math.cos(tilt)/h
  let best = {cost:Infinity}
  for (let x=-.14;x<=.06;x+=.0025) for (let y=-.18;y<=-.02;y+=.0025) {
    if (toConsole(x,y)<pileRadius+.004 || toBox(x,y)<pileRadius+.004) continue
    const [u,v] = project(x,y,floor,aspect)
    if (u>-.05) continue
    const cut = Math.max(0,wide-1-u)/wide+Math.max(0,tall-1-v)/tall
    // The hint is a line in the middle, higher up on narrow windows.
    const hint = Math.max(0,u+wide+.16/Math.max(aspect,.6))*Math.max(0,-.62-(v-tall))
    const cost = 40*cut+8*hint+.5*(u+1)+.35*(v+1)
    if (cost<best.cost) best = {cost,x,y}
  }
  return {x:best.x,y:best.y}
}

// Shadow of the window light and dimming where surfaces nearly touch. `caps`
// holds the middle of each cap and its opacity, `capSlopes` its lean. Pixels
// away from the pile stop at the first comparison.
export const shadeCaps = /* glsl */`
  uniform vec4 caps[${capacity}];
  uniform vec2 capSlopes[${capacity}];
  uniform vec2 pile;
  vec2 shadeCaps(vec3 p, int first) {
    vec2 light = vec2(1.);
    vec2 away = p.xy-pile;
    if (dot(away,away)>.0036) return light;
    for (int i=0;i<${capacity};i++) {
      if (i<first || caps[i].w==0.) continue;
      vec2 q = p.xy-caps[i].xy;
      float gap = max(0.,caps[i].z+dot(capSlopes[i],q)-p.z-${(cap.thickness/2).toFixed(6)});
      float contact = max(0.,length(q)-${cap.radius});
      light.y *= 1.-caps[i].w*.6*exp(-contact*900.-gap*350.);
      q -= vec2(.62,-.55)*(gap+${cap.thickness});
      float soft = .0005+.45*gap;
      light.x = min(light.x,1.-caps[i].w*(1.-smoothstep(-soft,soft,length(q)-${cap.radius})));
    }
    return light;
  }`
