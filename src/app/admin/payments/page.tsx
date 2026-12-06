import { getAllOrders, getPaymentQueue } from "@/app/actions/orders";
import { PaymentsQueue } from "@/components/pages/admin-payments/payments-queue";
import { PageHeader } from "@/components/shared/page-header";

export default async function AdminPaymentsPage() {
  const [queue, orders] = await Promise.all([getPaymentQueue(), getAllOrders("all")]);
  return (
    <>
      <PageHeader
        title="Payments & orders"
        description="Payment slips nobody has decided on, orders flagged for staff, and sellers' cancel requests — oldest first."
      />
      <PaymentsQueue initialQueue={queue} initialOrders={orders} />
    </>
  );
}
