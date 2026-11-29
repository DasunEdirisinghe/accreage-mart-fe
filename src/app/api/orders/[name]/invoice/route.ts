import { frappeFetch } from "@/lib/frappe";
import { ORDER_METHODS } from "@/lib/methods";

/**
 * Downloads a completed order's invoice PDF with the viewer's session. The browser has no Frappe
 * cookie, so the file comes through here; `get_invoice` checks the viewer is the order's buyer,
 * seller or staff and that it is completed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^ORD-\d+$/.test(name)) return new Response("Invoice not found.", { status: 404 });

  try {
    const res = await frappeFetch(`${ORDER_METHODS.GET_INVOICE}?order=${encodeURIComponent(name)}`, {
      method: "GET",
      cache: "no-store",
    });
    return new Response(res.body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${name}-invoice.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("The invoice isn't available. Please try again, or contact staff.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
