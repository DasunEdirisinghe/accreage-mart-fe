import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMyBankDetails } = vi.hoisted(() => ({ getMyBankDetails: vi.fn() }));

vi.mock("@/app/actions/listings", () => ({ getListingCategories: vi.fn(async () => []) }));
vi.mock("@/app/actions/orders", () => ({ getMyBankDetails }));
vi.mock("@/components/pages/listings/listing-form", () => ({
  ListingForm: () => <form aria-label="Listing form" />,
}));

import NewListingPage from "@/app/seller/listings/new/page";

beforeEach(() => vi.clearAllMocks());

describe("/seller/listings/new (D16)", () => {
  it("shows the bank-details message instead of the form until details are saved", async () => {
    getMyBankDetails.mockResolvedValue({ bank_name: null, bank_branch: null, account_name: null, account_number: null, complete: false });
    render(await NewListingPage());
    expect(screen.getByText(/Add your bank details so buyers can pay you/)).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Listing form" })).not.toBeInTheDocument();
  });

  it("shows the form once details are saved", async () => {
    getMyBankDetails.mockResolvedValue({ bank_name: "B", bank_branch: "K", account_name: "N", account_number: "12345", complete: true });
    render(await NewListingPage());
    expect(screen.getByRole("form", { name: "Listing form" })).toBeInTheDocument();
  });

  it("shows the form when the details can't be read (the backend still guards)", async () => {
    getMyBankDetails.mockResolvedValue(null);
    render(await NewListingPage());
    expect(screen.getByRole("form", { name: "Listing form" })).toBeInTheDocument();
  });
});
