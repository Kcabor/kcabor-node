import type { ListParams, Meta } from './types.js';

/**
 * One page of a list. `for await (const item of page.autoPagingIterator())` walks every page,
 * passing meta.next_cursor as starting_after.
 */
export class Page<T> implements Iterable<T> {
  constructor(
    readonly data: T[],
    readonly meta: Meta,
    private readonly fetchPage: ((params: ListParams) => Promise<Page<T>>) | null = null,
    private readonly params: ListParams = {},
  ) {}

  get hasMore(): boolean {
    return Boolean(this.meta.has_more);
  }

  get nextCursor(): string | null {
    return (this.meta.next_cursor as string | null | undefined) ?? null;
  }

  get requestId(): string | null {
    return (this.meta.request_id as string | undefined) ?? null;
  }

  async nextPage(): Promise<Page<T> | null> {
    if (!this.hasMore || !this.nextCursor || !this.fetchPage) {
      return null;
    }
    return this.fetchPage({ ...this.params, starting_after: this.nextCursor });
  }

  async *autoPagingIterator(): AsyncGenerator<T> {
    let page: Page<T> | null = this;
    while (page) {
      yield* page.data;
      page = await page.nextPage();
    }
  }

  /** Collect every item, stopping at `max` (default 10000) to protect memory. */
  async toArray(max = 10_000): Promise<T[]> {
    const out: T[] = [];
    for await (const item of this.autoPagingIterator()) {
      out.push(item);
      if (out.length >= max) break;
    }
    return out;
  }

  [Symbol.iterator](): Iterator<T> {
    return this.data[Symbol.iterator]();
  }
}
