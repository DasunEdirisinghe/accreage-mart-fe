import { frappeFetch } from "@/lib/frappe";
import { isSlipPath, slipKind } from "@/lib/payment-slip";

/**
 * Streams a private payment-slip file with the viewer's session, so the order page can preview it.
 * Only backend slip paths are accepted (`/private/files/ppf-<hex>.<ext>`); Frappe itself decides
 * who may read the file (the order's buyer, its seller and staff, through the Payment Proof).
 */
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("file");
  if (!isSlipPath(path)) return new Response("Not found.", { status: 404 });

  try {
    const res = await frappeFetch(path, { method: "GET", cache: "no-store" });
    const ext = path.slice(path.lastIndexOf(".") + 1);
    return new Response(res.body, {
      headers: {
        "Content-Type": slipKind(path) === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg",
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found.", { status: 404 });
  }
}
