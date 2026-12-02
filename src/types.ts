export interface PaginatedResponse<T> {
  count: number;
  page: number;
  num_pages: number;
  results: T[];
}

export interface Keypair {
  privateKey: string;
  publicKey: string;
  address: string;
}

export interface VfxAddress {
  address: string;
  balance: number;
  balanceTotal: number;
  balanceLocked: number;
  adnr: string | null;
  /** Reserve accounts only: a Register() has been sent from this address. */
  activated: boolean;
  /** Reserve accounts only: a Recover() has been sent, so the vault is retired. */
  deactivated?: boolean;
}

/** A block as Spyglass indexes it. */
export interface VfxBlock {
  height: number;
  hash: string;
  previous_hash: string;
  validator_address: string;
  validator_signature?: string;
  chain_ref_id?: string;
  merkle_root?: string;
  date_crafted?: string;
  master_node?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface Transaction {
  hash: string;
  height: number;
  type: number;
  type_label: string;
  to_address: string;
  from_address: string;
  total_amount: number;
  total_fee: number;
  data: string | null;
  date_crafted: string; // ISO string
  signature: string;
  nft: unknown;
  unlock_time: string | null;
  callback_details: unknown;
  recovery_details: unknown;
}

// vBTC V2

export interface VbtcV2Token {
  sc_identifier: string;
  name: string;
  description: string;
  owner_address: string;
  image_url: string;
  deposit_address: string;
  frost_group_public_key: string;
  required_threshold: number;
  proof_block_height: number;
  global_balance: number;
  total_received: number;
  total_sent: number;
  tx_count: number;
  is_pending_withdrawal: boolean;
  /**
   * The next owner while a reserve-account (xRBX) transfer of the vault is
   * still locked; null otherwise. `owner_address` stays the sender until the
   * transfer unlocks, and a callback before then cancels it. Absent from
   * Spyglass deployments older than the release that added it.
   */
  pending_owner_address?: string | null;
  /**
   * The chain watches this vault (Core 9.0 Bitcoin attestation): its
   * withdrawals are paid by its signers, with no FROST completion. Absent
   * from Spyglass deployments older than 9.0.
   */
  is_watched?: boolean;
  addresses: Record<string, number>;
  /**
   * `addresses` minus each address's open withdrawal requests — what can
   * actually be sent. Absent from Spyglass deployments older than the
   * release that added it; fall back to `addresses`.
   */
  available_balances?: Record<string, number>;
  nft: unknown;
  withdrawal_requests: VbtcWithdrawalRequest[];
  created_at: string;
}

/**
 * Withdrawal states as served by Spyglass, which lowercases the node's
 * PascalCase names. This type previously admitted only 'requested' and
 * 'completed', so a cancelled withdrawal was a type error at the boundary.
 *
 * Spyglass derives these from transaction type as it indexes, not from a status
 * field on the node — the node never persists `Pending_BTC` at all. Both of the
 * added values are additive: deployments older than the release that widened
 * this set never emit them.
 *
 * Two caveats that matter when branching on these:
 *
 * - `pending_btc` is written when the FROST ceremony returns a signed Bitcoin
 *   transaction, which is marginally EARLIER than the broadcast — the ceremony
 *   runs in sign-only mode and the client broadcasts. It means "a spendable
 *   transaction exists", not "broadcast confirmed", and must not be rendered as
 *   the latter. It is deliberately the conservative direction for gating a
 *   retry.
 * - `pending_btc` only appears for ceremonies run THROUGH Spyglass (web wallet,
 *   Butterfly). A desktop wallet that drives a node directly never touches it,
 *   so those withdrawals stay 'requested' until completion lands. Absence of
 *   this status is not evidence that nothing was signed.
 * - `cancellation_requested` is a legitimate node state but is not yet reachable
 *   in Spyglass: a Type 29 currently writes 'cancelled' directly, without
 *   waiting on the 75% validator vote that actually decides it.
 */
export type VbtcWithdrawalStatus = 'requested' | 'pending_btc' | 'completed' | 'cancelled' | 'cancellation_requested';

export interface VbtcWithdrawalRequest {
  id: number;
  requestor_address: string;
  btc_address: string;
  amount: string;
  fee_rate: string;
  /**
   * On a watched vault, while the request is open: the node's state for it,
   * `Waiting` (no Bitcoin transaction fixed yet, can still be cancelled) or
   * `Pinned`. Null once closed, before the node was read, and on vaults the
   * chain does not watch. Absent from older Spyglass deployments.
   */
  pin_state?: string | null;
  /** The pinned Bitcoin transaction's txid while the request is open and pinned. */
  pin_txid?: string | null;
  /** The pinned transaction's fee rate (sat/vB). */
  pin_fee_rate?: number | null;
  /** The requester asked to release the pinned withdrawal; the vBTC comes back once it closes. */
  releasing?: boolean | null;
  /** The height after which an open watched request expires. */
  expires_at_height?: number | null;
  /** Why a cancelled request closed unpaid (Cancelled, Released, Expired or Void). */
  closed_because?: string | null;
  /** What a closed request refunded when less than its amount (a release keeps its Bitcoin fee). */
  refunded_amount?: string | null;
  btc_transaction_hash: string;
  /**
   * See {@link VbtcWithdrawalStatus} for the per-value caveats. `pending_btc`
   * is the one to branch on: a signed Bitcoin transaction exists, so re-running
   * the withdrawal from here can pay the destination twice.
   */
  status: VbtcWithdrawalStatus;
  request_transaction_hash: string;
  completion_transaction_hash: string | null;
  created_at: string;
  completed_at: string | null;
  /**
   * When FROST produced a broadcastable Bitcoin transaction for this request
   * (the signed hex itself is withheld). Set means signing already ran.
   * Absent from Spyglass deployments older than the release that added it.
   */
  signed_at?: string | null;
}

/**
 * A moment in `completeWithdrawal` worth persisting, so a closed tab can
 * finish the withdrawal later: resume `frost-job-started` with
 * `resumeJobId`, and finish `btc-broadcast` with `recordWithdrawalCompletion`
 * (never by signing again).
 */
export type VbtcWithdrawalCheckpoint =
  | {
      kind: 'frost-job-started';
      scIdentifier: string;
      withdrawalRequestHash: string;
      jobId: string;
      amount: number;
      btcAddress: string;
    }
  | {
      kind: 'btc-broadcast';
      scIdentifier: string;
      withdrawalRequestHash: string;
      jobId: string;
      btcTransactionHash: string;
      signedBtcTxHex: string;
      amount: number;
      btcAddress: string;
    };

export interface VbtcTransfer {
  id: number;
  from_address: string;
  to_address: string;
  amount: string;
  transaction_hash: string;
  /**
   * Part of a multi-input vBTC transfer (one transaction spending several
   * vaults). Absent from older Spyglass deployments.
   */
  is_multi?: boolean;
  /**
   * A reserve-account send the node refused when it fell due because the
   * sender no longer covered it: the vBTC never moved. Absent from older
   * Spyglass deployments.
   */
  refused_at_maturity?: boolean;
  created_at: string;
}

export interface CreateVbtcResult {
  transactionHash: string;
  scIdentifier: string;
  /**
   * The address the create was prepared with. The vault is not on chain yet:
   * before showing it for a deposit or sending Bitcoin, wait for the create
   * to confirm and read `getVbtcDepositAddress(scIdentifier, ownerAddress)`,
   * which gives the address only when the vault on chain has that owner.
   */
  depositAddress: string;
}

export interface VbtcTransferResult {
  transactionHash: string;
}

export interface VbtcMultiTransferResult {
  transactionHash: string;
  /** The contracts drawn from and how much from each. */
  inputs: Array<{ scIdentifier: string; amount: number }>;
}

export interface VbtcWithdrawalResult {
  /** The Bitcoin transaction that paid it; empty while `paid` is false. */
  btcTransactionHash: string;
  /** The VFX completion transaction; empty while `paid` is false. */
  completionTransactionHash: string;
  withdrawalRequestHash: string;
  /**
   * Bitcoin has paid it. Always true for a vault the chain does not watch.
   * False for a watched vault's withdrawal the chain has taken but Bitcoin has
   * not paid yet: nothing needs to be done; follow it with getWithdrawalPin
   * or call completeWithdrawal again.
   */
  paid: boolean;
  /** The withdrawal's state when its vault is one the chain watches, else null. */
  watched: VbtcWatchedWithdrawal | null;
  /**
   * Set on a pending watched result when reads were still failing at the
   * deadline: why the last one failed. `watched` is then the last state read.
   */
  lastError?: string;
}

/** One Bitcoin transaction the chain has fixed for a watched withdrawal. */
export interface VbtcWatchedWithdrawalTransaction {
  txid: string;
  kind: 'Payment' | 'Release';
  feeRate: number | null;
  feeSats: number | null;
  superseded: boolean;
  dead: boolean;
  confirmed: boolean;
}

/**
 * Where a withdrawal from a vault the chain watches (Core 9.0 Bitcoin
 * attestation) stands. Nobody completes such a withdrawal by hand: the chain
 * pins its Bitcoin transaction and the vault's signers send it.
 */
export interface VbtcWatchedWithdrawal {
  /** `Completed`, `Awaiting_BTC_Confirmation`, `Awaiting_BTC_Transaction`, `Closed` or `Unknown`. */
  status: string;
  /** Bitcoin has paid it. */
  paid: boolean;
  /** The node has not mined the request yet (or the hash is wrong); ask again shortly. */
  notMinedYet: boolean;
  /** Nothing more will happen to it: paid, released or otherwise closed. */
  closed: boolean;
  message: string | null;
  /** The chain's state: `Waiting`, `Pinned`, `Settled`, `Released`, or another closed state. */
  state: string | null;
  summary: string | null;
  /** The fee rate (sat/vB) the newest live Bitcoin transaction pays. */
  feeRate: number | null;
  /** The lowest rate a fee raise or release may name: the node refuses one not above `feeRate`. */
  minimumNextFeeRate: number;
  canRaiseFee: boolean;
  canRelease: boolean;
  releasing: boolean;
  canCancel: boolean;
  /** The pinned Bitcoin transaction while it is not yet paid. */
  pinnedBtcTransactionHash: string | null;
  /** The Bitcoin transaction that paid it. */
  btcTransactionHash: string | null;
  completionTransactionHash: string | null;
  transactions: VbtcWatchedWithdrawalTransaction[];
}

/** Where one share of a (multi-vault) withdrawal stands. */
export type VbtcWithdrawalShareOutcome =
  /** Bitcoin paid it. */
  | 'paid'
  /** Its requester gave it up; the vBTC came back less that transaction's fee. */
  | 'released'
  /** Cancelled while Waiting; the vBTC came back. */
  | 'cancelled'
  /** Closed unpaid another way (expired, void); the vBTC came back. */
  | 'closed'
  /** Pinned: the vault's signers are paying it. Its fee can be raised, or it can be released. */
  | 'being_paid'
  /** The vault's free coins do not cover it yet; it pins when they do. It can be cancelled. */
  | 'waiting'
  /** The node has not mined the request yet. */
  | 'not_mined'
  /** A vault the chain does not watch: complete this share with completeWithdrawal (FROST). */
  | 'legacy';

export interface VbtcWithdrawalShare {
  scIdentifier: string;
  amount: number;
  outcome: VbtcWithdrawalShareOutcome;
  /** The share's state from the node; null for a vault the chain does not watch. */
  watched: VbtcWatchedWithdrawal | null;
  /** The Bitcoin transaction the chain pinned to pay (or release) it, while open. */
  pinnedBtcTransactionHash: string | null;
  /** The Bitcoin transaction that paid it. */
  btcTransactionHash: string | null;
}

export interface VbtcMultiWithdrawalResult {
  /** The request's hash; every share is filed under it. */
  withdrawalRequestHash: string;
  /** One per vault, as signed. */
  inputs: Array<{ scIdentifier: string; amount: number }>;
  totalAmount: number;
  btcAddress: string;
  feeRate: number;
  /** The VFX fee the request paid. */
  fee: number;
}

export interface VbtcWithdrawalSharesResult {
  withdrawalRequestHash: string;
  shares: VbtcWithdrawalShare[];
  /** Every share is final: paid, released, cancelled, closed, or legacy (needs FROST completion). */
  settled: boolean;
  /** Set when reads were still failing at the deadline: why the last one failed. */
  lastError?: string;
}

export interface VbtcCancelResult {
  transactionHash: string;
}

export type VbtcProgressPhase =
  | 'ceremony_started'
  | 'ceremony_polling'
  | 'ceremony_complete'
  | 'contract_preparing'
  | 'contract_sent'
  | 'withdraw_request_sent'
  | 'frost_preparing'
  | 'frost_polling'
  | 'frost_complete'
  | 'btc_broadcast'
  | 'completion_recorded'
  | 'watched_polling'
  /** An `onCheckpoint` hook threw; the withdrawal carries on. */
  | 'checkpoint_failed';

export interface VbtcProgressEvent {
  phase: VbtcProgressPhase;
  message: string;
  progress?: number;
  data?: unknown;
}

// Fungible tokens (VFX20)

/** A fungible token as Spyglass indexes it. */
export interface FungibleToken {
  sc_identifier: string;
  name: string;
  ticker: string;
  description: string | null;
  owner_address: string;
  can_mint: boolean;
  can_burn: boolean;
  can_vote: boolean;
  created_at: string;
  initial_supply: number;
  circulating_supply: number;
  decimal_places: number;
  image_url: string | null;
  is_paused: boolean;
  banned_addresses: string[];
  nsfw: boolean;
}

export interface FungibleTokenDetail {
  token: FungibleToken;
  /** Address → balance for every address that has ever held the token. */
  holders: Record<string, number>;
}

export interface FungibleTokenBalance {
  token: FungibleToken;
  balance: number;
}

export interface TokenVotingTopic {
  sc_identifier: string;
  token: FungibleToken;
  from_address: string;
  topic_id: string;
  name: string;
  description: string;
  vote_requirement: number;
  created_at: string;
  voting_ends_at: string;
  vote_data: unknown;
}

/**
 * The token's image. `url` must be publicly fetchable: Spyglass downloads it
 * and places it on the node as the contract's primary asset. `thumbnailBase64`
 * is the small inline image wallets display (the web wallet sends a 64px
 * PNG); when omitted the node uses its default token image.
 */
export interface TokenImage {
  url: string;
  /** File name to record for the asset. Defaults to the last path segment of `url`. */
  name?: string;
  /** File extension without the dot. Defaults to the extension of `name`. */
  extension?: string;
  /** Size in bytes, if known. */
  fileSize?: number;
  thumbnailBase64?: string;
}

export interface DeployTokenParams {
  name: string;
  /** Up to 20 characters; stored upper-cased. */
  ticker: string;
  /** Defaults to `name`. */
  description?: string;
  /** 1–18, default 8. */
  decimalPlaces?: number;
  /**
   * Whole-number supply minted to the deployer at creation. Must be 0 for a
   * mintable token — mint after deploy instead, as the wallets do.
   */
  initialSupply?: number;
  /** Owner may mint more after deploy (open-ended supply). Default false. */
  mintable?: boolean;
  /** Holders may burn from their own balance. Default false. */
  burnable?: boolean;
  /** Holders may vote on topics the owner creates. Default false. */
  voting?: boolean;
  image?: TokenImage;
}

export interface DeployTokenResult {
  transactionHash: string;
  /** The contract id every later token operation is addressed to. */
  scIdentifier: string;
}

// Reserve (Vault) accounts

/**
 * A reserve (vault) account: an `xRBX…` address whose outgoing sends wait
 * behind an unlock time and can be called back, plus the recovery key that
 * can sweep it. `restoreCode` is `base64("<privateKey>//<recoveryPrivateKey>")`,
 * the format the CLI and web wallet both restore from.
 */
/**
 * What a legacy (Flutter web wallet) vault and its derived recovery key are
 * computed from: the main account key, the vault key itself, or an imported
 * key's derivation text (see `derivationTextCandidates`).
 */
export type LegacyVaultSource = { mainPrivateKey: string } | { vaultPrivateKey: string } | { derivationText: string };

/** What `findLegacyRecovery` found for a legacy vault's derived recovery address. */
export interface LegacyRecoveryLookup {
  /** The derived recovery address. */
  address: string;
  /** The legacy vault (xRBX) address it belongs to. */
  vaultAddress: string;
  /** True when Spyglass shows anything for the recovery address or the vault that uses it. */
  hasActivity: boolean;
  /** What was seen; `hasActivity` is true when any of it is. */
  summary: {
    recoveryHasBalance: boolean;
    recoveryHasTransactions: boolean;
    vaultHasBalance: boolean;
    vaultHasTransactions: boolean;
    vaultActivated: boolean;
    /** A Register() from the vault names this recovery address. */
    registeredWithThisRecovery: boolean;
  };
  /**
   * How Spyglass was read: its `/addresses/activity/` route in one request,
   * or, on a Spyglass that predates it, the address details and histories.
   */
  lookedUpWith: 'activity-route' | 'history';
  /** The derived recovery key, only when asked for with `includeKey: true`. */
  recoveryKey?: Keypair;
}

/** A vault (xRBX) key on its own. Its recovery key lives elsewhere; only the recovery address is registered. */
export type VaultKeypair = Keypair;

/**
 * A vault together with its recovery key, as a restore code or the legacy
 * web-wallet derivation yields it.
 */
export interface ReserveKeypair extends Keypair {
  recoveryPrivateKey: string;
  recoveryPublicKey: string;
  recoveryAddress: string;
  restoreCode: string;
}

// Spyglass wallet day-1 reads (Spyglass PR 78). Each is opt-in: an older
// Spyglass answers 404, and the SDK method resolves to null.

/** Whether an address was ever used, from `/addresses/activity/`. */
export interface AddressActivity {
  address: string;
  /** A transaction to or from it is indexed. */
  hasTransactions: boolean;
  /** Its indexed available balance is above zero. */
  hasBalance: boolean;
  /** It sent a Register(): it is an activated vault. */
  vaultActivated: boolean;
  /** The RecoveryAddress of each Register() it sent, oldest first. */
  registerRecoveryAddresses: string[];
}

/** One page of `listAddressActivity`, newest first. */
export interface AddressActivityPage {
  results: Transaction[];
  /** Pass as `before` for the next page; null on the last page. */
  nextCursor: string | null;
}

/** `/adnr/available/<domain>/`: whether a name can be bought, as of `indexedHeight`. */
export interface DomainAvailability {
  domain: string;
  available: boolean;
  indexedHeight: number;
}

/** The NFT of a vBTC V2 token in the `view: 'wallet'` shape: only what a wallet lists. */
export interface VbtcV2WalletNft {
  identifier: string;
  name: string;
  minted_at: string;
  mint_transaction: unknown;
}

/** vBTC V2 reads: `view: 'wallet'` trims each token's `nft` to VbtcV2WalletNft. */
export interface VbtcV2ReadOptions {
  view?: 'wallet';
}

/**
 * The relay's `block_addresses` socket event (notifications[-testnet]
 * .verifiedx.io), sent after each `new_block` near the tip: every address
 * the block touched, sorted. A wallet refetches only when one of its own is
 * listed. Best effort: an address can be missing; keep a slow poll.
 */
export interface BlockAddressesEvent {
  type: 'block_addresses';
  data: { height: number; hash: string; affected_addresses: string[] };
  message: string;
}
