// Layout in a 6x inspection grid of the 238 x 152 px crop starting at
// (121,101) in full-lit-screen.jpg. Clear window spans (22,30)..(1403,889).
// A named region is a software switch, not a claim about the LCD pinout.
export const lanes = ['left','center','right']
const numbers = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
export function digits(text) {
  if (typeof text !== 'string' || !/^[0-9 b-]{2}:?[0-9 b-]{2}$/.test(text))
    throw new RangeError('Use four digits, blanks, b or - and an optional colon')
  const ids = text.includes(':') ? ['colon.top','colon.bottom'] : []
  Array.from(text.replace(':','')).forEach((ch,i)=>{
    const strokes = numbers[ch] ?? ({' ':'',b:'cdefg','-':'g'})[ch]
    for (const stroke of strokes) ids.push('digit.'+i+'.'+stroke)
  })
  return ids
}

export function obstacle(row,lane) {
  if (!Number.isInteger(row) || row<0 || row>5 || !lanes.includes(lane))
    throw new RangeError('Use rows 0..5 (far to near) and left, center or right')
  return ['upper','lower'].map(half=>'road.'+row+'.'+lane+'.'+half)
}

const ink = '#303437'
function path(c,d,width=0,colour=ink) {
  const p = new Path2D(d)
  if (width) {
    c.strokeStyle = colour
    c.lineWidth = width
    c.stroke(p)
  } else {
    c.fillStyle = colour
    c.fill(p)
  }
}

function tyre(c,x,y,w,h) {
  c.beginPath()
  c.roundRect(x,y,w,h,Math.min(w,h)*.28)
  c.strokeStyle=ink
  c.lineWidth=7
  c.stroke()
  for(let i=1;i<4;i++){
    const u=x+i*w/4
    path(c,'M'+u+' '+y+' q-6 '+h/2+' 0 '+h,5)
  }
}

// The rear wings face the viewer, but each front axle has a different
// lateral offset. A single translated silhouette would miss this parallax.
function car(c,x,nose) {
  c.translate(x,0)
  c.lineJoin='round'
  c.lineCap='round'
  path(c,'M49 811 H195 M49 836 H195 M71 810 L86 783 H165 L175 811 M110 790 H157 M107 800 H159',9)
  tyre(c,1,798,56,52)
  tyre(c,181,798,56,52)
  for(const u of [0,179]) path(c,'M'+u+' 876 l5 -10 h46 m-31 1 l-4 10 m19 -10 l-4 10 m19 -10 l-4 10',6)
  c.save()
  c.translate(nose,0)
  path(c,'M-121 729 L-112 701 H-74 L-63 686 L-90 684 L-79 665 H36 L23 684 H-7 L-12 707 H20 M-58 701 H-82 V709 M-26 715 H5',8)
  path(c,'M-80 725 L-49 690 L-38 659 H-11 L-18 684 L-43 727 Z M-54 684 L-66 673 L-49 662 M-38 705 L-26 722',8)
  tyre(c,1,698,33,34)
  path(c,'M-19 767 L-9 749 H21 M4 749 L-4 767 M19 749 L10 767',6)
  c.restore()
  c.strokeStyle=ink
  c.beginPath()
  c.moveTo(242,784)
  c.lineTo(nose-13,705)
  c.moveTo(132,728)
  c.lineTo(nose-76,696)
  c.stroke()
  path(c,'M54 767 L81 729 H255 L233 767 H54 V781 H234 L255 743 V729 M234 767 V781',8)
  c.save()
  c.transform(1,0,-.54,1,79,738)
  // СПОРТ, outlined on the wing.
  path(c,'M18 0 H0 V21 H18 M31 21 V0 H49 V21 M62 0 H80 V21 H62 Z M93 21 V0 H111 V11 H93 M124 0 H144 M134 0 V21',5)
  c.restore()
}

