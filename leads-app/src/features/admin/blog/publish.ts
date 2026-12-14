type State = { published: boolean; publishedAt: Date | null };

/** The form's date and time are Karachi time. */
export const karachiTime = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`);

/** A moment as the form's two boxes. */
export function dateAndTime(at: Date): { publishDate: string; publishTime: string } {
  const local = new Date(at.getTime() + 5 * 3_600_000).toISOString();
  return { publishDate: local.slice(0, 10), publishTime: local.slice(11, 16) };
}

/**
 * What saving the form does to a blog: ticked = live now (a later time today counts as now), not
 * ticked = live at the chosen later time. A draft keeps being a draft until one of the two.
 * Someone who may not publish never changes this. null = the date has to be a later one.
 */
export function publishState({ now, at, ticked, before, mayPublish }: { now: Date; at: Date; ticked: boolean; before: State | null; mayPublish: boolean }): State | null {
  if (!mayPublish) return before ? { published: before.published, publishedAt: before.publishedAt } : { published: false, publishedAt: null };
  if (ticked) return { published: true, publishedAt: at > now ? now : at };
  if (at > now) return { published: true, publishedAt: at };
  return before && !before.published ? { published: false, publishedAt: before.publishedAt } : null;
}
