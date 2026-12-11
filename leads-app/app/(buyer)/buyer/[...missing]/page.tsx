import { notFound } from "next/navigation";

// Any path this site has no page for renders the site's own 404 inside its layout.
export default function Missing(): never {
  notFound();
}
