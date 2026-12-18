// The magazine's monthly issues and their themes. Editable on the dashboard (Issues & themes);
// articles are placed in an issue by month ("2027-01"). The 2027 list below is the starting point,
// taken from the 2027 Theme Calendar and Cover Stories; the cover and package notes stay private.
import { clean } from "./core.mjs";

export const DEFAULT_ISSUES = [
  { month: "2027-01", title: "Who Taught You?", subtitle: "The Education of Black America",
    description: "Black American education from the classroom to the kitchen table, with Georgia reporting that asks how children learn to read and who answers when they don\u2019t.",
    notes: "Planned cover package: Who Taught You? Historical profiles: Mary McLeod Bethune and Mary Frances Early." },
  { month: "2027-02", title: "Heart of Her", subtitle: "Black Women\u2019s Health",
    description: "A Black American women\u2019s health issue anchored in heart health, with room for mental health, prevention, access to care, and what it costs to get well.",
    notes: "Planned cover subject: Dr. Keionna Grant. Historical coverage: Dr. Myra Adele Logan and Mary Francis Hill Coley. Contemporary midwife feature: Sekesa Berry." },
  { month: "2027-03", title: "The Power of Her", subtitle: "Then. Now. Next.",
    description: "A special Women\u2019s History Month edition on Black women in Georgia government: the women who made a way, the women holding office now, and the women preparing to lead.",
    notes: "Planned cover: Keisha Lance Bottoms. Preserve the 88-woman roster and the Clayton County history package. March keeps its special-issue layout." },
  { month: "2027-04", title: "Who Has Her Back?", subtitle: "Black Women in Sports and Maternal Health",
    description: "Sports leads the issue, with maternal health as its own reporting package. The connection is the training before game day, the recovery after childbirth, and the people who show up for both.",
    notes: "Approved cover title and lead feature. Cover subject not yet confirmed. Use the regular layout." },
  { month: "2027-05", title: "More Than Mama", subtitle: "Motherhood and Mental Health",
    description: "Look at Black American mothers as full people. Follow the daily work of raising children, the support they have, and what happens to their own time, friendships, and care.",
    notes: "Approved title. Historical lead from the original calendar: Mamie Phipps Clark." },
  { month: "2027-06", title: "Her Sound", subtitle: "Black American Women in Music",
    description: "Follow the women who make music, shape what people hear, and negotiate what they get paid. Atlanta provides a reporting base, not the boundary of the story.",
    notes: "Historical lead: Sister Rosetta Tharpe. No cover subject confirmed." },
  { month: "2027-07", title: "American, Period.", subtitle: "The Freedom We Claim",
    description: "Use July Fourth to ask how Black American women have defined and practiced freedom in everyday life. Center family history, place, and belonging without repeating March\u2019s focus on elected office.",
    notes: "Approved title and new theme. Historical honoree to be selected for this direction." },
  { month: "2027-08", title: "Her Money, Her Business", subtitle: "Who Owns What She Built?",
    description: "Center Black American women\u2019s business ownership, access to capital, and giving. Show the decisions that determine what founders can own, keep, and pass down.",
    notes: "Historical lead: Maggie Lena Walker. No cover subject confirmed." },
  { month: "2027-09", title: "Sickle Cell Champions", subtitle: "Living With Sickle Cell",
    description: "Center Black American women living with sickle cell and those working on care, research, and patient advocacy. Give patients the first word on what better care would look like.",
    notes: "Working title. Historical lead: Dr. Doris Wethers. No cover subject confirmed." },
  { month: "2027-10", title: "On Her Terms", subtitle: "Life After Survival",
    description: "Report on life after breast cancer and domestic violence. Keep the two experiences distinct and give women control over what they share. The focus is what women choose next, not how strong they\u2019re expected to be.",
    notes: "Approved title. Historical lead: Audre Lorde. No cover subject confirmed." },
  { month: "2027-11", title: "Hands That Heal", subtitle: "The People Who Make Care Possible",
    description: "Follow Black American nurses, family caregivers, and diabetes educators. Make the labor visible and ask what it takes to keep providing care over time.",
    notes: "Historical lead: Mary Eliza Mahoney. No cover subject confirmed." },
  { month: "2027-12", title: "Together We Rise", subtitle: "How We Care for Each Other",
    description: "Connect World AIDS Day reporting with a second thread on collective care, family, and chosen kin. Keep HIV reporting substantive rather than using it as a seasonal sidebar.",
    notes: "Working title. Historical lead: Katrina Haslip. No cover subject confirmed." },
];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function allIssues(st) {
  return (await st.get("config/issues", { type: "json" })) || DEFAULT_ISSUES;
}

/** Replace the list. Months must be unique; a theme can be left blank for a month still being planned. */
export async function saveIssues(st, list) {
  const out = [], seen = new Set();
  for (const x of (Array.isArray(list) ? list : []).slice(0, 240)) {
    const month = clean(x.month, 7);
    if (!MONTH.test(month)) return { error: "Each issue needs a month." };
    if (seen.has(month)) return { error: "Two issues are set for the same month (" + month + "). Each month can have one issue." };
    seen.add(month);
    out.push({ month, title: clean(x.title, 200), subtitle: clean(x.subtitle, 300), description: clean(x.description, 2000), notes: clean(x.notes, 3000) });
  }
  out.sort((a, b) => a.month.localeCompare(b.month));
  await st.setJSON("config/issues", out);
  return { issues: out };
}

/** What readers may see: never the private planning notes. */
export const publicIssue = (i) => i && { month: i.month, title: i.title, subtitle: i.subtitle };
