import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { designs, pickPile, placePile, project } from '../src/pile.js'
import { uncovered } from '../tools/settle-caps.js'

const button = (page, name) => page.getByRole('button', {name, exact:true})
const caps = page => page.locator('canvas')
const size = {width:640,height:400}

test.use({locale:'en',reducedMotion:'reduce',viewport:size,screen:{width:1280,height:800}})

const generator = 'seed => () => { seed = seed*48271%2147483647; return seed/2147483647 }'
const seeded = new Function('return '+generator)()
// Opens the page with a known pile and returns where to click every cap.
async function open(page,seed=11,{width,height}=size) {
  await page.route('**/src/pile.js*',async route => {
    const source = await readFile(new URL('../src/pile.js',import.meta.url),'utf8')
    const body = source.replace('random=Math.random',`random=(${generator})(${seed})`)
    expect(body).not.toBe(source)
    await route.fulfill({contentType:'text/javascript',body})
  })
  await page.goto('/')
  // The caps come last, which takes a while with software rendering on CI.
  await expect(caps(page)).toHaveAttribute('data-caps',/[456]/,{timeout:40000})
  await expect(caps(page)).toHaveAttribute('data-gums',/[34]/,{timeout:40000})
  const pile = pickPile(seeded(seed)), at = placePile(width/height)
  const discs = pile.map(({x,y})=>({x:1000*x,y:1000*y}))
  return pile.map((item,i)=>{
    const spot = uncovered(discs,i)
    // The desk lies about 5 mm below the point the camera looks at.
    const [u,v] = project(at.x+spot.x/1000,at.y+spot.y/1000,item.z-.0055,width/height)
    return {...item,x:(1+u)*width/2,y:(1-v)*height/2}
  })
}
const middle = async page => (await page.screenshot({clip:{x:170,y:90,width:300,height:230}})).toString('base64')
const number = page => page.locator('#cap-number')

test.afterEach(async ({page}) => {
  expect(await page.pageErrors()).toEqual([])
})

test('Every cap in the pile opens up close and returns', async ({page}) => {
  const pile = await open(page)
  const desk = (await page.screenshot({clip:{x:0,y:200,width:260,height:200}})).toString('base64')
  for (const cap of pile) {
    await page.mouse.click(cap.x,cap.y)
    await expect(button(page,'Cap')).toHaveAttribute('aria-pressed','true')
    await expect(number(page)).toHaveText(String(cap.id))
    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
  }
  await expect.poll(async () => (await page.screenshot({clip:{x:0,y:200,width:260,height:200}})).toString('base64')).toBe(desk)
})

// These piles leave places unused in the list of shadows.
for (const count of [4,5]) test(`A pile of ${count} does not shade the cap in the close look`, async ({browser}) => {
  // Loads the page twice.
  test.slow()
  // On a narrow screen the pile lies closest to the middle.
  const phone = {width:412,height:680}
  let seed = 1
  while (pickPile(seeded(seed)).length!==count) seed++
  const look = async shadows => {
    const context = await browser.newContext({viewport:phone,screen:phone})
    const page = await context.newPage()
    if (!shadows) await page.route('**/src/caps.js*',async route => {
      const source = await readFile(new URL('../src/caps.js',import.meta.url),'utf8')
      const body = source.replace('outgoingLight *= mix(.4,1.,capped.x)*capped.y;','')
      expect(body).not.toBe(source)
      await route.fulfill({contentType:'text/javascript',body})
    })
    const top = (await open(page,seed,phone)).at(-1)
    await page.mouse.click(top.x,top.y)
    await expect(number(page)).toHaveText(String(top.id))
    await expect(button(page,'Cap')).toHaveAttribute('aria-pressed','true')
    const picture = await page.screenshot({clip:{x:40,y:180,width:332,height:330}})
    await context.close()
    return picture.toString('base64')
  }
  expect(await look(true)===await look(false)).toBe(true)
})

test('The pile only loads the faces that lie up, small ones on phones', async ({browser}) => {
  for (const [screen,width] of [[{width:390,height:844},256],[{width:1280,height:800},512]]) {
    const context = await browser.newContext({viewport:size,screen})
    const page = await context.newPage(), requests = []
    page.on('request',r=>{ if (r.url().includes('/assets/caps/')) requests.push(r.url().match(/caps\/([\w-]+)/)[1]) })
    const pile = await open(page)
    expect(requests.sort()).toEqual(pile.map(({id,side})=>`${id}-${side}-${width}`).sort())
    await context.close()
  }
})

