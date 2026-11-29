import { AppError } from './errors.js';
/** Direct HTTPS adapter; no provider SDK or API key is shipped with this repository. */
export function createOpenAIProvider(config, fetchImpl = fetch) {
  return async ({ instructions, input }) => {
    if (!config.configured) throw new AppError(503, 'configuration_required', 'Set OPENAI_API_KEY and OPENAI_MODEL on the server.');
    let response;
    try {
      response = await fetchImpl('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
        signal: AbortSignal.timeout(config.timeoutMs),
        body: JSON.stringify({
          model: config.model, instructions, input, store: false,
          include: ['reasoning.encrypted_content'],
          max_output_tokens: config.maxOutputTokens,
        }),
      });
    } catch {
      throw new AppError(504, 'provider_unreachable', 'The AI service did not respond in time. Please retry.');
    }
    if (!response.ok) {
      // Never echo raw provider errors, request headers or credentials to clients.
      if ([401,403,404].includes(response.status)) throw new AppError(502, 'provider_configuration', 'The AI service rejected the server credentials or model. Ask the host to check configuration.');
      if (response.status === 429) throw new AppError(503, 'provider_limit', 'The AI service is at a usage or rate limit. Try later.');
      throw new AppError(502, 'provider_error', 'The AI service could not complete this request. Please retry.');
    }
    let data;
    try { data = await response.json(); } catch { throw new AppError(502, 'invalid_provider_response', 'The AI service returned an unreadable response.'); }
    if (data.status !== 'completed' || !Array.isArray(data.output)) {
      throw new AppError(502, 'incomplete_response', 'The AI reply was incomplete. Retry or ask the host to adjust the output-token budget.');
    }
    const messages = data.output.filter(item => item.type === 'message' && item.role === 'assistant');
    const reply = messages.flatMap(item => item.content || [])
      .map(part => part.type === 'output_text' ? part.text : part.type === 'refusal' ? part.refusal : '')
      .filter(value => typeof value === 'string').join('\n').trim();
    if (!reply || reply.length > 20000) throw new AppError(502, 'invalid_provider_response', 'The AI service returned an empty or oversized reply.');
    // Preserve opaque encrypted reasoning items for stateless multi-turn reasoning models.
    // No tools are enabled, so only assistant messages and reasoning can be replayed.
    const output = data.output.filter(item => (item.type === 'message' && item.role === 'assistant') || item.type === 'reasoning');
    return { reply, output };
  };
}
