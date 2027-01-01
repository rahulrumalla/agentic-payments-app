// The demo shop's catalogue. Every product and brand is made up, and the list is the same on every run.
export type Product = { id: string; name: string; category: string; price: number; sold: number }

const BRANDS = ['Alder', 'Brightwell', 'Cobalt', 'Driftwood', 'Elm & Ash', 'Fernlight', 'Harbor', 'Juniper']

// Each item with its usual price in dollars.
const RANGE: Record<string, [string, number][]> = {
  coffee: [['pour-over set', 48], ['burr grinder', 89], ['milk frother', 32], ['travel mug', 26], ['espresso cups', 34], ['cold brew jar', 29], ['gooseneck kettle', 69], ['bean sampler', 38], ['coffee scale', 42], ['French press', 36], ['mug warmer', 31], ['barista apron', 44]],
  yoga: [['cork mat', 72], ['block pair', 24], ['strap', 16], ['bolster cushion', 58], ['mat bag', 39], ['grip towel', 28], ['massage ball set', 22], ['meditation cushion', 54], ['water bottle', 30], ['warm-up wrap', 66], ['aromatherapy candle', 27], ['foam roller', 35]],
  reading: [['book light', 23], ['linen book sleeve', 19], ['reading journal', 21], ['bookends', 41], ['novel box set', 62], ['lap desk', 47], ['leather bookmark', 14], ['book club subscription', 95], ['tea and book bundle', 49], ['wool throw', 84], ['page holder', 18], ['poetry collection', 33]],
  cooking: [['chef knife', 98], ['cast iron pan', 64], ['spice collection', 45], ['pasta maker', 79], ['olive wood board', 52], ['apron', 36], ['instant thermometer', 29], ['Dutch oven', 119], ['mortar and pestle', 33], ['cookbook', 35], ['sourdough kit', 46], ['olive oil trio', 55]],
  running: [['running belt', 25], ['GPS watch', 124], ['headlamp', 34], ['merino socks', 22], ['windbreaker', 88], ['hydration vest', 76], ['recovery sandals', 49], ['sports sunglasses', 63], ['reflective jacket', 71], ['massage gun', 109], ['armband', 18], ['training journal', 20]],
  music: [['headphones', 99], ['portable speaker', 74], ['record player', 125], ['earbuds', 82], ['vinyl storage crate', 43], ['record cleaning kit', 24], ['headphone stand', 31], ['ukulele', 68], ['clock radio', 57], ['concert print', 29], ['songbook', 22], ['shower speaker', 38]],
  gardening: [['pruning shears', 31], ['kneeling bench', 44], ['herb starter kit', 28], ['watering can', 37], ['leather gloves', 26], ['bird feeder', 35], ['seed collection', 23], ['tool roll', 58], ['raised planter', 92], ['terracotta pot set', 47], ['garden apron', 33], ['soil meter', 19]],
  grilling: [['tool set', 55], ['wireless thermometer', 87], ['smoker box', 27], ['pizza stone', 39], ['heat gloves', 25], ['rub collection', 34], ['cast iron press', 30], ['charcoal starter', 22], ['grill light', 20], ['carving board', 61], ['apron', 40], ['tabletop grill', 112]],
  gadgets: [['charging stand', 45], ['power bank', 38], ['key finder', 29], ['e-ink notepad', 127], ['desk lamp', 59], ['mini projector', 119], ['smart plug pair', 26], ['cable organiser', 17], ['digital photo frame', 94], ['mechanical keyboard', 105], ['webcam', 66], ['multitool', 48]],
  travel: [['packing cubes', 30], ['weekender bag', 96], ['passport wallet', 28], ['neck pillow', 33], ['luggage scale', 16], ['toiletry case', 36], ['travel journal', 24], ['sling bag', 54], ['umbrella', 27], ['eye mask', 18], ['day pack', 73], ['adapter', 22]],
  pets: [['dog bed', 68], ['leash set', 31], ['treat jar', 24], ['cat tree', 99], ['travel bowl', 15], ['pet camera', 82], ['grooming kit', 37], ['chew toy box', 29], ['pet blanket', 34], ['window perch', 26], ['name tag', 14], ['puzzle feeder', 21]],
  art: [['watercolour set', 46], ['sketchbook', 19], ['brush roll', 32], ['table easel', 51], ['calligraphy kit', 35], ['pottery kit', 63], ['marker set', 58], ['linocut kit', 41], ['embroidery kit', 27], ['canvas pack', 25], ['art print', 44], ['drawing tablet', 115]],
  games: [['chess set', 59], ['jigsaw puzzle', 21], ['strategy board game', 49], ['playing cards', 13], ['retro handheld', 78], ['backgammon case', 65], ['trivia box', 26], ['dart board', 47], ['model kit', 39], ['escape room box', 31], ['controller', 69], ['dice set', 18]],
  skincare: [['bath salts', 22], ['face serum', 48], ['robe', 77], ['shaving kit', 53], ['hand cream trio', 29], ['sleep mask', 20], ['shower steamers', 17], ['towel set', 56], ['perfume discovery set', 42], ['jade roller', 24], ['beard care box', 36], ['hair dryer', 91]],
}

/** Looks random, but gives the same number for the same text every time. */
const seeded = (text: string) => {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507)
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32
}
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** No product costs more than this, which is also what the wallet's rules allow the shop to take at once. */
export const MAX_PRICE = 12900

export const CATALOG: Product[] = Object.entries(RANGE).flatMap(([category, items]) =>
  items.flatMap(([item, usual]) => BRANDS.map((brand) => {
    const id = slug(`${category} ${brand} ${item}`)
    const dollars = Math.round(usual * (0.7 + seeded(`price ${id}`) * 0.75))
    return { id, name: `${brand} ${item}`, category, price: Math.min(Math.max(dollars * 100, 900), MAX_PRICE), sold: 20 + Math.floor(seeded(`sold ${id}`) * 4000) }
  })))

const BY_ID = new Map(CATALOG.map((p) => [p.id, p]))
export const findProduct = (id: string) => BY_ID.get(id)

/** What Star Reviews sells: a score out of ten. The shop's search does not include it. */
export const reviewScore = (id: string) => Math.round((6 + seeded(`score ${id}`) * 3.8) * 10) / 10
