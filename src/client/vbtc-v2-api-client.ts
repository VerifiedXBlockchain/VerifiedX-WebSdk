import { Network } from '../constants';
import { PaginatedResponse, VbtcTransfer, VbtcV2ReadOptions, VbtcV2Token, VbtcWithdrawalRequest } from '../types';
import { BaseApiClient, VfxApiError } from './base-api-client';

export interface CeremonyPrepareResponse {
  success: boolean;
  ceremony_id: string;
  session_id: string;
  messages_to_sign: {
    start_message: string;
    start_timestamp: number;
    share_distribution_message: string;
    share_distribution_timestamp: number;
  };
  /**
   * Every text the owner signs for this ceremony: its own session first, then
   * each rerun session, in the node's order. Absent from a Spyglass that
   * predates it, which serves only `messages_to_sign`.
   */
  sessions?: CeremonySession[];
  validator_count: number;
  threshold: number;
}

/** One ceremony session's texts to sign, each under the key its signature goes back with. */
export interface CeremonySession {
  session_id: string;
  messages: Array<{ key: string; message: string; timestamp?: number }>;
}

/** One ceremony session's signatures, one per text of the prepared session, by key. */
export interface CeremonySessionSignatures {
  session_id: string;
  signatures: Array<{ key: string; signature: string; timestamp?: number }>;
}

export interface CeremonyStatusResponse {
  success: boolean;
  status: string;
  progress?: number;
  message?: string;
}

export interface PreparedTransactionResponse {
  success: boolean;
  Hash: string;
  Fee?: number;
  SmartContractUID?: string;
  DepositAddress?: string;
  [key: string]: unknown;
}

export interface SentTransactionResponse {
  success: boolean;
  Hash: string;
  [key: string]: unknown;
}

/** One per transaction input; the Message strings must be signed verbatim. */
export interface WithdrawStartMessage {
  InputIndex: number;
  SessionId: string;
  Message: string;
  Timestamp: number;
}

/** Informational: which vault UTXOs the withdrawal transaction will spend. */
export interface WithdrawSelectedOutpoint {
  TxId: string;
  Vout: number;
}

export interface WithdrawCompletePrepareResponse {
  success: boolean;
  SessionId: string;
  StartMessage: string;
  StartTimestamp: number;
  ShareDistributionMessage: string;
  ShareDistributionTimestamp: number;
  Amount: number;
  BTCDestination: string;
  FeeRate: number;
  /**
   * Multi-input fields (nodes running the caster upgrade; absent before).
   * StartMessages[0] is byte-identical to the top-level StartMessage /
   * SessionId, so single-input flows are unchanged. SelectedOutpoints can be
   * an empty array when the node could not probe the transaction — that is
   * not an error.
   */
  InputCount?: number;
  StartMessages?: WithdrawStartMessage[];
  SelectedOutpoints?: WithdrawSelectedOutpoint[];
}

export interface WithdrawCompleteExecuteResponse {
  success: boolean;
  job_id: string;
}

export interface WithdrawValidatorFailure {
  validator_address: string | null;
  http_status: number | null;
  message: string | null;
}

export type WithdrawCompleteStatusResponse =
  | { success: true; status: 'pending' }
  | {
      success: true;
      status: 'complete';
      signed_btc_tx_hex: string;
      sc_identifier: string;
      withdrawal_request_hash: string;
    }
  | {
      success: false;
      status: 'failed';
      message: string;
      /**
       * Structured diagnostics, null/absent unless the failure came from an
       * actual FROST ceremony (pre-ceremony failures carry only message).
       * retryable === true means transient: wait ~60s (validator cooldown),
       * then run a full fresh prepare → sign → execute cycle — session ids
       * are never reusable across attempts.
       */
      failure_code?: string | null;
      retryable?: boolean | null;
      session_id?: string | null;
      input_index?: number | null;
      validator_failures?: WithdrawValidatorFailure[] | null;
    };

export interface BroadcastResponse {
  success: boolean;
  txid: string;
}

interface SignedSendBody {
  hash: string;
  signature: string;
  public_key: string;
  [key: string]: unknown;
}

/** Query parameters for a vBTC V2 read; none unless a view is asked for, so the default request is unchanged. */
function viewParams(opts: VbtcV2ReadOptions): Record<string, unknown> | undefined {
  return opts.view ? { view: opts.view } : undefined;
}

export class VbtcV2ApiClient extends BaseApiClient {
  constructor(network: Network, options: { baseUrl?: string; timeoutMs?: number } = {}) {
    super({ basePath: '/btc', network, ...options });
  }

  // Reads

