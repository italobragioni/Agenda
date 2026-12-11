import Link from "next/link";
import { Download, Eye, MessageCircle, ArrowLeft } from "lucide-react";

const PRIMARY =
  "tap flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-medium text-brand-foreground transition-colors hover:bg-brand-hover";
const SECONDARY =
  "tap flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 text-base font-medium text-foreground transition-colors hover:bg-slate-50";

/**
 * Ações da página de recibo (visão do estabelecimento).
 * - Baixar PDF: baixa o arquivo.
 * - Enviar no WhatsApp: abre a conversa do cliente no WhatsApp (app direto,
 *   não a tela de compartilhar do iOS, que é instável) com uma mensagem
 *   pronta e o link do recibo. O cliente abre o link e baixa o PDF.
 */
const WHATSAPP =
  "tap flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-5 text-base font-semibold text-white transition-colors hover:bg-green-700";

export function ReceiptActions({
  viewUrl,
  downloadUrl,
  whatsappHref,
  cobrancaWhatsappHref,
}: {
  viewUrl: string;
  downloadUrl: string;
  whatsappHref: string | null;
  cobrancaWhatsappHref: string | null;
}) {
  return (
    <div className="mx-auto mt-6 w-full max-w-[460px] space-y-2">
      {/* 1) Enviar a COBRANÇA (valor a pagar + Pix) */}
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        Cobrança (antes de pagar)
      </p>
      {cobrancaWhatsappHref ? (
        <a
          href={cobrancaWhatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className={WHATSAPP}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          Enviar cobrança no WhatsApp
        </a>
      ) : (
        <p className="text-center text-xs text-muted">
          Cliente sem telefone cadastrado para enviar a cobrança.
        </p>
      )}

      {/* 2) Enviar o RECIBO (depois do pagamento) */}
      <p className="pt-3 text-xs font-semibold uppercase tracking-wide text-muted">
        Recibo (depois de pagar)
      </p>
      <div className="flex gap-2">
        <a
          href={viewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={SECONDARY}
        >
          <Eye className="h-4 w-4" aria-hidden />
          Ver recibo
        </a>
        <a href={downloadUrl} className={PRIMARY}>
          <Download className="h-4 w-4" aria-hidden />
          Baixar PDF
        </a>
      </div>

      {whatsappHref ? (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className={WHATSAPP}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          Enviar recibo no WhatsApp
        </a>
      ) : (
        <p className="text-center text-xs text-muted">
          Cliente sem telefone cadastrado para enviar o recibo.
        </p>
      )}

      <Link
        href="/agenda"
        className="mx-auto flex items-center gap-1 pt-1 text-sm text-muted hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar para a agenda
      </Link>
    </div>
  );
}
