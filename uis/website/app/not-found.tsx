import Link from "next/link";
import { FlapText } from "@/components/common/FlapText";
import { StateMessage } from "@/components/common/StateMessage";

/** Any address that matches no page. */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-20">
      {/* The board shows the status code; the message below says it in words. */}
      <div className="text-[3.25rem]" aria-hidden="true">
        <FlapText text="404" />
      </div>
      <StateMessage tone="info" className="mt-6">
        <p className="font-semibold">We could not find that page.</p>
        <p className="mt-1">The link may be old or mistyped. If you followed a link inside TrackFlow, let TrackFlow Tech know.</p>
        <Link
          href="/"
          className="text-link mt-4 inline-flex text-sm"
        >
          Go to the homepage
        </Link>
      </StateMessage>
    </main>
  );
}
