import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import twilio from 'twilio';
import { WebSocket } from 'ws';
import { applyAction, greeting, initialState, reply, rewriteLine } from '../src/story.ts';
import { createVoice } from '../server/voice.ts';

test('signed Twilio callbacks and Relay keep one call current through a rewrite and Release', { timeout: 10_000 }, async t => {
  const account = 'AC' + 'a'.repeat(32);
  const auth = 'b'.repeat(32);
  const callSid = 'CA' + 'c'.repeat(32);
  const relaySid = 'VX' + 'd'.repeat(32);
  const from = '+12025550101';
  const to = '+12025550102';
  const origin = 'https://paradox.example';
  const environment = {
    TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: auth, TWILIO_FROM: from,
    TWILIO_PUBLIC_URL: origin, TWILIO_ALLOWED_TO: to, TWILIO_RATE_SECRET: 'test-rate-key-'.repeat(3),
  };
  for (const [name, value] of Object.entries(environment)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  const requestSeen = Promise.withResolvers<Record<string, string>>();
  const allowResponse = Promise.withResolvers<void>();
  const request = t.mock.method(twilio.RequestClient.prototype, 'request', async (
    { data, uri }: Parameters<twilio.RequestClient['request']>[0],
  ) => {
    if (uri.endsWith('/Calls.json')) {
      requestSeen.resolve(data as Record<string, string>);
      await allowResponse.promise;
      return { statusCode: 201, body: JSON.stringify({ sid: callSid, status: 'queued' }) };
    }
    assert.ok(uri.endsWith(`/Calls/${callSid}.json`));
    return { statusCode: 200, body: JSON.stringify({ sid: callSid, status: 'completed' }) };
  });

  let story = initialState();
  const delayed = Promise.withResolvers<ReturnType<typeof reply>>();
  const slowTurn = Promise.withResolvers<AbortSignal | undefined>();
  const voice = createVoice({
    getState: () => story, notifyRoom: () => {},
    answer: async (state, input, signal) => {
      if (input === 'Wait while I read') {
        slowTurn.resolve(signal);
        return delayed.promise;
      }
      return reply(state, input);
    },
  });
  assert.equal(voice.available, true);

  const sockets = new Set<WebSocket>();
  const server = createServer((req, res) => {
    void voice.http(req, res, new URL(req.url!, origin)).then(handled => {
      if (!handled) res.writeHead(404).end();
    }).catch(() => res.writeHead(500).end());
  });
  server.on('upgrade', (req, socket, head) => {
    if (!voice.upgrade(req, socket, head, new URL(req.url!, origin))) socket.destroy();
  });
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const endpoint = `127.0.0.1:${address.port}`;
  const providerForm = { AccountSid: account, CallSid: callSid, From: from, To: to };

  function post(path: string, form: Record<string, string>, signed = true) {
    return fetch(`http://${endpoint}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-twilio-signature': signed ? twilio.getExpectedTwilioSignature(auth, origin + path, form) : 'invalid',
      },
      body: new URLSearchParams(form),
    });
  }

  function connect(signed = true) {
    const path = '/api/twilio/relay';
    const signature = signed ? twilio.getExpectedTwilioSignature(auth, 'wss://paradox.example' + path, {}) : 'invalid';
    const socket = new WebSocket(`ws://${endpoint}${path}`, { headers: { 'x-twilio-signature': signature } });
    sockets.add(socket);
    return socket;
  }

  async function getMessage(socket: WebSocket, send: () => void) {
    const next = once(socket, 'message');
    send();
    const [value] = await next;
    return JSON.parse(value.toString()) as { type: string; token?: string };
  }

  await assert.rejects(voice.start('desk', '+12025550103'), /outside/);
  const placing = voice.start('desk', to);
  const data = await requestSeen.promise;
  assert.equal(data.To, to);
  assert.equal(String(data.Record), 'false');
  await voice.start('desk', to);
  await assert.rejects(voice.start('other room', to), /phone limit/);
  assert.equal(request.mock.callCount(), 1);

  const answerUrl = new URL(data.Url!);
  const { search } = answerUrl;
  const id = answerUrl.searchParams.get('attempt');
  const answerPath = answerUrl.pathname + search;
  const forged = await post(answerPath, providerForm, false);
  assert.equal(forged.status, 403);
  await forged.text();
  const wrongRecipient = await post(answerPath, { ...providerForm, To: from });
  assert.equal(wrongRecipient.status, 404);
  await wrongRecipient.text();
  const answer = await post(answerPath, providerForm);
  assert.equal(answer.status, 200);
  assert.match(await answer.text(), /<Gather[^>]*numDigits="1"/);
  const ack = await post(`/api/twilio/ack${search}`, { ...providerForm, Digits: '1' });
  const ackXml = await ack.text();
  assert.match(ackXml, /<ConversationRelay[^>]*applicationReconnect="true"/);
  assert.match(ackXml, /reportInputDuringAgentSpeech="speech"/);
  allowResponse.resolve();
  await placing;

  const impostor = connect(false);
  const [denied] = await once(impostor, 'error');
  assert.match(denied.message, /403/);

  // The assignment can change while the handset is still ringing.
  story = applyAction(story, { kind: 'assignment', value: 'Annex' });
  voice.onState('desk');
  const socket = connect();
  await once(socket, 'open');
  const setup = { type: 'setup', accountSid: account, callSid, sessionId: relaySid, customParameters: { attempt: id } };
  const opening = await getMessage(socket, () => socket.send(JSON.stringify(setup)));
  assert.equal(opening.token, greeting(story));
  assert.equal(voice.status('desk').state, 'connected');

  const heard = greeting(story).slice(0, 12);
  socket.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: heard, durationUntilInterruptMs: 250 }));
  for (let i = 0; i < 10 && voice.status('desk').caption !== heard; i += 1) await delay(20);
  assert.equal(voice.status('desk').caption, heard);
  assert.equal(story.revision, 1);

  const proposal = await getMessage(socket, () => socket.send(JSON.stringify({ type: 'prompt', voicePrompt: 'Move Daniel to the chamber', last: true })));
  assert.equal(proposal.type, 'text');
  assert.deepEqual(voice.status('desk').proposal, { kind: 'assignment', value: 'Chamber' });
  assert.equal(story.revision, 1);
  story = applyAction(story, { kind: 'test', value: 'Cancel' });
  const revised = await getMessage(socket, () => voice.onState('desk'));
  assert.equal(revised.token, rewriteLine(story));
  assert.equal(voice.status('desk').proposal, undefined);

  const disconnected = once(socket, 'close');
  socket.terminate();
  await disconnected;
  for (let i = 0; i < 10 && voice.status('desk').state !== 'reconnecting'; i += 1) await delay(20);
  assert.equal(voice.status('desk').state, 'reconnecting');
  const resumed = connect();
  await once(resumed, 'open');
  assert.equal((await getMessage(resumed, () => resumed.send(JSON.stringify({ ...setup, connectionType: 'reconnect' })))).token, rewriteLine(story));
  await delay(1_250);

  resumed.send(JSON.stringify({ type: 'prompt', voicePrompt: 'Wait while I read', last: true }));
  const signal = await slowTurn.promise;
  const revision = story.revision;
  story = applyAction(story, { kind: 'seal', value: 'Release' });
  const ended = await getMessage(resumed, () => voice.onState('desk'));
  assert.deepEqual(ended, { type: 'end' });
  assert.equal(signal?.aborted, true);
  const afterRelease: string[] = [];
  resumed.on('message', message => afterRelease.push(message.toString()));
  delayed.resolve({ text: 'This stale line must never be sent.' });
  await delay(10);
  assert.deepEqual(afterRelease, []);
  assert.equal(story.revision, revision);
  assert.equal(voice.status('desk').caption, undefined);

  const finished = await post(`/api/twilio/finished${search}`, providerForm);
  assert.match(await finished.text(), /<Hangup/);
  const done = await post(`/api/twilio/status${search}`, { ...providerForm, CallStatus: 'completed', SequenceNumber: '3' });
  assert.equal(done.status, 204);
  const late = await post(`/api/twilio/status${search}`, { ...providerForm, CallStatus: 'ringing', SequenceNumber: '1' });
  assert.equal(late.status, 204);
  assert.equal(voice.status('desk').state, 'ended');
});
