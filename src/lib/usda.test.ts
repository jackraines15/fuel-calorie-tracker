import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanApiKey, cleanQuery, searchUSDA, testUsdaKey } from './foodApi';

const KEY = 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1eF3hJ5kL7n'; // 40 chars, made up

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

const okBody = {
  foods: [
    {
      fdcId: 1,
      description: 'Banana, raw',
      dataType: 'Survey (FNDDS)',
      foodNutrients: [{ nutrientNumber: '208', unitName: 'KCAL', value: 97 }],
      foodMeasures: [{ disseminationText: '1 banana', gramWeight: 126 }],
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('API key and query cleanup', () => {
  it('strips whitespace, line breaks, quotes and invisible characters from a pasted key', () => {
    expect(cleanApiKey(`  ${KEY}\n`)).toBe(KEY);
    expect(cleanApiKey(`"${KEY.slice(0, 20)} ${KEY.slice(20)}"`)).toBe(KEY);
    expect(cleanApiKey(`​${KEY} `)).toBe(KEY);
    expect(cleanApiKey(undefined)).toBe('');
  });

  it('removes search-syntax characters from queries', () => {
    expect(cleanQuery('eggs (large)')).toBe('eggs large');
    expect(cleanQuery('"greek yogurt')).toBe('greek yogurt');
    expect(cleanQuery("trader joe's 50/50")).toBe("trader joe's 50 50");
  });
});

describe('USDA search', () => {
  it('sends the cleaned key and %20-encoded data types', async () => {
    const fetchMock = vi.fn(async () => json(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    const hits = await searchUSDA('banana', ` ${KEY}\n`);
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain(`api_key=${KEY}&`);
    expect(url).toContain('dataType=Foundation%2CSR%20Legacy');
    expect(hits[0].food?.defaultServing).toBe('banana (126 g)');
  });

  it('falls back to the demo key when no key is saved', async () => {
    const fetchMock = vi.fn(async () => json(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    await searchUSDA('banana', '');
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain('api_key=DEMO_KEY');
  });

  it('retries once without the data-type filter after a 400 or 5xx', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(400, { error: { code: 'BAD_REQUEST', message: 'bad' } }))
      .mockResolvedValueOnce(json(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    const hits = await searchUSDA('banana', KEY);
    expect(hits).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).not.toContain('dataType');
  });

  it("shows USDA's own message when the retry also fails", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(503, { message: 'Service Unavailable' })));
    await expect(searchUSDA('banana', KEY)).rejects.toThrow('USDA search failed (503: Service Unavailable)');
  });

  it('explains a rejected key instead of a generic failure, without retrying', async () => {
    const fetchMock = vi.fn(async () => json(403, { error: { code: 'API_KEY_INVALID', message: 'An invalid api_key was supplied.' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchUSDA('banana', KEY)).rejects.toThrow("USDA didn't accept the API key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('explains the hourly limit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(429, { error: { code: 'OVER_RATE_LIMIT', message: 'x' } })));
    await expect(searchUSDA('banana', '')).rejects.toThrow('hourly search limit');
  });
});

describe('Test key', () => {
  it('reports success and remaining requests', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { foods: [] }, { 'X-RateLimit-Remaining': '999' })));
    await expect(testUsdaKey(KEY)).resolves.toEqual({ remaining: 999 });
  });

  it('reports a rejected key with one request', async () => {
    const fetchMock = vi.fn(async () => json(403, { error: { code: 'API_KEY_INVALID', message: 'bad' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(testUsdaKey(KEY)).rejects.toThrow("didn't accept");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks for a key when the box is empty', async () => {
    await expect(testUsdaKey('   ')).rejects.toThrow('Paste your key first');
  });
});
