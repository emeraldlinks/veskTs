/** Internal character-level text helpers for the runtime. */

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

export function escapeAttr(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    out += c === '"' ? '&quot;' : c;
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

export function trimTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return s.slice(0, end);
}

export function collapseSlashes(s: string): string {
  let out = '';
  let slash = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '/') {
      if (!slash) out += '/';
      slash = true;
    } else {
      out += s[i];
      slash = false;
    }
  }
  return out;
}

export function hasUrlScheme(value: string): boolean {
  if (value.length < 2) return false;
  const first = value[0];
  if (!((first >= 'a' && first <= 'z') || (first >= 'A' && first <= 'Z'))) return false;
  for (let i = 1; i < value.length; i++) {
    const c = value[i];
    if (c === ':') return true;
    const ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
      || c === '+' || c === '.' || c === '-';
    if (!ok) return false;
  }
  return false;
}

export function isHttpUrl(value: string): boolean {
  const lower = value.toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://');
}

export function isValidEmail(value: string): boolean {  let at = -1;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '@') {
      if (at !== -1) return false;
      at = i;
    } else if (isWhitespace(c)) return false;
  }
  if (at <= 0 || at >= value.length - 1) return false;
  let dot = -1;
  for (let i = at + 1; i < value.length; i++) {
    if (value[i] === '.') dot = i;
  }
  return dot > at + 1 && dot < value.length - 1;
}

export function kebabCase(key: string): string {
  let out = '';
  for (let i = 0; i < key.length; i++) {
    const c = key[i];
    if (c >= 'A' && c <= 'Z') out += '-' + c.toLowerCase();
    else out += c;
  }
  return out;
}

export function escapeScriptText(value: string): string {
  let out = '';
  let i = 0;
  while (i < value.length) {
    if (value.startsWith('</script>', i)) {
      out += '<\\/script>';
      i += '</script>'.length;
    } else {
      out += value[i];
      i++;
    }
  }
  return out;
}

export function slugify(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    const ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '-';
    out += ok ? c : '-';
  }
  return out;
}
