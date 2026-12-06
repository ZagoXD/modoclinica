import Payment from "./payment";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plano?: string; site?: string }>;
}) {
  const selection = await searchParams;
  return (
    <Payment plan={selection.plano ?? "solo"} site={selection.site === "1"} />
  );
}
