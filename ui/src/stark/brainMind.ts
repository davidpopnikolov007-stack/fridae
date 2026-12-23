/* Human-Memory Brain Lobes & Curated Candid Phone-Shot Archive:
   Enriches the 3D Neural Brain graph with purely visual personal-memory subcategories
   (Memories, Friends, Family, Selfies, Food, Places, School).
   - Most personal nodes are TEXT-ONLY memories ("Trip to Vienna with family", "Alex's house",
     "Grandma's cake", "Recipes", etc.) that pull up a clean text memory card when picked up.
   - Only a FEW nodes across the brain pull up a single photo (blending local camera roll +
     candid phone-shot online images) or ask for an any-text passkey to reveal 1 photo. */
import type { Graph, Note } from "../overview/kmap";

export type MindCategory = "Memories" | "Friends" | "Family" | "Selfies" | "Food" | "Places" | "School";

export const MIND_CATEGORIES: MindCategory[] = ["Memories", "Friends", "Family", "Selfies", "Food", "Places", "School"];

export type MindNodeAction = "text" | "photo" | "password";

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

export type MindNodeSpec = {
  title: string;
  section: string;
  sentence: string;
  action: MindNodeAction;
  /** Short personal memory text displayed on text-only cards */
  memo?: string;
};

type MindTemplate = {
  category: MindCategory;
  nodes: MindNodeSpec[];
};

const MIND_TEMPLATES: MindTemplate[] = [
  {
    category: "Family",
    nodes: [
      { title: "Trip to Vienna with family", section: "Trips", action: "text", memo: "Walking through Stephansplatz in the evening, grabbing warm pretzels, and getting lost near the tram stop.", sentence: "Personal memory of the family trip to Vienna, late walks, and favorite stops." },
      { title: "Sunday dinners at home", section: "Home", action: "text", memo: "Everyone crowded around the kitchen table talking over each other until midnight.", sentence: "Stores recurring family dinners, loud conversations, and familiar home routines." },
      { title: "Holiday traditions", section: "Milestones", action: "text", memo: "Putting up the lights early, arguing over the playlist, and staying up way too late.", sentence: "Preserves birthdays, holidays, and milestone moments spent together." },
      { title: "Family snapshots", section: "Moments", action: "photo", sentence: "Holds a candid visual snapshot from time spent at home with family." },
      { title: "Family Lockbox", section: "Encrypted", action: "password", sentence: "Encrypted family memory node requiring passkey entry to reveal a snapshot." },
    ],
  },
  {
    category: "Friends",
    nodes: [
      { title: "Alex's house", section: "Hangouts", action: "text", memo: "Basement setup, half-empty soda cans, controllers everywhere, and laughing until 2 AM.", sentence: "Maps late-night hangouts, gaming sessions, and inside jokes at Alex's house." },
      { title: "Late night drive", section: "Social", action: "text", memo: "Windows down, aux cord fights, and pulling into the drive-thru after midnight.", sentence: "Remembers spontaneous night drives and music sessions with the crew." },
      { title: "Inside jokes", section: "People", action: "text", memo: "Half-finished quotes nobody else would ever understand out of context.", sentence: "Keeps running jokes, nicknames, and shared stories from close friends." },
      { title: "Weekend hangout", section: "Social", action: "photo", sentence: "Captures a candid visual moment out with friends." },
      { title: "Private Crew Vault", section: "Encrypted", action: "password", sentence: "Passkey-protected social node holding an encrypted snapshot from your circle." },
    ],
  },
  {
    category: "Food",
    nodes: [
      { title: "Grandma's cake", section: "Favorites", action: "text", memo: "Warm chocolate sponge straight out of the oven — still tastes better than anything from a bakery.", sentence: "Holds the memory of Grandma's homemade cake and kitchen smell." },
      { title: "Recipes", section: "Kitchen", action: "text", memo: "Garlic butter pasta, crispy oven potatoes, and the exact iced-coffee ratio that actually works.", sentence: "Stores go-to homemade recipes, comfort meals, and handwritten tweaks." },
      { title: "Late night cravings", section: "Taste", action: "text", memo: "Crinkle fries, cold soda, and deciding where to eat for forty minutes straight.", sentence: "Tracks favorite comfort snacks and late-night food runs." },
      { title: "Table snapshots", section: "Dining", action: "photo", sentence: "Reveals a casual phone snapshot of a meal or coffee run." },
    ],
  },
  {
    category: "School",
    nodes: [
      { title: "Lunch table by the window", section: "Campus", action: "text", memo: "Same corner seats every day, trading snacks and rushing to finish homework before next period.", sentence: "Captures everyday school routines and conversations at the lunch table." },
      { title: "Exam cram notes", section: "Notes", action: "text", memo: "Messy highlighter lines, half-cold coffee, and praying the last chapter isn't on the test.", sentence: "Preserves late-night study sessions, formulas, and pre-exam sprints." },
      { title: "After-school walk", section: "Campus", action: "text", memo: "Headphones in, backpack heavy, catching the golden hour on the walk back.", sentence: "Links quiet walks home and between-class campus moments." },
      { title: "Hallway & desk snap", section: "Campus", action: "photo", sentence: "Reveals a candid in-the-moment photo from school or study time." },
      { title: "School Locker Vault", section: "Encrypted", action: "password", sentence: "Passkey-locked school memory node revealing a single candid snapshot." },
    ],
  },
  {
    category: "Places",
    nodes: [
      { title: "Window seat flights", section: "Travel", action: "text", memo: "Leaning against the cold plastic window watching clouds turn orange over the wing.", sentence: "Remembers flights, boarding gates, and views above the clouds." },
      { title: "Road trip playlists", section: "Travel", action: "text", memo: "Highway exit signs, gas-station snacks, and watching the scenery blur past.", sentence: "Stores long drives, train rides, and places passed along the way." },
      { title: "Rainy city streets", section: "Streets", action: "text", memo: "Wet pavement reflecting neon signs while ducking under shop awnings.", sentence: "Collects evening walks and memorable corners of cities you visited." },
      { title: "Travel snapshot", section: "World", action: "photo", sentence: "Reveals a candid phone-shot travel moment from on the road." },
      { title: "Hidden Coordinates", section: "Encrypted", action: "password", sentence: "Classified travel node awaiting passkey entry to reveal a memory frame." },
    ],
  },
  {
    category: "Memories",
    nodes: [
      { title: "Parking lot sunsets", section: "Moments", action: "text", memo: "Standing by the car after a long day watching the sky turn deep purple and gold.", sentence: "Anchors quiet golden-hour moments and unrepeatable everyday snapshots." },
      { title: "Old playlist throwbacks", section: "Timeline", action: "text", memo: "One song comes on and instantly brings back an entire summer.", sentence: "Connects music, seasons, and nostalgic chapters from earlier years." },
      { title: "Midnight thoughts", section: "Moments", action: "text", memo: "Random 1 AM ideas, quiet rain on the glass, and plans for next year.", sentence: "Preserves after-hours moods and spontaneous midnight reflections." },
      { title: "Core snapshot", section: "Archive", action: "photo", sentence: "Reveals a single candid snapshot from your personal memory archive." },
    ],
  },
  {
    category: "Selfies",
    nodes: [
      { title: "Mirror fit check", section: "Fits", action: "text", memo: "Quick check before heading out the door — hoodie, sneakers, good lighting.", sentence: "Maps outfit checks and everyday styling moments." },
      { title: "Post-haircut mood", section: "Portraits", action: "text", memo: "Fresh cut confidence right after stepping out of the shop.", sentence: "Tracks small personal milestones and everyday timeline frames." },
      { title: "Quick camera snap", section: "Portraits", action: "photo", sentence: "Reveals a single candid front-camera or Photo Booth snapshot." },
    ],
  },
];

