import { BadRequestException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../generated/prisma/index.js';
import { AiVoiceService } from '../services/ai-voice.service.js';
import type { AiVoiceCallsRepository } from '../repositories/ai-voice-calls.repository.js';
import { sanitizeVoiceEntries, voiceTitle } from '../utils/voice-entries.util.js';
import type { AiChatToolsService } from '../services/ai-chat-tools.service.js';
import type { AiKeysService } from '../services/ai-keys.service.js';
import type { AiUsageService } from '../services/ai-usage.service.js';
import { estimateVoiceCost, voicePrices } from '../utils/ai-voice-pricing.util.js';

const USER = { id: '507f1f77bcf86cd799439011', email: 'roberto@xoco.com', name: 'Roberto Alvarado' } as User;

function setup(apiKey: string | null = 'sk-test') {
  const close = vi.fn(async () => undefined);
  const call = vi.fn(async () => ({ output: '{"venta":100}', isError: false }));
  const toolsService = {
    open: vi.fn(async () => ({
      instructions: 'Reglas del conector',
      tools: [
        { name: 'xoco_ventas_por_tienda', description: 'Ventas', inputSchema: { type: 'object', properties: {} } },
        { name: 'odoo_search_read', description: 'Odoo', inputSchema: { type: 'object', properties: {} } },
      ],
      titles: new Map(),
      call,
      close,
    })),
  };
  const keys = { getApiKey: vi.fn(async () => apiKey) };
  const usage = { record: vi.fn(async () => undefined) };
  const calls = {
    create: vi.fn(async () => ({ id: '507f1f77bcf86cd799439099' })),
    updateOwned: vi.fn(async () => 1),
    findOwned: vi.fn(async () => null),
    deleteOwned: vi.fn(async () => 0),
    list: vi.fn(async () => []),
  };
  const service = new AiVoiceService(
    keys as unknown as AiKeysService,
    toolsService as unknown as AiChatToolsService,
    usage as unknown as AiUsageService,
    calls as unknown as AiVoiceCallsRepository,
  );
  return { service, toolsService, call, close, usage, calls };
}

afterEach(() => vi.unstubAllGlobals());

describe('estimateVoiceCost', () => {
  it('cobra el audio y la caché a su propio precio', () => {
    const cost = estimateVoiceCost(
      { inputTextTokens: 1_000_000, inputAudioTokens: 1_000_000, cachedTextTokens: 500_000, cachedAudioTokens: 1_000_000, outputTextTokens: 0, outputAudioTokens: 1_000_000 },
      voicePrices('estandar'),
    );
    // texto: 0.5M × 0.60 + 0.5M × 0.06 = 0.33 · audio: 1M caché × 0.30 · salida audio: 1M × 20
    expect(cost).toBeCloseTo(0.33 + 0.3 + 20, 6);
  });
});

describe('AiVoiceService', () => {
  it('pide la llave temporal con gpt-realtime-2.1, Marin, todas las herramientas del chat y las de pantalla, y crea la llamada', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ value: 'ek_123', expires_at: 1797000000 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { service, close } = setup();
    const session = await service.createSession(USER);
    expect(session).toMatchObject({ callId: '507f1f77bcf86cd799439099', clientSecret: 'ek_123', model: 'gpt-realtime-2.1', voice: 'marin', quality: 'alta', maxMinutes: 10 });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.session.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'xoco_ventas_por_tienda',
      'odoo_search_read',
      'mostrar_grafica',
      'mostrar_tabla',
      'mostrar_nota',
    ]);
    expect(body.session.instructions).toContain('Reglas del conector');
    expect(body.session.instructions).toContain('cho-co-la-TÍ-si-mo');
    expect(close).toHaveBeenCalled();
  });

  it('sin llave de OpenAI responde 400 sin llamar a OpenAI', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { service } = setup(null);
    await expect(service.createSession(USER)).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ejecuta la herramienta pedida y cierra el cliente', async () => {
    const { service, call, close } = setup();
    await expect(service.callTool(USER, { name: 'xoco_ventas_por_tienda', arguments: { dateFrom: '2026-12-01' } })).resolves.toEqual({ output: '{"venta":100}', isError: false });
    expect(call).toHaveBeenCalledWith('xoco_ventas_por_tienda', { dateFrom: '2026-12-01' });
    expect(close).toHaveBeenCalled();
  });

  it('las herramientas de pantalla se validan y vuelven como tarjeta, sin consultar nada', async () => {
    const { service, toolsService } = setup();
    const result = await service.callTool(USER, { name: 'mostrar_nota', arguments: { titulo: 'Resumen', contenido: 'Venta: $100' } });
    expect(result).toMatchObject({ isError: false, card: { kind: 'note', note: { titulo: 'Resumen', contenido: 'Venta: $100' } } });
    expect(toolsService.open).not.toHaveBeenCalled();
    const bad = await service.callTool(USER, { name: 'mostrar_tabla', arguments: { titulo: 'X' } });
    expect(bad.isError).toBe(true);
  });

  it('registra el gasto con el precio de gpt-realtime-2.1', async () => {
    const { service, usage } = setup();
    const result = await service.recordUsage(USER, {
      inputTextTokens: 0, inputAudioTokens: 0, cachedTextTokens: 0, cachedAudioTokens: 0,
      outputTextTokens: 0, outputAudioTokens: 1_000_000, responses: 1, toolCalls: 1, durationMs: 1000, status: 'OK', quality: 'alta',
    });
    expect(result.costUsd).toBe(64);
    expect(usage.record).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', model: 'gpt-realtime-2.1 (voz)', costUsd: 64, toolCalls: 1 }));
  });

  it('guarda solo en una llamada propia y con entradas válidas', async () => {
    const { service, calls } = setup();
    await service.saveCall(USER, '507f1f77bcf86cd799439099', {
      entries: [
        { id: 'a', role: 'user', kind: 'text', text: '¿Cómo va Centrika?' },
        { id: 'b', role: 'assistant', kind: 'note', note: { titulo: 'Centrika', contenido: 'Va bien' } },
        { id: 'c', role: 'hacker', kind: 'text', text: 'x' },
        { id: 'd', role: 'assistant', kind: 'table', table: { titulo: 'Sin filas' } },
      ],
      durationMs: 1000,
      status: 'OK',
    });
    const [, userId, data] = calls.updateOwned.mock.calls[0] as unknown as [string, string, { title: string; entries: unknown[] }];
    expect(userId).toBe(USER.id);
    expect(data.title).toBe('¿Cómo va Centrika?');
    expect(data.entries).toHaveLength(2);
  });

  it('una llamada de otro usuario responde 404', async () => {
    const { service, calls } = setup();
    calls.updateOwned.mockResolvedValueOnce(0);
    await expect(service.saveCall(USER, '507f1f77bcf86cd799439098', { entries: [], durationMs: 0, status: 'OK' })).rejects.toThrow('Esa llamada no existe.');
    await expect(service.getCall(USER, 'no-es-un-id')).rejects.toThrow('Esa llamada no existe.');
  });
});

describe('voice entries', () => {
  it('el título es lo primero que dijo el usuario, recortado', () => {
    const entries = sanitizeVoiceEntries([{ id: 'a', role: 'user', kind: 'text', text: 'x'.repeat(80) }]);
    expect(voiceTitle(entries)).toHaveLength(58);
    expect(voiceTitle([])).toBe('Llamada con Xoco');
  });
});
