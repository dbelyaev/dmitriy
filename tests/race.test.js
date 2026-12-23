import test from 'node:test'
import assert from 'node:assert/strict'
import { Race, tickLength } from '../src/race.js'
import { raceFrame } from '../src/display.js'
import { digits } from '../src/lcd.js'

function countdown(race) {
  assert.equal(race.phase,'grid')
  for (let i=3; i>=1; i--) {
    assert.equal(race.advance(),'count')
    assert.equal(race.phase,'starting')
    assert.equal(race.countdown,i)
    assert.equal(race.delay,1000)
    assert.deepEqual(race.rows,[0,0,0,0,0,0])
  }
  assert.equal(race.advance(),'go')
  assert.equal(race.phase,'racing')
  assert.equal(race.steps,0)
  assert.equal(race.lane,2)
}

function start(mode='a', options={}) {
  const race = new Race({random:() => 0,...options})
  race.press('game_'+mode)
  race.press('start')
  assert.equal(race.release('start'),'start')
  assert.equal(race.delay,3250)
  countdown(race)
  assert.equal(race.advance(),'tick')
  return race
}

test('Off, mode choice, all 16 speeds, record on hold, cancelled and normal start', () => {
  const race = new Race({best:{a:209,b:17}})
  race.press('start')
  race.release('start')
  assert.equal(race.delay,null)
  assert.deepEqual(raceFrame(race),[])
  race.press('game_a')
  for (let i=1; i<=16; i++) {
    assert.equal(race.speed,i)
    assert.deepEqual(raceFrame(race),['mode.a',...digits(String(i).padStart(4,' '))])
    race.press('speed')
  }
  assert.equal(race.speed,1)
  race.press('start')
  assert.deepEqual(raceFrame(race),['mode.a',...digits(' 209')])
  race.release('start',true)
  assert.equal(race.phase,'ready')
  race.press('game_b')
  race.press('start')
  assert.deepEqual(raceFrame(race),['mode.b',...digits('  17')])
  race.release('start')
  assert.equal(race.lives,3)
  assert.equal(race.score,0)
  assert.deepEqual(raceFrame(race),['mode.b', ...digits('   0'), 'car.left','car.center','car.right'])
})

test('The grid and the single right car precede the first moving road segment', () => {
  const race = new Race({random:()=>0})
  assert.equal(race.press('game_a'),'select')
  assert.equal(race.press('start'),'record')
  assert.deepEqual(raceFrame(race),['mode.a',...digits('   0')])
  race.release('start')
  const zero = ['mode.a', ...digits('   0')]
  assert.deepEqual(raceFrame(race),[...zero, 'car.left','car.center','car.right'])
  assert.equal(race.delay,3250)
  for (let i=0; i<3; i++) {
    assert.equal(race.advance(),'count')
    assert.equal(race.delay,1000)
    assert.deepEqual(raceFrame(race),[...zero, 'car.right'])
    assert.equal(race.steps,0)
  }
  assert.equal(race.advance(),'go')
  assert.equal(race.delay,350)
  assert.ok(raceFrame(race).includes('edge.1.left'))
  assert.equal(raceFrame(race).some(id=>id.startsWith('road.')),false)
  assert.equal(race.advance(),'tick')
  assert.equal(race.lane,2)
  assert.equal(race.steps,1)
  const frame = raceFrame(race)
  assert.ok(!frame.some(id=>id.startsWith('life.')))
  assert.ok(!frame.includes('alarm'))
  assert.deepEqual(raceFrame(race,true).filter(id=>!frame.includes(id)),['alarm'])
  race.lives = 1
  assert.deepEqual(raceFrame(race),frame)
  assert.ok(raceFrame(race).includes('road.0.left.upper'))
  assert.equal(race.press('left'),undefined)
  assert.equal(race.lane,1)
})

