// The screenshot page. It gets a picture or text from the app, and gives back one approved PNG.
// Text from pictures and messages is only ever set as textContent or a field value, never as HTML.
import {
  CAPTURE_KEYWORD,
  addTextChunk,
  contextFor,
  findFaces,
  loadDetector,
  parseConversationLines,
  pixelateRect,
  readText,
  renderTextCaptureCanvas,
  validHttpUrl,
} from './engine.js'
import { texts, types } from './texts.js'

const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'bn'
const t = texts[lang]
document.documentElement.lang = lang

// A phone photo can be 12 megapixels or more. This keeps the PNG well under the 25 MB upload limit.
const MAX_PIXELS = 6_000_000
const MAX_BYTES = 20 * 1024 * 1024

const state = {
  picture: null, // canvas with the original picture
  mode: 'scroll',
  blurs: [],
  redo: [],
  faces: [],
  messages: [],
  checked: false,
  context: new Map(), // the person's own ticks: message id -> keep
  contextCount: 4,
  hideNames: true,
  busy: false,
}
let nextId = 1

// ---- talking to the app ----------------------------------------------------------------

const framed = window.parent !== window

function send(message) {
  // The browser only allows known origins to frame this page (frame-ancestors).
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message))
  else if (framed) window.parent.postMessage(message, '*')
}

/** The app calls this directly in the web view, and by postMessage in the browser preview. */
async function receive(message) {
  if (message?.type !== 'load') return
  if (message.shared) show(notice, t.received)
  if (message.url) pageUrl.value = message.url
  if (message.text) {
    paste.value = message.text
    await checkPasted()
  }
  if (message.image) await loadPicture(message.image)
}
window.obhijogReceive = receive
if (framed) {
  window.addEventListener('message', event => {
    if (event.source === window.parent) void receive(event.data)
  })
}

// ---- small helpers for building the page -----------------------------------------------

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-')) node.setAttribute(key, value)
    else node[key] = value
  }
  node.append(...children.filter(child => child !== null))
  return node
}
const button = (label, onclick, className = '') => el('button', { type: 'button', textContent: label, onclick, className })
const field = (label, input) => el('label', { className: 'field' }, label, input)
const check = (label, checked, onchange) => {
  const input = el('input', { type: 'checkbox', checked })
  input.onchange = () => onchange(input.checked)
  return el('label', { className: 'check' }, input, el('span', { textContent: label }))
}
function show(node, text) {
  node.textContent = text || ''
  node.hidden = !text
}

// ---- the page --------------------------------------------------------------------------

const notice = el('p', { className: 'status', role: 'status', hidden: true })
const pictureError = el('p', { className: 'error', role: 'alert', hidden: true })
const choose = button(t.choose, () => send({ type: 'pick' }), 'primary')
const pageUrl = el('input', { type: 'url', inputMode: 'url', placeholder: 'https://', maxLength: 2000, oninput: changed })
const profileUrl = el('input', { type: 'url', inputMode: 'url', placeholder: 'https://', maxLength: 2000, oninput: changed })
const paste = el('textarea', { rows: 4, maxLength: 20000 })
const analyse = button(t.analyse, checkPasted)
analyse.disabled = true
paste.oninput = () => { analyse.disabled = !paste.value.trim() }

const canvas = el('canvas')
const modes = Object.fromEntries(['scroll', 'blur', 'mark'].map(mode => [mode, button(t[mode], () => setMode(mode))]))
const modeHelp = el('p', { className: 'muted' })
const readButton = button(t.read, readPicture)
const facesButton = button(t.faces, searchFaces)
const blurFaces = button('', () => {
  addBlurs(state.faces.map(({ x, y, w, h }) => ({ x, y, w, h })))
  state.faces = []
  show(pictureStatus, '')
  drawAll()
})
const undo = button(t.undo, () => { state.redo.push(state.blurs.pop()); blursChanged() })
const redo = button(t.redo, () => { state.blurs.push(state.redo.pop()); blursChanged() })
const clear = button(t.clear, () => { state.blurs = []; state.redo = []; blursChanged() })
const blurCount = el('p', { className: 'muted' })
const pictureStatus = el('p', { className: 'status', role: 'status', hidden: true })
const picturePanel = el('section', { className: 'panel', hidden: true },
  el('h2', { textContent: t.pictureTitle }),
  el('div', { className: 'row' }, readButton, facesButton, blurFaces),
  pictureStatus,
  el('div', { className: 'row' }, ...Object.values(modes)),
  modeHelp,
  el('div', { className: 'canvas-wrap' }, canvas),
  el('div', { className: 'row' }, undo, redo, clear),
  blurCount,
)

