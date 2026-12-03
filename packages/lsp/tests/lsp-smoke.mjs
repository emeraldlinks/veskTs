// LSP end-to-end smoke test.
//
// Spawns the bundled LSP server (extension/vsk-vscode/lsp-server/index.mjs)
// over stdio and exercises the main language features against a fixture:
// initialize, diagnostics, completions, hover, signature help, document
// symbols, formatting, on-type auto-close and go-to-definition.
//
// Usage: npm run test:lsp  (builds the bundle, then runs this file)

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..', '..', '..');

const SERVER = resolve(repoRoot, 'extension/vsk-vscode/lsp-server/index.mjs');
const FIXTURE = resolve(repoRoot, 'packages/lsp/tests/fixtures/basic');
const uri = 'file://' + FIXTURE + '/app/page.vsk';
const source = readFileSync(resolve(FIXTURE, 'app/page.vsk'), 'utf-8');

const child = spawn('node', [SERVER, '--stdio'], { stdio: ['pipe', 'pipe', 'pipe'] });

let buf = Buffer.alloc(0);
let contentLength = -1;
const pending = new Map();
let nextId = 1;
let diagnostics = [];

function processMessage(msg) {
  if (msg.method === 'textDocument/publishDiagnostics') {
    diagnostics = msg.params.diagnostics;
  }
  if (msg.id !== undefined && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
}

child.stdout.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  while (true) {
    if (contentLength === -1) {
      const headerEnd = buf.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = buf.slice(0, headerEnd).toString();
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (!m) { buf = buf.slice(headerEnd + 4); continue; }
      contentLength = parseInt(m[1], 10);
      buf = buf.slice(headerEnd + 4);
    }
    if (buf.length < contentLength) break;
    const body = buf.slice(0, contentLength).toString();
    buf = buf.slice(contentLength);
    contentLength = -1;
    try {
      processMessage(JSON.parse(body));
    } catch (e) {
      console.error('bad message:', body.slice(0, 200));
    }
  }
});

let stderr = '';
child.stderr.on('data', (d) => { stderr += d.toString(); });

