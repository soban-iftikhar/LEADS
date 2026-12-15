// The Privacy Policy and Terms and Conditions, shown on the buyer site at /privacy and /terms and linked
// from every site's footer and the signup form. Plain text: "## " starts a heading, "- " a list item.

export const LEGAL_UPDATED = "15 December 2026";

export type LegalDoc = { title: string; intro: string; body: string };

export const PRIVACY: LegalDoc = {
  title: "Privacy Policy",
  intro: "What LEADS collects, why, who can see it, how long we keep it, and how to ask us to change or remove it.",
  body: `LEADS helps people buy and sell property in Islamabad and Rawalpindi. Buyers browse listings for free. Owners, agents and agencies list property and pay for leads: people we contact on WhatsApp who say they are interested. This policy covers the buyer site, the seller site and the LEADS panel.

## What we collect

- Account details: your name, email address and a password, stored only as a one-way hash. Agencies also give an office address, phone and hours.
- Your phone number, when you verify it. We keep it encrypted, and a separate one-way fingerprint lets us find it without reading it.
- Listings: the details, photos and videos you add, and ownership papers, which only our review team can open.
- What you do as a buyer: saved properties, visit requests, and which sellers you asked to contact.
- Messages: WhatsApp messages we send and the replies we receive, and anything you send through our contact or complaint forms.
- Technical data: sign-in cookies, page speed measurements and error reports. We use no advertising cookies.

## Property ads from other websites

To find likely buyers, we read property ads that people have published on public property portals. From these we keep the ad details and the advertiser's phone number, encrypted. The number is deleted 60 days after the ad leaves the portal. If we contact you because of such an ad, reply STOP at any time and we will not message you again.

## How we use it

- To run your account, sign you in and keep it secure.
- To check listings before they go live.
- To contact likely buyers about a listing, and to deliver those who say yes to the seller who paid for them.
- To answer your questions and complaints.
- To keep the service working and to find and fix problems.

We do not sell your personal data.

## Who can see what

- Buyers see a listing's details, photos, area and the seller's name. A seller's phone number is shown only to a buyer who has verified their own number.
- A seller sees the name and phone number of each lead delivered to them. A lead is delivered to one seller only.
- Our staff see what they need for their work, under permissions set for each person.
- Companies that run parts of the service for us: hosting and database, photo storage, email, WhatsApp messaging (Meta) and Google sign-in. They may only use the data to provide that service to us.
- The authorities, when the law requires it.

## How long we keep it

We keep your account while you use it. When you delete your account, your name, email and phone number are removed, and records we must keep for payments are kept without them. Phone numbers taken from portal ads are deleted 60 days after the ad is gone.

## Your choices

- See and change your details in your account settings.
- Ask us for a copy of your data, or to correct or delete it.
- Reply STOP to any WhatsApp message from us, and we will add your number to our do-not-contact list.

## Security

Passwords are hashed and phone numbers encrypted. Sign-in uses short-lived, secure cookies, never stored where page scripts can read them. No system is perfectly secure, so if you notice anything wrong, tell us straight away.

## Changes and contact

If we change this policy, we will update the date at the top and, for important changes, tell account holders by email. For any question about your data, use our contact page.`,
};

export const TERMS: LegalDoc = {
  title: "Terms and Conditions",
  intro: "The rules for using LEADS as a buyer, an owner, an agent or an agency. By creating an account or using the site, you agree to them.",
  body: `## About LEADS

LEADS lists property for sale in Islamabad and Rawalpindi and finds likely buyers for sellers. We are not a party to any sale. Price, papers and payment between a buyer and a seller are agreed between them.

## Accounts

- You must give true details and keep your password private. You are responsible for what happens under your account.
- One person or business per account. Agents and agencies are checked by our team before their account opens.
- Signing up needs a confirmed email. Adding a listing, buying leads or making other changes also needs a verified WhatsApp number.
- We may suspend an account that breaks these terms, misleads buyers or puts others at risk.

## Listing a property

- You may list only property you own or are authorised to sell, and must be able to show the papers when we ask.
- The details, price and photos must be true and current. Photos must be yours or used with permission.
- Every listing is reviewed before it goes live, and we may refuse or remove one that is incomplete, misleading or unlawful.
- Mark a listing as sold or paused when it is no longer available.

## Leads and packages

- A lead is a person we contacted who said they are interested in your listing. Each lead goes to one seller only and is never sold again.
- Packages are bought per listing. The price and the number of leads are shown before you pay.
- Leads are delivered within the package's 60-day window. For leads we could not deliver in that time, you receive cashback as shown at checkout.
- If a lead was not genuine, report it from the lead page. Our team reviews every report.
- Use leads only to talk about the property they came from. Do not share or resell them, or add them to other marketing lists.

## Buyers

- Browsing is free. To see a seller's number or ask for a visit, verify your phone number.
- Contact sellers only about their property. Check the papers yourself, at the office that issued them, before paying anything.

## Things not allowed

- False, copied or duplicate listings, and listings for property that is not for sale.
- Spam, harassment, or contacting people who asked not to be contacted.
- Collecting data from the site with automated tools, or trying to get into accounts or systems that are not yours.

## Our responsibility

We work to keep listings accurate, but we do not guarantee any property, price, sale or buyer. LEADS is not liable for losses from dealings between buyers and sellers. Nothing in these terms limits rights you have under the law of Pakistan.

## Changes

We may update these terms. The date at the top shows the latest version, and account holders are told by email about important changes. Using LEADS after a change means you accept it.

## Contact

Questions about these terms can be sent through our contact page.`,
};
