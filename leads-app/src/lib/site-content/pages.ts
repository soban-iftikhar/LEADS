import { area, link, pick, rows, show, text, type ContentOf, type SitePage } from "./fields";

/**
 * Everything on the two public sites that staff can change (Website in the admin, DR-55, DR-65): page by page,
 * section by section, in the order a visitor sees it. The form, the checks and the pages all read
 * this one list, so a new field here is all it takes to make another text changeable.
 */

const CITY = "{city} is the visitor's city";
const CITIES = "{cities} is the list of our cities";
const COUNTS = "Write a fixed value, or {properties}, {areas} or {cities} for the live number";

const seo = (title: string, description: string, hint?: string) => ({
  label: "SEO",
  title: "SEO",
  sub: "What search engines and shared links show",
  fields: { title: text("SEO Title", title, { max: 90, wide: true, hint }), description: area("Meta Description", description, { max: 180 }) },
});
const numbers = (value: { value: string; label: string }[], label = "Statistics") => ({
  label,
  title: "Statistics",
  sub: "The numbers shown on this page",
  fields: { items: rows("Numbers", "Add number", { value: text("Value", "", { max: 24 }), label: text("Label", "", { max: 40 }) }, value, { max: 4, hint: COUNTS }) },
});

export const NETWORKS = ["Facebook", "Instagram", "LinkedIn", "TikTok", "X", "YouTube"] as const;

const REASON_ICONS = [
  { value: "phone", label: "Phone" },
  { value: "chat", label: "Chat" },
  { value: "ruler", label: "Ruler" },
  { value: "map", label: "Map" },
  { value: "cash", label: "Money" },
  { value: "check", label: "Tick" },
  { value: "shield", label: "Shield" },
  { value: "house", label: "House" },
  { value: "heart", label: "Heart" },
  { value: "star", label: "Star" },
  { value: "clock", label: "Clock" },
  { value: "key", label: "Key" },
] as const;

