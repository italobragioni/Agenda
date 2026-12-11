import { buildReceiptPdf, receiptNumber } from "@/lib/receipt-pdf";
import { loadReceiptById } from "@/features/appointments/receipt-data";
import { buildPixPayload } from "@/lib/pix";

export const runtime = "nodejs";

function detectFormat(bytes: Uint8Array): "jpg" | "png" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "png";
  return null;
}

async function tryFetchImage(
  url: string,
): Promise<{ bytes: Uint8Array; format: "jpg" | "png" } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const format = detectFormat(bytes);
    return format ? { bytes, format } : null;
  } catch {
    return null;
  }
}

/** GET /c/[id]/pdf — cobrança pública em PDF (link compartilhável). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const loaded = await loadReceiptById(id);
  if (!loaded) return new Response("Cobrança não encontrada", { status: 404 });
  const { appointment, business } = loaded;

  const origin = new URL(request.url).origin;
  const logo =
    (business.logo_url ? await tryFetchImage(business.logo_url) : null) ??
    (await tryFetchImage(`${origin}/logo.jpg`));

  // Pix copia e cola para a cobrança (se configurado).
  let pixPayload: string | null = null;
  const pixKey = (business.pix_key ?? "").trim();
  if (pixKey.length >= 3) {
    try {
      pixPayload = buildPixPayload({
        key: pixKey,
        name: business.pix_name ?? business.name,
        city: business.pix_city ?? "",
        amountCents: appointment.price_cents,
      });
    } catch {
      pixPayload = null;
    }
  }

  const pdf = await buildReceiptPdf({
    business,
    appointment,
    tz: business.timezone,
    issuedAtIso: new Date().toISOString(),
    logo,
    kind: "cobranca",
    pixPayload,
  });

  const fileName = `cobranca-${receiptNumber(appointment.id)}.pdf`;
  const asDownload = new URL(request.url).searchParams.get("download") === "1";

  return new Response(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
