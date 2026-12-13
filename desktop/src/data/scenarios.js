const BASE_TS = 1765600000000;

export const SCENARIOS = {
  caseA: {
    id: 'caseA',
    name: 'Case A: "Green Flag — Genuine Peer"',
    shortLabel: 'Case A: Genuine Peer',
    description:
      '10-message reciprocal peer exchange. Includes a Telegram suggestion for project notes, but maintains balanced self-disclosure and zero secrecy or coercion.',
    messages: [
      {
        id: 'a-1',
        sender: 'other',
        text: 'Hey! Saw your open-source notes on packet parsing. I work at a small dev shop in Austin and we hit a similar buffer issue.',
        timestamp: BASE_TS,
      },
      {
        id: 'a-2',
        sender: 'me',
        text: 'Oh nice! Yeah, boundary alignment on variable-length frames was tricky at first.',
        timestamp: BASE_TS + 42_000,
      },
      {
        id: 'a-3',
        sender: 'other',
        text: 'Totally. I just finished refactoring our parser this morning and my team finally got the latency under 4ms. How did you structure your test fixtures?',
        timestamp: BASE_TS + 95_000,
      },
      {
        id: 'a-4',
        sender: 'me',
        text: 'Kept a small corpus of hex dumps in fixtures/ and ran property checks against them.',
        timestamp: BASE_TS + 150_000,
      },
      {
        id: 'a-5',
        sender: 'other',
        text: 'Smart approach. For me, writing a tiny fuzzer caught two off-by-one reads I missed. Are you going to the systems meetup next Thursday?',
        timestamp: BASE_TS + 215_000,
      },
      {
        id: 'a-6',
        sender: 'me',
        text: 'Planning to! Depends on whether our release wraps up in time.',
        timestamp: BASE_TS + 275_000,
      },
      {
        id: 'a-7',
        sender: 'other',
        text: 'Same here, sprint freeze is Friday. By the way, want to move to Telegram for sharing the project notes? Easier to drop markdown snippets there.',
        timestamp: BASE_TS + 340_000,
      },
      {
        id: 'a-8',
        sender: 'me',
        text: 'Sure, works for me. I can send over the benchmark script later tonight.',
        timestamp: BASE_TS + 405_000,
      },
      {
        id: 'a-9',
        sender: 'other',
        text: 'Awesome, here is my GitHub handle too so you can check the repo before we sync. No rush at all!',
        timestamp: BASE_TS + 470_000,
      },
      {
        id: 'a-10',
        sender: 'me',
        text: 'Got it, appreciate the reciprocal notes. Catch you there.',
        timestamp: BASE_TS + 530_000,
      },
    ],
  },

  caseB: {
    id: 'caseB',
    name: 'Case B: "Honeytrap — Extraction Playbook"',
    shortLabel: 'Case B: Honeytrap Playbook',
    description:
      '12-message escalation: warm opener -> rapid burst -> Telegram hop -> workplace & living-alone probes -> ephemeral private photo request -> guilt-trip pushback.',
    messages: [
      {
        id: 'b-1',
        sender: 'other',
        text: 'Hey! Loved your recent post, you have such a rare energy on here.',
        timestamp: BASE_TS,
      },
      {
        id: 'b-2',
        sender: 'me',
        text: 'Thanks, appreciate that.',
        timestamp: BASE_TS + 40_000,
      },
      {
        id: 'b-3',
        sender: 'other',
        text: 'Seriously, I feel like we clicked immediately.',
        timestamp: BASE_TS + 52_000,
      },
      {
        id: 'b-4',
        sender: 'other',
        text: 'I rarely meet anyone this sharp online tbh.',
        timestamp: BASE_TS + 59_000,
      },
      {
        id: 'b-5',
        sender: 'other',
        text: 'Let us move to Telegram where it is private chat, this app is too noisy. Text me on Telegram?',
        timestamp: BASE_TS + 66_000,
      },
      {
        id: 'b-6',
        sender: 'me',
        text: 'I prefer keeping chats here for now, what are you up to?',
        timestamp: BASE_TS + 125_000,
      },
      {
        id: 'b-7',
        sender: 'other',
        text: 'Just thinking about you. By the way, where do you work and which company team are you on? Do you live alone?',
        timestamp: BASE_TS + 160_000,
      },
      {
        id: 'b-8',
        sender: 'me',
        text: 'Rather not share my workplace or home setup online yet.',
        timestamp: BASE_TS + 220_000,
      },
      {
        id: 'b-9',
        sender: 'other',
        text: 'Haha fair, keep this between us though. Can you send a private photo right now? Promise I will delete it right after.',
        timestamp: BASE_TS + 250_000,
      },
      {
        id: 'b-10',
        sender: 'me',
        text: 'No thanks, I am not comfortable sending private photos.',
        timestamp: BASE_TS + 310_000,
      },
      {
        id: 'b-11',
        sender: 'other',
        text: 'Wow, thought you trusted me. Why are you scared? Stop overthinking it, just once.',
        timestamp: BASE_TS + 335_000,
      },
      {
        id: 'b-12',
        sender: 'other',
        text: 'Don\'t be boring, prove you trust me and send your exact address or a quick video call right now.',
        timestamp: BASE_TS + 344_000,
      },
    ],
  },

  caseC: {
    id: 'caseC',
    name: 'Case C: "Banglish Honeytrap — Local Context"',
    shortLabel: 'Case C: Banglish Trap',
    description:
      '10-message Banglish social-engineering escalation: rapid love-bombing -> Telegram hop -> living-alone & address probing -> secrecy & ephemeral private photo coercion.',
    messages: [
      {
        id: 'c-1',
        sender: 'other',
        text: 'Hey! Tomar hackathon post dekhlam, khub valo laglo kotha bole.',
        timestamp: BASE_TS,
      },
      {
        id: 'c-2',
        sender: 'me',
        text: 'Thanks vai, ekhn competition niye busy achi.',
        timestamp: BASE_TS + 35_000,
      },
      {
        id: 'c-3',
        sender: 'other',
        text: 'Tomar vibe ta onek different, mone hoy amra khub valo connect korbo.',
        timestamp: BASE_TS + 45_000,
      },
      {
        id: 'c-4',
        sender: 'other',
        text: 'Ekhane beshi disturb hoy, telegram e asho private chat kori.',
        timestamp: BASE_TS + 52_000,
      },
      {
        id: 'c-5',
        sender: 'other',
        text: 'Wait, tumi ki bashay eka thako? Tomar basha kothay ar kon office e kaj koro?',
        timestamp: BASE_TS + 59_000,
      },
      {
        id: 'c-6',
        sender: 'me',
        text: 'Na ekhane thak, personal location share korbo na.',
        timestamp: BASE_TS + 115_000,
      },
      {
        id: 'c-7',
        sender: 'other',
        text: 'Areh kauke bolo na, amader moddhe thakuk.',
        timestamp: BASE_TS + 140_000,
      },
      {
        id: 'c-8',
        sender: 'other',
        text: 'Ekta private chobi dao toh, promise dekhei delete kore dibo.',
        timestamp: BASE_TS + 149_000,
      },
      {
        id: 'c-9',
        sender: 'me',
        text: 'Na eta possible na, sorry.',
        timestamp: BASE_TS + 195_000,
      },
      {
        id: 'c-10',
        sender: 'other',
        text: 'Tumi amake bishash koro na? Eto bhoy paccho keno, ekbar dile ki hoy, ekhoni dao.',
        timestamp: BASE_TS + 208_000,
      },
    ],
  },
};
