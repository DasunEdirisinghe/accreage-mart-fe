import { getOrderList } from "@/app/actions/orders";
import { OrderList } from "@/components/pages/orders/order-list";
import { PageHeader } from "@/components/shared/page-header";
import { parseOrderFilter } from "@/lib/order-status";

export default async function BuyerOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const params = await searchParams;
  const filter = parseOrderFilter(params.filter);
  const page = Math.max(1, Number(params.page) || 1);
  const data = await getOrderList("buyer", filter, page);

  return (
    <>
      <PageHeader
        title="My orders"
        description="Track each order, see what's waiting on you, and how long you have."
      />
      <OrderList perspective="buyer" data={data} filter={filter} basePath="/buyer/orders" />
    </>
  );
}
