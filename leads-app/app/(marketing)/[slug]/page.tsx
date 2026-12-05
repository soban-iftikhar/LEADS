import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { Markdown } from "@/components/marketing/Markdown";
import { RESERVED_SLUGS } from "@/lib/site/content";
import { getViewer } from "@/server/pages";
import { publishedPage, siteContent } from "@/server/modules/site/service";

// Website pages from Admin > Website > Pages (About, Terms, Privacy...). Static routes win over
// this one, and reserved first segments are refused when a page is saved.

type Params = Promise<{ slug: string }>;

const VALID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function load(slug: string) {
  if (!VALID.test(slug) || RESERVED_SLUGS.has(slug)) return null;
  return publishedPage(slug).catch(() => null);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const [page, { branding }] = await Promise.all([load(slug), siteContent()]);
  if (!page) return { title: "Not found" };
  const title = page.seoTitle || `${page.title} | ${branding.siteName}`;
  return { title: { absolute: title }, description: page.seoDescription ?? undefined, alternates: { canonical: `/${slug}` }, openGraph: { title, description: page.seoDescription ?? undefined, type: "article" } };
}

export default async function SitePageRoute({ params }: { params: Params }) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();
  const viewer = await getViewer();
  return (
    <div id="mkt-page">
      <MarketingHeader signedIn={!!viewer} />
      <main className="wrap" style={{ padding: "clamp(32px,5vw,72px) 0", maxWidth: 760 }}>
        <article className="prose">
          {/* a page written with its own "# Title" doesn't get the title twice */}
          {!page.body.trimStart().startsWith("# ") && <h1>{page.title}</h1>}
          <Markdown source={page.body} />
          <p style={{ marginTop: 40, fontSize: 13.5, color: "var(--ink-3)" }}>Last updated {page.updatedAt.toISOString().slice(0, 10)}</p>
        </article>
      </main>
      <MarketingFooter />
    </div>
  );
}
