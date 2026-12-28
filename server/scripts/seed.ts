// Repeatable demo data. Identifiers are derived from names, and existing records are left alone,
// so running this twice changes nothing. `--reset` empties a LOCAL database first.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BookingStatus, DayHours, Diet, Role } from '@pof/shared';
import { ObjectId } from 'mongodb';
import { pino } from 'pino';
import { loadConfig } from '../src/config.ts';
import type { MenuItemDoc, RestaurantDoc, UserDoc } from '../src/db/collections.ts';
import { connectDatabase } from '../src/db/connection.ts';
import { ensureSchema } from '../src/db/schema.ts';
import { simulatedDeposits } from '../src/payments/deposit.ts';
import { createMailer } from '../src/mail/mailer.ts';
import { createAuthService, hashPassword } from '../src/services/auth.ts';
import { createBookingService } from '../src/services/bookings.ts';
import { createLiveFeed } from '../src/services/live.ts';
import { createRestaurantService } from '../src/services/restaurants.ts';
import { arrivalDates, arrivalTimes } from '../src/services/slots.ts';

const config = loadConfig();
const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 10) throw new Error('Set DEMO_PASSWORD (10 or more characters) in .env.');

const idFor = (key: string) => new ObjectId(createHash('sha256').update(`pof:${key}`).digest('hex').slice(0, 24));
const h = (open: number, close: number): DayHours => ({ open: open * 60, close: close * 60 });
/** A demo photo is used only if it is really there. Names follow the dish: "Fish thali" is fish-thali.webp. */
const photoDir = fileURLToPath(new URL('../../web/public/photos/', import.meta.url));
const photoFor = (name: string) => {
  const file = `${name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.webp`;
  return existsSync(photoDir + file) ? `/photos/${file}` : '';
};
const everyDay = (hours: DayHours) => Array.from({ length: 7 }, () => hours);
const closedOn = (day: number, hours: DayHours) => everyDay(hours).map((value, i) => (i === day ? null : value));

type Item = [section: string, name: string, rupees: number, diet: Diet, description: string, stock?: number];
interface Place {
  slug: string;
  name: string;
  cuisine: string;
  area: string;
  address: string;
  phone: string;
  description: string;
  hours: DayHours[];
  prepMinutes: number;
  seats: number;
  items: Item[];
}

