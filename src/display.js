import { digits, lanes, obstacle } from './lcd.js?v=3'

const scoreDigits = n => digits(String(n).padStart(4,' '))

export function raceFrame(race, alarmEnabled=false) {
  if (race.phase === 'off') return []
  const frame = ['mode.' + race.mode]
  if (alarmEnabled) frame.push('alarm')
  if (race.holding) return [...frame, ...scoreDigits(Math.min(race.best[race.mode], 9999))]
  if (race.phase === 'ready') return [...frame, ...scoreDigits(race.speed)]
  if (race.blinks % 2 === 0) frame.push(...scoreDigits(race.score))
  if (race.phase === 'grid') return [...frame, ...lanes.slice(-race.lives).map(lane => 'car.'+lane)]
  if (race.phase === 'starting') return [...frame, 'car.'+lanes[race.lane]]
  if (race.phase === 'over') return frame
  frame.push('car.' + lanes[race.lane])
  race.rows.forEach((mask,row) => {
    // The roadside markings enter from the horizon, one every three steps.
    if (row <= race.steps+1 && (race.steps+1-row)%3 === 0) {
      frame.push('edge.'+row+'.left', 'edge.'+row+'.right')
    }
    if (row <= race.steps-2 && (race.steps-2-row)%6 === 0) frame.push('rally.'+(5-row))
    lanes.forEach((lane,i) => {
      if (mask & (1 << i)) frame.push(...obstacle(row,lane))
    })
  })
  return frame
}

export function clockDisplay(minutes, showColon, bell) {
  const hours = String(Math.floor(minutes / 60)).padStart(2,'0')
  const mins = String(minutes % 60).padStart(2,'0')
  // Only the LCD blinks. The live region keeps a stable, readable time.
  const time = hours + ':' + mins
  const segments = digits(showColon ? time : hours + mins)
  if (bell) segments.push('alarm')
  return {time, segments}
}
