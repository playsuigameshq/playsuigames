// NPC names and lines, based on game-design/lofi-open-world/NASKAH.md

export const NAMES = [
  'Sarah', 'Ben', 'Rina', 'Joe', 'Dewi', 'Marco', 'Ayu', 'Herman', 'Lina', 'Sam', 'Rani', 'Made',
  'Mei', 'Leo', 'Bayu', 'Tara', 'Mr. Park', 'Finn', 'Wendy', 'Dimas', 'Nadia', 'Ozzy', 'Elsa', 'Raka',
];

const common = [
  'Whoa, a real yeti! I thought it was a carnival costume.',
  'This city keeps getting louder ever since LOUDCORP showed up...',
  'How are you so calm? Teach me your ways.',
  "Mama Tikitaki's shaved ice is the best in all of Lofi City!",
  "Every night there's a weird sound from LOUDCORP Tower. I can't sleep.",
  'They say there is a magic tape that makes people feel calm. Do you believe it?',
  'The sunset from the pier is the prettiest. Go check it out.',
  'Careful crossing the street, cars here drive fast.',
  'I used to listen to Lofi FM. Now the station is gone...',
  'If you get tired, sit by the fountain in the plaza. So chill.',
  'The Big Chill ferris wheel just keeps spinning, like my life.',
  "Your fur is so thick. Aren't you hot?",
];

export const LINES = {
  default: common,
  Casual_Male: [...common, 'Just walking around, getting some fresh air.', 'Bro, what size are your feet? They are huge.'],
  Casual_Female: [...common, 'Can I take a selfie with you? For my story!', 'I am looking for a quiet cafe. So hard to find here.'],
  Casual2_Male: [...common, 'Heading to the beach to skate. Coming?'],
  Casual2_Female: [...common, 'My playlist is all lofi. You would love it!'],
  Casual3_Male: [...common, 'I work from home, but my neighbors are always so loud.'],
  Casual3_Female: [...common, 'Perfect weather for an evening walk.'],
  Worker_Male: ['The LOUDCORP project has us working overtime every day.', 'This pier is old, but still sturdy.', 'Wanna help carry boxes? Kidding, relax.', ...common.slice(0, 4)],
  Suit_Female: ['I am busy. Meeting with Max Volume in five minutes.', 'LOUDCORP will make this city... louder. That is called progress.', 'You are not one of our employees, are you? Good.'],
  OldClassy_Male: ['This city used to be quiet, kid. People greeted each other.', 'Your grandma? Ah... I remember a kind yeti from the mountain.', 'Young folks walk so fast these days. Slow down.'],
  BlueSoldier_Male: ['Good afternoon. Please do not cause any trouble.', "I'm Officer Benny. You... don't look like a bad guy.", 'Report: yeti taking a chill walk. No problems here.', 'If you see LOUDCORP agents acting weird, tell me.'],
  hint: [
    'Hey, I just saw a glowing cassette near {place}.',
    'Word is a lofi tape is stuck somewhere around {place}. Go check!',
    'My friend found something shiny at {place}. Maybe it is yours?',
    'Looking for cassettes? Try {place}. There is a blue light over there.',
  ],
  night: [
    "It's late, but the city is still so busy.",
    'Look at the stars! The sky is rarely this clear.',
    'Watching the lighthouse beam for a while is so relaxing.',
    "So sleepy... but the music from that tower never stops.",
  ],
};
