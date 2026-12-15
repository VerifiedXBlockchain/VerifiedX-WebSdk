import type { CeremonyPrepareResponse, CeremonySession } from '../client/vbtc-v2-api-client';

/**
 * The sessions a node offers: one per pre-signed attempt. A ceremony the owner delegates to a coordinator key gets
 * FrostMPCService.MaxDelegatedDkgAttempts = 32 of them (Core 044e4ef6); one signed by the owner alone gets 6. The
 * bound is twice that, room to grow, and still refuses an answer that would make the owner sign without end.
 */
const MAX_CEREMONY_SESSIONS = 64;
const MAX_CEREMONY_TEXTS = 8;

/**
 * Every text the owner signs to start a vault's key ceremony, by session:
 * the ceremony's own session first, then each rerun session, in the order
 * the prepare response gave them. A Spyglass that predates `sessions` gives
 * only `messages_to_sign`, which is the ceremony's own session with its
 * start and share distribution texts.
 *
 * Every session must carry a `start` and a `share_distribution` text (the
 * node needs both), and the first must be the response's own session with
 * the texts of `messages_to_sign`, since those still go back in the fields
 * older nodes read. Throws when the response breaks any of that.
 */
export function ceremonySessionsToSign(prep: CeremonyPrepareResponse): CeremonySession[] {
  const legacy = prep.messages_to_sign;
  if (prep.sessions === undefined || prep.sessions === null) {
    return [
      {
        session_id: prep.session_id,
        messages: [
          { key: 'start', message: legacy.start_message, timestamp: legacy.start_timestamp },
          {
            key: 'share_distribution',
            message: legacy.share_distribution_message,
            timestamp: legacy.share_distribution_timestamp,
          },
        ],
      },
    ];
  }

  const sessions = prep.sessions;
  if (!Array.isArray(sessions) || sessions.length === 0 || sessions.length > MAX_CEREMONY_SESSIONS) {
    throw new Error(`Ceremony prepare returned ${Array.isArray(sessions) ? sessions.length : 'no'} sessions`);
  }
  const seen = new Set<string>();
  for (const session of sessions) {
    if (typeof session?.session_id !== 'string' || session.session_id === '' || seen.has(session.session_id)) {
      throw new Error('Ceremony prepare returned a session without a distinct session_id');
    }
    seen.add(session.session_id);
    const messages = session.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_CEREMONY_TEXTS) {
      throw new Error(`Ceremony session ${session.session_id} has no texts to sign`);
    }
    const keys = new Set<string>();
    for (const text of messages) {
      if (typeof text?.key !== 'string' || text.key === '' || keys.has(text.key)) {
        throw new Error(`Ceremony session ${session.session_id} has a text without a distinct key`);
      }
      if (typeof text.message !== 'string' || text.message === '') {
        throw new Error(`Ceremony session ${session.session_id} has an empty ${text.key} text`);
      }
      if (text.timestamp !== undefined && !Number.isSafeInteger(text.timestamp)) {
        throw new Error(`Ceremony session ${session.session_id} has a ${text.key} time that is not an integer`);
      }
      keys.add(text.key);
    }
    if (!keys.has('start') || !keys.has('share_distribution')) {
      throw new Error(`Ceremony session ${session.session_id} lacks its start or share distribution text`);
    }
  }

  const own = sessions[0];
  const text = (key: string) => {
    const found = own.messages.find((m) => m.key === key);
    if (!found) throw new Error(`Ceremony session ${own.session_id} lacks its ${key} text`);
    return found;
  };
  if (
    own.session_id !== prep.session_id ||
    text('start').message !== legacy.start_message ||
    text('start').timestamp !== legacy.start_timestamp ||
    text('share_distribution').message !== legacy.share_distribution_message ||
    text('share_distribution').timestamp !== legacy.share_distribution_timestamp
  ) {
    throw new Error('Ceremony prepare sessions do not match its messages_to_sign');
  }
  return sessions;
}

/** A session's start time, which a signer is shown for a text that carries no time of its own. */
export function sessionStartTime(session: CeremonySession): number {
  return session.messages.find((m) => m.key === 'start')?.timestamp ?? 0;
}
