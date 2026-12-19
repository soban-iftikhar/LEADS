const TEXT = {
  sent: { title: "We have your details.", text: "Thank you. Our team checks your property, then puts it on LEADS. We'll tell you on WhatsApp when it is live." },
  gone: { title: "This link doesn't work any more.", text: "Links stay open for 14 days. Reply to our WhatsApp message and we'll send you a new one." },
} as const;

/** What a seller sees after sending the form, or when its link has ended. */
export function FormMessage({ state }: { state: keyof typeof TEXT }) {
  return (
    <div className="fcard" role="status">
      <div className="view">
        <h1 className="ttl">{TEXT[state].title}</h1>
        <p className="sub">{TEXT[state].text}</p>
      </div>
    </div>
  );
}
