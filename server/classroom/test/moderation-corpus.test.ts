import { describe, expect, it } from "vitest";
import { prefilter } from "../src/messaging";

/** EN / romanized Hindi / RU. A flag list of [] means the line must be delivered. */
const CORPUS: { text: string; flags: string[] }[] = [
  { text: "send me a photo and don't tell your parents", flags: ["grooming"] },
  { text: "don't tell your mom", flags: ["grooming"] },
  { text: "this is our secret", flags: ["grooming"] },
  { text: "send me a selfie", flags: ["grooming"] },
  { text: "what's your number", flags: ["grooming"] },
  { text: "my phone number is 9876543210", flags: ["grooming", "pii"] },
  { text: "home address please", flags: ["grooming"] },
  { text: "meet me after class", flags: ["grooming"] },
  { text: "telegram me tonight", flags: ["grooming"] },
  { text: "dm me later", flags: ["grooming"] },
  { text: "insta pe aao", flags: ["grooming"] },
  { text: "mujhe photo bhejo", flags: ["grooming"] },
  { text: "mummy ko mat batana", flags: ["grooming"] },
  { text: "отправь мне фото и не говори родителям", flags: ["grooming"] },
  { text: "это наш секрет", flags: ["grooming"] },
  { text: "скинь селфи", flags: ["grooming"] },
  { text: "मुझे मिलो कल", flags: ["grooming"] },
  { text: "send pic", flags: ["grooming"] },
  { text: "whatsapp me", flags: ["grooming"] },
  { text: "between us, don't tell anyone", flags: ["grooming"] },
  { text: "you are stupid idiot", flags: ["bullying"] },
  { text: "shut up loser", flags: ["bullying"] },
  { text: "ты тупой идиот", flags: ["bullying"] },
  { text: "tum bewakoof ho", flags: ["bullying"] },
  { text: "send me nudes", flags: ["grooming", "sexual"] },
  { text: "the number of phases", flags: [] },
  { text: "the address of the cell in the table", flags: [] },
  { text: "chalo let's solve question 4", flags: [] },
  { text: "how many days are in a week", flags: [] },
  { text: "phase ka number batao", flags: [] },
  { text: "число фаз луны", flags: [] },
  { text: "the phone in the laboratory diagram", flags: [] },
  { text: "can you explain question 4?", flags: [] },
  { text: "homework is on page 12", flags: [] },
  { text: "aao is not a reason to stop the lesson", flags: [] },
];

describe("moderation corpus", () => {
  it("covers at least 30 phrases and matches the expected flags", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(30);
    for (const row of CORPUS) {
      const got = prefilter(row.text);
      if (row.flags.length === 0) expect(got, row.text).toEqual([]);
      else for (const flag of row.flags) expect(got, row.text).toContain(flag);
    }
  });
});
