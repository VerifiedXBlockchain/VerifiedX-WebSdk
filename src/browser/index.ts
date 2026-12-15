// Browser-compatible exports with polyfills included
import { VfxClient as OriginalVfxClient, VfxClientOptions } from '../client/vfx-client';
import { BrowserKeypairService } from './services/keypair-service';
import { Network, TxType } from '../constants';

export type { VfxClientOptions, ReserveSendOptions, SendCoinOptions, RefusalOptions } from '../client/vfx-client';
export { VfxApiError, VfxNetworkError } from '../client/base-api-client';
export {
  VbtcWithdrawalIncompleteError,
  VbtcWithdrawalUnrecordedError,
  VbtcNodeUnreachableError,
  VbtcWithdrawalClosedError,
  VbtcFrostJobNotFoundError,
  VbtcWithdrawalAlreadySignedError,
} from '../client/vfx-client';
export { frostResumeActionFor } from '../services/frost-resume';
export type { FrostResumeAction } from '../services/frost-resume';
export { parseWatchedWithdrawal, VBTC_WATCHED_MAX_FEE_RATE } from '../services/watched-withdrawal';
export {
  btcNameAcceptanceMessage,
  buildBtcNameAcceptanceCode,
  parseBtcNameAcceptanceCode,
  BTC_NAME_ACCEPTANCE_MAX_AGE_SECONDS,
} from '../services/btc-name-acceptance';
export {
  BTC_NAME_SIGNED_MESSAGE_HEIGHT_MAINNET,
  BTC_NAME_SIGNED_MESSAGE_HEIGHT_TESTNET,
  btcNameSignedMessageHeight,
  btcNameSignedMessagesActive,
} from '../constants';
export type { BtcNameAcceptance } from '../services/btc-name-acceptance';
export {
  PreSignCheckError,
  TransactionDispatchError,
  TransactionRefusedError,
  SignerError,
} from '../services/raw-transaction-service';
export { BtcBroadcastUnknownError } from '../btc/errors';

// Re-export common interfaces and types from main package
export type {
  Keypair,
  VfxAddress,
  Transaction,
  PaginatedResponse,
  VbtcV2Token,
  VbtcWithdrawalRequest,
  VbtcWithdrawalStatus,
  VbtcTransfer,
  CreateVbtcResult,
  VbtcTransferResult,
  VbtcMultiTransferResult,
  VbtcMultiWithdrawalResult,
  VbtcWithdrawalShare,
  VbtcWithdrawalShareOutcome,
  VbtcWithdrawalSharesResult,
  VbtcWithdrawalResult,
  VbtcWatchedWithdrawal,
  VbtcWatchedWithdrawalTransaction,
  VbtcCancelResult,
  VbtcProgressPhase,
  VbtcProgressEvent,
  VbtcWithdrawalCheckpoint,
  FungibleToken,
  FungibleTokenDetail,
  FungibleTokenBalance,
  TokenVotingTopic,
  TokenImage,
  DeployTokenParams,
  DeployTokenResult,
  ReserveKeypair,
  VfxBlock,
  VaultKeypair,
  LegacyVaultSource,
  LegacyRecoveryLookup,
} from '../types';
export type { CoinPrice, CoinPricePoint, PricedCoin } from '../client/price-api-client';

// External signing (HSM / MPC)
export type {
  Signer,
  KeypairOrSigner,
  SigningRequest,
  SigningIntent,
  SigningBatchItem,
  SigningTransaction,
} from '../signer';
export { vfxSignatureFromDer } from '../signer';
export {
  CORE_TX_TYPE_NAMES,
  canHashLocally,
  coreTxTypeName,
  hashPreimage,
  transactionHash,
  transactionHashPreimage,
  verbatimDataString,
} from '../services/transaction-hash';
export type { HashableTransaction, HashDataForm, TransactionHashOptions } from '../services/transaction-hash';
export { TransactionHashMismatchError, localTransactionFee } from '../services/tx-build-session';
export type { HashMode } from '../services/tx-build-session';
export { verifySignature } from '../services/keypair-service';
export { allocateVbtcInputs, vbtcMultiTransferData, VBTC_MULTI_MAX_INPUTS } from '../services/vbtc-multi';
export {
  VBTC_MULTI_WITHDRAWAL_FUNCTION,
  VBTC_MULTI_WITHDRAWAL_MAX_INPUTS,
  VBTC_WITHDRAWAL_DUST_SATS,
  assertBtcAddressOnNetwork,
  vbtcMultiWithdrawalData,
  withdrawalFeeFloorError,
} from '../services/vbtc-multi-withdrawal';
export { isOtherNetworksAddress, assertRecipientOnNetwork } from '../services/recipient';
// Spyglass wallet reads and the relay's block_addresses event
export { isBlockAddressesEvent, parseBlockAddressesEvent, blockAddressesTouching } from '../services/socket-events';
export { ADDRESS_ACTIVITY_MAX } from '../client/address-api-client';
export type {
  AddressActivity,
  AddressActivityPage,
  BlockAddressesEvent,
  DomainAvailability,
  VbtcV2ReadOptions,
  VbtcV2WalletNft,
} from '../types';

