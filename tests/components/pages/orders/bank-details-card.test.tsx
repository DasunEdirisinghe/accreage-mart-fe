import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMyBankDetails, updateMyBankDetails, pathname, toastSuccess, toastError } = vi.hoisted(() => ({
  getMyBankDetails: vi.fn(),
  updateMyBankDetails: vi.fn(),
  pathname: { current: "/seller" },
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/orders", () => ({ getMyBankDetails, updateMyBankDetails }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));

import { BankDetailsCard, validateBankDetails } from "@/components/pages/orders/bank-details-card";
import {
  BANK_DETAILS_MESSAGE,
  BankDetailsBanner,
  BankDetailsNotice,
} from "@/components/pages/orders/bank-details-banner";
import { BankDetailsProvider } from "@/components/pages/orders/bank-details-context";

const EMPTY = { bank_name: null, bank_branch: null, account_name: null, account_number: null, complete: false };
const SAVED = { bank_name: "Bank of Ceylon", bank_branch: "Dambulla", account_name: "Green Farms", account_number: "0012345678", complete: true };

function sellerPage() {
  return render(
    <BankDetailsProvider>
      <BankDetailsBanner />
      <BankDetailsCard />
    </BankDetailsProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  pathname.current = "/seller/profile";
  Element.prototype.scrollIntoView = vi.fn();
});

describe("validateBankDetails (mirrors update_my_bank_details)", () => {
  it("needs all four fields and a 5–20 digit account number", () => {
    expect(validateBankDetails({ bank_name: "", bank_branch: " ", account_name: "", account_number: "" })).toEqual({
      bank_name: "Enter the bank name.",
      bank_branch: "Enter the branch.",
      account_name: "Enter the account name.",
      account_number: "Enter the account number.",
    });
    expect(validateBankDetails({ bank_name: "B", bank_branch: "K", account_name: "N", account_number: "1234" }).account_number).toBe(
      "The account number should be 5 to 20 digits.",
    );
    expect(validateBankDetails({ bank_name: "B", bank_branch: "K", account_name: "N", account_number: "0012-345 678" })).toEqual({});
    expect(validateBankDetails({ bank_name: "x".repeat(141), bank_branch: "K", account_name: "N", account_number: "12345" }).bank_name).toBe(
      "The bank is too long.",
    );
  });
});

describe("Payment details card + missing-details banner", () => {
  it("shows the banner with a link to the card until details are saved, then both update at once", async () => {
    getMyBankDetails.mockResolvedValue(EMPTY);
    updateMyBankDetails.mockResolvedValue({ ok: true, details: SAVED });
    const user = userEvent.setup();
    sellerPage();

    expect(await screen.findByText(BANK_DETAILS_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add bank details" })).toHaveAttribute("href", "/seller/profile#payment-details");

    await user.type(screen.getByLabelText("Bank"), SAVED.bank_name);
    await user.type(screen.getByLabelText("Branch"), SAVED.bank_branch);
    await user.type(screen.getByLabelText("Account name"), SAVED.account_name);
    await user.type(screen.getByLabelText("Account number"), "0012-345678");
    await user.click(screen.getByRole("button", { name: "Save payment details" }));

    await waitFor(() => expect(screen.queryByText(BANK_DETAILS_MESSAGE)).not.toBeInTheDocument());
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Saved — buyers can pay you/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    const sent = updateMyBankDetails.mock.calls[0][1] as FormData;
    expect(sent.get("account_number")).toBe("0012-345678");
  });

  it("prefills saved details and shows no banner", async () => {
    getMyBankDetails.mockResolvedValue(SAVED);
    sellerPage();
    expect(await screen.findByLabelText("Bank")).toHaveValue("Bank of Ceylon");
    expect(screen.getByLabelText("Account number")).toHaveValue("0012345678");
    expect(screen.queryByText(BANK_DETAILS_MESSAGE)).not.toBeInTheDocument();
  });

  it("validates as the seller types and blocks a bad save", async () => {
    getMyBankDetails.mockResolvedValue(EMPTY);
    const user = userEvent.setup();
    sellerPage();
    const number = await screen.findByLabelText("Account number");
    await user.type(number, "12ab");
    expect(screen.getByText("The account number should be 5 to 20 digits.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save payment details" }));
    expect(updateMyBankDetails).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Bank")).toHaveFocus();
    expect(screen.getByText("Enter the bank name.")).toBeInTheDocument();
  });

  it("toasts the backend's refusal", async () => {
    getMyBankDetails.mockResolvedValue(SAVED);
    updateMyBankDetails.mockResolvedValue({ ok: false, message: "Branch is too long." });
    const user = userEvent.setup();
    sellerPage();
    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Branch is too long."));
  });

  it("stays quiet when the details can't be read, and on the create-listing page", async () => {
    getMyBankDetails.mockResolvedValue(null);
    const { unmount } = render(
      <BankDetailsProvider>
        <BankDetailsBanner />
      </BankDetailsProvider>,
    );
    await waitFor(() => expect(getMyBankDetails).toHaveBeenCalled());
    expect(screen.queryByText(BANK_DETAILS_MESSAGE)).not.toBeInTheDocument();
    unmount();

    getMyBankDetails.mockResolvedValue(EMPTY);
    pathname.current = "/seller/listings/new";
    render(
      <BankDetailsProvider>
        <BankDetailsBanner />
      </BankDetailsProvider>,
    );
    await waitFor(() => expect(getMyBankDetails).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(BANK_DETAILS_MESSAGE)).not.toBeInTheDocument();
  });

  it("the create-listing notice says the same thing with the same button", () => {
    render(<BankDetailsNotice />);
    expect(screen.getByText(BANK_DETAILS_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add bank details" })).toHaveAttribute("href", "/seller/profile#payment-details");
  });
});
