import { createHash, createHmac } from 'node:crypto'

export class PreconditionFailedError extends Error {
  constructor(message = 'Object precondition failed') {
    super(message)
    this.name = 'PreconditionFailedError'
    this.status = 412
  }
}

const EMPTY_HASH = createHash('sha256').update('').digest('hex')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const hmac = (key, value) => createHmac('sha256', key).update(value).digest()

function encodePath(key) {
  return key.split('/').map(encodeURIComponent).join('/')
}

function amzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { timestamp: iso, day: iso.slice(0, 8) }
}

export function formatETag(etag) {
  if (!etag) return ''
  const raw = String(etag).trim().replace(/^W\//, '')
  return raw.startsWith('"') && raw.endsWith('"') ? raw : '"' + raw.replace(/^"|"$/g, '') + '"'
}

function config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim()
  const bucket = process.env.R2_BUCKET?.trim()
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim()
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing R2 environment variables (R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)')
  }
  const host = accountId + '.r2.cloudflarestorage.com'
  return { bucket, accessKeyId, secretAccessKey, host }
}

export function signRequest({ method, key, body, headers = {}, cfg = config(), now = new Date() }) {
  const { bucket, accessKeyId, secretAccessKey, host } = cfg
  const canonicalUri = '/' + encodeURIComponent(bucket) + '/' + encodePath(key)
  const payloadHash = body ? sha256(body) : EMPTY_HASH
  const { timestamp, day } = amzDate(now)
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), k.toLowerCase() === 'if-match' ? formatETag(v) : String(v).trim()]),
  )
  const signed = {
    ...normalized,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': timestamp,
  }
  const names = Object.keys(signed).sort()
  const canonicalHeaders = names.map((name) => name + ':' + signed[name] + '\n').join('')
  const signedHeaders = names.join(';')
  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const scope = day + '/auto/s3/aws4_request'
  const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, sha256(canonicalRequest)].join('\n')
  const kDate = hmac('AWS4' + secretAccessKey, day)
  const kRegion = hmac(kDate, 'auto')
  const kService = hmac(kRegion, 's3')
  const kSigning = hmac(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')
  const authorization =
    'AWS4-HMAC-SHA256 Credential=' +
    accessKeyId +
    '/' +
    scope +
    ', SignedHeaders=' +
    signedHeaders +
    ', Signature=' +
    signature
  return {
    url: 'https://' + host + canonicalUri,
    headers: { ...signed, authorization },
  }
}

export async function getObject(key) {
  const req = signRequest({ method: 'GET', key })
  const res = await fetch(req.url, { headers: req.headers, signal: AbortSignal.timeout(10000) })
  if (res.status === 404) return null
  if (!res.ok) throw new Error('R2 GET failed: HTTP ' + res.status + ' ' + key)
  const body = Buffer.from(await res.arrayBuffer())
  return { body, etag: formatETag(res.headers.get('etag')) }
}

export async function putObject(key, body, { contentType = 'application/octet-stream', ifMatch, ifNoneMatch } = {}) {
  const headers = { 'content-type': contentType }
  if (ifMatch) headers['if-match'] = formatETag(ifMatch)
  if (ifNoneMatch) headers['if-none-match'] = ifNoneMatch
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body)
  const req = signRequest({ method: 'PUT', key, body: payload, headers })
  const res = await fetch(req.url, {
    method: 'PUT',
    headers: req.headers,
    body: payload,
    signal: AbortSignal.timeout(15000),
  })
  if (res.status === 412) throw new PreconditionFailedError('R2 precondition failed: ' + key)
  if (!res.ok) throw new Error('R2 PUT failed: HTTP ' + res.status + ' ' + key)
  return { etag: formatETag(res.headers.get('etag')) }
}