const detectorNote = el('p', { className: 'warning', role: 'status', hidden: true })
const messageList = el('div', { className: 'panel' })
const newText = el('textarea', { rows: 2, maxLength: 5000 })
const newSender = el('input', { maxLength: 100 })
const addButton = button(t.add, addTyped)
addButton.disabled = true
newText.oninput = () => { addButton.disabled = !newText.value.trim() }
const contextPanel = el('section', { className: 'panel', hidden: true })

const approveNote = el('p', { className: 'muted' })
const finishError = el('p', { className: 'error', role: 'alert', hidden: true })
const approve = check(t.approve, false, () => { finish.disabled = !approved(); show(finishError, '') })
const finish = button(t.finish, prepare, 'primary')
finish.disabled = true
const approveBox = approve.querySelector('input')
const approved = () => approveBox.checked && !state.busy

document.getElementById('app').append(
  notice,
  el('p', { className: 'muted', textContent: t.lead }),
  el('section', { className: 'panel' },
    choose,
    pictureError,
    field(t.pageUrl, pageUrl),
    field(t.profileUrl, profileUrl),
    field(t.paste, paste),
    analyse,
  ),
  picturePanel,
  detectorNote,
  messageList,
  el('section', { className: 'panel' },
    el('h2', { textContent: t.addTitle }),
    field(t.messageText, newText),
    field(t.sender, newSender),
    addButton,
  ),
  contextPanel,
  el('section', { className: 'panel' }, el('h2', { textContent: t.approveTitle }), approveNote, approve, finishError, finish),
)
setMode('scroll')
drawAll()
send({ type: 'ready' })

/** Any change after ticking the approval needs a new approval. */
function changed() {
  approveBox.checked = false
  finish.disabled = true
  show(finishError, '')
}

function setBusy(busy) {
  state.busy = busy
  for (const node of [choose, readButton, facesButton]) node.disabled = busy
  analyse.disabled = busy || !paste.value.trim()
  finish.disabled = !approved()
}

function drawAll() {
  drawPicture()
  drawMessages()
  drawContext()
  approveNote.textContent = state.picture ? t.pictureNote : t.textNote
}

// ---- picture ---------------------------------------------------------------------------

async function loadPicture(source) {
  show(pictureError, '')
  const image = new Image()
  image.src = source
  try {
    await image.decode()
  } catch {
    show(pictureError, t.imageError)
    return
  }
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (image.naturalWidth * image.naturalHeight)))
  const picture = el('canvas')
  picture.width = Math.max(1, Math.round(image.naturalWidth * scale))
  picture.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = picture.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff' // transparent areas would otherwise turn black when pixelated
  ctx.fillRect(0, 0, picture.width, picture.height)
  ctx.drawImage(image, 0, 0, picture.width, picture.height)
  // Messages read from the previous picture do not belong to this one.
  state.messages = state.messages.filter(message => !message.rect)
  Object.assign(state, { picture, blurs: [], redo: [], faces: [] })
  picturePanel.hidden = false
  choose.textContent = t.change
  choose.className = ''
  show(pictureStatus, '')
  setMode('scroll')
  changed()
  drawAll()
}

function setMode(mode) {
  state.mode = mode
  for (const [name, node] of Object.entries(modes)) node.setAttribute('aria-pressed', String(name === mode))
  modeHelp.textContent = t[`${mode}Help`]
  canvas.className = mode === 'scroll' ? '' : 'drawing'
}

function addBlurs(rects) {
  state.blurs.push(...rects)
  state.redo = []
  blursChanged()
}

function blursChanged() {
  changed()
  drawAll()
}

/** Bigger blocks on bigger pictures, so names on a high-density screen stay unreadable. */
function drawBlurs(ctx) {
  const block = Math.max(18, Math.round(ctx.canvas.width / 30))
  for (const rect of state.blurs) pixelateRect(ctx, rect, block)
}

let blurredPicture = null
let dragging = null

function drawPicture() {
  undo.disabled = clear.disabled = !state.blurs.length
  redo.disabled = !state.redo.length
  blurFaces.hidden = !state.faces.length
  blurFaces.textContent = t.blurFaces(state.faces.length)
  blurCount.textContent = t.blurred(state.blurs.length)
  if (!state.picture) return
  blurredPicture = el('canvas', { width: state.picture.width, height: state.picture.height })
  const ctx = blurredPicture.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(state.picture, 0, 0)
  drawBlurs(ctx)
  canvas.width = state.picture.width
  canvas.height = state.picture.height
  drawOutlines()
}

