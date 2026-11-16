import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: 'file::memory:',
  AUTH_SECRET: 'isolated-template-updates-test-secret',
  NODE_ENV: 'test',
  VITE_APP_URL: 'https://my-app.example.com',
});

const { fetchUpdates } = await import('../src/server/template-updates');
const { isNewerVersion } = await import('../src/config/template');

function mockFetch(body: unknown) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: URL | string) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return calls;
}

test('keeps well-formed items, drops foreign or unsafe links, tags with utm', async () => {
  const calls = mockFetch({
    code: 0,
    data: {
      items: [
        {
          version: '1.0.8',
          title: 'Affiliates',
          date: '2026-11-16T00:00:00Z',
          url: 'https://shipany.ai/zh/updates?template=shipany-tanstack#v1.0.8',
        },
        {
          version: '1.0.7',
          title: 'Bad link',
          date: '2026-10-28',
          url: 'javascript:alert(1)',
        },
        {
          version: '1.0.6',
          title: 'Elsewhere',
          date: '2026-10-12',
          url: 'https://evil.example.com/updates',
        },
        {
          version: '<b>',
          title: 'Bad version',
          date: '2026-10-01',
          url: 'https://shipany.ai/updates',
        },
      ],
    },
  });
  const items = await fetchUpdates('zh');
  assert.equal(calls.length, 1);
  const api = new URL(calls[0]);
  assert.equal(api.searchParams.get('template'), 'shipany-tanstack');
  assert.equal(api.searchParams.get('locale'), 'zh');
  assert.equal(items.length, 1);
  assert.equal(items[0].date, '2026-11-16');
  const link = new URL(items[0].url);
  assert.equal(link.hash, '#v1.0.8');
  assert.equal(link.searchParams.get('utm_source'), 'shipany-tanstack');
  assert.ok(!items[0].url.includes('my-app.example.com'));
  assert.equal(link.searchParams.get('utm_medium'), 'admin');

  // Cached: a second call doesn't hit the network.
  await fetchUpdates('zh');
  assert.equal(calls.length, 1);
});

test('a malformed response is an error, not an empty list', async () => {
  mockFetch({ code: -1, message: 'nope' });
  await assert.rejects(fetchUpdates('en'));
});

test('version comparison is numeric', () => {
  assert.ok(isNewerVersion('1.0.10', '1.0.9'));
  assert.ok(!isNewerVersion('1.0.8', '1.0.8'));
  assert.ok(!isNewerVersion('1.0.7', '1.0.8'));
});
