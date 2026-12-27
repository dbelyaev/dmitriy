import { test, expect } from '@playwright/test'
import { modelKeys } from '../tests/model-keys.js'

const button = (page, name) => page.getByRole('button', {name, exact:true})

// An installed clock still follows real time. Freeze it so the start grid
// cannot run out while a slow machine works through the next steps.
const freezeClock = async page => page.clock.pauseAt(await page.evaluate(() => Date.now())+1000)

test.afterEach(async ({page}) => {
  expect(await page.pageErrors()).toEqual([])
  const errors = (await page.consoleMessages()).filter(message=>message.type()==='error')
  expect(errors.map(message=>message.text())).toEqual([])
})

test('WebGL draws the tabletop and the device opens when clicked', async ({page}) => {
  await page.goto('/')
  const approach = button(page,'Нажмите на игру')
  await expect(approach).toBeVisible()
  const canvas = page.locator('canvas')
  await expect.poll(() => canvas.evaluate(element => {
    const gl = element.getContext('webgl2')
    return !!gl && !gl.isContextLost() && !!gl.getParameter(gl.CURRENT_PROGRAM)
  })).toBe(true)

  // Click the model itself to exercise raycasting, then return to the desk.
  await canvas.click()
  await expect(button(page,'Игра А')).toBeVisible()
  await button(page,'Назад').click()
  await expect(approach).toBeVisible()
})

test('F shows and hides the frame rate', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#loading')).toBeHidden()
  const fps = page.locator('#fps')
  await expect(fps).toBeHidden()
  // The camera sways over the table, so frames keep coming.
  await page.keyboard.press('f')
  await expect(fps).toHaveText(/^[1-9]\d* FPS$/)
  await page.keyboard.press('Control+f')
  await expect(fps).toBeVisible()
  await page.keyboard.press('f')
  await expect(fps).toBeHidden()
})

