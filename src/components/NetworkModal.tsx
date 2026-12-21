import { useEffect, useState } from 'react';
import { Check, Copy, Wifi, X } from 'lucide-react';
import type { NetworkInfoResponse } from '../../shared/ludoTypes.ts';

interface NetworkModalProps {
  open: boolean;
  roomId: string | null;
  onClose: () => void;
}

export function NetworkModal({ open, roomId, onClose }: NetworkModalProps) {
  const [info, setInfo] = useState<NetworkInfoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfoResponse | null) => setInfo(data))
      .catch(() => setInfo(null))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    });
  };

  const originUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${roomId ? `?room=${roomId}` : ''}`
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lan-modal-title"
    >
      <div
        className="parchment-panel animate-modal-enter w-full max-w-lg rounded-2xl p-6 text-[#241913]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#241913]/12 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#16372a] text-[#ebba56]">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="lan-modal-title"
                className="text-xl font-bold tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Online & Same Wi-Fi Play
              </h2>
              <p className="text-xs text-[#695542]">
                One server supports both remote room codes and local LAN play.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close network info"
            className="rounded-lg p-1.5 text-[#5c4835] hover:bg-[#241913]/8 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm">
          {/* Invite link */}
          <div>
            <div className="mb-1.5 text-xs font-semibold text-[#5c4835]">
              {roomId ? `Share Link for Room ${roomId}` : 'Current App Link'}
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[#241913]/15 bg-white px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#241913]">
                {originUrl}
              </span>
              <button
                type="button"
                onClick={() => copyText('origin', originUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16372a] px-3 py-1.5 text-xs font-medium text-[#f6f1e6] hover:bg-[#1e4938] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'origin' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'origin' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Local IPv4 LAN addresses */}
          <div>
            <div className="mb-1.5 text-xs font-semibold text-[#5c4835]">
              Same Wi-Fi (LAN) Addresses
            </div>
            {loading ? (
              <div className="rounded-xl border border-[#241913]/10 bg-[#ece5d7] px-3 py-3 text-xs text-[#5c4835]">
                Checking local network interfaces...
              </div>
            ) : info && info.addresses.length > 0 ? (
              <div className="space-y-2">
                {info.addresses.map((addr) => {
                  const fullUrl = roomId ? `${addr.url}?room=${roomId}` : addr.url;
                  const key = `lan-${addr.ip}`;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#241913]/12 bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-semibold text-[#241913]">
                          {fullUrl}
                        </div>
                        <div className="text-[11px] text-[#6e5a44]">{addr.interfaceName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(key, fullUrl)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#241913]/20 px-2.5 py-1.5 text-xs font-medium text-[#241913] hover:bg-[#f2ece0] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedKey === key ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === key ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-[#241913]/10 bg-[#ece5d7] px-3 py-3 text-xs text-[#5c4835]">
                When running locally on a laptop or PC, this server binds to <span className="font-mono">0.0.0.0:{info?.port ?? 3000}</span> so phones on the same Wi-Fi can join via <span className="font-mono">http://&lt;LOCAL-IP&gt;:{info?.port ?? 3000}</span>.
              </div>
            )}
          </div>

          {/* Setup watch-outs */}
          <div className="rounded-xl bg-[#ebe4d4] px-4 py-3 text-xs leading-relaxed text-[#4f3d2c]">
            <p className="font-semibold text-[#241913]">Same Wi-Fi Watch-Outs</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Use your main router Wi-Fi rather than Guest Wi-Fi (guest networks isolate devices).</li>
              <li>Allow port <span className="font-mono tabular-nums">{info?.port ?? 3000}</span> in your OS firewall for local connections.</li>
              <li>For split cloud hosting, set <span className="font-mono">VITE_SOCKET_URL</span> on the frontend to your backend HTTPS/WSS URL.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
