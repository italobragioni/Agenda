import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, Eye } from "lucide-react";
import QRCode from "qrcode";
import { ReceiptDocument } from "@/features/appointments/receipt-document";
import { CobrancaPix } from "@/features/appointments/cobranca-pix";
import { loadReceiptById } from "@/features/appointments/receipt-data";
import { buildPixPayload } from "@/lib/pix";
import { formatCents } from "@/lib/money";

export const metadata: Metadata = {
  title: "Cobrança — Carvi",
  robots: { index: false, follow: false },
};

/**
 * Página PÚBLICA da cobrança (link enviado ao cliente). Mostra o valor a
 * pagar, o Pix (se configurado) e o PDF. Não exige login.
 */
export default async function PublicCobrancaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const loaded = await loadReceiptById(id);
  if (!loaded) notFound();
  const { appointment, business } = loaded;

  // Pix (melhor esforço): se o estabelecimento configurou a chave, monta o
  // "copia e cola" com o valor e o QR Code.
  let pix: { payload: string; qrDataUrl: string; key: string } | null = null;
  const pixKey = (business.pix_key ?? "").trim();
  if (pixKey.length >= 3) {
    try {
      const payload = buildPixPayload({
        key: pixKey,
        name: business.pix_name ?? business.name,
        city: business.pix_city ?? "",
        amountCents: appointment.price_cents,
      });
      const qrDataUrl = await QRCode.toDataURL(payload, { margin: 1, width: 320 });
      pix = { payload, qrDataUrl, key: pixKey };
    } catch {
      pix = null;
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center px-4 py-8">
      <ReceiptDocument
        appointment={appointment}
        business={business}
        tz={business.timezone}
        issuedAtIso={new Date().toISOString()}
        kind="cobranca"
      />

      {pix && (
        <CobrancaPix
          payload={pix.payload}
          qrDataUrl={pix.qrDataUrl}
          pixKey={pix.key}
          amountLabel={formatCents(appointment.price_cents)}
        />
      )}

      <div className="mx-auto mt-6 flex w-full max-w-[460px] gap-2">
        <a
          href={`/c/${id}/pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="tap flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 text-base font-medium text-foreground transition-colors hover:bg-slate-50"
        >
          <Eye className="h-4 w-4" aria-hidden />
          Ver cobrança
        </a>
        <a
          href={`/c/${id}/pdf?download=1`}
          className="tap flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-medium text-brand-foreground transition-colors hover:bg-brand-hover"
        >
          <Download className="h-4 w-4" aria-hidden />
          Baixar PDF
        </a>
      </div>
    </main>
  );
}
