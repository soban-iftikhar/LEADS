/** Pictures we stored ourselves: Cloudinary, or the disk store in development. Nothing else is shown on the site. */
export const isOwnImage = (v: string) => v.startsWith("https://res.cloudinary.com/") || /^\/uploads\/[\w./-]+$/.test(v);

/** Where a link on the site may go: a page of the site ("/…") or a full https address. */
export const isSiteLink = (v: string) => /^\/(?![/\\])\S*$/.test(v) || (v.startsWith("https://") && URL.canParse(v));
