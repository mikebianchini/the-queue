import type { ItemCategory, ItemStatus, QueueItem, Workspace } from '../types/queue';

export const SEED_WORKSPACES: Workspace[] = [
  {
    slug: 'gfuchselite',
    name: 'GF Elite',
    subtitle: 'Baseball & Softball Training App',
    logoUrl: './logos/gfuchselite.svg',
    titleFont: 'Allo',
    githubRepo: 'mikebianchini/Gfuchselite',
    claudeProjectUrl: 'https://claude.ai/code/project/chan_01H1FYEC6PEkWeXnaYAEQu3w',
  },
  {
    slug: 'summitdental',
    name: 'Summit Dental',
    subtitle: 'Patient Intake Portal',
  },
];

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

interface RawSeedTask {
  id: string;
  title: string;
  description: string;
  rawInput: string;
  status: ItemStatus;
  category: ItemCategory;
  daysOld: number;
  sortOrder: number;
}

const GF_ELITE_TASKS: RawSeedTask[] = [
  // Open tasks ([ ]) — Up Next
  {
    id: 'gf-open-1',
    title: 'Add home-screen install onboarding guide',
    description:
      'Guide athletes and parents through adding the GF Elite portal to their iPhone or Android home screen as an app.',
    rawInput: 'Add onboarding to tell users how to make the portal an app on their home screen',
    status: 'later',
    category: 'feature',
    daysOld: 2,
    sortOrder: 0,
  },
  {
    id: 'gf-open-2',
    title: 'Auto-send Clover fee link on <24hr cancel',
    description:
      'When someone cancels within 24 hours of a lesson, automatically generate a cancellation policy message with a Clover payment link.',
    rawInput:
      'If someone cancels within 24hrs automatically generate a message w link to clover to pay due to the cancel policy.',
    status: 'later',
    category: 'feature',
    daysOld: 2,
    sortOrder: 1,
  },
  {
    id: 'gf-open-3',
    title: 'Update lesson card images',
    description: 'Refresh the lesson type images shown in the booking and athlete experience.',
    rawInput: 'Change lesson images',
    status: 'later',
    category: 'tweak',
    daysOld: 1,
    sortOrder: 2,
  },
  {
    id: 'gf-open-4',
    title: 'Alert Gina for missing athlete contact info',
    description:
      "Show a home page notification for Gina whenever athletes scheduled today are missing an email address or phone number on their account.",
    rawInput:
      'Add notification for gina on home page if athletes who are scheduled today need email and or phone number on their account.',
    status: 'later',
    category: 'feature',
    daysOld: 1,
    sortOrder: 3,
  },

  // Completed tasks ([x]) — Shipped (newest first)
  {
    id: 'gf-done-44',
    title: 'Change profile college status wording',
    description:
      'Update the player profile college status label to say "Committed" or "Attending" instead of "Interested".',
    rawInput: 'In profile- change college to say committed or attending. Not interested.',
    status: 'done',
    category: 'tweak',
    daysOld: 1,
    sortOrder: 100,
  },
  {
    id: 'gf-done-43',
    title: 'Fix in-app notifications experience',
    description: 'Resolve issues with in-app notification delivery, read states, and display.',
    rawInput: 'Fix in app notifications experience',
    status: 'done',
    category: 'bug',
    daysOld: 2,
    sortOrder: 101,
  },
  {
    id: 'gf-done-42',
    title: 'Fix booking layout on desktop view',
    description: 'Clean up spacing and alignment on the desktop booking view.',
    rawInput: 'Fix booking layout on desktop view',
    status: 'done',
    category: 'bug',
    daysOld: 2,
    sortOrder: 102,
  },
  {
    id: 'gf-done-41',
    title: 'Share Gina availability via private link',
    description:
      "Allow non-registered users to view Gina's open lesson availability through a shareable private link.",
    rawInput: "Add ability for non registered users to see Gina's availability via private link",
    status: 'done',
    category: 'feature',
    daysOld: 3,
    sortOrder: 103,
  },
  {
    id: 'gf-done-40',
    title: 'Add lite profile for prospective athletes',
    description:
      'Create a lightweight intake profile link for prospective athletes to enter the database and await Gina approving portal access.',
    rawInput:
      'Add lite profile page to send to prospective athletes to get them in the Database and have gina approve portal access',
    status: 'done',
    category: 'feature',
    daysOld: 4,
    sortOrder: 104,
  },
  {
    id: 'gf-done-39',
    title: 'Book lessons directly from time slot',
    description: 'Allow clicking an open time slot on the schedule page to book a lesson directly.',
    rawInput: 'Can you make it so I can book lessons on this page when I click the time slot?',
    status: 'done',
    category: 'feature',
    daysOld: 5,
    sortOrder: 105,
  },
  {
    id: 'gf-done-38',
    title: 'Add pay-closer-to-lesson 48hr reminder',
    description:
      'Let clients pay closer to the lesson date and send an automated 48-hour payment due reminder.',
    rawInput: 'Give option to pay closer to lesson date. 48 hour message about payment due',
    status: 'done',
    category: 'feature',
    daysOld: 6,
    sortOrder: 106,
  },
  {
    id: 'gf-done-37',
    title: 'Add lesson waitlist experience',
    description: 'Allow athletes and parents to join a waitlist when preferred lesson slots are full.',
    rawInput: 'Waitlist experience',
    status: 'done',
    category: 'feature',
    daysOld: 8,
    sortOrder: 107,
  },
  {
    id: 'gf-done-36',
    title: 'Let athletes upload homework videos',
    description: 'Add video upload support so athletes can submit homework drill clips for coach review.',
    rawInput: 'Add ability for athletes to upload video for homework',
    status: 'done',
    category: 'feature',
    daysOld: 9,
    sortOrder: 108,
  },
  {
    id: 'gf-done-35',
    title: 'Select multiple lessons to view availability',
    description:
      'Let athletes select multiple lesson types at once when checking available booking times.',
    rawInput: 'For athlete experience. Add ability to select multiple lessons to show availability.',
    status: 'done',
    category: 'feature',
    daysOld: 10,
    sortOrder: 109,
  },
  {
    id: 'gf-done-34',
    title: 'Add natural language to scheduling',
    description: 'Support natural-language date and time input when creating or updating lessons.',
    rawInput: 'Add natural language to scheduling.',
    status: 'done',
    category: 'feature',
    daysOld: 11,
    sortOrder: 110,
  },
  {
    id: 'gf-done-33',
    title: 'Create 1-hour individual lesson ($120)',
    description:
      'Add a dedicated 1-hour individual lesson option so 1-hour bookings automatically calculate to $120 instead of $60.',
    rawInput:
      'Grace and liv both had a 1hr lesson but it only shows $60 due bc it is an individual lesson. Have this automatically calculate to $120 when they book an hr individual lesson - Create a 1 hour lesson option. This will be the cleanest.',
    status: 'done',
    category: 'feature',
    daysOld: 12,
    sortOrder: 111,
  },
  {
    id: 'gf-done-32',
    title: 'Show clip videos inline under athlete notes',
    description:
      'Place each clip video directly underneath its note description in the athlete view with real video thumbnails instead of generic icons.',
    rawInput:
      "This is the notes section what the girls see. For the clips- Put the clip video right under the words that say what it is. Instead of the clips listed at the bottom. And it isn't showing them - still showing a generic person for the clip icon",
    status: 'done',
    category: 'bug',
    daysOld: 14,
    sortOrder: 112,
  },
  {
    id: 'gf-done-31',
    title: 'Switch tee, FT, or machine on clip screen',
    description: 'Allow changing the drill category (Tee, FT, or Machine) directly on the clip screen.',
    rawInput: 'Ability to also change tee ft or machine on this screen as well.',
    status: 'done',
    category: 'tweak',
    daysOld: 15,
    sortOrder: 113,
  },
  {
    id: 'gf-done-30',
    title: 'Fix invisible typing after recording video',
    description: 'Fix text input contrast/visibility when typing video descriptions right after recording.',
    rawInput: "After recording- when I try to type what is in the vid.. I can't see what I'm typing.",
    status: 'done',
    category: 'bug',
    daysOld: 16,
    sortOrder: 114,
  },
  {
    id: 'gf-done-29',
    title: 'Move recorded clips between note sections',
    description:
      'Add ability to move a recorded clip between sections (e.g., from Tee to Front Toss) inside session notes.',
    rawInput:
      'In notes.. i recorded and put this clip 1 in tee but i need to Move it to FT. Add ability to move clips in notes.',
    status: 'done',
    category: 'feature',
    daysOld: 17,
    sortOrder: 115,
  },
  {
    id: 'gf-done-28',
    title: 'Show real video frame thumbnails on clips',
    description: 'Generate and display an actual frame of the athlete from the video as the clip thumbnail.',
    rawInput:
      'Can we change this pic of the clips? Anyway it can be a pic of the girl doing what is in the clip',
    status: 'done',
    category: 'feature',
    daysOld: 18,
    sortOrder: 116,
  },
  {
    id: 'gf-done-27',
    title: 'Display open time slots with start–end range',
    description:
      'Show open availability blocks with full time ranges (e.g., 8:00–8:30) rather than only start times.',
    rawInput:
      'I would like to see my open time slots if possible. So for instance - can it show that 8-830 is open? Also can these say the time slot instead of just when it starts?',
    status: 'done',
    category: 'feature',
    daysOld: 19,
    sortOrder: 117,
  },
  {
    id: 'gf-done-26',
    title: 'Sync booking availability with schedule',
    description: 'Ensure open booking session availability always stays in sync with the live schedule.',
    rawInput: 'Check to make sure booking session availability matches the schedule',
    status: 'done',
    category: 'bug',
    daysOld: 20,
    sortOrder: 118,
  },
  {
    id: 'gf-done-25',
    title: 'Customize lesson availability dates like coach',
    description:
      'Allow customizing lesson availability dates with the same flexibility as coach availability.',
    rawInput: 'Make lesson availably dates customized like how coach availability works',
    status: 'done',
    category: 'feature',
    daysOld: 21,
    sortOrder: 119,
  },
  {
    id: 'gf-done-24',
    title: 'Remove deleted clips from session notes',
    description: 'Ensure deleting a video clip immediately removes it from the associated session note.',
    rawInput: 'Deleted clips are not being removed from note',
    status: 'done',
    category: 'bug',
    daysOld: 22,
    sortOrder: 120,
  },
  {
    id: 'gf-done-23',
    title: 'Stop session mode from auto-skipping ahead',
    description:
      'Prevent session mode from jumping to the next scheduled athlete while Gina is still finishing notes on the previous session.',
    rawInput:
      "Check to make sure session doesn't auto skip ahead when in session mode. Sometimes Gina will be working on the previous session when the next session time starts",
    status: 'done',
    category: 'bug',
    daysOld: 23,
    sortOrder: 121,
  },
  {
    id: 'gf-done-22',
    title: 'Update facility fee ($41.20/hr) & Clover fee',
    description: 'Set facility fee to $41.20/hr and account for the $4.95/month Clover platform charge.',
    rawInput: 'Change facility fee to 41.20/hr. Also clover charges me 4.95/month.',
    status: 'done',
    category: 'tweak',
    daysOld: 24,
    sortOrder: 122,
  },
  {
    id: 'gf-done-21',
    title: 'Fix invisible text in all note input boxes',
    description:
      'Fix input text visibility across Tee, FT, Homework, and session note text boxes.',
    rawInput:
      "When I go to add a note I can't see what I am typing. This happens when I try to type in tee, Ft, homework, and almost all boxes",
    status: 'done',
    category: 'bug',
    daysOld: 25,
    sortOrder: 123,
  },
  {
    id: 'gf-done-20',
    title: 'Add fee waived option to payments',
    description: 'Add a "Fee Waived" payment status so waived lessons can be tracked cleanly.',
    rawInput: 'Add fee waived option to payments so we can keep track of waived fees.',
    status: 'done',
    category: 'feature',
    daysOld: 26,
    sortOrder: 124,
  },
  {
    id: 'gf-done-19',
    title: 'Streamline coach home greeting & schedule',
    description:
      "Replace the verbose home greeting card so Gina immediately sees today's schedule first.",
    rawInput:
      "I want to get rid of the good morning gina and all that stuff in that box.. I just want to see my schedule for today first. Or it can say good morning gina here is today's schedule…",
    status: 'done',
    category: 'tweak',
    daysOld: 27,
    sortOrder: 125,
  },
  {
    id: 'gf-done-18',
    title: 'Move homework to top of session recap',
    description: 'Remove session summary from the recap view and place homework prominently at the top.',
    rawInput:
      "For session recap- take out session summery… put the homework at the top. It's at the bottom now",
    status: 'done',
    category: 'tweak',
    daysOld: 28,
    sortOrder: 126,
  },
  {
    id: 'gf-done-17',
    title: 'Add reschedule button next to cancel',
    description: 'Place a Reschedule button directly beside Cancel on the athlete page.',
    rawInput: 'On athlete page. Add a reschedule button next to the cancel button.',
    status: 'done',
    category: 'tweak',
    daysOld: 29,
    sortOrder: 127,
  },
  {
    id: 'gf-done-16',
    title: 'Format session recap link with date & player',
    description:
      'Update session recap share link text to include date, player name, recap, and homework.',
    rawInput: 'Make the session recap link say: date, player name, recap and homework.',
    status: 'done',
    category: 'tweak',
    daysOld: 30,
    sortOrder: 128,
  },
  {
    id: 'gf-done-15',
    title: 'Push notifications for lesson changes',
    description: 'Send Gina a push notification whenever a lesson is scheduled, canceled, or rescheduled.',
    rawInput: 'Send me push notification when someone schedules, cancels or changes a lesson.',
    status: 'done',
    category: 'feature',
    daysOld: 31,
    sortOrder: 129,
  },
  {
    id: 'gf-done-14',
    title: 'Format profile phone numbers with dashes',
    description: 'Format 10-digit phone numbers with dashes (XXX-XXX-XXXX) on player profiles.',
    rawInput: "In player profile format the telephone number w dashes so it's not all 1 long number",
    status: 'done',
    category: 'tweak',
    daysOld: 32,
    sortOrder: 130,
  },
  {
    id: 'gf-done-13',
    title: 'Replace height & age group with grad year',
    description:
      'Remove height from player profiles and replace age group with a clean grad year (e.g., "2031" without "Class of").',
    rawInput:
      'player profile - remove height and change age group to grad yr. Also remove "class of". I just want it to say "2031',
    status: 'done',
    category: 'tweak',
    daysOld: 33,
    sortOrder: 131,
  },
  {
    id: 'gf-done-12',
    title: 'Add slapper & R bats / L throws options',
    description:
      'Add Slapper batting option and R bats / L throws combination to player profiles alongside free-text position and school.',
    rawInput:
      'Player profile- change primary position so I can type in what I want. Also- keep travel team. But add in a field for what school they go to. For bats and throws - add in the option of R bats and L throws. Also I need to add a slapper option for bats.',
    status: 'done',
    category: 'feature',
    daysOld: 34,
    sortOrder: 132,
  },
  {
    id: 'gf-done-11',
    title: 'Add recent sessions section on home page',
    description: 'Display a Recent Sessions section on the home screen for quick follow-up access.',
    rawInput: 'Add section on home page for recent sessions',
    status: 'done',
    category: 'feature',
    daysOld: 35,
    sortOrder: 133,
  },
  {
    id: 'gf-done-10',
    title: 'Open notes tab from home player tap',
    description:
      'Tapping a player name from the home screen navigates directly to the beginning of their notes.',
    rawInput:
      'When I click on a players name from the Home Screen -I want it to take me to the beginning of my notes. -it takes me to session notes',
    status: 'done',
    category: 'tweak',
    daysOld: 36,
    sortOrder: 134,
  },
  {
    id: 'gf-done-9',
    title: "Fix invisible text on New Warm-up Drill",
    description: 'Fix input text contrast when typing inside the New Warm-up Drill modal.',
    rawInput: "When I click on new drill for warm up- I can't see what I'm typing",
    status: 'done',
    category: 'bug',
    daysOld: 37,
    sortOrder: 135,
  },
  {
    id: 'gf-done-8',
    title: 'Increase app font size for readability',
    description: 'Bump base typography sizes for easier reading on mobile during dugout sessions.',
    rawInput: 'Increase font size',
    status: 'done',
    category: 'tweak',
    daysOld: 38,
    sortOrder: 136,
  },
  {
    id: 'gf-done-7',
    title: 'Add ability to archive athletes',
    description: 'Allow archiving inactive athletes without permanently deleting their history.',
    rawInput: 'Add ability to archive athletes',
    status: 'done',
    category: 'feature',
    daysOld: 39,
    sortOrder: 137,
  },
  {
    id: 'gf-done-6',
    title: 'Remove sync calendar button on schedule',
    description: 'Remove the unused Sync Calendar button from the schedule screen.',
    rawInput: 'Get rid of sync calendar button on schedule screen',
    status: 'done',
    category: 'tweak',
    daysOld: 40,
    sortOrder: 138,
  },
  {
    id: 'gf-done-5',
    title: 'Set minimum booking notice to 2 hours',
    description: 'Update booking buffer & notice settings so minimum advance notice is 2 hours.',
    rawInput: 'Under settings and booking buffer and notice- make minimum notice 2hrs',
    status: 'done',
    category: 'tweak',
    daysOld: 41,
    sortOrder: 139,
  },
  {
    id: 'gf-done-4',
    title: "List today's schedule first",
    description: "Show today's lessons at the top of the schedule by default.",
    rawInput: "List today's schedule first",
    status: 'done',
    category: 'tweak',
    daysOld: 42,
    sortOrder: 140,
  },
  {
    id: 'gf-done-3',
    title: 'Remove important actions from home screen',
    description: 'Remove the Important Actions Needed banner from the coach home screen.',
    rawInput:
      'Take off important actions needed- on Home Screen / Remove important actions from Home Screen under coach',
    status: 'done',
    category: 'tweak',
    daysOld: 43,
    sortOrder: 141,
  },
  {
    id: 'gf-done-2',
    title: 'Add cancel and reschedule for coach & athlete',
    description: 'Enable both coach and athlete to cancel or reschedule booked lessons.',
    rawInput: 'Add cancel and reschedule option for me and the athlete',
    status: 'done',
    category: 'feature',
    daysOld: 44,
    sortOrder: 142,
  },
  {
    id: 'gf-done-1b',
    title: 'Free-text position, school & R throw / L hit',
    description:
      'Allow custom typing for primary position, keep travel team, add school field, and support R throw / L hit.',
    rawInput:
      'Player profile- change primary position so I can type in what I want. Also- keep travel team. But add in a field for what school they go to. For bats and throws - add in the option of R throw and L hit',
    status: 'done',
    category: 'feature',
    daysOld: 45,
    sortOrder: 143,
  },
  {
    id: 'gf-done-1a',
    title: 'Restrict 1-hour booking to approved users',
    description: 'Add 1-hour lesson booking access control restricted to approved athletes.',
    rawInput: 'Figure Our hour booking feature - only allow certain users',
    status: 'done',
    category: 'feature',
    daysOld: 46,
    sortOrder: 144,
  },
  {
    id: 'gf-done-0',
    title: '24-hr SMS lesson reminder to parents',
    description: 'Send an automated reminder text to parent phone numbers 24 hours before each lesson.',
    rawInput: 'Send a reminder text to parent number 24hrs before scheduled lesson.',
    status: 'done',
    category: 'feature',
    daysOld: 47,
    sortOrder: 145,
  },
];

