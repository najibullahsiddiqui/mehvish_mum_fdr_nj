import Link from "next/link";
import { MediaLibrary } from "@/components/MediaLibrary";

export const dynamic = "force-dynamic";

/** Direct link to every generated video: http://localhost:3132/library */
export default function LibraryPage() {
  return (
    <div className="min-h-screen bg-[#f6f5f2] p-4 text-stone-950 md:p-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <Link href="/" className="text-xs font-black text-stone-600">← Back to the studio</Link>
        <MediaLibrary />
      </div>
    </div>
  );
}