  async listAllTokens(opts: VbtcV2ReadOptions = {}): Promise<VbtcV2Token[]> {
    const response: PaginatedResponse<VbtcV2Token> | { results: VbtcV2Token[] } = await this.makeJsonRequest(
      '/vbtc-v2/',
      'GET',
      viewParams(opts),
    );
    return response?.results ?? [];
  }

  /**
   * One page of every vBTC V2 token, in the wallet shape. Spyglass pages
   * only with `view=wallet`; an older Spyglass ignores the page and sends
   * every token, which comes back as a single page.
   */
  async listTokensPage(opts: { page?: number; limit?: number } = {}): Promise<PaginatedResponse<VbtcV2Token>> {
    const response: Partial<PaginatedResponse<VbtcV2Token>> & { results?: VbtcV2Token[] } = await this.makeJsonRequest(
      '/vbtc-v2/',
      'GET',
      {
        view: 'wallet',
        ...(opts.page !== undefined && { page: opts.page }),
        ...(opts.limit !== undefined && { limit: opts.limit }),
      },
    );
    const results = response?.results ?? [];
    if (typeof response?.count === 'number') {
      return response as PaginatedResponse<VbtcV2Token>;
    }
    return { count: results.length, page: 1, num_pages: 1, results } as PaginatedResponse<VbtcV2Token>;
  }

  async getTokensForAddress(address: string, opts: VbtcV2ReadOptions = {}): Promise<VbtcV2Token[]> {
    const response: { results: VbtcV2Token[] } = await this.makeJsonRequest(
      `/vbtc-v2/${address}/`,
      'GET',
      viewParams(opts),
    );
    return response?.results ?? [];
  }

  async getTokenDetail(scIdentifier: string, opts: VbtcV2ReadOptions = {}): Promise<VbtcV2Token> {
    return this.makeJsonRequest(`/vbtc-v2/detail/${scIdentifier}/`, 'GET', viewParams(opts));
  }

  async getTransfers(scIdentifier: string): Promise<VbtcTransfer[]> {
    const response: { results: VbtcTransfer[] } = await this.makeJsonRequest(`/vbtc-v2/transfers/${scIdentifier}/`);
    return response?.results ?? [];
  }

  /**
   * Ask the vBTC node to push a vault contract's media to a beacon for
   * `toAddress`, signed by the owner over the contract id. Resolves to the
   * beacon locator, or null when the node did not give one.
   */
  async beaconUpload(scIdentifier: string, toAddress: string, signature: string): Promise<string | null> {
    const response = await this.makeJsonRequest(
      `/vbtc-v2/beacon-upload/${encodeURIComponent(scIdentifier)}/${encodeURIComponent(toAddress)}/${encodeURIComponent(
        signature,
      )}/`,
    );
    const locator = response?.success === true && typeof response.locator === 'string' ? response.locator.trim() : '';
    return locator === '' ? null : locator;
  }

  /** The Type 18 Data that moves a vault's ownership to `toAddress` (Core GetVBTCOwnershipTransferData). */
  async getOwnershipTransferData(
    scIdentifier: string,
    toAddress: string,
    locator: string,
  ): Promise<Array<Record<string, unknown>>> {
    const response = await this.makeJsonRequest(
      `/vbtc-v2/ownership-transfer/${encodeURIComponent(scIdentifier)}/${encodeURIComponent(
        toAddress,
      )}/${encodeURIComponent(locator)}/`,
    );
    if (response?.success !== true || !Array.isArray(response.tx_data)) {
      throw new Error(`Unexpected ownership-transfer result: ${JSON.stringify(response)}`);
    }
    return response.tx_data;
  }

  async getWithdrawals(scIdentifier: string): Promise<VbtcWithdrawalRequest[]> {
    const response: { results: VbtcWithdrawalRequest[] } = await this.makeJsonRequest(
      `/vbtc-v2/withdrawals/${scIdentifier}/`,
    );
    return response?.results ?? [];
  }

  // Ceremony

  async prepareCeremony(ownerAddress: string): Promise<CeremonyPrepareResponse> {
    return this.makeJsonRequest('/vbtc-v2/ceremony/prepare/', 'POST', { owner_address: ownerAddress });
  }

  async executeCeremony(body: {
    ceremony_id: string;
    session_id: string;
    owner_address: string;
    start_signature: string;
    start_timestamp: number;
    share_distribution_signature: string;
    share_distribution_timestamp: number;
    /** Every prepared session, signed; the node takes these in place of the four fields above. */
    sessions?: CeremonySessionSignatures[];
  }): Promise<{ success: boolean }> {
    return this.makeJsonRequest('/vbtc-v2/ceremony/execute/', 'POST', body);
  }

