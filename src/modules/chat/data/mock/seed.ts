import type {
    AssistantMode,
    ChatActivity,
    ChatGroup,
    ChatMessage,
    ChatUser,
    ChatViewerRole,
    KnowledgeItem,
    OpenQuestion,
    PersonalStatusKind,
    ViewerActivityStatus,
} from '../../models/chat.types';
import type {
    ProposalDetailResponse,
    ProposalVariant,
    ScheduledActionResponse,
    V2Action,
} from '../../models/chat.models';
import { v3M2SeedProposals } from './v3-m2-fixtures';
import { v3S1SeedProposals, v3S1SeedScheduledActions } from './v3-s1-fixtures';
import { v3LaunchSeedProposals } from './v3-launch-fixtures';

export const DEMO_STATE_VERSION = 10;

export const PERSONAL_ASSISTANT_CONVERSATION_ID = 'dm-personal-assistant';
export const PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID = 'dm-personal-assistant-drafter';
export const PERSONAL_ASSISTANT_OPS_CONVERSATION_ID = 'dm-personal-assistant-ops';
export const PERSONAL_ASSISTANT_GA_CONVERSATION_ID = 'dm-personal-assistant-ga';
export const PERSONAL_ASSISTANT_AGENT_ID = 'pa-u-lin';
export const PERSONAL_ASSISTANT_AGENT_NAME = 'Campusly Assistant';
export const PERSONAL_ASSISTANT_ORGANIZATION = {
    orgId: 12,
    name: 'CESS',
    role: 'PRESIDENT' as const,
    isActing: false,
};

const ALL_V3_POWERS = [
    'activity.create',
    'activity.edit',
    'activity.publish',
    'activity.read_internal',
    'attendance.manage',
    'attendance.read_stats',
    'group_assistant.manage',
    'group_notice.send',
    'personal_assistant.use',
    'registration.read',
    'registration.review',
    'volunteer.manage',
];

export interface MockPersonaOrganization {
    orgId: number;
    name: string;
    role: 'PRESIDENT' | 'MEMBER' | 'ADMIN';
    isActing: boolean;
    displayTitle: string | null;
    powers: string[];
    canManageMembers: boolean;
    canManageActingPresidents: boolean;
}

export const MOCK_PERSONA_ORGANIZATIONS: Record<ChatViewerRole, MockPersonaOrganization[]> = {
    student: [],
    leader: [],
    president: [
        {
            orgId: 12,
            name: 'CESS',
            role: 'PRESIDENT',
            isActing: false,
            displayTitle: null,
            powers: ALL_V3_POWERS,
            canManageMembers: true,
            canManageActingPresidents: true,
        },
    ],
    member_drafter: [
        {
            orgId: 12,
            name: 'CESS',
            role: 'MEMBER',
            isActing: false,
            displayTitle: 'Activity Drafter',
            powers: ['activity.create', 'activity.edit', 'activity.read_internal', 'personal_assistant.use'],
            canManageMembers: false,
            canManageActingPresidents: false,
        },
    ],
    member_ops: [
        {
            orgId: 12,
            name: 'CESS',
            role: 'MEMBER',
            isActing: false,
            displayTitle: 'Event Ops',
            powers: [
                'activity.read_internal',
                'attendance.manage',
                'attendance.read_stats',
                'personal_assistant.use',
                'registration.read',
                'volunteer.manage',
            ],
            canManageMembers: false,
            canManageActingPresidents: false,
        },
    ],
    group_assistant: [
        {
            orgId: 12,
            name: 'CESS',
            role: 'MEMBER',
            isActing: false,
            displayTitle: 'Group Assistant Manager',
            powers: ['activity.read_internal', 'group_assistant.manage', 'personal_assistant.use'],
            canManageMembers: false,
            canManageActingPresidents: false,
        },
    ],
};

export function personalAssistantConversationIdForRole(role: ChatViewerRole): string {
    if (role === 'member_drafter') return PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID;
    if (role === 'member_ops') return PERSONAL_ASSISTANT_OPS_CONVERSATION_ID;
    if (role === 'group_assistant') return PERSONAL_ASSISTANT_GA_CONVERSATION_ID;
    return PERSONAL_ASSISTANT_CONVERSATION_ID;
}

export function personalAssistantAgentIdForUser(userId: string): string {
    return `pa-${userId}`;
}

export function mockPersonaOrganizations(role: ChatViewerRole): MockPersonaOrganization[] {
    const list = MOCK_PERSONA_ORGANIZATIONS[role] ?? [];
    return list.map((org) => ({ ...org, powers: [...org.powers] }));
}

export interface DirectChat {
    id: string;
    participantIds: string[];
    createdAt: string;
    isPersonalAssistant?: boolean;
}

export interface PersonalAssistantMockState {
    activeProposalId: string | null;
    pendingDisambiguation: { originalText: string } | null;
    nextProposalSuffix: number;
}

export interface MockProposalBaseline {
    revision: number;
    actions: V2Action[];
    preferred_variant: ProposalVariant;
}

export interface MockChatState {
    version: number;
    seededAt: string;
    viewerRole: ChatViewerRole;
    groups: Record<string, ChatGroup>;
    directChats: Record<string, DirectChat>;
    messages: ChatMessage[];
    knowledge: KnowledgeItem[];
    openQuestions: OpenQuestion[];
    dismissedNotificationIds: string[];
    /** conversationId -> the unanswered multi-activity question awaiting a choice. */
    pendingChoices: Record<string, string>;
    /** conversationId -> userId -> ISO time the user last opened it. */
    readMarkers: Record<string, Record<string, string>>;
    /** Personal Assistant V2 proposal snapshots keyed by proposal_id. */
    proposals: Record<string, ProposalDetailResponse>;
    /** AI baseline snapshots for direct draft PATCH reset keyed by proposal_id. */
    proposalBaselines: Record<string, MockProposalBaseline>;
    /** Slice 1 Core scheduled actions keyed by scheduled_action_id. */
    scheduledActions: Record<string, ScheduledActionResponse>;
    personalAssistant: PersonalAssistantMockState;
}

