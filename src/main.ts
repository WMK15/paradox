import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './styles.css'
import { currentProof, describeAction, evidence, greeting, initialState, parseAction, proofDocuments, rewriteLine } from './story.ts'
import type { Action, Proof, State } from './story.ts'

type ObjectId = 'phone' | 'proof' | 'waiver' | 'routing' | 'assignment' | 'test' | 'ledger' | 'seal'
type Channel = 'phone' | 'text' | null
type Voice = { available: boolean; judgeAccess?: boolean; state: string; from?: string; proposal?: Action; proposalId?: string; caption?: string; revision?: number }
type Session = { story: State; voice: Voice; modelEnabled?: boolean }
type Pending = { action: Action; revision: number; id: string; voiceProposal?: string }

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <a href="#desk-controls" class="skip">Skip to desk controls</a>
  <div class="station">
    <header class="masthead">
      <div class="title"><span class="station-mark" aria-hidden="true"><i></i><i></i><i></i></span><h1>Paradox</h1></div>
      <div class="station-id"><span>Bracken Relay</span><time datetime="2026-11-17T21:10">17 Nov 2026 · 21:10</time></div>
      <button type="button" class="view-switch" id="view" aria-pressed="false">Flat view</button>
    </header>
    <a class="mobile-line" href="#line-heading">The line <span id="mobile-status"></span></a>
    <main class="workstation" aria-label="Bracken Relay duty desk">
      <section class="desk" aria-label="Duty desk">
        <div class="stage-frame">
          <div id="room" class="room" aria-hidden="true"><div class="room-loading">Bracken Relay</div></div>
        </div>
        <nav class="drawer" aria-label="Desk evidence">
          <button data-open="waiver" data-room-focus="waiver">Signed waiver</button>
          <button data-open="routing" data-room-focus="routing">Routing diagram</button>
          <button data-open="assignment" data-room-focus="assignment">Duty card</button>
          <button data-open="ledger" data-room-focus="ledger">Comparison ledger <span id="prior-count" class="drawer-count">00</span></button>
        </nav>
        <div id="desk-controls" class="controls" tabindex="-1">
          <fieldset id="test-controls"><legend>Full-power test</legend>
            <button data-kind="test" data-value="Run" data-room-focus="test" aria-pressed="true">Run</button>
            <button data-kind="test" data-value="Cancel" data-room-focus="test" aria-pressed="false">Cancel</button>
          </fieldset>
          <fieldset id="assignment-controls"><legend>Daniel’s assignment</legend>
            <button data-kind="assignment" data-value="Chamber" data-room-focus="assignment" aria-pressed="true">Chamber</button>
            <button data-kind="assignment" data-value="Annex" data-room-focus="assignment" aria-pressed="false">Annex</button>
          </fieldset>
          <div class="custody-control"><button id="seal-open" data-open="seal" data-room-focus="seal">Seal the shift</button></div>
        </div>
      </section>
      <aside class="right-side" aria-label="Incoming proof and conversation">
        <section class="proof-section">
          <div class="section-heading"><h2>Tomorrow’s proof</h2><span class="mono" id="revision">REV 00</span></div>
          <div id="paper" class="paper">
            <p class="paper-origin"><time datetime="2026-11-18T21:10">${evidence.projectionDate}</time><span>21:10</span></p>
            <h3 id="headline">Chamber incident</h3>
            <p id="proof-status">Daniel died during the full-power test in the chamber.</p>
            <button class="paper-action" data-open="proof" data-room-focus="proof">Read the bulletin <span aria-hidden="true">↗</span></button>
          </div>
        </section>
        <section id="ending" class="ending" aria-labelledby="ending-title" hidden>
          <h2 id="ending-title"></h2><p id="ending-receipt"></p>
          <blockquote id="ending-line" hidden></blockquote>
          <button id="restart">Start a new shift</button>
        </section>
        <section id="conversation" class="conversation" aria-labelledby="line-heading">
          <div class="section-heading"><h2 id="line-heading" tabindex="-1">The line</h2><span id="line-status" class="line-status"><i aria-hidden="true"></i><span>Opening the station</span></span></div>
          <div id="start-line" class="start-line">
            <p>Someone is trying to reach the duty desk from tomorrow.</p>
            <div class="line-options"><button id="ring" class="primary" data-open="phone" data-room-focus="phone">Ring my phone</button><button id="text-mode">Play with text</button></div>
          </div>
          <div id="text-line" hidden>
            <div id="messages" class="messages" aria-label="Messages" role="log"></div>
            <form id="message-form" class="message-form">
              <label for="message" class="sr-only">Message Evelyn</label>
              <input id="message" name="message" placeholder="Ask Evelyn a question" maxlength="400" required>
              <button type="submit" aria-label="Send message">Send</button>
            </form>
            <p id="model-note" class="model-note" hidden>Questions may be processed by the configured AI provider.</p>
            <div class="line-options text-switch"><button id="from-text" data-open="phone" data-room-focus="phone">Switch to phone</button></div>
          </div>
          <div id="phone-line" hidden>
            <p id="phone-status"></p>
            <p id="caption" class="caption" hidden></p>
            <div class="line-options"><button id="hang-up">End call</button><button id="retry-call" data-open="phone" data-room-focus="phone">Ring again</button><button id="switch-text">Play with text</button></div>
          </div>
          <div id="proposal" class="proposal" hidden><p id="proposal-text"></p><button id="proposal-review">Review</button><button id="proposal-dismiss">Dismiss</button></div>
        </section>
      </aside>
    </main>
    <footer class="station-footer"><span id="footer-state">Shift open</span><span id="feedback" role="status" aria-live="polite"></span></footer>
  </div>
  <dialog id="panel" aria-labelledby="panel-title">
    <div class="panel-inner">
      <button id="panel-close" type="button" class="close" aria-label="Close">Close</button>
      <h2 id="panel-title" tabindex="-1"></h2>
      <div id="panel-body"></div>
    </div>
  </dialog>