const places: Place[] = [
  {
    slug: 'udaya-tiffin-room',
    name: 'Udaya Tiffin Room',
    cuisine: 'South Indian',
    area: 'Malleshwaram',
    address: '14, 8th Cross Road, Malleshwaram, Bengaluru 560003',
    phone: '+919845000101',
    description: 'Dosas off a seasoned iron tawa and coffee by the tumbler.',
    hours: everyDay(h(7, 22)),
    prepMinutes: 20,
    seats: 40,
    items: [
      ['Dosas', 'Benne masala dosa', 95, 'veg', 'Butter-crisp, with potato palya and coconut chutney'],
      ['Dosas', 'Open butter dosa', 90, 'veg', 'Thick and soft, topped with podi and onion'],
      ['Dosas', 'Rava onion dosa', 105, 'veg', 'Lacy semolina batter with green chilli and cumin'],
      ['Dosas', 'Egg dosa', 110, 'egg', 'Egg cooked into the batter, black pepper on top'],
      ['Steamed', 'Thatte idli, two', 60, 'veg', 'Plate-sized idlis with podi and ghee'],
      ['Steamed', 'Khara pongal', 75, 'veg', 'Rice and moong with pepper, ginger and cashew', 12],
      ['Fried', 'Medu vada, two', 65, 'veg', 'Served dry; sambar packed separately'],
      ['Sweets and drinks', 'Kesari bath', 55, 'veg', 'Warm semolina with saffron and pineapple'],
      ['Sweets and drinks', 'Filter coffee', 35, 'veg', 'Chicory blend, strong and milky'],
    ],
  },
  {
    slug: 'noor-kebab-house',
    name: 'Noor Kebab House',
    cuisine: 'Mughlai',
    area: 'Frazer Town',
    address: '52, Mosque Road, Frazer Town, Bengaluru 560005',
    phone: '+919845000102',
    description: 'Charcoal grill, slow-cooked gravies and rumali made to order.',
    hours: closedOn(1, h(12, 23)),
    prepMinutes: 40,
    seats: 64,
    items: [
      ['From the grill', 'Seekh kebab, four', 240, 'nonveg', 'Minced mutton with green chilli and mint'],
      ['From the grill', 'Chicken malai tikka', 260, 'nonveg', 'Cream, cardamom and white pepper marinade'],
      ['From the grill', 'Paneer shashlik', 220, 'veg', 'Paneer, capsicum and onion over charcoal'],
      ['Gravies', 'Mutton rogan josh', 340, 'nonveg', 'Bone-in, Kashmiri chilli, no tomato', 8],
      ['Gravies', 'Dal makhani', 190, 'veg', 'Black urad simmered overnight'],
      ['Biryani', 'Chicken dum biryani', 270, 'nonveg', 'Sealed pot, short-grain rice, raita on the side', 15],
      ['Biryani', 'Vegetable dum biryani', 210, 'veg', 'Seasonal vegetables, fried onion and mint'],
      ['Breads', 'Rumali roti', 30, 'veg', 'Thin, soft and folded'],
      ['Breads', 'Butter naan', 45, 'veg', 'From the tandoor'],
    ],
  },
  {
    slug: 'konkan-lunch-home',
    name: 'Konkan Lunch Home',
    cuisine: 'Coastal',
    area: 'Indiranagar',
    address: '7, 12th Main Road, Indiranagar, Bengaluru 560038',
    phone: '+919845000103',
    description: 'Mangalorean and Malvani plates built around the morning catch.',
    hours: everyDay({ open: 690, close: 1350 }),
    prepMinutes: 35,
    seats: 48,
    items: [
      ['Thalis', 'Fish thali', 320, 'nonveg', 'Fried fish, curry, sol kadhi, rice and two sides', 20],
      ['Thalis', 'Vegetable thali', 230, 'veg', 'Two vegetables, dal, sol kadhi, rice and pickle'],
      ['Seafood', 'Prawn ghee roast', 390, 'nonveg', 'Byadgi chilli, tamarind and plenty of ghee', 10],
      ['Seafood', 'Bangda fry', 210, 'nonveg', 'Whole mackerel, red masala, semolina crust'],
      ['Curries', 'Chicken sukka', 260, 'nonveg', 'Dry-roasted coconut and coriander'],
      ['Curries', 'Misal pav', 160, 'veg', 'Sprouted beans in a hot gravy, crisp topping, soft pav'],
      ['Sides', 'Neer dosa, three', 80, 'veg', 'Soft rice crêpes'],
      ['Sides', 'Sol kadhi', 60, 'veg', 'Kokum and coconut milk, served cold'],
    ],
  },
  {
    slug: 'paratha-junction',
    name: 'Paratha Junction',
    cuisine: 'North Indian',
    area: 'Koramangala',
    address: '88, 5th Block, Koramangala, Bengaluru 560095',
    phone: '+919845000104',
    description: 'Stuffed parathas with white butter, plus a short list of curries.',
    hours: everyDay(h(8, 23)),
    prepMinutes: 25,
    seats: 36,
    items: [
      ['Parathas', 'Aloo pyaaz paratha', 95, 'veg', 'Potato, onion and ajwain, with white butter and curd'],
      ['Parathas', 'Gobi paratha', 100, 'veg', 'Grated cauliflower, ginger and green chilli'],
      ['Parathas', 'Paneer paratha', 130, 'veg', 'Fresh paneer and coriander'],
      ['Parathas', 'Egg keema paratha', 140, 'egg', 'Spiced scrambled egg filling'],
      ['Plates', 'Rajma chawal', 150, 'veg', 'Kidney beans, rice and pickled onion'],
      ['Plates', 'Chole kulche', 140, 'veg', 'Two kulchas with Amritsari chole'],
      ['Plates', 'Butter chicken with rice', 260, 'nonveg', 'Tandoori chicken in tomato and butter'],
      ['Drinks', 'Sweet lassi', 70, 'veg', 'Thick, in a tall cup'],
    ],
  },
  {
    slug: 'little-lhasa',
    name: 'Little Lhasa',
    cuisine: 'Tibetan',
    area: 'Church Street',
    address: '3, Church Street, Bengaluru 560001',
    phone: '+919845000105',
    description: 'Hand-folded momos and broths that take all morning.',
    hours: closedOn(2, h(11, 22)),
    prepMinutes: 30,
    seats: 28,
    items: [
      ['Momos', 'Pork momos, eight', 220, 'nonveg', 'Steamed, with roasted chilli sauce'],
      ['Momos', 'Chicken momos, eight', 200, 'nonveg', 'Steamed, ginger and spring onion'],
      ['Momos', 'Spinach and cheese momos, eight', 190, 'veg', 'Steamed, mild'],
      ['Noodles', 'Chicken thukpa', 230, 'nonveg', 'Hand-pulled noodles in clear broth'],
      ['Noodles', 'Vegetable thenthuk', 200, 'veg', 'Flat torn noodles, greens and radish'],
      ['Sides', 'Tingmo', 50, 'veg', 'Steamed layered bread'],
      ['Sides', 'Laphing', 110, 'veg', 'Cold mung noodles, garlic and chilli oil'],
    ],
  },
  {
    slug: 'filter-and-crumb',
    name: 'Filter & Crumb',
    cuisine: 'Bakery and café',
    area: 'Jayanagar',
    address: '21, 9th Main, 4th Block, Jayanagar, Bengaluru 560011',
    phone: '+919845000106',
    description: 'Iyengar bakery classics, sandwiches and single-estate coffee.',
    hours: closedOn(0, { open: 450, close: 1200 }),
    prepMinutes: 15,
    seats: 24,
    items: [
      ['Baked', 'Khara bun', 30, 'veg', 'Soft bun with onion, chilli and curry leaf', 24],
      ['Baked', 'Vegetable puff', 35, 'veg', 'Flaky pastry, spiced filling', 18],
      ['Baked', 'Honey cake slice', 60, 'egg', 'Syrup-soaked sponge, jam and coconut'],
      ['Sandwiches', 'Chilli cheese toast', 120, 'veg', 'Milk bread, sharp cheddar, green chilli'],
      ['Sandwiches', 'Egg mayo sandwich', 130, 'egg', 'Soft-boiled eggs, black pepper, no crusts'],
      ['Coffee', 'Pour-over', 150, 'veg', 'Chikmagalur single estate'],
      ['Coffee', 'Iced filter coffee', 110, 'veg', 'Decoction, cold milk and jaggery'],
    ],
  },
];