const home = {
  label: "Home Page",
  icon: "home",
  site: "buyer",
  path: "/",
  sections: {
    header: {
      label: "Header",
      title: "Header Content",
      sub: "The top bar and the menu, on every page. The footer and the Contact page show the same office",
      fields: {
        officeName: text("Office Name", "", { group: "Top Bar: Company Office", optional: true, max: 80 }),
        email: text("Email", "", { optional: true, format: "email" }),
        phone: text("Phone", "", { optional: true, max: 40, format: "phone" }),
        whatsapp: text("WhatsApp", "", { optional: true, max: 40, format: "phone" }),
        country: text("Country", "", { optional: true, max: 60 }),
        city: text("City", "", { optional: true, max: 60 }),
        office: text("Address", "", { optional: true, max: 200 }),
        days: text("Days", "", { optional: true, max: 60 }),
        hours: text("Hours", "", { optional: true, max: 80 }),
        social: rows("Social links", "Add platform", { name: pick("Platform Name", NETWORKS[0], NETWORKS.map((n) => ({ value: n, label: n }))), href: link("URL", "") }, [], { group: "Top Bar: Social Media", min: 0, max: NETWORKS.length, unique: "name" }),
        map: text("Map Search", "Map search", { group: "Menu", max: 24 }),
        blog: text("Blog", "Blog", { max: 24 }),
        about: text("About Us", "About us", { max: 24 }),
        contact: text("Contact", "Contact", { max: 24 }),
        sell: text("Sell Button", "Sell with LEADS", { max: 28 }),
        signIn: text("Sign In Button", "Sign in", { max: 20 }),
      },
    },
    hero: {
      label: "Hero",
      title: "Hero",
      sub: "The first thing a visitor reads",
      fields: {
        eyebrow: text("Small Line", "{count} properties for sale in {city}", { hint: `${CITY}, {count} the live number` }),
        title: text("Title", "Find your next property in", { max: 80 }),
        highlight: text("Highlighted Words", "{city}.", { max: 40 }),
        text: area("Text", "Houses, flats, plots and commercial property. Search by area, size and price, see it on the map and talk to the seller directly."),
        primary: text("First Button", "Browse properties", { max: 30 }),
        secondary: text("Second Button", "Explore the map", { max: 30 }),
      },
    },
    stats: numbers([
      { value: "{properties}", label: "Properties for sale" },
      { value: "{areas}", label: "Areas covered" },
      { value: "PKR 0", label: "Fee for buyers" },
    ]),
    headings: {
      label: "Section Headings",
      title: "Section Headings",
      sub: "The rows of properties under the hero",
      fields: {
        residentialTitle: text("Residential: Title", "Residential properties"),
        residentialSub: text("Residential: Line", "Flats and houses, newest first", { optional: true }),
        commercialTitle: text("Commercial: Title", "Commercial properties"),
        commercialSub: text("Commercial: Line", "Shops, offices and buildings, newest first", { optional: true }),
        landTitle: text("Plots: Title", "Plots"),
        landSub: text("Plots: Line", "Residential and commercial plots, newest first", { optional: true }),
        seeAll: text("Link to All", "See all {count}", { max: 30 }),
        empty: text("When a Row Is Empty", "New listings appear here as soon as they go live."),
      },
    },
    reasons: {
      label: "Why LEADS",
      title: "Why LEADS",
      sub: "The dark band of points, also shown on About Us",
      fields: {
        show: show(),
        items: rows("Points", "Add point", { icon: pick("Icon", "check", REASON_ICONS), title: text("Title", "", { max: 40 }), text: text("Text", "", { max: 140 }) }, [
          { icon: "phone", title: "Talk to the seller", text: "Call or WhatsApp the owner, agent or agency directly." },
          { icon: "ruler", title: "Same facts everywhere", text: "Type, size, area and price on every listing, so homes compare easily." },
          { icon: "map", title: "See the location", text: "Every property on a map, with masjids, schools and markets around it." },
          { icon: "cash", title: "Free for buyers", text: "No fee and no commission, from search to visit." },
        ], { max: 4 }),
      },
    },
    blog: {
      label: "Blog",
      title: "Blog",
      sub: "The newest blogs on the home page. The blogs themselves are in the menu under Blog",
      fields: {
        show: show(),
        title: text("Title", "From our blog"),
        text: text("Text", "Short guides for buying property with fewer surprises", { optional: true }),
        all: text("Link to All", "All articles", { max: 30 }),
      },
    },
    cta: {
      label: "CTA",
      title: "Contact Form",
      sub: "The box at the end of the home page where a visitor writes to us",
      fields: {
        show: show(),
        title: text("Title", "Tell us what you are looking for"),
        text: text("Text", "Send a message and our team will reply on your mobile number.", { max: 200 }),
        points: rows("Points", "Add point", { text: text("Text", "", { max: 90 }) }, [{ text: "Help finding a home that fits your budget" }, { text: "Questions about papers and transfer" }, { text: "Free for buyers, always" }], { max: 5 }),
      },
    },
    footer: {
      label: "Footer",
      title: "Footer",
      sub: "On every page of the buyer site",
      fields: {
        browse: text("Links Heading", "Browse property for sale"),
        text: area("Text Under the Logo", "Homes, plots and commercial property in {cities}. Free for buyers.", { hint: CITIES }),
        buy: text("First Column", "Buy", { max: 24, group: "Column Headings" }),
        cities: text("Second Column", "Cities", { max: 24 }),
        sell: text("Third Column", "Sell", { max: 24 }),
        company: text("Fourth Column", "Company", { max: 24 }),
        contact: text("Fifth Column", "Contact", { max: 24 }),
        copyright: text("Last Line", "© {year} LEADS", { max: 80, hint: "{year} is this year" }),
      },
    },
    chat: {
      label: "Chat Links",
      title: "Chat Links",
      sub: "What is already typed when a visitor opens WhatsApp from our site",
      fields: { message: area("WhatsApp Message", "Assalam o alaikum, I have a question about LEADS.", { max: 200 }) },
    },
    seo: seo("Property for sale in {city} | LEADS", "Houses, flats, plots and shops for sale in {city}. Compare prices and contact sellers directly. Free for buyers.", CITY),
  },
} satisfies SitePage;

