import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { arrange, pickGums, placeGums, wrappers } from '../src/gum-pile.js'
import { project } from '../src/pile.js'

const button = (page, name) => page.getByRole('button', {name, exact:true})
const size = {width:640,height:400}

test.use({locale:'en',reducedMotion:'reduce',viewport:size,screen:{width:1280,height:800}})

const generator = 'seed => () => { seed = seed*48271%2147483647; return seed/2147483647 }'
const seeded = new Function('return '+generator)()
// Opens the page with a known pile and returns the gums with the place of the upper one.
async function open(page,seed=11,{width,height}=size) {
  await page.route('**/src/gum-pile.js*',async route => {
    const source = await readFile(new URL('../src/gum-pile.js',import.meta.url),'utf8')
    const body = source.replace('random=Math.random',`random=(${generator})(${seed})`)
    expect(body).not.toBe(source)
    await route.fulfill({contentType:'text/javascript',body})
  })
  await page.goto('/')
  // The gums come last, which takes a while with software rendering on CI.
  await expect(page.locator('canvas')).toHaveAttribute('data-gums',/[34]/,{timeout:40000})
  const pile = pickGums(width,height,seeded(seed)), places = arrange(pile,placeGums(width,height,pile))
  return Object.assign(pile.items.map((item,i)=>{
    const [x,y,z] = places[i].position, [u,v] = project(x,y,z-.0055,width/height)
    return {...item,x:(1+u)*width/2,y:(1-v)*height/2}
  }),{cars:pile.cars})
}
const picture = async (page,clip={x:170,y:60,width:300,height:290}) => (await page.screenshot({clip})).toString('base64')
// Ends before the round buttons, which may show the ring of the keyboard focus.
const corner = page => picture(page,{x:340,y:0,width:240,height:170})
const number = page => page.locator('#gum-number')
const label = id => String(1+wrappers.indexOf(id))
const after = (id,step) => label(wrappers[(wrappers.indexOf(id)+step)%wrappers.length])
async function hold(page,seed) {
  const pile = await open(page,seed), top = pile.at(-1)
  await page.mouse.click(top.x,top.y)
  await expect(number(page)).toHaveText(label(top.id))
  await expect(button(page,'Unwrap')).toBeEnabled()
  return Object.assign(top,{pile})
}

test.afterEach(async ({page}) => {
  expect(await page.pageErrors()).toEqual([])
})

test('A gum opens up close, unwraps, wraps and returns to the pile', async ({page}) => {
  const pile = await open(page), top = pile.at(-1)
  const desk = await corner(page)
  await page.mouse.click(top.x,top.y)
  await expect(button(page,'Gum')).toHaveAttribute('aria-pressed','true')
  await expect(number(page)).toHaveText(label(top.id))
  const wrapped = await picture(page)
  await button(page,'Unwrap').click()
  await expect(button(page,'Wrap up')).toBeVisible()
  await expect.poll(() => picture(page)).not.toBe(wrapped)
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  await expect.poll(() => corner(page)).toBe(desk)
  // It comes back the way it was left.
  await page.mouse.click(top.x,top.y)
  await button(page,'Wrap up').click()
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  await page.mouse.click(top.x,top.y)
  await expect(button(page,'Unwrap')).toBeVisible()
  await expect.poll(() => picture(page)).toBe(wrapped)
})

