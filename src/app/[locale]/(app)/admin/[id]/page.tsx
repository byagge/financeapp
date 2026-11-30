import { AdminUserPage } from "@/components/pages/AdminUserPage";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminUserPage userId={id} />;
}
