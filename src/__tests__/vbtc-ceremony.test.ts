import EC from 'elliptic';
import { VfxClient } from '../index';
import { Network } from '../constants';
import KeypairService from '../services/keypair-service';
import { ceremonySessionsToSign } from '../services/vbtc-ceremony';
import { Signer, SigningBatchItem, SigningRequest, sha256Hex } from '../signer';
import type { CeremonyPrepareResponse } from '../client/vbtc-v2-api-client';
import { installFetch } from './helpers/mock-fetch';

const curve = new EC.ec('secp256k1');
const keypairService = new KeypairService(Network.Testnet);
const privateKey = '47412619788fecb0ea0b152d1398e5ec742223d14dd8f46121b80cc0b1260ba5';
const ownerAddress = keypairService.addressFromPrivate(privateKey);
const publicKey = keypairService.publicFromPrivate(privateKey);

const derSign = (digestHex: string) =>
  Uint8Array.from(
    curve
      .keyFromPrivate(Buffer.from(privateKey, 'hex'))
      .sign(Buffer.from(digestHex, 'hex'), { canonical: true })
      .toDER(),
  );

const LEGACY = {
  start_message: 'S1.START',
  start_timestamp: 100,
  share_distribution_message: 'S1.SHARE',
  share_distribution_timestamp: 101,
};

/** A node past the full-content start: one more text per session, and one rerun session. */
const SESSIONS = [
  {
    session_id: 'S1',
    messages: [
      { key: 'start', message: 'S1.START', timestamp: 100 },
      { key: 'share_distribution', message: 'S1.SHARE', timestamp: 101 },
      { key: 'start_body', message: 'S1.BODY' },
    ],
  },
  {
    session_id: 'S2',
    messages: [
      { key: 'start', message: 'S2.START', timestamp: 102 },
      { key: 'share_distribution', message: 'S2.SHARE', timestamp: 103 },
      { key: 'start_body', message: 'S2.BODY' },
    ],
  },
];

function prepared(overrides: Partial<CeremonyPrepareResponse> = {}): CeremonyPrepareResponse {
  return {
    success: true,
    ceremony_id: 'CER_1',
    session_id: 'S1',
    messages_to_sign: LEGACY,
    validator_count: 5,
    threshold: 51,
    ...overrides,
  };
}

function installCreate(prep: CeremonyPrepareResponse) {
  return installFetch({
    '/btc/vbtc-v2/ceremony/prepare/': () => prep,
    '/btc/vbtc-v2/ceremony/execute/': () => ({ success: true }),
    '/btc/vbtc-v2/ceremony/CER_1/': () => ({ success: true, status: 'Completed', progress: 100 }),
    '/btc/vbtc-v2/create/prepare/': () => ({
      success: true,
      Hash: 'CREATE_HASH',
      SmartContractUID: 'SC_1',
      DepositAddress: 'tb1qdep',
    }),
    '/btc/vbtc-v2/create/send/': () => ({ success: true, Hash: 'CREATE_TX' }),
  });
}

