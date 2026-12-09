import { PageContainer } from "@/components/ui/page-container";
import { Spinner } from "@/components/ui/spinner";

/**
 * The first visit after a long gap reads every team of the group on the FSGT's site, one page a second
 * (decision 245): say so rather than show a blank screen. Later visits come from the cache.
 */
export default function Loading() {
  return (
    <PageContainer width="read" className="flex items-center gap-3 py-10 text-sm text-ink-muted">
      <Spinner />
      Lecture du site de la FSGT…
    </PageContainer>
  );
}
