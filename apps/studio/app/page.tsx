import { redirect } from "next/navigation";

/** Library is the only page here so far. */
export default function Home() {
  redirect("/library");
}
