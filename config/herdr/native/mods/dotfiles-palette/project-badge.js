import { div, image } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { appHome } from 'herdr';

const mod = 'mods/dotfiles-glass';
export const projectBadgeSize = 22;
const hexColor = /^#[0-9a-f]{6}$/i;
const assetName = /^[a-z0-9][a-z0-9._-]*\.(png|svg)$/i;
const colors = {
  ansi6: '#1b8a7e',
  ansi3: '#c8653a',
  ansi4: '#3f74d9',
  ansi5: '#7461e0',
  ansi2: '#2f8f55',
  ansi1: '#c24f84',
};

// Keep a leading emoji intact, including joiners and modifiers.
export const leadingEmoji =
  /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

export const projectIconsFolder = () => `${appHome()}/${mod}`;
export const projectIconsPath = () => `${projectIconsFolder()}/project-icons.json`;

export function parseProjectIcons(source) {
  const icons = source === null ? {} : JSON.parse(source);
  if (!icons || typeof icons !== 'object' || Array.isArray(icons)) {
    throw new Error('project-icons.json must contain an object keyed by project name.');
  }
  return new Map(Object.entries(icons).map(([name, icon]) => [name.toLowerCase(), icon]));
}

function isHexColor(color) {
  return typeof color === 'string' && hexColor.test(color);
}

export function projectBadgeFill(t, color = 'ansi6') {
  if (typeof color !== 'string') return colors.ansi6;
  if (isHexColor(color)) return color;
  return Object.hasOwn(colors, color) ? colors[color] : (t[color] ?? t.ansi6);
}

function initials(name) {
  const words = name.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    words
      .slice(0, 2)
      .map((word) => [...word][0])
      .join('')
      .toUpperCase() || '?'
  );
}

function textColor(fill) {
  if (!isHexColor(fill)) return '#ffffff';
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(fill.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}

export function projectBadge({ project, name = project, override, fill }) {
  const background = isHexColor(override?.color) ? override.color : fill;
  const size = projectBadgeSize;
  const tile = h_flex().size(size).flex_none().rounded(5).items_center().justify_center().bg(background);
  const icon = override?.icon;
  if (typeof icon === 'string' && assetName.test(icon)) {
    return tile.child(image(`${mod}/project-icons/${icon}`).size(size - 4));
  }
  const custom = typeof override?.label === 'string' ? override.label.trim() : '';
  const label = custom || leadingEmoji.exec(name)?.[0] || initials(project);
  return tile
    .text_color(textColor(background))
    .text_size(leadingEmoji.test(label) || [...label].length === 1 ? 12 : 10)
    .font_bold()
    .child(
      div()
        .max_w(size - 2)
        .truncate()
        .child(label),
    );
}