export const DEMO_USERS: Record<string, ChatUser> = {
    'u-ayesha': { id: 'u-ayesha', name: 'Arjun', headline: 'CESS member' },
    'u-chandra': { id: 'u-chandra', name: 'Chandra Deb', headline: 'Group leader' },
    'u-lin': { id: 'u-lin', name: 'Shiva', headline: 'CESS president' },
    'u-krishna': { id: 'u-krishna', name: 'Raam', headline: 'Activity Drafter · CESS' },
    'u-fatima': { id: 'u-fatima', name: 'Lakshmi', headline: 'Event Ops · CESS' },
    'u-tom': { id: 'u-tom', name: 'Vishnu', headline: 'Group Assistant Manager · CESS' },
    'u-mei': { id: 'u-mei', name: 'Saraswati', headline: 'CESS member' },
    'u-arjun': { id: 'u-arjun', name: 'Abhimanyu', headline: 'CESS member' },
    'u-sita': { id: 'u-sita', name: 'Sita', headline: 'CESS member' },
    'u-noor': { id: 'u-noor', name: 'Narasimha', headline: 'CESS member' },
    'u-david': { id: 'u-david', name: 'Ravan', headline: 'CESS member' },
    'u-priya': { id: 'u-priya', name: 'Radha', headline: 'CESS member' },
    'u-jun': { id: 'u-jun', name: 'Varaha', headline: 'CESS member' },
    'u-hana': { id: 'u-hana', name: 'Durga', headline: 'CESS member' },
    'u-omar': { id: 'u-omar', name: 'Hanuman', headline: 'CESS member' },
    'u-lina': { id: 'u-lina', name: 'Mohini', headline: 'CESS member' },
    'u-yusuf': { id: 'u-yusuf', name: 'Brahma', headline: 'CESS member' },
    'u-ella': { id: 'u-ella', name: 'Parvati', headline: 'CESS member' },
    'u-siddhartha': { id: 'u-siddhartha', name: 'Siddhartha Goutam', headline: 'CESS member' },
    'agent-assistant': {
        id: 'agent-assistant',
        name: 'Assistant',
        headline: 'Group assistant',
        isAgent: true,
    },
    [PERSONAL_ASSISTANT_AGENT_ID]: {
        id: PERSONAL_ASSISTANT_AGENT_ID,
        name: PERSONAL_ASSISTANT_AGENT_NAME,
        headline: 'Personal Assistant',
        isAgent: true,
    },
    'pa-u-krishna': {
        id: 'pa-u-krishna',
        name: PERSONAL_ASSISTANT_AGENT_NAME,
        headline: 'Personal Assistant',
        isAgent: true,
    },
    'pa-u-fatima': {
        id: 'pa-u-fatima',
        name: PERSONAL_ASSISTANT_AGENT_NAME,
        headline: 'Personal Assistant',
        isAgent: true,
    },
    'pa-u-tom': {
        id: 'pa-u-tom',
        name: PERSONAL_ASSISTANT_AGENT_NAME,
        headline: 'Personal Assistant',
        isAgent: true,
    },
};

export const VIEWER_BY_ROLE: Record<ChatViewerRole, string> = {
    student: 'u-ayesha',
    leader: 'u-chandra',
    president: 'u-lin',
    member_drafter: 'u-krishna',
    member_ops: 'u-fatima',
    group_assistant: 'u-tom',
};

/** Organizations. Knowledge may be shared inside one org, never across orgs. */
export const DEMO_ORGS = {
    cess: 'org-cess',
    debate: 'org-debate',
} as const;

export const DEMO_ACTIVITIES: ChatActivity[] = [
    {
        id: 101,
        orgId: DEMO_ORGS.cess,
        title: 'Code Sprint 2026',
        status: 'PUBLISHED',
        description:
            'A 48-hour campus coding sprint. Bring a laptop with Python 3 installed. Teams of up to four.',
        dateLabel: '18–20 Dec 2026',
        venue: 'Innovation Hall B201',
        registrationCloseLabel: 'Registration closed 10 Dec',
        publicFacts: [
            '18–20 Dec 2026',
            'Innovation Hall B201',
            'Bring a laptop with Python 3 installed',
            'Teams of up to four',
        ],
        requirements: [
            'Bring a laptop with Python 3 installed',
            'Teams of up to four',
            'Student ID for check-in',
        ],
        editableBy: ['u-chandra', 'u-lin'],
    },
    {
        id: 102,
        orgId: DEMO_ORGS.cess,
        title: 'Code Sprint Finals',
        status: 'PUBLISHED',
        description:
            'The finals for Code Sprint 2026. No separate registration is needed — your Code Sprint registration covers it. Bring the same laptop.',
        dateLabel: '27 Dec 2026',
        venue: 'Innovation Hall B201',
        registrationCloseLabel: 'No separate registration',
        publicFacts: [
            '27 Dec 2026',
            'Innovation Hall B201',
            'No separate registration needed',
            'Open to registered Code Sprint teams',
        ],
        requirements: [
            'Your Code Sprint registration covers the finals',
            'Bring the same laptop',
            'Arrive 15 minutes early',
        ],
        editableBy: ['u-chandra', 'u-lin'],
    },
    {
        id: 103,
        orgId: DEMO_ORGS.debate,
        title: 'Debate Cup',
        status: 'PUBLISHED',
        description: 'Campus debate tournament. Registration is open to all students.',
        dateLabel: '22 Dec 2026',
        venue: 'Sports Hall',
        registrationCloseLabel: 'Registration closes 20 Dec, 23:59',
        publicFacts: [
            '22 Dec 2026',
            'Sports Hall',
            'Registration closes 20 Dec, 23:59',
            'Open to all students',
        ],
        requirements: ['Open to all students', 'Two speakers per round'],
        editableBy: ['u-lin'],
    },
    {
        id: 104,
        orgId: DEMO_ORGS.cess,
        title: 'Photography Walk',
        status: 'PUBLISHED',
        description: 'A relaxed campus photo walk. Bring any camera, including a phone.',
        dateLabel: '29 Dec 2026',
        venue: 'Library steps',
        registrationCloseLabel: 'Registration closes 26 Dec',
        publicFacts: ['29 Dec 2026', 'Library steps', 'Bring any camera'],
        requirements: ['Any camera, including a phone', 'Wear comfortable shoes'],
        editableBy: ['u-chandra'],
    },
];

