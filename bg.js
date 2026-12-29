importScripts('defaults.js')

const settings = () => chrome.storage.local.get(DEFAULTS)
const running = () => chrome.offscreen.hasDocument()

async function badge(on) {
  await chrome.action.setBadgeBackgroundColor({ color: '#ff8a3d' })
  await chrome.action.setBadgeText({ text: on ? 'on' : '' })
}

async function stop() {
  if (await running()) await chrome.offscreen.closeDocument()
  await badge(false)
  return { on: false }
}

async function start(tabId) {
  await stop()
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId })
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'обработка звука вкладки spotify'
    })
    const res = await chrome.runtime.sendMessage({ to: 'off', type: 'start', streamId, settings: await settings() })
    if (!res?.ok) throw new Error(res?.error || 'нет ответа от обработчика звука')
    await badge(true)
    return { on: true }
  } catch (e) {
    await stop()
    return { on: false, error: e.message }
  }
}

chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.to !== 'bg') return
  const job = { start: () => start(m.tabId), stop, status: async () => ({ on: await running() }) }[m.type]
  job().then(reply, e => reply({ on: false, error: e.message }))
  return true
})

chrome.storage.onChanged.addListener(async (_, area) => {
  if (area !== 'local' || !(await running())) return
  chrome.runtime.sendMessage({ to: 'off', type: 'settings', settings: await settings() }).catch(() => {})
})

chrome.commands.onCommand.addListener(async cmd => {
  const s = await settings()
  if (cmd === 'view') chrome.storage.local.set({ view: s.view === 'in' ? 'out' : 'in' })
  if (cmd === 'windows') chrome.storage.local.set({ windows: !s.windows })
})
