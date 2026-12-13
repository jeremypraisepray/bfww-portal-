export function EmptyFamily({ email }: { email: string }) {
  return (
    <section className="px-5 pt-16">
      <h1 className="display text-[40px]">Almost there</h1>
      <p className="mt-4 text-[15px] leading-relaxed text-muted-dark">
        You&apos;re signed in as {email}, but no students are linked to this account yet. Break Free staff will connect your family, or message the studio if you think this is a mistake.
      </p>
    </section>
  );
}