const CODE_SPRINT_MEMBERS = [
    'u-chandra',
    'u-lin',
    'u-ayesha',
    'u-krishna',
    'u-fatima',
    'u-tom',
    'u-mei',
    'u-arjun',
    'u-sita',
    'u-noor',
    'u-david',
    'u-priya',
    'u-jun',
    'u-hana',
    'u-omar',
    'u-lina',
    'u-yusuf',
    'u-ella',
    'u-siddhartha',
];

const CESS_MEMBERS = [
    'u-chandra',
    'u-lin',
    'u-ayesha',
    'u-krishna',
    'u-fatima',
    'u-tom',
    'u-mei',
    'u-arjun',
    'u-sita',
    'u-noor',
    'u-david',
    'u-priya',
    'u-jun',
    'u-hana',
    'u-omar',
    'u-lina',
    'u-yusuf',
    'u-ella',
    'u-siddhartha',
];

const TECH_MEMBERS = ['u-chandra', 'u-lin', 'u-ayesha', 'u-arjun', 'u-david', 'u-priya', 'u-jun', 'u-tom', 'u-siddhartha'];

function isoAgo(now: Date, minutes: number): string {
    return new Date(now.getTime() - minutes * 60_000).toISOString();
}

function dayAt(now: Date, daysAgo: number, hour: number, minute: number): string {
    const value = new Date(now);
    value.setDate(value.getDate() - daysAgo);
    value.setHours(hour, minute, 0, 0);
    return value.toISOString();
}

function members(ids: string[], joinedAt: string) {
    return ids.map((id, index) => ({
        ...DEMO_USERS[id],
        role: id === 'u-chandra' || id === 'u-lin' ? ('leader' as const) : ('member' as const),
        joinedAt: isoAgo(new Date(joinedAt), 60 * 24 * (index + 2)),
    }));
}

function message(
    input: Omit<ChatMessage, 'mentions'> & { mentions?: string[] },
): ChatMessage {
    return { mentions: [], ...input };
}

function defaultMode(activityIds: number[]): AssistantMode {
    return activityIds.length ? 'auto' : 'mention_only';
}

function seedGroups(now: Date): Record<string, ChatGroup> {
    const createdAt = dayAt(now, 6, 9, 0);
    return {
        'g-code-sprint': {
            id: 'g-code-sprint',
            orgId: DEMO_ORGS.cess,
            name: 'Code Sprint 2026',
            description: 'Questions and updates for Code Sprint 2026.',
            memberCount: 42,
            members: members(CODE_SPRINT_MEMBERS, createdAt),
            leaderIds: ['u-chandra', 'u-lin'],
            adminIds: ['u-lin'],
            activityIds: [101],
            assistant: { mode: 'auto', pausedUntil: null },
            inviteToken: 'code-sprint-26',
            createdAt,
        },
        'g-finals': {
            id: 'g-finals',
            orgId: DEMO_ORGS.cess,
            name: 'Code Sprint Finals',
            description: 'Everything finalists need for the 27 Dec finals.',
            memberCount: 42,
            members: members(CODE_SPRINT_MEMBERS, createdAt),
            leaderIds: ['u-chandra', 'u-lin'],
            adminIds: ['u-lin'],
            activityIds: [102],
            assistant: { mode: 'auto', pausedUntil: null },
            inviteToken: 'code-sprint-finals',
            createdAt,
        },
        'g-cess': {
            id: 'g-cess',
            orgId: DEMO_ORGS.cess,
            name: 'CESS Members',
            description: 'The CESS community group for Code Sprint and the finals.',
            memberCount: 209,
            members: members(CESS_MEMBERS, createdAt),
            leaderIds: ['u-chandra', 'u-lin'],
            adminIds: ['u-lin'],
            activityIds: [101, 102],
            assistant: { mode: 'auto', pausedUntil: null },
            inviteToken: 'cess-members',
            createdAt,
        },
        'g-tech': {
            id: 'g-tech',
            orgId: DEMO_ORGS.cess,
            name: 'Tech Team',
            description: 'A social group for the CESS tech team.',
            memberCount: 12,
            members: members(TECH_MEMBERS, createdAt),
            leaderIds: ['u-chandra'],
            adminIds: ['u-chandra'],
            activityIds: [],
            assistant: { mode: 'mention_only', pausedUntil: null },
            inviteToken: 'tech-team',
            createdAt,
        },
    };
}

function seedDirectChats(now: Date): Record<string, DirectChat> {
    return {
        'dm-chandra-ayesha': {
            id: 'dm-chandra-ayesha',
            participantIds: ['u-chandra', 'u-ayesha'],
            createdAt: dayAt(now, 3, 9, 0),
        },
        'dm-chandra-krishna': {
            id: 'dm-chandra-krishna',
            participantIds: ['u-chandra', 'u-krishna'],
            createdAt: dayAt(now, 5, 9, 0),
        },
        'dm-lin-ayesha': {
            id: 'dm-lin-ayesha',
            participantIds: ['u-lin', 'u-ayesha'],
            createdAt: dayAt(now, 4, 9, 0),
        },
        [PERSONAL_ASSISTANT_CONVERSATION_ID]: {
            id: PERSONAL_ASSISTANT_CONVERSATION_ID,
            participantIds: ['u-lin', PERSONAL_ASSISTANT_AGENT_ID],
            createdAt: dayAt(now, 6, 9, 0),
            isPersonalAssistant: true,
        },
        [PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID]: {
            id: PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID,
            participantIds: ['u-krishna', 'pa-u-krishna'],
            createdAt: dayAt(now, 5, 9, 0),
            isPersonalAssistant: true,
        },
        [PERSONAL_ASSISTANT_OPS_CONVERSATION_ID]: {
            id: PERSONAL_ASSISTANT_OPS_CONVERSATION_ID,
            participantIds: ['u-fatima', 'pa-u-fatima'],
            createdAt: dayAt(now, 5, 9, 0),
            isPersonalAssistant: true,
        },
        [PERSONAL_ASSISTANT_GA_CONVERSATION_ID]: {
            id: PERSONAL_ASSISTANT_GA_CONVERSATION_ID,
            participantIds: ['u-tom', 'pa-u-tom'],
            createdAt: dayAt(now, 5, 9, 0),
            isPersonalAssistant: true,
        },
    };
}