export {
  canCallBackReserveTransaction,
  vaultBackupCode,
  vaultKeyFromBackupCode,
  reserveRestoreCode,
} from '../services/vault-helpers';
export { vbtcContractHasNoMedia } from '../services/vbtc-media';
export {
  VBTC_WITHDRAWAL_EXPIRY_BLOCKS,
  VBTC_WITHDRAWAL_STALE_AFTER_MS,
  isWithdrawalResumable,
  isWithdrawalStale,
  liveResumableWithdrawalsFor,
  resumableWithdrawalsFor,
  vbtcMultiWithdrawalMax,
  watchedWithdrawalRowState,
  withdrawalRowCanCancel,
} from '../services/vbtc-withdrawal-state';
export type { WatchedWithdrawalRowState } from '../services/vbtc-withdrawal-state';
// NFTs (VFX10)
export { NftBulkMintError, VaultRegistrationError } from '../client/vfx-client';
export {
  nftContract,
  nftEvolveStages,
  nftCurrentStage,
  nftIsMedialess,
  nftEvolveRefusal,
} from '../client/nft-api-client';
export { parseVfxShhMessage, formatVfxShhMessage, decryptVfxShh, encryptVfxShh } from '../services/vfx-shh';
export type { VfxShhMessage } from '../services/vfx-shh';
// Bfly's Base (EVM) account for a VFX key
export { deriveBaseKeypair } from '../services/base-wallet';
export type { BaseKeypair } from '../services/base-wallet';
export type { VfxNft, NftListQuery, NftEvolveStage } from '../client/nft-api-client';
export {
  nftMintPayload,
  nftOwnershipProof,
  NFT_FEATURE_EVOLVE,
  NFT_FEATURE_ROYALTY,
  NFT_FEATURE_MULTI_ASSET,
} from '../services/nft-data';
export type { NftAssetInput, NftMintParams, NftEvolvePhaseInput } from '../services/nft-data';
// Web wallet sign-in derivation (vault and Bitcoin account texts)
export {
  btcCredentialsFromDerivationText,
  btcKeypairFromDerivationText,
  canonicalPrivateKeyHex,
  derivationTextCandidates,
  derivationTextFromKeyText,
  normalizeRecoveryPhrase,
  walletDerivationText,
} from '../services/wallet-derivation';
// Vault and recovery private keys read as Core reads them
export { InvalidVaultKeyError } from '../services/vault-keys';
export { VaultOwnerMismatchError, vbtcDepositAddressFor } from '../services/vbtc-deposit-address';
export type { VaultKeyRole } from '../services/vault-keys';
export type {
  VbtcAllocation,
  VbtcAllocationInput,
  VbtcAllocationFailure,
  VbtcAllocationOptions,
  VbtcAllocationShareRange,
} from '../services/vbtc-multi';
export {
  VBTC_MIN_POSITION,
  VBTC_MIN_POSITION_SATS,
  vbtcPositionMinimumApplies,
  vbtcPositionRefusal,
  vbtcTokenPositionRefusal,
  vbtcShareRange,
  vbtcTokenShareRange,
} from '../services/vbtc-position';
export type { VbtcShareRange } from '../services/vbtc-position';
export { VFX_API_BASE_URL_MAINNET, VFX_API_BASE_URL_TESTNET, VFX_API_BASE_URL_DEVNET } from '../constants';
export {
  TOKEN_BASE_ADDRESS,
  RESERVE_BASE_ADDRESS,
  RESERVE_ACTIVATION_COST,
  RESERVE_MIN_UNLOCK_HOURS,
} from '../constants';

// Export browser-compatible BTC namespace
export * as btc from './btc';

// Browser-compatible VfxClient that extends the original.
// Key generation, derivation and signing are inherited from the canonical
// VfxClient — its crypto stack bundles for browsers and is byte-identical to
// Node/CLI/web-wallet output (see BrowserKeypairService for details).
export class BrowserVfxClient extends OriginalVfxClient {
  private browserKeypairService: BrowserKeypairService;

  constructor(network: Network, dryRunOrOptions: boolean | VfxClientOptions = false) {
    super(network, dryRunOrOptions);
    this.browserKeypairService = new BrowserKeypairService(network);
  }

  /**
   * BIP32 m/0'/0'/index' — identical to privateKeyFromMneumonic and to the
   * Node/CLI/web-wallet derivation. Before v3.1.0 this browser-only method
   * used an incompatible derivation; see privateKeyFromMnemonicLegacyBrowser
   * to recover funds from addresses created with it.
   */
  public privateKeyFromMnemonic = (mnemonic: string, index: number): string => {
    return this.browserKeypairService.privateKeyFromMnemonic(mnemonic, index);
  };

  /** Pre-v3.1.0 browser-only mnemonic derivation, kept for fund recovery. */
  public privateKeyFromMnemonicLegacyBrowser = (mnemonic: string, index: number): string => {
    return this.browserKeypairService.privateKeyFromMnemonicLegacyBrowser(mnemonic, index);
  };

  // All other methods (getAddressDetails, transactions, etc.) are inherited from OriginalVfxClient
}

// Create a factory function that matches the original API
export function VfxClient(network: Network, dryRunOrOptions: boolean | VfxClientOptions = false): BrowserVfxClient {
  return new BrowserVfxClient(network, dryRunOrOptions);
}

// Export constants
export { Network, TxType };

// Default export for better bundler compatibility
export default VfxClient;

// Export individual classes for advanced usage
export { BrowserKeypairService };

// Export for global window object (for script tag usage)
declare global {
  interface Window {
    VfxWebSDK: {
      VfxClient: typeof VfxClient;
      Network: typeof Network;
      TxType: typeof TxType;
    };
  }
}

// Attach to window if in browser environment
if (typeof window !== 'undefined') {
  window.VfxWebSDK = {
    VfxClient,
    Network,
    TxType,
  };
}
