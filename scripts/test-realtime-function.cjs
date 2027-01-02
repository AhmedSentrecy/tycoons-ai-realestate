const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

async function loadHandler() {
  const modulePath = path.resolve(__dirname, '../netlify/functions/openai-realtime-connect.js');
  const moduleUrl = `${pathToFileURL(modulePath).href}?test=${Date.now()}-${Math.random()}`;
  const loaded = await import(moduleUrl);
  return loaded.handler;
}

async function run() {
  process.env.OPENAI_LIVE_MODEL = 'gpt-live-1';
  process.env.OPENAI_LIVE_BACKEND_MODEL = 'gpt-5.6-terra';
  delete process.env.OPENAI_API_KEY;
  let handler = await loadHandler();

  const health = await handler({ httpMethod: 'GET', headers: {}, body: '' });
  assert.equal(health.statusCode, 200);
  const healthBody = JSON.parse(health.body);
  assert.deepEqual(Object.keys(healthBody).sort(), ['ok', 'service'], 'nothing about our setup is public');
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.service, 'openai-live-connect');

  const options = await handler({ httpMethod: 'OPTIONS', headers: {}, body: '' });
  assert.equal(options.statusCode, 204);

  const method = await handler({ httpMethod: 'PUT', headers: {}, body: '' });
  assert.equal(method.statusCode, 405);

  const missingKey = await handler({ httpMethod: 'POST', headers: { origin: 'https://tycoons-inv.com' }, body: 'v=0\r\n' });
  assert.equal(missingKey.statusCode, 500);

  process.env.OPENAI_API_KEY = 'test-key';
  handler = await loadHandler();

  const invalidSdp = await handler({
    httpMethod: 'POST',
    headers: { origin: 'https://tycoons-inv.com', 'content-type': 'application/sdp' },
    body: 'not-an-sdp'
  });
  assert.equal(invalidSdp.statusCode, 400);

  const validSdp = [
    'v=0',
    'o=- 0 0 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=rtpmap:111 opus/48000/2',
    'a=ice-ufrag:test',
    'a=ice-pwd:test-password',
    'a=fingerprint:sha-256 00:11:22:33:44:55:66:77'
  ].join('\r\n') + '\r\n';

  let capturedUrl;
  let capturedOptions;
  global.fetch = async (url, options) => {
    if (String(url).endsWith('/api/tycoons/brain/guest')) {
      assert.equal(options.body, undefined);
      assert.equal(options.headers, undefined);
      return Response.json({ allowed: false, instruction: 'GUEST-MAP-DENY' });
    }
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 201,
      headers: {
        get(name) {
          if (String(name).toLowerCase() === 'content-type') return 'application/json; charset=utf-8';
          return null;
        }
      },
      text: async () => JSON.stringify({
        session: { id: 'live_test' },
        transport: { type: 'webrtc', sdp: 'v=0\r\ns=answer\r\n' }
      })
    };
  };

  const connected = await handler({
    httpMethod: 'POST',
    headers: { origin: 'https://tycoons-inv.com', 'content-type': 'application/json' },
    body: JSON.stringify({ sdp: validSdp })
  });

  assert.equal(connected.statusCode, 201);
  assert.equal(capturedUrl, 'https://api.openai.com/v1/live/sessions');
  assert.equal(capturedOptions.headers['Content-Type'], 'application/json');
  const request = JSON.parse(capturedOptions.body);
  assert.equal(request.transport.type, 'webrtc');
  assert.equal(request.transport.sdp, validSdp);
  assert.equal(request.session.model, 'gpt-live-1');
  assert.equal(request.session.audio.output.voice, 'marin');
  assert.equal(request.session.delegation.type, 'responses');
  assert.equal(request.session.delegation.responses.model, 'gpt-5.6-terra');
  // Configuration regression checks, not a substitute for spoken conversation evals.
  const livePrompt = request.session.instructions;
  const backendPrompt = request.session.delegation.responses.instructions;
  assert.match(livePrompt, /GUEST-MAP-DENY/);
  assert.match(backendPrompt, /GUEST-MAP-DENY/);
  assert.match(livePrompt, /سارة من Tycoons Investments/);
  assert.match(livePrompt, /أنا سارة، مساعدة ذكاء اصطناعي/, 'asked, she says at once that she is an AI');
  assert.match(livePrompt, /عمرك ما تدّعي إنك إنسانة/);
  assert.doesNotMatch(livePrompt + backendPrompt, /متذكرش تاريخ انتهاء|Never mention an offer end date|one or two relevant/);
  assert.match(livePrompt, /Backchannel policy:/);
  assert.match(livePrompt, /Interruption policy:/);
  assert.match(livePrompt, /Delegation policy:/);
  assert.match(livePrompt, /لا تعتبر السكوت موافقة/);
  assert.match(backendPrompt, /QUALIFICATION:/);
  assert.match(backendPrompt, /down payment separately from total price/);
  assert.match(backendPrompt, /purchase timeline separately from delivery date/);
  assert.match(backendPrompt, /Exclude the client's name, phone/);
  assert.match(backendPrompt, /that is not inventory evidence/);
  assert.match(backendPrompt, /Respect refusal and withdrawal/);
  assert.equal(request.session.store, false);
  assert.equal(
    request.session.delegation.responses.tools.some((tool) => tool.name === 'search_properties'),
    true
  );

  // A call costs money: other sites and scripts are refused before OpenAI is asked, and one visitor opens six in ten minutes.
  let asked = 0;
  const answerLive = global.fetch;
  global.fetch = (...args) => { asked += 1; return answerLive(...args); };
  for (const origin of [undefined, 'https://evil.example', 'https://tycoons-inv.com.evil.example']) {
    const refused = await handler({ httpMethod: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ sdp: validSdp }) });
    assert.equal(refused.statusCode, 403, String(origin));
  }
  assert.equal(asked, 0);
  const call = (ip) => handler({ httpMethod: 'POST', headers: { Origin: 'https://tycoons-inv.com', 'x-nf-client-connection-ip': ip, 'content-type': 'application/json' }, body: JSON.stringify({ sdp: validSdp }) });
  for (let i = 0; i < 6; i++) assert.equal((await call('1.1.1.1')).statusCode, 201);
  assert.equal((await call('1.1.1.1')).statusCode, 429);
  assert.equal((await call('2.2.2.2')).statusCode, 201, 'another visitor still can');

  // The lessons of the three channels: approved ones are read with the server's key, a slow or broken door never stops a call.
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
  let door, started;
  const withDoor = (answer) => async (url, options) => {
    if (String(url).includes('/rpc/brain_lessons')) { door = { url, options }; return answer(); }
    if (String(url).endsWith('/api/tycoons/brain/guest')) throw new Error('offline');
    started = JSON.parse(options.body).session.instructions;
    return answerLive(url, options);
  };
  const talk = async (answer, ip) => { handler = await loadHandler(); global.fetch = withDoor(answer); const done = await call(ip); return { done, started }; };
  const learned = await talk(async () => ({ ok: true, json: async () => [{ lesson: 'لو العميل سأل سؤالين، ردي على الاتنين.' }, { lesson: '' }] }), '3.3.3.3');
  assert.equal(learned.done.statusCode, 201);
  assert.match(learned.started, /No pin, coordinates, link or promise/);
  assert.match(learned.started, /\n- لو العميل سأل سؤالين، ردي على الاتنين\.$/);
  assert.deepEqual(JSON.parse(door.options.body), { p: { op: 'list', status: ['approved'], channels: ['shared', 'website'] } });
  for (const broken of [async () => { throw new Error('timeout'); }, async () => ({ ok: false, status: 500 }), async () => ({ ok: true, json: async () => [] })]) {
    const quiet = await talk(broken, '4.4.4.4');
    assert.equal(quiet.done.statusCode, 201);
    assert.doesNotMatch(quiet.started, /دروس من مكالمات/);
  }

  console.log('Realtime function tests passed');
}

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    process.env = ORIGINAL_ENV;
    global.fetch = ORIGINAL_FETCH;
  });
