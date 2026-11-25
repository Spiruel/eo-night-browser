import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_ROWS: { keys: string[]; action: string }[] = [
  { keys: ['Space'], action: 'Hold to temporarily peek at the underlying basemap' },
  { keys: ['←', '→'], action: 'Step to the previous or next available Landsat pass' },
  { keys: ['C'], action: 'Toggle Split / Opacity Compare mode' },
  { keys: ['?'], action: 'Open or close this Keyboard Shortcuts cheat sheet' },
  { keys: ['Esc'], action: 'Cancel AOI drawing, Measure, or POI Pin mode, or close modals' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden text-[#eef2f6]"
      >
        <div className="px-4 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#e59a24]" />
            <h2 className="text-[13.5px] font-semibold">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close keyboard shortcuts"
            className="p-1 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 divide-y divide-[#1c2430] text-[12px]">
          {SHORTCUT_ROWS.map((row) => (
            <div
              key={row.action}
              className="py-2.5 flex items-center justify-between gap-4"
            >
              <span className="text-[#c5d0de] leading-snug">{row.action}</span>
              <div className="flex items-center gap-1 shrink-0">
                {row.keys.map((k) => (
                  <kbd
                    key={k}
                    className="min-w-[26px] h-6 px-1.5 inline-flex items-center justify-center rounded-[2px] bg-[#0c1016] border border-[#2b3646] font-mono text-[11px] font-semibold text-[#e59a24]"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-4 py-2.5 bg-[#0c1016] border-t border-[#252f3d] flex items-center justify-between text-[11px] text-[#8c9aad]">
          <span>Shortcuts pause while typing in inputs.</span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#2b3646] text-[#eef2f6] font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
