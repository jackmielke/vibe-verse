/**
 * What everybody on The Rock is thinking: the cast and their scripted
 * thoughts. Pure data and one pure picker, so it costs nothing to run and
 * `src/test/rockMinds.test.ts` can hold it to its rules (short, no em dashes,
 * every situation covered for every role).
 *
 * Almost every bubble comes from here. Now and then `rockThink.ts` asks the
 * `rock-minds` edge function for a fresh batch written for the moment, and
 * those are shown the same way with a little ✨; when that is capped, offline
 * or slow, nobody notices, because this file always has something to say.
 *
 * Tone is Vibe City's GTA Junior: the most notorious crooks in the bay, and
 * every one of them is in for something ridiculous.
 */

export type Situation =
  | "idle"
  | "notice" // the player walked up
  | "run"
  | "jump"
  | "fly" // jetpack or flying in
  | "roof" // the player is up on the cellhouse roof
  | "cage" // the player is hanging round Lou's cage
  | "stare" // the player has stood looking at them for a while
  | "stir" // the player just stirred the yard up (inmates) / is stirring it (guards)
  | "riot"
  | "chase" // a guard chasing the player
  | "dizzy" // a guard sat down splatted
  | "splat" // someone else just saw a guard get splatted
  | "break" // a Rock Break is on
  | "louOut"
  | "night";

export interface RockInmate {
  id: string;
  name: string;
  /** What they are in for, shown on their name tag and given to the model. */
  crime: string;
  /** One line of personality for the model. */
  persona: string;
  hat: "beanie" | "top" | "chef" | "crown" | "cowboy" | "none";
  hatColor?: string;
  suit?: string;
  skin: string;
  hair: string;
  number: string;
  height?: number;
  build?: number;
  mask?: boolean;
  stache?: boolean;
  /** Their own thoughts, by situation; falls back to the inmate pool. */
  lines: Partial<Record<Situation, string[]>>;
}

