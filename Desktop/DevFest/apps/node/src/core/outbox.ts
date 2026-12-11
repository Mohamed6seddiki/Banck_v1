/**
 * Ports and adapters for consensus and peer transport (ADR-005).
 * Phase 1 uses LocalConsensus and a no-op PeerTransport. Stage 2 swaps in
 * Raft/etcd and encrypted payload transport without touching departments.
 */
import type { ChainId, ShareClass } from '@hospital/shared';

/** Receipt returned by a consensus proposal. */
export interface ConsensusReceipt {
  entryId: string;
  status: 'LOCAL' | 'PENDING' | 'CONFIRMED';
  commitIndex: number | null;
}

/**
 * ConsensusPort — commits SHARE entries. Phase 1: LocalConsensus commits
 * locally with status = LOCAL (no network).
 */
export interface ConsensusPort {
  propose(entry: {
    entryId: string;
    chainId: ChainId;
    shareClass: ShareClass;
  }): ConsensusReceipt;
}

/** LocalConsensus — single-node, no network. Commits as LOCAL. */
export class LocalConsensus implements ConsensusPort {
  propose(entry: { entryId: string; chainId: ChainId; shareClass: ShareClass }): ConsensusReceipt {
    // Single node: SHAREABLE entries stay LOCAL until a network exists.
    return { entryId: entry.entryId, status: 'LOCAL', commitIndex: null };
  }
}

/** Envelope sent point-to-point to a peer (Stage 1+). */
export interface PeerEnvelope {
  entryId: string;
  ciphertext: Buffer;
  wrappedKeysJson: string;
}

/**
 * PeerTransportPort — sends/receives envelopes. Phase 1: no-op (loopback).
 */
export interface PeerTransportPort {
  send(peerId: string, envelope: PeerEnvelope): Promise<void>;
  receive(handler: (envelope: PeerEnvelope) => void): void;
}

/** NoopPeerTransport — discards sends, never receives. */
export class NoopPeerTransport implements PeerTransportPort {
  async send(_peerId: string, _envelope: PeerEnvelope): Promise<void> {
    // No-op in Phase 1.
  }
  receive(_handler: (envelope: PeerEnvelope) => void): void {
    // No-op in Phase 1.
  }
}
