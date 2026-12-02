import { Suspense } from "react";
import Marketplace from "@/components/marketplace";

export default async function Page({ params }: { params: Promise<{ route?: string[] }> }) {
  const { route = [] } = await params;
  return <Suspense fallback={<main className="container initial">Resaler</main>}>
    <Marketplace section={route[0] ?? "home"} id={route[1]} detail={route[2]} />
  </Suspense>;
}
