// Topping Speed: order generation, customers and doors (SPEC.md "Shifts, orders,
// ranks and pay"). Numbers are in CONFIG.ORDERS.
//
// An order: a customer at one of the city's delivery doors, an order type (Standard,
// Rush or Hot and Fresh for now; Phase 7b adds the rest), a route length, and the
// par and max times:
//   route metres = (you -> nearest pick-up pad -> door, in straight lines) x 1.2
//                  (or you -> door if you already have a pizza)
//   par = route metres / 11 m/s + 10 s (x0.7 for Rush), max = par x 2.2
// Orders are drawn from a seeded generator, so a shift can be replayed (the Daily
// Special in Phase 11 seeds it with the date).

import { CONFIG } from '../config.js';
import { rng } from '../anim/math.js';

const O = CONFIG.ORDERS;

// ---------- Customers ----------
// The ten named regulars. cast: their model in js/anim/cast.js. Lines change with
// the rank: great (S or better), good (A, B), meh (C), bad (D), fail (cancelled,
// cold or ruined). Customers whose districts open in Phase 7a are listed already.

export const CUSTOMERS = {
  rosa: {
    id: 'rosa', name: 'Grandma Rosa', cast: 'rosa', colour: '#B392AC', where: 'Neighbourhood porch',
    quirk: 'Tips double for S rank or better',
    lines: {
      order: 'One large margherita for your favourite grandma, dear!',
      waiting: 'Yoo-hoo! Over here, dear!',
      great: 'Bellissimo! Here\'s a little extra for you.',
      good: 'Lovely, dear. Just like my mother used to make.',
      meh: 'A bit late, but I\'ll warm it up in the oven.',
      bad: 'In my day, pizza came hot AND on time!',
      fail: 'Never mind, dear. I\'ll make soup.',
    },
  },
  gamerKid: {
    id: 'gamerKid', name: 'Gamer Kid', cast: 'gamer', colour: '#7209B7', where: 'Upstairs window',
    quirk: 'Accepts window delivery throws',
    lines: {
      order: 'Pizza to the window! I can\'t pause an online game!',
      waiting: 'Up here! Window! Throw it!',
      great: 'No way! That was a speedrun!',
      good: 'GG, pizza person.',
      meh: 'Lag much? Still, pizza.',
      bad: 'My game finished ages ago.',
      fail: 'I\'m writing a one-star review. In capitals.',
    },
  },
  dee: {
    id: 'dee', name: 'Office Worker Dee', cast: 'dee', colour: '#264653', where: 'Skyscraper lobby',
    quirk: 'Usually Rush',
    lines: {
      order: 'Lunch at my desk again. Rush it, please!',
      waiting: 'In the lobby! Quick, my meeting\'s starting!',
      great: 'Faster than my inbox fills up. Amazing!',
      good: 'Perfect timing. Thanks!',
      meh: 'Just in time for the end of my break.',
      bad: 'My lunch break is over. Sigh.',
      fail: 'I\'ll get a sad sandwich from the vending machine.',
    },
  },
  max: {
    id: 'max', name: 'Party Host Max', cast: 'max', colour: '#F4A261', where: 'Rooftops',
    quirk: 'Rooftop Party orders',
    lines: {
      order: 'Rooftop party! We need pizza up here, now!',
      waiting: 'Up on the roof! Follow the music!',
      great: 'LEGEND! Everyone, cheer for the pizza courier!',
      good: 'Party saved! Nice one!',
      meh: 'The party\'s been waiting, but OK!',
      bad: 'Everyone went home. Thanks anyway.',
      fail: 'Party\'s off. Crisps only.',
    },
  },
  brad: {
    id: 'brad', name: 'Gym Bro Brad', cast: 'brad', colour: '#E63946', where: 'Park',
    quirk: 'Waits on the running track; moves slowly',
    lines: {
      order: 'Post-workout pizza. Cheese is protein, right?',
      waiting: 'Over here! Just finishing my lap!',
      great: 'Personal best! For both of us!',
      good: 'Solid rep, courier.',
      meh: 'That\'s a warm-down pace, mate.',
      bad: 'I could have jogged there and back twice.',
      fail: 'Leg day AND no pizza day. Brutal.',
    },
  },
  sal: {
    id: 'sal', name: 'Dock Worker Sal', cast: 'sal', colour: '#FF9F1C', where: 'Waterfront',
    quirk: 'Container stacks',
    lines: {
      order: 'Lunch for the dock crew. Don\'t drop it in the harbour!',
      waiting: 'Over by the containers!',
      great: 'Ship-shape delivery! The crew owes you one.',
      good: 'Smooth sailing. Cheers!',
      meh: 'Took the scenic route, did you?',
      bad: 'The tide came in faster than you.',
      fail: 'The seagulls ate better than us today.',
    },
  },
  kai: {
    id: 'kai', name: 'Lifeguard Kai', cast: 'kai', colour: '#E63946', where: 'Beach tower',
    quirk: 'Hot and Fresh',
    lines: {
      order: 'Hot pizza for the lifeguard tower. Hot, mind!',
      waiting: 'Up the tower! Keep it hot!',
      great: 'Hotter than the beach at noon! Awesome!',
      good: 'Nice and toasty. Cheers!',
      meh: 'Lukewarm, like the sea.',
      bad: 'This pizza needs rescuing.',
      fail: 'Abandon pizza!',
    },
  },
  twins: {
    id: 'twins', name: 'The Twins', cast: 'twinA', colour: '#2A9D8F', where: 'Old Town',
    quirk: 'Big Orders',
    lines: {
      order: 'We want pizza! We want MORE pizza!',
      waiting: 'Over here! No, over HERE!',
      great: 'Best courier ever! EVER!',
      good: 'Yum! Double yum!',
      meh: 'It\'s OK. It\'s OK too.',
      bad: 'Mum, the pizza\'s late! REALLY late!',
      fail: 'No pizza? NO PIZZA?!',
    },
  },
  margo: {
    id: 'margo', name: 'Cat Lady Margo', cast: 'margo', colour: '#84A59D', where: 'Neighbourhoods',
    quirk: 'Fragile orders (from Phase 7b)',
    lines: {
      order: 'A pizza for me and the cats. Careful, the cats!',
      waiting: 'Mind the cats, love!',
      great: 'Mr Whiskers says that was purr-fect!',
      good: 'Lovely. The cats approve.',
      meh: 'The cats are judging you a little.',
      bad: 'Even Mr Whiskers is disappointed.',
      fail: 'The cats and I will have sardines instead.',
    },
  },
  mayor: {
    id: 'mayor', name: 'Mayor Cheddar', cast: 'mayor', colour: '#6D597A', where: 'Town hall',
    quirk: 'VIP only',
    lines: {
      order: 'The Mayor requires one deluxe pizza. Promptly.',
      waiting: 'This way, courier! The town hall awaits!',
      great: 'Splendid! I shall name a street after you!',
      good: 'A fine delivery for a fine city.',
      meh: 'Adequate. I\'ve seen faster committees.',
      bad: 'This will be raised at the next council meeting.',
      fail: 'Most irregular. Most irregular indeed.',
    },
  },
};