const accounts: { name: string; email: string; phone: string; role: Role; places: string[]; signsIn: boolean }[] = [
  { name: 'Demo Customer', email: 'customer@demo.example', phone: '+919900000001', role: 'customer', places: [], signsIn: true },
  {
    name: 'Demo Owner',
    email: 'owner@demo.example',
    phone: '+919900000002',
    role: 'restaurant',
    places: ['udaya-tiffin-room', 'konkan-lunch-home'],
    signsIn: true,
  },
  { name: 'Demo Admin', email: 'admin@demo.example', phone: '+919900000003', role: 'admin', places: [], signsIn: true },
  { name: 'Meera Nair', email: 'meera@demo.example', phone: '+919900000004', role: 'customer', places: [], signsIn: false },
  { name: 'Arjun Shetty', email: 'arjun@demo.example', phone: '+919900000005', role: 'customer', places: [], signsIn: false },
];

const database = await connectDatabase(config);
try {
  if (process.argv.includes('--reset')) {
    const host = new URL(config.MONGODB_URI).hostname;
    if (config.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(host)) {
      throw new Error('Refusing to reset: --reset only works on a local, non-production database.');
    }
    const own = await database.users.countDocuments({ email: { $not: /@demo\.example$/ } });
    if (own > 0 && !process.argv.includes('--delete-my-accounts')) {
      throw new Error(
        `Nothing was deleted. This database holds ${own} account(s) that are not part of the demo, with their bookings. ` +
          'To erase them too: npm run db:reset -- --delete-my-accounts',
      );
    }
    const names = (await database.db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
    for (const name of names) await database.db.dropCollection(name);
    console.log(`Emptied local database ${config.MONGODB_DB}.`);
  }
  await ensureSchema(database);

  const now = new Date();
  const stamps = { isSample: true, createdAt: now, updatedAt: now };
  const insertMissing = <T extends { _id: ObjectId }>(docs: T[]) =>
    docs.map(({ _id, ...rest }) => ({ updateOne: { filter: { _id }, update: { $setOnInsert: rest }, upsert: true } }));

  const passwordHash = await hashPassword(password);
  // These people only fill the demo restaurant's day; nobody knows their password.
  const nobodysHash = await hashPassword(randomBytes(24).toString('hex'));
  const users: UserDoc[] = accounts.map((a) => ({
    _id: idFor(`user:${a.email}`),
    name: a.name,
    email: a.email,
    phone: a.phone,
    passwordHash: a.signsIn ? passwordHash : nobodysHash,
    role: a.role,
    restaurantIds: a.places.map((slug) => idFor(`place:${slug}`)),
    blocked: false,
    ...stamps,
  }));
  const restaurants: RestaurantDoc[] = places.map(({ items: _items, ...k }, i) => ({
    _id: idFor(`place:${k.slug}`),
    ...k,
    photo: photoFor(k.slug),
    licence: '',
    taxRateBps: 500,
    status: 'approved',
    reviewNote: '',
    visible: true,
    holidays: [],
    daysAhead: 7,
    ...stamps,
    // In the order listed, which is the order an owner sees them in.
    createdAt: new Date(now.getTime() - (places.length - i) * 60_000),
  }));
  const items: MenuItemDoc[] = places.flatMap((k) =>
    k.items.map(([section, name, rupees, diet, description, stock]) => ({
      _id: idFor(`item:${k.slug}:${name}`),
      restaurantId: idFor(`place:${k.slug}`),
      section,
      name,
      price: rupees * 100,
      diet,
      photo: photoFor(name),
      description,
      available: true,
      stock: stock ?? null,
      archived: false,
      ...stamps,
    })),
  );
  const [u, r, m] = [
    await database.users.bulkWrite(insertMissing(users)),
    await database.restaurants.bulkWrite(insertMissing(restaurants)),
    await database.menuItems.bulkWrite(insertMissing(items)),
  ];
  console.log(`Added ${u.upsertedCount} accounts, ${r.upsertedCount} restaurants, ${m.upsertedCount} dishes.`);

  const live = createLiveFeed(database);
  const [customer, owner, , meera, arjun] = users as [UserDoc, UserDoc, UserDoc, UserDoc, UserDoc];

  // Sample bookings go through the real service, so they obey every rule.
  if (await database.bookings.countDocuments({ isSample: true }, { limit: 1 })) {
    console.log('Sample bookings already exist.');
  } else {
    const service = createBookingService(database, simulatedDeposits, live);
    const udaya = restaurants[0]!;
    const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000);
    const samples: { who: UserDoc; at: Date; slot: number; party: number; lines: [string, number][]; path: BookingStatus[]; chat?: string[] }[] = [
      {
        who: customer,
        at: twoDaysAgo,
        slot: 6,
        party: 2,
        lines: [
          ['Thatte idli, two', 1],
          ['Filter coffee', 2],
        ],
        path: ['confirmed', 'preparing', 'ready', 'seated', 'completed'],
      },
      {
        who: customer,
        at: now,
        slot: 2,
        party: 2,
        lines: [
          ['Benne masala dosa', 2],
          ['Filter coffee', 2],
        ],
        path: ['confirmed'],
        chat: ['Could we sit near the window?', 'Yes, table by the window is yours.'],
      },
      {
        who: meera,
        at: now,
        slot: 1,
        party: 4,
        lines: [
          ['Open butter dosa', 3],
          ['Khara pongal', 1],
          ['Medu vada, two', 2],
        ],
        path: ['confirmed', 'preparing'],
      },
      {
        who: arjun,
        at: now,
        slot: 5,
        party: 3,
        lines: [
          ['Rava onion dosa', 2],
          ['Kesari bath', 3],
        ],
        path: [],
      },
    ];
    for (const sample of samples) {
      const times = arrivalDates(udaya, sample.at).flatMap((date) => arrivalTimes(udaya, date, sample.at));
      const lines = sample.lines.map(([name, quantity]) => ({ itemId: idFor(`item:${udaya.slug}:${name}`).toHexString(), quantity }));
      const restaurantId = udaya._id.toHexString();
      const { bill } = await service.quote({ restaurantId, lines });
      const { booking } = await service.create(
        sample.who,
        { restaurantId, party: sample.party, lines, arrivalAt: times[sample.slot]!.toISOString(), note: '', expectedTotal: bill.total },
        randomUUID(),
        sample.at,
      );
      for (const to of sample.path) await service.changeStatus(owner, udaya._id, booking.id, { to, reason: '' }, now);
      const [asked, answered] = sample.chat ?? [];
      if (asked) await service.sendMine(sample.who, booking.id, asked, now);
      if (answered) await service.sendOurs(udaya._id, booking.id, answered, now);
    }
    await database.bookings.updateMany({ guestId: { $in: [customer._id, meera._id, arjun._id] } }, { $set: { isSample: true } });
    console.log(`Added ${samples.length} sample bookings.`);
  }

  // One restaurant waiting for approval, signed up the way a real owner would.
  if (!(await database.users.findOne({ email: 'newowner@demo.example' }))) {
    const auth = createAuthService(database);
    const mailer = createMailer(database, pino({ level: 'silent' }), null, config.ADMIN_EMAIL);
    const service = createRestaurantService(database, auth, mailer, live, config.PUBLIC_URL || config.APP_ORIGINS[0]!);
    await service.join({
      owner: { name: 'Demo New Owner', email: 'newowner@demo.example', phone: '+919900000006', password },
      restaurant: {
        name: 'The Appam Table',
        cuisine: 'Kerala',
        area: 'HSR Layout',
        address: '19, 27th Main Road, Sector 2, Bengaluru 560102',
        phone: '+919845000107',
        description: 'Lacy appams, slow stews and a proper sadya on Sundays.',
        licence: '',
        photo: photoFor('the-appam-table'),
        seats: 32,
      },
    });
    console.log('Added one restaurant that is waiting for approval.');
  }
  console.log(
    `Demo accounts: ${[...accounts.filter((a) => a.signsIn).map((a) => a.email), 'newowner@demo.example'].join(', ')}. Their password is DEMO_PASSWORD in .env.`,
  );
} finally {
  await database.client.close();
}
