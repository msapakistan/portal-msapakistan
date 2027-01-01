/** Shown while the files of a page arrive. */
export const PageLoading = () => (
  <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading the page">
    <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-[#138A73]" />
  </div>
);
