// Officer-to-officer bond scenes: short two-officer dialogue cut-ins that play at
// landing sites, at the station, and after major discoveries. Every officer is an
// adult; the scenes are camaraderie and character depth only — no romance, no sexual
// content. `trigger` is the moment that queues the scene: landing, station, beacon
// (first beacon recovered), storm (storm cache secured), derelict (survivor rescued).
// Each scene plays once per expedition, in list order per trigger.
export const BOND_SCENES = [
  {
    id: 'chart-and-compass',
    title: "A Captain's Chart",
    pair: ['aurora', 'selene'],
    trigger: 'landing',
    lines: [
      { who: 'aurora', text: 'You plot a course through a storm like other people pour tea, Lieutenant.' },
      { who: 'selene', text: 'The stars are honest, Captain. They never lie about where they are.' },
      { who: 'aurora', text: 'Then I shall keep trusting your honesty — and you keep trusting my nerve.' },
      { who: 'selene', text: 'Always, Captain. Plot it twice, fly it once.' },
    ],
  },
  {
    id: 'static-and-solder',
    title: 'Static and Solder',
    pair: ['mira', 'momo'],
    trigger: 'landing',
    lines: [
      { who: 'momo', text: 'Chief! My headset squeaks every time the lander touches down!' },
      { who: 'mira', text: 'Hold still, Lieutenant. One loose contact, three minutes, and a little solder.' },
      { who: 'momo', text: 'You fixed it! It sounds like a choir now!' },
      { who: 'mira', text: 'Everything sounds like a choir to you, Momo. That is why the ship likes you.' },
    ],
  },
  {
    id: 'two-languages',
    title: 'Two Languages, One Song',
    pair: ['ilya', 'lyra'],
    trigger: 'beacon',
    lines: [
      { who: 'ilya', text: 'The beacon sings in a dead language — and yet you hum along, Ambassador.' },
      { who: 'lyra', text: 'My people heard this song a thousand years ago, Doctor. It is a lullaby for the lost.' },
      { who: 'ilya', text: 'A lullaby? Then the Arks were not weapons. They were… waystations.' },
      { who: 'lyra', text: 'You listen well for a woman of a young species. Keep listening.' },
    ],
  },
  {
    id: 'the-ship-remembers',
    title: 'The Ship Remembers',
    pair: ['aurora', 'mira'],
    trigger: 'station',
    lines: [
      { who: 'mira', text: 'She came home in one piece again, Captain. Mostly. The port thruster disagrees.' },
      { who: 'aurora', text: 'You built her to survive us, Chief. That is the highest praise a ship can earn.' },
      { who: 'mira', text: 'I built her to survive anything. You are merely the latest test, Captain.' },
      { who: 'aurora', text: 'Then keep testing me, Chief. I intend to pass.' },
    ],
  },
  {
    id: 'eye-of-the-storm',
    title: 'The Eye of the Storm',
    pair: ['selene', 'ilya'],
    trigger: 'storm',
    lines: [
      { who: 'selene', text: 'The storm core is calm because the charge has nowhere to go, Doctor. Physics, not mercy.' },
      { who: 'ilya', text: 'And yet we flew into it for a cache of old transmissions. Science is not always wise.' },
      { who: 'selene', text: 'Wisdom is my job, Doctor. Yours is wonder. The ship needs both.' },
      { who: 'ilya', text: 'Then I shall wonder loudly, and you shall steer wisely. Agreed.' },
    ],
  },
  {
    id: 'voice-in-the-dark',
    title: 'A Voice in the Dark',
    pair: ['lyra', 'momo'],
    trigger: 'derelict',
    lines: [
      { who: 'momo', text: 'Eleven years adrift — and their first words were "is anyone on this frequency?"' },
      { who: 'lyra', text: 'A voice in the dark is the oldest prayer there is, Lieutenant. You answered it.' },
      { who: 'momo', text: 'Comms are my job, Ambassador. But today it felt like something more.' },
      { who: 'lyra', text: 'It was. Today, you were the reason someone is alive. Remember that frequency.' },
    ],
  },
  {
    id: 'the-patient-machine',
    title: 'The Patient Machine',
    pair: ['mira', 'ilya'],
    trigger: 'landing',
    lines: [
      { who: 'ilya', text: 'This anomaly is two thousand years old, Chief. It has waited longer than our whole Corps.' },
      { who: 'mira', text: 'Then it can wait ten more minutes while I check the lander seals, Doctor.' },
      { who: 'ilya', text: 'You treat ancient wonders like faulty wiring.' },
      { who: 'mira', text: 'Ancient wonders still blow up if the wiring is faulty. Patience, Doctor.' },
    ],
  },
  {
    id: 'an-old-promise',
    title: 'An Old Promise',
    pair: ['aurora', 'lyra'],
    trigger: 'beacon',
    lines: [
      { who: 'lyra', text: 'Captain, my grandmother made me promise: if I ever found an Ark, I would not take it — I would greet it.' },
      { who: 'aurora', text: 'Then we greet it together, Ambassador. The Corps charts; your people remember.' },
      { who: 'lyra', text: 'You are a strange captain, Aurora Vane. Most humans take first and ask later.' },
      { who: 'aurora', text: 'Most humans never had you on their bridge. I intend to keep the advantage.' },
    ],
  },
  {
    id: 'frequencies',
    title: 'Frequencies',
    pair: ['selene', 'momo'],
    trigger: 'station',
    lines: [
      { who: 'momo', text: 'Lieutenant! I found a station frequency that plays old Earth sea shanties!' },
      { who: 'selene', text: 'We navigate by stars, Momo, not shanties.' },
      { who: 'momo', text: 'But listen — this one is about a navigator who never got lost! That is you!' },
      { who: 'selene', text: '…Turn it up a little. Just while we dock.' },
    ],
  },
  {
    id: 'the-captains-frequency',
    title: "The Captain's Frequency",
    pair: ['aurora', 'momo'],
    trigger: 'storm',
    lines: [
      { who: 'momo', text: 'Captain, the storm is eating every frequency — except yours. Your voice cuts straight through!' },
      { who: 'aurora', text: 'Then the crew will hear me, Lieutenant, and the storm will have to listen too.' },
      { who: 'momo', text: 'That is the bravest thing anyone has ever said on my channel!' },
      { who: 'aurora', text: 'Keep the channel open, Momo. Brave words are only useful if someone hears them.' },
    ],
  },
];
