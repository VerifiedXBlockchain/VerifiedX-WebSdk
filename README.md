# VerifiedX Web SDK

A comprehensive TypeScript/JavaScript SDK for VerifiedX blockchain and Bitcoin sidechain integration. This SDK provides unified access to both VFX blockchain operations and Bitcoin functionality, enabling seamless cross-chain interactions for decentralized applications.

## Features

- **Dual Blockchain Support**: Native support for both VerifiedX (VFX) and Bitcoin networks
- **Cross-Chain Operations**: Built-in support for Bitcoin sidechain interactions
- **Universal Compatibility**: Works in Node.js, browsers, and modern bundlers
- **TypeScript First**: Full type safety with comprehensive TypeScript definitions
- **Multiple Build Targets**: CommonJS, ES Modules, and browser-ready bundles
- **External Signing**: Every signing path accepts a `Signer` so keys can stay in an HSM or MPC service
- **Fungible Tokens (VFX20)**: Deploy, mint, transfer, burn, pause, ban, ownership, and holder voting
- **Reserve (Vault) Accounts**: Derive, activate, send with a delay, call back, and recover — wallet-compatible

## Installation

```bash
npm install vfx-web-sdk
```

> **Upgrading to 3.1.0?** See [CHANGELOG.md](CHANGELOG.md) — it fixes insecure
> key generation and broken browser signing, and changes two behaviors you may
> rely on (browser mnemonic derivation is now BIP32 with a legacy escape hatch,
> and vBTC flows throw on a `dryRun` client instead of silently sending).

### Client options

Both clients keep their historical `(network, dryRun)` signature and also
accept an options object:

```typescript
// Point at a self-hosted node / replacement testnet without an SDK release:
const vfx = new VfxClient('testnet', { baseUrl: 'https://my-node.example.com/api', timeoutMs: 15000 });

// Same for the Bitcoin side (mempool.space-compatible API). Testnet defaults to
// the VerifiedX signet, https://signet.verifiedx.io/api:
const btcClient = new btc.BtcClient('testnet', { apiBaseUrl: 'https://my-mempool.example.com/api' });

// Distinguish "not found" from an API outage where it matters:
const available = await vfx.domainAvailable('name.vfx', { strict: true }); // throws VfxApiError on outage
// A request that gets no HTTP response at all (DNS, refused connection, timeout)
// throws VfxNetworkError, a VfxApiError with status undefined, the url and the cause.
```

### Signing with an HSM or MPC service

Every method that signs — `sendCoin`, the domain purchases, the vBTC flows and
the token methods — accepts either a `Keypair` or a `Signer`. A `Signer` never
exposes the private key: the SDK hands it the SHA-256 digest of what needs
signing and takes back a plain DER-encoded secp256k1 ECDSA signature, which is
what a KMS or HSM produces natively. The SDK assembles the network's signature
format itself and normalises high-s signatures, so a signer that does not
canonicalise (AWS KMS, for one) works unchanged.

```typescript
import { VfxClient, Signer } from 'vfx-web-sdk';

const client = new VfxClient('mainnet');

const publicKey = await hsm.getPublicKeyHex(); // uncompressed secp256k1, 04-prefixed or not
const signer: Signer = {
  address: client.addressFromPublic(publicKey),
  publicKey,
  // digestHex is the 32-byte SHA-256 digest as hex; return DER bytes, hex, or base64.
  signDigest: (digestHex) => hsm.signDigest(digestHex),
};

await client.sendCoin(signer, 'recipient-address', 10);
await client.transferVbtc({ scIdentifier, fromAddress: signer.address, toAddress, amount: 0.5, signer });
await client.mintToken(signer, { scIdentifier: tokenId, amount: 1000 });
```

The signer's `address` is checked against its public key on the client's
network before anything is built, so a wrong key or a testnet address on a
mainnet client fails immediately rather than at the node. Flows that take
`privateKey` in an options object take `signer` in its place; passing both is
an error.

#### What is being signed (9.1)

`signDigest` also receives a second argument, a typed `SigningRequest` that
says what the digest is for, so a signer that shows the user what they approve
(a browser extension, a hardware wallet) never signs a bare hash. Every
request carries `message` (the exact text whose SHA-256 is the digest) and a
`flowId` shared by every signature of one user action. Its `kind` is one of
`transaction` (the full transaction fields, plus `hashPreimage` when the hash
was built or checked locally), `vbtc-ceremony` (start, share, or another text of a ceremony session; `key` and `attempt` say which), `vbtc-ownership`,
`frost-withdrawal` (start, share, or one per extra input), `reserve-recovery`
or `message`. Two optional methods go with it:

- `signBatch(items)` signs the messages of one action together (a vault
  creation's ceremony pair, a withdrawal's start, share and per-input
  messages). Without it the SDK calls `signDigest` once per message.
