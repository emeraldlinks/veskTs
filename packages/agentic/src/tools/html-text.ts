function isSpaceChar(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v';
}

function indexOfIgnoreCase(source: string, needle: string, from: number): number {
  const lowerNeedle = needle.toLowerCase();
  const limit = source.length - needle.length;
  for (let i = Math.max(0, from); i <= limit; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (source[i + j].toLowerCase() !== lowerNeedle[j]) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

export function stripTags(html: string, replacement = ''): string {
  let out = '';
  let i = 0;
  while (i < html.length) {
    if (html[i] === '<') {
      const close = html.indexOf('>', i + 1);
      if (close === -1) {
        out += html.slice(i);
        break;
      }
      out += replacement;
      i = close + 1;
      continue;
    }
    out += html[i];
    i += 1;
  }
  return out;
}

export function stripElement(html: string, tagName: string): string {
  const openNeedle = '<' + tagName;
  const closeNeedle = '</' + tagName;
  let out = '';
  let i = 0;
  while (i < html.length) {
    const open = indexOfIgnoreCase(html, openNeedle, i);
    if (open === -1) {
      out += html.slice(i);
      break;
    }
    const openEnd = html.indexOf('>', open + openNeedle.length);
    if (openEnd === -1) {
      out += html.slice(i);
      break;
    }
    const close = indexOfIgnoreCase(html, closeNeedle, openEnd + 1);
    if (close === -1) {
      out += html.slice(i);
      break;
    }
    const closeEnd = html.indexOf('>', close + closeNeedle.length);
    if (closeEnd === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, open);
    i = closeEnd + 1;
  }
  return out;
}

export function collapseWhitespace(value: string): string {
  let out = '';
  let pendingSpace = false;
  for (const ch of value) {
    if (isSpaceChar(ch)) {
      pendingSpace = out.length > 0;
      continue;
    }
    if (pendingSpace) {
      out += ' ';
      pendingSpace = false;
    }
    out += ch;
  }
  return out;
}
