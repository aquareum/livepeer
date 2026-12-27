import { ActivityStoryView, type Story } from "@livepeer/console";
import { ConsoleLink } from "@/components/console";

const A = "Adam Soffer", M = "Maya Chen", N = "Night watch";
const at = (day: number, time: string) => `2026-12-${day}T${time}:00-05:00`;
const api = "/console/api", team = "/console/team";
const facts = (id: string, from?: string): Story["facts"] => [...(from ? [["From", from] as const] : []), ["ID", id, "code"]];
const stories: Story[] = [
  { id: "1", at: at(27, "10:53"), who: A, kind: "money", said: ["added $2.00 to ", { name: "Main fund", href: "/console/funding" }], facts: facts("AaKuFbI2df6bEtLXw7Bskg") },
  { id: "2", at: at(27, "05:42"), who: A, kind: "keys", said: ["added $4.00 to the key ", { name: "Test", href: api }], facts: facts("key_e2ea8429ac794c30982f744ed84ade12") },
  { id: "3", at: at(27, "05:33"), who: A, kind: "keys", said: ["made the key ", { name: "Test", href: api }, " with a budget of $2.00"], facts: facts("key_e2ea8429ac794c30982f744ed84ade12") },
  { id: "4", at: at(27, "03:18"), who: N, agent: true, kind: "network", said: ["cancelled a stuck job"], facts: facts("job_8f21c07b5d") },
  { id: "5", at: at(26, "20:46"), who: A, kind: "money", said: ["set new people to start with $2.00"], facts: [] },
  { id: "6", at: at(26, "16:20"), who: M, kind: "network", said: ["approved ", { name: N, href: team }, "’s request to switch off ", { name: "Kling 2.5", href: "/console/models" }], facts: facts("kling-2.5", "Maya’s iPhone") },
  { id: "7", at: at(26, "14:05"), who: M, kind: "money", said: ["tried to add $10.00 to ", { name: "Main fund", href: "/console/funding" }], failed: "The payment provider didn’t answer. Nothing was added.", facts: facts("AaKuFbI2df6bEtLXw7Bskg") },
  { id: "8", at: at(26, "10:14"), who: A, kind: "keys", said: ["revoked 4 keys"], facts: [], each: [{ name: "Render farm", at: at(26, "10:14") }, { name: "Old website", at: at(26, "10:14") }, { name: "Staging", at: at(26, "10:10") }, { name: "Notice test", at: at(26, "10:10") }] },
  { id: "9", at: at(26, "10:06"), who: A, kind: "keys", said: ["sent a test notice for the key ", { name: "Notice test" }], facts: facts("key_7795db41311c4ffc8f98fcd62feec290") },
  { id: "10", at: at(26, "10:03"), who: A, kind: "keys", said: ["made the key ", { name: "Notice test" }, " with a budget of $0.50"], facts: facts("key_7795db41311c4ffc8f98fcd62feec290") },
  { id: "11", at: at(25, "18:31"), who: A, kind: "people", said: ["added the agent ", { name: N, href: team }, " to the team"], facts: facts("tag_q81LmzVn2c") },
  { id: "12", at: at(25, "17:12"), who: M, kind: "people", said: ["joined the team as a member"], facts: [] },
  { id: "13", at: at(25, "16:58"), who: A, kind: "people", said: ["invited someone to the team as a member"], facts: facts("inv_Jb20sPq7Rt") },
  { id: "14", at: at(25, "15:40"), who: A, kind: "settings", said: ["changed the instance’s name to ", { name: "Livepeer", href: "/console/settings" }], facts: [] },
];
export default function ActivityPage() {
  return <ActivityStoryView stories={stories} people={[A, M, N]} Link={ConsoleLink} />;
}
