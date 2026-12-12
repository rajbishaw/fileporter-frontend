export async function collectPages<T>(
  first: { items: T[]; nextCursor?: string },
  fetchPage: (cursor: string) => Promise<{ items: T[]; nextCursor?: string }>,
): Promise<T[]> {
  const items = [...first.items];
  const seen = new Set<string>();
  let cursor = first.nextCursor;
  while (cursor) {
    if (seen.has(cursor)) throw new Error("The backend returned a repeated page cursor.");
    seen.add(cursor);
    const page = await fetchPage(cursor);
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  return items;
}
