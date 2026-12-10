import bcrypt from 'bcryptjs';
import { db } from './database.js';
import { computeMatchScore } from '../services/aiEngine.js';
import { encodeGeohash } from '../services/geohash.js';

// Official Google Places verified coordinates for St. Mary's Rehabilitation University (Deshmukhi, Telangana 508284)
const VERIFIED_CAMPUS_LOCATIONS = [
  {
    id: 'loc_smru_main',
    name: "St. Mary's Rehabilitation University",
    category: 'University',
    description: "Main campus of St. Mary's Rehabilitation University, Deshmukhi, Pochampally, Telangana.",
    address: 'Deshmukhi (V), Pochampally (M), Yadadri Bhongir, Telangana 508284, India',
    lat: 17.3315937,
    lng: 78.7240692,
    google_place_id: 'ChIJR5ugWtx-cicRbliB0FL6Bz8',
  },
  {
    id: 'loc_sm_integrated',
    name: "St. Mary's Integrated Campus Hyderabad",
    category: 'Campus',
    description: "St. Mary's Integrated Campus, Near Ramoji Film City, Deshmukhi Village.",
    address: 'Near Ramoji Film City, Deshmukhi (V), Pochampally (M), Telangana 508284, India',
    lat: 17.3315269,
    lng: 78.7264945,
    google_place_id: 'ChIJHcEUpTgLyzsR9HRsVIIHjmM',
  },
  {
    id: 'loc_sm_rehab_clinic',
    name: "Dr. Bharathi Rao's Rehabilitation Center",
    category: 'Rehabilitation Center',
    description: 'Advanced Comprehensive Rehabilitation Services building inside St. Mary’s campus.',
    address: "St. Mary's Group of Institutions, Deshmukhi, Telangana 508284, India",
    lat: 17.3314404,
    lng: 78.7260807,
    google_place_id: 'ChIJs4SsODILyzsRzuHL9eJYm4s',
  },
  {
    id: 'loc_sm_smec',
    name: "St. Mary's SMEC Block",
    category: 'Academic Block',
    description: "SMEC Academic Block at St. Mary's Group of Institutions, Deshmukhi.",
    address: "St. Mary's Group of Institutions, Deshmukhi, Telangana 508284, India",
    lat: 17.3311781,
    lng: 78.7286948,
    google_place_id: 'ChIJfQN1M0ELyzsRdYmPo2Dw3jA',
  },
  {
    id: 'loc_sm_eng',
    name: "St. Mary's Engineering College",
    category: 'College',
    description: "St. Mary's Engineering College campus wing, Deshmukhi.",
    address: 'Deshmukhi (V), Pochampally (M), Telangana 508284, India',
    lat: 17.3308575,
    lng: 78.7288404,
    google_place_id: 'ChIJPxml5MKhyzsRT7x-65hPKiY',
  },
];

