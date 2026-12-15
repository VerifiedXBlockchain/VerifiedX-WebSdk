/**
 * Multi-contract vBTC transfers: one transaction that draws from several
 * vBTC contracts the sender holds balance on. Mirrors the web wallet's
 * allocator (vbtc_multi_allocator.dart), which mirrors the CLI's.
 */

/** The node refuses a multi-contract transfer with more inputs than this. */
export const VBTC_MULTI_MAX_INPUTS = 25;
export const VBTC_MULTI_TRANSFER_FUNCTION = 'TransferVBTCMultiV2()';

const SATS_PER_VBTC = 100_000_000;

function toSats(amount: number): number {
  return Math.round(amount * SATS_PER_VBTC);
}

function fromSats(sats: number): number {
  return sats / SATS_PER_VBTC;
}

/** One contract's share of a multi-contract transfer. */
export interface VbtcAllocationInput {
  scIdentifier: string;
  amount: number;
}

export type VbtcAllocationFailure = 'insufficientBalance' | 'tooManyInputs' | 'positionMinimum';

export interface VbtcAllocation {
  inputs: VbtcAllocationInput[];
  /** Combined spendable balance across every candidate, after rounding. */
  available: number;
  failure?: VbtcAllocationFailure;
}

/** The shares one vault allows (see vbtcShareRange): whole, or a partial share from minSats to maxSats. */
export interface VbtcAllocationShareRange {
  whole: boolean;
  minSats: number;
  maxSats: number;
}

export interface VbtcAllocationOptions {
  /**
   * The shares the node allows drawing from vault `scIdentifier`, where the
   * sender holds `balance`, or null when any share is allowed (see
   * vbtcTokenShareRange). With it, every share the allocation returns is in
   * its vault's range, or the allocation fails with 'positionMinimum'.
   */
  shareRange?: (scIdentifier: string, balance: number) => VbtcAllocationShareRange | null;
}

interface Candidate {
  scIdentifier: string;
  sats: number;
  range: VbtcAllocationShareRange | null;
}

function allowed(candidate: Candidate, takeSats: number): boolean {
  const range = candidate.range;
  if (!range) return takeSats > 0 && takeSats <= candidate.sats;
  if (takeSats === candidate.sats) return range.whole || (takeSats >= range.minSats && takeSats <= range.maxSats);
  return takeSats >= range.minSats && takeSats <= range.maxSats;
}

/** The CLI's split: largest first, the last vault drawn partly. */
function greedy(candidates: Candidate[], totalSats: number): { scIdentifier: string; sats: number }[] {
  let remaining = totalSats;
  const takes: { scIdentifier: string; sats: number }[] = [];
  for (const candidate of candidates) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, candidate.sats);
    takes.push({ scIdentifier: candidate.scIdentifier, sats: take });
    remaining -= take;
  }
  return takes;
}

/**
 * A split of `totalSats` over the largest `k` vaults (k as small as it can be)
 * with every share in its vault's range: what the vaults keep (their balance
 * less `totalSats`) is left in as few vaults as can hold it, each keeping
 * between what its range requires and allows. Null when none is found.
 */
function rangedSplit(
  candidates: Candidate[],
  totalSats: number,
  maxInputs: number,
): { scIdentifier: string; sats: number }[] | null {
  const usable = candidates.filter((c) => (c.range ? c.range.whole || c.range.minSats <= c.range.maxSats : true));
  let held = 0;
  for (let k = 1; k <= Math.min(usable.length, maxInputs); k++) {
    held += usable[k - 1].sats;
    if (held < totalSats) continue;
    const drawn = usable.slice(0, k);
    const kept = held - totalSats;
    // What each vault may keep when drawn partly: [sats - maxSats, sats - minSats], never all of it.
    const keepRanges = drawn.map((c) => {
      const minSats = c.range ? c.range.minSats : 1;
      const maxSats = c.range ? Math.min(c.range.maxSats, c.sats) : c.sats;
      return { c, low: c.sats - maxSats, high: c.sats - Math.max(minSats, 1), partial: minSats <= maxSats };
    });
    const mustKeep = keepRanges.filter((r) => r.c.range && !r.c.range.whole);
    if (mustKeep.some((r) => !r.partial)) continue;
    const optional = keepRanges.filter((r) => r.partial && !mustKeep.includes(r)).sort((a, b) => b.high - a.high);
    for (let q = 0; q <= optional.length; q++) {
      const keepers = [...mustKeep, ...optional.slice(0, q)];
      const low = keepers.reduce((sum, r) => sum + r.low, 0);
      const high = keepers.reduce((sum, r) => sum + r.high, 0);
      if (kept < low || kept > high) continue;
      const keeps = new Map<string, number>();
      let extra = kept - low;
      for (const r of keepers) {
        const more = Math.min(extra, r.high - r.low);
        keeps.set(r.c.scIdentifier, r.low + more);
        extra -= more;
      }
      return drawn.map((c) => ({ scIdentifier: c.scIdentifier, sats: c.sats - (keeps.get(c.scIdentifier) ?? 0) }));
    }
  }
  return null;
}

