import type { VbtcV2Token } from '../types';

/**
 * A vault is not the expected owner's to deposit to: it has another owner, or
 * it is being transferred to one. Bitcoin sent to a vault's deposit address
 * credits that vault's owner.
 */
export class VaultOwnerMismatchError extends Error {
  readonly scIdentifier: string;
  readonly expectedOwner: string;
  /** The vault's owner as served, or the address it is being transferred to. */
  readonly actualOwner: string;

  constructor(scIdentifier: string, expectedOwner: string, actualOwner: string) {
    super(
      `Vault ${scIdentifier} is owned by ${actualOwner || 'an unknown address'}, not ${expectedOwner || 'the expected owner'}: its deposit address is not given`,
    );
    this.name = 'VaultOwnerMismatchError';
    this.scIdentifier = scIdentifier;
    this.expectedOwner = expectedOwner;
    this.actualOwner = actualOwner;
    Object.setPrototypeOf(this, VaultOwnerMismatchError.prototype);
  }
}

/**
 * The vault's Bitcoin deposit address, given only when `expectedOwner` owns
 * the vault. A contract UID alone does not say whose vault it names, so check
 * the owner before showing a deposit address or sending Bitcoin to it.
 * Throws VaultOwnerMismatchError when the vault has another owner or is being
 * transferred to one, and when `expectedOwner` is empty.
 *
 * An older Spyglass does not serve `pending_owner_address`. The owner is
 * still checked there; a transfer in progress cannot be seen, and the address
 * is given as long as the vault's owner is `expectedOwner`.
 */
export function vbtcDepositAddressFor(
  token: Pick<VbtcV2Token, 'sc_identifier' | 'owner_address' | 'deposit_address' | 'pending_owner_address'>,
  expectedOwner: string,
): string {
  if (!expectedOwner || token.owner_address !== expectedOwner) {
    throw new VaultOwnerMismatchError(token.sc_identifier, expectedOwner, token.owner_address);
  }
  if (token.pending_owner_address && token.pending_owner_address !== expectedOwner) {
    throw new VaultOwnerMismatchError(token.sc_identifier, expectedOwner, token.pending_owner_address);
  }
  return token.deposit_address;
}
