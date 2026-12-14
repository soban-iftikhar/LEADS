import type { Metadata } from "next";
import Link from "next/link";
import { SectionHead } from "@/features/buyer/components/Blocks";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { SignIn } from "@/features/buyer/components/SignIn";
import { currentBuyerAuth } from "@/server/auth/current";
import { savedPage } from "@/server/modules/buyer/account";
import { cardsByIds } from "@/server/modules/buyer/catalog";
import { siteContent } from "@/server/modules/site/content";

export const metadata: Metadata = { title: "Saved homes", robots: { index: false, follow: false } };

/** Saved homes, requested visits and contacted sellers of the signed-in buyer. */
export default async function SavedPage() {
  const { saved } = await siteContent("listings");
  const auth = await currentBuyerAuth();
  if (!auth?.user.phoneVerifiedAt) {
    return (
      <div className="b-wrap b-pane">
        <div className="b-auth">
          <h1>{saved.title}</h1>
          <p className="b-muted">{saved.signedOut}</p>
          <SignIn />
        </div>
      </div>
    );
  }

  const mine = await savedPage(auth.user);
  const cards = await cardsByIds(mine.saved);
  return (
    <div className="b-wrap b-pane">
      <header className="b-shead" style={{ paddingTop: 48 }}>
        <h1>{saved.title}</h1>
      </header>
      {cards.length ? (
        <div className="b-grid">
          {cards.map((c) => (
            <ListingCard key={c.id} c={c} />
          ))}
        </div>
      ) : (
        <div className="b-empty">
          <b>{saved.emptyTitle}</b>
          <span className="b-muted">{saved.emptyText}</span>
          <Link href="/" className="b-btn k sm">
            Browse properties
          </Link>
        </div>
      )}
      {mine.visits.length > 0 && (
        <section className="b-sec" aria-labelledby="visits">
          <SectionHead id="visits" title="Your visits" />
          <div className="b-rows">
            {mine.visits.map((v) => (
              <Link key={v.id} href={v.href}>
                <b>{v.title}</b>
                <span className="r">
                  {v.when}
                  <span className={`b-tag ${v.status === "Confirmed" ? "y" : "g"}`}>{v.status}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {mine.contacted.length > 0 && (
        <section className="b-sec" aria-labelledby="contacted">
          <SectionHead id="contacted" title="Sellers you contacted" />
          <div className="b-rows">
            {mine.contacted.map((c) => (
              <Link key={c.listingId} href={c.href}>
                <b>{c.title}</b>
                <span className="r">
                  {c.kind} · {c.when}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
