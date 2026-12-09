import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  recordWalletTransactionInFirestore,
  updateWalletAddressInFirestore,
} from '../firebase';
import type { WalletState, WalletTransaction, WalletTxAttachment } from '../types';

interface GramWalletModalProps {
  open: boolean;
  wallet: WalletState;
  activeChatTitle?: string;
  getIdToken: () => Promise<string | null>;
  onClose: () => void;
  onWalletUpdated: (nextWallet: WalletState) => void;
  onShareTxToChat?: (tx: WalletTxAttachment) => Promise<void>;
}

interface BocVerifyResult {
  validCellBoc: boolean;
  byteLength: number;
  magicMatched: boolean;
  bodyHash: string;
  note: string;
}

const SAMPLE_BOC = 'te6cckEBAQEADgAAGAAAAABibGFjawAAANsA';

export const GramWalletModal: React.FC<GramWalletModalProps> = ({
  open,
  wallet,
  activeChatTitle,
  getIdToken,
  onClose,
  onWalletUpdated,
  onShareTxToChat,
}) => {
  const [tab, setTab] = useState<'wallet' | 'send' | 'boc'>('wallet');
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [addressDraft, setAddressDraft] = useState(wallet.address);
  const [savingAddress, setSavingAddress] = useState(false);

  // Send state
  const [toAddress, setToAddress] = useState('');
  const [amountTon, setAmountTon] = useState('1.5');
  const [comment, setComment] = useState('');
  const [shareInChat, setShareInChat] = useState(true);
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);

  // BoC verifier state
  const [bocInput, setBocInput] = useState(SAMPLE_BOC);
  const [bocResult, setBocResult] = useState<BocVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  if (!open) return null;

  const copyAddress = async () => {
    if (!wallet.address) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setSavingAddress(true);
    try {
      await updateWalletAddressInFirestore(auth.currentUser.uid, addressDraft, wallet.network);
      onWalletUpdated({ ...wallet, address: addressDraft.trim() });
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendError('');
    setSending(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/wallet/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          toAddress,
          amountTon: Number(amountTon),
          currentBalanceTon: wallet.balanceTon,
          comment,
        }),
      });
      const data = (await res.json()) as {
        nextBalanceTon?: number;
        transaction?: WalletTransaction;
        error?: string;
      };
      if (!res.ok || !data.transaction || typeof data.nextBalanceTon !== 'number') {
        setSendError(data.error || 'Transfer failed');
        return;
      }
      if (auth.currentUser) {
        await recordWalletTransactionInFirestore(
          auth.currentUser.uid,
          data.nextBalanceTon,
          data.transaction
        );
      }
      onWalletUpdated({
        ...wallet,
        balanceTon: data.nextBalanceTon,
        transactions: [data.transaction, ...wallet.transactions],
      });
      if (shareInChat && onShareTxToChat) {
        await onShareTxToChat({
          amountTon: String(data.transaction.amountTon),
          toAddress,
          bodyHash: data.transaction.bodyHash,
          comment: data.transaction.comment,
        });
      }
      setToAddress('');
      setComment('');
      setTab('wallet');
    } catch {
      setSendError('Network error while broadcasting transfer');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyBoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/wallet/verify-boc', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ boc: bocInput }),
      });
      const data: BocVerifyResult = await res.json();
      setBocResult(data);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Gram Wallet</h2>
              <p className="text-xs text-slate-400">
                TON Connect &amp; BoC Body Hash Tool · {wallet.network}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gram Wallet"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex gap-1 rounded-lg bg-[#0A0D12] p-1">
          {(
            [
              { id: 'wallet', label: 'Overview' },
              { id: 'send', label: 'Send TON' },
              { id: 'boc', label: 'BoC Verifier' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === item.id
                  ? 'bg-[#1D2430] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'wallet' && (
          <div className="mt-5 space-y-5">
            <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4">
              <div className="text-xs text-slate-400">Available Balance</div>
              <div className="mt-1 flex items-baseline gap-2 font-mono text-3xl font-semibold text-white">
                <span>{wallet.balanceTon.toFixed(2)}</span>
                <span className="text-base font-medium text-[#2AABEE]">TON</span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                {wallet.address ? (
                  <>
                    <code className="truncate font-mono text-xs text-slate-400">
                      {wallet.address}
                    </code>
                    <button
                      type="button"
                      onClick={copyAddress}
                      className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white"
                    >
                      {copiedAddr ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <form onSubmit={handleSaveAddress} className="flex w-full items-center gap-2">
                    <input
                      type="text"
                      value={addressDraft}
                      onChange={(e) => setAddressDraft(e.target.value)}
                      placeholder="Link your TON address (UQ...)"
                      className="flex-1 rounded border border-white/10 bg-[#050608] px-2.5 py-1 font-mono text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingAddress || !addressDraft.trim()}
                      className="shrink-0 rounded bg-[#2AABEE] px-2.5 py-1 text-xs font-semibold text-[#061018] disabled:opacity-50"
                    >
                      Save
                    </button>
                  </form>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-400">Recent Transfers</h3>
              <div className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
                {wallet.transactions.length === 0 ? (
                  <p className="rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-4 text-center text-xs text-slate-500">
                    No transactions recorded yet.
                  </p>
                ) : (
                  wallet.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            tx.direction === 'in'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-sky-500/15 text-sky-400'
                          }`}
                        >
                          {tx.direction === 'in' ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-white">
                            {tx.comment}
                          </div>
                          <div className="truncate font-mono text-xs text-slate-400">
                            {tx.counterparty} · {tx.timestamp}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`shrink-0 font-mono text-sm font-semibold ${
                          tx.direction === 'in' ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {tx.direction === 'in' ? '+' : '-'}
                        {tx.amountTon.toFixed(2)} TON
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'send' && (
          <form onSubmit={handleSend} className="mt-5 space-y-4">
            <div>
              <label htmlFor="ton-addr" className="block text-xs font-medium text-slate-400">
                Recipient TON Address
              </label>
              <input
                id="ton-addr"
                type="text"
                value={toAddress}
                onChange={(e) => setToAddress(e.target.value)}
                placeholder="UQCx2P..."
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ton-amt" className="block text-xs font-medium text-slate-400">
                  Amount (TON)
                </label>
                <input
                  id="ton-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountTon}
                  onChange={(e) => setAmountTon(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white focus:border-[#2AABEE] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ton-note" className="block text-xs font-medium text-slate-400">
                  Comment (optional)
                </label>
                <input
                  id="ton-note"
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Invoice or tip"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                />
              </div>
            </div>

            {activeChatTitle && onShareTxToChat && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={shareInChat}
                  onChange={(e) => setShareInChat(e.target.checked)}
                  className="h-4 w-4 accent-[#2AABEE]"
                />
                <span>Post transfer receipt to {activeChatTitle}</span>
              </label>
            )}

            {sendError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {sendError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTab('wallet')}
                className="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/10"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={sending || !toAddress.trim()}
                className="rounded-lg bg-[#2AABEE] px-4 py-2 text-sm font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
              >
                {sending ? 'Sending...' : 'Send TON'}
              </button>
            </div>
          </form>
        )}

        {tab === 'boc' && (
          <form onSubmit={handleVerifyBoc} className="mt-5 space-y-4">
            <p className="text-xs leading-relaxed text-slate-400">
              Validates a base64 Bag-of-Cells (BoC) envelope and computes the inner message body
              SHA-256 hash used by MTProto transaction matching.
            </p>
            <div>
              <label htmlFor="boc-b64" className="block text-xs font-medium text-slate-400">
                Base64 BoC Payload
              </label>
              <textarea
                id="boc-b64"
                rows={3}
                value={bocInput}
                onChange={(e) => setBocInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 font-mono text-xs text-white focus:border-[#2AABEE] focus:outline-none"
              />
            </div>

            {bocResult && (
              <div className="space-y-2 rounded-lg border border-white/10 bg-[#0A0D12] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium text-white">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        bocResult.validCellBoc ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    />
                    {bocResult.validCellBoc ? 'Valid Cell BoC' : 'Invalid BoC'}
                  </span>
                  <span className="font-mono text-slate-400">{bocResult.byteLength} bytes</span>
                </div>
                <p className="text-slate-400">{bocResult.note}</p>
                {bocResult.bodyHash && (
                  <div className="border-t border-white/10 pt-2">
                    <div className="text-slate-400">Message Body Hash (SHA-256)</div>
                    <code className="mt-1 block break-all font-mono text-[11px] text-[#7DD3FC]">
                      {bocResult.bodyHash}
                    </code>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={verifying}
                className="rounded-lg bg-[#2AABEE] px-4 py-2 text-sm font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
              >
                {verifying ? 'Verifying...' : 'Verify & Hash BoC'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
