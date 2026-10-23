import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { currentCheckinCode } from "@/lib/checkin";
import { QrDisplay } from "./qr-display";

export default async function AdminCheckinPage(props: PageProps<"/admin/checkin/[id]">) {
  const { id } = await props.params;
  const session = await getSession();
  if (!session?.isStaff) redirect(`/login?next=/admin/checkin/${id}`);
  const code = await currentCheckinCode(id);
  if (!code) notFound();
  return <QrDisplay opportunityId={id} initial={code} />;
}
