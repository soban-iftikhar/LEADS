import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { PageHeader } from "@/components/app/PageHeader";
import { Empty } from "@/components/ui/Empty";
import { UrlSeg } from "@/components/ui/UrlSeg";
import { ErrorGroup } from "@/features/admin/health/components/ErrorGroup";
import { VitalCard } from "@/features/admin/health/components/VitalCard";
import { getErrorGroups, getVitals } from "@/features/admin/health/queries";

export const metadata: Metadata = { title: "Site health" };

type SP = Promise<{ device?: string }>;

export default async function SiteHealthPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("settings:view", "/admin/settings/health");
  const device = (await searchParams).device === "desktop" ? "desktop" : "mobile";
  const [vitals, errors] = await Promise.all([getVitals(device), getErrorGroups()]);
  return (
    <>
      <PageHeader
        title="Site health"
        sub={`Real visitors · last 7 days · ${device}`}
        actions={<UrlSeg label="Device" name="device" value={device} options={[{ value: "mobile", label: "Mobile" }, { value: "desktop", label: "Desktop" }]} />}
      />
      <div className="kpis k3">
        {vitals.map((v) => (
          <VitalCard key={v.name} {...v} />
        ))}
      </div>
      <section className="card">
        <div className="ch">
          <h2>Browser errors</h2>
          <span className="m">Grouped · click to open</span>
        </div>
        {errors.map((e) => (
          <ErrorGroup key={e.id} {...e} />
        ))}
        {errors.length === 0 && (
          <Empty art="house" title="No errors">
            Errors from visitors&apos; browsers show up here.
          </Empty>
        )}
      </section>
    </>
  );
}
