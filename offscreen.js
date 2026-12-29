let live = null

async function start(streamId, settings) {
  stop()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } }
  })
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const car = buildCar(ctx)
  const meter = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.6 })
  car.apply(settings, true)
  ctx.createMediaStreamSource(stream).connect(car.input)
  car.output.connect(ctx.destination)
  car.output.connect(meter)
  live = { stream, ctx, car, meter }
  stream.getAudioTracks()[0].onended = () => chrome.runtime.sendMessage({ to: 'bg', type: 'stop' })
}

function stop() {
  if (!live) return
  for (const t of live.stream.getTracks()) {
    t.onended = null
    t.stop()
  }
  live.ctx.close()
  live = null
}

function level() {
  if (!live) return 0
  const d = new Float32Array(1024)
  live.meter.getFloatTimeDomainData(d)
  return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length)
}

chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.to !== 'off') return
  if (m.type === 'start') {
    start(m.streamId, m.settings).then(() => reply({ ok: true }), e => reply({ error: e.message }))
    return true
  }
  if (m.type === 'settings') live?.car.apply(m.settings)
  if (m.type === 'bypass') live?.car.bypass(m.on)
  if (m.type === 'level') reply(level())
})

// попап закрыли с зажатой кнопкой, возвращаем эффект
chrome.runtime.onConnect.addListener(p => p.onDisconnect.addListener(() => live?.car.bypass(false)))
