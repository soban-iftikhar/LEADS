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

/** Home page articles: the newest large, the next three beside it. */
export function BlogSection({ posts, text }: { posts: BlogCard[]; text: { title: string; text: string; all: string } }) {
  const [first, ...rest] = posts;
  if (!first) return null;
  return (
    <section className="b-sec" aria-labelledby="blog-title">
      <div className="b-sh">
        <div>
          <h2 id="blog-title">{text.title}</h2>
          {text.text && <p>{text.text}</p>}
        </div>
        <SeeAll href="/blog">{text.all}</SeeAll>
      </div>
      <div className={`b-blog${rest.length ? "" : " one"}`}>
        <Link href={first.href} className="b-post lead">
          <Cover post={first} sizes="(max-width: 1000px) 100vw, 900px" />
          <span className="b-tag s sq">{first.category}</span>
          <h3>{first.title}</h3>
          <p>{first.excerpt}</p>
          <small>{meta(first)}</small>
        </Link>
        {rest.length > 0 && (
          <div className="list">
            {rest.map((p) => (
              <Link key={p.slug} href={p.href} className="b-post row">
                <Cover post={p} sizes="200px" />
                <span className="tx">
                  <span className="cat">{p.category}</span>
                  <h3>{p.title}</h3>
                  <small>{meta(p)}</small>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
