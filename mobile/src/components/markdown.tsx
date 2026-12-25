import { View } from 'react-native';

import { Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';

const BODY = { fontSize: 16, lineHeight: 25 } as const;

/** Renders `**bold**` and `*italic*` spans inside a line. */
function Inline({ text, color }: { text: string; color: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return (
    <Text style={{ color, ...BODY }} selectable>
      {parts.map((p, i) =>
        p.startsWith('**') ? (
          <Text key={i} style={{ color, fontWeight: '500', ...BODY }}>
            {p.slice(2, -2)}
          </Text>
        ) : p.startsWith('*') && p.length > 2 ? (
          <Text key={i} style={{ color, fontStyle: 'italic', ...BODY }}>
            {p.slice(1, -1)}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

/**
 * Minimal Markdown for coach answers, set as a page of text: light headings, bullet/numbered lists,
 * paragraphs and bold/italic — the subset Gemini actually returns.
 */
export function Markdown({ content, color: customColor }: { content: string; color?: string }) {
  const Colors = useColors();
  const color = customColor ?? Colors.ink;
  const blocks = content.replace(/\r/g, '').trim().split('\n');
  return (
    <View style={{ gap: Spacing.one }}>
      {blocks.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <View key={i} style={{ height: Spacing.one }} />;
        const heading = line.match(/^#{1,6}\s+(.*)/);
        if (heading) {
          return (
            <Text key={i} accessibilityRole="header" style={{ color, fontSize: 21, lineHeight: 28, fontWeight: '300', letterSpacing: -0.4, marginTop: i ? Spacing.three : 0 }}>
              {heading[1].replace(/\*\*/g, '')}
            </Text>
          );
        }
        const bullet = line.match(/^\s*[-*•]\s+(.*)/);
        const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)/);
        if (bullet || numbered) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: Spacing.two }}>
              <Text muted style={{ minWidth: 14, fontVariant: ['tabular-nums'], ...BODY }}>{numbered ? `${numbered[1]}.` : '•'}</Text>
              <View style={{ flex: 1 }}>
                <Inline text={numbered ? numbered[2] : bullet![1]} color={color} />
              </View>
            </View>
          );
        }
        return <Inline key={i} text={line} color={color} />;
      })}
    </View>
  );
}
