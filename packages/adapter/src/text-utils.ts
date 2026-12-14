/** Internal character-level text helpers used by adapter codegen/dev tooling. */

export function isWhitespace(c: string | undefined): boolean {
  if (!c) return false;
  if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f') return true;
  const code = c.charCodeAt(0);
  return code === 0x00a0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a)
    || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f
    || code === 0x3000 || code === 0xfeff;
}

export function escapeHtml(value: string, quotes = true): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '&') out += '&amp;';
    else if (c === '<') out += '&lt;';
    else if (c === '>') out += '&gt;';
    else if (quotes && c === '"') out += '&quot;';
    else if (quotes && c === "'") out += '&#39;';
    else out += c;
  }
  return out;
}

export function escapeJsTemplate(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') out += '\\\\';
    else if (c === '`') out += '\\`';
    else if (c === '$') out += '\\$';
    else out += c;
  }
  return out;
}

export function escapeRegExpText(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '.' || c === '*' || c === '+' || c === '?' || c === '^' || c === '$'
      || c === '{' || c === '}' || c === '(' || c === ')' || c === '|'
      || c === '[' || c === ']' || c === '\\') out += '\\';
    out += c;
  }
  return out;
}

export function collapseWhitespace(s: string): string {
  let out = '';
  let pending = false;
  for (let i = 0; i < s.length; i++) {
    if (isWhitespace(s[i])) pending = out.length > 0;
    else {
      if (pending) out += ' ';
      out += s[i];
      pending = false;
    }
  }
  return out;
}

export function trimTrailingWhitespace(s: string): string {
  let end = s.length;
  while (end > 0 && isWhitespace(s[end - 1])) end--;
  return s.slice(0, end);
}

export function trimNewlines(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && (s[start] === '\n' || s[start] === '\r')) start++;
  while (end > start && (s[end - 1] === '\n' || s[end - 1] === '\r')) end--;
  return s.slice(start, end);
}

export function underscoreBrackets(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    out += c === '[' || c === ']' ? '_' : c;
  }
  return out;
}