// Everyone else: a local at the door, named and dressed the same every time.
const FIRST_NAMES = ['Priya', 'Tom', 'Aisha', 'Ollie', 'Mei', 'Jamal', 'Freya', 'Callum', 'Zara', 'Ben', 'Nia',
  'Arjun', 'Holly', 'Kwame', 'Isla', 'Dev', 'Ruby', 'Sami', 'Lucy', 'Femi', 'Harriet', 'Theo', 'Yusuf', 'Erin',
  'Gus', 'Leila', 'Rory', 'Anya'];
const SURNAMES = ['Patel', 'Hughes', 'Okafor', 'Murphy', 'Chen', 'Evans', 'Khan', 'Wright', 'Novak', 'Byrne',
  'Silva', 'Taylor', 'Ahmed', 'Price', 'Walsh', 'Mensah', 'Lewis', 'Kowalski', 'Doyle', 'Rossi'];
const LOCAL_LINES = {
  order: ['One pizza, please! Extra cheese.', 'Pizza night! Can\'t wait.', 'Hungry! Large pepperoni, please.',
    'Surprise me with the toppings!', 'Pizza for the whole family, please.', 'The usual, please. You know the one.'],
  waiting: ['Over here!', 'That\'s my door!', 'Is that my pizza?', 'Woo! Pizza\'s here!'],
  great: ['Wow, that was fast!', 'Best delivery ever!', 'Still sizzling! Brilliant!', 'How are you so quick?!'],
  good: ['Lovely, thanks!', 'Cheers, that\'s great!', 'Smells amazing. Thanks!'],
  meh: ['Took a while, but thanks.', 'A bit cold, but fine.', 'Better late than never.'],
  bad: ['Is this from yesterday?', 'I nearly ordered from someone else.', 'My stomach gave up waiting.'],
  fail: ['Never mind, I\'ll make toast.', 'Too late, we\'ve eaten.', 'I\'m cancelling. Sorry!'],
};
const COLD_LINE = 'It\'s not hot! I said HOT and fresh!';

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// The local who lives at a door (same name and look every time).
function localFor(door) {
  const h = hashString(door.id);
  const R = rng(h || 1);
  const first = FIRST_NAMES[Math.floor(R() * FIRST_NAMES.length)];
  const last = SURNAMES[Math.floor(R() * SURNAMES.length)];
  return {
    id: 'local:' + door.id, name: first + ' ' + last, cast: null, seed: (h % 9973) + 1,
    colour: '#E9C46A', where: 'Local', quirk: '', local: true, lines: null,
  };
}