const listings = {
  label: "Listings",
  icon: "house",
  site: "buyer",
  path: "/islamabad",
  sections: {
    results: {
      label: "Results",
      title: "Search Results",
      sub: "The page with the filters, as a list or a map",
      fields: {
        title: text("Title", "{count} {what} for sale in {city}", { hint: "{what} is what they search, like houses" }),
        empty: text("When Nothing Matches", "No properties match. Try removing a filter."),
        reset: text("Reset Button", "Reset filters", { max: 30 }),
      },
    },
    saved: {
      label: "Saved Homes",
      title: "Saved Homes",
      sub: "The page behind the heart",
      fields: {
        title: text("Title", "Saved homes", { max: 60 }),
        signedOut: text("Before Signing In", "Sign in with your phone to see the homes you saved and the visits you asked for.", { max: 200 }),
        emptyTitle: text("Empty: Title", "No saved homes yet"),
        emptyText: text("Empty: Text", "Press the heart on a property to keep it here."),
      },
    },
    seo: seo("{what} for sale in {city}", "{what} for sale in {city}. Compare prices and sizes, see them on the map and contact sellers directly.", "{what} is what they search, like Houses"),
  },
} satisfies SitePage;

const about = {
  label: "About Us",
  icon: "people",
  site: "buyer",
  path: "/about",
  sections: {
    hero: {
      label: "Hero",
      title: "Hero",
      sub: "The top of the page",
      fields: {
        eyebrow: text("Small Line", "About LEADS", { max: 60 }),
        title: text("Title", "Property in {cities},", { hint: CITIES }),
        highlight: text("Highlighted Words", "straight from the seller.", { max: 60 }),
        text: area("Text", "LEADS brings houses, flats, plots and commercial property from owners, agents and agencies into one place. Every listing shows the same facts, so you can compare them and talk to the seller directly."),
      },
    },
    stats: numbers([
      { value: "{properties}", label: "Properties for sale" },
      { value: "{areas}", label: "Areas covered" },
      { value: "{cities}", label: "Cities" },
      { value: "PKR 0", label: "Fee for buyers" },
    ]),
    steps: {
      label: "How It Works",
      title: "How It Works",
      sub: "Numbered steps",
      fields: {
        show: show(),
        title: text("Title", "How it works"),
        items: rows("Steps", "Add step", { title: text("Title", "", { max: 60 }), text: text("Text", "", { max: 200 }) }, [
          { title: "The seller lists it", text: "An owner, agent or agency adds the property with photos, size, area and price." },
          { title: "We review it", text: "Our team reads the listing and asks the seller for anything that is missing." },
          { title: "It goes live", text: "Buyers find it by area, size and price, or on the map." },
          { title: "You talk directly", text: "Call, WhatsApp or ask for a visit. The seller answers you, not us." },
        ], { max: 8 }),
      },
    },
    promise: {
      label: "What Buyers Get",
      title: "What Buyers Get",
      sub: "The points come from Home Page > Why LEADS",
      fields: { show: show(), title: text("Title", "What buyers get") },
    },
    cta: {
      label: "CTA",
      title: "CTA",
      sub: "The dark box at the end",
      fields: { show: show(), title: text("Title", "Ready to look around?"), text: text("Text", "Search by area, size and price. It is free.", { max: 200 }), button: text("Button", "Browse properties", { max: 30 }) },
    },
    seo: seo("About us and FAQs", "How LEADS works for buyers and sellers, and answers to what buyers ask most."),
  },
} satisfies SitePage;