- `approve(intent)` is called once per action before anything time-sensitive
  is built, so the person approves first. Throw from it to cancel; nothing is
  signed or sent.

For a transaction, `approve` also receives `fee` and `total` (amount + fee). The fee is quoted before approval and the transaction is then built with exactly that fee. In `'server'` mode this happens only for signers with `approve`, so other callers keep the old call order. `client.quoteSendCoin(keypair, to, amount)` returns the same `{ fee, amount, total }` without signing, and `client.estimateTransactionFee({ fromAddress, toAddress, amount, txType, data })` gives an offline upper bound for any transaction.

A signer written for the one-argument `signDigest(digestHex)` keeps working
unchanged. `client.signMessage(signerOrKeypair, message)` is the signer form of
`getSignature`.

### Transaction building (9.1)

`hashMode` sets who builds a transaction's timestamp, fee and hash:

```typescript
new VfxClient('mainnet', { hashMode: 'both' }); // default
```

- `'both'` (default): built in the SDK, then checked against Spyglass
  `/raw/hash`; any difference throws `TransactionHashMismatchError` before
  anything is signed. Use this to gain confidence in the local build.
  The server's hash is accepted when it matches Data either re-serialised
  (every network today) or as sent (nodes past Core's
  `RawDataVerbatimHeight`), and the transaction is signed over that hash.
- `'local'`: built in the SDK alone. A send makes two calls (nonce, send), or
  one when the client sent from that address before and has its next nonce.
- `'server'`: Spyglass builds everything, exactly as before 9.1.

In `'both'` and `'local'` the timestamp comes from the device clock corrected
by one server-time read per client, the fee from Core's size formula with a
margin (the node only checks the floor), and the signature is checked locally
instead of through `/raw/validate-signature`. `preflight` (default on, off in
`'local'`) asks the node to verify the transaction before the send.
Privacy transaction types always use the server hash. Prepared vBTC
transactions are checked against their `HashPreimage` before signing unless
`hashMode` is `'server'`.

## Quick Start

### VFX Operations

```typescript
import { VfxClient, Network } from 'vfx-web-sdk';

// Initialize client
const vfxClient = new VfxClient(Network.Testnet);

// Generate keypair
const privateKey = vfxClient.generatePrivateKey();
const address = vfxClient.addressFromPrivate(privateKey);

// Send transaction
const result = await vfxClient.sendCoin({
  privateKey,
  publicKey: vfxClient.publicFromPrivate(privateKey),
  address,
}, 'recipient-address', 1000);
```

### Bitcoin Operations

```typescript
import { btc } from 'vfx-web-sdk';

// Initialize Bitcoin client
const btcClient = new btc.BtcClient('testnet');

// Generate Bitcoin keypair
const keypair = btcClient.generatePrivateKey();

// Get account information
const accountInfo = await btcClient.getAddressInfo(keypair.address);
```

### Cross-Chain Integration

```typescript
import { VfxClient, btc, Network } from 'vfx-web-sdk';

// Initialize both clients
const vfxClient = new VfxClient(Network.Testnet);
const btcClient = new btc.BtcClient('testnet');

// Generate email-based keypair for cross-platform compatibility
const email = "user@example.com";
const password = "secure-password";
const btcKeypair = btcClient.generateEmailKeypair(email, password, 0);
```

### Base (EVM) account for a VFX key

`deriveBaseKeypair` gives the EVM account Bfly derives from a VFX private key, so another app can open the same Base, Polygon or Polymarket account. The EVM private key is SHA-256 of `base-wallet-v1|` followed by the 32 raw key bytes; the result is the same on both VFX networks and every EVM chain. It takes the key as 64 hex characters, optionally prefixed with `0x` and/or the CLI's `00`, and throws on anything else.

```typescript
import { deriveBaseKeypair } from 'vfx-web-sdk';
import { Wallet } from 'ethers';

const { address, publicKey, privateKey } = await deriveBaseKeypair(vfxPrivateKey);
// address: EIP-55 checksummed; publicKey: uncompressed, 0x04…; privateKey: 0x + 64 hex
const wallet = new Wallet(privateKey); // the SDK does not depend on ethers; bring your own signer
```

## API Reference

### VFX Client

The `VfxClient` provides access to VerifiedX blockchain functionality:

#### Constructor

```typescript
new VfxClient(network: Network | 'mainnet' | 'testnet', dryRunOrOptions?: boolean | VfxClientOptions)

interface VfxClientOptions {
  dryRun?: boolean;    // return would-be hashes without broadcasting
  baseUrl?: string;    // data API origin including /api, e.g. a self-hosted node
  timeoutMs?: number;  // per-request timeout, default 30000; 0 disables
}
```

