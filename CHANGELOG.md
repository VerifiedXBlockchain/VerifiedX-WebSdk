# Changelog

## Unreleased

### Added

- **`createVbtcToken` signs every text of every ceremony session.** When Spyglass serves `sessions` with the ceremony prepare, the owner signs each text of the ceremony's own session and of each rerun session, in the order given, and the signatures go back by key. A text the node adds to the start of a key ceremony is signed with no SDK change, and the node can rerun a ceremony without a validator that failed it. Against a Spyglass without `sessions` nothing changes: the start and share distribution texts are signed as before. A `vbtc-ceremony` signing request now carries `key` and `attempt` (optional in the type, so code that builds these requests still compiles; the SDK always sets them), and its `step` is `'other'` for a text that is neither the start nor the share distribution text; such a text's `timestamp` is its session's start time. A signer that rebuilds ceremony texts from `{sessionId}.{ownerAddress}.{timestamp}` should refuse `'other'` until it knows how to rebuild it.
- **`getVbtcDepositAddress(scIdentifier, expectedOwner)`**: the Bitcoin deposit address of the vault on chain under that UID, given only when `expectedOwner` owns it. A contract UID alone does not say whose vault it names, and Bitcoin sent to a vault credits its owner, so use this before showing a deposit address or sending Bitcoin to it. Throws `VaultOwnerMismatchError` (`scIdentifier`, `expectedOwner`, `actualOwner`) when the vault has another owner or is being transferred to one.
- **`vbtcDepositAddressFor(token, expectedOwner)`**: the same check on a `VbtcV2Token` already fetched, with no network call. In the Node and browser builds.
- `CreateVbtcResult.depositAddress` is unchanged; its doc now says to confirm the address with `getVbtcDepositAddress` once the create is on chain.
- **The position minimum on watched vaults (Core's `BtcVaultLedger.MinPositionBtc`).** A holder on a watched vault moves at least 0.0001 vBTC or everything it has, and keeps nothing or at least 0.0001 vBTC; the vault's owner is held only to a transfer's 0.0001. On testnet (and the devnet) `transferVbtc` and `requestWithdrawal` read the vault after approval and throw before preparing when the node would refuse the move, and `transferVbtcMulti` and `requestWithdrawalMulti` allocate within the rule (the largest-first split as before when the node allows it, otherwise the fewest largest vaults with what they keep spread over as few of them as can hold it) or throw when no split is allowed. Explicit multi-vault `inputs` still skip the balance lookup and this check. Mainnet's activation height is unset, so nothing is checked there. The SDK's smallest withdrawal (`feeRate * 154 + 546` sats, 854 at 2 sat/vB) is below this minimum for a holder who keeps a position, which the node refused with a reason the SDK did not show.
- **`vbtcPositionRefusal`, `vbtcTokenPositionRefusal`, `vbtcShareRange`, `vbtcTokenShareRange`, `vbtcPositionMinimumApplies`, `VBTC_MIN_POSITION`, `VBTC_MIN_POSITION_SATS`**: the rule itself, as a reason or as the range of shares a position allows, for a wallet to check an amount as it is typed. Type `VbtcShareRange`. In the Node and browser builds.
- **`allocateVbtcInputs(balances, total, maxInputs, { shareRange })`**: an optional fourth argument giving the shares each vault allows; every share returned is in range, or the allocation fails with the new `'positionMinimum'`. Without it the allocation is unchanged. Types `VbtcAllocationOptions` and `VbtcAllocationShareRange`.

### Changed

- **A node refusal no longer reads as a lost answer.** When Spyglass relays the node's refusal reason with its error answer and the client does not set `throwOnRefusal`, the error is still a `TransactionDispatchError` but now carries `nodeMessage` and reads "The node refused transaction <hash>: <reason>. Nothing was sent." instead of saying the node's response was not received. With `throwOnRefusal` it is a `TransactionRefusedError`, as before.

## 9.1.4

### Changed

- **`hashMode: 'both'` accepts the node's hash with Data as sent.** From Core's `RawDataVerbatimHeight` (not set on testnet or mainnet yet) the node hashes an object or array Data as the exact JSON text of the request body, and a string Data as the string itself, instead of re-serialising it. The local check now accepts the server's hash when it matches either form, and the transaction is signed over the hash the server returned; a hash matching neither still throws `TransactionHashMismatchError` before anything is signed. Nothing changes on a network below that height. `'local'` mode, which does not ask the server, still signs the re-serialised hash.

### Added

- **`verbatimDataString(data)`**: Data as a node past that height hashes it (taken from the same serialisation as the request body), or null for null, missing, number and boolean Data, which it reads as before.
- **`transactionHash(tx, { dataForm })`** and **`transactionHashPreimage(tx, { dataForm })`**: `dataForm: 'verbatim'` hashes that form; the default, `'reserialised'`, is unchanged. Types `HashDataForm` and `TransactionHashOptions`.

## 9.1.3

### Added

- **`btc.quoteBtcPayment({ utxos, spendType, recipientAddress?, amountSats, feeRate, network })`** → `BtcPaymentQuote`: the quote of a Bitcoin payment from UTXOs the caller already has, synchronous and with no network I/O, for a send form to call on every keystroke. It goes through the same recipient sizing and `planBtcPayment` as the send, so it is what the send charges for those coins and fee rate. Every spend type; `amountSats` may be 0; with no recipient (null or omitted) the recipient output is sized as P2WPKH, which is what a P2WPKH sender counts for any recipient; `feeRate` must be above 0. Returns `quoteTransaction`'s fields except `fromAddress`, plus `unconfirmedInputs`. In the Node and browser builds.
- **`quoteTransaction(…, { utxos })`**: quotes the given coins instead of fetching the sender's (the fee rates are still fetched when `feeRate` is 0). Everything else is unchanged.
- **`IBtcSendQuote.unconfirmedInputs`** (optional in the type, always set by `quoteTransaction`): the inputs whose Esplora `status.confirmed` is not true.

## 9.1.2

### Fixed

- **A Bitcoin quote refuses a recipient the send would refuse.** `quoteTransaction` skipped the recipient check for a P2WPKH sender, so an invalid or wrong-network recipient got a quote with `sufficient: true`. The recipient is now checked for every spend type.
- **Vault restore codes written by Core restore.** Core writes each key with `BigInteger.ToString("x")`: 65 hex digits when the top digit is 8 to f, fewer than 64 for a small key. `reserveKeypairFromRestoreCode` required exactly 64 and refused most Core codes; it now reads each key as an unsigned hex number. Every code accepted before restores the same vault.
- **A pasted vault or recovery key no longer gives a wrong address.** `vaultKeypairFromPrivateKey` and the recovery key of `recoverReserveAccount` read a 65-digit, `0x`-prefixed or wrapped key as the key it is (before, the node and browser builds each derived a different wrong address), and throw `InvalidVaultKeyError` for anything that is not a private key.

### Added

- **`BtcClient.quoteTransaction(sender, recipient, amountSats, feeRate?, options?)`** → `IBtcSendQuote`: the fee, virtual size, input count, change and whether the balance covers a send, before anything is signed or broadcast. It spends every UTXO, as the send does, through the same size and fee function (`planBtcPayment`), so the quote is what the send charges. `sender` is a WIF, a `BtcSigner` or the sending address.
- **`recoveryKeypairFromPrivateKey(key)`** on `KeypairService` and `VfxClient`, and **`InvalidVaultKeyError`** in the Node and browser builds.

## 9.1.1

### Changed

- **Crypto runs on @noble.** `crypto-js` and `elliptic` are no longer runtime dependencies: SHA-256, HMAC, RIPEMD-160, Keccak-256 and secp256k1 come from `@noble/hashes` and `@noble/curves` (`src/crypto.ts`). Keys, addresses, signatures and hashes are byte-identical (cross-checked against elliptic in the tests).

### Fixed

- A clean install failed to build after the @noble switch (`TS2307: Cannot find module 'crypto-js'`): `deriveBaseKeypair`, the vault backup check, VFX-SHH and the passkey recovery HKDF still used the removed libraries. All four now use `src/crypto.ts`; the Bfly vectors still pass.

### Added

- **`deriveBaseKeypair(vfxPrivateKey)`**: the Base (EVM) account Bfly derives from a VFX key, ported from Bfly's `src/lib/baseWallet.ts` with its key normalizer unchanged. Resolves to `{ address, publicKey, privateKey }` (EIP-55 address, uncompressed `0x04` public key, `0x` private key), the same on both networks. No ethers dependency: build a `Wallet` from `privateKey` to sign. Pinned against Bfly's own output (14 keys, 9 refused inputs). In the Node and browser builds.

## 9.1.0

### Added

- **Signing context for external signers.** `Signer.signDigest(digestHex, request?)` now receives a typed `SigningRequest` (`transaction`, `vbtc-ceremony`, `vbtc-ownership`, `frost-withdrawal`, `reserve-recovery`, `message`) with the exact signed `message` and a `flowId` per user action. Optional `signBatch(items)` signs one action's messages together; optional `approve(intent)` runs before anything time-sensitive is built and cancels the action when it throws. One-argument signers are unchanged.
- **Client-side transaction building.** `VfxClient` and `RawTransactionService` take `hashMode: 'server' | 'both' | 'local'` and `preflight`. `transactionHash`, `transactionHashPreimage`, `hashPreimage` and `localTransactionFee` port Core's hash and fee; pinned against the live testnet `/raw/hash` (81 vectors).
- **Sign in with a Bitcoin key**: `privateKeyFromBtcKey(hexOrWif)` gives the VFX key the Flutter web wallet signs in with for an imported Bitcoin key (first and last 16 characters of the key text, as typed, seeding `privateKeyFromSeedString`), on `KeypairService`, `VfxClient` and the browser build, which also gain `privateKeyFromSeedString`. Pinned against the wallet's keygen-v3.js (6 vectors).
- **`client.signMessage(signerOrKeypair, message)`**, the signer form of `getSignature`.
- **Web wallet sign-in helpers**: `normalizeRecoveryPhrase`, `canonicalPrivateKeyHex`, `derivationTextCandidates`, `walletDerivationText`, `btcCredentialsFromDerivationText`, `btcKeypairFromDerivationText` and `reserveKeypairFromDerivationText`, pinned against the Flutter wallet's own code (151 vectors).
- **Spend from every address type of a key.** `BtcClient.createTransaction` / `sendBtc` take `options.addressType`: `'p2wpkh'` (default, unchanged), `'p2pkh'`, `'p2sh-p2wpkh'`, `'p2tr'` (the bech32m address the SDK and Flutter wallet show, whose output key is the untweaked key) and `'p2tr-bip86'` (standard BIP 86). Change returns to the same address. A `BtcSigner` declares its type with `addressType`; `btcSignerFromWif(wif, network, addressType)`. `addressForSpendType` exposes the addresses. `buyBtcDomain` and `signBtcNameTransferAcceptance` accept a WIF as well as a hex key.
- **The node's refusal reason reaches the app.** `new VfxClient(network, { throwOnRefusal: true })` makes every send from the client throw `TransactionRefusedError` (with `reason`) when the node refuses it, and `sendCoin(…, { throwOnRefusal })` sets it per call. A refusal at the send itself (as in `'local'` mode, which skips `/raw/verify`) now carries the node's message too. `RawTransactionApiClient.sendTransactionResult` returns it. Default unchanged: a refusal still resolves to null.
- **`btc.recommendedFeeRates(network)`**: fee tiers as the Flutter wallet shows them, with testnet floors (10/8/5/5/2 sat/vB) and a fixed fallback table marked `isEstimate` when the fee API cannot be reached. `BtcClient.getFeeRates` is unchanged.
- **`VFX_API_BASE_URL_DEVNET`** (`https://data-devnet.verifiedx.io/api`), plus the mainnet and testnet base URLs as exports. Devnet uses the testnet address prefix, so a devnet client is `new VfxClient('testnet', { baseUrl: VFX_API_BASE_URL_DEVNET })`.
- **`transferVbtcOwnership`** hands a vBTC vault (contract and withdrawal rights) to another account with a Type 18 (Core `GetVBTCOwnershipTransferData`): the owner signs the contract id for a beacon upload of the vault's media, a media-less vault falls back to locator "NA" when no beacon answers, and a vault sender waits `unlockHours`. New intent `vbtc-ownership-transfer`, request kind `vbtc-beacon-upload`, helper `vbtcContractHasNoMedia`.
- **vBTC withdrawal state**: `VbtcWithdrawalRequest` types the watched-vault fields Spyglass returns (`pin_state`, `pin_txid`, `pin_fee_rate`, `releasing`, `expires_at_height`, `closed_because`, `refunded_amount`), all optional. Helpers ported from the Flutter wallet: `isWithdrawalResumable`, `watchedWithdrawalRowState`, `withdrawalRowCanCancel`, `isWithdrawalStale` (Core's 360-block expiry, 90-minute fallback), `resumableWithdrawalsFor`, `liveResumableWithdrawalsFor`, `vbtcMultiWithdrawalMax`, and `VfxClient.getLiveResumableWithdrawals`, which looks up the heights.
- **FROST withdrawal resume** on `completeWithdrawal`, all opt-in: `resumeJobId` polls an existing signing job without preparing or signing again (`VbtcFrostJobNotFoundError` when the explorer no longer knows it); `onCheckpoint` is awaited at `frost-job-started` (before polling) and `btc-broadcast` (before the Type 28) so an app can persist them; `resignGuard` reads the explorer row first and records only, or refuses with `VbtcWithdrawalAlreadySignedError`, when `signed_at` / `pending_btc` say it was already signed; `frostTimeoutMs` bounds the signing job on its own (Flutter waits 10 minutes). `frostResumeActionFor(row)` exposes the guard. `VbtcWithdrawalRequest.signed_at` is typed.
- **Reads on `VfxClient`**: `getTransaction(hash)`, `listTransactionsForAddresses(addresses, page, limit)` (`/transaction/addresses/{a,b}/`), `getLatestBlock`, `getLatestBlockHeight`, `getBlock(height)`, `getBlockByHash`, `getCoinPrice(coin)` and `getCoinPriceHistory(coin)` (`/cmc-price/`), and `listListedNftIds(owner)`. Single-item reads return null on a 404 and throw on any other failure. New types `VfxBlock`, `CoinPrice`, `CoinPricePoint`.
- **Fee before signing.** A transaction's fee is quoted before `approve`, which now receives `fee` and `total` (amount + fee), and the transaction is built with exactly that fee. In `'server'` mode the quote (`/raw/fee`) is made only for signers with `approve`, so the call order is otherwise unchanged. `RawTransactionService.quote()`, `VfxClient.quoteSendCoin` and the offline `VfxClient.estimateTransactionFee` expose it.
- **`BtcSigner`**, the Bitcoin side of the external-signer seam, so a browser extension, hardware wallet or HSM can sign Bitcoin without handing over the key. `BtcClient.createTransaction` and `sendBtc` take a `BtcSigner` where they took a WIF: the SDK builds the PSBT, the signer gets a typed `btc-transaction` request, and the SDK checks the result is the same transaction, validly signed by the signer's key, before broadcasting. `getSignatureWithSigner`, `buyBtcDomain(…, btcSigner)` and `signBtcNameTransferAcceptanceWithSigner` cover message signing through `signDigest`. `btcSignerFromWif` wraps a local key. Optional `approve(intent)` runs first. Everything is additive: the WIF and private-key paths are unchanged and build the same transaction.
- **NFTs (VFX10)**: `uploadNftAsset`, `mintNft`, `mintNfts` (bulk, one approval, `NftBulkMintError` with the ones minted), `transferNft` (beacon upload or locator "NA" for an NFT without media; from a vault with `unlockHours`), `evolveNft` (to any stage, so also devolve), `burnNft`, `proveNftOwnership` / `verifyNftOwnership`, `associateNftMedia`, `listNfts`, `listNftsForAddresses`, `getNft`, `getNftHistory`, and the parsers `nftContract`, `nftEvolveStages`, `nftCurrentStage`, `nftIsMedialess`. New intents `nft-mint`, `nft-transfer`, `nft-evolve`, `nft-burn` and requests `nft-beacon-upload`, `nft-ownership-proof`, `spyglass-auth`. Proven on testnet by an opt-in lifecycle test.
- **Vaults with independent recovery keys**: `newVaultKeypair`, `vaultKeypairFromPrivateKey`, `newRecoveryKey`, `recoveryKeyFromPasskeyPrf` (HKDF-SHA256 of a dedicated passkey's PRF output).
- **Legacy vault restore, gated on activity**: `deriveLegacyRecoveryKey` (the Flutter wallet's derivation, unchanged) and `findLegacyRecovery`, which reports whether Spyglass shows the legacy vault or its recovery address in use. `listTransactionsForAddress` takes `{ strict: true }`.
- **Vault extras**: `fundAndRegisterVault(funder, vault, { recoveryAddress })` funds 5 VFX, waits for it, then registers (the Flutter wallet's fund-then-activate); `canCallBackReserveTransaction(tx, vault, { vaultHistory })` (the Flutter call-back rules); `vaultBackupCode` / `vaultKeyFromBackupCode` (a checksummed backup of a vault key alone) and `reserveRestoreCode(vaultKey, recoveryKey)` (the CLI/Flutter restore code). A restore code with more than two parts is read like Core reads it.

- **Spyglass wallet reads** (opt-in, need Spyglass PR 78): `view=wallet`, cursor-paged address activity, `addressHasActivity`, name availability, a lean name lookup, and the relay's `block_addresses` event (`parseBlockAddressesEvent`, `blockAddressesTouching`).
- `npm run pack:prerelease` packs a branch build under a prerelease version of its own.

### Changed

- **Default `hashMode` is `'both'`**: sends are built in the SDK and checked against `/raw/hash`, throwing `TransactionHashMismatchError` (nothing signed) on a difference. A send no longer calls `/raw/timestamp` more than once per client, `/raw/fee` or `/raw/validate-signature`. Pass `hashMode: 'server'` for the previous pipeline.
- Prepared vBTC transactions that carry `HashPreimage` are checked against it before signing, unless `hashMode` is `'server'`.
- `unlockHours` below 24 is raised to 24, as the Flutter wallet does, instead of throwing.

### Changed (breaking, vault API only)

- `registerReserveAccount(vault, { recoveryAddress })` requires the recovery address and refuses the one the legacy web-wallet scheme derives from the vault key.
- The derived vault scheme is renamed to `restoreLegacyWebWalletVault`, `restoreLegacyWebWalletVaultFromVaultKey` and `restoreLegacyWebWalletVaultFromDerivationText` (were `reserveKeypairFromPrivateKey`, `reserveKeypairFromReservePrivateKey`, `reserveKeypairFromDerivationText`) and documented as giving no theft protection. `generateReserveKeypair` is removed; use `newVaultKeypair` plus a recovery key.

### Fixed

- Sends from a vault failed the local signature check in `hashMode` `'both'` and `'local'` and returned null before reaching the node.
- Docs no longer say a token transfer from a vault settles at once: Core refuses token transfers and burns from a vault.
- A prepared vBTC withdrawal request is addressed to its requestor when Core omits `ToAddress`.

### Known

- Email/password: a password holding two or more literal runs like `/abc/g` derives a different key than the Flutter wallet, whose Dart regexes match that literal text. Pinned in the compat tests, not changed.

## 9.0.4 (2026-11-01)

Needs VerifiedX Core 9.0.1 or later. Fixes from the 2026-11-01 docs review,
which ran every SDK snippet on testnet.

### Fixed

- **`BtcClient('testnet')` uses the VerifiedX signet,**
  `https://signet.verifiedx.io/api`, instead of mempool.space testnet4. The
  VFX testnet's Bitcoin side is that signet, so the old default read balances
  and broadcast on the wrong chain. Mainnet stays on `https://mempool.space/api`
  and `apiBaseUrl` still overrides both. This was merged into the `testnet`
  branch as 3.7.0 and never reached `main`.
- **`getTransactions(address, limit, before)` honours both arguments.** It
  returns at most `limit` transactions, newest first, fetching as many
  Esplora pages as it needs. `before` is now a txid string: only confirmed
  transactions older than it are returned. The old `number` type had no
  meaning to Esplora and was ignored, so code that passed a number now fails
  to compile instead of silently getting the first page.
- **The `IBtcClient` type matches `BtcClient`**: the constructor takes
  `boolean | BtcClientOptions`, `generateMnemonic()` takes no word count, and
  `generateEmailKeypair` is listed.
- **A request that gets no HTTP response throws `VfxNetworkError`** instead of
  the raw fetch `TypeError`. It is a `VfxApiError` with `status` undefined,
  the request `url` and the original error as `cause`, so existing
  `instanceof VfxApiError` checks catch it. HTTP-status errors are unchanged.
  `TransactionDispatchError.cause` and `completeWithdrawal`'s `lastError` now
  carry this error and its message, which includes the URL.
- **`MediaApiClient.uploadAsset` is typed as resolving to `{ url }`**
  (`MediaUploadResult`), which is what it always returned.
- **`lookupDomain`, `domainAvailable` and `lookupBtcDomain` normalise the
  name** the way the buy methods do: trimmed, lowercase, with the suffix.
  `Name`, `name` and `name.vfx` all check `name.vfx`; a `.btc` or `.rbx` name
  keeps its suffix, and `lookupBtcDomain` always looks up `name.btc`. Before,
  an uppercase or suffix-less form of a taken name read as available.

### Added

- `VbtcV2Token.pending_owner_address` and `VbtcTransfer.is_multi` and
  `refused_at_maturity`, as Spyglass returns them on both networks.
- `VbtcWithdrawalStatus`, `VfxNetworkError` and `MediaUploadResult` exports.
- `TxType` covers all of Core's `TransactionType` values, 0 to 46. Existing
  member names and values are unchanged.

## 9.0.3 (2026-10-30)

Needs VerifiedX Core 9.0.1 or later.

### Added

- **`verifySignature(message, signature, address)`** on `VfxClient`,
  `KeypairService` and `BrowserKeypairService`, and as a standalone export. It
  checks a `base64(DER).base58(publicKey)` signature (what `getSignature`
  produces) against the key behind `address` and returns a boolean, never
  throwing. It accepts exactly what butterfly-service's `verify_vfx_signature`
  accepts, including a 63-byte public key (one whose leading zero byte was
  dropped), compressed and `04`-prefixed public keys, and high-s signatures.
  The network is read from the address (`x` is testnet, anything else
  mainnet), not from the client. The cases, shared with butterfly-service,
  are in `src/__tests__/compat/signature-vectors.json`. Many different strings
  verify for one message and address, so do not use a signature string as a
  dedupe or replay key.

## 9.0.2 (2026-10-24)

Needs VerifiedX Core 9.0.1 or later.

### Fixed

- **A withdrawal share must leave at least 546 sats after its fee**, not 330.
  Core's builder checks 330 (`TaprootDustSats`), but a watched vault's request
  is refused when it is sent if any share's payout, after 154 vB at the fee
  rate, is under `BtcCanonicalWithdrawal.DustSats` (546). A share between the
  two passed the SDK's check, was signed, and was then refused. Every share of
  `requestWithdrawalMulti` and `vbtcMultiWithdrawalData` is now checked
  against 546, the same as SwitchBlade. At 3 sat/vB the minimum share is
  0.00001008 BTC.
- **`requestWithdrawal` checks the same floor before any request.** It had no
  check of its own and relied on the node's 330-sat builder check.

### Added

- `VBTC_WITHDRAWAL_DUST_SATS` (546).

## 9.0.1 (2026-10-24): VerifiedX Core 9.0.1

The SDK's version now follows the Core release it supports: from here its
major.minor matches Core's, and patch releases are the SDK's own. Each entry
names the Core version it needs. This release follows 4.0.0 directly; there is
no 4.0.1 or 5.x to 8.x. Upgrade from `^4.0.0` by hand, since a caret range
will not pick up 9.0.1.

Needs VerifiedX Core 9.0.1 or later on the network it talks to.

### Fixed

- **`buyBtcDomain` signs the bound BTC name message from Core 9.0.1's
  `BtcNameSignerOwnsAddressHeight`** (testnet block 7,400, mainnet block
  7,575,250). From that height the Bitcoin key signs
  `<unix seconds>:<sender VFX address>:<name>.btc`; below it, the bare
  timestamp as before. Core refuses the bare timestamp from the height, so
  4.0.0 could not register a .btc name there. The height is checked against
  the latest block on Spyglass, and `buyBtcDomain` now throws when it cannot
  read it rather than guess the message.

### Added

- `BTC_NAME_SIGNED_MESSAGE_HEIGHT_TESTNET`, `BTC_NAME_SIGNED_MESSAGE_HEIGHT_MAINNET`,
  `btcNameSignedMessageHeight(network)`,
  `btcNameSignedMessagesActive(network, latestBlockHeight)` (true when the
  next block is at or past the height, as the GUI checks it).

## 4.0.0 (2026-10-23): VerifiedX Core 9.0

### Behavioral changes (read these)

- **Recipients are checked before building.** A recipient address of the other
  network (or a Bitcoin-style address) throws before any request, since a 9.0
  node refuses it. A `.vfx`/`.rbx` recipient is resolved to its address first,
  and the send is refused when that address's own record names another domain
  (a lookup that disagrees with the record). Both are read from the same
  Spyglass index, so this does not catch an index that lags the chain.
- **Withdrawals from a vault the chain watches** run no signing ceremony and
  send no completion transaction. `completeWithdrawal` / `requestWithdrawal`
  resolve with `paid: false` and the withdrawal's state while Bitcoin is paying
  it, `paid: true` once paid, or throw `VbtcWithdrawalClosedError` if it closed
  unpaid. Results gain `paid` and `watched`. For other vaults these are always
  `true` and `null`, and nothing else changes. When reads were still failing
  at the deadline, a pending result also carries `lastError`.
- **`mintToken` checks the token before building** and throws when a 9.0
  node would refuse the mint (`TokenMintRulesHeight`): the token is paused,
  the amount has more decimal places than the token's, or the supply or the
  minter's balance would pass the largest amount the node holds. It now
  always reads the token from Spyglass, even when `ticker` and `name` are
  given.
- **`.vfx` names follow Core's ADNR grammar** (`AdnrNameGrammarHeight`):
  `isValidVfxDomain`, and so `buyVfxDomain`, accept lowercase a-z, 0-9 and
  `-` (anywhere in the name), 1 to 65 characters before `.vfx`. Hyphenated
  names, refused before, are now accepted; a name over 65 characters is
  refused before any request.
- **A refused transaction logs the node's reason** (`Invalid Transaction: <reason>`).
  The `null` return of the existing send methods is unchanged.

### Added

- `isOtherNetworksAddress`, `assertRecipientOnNetwork`.
- `getWithdrawalPin`, `bumpWithdrawalFee`, `releaseWithdrawal`,
  `parseWatchedWithdrawal`, `VbtcWithdrawalClosedError`,
  `VbtcNodeUnreachableError`, `TransactionRefusedError` (bump and release
  throw it with the node's `reason`; `RawTransactionService` takes
  `throwOnRefusal`).
- `transferBtcDomain` accepts `btcToMessage`/`btcToSignature`;
  `signBtcNameTransferAcceptance`, `btcNameAcceptanceMessage`,
  `buildBtcNameAcceptanceCode`, `parseBtcNameAcceptanceCode` (which refuses a
  name without `.btc`, as Core does).
- Multi-vault withdrawals: `requestWithdrawalMulti` (one signed Type 27 that
  withdraws a total to one Bitcoin address from up to 10 vaults; explicit
  `inputs`, or allocated from Spyglass balances, optionally limited to
  `vaults`; one vault covering it sends the single-vault request),
  `getWithdrawalShares` and `followWithdrawalShares` (each share's state from
  the node: paid, released, cancelled, closed, being paid, waiting, not mined,
  or legacy), `vbtcMultiWithdrawalData`, `withdrawalFeeFloorError`,
  `assertBtcAddressOnNetwork`, `VBTC_MULTI_WITHDRAWAL_FUNCTION`,
  `VBTC_MULTI_WITHDRAWAL_MAX_INPUTS`, and `is_watched` on `VbtcV2Token`. A
  share's fee is raised, or the share released or cancelled, with
  `bumpWithdrawalFee` / `releaseWithdrawal` / `cancelWithdrawal` naming its
  vault and the request's hash.
- `RawTransactionService` takes `beforeSign` (throw `PreSignCheckError` to
  refuse the transaction before the key signs it); `allocateVbtcInputs`
  takes an optional `maxInputs`.

## 3.6.0 (2026-10-08)

No public API removals or renames. One behavioral change is called out
because code may rely on the old return value.

### Behavioral fixes (read these)

- **A Bitcoin broadcast with no definite answer throws
  `BtcBroadcastUnknownError`.** `sendBtc` and `broadcastTransaction` used to
  report a network error, timeout or error status the same way as a refusal
  (`null` / `success: false`), which reads as "not sent" even when the
  transaction reached the network; sending again could then pay twice. Once
  the request has gone out, those cases now throw `BtcBroadcastUnknownError`
  carrying `txid` and `signedTxHex`. Re-broadcast that same transaction
  rather than building a new one. A refusal from the node (codes -22, -25,
  -26) and a request turned away before reaching a node (4xx other than 400)
  are unchanged. Failures before the broadcast are unchanged.
- **`broadcastTransaction` is safe to repeat.** A transaction the network
  already has (`-27`, already in the mempool) is reported as accepted with its
  txid. The returned txid is computed from the signed transaction. The request
  times out after 30 seconds (unknown outcome).

### Added

- `BtcBroadcastUnknownError`, exported from the package root and the `btc`
  namespace.
- `BtcClient.checkBroadcast(signedTxHex)` (and
  `TransactionService.checkBroadcast`): `found`, `absent` (not seen, inputs
  unspent), `conflicted` (an input spent by another transaction, so it can
  never confirm) or `unresolved`.

## 3.5.0 (2026-10-08)

No public API removals or renames. Two behavioral changes are called out
because code may rely on the old errors.

### Behavioral fixes (read these)

- **vBTC V2 sends throw `TransactionDispatchError` when the outcome is
  unknown.** `transferVbtc`, `createVbtcToken`, `requestWithdrawal` (the
  request transaction), `recordWithdrawalCompletion`, `cancelWithdrawal` and
  the single-contract path of `transferVbtcMulti` now match `sendCoin`: once
  the signed send request has gone out, a lost response, timeout or error
  status throws `TransactionDispatchError` carrying the prepared hash, instead
  of a plain error that read as "not sent". Check the chain for the hash
  before resending. Failures before the send, and an explicit
  `success: false` response, are unchanged.
- **A withdrawal whose Bitcoin broadcast request fails is no longer reported
  as resumable.** A lost response, timeout or error status from the
  broadcast used to surface from `requestWithdrawal` as
  `VbtcWithdrawalIncompleteError`, whose advice (resume with
  `completeWithdrawal`) re-signs the withdrawal even if the first transaction
  went out. It now throws `VbtcWithdrawalUnrecordedError` with the txid and
  the signed transaction: look the txid up, re-broadcast the same
  transaction if it is absent, then call `recordWithdrawalCompletion`. A
  refusal in a successful response stays resumable.

### Added

- `VbtcWithdrawalUnrecordedError.signedBtcTxHex`: the signed Bitcoin
  transaction when the broadcast outcome is unknown, otherwise `null`.

## 3.4.1 (2026-10-05)

### Changed

- **Node.js 20 or newer is required** (`engines.node` is now `>=20`, was
  `>=18.13.0`). Node 18 does not expose `globalThis.crypto` without a flag, so
  `generatePrivateKey()` and every vBTC flow have thrown "no cryptographically
  secure random source available" on it since 3.1.0; this makes the floor
  match reality. Node 18 reached end of life in April 2025. Browsers are
  unaffected.
- CI now tests on Node 20 and 22 (it ran on 18.13 and had been failing on that
  error since 3.1.0).

## 3.4.0 (2026-10-05)

External signing, fungible tokens, reserve (vault) accounts, multi-contract
vBTC transfers and domain management. No public API removals or renames; the
`privateKey` parameters that became optional are called out below because
TypeScript will now accept an options object that omits them.

### Added

- **`Signer` — sign with a key the SDK never sees.** Every signing path
  (`sendCoin`, `buyVfxDomain`, `buyBtcDomain`, the six vBTC flows, and the
  new token methods) accepts a `Signer` in place of a `Keypair`. The SDK hands
  the signer the SHA-256 digest of the message; the signer returns a plain
  DER-encoded secp256k1 ECDSA signature (bytes, hex or base64), which is what a
  KMS or HSM emits natively. The SDK assembles the network's
  `base64(DER).base58(publicKey)` string and normalises high-s signatures, so
  AWS KMS-style signers need no wrapper. The signer's address is verified
  against its public key on the client's network before any request is made.
  `vfxSignatureFromDer(der, publicKey)` is exported for callers that drive the
  raw API themselves.
- **`addressFromPublic(publicKeyHex)`** on `VfxClient` and `KeypairService`:
  the address for an HSM-held key.
- **Fungible tokens (VFX20).** `deployToken`, `mintToken`, `transferToken`,
  `burnToken`, `toggleTokenPause`, `banTokenAddress`,
  `transferTokenOwnership`, `createTokenVoteTopic`, `castTokenVote`, and the
  reads `listFungibleTokens`, `getFungibleToken`, `getFungibleTokenBalances`,
  `listTokenVotingTopics`, `getTokenVotingTopic`. Payloads mirror the web
  wallet field-for-field. Pause is exposed as a toggle because the node flips
  the state whatever is requested; the transaction still carries the state it
  produces, read from Spyglass first, because explorers and wallets display it; ban is permanent on the network.
- `RawTransactionService` accepts `signer` (or a `Signer` as `keypair`) and
  fails at construction on a key/address mismatch, and takes an `unlockTime`.
- **Reserve (vault) accounts.** Key derivation that is byte-compatible with
  the web wallet and the CLI: `reserveKeypairFromPrivateKey` (the vault the
  wallet pairs with a main key), `reserveKeypairFromReservePrivateKey`,
  `reserveKeypairFromRestoreCode`, `generateReserveKeypair`,
  `reserveAddressFromPublic`. Operations: `registerReserveAccount`,
  `sendCoin(..., { unlockHours })`, `callBackReserveTransaction`,
  `recoverReserveAccount`. Every token method accepts `unlockHours` for
  sends from a vault; deploy and domain purchases refuse a vault signer, as
  the network does. `VfxAddress` gains `deactivated`. Golden vectors for the
  derivation were captured from the wallet's compiled keygen and
  `scripts/verify-wallet-compat.js` cross-checks it live.
- **`transferVbtcMulti`** — one `TransferVBTCMultiV2()` drawing from several
  vBTC contracts, allocated with the CLI's rule from Spyglass's
  `available_balances` (now on `VbtcV2Token`) or from caller-supplied
  inputs; single-contract cases fall back to `transferVbtc`.
  `allocateVbtcInputs` and `vbtcMultiTransferData` are exported.
- **Domain management.** `transferVfxDomain`, `deleteVfxDomain`,
  `transferBtcDomain`, `deleteBtcDomain` (5 VFX each), completing the
  domain API alongside the existing purchases.

### Changed

- vBTC flows: `privateKey` is now optional in the params object and `signer`
  is accepted instead. Exactly one must be given — passing both, or neither,
  throws before any request is made. Behaviour with `privateKey` alone is
  unchanged.

## 3.3.0 (2026-09-11)

Tracks the mainnet network upgrade (multi-input vBTC withdrawals). No public
API removals or renames. A single-input withdrawal sends a byte-identical
payload to 3.2.0, so this version also works against nodes that have not
upgraded yet.

### Added

- **Multi-input withdrawal signing.** `completeWithdrawal` now signs every
  start message the FROST prepare step returns — one per vault UTXO the
  Bitcoin transaction spends — and sends the extra signatures in
  `start_signatures[]` (input 0 keeps riding `start_signature`). Against an
  upgraded node, earlier SDK versions fail any withdrawal that needs more than
  one vault UTXO with `InputCountMismatch`; upgrade to fix that.
- **Structured FROST failure diagnostics.** A failed withdrawal-completion
  job now reports `failure_code`, `retryable`, `session_id`, `input_index` and
  `validator_failures`. They reach `onProgress` ticks unchanged (`data` on
  the `frost_polling` phase). When the ceremony fails with `retryable: true`,
  the thrown error names the failure code and says to wait ~60 seconds
  (validator-side cooldown), then call `completeWithdrawal` again. Each retry
  is a fresh ceremony; sessions are never reused.

## 3.2.0 (2026-08-01)

vBTC withdrawal recovery. No public API removals or renames; one behavioral
change is called out below because code may rely on the old return value.

### Behavioral fixes (read these)

- **`RawTransactionService.process()` throws `TransactionDispatchError`
  when the send itself fails.** Previously every failure returned `null`,
  which told the caller "definitely not sent" even when a dropped connection
  or timeout left it unknown whether the node accepted the transaction — and
  a caller that resent could spend twice. `null` is unchanged for pre-dispatch
  validation failures and explicit node rejections; only the ambiguous case
  now throws, carrying the transaction hash so the caller can check the chain
  before resending.
- **A post-broadcast withdrawal failure no longer tells you to resume with
  `completeWithdrawal`.** Once the Bitcoin transaction is broadcast, re-running
  the ceremony re-selects UTXOs and can pay the destination twice. That state
  now throws `VbtcWithdrawalUnrecordedError` (carrying the BTC txid) with
  instructions to call `recordWithdrawalCompletion` instead. Failures before
  the broadcast still throw `VbtcWithdrawalIncompleteError` and remain
  resumable.

### Added

- **`recordWithdrawalCompletion`** — records an already-broadcast Bitcoin
  withdrawal (the Type 28 completion) without re-running the FROST ceremony.
  It needs no session state, so it is safe from a fresh process after a
  crash, reload or device switch, provided the caller persisted the txid.
  `completeWithdrawal` uses it for its final step.
- **`VbtcWithdrawalStatus`** widened to
  `'requested' | 'pending_btc' | 'completed' | 'cancelled' | 'cancellation_requested'`
  (Spyglass's lowercase values). `pending_btc` means a signed Bitcoin
  transaction exists — the state where re-running a withdrawal can pay twice —
  and only appears for ceremonies run through Spyglass; see the doc comment
  on the type for the caveats.

### Fixes

- **FROST status polling rides out job-registration lag.** The first polls
  after execute can report failure for a job that is not registered yet; the
  SDK now tolerates up to six consecutive early failures (as the Flutter
  wallet does) instead of abandoning a withdrawal whose request is already
  committed on chain.

## 3.1.1 (2026-08-01)

### Fixes

- **A failed withdrawal completion is resumable.** When `requestWithdrawal`
  commits the request on chain but completion fails, the rejection is now
  `VbtcWithdrawalIncompleteError` carrying `withdrawalRequestHash` and the
  underlying error, so the caller can hand it straight to
  `completeWithdrawal`. Previously the hash was lost with the rejection,
  stranding a request the chain refuses to re-issue while it stands.

## 3.1.0 (2026-07-07)

Security-and-correctness release. No public API removals or renames; two
behavioral fixes are called out below because code may unknowingly rely on
the old (broken) behavior.

### Security

- **`generatePrivateKey()` now uses the platform CSPRNG** (`crypto.getRandomValues`)
  in both Node and browser builds. Previously it drew from crypto-js 3.x's
  `WordArray.random`, a Math.random-seeded PRNG that must not produce key
  material. Key format is unchanged (`00` + 64 hex). If no secure random
  source exists the SDK now throws instead of silently degrading.
  **If you hold funds on keys generated by earlier SDK versions' `generatePrivateKey()`
  (not mnemonic/email-derived), consider migrating them to fresh keys.**
- **Browser `getSignature` works again.** The 3.0.0 browser bundles threw
  `hashes.sha256 not set` (a `@noble/secp256k1` v3 breakage). Browser
  signing/derivation now delegates to the same implementation as Node and is
  byte-identical to it (RFC6979 deterministic, verified).

### Behavioral fixes (read these)

- **Browser mnemonic/email derivation is now BIP32** (`m/0'/0'/index'`),
  identical to Node/CLI/web wallet. The browser-only `privateKeyFromMnemonic`
  previously used an incompatible SHA256 hack, so the same phrase produced
  different keys in the browser than everywhere else. If you stored funds on
  addresses created by the OLD browser method, recover them with
  `privateKeyFromMnemonicLegacyBrowser` / `privateKeyFromEmailPasswordLegacyBrowser`
  (the old derivations, preserved verbatim and pinned by tests).
- **vBTC flows now throw on a `dryRun` client.** `transferVbtc`,
  `createVbtcToken`, `requestWithdrawal`, `completeWithdrawal` and
  `cancelWithdrawal` previously *ignored* `dryRun=true` and moved real funds.
  They now fail immediately with a clear error before any network call.

### Fixes

- **BTC `createTransaction`**: errors on insufficient funds instead of
  building an underfunded transaction; folds sub-dust change (< 546 sats)
  into the fee instead of emitting a dust output; no longer force-overrides
  the caller's `feeRate` to 5 sat/vB on testnet; rejects non-positive amounts.
- **BTC message signatures are canonical DER.** The previous hand-rolled
  encoding was invalid DER for ~50% of signatures (high-bit r). Verified
  against the VerifiedX node's vendored NBitcoin verifier: canonical DER is
  accepted in all cases; already-valid signatures encode identically.
- **Short private keys are handled.** Keys with leading zero bytes emitted
  unpadded (as the web wallet's `generate()` does, ~1/256 keys) previously
  made `getSignature` throw; `normalizePrivateKey` now left-pads to 64 chars.
- `isValidPrivateKey` rejects zero and compares against the curve order
  numerically.
- Library `console.log` noise removed from clients/services.

### Added

- **Endpoint overrides**: `new VfxClient(network, { baseUrl })` and
  `new BtcClient(network, { apiBaseUrl })` — point at a self-hosted node,
  a replacement testnet, or a different mempool instance without an SDK
  release. The historical boolean `dryRun` second argument still works.
- **`VfxApiError`** thrown for non-2xx responses, carrying `status`, `url`
  and response `body` (message keeps the `HTTP error! status: X` prefix).
- **Request timeouts**: JSON/text API calls default to 30s
  (`{ timeoutMs }` to change, `0` to disable); uploads are exempt.
- **Strict mode**: `getAddressDetails` / `domainAvailable` / `lookupDomain`
  accept `{ strict: true }` to distinguish "not found" from API outages.
  Domain purchase flows use strict checks internally, so an outage can no
  longer read as "domain available".
- `privateKeyFromMnemonic` — correctly-spelled alias for
  `privateKeyFromMneumonic` (which remains).
- `MediaApiClient` exported from the package entrypoint.
- Golden-vector compatibility suite (`src/__tests__/compat`) pinning
  key/address/signature derivation against the VFX web wallet, plus
  `scripts/verify-wallet-compat.js` to re-verify against the wallet bundle.
- `npm run test:integration` — live-network checks, opt-in and
  shape-asserting so testnet resets don't break CI. The default `npm test`
  is fully offline and no longer requires `test.env`.

### Build / dependencies

- Native `secp256k1` module dropped (no more node-gyp on install); VFX
  signing uses `elliptic` with RFC6979 canonical DER — verified
  byte-identical to the previous output (pinned vectors + 300-sample
  differential). BIP32 uses `@bitcoinerlab/secp256k1` (pure JS).
- Removed unused/broken dependencies: `@noble/secp256k1`, `@noble/hashes`,
  `hdkey`, `browser-crypto`, `tiny-secp256k1` (16 → 10 runtime deps).
- Removed the `postinstall` script that patched `math-intrinsics` inside
  consumers' `node_modules`.
- Browser bundles minified: 2.2 MB → 1.0 MB.
