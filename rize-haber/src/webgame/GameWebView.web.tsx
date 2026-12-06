/** Web önizlemesi: Canvas mini oyunu iframe içinde; komutlar postMessage ile gider. */
import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type GameWebViewHandle = { send: (cmd: object) => void };

type Props = { html: string; commandFn: string; title: string; background: string; onMessage: (m: unknown) => void };

export const GameWebView = forwardRef<GameWebViewHandle, Props>(function GameWebView({ html, title, background, onMessage }, ref) {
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
        handler.current(JSON.parse(String(e.data)));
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
    title,
    style: { border: 0, width: '100%', height: '100%', display: 'block', background },
  });
});
