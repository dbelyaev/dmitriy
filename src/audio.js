// Offsets and durations (seconds) in the mono piezo bank. Mechanical
// switch sounds are excluded. See tools/extract-audio.py for source times.
const clips = {
  select: [0, .170],
  count: [.200, .264],
  tick: [.500, .036],
  point: [.550, .084],
  crash: [.650, .804],
  alarm: [0, .110]
}

// Delays use the audio clock, independent of display refresh and key repeat.
const cues = {
  select: [[0,'select']],
  record: [[0,'select']],
  start: [[0,'select']],
  count: [[0,'count']],
  go: [[0,'point']],
  tick: [[0,'tick']],
  point: [[0,'tick'],[.050,'point']],
  crash: [[0,'crash']],
  bonus: Array.from({length:9},(_,i)=>[i*.215,'select']),
  alarm: [[0,'alarm'],[.155,'alarm'],[.310,'alarm']]
}

// The alarm isn't demonstrated in the recording.
function makeAlarm(context) {
  const rate = 24000
  const buffer = context.createBuffer(1,rate*clips.alarm[1],rate)
  const data = buffer.getChannelData(0)
  for (let i=0;i<data.length;i++) {
    const envelope = Math.min(1,i/48,(data.length-i)/720)
    data[i] = .04*envelope*Math.sign(Math.sin(2*Math.PI*2350*i/rate))
  }
  return buffer
}

export async function createPiezo(bytes) {
  let context, lastRecord = -Infinity
  const active = new Set()
  // Decode once without opening an audio output before the first gesture.
  if (!window.AudioContext || !window.OfflineAudioContext) {
    return {unlock(){},play(){},silence(){}}
  }
  const offline = new OfflineAudioContext(1,1,24000)
  const bank = await offline.decodeAudioData(bytes.slice().buffer)
  const alarm = makeAlarm(offline)

  function unlock() {
    context ??= new AudioContext()
    if (context.state==='suspended') context.resume().catch(()=>{})
  }

  function silence() {
    for (const source of active) source.stop()
    active.clear()
    lastRecord = -Infinity
  }

  function play(sound) {
    if (!context || !sound) return
    const now = context.currentTime
    // A short tap must leave the first beep intact. On long holds the
    // second beep follows the release immediately.
    const at = sound==='start' ? Math.max(now,lastRecord+.275) : now
    if (at===now) silence()
    lastRecord = sound==='record' ? now : -Infinity
    for (const [delay,name] of cues[sound]) {
      const source = context.createBufferSource()
      source.buffer = name==='alarm' ? alarm : bank
      source.connect(context.destination)
      source.onended = () => active.delete(source)
      source.start(at+delay,...clips[name])
      active.add(source)
    }
  }
  return {unlock,play,silence}
}
