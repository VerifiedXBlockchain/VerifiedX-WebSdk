/**
 * The position minimum on a watched vault (Core's BtcVaultLedger.MinPositionBtc,
 * from Globals.VaultMinimumPositionHeight): a holder moves at least 0.0001 vBTC
 * or everything it has, and keeps nothing or at least that much.
 */
import {
  VBTC_MIN_POSITION,
  VfxClient,
  allocateVbtcInputs,
  vbtcPositionMinimumApplies,
  vbtcPositionRefusal,
  vbtcShareRange,
  vbtcTokenPositionRefusal,
} from '../index';
import { Network } from '../constants';
import KeypairService from '../services/keypair-service';
import { vbtcMultiWithdrawalMax } from '../services/vbtc-withdrawal-state';
import { VbtcV2Token } from '../types';
import { installFetch } from './helpers/mock-fetch';

const keypairService = new KeypairService(Network.Testnet);
const privateKey = '47412619788fecb0ea0b152d1398e5ec742223d14dd8f46121b80cc0b1260ba5';
const holder = keypairService.addressFromPrivate(privateKey);
const OWNER = 'xOwnerOfTheVault';
const BTC = 'tb1qqurswpc8qurswpc8qurswpc8qurswpc800zzll';

function vault(overrides: Partial<VbtcV2Token> & { sc_identifier: string }): VbtcV2Token {
  return {
    name: 'v',
    description: '',
    owner_address: OWNER,
    image_url: '',
    deposit_address: '',
    frost_group_public_key: '',
    required_threshold: 0,
    proof_block_height: 0,
    global_balance: 0,
    total_received: 0,
    total_sent: 0,
    tx_count: 0,
    is_pending_withdrawal: false,
    is_watched: true,
    addresses: {},
    available_balances: {},
    nft: null,
    withdrawal_requests: [],
    created_at: '',
    ...overrides,
  };
}

const holderMove = (amount: number, available: number) =>
  vbtcPositionRefusal({ scIdentifier: 'v1', amount, available, isOwner: false, isTransfer: false });

describe('vbtcPositionRefusal mirrors Core', () => {
  test('a holder moves at least 0.0001 or everything it has', () => {
    expect(VBTC_MIN_POSITION).toBe(0.0001);
    // The devnet crowd round: 854 sats out of 0.0005 was refused by the node.
    expect(holderMove(0.00000854, 0.0005)).toMatch(/moves at least 0.0001 vBTC or all it has \(0.0005\)/);
    expect(holderMove(0.0001, 0.0005)).toBeNull();
    // A position below the minimum (made before the height) may still be moved whole.
    expect(holderMove(0.00005, 0.00005)).toBeNull();
  });

  test('a holder keeps nothing or at least 0.0001', () => {
    expect(holderMove(0.0001, 0.00015)).toMatch(
      /keeps nothing or at least 0.0001 vBTC; moving 0.0001 of 0.00015 leaves 0.00005/,
    );
    expect(holderMove(0.0002, 0.0003)).toBeNull();
    expect(holderMove(0.0003, 0.0003)).toBeNull();
    // Float arithmetic: 0.0003 - 0.0002 is 0.00009999999999999999 in doubles; sats are exact.
    expect(holderMove(0.0002, 0.0003)).toBeNull();
  });

  test("the owner is held only to a transfer's minimum", () => {
    const owner = (amount: number, isTransfer: boolean) =>
      vbtcPositionRefusal({ scIdentifier: 'v1', amount, available: 0.00015, isOwner: true, isTransfer });
    expect(owner(0.00001, false)).toBeNull();
    expect(owner(0.0001, false)).toBeNull();
    expect(owner(0.00005, true)).toMatch(/A transfer on vault v1 moves at least 0.0001 vBTC; this one moves 0.00005/);
    expect(owner(0.0001, true)).toBeNull();
  });

  test('only watched vaults, and only where the node enforces it', () => {
    const token = vault({ sc_identifier: 'v1', available_balances: { [holder]: 0.0005 } });
    expect(vbtcTokenPositionRefusal(token, holder, 0.00001, false)).toMatch(/moves at least/);
    expect(vbtcTokenPositionRefusal({ ...token, is_watched: false }, holder, 0.00001, false)).toBeNull();
    expect(vbtcTokenPositionRefusal({ ...token, owner_address: holder }, holder, 0.00001, false)).toBeNull();
    expect(vbtcPositionMinimumApplies(Network.Testnet)).toBe(true);
    expect(vbtcPositionMinimumApplies(Network.Mainnet)).toBe(false);
  });

  test('Max takes whole positions, which the rule always allows a holder', () => {
    const balances = { a: 0.0005, b: 0.00005 };
    const max = vbtcMultiWithdrawalMax(balances, 2);
    expect(max).toBe(0.00055);
    for (const balance of Object.values(balances)) expect(holderMove(balance, balance)).toBeNull();
  });
});

