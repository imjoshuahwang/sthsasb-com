import { notFound } from "next/navigation";
import { currentCheckinCode } from "@/lib/checkin";
import { QrDisplay } from "./qr-display";

export default async function AdminCheckinPage(props: PageProps<"/admin/checkin/[id]">) {
  const { id } = await props.params;
  const code = await currentCheckinCode(id);
  if (!code) notFound();
  return <QrDisplay opportunityId={id} initial={code} />;
}
