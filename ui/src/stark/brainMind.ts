/* Human-Memory Brain Lobes:
   Enriches the 3D Neural Brain graph with purely visual personal-memory subcategories
   (Family, Friends, Selfies, Food, Memories, Places) so the brain visually maps out
   human life memories alongside knowledge notes, with real categorized local photos. */
import type { Graph, Note } from "../overview/kmap";

export type MindCategory = "Memories" | "Friends" | "Family" | "Selfies" | "Food" | "Places";

export const MIND_CATEGORIES: MindCategory[] = ["Memories", "Friends", "Family", "Selfies", "Food", "Places"];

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
      { title: "Vault Fragment", section: "Encrypted", sentence: "Encrypted personal memory cluster awaiting passkey authentication to view visual archive." },
    ],
  },
  {
    category: "Friends",
    nodes: [
      { title: "Squad Hangouts", section: "Social", sentence: "Maps group photos, inside jokes, and shared moments captured with close friends." },
      { title: "Weekend Nights", section: "Social", sentence: "Collects party scenes, outings, and spontaneous nights out with the crew." },
      { title: "Group Shots", section: "People", sentence: "Clusters multi-person photos and candid moments from time spent together." },
      { title: "Good Times", section: "Social", sentence: "Links celebratory highlights, concerts, and high-energy group memories." },
      { title: "Private Crew Vault", section: "Encrypted", sentence: "Passkey-protected social archive holding encrypted group photos from your gallery." },
    ],
  },
  {
    category: "Family",
    nodes: [
      { title: "Family Moments", section: "Home", sentence: "Holds close portraits and everyday snapshots shared with family." },
      { title: "Home Archive", section: "Home", sentence: "Connects familiar rooms, gatherings, and comforting memories from home." },
      { title: "Celebrations", section: "Milestones", sentence: "Preserves birthdays, holidays, and milestone moments captured together." },
      { title: "Close Circle", section: "People", sentence: "Links duo portraits and personal memories with the people closest to you." },
      { title: "Family Lockbox", section: "Encrypted", sentence: "Encrypted family memory node requiring passkey entry to browse visual records." },
    ],
  },
  {
    category: "Selfies",
    nodes: [
      { title: "Front Camera", section: "Portraits", sentence: "Indexes front-camera snapshots and quick self-portraits from your gallery." },
      { title: "Photo Booth", section: "Portraits", sentence: "Pulls candid laptop Photo Booth captures and spontaneous expressions." },
      { title: "Mirror Checks", section: "Fits", sentence: "Maps outfit checks, styling shots, and personal portrait frames." },
      { title: "Mood Snapshots", section: "Portraits", sentence: "Tracks shifting expressions, haircuts, and personal timeline frames." },
      { title: "Selfie Vault", section: "Encrypted", sentence: "Locked personal portrait archive awaiting passkey authentication." },
    ],
  },
  {
    category: "Food",
    nodes: [
      { title: "Food Cravings", section: "Taste", sentence: "Stores memorable meals, favorite dishes, and cravings captured on camera." },
      { title: "Restaurants", section: "Dining", sentence: "Maps dining spots, plated dishes, and table spreads from nights out." },
      { title: "Drinks & Coffee", section: "Cafes", sentence: "Collects coffee runs, cold drinks, and cafe stops across your visual archive." },
      { title: "Late Snacks", section: "Taste", sentence: "Preserves desserts, pizza runs, and late-night comfort food snapshots." },
      { title: "Secret Menu", section: "Encrypted", sentence: "Encrypted culinary memory node — enter any passkey to open the food gallery." },
    ],
  },
  {
    category: "Places",
    nodes: [
      { title: "Travel & Trips", section: "World", sentence: "Maps trips, flights, and memorable destinations captured along the way." },
      { title: "Sunsets & Sky", section: "Views", sentence: "Preserves horizons, clouds, oceans, and scenic outdoor views." },
      { title: "City Walks", section: "Streets", sentence: "Collects street photography, architecture, and neighborhoods you explored." },
      { title: "Nature & Pets", section: "Outdoors", sentence: "Connects outdoor trails, animals, and peaceful scenery from your gallery." },
      { title: "Hidden Coordinates", section: "Encrypted", sentence: "Classified location archive awaiting passkey entry to project visual frames." },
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

/* Merge the 6 human-memory subcategories purely visually into the 3D Brain graph. */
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
