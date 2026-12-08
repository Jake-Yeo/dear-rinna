// ─────────────────────────────────────────────────────────────────────────────
//  Everything personal on the site lives in this one file.
//  Edit the text between the quotes, commit, push. The site rebuilds itself.
//  Lines marked  ✏️  are samples written by Claude. Replace them with your own words.
// ─────────────────────────────────────────────────────────────────────────────

export default {
  // Her name, and what you all call her
  name: 'Rinna',
  callHer: 'Mom',

  // The words that appear in fireworks over Marina Bay
  skyLine1: 'Happy Birthday',
  skyLine2: '生日快乐 妈妈',

  // Small line under the fireworks
  fromLine: 'With love, from all of us',

  // ── Family notes ────────────────────────────────────────────────────────────
  // The address of the notes service (the Cloudflare Worker in worker/). Once it's set, the kueh's
  // layers come from what Jayden, Ken, Kaylyn and Jake write on their private edit pages, live.
  // Leave it empty to use the messages written below instead.
  notesApi: 'https://dear-rinna-notes.jake-yeo.workers.dev',

  // ── Layers of Love: one kueh lapis layer per message ──────────────────────
  // (used only while notesApi is empty, or if the notes service can't be reached)
  // Add or remove entries freely. Each one becomes a layer of the cake.
  layers: [
    { from: 'Jake', message: "✏️ Mom, thank you for every packed lunch, every late-night pickup and every time you believed in me before I did. Happy birthday. I love you lots." },
    { from: 'Dad', message: "✏️ Rinna, all these years and you still make every ordinary day feel like a good one. Happy birthday, my love." },
    { from: 'Sister', message: "✏️ Mom, you're my favourite person to call when anything happens, good or bad. Happy birthday!" },
    { from: 'Brother', message: "✏️ Happy birthday Mom. Thanks for the laksa, the advice and the patience (mostly the patience)." },
    { from: 'All of us', message: "✏️ For every birthday you made special for us, this one is for you." },
  ],

  // ── The ang bao letter ────────────────────────────────────────────────────
  letter: {
    greeting: 'Dear Mom,',
    paragraphs: [
      "✏️ From Singapore to here, you've carried our family through every chapter, usually while making it look easy.",
      "✏️ This little site is a piece of home for you: Marina Bay at night, a cake that's really just layers of how much we love you, and more than twenty years of photos of us.",
      "✏️ Thank you for everything you do that nobody sees. We see it. Happy birthday.",
    ],
    signoff: 'Love,',
    signature: 'Jake',
  },

  // ── Memory Bay ────────────────────────────────────────────────────────────
  // Photos go in the photos/ folder, one folder per year (photos/2002, photos/2003 …).
  // Captions and year titles go in photos/captions.txt
  memoryTitle: 'Memory Bay',
  memoryIntro: 'Every year since 2002, rising over the bay. Swipe to spin, slide to travel through time.',
};