// The customer at a door: a named regular if the door has one, otherwise a local.
export function customerFor(door, R) {
  const list = door.customers || [];
  if (list.length && R() < O.regularChance) {
    const c = CUSTOMERS[list[Math.floor(R() * list.length)]];
    if (c) return c;
  }
  return localFor(door);
}

// One of a customer's lines. kind: 'order' | 'waiting' | 'great' | 'good' | 'meh' | 'bad'
// | 'fail' | 'cold'. R: a random function (lines for locals are picked at random).
export function customerLine(customer, kind, R) {
  if (kind === 'cold') return COLD_LINE;
  if (customer.lines && customer.lines[kind]) return customer.lines[kind];
  const list = LOCAL_LINES[kind] || LOCAL_LINES.good;
  return list[Math.floor((R ? R() : Math.random()) * list.length)];
}

// The line for a rank id.
export function lineKindForRank(rankId) {
  if (rankId === 'SSS' || rankId === 'SS' || rankId === 'S') return 'great';
  if (rankId === 'A' || rankId === 'B') return 'good';
  if (rankId === 'C') return 'meh';
  return 'bad';
}

function districtName(id) {
  for (const d of CONFIG.CITY.districts) if (d.id === id) return d.name;
  return id || '';
}

function hexCss(n) {
  return '#' + n.toString(16).padStart(6, '0').toUpperCase();
}

// ---------- Order generation ----------

export class OrderBook {
  constructor(seed) {
    this.reset(seed);
  }

  // A new shift's orders. Same seed = same orders (given the same choices).
  reset(seed) {
    this.seed = seed === undefined ? (Date.now() % 2147483647) : seed;
    this.rand = rng(this.seed * 2654435761);
    this.recent = [];
    this.count = 0;
  }

