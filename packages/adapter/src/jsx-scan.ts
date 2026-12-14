import { tokenizeCode, type CodeToken } from '@vesk/compiler/src/tokens';

export interface JsxTag {
  name: string;
  closing: boolean;
  selfClosing: boolean;
  attrs: Map<string, string | null>;
  start: number;
  end: number;
}

function isTagEnd(tokens: CodeToken[], i: number): boolean {
  return tokens[i]?.label === 'jsxTagEnd';
}

export function collectJsxTags(source: string): JsxTag[] | null {
  const tokens = tokenizeCode(source);
  if (!tokens) return null;
  const tags: JsxTag[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].label !== 'jsxTagStart') continue;
    let k = i + 1;
    let closing = false;
    if (tokens[k]?.label === '/') {
      closing = true;
      k++;
    }
    const nameToken = tokens[k];
    if (!nameToken || nameToken.label !== 'jsxName' || !nameToken.value) continue;
    const attrs = new Map<string, string | null>();
    let selfClosing = false;
    let exprDepth = 0;
    let end = nameToken.end;
    let n = k + 1;
    for (; n < tokens.length; n++) {
      const t = tokens[n];
      if (exprDepth === 0 && t.label === 'jsxTagEnd') {
        end = t.end;
        break;
      }
      if (exprDepth === 0 && t.label === '/' && isTagEnd(tokens, n + 1)) {
        selfClosing = true;
        end = tokens[n + 1].end;
        break;
      }
      if (t.label === '{') exprDepth++;
      else if (t.label === '}') exprDepth = Math.max(0, exprDepth - 1);
      else if (!closing && exprDepth === 0 && t.label === 'jsxName' && t.value) {
        let value: string | null = null;
        if (tokens[n + 1]?.label === '=' && tokens[n + 2]?.label === 'string') {
          value = tokens[n + 2].value;
        }
        if (!attrs.has(t.value)) attrs.set(t.value, value);
      }
    }
    tags.push({
      name: nameToken.value,
      closing,
      selfClosing,
      attrs,
      start: tokens[i].start,
      end,
    });
  }
  return tags;
}
