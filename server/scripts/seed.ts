// Repeatable demo data. Identifiers are derived from names, and existing records are left alone,
// so running this twice changes nothing. `--reset` empties a LOCAL database first.
import { createHash, randomUUID } from 'node:crypto';
import type { DayHours, Diet, OrderStatus, Role } from '@pof/shared';
import { ObjectId } from 'mongodb';
import { loadConfig } from '../src/config.ts';
import type { MenuItemDoc, RestaurantDoc, UserDoc } from '../src/db/collections.ts';
import { connectDatabase } from '../src/db/connection.ts';
import { ensureSchema } from '../src/db/schema.ts';
import { simulatedDeposits } from '../src/payments/deposit.ts';
import { hashPassword } from '../src/services/auth.ts';
import { createOrderService } from '../src/services/orders.ts';
import { pickupDates, slotStarts } from '../src/services/slots.ts';

const config = loadConfig();
const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 10) throw new Error('Set DEMO_PASSWORD (10 or more characters) in .env.');

const idFor = (key: string) => new ObjectId(createHash('sha256').update(`pof:${key}`).digest('hex').slice(0, 24));
const h = (open: number, close: number): DayHours => ({ open: open * 60, close: close * 60 });
const everyDay = (hours: DayHours) => Array.from({ length: 7 }, () => hours);
const closedOn = (day: number, hours: DayHours) => everyDay(hours).map((value, i) => (i === day ? null : value));

type Item = [section: string, name: string, rupees: number, diet: Diet, description: string, stock?: number];
interface Kitchen {
  slug: string;
  name: string;
  cuisine: string;
  area: string;
  address: string;
  phone: string;
  description: string;
  hours: DayHours[];
  leadMinutes: number;
  items: Item[];
}

const kitchens: Kitchen[] = [
  {
    slug: 'udaya-tiffin-room',
    name: 'Udaya Tiffin Room',
    cuisine: 'South Indian',
    area: 'Malleshwaram',
    address: '14, 8th Cross Road, Malleshwaram, Bengaluru 560003',
    phone: '+919845000101',
    description: 'Dosas off a seasoned iron tawa and coffee by the tumbler.',
    hours: everyDay(h(7, 22)),
    leadMinutes: 20,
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
    leadMinutes: 40,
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
    leadMinutes: 35,
    items: [
      ['Thalis', 'Fish thali', 320, 'nonveg', 'Fried fish, curry, sol kadhi, rice and two sides', 20],
      ['Thalis', 'Vegetable thali', 230, 'veg', 'Two vegetables, dal, sol kadhi, rice and pickle'],
      ['Seafood', 'Prawn ghee roast', 390, 'nonveg', 'Byadgi chilli, tamarind and plenty of ghee', 10],
      ['Seafood', 'Bangda fry', 210, 'nonveg', 'Whole mackerel, red masala, semolina crust'],
      ['Curries', 'Chicken sukka', 260, 'nonveg', 'Dry-roasted coconut and coriander'],
      ['Curries', 'Kaju usli', 220, 'veg', 'Tender cashews with coconut and mustard seed'],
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
    leadMinutes: 25,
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
    leadMinutes: 30,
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
    leadMinutes: 15,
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

const accounts: { name: string; email: string; phone: string; role: Role; kitchens: string[] }[] = [
  { name: 'Demo Customer', email: 'customer@demo.example', phone: '+919900000001', role: 'customer', kitchens: [] },
  {
    name: 'Demo Kitchen Staff',
    email: 'staff@demo.example',
    phone: '+919900000002',
    role: 'staff',
    kitchens: ['udaya-tiffin-room', 'konkan-lunch-home'],
  },
  { name: 'Demo Admin', email: 'admin@demo.example', phone: '+919900000003', role: 'admin', kitchens: [] },
];

const database = await connectDatabase(config);
try {
  if (process.argv.includes('--reset')) {
    const host = new URL(config.MONGODB_URI).hostname;
    if (config.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(host)) {
      throw new Error('Refusing to reset: --reset only works on a local, non-production database.');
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
  const users: UserDoc[] = accounts.map((a) => ({
    _id: idFor(`user:${a.email}`),
    name: a.name,
    email: a.email,
    phone: a.phone,
    passwordHash,
    role: a.role,
    restaurantIds: a.kitchens.map((slug) => idFor(`kitchen:${slug}`)),
    ...stamps,
  }));
  const restaurants: RestaurantDoc[] = kitchens.map(({ items: _items, ...k }) => ({
    _id: idFor(`kitchen:${k.slug}`),
    ...k,
    taxRateBps: 500,
    active: true,
    acceptingOrders: true,
    daysAhead: 2,
    slotCapacity: 6,
    ...stamps,
  }));
  const items: MenuItemDoc[] = kitchens.flatMap((k) =>
    k.items.map(([section, name, rupees, diet, description, stock]) => ({
      _id: idFor(`item:${k.slug}:${name}`),
      restaurantId: idFor(`kitchen:${k.slug}`),
      section,
      name,
      price: rupees * 100,
      diet,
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
  console.log(`Added ${u.upsertedCount} accounts, ${r.upsertedCount} kitchens, ${m.upsertedCount} menu items.`);

  // Sample orders go through the real order service, so they obey every rule.
  if (await database.orders.countDocuments({ isSample: true }, { limit: 1 })) {
    console.log('Sample orders already exist.');
  } else {
    const orders = createOrderService(database, simulatedDeposits);
    const [customer, staff] = users as [UserDoc, UserDoc];
    const udaya = restaurants[0]!;
    const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000);
    const samples: { at: Date; slot: number; lines: [string, number][]; path: OrderStatus[] }[] = [
      {
        at: twoDaysAgo,
        slot: 6,
        lines: [
          ['Thatte idli, two', 1],
          ['Filter coffee', 2],
        ],
        path: ['accepted', 'preparing', 'ready', 'collected'],
      },
      {
        at: now,
        slot: 1,
        lines: [
          ['Benne masala dosa', 2],
          ['Filter coffee', 2],
        ],
        path: ['accepted', 'preparing'],
      },
      {
        at: now,
        slot: 3,
        lines: [
          ['Medu vada, two', 1],
          ['Kesari bath', 1],
        ],
        path: [],
      },
    ];
    for (const sample of samples) {
      const starts = pickupDates(udaya, sample.at).flatMap((date) => slotStarts(udaya, date, sample.at));
      const lines = sample.lines.map(([name, quantity]) => ({ itemId: idFor(`item:${udaya.slug}:${name}`).toHexString(), quantity }));
      const restaurantId = udaya._id.toHexString();
      const { bill } = await orders.quote({ restaurantId, lines });
      const { order } = await orders.place(
        customer,
        { restaurantId, lines, pickupAt: starts[sample.slot]!.toISOString(), note: '', expectedTotal: bill.total },
        randomUUID(),
        sample.at,
      );
      for (const to of sample.path) await orders.changeStatus(staff, udaya._id, order.id, { to, reason: '' }, now);
    }
    await database.orders.updateMany({ customerId: customer._id }, { $set: { isSample: true } });
    console.log(`Added ${samples.length} sample orders.`);
  }
  console.log(`Demo accounts: ${accounts.map((a) => a.email).join(', ')}. Their password is DEMO_PASSWORD in .env.`);
} finally {
  await database.client.close();
}