function drawOutlines() {
  const ctx = canvas.getContext('2d')
  ctx.setLineDash([])
  ctx.drawImage(blurredPicture, 0, 0)
  const unit = canvas.width / 360
  ctx.lineWidth = 2 * unit
  const box = (rect, colour, dash = []) => {
    ctx.strokeStyle = colour
    ctx.setLineDash(dash.map(length => length * unit))
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
  }
  for (const face of state.faces) box(face, '#7c3aed', [5, 3])
  for (const message of state.messages) {
    if (!message.rect) continue
    if (message.keep) box(message.rect, message.manual ? '#155fcc' : '#a92f49')
    else if (message.labels.length) box(message.rect, '#b4511f', [6, 4])
  }
  if (dragging) box(dragRect(), state.mode === 'blur' ? '#04181f' : '#155fcc', [5, 3])
}

function pointOf(event) {
  const box = canvas.getBoundingClientRect()
  const clamp = (value, max) => Math.max(0, Math.min(max, value))
  return {
    x: clamp(((event.clientX - box.left) * canvas.width) / box.width, canvas.width),
    y: clamp(((event.clientY - box.top) * canvas.height) / box.height, canvas.height),
  }
}

function dragRect() {
  const { from, to } = dragging
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) }
}

canvas.onpointerdown = event => {
  if (state.mode === 'scroll' || state.busy || dragging) return
  canvas.setPointerCapture(event.pointerId)
  const from = pointOf(event)
  dragging = { id: event.pointerId, from, to: from }
}
canvas.onpointermove = event => {
  if (dragging?.id !== event.pointerId) return
  dragging.to = pointOf(event)
  drawOutlines()
}
canvas.onpointercancel = () => {
  dragging = null
  drawOutlines()
}
canvas.onpointerup = event => {
  if (dragging?.id !== event.pointerId) return
  const rect = dragRect()
  dragging = null
  const tooSmall = Math.min(rect.w, rect.h) < canvas.width / 90
  if (tooSmall) drawOutlines()
  else if (state.mode === 'blur') addBlurs([rect])
  else void markMessage(rect)
}

async function readPicture() {
  setBusy(true)
  show(pictureStatus, t.reading)
  try {
    const found = await readText(state.picture)
    if (!found.length) {
      show(pictureStatus, t.readEmpty)
      return
    }
    // Keep what the person added; replace the last automatic reading.
    const kept = state.messages.filter(message => message.manual || message.source === 'text')
    state.messages = found.map(part => newMessage({ text: part.text, source: 'ocr', ocrConfidence: part.confidence, rect: part.rect }))
    await suggest(state.messages)
    state.messages.push(...kept)
    messagesReplaced()
    show(pictureStatus, t.readDone)
  } catch {
    show(pictureStatus, t.readError)
  } finally {
    setBusy(false)
  }
}

async function searchFaces() {
  setBusy(true)
  show(pictureStatus, t.facesBusy)
  try {
    state.faces = await findFaces(state.picture)
    show(pictureStatus, state.faces.length ? t.facesFound(state.faces.length) : t.facesNone)
    drawPicture()
  } catch {
    show(pictureStatus, t.facesError)
  } finally {
    setBusy(false)
  }
}

async function markMessage(rect) {
  setBusy(true)
  show(pictureStatus, t.reading)
  const message = newMessage({ source: 'manual', rect, keep: true, manual: true })
  try {
    const parts = await readText(state.picture, rect, true)
    message.text = parts.map(part => part.text).join(' ')
    message.ocrConfidence = parts[0]?.confidence
    show(pictureStatus, message.text ? t.readDone : t.readEmpty)
  } catch {
    show(pictureStatus, t.readError)
  }
  if (message.text) await suggest([message])
  state.messages.push(message)
  setBusy(false)
  messagesReplaced()
}

// ---- messages --------------------------------------------------------------------------

function newMessage(values) {
  return { id: `m${nextId++}`, text: '', author: '', source: 'text', rect: null, labels: [], keep: false, manual: false, ...values }
}

/** Fills in suggested types. Only likely matches start ticked; the person confirms the rest. */
async function suggest(messages) {
  try {
    const detector = await loadDetector()
    state.detectorVersion = detector.version
    const results = detector.analyseConversation(
      messages.map(({ id, text, author, source, ocrConfidence }) => ({
        id, text, author, source: ocrConfidence === undefined ? source : 'ocr', ocrConfidence,
      })),
    )
    const labels = new Map(results.map(result => [result.id, result.labels]))
    for (const message of messages) {
      message.labels = (labels.get(message.id) || []).map(label => ({ ...label, by: 'device' }))
      message.keep ||= message.labels.some(label => label.level === 'likely')
    }
    state.checked = true
    show(detectorNote, '')
  } catch {
    show(detectorNote, t.detectorError)
  }
}

