import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Send, X } from 'lucide-react';

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  activeSceneId?: string | null;
  activePreset?: string;
}

const GITHUB_ISSUES_NEW_URL =
  'https://github.com/Spiruel/landsat-night-browser/issues/new';

// Optional opaque form relay endpoint (e.g. Formspree / FormSubmit hash / Web3Forms)
// Keeps recipient email 100% absent from source code, bundle, and browser network calls.
const RELAY_ENDPOINT = (import.meta.env.VITE_FEEDBACK_ENDPOINT as string | undefined)?.trim();

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  onClose,
  activeSceneId,
  activePreset,
}) => {
  const [category, setCategory] = useState<'bug' | 'feature' | 'geo' | 'general'>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSent(false);
    setSendError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const categoryLabels: Record<typeof category, string> = {
    bug: 'Bug Report',
    feature: 'Feature Request',
    geo: 'Georeferencing / Data',
    general: 'General Feedback',
  };

  const buildPayload = () => {
    const cleanSubject = subject.trim()
      ? `[${categoryLabels[category]}] ${subject.trim()}`
      : `[${categoryLabels[category]}] NightSight Feedback`;
    const parts: string[] = [];
    if (message.trim()) {
      parts.push(message.trim());
    }
    if (includeContext) {
      parts.push(
        [
          '--- Context ---',
          `URL: ${window.location.href}`,
          activeSceneId ? `Scene: ${activeSceneId}` : null,
          activePreset ? `Layer: ${activePreset}` : null,
          `Viewport: ${window.innerWidth}x${window.innerHeight}`,
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
    return {
      subject: cleanSubject,
      body: parts.join('\n\n'),
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { subject: s, body: b } = buildPayload();

    if (RELAY_ENDPOINT) {
      setSending(true);
      setSendError(null);
      try {
        const res = await fetch(RELAY_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            topic: categoryLabels[category],
            subject: s,
            message: b,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSent(true);
        setSubject('');
        setMessage('');
      } catch {
        setSendError('Direct delivery failed. You can submit via GitHub Issues or copy details below.');
      } finally {
        setSending(false);
      }
      return;
    }

    const issueUrl = `${GITHUB_ISSUES_NEW_URL}?title=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`;
    window.open(issueUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyDetails = async () => {
    const { subject: s, body: b } = buildPayload();
    try {
      await navigator.clipboard.writeText(`${s}\n\n${b}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send Feedback"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#eef2f6]">
            Send Feedback
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback"
            className="p-1 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3 overflow-y-auto text-xs">
          <p className="text-[12px] text-[#9aa7b8] leading-relaxed">
            {RELAY_ENDPOINT
              ? 'Report a bug, suggest a dataset or preset, or flag a georeferencing issue. Submitted directly without exposing any email address.'
              : 'Report a bug, suggest a dataset or preset, or flag a georeferencing issue. Submitting opens a pre-filled report on the NightSight GitHub tracker.'}
          </p>

          {sent ? (
            <div className="p-3 border-l-2 border-[#e59a24] bg-[#0c1016] text-[12.5px] text-[#eef2f6]">
              Feedback sent. Thank you.
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <label htmlFor="ns-fb-cat" className="block text-[11px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                  Topic
                </label>
                <select
                  id="ns-fb-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as typeof category)}
                  className="w-full bg-[#0c1016] border border-[#283240] rounded-[2px] px-2.5 py-2 text-[12px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
                >
                  <option value="general">General Feedback</option>
                  <option value="bug">Bug Report</option>
                  <option value="geo">Georeferencing / Data</option>
                  <option value="feature">Feature Request</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ns-fb-subj" className="block text-[11px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                  Subject
                </label>
                <input
                  id="ns-fb-subj"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary"
                  className="w-full bg-[#0c1016] border border-[#283240] rounded-[2px] px-2.5 py-2 text-[12px] text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ns-fb-msg" className="block text-[11px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                  Message
                </label>
                <textarea
                  id="ns-fb-msg"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe what you observed or would like improved…"
                  className="w-full bg-[#0c1016] border border-[#283240] rounded-[2px] px-2.5 py-2 text-[12px] text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24] resize-y"
                />
              </div>

              <label className="flex items-center gap-2 text-[11.5px] text-[#9aa7b8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeContext}
                  onChange={(e) => setIncludeContext(e.target.checked)}
                  className="accent-[#e59a24] cursor-pointer"
                />
                <span>Include current URL and active scene ID</span>
              </label>

              {sendError && (
                <p className="text-[11px] text-[#d9534f]">{sendError}</p>
              )}
            </>
          )}

          <div className="pt-2 border-t border-[#252f3d] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopyDetails()}
              className="px-3 py-1.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[12px] font-medium text-[#d6dce6] flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#e59a24]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Details'}</span>
            </button>
            {!sent && (
              <button
                type="submit"
                disabled={sending}
                className="px-3.5 py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-50 text-[12px] font-semibold text-[#0a0d12] flex items-center gap-1.5 cursor-pointer"
              >
                {RELAY_ENDPOINT ? (
                  <Send className="w-3.5 h-3.5" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5" />
                )}
                <span>
                  {sending
                    ? 'Sending…'
                    : RELAY_ENDPOINT
                      ? 'Send Feedback'
                      : 'Submit via GitHub'}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