test('The unwrap button works from the keyboard', async ({page}) => {
  await hold(page)
  await page.locator('#gum-unwrap').focus()
  await page.keyboard.press('Enter')
  await expect(button(page,'Wrap up')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(button(page,'Unwrap')).toBeFocused()
})

test('Visits differ', async ({page}) => {
  test.slow()
  const looks = new Set()
  for (const seed of [3,40000,5]) {
    await page.unrouteAll()
    await open(page,seed)
    looks.add(await corner(page))
  }
  expect(looks.size).toBe(3)
})

test('The pile only loads the wrappers it shows, small ones on phones', async ({browser}) => {
  for (const [screen,small,large,car] of [[{width:390,height:844},256,768,640],[{width:1280,height:800},512,1280,896]]) {
    const context = await browser.newContext({viewport:size,screen})
    const page = await context.newPage(), requests = []
    page.on('request',r=>{ if (r.url().includes('/assets/gum')) requests.push(r.url().match(/assets\/([\w/-]+)/)[1]) })
    const pile = await open(page), top = pile.at(-1)
    expect(requests.sort()).toEqual(['gum',...pile.map(({id})=>`gums/${id}-${small}`)].sort())
    requests.length = 0
    await page.mouse.click(top.x,top.y)
    await expect(button(page,'Unwrap')).toBeVisible()
    expect(requests.sort()).toEqual(['gum-open','gums/creases',`gums/${top.id}-${large}`,`gums/insert-${top.car}-${car}`].sort())
    await context.close()
  }
})

test('Every gum remembers whether it is unwrapped', async ({page}) => {
  // Here another gum is not covered, and it keeps its wrapper.
  const top = await hold(page,15), {pile} = top
  const wrapped = await picture(page)
  await button(page,'Unwrap').click()
  await expect.poll(() => picture(page)).not.toBe(wrapped)
  const opened = await picture(page)
  // The next one has never been unwrapped.
  await button(page,'Next wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,1))
  await expect(button(page,'Unwrap')).toBeVisible()
  await button(page,'Next wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,2))
  await expect(button(page,'Unwrap')).toBeVisible()
  await button(page,'Previous wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,1))
  await button(page,'Previous wrapper').click()
  await expect(number(page)).toHaveText(label(top.id))
  await expect(button(page,'Wrap up')).toBeVisible()
  await expect.poll(() => picture(page)).toBe(opened)
  // Through the box, the console and the desk.
  await button(page,'Box').click()
  await expect(button(page,'Open the box')).toBeVisible()
  await button(page,'Gum').click()
  await expect(button(page,'Wrap up')).toBeVisible()
  await expect.poll(() => picture(page)).toBe(opened)
  await button(page,'Console').click()
  await button(page,'Gum').click()
  await expect(button(page,'Wrap up')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  const other = pile.find(gum=>gum.id===wrappers[(wrappers.indexOf(top.id)+4)%6])
  await page.mouse.click(other.x,other.y)
  await expect(number(page)).toHaveText(label(other.id))
  await expect(button(page,'Unwrap')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  await page.mouse.click(top.x,top.y)
  await expect(button(page,'Wrap up')).toBeVisible()
  await expect.poll(() => picture(page)).toBe(opened)
})

test('Every wrapper has its own car, also in an open gum', async ({page}) => {
  const top = await hold(page), {cars} = top.pile, seen = []
  page.on('request',r=>{ const car = r.url().match(/insert-(\w+)-896/); if (car) seen.push(car[1]) })
  await button(page,'Unwrap').click()
  const looks = new Set([await picture(page)])
  const order = wrappers.map((_,i)=>wrappers[(wrappers.indexOf(top.id)+i+1)%wrappers.length])
  for (const id of order) {
    await button(page,'Next wrapper').click()
    await expect(number(page)).toHaveText(label(id))
    if (id!==top.id) await button(page,'Unwrap').click()
    await expect(button(page,'Wrap up')).toBeVisible()
    looks.add(await picture(page))
  }
  // Around once, back to the first car.
  expect(seen).toEqual(order.map(id=>cars[id]))
  expect(new Set(seen).size).toBe(6)
  expect(seen[order.indexOf('kent-1986-red')]).toBe('zaz')
  expect(looks.size).toBe(6)
})

test('A gum changes places with another one that has the wrapper', async ({page}) => {
  // Here the other gum is not covered.
  const pile = await open(page,15), top = pile.at(-1), requests = []
  await page.mouse.click(top.x,top.y)
  await expect(button(page,'Unwrap')).toBeEnabled()
  const before = await corner(page)
  page.on('request',r=>{ if (r.url().includes('-512.webp')) requests.push(r.url()) })
  // Walk to the next wrapper that lies on the table.
  let id = top.id
  do {
    id = wrappers[(wrappers.indexOf(id)+1)%wrappers.length]
    await button(page,'Next wrapper').click()
    await expect(number(page)).toHaveText(label(id))
  } while (!pile.some(gum=>gum.id===id))
  const last = wrappers[(wrappers.indexOf(id)+wrappers.length-1)%wrappers.length]
  const other = pile.find(gum=>gum.id===id)
  expect(await corner(page)).not.toBe(before)
  // Only wrappers that did not lie there yet had to load for the desk.
  expect(requests.length).toBe((wrappers.indexOf(id)-wrappers.indexOf(top.id)+wrappers.length)%wrappers.length-1)
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  // The other gum took what the first one had just before.
  const car = page.waitForRequest(r=>r.url().includes('/insert-'))
  await page.mouse.click(other.x,other.y)
  expect((await car).url()).toContain('insert-'+pile.cars[last])
  await expect(number(page)).toHaveText(label(last))
})

test('Quick clicks end with the last wrapper and its car', async ({page}) => {
  const top = await hold(page)
  await button(page,'Unwrap').click()
  const first = await picture(page)
  for (let i=0;i<2;i++) await button(page,'Next wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,2))
  const settled = await picture(page)
  expect(settled).not.toBe(first)
  await button(page,'Next wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,3))
  await button(page,'Previous wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,2))
  await expect.poll(() => picture(page)).toBe(settled)
})

test('A failed wrapper or car keeps the old ones and can be retried', async ({page}) => {
  const top = await hold(page)
  const before = await picture(page)
  for (const broken of ['**/assets/gums/kent-*-1280.webp*','**/assets/gums/insert-*.webp*']) {
    await page.route(broken,route=>route.fulfill({body:'broken'}))
    await button(page,'Next wrapper').click()
    await expect(page.locator('#notice')).toHaveText('Could not load the chewing gum. Try again.')
    await expect(number(page)).toHaveText(label(top.id))
    expect(await picture(page)).toBe(before)
    await page.unroute(broken)
  }
  await button(page,'Next wrapper').click()
  await expect(number(page)).toHaveText(after(top.id,1))
})

test('A gum that cannot open leaves the camera at the desk and can be retried', async ({page}) => {
  const top = (await open(page)).at(-1)
  await page.route('**/assets/gum-open.glb*',route=>route.fulfill({body:'broken'}))
  await page.mouse.click(top.x,top.y)
  await expect(page.locator('#notice')).toHaveText('Could not load the chewing gum. Try again.')
  await expect(page.locator('#inspect-tools')).toBeHidden()
  await page.unroute('**/assets/gum-open.glb*')
  await page.mouse.click(top.x,top.y)
  await expect(button(page,'Unwrap')).toBeVisible()
})

test('The game and the caps work without the gums', async ({page}) => {
  await page.route('**/assets/gums/**',route=>route.fulfill({body:'broken'}))
  const warned = page.waitForEvent('console',m=>m.text().startsWith('The gums are unavailable'))
  await page.goto('/')
  await warned
  await button(page,'Inspect the console').click()
  await expect(button(page,'Cap')).toBeVisible()
  await expect(button(page,'Gum')).toBeHidden()
  await page.keyboard.press('Escape')
  await button(page,'Open the game').click()
  await expect(button(page,'Game A (игра А)')).toBeVisible()
})

// Counts what is in video memory. Call it before the page opens.
async function track(page) {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    window.alive = {}
    for (const kind of ['Texture','Buffer']) {
      const create = gl['create'+kind], remove = gl['delete'+kind], live = window.alive[kind] = new Set()
      gl['create'+kind] = function() { const made = create.call(this); live.add(made); return made }
      gl['delete'+kind] = function(one) { live.delete(one); remove.call(this,one) }
    }
  })
  return (kind='Texture') => page.evaluate(kind => window.alive[kind].size,kind)
}

test('Box, cap and gum replace each other and free their video memory', async ({page}) => {
  test.slow()
  const alive = await track(page)
  const top = (await open(page)).at(-1)
  await page.waitForTimeout(300)
  const textures = await alive('Texture'), buffers = await alive('Buffer')
  for (let i=0;i<2;i++) {
    await page.mouse.click(top.x,top.y)
    await expect(button(page,'Unwrap')).toBeVisible()
    // The wrapper, its creases, the car and the bones.
    await expect.poll(() => alive('Texture')).toBe(textures+4)
    await button(page,'Unwrap').click()
    await button(page,'Next wrapper').click()
    await expect(page.locator('#notice')).toBeHidden()
    await expect.poll(() => alive('Texture')).toBe(textures+4)
    await button(page,'Cap').click()
    await expect(button(page,'Turn over')).toBeVisible()
    await expect.poll(() => alive('Texture')).toBe(textures+2)
    await button(page,'Gum').click()
    await expect(button(page,'Unwrap')).toBeVisible()
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
    await expect.poll(() => alive('Texture')).toBe(textures)
    // The first visit fills the shared buffers of the cap.
    if (i) await expect.poll(() => alive('Buffer')).toBeLessThanOrEqual(buffers+8)
  }
})

test.describe('With motion', () => {
  test.use({reducedMotion:'no-preference'})
  test.slow()

  test('Gums in different states slide past each other', async ({page}) => {
    const textures = await track(page), top = await hold(page), id = step => after(top.id,step)
    const full = await textures()
    const wrapped = await picture(page)
    await button(page,'Unwrap').click()
    await page.waitForTimeout(3600)
    const opened = await picture(page)
    // Two pictures of the gum and one for the desk, unless it lies there already.
    await page.clock.install()
    const freeze = async () => page.clock.pauseAt(await page.evaluate(() => Date.now())+50)
    const go = async (step,name='Next wrapper') => {
      const loaded = step ? page.waitForResponse(r=>r.url().includes(`insert-${top.pile.cars[wrappers[(wrappers.indexOf(top.id)+step)%6]]}-`)) : null
      await button(page,name).click()
      await loaded
      await expect(page.locator('#notice')).toBeHidden()
    }
    await freeze()
    await go(1)
    // The old gum and its button stay until it has left. Unwrap does nothing now.
    await page.clock.runFor(150)
    await expect(number(page)).toHaveText(label(top.id))
    await expect(button(page,'Wrap up')).toBeVisible()
    await button(page,'Wrap up').click()
    await expect(button(page,'Wrap up')).toBeVisible()
    // Quick clicks end with the last one.
    await go(2)
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(id(2))
    await expect(button(page,'Unwrap')).toBeVisible()
    expect(await picture(page)).not.toBe(wrapped)
    // Unwrap and leave it in the middle. It counts as unwrapped.
    await button(page,'Unwrap').click()
    await page.clock.runFor(700)
    await go(3)
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(id(3))
    await expect(button(page,'Unwrap')).toBeVisible()
    await go(2,'Previous wrapper')
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(id(2))
    await expect(button(page,'Wrap up')).toBeVisible()
    // Turning back in the middle brings the same gum back.
    const before = await picture(page)
    await go(3)
    await page.clock.runFor(150)
    expect(await picture(page)).not.toBe(before)
    await go(0,'Previous wrapper')
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(id(2))
    expect(await picture(page)).toBe(before)
    // Leaving in the middle keeps it too.
    await go(3)
    await page.clock.runFor(150)
    await button(page,'Console').click()
    await page.clock.runFor(900)
    await button(page,'Gum').click()
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(id(2))
    await expect(button(page,'Wrap up')).toBeVisible()
    expect(await picture(page)).toBe(before)
    expect(await textures()).toBe(full)
    await go(3)
    await page.clock.runFor(150)
    await page.keyboard.press('Escape')
    await page.clock.runFor(1500)
    await expect(button(page,'Open the game')).toBeVisible()
    await page.clock.resume()
    await page.mouse.click(top.x,top.y)
    await expect(number(page)).toHaveText(id(2))
    await expect(button(page,'Wrap up')).toBeVisible()
    expect(opened).not.toBe(wrapped)
  })

  test('A gum asked for again while it slides in keeps no second set of pictures', async ({page}) => {
    const textures = await track(page), top = await hold(page), full = await textures()
    const car = top.pile.cars[wrappers[(wrappers.indexOf(top.id)+1)%6]]
    await button(page,'Unwrap').click()
    await page.waitForTimeout(3600)
    await page.clock.install()
    await page.clock.pauseAt(await page.evaluate(() => Date.now())+50)
    const loaded = page.waitForResponse(r=>r.url().includes(`insert-${car}-`))
    await button(page,'Next wrapper').click()
    await loaded
    await expect(page.locator('#notice')).toBeHidden()
    // It is ready to come in. Whatever is asked for from now on arrives late.
    await page.waitForTimeout(500)
    let release
    const gate = new Promise(resolve=>{ release = resolve })
    await page.route('**/insert-*',async route => { await gate; await route.continue() })
    const again = page.waitForRequest(r=>r.url().includes(`insert-${car}-`))
    await button(page,'Next wrapper').click()
    await button(page,'Previous wrapper').click()
    await again
    await page.clock.runFor(900)
    await expect(number(page)).toHaveText(after(top.id,1))
    const late = page.waitForResponse(r=>r.url().includes(`insert-${car}-`))
    release()
    await late
    await expect(page.locator('#notice')).toBeHidden()
    await expect(number(page)).toHaveText(after(top.id,1))
    await page.waitForTimeout(500)
    expect(await textures()).toBe(full)
  })

  for (const [name,files] of [['Box','**/assets/carton-*.glb*'],['Cap','**/assets/caps/*back*']]) {
    test(`Another wrapper cancels a loading ${name.toLowerCase()}`, async ({page}) => {
      const top = await hold(page)
      await button(page,'Unwrap').click()
      await page.waitForTimeout(3600)
      const doors = {}, close = async (key,pattern) => {
        const opened = new Promise(resolve=>{ doors[key] = resolve })
        await page.route(pattern,async route => { await opened; await route.continue() })
      }
      await close('thing',files)
      await close('gum','**/insert-*')
      const asked = page.waitForRequest(files), arrived = page.waitForResponse(files)
      await button(page,name).click()
      await asked
      await button(page,'Next wrapper').click()
      // The thing arrives first, but nobody wants it any more.
      doors.thing()
      await (await arrived).finished()
      await page.waitForTimeout(1500)
      doors.gum()
      await expect(number(page)).toHaveText(after(top.id,1))
      await expect(button(page,'Gum')).toHaveAttribute('aria-pressed','true')
      await expect(button(page,'Unwrap')).toBeEnabled()
    })
  }

  test('The next gum also comes in while one wraps up or unwraps', async ({page}) => {
    const top = await hold(page), id = step => after(top.id,step)
    const wrapped = await picture(page)
    await page.clock.install()
    await page.clock.pauseAt(await page.evaluate(() => Date.now())+50)
    const car = step => top.pile.cars[wrappers[(wrappers.indexOf(top.id)+step)%6]]
    const go = async (name,step) => {
      const loaded = page.waitForResponse(r=>r.url().includes(`insert-${car(step)}-`))
      await button(page,name).click()
      await loaded
      await expect(page.locator('#notice')).toBeHidden()
    }
    const slide = async (name,step) => {
      await go(name,step)
      await page.clock.runFor(100)
      await expect(number(page)).not.toHaveText(id(step))
      await page.clock.runFor(800)
      await expect(number(page)).toHaveText(id(step))
      // It has arrived in its final state.
      const shown = await picture(page)
      await page.clock.runFor(500)
      expect(await picture(page)).toBe(shown)
    }
    // Leave two gums open, both of them halfway.
    await button(page,'Unwrap').click()
    await page.clock.runFor(1000)
    await slide('Next wrapper',1)
    await button(page,'Unwrap').click()
    await page.clock.runFor(1000)
    // Unwrapping, to an open one.
    await slide('Previous wrapper',0)
    await expect(button(page,'Wrap up')).toBeVisible()
    // Wrapping up, to an open one.
    await button(page,'Wrap up').click()
    await page.clock.runFor(1000)
    await slide('Next wrapper',1)
    await expect(button(page,'Wrap up')).toBeVisible()
    // Wrapping up, to a wrapped one.
    await button(page,'Wrap up').click()
    await page.clock.runFor(1000)
    await slide('Previous wrapper',0)
    await expect(button(page,'Unwrap')).toBeVisible()
    expect(await picture(page)).toBe(wrapped)
    // Back again before it has left. It finishes what it was doing.
    await button(page,'Unwrap').click()
    await page.clock.runFor(1000)
    await go('Next wrapper',1)
    await page.clock.runFor(150)
    await button(page,'Previous wrapper').click()
    await page.clock.runFor(3500)
    await expect(number(page)).toHaveText(id(0))
    await expect(button(page,'Wrap up')).toBeVisible()
  })

  test('Leaving halfway wraps the gum, and turning back halfway works', async ({page}) => {
    const top = await hold(page)
    const shown = await picture(page)
    await page.clock.install()
    await page.clock.pauseAt(await page.evaluate(() => Date.now())+100)
    await button(page,'Unwrap').click()
    await page.clock.runFor(1200)
    const half = await picture(page)
    expect(half).not.toBe(shown)
    await page.clock.runFor(200)
    expect(await picture(page)).not.toBe(half)
    // Back and forth in the middle of the clip.
    await button(page,'Wrap up').click()
    await page.clock.runFor(300)
    await button(page,'Unwrap').click()
    await page.clock.runFor(4000)
    const opened = await picture(page)
    await page.clock.runFor(500)
    expect(await picture(page)).toBe(opened)
    await button(page,'Wrap up').click()
    await page.clock.runFor(1000)
    await page.keyboard.press('Escape')
    await page.clock.runFor(1500)
    await expect(button(page,'Open the game')).toBeVisible()
    await page.clock.resume()
    await page.mouse.click(top.x,top.y)
    await expect(button(page,'Unwrap')).toBeVisible()
  })
})

test('The gum controls fit small screens in every language', async ({page}) => {
  await hold(page)
  for (const [width,height] of [[390,844],[844,390],[320,568],[720,900],[1280,800]]) {
    await page.setViewportSize({width,height})
    for (const [language,label] of [['English','Unwrap'],['Norsk bokmål','Pakk ut'],['Русский','Развернуть']]) {
      await page.locator('#language').click()
      await button(page,language).click()
      await expect(page.locator('#gum-unwrap')).toHaveText(label)
      const covered = await page.evaluate(() => [...document.querySelectorAll('#inspect-tools button:not([hidden]), nav button')]
        .filter(e => e.offsetParent).filter(e => {
          const {x,y,width:w,height:h} = e.getBoundingClientRect()
          return x<0 || x+w>innerWidth || [[x+3,y+h/2],[x+w-3,y+h/2],[x+w/2,y+h/2]].some(([a,b])=>!e.contains(document.elementFromPoint(a,b)))
        }).map(e=>e.id || e.dataset.subject))
      expect(covered,language+' at '+width+'×'+height).toEqual([])
      // Both groups of buttons have at most one row each.
      const rows = await page.evaluate(() => new Set([...document.querySelectorAll('#subjects button')].map(e=>e.getBoundingClientRect().y)).size)
      expect(rows,language+' at '+width+'×'+height).toBe(1)
    }
  }
})
