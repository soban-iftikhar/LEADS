import type { Metadata } from "next";
import { Pagination } from "@/features/buyer/components/Blocks";
import { PostCard } from "@/features/buyer/components/Blog";
import { blogPage } from "@/server/modules/buyer/blog";
import { siteContent } from "@/server/modules/site/content";

type Props = { searchParams: Promise<{ page?: string | string[] }> };

// rendered per request, so an article set back to a draft is gone at once
export const dynamic = "force-dynamic";

const pageOf = async (searchParams: Props["searchParams"]) => {
  const n = Number((await searchParams).page);
  return Number.isInteger(n) && n > 1 && n < 10_000 ? n : 1;
};
const hrefFor = (n: number) => (n > 1 ? `/blog?page=${n}` : "/blog");

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [{ page }, { hero, seo }] = await Promise.all([blogPage(await pageOf(searchParams)), siteContent("blog")]);
  return {
    title: page > 1 ? `${hero.title}, page ${page}` : seo.title,
    description: seo.description,
    alternates: { canonical: hrefFor(page) },
  };
}

/** Every published article, newest first. Written in the panel under Website > Blog. */
export default async function BlogPage({ searchParams }: Props) {
  const [{ posts, page, pages }, { hero, headings }] = await Promise.all([blogPage(await pageOf(searchParams)), siteContent("blog")]);
  return (
    <div className="b-wrap b-pane">
      <section className="b-intro">
        <div className="left">
          <h1 className="b-title">{hero.title}</h1>
        </div>
        <p className="b-lead">{hero.text}</p>
      </section>
      {posts.length ? (
        <div className="b-posts">
          {posts.map((p) => (
            <PostCard key={p.slug} post={p} />
          ))}
        </div>
      ) : (
        <div className="b-empty">
          <b>{headings.emptyTitle}</b>
          <span className="b-muted">{headings.emptyText}</span>
        </div>
      )}
      <Pagination page={page} pages={pages} hrefFor={hrefFor} />
    </div>
  );
}
