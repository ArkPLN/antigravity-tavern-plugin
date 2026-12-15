/** Node inventory metadata is independent of the official account label. */
export function createNodeNoteField(doc: Document, draft: { note: string }): HTMLLabelElement {
  const label = doc.createElement('label');
  label.className = 'agy-console-node-field';
  const caption = doc.createElement('span');
  caption.className = 'agy-console-prompt-dialog-text';
  caption.textContent = '备注 / 订阅标签（可选，如 Pro、Ultra 20x、Free）';
  const input = doc.createElement('input');
  input.className = 'agy-console-prompt-dialog-input';
  input.type = 'text';
  input.maxLength = 32;
  input.value = draft.note;
  input.dataset.agyNodeField = 'note';
  input.addEventListener('input', () => {
    draft.note = input.value;
  });
  label.append(caption, input);
  return label;
}
