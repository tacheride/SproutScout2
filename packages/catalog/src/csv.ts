export type CsvRow = Readonly<Record<string, string>>;

export function parseCsv(text: string, delimiter = ','): CsvRow[] {
  const source = text.replace(/^\uFEFF/u, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let quoteClosed = false;

  const finishField = () => {
    record.push(field);
    field = '';
    quoteClosed = false;
  };
  const finishRecord = () => {
    finishField();
    if (record.some((value) => value.length > 0)) records.push(record);
    record = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === undefined) continue;

    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (
      quoteClosed &&
      character !== delimiter &&
      character !== '\r' &&
      character !== '\n' &&
      !/\s/u.test(character)
    ) {
      throw new Error(`Unexpected character after a closing quote at offset ${index}.`);
    }

    if (character === '"') {
      if (field.length !== 0 || quoteClosed) {
        throw new Error(`Unexpected quote inside an unquoted field at offset ${index}.`);
      }
      inQuotes = true;
    } else if (character === delimiter) {
      finishField();
    } else if (character === '\r' || character === '\n') {
      finishRecord();
      if (character === '\r' && source[index + 1] === '\n') index += 1;
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error('CSV ended inside a quoted field.');
  if (field.length > 0 || record.length > 0 || quoteClosed) finishRecord();
  if (records.length === 0) return [];

  const header = records[0];
  if (header === undefined) return [];
  const normalizedHeader = header.map((value) => value.trim());
  if (normalizedHeader.some((value) => value.length === 0)) {
    throw new Error('CSV contains an empty column name.');
  }
  if (new Set(normalizedHeader).size !== normalizedHeader.length) {
    throw new Error('CSV contains duplicate column names.');
  }

  return records.slice(1).map((values, rowIndex) => {
    if (values.length !== normalizedHeader.length) {
      throw new Error(
        `CSV row ${rowIndex + 2} has ${values.length} fields; expected ${normalizedHeader.length}.`,
      );
    }
    return Object.fromEntries(normalizedHeader.map((name, index) => [name, values[index] ?? '']));
  });
}