test('Only allowed masks spawn, with at least one empty step between waves', () => {
  for (const [mode,masks] of [['a',[1,2,4,5]],['b',[1,2,4,5,3,6]]]) {
    for (let i=0;i<masks.length;i++) {
      const race = start(mode,{random:()=>(i+.5)/masks.length})
      assert.deepEqual(race.rows,[masks[i],0,0,0,0,0])
      race.advance()
      assert.deepEqual(race.rows,[0,masks[i],0,0,0,0])
      race.advance()
      assert.deepEqual(race.rows,[masks[i],0,masks[i],0,0,0])
    }
  }
})

test('Two immediate steering steps can clear a double barrier. One point per row', () => {
  const race = start('b',{random:()=>.75})
  race.press('left')
  race.press('left')
  assert.equal(race.lane,0)
  for (let i=1;i<=5;i++) race.advance()
  assert.equal(race.score,0)
  assert.equal(race.rows[5],3)
  const rows = [...race.rows]
  race.press('right')
  assert.equal(race.lane,1)
  race.press('right')
  race.press('right')
  assert.equal(race.lane,2)
  assert.deepEqual(race.rows,rows)
  assert.deepEqual(raceFrame(race).filter(id=>id.startsWith('car.')),['car.right'])
  assert.equal(race.advance(),'point')
  assert.equal(race.advance(),'tick')
  assert.equal(race.score,1)
})

test('A crash freezes the field. Third crash ends the race and records stay separate', () => {
  const saved=[]
  const race=start('b',{record:(mode,total)=>saved.push([mode,total])})
  for (let i=0;i<6;i++) race.advance()
  assert.equal(race.score,1)
  assert.deepEqual(saved,[['b',1]])
  for (let lives=2;lives>=0;lives--) {
    race.press('left')
    race.press('left')
    for (let i=0;i<7 && race.phase==='racing';i++) race.advance()
    assert.equal(race.phase,'crash')
    assert.equal(race.lives,lives)
    assert.equal(race.rows[5],1)
    assert.equal(race.score,1)
    race.press('right')
    assert.equal(race.lane,0)
    assert.equal(race.delay,2050)
    race.advance()
    assert.deepEqual(race.rows,[0,0,0,0,0,0])
    if (lives) {
      assert.equal(race.delay,3000)
      const cars = raceFrame(race).filter(id=>id.startsWith('car.'))
      assert.deepEqual(cars,['car.center','car.right'].slice(-lives))
      countdown(race)
    }
  }
  assert.equal(race.phase,'over')
  assert.equal(race.delay,null)
  assert.deepEqual(race.best,{a:0,b:1})
  race.press('start')
  race.release('start')
  assert.deepEqual([race.lane,race.lives,race.total,race.score],[2,3,0,0])
})

test('All speeds accelerate up to the cap. Higher settings reach it earlier', () => {
  assert.ok(tickLength(1,1199)>125)
  assert.equal(tickLength(1,1200),125)
  assert.equal(tickLength(16,240),125)
  for (let speed=1;speed<=16;speed++) {
    if (speed>1) assert.ok(tickLength(speed,0)<tickLength(speed-1,0))
    assert.ok(tickLength(speed,100)<tickLength(speed,0))
    assert.equal(tickLength(speed,3000),125)
  }
})

test('Drive a complete lap and beyond, checking every bonus, flash and record', () => {
  const race=start()
  const seen=[]
  const milestones=[200,500,1000,1200,1500,2200,2500,2999,3199]
  race.lives=1
  for (let i=0; i<7000 && race.total<3200; i++) {
    if (race.advance()!=='bonus') continue
    seen.push(race.total)
    assert.ok(race.rows.every(mask=>mask===0))
    assert.equal(race.lives,3)
    const lap = race.phase==='lap'
    assert.equal(lap,race.total===2999)
    for (let frame=0;frame<14;frame++) {
      const hasDigits = raceFrame(race).some(id=>id.startsWith('digit.'))
      assert.equal(hasDigits,frame%2===0)
      race.advance()
    }
    assert.equal(race.delay,600)
    countdown(race)
    if (lap) {
      assert.equal(race.score,0)
      assert.equal(race.delay,125)
      assert.equal(race.best.a,2999)
    }
    race.lives=1
  }
  assert.deepEqual(seen,milestones)
  assert.equal(race.score,201)
  assert.equal(race.best.a,3200)
})
