/**
 * BudgetArk - Card Benefit Details
 * File: src/data/cardBenefitDetails.ts
 *
 * The fine print behind a benefit: what counts, what does not, and the
 * dates an issuer has put on it. The catalog's one-line `note` says how
 * to use a credit; these are the extra lines a cardholder otherwise
 * finds out the hard way (an outlet store that does not count, a credit
 * that needs two separate stays). Shown only when the user opens a
 * benefit's details in Card insights.
 *
 * Kept apart from cardBenefitsCatalog.ts on purpose: the catalog drives
 * tracking, so its shape is tested hard, while these lines are prose
 * that changes more often and that nothing computes from. Keys are
 * `<productId>/<benefitId>`; cardBenefitDetails.test.ts fails on a key
 * that no longer points at a real benefit.
 *
 * Written from the issuers' published terms as generally reported, with
 * a spot check of the two flagship cards in December 2026. End dates in
 * particular go stale - the detail view tells the user to confirm with
 * the issuer. English only, like the catalog's names and notes. A
 * benefit with nothing useful to add is simply left out.
 */

const HALVES = "One credit for January to June and another for July to December. An unused half does not carry over.";
const QUARTERLY = "Resets every calendar quarter. Unused credit does not carry over.";
const MONTHLY = "Unused credit does not carry over to the next month.";
const RESY = "No reservation is needed: paying with this card at a US restaurant that takes Resy bookings is enough.";
const UBER_CASH = "For US rides and Uber Eats orders, with an Amex card as the payment method. It expires at the end of each month.";
const AMEX_HOTEL = [
  HALVES,
  "Book and prepay through Amex Travel with this card.",
  "The Hotel Collection needs a stay of at least two nights. Fine Hotels + Resorts does not.",
] as const;
const AIRLINE_FEE = [
  "Choose your airline in your Amex account. It can be changed once a year, in January.",
  "Covers incidentals such as checked bags, seat selection and lounge day passes. Tickets, upgrades and gift cards do not count.",
] as const;
const CLEAR = ["Pay for a CLEAR Plus membership with this card."] as const;
const CSR_TRAVEL = [
  "Covers anything Chase codes as travel: flights, hotels, car rentals, rideshares, transit, tolls and parking.",
  "Resets on your account anniversary, not on January 1.",
  "Purchases the credit pays for do not earn points.",
] as const;
const THE_EDIT = [
  "The stay has to be prepaid with this card through Chase Travel.",
  "One stay tops out at $250, so two separate stays are needed to collect all $500.",
] as const;
const LYFT_CHASE = [
  "Add this card as the payment method in the Lyft app.",
  MONTHLY,
  "Currently offered through September 30, 2027.",
] as const;
const TOP_UP = "Up to 15,000 of your own points can be added to book a pricier night.";
const DELTA_STAYS = ["Book and prepay at delta.com/stays with this card."] as const;
const DELTA_COMPANION_FEES =
  "Taxes and fees are capped at $80 on domestic and $250 on international itineraries.";
const RIDESHARE_AMEX = [
  "US rides with the listed rideshare providers, such as Uber and Lyft, paid with this card.",
  MONTHLY,
] as const;

