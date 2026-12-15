// Starter articles for the buyer site's blog, with drawn covers. Safe to run again: an article that
// already exists (by its address) is left as it is, so edits made in the panel are kept; only a missing
// cover is added. Against the live database, covers need the Cloudinary keys (see target.ts).
//
// Run: npm run db:seed:blog
import "dotenv/config";
import sharp from "sharp";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { seedStore } from "./target";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo articles in production.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const DAY = 86_400_000;

const house = (x: number, y: number, s: number, roof: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 120 130 20 260 120Z" fill="${roof}" stroke="#141413" stroke-width="6" stroke-linejoin="round"/><rect x="24" y="120" width="212" height="150" fill="#fff" stroke="#141413" stroke-width="6"/><rect x="52" y="150" width="56" height="48" fill="#ecece8" stroke="#141413" stroke-width="5"/><rect x="146" y="168" width="56" height="102" fill="#141413"/></g>`;

const COVERS = {
  papers: `<rect width="1600" height="1000" fill="#f5f5f2"/><circle cx="1280" cy="240" r="150" fill="#f2c230"/><g transform="rotate(-6 700 500)"><rect x="470" y="150" width="520" height="700" rx="18" fill="#fff" stroke="#141413" stroke-width="7"/>${[260, 320, 380, 440, 560, 620].map((y, i) => `<rect x="530" y="${y}" width="${i % 3 === 2 ? 240 : 400}" height="16" rx="8" fill="#cdcdc7"/>`).join("")}<rect x="530" y="200" width="220" height="26" rx="13" fill="#141413"/></g><circle cx="960" cy="720" r="110" fill="#f2c230" stroke="#141413" stroke-width="7"/><path d="M910 722l36 36 66-74" fill="none" stroke="#141413" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>`,
  marla: `<rect width="1600" height="1000" fill="#f7eab8"/><g stroke="#141413" stroke-width="7" fill="#fff">${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => `<rect x="${280 + c * 260}" y="${180 + r * 220}" width="260" height="220"${r === 1 && c === 1 ? ' fill="#f2c230"' : ""}/>`)).join("")}</g>${house(580, 408, 0.75, "#141413")}<path d="M540 880h260M540 862v36M800 862v36" stroke="#141413" stroke-width="7" fill="none"/>`,
  visit: `<rect width="1600" height="1000" fill="#ececE8"/><rect y="760" width="1600" height="240" fill="#cdcdc7"/>${house(240, 490, 1, "#fff")}${house(620, 330, 1.6, "#f2c230")}${house(1120, 490, 1, "#fff")}<circle cx="1330" cy="210" r="80" fill="#f2c230"/>`,
  file: `<rect width="1600" height="1000" fill="#f5f5f2"/><rect x="180" y="260" width="560" height="480" rx="24" fill="#fff" stroke="#141413" stroke-width="7" stroke-dasharray="30 22"/><path d="M380 500h160M460 420v160" stroke="#cdcdc7" stroke-width="18" stroke-linecap="round"/><rect x="860" y="260" width="560" height="480" rx="24" fill="#f2c230" stroke="#141413" stroke-width="7"/>${house(970, 370, 1.3, "#141413")}`,
  sectors: `<rect width="1600" height="1000" fill="#f5f5f2"/><g stroke="#141413" stroke-width="7">${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => `<rect x="${230 + c * 290}" y="${110 + r * 270}" width="250" height="230" rx="14" fill="${r === 1 && c === 2 ? "#f2c230" : "#fff"}"/>`)).join("")}</g><path d="M935 380v230M810 495h250" stroke="#141413" stroke-width="7"/><circle cx="935" cy="495" r="34" fill="#141413"/>`,
} as const;

type Article = { slug: string; title: string; category: string; cover: keyof typeof COVERS; excerpt: string; body: string };

const ARTICLES: Article[] = [
  {
    slug: "papers-to-check-before-buying-property",
    title: "The papers to check before you buy property in Islamabad or Rawalpindi",
    category: "Papers & law",
    cover: "papers",
    excerpt: "Which papers to ask for, what each one tells you, and where to confirm them before any money changes hands.",
    body: `A good price means little if the seller can't pass the property on to you. Ask for the papers before you talk about a discount, and confirm them at the office that issued them.

## Start with who owns it

The name on the papers should match the seller's CNIC. If somebody else is selling for the owner, ask for the power of attorney and confirm it with the owner directly. If the property was inherited, every heir has to agree to the sale.

## The papers you will hear about

- Registry: the sale deed recorded with the registrar. Ask for the earlier deeds too, so the chain of owners has no gap.
- Intiqal: the change of owner in the land record. A registry without it is unfinished business.
- Allotment letter: the development authority or society gave this plot to a person.
- Transfer letter: the plot moved from one owner to another in the society's books.
- No demand certificate: no dues are left on the property.

## Confirm it at the source

Take the plot number to the office that keeps the record: the development authority, the society office or the land record office. Ask whether the owner, size and plot number match, and whether there are dues, a loan or a court case on it.

## Before you pay a token

Write down the price, the dates and what happens if either side walks away. Pay through a bank so there is a record. For the final deed, have a property lawyer read everything first.`,
  },
  {
    slug: "marla-kanal-square-feet-explained",
    title: "Marla, kanal and square feet: how to compare two plots fairly",
    category: "Buying guide",
    cover: "marla",
    excerpt: "A marla is not the same size everywhere. Here is how to compare two properties without being caught out.",
    body: `Two plots can both be called 10 marla and still have a different size. Before you compare prices, put both in square feet.

## What the units mean

Twenty marla make one kanal. That part is the same everywhere. The size of one marla is not: the traditional figure is 272.25 square feet, while many societies use 250 or 225.

## How to compare

- Ask for the plot's length and width in feet and multiply them.
- Divide the price by that number to get a price per square foot.
- Do the same for the other plot, then compare the two.

## Where it makes a difference

At 225 square feet to a marla, a 10 marla plot is 2,250 square feet. At 272.25 it is over 2,700. That is a fifth more land under the same name.

## Flats and shops

These are sold by covered area. Ask whether the figure includes a share of the stairs, lifts and corridors, because the space inside your own door can be a good deal smaller.`,
  },
  {
    slug: "what-to-look-for-on-a-house-visit",
    title: "What to look for when you visit a house",
    category: "Buying guide",
    cover: "visit",
    excerpt: "Photos show the best side. Use this short list to see the rest while you are standing in the house.",
    body: `Go in daylight, and if you like the house, go again in the evening. Traffic, parking and noise change through the day.

## Outside

- Is the street paved, and does rainwater drain away from the gate?
- Are there cracks that run across walls or start at the corners of windows?
- Does the house sit lower than the road?

## Inside

- Open every tap, and ask where the water comes from and how often it arrives.
- Look at ceilings under bathrooms and the top floor for damp patches and fresh paint.
- Switch on the lights and check that the gas and electricity meters belong to this house.

## Ask the neighbours

They know about water shortages, load shedding and disputes over boundaries. Five minutes at the next gate can tell you more than an hour with a seller.

## Before you leave

Take your own photos, note the meter numbers and ask to see the papers. A serious seller will not mind.`,
  },
  {
    slug: "plot-file-or-plot-with-possession",
    title: "Plot file or plot with possession: know what you are paying for",
    category: "Papers & law",
    cover: "file",
    excerpt: "A file is cheaper for a reason. What it gives you, what it doesn't, and the questions to ask first.",
    body: `A file and a plot can carry the same size and the same society's name, at very different prices. The difference is what you can do with it on the day you pay.

## What a file is

A file is a claim to a plot in a scheme. Often the plot has no number yet, because the land is still being bought or developed. You can't build on it, and there is no fixed date when you can.

## What possession means

With possession, the plot has a number, its corners are marked on the ground and the society or authority lets you build. You can stand on it.

## Questions to ask about a file

- Is the scheme approved, and by whom? Confirm it with the authority, not with the dealer.
- How many installments and development charges are left?
- Has the plot been balloted? If not, when is the ballot expected?
- Does the society's office confirm that this file is genuine and in the seller's name?

## Which one suits you

If you want to build soon, look for possession. A file only makes sense if you can wait for years and can afford for the plans to change.`,
  },
  {
    slug: "how-islamabad-sectors-work",
    title: "How Islamabad's sectors work, and how to choose between them",
    category: "Neighbourhoods",
    cover: "sectors",
    excerpt: "What a name like G-13/2 tells you, how planned sectors differ from housing societies, and how to compare areas before you buy.",
    body: `Addresses in Islamabad look like codes until you know the pattern. Once you do, a name like G-13/2 tells you roughly where a house is before you open a map.

## Reading the name

The letter is the row and the number is the position along it. E, F, G, H and I run roughly from the Margalla Hills side towards Rawalpindi, so an F sector is nearer the hills than an I sector. Numbers rise as you move west, so G-13 is further out than G-9.

The last digit is the sub-sector. Most residential sectors have four, numbered 1 to 4, around a central market called the markaz.

## Sectors and societies are different things

The sectors were planned by the Capital Development Authority (CDA). Many well-known areas are housing societies instead, each with its own office, rules and transfer process. Neither is better by default, but the place where you confirm the papers is different.

Not every sector is finished. Some still have streets without possession or services, so ask about the exact street and not only the sector.

## Where Rawalpindi comes in

Rawalpindi has no sector grid of this kind. Depending on the address, the authority may be the Rawalpindi Development Authority, a cantonment board or a society. Ask the seller which one keeps the record for the property.

## How to compare two areas

- Drive to work or school from each one at the time you would really travel.
- Ask residents about water, gas and electricity, and whether a new gas connection is possible.
- Look at what is planned next to the plot, not only what is there today.
- Compare prices for the same size and type of property, worked out per square foot.

## Make a short list

Choose two or three areas that fit your budget and your daily travel, then see several homes in each. Prices make more sense once you have seen what the same money buys a few streets away.`,
  },
];

async function main() {
  const store = await seedStore();
  if (!store) console.warn("No Cloudinary keys for the live database: articles are added without covers. Run again with the keys to add them.");
  let added = 0;
  for (const [i, { cover, ...a }] of ARTICLES.entries()) {
    const found = await prisma.blogPost.findUnique({ where: { slug: a.slug }, select: { id: true, coverUrl: true } });
    if (found && (found.coverUrl || !store)) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">${COVERS[cover]}</svg>`;
    const coverUrl = store ? (await store.putImage(await sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer(), "blog")).url : null;
    if (found) {
      await prisma.blogPost.update({ where: { id: found.id }, data: { coverUrl } });
      continue;
    }
    await prisma.blogPost.create({ data: { ...a, authorName: "LEADS team", coverUrl, published: true, publishedAt: new Date(Date.now() - (i * 9 + 2) * DAY) } });
    added++;
  }
  console.log(`Blog: ${added} articles added, ${ARTICLES.length - added} already there.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
