// магнитола -> колонки -> салон или улица -> уши

const RADIOS = {
  stock: { hp: 48, shelf: [85, 1], body: [200, -3, 0.8], mid: [2600, 3, 0.8], top: [6000, 3], drive: 0.7, rattle: 0.5, trim: 0 },
  sub: { hp: 36, shelf: [65, 5], body: [200, -4, 0.8], mid: [2600, 3, 0.8], top: [6000, 4], drive: 1.2, rattle: 1, trim: 0 },
  old: { hp: 170, shelf: [90, 0], body: [320, 4, 1], mid: [1700, 6, 0.8], top: [4000, -16], drive: 3.5, rattle: 0.55, trim: 0 }
}

const db = v => 10 ** (v / 20)

function curve(fn) {
  const c = new Float32Array(2049)
  for (let i = 0; i < c.length; i++) c[i] = fn(i / 1024 - 1)
  return c
}

function noiseBuffer(ctx) {
  const buf = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return buf
}

function streetImpulse(ctx) {
  const rate = ctx.sampleRate
  const buf = ctx.createBuffer(2, Math.floor(rate * 0.5), rate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = Math.floor(rate * 0.018); i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / rate / 0.09) * 0.03
    d[0] = 1
    d[Math.floor(rate * (0.0041 + ch * 0.0006))] = 0.45 // асфальт
    d[Math.floor(rate * (0.027 + ch * 0.006))] = 0.2    // стена напротив
  }
  return buf
}

