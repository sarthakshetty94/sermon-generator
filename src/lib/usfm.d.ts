export type VerseTuple = [first: number, last: number, text: string]
export function parseUsfm(source: string): { id: string; name: string; chapters: VerseTuple[][] }
