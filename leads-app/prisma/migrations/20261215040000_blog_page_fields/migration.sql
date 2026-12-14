-- Blog form: search engine fields, the call to action and the cover's description.
-- "excerpt" is the form's Meta Description. A published post with a later published_at is scheduled.
ALTER TABLE "app"."blog_posts"
    ADD COLUMN "seo_title" TEXT,
    ADD COLUMN "focus_keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "cta_title" TEXT,
    ADD COLUMN "cta_link" TEXT,
    ADD COLUMN "cta_text" TEXT,
    ADD COLUMN "cover_alt" TEXT;
