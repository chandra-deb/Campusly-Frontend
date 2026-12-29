import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, setStorageValue } from '@/app/core/services/storage.service';

export interface EmojiEntry {
    char: string;
    name: string;
    keywords: string;
}

export interface EmojiCategory {
    id: string;
    label: string;
    icon: string;
    emojis: EmojiEntry[];
}

type RawEmoji = [char: string, name: string, keywords: string];
type RawCategory = [id: string, label: string, icon: string, emojis: RawEmoji[]];

export const RECENT_CATEGORY_ID = 'recent';
export const RECENT_EMOJI_LIMIT = 16;
export const EMOJI_TEXT_LIMIT = 2000;

const RAW_CATEGORIES: RawCategory[] = [
    [
        'faces',
        'Smileys & faces',
        '😀',
        [
            ['😀', 'grinning face', 'smile happy grin'],
            ['😃', 'grinning face with big eyes', 'smile happy joy'],
            ['😄', 'grinning face with smiling eyes', 'happy joy laugh'],
            ['😁', 'beaming face', 'grin teeth happy'],
            ['😆', 'grinning squinting face', 'laugh happy'],
            ['😅', 'grinning face with sweat', 'sweat relief laugh'],
            ['🤣', 'rolling on the floor laughing', 'rofl lol laugh'],
            ['😂', 'face with tears of joy', 'cry laugh lol'],
            ['🙂', 'slightly smiling face', 'smile calm'],
            ['🙃', 'upside down face', 'silly playful'],
            ['😉', 'winking face', 'wink playful'],
            ['😊', 'smiling face with smiling eyes', 'blush happy warm'],
            ['😇', 'smiling face with halo', 'angel innocent'],
            ['🥰', 'smiling face with hearts', 'love adore'],
            ['😍', 'heart eyes', 'love crush'],
            ['🤩', 'star struck', 'wow excited'],
            ['😘', 'face blowing a kiss', 'kiss love'],
            ['😋', 'face savoring food', 'yum tasty delicious'],
            ['😜', 'winking face with tongue', 'silly crazy'],
            ['🤪', 'zany face', 'silly crazy'],
            ['🤨', 'face with raised eyebrow', 'skeptical doubt'],
            ['🧐', 'face with monocle', 'curious inspect'],
            ['🤓', 'nerd face', 'geek study'],
            ['😎', 'smiling face with sunglasses', 'cool'],
            ['🥳', 'partying face', 'celebrate party'],
            ['😏', 'smirking face', 'smirk'],
            ['😒', 'unamused face', 'meh'],
            ['😞', 'disappointed face', 'sad'],
            ['🥺', 'pleading face', 'please puppy'],
            ['😢', 'crying face', 'sad tear'],
            ['😭', 'loudly crying face', 'sob sad'],
            ['😤', 'face with steam from nose', 'triumph huff'],
            ['😡', 'pouting face', 'angry mad'],
            ['🤯', 'exploding head', 'mind blown'],
            ['😳', 'flushed face', 'embarrassed'],
            ['🤔', 'thinking face', 'hmm'],
            ['🤗', 'hugging face', 'hug'],
            ['🤭', 'face with hand over mouth', 'giggle'],
            ['🤫', 'shushing face', 'quiet'],
            ['😴', 'sleeping face', 'zzz tired'],
            ['😷', 'face with medical mask', 'sick'],
            ['🤒', 'face with thermometer', 'ill fever'],
            ['🤑', 'money mouth face', 'rich'],
            ['🫡', 'saluting face', 'respect'],
            ['😬', 'grimacing face', 'awkward'],
        ],
    ],
    [
        'people',
        'People & gestures',
        '🧑',
        [
            ['👋', 'waving hand', 'hello hi bye'],
            ['🤚', 'raised back of hand', 'stop'],
            ['✋', 'raised hand', 'stop high five'],
            ['🖐️', 'hand with fingers splayed', 'five'],
            ['👌', 'ok hand', 'ok perfect'],
            ['🤌', 'pinched fingers', 'chef'],
            ['✌️', 'victory hand', 'peace two'],
            ['🤞', 'crossed fingers', 'luck hope'],
            ['🤟', 'love you gesture', 'rock'],
            ['🤘', 'sign of the horns', 'rock on metal'],
            ['🤙', 'call me hand', 'shaka'],
            ['👈', 'backhand index pointing left', 'left'],
            ['👉', 'backhand index pointing right', 'right'],
            ['👆', 'backhand index pointing up', 'up'],
            ['👇', 'backhand index pointing down', 'down'],
            ['👍', 'thumbs up', 'like good yes'],
            ['👎', 'thumbs down', 'dislike bad no'],
            ['✊', 'raised fist', 'power'],
            ['👊', 'oncoming fist', 'punch fist bump'],
            ['👏', 'clapping hands', 'applause bravo'],
            ['🙌', 'raising hands', 'hooray celebrate'],
            ['👐', 'open hands', 'hug'],
            ['🤝', 'handshake', 'deal agree'],
            ['🙏', 'folded hands', 'thanks please pray'],
            ['✍️', 'writing hand', 'write sign'],
            ['💅', 'nail polish', 'manicure'],
            ['💪', 'flexed biceps', 'strong power'],
            ['🧠', 'brain', 'smart think'],
            ['👀', 'eyes', 'look watch'],
            ['🧑', 'person', 'student member'],
            ['🧑‍🎓', 'student', 'graduate school'],
            ['🧑‍💻', 'technologist', 'developer coder'],
            ['👨‍🏫', 'teacher', 'professor class'],
            ['👩‍🏫', 'woman teacher', 'professor class'],
            ['🧑‍🤝‍🧑', 'people holding hands', 'friends'],
        ],
    ],
    [
        'nature',
        'Animals & nature',
        '🐻',
        [
            ['🐶', 'dog face', 'puppy pet'],
            ['🐱', 'cat face', 'kitten pet'],
            ['🐭', 'mouse face', 'rodent'],
            ['🐹', 'hamster', 'pet'],
            ['🐰', 'rabbit face', 'bunny'],
            ['🦊', 'fox', 'clever'],
            ['🐻', 'bear', 'animal'],
            ['🐼', 'panda', 'bear'],
            ['🐨', 'koala', 'animal'],
            ['🐯', 'tiger face', 'animal'],
            ['🦁', 'lion', 'king'],
            ['🐮', 'cow face', 'moo'],
            ['🐷', 'pig face', 'oink'],
            ['🐸', 'frog', 'ribbit'],
            ['🐵', 'monkey face', 'animal'],
            ['🐔', 'chicken', 'bird'],
            ['🐧', 'penguin', 'bird'],
            ['🐦', 'bird', 'tweet'],
            ['🦄', 'unicorn', 'magic'],
            ['🐝', 'honeybee', 'bee'],
            ['🦋', 'butterfly', 'bug'],
            ['🐢', 'turtle', 'slow'],
            ['🐙', 'octopus', 'sea'],
            ['🦖', 't-rex', 'dinosaur'],
            ['🌵', 'cactus', 'plant desert'],
            ['🌲', 'evergreen tree', 'forest'],
            ['🌸', 'cherry blossom', 'flower spring'],
            ['🌻', 'sunflower', 'flower sun'],
            ['🌈', 'rainbow', 'color'],
            ['☀️', 'sun', 'sunny'],
            ['🌙', 'crescent moon', 'night'],
            ['⭐', 'star', 'favorite'],
            ['⚡', 'high voltage', 'lightning power'],
            ['🔥', 'fire', 'hot flame'],
            ['❄️', 'snowflake', 'cold winter'],
            ['🌊', 'water wave', 'sea ocean'],
            ['🌍', 'globe showing europe-africa', 'earth world'],
            ['🌱', 'seedling', 'plant grow'],
        ],
    ],
    [
        'food',
        'Food & drink',
        '🍔',
        [
            ['🍏', 'green apple', 'fruit'],
            ['🍎', 'red apple', 'fruit'],
            ['🍊', 'tangerine', 'orange fruit'],
            ['🍋', 'lemon', 'sour fruit'],
            ['🍌', 'banana', 'fruit'],
            ['🍉', 'watermelon', 'fruit'],
            ['🍇', 'grapes', 'fruit'],
            ['🍓', 'strawberry', 'fruit'],
            ['🫐', 'blueberries', 'fruit'],
            ['🍑', 'peach', 'fruit'],
            ['🍒', 'cherries', 'fruit'],
            ['🥭', 'mango', 'fruit'],
            ['🍍', 'pineapple', 'fruit'],
            ['🥥', 'coconut', 'fruit'],
            ['🥝', 'kiwi fruit', 'fruit'],
            ['🍅', 'tomato', 'vegetable'],
            ['🥑', 'avocado', 'toast'],
            ['🥦', 'broccoli', 'vegetable'],
            ['🥕', 'carrot', 'vegetable'],
            ['🌽', 'ear of corn', 'vegetable'],
            ['🍞', 'bread', 'toast bakery'],
            ['🥐', 'croissant', 'bakery'],
            ['🧀', 'cheese wedge', 'dairy'],
            ['🍳', 'cooking', 'egg breakfast'],
            ['🥞', 'pancakes', 'breakfast'],
            ['🍔', 'hamburger', 'burger fast food'],
            ['🍟', 'french fries', 'fast food'],
            ['🍕', 'pizza', 'slice'],
            ['🌭', 'hot dog', 'fast food'],
            ['🥪', 'sandwich', 'lunch'],
            ['🌮', 'taco', 'mexican'],
            ['🍜', 'steaming bowl', 'noodles ramen'],
            ['🍣', 'sushi', 'japanese'],
            ['🍰', 'shortcake', 'dessert cake'],
            ['🍩', 'doughnut', 'donut'],
            ['🍪', 'cookie', 'biscuit'],
            ['🍫', 'chocolate bar', 'sweet'],
            ['🍿', 'popcorn', 'movie snack'],
            ['☕', 'hot beverage', 'coffee tea'],
            ['🧋', 'bubble tea', 'boba milk'],
        ],
    ],
    [
        'activities',
        'Activities & games',
        '⚽',
        [
            ['⚽', 'soccer ball', 'football sport'],
            ['🏀', 'basketball', 'sport'],
            ['🏈', 'american football', 'sport'],
            ['⚾', 'baseball', 'sport'],
            ['🎾', 'tennis', 'sport'],
            ['🏐', 'volleyball', 'sport'],
            ['🏉', 'rugby football', 'sport'],
            ['🎱', 'pool 8 ball', 'billiards'],
            ['🏓', 'ping pong', 'table tennis'],
            ['🏸', 'badminton', 'sport'],
            ['🥊', 'boxing glove', 'fight'],
            ['🎯', 'bullseye', 'target goal'],
            ['🎮', 'video game', 'gaming controller'],
            ['🕹️', 'joystick', 'arcade'],
            ['🎲', 'game die', 'dice random'],
            ['🧩', 'puzzle piece', 'jigsaw'],
            ['🎨', 'artist palette', 'art paint'],
            ['🎤', 'microphone', 'sing karaoke'],
            ['🎧', 'headphone', 'music listen'],
            ['🎸', 'guitar', 'music'],
            ['🥁', 'drum', 'music'],
            ['🎬', 'clapper board', 'film movie'],
            ['🏆', 'trophy', 'win award'],
            ['🥇', '1st place medal', 'gold win'],
            ['🎪', 'circus tent', 'carnival'],
            ['🎭', 'performing arts', 'theater masks'],
            ['🎉', 'party popper', 'celebrate congrats'],
            ['🎊', 'confetti ball', 'celebrate'],
            ['🎈', 'balloon', 'party'],
            ['🎁', 'wrapped gift', 'present'],
        ],
    ],
    [
        'travel',
        'Travel & places',
        '🚀',
        [
            ['🚗', 'automobile', 'car drive'],
            ['🚕', 'taxi', 'cab'],
            ['🚌', 'bus', 'transit'],
            ['🏎️', 'racing car', 'fast'],
            ['🚓', 'police car', 'emergency'],
            ['🚑', 'ambulance', 'emergency'],
            ['🚲', 'bicycle', 'bike'],
            ['🛴', 'kick scooter', 'ride'],
            ['🏍️', 'motorcycle', 'ride'],
            ['🚆', 'train', 'transit'],
            ['🚇', 'metro', 'subway'],
            ['✈️', 'airplane', 'flight travel'],
            ['🛫', 'airplane departure', 'takeoff'],
            ['🚀', 'rocket', 'launch space'],
            ['🛸', 'flying saucer', 'ufo'],
            ['🚁', 'helicopter', 'fly'],
            ['⛵', 'sailboat', 'boat sail'],
            ['🚤', 'speedboat', 'boat'],
            ['🏝️', 'desert island', 'beach vacation'],
            ['🏔️', 'snow-capped mountain', 'hike'],
            ['🏕️', 'camping', 'tent'],
            ['🏠', 'house', 'home'],
            ['🏫', 'school', 'campus'],
            ['🏢', 'office building', 'work'],
            ['🏥', 'hospital', 'medical'],
            ['🗼', 'tokyo tower', 'landmark'],
            ['🗺️', 'world map', 'travel'],
            ['🧭', 'compass', 'navigate'],
            ['🚉', 'station', 'train'],
            ['🌉', 'bridge at night', 'city'],
        ],
    ],
    [
        'objects',
        'Objects & school',
        '💡',
        [
            ['📱', 'mobile phone', 'smartphone'],
            ['💻', 'laptop', 'computer'],
            ['⌨️', 'keyboard', 'typing'],
            ['🖥️', 'desktop computer', 'monitor'],
            ['📷', 'camera', 'photo'],
            ['📸', 'camera with flash', 'selfie'],
            ['🎥', 'movie camera', 'video'],
            ['📺', 'television', 'tv'],
            ['📻', 'radio', 'music'],
            ['⏰', 'alarm clock', 'time'],
            ['⏱️', 'stopwatch', 'timer'],
            ['⌛', 'hourglass done', 'wait'],
            ['💡', 'light bulb', 'idea'],
            ['🔦', 'flashlight', 'torch'],
            ['🔋', 'battery', 'power'],
            ['🔌', 'electric plug', 'electricity'],
            ['💰', 'money bag', 'cash'],
            ['💳', 'credit card', 'pay'],
            ['💎', 'gem stone', 'diamond'],
            ['🔧', 'wrench', 'fix tool'],
            ['🔨', 'hammer', 'build tool'],
            ['🛠️', 'hammer and wrench', 'tools'],
            ['🧪', 'test tube', 'science lab'],
            ['🔬', 'microscope', 'science'],
            ['🔭', 'telescope', 'astronomy'],
            ['📚', 'books', 'study library'],
            ['📖', 'open book', 'read'],
            ['📝', 'memo', 'note write'],
            ['✏️', 'pencil', 'write'],
            ['📌', 'pushpin', 'pin'],
            ['📎', 'paperclip', 'attach'],
            ['📅', 'calendar', 'date'],
            ['📈', 'chart increasing', 'growth graph'],
            ['📊', 'bar chart', 'stats'],
            ['🔑', 'key', 'unlock'],
            ['🔒', 'locked', 'lock secure'],
            ['🔓', 'unlocked', 'open'],
            ['🎒', 'backpack', 'school bag'],
            ['🎓', 'graduation cap', 'school graduate'],
            ['🏷️', 'label', 'tag'],
            ['📦', 'package', 'box'],
            ['✉️', 'envelope', 'mail email'],
        ],
    ],
    [
        'symbols',
        'Symbols',
        '🔣',
        [
            ['❤️', 'red heart', 'love'],
            ['🧡', 'orange heart', 'love'],
            ['💛', 'yellow heart', 'love'],
            ['💚', 'green heart', 'love'],
            ['💙', 'blue heart', 'love'],
            ['💜', 'purple heart', 'love'],
            ['🖤', 'black heart', 'love'],
            ['🤍', 'white heart', 'love'],
            ['💔', 'broken heart', 'sad'],
            ['❣️', 'heart exclamation', 'love'],
            ['💕', 'two hearts', 'love'],
            ['💞', 'revolving hearts', 'love'],
            ['💯', 'hundred points', 'perfect score'],
            ['✅', 'check mark', 'done yes'],
            ['❌', 'cross mark', 'no wrong'],
            ['⭕', 'hollow red circle', 'circle'],
            ['❗', 'exclamation mark', 'important'],
            ['❓', 'question mark', 'help'],
            ['💬', 'speech balloon', 'chat comment'],
            ['💭', 'thought balloon', 'think'],
            ['♻️', 'recycling symbol', 'recycle'],
            ['⚠️', 'warning', 'caution'],
            ['🔔', 'bell', 'notify'],
            ['🔕', 'bell with slash', 'mute'],
            ['🎵', 'musical note', 'music'],
            ['🎶', 'musical notes', 'music'],
            ['➕', 'plus', 'add'],
            ['➖', 'minus', 'remove'],
            ['➗', 'divide', 'math'],
            ['✖️', 'multiply', 'math'],
            ['➡️', 'right arrow', 'next'],
            ['⬅️', 'left arrow', 'back'],
            ['⬆️', 'up arrow', 'up'],
            ['⬇️', 'down arrow', 'down'],
            ['🔄', 'counterclockwise arrows', 'refresh'],
            ['🔁', 'repeat', 'loop'],
            ['#️⃣', 'keycap hash', 'number'],
            ['0️⃣', 'keycap 0', 'number zero'],
            ['1️⃣', 'keycap 1', 'number one'],
            ['2️⃣', 'keycap 2', 'number two'],
            ['3️⃣', 'keycap 3', 'number three'],
            ['4️⃣', 'keycap 4', 'number four'],
            ['5️⃣', 'keycap 5', 'number five'],
        ],
    ],
];

