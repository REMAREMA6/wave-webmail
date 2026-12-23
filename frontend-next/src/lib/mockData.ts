/* Sample mailbox shown in the mail screens. */

export type MessageRow = {
  id: string;
  folderId: string;
  subject: string;
  fragment: string;
  fromName: string;
  fromEmail: string;
  body: string;
  date: number;
  size: number;
  unread: boolean;
  flagged: boolean;
  attachment: boolean;
};

const RAW: (Omit<MessageRow, "date"> & { hours: number })[] = [
  {
    "id": "m1",
    "folderId": "2",
    "subject": "Homepage draft is ready for review",
    "fragment": "Here is the first pass of the new homepage.",
    "fromName": "Amelia Hart",
    "fromEmail": "amelia.hart@larkfieldmail.com",
    "body": "Hi Daniel,\n\nThe first pass of the new homepage is ready. I kept the layout simple and moved the booking button to the top.\n\nCould you look it over before Friday?",
    "hours": 2,
    "size": 241800,
    "unread": true,
    "flagged": false,
    "attachment": true
  },
  {
    "id": "m2",
    "folderId": "2",
    "subject": "Re: Booking page for the clinic",
    "fragment": "Tuesday works for us. Can you walk us through it then?",
    "fromName": "Marcus Bennett",
    "fromEmail": "marcus.bennett@larkfieldmail.com",
    "body": "Daniel,\n\nTuesday works for us. Can you walk us through the booking page then? Two of our front desk staff will join.",
    "hours": 5,
    "size": 2440,
    "unread": true,
    "flagged": true,
    "attachment": false
  },
  {
    "id": "m3",
    "folderId": "2",
    "subject": "January schedule",
    "fragment": "I have put the project dates on the calendar.",
    "fromName": "Priya Nair",
    "fromEmail": "priya.nair@larkfieldmail.com",
    "body": "I have put the January project dates on the calendar. Tell me if any of them clash with your week.",
    "hours": 26,
    "size": 3080,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m4",
    "folderId": "2",
    "subject": "Photos for the product pages",
    "fragment": "Sharing the set we took last week.",
    "fromName": "Jordan Ellis",
    "fromEmail": "jordan.ellis@larkfieldmail.com",
    "body": "Here are the photos we took last week. The second set has better light, so I would start with those.",
    "hours": 49,
    "size": 243720,
    "unread": false,
    "flagged": false,
    "attachment": true
  },
  {
    "id": "m5",
    "folderId": "2",
    "subject": "Invoice for December",
    "fragment": "Thanks for the quick turnaround this month.",
    "fromName": "Elena Marsh",
    "fromEmail": "elena.marsh@larkfieldmail.com",
    "body": "Thanks for the quick turnaround this month. The December invoice is with our accounts team.",
    "hours": 76,
    "size": 244360,
    "unread": false,
    "flagged": false,
    "attachment": true
  },
  {
    "id": "m6",
    "folderId": "5",
    "subject": "A short demo of your new booking page",
    "fragment": "I built a quick sample to show what I mean.",
    "fromName": "Daniel Reed",
    "fromEmail": "daniel.reed@larkfieldmail.com",
    "body": "Hi Amelia,\n\nI built a quick sample of a booking page to show what I mean. If it is useful, I can walk you through it this week.\n\nDaniel",
    "hours": 8,
    "size": 5000,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m7",
    "folderId": "5",
    "subject": "Notes from our call",
    "fragment": "Here is what we agreed.",
    "fromName": "Daniel Reed",
    "fromEmail": "daniel.reed@larkfieldmail.com",
    "body": "Caleb,\n\nHere is what we agreed: a simpler menu, one contact form, and launch in January.\n\nDaniel",
    "hours": 30,
    "size": 5640,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m8",
    "folderId": "5",
    "subject": "Re: Pricing question",
    "fragment": "The monthly plan covers hosting and small changes.",
    "fromName": "Daniel Reed",
    "fromEmail": "daniel.reed@larkfieldmail.com",
    "body": "Marcus,\n\nThe monthly plan covers hosting and small changes. Larger features are quoted first.\n\nDaniel",
    "hours": 55,
    "size": 6280,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m9",
    "folderId": "6",
    "subject": "Proposal: online ordering",
    "fragment": "Draft: scope, timeline and cost.",
    "fromName": "Daniel Reed",
    "fromEmail": "daniel.reed@larkfieldmail.com",
    "body": "Priya,\n\nHere is a draft of the scope for online ordering:",
    "hours": 4,
    "size": 6920,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m10",
    "folderId": "4",
    "subject": "Limited offer on office chairs",
    "fragment": "Save this week only.",
    "fromName": "Jordan Ellis",
    "fromEmail": "jordan.ellis@larkfieldmail.com",
    "body": "Save on office chairs this week only.",
    "hours": 90,
    "size": 7560,
    "unread": true,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m11",
    "folderId": "3",
    "subject": "Old meeting link",
    "fragment": "This link has been replaced.",
    "fromName": "Elena Marsh",
    "fromEmail": "elena.marsh@larkfieldmail.com",
    "body": "This link has been replaced by the one in the calendar.",
    "hours": 120,
    "size": 8200,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m12",
    "folderId": "148038",
    "subject": "Website launch checklist",
    "fragment": "All items are done.",
    "fromName": "Caleb Doyle",
    "fromEmail": "caleb.doyle@larkfieldmail.com",
    "body": "All launch items are done. Filing this for reference.",
    "hours": 300,
    "size": 248840,
    "unread": false,
    "flagged": false,
    "attachment": true
  },
  {
    "id": "m13",
    "folderId": "147614",
    "subject": "Feedback on the new logo",
    "fragment": "We like the second option best.",
    "fromName": "Amelia Hart",
    "fromEmail": "amelia.hart@larkfieldmail.com",
    "body": "We like the second option best. Could we see it in a darker green?",
    "hours": 33,
    "size": 9480,
    "unread": false,
    "flagged": false,
    "attachment": false
  },
  {
    "id": "m14",
    "folderId": "259",
    "subject": "You have been selected for a survey",
    "fragment": "Tell us what you think.",
    "fromName": "Priya Nair",
    "fromEmail": "priya.nair@larkfieldmail.com",
    "body": "Tell us what you think in a two minute survey.",
    "hours": 140,
    "size": 10120,
    "unread": false,
    "flagged": false,
    "attachment": false
  }
];

export const MESSAGES: MessageRow[] = RAW.map(({ hours, ...m }) => ({ ...m, date: Date.now() - hours * 3600000 }));

export function messagesForFolder(folderId: string): MessageRow[] {
  return MESSAGES.filter((m) => m.folderId === folderId);
}
