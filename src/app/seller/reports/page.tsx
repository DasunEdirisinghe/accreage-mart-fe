import { getOrderList, getOrderStats } from "@/app/actions/orders";
import { PageHeader } from "@/components/shared/page-header";
import { SellerReportsView } from "@/components/shared/seller-reports-view";

export default async function SellerReportsPage() {
  const [stats, recent] = await Promise.all([getOrderStats("seller"), getOrderList("seller", "all", 1)]);
  return (
    <>
      <PageHeader
        title="Reports & AI insights"
        description="Sales performance and Prophet-powered market forecasts."
      />
      <SellerReportsView stats={stats} recentOrders={recent?.items ?? null} />
    </>
  );
}
