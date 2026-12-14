import { describe, expect, it } from 'vitest';
import { providerErrorMessage } from '../providers/provider.types.js';

const res = (status: number, error?: { message?: string; code?: string; type?: string }) =>
  new Response(JSON.stringify(error ? { error } : {}), { status, headers: { 'content-type': 'application/json' } });

describe('providerErrorMessage', () => {
  it('401: llave inválida o revocada, y dónde arreglarla', async () => {
    const message = await providerErrorMessage('ChatGPT', res(401, { message: 'Incorrect API key provided' }), 'gpt-6.1-sol');
    expect(message).toContain('no es válida o fue revocada');
    expect(message).toContain('Llaves de API');
  });

  it('403 sin tema de crédito: la llave no tiene permiso para ese modelo, con el detalle del proveedor', async () => {
    const message = await providerErrorMessage('ChatGPT', res(403, { message: 'Project does not have access to model gpt-6.1-sol' }), 'gpt-6.1-sol');
    expect(message).toContain('no tiene permiso para usar gpt-6.1-sol');
    expect(message).toContain('Project does not have access');
  });

  it('cuota agotada (429 insufficient_quota) se reporta como falta de crédito, no como límite momentáneo', async () => {
    const message = await providerErrorMessage('ChatGPT', res(429, { code: 'insufficient_quota', message: 'You exceeded your current quota' }));
    expect(message).toContain('no tiene crédito');
  });

  it('429 normal sigue siendo límite de uso momentáneo', async () => {
    expect(await providerErrorMessage('Claude', res(429, { type: 'rate_limit_error', message: 'Rate limited' }))).toBe(
      'Claude: se alcanzó el límite de uso. Intenta en un momento.',
    );
  });
});
