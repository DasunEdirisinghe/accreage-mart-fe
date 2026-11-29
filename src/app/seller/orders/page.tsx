import { getOrderList } from "@/app/actions/orders";
import { OrderList } from "@/components/pages/orders/order-list";
import { PageHeader } from "@/components/shared/page-header";
import { parseOrderFilter } from "@/lib/order-status";

export default async function SellerOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const params = await searchParams;
  const filter = parseOrderFilter(params.filter);
  const page = Math.max(1, Number(params.page) || 1);
  const data = await getOrderList("seller", filter, page);

  return (
    <>
      <PageHeader
        title="Orders"
        description="Confirm orders, answer offers, check payment slips and deliver — with the time left for each."
      />
      <OrderList perspective="seller" data={data} filter={filter} basePath="/seller/orders" />
    </>
  );
}