function seedMessages(now: Date): ChatMessage[] {
    return [
        message({
            id: 'm-cs-0',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'I answer questions about Code Sprint here. Mention @assistant or just ask.',
            createdAt: dayAt(now, 2, 9, 13),
        }),
        message({
            id: 'm-cs-1',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'Welcome to Code Sprint 2026! This is the group for questions about the sprint. 🎉',
            createdAt: dayAt(now, 2, 9, 14),
        }),
        message({
            id: 'm-cs-notice',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: '**Venue Change for Code Sprint 2026**\n\nCode Sprint 2026 will now meet in **Innovation Hall B201** instead of the Sports Hall. Please arrive 15 minutes early with your student ID and a laptop.',
            createdAt: dayAt(now, 1, 12, 0),
            orgNotice: {
                orgId: 12,
                orgName: 'CESS',
                title: 'Venue Change for Code Sprint 2026',
                proposalId: 'mock-prop-notice-1',
            },
        }),
        message({
            id: 'm-cs-2',
            conversationId: 'g-code-sprint',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Excited! Is the venue the same as last year?',
            createdAt: dayAt(now, 2, 9, 18),
        }),
        message({
            id: 'm-cs-scheduled-notice',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: '**Code Sprint Venue Reminder**\n\nCode Sprint meets in **Innovation Hall B201** at 14:00 — bring a laptop with Python 3.12 installed.',
            createdAt: dayAt(now, 1, 12, 30),
            orgNotice: {
                orgId: 12,
                orgName: 'CESS',
                title: 'Code Sprint Venue Reminder',
                scheduledActionId: 'sa-succeeded-notice',
            },
        }),
        message({
            id: 'm-cs-3',
            conversationId: 'g-code-sprint',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Yes — Innovation Hall B201. Bring a laptop with Python 3 installed.',
            createdAt: dayAt(now, 2, 9, 21),
        }),
        message({
            id: 'm-cs-4',
            conversationId: 'g-code-sprint',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'same',
            createdAt: dayAt(now, 2, 9, 22),
        }),
        message({
            id: 'm-cs-5',
            conversationId: 'g-code-sprint',
            senderId: 'u-fatima',
            senderName: 'Lakshmi',
            senderKind: 'human',
            text: 'When do we get certificates?',
            createdAt: dayAt(now, 1, 14, 2),
        }),
        message({
            id: 'm-cs-6',
            conversationId: 'g-code-sprint',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Certificate date depends on the teacher, we’ll tell you.',
            createdAt: dayAt(now, 1, 14, 4),
        }),
        message({
            id: 'm-cs-7',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'Not decided yet — the organizers will post it here.',
            createdAt: dayAt(now, 1, 14, 5),
            replyToId: 'm-cs-5',
            assistant: {
                outcome: 'undecided',
                headline: 'Not decided yet',
                body: 'Not decided yet — the organizers will post it here.',
                sources: [{ label: 'Chandra · 12 Dec' }],
                suggestions: [],
                topic: 'certificate',
                activityId: 101,
            },
        }),
        message({
            id: 'm-cs-8',
            conversationId: 'g-code-sprint',
            senderId: 'u-tom',
            senderName: 'Vishnu',
            senderKind: 'human',
            text: 'Wait — is the submission deadline Thursday or Friday?',
            createdAt: dayAt(now, 1, 18, 29),
        }),
        message({
            id: 'm-cs-9',
            conversationId: 'g-code-sprint',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Submission deadline is Thursday 23:59.',
            createdAt: dayAt(now, 1, 18, 30),
        }),
        message({
            id: 'm-cs-10',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'The submission deadline is Friday 23:59, per the activity page.',
            createdAt: dayAt(now, 1, 18, 35),
        }),
        message({
            id: 'm-cs-11',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'The organizers are confirming this.',
            createdAt: dayAt(now, 1, 18, 36),
            replyToId: 'm-cs-8',
            assistant: {
                outcome: 'confirming',
                headline: 'Organizers confirming',
                body: 'The organizers are confirming this.',
                sources: [
                    { label: 'Chandra · 12 Dec', messageId: 'm-cs-9' },
                    { label: 'Lin · 12 Dec', messageId: 'm-cs-10' },
                ],
                suggestions: [],
                topic: 'deadline',
                activityId: 101,
            },
        }),
        message({
            id: 'm-cs-12',
            conversationId: 'g-code-sprint',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'Will there be food at the sprint?',
            createdAt: dayAt(now, 1, 20, 10),
        }),
        message({
            id: 'm-cs-13',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'I’ve passed this to the organizers.',
            createdAt: dayAt(now, 1, 20, 11),
            replyToId: 'm-cs-12',
            assistant: {
                outcome: 'passed-on',
                headline: 'Passed to the organizers',
                body: 'I’ve passed this to the organizers.',
                sources: [],
                suggestions: [],
                topic: 'food',
                activityId: 101,
            },
        }),
        message({
            id: 'm-cs-14',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'Teams will be announced here on Friday.',
            createdAt: dayAt(now, 1, 21, 4),
        }),
        message({
            id: 'm-cs-15',
            conversationId: 'g-code-sprint',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Java is fine for the submission.',
            createdAt: dayAt(now, 1, 21, 6),
        }),
        message({
            id: 'm-cs-16',
            conversationId: 'g-code-sprint',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'Thanks!',
            createdAt: isoAgo(now, 35),
        }),
        message({
            id: 'm-cs-17',
            conversationId: 'g-code-sprint',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Do we need to bring our own laptops with Python installed?',
            createdAt: isoAgo(now, 31),
        }),
        message({
            id: 'm-cs-18',
            conversationId: 'g-code-sprint',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Is lunch provided during the bootcamp?',
            createdAt: isoAgo(now, 30),
        }),
        message({
            id: 'm-cs-19',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'Yes — bring a laptop with Python 3.12 installed.',
            createdAt: isoAgo(now, 29),
            replyToId: 'm-cs-17',
            assistant: {
                outcome: 'answer',
                headline: 'Laptop requirement',
                body: 'Yes — bring a laptop with Python 3.12 installed.',
                sources: [{ label: 'From the activity page', activityId: 101 }],
                suggestions: [],
                topic: 'laptop',
                activityId: 101,
            },
        }),
        message({
            id: 'm-cs-20',
            conversationId: 'g-code-sprint',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'I’ve passed this to the organizers.',
            createdAt: isoAgo(now, 28),
            replyToId: 'm-cs-18',
            assistant: {
                outcome: 'passed-on',
                headline: 'Passed to the organizers',
                body: 'I’ve passed this to the organizers.',
                sources: [],
                suggestions: [],
                topic: 'lunch',
                activityId: 101,
            },
        }),

        message({
            id: 'm-fin-1',
            conversationId: 'g-finals',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'This is the group for the Code Sprint Finals on 27 Dec.',
            createdAt: dayAt(now, 2, 10, 0),
        }),
        message({
            id: 'm-fin-2',
            conversationId: 'g-finals',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Where are the finals?',
            createdAt: dayAt(now, 1, 9, 40),
        }),
        message({
            id: 'm-fin-3',
            conversationId: 'g-finals',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'The finals venue is Sports Hall.',
            createdAt: dayAt(now, 1, 9, 44),
        }),
        message({
            id: 'm-fin-4',
            conversationId: 'g-finals',
            senderId: 'u-tom',
            senderName: 'Vishnu',
            senderKind: 'human',
            text: 'Wait, is it Sports Hall?',
            createdAt: dayAt(now, 1, 9, 46),
        }),
        message({
            id: 'm-fin-5',
            conversationId: 'g-finals',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'The organizers are confirming this.',
            createdAt: dayAt(now, 1, 9, 47),
            replyToId: 'm-fin-4',
            assistant: {
                outcome: 'confirming',
                headline: 'Organizers confirming',
                body: 'The organizers are confirming this.',
                sources: [
                    { label: 'Activity page' },
                    { label: 'Chandra · 12 Dec', messageId: 'm-fin-3' },
                ],
                suggestions: [],
                topic: 'venue',
                activityId: 102,
            },
        }),

        message({
            id: 'm-cess-1',
            conversationId: 'g-cess',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'Welcome CESS members! Use this group for Code Sprint and Code Sprint Finals updates.',
            createdAt: dayAt(now, 3, 10, 0),
        }),
        message({
            id: 'm-cess-2',
            conversationId: 'g-cess',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'We’ll post venue and schedule updates here.',
            createdAt: dayAt(now, 3, 10, 4),
        }),
        message({
            id: 'm-cess-3',
            conversationId: 'g-cess',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Is there a dress code for the finals?',
            createdAt: dayAt(now, 2, 11, 0),
        }),
        message({
            id: 'm-cess-4',
            conversationId: 'g-cess',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Smart casual is fine.',
            createdAt: dayAt(now, 2, 11, 5),
        }),
        message({
            id: 'm-cess-5',
            conversationId: 'g-cess',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'The finals are going to be fun.',
            createdAt: dayAt(now, 1, 16, 20),
        }),
        message({
            id: 'm-cess-6',
            conversationId: 'g-cess',
            senderId: 'u-mei',
            senderName: 'Saraswati',
            senderKind: 'human',
            text: 'Good luck everyone!',
            createdAt: isoAgo(now, 55),
        }),

        message({
            id: 'm-tech-1',
            conversationId: 'g-tech',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Welcome to the Tech Team group.',
            createdAt: dayAt(now, 4, 12, 0),
        }),
        message({
            id: 'm-tech-2',
            conversationId: 'g-tech',
            senderId: 'u-arjun',
            senderName: 'Abhimanyu',
            senderKind: 'human',
            text: 'Can someone review my PR before standup?',
            createdAt: dayAt(now, 2, 15, 30),
        }),
        message({
            id: 'm-tech-3',
            conversationId: 'g-tech',
            senderId: 'u-david',
            senderName: 'Ravan',
            senderKind: 'human',
            text: 'On it.',
            createdAt: dayAt(now, 2, 15, 35),
        }),
        message({
            id: 'm-tech-4',
            conversationId: 'g-tech',
            senderId: 'u-priya',
            senderName: 'Radha',
            senderKind: 'human',
            text: 'Standup at 6?',
            createdAt: isoAgo(now, 70),
        }),
        message({
            id: 'm-tech-5',
            conversationId: 'g-tech',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Yes, 6 PM in the lab.',
            createdAt: isoAgo(now, 60),
        }),

        message({
            id: 'm-dm-ca-1',
            conversationId: 'dm-chandra-ayesha',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Hi Chandra — do we need to register again for the finals?',
            createdAt: dayAt(now, 1, 19, 12),
        }),
        message({
            id: 'm-dm-cr-1',
            conversationId: 'dm-chandra-krishna',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'When will certificates be ready?',
            createdAt: dayAt(now, 1, 11, 20),
        }),
        message({
            id: 'm-dm-cr-2',
            conversationId: 'dm-chandra-krishna',
            senderId: 'u-chandra',
            senderName: 'Chandra Deb',
            senderKind: 'human',
            text: 'Still waiting on the teacher — I’ll post here.',
            createdAt: dayAt(now, 1, 11, 22),
        }),
        message({
            id: 'm-dm-cr-3',
            conversationId: 'dm-chandra-krishna',
            senderId: 'u-krishna',
            senderName: 'Raam',
            senderKind: 'human',
            text: 'Any news?',
            createdAt: isoAgo(now, 45),
        }),
        message({
            id: 'm-dm-la-1',
            conversationId: 'dm-lin-ayesha',
            senderId: 'u-ayesha',
            senderName: 'Arjun',
            senderKind: 'human',
            text: 'Is Debate Cup open to first years?',
            createdAt: dayAt(now, 2, 16, 0),
        }),
        message({
            id: 'm-dm-la-2',
            conversationId: 'dm-lin-ayesha',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: 'Yes, it is.',
            createdAt: dayAt(now, 2, 16, 10),
        }),
    ];
}

