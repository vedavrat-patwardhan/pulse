/**
 * App food database (user_id NULL), Indian home cooking first. Idempotent: upserted by slug.
 *
 * Values are rounded, general-knowledge figures for typical home portions (cooked dishes include a
 * typical amount of oil/ghee). Every composite dish is an estimate. Sources name the reference the
 * figures are in line with ("approx."), not a copy of any table.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../../../src/generated/prisma/client";

type Basis = "per_100g" | "per_100ml" | "per_piece";
type Quality = "verified" | "label" | "estimate";
/** [label, grams (or ml), isDefault?] */
type Serving = [string, number, boolean?];

type FoodSeed = {
  slug: string;
  name: string;
  aliases: string[];
  basis: Basis;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  gramsPerPiece: number | null;
  source: string;
  dataQuality: Quality;
  notes: string | null;
  servings: Serving[];
};

const IFCT = "IFCT-2017 (approx.)";
const USDA = "USDA-FDC (approx.)";
const RECIPE = "generic recipe estimate";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const FOODS: FoodSeed[] = [];

type Nutr = [kcal: number, protein: number, carbs: number, fat: number, fibre: number];
type Opts = { gpp?: number; src?: string; q?: Quality; notes?: string };

/** kcal, protein, carbs, fat, fibre per basis unit. per_piece foods take grams per piece in opts.gpp. */
function add(
  name: string,
  aliases: string[],
  basis: Basis,
  n: Nutr,
  servings: Serving[],
  o: Opts = {},
) {
  const [kcal, proteinG, carbsG, fatG, fibreG] = n;
  const defaulted = servings.some((s) => s[2]) ? servings : servings.map((s, i): Serving => [s[0], s[1], i === 0]);
  FOODS.push({
    slug: slugify(name),
    name,
    aliases,
    basis,
    kcal,
    proteinG,
    carbsG,
    fatG,
    fibreG,
    gramsPerPiece: basis === "per_piece" ? (o.gpp ?? null) : null,
    source: o.src ?? IFCT,
    dataQuality: o.q ?? "estimate",
    notes: o.notes ?? null,
    servings: defaulted,
  });
}
const g = (name: string, aliases: string[], n: Nutr, servings: Serving[], o: Opts = {}) =>
  add(name, aliases, "per_100g", n, servings, o);
const ml = (name: string, aliases: string[], n: Nutr, servings: Serving[], o: Opts = {}) =>
  add(name, aliases, "per_100ml", n, servings, o);
const pc = (name: string, aliases: string[], n: Nutr, servings: Serving[], gpp: number, o: Opts = {}) =>
  add(name, aliases, "per_piece", n, servings, { ...o, gpp });