function printed(c) {
  const base=c.createLinearGradient(0,0,185,900)
  base.addColorStop(0,'#adb39f')
  base.addColorStop(1,'#969f8b')
  c.fillStyle=base
  c.fillRect(-30,-30,1500,990)
  path(c,'M603 -20 L683 169 L1112 -20 Z M1412 -10 L1285 564 L1460 586 V-10 Z',0,'#386553')
  c.shadowColor='rgba(36,33,24,.27)'
  c.shadowBlur=3
  c.shadowOffsetY=3
  path(c,'M-15 510 L1175 -15 H1220 L-15 540 Z M-15 772 L1248 -15 H1280 L-15 802 Z M1391 -15 L1198 742 L1226 742 L1406 -15 Z',0,'#89382f')
  // Both the post and finish flag are visible on the unpowered ivory unit.
  for(let i=0;i<5;i++) {
    const x=486+18*(i%2)
    const y=334+22*i-7*(i%2)
    path(c,'M'+x+' '+y+' l18 -7 v21 l-18 7 Z')
  }
  c.save()
  c.transform(1,.36,-.44,1,1305,600)
  path(c,'M0 92 V0 H123 M0 91 H60 V0',10)
  c.fillStyle=ink
  for(let r=0;r<5;r++) for(let i=0;i<4;i++) {
    if ((r+i)%2===0) c.fillRect(i*15,r*18,15,18)
  }
  c.restore()
}

function digit(c,x,id) {
  c.transform(1,0,-.1,1,x,81)
  // Seven bars in clockwise order from the top, then the middle.
  const d=['M8 0 H47 L41 10 H15 Z','M51 5 V57 L40 52 V16 Z','M51 68 V122 L40 111 V75 Z',
    'M7 129 L15 119 H41 L47 129 Z','M2 122 V68 L13 75 V111 Z','M2 5 L13 16 V52 L2 57 Z',
    'M6 63 L15 57 H40 L48 63 L40 69 H15 Z']
  path(c,d[id])
}

function rally(c,x,y,w,h) {
  // Avoid long spikes at the acute joins of the slanted И.
  c.lineJoin='bevel'
  c.transform(w/151,-w*.575/151,0,h/96,x,y)
  path(c,'M0 96 V0 H18 V45 H0 M30 96 L35 0 H45 L50 96 M32 60 H48 M60 96 L65 0 H79 V96 M91 96 L96 0 H110 V96 M123 0 V96 L144 0 V96',6)
}

function mode(c,x,letter) {
  c.translate(x,756)
  c.beginPath()
  c.rect(0,0,96,108)
  c.ellipse(48,54,38,43,0,0,Math.PI*2)
  c.fillStyle=ink
  c.fill('evenodd')
  path(c,letter==='a' ? 'M28 81 L45 27 H51 L68 81 M35 62 H61' :
    'M69 28 H31 V79 H53 Q70 79 70 64 Q70 50 53 50 H31',8)
}

// Row data from the lit panel, from the horizon to the player.
// Coordinates describe left/right road markers and the two bars per lane.
const rows = [
  ['M1115 102 L1156 68 H1174 L1131 102 Z','M1337 108 L1349 66 H1359 L1349 108 Z',74,92,29,[[1201,1178],[1243,1225],[1284,1274]]],
  ['M983 185 L1065 127 H1090 L1014 185 Z','M1308 186 L1328 128 H1342 L1325 186 Z',138,158,48,[[1114,1089],[1177,1159],[1242,1232]]],
  ['M790 317 L886 255 H913 L830 317 Z','M1260 320 L1285 247 H1309 L1288 320 Z',264,288,79,[[947,915],[1055,1033],[1161,1146]]],
  ['M631 418 L747 343 H794 L694 418 Z','M1226 420 L1253 342 H1286 L1265 420 Z',354,383,100,[[832,789],[968,939],[1104,1086]]],
  ['M440 552 L543 485 H595 L505 552 Z','M1176 552 L1208 463 H1253 L1229 552 Z',497,524,136,[[641,607],[827,803],[1013,994]]],
  ['M249 678 L408 576 H466 L329 678 Z','M1125 698 L1167 576 H1221 L1192 698 Z',583,612,157,[[526,489],[743,717],[954,940]]]
]
const switches = new Map()
for (const [i,x] of [87,199,422,536].entries()) {
  for(const [j,letter] of Array.from('abcdefg').entries()) {
    switches.set('digit.'+i+'.'+letter,c=>digit(c,x,j))
  }
}
switches.set('colon.top',c=>c.fillRect(323,114,12,12))
switches.set('colon.bottom',c=>c.fillRect(317,166,12,12))
switches.set('alarm',c=>{
  path(c,'M122 335 A48 47 0 1 1 121.9 335 M123 334 V309 M110 354 L125 385 L162 404 M91 414 L84 427 M149 417 L157 429',10)
  path(c,'M99 311 Q122 272 148 311 Z')
})
switches.set('mode.a',c=>mode(c,1156,'a'))
switches.set('mode.b',c=>mode(c,1272,'b'))
switches.set('car.left',c=>car(c,146,335))
switches.set('car.center',c=>car(c,490,271))
switches.set('car.right',c=>car(c,776,272))
const words=[[58,564,222,112],[298,457,178,84],[542,324,156,72],
  [712,244,141,54],[922,138,108,32],[1048,77,83,20]]
