import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseForm } from './index.js';

const CRLF = '\r\n';
const B = '----veskTypedFormBoundary1';

function multipartRequest(): Request {
  const body =
    `--${B}${CRLF}Content-Disposition: form-data; name="title"${CRLF}${CRLF}Holiday${CRLF}` +
    `--${B}${CRLF}Content-Disposition: form-data; name="avatar"; filename="a.png"${CRLF}` +
    `Content-Type: image/png${CRLF}${CRLF}PNG-DATA${CRLF}--${B}--${CRLF}`;
  return new Request('http://x/', {
    method: 'POST',
    headers: { 'content-type': `multipart/form-data; boundary=${B}` },
    body,
  });
}

interface UploadForm {
  title: string;
  avatar: File;
}

describe('parseForm', () => {
  it('returns typed fields and real File values', async () => {
    const result = await parseForm<UploadForm>(multipartRequest());
    assert.ok(!(result instanceof Response));
    assert.equal(result.title, 'Holiday');
    assert.ok(result.avatar instanceof File);
    assert.equal(result.avatar.name, 'a.png');
  });

  it('returns the error Response when limits reject the upload', async () => {
    const result = await parseForm<UploadForm>(multipartRequest(), { maxFileSize: 1 });
    assert.ok(result instanceof Response);
    assert.equal(result.status, 413);
  });
});
