/**
 * Said at the top of every console page to an operator whose sign-in is too old for a change. A session
 * lasts for as long as it is used, so reading goes on as it was, and a change asks for a sign-in from the
 * last `hours`. `href` signs them in again and returns them to the page they are on.
 */
export function SignInAgainNotice({ href, hours }: { href: string; hours: number }) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pt-4 md:px-6">
      <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-card border border-hairline bg-card px-4 py-2.5 text-[13px]">
        <p>
          <span className="font-medium">You can read everything here.</span>{" "}
          <span className="text-muted-foreground">To change something, sign in again. Your last sign-in was more than {hours} hours ago.</span>
        </p>
        <a href={href} className="shrink-0 font-medium underline underline-offset-4">Sign in again</a>
      </div>
    </div>
  );
}
