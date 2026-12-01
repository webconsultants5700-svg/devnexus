
import { useEffect, useMemo, useState } from 'react'
import {
  Clock,
  Copy,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import {
  CLAIM_GLOSSARY,
  createSampleToken,
  decodeJwt,
  evaluateTokenState,
  formatRelative,
  verifyHmacSignature,
  type TokenState,
  type VerificationResult,
} from '../lib/jwt'

const DEMO_SECRET = 'devnexus-demo-secret'

const PRIORITY_CLAIMS = ['iss', 'sub', 'aud', 'exp', 'nbf', 'iat', 'jti']

function orderedClaimKeys(payload: Record<string, unknown>): string[] {
  const keys = Object.keys(payload)
  const primary = PRIORITY_CLAIMS.filter((claim) => keys.includes(claim))
  const rest = keys.filter((claim) => !PRIORITY_CLAIMS.includes(claim))
  return [...primary, ...rest]
}

function formatClaimValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return value.toLocaleString('en-US')
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === null) return 'null'
  if (Array.isArray(value)) return value.map((item) => formatClaimValue(item)).join(', ')
  return JSON.stringify(value)
}

function stateStyles(state: TokenState) {
  if (state === 'active') {
    return { pill: 'border-ok/40 bg-ok/10 text-ok', label: 'Active' }
  }
  if (state === 'expired') {
    return { pill: 'border-err/40 bg-err/10 text-err', label: 'Expired' }
  }
  if (state === 'not-yet-valid') {
    return { pill: 'border-warn/40 bg-warn/10 text-warn', label: 'Not yet valid' }
  }
  return { pill: 'border-line bg-raised text-ink-soft', label: 'No time claims' }
}

const secondaryButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

