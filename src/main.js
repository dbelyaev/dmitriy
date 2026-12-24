import { t, translate, setLanguage } from './i18n.js?v=7'
import { createScene } from './scene.js?v=6'
import { boxes } from './box.js'
import { connectDevice } from './device.js?v=5'
import { createPiezo } from './audio.js'
import { Race } from './race.js'
import { Watch } from './clock.js?v=3'
import { raceFrame } from './display.js?v=3'

const $ = selector => document.querySelector(selector)
const loading = $('#loading')
const prefix = 'im23.'
function read(key, fallback, min=0, max=Number.MAX_SAFE_INTEGER) {
  try {
    const stored = localStorage.getItem(prefix+key)
    const n = Number(stored)
    if (stored !== null && Number.isSafeInteger(n) && n>=min && n<=max) return n
  } catch { /* Storage can be blocked, including on file URLs. */ }
  return fallback
}
function readName(key) {
  try { return localStorage.getItem(prefix+key) } catch { return null }
}
function save(key, value) {
  try { localStorage.setItem(prefix+key, String(value)) } catch { /* Keep playing in memory. */ }
}

async function loadPiezo() {
  try {
    const response = await fetch(new URL('../assets/piezo.wav', import.meta.url))
    if (!response.ok) throw new Error('piezo.wav: HTTP ' + response.status)
    return await createPiezo(new Uint8Array(await response.arrayBuffer()))
  } catch (error) {
    console.warn('Sound is unavailable', error)
    $('#sound').hidden = true
    return {unlock(){},play(){},silence(){}}
  }
}

