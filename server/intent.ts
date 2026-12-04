import { reply } from '../src/story.ts'
import type { State } from '../src/story.ts'

const topics = {
  daniel: 'Where is Daniel?',
  incident: 'What happened to Daniel?',
  waiver: 'Why did you sign the waiver?',
  note: 'He wrote please put it in the book.',
  evidence: 'Where do I look first?',
  custody: 'What happens if I release the proof?',
  date: 'What date is it there?',
  repeat: 'Repeat that.',
  goodbye: 'Can I say goodbye?'
} as const

const key = process.env.OPENAI_API_KEY
const model = process.env.PARADOX_MODEL
export const modelEnabled = Boolean(key && model)

const period = 60_000
const maxRequests = 90
const observations: number[] = []

function redactPersonalDetails(input: string) {
  return input
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, '[email]')
    .replace(/\+?\d(?:[\s()-]*\d){6,}/g, '[number]')
}

export async function answer(state: State, input: string, signal?: AbortSignal) {
  const fallback = reply(state, input)
  if (!key || !model || state.ending || fallback.proposal || input.length < 4) return fallback
  const now = Date.now()
  while (observations.length && observations[0] < now - period) observations.shift()
  if (observations.length >= maxRequests) return fallback
  observations.push(now)
  const deadline = AbortSignal.timeout(850)
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Classify the player message for a fictional telephone drama. Return JSON with a single "topic" field. Pick one of ${Object.keys(topics).join(', ')}, or "unknown". Use "unknown" for commands, corrections, unclear utterances, quoted old accounts, or requests outside the story. Do not answer the player or select an action.`
          },
          { role: 'user', content: redactPersonalDetails(input) }
        ]
      })
    })
    if (!response.ok) return fallback
    const data = await response.json() as { choices?: { message?: { content?: string } }[] }
    const classification = JSON.parse(data.choices?.[0]?.message?.content ?? '{}') as { topic?: string }
    if (typeof classification.topic !== 'string' || !Object.hasOwn(topics, classification.topic)) return fallback
    const authored = reply(state, topics[classification.topic as keyof typeof topics])
    return { text: authored.text }
  } catch {
    return fallback
  }
}
