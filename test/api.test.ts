import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { nodeHttp, normalizeNamespace, noteFilename, prepareMarkdown, publishMarkdown } from '../src/api.ts';

interface Answer {
  status: number;
  body: string;
}

const json = (status: number, body: object): Answer => ({ status, body: JSON.stringify(body) });

async function fakeServer(t: TestContext, answers: Answer[]) {
  const requests: object[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const { 'x-brewpage-client': client, 'x-owner-token': token, 'content-type': type } = request.headers;
    requests.push({ method: request.method, url: request.url, client, token, type, body: JSON.parse(Buffer.concat(chunks).toString()) });
    const answer = answers[requests.length - 1] ?? json(500, { message: 'unexpected request' });
    response.writeHead(answer.status).end(answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  return { requests, http: nodeHttp(`http://127.0.0.1:${port}`, httpRequest) };
}

const page = { namespace: 'my', id: 'abc', link: 'https://abc.brewpage.app/' };
const fresh = { namespace: 'my', id: 'new', link: 'https://new.brewpage.app/' };
const input = { content: '# Привет', filename: 'Note.md', namespace: 'my', ownerToken: 'tok', clientVersion: '1.0.0', existing: page };
const common = { client: 'joplin/1.0.0', token: 'tok', type: 'application/json' };
const put = { ...common, method: 'PUT', url: '/api/html/my/abc', body: { content: '# Привет', format: 'markdown' } };
const post = { ...common, method: 'POST', url: '/api/html?ns=my', body: { ...put.body, filename: 'Note.md' } };

const published = [
  {
    name: 'a first publish',
    input: { ...input, ownerToken: '', existing: undefined },
    answers: [json(201, { ...page, ownerToken: 'tok', manageUrl: 'https://brewpage.app/private' })],
    result: { ...page, ownerToken: 'tok' },
    requests: [{ ...post, token: undefined }],
  },
  { name: 'a published note', input, answers: [json(200, page)], result: { ...page, ownerToken: '' }, requests: [put] },
  ...[404, 410].map((status) => ({
    name: `a page gone with ${status}`,
    input,
    answers: [json(status, { message: 'gone' }), json(201, fresh)],
    result: { ...fresh, ownerToken: '' },
    requests: [put, post],
  })),
  {
    name: 'a changed namespace',
    input: { ...input, namespace: 'team' },
    answers: [json(201, { ...fresh, namespace: 'team' })],
    result: { ...fresh, namespace: 'team', ownerToken: '' },
    requests: [{ ...post, url: '/api/html?ns=team' }],
  },
];

for (const c of published) {
  test(`GIVEN ${c.name} WHEN publishing THEN requests and result match`, async (t) => {
    const server = await fakeServer(t, c.answers);
    const result = await publishMarkdown(c.input, server.http);
    assert.deepEqual({ result, requests: server.requests }, { result: c.result, requests: c.requests }, c.name);
  });
}

const limited = 'Rate limited. Retry after 60 s.';
const refused = [
  { name: '429 with the wait in its text', answer: json(429, { message: limited, retryAfterSeconds: 60 }), message: limited },
  { name: '429 with the wait in a field', answer: json(429, { message: 'Rate limited.', retryAfterSeconds: 60 }), message: limited },
  { name: '403', answer: json(403, { message: 'Wrong owner token' }), message: 'Wrong owner token' },
  { name: '502 without JSON', answer: { status: 502, body: '<html>' }, message: 'BrewPage answered HTTP 502.' },
  { name: '200 without JSON', answer: { status: 200, body: '' }, existing: undefined, message: 'BrewPage answered without a link.' },
];

for (const c of refused) {
  test(`GIVEN an answer ${c.name} WHEN publishing THEN one request and a clear error`, async (t) => {
    const server = await fakeServer(t, [c.answer]);
    const attempt = publishMarkdown({ ...input, ...('existing' in c ? { existing: c.existing } : {}) }, server.http);
    await assert.rejects(attempt, new Error(c.message), `${c.name}: error text`);
    assert.equal(server.requests.length, 1, `${c.name}: no second request`);
  });
}

const id = '0123456789abcdef0123456789abcdef';
const notes = [
  { name: 'plain text', title: 'Trip', body: 'Text', expected: '# Trip\n\nText' },
  { name: 'own heading', title: 'Trip', body: '# My trip\nText', expected: '# My trip\nText' },
  { name: 'no title', title: '', body: 'Text', expected: 'Text' },
  { name: 'only a stored image', title: 'Trip', body: `![a.png](:/${id})`, expected: '' },
  { name: 'stored images', title: '', body: `A![a](:/${id} "t")B<img src=":/${id}" width="5"/>C`, expected: 'ABC' },
  { name: 'internal links', title: '', body: `[file.pdf](:/${id}) [Note](:/${id}#part)`, expected: 'file.pdf Note' },
  { name: 'web addresses', title: '', body: '![a](https://a.test/a.png) [b](https://b.test)', expected: '![a](https://a.test/a.png) [b](https://b.test)' },
];

for (const c of notes) {
  test(`GIVEN a note with ${c.name} WHEN prepared THEN it is portable Markdown`, () => {
    assert.equal(prepareMarkdown(c.title, c.body), c.expected, c.name);
  });
}

test('GIVEN namespaces and titles WHEN normalized THEN the API accepts them', () => {
  const actual = { namespaces: [' Team-1 ', '', 'a b'].map(normalizeNamespace), files: ['a/b: c', '', 'Trip'].map(noteFilename) };
  const expected = { namespaces: ['team-1', 'my', null], files: ['a-b- c.md', 'note-brewpage.md', 'Trip.md'] };
  assert.deepEqual(actual, expected, 'normalized values');
});

test('GIVEN the release files WHEN versions are read THEN they are the same', () => {
  const version = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')).version;
  const expected = version('src/manifest.json');
  assert.deepEqual([version('package.json'), version('package-lock.json')], [expected, expected], 'package and lock version');
});