// --- Grains & breads
pc("Roti (phulka)", ["phulka", "chapati", "chapathi", "chapatti", "roti", "fulka", "wheat roti"], [100, 3.2, 20, 0.8, 2.6], [["1 roti (40 g)", 40, true]], 40);
pc("Chapati with ghee", ["roti with ghee", "ghee roti", "ghee chapati"], [140, 3.3, 20, 4.8, 2.6], [["1 roti (45 g)", 45, true]], 45);
pc("Paratha, plain", ["plain paratha", "tawa paratha"], [260, 5.5, 36, 10.5, 3.5], [["1 paratha (80 g)", 80, true]], 80);
pc("Aloo paratha", ["potato paratha"], [290, 6, 41, 11, 3.5], [["1 paratha (110 g)", 110, true]], 110, { src: RECIPE });
pc("Puri", ["poori"], [110, 2, 13, 5.8, 1], [["1 puri (30 g)", 30, true]], 30);
pc("Tandoori roti", ["tandoor roti"], [120, 3.8, 24, 0.8, 3], [["1 roti (50 g)", 50, true]], 50);
pc("Naan, plain", ["naan"], [260, 8, 46, 5, 2], [["1 naan (90 g)", 90, true]], 90, { src: USDA });
pc("Methi thepla", ["thepla"], [125, 3.5, 17, 4.8, 2.5], [["1 thepla (40 g)", 40, true]], 40, { src: RECIPE });
g("Poha, cooked", ["flattened rice", "pohe"], [130, 2.6, 22, 3.2, 1.4], [["1 katori (150 g)", 150, true], ["1 plate (200 g)", 200]], { src: RECIPE });
g("Upma", ["rava upma", "sooji upma"], [140, 3.3, 21, 4.5, 1.8], [["1 katori (150 g)", 150, true], ["1 plate (200 g)", 200]], { src: RECIPE });
pc("Idli", ["steamed idli", "idly"], [58, 2, 12, 0.3, 0.6], [["1 idli (40 g)", 40, true]], 40);
pc("Dosa, plain", ["plain dosa", "sada dosa"], [130, 3, 21, 3.5, 1], [["1 dosa (70 g)", 70, true]], 70, { src: RECIPE });
pc("Uttapam", ["uthappam"], [185, 5, 28, 5.5, 2], [["1 uttapam (100 g)", 100, true]], 100, { src: RECIPE });
pc("Medu vada", ["vada", "ulundu vada"], [100, 3.5, 11, 4.8, 1.5], [["1 vada (40 g)", 40, true]], 40, { src: RECIPE });
pc("Dhokla", ["khaman dhokla"], [70, 2.7, 10, 2, 0.8], [["1 piece (40 g)", 40, true]], 40, { src: RECIPE });
g("Rice, white, cooked", ["chawal", "steamed rice", "bhat"], [130, 2.7, 28, 0.3, 0.4], [["1 katori (150 g)", 150, true], ["1 cup (160 g)", 160], ["1 plate (250 g)", 250]]);
g("Rice, brown, cooked", ["brown rice"], [123, 2.7, 25.6, 1, 1.6], [["1 katori (150 g)", 150, true], ["1 cup (180 g)", 180]], { src: USDA });
g("Jeera rice", ["cumin rice"], [150, 2.8, 27, 3.2, 0.5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Veg pulao", ["vegetable pulao", "pulav"], [150, 3.2, 24, 4.5, 1.5], [["1 katori (150 g)", 150, true], ["1 plate (250 g)", 250]], { src: RECIPE });
g("Chicken biryani", ["biryani", "dum biryani"], [170, 9, 21, 5.5, 0.8], [["1 katori (150 g)", 150], ["1 plate (300 g)", 300, true]], { src: RECIPE, notes: "Restaurant biryani is usually richer; log extra for visible oil." });
g("Curd rice", ["dahi chawal", "thayir sadam"], [120, 3.4, 17, 4, 0.4], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Lemon rice", ["chitranna"], [150, 3, 26, 3.8, 1], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Khichdi", ["dal khichdi", "moong dal khichdi"], [120, 4.2, 19, 2.8, 1.8], [["1 katori (150 g)", 150, true], ["1 bowl (250 g)", 250]], { src: RECIPE });
g("Oats, cooked with water", ["porridge", "oatmeal", "oats"], [70, 2.5, 12, 1.4, 1.7], [["1 bowl (250 g)", 250, true]], { src: USDA });
g("Oats, rolled, dry", ["rolled oats", "dry oats"], [380, 13, 66, 7, 10], [["1/2 cup (40 g)", 40, true], ["1 tbsp (10 g)", 10]], { src: USDA });
g("Daliya, cooked", ["broken wheat", "dalia", "cracked wheat porridge"], [85, 3, 16, 1, 2.2], [["1 katori (150 g)", 150, true], ["1 bowl (250 g)", 250]], { src: RECIPE });
pc("Jowar roti", ["sorghum roti", "jolada rotti"], [105, 3.1, 22, 0.8, 2.7], [["1 roti (40 g)", 40, true]], 40);
pc("Bajra roti", ["pearl millet roti"], [110, 3.2, 21, 2.2, 2.7], [["1 roti (45 g)", 45, true]], 45);
pc("Ragi roti", ["finger millet roti", "nachni roti"], [92, 2.2, 19, 0.5, 2.4], [["1 roti (40 g)", 40, true]], 40);
pc("Bread, white", ["white bread", "bread slice"], [74, 2.4, 14, 1, 0.8], [["1 slice (28 g)", 28, true]], 28, { src: USDA });
pc("Bread, brown", ["brown bread", "whole wheat bread"], [75, 3, 13.5, 1, 2], [["1 slice (30 g)", 30, true]], 30, { src: USDA });
pc("Besan chilla", ["besan cheela", "gram flour pancake"], [135, 6, 13, 6, 2.5], [["1 chilla (70 g)", 70, true]], 70, { src: RECIPE });
pc("Moong dal chilla", ["moong chilla", "pesarattu"], [120, 6.5, 12, 5, 2.5], [["1 chilla (70 g)", 70, true]], 70, { src: RECIPE });
pc("Instant noodles, cooked (masala)", ["maggi", "noodles"], [310, 6.6, 42, 13, 1.8], [["1 pack (70 g dry)", 70, true]], 70, { src: USDA, notes: "Per pack of dry noodles with the masala sachet." });
g("Sattu (roasted gram flour)", ["sattu powder"], [400, 22, 64, 6, 18], [["1 tbsp (15 g)", 15], ["2 tbsp (30 g)", 30, true]]);
g("Sweet corn, boiled", ["bhutta", "corn"], [96, 3.4, 21, 1.5, 2.4], [["1 katori (100 g)", 100, true]], { src: USDA });

// --- Dals & legumes (cooked, with a typical tadka)
g("Toor dal, cooked", ["arhar dal", "tur dal", "dal", "dal tadka"], [105, 5.5, 14, 3, 2.5], [["1 katori (150 g)", 150, true], ["1 ladle (60 g)", 60]], { src: RECIPE });
g("Moong dal, cooked", ["yellow moong dal", "mung dal"], [95, 6, 13, 2.2, 2.5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Masoor dal, cooked", ["red lentil dal", "lal masoor"], [100, 6.2, 13.5, 2.3, 2.6], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Chana dal, cooked", ["bengal gram dal"], [110, 6.5, 15, 2.8, 3.8], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Rajma, cooked", ["kidney beans", "rajma masala"], [120, 6.5, 16, 3, 5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Chole (kabuli chana)", ["chickpea curry", "chana masala", "chhole"], [140, 6.5, 18, 4.5, 5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Black chana, boiled", ["kala chana", "black chickpeas"], [130, 8, 20, 2.2, 6], [["1 katori (100 g)", 100, true]]);
g("Moong sprouts", ["sprouted moong", "sprouts"], [30, 3, 5.9, 0.2, 1.8], [["1 katori (100 g)", 100, true]], { src: USDA });
g("Sambar", ["sambhar"], [55, 2.5, 8, 1.5, 1.8], [["1 katori (180 g)", 180, true]], { src: RECIPE });
g("Dal makhani (restaurant-style)", ["dal makhni", "maa ki dal"], [150, 6, 13, 8, 4], [["1 katori (150 g)", 150, true]], { src: RECIPE, notes: "Restaurant versions use a lot of butter and cream." });
g("Kadhi", ["punjabi kadhi", "gujarati kadhi"], [80, 3, 7.5, 4.5, 0.5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Green peas, boiled", ["matar"], [84, 5.4, 15, 0.2, 5.5], [["1 katori (100 g)", 100, true]], { src: USDA });

// --- Dairy
ml("Milk, toned", ["doodh", "toned milk"], [58, 3.1, 4.8, 3, 0], [["1 glass (200 ml)", 200, true], ["1 cup (240 ml)", 240]]);
ml("Milk, full-fat", ["full cream milk", "whole milk", "buffalo milk"], [67, 3.2, 4.8, 4.1, 0], [["1 glass (200 ml)", 200, true], ["1 cup (240 ml)", 240]]);
ml("Milk, skimmed", ["skim milk", "double toned milk"], [35, 3.4, 5, 0.2, 0], [["1 glass (200 ml)", 200, true], ["1 cup (240 ml)", 240]], { src: USDA });
g("Curd (dahi)", ["dahi", "yogurt", "curd"], [60, 3.1, 4.5, 3.2, 0], [["1 katori (150 g)", 150, true], ["1 tbsp (15 g)", 15]], { src: RECIPE });
g("Greek yogurt, plain (low-fat)", ["greek yoghurt", "hung curd"], [73, 10, 3.6, 2, 0], [["1 small cup (150 g)", 150, true], ["1 katori (100 g)", 100]], { src: USDA });
g("Paneer", ["cottage cheese", "indian cheese"], [285, 18, 3.5, 22, 0], [["1 cube (20 g)", 20], ["1 katori cubes (100 g)", 100, true]]);
ml("Buttermilk (chaas)", ["chaas", "chhaas", "mattha", "spiced buttermilk"], [20, 1, 2, 0.6, 0], [["1 glass (250 ml)", 250, true]], { src: RECIPE });
ml("Lassi, sweet", ["sweet lassi", "meethi lassi"], [95, 3, 15, 2.5, 0], [["1 glass (250 ml)", 250, true]], { src: RECIPE });
pc("Cheese slice", ["processed cheese slice", "amul slice"], [60, 3.5, 1, 4.8, 0], [["1 slice (20 g)", 20, true]], 20, { src: USDA });
g("Plant protein powder (pea/soy, generic)", ["protein powder", "vegan protein", "protein shake powder"], [380, 78, 6, 6, 3], [["1 scoop (30 g)", 30, true]], { src: RECIPE, notes: "Label-style estimate for a typical pea/soy blend. Check your product's label and add it as a custom food for exact values." });
ml("Soy milk, unsweetened", ["soya milk"], [33, 2.9, 1.7, 1.8, 0.4], [["1 glass (250 ml)", 250, true]], { src: USDA });

// --- Eggs
pc("Egg, whole, boiled", ["anda", "boiled egg", "egg"], [78, 6.3, 0.6, 5.3, 0], [["1 egg (50 g)", 50, true]], 50, { src: USDA, q: "verified" });
pc("Egg white, boiled", ["egg white", "anda safed"], [17, 3.6, 0.2, 0.1, 0], [["1 egg white (33 g)", 33, true]], 33, { src: USDA, q: "verified" });
pc("Omelette (2-egg)", ["omelet", "masala omelette"], [190, 12.5, 1.5, 15, 0.2], [["1 omelette (2 eggs, 120 g)", 120, true]], 120, { src: RECIPE });
g("Egg bhurji", ["anda bhurji", "scrambled eggs"], [175, 11, 3.5, 13, 0.8], [["2-egg portion (130 g)", 130, true]], { src: RECIPE });
g("Egg curry", ["anda curry"], [125, 7.5, 4, 8.5, 1], [["1 katori (150 g)", 150, true]], { src: RECIPE });

// --- Chicken, fish, meat
g("Chicken breast, cooked", ["grilled chicken", "boiled chicken"], [165, 31, 0, 3.6, 0], [["100 g cooked", 100, true], ["1 breast (170 g)", 170]], { src: USDA });
g("Chicken curry (home-style)", ["murgh curry", "chicken masala"], [150, 14, 4, 8.5, 1], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Tandoori chicken", ["chicken tandoori"], [150, 20, 3, 6, 0.5], [["1 leg piece (120 g)", 120, true]], { src: RECIPE });
g("Mutton curry", ["gosht", "lamb curry"], [190, 14, 4, 13, 1], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Fish curry", ["machli curry", "meen curry"], [120, 12, 3.5, 6.5, 0.6], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Fish, grilled (rohu/basa)", ["grilled fish", "baked fish", "rohu"], [125, 21, 0.5, 4, 0], [["1 fillet (120 g)", 120, true]], { src: RECIPE });

// --- Soy & tofu, paneer dishes
g("Soya chunks, dry", ["soy chunks", "nutrela", "meal maker"], [345, 52, 33, 0.5, 13], [["1 handful (25 g)", 25], ["1/2 cup (30 g)", 30, true]]);
g("Soya chunks, cooked", ["boiled soya chunks"], [130, 19, 12.5, 0.2, 5], [["1 katori (100 g)", 100, true]], { src: RECIPE, notes: "Boiled and squeezed, without gravy." });
g("Tofu, firm", ["soya paneer", "bean curd"], [144, 15.8, 2.8, 8.7, 1.2], [["1 block (100 g)", 100, true]], { src: USDA });
g("Paneer bhurji", ["paneer scramble"], [240, 14, 5, 18, 1], [["1 katori (100 g)", 100, true]], { src: RECIPE });
g("Paneer tikka", ["grilled paneer"], [230, 15, 5, 16, 1], [["4 pieces (100 g)", 100, true]], { src: RECIPE });
g("Palak paneer", ["spinach paneer"], [140, 7.5, 6, 10, 2.2], [["1 katori (150 g)", 150, true]], { src: RECIPE });

// --- Vegetables & sabzis
g("Aloo sabzi", ["potato curry", "aloo sabji", "potato sabzi", "potato sabji", "aloo gobi gravy"], [110, 2, 15, 4.5, 2], [["1 katori (120 g)", 120, true]], { src: RECIPE });
g("Bhindi sabzi", ["okra fry", "bhindi masala"], [90, 2, 8, 5.5, 3.5], [["1 katori (100 g)", 100, true]], { src: RECIPE });
g("Mixed vegetable sabzi", ["mix veg", "mixed veg"], [80, 2.2, 9, 4, 3], [["1 katori (120 g)", 120, true]], { src: RECIPE });
g("Cabbage sabzi", ["patta gobi sabzi", "cabbage poriyal"], [65, 1.8, 6.5, 3.5, 2.5], [["1 katori (100 g)", 100, true]], { src: RECIPE });
g("Cauliflower sabzi (gobi)", ["gobi sabzi", "gobhi"], [75, 2.3, 7, 4, 2.5], [["1 katori (100 g)", 100, true]], { src: RECIPE });
g("Lauki sabzi", ["bottle gourd curry", "doodhi"], [55, 1.2, 5.5, 3, 1.5], [["1 katori (120 g)", 120, true]], { src: RECIPE });
g("Baingan bharta", ["brinjal bharta", "eggplant mash"], [85, 2, 7, 5.5, 3], [["1 katori (120 g)", 120, true]], { src: RECIPE });
g("Beans poriyal", ["green beans stir fry", "french beans sabzi"], [80, 2.5, 8, 4, 3.5], [["1 katori (100 g)", 100, true]], { src: RECIPE });
g("Salad (cucumber, tomato, onion)", ["kachumber", "green salad", "salad"], [20, 0.8, 4.2, 0.1, 1.2], [["1 plate (100 g)", 100, true], ["1 large bowl (200 g)", 200]], { src: USDA });
g("Potato, boiled", ["aloo", "boiled potato"], [87, 1.9, 20, 0.1, 1.8], [["1 medium (150 g)", 150, true]], { src: USDA });
g("Sweet potato, boiled", ["shakarkandi", "sweet potato"], [90, 2, 21, 0.2, 3.3], [["1 medium (130 g)", 130, true]], { src: USDA });

// --- Fruits
g("Banana", ["kela"], [89, 1.1, 22.8, 0.3, 2.6], [["1 medium (118 g)", 118, true], ["1 small (90 g)", 90]], { src: USDA });
g("Apple", ["seb"], [52, 0.3, 13.8, 0.2, 2.4], [["1 medium (180 g)", 180, true]], { src: USDA });
g("Papaya", ["papita"], [43, 0.5, 10.8, 0.3, 1.7], [["1 katori cubes (150 g)", 150, true]], { src: USDA });
g("Orange", ["santra", "narangi"], [47, 0.9, 11.8, 0.1, 2.4], [["1 medium (130 g)", 130, true]], { src: USDA });
g("Guava", ["amrud"], [68, 2.6, 14.3, 1, 5.4], [["1 medium (100 g)", 100, true]], { src: USDA });
g("Pomegranate", ["anar", "pomegranate seeds"], [83, 1.7, 18.7, 1.2, 4], [["1 katori seeds (100 g)", 100, true]], { src: USDA });
g("Mango", ["aam"], [60, 0.8, 15, 0.4, 1.6], [["1 katori pieces (150 g)", 150, true], ["1 medium, flesh (200 g)", 200]], { src: USDA });
g("Watermelon", ["tarbooz"], [30, 0.6, 7.6, 0.2, 0.4], [["1 bowl (200 g)", 200, true]], { src: USDA });
g("Grapes", ["angoor"], [69, 0.7, 18.1, 0.2, 0.9], [["1 katori (100 g)", 100, true]], { src: USDA });
pc("Dates (khajoor)", ["dates", "khajur"], [23, 0.2, 6.2, 0, 0.7], [["1 date (8 g)", 8, true]], 8, { src: USDA });

// --- Nuts & seeds
g("Almonds", ["badam"], [579, 21, 21.6, 49.9, 12.5], [["10 almonds (12 g)", 12, true], ["1 tbsp (9 g)", 9]], { src: USDA, q: "verified" });
g("Walnuts", ["akhrot"], [654, 15.2, 13.7, 65.2, 6.7], [["5 halves (15 g)", 15, true]], { src: USDA, q: "verified" });
g("Cashews", ["kaju"], [553, 18, 30, 44, 3.3], [["10 cashews (15 g)", 15, true]], { src: USDA });
g("Peanuts, roasted", ["moongfali", "groundnuts", "mungfali"], [585, 23.7, 21, 49, 8], [["1 handful (30 g)", 30, true]], { src: USDA });
g("Roasted chana", ["bhuna chana", "roasted gram"], [364, 22, 58, 5.5, 17], [["1 handful (30 g)", 30, true]]);
g("Peanut butter", ["pb", "peanut spread"], [588, 25, 20, 50, 6], [["1 tbsp (16 g)", 16, true]], { src: USDA });
g("Chia seeds", ["sabja"], [486, 16.5, 42, 30.7, 34.4], [["1 tbsp (12 g)", 12, true]], { src: USDA });
g("Flax seeds", ["alsi", "linseed"], [534, 18.3, 29, 42, 27.3], [["1 tbsp (10 g)", 10, true]], { src: USDA });
g("Pumpkin seeds", ["pepitas", "kaddu ke beej"], [559, 30, 10.7, 49, 6], [["1 tbsp (10 g)", 10, true], ["1 handful (28 g)", 28]], { src: USDA });
g("Makhana, roasted", ["fox nuts", "lotus seeds", "phool makhana"], [350, 9.7, 76, 0.5, 14], [["1 bowl (25 g)", 25, true]], { notes: "Plain dry-roasted. Add ghee or oil separately if used." });

// --- Fats
g("Ghee", ["clarified butter", "desi ghee"], [900, 0, 0, 100, 0], [["1 tsp (5 g)", 5, true], ["1 tbsp (14 g)", 14]], { src: USDA, q: "verified" });
g("Mustard oil", ["sarson ka tel", "sarson oil"], [884, 0, 0, 100, 0], [["1 tsp (5 g)", 5, true], ["1 tbsp (14 g)", 14]], { src: USDA, q: "verified" });
g("Groundnut oil", ["peanut oil", "moongfali tel"], [884, 0, 0, 100, 0], [["1 tsp (5 g)", 5, true], ["1 tbsp (14 g)", 14]], { src: USDA, q: "verified" });
g("Butter", ["makhan", "salted butter"], [717, 0.9, 0.1, 81, 0], [["1 tsp (5 g)", 5], ["1 tbsp (14 g)", 14, true]], { src: USDA, q: "verified" });

// --- Snacks & sweets
pc("Samosa", ["aloo samosa"], [260, 4, 27, 14, 2.5], [["1 samosa (80 g)", 80, true]], 80, { src: RECIPE });
pc("Pakora", ["pakoda", "bhajiya", "veg pakora"], [65, 2, 7, 3.5, 1.2], [["1 piece (25 g)", 25, true], ["4 pieces (100 g)", 100]], 25, { src: RECIPE });
pc("Biscuit, Marie", ["marie biscuit", "tea biscuit"], [30, 0.6, 5.2, 0.7, 0.1], [["1 biscuit (7 g)", 7, true]], 7, { src: USDA });
pc("Biscuit, digestive", ["digestive", "whole wheat biscuit"], [70, 1.1, 9.8, 3, 0.9], [["1 biscuit (15 g)", 15, true]], 15, { src: USDA });
pc("Cake slice (sponge)", ["cake", "pastry"], [220, 3, 33, 8.5, 0.6], [["1 slice (60 g)", 60, true]], 60, { src: USDA });
pc("Gulab jamun", ["gulabjamun"], [150, 2, 22, 6, 0.2], [["1 piece (40 g)", 40, true]], 40, { src: RECIPE });
pc("Jalebi", ["jilebi"], [115, 0.9, 19, 4, 0], [["1 piece (30 g)", 30, true]], 30, { src: RECIPE });
pc("Kaju katli", ["kaju barfi", "cashew barfi"], [96, 2.4, 11.5, 5, 0.3], [["1 piece (20 g)", 20, true]], 20, { src: RECIPE });
pc("Besan ladoo", ["laddu", "besan laddu"], [190, 4.5, 20, 10.5, 1.6], [["1 ladoo (40 g)", 40, true]], 40, { src: RECIPE });
g("Namkeen (bhujia/sev)", ["bhujia", "sev", "mixture", "namkin"], [560, 13, 45, 36, 5], [["1 handful (30 g)", 30, true]], { src: RECIPE });
g("Potato chips", ["chips", "wafers"], [540, 6, 52, 34, 4], [["1 small pack (30 g)", 30, true]], { src: USDA });

// --- Beverages
ml("Tea with milk and sugar", ["chai", "masala chai", "milk tea"], [40, 1.1, 6.2, 1.4, 0], [["1 cup (150 ml)", 150, true], ["1 kulhad (100 ml)", 100]], { src: RECIPE, notes: "About 1 tsp sugar per cup." });
ml("Black coffee", ["coffee", "americano"], [1, 0.1, 0, 0, 0], [["1 cup (240 ml)", 240, true]], { src: USDA, q: "verified" });
ml("Coffee with milk and sugar", ["milk coffee", "filter coffee"], [50, 1.5, 6.5, 2, 0], [["1 cup (150 ml)", 150, true]], { src: RECIPE });
ml("Coconut water", ["nariyal pani", "tender coconut water"], [19, 0.7, 3.7, 0.2, 1.1], [["1 glass (200 ml)", 200, true]], { src: USDA });
ml("Sugarcane juice", ["ganne ka ras"], [70, 0.2, 17, 0, 0], [["1 glass (250 ml)", 250, true]], { src: RECIPE });
ml("Cola", ["coke", "soft drink", "pepsi"], [42, 0, 10.6, 0, 0], [["1 glass (250 ml)", 250], ["1 can (330 ml)", 330, true]], { src: USDA });

// --- Condiments & sweeteners
g("Sugar", ["chini", "cheeni", "white sugar"], [387, 0, 100, 0, 0], [["1 tsp (4 g)", 4, true], ["1 tbsp (12.5 g)", 12.5]], { src: USDA, q: "verified" });
g("Jaggery", ["gur", "gud"], [383, 0.4, 95, 0.1, 0], [["1 small piece (10 g)", 10, true]]);
g("Honey", ["shahad", "madhu"], [304, 0.3, 82.4, 0, 0.2], [["1 tsp (7 g)", 7, true], ["1 tbsp (21 g)", 21]], { src: USDA, q: "verified" });
g("Pickle (achar)", ["achar", "mango pickle", "lime pickle"], [200, 1.5, 8, 17, 3], [["1 tsp (10 g)", 10, true]], { src: RECIPE });
g("Green chutney", ["coriander chutney", "mint chutney", "hari chutney"], [60, 2, 8, 2, 3], [["1 tbsp (15 g)", 15, true]], { src: RECIPE });

// --- More everyday dishes, snacks and produce
pc("Masala dosa", ["potato dosa"], [250, 5, 38, 9, 2.5], [["1 dosa (150 g)", 150, true]], 150, { src: RECIPE });
g("Pongal", ["ven pongal", "khara pongal"], [140, 3.5, 20, 5, 1.2], [["1 katori (150 g)", 150, true]], { src: RECIPE });
pc("Vada pav", ["wada pav"], [290, 7, 42, 11, 3], [["1 vada pav (150 g)", 150, true]], 150, { src: RECIPE });
g("Pav bhaji", ["bhaji"], [130, 3, 16, 6, 3], [["1 plate bhaji (200 g)", 200, true]], { src: RECIPE });
pc("Aloo tikki", ["potato patty"], [120, 2, 15, 6, 1.5], [["1 tikki (60 g)", 60, true]], 60, { src: RECIPE });
g("Paneer butter masala (restaurant-style)", ["paneer makhani"], [190, 8, 8, 14, 1.5], [["1 katori (150 g)", 150, true]], { src: RECIPE, notes: "Restaurant versions are usually richer than home cooking." });
g("Butter chicken (restaurant-style)", ["murgh makhani"], [165, 12, 6, 10, 1], [["1 katori (150 g)", 150, true]], { src: RECIPE, notes: "Restaurant versions are usually richer than home cooking." });
g("Chicken tikka", ["grilled chicken tikka"], [150, 24, 3, 5, 0.5], [["4 pieces (100 g)", 100, true]], { src: RECIPE });
g("Prawn curry", ["jhinga curry", "shrimp curry"], [110, 12, 4, 5, 0.5], [["1 katori (150 g)", 150, true]], { src: RECIPE });
g("Kheer", ["rice pudding", "payasam"], [130, 3.5, 20, 4, 0.2], [["1 katori (120 g)", 120, true]], { src: RECIPE });
g("Sooji halwa", ["suji halwa", "rava sheera"], [250, 3, 38, 10, 0.8], [["1 katori (100 g)", 100, true]], { src: RECIPE });
pc("Rasgulla", ["rosogolla"], [75, 1.6, 17, 0.5, 0], [["1 piece (40 g)", 40, true]], 40, { src: RECIPE });
pc("Peanut chikki", ["groundnut chikki", "chikki"], [100, 2.5, 12, 5, 1], [["1 piece (20 g)", 20, true]], 20, { src: RECIPE });
g("Ice cream, vanilla", ["icecream"], [207, 3.5, 24, 11, 0.7], [["1 scoop (60 g)", 60, true]], { src: USDA });
g("Puffed rice (murmura)", ["muri", "kurmura", "puffed rice"], [400, 6, 88, 0.6, 1], [["1 bowl (20 g)", 20, true]], { src: USDA });
g("Coconut, fresh", ["nariyal", "fresh coconut"], [354, 3.3, 15, 33, 9], [["1 tbsp grated (10 g)", 10, true], ["1 piece (30 g)", 30]], { src: USDA });
g("Cucumber", ["kheera", "kakdi"], [15, 0.7, 3.6, 0.1, 0.5], [["1 medium (150 g)", 150, true]], { src: USDA });
g("Tomato", ["tamatar"], [18, 0.9, 3.9, 0.2, 1.2], [["1 medium (100 g)", 100, true]], { src: USDA });
g("Carrot", ["gajar"], [41, 0.9, 9.6, 0.2, 2.8], [["1 medium (70 g)", 70, true]], { src: USDA });
g("Pineapple", ["ananas"], [50, 0.5, 13, 0.1, 1.4], [["1 katori (150 g)", 150, true]], { src: USDA });
g("Muskmelon", ["kharbuja", "cantaloupe"], [34, 0.8, 8.2, 0.2, 0.9], [["1 bowl (200 g)", 200, true]], { src: USDA });

const slugs = new Set<string>();
for (const f of FOODS) {
  if (slugs.has(f.slug)) throw new Error(`Duplicate food slug: ${f.slug}`);
  slugs.add(f.slug);
  if (f.basis === "per_piece" && !f.gramsPerPiece) throw new Error(`${f.name}: per_piece needs gramsPerPiece`);
  if (f.servings.filter((s) => s[2]).length !== 1) throw new Error(`${f.name}: exactly one default serving`);
}

export const FOOD_DEFAULTS = FOODS;

const fieldsOf = (f: FoodSeed) => ({
  name: f.name,
  aliases: f.aliases,
  basis: f.basis,
  kcal: f.kcal,
  proteinG: f.proteinG,
  carbsG: f.carbsG,
  fatG: f.fatG,
  fibreG: f.fibreG,
  gramsPerPiece: f.gramsPerPiece,
  dataQuality: f.dataQuality,
  source: f.source,
  notes: f.notes,
});

/**
 * Upserts every default food by slug (user_id NULL) and reconciles its servings by label.
 * Existing serving rows are updated in place so logged entries and recipes keep their references.
 * Reads are batched (two queries) and writes only touch rows that changed.
 */
export async function seed(prisma: PrismaClient): Promise<string> {
  const existing = await prisma.foodItem.findMany({
    where: { slug: { in: FOODS.map((f) => f.slug) }, userId: null },
    include: { servings: true },
  });
  const bySlug = new Map(existing.map((e) => [e.slug, e]));

  const newFoods: (ReturnType<typeof fieldsOf> & { id: string; slug: string })[] = [];
  const newServings: { id: string; foodId: string; label: string; grams: number; isDefault: boolean }[] = [];
  let updated = 0;

  for (const f of FOODS) {
    const row = bySlug.get(f.slug);
    if (!row) {
      const id = randomUUID();
      newFoods.push({ id, slug: f.slug, ...fieldsOf(f) });
      for (const [label, grams, isDefault] of f.servings) {
        newServings.push({ id: randomUUID(), foodId: id, label, grams, isDefault: Boolean(isDefault) });
      }
      continue;
    }
    const want = fieldsOf(f);
    const changed =
      (Object.keys(want) as (keyof typeof want)[]).some((k) =>
        k === "aliases"
          ? JSON.stringify(row.aliases) !== JSON.stringify(want.aliases)
          : row[k] !== want[k],
      ) || row.deletedAt !== null;
    if (changed) {
      await prisma.foodItem.update({ where: { id: row.id }, data: { ...want, deletedAt: null } });
      updated++;
    }
    const byLabel = new Map(row.servings.map((s) => [s.label, s]));
    for (const [label, grams, isDefault] of f.servings) {
      const cur = byLabel.get(label);
      if (!cur) {
        newServings.push({ id: randomUUID(), foodId: row.id, label, grams, isDefault: Boolean(isDefault) });
      } else if (cur.grams !== grams || cur.isDefault !== Boolean(isDefault)) {
        await prisma.foodServing.update({ where: { id: cur.id }, data: { grams, isDefault: Boolean(isDefault) } });
      }
      byLabel.delete(label);
    }
    // Servings dropped from the defaults go away (entries/recipes referencing them fall back to SetNull).
    if (byLabel.size) {
      await prisma.foodServing.deleteMany({ where: { id: { in: [...byLabel.values()].map((s) => s.id) }, userId: null } });
    }
  }

  if (newFoods.length) await prisma.foodItem.createMany({ data: newFoods });
  if (newServings.length) await prisma.foodServing.createMany({ data: newServings });
  return `foods: ${FOODS.length} defaults (${newFoods.length} created, ${updated} updated, ${FOODS.length - newFoods.length - updated} unchanged)`;
}
