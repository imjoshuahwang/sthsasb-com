import { redirect } from "next/navigation";

/** The canonical student browse surface is Hours → Students. */
export default function AdminStudentsPage() {
  redirect("/admin/hours?tab=students");
}
