import type { WebContainer } from '@webcontainer/api';
import React, { useEffect, useRef, useState } from 'react';
import type { FileItem } from '../types';
import { createMountStructure } from '../lib/createMountStructure';
import { Terminal, Loader2, RefreshCw } from 'lucide-react';

interface PreviewFrameProps {
  files: FileItem[];
  webContainer?: WebContainer;
  /** When false, we do not start `npm install` / dev server (user is on the Code tab). */
  active: boolean;
  /** Incremented after each successful `webcontainer.mount()` in Builder. */
  vfsEpoch: number;
}

export function PreviewFrame({ files, webContainer, active, vfsEpoch }: PreviewFrameProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string>('Initializing WebContainer...');
  const [logs, setLogs] = useState<string[]>([]);
  const [showTerminal, setShowTerminal] = useState<boolean>(false);
  const bootstrapped = useRef(false);
  const previewReadyRef = useRef(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const appendLog = (data: string) => {
    setLogs((prev) => {
      const updated = [...prev, data];
      return updated.slice(-200); // Keep last 200 log lines
    });
  };

  useEffect(() => {
    if (showTerminal && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, showTerminal]);

  useEffect(() => {
    if (!active || !webContainer || vfsEpoch === 0) return;
    if (filesRef.current.length === 0) return;
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    previewReadyRef.current = false;

    let cancelled = false;
    let offServerReady: (() => void) | undefined;

    void (async () => {
      try {
        setError(null);
        setStatusText('Mounting files to virtual filesystem...');
        appendLog('> Mounting files to virtual filesystem...\n');

        await webContainer.mount(createMountStructure(filesRef.current));

        offServerReady = webContainer.on('server-ready', (_port, previewUrl) => {
          if (!cancelled) {
            previewReadyRef.current = true;
            setUrl(previewUrl);
            setStatusText('Preview Ready');
            appendLog(`> Dev server ready at ${previewUrl}\n`);
          }
        });

        setStatusText('Installing dependencies (npm install)...');
        appendLog('> Executing: npm install --no-audit --no-fund\n');

        const install = await webContainer.spawn('npm', ['install', '--no-audit', '--no-fund']);

        install.output.pipeTo(
          new WritableStream({
            write(chunk) {
              if (!cancelled) {
                appendLog(chunk);
              }
            },
          })
        );

        const installExit = await install.exit;
        if (cancelled) return;
        if (installExit !== 0) {
          setError(
            `npm install failed (exit code ${installExit}). Check terminal logs below for details.`
          );
          setShowTerminal(true);
          offServerReady();
          bootstrapped.current = false;
          return;
        }

        setStatusText('Starting development server (npm run dev)...');
        appendLog('> Executing: npm run dev\n');

        const dev = await webContainer.spawn('npm', ['run', 'dev']);
        dev.output.pipeTo(
          new WritableStream({
            write(chunk) {
              if (!cancelled) {
                appendLog(chunk);
              }
            },
          })
        );
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setShowTerminal(true);
        }
        offServerReady?.();
        bootstrapped.current = false;
      }
    })();

    return () => {
      cancelled = true;
      offServerReady?.();
      if (!previewReadyRef.current) {
        bootstrapped.current = false;
      }
    };
  }, [active, webContainer, vfsEpoch]);

  const handleRetry = () => {
    bootstrapped.current = false;
    previewReadyRef.current = false;
    setUrl('');
    setError(null);
    setLogs([]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-gray-950 text-gray-300 rounded-lg overflow-hidden border border-gray-800">
      {/* Top Status Bar */}
      <div className="flex items-center justify-between bg-gray-900 px-4 py-2 border-b border-gray-800 text-xs">
        <div className="flex items-center space-x-2">
          {!url && !error && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
          <span className="font-medium text-gray-200">
            {url ? 'Preview Status: Ready' : statusText}
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setShowTerminal((v) => !v)}
            className={`flex items-center space-x-1 px-2 py-1 rounded text-xs transition-colors ${
              showTerminal ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>{showTerminal ? 'Hide Logs' : 'Terminal Logs'}</span>
          </button>
          {error && (
            <button
              type="button"
              onClick={handleRetry}
              className="flex items-center space-x-1 bg-red-800 hover:bg-red-700 text-white px-2 py-1 rounded text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="m-3 rounded-md border border-red-500/40 bg-red-950/40 p-3 text-sm text-red-200">
          <p className="font-semibold">Preview Error</p>
          <p className="mt-1">{error}</p>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {!url && !error && (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
            <div>
              <p className="text-base font-semibold text-gray-200">{statusText}</p>
              <p className="text-xs text-gray-500 mt-1 max-w-md">
                The browser is booting a WebAssembly environment and installing packages. First-time setup usually takes 15-30 seconds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTerminal(true)}
              className="text-xs text-blue-400 hover:underline flex items-center space-x-1"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>View live install logs</span>
            </button>
          </div>
        )}

        {url && (
          <iframe
            title="Preview"
            className="h-full w-full min-h-0 flex-1 border-0 bg-white"
            src={url}
          />
        )}

        {/* Live Terminal Drawer */}
        {showTerminal && (
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gray-900 border-t border-gray-800 p-3 overflow-y-auto font-mono text-xs text-green-400 shadow-2xl">
            <div className="flex items-center justify-between text-gray-400 border-b border-gray-800 pb-1 mb-2">
              <span className="font-sans font-semibold text-xs text-gray-300">WebContainer Terminal Logs</span>
              <button
                type="button"
                onClick={() => setShowTerminal(false)}
                className="text-xs text-gray-500 hover:text-gray-300"
              >
                ✕ Close
              </button>
            </div>
            {logs.length === 0 ? (
              <span className="text-gray-600">No output logs yet...</span>
            ) : (
              logs.map((log, i) => (
                <pre key={i} className="whitespace-pre-wrap leading-relaxed">
                  {log}
                </pre>
              ))
            )}
            <div ref={terminalEndRef} />
          </div>
        )}
      </div>
    </div>
  );
}
