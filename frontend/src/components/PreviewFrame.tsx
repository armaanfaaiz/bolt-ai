import type { WebContainer } from '@webcontainer/api';
import React, { useEffect, useRef, useState } from 'react';
import type { FileItem } from '../types';
import { createMountStructure } from '../lib/createMountStructure';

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
  const bootstrapped = useRef(false);
  const previewReadyRef = useRef(false);
  const filesRef = useRef(files);
  filesRef.current = files;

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

        await webContainer.mount(createMountStructure(filesRef.current));

        offServerReady = webContainer.on('server-ready', (_port, previewUrl) => {
          if (!cancelled) {
            previewReadyRef.current = true;
            setUrl(previewUrl);
          }
        });

        const install = await webContainer.spawn('npm', ['install']);
        install.output.pipeTo(
          new WritableStream({
            write(chunk) {
              console.log(chunk);
            },
          })
        );
        const installExit = await install.exit;
        if (cancelled) return;
        if (installExit !== 0) {
          setError(
            `npm install failed (exit ${installExit}). Open the browser console for logs; check package.json in the generated project.`
          );
          offServerReady();
          bootstrapped.current = false;
          return;
        }

        await webContainer.spawn('npm', ['run', 'dev']);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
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

  return (
    <div className="flex h-full min-h-0 flex-col text-gray-400">
      {error && (
        <div className="mb-2 rounded-md border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {!url && !error && <div className="text-center">Starting preview…</div>}
      {url && <iframe title="Preview" className="h-full w-full min-h-0 flex-1 border-0" src={url} />}
    </div>
  );
}
