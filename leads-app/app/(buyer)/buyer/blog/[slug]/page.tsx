import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb, JsonLd, SectionHead, SeeAll } from "@/features/buyer/components/Blocks";
import { Cover, PostCard } from "@/features/buyer/components/Blog";
import { siteOrigin } from "@/lib/sites";
import { latestPosts, postBySlug } from "@/server/modules/buyer/blog";
import { siteContent } from "@/server/modules/site/content";

type Props = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await postBySlug((await params).slug);
  if (!p) return {};
  return {
    title: p.seoTitle,
    description: p.excerpt,
    keywords: p.keywords,
    alternates: { canonical: p.href },
    openGraph: { title: p.seoTitle, description: p.excerpt, type: "article", url: p.href, publishedTime: p.publishedAt, images: p.cover ? [{ url: p.cover, alt: p.coverAlt }] : undefined },
  };
}

export default async function ArticlePage({ params }: Props) {
  const p = await postBySlug((await params).slug);
  if (!p) notFound();
  const [more, { headings }] = await Promise.all([latestPosts(3, p.slug), siteContent("blog")]);
  const base = siteOrigin("buyer");
  return (
    <div className="b-wrap b-pane">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: p.title,
          description: p.excerpt,
          datePublished: p.publishedAt,
          dateModified: p.updatedAt,
          author: { "@type": "Organization", name: p.author },
          mainEntityOfPage: `${base}${p.href}`,
          ...(p.cover ? { image: new URL(p.cover, base).toString() } : {}),
        }}
      />
      <Breadcrumb items={[{ name: "Home", href: "/" }, { name: "Blog", href: "/blog" }, { name: p.title }]} />
      <article className="b-article">
        <header>
          <span className="b-tag s sq">{p.category}</span>
          <h1 className="b-title">{p.title}</h1>
          <p className="b-muted">
            {p.author} · {p.date} · {p.minutes} min read
          </p>
        </header>
        <Cover post={p} sizes="(max-width: 1000px) 100vw, 960px" priority />
        {/* written by staff and rebuilt from a short list of tags (lib/rich-text) */}
        <div className="body" dangerouslySetInnerHTML={{ __html: p.body }} />
        {p.cta && (
          <aside className="b-cta">
            <p>{p.cta.text}</p>
            <Link href={p.cta.href} className="b-btn y">
              {p.cta.title}
            </Link>
          </aside>
        )}
      </article>
      {more.length > 0 && (
        <section className="b-sec" aria-labelledby="more-posts">
          <SectionHead id="more-posts" title={headings.more} action={<SeeAll href="/blog">{headings.all}</SeeAll>} />
          <div className="b-posts">
            {more.map((m) => (
              <PostCard key={m.slug} post={m} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
