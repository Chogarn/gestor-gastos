import { Loading, Skeleton } from "./Skeleton";

/** Lo que se ve un instante mientras arranca una página con pestañas (el `<Suspense>` que
 * pide `useSearchParams`, ver `lib/use-tab-param.ts`): misma columna que su `<main>`. */
export default function PageFallback() {
  return (
    <Loading className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-6">
      <Skeleton className="mx-auto h-10 w-full max-w-lg" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </Loading>
  );
}
