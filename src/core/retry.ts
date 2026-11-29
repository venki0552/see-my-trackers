/**
 * Wait for a condition that another event may still be about to make true. Checks at once, then
 * again after each delay; gives up (false) when the delays run out.
 */
export async function eventually(
  check: () => boolean,
  delaysMs: readonly number[],
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<boolean> {
  if (check()) return true;
  for (const ms of delaysMs) {
    await sleep(ms);
    if (check()) return true;
  }
  return false;
}
