// Optional offline rebuild: node tools/bake-scratches.js [absolute-path-to-cwebp]
// Requires Playwright Chromium and cwebp. Reuse the original VP8 colour
// chunk so repeated bakes never recompress the wood grain.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import assert from 'node:assert/strict'

function drawMask(size) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  // Map the 32 cm scratch pattern to the rotated 29 cm walnut tile.
  const span = 1536
  const scale = size * .32 / .29 / span
  ctx.translate(.49*size,.47*size)
  ctx.transform(.979*scale,.204*scale,-.204*scale,.979*scale,0,0)
  ctx.translate(-span/2,-span/2)
  let seed = 1978
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }

  for (let i=0;i<480;i++) {
    const length = 9 + 198*random()**4
    const bend = length*(random()-.5)*(i%5===0 ? .6 : .12)
    const depth = .2 + .8*random()**2
    ctx.save()
    ctx.translate(random()*span,random()*span)
    ctx.rotate(random()*Math.PI)
    // A sliding object sometimes leaves several nearly parallel grooves.
    const count = random()<.18 ? 3 : 1
    for (let j=0;j<count;j++) {
      const end = length*(.65+.35*random())
      const fade = ctx.createLinearGradient(0,0,end,0)
      fade.addColorStop(0,'transparent')
      fade.addColorStop(.15+.7*random(),'white')
      fade.addColorStop(1,'transparent')
      ctx.strokeStyle = fade
      ctx.lineWidth = .55 + 1.05*random()
      ctx.globalAlpha = depth/(1+j*.6)
      ctx.beginPath()
      ctx.moveTo(0,0)
      ctx.quadraticCurveTo(end*.5,bend,end,0)
      ctx.stroke()
      ctx.translate((random()-.5)*end*.4,2+5*random())
      ctx.rotate((random()-.5)*.045)
    }
    ctx.restore()
  }

  // Quantise for compression. Keep intact lacquer opaque and half the
  // alpha range for filtering fine scratches at smaller mip levels.
  const pixels = ctx.getImageData(0,0,size,size)
  for (let i=3;i<pixels.data.length;i+=4) {
    pixels.data[i] = 255 - 4*Math.round(pixels.data[i]/8)
  }
  ctx.putImageData(pixels,0,0)
  return canvas.toDataURL().split(',')[1]
}

function colourOffset(webp) {
  for (let pos=12;pos+8<=webp.length;) {
    if (webp.toString('ascii',pos,pos+4)==='VP8 ') return pos
    const length = webp.readUInt32LE(pos+4)
    pos += 8 + length + length%2
  }
  throw new Error('Expected a lossy WebP texture')
}

const cwebp = process.argv[2] ?? [
  '/usr/bin/cwebp', '/opt/homebrew/bin/cwebp', '/usr/local/bin/cwebp'
].find(existsSync)
assert.ok(cwebp && isAbsolute(cwebp) && existsSync(cwebp),
  'Pass the absolute path to cwebp as the first argument')

const file = new URL('../assets/walnut.webp',import.meta.url)
const wood = readFileSync(file)
const colour = wood.subarray(colourOffset(wood))
const size = colour.readUInt16LE(14)
assert.equal(colour.readUInt16LE(16),size,'Expected square walnut texture')
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const png = await page.evaluate(drawMask,size)
  const mask = execFileSync(cwebp,['-quiet','-m','6','-o','-','--','-'],{
    input: Buffer.from(png,'base64')
  })
  const packed = Buffer.concat([mask.subarray(0,colourOffset(mask)),colour])
  packed.writeUInt32LE(packed.length-8,4)
  writeFileSync(file,packed)
} finally {
  await browser.close()
}
