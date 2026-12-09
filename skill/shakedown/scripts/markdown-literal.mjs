// Escapes untrusted text before it goes into the Markdown of a report or a plan, so that
// values copied from a product, a pull request or a ticket render as plain text.
export function literal(value) {
  const text = value == null ? '—' : typeof value === 'string' ? value : JSON.stringify(value);
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('|','&#124;').replaceAll('\n','<br>').replaceAll('\r','')
    .replaceAll('\\','&#92;').replaceAll('`','&#96;').replaceAll('*','&#42;')
    .replaceAll('_','&#95;').replaceAll('[','&#91;').replaceAll(']','&#93;')
    .replaceAll('!','&#33;').replaceAll('~','&#126;');
}
