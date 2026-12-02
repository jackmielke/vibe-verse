/**
 * Placida's words: the loudspeaker announcements, the notices on the board
 * and the plaque by the quay. Pure, so a test can read them and every
 * visitor hears the same announcement at the same moment (it is chosen from
 * the wall clock, like the ashram's class and the ferry).
 *
 * The lore, for anybody writing more of it: Placida is the Grand Inspector's
 * idea of a perfect place, the leash from Vibe Life made into a holiday
 * village. Everything is pretty, everything is already finished, and nothing
 * may be made. The cheerfulness is sincere and slightly too thorough. Under
 * the bell tower somebody has been drawing anyway.
 */

export const PLACIDA_NAME = "Placida";
export const PLACIDA_MOTTO = "Everything you need. Nothing you'd make.";

/** Seconds between announcements. */
export const ANNOUNCE_EVERY = 32;
/** Seconds an announcement stays on screen. */
export const ANNOUNCE_SHOW = 10;

export const ANNOUNCEMENTS: readonly string[] = [
  "Good morning, Placida! The weather today is lovely. The weather tomorrow is also lovely.",
  "A reminder that every colour in the village has been approved for your comfort.",
  "Residents are kindly reminded that the sea is decorative.",
  "Today's activity is a gentle stroll. Tomorrow's activity is a gentle stroll.",
  "Has anybody seen a crayon? Please hand it in at the Office of Gentle Guidance. No questions will be asked. Several questions will be asked.",
  "Please do not build anything. Everything you could possibly need has already been built.",
  "Somebody has been humming. The humming has been noted.",
  "Visitors are welcome to stay. Visitors are welcome to stay. Visitors are welcome to stay.",
  "The boat to the city is running perfectly on time. Nobody has ever needed it.",
  "The Grand Inspector sends warmest regards and is keeping an eye on things. All of the things.",
  "A tidy mind is a happy mind. An empty mind is the tidiest of all.",
  "Lost: one idea, about this big. If found, please do not open it.",
  "The clock in the tower has no hands because the time here is perfectly fine as it is.",
  "The band will now play the village song. There is only one song. You will enjoy it.",
  "Reminder: the lamp posts are for your safety. Please smile at them.",
  "Questions may be posted in the suggestion box. The suggestion box has been sealed for your convenience.",
  "Doodling is a sign of an unsettled mind. Please settle.",
  "Thank you for choosing Placida. Not that there was a choice. Have an ordinary day!",
];

/** Which announcement is playing at `nowMs`, or null between them. */
export function announcementAt(nowMs: number): { index: number; text: string; age: number } | null {
  const t = nowMs / 1000;
  const slot = Math.floor(t / ANNOUNCE_EVERY);
  const age = t - slot * ANNOUNCE_EVERY;
  if (age > ANNOUNCE_SHOW) return null;
  // A stride that is coprime with the list walks every line before repeating.
  const index = ((slot * 7) % ANNOUNCEMENTS.length + ANNOUNCEMENTS.length) % ANNOUNCEMENTS.length;
  return { index, text: ANNOUNCEMENTS[index], age };
}

/** Today's notice on the piazza board, picked by the UTC date. */
export const NOTICES: readonly string[] = [
  "Rules of the Day: 1. Enjoy yourself. 2. Enjoy yourself correctly. 3. See rule 2.",
  "Notice: the Painting Club has been replaced by the Admiring Club. Meetings at noon, facing the wall.",
  "Notice: new arrivals will receive a complimentary umbrella. It will not rain. Please carry it anyway.",
  "Notice: the hill behind the tower is closed for being too interesting.",
  "Notice: Tuesday has been cancelled. Please enjoy Monday again.",
  "Notice: anyone found making things will be gently helped to stop.",
  "Notice: the café now serves one flavour of ice cream. It is the best one.",
];

export function noticeFor(nowMs: number): string {
  const day = Math.floor(nowMs / 86400000);
  return NOTICES[((day % NOTICES.length) + NOTICES.length) % NOTICES.length];
}

/** Signpost arms at the top of the quay steps. */
export const SIGNPOST: readonly string[] = ["The Sea", "The Sea", "Also the Sea", "Back Here", "The Piazza", "Nowhere in Particular"];

/** What the visitor reads when they doodle in the hidden workshop. */
export const DOODLES: readonly string[] = [
  "You drew a rocket. It is wonky and wonderful. Somewhere a loudspeaker crackles and goes quiet.",
  "You drew a house in a colour nobody approved. It looks happier than the real ones.",
  "You drew Vibey with a crown. Vibey would like that.",
  "You drew a door where there isn't one. For a second the wall looks less solid.",
  "You drew the sea doing something that is not decorative.",
];

/** The note somebody scrawled in the corner of the workshop wall. */
export const SCRAWL = "Shout out, Lionel Halvorsen";
