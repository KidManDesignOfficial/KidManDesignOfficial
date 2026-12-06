/** Web önizlemesi: kafe oyunu iframe içinde; komutlar postMessage ile gider. */
import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import type { CafeCommand, CafeMessage } from './cafePage';

export type CafeWebViewHandle = { send: (cmd: CafeCommand) => void };

type Props = { html: string; onMessage: (m: CafeMessage) => void };

export const CafeWebView = forwardRef<CafeWebViewHandle, Props>(function CafeWebView({ html, onMessage }, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  }, [onMessage]);

  useImperativeHandle(ref, () => ({
    send: (cmd) => frame.current?.contentWindow?.postMessage(JSON.stringify(cmd), '*'),
  }));

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      try {
        handler.current(JSON.parse(String(e.data)) as CafeMessage);
      } catch {
        // yok say
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  return createElement('iframe', {
    ref: frame,
    srcDoc: html,
    title: 'Çay Bahçem oyunu',
    style: { border: 0, width: '100%', height: '100%', display: 'block' },
  });
});
