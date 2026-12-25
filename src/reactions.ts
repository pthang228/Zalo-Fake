// Bo cam xuc dung duoc (ten + gia tri zca-js, emoji hien thi)
export const REACTION_OPTIONS: { name: string; value: string; emoji: string }[] = [
  { name: 'HEART', value: '/-heart', emoji: '❤️' },
  { name: 'LIKE', value: '/-strong', emoji: '👍' },
  { name: 'HAHA', value: ':>', emoji: '😆' },
  { name: 'WOW', value: ':o', emoji: '😮' },
  { name: 'CRY', value: ':-((', emoji: '😢' },
  { name: 'ANGRY', value: ':-h', emoji: '😡' },
];

// Map gia tri zca-js (rIcon) -> emoji, de hien reaction da luu/nhan duoc
const VALUE_EMOJI: Record<string, string> = {
  '/-heart': '❤️', '/-strong': '👍', ':>': '😆', ':o': '😮', ':-((': '😢', ':-h': '😡',
  ':-*': '😘', ';xx': '😍', ":')": '😂', '/-rose': '🌹', '/-ok': '👌',
};

export function reactionEmoji(value: string): string {
  return VALUE_EMOJI[value] || '👍';
}