function buildCar(ctx) {
  const filter = (type, frequency = 350, more = {}) => new BiquadFilterNode(ctx, { type, frequency, ...more })
  const gain = (v = 1) => new GainNode(ctx, { gain: v })
  const chain = (...nodes) => nodes.reduce((a, b) => a.connect(b))

  const input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
  const effect = gain()
  const original = gain(0)
  const output = gain()
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -8, knee: 6, ratio: 16, attack: 0.003, release: 0.16 })

  // магнитола
  const pre = gain(db(-8))
  const hp = filter('highpass')
  const shelf = filter('lowshelf')
  const body = filter('peaking')
  const mid = filter('peaking')
  const top = filter('highshelf')
  const drive = new WaveShaperNode(ctx, { oversample: '2x' })
  const trim = gain()
  const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  chain(input, pre, hp, shelf, body, mid, top, drive, trim, split)

  // салон
  const inside = gain()
  inside.connect(effect)
  let room = null
  const cache = new Map()

  function buffers(seat, open) {
    const key = seat + open
    if (cache.has(key)) return cache.get(key)
    const made = [0, 1].map(side => {
      const r = cabinResponse(ctx.sampleRate, seat, open, side)
      return ['direct', 'reflected'].map(part => {
        const b = ctx.createBuffer(2, r[part][0].length, ctx.sampleRate)
        r[part].forEach((d, ear) => b.copyToChannel(d, ear))
        return b
      })
    })
    cache.set(key, made)
    return made
  }

  function enterRoom(seat, open, instant) {
    const key = seat + open
    if (room?.key === key) return
    const old = room
    const fade = gain(instant ? 1 : 0)
    const reflect = gain(old ? old.reflect.gain.value : 1)
    const nodes = [fade, reflect]
    reflect.connect(fade).connect(inside)
    buffers(seat, open).forEach((pair, side) => pair.forEach((buffer, part) => {
      const c = new ConvolverNode(ctx, { disableNormalization: true, buffer, channelCount: 1, channelCountMode: 'explicit' })
      split.connect(c, side)
      c.connect(part ? reflect : fade)
      nodes.push(c)
    }))
    room = { key, fade, reflect, nodes }
    if (!instant) fade.gain.setTargetAtTime(1, ctx.currentTime, 0.05)
    if (old) {
      old.fade.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
      setTimeout(() => {
        for (const n of old.nodes) n.disconnect()
        old.nodes.slice(2).forEach(c => split.disconnect(c))
      }, 500)
    }
  }

  // улица: низ идёт сквозь кузов, верх только через щели и окна
  const outside = gain(0)
  const mono = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' })
  const wall = filter('lowpass', 300, { Q: 0.3 })
  const leak = filter('bandpass', 900, { Q: 0.5 })
  const leakGain = gain()
  const panel = filter('peaking', 115, { Q: 2, gain: 5 })
  const street = new ConvolverNode(ctx, { disableNormalization: true, buffer: streetImpulse(ctx) })
  trim.connect(mono)
  mono.connect(wall).connect(panel).connect(street)
  mono.connect(leak).connect(leakGain).connect(street)
  street.connect(outside).connect(effect)

  // дребезг обшивки, вылезает только на громком басу
  const rattleIn = filter('lowpass', 110)
  const buzz = new WaveShaperNode(ctx, { oversample: '4x', curve: curve(x => Math.sign(x) * Math.max(0, Math.abs(x) - 0.1) ** 0.7) })
  const buzzTone = filter('bandpass', 1100, { Q: 0.8 })
  const rattle = gain(0)
  chain(pre, rattleIn, buzz, buzzTone, rattle, effect)

  // шум дороги и ветер
  const noise = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx), loop: true })
  const rumble = filter('lowpass', 95)
  const rumble2 = filter('lowpass', 260, { Q: 0.2 })
  const tyres = filter('bandpass', 420, { Q: 0.4 })
  const tyresGain = gain(0.05)
  const wind = filter('bandpass', 700, { Q: 0.3 })
  const windGain = gain(0)
  const road = gain(0)
  noise.connect(rumble).connect(rumble2).connect(road)
  noise.connect(tyres).connect(tyresGain).connect(road)
  noise.connect(wind).connect(windGain).connect(road)
  road.connect(effect)
  noise.start()

  input.connect(original).connect(output)
  const soft = new WaveShaperNode(ctx, { oversample: '2x', curve: curve(x => Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.3 * Math.tanh((Math.abs(x) - 0.6) / 0.3))) })
  effect.connect(limiter).connect(soft).connect(output)

  let lastRadio = null
  const set = (p, v, instant) => instant ? (p.value = v) : p.setTargetAtTime(v, ctx.currentTime, 0.06)

  function apply(s, instant) {
    const go = (p, v) => set(p, v, instant)
    const r = RADIOS[s.radio] || RADIOS.stock
    const seat = EARS[s.seat] ? s.seat : 'driver'
    const out = s.view === 'out'
    const open = s.windows

    go(hp.frequency, r.hp)
    go(shelf.frequency, r.shelf[0])
    go(shelf.gain, r.shelf[1] + (s.bass - 50) / 50 * 9)
    for (const [node, p] of [[body, r.body], [mid, r.mid]]) {
      go(node.frequency, p[0])
      go(node.gain, p[1])
      go(node.Q, p[2])
    }
    go(top.frequency, r.top[0])
    go(top.gain, r.top[1])
    go(trim.gain, db(r.trim))
    if (lastRadio !== s.radio) drive.curve = curve(x => Math.tanh(r.drive * x) / r.drive)
    lastRadio = s.radio

    enterRoom(seat, open, instant)
    go(room.reflect.gain, (s.cabin / 50) ** 1.2)
    go(inside.gain, out ? 0 : IN_LEVEL)
    go(outside.gain, out ? OUT_LEVEL : 0)
    go(wall.frequency, open ? 900 : 260)
    go(leakGain.gain, open ? 0.7 : 0.09)
    go(rattle.gain, r.rattle * (out ? 2 : 1.6))
    go(road.gain, (s.road / 100) ** 1.5 * (out ? 0.3 : 1) * 2)
    go(windGain.gain, open && !out ? 0.12 : 0.004)
    go(output.gain, (s.volume / 100) ** 1.6)
  }

  // пока держим кнопку, играет чистый трек
  function bypass(on) {
    set(effect.gain, on ? 0 : 1)
    set(original.gain, on ? 0.6 : 0)
  }

  return { input, output, apply, bypass }
}

const IN_LEVEL = 0.27
const OUT_LEVEL = 1.6