export const EMOJI_CATEGORIES: EmojiCategory[] = RAW_CATEGORIES.map(
    ([id, label, icon, emojis]) => ({
        id,
        label,
        icon,
        emojis: emojis.map(([char, name, keywords]) => ({ char, name, keywords })),
    }),
);

const EMOJI_BY_CHAR = new Map<string, EmojiEntry>();
const ALL_EMOJIS: EmojiEntry[] = [];
for (const category of EMOJI_CATEGORIES) {
    for (const emoji of category.emojis) {
        if (EMOJI_BY_CHAR.has(emoji.char)) continue;
        EMOJI_BY_CHAR.set(emoji.char, emoji);
        ALL_EMOJIS.push(emoji);
    }
}

export function emojiForChar(char: string): EmojiEntry | undefined {
    return EMOJI_BY_CHAR.get(char);
}

export function isKnownEmoji(char: string): boolean {
    return EMOJI_BY_CHAR.has(char);
}

export function emojisForCategory(categoryId: string): EmojiEntry[] {
    return EMOJI_CATEGORIES.find((category) => category.id === categoryId)?.emojis ?? [];
}

export function searchEmojis(query: string): EmojiEntry[] {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return ALL_EMOJIS.filter(
        (emoji) =>
            emoji.char === normalized ||
            emoji.name.toLowerCase().includes(normalized) ||
            emoji.keywords.toLowerCase().includes(normalized),
    );
}

