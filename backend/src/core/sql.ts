/**
 * Tiny parameterised WHERE builder: each `?` becomes the next `$n`. Values are always bound,
 * never interpolated, so user input cannot reach the SQL text.
 */
export class Where {
  readonly params: unknown[] = [];
  private readonly parts: string[] = [];

  constructor(params: unknown[] = []) {
    this.params.push(...params);
  }

  add(sql: string, ...values: unknown[]): this {
    let i = 0;
    this.parts.push(
      sql.replace(/\?/g, () => {
        this.params.push(values[i++]);
        return `$${this.params.length}`;
      }),
    );
    return this;
  }

  /** Binds a value and returns its placeholder, for use outside the WHERE (e.g. LIMIT). */
  bind(value: unknown): string {
    this.params.push(value);
    return `$${this.params.length}`;
  }

  get sql(): string {
    return this.parts.length ? `WHERE ${this.parts.join(' AND ')}` : '';
  }
}

/** TypeORM returns [rows, affectedCount] for UPDATE/DELETE … RETURNING on postgres, plain rows for SELECT/INSERT. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowsOf(res: unknown): any[] {
  if (Array.isArray(res) && res.length === 2 && Array.isArray(res[0]) && typeof res[1] === 'number') return res[0];
  return Array.isArray(res) ? res : [];
}
