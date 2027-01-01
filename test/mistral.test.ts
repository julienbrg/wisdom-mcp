import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../dist/config.js';
import { MistralService } from '../dist/corpus/mistral.service.js';

const service = () =>
  new MistralService({ get: () => 'fake' } as unknown as ConfigService<Env, true>);

function mockFetch(t: TestContext, reply: (request: number) => Response) {
  const starts: number[] = [];
  t.mock.method(globalThis, 'fetch', async () => {
    starts.push(Date.now());
    return reply(starts.length);
  });
  return starts;
}

const ok = (headers: Record<string, string> = {}) =>
  Response.json({ choices: [{ message: { content: '{}' } }] }, { headers });
const limited = (headers: Record<string, string> = {}) =>
  Response.json({ message: 'Rate limit exceeded' }, { status: 429, headers });

test('concurrent requests are spaced by the rate limit Mistral reports', async (t) => {
  const starts = mockFetch(t, () => ok({ 'x-ratelimit-limit-req-minute': '600' }));
  const mistral = service();
  const send = () => mistral.chatJson('', '', 1, { attempts: 2 });
  await send();
  await Promise.all([send(), send(), send()]);
  for (let i = 1; i < starts.length; i++) {
    assert.ok(starts[i] - starts[i - 1] >= 95, `request ${i} waited`);
  }
});

test('a rate-limited request holds back the other requests', async (t) => {
  const starts = mockFetch(t, (n) => (n === 1 ? limited({ 'retry-after': '0.2' }) : ok()));
  const mistral = service();
  const first = mistral.chatJson('', '', 1, { attempts: 2 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await Promise.all([first, mistral.chatJson('', '', 1, { attempts: 2 })]);
  assert.equal(starts.length, 3);
  assert.ok(starts[1] - starts[0] >= 195);
});

test('a request without retries fails at once when rate limited', async (t) => {
  const starts = mockFetch(t, () => limited());
  await assert.rejects(service().chatJson('', '', 1), /429/);
  assert.equal(starts.length, 1);
});