function seedKnowledge(now: Date): KnowledgeItem[] {
    return [
        {
            id: 'k-cert',
            conversationId: 'g-code-sprint',
            topic: 'certificate',
            statement: 'Certificate date depends on the teacher; the group will be told when it is set.',
            authorId: 'u-chandra',
            authorName: 'Chandra Deb',
            createdAt: dayAt(now, 1, 14, 4),
            status: 'pending',
            sourceKind: 'chat',
            sourceMessageId: 'm-cs-6',
            activityId: 101,
        },
        {
            id: 'k-java',
            conversationId: 'g-code-sprint',
            topic: 'java',
            statement: 'Java is fine for the submission.',
            authorId: 'u-chandra',
            authorName: 'Chandra Deb',
            createdAt: dayAt(now, 1, 21, 6),
            status: 'answer',
            sourceKind: 'chat',
            sourceMessageId: 'm-cs-15',
            activityId: 101,
        },
        {
            id: 'k-dress-code',
            conversationId: 'g-cess',
            topic: 'dress',
            statement: 'Smart casual is fine for the finals.',
            authorId: 'u-chandra',
            authorName: 'Chandra Deb',
            createdAt: dayAt(now, 2, 11, 5),
            status: 'answer',
            sourceKind: 'chat',
            sourceMessageId: 'm-cess-4',
            activityId: 102,
        },
    ];
}

