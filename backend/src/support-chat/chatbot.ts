export type BotReply = {
 keyword: string;
 reply: string;
 language: 'en' | 'bn';
 enabled: boolean;
};

function normalize(value: string): string {
 return value.normalize('NFKC')
  .toLowerCase()
  .trim()
  .replace(/\s+/g, ' ');
}

export function chatbotReply(
 message: string,
 replies: BotReply[],
 enabled: boolean
): string | null {
 if (!enabled) return null;

 const input = normalize(message);
 if (!input || input.length > 2000) return null;

 const match = replies
  .filter(rule =>
   rule.enabled &&
   normalize(rule.keyword).length > 0 &&
   normalize(rule.keyword) === input
  )
  .sort((a,b) =>
   b.keyword.length-a.keyword.length
  )[0];

 return match?.reply ?? null;
}
