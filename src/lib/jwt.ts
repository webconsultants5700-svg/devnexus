const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/

const HMAC_ALGOS: Record<string, 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512',
}

export type JwtProblem = {
  segment: 'token' | 'header' | 'payload' | 'signature'
  message: string
}

export type DecodedSegment = {
  raw: string
  value: Record<string, unknown> | null
  error: string | null
}

export type SignatureInfo = {
  raw: string
  bytes: number
  error: string | null
}

export type JwtInspection = {
  parts: string[]
  header: DecodedSegment
  payload: DecodedSegment
  signature: SignatureInfo
  problems: JwtProblem[]
}

export type TokenState = 'active' | 'expired' | 'not-yet-valid' | 'unknown'

export type TokenTiming = {
  state: TokenState
  expMs: number | null
  nbfMs: number | null
  iatMs: number | null
}

export type VerificationResult = {
  ok: boolean
  reason: string
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function textToBase64Url(text: string): string {
  return bytesToBase64Url(encoder.encode(text))
}

function base64UrlToBytes(input: string) {
  if (!BASE64URL_PATTERN.test(input)) {
    throw new Error('segment contains characters that are not valid base64url')
  }

  const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')

  let binary: string
  try {
    binary = atob(padded)
  } catch {
    throw new Error('segment is not decodable base64url (wrong length or padding)')
  }

  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function decodeObjectSegment(
  raw: string,
  segment: 'header' | 'payload',
): DecodedSegment {
  if (raw.length === 0) {
    return { raw, value: null, error: `The ${segment} segment is empty.` }
  }

  try {
    const bytes = base64UrlToBytes(raw)

    let text: string
    try {
      text = decoder.decode(bytes)
    } catch {
      return { raw, value: null, error: 'Segment decodes to bytes that are not valid UTF-8.' }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown parse failure'
      return { raw, value: null, error: `Segment is not valid JSON — ${detail}` }
    }

    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        raw,
        value: null,
        error: 'Segment decodes to JSON that is not an object.',
      }
    }

    return { raw, value: parsed as Record<string, unknown>, error: null }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown decode failure'
    return { raw, value: null, error: `Could not decode segment — ${detail}.` }
  }
}

function decodeSignatureSegment(raw: string): SignatureInfo {
  if (raw.length === 0) {
    return { raw, bytes: 0, error: 'The signature segment is empty, so this token is unsigned.' }
  }

  try {
    const bytes = base64UrlToBytes(raw)
    return { raw, bytes: bytes.length, error: null }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown decode failure'
    return { raw, bytes: 0, error: `Could not decode signature — ${detail}.` }
  }
}

export function decodeJwt(input: string): JwtInspection {
  const token = input.trim()
  const parts = token.length === 0 ? [] : token.split('.')
  const problems: JwtProblem[] = []

  if (token.length === 0) {
    return {
      parts,
      header: { raw: '', value: null, error: null },
      payload: { raw: '', value: null, error: null },
      signature: { raw: '', bytes: 0, error: null },
      problems,
    }
  }

  if (parts.length === 5) {
    problems.push({
      segment: 'token',
      message:
        'This looks like a JWE (five segments). Encrypted tokens are out of scope here — only JWS compact tokens are inspected.',
    })
  } else if (parts.length !== 3) {
    problems.push({
      segment: 'token',
      message: `A JWS compact token has three dot-separated segments, but this one has ${parts.length}.`,
    })
  }

  const header = decodeObjectSegment(parts[0] ?? '', 'header')
  const payload = decodeObjectSegment(parts[1] ?? '', 'payload')
  const signature = decodeSignatureSegment(parts[2] ?? '')

  if (header.error) problems.push({ segment: 'header', message: header.error })
  if (payload.error) problems.push({ segment: 'payload', message: payload.error })
  if (signature.error) problems.push({ segment: 'signature', message: signature.error })

  if (payload.value) {
    for (const claim of ['exp', 'nbf', 'iat'] as const) {
      const value = payload.value[claim]
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
        problems.push({
          segment: 'payload',
          message: `"${claim}" should be a number of seconds since the Unix epoch, but it is ${JSON.stringify(value)}.`,
        })
      }
    }
  }

  if (header.value) {
    const alg = header.value.alg
    if (typeof alg !== 'string') {
      problems.push({
        segment: 'header',
        message: 'The header has no "alg" field, so the signing algorithm cannot be determined.',
      })
    } else if (alg.toLowerCase() === 'none') {
      problems.push({
        segment: 'header',
        message: 'The header declares alg "none" — this token is unsigned by design. Its claims carry no integrity guarantee.',
      })
    }
  }

  return { parts, header, payload, signature, problems }
}