test.describe('Touch-enabled browser', () => {
  test.use({hasTouch:true, reducedMotion:'reduce'})

  test('Inspection turns and zooms the device, then Escape restores the desk', async ({page}) => {
    await page.setViewportSize({width:900,height:600})
    await page.goto('/')
    const inspect = button(page,'Осмотреть приставку')
    await inspect.click()
    await expect(page.locator('#inspect-hint')).toBeVisible()
    await expect(button(page,'Назад')).toBeHidden()
    await expect(button(page,'Нажмите на игру')).toBeHidden()

    // Sample only the stationary model, excluding the controls and hints.
    const centre = () => page.screenshot({clip:{x:300,y:200,width:300,height:200}})
    const front = await centre()
    await page.mouse.move(250,300)
    await page.mouse.down()
    await page.mouse.move(640,300) // Half a turn at this viewport size.
    await page.mouse.up()
    await expect.poll(async () => (await centre()).equals(front)).toBe(false)
    const rear = await centre()
    await page.mouse.wheel(0,-200)
    await expect.poll(async () => (await centre()).equals(rear)).toBe(false)

    await page.keyboard.press('Escape')
    await expect(button(page,'Нажмите на игру')).toBeVisible()
    await expect(inspect).toHaveAttribute('aria-pressed','false')
    await page.locator('canvas').click()
    await expect(button(page,'Игра А')).toBeVisible()
  })

  test('The nearer side looks taller when inspecting from either direction', async ({page}) => {
    await page.setViewportSize({width:900,height:600})
    await page.goto('/')
    await button(page,'Осмотреть приставку').click()
    await expect(page.locator('#inspect-hint')).toBeVisible()
    const [[leftNear,rightFar],[leftFar,rightNear]] = await page.locator('canvas').evaluate(async canvas => {
      // Rotate and read alpha in the same frame, before WebGL clears its buffer.
      const gl = canvas.getContext('webgl2')
      const {width,height} = canvas
      const column = new Uint8Array(4*height)
      function span(x) {
        gl.readPixels(x,0,1,height,gl.RGBA,gl.UNSIGNED_BYTE,column)
        let count = 0
        for (let i=3;i<column.length;i+=4) if (column[i]) count++
        return count
      }
      async function turn(key,steps) {
        for (let i=0;i<steps;i++) canvas.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))
        await new Promise(requestAnimationFrame)
        return [span(width/2-height*.18),span(width/2+height*.18)]
      }
      return [await turn('ArrowRight',3),await turn('ArrowLeft',6)]
    })
    expect(leftNear).toBeGreaterThan(rightFar*1.05)
    expect(rightNear).toBeGreaterThan(leftFar*1.05)
  })

  for (const lifted of ['first','second']) {
    test(`Pinch zoom switches to rotation after lifting the ${lifted} finger`, async ({page,browserName}) => {
      test.skip(browserName!=='chromium','Simultaneous contacts use the Chrome DevTools Protocol')
      await page.setViewportSize({width:900,height:600})
      await page.goto('/')
      await button(page,'Осмотреть приставку').tap()
      await expect(page.locator('#inspect-hint')).toBeVisible()

      const session = await page.context().newCDPSession(page)
      const touch = (type,...touchPoints) => session.send('Input.dispatchTouchEvent',{type,touchPoints})
      const left = {id:1,x:300,y:300}
      const right = {id:2,x:600,y:300}
      // At this size the case covers the left margin only when zoomed in.
      const margin = () => page.screenshot({clip:{x:60,y:290,width:20,height:20}})
      const background = await margin()
      const showsBackground = async () => (await margin()).equals(background)
      await touch('touchStart',{...left,x:350},{...right,x:550})
      await touch('touchMove',left,right)
      await expect.poll(showsBackground).toBe(false)

      // Keep the other contact down and drag it outwards by a quarter turn.
      // A stuck pinch would zoom in further instead of exposing the background.
      const [up,held,dx] = lifted==='first' ? [left,right,195] : [right,left,-195]
      await touch('touchEnd',up)
      expect(await showsBackground()).toBe(false)
      await touch('touchMove',{...held,x:held.x+dx})
      await expect.poll(showsBackground).toBe(true)
      await touch('touchEnd')
    })
  }

  test('Toggling inspection resumes the race and restores the game Back button', async ({page}) => {
    await page.clock.install()
    await page.goto('/')
    await button(page,'Нажмите на игру').tap()
    await button(page,'Игра Б').tap()
    await freezeClock(page)
    await button(page,'Запуск').tap()
    const status = page.locator('#status')
    await expect(status).toHaveText('На старт!')
    const inspect = button(page,'Осмотреть приставку')
    const back = button(page,'Назад')
    await expect(back).toBeVisible()
    await inspect.tap()
    await page.clock.runFor(100)
    await expect(page.locator('#inspect-hint')).toBeVisible()
    await expect(back).toBeHidden()
    await expect(button(page,'Игра Б')).toBeHidden()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('+')
    await page.clock.fastForward(7000)
    await inspect.tap()
    await page.clock.runFor(100)
    await expect(back).toBeVisible()
    await expect(status).toBeVisible()
    await expect(status).toHaveText('На старт!')
    await page.clock.fastForward(3300)
    await expect(status).toHaveText('Внимание!')
    await button(page,'Время').tap()
    await expect(status).toContainText('«Время»')
    await back.tap()
    await page.clock.runFor(100)
    await expect(button(page,'Нажмите на игру')).toBeVisible()
    await expect(back).toBeHidden()
  })

  test('Mouse, touch and keyboard can start a race and steer past a barrier', async ({page}) => {
    // Keep normal randomness during WebGL setup. In game A a roll of 0.9
    // blocks both outside lanes, so only one move from the right scores.
    await page.addInitScript(() => {
      const random = Math.random
      Math.random = () => window.waveRoll ?? random()
    })
    await page.goto('/')
    await button(page,'Нажмите на игру').click()
    await button(page,'Игра А').click()
    await button(page,'Скорость').tap()
    const status = page.locator('#status')
    await expect(status).toContainText('Игра А · скорость 2')

    await page.evaluate(() => { window.waveRoll = 0.9 })
    await page.keyboard.down('Space')
    await expect(status).toContainText('Рекорд игры А')
    await page.keyboard.up('Space')
    await expect(status).toHaveText('На старт!')
    await page.getByRole('button',{name:/Влево/}).tap()
    await expect.poll(() => page.evaluate(() => Number(localStorage.getItem('im23.best.a'))))
      .toBeGreaterThan(0)
  })

  test('Keys stay aligned and keyboard focus follows the camera across layouts', async ({page}) => {
    await page.goto('/')
    const approach = button(page,'Нажмите на игру')
    await expect(approach).toBeVisible()
    await approach.press('Enter')
    await expect(button(page,'Игра А')).toBeFocused()
    await expect(page.getByRole('group',{name:'Кнопки на корпусе',exact:true})).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(button(page,'Игра Б')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#status')).toContainText('Игра Б')
    await page.keyboard.press('c') // Clock editing exposes the two adjustment keys.
    await expect(button(page,'Добавить минуту')).toBeVisible()

    for (const [width,height] of [[1280,800],[390,844],[844,390]]) {
      await page.setViewportSize({width,height})
      // Browser fieldset styles must not move or inset the key overlay.
      const keypad = page.locator('#keypad')
      expect(await keypad.boundingBox()).toEqual(await page.locator('canvas').boundingBox())
      expect(await keypad.evaluate(el => el.offsetWidth-el.clientWidth)).toBe(0)
      // The overhead view fits 119 × 86 mm. Hit-test each GLB pivot against
      // the actual page, including anything that could cover a button.
      await expect.poll(() => page.evaluate(keys => {
        const scale = Math.min(innerWidth/0.119,innerHeight/0.086)
        return keys.filter(({id,x,y}) => {
          const hit = document.elementFromPoint(innerWidth/2+x*scale,innerHeight/2-y*scale)
          return hit?.dataset.key !== id
        }).map(key=>key.id)
      }, modelKeys), {message:'Misaligned keys at '+width+'×'+height}).toEqual([])
      await expect(page.locator('#status')).toBeInViewport({ratio:1})
      await expect(button(page,'Назад')).toBeInViewport({ratio:1})
    }
    await page.keyboard.press('Escape')
    await expect(approach).toBeFocused()
  })
})