const questions = {
  label: "Questions",
  icon: "info",
  site: "buyer",
  path: "/about#faq",
  sections: {
    heading: {
      label: "Heading",
      title: "Heading",
      sub: "Beside the questions on About Us",
      fields: { show: show(), title: text("Title", "Questions buyers ask"), more: text("Line Under the Topics", "Didn't find it?", { max: 80 }), button: text("Link to Contact", "Ask our team", { max: 30 }) },
    },
    list: {
      label: "Questions",
      title: "Questions and Answers",
      sub: "Questions with the same topic are shown together",
      fields: {
        items: rows("Questions", "Add question", { topic: text("Topic", "", { max: 24 }), q: text("Question", "", { max: 140 }), a: area("Answer", "", { max: 600 }) }, [
          { topic: "Buying", q: "Do buyers pay anything?", a: "No. Searching, seeing a seller's number and booking a visit are free. LEADS does not take a commission from buyers. Sellers pay us for their listing packages." },
          { topic: "Buying", q: "Do I talk to LEADS or to the seller?", a: "To the seller. Show number, WhatsApp and Email connect you directly to the owner, agent or agency who listed the property." },
          { topic: "Buying", q: "How do I book a visit?", a: "Open the property and press Schedule a Visit. Pick one of the next 7 days and a time. The seller gets your request and confirms it with you." },
          { topic: "Buying", q: "Should I pay token money before visiting?", a: "No. Visit the property and see the original papers first. If a seller asks for money before that, file a complaint and we will look into it." },
          { topic: "Listings", q: "Does LEADS visit the properties or verify the papers?", a: "No. The details come from the seller. Visit the property yourself, and before you pay verify the papers at the CDA, RDA, registrar or society office." },
          { topic: "Listings", q: "Which papers should I ask the seller for?", a: "The registry and intiqal, the transfer letter or the allotment letter, and the seller's CNIC. Ask for the originals, not photocopies." },
          { topic: "Listings", q: "Where does the price comparison come from?", a: "From asking prices per marla in the same area over the last 90 days. When there is not enough data for an area, we leave the comparison out." },
          { topic: "Listings", q: "A listing is wrong or already sold. What can I do?", a: "File a complaint on the Contact page with the listing number. You get a reference straight away, and we pause or remove listings that turn out to be wrong." },
          { topic: "Account", q: "Why do you verify my phone?", a: "So sellers only hear from real buyers. You enter a code we send on WhatsApp once, and after that every contact button works." },
          { topic: "Account", q: "Who can see my number?", a: "Only the seller you contact or ask for a visit." },
          { topic: "Account", q: "Where are the homes I saved?", a: "Press the heart at the top of any page. Saved homes are kept with your phone number, so they are there on your other devices too." },
        ], { max: 40 }),
      },
    },
  },
} satisfies SitePage;

const blog = {
  label: "Blog Page",
  icon: "doc",
  site: "buyer",
  path: "/blog",
  sections: {
    hero: {
      label: "Hero",
      title: "Hero",
      sub: "The top of the blog page",
      fields: { title: text("Title", "Blog", { max: 80 }), text: area("Text", "Papers, sizes, visits and prices, explained in a few minutes each.") },
    },
    headings: {
      label: "Section Headings",
      title: "Section Headings",
      sub: "Small texts around the blogs",
      fields: { more: text("Under a Blog", "More articles", { max: 60 }), all: text("Link to All", "All articles", { max: 30 }), emptyTitle: text("No Blogs: Title", "No articles yet"), emptyText: text("No Blogs: Text", "The first ones are on their way.") },
    },
    seo: seo("Blog: guides for buying property", "Short guides on papers, sizes, visits and prices for people buying property in Islamabad and Rawalpindi."),
  },
} satisfies SitePage;