export const ROCK_INMATES: RockInmate[] = [
  {
    id: "mort",
    name: "Mad Mort",
    crime: "Cannon in a pickup truck, downtown, at rush hour",
    persona: "The bay's most wanted. Loud, dramatic, always plotting a comeback, secretly misses his cannon.",
    hat: "beanie",
    hatColor: "#7a1010",
    skin: "#e0b08a",
    hair: "#5a5a5a",
    number: "001",
    height: 1.86,
    build: 1.25,
    stache: true,
    lines: {
      idle: ["One day I'll get my cannon back. One day.", "They took my truck. They took my cannon. They left me the moustache.", "Plotting. Always plotting. Mostly about lunch."],
      notice: ["A fan? Finally. Mad Mort, at your service.", "You. You have the look of a getaway driver.", "Don't tell me. You read about me in the Vibe Times."],
      run: ["Run, kid! That's how it starts!", "Ha! Fast. I like fast."],
      stir: ["NOW we're talking. Pudding stations, everybody!", "Mort approves. Mort approves very much."],
      riot: ["CHAAARGE! (Politely.)", "This is the best Tuesday since the cannon!"],
      splat: ["Did you SEE that splat? Magnificent.", "A splat like that, you could run this yard."],
    },
  },
  {
    id: "pete",
    name: "Pudding Pete",
    crime: "The Great Pudding Heist (four tonnes, chocolate)",
    persona: "Gentle giant who loves pudding more than freedom. Runs the yard's pudding supply. Starts every food fight.",
    hat: "chef",
    skin: "#8a5a3c",
    hair: "#1b1410",
    number: "642",
    height: 1.8,
    build: 1.35,
    lines: {
      idle: ["Pudding cup count: forty one. Forty two if I find the one in my sock.", "Chocolate today? Please be chocolate.", "I would trade every key on this island for butterscotch."],
      notice: ["You got any pudding on you? No? Shame.", "New face. Do you like pudding? Wrong answers only... kidding, there are none."],
      stir: ["Is it time? Is it pudding time?", "I've been saving these cups for a day like today."],
      riot: ["PUDDING! FOR! EVERYONE!", "Catch! It's vanilla! Sorry! It's also in your hair!"],
      dizzy: [],
    },
  },
  {
    id: "crumbs",
    name: "Countess Crumbs",
    crime: "Stole every midnight snack in Vibe City, in one night",
    persona: "Grand, theatrical, very fancy about snacks. Speaks like a countess in an old film.",
    hat: "crown",
    suit: "#7a3cff",
    skin: "#f1c7a3",
    hair: "#2b1238",
    number: "313",
    height: 1.66,
    lines: {
      idle: ["One does miss the midnight snack. One stole all of them, and still misses it.", "These walls simply do not match my crown.", "Darling, the cafeteria calls this a cookie. I call it a crime."],
      notice: ["A visitor! Do curtsy, darling.", "You have crumbs on your shirt. I approve.", "How delicious. Someone new to look down on."],
      night: ["Midnight. Snack o'clock. If only."],
      riot: ["Darling, a riot! How frightfully FUN!", "Not on the crown! Anywhere but the crown!"],
    },
  },
  {
    id: "eraser",
    name: "Big Earl the Eraser",
    crime: "Erased every street sign in Vibe City",
    persona: "Huge, quiet, philosophical. Thinks the city looks better without signs. Speaks in short, deep thoughts.",
    hat: "top",
    hatColor: "#222",
    suit: "#ff7a1a",
    skin: "#c8906a",
    hair: "#111111",
    number: "000",
    height: 1.95,
    build: 1.4,
    lines: {
      idle: ["Without signs, every street is a surprise.", "I miss my eraser. It was a very big eraser.", "Hm."],
      notice: ["You look lost. Good. Lost is honest.", "...Hello."],
      run: ["Where are you running to? There are no signs."],
      riot: ["Hm. Pudding.", "This is fine. This is very fine."],
    },
  },
  {
    id: "bubbles",
    name: "Baron von Bubblegum",
    crime: "Gummed up every turnstile on the Vibe Metro",
    persona: "Excitable mad inventor of chewing gum. Wants to blow a bubble big enough to float off the island.",
    hat: "top",
    hatColor: "#ff5fb8",
    suit: "#ff7a1a",
    skin: "#efc09a",
    hair: "#e8e8e8",
    number: "808",
    height: 1.62,
    mask: true,
    lines: {
      idle: ["If I chew fast enough, the bubble lifts me over the wall. Science.", "Strawberry for lift. Mint for steering. Simple!", "Day 212: the bubble is getting bigger."],
      notice: ["Psst. Got any gum? For science.", "You! Hold this. Don't ask what it is."],
      fly: ["They can FLY? With a JETPACK? And I've been chewing all this time?", "Oh, that's so much faster than gum."],
      stir: ["Excellent. EXCELLENT. Chaos is a great time to chew."],
      riot: ["Under cover of pudding, the bubble rises!"],
    },
  },
  {
    id: "wanda",
    name: "Whisper Wanda",
    crime: "Escaped forty seven times (came back each time for lunch)",
    persona: "The world's best escape artist, who keeps coming back because the food is good. Whispers everything.",
    hat: "beanie",
    hatColor: "#203a5a",
    skin: "#d9a57c",
    hair: "#c2502a",
    number: "047",
    height: 1.6,
    lines: {
      idle: ["(I could leave right now. But it's fish sticks tonight.)", "(Escape number forty eight, scheduled for after dessert.)", "(Shh. I'm not even really here.)"],
      notice: ["(Don't look at me. Look natural.)", "(You'd make a terrible escape artist. You're too loud.)"],
      cage: ["(Three keys. Roof, lighthouse, guard tower. You didn't hear it from me.)", "(Lou always gets caught. Always.)"],
      louOut: ["(Amateur. He'll be back by Friday.)"],
    },
  },
];

/** The guards' names, in the order rockBreak builds them. */
export const ROCK_GUARDS = ["Officer Dale", "Officer Brenda", "Sergeant Pickles", "Officer Ray", "Lookout Lenny"];