const BENEFIT_DETAILS: Readonly<Record<string, readonly string[]>> = {
  /* Chase Sapphire Reserve */
  "chase-sapphire-reserve/travel": CSR_TRAVEL,
  "chase-sapphire-reserve/the-edit": THE_EDIT,
  "chase-sapphire-reserve/dining": [
    HALVES,
    "Pay the bill with this card at a participating restaurant. The list is on OpenTable.",
  ],
  "chase-sapphire-reserve/stubhub": [
    HALVES,
    "Works on StubHub and viagogo.",
    "Currently offered through December 31, 2027.",
  ],
  "chase-sapphire-reserve/peloton": [
    "For eligible Peloton memberships billed to this card.",
    "Currently offered through December 31, 2027.",
  ],
  "chase-sapphire-reserve/lyft": LYFT_CHASE,
  "chase-sapphire-reserve/doordash": [
    "Needs an active DashPass membership, which the card includes once you activate it.",
    "Each of the three credits works on one order. What an order does not use is lost.",
    MONTHLY,
  ],
  "chase-sapphire-reserve/apple": [
    "Apple TV+ and Apple Music are activated separately.",
    "Currently offered through June 22, 2027.",
  ],
  "chase-sapphire-reserve-business/travel": CSR_TRAVEL,
  "chase-sapphire-reserve-business/the-edit": THE_EDIT,
  "chase-sapphire-reserve-business/lyft": LYFT_CHASE,
  "chase-sapphire-preferred/hotel": [
    "The stay has to be booked and paid for through Chase Travel with this card.",
    "Resets on your account anniversary, not on January 1.",
  ],

  /* American Express Platinum and Gold */
  "amex-platinum/hotel": AMEX_HOTEL,
  "amex-platinum/resy": [QUARTERLY, RESY],
  "amex-platinum/digital-entertainment": [
    "Counts at Disney+, Hulu, ESPN+, Paramount+, Peacock, The New York Times, The Wall Street Journal, YouTube Premium and YouTube TV.",
    "Subscribe directly with the service. Billing through an app store or a bundle from another company may not count.",
    MONTHLY,
  ],
  "amex-platinum/lululemon": [
    QUARTERLY,
    "US lululemon stores and lululemon.com. Outlet stores do not count.",
  ],
  "amex-platinum/uber-cash": [
    "$15 each month and $35 in December.",
    UBER_CASH,
  ],
  "amex-platinum/uber-one": [
    "For an auto-renewing Uber One membership paid with this card.",
  ],
  "amex-platinum/airline-fee": AIRLINE_FEE,
  "amex-platinum/clear": CLEAR,
  "amex-platinum/walmart-plus": [
    "Covers a monthly Walmart+ membership paid with this card. Plus Up add-ons are not included.",
  ],
  "amex-platinum/equinox": [
    "For an Equinox club membership or the Equinox+ app, billed to this card.",
  ],
  "amex-platinum/oura": [
    "For an Oura Ring bought at ouraring.com. The Oura membership is not covered.",
  ],
  "amex-gold/dining": [MONTHLY],
  "amex-gold/uber-cash": [UBER_CASH],
  "amex-gold/resy": [HALVES, RESY],
  "amex-gold/dunkin": ["At US Dunkin' locations, paid with this card.", MONTHLY],

  /* American Express Business Platinum */
  "amex-business-platinum/hotel": AMEX_HOTEL,
  "amex-business-platinum/indeed": [
    QUARTERLY,
    "For hiring and recruiting purchases made on Indeed.",
  ],
  "amex-business-platinum/hilton": [
    QUARTERLY,
    "Purchases made directly with a Hilton property. The card has to be enrolled in Hilton for Business first.",
  ],
  "amex-business-platinum/wireless": [
    "Paid directly to a US wireless phone provider.",
    MONTHLY,
  ],
  "amex-business-platinum/airline-fee": AIRLINE_FEE,
  "amex-business-platinum/clear": CLEAR,
  "amex-business-platinum/dell": [
    "For US purchases made directly with Dell.",
    "A further $1,000 credit follows $5,000 or more of Dell spending in a calendar year.",
  ],

  /* Hotel cards */
  "amex-hilton-aspire/resort": [
    HALVES,
    "Room rates and charges billed to the room both count at a participating resort.",
  ],
  "amex-hilton-aspire/flight": [QUARTERLY],
  "amex-hilton-aspire/clear": CLEAR,
  "amex-hilton-aspire/free-night": [
    "Good for a standard room, for 12 months from the day it is issued.",
    "A second night follows $30,000 of spending in a calendar year, and a third follows $60,000.",
  ],
  "amex-hilton-surpass/hilton": [QUARTERLY],
  "amex-hilton-business/hilton": [QUARTERLY],
  "amex-marriott-brilliant/dining": [MONTHLY],
  "amex-marriott-brilliant/free-night": [TOP_UP],
  "chase-marriott-boundless/free-night": [TOP_UP],
  "chase-ritz-carlton/free-night": [TOP_UP],
  "amex-marriott-bevy/free-night": [TOP_UP],
  "chase-marriott-bountiful/free-night": [TOP_UP],
  "chase-world-of-hyatt/free-night": [
    "A second free night follows $15,000 of spending in a calendar year.",
  ],
  "chase-ihg-premier/free-night": [
    "Good at hotels costing up to 40,000 points a night. Your own points can top it up for a pricier one.",
  ],

  /* Airline cards */
  "amex-delta-reserve/resy": [RESY, MONTHLY],
  "amex-delta-reserve/rideshare": RIDESHARE_AMEX,
  "amex-delta-reserve/delta-stays": DELTA_STAYS,
  "amex-delta-reserve/companion": [
    "Good for First Class, Delta Comfort or Main Cabin, on round trips within the US and to Mexico, the Caribbean and Central America.",
    DELTA_COMPANION_FEES,
  ],
  "amex-delta-platinum/resy": [RESY, MONTHLY],
  "amex-delta-platinum/rideshare": RIDESHARE_AMEX,
  "amex-delta-platinum/delta-stays": DELTA_STAYS,
  "amex-delta-platinum/companion": [
    "Round trips within the US and to Mexico, the Caribbean and Central America.",
    DELTA_COMPANION_FEES,
  ],
  "amex-delta-gold/delta-stays": DELTA_STAYS,
  "amex-delta-gold-business/delta-stays": DELTA_STAYS,
  "amex-delta-platinum-business/resy": [RESY, MONTHLY],
  "amex-delta-platinum-business/companion": [DELTA_COMPANION_FEES],
  "amex-delta-reserve-business/resy": [RESY, MONTHLY],
  "amex-delta-reserve-business/delta-stays": DELTA_STAYS,
  "amex-delta-reserve-business/companion": [DELTA_COMPANION_FEES],
  "chase-united-explorer/jsx": ["For flights bought directly from JSX."],
  "chase-united-quest/jsx": ["For flights bought directly from JSX."],
  "chase-united-club/jsx": ["For flights bought directly from JSX."],

  /* Capital One and Citi */
  "capital-one-venture-x/travel": [
    "Only bookings made through Capital One Travel count.",
    "It can be spread over several bookings and resets on your account anniversary.",
  ],
  "capital-one-venture-x/anniversary-miles": [
    "Starts with your first anniversary.",
  ],
  "capital-one-venture-x-business/travel": [
    "Only bookings made through Capital One Business Travel count.",
    "It resets on your account anniversary.",
  ],
  "citi-strata-elite/hotel": [
    "The stay has to be prepaid through Citi Travel. Resets each January 1.",
  ],
  "citi-strata-elite/splurge": [
    "Pick up to two brands from 1stDibs, American Airlines, Best Buy, Future Personal Training and Live Nation.",
  ],
  "citi-strata-elite/blacklane": [HALVES],
};

/** `<productId>/<benefitId>` for every benefit that has details. */
export const BENEFIT_DETAIL_KEYS: readonly string[] = Object.keys(BENEFIT_DETAILS);

/** Fine-print lines for a benefit; empty for custom cards and the rest. */
export const benefitDetailsFor = (
  productId: string,
  benefitId: string
): readonly string[] => BENEFIT_DETAILS[`${productId}/${benefitId}`] ?? [];
