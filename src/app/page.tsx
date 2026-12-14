import HomeClient from "@/components/site/HomeClient";
import { getHomeData, REVALIDATE_SECONDS } from "@/lib/server-data";

// Page régénérée toutes les 5 minutes avec les vraies données Firestore (SEO : contenu présent dans le HTML initial)
export const revalidate = REVALIDATE_SECONDS;

export default async function Home() {
  const initial = await getHomeData();
  return <HomeClient initial={initial} />;
}
