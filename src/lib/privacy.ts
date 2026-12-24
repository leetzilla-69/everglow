import type { PageSection } from "./types";

/** What the page says until the admin writes their own. */
export const DEFAULT_PRIVACY: PageSection[] = [  { title: "What’s stored", text: "Your name, email address and an encrypted form of your password if you make an account. For each gift: the message, the name you typed, your picture if you added one, and how it was wrapped." },
  { title: "Who can read a message", text: "If a space has an opening day, nobody can before it, not even the owner. After that, or at any time in a space set to open any time, only the person the space belongs to. Whoever runs this site’s database has the technical ability to see what’s in it, as with any website." },
  { title: "If you leave a gift", text: "You don’t need an account. An anonymous gift is saved with no name at all. A random label is kept in your browser so the space can count one gift per person, and your network address is scrambled and used only to stop spam." },
  { title: "Pictures", text: "They’re shrunk on your phone before upload, which also removes the location a camera may have saved in them." },
  { title: "No tracking", text: "There are no adverts, no analytics and no third-party trackers." },
  { title: "Deleting", text: "Owners can delete a gift, a space or their whole account at any time. It’s removed straight away." },
];
