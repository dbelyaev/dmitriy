import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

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

test('The page can load its local ES modules without npm dependencies', async () => {
  const { createScene } = await import('../src/scene.js')
  const { connectDevice } = await import('../src/device.js')
  assert.equal(typeof createScene, 'function')
  assert.equal(typeof connectDevice, 'function')
})
