type Token =
  | { readonly kind: 'num'; readonly value: number }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'op'; readonly ch: string };

const MAX_EXPR_LENGTH = 240;

function tokenize(src: string): readonly Token[] {
  if (src.length > MAX_EXPR_LENGTH) {
    throw new Error('Expression is too long.');
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src.charAt(i);
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[0-9.]/.test(src.charAt(end))) end += 1;
      const num = Number(src.slice(i, end));
      if (!Number.isFinite(num))
        throw new Error(`Invalid number in expression: ${src.slice(i, end)}`);
      tokens.push({ kind: 'num', value: num });
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[A-Za-z0-9_]/.test(src.charAt(end))) end += 1;
      tokens.push({ kind: 'ident', name: src.slice(i, end) });
      i = end;
      continue;
    }
    if ('+-*/(),'.includes(ch)) {
      tokens.push({ kind: 'op', ch });
      i += 1;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression.`);
  }
  return tokens;
}

class ExprParser {
  private pos = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly vars: Readonly<Record<string, number>>,
  ) {}

  parse(): number {
    const val = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing token in expression.');
    }
    if (!Number.isFinite(val)) throw new Error('Expression produced non-finite result.');
    return val;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private parseAddSub(): number {
    let left = this.parseMulDiv();
    while (this.peek()?.kind === 'op') {
      const op = (this.peek() as { kind: 'op'; ch: string }).ch;
      if (op !== '+' && op !== '-') break;
      this.pos += 1;
      const right = this.parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  private parseMulDiv(): number {
    let left = this.parseUnary();
    while (this.peek()?.kind === 'op') {
      const op = (this.peek() as { kind: 'op'; ch: string }).ch;
      if (op !== '*' && op !== '/') break;
      this.pos += 1;
      const right = this.parseUnary();
      if (op === '/' && right === 0) throw new Error('Division by zero in expression.');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  private parseUnary(): number {
    const t = this.peek();
    if (t?.kind === 'op' && (t.ch === '+' || t.ch === '-')) {
      this.pos += 1;
      const inner = this.parseUnary();
      return t.ch === '-' ? -inner : inner;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const t = this.peek();
    if (!t) throw new Error('Unexpected end of expression.');
    if (t.kind === 'num') {
      this.pos += 1;
      return t.value;
    }
    if (t.kind === 'ident') {
      this.pos += 1;
      if (this.peek()?.kind === 'op' && (this.peek() as { kind: 'op'; ch: string }).ch === '(') {
        return this.parseCall(t.name);
      }
      const val = this.vars[t.name];
      if (val === undefined) throw new Error(`Unknown variable "${t.name}".`);
      return val;
    }
    if (t.ch === '(') {
      this.pos += 1;
      const val = this.parseAddSub();
      const close = this.peek();
      if (close?.kind !== 'op' || close.ch !== ')') {
        throw new Error('Missing closing ")".');
      }
      this.pos += 1;
      return val;
    }
    throw new Error('Invalid syntax in expression.');
  }

  private parseCall(fnName: string): number {
    this.pos += 1; // consume '('
    const args: number[] = [];
    if (!(this.peek()?.kind === 'op' && (this.peek() as { kind: 'op'; ch: string }).ch === ')')) {
      args.push(this.parseAddSub());
      while (this.peek()?.kind === 'op' && (this.peek() as { kind: 'op'; ch: string }).ch === ',') {
        this.pos += 1;
        args.push(this.parseAddSub());
      }
    }
    const close = this.peek();
    if (close?.kind !== 'op' || close.ch !== ')') {
      throw new Error(`Missing ")" in ${fnName}().`);
    }
    this.pos += 1;
    if (fnName === 'min' && args.length >= 1) return Math.min(...args);
    if (fnName === 'max' && args.length >= 1) return Math.max(...args);
    const a0 = args[0];
    if (fnName === 'floor' && args.length === 1 && a0 !== undefined) return Math.floor(a0);
    if (fnName === 'ceil' && args.length === 1 && a0 !== undefined) return Math.ceil(a0);
    if (fnName === 'round' && args.length === 1 && a0 !== undefined) return Math.round(a0);
    throw new Error(`Unsupported function "${fnName}".`);
  }
}

/** Evaluates a safe arithmetic expression without `eval` or `new Function`. */
export function evaluateParamExpr(expr: string, vars: Readonly<Record<string, number>>): number {
  const tokens = tokenize(expr.trim());
  if (tokens.length === 0) throw new Error('Empty expression.');
  return new ExprParser(tokens, vars).parse();
}