function seedOpenQuestions(now: Date): OpenQuestion[] {
    return [
        {
            id: 'q-food',
            conversationId: 'g-code-sprint',
            questionMessageId: 'm-cs-12',
            questionText: 'Will there be food at the sprint?',
            askerName: 'Raam',
            kind: 'question',
            status: 'open',
            createdAt: dayAt(now, 1, 20, 11),
            note: 'Passed on by the assistant',
        },
        {
            id: 'q-deadline',
            conversationId: 'g-code-sprint',
            questionMessageId: 'm-cs-8',
            questionText: 'Wait — is the submission deadline Thursday or Friday?',
            askerName: 'Vishnu',
            kind: 'conflict',
            status: 'open',
            createdAt: dayAt(now, 1, 18, 36),
            note: 'Chandra said Thursday; Lin said Friday. The activity page says Friday.',
            conflictDetails: {
                kind: 'leader-vs-leader',
                topic: 'deadline',
                activityId: 101,
                summary: 'Chandra said Thursday 23:59; Lin said Friday 23:59.',
                options: [
                    {
                        id: 'chandra',
                        label: 'Chandra',
                        value: 'Submission deadline is Thursday 23:59.',
                        authorId: 'u-chandra',
                        authorName: 'Chandra Deb',
                        messageId: 'm-cs-9',
                    },
                    {
                        id: 'lin',
                        label: 'Lin',
                        value: 'The submission deadline is Friday 23:59, per the activity page.',
                        authorId: 'u-lin',
                        authorName: 'Shiva',
                        messageId: 'm-cs-10',
                    },
                ],
                coreField: 'Submission deadline',
                coreValue: 'Friday 23:59',
            },
        },
        {
            id: 'q-fin-venue',
            conversationId: 'g-finals',
            questionMessageId: 'm-fin-4',
            questionText: 'Wait, is it Sports Hall?',
            askerName: 'Vishnu',
            kind: 'conflict',
            status: 'open',
            createdAt: dayAt(now, 1, 9, 47),
            note: 'Chandra said Sports Hall; the activity page says Innovation Hall B201.',
            conflictDetails: {
                kind: 'leader-vs-core',
                topic: 'venue',
                activityId: 102,
                summary: 'Chandra said Sports Hall; the activity page says Innovation Hall B201.',
                options: [
                    {
                        id: 'leader',
                        label: 'Chandra',
                        value: 'The finals venue is Sports Hall.',
                        authorId: 'u-chandra',
                        authorName: 'Chandra Deb',
                        messageId: 'm-fin-3',
                    },
                    {
                        id: 'core',
                        label: 'Activity page',
                        value: 'Innovation Hall B201',
                    },
                ],
                coreField: 'Venue',
                coreValue: 'Innovation Hall B201',
            },
        },
    ];
}

function seedReadMarkers(now: Date): Record<string, Record<string, string>> {
    return {
        'g-code-sprint': {
            'u-ayesha': isoAgo(now, 80),
            'u-chandra': isoAgo(now, 120),
            'u-lin': dayAt(now, 1, 21, 0),
        },
        'g-finals': {
            'u-ayesha': isoAgo(now, 90),
            'u-chandra': dayAt(now, 1, 9, 50),
            'u-lin': dayAt(now, 1, 9, 50),
        },
        'g-cess': {
            'u-ayesha': dayAt(now, 2, 12, 0),
            'u-chandra': dayAt(now, 1, 17, 0),
            'u-lin': dayAt(now, 1, 17, 0),
        },
        'g-tech': {
            'u-chandra': isoAgo(now, 90),
            'u-lin': isoAgo(now, 90),
            'u-ayesha': isoAgo(now, 90),
            'u-arjun': isoAgo(now, 90),
            'u-david': isoAgo(now, 90),
            'u-priya': isoAgo(now, 90),
            'u-jun': isoAgo(now, 90),
            'u-tom': isoAgo(now, 90),
        },
        'dm-chandra-ayesha': {
            'u-ayesha': dayAt(now, 0, 11, 0),
            'u-chandra': dayAt(now, 1, 19, 0),
        },
        'dm-chandra-krishna': {
            'u-krishna': dayAt(now, 0, 11, 0),
            'u-chandra': isoAgo(now, 60),
        },
        'dm-lin-ayesha': {
            'u-ayesha': dayAt(now, 2, 17, 0),
            'u-lin': dayAt(now, 2, 17, 0),
        },
    };
}

