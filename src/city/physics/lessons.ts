/** Who stands in the Physics Center, and what each one teaches. Plain words. */
export interface Physicist {
  key: string;
  name: string;
  years: string;
  tagline: string;
  color: string;
  lessons: Array<{ title: string; text: string }>;
}

export const PHYSICISTS: Physicist[] = [
  {
    key: "einstein", name: "Albert Einstein", years: "1879 to 1955", tagline: "Space and time are one stretchy thing", color: "#7fb2ff",
    lessons: [
      { title: "E = mc²", text: "Mass is a very concentrated form of energy. A tiny bit of matter holds a huge amount of energy, because the speed of light squared is enormous. That is why stars shine and why nuclear power works." },
      { title: "Time is not the same for everyone", text: "The faster you move, the slower your clock ticks compared with someone standing still. Nothing can outrun light, and light looks the same speed to everybody." },
      { title: "Gravity is bent space", text: "A heavy thing like the Sun dents space and time around it. Planets are not pulled by a rope, they roll along the dent. Light bends in it too." },
      { title: "The happiest thought", text: "In 1907 he imagined a man falling off a roof. While he falls, he feels no weight at all. That simple thought, he said later, was the happiest of his life, and it led him to general relativity in 1915." },
      { title: "Light comes in packets", text: "His Nobel Prize (for 1921) was not for relativity. It was for showing that light arrives in little packets of energy, now called photons, which is how solar panels work." },
    ],
  },
  {
    key: "feynman", name: "Richard Feynman", years: "1918 to 1988", tagline: "The pleasure of finding things out", color: "#ffb347",
    lessons: [
      { title: "Explain it to a kid", text: "Feynman tested his own understanding by trying to teach it in plain words. Every time he got stuck, he had found something he only pretended to know." },
      { title: "Everything is jiggling atoms", text: "If all science vanished and one sentence survived, he said it should be: everything is made of atoms, little things that jiggle, attract each other when close, and push away when squeezed." },
      { title: "Nature cannot be fooled", text: "Reality does not care what we hope is true. The first rule is that you must not fool yourself, and you are the easiest person to fool." },
      { title: "Little pictures of particles", text: "Feynman diagrams are cartoons of particles meeting. A straight line is an electron, a wiggly line is a photon. Physicists still draw them every day to work out what the universe will do. There is one on the blackboard." },
      { title: "The O-ring in ice water", text: "After the Challenger shuttle broke apart in 1986, Feynman dropped a piece of its rubber seal into a glass of ice water on live TV. It went stiff. Cold had made the seal fail. One simple experiment, and everybody understood." },
      { title: "Bongos and safes", text: "He played bongo drums, learned to draw, and at Los Alamos he cracked his colleagues' safes for fun to show the secrets were not safe. Curiosity, he said, is the whole game." },
    ],
  },
  {
    key: "newton", name: "Isaac Newton", years: "1643 to 1727", tagline: "The same rules for apples and for planets", color: "#ff7a7a",
    lessons: [
      { title: "Force makes things speed up", text: "F = m × a. Push something twice as hard and it speeds up twice as fast. Make it twice as heavy and it speeds up half as fast." },
      { title: "Every push pushes back", text: "When you push a wall, the wall pushes you with the same strength in the other direction. That is how rockets and swimmers move." },
      { title: "One gravity for everything", text: "The force that drops an apple also holds the Moon in orbit. The Moon is always falling, it just keeps missing the Earth." },
    ],
  },
  {
    key: "curie", name: "Marie Curie", years: "1867 to 1934", tagline: "Nothing in life is to be feared, only understood", color: "#7dffb0",
    lessons: [
      { title: "Radioactivity", text: "Some atoms slowly fall apart on their own and give off energy. Curie gave this its name and showed it comes from inside the atom itself." },
      { title: "Two new elements", text: "She discovered polonium and radium by boiling down tonnes of ore. She won Nobel Prizes in both physics and chemistry, the first person to win two." },
    ],
  },
  {
    key: "hawking", name: "Stephen Hawking", years: "1942 to 2018", tagline: "Black holes are not completely black", color: "#c28bff",
    lessons: [
      { title: "Hawking radiation", text: "Black holes slowly leak a faint glow and over a very, very long time can shrink away. It joined gravity, quantum rules and heat in one idea." },
      { title: "A beginning of time", text: "If you run the expanding universe backwards, everything meets at a single start. Asking what is before it is like asking what is north of the North Pole." },
    ],
  },
  {
    key: "faraday", name: "Michael Faraday", years: "1791 to 1867", tagline: "Invisible fields fill the space around us", color: "#ffe14d",
    lessons: [
      { title: "Magnets make electricity", text: "Move a magnet through a coil of wire and a current flows. Every power station and electric generator still works this way." },
      { title: "Fields", text: "Faraday pictured invisible lines of force around magnets and charges. Sprinkle iron filings near a magnet and you can see the pattern he imagined." },
    ],
  },
  {
    key: "noether", name: "Emmy Noether", years: "1882 to 1935", tagline: "Every symmetry saves something", color: "#ff8ad8",
    lessons: [
      { title: "Symmetry saves something", text: "In 1918 Emmy Noether proved one of the deepest ideas in physics: every smooth symmetry of nature comes with something that can never be created or destroyed. Look at the card on the lightbox." },
      { title: "Why energy is conserved", text: "The rules of physics are the same today as they will be tomorrow. Noether showed that this alone is why energy is conserved. Rules that are the same everywhere mean momentum is conserved, and rules that are the same in every direction mean spin is." },
      { title: "The spinning top", text: "A top looks the same however far you turn it, and that symmetry is why its spin is saved. It is the same reason a skater spins faster when they pull their arms in." },
      { title: "Against the odds", text: "Women were not allowed to be professors in Germany, so for years she lectured at Göttingen under David Hilbert's name, at first without pay. She also helped invent modern abstract algebra. In 1933 she had to leave Germany and taught at Bryn Mawr College in the United States." },
    ],
  },
  {
    key: "rubin", name: "Vera Rubin", years: "1928 to 2016", tagline: "Galaxies spin too fast", color: "#9fe0ff",
    lessons: [
      { title: "Galaxies spin too fast", text: "With Kent Ford, Vera Rubin measured how fast stars orbit in spiral galaxies. The stars far out were going just as fast as the ones near the middle. If the visible stars were all there was, the outer ones should be much slower, like the outer planets." },
      { title: "Dark matter", text: "The best explanation is that every galaxy sits inside a huge cloud of matter we cannot see. Today most astronomers think there is about five times more dark matter than ordinary matter, and nobody yet knows what it is made of." },
      { title: "Watch the galaxy turn", text: "The graph on the card shows it: the dashed line is what the visible stars predict, the bright line is what she measured. A flat line where you expected a fall is one of the great surprises of the last century." },
      { title: "A telescope with her name", text: "In 1965 she became the first woman officially allowed to observe at the Palomar Observatory. The Vera C. Rubin Observatory in Chile, named after her, now photographs the whole southern sky every few nights." },
    ],
  },
  {
    key: "deutsch", name: "David Deutsch", years: "born 1953", tagline: "Good explanations are hard to vary", color: "#b6ff6a",
    lessons: [
      { title: "A computer made of possibilities", text: "In 1985 David Deutsch, a physicist at Oxford, described the universal quantum computer. Its bits, called qubits, can be in a blend of 0 and 1 at once. The quantum computers being built today grew from that idea. The arrow above the lightbox is a qubit." },
      { title: "Good explanations are hard to vary", text: "Deutsch argues that science is not mainly about predictions or piles of data. It is about explanations where every part does a job, so you cannot tweak them to fit anything. A myth can be changed to explain whatever happens, so it explains nothing." },
      { title: "The beginning of infinity", text: "In his 2011 book he argues that problems are soluble: with the right knowledge, anything the laws of physics allow can be done. Every answer opens new questions, so progress has no built-in end. That is meant as good news." },
      { title: "Constructor theory", text: "With Chiara Marletto he is working on constructor theory, a new way of writing physics in terms of which changes are possible and which are impossible, rather than only what happens next." },
    ],
  },
];

/** Lesson cards for the exhibits that are not people. */
export const EXHIBITS: Record<string, Physicist> = {
  clocks: {
    key: "clocks", name: "Light clocks", years: "", tagline: "A moving clock ticks slower", color: "#fff27a",
    lessons: [
      { title: "A clock made of light", text: "Bounce a flash of light between two mirrors and count the bounces. Light always moves at the same speed, so each bounce is one tick of a perfect clock." },
      { title: "Now move the clock", text: "Watched from outside, the light on a moving clock has to travel a slanted path to catch up with the mirror. A longer path at the same speed takes longer, so the moving clock ticks slower." },
      { title: "How much slower", text: "At 87% of light speed it runs at exactly half speed, which is what the two counters show. Watch them: the moving one only gets one tick for every two of the one at rest." },
      { title: "It is real", text: "GPS satellites have to correct for this every day, and fast particles from space live longer than they should because their clocks run slow. Einstein worked it out in 1905." },
    ],
  },
};