async function main() {
  const canvas = $('canvas')
  const [view,piezo] = await Promise.all([createScene(canvas,readName('finish')),loadPiezo()])
  const finishes = $('#finishes')
  const instructions = $('#instructions')
  const languages = $('#languages')
  const dialogOpen = () => finishes.open || instructions.open || languages.open
  const guide = $('#guide')
  const approach = $('#approach')
  const inspect = $('#inspect')
  const inspectHint = $('#inspect-hint')
  const back = $('#back')
  const status = $('#status')
  const steering = $('#steering')
  const keypad = $('#keypad')
  const adjust = $('#adjust')
  const sound = $('#sound')
  const race = new Race({
    best: { a:read('best.a',0), b:read('best.b',0) },
    record: (mode,total) => save('best.'+mode,total)
  })
  const watch = new Watch(read('offset',0,-1439,1439), read('alarm',-1,-1,1439), save)
  let muted = !!read('muted',0,0,1)
  let pose = 'table'
  let returnTo = null
  const enabled = () => pose==='close' && !document.hidden && !dialogOpen()
  const inspecting = () => pose==='inspect' && !document.hidden && !dialogOpen()
  const device = connectDevice(view,canvas,{ enabled, inspecting, select:zoomIn, button, back:zoomOut })

  function play(tone) {
    if (!muted) piezo.play(tone)
  }
  function soundIcon() {
    sound.classList.toggle('muted',muted)
    sound.dataset.i18nTitle = sound.dataset.i18nLabel = muted ? 'unmute' : 'mute'
    translate(sound)
  }
  function unlock() {
    if (!muted) piezo.unlock()
  }
  document.addEventListener('pointerdown',unlock,true)
  document.addEventListener('keydown',unlock,true)
  document.addEventListener('click',unlock,true)
  sound.onclick = () => {
    muted = !muted
    if (muted) piezo.silence()
    else unlock()
    save('muted',Number(muted))
    soundIcon()
    sound.blur()
  }

  function hint(clock) {
    if (watch.ringingUntil) return t('ringing',{time:clock.time})
    if (watch.editing) {
      const label = watch.screen==='alarm' ? t('alarmLabel') : t('clockLabel')
      return t('editing',{label,time:clock.time})
    }
    if (watch.screen) return t('showingTime',{time:clock.time})
    if (race.holding) {
      const score = race.best[race.mode]
      return race.mode==='a' ? t('recordA',{score}) : t('recordB',{score})
    }
    switch (race.phase) {
      case 'off': return t('off')
      case 'ready': {
        const game = race.mode==='a' ? t('gameA') : t('gameB')
        return t('ready',{game,speed:race.speed})
      }
      case 'grid': return t('grid')
      case 'starting': return t('starting')
      case 'crash': return t('crash')
      case 'over': return t('over',{score:race.total})
      case 'bonus': return t('bonus')
      case 'lap': return t('lap',{score:race.total})
      case 'racing': return ''
    }
  }

  // Preserve the time until the next step while paused. Steering and
  // repainting the LCD never reset a running deadline.
  let timer = null, remaining = null, deadline
  function sync() {
    const clock = watch.screen || watch.ringingUntil ? watch.readout() : null
    const running = enabled() && !clock && race.delay !== null
    if (!running && timer !== null) {
      clearTimeout(timer)
      timer = null
      remaining = Math.max(0,deadline-performance.now())
      piezo.silence()
    } else if (running && timer === null) {
      const delay = remaining ?? race.delay
      remaining = null
      deadline = performance.now()+delay
      timer = setTimeout(() => {
        timer = null
        play(race.advance())
        sync()
      },delay)
    }
    device.show(clock ? clock.segments : raceFrame(race,watch.alarm>=0))
    const message = hint(clock)
    keypad.hidden = pose!=='close'
    adjust.hidden = !watch.editing || !!watch.ringingUntil
    steering.hidden = pose!=='close' || message!==''
    status.hidden = pose!=='close' || message===''
    if (status.textContent !== message) status.textContent = message
  }

  function button(id,down,cancelled) {
    if (!down) {
      play(race.release(id,cancelled))
    } else if (watch.ringingUntil) {
      watch.ringingUntil = 0
      piezo.silence()
    } else if (watch.editing || ['time','alarm','clock'].includes(id)) {
      race.release('start',true)
      watch.press(id)
    } else if (!watch.screen || (['game_a','game_b'].includes(id) && (race.waiting || race.phase==='off'))) {
      watch.screen = null
      play(race.press(id))
    }
    sync()
  }

  function fly(target) {
    const transferFocus = document.activeElement?.matches('button:focus-visible')
    const entering = target==='inspect'
    const leaving = returnTo!==null
    returnTo = entering ? pose : null
    pose = 'moving'
    back.hidden = guide.hidden = true
    inspect.setAttribute('aria-pressed',String(entering))
    inspect.dataset.i18nTitle = entering ? 'inspectEnd' : 'inspect'
    translate(inspect)
    device.releaseAll()
    canvas.style.cursor = 'default'
    sync()
    view.fly(target,() => {
      pose = target
      back.hidden = pose!=='close'
      approach.hidden = pose!=='table'
      inspectHint.hidden = !entering
      canvas.style.cursor = pose==='close' ? 'default' : 'grab'
      canvas.dataset.i18nLabel = entering ? 'canvasInspect' : 'canvas'
      translate(canvas)
      guide.hidden = false
      sync()
      // With reduced motion the browser can still be focused on the hidden key.
      const active = document.activeElement
      if (transferFocus && (active===document.body || active?.closest('[hidden]'))) {
        const viewButton = pose==='close' ? keypad.querySelector('button') : approach
        const next = leaving ? inspect : viewButton
        next.focus({preventScroll:true})
      }
    })
  }
  function zoomIn() {
    if (pose==='table' && !dialogOpen()) fly('close')
  }
  function zoomOut() {
    if (returnTo) fly(returnTo)
    else if (enabled()) fly('table')
  }
  inspect.onclick = () => {
    if (returnTo) zoomOut()
    else if (pose!=='moving') fly('inspect')
  }
  approach.onclick = zoomIn
  back.onclick = zoomOut
  function connectDialog(trigger,dialog) {
    trigger.onclick = () => {
      dialog.showModal()
      dialog.querySelector('[aria-pressed=true],[aria-current=true]')?.focus()
      view.pauseOrbit(true)
      device.releaseAll()
      sync()
    }
    dialog.onclose = () => {
      view.pauseOrbit(false)
      if (!trigger.matches(':focus-visible')) trigger.blur()
      sync()
    }
    dialog.onclick = event => {
      if (event.target !== dialog) return
      const box = dialog.getBoundingClientRect()
      if (event.clientX<box.left || event.clientX>box.right ||
          event.clientY<box.top || event.clientY>box.bottom) dialog.close()
    }
  }
  connectDialog($('#help'),instructions)
  connectDialog($('#finish'),finishes)
  connectDialog($('#language'),languages)
  for (const option of languages.querySelectorAll('[data-lang]')) {
    option.onclick = () => {
      setLanguage(option.dataset.lang)
      languages.close()
    }
  }

  // The GLB's first variant is also its fallback for ordinary glTF viewers.
  const choices = $('#choices')
  const pressed = (list,chosen) => {
    for (const choice of list.children) choice.setAttribute('aria-pressed',String(choice.dataset.variation===chosen))
  }
  for (const [index,variation] of view.variations.entries()) {
    const choice = document.createElement('button')
    choice.dataset.variation = variation.name
    choice.dataset.i18n = choice.dataset.i18nLabel = 'finish_'+variation.name.replaceAll('-','_')
    translate(choice)
    choice.style.setProperty('--position',100*index/(view.variations.length-1)+'%')
    choice.onclick = () => {
      variation.apply()
      view.invalidate()
      pressed(choices,variation.name)
      save('finish',variation.name)
      finishes.close()
    }
    choices.append(choice)
  }
  pressed(choices,view.finish)

  const boxChoices = $('#boxes')
  const boxError = $('#box-error')
  // The picker shows the box that is really on the desk, even after a failure.
  async function chooseBox(kind) {
    boxError.hidden = true
    boxChoices.setAttribute('aria-busy','true')
    let failed = false
    try {
      if (!await view.box.choose(kind)) return 'replaced'
    } catch (error) {
      failed = true
      console.warn('The box is unavailable',error)
    }
    boxChoices.removeAttribute('aria-busy')
    pressed(boxChoices,view.box.kind)
    canvas.dataset.box = view.box.kind
    return failed ? 'failed' : 'ready'
  }
  for (const kind of boxes) {
    const choice = document.createElement('button')
    choice.dataset.variation = kind
    choice.dataset.i18n = choice.dataset.i18nLabel = 'box_'+kind
    translate(choice)
    choice.onclick = async () => {
      const result = await chooseBox(kind)
      boxError.hidden = result!=='failed'
      if (result!=='ready') return
      save('box',kind)
      finishes.close()
    }
    boxChoices.append(choice)
  }
  pressed(boxChoices,'none')

  function clockTick() {
    if (document.hidden) return
    const wasRinging = !!watch.ringingUntil
    const ringing = watch.check()
    if (ringing && !wasRinging) device.releaseAll()
    if (watch.screen || ringing || wasRinging) sync()
    if (ringing) play('alarm')
  }
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) {
      device.releaseAll()
      piezo.silence()
    } else {
      clockTick()
      view.invalidate()
    }
    sync()
  })
  setInterval(clockTick,1000)
  clockTick()
  soundIcon()
  sync()
  loading.hidden = true
  $('nav').hidden = guide.hidden = false
  // The game is ready to play, so the box can follow.
  const saved = readName('box')
  void chooseBox(boxes.includes(saved) ? saved : boxes[0])
}

try {
  await main()
} catch (error) {
  console.error(error)
  loading.dataset.i18n = 'error'
  translate(loading)
}
