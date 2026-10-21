import Link from "next/link";
import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

/** Rendered inside the admin shell when notFound() fires under /admin. */
export default function AdminNotFound() {
  return (
    <StatusScreen
      eyebrow="404"
      title="Nothing here in admin."
      actions={
        <>
          <Button size="sm" nativeButton={false} render={<Link href="/admin" />}>
            Back to dashboard
          </Button>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/admin/triage" />}>
            Open triage
          </Button>
        </>
      }
    >
      That record may have been deleted, or the link is out of date.
    </StatusScreen>
  );
}
