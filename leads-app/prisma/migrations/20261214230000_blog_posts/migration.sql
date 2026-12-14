-- Articles for the buyer site's home page and blog.
CREATE TABLE "app"."blog_posts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "cover_url" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "blog_posts_published_has_date" CHECK (NOT "published" OR "published_at" IS NOT NULL)
);
CREATE UNIQUE INDEX "blog_posts_slug_key" ON "app"."blog_posts"("slug");
CREATE INDEX "blog_posts_published_published_at_idx" ON "app"."blog_posts"("published", "published_at");