test.describe('Console finishes', () => {
  test.use({reducedMotion:'reduce',hasTouch:true})

  test('All finishes change the device in place and reload keeps the last one', async ({page}) => {
    const requests = []
    page.on('request',r=>{ if (r.url().includes('/avtoslalom.glb')) requests.push(r.url()) })
    await page.setViewportSize({width:390,height:844})
    await page.goto('/')
    const palette = button(page,'Оформление')
    const choices = page.locator('#choices button')
    const selected = page.locator('#choices [aria-pressed=true]')
    await expect(selected).toHaveAttribute('data-variation','original-light-grey')
    await button(page,'Нажмите на игру').tap()
    await button(page,'Игра Б').tap()
    const front = () => page.screenshot({clip:{x:10,y:310,width:370,height:224}})
    const images = new Set()
    for (let i=0;i<8;i++) {
      await palette.tap()
      await expect(selected).toBeFocused()
      const choice = choices.nth(i)
      await expect(choice).toBeInViewport({ratio:1})
      await choice.tap()
      await expect(choice).toHaveAttribute('aria-pressed','true')
      await expect(page.locator('#status')).toContainText('Игра Б · скорость 1')
      images.add((await front()).toString('base64'))
    }
    expect(images.size).toBe(8)
    expect(requests).toHaveLength(1)
    await page.reload()
    await expect(selected).toHaveAttribute('data-variation','autoslalom-rally-red')
    await page.evaluate(() => localStorage.setItem('im23.finish','unknown'))
    await page.reload()
    await expect(selected).toHaveAttribute('data-variation','original-light-grey')
  })

  test('Selection pauses the start grid and Escape leaves inspection active', async ({page}) => {
    await page.clock.install()
    await page.goto('/')
    const palette = button(page,'Оформление')
    await button(page,'Нажмите на игру').click()
    await button(page,'Игра А').click()
    await freezeClock(page)
    await button(page,'Запуск').click()
    await palette.click()
    await page.clock.fastForward(7000)
    await button(page,'Золото').press('Enter')
    await expect(page.locator('#status')).toHaveText('На старт!')
    await page.clock.fastForward(3300)
    await expect(page.locator('#status')).toHaveText('Внимание!')
    await button(page,'Осмотреть приставку').click()
    await page.clock.runFor(100)
    await expect(page.locator('#inspect-hint')).toBeVisible()
    await palette.press('Enter')
    await expect(page.locator('#choices [data-variation="gold"]')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#finishes')).toBeHidden()
    await expect(page.locator('#inspect-hint')).toBeVisible()
  })
})

test.describe('Box on the table', () => {
  test.use({locale:'en',reducedMotion:'reduce'})
  const box = page => page.locator('canvas')
  const chosen = page => page.locator('#boxes [aria-pressed=true]')
  const choose = async (page,name) => {
    await button(page,'Appearance').click()
    await button(page,name).click()
  }

  test('Every box and no box switch in place and survive a reload', async ({page}) => {
    const requests = []
    page.on('request',r=>{ if (/\/box-[\w-]+\.glb/.test(r.url())) requests.push(r.url().match(/box-([\w-]+)\.glb/)[1]) })
    await page.setViewportSize({width:900,height:600})
    await page.goto('/')
    const corner = async () => (await page.screenshot({clip:{x:0,y:0,width:260,height:140}})).toString('base64')
    const images = new Set()
    await expect(box(page)).toHaveAttribute('data-box','elektroniks-used')
    images.add(await corner())
    for (const [name,kind] of [['Cartoon, new','elektroniks-new'],['Red, used','used']]) {
      await choose(page,name)
      await expect(box(page)).toHaveAttribute('data-box',kind)
      images.add(await corner())
    }
    await choose(page,'Red, new')
    await expect(page.locator('#finishes')).toBeHidden()
    await expect(box(page)).toHaveAttribute('data-box','new')
    images.add(await corner())
    await page.reload()
    await expect(box(page)).toHaveAttribute('data-box','new')
    await expect(chosen(page)).toHaveAttribute('data-variation','new')
    expect(requests).toEqual(['elektroniks-used','elektroniks-new','used','new','new'])
    await choose(page,'No box')
    await expect(box(page)).toHaveAttribute('data-box','none')
    images.add(await corner())
    expect(images.size).toBe(5)
    await page.reload()
    await expect(box(page)).toHaveAttribute('data-box','none')
    await page.waitForLoadState('networkidle')
    expect(requests).toHaveLength(5)
  })

  test('The latest choice wins while a slower box is loading', async ({page}) => {
    let release
    const held = new Promise(resolve => { release = resolve })
    await page.route('**/box-new.glb*',async route => { await held; await route.continue() })
    await page.goto('/')
    await expect(box(page)).toHaveAttribute('data-box','elektroniks-used')
    await choose(page,'Red, new')
    await expect(page.locator('#boxes')).toHaveAttribute('aria-busy','true')
    await button(page,'No box').click()
    await expect(page.locator('#finishes')).toBeHidden()
    const response = page.waitForResponse('**/box-new.glb*')
    release()
    await (await response).finished()
    await page.waitForTimeout(500)
    await expect(box(page)).toHaveAttribute('data-box','none')
    await expect(chosen(page)).toHaveAttribute('data-variation','none')
  })

  test('A box that fails to load leaves the game playable and can be retried', async ({page}) => {
    await page.route('**/box-elektroniks-used.glb*',route=>route.fulfill({body:'broken'}))
    await page.goto('/')
    await expect(box(page)).toHaveAttribute('data-box','none')
    await choose(page,'Cartoon, used')
    await expect(page.locator('#box-error')).toBeVisible()
    await expect(chosen(page)).toHaveAttribute('data-variation','none')
    await page.unroute('**/box-elektroniks-used.glb*')
    await button(page,'Cartoon, used').click()
    await expect(box(page)).toHaveAttribute('data-box','elektroniks-used')
    await expect(page.locator('#finishes')).toBeHidden()
    await button(page,'Open the game').click()
    await button(page,'Game A (игра А)').click()
    await expect(page.locator('#status')).toContainText('speed 1')
  })

  test('An outdated choice does not hide the failure of the latest one', async ({page}) => {
    let release
    const held = new Promise(resolve => { release = resolve })
    await page.addInitScript(() => localStorage.setItem('im23.box','none'))
    await page.route('**/box-used.glb*',async route => { await held; await route.continue() })
    await page.route('**/box-new.glb*',route=>route.fulfill({body:'broken'}))
    await page.goto('/')
    await button(page,'Appearance').click()
    await button(page,'Red, used').click()
    await button(page,'Red, new').click()
    await expect(page.locator('#box-error')).toBeVisible()
    const response = page.waitForResponse('**/box-used.glb*')
    release()
    await (await response).finished()
    await page.waitForTimeout(500)
    await expect(page.locator('#box-error')).toBeVisible()
    await expect(chosen(page)).toHaveAttribute('data-variation','none')
  })

  test('Every choice can be reached on small screens', async ({page}) => {
    await page.goto('/')
    for (const [width,height] of [[390,844],[844,390],[320,568],[1280,800]]) {
      await page.setViewportSize({width,height})
      await button(page,'Appearance').click()
      await expect(page.locator('#finishes')).toBeInViewport({ratio:1})
      for (const name of ['Light grey','Rally','Cartoon, used','Red, new','No box']) {
        await button(page,name).scrollIntoViewIfNeeded()
        // Scrolling stops on whole pixels and can clip a fraction of one.
        await expect(button(page,name)).toBeInViewport({ratio:.98})
      }
      const overflow = await page.locator('#finishes').evaluate(e=>e.scrollWidth-e.clientWidth)
      expect(overflow).toBe(0)
      await page.keyboard.press('Escape')
    }
  })
})

test.describe('Close look at the box', () => {
  // A small window keeps software rendering quick on CI runners.
  test.use({locale:'en',reducedMotion:'reduce',viewport:{width:640,height:400},screen:{width:1280,height:800}})
  const ready = page => expect(page.locator('canvas')).toHaveAttribute('data-box',/used|new/)
  const onDesk = {x:115,y:75}
  const loads = page => {
    const list = []
    page.on('request',r=>{ if (/\/carton-[\w-]+\.(glb|webp)/.test(r.url())) list.push(r.url().match(/carton-([\w-]+\.\w+)/)[1]) })
    return list
  }
  // Keeps a download waiting until the returned function lets it through.
  const hold = async (page,url) => {
    let release
    const held = new Promise(resolve => { release = resolve })
    await page.route(url,async route => { await held; await route.continue() })
    return async () => {
      const response = page.waitForResponse(url)
      release()
      await (await response).finished()
      await page.waitForTimeout(500)
    }
  }
  const middle = async page => (await page.screenshot({clip:{x:150,y:90,width:350,height:220}})).toString('base64')

  test('Clicking the box opens the close look, dragging it only turns the camera', async ({page}) => {
    const requests = loads(page)
    await page.goto('/')
    await ready(page)
    await page.mouse.move(onDesk.x,onDesk.y)
    await page.mouse.down()
    await page.mouse.move(onDesk.x+60,onDesk.y)
    await page.mouse.move(onDesk.x,onDesk.y)
    await page.mouse.up()
    await expect(button(page,'Open the game')).toBeVisible()
    expect(requests).toEqual([])

    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(button(page,'Box')).toHaveAttribute('aria-pressed','true')
    expect(requests.sort()).toEqual(['elektroniks-used-2048.webp','used.glb'])
    const shut = await middle(page)
    await button(page,'Open the box').click()
    await expect(button(page,'Close the box')).toBeVisible()
    await expect.poll(() => middle(page)).not.toBe(shut)
    await button(page,'Close the box').click()
    await expect.poll(() => middle(page)).toBe(shut)

    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
    await expect(page.locator('#inspect-tools')).toBeHidden()
    await page.locator('canvas').click()
    await expect(button(page,'Game A (игра А)')).toBeVisible()
  })

  test('The keyboard reaches the box from a paused race and Escape resumes it', async ({page}) => {
    await page.clock.install()
    await page.goto('/')
    await ready(page)
    await button(page,'Open the game').click()
    await button(page,'Game A (игра А)').click()
    await freezeClock(page)
    await button(page,'Start (ЗАПУСК)').click()
    await button(page,'Inspect the console').press('Enter')
    await page.clock.runFor(100)
    await expect(button(page,'Console')).toHaveAttribute('aria-pressed','true')
    await expect(button(page,'Open the box')).toBeHidden()
    await button(page,'Box').press('Enter')
    await expect(async () => {
      await page.clock.runFor(100)
      await expect(button(page,'Open the box')).toBeVisible({timeout:100})
    }).toPass()
    await expect(button(page,'Box')).toBeFocused()
    // The caps arrive in their own time and add a button in between.
    await page.locator('#open-box').focus()
    await expect(button(page,'Open the box')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(button(page,'Close the box')).toBeFocused()
    await page.clock.fastForward(7000)
    await page.keyboard.press('Escape')
    await page.clock.runFor(100)
    await expect(button(page,'Back')).toBeVisible()
    await expect(button(page,'Inspect the console')).toBeFocused()
    await expect(page.locator('#status')).toHaveText('On your marks!')
    await page.clock.fastForward(3300)
    await expect(page.locator('#status')).toHaveText('Get set!')
  })

  test('Another choice replaces the inspected box and no box leaves the console', async ({page}) => {
    const requests = loads(page)
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(button(page,'Open the box')).toBeVisible()
    const used = await middle(page)
    await button(page,'Appearance').click()
    await button(page,'Red, new').click()
    // The box downloads after the dialog closes.
    await expect(page.locator('#finishes')).toBeHidden()
    await expect(page.locator('#notice')).toBeHidden()
    await expect.poll(() => middle(page)).not.toBe(used)
    expect(requests).toContain('new.glb')
    await button(page,'Appearance').click()
    await button(page,'No box').click()
    await expect(button(page,'Box')).toBeHidden()
    await expect(button(page,'Console')).toHaveAttribute('aria-pressed','true')
    await expect(button(page,'Open the box')).toBeHidden()
    await expect(page.locator('#inspect-hint')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(button(page,'Open the game')).toBeVisible()
  })

  test('Returning to the console cancels a loading box, and another click brings it back', async ({page}) => {
    const release = await hold(page,'**/carton-used.glb*')
    await page.goto('/')
    await ready(page)
    await button(page,'Inspect the console').click()
    await button(page,'Box').click()
    await expect(page.locator('#notice')).toHaveText('Loading the box…')
    await button(page,'Console').click()
    await expect(page.locator('#notice')).toBeHidden()
    await release()
    await expect(button(page,'Console')).toHaveAttribute('aria-pressed','true')
    await expect(button(page,'Open the box')).toBeHidden()
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
  })

  test('A box asked for again during its download still appears', async ({page}) => {
    const release = await hold(page,'**/carton-used.glb*')
    await page.goto('/')
    await ready(page)
    await button(page,'Inspect the console').click()
    for (const name of ['Box','Console','Box']) await button(page,name).click()
    await expect(page.locator('#notice')).toHaveText('Loading the box…')
    await release()
    await expect(button(page,'Open the box')).toBeVisible()
    await expect(page.locator('#notice')).toBeHidden()
  })

  test('Removing a loading box from the table does not open it', async ({page}) => {
    const release = await hold(page,'**/carton-used.glb*')
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(page.locator('#notice')).toHaveText('Loading the box…')
    await button(page,'Appearance').click()
    await button(page,'No box').click()
    await expect(page.locator('#notice')).toBeHidden()
    await release()
    await expect(button(page,'Open the game')).toBeVisible()
    await expect(page.locator('#inspect-tools')).toBeHidden()
  })

  test('The box can be selected when it arrives during inspection', async ({page}) => {
    const release = await hold(page,'**/box-elektroniks-used.glb*')
    await page.goto('/')
    await button(page,'Inspect the console').click()
    await expect(page.locator('#inspect-hint')).toBeVisible()
    await expect(page.locator('#subjects')).toBeHidden()
    await release()
    await button(page,'Box').click()
    await expect(button(page,'Open the box')).toBeVisible()
  })

  test('Going back to the inspected box cancels its replacement', async ({page}) => {
    const release = await hold(page,'**/carton-new.glb*')
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(button(page,'Open the box')).toBeVisible()
    const used = await middle(page)
    for (const name of ['Red, new','Cartoon, used']) {
      await button(page,'Appearance').click()
      await button(page,name).click()
      await expect(page.locator('#finishes')).toBeHidden()
    }
    await release()
    await expect(page.locator('#notice')).toBeHidden()
    expect(await middle(page)).toBe(used)
  })

  test.describe('With motion', () => {
    test.use({reducedMotion:'no-preference'})

    // Jump between the frames that matter instead of drawing them all.
    const inspectBox = async page => {
      await page.clock.install()
      await page.goto('/')
      await ready(page)
      await freezeClock(page)
      // The box fades in over a few frames, however long each one takes.
      for (let i=0;i<8;i++) await page.clock.runFor(50)
      await page.mouse.click(onDesk.x,onDesk.y)
      await expect(async () => {
        await page.clock.fastForward(1100)
        await expect(button(page,'Open the box')).toBeVisible({timeout:100})
      }).toPass()
    }
    // Decodes pictures inside of the page and measures their pixels.
    const compare = (page,measure,...pictures) => page.evaluate(async ([kind,texts]) => {
      const pixels = await Promise.all(texts.map(async text => {
        const bytes = Uint8Array.from(atob(text),c=>c.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes]))
        const context = new OffscreenCanvas(image.width,image.height).getContext('2d')
        context.drawImage(image,0,0)
        return context.getImageData(0,0,image.width,image.height).data
      }))
      if (kind==='difference') {
        const [a,b] = pixels
        return a.reduce((sum,value,k)=>sum+Math.abs(value-b[k]),0)/a.length
      }
      // The share of bare board without any print.
      const [data] = pixels
      let count = 0
      for (let k=0;k<data.length;k+=4) {
        const [r,g,b] = data.subarray(k,k+3)
        if (r>110 && r-g<40 && g>b) count++
      }
      return count/(data.length/4)
    },[measure,pictures])

    test('The box lands exactly where it rests on the table', async ({page}) => {
      await inspectBox(page)
      await page.locator('#inspect').click()
      const corner = async () => (await page.screenshot({clip:{x:0,y:0,width:235,height:115}})).toString('base64')
      // The return takes a second. Compare its end with the resting box.
      await page.clock.fastForward(985)
      await expect(button(page,'Open the game')).toBeHidden()
      const landing = await corner()
      await page.clock.fastForward(60)
      await expect(button(page,'Open the game')).toBeVisible()
      // The artwork has another resolution. A box in the wrong place gives about 20.
      expect(await compare(page,'difference',landing,await corner())).toBeLessThan(3)
    })

    test('The box on the table fades out together with the desk', async ({page}) => {
      await page.clock.install()
      await page.addInitScript(() => sessionStorage.box && localStorage.setItem('im23.box',sessionStorage.box))
      const halfway = async kind => {
        await page.evaluate(name => { sessionStorage.box = name },kind)
        await page.clock.resume()
        await page.reload()
        await expect(page.locator('canvas')).toHaveAttribute('data-box',kind)
        await freezeClock(page)
        for (let i=0;i<8;i++) await page.clock.runFor(50)
        await page.locator('#inspect').click()
        // The desk has just gone, but the camera is still on its way.
        await page.clock.runFor(20)
        await page.clock.fastForward(380)
        await page.clock.runFor(20)
        return (await page.screenshot({clip:{x:0,y:0,width:235,height:115}})).toString('base64')
      }
      await page.goto('/')
      const empty = await halfway('none')
      // Frame timing alone makes a difference of about 2, a floating box over 10.
      expect(await compare(page,'difference',empty,await halfway('used'))).toBeLessThan(5)
    })

    test('The lid opens again and again when a frame began before the click', async ({page}) => {
      // Bare board stands out from the red print, but not from the white one.
      await page.addInitScript(() => localStorage.setItem('im23.box','used'))
      await inspectBox(page)
      // Frame timestamps can be older than the input handled just before them.
      await page.evaluate(() => {
        const request = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = callback => request(now => callback(now-40))
      })
      const toggle = async name => {
        await button(page,name).click()
        await page.clock.runFor(20)
        await page.clock.fastForward(2000)
        await page.clock.runFor(20)
      }
      // The inside of an open box adds bare board to the picture.
      const board = async () => compare(page,'board',await middle(page))
      const shut = await board()
      for (let i=0;i<2;i++) {
        await toggle('Open the box')
        expect(await board()).toBeGreaterThan(shut+.05)
        await toggle('Close the box')
        expect(await board()).toBeCloseTo(shut,2)
      }
    })
  })

  test('Every visit to the box gives its video memory back', async ({page}) => {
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
    await page.goto('/')
    await ready(page)
    // The caps and then the gums bring their own pictures. Count once the last of them are in.
    await expect(page.locator('canvas')).toHaveAttribute('data-gums',/[34]/,{timeout:40000})
    await page.waitForTimeout(300)
    const before = await textures()
    for (let i=0;i<2;i++) {
      await page.mouse.click(onDesk.x,onDesk.y)
      await button(page,'Open the box').click()
      await expect.poll(textures).toBeGreaterThan(before)
      await page.keyboard.press('Escape')
      await expect(button(page,'Open the game')).toBeVisible()
      await expect.poll(textures).toBe(before)
      // Nothing may return with the following frames.
      await page.waitForTimeout(300)
      expect(await textures()).toBe(before)
    }
  })

  test('A failed download stays on the desk and a second click retries', async ({page}) => {
    await page.route('**/carton-used.glb*',route=>route.fulfill({body:'broken'}))
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(page.locator('#notice')).toHaveText('Could not load the box. Try again.')
    await expect(page.locator('#inspect-tools')).toBeHidden()
    await page.unroute('**/carton-used.glb*')
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(button(page,'Open the box')).toBeVisible()
  })

  test('Opening the game while the box loads is not interrupted', async ({page}) => {
    let release
    const held = new Promise(resolve => { release = resolve })
    await page.route('**/carton-used.glb*',async route => { await held; await route.continue() })
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(page.locator('#notice')).toHaveText('Loading the box…')
    await page.keyboard.press('Enter')
    await expect(button(page,'Game A (игра А)')).toBeVisible()
    const response = page.waitForResponse('**/carton-used.glb*')
    release()
    await (await response).finished()
    await page.waitForTimeout(500)
    await expect(button(page,'Game A (игра А)')).toBeVisible()
    await expect(page.locator('#inspect-tools')).toBeHidden()
    await page.keyboard.press('Escape')
    // The desk takes no clicks until the camera is back.
    await expect(button(page,'Open the game')).toBeVisible()
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(button(page,'Open the box')).toBeVisible()
  })

  test('The controls fit small screens in every language', async ({page}) => {
    await page.goto('/')
    await ready(page)
    await page.mouse.click(onDesk.x,onDesk.y)
    await expect(page.locator('#open-box')).toBeVisible()
    for (const [width,height] of [[390,844],[844,390],[320,568],[720,900],[1280,800]]) {
      await page.setViewportSize({width,height})
      for (const [language,label] of [['English','Open the box'],['Norsk bokmål','Åpne esken'],['Русский','Открыть коробку']]) {
        await page.locator('#language').click()
        await button(page,language).click()
        await expect(page.locator('#open-box')).toHaveText(label)
        const covered = await page.evaluate(() => [...document.querySelectorAll('#inspect-tools button, nav button')].filter(e => e.offsetParent).filter(e => {
          const {x,y,width:w,height:h} = e.getBoundingClientRect()
          return [[x+3,y+h/2],[x+w-3,y+h/2],[x+w/2,y+h/2]].some(([a,b])=>!e.contains(document.elementFromPoint(a,b)))
        }).map(e=>e.id || e.dataset.subject))
        expect(covered,language+' at '+width+'×'+height).toEqual([])
      }
    }
  })
})

test('The alarm setting controls the symbol below the digits while a mode is selected', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.setViewportSize({width:1190,height:860})
  await page.goto('/')
  await button(page,'Нажмите на игру').click()
  await button(page,'Игра А').click()
  const symbol = () => page.screenshot({clip:{x:340,y:350,width:65,height:66}})
  const off = await symbol()
  await page.keyboard.press('h')
  // An hour ahead, so that it cannot ring if a minute passes during the test.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await page.keyboard.press('t')
  await expect(page.locator('#status')).toContainText('Игра А')
  await expect.poll(async () => (await symbol()).equals(off)).toBe(false)
  await page.keyboard.press('h')
  await page.keyboard.press('h')
  await page.keyboard.press('t')
  await expect(page.locator('#status')).toContainText('Игра А')
  await expect.poll(async () => (await symbol()).equals(off)).toBe(true)
})