const executeBody = (calls: Array<{ url: string; body?: unknown }>) =>
  calls.find((c) => c.url.includes('/ceremony/execute/'))!.body as Record<string, unknown>;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('vault creation signs every ceremony text it is given', () => {
  const client = new VfxClient('testnet');
  const create = (auth: { privateKey: string } | { signer: Signer }) =>
    client.createVbtcToken({
      ownerAddress,
      name: 'N',
      description: 'd',
      ticker: 'T',
      pollIntervalMs: 1,
      timeoutMs: 5000,
      ...auth,
    });

  test('an extra text and a rerun session are signed and returned in order, by key', async () => {
    const { calls } = installCreate(prepared({ sessions: SESSIONS }));

    await create({ privateKey });

    const body = executeBody(calls);
    const sig = (message: string) => client.getSignature(message, privateKey);
    expect(body.sessions).toEqual([
      {
        session_id: 'S1',
        signatures: [
          { key: 'start', signature: sig('S1.START'), timestamp: 100 },
          { key: 'share_distribution', signature: sig('S1.SHARE'), timestamp: 101 },
          { key: 'start_body', signature: sig('S1.BODY') },
        ],
      },
      {
        session_id: 'S2',
        signatures: [
          { key: 'start', signature: sig('S2.START'), timestamp: 102 },
          { key: 'share_distribution', signature: sig('S2.SHARE'), timestamp: 103 },
          { key: 'start_body', signature: sig('S2.BODY') },
        ],
      },
    ]);
    // The fields a Spyglass without `sessions` reads are still sent.
    expect(body.start_signature).toBe(sig('S1.START'));
    expect(body.start_timestamp).toBe(100);
    expect(body.share_distribution_signature).toBe(sig('S1.SHARE'));
    expect(body.share_distribution_timestamp).toBe(101);
  });

  test('an external signer gets every text as one flow, tagged with its key and attempt', async () => {
    installCreate(prepared({ sessions: SESSIONS }));
    const requests: SigningRequest[] = [];
    const signer: Signer = {
      address: ownerAddress,
      publicKey,
      signDigest(digestHex, request) {
        expect(sha256Hex(request!.message)).toBe(digestHex);
        requests.push(request!);
        return derSign(digestHex);
      },
    };

    await create({ signer });

    const ceremony = requests.filter((r) => r.kind === 'vbtc-ceremony');
    expect(
      ceremony.map(
        (r) => r.kind === 'vbtc-ceremony' && [r.sessionId, r.step, r.key, r.attempt, r.message, r.timestamp],
      ),
    ).toEqual([
      ['S1', 'start', 'start', 0, 'S1.START', 100],
      ['S1', 'share', 'share_distribution', 0, 'S1.SHARE', 101],
      ['S1', 'other', 'start_body', 0, 'S1.BODY', 100],
      ['S2', 'start', 'start', 1, 'S2.START', 102],
      ['S2', 'share', 'share_distribution', 1, 'S2.SHARE', 103],
      ['S2', 'other', 'start_body', 1, 'S2.BODY', 102],
    ]);
    expect(new Set(requests.map((r) => r.flowId)).size).toBe(1);
  });

  test('a batching signer gets every text of every session in one call, and its signatures go back by key', async () => {
    const { calls } = installCreate(prepared({ sessions: SESSIONS }));
    const batches: SigningBatchItem[][] = [];
    const signer: Signer = {
      address: ownerAddress,
      publicKey,
      signDigest(digestHex, request) {
        // The ownership proof and the create transaction are signed on their own; no ceremony text is.
        expect(request?.kind).not.toBe('vbtc-ceremony');
        return derSign(digestHex);
      },
      async signBatch(items) {
        batches.push(items);
        return items.map((item) => {
          expect(sha256Hex(item.request.message)).toBe(item.digestHex);
          return derSign(item.digestHex);
        });
      },
    };

    await create({ signer });

    const ceremonyBatch = batches.find((items) => items[0].request.kind === 'vbtc-ceremony')!;
    expect(
      ceremonyBatch.map(
        ({ request }) => request.kind === 'vbtc-ceremony' && [request.key, request.attempt, request.message],
      ),
    ).toEqual([
      ['start', 0, 'S1.START'],
      ['share_distribution', 0, 'S1.SHARE'],
      ['start_body', 0, 'S1.BODY'],
      ['start', 1, 'S2.START'],
      ['share_distribution', 1, 'S2.SHARE'],
      ['start_body', 1, 'S2.BODY'],
    ]);
    expect(batches.filter((items) => items.some((item) => item.request.kind === 'vbtc-ceremony'))).toHaveLength(1);
    const sig = (message: string) => client.getSignature(message, privateKey);
    const body = executeBody(calls);
    expect(body.sessions).toEqual([
      {
        session_id: 'S1',
        signatures: [
          { key: 'start', signature: sig('S1.START'), timestamp: 100 },
          { key: 'share_distribution', signature: sig('S1.SHARE'), timestamp: 101 },
          { key: 'start_body', signature: sig('S1.BODY') },
        ],
      },
      {
        session_id: 'S2',
        signatures: [
          { key: 'start', signature: sig('S2.START'), timestamp: 102 },
          { key: 'share_distribution', signature: sig('S2.SHARE'), timestamp: 103 },
          { key: 'start_body', signature: sig('S2.BODY') },
        ],
      },
    ]);
    expect(body.start_signature).toBe(sig('S1.START'));
    expect(body.share_distribution_signature).toBe(sig('S1.SHARE'));
  });

  test('a Spyglass without sessions gets the two texts it serves and no sessions field', async () => {
    const { calls } = installCreate(prepared());

    await create({ privateKey });

    const body = executeBody(calls);
    expect(body).not.toHaveProperty('sessions');
    expect(body.start_signature).toBe(client.getSignature('S1.START', privateKey));
    expect(body.share_distribution_signature).toBe(client.getSignature('S1.SHARE', privateKey));
  });
});

describe('ceremonySessionsToSign', () => {
  const withSessions = (sessions: unknown) => prepared({ sessions: sessions as CeremonyPrepareResponse['sessions'] });
  const own = SESSIONS[0];

  test('keeps the sessions and their texts in the order given', () => {
    expect(ceremonySessionsToSign(withSessions(SESSIONS))).toEqual(SESSIONS);
  });

  // A delegated ceremony is offered 32 attempts (Core FrostMPCService.MaxDelegatedDkgAttempts): the own session and 31 reruns.
  const reruns = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      session_id: `R${i + 1}`,
      messages: [
        { key: 'start', message: `R${i + 1}.START`, timestamp: 200 + i },
        { key: 'share_distribution', message: `R${i + 1}.SHARE`, timestamp: 300 + i },
      ],
    }));

  test('accepts the 32 sessions of a delegated ceremony', () => {
    const sessions = [own, ...reruns(31)];
    expect(ceremonySessionsToSign(withSessions(sessions))).toHaveLength(32);
  });

  test('refuses more sessions than any node offers', () => {
    expect(() => ceremonySessionsToSign(withSessions([own, ...reruns(64)]))).toThrow(/65 sessions/);
  });

  test.each([
    ['an empty list', []],
    ['a first session that is not the ceremony session', [SESSIONS[1]]],
    ['a repeated session', [own, own]],
    ['a session without texts', [{ session_id: 'S1', messages: [] }]],
    ['a session without its share distribution text', [{ session_id: 'S1', messages: [own.messages[0]] }]],
    ['a repeated key', [{ ...own, messages: [...own.messages, own.messages[2]] }]],
    ['an empty text', [{ ...own, messages: [...own.messages.slice(0, 2), { key: 'start_body', message: '' }] }]],
    [
      'a start text other than messages_to_sign',
      [{ ...own, messages: [{ key: 'start', message: 'OTHER', timestamp: 100 }, own.messages[1]] }],
    ],
    [
      'a time that is not an integer',
      [{ ...own, messages: [...own.messages.slice(0, 2), { key: 'start_body', message: 'B', timestamp: '1' }] }],
    ],
  ])('refuses %s', (_name, sessions) => {
    expect(() => ceremonySessionsToSign(withSessions(sessions))).toThrow();
  });
});
