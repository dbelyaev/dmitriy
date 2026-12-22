import test from 'node:test'
import assert from 'node:assert/strict'
import { Watch } from '../src/clock.js'
import { digits } from '../src/lcd.js'

const at = (hour,minute) => new Date(2025,0,1,hour,minute).getTime()

test('Time follows the device even if settings span a minute without an edit', t => {
  let now=at(8,59)
  t.mock.method(Date,'now',()=>now)
  const saved=[]
  const watch=new Watch(0,-1,(...entry)=>saved.push(entry))
  watch.press('time')
  assert.deepEqual(watch.readout().segments.sort(),digits('08:59').sort())
  watch.press('clock')
  now=at(9,0)
  watch.press('start')
  assert.deepEqual(saved,[])
  assert.deepEqual(watch.readout().segments.sort(),digits('09:00').sort())
  now=at(16,25)
  assert.equal(watch.minutes(),16*60+25)
})

test('The live time follows clock and alarm edits, independent of the blinking colon', () => {
  const watch=new Watch(0,-1,()=>{})
  const now=at(10,14)
  watch.press('time',now)
  assert.equal(watch.readout(now).time,'10:14')
  assert.equal(watch.readout(now+1000).time,'10:14')
  assert.equal(watch.readout(now+60000).time,'10:15')
  watch.press('clock',now)
  watch.press('right',now)
  assert.equal(watch.readout(now).time,'10:15')
  watch.press('start',now)
  watch.press('alarm',now)
  watch.press('left',now)
  assert.equal(watch.readout(now).time,'11:15')
  watch.press('start',now)
  assert.equal(watch.readout(now).time,'10:15')
})

test('Only confirmed edits change the time and the saved correction survives reload', () => {
  const saved={}
  const save=(key,value)=>{saved[key]=value}
  const watch=new Watch(0,-1,save)
  const now=at(10,14)
  watch.press('clock',now)
  watch.press('right',now)
  watch.press('time',now)
  assert.equal(watch.minutes(now),10*60+14)
  assert.deepEqual(saved,{})
  watch.press('clock',now)
  watch.press('left',now)
  watch.press('start',now)
  assert.deepEqual(saved,{offset:60})
  const restored=new Watch(saved.offset,-1,save)
  restored.press('clock',at(23,58))
  restored.press('start',at(23,59))
  assert.deepEqual(restored.readout(at(23,59)).segments.sort(),digits('00:59').sort())
  assert.equal(restored.minutes(at(0,0)),60)
})

test('An unavailable system clock falls back to page time and retries on the next tick', t => {
  let now=NaN
  t.mock.method(Date,'now',()=>now)
  t.mock.method(performance,'now',()=>at(12,34)-performance.timeOrigin)
  const watch=new Watch(0,-1,()=>{})
  watch.press('time')
  assert.equal(watch.minutes(),12*60+34)
  now=at(17,9)
  assert.deepEqual(watch.readout().segments.sort(),digits('17:09').sort())
})

test('24-hour time, blinking colon, setting the clock and crossing midnight', () => {
  const now=at(23,59)
  const saved=[]
  const watch=new Watch(0,-1,(...entry)=>saved.push(entry))
  watch.press('time',now)
  assert.deepEqual(watch.readout(now).segments.sort(),digits('23:59').sort())
  assert.deepEqual(watch.readout(now+1000).segments,digits('2359'))
  assert.equal(watch.minutes(now+60000),0)
  watch.press('clock',now)
  watch.press('left',now)
  watch.press('right',now)
  assert.equal(watch.draft,0)
  assert.equal(watch.readout(now).time,'00:00')
  watch.press('start',now)
  assert.equal(watch.minutes(now),0)
  assert.deepEqual(saved,[['offset',-1439]])
  watch.press('time',now)
  assert.equal(watch.screen,null)
})

test('Alarm rings once per minute, times out and can be disabled', () => {
  const saved=[]
  const now=at(9,14)
  const watch=new Watch(0,-1,(...entry)=>saved.push(entry))
  watch.check(now)
  watch.press('alarm',now)
  watch.press('right',now)
  watch.press('start',now)
  assert.equal(watch.check(now),false)
  assert.ok(watch.readout(now).segments.includes('alarm'))
  assert.equal(watch.check(now+60000),true)
  assert.equal(watch.check(now+69000),true)
  assert.equal(watch.check(now+70000),false)
  watch.press('alarm',now)
  watch.press('alarm',now)
  assert.deepEqual(saved,[['alarm',555],['alarm',-1]])
  assert.equal(watch.check(now+60000+86400000),false)
})

test('A reload during the alarm minute keeps the initial LCD off', () => {
  const now=Date.now()
  const watch=new Watch(0,-1,()=>{})
  watch.alarm=watch.minutes(now)
  assert.equal(watch.check(now),false)
  assert.equal(watch.screen,null)
})
