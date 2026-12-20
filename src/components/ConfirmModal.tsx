import { useEffect } from 'react';
import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close confirmation"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/45 hover:bg-bone hover:text-maroon disabled:opacity-40"
        >
          <X className="h-4 w-4" />
        </button>

        <span
          className={`grid h-11 w-11 place-items-center rounded-xl border ${
            destructive
              ? 'border-red-200 bg-red-50 text-red-600'
              : 'border-gold/30 bg-gold-soft text-[#7a5c11]'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </span>

        <h3
          id="confirm-modal-title"
          className="mt-4 font-heading text-lg font-extrabold tracking-tight text-ink"
        >
          {title}
        </h3>
        <p id="confirm-modal-desc" className="mt-1.5 text-[13.5px] leading-relaxed text-ink/60">
          {message}
        </p>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-ink/12 px-4 text-[13px] font-semibold text-ink/65 transition hover:border-maroon/35 hover:text-maroon disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold text-white transition disabled:opacity-60 ${
              destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-maroon hover:bg-maroon-deep'
            }`}
          >
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
