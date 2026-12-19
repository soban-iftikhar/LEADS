"use client";

/** Opens the chat from the page, with a question already asked if there is one. */
export function AskGhar({ children, question }: { children: React.ReactNode; question?: string }) {
  return (
    <button type="button" className="btn np" onClick={() => window.dispatchEvent(new CustomEvent("ghar-open", { detail: question }))}>
      {children}
    </button>
  );
}
