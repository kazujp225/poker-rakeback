import { PageContainer, PageHeader } from "@/components/ui/page";
import { SessionBuyinRequests } from "@/components/promo/session-buyin-requests";

export default function AdminSessionBuyinsPage() {
  return (
    <PageContainer>
      <PageHeader title="バイイン申請" description="バイイン申請を確認・承認します" />
      <SessionBuyinRequests />
    </PageContainer>
  );
}
