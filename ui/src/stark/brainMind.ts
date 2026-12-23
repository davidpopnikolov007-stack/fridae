/* Human-Memory Brain Lobes & Curated Candid Phone-Shot Archive:
   Enriches the 3D Neural Brain graph with purely visual personal-memory subcategories
   (Memories, Friends, Family, Selfies, Food, Places, School) so the brain visually maps out
   human life memories alongside knowledge notes, blending local camera roll photos with
   candid, in-the-moment phone-shot online images. */
import type { Graph, Note } from "../overview/kmap";

export type MindCategory = "Memories" | "Friends" | "Family" | "Selfies" | "Food" | "Places" | "School";

export const MIND_CATEGORIES: MindCategory[] = ["Memories", "Friends", "Family", "Selfies", "Food", "Places", "School"];

export type CandidPhoto = {
  id: string;
  url: string;
  name: string;
  category: MindCategory;
};

/* Visually vetted candid, in-the-moment, phone-shot-style Creative Commons photos
   spanning travelling, school, food, friends, family, memories, and selfies. */
export const CANDID_ONLINE_PHOTOS: CandidPhoto[] = [
  // Travelling / Places
  { id: "web-pl-1", category: "Places", name: "Plane window clouds", url: "https://live.staticflickr.com/4100/4859765465_21428c377e_b.jpg" },
  { id: "web-pl-2", category: "Places", name: "Train window view", url: "https://live.staticflickr.com/3184/2872524855_4a2a9a937f.jpg" },
  { id: "web-pl-3", category: "Places", name: "Road trip car window", url: "https://live.staticflickr.com/3832/8924386518_8a9a1f8b60.jpg" },
  { id: "web-pl-4", category: "Places", name: "Airport gate waiting", url: "https://live.staticflickr.com/8019/7417171302_b7a21a5985_b.jpg" },
  // School
  { id: "web-sc-1", category: "School", name: "Classroom desks", url: "https://live.staticflickr.com/3712/13206931274_25fd745a68.jpg" },
  { id: "web-sc-2", category: "School", name: "Hallway lockers", url: "https://live.staticflickr.com/467/19797646540_02d3d7b538_b.jpg" },
  { id: "web-sc-3", category: "School", name: "Late-night study desk", url: "https://live.staticflickr.com/1345/1394783735_ee0c9f995d_b.jpg" },
  { id: "web-sc-4", category: "School", name: "Library study table", url: "https://live.staticflickr.com/7154/6561935761_8a403107e4_b.jpg" },
  { id: "web-sc-5", category: "School", name: "Campus walkway", url: "https://live.staticflickr.com/46/150799954_d90666bbeb_b.jpg" },
  // Food
  { id: "web-fd-1", category: "Food", name: "Iced coffee run", url: "https://live.staticflickr.com/65535/55696467779_4f752a26a3_z.jpg" },
  { id: "web-fd-2", category: "Food", name: "Diner burger and fries", url: "https://live.staticflickr.com/65535/55703330445_4df99225df_z.jpg" },
  // Friends
  { id: "web-fr-1", category: "Friends", name: "Couch hangout", url: "https://live.staticflickr.com/65535/55631170463_dff5551505_z.jpg" },
  { id: "web-fr-2", category: "Friends", name: "Scooter ride out", url: "https://live.staticflickr.com/65535/55684686334_7851972c54_z.jpg" },
  { id: "web-fr-3", category: "Friends", name: "Live show crowd", url: "https://live.staticflickr.com/65535/55713976765_da99c2ba6e_z.jpg" },
  // Family
  { id: "web-fm-1", category: "Family", name: "Couch dog moment", url: "https://live.staticflickr.com/65535/55719700035_fd78932e8b_z.jpg" },
  { id: "web-fm-2", category: "Family", name: "Home snapshot", url: "https://live.staticflickr.com/65535/55723600985_c016440cf4_z.jpg" },
  { id: "web-fm-3", category: "Family", name: "Holiday dinner plate", url: "https://live.staticflickr.com/65535/55723323784_cea9cf2b21_z.jpg" },
  // Memories
  { id: "web-mm-1", category: "Memories", name: "Rainy night car", url: "https://live.staticflickr.com/65535/55702561790_66eb62c868_z.jpg" },
  { id: "web-mm-2", category: "Memories", name: "Night carnival lights", url: "https://live.staticflickr.com/65535/55719857974_381a773757_z.jpg" },
  { id: "web-mm-3", category: "Memories", name: "Parking lot sunset", url: "https://live.staticflickr.com/65535/55719892365_cb68f90f38_z.jpg" },
  // Selfies
  { id: "web-sf-1", category: "Selfies", name: "Casual phone selfie", url: "https://live.staticflickr.com/65535/55722146060_ef32ff908b_z.jpg" },
];

