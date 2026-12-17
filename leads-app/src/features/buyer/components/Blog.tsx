import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { BlogCard } from "../types";
import { SeeAll } from "./Blocks";

const meta = (p: BlogCard) => `${p.date} · ${p.minutes} min read`;

export function Cover({ post, sizes, priority }: { post: BlogCard; sizes: string; priority?: boolean }) {
  return (
    <span className="cover">
      {post.cover ? (
        <Image src={post.cover} alt={post.coverAlt} fill sizes={sizes} priority={priority} />
      ) : (
        <span className="b-nophoto">
          <Icon name="doc" size={28} />
        </span>
      )}
    </span>
  );
}

export function PostCard({ post }: { post: BlogCard }) {
  return (
    <Link href={post.href} className="b-post">
      <Cover post={post} sizes="(max-width: 700px) 100vw, 500px" />
      <span className="b-tag s sq">{post.category}</span>
      <h3>{post.title}</h3>
      <p>{post.excerpt}</p>
      <small>{meta(post)}</small>
    </Link>
  );
}

/**
 * Home page articles: the two newest side by side, each text first (category, title, the opening lines,
 * "See more") with its picture underneath, so both pictures line up along the bottom.
 */
export function BlogSection({ posts, text }: { posts: BlogCard[]; text: { title: string; text: string; all: string } }) {
  const shown = posts.slice(0, 2);
  if (!shown.length) return null;
  return (
    <section className="b-sec" aria-labelledby="blog-title">
      <div className="b-sh">
        <div>
          <h2 id="blog-title">{text.title}</h2>
          {text.text && <p>{text.text}</p>}
        </div>
        <SeeAll href="/blog">{text.all}</SeeAll>
      </div>
      <div className={`b-blog feat${shown.length > 1 ? "" : " one"}`}>
        {shown.map((p) => (
          <Link key={p.slug} href={p.href} className="b-post feat">
            <span className="b-tag s sq">{p.category}</span>
            <h3>{p.title}</h3>
            <p>{p.excerpt}</p>
            <span className="more">
              See more
              <Icon name="arrow" size={15} strokeWidth={2.4} />
            </span>
            <small>{meta(p)}</small>
            <Cover post={p} sizes="(max-width: 860px) 100vw, 800px" />
          </Link>
        ))}
      </div>
    </section>
  );
}
