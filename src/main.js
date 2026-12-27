import { t, translate, setLanguage } from './i18n.js?v=12'
import { createScene } from './scene.js?v=17'
import { boxes } from './box.js?v=7'
import { designs } from './pile.js?v=2'
import { wrappers } from './gum-pile.js?v=1'
import { connectDevice } from './device.js?v=8'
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
  const tools = $('#inspect-tools')
  const subjects = $('#subjects')
  const openBox = $('#open-box')
  const capTools = $('#cap-tools')
  const capNumber = $('#cap-number')
  const gumTools = $('#gum-tools')
  const gumNumber = $('#gum-number')
  const unwrap = $('#gum-unwrap')
  const notice = $('#notice')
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
  let subject = 'console'
  const enabled = () => pose==='close' && !document.hidden && !dialogOpen()
  const inspecting = () => pose==='inspect' && !document.hidden && !dialogOpen()
  const device = connectDevice(view,canvas,{ enabled, inspecting, select, button, back:zoomOut })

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

  // A short message in place of the hint, for as long as asked.
  let noticeTimer
  function say(key,duration) {
    clearTimeout(noticeTimer)
    notice.hidden = !key
    if (!key) return
    notice.dataset.i18n = key
    translate(notice)
    if (duration) noticeTimer = setTimeout(say,duration)
  }
  function showTools() {
    tools.hidden = pose!=='inspect'
    const offered = {console:true,box:onDesk('box'),cap:onDesk('cap'),gum:onDesk('gum')}
    subjects.hidden = !offered.box && !offered.cap && !offered.gum
    for (const choice of subjects.querySelectorAll('button')) {
      choice.hidden = !offered[choice.dataset.subject]
      choice.setAttribute('aria-pressed',String(choice.dataset.subject===subject))
    }
    openBox.hidden = subject!=='box'
    openBox.dataset.i18n = view.heldOpen ? 'boxClose' : 'boxOpen'
    translate(openBox)
    capTools.hidden = subject!=='cap'
    gumTools.hidden = subject!=='gum'
    unwrap.dataset.i18n = view.heldOpen ? 'gumClose' : 'gumOpen'
    translate(unwrap)
    // The buttons wait until the previous thing has left the picture.
    openBox.disabled = capTools.disabled = gumTools.disabled = view.held?.kind!==subject
    if (subject==='cap') capNumber.textContent = view.caps.items[slots.cap].id
    if (subject==='gum') gumNumber.textContent = 1+wrappers.indexOf(view.gums.items[slots.gum].id)
  }
  function present(kind) {
    view.present(kind,showTools)
    subject = kind
    showTools()
  }
  // The complete box, the back of a cap and the inside of a gum only load when someone wants to see
  // them up close. Stay put until they are ready. Anything else the visitor
  // does meanwhile cancels it.
  let heldLoad = null
  const slots = {cap:0,gum:0}
  function cancelLoad() {
    heldLoad = null
    tools.removeAttribute('aria-busy')
    say(null)
  }
  async function wait(kind,job) {
    const load = heldLoad = {kind}
    say(kind+'Loading')
    tools.setAttribute('aria-busy','true')
    let failed = false
    try {
      await job()
    } catch (error) {
      failed = true
      console.warn('The '+kind+' is unavailable',error)
    }
    if (load!==heldLoad) return 'replaced'
    cancelLoad()
    if (failed) say(kind+'Error',5000)
    return failed ? 'failed' : 'ready'
  }
  const onDesk = kind => kind==='box' ? view.box.kind!=='none' : view[kind+'s'].count>0
  // Bring in what has just loaded, unless the visitor is looking elsewhere.
  function bringIn(kind) {
    if (document.hidden || dialogOpen()) {
      if (pose==='table') view.release()
      return
    }
    if (pose==='table') fly('inspect',kind)
    else present(kind)
  }
  async function show(kind) {
    if (!['table','inspect'].includes(pose) || !onDesk(kind)) return
    const result = await wait(kind,() => view.prepare(kind,slots[kind]))
    if (result==='ready') bringIn(kind)
    else if (result==='failed' && pose==='inspect' && subject===kind) present('console')
  }
  // Another design prints on the same cap or wraps the same gum. The old one stays until it is ready,
  // even if the visitor has asked for something else in the meantime.
  let wanted = null
  async function changeDesign(kind,step) {
    const {held} = view, list = kind==='cap' ? designs : wrappers
    if (pose!=='inspect' || held?.kind!==kind) return
    const from = list.indexOf(wanted?.held===held ? wanted.id : held.design)
    const choice = wanted = {held,id:list[(from+step+list.length)%list.length]}
    await wait(kind,async () => {
      try {
        if (await held.change(choice.id)) showTools()
      } finally {
        if (wanted===choice) wanted = null
      }
    })
  }

  function fly(target,kind='console') {
    const transferFocus = document.activeElement?.matches('button:focus-visible')
    const entering = target==='inspect'
    const leaving = returnTo!==null
    returnTo = entering ? pose : null
    pose = 'moving'
    back.hidden = guide.hidden = tools.hidden = true
    cancelLoad()
    inspect.setAttribute('aria-pressed',String(entering))
    inspect.dataset.i18nTitle = entering ? 'inspectEnd' : 'inspect'
    translate(inspect)
    device.releaseAll()
    canvas.style.cursor = 'default'
    sync()
    view.fly(target,() => {
      pose = target
      subject = entering ? kind : 'console'
      showTools()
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
    },kind)
  }
  function zoomIn() {
    if (pose==='table' && !dialogOpen()) fly('close')
  }
  function select({kind,slot}) {
    if (kind==='console') return zoomIn()
    if (kind in slots) slots[kind] = slot
    void show(kind)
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
  for (const choice of subjects.querySelectorAll('button')) {
    choice.onclick = () => {
      if (choice.dataset.subject!=='console') void show(choice.dataset.subject)
      else {
        cancelLoad()
        present('console')
      }
    }
  }
  openBox.onclick = unwrap.onclick = () => {
    view.openHeld(!view.heldOpen)
    showTools()
  }
  $('#cap-previous').onclick = () => void changeDesign('cap',-1)
  $('#cap-next').onclick = () => void changeDesign('cap',1)
  $('#gum-previous').onclick = () => void changeDesign('gum',-1)
  $('#gum-next').onclick = () => void changeDesign('gum',1)
  $('#cap-flip').onclick = () => view.flip()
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
    showTools()
    return failed ? 'failed' : 'ready'
  }
  for (const kind of boxes) {
    const choice = document.createElement('button')
    choice.dataset.variation = kind
    choice.dataset.i18n = choice.dataset.i18nLabel = 'box_'+kind
    translate(choice)
    choice.onclick = async () => {
      const result = await chooseBox(kind)
      // The message belongs to the latest choice only.
      if (result==='replaced') return
      boxError.hidden = result!=='failed'
      if (result==='failed') return
      save('box',kind)
      finishes.close()
      // Exchange an inspected box as well, or one that is still on its way.
      const inspected = pose==='inspect' && subject==='box'
      if (!inspected && heldLoad?.kind!=='box') return
      if (kind!=='none') {
        void show('box')
        return
      }
      cancelLoad()
      if (inspected) present('console')
      else if (pose==='table') view.release()
    }
    boxChoices.append(choice)
  }
  pressed(boxChoices,'none')

  // Counts the frames that were really drawn, not those the screen could show.
  const fps = $('#fps')
  let fpsTimer
  function toggleFps() {
    clearInterval(fpsTimer)
    fps.hidden = !fps.hidden
    if (fps.hidden) return
    let time = performance.now(), frames = view.frames
    fps.textContent = '… FPS'
    fpsTimer = setInterval(() => {
      const now = performance.now()
      fps.textContent = Math.round(1000*(view.frames-frames)/(now-time))+' FPS'
      time = now
      frames = view.frames
    },500)
  }
  window.addEventListener('keydown',e => {
    if (e.code==='KeyF' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) toggleFps()
  })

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
  await chooseBox(boxes.includes(saved) ? saved : boxes[0])
  // The caps and the gums come last. The desk does without them if they fail to load.
  for (const name of ['caps','gums']) {
    try {
      await view[name].load()
      canvas.dataset[name] = view[name].count
      showTools()
    } catch (error) {
      console.warn('The '+name+' are unavailable',error)
    }
  }
}

try {
  await main()
} catch (error) {
  console.error(error)
  loading.dataset.i18n = 'error'
  translate(loading)
}
