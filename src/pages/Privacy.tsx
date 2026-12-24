import { Page } from "@/components/ui/Header";

const parts: [string, string][] = [
  ["What’s stored", "Your name, email address and an encrypted form of your password if you make an account. For each gift: the message, the name you typed, your picture if you added one, and how it was wrapped."],
  ["Who can read a message", "If a space has an opening day, nobody can before it, not even the owner. After that, or at any time in a space set to open any time, only the person the space belongs to. Whoever runs this site’s database has the technical ability to see what’s in it, as with any website."],
  ["If you leave a gift", "You don’t need an account. An anonymous gift is saved with no name at all. A random label is kept in your browser so the space can count one gift per person, and your network address is scrambled and used only to stop spam."],
  ["Pictures", "They’re shrunk on your phone before upload, which also removes the location a camera may have saved in them."],
  ["No tracking", "There are no adverts, no analytics and no third-party trackers."],
  ["Deleting", "Owners can delete a gift, a space or their whole account at any time. It’s removed straight away."],
];
export default function Privacy() {
  return <Page><h1 className="pt-4 text-[2.8rem]">Privacy</h1><dl className="mt-6 space-y-6">{parts.map(([t, d]) => <div key={t}><dt className="font-display text-[1.45rem]">{t}</dt><dd className="mt-1 text-frost/85">{d}</dd></div>)}</dl></Page>;
}
