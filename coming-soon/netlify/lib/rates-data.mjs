// Written by build.py from data/rates.json. Edit that file, not this one.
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
