// Written by build.py from data/rates.json and data/sponsorships.json. Edit those files, not this one.
export const RATES = {
 "_about": "DBW Magazine print advertising. The ONE place these prices live: build.py writes the Advertise page from it and the staff sales area (/api/sales) quotes from it. Change a price here and both change. Quotes already given keep the prices they were given at. Amounts are US dollars; per-issue amounts are the 12-month total divided by the issues.",
 "label": "2027 starter rates",
 "note": "These are our starter rates for 2027. Rates may go up for future issues.",
 "term": {
  "months": 12,
  "issues": 12,
  "runs": "all 12 issues of 2027",
  "text": "Every ad is a 12-month agreement and runs in all 12 issues of 2027."
 },
 "deadlines": [
  {
   "issue": "January 2027",
   "spaceCloses": "2027-01-15",
   "artworkDue": "2027-01-18"
  }
 ],
 "print": [
  {
   "key": "eighth",
   "name": "Marketplace (1/8 page)",
   "total": 1530,
   "perIssue": 127.5
  },
  {
   "key": "quarter",
   "name": "Quarter page",
   "total": 3570,
   "perIssue": 297.5
  },
  {
   "key": "half",
   "name": "Half page",
   "total": 6120,
   "perIssue": 510
  },
  {
   "key": "full",
   "name": "Full page",
   "total": 10200,
   "perIssue": 850
  },
  {
   "key": "full-front",
   "name": "Full page, front",
   "total": 12750,
   "perIssue": 1062.5
  },
  {
   "key": "inside-cover",
   "name": "Inside cover, front or back",
   "total": 17850,
   "perIssue": 1487.5,
   "choices": [
    "Inside front cover",
    "Inside back cover"
   ]
  },
  {
   "key": "back-cover",
   "name": "Back cover",
   "total": 25500,
   "perIssue": 2125
  }
 ],
 "hidden": {
  "_about": "Kept, not shown: the magazine sells 12-month ads only. Old per-issue prices, for the record.",
  "third": {
   "name": "One-third page",
   "perIssue12": 255,
   "perIssue24": 240,
   "perIssue36": 225
  },
  "spread": {
   "name": "Two-page feature spread",
   "perIssue": 2800
  },
  "longerTerms": {
   "full": {
    "perIssue24": 565,
    "perIssue36": 525
   },
   "half": {
    "perIssue24": 320,
    "perIssue36": 300
   },
   "quarter": {
    "perIssue24": 180,
    "perIssue36": 170
   },
   "eighth": {
    "perIssue24": 70,
    "perIssue36": 65
   }
  }
 }
};
export const SPONSORSHIPS = {
 "_about": "The Power of Her sponsorships. STAFF ONLY: never copied into public/ and never written into a public page. Only /api/sales (signed-in sales staff) reads it. The proposal is not approved; the website spots and the donor directory stay hidden until 'live' is true.",
 "live": false,
 "program": "The Power of Her",
 "run": {
  "from": "2027-04",
  "to": "2028-03",
  "issues": 12,
  "text": "Sponsor ads run in 12 issues, April 2027 through March 2028, and on the website for the same 12 months."
 },
 "monthlyNote": "Monthly amounts are for comparing with ad prices only. Monthly payments are not offered.",
 "levels": [
  {
   "key": "presenting",
   "name": "Presenting",
   "total": 45000,
   "monthly": 3750,
   "available": 1,
   "print": "Back cover or an inside cover",
   "web": "top-banner",
   "webText": "A banner at the top of the website pages"
  },
  {
   "key": "legacy",
   "name": "Legacy",
   "total": 19180,
   "monthly": 1598.33,
   "available": 5,
   "print": "Full page",
   "web": "legacy-choice",
   "webText": "A website ad (side banner or footer ad: set in the sales area)"
  },
  {
   "key": "education",
   "name": "Education",
   "total": 15355,
   "monthly": 1279.58,
   "available": 10,
   "print": "Half page",
   "web": "footer",
   "webText": "A website footer ad"
  },
  {
   "key": "community",
   "name": "Community",
   "total": 12295,
   "monthly": 1024.58,
   "available": null,
   "print": "Quarter page",
   "web": "footer-rotating",
   "webText": "A website footer ad that rotates with other Community sponsors"
  }
 ],
 "legacyWebDefault": "side"
};
