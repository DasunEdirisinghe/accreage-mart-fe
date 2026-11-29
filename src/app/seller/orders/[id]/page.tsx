import { getOrder } from "@/app/actions/orders";
import { OrderDetailView } from "@/components/shared/order-detail-view";

export default async function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const name = decodeURIComponent(id);
  const order = await getOrder(name);
  // Only the seller side of the order belongs on this page.
  const mine = order && order.viewer_role === "seller" ? order : null;
  return <OrderDetailView orderName={name} initialOrder={mine} perspective="seller" backHref="/seller/orders" />;
}