describe('allocateVbtcInputs with share ranges', () => {
  // Every vault watched, the sender a holder (not the owner) on each.
  const holderRange = (_id: string, balance: number) =>
    vbtcShareRange({ available: balance, isOwner: false, isTransfer: false });
  const allocate = (balances: Record<string, number>, total: number, maxInputs?: number) =>
    allocateVbtcInputs(balances, total, maxInputs, { shareRange: holderRange });
  const expectAllowed = (balances: Record<string, number>, inputs: { scIdentifier: string; amount: number }[]) => {
    for (const input of inputs) expect(holderMove(input.amount, balances[input.scIdentifier])).toBeNull();
  };

  test('without one, the CLI allocation is unchanged', () => {
    expect(allocateVbtcInputs({ a: 0.0005, b: 0.0003 }, 0.00055).inputs).toEqual([
      { scIdentifier: 'a', amount: 0.0005 },
      { scIdentifier: 'b', amount: 0.00005 },
    ]);
  });

  test('a CLI split the node allows is kept as it is', () => {
    expect(allocate({ a: 0.0005, b: 0.0003 }, 0.0006).inputs).toEqual([
      { scIdentifier: 'a', amount: 0.0005 },
      { scIdentifier: 'b', amount: 0.0001 },
    ]);
  });

  test('a refused partial share is replaced by one the vaults allow', () => {
    const balances: Record<string, number> = { a: 0.0005, b: 0.0003 };
    const allocation = allocate(balances, 0.00055);
    expect(allocation.failure).toBeUndefined();
    expect(allocation.inputs.reduce((sum, i) => sum + Math.round(i.amount * 1e8), 0)).toBe(55_000);
    expectAllowed(balances, allocation.inputs);
  });

  test('two equal vaults each give part when neither can be drawn whole (Greptile, PR 55)', () => {
    const balances: Record<string, number> = { a: 0.0003, b: 0.0003 };
    const allocation = allocate(balances, 0.00035);
    expect(allocation.failure).toBeUndefined();
    expect(allocation.inputs).toHaveLength(2);
    expect(allocation.inputs.reduce((sum, i) => sum + Math.round(i.amount * 1e8), 0)).toBe(35_000);
    expectAllowed(balances, allocation.inputs);
  });

  test('a third vault is drawn when two cannot leave a valid remainder', () => {
    // 0.00079 from 0.0005 + 0.0003 leaves 0.00001, too little to keep anywhere.
    const balances: Record<string, number> = { a: 0.0005, b: 0.0003, c: 0.0002 };
    const allocation = allocate(balances, 0.00079);
    expect(allocation.failure).toBeUndefined();
    expect(allocation.inputs.reduce((sum, i) => sum + Math.round(i.amount * 1e8), 0)).toBe(79_000);
    expectAllowed(balances, allocation.inputs);
  });

  test('a larger vault is skipped when a smaller one covers the move whole (Greptile, PR 55)', () => {
    const balances: Record<string, number> = { a: 0.00015, b: 0.0001 };
    expect(allocate(balances, 0.0001).inputs).toEqual([{ scIdentifier: 'b', amount: 0.0001 }]);
  });

  test('every amount a few small vaults can give is found, and only those', () => {
    // Brute force over which vaults give what, in 1,000-sat steps, against the allocator.
    const balances: Record<string, number> = { a: 0.0003, b: 0.00015, c: 0.0001, d: 0.00005 };
    const ids = Object.keys(balances);
    const steps = (id: string) => {
      const sats = Math.round(balances[id] * 1e8);
      const out = [0];
      for (let t = 1_000; t <= sats; t += 1_000) if (holderMove(t / 1e8, balances[id]) === null) out.push(t);
      return out;
    };
    const reachable = new Set<number>([0]);
    for (const id of ids) {
      const next = new Set<number>();
      for (const sum of reachable) for (const t of steps(id)) next.add(sum + t);
      next.forEach((v) => reachable.add(v));
    }
    for (let total = 1_000; total <= 60_000; total += 1_000) {
      const allocation = allocate(balances, total / 1e8);
      if (reachable.has(total)) {
        expect([total, allocation.failure]).toEqual([total, undefined]);
        expect(allocation.inputs.reduce((sum, i) => sum + Math.round(i.amount * 1e8), 0)).toBe(total);
        expectAllowed(balances, allocation.inputs);
      } else {
        expect([total, allocation.failure]).toEqual([total, 'positionMinimum']);
      }
    }
  });

  test('many vaults of one balance do not exhaust the search (Greptile, PR 55)', () => {
    // One 0.0003 vault and 25 of 0.00015: 0.0002 from the first and 11 others whole.
    const balances: Record<string, number> = { big: 0.0003 };
    for (let i = 0; i < 25; i++) balances[`v${String(i).padStart(2, '0')}`] = 0.00015;
    const allocation = allocate(balances, 0.00185);
    expect(allocation.failure).toBeUndefined();
    expect(allocation.inputs.reduce((sum, i) => sum + Math.round(i.amount * 1e8), 0)).toBe(185_000);
    expectAllowed(balances, allocation.inputs);
    // 0.00187 is out of reach (every split is a multiple of 15,000 plus 0, 30,000 or 10,000 to 20,000 sats): refused quickly.
    const started = Date.now();
    expect(allocate(balances, 0.00187).failure).toBe('positionMinimum');
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  test('fails with positionMinimum when no split is allowed', () => {
    expect(allocate({ a: 0.00015 }, 0.0001)).toMatchObject({ inputs: [], failure: 'positionMinimum' });
    expect(allocate({ a: 0.0005, b: 0.0003 }, 0.00079)).toMatchObject({ inputs: [], failure: 'positionMinimum' });
    // Not enough at all is still insufficientBalance.
    expect(allocate({ a: 0.00015 }, 0.001).failure).toBe('insufficientBalance');
  });

  test('a split never uses more vaults than maxInputs', () => {
    expect(allocate({ a: 0.0003, b: 0.0003 }, 0.00035, 1).failure).toBe('positionMinimum');
  });

  test('vbtcShareRange matches vbtcPositionRefusal at every amount of a small position', () => {
    for (const [isOwner, isTransfer] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]) {
      for (const balanceSats of [5_000, 10_000, 15_000, 20_000, 35_000]) {
        const range = vbtcShareRange({ available: balanceSats / 1e8, isOwner, isTransfer });
        for (let take = 1_000; take <= balanceSats; take += 1_000) {
          const inRange =
            take === balanceSats
              ? range.whole || (take >= range.minSats && take <= range.maxSats)
              : take >= range.minSats && take <= range.maxSats;
          const refusal = vbtcPositionRefusal({
            scIdentifier: 'v',
            amount: take / 1e8,
            available: balanceSats / 1e8,
            isOwner,
            isTransfer,
          });
          expect([isOwner, isTransfer, balanceSats, take, inRange]).toEqual([
            isOwner,
            isTransfer,
            balanceSats,
            take,
            refusal === null,
          ]);
        }
      }
    }
  });
});

describe('the client checks the position minimum before preparing', () => {
  const watched = vault({
    sc_identifier: 'v1',
    available_balances: { [holder]: 0.0005 },
    addresses: { [holder]: 0.0005 },
  });

  test('requestWithdrawalMulti refuses the crowd round C1 withdrawal and sends nothing', async () => {
    const { calls } = installFetch({
      [`/btc/vbtc-v2/${holder}/`]: () => ({ results: [watched] }),
    });
    const error = await new VfxClient('testnet')
      .requestWithdrawalMulti({ btcAddress: BTC, totalAmount: 0.00000854, feeRate: 2, privateKey })
      .catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(
      /^requestWithdrawalMulti: no split of 0.00000854 vBTC across your vaults keeps to the vault position minimum/,
    );
    expect(calls.some((c) => c.url.includes('/prepare/'))).toBe(false);
  });

  test('requestWithdrawal and transferVbtc read the vault and refuse before preparing', async () => {
    const { calls } = installFetch({ '/btc/vbtc-v2/detail/v1/': () => watched });
    const client = new VfxClient('testnet');
    await expect(
      client.requestWithdrawal({
        scIdentifier: 'v1',
        requestorAddress: holder,
        btcAddress: BTC,
        amount: 0.00045,
        feeRate: 2,
        privateKey,
      }),
    ).rejects.toThrow(/^requestWithdrawal: A holder on vault v1 keeps nothing or at least 0.0001 vBTC/);
    await expect(
      client.transferVbtc({ scIdentifier: 'v1', fromAddress: holder, toAddress: holder, amount: 0.00002, privateKey }),
    ).rejects.toThrow(/^transferVbtc: A holder on vault v1 moves at least 0.0001 vBTC/);
    expect(calls.map((c) => c.url).every((url) => url.includes('/btc/vbtc-v2/detail/v1/'))).toBe(true);
  });

  test('a move the rule allows goes on to prepare', async () => {
    const { calls } = installFetch({
      '/btc/vbtc-v2/detail/v1/': () => watched,
      '/btc/vbtc-v2/transfer/prepare/': () => ({ success: false }),
    });
    await expect(
      new VfxClient('testnet').transferVbtc({
        scIdentifier: 'v1',
        fromAddress: holder,
        toAddress: holder,
        amount: 0.0001,
        privateKey,
      }),
    ).rejects.toThrow(/transferVbtc:prepare failed/);
    expect(calls.map((c) => c.url.replace(/^.*\/api/, ''))).toEqual([
      '/btc/vbtc-v2/detail/v1/',
      '/btc/vbtc-v2/transfer/prepare/',
    ]);
  });

  test('mainnet, where the height is unset, is not checked', async () => {
    const mainnetKeys = new KeypairService(Network.Mainnet);
    const mainnetHolder = mainnetKeys.addressFromPrivate(privateKey);
    const { calls } = installFetch({ '/btc/vbtc-v2/transfer/prepare/': () => ({ success: false }) });
    await expect(
      new VfxClient('mainnet').transferVbtc({
        scIdentifier: 'v1',
        fromAddress: mainnetHolder,
        toAddress: mainnetHolder,
        amount: 0.00002,
        privateKey,
      }),
    ).rejects.toThrow(/transferVbtc:prepare failed/);
    expect(calls.some((c) => c.url.includes('/detail/'))).toBe(false);
  });
});
