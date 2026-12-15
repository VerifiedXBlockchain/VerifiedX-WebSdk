import { Network } from '../constants';
import { VbtcV2Token } from '../types';

/**
 * The smallest position a holder keeps on a watched vault: Core's
 * `BtcVaultLedger.MinPositionBtc` (10,000 sats), enforced from
 * `Globals.VaultMinimumPositionHeight`. A holder's balance there is nothing or
 * at least this much, so every position can pay for its own withdrawal.
 */
export const VBTC_MIN_POSITION = 0.0001;
export const VBTC_MIN_POSITION_SATS = 10_000;

const SATS_PER_VBTC = 100_000_000;

function toSats(amount: number): number {
  return Math.round(amount * SATS_PER_VBTC);
}

/**
 * Whether the node enforces the position minimum on `network`. Testnet (and
 * the devnet, which runs as testnet) enforces it from height 205,615. Mainnet's
 * height is unset (Core's `long.MaxValue`) until the release that activates it,
 * so the SDK does not refuse there what the node still accepts.
 */
export function vbtcPositionMinimumApplies(network: Network): boolean {
  return network === Network.Testnet;
}

/**
 * Why the node would refuse moving `amount` out of a position of `available`
 * on a watched vault, or null when it would not. Mirrors Core's
 * `BtcVaultLedger.PositionRefusal`: a holder moves at least
 * `VBTC_MIN_POSITION` or everything it has, and keeps nothing or at least
 * that much. The vault's owner is held only to the first, and only for a
 * transfer. `available` is the holder's spendable balance on the vault.
 */
export function vbtcPositionRefusal(params: {
  scIdentifier: string;
  amount: number;
  available: number;
  isOwner: boolean;
  isTransfer: boolean;
}): string | null {
  const amountSats = toSats(params.amount);
  if (amountSats <= 0) return null;
  if (params.isOwner) {
    return params.isTransfer && amountSats < VBTC_MIN_POSITION_SATS
      ? `A transfer on vault ${params.scIdentifier} moves at least ${VBTC_MIN_POSITION} vBTC; this one moves ${params.amount}.`
      : null;
  }
  const availableSats = toSats(params.available);
  if (amountSats < VBTC_MIN_POSITION_SATS && amountSats !== availableSats) {
    return (
      `A holder on vault ${params.scIdentifier} moves at least ${VBTC_MIN_POSITION} vBTC or all it has ` +
      `(${params.available}); this moves ${params.amount}.`
    );
  }
  const leftSats = availableSats - amountSats;
  if (leftSats > 0 && leftSats < VBTC_MIN_POSITION_SATS) {
    return (
      `A holder on vault ${params.scIdentifier} keeps nothing or at least ${VBTC_MIN_POSITION} vBTC; ` +
      `moving ${params.amount} of ${params.available} leaves ${leftSats / SATS_PER_VBTC}.`
    );
  }
  return null;
}

/** `holder`'s spendable balance on `token`, as Spyglass reports it. */
export function spendableVbtc(token: VbtcV2Token, holder: string): number {
  return token.available_balances?.[holder] ?? token.addresses?.[holder] ?? 0;
}

/**
 * `vbtcPositionRefusal` for a move out of `token` by `holder`, or null when the
 * vault is not watched (the rule holds only for watched vaults).
 */
export function vbtcTokenPositionRefusal(
  token: VbtcV2Token,
  holder: string,
  amount: number,
  isTransfer: boolean,
): string | null {
  if (!token.is_watched) return null;
  return vbtcPositionRefusal({
    scIdentifier: token.sc_identifier,
    amount,
    available: spendableVbtc(token, holder),
    isOwner: token.owner_address === holder,
    isTransfer,
  });
}

/**
 * The shares the node allows drawing from one position: the whole balance
 * when `whole`, and any partial share from `minSats` to `maxSats` (none when
 * `minSats > maxSats`). The same rule as vbtcPositionRefusal, as a range an
 * allocator can choose from.
 */
export interface VbtcShareRange {
  whole: boolean;
  minSats: number;
  maxSats: number;
}

export function vbtcShareRange(params: { available: number; isOwner: boolean; isTransfer: boolean }): VbtcShareRange {
  const balanceSats = toSats(params.available);
  if (params.isOwner) {
    return params.isTransfer
      ? { whole: balanceSats >= VBTC_MIN_POSITION_SATS, minSats: VBTC_MIN_POSITION_SATS, maxSats: balanceSats }
      : { whole: true, minSats: 1, maxSats: balanceSats };
  }
  return { whole: true, minSats: VBTC_MIN_POSITION_SATS, maxSats: balanceSats - VBTC_MIN_POSITION_SATS };
}

/** vbtcShareRange for `holder` on `token`, or null when the vault is not watched (no rule). */
export function vbtcTokenShareRange(token: VbtcV2Token, holder: string, isTransfer: boolean): VbtcShareRange | null {
  if (!token.is_watched) return null;
  return vbtcShareRange({
    available: spendableVbtc(token, holder),
    isOwner: token.owner_address === holder,
    isTransfer,
  });
}