export function readNumericClaim(
  payload: Record<string, unknown>,
  key: string,
): number | null {
  const value = payload[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function evaluateTokenState(
  payload: Record<string, unknown> | null,
  nowMs: number,
): TokenTiming {
  if (!payload) return { state: 'unknown', expMs: null, nbfMs: null, iatMs: null }

  const exp = readNumericClaim(payload, 'exp')
  const nbf = readNumericClaim(payload, 'nbf')
  const iat = readNumericClaim(payload, 'iat')

  const expMs = exp === null ? null : exp * 1000
  const nbfMs = nbf === null ? null : nbf * 1000
  const iatMs = iat === null ? null : iat * 1000

  if (nbfMs !== null && nbfMs > nowMs) {
    return { state: 'not-yet-valid', expMs, nbfMs, iatMs }
  }

  if (expMs !== null && expMs <= nowMs) {
    return { state: 'expired', expMs, nbfMs, iatMs }
  }

  if (expMs === null && nbfMs === null) {
    return { state: 'unknown', expMs, nbfMs, iatMs }
  }

  return { state: 'active', expMs, nbfMs, iatMs }
}

export function formatRelative(targetMs: number, nowMs: number): string {
  const delta = targetMs - nowMs
  const totalSeconds = Math.floor(Math.abs(delta) / 1000)

  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  let text: string
  if (days > 0) {
    text = `${days}d ${hours}h`
  } else if (hours > 0) {
    text = `${hours}h ${String(minutes).padStart(2, '0')}m`
  } else if (minutes > 0) {
    text = `${minutes}m ${String(seconds).padStart(2, '0')}s`
  } else {
    text = `${seconds}s`
  }

  return delta >= 0 ? `in ${text}` : `${text} ago`
}

export async function verifyHmacSignature(
  token: string,
  secret: string,
  alg: string,
): Promise<VerificationResult> {
  const parts = token.trim().split('.')
  if (parts.length !== 3) {
    return { ok: false, reason: 'Token does not have three segments, so there is nothing to verify.' }
  }

  const normalizedAlg = alg.trim().toUpperCase()

  if (normalizedAlg === 'NONE') {
    return {
      ok: false,
      reason:
        'This token is unsigned (alg "none"). There is no signature to verify — treat every claim as untrusted input.',
    }
  }

  const hash = HMAC_ALGOS[normalizedAlg]
  if (!hash) {
    return {
      ok: false,
      reason: `Only HS256, HS384 and HS512 can be verified here. This token declares ${alg || 'an unknown algorithm'}, which needs a public key or certificate — out of scope for this step.`,
    }
  }

  if (!window.isSecureContext || !crypto.subtle) {
    return {
      ok: false,
      reason:
        'Web Crypto is unavailable on this origin. Open the app over http://localhost or https:// to verify signatures.',
    }
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash },
      false,
      ['verify'],
    )

    const signatureBytes = base64UrlToBytes(parts[2])
    const signingInput = encoder.encode(`${parts[0]}.${parts[1]}`)
    const valid = await crypto.subtle.verify('HMAC', key, signatureBytes, signingInput)

    return valid
      ? { ok: true, reason: `HMAC ${normalizedAlg} signature matches the secret you provided.` }
      : { ok: false, reason: 'Signature does not match this secret. The token was either signed with a different key or modified after signing.' }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown failure'
    return { ok: false, reason: `Verification could not run — ${detail}` }
  }
}

async function signHmac(
  secret: string,
  signingInput: string,
  alg: string,
): Promise<string> {
  const hash = HMAC_ALGOS[alg]
  if (!hash) throw new Error(`Unsupported algorithm ${alg}`)

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash },
    false,
    ['sign'],
  )

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput))
  return bytesToBase64Url(new Uint8Array(signature))
}

export async function createSampleToken(options: {
  secret: string
  expiresInSeconds: number
  subject: string
}): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000)

  const header = { alg: 'HS256', typ: 'JWT' }
  const payload = {
    iss: 'https://devnexus.local',
    sub: options.subject,
    aud: 'devnexus-tools',
    iat: nowSeconds,
    nbf: nowSeconds,
    exp: nowSeconds + options.expiresInSeconds,
    scope: 'tools:read tools:write',
    roles: ['developer', 'reviewer'],
    jti: `demo-${nowSeconds.toString(36)}`,
  }

  const signingInput = `${textToBase64Url(JSON.stringify(header))}.${textToBase64Url(
    JSON.stringify(payload),
  )}`
  const signature = await signHmac(options.secret, signingInput, 'HS256')

  return `${signingInput}.${signature}`
}

export const CLAIM_GLOSSARY: Record<string, string> = {
  iss: 'Issuer — who created and signed the token.',
  sub: 'Subject — the identity the token is about.',
  aud: 'Audience — the service(s) this token is intended for.',
  exp: 'Expiry — the token must be rejected at or after this time.',
  nbf: 'Not before — the token must be rejected before this time.',
  iat: 'Issued at — when the token was created.',
  jti: 'JWT ID — a unique identifier for this token, used for replay protection.',
  scope: 'Granted permissions, usually space-separated.',
  scp: 'Granted scopes (OAuth 2 variant of "scope").',
  azp: 'Authorised party — the client that requested the token.',
  sid: 'Session ID.',
  typ: 'Token type, typically "JWT" or "at+jwt".',
  role: 'Application-specific role claim.',
  roles: 'Application-specific roles claim.',
}