type MindTemplate = {
  category: MindCategory;
  nodes: { title: string; section: string; sentence: string }[];
};

const MIND_TEMPLATES: MindTemplate[] = [
  {
    category: "Memories",
    nodes: [
      { title: "Core Memories", section: "Archive", sentence: "Anchors favorite moments and defining snapshots preserved in long-term visual memory." },
      { title: "Golden Hour", section: "Moments", sentence: "Captures warm twilight scenes and unrepeatable everyday snapshots from the camera roll." },
      { title: "Throwbacks", section: "Timeline", sentence: "Stores older highlights and nostalgic scenes linked across earlier chapters." },
      { title: "Late Nights", section: "Moments", sentence: "Preserves after-hours snapshots, quiet moods, and spontaneous midnight memories." },
      { title: "Vault Fragment", section: "Encrypted", sentence: "Encrypted personal memory node awaiting passkey authentication to reveal a visual frame." },
    ],
  },
  {
    category: "Friends",
    nodes: [
      { title: "Squad Hangouts", section: "Social", sentence: "Maps group photos, inside jokes, and shared moments captured with close friends." },
      { title: "Weekend Nights", section: "Social", sentence: "Collects outings, rides, and spontaneous nights out with the crew." },
      { title: "Group Shots", section: "People", sentence: "Clusters multi-person photos and candid moments from time spent together." },
      { title: "Good Times", section: "Social", sentence: "Links celebratory highlights, live shows, and high-energy group memories." },
      { title: "Private Crew Vault", section: "Encrypted", sentence: "Passkey-protected social node holding an encrypted snapshot from your circle." },
    ],
  },
  {
    category: "Family",
    nodes: [
      { title: "Family Moments", section: "Home", sentence: "Holds close portraits and everyday snapshots shared with family." },
      { title: "Home Archive", section: "Home", sentence: "Connects familiar rooms, gatherings, and comforting memories from home." },
      { title: "Celebrations", section: "Milestones", sentence: "Preserves birthdays, holidays, and milestone moments captured together." },
      { title: "Close Circle", section: "People", sentence: "Links duo portraits and personal memories with the people closest to you." },
      { title: "Family Lockbox", section: "Encrypted", sentence: "Encrypted family memory node requiring passkey entry to reveal a visual record." },
    ],
  },
  {
    category: "Selfies",
    nodes: [
      { title: "Front Camera", section: "Portraits", sentence: "Indexes front-camera snapshots and quick self-portraits from your gallery." },
      { title: "Photo Booth", section: "Portraits", sentence: "Pulls candid laptop Photo Booth captures and spontaneous expressions." },
      { title: "Mirror Checks", section: "Fits", sentence: "Maps outfit checks, styling shots, and personal portrait frames." },
      { title: "Mood Snapshots", section: "Portraits", sentence: "Tracks shifting expressions, haircuts, and personal timeline frames." },
      { title: "Selfie Vault", section: "Encrypted", sentence: "Locked personal portrait node awaiting passkey authentication." },
    ],
  },
  {
    category: "Food",
    nodes: [
      { title: "Food Cravings", section: "Taste", sentence: "Stores memorable meals, favorite dishes, and cravings captured on camera." },
      { title: "Restaurants", section: "Dining", sentence: "Maps dining spots, plated dishes, and table spreads from nights out." },
      { title: "Drinks & Coffee", section: "Cafes", sentence: "Collects coffee runs, cold drinks, and cafe stops across your visual archive." },
      { title: "Late Snacks", section: "Taste", sentence: "Preserves burgers, fries, and late-night comfort food snapshots." },
      { title: "Secret Menu", section: "Encrypted", sentence: "Encrypted culinary memory node — enter any passkey to reveal a snapshot." },
    ],
  },
  {
    category: "Places",
    nodes: [
      { title: "Travel & Flights", section: "World", sentence: "Maps flights, window views, and memorable trips captured along the way." },
      { title: "Road Trips", section: "Views", sentence: "Preserves car window shots, train rides, and scenic stretches on the move." },
      { title: "City Walks", section: "Streets", sentence: "Collects street snapshots, airports, and neighborhoods you passed through." },
      { title: "Outdoors", section: "Views", sentence: "Connects sunsets, skies, and open-air moments from your travels." },
      { title: "Hidden Coordinates", section: "Encrypted", sentence: "Classified travel node awaiting passkey entry to project a memory frame." },
    ],
  },
  {
    category: "School",
    nodes: [
      { title: "Classroom", section: "Campus", sentence: "Captures classroom desks, lectures, and everyday school moments." },
      { title: "Hallway Lockers", section: "Campus", sentence: "Maps between-class hallways, lockers, and quick campus snapshots." },
      { title: "Study Desk", section: "Notes", sentence: "Preserves late-night study sessions, notebooks, and exam cramming." },
      { title: "Library & Campus", section: "Campus", sentence: "Collects library tables, quad walks, and everyday student life." },
      { title: "School Locker Vault", section: "Encrypted", sentence: "Passkey-locked school memory node revealing a single candid snapshot." },
    ],
  },
];

