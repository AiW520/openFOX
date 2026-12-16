import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extractCompletionText,
  fetchTextCompletion,
  safeTextError,
  textCompletionPath,
  textRequestBody,
} from './text-response';

afterEach(() => vi.unstubAllGlobals());

describe('Tuzi text compatibility', () => {
  it('keeps explicit paths and requires callers to select the Responses endpoint', () => {
    for (const base of ['https://api.aiw520.com', 'https://api.tu-zi.com', 'https://other.test']) {
      expect(textCompletionPath(base)).toBe('/chat/completions');
      expect(textCompletionPath(base, '/v1/chat/completions', true)).toBe('/v1/chat/completions');
      expect(textCompletionPath(base, '/v1/responses', true)).toBe('/v1/responses');
      expect(textCompletionPath(base, '/custom')).toBe('/custom');
    }
  });
  it('preserves URLs and options without restoring the retired Tuzi proxy', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetcher);
    const init = { method: 'POST', body: '{}', signal: new AbortController().signal };
    for (const hostname of ['127.0.0.1', 'example.com']) {
      vi.stubGlobal('window', { location: { hostname, origin: 'https://' + hostname } });
      for (const url of [
        'https://api.aiw520.com/v1/chat/completions',
        'https://api.tu-zi.com/v1/chat/completions',
        'https://api.tu-zi.com/v1/responses',
        'https://other.test/v1/chat/completions',
      ]) {
        await fetchTextCompletion(url, init);
        expect(fetcher).toHaveBeenLastCalledWith(url, init);
      }
    }
  });
  it('maps system, assistant and image inputs plus output parameters to Responses', () => {
    const body = textRequestBody('/v1/responses', {
      model: 'gpt-5.6-sol',
      stream: false,
      max_tokens: 1024,
      temperature: 1,
      top_p: 1,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'answer',
          strict: true,
          schema: { type: 'object' },
        },
      },
      messages: [
        { role: 'system', content: [{ type: 'text', text: 'instructions' }] },
        {
          role: 'assistant',
          content: [{ type: 'text', text: 'previous answer' }],
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'describe' },
            {
              type: 'image_url',
              image_url: { url: 'data:image/png;base64,AA==' },
            },
            {
              type: 'image_url',
              image_url: { url: 'https://example.test/b.png' },
            },
          ],
        },
      ],
    });
    expect(body).not.toHaveProperty('messages');
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).toMatchObject({
      max_output_tokens: 1024,
      text: { format: { type: 'json_schema', name: 'answer', strict: true } },
      input: [
        {
          role: 'system',
          content: [{ type: 'input_text', text: 'instructions' }],
        },
        {
          role: 'assistant',
          content: [{ type: 'output_text', text: 'previous answer' }],
        },
        {
          role: 'user',
          content: [
            { type: 'input_text', text: 'describe' },
            { type: 'input_image', image_url: 'data:image/png;base64,AA==' },
            { type: 'input_image', image_url: 'https://example.test/b.png' },
          ],
        },
      ],
    });
    const chat = { model: 'other', messages: [], stream: false };
    expect(textRequestBody('/chat/completions', chat)).toBe(chat);
  });
  it('reads Responses message output and surfaces incomplete or failed responses', () => {
    expect(
      extractCompletionText({
        status: 'completed',
        output: [
          { type: 'reasoning', content: [] },
          { type: 'message', content: [{ type: 'output_text', text: 'OK' }] },
        ],
      })
    ).toBe('OK');
    expect(extractCompletionText({ output_text: 'direct' })).toBe('direct');
    expect(() => extractCompletionText({ status: 'failed' })).toThrow('failed');
    expect(() =>
      extractCompletionText({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [],
      })
    ).toThrow('token');
    expect(() =>
      extractCompletionText({
        output: [
          {
            type: 'message',
            content: [{ type: 'refusal', refusal: 'refused' }],
          },
        ],
      })
    ).toThrow('refused');
  });
  it('accepts plain and structured text and rejects error or empty success bodies', () => {
    expect(
      extractCompletionText({ choices: [{ message: { content: '正文' } }] })
    ).toBe('正文');
    expect(
      extractCompletionText({
        choices: [
          {
            message: {
              content: [
                { type: 'text', text: 'A' },
                { type: 'text', text: 'B' },
              ],
            },
          },
        ],
      })
    ).toBe('AB');
    expect(() =>
      extractCompletionText({ error: { message: 'model unavailable' } })
    ).toThrow('model unavailable');
    expect(() =>
      extractCompletionText({
        choices: [{ message: { content: '' }, finish_reason: 'length' }],
      })
    ).toThrow('token');
    expect(() => extractCompletionText({})).toThrow('未返回有效正文');
  });
  it('retains useful HTTP errors while removing credentials', () => {
    expect(
      safeTextError(new Error('HTTP 401 Bearer sk-secret; key=private-value'), [
        'private-value',
      ]).message
    ).toBe('HTTP 401 Bearer [redacted]; key=[redacted]');
  });
  it('keeps business-error diagnostics through redaction', () => {
    let failure: unknown;
    try {
      extractCompletionText({
        request_id: 'gateway-id',
        task_id: 'remote-text-task',
        error: {
          code: 'permission_denied',
          message: 'Denied private-value (request id: provider-id)',
        },
      });
    } catch (error) {
      failure = error;
    }
    expect(safeTextError(failure, ['private-value'])).toMatchObject({
      message: 'Denied [redacted] (request id: provider-id)',
      diagnostics: {
        requestId: 'provider-id',
        apiErrorCode: 'permission_denied',
        remoteId: 'remote-text-task',
      },
    });
  });
});