test.describe('Unsupported browser language', () => {
  test.use({locale:'de-DE'})

  test('English is the fallback and a chosen language persists', async ({page}) => {
    await page.goto('/')
    const html = page.locator('html')
    await expect(button(page,'Open the game')).toBeVisible()
    await expect(html).toHaveAttribute('lang','en')
    await button(page,'Language').click()
    await expect(button(page,'English')).toHaveAttribute('aria-current','true')
    await button(page,'Norsk bokmål').click()
    await expect(button(page,'Åpne spillet')).toBeVisible()
    await expect(html).toHaveAttribute('lang','nb')
    await page.reload()
    await expect(button(page,'Åpne spillet')).toBeVisible()
    await expect(html).toHaveAttribute('lang','nb')
  })
})

test.describe('Norwegian browser', () => {
  test.use({locale:'nb-NO', reducedMotion:'reduce'})

  test('The language menu pauses the race and switches its status', async ({page}) => {
    await page.clock.install()
    await page.goto('/')
    await button(page,'Åpne spillet').click()
    await button(page,'Spill A (игра А)').click()
    await freezeClock(page)
    await button(page,'Start (ЗАПУСК)').click()
    const status = page.locator('#status')
    await expect(status).toHaveText('Klar!')

    const menu = page.locator('#languages')
    await button(page,'Språk').click()
    await expect(menu).toBeVisible()
    await page.clock.fastForward(7000)
    await expect(status).toHaveText('Klar!')
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(button(page,'Tilbake')).toBeVisible()
    await expect(status).toHaveText('Klar!')

    await button(page,'Språk').click()
    await button(page,'English').click()
    await expect(status).toHaveText('On your marks!')
    await button(page,'Appearance').click()
    await button(page,'Gold').click()
    await expect(page.locator('#finishes')).toBeHidden()

    for (const [width,height] of [[1280,800],[390,844],[844,390],[320,568]]) {
      await page.setViewportSize({width,height})
      await expect(status).toBeInViewport({ratio:1})
      await expect(button(page,'Back')).toBeInViewport({ratio:1})
      await button(page,'Language').click()
      await expect(menu).toBeInViewport({ratio:1})
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
    }
  })
})