A boolean second argument is the historical `dryRun` flag and still works.

#### Keypair Management

```typescript
// Generate new private key
generatePrivateKey(): string

// Generate mnemonic phrase
generateMnemonic(words?: 12 | 24): string

// Derive private key from mnemonic
privateKeyFromMneumonic(mnemonic: string, index: number): string

// Get public key from private key
publicFromPrivate(privateKey: string): string

// Get address from private key
addressFromPrivate(privateKey: string): string

// Sign a message: base64(DER signature).base58(public key)
getSignature(message: string, privateKey: string): string

// Check a signature against an address. Never throws; false on malformed input.
// Accepts what the platform's verifier accepts. The network is read from the
// address (x = testnet, otherwise mainnet), so bind the network in the message
// if it matters. Several encodings of one signature verify (as on the platform),
// so never key dedupe or replay checks on the signature string.
// Also exported on its own: import { verifySignature } from 'vfx-web-sdk'
verifySignature(message: string, signature: string, address: string): boolean
```

#### Transactions

```typescript
// Send VFX. Resolves to the transaction hash, or null if it never reached the node.
// A `.vfx`/`.rbx` toAddress is resolved to the address it names first (the network
// refuses a transaction addressed to a name); every send that takes a recipient does this.
// The send is refused if that address's own record does not name the domain (the
// lookup and the record disagree). Both come from the same index, so this is not
// protection against an index that lags the chain.
sendCoin(keypair: Keypair | Signer, toAddress: string, amount: number): Promise<string | null>

// Domains (5 VFX each). Transfer and delete read the owned name from Spyglass.
buyVfxDomain(keypair: Keypair | Signer, domain: string): Promise<string | null>
transferVfxDomain(keypair, toAddress)
deleteVfxDomain(keypair)
transferBtcDomain(keypair, { btcFromAddress, btcToAddress, vfxToAddress, btcToMessage?, btcToSignature? })

// Cross-wallet .btc transfer acceptance (required once the network sets
// BtcNameSignerOwnsAddressHeight). The receiver signs with the key of btcToAddress
// and hands the code to the sender; the acceptance names vfxToAddress and lasts 24 hours.
const { code } = signBtcNameTransferAcceptance({ btcPrivateKey, name: 'alice.btc', newOwner: vfxToAddress })
const accepted = parseBtcNameAcceptanceCode(code) // { message, signature, timestamp, owner, name } or null
transferBtcDomain(keypair, { ...addresses, btcToMessage: accepted.message, btcToSignature: accepted.signature })
deleteBtcDomain(keypair, { btcFromAddress })

// Address for an external signer's public key (the SDK never sees the private key)
addressFromPublic(publicKeyHex: string): string
```

#### vBTC multi-contract transfer

```typescript
// One transaction drawing from several vBTC contracts the signer holds balance
// on. Inputs are allocated the way the CLI does (largest spendable balance
// first, whole satoshis) from Spyglass's available_balances, or pass `inputs`
// to choose them yourself. One contract covering the amount falls back to
// transferVbtc. Up to 25 contracts; not from a reserve account.
transferVbtcMulti({ toAddress, totalAmount, privateKey | signer, inputs? })
  : Promise<{ transactionHash: string; inputs: Array<{ scIdentifier, amount }> }>

// The pieces, for callers that manage balances themselves:
allocateVbtcInputs(balances: Record<scIdentifier, vbtc>, total)   // { inputs, available, failure? }
vbtcMultiTransferData({ fromAddress, toAddress, totalAmount, inputs })
```

#### Fungible Tokens (VFX20)

Every mutating method returns the transaction hash, or `null` when the
transaction never reached the node (the `sendCoin` contract), and honours
`dryRun`. The signer's address is the acting address: the owner for mint,
pause, ban, ownership change and topic creation; the holder for transfer, burn
and votes. Token operations pay the ordinary network fee in VFX.

