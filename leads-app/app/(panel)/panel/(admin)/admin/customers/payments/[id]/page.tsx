import { AdminFormPage, formMetadata, type FormParams } from "@/features/admin/form-page/AdminFormPage";

export const generateMetadata = (p: FormParams) => formMetadata("payments", p);

export default function Page(p: FormParams) {
  return <AdminFormPage resource="payments" {...p} />;
}
