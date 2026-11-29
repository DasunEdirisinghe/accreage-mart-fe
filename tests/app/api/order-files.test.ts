import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/frappe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/frappe")>("@/lib/frappe");
  return { FrappeSessionError: actual.FrappeSessionError, frappeFetch: vi.fn() };
});

import { GET as getInvoice } from "@/app/api/orders/[name]/invoice/route";
import { GET as getSlip } from "@/app/api/orders/slip/route";
import { frappeFetch, FrappeSessionError } from "@/lib/frappe";

const mockFetch = vi.mocked(frappeFetch);
const SLIP = "/private/files/ppf-0123456789abcdef0123456789abcdef.png";

afterEach(() => vi.clearAllMocks());

describe("invoice download", () => {
  const params = (name: string) => ({ params: Promise.resolve({ name }) });

  it("streams the PDF from get_invoice with the viewer's session", async () => {
    mockFetch.mockResolvedValueOnce(new Response("%PDF-1.4"));
    const res = await getInvoice(new Request("http://x/api/orders/ORD-00001/invoice"), params("ORD-00001"));
    expect(mockFetch).toHaveBeenCalledWith("accreage_mart.api.orders.get_invoice?order=ORD-00001", { method: "GET", cache: "no-store" });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain('filename="ORD-00001-invoice.pdf"');
    expect(await res.text()).toBe("%PDF-1.4");
  });

  it("refuses odd names and says so when the backend refuses", async () => {
    expect((await getInvoice(new Request("http://x"), params("../etc"))).status).toBe(404);
    expect(mockFetch).not.toHaveBeenCalled();
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    expect((await getInvoice(new Request("http://x"), params("ORD-00002"))).status).toBe(404);
  });
});

describe("slip preview", () => {
  it("streams a backend slip file with the viewer's session", async () => {
    mockFetch.mockResolvedValueOnce(new Response("png-bytes"));
    const res = await getSlip(new Request(`http://x/api/orders/slip?file=${encodeURIComponent(SLIP)}`));
    expect(mockFetch).toHaveBeenCalledWith(SLIP, { method: "GET", cache: "no-store" });
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("only serves payment-slip paths", async () => {
    for (const file of ["/private/files/secret.pdf", "/files/x.png", "https://evil.example/x", ""]) {
      const res = await getSlip(new Request(`http://x/api/orders/slip?file=${encodeURIComponent(file)}`));
      expect(res.status).toBe(404);
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("is a 404 when Frappe won't give the file to this viewer", async () => {
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    expect((await getSlip(new Request(`http://x/api/orders/slip?file=${encodeURIComponent(SLIP)}`))).status).toBe(404);
  });
});
