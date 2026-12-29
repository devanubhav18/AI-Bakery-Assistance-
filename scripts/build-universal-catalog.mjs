import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const USER_AGENT = "BakeryProAssistant/1.0 (universal-catalog-builder; contact@bakerypro.local)";
const IMG_OUT_DIR = path.join(process.cwd(), "public", "images", "universal");
const MANIFEST_OUT = path.join(process.cwd(), "src", "lib", "catalog", "universalCatalogSeed.json");

const CATEGORY_DEFS = [
  { name: "Chocolates", slug: "chocolates", sortOrder: 1, description: "Packaged chocolates, bars, wafers, and gifting boxes." },
  { name: "Chips and Snacks", slug: "chips-and-snacks", sortOrder: 2, description: "Potato chips, extruded snacks, namkeen, bhujia, and popcorn." },
  { name: "Biscuits and Cookies", slug: "biscuits-and-cookies", sortOrder: 3, description: "Packaged biscuits, cream cookies, Marie, crackers, and bakery cookies." },
  { name: "Cold Drinks and Beverages", slug: "cold-drinks-and-beverages", sortOrder: 4, description: "Carbonated soft drinks, mango drinks, juices, water, and energy drinks." },
  { name: "Bakery Products", slug: "bakery-products", sortOrder: 5, description: "Cakes, pastries, cupcakes, muffins, brownies, donuts, bread, pav, puffs, and rusk." },
  { name: "Bakery Accessories", slug: "bakery-accessories", sortOrder: 6, description: "Candles, number candles, toppers, sparklers, sprinkles, boxes, boards, and balloons." },
  { name: "Confectionery and Toffees", slug: "confectionery-and-toffees", sortOrder: 7, description: "Chewing gum, mints, lollipops, hard candies, and eclairs." },
  { name: "Packaged Dairy and Spreads", slug: "packaged-dairy-and-spreads", sortOrder: 8, description: "Butter, cream, cheese, milk, chocolate spreads, and jams." },
];

/**
 * Curated Indian Bakery & Retail Starter Catalogue.
 * Note: Synthetic barcodes and unverified MRPs are NEVER invented.
 * Off/Wikimedia queries verify real barcodes, pack sizes, and licensed photography.
 */
