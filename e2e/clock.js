// An installed clock still follows real time, and may only be stopped at a
// moment that lies ahead. A CI runner can stall for more than a second between
// the two calls below, so stop it a whole minute ahead. The clock jumps there,
// so nothing waits.
export async function freezeClock(page) {
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(now+60000)
}
