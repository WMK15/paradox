import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import twilio from 'twilio';
import { WebSocket, WebSocketServer } from 'ws';
import { greeting, reply, rewriteLine, type Action, type State } from '../src/story.ts';

const prefix = '/api/twilio/';
const phoneNumber = /^\+[1-9]\d{7,14}$/;
const callSid = /^CA[a-f0-9]{32}$/i;
const relaySid = /^VX[a-f0-9]{32}$/i;
const attemptId = /^[a-f0-9]{32}$/;
const hour = 60 * 60 * 1000;
const callSeconds = 22 * 60;
const terminalProviderStatuses = new Set(['completed', 'canceled', 'failed', 'busy', 'no-answer']);

type Answer = ReturnType<typeof reply>;
type VoiceOptions = {
  getState: (roomId: string) => State | null;
  notifyRoom: (roomId: string) => void;
  answer?: (state: State, input: string, signal?: AbortSignal) => Promise<Answer>;
};

type Phase = 'dialing' | 'ringing' | 'connecting' | 'connected' | 'reconnecting' | 'ending' | 'ended' | 'failed';
type Attempt = {
  id: string;
  room: string;
  destinationKey: string;
  state: Phase;
  callSid?: string;
  relaySid?: string;
  socket?: WebSocket;
  acknowledged: boolean;
  answered: boolean;
  providerSequence: number;
  sequence: number;
  revision: number;
  turn?: AbortController;
  replayUntil: number;
  proposal?: Action;
  proposalId?: string;
  caption?: string;
  speechErrors: number;
  deadline?: NodeJS.Timeout;
  cue?: NodeJS.Timeout;
  idle?: NodeJS.Timeout;
  closing?: NodeJS.Timeout;
  reconnecting?: NodeJS.Timeout;
  stopping?: NodeJS.Timeout;
  stoppingRest: boolean;
};

type Form = Record<string, string | string[]>;

function readConfig() {
  const account = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  const rateSecret = process.env.TWILIO_RATE_SECRET;
  const origin = process.env.TWILIO_PUBLIC_URL;
  const allowed = new Set(process.env.TWILIO_ALLOWED_TO?.split(',').map(value => value.trim()).filter(Boolean));
  const judgeCode = process.env.TWILIO_JUDGE_CODE?.trim() || undefined;
  const judgePrefixes = process.env.TWILIO_JUDGE_TO_PREFIXES?.split(',').map(value => value.trim()).filter(Boolean) ?? [];
  const judge = judgeCode && judgeCode.length >= 20 && judgePrefixes.length
    && judgePrefixes.every(value => /^\+[1-9]\d{0,5}$/.test(value))
    ? { code: judgeCode, prefixes: judgePrefixes } : null;
  const voice = process.env.TWILIO_VOICE?.trim() || undefined;
  if (!account || !/^AC[a-f0-9]{32}$/i.test(account) || !auth || !/^[a-f0-9]{32}$/i.test(auth)
    || !from || !phoneNumber.test(from) || !rateSecret || rateSecret.length < 32 || rateSecret === auth
    || !origin || (!allowed.size && !judge) || [...allowed].some(value => !phoneNumber.test(value) || value === from)) return null;
  try {
    const publicUrl = new URL(origin);
    if (publicUrl.protocol !== 'https:' || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash
      || publicUrl.username || publicUrl.password) return null;
    return { account, auth, from, rateSecret, allowed, judge, voice, origin: publicUrl.origin };
  } catch {
    return null;
  }
}

function later(ms: number, run: () => void) {
  const timer = setTimeout(run, ms);
  timer.unref();
  return timer;
}

function active(attempt: Attempt) {
  return attempt.state !== 'ended' && attempt.state !== 'failed';
}

function field(form: Form, name: string) {
  const value = form[name];
  return typeof value === 'string' ? value : undefined;
}