function messagesReplaced() {
  if (state.checked) show(detectorNote, state.messages.some(message => message.labels.length) ? '' : t.noAbuse)
  changed()
  drawAll()
}

async function checkPasted() {
  const lines = parseConversationLines(paste.value)
  if (!lines.length) return
  setBusy(true)
  const kept = state.messages.filter(message => message.manual || message.source === 'ocr')
  const messages = lines.map(({ author, text }) => newMessage({ author, text }))
  await suggest(messages)
  state.messages = [...messages, ...kept]
  setBusy(false)
  messagesReplaced()
}

async function addTyped() {
  const message = newMessage({ text: newText.value.trim(), author: newSender.value.trim(), source: 'manual', keep: true, manual: true })
  newText.value = newSender.value = ''
  addButton.disabled = true
  await suggest([message])
  state.messages.push(message)
  messagesReplaced()
}

function touchesBlur({ rect }) {
  return Boolean(rect) && state.blurs.some(blur =>
    blur.x < rect.x + rect.w && rect.x < blur.x + blur.w && blur.y < rect.y + rect.h && rect.y < blur.y + blur.h)
}

function drawMessages() {
  messageList.hidden = !state.messages.length
  messageList.replaceChildren(
    el('h2', { textContent: t.messages }),
    el('p', { className: 'muted', textContent: t.suggestion }),
    ...state.messages.map(messageCard),
  )
}

function messageCard(message) {
  const likely = message.labels.some(label => label.level === 'likely')
  const [badge, kind] = message.manual ? [t.manual, ''] : likely ? [t.likely, 'likely'] : message.labels.length ? [t.possible, 'possible'] : ['', '']
  const text = el('textarea', { rows: 2, maxLength: 5000, value: message.text })
  text.oninput = () => { message.text = text.value; changed(); drawContext() }
  const sender = el('input', { maxLength: 100, value: message.author })
  sender.oninput = () => { message.author = sender.value; changed(); drawContext() }

  const summary = el('summary')
  const nameTypes = () => {
    const names = message.labels.map(label => types[label.label]?.[lang] || label.label)
    summary.textContent = `${t.typesTitle}: ${names.join(', ') || t.noType}`
  }
  nameTypes()
  const chips = Object.entries(types).map(([key, name]) => {
    const chip = button(name[lang], () => {
      const chosen = message.labels.some(label => label.label === key)
      message.labels = chosen
        ? message.labels.filter(label => label.label !== key)
        : [...message.labels, { label: key, score: 1, level: 'likely', cues: [], by: 'victim' }]
      chip.setAttribute('aria-pressed', String(!chosen))
      nameTypes()
      changed()
    })
    chip.setAttribute('aria-pressed', String(message.labels.some(label => label.label === key)))
    return chip
  })
  return el('div', { className: message.keep ? 'message included' : 'message' },
    check(t.include, message.keep, keep => { message.keep = keep; changed(); drawAll() }),
    badge ? el('span', { className: `badge ${kind}`, textContent: badge }) : null,
    field(t.messageText, text),
    message.keep && touchesBlur(message) ? el('p', { className: 'warning', textContent: t.touchesBlur }) : null,
    message.keep ? field(t.sender, sender) : null,
    el('details', {}, summary, el('div', { className: 'types' }, ...chips)),
    el('div', {}, button(t.remove, () => {
      state.messages = state.messages.filter(other => other !== message)
      changed()
      drawAll()
    })),
  )
}

function contextMessages() {
  const kept = state.messages.filter(message => message.keep).map(message => message.id)
  const ids = new Set(contextFor(state.messages.map(message => message.id), kept, state.contextCount))
  return state.messages.filter(message => ids.has(message.id) && message.text.trim())
}

/** Leaves out blurred text, and the same text elsewhere: a name usually appears above every message. */
function keepsContext(message) {
  const words = value => value.toLowerCase().replace(/\s+/g, ' ').trim()
  const own = state.context.get(message.id)
  return own ?? !state.messages.some(other => touchesBlur(other) && (other === message || words(other.text) === words(message.text)))
}

