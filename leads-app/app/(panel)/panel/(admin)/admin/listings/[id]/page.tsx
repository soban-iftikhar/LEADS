import { AdminFormPage, formMetadata, type FormParams } from "@/features/admin/form-page/AdminFormPage";

export const generateMetadata = (p: FormParams) => formMetadata("listings", p);

export default function Page(p: FormParams) {
  return <AdminFormPage resource="listings" {...p} />;
}
