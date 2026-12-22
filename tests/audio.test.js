import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPiezo } from '../src/audio.js'

const wav = readFileSync(new URL('../assets/piezo.wav',import.meta.url))

test('Mono bank and cue timing, including short taps and cancellation', async t => {
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  assert.equal(wav.readUInt16LE(22),1)
  assert.equal(wav.readUInt32LE(24),24000)
  assert.equal(wav.readUInt16LE(34),16)
  const duration = wav.readUInt32LE(40)/48000
  const starts = []
  let time = 0
  class Context {
    get currentTime() { return time }
    decodeAudioData() { return {duration} }
    createBuffer(_,n,rate) {
      return {duration:n/rate, getChannelData:()=>new Float32Array(n)}
    }
    createBufferSource() {
      return {
        connect(){},
        stop(){ this.stopped=true },
        start(when,offset,length) {
          assert.ok(offset + length <= this.buffer.duration)
          starts.push({time:Math.round(when*1000),offset,length,source:this})
        }
      }
    }
  }
  globalThis.window = globalThis
  globalThis.AudioContext = globalThis.OfflineAudioContext = Context
  t.after(()=>{
    delete globalThis.AudioContext
    delete globalThis.OfflineAudioContext
    delete globalThis.window
  })
  const player = await createPiezo(new Uint8Array(wav))
  player.unlock()
  player.play('record')
  time = .04
  player.play('start')
  assert.deepEqual(starts.map(n=>n.time),[0,275])
  assert.ok(!starts[0].source.stopped)
  time = 1
  player.play('record')
  time = 2
  player.play('start')
  assert.equal(starts.at(-1).time,2000)
  for (const id of ['select','count','go','tick','crash','alarm']) player.play(id)
  player.play('point')
  const [tick,point] = starts.slice(-2)
  assert.equal(point.time-tick.time,50)
  assert.notEqual(point.offset,tick.offset)
  assert.ok(point.length+0.05<=.135)
  player.play('bonus')
  assert.equal(starts.at(-1).time-starts.at(-9).time,1720)
  player.silence()
  assert.ok(starts.every(n=>n.source.stopped))
})
