import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { uploadPaymentProof } = vi.hoisted(() => ({ uploadPaymentProof: vi.fn() }));
vi.mock("@/app/actions/orders", () => ({ uploadPaymentProof }));

import {
  PaymentProofPanel,
  PaymentSlipForm,
  PayToBox,
  ProofReview,
} from "@/components/pages/orders/payment-proof-panel";
import { siteToday, slipUrl } from "@/lib/payment-slip";
import { BANK, makeOrderDetail, makeProof } from "../../../helpers/orders";

beforeEach(() => {
  uploadPaymentProof.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("PayToBox", () => {
  it("shows where to pay and how much", () => {
    render(<PayToBox details={BANK} amountDue={15000} />);
    expect(screen.getByText("Rs. 15,000")).toBeInTheDocument();
    expect(screen.getByText("1234567890")).toBeInTheDocument();
    expect(screen.getByText("Kandy")).toBeInTheDocument();
  });
});

describe("PaymentProofPanel", () => {
  it("shows every slip with a preview, paid vs expected and its details", () => {
    const image = makeProof();
    const pdf = makeProof({ name: "PPF-2", file: "/private/files/ppf-ffffffffffffffffffffffffffffffff.pdf" });
    render(<PaymentProofPanel proofs={[image, pdf]} perspective="seller" />);
    expect(screen.getByRole("img", { name: "Payment slip" })).toHaveAttribute("src", slipUrl(image.file!));
    expect(screen.getByRole("link", { name: /Open PDF/ })).toHaveAttribute("href", slipUrl(pdf.file!));
    expect(screen.getAllByText("Amount matches")).toHaveLength(2);
    expect(screen.getAllByText("TRX-778")).toHaveLength(2);
    expect(screen.getAllByText("Waiting for review")).toHaveLength(2);
  });

  it("highlights a paid amount that differs, with text and an icon", () => {
    render(<PaymentProofPanel proofs={[makeProof({ amount_paid: 14000, amount_matches: false })]} perspective="seller" />);
    expect(screen.getByText(/Amount differs by Rs. 1,000/)).toBeInTheDocument();
  });

  it("shows a rejection's category and reason, and who reviewed", () => {
    const rejected = makeProof({
      status: "Rejected",
      reviewer_role: "seller",
      reviewed_on: "2026-11-22 08:00:00",
      reject_category: "Payment not received",
      reject_reason: "Nothing in my account",
    });
    render(<PaymentProofPanel proofs={[rejected]} perspective="buyer" />);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Rejected by the seller");
    expect(item).toHaveTextContent("Payment not received — Nothing in my account");
  });

  it("says when there is no slip yet", () => {
    render(<PaymentProofPanel proofs={[]} perspective="buyer" />);
    expect(screen.getByText("No payment slip sent yet.")).toBeInTheDocument();
  });
});

describe("PaymentSlipForm", () => {
  const order = makeOrderDetail({ status: "confirmed", total_price: 15000, creation: "2026-11-20 10:00:00" });

  function pickFile(file: File) {
    fireEvent.change(screen.getByTestId("slip-file-input"), { target: { files: [file] } });
  }

  it("takes a photo with the phone camera or a chosen file", () => {
    render(<PaymentSlipForm order={order} onUploaded={vi.fn()} />);
    const camera = document.querySelector('input[capture="environment"]');
    expect(camera).toHaveAttribute("accept", "image/*");
    expect(screen.getByRole("button", { name: /Take a photo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Choose a file/ })).toBeInTheDocument();
  });

  it("previews the slip before sending and can remove it", async () => {
    render(<PaymentSlipForm order={order} onUploaded={vi.fn()} />);
    pickFile(new File(["x"], "slip.jpg", { type: "image/jpeg" }));
    expect(await screen.findByRole("img", { name: "Preview of your payment slip" })).toHaveAttribute("src", "blob:preview");
    expect(screen.getByText("slip.jpg")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove this slip" }));
    expect(screen.queryByText("slip.jpg")).not.toBeInTheDocument();
  });

  it("on submit shows every missing field and focuses the first", async () => {
    render(<PaymentSlipForm order={order} onUploaded={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Send payment slip" }));
    expect(screen.getByText("Add a photo or PDF of your payment slip.")).toBeInTheDocument();
    expect(screen.getByText("Enter the amount you paid.")).toBeInTheDocument();
    expect(screen.getByText("Enter the bank you paid from.")).toBeInTheDocument();
    expect(screen.getByText("Enter the transfer reference from your bank slip.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Choose a file/ })).toHaveFocus();
    expect(uploadPaymentProof).not.toHaveBeenCalled();
  });

  it("clears a field's error as soon as it is fixed and hints at an amount mismatch", async () => {
    render(<PaymentSlipForm order={order} onUploaded={vi.fn()} />);
    const amount = screen.getByLabelText("Amount paid (Rs)");
    await userEvent.click(amount);
    await userEvent.tab();
    expect(screen.getByText("Enter the amount you paid.")).toBeInTheDocument();
    await userEvent.type(amount, "14000");
    expect(screen.queryByText("Enter the amount you paid.")).not.toBeInTheDocument();
    expect(screen.getByText(/Different from the amount due \(Rs. 15,000\)/)).toBeInTheDocument();
    await userEvent.clear(amount);
    await userEvent.type(amount, "15000");
    expect(screen.queryByText(/Different from the amount due/)).not.toBeInTheDocument();
  });

  it("sends the slip and details, then hands the updated order back", async () => {
    const updated = makeOrderDetail({ status: "payment_review" });
    uploadPaymentProof.mockResolvedValueOnce({ ok: true, order: updated });
    const onUploaded = vi.fn();
    render(<PaymentSlipForm order={order} onUploaded={onUploaded} />);

    pickFile(new File(["%PDF-1"], "slip.pdf", { type: "application/pdf" }));
    await userEvent.type(screen.getByLabelText("Amount paid (Rs)"), "15000");
    expect(screen.getByLabelText("Date paid")).toHaveValue(siteToday());
    await userEvent.type(screen.getByLabelText("Bank you paid from"), "Sampath");
    await userEvent.type(screen.getByLabelText("Transfer reference"), "REF-9");
    await userEvent.click(screen.getByRole("button", { name: "Send payment slip" }));

    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(updated));
    const data = uploadPaymentProof.mock.calls[0][1] as FormData;
    expect(data.get("order")).toBe("ORD-00001");
    expect(data.get("amount_paid")).toBe("15000");
    expect(data.get("paid_from_bank")).toBe("Sampath");
    expect((data.get("file") as File).name).toBe("slip.pdf");
  });

  it("keeps what was typed and shows the backend's refusal", async () => {
    uploadPaymentProof.mockResolvedValueOnce({ ok: false, message: "The payment slip must be a JPG, PNG or PDF file." });
    render(<PaymentSlipForm order={order} onUploaded={vi.fn()} />);
    pickFile(new File(["x"], "slip.png", { type: "image/png" }));
    await userEvent.type(screen.getByLabelText("Amount paid (Rs)"), "15000");
    await userEvent.type(screen.getByLabelText("Bank you paid from"), "BOC");
    await userEvent.type(screen.getByLabelText("Transfer reference"), "R1");
    await userEvent.click(screen.getByRole("button", { name: "Send payment slip" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The payment slip must be a JPG, PNG or PDF file.");
    expect(screen.getByLabelText("Bank you paid from")).toHaveValue("BOC");
  });
});

describe("ProofReview", () => {
  const impact = { unit: "kg", stock_now: 500, held_by_others: 300, held_order_count: 2, this_order: 300, this_order_pending: true, projected: -100, shortfall: 100 };

  function setup() {
    const onApprove = vi.fn(async () => null);
    const onReject = vi.fn(async () => null);
    render(
      <ProofReview
        proof={makeProof({ amount_paid: 14000, amount_matches: false })}
        orderName="ORD-00001"
        buyerName="Perera Traders"
        stockImpact={impact}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );
    return { onApprove, onReject };
  }

  it("shows the evidence before the decision", () => {
    setup();
    expect(screen.getByText(/Amount differs by Rs. 1,000/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Payment slip" })).toBeInTheDocument();
  });

  it("confirms an approval once, naming the consequence and the stock impact", async () => {
    const { onApprove } = setup();
    await userEvent.click(screen.getByRole("button", { name: /Approve payment/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("This marks ORD-00001 as paid");
    expect(dialog).toHaveTextContent("You are 100 kg short");
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve payment" }));
    expect(onApprove).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("needs a category and a written reason to reject", async () => {
    const { onReject } = setup();
    await userEvent.click(screen.getByRole("button", { name: /Reject slip/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject slip" }));
    expect(within(dialog).getByText("Choose why the slip is rejected.")).toBeInTheDocument();
    expect(within(dialog).getByText("Please give a reason.")).toBeInTheDocument();
    expect(onReject).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByLabelText("Slip unclear or incomplete"));
    await userEvent.type(within(dialog).getByLabelText(/Reason for the buyer/), "Too blurry to read");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject slip" }));
    expect(onReject).toHaveBeenCalledWith("Slip unclear or incomplete", "Too blurry to read");
  });
});
