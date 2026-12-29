const $ = id => document.getElementById(id)
const RADIO_KEYS = ['seat', 'view', 'radio']
const SLIDERS = ['bass', 'cabin', 'road', 'volume']
const SPOTIFY = 'https://open.spotify.com/'

let tab = null
let on = false

const scene = createScene($('scene'), spots => {
  for (const el of document.querySelectorAll('.seat')) {
    const [x, y] = spots[el.dataset.seat]
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
  }
})
if (!scene) $('car').classList.add('flat')

const isSpotify = () => tab?.url?.startsWith(SPOTIFY)
const send = msg => chrome.runtime.sendMessage({ to: 'bg', ...msg })
const save = patch => chrome.storage.local.set(patch)

function note(text) {
  $('note').textContent = text
  $('note').hidden = !text
}

function paint(s) {
  for (const k of RADIO_KEYS) document.querySelector(`[name=${k}][value=${s[k]}]`).checked = true
  for (const k of SLIDERS) {
    $(k).value = s[k]
    $(k).parentElement.style.setProperty('--v', s[k])
    document.querySelector(`output[for=${k}]`).value = s[k]
  }
  $('windows').checked = s.windows
  $('car').classList.toggle('out', s.view === 'out')
  for (const el of document.querySelectorAll('[name=seat]')) el.disabled = s.view === 'out'
  scene?.set({ win: +s.windows, out: +(s.view === 'out'), seat: s.seat })
}

function paintPower() {
  $('power').textContent = on ? 'Выключить' : isSpotify() ? 'Включить' : 'Открыть Spotify'
  $('power').setAttribute('aria-pressed', on)
  scene?.set({ on: +on })
  $('compare').disabled = !on
}

function explain(error) {
  if (/active stream/i.test(error)) return 'Звук этой вкладки уже забрало другое расширение. Выключи его и попробуй ещё раз.'
  return 'Не вышло подключиться к звуку. Обнови вкладку Spotify и попробуй ещё раз. ' + error
}

async function togglePower() {
  if (!on && !isSpotify()) {
    chrome.tabs.create({ url: SPOTIFY })
    return
  }
  $('power').disabled = true
  const wasOn = on
  const res = await send(on ? { type: 'stop' } : { type: 'start', tabId: tab.id })
  $('power').disabled = false
  on = res.on
  if (on && !wasOn) chrome.runtime.connect()
  note(res.error ? explain(res.error) : '')
  paintPower()
}

function compare(held) {
  if (on) chrome.runtime.sendMessage({ to: 'off', type: 'bypass', on: held }).catch(() => {})
}

// крутим вверх-вниз или колёсиком, стрелки работают сами
function knob(input) {
  const dial = input.parentElement
  let from = null
  const put = v => {
    input.value = v
    input.dispatchEvent(new Event('input'))
  }
  dial.onpointerdown = e => {
    dial.setPointerCapture(e.pointerId)
    from = { y: e.clientY, x: e.clientX, v: +input.value }
  }
  dial.onpointermove = e => from && put(from.v + (from.y - e.clientY + e.clientX - from.x) * 0.6)
  dial.onpointerup = dial.onpointercancel = () => (from = null)
  dial.onwheel = e => {
    e.preventDefault()
    put(+input.value - Math.sign(e.deltaY) * 4)
  }
}

async function meter() {
  if (on) {
    const v = await chrome.runtime.sendMessage({ to: 'off', type: 'level' }).catch(() => 0)
    scene?.set({ level: Math.min(1, (v || 0) * 4) })
  }
  setTimeout(meter, 50)
}

async function init() {
  ;[tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  on = (await send({ type: 'status' })).on
  paint(await chrome.storage.local.get(DEFAULTS))
  paintPower()
  if (on) chrome.runtime.connect()
  if (!on && !isSpotify()) note('Нужна вкладка с веб-плеером Spotify. Открой её и включи эффект там.')

  for (const c of await chrome.commands.getAll()) {
    const el = $('key-' + c.name)
    if (el) el.textContent = c.shortcut || 'не задана:'
  }

  $('power').onclick = togglePower
  const hold = $('compare')
  hold.onpointerdown = e => {
    hold.setPointerCapture(e.pointerId)
    compare(true)
  }
  hold.onpointerup = hold.onpointercancel = hold.onblur = () => compare(false)
  hold.onkeydown = e => e.key === ' ' && !e.repeat && compare(true)
  hold.onkeyup = e => e.key === ' ' && compare(false)
  $('windows').onchange = e => save({ windows: e.target.checked })
  for (const k of RADIO_KEYS) {
    document.querySelectorAll(`[name=${k}]`).forEach(el => (el.onchange = () => save({ [k]: el.value })))
  }
  for (const k of SLIDERS) {
    $(k).oninput = e => {
      e.target.parentElement.style.setProperty('--v', e.target.value)
      save({ [k]: +e.target.value })
    }
    knob($(k))
  }

  chrome.storage.onChanged.addListener(async () => paint(await chrome.storage.local.get(DEFAULTS)))
  meter()
}

init()