`

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const panel = element<HTMLDialogElement>('panel')
const panelBody = element('panel-body')
const view = element<HTMLButtonElement>('view')
const messages = element('messages')
const input = element<HTMLInputElement>('message')
const proofPaper = element('paper')
const activeCall = new Set(['dialing', 'ringing', 'connecting', 'connected', 'reconnecting', 'ending'])
const phoneLabels: Record<string, string> = {
  idle: 'Line idle', dialing: 'Calling', ringing: 'Calling', connecting: 'Press 1 on your phone', connected: 'Connected',
  reconnecting: 'Reconnecting', ending: 'Ending call', ended: 'Call ended', failed: 'Call dropped'
}
let story = initialState()
let voice: Voice = { available: false, state: 'idle' }
let channel: Channel = sessionStorage.getItem('paradox-channel') === 'text' ? 'text' : null
let flat = localStorage.getItem('paradox-flat') === 'yes'
let pending: Pending | null = null
let proposal: { action: Action; revision: number; voiceProposal?: string } | null = null
let lastVoiceProposal = ''
let currentPanel: ObjectId | 'confirm' | 'restart' | null = null
let returningTo: HTMLElement | null = null
let room: ReturnType<typeof import('./room.ts')['mountRoom']> | null = null
let ready = false
let online = false
let epoch = 0
let waiting = false
let sending = false
let endingSeen = false
let modelEnabled = false

function text(id: string, value: string) { element(id).textContent = value }

async function request<T>(path: string, data?: object): Promise<T> {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  } : { cache: 'no-store' })
  const body = await response.json()
  if (!response.ok) {
    if (body.session) acceptSession(body.session)
    throw new Error(typeof body.error === 'string' ? body.error : 'The station could not complete that request.')
  }
  return body as T
}

function feedback(value: string) { text('feedback', value) }

function formatRevision(revision: number) { return String(revision).padStart(2, '0') }

function addMessage(who: 'Evelyn' | 'You', line: string, revision = story.revision) {
  if (!line) return
  const entry = document.createElement('article')
  entry.className = 'message'
  const source = document.createElement('span')
  source.className = 'message-source'
  source.textContent = who + ' · Rev ' + formatRevision(revision)
  const content = document.createElement('p')
  content.textContent = line
  entry.append(source, content)
  messages.append(entry)
  while (messages.children.length > 18) messages.firstElementChild?.remove()
  messages.scrollTop = messages.scrollHeight
}

function setChannel(value: Channel) {
  channel = value
  if (value) sessionStorage.setItem('paradox-channel', value)
  else sessionStorage.removeItem('paradox-channel')
}

function render() {
  const { world } = currentProof(story)
  const ended = story.ending
  text('revision', 'REV ' + formatRevision(story.revision))
  text('headline', world.headline)
  text('proof-status', world.status)
  text('prior-count', formatRevision(story.revision))
  for (const button of app.querySelectorAll<HTMLButtonElement>('button[data-kind]')) {
    const kind = button.dataset.kind as 'test' | 'assignment'
    button.setAttribute('aria-pressed', String(world[kind] === button.dataset.value))
    button.disabled = Boolean(ended || !ready || !online)
  }
  element<HTMLButtonElement>('seal-open').disabled = !ready || !online
  text('seal-open', ended ? 'Custody record' : 'Seal the shift')
  text('footer-state', ended ? (ended.choice === 'Release' ? 'Future line cut' : 'Relay retained') : 'Shift open')
  element('ending').hidden = !ended
  element('conversation').hidden = Boolean(ended)
  if (ended) {
    text('ending-title', ended.title)
    text('ending-receipt', ended.body)
    element('ending-line').hidden = !ended.closingLine
    text('ending-line', ended.closingLine ?? '')
  }
  element('start-line').hidden = Boolean(channel)
  element('text-line').hidden = channel !== 'text'
  element('model-note').hidden = !modelEnabled
  element('phone-line').hidden = channel !== 'phone'
  element<HTMLButtonElement>('ring').disabled = !ready || !online || !voice.available
  element<HTMLButtonElement>('text-mode').disabled = !ready
  element<HTMLButtonElement>('from-text').hidden = !voice.available
  const lineStatus = element('line-status')
  lineStatus.lastElementChild!.textContent = !ready ? 'Opening the station' : channel === 'text' ? 'Text channel' :
    channel === 'phone' ? phoneLabels[voice.state] ?? 'Line idle' : voice.available ? 'Line idle' : 'Text available'
  text('mobile-status', lineStatus.lastElementChild!.textContent ?? '')
  app.querySelector<HTMLElement>('.mobile-line')!.hidden = Boolean(ended)
  lineStatus.classList.toggle('open', channel === 'text' || voice.state === 'connected')
  const status = voice.state === 'dialing' || voice.state === 'ringing'
    ? 'Answer the call, then press 1 on your phone.'
    : voice.state === 'connected' ? 'Speak to Evelyn on your handset.'
    : voice.state === 'reconnecting' ? 'The call is finding its way back. The desk is still open.'
    : voice.state === 'connecting' ? 'Press 1 if you requested this call.'
    : voice.state === 'ending' ? 'The call is closing.'
    : 'You can ring again or continue by text. Your proof is still here.'
  text('phone-status', status)
  element('hang-up').hidden = !activeCall.has(voice.state)
  element<HTMLButtonElement>('retry-call').hidden = activeCall.has(voice.state) || !voice.available
  const caption = voice.revision === story.revision ? voice.caption : undefined
  element('caption').hidden = !caption
  text('caption', caption ? 'Evelyn’s reply: ' + caption : '')
  element('proposal').hidden = !proposal || Boolean(ended)
  text('proposal-text', proposal ? 'Evelyn suggests: ' + actionLabel(proposal.action) : '')
  element<HTMLButtonElement>('message-form').querySelector('button')!.disabled = sending || !online
  view.setAttribute('aria-pressed', String(flat))
  room?.update({ revision: story.revision, test: world.test, assignment: world.assignment, headline: world.headline, connected: voice.state === 'connected', ending: ended?.choice ?? null })
}

function acceptSession(snapshot: Session) {
  if (ready && snapshot.story.sequence < story.sequence) return
  const changed = ready && story.revision !== snapshot.story.revision
  story = snapshot.story
  voice = snapshot.voice
  modelEnabled = Boolean(snapshot.modelEnabled)
  if (!ready && channel === 'text' && !story.ending) addMessage('Evelyn', greeting(story))
  if (!ready && activeCall.has(voice.state)) setChannel('phone')
  ready = true
  online = true
  if (changed) {
    proposal = null
    pending = null
    if (currentPanel === 'confirm' && !waiting) panel.close()
    if (channel === 'text') addMessage('Evelyn', rewriteLine(story))
    feedback('Revision ' + story.revision + '. ' + currentProof(story).world.headline + '.')
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      proofPaper.animate([{ opacity: .6, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' })
    }
    if (currentPanel === 'proof' || currentPanel === 'assignment' || currentPanel === 'ledger') refreshPanel(currentPanel)
  }
  if (story.ending) {
    proposal = null
    pending = null
    if (!endingSeen) feedback(story.ending.title + '. Shift sealed.')
    endingSeen = true
  }
  if (channel === 'phone') {
    const valid = voice.state === 'connected' && voice.revision === story.revision && voice.proposal && voice.proposalId && !story.ending
    if (pending?.voiceProposal && (!valid || pending.voiceProposal !== voice.proposalId)) {
      pending = null
      if (!waiting && currentPanel === 'confirm' && panel.open) {
        panel.close()
        feedback('Evelyn withdrew that suggestion.')
      }
    }
    if (valid && voice.proposal && voice.proposalId) {
      if (voice.proposalId !== lastVoiceProposal) {
        lastVoiceProposal = voice.proposalId
        proposal = { action: voice.proposal, revision: story.revision, voiceProposal: voice.proposalId }
      }
    } else {
      if (proposal?.voiceProposal) proposal = null
      lastVoiceProposal = ''
    }
  }
  render()
}

async function poll() {
  const capturedEpoch = epoch
  try {
    const snapshot = await request<Session>('session')
    if (capturedEpoch === epoch) acceptSession(snapshot)
  } catch {
    if (capturedEpoch === epoch && (online || !ready)) {
      online = false
      feedback('Connection interrupted. The desk is waiting to reconnect.')
      render()
    }
  } finally {
    window.setTimeout(poll, activeCall.has(voice.state) ? 600 : 1400)
  }
}

function actionLabel(action: Action) {
  if (action.kind === 'test') return action.value === 'Run' ? 'Run the test' : 'Cancel the test'
  if (action.kind === 'assignment') return 'Assign the ' + action.value.toLowerCase()
  return action.value === 'Hold' ? 'Hold the relay' : 'Release the proof'
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, copy?: string, css?: string) {
  const target = document.createElement(tag)
  if (copy) target.textContent = copy
  if (css) target.className = css
  return target
}

function button(label: string, action: () => void, css?: string) {
  const target = node('button', label, css)
  target.type = 'button'
  target.addEventListener('click', action)
  return target
}

function openPanel(title: string) {
  if (!panel.open) {
    returningTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.showModal()
  }
  text('panel-title', title)
  panelBody.replaceChildren()
  element('panel-title').focus()
}

function proofDocument(proof: Proof, earlier: boolean) {
  const sheet = node('article', undefined, 'archive-sheet')
  const content = proofDocuments(proof)
  sheet.append(node('p', (earlier ? 'Earlier proof' : 'Current proof') + ' · Rev ' + formatRevision(proof.revision), 'mono'),
    node('h3', proof.world.headline), node('p', content.bulletin),
    node('h4', 'Personnel note'), node('p', content.status))
  return sheet
}

function refreshPanel(id: ObjectId | 'restart') {
  currentPanel = id
  switch (id) {
    case 'phone': {
      openPanel('Ring my phone')
      if (!voice.available || story.ending) {
        panelBody.append(node('p', story.ending ? 'The shift is sealed.' : 'Phone calls are unavailable at this station. You can still play the full shift with text.'))
        if (!story.ending) panelBody.append(button('Play with text', () => { panel.close(); void useText() }, 'primary'))
        break
      }
      if (activeCall.has(voice.state)) {
        panelBody.append(node('p', phoneLabels[voice.state] ?? 'Call in progress.'), button('Return to the desk', () => panel.close()))
        break
      }
      const form = node('form', undefined, 'call-form')
      form.append(node('p', 'Evelyn is a fictional character. Twilio processes your speech during the call. Paradox does not record the call. If model assistance is enabled, your words may be sent to the configured AI provider.'))
      if (voice.from) form.append(node('p', 'Incoming number: ' + voice.from, 'mono'))
      const numberLabel = node('label', 'Your phone number, including country code')
      numberLabel.htmlFor = 'phone-number'
      const number = node('input')
      number.id = 'phone-number'
      number.type = 'tel'
      number.autocomplete = 'tel'
      number.required = true
      number.placeholder = '+44'
      number.maxLength = 22
      const judgeCode = node('input')
      judgeCode.type = 'password'
      judgeCode.id = 'judge-code'
      judgeCode.autocomplete = 'off'
      judgeCode.maxLength = 256
      const consentLabel = node('label', undefined, 'consent')
      const consent = node('input')
      consent.type = 'checkbox'
      consent.required = true
      consentLabel.append(consent, document.createTextNode(' I ask Paradox to call this number.'))
      const submit = node('button', 'Place call', 'primary')
      submit.type = 'submit'
      const notice = node('p', voice.judgeAccess ? 'Calls are available for approved numbers and judge access.' : 'This build can only call approved test numbers.', 'quiet')
      form.append(numberLabel, number)
      if (voice.judgeAccess) {
        const judgeLabel = node('label', 'Judge access code, if provided')
        judgeLabel.htmlFor = 'judge-code'
        form.append(judgeLabel, judgeCode)
      }
      form.append(consentLabel, submit, notice)
      form.addEventListener('submit', async event => {
        event.preventDefault()
        submit.disabled = true
        try {
          const next = await request<Session>('call', { to: number.value.replace(/[\s()-]/g, ''), consent: consent.checked, judgeCode: judgeCode.value })
          setChannel('phone')
          proposal = null
          acceptSession(next)
          panel.close()
          feedback('Answer the call, then press 1.')
        } catch (error) {
          notice.textContent = String((error as Error).message)
        } finally {
          submit.disabled = false
        }
      })
      panelBody.append(form)
      break
    }
    case 'proof':
      openPanel('Tomorrow’s proof')
      panelBody.append(node('p', evidence.projectionDate + ' · From tomorrow', 'mono'), proofDocument(currentProof(story), false))
      break
    case 'waiver': {
      openPanel('Signed waiver')
      const copy = node('p', evidence.waiver)
      const reverse = button('Turn over', () => {
        const showingBack = reverse.textContent === 'Turn over'
        copy.textContent = showingBack ? '“' + evidence.request + '” · Daniel' : evidence.waiver
        reverse.textContent = showingBack ? 'Read the front' : 'Turn over'
      })
      panelBody.append(copy, reverse)
      break
    }
    case 'routing':
      openPanel('Routing diagram')
      panelBody.append(node('p', evidence.routing))
      break
    case 'assignment':
      openPanel('Daniel’s duty card')
      panelBody.append(node('p', evidence.shiftDate + ' · 21:10', 'mono'), node('p', 'Original assignment: ' + evidence.originalAssignment),
        node('p', 'Current assignment: ' + currentProof(story).world.assignment))
      break
    case 'ledger': {
      openPanel('Comparison ledger')
      if (story.revision === 0) {
        panelBody.append(node('p', 'There is one issue on file. An earlier copy appears here after the first change.'))
        break
      }
      const label = node('label', 'Earlier revision')
      label.htmlFor = 'earlier-revision'
      const select = node('select')
      select.id = 'earlier-revision'
      for (const proof of story.proof.slice(0, -1).reverse()) {
        const option = node('option', 'Revision ' + formatRevision(proof.revision))
        option.value = String(proof.revision)
        select.append(option)
      }
      const comparison = node('div', undefined, 'comparison')
      const compare = () => {
        const prior = story.proof.find(p => p.revision === Number(select.value))
        if (prior) comparison.replaceChildren(proofDocument(prior, true), proofDocument(currentProof(story), false))
      }
      select.addEventListener('change', compare)
      compare()
      panelBody.append(label, select, comparison)
      break
    }
    case 'seal': {
      openPanel(story.ending ? 'Custody record' : 'Seal the shift')
      if (story.ending) {
        panelBody.append(node('p', story.ending.body))
        break
      }
      panelBody.append(node('p', evidence.custody))
      const choice = node('div', undefined, 'dialog-actions')
      choice.append(button('Hold', () => stage({ kind: 'seal', value: 'Hold' })),
        button('Release', () => stage({ kind: 'seal', value: 'Release' })))
      panelBody.append(choice)
      break
    }
    case 'test':
      panel.close()
      element('test-controls').querySelector('button')?.focus()
      break
    case 'restart':
      openPanel('Start a new shift')
      panelBody.append(node('p', 'The new shift begins with the original chamber assignment and an empty comparison ledger.'),
        button('Start new shift', () => { void restart() }, 'primary'))
  }
}

function stage(action: Action, voiceProposal?: string) {
  if (!online || story.ending) return
  pending = { action, revision: story.revision, id: crypto.randomUUID(), voiceProposal }
  currentPanel = 'confirm'
  openPanel(actionLabel(action))
  panelBody.append(node('p', describeAction(story, action)))
  if (action.kind === 'seal' && action.value === 'Release' && channel === 'phone' && voice.state === 'connected') {
    panelBody.append(node('p', 'You can say goodbye on the phone before you confirm.', 'quiet'))
  }
  const actions = node('div', undefined, 'dialog-actions')
  actions.append(button('Go back', () => action.kind === 'seal' ? refreshPanel('seal') : panel.close()),
    button(action.kind === 'seal' ? 'Confirm ' + action.value : 'Confirm setting', () => { void confirm() }, 'primary'))
  panelBody.append(actions)
}

async function confirm() {
  if (!pending || waiting) return
  const chosen = pending
  waiting = true
  panelBody.querySelectorAll('button').forEach(control => { control.disabled = true })
  try {
    const result = await request<{ session: Session; changed: boolean }>('action', chosen)
    acceptSession(result.session)
    if (!result.changed) feedback('That setting is already in use.')
    proposal = null
    panel.close()
    render()
    if (story.ending) {
      element('ending-title').tabIndex = -1
      element('ending-title').focus()
    }
  } catch (error) {
    const message = (error as Error).message
    feedback(message)
    if (pending && panel.open) {
      panelBody.querySelectorAll('button').forEach(control => { control.disabled = false })
      panelBody.append(node('p', message, 'quiet'))
    } else if (panel.open) panel.close()
  } finally {
    waiting = false
  }
}

async function restart() {
  if (waiting) return
  waiting = true
  try {
    const next = await request<Session>('restart', {})
    epoch++
    ready = false
    endingSeen = false
    proposal = null
    lastVoiceProposal = ''
    setChannel(null)
    messages.replaceChildren()
    panel.close()
    acceptSession(next)
    feedback('A new shift has started.')
    element('text-mode').focus()
  } catch (error) {
    feedback((error as Error).message)
  } finally {
    waiting = false
  }
}

async function useText() {
  if (story.ending) return
  if (activeCall.has(voice.state)) {
    try { acceptSession(await request<Session>('call/stop', {})) }
    catch { feedback('The call may still be open. End it on your handset if needed.') }
  }
  setChannel('text')
  proposal = null
  if (!messages.children.length) addMessage('Evelyn', greeting(story))
  render()
  input.focus()
}

element('message-form').addEventListener('submit', async event => {
  event.preventDefault()
  const message = input.value.trim()
  if (!message || sending || story.ending) return
  sending = true
  input.value = ''
  proposal = null
  const revision = story.revision
  const sequence = story.sequence
  addMessage('You', message, revision)
  render()
  try {
    const response = await request<{ text: string; proposal?: Action; revision: number }>('dialogue', { message, sequence })
    if (channel !== 'text' || story.ending || response.revision !== story.revision) return
    addMessage('Evelyn', response.text, response.revision)
    if (response.proposal) proposal = { action: response.proposal, revision }
  } catch (error) {
    feedback((error as Error).message)
  } finally {
    sending = false
    render()
  }
})

app.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return
  const target = event.target.closest<HTMLButtonElement>('button')
  if (!target || target.disabled) return
  if (target.dataset.open) refreshPanel(target.dataset.open as ObjectId)
  else if (target.dataset.kind) {
    const action = parseAction({ kind: target.dataset.kind, value: target.dataset.value })
    if (action) stage(action)
  }
})

element('panel-close').addEventListener('click', () => panel.close())
panel.addEventListener('close', () => {
  pending = null
  if (currentPanel !== null) {
    const target = returningTo
    returningTo = null
    currentPanel = null
    if (target && !target.closest('[hidden]')) target.focus()
  }
})
element('text-mode').addEventListener('click', () => { void useText() })
element('switch-text').addEventListener('click', () => { void useText() })
element('restart').addEventListener('click', () => refreshPanel('restart'))
element('hang-up').addEventListener('click', async () => {
  try { acceptSession(await request<Session>('call/stop', {})) }
  catch (error) { feedback((error as Error).message) }
})
element('proposal-review').addEventListener('click', () => { if (proposal?.revision === story.revision) stage(proposal.action, proposal.voiceProposal) })
element('proposal-dismiss').addEventListener('click', () => { proposal = null; render() })
view.addEventListener('click', () => {
  flat = !flat
  localStorage.setItem('paradox-flat', flat ? 'yes' : 'no')
  room?.setFlat(flat)
  render()
})

void import('./room.ts').then(({ mountRoom }) => {
  room = mountRoom(element('room'), id => {
    if (id === 'test') {
      element('test-controls').querySelector('button')?.focus()
      return
    }
    refreshPanel(id)
  })
  room.setFlat(flat)
  render()
}).catch(() => { element('room').classList.add('flat-only') })

render()
void poll()