/**
 * The viewer's own status per activity. Personal status is read privately for
 * the signed-in member and never posted in the group.
 */
const PERSONAL_STATUS: Record<number, Record<string, Omit<ViewerActivityStatus, 'activityId'>>> = {
    101: {
        'u-ayesha': {
            kind: 'registered',
            label: 'Registered',
            detail: 'Your Code Sprint registration is confirmed. Check in at the venue desk on 18 Dec.',
        },
        'u-chandra': {
            kind: 'checked-in',
            label: 'Organizer',
            detail: 'You run check-in for this activity.',
        },
        'u-lin': {
            kind: 'checked-in',
            label: 'Organizer',
            detail: 'You run check-in for this activity.',
        },
        'u-krishna': {
            kind: 'waitlist',
            label: 'Waitlist #3',
            detail: 'You are third on the waitlist. The organizers will contact you here if a spot opens.',
        },
        'u-fatima': {
            kind: 'check-in-open',
            label: 'Check-in open',
            detail: 'Check in at the venue desk before 10:00 on 18 Dec.',
        },
        'u-tom': {
            kind: 'not-registered',
            label: 'Not registered',
            detail: 'Registration closed on 10 Dec and you are not registered.',
        },
    },
    102: {
        'u-ayesha': {
            kind: 'registered',
            label: 'Registered',
            detail: 'Your Code Sprint registration covers the finals on 27 Dec.',
        },
        'u-chandra': {
            kind: 'check-in-open',
            label: 'Check-in open',
            detail: 'Finalist check-in opens at 09:00 on 27 Dec.',
        },
        'u-lin': {
            kind: 'check-in-open',
            label: 'Check-in open',
            detail: 'Finalist check-in opens at 09:00 on 27 Dec.',
        },
        'u-krishna': {
            kind: 'waitlist',
            label: 'Waitlist #3',
            detail: 'You are third on the Code Sprint waitlist, which also covers the finals.',
        },
    },
    104: {
        'u-ayesha': {
            kind: 'registered',
            label: 'Registered',
            detail: 'You are registered for the photo walk on 29 Dec.',
        },
    },
};

export function personalStatusFor(userId: string, activityId: number): ViewerActivityStatus {
    const entry = PERSONAL_STATUS[activityId]?.[userId];
    if (entry) return { activityId, ...entry };
    const kind: PersonalStatusKind = 'not-registered';
    return {
        activityId,
        kind,
        label: 'Not registered',
        detail: 'You are not registered for this activity.',
    };
}

function isoOffset(now: Date, deltaMs: number): string {
    return new Date(now.getTime() + deltaMs).toISOString();
}

function utcDatePlusDays(now: Date, days: number): string {
    const date = new Date(now.getTime() + days * 86_400_000);
    const month = `${date.getUTCMonth() + 1}`.padStart(2, '0');
    const day = `${date.getUTCDate()}`.padStart(2, '0');
    return `${date.getUTCFullYear()}-${month}-${day}`;
}

function proposalFixture(
    now: Date,
    input: Partial<ProposalDetailResponse> &
        Pick<ProposalDetailResponse, 'proposal_id' | 'revision' | 'status' | 'kind' | 'title' | 'summary' | 'actions'>,
): ProposalDetailResponse {
    const created = input.created_at ?? isoOffset(now, -3_600_000);
    return {
        proposal_id: input.proposal_id,
        conversation_id: input.conversation_id ?? PERSONAL_ASSISTANT_CONVERSATION_ID,
        org_id: PERSONAL_ASSISTANT_ORGANIZATION.orgId,
        org_name: PERSONAL_ASSISTANT_ORGANIZATION.name,
        revision: input.revision,
        status: input.status,
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        cloned_from: input.cloned_from ?? null,
        changes_from_previous: input.changes_from_previous ?? [],
        allowed_variants: input.allowed_variants ?? ['execute'],
        preferred_variant: input.preferred_variant ?? 'execute',
        publish_blockers: input.publish_blockers ?? [],
        warnings: input.warnings ?? [],
        expires_at: input.expires_at ?? isoOffset(now, 24 * 3_600_000),
        created_at: created,
        updated_at: input.updated_at ?? created,
        actions: input.actions,
        hydrated_entities: input.hydrated_entities ?? {
            activities: [],
            sessions: [],
            students: [],
        },
        decision: input.decision ?? null,
        execution_result: input.execution_result ?? null,
        error: input.error ?? null,
        missing_powers: input.missing_powers ?? [],
    };
}

