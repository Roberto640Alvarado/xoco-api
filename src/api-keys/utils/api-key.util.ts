import { createHash, randomBytes } from 'node:crypto';

// Utilidades puras de las llaves de API (generar, guardar y leer del request).

/** Todas las llaves de esta API empiezan así: se reconocen a simple vista. */
export const API_KEY_PREFIX = 'xoco_sk_';

/** Header con el que otros sistemas mandan la llave. */
export const API_KEY_HEADER = 'x-api-key';

const PREFIX_VISIBLE_CHARS = API_KEY_PREFIX.length + 4;

export interface GeneratedApiKey {
  /** La llave completa: se muestra una sola vez. */
  plain: string;
  hash: string;
  keyPrefix: string;
  last4: string;
}

/** Hash con el que se guarda la llave (nunca en claro). */
export function hashApiKey(plain: string): string {
  return createHash('sha256').update(plain).digest('hex');
}

export function generateApiKey(): GeneratedApiKey {
  const plain = `${API_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
  return {
    plain,
    hash: hashApiKey(plain),
    keyPrefix: plain.slice(0, PREFIX_VISIBLE_CHARS),
    last4: plain.slice(-4),
  };
}

export function isApiKeyFormat(value: string): boolean {
  return value.startsWith(API_KEY_PREFIX) && value.length > PREFIX_VISIBLE_CHARS;
}

/** "xoco_sk_Ab12••••wxyz": cómo se muestra una llave ya creada. */
export function maskApiKey(keyPrefix: string, last4: string): string {
  return `${keyPrefix}••••${last4}`;
}

type HeaderValue = string | string[] | undefined;

function firstValue(value: HeaderValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Lee la llave del header `X-API-Key` o de `Authorization: Bearer xoco_sk_…`.
 * Devuelve null si el request no trae una llave (por ejemplo, trae un JWT).
 */
export function extractApiKey(headers: Record<string, HeaderValue>): string | null {
  const fromHeader = firstValue(headers[API_KEY_HEADER])?.trim();
  if (fromHeader) return fromHeader;

  const [scheme, token] = firstValue(headers.authorization)?.trim().split(/\s+/) ?? [];
  if (scheme?.toLowerCase() === 'bearer' && token && isApiKeyFormat(token)) return token;
  return null;
}
