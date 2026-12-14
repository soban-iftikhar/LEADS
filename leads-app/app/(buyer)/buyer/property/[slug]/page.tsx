import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Breadcrumb, JsonLd } from "@/features/buyer/components/Blocks";
import { ContactBar, ContactButtons, ContactProvider } from "@/features/buyer/components/ContactProvider";
import { Gallery } from "@/features/buyer/components/Gallery";
import { LocationTab } from "@/features/buyer/components/LocationTab";
import { DetailsPanel, FeaturesPanel, OverviewPanel, PricePanel } from "@/features/buyer/components/PropertyPanels";
import { PropertyTabs, type PropertyTab } from "@/features/buyer/components/PropertyTabs";
import { SaveButton } from "@/features/buyer/components/SaveButton";
import { SimilarHomes } from "@/features/buyer/components/SimilarHomes";
import { searchHref } from "@/features/buyer/query";
import { propertyDescription, propertyLd, propertyTitle, soldLongAgo } from "@/features/buyer/seo";
import { siteOrigin } from "@/lib/sites";
import { visitDays } from "@/server/modules/buyer/account";
import { propertyBySlug, similarTo } from "@/server/modules/buyer/catalog";
import { SLOTS } from "@/server/modules/buyer/schema";

type Props = { params: Promise<{ slug: string }> };

const SELLER = { OWNER: "Owner", AGENT: "Your agent", AGENCY: "Agency" } as const;

// rendered per request, so a sold or repriced listing is never shown stale
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await propertyBySlug((await params).slug);
  if (!p) return {};
  const title = propertyTitle(p);
  const description = propertyDescription(p);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/property/${p.slug}` },
    robots: p.status === "PAUSED" || soldLongAgo(p) ? { index: false, follow: true } : undefined,
    openGraph: { title, description, type: "website", url: `/property/${p.slug}`, images: p.images[0] ? [{ url: p.images[0].url, alt: p.images[0].alt }] : undefined },
  };
}

/** Property page (DESIGN_GUIDE 7): head, tabs shared by hash link, sticky contact card, similar homes. */
export default async function PropertyPage({ params }: Props) {
  const p = await propertyBySlug((await params).slug);
  if (!p) notFound();
  const similar = await similarTo(p);
  const category = searchHref(p.city.slug, { type: p.category });
  const live = p.status === "LIVE";

  const tabs: PropertyTab[] = [
    { key: "photos", label: "Photos", panel: <Gallery photos={p.images} /> },
    { key: "overview", label: "Overview", panel: <OverviewPanel p={p} /> },
    { key: "details", label: "Details", panel: <DetailsPanel groups={p.details} /> },
    ...(p.features.length ? [{ key: "features", label: "Features", panel: <FeaturesPanel groups={p.features} /> }] : []),
    { key: "price", label: "Price", panel: <PricePanel p={p} /> },
    ...(p.lat !== null && p.lng !== null
      ? [{ key: "location", label: "Location", wide: true, lazy: true, panel: <LocationTab listingId={p.id} address={p.address} lat={p.lat} lng={p.lng} exact={p.exactPin} /> }]
      : []),
  ];

  return (
    <ContactProvider listing={{ id: p.id, title: p.title, ref: p.ref }} live={live} days={visitDays()} slots={SLOTS}>
      <div className={`b-wrap b-pane${live ? " b-has-mbar" : ""}`}>
        <JsonLd data={propertyLd(p, siteOrigin("buyer"))} />
        <Breadcrumb items={[{ name: "Home", href: `/?city=${p.city.slug}` }, { name: p.categoryLabel, href: category }, { name: p.h1 }]} />
        {!live && (
          <div className="b-banner" role="status">
            <Icon name="info" size={18} strokeWidth={2.2} />
            {p.status === "SOLD" ? "This property is sold." : "This property is paused. The seller is not taking calls right now."}
          </div>
        )}
        <header className="b-phead">
          <div className="b-ptags">
            <span className="b-tag k sq">{p.status === "SOLD" ? "Sold" : "For sale"}</span>
            <span className="b-tag s sq">{p.kindLabel}</span>
            <span className="b-tag s sq">Checked by LEADS</span>
          </div>
          <h1>{p.h1}</h1>
          <p className="b-addr">
            <Icon name="pin" size={17} strokeWidth={2.2} />
            {p.address}
          </p>
        </header>

        <PropertyTabs
          tabs={tabs}
          aside={
            <div className="b-pcard">
              <div className="price">
                <div className="b-row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
                  {p.priceText}
                  <SaveButton id={p.id} title={p.title} />
                </div>
                {p.perUnit && <small>{p.perUnit}</small>}
              </div>
              {[
                { label: "Area", value: p.sizeText },
                { label: "Papers", value: p.papers },
                { label: "Listing no.", value: p.ref },
              ]
                .filter((r) => r.value)
                .map((r) => (
                  <div key={r.label} className="b-srow">
                    <span>{r.label}</span>
                    <b>{r.value}</b>
                  </div>
                ))}
              <div className="b-seller">
                <span className="av" aria-hidden="true">
                  {p.seller.initials}
                </span>
                <span>
                  <small>{SELLER[p.seller.kind]}</small>
                  <b>{p.seller.name}</b>
                </span>
              </div>
              <ContactButtons />
            </div>
          }
        />
        <SimilarHomes items={similar} href={category} />
      </div>
      <ContactBar />
    </ContactProvider>
  );
}
