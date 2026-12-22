import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { modelKeys } from './model-keys.js'

const root = new URL('../', import.meta.url)

test('Static resources contain actual files after Git LFS checkout', async () => {
  const files = [
    ['assets/avtoslalom.glb', 0, 'glTF'],
    ['assets/piezo.wav', 8, 'WAVE'],
    ['assets/walnut.webp', 8, 'WEBP'],
    ['previews/desk.jpg', 0, '\xff\xd8\xff'],
    ['previews/play.jpg', 0, '\xff\xd8\xff'],
    ['favicon.svg', 0, '<svg'],
    ['vendor/three.min.js', 0, '/*!']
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
