// The 14-title production catalog (December 2026), loaded only as private
// "Planned" records from the dashboard. Titles and classifications only:
// no article text is written here or anywhere else.
import { slugify } from "./core.mjs";

const t = (names) => names.map((n) => slugify(n));
const P = (title, section, extra = {}) => ({ title, slug: slugify(title, 90), section, ...extra });

export const PLANNING = [
  P("Karmelo Anthony: When Justice Depends on Race", "the-long-look", { topics: t(["Criminal Justice", "Civil Rights", "Public Accountability"]) }),
  P("American Genocide, Part One: The Killing of Tyrie Howse and Georgia\u2019s Black Children", "the-long-look", {
    secondary: ["news"], topics: t(["Civil Rights", "Criminal Justice", "Public Accountability"]), places: t(["Georgia"]),
    seriesTitle: "American Genocide", seriesPart: "Part One" }),
  P("Strange Fruit: America Still Has Black Families Asking Why", "the-long-look", { topics: t(["Civil Rights", "Criminal Justice", "Black American History"]) }),
  P("38 Days of Disruption", "the-long-look", { notes: "Additional classifications to be assigned by the editor." }),
  P("ESSENCE Is Moving, But the Questions Are Coming With It", "the-long-look", {
    secondary: ["news"], topics: t(["Business & Entrepreneurship", "Public Accountability", "Arts & Entertainment"]),
    notes: "Primarily The Long Look: vendor payments and accountability are central to the reporting." }),
  P("When Homelessness Becomes Somebody Else\u2019s Neighborhood", "news", {
    secondary: ["the-long-look"], topics: t(["Housing and Homelessness", "Government and Public Policy", "Public Accountability"]),
    places: t(["Atlanta, Georgia", "Georgia"]), notes: "Continuing coverage expected." }),
  P("Forty Days Later: Black Women Are Still Making American History", "leadership", {
    secondary: ["news"], topics: t(["Politics", "Voting and Elections", "Black American History"]),
    notes: "Keep its relationship to earlier coverage (use Related reporting) without merging distinct reports." }),
  P("Beyond the Ballot Box: Who Defines Black Political Freedom?", "leadership", {
    topics: t(["Politics", "Black American History", "Civil Rights"]), notes: "Marronage and Black women\u2019s political independence." }),
  P("The Price of Black Women\u2019s Excellence", "leadership", { topics: t(["Women\u2019s Rights", "Media and Representation"]) }),
  P("My Blackness Is Not a Religion", "my-two-cents", { topics: t(["Religion and Society", "Civil Rights", "Government and Public Policy"]) }),
  P("When White Womanhood Becomes a Weapon", "my-two-cents", { contentType: "Editorial", topics: t(["Civil Rights", "Women\u2019s Rights", "Media and Representation"]) }),
  P("When Cancer Comes Too Close to Home", "my-two-cents", { contentType: "Investigative Editorial", topics: t(["Black Women\u2019s Health"]),
    notes: "Public-facing editorial. Do not attach private family medical information, personal medical documents or unpublished research." }),
  P("1966 Called. It Wants Its Congress Back.", "my-two-cents", { contentType: "Commentary", topics: t(["Politics", "Government and Public Policy"]),
    places: t(["National"]), notes: "National, not Georgia-specific." }),
  P("The Mac & Cheese Controversy: They Want Our Culture, But Not Our History", "culture", {
    topics: t(["Food & Culinary Culture", "Black American History", "Arts & Entertainment"]) }),
];