async function readForm(req: IncomingMessage): Promise<Form | null> {
  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/x-www-form-urlencoded') return null;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > 12_288) {
      req.resume();
      return null;
    }
    chunks.push(buffer);
  }
  const form: Form = Object.create(null);
  for (const [key, value] of new URLSearchParams(Buffer.concat(chunks).toString('utf8'))) {
    const previous = form[key];
    form[key] = previous === undefined ? value : [previous].flat().concat(value);
  }
  return form;
}

function sendHttp(res: ServerResponse, status: number, body = '', contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-store' });
  res.end(body);
}

export function createVoice(options: VoiceOptions) {
  const config = readConfig();
  const client = config ? twilio(config.account, config.auth, { timeout: 10_000, autoRetry: false, logLevel: 'error' }) : null;
  const server = new WebSocketServer({ noServer: true, maxPayload: 8_192, perMessageDeflate: false });
  const byRoom = new Map<string, Attempt>();
  const byId = new Map<string, Attempt>();
  const destinationStarts = new Map<string, number[]>();
  let starts: number[] = [];

  function destinationKey(to: string) {
    return createHmac('sha256', config!.rateSecret).update(to).digest('hex');
  }

  function invalidate(attempt: Attempt) {
    attempt.turn?.abort();
    attempt.turn = undefined;
    attempt.proposal = undefined;
    attempt.proposalId = undefined;
    attempt.caption = undefined;
    clearTimeout(attempt.cue);
    clearTimeout(attempt.idle);
  }

  function finish(attempt: Attempt, state: 'ended' | 'failed') {
    if (!active(attempt)) return;
    invalidate(attempt);
    clearTimeout(attempt.deadline);
    clearTimeout(attempt.closing);
    clearTimeout(attempt.reconnecting);
    clearTimeout(attempt.stopping);
    attempt.state = state;
    attempt.socket?.close(1000);
    attempt.socket = undefined;
    options.notifyRoom(attempt.room);
    later(30 * 60 * 1000, () => {
      byId.delete(attempt.id);
      if (byRoom.get(attempt.room) === attempt) byRoom.delete(attempt.room);
    });
  }

  async function stopProvider(attempt: Attempt) {
    if (!client || !attempt.callSid || !active(attempt) || attempt.stoppingRest) return;
    attempt.stoppingRest = true;
    const call = client.calls(attempt.callSid);
    try {
      const updated = await call.update({ status: attempt.answered ? 'completed' : 'canceled' })
        .catch(() => call.update({ status: 'completed' }));
      if (terminalProviderStatuses.has(updated.status)) finish(attempt, 'ended');
    } catch {
      // The signed final status or local deadline will settle the attempt if Twilio is unreachable.
    } finally {
      attempt.stoppingRest = false;
    }
  }

  function send(socket: WebSocket, message: object) {
    if (socket.readyState !== WebSocket.OPEN) return false;
    if (socket.bufferedAmount > 16_384) {
      socket.terminate();
      return false;
    }
    socket.send(JSON.stringify(message), error => {
      if (error) socket.terminate();
    });
    return true;
  }

  function end(attempt: Attempt) {
    if (!active(attempt) || attempt.state === 'ending') return;
    attempt.state = 'ending';
    invalidate(attempt);
    clearTimeout(attempt.closing);
    clearTimeout(attempt.reconnecting);
    const sent = attempt.socket && send(attempt.socket, { type: 'end' });
    if (sent) attempt.stopping = later(600, () => { void stopProvider(attempt); });
    else void stopProvider(attempt);
    options.notifyRoom(attempt.room);
  }

  function estimateSpeechMs(line: string) {
    return Math.min(10_000, Math.max(1_300, line.trim().split(/\s+/).length * 420 + 600));
  }

  function watchSilence(attempt: Attempt, afterMs = 0, cue = true) {
    clearTimeout(attempt.cue);
    clearTimeout(attempt.idle);
    if (cue) {
      attempt.cue = later(afterMs + 15_000, () => {
        const state = options.getState(attempt.room);
        if (state && !state.ending) speak(attempt, state, "I'll stay on while you check the desk.", attempt.proposal, false);
      });
    }
    attempt.idle = later(afterMs + 90_000, () => end(attempt));
  }

  function speak(attempt: Attempt, state: State, line: string, proposal?: Action, cue = true, hold = false) {
    const current = options.getState(attempt.room);
    if (!current || current.sequence !== state.sequence || attempt.sequence !== current.sequence
      || (hold ? current.ending?.choice !== 'Hold' : current.ending !== null)
      || !line.trim() || !attempt.socket || attempt.state !== 'connected') return false;
    if (!send(attempt.socket, { type: 'text', token: line, last: true, interruptible: true, preemptible: true })) return false;
    attempt.caption = line;
    if (proposal !== attempt.proposal) attempt.proposalId = proposal ? randomBytes(16).toString('hex') : undefined;
    attempt.proposal = proposal;
    options.notifyRoom(attempt.room);
    if (!hold && cue) watchSilence(attempt, estimateSpeechMs(line));
    return true;
  }

  function onState(roomId: string) {
    const attempt = byRoom.get(roomId);
    if (!attempt || !active(attempt) || attempt.state === 'ending') return;
    const state = options.getState(roomId);
    if (!state) {
      end(attempt);
      return;
    }
    if (state.sequence === attempt.sequence) return;
    invalidate(attempt);
    const changed = state.revision !== attempt.revision;
    attempt.sequence = state.sequence;
    attempt.revision = state.revision;
    if (state.ending) {
      const line = state.ending.choice === 'Hold' ? state.ending.closingLine : null;
      if (line && speak(attempt, state, line, undefined, false, true)) {
        attempt.closing = later(estimateSpeechMs(line), () => end(attempt));
      } else end(attempt);
    } else if (changed) {
      speak(attempt, state, rewriteLine(state));
    }
  }

  async function start(roomId: string, to: string, judgeCode = '') {
    if (!config || !client) throw new Error('Phone play is unavailable.');
    const state = options.getState(roomId);
    if (!state || state.ending) throw new Error('This shift is closed.');
    const judge = config.judge;
    const admitted = judge && judgeCode.length >= 20 && judgeCode.length <= 256 &&
      judge.prefixes.some(prefix => to.startsWith(prefix)) &&
      timingSafeEqual(Buffer.from(destinationKey(judgeCode), 'hex'), Buffer.from(destinationKey(judge.code), 'hex'));
    if (!phoneNumber.test(to) || to === config.from || (!config.allowed.has(to) && !admitted)) {
      throw new Error('This number is outside the approved phone route.');
    }
    if (activeRoom(roomId)) return;

    const key = destinationKey(to);
    const now = Date.now();
    starts = starts.filter(time => now - time < hour);
    const recent = (destinationStarts.get(key) ?? []).filter(time => now - time < hour);
    if (starts.length >= 12 || recent.length >= 3 || (recent.length && now - recent[recent.length - 1]! < 30_000)
      || [...byRoom.values()].filter(active).length >= 3
      || [...byRoom.values()].some(attempt => active(attempt) && attempt.destinationKey === key)) {
      throw new Error('A phone limit is active. Try again later or use text.');
    }
    starts.push(now);
    destinationStarts.set(key, [...recent, now]);
    const attempt: Attempt = {
      id: randomBytes(16).toString('hex'), room: roomId, destinationKey: key, state: 'dialing',
      acknowledged: false, answered: false, sequence: state.sequence, revision: state.revision,
      providerSequence: -1, replayUntil: 0, speechErrors: 0, stoppingRest: false,
    };
    byRoom.set(roomId, attempt);
    byId.set(attempt.id, attempt);
    attempt.deadline = later(60_000, () => {
      end(attempt);
      attempt.deadline = later((callSeconds + 15) * 1_000, () => finish(attempt, 'failed'));
    });
    options.notifyRoom(roomId);

    let sid: string;
    try {
      const call = await client.calls.create({
        to, from: config.from, url: endpoint('answer', attempt), method: 'POST',
        statusCallback: endpoint('status', attempt), statusCallbackMethod: 'POST',
        statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
        timeout: 25, timeLimit: callSeconds, record: false,
      });
      sid = call.sid;
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
      if (!attempt.callSid && typeof status === 'number' && status >= 400 && status < 500 && status !== 408) {
        finish(attempt, 'failed');
        throw new Error('The phone provider could not place the call.');
      }
      // Network timeouts can hide successful creates. Let the existing attempt reconcile or expire.
      if (!attempt.callSid) throw new Error('The call may still be connecting. Use text or wait for its status.');
      return;
    }
    if (!callSid.test(sid) || (attempt.callSid && attempt.callSid !== sid)) {
      end(attempt);
      if (callSid.test(sid)) void client.calls(sid).update({ status: 'completed' }).catch(() => {});
      throw new Error('The phone provider returned an inconsistent call.');
    }
    attempt.callSid = sid;
    if (attempt.state === 'ending') void stopProvider(attempt);
  }

  function activeRoom(roomId: string) {
    const attempt = byRoom.get(roomId);
    return attempt && active(attempt);
  }

  function status(roomId: string) {
    const attempt = byRoom.get(roomId);
    if (!attempt) return { state: 'idle' };
    const { state, caption, proposal, proposalId, revision } = attempt;
    return { state, caption, proposal, proposalId, revision };
  }

  function stop(roomId: string) {
    const attempt = byRoom.get(roomId);
    if (attempt) end(attempt);
  }

  function endpoint(path: string, attempt?: Attempt) {
    return `${config!.origin}${prefix}${path}${attempt ? `?attempt=${attempt.id}` : ''}`;
  }

  function authentic(req: IncomingMessage, form: Form, websocket = false) {
    if (!config || !req.url?.startsWith('/') || req.url.startsWith('//')) return false;
    const signature = req.headers['x-twilio-signature'];
    if (typeof signature !== 'string' || signature.length > 128) return false;
    const origin = websocket ? config.origin.replace(/^https:/, 'wss:') : config.origin;
    const publicUrl = origin + req.url;
    return twilio.validateRequest(config.auth, signature, publicUrl, form)
      || (websocket && twilio.validateRequest(config.auth, signature, `${publicUrl}/`, form));
  }

  function bindWebhook(attempt: Attempt, form: Form) {
    const sid = field(form, 'CallSid');
    const to = field(form, 'To');
    if (!sid || !callSid.test(sid) || (attempt.callSid && attempt.callSid !== sid)
      || !to || !phoneNumber.test(to) || destinationKey(to) !== attempt.destinationKey
      || field(form, 'From') !== config!.from || field(form, 'AccountSid') !== config!.account) return false;
    attempt.callSid = sid;
    return true;
  }

  function progress(attempt: Attempt, form: Form) {
    const rawSequence = field(form, 'SequenceNumber');
    const providerState = field(form, 'CallStatus');
    if (!rawSequence || !/^\d{1,9}$/.test(rawSequence) || !providerState || !active(attempt)) return;
    const sequence = Number(rawSequence);
    if (!terminalProviderStatuses.has(providerState) && !['queued', 'initiated', 'ringing', 'in-progress'].includes(providerState)) return;
    if (sequence <= attempt.providerSequence) return;
    attempt.providerSequence = sequence;
    if (terminalProviderStatuses.has(providerState)) {
      finish(attempt, providerState === 'failed' ? 'failed' : 'ended');
      return;
    }
    if (providerState === 'in-progress') attempt.answered = true;
    if (attempt.state === 'ending') void stopProvider(attempt);
    if ((attempt.state === 'dialing' || attempt.state === 'ringing') && providerState === 'in-progress') {
      attempt.state = 'connecting';
    } else if (attempt.state === 'dialing' && providerState === 'ringing') {
      attempt.state = 'ringing';
    }
    options.notifyRoom(attempt.room);
  }

  async function http(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (!['answer', 'ack', 'status', 'finished'].some(path => url.pathname === prefix + path)) return false;
    if (!config || req.method !== 'POST') {
      sendHttp(res, 404);
      return true;
    }
    let form: Form | null;
    try {
      form = await readForm(req);
    } catch {
      form = null;
    }
    if (!form || !authentic(req, form)) {
      sendHttp(res, 403);
      return true;
    }
    const id = url.searchParams.get('attempt');
    const attempt = id && attemptId.test(id) ? byId.get(id) : undefined;
    if (!attempt || !bindWebhook(attempt, form)) {
      sendHttp(res, 404);
      return true;
    }
    if (url.pathname === prefix + 'status') {
      progress(attempt, form);
      sendHttp(res, 204);
      return true;
    }

    const response = new twilio.twiml.VoiceResponse();
    const room = options.getState(attempt.room);
    if (url.pathname === prefix + 'finished') {
      end(attempt);
    } else if (active(attempt) && attempt.state !== 'ending' && room && !room.ending) {
      attempt.answered = true;
      if (url.pathname === prefix + 'answer' && !attempt.acknowledged) {
        attempt.state = 'connecting';
        options.notifyRoom(attempt.room);
        response.gather({ action: endpoint('ack', attempt), method: 'POST', input: ['dtmf'],
          numDigits: 1, timeout: 8, actionOnEmptyResult: true })
          .say('If you requested this game call, press 1.');
      } else if (url.pathname === prefix + 'ack' && field(form, 'Digits') === '1' && !attempt.relaySid) {
        attempt.acknowledged = true;
        const relay = {
          url: endpoint('relay').replace(/^https:/, 'wss:'),
          language: 'en-GB', voice: config.voice, interruptible: 'speech', reportInputDuringAgentSpeech: 'speech',
          preemptible: true, applicationReconnect: true, hints: 'Evelyn,Daniel,annex,chamber,hold,release',
        };
        const connect = response.connect({ action: endpoint('finished', attempt), method: 'POST' });
        // The SDK serializes all attributes, but its declarations predate the speech selector and reconnect option.
        connect.conversationRelay(relay as unknown as Parameters<typeof connect.conversationRelay>[0])
          .parameter({ name: 'attempt', value: attempt.id });
      }
    }
    response.hangup();
    sendHttp(res, 200, response.toString(), 'text/xml; charset=utf-8');
    return true;
  }

  function acceptSetup(socket: WebSocket, payload: Record<string, unknown>) {
    const { customParameters, callSid: sid, sessionId, accountSid } = payload;
    if (accountSid !== config?.account || typeof sid !== 'string' || typeof sessionId !== 'string'
      || !relaySid.test(sessionId) || !customParameters || typeof customParameters !== 'object'
      || !('attempt' in customParameters) || typeof customParameters.attempt !== 'string') return;
    const attempt = byId.get(customParameters.attempt);
    if (!attempt || !active(attempt) || attempt.state === 'ending' || !attempt.acknowledged || attempt.callSid !== sid
      || (attempt.relaySid && (attempt.relaySid !== sessionId || payload.connectionType !== 'reconnect'))) return;
    const reconnect = Boolean(attempt.relaySid);
    const state = options.getState(attempt.room);
    if (!state || state.ending) {
      send(socket, { type: 'end' });
      end(attempt);
      return;
    }
    invalidate(attempt);
    clearTimeout(attempt.reconnecting);
    attempt.socket?.close(1000);
    attempt.socket = socket;
    attempt.relaySid = sessionId;
    attempt.state = 'connected';
    attempt.sequence = state.sequence;
    attempt.revision = state.revision;
    attempt.replayUntil = reconnect ? Date.now() + 1_200 : 0;
    if (!reconnect) {
      clearTimeout(attempt.deadline);
      attempt.deadline = later(callSeconds * 1_000, () => {
        end(attempt);
        attempt.deadline = later(15_000, () => finish(attempt, 'failed'));
      });
    }
    speak(attempt, state, reconnect ? rewriteLine(state) : greeting(state));
    return attempt;
  }

  async function respond(attempt: Attempt, socket: WebSocket, input: string) {
    const state = options.getState(attempt.room);
    if (!state || state.ending || attempt.socket !== socket || attempt.state !== 'connected') return;
    if (state.sequence !== attempt.sequence) {
      onState(attempt.room);
      return;
    }
    invalidate(attempt);
    const turn = new AbortController();
    attempt.turn = turn;
    const fallback = reply(state, input);
    const answer = options.answer;
    let result = fallback;
    if (answer) {
      let timeout: NodeJS.Timeout | undefined;
      const processing = new AbortController();
      const abort = () => processing.abort();
      turn.signal.addEventListener('abort', abort, { once: true });
      try {
        result = await Promise.race([
          Promise.resolve().then(() => answer(state, input, processing.signal)),
          new Promise<Answer>(resolve => { timeout = later(850, () => { resolve(fallback); processing.abort(); }); }),
        ]);
      } catch {
        result = fallback;
      } finally {
        clearTimeout(timeout);
        turn.signal.removeEventListener('abort', abort);
      }
    }
    if (attempt.turn !== turn || turn.signal.aborted || attempt.socket !== socket) return;
    if (!speak(attempt, state, result.text, result.proposal)) onState(attempt.room);
  }

  function relayMessage(socket: WebSocket) {
    let attempt: Attempt | undefined;
    const setupTimeout = later(5_000, () => socket.close(1008));
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(setupTimeout);
      if (!attempt || attempt.socket !== socket || !active(attempt)) return;
      attempt.socket = undefined;
      invalidate(attempt);
      if (attempt.state === 'ending') return;
      if (options.getState(attempt.room)?.ending) end(attempt);
      else {
        attempt.state = 'reconnecting';
        options.notifyRoom(attempt.room);
        const abandoned = attempt;
        attempt.reconnecting = later(16_000, () => end(abandoned));
      }
    });
    socket.on('message', (message, binary) => {
      if (binary) { socket.close(1008); return; }
      let data: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(message.toString());
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        data = parsed as Record<string, unknown>;
      } catch {
        socket.close(1008);
        return;
      }
      if (!attempt) {
        if (data.type === 'setup') attempt = acceptSetup(socket, data);
        if (attempt) clearTimeout(setupTimeout);
        else socket.close(1008);
        return;
      }
      if (attempt.socket !== socket || attempt.state !== 'connected') return;
      if (data.type === 'interrupt') {
        const played = data.utteranceUntilInterrupt;
        const prefix = typeof played === 'string' && attempt.caption?.startsWith(played) ? played : undefined;
        invalidate(attempt);
        attempt.caption = prefix;
        options.notifyRoom(attempt.room);
        if (!options.getState(attempt.room)?.ending) watchSilence(attempt);
      } else if (data.type === 'prompt' && data.last === true && typeof data.voicePrompt === 'string'
        && Date.now() >= attempt.replayUntil) {
        const input = data.voicePrompt.trim();
        const receiving = attempt;
        if (input) void respond(receiving, socket, input.slice(0, 400)).catch(() => end(receiving));
      } else if (data.type === 'error') {
        if (attempt.speechErrors > 0) end(attempt);
        else {
          attempt.speechErrors += 1;
          invalidate(attempt);
          const state = options.getState(attempt.room);
          if (state && !state.ending) speak(attempt, state, 'Try that again, or use text at the desk.');
          else end(attempt);
        }
      }
    });
  }

  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, url: URL) {
    if (url.pathname !== prefix + 'relay') return false;
    if (req.method !== 'GET' || url.search || !authentic(req, {}, true)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return true;
    }
    server.handleUpgrade(req, socket, head, relayMessage);
    return true;
  }

  return { available: Boolean(config), judgeAccess: Boolean(config?.judge), start, status, stop, onState, http, upgrade };
}