const SENTENCE_BY_PATH = new Map<string, string>();
for (const tmpl of MIND_TEMPLATES) {
  tmpl.nodes.forEach((n, idx) => {
    SENTENCE_BY_PATH.set(`mind://${tmpl.category}/${idx}`, n.sentence);
  });
}

export function mindSentenceFor(path: string): string | null {
  return SENTENCE_BY_PATH.get(path) || null;
}

export function mindCategoryOf(path: string): MindCategory | null {
  if (!path.startsWith("mind://")) return null;
  const cat = path.slice("mind://".length).split("/")[0] as MindCategory;
  return MIND_CATEGORIES.includes(cat) ? cat : null;
}

export function isMindEncryptedNode(note: Note): boolean {
  return note.path.startsWith("mind://") && note.section === "Encrypted";
}

/* Merge the 7 human-memory subcategories purely visually into the 3D Brain graph. */
export function mergeMindGraph(base: Graph): Graph {
  const notes = base.notes.slice();
  const links = base.links.slice();
  const existingCats = new Set(base.categories || []);
  const categories = [...MIND_CATEGORIES, ...(base.categories || []).filter((c) => !MIND_CATEGORIES.includes(c as MindCategory))];
  const lobeFirstId: number[] = [];

  for (const tmpl of MIND_TEMPLATES) {
    if (existingCats.has(tmpl.category)) continue;
    const ids: number[] = [];
    tmpl.nodes.forEach((spec, idx) => {
      const id = notes.length;
      ids.push(id);
      notes.push({
        id,
        title: spec.title,
        group: tmpl.category,
        category: tmpl.category,
        section: spec.section,
        sectionKind: "section",
        kind: spec.section === "Encrypted" ? "skill" : "note",
        shelf: "mind",
        path: `mind://${tmpl.category}/${idx}`,
      });
    });
    lobeFirstId.push(ids[0]);
    // Connect nodes within each lobe like organic neural pathways
    for (let i = 0; i < ids.length; i++) {
      links.push([ids[i], ids[(i + 1) % ids.length]]);
      if (i > 1) links.push([ids[0], ids[i]]);
    }
  }

  // Bridge neighboring human-memory lobes subtly so electrical cascades flow naturally across the cortex
  for (let i = 0; i < lobeFirstId.length; i++) {
    links.push([lobeFirstId[i], lobeFirstId[(i + 1) % lobeFirstId.length]]);
  }
  if (lobeFirstId.length > 0 && base.notes.length > 0) {
    links.push([lobeFirstId[0], 0]);
  }

  return { notes, links, categories };
}
