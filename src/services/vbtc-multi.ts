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

/** The most steps rangedSplit searches before it gives up (a guard; the memo keeps real searches far below it). */
const RANGED_SPLIT_MAX_STEPS = 1_000_000;

/**
 * A split of `totalSats` with every share in its vault's range, over at most
 * `maxInputs` vaults, or null when there is none (or the search runs past
 * RANGED_SPLIT_MAX_STEPS). A depth-first search over the vaults, largest
 * first, trying each as a whole share, then a partial one, then not at all;
 * the partial shares chosen are carried as one interval of totals, so a
 * split is found as soon as the total falls inside it. Whether the rest of
 * the search can succeed depends only on the vault reached, the inputs used
 * and that interval, so a state that failed once is not searched again: many
 * vaults of the same balance would otherwise repeat the same branches.
 */
function rangedSplit(
  candidates: Candidate[],
  totalSats: number,
  maxInputs: number,
): { scIdentifier: string; sats: number }[] | null {
  const n = candidates.length;
  const partials = candidates.map((c) => {
    const lo = Math.max(c.range ? c.range.minSats : 1, 1);
    const hi = Math.min(c.range ? c.range.maxSats : c.sats, c.sats);
    return lo <= hi ? { lo, hi } : null;
  });
  const wholes = candidates.map((c) => (c.range ? c.range.whole : true));
  const restMax: number[] = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) restMax[i] = restMax[i + 1] + candidates[i].sats;

  type Choice = { index: number; kind: 'whole' | 'partial' };
  const chosen: Choice[] = [];
  const failed = new Set<string>();
  let steps = 0;

  const search = (i: number, fixed: number, low: number, high: number): boolean => {
    if (++steps > RANGED_SPLIT_MAX_STEPS) return false;
    if (chosen.length > 0 && fixed + low <= totalSats && totalSats <= fixed + high) return true;
    if (i === n || chosen.length === maxInputs) return false;
    if (fixed + low > totalSats || fixed + high + restMax[i] < totalSats) return false;
    const state = `${i}:${chosen.length}:${fixed + low}:${fixed + high}`;
    if (failed.has(state)) return false;
    if (explore(i, fixed, low, high)) return true;
    failed.add(state);
    return false;
  };

  const explore = (i: number, fixed: number, low: number, high: number): boolean => {
    const sats = candidates[i].sats;
    if (wholes[i] && fixed + sats + low <= totalSats) {
      chosen.push({ index: i, kind: 'whole' });
      if (search(i + 1, fixed + sats, low, high)) return true;
      chosen.pop();
    }
    const partial = partials[i];
    if (partial) {
      chosen.push({ index: i, kind: 'partial' });
      if (search(i + 1, fixed, low + partial.lo, high + partial.hi)) return true;
      chosen.pop();
    }
    return search(i + 1, fixed, low, high);
  };

  if (!search(0, 0, 0, 0)) return null;

  const fixed = chosen.filter((c) => c.kind === 'whole').reduce((sum, c) => sum + candidates[c.index].sats, 0);
  let extra =
    totalSats - fixed - chosen.reduce((sum, c) => sum + (c.kind === 'partial' ? partials[c.index]!.lo : 0), 0);
  return chosen.map((c) => {
    const candidate = candidates[c.index];
    if (c.kind === 'whole') return { scIdentifier: candidate.scIdentifier, sats: candidate.sats };
    const { lo, hi } = partials[c.index]!;
    const more = Math.min(extra, hi - lo);
    extra -= more;
    return { scIdentifier: candidate.scIdentifier, sats: lo + more };
  });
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
 * replaced by one whose shares are all in range, found by searching which
 * vaults to draw whole, which partly and which not at all (larger vaults and
 * whole shares first); when there is none the allocation fails with
 * 'positionMinimum'.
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