function request(method, params, label) {
  return new Promise((resolvePromise) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      console.error(`TIMEOUT waiting for response to ${method}${label ? ' (' + label + ')' : ''} id=${id}`);
      if (stderr) console.error('server stderr:', stderr.slice(0, 3000));
      process.exit(3);
    }, 15000);
    pending.set(id, (msg) => { clearTimeout(timer); resolvePromise(msg); });
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(payload)}\r\n\r\n${payload}`);
  });
}

function notify(method, params) {
  const payload = JSON.stringify({ jsonrpc: '2.0', method, params });
  child.stdin.write(`Content-Length: ${Buffer.byteLength(payload)}\r\n\r\n${payload}`);
}

function pos(line, character) { return { line, character }; }

function results(r) { return (r && r.result) || (r && r.error) || r; }

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error(`FAIL: ${msg}`);
  } else {
    passed++;
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  // 1. initialize
  const init = await request('initialize', {
    processId: process.pid,
    rootUri: 'file://' + FIXTURE,
    capabilities: {},
    initializationOptions: { vesk: { 'tailwind.completion': true, tagAutoClose: true } },
  });
  const caps = init.result.capabilities;
  assert(caps.completionProvider, 'completionProvider advertised');
  assert(caps.completionProvider.triggerCharacters?.includes('<'), 'tag completion triggers on `<`');
  assert(caps.hoverProvider, 'hoverProvider advertised');
  assert(!caps.documentOnTypeFormattingProvider, 'onTypeFormatting removed (client-side autoclose now)');
  assert(caps.semanticTokensProvider, 'semantic tokens advertised');
  assert(caps.codeActionProvider, 'code actions advertised');
  assert(caps.inlayHintProvider, 'inlay hints advertised');

  notify('initialized', {});
  notify('textDocument/didOpen', {
    textDocument: { uri, languageId: 'vsk', version: 1, text: source },
  });
  // Volar computes diagnostics on didChange, not didOpen — send a no-op change.
  notify('textDocument/didChange', {
    textDocument: { uri, version: 2 },
    contentChanges: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, text: '' }],
  });
  // The bundled server inlines TypeScript and builds its first program lazily
  // (initialize + lib injection can exceed 10s on cold start), so diagnostics
  // arrive on their own schedule. Poll for the expected diagnostic instead of
  // sleeping a fixed amount — the old 8s sleep failed on slow machines.
  const diagDeadline = Date.now() + 45000;
  while (Date.now() < diagDeadline) {
    if (diagnostics.some(d => d.message.includes("Cannot find name 'undefinedVar'"))) {
      break;
    }
    await new Promise(r => setTimeout(r, 500));
  }
  // Keep the capture: a trailing publish (e.g. transient empty) must not clobber it.
  const diagSnapshot = [...diagnostics];

  // 2. diagnostics
  console.log('diagnostics received:', diagnostics.length, diagnostics.map(d => d.message).join(' | '));
  const undef = diagSnapshot.filter(d => d.message.includes("Cannot find name 'undefinedVar'"));
  assert(undef.length === 1, `diagnostics flag undefinedVar (${undef.length})`);
  const noUnknownComp = diagSnapshot.filter(d => d.message.includes('Unknown component') && d.message.includes('Card'));
  assert(noUnknownComp.length === 0, 'Card component not flagged as unknown');
  const unusedTrack = diagSnapshot.filter(d => d.message.includes("Unused import: 'track'"));
  assert(unusedTrack.length === 0, `used import 'track' not flagged unused (${unusedTrack.length})`);
  // jsxImportSource must NOT be defaulted by the LSP — TS would hunt for
  // '@vesk/runtime/jsx-runtime' module types that don't exist (TS2875).
  const jsxRuntimeErr = diagSnapshot.filter(d => d.message.includes('jsx-runtime'));
  assert(jsxRuntimeErr.length === 0, `no jsx-runtime module error (${jsxRuntimeErr.map(d => d.message).join('; ')})`);

  // 2b. intrinsic-element attributes are typed via AMBIENT IntrinsicElements
  // (not the `[elemName: string]: unknown` index signature).
  const h1Line = source.split('\n').findIndex(l => l.includes('<h1 '));
  const tagStartComp = await request('textDocument/completion', {
    textDocument: { uri },
    position: pos(h1Line, source.split('\n')[h1Line].indexOf('<h1') + 1),
  });
  const tagStartList = results(tagStartComp);
  const tagStartItems = Array.isArray(tagStartList) ? tagStartList : (tagStartList?.items ?? []);
  assert(tagStartItems.some((item) => item.label === 'div'), 'completion immediately after `<` includes HTML tags');

  const h1AttrCol = source.split('\n')[h1Line].indexOf('h1 ') + 3;
  const h1Comp = await request('textDocument/completion', {
    textDocument: { uri },
    position: pos(h1Line, h1AttrCol),
  });
  const h1List = results(h1Comp);
  const h1Items = Array.isArray(h1List) ? h1List : (h1List?.items ?? []);
  const h1Labels = h1Items.map(i => i.label);
  assert(h1Labels.includes('class'), `intrinsic attr completion includes 'class' (${h1Labels.slice(0, 12).join(',')})`);
  assert(h1Labels.includes('lang'), `intrinsic attr completion includes 'lang' (${h1Labels.slice(0, 12).join(',')})`);

  // 3. attr/prop completion on <Card title=... body=...>
  const line14 = source.split('\n')[14];
  const colAfter = line14.indexOf('Card ') + 5;
  const comp = await request('textDocument/completion', {
    textDocument: { uri },
    position: pos(14, colAfter),
  });
  const compList = results(comp);
  const compItems = Array.isArray(compList) ? compList : (compList?.items ?? []);
  const labels = compItems.map(i => i.label);
  assert(labels.includes('props'), `attr completion includes component prop 'props'`);
  assert(!labels.includes('title') && !labels.includes('body'), 'already-used attrs title/body filtered from completion');
  assert(labels.includes('onClick'), 'attr completion includes event handlers');

  // 4. expression completion inside {count}
  const line16 = source.split('\n')[16];
  const exprCol = line16.indexOf('{') + 1;
  const exprComp = await request('textDocument/completion', {
    textDocument: { uri },
    position: pos(16, exprCol),
  }, 'expression completion at {count}');
  const exprList = results(exprComp);
  const exprItems = Array.isArray(exprList) ? exprList : (exprList?.items ?? []);
  const exprLabels = exprItems.map(i => i.label);
  assert(exprLabels.includes('count'), 'expression completion includes reactive binding');
  assert(exprLabels.includes('track'), 'expression completion includes imported symbol');
  assert(exprLabels.includes('props'), 'expression completion includes props param');
  assert(exprLabels.includes('console'), 'expression completion includes globals');

  // 5. hover on event handler attribute onClick
  const line15 = source.split('\n')[15];
  const onClickCol = line15.indexOf('onClick');
  const hoverEv = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(15, onClickCol + 2),
  }, 'hover onClick');
  const hoverContent = results(hoverEv)?.contents?.value || '';
  assert(/clicked/i.test(hoverContent), `hover on onClick shows docs`);

  // 6. hover on component tag Card shows inferred props
  const cardCol = line14.indexOf('Card') + 1;
  const hoverCard = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(14, cardCol),
  });
  const cardHover = results(hoverCard)?.contents?.value || '';
  assert(cardHover.includes('title') && cardHover.includes('body'), `hover on Card shows inferred props`);

  // 7. signature help on track(
  const line10 = source.split('\n')[10];
  const sigCol = line10.indexOf('track') + 6;
  const sig = await request('textDocument/signatureHelp', {
    textDocument: { uri },
    position: pos(10, sigCol),
  }, 'signature help track');
  const sigRes = results(sig);
  assert(sigRes && sigRes.signatures && sigRes.signatures.length > 0, 'signature help for track');
  assert(!!sigRes && !!sigRes.signatures && !!sigRes.signatures[0] && (sigRes.signatures[0].label || '').includes('track'), 'signature label track(value)');

  // 8. document symbols
  const syms = await request('textDocument/documentSymbol', { textDocument: { uri } });
  const symLabels = (results(syms) || []).map(s => s.name);
  assert(symLabels.includes('Card') && symLabels.includes('Home'), `document symbols (${symLabels.join(',')})`);

  // 9. formatting
  const fmt = await request('textDocument/formatting', {
    textDocument: { uri },
    options: { tabSize: 2, insertSpaces: true },
  });
  const edits = results(fmt);
  assert(Array.isArray(edits) && edits.length > 0, 'formatting returns edits');

  // 9b. formatting goes through the Prettier printer (not the indenter fallback)
  const messyUri = 'file://' + FIXTURE + '/app/messy.vsk';
  const messy = `component Messy (){\nconst  &[n] = track(1)\n\n<p> {n}  </p>\n}`;
  notify('textDocument/didOpen', {
    textDocument: { uri: messyUri, languageId: 'vsk', version: 1, text: messy },
  });
  await new Promise(r => setTimeout(r, 100));
  const fm = await request('textDocument/formatting', {
    textDocument: { uri: messyUri },
    options: { tabSize: 2, insertSpaces: true },
  }, 'format messy doc');
  const fEdits = results(fm);
  assert(Array.isArray(fEdits) && fEdits.length > 0, 'messy doc formatting returns edits');
  const expectedFmt = `component Messy {\n  const &[n] = track(1)\n\n  <p>{n}</p>\n}\n`;
  assert(fEdits[0].newText === expectedFmt, `prettier normalized output (got: ${JSON.stringify(fEdits[0].newText)})`);

  // 10. on-type formatting removed — tag auto-close is handled client-side (Emmet-style)

  // 11. go to definition for Card
  const def = await request('textDocument/definition', {
    textDocument: { uri },
    position: pos(14, cardCol),
  });
  const defRes = results(def);
  assert(!!defRes && (Array.isArray(defRes) ? defRes.length > 0 : true), 'definition for Card resolves');

  const refs = await request('textDocument/references', {
    textDocument: { uri },
    position: pos(14, cardCol),
    context: { includeDeclaration: true },
  });
  const refRes = results(refs);
  assert(Array.isArray(refRes) && refRes.length >= 2, `references for Card include declaration and use (${refRes?.length ?? 0})`);

  const rename = await request('textDocument/rename', {
    textDocument: { uri },
    position: pos(14, cardCol),
    newName: 'ProductCard',
  });
  const renameChanges = results(rename)?.changes?.[uri] ?? [];
  assert(renameChanges.length >= 2, `rename for Card edits declaration and use (${renameChanges.length})`);
  assert(renameChanges.every((edit) => edit.newText === 'ProductCard'), 'rename edits use the requested identifier');

  const undefDiagnostic = diagSnapshot.find((diagnostic) => diagnostic.message.includes("Cannot find name 'undefinedVar'"));
  const codeActions = await request('textDocument/codeAction', {
    textDocument: { uri },
    range: undefDiagnostic?.range ?? { start: pos(0, 0), end: pos(0, 0) },
    context: { diagnostics: undefDiagnostic ? [undefDiagnostic] : [] },
  });
  assert(Array.isArray(results(codeActions)), 'code-action request returns an LSP action list');

  const semanticTokens = await request('textDocument/semanticTokens/full', { textDocument: { uri } });
  const semanticData = results(semanticTokens)?.data;
  assert(Array.isArray(semanticData) && semanticData.length > 0, `semantic tokens return encoded token data (${semanticData?.length ?? 0})`);

  const lastLine = source.split('\n').length - 1;
  const lastCharacter = source.split('\n')[lastLine].length;
  const inlayHints = await request('textDocument/inlayHint', {
    textDocument: { uri },
    range: { start: pos(0, 0), end: pos(lastLine, lastCharacter) },
  });
  assert(Array.isArray(results(inlayHints)), 'inlay-hint request returns a list');

  // 12. hover on HTML element <h1>
  const h1Col = source.split('\n')[13].indexOf('<h1') + 1;
  const hoverHtml = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(13, h1Col),
  }, 'hover h1');
  const htmlHover = results(hoverHtml)?.contents?.value || '';
  assert(/section heading/i.test(htmlHover), `hover on HTML element <h1> shows docs`);

  // 13. hover on reactive binding count
  const countCol = source.split('\n')[16].indexOf('{count}') + 1;
  const hoverReactive = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(16, countCol),
  }, 'hover reactive count');
  const reactiveHover = results(hoverReactive)?.contents?.value || '';
  assert(/reactive binding/i.test(reactiveHover), `hover on reactive binding count shows info`);

  // 13b. Md raw-HTML policy: warnings inside markdown template strings + <Md> hover
  // The file must exist on disk — volar only pushes diagnostics for project files.
  const mdDocPath = resolve(FIXTURE, 'app/md-doc.vsk');
  const mdDocUri = 'file://' + mdDocPath;
  const mdDoc = [
    "import { Md } from '@vesk/runtime'",
    '',
    'component MdDoc {',
    '\tconst doc = `<a id="custom-target">d</a>`',
    '\t<Md content={doc} />',
    '}',
  ].join('\n');
  writeFileSync(mdDocPath, mdDoc, 'utf-8');
  notify('textDocument/didOpen', {
    textDocument: { uri: mdDocUri, languageId: 'vsk', version: 1, text: mdDoc },
  });
  await new Promise(r => setTimeout(r, 100));
  notify('textDocument/didChange', {
    textDocument: { uri: mdDocUri, version: 2 },
    contentChanges: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, text: '' }],
  });
  // Poll: the md-html diagnostic arrives on volar's own schedule.
  const mdDeadline = Date.now() + 30000;
  while (Date.now() < mdDeadline) {
    if (diagnostics.some(d => d.code === 'vesk-md-html')) break;
    await new Promise(r => setTimeout(r, 500));
  }
  const mdHtmlDiags = diagnostics.filter(d => d.code === 'vesk-md-html');
  assert(mdHtmlDiags.length >= 1, `md raw-HTML diagnostic emitted (${mdHtmlDiags.length})`);
  assert(mdHtmlDiags.some(d => d.message.includes('ESCAPED')), 'md html diagnostic explains default escaping');
  const mdTagLine = mdDoc.split('\n')[4].indexOf('<Md');
  const hoverMd = await request('textDocument/hover', {
    textDocument: { uri: mdDocUri },
    position: pos(4, mdTagLine + 1),
  }, 'hover <Md>');
  const mdHover = results(hoverMd)?.contents?.value || '';
  assert(/markdown renderer/i.test(mdHover), `hover on <Md> shows policy docs`);

  // 14-15. import definition: open the imports fixture
  const impUri = 'file://' + FIXTURE + '/app/imports.vsk';
  const impSource = readFileSync(resolve(FIXTURE, 'app/imports.vsk'), 'utf-8');
  notify('textDocument/didOpen', {
    textDocument: { uri: impUri, languageId: 'vsk', version: 1, text: impSource },
  });
  await new Promise(r => setTimeout(r, 200));
  const impLine = impSource.split('\n')[0];
  const pathCol = impLine.indexOf('../lib/helpers') + 1;
  const importDef = await request('textDocument/definition', {
    textDocument: { uri: impUri },
    position: pos(0, pathCol),
  }, 'definition import path');
  const importDefRes = results(importDef);
  assert(!!importDefRes && (Array.isArray(importDefRes) ? importDefRes.length > 0 : true), 'definition on import path resolves');
  const helperCol = impLine.indexOf('helper') + 1;
  const symDef = await request('textDocument/definition', {
    textDocument: { uri: impUri },
    position: pos(0, helperCol),
  }, 'definition imported symbol');
  const symDefRes = results(symDef);
  assert(!!symDefRes && (Array.isArray(symDefRes) ? symDefRes.length > 0 : true), 'definition on imported symbol resolves');
  notify('textDocument/didClose', { textDocument: { uri: impUri } });

  // 12. hover on typed component prop shows type
  const typedLine = source.split('\n').findIndex(l => l.includes('<Typed value='));
  const typedAttrCol = source.split('\n')[typedLine].indexOf('value');
  const typedHover = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(typedLine, typedAttrCol),
  }, 'hover typed prop');
  const typedHoverText = (results(typedHover)?.contents?.value || '');
  assert(typedHoverText.includes('number'), `typed prop hover includes type (got: ${typedHoverText.slice(0, 200)})`);

  // 13. hover on interface shows declaration block
  const ifaceLine = source.split('\n').findIndex(l => l.includes('interface IFoo'));
  const ifaceHover = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(ifaceLine, source.split('\n')[ifaceLine].indexOf('IFoo')),
  }, 'hover interface');
  const ifaceText = (results(ifaceHover)?.contents?.value || '');
  assert(ifaceText.includes('interface') && ifaceText.includes('IFoo'), `interface hover shows declaration (got: ${ifaceText.slice(0, 200)})`);

  // 14. hover on reactive binding includes type
  const rCountLine = source.split('\n').findIndex(l => l.includes('<p>{count}</p>'));
  const rCountCol = source.split('\n')[rCountLine].indexOf('count');
  const countHover = await request('textDocument/hover', {
    textDocument: { uri },
    position: pos(rCountLine, rCountCol),
  }, 'hover reactive count type');
  const countText = (results(countHover)?.contents?.value || '');
  assert(countText.includes('number') || countText.includes('reactive'), `reactive hover includes type (got: ${countText.slice(0, 200)})`);

  // 15. definition on reactive binding count resolves to declaration
  const countDef = await request('textDocument/definition', {
    textDocument: { uri },
    position: pos(rCountLine, rCountCol),
  }, 'definition reactive count');
  const countDefRes = results(countDef);
  assert(!!countDefRes && (Array.isArray(countDefRes) ? countDefRes.length > 0 : true), 'definition on reactive count resolves');

  // 16. definition on imported track resolves to @vesk/runtime source
  const rTrackLine = source.split('\n').findIndex(l => /import\s*\{[^}]*\btrack\b/.test(l) && l.includes('@vesk/runtime'));
  const rTrackCol = source.split('\n')[rTrackLine].indexOf('track');
  const trackDef = await request('textDocument/definition', {
    textDocument: { uri },
    position: pos(rTrackLine, rTrackCol),
  }, 'definition track');
  const trackDefRes = results(trackDef);
  assert(!!trackDefRes && (Array.isArray(trackDefRes) ? trackDefRes.length > 0 : true), 'definition on track resolves to runtime');

  // 17. hover on awaited useFetch variable shows inferred type + declaration source
  const asyncUri = 'file://' + FIXTURE + '/app/async.vsk';
  const asyncSource = readFileSync(resolve(FIXTURE, 'app/async.vsk'), 'utf-8');
  notify('textDocument/didOpen', {
    textDocument: { uri: asyncUri, languageId: 'vsk', version: 1, text: asyncSource },
  });
  await new Promise(r => setTimeout(r, 200));
  const postsLine = asyncSource.split('\n').findIndex(l => l.includes('const posts'));
  const postsCol = asyncSource.split('\n')[postsLine].indexOf('posts') + 2;
  const postsHover = await request('textDocument/hover', {
    textDocument: { uri: asyncUri },
    position: pos(postsLine, postsCol),
  }, 'hover awaited posts');
  const postsText = (results(postsHover)?.contents?.value || '');
  assert(postsText.includes('Post[]'), `hover on awaited useFetch shows inferred type Post[] (got: ${postsText.slice(0, 300)})`);

  // hover on the useFetch identifier shows its declaration (from the ambient
  // runtime d.ts; hovering posts itself only yields `const posts: Post[]`).
  const ufLine = asyncSource.split('\n').findIndex(l => l.includes('useFetch'));
  const ufCol = asyncSource.split('\n')[ufLine].indexOf('useFetch') + 2;
  const ufHover = await request('textDocument/hover', {
    textDocument: { uri: asyncUri },
    position: pos(ufLine, ufCol),
  }, 'hover useFetch identifier');
  const ufText = (results(ufHover)?.contents?.value || '');
  assert(ufText.includes('useFetch'), `hover on useFetch identifier shows declaration (got: ${ufText.slice(0, 300)})`);

  const loadedLine = asyncSource.split('\n').findIndex(l => l.includes('const loaded'));
  const loadedCol = asyncSource.split('\n')[loadedLine].indexOf('loaded') + 2;
  const loadedHover = await request('textDocument/hover', {
    textDocument: { uri: asyncUri },
    position: pos(loadedLine, loadedCol),
  }, 'hover awaited string');
  const loadedText = (results(loadedHover)?.contents?.value || '');
  assert(loadedText.includes('string'), `hover on awaited string-typed useFetch shows string (got: ${loadedText.slice(0, 300)})`);
  notify('textDocument/didClose', { textDocument: { uri: asyncUri } });

  await request('shutdown', null);
  notify('exit', null);
  child.kill();

  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  if (stderr) console.error('server stderr:', stderr.slice(0, 500));
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('Fatal:', e.message);
  console.error(e.stack);
  if (stderr) console.error('server stderr:', stderr.slice(0, 2000));
  process.exit(1);
});
