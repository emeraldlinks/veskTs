/**
 * Compile-time diagnostic for the PHP backend.
 *
 * Every unsupported construct throws one of these instead of silently emitting
 * a placeholder. The message carries the source file, line and column so the
 * CLI can print an actionable error.
 */
export class PhpCompileError extends Error {
  readonly code: string;
  readonly file: string;
  readonly line: number;
  readonly column: number;

  constructor(code: string, message: string, file: string, line: number, column: number) {
    super(message);
    this.name = 'PhpCompileError';
    this.code = code;
    this.file = file;
    this.line = line;
    this.column = column;
  }

  toString(): string {
    const where = this.file ? `${this.file}${this.line ? `:${this.line}${this.column ? `:${this.column}` : ''}` : ''}` : '<unknown>';
    return `[vesk/php-api ${this.code}] ${where}\n  ${this.message}`;
  }
}

export function locOf(node: any): { line: number; column: number } {
  const loc = node && node.loc && node.loc.start;
  return { line: loc && typeof loc.line === 'number' ? loc.line : 0, column: loc && typeof loc.column === 'number' ? loc.column + 1 : 0 };
}

export function unsupported(message: string, file: string, node: any): PhpCompileError {
  const { line, column } = locOf(node);
  return new PhpCompileError('UNSUPPORTED', message, file, line, column);
}