export function createSeedItems(): QueueItem[] {
  const gfItems: QueueItem[] = GF_ELITE_TASKS.map((t) => {
    const ts = daysAgo(t.daysOld);
    return {
      id: t.id,
      workspaceSlug: 'gfuchselite',
      title: t.title,
      description: t.description,
      rawInput: t.rawInput,
      status: t.status,
      starred: false,
      sortOrder: t.sortOrder,
      category: t.category,
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: ts,
      updatedAt: ts,
      completedAt: t.status === 'done' ? ts : null,
    };
  });

  const summitItems: QueueItem[] = [
    {
      id: 'item-sd-1',
      workspaceSlug: 'summitdental',
      title: 'Auto-save insurance card photo uploads',
      description:
        'Persist uploaded front/back insurance card photos immediately so patients do not lose progress if Safari refreshes.',
      rawInput:
        'Patients say if they switch apps to grab their insurance ID the card photo disappears.',
      status: 'building',
      starred: false,
      sortOrder: 0,
      category: 'bug',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
      completedAt: null,
    },
    {
      id: 'item-sd-2',
      workspaceSlug: 'summitdental',
      title: 'Add Spanish toggle to intake form',
      description:
        'Provide a top-right EN / ES language switch translating all new-patient intake questions and consent copy.',
      rawInput: 'Can we add a Spanish option to the new patient intake form?',
      status: 'later',
      starred: false,
      sortOrder: 0,
      category: 'feature',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(5),
      updatedAt: daysAgo(3),
      completedAt: null,
    },
  ];

  return [...gfItems, ...summitItems];
}
