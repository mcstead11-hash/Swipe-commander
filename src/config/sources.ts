/**
 * Where a visitor came from, as one of these words and nothing finer: never the page, search, address
 * or person behind the link. Tag links you post with `?from=<id>`, like getswipeforge.com/?from=r-edh.
 * A tag that isn't listed here is saved as "other", so add new places to `tags` before posting them.
 */
export const sources = {
  tags: ['r-edh', 'r-edhbrews', 'r-magictcg', 'reddit', 'discord', 'tester', 'store', 'creator', 'youtube', 'precon', 'mtgnexus', 'pdh'],
  /** No tag: the site a link was tapped on, matched on its host name only. */
  sites: [
    [/reddit/, 'reddit'],
    [/discord/, 'discord'],
    [/youtube|youtu\.be/, 'youtube'],
    [/google|bing|duckduckgo|ecosia|yahoo|brave/, 'search'],
    [/facebook|instagram|threads|twitter|tiktok|bsky|(^|\.)(x\.com|t\.co)$/, 'social'],
    [/moxfield|archidekt|edhrec|scryfall/, 'mtg-site'],
  ] as [RegExp, string][],
};
