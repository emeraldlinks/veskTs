import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(root, 'test-app');
const port = 3004;
const base = `http://127.0.0.1:${port}`;
const spec = JSON.parse(readFileSync(join(appDir, 'dist/static/public/openapi.json'), 'utf8'));

const urlEncodedBody = spec.paths['/api/docs-form'].post.requestBody.content['application/x-www-form-urlencoded'];
assert.deepEqual(urlEncodedBody.schema.required, ['name', 'email']);
assert.equal(urlEncodedBody.schema.properties.email.type, 'string');

const multipartBody = spec.paths['/api/docs-upload'].post.requestBody.content['multipart/form-data'];
assert.equal(multipartBody.schema.properties.avatar.format, 'binary');
assert.equal(multipartBody.encoding.avatar.contentType, 'application/octet-stream');

const directFileBody = spec.paths['/api/docs-files'].post.requestBody.content['multipart/form-data'];
assert.equal(directFileBody.schema.properties.avatar.format, 'binary');
assert.deepEqual(directFileBody.schema.required, ['avatar']);
assert.equal(directFileBody.encoding.avatar.contentType, 'application/octet-stream');
const directFilesBody = spec.paths['/api/docs-files'].put.requestBody.content['multipart/form-data'];
assert.equal(directFilesBody.schema.properties.photos.items.format, 'binary');
assert.equal(directFilesBody.schema.properties.photos.maxItems, 3);
assert.deepEqual(directFilesBody.schema.required, []);

const child = spawn(process.execPath, [join(appDir, 'node_modules/vesk/dist/cli.js'), 'start', '--port', String(port)], {
	cwd: appDir,
	stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (chunk) => { output += chunk.toString(); });
child.stderr.on('data', (chunk) => { output += chunk.toString(); });

async function waitForServer() {
	for (let attempt = 0; attempt < 100; attempt++) {
		try {
			const response = await fetch(`${base}/openapi.json`);
			if (response.ok) return;
		} catch {}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
	}
	throw new Error(`test-app server did not start:\n${output}`);
}

try {
	await waitForServer();

	const formResponse = await fetch(`${base}/api/docs-form`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: 'name=Ada&email=ada%40example.com&subscribe=on',
	});
	assert.equal(formResponse.status, 200);
	assert.deepEqual(await formResponse.json(), {
		ok: true,
		name: 'Ada',
		email: 'ada@example.com',
		message: '',
		subscribe: true,
	});

	const upload = new FormData();
	upload.set('title', 'Swagger fixture');
	upload.set('avatar', new Blob(['hello'], { type: 'text/plain' }), 'avatar.txt');
	upload.append('tags', 'docs');
	upload.append('tags', 'upload');
	const uploadResponse = await fetch(`${base}/api/docs-upload`, { method: 'POST', body: upload });
	assert.equal(uploadResponse.status, 200);
	const uploadJson = await uploadResponse.json();
	assert.equal(uploadJson.ok, true);
	assert.equal(uploadJson.title, 'Swagger fixture');
	assert.deepEqual(uploadJson.tags, ['docs', 'upload']);
	assert.deepEqual(uploadJson.file, { name: 'avatar.txt', size: 5, type: 'text/plain' });

	const directUpload = new FormData();
	directUpload.set('avatar', new Blob(['abc'], { type: 'text/plain' }), 'dx.txt');
	const directFileResponse = await fetch(`${base}/api/docs-files`, { method: 'POST', body: directUpload });
	assert.equal(directFileResponse.status, 200);
	const directFileJson = await directFileResponse.json();
	assert.equal(directFileJson.avatar.name, 'dx.txt');
	assert.equal(directFileJson.bytes, 3);

	const missingFileResponse = await fetch(`${base}/api/docs-files`, { method: 'POST', body: new FormData() });
	assert.equal(missingFileResponse.status, 400);
	assert.equal((await missingFileResponse.json()).code, 'MISSING_FILE');

	const multiUpload = new FormData();
	multiUpload.append('photos', new Blob(['ONE'], { type: 'text/plain' }), 'one.txt');
	multiUpload.append('photos', new Blob(['TWO'], { type: 'text/plain' }), 'two.txt');
	const directFilesResponse = await fetch(`${base}/api/docs-files`, { method: 'PUT', body: multiUpload });
	assert.equal(directFilesResponse.status, 200);
	assert.deepEqual((await directFilesResponse.json()).photos, [
		{ name: 'one.txt', size: 3 },
		{ name: 'two.txt', size: 3 },
	]);

	const pageResponse = await fetch(`${base}/docs-forms`);
	const html = await pageResponse.text();
	assert.equal(pageResponse.status, 200);
	assert.ok(html.includes('action="/api/docs-form"'), 'urlencoded demo form is rendered');
	assert.ok(html.includes('enctype="multipart/form-data"'), 'multipart demo form is rendered');
	assert.ok(html.includes('action="/api/docs-upload"'), 'upload demo form is rendered');

	console.log('docs swagger: 9 passed');
} finally {
	child.kill('SIGTERM');
}
