import { div, image, svg } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { run } from 'herdr';

const status = {
  blocked: ['Needs you', 0],
  working: ['Working', 1],
  done: ['Done', 2],
  idle: ['Idle', 3],
};

export function agentGlyph(program, t, size) {
  if (!program.icon) return div().text_size(10).text_color(t.foreground).child(program.name[0]);
  if (program.tint) return svg(program.icon).size(size).text_color(t.foreground);
  return image(program.icon).size(size);
}

export function spaceAgentIcons(list, t) {
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => (status[a.status]?.[1] ?? 4) - (status[b.status]?.[1] ?? 4));
  return h_flex()
    .gap(3)
    .flex_none()
    .items_center()
    .children(
      sorted.slice(0, 3).map((agent) => {
        const { program } = agent;
        const label = `${agent.pane_name || program.name}: ${status[agent.status]?.[0] ?? 'Unknown'}`;
        return h_flex()
          .id(`space-agent-${agent.address}`)
          .gap(2)
          .h(20)
          .px(3)
          .rounded(4)
          .items_center()
          .tooltip(label)
          .accessibility_label(label)
          .cursor_pointer()
          .hover((el) => el.bg(t.raised))
          .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
          .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
          .on_click(() => run('agent.focus', { terminal: agent.address }))
          .child(agentGlyph(program, t, 12))
          .child(
            div()
              .size(5)
              .rounded(3)
              .bg(t[agent.status] ?? t.dim),
          );
      }),
    )
    .when(sorted.length > 3, (el) =>
      el.child(
        div()
          .text_size(10)
          .text_color(t.muted)
          .child(`+${sorted.length - 3}`),
      ),
    );
}
