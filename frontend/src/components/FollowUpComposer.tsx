import React from 'react';
import { Send, Sparkles } from 'lucide-react';

interface FollowUpComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void | Promise<void>;
  loading?: boolean;
  error?: string | null;
}

export function FollowUpComposer({
  value,
  onChange,
  onSend,
  loading = false,
  error = null,
}: FollowUpComposerProps) {
  const canSend = value.trim().length > 0 && !loading;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (canSend) void onSend();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canSend) {
      e.preventDefault();
      void onSend();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 rounded-xl border border-gray-700/80 bg-gradient-to-b from-gray-800/90 to-gray-900/90 p-3 shadow-lg shadow-black/20"
    >
      <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-gray-400">
        <Sparkles className="h-3.5 w-3.5 text-blue-400" />
        <span>Refine your project</span>
      </div>

      {error && (
        <div className="mb-2 rounded-lg border border-red-500/30 bg-red-950/50 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="flex gap-2">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          rows={3}
          placeholder="e.g. Add a dark mode toggle, make the header sticky…"
          className="min-h-[4.5rem] flex-1 resize-none rounded-lg border border-gray-600/80 bg-gray-950/80 px-3 py-2.5 text-sm text-gray-100 placeholder-gray-500 shadow-inner transition focus:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!canSend}
          className="flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg bg-gradient-to-b from-blue-500 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:from-blue-400 hover:to-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-gray-900 disabled:cursor-not-allowed disabled:from-gray-600 disabled:to-gray-700 disabled:text-gray-400 disabled:shadow-none"
        >
          {loading ? (
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          ) : (
            <Send className="h-5 w-5" />
          )}
          <span className="text-xs">{loading ? '…' : 'Send'}</span>
        </button>
      </div>
      <p className="mt-2 text-center text-[10px] text-gray-500">
        Ctrl+Enter to send
      </p>
    </form>
  );
}
