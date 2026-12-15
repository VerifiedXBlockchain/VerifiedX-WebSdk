/**
 * Shared fetch mocking for unit tests.
 *
 * installFetch({'/url/substring/': handler}) replaces global.fetch with a
 * router that matches the first handler whose pattern is a substring of the
 * requested URL. Handlers may return a plain value (JSON-encoded at 200), or
 * a Response for full control, or a Promise of either. Every request is captured in `calls` for
 * assertion. Unmatched URLs throw, so tests fail loudly on unexpected
 * network activity.
 */

export type FetchHandler = (url: string, init?: RequestInit) => unknown;

export interface CapturedCall {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
  rawBody: string | null;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });
}

function parseBody(init?: RequestInit): { parsed: Record<string, unknown> | null; raw: string | null } {
  if (!init?.body) return { parsed: null, raw: null };
  const raw = init.body as string;
  try {
    return { parsed: JSON.parse(raw), raw };
  } catch {
    return { parsed: null, raw };
  }
}

export function installFetch(handlers: Record<string, FetchHandler>): { calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const { parsed, raw } = parseBody(init);
    calls.push({ url, method: init?.method ?? 'GET', body: parsed, rawBody: raw });

    for (const [pattern, handler] of Object.entries(handlers)) {
      if (url.includes(pattern)) {
        // Awaited, so an async handler can delay its answer like a slow server.
        const result = await handler(url, init);
        if (result instanceof Response) return result;
        return jsonResponse(result);
      }
    }
    throw new Error(`No mock handler for URL: ${url}`);
  }) as unknown as typeof fetch;

  return { calls };
}

/**
 * The vault read that transferVbtc and requestWithdrawal make on testnet to
 * check the position minimum, answered with a vault the chain does not watch
 * (the rule leaves it alone). Routes a test gives itself come first and win.
 */
export const unwatchedVaultRead: Record<string, FetchHandler> = {
  '/btc/vbtc-v2/detail/': (url) => ({
    sc_identifier: url.split('/detail/')[1]?.split('/')[0] ?? '',
    owner_address: '',
    is_watched: false,
    addresses: {},
    available_balances: {},
    withdrawal_requests: [],
  }),
};

/** installFetch with unwatchedVaultRead after the test's own routes. */
export function installVbtcFetch(handlers: Record<string, FetchHandler>): { calls: CapturedCall[] } {
  return installFetch({ ...handlers, ...unwatchedVaultRead });
}
