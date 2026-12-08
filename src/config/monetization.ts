/**
 * ============================================================
 *  MONETIZATION CONFIG: everything is OFF.
 * ============================================================
 * SwipeForge is fan content (Wizards' Fan Content Policy): the core app stays free forever.
 * Nothing here may ever gate deckbuilding itself. Money can only come from:
 *  - affiliate "Buy Missing Cards" links (store partner programs),
 *  - an optional supporter tier for extras (cloud accounts, cosmetics, early features),
 *  - sponsorships (not built).
 * No ads code lives in this app.
 *
 * While a flag is false, its feature renders nothing and changes no behavior.
 * How to plug a new feature in: see engine/monetization.ts and the project memory note
 * monetization.md.
 */

export type StoreKey = 'tcgplayer' | 'cardkingdom' | 'cardmarket';
export type PerkKey = 'cloudAccount' | 'cosmetics' | 'earlyFeatures';

export const monetization = {
  /* Feature flags: flip one to true only when its feature is ready to go live. */
  flags: {
    buyLinks: false, // "Buy Missing Cards" in the Deck tab's More menu
    supporter: false, // supporter tier UI and perks (needs real sign-in before it can mean anything)
  },

  /* Affiliate stores. {list} = encoded card list, {partner} = encoded partner id.
   * Partner ids stay empty until a program approves us; an empty id still yields a plain
   * (non-affiliate) link. URL shapes must be re-checked against each store before going live. */
  stores: {
    tcgplayer: {
      label: 'TCGplayer',
      currency: 'usd',
      partnerId: '',
      url: 'https://www.tcgplayer.com/massentry?productline=Magic&c={list}',
      partnerParam: 'partner',
      lineSep: '||',
    },
    cardkingdom: {
      label: 'Card Kingdom',
      currency: 'usd',
      partnerId: '',
      url: 'https://www.cardkingdom.com/builder?c={list}',
      partnerParam: 'partner',
      lineSep: '\n',
    },
    cardmarket: {
      label: 'Cardmarket',
      currency: 'eur',
      partnerId: '',
      url: 'https://www.cardmarket.com/en/Magic/Wants?list={list}',
      partnerParam: 'referrer',
      lineSep: '\n',
    },
  } as Record<StoreKey, { label: string; currency: 'usd' | 'eur'; partnerId: string; url: string; partnerParam: string; lineSep: string }>,

  /* Store order shown per currency: the first is the default pick. */
  storeOrder: { usd: ['tcgplayer', 'cardkingdom', 'cardmarket'], eur: ['cardmarket', 'tcgplayer', 'cardkingdom'] } as Record<'usd' | 'eur', StoreKey[]>,

  /* Supporter perks: extras only, never core deckbuilding. Each needs the supporter tier. */
  perks: {
    cloudAccount: { label: 'Cloud Account', blurb: 'Sign in and keep decks on every device.' },
    cosmetics: { label: 'Forge Cosmetics', blurb: 'Extra themes, card backs and profile flair.' },
    earlyFeatures: { label: 'Early Features', blurb: 'Try new tools before everyone else.' },
  } as Record<PerkKey, { label: string; blurb: string }>,
};

export type Monetization = typeof monetization;