```typescript
// Deploy a token contract owned by the signer. Returns the contract id
// (scIdentifier) every later call is addressed to — even in dryRun.
deployToken(signer, {
  name, ticker,                      // ticker ≤ 20 chars, stored upper-case
  description?,                      // defaults to name
  decimalPlaces?,                    // 1–18, default 8
  initialSupply?,                    // whole tokens minted to the deployer; must be 0 when mintable
  mintable?, burnable?, voting?,     // default false
  image?: { url, name?, extension?, fileSize?, thumbnailBase64? }, // url must be publicly fetchable
}): Promise<{ transactionHash: string; scIdentifier: string } | null>

mintToken(signer, { scIdentifier, amount, ticker?, name? })            // owner; token must be mintable
transferToken(signer, { scIdentifier, toAddress, amount, ticker?, name? })
burnToken(signer, { scIdentifier, amount, ticker?, name? })            // holder's own balance; token must be burnable
toggleTokenPause(signer, { scIdentifier })                             // owner; flips paused ↔ active (see below)
banTokenAddress(signer, { scIdentifier, address })                     // owner; permanent — the network cannot unban
transferTokenOwnership(signer, { scIdentifier, toAddress })            // owner
createTokenVoteTopic(signer, { scIdentifier, name, description, votingDays, minimumVoteRequirement, blockHeight? })
castTokenVote(signer, { scIdentifier, topicUid, vote, ownerAddress? })

// Reads (Spyglass)
listFungibleTokens(page?, limit?): Promise<PaginatedResponse<FungibleToken>>
getFungibleToken(scIdentifier): Promise<{ token: FungibleToken; holders: Record<string, number> }>
getFungibleTokenBalances(address): Promise<Array<{ token: FungibleToken; balance: number }>>
listTokenVotingTopics(scIdentifier, page?, limit?)
getTokenVotingTopic(topicId)
```

Two behaviours worth knowing before wiring these into anything automated:

- **Pause is a toggle.** The node flips the current state whatever the
  transaction asks for, so never send `toggleTokenPause` twice for one
  intended change. The SDK reads `is_paused` from Spyglass and labels the
  transaction with the state it produces, which is what explorers and wallets
  display.
- **Ban cannot be undone**, and a banned address can still receive. Treat it as
  permanent.

`ticker` and `name` ride in every token transaction for indexers and wallets;
pass them to skip the Spyglass lookup the SDK otherwise makes.

#### NFTs (VFX10)

The node builds each NFT transaction's Data through Spyglass; the SDK signs
and sends it like any other transaction, so every key source (`Signer`,
`approve`, local hashing) applies. Each write is one approved action.

```typescript
// Media: upload to Spyglass, then mint. Omit `asset` for an NFT without media.
const asset = await client.uploadNftAsset(fileBlob, 'art.png');
const { scIdentifier } = await client.mintNft(signer, {
  name: 'Lighthouse',
  description: 'First light',
  minterName: 'Mintwood',
  asset,
  additionalAssets: [],                                   // more media files
  properties: { rarity: 'rare' },
  royalty: { type: 'percent', amount: 0.05, payToAddress: signer.address },
  evolve: { type: 'manual', phases: [{ name: 'Day', description: 'd' }, { name: 'Night', description: 'n' }] },
});
await client.mintNfts(signer, [item1, item2]);            // bulk: one approval, one tx each

await client.transferNft(signer, { scIdentifier, toAddress });          // media goes via a beacon
await client.transferNft(vault, { scIdentifier, toAddress, unlockHours: 48 }); // from a vault
await client.evolveNft(minter, { scIdentifier, stage: 2 });             // minter only; lower = devolve
await client.burnNft(signer, { scIdentifier });

const proof = await client.proveNftOwnership(signer, scIdentifier);    // address<>message<>signature<>id
await client.verifyNftOwnership(proof);                                 // true / false

await client.listNfts({ ownerAddress, page: 1 });
await client.listNftsForAddresses([main.address, vault.address]);
const nft = await client.getNft(scIdentifier);
nftCurrentStage(nft); nftEvolveStages(nft); nftIsMedialess(nft);       // parse smart_contract_data
await client.associateNftMedia(owner, { scIdentifier, mediaMap });      // replace media URLs (owner)
```

#### Reserve (Vault) Accounts

A reserve account is an `xRBX…` address whose outgoing sends wait behind an
unlock time (24 hours minimum) and can be called back until they settle, with
a recovery key that can sweep the vault if its key is compromised. The
network applies the delay to VFX, vBTC and NFT sends, and refuses
fungible-token transfers and burns from a vault, so a vault protects
treasury, not fund tokens.

The recovery key only protects the vault if a thief who takes the vault key
cannot compute it, so a new vault's recovery key is made on its own and only
its address is registered. The SDK never derives one.