export interface EmojiInsertResult {
    value: string;
    cursor: number;
    inserted: boolean;
}

/**
 * Insert a Unicode emoji at the UTF-16 caret position used by the textarea.
 * Missing or out-of-range positions fall back to the end of the text.
 */
export function insertEmojiAtSelection(
    text: string,
    emoji: string,
    selectionStart?: number | null,
    selectionEnd?: number | null,
    maxLength = EMOJI_TEXT_LIMIT,
): EmojiInsertResult {
    const length = text.length;
    const startPosition =
        typeof selectionStart === 'number' && Number.isFinite(selectionStart)
            ? selectionStart
            : length;
    const endPosition =
        typeof selectionEnd === 'number' && Number.isFinite(selectionEnd)
            ? selectionEnd
            : startPosition;
    const start = Math.max(0, Math.min(Math.min(startPosition, endPosition), length));
    const end = Math.max(0, Math.min(Math.max(startPosition, endPosition), length));
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    if (next.length > maxLength) {
        return { value: text, cursor: Math.min(start, length), inserted: false };
    }
    return { value: next, cursor: start + emoji.length, inserted: true };
}

export function withRecentEmoji(
    recents: string[],
    emoji: string,
    limit = RECENT_EMOJI_LIMIT,
): string[] {
    const base = sanitizeRecentEmojis(recents, limit);
    if (!isKnownEmoji(emoji)) return base;
    return [emoji, ...base.filter((item) => item !== emoji)].slice(0, limit);
}

export function sanitizeRecentEmojis(value: unknown, limit = RECENT_EMOJI_LIMIT): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const item of value) {
        if (typeof item !== 'string' || !isKnownEmoji(item) || out.includes(item)) continue;
        out.push(item);
        if (out.length >= limit) break;
    }
    return out;
}

export function loadRecentEmojis(): string[] {
    try {
        return sanitizeRecentEmojis(getStorageValue<unknown>(STORAGE_KEYS.CHAT_RECENT_EMOJIS));
    } catch {
        return [];
    }
}

export function saveRecentEmojis(emojis: string[]): void {
    try {
        setStorageValue(STORAGE_KEYS.CHAT_RECENT_EMOJIS, sanitizeRecentEmojis(emojis));
    } catch {
        // Storage is best-effort; chat still works when it is unavailable.
    }
}