export default function JwtInspector() {
  const [token, setToken] = useState('')
  const [secret, setSecret] = useState(DEMO_SECRET)
  const [verification, setVerification] = useState<VerificationResult | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    setVerification(null)
  }, [token, secret])

  const inspection = useMemo(() => decodeJwt(token), [token])
  const payload = inspection.payload.value
  const header = inspection.header.value

  const timing = useMemo(() => evaluateTokenState(payload, now), [payload, now])
  const stateUi = stateStyles(timing.state)

  const payloadJson = useMemo(
    () => (payload ? JSON.stringify(payload, null, 2) : ''),
    [payload],
  )
  const headerJson = useMemo(
    () => (header ? JSON.stringify(header, null, 2) : ''),
    [header],
  )

  const hasToken = token.trim().length > 0
  const expiringSoon =
    timing.state === 'active' &&
    timing.expMs !== null &&
    timing.expMs - now < 5 * 60 * 1000

  async function loadSample(kind: 'valid' | 'expired') {
    setNotice(null)
    try {
      const generated = await createSampleToken({
        secret: DEMO_SECRET,
        expiresInSeconds: kind === 'valid' ? 900 : -300,
        subject: kind === 'valid' ? 'demo-user' : 'expired-user',
      })
      setSecret(DEMO_SECRET)
      setToken(generated)
      setNotice(
        kind === 'valid'
          ? 'Generated a freshly signed token valid for 15 minutes.'
          : 'Generated a token that expired 5 minutes ago.',
      )
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown failure'
      setNotice(`Could not generate the sample token — ${detail}`)
    }
  }

  async function runVerification() {
    if (!header || typeof header.alg !== 'string') {
      setVerification({
        ok: false,
        reason: 'The header has no usable "alg" value, so there is no algorithm to verify with.',
      })
      return
    }

    setVerifying(true)
    setNotice(null)
    try {
      setVerification(await verifyHmacSignature(token, secret, header.alg))
    } finally {
      setVerifying(false)
    }
  }

  async function copyPayload() {
    if (!payloadJson) return
    const copied = await copyText(payloadJson)
    setNotice(
      copied
        ? 'Payload JSON copied to clipboard.'
        : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  function reset() {
    setToken('')
    setVerification(null)
    setNotice(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">JWT Inspector</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Decode a JSON Web Token and inspect every claim. Decoding happens in
          this tab only — the token is never transmitted.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void loadSample('valid')}
          className={secondaryButton}
        >
          <Sparkles size={14} />
          Sample token
        </button>
        <button
          type="button"
          onClick={() => void loadSample('expired')}
          className={secondaryButton}
        >
          Expired sample
        </button>
        <button type="button" onClick={reset} className={secondaryButton}>
          <Trash2 size={14} />
          Clear
        </button>

        {hasToken ? (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${stateUi.pill}`}>
              <Clock size={12} />
              {stateUi.label}
              {timing.expMs !== null
                ? ` · ${timing.state === 'expired' ? 'expired' : 'expires'} ${formatRelative(timing.expMs, now)}`
                : ''}
            </span>
          </div>
        ) : null}
      </div>

      <Pane
        label="Token"
        className="h-[150px]"
        actions={
          <span className="text-[11px] tabular-nums text-ink-faint">
            {token.trim().length.toLocaleString()} chars ·{' '}
            {inspection.parts.length} segment{inspection.parts.length === 1 ? '' : 's'}
          </span>
        }
        footer="Paste a JWS compact token (header.payload.signature). The sample buttons generate real HMAC-signed tokens."
      >
        <CodeEditor
          ariaLabel="JWT input"
          value={token}
          onChange={setToken}
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…"
        />
      </Pane>

      {hasToken && inspection.problems.length > 0 ? (
        <div
          role="alert"
          className="rounded-2xl border border-err/40 bg-err/5 p-4"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
            {inspection.problems.length} problem
            {inspection.problems.length === 1 ? '' : 's'}
          </p>
          <ul className="mt-2 space-y-1.5">
            {inspection.problems.map((problem, index) => (
              <li key={`${problem.segment}-${index}`} className="flex gap-2 text-xs leading-relaxed text-ink-soft">
                <span className="shrink-0 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-faint">
                  {problem.segment}
                </span>
                <span>{problem.message}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasToken ? (
        verification?.ok ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-ok/40 bg-ok/5 p-3.5">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />
            <p className="text-xs leading-relaxed text-ink-soft">
              <span className="font-medium text-ok">Signature verified.</span>{' '}
              {verification.reason}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-2xl border border-warn/40 bg-warn/5 p-3.5">
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-warn" />
            <p className="text-xs leading-relaxed text-ink-soft">
              <span className="font-medium text-warn">Decoded, not verified.</span>{' '}
              Anyone can craft a token that decodes to any claims you see below.
              {expiringSoon
                ? ' It also expires in under five minutes.'
                : ''}{' '}
              Treat these values as untrusted until the signature is checked.
            </p>
          </div>
        )
      ) : null}

      {hasToken ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            label="Header"
            className="h-[220px]"
            footer="The header declares the signing algorithm and token type. It is attacker-controlled until verified."
          >
            {header ? (
              <CodeEditor ariaLabel="JWT header" value={headerJson} readOnly />
            ) : (
              <div className="flex h-full items-center justify-center p-4 text-center">
                <p className="text-xs leading-relaxed text-ink-faint">
                  The header segment could not be decoded.
                </p>
              </div>
            )}
          </Pane>

          <Pane
            label="Payload"
            className="h-[220px]"
            actions={
              <button
                type="button"
                onClick={() => void copyPayload()}
                disabled={payloadJson.length === 0}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Copy size={12} />
                Copy
              </button>
            }
            footer={
              inspection.signature.error
                ? inspection.signature.error
                : `Signature segment: ${inspection.signature.bytes} bytes of decoded base64url data.`
            }
          >
            {payload ? (
              <CodeEditor ariaLabel="JWT payload" value={payloadJson} readOnly />
            ) : (
              <div className="flex h-full items-center justify-center p-4 text-center">
                <p className="text-xs leading-relaxed text-ink-faint">
                  The payload segment could not be decoded.
                </p>
              </div>
            )}
          </Pane>
        </div>
      ) : null}

      {payload ? (
        <section className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="border-b border-line px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Claims
            </p>
          </div>

          <ul className="divide-y divide-line">
            {orderedClaimKeys(payload).map((claim) => {
              const value = payload[claim]
              const isTimeClaim = claim === 'exp' || claim === 'nbf' || claim === 'iat'
              const seconds = typeof value === 'number' ? value : null

              return (
                <li key={claim} className="px-4 py-2.5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-xs font-medium text-ink">{claim}</span>
                    <span className="min-w-0 break-all font-mono text-xs text-ink-soft">
                      {formatClaimValue(value)}
                    </span>
                    {isTimeClaim && seconds !== null ? (
                      <span className="ml-auto shrink-0 text-[11px] tabular-nums text-ink-faint">
                        {new Date(seconds * 1000).toLocaleString()} ·{' '}
                        {formatRelative(seconds * 1000, now)}
                      </span>
                    ) : null}
                  </div>
                  {CLAIM_GLOSSARY[claim] ? (
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                      {CLAIM_GLOSSARY[claim]}
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {hasToken ? (
        <section className="rounded-2xl border border-line bg-panel p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Verify signature
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
            HMAC verification runs locally against the secret you type below.
            RS256 and ES256 need a public key and are not supported in this step.
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              aria-label="HMAC secret"
              placeholder="HMAC secret"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
            />
            <button
              type="button"
              onClick={() => void runVerification()}
              disabled={verifying || secret.length === 0}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ShieldCheck size={14} />
              {verifying ? 'Verifying…' : 'Verify'}
            </button>
          </div>

          {verification ? (
            <p
              aria-live="polite"
              className={`mt-3 text-xs leading-relaxed ${
                verification.ok ? 'text-ok' : 'text-err'
              }`}
            >
              {verification.reason}
            </p>
          ) : null}

          {notice ? (
            <p aria-live="polite" className="mt-3 text-xs text-ink-soft">
              {notice}
            </p>
          ) : null}
        </section>
      ) : (
        <div className="rounded-2xl border border-line bg-panel p-6 text-center">
          <p className="text-xs leading-relaxed text-ink-faint">
            Nothing to inspect yet. Paste a token above, or press{' '}
            <span className="font-medium text-ink-soft">Sample token</span> to
            generate a signed one.
          </p>
        </div>
      )}
    </div>
  )
}
