const FIRST_ROTATION = 4

export function postedInRotation(
  catalogue: readonly string[],
  postsBefore: number,
): Map<string, number> {
  const posted = new Map<string, number>()
  for (let n = 0; n < postsBefore; n++)
    posted.set(catalogue[n % FIRST_ROTATION] as string, n)
  return posted
}

export function nextPainting(
  catalogue: readonly string[],
  posted: ReadonlyMap<string, number>,
): string {
  const fresh = catalogue.find(id => !posted.has(id))
  if (fresh) return fresh
  let oldest = catalogue[0] as string
  for (const id of catalogue)
    if ((posted.get(id) as number) < (posted.get(oldest) as number)) oldest = id
  return oldest
}
