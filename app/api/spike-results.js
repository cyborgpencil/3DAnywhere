const MAX_BODY_BYTES = 512 * 1024;

function sendJson(res, statusCode, body) {
  res.statusCode = statusCode;
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  if (typeof res.json === 'function') {
    res.json(body);
    return;
  }
  res.end(JSON.stringify(body));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readRawBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buffer.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      return { tooLarge: true, text: '' };
    }
    chunks.push(buffer);
  }

  return { tooLarge: false, text: Buffer.concat(chunks).toString('utf8') };
}

function parsePreParsedBody(body) {
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload exceeds 512 KB limit.' };
    }
    try {
      const parsed = JSON.parse(body);
      return isPlainObject(parsed)
        ? { status: 200, data: parsed }
        : { status: 400, error: 'Body must be a JSON object.' };
    } catch {
      return { status: 400, error: 'Invalid JSON body.' };
    }
  }
  if (isPlainObject(body)) {
    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      return { status: 413, error: 'Payload exceeds 512 KB limit.' };
    }
    return { status: 200, data: body };
  }
  return { status: 400, error: 'Body must be a JSON object.' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Allow', 'POST');
    }
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const contentLengthHeader = req.headers?.['content-length'];
  const contentLength =
    typeof contentLengthHeader === 'string' ? Number.parseInt(contentLengthHeader, 10) : Number.NaN;
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    sendJson(res, 413, { ok: false, error: 'Payload exceeds 512 KB limit.' });
    return;
  }

  let parsedPayload;
  if (req.body !== undefined) {
    const result = parsePreParsedBody(req.body);
    if (result.status !== 200) {
      sendJson(res, result.status, { ok: false, error: result.error });
      return;
    }
    parsedPayload = result.data;
  } else {
    const raw = await readRawBody(req);
    if (raw.tooLarge) {
      sendJson(res, 413, { ok: false, error: 'Payload exceeds 512 KB limit.' });
      return;
    }
    try {
      const parsed = JSON.parse(raw.text);
      if (!isPlainObject(parsed)) {
        sendJson(res, 400, { ok: false, error: 'Body must be a JSON object.' });
        return;
      }
      parsedPayload = parsed;
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
      return;
    }
  }

  const serialized = JSON.stringify(parsedPayload);
  console.log(`SPIKE_RESULT ${serialized}`);
  // Log viewers may truncate long lines, so large payloads are also logged in numbered chunks.
  const CHUNK_CHARS = 3000;
  if (serialized.length > CHUNK_CHARS) {
    const id = Date.now().toString(36);
    const total = Math.ceil(serialized.length / CHUNK_CHARS);
    for (let i = 0; i < total; i += 1) {
      const part = serialized.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS);
      console.log(`SPIKE_CHUNK ${id} ${i + 1}/${total} ${part}`);
    }
  }
  sendJson(res, 200, { ok: true, receivedAt: new Date().toISOString() });
}