/**
 * Split `total` across `balances` (contract id → spendable vBTC) the way the
 * CLI's allocator does: largest balance first, ties broken by contract id,
 * greedy until covered, at most `maxInputs` contracts (the transfer cap by
 * default). Works in whole satoshis so the inputs sum to the
 * total exactly — the node rejects any drift between TotalAmount and the
 * inputs.
 *
 * With `opts.shareRange`, a CLI split with a share the node would refuse is
 * replaced by one over the fewest largest vaults whose shares are all in
 * range, leaving what they keep spread over as few of them as can hold it;
 * when there is none the allocation fails with 'positionMinimum'.
 */
export function allocateVbtcInputs(
  balances: Record<string, number>,
  total: number,
  maxInputs: number = VBTC_MULTI_MAX_INPUTS,
  opts: VbtcAllocationOptions = {},
): VbtcAllocation {
  const candidates: Candidate[] = Object.entries(balances)
    .map(([scIdentifier, balance]) => ({
      scIdentifier,
      sats: toSats(balance),
      range: opts.shareRange ? opts.shareRange(scIdentifier, balance) : null,
    }))
    .filter((c) => c.sats > 0)
    .sort(
      (a, b) => b.sats - a.sats || (a.scIdentifier < b.scIdentifier ? -1 : a.scIdentifier > b.scIdentifier ? 1 : 0),
    );

  const availableSats = candidates.reduce((sum, c) => sum + c.sats, 0);
  const available = fromSats(availableSats);
  const totalSats = toSats(total);

  if (availableSats < totalSats) {
    return { inputs: [], available, failure: 'insufficientBalance' };
  }

  let takes = greedy(candidates, totalSats);
  const byId = new Map(candidates.map((c) => [c.scIdentifier, c]));
  if (opts.shareRange && takes.some((t) => !allowed(byId.get(t.scIdentifier)!, t.sats))) {
    const split = rangedSplit(candidates, totalSats, maxInputs);
    if (!split) return { inputs: [], available, failure: 'positionMinimum' };
    takes = split;
  }
  if (takes.length > maxInputs) {
    return { inputs: [], available, failure: 'tooManyInputs' };
  }
  return { inputs: takes.map((t) => ({ scIdentifier: t.scIdentifier, amount: fromSats(t.sats) })), available };
}

/**
 * The Data payload for a TransferVBTCMultiV2() transaction. Exactly these
 * five keys: the node rejects a top-level ContractUID. FromAddress and
 * ToAddress must match the transaction's own; the node checks both.
 */
export function vbtcMultiTransferData(params: {
  fromAddress: string;
  toAddress: string;
  totalAmount: number;
  inputs: VbtcAllocationInput[];
}): Record<string, unknown> {
  if (params.inputs.length === 0) {
    throw new Error('A multi-contract vBTC transfer needs at least one input');
  }
  if (params.inputs.length > VBTC_MULTI_MAX_INPUTS) {
    throw new Error(`A multi-contract vBTC transfer may draw from at most ${VBTC_MULTI_MAX_INPUTS} contracts`);
  }
  const ids = new Set(params.inputs.map((i) => i.scIdentifier));
  if (ids.size !== params.inputs.length) {
    throw new Error('Multi-contract vBTC transfer inputs must reference distinct contracts');
  }
  let sumSats = 0;
  for (const input of params.inputs) {
    if (!input.scIdentifier) {
      throw new Error('Every multi-contract vBTC transfer input needs a scIdentifier');
    }
    if (!(input.amount > 0)) {
      throw new Error('Every multi-contract vBTC transfer input amount must be greater than zero');
    }
    const sats = toSats(input.amount);
    if (fromSats(sats) !== input.amount) {
      throw new Error('Multi-contract vBTC transfer input amounts cannot have more than 8 decimal places');
    }
    sumSats += sats;
  }
  if (sumSats !== toSats(params.totalAmount)) {
    throw new Error('totalAmount must equal the sum of the input amounts');
  }
  return {
    Function: VBTC_MULTI_TRANSFER_FUNCTION,
    FromAddress: params.fromAddress,
    ToAddress: params.toAddress,
    TotalAmount: fromSats(sumSats),
    Inputs: params.inputs.map((input) => ({ SCUID: input.scIdentifier, Amount: input.amount })),
  };
}