  // Which order type: Standard, or (more often in later shifts) a special one.
  pickType(shiftNum) {
    const R = this.rand;
    const share = Math.min(O.specialShareMax, O.specialShareBase + O.specialSharePerShift * (shiftNum - 1));
    if (R() >= share) return 'standard';
    let total = 0;
    for (const k in O.specialWeights) if (O.types[k] && O.types[k].from <= shiftNum) total += O.specialWeights[k];
    let r = R() * total;
    for (const k in O.specialWeights) {
      if (!O.types[k] || O.types[k].from > shiftNum) continue;
      r -= O.specialWeights[k];
      if (r <= 0) return k;
    }
    return 'standard';
  }

  // A door for the next order: not one of the last few, and not right next to where
  // the pizza starts from.
  pickDoor(doors, fromX, fromZ) {
    const R = this.rand;
    const min2 = O.minDoorDistance * O.minDoorDistance;
    const ok = [];
    for (const d of doors) {
      if (this.recent.indexOf(d.id) >= 0) continue;
      const dx = d.position.x - fromX;
      const dz = d.position.z - fromZ;
      if (dx * dx + dz * dz < min2) continue;
      ok.push(d);
    }
    const list = ok.length ? ok : doors;
    return list[Math.floor(R() * list.length)];
  }

  // The next order. ctx: { shiftNum, doors (every delivery door), pads, x, y, z (you),
  // hasPizza, door (force a door), type (force a type) }.
  next(ctx) {
    const R = this.rand;
    // The pizza starts from your hands, or from the nearest pick-up pad.
    let pad = null;
    if (!ctx.hasPizza && ctx.pads && ctx.pads.length) {
      let best = Infinity;
      for (const p of ctx.pads) {
        const d = (p.x - ctx.x) * (p.x - ctx.x) + (p.z - ctx.z) * (p.z - ctx.z);
        if (d < best) {
          best = d;
          pad = p;
        }
      }
    }
    const fromX = pad ? pad.x : ctx.x;
    const fromZ = pad ? pad.z : ctx.z;
    const door = ctx.door || this.pickDoor(ctx.doors, fromX, fromZ);
    this.recent.push(door.id);
    if (this.recent.length > O.recentDoors) this.recent.shift();

    const typeId = ctx.type || this.pickType(ctx.shiftNum || 1);
    const type = O.types[typeId] || O.types.standard;
    const customer = customerFor(door, R);

    // Route: you -> pad -> door (straight lines, plus any climb), x the route factor.
    const dp = door.position;
    let metres = 0;
    if (pad) {
      metres += Math.hypot(pad.x - ctx.x, pad.z - ctx.z);
      metres += Math.hypot(dp.x - pad.x, dp.z - pad.z) + Math.abs(dp.y - pad.y);
    } else {
      metres += Math.hypot(dp.x - ctx.x, dp.z - ctx.z) + Math.abs(dp.y - ctx.y);
    }
    const routeMetres = Math.round(metres * O.routeFactor);
    const par = (routeMetres / O.parSpeed + O.parExtra) * type.parMul;
    const max = par * O.maxMul;

    this.count++;
    const tags = typeId === 'standard' ? [] : [type.label];
    if (door.type === 'window') tags.push('WINDOW');
    return {
      n: this.count,
      typeId,
      type,
      customer,
      door,
      district: districtName(door.district),
      address: door.name,
      tags,
      routeMetres,
      par,
      max,
      elapsed: 0,
      minHeat: type.minHeat || 0,
      colour: type.colour,
      colourCss: hexCss(type.colour),
      line: customerLine(customer, 'order', R),
      waitingLine: customerLine(customer, 'waiting', R),
      pickedUp: !!ctx.hasPizza,
      status: 'active',        // 'active' | 'delivered' | 'failed' | 'dropped'
    };
  }

  // A random line for an order's customer (locals pick from a list).
  line(order, kind) {
    return customerLine(order.customer, kind, this.rand);
  }
}