  async getCeremonyStatus(ceremonyId: string): Promise<CeremonyStatusResponse> {
    return this.makeJsonRequest(`/vbtc-v2/ceremony/${ceremonyId}/`);
  }

  // Create

  async prepareCreate(body: {
    owner_address: string;
    name: string;
    description: string;
    ticker: string;
    ceremony_id: string;
    timestamp: number;
    unique_id: string;
    owner_signature: string;
  }): Promise<PreparedTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/create/prepare/', 'POST', body);
  }

  async sendCreate(body: SignedSendBody): Promise<SentTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/create/send/', 'POST', body);
  }

  // Transfer

  async prepareTransfer(body: {
    sc_identifier: string;
    from_address: string;
    to_address: string;
    amount: number;
  }): Promise<PreparedTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/transfer/prepare/', 'POST', body);
  }

  async sendTransfer(body: SignedSendBody): Promise<SentTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/transfer/send/', 'POST', body);
  }

  // Withdraw request (step 1)

  async prepareWithdrawRequest(body: {
    sc_identifier: string;
    requestor_address: string;
    btc_address: string;
    amount: number;
    fee_rate: number;
  }): Promise<PreparedTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/request/prepare/', 'POST', body);
  }

  async sendWithdrawRequest(body: SignedSendBody): Promise<SentTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/request/send/', 'POST', body);
  }

  // Withdraw complete (FROST) (step 2 + 3)

  async prepareWithdrawComplete(body: {
    sc_identifier: string;
    withdrawal_request_hash: string;
    owner_address: string;
  }): Promise<WithdrawCompletePrepareResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/complete/prepare/', 'POST', body);
  }

  /**
   * The node's answer to PrepareCompleteWithdrawalRaw whatever its status. For
   * a vault the chain watches it is the withdrawal's state (`Attested: true`),
   * which Spyglass returns with HTTP 500 under `raw` when the node's `Success`
   * is false (closed, or not mined yet), so a 500 with a JSON body is read as
   * data. Any other failure throws.
   */
  async getWithdrawCompleteAnswer(body: {
    sc_identifier: string;
    withdrawal_request_hash: string;
    owner_address: string;
  }): Promise<Record<string, unknown>> {
    try {
      return await this.makeJsonRequest('/vbtc-v2/withdraw/complete/prepare/', 'POST', body);
    } catch (error) {
      if (error instanceof VfxApiError && error.status === 500 && error.body) {
        try {
          return JSON.parse(error.body);
        } catch {
          throw error;
        }
      }
      throw error;
    }
  }

  async executeWithdrawComplete(body: {
    sc_identifier: string;
    withdrawal_request_hash: string;
    owner_address: string;
    session_id: string;
    start_signature: string;
    start_timestamp: number;
    share_distribution_signature: string;
    share_distribution_timestamp: number;
    amount: number;
    btc_destination: string;
    fee_rate: number;
    /**
     * Multi-input only: one entry per StartMessages[k] with InputIndex >= 1.
     * Input 0's signature always travels in start_signature — the node
     * requires it there and ignores index-0 entries here. Omit entirely for
     * single-input withdrawals.
     */
    start_signatures?: { input_index: number; signature: string }[];
  }): Promise<WithdrawCompleteExecuteResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/complete/execute/', 'POST', body);
  }

  async getWithdrawCompleteStatus(jobId: string): Promise<WithdrawCompleteStatusResponse> {
    return this.makeJsonRequest(`/vbtc-v2/withdraw/complete/status/${jobId}/`);
  }

  // Withdraw completion TX (step 4)

  async prepareWithdrawCompleteTx(body: {
    sc_identifier: string;
    from_address: string;
    withdrawal_request_hash: string;
    btc_transaction_hash: string;
    amount: number;
    btc_destination: string;
  }): Promise<PreparedTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/complete/tx/prepare/', 'POST', body);
  }

  async sendWithdrawCompleteTx(body: SignedSendBody): Promise<SentTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/complete/tx/send/', 'POST', body);
  }

  // Withdraw cancel

  async prepareWithdrawCancel(body: {
    sc_identifier: string;
    owner_address: string;
    withdrawal_request_hash: string;
  }): Promise<PreparedTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/cancel/prepare/', 'POST', body);
  }

  async sendWithdrawCancel(body: SignedSendBody): Promise<SentTransactionResponse> {
    return this.makeJsonRequest('/vbtc-v2/withdraw/cancel/send/', 'POST', body);
  }

  // Broadcast (BTC tx)

  async broadcastBtc(rawTxHex: string): Promise<BroadcastResponse> {
    return this.makeJsonRequest('/broadcast/', 'POST', { raw_tx_hex: rawTxHex });
  }
}
