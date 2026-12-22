import type { Metadata } from "next";
import { HomePage } from "@/components/marketing/home-page";

export const metadata: Metadata = {
  title: { absolute: "Supply Chain Investigation · Evidence-driven disruption response for garment factories" },
  description:
    "Connect supplier, inventory, production and logistics signals. Get evidence-backed impact, explicit uncertainty, and human-approved next steps.",
};

export default function Page() {
  return <HomePage />;
}
