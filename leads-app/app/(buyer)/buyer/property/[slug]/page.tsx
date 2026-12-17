import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Breadcrumb, JsonLd } from "@/features/buyer/components/Blocks";
import { ContactActions, ContactBar, ContactProvider, SellerRow } from "@/features/buyer/components/ContactProvider";
import { SupportLink } from "@/features/buyer/components/SupportDialog";
import { Gallery } from "@/features/buyer/components/Gallery";
import { FACT_ICON } from "@/features/buyer/components/ListingCard";
import { LocationTab, PreloadMap } from "@/features/buyer/components/LocationTab";
import { DetailsPanel, DocumentsPanel, PricePanel, VideosPanel } from "@/features/buyer/components/PropertyPanels";
import { PropertyTabs, type PropertyTab } from "@/features/buyer/components/PropertyTabs";
import { SaveButton } from "@/features/buyer/components/SaveButton";
import { ShareButton } from "@/features/buyer/components/ShareButton";
import { SimilarHomes } from "@/features/buyer/components/SimilarHomes";
import { searchHref } from "@/features/buyer/query";
import { propertyDescription, propertyLd, propertyTitle, soldLongAgo } from "@/features/buyer/seo";
import { siteOrigin } from "@/lib/sites";
import { visitDays } from "@/server/modules/buyer/account";
import { listingsNear, propertyBySlug, similarTo } from "@/server/modules/buyer/catalog";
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

/** Property page (DESIGN_GUIDE 7): tabs on top, photos and facts first, the contact card beside every tab. */
export default async function PropertyPage({ params }: Props) {
  const p = await propertyBySlug((await params).slug);
  if (!p) notFound();
  const [similar, near] = await Promise.all([similarTo(p), listingsNear(p)]);
  const category = searchHref(p.city.slug, { type: p.category });
  const live = p.status === "LIVE";
  const info = { title: p.h1, priceText: p.priceText, specs: p.specs.map((s) => s.text) };

  const tabs: PropertyTab[] = [
    { key: "photos", label: "Photos", panel: <Gallery photos={p.images} info={info} /> },
    { key: "details", label: "Details", panel: <DetailsPanel p={p} /> },
    ...(p.videos.length ? [{ key: "videos", label: "Videos", lazy: true, panel: <VideosPanel videos={p.videos} /> }] : []),
    ...(p.documents.length ? [{ key: "documents", label: "Documents", panel: <DocumentsPanel documents={p.documents} /> }] : []),
    { key: "price", label: "Price", panel: <PricePanel p={p} /> },
    ...(p.lat !== null && p.lng !== null
      ? [{ key: "location", label: "Location", lazy: true, panel: <LocationTab key={p.id} listingId={p.id} address={p.address} lat={p.lat} lng={p.lng} exact={p.exactPin} near={near} /> }]
      : []),
  ];

  return (
    <ContactProvider key={p.id} listing={{ id: p.id, title: p.title, ref: p.ref }} live={live} days={visitDays()} slots={SLOTS}>
      <div className={`b-wrap b-pane${live ? " b-has-mbar" : ""}`}>
        <JsonLd data={propertyLd(p, siteOrigin("buyer"))} />
        {p.lat !== null && p.lng !== null && <PreloadMap />}
        <Breadcrumb items={[{ name: "Home", href: `/?city=${p.city.slug}` }, { name: p.categoryLabel, href: category }, { name: p.h1 }]} />
        {!live && (
          <div className="b-banner" role="status">
            <Icon name="info" size={18} strokeWidth={2.2} />
            {p.status === "SOLD" ? "This property is sold." : "This property is paused. The seller is not taking calls right now."}
          </div>
        )}
        <header className="b-phead">
          <div>
            <h1>{p.h1}</h1>
            <p className="b-addr">
              <Icon name="pin" size={17} strokeWidth={2.2} />
              {p.address}
            </p>
          </div>
          <div className="b-row">
            <ShareButton title={p.h1} />
            <SaveButton id={p.id} title={p.title} className="b-heart line" />
          </div>
        </header>

        <PropertyTabs
          tabs={tabs}
          aside={
            <div className="b-pside">
              <div className="b-pcard">
                <div className="hd">
                  <span>
                    <small>Property ID</small>
                    <h2>{p.ref}</h2>
                  </span>
                  <span className="b-tag k sq">{p.status === "SOLD" ? "Sold" : "For sale"}</span>
                </div>
                {p.specs.length > 0 && (
                  <ul className="specs">
                    {p.specs.map((s) => (
                      <li key={s.icon}>
                        <Icon name={FACT_ICON[s.icon]} size={20} />
                        {s.text}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="pr">
                  <div className="price">{p.priceText}</div>
                  {p.perUnit && <p className="b-muted">{p.perUnit}</p>}
                </div>
                <SellerRow initials={p.seller.initials} label={SELLER[p.seller.kind]} name={p.seller.name} />
                <ContactActions />
              </div>
              <div className="b-plinks">
                <SupportLink complaint listingRef={p.ref}>
                  <Icon name="flag" size={16} />
                  Report this property
                </SupportLink>
              </div>
            </div>
          }
        />
        <SimilarHomes items={similar} href={category} />
      </div>
      <ContactBar />
    </ContactProvider>
  );
}