```typescript
// Keys for a new vault: the vault key, and a recovery key kept somewhere else.
const vault = client.newVaultKeypair();                       // { privateKey, publicKey, address: 'xRBX…' }
const recovery = client.newRecoveryKey();                     // random; store it apart (a backup code)
// or: client.recoveryKeyFromPasskeyPrf(prfOutput)           // a dedicated passkey's PRF output (HKDF)
// or: the address of an account in another wallet / hardware wallet
client.vaultKeypairFromPrivateKey(key)              // an existing vault key
client.recoveryKeypairFromPrivateKey(key)           // a pasted recovery key
client.reserveKeypairFromRestoreCode(code)          // CLI / wallet restore code (both keys)
// These read each key as a hex number, as Core does: Core's 65-digit text,
// missing leading zeros, 0x and whitespace are fine; anything else throws
// InvalidVaultKeyError instead of deriving a wrong address.
client.reserveAddressFromPublic(publicKeyHex)       // xRBX address of an HSM key

// Finding vaults the Flutter web wallet made. LEGACY: their recovery key is
// derived from the main key, so they have NO theft protection; move funds to
// a new vault with an independent recovery key. Offer the restore only when
// Spyglass shows the legacy vault or its recovery address was ever used.
const legacy = await client.findLegacyRecovery({ mainPrivateKey });   // { address, vaultAddress, hasActivity, summary }
if (legacy.hasActivity) {
  const vault = client.restoreLegacyWebWalletVault(mainPrivateKey);   // vault + derived recovery key
}
client.deriveLegacyRecoveryKey({ vaultPrivateKey })                    // the derived recovery key itself

// Lifecycle. Fund the vault first (5 VFX covers activation plus the 0.5 floor).
await client.sendCoin(main, vault.address, 5);
await client.registerReserveAccount(vault, { recoveryAddress: recovery.address }); // 4 VFX Register()
await client.sendCoin(vault, toAddress, 100);                          // settles in 24h
await client.sendCoin(vault, toAddress, 100, { unlockHours: 72 });     // or longer
await client.callBackReserveTransaction(vault, { hash });             // before it settles
await client.recoverReserveAccount(vault, { recoverySigner: recovery }); // sweep to the recovery address

// With an HSM: the vault Signer presents the xRBX address; recovery needs
// its own signer (or keypair) for the second signature.
await client.registerReserveAccount(vaultSigner, { recoveryAddress });
await client.recoverReserveAccount(vaultSigner, { recoverySigner });
```

`getAddressDetails` reports `activated` (a Register() exists), `deactivated`
(a Recover() exists) and `balanceLocked` (sends still waiting to settle).
Pass the vault keypair object itself when signing: its private key on its
own resolves to the key's ordinary address, not the vault.
`registerReserveAccount` refuses the recovery address the legacy scheme would
derive from the vault key.

#### Chain and price reads

```typescript
await client.getTransaction(hash);                              // null when Spyglass has none
await client.listTransactionsForAddresses([main, vault], 1, 25); // one list for several addresses
await client.getLatestBlock();  await client.getBlock(height);  await client.getBlockByHash(hash);
await client.getCoinPrice('vfx');  await client.getCoinPriceHistory('btc'); // USDT, newest first
await client.listListedNftIds(ownerAddress);                    // NFTs listed on the shop
```

#### Address Operations

```typescript
// Get address details
getAddressDetails(address: string): Promise<VfxAddress>

// Check domain availability
domainAvailable(domain: string): Promise<boolean>

// Lookup domain
lookupDomain(domain: string): Promise<string>

// Lookup Bitcoin domain
lookupBtcDomain(domain: string): Promise<string>
```

### Bitcoin Client

The `btc` namespace provides comprehensive Bitcoin functionality through the `BtcClient`:

```typescript
// Initialize Bitcoin client
const btcClient = new btc.BtcClient(network?: 'mainnet' | 'testnet', dryRunOrOptions?: boolean | { dryRun?: boolean; apiBaseUrl?: string })

// Keypair generation methods
generatePrivateKey(): IBtcKeypair
generateMnemonic(): IBtcKeypair
privateKeyFromMnemonic(mnemonic: string, index?: number): IBtcKeypair
publicFromPrivate(privateKey: string): IBtcKeypair
addressFromPrivate(privateKey: string): IBtcKeypair
addressFromWif(wif: string): IBtcKeypair
generateEmailKeypair(email: string, password: string, index?: number): IBtcKeypair

// Signing methods
getSignature(message: string, privateKey: string): string
getSignatureFromWif(message: string, wif: string): string
getSignatureWithSigner(message: string, signer: BtcSigner, purpose?): Promise<string> // same format

// Account information
getAddressInfo(address: string, inSatoshis?: boolean): Promise<IAccountInfo>
getTransactions(address: string, limit?: number, before?: string | null): Promise<ITransaction[]> // newest first; before = last seen txid

// Transaction operations
getFeeRates(): Promise<IFeeRates | null>
createTransaction(sender: string | BtcSigner, recipientAddress: string, amount: number, feeRate?: number): Promise<ICreateTxResponse>
quoteTransaction(sender: string | BtcSigner, recipientAddress: string, amountSats: number, feeRate?: number, options?): Promise<IBtcSendQuote>
// ^ what the send would charge (fee, vsize, inputs, change, sufficient), nothing signed or broadcast;
//   sender may also be the address. Every UTXO is spent, so the fee counts every input.
//   options: { addressType?, utxos? }; with utxos (and a fee rate) it makes no request.
broadcastTransaction(transactionHex: string): Promise<IBroadcastTxResponse>
sendBtc(sender: string | BtcSigner, recipientAddress: string, amount: number, feeRate?: number): Promise<string | null> // amount in BTC
checkBroadcast(signedTxHex: string): Promise<BroadcastCheck>

// Utility methods
getRawTransaction(txId: string): Promise<Buffer>
```