const contact = {
  label: "Contact",
  icon: "phone",
  site: "buyer",
  path: "/contact",
  sections: {
    hero: {
      label: "Hero",
      title: "Hero",
      sub: "The top of the page",
      fields: { title: text("Title", "Talk to our team", { max: 80 }), text: area("Text", "Ask about a property, get help with your account, or tell us when a listing is wrong.") },
    },
    channels: {
      label: "Channels",
      title: "Channel Names",
      sub: "The boxes beside the form. The numbers and the address are in Home Page > Header",
      fields: { whatsapp: text("WhatsApp", "WhatsApp", { max: 30 }), phone: text("Phone", "Call", { max: 30 }), email: text("Email", "Email", { max: 30 }), office: text("Office", "Office", { max: 30 }) },
    },
    complaints: {
      label: "Complaints",
      title: "Complaints",
      sub: "The box that says what happens after a complaint",
      fields: {
        show: show(),
        title: text("Title", "How we handle complaints"),
        items: rows("Steps", "Add step", { text: text("Text", "", { max: 160 }) }, [{ text: "You get a reference number straight away." }, { text: "We check the listing within 48 hours." }, { text: "Wrong listings are paused or removed, and we tell you." }], { max: 6 }),
      },
    },
    seo: seo("Contact us", "Ask the LEADS team a question or report a listing. Complaints get a reference straight away and are checked within 48 hours."),
  },
} satisfies SitePage;

const QA = { q: text("Question", "", { max: 140 }), a: area("Answer", "", { max: 600 }) };
const heading = (kicker: string, title: string, highlight: string) => ({
  kicker: text("Small Line", kicker, { max: 40 }),
  title: text("Title", title, { max: 100 }),
  highlight: text("Highlighted Words", highlight, { max: 40, optional: true }),
});

