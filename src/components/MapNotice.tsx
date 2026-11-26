import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import {
  checkProxyHealth,
  DEBUG_PARAM,
  DEBUG_PROXY_BLOCKED_VALUE,
  PROXY_HOST,
  SIMULATE_PROXY_BLOCKED,
  useProxyState,
} from '../services/proxyHealth';

interface MapNoticeProps {
  /** Last imagery load error, shown on the map so it isn't missed in the sidebar. */
  renderError: string | null;
  onDismissRenderError: () => void;
}

/**
 * Map-level notice for problems that otherwise look like "nothing happens":
 * a blocked data proxy, or an imagery load failure.
 */
export const MapNotice: React.FC<MapNoticeProps> = ({
  renderError,
  onDismissRenderError,
}) => {
  const proxyState = useProxyState();
  const [proxyDismissed, setProxyDismissed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    void checkProxyHealth();
  }, []);

  useEffect(() => {
    if (proxyState === 'ok') setProxyDismissed(false);
  }, [proxyState]);

  const handleRetry = async () => {
    setRetrying(true);
    const next = await checkProxyHealth(true);
    setRetrying(false);
    if (next === 'ok') window.location.reload();
  };

  const showProxy = proxyState === 'unreachable' && !proxyDismissed;
  const showRender = !showProxy && Boolean(renderError);
  if (!showProxy && !showRender) return null;

  return (
    <div
      role="alert"
      className="absolute bottom-12 left-3 z-40 w-[min(520px,calc(100%-24px))] p-3 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/60 text-[#f3b3b1] text-[12px] shadow-[0_2px_12px_rgba(0,0,0,0.6)] flex items-start gap-2.5"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d9534f]" />
      <div className="flex-1 min-w-0 leading-snug space-y-1.5">
        {showProxy ? (
          <>
            <p className="font-semibold text-[#fbd3d1]">
              Can't reach the NightSight data proxy
            </p>
            {SIMULATE_PROXY_BLOCKED && (
              <p className="font-mono text-[11px] text-[#e59a24]">
                Simulated via ?{DEBUG_PARAM}={DEBUG_PROXY_BLOCKED_VALUE}
              </p>
            )}
            <p>
              Your browser couldn't connect to{' '}
              <span className="font-mono break-all">{PROXY_HOST}</span>, which
              streams Landsat data from USGS. This is usually a workplace,
              university or VPN web filter, or a browser privacy extension,
              blocking those domains.
            </p>
            <p>
              Curated Highlights still load: full resolution around each
              highlight, preview resolution elsewhere. Live search and other
              scenes need the proxy: try another network
              (e.g. a phone hotspot), turn off your VPN, or allow those domains
              in your blocker.
            </p>
            <button
              type="button"
              onClick={() => void handleRetry()}
              disabled={retrying}
              className="mt-0.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-[2px] border border-[#d9534f]/60 text-[#fbd3d1] hover:bg-[#3a1d20] disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Checking…' : 'Retry connection'}
            </button>
          </>
        ) : (
          <>
            <p className="font-semibold text-[#fbd3d1]">Imagery failed to load</p>
            <p className="break-words">{renderError}</p>
          </>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() =>
          showProxy ? setProxyDismissed(true) : onDismissRenderError()
        }
        className="shrink-0 p-0.5 text-[#f3b3b1] hover:text-white"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
