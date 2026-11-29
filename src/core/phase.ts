import type { ConsentReceipt, Phase } from './types';
import { SOURCE_RANK } from './consent';

/**
 * Phase of an event at time `ts` given the site's receipts (any order) and whether a consent
 * platform (CMP) was detected on the page. Computed at report time so that receipts arriving
 * later (e.g. CMP detected after early requests) relabel earlier events correctly.
 */
export function phaseAt(ts: number, receipts: readonly ConsentReceipt[], cmpDetected: boolean): Phase {
  let latest: ConsentReceipt | null = null;
  for (const r of receipts) {
    if (!r.userActed) continue;
    if (r.ts <= ts && (!latest || r.ts >= latest.ts)) latest = r;
  }
  if (latest) {
    switch (latest.choice) {
      case 'rejected': return 'after_reject';
      case 'accepted': return 'after_accept';
      case 'partial': return 'after_partial';
      default: break;
    }
  }
  return cmpDetected || receipts.length > 0 ? 'pre_choice' : 'no_banner';
}

/**
 * Timestamp for a new receipt. A choice that was already stored when the page started (a returning
 * visitor) was made before this page, so it covers the page from its first request.
 */
export function receiptTime(now: number, pageStartedAt: number, foundAtLoad: boolean | undefined): number {
  return foundAtLoad === true ? Math.min(now, pageStartedAt) : now;
}

export const INTERACTION_WINDOW_MS = 15000;

/**
 * Does a recent click or key press make a Consent Mode "update" the user's own choice? It must be
 * recent and on the same page. "Same page" includes a reload of that page, because many banners
 * reload after a choice and replay it on the next load; it excludes a link to another page, where
 * an update the site sends by itself must not look like a choice.
 */
export function interactionApplies(last: { ts: number; url: string } | undefined, now: number, pageUrl: string): boolean {
  if (!last) return false;
  const bare = (u: string) => u.split('#')[0];
  return now - last.ts >= 0 && now - last.ts < INTERACTION_WINDOW_MS && bare(last.url) === bare(pageUrl);
}

/**
 * Latest acted receipt (the user's current state on the site). One click is often recorded by several
 * sources within moments (the banner itself, then Consent Mode): among those that agree with the
 * latest one, the highest-ranked source is shown, so the receipt names the banner the user used.
 */
export function currentReceipt(receipts: readonly ConsentReceipt[]): ConsentReceipt | null {
  let latest: ConsentReceipt | null = null;
  for (const r of receipts) if (r.userActed && (!latest || r.ts >= latest.ts)) latest = r;
  if (!latest) return null;
  let shown = latest;
  for (const r of receipts) {
    if (r.userActed && r.choice === latest.choice && latest.ts - r.ts < SAME_CHOICE_WINDOW_MS && SOURCE_RANK[r.source] > SOURCE_RANK[shown.source]) shown = r;
  }
  return shown;
}
const SAME_CHOICE_WINDOW_MS = 10000;

export const PHASE_LABEL: Record<Phase, string> = {
  after_reject: 'After you rejected',
  after_partial: 'After you allowed only some purposes',
  after_accept: 'After you accepted',
  pre_choice: 'Before any consent choice',
  no_banner: 'No consent banner detected',
};

/** Wording for "after you <verb>": US opt-out signals (GPP) are an opt-out of sale/sharing, not a full rejection. */
export function rejectVerb(receipt: ConsentReceipt | null): { past: string; short: string } {
  if (receipt && receipt.source === 'gpp') return { past: 'opted out of sale/sharing', short: 'opted out' };
  return { past: 'rejected tracking', short: 'rejected' };
}