words.forEach((args,i)=>switches.set('rally.'+i,c=>rally(c,...args)))
rows.forEach(([left,right,y1,y2,w,pairs],row)=>{
  switches.set('edge.'+row+'.left',c=>path(c,left))
  switches.set('edge.'+row+'.right',c=>path(c,right))
  pairs.forEach(([x1,x2],lane)=>{
    const names=obstacle(row,lanes[lane])
    const h=row<2 ? 9 : 12
    const shift=(lane-3)*h*.41
    for (const [id,x,y] of [[names[0],x1,y1],[names[1],x2,y2]]) {
      switches.set(id,c=>path(c,'M'+(x-shift)+' '+y+' h'+w+' l'+shift+' '+h+' h-'+w+' Z'))
    }
  })
})

// Extra indicators for the three attempts in the playable version.
for (let i=0;i<3;i++) {
  switches.set('life.'+i,c=>{
    c.translate(86+92*i,264)
    path(c,'M9 0 H63 V9 H58 V23 H45 V35 H61 V25 H70 V54 H58 V45 H14 V54 H2 V25 H12 V35 H27 V23 H14 V9 H9 Z')
    path(c,'M17 4 H55 V13 H17 Z',0,'#9ca391')
  })
}

function surface() {
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=512
  return canvas.getContext('2d',{alpha:false})
}
function project(c) {
  c.translate(512,256)
  c.scale(1024*54.5/56.2/1381,512*35.5/36.3/859)
  c.translate(-712.5,-459.5)
}

export function createDisplay() {
  const base=surface()
  project(base)
  printed(base)
  const c=surface()
  const shades=[]
  c.save()
  project(c)
  for(const [x,y,dx,dy] of [[0,30,0,60],[0,889,0,-32],[22,0,33,0],[1403,0,-33,0]]) {
    const gradient=c.createLinearGradient(x,y,x+dx,y+dy)
    gradient.addColorStop(0,'rgba(18,21,17,.8)')
    gradient.addColorStop(.3,'rgba(18,21,17,.29)')
    gradient.addColorStop(1,'rgba(18,21,17,0)')
    shades.push(gradient)
  }
  c.restore()
  let frame=null
  function draw(ids) {
    const next=new Set(ids)
    for(const id of next) if(!switches.has(id)) throw new RangeError('Unknown LCD segment '+id)
    if(frame && next.size===frame.size && [...next].every(id=>frame.has(id))) return false
    c.drawImage(base.canvas,0,0)
    c.save()
    project(c)
    c.fillStyle=ink
    c.shadowColor='rgba(28,31,27,.34)'
    c.shadowOffsetY=2.5
    c.shadowOffsetX=-.9
    c.shadowBlur=2
    for(const id of next) {
      c.save()
      switches.get(id)(c)
      c.restore()
    }
    c.shadowColor='transparent'
    for (const shade of shades) {
      c.fillStyle=shade
      c.fillRect(-30,-30,1500,990)
    }
    c.restore()
    frame=next
    return true
  }
  draw([])
  return {canvas:c.canvas,draw}
}