test('A cap turns over and changes its design, which stays in the pile', async ({page}) => {
  const [first] = (await open(page)).slice(-1)
  await page.mouse.click(first.x,first.y)
  await expect(number(page)).toHaveText(String(first.id))
  const shown = await middle(page)
  await button(page,'Turn over').click()
  await expect.poll(() => middle(page)).not.toBe(shown)
  await button(page,'Turn over').click()
  await expect.poll(() => middle(page)).toBe(shown)

  const next = designs[(designs.indexOf(first.id)+1)%designs.length]
  await button(page,'Next design').click()
  await expect(number(page)).toHaveText(String(next))
  await expect.poll(() => middle(page)).not.toBe(shown)
  await page.keyboard.press('Escape')
  await expect(button(page,'Open the game')).toBeVisible()
  await page.mouse.click(first.x,first.y)
  await expect(number(page)).toHaveText(String(next))
  await button(page,'Previous design').click()
  await expect(number(page)).toHaveText(String(first.id))
  await expect.poll(() => middle(page)).toBe(shown)
})

test('Quick presses add up and only the last design appears', async ({page}) => {
  const [cap] = (await open(page)).slice(-1)
  await page.mouse.click(cap.x,cap.y)
  await expect(number(page)).toHaveText(String(cap.id))
  const seen = []
  await page.exposeFunction('seen',text=>{ seen.push(text) })
  await page.evaluate(() => {
    const output = document.querySelector('#cap-number')
    new MutationObserver(()=>window.seen(output.textContent)).observe(output,{childList:true,characterData:true,subtree:true})
    for (let i=0;i<4;i++) document.querySelector('#cap-next').click()
  })
  const last = String(designs[(designs.indexOf(cap.id)+4)%designs.length])
  await expect(number(page)).toHaveText(last)
  await page.waitForTimeout(400)
  expect(new Set(seen)).toEqual(new Set([last]))
})

test('The number follows a design that arrives after another click', async ({page}) => {
  const cap = (await open(page)).at(-1)
  const after = step => String(designs[(designs.indexOf(cap.id)+step)%designs.length])
  await page.mouse.click(cap.x,cap.y)
  await expect(number(page)).toHaveText(String(cap.id))
  const before = await middle(page)
  let arrive
  const held = new Promise(resolve=>{ arrive = resolve })
  await page.route('**/assets/caps/*-768.webp*',async route => { await held; await route.continue() })
  await button(page,'Next design').click()
  await expect(page.locator('#notice')).toBeVisible()
  await button(page,'Cap').click()
  await expect(page.locator('#notice')).toBeHidden()
  await expect(number(page)).toHaveText(String(cap.id))
  arrive()
  await expect(number(page)).toHaveText(after(1))
  await expect.poll(() => middle(page)).not.toBe(before)
  await button(page,'Next design').click()
  await expect(number(page)).toHaveText(after(2))
})

test('A failed design keeps the old one and can be retried', async ({page}) => {
  const [cap] = (await open(page)).slice(-1)
  await page.mouse.click(cap.x,cap.y)
  await expect(number(page)).toHaveText(String(cap.id))
  const before = await middle(page)
  await page.route('**/assets/caps/*-768.webp*',route=>route.fulfill({body:'broken'}))
  await button(page,'Next design').click()
  await expect(page.locator('#notice')).toHaveText('Could not load the cap. Try again.')
  await expect(number(page)).toHaveText(String(cap.id))
  expect(await middle(page)).toBe(before)
  await page.unroute('**/assets/caps/*-768.webp*')
  await button(page,'Next design').click()
  await expect(number(page)).toHaveText(String(designs[(designs.indexOf(cap.id)+1)%designs.length]))
})

test('The game works without the caps', async ({page}) => {
  await page.route('**/assets/caps/**',route=>route.fulfill({body:'broken'}))
  const warned = page.waitForEvent('console',m=>m.text().startsWith('The caps are unavailable'))
  await page.goto('/')
  await warned
  await button(page,'Inspect the console').click()
  await expect(button(page,'Box')).toBeVisible()
  await expect(button(page,'Cap')).toBeHidden()
  await page.keyboard.press('Escape')
  await button(page,'Open the game').click()
  await expect(button(page,'Game A (игра А)')).toBeVisible()
})

test('Console, box and cap replace each other and free their video memory', async ({page}) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    const {createTexture,deleteTexture} = gl
    window.textures = new Set()
    gl.createTexture = function() {
      const texture = createTexture.call(this)
      window.textures.add(texture)
      return texture
    }
    gl.deleteTexture = function(texture) {
      window.textures.delete(texture)
      deleteTexture.call(this,texture)
    }
  })
  const textures = () => page.evaluate(() => window.textures.size)
  const [cap] = (await open(page)).slice(-1)
  await page.waitForTimeout(300)
  const before = await textures()
  // What the box needs by itself, including the bones of its lid.
  await page.mouse.click(115,75)
  await expect(button(page,'Open the box')).toBeVisible()
  await page.waitForTimeout(300)
  const boxed = await textures()
  expect(boxed).toBeGreaterThan(before)
  await page.keyboard.press('Escape')
  await expect.poll(textures).toBe(before)
  for (let i=0;i<2;i++) {
    await page.mouse.click(cap.x,cap.y)
    await expect(button(page,'Turn over')).toBeVisible()
    await expect.poll(textures).toBe(before+2)
    const shown = await middle(page)
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
    await expect(button(page,'Turn over')).toBeHidden()
    // Nothing of the cap remains.
    await expect.poll(textures).toBe(boxed)
    await expect.poll(() => middle(page)).not.toBe(shown)
    await button(page,'Open the box').click()
    await button(page,'Cap').click()
    await expect(button(page,'Turn over')).toBeVisible()
    await expect.poll(textures).toBe(before+2)
    await expect.poll(() => middle(page)).toBe(shown)
    await button(page,'Console').click()
    await expect(button(page,'Turn over')).toBeHidden()
    await expect.poll(() => middle(page)).not.toBe(shown)
    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
    await expect.poll(textures).toBe(before)
  }
})