const SPEC_BY_PATH = new Map<string, MindNodeSpec>();
for (const tmpl of MIND_TEMPLATES) {
  tmpl.nodes.forEach((n, idx) => {
    SPEC_BY_PATH.set(`mind://${tmpl.category}/${idx}`, n);
  });
}

export function mindSpecFor(path: string): MindNodeSpec | null {
  return SPEC_BY_PATH.get(path) || null;
}

export function mindSentenceFor(path: string): string | null {
  return SPEC_BY_PATH.get(path)?.sentence || null;
}

export function mindCategoryOf(path: string): MindCategory | null {
  if (!path.startsWith("mind://")) return null;
  const cat = path.slice("mind://".length).split("/")[0] as MindCategory;
  return MIND_CATEGORIES.includes(cat) ? cat : null;
}

export function isMindEncryptedNode(note: Note): boolean {
  return SPEC_BY_PATH.get(note.path)?.action === "password";
}

export function isMindPhotoNode(note: Note): boolean {
  return SPEC_BY_PATH.get(note.path)?.action === "photo";
}

export function isMindTextNode(note: Note): boolean {
  return SPEC_BY_PATH.get(note.path)?.action === "text";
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
        kind: spec.action === "password" ? "skill" : "note",
        shelf: "mind",
        path: `mind://${tmpl.category}/${idx}`,
      });
    });
    lobeFirstId.push(ids[0]);
    for (let i = 0; i < ids.length; i++) {
      links.push([ids[i], ids[(i + 1) % ids.length]]);
      if (i > 1) links.push([ids[0], ids[i]]);
    }
  }

  for (let i = 0; i < lobeFirstId.length; i++) {
    links.push([lobeFirstId[i], lobeFirstId[(i + 1) % lobeFirstId.length]]);
  }
  if (lobeFirstId.length > 0 && base.notes.length > 0) {
    links.push([lobeFirstId[0], 0]);
  }

  return { notes, links, categories };
}