function seedProposals(now: Date): Record<string, ProposalDetailResponse> {
    const futureSessionDate = utcDatePlusDays(now, 5);
    const futureSession = {
        session_date: futureSessionDate,
        start_time: `${futureSessionDate}T06:00:00Z`,
        end_time: `${futureSessionDate}T08:00:00Z`,
        location: 'AI Lab 204',
    };
    const fixtures: ProposalDetailResponse[] = [
        proposalFixture(now, {
            proposal_id: 'mock-prop-superseded',
            revision: 2,
            status: 'superseded',
            kind: 'create_activity_bundle',
            title: 'Create AI Seminar',
            summary: '1 session · AI Lab 204 · 50 seats',
            changes_from_previous: ['Max participants: 40 → 50'],
            allowed_variants: ['publish', 'draft'],
            preferred_variant: 'publish',
            actions: [
                {
                    type: 'create_activity_bundle',
                    title: 'AI Seminar',
                    activity_type: 'SEMINAR',
                    category: 'Technology',
                    entry_mode: 'REGISTERED',
                    description: 'An introductory seminar on applied AI.',
                    max_participants: 50,
                    has_waitlist: false,
                    priority_departments: ['CST', 'AI'],
                    priority_academic_levels: [],
                    questionnaire_questions: [],
                    reviewer_emails: [],
                    create_group: true,
                    sessions: [futureSession],
                },
            ],
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-cancelled',
            revision: 1,
            status: 'cancelled',
            kind: 'update_activity',
            title: 'Update Python Workshop',
            summary: 'Change title and capacity',
            actions: [
                {
                    type: 'update_activity',
                    activity_id: 101,
                    expected_version: 'act-9f1a2b3c4d5e6f70',
                    patch: { title: 'Python Workshop 2026', max_participants: 80 },
                },
            ],
            decision: {
                decision: 'cancel',
                variant: null,
                decided_at: isoOffset(now, -600_000),
            },
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-expired',
            revision: 1,
            status: 'expired',
            kind: 'create_activity_bundle',
            title: 'Create Robotics Workshop',
            summary: '1 session · Engineering Hall B201 · 30 seats',
            allowed_variants: ['publish', 'draft'],
            preferred_variant: 'publish',
            expires_at: isoOffset(now, -3_600_000),
            created_at: isoOffset(now, -25 * 3_600_000),
            updated_at: isoOffset(now, -25 * 3_600_000),
            actions: [
                {
                    type: 'create_activity_bundle',
                    title: 'Robotics Workshop',
                    activity_type: 'WORKSHOP',
                    category: 'Engineering',
                    entry_mode: 'REGISTERED',
                    max_participants: 30,
                    has_waitlist: false,
                    questionnaire_questions: [],
                    reviewer_emails: [],
                    create_group: true,
                    sessions: [],
                },
            ],
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-failed',
            revision: 1,
            status: 'failed',
            kind: 'update_activity',
            title: 'Edit Code Sprint 2026',
            summary: 'Raise capacity to 120 seats',
            actions: [
                {
                    type: 'update_activity',
                    activity_id: 101,
                    expected_version: 'act-9f1a2b3c4d5e6f70',
                    patch: { max_participants: 120 },
                },
            ],
            error: {
                code: 'stale_activity',
                message: 'Activity changed since this proposal was drafted. Ask the assistant to re-check.',
            },
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-draft-only',
            revision: 1,
            status: 'pending_approval',
            kind: 'create_activity_bundle',
            title: 'Create Design Thinking Workshop',
            summary: 'Draft · 50 seats · add a session before publishing',
            allowed_variants: ['draft'],
            preferred_variant: 'draft',
            publish_blockers: ['Add at least one session to publish this activity'],
            warnings: ['No sessions yet — students will not see a date or venue.'],
            actions: [
                {
                    type: 'create_activity_bundle',
                    title: 'Design Thinking Workshop',
                    activity_type: 'WORKSHOP',
                    category: 'Design',
                    entry_mode: 'REGISTERED',
                    description: 'Hands-on design thinking session.',
                    max_participants: 50,
                    has_waitlist: false,
                    questionnaire_questions: [],
                    reviewer_emails: [],
                    create_group: true,
                    sessions: [],
                },
            ],
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-forbidden',
            revision: 1,
            status: 'pending_approval',
            kind: 'extend_attendance_window',
            title: 'Extend Attendance Window',
            summary: 'Extend Window 1 by 15 minutes',
            hydrated_entities: {
                activities: [
                    { id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' },
                ],
                sessions: [],
                students: [],
            },
            actions: [
                {
                    type: 'extend_attendance_window',
                    activity_id: 101,
                    window_id: 701,
                    additional_minutes: 15,
                },
            ],
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-drafter-draft',
            conversation_id: PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID,
            revision: 1,
            status: 'pending_approval',
            kind: 'create_activity_bundle',
            title: 'Create Design Thinking Workshop',
            summary: 'Draft · 1 session · 30 seats',
            allowed_variants: ['draft'],
            preferred_variant: 'draft',
            publish_blockers: ['Missing activity.publish permission.'],
            warnings: [],
            actions: [
                {
                    type: 'create_activity_bundle',
                    title: 'Design Thinking Workshop',
                    activity_type: 'WORKSHOP',
                    category: 'Design',
                    entry_mode: 'REGISTERED',
                    description: 'Hands-on design thinking session.',
                    max_participants: 30,
                    has_waitlist: false,
                    questionnaire_questions: [],
                    reviewer_emails: [],
                    create_group: true,
                    sessions: [futureSession],
                },
            ],
        }),
        proposalFixture(now, {
            proposal_id: 'mock-prop-partial-revoked',
            conversation_id: PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID,
            revision: 1,
            status: 'pending_approval',
            kind: 'publish_activity',
            title: 'Publish Photography Walk',
            summary: 'Open Photography Walk to students',
            allowed_variants: ['execute'],
            preferred_variant: 'execute',
            missing_powers: ['activity.publish'],
            hydrated_entities: {
                activities: [
                    { id: 104, title: 'Photography Walk', status: 'DRAFT' },
                ],
                sessions: [],
                students: [],
            },
            actions: [
                {
                    type: 'publish_activity',
                    activity_id: 104,
                    expected_version: 'act-photography-104',
                },
            ],
        }),
    ];
    const out: Record<string, ProposalDetailResponse> = {
        ...v3M2SeedProposals(now),
        ...v3S1SeedProposals(now),
        ...v3LaunchSeedProposals(now),
    };
    for (const fixture of fixtures) {
        out[fixture.proposal_id] = fixture;
    }
    return out;
}

export function createSeedState(now = new Date()): MockChatState {
    const iso = now.toISOString();
    return {
        version: DEMO_STATE_VERSION,
        seededAt: iso,
        viewerRole: 'student',
        groups: seedGroups(now),
        directChats: seedDirectChats(now),
        messages: seedMessages(now),
        knowledge: seedKnowledge(now),
        openQuestions: seedOpenQuestions(now),
        dismissedNotificationIds: [],
        pendingChoices: {},
        readMarkers: seedReadMarkers(now),
        proposals: seedProposals(now),
        proposalBaselines: {},
        scheduledActions: v3S1SeedScheduledActions(now),
        personalAssistant: {
            activeProposalId: null,
            pendingDisambiguation: null,
            nextProposalSuffix: 1,
        },
    };
}

export function activityById(id: number): ChatActivity | undefined {
    return DEMO_ACTIVITIES.find((activity) => activity.id === id);
}

export { defaultMode };
