import { clockDisplay } from './display.js?v=3'

const day = 24*60
function nowMs() {
  try {
    const now = Date.now()
    if (Number.isFinite(now)) return now
  } catch { /* The browser may restrict the wall clock. */ }
  // Page start and elapsed time still give a running clock offline.
  return performance.timeOrigin + performance.now()
}

function localMinutes(now) {
  const d = new Date(now)
  return d.getHours()*60+d.getMinutes()
}

export class Watch {
  screen=null
  ringingUntil=0

  constructor(offset,alarm,save) {
    this.offset=offset
    this.alarm=alarm
    this.save=save
    // Reloading during the alarm minute must not trigger it again.
    this.lastMinute=Math.floor(nowMs()/60000)
  }

  minutes(now=nowMs()) {
    return (localMinutes(now)+this.offset+day)%day
  }

  get editing() {
    return this.screen==='alarm' || this.screen==='clock'
  }

  check(now=nowMs()) {
    const stamp=Math.floor(now/60000)
    if (stamp!==this.lastMinute) {
      this.lastMinute=stamp
      if (this.minutes(now)===this.alarm) this.ringingUntil=now+10000
    }
    if (this.ringingUntil && now>=this.ringingUntil) this.ringingUntil=0
    return !!this.ringingUntil
  }

  press(id,now=nowMs()) {
    if (id==='time') {
      this.screen = this.screen==='time' ? null : 'time'
    } else if (id==='alarm' && this.screen==='alarm') {
      this.alarm=-1
      this.save('alarm',-1)
      this.screen='time'
    } else if (id==='clock' || id==='alarm') {
      this.screen=id
      this.initialDraft=id==='alarm' && this.alarm>=0 ? this.alarm : this.minutes(now)
      this.draft=this.initialDraft
    } else if (this.editing) {
      this.adjustDraft(id,now)
    }
  }

  adjustDraft(id,now) {
    if (id==='left') this.draft=(this.draft+60)%day
    if (id==='right') this.draft=Math.floor(this.draft/60)*60+(this.draft+1)%60
    if (id==='start') this.saveDraft(now)
  }

  saveDraft(now) {
    if (this.screen==='alarm') {
      this.alarm=this.draft
      this.save('alarm',this.alarm)
    } else if (this.draft!==this.initialDraft) {
      // Opening settings across a minute boundary must not set an offset.
      this.offset=this.draft-localMinutes(now)
      this.save('offset',this.offset)
    }
    this.screen='time'
  }

  readout(now=nowMs()) {
    const editing=this.editing && !this.ringingUntil
    const bell=this.screen==='alarm' || this.alarm>=0
    const colon=editing || Math.floor(now/1000)%2===0
    return clockDisplay(editing ? this.draft : this.minutes(now), colon, bell)
  }
}
