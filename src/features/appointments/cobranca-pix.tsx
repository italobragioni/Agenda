"use client";

import { useState } from "react";
import { Copy, Check, QrCode } from "lucide-react";

/** Bloco de pagamento Pix da cobrança (QR + copia e cola + copiar). */
export function CobrancaPix({
  payload,
  qrDataUrl,
  pixKey,
  amountLabel,
}: {
  payload: string;
  qrDataUrl: string;
  pixKey: string;
  amountLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = payload;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="mx-auto mt-5 w-full max-w-[460px] rounded-2xl border border-brand/30 bg-brand-soft p-5 text-center">
      <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-foreground">
        <QrCode className="h-4 w-4 text-brand" aria-hidden />
        Pague com Pix
      </p>
      <p className="mt-1 text-sm text-muted">
        Valor: <span className="font-semibold text-foreground">{amountLabel}</span>
      </p>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={qrDataUrl}
        alt="QR Code do Pix"
        className="mx-auto mt-3 h-48 w-48 rounded-lg bg-white p-2"
      />

      <button
        type="button"
        onClick={copy}
        className="tap mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4" /> Código copiado!
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" /> Copiar código Pix
          </>
        )}
      </button>
      <p className="mt-2 break-all text-[11px] leading-snug text-muted">
        Chave: {pixKey}
      </p>
    </div>
  );
}