const CATALOG_SPEC = [
  // A. CHOCOLATES
  {
    id: "univ_dairy_milk",
    name: "Cadbury Dairy Milk",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "24g",
    aliases: "dairy,dairy milk,cadbury,milk chocolate,dm",
    description: "Classic creamy milk chocolate bar.",
    offQueries: ["Cadbury Dairy Milk Chocolate India", "Cadbury Dairy Milk"],
    brandTokens: ["cadbury", "dairy milk"],
    excludeTokens: ["silk", "bubbly", "oreo", "ice cream", "drink", "bournvita"],
    mode: "OFF",
  },
  {
    id: "univ_dairy_milk_silk",
    name: "Cadbury Dairy Milk Silk",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "60g",
    aliases: "silk,dairy milk silk,cadbury silk,bubbly",
    description: "Rich smooth Dairy Milk Silk chocolate range.",
    offQueries: ["Cadbury Dairy Milk Silk", "Dairy Milk Silk Bubbly"],
    brandTokens: ["silk"],
    excludeTokens: ["ice cream", "drink"],
    mode: "OFF",
  },
  {
    id: "univ_5_star",
    name: "Cadbury 5 Star",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "22g",
    aliases: "5 star,five star,5star,cadbury 5 star",
    description: "Chewy caramel and nougat coated in milk chocolate.",
    offQueries: ["Cadbury 5 Star", "5 Star Chocolate Cadbury"],
    brandTokens: ["5 star", "5star"],
    excludeTokens: ["ice cream", "hotel"],
    mode: "OFF",
  },
  {
    id: "univ_kitkat",
    name: "Nestle KitKat",
    brand: "Nestle",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "38.5g",
    aliases: "kitkat,kit kat,wafer chocolate,nestle",
    description: "Crisp wafer fingers covered in milk chocolate.",
    offQueries: ["Nestle KitKat India", "KitKat chocolate wafer"],
    brandTokens: ["kitkat", "kit kat"],
    excludeTokens: ["cereal", "ice cream", "spread"],
    mode: "OFF",
  },
  {
    id: "univ_perk",
    name: "Cadbury Perk",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "28g",
    aliases: "perk,cadbury perk,wafer",
    description: "Light glucose wafer coated in milk chocolate.",
    offQueries: ["Cadbury Perk", "Perk wafer Cadbury"],
    brandTokens: ["perk"],
    excludeTokens: ["coffee"],
    mode: "OFF",
  },
  {
    id: "univ_munch",
    name: "Nestle Munch",
    brand: "Nestle",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "18g",
    aliases: "munch,nestle munch,crunch wafer",
    description: "Crunchy chocolate-coated wafer bar.",
    offQueries: ["Nestle Munch chocolate", "Munch Nestle"],
    brandTokens: ["munch"],
    excludeTokens: ["dog", "cat", "masala"],
    mode: "OFF",
  },
  {
    id: "univ_gems",
    name: "Cadbury Gems",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "pack",
    defaultPack: "23.7g",
    aliases: "gems,cadbury gems,chocolate buttons,colourful candy",
    description: "Colourful candy-coated milk chocolate buttons.",
    offQueries: ["Cadbury Gems", "Gems chocolate Cadbury"],
    brandTokens: ["gems"],
    excludeTokens: ["cake"],
    mode: "OFF",
  },
  {
    id: "univ_fuse",
    name: "Cadbury Fuse",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "45g",
    aliases: "fuse,cadbury fuse,peanut chocolate",
    description: "Crunchy peanuts, creamy caramel, and fudge centre in chocolate.",
    offQueries: ["Cadbury Fuse"],
    brandTokens: ["fuse"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_milkybar",
    name: "Nestle Milkybar",
    brand: "Nestle",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "25g",
    aliases: "milkybar,milky bar,white chocolate,nestle",
    description: "Creamy white chocolate bar.",
    offQueries: ["Nestle Milkybar India", "Milkybar Nestle"],
    brandTokens: ["milkybar", "milky bar"],
    excludeTokens: ["ice cream"],
    mode: "OFF",
  },
  {
    id: "univ_snickers",
    name: "Snickers Chocolate Bar",
    brand: "Mars",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "45g",
    aliases: "snickers,peanut caramel bar",
    description: "Milk chocolate bar stuffed with roasted peanuts, nougat, and caramel.",
    offQueries: ["Snickers chocolate bar"],
    brandTokens: ["snickers"],
    excludeTokens: ["ice cream", "spread"],
    mode: "OFF",
  },
  {
    id: "univ_mars",
    name: "Mars Chocolate Bar",
    brand: "Mars",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "51g",
    aliases: "mars,mars bar,caramel nougat",
    description: "Classic nougat and caramel milk chocolate bar.",
    offQueries: ["Mars chocolate bar"],
    brandTokens: ["mars"],
    excludeTokens: ["ice cream", "mini", "celebrations"],
    mode: "OFF",
  },
  {
    id: "univ_amul_chocolate",
    name: "Amul Dark & Milk Chocolate",
    brand: "Amul",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "150g",
    aliases: "amul chocolate,amul dark chocolate,amul milk chocolate",
    description: "Indian cocoa chocolate bar from Amul.",
    offQueries: ["Amul Dark Chocolate", "Amul Milk Chocolate"],
    brandTokens: ["amul"],
    excludeTokens: ["ice cream", "butter", "cheese", "lassi"],
    mode: "OFF",
  },
  {
    id: "univ_ferrero_rocher",
    name: "Ferrero Rocher",
    brand: "Ferrero",
    categoryName: "Chocolates",
    unit: "box",
    defaultPack: "200g",
    aliases: "ferrero,rocher,hazelnut gift box,praline",
    description: "Crisp hazelnut and milk chocolate specialty gift pack.",
    offQueries: ["Ferrero Rocher"],
    brandTokens: ["ferrero"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_kinder_joy",
    name: "Kinder Joy",
    brand: "Kinder",
    categoryName: "Chocolates",
    unit: "pack",
    defaultPack: "20g",
    aliases: "kinder joy,kinder,toy chocolate",
    description: "Crispy cocoa wafer balls in milky and cocoa creams with surprise toy.",
    offQueries: ["Kinder Joy"],
    brandTokens: ["kinder joy"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_bournville",
    name: "Cadbury Bournville Dark Chocolate",
    brand: "Cadbury",
    categoryName: "Chocolates",
    unit: "bar",
    defaultPack: "80g",
    aliases: "bournville,dark chocolate,cadbury bournville",
    description: "Rich dark chocolate bar.",
    offQueries: ["Cadbury Bournville"],
    brandTokens: ["bournville"],
    excludeTokens: [],
    mode: "OFF",
  },

  // B. CHIPS AND SNACKS
  {
    id: "univ_lays",
    name: "Lay's Potato Chips",
    brand: "Lay's",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "50g",
    aliases: "lays,lay's,magic masala,classic salted,cream onion,potato chips",
    description: "Crispy packaged potato chips in popular Indian flavours.",
    offQueries: ["Lays India Magic Masala", "Lays Classic Salted India", "Lays American Style Cream Onion"],
    brandTokens: ["lay"],
    excludeTokens: ["stax", "baked", "dip"],
    mode: "OFF",
  },
  {
    id: "univ_kurkure",
    name: "Kurkure Masala Munch",
    brand: "Kurkure",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "75g",
    aliases: "kurkure,masala munch,chilli chatka,puffcorn",
    description: "Spiced crunchy corn puff namkeen snack.",
    offQueries: ["Kurkure Masala Munch", "Kurkure"],
    brandTokens: ["kurkure"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_bingo",
    name: "Bingo! Mad Angles & Chips",
    brand: "Bingo!",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "60g",
    aliases: "bingo,mad angles,tedhe medhe,achari masti",
    description: "Crunchy triangular chips & masala snacks from ITC Bingo!.",
    offQueries: ["Bingo Mad Angles", "Bingo Tedhe Medhe", "ITC Bingo"],
    brandTokens: ["bingo"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_uncle_chipps",
    name: "Uncle Chipps",
    brand: "Uncle Chipps",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "50g",
    aliases: "uncle chipps,uncle chips,spicy treat,plain salted",
    description: "Classic ridged potato wafers in Indian spice and salted flavours.",
    offQueries: ["Uncle Chipps", "Uncle Chips"],
    brandTokens: ["uncle"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_haldirams",
    name: "Haldiram's Namkeen & Bhujia",
    brand: "Haldiram's",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "200g",
    aliases: "haldiram,haldirams,aloo bhujia,bhujia sev,moong dal,khatta meetha,namkeen",
    description: "Traditional Indian namkeen, aloo bhujia, sev, and dal snacks.",
    offQueries: ["Haldiram Aloo Bhujia", "Haldiram Bhujia Sev", "Haldiram Moong Dal"],
    brandTokens: ["haldiram"],
    excludeTokens: ["sweet", "gulab", "rasgulla", "papdi"],
    mode: "OFF",
  },
  {
    id: "univ_popcorn",
    name: "Act II Packaged Popcorn",
    brand: "Act II",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "60g",
    aliases: "popcorn,act ii,act 2,butter popcorn,cheese popcorn",
    description: "Ready-to-eat and instant butter/masala packaged popcorn.",
    offQueries: ["Act II Popcorn", "Act 2 Popcorn India"],
    brandTokens: ["popcorn"],
    excludeTokens: ["maize"],
    mode: "OFF",
  },
  {
    id: "univ_potato_chips_generic",
    name: "Classic Salted Potato Wafers",
    brand: "Balaji / Regional Wafers",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "40g",
    aliases: "potato chips,wafers,salted chips,balaji wafers",
    description: "Lightly salted crispy potato wafers.",
    offQueries: ["Balaji Wafers", "Simply Salted Potato Chips India"],
    brandTokens: ["wafer", "chips", "balaji"],
    excludeTokens: ["chocolate"],
    mode: "OFF",
  },
  {
    id: "univ_masala_snacks",
    name: "Bikaneri & Masala Mixture Snacks",
    brand: "Haldiram's / Bikaji",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "150g",
    aliases: "masala snack,mixture,bhujia,bikaji,chakli,sev",
    description: "Spicy Indian tea-time masala mixture and bhujia snacks.",
    offQueries: ["Bikaji Bhujia", "Haldiram Mixture"],
    brandTokens: ["bikaji", "mixture", "bhujia", "haldiram"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_pringles",
    name: "Pringles Potato Crisps",
    brand: "Pringles",
    categoryName: "Chips and Snacks",
    unit: "can",
    defaultPack: "107g",
    aliases: "pringles,potato crisps,sour cream onion",
    description: "Stackable potato crisps canister.",
    offQueries: ["Pringles Original", "Pringles Sour Cream Onion"],
    brandTokens: ["pringles"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_doritos",
    name: "Doritos Tortilla Chips",
    brand: "Doritos",
    categoryName: "Chips and Snacks",
    unit: "pack",
    defaultPack: "82.5g",
    aliases: "doritos,nacho chips,cheese nachos,sweet chilli",
    description: "Crunchy flavoured corn tortilla chips.",
    offQueries: ["Doritos Nacho Cheese", "Doritos Sweet Chilli India"],
    brandTokens: ["doritos"],
    excludeTokens: [],
    mode: "OFF",
  },

  // C. BISCUITS AND COOKIES
  {
    id: "univ_oreo",
    name: "Cadbury Oreo Biscuits",
    brand: "Oreo",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "120g",
    aliases: "oreo,chocolate biscuit,vanilla creme,sandwich cookie",
    description: "Chocolate sandwich cookies with vanilla or chocolate creme.",
    offQueries: ["Oreo Chocolate Sandwich Cookies", "Oreo Vanilla India"],
    brandTokens: ["oreo"],
    excludeTokens: ["ice cream", "milkshake", "cereal", "silk"],
    mode: "OFF",
  },
  {
    id: "univ_parle_g",
    name: "Parle-G Glucose Biscuits",
    brand: "Parle",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "80g",
    aliases: "parle g,parle-g,glucose biscuit,chai biscuit",
    description: "India's iconic tea-time glucose biscuits.",
    offQueries: ["Parle G Biscuit", "Parle-G"],
    brandTokens: ["parle"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_good_day",
    name: "Britannia Good Day Cookies",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "75g",
    aliases: "good day,goodday,cashew cookie,butter cookie,britannia",
    description: "Rich butter and cashew cookies.",
    offQueries: ["Britannia Good Day", "Good Day Cashew Cookies"],
    brandTokens: ["good day"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_hide_and_seek",
    name: "Parle Hide & Seek Chocolate Chip Cookies",
    brand: "Parle",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "100g",
    aliases: "hide and seek,hide & seek,choco chip cookie,parle",
    description: "Moulded chocolate chip cookies.",
    offQueries: ["Parle Hide Seek", "Hide and Seek Milano"],
    brandTokens: ["hide", "seek"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_bourbon",
    name: "Britannia Bourbon Biscuits",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "150g",
    aliases: "bourbon,chocolate cream biscuit,sugar crystals,britannia",
    description: "Chocolate cream biscuits dusted with sparkling sugar crystals.",
    offQueries: ["Britannia Bourbon"],
    brandTokens: ["bourbon"],
    excludeTokens: ["whiskey", "vanilla"],
    mode: "OFF",
  },
  {
    id: "univ_marie_gold",
    name: "Britannia Marie Gold Biscuits",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "120g",
    aliases: "marie gold,marie biscuit,tea biscuit,britannia",
    description: "Light crisp tea-time Marie biscuits.",
    offQueries: ["Britannia Marie Gold"],
    brandTokens: ["marie"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_monaco",
    name: "Parle Monaco Salted Biscuits",
    brand: "Parle",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "75g",
    aliases: "monaco,salted cracker,parle monaco",
    description: "Light crispy salted biscuits.",
    offQueries: ["Parle Monaco"],
    brandTokens: ["monaco"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_dark_fantasy",
    name: "Sunfeast Dark Fantasy Choco Fills",
    brand: "Sunfeast",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "75g",
    aliases: "dark fantasy,choco fills,sunfeast,molten chocolate cookie",
    description: "Rich cookie shell filled with molten chocolate creme.",
    offQueries: ["Sunfeast Dark Fantasy"],
    brandTokens: ["dark fantasy"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_jim_jam",
    name: "Britannia Jim Jam Cream Biscuits",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "138g",
    aliases: "jim jam,jimjam,jam biscuit,cream biscuit,treat",
    description: "Vanilla cream biscuits topped with tangy fruit jam centre.",
    offQueries: ["Britannia Jim Jam", "Treat Jim Jam"],
    brandTokens: ["jim"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_treat",
    name: "Britannia Treat Cream Biscuits",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "60g",
    aliases: "treat,britannia treat,orange cream,chocolate cream,croissant",
    description: "Sweet cream-filled biscuits and snack treats.",
    offQueries: ["Britannia Treat"],
    brandTokens: ["treat"],
    excludeTokens: ["dog", "cat", "pet"],
    mode: "OFF",
  },
  {
    id: "univ_krackjack",
    name: "Parle KrackJack Biscuits",
    brand: "Parle",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "75g",
    aliases: "krackjack,krack jack,sweet salty biscuit,parle",
    description: "Sweet and salty crispy crackers.",
    offQueries: ["Parle Krackjack", "Krack Jack"],
    brandTokens: ["krack"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_little_hearts",
    name: "Britannia Little Hearts",
    brand: "Britannia",
    categoryName: "Biscuits and Cookies",
    unit: "pack",
    defaultPack: "75g",
    aliases: "little hearts,sugar puff biscuit,heart biscuit",
    description: "Heart-shaped sugar-glazed crispy puff biscuits.",
    offQueries: ["Britannia Little Hearts"],
    brandTokens: ["little hearts"],
    excludeTokens: [],
    mode: "OFF",
  },

  // D. COLD DRINKS AND BEVERAGES
  {
    id: "univ_coca_cola",
    name: "Coca-Cola",
    brand: "Coca-Cola",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "750ml",
    aliases: "coke,coca cola,cold drink,cola",
    description: "Chilled carbonated cola beverage.",
    offQueries: ["Coca Cola 750ml India", "Coca-Cola Classic"],
    brandTokens: ["coca"],
    excludeTokens: ["zero", "diet", "light"],
    mode: "OFF",
  },
  {
    id: "univ_thums_up",
    name: "Thums Up",
    brand: "Thums Up",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "250ml",
    aliases: "thums up,thumbs up,cola,strong soda",
    description: "Strong sparkling Indian cola drink.",
    offQueries: ["Thums Up", "Thums Up 750ml"],
    brandTokens: ["thums"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_sprite",
    name: "Sprite Lemon-Lime",
    brand: "Sprite",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "750ml",
    aliases: "sprite,lemon lime soda,cold drink",
    description: "Clear crisp lemon-lime carbonated drink.",
    offQueries: ["Sprite lemon lime", "Sprite 750ml"],
    brandTokens: ["sprite"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_fanta",
    name: "Fanta Orange",
    brand: "Fanta",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "750ml",
    aliases: "fanta,orange soda,cold drink",
    description: "Sparkling orange-flavoured beverage.",
    offQueries: ["Fanta Orange bottle", "Fanta Orange India"],
    brandTokens: ["fanta"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_limca",
    name: "Limca Lemon Drink",
    brand: "Limca",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "750ml",
    aliases: "limca,nimbu soda,lime drink",
    description: "Cloudy lemony sparkling refresher.",
    offQueries: ["Limca drink India", "Limca"],
    brandTokens: ["limca"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_maaza",
    name: "Maaza Mango Drink",
    brand: "Maaza",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "600ml",
    aliases: "maaza,mango juice,mango drink",
    description: "Rich Alphonso mango fruit drink.",
    offQueries: ["Maaza Mango Drink India", "Maaza"],
    brandTokens: ["maaza"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_slice",
    name: "Slice Thick Mango Drink",
    brand: "Slice",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "600ml",
    aliases: "slice,mango slice,tropicana slice",
    description: "Thick mango beverage.",
    offQueries: ["Slice Mango Drink", "Tropicana Slice Mango"],
    brandTokens: ["slice"],
    excludeTokens: ["cheese", "bread", "pizza"],
    mode: "OFF",
  },
  {
    id: "univ_real_juice",
    name: "Real Fruit Power Juice",
    brand: "Dabur Real",
    categoryName: "Cold Drinks and Beverages",
    unit: "pack",
    defaultPack: "1L",
    aliases: "real juice,mixed fruit juice,dabur real,tetra pack",
    description: "Packaged fruit juice tetra pack.",
    offQueries: ["Real Fruit Power Mixed Fruit", "Real Mango Juice Dabur"],
    brandTokens: ["real"],
    excludeTokens: ["cheese", "butter", "chocolate"],
    mode: "OFF",
  },
  {
    id: "univ_packaged_water",
    name: "Bisleri Packaged Drinking Water",
    brand: "Bisleri",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "1L",
    aliases: "water bottle,bisleri,mineral water,drinking water",
    description: "Chilled sealed packaged drinking water bottle.",
    offQueries: ["Bisleri Mineral Water", "Bisleri 1L"],
    brandTokens: ["bisleri"],
    excludeTokens: ["soda"],
    mode: "OFF",
  },
  {
    id: "univ_red_bull",
    name: "Red Bull Energy Drink",
    brand: "Red Bull",
    categoryName: "Cold Drinks and Beverages",
    unit: "can",
    defaultPack: "250ml",
    aliases: "energy drink,red bull,sting",
    description: "Carbonated taurine & caffeine energy drink.",
    offQueries: ["Red Bull Energy Drink 250ml"],
    brandTokens: ["red bull"],
    excludeTokens: ["sugarfree", "sugar free"],
    mode: "OFF",
  },
  {
    id: "univ_pepsi",
    name: "Pepsi Cola",
    brand: "Pepsi",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "750ml",
    aliases: "pepsi,cola,soft drink",
    description: "Chilled sparkling Pepsi cola.",
    offQueries: ["Pepsi Cola India", "Pepsi 750ml"],
    brandTokens: ["pepsi"],
    excludeTokens: ["diet", "black", "max"],
    mode: "OFF",
  },
  {
    id: "univ_amul_kool",
    name: "Amul Kool Flavoured Milk",
    brand: "Amul",
    categoryName: "Cold Drinks and Beverages",
    unit: "bottle",
    defaultPack: "180ml",
    aliases: "amul kool,kesar milk,badam milk,flavoured milk,cold coffee",
    description: "Ready-to-drink chilled flavoured milk bottle.",
    offQueries: ["Amul Kool", "Amul Kool Kesar"],
    brandTokens: ["amul kool"],
    excludeTokens: [],
    mode: "OFF",
  },

  // E. BAKERY PRODUCTS (Fresh / Daily Counter Items — Wikimedia Commons CC/PD)
  {
    id: "univ_birthday_cake",
    name: "Classic Birthday Celebration Cake",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "cake",
    defaultPack: "500g",
    aliases: "birthday cake,cream cake,celebration cake,fresh cream",
    description: "Decorated fresh cream celebration cake for birthdays.",
    wmQueries: ["birthday cake whipped cream berries", "decorated birthday cake"],
    mode: "WM",
  },
  {
    id: "univ_chocolate_cake",
    name: "Chocolate Truffle Cake",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "cake",
    defaultPack: "500g",
    aliases: "chocolate cake,truffle cake,dutch truffle,ganache cake",
    description: "Moist chocolate sponge layered with dark chocolate ganache.",
    wmQueries: ["chocolate cake ganache", "chocolate truffle cake"],
    mode: "WM",
  },
  {
    id: "univ_black_forest_cake",
    name: "Black Forest Cake",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "cake",
    defaultPack: "500g",
    aliases: "black forest,cherry chocolate cake,bf cake",
    description: "Chocolate sponge, whipped cream, cherries, and dark chocolate curls.",
    wmQueries: ["Black Forest gateau", "Black forest cake cherry"],
    mode: "WM",
  },
  {
    id: "univ_pineapple_cake",
    name: "Fresh Cream Pineapple Cake",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "cake",
    defaultPack: "500g",
    aliases: "pineapple cake,fruit cake,eggless pineapple",
    description: "Light vanilla sponge layered with pineapple compote and cream.",
    wmQueries: ["pineapple cream cake", "pineapple cake slice cream"],
    mode: "WM",
  },
  {
    id: "univ_red_velvet_cake",
    name: "Red Velvet Cream Cheese Cake",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "cake",
    defaultPack: "500g",
    aliases: "red velvet,red velvet cake,cream cheese cake",
    description: "Crimson velvet sponge layered with smooth cream cheese frosting.",
    wmQueries: ["red velvet cake", "red velvet cake frosting"],
    mode: "WM",
  },
  {
    id: "univ_pastries",
    name: "Assorted Bakery Pastries (Slice)",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 slice",
    aliases: "pastry,pastries,cake slice,chocolate pastry",
    description: "Single-serve iced pastry slices (Chocolate / Pineapple / Black Forest).",
    wmQueries: ["chocolate pastry slice bakery", "cake slice pastry"],
    mode: "WM",
  },
  {
    id: "univ_cupcakes",
    name: "Frosted Bakery Cupcakes",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "cupcake,cupcakes,frosted cupcake,chocolate cupcake",
    description: "Swirled buttercream or ganache frosted cupcakes.",
    wmQueries: ["frosted chocolate cupcake", "vanilla cupcakes buttercream"],
    mode: "WM",
  },
  {
    id: "univ_muffins",
    name: "Chocolate Chip & Blueberry Muffins",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "muffin,muffins,choco chip muffin,tea cake",
    description: "Soft baked bakery muffins.",
    wmQueries: ["chocolate chip muffin", "blueberry muffin bakery"],
    mode: "WM",
  },
  {
    id: "univ_brownies",
    name: "Walnut Chocolate Fudge Brownie",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "brownie,brownies,fudge brownie,walnut brownie",
    description: "Dense fudgy chocolate brownie square.",
    wmQueries: ["chocolate fudge brownie", "walnut chocolate brownie"],
    mode: "WM",
  },
  {
    id: "univ_donuts",
    name: "Chocolate & Glazed Donuts",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "donut,doughnut,donuts,chocolate donut,glazed donut",
    description: "Soft ring doughnuts dipped in chocolate glaze or sprinkles.",
    wmQueries: ["chocolate glazed doughnut", "doughnuts sprinkles"],
    mode: "WM",
  },
  {
    id: "univ_bread",
    name: "Fresh Sandwich Loaf Bread",
    brand: "House Bakery / Harvest",
    categoryName: "Bakery Products",
    unit: "loaf",
    defaultPack: "400g",
    aliases: "bread,white bread,brown bread,sandwich loaf,sliced bread",
    description: "Soft sliced bakery bread loaf.",
    wmQueries: ["sliced white bread loaf", "whole wheat bread loaf"],
    mode: "WM",
  },
  {
    id: "univ_pav",
    name: "Ladi Pav & Burger Buns",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "pack",
    defaultPack: "6 pcs",
    aliases: "pav,ladi pav,burger bun,dinner roll,vada pav bun",
    description: "Soft pillowy ladi pav squares and sesame burger buns.",
    wmQueries: ["dinner rolls buns tray", "ladi pav Indian bread buns"],
    mode: "WM",
  },
  {
    id: "univ_puffs",
    name: "Crispy Veg Puff Pastry",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "puff,veg puff,egg puff,paneer puff,bakery puff",
    description: "Flaky golden puff pastry stuffed with spiced filling.",
    wmQueries: ["puff pastry savory turnover", "indian veg puff patty"],
    mode: "WM",
  },
  {
    id: "univ_patties",
    name: "Masala Aloo Baked Patties",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "patty,patties,aloo patties,paneer patty,masala patty",
    description: "Crisp layered baked patties filled with spiced potato masala.",
    wmQueries: ["baked savory puff patty", "aloo patty puff pastry"],
    mode: "WM",
  },
  {
    id: "univ_rusk",
    name: "Crispy Milk & Elaichi Rusk",
    brand: "Britannia / House Bakery",
    categoryName: "Bakery Products",
    unit: "pack",
    defaultPack: "200g",
    aliases: "rusk,toast,suji rusk,milk rusk,tea toast",
    description: "Twice-baked golden crunchy tea-time toast rusks.",
    offQueries: ["Britannia Toastea Rusk", "Parle Rusk"],
    wmQueries: ["rusk toast biscuits"],
    mode: "OFF_THEN_WM",
  },
  {
    id: "univ_croissant",
    name: "Fresh Butter Croissant",
    brand: "House Bakery",
    categoryName: "Bakery Products",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "croissant,butter croissant,khari",
    description: "Flaky golden laminated butter croissant.",
    wmQueries: ["butter croissant pastry"],
    mode: "WM",
  },

  // F. BAKERY ACCESSORIES (Wikimedia Commons CC/PD — strict verification!)
  {
    id: "univ_birthday_candles",
    name: "Classic Birthday Candles (Pack)",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "12 pcs",
    aliases: "birthday candles,candles,wax candles,cake candles",
    description: "Spiral and metallic birthday cake candles.",
    wmQueries: ["birthday candles cake", "colorful birthday candles"],
    mode: "WM",
  },
  {
    id: "univ_number_candles",
    name: "Metallic Number Candles (0-9)",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "number candle,digit candle,numeral candle,gold candle",
    description: "Gold and glitter numeral candles for milestone birthdays.",
    wmQueries: ["number birthday candle cake", "numeral candle cake"],
    mode: "WM",
  },
  {
    id: "univ_cake_toppers",
    name: "Happy Birthday Cake Topper",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "cake topper,happy birthday topper,acrylic topper",
    description: "Decorative acrylic or paper topper for celebration cakes.",
    wmQueries: ["happy birthday cake topper"],
    mode: "WM",
  },
  {
    id: "univ_cake_sparklers",
    name: "Birthday Cake Fountain Sparklers",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "4 pcs",
    aliases: "sparkler,cake sparkler,fountain candle,anardana candle",
    description: "Safe indoor fountain sparkler candles for cake cutting.",
    wmQueries: ["cake fountain candle sparkler", "birthday sparkler cake"],
    mode: "WM",
  },
  {
    id: "univ_cake_sprinkles",
    name: "Rainbow & Choco Cake Sprinkles",
    brand: "Baking Essentials",
    categoryName: "Bakery Accessories",
    unit: "bottle",
    defaultPack: "100g",
    aliases: "sprinkles,sugar pearls,vermicelli,cake sprinkles,toppings",
    description: "Edible rainbow sugar sprinkles and vermicelli toppings.",
    wmQueries: ["rainbow cake sprinkles", "sugar sprinkles baking"],
    mode: "WM",
  },
  {
    id: "univ_cake_decorations",
    name: "Edible Fondant & Cake Decorations",
    brand: "Baking Essentials",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "1 set",
    aliases: "cake decoration,fondant flower,sugar decoration",
    description: "Edible fondant toppers and sugar cake decorations.",
    wmQueries: ["fondant cake decorations flowers"],
    mode: "WM",
  },
  {
    id: "univ_cake_boxes",
    name: "White Corrugated Cake Boxes",
    brand: "Bakery Packaging",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "10 pcs",
    aliases: "cake box,pastry box,half kg box,1kg box,packaging",
    description: "Food-grade white takeaway cake & pastry boxes.",
    wmQueries: ["white cardboard cake box bakery", "pastry box cardboard"],
    mode: "WM",
  },
  {
    id: "univ_cake_boards",
    name: "Gold & Silver Cake Base Boards",
    brand: "Bakery Packaging",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "10 pcs",
    aliases: "cake board,cake base,drum board,mdf cake base",
    description: "Sturdy laminated round cake base drums.",
    wmQueries: ["gold cake board base"],
    mode: "WM",
  },
  {
    id: "univ_balloons",
    name: "Metallic Party Latex Balloons",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "pack",
    defaultPack: "25 pcs",
    aliases: "balloons,birthday balloons,foil balloon,party balloon",
    description: "Assorted metallic celebration balloons.",
    wmQueries: ["colorful party balloons", "birthday balloons"],
    mode: "WM",
  },
  {
    id: "univ_party_popper",
    name: "Party Popper & Birthday Banner Set",
    brand: "Party Celebration",
    categoryName: "Bakery Accessories",
    unit: "piece",
    defaultPack: "1 pc",
    aliases: "party popper,snow spray,birthday knife,cake knife,birthday cap",
    description: "Confetti party poppers, banners, and celebration accessories.",
    wmQueries: ["confetti party popper", "happy birthday banner"],
    mode: "WM",
  },

  // G. ADDITIONAL CATEGORIES: CONFECTIONERY & TOFFEES + PACKAGED DAIRY & SPREADS
  {
    id: "univ_happydent",
    name: "Happydent White Chewing Gum",
    brand: "Happydent",
    categoryName: "Confectionery and Toffees",
    unit: "pack",
    defaultPack: "26.4g",
    aliases: "happydent,chewing gum,mint gum",
    description: "Sugar-free mint chewing gum.",
    offQueries: ["Happydent White"],
    brandTokens: ["happydent"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_center_fresh",
    name: "Center Fresh Chewing Gum",
    brand: "Center Fresh",
    categoryName: "Confectionery and Toffees",
    unit: "pack",
    defaultPack: "15.6g",
    aliases: "center fresh,chewing gum,mint",
    description: "Liquid-filled refreshing mint chewing gum.",
    offQueries: ["Center Fresh"],
    brandTokens: ["center"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_mentos",
    name: "Mentos Mint & Fruit Rolls",
    brand: "Mentos",
    categoryName: "Confectionery and Toffees",
    unit: "roll",
    defaultPack: "37.5g",
    aliases: "mentos,mint roll,candy roll",
    description: "Chewy dragee mint and fruit candies.",
    offQueries: ["Mentos Mint", "Mentos Fruit"],
    brandTokens: ["mentos"],
    excludeTokens: ["gum bottle"],
    mode: "OFF",
  },
  {
    id: "univ_pulse_candy",
    name: "Pass Pass Pulse Kachcha Aam Candy",
    brand: "DS Group",
    categoryName: "Confectionery and Toffees",
    unit: "jar",
    defaultPack: "190g",
    aliases: "pulse,pulse candy,kachcha aam,toffee",
    description: "Tangy raw mango hard candy with masala centre.",
    offQueries: ["Pulse Candy Kachcha Aam", "Pass Pass Pulse"],
    brandTokens: ["pulse"],
    excludeTokens: ["oats", "flour", "lentil"],
    mode: "OFF",
  },
  {
    id: "univ_alpenliebe",
    name: "Alpenliebe Cream Caramel Toffee",
    brand: "Alpenliebe",
    categoryName: "Confectionery and Toffees",
    unit: "pack",
    defaultPack: "100g",
    aliases: "alpenliebe,toffee,caramel candy,lollipop,juzt jelly",
    description: "Rich milky caramel candies and lollipops.",
    offQueries: ["Alpenliebe", "Alpenliebe Juzt Jelly"],
    brandTokens: ["alpenliebe"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_choclairs",
    name: "Cadbury Choclairs Gold",
    brand: "Cadbury",
    categoryName: "Confectionery and Toffees",
    unit: "pack",
    defaultPack: "150g",
    aliases: "choclairs,eclairs,chocolate toffee,cadbury eclairs",
    description: "Golden caramel toffees with rich chocolate centre.",
    offQueries: ["Cadbury Choclairs", "Cadbury Eclairs"],
    brandTokens: ["choclairs", "eclair"],
    excludeTokens: ["pastry", "cake"],
    mode: "OFF",
  },
  {
    id: "univ_amul_butter",
    name: "Amul Pasteurised Butter",
    brand: "Amul",
    categoryName: "Packaged Dairy and Spreads",
    unit: "pack",
    defaultPack: "100g",
    aliases: "amul butter,butter,makkhan,table butter",
    description: "Classic salted pasteurised table butter.",
    offQueries: ["Amul Pasteurised Butter", "Amul Butter 100g"],
    brandTokens: ["amul", "butter"],
    excludeTokens: ["biscuit", "cookie", "ice cream", "peanut"],
    mode: "OFF",
  },
  {
    id: "univ_amul_cream",
    name: "Amul Fresh Cream",
    brand: "Amul",
    categoryName: "Packaged Dairy and Spreads",
    unit: "pack",
    defaultPack: "250ml",
    aliases: "amul cream,fresh cream,whipping cream,dairy cream",
    description: "25% milk fat low-fat fresh cream tetra pack.",
    offQueries: ["Amul Fresh Cream 250ml", "Amul Fresh Cream"],
    brandTokens: ["amul", "cream"],
    excludeTokens: ["ice cream", "biscuit", "oreo"],
    mode: "OFF",
  },
  {
    id: "univ_amul_cheese",
    name: "Amul Processed Cheese Slices",
    brand: "Amul",
    categoryName: "Packaged Dairy and Spreads",
    unit: "pack",
    defaultPack: "200g",
    aliases: "amul cheese,cheese slices,sandwich cheese",
    description: "Individually wrapped cheese slices for sandwiches & burgers.",
    offQueries: ["Amul Cheese Slices", "Amul Processed Cheese"],
    brandTokens: ["amul", "cheese"],
    excludeTokens: [],
    mode: "OFF",
  },
  {
    id: "univ_nutella",
    name: "Nutella Hazelnut Spread",
    brand: "Ferrero",
    categoryName: "Packaged Dairy and Spreads",
    unit: "jar",
    defaultPack: "350g",
    aliases: "nutella,hazelnut spread,chocolate spread",
    description: "Hazelnut spread with cocoa.",
    offQueries: ["Nutella Hazelnut Spread 350g", "Nutella"],
    brandTokens: ["nutella"],
    excludeTokens: ["biscuit", "b-ready", "go"],
    mode: "OFF",
  },
  {
    id: "univ_kissan_jam",
    name: "Kissan Mixed Fruit Jam",
    brand: "Kissan",
    categoryName: "Packaged Dairy and Spreads",
    unit: "jar",
    defaultPack: "200g",
    aliases: "kissan jam,fruit jam,bread jam,mixed fruit",
    description: "Classic mixed fruit jam for bread and cakes.",
    offQueries: ["Kissan Mixed Fruit Jam"],
    brandTokens: ["kissan", "jam"],
    excludeTokens: ["ketchup", "tomato"],
    mode: "OFF",
  },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getImageDimensions(buf) {
  // PNG
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {
      ext: ".png",
      mime: "image/png",
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // JPEG SOF parsing
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      if (i + 3 >= buf.length) break;
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3 && i + 8 < buf.length) {
        return {
          ext: ".jpg",
          mime: "image/jpeg",
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      i += 2 + Math.max(2, len);
    }
    return { ext: ".jpg", mime: "image/jpeg", width: null, height: null };
  }
  return null;
}

async function fetchJsonWithRetry(url, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      const text = await res.text();
      if (!text.startsWith("{") && !text.startsWith("[")) return null;
      return JSON.parse(text);
    } catch {
      await sleep(700 * (attempt + 1));
    }
  }
  return null;
}

async function searchOffProducts(query) {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&page_size=12&fields=code,product_name,brands,quantity,image_url,image_front_url`;
  const data = await fetchJsonWithRetry(url, 2);
  if (!data || !Array.isArray(data.hits)) return [];
  return data.hits;
}

function normalizeImageUrlCandidates(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return [];
  const trimmed = rawUrl.trim();
  const candidates = [];
  if (trimmed.includes(".400.jpg")) {
    candidates.push(trimmed.replace(".400.jpg", ".full.jpg"));
  }
  candidates.push(trimmed);
  return candidates;
}

async function downloadAndValidateImage(url, destBaseName, minSide = 300) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("jpeg") && !ct.includes("jpg") && !ct.includes("png")) {
      return null;
    }
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.length < 4000 || buf.length > 5 * 1024 * 1024) return null;
    const dims = getImageDimensions(buf);
    if (!dims) return null;
    if (dims.width && dims.height) {
      if (Math.max(dims.width, dims.height) < minSide) return null;
      if (Math.min(dims.width, dims.height) < 180) return null;
    }
    const filename = `${destBaseName}${dims.ext}`;
    const fullPath = path.join(IMG_OUT_DIR, filename);
    await fs.writeFile(fullPath, buf);
    return {
      publicUrl: `/images/universal/${filename}`,
      width: dims.width,
      height: dims.height,
      bytes: buf.length,
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
    };
  } catch {
    return null;
  }
}

function isAllowedCommonsLicense(licRaw = "") {
  const l = licRaw.toLowerCase();
  if (l.includes("noncommercial") || l.includes("-nc") || l.includes("-nd") || l.includes("fair use")) {
    return false;
  }
  return (
    l.includes("cc0") ||
    l.includes("public domain") ||
    l === "pd" ||
    l.includes("cc by") ||
    l.includes("cc-by")
  );
}

function stripHtml(s = "") {
  return String(s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

async function searchWikimediaCommons(query) {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=6` +
    `&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=900&format=json`;
  const data = await fetchJsonWithRetry(url, 2);
  if (!data?.query?.pages) return [];
  const pages = Object.values(data.query.pages);
  const candidates = [];
  for (const p of pages) {
    const ii = p?.imageinfo?.[0];
    if (!ii) continue;
    const mime = (ii.mime || "").toLowerCase();
    if (mime !== "image/jpeg" && mime !== "image/png" && !mime.includes("webp")) continue;
    // Prefer 900px JPG/PNG thumbnail if source is large or WebP; otherwise original if JPG/PNG
    const thumbUrl = ii.thumburl;
    const origUrl = mime === "image/jpeg" || mime === "image/png" ? ii.url : thumbUrl;
    const pickUrl = thumbUrl || origUrl;
    if (!pickUrl) continue;
    const licShort = ii.extmetadata?.LicenseShortName?.value || "";
    if (!isAllowedCommonsLicense(licShort)) continue;
    const w = ii.thumbwidth || ii.width || 0;
    const h = ii.thumbheight || ii.height || 0;
    if (Math.max(w, h) < 400) continue;
    const artist = stripHtml(ii.extmetadata?.Artist?.value || "Wikimedia Commons contributor").slice(0, 120);
    candidates.push({
      title: p.title,
      url: pickUrl,
      sourcePageUrl: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
      license: licShort.trim(),
      attribution: `${artist} (${licShort.trim()}) via Wikimedia Commons`,
      width: w,
      height: h,
    });
  }
  return candidates;
}

function matchesSpec(hit, spec) {
  const text = `${hit.product_name || ""} ${(hit.brands || []).join(" ")}`.toLowerCase();
  for (const bad of spec.excludeTokens || []) {
    if (text.includes(bad.toLowerCase())) return false;
  }
  if ((spec.brandTokens || []).length > 0) {
    return spec.brandTokens.some((tok) => text.includes(tok.toLowerCase()));
  }
  return true;
}

function cleanPackSize(qty) {
  if (!qty || typeof qty !== "string") return undefined;
  const cleaned = qty.replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length > 35) return undefined;
  return cleaned;
}

function isCleanEan(code) {
  return typeof code === "string" && /^\d{8,14}$/.test(code.trim());
}

async function main() {
  await fs.mkdir(IMG_OUT_DIR, { recursive: true });
  const usedImageHashes = new Set();
  const usedBarcodes = new Set();
  const built = [];

  for (const spec of CATALOG_SPEC) {
    let resolvedImage = null;
    let imageSource = null;
    let imageLicense = null;
    let imageAttribution = null;
    let imageSourceUrl = null;
    let primaryBarcode = null;
    let primaryPackSize = spec.defaultPack;
    const variants = [];

    if (spec.mode === "OFF" || spec.mode === "OFF_THEN_WM") {
      const collectedHits = [];
      for (const q of spec.offQueries || []) {
        const hits = await searchOffProducts(q);
        for (const h of hits) {
          if (matchesSpec(h, spec) && (h.image_url || h.image_front_url)) {
            collectedHits.push(h);
          }
        }
        await sleep(180);
      }

      // Deduplicate by normalized barcode and packSize
      const seenCodes = new Set();
      const seenVariantKey = new Set();
      for (const h of collectedHits) {
        const code = String(h.code || "").trim();
        if (!isCleanEan(code) || seenCodes.has(code) || usedBarcodes.has(code)) continue;
        seenCodes.add(code);

        const pack = cleanPackSize(h.quantity);
        const vName = h.product_name
          ? String(h.product_name).trim().slice(0, 80)
          : `${spec.name}${pack ? ` (${pack})` : ""}`;
        const vKey = `${(pack || vName).toLowerCase()}`;

        // Try downloading verified image
        let vImg = null;
        if (!resolvedImage || (variants.length < 4 && !seenVariantKey.has(vKey))) {
          const urls = normalizeImageUrlCandidates(h.image_front_url || h.image_url);
          const fileStem = !resolvedImage ? spec.id : `${spec.id}__v${variants.length + 1}`;
          for (const u of urls) {
            const dl = await downloadAndValidateImage(u, fileStem, 320);
            if (dl && !usedImageHashes.has(dl.sha256)) {
              usedImageHashes.add(dl.sha256);
              vImg = dl;
              break;
            }
          }
        }

        if (!resolvedImage && vImg) {
          resolvedImage = vImg;
          primaryBarcode = code;
          usedBarcodes.add(code);
          if (pack) primaryPackSize = pack;
          imageSource = "Open Food Facts";
          imageLicense = "CC-BY-SA-3.0";
          imageAttribution = "Open Food Facts contributors (CC BY-SA 3.0)";
          imageSourceUrl = `https://world.openfoodfacts.org/product/${code}`;
        }

        if (!seenVariantKey.has(vKey) && variants.length < 5) {
          seenVariantKey.add(vKey);
          usedBarcodes.add(code);
          variants.push({
            name: vName,
            packSize: pack || spec.defaultPack,
            unit: spec.unit,
            barcode: code,
            imageUrl: vImg ? vImg.publicUrl : resolvedImage?.publicUrl,
          });
        }
      }
    }

    if (!resolvedImage && (spec.mode === "WM" || spec.mode === "OFF_THEN_WM")) {
      for (const q of spec.wmQueries || []) {
        const candidates = await searchWikimediaCommons(q);
        for (const c of candidates) {
          const dl = await downloadAndValidateImage(c.url, spec.id, 380);
          if (dl && !usedImageHashes.has(dl.sha256)) {
            usedImageHashes.add(dl.sha256);
            resolvedImage = dl;
            imageSource = "Wikimedia Commons";
            imageLicense = c.license;
            imageAttribution = c.attribution;
            imageSourceUrl = c.sourcePageUrl;
            break;
          }
        }
        await sleep(250);
        if (resolvedImage) break;
      }
    }

    // Standard multi-pack / weight presets for Bakery Products where helpful without inventing barcodes/MRP
    if (variants.length === 0 && spec.categoryName === "Bakery Products" && spec.unit === "cake") {
      variants.push(
        { name: "Half Kg (500g)", packSize: "500g", unit: "cake", imageUrl: resolvedImage?.publicUrl },
        { name: "1 Kg", packSize: "1kg", unit: "cake", imageUrl: resolvedImage?.publicUrl },
        { name: "1.5 Kg", packSize: "1.5kg", unit: "cake", imageUrl: resolvedImage?.publicUrl }
      );
    }

    built.push({
      id: spec.id,
      name: spec.name,
      brand: spec.brand,
      description: spec.description,
      categoryName: spec.categoryName,
      imageUrl: resolvedImage ? resolvedImage.publicUrl : null,
      imageStatus: resolvedImage ? "VERIFIED" : "IMAGE_PENDING",
      imageSource,
      imageLicense,
      imageAttribution,
      imageSourceUrl,
      imageWidth: resolvedImage?.width ?? null,
      imageHeight: resolvedImage?.height ?? null,
      barcode: primaryBarcode,
      sku: `SKU-${spec.id.replace(/^univ_/, "").toUpperCase()}`,
      packSize: primaryPackSize || spec.defaultPack || "1 pc",
      unit: spec.unit,
      mrp: null, // Strictly null unless sourced from GS1 DataKart or owner/admin-verified MRP
      aliases: spec.aliases,
      variants,
    });

    console.log(
      `[${resolvedImage ? "VERIFIED" : "PENDING "}] ${spec.categoryName} :: ${spec.name} | barcode=${primaryBarcode || "none"} | variants=${variants.length} | img=${resolvedImage ? `${resolvedImage.width}x${resolvedImage.height}` : "IMAGE_PENDING"}`
    );
  }

  const verifiedCount = built.filter((b) => b.imageStatus === "VERIFIED").length;
  const pendingCount = built.filter((b) => b.imageStatus === "IMAGE_PENDING").length;
  const variantCount = built.reduce((sum, b) => sum + b.variants.length, 0);

  await fs.writeFile(
    MANIFEST_OUT,
    JSON.stringify({ categories: CATEGORY_DEFS, products: built }, null, 2),
    "utf8"
  );

  console.log("\n=== BUILD SUMMARY ===");
  console.log({
    categories: CATEGORY_DEFS.length,
    products: built.length,
    variants: variantCount,
    verifiedImages: verifiedCount,
    pendingImages: pendingCount,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