#### Quoting a send from coins already in hand (`btc.quoteBtcPayment`)

A send form that already holds the sender's UTXOs can quote on every keystroke with `btc.quoteBtcPayment`: synchronous, no network I/O, and the same sizing and arithmetic `createTransaction` uses, so the fee is what the send charges for those coins at that rate. It returns the fields of `quoteTransaction`'s quote except `fromAddress`, plus `unconfirmedInputs`.

```typescript
import { btc } from 'vfx-web-sdk';

const utxos = await (await fetch(`${esplora}/address/${address}/utxo`)).json(); // once, not per keystroke
const quote = btc.quoteBtcPayment({
  utxos, // Esplora's shape; only value and status.confirmed are read
  spendType: 'p2tr', // every type the SDK spends from
  recipientAddress: null, // none entered yet: sized as a P2WPKH output (31 vB)
  amountSats: 0, // 0 is allowed here, to show the fee before an amount is typed
  feeRate: 5, // sat/vB, above 0 (no economy-rate lookup)
  network: 'testnet',
});
// quote.feeSats, vsize, inputCount, unconfirmedInputs, changeSats, hasChange, sufficient, requiredSats
```

A Max send is `inputTotalSats` minus the fee of a quote without change. A recipient that is given must be a valid address on the network, or it throws. `quoteTransaction(sender, recipient, amountSats, feeRate, { utxos })` gives the same numbers in the async form and skips its UTXO fetch.

#### Signing Bitcoin with an external key (`BtcSigner`)

Wherever a WIF is accepted (`createTransaction`, `sendBtc`), a `BtcSigner` can
stand in, and `buyBtcDomain` takes one in place of the Bitcoin private key.
The key never reaches the SDK. The SDK builds the payment as a PSBT and hands
it to `signPsbt` with a typed `btc-transaction` request (inputs, outputs with
the change marked, fee, fee rate). It then checks that the returned PSBT is the
same transaction with every input validly signed by the signer's key, before
anything is broadcast. Messages (.btc name claims and transfer acceptances) go
through `signDigest` with a `btc-message` request. `approve(intent)` runs first
when present.

```typescript
import { btc } from 'vfx-web-sdk';

const signer: btc.BtcSigner = {
  address: 'tb1q…',                // P2WPKH address of the key, checked against publicKey
  publicKey: '02…',                // compressed, hex
  signPsbt: (psbtBase64, request) => extension.btc_signPsbt(psbtBase64, request), // base64 or hex back
  signDigest: (digestHex, request) => extension.btc_signDigest(digestHex, request), // DER back; optional
  approve: (intent) => extension.confirm(intent),                                  // optional
};
await new btc.BtcClient('testnet').sendBtc(signer, recipient, 0.001);
await client.buyBtcDomain(vfxSigner, 'alice.btc', signer);
await client.signBtcNameTransferAcceptanceWithSigner({ btcSigner: signer, name, newOwner });

btc.btcSignerFromWif(wif, bitcoin.networks.testnet); // a BtcSigner over a local key
```


## Browser Usage

### Script Tag

```html
<script src="node_modules/vfx-web-sdk/lib/browser.js"></script>
<script>
  // VFX operations
  const vfxClient = new window.vfx.VfxClient('testnet');

  // Bitcoin operations
  const btcClient = new window.btc.BtcClient('testnet');
</script>
```

### ES Modules

```typescript
import { VfxClient, btc, Network } from 'vfx-web-sdk';
```

### CommonJS

```javascript
const { VfxClient, btc, Network } = require('vfx-web-sdk');
```

## Network Configuration

### VerifiedX Networks

```typescript
import { Network } from 'vfx-web-sdk';

// Mainnet
const mainnetClient = new VfxClient(Network.Mainnet);

// Testnet
const testnetClient = new VfxClient(Network.Testnet);
```

### Bitcoin Networks

```typescript
// Mainnet
const btcMainnet = new btc.BtcClient('mainnet');

// Testnet
const btcTestnet = new btc.BtcClient('testnet');
```

## TypeScript Support

The SDK provides comprehensive TypeScript definitions:

```typescript
import type {
  Keypair,
  Signer,
  VfxAddress,
  Transaction,
  PaginatedResponse,
  FungibleToken,
  FungibleTokenBalance,
  DeployTokenParams,
  DeployTokenResult,
  ReserveKeypair,
  ReserveSendOptions,
} from 'vfx-web-sdk';

import type {
  IBtcKeypair,
  IBtcAddresses,
  IAccountInfo,
  ITransaction,
  ICreateTxResponse,
  IBroadcastTxResponse,
  IFeeRates
} from 'vfx-web-sdk';
```

