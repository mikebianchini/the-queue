import type { QueueItem, Workspace } from '../types/queue';

export const SEED_WORKSPACES: Workspace[] = [
  {
    slug: 'gfuchselite',
    name: 'GF Elite',
    subtitle: 'Baseball & Softball Training App',
    logoUrl: './logos/gfuchselite.svg',
    titleFont: 'Allo',
  },
  {
    slug: 'summitdental',
    name: 'Summit Dental',
    subtitle: 'Patient Intake Portal',
  },
];

function hoursAgo(hours: number): string {
  const d = new Date();
  d.setHours(d.getHours() - hours);
  return d.toISOString();
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

export function createSeedItems(): QueueItem[] {
  return [
    {
      id: 'item-gf-1',
      workspaceSlug: 'gfuchselite',
      title: "List today's schedule first",
      description:
        "Default the coach and parent schedule tab to today's sessions at the top instead of scrolling past earlier days in the week.",
      rawInput:
        "When I open the schedule it starts on Monday even when it's Thursday. Can we list today's schedule first so I don't have to scroll?",
      status: 'building',
      starred: false,
      sortOrder: 0,
      category: 'tweak',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [
        {
          id: 'note-gf-1a',
          author: 'builder',
          authorName: 'Mike',
          body: 'On it now — should past days still be reachable if you scroll up, or tucked under a "Past" toggle?',
          createdAt: hoursAgo(5),
        },
        {
          id: 'note-gf-1b',
          author: 'client',
          authorName: 'GF Elite',
          body: 'Just keep them if you scroll up, or a small "Earlier this week" link. Starting right on today is the big thing.',
          createdAt: hoursAgo(3),
        },
      ],
      createdAt: daysAgo(3),
      updatedAt: hoursAgo(3),
      completedAt: null,
    },
    {
      id: 'item-gf-2',
      workspaceSlug: 'gfuchselite',
      title: "Can't see text on New Warm-up Drill",
      description:
        'Input text inside the New Warm-up Drill modal blends into the background in dark mode, making typed drill names unreadable.',
      rawInput:
        "Tried adding a new warm-up drill on my phone last night and I literally can't see the text I'm typing in the box.",
      status: 'later',
      starred: false,
      sortOrder: 0,
      category: 'bug',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
      completedAt: null,
    },
    {
      id: 'item-gf-3',
      workspaceSlug: 'gfuchselite',
      title: '24-hr SMS lesson reminder to parents',
      description:
        'Automatically text parents 24 hours before a scheduled private lesson with time, cage number, and a quick confirm link.',
      rawInput:
        'Would love an automated 24-hr SMS lesson reminder sent to parents so we cut down on no-shows.',
      status: 'later',
      starred: false,
      sortOrder: 1,
      category: 'feature',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [
        {
          id: 'note-gf-3a',
          author: 'builder',
          authorName: 'Mike',
          body: 'This will use a scheduled SMS hook 24 hours before each lesson — do you want parents to be able to reply "C" to confirm?',
          createdAt: hoursAgo(18),
        },
      ],
      createdAt: daysAgo(2),
      updatedAt: hoursAgo(18),
      completedAt: null,
    },
    {
      id: 'item-gf-4',
      workspaceSlug: 'gfuchselite',
      title: 'Format phone numbers with dashes',
      description:
        'Auto-format 10-digit parent and player phone numbers as XXX-XXX-XXXX on profile views and input fields.',
      rawInput:
        'Phone numbers are just a wall of 10 digits right now—can we format phone numbers with dashes?',
      status: 'later',
      starred: false,
      sortOrder: 2,
      category: 'tweak',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(4),
      updatedAt: daysAgo(4),
      completedAt: null,
    },
    {
      id: 'item-gf-4b',
      workspaceSlug: 'gfuchselite',
      title: 'Add school field to player profile',
      description:
        'Include an optional high school or travel team school field on each player profile card and edit form.',
      rawInput:
        'Player profile - also add school field so coaches can see where each player attends.',
      status: 'later',
      starred: false,
      sortOrder: 3,
      category: 'feature',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
      completedAt: null,
    },
    {
      id: 'item-gf-5',
      workspaceSlug: 'gfuchselite',
      title: 'Fix iOS keyboard overlap on login',
      description:
        'Ensure the Sign In button stays visible above the iPhone keyboard when entering credentials.',
      rawInput: 'On iPhone the keyboard covers the login button.',
      status: 'done',
      starred: false,
      sortOrder: 10,
      category: 'bug',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(6),
      updatedAt: daysAgo(2),
      completedAt: daysAgo(2),
    },
    {
      id: 'item-gf-6',
      workspaceSlug: 'gfuchselite',
      title: 'Add parent email to roster export',
      description:
        'Include the primary parent email column in the CSV roster download for team announcements.',
      rawInput: 'Need parent email included when I export the roster CSV.',
      status: 'done',
      starred: false,
      sortOrder: 11,
      category: 'tweak',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(12),
      updatedAt: daysAgo(9),
      completedAt: daysAgo(9),
    },
    {
      id: 'item-gf-7',
      workspaceSlug: 'gfuchselite',
      title: 'Dark mode contrast on schedule cards',
      description:
        'Increase secondary time label contrast on dark-mode schedule cards for outdoor dugout readability.',
      rawInput: 'Hard to read the lesson times in dark mode when outside.',
      status: 'done',
      starred: false,
      sortOrder: 12,
      category: 'tweak',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      notes: [],
      createdAt: daysAgo(15),
      updatedAt: daysAgo(11),
      completedAt: daysAgo(11),
    },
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
}
