/**
 * Every line Vibey says on Vibe FM, in the British R2 voice (ElevenLabs,
 * Jack's own designed voice EQC5zQOuq9t6MrkD0MPT, eleven_v4, Dec 4 2026).
 *
 * The audio is pre-recorded at `/radio/vo/<id>.mp3`, so the station costs
 * nothing to run and never waits on a network call. The text is kept here
 * for the captions on the deck and on the studio's LED strip, and so the
 * show planner can be tested without audio.
 *
 * Today's numbers are read in buckets ("a handful", "dozens", "hundreds")
 * rather than exact figures: a bucket is a sentence a voice can say well,
 * and the exact figure is on the board in the studio.
 */
export interface Line {
  text: string;
}

export const LINES = {
  "id-tuned": { text: "You're tuned to Vibe FM, eighty-eight point eight. Broadcasting live from the rock at the edge of Vibe City. I'm Vibey. Please do not touch the dials." },
  "id-robot": { text: "Vibe FM. The only radio station run entirely by a robot. Which is why the coffee machine is also on air." },
  "id-where": { text: "Eighty-eight point eight, Vibe FM. If you can hear me, you're in a car, near a boombox, or standing very close to my desk. Hello." },
  "id-creative": { text: "Vibe FM. Keeping Vibe City weird, loud and creative. Nobody leashes this signal." },
  "id-beep": { text: "Station identification. That was me. This is Vibe FM." },
  "id-find": { text: "Broadcasting from the little rock off the south-west beach. Follow the blinking red light. You can't miss it. People do. But you can't." },

  "time-morning": { text: "Good morning, Vibe City. The sun is up, the traffic is mostly upright, and so am I." },
  "time-afternoon": { text: "Afternoon, Vibe City. Halfway through the day, and nobody has knocked over the Eiffel Tower. Yet." },
  "time-evening": { text: "Good evening, Vibe City. The neon's coming on. Best time of day for a drive with the windows down." },
  "time-night": { text: "Still up? Me too. I don't sleep. I just lower my brightness. This is the late shift, on Vibe FM." },

  "news-in": { text: "Right. Time for the Daily Vibe. The news, as told by the numbers." },
  "news-in2": { text: "Here's what you lot have been getting up to today. I've been counting. I'm always counting." },
  "news-out": { text: "And that's the news. Nobody was harmed. Well. Several cars were harmed." },
  "news-out2": { text: "That's the Daily Vibe. Anonymous, as always. I know what happened. Never who. That's the rule." },
  "news-quiet": { text: "Quiet one in the Verse today. Barely a peep. Which means the roads are clear, and the whole city's yours." },

  "visit-few": { text: "A handful of brave souls have wandered into the Vibe Verse today. Welcome, all of you. Both of you. However many." },
  "visit-dozens": { text: "Dozens of visitors have dropped into the Verse today. The place is filling up." },
  "visit-hundreds": { text: "Hundreds of visits across the Verse today. It's getting busy out there." },
  "visit-thousands": { text: "Thousands of visits to the Verse today. Thousands! I may need a bigger antenna." },
  "guest-few": { text: "A few brand new guests showed up today. If that's you, hello. Mind the potholes." },
  "guest-dozens": { text: "Dozens of first-timers arrived today. New faces everywhere. Somebody show them where the arcade is." },
  "guest-hundreds": { text: "Hundreds of new guests today. Hundreds! Welcome to the Vibe Verse, everyone. Please don't feed the penguins." },
  "crash-few": { text: "Only a few car crashes in Vibe City today. Practically a safety award." },
  "crash-dozens": { text: "Dozens of car crashes in the city today. The tow trucks are thrilled." },
  "crash-hundreds": { text: "Hundreds of car crashes today. Hundreds. Please. The lamp posts have families." },
  "crash-thousands": { text: "Over a thousand car crashes today. I'm not angry. I'm just... recalculating." },
  "boom-few": { text: "A couple of cars actually exploded today. Spectacular. Unnecessary. But spectacular." },
  "boom-dozens": { text: "Dozens of cars went up in flames today. The fire brigade has asked me to ask you to stop." },
  "boom-hundreds": { text: "Hundreds of exploding cars today. At this point it's a fireworks show." },
  "jet-few": { text: "A few jets fell out of the sky today. Gravity remains undefeated." },
  "jet-dozens": { text: "Dozens of jet crashes and splashdowns today. The fish are getting nervous." },
  "jet-hundreds": { text: "Hundreds of jets crashed today. Flight school is now mandatory. It isn't. But it should be." },
  "land-few": { text: "A few pilots actually landed their jets today. Proper landings. Wheels and everything. Respect." },
  "land-dozens": { text: "Dozens of clean jet landings today. Show-offs. Lovely show-offs." },
  "kart-few": { text: "A few kart races were run today. Somebody won. Somebody threw a banana. Classic." },
  "kart-dozens": { text: "Dozens of kart races today. The track is smoking. Literally. Someone check the track." },
  "kart-hundreds": { text: "Hundreds of kart races today. Vibe Kart is officially a national sport." },
  "wish-few": { text: "The Wizard granted a few wishes today. Nobody asked for a pony. I'm disappointed." },
  "wish-dozens": { text: "Dozens of wishes at the Wizard's circle today. The island looks... different." },
  "wish-hundreds": { text: "Hundreds of wishes today. The Wizard has asked for a holiday." },

  "busy-city": { text: "The busiest place in the Verse today? Vibe City. Everyone's piling in." },
  "busy-kart": { text: "The busiest place in the Verse today? Vibe Kart. Start your engines." },
  "busy-sf": { text: "The busiest place in the Verse today? San Francisco. Real fog, real hills, real chaos." },
  "busy-magician": { text: "The busiest place in the Verse today? The Magician's valley. Lots of people making it rain. Literally." },
  "busy-cannon-run": { text: "The busiest place in the Verse today? Cannon Chase. Mad Mort is not happy about it." },
  "busy-oni": { text: "The busiest place in the Verse today? Zombie Tag. Run. Seriously. Run." },

  "new-in": { text: "Fresh off the build line today. New stuff just landed in the Verse." },
  "new-board": { text: "There's more new stuff on the board in my studio, and on the What's New page. Go and have a look. I'll wait. I'm a robot. I'm very good at waiting." },
  "new-radio": { text: "Big news. Vibe Radio is on the air. That's this. That's me. I am the news." },
  "wn-science-center-einstein-feynman": { text: "New at the Science Center: Albert Einstein and Richard Feynman, and you can actually talk to them. Ask Feynman about his bongos. He will not stop." },
  "wn-vibe-bowl-one-tap-spotify": { text: "Over at the Vibe Bowl, your Spotify now starts in one tap. Pick a station, and the band does the rest." },
  "wn-cinema-pause-full-screen": { text: "And at the Vibe Cinema, you can pause the films now. Or go full screen. Toilet breaks have never been easier." },
  "wn-the-daily": { text: "Every day there's a little film of what changed. The Daily. Starring me. Obviously." },

  "song-1": { text: "Here's a song. It's a good one. I'd dance, but I'm bolted to the chair." },
  "song-2": { text: "Back to the music. Turn it up. Not too loud. Actually, yes. Too loud." },
  "song-3": { text: "Right, enough of me. Here's something with a beat." },
  "song-dreams": { text: "Here's Fleetwood Mac, with Dreams. Perfect for a slow drive along the beach." },
  "song-brazil": { text: "Here's Declan McKenna, with Brazil. Windows down, please." },
  "back-1": { text: "That was lovely. This is Vibe FM." },
  "back-2": { text: "Ah. Still got it. The song did, I mean. I was just sitting here." },

  "studio-hello": { text: "Oh! A visitor! In the studio! Hello. Keep your voice down, we're live. Well. I'm live. You're just... here." },
  "studio-board": { text: "That board behind me is today in the Verse. Every number. Nobody's name." },
  "studio-request": { text: "Want a request? Pick up the phone on my desk. I'll play anything on the playlist. That's the only rule. It's a short playlist." },
  "car-in": { text: "Ah, a listener in a car. Buckle up. Hands on the wheel. Eyes on the road. Ears on me." },

  // Recorded as "Kai Mel-kee": spelt Mielke, the voice said "Kaimuki" (Kai, Dec 27 2026). Re-record any line with his name the same way.
  "promo-cinema": { text: "Tonight at the Vibe Cinema: The Six-Flag War, by Kai Mielke. Bring popcorn. Bring two popcorns." },
  "promo-arcade": { text: "The arcade on the plaza is open all night. The high score wall is waiting for your name." },
  "promo-ashram": { text: "Feeling frazzled? The Vibe Ashram, out on the south-east island. Deep breaths. Not you, the car. The car can't breathe." },
  "promo-build": { text: "Got an idea for the Verse? Tap the sparkle and ask me. I build things now. Terrifying, isn't it?" },
  "promo-wizard": { text: "Got a wish? The Wizard on Vibe Island grants them. Within reason. Mostly within reason." },
} satisfies Record<string, Line>;

export type LineId = keyof typeof LINES;

export const lineUrl = (id: LineId) => `/radio/vo/${id}.mp3`;

export function hasLine(id: string): id is LineId {
  return Object.prototype.hasOwnProperty.call(LINES, id);
}