## Error Handling

Every method that sends a VFX-chain transaction separates "not sent" from
"unknown". A failure before the transaction reaches the node is a plain error
(or `null` for `sendCoin`, domains, tokens and reserve operations). A failure
after the send request went out (a lost response, a timeout, or an error
status) throws `TransactionDispatchError`, whose `hash` is the transaction that
may have been accepted. That covers `sendCoin`, the domain, token and reserve
methods, `transferVbtc`, `transferVbtcMulti`, `createVbtcToken`,
`requestWithdrawal`, `recordWithdrawalCompletion` and `cancelWithdrawal`.
Look the hash up before sending again; a blind retry can send twice.

```typescript
import { TransactionDispatchError } from 'vfx-web-sdk';

try {
  const hash = await vfxClient.sendCoin(keypair, toAddress, amount);
  if (hash === null) console.error('Not sent; safe to try again');
} catch (error) {
  if (error instanceof TransactionDispatchError) {
    // Outcome unknown: check error.hash on chain before resending.
  } else {
    console.error('Transaction failed:', error.message);
  }
}
```

A recipient on the other network (a testnet `x…` address given to a mainnet
client, or the reverse, or a Bitcoin-style address) throws before anything is
built or sent: the network refuses it, because nothing sent there could ever be
spent. Reserve (`xRBX`), shielded (`zfx_`) and `*_Base` recipients are not
affected. `isOtherNetworksAddress(address, network)` runs the same check, so a
wallet can flag the address as it is typed.

vBTC withdrawals add two recovery errors. `VbtcWithdrawalIncompleteError` means
the request is on chain and nothing was paid out; resume with
`completeWithdrawal`. `VbtcWithdrawalUnrecordedError` means the Bitcoin
transaction was, or may have been, broadcast; never call `completeWithdrawal`
for it. When the broadcast outcome itself is unknown the error carries
`signedBtcTxHex`: look up `btcTransactionHash`, re-broadcast that same
transaction if it is absent, then call `recordWithdrawalCompletion`.

On a vault the chain watches (VerifiedX 9.0 Bitcoin attestation), the
requester sends the request and nothing else. The chain fixes ("pins") the
Bitcoin transaction, and the vault's signers sign and send it. There is no
signing ceremony, and the network refuses a completion transaction.
`completeWithdrawal` (and `requestWithdrawal` after the request) detects such
a vault, sends nothing, and waits only until the node has recorded the request
(riding out failed or unreachable reads until `timeoutMs`). Being paid takes
Bitcoin confirmations, so the usual answer is a pending result, not an error:

- `paid: true`: Bitcoin has paid it; `btcTransactionHash` is the paying
  transaction.
- `paid: false`: the chain has it and is paying it. Nothing needs to be done.
  `btcTransactionHash` is empty and `watched` holds its state; follow it with
  `getWithdrawalPin`, or call `completeWithdrawal` again.
- `VbtcWithdrawalClosedError`: closed unpaid (released or expired). The vBTC
  went back to the requester.

Every result has `paid` and `watched`. For a vault the chain does not watch,
`paid` is always true and `watched` is null, so existing code is unaffected.
`getWithdrawalPin` throws `VbtcNodeUnreachableError` when Spyglass could not
reach the node, rather than answering "not watched".

While the withdrawal is pinned and not confirming, its requester can raise the
fee with `bumpWithdrawalFee` or give it up with `releaseWithdrawal`. Each is a
single transaction, with a `feeRate` above the pinned rate
(`withdrawal.minimumNextFeeRate`) and at most 5000 sat/vB. Both read the
withdrawal first and refuse when it cannot be raised or released, or the rate
is too low. A refusal by the node throws `TransactionRefusedError` with the
node's `reason`.

```typescript
const pin = await vfxClient.getWithdrawalPin({ scIdentifier, withdrawalRequestHash, requestorAddress });
if (pin === null) {
  // Not a watched vault: completeWithdrawal runs the signing ceremony as before.
} else if (pin.canRaiseFee) {
  await vfxClient.bumpWithdrawalFee({ scIdentifier, withdrawalRequestHash, feeRate: pin.minimumNextFeeRate + 4, privateKey });
}
```

Bitcoin sends follow the same rule. `sendBtc` and `broadcastTransaction` throw
`BtcBroadcastUnknownError` when the broadcast request went out but no definite
answer came back (network error, timeout, error status other than a refusal
from the node). The error carries `txid` and `signedTxHex`. Do not build a new
transaction for that payment while it may be on the network: a new one can
spend other coins and pay twice. Resolve it with `checkBroadcast`:

- `found`: it is in the mempool or a block; the payment went out.
- `absent`: not seen and its inputs are unspent. Re-broadcast the same
  `signedTxHex` with `broadcastTransaction`; repeating the same transaction is
  always safe, and a transaction the network already has reports as accepted.
- `conflicted`: an input was spent by another transaction, so this one can
  never confirm.
- `unresolved`: an input is spent but the API does not say by what; check again.

```typescript
import { btc, BtcBroadcastUnknownError } from 'vfx-web-sdk';

try {
  const txid = await btcClient.sendBtc(wif, toAddress, 0.001);
  if (txid === null) console.error('Not sent; safe to try again');
} catch (error) {
  if (error instanceof BtcBroadcastUnknownError) {
    const status = await btcClient.checkBroadcast(error.signedTxHex);
    if (status.state === 'absent') await btcClient.broadcastTransaction(error.signedTxHex);
  }
}
```

## Development

### Building from Source

```bash
# Install dependencies
npm install

# Build all targets
npm run build

# Build specific targets
npm run build:cjs    # CommonJS
npm run build:esm    # ES Modules
npm run build:browser # Browser bundle
```

### Testing

```bash
# Run all tests
npm test

# Run specific test suites
npm test -- --testNamePattern="VFX"
npm test -- --testNamePattern="BTC"
```

### Environment Variables

Create a `.env` file for testing:

```bash
PRIVATE_KEY=your-test-private-key
FROM_ADDRESS=your-test-address
TO_ADDRESS=recipient-test-address
```

## Examples

### Complete VFX Workflow

```typescript
import { VfxClient, Network } from 'vfx-web-sdk';

async function vfxExample() {
  const client = new VfxClient(Network.Testnet);

  // Generate wallet
  const mnemonic = client.generateMnemonic(12);
  const privateKey = client.privateKeyFromMneumonic(mnemonic, 0);
  const address = client.addressFromPrivate(privateKey);

  // Check balance
  const addressDetails = await client.getAddressDetails(address);
  console.log('Balance:', addressDetails.balance);

  // Send transaction
  const keypair = {
    private: privateKey,
    public: client.publicFromPrivate(privateKey),
    address: address
  };

  const result = await client.sendCoin(keypair, 'recipient-address', 1000);
  console.log('Transaction:', result);
}
```

### Complete Bitcoin Workflow

```typescript
import { btc } from 'vfx-web-sdk';

async function bitcoinExample() {
  const client = new btc.BtcClient('testnet');

  // Generate wallet
  const keypair = client.generatePrivateKey();
  console.log('Bitcoin address:', keypair.address);
  console.log('All address formats:', keypair.addresses);

  // Check balance
  const accountInfo = await client.getAddressInfo(keypair.address);
  console.log('Balance:', accountInfo.balance, 'satoshis');

  // Get transaction history
  const transactions = await client.getTransactions(keypair.address);
  console.log('Transaction count:', transactions.length);

  // Send transaction (if sufficient balance)
  if (accountInfo.balance > 10000) {
    const result = await client.sendBtc(
      keypair.wif,
      'recipient-address',
      0.00005 // BTC
    );
    console.log('Transaction ID:', result);
  }
}
```

### Cross-Chain Email Keypair

```typescript
import { VfxClient, btc, Network } from 'vfx-web-sdk';

async function crossChainExample() {
  const email = "user@example.com";
  const password = "secure-password";

  // Generate VFX keypair
  const vfxClient = new VfxClient(Network.Testnet);
  const vfxPrivateKey = vfxClient.generatePrivateKey();

  // Generate Bitcoin keypair from VFX key (for cross-platform compatibility)
  const btcClient = new btc.BtcClient('testnet');
  const btcKeypair = btcClient.generateEmailKeypair(email, password, 0);

  console.log('VFX Address:', vfxClient.addressFromPrivate(vfxPrivateKey));
  console.log('BTC Address:', btcKeypair.address);

  // Both keypairs can be recreated on any platform using the same email/password
}
```

## Package Information

- **Version**: 9.0.4 (major.minor follows the VerifiedX Core release it supports; patch releases are the SDK's own)
- **Requires**: VerifiedX Core 9.0.1 or later
- **License**: MIT
- **Repository**: [VerifiedX-WebSdk](https://github.com/VerifiedXBlockchain/VerifiedX-WebSdk)
- **Documentation**: See inline TypeScript definitions for detailed API documentation

## Contributing

Contributions are welcome! Please read our contributing guidelines and submit pull requests to the main repository.

## License

This project is licensed under the MIT License. See the LICENSE file for details.

## Support

For questions, issues, or feature requests, please visit our [GitHub Issues](https://github.com/VerifiedXBlockchain/VerifiedX-WebSdk/issues) page.