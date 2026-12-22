// Precio de la voz en vivo (OpenAI Realtime), en USD por millón de tokens.

export type VoiceQuality = 'estandar' | 'alta';

// Estándar: gpt-realtime-2.1-mini. Texto $0.60 / caché $0.06 / salida $2.40;
// audio $10 / caché $0.30 / salida $20. Si se cambia el modelo por variable
// de entorno, se ajustan con AI_VOICE_PRICE_* (mismo orden de abajo).
const DEFAULT_VOICE_PRICES = {
  textInput: 0.6,
  textCached: 0.06,
  textOutput: 2.4,
  audioInput: 10,
  audioCached: 0.3,
  audioOutput: 20,
};

export type VoicePrices = typeof DEFAULT_VOICE_PRICES;

// Alta (la que usa el panel): gpt-realtime-2.1.
const HIGH_QUALITY_PRICES: VoicePrices = {
  textInput: 4,
  textCached: 0.4,
  textOutput: 24,
  audioInput: 32,
  audioCached: 0.4,
  audioOutput: 64,
};

const ENV_NAMES: Record<keyof VoicePrices, string> = {
  textInput: 'AI_VOICE_PRICE_TEXT_INPUT',
  textCached: 'AI_VOICE_PRICE_TEXT_CACHED',
  textOutput: 'AI_VOICE_PRICE_TEXT_OUTPUT',
  audioInput: 'AI_VOICE_PRICE_AUDIO_INPUT',
  audioCached: 'AI_VOICE_PRICE_AUDIO_CACHED',
  audioOutput: 'AI_VOICE_PRICE_AUDIO_OUTPUT',
};

export function voicePrices(quality: VoiceQuality = 'alta'): VoicePrices {
  if (quality === 'alta') return { ...HIGH_QUALITY_PRICES };
  const prices = { ...DEFAULT_VOICE_PRICES };
  for (const key of Object.keys(prices) as (keyof VoicePrices)[]) {
    const raw = process.env[ENV_NAMES[key]]?.trim();
    const value = Number(raw);
    if (raw && Number.isFinite(value) && value >= 0) prices[key] = value;
  }
  return prices;
}

export interface VoiceTokens {
  inputTextTokens: number;
  inputAudioTokens: number;
  cachedTextTokens: number;
  cachedAudioTokens: number;
  outputTextTokens: number;
  outputAudioTokens: number;
}

/** Costo estimado de una llamada de voz: lo que vino de caché se cobra a su precio, el resto a precio normal. */
export function estimateVoiceCost(tokens: VoiceTokens, prices: VoicePrices = voicePrices()): number {
  const cachedText = Math.min(tokens.cachedTextTokens, tokens.inputTextTokens);
  const cachedAudio = Math.min(tokens.cachedAudioTokens, tokens.inputAudioTokens);
  const cost =
    (tokens.inputTextTokens - cachedText) * prices.textInput +
    cachedText * prices.textCached +
    (tokens.inputAudioTokens - cachedAudio) * prices.audioInput +
    cachedAudio * prices.audioCached +
    tokens.outputTextTokens * prices.textOutput +
    tokens.outputAudioTokens * prices.audioOutput;
  return Math.round((cost / 1_000_000) * 1_000_000) / 1_000_000;
}
