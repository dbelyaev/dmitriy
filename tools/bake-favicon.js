// Optional offline rebuild: node tools/bake-favicon.js
// Draws every site icon from the two pixel grids below. No dependencies.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const palette = {
  a: '#403830', b: '#f8f8f0', c: '#e8e0d0', d: '#c0b8a8', e: '#687860',
  f: '#788868', g: '#a0b090', h: '#b02820', i: '#308060', j: '#d02020',
  k: '#f8a090', l: '#801010', m: '#202820', n: '#a8a090', o: '#787060'
}

// Dots are transparent. Rows above and below the console are added by square().
const large = square([
  '.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.',
  'abbbbbbbbbbbbbbbbbbbbbbbbbbbbbba',
  'abccccccccccccccccccccccccccccda',
  'abcccccaaaaaaaaaaaaaaaaaacccccda',
  'abcccccaeeeeeeeeeeeeeeeeacccccda',
  'abcccccafggggggggghiiiihacccccda',
  'abcccccafgggggggghiiiihiacccccda',
  'abcjjccafggggggghggggihiaccjjcda',
  'abjkjjcafgggggghggggghiiacjkjjda',
  'abjjjlcafgggggghggggghiiacjjjlda',
  'abcllccafggggghggggghgggaccllcda',
  'abcccccafggghhggggghggggacccccda',
  'abcccccafgghhgmgggghggggacccccda',
  'abcjjccafghhgmmmgghgggggaccjjcda',
  'abjkjjcafhhggmmmgghgggggacjkjjda',
  'abjjjlcafhhggmmmghggggggacjjjlda',
  'abcllccafhgggggghgggggggaccllcda',
  'abcccccaaaaaaaaaaaaaaaaaacccccda',
  'abccccccccccccccccccccccccccccda',
  'abccccccccccccccccccccccccccccda',
  'annnnnnnnnnnnnnnnnnnnnnnnnnnnnda',
  'annnnnnnnnnnnnnnnnnnnnnnnnnnnnna',
  'aooooooooooooooooooooooooooooooa',
  '.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.'
])

// Redrawn by hand, because halving the large grid blurs the road and buttons.
const small = square([
  '.aaaaaaaaaaaaaa.',
  'abbbbbbbbbbbbbba',
  'abcaaaaaaaaaacda',
  'abcagggghiihacda',
  'ajjaggghggihajja',
  'ajlaggghgghiajla',
  'abcagghgghggacda',
  'ajjaghggghggajja',
  'ajlahggghgggajla',
  'abcaaaaaaaaaacda',
  'annnnnnnnnnnnnna',
  '.aaaaaaaaaaaaaa.'
])

function square(rows) {
  const size = rows[0].length
  for (const row of rows) if (row.length!==size) throw new Error('Uneven row: '+row)
  const blank = '.'.repeat(size)
  const above = Math.floor((size-rows.length)/2)
  const below = size-rows.length-above
  return [...new Array(above).fill(blank),...rows,...new Array(below).fill(blank)]
}

function svg(rows) {
  const paths = {}
  rows.forEach((row,y) => {
    for (const {0:run,index} of row.matchAll(/([a-z])\1*/g)) {
      paths[run[0]] = (paths[run[0]] ?? '') + `M${index} ${y}h${run.length}v1h-${run.length}z`
    }
  })
  const shapes = Object.entries(paths).map(([key,d])=>`  <path fill="${palette[key]}" d="${d}"/>\n`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${rows.length} ${rows.length}" shape-rendering="crispEdges">\n${shapes.join('')}</svg>\n`
}

function chunk(type,data) {
  const body = Buffer.concat([Buffer.from(type,'latin1'),data])
  const out = Buffer.alloc(body.length+8)
  out.writeUInt32BE(data.length,0)
  body.copy(out,4)
  out.writeUInt32BE(crc32(body),body.length+4)
  return out
}

// Whole-number scaling keeps every pixel square and sharp.
function png(rows,scale,size=rows.length*scale,background='#00000000') {
  const margin = (size-rows.length*scale)/2
  const raw = Buffer.alloc((size*4+1)*size)
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const key = rows[Math.floor((y-margin)/scale)]?.[Math.floor((x-margin)/scale)]
    const color = palette[key] ?? background
    raw.write(color.slice(1).padEnd(8,'f'),y*(size*4+1)+1+x*4,'hex')
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size,0)
  header.writeUInt32BE(size,4)
  header.set([8,6],8)
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n','latin1'),
    chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))
  ])
}

function ico(images) {
  const head = Buffer.alloc(6+16*images.length)
  head.writeUInt16LE(1,2)
  head.writeUInt16LE(images.length,4)
  let offset = head.length
  images.forEach((image,i) => {
    const at = 6+16*i
    head[at] = image.readUInt32BE(16)
    head[at+1] = image.readUInt32BE(20)
    head.writeUInt16LE(1,at+4)
    head.writeUInt16LE(32,at+6)
    head.writeUInt32LE(image.length,at+8)
    head.writeUInt32LE(offset,at+12)
    offset += image.length
  })
  return Buffer.concat([head,...images])
}

const save = (name,data) => writeFileSync(new URL('../'+name,import.meta.url),data)
save('favicon.svg',svg(large))
save('favicon.png',png(large,3))
save('favicon.ico',ico([png(small,1),png(large,1)]))
// iOS fills transparency with black, so the table colour goes behind the console.
save('apple-touch-icon.png',png(large,5,180,'#33180d'))