function drawContext() {
  const messages = contextMessages()
  contextPanel.hidden = !state.messages.some(message => message.keep)
  const count = el('select', {}, ...[3, 4, 5].map(value => el('option', { value, textContent: value.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en') })))
  count.value = String(state.contextCount)
  count.onchange = () => { state.contextCount = Number(count.value); changed(); drawContext() }
  contextPanel.replaceChildren(
    el('h2', { textContent: t.context }),
    el('p', { className: 'muted', textContent: messages.length ? t.contextHelp : t.noContext }),
    ...messages.map(message =>
      check(message.author ? `${message.author}: ${message.text}` : message.text, keepsContext(message), keep => {
        state.context.set(message.id, keep)
        changed()
      })),
    ...(messages.length
      ? [field(t.contextCount, count)]
      : []),
    // Names are only known separately in pasted or typed messages, not in text read from a picture.
    ...(messages.some(message => message.author.trim())
      ? [check(t.hideNames, state.hideNames, hide => { state.hideNames = hide; changed() })]
      : []),
  )
}

// ---- the finished file -----------------------------------------------------------------

function link(input) {
  const value = input.value.trim()
  const url = value ? validHttpUrl(value) : null
  if (value && !url) throw new RangeError(t.badUrl)
  return url
}

async function prepare() {
  if (!approved()) return
  show(finishError, '')
  try {
    const kept = state.messages.filter(message => message.keep && message.text.trim())
    if (!state.picture && !kept.length) throw new RangeError(t.needContent)
    const [sourceUrl, profile] = [link(pageUrl), link(profileUrl)]
    setBusy(true)
    finish.textContent = t.finishing
    const bytes = await buildPng(kept, sourceUrl, profile)
    send({ type: 'done', data: await toBase64(bytes), sourceUrl })
  } catch (error) {
    show(finishError, error instanceof RangeError ? error.message : t.finishError)
  } finally {
    finish.textContent = t.finish
    setBusy(false)
  }
}

async function buildPng(kept, sourceUrl, profile) {
  const context = contextMessages().filter(keepsContext)
  const capturedAt = new Date().toISOString()
  const position = message => state.messages.indexOf(message) + 1

  // The people kept as evidence stay named; everyone else becomes [#1], [#2].
  const named = new Set(kept.map(message => message.author.trim().toLowerCase()).filter(Boolean))
  const hidden = new Map()
  const people = context.map(message => {
    const name = message.author.trim()
    if (!state.hideNames || !name || named.has(name.toLowerCase())) return { sender: name, number: null }
    const key = name.toLowerCase()
    if (!hidden.has(key)) hidden.set(key, hidden.size + 1)
    return { sender: `[#${hidden.get(key)}]`, number: hidden.get(key) }
  })

  let output
  if (state.picture) {
    output = el('canvas', { width: state.picture.width, height: state.picture.height })
    const ctx = output.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(state.picture, 0, 0)
    drawBlurs(ctx)
  } else {
    output = renderTextCaptureCanvas(
      kept.map(message => ({
        sender: message.author.trim(),
        text: message.text.trim(),
        labels: message.labels.map(label => types[label.label]?.en || label.label),
      })),
      context.map((message, index) => ({ sender: people[index].sender, text: message.text.trim() })),
      { pageUrl: sourceUrl || '', capturedAt },
    )
  }

  const metadata = {
    format: 'obhijoghub-capture-1',
    source: 'mobile-studio',
    captured_at: capturedAt,
    page_url: sourceUrl,
    blurred_areas: state.blurs.length,
    bystander_areas_blurred: 0,
    detector: { name: 'obhijoghub-mobile-studio', version: state.detectorVersion || 'none' },
    note: 'Suggested labels were computed on the user device and confirmed by the reporter. A human reviewer must confirm before any legal or formal use.',
    messages: kept.map(message => ({
      position: position(message),
      text: message.text.trim(),
      sender: message.author.trim() || null,
      sender_hidden: null,
      profile_link: profile,
      labels: message.labels.map(({ label, score, level, by }) => ({
        label, confidence: by === 'victim' ? null : score, level, by,
      })),
    })),
    context: context.map((message, index) => ({
      position: position(message),
      text: message.text.trim(),
      sender: people[index].sender || null,
      sender_hidden: people[index].number,
      profile_link: null,
    })),
  }

  let png = await toPng(output)
  while (png.length > MAX_BYTES) {
    const smaller = el('canvas', { width: Math.round(output.width * 0.8), height: Math.round(output.height * 0.8) })
    smaller.getContext('2d').drawImage(output, 0, 0, smaller.width, smaller.height)
    output = smaller
    png = await toPng(output)
  }
  return addTextChunk(png, CAPTURE_KEYWORD, JSON.stringify(metadata))
}

async function toPng(source) {
  const blob = await new Promise(resolve => source.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG export failed')
  return new Uint8Array(await blob.arrayBuffer())
}

function toBase64(bytes) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([bytes]))
  })
}
