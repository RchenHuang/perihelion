/** A drag updates the same row storage used by the editor and JSON export. */
export function dragRowPatch(value: unknown, index: number, xColumn: number, yColumn: number, dx: number, dy: number): string {
  const lines=String(value??'').split('\n');
  const realIndices=lines.map((line,i)=>line.trim()?i:-1).filter(i=>i>=0);
  const at=realIndices[index];
  if(at===undefined||xColumn<0||yColumn<0)return String(value??'');
  const fields=lines[at].split('|');
  const number=(raw:string)=>Number.isFinite(Number(raw))?Number(raw):0;
  fields[xColumn]=String(Math.round(number(fields[xColumn])+dx));
  fields[yColumn]=String(Math.round(number(fields[yColumn])+dy));
  lines[at]=fields.join('|');return lines.join('\n');
}