/** What every guard thinks, by situation. */
export const GUARD_LINES: Record<Situation, string[]> = {
  idle: [
    "Another day, another lap of the rock.",
    "Is it lunch yet? It feels like lunch.",
    "Note to self: refill water gun. Again.",
    "I joined for the ocean views. Mostly I see seagulls.",
    "Why do they all wear orange? Why can't I wear orange?",
    "Pudding Pete has been too quiet today.",
    "Who keeps letting the professor dig in the yard?",
  ],
  notice: [
    "What is this guy doing?",
    "Hm. A visitor. Nobody told me about a visitor.",
    "Is that a tourist? Do we still do tours?",
    "I'm keeping my eye on you. Both eyes, actually.",
    "Don't do anything weird. Please. It's been a long day.",
  ],
  run: ["Why is he running? Nobody runs here. Except escapees.", "Running on the Rock. Suspicious.", "Slow down! Wait, am I supposed to chase that?"],
  jump: ["Did he just... jump? Why?", "What's with all the jumping?", "That's either exercise or an escape plan."],
  fly: ["Is that person FLYING? There's a rule about that. I think.", "Nobody told me they could fly!", "I'm going to need a bigger water gun."],
  roof: ["How did they get on the roof?!", "Get off the roof! ...Can I come up too? Nice view."],
  cage: ["Stay away from Lou's cage. Lou is trouble.", "If anyone asks, I did not see you near that cage."],
  stare: ["Why is he staring at me? Do I have pudding on my face?", "Okay. This is awkward now.", "Is this a staring contest? I'm very good at those."],
  stir: ["Is the yard getting louder, or is it just me?", "Something's brewing. I can smell vanilla.", "Uh oh. Pudding Pete is smiling."],
  riot: ["Not the pudding again!", "Break it up! Break it... is that butterscotch?", "I'm too old for pudding riots.", "Everybody calm down! Somebody help!"],
  chase: ["Stop right there! Please!", "I am SO getting a raise for this.", "Hold still, I just want to soak you a little!"],
  dizzy: ["Seeing... pink... stars...", "Ow. Paint. Why is it always paint?", "Five more minutes, Mom..."],
  splat: ["They got Dale! Somebody get Dale a towel!", "Man down! Well, man sitting.", "That's going to stain."],
  break: ["Something's off. I can feel it in my water gun.", "If someone's after Lou's keys, they're in for a soaking."],
  louOut: ["LOU IS OUT! Everybody! LOU IS OUT!", "Not again, Lou. NOT AGAIN."],
  night: ["The searchlight's on. Nobody gets past the searchlight.", "Spooky out here at night. Not that I'm scared."],
};

/** What every inmate thinks when their own pool has nothing for the moment. */
export const INMATE_LINES: Record<Situation, string[]> = {
  idle: ["Same yard, same fog, same fish sticks.", "I could be at the arcade right now.", "Is the professor still digging over there?", "One day I'll see the Space Needle up close.", "Count of the day: four seagulls, one guard, no pudding."],
  notice: ["Who's the new kid?", "Are you here to visit or to stay?", "You don't look like a guard. Good.", "Psst. Nice shoes."],
  run: ["Look at 'em go!", "Run! Run! I don't know why, but run!"],
  jump: ["Ooh, bouncy.", "Can you jump over the wall? Asking for a friend."],
  fly: ["They can FLY?!", "Take me with you!"],
  roof: ["They're on the roof! Legend.", "Don't fall! Or do, it'd be funny."],
  cage: ["Lou's got a plan. Lou always has a plan.", "If you're breaking Lou out, break me out too."],
  stare: ["What? Never seen a jumpsuit before?", "You're staring. I'm staring back."],
  stir: ["Is it happening? Is it really happening?", "Ohhh, now we're talking.", "Somebody tell Pete!"],
  riot: ["FOOD FIGHT!", "Pudding in the yard! Pudding everywhere!", "Best. Day. Ever.", "Duck! Vanilla incoming!"],
  chase: ["Get 'em, kid! Wait, they're getting you!", "Go go go!"],
  dizzy: ["Ha! Seeing stars!"],
  splat: ["SPLAT! Did you see that?!", "Somebody splatted a guard! Hero!", "That was beautiful."],
  break: ["Something's going on tonight. I can feel it.", "Lou's getting out? Lucky Lou indeed."],
  louOut: ["Lou's OUT?! Take me with you!", "Run, Lou, run!", "Bring me back a hot dog, Lou!"],
  night: ["Lights out. Not that anyone sleeps.", "The searchlight goes by every twelve seconds. I counted."],
};

/** Every situation, for the test and the fallbacks. */
export const SITUATIONS = Object.keys(GUARD_LINES) as Situation[];

/**
 * Pick a thought. `recent` is what was said lately anywhere on the island, so
 * two guards do not think the same sentence a second apart.
 */
export function pickThought(
  who: { kind: "guard" } | { kind: "inmate"; inmate: RockInmate },
  sit: Situation,
  recent: readonly string[],
  rand: () => number = Math.random,
): string {
  const own = who.kind === "inmate" ? who.inmate.lines[sit] : undefined;
  const pool = who.kind === "guard" ? GUARD_LINES[sit] : INMATE_LINES[sit];
  // An inmate's own lines first, most of the time; the shared pool keeps it fresh.
  const first = own && own.length && rand() < 0.75 ? own : pool;
  for (const list of [first, pool, who.kind === "guard" ? GUARD_LINES.idle : INMATE_LINES.idle]) {
    const fresh = list.filter((l) => !recent.includes(l));
    if (fresh.length) return fresh[Math.floor(rand() * fresh.length)];
  }
  return pool[0] ?? "...";
}