export function seedDemoData(): void {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  // Always ensure verified Google campus locations are seeded
  const insertLoc = db.prepare(
    `INSERT OR IGNORE INTO campus_locations (
      id, name, category, description, address, lat, lng, geohash, google_place_id, verified, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'system', ?, ?)`
  );
  for (const loc of VERIFIED_CAMPUS_LOCATIONS) {
    insertLoc.run(
      loc.id,
      loc.name,
      loc.category,
      loc.description,
      loc.address,
      loc.lat,
      loc.lng,
      encodeGeohash(loc.lat, loc.lng, 7),
      loc.google_place_id,
      hoursAgo(72),
      hoursAgo(72)
    );
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = 'maya@reclaim.ai'").get();
  if (existing) {
    // If legacy demo data from before St. Mary's University migration exists, migrate demo reports cleanly
    const legacyDemo = db
      .prepare("SELECT id FROM reports WHERE id = 'rep_demo_lost_wallet' AND location_lat > 30")
      .get();
    if (!legacyDemo) return;
    db.prepare('DELETE FROM ai_matches WHERE is_demo = 1').run();
    db.prepare('DELETE FROM notifications WHERE user_id IN (?, ?)').run('usr_demo_owner', 'usr_demo_finder');
    db.prepare('DELETE FROM reports WHERE is_demo = 1').run();
    db.prepare("UPDATE users SET campus = ? WHERE is_demo = 1").run("St. Mary's Rehabilitation University");
  }

  const demoPassHash = bcrypt.hashSync('DemoPass123!', 10);

  // Demo users: Owner (Maya), Finder (Liam)
  const users = [
    {
      id: 'usr_demo_owner',
      name: 'Maya Lin',
      email: 'maya@reclaim.ai',
      password_hash: demoPassHash,
      role: 'user',
      avatar_url: '',
      phone: '+91 98480 11234',
      campus: "St. Mary's Rehabilitation University",
      preferred_contact: 'in_app',
      is_demo: 1,
    },
    {
      id: 'usr_demo_finder',
      name: 'Liam Brooks',
      email: 'liam@reclaim.ai',
      password_hash: demoPassHash,
      role: 'user',
      avatar_url: '',
      phone: '+91 98480 44512',
      campus: "St. Mary's Rehabilitation University",
      preferred_contact: 'in_app',
      is_demo: 1,
    },
  ];

  const insertUser = db.prepare(
    `INSERT OR IGNORE INTO users (
      id, name, email, password_hash, role, avatar_url, phone, campus, preferred_contact, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const u of users) {
    insertUser.run(
      u.id,
      u.name,
      u.email,
      u.password_hash,
      u.role,
      u.avatar_url,
      u.phone,
      u.campus,
      u.preferred_contact,
      u.is_demo,
      hoursAgo(72)
    );
  }

  // Realistic fictional sample reports anchored to verified St. Mary's University campus coordinates
  const reports = [
    {
      id: 'rep_demo_lost_wallet',
      user_id: 'usr_demo_owner',
      type: 'lost',
      title: 'Black Pebbled Leather Wallet',
      category: 'Wallet',
      description:
        'Slim black pebbled leather bifold wallet with subtle silver edge stitching. Left it near the reading hall desk while reviewing notes.',
      brand: 'Bellroy',
      color: 'Black',
      distinguishing_features: 'Silver corner stitch, slight crease on spine, slim card slot layout',
      private_details: '',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's Rehabilitation University",
      location_detail: 'Main Academic Wing reading desk',
      location_address: "St. Mary's Rehabilitation University, Deshmukhi, Pochampally, Telangana 508284, India",
      lat: 17.3315937,
      lng: 78.7240692,
      event_date: hoursAgo(6),
      status: 'match_found',
      ai_tags: ['wallet', 'black', 'leather', 'bifold', 'bellroy', 'stitching'],
      image: '/demo-items/wallet-lost.jpg',
    },
    {
      id: 'rep_demo_found_wallet',
      user_id: 'usr_demo_finder',
      type: 'found',
      title: 'Black Leather Bifold Wallet',
      category: 'Wallet',
      description:
        "Found a sleek black leather bifold wallet on a bench outside St. Mary's Integrated Campus courtyard. Kept safely with me — personal cards protected.",
      brand: 'Bellroy',
      color: 'Black',
      distinguishing_features: 'Pebbled matte leather with fine silver corner stitching',
      private_details: JSON.stringify({
        contents: 'Around ₹450 / $45 cash, transit card, and a blue campus coffee punch card',
        identifyingMark: 'Small engraved initials M.L. tucked inside the inner right flap',
        secretDetail: 'Folded bookstore receipt from Tuesday tucked behind the transit card',
      }),
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's Integrated Campus Hyderabad",
      location_detail: 'Courtyard seating near main entrance',
      location_address: "St. Mary's Integrated Campus Hyderabad, Deshmukhi, Telangana 508284, India",
      lat: 17.3315269,
      lng: 78.7264945,
      handover_availability: 'Weekdays 11:00 AM – 5:00 PM at University Reception Desk',
      current_item_status: 'with_finder',
      event_date: hoursAgo(4),
      status: 'match_found',
      ai_tags: ['wallet', 'black', 'leather', 'bifold', 'bellroy', 'stitching'],
      image: '/demo-items/wallet-found.jpg',
    },
    {
      id: 'rep_demo_lost_id',
      user_id: 'usr_demo_owner',
      type: 'lost',
      title: 'Campus Student ID & Black Lanyard',
      category: 'ID & Cards',
      description:
        'University student access ID inside a matte charcoal card sleeve attached to a woven black lanyard with a violet clasp.',
      brand: 'University Pass',
      color: 'Black',
      distinguishing_features: 'Violet accent clip on lanyard, matte dark protective sleeve',
      private_details: '',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's SMEC Block",
      location_detail: 'Lecture hall corridor, ground floor',
      location_address: "St. Mary's SMEC Block, Deshmukhi, Telangana 508284, India",
      lat: 17.3311781,
      lng: 78.7286948,
      event_date: hoursAgo(18),
      status: 'match_found',
      ai_tags: ['id card', 'student id', 'lanyard', 'black', 'violet', 'badge'],
      image: '/demo-items/student-id.jpg',
    },
    {
      id: 'rep_demo_found_id',
      user_id: 'usr_demo_finder',
      type: 'found',
      title: 'Student ID Card on Woven Lanyard',
      category: 'ID & Cards',
      description:
        "Picked up a dark charcoal ID card holder on a black lanyard with a violet clasp near St. Mary's Engineering College steps. Name and ID number concealed for privacy.",
      brand: 'University Pass',
      color: 'Charcoal Black',
      distinguishing_features: 'Woven black strap with violet metal clip',
      private_details: JSON.stringify({
        serialOrCode: 'ID ending in 4829, Computer Science & Rehabilitation department',
        identifyingMark: 'Tiny holographic star sticker on the back of the charcoal sleeve',
        secretDetail: 'Small brass locker key clipped to the inner ring',
      }),
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's Engineering College",
      location_detail: 'Lobby bench outside main steps',
      location_address: "St. Mary's Engineering College, Deshmukhi, Telangana 508284, India",
      lat: 17.3308575,
      lng: 78.7288404,
      handover_availability: 'Turned in at Reception Desk 10 AM – 5 PM',
      current_item_status: 'at_security_desk',
      event_date: hoursAgo(15),
      status: 'match_found',
      ai_tags: ['id card', 'student id', 'lanyard', 'charcoal', 'violet', 'badge'],
      image: '/demo-items/student-id.jpg',
    },
    {
      id: 'rep_demo_lost_laptop',
      user_id: 'usr_demo_owner',
      type: 'lost',
      title: '14" Space Gray MacBook Pro',
      category: 'Electronics',
      description:
        'Space Gray MacBook Pro 14-inch left after a studio workshop near the Rehabilitation Center. Has a minimalist geometric mountain decal in the corner.',
      brand: 'Apple',
      color: 'Space Gray',
      distinguishing_features: 'Minimalist white geometric mountain sticker on lower right lid',
      private_details: '',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "Dr. Bharathi Rao's Rehabilitation Center",
      location_detail: 'Seminar room 2B',
      location_address: "Dr. Bharathi Rao's Rehabilitation Center, Deshmukhi, Telangana 508284, India",
      lat: 17.3314404,
      lng: 78.7260807,
      event_date: hoursAgo(28),
      status: 'reported',
      ai_tags: ['laptop', 'macbook', 'space gray', 'apple', 'aluminum', 'mountain sticker'],
      image: '/demo-items/laptop.svg',
    },
    {
      id: 'rep_demo_found_accessory',
      user_id: 'usr_demo_finder',
      type: 'found',
      title: '14" Space Gray Aluminum Laptop',
      category: 'Electronics',
      description:
        "Found an aluminum Space Gray ultrabook laptop near St. Mary's Integrated Campus seminar area. Powered off and stored securely at the reception desk.",
      brand: 'Apple',
      color: 'Space Gray',
      distinguishing_features: 'Small geometric peak sticker near corner of lid',
      private_details: JSON.stringify({
        identifyingMark: 'Minimalist monochrome mountain peak wallpaper and geometric sticker on lid',
        serialOrCode: 'Asset tag or serial ends in X94K',
        contents: 'USB-C dongle still plugged into left port',
      }),
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's Integrated Campus Hyderabad",
      location_detail: 'Reception desk security locker',
      location_address: "St. Mary's Integrated Campus Hyderabad, Deshmukhi, Telangana 508284, India",
      lat: 17.3315269,
      lng: 78.7264945,
      handover_availability: 'Available with campus desk staff (ownership verification required)',
      current_item_status: 'at_security_desk',
      event_date: hoursAgo(25),
      status: 'reported',
      ai_tags: ['laptop', 'macbook', 'space gray', 'apple', 'aluminum', 'sticker'],
      image: '/demo-items/laptop.svg',
    },
    {
      id: 'rep_demo_lost_bottle',
      user_id: 'usr_demo_owner',
      type: 'lost',
      title: 'Matte Black Insulated Water Bottle',
      category: 'Bottle & Drinkware',
      description:
        '24oz matte obsidian stainless steel insulated bottle with a brushed titanium cap. Left near the university walkway benches.',
      brand: 'Fellow',
      color: 'Matte Black',
      distinguishing_features: 'Brushed titanium screw lid, tiny scuff near base',
      private_details: '',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's Rehabilitation University",
      location_detail: 'North walkway benches',
      location_address: "St. Mary's Rehabilitation University, Deshmukhi, Pochampally, Telangana 508284, India",
      lat: 17.33182,
      lng: 78.72445,
      event_date: hoursAgo(12),
      status: 'reported',
      ai_tags: ['bottle', 'water bottle', 'matte black', 'insulated', 'stainless', 'titanium'],
      image: '/demo-items/bottle.jpg',
    },
  ];

  const insertReport = db.prepare(
    `INSERT OR IGNORE INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_address,
      location_lat, location_lng, location_geohash,
      event_date, contact_preference, handover_availability, current_item_status, status, ai_tags,
      ai_summary, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_app', ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  const insertImg = db.prepare(
    `INSERT OR IGNORE INTO report_images (id, report_id, url, filename, mime_type, size_bytes, ai_vision_features, created_at)
     VALUES (?, ?, ?, ?, 'image/jpeg', 120000, ?, ?)`
  );

  for (const r of reports) {
    const geohash = encodeGeohash(r.lat, r.lng, 7);
    insertReport.run(
      r.id,
      r.user_id,
      r.type,
      r.title,
      r.category,
      r.description,
      r.brand,
      r.color,
      r.distinguishing_features,
      r.private_details,
      r.location_campus,
      r.location_area,
      r.location_detail,
      r.location_address,
      r.lat,
      r.lng,
      geohash,
      r.event_date,
      (r as { handover_availability?: string }).handover_availability || '',
      (r as { current_item_status?: string }).current_item_status || 'with_finder',
      r.status,
      JSON.stringify(r.ai_tags),
      `${r.color} ${r.category} near ${r.location_area}`,
      r.event_date,
      r.event_date
    );

    insertImg.run(
      `img_${r.id}`,
      r.id,
      r.image,
      r.image.split('/').pop() || 'item.jpg',
      JSON.stringify({ visualTags: r.ai_tags, detectedColor: r.color }),
      r.event_date
    );
  }

  // Compute genuine AI matches between demo pairs using actual coordinates & AI matching engine
  const pairs: Array<[string, string, string]> = [
    ['mtc_demo_wallet', 'rep_demo_lost_wallet', 'rep_demo_found_wallet'],
    ['mtc_demo_id', 'rep_demo_lost_id', 'rep_demo_found_id'],
    ['mtc_demo_laptop', 'rep_demo_lost_laptop', 'rep_demo_found_accessory'],
  ];

  const insertMatch = db.prepare(
    `INSERT OR IGNORE INTO ai_matches (
      id, lost_report_id, found_report_id, overall_score, image_score, description_score,
      location_score, time_score, category_score, distance_meters, explanation, summary_reason, scoring_mode,
      status, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)`
  );

  for (const [matchId, lostId, foundId] of pairs) {
    const l = reports.find((x) => x.id === lostId)!;
    const f = reports.find((x) => x.id === foundId)!;
    const score = computeMatchScore(
      { ...l, type: 'lost', location_lat: l.lat, location_lng: l.lng, images: [{ url: l.image, ai_vision_features: { visualTags: l.ai_tags } }] },
      { ...f, type: 'found', location_lat: f.lat, location_lng: f.lng, images: [{ url: f.image, ai_vision_features: { visualTags: f.ai_tags } }] }
    );

    insertMatch.run(
      matchId,
      lostId,
      foundId,
      score.overall_score,
      score.image_score,
      score.description_score,
      score.location_score,
      score.time_score,
      score.category_score,
      score.distance_meters,
      JSON.stringify(score.explanation),
      score.summary_reason,
      score.scoring_mode,
      hoursAgo(3),
      hoursAgo(3)
    );
    db.prepare(`UPDATE reports SET status = 'match_found' WHERE id IN (?, ?)`).run(lostId, foundId);
  }

  // Actionable demo notifications for Maya
  const notifs = [
    {
      id: 'ntf_demo_1',
      user_id: 'usr_demo_owner',
      type: 'match_found',
      title: 'Possible match found!',
      body: "A Black Leather Bifold Wallet was found at St. Mary's Integrated Campus (~258m from where you lost yours).",
      action_label: 'Review Match',
      action_url: '/matches?highlight=mtc_demo_wallet',
      related_id: 'mtc_demo_wallet',
      created_at: hoursAgo(3),
    },
    {
      id: 'ntf_demo_2',
      user_id: 'usr_demo_owner',
      type: 'match_found',
      title: 'Campus ID Card match detected',
      body: "A Student ID Card on a woven lanyard was turned in near St. Mary's Engineering College.",
      action_label: 'Verify Ownership',
      action_url: '/verify/mtc_demo_id',
      related_id: 'mtc_demo_id',
      created_at: hoursAgo(10),
    },
    {
      id: 'ntf_demo_3',
      user_id: 'usr_demo_finder',
      type: 'new_matching_report',
      title: 'Potential owner spotted for Black Leather Wallet',
      body: "A lost report from St. Mary's Rehabilitation University matches the wallet you found.",
      action_label: 'View Match',
      action_url: '/matches?highlight=mtc_demo_wallet',
      related_id: 'mtc_demo_wallet',
      created_at: hoursAgo(3),
    },
  ];

  const insertNotif = db.prepare(
    `INSERT OR IGNORE INTO notifications (id, user_id, type, title, body, action_label, action_url, related_id, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  );
  for (const n of notifs) {
    insertNotif.run(n.id, n.user_id, n.type, n.title, n.body, n.action_label, n.action_url, n.related_id, n.created_at);
  }
}