test.describe('With motion', () => {
  test.use({reducedMotion:'no-preference'})
  // The desk keeps moving, so a slow machine has less time for loading.
  test.slow()

  // Opens the box and its lid, then stops the clock.
  async function openLid(page) {
    await page.clock.install()
    await open(page)
    await page.mouse.click(115,75)
    await expect(button(page,'Open the box')).toBeVisible()
    await button(page,'Open the box').click()
    await expect(button(page,'Close the box')).toBeVisible()
    await page.clock.pauseAt(await page.evaluate(() => Date.now())+3000)
  }
  // Loading needs a few timers. Stop as soon as the exchange begins.
  const select = async (page,name) => {
    await button(page,name).click()
    await expect(async () => {
      await page.clock.runFor(20)
      await expect(button(page,name)).toHaveAttribute('aria-pressed','true',{timeout:50})
    }).toPass({intervals:[20]})
  }

  test('An open box that stays after all can still be closed', async ({page}) => {
    await openLid(page)
    await select(page,'Cap')
    await expect(page.locator('#cap-flip')).toBeDisabled()
    await select(page,'Box')
    await page.clock.runFor(1000)
    await expect(button(page,'Close the box')).toBeEnabled()
    const wide = await middle(page)
    await button(page,'Close the box').click()
    await page.clock.runFor(2000)
    await expect(button(page,'Open the box')).toBeEnabled()
    expect(await middle(page)).not.toBe(wide)
  })

  test('The buttons wait until the box or the cap has arrived', async ({page}) => {
    await openLid(page)
    await select(page,'Cap')
    for (const id of ['cap-previous','cap-next','cap-flip']) await expect(page.locator('#'+id)).toBeDisabled()
    await page.clock.runFor(1000)
    await expect(page.locator('#cap-flip')).toBeEnabled()
    await select(page,'Box')
    await expect(button(page,'Open the box')).toBeDisabled()
    await page.clock.runFor(1000)
    await expect(button(page,'Open the box')).toBeEnabled()
    const shut = await middle(page)
    await button(page,'Open the box').click()
    await page.clock.runFor(2000)
    await expect(button(page,'Close the box')).toBeVisible()
    expect(await middle(page)).not.toBe(shut)
  })

  test('Changing your mind while things trade places leaves the latest one', async ({page}) => {
    const [cap] = (await open(page)).slice(-1)
    await page.mouse.click(cap.x,cap.y)
    await expect(button(page,'Turn over')).toBeVisible()
    await page.waitForTimeout(200)
    const shown = await middle(page)
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
    await button(page,'Cap').click()
    await expect(button(page,'Turn over')).toBeVisible()
    await expect.poll(() => middle(page)).toBe(shown)
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
    await button(page,'Console').click()
    await page.waitForTimeout(1200)
    expect(await middle(page)).not.toBe(shown)
    await button(page,'Cap').click()
    await expect(button(page,'Turn over')).toBeVisible()
    await expect.poll(() => middle(page)).toBe(shown)
    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
  })
})

test('The cap controls fit small screens in every language', async ({page}) => {
  const [cap] = (await open(page)).slice(-1)
  await page.mouse.click(cap.x,cap.y)
  await expect(page.locator('#cap-tools')).toBeVisible()
  for (const [width,height] of [[390,844],[844,390],[320,568],[720,900],[1280,800]]) {
    await page.setViewportSize({width,height})
    for (const [language,label] of [['English','Turn over'],['Norsk bokmål','Snu brikken'],['Русский','Перевернуть']]) {
      await page.locator('#language').click()
      await button(page,language).click()
      await expect(page.locator('#cap-flip')).toHaveText(label)
      const covered = await page.evaluate(() => [...document.querySelectorAll('#inspect-tools button:not([hidden]), nav button')]
        .filter(e => e.offsetParent).filter(e => {
          const {x,y,width:w,height:h} = e.getBoundingClientRect()
          return [[x+3,y+h/2],[x+w-3,y+h/2],[x+w/2,y+h/2]].some(([a,b])=>!e.contains(document.elementFromPoint(a,b)))
        }).map(e=>e.id || e.dataset.subject))
      expect(covered,language+' at '+width+'×'+height).toEqual([])
    }
  }
})