const sell = {
  label: "Sell Page",
  icon: "tag",
  site: "sell",
  path: "/",
  sections: {
    header: {
      label: "Header",
      title: "Header",
      sub: "The menu of the seller site",
      fields: { how: text("First Link", "How it works", { max: 24 }), pricing: text("Second Link", "Pricing", { max: 24 }), agencies: text("Third Link", "For agencies", { max: 24 }), faq: text("Fourth Link", "FAQ", { max: 24 }), login: text("Log In", "Log in", { max: 20 }), button: text("Button", "List your property", { max: 30 }) },
    },
    hero: {
      label: "Hero",
      title: "Hero",
      sub: "The first thing a seller reads",
      fields: {
        eyebrow: text("Small Line", "{cities}", { max: 80, hint: CITIES }),
        title: text("Title", "We find the buyers. You close the deal.", { max: 70 }),
        highlight: text("Highlighted Word", "buyers.", { max: 24, optional: true, hint: "One word of the title" }),
        text: area("Text", "List your house or plot. We message people who might buy it, and send you only the ones who say"),
        quote: text("Bold End of the Text", "\"yes, I'm interested.\"", { max: 60, optional: true }),
        primary: text("First Button", "List your property", { max: 30 }),
        secondary: text("Second Button", "See pricing", { max: 30 }),
      },
    },
    stats: {
      label: "Statistics",
      title: "Three Points",
      sub: "Under the buttons",
      fields: {
        items: rows("Points", "Add point", { title: text("Title", "", { max: 30 }), text: text("Text", "", { max: 60 }) }, [
          { title: "Real replies", text: "Only people who said yes" },
          { title: "Yours alone", text: "Each buyer goes to one seller" },
          { title: "60 days", text: "Or money back for the gap" },
        ], { max: 3 }),
      },
    },
    problem: {
      label: "Problem",
      title: "Problem",
      sub: "Selling on a portal, next to selling with LEADS",
      fields: {
        show: show(),
        ...heading("Sound familiar?", "Listing on a portal usually goes", "like this."),
        text: area("Text", "Lots of calls, very few visits. Most people are only checking prices, and your number ends up everywhere."),
        calls: rows("Portal: Calls", "Add call", { text: text("Text", "", { max: 40 }), time: text("Time", "", { max: 8 }) }, [
          { text: "Is it still available?", time: "09:12" },
          { text: "Final price kya hai?", time: "11:40" },
          { text: "Missed call", time: "13:05" },
          { text: "Just checking, thanks", time: "16:22" },
        ], { max: 4, group: "Side by side" }),
        oneTitle: text("Portal: First Title", "\"Is it still available?\"", { max: 60 }),
        oneText: text("Portal: First Text", "The same question, all day.", { max: 90 }),
        twoTitle: text("Portal: Second Title", "A busy month. Nothing sold.", { max: 60 }),
        twoText: text("Portal: Second Text", "Your time goes to people who were never going to buy.", { max: 90 }),
        threeAsk: text("LEADS: Our Message", "A 10 Marla house in G-13/2 matches what you're looking for. Interested?", { max: 120 }),
        threeReply: text("LEADS: Reply", "Ji, interested. Kab dekh sakte hain?", { max: 80 }),
        threeTitle: text("LEADS: Title", "LEADS turns it around.", { max: 60 }),
        threeText: text("LEADS: Text", "You don't wait for calls. You get people who already said yes.", { max: 120 }),
      },
    },
    steps: {
      label: "How It Works",
      title: "How It Works",
      sub: "The street that plays as visitors scroll",
      fields: {
        show: show(),
        ...heading("How it works", "Four steps. You only do", "the first."),
        text: area("Text", "After you list, our team and our system do the searching and messaging. You just answer the phone."),
        items: rows("Steps", "Add step", { who: pick("Who Does It", "You", [{ value: "You", label: "You" }, { value: "LEADS", label: "LEADS" }]), title: text("Title", "", { max: 40 }), text: text("Text", "", { max: 160 }) }, [
          { who: "You", title: "Add your property", text: "Price, size, location and a few good photos. We check it before it goes live, so buyers trust it." },
          { who: "LEADS", title: "We find likely buyers", text: "People who own similar homes nearby often want to move. We pick the best matches." },
          { who: "LEADS", title: "We message them", text: "A short WhatsApp about your property. We read every reply, so you never have to." },
          { who: "You", title: "You get the buyer", text: "When someone says yes, you get their name, number and what they said. Then it is your call." },
        ], { max: 4 }),
      },
    },
    lead: {
      label: "What You Get",
      title: "What You Get",
      sub: "Beside the picture of a lead",
      fields: {
        show: show(),
        ...heading("What you get", "This is what", "a lead"),
        end: text("End of the Title", "looks like.", { max: 40, optional: true }),
        text: area("Text", "A real person, their number, and exactly what they said. It shows up in your LEADS inbox and on your phone."),
        points: rows("Points", "Add point", { text: text("Text", "", { max: 90 }) }, [{ text: "Their name and phone number" }, { text: "Their reply, word for word" }, { text: "Their budget and when they want to buy" }, { text: "A bad lead? Report it and we give it back" }], { max: 6 }),
      },
    },
    promise: {
      label: "Promise",
      title: "Our Promise",
      sub: "The dark section with the money-back calculator",
      fields: { show: show(), kicker: text("Small Line", "Our promise", { max: 40 }), title: text("Title", "60 days. Or we pay you back."), text: area("Text", "Every package runs for 60 days. If we can't bring you all the buyers you paid for, you get money back for the ones we missed.") },
    },
    pricing: {
      label: "Pricing",
      title: "Pricing",
      sub: "Names, prices and leads come from Settings > Packages",
      fields: {
        ...heading("Pricing", "Pay for buyers,", "not for ads."),
        text: area("Text", "Pick how many leads you want. Listing your property is free."),
        badge: text("Badge", "Most chosen", { max: 24 }),
        button: text("Button", "Start with {package}", { max: 40, hint: "{package} is the package's name" }),
        plans: rows("What each package says", "Add package", { name: text("Package Name", "", { max: 40 }), line: text("Line", "", { max: 60 }), points: area("Points", "", { max: 300, hint: "One per line" }), popular: { ...show("Show the badge"), value: false } }, [
          { name: "Starter", line: "Try it on one property", points: "One property\n60-day delivery\nMoney back for missed leads", popular: false },
          { name: "Growth", line: "For a faster sale", points: "One property\nMatched first\n60-day delivery\nMoney back for missed leads", popular: true },
          { name: "Pro", line: "Big property, fast sale", points: "One property\nMatched first\n60-day delivery\nMoney back for missed leads", popular: false },
        ], { min: 0, hint: "A package without a row here shows its leads and the 60 days" }),
      },
    },
    agencies: {
      label: "Agencies",
      title: "Agencies",
      sub: "With the Owner and Agency switch",
      fields: {
        show: show(),
        ...heading("For agencies", "Many listings?", "One account."),
        agency: rows("Agency points", "Add point", { text: text("Text", "", { max: 90 }) }, [{ text: "All your listings in one account" }, { text: "One inbox, every lead tagged by property" }, { text: "A package per listing, all tracked in one place" }], { max: 5 }),
        owner: rows("Owner points", "Add point", { text: text("Text", "", { max: 90 }) }, [{ text: "List your house in about 10 minutes" }, { text: "Every buyer who says yes lands in your inbox" }, { text: "No agent in the middle unless you want one" }], { max: 5 }),
      },
    },
    questions: {
      label: "Questions",
      title: "Questions and Answers",
      sub: "Also published for search engines",
      fields: {
        show: show(),
        kicker: text("Small Line", "FAQ", { max: 40 }),
        title: text("Title", "Questions sellers ask us."),
        items: rows("Questions", "Add question", QA, [
          { q: "What exactly is a lead?", a: "A person who got our message about your property and replied that they are interested, or filled in the form we sent them. If they did not say yes, it is not a lead and you do not pay for it." },
          { q: "Will other sellers get the same buyer?", a: "No. Each lead is sold once, to you. We never sell it again." },
          { q: "What if you do not bring all my leads?", a: "Your package runs for 60 days. Whatever we could not deliver in that time comes back to you as money." },
          { q: "What if a lead is fake or useless?", a: "Report it from your inbox. If we agree, that lead goes back into your package." },
          { q: "Why do you check my listing first?", a: "People only reply to listings that look real. A complete listing with good photos gets you more yeses." },
          { q: "Which areas do you cover?", a: "{cities} for now." },
        ], { max: 30, hint: CITIES }),
      },
    },
    cta: {
      label: "CTA",
      title: "CTA",
      sub: "The yellow section at the end",
      fields: { show: show(), title: text("Title", "Your buyer might live one street away."), text: area("Text", "List your property today. Listing is free. You only pay when you want buyers."), button: text("Button", "List your property", { max: 30 }) },
    },
    footer: {
      label: "Footer",
      title: "Footer",
      sub: "On every page of the seller site",
      fields: { text: area("Text Under the Logo", "Buyers for your property in {cities}.", { hint: CITIES }), copyright: text("Last Line", "© {year} LEADS · Islamabad, Pakistan", { max: 80, hint: "{year} is this year" }) },
    },
    seo: seo("Sell your property in Islamabad and Rawalpindi | LEADS", "List your house or plot in Islamabad or Rawalpindi. LEADS messages people who might buy it and sends you the ones who reply yes."),
  },
} satisfies SitePage;

export const SITE = { home, listings, about, questions, blog, contact, sell };
export type SitePageKey = keyof typeof SITE;
export type SiteContent<K extends SitePageKey> = ContentOf<(typeof SITE)[K]>;
export const SITE_KEYS = Object.keys(SITE) as [SitePageKey, ...SitePageKey[]];

/** The two public sites, each with a screen of its own in the admin: /admin/website/buyer and /seller. */
export type PublicSite = SitePage["site"];
export const SITE_NAME: Record<PublicSite, string> = { buyer: "Buyer site", sell: "Seller site" };
export const siteOfSlug = (slug: string): PublicSite | null => (slug === "buyer" ? "buyer" : slug === "seller" ? "sell" : null);
export const pagesOf = (site: PublicSite): SitePageKey[] => SITE_KEYS.filter((k) => SITE[k].site === site);
